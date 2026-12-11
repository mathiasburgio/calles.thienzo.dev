const path = require('path');
const { randomUUID } = require('crypto');
const mongoose = require('mongoose');
const VersionMapa = require('../models/versionMapa');
const SentidoCalle = require('../models/sentidoCalles');
const { obtenerEstado } = require('../services/versiones');
const { ejecutarConTransaccionMongo } = require('../services/db');

function obtenerPanel(req, res) {
  res.sendFile(path.join(__dirname, '..', 'views', 'panel.html'));
}

async function listarVersiones(req, res) {
  const versiones = await VersionMapa.find().sort({ orden: 1, _id: 1 }).lean();
  const cantidades = await SentidoCalle.aggregate([{ $group: { _id: '$version', cantidad: { $sum: 1 } } }]);
  const porVersion = new Map(cantidades.map(item => [item._id, item.cantidad]));
  res.json(versiones.map(version => ({ ...version, cantidadCambios: porVersion.get(String(version._id)) || 0 })));
}

async function crearVersion(req, res) {
  const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim() : '';
  if (!nombre || nombre.length > 80) return res.status(400).json({ error: 'Ingresá un nombre de hasta 80 caracteres.' });
  const ultima = await VersionMapa.findOne().sort({ orden: -1 }).lean();
  const version = await VersionMapa.create({ nombre, orden: (ultima?.orden || 0) + 1 });
  res.status(201).json(version);
}

async function detalleVersion(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Versión inválida.' });
  const estado = await obtenerEstado(req.params.id);
  if (!estado) return res.status(404).json({ error: 'No se encontró la versión.' });
  res.json(estado);
}

async function actualizarVersion(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Versión inválida.' });
  const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim() : '';
  if (!nombre || nombre.length > 80) return res.status(400).json({ error: 'Ingresá un nombre de hasta 80 caracteres.' });
  const version = await VersionMapa.findByIdAndUpdate(req.params.id, { $set: { nombre } }, { new: true, runValidators: true });
  if (!version) return res.status(404).json({ error: 'No se encontró la versión.' });
  res.json(version);
}

async function eliminarVersion(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Versión inválida.' });
  if (!await VersionMapa.exists({ _id: req.params.id })) return res.status(404).json({ error: 'No se encontró la versión.' });
  await ejecutarConTransaccionMongo(async session => {
    const options = session ? { session } : {};
    await SentidoCalle.deleteMany({ version: req.params.id }, options);
    await VersionMapa.deleteOne({ _id: req.params.id }, options);
  });
  res.status(204).end();
}

function coordenadasValidas(punto) {
  return punto && Number.isFinite(punto.lat) && punto.lat >= -90 && punto.lat <= 90 && Number.isFinite(punto.lng) && punto.lng >= -180 && punto.lng <= 180;
}

async function guardarTramo(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Versión inválida.' });
  const estado = await obtenerEstado(req.params.id);
  if (!estado) return res.status(404).json({ error: 'No se encontró la versión.' });
  const { calle, inicio, fin, tramoId } = req.body;
  const sentido = req.body.sentido === undefined ? 'unico' : req.body.sentido;
  if (typeof req.body.siempreVisible !== 'boolean') return res.status(400).json({ error: 'La visibilidad debe ser verdadera o falsa.' });
  if (!['unico', 'doble'].includes(sentido)) return res.status(400).json({ error: 'Elegí un sentido de circulación válido.' });
  const nombre = typeof calle === 'string' ? calle.trim() : '';
  if (!nombre || nombre.length > 100 || !coordenadasValidas(inicio) || !coordenadasValidas(fin) || (inicio.lat === fin.lat && inicio.lng === fin.lng)) {
    return res.status(400).json({ error: 'Ingresá una calle y dos puntos distintos en el mapa.' });
  }
  if (tramoId && !estado.tramos.some(tramo => (tramo.tramoId || String(tramo._id)) === tramoId)) {
    return res.status(400).json({ error: 'El tramo seleccionado no existe en esta versión.' });
  }
  const id = tramoId || randomUUID();
  const siempreVisible = req.body.siempreVisible;
  const texto = value => typeof value === 'string' ? value.trim().slice(0, 100) : '';
  const cambio = await SentidoCalle.findOneAndUpdate(
    { version: req.params.id, tramoId: id },
    { $set: { calle: nombre, sentido, siempreVisible, accion: 'establecer', cordenadasInicio: { lat: inicio.lat, lng: inicio.lng, calle1: texto(inicio.calle1), calle2: texto(inicio.calle2) }, cordenadasFin: { lat: fin.lat, lng: fin.lng, calle1: texto(fin.calle1), calle2: texto(fin.calle2) } } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  res.status(201).json(cambio);
}

async function eliminarCambio(req, res) {
  if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.cambioId)) return res.status(400).json({ error: 'Identificador inválido.' });
  const cambio = await SentidoCalle.findOneAndDelete({ _id: req.params.cambioId, version: req.params.id });
  if (!cambio) return res.status(404).json({ error: 'No se encontró el cambio.' });
  res.status(204).end();
}

async function quitarTramo(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Versión inválida.' });
  const estado = await obtenerEstado(req.params.id);
  if (!estado) return res.status(404).json({ error: 'No se encontró la versión.' });
  const tramo = estado.tramos.find(item => (item.tramoId || String(item._id)) === req.params.tramoId);
  if (!tramo) return res.status(404).json({ error: 'No se encontró el tramo en esta versión.' });
  const cambio = await SentidoCalle.findOneAndUpdate(
    { version: req.params.id, tramoId: req.params.tramoId },
    { $set: { calle: tramo.calle || '', accion: 'eliminar', cordenadasInicio: tramo.cordenadasInicio, cordenadasFin: tramo.cordenadasFin } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  res.json(cambio);
}

module.exports = { obtenerPanel, listarVersiones, crearVersion, detalleVersion, actualizarVersion, eliminarVersion, guardarTramo, eliminarCambio, quitarTramo };
