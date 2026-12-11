import * as L from 'leaflet';
import { maplibreGL } from '/vendor/maplibre-leaflet/leaflet-maplibre-gl.mjs';
import { crearMarcadorInteres } from './puntos-interes.js';
import { ajustarEstiloMapa } from './estilo-mapa.js';
import { dibujarSentido, ZOOM_MINIMO_SENTIDOS } from './sentido-animado.js';

const themeButton = document.getElementById('theme-toggle');
const themeLabel = document.getElementById('theme-label');
const preferredTheme = localStorage.getItem('map-theme');

function setTheme(dark) {
  document.body.classList.toggle('dark', dark);
  themeButton.setAttribute('aria-pressed', String(dark));
  themeLabel.textContent = dark ? 'Modo claro' : 'Modo oscuro';
  if (window.mapMask) window.mapMask.setStyle({ fillColor: dark ? '#101e2c' : '#edf1f3' });
}

setTheme(preferredTheme === 'dark');
themeButton.addEventListener('click', () => {
  const dark = !document.body.classList.contains('dark');
  setTheme(dark);
  localStorage.setItem('map-theme', dark ? 'dark' : 'light');
});

function initializeDirections(map) {
  const buttons = document.getElementById('version-buttons');
  const select = document.getElementById('version-select');
  const message = document.getElementById('version-message');
  const status = document.getElementById('direction-status');
  const detail = document.getElementById('street-detail');
  map.createPane('directions');
  map.getPane('directions').style.zIndex = 350;
  const layer = L.layerGroup().addTo(map);
  const selectionLayer = L.layerGroup().addTo(map);
  let selected = null;
  let requestId = 0;
  let displayed = [];
  let effective = [];
  let selectedDrawing = null;
  let selectedSegment = null;
  let selectedLayerListener = null;

  function updateStatus(text) {
    status.textContent = `ⓘ ${text}`;
  }

  function drawSegment(segment, target = layer) {
    const start = segment.desde?.coordenadas;
    const end = segment.hasta?.coordenadas;
    if (!Array.isArray(start) || !Array.isArray(end)) return;
    const points = [start, ...(segment.trazado || []), end];
    if (points.some(point => !Array.isArray(point) || point.length !== 2 || point.some(value => !Number.isFinite(value)))) return;
    const drawing = dibujarSentido(points, target, { pane: 'directions', dobleSentido: segment.sentido === 'doble' });
    if (!drawing) return;
    const { line, marker } = drawing;
    const choose = event => {
      L.DomEvent.stopPropagation(event);
      chooseSegment(segment, drawing);
    };
    line.on('click', choose);
    marker.on('click', choose);
    return drawing;
  }

  function clearSelection() {
    if (selectedDrawing) {
      selectedDrawing.marker.off('layeradd', selectedLayerListener);
      selectedDrawing.marker.eachLayer(arrow => arrow.getElement()?.classList.remove('sentido-seleccionado'));
    }
    selectionLayer.clearLayers();
    selectedDrawing = null;
    selectedSegment = null;
    detail.hidden = true;
    detail.replaceChildren();
  }

  function chooseSegment(segment, drawing) {
    if (!map.hasLayer(layer)) drawing = null;
    if (drawing && selectionLayer.hasLayer(drawing.marker)) drawing = null;
    clearSelection();
    if (!drawing) drawing = drawSegment(segment, selectionLayer);
    if (!drawing) return;
    selectedDrawing = drawing;
    selectedSegment = segment;
    const paint = arrow => arrow.getElement()?.classList.add('sentido-seleccionado');
    drawing.marker.eachLayer(paint);
    selectedLayerListener = event => paint(event.layer);
    drawing.marker.on('layeradd', selectedLayerListener);
    for (const [label, point] of [['A', segment.desde.coordenadas], ['B', segment.hasta.coordenadas]]) {
      L.marker(point, { interactive: false, icon: L.divIcon({ className: 'sentido-extremo', html: label, iconSize: [24, 24], iconAnchor: [12, 12] }) }).addTo(selectionLayer);
    }
    const title = document.createElement('strong');
    title.textContent = segment.calle || 'Tramo de calle';
    detail.appendChild(title);
    for (const text of [`Versión: ${segment.versionNombre || 'seleccionada'}`, ...(segment.sentido === 'doble' ? ['Doble sentido'] : []), `Desde: ${segment.desde.calle || 'inicio del tramo'}`, `Hasta: ${segment.hasta.calle || 'final del tramo'}`]) {
      const row = document.createElement('span');
      row.textContent = text;
      detail.appendChild(row);
    }
    detail.hidden = false;
  }

  function updateDirectionZoom() {
    const visible = map.getZoom() >= ZOOM_MINIMO_SENTIDOS;
    if (!visible && selectedDrawing && layer.hasLayer(selectedDrawing.marker)) {
      const segment = selectedSegment;
      map.removeLayer(layer);
      chooseSegment(segment, null);
    } else if (visible && !map.hasLayer(layer)) {
      layer.addTo(map);
    } else if (!visible && map.hasLayer(layer)) {
      map.removeLayer(layer);
    }
  }
  map.on('zoomend', updateDirectionZoom);
  updateDirectionZoom();

  function distanceToSegment(point, segment) {
    const coords = [segment.desde?.coordenadas, ...(segment.trazado || []), segment.hasta?.coordenadas];
    if (coords.some(p => !Array.isArray(p) || p.length !== 2 || p.some(n => !Number.isFinite(n)))) return Infinity;
    return Math.min(...coords.slice(1).map((p, i) => L.LineUtil.pointToSegmentDistance(point, map.latLngToContainerPoint(coords[i]), map.latLngToContainerPoint(p))));
  }

  map.on('click', event => {
    const shownIds = new Set(displayed.map(item => item.segment.id));
    const previous = effective.filter(item => !shownIds.has(item.segment.id));
    const closest = [...displayed, ...previous].map(item => ({ item, distance: distanceToSegment(event.containerPoint, item.segment) })).filter(item => item.distance <= 10).sort((a, b) => a.distance - b.distance)[0]?.item;
    if (closest) return chooseSegment(closest.segment, closest.drawing);
    clearSelection();
    updateStatus('No hay un recorrido cargado para esta ubicación.');
  });

  async function selectVersion(version) {
    selected = version._id;
    const currentRequest = ++requestId;
    buttons.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.versionId === selected)));
    select.value = selected;
    clearSelection();
    layer.clearLayers();
    displayed = [];
    effective = [];
    message.hidden = true;
    updateStatus(`Cargando ${version.nombre}…`);
    try {
      const response = await fetch(`/api/versiones/${encodeURIComponent(selected)}/sentidos`);
      if (!response.ok) throw new Error('No se pudieron cargar los sentidos de esta versión.');
      const data = await response.json();
      if (currentRequest !== requestId) return;
      if (!Array.isArray(data.tramos)) throw new Error('Los sentidos recibidos no tienen un formato válido.');
      displayed = data.tramos.filter(segment => segment.siempreVisible).map(segment => ({ segment, drawing: drawSegment(segment) })).filter(item => item.drawing);
      effective = data.tramos.map(segment => ({ segment }));
      updateStatus(data.tramos.length ? `${version.nombre}: ${data.tramos.length} tramos. Hacé clic en una calle para ver su sentido.` : `${version.nombre} todavía no tiene tramos cargados.`);
    } catch (error) {
      if (currentRequest !== requestId) return;
      console.error(error);
      message.textContent = error.message || 'No se pudieron cargar los sentidos de esta versión.';
      message.hidden = false;
      updateStatus(message.textContent);
    }
  }

  async function loadVersions() {
    try {
      const response = await fetch('/api/versiones');
      if (!response.ok) throw new Error('No se pudieron cargar las versiones.');
      const versions = await response.json();
      if (!Array.isArray(versions)) throw new Error('Formato de versiones inválido.');
      buttons.replaceChildren();
      select.replaceChildren();
      if (!versions.length) {
        select.add(new Option('Todavía no hay versiones', ''));
        message.textContent = 'Todavía no hay versiones disponibles.';
        updateStatus(message.textContent);
        return;
      }
      versions.forEach(version => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'version-button';
        button.dataset.versionId = version._id;
        button.textContent = version.nombre;
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => selectVersion(version));
        buttons.appendChild(button);
        select.add(new Option(version.nombre, version._id));
      });
      select.disabled = false;
      select.addEventListener('change', () => {
        const version = versions.find(item => item._id === select.value);
        if (version) selectVersion(version);
      });
      await selectVersion(versions[versions.length - 1]);
    } catch (error) {
      console.error(error);
      buttons.replaceChildren();
      select.replaceChildren(new Option('Versiones no disponibles', ''));
      select.disabled = true;
      message.textContent = 'No se pudieron cargar las versiones del mapa.';
      message.hidden = false;
      updateStatus(message.textContent);
    }
  }

  loadVersions();
}

async function initializeMap() {
  try {
    const [response, styleResponse] = await Promise.all([
      fetch('/api/limite'),
      fetch('https://tiles.openfreemap.org/styles/liberty')
    ]);
    if (!response.ok) throw new Error('No se pudo cargar el límite');
    if (!styleResponse.ok) throw new Error('No se pudo cargar el estilo del mapa');
    const geometry = await response.json();
    const style = ajustarEstiloMapa(await styleResponse.json());
    const area = L.geoJSON(geometry);
    const bounds = area.getBounds();
    const map = L.map('map', { zoomControl: false, maxBounds: bounds, maxBoundsViscosity: 1, zoomSnap: 0.25 });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.fitBounds(bounds, { animate: false, padding: [12, 12] });
    maplibreGL({ style, attributionControl: false }).addTo(map);
    map.attributionControl.addAttribution('<a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> · &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors');

    // La máscara cubre el exterior del límite descargado de OpenStreetMap.
    const rings = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const world = [[-90, -180], [-90, 180], [90, 180], [90, -180]];
    const holes = rings.map(polygon => polygon[0].map(([lng, lat]) => [lat, lng]));
    window.mapMask = L.polygon([world, ...holes], { stroke: false, fillColor: document.body.classList.contains('dark') ? '#101e2c' : '#edf1f3', fillOpacity: 1, interactive: false, fillRule: 'evenodd' }).addTo(map);
    L.geoJSON(geometry, { style: { color: '#c69030', weight: 1.5, opacity: 0.75, fillOpacity: 0, interactive: false } }).addTo(map);

    initializeDirections(map);
    const puntosLayer = L.layerGroup().addTo(map);
    fetch('/api/puntos-interes').then(response => {
      if (!response.ok) throw new Error('No se pudieron cargar los puntos de interés.');
      return response.json();
    }).then(puntos => {
      if (!Array.isArray(puntos)) throw new Error('Formato de puntos inválido.');
      puntos.forEach(punto => crearMarcadorInteres(punto)?.addTo(puntosLayer));
    }).catch(error => {
      console.error(error);
      document.getElementById('points-error').hidden = false;
    });

    function updateMinimumZoom() {
      map.setMinZoom(0);
      map.setMinZoom(map.getBoundsZoom(bounds, false, [24, 24]));
    }
    updateMinimumZoom();
    map.setView([-35.3965, -59.3315], map.getMinZoom() + 0.75, { animate: false });
    window.addEventListener('resize', updateMinimumZoom);
    new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(document.getElementById('map'));
  } catch (error) {
    console.error(error);
    document.getElementById('map-error').hidden = false;
  }
}

initializeMap();

