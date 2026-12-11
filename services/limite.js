const fs = require('fs/promises');
const path = require('path');
const buffer = require('@turf/buffer').default;

async function obtenerLimiteGeografico() {
  const archivo = path.join(__dirname, '..', 'public', 'JS', 'roque-perez.geojson');
  const contenido = await fs.readFile(archivo, 'utf8');
  const limite = JSON.parse(contenido.replace(/^\uFEFF/, ''));
  return buffer(limite, 500, { units: 'meters', steps: 16 }).geometry;
}

module.exports = { obtenerLimiteGeografico };
