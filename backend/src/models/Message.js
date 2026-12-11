const mongoose = require('mongoose');

// Participants are immutable. No client-supplied sender or conversation owner is trusted.
const schema = new mongoose.Schema({
  from: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  to: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  conversationKey: { type: String, required: true, immutable: true, maxlength: 49 },
  message: { type: String, required: true, maxlength: 2000, immutable: true },
  clientMessageId: { type: String, required: true, maxlength: 100, immutable: true },
  readAt: { type: Date, default: null },
}, { timestamps: true, collection: 'messages' });
schema.index({ from: 1, clientMessageId: 1 }, { unique: true });
schema.index({ conversationKey: 1, _id: -1 });
schema.index({ from: 1, _id: -1 });
schema.index({ to: 1, _id: -1 });
schema.index({ from: 1, createdAt: -1 });
schema.index({ to: 1, from: 1, readAt: 1, _id: -1 });
module.exports = mongoose.model('Message', schema);
