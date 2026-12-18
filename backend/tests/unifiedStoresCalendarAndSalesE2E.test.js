// tests/unifiedStoresCalendarAndSalesE2E.test.js — End-to-End Tests for Unified Stores, Unverified GPS Capture, Calendar Sync, Beat-Visit Link & Competitor Intel
const assert = require('assert');
const mongoose = require('mongoose');
mongoose.connect = async () => mongoose.connection;

require('../src/config/database');
const storesCtrl = require('../src/modules/stores/stores.controller');
const b2cCtrl = require('../src/modules/b2c-stores/b2c-stores.controller');
const fsCtrl = require('../src/modules/field-sales/field-sales.controller');
const marketingCtrl = require('../src/modules/marketing/marketing.controller');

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
      if (v.$ne !== undefined) {
        if (v.$ne === null && (rawVal === null || rawVal === undefined)) return false;
        if (v.$ne !== null && String(rawVal) === String(v.$ne)) return false;
      }
      if (v.$gte !== undefined && (val === undefined || val === null || val < toComparable(v.$gte))) return false;
      if (v.$lte !== undefined && (val === undefined || val === null || val > toComparable(v.$lte))) return false;
      if (v.$gt !== undefined && (val === undefined || val === null || !(val > toComparable(v.$gt)))) return false;
      if (v.$lt !== undefined && (val === undefined || val === null || !(val < toComparable(v.$lt)))) return false;
      if (v.$regex && !new RegExp(v.$regex, v.$options || '').test(String(rawVal ?? ''))) return false;
    } else {
      if (v === null) {
        if (doc[k] !== null && doc[k] !== undefined) return false;
      } else if (String(doc[k] ?? '') !== String(v ?? '')) {
        return false;
      }
    }
  }
  return true;
};

const wrapDoc = (doc) => {
  const out = doc;
  out.id = out.id || String(out._id);
  out.save = async () => { out.updatedAt = new Date(); return out; };
  out.toObject = () => ({ ...out });
  out.toJSON = () => ({ ...out });
  return out;
};

const applyPopulate = (doc, pops = []) => {
  if (!doc || pops.length === 0) return doc;
  const copy = { ...doc };
  for (const { path } of pops) {
    const val = copy[path];
    if (!val) continue;
    const idStr = String(val._id || val);
    if (path === 'storeId') {
      const st = getCol('Store').find(s => String(s._id) === idStr);
      if (st) copy.storeId = { ...st };
    } else if (path === 'salespersonId' || path === 'locationCapturedBy' || path === 'createdBy' || path === 'assignedUserIds') {
      const u = getCol('User').find(x => String(x._id) === idStr);
      if (u) copy[path] = { ...u };
    } else if (path === 'dealerId') {
      const d = getCol('Dealer').find(x => String(x._id) === idStr);
      if (d) copy.dealerId = { ...d };
    } else if (path === 'beatId') {
      const b = getCol('Beat').find(x => String(x._id) === idStr);
      if (b) copy.beatId = { ...b };
    }
  }
  return copy;
};

const makeChain = (rowsOrOne) => {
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
        const key = Object.keys(s)[0];
        const dir = s[key];
        res = [...res].sort((a, b) => ((toComparable(a[key] || 0) - toComparable(b[key] || 0)) || 0) * dir);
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
  M.updateMany = async (q = {}, update = {}) => {
    const col = getCol(name);
    let modified = 0;
    const patch = update.$set ? { ...update.$set } : { ...update };
    for (const d of col) {
      if (matchQuery(d, q)) {
        Object.assign(d, patch, { updatedAt: new Date() });
        modified++;
      }
    }
    return { modifiedCount: modified };
  };
  M.create = async (data) => {
    const docData = wrapDoc({
      _id: oid(),
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data
    });
    getCol(name).push(docData);
    return docData;
  };
  M.findByIdAndUpdate = async (id, update) => {
    const col = getCol(name);
    const idx = col.findIndex(d => String(d._id) === String(id));
    if (idx === -1) return null;
    const patch = update.$set ? { ...update.$set } : { ...update };
    Object.assign(col[idx], patch, { updatedAt: new Date() });
    return wrapDoc(col[idx]);
  };
}

const mockRes = () => {
  const out = { statusCode: 200, body: null, headers: {} };
  out.set = (k, v) => { out.headers[k] = v; return out; };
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

  const adminId = oid();
  const repId = oid();
  const adminUser = { id: String(adminId), role: 'ADMIN', staffRole: 'ADMIN', name: 'Super Admin' };
  const repUser = { id: String(repId), role: 'SALESPERSON', name: 'Dinesh Rep', phone: '9876543210' };

  getCol('User').push(
    { _id: adminId, name: 'Super Admin', email: 'admin@mansara.test', role: 'ADMIN' },
    { _id: repId, name: 'Dinesh Rep', email: 'dinesh@mansara.test', role: 'SALESPERSON', phone: '9876543210' }
  );

  // Seed 30 stores including billed/unverified, duplicate numbered names, and individual bill entries
  const unverifiedStoreId = oid();
  const duplicateStore1Id = oid();
  const duplicateStore2Id = oid();
  const individualBillId = oid();
  const revisitOnlyStoreId = oid();
  const beatId = oid();

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const dayAfter = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

  getCol('Store').push(
    {
      _id: unverifiedStoreId,
      name: 'Elahi Super Market',
      address: 'Not provided',
      phone: '9840000000',
      classification: 'RETAIL',
      isActive: true,
      isLocationVerified: false,
      locationStatus: 'PENDING_COORDINATES',
      primaryBeatId: beatId,
      createdAt: new Date()
    },
    {
      _id: duplicateStore1Id,
      name: 'Sai Maharaja Super Market 1',
      address: '10 Main Road, Chennai',
      city: 'Chennai',
      phone: '9111122222',
      classification: 'RETAIL',
      isActive: true,
      isLocationVerified: true,
      locationStatus: 'VERIFIED',
      latitude: 13.08,
      longitude: 80.27,
      revisitDate: tomorrow,
      locationCapturedBy: repId,
      createdAt: new Date()
    },
    {
      _id: duplicateStore2Id,
      name: 'Sai Maharaja Super Market 2',
      address: '10 Main Road, Chennai',
      city: 'Chennai',
      phone: '9111122222',
      classification: 'RETAIL',
      isActive: true,
      isLocationVerified: false,
      locationStatus: 'PENDING_COORDINATES',
      createdAt: new Date()
    },
    {
      _id: individualBillId,
      name: 'Anusiya Bharath Gajendran',
      address: 'Residence Street',
      phone: '9222233333',
      classification: 'RETAIL',
      isActive: true,
      createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000)
    },
    {
      _id: revisitOnlyStoreId,
      name: 'Hanifa Traders',
      address: 'Pondicherry Road',
      city: 'Pondicherry',
      phone: '9333344444',
      classification: 'KIRANA',
      isActive: true,
      revisitDate: dayAfter,
      locationCapturedBy: repId,
      createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
    }
  );

  // Add 26 extra active stores (>25 total) to test B2C limit >= 500
  for (let i = 1; i <= 26; i++) {
    getCol('Store').push({
      _id: oid(),
      name: `Additional Mart ${i}`,
      address: `${i} Market St`,
      classification: 'RETAIL',
      isActive: true,
      dealerId: null,
      createdAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000)
    });
  }

  getCol('Beat').push({
    _id: beatId,
    name: 'Chennai South Beat',
    beatCode: 'CH-S1',
    territory: 'Chennai',
    stores: [unverifiedStoreId, duplicateStore1Id]
  });

  // 1. Unified Stores + B2C limit removal + Duplicate Detection + Bulk Reclassify
  const rB2C = await callCtrl(b2cCtrl.getAllB2CStores, { user: adminUser, query: {} });
  assert.ok(rB2C.body.data.length > 25, `B2C store query should not cap at 25 (got ${rB2C.body.data.length})`);

  const rDups = await callCtrl(storesCtrl.getDuplicateStores, { user: adminUser, query: {} });
  const saiGroup = rDups.body.data.find(g => g.stores.some(s => /Sai Maharaja/i.test(s.name)));
  assert.ok(saiGroup && saiGroup.stores.length === 2, 'Duplicate scanner must detect "Sai Maharaja Super Market 1 & 2"');

  const rReclass = await callCtrl(storesCtrl.bulkReclassifyStores, {
    user: adminUser,
    body: { storeIds: [String(individualBillId)], classification: 'D2C' }
  });
  assert.strictEqual(rReclass.statusCode, 200);
  const reclassifiedDoc = getCol('Store').find(s => String(s._id) === String(individualBillId));
  assert.strictEqual(reclassifiedDoc.classification, 'D2C', 'Individual bill record must be reclassified to D2C');

  const rAdminStores = await callCtrl(storesCtrl.getDealerStores, { user: adminUser, query: {} });
  const elahiEnriched = rAdminStores.body.data.find(s => String(s.id) === String(unverifiedStoreId));
  assert.strictEqual(elahiEnriched.beatName, 'Chennai South Beat', 'Unified store directory must enrich beatName');

  // 2. Field Sales Shops + Anti-Duplicate Registration + Live GPS Verification of Unverified Store
  const rShops = await callCtrl(fsCtrl.getShops, { user: repUser, query: {} });
  assert.ok(!rShops.body.data.some(s => String(s._id) === String(individualBillId)), 'Default field shops list must exclude D2C individual bill records');
  assert.ok(rShops.body.data.some(s => String(s._id) === String(unverifiedStoreId)), 'Field shops list must expose unverified/billed outlets for GPS capture');

  // Duplicate check on Sai Maharaja variation
  const rDupReg = await callCtrl(fsCtrl.registerShopLead, {
    user: repUser,
    body: { name: 'Sai Maharaja 3', phone: '9111122222', address: '10 Main Road' }
  });
  assert.strictEqual(rDupReg.statusCode, 409, 'Registering numbered variation of existing store must return 409 with existingStore');
  assert.ok(rDupReg.body.existingStore, '409 response must return existingStore for instant GPS verification');

  // Verify GPS on unverified billed outlet (Elahi)
  const rVerify = await callCtrl(fsCtrl.verifyShopGps, {
    user: repUser,
    params: { id: String(unverifiedStoreId) },
    body: {
      latitude: 13.05,
      longitude: 80.25,
      address: '88 Mount Road, Chennai',
      city: 'Chennai',
      phone: '9444455555'
    }
  });
  assert.strictEqual(rVerify.statusCode, 200);
  assert.strictEqual(rVerify.body.data.isLocationVerified, true);
  assert.strictEqual(rVerify.body.data.locationStatus, 'VERIFIED');
  assert.strictEqual(rVerify.body.data.address, '88 Mount Road, Chennai', 'Placeholder "Not provided" address must be updated on GPS capture');
  assert.strictEqual(rVerify.body.data.phone, '9444455555', 'Placeholder phone must be updated on GPS capture');

  // 3. Calendar Sync: FollowUp + Store.revisitDate reflected & deduplicated in /api/marketing/events
  getCol('FollowUp').push({
    _id: oid(),
    salespersonId: repId,
    storeId: duplicateStore1Id,
    title: 'Sai Maharaja Revisit Order Booking',
    dueDate: tomorrow,
    reason: 'ORDER_BOOKING',
    priority: 'HIGH',
    status: 'PENDING',
    notes: 'Revisit scheduled via store visit'
  });

  const targetMonth = tomorrow.getMonth();
  const targetYear = tomorrow.getFullYear();
  const rCal = await callCtrl(marketingCtrl.getEvents, {
    user: repUser,
    query: { month: String(targetMonth), year: String(targetYear) }
  });
  const fuEvents = rCal.body.data.filter(e => e.eventType === 'FOLLOWUP_REVISIT');
  const storeRevisitEvents = rCal.body.data.filter(e => e.eventType === 'STORE_NEXT_VISIT');
  assert.strictEqual(fuEvents.length, 1, 'Calendar must include FollowUp dueDate item');
  // Duplicate revisitDate on duplicateStore1Id for the exact same tomorrow date should be deduplicated, leaving only revisitOnlyStoreId's dayAfter event!
  assert.ok(storeRevisitEvents.some(e => e.storeId === String(revisitOnlyStoreId)), 'Calendar must include Store.revisitDate events');
  assert.ok(!storeRevisitEvents.some(e => e.storeId === String(duplicateStore1Id)), 'Same-day FollowUp + Store.revisitDate must deduplicate cleanly on calendar');

  // 4. Beat Progress Linked into Admin Store Visits & Salesperson DAR
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  getCol('BeatSession').push({
    _id: oid(),
    beatId,
    salespersonId: repId,
    date: todayStr,
    status: 'IN_PROGRESS',
    plannedStops: [unverifiedStoreId, duplicateStore1Id],
    actualStops: [{ storeId: unverifiedStoreId, skipped: false }]
  });
  getCol('Visit').push({
    _id: oid(),
    salespersonId: repId,
    storeId: unverifiedStoreId,
    visitorName: 'Dinesh Rep',
    purpose: 'Order Booking',
    status: 'COMPLETED',
    checkInTime: new Date(),
    checkOutTime: new Date(),
    date: new Date(),
    verified: true,
    createdAt: new Date()
  });

  const rAdminVisits = await callCtrl(fsCtrl.getAdminTodayVisits, {
    user: adminUser,
    query: { date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) }
  });
  assert.ok(Array.isArray(rAdminVisits.body.data.beatSummaries) && rAdminVisits.body.data.beatSummaries.length === 1, 'Admin Today Visits must return beatSummaries');
  assert.strictEqual(rAdminVisits.body.data.beatSummaries[0].completedStops, 1);
  assert.strictEqual(rAdminVisits.body.data.beatSummaries[0].plannedStops, 2);
  assert.strictEqual(rAdminVisits.body.data.visits[0].beatName, 'Chennai South Beat', 'Visit row must include beatName');

  const rDar = await callCtrl(fsCtrl.getDailyActivityReport, { user: repUser, query: {} });
  assert.strictEqual(rDar.body.data.kpis.beatCompletedStops, 1);
  assert.strictEqual(rDar.body.data.kpis.beatPlannedStops, 2);

  // 5. Competitor Intel Salesperson Submit -> Admin Feed
  const rIntel = await callCtrl(fsCtrl.recordCompetitorIntel, {
    user: repUser,
    body: {
      storeId: String(unverifiedStoreId),
      storeName: 'Elahi Super Market',
      competitorBrand: 'Manna Foods',
      productName: 'Ragi Rich',
      packSize: '500g',
      mrp: 180,
      retailerPrice: 145,
      schemes: '10+1 free display scheme',
      customerFeedback: 'Fast moving in weekend'
    }
  });
  assert.strictEqual(rIntel.statusCode, 201);
  assert.strictEqual(getCol('CompetitorIntel').length, 1);

  console.log('UNIFIED_STORES_CALENDAR_SALES_E2E_PASSED (5/5 workstreams verified)');
  process.exit(0);
})().catch((err) => {
  console.error('UNIFIED_STORES_CALENDAR_SALES_E2E_FAILED:', err);
  process.exit(1);
});
