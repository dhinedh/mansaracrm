// tests/privilegesAndEcom.test.js — Privilege schema enum, staff role guards & routes parity
const assert = require('assert');
const mongoose = require('mongoose');
mongoose.connect = async () => mongoose.connection;

require('../src/config/database');
const { requireStaffRole } = require('../src/middleware/auth');

function runMiddleware(mw, user) {
  return new Promise((resolve) => {
    const req = { user };
    const res = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      json(body) { resolve({ allowed: false, status: this.statusCode, body }); }
    };
    mw(req, res, () => resolve({ allowed: true, status: 200 }));
  });
}

async function run() {
  // 1. UserSchema staffRole enum includes OPERATIONS_MANAGER & MARKETING_MANAGER
  const User = mongoose.model('User');
  const enumVals = User.schema.path('staffRole').enumValues;
  ['ADMIN', 'ECOM_MANAGER', 'B2B_MANAGER', 'SUPPORT_AGENT', 'FINANCE_OFFICER', 'OPERATIONS_MANAGER', 'MARKETING_MANAGER', 'VIEWER']
    .forEach(r => assert.ok(enumVals.includes(r), `Missing staffRole in UserSchema enum: ${r}`));

  // 2. Super Admin guard (for UserManagement CRUD)
  const superAdminOnly = requireStaffRole('ADMIN');
  assert.strictEqual((await runMiddleware(superAdminOnly, { role: 'ADMIN', staffRole: 'ADMIN' })).allowed, true);
  assert.strictEqual((await runMiddleware(superAdminOnly, { role: 'ADMIN', staffRole: 'B2B_MANAGER' })).status, 403);
  assert.strictEqual((await runMiddleware(superAdminOnly, { role: 'ADMIN', staffRole: 'OPERATIONS_MANAGER' })).status, 403);
  assert.strictEqual((await runMiddleware(superAdminOnly, { role: 'ADMIN', staffRole: 'FINANCE_OFFICER' })).status, 403);

  // 3. E-Commerce manager guard vs Reports Finance read guard
  const ecomGuard = requireStaffRole('ADMIN', 'ECOM_MANAGER');
  assert.strictEqual((await runMiddleware(ecomGuard, { role: 'ADMIN', staffRole: 'ECOM_MANAGER' })).allowed, true);
  assert.strictEqual((await runMiddleware(ecomGuard, { role: 'ADMIN', staffRole: 'ADMIN' })).allowed, true);
  assert.strictEqual((await runMiddleware(ecomGuard, { role: 'ADMIN', staffRole: 'FINANCE_OFFICER' })).status, 403);

  const ecomReportsGuard = requireStaffRole('ADMIN', 'ECOM_MANAGER', 'FINANCE_OFFICER');
  assert.strictEqual((await runMiddleware(ecomReportsGuard, { role: 'ADMIN', staffRole: 'FINANCE_OFFICER' })).allowed, true);
  assert.strictEqual((await runMiddleware(ecomReportsGuard, { role: 'ADMIN', staffRole: 'SUPPORT_AGENT' })).status, 403);

  // 4. Operations / Inventory guard
  const opsGuard = requireStaffRole('ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER');
  assert.strictEqual((await runMiddleware(opsGuard, { role: 'ADMIN', staffRole: 'OPERATIONS_MANAGER' })).allowed, true);
  assert.strictEqual((await runMiddleware(opsGuard, { role: 'ADMIN', staffRole: 'MARKETING_MANAGER' })).status, 403);

  console.log('PRIVILEGES_AND_ECOM_TEST_PASSED');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
