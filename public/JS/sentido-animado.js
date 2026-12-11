import * as L from 'leaflet';

// Debajo de este acercamiento las flechas se superponen y resultan difíciles de leer.
export const ZOOM_MINIMO_SENTIDOS = 15.5;

export function dibujarSentido(points, layer, options = {}) {
  const longitudes = points.slice(1).map((point, i) => L.latLng(points[i]).distanceTo(L.latLng(point)));
  const total = longitudes.reduce((sum, length) => sum + length, 0);
  if (!total) return null;
  const pane = options.pane ? { pane: options.pane } : {};
  const line = L.polyline(points, { ...pane, opacity: 0, weight: 18, interactive: options.interactive !== false }).addTo(layer);
  const marker = L.featureGroup();
  const icon = L.divIcon({ className: `sentido-animado${options.dobleSentido ? ' sentido-doble' : ''}`, html: '<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15 12 8l7 7"/></svg></span>', iconSize: [24, 24], iconAnchor: [12, 12] });
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const duration = Math.max(3000, total * 30);
  let map, frame, arrows = [];

  function actualizarCantidad() {
    const pixels = points.slice(1).reduce((sum, point, i) => sum + map.project(points[i], map.getZoom()).distanceTo(map.project(point, map.getZoom())), 0);
    const cantidad = Math.max(1, Math.min(12, Math.floor(pixels / 32)));
    const totalFlechas = cantidad * (options.dobleSentido ? 2 : 1);
    while (arrows.length < totalFlechas) {
      const arrow = L.marker(points[0], { ...pane, icon, interactive: options.interactive !== false });
      arrows.push(arrow);
      marker.addLayer(arrow);
    }
    while (arrows.length > totalFlechas) marker.removeLayer(arrows.pop());
  }

  function render(time) {
    const offset = reducedMotion.matches ? 0.5 : (time % duration) / duration;
    arrows.forEach((arrow, arrowIndex) => {
      const reverse = options.dobleSentido && arrowIndex % 2 === 1;
      const countPerDirection = arrows.length / (options.dobleSentido ? 2 : 1);
      const number = options.dobleSentido ? Math.floor(arrowIndex / 2) : arrowIndex;
      const progress = (offset + number / countPerDirection) % 1;
      let distance = total * (reverse ? 1 - progress : progress);
      let index = 0;
      while (index < longitudes.length - 1 && distance > longitudes[index]) distance -= longitudes[index++];
      const a = points[index], b = points[index + 1];
      const fraction = longitudes[index] ? distance / longitudes[index] : 0;
      const position = L.latLng(a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction);
      arrow.setLatLng(position);
      const angle = Math.atan2((b[1] - a[1]) * Math.cos((a[0] + b[0]) / 2 * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI;
      const element = arrow.getElement();
      if (element) {
        const pixel = map.project(position, map.getZoom()).subtract(map.getPixelOrigin());
        if (options.dobleSentido) {
          const side = reverse ? -7 : 7;
          const radians = angle * Math.PI / 180;
          pixel.x += Math.cos(radians) * side;
          pixel.y += Math.sin(radians) * side;
        }
        element.style.transform = `translate3d(${pixel.x}px, ${pixel.y}px, 0)`;
        element.style.setProperty('--angle', `${angle + (reverse ? 180 : 0)}deg`);
      }
    });
    frame = requestAnimationFrame(render);
  }

  marker.on('add', event => {
    map = event.target._map;
    actualizarCantidad();
    map.on('zoomend', actualizarCantidad);
    frame = requestAnimationFrame(render);
  });
  marker.on('remove', () => {
    cancelAnimationFrame(frame);
    map.off('zoomend', actualizarCantidad);
  });
  marker.addTo(layer);
  return { line, marker };
}
