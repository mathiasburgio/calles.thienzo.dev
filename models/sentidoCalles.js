const mongoose = require('mongoose');

const sentidoCalleSchema = new mongoose.Schema({
    version: { type: String, required: true, index: true},
    tramoId: { type: String, index: true },
    calle: { type: String, default: '' },
    sentido: { type: String, enum: ['unico', 'doble'], default: 'unico' },
    siempreVisible: { type: Boolean, default: false },
    accion: { type: String, enum: ['establecer', 'eliminar'], default: 'establecer' },
    cordenadasInicio: {
      lat: Number,
      lng: Number,
      calle1: String,
      calle2: String,
    },
    cordenadasFin: {
      lat: Number,
      lng: Number,
      calle1: String,
      calle2: String,
    },
}, { timestamps: true });

sentidoCalleSchema.index(
  { version: 1, tramoId: 1 }, 
  { unique: true, partialFilterExpression: { 
      tramoId: { $type: 'string' } 
    } 
  }
);
module.exports = mongoose.models.SentidoCalle || mongoose.model('SentidoCalle', sentidoCalleSchema);
