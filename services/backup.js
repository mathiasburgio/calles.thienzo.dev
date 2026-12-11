const mongoose = require('mongoose');
const { randomBytes } = require('crypto');
const { EJSON } = mongoose.mongo.BSON;

const PREFIJO = '__calles_restore_';
let restaurando = false;

function nombreValido(nombre) {
  return typeof nombre === 'string' && nombre.length > 0 && Buffer.byteLength(nombre, 'utf8') <= 120 && !nombre.startsWith('system.') && !nombre.startsWith(PREFIJO) && !/[\0$]/.test(nombre);
}

async function nombresColecciones(db) {
  const lista = await db.listCollections({}, { nameOnly: false }).toArray();
  if (lista.some(item => item.name.startsWith(PREFIJO))) throw new Error('Hay una restauración anterior pendiente de revisión.');
  const colecciones = lista.filter(item => !item.name.startsWith('system.'));
  if (colecciones.some(item => item.type !== 'collection' || !nombreValido(item.name))) throw new Error('La base contiene una colección o vista no compatible con esta copia.');
  return colecciones.map(item => item.name).sort();
}

async function crearBackup() {
  const db = mongoose.connection.db;
  const nombres = await nombresColecciones(db);
  const colecciones = [];
  for (const nombre of nombres) {
    const collection = db.collection(nombre);
    colecciones.push({ nombre, documentos: await collection.find().toArray(), indices: await collection.indexes() });
  }
  return EJSON.serialize({ formato: 'calles-rp-backup', version: 1, fecha: new Date(), colecciones }, { relaxed: false });
}

async function restaurarBackup(archivo) {
  if (restaurando) throw new Error('Ya hay una restauración en curso.');
  restaurando = true;
  const db = mongoose.connection.db;
  const token = randomBytes(8).toString('hex');
  const temporales = [];
  const originales = [];
  const publicados = [];
  let finalizado = false;
  try {
    let data;
    try { data = EJSON.deserialize(archivo, { relaxed: false }); } catch { throw new Error('El archivo no contiene datos válidos.'); }
    if (!data || data.formato !== 'calles-rp-backup' || Number(data.version) !== 1 || !Array.isArray(data.colecciones)) throw new Error('El archivo no es una copia válida de Calles RP.');
    const vistos = new Set();
    for (const item of data.colecciones) {
      if (!item || !nombreValido(item.nombre) || vistos.has(item.nombre) || !Array.isArray(item.documentos) || !Array.isArray(item.indices)) throw new Error('La copia contiene colecciones inválidas o duplicadas.');
      if (item.documentos.some(doc => !doc || typeof doc !== 'object' || Array.isArray(doc) || doc._id === undefined)) throw new Error('La copia contiene documentos inválidos.');
      vistos.add(item.nombre);
    }
    const actuales = await nombresColecciones(db);
    for (let i = 0; i < data.colecciones.length; i++) {
      const item = data.colecciones[i];
      const temporal = `${PREFIJO}${token}_nuevo_${i}`;
      await db.createCollection(temporal);
      temporales.push(temporal);
      const collection = db.collection(temporal);
      if (item.documentos.length) await collection.insertMany(item.documentos, { ordered: true });
      for (const index of item.indices) {
        if (!index || typeof index !== 'object' || !index.key || typeof index.key !== 'object' || typeof index.name !== 'string') throw new Error('La copia contiene índices inválidos.');
        if (index.name === '_id_') continue;
        const { key, v, ns, ...opciones } = index;
        await collection.createIndex(key, opciones);
      }
    }
    for (let i = 0; i < actuales.length; i++) {
      const guardado = `${PREFIJO}${token}_original_${i}`;
      await db.collection(actuales[i]).rename(guardado);
      originales.push({ nombre: actuales[i], guardado });
    }
    for (let i = 0; i < data.colecciones.length; i++) {
      await db.collection(temporales[i]).rename(data.colecciones[i].nombre);
      publicados.push(data.colecciones[i].nombre);
    }
    finalizado = true;
    let limpiezaPendiente = false;
    for (const original of originales) {
      try { await db.collection(original.guardado).drop(); }
      catch (error) { console.error('No se pudo limpiar la colección anterior:', error); limpiezaPendiente = true; }
    }
    return { colecciones: data.colecciones.length, limpiezaPendiente };
  } catch (error) {
    if (!finalizado) {
      const fallos = [];
      for (const nombre of publicados.reverse()) {
        try { await db.collection(nombre).drop(); } catch (e) { fallos.push(e); }
      }
      for (const original of originales.reverse()) {
        try { await db.collection(original.guardado).rename(original.nombre); } catch (e) { fallos.push(e); }
      }
      for (const temporal of temporales.slice(publicados.length)) {
        try { await db.collection(temporal).drop(); } catch (e) { if (e.codeName !== 'NamespaceNotFound') fallos.push(e); }
      }
      if (fallos.length) throw new Error('La restauración falló y no se pudo recuperar todo automáticamente. Las colecciones originales se conservaron con el prefijo __calles_restore_.');
    }
    throw error;
  } finally { restaurando = false; }
}

module.exports = { crearBackup, restaurarBackup, estaRestaurando: () => restaurando };
