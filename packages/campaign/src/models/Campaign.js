const mongoose = require('mongoose');

const campaignSchema = new mongoose.Schema({
    _id: { type: String, required: true }, // UUID
    title: { type: String, required: true },
    description: { type: String },
    targetAmount: { type: Number, required: true },
    currentAmount: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
    version: { type: Number, default: 0 } // For Optimistic Concurrency
});

// Optimistic Concurrency Control
campaignSchema.pre('save', function (next) {
    this.increment(); // Increment version
    next();
});

module.exports = mongoose.model('Campaign', campaignSchema);
