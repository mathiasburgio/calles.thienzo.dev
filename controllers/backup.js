const backup = require('../services/backup');

async function descargar(req, res) {
  const data = await backup.crearBackup();
  const fecha = new Date().toISOString().slice(0, 10);
  res.set('Cache-Control', 'no-store');
  res.attachment(`calles-rp-backup-${fecha}.json`);
  res.type('application/json').send(JSON.stringify(data, null, 2));
}

async function restaurar(req, res) {
  try {
    const resultado = await backup.restaurarBackup(req.body);
    res.json({ mensaje: resultado.limpiezaPendiente ? 'Copia restaurada. Quedaron colecciones anteriores pendientes de limpieza.' : 'Copia restaurada correctamente.', ...resultado });
  } catch (error) {
    console.error('Error al restaurar copia:', error);
    res.status(400).json({ error: `No se pudo restaurar la copia: ${error.message}` });
  }
}

module.exports = { descargar, restaurar };
