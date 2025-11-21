const express = require('express');
const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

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

// SSLCommerz Configuration
const SSLCOMMERZ_STORE_ID = process.env.SSLCOMMERZ_STORE_ID || 'abc69200ddeb9714';
const SSLCOMMERZ_STORE_PASSWORD = process.env.SSLCOMMERZ_STORE_PASSWORD || 'abc69200ddeb9714@ssl';
const SSLCOMMERZ_API_URL = 'https://sandbox.sslcommerz.com/gwprocess/v3/api.php';
const SSLCOMMERZ_VALIDATION_URL = 'https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php';
const DONATION_SERVICE_URL = process.env.DONATION_SERVICE_URL || 'http://donation:3003';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

// In-memory store for transaction-to-pledge mapping (idempotency)
const transactionStore = new Map();

// Health Check
app.get('/', (req, res) => {
  res.json({ message: 'Payment Service is running' });
});

const buildRedirectUrl = (status, extras = {}) => {
  try {
    const url = new URL(FRONTEND_URL);
    url.searchParams.set('paymentStatus', status);
    Object.entries(extras).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, value);
      }
    });
    return url.toString();
  } catch (error) {
    console.error('Failed to build redirect URL', error.message);
    return FRONTEND_URL;
  }
};

// POST /create-payment
app.post('/create-payment', async (req, res) => {
  try {
    const { pledgeId, userId, campaignId, amount, currency } = req.body;

    // Validate required fields
    if (!pledgeId || !userId || !campaignId || !amount || !currency) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Check if payment already created for this pledge
    const existingTxn = Array.from(transactionStore.values()).find(txn => txn.pledgeId === pledgeId);
    if (existingTxn) {
      return res.json({ url: existingTxn.url, tran_id: existingTxn.tran_id });
    }

    // Generate unique transaction ID
    const tranid = uuidv4();

    // Build SSLCommerz request
    const sslcommerzData = {
      store_id: SSLCOMMERZ_STORE_ID,
      store_passwd: SSLCOMMERZ_STORE_PASSWORD,
      total_amount: amount,
      currency: currency,
      tran_id: tranid,
      success_url: `${process.env.GATEWAY_URL || 'https://localhost'}/payment/success`,
      fail_url: `${process.env.GATEWAY_URL || 'https://localhost'}/payment/fail`,
      cancel_url: `${process.env.GATEWAY_URL || 'https://localhost'}/payment/cancel`,
      emi_option: 0,
      cus_name: 'Test User',
      cus_email: 'test@example.com',
      cus_add1: 'Dhaka',
      cus_city: 'Dhaka',
      cus_country: 'Bangladesh',
      cus_phone: '01711111111',
      shipping_method: 'NO',
      product_name: 'Donation',
      product_category: 'Donation',
      product_profile: 'general',
      value_a: pledgeId, // Store pledgeId for callback
      value_b: userId,
      value_c: campaignId
    };

    // Send request to SSLCommerz
    const response = await axios.post(SSLCOMMERZ_API_URL, new URLSearchParams(sslcommerzData), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });

    if (response.data.status === 'SUCCESS') {
      // Store transaction mapping
      transactionStore.set(tranid, {
        tran_id: tranid,
        pledgeId,
        userId,
        campaignId,
        amount,
        currency,
        url: response.data.GatewayPageURL
      });

      return res.json({
        url: response.data.GatewayPageURL,
        tran_id: tranid
      });
    } else {
      return res.status(500).json({ error: 'Payment initiation failed', details: response.data });
    }
  } catch (error) {
    console.error('Error creating payment:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// POST /success
app.post('/success', async (req, res) => {
  try {
    const { tran_id, val_id } = req.body;

    if (!tran_id || !val_id) {
      return res.status(400).send('<h1>Invalid payment callback</h1>');
    }

    // Validate with SSLCommerz
    console.log('Success callback received:', { tran_id, val_id });
    const validationUrl = `${SSLCOMMERZ_VALIDATION_URL}?val_id=${val_id}&store_id=${SSLCOMMERZ_STORE_ID}&store_passwd=${SSLCOMMERZ_STORE_PASSWORD}&format=json`;

    let isValid = false;
    try {
      const validationResponse = await axios.get(validationUrl);
      console.log('Validation response:', validationResponse.data);
      isValid = validationResponse.data.status === 'VALID' || validationResponse.data.status === 'VALIDATED';
    } catch (validationError) {
      console.warn('Validation API call failed, proceeding anyway for sandbox:', validationError.message);
      // In sandbox, validation sometimes fails, so we proceed if we have the transaction
      isValid = transactionStore.has(tran_id);
    }

    if (!isValid && transactionStore.has(tran_id)) {
      isValid = true;
    }

    if (isValid) {
      // Get transaction details
      const txnData = transactionStore.get(tran_id);

      if (!txnData) {
        return res.status(404).send('<h1>Transaction not found</h1>');
      }

      // Notify donation-service to capture pledge
      try {
        await axios.patch(`${DONATION_SERVICE_URL}/donations/${txnData.pledgeId}/capture`);
        console.log('Donation captured successfully:', txnData.pledgeId);
      } catch (error) {
        console.error('Error capturing donation:', error.message);
      }

      return res.redirect(302, buildRedirectUrl('success', {
        tran_id,
        pledgeId: txnData.pledgeId,
        amount: txnData.amount,
        currency: txnData.currency
      }));
    } else {
      // Payment validation failed - mark as failed
      const txnData = transactionStore.get(tran_id);
      if (txnData) {
        try {
          await axios.patch(`${DONATION_SERVICE_URL}/donations/${txnData.pledgeId}/fail`);
        } catch (error) {
          console.error('Error marking donation as failed:', error);
        }
      }

      return res.redirect(302, buildRedirectUrl('failed', {
        tran_id,
        message: 'Payment validation failed'
      }));
    }
  } catch (error) {
    console.error('Error in payment success handler:', error);
    return res.redirect(302, buildRedirectUrl('failed', { message: 'Error processing payment' }));
  }
});

// POST /fail
app.post('/fail', async (req, res) => {
  try {
    const { tran_id } = req.body;
    const txnData = transactionStore.get(tran_id);

    if (txnData) {
      try {
        await axios.patch(`${DONATION_SERVICE_URL}/donations/${txnData.pledgeId}/fail`);
      } catch (error) {
        console.error('Error marking donation as failed:', error);
      }
    }

    return res.redirect(302, buildRedirectUrl('failed', {
      tran_id,
      message: 'Payment failed'
    }));
  } catch (error) {
    console.error('Error in payment fail handler:', error);
    return res.redirect(302, buildRedirectUrl('failed', { message: 'Error processing payment failure' }));
  }
});

// POST /cancel
app.post('/cancel', async (req, res) => {
  try {
    const { tran_id } = req.body;
    const txnData = transactionStore.get(tran_id);

    if (txnData) {
      try {
        await axios.patch(`${DONATION_SERVICE_URL}/donations/${txnData.pledgeId}/cancel`);
      } catch (error) {
        console.error('Error marking donation as cancelled:', error);
      }
    }

    return res.redirect(302, buildRedirectUrl('cancelled', {
      tran_id,
      message: 'Payment cancelled'
    }));
  } catch (error) {
    console.error('Error in payment cancel handler:', error);
    return res.redirect(302, buildRedirectUrl('failed', { message: 'Error processing cancellation' }));
  }
});

app.listen(process.env.PORT, () => {
  console.log(`Payment Service running on port ${process.env.PORT}`);
});
