const mongoose = require('mongoose');

const outboxSchema = new mongoose.Schema({
    _id: { type: String, required: true }, // UUID
    eventType: { type: String, required: true },
    payload: { type: Object, required: true },
    status: {
        type: String,
        enum: ['PENDING', 'PROCESSED', 'FAILED'],
        default: 'PENDING'
    },
    createdAt: { type: Date, default: Date.now },
    processedAt: { type: Date }
});

module.exports = mongoose.model('Outbox', outboxSchema);
