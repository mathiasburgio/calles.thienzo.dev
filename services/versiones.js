const VersionMapa = require('../models/versionMapa');
const SentidoCalle = require('../models/sentidoCalles');

function aplicarCambios(cambios) {
  const tramos = new Map();
  for (const cambio of cambios) {
    const id = cambio.tramoId || String(cambio._id);
    if (cambio.accion === 'eliminar') tramos.delete(id);
    else tramos.set(id, cambio);
  }
  return [...tramos.values()];
}

async function obtenerEstado(versionId) {
  const versiones = await VersionMapa.find().sort({ orden: 1, _id: 1 }).lean();
  const indice = versiones.findIndex(version => String(version._id) === String(versionId));
  if (indice < 0) return null;
  const hasta = versiones.slice(0, indice + 1);
  const cambios = await SentidoCalle.find({ version: { $in: hasta.map(version => String(version._id)) } }).sort({ createdAt: 1, _id: 1 }).lean();
  const porVersion = new Map(hasta.map(version => [String(version._id), []]));
  cambios.forEach(cambio => porVersion.get(cambio.version)?.push(cambio));
  const acumulados = hasta.flatMap(version => porVersion.get(String(version._id)));
  return { version: versiones[indice], versiones, cambios: porVersion.get(String(versionId)), tramos: aplicarCambios(acumulados) };
}

function paraMapa(tramo) {
  return {
    id: tramo.tramoId || String(tramo._id),
    calle: tramo.calle,
    sentido: tramo.sentido || 'unico',
    siempreVisible: tramo.siempreVisible === true,
    desde: { calle: tramo.cordenadasInicio?.calle1 || '', coordenadas: [tramo.cordenadasInicio?.lat, tramo.cordenadasInicio?.lng] },
    hasta: { calle: tramo.cordenadasFin?.calle1 || '', coordenadas: [tramo.cordenadasFin?.lat, tramo.cordenadasFin?.lng] }
  };
}

module.exports = { obtenerEstado, aplicarCambios, paraMapa };
