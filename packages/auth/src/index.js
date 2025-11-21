const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');

const User = require('./models/User');

dotenv.config();

const app = express();
// CORS is handled by Nginx, so we don't need it here
// app.use(cors({
//     origin: ['http://localhost:5173', 'https://localhost'],
//     methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
//     allowedHeaders: ['Content-Type', 'Authorization'],
//     credentials: true
// }));
app.use(express.json());

// DB Connection
mongoose.connect(process.env.MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true, maxPoolSize: 10 })
    .then(async () => {
        console.log('Auth Service DB Connected');
        await ensureAdminAccount();
    })
    .catch(err => console.error(err));

const generateToken = (id, role) => {
    return jwt.sign({ id, role }, process.env.JWT_SECRET, { expiresIn: '30d' });
};

const ensureAdminAccount = async () => {
    try {
        const adminEmail = process.env.ADMIN_EMAIL || 'admin@careforall.com';
        const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';
        const existing = await User.findOne({ email: adminEmail });

        if (existing) {
            console.log('Default admin already exists');
            return;
        }

        const adminUser = new User({
            _id: uuidv4(),
            name: 'Platform Admin',
            email: adminEmail,
            password: adminPassword,
            role: 'ADMIN'
        });

        await adminUser.save();
        console.log(`Seeded default admin user (${adminEmail}). Please change the password after logging in.`);
    } catch (error) {
        console.error('Failed to seed default admin user', error);
    }
};

// -----------------------------------------------------------------------------
// 1. POST /register
// -----------------------------------------------------------------------------
app.post('/register', async (req, res) => {
    try {
        const { name, email, password, role } = req.body;
        const userExists = await User.findOne({ email });

        if (userExists) {
            return res.status(400).json({ error: 'User already exists' });
        }

        const user = new User({
            _id: uuidv4(),
            name,
            email,
            password,
            role: role || 'USER'
        });

        await user.save();

        res.status(201).json({
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            token: generateToken(user._id, user.role)
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// -----------------------------------------------------------------------------
// 2. POST /login
// -----------------------------------------------------------------------------
app.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User.findOne({ email });

        if (user && (await user.matchPassword(password))) {
            res.json({
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                token: generateToken(user._id, user.role)
            });
        } else {
            res.status(401).json({ error: 'Invalid email or password' });
        }
    } catch (error) {
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// -----------------------------------------------------------------------------
// 3. GET /verify (Internal use for Gateway)
// -----------------------------------------------------------------------------
app.get('/verify', async (req, res) => {
    let token;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        try {
            token = req.headers.authorization.split(' ')[1];
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            // Return user info to be injected into headers by Gateway
            return res.json({ valid: true, user: decoded });
        } catch (error) {
            return res.status(401).json({ valid: false, error: 'Not authorized, token failed' });
        }
    }
    if (!token) {
        return res.status(401).json({ valid: false, error: 'Not authorized, no token' });
    }
});

app.listen(process.env.PORT, () => {
    console.log(`Auth Service running on port ${process.env.PORT}`);
});
