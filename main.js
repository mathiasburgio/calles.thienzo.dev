const express = require('express');
require('dotenv').config({ quiet: true });
const path = require('path');
const session = require('express-session');
const { randomBytes } = require('crypto');
const routes = require('./routes');
const panelRoutes = require('./routes/panel');
const usuarioRoutes = require('./routes/usuario');
const { connectDB } = require('./services/db');
const { estaRestaurando } = require('./services/backup');

const app = express();
const port = process.env.PORT || 3000;

app.use('/api/panel/restore', express.json({ limit: '25mb' }));
app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: false, limit: '32kb' }));
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(session({
  secret: process.env.SESSION_SECRET || randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', (req, res, next) => estaRestaurando() ? res.status(503).json({ error: 'Hay una restauración en curso. Volvé a intentar en unos momentos.' }) : next());
app.use('/vendor/leaflet', express.static(path.join(__dirname, 'node_modules', 'leaflet', 'dist')));
app.use('/vendor/maplibre', express.static(path.join(__dirname, 'node_modules', 'maplibre-gl', 'dist')));
app.use('/vendor/maplibre-leaflet', express.static(path.join(__dirname, 'node_modules', '@maplibre', 'maplibre-gl-leaflet', 'dist')));
app.use('/', routes);
app.use('/', usuarioRoutes);
app.use('/', panelRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El archivo es demasiado grande. El máximo es 25 MB.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'El archivo JSON no es válido.' });
  if (err.code === 11000) return res.status(409).json({ error: 'La operación entró en conflicto con otra. Volvé a intentarlo.' });
  res.status(500).json({ error: 'No se pudo completar la operación.' });
});

app.listen(port, error => {
  if (error) {
    const mensaje = error.code === 'EADDRINUSE'
      ? `El puerto ${port} ya está en uso.`
      : error.message;
    console.error(`No se pudo iniciar el servidor. ${mensaje}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Servidor iniciado en el puerto ${port}`);
  connectDB();
});
