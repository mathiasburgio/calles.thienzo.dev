const mongoose = require('mongoose');

const TIPOS_PUNTO_INTERES = ['bomberos', 'policia', 'hospital', 'banco', 'municipal', 'educacion'];

const puntoInteresSchema = new mongoose.Schema({
  nombre: { type: String, required: true, trim: true, maxlength: 120 },
  tipo: { type: String, required: true, enum: TIPOS_PUNTO_INTERES },
  direccion: { type: String, trim: true, maxlength: 160, default: '' },
  coordenadas: {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 }
  }
}, { timestamps: true });

const PuntoInteres = mongoose.models.PuntoInteres || mongoose.model('PuntoInteres', puntoInteresSchema);
module.exports = { PuntoInteres, TIPOS_PUNTO_INTERES };
