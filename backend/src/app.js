// src/app.js — Core Express Server Config for Mansara Foods B2B CRM

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const path = require('path');
const rateLimit = require('express-rate-limit');

const errorHandler = require('./middleware/errorHandler');

// Route Imports
const authRoutes = require('./modules/auth/auth.routes');
const dealersRoutes = require('./modules/dealers/dealers.routes');
const productsRoutes = require('./modules/products/products.routes');
const inventoryRoutes = require('./modules/inventory/inventory.routes');
const storesRoutes = require('./modules/stores/stores.routes');
const marginsRoutes = require('./modules/margins/margins.routes');
const billingRoutes = require('./modules/billing/billing.routes');
const analyticsRoutes = require('./modules/analytics/analytics.routes');
const notificationsRoutes = require('./modules/notifications/notifications.routes');
const returnsRoutes = require('./modules/returns/returns.routes');
const requestsRoutes = require('./modules/requests/requests.routes');
const ticketsRoutes = require('./modules/tickets/tickets.routes');
const crmRoutes = require('./modules/crm/crm.routes');
const ecomRoutes = require('./modules/ecom/ecom.routes');
const stallRoutes = require('./modules/stall/stall.routes');
const fieldSalesRoutes = require('./modules/field-sales/field-sales.routes');
const expenseRoutes = require('./modules/expense/expense.routes');
const offerRoutes = require('./modules/offer/offer.routes');
const b2cStoresRoutes = require('./modules/b2c-stores/b2c-stores.routes');
const vendorsRoutes = require('./modules/vendors/vendors.routes');
const procurementRoutes = require('./modules/procurement/procurement.routes');
const priceSimulatorRoutes = require('./modules/price-simulator/price-simulator.routes');
const rawMaterialsRoutes = require('./modules/raw-materials/raw-materials.routes');
const statsRoutes = require('./modules/stats/stats.routes');
const auditRoutes = require('./modules/audit/audit.routes');
const marketingRoutes = require('./modules/marketing/marketing.routes');
const bulkUploadRoutes = require('./modules/bulk-upload/bulk-upload.routes');
const deliveryPersonsRoutes = require('./modules/delivery-persons/delivery-persons.routes');
const dispatchesRoutes = require('./modules/dispatches/dispatches.routes');
const rndRoutes = require('./modules/rnd/rnd.routes');
const ecomController = require('./modules/ecom/ecom.controller');
const { checkFeature } = require('./middleware/featureToggle');

const app = express();

// Trust proxy (Render, Vercel, etc.)
app.set('trust proxy', 1);

// Security HTTP headers with relaxed configurations for static content & media serving
app.use(helmet({
  crossOriginResourcePolicy: false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'", "https:", "http:", "data:", "blob:"],
      mediaSrc: ["'self'", "data:", "blob:", "https:", "http:"],
      imgSrc: ["'self'", "data:", "blob:", "https:", "http:"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https:", "http:"],
      styleSrc: ["'self'", "'unsafe-inline'", "https:", "http:"],
      connectSrc: ["'self'", "https:", "http:", "wss:", "ws:"]
    }
  }
}));

// CORS Configuration
const rawOrigins = [
  process.env.FRONTEND_URL,
  'https://crm.mansarafoods.com',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:5000'
];

const allowedOrigins = [];
rawOrigins.forEach(originStr => {
  if (originStr) {
    const parts = originStr.split(',');
    parts.forEach(part => {
      const trimmed = part.trim();
      if (trimmed) {
        allowedOrigins.push(trimmed);
        allowedOrigins.push(trimmed.replace(/\/$/, ''));
      }
    });
  }
});

app.use(cors({
  origin: (origin, callback) => {
    // Permit any origin in development mode
    if (process.env.NODE_ENV === 'development') {
      callback(null, true);
    } else if (
      !origin || 
      allowedOrigins.indexOf(origin) !== -1 ||
      origin.endsWith('mansarafoods.com') ||
      origin.endsWith('onrender.com') ||
      origin.endsWith('.up.railway.app') ||
      /^https:\/\/(?:mansarafoods(?:crm|-o9z6)?|mansara-nourish-hub)(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin) ||
      (process.env.DEMO_MODE === 'true' && origin.endsWith('.vercel.app')) ||
      origin.includes('localhost')
    ) {
      callback(null, true);
    } else {
      callback(new Error('Blocked by CORS policy'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// Request Compressions
app.use(compression());

// Logger
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Rate Limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 mins
  max: 1000, // limit each IP to 1000 requests per window
  message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', limiter);

// Parsing inputs
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve Static Uploads
const uploadsDir = process.env.VERCEL
  ? '/tmp/uploads'
  : path.join(__dirname, '../', process.env.UPLOAD_DIR || 'uploads');
app.use('/uploads', express.static(uploadsDir));

// Ensure MongoDB connection is ready on serverless cold starts
const prismaDb = require('./config/database');
app.use('/api', async (req, res, next) => {
  try {
    if (prismaDb.$ensureConnected) await prismaDb.$ensureConnected();
    next();
  } catch (err) {
    res.status(503).json({ success: false, message: 'Database connection unavailable', error: err.message });
  }
});

// Serve Product Images from CRM's own public folder (self-contained)
const crmPublicDir = path.join(__dirname, '../public');
app.use('/', express.static(crmPublicDir));

// ─────────────────────────────────────────────
// ROUTE REGISTRATION
// ─────────────────────────────────────────────

app.use('/api/auth', authRoutes);
app.use('/api/dealers', dealersRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/stores', storesRoutes);
app.use('/api/margins', marginsRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/returns', returnsRoutes);
app.use('/api/requests', requestsRoutes);
app.use('/api/tickets', ticketsRoutes);
app.use('/api/crm', crmRoutes);
app.use('/api/ecom', ecomRoutes);
app.use('/api/stalls', checkFeature('enableB2cStall'), stallRoutes);
app.use('/api/field-sales', checkFeature('enableFieldSales'), fieldSalesRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/offers', offerRoutes);
app.use('/api/b2c-stores', b2cStoresRoutes);
app.use('/api/vendors', vendorsRoutes);
app.use('/api/procurement', procurementRoutes);
app.use('/api/price-simulator', priceSimulatorRoutes);
app.use('/api/raw-materials', rawMaterialsRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/ecom/stats', statsRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/marketing', marketingRoutes);
app.use('/api/bulk-upload', bulkUploadRoutes);
app.use('/api/delivery-persons', deliveryPersonsRoutes);
app.use('/api/dispatches', dispatchesRoutes);
app.use('/api/rnd', rndRoutes);
app.get('/api/orders', (req, res, next) => ecomController.getOrders(req, res, next));

// Base Health Check
app.get('/api/health', (req, res) => {
  const mongoose = require('mongoose');
  res.json({
    status: 'healthy',
    demoMode: process.env.DEMO_MODE === 'true',
    database: mongoose.connection?.name || null,
    timestamp: new Date(),
    uptime: process.uptime()
  });
});

// Wildcard API 404 Route
app.use('*', (req, res) => {
  res.status(404).json({ success: false, message: 'API Endpoint Not Found' });
});

// Global Error Handler Middleware
app.use(errorHandler);

const cronScheduler = require('./utils/cronScheduler');

const PORT = process.env.PORT || 5000;
if (!process.env.VERCEL && require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`🚀 B2B CRM Server running on port ${PORT} in ${process.env.NODE_ENV} mode`);
    cronScheduler.start();
  });

  // Handle unhandled promise rejections
  process.on('unhandledRejection', (err, promise) => {
    console.log(`❌ Error: ${err.message}`);
    server.close(() => process.exit(1));
  });
}

module.exports = app;
