const express = require('express');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const { v4: uuidv4 } = require('uuid');

const Campaign = require('./models/Campaign');

dotenv.config();

const app = express();
app.use(express.json());

// DB Connection
mongoose.connect(process.env.MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true, maxPoolSize: 10 })
    .then(async () => {
        console.log('Campaign Service DB Connected');
        // Auto-seed
        const count = await Campaign.countDocuments();
        if (count === 0) {
            console.log('Seeding initial campaign...');
            await new Campaign({
                _id: uuidv4(),
                title: 'Winter Cloth Distribution 2025',
                description: 'Help us provide warm clothes to the needy this winter.',
                targetAmount: 100000
            }).save();
            console.log('Seeded!');
        }
    })
    .catch(err => console.error(err));

// -----------------------------------------------------------------------------
// 1. GET /campaigns (Public)
// -----------------------------------------------------------------------------
app.get('/campaigns', async (req, res) => {
    try {
        const campaigns = await Campaign.find();
        res.json(campaigns);
    } catch (error) {
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// -----------------------------------------------------------------------------
// 2. POST /campaigns (Admin)
// -----------------------------------------------------------------------------
app.post('/campaigns', async (req, res) => {
    try {
        const { title, targetAmount, description } = req.body;
        const campaign = new Campaign({
            _id: uuidv4(),
            title,
            targetAmount,
            description
        });
        await campaign.save();
        res.status(201).json(campaign);
    } catch (error) {
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// -----------------------------------------------------------------------------
// 3. POST /internal/events (Webhook Listener)
// -----------------------------------------------------------------------------
// This receives events from Donation Service
app.post('/internal/events', async (req, res) => {
    const { eventType, payload } = req.body;
    console.log(`Received event: ${eventType}`, payload);

    try {
        if (eventType === 'PLEDGE_CAPTURED') {
            const { campaignId, amount } = payload;

            // Update Campaign Total (Atomic Increment)
            // We use $inc which is atomic in Mongo.
            await Campaign.findByIdAndUpdate(campaignId, {
                $inc: { currentAmount: amount }
            });

            console.log(`Updated campaign ${campaignId} by ${amount}`);
        }

        res.json({ success: true });
    } catch (error) {
        console.error('Error processing event', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

app.listen(process.env.PORT, () => {
    console.log(`Campaign Service running on port ${process.env.PORT}`);
});
