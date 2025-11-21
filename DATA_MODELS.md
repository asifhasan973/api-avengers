# Data Models Documentation

## 1. User Model (Auth Service)
**Collection:** `users`
**Database:** `auth_db`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `_id` | String (UUID) | Yes | Unique identifier |
| `name` | String | Yes | Full name of the user |
| `email` | String | Yes | Unique email address |
| `password` | String | Yes | Bcrypt hashed password |
| `role` | String | Yes | `USER` or `ADMIN` (Default: `USER`) |
| `createdAt` | Date | No | Timestamp of creation |

## 2. Campaign Model (Campaign Service)
**Collection:** `campaigns`
**Database:** `campaign_db`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `_id` | String (UUID) | Yes | Unique identifier |
| `title` | String | Yes | Campaign title |
| `description` | String | No | Detailed description |
| `targetAmount` | Number | Yes | Goal amount in BDT |
| `currentAmount` | Number | No | Amount raised so far (Default: 0) |
| `version` | Number | No | Optimistic concurrency version |
| `createdAt` | Date | No | Timestamp of creation |

## 3. Pledge Model (Donation Service)
**Collection:** `pledges`
**Database:** `donation_db`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `_id` | String (UUID) | Yes | Unique identifier |
| `userId` | String | Yes | ID of the user donating |
| `campaignId` | String | Yes | ID of the campaign |
| `amount` | Number | Yes | Donation amount |
| `currency` | String | No | Currency code (Default: `BDT`) |
| `status` | Enum | Yes | `CREATED`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `CANCELLED` |
| `idempotencyKey`| String | Yes | Unique key to prevent duplicate processing |
| `createdAt` | Date | No | Timestamp of creation |
| `updatedAt` | Date | No | Timestamp of last update |

## 4. Outbox Model (Donation Service)
**Collection:** `outboxes`
**Database:** `donation_db`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `_id` | String (UUID) | Yes | Unique identifier |
| `eventType` | String | Yes | Type of event (e.g., `PLEDGE_CREATED`) |
| `payload` | Object | Yes | Event data payload |
| `status` | Enum | Yes | `PENDING`, `PROCESSED`, `FAILED` |
| `createdAt` | Date | No | Timestamp of creation |
| `processedAt` | Date | No | Timestamp when processed |
