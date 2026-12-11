const mongoose = require('mongoose');
const booleanPointInPolygon = require('@turf/boolean-point-in-polygon').default;
const { PuntoInteres, TIPOS_PUNTO_INTERES } = require('../models/puntoInteres');
const { obtenerLimiteGeografico } = require('../services/limite');

async function listarPuntos(req, res) {
  const puntos = await PuntoInteres.find().sort({ nombre: 1, _id: 1 }).lean();
  res.json(puntos);
}

async function datosValidos(body = {}) {
  const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
  const direccion = typeof body.direccion === 'string' ? body.direccion.trim() : '';
  const { tipo, coordenadas } = body;
  if (!nombre || nombre.length > 120 || direccion.length > 160 || !TIPOS_PUNTO_INTERES.includes(tipo) || !Number.isFinite(coordenadas?.lat) || !Number.isFinite(coordenadas?.lng) || coordenadas.lat < -90 || coordenadas.lat > 90 || coordenadas.lng < -180 || coordenadas.lng > 180) return null;
  const limite = await obtenerLimiteGeografico();
  if (!booleanPointInPolygon([coordenadas.lng, coordenadas.lat], limite)) return null;
  return { nombre, tipo, direccion, coordenadas: { lat: coordenadas.lat, lng: coordenadas.lng } };
}

async function crearPunto(req, res) {
  const datos = await datosValidos(req.body);
  if (!datos) return res.status(400).json({ error: 'Ingresá un nombre, una categoría y una ubicación dentro del mapa.' });
  res.status(201).json(await PuntoInteres.create(datos));
}

async function actualizarPunto(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Identificador inválido.' });
  const datos = await datosValidos(req.body);
  if (!datos) return res.status(400).json({ error: 'Ingresá un nombre, una categoría y una ubicación dentro del mapa.' });
  const punto = await PuntoInteres.findByIdAndUpdate(req.params.id, datos, { new: true, runValidators: true });
  if (!punto) return res.status(404).json({ error: 'No se encontró el punto de interés.' });
  res.json(punto);
}

async function eliminarPunto(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Identificador inválido.' });
  const punto = await PuntoInteres.findByIdAndDelete(req.params.id);
  if (!punto) return res.status(404).json({ error: 'No se encontró el punto de interés.' });
  res.status(204).end();
}

module.exports = { listarPuntos, crearPunto, actualizarPunto, eliminarPunto };
