// tests/e2eWorkflow.test.js — Full Phase 2-10 End-to-End Acceptance Suite (AGS Supermarket Scenario)
const assert = require('assert');
const mongoose = require('mongoose');
mongoose.connect = async () => mongoose.connection;

require('../src/config/database');
const authCtrl = require('../src/modules/auth/auth.controller');
const dpCtrl = require('../src/modules/delivery-persons/delivery-persons.controller');
const dspCtrl = require('../src/modules/dispatches/dispatches.controller');
const analyticsCtrl = require('../src/modules/analytics/analytics.controller');
const marketingCtrl = require('../src/modules/marketing/marketing.controller');
const { ensureDispatchForInvoice } = require('../src/modules/dispatches/dispatchAutomation.service');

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
    } else if (k === '$and') {
      if (!v.every(sub => matchQuery(doc, sub))) return false;
    } else if (k === '$expr') {
      const takeQty = v.$gte?.[1] ?? 0;
      if ((Number(doc.quantity || 0) - Number(doc.reservedQuantity || 0)) < takeQty) return false;
    } else if (v instanceof RegExp) {
      if (!v.test(String(doc[k] || ''))) return false;
    } else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof mongoose.Types.ObjectId) && !(v instanceof Date)) {
      const docVal = doc[k];
      if (v.$in && !v.$in.map(String).includes(String(docVal))) return false;
      if (v.$nin && v.$nin.map(String).includes(String(docVal))) return false;
      if (v.$ne !== undefined && String(docVal) === String(v.$ne)) return false;
      if (v.$gte !== undefined && docVal < v.$gte) return false;
      if (v.$lte !== undefined && docVal > v.$lte) return false;
      if (v.$gt !== undefined && !(docVal > v.$gt)) return false;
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
    sort: (s) => {
      if (Array.isArray(res) && s) {
        const key = Object.keys(s)[0];
        const dir = s[key];
        res = [...res].sort((a, b) => ((new Date(a[key] || 0) - new Date(b[key] || 0)) || 0) * dir);
      }
      return c;
    },
    limit: (n) => { if (Array.isArray(res)) res = res.slice(0, n); return c; },
    populate: () => c,
    lean: async () => res,
    then: (resolve, reject) => Promise.resolve(res).then(resolve, reject)
  };
  return c;
};

for (const name of Object.keys(mongoose.models)) {
  const M = mongoose.models[name];
  M.find = (q = {}) => makeChain(getCol(name).filter(d => matchQuery(d, q)).map(d => wrapDoc(d)));
  M.findOne = (q = {}) => {
    const found = getCol(name).find(d => matchQuery(d, q));
    return makeChain(found ? wrapDoc(found) : null);
  };
  M.findById = (id) => {
    const found = getCol(name).find(d => String(d._id) === String(id));
    return makeChain(found ? wrapDoc(found) : null);
  };
  M.countDocuments = async (q = {}) => getCol(name).filter(d => matchQuery(d, q)).length;
  M.aggregate = async () => [];
  M.create = async (data) => {
    if (name === 'DispatchOrder' && data.invoiceId && getCol(name).some(d => String(d.invoiceId) === String(data.invoiceId))) {
      const err = new Error('Duplicate dispatch for invoice');
      err.code = 11000;
      throw err;
    }
    const doc = wrapDoc({ _id: data._id || oid(), ...data, createdAt: data.createdAt || new Date(), updatedAt: new Date() });
    doc.id = String(doc._id);
    if (name === 'DispatchOrder' && doc.items) doc.items = doc.items.map(it => ({ _id: oid(), ...it }));
    if (name === 'Return' && doc.items) doc.items = doc.items.map(it => ({ _id: oid(), ...it }));
    getCol(name).push(doc);
    return doc;
  };
  M.updateOne = async (q, upd) => {
    const row = getCol(name).find(d => matchQuery(d, q));
    if (row && upd.$set) Object.assign(row, upd.$set);
    if (row && upd.$inc) Object.keys(upd.$inc).forEach(k => { row[k] = (row[k] || 0) + upd.$inc[k]; });
    return { modifiedCount: row ? 1 : 0 };
  };
  M.updateMany = async (q, upd) => {
    let n = 0;
    for (const row of getCol(name)) {
      if (matchQuery(row, q)) {
        if (upd.$set) Object.assign(row, upd.$set);
        n++;
      }
    }
    return { modifiedCount: n };
  };
  M.findOneAndUpdate = (q, upd) => {
    const row = getCol(name).find(d => matchQuery(d, q));
    if (!row) return makeChain(null);
    if (Array.isArray(upd)) {
      row.quantity = row.quantity - upd[0].$set.quantity.$subtract[1];
      row.reservedQuantity = Math.max(0, (row.reservedQuantity || 0) - upd[0].$set.reservedQuantity.$max[1].$subtract[1]);
    } else {
      if (upd.$inc) Object.keys(upd.$inc).forEach(k => { row[k] = (row[k] || 0) + upd.$inc[k]; });
      if (upd.$set) Object.assign(row, upd.$set);
    }
    return makeChain(wrapDoc(row));
  };
  M.findByIdAndUpdate = (id, upd) => M.findOneAndUpdate({ _id: id }, upd);
}

(async () => {
  const mkRes = () => {
    const o = { statusCode: 200, body: null };
    o.status = (c) => { o.statusCode = c; return o; };
    o.json = (b) => { o.body = b; return o; };
    o.send = (b) => { o.body = b; return o; };
    o.contentType = () => {};
    o.setHeader = () => {};
    o.set = () => {};
    return o;
  };

  const adminId = oid();
  const salesId = oid();
  getCol('User').push(wrapDoc({ _id: adminId, id: String(adminId), name: 'Admin', email: 'admin@test.com', role: 'ADMIN', isActive: true }));
  getCol('User').push(wrapDoc({ _id: salesId, id: String(salesId), name: 'SalesRep', email: 'sales@test.com', role: 'SALESPERSON', isActive: true }));

  const reqOf = (uid, role, body = {}, params = {}, query = {}, file = null) => ({
    user: { id: String(uid), name: role === 'ADMIN' ? 'Admin' : 'Sangeetha', employeeId: 'DEL-001', role },
    body, params, query, file
  });

  // 1. Delivery Person Creation, Auth & RBAC
  const dpRes = mkRes();
  await dpCtrl.createDeliveryPerson(reqOf(adminId, 'ADMIN', { name: 'Sangeetha', username: 'delivery001', phone: '9998887776', password: 'Pass@123' }), dpRes, e => { throw e; });
  assert.strictEqual(dpRes.statusCode, 201);
  assert.strictEqual(dpRes.body.data.employeeId, 'DEL-001');
  const sangeethaId = dpRes.body.data.id;

  const dpRes2 = mkRes();
  await dpCtrl.createDeliveryPerson(reqOf(adminId, 'ADMIN', { name: 'Karthik', username: 'delivery002', phone: '9998887771', password: 'Pass@123' }), dpRes2, e => { throw e; });
  const karthikId = dpRes2.body.data.id;

  // 2. Seed Products + Multi-Batch Stock (5 + 5 + 10 + 8)
  const pRagi = await mongoose.models.Product.create({ name: 'Ragi Choco Malt', sku: 'RCM-01', unit: 'CTN', price: 500, mrp: 600, gstPercent: 5 });
  const p5050 = await mongoose.models.Product.create({ name: '50-50 Biscuit', sku: 'BSC-50', unit: 'CTN', price: 300, mrp: 350, gstPercent: 5 });
  const pChoco = await mongoose.models.Product.create({ name: 'Choco Malt', sku: 'CM-01', unit: 'CTN', price: 450, mrp: 520, gstPercent: 5 });

  await mongoose.models.CompanyInventory.create({ stockId: '1', batchId: 'November-1', productId: pRagi._id, itemName: 'Ragi Choco Malt', category: 'Finished Goods', quantity: 5, mfgDate: new Date('2026-11-01') });
  await mongoose.models.CompanyInventory.create({ stockId: '2', batchId: 'November-2', productId: pRagi._id, itemName: 'Ragi Choco Malt', category: 'Finished Goods', quantity: 5, mfgDate: new Date('2026-11-10') });
  await mongoose.models.CompanyInventory.create({ stockId: '3', batchId: 'December-1', productId: pRagi._id, itemName: 'Ragi Choco Malt', category: 'Finished Goods', quantity: 10, mfgDate: new Date('2026-12-01') });
  await mongoose.models.CompanyInventory.create({ stockId: '4', batchId: 'December-2', productId: pRagi._id, itemName: 'Ragi Choco Malt', category: 'Finished Goods', quantity: 8, mfgDate: new Date('2026-12-05') });
  await mongoose.models.CompanyInventory.create({ stockId: '5', batchId: 'Nov-Biscuit', productId: p5050._id, itemName: '50-50 Biscuit', category: 'Finished Goods', quantity: 12, mfgDate: new Date('2026-11-05') });
  await mongoose.models.CompanyInventory.create({ stockId: '6', batchId: 'Nov-Choco', productId: pChoco._id, itemName: 'Choco Malt', category: 'Finished Goods', quantity: 15, mfgDate: new Date('2026-11-06') });

  // 3. Invoice INV-2026-001 for AGS Supermarket -> Idempotent Dispatch
  const store = await mongoose.models.Store.create({ name: 'AGS Supermarket', address: '12 Main Rd, Chennai', phone: '9840011223', latitude: 13.0827, longitude: 80.2707 });
  const inv = await mongoose.models.Invoice.create({
    invoiceNo: 'INV-2026-001', storeId: store._id, customerName: 'AGS Supermarket', customerPhone: '9840011223',
    customerAddress: '12 Main Rd, Chennai', subtotal: 10100, totalGst: 505, totalAmount: 10605, status: 'GENERATED', salespersonId: salesId
  });
  await mongoose.models.InvoiceItem.create({ invoiceId: inv._id, productId: pRagi._id, quantity: 10, unit: 'CTN', unitPrice: 500, sellingPrice: 500, gstPercent: 5, gstAmount: 250, lineTotal: 5250 });
  await mongoose.models.InvoiceItem.create({ invoiceId: inv._id, productId: p5050._id, quantity: 5, unit: 'CTN', unitPrice: 300, sellingPrice: 300, gstPercent: 5, gstAmount: 75, lineTotal: 1575 });
  await mongoose.models.InvoiceItem.create({ invoiceId: inv._id, productId: pChoco._id, quantity: 8, unit: 'CTN', unitPrice: 450, sellingPrice: 450, gstPercent: 5, gstAmount: 180, lineTotal: 3780 });

  const dspAuto1 = await ensureDispatchForInvoice(inv._id, { triggerBy: adminId });
  const dspAuto2 = await ensureDispatchForInvoice(inv._id, { triggerBy: adminId });
  assert.strictEqual(dspAuto1.created, true);
  assert.strictEqual(dspAuto2.created, false);
  assert.strictEqual(getCol('CompanyInventory').filter(c => String(c.productId) === String(pRagi._id)).reduce((s, c) => s + c.quantity, 0), 28);
  const dispatchId = dspAuto1.dispatch.id;

  // 4. Assign + Cross-Employee 403 + Date Change
  const asgRes = mkRes();
  await dspCtrl.assignDeliveryPerson(reqOf(adminId, 'ADMIN', { employeeId: sangeethaId, scheduledDeliveryDate: '2026-12-12' }, { id: dispatchId }), asgRes, e => { throw e; });
  assert.strictEqual(asgRes.statusCode, 200);

  const crossAccess = mkRes();
  await dspCtrl.getDispatchDetails(reqOf(karthikId, 'DELIVERY_PERSON', {}, { id: dispatchId }), crossAccess, e => { throw e; });
  assert.strictEqual(crossAccess.statusCode, 403);

  const dcRes = mkRes();
  await dspCtrl.changeDeliveryDate(reqOf(sangeethaId, 'DELIVERY_PERSON', { newDate: '2026-12-13', reason: 'Evening slot requested' }, { id: dispatchId }), dcRes, e => { throw e; });
  assert.strictEqual(dcRes.statusCode, 200);

  // 5. FIFO TAKE + Product Confirmation + Take to Delivery
  const fifoRes = mkRes();
  await dspCtrl.takeFifoAllocation(reqOf(sangeethaId, 'DELIVERY_PERSON', { policy: 'FIFO' }, { id: dispatchId }), fifoRes, e => { throw e; });
  assert.strictEqual(fifoRes.statusCode, 200);

  for (const pid of [pRagi._id, p5050._id, pChoco._id]) {
    const cRes = mkRes();
    await dspCtrl.confirmProductItem(reqOf(sangeethaId, 'DELIVERY_PERSON', { productId: String(pid) }, { id: dispatchId }), cRes, e => { throw e; });
    assert.strictEqual(cRes.statusCode, 200);
  }

  const takeRes = mkRes();
  await dspCtrl.takeToDelivery(reqOf(sangeethaId, 'DELIVERY_PERSON', {}, { id: dispatchId }), takeRes, e => { throw e; });
  assert.strictEqual(takeRes.statusCode, 200);
  assert.strictEqual(getCol('CompanyInventory').filter(c => String(c.productId) === String(pRagi._id)).reduce((s, c) => s + c.quantity, 0), 18);

  // 6. Delivery Confirmation (8 of 10 Ragi) + Manual Return Fallback across batches (2 of 10)
  const delivRes = mkRes();
  await dspCtrl.markDelivered(reqOf(sangeethaId, 'DELIVERY_PERSON', {
    remarks: 'Delivered to AGS Supermarket',
    latitude: 13.0827,
    longitude: 80.2707,
    deliveredItems: [
      { productId: String(pRagi._id), deliveredQty: 8 },
      { productId: String(p5050._id), deliveredQty: 5 },
      { productId: String(pChoco._id), deliveredQty: 8 }
    ]
  }, { id: dispatchId }, {}, { filename: 'proof-ags.jpg' }), delivRes, e => { throw e; });
  assert.strictEqual(delivRes.statusCode, 200);

  const retRes = mkRes();
  await dspCtrl.submitManualReturn(reqOf(sangeethaId, 'DELIVERY_PERSON', {
    productId: String(pRagi._id),
    batchId: 'November-1',
    quantity: 2,
    condition: 'SALEABLE',
    reason: 'Returned 2 cartons'
  }, { id: dispatchId }), retRes, e => { throw e; });
  assert.strictEqual(retRes.statusCode, 201);

  const verRes = mkRes();
  await dspCtrl.verifyDeliveryReturn(reqOf(adminId, 'ADMIN', { verificationStatus: 'VERIFIED' }, { returnId: retRes.body.data.id }), verRes, e => { throw e; });
  assert.strictEqual(verRes.statusCode, 200);
  assert.strictEqual(getCol('CompanyInventory').filter(c => String(c.productId) === String(pRagi._id) && c.category !== 'Damaged / Scrap').reduce((s, c) => s + c.quantity, 0), 20);

  // 7. Custody Reconciliation + Reports + Calendar
  const recRes = mkRes();
  await dspCtrl.reconcileDispatchCustody(reqOf(adminId, 'ADMIN', {}, { id: dispatchId }), recRes, e => { throw e; });
  assert.strictEqual(recRes.statusCode, 200);
  assert.strictEqual(recRes.body.data.remainingUnaccounted, 0);

  const rptRes = mkRes();
  await analyticsCtrl.getWorkflowReports(reqOf(adminId, 'ADMIN', {}, {}, {}), rptRes, e => { throw e; });
  assert.strictEqual(rptRes.statusCode, 200);
  assert.strictEqual(rptRes.body.data.deliveryLog.length, 1);

  const calRes = mkRes();
  await marketingCtrl.getEvents(reqOf(sangeethaId, 'DELIVERY_PERSON', {}, {}, {}), calRes, e => { throw e; });
  assert.strictEqual(calRes.statusCode, 200);
  assert.ok(calRes.body.data.length >= 4);

  // Unused authCtrl import sanity check
  assert.ok(typeof authCtrl.login === 'function');

  console.log('E2E_WORKFLOW_SUITE_PASSED');
  process.exit(0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
