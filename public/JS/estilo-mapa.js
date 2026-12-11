export function ajustarEstiloMapa(style) {
  for (const layer of style.layers) {
    if (layer.type !== 'symbol') continue;

    // Conservar solo los nombres de calles; los lugares y sus símbolos se
    // administran por separado desde el panel de puntos de interés.
    const esNombreDeCalle = layer['source-layer'] === 'transportation_name'
      && layer.id.startsWith('highway-name-')
      && layer.layout?.['text-field'];

    if (esNombreDeCalle) {
      layer.layout = { ...layer.layout };
      delete layer.layout['icon-image'];
    } else {
      layer.layout = { ...layer.layout, visibility: 'none' };
    }
  }
  return style;
}
