const path = require('path');
const mongoose = require('mongoose');
const VersionMapa = require('../models/versionMapa');
const { obtenerEstado, paraMapa } = require('../services/versiones');
const { obtenerLimiteGeografico } = require('../services/limite');

function obtenerVista(req, res) {
  res.sendFile(path.join(__dirname, '..', 'public', 'HTML', 'index.html'));
}

async function obtenerSentidos(req, res) {
  const versiones = await VersionMapa.find().sort({ orden: 1, _id: 1 }).lean();
  const actual = versiones.length ? await obtenerEstado(versiones[versiones.length - 1]._id) : null;
  const anterior = versiones.length > 1 ? await obtenerEstado(versiones[versiones.length - 2]._id) : null;
  res.json({ anterior: (anterior?.tramos || []).map(paraMapa), actual: (actual?.tramos || []).map(paraMapa) });
}

async function obtenerVersiones(req, res) {
  const versiones = await VersionMapa.find().select('nombre orden').sort({ orden: 1, _id: 1 }).lean();
  res.json(versiones);
}

async function obtenerSentidosDeVersion(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Versión inválida.' });
  const estado = await obtenerEstado(req.params.id);
  if (!estado) return res.status(404).json({ error: 'No se encontró la versión.' });
  const nombres = new Map(estado.versiones.map(version => [String(version._id), version.nombre]));
  const conVersion = tramo => ({ ...paraMapa(tramo), versionNombre: nombres.get(String(tramo.version)) || '' });
  res.json({ version: estado.version, tramos: estado.tramos.map(conVersion), cambios: estado.cambios.filter(cambio => cambio.accion !== 'eliminar').map(conVersion) });
}

async function obtenerLimite(req, res) {
  res.json(await obtenerLimiteGeografico());
}

module.exports = { obtenerVista, obtenerSentidos, obtenerLimite, obtenerVersiones, obtenerSentidosDeVersion };
