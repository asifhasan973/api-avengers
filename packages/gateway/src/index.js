const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
// CORS is handled by Nginx, so we don't need it here
// app.use(cors({
//     origin: ['http://localhost:5173', 'https://localhost'],
//     methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
//     allowedHeaders: ['Content-Type', 'Authorization', 'idempotency-key'],
//     credentials: true
// }));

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

// Health Check
app.get('/', (req, res) => {
    res.json({ message: 'Api Avengers Gateway is running' });
});

// Services URLs
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://auth:3001';
const CAMPAIGN_SERVICE_URL = process.env.CAMPAIGN_SERVICE_URL || 'http://campaign:3002';
const DONATION_SERVICE_URL = process.env.DONATION_SERVICE_URL || 'http://donation:3003';
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'http://payment:3004';

// Proxy Rules
app.use('/auth', createProxyMiddleware({
    target: AUTH_SERVICE_URL,
    changeOrigin: true,
    pathRewrite: {
        '^/auth': '' // Remove /auth prefix when forwarding
    }
}));
app.use('/campaigns', createProxyMiddleware({ target: CAMPAIGN_SERVICE_URL, changeOrigin: true }));
app.use('/donate', createProxyMiddleware({ target: DONATION_SERVICE_URL, changeOrigin: true }));
app.use('/donations', createProxyMiddleware({ target: DONATION_SERVICE_URL, changeOrigin: true }));
app.use('/payment', createProxyMiddleware({
    target: PAYMENT_SERVICE_URL,
    changeOrigin: true,
    pathRewrite: {
        '^/payment': '' // Remove /payment prefix when forwarding
    }
}));

app.listen(process.env.PORT, () => {
    console.log(`Gateway Service running on port ${process.env.PORT}`);
});
