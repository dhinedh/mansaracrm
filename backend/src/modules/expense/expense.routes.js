// src/modules/expense/expense.routes.js
const express = require('express');
const expenseController = require('./expense.controller');
const { verifyToken, requireStaffRole } = require('../../middleware/auth');
const upload = require('../../utils/fileUpload');

const router = express.Router();

// Apply verifyToken to all expense endpoints
router.use(verifyToken);

// Dedicated Salary / Payroll routes (must be above /:id/status)
router.get('/salaries', requireStaffRole('ADMIN', 'FINANCE_OFFICER'), expenseController.getSalaries);
router.post('/salaries', requireStaffRole('ADMIN', 'FINANCE_OFFICER'), expenseController.upsertSalaryRecord);
router.put('/salaries/:id/pay', requireStaffRole('ADMIN', 'FINANCE_OFFICER'), expenseController.paySalaryRecord);
router.delete('/salaries/:id', requireStaffRole('ADMIN', 'FINANCE_OFFICER'), expenseController.deleteSalaryRecord);

router.post('/', expenseController.createExpense);
router.post('/bulk', expenseController.bulkCreateExpenses);
router.get('/', expenseController.getExpenses);
router.post('/upload-bill', upload.single('bill'), expenseController.uploadBill);
router.put('/:id/status', expenseController.updateExpenseStatus);

module.exports = router;
