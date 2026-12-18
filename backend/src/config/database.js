// src/config/database.js — Mongoose ODM with Prisma Compatibility Layer
const mongoose = require('mongoose');

// Determine database connection URL
let dbUrl = process.env.DATABASE_URL || process.env.MONGO_URL || 'mongodb://localhost:27017/mansara_crm';
// Strip replicaSet parameters in development to support standalone local MongoDB
if (process.env.NODE_ENV === 'development') {
  dbUrl = dbUrl.replace(/[?&]replicaSet=[^&]*/, '');
}

const mongooseOptions = {
  serverSelectionTimeoutMS: 30000,
  socketTimeoutMS: 45000,
  family: 4
};

// Connect to MongoDB with robust fallback handling (serverless-safe connection promise)
let activeConnectPromise = null;
const connectDb = () => {
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  if (!activeConnectPromise) {
    activeConnectPromise = mongoose.connect(dbUrl, mongooseOptions)
      .then(() => {
        console.log('🔌 Connected to MongoDB via Mongoose');
      })
      .catch(err => {
        console.error('❌ MongoDB Atlas Connection Error:', err.message);
        activeConnectPromise = null;
        if (process.env.NODE_ENV !== 'production' && !dbUrl.includes('localhost') && !dbUrl.includes('127.0.0.1')) {
          console.log('🔄 Attempting fallback connection to local MongoDB...');
          return mongoose.connect('mongodb://127.0.0.1:27017/mansara_crm', mongooseOptions)
            .then(() => console.log('🔌 Connected to Local MongoDB'))
            .catch(localErr => {
              console.error('❌ Local MongoDB Fallback Error:', localErr.message);
              throw err;
            });
        }
        throw err;
      });
  }
  return activeConnectPromise;
};
connectDb().catch(() => {});

const Schema = mongoose.Schema;

// ─────────────────────────────────────────────
// SCHEMA DEFINITIONS
// ─────────────────────────────────────────────

const UserSchema = new Schema({
  email: { type: String, unique: true, sparse: true, required: false },
  username: { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  employeeId: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
  password: { type: String, required: true },
  name: { type: String, required: true },
  phone: { type: String },
  address: { type: String, default: '' },
  profilePhoto: { type: String, default: '' },
  role: { type: String, enum: ['ADMIN', 'DEALER', 'SALESPERSON', 'DELIVERY_PERSON'], default: 'DEALER' },
  staffRole: { type: String, enum: ['ADMIN', 'ECOM_MANAGER', 'B2B_MANAGER', 'SUPPORT_AGENT', 'FINANCE_OFFICER', 'OPERATIONS_MANAGER', 'MARKETING_MANAGER', 'VIEWER'], default: 'ADMIN' },
  isActive: { type: Boolean, default: true },
  lastLogin: { type: Date },
  passwordReset: { type: String },
  resetExpiry: { type: Date }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

UserSchema.virtual('dealer', {
  ref: 'Dealer',
  localField: '_id',
  foreignField: 'userId',
  justOne: true
});

UserSchema.virtual('notifications', {
  ref: 'Notification',
  localField: '_id',
  foreignField: 'userId'
});

UserSchema.virtual('auditLogs', {
  ref: 'AuditLog',
  localField: '_id',
  foreignField: 'userId'
});

// Dealer
const DealerSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', unique: true, required: true },
  companyName: { type: String, required: true },
  gstNumber: { type: String, unique: true, sparse: true },
  address: { type: String, required: true },
  city: { type: String },
  state: { type: String },
  pincode: { type: String },
  zones: [{ type: String }],
  area: { type: String },
  phone: { type: String, required: true },
  dealerType: { type: String, enum: ['WHOLESALE', 'RETAIL', 'DISTRIBUTOR', 'SUPER_DISTRIBUTOR'], default: 'RETAIL' },
  dealerCategory: { type: String, enum: ['STARTER', 'GROWTH', 'PREMIUM', 'SUPER'], default: 'STARTER' },
  approvalStatus: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
  approvedAt: { type: Date },
  approvedBy: { type: String },
  creditLimit: { type: Number },
  initialDeposit: { type: Number, default: 0 },
  categories: [{ type: Schema.Types.ObjectId, ref: 'Category' }],
  notes: { type: String },
  logoBase64: { type: String },
  logoUrl: { type: String },
  bankDetails: {
    bankName: { type: String },
    accountNo: { type: String },
    ifscCode: { type: String },
    branch: { type: String },
    accountType: { type: String, default: 'Current' }
  },
  invoiceTerms: { type: String, default: '' },
  invoicePrefix: { type: String },
  defaultMargin: { type: Number, default: 10 },
  relationshipStatus: { type: String, enum: ['ACTIVE', 'CLOSED'], default: 'ACTIVE' },
  closedAt: { type: Date },
  closedBy: { type: String },
  closureReason: { type: String },
  closureNotes: { type: String },
  closureSettlementStatus: { type: String, default: 'SETTLED' },
  agreementNumber: { type: String },
  agreeSeq: { type: Number },
  closureAgreementNumber: { type: String },
  closureAgreeSeq: { type: Number }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Backward-compatible getter — returns the first zone string
DealerSchema.virtual('zone').get(function () {
  return this.zones && this.zones.length > 0 ? this.zones[0] : null;
});

DealerSchema.virtual('user', {
  ref: 'User',
  localField: 'userId',
  foreignField: '_id',
  justOne: true
});

DealerSchema.virtual('categoryDetails', {
  ref: 'Category',
  localField: 'categories',
  foreignField: '_id'
});

DealerSchema.virtual('stores', {
  ref: 'Store',
  localField: '_id',
  foreignField: 'dealerId'
});

DealerSchema.virtual('inventory', {
  ref: 'DealerInventory',
  localField: '_id',
  foreignField: 'dealerId'
});

DealerSchema.virtual('stockTransfers', {
  ref: 'StockTransfer',
  localField: '_id',
  foreignField: 'dealerId'
});

DealerSchema.virtual('invoices', {
  ref: 'Invoice',
  localField: '_id',
  foreignField: 'dealerId'
});

DealerSchema.virtual('margins', {
  ref: 'Margin',
  localField: '_id',
  foreignField: 'dealerId'
});

// Category
const CategorySchema = new Schema({
  name: { type: String, unique: true, required: true },
  slug: { type: String, unique: true, sparse: true },
  description: { type: String },
  subCategories: [{ type: String, trim: true }],
  isActive: { type: Boolean, default: true }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

CategorySchema.virtual('products', {
  ref: 'Product',
  localField: '_id',
  foreignField: 'category'
});

// Product
const ProductSchema = new Schema({
  name: { type: String, required: true },
  sku: { type: String, unique: true, sparse: true, index: true },
  description: { type: String },
  price: { type: Number, required: true },
  originalPrice: { type: Number, alias: 'mrp' },
  gstPercent: { type: Number, default: 5 },
  hsnCode: { type: String, default: '1901' },
  categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
  category: { type: Schema.Types.ObjectId, ref: 'Category' },
  image: { type: String, alias: 'imageUrl' },
  unit: { type: String, default: 'PCS' },
  cartonSize: { type: Number, default: 24, alias: 'pacQuantity' },
  minOrderQty: { type: Number, default: 1 },
  isActive: { type: Boolean, default: true },
  deactivatedAt: { type: Date },
  deactivatedReason: { type: String },
  stock: { type: Number, default: 0 },
  minQuantity: { type: Number, default: 10 },
  // E-commerce specific fields
  slug: { type: String, unique: true, sparse: true },
  offerPrice: { type: Number },
  isFeatured: { type: Boolean, default: false },
  isNewArrival: { type: Boolean, default: false },
  isOffer: { type: Boolean, default: false },
  ingredients: { type: String },
  howToUse: { type: String },
  storage: { type: String },
  weight: { type: String },
  images: [{ type: String }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

ProductSchema.virtual('companyStock').get(function () {
  return {
    id: this._id.toString(),
    productId: this._id.toString(),
    quantity: this.stock || 0,
    minQuantity: this.minQuantity || 10
  };
});


ProductSchema.virtual('dealerStocks', {
  ref: 'DealerInventory',
  localField: '_id',
  foreignField: 'productId'
});

ProductSchema.virtual('transferItems', {
  ref: 'StockTransferItem',
  localField: '_id',
  foreignField: 'productId'
});

ProductSchema.virtual('invoiceItems', {
  ref: 'InvoiceItem',
  localField: '_id',
  foreignField: 'productId'
});

ProductSchema.virtual('margins', {
  ref: 'Margin',
  localField: '_id',
  foreignField: 'productId'
});

ProductSchema.virtual('stockMovements', {
  ref: 'StockMovement',
  localField: '_id',
  foreignField: 'productId'
});

// CompanyInventory
const CompanyInventorySchema = new Schema({
  stockId: { type: String, index: true },
  inventoryId: { type: String, index: true }, // Format: MIP/YYYY/MMDD/HHmm/0001
  quotationId: { type: String, index: true },
  batchId: { type: String, index: true },
  productId: { type: Schema.Types.ObjectId, ref: 'Product' },
  rawMaterialId: { type: Schema.Types.ObjectId, ref: 'RawMaterialItem' },
  itemName: { type: String, default: 'Product Item' },
  category: { 
    type: String, 
    default: 'Finished Goods' 
  },
  subCategory: { type: String, default: '' },
  quantity: { type: Number, default: 0 },
  reservedQuantity: { type: Number, default: 0, min: 0 },
  acceptedQty: { type: Number, default: 0 },
  rejectedQty: { type: Number, default: 0 },
  acceptanceStatus: { type: String, default: 'ACCEPTED' }, // 'ACCEPTED' | 'PARTIALLY_ACCEPTED' | 'REJECTED'
  acceptReason: { type: String, default: '' },
  rejectReason: { type: String, default: '' },
  costPerUnit: { type: Number, default: 0 },
  unit: { type: String, default: 'kg' },
  packagingBreakdown: { type: String, default: '' },
  mfgDate: { type: Date, default: Date.now },
  expiryDate: { type: Date },
  inwardTime: { type: Date, default: Date.now },
  storageLocation: { type: String, default: 'Warehouse 1, Main Rack' },
  status: { 
    type: String, 
    default: 'Available' 
  },
  minQuantity: { type: Number, default: 50 },
  batches: [{
    batchId: { type: String },
    quantity: { type: Number, default: 0 },
    availableQty: { type: Number, default: 0 },
    reservedQty: { type: Number, default: 0 },
    costPrice: { type: Number, default: 0 },
    unit: { type: String, default: 'PCS' },
    mfgDate: { type: Date },
    expiryDate: { type: Date },
    storageLocation: { type: String },
    label: { type: String }
  }],
  grnNumber: { type: String, default: '' },
  vendorName: { type: String, default: '' },
  notes: { type: String, default: '' },
  formulaCode: { type: String, default: '' },
  formulaName: { type: String, default: '' },
  workStartDate: { type: Date },
  expectedCompletionDate: { type: Date },
  actualCompletionDate: { type: Date },
  daysTaken: { type: Number, default: 0 },
  workStatus: { type: String, enum: ['IN_PROGRESS', 'COMPLETED'], default: 'IN_PROGRESS' },
  workersCount: { type: Number, default: 0 },
  workNotes: { type: String, default: '' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

CompanyInventorySchema.virtual('product', {
  ref: 'Product',
  localField: 'productId',
  foreignField: '_id',
  justOne: true
});

// DealerInventory
const DealerInventorySchema = new Schema({
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer', required: true, index: true },
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  quantity: { type: Number, default: 0 }
}, {
  timestamps: { createdAt: false, updatedAt: true },
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

DealerInventorySchema.index({ dealerId: 1, productId: 1 }, { unique: true });

DealerInventorySchema.virtual('dealer', {
  ref: 'Dealer',
  localField: 'dealerId',
  foreignField: '_id',
  justOne: true
});

DealerInventorySchema.virtual('product', {
  ref: 'Product',
  localField: 'productId',
  foreignField: '_id',
  justOne: true
});

// StockMovement
const StockMovementSchema = new Schema({
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  type: { type: String, enum: ['IN', 'OUT', 'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUSTMENT'], required: true },
  quantity: { type: Number, required: true },
  referenceId: { type: String },
  notes: { type: String }
}, {
  timestamps: { createdAt: true, updatedAt: false },
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

StockMovementSchema.virtual('product', {
  ref: 'Product',
  localField: 'productId',
  foreignField: '_id',
  justOne: true
});

// StockTransfer
const StockTransferSchema = new Schema({
  transferNo: { type: String, unique: true, required: true },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer', index: true },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store', index: true },
  recipientType: { type: String, enum: ['DEALER', 'STORE', 'OTHER'], default: 'DEALER' },
  recipientName: { type: String },
  recipientPhone: { type: String },
  recipientAddress: { type: String },
  transferReason: { type: String }, // 'RESTOCK' | 'NEW_OPENING' | 'REPLACEMENT' | 'SAMPLE' | 'DEMO' | 'OTHER'
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', index: true },
  status: { type: String, enum: ['PENDING', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED', 'DISCREPANCY'], default: 'PENDING' },
  notes: { type: String },
  totalCostPrice: { type: Number, default: 0 },
  totalProfit: { type: Number, default: 0 },
  profitMarginPct: { type: Number, default: 0 },
  oldStockTotal: { type: Number, default: 0 },
  latestStockTotal: { type: Number, default: 0 },
  shippedAt: { type: Date },
  deliveredAt: { type: Date },
  createdBy: { type: String, required: true }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

StockTransferSchema.virtual('dealer', {
  ref: 'Dealer',
  localField: 'dealerId',
  foreignField: '_id',
  justOne: true
});

StockTransferSchema.virtual('store', {
  ref: 'Store',
  localField: 'storeId',
  foreignField: '_id',
  justOne: true
});

StockTransferSchema.virtual('invoice', {
  ref: 'Invoice',
  localField: 'invoiceId',
  foreignField: '_id',
  justOne: true
});

StockTransferSchema.virtual('items', {
  ref: 'StockTransferItem',
  localField: '_id',
  foreignField: 'transferId'
});

// StockTransferItem
const StockTransferItemSchema = new Schema({
  transferId: { type: Schema.Types.ObjectId, ref: 'StockTransfer', required: true, index: true },
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  quantity: { type: Number, required: true },
  oldStockTaken: { type: Number, default: 0 },
  latestStockTaken: { type: Number, default: 0 },
  oldBatchId: { type: String, default: '' },
  latestBatchId: { type: String, default: '' },
  oldCostPrice: { type: Number, default: 0 },
  latestCostPrice: { type: Number, default: 0 },
  costPrice: { type: Number, default: 0 },
  totalCost: { type: Number, default: 0 },
  profit: { type: Number, default: 0 },
  profitMarginPct: { type: Number, default: 0 },
  unitPrice: { type: Number, required: true },
  marginPct: { type: Number, default: 0 },
  receivedQuantity: { type: Number },
  hasDiscrepancy: { type: Boolean, default: false },
  discrepancyComment: { type: String, default: '' }
}, {
  timestamps: false,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

StockTransferItemSchema.virtual('transfer', {
  ref: 'StockTransfer',
  localField: 'transferId',
  foreignField: '_id',
  justOne: true
});

StockTransferItemSchema.virtual('product', {
  ref: 'Product',
  localField: 'productId',
  foreignField: '_id',
  justOne: true
});

// Store
const StoreSchema = new Schema({
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer' }, // optional for standalone B2C stores
  name: { type: String, required: true },
  ownerName: { type: String },
  ownerPhone: { type: String },
  gstNumber: { type: String },
  gstLegalName: { type: String },
  gstAddress: { type: String },
  gstCity: { type: String },
  gstState: { type: String },
  gstPincode: { type: String },
  address: { type: String, required: true },
  city: { type: String },
  state: { type: String },
  pincode: { type: String },
  zone: { type: String },
  phone: { type: String },
  latitude: { type: Number },
  longitude: { type: Number },
  locationName: { type: String },
  googlePlaceId: { type: String },
  classification: { type: String, enum: ['RETAIL', 'KIRANA', 'DEALER', 'D2C'], default: 'RETAIL' },
  initialInvestment: { type: Number, default: 0 },
  notes: { type: String, default: '' },
  photos: [{ type: String }],
  revisitDate: { type: Date },
  lastVisitDate: { type: Date },
  isActive: { type: Boolean, default: true },
  tabletopStands: { type: Number, default: 0 },
  hangerStands: { type: Number, default: 0 },
  kitNotes: { type: String, default: '' },
  initialKitAllocated: { type: Boolean, default: false },
  // Address Entry & Location Verification Workflow
  isLocationVerified: { type: Boolean, default: false },
  locationStatus: { type: String, enum: ['PENDING_COORDINATES', 'COORDINATES_CAPTURED', 'VERIFIED'], default: 'PENDING_COORDINATES' },
  manualAddress: { type: String },
  primaryBeatId: { type: Schema.Types.ObjectId, ref: 'Beat', default: null },
  visitFrequency: { type: String, enum: ['DAILY', 'THRICE_WEEKLY', 'TWICE_WEEKLY', 'WEEKLY', 'MONTHLY'], default: 'WEEKLY' },
  storePriority: { type: String, enum: ['HIGH', 'MEDIUM', 'REGULAR', 'LOW'], default: 'REGULAR' },
  gpsAccuracy: { type: Number, default: null },
  locationCapturedAt: { type: Date },
  locationCapturedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  addressVerificationNotes: { type: String },
  // B2C Stock Configuration (freeze workflow)
  stockStatus: { type: String, enum: ['DRAFT', 'FROZEN'], default: 'DRAFT' },
  stockConfig: [{
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true },
    assignedStock: { type: Number, default: 0 },
    currentStock: { type: Number, default: 0 },
    price: { type: Number, default: 0 },
    addedAt: { type: Date, default: Date.now }
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

StoreSchema.virtual('dealer', {
  ref: 'Dealer',
  localField: 'dealerId',
  foreignField: '_id',
  justOne: true
});

StoreSchema.virtual('invoices', {
  ref: 'Invoice',
  localField: '_id',
  foreignField: 'storeId'
});

StoreSchema.virtual('margins', {
  ref: 'Margin',
  localField: '_id',
  foreignField: 'storeId'
});

StoreSchema.virtual('visits', {
  ref: 'Visit',
  localField: '_id',
  foreignField: 'storeId'
});

// Margin
const MarginSchema = new Schema({
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer' },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store' },
  productId: { type: Schema.Types.ObjectId, ref: 'Product' },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User' },
  categoryId: { type: String },
  marginPercent: { type: Number, required: true },
  isDefault: { type: Boolean, default: false },
  status: { type: String, enum: ['PROPOSED', 'APPROVED', 'REJECTED', 'REVOKED'], default: 'APPROVED' },
  approvedBy: { type: String },
  approvedAt: { type: Date },
  approvalNotes: { type: String },
  minOrderQty: { type: Number, default: 1 },
  specialOrderSize: { type: String },
  baseMrp: { type: Number },
  suggestedPrice: { type: Number },
  simulationId: { type: Schema.Types.ObjectId, ref: 'PriceSimulation' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// PriceSimulation (Price Simulator & Margin Control for Store Approvals)
const PriceSimulationSchema = new Schema({
  simulationNo: { type: String, unique: true, required: true, index: true },
  title: { type: String },
  productId: { type: Schema.Types.ObjectId, ref: 'Product' },
  productName: { type: String, required: true },
  sku: { type: String },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer' },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store' },
  storeName: { type: String },
  mrp: { type: Number, required: true },
  requestedMarginPct: { type: Number, required: true },
  orderType: { type: String, default: 'STANDARD' },
  quantity: { type: Number, required: true },
  quantityUnit: { type: String, default: 'PCS' },
  cartonSize: { type: Number, default: 24 },
  totalUnits: { type: Number, required: true },
  suggestedPricePerUnit: { type: Number, required: true },
  suggestedPriceIncGst: { type: Number },
  gstPercent: { type: Number, default: 5 },
  unitMarginAmount: { type: Number, required: true },
  totalOrderValue: { type: Number, required: true },
  totalStoreGrossProfit: { type: Number, required: true },
  freightPerUnit: { type: Number, default: 0 },
  containerCapacityKg: { type: Number },
  scaleDiscountPct: { type: Number, default: 0 },
  status: { type: String, enum: ['DRAFT', 'COMMITTED', 'APPROVED', 'REJECTED'], default: 'DRAFT' },
  approvedBy: { type: String },
  approvedAt: { type: Date },
  approvalNotes: { type: String },
  createdBy: { type: String },
  marginRuleId: { type: Schema.Types.ObjectId, ref: 'Margin' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

PriceSimulationSchema.virtual('product', {
  ref: 'Product',
  localField: 'productId',
  foreignField: '_id',
  justOne: true
});

PriceSimulationSchema.virtual('store', {
  ref: 'Store',
  localField: 'storeId',
  foreignField: '_id',
  justOne: true
});

PriceSimulationSchema.virtual('dealer', {
  ref: 'Dealer',
  localField: 'dealerId',
  foreignField: '_id',
  justOne: true
});


MarginSchema.virtual('dealer', {
  ref: 'Dealer',
  localField: 'dealerId',
  foreignField: '_id',
  justOne: true
});

MarginSchema.virtual('store', {
  ref: 'Store',
  localField: 'storeId',
  foreignField: '_id',
  justOne: true
});

MarginSchema.virtual('product', {
  ref: 'Product',
  localField: 'productId',
  foreignField: '_id',
  justOne: true
});

MarginSchema.virtual('salesperson', {
  ref: 'User',
  localField: 'salespersonId',
  foreignField: '_id',
  justOne: true
});

// Invoice
const InvoiceSchema = new Schema({
  invoiceNo: { type: String, unique: true, required: true, index: true },
  invoiceDate: { type: Date },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer', index: true },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store', index: true },
  customerName: { type: String },
  customerPhone: { type: String },
  customerAddress: { type: String },
  customerGstAddress: { type: String },
  customerGst: { type: String },
  channel: { type: String, enum: ['B2B', 'RETAIL', 'STORE', 'CUSTOMER', 'DIRECT', 'WEBSITE', 'E_COMMERCE', 'ECOMMERCE', 'QUICK_COMMERCE', 'STALL', 'MARKETPLACE'], default: 'B2B' },
  subChannel: { type: String },
  subtotal: { type: Number, required: true },
  totalDiscount: { type: Number, default: 0 },
  totalGst: { type: Number, required: true },
  cgst: { type: Number, default: 0 },
  sgst: { type: Number, default: 0 },
  isGstEnabled: { type: Boolean, default: true },
  totalAmount: { type: Number, required: true },
  shippingCharges: { type: Number, default: 0 },
  status: { type: String, enum: ['DRAFT', 'GENERATED', 'PAID', 'CANCELLED', 'OPEN', 'CLOSED', 'INVALID', 'NIL', 'DELETED'], default: 'OPEN' },
  pdfUrl: { type: String },
  notes: { type: String },
  isCredit: { type: Boolean, default: false },
  dueDate: { type: Date },
  paidAt: { type: Date },
  invoiceType: { type: String, enum: ['NORMAL', 'ADVANCE'], default: 'NORMAL' },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  billingReason: { type: String, default: 'Spot Sale / Direct Order' },
  resultStatus: { type: String, enum: ['COLLECTED', 'PENDING_PAYMENT', 'PARTIALLY_COLLECTED', 'CANCELLED'], default: 'PENDING_PAYMENT' },
  totalCost: { type: Number, default: 0 },
  totalProfit: { type: Number, default: 0 },
  profitMarginPct: { type: Number, default: 0 },
  quotationId: { type: Schema.Types.ObjectId, ref: 'Quotation', index: true },
  quotationNo: { type: String },
  orderSource: { type: String, enum: ['CRM_SALES', 'ADMIN', 'DEALER_PORTAL', 'AMAZON', 'OTHER_MARKETPLACE', 'MANUAL_EXTERNAL', 'E_COMMERCE'], default: 'CRM_SALES' },
  externalOrderRef: { type: String, default: '' },
  externalInvoiceNo: { type: String, default: '' },
  fulfillmentStatus: { type: String, enum: ['UNASSIGNED', 'PENDING_ASSIGNMENT', 'ASSIGNED', 'STOCK_ALLOCATED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'PARTIALLY_RETURNED', 'CLOSED'], default: 'UNASSIGNED' },
  originalPdfPath: { type: String, default: '' },
  originalPdfGeneratedAt: { type: Date },
  originalPdfSnapshot: { type: Schema.Types.Mixed },
  rawItems: [Schema.Types.Mixed]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

InvoiceSchema.virtual('dealer', {
  ref: 'Dealer',
  localField: 'dealerId',
  foreignField: '_id',
  justOne: true
});

InvoiceSchema.virtual('store', {
  ref: 'Store',
  localField: 'storeId',
  foreignField: '_id',
  justOne: true
});

InvoiceSchema.virtual('items', {
  ref: 'InvoiceItem',
  localField: '_id',
  foreignField: 'invoiceId'
});

// InvoiceItem
const InvoiceItemSchema = new Schema({
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: false, index: true },
  productName: { type: String },
  name: { type: String },
  quantity: { type: Number, required: true },
  oldStockTaken: { type: Number, default: 0 },
  latestStockTaken: { type: Number, default: 0 },
  costPrice: { type: Number, default: 0 },
  totalCost: { type: Number, default: 0 },
  profit: { type: Number, default: 0 },
  profitMarginPct: { type: Number, default: 0 },
  fulfilledQuantity: { type: Number, default: 0 },
  unit: { type: String, enum: ['PCS', 'CTN'], default: 'PCS' },
  unitPrice: { type: Number, required: true },
  marginPct: { type: Number, default: 0 },
  sellingPrice: { type: Number, required: true },
  gstPercent: { type: Number, required: true },
  gstAmount: { type: Number, required: true },
  lineTotal: { type: Number, required: true }
}, {
  timestamps: false,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

InvoiceItemSchema.virtual('invoice', {
  ref: 'Invoice',
  localField: 'invoiceId',
  foreignField: '_id',
  justOne: true
});

InvoiceItemSchema.virtual('product', {
  ref: 'Product',
  localField: 'productId',
  foreignField: '_id',
  justOne: true
});

// Notification
const NotificationSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['STOCK_TRANSFER', 'INVOICE_GENERATED', 'DELIVERY_UPDATE', 'ACCOUNT_UPDATE', 'SYSTEM', 'FIELD_SALES', 'ORDER_REQUEST', 'DISPATCH_ASSIGNED', 'DISPATCH_AVAILABLE', 'DISPATCH_CLAIMED', 'UNCLAIMED_DISPATCH', 'DELIVERY_DATE_CHANGED', 'STOCK_CONFIRMED', 'STOCK_TAKEN', 'DELIVERY_COMPLETED', 'RETURN_SUBMITTED', 'STOCK_SHORTAGE', 'DISPATCH_REASSIGNED'], required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  isRead: { type: Boolean, default: false },
  metadata: { type: Schema.Types.Mixed }
}, {
  timestamps: { createdAt: true, updatedAt: false },
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

NotificationSchema.virtual('user', {
  ref: 'User',
  localField: 'userId',
  foreignField: '_id',
  justOne: true
});

// AuditLog
const AuditLogSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true },
  entity: { type: String, required: true },
  entityId: { type: String },
  recordTitle: { type: String },
  details: { type: String },
  oldValues: { type: Schema.Types.Mixed },
  newValues: { type: Schema.Types.Mixed },
  ipAddress: { type: String }
}, {
  timestamps: { createdAt: true, updatedAt: false },
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

AuditLogSchema.virtual('user', {
  ref: 'User',
  localField: 'userId',
  foreignField: '_id',
  justOne: true
});

// MarketingEvent (Calendar-based event & activity management)
const MarketingEventSchema = new Schema({
  title: { type: String, required: true },
  eventType: { type: String, enum: ['Stall', 'Exhibition', 'Promotion', 'Marketing Campaign', 'Other'], default: 'Promotion' },
  startDate: { type: Date, required: true },
  endDate: { type: Date },
  location: { type: String, required: true },
  assignedUserIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  assignedTeam: { type: String },
  description: { type: String },
  status: { type: String, enum: ['UPCOMING', 'ONGOING', 'COMPLETED', 'CANCELLED'], default: 'UPCOMING' },
  photos: [{ type: String }],
  completionNotes: { type: String },
  completedAt: { type: Date },
  completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  activityHistory: [{
    action: { type: String },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String },
    timestamp: { type: Date, default: Date.now }
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

MarketingEventSchema.virtual('assignedUsers', {
  ref: 'User',
  localField: 'assignedUserIds',
  foreignField: '_id'
});

MarketingEventSchema.virtual('creator', {
  ref: 'User',
  localField: 'createdBy',
  foreignField: '_id',
  justOne: true
});

MarketingEventSchema.virtual('completer', {
  ref: 'User',
  localField: 'completedBy',
  foreignField: '_id',
  justOne: true
});

// BulkUploadHistory
const BulkUploadHistorySchema = new Schema({
  module: { type: String, required: true }, // 'STORES', 'PRODUCTS', 'ORDERS', 'CUSTOMERS'
  filename: { type: String, required: true },
  fileType: { type: String, default: 'XLSX' },
  totalRows: { type: Number, default: 0 },
  successCount: { type: Number, default: 0 },
  failedCount: { type: Number, default: 0 },
  errors: [{
    row: Number,
    field: String,
    message: String,
    data: Schema.Types.Mixed
  }],
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

BulkUploadHistorySchema.virtual('uploader', {
  ref: 'User',
  localField: 'uploadedBy',
  foreignField: '_id',
  justOne: true
});

// StoreStock (Product-wise stock at shop/store)
const StoreStockSchema = new Schema({
  storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true, index: true },
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  currentStock: { type: Number, default: 0 },
  minThreshold: { type: Number, default: 10 },
  reorderQuantity: { type: Number, default: 24 },
  lastRestockedAt: { type: Date },
  lastAuditAt: { type: Date },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  history: [{
    action: { type: String, enum: ['INITIAL', 'AUDIT_ADJUSTMENT', 'ORDER_DELIVERY', 'MANUAL_UPDATE', 'SALE'], default: 'MANUAL_UPDATE' },
    quantityChanged: { type: Number, default: 0 },
    previousStock: { type: Number, default: 0 },
    newStock: { type: Number, default: 0 },
    notes: { type: String },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    date: { type: Date, default: Date.now }
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

StoreStockSchema.index({ storeId: 1, productId: 1 }, { unique: true });

StoreStockSchema.virtual('store', {
  ref: 'Store',
  localField: 'storeId',
  foreignField: '_id',
  justOne: true
});

StoreStockSchema.virtual('product', {
  ref: 'Product',
  localField: 'productId',
  foreignField: '_id',
  justOne: true
});

// InvoiceSequence
const InvoiceSequenceSchema = new Schema({
  _id: { type: String, required: true },
  lastNumber: { type: Number, default: 14 },
  lastInvoiceNumber: { type: Number, default: 14 },
  lastDealerInvoiceNumber: { type: Number, default: 14 },
  lastRetailerInvoiceNumber: { type: Number, default: 3 },
  lastCustomerInvoiceNumber: { type: Number, default: 0 },
  lastQuotationNumber: { type: Number, default: 14 },
  prefix: { type: String, default: 'MF/INV/DL/25-26' },
  dealerPrefix: { type: String, default: 'MF/INV/DL/25-26' },
  retailerPrefix: { type: String, default: 'MF/INV/RT/25-26' },
  customerPrefix: { type: String, default: 'MF/INV/DC/25-26' }
}, {
  timestamps: { createdAt: false, updatedAt: true },
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Lead
const LeadSchema = new Schema({
  name: { type: String, required: true },
  companyName: { type: String, required: true },
  phone: { type: String, required: true },
  email: { type: String, required: true },
  status: { type: String, enum: ['PENDING', 'CONVERTED', 'LOST'], default: 'PENDING' },
  notes: { type: String }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Visit
const VisitSchema = new Schema({
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead' },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer' },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store' },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User' },
  visitorName: { type: String, default: 'Field Sales Executive' },
  purpose: { type: String, required: true },
  outcome: { type: String },
  remarks: { type: String, default: '' },
  photos: [{ type: String }],
  latitude: { type: Number },
  longitude: { type: Number },
  checkOutLatitude: { type: Number },
  checkOutLongitude: { type: Number },
  checkInTime: { type: Date },
  checkOutTime: { type: Date },
  durationMinutes: { type: Number, default: 0 },
  verified: { type: Boolean, default: false },
  date: { type: Date, default: Date.now },
  status: { type: String, enum: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'MISSED', 'CANCELLED'], default: 'SCHEDULED' },
  isAutoCheckout: { type: Boolean, default: false },
  checkoutType: { type: String, enum: ['MANUAL', 'AUTO'], default: 'MANUAL' },
  priority: { type: String, enum: ['NORMAL', 'HIGH', 'URGENT'], default: 'NORMAL' },
  scheduledDate: { type: Date, default: Date.now },
  allocatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  paymentsCollected: { type: Number, default: 0 },
  paymentMethod: { type: String, enum: ['CASH', 'ONLINE', 'NONE'], default: 'NONE' },
  paymentProofUrl: { type: String },
  paymentReference: { type: String },
  newInvoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice' },
  orderValue: { type: Number, default: 0 },
  revisitDate: { type: Date },
  isRevisit: { type: Boolean, default: false },
  revisitReason: { type: String, default: '' },
  parentVisitId: { type: Schema.Types.ObjectId, ref: 'Visit' },
  returns: [{
    productId: { type: Schema.Types.ObjectId, ref: 'Product' },
    productName: { type: String },
    quantity: { type: Number },
    reason: { type: String }
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// StockAudit Schema
const StockAuditSchema = new Schema({
  storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer' },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User' },
  visitId: { type: Schema.Types.ObjectId, ref: 'Visit' },
  condition: { type: String, default: 'Stock Sufficient & Good' },
  shelfFacingUnits: { type: Number, default: 0 },
  damagedUnits: { type: Number, default: 0 },
  remarks: { type: String, default: '' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// StockAdjustment Schema
const StockAdjustmentSchema = new Schema({
  storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User' },
  actionType: { type: String, enum: ['RETURN', 'REPLACE', 'HOLD'], default: 'RETURN' },
  productId: { type: Schema.Types.ObjectId, ref: 'Product' },
  productName: { type: String },
  quantity: { type: Number, default: 1 },
  replacementProductId: { type: Schema.Types.ObjectId, ref: 'Product' },
  reason: { type: String },
  remarks: { type: String }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// SalespersonProfile Schema
const SalespersonProfileSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', unique: true, required: true },
  employeeCode: { type: String, unique: true, sparse: true },
  designation: { type: String, default: 'Field Sales Executive' },
  assignedZones: [{ type: String }],
  assignedDealers: [{ type: Schema.Types.ObjectId, ref: 'Dealer' }],
  assignedStores: [{ type: Schema.Types.ObjectId, ref: 'Store' }],
  phone: { type: String },
  emergencyContact: { type: String },
  monthlyTarget: { type: Number, default: 100000 },
  monthlyVisitsTarget: { type: Number, default: 120 },
  dailyVisitsTarget: { type: Number, default: 6 },
  activeBeatRoute: { type: String, default: 'Default Route' },
  lastKnownLocation: {
    latitude: Number,
    longitude: Number,
    updatedAt: Date
  },
  status: { type: String, enum: ['ACTIVE', 'ON_LEAVE', 'INACTIVE'], default: 'ACTIVE' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

SalespersonProfileSchema.virtual('user', {
  ref: 'User',
  localField: 'userId',
  foreignField: '_id',
  justOne: true
});

// CompetitorIntel Schema
const CompetitorIntelSchema = new Schema({
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store' },
  storeName: { type: String },
  competitorBrand: { type: String, required: true },
  productName: { type: String, required: true },
  packSize: { type: String },
  mrp: { type: Number },
  retailerPrice: { type: Number },
  schemes: { type: String },
  customerFeedback: { type: String },
  photos: [{ type: String }],
  date: { type: Date, default: Date.now }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Quotation Schema
const QuotationSchema = new Schema({
  quotationNo: { type: String, unique: true, required: true },
  salespersonId: { type: Schema.Types.Mixed, ref: 'User' },
  customerId: { type: Schema.Types.Mixed, ref: 'Store' },
  dealerId: { type: Schema.Types.Mixed, ref: 'Dealer' },
  customerName: { type: String, required: true },
  customerPhone: { type: String },
  customerAddress: { type: String },
  customerGstAddress: { type: String },
  customerGst: { type: String },
  customerType: { type: String },
  items: [{
    productId: { type: Schema.Types.Mixed },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true },
    pieces: { type: Number },
    cartons: { type: Number },
    mrp: { type: Number },
    unitPrice: { type: Number, required: true },
    discountPercent: { type: Number, default: 0 },
    taxPercent: { type: Number, default: 5 },
    totalPrice: { type: Number, required: true }
  }],
  rawItems: { type: Schema.Types.Mixed },
  subtotal: { type: Number, required: true },
  discountTotal: { type: Number, default: 0 },
  taxTotal: { type: Number, default: 0 },
  shippingCharges: { type: Number, default: 0 },
  grandTotal: { type: Number, required: true },
  isWithGst: { type: Boolean, default: true },
  validUntil: { type: Date },
  specialTerms: { type: String },
  status: { type: String, enum: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CONVERTED'], default: 'DRAFT' },
  invoiceNo: { type: String },
  invoiceId: { type: Schema.Types.Mixed, ref: 'Invoice' },
  invoiceDate: { type: Date },
  approvedBy: { type: Schema.Types.Mixed, ref: 'User' },
  approvedAt: { type: Date },
  rejectedBy: { type: Schema.Types.Mixed, ref: 'User' },
  rejectedAt: { type: Date },
  adminRemarks: { type: String }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// OrderAmendment Schema (Amendments & Cancellation requests)
const OrderAmendmentSchema = new Schema({
  orderId: { type: Schema.Types.ObjectId, ref: 'Order' },
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice' },
  referenceNo: { type: String, required: true },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store' },
  requestType: { type: String, enum: ['AMENDMENT', 'CANCELLATION', 'RETURN_REPLACEMENT'], required: true },
  reason: { type: String, required: true },
  proposedChanges: { type: Schema.Types.Mixed },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date },
  adminRemarks: { type: String }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// FollowUp Schema
const FollowUpSchema = new Schema({
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store' },
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead' },
  title: { type: String, required: true },
  contactPerson: { type: String },
  phone: { type: String },
  dueDate: { type: Date, required: true },
  priority: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' },
  reason: { type: String, enum: ['PAYMENT_COLLECTION', 'ORDER_BOOKING', 'PROPOSAL_REVIEW', 'COMPLAINT', 'GENERAL'], default: 'GENERAL' },
  notes: { type: String },
  status: { type: String, enum: ['PENDING', 'COMPLETED', 'CANCELLED', 'RESCHEDULED'], default: 'PENDING' },
  completedAt: { type: Date },
  outcomeRemarks: { type: String }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// PaymentCommitment Schema
const PaymentCommitmentSchema = new Schema({
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
  storeName: { type: String, required: true },
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice' },
  promisedAmount: { type: Number, required: true },
  expectedDate: { type: Date, required: true },
  customerRemarks: { type: String },
  status: { type: String, enum: ['PENDING', 'FULFILLED', 'OVERDUE', 'DEFAULTED'], default: 'PENDING' },
  fulfilledAmount: { type: Number, default: 0 },
  fulfilledDate: { type: Date }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// FieldSalesOrder Schema (Secondary Sales booked by Sales Reps on field visits)
const FieldSalesOrderSchema = new Schema({
  orderNumber: { type: String, unique: true, required: true, index: true },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  salespersonName: { type: String },
  salespersonPhone: { type: String },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true, index: true },
  storeName: { type: String },
  storeOwnerName: { type: String },
  storePhone: { type: String },
  storeAddress: { type: String },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer', index: true },
  dealerName: { type: String },
  items: [{
    productId: { type: Schema.Types.ObjectId, ref: 'Product' },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true },
    mrp: { type: Number },
    marginPct: { type: Number, default: 0 },
    profitMarginAmount: { type: Number, default: 0 },
    unitPrice: { type: Number },
    price: { type: Number, required: true },
    lineTotal: { type: Number }
  }],
  totalAmount: { type: Number, required: true },
  totalMarginSavings: { type: Number, default: 0 },
  averageMarginPct: { type: Number, default: 0 },
  paymentMethod: { type: String, enum: ['CASH', 'UPI', 'CREDIT', 'CHEQUE', 'NONE'], default: 'NONE' },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'DISPATCHED', 'DELIVERED', 'CANCELLED'], default: 'PENDING' },
  orderType: { type: String, default: 'ORDER_REQUEST' },
  notes: { type: String },
  adminNotes: { type: String },
  dispatchDetails: { type: String },
  approvedAt: { type: Date },
  dispatchedAt: { type: Date },
  deliveredAt: { type: Date },
  cancelledAt: { type: Date },
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

FieldSalesOrderSchema.virtual('salesperson', {
  ref: 'User',
  localField: 'salespersonId',
  foreignField: '_id',
  justOne: true
});

FieldSalesOrderSchema.virtual('store', {
  ref: 'Store',
  localField: 'storeId',
  foreignField: '_id',
  justOne: true
});

FieldSalesOrderSchema.virtual('dealer', {
  ref: 'Dealer',
  localField: 'dealerId',
  foreignField: '_id',
  justOne: true
});

// Stall Session (for location-based performance & investment tracking)
const StallSessionSchema = new Schema({
  name: { type: String, required: true },
  location: { type: String, required: true },
  operatorName: { type: String, required: true },
  investment: { type: Number, required: true, default: 0 },
  registrationAmount: { type: Number, default: 0 },
  stage: { type: Number, enum: [1, 2, 3, 4, 5], default: 1 },
  stockStatus: { type: String, enum: ['DRAFT', 'FROZEN'], default: 'DRAFT' },
  products: [{
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true },
    initialStock: { type: Number, default: 0 },
    currentStock: { type: Number, default: 0 },
    price: { type: Number, default: 0 }
  }],
  expenses: {
    store: { type: Number, default: 0 },
    travel: { type: Number, default: 0 },
    food: { type: Number, default: 0 },
    hotel: { type: Number, default: 0 },
    offer: { type: Number, default: 0 },
    billUrl: { type: String }
  },
  status: { type: String, enum: ['ACTIVE', 'CLOSED'], default: 'ACTIVE' },
  startDate: { type: Date, default: Date.now },
  endDate: { type: Date }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Stall Sale (high-speed billing transactions)
const StallSaleSchema = new Schema({
  stallSessionId: { type: Schema.Types.ObjectId, ref: 'StallSession', required: true, index: true },
  totalAmount: { type: Number, required: true },
  discountAmount: { type: Number, default: 0 },
  paymentMethod: { type: String, enum: ['CASH', 'ONLINE'], required: true },
  items: [{
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true }
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Sample
const SampleSchema = new Schema({
  leadId: { type: Schema.Types.ObjectId, ref: 'Lead' },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer' },
  products: [{
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true }
  }],
  status: { type: String, enum: ['PENDING', 'CONVERTED', 'REJECTED'], default: 'PENDING' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Return
const ReturnSchema = new Schema({
  returnNo: { type: String, unique: true, required: true },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer', required: false },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store' },
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', index: true },
  transferId: { type: Schema.Types.ObjectId, ref: 'StockTransfer' },
  dispatchId: { type: Schema.Types.ObjectId, ref: 'DispatchOrder', index: true },
  employeeUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  type: { type: String, enum: ['DEALER_TO_WAREHOUSE', 'STORE_TO_DEALER', 'DELIVERY_RETURN'], required: true },
  items: [{
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, default: '' },
    stockId: { type: String, default: '' },
    batchId: { type: String, default: '' },
    quantity: { type: Number, required: true },
    condition: { type: String, enum: ['SALEABLE', 'DAMAGED', 'EXPIRED'], default: 'SALEABLE' },
    reason: { type: String, default: 'Defective/Return' }
  }],
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
  verificationStatus: { type: String, enum: ['PENDING_INSPECTION', 'VERIFIED', 'REJECTED'], default: 'PENDING_INSPECTION' },
  verifiedBy: { type: String },
  verifiedAt: { type: Date },
  photoUrl: { type: String, default: '' },
  receiveDestination: {
    type: String,
    enum: ['WAREHOUSE_STOCK', 'RAW_INVENTORY', 'DAMAGED_SCRAP', 'DEALER_STOCK'],
    default: null
  },
  receivedAt: { type: Date },
  receivedBy: { type: String },
  notes: { type: String }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

ReturnSchema.virtual('dealer', {
  ref: 'Dealer',
  localField: 'dealerId',
  foreignField: '_id',
  justOne: true
});

// StockRequest (Dealer Order Requests)
const StockRequestSchema = new Schema({
  requestNo: { type: String, unique: true, required: true },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer', required: true },
  items: [{
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true }
  }],
  status: { type: String, enum: ['PENDING', 'DISPATCHED', 'CANCELLED'], default: 'PENDING' },
  notes: { type: String }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

StockRequestSchema.virtual('dealer', {
  ref: 'Dealer',
  localField: 'dealerId',
  foreignField: '_id',
  justOne: true
});

// ComplaintTicket
const ComplaintTicketSchema = new Schema({
  ticketNo: { type: String, unique: true, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  subject: { type: String, required: true },
  category: { type: String, enum: ['DELIVERY', 'BILLING', 'QUALITY', 'OTHER'], default: 'OTHER' },
  priority: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH'], default: 'MEDIUM' },
  status: { type: String, enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED'], default: 'OPEN' },
  description: { type: String, required: true },
  replies: [{
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true },
    message: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
  }]
});

// Expense Schema
const ExpenseSchema = new Schema({
  title: { type: String, required: true },
  amount: { type: Number, required: true, min: 0 },
  date: { type: Date, default: Date.now, required: true },
  category: { type: String, required: true },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer', index: true },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store', index: true },
  stallSessionId: { type: Schema.Types.ObjectId, ref: 'StallSession', index: true },
  submittedBy: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  staffName: { type: String },
  billUrl: String,
  notes: String,
  status: { type: String, enum: ['SUBMITTED', 'APPROVED', 'REJECTED'], default: 'SUBMITTED' },
  rejectionRemarks: { type: String, default: '' },
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  approvedAt: { type: Date }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

ExpenseSchema.virtual('store', {
  ref: 'Store',
  localField: 'storeId',
  foreignField: '_id',
  justOne: true
});

ExpenseSchema.virtual('stallSession', {
  ref: 'StallSession',
  localField: 'stallSessionId',
  foreignField: '_id',
  justOne: true
});

// Offer Item Schema
const OfferItemSchema = new Schema({
  name: { type: String, required: true },
  description: { type: String },
  purchaseCost: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 0 },
  initialQuantity: { type: Number, required: true, min: 0 }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Offer Distribution Schema
const OfferDistributionSchema = new Schema({
  offerItemId: { type: Schema.Types.ObjectId, ref: 'OfferItem', required: true, index: true },
  quantity: { type: Number, required: true, min: 1 },
  date: { type: Date, default: Date.now, required: true },
  distributedToType: { type: String, enum: ['STORE', 'EVENT', 'GENERAL', 'DEALER', 'SALESPERSON'], required: true },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store', index: true },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer', index: true },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  stallSessionId: { type: Schema.Types.ObjectId, ref: 'StallSession', index: true },
  notes: String
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

OfferDistributionSchema.virtual('offerItem', {
  ref: 'OfferItem',
  localField: 'offerItemId',
  foreignField: '_id',
  justOne: true
});

OfferDistributionSchema.virtual('store', {
  ref: 'Store',
  localField: 'storeId',
  foreignField: '_id',
  justOne: true
});

OfferDistributionSchema.virtual('dealer', {
  ref: 'Dealer',
  localField: 'dealerId',
  foreignField: '_id',
  justOne: true
});

OfferDistributionSchema.virtual('salesperson', {
  ref: 'User',
  localField: 'salespersonId',
  foreignField: '_id',
  justOne: true
});

OfferDistributionSchema.virtual('stallSession', {
  ref: 'StallSession',
  localField: 'stallSessionId',
  foreignField: '_id',
  justOne: true
});

// Vendor Schema for Vendor Registration & Onboarding
const VendorSchema = new Schema({
  legalName: { type: String, required: true, trim: true, index: true },
  tradeName: { type: String, trim: true },
  companyType: { 
    type: String, 
    default: 'Proprietorship',
    index: true 
  },
  primaryContactPerson: { type: String, required: true, trim: true },
  phone: { type: String, required: true, trim: true, index: true },
  email: { type: String, required: true, trim: true, lowercase: true, index: true },
  officeAddress: { type: String, required: true },
  gstin: { type: String, trim: true, uppercase: true, index: true },
  pan: { type: String, trim: true, uppercase: true, index: true },
  bankDetails: {
    accountNumber: { type: String, trim: true },
    ifscCode: { type: String, trim: true, uppercase: true },
    bankName: { type: String, trim: true },
    branchName: { type: String, trim: true }
  },
  supplyCategory: { 
    type: String, 
    required: true,
    index: true 
  },
  subCategories: [{ type: String, trim: true }],
  status: { 
    type: String, 
    enum: ['ACTIVE', 'INACTIVE', 'PENDING_APPROVAL'], 
    default: 'ACTIVE',
    index: true 
  },
  agreementStatus: {
    type: String,
    enum: ['NOT_GENERATED', 'GENERATED', 'SIGNED_DIGITALLY', 'SIGNED_PHYSICALLY'],
    default: 'NOT_GENERATED',
    index: true
  },
  agreementDetails: {
    agreementNumber: { type: String },
    generatedAt: { type: Date },
    signedAt: { type: Date },
    signerName: { type: String },
    signerTitle: { type: String },
    signatureData: { type: String },
    signingMethod: { type: String },
    customPreamble: { type: String },
    customTerms: [{ type: String }]
  },
  notes: { type: String }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});


// ======================================================
// E-COMMERCE SCHEMAS
// ======================================================

// Combo Schema
const ComboSchema = new Schema({
  products: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
  comboPrice: { type: Number, required: true, min: 0 }
});

// Banner Schema
const BannerSchema = new Schema({
  page: { type: String, enum: ['home', 'products', 'about', 'contact'], required: true, index: true },
  image: { type: String, required: true },
  mobileImage: { type: String },
  title: String,
  subtitle: String,
  link: String,
  order: { type: Number, default: 0, index: true },
  active: { type: Boolean, default: true, index: true }
}, { timestamps: true });

// BlogPost Schema
const BlogPostSchema = new Schema({
  title: { type: String, required: true, trim: true, index: true },
  slug: { type: String, unique: true, index: true },
  content: { type: String, required: true },
  excerpt: String,
  featuredImage: String,
  video: String,
  category: { type: String, index: true },
  tags: { type: [String], index: true },
  isPublished: { type: Boolean, default: false, index: true },
  publishedAt: { type: Date, index: true }
}, { timestamps: true });

// Career Schema
const CareerSchema = new Schema({
  title: { type: String, required: true, index: true },
  slug: { type: String, unique: true, index: true },
  description: String,
  requirements: [String],
  responsibilities: [String],
  location: { type: String, index: true },
  department: { type: String, index: true },
  employmentType: { type: String, index: true },
  experience: String,
  salary: {
    min: Number,
    max: Number,
    currency: { type: String, default: 'INR' }
  },
  isActive: { type: Boolean, default: true, index: true }
}, { timestamps: true });

// PressRelease Schema
const PressReleaseSchema = new Schema({
  title: { type: String, required: true, trim: true },
  slug: { type: String, unique: true, lowercase: true },
  summary: { type: String, required: true },
  content: { type: String },
  externalLink: { type: String },
  image: { type: String },
  images: [String],
  video: String,
  date: { type: Date, default: Date.now, required: true },
  isPublished: { type: Boolean, default: true }
}, { timestamps: true });

// Review Schema
const ReviewSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  product: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  order: { type: Schema.Types.ObjectId, ref: 'Order', index: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, required: true, maxlength: 1000 },
  images: [String],
  isApproved: { type: Boolean, default: false, index: true },
  adminResponse: {
    text: String,
    date: Date
  }
}, { timestamps: true });

// Setting Schema
const SettingSchema = new Schema({
  key: { type: String, required: true, unique: true, index: true, default: 'site_settings' },
  website_name: { type: String, default: 'MANSARA Foods' },
  contact_email: { type: String, default: 'contact@mansarafoods.com' },
  phone_number: String,
  address: String,
  facebook_url: String,
  instagram_url: String,
  twitter_url: String,
  whatsapp_number: String,
  freeShippingThreshold: { type: Number, default: 0 },
  defaultShippingCharge: { type: Number, default: 0 },
  enableB2cStall: { type: Boolean, default: true },
  enableFieldSales: { type: Boolean, default: true },
  googleMapsApiKey: { type: String, default: '' },
  // Invoice Configuration Fields
  companyName: { type: String, default: 'Mansara Foods Pvt. Ltd.' },
  logoBase64: { type: String, default: '' },
  logoUrl: { type: String, default: '' },
  gstNumber: { type: String, default: '33AAUCM3644B1ZJ' },
  city: { type: String, default: '' },
  state: { type: String, default: 'Tamil Nadu' },
  pincode: { type: String, default: '600077' },
  phone: { type: String, default: '+91 98765 43210' },
  email: { type: String, default: 'info@mansarafoods.com' },
  invoicePrefix: { type: String, default: 'MF/INV/DL/25-26' },
  dealerInvoicePrefix: { type: String, default: 'MF/INV/DL/25-26' },
  retailerInvoicePrefix: { type: String, default: 'MF/INV/RT/25-26' },
  customerInvoicePrefix: { type: String, default: 'MF/INV/DC/25-26' },
  nextSequenceNumber: { type: Number, default: 15 },
  nextDealerInvoiceNumber: { type: Number, default: 15 },
  nextRetailerInvoiceNumber: { type: Number, default: 4 },
  nextCustomerInvoiceNumber: { type: Number, default: 1 },
  placeOfSupply: { type: String, default: 'Tamil Nadu (33)' },
  invoiceTerms: { type: String, default: '1. Payment within 15 days.\n2. Interest @ 2% per month on delay.\n3. Claims if any must be reported at delivery.' },
  bankDetails: {
    bankName: { type: String, default: 'HDFC Bank Ltd.' },
    accountNo: { type: String, default: '50200117036854' },
    ifscCode: { type: String, default: 'HDFC0001947' },
    branch: { type: String, default: 'Iyyapanthangal Branch' },
    accountType: { type: String, default: 'Current' },
    upiId: { type: String, default: 'vyapar.175693710434@hdfcbank' }
  },
  signatoryTitle: { type: String, default: 'Authorised Signatory' },
  signatoryName: { type: String, default: 'Mansara Foods Pvt. Ltd.' }
}, { timestamps: true, strict: false });

// Order Schema
const OrderSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  orderId: { type: String, unique: true, required: true, index: true },
  date: { type: Date, default: Date.now, index: true },
  total: { type: Number, required: true, min: 0, index: true },
  paymentStatus: { type: String, default: 'Pending', index: true },
  orderStatus: { type: String, default: 'Ordered', index: true },
  feedbackStatus: { type: String, default: 'Pending', index: true },
  items: [{
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
    image: String,
    weight: String
  }],
  deliveryAddress: {
    firstName: { type: String, required: true },
    lastName: { type: String },
    street: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    zip: { type: String, required: true },
    phone: { type: String, required: true },
    whatsapp: String
  },
  paymentMethod: { type: String, default: 'Cash on Delivery', index: true },
  estimatedDeliveryDate: { type: Date, index: true },
  trackingNumber: String,
  courier: String,
  shipping: {
    srOrderId: String,
    shipmentId: String,
    awb: { type: String, index: true },
    courierName: String,
    labelUrl: String,
    invoiceUrl: String,
    status: { type: String, default: 'pending' },
    trackingUrl: String
  }
}, { timestamps: true });

// Raw Material Category Schema
const RawMaterialCategorySchema = new Schema({
  name: { type: String, unique: true, required: true, trim: true },
  code: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
  description: { type: String, default: '' },
  subCategories: [{ type: String, trim: true }],
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

RawMaterialCategorySchema.virtual('items', {
  ref: 'RawMaterialItem',
  localField: '_id',
  foreignField: 'categoryId'
});

// Raw Material Product / Item Schema
const RawMaterialItemSchema = new Schema({
  name: { type: String, required: true, trim: true },
  sku: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
  categoryId: { type: Schema.Types.ObjectId, ref: 'RawMaterialCategory', required: true, index: true },
  categoryName: { type: String, default: '' },
  subCategory: { type: String, trim: true, default: '' },
  unit: { type: String, default: 'kg' },
  costPerUnit: { type: Number, default: 0 },
  currentStock: { type: Number, default: 0 },
  minStockLevel: { type: Number, default: 10 },
  hsnCode: { type: String, default: '' },
  gstPercent: { type: Number, default: 5 },
  storageCondition: { type: String, default: 'Cool & Dry' },
  specifications: { type: String, default: '' },
  notes: { type: String, default: '' },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

RawMaterialItemSchema.virtual('category', {
  ref: 'RawMaterialCategory',
  localField: 'categoryId',
  foreignField: '_id',
  justOne: true
});


// Beat & Route Management Schemas
const BeatSchema = new Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, unique: true, trim: true, uppercase: true },
  territory: { type: String, default: '' },
  assignedSalespersons: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  workingDays: { type: [String], default: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  boundary: {
    centerLat: { type: Number, default: null },
    centerLng: { type: Number, default: null },
    radiusKm: { type: Number, default: 5 },
    polygon: { type: [[Number]], default: [] } // [[lat, lng], ...]
  },
  stores: [{ type: Schema.Types.ObjectId, ref: 'Store' }],
  plannedRoute: [{
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
    sequence: { type: Number, required: true },
    distanceFromPrevKm: { type: Number, default: 0 },
    etaMin: { type: Number, default: 0 }
  }],
  estimatedDistanceKm: { type: Number, default: 0 },
  estimatedDurationMin: { type: Number, default: 0 },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

const BeatAssignmentSchema = new Schema({
  beatId: { type: Schema.Types.ObjectId, ref: 'Beat', required: true },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: String, required: true }, // YYYY-MM-DD
  dayOfWeek: { type: String },
  assignedByAdmin: { type: Boolean, default: false },
  targetVisitCount: { type: Number, default: null },
  overrideReason: { type: String, default: '' },
  status: { type: String, enum: ['ASSIGNED', 'STARTED', 'COMPLETED', 'OVERRIDDEN'], default: 'ASSIGNED' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

const BeatSessionSchema = new Schema({
  beatId: { type: Schema.Types.ObjectId, ref: 'Beat', required: true },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: String, required: true }, // YYYY-MM-DD
  startTime: { type: Date, default: Date.now },
  endTime: { type: Date, default: null },
  startLat: { type: Number, default: null },
  startLng: { type: Number, default: null },
  endLat: { type: Number, default: null },
  endLng: { type: Number, default: null },
  status: { type: String, enum: ['IN_PROGRESS', 'COMPLETED'], default: 'IN_PROGRESS' },
  plannedStops: [{
    storeId: { type: Schema.Types.ObjectId, ref: 'Store' },
    sequence: { type: Number }
  }],
  actualStops: [{
    storeId: { type: Schema.Types.ObjectId, ref: 'Store' },
    sequence: { type: Number },
    visitId: { type: String },
    visitedAt: { type: Date },
    skipped: { type: Boolean, default: false },
    skipReason: { type: String, default: '' },
    deviationReason: { type: String, default: '' }
  }],
  totalDistanceKm: { type: Number, default: 0 },
  incompleteReason: { type: String, default: '' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

const Beat = mongoose.model('Beat', BeatSchema, 'beats');
const BeatAssignment = mongoose.model('BeatAssignment', BeatAssignmentSchema, 'beat_assignments');
const BeatSession = mongoose.model('BeatSession', BeatSessionSchema, 'beat_sessions');

OrderSchema.index({ createdAt: -1 });
StockMovementSchema.index({ createdAt: -1 });
StockTransferSchema.index({ createdAt: -1 });
InvoiceSchema.index({ createdAt: -1, status: 1 });
MarketingEventSchema.index({ startDate: 1, endDate: 1 });
ReturnSchema.index({ createdAt: -1 });

// Compile Models
const User = mongoose.model('User', UserSchema, 'users');
const Dealer = mongoose.model('Dealer', DealerSchema, 'dealers');
const Category = mongoose.model('Category', CategorySchema, 'categories');
const Product = mongoose.model('Product', ProductSchema, 'products');
const Combo = Product.discriminator('Combo', ComboSchema);
const Banner = mongoose.model('Banner', BannerSchema, 'banners');
const BlogPost = mongoose.model('BlogPost', BlogPostSchema, 'blogposts');
const Career = mongoose.model('Career', CareerSchema, 'careers');
const PressRelease = mongoose.model('PressRelease', PressReleaseSchema, 'pressreleases');
const Review = mongoose.model('Review', ReviewSchema, 'reviews');
const Setting = mongoose.model('Setting', SettingSchema, 'settings');
const Order = mongoose.model('Order', OrderSchema, 'orders');
const CompanyInventory = mongoose.model('CompanyInventory', CompanyInventorySchema, 'company_inventory');
const DealerInventory = mongoose.model('DealerInventory', DealerInventorySchema, 'dealer_inventory');
const StockMovement = mongoose.model('StockMovement', StockMovementSchema, 'stock_movements');
const StockTransfer = mongoose.model('StockTransfer', StockTransferSchema, 'stock_transfers');
const StockTransferItem = mongoose.model('StockTransferItem', StockTransferItemSchema, 'stock_transfer_items');
const Store = mongoose.model('Store', StoreSchema, 'stores');
const Margin = mongoose.model('Margin', MarginSchema, 'margins');
const Invoice = mongoose.model('Invoice', InvoiceSchema, 'invoices');
const InvoiceItem = mongoose.model('InvoiceItem', InvoiceItemSchema, 'invoice_items');
const Notification = mongoose.model('Notification', NotificationSchema, 'notifications');
const AuditLog = mongoose.model('AuditLog', AuditLogSchema, 'audit_logs');
const InvoiceSequence = mongoose.model('InvoiceSequence', InvoiceSequenceSchema, 'invoice_sequence');
const Lead = mongoose.model('Lead', LeadSchema, 'leads');
const Visit = mongoose.model('Visit', VisitSchema, 'visits');
const StallSession = mongoose.model('StallSession', StallSessionSchema, 'stall_sessions');
const StallSale = mongoose.model('StallSale', StallSaleSchema, 'stall_sales');
const Sample = mongoose.model('Sample', SampleSchema, 'samples');
const Return = mongoose.model('Return', ReturnSchema, 'returns');
const StockRequest = mongoose.model('StockRequest', StockRequestSchema, 'stock_requests');
const ComplaintTicket = mongoose.model('ComplaintTicket', ComplaintTicketSchema, 'complaint_tickets');
// SavedReport Schema
const SavedReportSchema = new Schema({
  title: { type: String, required: true },
  type: { type: String, required: true },
  parameters: { type: Schema.Types.Mixed },
  data: { type: Schema.Types.Mixed },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  creatorName: { type: String, default: 'Admin' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

SavedReportSchema.virtual('creator', {
  ref: 'User',
  localField: 'createdBy',
  foreignField: '_id',
  justOne: true
});

// Purchase Request Schema (PR & Quote Selection)
const PurchaseRequestSchema = new Schema({
  prNumber: { type: String, required: true, unique: true, index: true },
  items: [{
    itemName: { type: String, required: true },
    category: { type: String, default: 'Raw Materials' },
    requiredQuantity: { type: Number, required: true },
    unit: { type: String, default: 'kg' },
    targetDeliveryDate: { type: Date }
  }],
  requestedBy: { type: String, default: 'Inventory Automation System' },
  status: {
    type: String,
    enum: ['OPEN', 'QUOTES_RECEIVED', 'PO_CREATED', 'CLOSED'],
    default: 'OPEN',
    index: true
  },
  quotes: [{
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor' },
    vendorName: { type: String },
    vendorInvoiceNumber: { type: String },
    quotedUnitPrice: { type: Number },
    totalQuoteAmount: { type: Number },
    paymentTerms: { type: String, default: 'Net 30 Days' },
    leadTimeDays: { type: Number },
    validUntil: { type: Date },
    itemizedPrices: [{
      itemName: { type: String },
      unitPrice: { type: Number },
      totalPrice: { type: Number }
    }],
    notes: { type: String },
    status: { type: String, enum: ['PENDING', 'ACCEPTED', 'REJECTED'], default: 'PENDING' }
  }],
  selectedVendorId: { type: Schema.Types.ObjectId, ref: 'Vendor' },
  selectedVendorName: { type: String },
  selectedInvoiceNumber: { type: String },
  notes: { type: String }
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

// Purchase Order Schema (PO Generation)
const PurchaseOrderSchema = new Schema({
  poNumber: { type: String, required: true, unique: true, index: true },
  prId: { type: Schema.Types.ObjectId, ref: 'PurchaseRequest' },
  prNumber: { type: String },
  vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
  vendorName: { type: String, required: true },
  vendorInvoiceNumber: { type: String },
  vendorEmail: { type: String },
  vendorPhone: { type: String },
  vendorAddress: { type: String },
  vendorGstin: { type: String },
  items: [{
    itemName: { type: String, required: true },
    category: { type: String, default: 'Raw Materials' },
    orderedQuantity: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    totalPrice: { type: Number, required: true },
    unit: { type: String, default: 'kg' }
  }],
  totalAmount: { type: Number, required: true },
  paymentTerms: { type: String, default: 'Net 30 Days' },
  expectedDeliveryDate: { type: Date },
  status: {
    type: String,
    enum: ['SENT_TO_VENDOR', 'CONFIRMED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'],
    default: 'SENT_TO_VENDOR',
    index: true
  },
  notes: { type: String }
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

// Goods Receipt Note Schema (GRN, Batch ID & Quality Check)
const GoodsReceiptNoteSchema = new Schema({
  grnNumber: { type: String, required: true, unique: true, index: true },
  poId: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder', required: true, index: true },
  poNumber: { type: String, required: true },
  vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
  vendorName: { type: String, required: true },
  invoiceNumber: { type: String },
  challanNumber: { type: String },
  items: [{
    itemName: { type: String, required: true },
    category: { type: String, default: 'Raw Materials' },
    orderedQuantity: { type: Number, required: true },
    receivedQuantity: { type: Number, required: true },
    acceptedQuantity: { type: Number, required: true },
    rejectedQuantity: { type: Number, default: 0 },
    unitPrice: { type: Number, required: true },
    acceptedAmount: { type: Number, required: true },
    unit: { type: String, default: 'kg' },
    batchId: { type: String, required: true },
    expiryDate: { type: Date },
    qualityStatus: { type: String, enum: ['PASS', 'FAIL', 'CONDITIONAL_PASS'], default: 'PASS' },
    qualityNotes: { type: String }
  }],
  totalAcceptedAmount: { type: Number, required: true },
  inspectedBy: { type: String, default: 'Quality Assurance Lead' },
  receivedDate: { type: Date, default: Date.now },
  inventoryUpdated: { type: Boolean, default: true },
  paymentStatus: {
    type: String,
    enum: ['PENDING_PAYMENT', 'PARTIALLY_PAID', 'PAID'],
    default: 'PENDING_PAYMENT',
    index: true
  },
  paymentDetails: {
    paidAmount: { type: Number, default: 0 },
    paidAt: { type: Date },
    paymentReference: { type: String },
    paymentMode: { type: String }
  },
  notes: { type: String }
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

ExpenseSchema.index({ date: -1 });
PurchaseOrderSchema.index({ createdAt: -1 });
GoodsReceiptNoteSchema.index({ createdAt: -1 });

const SavedReport = mongoose.model('SavedReport', SavedReportSchema, 'saved_reports');
const Expense = mongoose.model('Expense', ExpenseSchema, 'expenses');
const OfferItem = mongoose.model('OfferItem', OfferItemSchema, 'offer_items');
const OfferDistribution = mongoose.model('OfferDistribution', OfferDistributionSchema, 'offer_distributions');
const Vendor = mongoose.model('Vendor', VendorSchema, 'vendors');
const PurchaseRequest = mongoose.model('PurchaseRequest', PurchaseRequestSchema, 'purchase_requests');
const PurchaseOrder = mongoose.model('PurchaseOrder', PurchaseOrderSchema, 'purchase_orders');
const GoodsReceiptNote = mongoose.model('GoodsReceiptNote', GoodsReceiptNoteSchema, 'goods_receipt_notes');
const PriceSimulation = mongoose.model('PriceSimulation', PriceSimulationSchema, 'price_simulations');
const SalespersonProfile = mongoose.model('SalespersonProfile', SalespersonProfileSchema, 'salesperson_profiles');
const CompetitorIntel = mongoose.model('CompetitorIntel', CompetitorIntelSchema, 'competitor_intel');
const Quotation = mongoose.model('Quotation', QuotationSchema, 'quotations');
const OrderAmendment = mongoose.model('OrderAmendment', OrderAmendmentSchema, 'order_amendments');
const FollowUp = mongoose.model('FollowUp', FollowUpSchema, 'follow_ups');
const PaymentCommitment = mongoose.model('PaymentCommitment', PaymentCommitmentSchema, 'payment_commitments');
const FieldSalesOrder = mongoose.model('FieldSalesOrder', FieldSalesOrderSchema, 'field_sales_orders');
const StockAudit = mongoose.model('StockAudit', StockAuditSchema, 'stock_audits');
const StockAdjustment = mongoose.model('StockAdjustment', StockAdjustmentSchema, 'stock_adjustments');
const RawMaterialCategory = mongoose.model('RawMaterialCategory', RawMaterialCategorySchema, 'raw_material_categories');
const RawMaterialItem = mongoose.model('RawMaterialItem', RawMaterialItemSchema, 'raw_material_items');
const MarketingEvent = mongoose.model('MarketingEvent', MarketingEventSchema, 'marketing_events');
const BulkUploadHistory = mongoose.model('BulkUploadHistory', BulkUploadHistorySchema, 'bulk_upload_history');
const StoreStock = mongoose.model('StoreStock', StoreStockSchema, 'store_stocks');

// ─────────────────────────────────────────────
// END-TO-END DISPATCH, FIFO ALLOCATION, CUSTODY & DELIVERY WORKFLOW SCHEMAS
// ─────────────────────────────────────────────
CompanyInventorySchema.index({ productId: 1, mfgDate: 1, expiryDate: 1 });

const DispatchOrderSchema = new Schema({
  dispatchNo: { type: String, unique: true, required: true, index: true },
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', unique: true, sparse: true, index: true },
  invoiceNo: { type: String, default: '', index: true },
  orderId: { type: String, default: '' },
  orderSource: { type: String, enum: ['CRM_SALES', 'ADMIN', 'DEALER_PORTAL', 'AMAZON', 'OTHER_MARKETPLACE', 'MANUAL_EXTERNAL', 'E_COMMERCE'], default: 'CRM_SALES' },
  externalOrderRef: { type: String, default: '' },
  externalInvoiceNo: { type: String, default: '' },
  customerType: { type: String, enum: ['STORE', 'DEALER', 'DIRECT'], default: 'STORE' },
  customerId: { type: String, default: '' },
  storeId: { type: Schema.Types.ObjectId, ref: 'Store', index: true },
  dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer', index: true },
  customerName: { type: String, required: true },
  shopName: { type: String, default: '' },
  customerPhone: { type: String, default: '' },
  deliveryAddress: { type: String, default: '' },
  gpsLat: { type: Number, default: null },
  gpsLng: { type: Number, default: null },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  assignedEmployeeId: { type: Schema.Types.ObjectId, ref: 'User', index: true, default: null },
  claimedByRole: { type: String, default: '' },
  assignedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  assignedAt: { type: Date },
  salesBroadcastSentAt: { type: Date },
  unclaimedAlertSentAt: { type: Date },
  orderDate: { type: Date, default: Date.now },
  originalDeliveryDate: { type: Date },
  scheduledDeliveryDate: { type: Date, index: true },
  orderRemarks: { type: String, default: '' },
  status: {
    type: String,
    enum: ['PENDING_ASSIGNMENT', 'ASSIGNED', 'STOCK_ALLOCATED', 'STOCK_CONFIRMED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURN_SUBMITTED', 'RECONCILED', 'CANCELLED'],
    default: 'PENDING_ASSIGNMENT',
    index: true
  },
  allocationPolicy: { type: String, enum: ['FIFO', 'FEFO'], default: 'FIFO' },
  totalCartons: { type: Number, default: 0 },
  items: [{
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    sku: { type: String, default: '' },
    productName: { type: String, required: true },
    unit: { type: String, default: 'CTN' },
    requiredQty: { type: Number, required: true, min: 0 },
    cartonCount: { type: Number, default: 0 },
    allocatedQty: { type: Number, default: 0 },
    confirmedByEmployee: { type: Boolean, default: false },
    confirmedAt: { type: Date },
    confirmedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    deliveredQty: { type: Number, default: 0 },
    returnedQty: { type: Number, default: 0 },
    adjustmentQty: { type: Number, default: 0 }
  }],
  stockTakenAt: { type: Date },
  stockTakenBy: { type: Schema.Types.ObjectId, ref: 'User' },
  deliveredAt: { type: Date },
  deliveredBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reconciliationStatus: { type: String, enum: ['PENDING', 'RECONCILED', 'DISCREPANCY'], default: 'PENDING' },
  discrepancyNotes: { type: String, default: '' },
  reconciledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reconciledAt: { type: Date },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});
DispatchOrderSchema.index({ assignedEmployeeId: 1, scheduledDeliveryDate: -1 });
DispatchOrderSchema.index({ createdAt: -1 });

const DispatchStockAllocationSchema = new Schema({
  dispatchId: { type: Schema.Types.ObjectId, ref: 'DispatchOrder', required: true, index: true },
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', index: true },
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  companyInventoryId: { type: Schema.Types.ObjectId, ref: 'CompanyInventory', required: true },
  stockId: { type: String, default: '' },
  batchId: { type: String, default: '' },
  mfgDate: { type: Date },
  expiryDate: { type: Date },
  availableAtAllocation: { type: Number, default: 0 },
  allocatedQty: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['RESERVED', 'TAKEN_TO_DELIVERY', 'DELIVERED', 'RETURNED', 'RELEASED'], default: 'RESERVED', index: true },
  confirmedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  confirmedAt: { type: Date }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

const DispatchDateChangeSchema = new Schema({
  dispatchId: { type: Schema.Types.ObjectId, ref: 'DispatchOrder', required: true, index: true },
  originalDate: { type: Date, required: true },
  newDate: { type: Date, required: true },
  reason: { type: String, required: true },
  changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  changedAt: { type: Date, default: Date.now }
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

const DeliveryProofSchema = new Schema({
  dispatchId: { type: Schema.Types.ObjectId, ref: 'DispatchOrder', unique: true, required: true, index: true },
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', index: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  photoUrl: { type: String, required: true },
  remarks: { type: String, required: true },
  deliveredAt: { type: Date, required: true, default: Date.now },
  latitude: { type: Number, default: null },
  longitude: { type: Number, default: null },
  deliveredItems: [{
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, default: '' },
    deliveredQty: { type: Number, required: true, min: 0 }
  }]
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

const EmployeeStockCustodySchema = new Schema({
  employeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  dispatchId: { type: Schema.Types.ObjectId, ref: 'DispatchOrder', required: true, index: true },
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', index: true },
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  companyInventoryId: { type: Schema.Types.ObjectId, ref: 'CompanyInventory' },
  stockId: { type: String, default: '' },
  batchId: { type: String, default: '' },
  takenQty: { type: Number, required: true, min: 0 },
  deliveredQty: { type: Number, default: 0, min: 0 },
  returnedQty: { type: Number, default: 0, min: 0 },
  adjustedQty: { type: Number, default: 0 },
  remainingQty: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['WITH_EMPLOYEE', 'RECONCILED', 'DISCREPANCY'], default: 'WITH_EMPLOYEE', index: true },
  adjustmentReason: { type: String, default: '' },
  reconciledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reconciledAt: { type: Date }
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });
EmployeeStockCustodySchema.index({ dispatchId: 1, productId: 1, batchId: 1 });

const WorkflowCalendarEventSchema = new Schema({
  eventType: {
    type: String,
    enum: ['INVOICE_BILLED', 'DISPATCH_ASSIGNED', 'SCHEDULED_DELIVERY', 'DATE_CHANGED', 'STOCK_TAKEN', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURN_SUBMITTED', 'RETURN_VERIFIED'],
    required: true,
    index: true
  },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  eventDate: { type: Date, required: true, index: true },
  dispatchId: { type: Schema.Types.ObjectId, ref: 'DispatchOrder', index: true },
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', index: true },
  customerName: { type: String, default: '' },
  assignedEmployeeId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  salespersonId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  status: { type: String, default: 'SCHEDULED' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

const PushSubscriptionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  endpoint: { type: String, required: true, unique: true },
  keys: {
    p256dh: { type: String, required: true },
    auth: { type: String, required: true }
  },
  userAgent: { type: String, default: '' }
}, { timestamps: true });

// R&D Formulation / Bill of Materials (BOM)
const FormulationSchema = new Schema({
  code: { type: String, unique: true, required: true, index: true },
  name: { type: String, required: true },
  productId: { type: Schema.Types.ObjectId, ref: 'Product', index: true },
  productName: { type: String, default: '' },
  category: { type: String, default: 'General' },
  version: { type: String, default: '1.0' },
  status: { type: String, enum: ['DRAFT', 'LAB_TESTING', 'APPROVED', 'ARCHIVED'], default: 'LAB_TESTING' },
  fssaiStatus: { type: String, enum: ['DRAFT', 'LAB_TESTING', 'CERTIFIED_PASS', 'FAILED'], default: 'LAB_TESTING' },
  approvedBy: { type: String, default: 'Pending QC Review' },
  approvedById: { type: Schema.Types.ObjectId, ref: 'User' },
  approvedAt: { type: Date },
  shelfLifeDays: { type: Number, default: 180 },
  targetBatchKg: { type: Number, default: 100 },
  expectedYieldPct: { type: Number, default: 95 },
  ingredients: [{
    rawMaterialId: { type: Schema.Types.ObjectId, ref: 'RawMaterialItem' },
    itemName: { type: String, required: true },
    category: { type: String, default: 'Raw Material' },
    percentage: { type: Number, required: true, min: 0 },
    costPerKg: { type: Number, default: 0 },
    notes: { type: String, default: '' }
  }],
  packaging: [{
    itemName: { type: String, required: true },
    unit: { type: String, default: 'Pouches' },
    ratioPerKg: { type: Number, default: 0 },
    costPerUnit: { type: Number, default: 0 }
  }],
  trialNotes: { type: String, default: '' },
  trialLogs: [{
    date: { type: Date, default: Date.now },
    batchKg: { type: Number, default: 0 },
    actualYieldKg: { type: Number, default: 0 },
    moisturePct: { type: Number },
    outcome: { type: String, enum: ['PASS', 'REWORK', 'HOLD'], default: 'PASS' },
    notes: { type: String, default: '' },
    loggedBy: { type: String, default: 'Admin' }
  }],
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

const DispatchOrder = mongoose.model('DispatchOrder', DispatchOrderSchema, 'dispatch_orders');
const DispatchStockAllocation = mongoose.model('DispatchStockAllocation', DispatchStockAllocationSchema, 'dispatch_stock_allocations');
const DispatchDateChange = mongoose.model('DispatchDateChange', DispatchDateChangeSchema, 'dispatch_date_changes');
const DeliveryProof = mongoose.model('DeliveryProof', DeliveryProofSchema, 'delivery_proofs');
const EmployeeStockCustody = mongoose.model('EmployeeStockCustody', EmployeeStockCustodySchema, 'employee_stock_custody');
const WorkflowCalendarEvent = mongoose.model('WorkflowCalendarEvent', WorkflowCalendarEventSchema, 'workflow_calendar_events');
const PushSubscription = mongoose.model('PushSubscription', PushSubscriptionSchema, 'push_subscriptions');
const Formulation = mongoose.model('Formulation', FormulationSchema, 'rnd_formulations');

// E-Commerce Analytics Comments Schema (S.No 32)
const EcomAnalyticsCommentSchema = new Schema({
  text: { type: String, required: true, trim: true, maxlength: 1000 },
  category: { type: String, enum: ['GENERAL', 'REVENUE', 'PRODUCTS', 'CUSTOMERS', 'INVENTORY'], default: 'GENERAL', index: true },
  authorId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  authorName: { type: String, default: 'Admin' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});
const EcomAnalyticsComment = mongoose.model('EcomAnalyticsComment', EcomAnalyticsCommentSchema, 'ecom_analytics_comments');

// Payroll / Salary Module Schema (S.No 35)
const SalaryRecordSchema = new Schema({
  staffUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  employeeName: { type: String, required: true, trim: true },
  employeeCode: { type: String, default: '' },
  department: { type: String, default: 'Operations' },
  designation: { type: String, default: 'Staff' },
  month: { type: String, required: true, index: true },
  baseSalary: { type: Number, required: true, min: 0 },
  totalWorkingDays: { type: Number, default: 26, min: 1 },
  daysWorked: { type: Number, default: 26, min: 0 },
  proratedSalary: { type: Number, default: 0 },
  allowances: { type: Number, default: 0 },
  incentives: { type: Number, default: 0 },
  deductions: { type: Number, default: 0 },
  netSalary: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['DRAFT', 'APPROVED', 'PAID'], default: 'DRAFT', index: true },
  paidDate: { type: Date },
  paymentMode: { type: String, enum: ['BANK_TRANSFER', 'CASH', 'UPI', 'CHEQUE'], default: 'BANK_TRANSFER' },
  transactionRef: { type: String, default: '' },
  expenseId: { type: Schema.Types.ObjectId, ref: 'Expense', index: true },
  notes: { type: String, default: '' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});
SalaryRecordSchema.index({ month: 1, employeeName: 1 });
const SalaryRecord = mongoose.model('SalaryRecord', SalaryRecordSchema, 'salary_records');

// ─────────────────────────────────────────────
// AUTOMATIC DATABASE SCHEMA MIGRATION RUNNER
// ─────────────────────────────────────────────

async function runDatabaseMigrations() {
  try {
    const Dealer = mongoose.model('Dealer');
    const Margin = mongoose.model('Margin');
    
    const dealers = await Dealer.find({});
    console.log(`[Migration] Checking defaults and margin rules for ${dealers.length} dealers...`);
    
    for (const dealer of dealers) {
      try {
        // 1. Ensure dealer has default margin rule (10%)
        const hasDefaultMargin = await Margin.findOne({ dealerId: dealer._id, isDefault: true });
        if (!hasDefaultMargin) {
          await Margin.create({
            dealerId: dealer._id,
            marginPercent: 10.0,
            isDefault: true
          });
          console.log(`[Migration] Created default margin rule (10%) for dealer: ${dealer.companyName}`);
        }

        // 2. Ensure all schema default fields (including any future fields) are present and persisted
        let modified = false;
        const schema = Dealer.schema;
        
        for (const path in schema.paths) {
          if (['_id', '__v', 'createdAt', 'updatedAt'].includes(path)) continue;
          
          const schemaType = schema.paths[path];
          
          if (dealer._doc[path] === undefined) {
            let defaultValue = undefined;
            if (schemaType.defaultValue !== undefined) {
              defaultValue = typeof schemaType.defaultValue === 'function'
                ? schemaType.defaultValue()
                : schemaType.defaultValue;
            } else if (schemaType.instance === 'Array') {
              defaultValue = [];
            }
            
            if (defaultValue !== undefined) {
              dealer.set(path, defaultValue);
              modified = true;
            }
          }
        }
        
        if (modified) {
          await dealer.save({ validateBeforeSave: false });
          console.log(`[Migration] Updated missing schema fields for dealer: ${dealer.companyName}`);
        }
      } catch (dealerErr) {
        console.warn(`[Migration] Skipped dealer migration for ${dealer.companyName || dealer._id}: ${dealerErr.message}`);
      }
    }
    
    // StallSession Migrations
    const StallSession = mongoose.model('StallSession');
    const sessions = await StallSession.find({});
    for (const sess of sessions) {
      try {
        let modified = false;
        const schema = StallSession.schema;
        for (const path in schema.paths) {
          if (['_id', '__v', 'createdAt', 'updatedAt'].includes(path)) continue;
          const schemaType = schema.paths[path];
          if (sess._doc[path] === undefined) {
            let defaultValue = undefined;
            if (schemaType.defaultValue !== undefined) {
              defaultValue = typeof schemaType.defaultValue === 'function'
                ? schemaType.defaultValue()
                : schemaType.defaultValue;
            } else if (schemaType.instance === 'Array') {
              defaultValue = [];
            } else if (path === 'expenses') {
              defaultValue = { store: 0, travel: 0, food: 0, hotel: 0, offer: 0, billUrl: '' };
            }
            if (defaultValue !== undefined) {
              sess.set(path, defaultValue);
              modified = true;
            }
          }
        }
        if (modified) {
          await sess.save({ validateBeforeSave: false });
          console.log(`[Migration] Updated missing schema fields for StallSession: ${sess.name}`);
        }
      } catch (sessErr) {
        console.warn(`[Migration] Skipped StallSession migration for ${sess.name || sess._id}: ${sessErr.message}`);
      }
    }
    
    // Salesperson Seed Migration
    const User = mongoose.model('User');
    const SalespersonProfile = mongoose.model('SalespersonProfile');
    const existingSales = await User.findOne({ email: 'sales@mansarafoods.com' });
    if (!existingSales) {
      const bcrypt = require('bcryptjs');
      const hashedPassword = await bcrypt.hash('Sales@123', 10);
      const salesUser = await User.create({
        email: 'sales@mansarafoods.com',
        password: hashedPassword,
        name: 'Karthik Raja',
        phone: '+91 98765 12345',
        role: 'SALESPERSON',
        staffRole: 'VIEWER',
        isActive: true
      });
      await SalespersonProfile.create({
        userId: salesUser._id,
        employeeCode: 'SALES-001',
        designation: 'Senior Area Sales Executive',
        assignedZones: ['Chennai North', 'Chennai South', 'Central Hub'],
        monthlyTarget: 150000,
        monthlyVisitsTarget: 140,
        dailyVisitsTarget: 7,
        activeBeatRoute: 'Beat A - North Retail Hub',
        status: 'ACTIVE'
      });
      console.log('[Migration] Created default demo salesperson: sales@mansarafoods.com / Sales@123');
    }

    // Clean up test quotations / invoices requested by admin (e.g. MF/ON/25-26/00010-R3 and R4)
    try {
      const QuotationModel = mongoose.model('Quotation');
      const InvoiceModel = mongoose.model('Invoice');
      const InvoiceItemModel = mongoose.model('InvoiceItem');

      const testQuotePatterns = [
        'MF/ON/25-26/00010-R4',
        'MF/ON/25-26/00010-R3',
        'MF/ON/25-26/00010'
      ];
      const testInvPatterns = [
        'INV-MF/ON/25-26/00010-R4',
        'INV-MF/ON/25-26/00010-R3',
        'INV-MF/ON/25-26/00010'
      ];

      const foundQuotes = await QuotationModel.find({
        $or: [
          { quotationNo: { $in: testQuotePatterns } },
          { quotationRefNumber: { $in: testQuotePatterns } },
          { invoiceNo: { $in: testInvPatterns } }
        ]
      });

      for (const q of foundQuotes) {
        if (q.invoiceId) {
          await InvoiceItemModel.deleteMany({ invoiceId: q.invoiceId }).catch(() => null);
          await InvoiceModel.findByIdAndDelete(q.invoiceId).catch(() => null);
        }
        if (q.invoiceNo) {
          const inv = await InvoiceModel.findOne({ invoiceNo: q.invoiceNo });
          if (inv) {
            await InvoiceItemModel.deleteMany({ invoiceId: inv._id }).catch(() => null);
            await InvoiceModel.findByIdAndDelete(inv._id).catch(() => null);
          }
        }
        await QuotationModel.findByIdAndDelete(q._id).catch(() => null);
        console.log(`[Migration] Cleaned up test quotation from database: ${q.quotationNo || q.invoiceNo}`);
      }

      for (const invNo of testInvPatterns) {
        const danglingInvoices = await InvoiceModel.find({ invoiceNo: new RegExp(invNo, 'i') });
        for (const inv of danglingInvoices) {
          await InvoiceItemModel.deleteMany({ invoiceId: inv._id }).catch(() => null);
          await InvoiceModel.findByIdAndDelete(inv._id).catch(() => null);
          console.log(`[Migration] Cleaned up dangling invoice from database: ${inv.invoiceNo}`);
        }
      }

      // Sanitize any legacy ON prefixes in InvoiceSequence and Setting models
      await InvoiceSequence.updateMany(
        { prefix: /ON/i },
        { $set: { prefix: 'MF/INV/25-26' } }
      ).catch(() => null);

      await Setting.updateMany(
        { key: 'invoice_settings', invoicePrefix: /ON/i },
        { $set: { invoicePrefix: 'MF/INV/25-26' } }
      ).catch(() => null);

      // Clean up legacy quotations with /ON/ in quotationNo or quotationRefNumber -> normalize strictly to /QN/
      const onQuotes = await QuotationModel.find({
        $or: [
          { quotationNo: /\/ON\//i },
          { quotationRefNumber: /\/ON\//i }
        ]
      });
      for (const q of onQuotes) {
        let changed = false;
        if (q.quotationNo && /\/ON\//i.test(q.quotationNo)) {
          q.quotationNo = q.quotationNo.replace(/\/ON\//gi, '/QN/');
          changed = true;
        }
        if (q.quotationRefNumber && /\/ON\//i.test(q.quotationRefNumber)) {
          q.quotationRefNumber = q.quotationRefNumber.replace(/\/ON\//gi, '/QN/');
          changed = true;
        }
        if (changed) {
          await q.save().catch(() => null);
          console.log(`[Migration] Sanitized quotation ${q._id} from /ON/ to /QN/: ${q.quotationNo}`);
        }
      }

      // Clean up any invoices that accidentally received /ON/ -> normalize strictly to /INV/
      const onInvoices = await InvoiceModel.find({ invoiceNo: /\/ON\//i });
      for (const inv of onInvoices) {
        inv.invoiceNo = inv.invoiceNo.replace(/\/ON\//gi, '/INV/');
        await inv.save().catch(() => null);
        console.log(`[Migration] Sanitized invoice ${inv._id} from /ON/ to /INV/: ${inv.invoiceNo}`);
      }

      // Standardize invoices to 3-tier prefix nomenclature:
      // - Retailer: MF/INV/RT/25-26/00001
      // - Dealer:   MF/INV/DL/25-26/00001
      // - Customer: MF/INV/DC/25-26/00001
      const allExistingInvoices = await InvoiceModel.find({});
      for (const inv of allExistingInvoices) {
        let updated = false;
        // Skip special XXX-prefixed historic invoices (e.g. MF/INV/RT/25-26/XXX1)
        if (/\/XXX\d+$/.test(inv.invoiceNo)) continue;
        if (inv.invoiceNo.startsWith('MF/RET/') || inv.invoiceNo.startsWith('MF/0') || inv.invoiceNo.startsWith('MF/INV/RT/')) {
          const m = inv.invoiceNo.match(/(\d+)$/);
          if (m) {
            const numStr = String(parseInt(m[1], 10)).padStart(5, '0');
            const targetNo = `MF/INV/RT/25-26/${numStr}`;
            if (inv.invoiceNo !== targetNo) {
              inv.invoiceNo = targetNo;
              updated = true;
            }
          }
        } else if (inv.invoiceNo.startsWith('MF/INV/25-26/') || inv.invoiceNo.startsWith('MF/INV/DL/') || inv.invoiceNo.startsWith('MF/INV/0')) {
          const clean = inv.invoiceNo.replace(/\/(2[4-9]-\d{2}|20\d{2}-20\d{2}|20\d{2})$/i, '').trim();
          const m = clean.match(/(\d+)$/);
          if (m) {
            const numStr = String(parseInt(m[1], 10)).padStart(5, '0');
            const targetNo = `MF/INV/DL/25-26/${numStr}`;
            if (inv.invoiceNo !== targetNo) {
              inv.invoiceNo = targetNo;
              updated = true;
            }
          }
        }
        if (updated) {
          await inv.save().catch(() => null);
          console.log(`[Migration] Standardized invoice format to: ${inv.invoiceNo}`);
        }
      }

      // Synchronize and verify official invoice sequence pointer (consecutive 15, 16, 17...)
      const allInvs = await InvoiceModel.find({}).select('invoiceNo sequenceNumber').lean();
      let maxInvNum = 14; // Baseline is 14, next invoice starts at 15
      for (const inv of allInvs) {
        if (inv.sequenceNumber && inv.sequenceNumber > maxInvNum && inv.sequenceNumber < 100000) {
          maxInvNum = inv.sequenceNumber;
        }
        const cleanInvNo = (inv.invoiceNo || '').replace(/-R\d+$/i, '').replace(/\/(2[4-9]-\d{2}|20\d{2}-20\d{2}|20\d{2})$/i, '').trim();
        const m = cleanInvNo.match(/(\d+)$/);
        if (m) {
          const num = parseInt(m[1], 10);
          if (!isNaN(num) && num > maxInvNum && num < 100000) maxInvNum = num;
        }
      }
      const nextInvAvailable = Math.max(maxInvNum + 1, 15);

      // Synchronize quotation sequence pointer
      const allQuotes = await QuotationModel.find({}).select('quotationNo').lean();
      let maxQuoteNum = 14;
      for (const q of allQuotes) {
        const m = (q.quotationNo || '').replace(/-R\d+$/i, '').match(/(\d+)$/);
        if (m) {
          const num = parseInt(m[1], 10);
          if (!isNaN(num) && num > maxQuoteNum && num < 100000) maxQuoteNum = num;
        }
      }
      const nextQuoteAvailable = Math.max(maxQuoteNum + 1, 15);

      const existingSeq = await InvoiceSequence.findById('singleton');
      const existingSetting = await Setting.findOne({ key: 'invoice_settings' });

      if (!existingSeq || !existingSetting || existingSetting.nextQuotationNumber === undefined) {
        await InvoiceSequence.findOneAndUpdate(
          { _id: 'singleton' },
          { 
            $set: { 
              lastInvoiceNumber: nextInvAvailable - 1, 
              lastQuotationNumber: nextQuoteAvailable - 1,
              prefix: 'MF/INV/25-26' 
            } 
          },
          { upsert: true }
        );
        await Setting.updateMany(
          { key: 'invoice_settings' },
          { 
            $set: { 
              nextSequenceNumber: nextInvAvailable,
              nextQuotationNumber: nextQuoteAvailable 
            } 
          }
        );
        console.log(`[Migration] Sequence initialized: Next official invoice is #${nextInvAvailable}, next quotation is #${nextQuoteAvailable}.`);
      } else {
        console.log(`[Migration] Existing sequence preserved: Next invoice #${existingSetting.nextSequenceNumber || nextInvAvailable}, next quotation #${existingSetting.nextQuotationNumber || nextQuoteAvailable}.`);
      }
    } catch (cleanupErr) {
      console.warn('[Migration] Non-fatal quotation cleanup notice:', cleanupErr.message);
    }

    // Ensure all products have both category and categoryId synchronized with valid Category
    try {
      const ProductModel = mongoose.model('Product');
      const CategoryModel = mongoose.model('Category');
      const defaultCategory = await CategoryModel.findOne();
      const defaultCatId = defaultCategory ? defaultCategory._id : null;

      const allProducts = await ProductModel.find({});
      for (const prod of allProducts) {
        let catId = prod.categoryId || prod.category;
        if (!catId && defaultCatId) {
          catId = defaultCatId;
        }
        if (catId) {
          const catIdStr = catId.toString();
          const prodCatIdStr = prod.categoryId ? prod.categoryId.toString() : '';
          const prodCatStr = prod.category ? prod.category.toString() : '';
          if (prodCatIdStr !== catIdStr || prodCatStr !== catIdStr) {
            await ProductModel.updateOne(
              { _id: prod._id },
              { $set: { categoryId: catId, category: catId } }
            );
          }
        }
      }
    } catch (catErr) {
      console.warn('[Migration] Product category sync warning:', catErr.message);
    }

    console.log('[Migration] Database migrations completed successfully.');
  } catch (err) {
    console.error('[Migration] Database migration error:', err);
  }
}

// Remove duplicate Store documents that have zero associated data (runs safely on startup)
async function cleanupEmptyDuplicateStoresOnStartup() {
  try {
    const StoreModel = mongoose.model('Store');
    const InvoiceModel = mongoose.model('Invoice');
    const StoreStockModel = mongoose.model('StoreStock');
    const VisitModel = mongoose.model('Visit');
    const FieldOrderModel = mongoose.model('FieldSalesOrder');
    const QuotationModel = mongoose.model('Quotation');
    const BeatModel = mongoose.model('Beat');

    const [stores, invAgg, ssAgg, visAgg, ordAgg, quoAgg] = await Promise.all([
      StoreModel.find({ isActive: { $ne: false } }).select('name phone address city latitude longitude createdAt').lean(),
      InvoiceModel.aggregate([{ $match: { storeId: { $ne: null } } }, { $group: { _id: '$storeId', c: { $sum: 1 } } }]),
      StoreStockModel.aggregate([{ $group: { _id: '$storeId', c: { $sum: 1 } } }]),
      VisitModel.aggregate([{ $match: { storeId: { $ne: null } } }, { $group: { _id: '$storeId', c: { $sum: 1 } } }]),
      FieldOrderModel.aggregate([{ $match: { storeId: { $ne: null } } }, { $group: { _id: '$storeId', c: { $sum: 1 } } }]),
      QuotationModel.aggregate([{ $match: { customerId: { $ne: null } } }, { $group: { _id: '$customerId', c: { $sum: 1 } } }])
    ]);

    const toCountMap = (arr) => new Map(arr.map(x => [String(x._id), x.c]));
    const invMap = toCountMap(invAgg);
    const ssMap = toCountMap(ssAgg);
    const visMap = toCountMap(visAgg);
    const ordMap = toCountMap(ordAgg);
    const quoMap = toCountMap(quoAgg);

    const norm = (s) => String(s || '')
      .toLowerCase()
      .replace(/\b(super\s*market|supermarket|mart|store|shop|bazaar|mini|chennai)\b/g, '')
      .replace(/[^a-z0-9]/g, '');

    const groups = new Map();
    for (const s of stores) {
      const k = norm(s.name) || String(s.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!k) continue;
      if (!groups.has(k)) groups.set(k, []);
      const id = String(s._id);
      const dataCount =
        (invMap.get(id) || 0) +
        (ssMap.get(id) || 0) +
        (visMap.get(id) || 0) +
        (ordMap.get(id) || 0) +
        (quoMap.get(id) || 0);
      const score =
        (invMap.get(id) || 0) * 10000 +
        (ssMap.get(id) || 0) * 100 +
        (ordMap.get(id) || 0) * 20 +
        (visMap.get(id) || 0) * 10 +
        (quoMap.get(id) || 0) * 10 +
        (s.phone ? 2 : 0) +
        (s.address ? 1 : 0);
      groups.get(k).push({ id, dataCount, score });
    }

    const idsToDelete = [];
    for (const list of groups.values()) {
      if (list.length <= 1) continue;
      list.sort((a, b) => b.score - a.score);
      const primaryId = list[0].id;
      for (const item of list) {
        if (item.id !== primaryId && item.dataCount === 0) {
          idsToDelete.push(item.id);
        }
      }
    }

    if (idsToDelete.length > 0) {
      await Promise.all([
        BeatModel.updateMany({ stores: { $in: idsToDelete } }, { $pull: { stores: { $in: idsToDelete } } }),
        BeatModel.updateMany({ storeIds: { $in: idsToDelete } }, { $pull: { storeIds: { $in: idsToDelete } } }),
        StoreModel.deleteMany({ _id: { $in: idsToDelete } })
      ]);
      console.log(`[Migration] Removed ${idsToDelete.length} empty duplicate store(s) with no data.`);
    }
  } catch (err) {
    console.warn('[Migration] Empty duplicate stores cleanup warning:', err.message);
  }
}

// Trigger migrations after mongoose is connected
if (mongoose.connection.readyState === 1) {
  runDatabaseMigrations();
  cleanupEmptyDuplicateStoresOnStartup();
} else {
  mongoose.connection.once('connected', runDatabaseMigrations);
  mongoose.connection.once('connected', cleanupEmptyDuplicateStoresOnStartup);
}

// ─────────────────────────────────────────────
// PRISMA COMPATIBILITY WRAPPER LAYER
// ─────────────────────────────────────────────

function translateWhere(where) {
  if (!where) return {};
  const query = {};
  for (let key in where) {
    let val = where[key];
    if (key === 'dealerId_productId') {
      query['dealerId'] = val.dealerId;
      query['productId'] = val.productId;
    } else if (key === 'id') {
      query['_id'] = val;
    } else if (key === 'OR') {
      query['$or'] = val.map(translateWhere);
    } else if (key === 'AND') {
      query['$and'] = val.map(translateWhere);
    } else if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      const subQuery = {};
      for (let op in val) {
        let opVal = val[op];
        if (op === 'contains') {
          subQuery['$regex'] = opVal;
          if (val.mode === 'insensitive') {
            subQuery['$options'] = 'i';
          }
        } else if (op === 'startsWith') {
          subQuery['$regex'] = `^${opVal}`;
          if (val.mode === 'insensitive') {
            subQuery['$options'] = 'i';
          }
        } else if (op === 'endsWith') {
          subQuery['$regex'] = `${opVal}$`;
          if (val.mode === 'insensitive') {
            subQuery['$options'] = 'i';
          }
        } else if (op === 'equals') {
          if (val.mode === 'insensitive') {
            const escaped = String(opVal).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            subQuery['$regex'] = `^${escaped}$`;
            subQuery['$options'] = 'i';
          } else {
            subQuery['$eq'] = opVal;
          }
        } else if (op === 'mode') {
          // handled in contains / startsWith / endsWith / equals
        } else if (op === 'gt') {
          subQuery['$gt'] = opVal;
        } else if (op === 'gte') {
          subQuery['$gte'] = opVal;
        } else if (op === 'lt') {
          subQuery['$lt'] = opVal;
        } else if (op === 'lte') {
          subQuery['$lte'] = opVal;
        } else if (op === 'in') {
          subQuery['$in'] = opVal;
        } else if (op === 'not') {
          subQuery['$ne'] = opVal;
        } else if (op === 'notIn') {
          subQuery['$nin'] = opVal;
        } else {
          subQuery[`$${op}`] = opVal;
        }
      }
      query[key] = subQuery;
    } else {
      query[key] = val;
    }
  }
  return query;
}

// Relation filter resolver for cross-collection queries in Prisma where clauses
async function resolveRelationFilters(where, modelName) {
  if (!where) return {};
  const query = {};
  for (let key in where) {
    let val = where[key];
    if (key === 'dealerId_productId') {
      query['dealerId'] = val.dealerId;
      query['productId'] = val.productId;
    } else if (key === 'OR') {
      const resolvedList = [];
      for (const item of val) {
        resolvedList.push(await resolveRelationFilters(item, modelName));
      }
      query['$or'] = resolvedList;
    } else if (key === 'AND') {
      const resolvedList = [];
      for (const item of val) {
        resolvedList.push(await resolveRelationFilters(item, modelName));
      }
      query['$and'] = resolvedList;
    } else if (key === 'invoice' && modelName === 'InvoiceItem') {
      const invoices = await mongoose.models.Invoice.find(await resolveRelationFilters(val, 'Invoice'), { _id: 1 });
      query['invoiceId'] = { $in: invoices.map(i => i._id) };
    } else if (key === 'user' && modelName === 'Dealer') {
      const users = await mongoose.models.User.find(await resolveRelationFilters(val, 'User'), { _id: 1 });
      query['userId'] = { $in: users.map(u => u._id) };
    } else if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      const subQuery = {};
      for (let op in val) {
        let opVal = val[op];
        if (op === 'contains') {
          subQuery['$regex'] = opVal;
          if (val.mode === 'insensitive') {
            subQuery['$options'] = 'i';
          }
        } else if (op === 'equals') {
          if (val.mode === 'insensitive') {
            const escaped = String(opVal).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            subQuery['$regex'] = `^${escaped}$`;
            subQuery['$options'] = 'i';
          } else {
            subQuery['$eq'] = opVal;
          }
        } else if (op === 'mode') {
          // Handled in contains / equals
        } else if (op === 'gt') {
          subQuery['$gt'] = opVal;
        } else if (op === 'gte') {
          subQuery['$gte'] = opVal;
        } else if (op === 'lt') {
          subQuery['$lt'] = opVal;
        } else if (op === 'lte') {
          subQuery['$lte'] = opVal;
        } else if (op === 'in') {
          subQuery['$in'] = opVal;
        } else if (op === 'not') {
          subQuery['$ne'] = opVal;
        } else if (op === 'notIn') {
          subQuery['$nin'] = opVal;
        } else {
          subQuery[`$${op}`] = opVal;
        }
      }
      query[key] = subQuery;
    } else {
      if (key === 'id') {
        query['_id'] = val;
      } else if (key === 'categoryId' && modelName === 'Product') {
        if (val && val !== 'all' && val !== 'undefined' && val !== 'null' && String(val).trim() !== '') {
          if (mongoose.Types.ObjectId.isValid(val)) {
            query['category'] = new mongoose.Types.ObjectId(val);
          } else {
            query['category'] = val;
          }
        }
      } else {
        query[key] = val;
      }
    }
  }
  return query;
}

function translateInclude(include) {
  const populate = [];
  for (let key in include) {
    if (include[key]) {
      if (key === 'companyStock') continue;
      if (key === 'category') {
        populate.push({ path: 'category' });
        populate.push({ path: 'categoryId' });
        continue;
      }
      const opt = { path: key };
      if (typeof include[key] === 'object') {
        if (include[key].select) {
          opt.select = Object.keys(include[key].select).map(k => k === 'id' ? '_id' : k).join(' ');
        }
        if (include[key].include) {
          opt.populate = translateInclude(include[key].include);
        }
      }
      populate.push(opt);
    }
  }
  return populate;
}

function translateOrderBy(orderBy) {
  if (!orderBy) return null;
  const sort = {};
  if (Array.isArray(orderBy)) {
    orderBy.forEach(item => {
      for (let k in item) {
        sort[k] = item[k] === 'desc' ? -1 : 1;
      }
    });
  } else {
    for (let k in orderBy) {
      sort[k] = orderBy[k] === 'desc' ? -1 : 1;
    }
  }
  return sort;
}

function translateSelect(select) {
  return Object.keys(select).map(k => k === 'id' ? '_id' : k).join(' ');
}

function translateCreateData(data) {
  if (!data) return {};
  const cleaned = {};
  for (let key in data) {
    let val = data[key];
    if (key === 'id') {
      cleaned['_id'] = val;
    } else if (key === 'gstNumber' && (val === '' || val === null)) {
      // omit empty/null gstNumber to prevent unique index duplicate errors
    } else {
      cleaned[key] = val;
    }
  }
  if (cleaned.pacQuantity !== undefined) {
    cleaned.cartonSize = cleaned.pacQuantity ? parseInt(cleaned.pacQuantity) : 24;
  }
  if (cleaned.categoryId && !cleaned.category) {
    cleaned.category = cleaned.categoryId;
  } else if (cleaned.category && !cleaned.categoryId) {
    cleaned.categoryId = cleaned.category;
  }
  return cleaned;
}

function translateUpdateData(data) {
  if (!data) return {};
  const cleaned = {};
  for (let key in data) {
    let val = data[key];
    if (key === 'gstNumber' && (val === '' || val === null)) {
      cleaned['$unset'] = cleaned['$unset'] || {};
      cleaned['$unset']['gstNumber'] = "";
    } else if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      if (val.increment !== undefined) {
        cleaned['$inc'] = cleaned['$inc'] || {};
        cleaned['$inc'][key] = val.increment;
      } else if (val.decrement !== undefined) {
        cleaned['$inc'] = cleaned['$inc'] || {};
        cleaned['$inc'][key] = -val.decrement;
      } else {
        cleaned[key] = val;
      }
    } else {
      cleaned[key] = val;
    }
  }
  if (cleaned.pacQuantity !== undefined) {
    cleaned.cartonSize = cleaned.pacQuantity ? parseInt(cleaned.pacQuantity) : 24;
  }
  if (cleaned.categoryId && !cleaned.category) {
    cleaned.category = cleaned.categoryId;
  } else if (cleaned.category && !cleaned.categoryId) {
    cleaned.categoryId = cleaned.category;
  }
  return cleaned;
}

function formatResult(doc) {
  if (!doc) return null;
  if (Array.isArray(doc)) {
    return doc.map(formatResult);
  }
  let obj = doc;
  if (typeof doc.toObject === 'function') {
    obj = doc.toObject({ virtuals: true, getters: true });
  }
  return cleanDoc(obj);
}

function cleanDoc(obj) {
  if (!obj) return obj;
  if (obj instanceof mongoose.Types.ObjectId || (obj.constructor && obj.constructor.name === 'ObjectId')) {
    return obj.toString();
  }
  if (typeof obj !== 'object') return obj;
  if (obj instanceof Date) return obj;
  if (Array.isArray(obj)) return obj.map(cleanDoc);

  const cleaned = {};
  for (let key in obj) {
    let val = obj[key];
    if (key === '_id') {
      cleaned['id'] = val.toString();
      cleaned['_id'] = val.toString();
    } else if (key === '__v') {
      // skip
    } else {
      cleaned[key] = cleanDoc(val);
    }
  }
  if (obj._id) {
    if (!cleaned.id) cleaned.id = obj._id.toString();
    if (!cleaned._id) cleaned._id = obj._id.toString();
  }
  if (cleaned.category && typeof cleaned.category === 'object' && (cleaned.category.id || cleaned.category._id)) {
    if (!cleaned.categoryId) cleaned.categoryId = (cleaned.category.id || cleaned.category._id).toString();
    cleaned.categoryName = cleaned.category.name || '';
  } else if (cleaned.categoryId && typeof cleaned.categoryId === 'object' && (cleaned.categoryId.id || cleaned.categoryId._id)) {
    cleaned.category = cleaned.categoryId;
    cleaned.categoryName = cleaned.category.name || '';
    cleaned.categoryId = (cleaned.category.id || cleaned.category._id).toString();
  } else if (cleaned.categoryId && !cleaned.category) {
    cleaned.category = cleaned.categoryId;
  } else if (cleaned.category && !cleaned.categoryId) {
    cleaned.categoryId = cleaned.category.toString();
  }
  if (!cleaned.categoryName && typeof cleaned.category === 'string' && !mongoose.Types.ObjectId.isValid(cleaned.category)) {
    cleaned.categoryName = cleaned.category;
  }
  return cleaned;
}

class PrismaCollectionWrapper {
  constructor(modelName) {
    this.modelName = modelName;
  }

  get model() {
    return mongoose.model(this.modelName);
  }

  async findUnique(args = {}) {
    const query = await resolveRelationFilters(args?.where, this.modelName);
    let q = this.model.findOne(query).lean();
    if (args?.include) {
      q = q.populate(translateInclude(args.include));
    }
    const doc = await q.exec();
    return formatResult(doc);
  }

  async findFirst(args = {}) {
    const query = await resolveRelationFilters(args?.where, this.modelName);
    let q = this.model.findOne(query).lean();
    if (args?.orderBy) {
      q = q.sort(translateOrderBy(args.orderBy));
    }
    if (args?.include) {
      q = q.populate(translateInclude(args.include));
    }
    const doc = await q.exec();
    return formatResult(doc);
  }

  async findMany(args = {}) {
    const take = args.take ? Math.min(args.take, 5000) : 100;
    const skip = args.skip || 0;

    const query = await resolveRelationFilters(args.where, this.modelName);
    const total = await this.model.countDocuments(query);
    let q = this.model.find(query).lean();

    if (args.orderBy) {
      q = q.sort(translateOrderBy(args.orderBy));
    }
    if (skip) {
      q = q.skip(skip);
    }
    q = q.limit(take);

    if (args.select) {
      q = q.select(translateSelect(args.select));
    }
    if (args.include) {
      q = q.populate(translateInclude(args.include));
    }
    const docs = await q.exec();
    const formattedDocs = formatResult(docs);
    const resArray = Array.isArray(formattedDocs) ? formattedDocs : [formattedDocs];
    resArray.data = resArray;
    resArray.total = total;
    return resArray;
  }

  async create(args) {
    // Extract nested create operations
    const nestedCreates = [];
    const cleanData = {};
    for (const key in args.data) {
      const val = args.data[key];
      if (val && typeof val === 'object' && val.create) {
        const virtual = this.model.schema.virtuals[key];
        if (virtual && virtual.options && virtual.options.ref && virtual.options.foreignField) {
          nestedCreates.push({
            key,
            ref: virtual.options.ref,
            foreignField: virtual.options.foreignField,
            localField: virtual.options.localField || '_id',
            createVal: val.create
          });
        } else {
          cleanData[key] = val;
        }
      } else {
        cleanData[key] = val;
      }
    }

    const data = translateCreateData(cleanData);
    const doc = await this.model.create(data);

    // Execute nested creations
    for (const nc of nestedCreates) {
      const relatedModel = mongoose.model(nc.ref);
      const foreignKey = nc.foreignField;
      const parentId = nc.localField === '_id' ? doc._id : doc[nc.localField];

      const createItems = Array.isArray(nc.createVal) ? nc.createVal : [nc.createVal];
      for (const itemData of createItems) {
        const itemToCreate = {
          ...itemData,
          [foreignKey]: parentId
        };
        const cleanItemData = translateCreateData(itemToCreate);
        await relatedModel.create(cleanItemData);
      }
    }

    let result = doc;
    if (args.include) {
      result = await this.model.findById(doc._id).populate(translateInclude(args.include));
    }
    return formatResult(result);
  }

  async update(args) {
    const query = await resolveRelationFilters(args.where, this.modelName);
    const data = translateUpdateData(args.data);

    // Extract operator updates ($inc, $unset) vs standard updates ($set)
    const updateQuery = {};
    if (data['$inc']) {
      updateQuery['$inc'] = data['$inc'];
      delete data['$inc'];
    }
    if (data['$unset']) {
      updateQuery['$unset'] = data['$unset'];
      delete data['$unset'];
    }
    if (Object.keys(data).length > 0) {
      updateQuery['$set'] = data;
    }

    const doc = await this.model.findOneAndUpdate(query, updateQuery, { new: true });
    let result = doc;
    if (args.include && doc) {
      result = await this.model.findById(doc._id).populate(translateInclude(args.include));
    }
    return formatResult(result);
  }

  async delete(args = {}) {
    const query = await resolveRelationFilters(args?.where, this.modelName);
    const doc = await this.model.findOneAndDelete(query);
    return formatResult(doc);
  }

  async deleteMany(args = {}) {
    const query = await resolveRelationFilters(args?.where, this.modelName);
    const res = await this.model.deleteMany(query);
    return { count: res.deletedCount };
  }

  async updateMany(args = {}) {
    const query = await resolveRelationFilters(args?.where, this.modelName);
    const data = translateUpdateData(args?.data || {});

    const updateQuery = {};
    if (data['$inc']) {
      updateQuery['$inc'] = data['$inc'];
      delete data['$inc'];
    }
    if (data['$unset']) {
      updateQuery['$unset'] = data['$unset'];
      delete data['$unset'];
    }
    if (Object.keys(data).length > 0) {
      updateQuery['$set'] = data;
    }

    const res = await this.model.updateMany(query, updateQuery);
    return { count: res.modifiedCount };
  }

  async upsert(args = {}) {
    const query = await resolveRelationFilters(args?.where, this.modelName);
    const existing = await this.model.findOne(query);
    if (existing) {
      const data = translateUpdateData(args?.update || {});
      const updateQuery = {};
      if (data['$inc']) {
        updateQuery['$inc'] = data['$inc'];
        delete data['$inc'];
      }
      if (data['$unset']) {
        updateQuery['$unset'] = data['$unset'];
        delete data['$unset'];
      }
      if (Object.keys(data).length > 0) {
        updateQuery['$set'] = data;
      }
      const doc = await this.model.findOneAndUpdate(query, updateQuery, { new: true });
      return formatResult(doc);
    } else {
      const data = translateCreateData({ ...(args?.where || {}), ...(args?.create || {}) });
      const doc = await this.model.create(data);
      return formatResult(doc);
    }
  }

  async count(args = {}) {
    const query = await resolveRelationFilters(args?.where, this.modelName);
    return await this.model.countDocuments(query);
  }

  async aggregate(args = {}) {
    const query = await resolveRelationFilters(args?.where, this.modelName);
    const pipeline = [];
    if (Object.keys(query).length > 0) {
      pipeline.push({ $match: query });
    }

    const groupStage = { _id: null };
    const result = { _sum: {}, _count: {} };

    if (args?._sum) {
      for (let k in args._sum) {
        if (args._sum[k]) {
          groupStage[`_sum_${k}`] = { $sum: `$${k}` };
          result._sum[k] = 0;
        }
      }
    }

    if (args?._count) {
      if (typeof args._count === 'object') {
        for (let k in args._count) {
          if (args._count[k]) {
            groupStage[`_count_${k}`] = { $sum: 1 };
            result._count[k] = 0;
          }
        }
      } else if (args._count === true) {
        groupStage[`_count__all`] = { $sum: 1 };
        result._count['_all'] = 0;
      }
    }

    if (Object.keys(groupStage).length > 1) {
      pipeline.push({ $group: groupStage });
      const aggResult = await this.model.aggregate(pipeline);
      if (aggResult && aggResult.length > 0) {
        const row = aggResult[0];
        if (args?._sum) {
          for (let k in args._sum) {
            if (args._sum[k]) {
              result._sum[k] = row[`_sum_${k}`] || 0;
            }
          }
        }
        if (args?._count) {
          if (typeof args._count === 'object') {
            for (let k in args._count) {
              if (args._count[k]) {
                result._count[k] = row[`_count_${k}`] || 0;
              }
            }
          } else if (args._count === true) {
            result._count['_all'] = row[`_count__all`] || 0;
          }
        }
      }
    }

    return result;
  }

  async groupBy(args = {}) {
    const { data: docs } = await this.findMany({ where: args?.where, take: 1000 });
    const groups = {};
    docs.forEach(doc => {
      const groupKey = args.by.map(k => doc[k]).join('|');
      if (!groups[groupKey]) {
        groups[groupKey] = { docs: [], keys: {} };
        args.by.forEach(k => {
          groups[groupKey].keys[k] = doc[k];
        });
      }
      groups[groupKey].docs.push(doc);
    });

    let result = Object.values(groups).map(g => {
      const res = { ...g.keys };
      if (args._sum) {
        res._sum = {};
        for (let k in args._sum) {
          res._sum[k] = g.docs.reduce((acc, d) => acc + (parseFloat(d[k]) || 0), 0);
        }
      }
      return res;
    });

    if (args.orderBy) {
      const sort = translateOrderBy(args.orderBy);
      result.sort((a, b) => {
        for (let k in sort) {
          let valA, valB;
          if (k.startsWith('_sum.')) {
            const sumKey = k.split('.')[1];
            valA = a._sum?.[sumKey] || 0;
            valB = b._sum?.[sumKey] || 0;
          } else {
            valA = a[k];
            valB = b[k];
          }
          if (valA < valB) return sort[k] * -1;
          if (valA > valB) return sort[k] * 1;
        }
        return 0;
      });
    }

    if (args.take) {
      result = result.slice(0, args.take);
    }
    return result;
  }
}

// ─────────────────────────────────────────────
// EXPORT PRISMA DROP-IN CLIENT
// ─────────────────────────────────────────────

const prisma = {
  user: new PrismaCollectionWrapper('User'),
  dealer: new PrismaCollectionWrapper('Dealer'),
  category: new PrismaCollectionWrapper('Category'),
  product: new PrismaCollectionWrapper('Product'),
  companyInventory: new PrismaCollectionWrapper('CompanyInventory'),
  dealerInventory: new PrismaCollectionWrapper('DealerInventory'),
  stockMovement: new PrismaCollectionWrapper('StockMovement'),
  stockTransfer: new PrismaCollectionWrapper('StockTransfer'),
  stockTransferItem: new PrismaCollectionWrapper('StockTransferItem'),
  store: new PrismaCollectionWrapper('Store'),
  margin: new PrismaCollectionWrapper('Margin'),
  invoice: new PrismaCollectionWrapper('Invoice'),
  invoiceItem: new PrismaCollectionWrapper('InvoiceItem'),
  notification: new PrismaCollectionWrapper('Notification'),
  auditLog: new PrismaCollectionWrapper('AuditLog'),
  invoiceSequence: new PrismaCollectionWrapper('InvoiceSequence'),
  lead: new PrismaCollectionWrapper('Lead'),
  visit: new PrismaCollectionWrapper('Visit'),
  sample: new PrismaCollectionWrapper('Sample'),
  return: new PrismaCollectionWrapper('Return'),
  stockRequest: new PrismaCollectionWrapper('StockRequest'),
  complaintTicket: new PrismaCollectionWrapper('ComplaintTicket'),
  combo: new PrismaCollectionWrapper('Combo'),
  banner: new PrismaCollectionWrapper('Banner'),
  blogPost: new PrismaCollectionWrapper('BlogPost'),
  career: new PrismaCollectionWrapper('Career'),
  pressRelease: new PrismaCollectionWrapper('PressRelease'),
  review: new PrismaCollectionWrapper('Review'),
  setting: new PrismaCollectionWrapper('Setting'),
  order: new PrismaCollectionWrapper('Order'),
  stallSession: new PrismaCollectionWrapper('StallSession'),
  stallSale: new PrismaCollectionWrapper('StallSale'),
  expense: new PrismaCollectionWrapper('Expense'),
  offerItem: new PrismaCollectionWrapper('OfferItem'),
  offerDistribution: new PrismaCollectionWrapper('OfferDistribution'),
  savedReport: new PrismaCollectionWrapper('SavedReport'),
  vendor: new PrismaCollectionWrapper('Vendor'),
  purchaseRequest: new PrismaCollectionWrapper('PurchaseRequest'),
  purchaseOrder: new PrismaCollectionWrapper('PurchaseOrder'),
  goodsReceiptNote: new PrismaCollectionWrapper('GoodsReceiptNote'),
  priceSimulation: new PrismaCollectionWrapper('PriceSimulation'),
  salespersonProfile: new PrismaCollectionWrapper('SalespersonProfile'),
  competitorIntel: new PrismaCollectionWrapper('CompetitorIntel'),
  quotation: new PrismaCollectionWrapper('Quotation'),
  orderAmendment: new PrismaCollectionWrapper('OrderAmendment'),
  followUp: new PrismaCollectionWrapper('FollowUp'),
  paymentCommitment: new PrismaCollectionWrapper('PaymentCommitment'),
  fieldSalesOrder: new PrismaCollectionWrapper('FieldSalesOrder'),
  stockAudit: new PrismaCollectionWrapper('StockAudit'),
  stockAdjustment: new PrismaCollectionWrapper('StockAdjustment'),
  rawMaterialCategory: new PrismaCollectionWrapper('RawMaterialCategory'),
  rawMaterialItem: new PrismaCollectionWrapper('RawMaterialItem'),
  marketingEvent: new PrismaCollectionWrapper('MarketingEvent'),
  bulkUploadHistory: new PrismaCollectionWrapper('BulkUploadHistory'),
  storeStock: new PrismaCollectionWrapper('StoreStock'),
  beat: new PrismaCollectionWrapper('Beat'),
  beatAssignment: new PrismaCollectionWrapper('BeatAssignment'),
  beatSession: new PrismaCollectionWrapper('BeatSession'),
  formulation: new PrismaCollectionWrapper('Formulation'),
  ecomAnalyticsComment: new PrismaCollectionWrapper('EcomAnalyticsComment'),
  salaryRecord: new PrismaCollectionWrapper('SalaryRecord'),

  $transaction: async (fn) => {
    // Run transactions sequentially on standalone local MongoDB instances
    const tx = prisma;
    return await fn(tx);
  },

  $ensureConnected: connectDb,

  $disconnect: async () => {
    await mongoose.disconnect();
  }
};

class PrismaClient {
  constructor() {
    return prisma;
  }
}

prisma.PrismaClient = PrismaClient;

module.exports = prisma;
