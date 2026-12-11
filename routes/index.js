const express = require('express');
const { obtenerVista, obtenerSentidos, obtenerLimite, obtenerVersiones, obtenerSentidosDeVersion } = require('../controllers');
const { checkDatabase } = require('../services/db');
const { listarPuntos } = require('../controllers/puntosInteres');

const router = express.Router();

router.get('/', obtenerVista);
router.get('/api/sentidos', checkDatabase, obtenerSentidos);
router.get('/api/versiones', checkDatabase, obtenerVersiones);
router.get('/api/versiones/:id/sentidos', checkDatabase, obtenerSentidosDeVersion);
router.get('/api/puntos-interes', checkDatabase, listarPuntos);
router.get('/api/limite', obtenerLimite);

module.exports = router;
