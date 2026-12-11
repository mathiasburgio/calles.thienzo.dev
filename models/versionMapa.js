const mongoose = require('mongoose');

const versionMapaSchema = new mongoose.Schema({
  nombre: { type: String, required: true, trim: true, maxlength: 80 },
  orden: { type: Number, required: true, unique: true }
}, { timestamps: true });

module.exports = mongoose.models.VersionMapa || mongoose.model('VersionMapa', versionMapaSchema);
