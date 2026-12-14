// tests/excel32_33_35.test.js — S.No 32 (Analytics Comments), S.No 33 (WIP Formula & Days Taken), S.No 35 (Salary Module)
const assert = require('assert');
const mongoose = require('mongoose');
mongoose.connect = async () => mongoose.connection;

require('../src/config/database');
const statsCtrl = require('../src/modules/stats/stats.controller');
const inventoryCtrl = require('../src/modules/inventory/inventory.controller');
const expenseCtrl = require('../src/modules/expense/expense.controller');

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
      if (v.$regex && !new RegExp(v.$regex, v.$options || '').test(String(docVal ?? ''))) return false;
    } else {
      if (String(doc[k] ?? '') !== String(v ?? '')) return false;
    }
  }
  return true;
};

const wrapDoc = (doc) => {
  doc.save = async () => doc;
  doc.toObject = () => ({ ...doc });
  doc.toJSON = () => ({ ...doc });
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
  M.updateMany = async () => ({ modifiedCount: 0 });
  M.deleteMany = async () => ({ deletedCount: 0 });
  M.findByIdAndUpdate = async (id, update) => {
    const idx = getCol(name).findIndex(d => String(d._id) === String(id));
    if (idx === -1) return null;
    const data = update.$set ? { ...update.$set } : { ...update };
    Object.assign(getCol(name)[idx], data, { updatedAt: new Date() });
    return wrapDoc(getCol(name)[idx]);
  };
  M.findOneAndUpdate = (q = {}, update = {}) => {
    const idx = getCol(name).findIndex(d => matchQuery(d, q));
    if (idx === -1) return makeChain(null);
    const data = update.$set ? { ...update.$set } : { ...update };
    Object.assign(getCol(name)[idx], data, { updatedAt: new Date() });
    return makeChain(wrapDoc(getCol(name)[idx]));
  };
  M.findByIdAndDelete = async (id) => {
    const col = getCol(name);
    const idx = col.findIndex(d => String(d._id) === String(id));
    if (idx === -1) return null;
    return col.splice(idx, 1)[0];
  };
  M.findOneAndDelete = async (q = {}) => {
    const col = getCol(name);
    const idx = col.findIndex(d => matchQuery(d, q));
    if (idx === -1) return null;
    return col.splice(idx, 1)[0];
  };
  M.create = async (data) => {
    const doc = wrapDoc({ _id: data._id || oid(), ...data, createdAt: data.createdAt || new Date(), updatedAt: new Date() });
    doc.id = String(doc._id);
    getCol(name).push(doc);
    return doc;
  };
}

const invoke = (fn, req) => new Promise((resolve, reject) => {
  const res = {
    statusCode: 200,
    status(c) { this.statusCode = c; return this; },
    json(body) { resolve({ status: this.statusCode, body }); }
  };
  Promise.resolve(fn(req, res, reject)).catch(reject);
});

async function run() {
  const adminUser = { id: String(oid()), name: 'Dinesh Admin', email: 'admin@mansara.com', role: 'ADMIN' };

  // ── TEST 1: S.No 32 Persistent E-Com Analytics Comments ──
  const blankRes = await invoke(statsCtrl.createAnalyticsComment, { user: adminUser, body: { text: '   ' } });
  assert.strictEqual(blankRes.status, 400);

  const c1 = await invoke(statsCtrl.createAnalyticsComment, {
    user: adminUser,
    body: { text: 'Diwali hamper revenue spiked 40%', category: 'REVENUE' }
  });
  assert.strictEqual(c1.status, 201);
  assert.strictEqual(c1.body.data.category, 'REVENUE');
  assert.strictEqual(c1.body.data.authorName, 'Dinesh Admin');

  const c2 = await invoke(statsCtrl.createAnalyticsComment, {
    user: adminUser,
    body: { text: 'Low turnover on 250g pack', category: 'PRODUCTS' }
  });
  assert.strictEqual(c2.status, 201);

  const revOnly = await invoke(statsCtrl.getAnalyticsComments, { user: adminUser, query: { category: 'REVENUE' } });
  assert.strictEqual(revOnly.body.data.length, 1);
  assert.strictEqual(revOnly.body.data[0].text, 'Diwali hamper revenue spiked 40%');

  const delRes = await invoke(statsCtrl.deleteAnalyticsComment, { user: adminUser, params: { id: c2.body.data.id } });
  assert.strictEqual(delRes.status, 200);
  const allAfterDel = await invoke(statsCtrl.getAnalyticsComments, { user: adminUser, query: {} });
  assert.strictEqual(allAfterDel.body.data.length, 1);

  // ── TEST 2: S.No 33 Formula & Days Taken in Material Issue ──
  const rawStock = await mongoose.models.CompanyInventory.create({
    stockId: 'STK-RAW-1',
    batchId: 'B-RAW-1',
    itemName: 'Ragi Flour',
    category: 'Raw Material',
    quantity: 100,
    unit: 'kg',
    costPerUnit: 60
  });

  const issueRes = await invoke(inventoryCtrl.issueToProduction, {
    user: adminUser,
    body: {
      targetProduct: 'Ragi Choco Malt 500g',
      productQuantity: 50,
      productUnit: 'kg',
      formulaCode: 'RND-009',
      formulaName: 'Ragi Choco Malt v2',
      workStartDate: '2026-12-10',
      daysTaken: 2,
      workersCount: 4,
      workNotes: 'Roast + blend cycle',
      overallPrice: 2400,
      items: [{
        itemName: 'Ragi Flour',
        oldStockId: rawStock.id,
        oldTakenQty: 40,
        latestTakenQty: 0,
        totalTakenQty: 40,
        totalPrice: 2400,
        unit: 'kg'
      }]
    }
  });
  assert.strictEqual(issueRes.status, 200);
  const wipDoc = issueRes.body.data.wipEntry;
  assert.strictEqual(wipDoc.formulaCode, 'RND-009');
  assert.strictEqual(wipDoc.daysTaken, 2);
  assert.strictEqual(wipDoc.workersCount, 4);
  assert.strictEqual(wipDoc.workStatus, 'IN_PROGRESS');

  const logRes = await invoke(inventoryCtrl.logWipWork, {
    user: adminUser,
    params: { id: wipDoc.id },
    body: {
      daysTaken: 3.5,
      workersCount: 5,
      workStatus: 'COMPLETED',
      actualCompletionDate: '2026-12-13',
      workNotes: 'Completed drying and packing'
    }
  });
  assert.strictEqual(logRes.status, 200);
  assert.strictEqual(logRes.body.data.daysTaken, 3.5);
  assert.strictEqual(logRes.body.data.workStatus, 'COMPLETED');
  assert.strictEqual(logRes.body.data.status, 'Work Completed');

  // ── TEST 3: S.No 35 Dedicated Salary Module & Expense Sync ──
  const draftRes = await invoke(expenseCtrl.upsertSalaryRecord, {
    user: adminUser,
    body: {
      employeeName: 'Sangeetha R',
      employeeCode: 'EMP-007',
      department: 'Operations',
      designation: 'Supervisor',
      month: '2026-12',
      baseSalary: 26000,
      totalWorkingDays: 26,
      daysWorked: 20,
      allowances: 2000,
      incentives: 500,
      deductions: 500,
      status: 'DRAFT'
    }
  });
  assert.strictEqual(draftRes.status, 201);
  assert.strictEqual(draftRes.body.data.proratedSalary, 20000);
  assert.strictEqual(draftRes.body.data.netSalary, 22000);
  assert.strictEqual(getCol('Expense').length, 0, 'Draft salary must NOT post to Expense ledger yet');

  // Pay salary -> creates 1 APPROVED Expense (SALARY)
  const payRes1 = await invoke(expenseCtrl.paySalaryRecord, {
    user: adminUser,
    params: { id: draftRes.body.data.id },
    body: { paymentMode: 'BANK_TRANSFER', transactionRef: 'UTR998877' }
  });
  assert.strictEqual(payRes1.status, 200);
  assert.strictEqual(payRes1.body.data.status, 'PAID');
  assert.ok(payRes1.body.data.expenseId, 'Paid salary must link to expenseId');
  assert.strictEqual(getCol('Expense').length, 1);
  assert.strictEqual(getCol('Expense')[0].category, 'SALARY');
  assert.strictEqual(getCol('Expense')[0].status, 'APPROVED');
  assert.strictEqual(getCol('Expense')[0].amount, 22000);

  // Re-paying / updating paid salary must NOT create duplicate expense
  const payRes2 = await invoke(expenseCtrl.paySalaryRecord, {
    user: adminUser,
    params: { id: draftRes.body.data.id },
    body: { transactionRef: 'UTR998877-REV' }
  });
  assert.strictEqual(payRes2.status, 200);
  assert.strictEqual(getCol('Expense').length, 1, 'Duplicate expense prevention failed');

  // Deleting PAID salary must be blocked
  const delPaid = await invoke(expenseCtrl.deleteSalaryRecord, {
    user: adminUser,
    params: { id: draftRes.body.data.id }
  });
  assert.strictEqual(delPaid.status, 400);

  // Summary endpoint check
  const listRes = await invoke(expenseCtrl.getSalaries, {
    user: adminUser,
    query: { month: '2026-12' }
  });
  assert.strictEqual(listRes.body.summary.paidAmount, 22000);
  assert.strictEqual(listRes.body.summary.totalPayroll, 22000);

  console.log('EXCEL_32_33_35_TEST_PASSED');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
