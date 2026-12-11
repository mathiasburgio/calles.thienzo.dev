import * as L from 'leaflet';
import { maplibreGL } from '/vendor/maplibre-leaflet/leaflet-maplibre-gl.mjs';
import { TIPOS_INTERES, crearMarcadorInteres } from './puntos-interes.js';
import { ajustarEstiloMapa } from './estilo-mapa.js';
import { dibujarSentido, ZOOM_MINIMO_SENTIDOS } from './sentido-animado.js';

const $ = id => document.getElementById(id);
const state = { versions: [], selected: null, detail: null, points: [], editing: null, map: null, geometry: null, busy: false, connected: false, interests: [], interestLocation: null, interestEditing: null, interestSelecting: false, interestSaving: false, activeTab: 'versiones' };
const pointLayer = L.layerGroup();
const segmentsLayer = L.layerGroup();
const interestsLayer = L.layerGroup();
const interestDraftLayer = L.layerGroup();
let segmentClickTimer = null;
let pointRequestId = 0;

function updateMapLayers() {
  if (!state.map) return;
  const layers = [
    [segmentsLayer, state.activeTab !== 'interes' || $('show-active-segments').checked],
    [pointLayer, state.activeTab === 'tramos'],
    [interestsLayer, state.activeTab !== 'tramos'],
    [interestDraftLayer, state.activeTab === 'interes']
  ];
  layers.forEach(([layer, visible]) => {
    if (visible && !state.map.hasLayer(layer)) layer.addTo(state.map);
    if (!visible && state.map.hasLayer(layer)) state.map.removeLayer(layer);
  });
}

function activateTab(name, focus = false) {
  clearTimeout(segmentClickTimer);
  pointRequestId++;
  state.busy = false;
  state.map?.closePopup();
  state.activeTab = name;
  if (state.map) {
    if (name === 'tramos') state.map.doubleClickZoom.disable();
    else state.map.doubleClickZoom.enable();
  }
  if (name !== 'interes' && state.interestSelecting) {
    state.interestSelecting = false;
    renderInterestLocation();
    interestFeedback('Selección de ubicación cancelada.');
  }
  for (const tab of document.querySelectorAll('.panel-tab')) {
    const active = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !active;
    if (active && focus) tab.focus();
  }
  $('reset-points').hidden = name !== 'tramos';
  updateMapLayers();
  refreshPoints();
  feedback('');
}

function feedback(message, error = false) {
  $('feedback').textContent = message;
  $('feedback').classList.toggle('error', error);
}

function backupFeedback(message, error = false) {
  $('backup-feedback').textContent = message;
  $('backup-feedback').classList.toggle('error', error);
}

$('backup-download').addEventListener('click', async () => {
  const button = $('backup-download');
  button.disabled = true;
  backupFeedback('Preparando copia…');
  try {
    const response = await fetch('/api/panel/backup');
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'No se pudo descargar la copia.');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `calles-rp-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    backupFeedback('Copia descargada.');
  } catch (error) { backupFeedback(error.message, true); }
  finally { button.disabled = false; }
});

$('backup-restore').addEventListener('click', () => $('backup-file').click());
$('backup-file').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    if (file.size > 25 * 1024 * 1024) throw new Error('El archivo supera el máximo de 25 MB.');
    let backup;
    try { backup = JSON.parse(await file.text()); } catch { throw new Error('El archivo no es un JSON válido.'); }
    if (backup?.formato !== 'calles-rp-backup' || !Array.isArray(backup.colecciones)) throw new Error('El archivo no es una copia de Calles RP.');
    if (!confirm(`¿Restaurar la copia «${file.name}»? Se reemplazarán todos los datos actuales de la base de datos. Esta acción no se puede deshacer.`)) return;
    $('backup-restore').disabled = true;
    $('backup-download').disabled = true;
    backupFeedback('Restaurando copia…');
    const result = await api('/api/panel/restore', { method: 'POST', body: JSON.stringify(backup) });
    resetInterest();
    await Promise.all([loadVersions(null), loadInterests()]);
    backupFeedback(result.mensaje);
  } catch (error) { backupFeedback(error.message || 'No se pudo restaurar la copia.', true); }
  finally { $('backup-restore').disabled = false; $('backup-download').disabled = false; }
});

async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(response.status === 503 ? 'La base de datos no está conectada.' : body.error || 'No se pudo completar la operación.');
  }
  return response.status === 204 ? null : response.json();
}

function setConnection(connected) {
  state.connected = connected;
  $('database-notice').hidden = connected;
  $('create-version').disabled = !connected;
  updateSaveButton();
  updateInterestSaveButton();
}

function updateSaveButton() {
  $('save-segment').disabled = !state.connected || !state.selected || state.points.length !== 2 || state.busy;
}

function updateInterestSaveButton() {
  $('save-interest').disabled = !state.connected || !state.interestLocation || state.interestSaving;
}

function interestFeedback(message, error = false) {
  $('interest-feedback').textContent = message;
  $('interest-feedback').classList.toggle('error', error);
}

function renderInterests() {
  const list = $('interest-list');
  list.replaceChildren();
  interestsLayer.clearLayers();
  if (!state.interests.length) list.append(node('div', 'Todavía no hay puntos de interés cargados.', 'empty'));
  state.interests.forEach(punto => {
    const tipo = TIPOS_INTERES[punto.tipo];
    if (!tipo) return;
    crearMarcadorInteres(punto)?.addTo(interestsLayer);
    const item = node('div', '', 'interest-item');
    const info = node('div', '', 'interest-item-info');
    info.append(node('strong', punto.nombre), node('small', `${tipo.nombre}${punto.direccion ? ` · ${punto.direccion}` : ''}`));
    const edit = node('button', 'Editar', 'row-action'); edit.type = 'button';
    edit.addEventListener('click', () => editInterest(punto));
    const remove = node('button', 'Eliminar', 'row-action delete'); remove.type = 'button';
    remove.addEventListener('click', async () => {
      if (!confirm(`¿Eliminar el punto de interés «${punto.nombre}»?`)) return;
      try {
        await api(`/api/panel/puntos-interes/${encodeURIComponent(punto._id)}`, { method: 'DELETE' });
        if (state.interestEditing === punto._id) resetInterest();
        await loadInterests();
        interestFeedback('Punto de interés eliminado.');
      } catch (error) { interestFeedback(error.message, true); }
    });
    item.append(info, edit, remove);
    list.append(item);
  });
}

async function loadInterests() {
  try {
    const result = await api('/api/puntos-interes');
    if (!Array.isArray(result)) throw new Error('No se pudieron interpretar los puntos de interés.');
    state.interests = result;
    renderInterests();
  } catch (error) {
    $('interest-list').replaceChildren(node('div', error.message, 'empty'));
    interestFeedback(error.message, true);
  }
}

function renderInterestLocation() {
  const location = state.interestLocation;
  $('choose-interest-location').textContent = state.interestSelecting ? 'Cancelar selección' : '⌖ Elegir ubicación en el mapa';
  interestDraftLayer.clearLayers();
  if (location && state.map) {
    L.circleMarker([location.lat, location.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#d8972d', fillOpacity: 1 }).bindTooltip('Ubicación seleccionada', { direction: 'top' }).addTo(interestDraftLayer);
  }
  updateInterestSaveButton();
  refreshPoints();
}

function resetInterest() {
  state.interestLocation = null;
  state.interestEditing = null;
  state.interestSelecting = false;
  $('interest-form').reset();
  $('save-interest').textContent = 'Guardar punto';
  $('cancel-interest').hidden = true;
  renderInterestLocation();
}

function editInterest(punto) {
  state.interestEditing = punto._id;
  state.interestLocation = { lat: punto.coordenadas.lat, lng: punto.coordenadas.lng };
  state.interestSelecting = false;
  $('interest-name').value = punto.nombre;
  $('interest-type').value = punto.tipo;
  $('interest-address').value = punto.direccion || '';
  $('save-interest').textContent = 'Guardar cambios';
  $('cancel-interest').hidden = false;
  renderInterestLocation();
  interestFeedback('Editando punto de interés.');
  $('interest-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function selectInterestLocation(latlng) {
  if (!pointInside(latlng.lat, latlng.lng, state.geometry)) {
    interestFeedback('Elegí una ubicación dentro del área del mapa.', true);
    return;
  }
  state.interestLocation = { lat: latlng.lat, lng: latlng.lng };
  state.interestSelecting = false;
  renderInterestLocation();
  interestFeedback('Ubicación seleccionada. Completá los datos y guardá el punto.');
  $('interest-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function renderVersions() {
  const list = $('versions-list');
  list.replaceChildren();
  const versionSelect = $('segment-version');
  versionSelect.replaceChildren();
  versionSelect.disabled = !state.versions.length;
  if (!state.versions.length) versionSelect.add(new Option('Sin versiones disponibles', ''));
  state.versions.forEach(version => versionSelect.add(new Option(version.nombre, version._id)));
  if (state.selected) versionSelect.value = state.selected;
  if (!state.versions.length) {
    const empty = node('div', state.connected ? 'Todavía no hay versiones. Creá primero tu Mapa base.' : 'Conectá la base de datos para gestionar versiones.', 'empty');
    list.append(empty);
    return;
  }
  state.versions.forEach((version, index) => {
    const row = node('div', '', 'version-row');
    const button = node('button', '', `version-item${state.selected === version._id ? ' active' : ''}`);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(state.selected === version._id));
    const number = node('span', String(index + 1).padStart(2, '0'), 'version-number');
    const text = node('span');
    text.append(node('strong', version.nombre), node('small', `${index === 0 ? 'Mapa base · ' : ''}${version.cantidadCambios} cambio${version.cantidadCambios === 1 ? '' : 's'}`));
    button.append(number, text);
    button.addEventListener('click', () => selectVersion(version._id));
    const edit = node('button', '', 'version-edit');
    edit.type = 'button';
    edit.setAttribute('aria-label', `Editar nombre de ${version.nombre}`);
    edit.title = `Editar nombre de ${version.nombre}`;
    edit.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>';
    edit.addEventListener('click', () => renameVersion(version));
    const remove = node('button', '', 'version-delete');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Eliminar versión ${version.nombre}`);
    remove.title = `Eliminar versión ${version.nombre}`;
    remove.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 4h4M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>';
    remove.addEventListener('click', () => deleteVersion(version));
    row.append(button, edit, remove);
    list.append(row);
  });
}

async function renameVersion(version) {
  const nombre = prompt('Nuevo nombre de la versión:', version.nombre);
  if (nombre === null || nombre.trim() === version.nombre) return;
  if (!nombre.trim() || nombre.trim().length > 80) return feedback('Ingresá un nombre de hasta 80 caracteres.', true);
  try {
    await api(`/api/panel/versiones/${encodeURIComponent(version._id)}`, { method: 'PUT', body: JSON.stringify({ nombre }) });
    await loadVersions(state.selected);
    feedback('Nombre de la versión actualizado.');
  } catch (error) { feedback(error.message, true); }
}

async function deleteVersion(version) {
  if (!confirm(`¿Eliminar «${version.nombre}» y todos sus cambios? Las versiones posteriores dejarán de heredar esos cambios.`)) return;
  try {
    await api(`/api/panel/versiones/${encodeURIComponent(version._id)}`, { method: 'DELETE' });
    await loadVersions(state.selected === version._id ? null : state.selected);
    feedback('Versión eliminada.');
  } catch (error) { feedback(error.message, true); }
}

async function loadVersions(selectId = state.selected) {
  try {
    state.versions = await api('/api/panel/versiones');
    setConnection(true);
    state.selected = state.versions.some(version => version._id === selectId) ? selectId : state.versions[0]?._id || null;
    renderVersions();
    if (state.selected) await selectVersion(state.selected);
    else clearVersion();
  } catch (error) {
    setConnection(false);
    renderVersions();
    feedback(error.message, true);
  }
}

function clearVersion() {
  state.selected = null;
  state.detail = null;
  $('changes-count').textContent = '0';
  $('changes-list').replaceChildren(node('div', 'Los cambios de la versión aparecerán acá.', 'empty'));
  $('segments-list').replaceChildren(node('div', 'Seleccioná una versión.', 'empty'));
  segmentsLayer.clearLayers();
  resetPoints();
}

async function selectVersion(id) {
  try {
    state.map?.closePopup();
    state.selected = id;
    const detail = await api(`/api/panel/versiones/${encodeURIComponent(id)}`);
    if (state.selected !== id) return;
    state.detail = detail;
    renderVersions();
    resetPoints();
    renderDetails();
    feedback('');
  } catch (error) { feedback(error.message, true); }
}

function formatEndpoints(tramo) {
  const a = tramo.cordenadasInicio?.calle1 || 'punto A';
  const b = tramo.cordenadasFin?.calle1 || 'punto B';
  return `${a} → ${b}`;
}

function renderDetails() {
  const detail = state.detail;
  if (!detail) return;
  const changes = $('changes-list');
  const segments = $('segments-list');
  changes.replaceChildren(); segments.replaceChildren();
  $('changes-count').textContent = detail.cambios.length;
  if (!detail.cambios.length) changes.append(node('div', 'Todavía no hay cambios en esta versión.', 'empty'));
  detail.cambios.forEach(change => {
    const row = node('div', '', 'change-item');
    const description = node('div');
    description.append(node('strong', `${change.accion === 'eliminar' ? 'Retirado: ' : ''}${change.calle || 'Tramo sin nombre'}`), node('small', formatEndpoints(change)));
    const remove = node('button', 'Quitar', 'row-action delete'); remove.type = 'button';
    remove.addEventListener('click', async () => {
      if (!confirm('¿Quitar este cambio? El tramo volverá a su estado anterior si existía.')) return;
      try { await api(`/api/panel/versiones/${state.selected}/cambios/${change._id}`, { method: 'DELETE' }); await loadVersions(state.selected); feedback('Cambio eliminado.'); }
      catch (error) { feedback(error.message, true); }
    });
    row.append(description, remove); changes.append(row);
  });
  if (!detail.tramos.length) segments.append(node('div', 'Esta versión todavía no tiene tramos.', 'empty'));
  segmentsLayer.clearLayers();
  detail.tramos.forEach(tramo => {
    const row = node('div', '', 'segment-item');
    const description = node('div');
    description.append(node('strong', tramo.calle || 'Tramo sin nombre'), node('small', `${formatEndpoints(tramo)}${tramo.sentido === 'doble' ? ' · Doble sentido' : ''}`));
    const edit = node('button', 'Editar', 'row-action'); edit.type = 'button';
    edit.addEventListener('click', () => editSegment(tramo));
    const remove = node('button', 'Retirar', 'row-action delete'); remove.type = 'button';
    remove.addEventListener('click', async () => {
      if (!confirm('¿Retirar este tramo de la versión seleccionada y las siguientes? El cambio se puede deshacer desde la lista de cambios.')) return;
      try { await api(`/api/panel/versiones/${state.selected}/tramos/${encodeURIComponent(tramo.tramoId || tramo._id)}`, { method: 'DELETE' }); await loadVersions(state.selected); feedback('Tramo retirado en esta versión.'); }
      catch (error) { feedback(error.message, true); }
    });
    row.append(description, edit, remove); segments.append(row);
  });
  refreshSegmentDrawings();
}

function refreshSegmentDrawings() {
  segmentsLayer.clearLayers();
  for (const tramo of state.detail?.tramos || []) {
    if ($('show-active-segments').checked) {
      const a = tramo.cordenadasInicio, b = tramo.cordenadasFin;
      if ([a?.lat, a?.lng, b?.lat, b?.lng].every(Number.isFinite)) {
        L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: '#e13b3b', weight: 4, opacity: .9, interactive: false }).addTo(segmentsLayer);
      }
    } else if ((state.map?.getZoom() >= ZOOM_MINIMO_SENTIDOS && tramo.siempreVisible) || (state.editing && (tramo.tramoId || tramo._id) === state.editing)) drawSegment(tramo);
  }
}

function drawSegment(tramo) {
  const a = tramo.cordenadasInicio, b = tramo.cordenadasFin;
  if (![a?.lat, a?.lng, b?.lat, b?.lng].every(Number.isFinite)) return;
  const latlngs = [[a.lat, a.lng], [b.lat, b.lng]];
  dibujarSentido(latlngs, segmentsLayer, { dobleSentido: tramo.sentido === 'doble', interactive: false });
}

function editSegment(tramo) {
  state.editing = tramo.tramoId || tramo._id;
  state.points = [tramo.cordenadasInicio, tramo.cordenadasFin].map(point => ({ lat: point.lat, lng: point.lng, names: [] }));
  $('street-name').value = tramo.calle || '';
  $('street-direction').value = tramo.sentido || 'unico';
  $('street-always-visible').checked = tramo.siempreVisible === true;
  $('start-street').value = tramo.cordenadasInicio?.calle1 || '';
  $('end-street').value = tramo.cordenadasFin?.calle1 || '';
  $('form-title').textContent = 'Editar tramo';
  $('cancel-edit').hidden = false;
  refreshSegmentDrawings();
  refreshPoints();
  $('segment-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function resetPoints() {
  state.points = []; state.editing = null;
  $('segment-form').reset();
  $('form-title').textContent = 'Agregar un tramo';
  $('cancel-edit').hidden = true;
  refreshSegmentDrawings();
  refreshPoints();
}

function refreshPoints() {
  pointLayer.clearLayers();
  ['a', 'b'].forEach((letter, index) => {
    const point = state.points[index];
    $(`point-${letter}-label`).textContent = point ? `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : 'Sin seleccionar';
    if (point && state.map) L.circleMarker([point.lat, point.lng], { radius: 7, color: '#fff', weight: 2, fillColor: index ? '#d8972d' : '#2878a7', fillOpacity: 1, interactive: false }).bindTooltip(letter.toUpperCase(), { permanent: true, direction: 'top' }).addTo(pointLayer);
  });
  if (state.points.length === 2 && state.map) L.polyline(state.points.map(point => [point.lat, point.lng]), { color: '#d8972d', weight: 3, dashArray: '6 6', interactive: false }).addTo(pointLayer);
  $('map-instruction').textContent = state.activeTab === 'versiones' ? (state.selected ? 'El mapa muestra los sentidos de la versión seleccionada.' : 'Seleccioná una versión para ver sus tramos.') : state.activeTab === 'interes' ? (state.interestSelecting ? 'Hacé clic en el mapa para elegir la ubicación del punto de interés.' : 'Elegí un lugar de la lista o agregá uno en el mapa.') : state.busy ? 'Buscando esquinas o terminaciones cercanas…' : state.points.length === 0 ? 'Acercá el mapa y elegí una esquina o terminación para el punto A.' : state.points.length === 1 ? 'Ahora elegí otra esquina o terminación para el punto B.' : 'Puntos seleccionados. Revisá los datos y guardá el tramo.';
  updateSaveButton();
}

function pointInside(lat, lng, geometry) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(polygon => {
    const ring = polygon[0]; let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

async function findNearestJunction(latlng) {
  const d = 0.00125;
  const bbox = [latlng.lng - d, latlng.lat - d, latlng.lng + d, latlng.lat + d].join(',');
  const response = await fetch(`https://api.openstreetmap.org/api/0.6/map?bbox=${bbox}`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('No se pudieron consultar las esquinas de OpenStreetMap.');
  const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('No se pudieron interpretar los datos de calles.');
  const candidates = new Map();
  const permitted = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']);
  for (const way of xml.querySelectorAll('way')) {
    const tags = Object.fromEntries([...way.querySelectorAll(':scope > tag')].map(tag => [tag.getAttribute('k'), tag.getAttribute('v')]));
    if (!permitted.has(tags.highway)) continue;
    const refs = [...way.querySelectorAll(':scope > nd')].map(item => item.getAttribute('ref'));
    refs.forEach((id, index) => {
      const data = candidates.get(id) || { neighbors: new Set(), names: new Set() };
      if (index > 0) data.neighbors.add(refs[index - 1]);
      if (index < refs.length - 1) data.neighbors.add(refs[index + 1]);
      if (tags.name) data.names.add(tags.name);
      candidates.set(id, data);
    });
  }
  let nearest = null;
  for (const item of xml.querySelectorAll('node')) {
    const candidate = candidates.get(item.getAttribute('id'));
    // Un tramo de OSM puede dividirse por sus atributos sin terminar en una
    // esquina. Contamos conexiones físicas para descartar esos cortes.
    if (!candidate || (candidate.neighbors.size !== 1 && candidate.neighbors.size < 3)) continue;
    const lat = Number(item.getAttribute('lat')), lng = Number(item.getAttribute('lon'));
    if (!pointInside(lat, lng, state.geometry)) continue;
    const distance = state.map.distance(latlng, [lat, lng]);
    if (distance <= 75 && (!nearest || distance < nearest.distance)) nearest = { lat, lng, names: [...candidate.names], distance };
  }
  if (!nearest) throw new Error('No encontramos una esquina o terminación a menos de 75 metros. Acercate y probá de nuevo.');
  return nearest;
}

async function selectPoint(latlng, force = false) {
  if (state.busy && !force) return;
  if (state.map.getZoom() < 15.5) return feedback('Acercá el mapa para elegir una esquina o terminación.', true);
  if (!pointInside(latlng.lat, latlng.lng, state.geometry)) return feedback('Elegí un punto dentro del área del mapa.', true);
  const requestId = ++pointRequestId;
  const versionId = state.selected;
  state.busy = true; refreshPoints(); feedback('');
  try {
    const point = force ? { lat: latlng.lat, lng: latlng.lng, names: [] } : await findNearestJunction(latlng);
    if (requestId !== pointRequestId || state.activeTab !== 'tramos' || state.selected !== versionId) return;
    if (state.points.length >= 2) state.points = [];
    if (state.points.some(existing => existing.lat === point.lat && existing.lng === point.lng)) throw new Error('Elegí dos puntos diferentes.');
    state.points.push(point);
    if (state.points.length === 2) {
      const common = state.points[0].names.filter(name => point.names.includes(name));
      if (common.length === 1 && !$('street-name').value.trim()) $('street-name').value = common[0];
      const street = $('street-name').value.trim();
      const startNames = state.points[0].names.filter(name => name !== street);
      const endNames = point.names.filter(name => name !== street);
      if (startNames.length === 1 && !$('start-street').value.trim()) $('start-street').value = startNames[0];
      if (endNames.length === 1 && !$('end-street').value.trim()) $('end-street').value = endNames[0];
      feedback(common.length === 1 ? `Calle detectada: ${common[0]}. Revisá los nombres antes de guardar.` : 'Revisá que los puntos estén sobre la misma calle y completá los nombres manualmente.');
    } else feedback(force ? 'Punto colocado en la ubicación elegida. Podés escribir los nombres manualmente.' : point.names.length ? `Punto seleccionado: ${point.names.join(' / ')}.` : 'Punto seleccionado. Podés escribir los nombres manualmente.');
  } catch (error) { if (requestId === pointRequestId) feedback(error.message || 'No se pudieron consultar las calles.', true); }
  finally { if (requestId === pointRequestId) { state.busy = false; refreshPoints(); } }
}

function handleSegmentMapClick(event) {
  if (state.busy) return;
  const nearby = (state.detail?.tramos || []).map(tramo => {
    const a = tramo.cordenadasInicio, b = tramo.cordenadasFin;
    if (![a?.lat, a?.lng, b?.lat, b?.lng].every(Number.isFinite)) return null;
    const distance = L.LineUtil.pointToSegmentDistance(event.containerPoint,
      state.map.latLngToContainerPoint([a.lat, a.lng]), state.map.latLngToContainerPoint([b.lat, b.lng]));
    return { tramo, distance };
  }).filter(item => item && item.distance <= 10).sort((a, b) => a.distance - b.distance);
  if (!nearby.length) return selectPoint(event.latlng);

  const content = node('div', '', 'segment-choice');
  content.append(node('strong', '¿Qué querés hacer?'));
  const addPoint = node('button', 'Poner un punto aquí', 'button button-outline');
  addPoint.type = 'button';
  addPoint.addEventListener('click', () => {
    state.map.closePopup();
    selectPoint(event.latlng);
  });
  content.append(addPoint);
  nearby.forEach(({ tramo }) => {
    const edit = node('button', `Editar ${tramo.calle || 'tramo'} (${formatEndpoints(tramo)})`, 'button button-primary');
    edit.type = 'button';
    edit.addEventListener('click', () => {
      state.map.closePopup();
      editSegment(tramo);
    });
    content.append(edit);
  });
  L.DomEvent.disableClickPropagation(content);
  L.popup().setLatLng(event.latlng).setContent(content).openOn(state.map);
}

async function initializeMap() {
  try {
    const [boundaryResponse, styleResponse] = await Promise.all([fetch('/api/limite'), fetch('https://tiles.openfreemap.org/styles/liberty')]);
    if (!boundaryResponse.ok || !styleResponse.ok) throw new Error('No se pudo cargar el mapa');
    state.geometry = await boundaryResponse.json();
    const style = ajustarEstiloMapa(await styleResponse.json());
    const bounds = L.geoJSON(state.geometry).getBounds();
    const map = state.map = L.map('panel-map', { zoomControl: false, maxBounds: bounds, maxBoundsViscosity: 1, zoomSnap: .25 });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.fitBounds(bounds, { padding: [12, 12] });
    maplibreGL({ style, attributionControl: false }).addTo(map);
    map.attributionControl.addAttribution('<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors');
    const polygons = state.geometry.type === 'Polygon' ? [state.geometry.coordinates] : state.geometry.coordinates;
    const world = [[-90, -180], [-90, 180], [90, 180], [90, -180]];
    const holes = polygons.map(polygon => polygon[0].map(([lng, lat]) => [lat, lng]));
    L.polygon([world, ...holes], { stroke: false, fillColor: '#edf1f3', fillOpacity: 1, interactive: false, fillRule: 'evenodd' }).addTo(map);
    L.geoJSON(state.geometry, { style: { color: '#c69030', weight: 1.5, opacity: .75, fillOpacity: 0, interactive: false } }).addTo(map);
    updateMapLayers();
    if (state.activeTab === 'tramos') map.doubleClickZoom.disable();
    map.setMinZoom(map.getZoom());
    map.on('zoomend', refreshSegmentDrawings);
    map.on('click', event => {
      if (state.activeTab === 'interes' && state.interestSelecting) selectInterestLocation(event.latlng);
      else if (state.activeTab === 'tramos') {
        clearTimeout(segmentClickTimer);
        segmentClickTimer = setTimeout(() => {
          if (state.activeTab === 'tramos') handleSegmentMapClick(event);
        }, 400);
      }
    });
    map.on('dblclick', event => {
      if (state.activeTab !== 'tramos') return;
      clearTimeout(segmentClickTimer);
      map.closePopup();
      selectPoint(event.latlng, true);
    });
    $('reset-map').addEventListener('click', () => map.fitBounds(bounds, { padding: [12, 12] }));
    if (state.detail) renderDetails();
  } catch (error) {
    console.error(error); $('map-error').hidden = false;
  }
}

$('version-form').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const version = await api('/api/panel/versiones', { method: 'POST', body: JSON.stringify({ nombre: $('version-name').value }) });
    $('version-form').reset(); await loadVersions(version._id); feedback('Versión creada.');
  } catch (error) { feedback(error.message, true); }
});

document.querySelectorAll('.panel-tab').forEach((tab, index, tabs) => {
  tab.addEventListener('click', () => activateTab(tab.dataset.tab));
  tab.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    activateTab(tabs[(index + delta + tabs.length) % tabs.length].dataset.tab, true);
  });
});
$('segment-version').addEventListener('change', event => {
  if (event.target.value) selectVersion(event.target.value);
});

$('segment-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (state.points.length !== 2 || !state.selected) return;
  const [a, b] = state.points;
  const calle = $('street-name').value;
  const body = { calle, sentido: $('street-direction').value, siempreVisible: $('street-always-visible').checked, tramoId: state.editing, inicio: { lat: a.lat, lng: a.lng, calle1: $('start-street').value, calle2: calle }, fin: { lat: b.lat, lng: b.lng, calle1: $('end-street').value, calle2: calle } };
  try {
    await api(`/api/panel/versiones/${state.selected}/tramos`, { method: 'POST', body: JSON.stringify(body) });
    await loadVersions(state.selected);
    feedback('Tramo guardado en esta versión.');
  }
  catch (error) { feedback(error.message, true); }
});

$('reset-points').addEventListener('click', resetPoints);
$('show-active-segments').addEventListener('change', () => {
  updateMapLayers();
  refreshSegmentDrawings();
});
$('cancel-edit').addEventListener('click', resetPoints);
$('choose-interest-location').addEventListener('click', () => {
  if (!state.map) return interestFeedback('El mapa todavía no está disponible.', true);
  state.interestSelecting = !state.interestSelecting;
  renderInterestLocation();
  if (state.interestSelecting) {
    interestFeedback('Hacé clic sobre el lugar en el mapa.');
    document.getElementById('panel-map').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else interestFeedback('Selección de ubicación cancelada.');
});
$('cancel-interest').addEventListener('click', () => { resetInterest(); interestFeedback(''); });
$('interest-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.connected || !state.interestLocation || state.interestSaving) return;
  const editing = state.interestEditing;
  const datos = { nombre: $('interest-name').value, tipo: $('interest-type').value, direccion: $('interest-address').value, coordenadas: state.interestLocation };
  state.interestSaving = true;
  updateInterestSaveButton();
  try {
    await api(editing ? `/api/panel/puntos-interes/${encodeURIComponent(editing)}` : '/api/panel/puntos-interes', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(datos) });
    resetInterest();
    await loadInterests();
    interestFeedback(editing ? 'Punto de interés actualizado.' : 'Punto de interés guardado.');
  } catch (error) { interestFeedback(error.message, true); }
  finally { state.interestSaving = false; updateInterestSaveButton(); }
});
$('reverse-points').addEventListener('click', () => {
  if (state.points.length !== 2) return feedback('Seleccioná primero los puntos A y B.', true);
  state.points.reverse();
  const start = $('start-street').value; $('start-street').value = $('end-street').value; $('end-street').value = start;
  refreshPoints();
});

initializeMap();
loadVersions();
loadInterests();
