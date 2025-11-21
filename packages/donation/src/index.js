const express = require('express');
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const dotenv = require('dotenv');
const { createClient } = require('redis');

const connectDB = require('./db');
const Pledge = require('./models/Pledge');
const Outbox = require('./models/Outbox');

dotenv.config();

const app = express();
app.use(express.json());

// Prometheus Metrics
const client = require('prom-client');
const collectDefaultMetrics = client.collectDefaultMetrics;
collectDefaultMetrics({ register: client.register });

const httpRequestDurationMicroseconds = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'Duration of HTTP requests in seconds',
    labelNames: ['method', 'route', 'code'],
    buckets: [0.1, 0.3, 0.5, 0.7, 1, 3, 5, 7, 10]
});

const httpRequestsTotal = new client.Counter({
    name: 'http_requests_total',
    help: 'Total number of HTTP requests',
    labelNames: ['method', 'route', 'code']
});

app.use((req, res, next) => {
    const end = httpRequestDurationMicroseconds.startTimer();
    res.on('finish', () => {
        end({ method: req.method, route: req.path, code: res.statusCode });
        httpRequestsTotal.inc({ method: req.method, route: req.path, code: res.statusCode });
    });
    next();
});

app.get('/metrics', async (req, res) => {
    res.set('Content-Type', client.register.contentType);
    res.end(await client.register.metrics());
});

// Redis Client or In-Memory Fallback
let redisClient;
const memoryStore = new Map();

const initRedis = async () => {
    try {
        redisClient = createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });
        redisClient.on('error', (err) => console.log('Redis Client Error', err));
        await redisClient.connect();
        console.log('Connected to Redis');
    } catch (err) {
        console.log('Redis connection failed, using In-Memory Store (Fallback)');
        redisClient = {
            get: async (key) => memoryStore.get(key),
            set: async (key, val, options) => memoryStore.set(key, val),
            connect: async () => { }
        };
    }
};

// Connect to DB and Redis
const startServer = async () => {
    await connectDB();
    await initRedis();

    app.listen(process.env.PORT, () => {
        console.log(`Donation Service running on port ${process.env.PORT}`);
    });
};

startServer();

// State Machine Transitions
const VALID_TRANSITIONS = {
    CREATED: ['AUTHORIZED', 'FAILED'],
    AUTHORIZED: ['CAPTURED', 'FAILED'],
    CAPTURED: [],
    FAILED: []
};

// -----------------------------------------------------------------------------
// 0. Health & Debug Routes
// -----------------------------------------------------------------------------
app.get('/health', (req, res) => {
    res.json({ service: 'donation-service', status: 'ok' });
});

app.get('/donations', async (req, res) => {
    try {
        const { userId } = req.query;
        const filter = userId ? { userId } : {};
        const pledges = await Pledge.find(filter).sort({ createdAt: -1 });
        res.json(pledges);
    } catch (error) {
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// -----------------------------------------------------------------------------
// 1. POST /donate (Create Pledge) - IDEMPOTENT
// -----------------------------------------------------------------------------
app.post('/donate', async (req, res) => {
    const idempotencyKey = req.headers['idempotency-key'];
    if (!idempotencyKey) {
        return res.status(400).json({ error: 'Missing idempotency-key header' });
    }

    // 1. Check Redis for Idempotency
    const cachedResponse = await redisClient.get(`idempotency:${idempotencyKey}`);
    if (cachedResponse) {
        console.log(`Returning cached response for ${idempotencyKey}`);
        return res.status(200).json(JSON.parse(cachedResponse));
    }

    // const session = await mongoose.startSession();
    // session.startTransaction();

    try {
        const { userId, campaignId, amount, currency } = req.body;
        const pledgeId = uuidv4();

        // 2. Create Pledge
        const pledge = new Pledge({
            _id: pledgeId,
            userId,
            campaignId,
            amount,
            currency,
            status: 'CREATED',
            idempotencyKey
        });
        // await pledge.save({ session });
        await pledge.save();

        // 3. Create Outbox Event (Reliable Event Publishing)
        const event = new Outbox({
            _id: uuidv4(),
            eventType: 'PLEDGE_CREATED',
            payload: { pledgeId, userId, campaignId, amount, status: 'CREATED' }
        });
        // await event.save({ session });
        await event.save();

        // await session.commitTransaction();

        const response = { success: true, pledge };

        // 4. Save Result to Redis (TTL 24 hours)
        await redisClient.set(`idempotency:${idempotencyKey}`, JSON.stringify(response), { EX: 86400 });

        res.status(201).json(response);

    } catch (error) {
        // await session.abortTransaction();
        console.error(error);
        // Handle duplicate key error specifically if Redis failed but DB succeeded previously (edge case)
        if (error.code === 11000) {
            return res.status(409).json({ error: 'Duplicate request processed' });
        }
        res.status(500).json({ error: 'Internal Server Error' });
    } finally {
        // session.endSession();
    }
});

// -----------------------------------------------------------------------------
// PATCH Endpoints for Payment Service Integration
// -----------------------------------------------------------------------------

// PATCH /donations/:pledgeId/capture
app.patch('/donations/:pledgeId/capture', async (req, res) => {
    try {
        const { pledgeId } = req.params;
        const pledge = await Pledge.findById(pledgeId);

        if (!pledge) {
            return res.status(404).json({ error: 'Pledge not found' });
        }

        // Update status to CAPTURED
        pledge.status = 'CAPTURED';
        await pledge.save();

        // Publish event to update campaign
        const event = new Outbox({
            _id: uuidv4(),
            aggregateType: 'Pledge',
            aggregateId: pledge._id,
            eventType: 'PLEDGE_CAPTURED',
            payload: {
                pledgeId: pledge._id,
                campaignId: pledge.campaignId,
                amount: pledge.amount,
                userId: pledge.userId
            }
        });
        await event.save();

        return res.json({ success: true, pledge });
    } catch (error) {
        console.error('Error capturing pledge:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

// PATCH /donations/:pledgeId/fail
app.patch('/donations/:pledgeId/fail', async (req, res) => {
    try {
        const { pledgeId } = req.params;
        const pledge = await Pledge.findById(pledgeId);

        if (!pledge) {
            return res.status(404).json({ error: 'Pledge not found' });
        }

        // Update status to FAILED
        pledge.status = 'FAILED';
        await pledge.save();

        return res.json({ success: true, pledge });
    } catch (error) {
        console.error('Error marking pledge as failed:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

// PATCH /donations/:pledgeId/cancel
app.patch('/donations/:pledgeId/cancel', async (req, res) => {
    try {
        const { pledgeId } = req.params;
        const pledge = await Pledge.findById(pledgeId);

        if (!pledge) {
            return res.status(404).json({ error: 'Pledge not found' });
        }

        // Update status to CANCELLED
        pledge.status = 'CANCELLED';
        await pledge.save();

        return res.json({ success: true, pledge });
    } catch (error) {
        console.error('Error cancelling pledge:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

// -----------------------------------------------------------------------------
// 2. POST /donate/:id/status (Webhook / Update) - STATE MACHINE
// -----------------------------------------------------------------------------
app.post('/donate/:id/status', async (req, res) => {
    const { status } = req.body;
    const { id } = req.params;

    // const session = await mongoose.startSession();
    // session.startTransaction();

    try {
        // const pledge = await Pledge.findById(id).session(session);
        const pledge = await Pledge.findById(id);
        if (!pledge) {
            // await session.abortTransaction();
            return res.status(404).json({ error: 'Pledge not found' });
        }

        // 1. Enforce State Machine
        const allowed = VALID_TRANSITIONS[pledge.status];
        if (!allowed.includes(status)) {
            // await session.abortTransaction();
            return res.status(400).json({
                error: `Invalid transition from ${pledge.status} to ${status}`
            });
        }

        // 2. Update Status
        pledge.status = status;
        // await pledge.save({ session });
        await pledge.save();

        // 3. Create Outbox Event
        const event = new Outbox({
            _id: uuidv4(),
            eventType: `PLEDGE_${status}`,
            payload: { pledgeId: id, status, campaignId: pledge.campaignId, amount: pledge.amount }
        });
        // await event.save({ session });
        await event.save();

        // await session.commitTransaction();
        res.json({ success: true, pledge });

    } catch (error) {
        // await session.abortTransaction();
        console.error(error);
        res.status(500).json({ error: 'Internal Server Error' });
    } finally {
        // session.endSession();
    }
});

// -----------------------------------------------------------------------------
// 3. Outbox Processor (Background Worker Simulation)
// -----------------------------------------------------------------------------
const axios = require('axios');
const CAMPAIGN_SERVICE_URL = process.env.CAMPAIGN_SERVICE_URL || 'http://campaign:3002';

setInterval(async () => {
    try {
        // A. Process Pending Events (Reliable Delivery)
        const events = await Outbox.find({ status: 'PENDING' }).limit(10);

        for (const event of events) {
            console.log(`[Outbox] Publishing event: ${event.eventType}`);

            try {
                // Push to Campaign Service
                await axios.post(`${CAMPAIGN_SERVICE_URL}/internal/events`, {
                    eventType: event.eventType,
                    payload: event.payload
                });

                event.status = 'PROCESSED';
                event.processedAt = new Date();
                await event.save();
            } catch (err) {
                console.error(`[Outbox] Failed to push event ${event._id}`, err.message);
                // In real world: retry logic with exponential backoff
            }
        }

        // B. Payment Gateway Simulator (The "Hackathon" Logic)
        // Automatically move CREATED -> AUTHORIZED -> CAPTURED
        /* 
        const createdPledges = await Pledge.find({ status: 'CREATED' }).limit(5);
        for (const pledge of createdPledges) {
            console.log(`[Payment Sim] Authorizing pledge ${pledge._id}`);
            pledge.status = 'AUTHORIZED';
            await pledge.save();

            // Create Event
            await new Outbox({
                _id: uuidv4(),
                eventType: 'PLEDGE_AUTHORIZED',
                payload: { pledgeId: pledge._id, status: 'AUTHORIZED', campaignId: pledge.campaignId, amount: pledge.amount }
            }).save();
        }

        const authorizedPledges = await Pledge.find({ status: 'AUTHORIZED' }).limit(5);
        for (const pledge of authorizedPledges) {
            console.log(`[Payment Sim] Capturing pledge ${pledge._id}`);
            pledge.status = 'CAPTURED';
            await pledge.save();

            // Create Event (This one updates the Campaign Total!)
            await new Outbox({
                _id: uuidv4(),
                eventType: 'PLEDGE_CAPTURED',
                payload: { pledgeId: pledge._id, status: 'CAPTURED', campaignId: pledge.campaignId, amount: pledge.amount }
            }).save();
        }
        */

    } catch (err) {
        console.error('[Worker] Error', err);
    }
}, 5000); // Poll every 5 seconds
