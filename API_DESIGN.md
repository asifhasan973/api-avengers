# API Design Documentation

## Gateway
**Base URL:** `https://api.avengers.com` (Local: `https://localhost`)

The API Gateway routes requests to specific microservices.

---

## Auth Service
**Base Path:** `/auth`

### `POST /auth/register`
Register a new user.
- **Body:** `{ "name": "John", "email": "john@example.com", "password": "secret" }`
- **Response:** `201 Created` - `{ "_id": "...", "token": "..." }`

### `POST /auth/login`
Authenticate a user.
- **Body:** `{ "email": "john@example.com", "password": "secret" }`
- **Response:** `200 OK` - `{ "token": "..." }`

---

## Campaign Service
**Base Path:** `/campaigns`

### `GET /campaigns`
List all campaigns.
- **Response:** `200 OK` - `[ { "title": "...", "currentAmount": 1000, ... } ]`

### `POST /campaigns` (Admin Only)
Create a new campaign.
- **Body:** `{ "title": "Help", "targetAmount": 50000 }`
- **Response:** `201 Created`

---

## Donation Service
**Base Path:** `/donate` & `/donations`

### `POST /donate`
Initiate a donation pledge. **Idempotent**.
- **Headers:** `idempotency-key: <uuid>`
- **Body:** `{ "campaignId": "...", "amount": 500, "userId": "..." }`
- **Response:** `201 Created` - `{ "pledge": { ... } }`

### `GET /donations?userId=...`
Get donation history for a user.
- **Response:** `200 OK` - `[ { "amount": 500, "status": "CAPTURED", ... } ]`

---

## Payment Service
**Base Path:** `/payment`

### `POST /payment/create-payment`
Initiate SSLCommerz payment session.
- **Body:** `{ "pledgeId": "...", "amount": 500, ... }`
- **Response:** `200 OK` - `{ "url": "https://sandbox.sslcommerz.com/..." }`

### `POST /payment/success`
Callback from SSLCommerz.
- **Body:** Form Data (`tran_id`, `val_id`, etc.)
- **Action:** Validates payment and updates Pledge status to `CAPTURED`.

### `POST /payment/fail`
Callback for failed payment.
- **Action:** Updates Pledge status to `FAILED`.

### `POST /payment/cancel`
Callback for cancelled payment.
- **Action:** Updates Pledge status to `CANCELLED`.
