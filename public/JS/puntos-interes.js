import * as L from 'leaflet';

export const TIPOS_INTERES = {
  bomberos: { nombre: 'Bomberos', dibujo: '<path fill="currentColor" stroke="none" d="M12 22c-4.3 0-7.5-2.9-7.5-6.8 0-2.1.8-4 2.3-5.8 1.3-1.6 2.2-3.7 2.1-6.9 2.8 2.1 4.8 5.1 4.3 8.7 1.2-.6 2.1-1.8 2.1-3.8 2.6 2.2 4.2 4.8 4.2 7.8 0 3.9-3.1 6.8-7.5 6.8Z"/><path fill="#bc4535" stroke="none" d="M12 20.3c-1.9 0-3.1-1.2-3.1-2.9 0-1.1.5-2.2 1.5-3.2.2 1.1.7 1.6 1.2 1.8 0-1.8.8-3.2 2-4.3.2 1.4.9 2.4 1.6 3.2.6.8.9 1.5.9 2.4 0 1.8-1.5 3-4.1 3Z"/>' },
  policia: { nombre: 'Policía', dibujo: '<path d="M12 3 19 6v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3Z"/><path d="m12 7 1 2.2 2.4.3-1.8 1.7.5 2.4-2.1-1.2-2.1 1.2.5-2.4-1.8-1.7 2.4-.3L12 7Z"/>' },
  hospital: { nombre: 'Hospital / salud', dibujo: '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5V4Z"/>' },
  banco: { nombre: 'Banco', dibujo: '<path d="m3 9 9-5 9 5H3ZM5 10v7m5-7v7m4-7v7m5-7v7M3 20h18M4 17h16"/>' },
  municipal: { nombre: 'Municipal', dibujo: '<path d="M4 20V9l8-5 8 5v11M3 20h18M10 20v-6h4v6M8 10h.01M12 10h.01M16 10h.01"/>' },
  educacion: { nombre: 'Educación', dibujo: '<path d="M3 6c3-1 6-1 9 1 3-2 6-2 9-1v12c-3-1-6-1-9 1-3-2-6-2-9-1V6Zm9 1v12"/>' }
};

export function crearMarcadorInteres(punto) {
  const tipo = TIPOS_INTERES[punto.tipo];
  const lat = punto.coordenadas?.lat;
  const lng = punto.coordenadas?.lng;
  if (!tipo || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const svg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${tipo.dibujo}</svg>`;
  const icono = L.divIcon({ className: `poi-marker poi-marker--${punto.tipo}`, html: svg, iconSize: [32, 32], iconAnchor: [16, 16] });
  const marker = L.marker([lat, lng], { icon: icono, title: `${tipo.nombre}: ${punto.nombre}`, riseOnHover: true });
  const popup = document.createElement('div');
  popup.className = 'poi-popup';
  const titulo = document.createElement('strong');
  titulo.textContent = punto.nombre;
  const categoria = document.createElement('span');
  categoria.textContent = tipo.nombre;
  popup.append(titulo, categoria);
  if (punto.direccion) {
    const direccion = document.createElement('span');
    direccion.textContent = punto.direccion;
    popup.append(direccion);
  }
  marker.bindPopup(popup);
  return marker;
}
