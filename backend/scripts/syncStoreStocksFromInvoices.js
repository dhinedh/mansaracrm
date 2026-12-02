// backend/scripts/syncStoreStocksFromInvoices.js
// Aggregates all non-cancelled Invoice + InvoiceItem records per (storeId, productId)
// and upserts missing StoreStock + store.stockConfig entries for all shops.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
require('../src/config/database');

async function run() {
  const Store = mongoose.model('Store');
  const Product = mongoose.model('Product');
  const Invoice = mongoose.model('Invoice');
  const InvoiceItem = mongoose.model('InvoiceItem');
  const StoreStock = mongoose.model('StoreStock');

  const [stores, products, invoices] = await Promise.all([
    Store.find({}),
    Product.find({}).select('name sku price mrp').lean(),
    Invoice.find({ status: { $ne: 'CANCELLED' } }).lean()
  ]);

  const storeById = new Map();
  const storeByName = new Map();
  const storeByPhone = new Map();
  for (const s of stores) {
    storeById.set(String(s._id), s);
    if (s.name) storeByName.set(String(s.name).trim().toUpperCase(), s);
    if (s.phone) {
      const clean = String(s.phone).replace(/\D/g, '').slice(-10);
      if (clean.length >= 8) storeByPhone.set(clean, s);
    }
  }

  const productById = new Map(products.map(p => [String(p._id), p]));
  const productBySku = new Map(products.map(p => [String(p.sku || '').trim().toUpperCase(), p]));
  const LEGACY_NAME_TO_SKU = {
    'MANSARA URAD PORRIDGE MIX - CLASSIC': 'MF-URAD-CLA-100',
    'MANSARA URAD PORRIDGE MIX - SALT AND PEPPER': 'MF-URAD-SNP-100',
    'MANSARA URAD PORRIDGE MIX - MILLET MAGIC': 'MF-URAD-MIL-100',
    'MANSARA URAD PORRIDGE MIX - PREMIUM': 'MF-URAD-PRE-100',
    'MANSARA URAD PORRIDGE MIX - BLACK RICE DELIGHT': 'MF-BLAC-DEL-100',
    'HEALTH MIX - RAGI CHOCO MALT (250G)': 'MF-RAGI-CHO-250',
    'HEALTH MIX - NUTRIMIX (250G)': 'MF-NUTR-MGM-250'
  };
  const resolveProduct = (it) => {
    if (it.productId && productById.has(String(it.productId))) {
      return productById.get(String(it.productId));
    }
    const rawName = String(it.productName || it.name || '').trim().toUpperCase().replace(/\s+/g, ' ');
    const sku = LEGACY_NAME_TO_SKU[rawName];
    return sku ? productBySku.get(sku) : null;
  };

  // Map invoiceId -> resolved Store
  const invToStore = new Map();
  for (const inv of invoices) {
    let matchedStore = inv.storeId ? storeById.get(String(inv.storeId)) : null;
    if (!matchedStore && inv.customerName) {
      matchedStore = storeByName.get(String(inv.customerName).trim().toUpperCase()) || null;
    }
    if (!matchedStore && inv.customerPhone) {
      const clean = String(inv.customerPhone).replace(/\D/g, '').slice(-10);
      if (clean.length >= 8) matchedStore = storeByPhone.get(clean) || null;
    }
    if (matchedStore) {
      invToStore.set(String(inv._id), { store: matchedStore, invDate: inv.createdAt || new Date() });
    }
  }

  const allInvIds = Array.from(invToStore.keys()).map(id => new mongoose.Types.ObjectId(id));
  const invItems = await InvoiceItem.find({ invoiceId: { $in: allInvIds } }).lean();

  // Aggregate total billed qty per (storeId, productId)
  const agg = new Map(); // `${storeId}::${productId}` -> { store, product, qty, lastDate }
  for (const it of invItems) {
    const invMeta = invToStore.get(String(it.invoiceId));
    const product = resolveProduct(it);
    if (!invMeta || !product) continue;

    const qty = Number(it.quantity) || 0;
    if (qty <= 0) continue;

    const key = `${invMeta.store._id}::${product._id}`;
    if (!agg.has(key)) {
      agg.set(key, {
        store: invMeta.store,
        product,
        qty: 0,
        lastDate: invMeta.invDate
      });
    }
    const entry = agg.get(key);
    entry.qty += qty;
    if (invMeta.invDate > entry.lastDate) entry.lastDate = invMeta.invDate;
  }

  let created = 0;
  let skippedExisting = 0;
  const touchedStores = new Set();

  for (const entry of agg.values()) {
    const { store, product, qty, lastDate } = entry;
    const existing = await StoreStock.findOne({ storeId: store._id, productId: product._id });
    if (existing) {
      skippedExisting++;
      continue;
    }

    await StoreStock.create({
      storeId: store._id,
      productId: product._id,
      currentStock: qty,
      minThreshold: 10,
      lastRestockedAt: lastDate,
      lastAuditAt: new Date(),
      history: [{
        action: 'INITIAL',
        quantityChanged: qty,
        previousStock: 0,
        newStock: qty,
        notes: 'Synced from Invoice history',
        date: new Date()
      }]
    });

    if (!store.stockConfig) store.stockConfig = [];
    const cfgIdx = store.stockConfig.findIndex(c => String(c.productId) === String(product._id));
    if (cfgIdx >= 0) {
      store.stockConfig[cfgIdx].currentStock = qty;
    } else {
      store.stockConfig.push({
        productId: product._id,
        productName: product.name,
        assignedStock: qty,
        currentStock: qty,
        price: product.price || product.mrp || 0
      });
    }
    touchedStores.add(store);
    created++;
  }

  for (const s of touchedStores) {
    await s.save();
  }

  console.log(JSON.stringify({
    invoicesMatchedToStores: invToStore.size,
    invoiceItemsScanned: invItems.length,
    storeStockCreated: created,
    storeStockAlreadyExisted: skippedExisting,
    storesUpdated: Array.from(touchedStores).map(s => s.name)
  }, null, 2));

  return { created, skippedExisting, storesUpdatedCount: touchedStores.size };
}

if (require.main === module) {
  setTimeout(() => run().then(() => process.exit(0)).catch(err => { console.error(err); process.exit(1); }), 1500);
}

module.exports = { run };
