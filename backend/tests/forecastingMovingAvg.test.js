// tests/forecastingMovingAvg.test.js — Product-wise Moving Average Sales & Purchase Forecasting Tests
const assert = require('assert');
const mongoose = require('mongoose');
mongoose.connect = async () => mongoose.connection;

require('../src/config/database');
const analyticsCtrl = require('../src/modules/analytics/analytics.controller');

const db = new Map();
const getCol = (name) => {
  if (!db.has(name)) db.set(name, []);
  return db.get(name);
};
const oid = () => new mongoose.Types.ObjectId();

const matchQuery = (doc, q = {}) => {
  for (const k of Object.keys(q)) {
    const v = q[k];
    if (k === '$or') {
      if (!v.some(sub => matchQuery(doc, sub))) return false;
    } else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof mongoose.Types.ObjectId) && !(v instanceof Date)) {
      const docVal = doc[k];
      if (v.$in && !v.$in.map(String).includes(String(docVal))) return false;
      if (v.$nin && v.$nin.map(String).includes(String(docVal))) return false;
      if (v.$ne !== undefined && String(docVal ?? '') === String(v.$ne)) return false;
      if (v.$lte !== undefined && new Date(docVal) > new Date(v.$lte)) return false;
      if (v.$exists !== undefined && ((docVal !== undefined) !== v.$exists)) return false;
    } else {
      if (String(doc[k] ?? '') !== String(v ?? '')) return false;
    }
  }
  return true;
};

const wrapDoc = (doc) => {
  doc.save = async () => doc;
  doc.toObject = () => ({ ...doc });
  return doc;
};

const makeChain = (rowsOrOne) => {
  let res = rowsOrOne;
  const c = {
    select: () => c,
    sort: () => c,
    limit: (n) => { if (Array.isArray(res)) res = res.slice(0, n); return c; },
    populate: () => c,
    lean: () => c,
    exec: async () => res,
    then: (resolve, reject) => Promise.resolve(res).then(resolve, reject),
    catch: (reject) => Promise.resolve(res).catch(reject)
  };
  return c;
};

for (const name of Object.keys(mongoose.models)) {
  const M = mongoose.models[name];
  M.find = (q = {}) => makeChain(getCol(name).filter(d => matchQuery(d, q)).map(d => wrapDoc(d)));
  M.findOne = (q = {}) => makeChain(getCol(name).find(d => matchQuery(d, q)) || null);
  M.findById = (id) => makeChain(getCol(name).find(d => String(d._id) === String(id)) || null);
  M.countDocuments = async (q = {}) => getCol(name).filter(d => matchQuery(d, q)).length;
  M.aggregate = async () => [];
  M.create = async (data) => {
    const doc = wrapDoc({ _id: data._id || oid(), ...data, createdAt: data.createdAt || new Date(), updatedAt: new Date() });
    doc.id = String(doc._id);
    getCol(name).push(doc);
    return doc;
  };
}

const mkRes = () => {
  const o = { statusCode: 200, body: null };
  o.status = (c) => { o.statusCode = c; return o; };
  o.json = (b) => { o.body = b; return o; };
  return o;
};

(async () => {
  const adminId = oid();
  const monthsAgo = (m) => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() - m, 10, 12, 0, 0);
  };

  // Seed 2 distinct products
  const pRagi = await mongoose.models.Product.create({ name: 'Ragi Choco Malt', sku: 'RCM-100', unit: 'PCS', mrp: 200, price: 150, isActive: true });
  const pUrad = await mongoose.models.Product.create({ name: 'Urad Porridge Mix', sku: 'UPM-200', unit: 'PCS', mrp: 180, price: 130, isActive: true });

  // Ragi Choco Malt historical sales (last 3 months = 100, 140, 180 -> 3M MA = 140)
  const ragiQtys = [
    { ago: 5, qty: 60 },
    { ago: 4, qty: 80 },
    { ago: 3, qty: 90 },
    { ago: 2, qty: 100 },
    { ago: 1, qty: 140 },
    { ago: 0, qty: 180 }
  ];
  for (let i = 0; i < ragiQtys.length; i++) {
    const dt = monthsAgo(ragiQtys[i].ago);
    const inv = await mongoose.models.Invoice.create({
      invoiceNo: `INV-F-${i}`, subtotal: 1000, totalGst: 50, totalAmount: 1050,
      status: 'GENERATED', invoiceDate: dt, createdAt: dt
    });
    await mongoose.models.InvoiceItem.create({
      invoiceId: inv._id, productId: pRagi._id, productName: 'Ragi Choco Malt',
      quantity: ragiQtys[i].qty, unitPrice: 150, sellingPrice: 150, gstPercent: 5, gstAmount: 50, lineTotal: 1050
    });
  }

  // Urad Porridge Mix ONLY sold 20 units total (strictly distinct curve vs Ragi!)
  const invUrad = await mongoose.models.Invoice.create({
    invoiceNo: 'INV-U-1', subtotal: 500, totalGst: 25, totalAmount: 525,
    status: 'GENERATED', invoiceDate: monthsAgo(1), createdAt: monthsAgo(1)
  });
  await mongoose.models.InvoiceItem.create({
    invoiceId: invUrad._id, productId: pUrad._id, productName: 'Urad Porridge Mix',
    quantity: 20, unitPrice: 130, sellingPrice: 130, gstPercent: 5, gstAmount: 25, lineTotal: 525
  });

  // Also test FieldSalesOrder deduplication: one linked to invoice (must NOT double count), one un-invoiced (+10 in Urad)
  await mongoose.models.FieldSalesOrder.create({
    orderNumber: 'FS-DUP', salespersonId: adminId, storeId: oid(), totalAmount: 100,
    invoiceId: invUrad._id, status: 'APPROVED', createdAt: monthsAgo(0),
    items: [{ productId: pUrad._id, productName: 'Urad Porridge Mix', quantity: 999, price: 100 }]
  });
  await mongoose.models.FieldSalesOrder.create({
    orderNumber: 'FS-PEND', salespersonId: adminId, storeId: oid(), totalAmount: 100,
    status: 'PENDING', createdAt: monthsAgo(0),
    items: [{ productId: pUrad._id, productName: 'Urad Porridge Mix', quantity: 10, price: 100 }]
  });

  // Available Stock for Ragi: 50 units
  await mongoose.models.CompanyInventory.create({
    stockId: 'S1', productId: pRagi._id, itemName: 'Ragi Choco Malt', category: 'Finished Goods', quantity: 60, reservedQuantity: 10
  });

  const salesRes = mkRes();
  await analyticsCtrl.getSalesForecasting({ user: { id: String(adminId), role: 'ADMIN' }, query: { period: '6m', window: '3', forecastMonths: '3' } }, salesRes, e => { throw e; });
  assert.strictEqual(salesRes.statusCode, 200);

  const prods = salesRes.body.data.products;
  const ragi = prods.find(p => p.productId === String(pRagi._id));
  const urad = prods.find(p => p.productId === String(pUrad._id));

  assert.strictEqual(ragi.totalSoldPeriod, 650);
  // Last 3 months actuals: [100, 140, 180] -> avg = 140
  assert.strictEqual(ragi.nextMonthForecast, 140);
  // Forecast 140 - Stock 50 = 90
  assert.strictEqual(ragi.recommendedProductionQty, 90);
  assert.strictEqual(ragi.chartSeries.length, 9); // 6 historical + 3 forecast

  // Urad has completely distinct sales curve (total 30 = 20 invoice + 10 non-invoiced field order, NO 999 duplicate!)
  assert.strictEqual(urad.totalSoldPeriod, 30);
  assert.notStrictEqual(ragi.nextMonthForecast, urad.nextMonthForecast);

  // Check 12m period grid
  const sales12Res = mkRes();
  await analyticsCtrl.getSalesForecasting({ user: { id: String(adminId), role: 'ADMIN' }, query: { period: '12m', window: '3', forecastMonths: '3' } }, sales12Res, e => { throw e; });
  assert.strictEqual(sales12Res.body.data.products[0].chartSeries.length, 15); // 12 + 3

  // 2. Test Purchase Forecasting (Variable Prices & Bulk vs Small Qty Comparison)
  const vId = oid();
  await mongoose.models.GoodsReceiptNote.create({
    grnNumber: 'GRN-1', poId: oid(), poNumber: 'PO-1', vendorId: vId, vendorName: 'Kongu Agro Traders',
    receivedDate: monthsAgo(2), createdAt: monthsAgo(2), totalAcceptedAmount: 9600,
    items: [{ itemName: 'Ragi (Finger Millet)', category: 'Raw Materials', unit: 'kg', orderedQuantity: 200, receivedQuantity: 200, acceptedQuantity: 200, unitPrice: 48, acceptedAmount: 9600, batchId: 'B1' }]
  });
  await mongoose.models.GoodsReceiptNote.create({
    grnNumber: 'GRN-2', poId: oid(), poNumber: 'PO-2', vendorId: vId, vendorName: 'Kongu Agro Traders',
    receivedDate: monthsAgo(1), createdAt: monthsAgo(1), totalAcceptedAmount: 13800,
    items: [{ itemName: 'Ragi (Finger Millet)', category: 'Raw Materials', unit: 'kg', orderedQuantity: 300, receivedQuantity: 300, acceptedQuantity: 300, unitPrice: 46, acceptedAmount: 13800, batchId: 'B2' }]
  });
  await mongoose.models.GoodsReceiptNote.create({
    grnNumber: 'GRN-3', poId: oid(), poNumber: 'PO-3', vendorId: vId, vendorName: 'Cauvery Organic Grains',
    receivedDate: monthsAgo(1), createdAt: monthsAgo(1), totalAcceptedAmount: 42000,
    items: [{ itemName: 'Ragi (Finger Millet)', category: 'Raw Materials', unit: 'kg', orderedQuantity: 1000, receivedQuantity: 1000, acceptedQuantity: 1000, unitPrice: 42, acceptedAmount: 42000, batchId: 'B3' }]
  });
  await mongoose.models.GoodsReceiptNote.create({
    grnNumber: 'GRN-4', poId: oid(), poNumber: 'PO-4', vendorId: vId, vendorName: 'Cauvery Organic Grains',
    receivedDate: monthsAgo(0), createdAt: monthsAgo(0), totalAcceptedAmount: 80000,
    items: [{ itemName: 'Ragi (Finger Millet)', category: 'Raw Materials', unit: 'kg', orderedQuantity: 2000, receivedQuantity: 2000, acceptedQuantity: 2000, unitPrice: 40, acceptedAmount: 80000, batchId: 'B4' }]
  });

  const purRes = mkRes();
  await analyticsCtrl.getPurchaseForecasting({ user: { id: String(adminId), role: 'ADMIN' }, query: { period: '6m', window: '3' } }, purRes, e => { throw e; });
  assert.strictEqual(purRes.statusCode, 200);
  const ragiGrain = purRes.body.data.items.find(i => i.itemName === 'Ragi (Finger Millet)');
  assert.ok(ragiGrain);
  assert.strictEqual(ragiGrain.periodPurchasedQty, 3500);
  // Weighted avg: (9600 + 13800 + 42000 + 80000) / 3500 = 145400 / 3500 = 41.54
  assert.strictEqual(ragiGrain.weightedAvgPrice, 41.54);
  assert.strictEqual(ragiGrain.priceComparison.hasComparison, true);
  assert.ok(ragiGrain.priceComparison.savingsPerUnit > 0, 'Bulk order yields positive unit savings');
  assert.ok(ragiGrain.targetPurchasePrice < ragiGrain.priceComparison.lowQtyTier.avgPrice);
  assert.strictEqual(ragiGrain.bestVendor.vendorName, 'Cauvery Organic Grains');

  console.log('FORECASTING_MOVING_AVG_PASSED');
  process.exit(0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
