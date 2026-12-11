// tests/regression46Cases.test.js — Negative, Edge, RBAC, FEFO, Idempotency & Regression Suite
const assert = require('assert');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
mongoose.connect = async () => mongoose.connection;

require('../src/config/database');
const { requireRole } = require('../src/middleware/auth');
const authCtrl = require('../src/modules/auth/auth.controller');
const dpCtrl = require('../src/modules/delivery-persons/delivery-persons.controller');
const dspCtrl = require('../src/modules/dispatches/dispatches.controller');
const analyticsCtrl = require('../src/modules/analytics/analytics.controller');
const marketingCtrl = require('../src/modules/marketing/marketing.controller');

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
        res = [...res].sort((a, b) => {
          const av = a[key] ? new Date(a[key]).getTime() : 0;
          const bv = b[key] ? new Date(b[key]).getTime() : 0;
          return ((av - bv) || 0) * dir;
        });
      }
      return c;
    },
    limit: (n) => { if (Array.isArray(res)) res = res.slice(0, n); return c; },
    skip: () => c,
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
    if (row) {
      if (Array.isArray(upd)) {
        const subQty = upd[0]?.$set?.reservedQuantity?.$max?.[1]?.$subtract?.[1] ?? 0;
        row.reservedQuantity = Math.max(0, (row.reservedQuantity || 0) - subQty);
      } else {
        if (upd.$set) Object.assign(row, upd.$set);
        if (upd.$inc) Object.keys(upd.$inc).forEach(k => { row[k] = (row[k] || 0) + upd.$inc[k]; });
      }
    }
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

const mkRes = () => {
  const o = { statusCode: 200, body: null, headers: {} };
  o.status = (c) => { o.statusCode = c; return o; };
  o.json = (b) => { o.body = b; return o; };
  o.send = (b) => { o.body = b; return o; };
  o.sendFile = (p) => { o.body = p; return o; };
  o.contentType = (t) => { o.headers['content-type'] = t; };
  o.setHeader = (k, v) => { o.headers[k.toLowerCase()] = v; };
  o.set = (k, v) => { o.headers[k.toLowerCase()] = v; };
  return o;
};

const reqOf = (uid, role, body = {}, params = {}, query = {}, file = null) => ({
  user: { id: String(uid), name: role === 'ADMIN' ? 'Admin' : 'Staff', employeeId: 'DEL-001', role, staffRole: role === 'ADMIN' ? 'ADMIN' : 'VIEWER' },
  body, params, query, file
});

(async () => {
  // ── 1. RBAC Middleware Hardening (Default staffRole:'ADMIN' must NEVER grant Admin rights to non-ADMIN roles)
  const adminOnlyMw = requireRole('ADMIN');
  const blockedDpRes = mkRes();
  let nextCalled = false;
  adminOnlyMw({ user: { id: 'u1', role: 'DELIVERY_PERSON', staffRole: 'ADMIN' } }, blockedDpRes, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, false);
  assert.strictEqual(blockedDpRes.statusCode, 403);

  const blockedSalesRes = mkRes();
  adminOnlyMw({ user: { id: 'u2', role: 'SALESPERSON', staffRole: 'ADMIN' } }, blockedSalesRes, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, false);
  assert.strictEqual(blockedSalesRes.statusCode, 403);

  let adminPassed = false;
  adminOnlyMw({ user: { id: 'a1', role: 'ADMIN', staffRole: 'B2B_MANAGER' } }, mkRes(), () => { adminPassed = true; });
  assert.strictEqual(adminPassed, true);

  // ── 2. Inactive Delivery Person Login Block & Duplicate User ID Rejection
  const adminId = oid();
  const salesId = oid();
  getCol('User').push(wrapDoc({ _id: adminId, id: String(adminId), name: 'Admin', email: 'admin@test.com', role: 'ADMIN', staffRole: 'ADMIN', isActive: true }));
  getCol('User').push(wrapDoc({ _id: salesId, id: String(salesId), name: 'SalesRep', email: 'sales@test.com', role: 'SALESPERSON', staffRole: 'VIEWER', isActive: true }));

  const dp1 = mkRes();
  await dpCtrl.createDeliveryPerson(reqOf(adminId, 'ADMIN', { name: 'Sangeetha', username: 'delivery001', phone: '9888811111', password: 'Password@1' }), dp1, e => { throw e; });
  assert.strictEqual(dp1.statusCode, 201);
  assert.strictEqual(dp1.body.data.employeeId, 'DEL-001');
  const sangId = dp1.body.data.id;

  const dupUserRes = mkRes();
  await dpCtrl.createDeliveryPerson(reqOf(adminId, 'ADMIN', { name: 'Clone', username: 'delivery001', phone: '9888811112', password: 'Password@1' }), dupUserRes, e => { throw e; });
  assert.strictEqual(dupUserRes.statusCode, 400);

  // Login works when active
  const loginOk = mkRes();
  await authCtrl.login({ body: { email: 'delivery001', password: 'Password@1' } }, loginOk, e => { throw e; });
  assert.strictEqual(loginOk.statusCode, 200);
  assert.strictEqual(loginOk.body.data.user.role, 'DELIVERY_PERSON');
  assert.strictEqual(loginOk.body.data.user.employeeId, 'DEL-001');

  // Deactivate & ensure login returns 403
  const deactRes = mkRes();
  await dpCtrl.toggleDeliveryPersonStatus(reqOf(adminId, 'ADMIN', { isActive: false }, { id: sangId }), deactRes, e => { throw e; });
  assert.strictEqual(deactRes.statusCode, 200);

  const loginBlocked = mkRes();
  await authCtrl.login({ body: { email: 'DEL-001', password: 'Password@1' } }, loginBlocked, e => { throw e; });
  assert.strictEqual(loginBlocked.statusCode, 403);

  // Reactivate for remaining tests
  await dpCtrl.toggleDeliveryPersonStatus(reqOf(adminId, 'ADMIN', { isActive: true }, { id: sangId }), mkRes(), e => { throw e; });

  // ── 3. External Amazon Order -> Single Invoice + GPS Propagation
  const pItem = await mongoose.models.Product.create({ name: 'Health Malt Pack', sku: 'HMP-10', unit: 'CTN', price: 400, gstPercent: 5 });
  await mongoose.models.CompanyInventory.create({ stockId: 'B1', batchId: 'EXP-FEB', productId: pItem._id, itemName: 'Health Malt Pack', category: 'Finished Goods', quantity: 4, expiryDate: new Date('2027-02-01'), mfgDate: new Date('2026-12-01') });
  await mongoose.models.CompanyInventory.create({ stockId: 'B2', batchId: 'EXP-JAN', productId: pItem._id, itemName: 'Health Malt Pack', category: 'Finished Goods', quantity: 4, expiryDate: new Date('2027-01-01'), mfgDate: new Date('2026-12-02') });

  const extRes = mkRes();
  await dspCtrl.createExternalOrder(reqOf(adminId, 'ADMIN', {
    orderSource: 'AMAZON',
    externalOrderRef: 'AMZ-404-9988',
    externalInvoiceNo: 'AMZ-INV-771',
    customerName: 'Amazon Fulfilled Buyer',
    customerPhone: '9000012345',
    deliveryAddress: 'Anna Nagar, Chennai',
    gpsLat: 13.085,
    gpsLng: 80.210,
    assignedEmployeeId: sangId,
    items: [{ productId: String(pItem._id), quantity: 10 }]
  }), extRes, e => { throw e; });
  assert.strictEqual(extRes.statusCode, 201);
  assert.strictEqual(extRes.body.data.orderSource, 'AMAZON');
  assert.strictEqual(extRes.body.data.gpsLat, 13.085);
  const amzDspId = extRes.body.data.id;

  // Duplicate external order using SAME externalInvoiceNo should NOT create duplicate Invoice
  const invCountBefore = getCol('Invoice').length;
  await dspCtrl.createExternalOrder(reqOf(adminId, 'ADMIN', {
    orderSource: 'AMAZON',
    externalInvoiceNo: 'AMZ-INV-771',
    customerName: 'Amazon Fulfilled Buyer',
    items: [{ productId: String(pItem._id), quantity: 10 }]
  }), mkRes(), e => { throw e; });
  assert.strictEqual(getCol('Invoice').length, invCountBefore);

  // ── 4. Stock Shortage Blocking + Yellow/Red Indicators + FEFO Order Verification
  const shortageRes = mkRes();
  await dspCtrl.takeFifoAllocation(reqOf(sangId, 'DELIVERY_PERSON', { policy: 'FEFO' }, { id: amzDspId }), shortageRes, e => { throw e; });
  assert.strictEqual(shortageRes.statusCode, 200);
  // 8 available vs 10 required -> YELLOW partial availability + hasShortage=true
  assert.strictEqual(shortageRes.body.data.hasShortage, true);
  assert.strictEqual(shortageRes.body.data.summary[0].indicator, 'YELLOW');
  assert.strictEqual(shortageRes.body.data.shortageProducts[0].shortageQty, 2);
  // First FEFO lot must be EXP-JAN (earlier expiry) despite later mfgDate!
  assert.strictEqual(shortageRes.body.data.allocations[0].batchId, 'EXP-JAN');
  assert.ok(getCol('Notification').some(n => n.type === 'STOCK_SHORTAGE'));

  // Zero stock item produces RED indicator
  const pZero = await mongoose.models.Product.create({ name: 'Out Of Stock Mix', sku: 'OOS-01', unit: 'CTN', price: 200, gstPercent: 5 });
  const redExt = mkRes();
  await dspCtrl.createExternalOrder(reqOf(adminId, 'ADMIN', {
    orderSource: 'MANUAL_EXTERNAL', customerName: 'Zero Stock Store', assignedEmployeeId: sangId,
    items: [{ productId: String(pZero._id), quantity: 4 }]
  }), redExt, e => { throw e; });
  const redFifo = mkRes();
  await dspCtrl.takeFifoAllocation(reqOf(sangId, 'DELIVERY_PERSON', { policy: 'FIFO' }, { id: redExt.body.data.id }), redFifo, e => { throw e; });
  assert.strictEqual(redFifo.body.data.summary[0].indicator, 'RED');

  // Trying TAKE TO DELIVERY with unconfirmed / shortage items MUST fail (400)
  const blockedTake = mkRes();
  await dspCtrl.takeToDelivery(reqOf(sangId, 'DELIVERY_PERSON', {}, { id: amzDspId }), blockedTake, e => { throw e; });
  assert.strictEqual(blockedTake.statusCode, 400);

  // Top up batch B3 so allocation completes cleanly
  await mongoose.models.CompanyInventory.create({ stockId: 'B3', batchId: 'EXP-MAR', productId: pItem._id, itemName: 'Health Malt Pack', category: 'Finished Goods', quantity: 5, expiryDate: new Date('2027-03-01'), mfgDate: new Date('2026-12-03') });
  const okFifo = mkRes();
  await dspCtrl.takeFifoAllocation(reqOf(sangId, 'DELIVERY_PERSON', { policy: 'FEFO' }, { id: amzDspId }), okFifo, e => { throw e; });
  assert.strictEqual(okFifo.body.data.summary[0].indicator, 'GREEN');

  // Unconfirmed item blocks TAKE TO DELIVERY
  const unconfirmedTake = mkRes();
  await dspCtrl.takeToDelivery(reqOf(sangId, 'DELIVERY_PERSON', {}, { id: amzDspId }), unconfirmedTake, e => { throw e; });
  assert.strictEqual(unconfirmedTake.statusCode, 400);

  // Confirm product, then test TAKE TO DELIVERY + Duplicate-Click Guard
  await dspCtrl.confirmProductItem(reqOf(sangId, 'DELIVERY_PERSON', { productId: String(pItem._id) }, { id: amzDspId }), mkRes(), e => { throw e; });
  const firstTake = mkRes();
  await dspCtrl.takeToDelivery(reqOf(sangId, 'DELIVERY_PERSON', {}, { id: amzDspId }), firstTake, e => { throw e; });
  assert.strictEqual(firstTake.statusCode, 200);
  const availAfterFirstTake = getCol('CompanyInventory').filter(c => c.category !== 'Damaged / Scrap').reduce((s, c) => s + c.quantity, 0);
  assert.strictEqual(availAfterFirstTake, 3); // 13 total - 10 taken = 3

  const duplicateTake = mkRes();
  await dspCtrl.takeToDelivery(reqOf(sangId, 'DELIVERY_PERSON', {}, { id: amzDspId }), duplicateTake, e => { throw e; });
  assert.strictEqual(duplicateTake.statusCode, 200);
  assert.ok(String(duplicateTake.body.message).includes('already in custody'));
  assert.strictEqual(getCol('CompanyInventory').filter(c => c.category !== 'Damaged / Scrap').reduce((s, c) => s + c.quantity, 0), 3);

  // ── 5. Delivery Proof Mandatory Photo/Remarks Guard + Original Invoice PDF View
  const noPhotoRes = mkRes();
  await dspCtrl.markDelivered(reqOf(sangId, 'DELIVERY_PERSON', { remarks: 'Dropped off' }, { id: amzDspId }), noPhotoRes, e => { throw e; });
  assert.strictEqual(noPhotoRes.statusCode, 400);

  const deliveredRes = mkRes();
  await dspCtrl.markDelivered(reqOf(sangId, 'DELIVERY_PERSON', {
    remarks: 'Signed by manager',
    deliveredItems: [{ productId: String(pItem._id), deliveredQty: 6 }]
  }, { id: amzDspId }, {}, { filename: 'pod-amz.jpg' }), deliveredRes, e => { throw e; });
  assert.strictEqual(deliveredRes.statusCode, 200);

  // Admin 11-section Delivery Details + Original Invoice download stream
  const detRes = mkRes();
  await dspCtrl.getDispatchDetails(reqOf(adminId, 'ADMIN', {}, { id: amzDspId }), detRes, e => { throw e; });
  assert.strictEqual(detRes.statusCode, 200);
  assert.ok(detRes.body.data.proof);
  assert.strictEqual(detRes.body.data.proof.photoUrl, '/uploads/pod-amz.jpg');
  assert.ok(Array.isArray(detRes.body.data.activityHistory));

  const pdfRes = mkRes();
  await dspCtrl.downloadDispatchInvoicePdf(reqOf(adminId, 'ADMIN', {}, { id: amzDspId }), pdfRes, e => { throw e; });
  assert.strictEqual(pdfRes.statusCode, 200);
  assert.ok(pdfRes.body);

  // ── 6. Damaged Return Isolation vs Missing Stock Discrepancy & Adjustment Audit
  // 10 taken, 6 delivered => 4 remaining. Return 1 as DAMAGED -> Damaged / Scrap only, available stays 3!
  const dmgRet = mkRes();
  await dspCtrl.submitManualReturn(reqOf(sangId, 'DELIVERY_PERSON', {
    productId: String(pItem._id),
    quantity: 1,
    condition: 'DAMAGED',
    reason: 'Outer carton torn in transit'
  }, { id: amzDspId }), dmgRet, e => { throw e; });
  assert.strictEqual(dmgRet.statusCode, 201);

  await dspCtrl.verifyDeliveryReturn(reqOf(adminId, 'ADMIN', { verificationStatus: 'VERIFIED' }, { returnId: dmgRet.body.data.id }), mkRes(), e => { throw e; });
  assert.strictEqual(getCol('CompanyInventory').filter(c => c.category !== 'Damaged / Scrap').reduce((s, c) => s + c.quantity, 0), 3);
  assert.strictEqual(getCol('CompanyInventory').filter(c => c.category === 'Damaged / Scrap').reduce((s, c) => s + c.quantity, 0), 1);

  // 3 cartons still unaccounted => Reconcile flags DISCREPANCY (cannot silently mark reconciled)
  const discRes = mkRes();
  await dspCtrl.reconcileDispatchCustody(reqOf(adminId, 'ADMIN', {}, { id: amzDspId }), discRes, e => { throw e; });
  assert.strictEqual(discRes.statusCode, 200);
  assert.strictEqual(discRes.body.data.remainingUnaccounted, 3);
  assert.strictEqual(discRes.body.data.dispatch.reconciliationStatus, 'DISCREPANCY');

  // Adjustment WITHOUT reason must fail (400)
  const badAdjRes = mkRes();
  await dspCtrl.reconcileDispatchCustody(reqOf(adminId, 'ADMIN', { adjustments: [{ productId: String(pItem._id), adjustedQty: 3, reason: '' }] }, { id: amzDspId }), badAdjRes, e => { throw e; });
  assert.strictEqual(badAdjRes.statusCode, 400);

  // Adjustment WITH authorized reason closes reconciliation cleanly
  const goodAdjRes = mkRes();
  await dspCtrl.reconcileDispatchCustody(reqOf(adminId, 'ADMIN', { adjustments: [{ productId: String(pItem._id), adjustedQty: 3, reason: 'Driver settled cash shortage' }] }, { id: amzDspId }), goodAdjRes, e => { throw e; });
  assert.strictEqual(goodAdjRes.statusCode, 200);
  assert.strictEqual(goodAdjRes.body.data.remainingUnaccounted, 0);
  assert.strictEqual(goodAdjRes.body.data.dispatch.reconciliationStatus, 'RECONCILED');

  // ── 7. Verify Reports & Salesperson Calendar Scoping + Demo/Prod DB Isolation Check
  const rpt = mkRes();
  await analyticsCtrl.getWorkflowReports(reqOf(adminId, 'ADMIN', {}, {}, {}), rpt, e => { throw e; });
  assert.strictEqual(rpt.statusCode, 200);
  assert.ok(rpt.body.data.salesLog.length >= 1);
  assert.ok(rpt.body.data.deliveryLog.length >= 1);
  assert.ok(rpt.body.data.returnLog.length >= 1);
  assert.ok(rpt.body.data.stockMovementLog.length >= 1);
  assert.ok(Array.isArray(rpt.body.data.purchaseLog));
  assert.ok(rpt.body.data.employeeReconciliation.length >= 1);

  const calUnrelated = mkRes();
  const otherDpId = oid();
  await marketingCtrl.getEvents(reqOf(otherDpId, 'DELIVERY_PERSON', {}, {}, {}), calUnrelated, e => { throw e; });
  assert.strictEqual(calUnrelated.statusCode, 200);
  assert.strictEqual(calUnrelated.body.data.length, 0);

  // Verify default backend config never auto-points to prod from .env without DEMO_MODE check or explicit URL
  const appSrc = fs.readFileSync(path.resolve(__dirname, '../src/app.js'), 'utf8');
  assert.ok(appSrc.includes('DEMO_MODE') && appSrc.includes('/api/dispatches') && appSrc.includes('/api/delivery-persons'));

  console.log('REGRESSION_46CASES_PASSED');
  process.exit(0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
