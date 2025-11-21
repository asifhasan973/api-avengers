const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config();

// Simple Outbox Schema (Reading from Donation DB)
const outboxSchema = new mongoose.Schema({
    _id: String,
    eventType: String,
    payload: Object,
    status: String
});
const Outbox = mongoose.model('Outbox', outboxSchema);

const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true, maxPoolSize: 10 });
        console.log('Notification Service DB Connected');
    } catch (err) {
        console.error('DB Connection Error', err);
    }
};

// Poll for events (Simulating a Consumer)
const pollEvents = async () => {
    try {
        // In a real world, we'd use a message broker.
        // Here we just "listen" by polling processed events to simulate sending emails.
        // Note: This is a hack for the hackathon. 
        // Realistically, the Donation Service marked them PROCESSED.
        // We might want to look for a different status or just log "New Event Detected" if we had a shared bus.
        // For now, let's just keep the service alive and log that it's ready.
        console.log('Notification Service: Waiting for events...');
    } catch (error) {
        console.error(error);
    }
};

const start = async () => {
    await connectDB();
    setInterval(pollEvents, 10000);
};

start();
