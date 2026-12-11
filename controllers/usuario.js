const path = require('path');
const { timingSafeEqual, createHash } = require('crypto');

function mostrarLogin(req, res) {
  if (req.session.administrador) return res.redirect('/panel');
  res.sendFile(path.join(__dirname, '..', 'public', 'HTML', 'login.html'));
}

function iguales(a, b) {
  const hash = value => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}

function iniciarSesion(req, res, next) {
  const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) return res.status(503).json({ error: 'El acceso no está configurado.' });
  if (!iguales(email, adminEmail) || !iguales(password, adminPassword)) return res.status(401).json({ error: 'Email o contraseña incorrectos.' });
  req.session.regenerate(error => {
    if (error) return next(error);
    req.session.administrador = true;
    req.session.save(error => error ? next(error) : res.json({ ok: true }));
  });
}

function cerrarSesion(req, res, next) {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie('connect.sid', { path: '/' });
    res.redirect('/login');
  });
}

module.exports = { mostrarLogin, iniciarSesion, cerrarSesion };
