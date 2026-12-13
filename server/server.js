const express = require('express');
const path = require('path');
const dotenv = require('dotenv');
const cors = require('cors');
const connectDB = require('./config/db');
const inventoryRoutes = require('./routes/inventoryRoutes');
const itemRoutes = require('./routes/itemRoutes');
const authRoutes = require('./routes/authRoutes');
const invoiceSettingsRoutes = require('./routes/invoiceSettings');
const logoUploadRoutes = require('./routes/logoUpload');
dotenv.config();

// Fail fast if required configuration is missing
['MONGO_URI', 'JWT_SECRET'].forEach((key) => {
  if (!process.env[key]) {
    console.error(`❌ Missing required environment variable: ${key}`);
    process.exit(1);
  }
});

const app = express();

const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:5173",
  "https://vyapaarbuddy.store",
  "https://vyapaarbuddy-1.onrender.com"
]

app.use(cors({
  origin: function (origin, callback) {
    // allow requests with no origin (like curl or mobile apps)
    if (!origin) return callback(null, true);
    if (allowedOrigins.indexOf(origin) === -1) {
      const msg = "The CORS policy for this site does not allow access from the specified Origin.";
      return callback(new Error(msg), false);
    }
    return callback(null, true);
  },
  credentials: true
}));


app.use(express.json({ limit: '10mb' }));

// Routes

app.use('/api', inventoryRoutes); 
app.use('/api/auth', authRoutes);
app.use('/api/inventory', require('./routes/inventory'));
app.use('/api/invoice', require('./routes/invoices'));
app.use('/api/transactions', require('./routes/transaction'));
app.use('/api/items', itemRoutes);
app.use('/api/invoice-settings', invoiceSettingsRoutes);
app.use('/api/logo', logoUploadRoutes);
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health check (used by the keep-alive ping)
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Keep-alive ping for free-tier hosting (runs on Render, or when SELF_URL is set)
const SELF_URL = process.env.SELF_URL || (process.env.RENDER ? "https://vyapaarbuddy.onrender.com" : null);
if (SELF_URL) {
  const axios = require("axios");
  setInterval(() => {
    axios
      .get(`${SELF_URL}/health`)
      .then(() => console.log("Self ping successful"))
      .catch((err) => console.log("Self ping failed", err.message));
  }, 2 * 60 * 1000);
}

const startServer = async () => {
  try {
    await connectDB();
    console.log('✅ MongoDB connected');

    const PORT = process.env.PORT || 5000;
    app.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('❌ Failed to connect to MongoDB:', err);
    process.exit(1);
  }
};

startServer();

