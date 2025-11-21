const mongoose = require('mongoose');

const pledgeSchema = new mongoose.Schema({
  _id: { type: String, required: true }, // UUID
  userId: { type: String, required: true },
  campaignId: { type: String, required: true },
  amount: { type: Number, required: true },
  currency: { type: String, default: 'BDT' },
  status: {
    type: String,
    enum: ['CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED'],
    default: 'CREATED'
  },
  idempotencyKey: { type: String, unique: true, required: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

// Optimistic Concurrency Control (optional but good)
pledgeSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

module.exports = mongoose.model('Pledge', pledgeSchema);
