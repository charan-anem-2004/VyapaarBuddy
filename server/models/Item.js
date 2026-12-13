const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  PROFILE: { type: String },
  S_NO: { type: Number },
  HSN_CODE: { type: String },
  CODE: { type: String },
  DESCRIPTION: { type: String },
  WEIGHT_KG_M: { type: Number, default: 0 },
  PROFILE_LEGT: { type: Number, default: 0 },
  LENGT_PACKT: { type: Number, default: 0 },
  PACKS: { type: Number, default: 0 },
  LENGTHS: { type: Number, default: 0 },
  QTY: { type: Number, default: 0 },
  RATE: { type: Number, default: 0 },
  AMOUNT: { type: Number, default: 0 },
}, { timestamps: true });

module.exports = mongoose.model('Item', itemSchema);
