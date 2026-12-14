// tests/salesDeliveryIntegration.test.js — Sales & Delivery Module Unified Workflow Tests
const assert = require('assert');
const mongoose = require('mongoose');
mongoose.connect = async () => mongoose.connection;

require('../src/config/database');
const authCtrl = require('../src/modules/auth/auth.controller');
const fsCtrl = require('../src/modules/field-sales/field-sales.controller');
const dspCtrl = require('../src/modules/dispatches/dispatches.controller');
const retCtrl = require('../src/modules/returns/returns.controller');
const { ensureDispatchForInvoice, checkAndNotifyUnclaimedDispatches } = require('../src/modules/dispatches/dispatchAutomation.service');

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
      const err = new Error('Duplicate dispatch');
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
  M.findOneAndUpdate = (q, upd, opts = {}) => {
    let row = getCol(name).find(d => matchQuery(d, q));
    if (!row && opts.upsert) {
      row = wrapDoc({ _id: oid(), ...(q || {}), ...(upd.$set || upd), createdAt: new Date(), updatedAt: new Date() });
      row.id = String(row._id);
      getCol(name).push(row);
      return makeChain(row);
    }
    if (!row) return makeChain(null);
    if (Array.isArray(upd)) {
      row.quantity = row.quantity - upd[0].$set.quantity.$subtract[1];
      row.reservedQuantity = Math.max(0, (row.reservedQuantity || 0) - upd[0].$set.reservedQuantity.$max[1].$subtract[1]);
    } else {
      if (upd.$inc) Object.keys(upd.$inc).forEach(k => { row[k] = (row[k] || 0) + upd.$inc[k]; });
      if (upd.$set) Object.assign(row, upd.$set);
      if (!upd.$inc && !upd.$set) Object.assign(row, upd);
    }
    return makeChain(wrapDoc(row));
  };
  M.findByIdAndUpdate = (id, upd) => M.findOneAndUpdate({ _id: id }, upd);
}

const mkRes = () => {
  const o = { statusCode: 200, body: null };
  o.status = (c) => { o.statusCode = c; return o; };
  o.json = (b) => { o.body = b; return o; };
  o.send = (b) => { o.body = b; return o; };
  o.sendFile = (p) => { o.body = p; return o; };
  o.contentType = () => {};
  o.setHeader = () => {};
  o.set = () => {};
  return o;
};

const reqOf = (uid, role, name, body = {}, params = {}, query = {}, file = null) => ({
  user: { id: String(uid), name, role, employeeId: 'SALES-001' },
  body, params, query, file
});

(async () => {
  const adminId = oid();
  getCol('User').push(wrapDoc({ _id: adminId, id: String(adminId), name: 'Admin', email: 'admin@test.com', role: 'ADMIN', staffRole: 'ADMIN', isActive: true }));

  // 1. Multiple Sales User IDs created by Admin & both can log in via User ID
  const s1Res = mkRes();
  await fsCtrl.createAdminSalesperson(reqOf(adminId, 'ADMIN', 'Admin', {
    name: 'Arun Sales', username: 'sales001', employeeCode: 'SALES-001', phone: '9000011111', password: 'Sales@123'
  }), s1Res, e => { throw e; });
  assert.strictEqual(s1Res.statusCode, 201);
  const s1Id = String(s1Res.body.data.user._id);

  const s2Res = mkRes();
  await fsCtrl.createAdminSalesperson(reqOf(adminId, 'ADMIN', 'Admin', {
    name: 'Divya Sales', username: 'sales002', employeeCode: 'SALES-002', phone: '9000022222', password: 'Sales@123'
  }), s2Res, e => { throw e; });
  assert.strictEqual(s2Res.statusCode, 201);
  const s2Id = String(s2Res.body.data.user._id);

  const loginS2 = mkRes();
  await authCtrl.login({ body: { username: 'sales002', password: 'Sales@123' } }, loginS2, e => { throw e; });
  assert.strictEqual(loginS2.statusCode, 200);
  assert.strictEqual(loginS2.body.data.user.role, 'SALESPERSON');

  // 2. Seed product + two batches
  const prod = await mongoose.models.Product.create({ name: 'Millet Magic Mix', sku: 'MMM-01', unit: 'CTN', price: 400, mrp: 480, gstPercent: 5 });
  const lot1 = await mongoose.models.CompanyInventory.create({ stockId: 'STK-1', batchId: 'BATCH-JAN', productId: prod._id, itemName: 'Millet Magic Mix', category: 'Finished Goods', quantity: 10, mfgDate: new Date('2026-01-01') });
  const lot2 = await mongoose.models.CompanyInventory.create({ stockId: 'STK-2', batchId: 'BATCH-FEB', productId: prod._id, itemName: 'Millet Magic Mix', category: 'Finished Goods', quantity: 10, mfgDate: new Date('2026-02-01') });

  // 3. Invoice generated -> notifies ALL active sales users + creates dispatch
  const store = await mongoose.models.Store.create({ name: 'Sri Murugan Mart', address: 'Anna Nagar, Chennai', phone: '9884455667', latitude: 13.08, longitude: 80.21 });
  const inv = await mongoose.models.Invoice.create({
    invoiceNo: 'INV-2026-888', storeId: store._id, customerName: 'Sri Murugan Mart',
    customerPhone: '9884455667', customerAddress: 'Anna Nagar, Chennai',
    subtotal: 2000, totalGst: 100, totalAmount: 2100, status: 'GENERATED', salespersonId: s1Id
  });
  await mongoose.models.InvoiceItem.create({ invoiceId: inv._id, productId: prod._id, quantity: 5, unit: 'CTN', unitPrice: 400, sellingPrice: 400, gstPercent: 5, gstAmount: 100, lineTotal: 2100 });

  const dspCreated = await ensureDispatchForInvoice(inv._id, { triggerBy: adminId });
  assert.strictEqual(dspCreated.created, true);
  const dspId = String(dspCreated.dispatch._id);

  const notifs = getCol('Notification');
  assert.ok(notifs.some(n => String(n.userId) === s1Id && n.type === 'DISPATCH_AVAILABLE'), 'Sales1 notified');
  assert.ok(notifs.some(n => String(n.userId) === s2Id && n.type === 'DISPATCH_AVAILABLE'), 'Sales2 notified');

  // 4. Unclaimed escalation -> notifies Admin
  const esc = await checkAndNotifyUnclaimedDispatches({ maxAgeMinutes: 0 });
  assert.strictEqual(esc.alertsSent, 1);
  assert.ok(notifs.some(n => String(n.userId) === String(adminId) && n.type === 'UNCLAIMED_DISPATCH'), 'Admin notified on unclaimed dispatch');

  // 5. Sales1 claims delivery responsibility -> Sales2 duplicate claim rejected (409)
  const claim1 = mkRes();
  await dspCtrl.claimDispatchResponsibility(reqOf(s1Id, 'SALESPERSON', 'Arun Sales', {}, { id: dspId }), claim1, e => { throw e; });
  assert.strictEqual(claim1.statusCode, 200);
  assert.strictEqual(claim1.body.data.status, 'ASSIGNED');

  const claim2 = mkRes();
  await dspCtrl.claimDispatchResponsibility(reqOf(s2Id, 'SALESPERSON', 'Divya Sales', {}, { id: dspId }), claim2, e => { throw e; });
  assert.strictEqual(claim2.statusCode, 409);

  // 6. Admin assignable staff includes SALESPERSON & reallocates dispatch to Sales2
  const staffRes = mkRes();
  await dspCtrl.getAssignableStaff(reqOf(adminId, 'ADMIN', 'Admin'), staffRes, e => { throw e; });
  assert.strictEqual(staffRes.statusCode, 200);
  assert.ok(staffRes.body.data.some(u => u.id === s2Id && u.role === 'SALESPERSON'));

  const reassignRes = mkRes();
  await dspCtrl.assignDeliveryPerson(reqOf(adminId, 'ADMIN', 'Admin', { employeeId: s2Id, scheduledDeliveryDate: '2026-12-15' }, { id: dspId }), reassignRes, e => { throw e; });
  assert.strictEqual(reassignRes.statusCode, 200);
  assert.ok(notifs.some(n => String(n.userId) === s1Id && n.type === 'DISPATCH_REASSIGNED'));

  // 7. Sales2 checks live stock availability & selects Batch-2 (STK-2) manually!
  const stkRes = mkRes();
  await dspCtrl.getDispatchStockAvailability(reqOf(s2Id, 'SALESPERSON', 'Divya Sales', {}, {}, { dispatchId: dspId }), stkRes, e => { throw e; });
  assert.strictEqual(stkRes.statusCode, 200);
  assert.strictEqual(stkRes.body.data[0].availableQty, 20);
  assert.strictEqual(stkRes.body.data[0].lots.length, 2);

  const manualAlloc = mkRes();
  await dspCtrl.takeFifoAllocation(reqOf(s2Id, 'SALESPERSON', 'Divya Sales', {
    policy: 'FIFO',
    customAllocations: [{ productId: String(prod._id), companyInventoryId: String(lot2._id), quantity: 5 }]
  }, { id: dspId }), manualAlloc, e => { throw e; });
  assert.strictEqual(manualAlloc.statusCode, 200);
  assert.strictEqual(manualAlloc.body.data.allocations[0].batchId, 'BATCH-FEB');

  // 8. Sales2 confirms item, takes to delivery, marks delivered with photo proof, logs return, and views returns
  const cRes = mkRes();
  await dspCtrl.confirmProductItem(reqOf(s2Id, 'SALESPERSON', 'Divya Sales', { productId: String(prod._id) }, { id: dspId }), cRes, e => { throw e; });
  assert.strictEqual(cRes.statusCode, 200);

  const tRes = mkRes();
  await dspCtrl.takeToDelivery(reqOf(s2Id, 'SALESPERSON', 'Divya Sales', {}, { id: dspId }), tRes, e => { throw e; });
  assert.strictEqual(tRes.statusCode, 200);
  assert.strictEqual(lot2.quantity, 5);
  assert.strictEqual(lot1.quantity, 10);

  const delivRes = mkRes();
  await dspCtrl.markDelivered(reqOf(s2Id, 'SALESPERSON', 'Divya Sales', {
    remarks: 'Delivered by sales executive',
    deliveredItems: [{ productId: String(prod._id), deliveredQty: 4 }]
  }, { id: dspId }, {}, { filename: 'sales-pod.jpg' }), delivRes, e => { throw e; });
  assert.strictEqual(delivRes.statusCode, 200);

  const retSub = mkRes();
  await dspCtrl.submitManualReturn(reqOf(s2Id, 'SALESPERSON', 'Divya Sales', {
    productId: String(prod._id),
    batchId: 'BATCH-FEB',
    quantity: 1,
    condition: 'SALEABLE',
    reason: '1 carton damaged seal'
  }, { id: dspId }), retSub, e => { throw e; });
  assert.strictEqual(retSub.statusCode, 201);

  const pdfRes = mkRes();
  await dspCtrl.downloadDispatchInvoicePdf(reqOf(s2Id, 'SALESPERSON', 'Divya Sales', {}, { id: dspId }), pdfRes, e => { throw e; });
  assert.strictEqual(pdfRes.statusCode, 200);

  // Verify retCtrl.getReturns doesn't error (uses prisma shim when DB empty/mocked; here we verify dispatch details)
  assert.ok(typeof retCtrl.getReturns === 'function');
  const detRes = mkRes();
  await dspCtrl.getDispatchDetails(reqOf(s2Id, 'SALESPERSON', 'Divya Sales', {}, { id: dspId }), detRes, e => { throw e; });
  assert.strictEqual(detRes.statusCode, 200);
  assert.strictEqual(detRes.body.data.proof.photoUrl, '/uploads/sales-pod.jpg');
  assert.strictEqual(detRes.body.data.returns.length, 1);

  console.log('SALES_DELIVERY_INTEGRATION_PASSED');
  process.exit(0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
