// tests/salesFollowUpE2E.test.js — Complete End-to-End Sales Module Follow-Up Lifecycle Tests
const assert = require('assert');
const mongoose = require('mongoose');
mongoose.connect = async () => mongoose.connection;

require('../src/config/database');
const fsCtrl = require('../src/modules/field-sales/field-sales.controller');

const db = new Map();
const getCol = (name) => {
  if (!db.has(name)) db.set(name, []);
  return db.get(name);
};
const oid = () => new mongoose.Types.ObjectId();

const toComparable = (v) => (v instanceof Date ? v.getTime() : v);

const matchQuery = (doc, q = {}) => {
  for (const k of Object.keys(q)) {
    const v = q[k];
    if (k === '$or') {
      if (!v.some(sub => matchQuery(doc, sub))) return false;
    } else if (k === '$and') {
      if (!v.every(sub => matchQuery(doc, sub))) return false;
    } else if (v instanceof RegExp) {
      if (!v.test(String(doc[k] || ''))) return false;
    } else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof mongoose.Types.ObjectId) && !(v instanceof Date)) {
      const rawVal = doc[k];
      const val = toComparable(rawVal);
      if (v.$in && !v.$in.map(String).includes(String(rawVal))) return false;
      if (v.$nin && v.$nin.map(String).includes(String(rawVal))) return false;
      if (v.$ne !== undefined && String(rawVal) === String(v.$ne)) return false;
      if (v.$gte !== undefined && (val === undefined || val === null || val < toComparable(v.$gte))) return false;
      if (v.$lte !== undefined && (val === undefined || val === null || val > toComparable(v.$lte))) return false;
      if (v.$gt !== undefined && (val === undefined || val === null || !(val > toComparable(v.$gt)))) return false;
      if (v.$lt !== undefined && (val === undefined || val === null || !(val < toComparable(v.$lt)))) return false;
    } else {
      if (String(doc[k] ?? '') !== String(v ?? '')) return false;
    }
  }
  return true;
};

const validateAgainstSchema = (modelName, data) => {
  const Model = mongoose.models[modelName];
  if (!Model || !Model.schema || !Model.schema.obj) return;
  for (const [field, spec] of Object.entries(Model.schema.obj)) {
    if (spec && typeof spec === 'object' && Array.isArray(spec.enum) && data[field] !== undefined && data[field] !== null) {
      if (!spec.enum.includes(data[field])) {
        const err = new Error(`${modelName} validation failed: ${field}: \`${data[field]}\` is not a valid enum value (${spec.enum.join(', ')})`);
        err.name = 'ValidationError';
        throw err;
      }
    }
  }
};

const wrapDoc = (doc, modelName) => {
  doc.save = async () => {
    validateAgainstSchema(modelName, doc);
    doc.updatedAt = new Date();
    return doc;
  };
  doc.toObject = () => ({ ...doc });
  doc.toJSON = () => ({ ...doc });
  return doc;
};

const applyPopulate = (doc, pops = []) => {
  if (!doc || pops.length === 0) return doc;
  const copy = { ...doc };
  for (const { path } of pops) {
    const val = copy[path];
    if (!val) continue;
    const idStr = String(val._id || val);
    if (path === 'storeId') {
      const store = getCol('Store').find(s => String(s._id) === idStr);
      if (store) copy.storeId = { ...store };
    } else if (path === 'leadId') {
      const lead = getCol('Lead').find(l => String(l._id) === idStr);
      if (lead) copy.leadId = { ...lead };
    } else if (path === 'user') {
      const u = getCol('User').find(x => String(x._id) === idStr);
      if (u) copy.user = { ...u };
    }
  }
  return copy;
};

const makeChain = (rowsOrOne, modelName) => {
  let res = rowsOrOne;
  const pops = [];
  const finalize = () => {
    if (Array.isArray(res)) return res.map(d => applyPopulate(d, pops));
    return res ? applyPopulate(res, pops) : null;
  };
  const c = {
    select: () => c,
    sort: (s) => {
      if (Array.isArray(res) && s) {
        const keys = Object.keys(s);
        res = [...res].sort((a, b) => {
          for (const key of keys) {
            const dir = s[key];
            const av = toComparable(a[key] || 0);
            const bv = toComparable(b[key] || 0);
            if (av !== bv) return (av - bv) * dir;
          }
          return 0;
        });
      }
      return c;
    },
    limit: (n) => { if (Array.isArray(res)) res = res.slice(0, n); return c; },
    skip: (n) => { if (Array.isArray(res)) res = res.slice(n); return c; },
    populate: (path) => {
      if (typeof path === 'string') pops.push({ path });
      else if (path && path.path) pops.push({ path: path.path });
      return c;
    },
    lean: () => c,
    exec: async () => finalize(),
    then: (resolve, reject) => Promise.resolve(finalize()).then(resolve, reject),
    catch: (reject) => Promise.resolve(finalize()).catch(reject)
  };
  return c;
};

for (const name of Object.keys(mongoose.models)) {
  const M = mongoose.models[name];
  M.find = (q = {}) => makeChain(getCol(name).filter(d => matchQuery(d, q)).map(d => wrapDoc(d, name)), name);
  M.findOne = (q = {}) => {
    const found = getCol(name).find(d => matchQuery(d, q));
    return makeChain(found ? wrapDoc(found, name) : null, name);
  };
  M.findById = (id) => {
    const found = getCol(name).find(d => String(d._id) === String(id));
    return makeChain(found ? wrapDoc(found, name) : null, name);
  };
  M.countDocuments = async (q = {}) => getCol(name).filter(d => matchQuery(d, q)).length;
  M.aggregate = async () => [];
  M.updateMany = async () => ({ modifiedCount: 0 });
  M.deleteMany = async () => ({ deletedCount: 0 });
  M.create = async (data) => {
    const docData = {
      _id: oid(),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data
    };
    validateAgainstSchema(name, docData);
    const wrapped = wrapDoc(docData, name);
    getCol(name).push(wrapped);
    return wrapped;
  };
  M.findByIdAndUpdate = async (id, update) => {
    const col = getCol(name);
    const idx = col.findIndex(d => String(d._id) === String(id));
    if (idx === -1) return null;
    const patch = update.$set ? { ...update.$set } : { ...update };
    Object.assign(col[idx], patch, { updatedAt: new Date() });
    validateAgainstSchema(name, col[idx]);
    return wrapDoc(col[idx], name);
  };
  M.findOneAndUpdate = (q = {}, update = {}) => {
    const col = getCol(name);
    const idx = col.findIndex(d => matchQuery(d, q));
    if (idx === -1) return makeChain(null, name);
    const patch = update.$set ? { ...update.$set } : { ...update };
    Object.assign(col[idx], patch, { updatedAt: new Date() });
    return makeChain(wrapDoc(col[idx], name), name);
  };
  M.findByIdAndDelete = async (id) => {
    const col = getCol(name);
    const idx = col.findIndex(d => String(d._id) === String(id));
    if (idx === -1) return null;
    return col.splice(idx, 1)[0];
  };
}

const mockRes = () => {
  const out = { statusCode: 200, body: null };
  out.status = (c) => { out.statusCode = c; return out; };
  out.json = (d) => { out.body = d; return out; };
  return out;
};

const callCtrl = async (fn, req) => {
  const res = mockRes();
  let nextErr = null;
  await fn(req, res, (err) => { nextErr = err; });
  if (nextErr) throw nextErr;
  return res;
};

(async () => {
  db.clear();

  const repId = oid();
  const otherRepId = oid();
  const adminId = oid();
  const repUser = { id: String(repId), role: 'SALES', name: 'Ravi Sales', phone: '9876543210' };
  const otherRepUser = { id: String(otherRepId), role: 'SALES', name: 'Karthik Sales', phone: '9876500000' };

  getCol('User').push(
    { _id: repId, name: 'Ravi Sales', email: 'ravi@mansara.test', phone: '9876543210', role: 'SALES' },
    { _id: otherRepId, name: 'Karthik Sales', email: 'karthik@mansara.test', phone: '9876500000', role: 'SALES' },
    { _id: adminId, name: 'Admin', email: 'admin@mansara.test', role: 'ADMIN' }
  );

  const store1Id = oid();
  const store2Id = oid();
  getCol('Store').push(
    { _id: store1Id, name: 'Sri Murugan Mart', ownerName: 'Murugan', phone: '9000011111', city: 'Chennai', address: '12 Anna Salai', latitude: 13.08, longitude: 80.27 },
    { _id: store2Id, name: 'Lakshmi Super Market', ownerName: 'Lakshmi', phone: '9000022222', city: 'Tambaram', address: '45 GST Road', latitude: 12.92, longitude: 80.12 }
  );

  const today = new Date();
  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
  const in3Days = new Date(today.getTime() + 3 * 24 * 60 * 60 * 1000);
  const in5Days = new Date(today.getTime() + 5 * 24 * 60 * 60 * 1000);
  const in7Days = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);

  // 1. Validation: missing due date returns 400
  const rBad = await callCtrl(fsCtrl.createFollowUp, {
    user: repUser,
    body: { title: 'No date task' }
  });
  assert.strictEqual(rBad.statusCode, 400, 'Missing dueDate should return 400');

  // 2. Standalone FollowUp Creation with priority 'URGENT' (normalized to 'HIGH') & store contact auto-fill
  const r1 = await callCtrl(fsCtrl.createFollowUp, {
    user: repUser,
    body: {
      storeId: String(store1Id),
      title: 'Collect pending invoice payment',
      dueDate: yesterday.toISOString().split('T')[0],
      priority: 'URGENT',
      reason: 'PAYMENT_COLLECTION',
      notes: 'Cheque handover promised'
    }
  });
  assert.strictEqual(r1.statusCode, 201);
  assert.strictEqual(r1.body.data.priority, 'HIGH', 'URGENT must normalize to schema-valid HIGH');
  assert.strictEqual(r1.body.data.contactPerson, 'Murugan', 'contactPerson auto-filled from Store');
  assert.strictEqual(r1.body.data.phone, '9000011111', 'phone auto-filled from Store');
  assert.strictEqual(r1.body.data.storeId.name, 'Sri Murugan Mart', 'storeId populated on create');

  // 3. Stock Sold FollowUp (free-text reason + revisitDate fallback)
  const r2 = await callCtrl(fsCtrl.createFollowUp, {
    user: repUser,
    body: {
      storeId: String(store2Id),
      revisitDate: in3Days.toISOString().split('T')[0],
      reason: 'Product sold from stock follow-up: Ragi Choco Malt (12 units)',
      notes: 'Shelf empty, wants restock bill'
    }
  });
  assert.strictEqual(r2.statusCode, 201, 'Stock sold follow-up payload must succeed without 400/ValidationError');
  assert.strictEqual(r2.body.data.reason, 'ORDER_BOOKING', 'Free-text sold/stock reason must map to ORDER_BOOKING enum');

  // 4. Initial Visit Report FOLLOWUP -> Visit update + FollowUp creation + Same-day Dedup
  const visit1 = await mongoose.models.Visit.create({
    salespersonId: repId,
    storeId: store1Id,
    visitorName: 'Ravi Sales',
    purpose: 'Initial Visit',
    status: 'IN_PROGRESS',
    checkInTime: new Date()
  });
  const rInit1 = await callCtrl(fsCtrl.saveInitialVisitReport, {
    user: repUser,
    body: {
      storeId: String(store1Id),
      visitId: String(visit1._id),
      description: 'Met owner, sample packs left',
      orderDecision: 'FOLLOWUP',
      followUpDate: in5Days.toISOString().split('T')[0],
      followUpReason: 'Requested product samples review with head chef'
    }
  });
  assert.strictEqual(rInit1.statusCode, 200);
  assert.ok(rInit1.body.data.followUp, 'Initial visit FOLLOWUP must create a FollowUp record');
  const firstInitId = String(rInit1.body.data.followUp._id);

  // Re-saving Initial Visit Follow-Up for same store + same date deduplicates instead of creating duplicate
  const rInit2 = await callCtrl(fsCtrl.saveInitialVisitReport, {
    user: repUser,
    body: {
      storeId: String(store1Id),
      visitId: String(visit1._id),
      description: 'Updated notes after tasting',
      orderDecision: 'FOLLOWUP',
      followUpDate: in5Days.toISOString().split('T')[0],
      followUpReason: 'Owner requested revisit to finalize purchase quantities'
    }
  });
  assert.strictEqual(String(rInit2.body.data.followUp._id), firstInitId, 'Same-day Initial Visit follow-up must update rather than duplicate');

  // 5. Visit Check-Out with revisitDate auto-creates FollowUp when none exists, and deduplicates if already created
  const visit2 = await mongoose.models.Visit.create({
    salespersonId: repId,
    storeId: store2Id,
    visitorName: 'Ravi Sales',
    purpose: 'Order Discussion',
    status: 'IN_PROGRESS',
    checkInTime: new Date()
  });
  const rCheckout = await callCtrl(fsCtrl.checkOutVisit, {
    user: repUser,
    params: { id: String(visit2._id) },
    body: {
      outcome: 'Need final PO next week',
      revisitDate: in7Days.toISOString().split('T')[0],
      remarks: 'Revisit scheduled via checkout modal'
    }
  });
  assert.strictEqual(rCheckout.statusCode, 200);
  const autoCheckoutFu = getCol('FollowUp').find(f => String(f.storeId) === String(store2Id) && new Date(f.dueDate).toISOString().split('T')[0] === in7Days.toISOString().split('T')[0]);
  assert.ok(autoCheckoutFu, 'checkOutVisit with revisitDate must auto-create FollowUp task');

  // Calling checkOutVisit on another visit with same store & revisitDate must deduplicate
  const visit2b = await mongoose.models.Visit.create({
    salespersonId: repId,
    storeId: store2Id,
    visitorName: 'Ravi Sales',
    purpose: 'Initial Visit',
    status: 'IN_PROGRESS',
    checkInTime: new Date()
  });
  const beforeCount = getCol('FollowUp').length;
  await callCtrl(fsCtrl.checkOutVisit, {
    user: repUser,
    params: { id: String(visit2b._id) },
    body: {
      outcome: 'Initial Visit: Follow-up Scheduled',
      revisitDate: in7Days.toISOString().split('T')[0]
    }
  });
  assert.strictEqual(getCol('FollowUp').length, beforeCount, 'checkOutVisit must not duplicate existing same-day store FollowUp');

  // 6. Offline Sync Follow-Ups
  const rSync = await callCtrl(fsCtrl.syncOfflineData, {
    user: repUser,
    body: {
      followUps: [
        {
          storeId: String(store1Id),
          title: 'Offline payment reminder',
          dueDate: today.toISOString(),
          priority: 'URGENT',
          reason: 'Credit balance due tomorrow'
        }
      ]
    }
  });
  assert.strictEqual(rSync.statusCode, 200);
  assert.strictEqual(rSync.body.data.followUpsSynced, 1);

  // Total FollowUps now: 5 (r1 yesterday, rSync today, r2 +3d, rInit +5d, autoCheckoutFu +7d)
  const rAll = await callCtrl(fsCtrl.getFollowUps, { user: repUser, query: {} });
  assert.strictEqual(rAll.body.data.length, 5, 'Should return all 5 follow-ups');
  // Verify ascending dueDate sort
  for (let i = 1; i < rAll.body.data.length; i++) {
    assert.ok(new Date(rAll.body.data[i - 1].dueDate) <= new Date(rAll.body.data[i].dueDate), 'Follow-ups must be sorted ascending by dueDate');
  }

  // Overdue filter
  const rOverdue = await callCtrl(fsCtrl.getFollowUps, { user: repUser, query: { status: 'OVERDUE' } });
  assert.strictEqual(rOverdue.body.data.length, 1, 'Should detect exactly 1 overdue follow-up');
  assert.strictEqual(rOverdue.body.data[0].title, 'Collect pending invoice payment');

  // Store filter
  const rStore2 = await callCtrl(fsCtrl.getFollowUps, { user: repUser, query: { storeId: String(store2Id) } });
  assert.strictEqual(rStore2.body.data.length, 2, 'Store 2 should have 2 follow-ups');

  // 7. Dashboard Stats & Today's To-Do
  const rStats = await callCtrl(fsCtrl.getDashboardStats, { user: repUser, query: {} });
  assert.strictEqual(rStats.body.data.pendingFollowUpsCount, 5, 'Dashboard pendingFollowUpsCount must reflect all 5 active PENDING follow-ups');
  assert.strictEqual(rStats.body.data.dueTodayFollowUpsCount, 2, 'Dashboard dueTodayFollowUpsCount must reflect yesterday + today (2)');

  const rAdminDossier = await callCtrl(fsCtrl.getAdminSalespersonDetails, {
    user: { id: String(adminId), role: 'ADMIN' },
    params: { id: String(repId) },
    query: {}
  });
  const todoFollowUps = rAdminDossier.body.data.todayToDo.filter(t => t.type === 'FOLLOW_UP');
  assert.strictEqual(todoFollowUps.length, 5);
  assert.strictEqual(todoFollowUps[0].title, 'Collect pending invoice payment', 'To-Do must preserve follow-up title and dueDate sort order');
  assert.ok(todoFollowUps[0].dueDate, 'To-Do follow-up must include dueDate');

  // 8. Reschedule (updateFollowUp), Authorization checks, Complete & DAR, Delete
  const targetId = String(r1.body.data._id);
  const rEdit = await callCtrl(fsCtrl.updateFollowUp, {
    user: repUser,
    params: { id: targetId },
    body: { dueDate: today.toISOString().split('T')[0], priority: 'MEDIUM', notes: 'Rescheduled to today' }
  });
  assert.strictEqual(rEdit.statusCode, 200);
  assert.strictEqual(rEdit.body.data.priority, 'MEDIUM');

  // Other rep cannot complete someone else's follow-up
  const rForbidden = await callCtrl(fsCtrl.completeFollowUp, {
    user: otherRepUser,
    params: { id: targetId },
    body: { outcomeRemarks: 'Unauthorized try' }
  });
  assert.strictEqual(rForbidden.statusCode, 403, 'Non-owner SALES user must receive 403');

  // Non-existent ID returns 404
  const rNotFound = await callCtrl(fsCtrl.completeFollowUp, {
    user: repUser,
    params: { id: String(oid()) },
    body: { outcomeRemarks: 'Missing' }
  });
  assert.strictEqual(rNotFound.statusCode, 404, 'Missing follow-up ID must receive 404');

  // Owner completes task
  const rComplete = await callCtrl(fsCtrl.completeFollowUp, {
    user: repUser,
    params: { id: targetId },
    body: { outcomeRemarks: 'Collected Rs 12,500 cheque' }
  });
  assert.strictEqual(rComplete.statusCode, 200);
  assert.strictEqual(rComplete.body.data.status, 'COMPLETED');
  assert.strictEqual(rComplete.body.data.outcomeRemarks, 'Collected Rs 12,500 cheque');

  // Pending count drops to 4, Completed filter returns 1
  const rStatsAfter = await callCtrl(fsCtrl.getDashboardStats, { user: repUser, query: {} });
  assert.strictEqual(rStatsAfter.body.data.pendingFollowUpsCount, 4);
  const rCompletedList = await callCtrl(fsCtrl.getFollowUps, { user: repUser, query: { status: 'COMPLETED' } });
  assert.strictEqual(rCompletedList.body.data.length, 1);

  // DAR reflects completed follow-up today
  const rDar = await callCtrl(fsCtrl.getDailyActivityReport, { user: repUser, query: {} });
  assert.strictEqual(rDar.body.data.kpis.followUpsCompleted, 1, 'DAR must count follow-ups completed today');

  // Delete one pending follow-up
  const delId = String(r2.body.data._id);
  const rDel = await callCtrl(fsCtrl.deleteFollowUp, { user: repUser, params: { id: delId } });
  assert.strictEqual(rDel.statusCode, 200);
  const rAfterDel = await callCtrl(fsCtrl.getFollowUps, { user: repUser, query: { status: 'PENDING' } });
  assert.strictEqual(rAfterDel.body.data.length, 3);

  console.log('SALES_FOLLOWUP_E2E_PASSED (8/8 scenarios verified)');
  process.exit(0);
})().catch((err) => {
  console.error('SALES_FOLLOWUP_E2E_FAILED:', err);
  process.exit(1);
});
