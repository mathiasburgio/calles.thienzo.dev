const express = require('express');
const panel = require('../controllers/panel');
const puntos = require('../controllers/puntosInteres');
const backup = require('../controllers/backup');
const { checkDatabase } = require('../services/db');
const router = express.Router();

function requerirSesion(req, res, next) {
  if (req.session?.administrador) return next();
  if (req.baseUrl.startsWith('/api/panel')) return res.status(401).json({ error: 'Iniciá sesión para acceder al panel.' });
  return res.redirect('/login');
}

router.get('/panel', requerirSesion, panel.obtenerPanel);
router.use('/api/panel', requerirSesion, checkDatabase);
router.get('/api/panel/backup', backup.descargar);
router.post('/api/panel/restore', backup.restaurar);
router.get('/api/panel/versiones', panel.listarVersiones);
router.post('/api/panel/versiones', panel.crearVersion);
router.get('/api/panel/versiones/:id', panel.detalleVersion);
router.put('/api/panel/versiones/:id', panel.actualizarVersion);
router.delete('/api/panel/versiones/:id', panel.eliminarVersion);
router.post('/api/panel/versiones/:id/tramos', panel.guardarTramo);
router.delete('/api/panel/versiones/:id/tramos/:tramoId', panel.quitarTramo);
router.delete('/api/panel/versiones/:id/cambios/:cambioId', panel.eliminarCambio);
router.post('/api/panel/puntos-interes', puntos.crearPunto);
router.put('/api/panel/puntos-interes/:id', puntos.actualizarPunto);
router.delete('/api/panel/puntos-interes/:id', puntos.eliminarPunto);

module.exports = router;
