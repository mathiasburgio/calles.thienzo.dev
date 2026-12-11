const express = require('express');
const usuario = require('../controllers/usuario');
const router = express.Router();

router.get('/login', usuario.mostrarLogin);
router.post('/login', usuario.iniciarSesion);
router.post('/logout', usuario.cerrarSesion);

module.exports = router;
