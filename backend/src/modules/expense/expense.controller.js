// src/modules/expense/expense.controller.js
const prisma = require('../../config/database');

// Create a new general expense
exports.createExpense = async (req, res, next) => {
  try {
    const { title, amount, date, category, storeId, stallSessionId, billUrl, notes } = req.body;

    if (!title || amount === undefined || !category) {
      return res.status(400).json({ success: false, message: 'Title, amount, and category are required.' });
    }

    let dealerId = null;
    if (req.user.role === 'DEALER') {
      dealerId = req.user.dealer.id;
    } else if (req.body.dealerId) {
      dealerId = req.body.dealerId;
    }

    const expense = await prisma.expense.create({
      data: {
        title,
        amount: parseFloat(amount),
        date: date ? new Date(date) : new Date(),
        category,
        dealerId,
        storeId: storeId || null,
        stallSessionId: stallSessionId || null,
        submittedBy: req.user?.id || null,
        staffName: req.user?.name || req.user?.email || null,
        billUrl: billUrl || '',
        notes: notes || ''
      }
    });

    res.status(201).json({ success: true, message: 'Expense recorded successfully', data: expense });
  } catch (error) {
    next(error);
  }
};

// Bulk upload general expenses (CSV / spreadsheet batch)
exports.bulkCreateExpenses = async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body?.expenses) ? req.body.expenses : [];
    if (rows.length === 0) {
      return res.status(400).json({ success: false, message: 'expenses array is required and cannot be empty.' });
    }

    const created = [];
    const errors = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || {};
      const title = String(row.title || '').trim();
      const category = String(row.category || 'GENERAL').trim() || 'GENERAL';
      const parsedAmount = parseFloat(row.amount);
      if (!title || Number.isNaN(parsedAmount) || parsedAmount < 0) {
        errors.push({ row: i + 1, message: 'Invalid title or amount' });
        continue;
      }
      let dealerId = null;
      if (req.user.role === 'DEALER') {
        dealerId = req.user.dealer?.id || null;
      } else if (row.dealerId) {
        dealerId = row.dealerId;
      }
      const doc = await prisma.expense.create({
        data: {
          title,
          amount: parsedAmount,
          date: row.date ? new Date(row.date) : new Date(),
          category,
          dealerId,
          storeId: row.storeId || null,
          stallSessionId: row.stallSessionId || null,
          submittedBy: req.user?.id || null,
          staffName: req.user?.name || req.user?.email || null,
          billUrl: row.billUrl || '',
          notes: row.notes || 'Bulk imported'
        }
      });
      created.push(doc);
    }

    res.status(201).json({
      success: true,
      message: `Imported ${created.length} expense(s)${errors.length ? ` (${errors.length} skipped)` : ''}`,
      data: { createdCount: created.length, skippedCount: errors.length, errors, items: created }
    });
  } catch (error) {
    next(error);
  }
};

// Retrieve general expenses list
exports.getExpenses = async (req, res, next) => {
  try {
    const { category, storeId, stallSessionId, search, dealerId } = req.query;

    const where = {};
    if (req.user.role === 'DEALER') {
      where.dealerId = req.user.dealer.id;
    } else if (dealerId) {
      where.dealerId = dealerId;
    }
    if (category) where.category = category;
    if (storeId) where.storeId = storeId;
    if (stallSessionId) where.stallSessionId = stallSessionId;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { notes: { contains: search, mode: 'insensitive' } }
      ];
    }

    const expenses = await prisma.expense.findMany({
      where,
      orderBy: { date: 'desc' },
      include: {
        store: true,
        stallSession: true
      }
    });

    res.json({ success: true, data: expenses });
  } catch (error) {
    next(error);
  }
};

// Upload bill photo
exports.uploadBill = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded.' });
    }
    const billUrl = `uploads/${req.file.filename}`;
    res.json({ success: true, message: 'Bill receipt uploaded successfully', billUrl });
  } catch (error) {
    next(error);
  }
};

// PUT /expenses/:id/status
exports.updateExpenseStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, remarks } = req.body;

    if (!['APPROVED', 'REJECTED'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status. Must be APPROVED or REJECTED.' });
    }

    // Verify user role
    const isStaff = req.user.role === 'ADMIN' || (req.user.role !== 'DEALER' && ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'].includes(req.user.staffRole));
    if (!isStaff) {
      return res.status(403).json({ success: false, message: 'Forbidden. Insufficient permissions.' });
    }

    const expense = await prisma.expense.findUnique({ where: { id } });
    if (!expense) return res.status(404).json({ success: false, message: 'Expense not found.' });

    const updated = await prisma.expense.update({
      where: { id },
      data: {
        status,
        rejectionRemarks: status === 'REJECTED' ? (remarks || '') : '',
        approvedBy: status === 'APPROVED' ? req.user.id : null,
        approvedAt: status === 'APPROVED' ? new Date() : null
      }
    });

    res.json({ success: true, message: `Expense request ${status.toLowerCase()} successfully.`, data: updated });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────
// DEDICATED SALARY / PAYROLL MODULE (S.No 35)
// ─────────────────────────────────────────────

const computeSalaryTotals = ({ baseSalary, totalWorkingDays, daysWorked, allowances, incentives, deductions }) => {
  const safeBase = Math.max(0, Number(baseSalary) || 0);
  const safeTotalDays = Math.max(1, Number(totalWorkingDays) || 26);
  const safeWorked = Math.max(0, Number(daysWorked ?? safeTotalDays) || 0);
  const proratedSalary = Number(((safeBase / safeTotalDays) * safeWorked).toFixed(2));
  const safeAllowances = Math.max(0, Number(allowances) || 0);
  const safeIncentives = Math.max(0, Number(incentives) || 0);
  const safeDeductions = Math.max(0, Number(deductions) || 0);
  const netSalary = Math.max(0, Number((proratedSalary + safeAllowances + safeIncentives - safeDeductions).toFixed(2)));
  return {
    baseSalary: safeBase,
    totalWorkingDays: safeTotalDays,
    daysWorked: safeWorked,
    proratedSalary,
    allowances: safeAllowances,
    incentives: safeIncentives,
    deductions: safeDeductions,
    netSalary
  };
};

const syncSalaryExpense = async (salaryRecord, reqUser) => {
  if (!salaryRecord || salaryRecord.status !== 'PAID') return null;
  const title = `Salary - ${salaryRecord.employeeName} (${salaryRecord.month})`;
  const notes = `Dept: ${salaryRecord.department || 'Staff'} | Days: ${salaryRecord.daysWorked}/${salaryRecord.totalWorkingDays} | Mode: ${salaryRecord.paymentMode}${salaryRecord.transactionRef ? ` | Ref: ${salaryRecord.transactionRef}` : ''}${salaryRecord.notes ? ` | ${salaryRecord.notes}` : ''}`;

  if (salaryRecord.expenseId) {
    const existing = await prisma.expense.findUnique({ where: { id: String(salaryRecord.expenseId) } });
    if (existing) {
      return prisma.expense.update({
        where: { id: existing.id },
        data: {
          title,
          amount: salaryRecord.netSalary,
          date: salaryRecord.paidDate || new Date(),
          category: 'SALARY',
          staffName: salaryRecord.employeeName,
          status: 'APPROVED',
          notes
        }
      });
    }
  }

  const created = await prisma.expense.create({
    data: {
      title,
      amount: salaryRecord.netSalary,
      date: salaryRecord.paidDate || new Date(),
      category: 'SALARY',
      submittedBy: reqUser?.id || null,
      staffName: salaryRecord.employeeName,
      status: 'APPROVED',
      approvedBy: reqUser?.id || null,
      approvedAt: new Date(),
      notes
    }
  });
  await prisma.salaryRecord.update({
    where: { id: salaryRecord.id },
    data: { expenseId: created.id }
  });
  return created;
};

// GET /api/expenses/salaries
exports.getSalaries = async (req, res, next) => {
  try {
    const { month, department, status, search } = req.query;
    const where = {};
    if (month && month !== 'ALL') where.month = month;
    if (department && department !== 'ALL') where.department = department;
    if (status && status !== 'ALL') where.status = String(status).toUpperCase();
    if (search) {
      where.OR = [
        { employeeName: { contains: search, mode: 'insensitive' } },
        { employeeCode: { contains: search, mode: 'insensitive' } },
        { department: { contains: search, mode: 'insensitive' } },
        { designation: { contains: search, mode: 'insensitive' } }
      ];
    }

    const records = await prisma.salaryRecord.findMany({
      where,
      orderBy: { createdAt: 'desc' }
    });

    const summary = records.reduce((acc, r) => {
      const net = Number(r.netSalary) || 0;
      acc.totalPayroll += net;
      if (r.status === 'PAID') acc.paidAmount += net;
      else acc.pendingAmount += net;
      acc.staffCount += 1;
      return acc;
    }, { totalPayroll: 0, paidAmount: 0, pendingAmount: 0, staffCount: 0 });

    res.json({ success: true, data: records, summary });
  } catch (error) {
    next(error);
  }
};

// POST /api/expenses/salaries (create or update salary record)
exports.upsertSalaryRecord = async (req, res, next) => {
  try {
    const {
      id,
      staffUserId,
      employeeName,
      employeeCode,
      department,
      designation,
      month,
      baseSalary,
      totalWorkingDays,
      daysWorked,
      allowances,
      incentives,
      deductions,
      status,
      paidDate,
      paymentMode,
      transactionRef,
      notes
    } = req.body;

    const cleanName = String(employeeName || '').trim();
    const cleanMonth = String(month || '').trim() || new Date().toISOString().slice(0, 7);
    if (!cleanName || baseSalary === undefined || baseSalary === '') {
      return res.status(400).json({ success: false, message: 'Employee name and base salary are required.' });
    }

    const totals = computeSalaryTotals({ baseSalary, totalWorkingDays, daysWorked, allowances, incentives, deductions });
    const nextStatus = status && ['DRAFT', 'APPROVED', 'PAID'].includes(String(status).toUpperCase())
      ? String(status).toUpperCase()
      : 'DRAFT';
    const nextPaymentMode = paymentMode && ['BANK_TRANSFER', 'CASH', 'UPI', 'CHEQUE'].includes(String(paymentMode).toUpperCase())
      ? String(paymentMode).toUpperCase()
      : 'BANK_TRANSFER';

    const payload = {
      staffUserId: staffUserId || null,
      employeeName: cleanName,
      employeeCode: String(employeeCode || '').trim(),
      department: String(department || 'Operations').trim(),
      designation: String(designation || 'Staff').trim(),
      month: cleanMonth,
      ...totals,
      status: nextStatus,
      paidDate: nextStatus === 'PAID' ? (paidDate ? new Date(paidDate) : new Date()) : (paidDate ? new Date(paidDate) : null),
      paymentMode: nextPaymentMode,
      transactionRef: String(transactionRef || '').trim(),
      notes: String(notes || '').trim(),
      createdBy: req.user?.id || null
    };

    let saved;
    if (id) {
      const existing = await prisma.salaryRecord.findUnique({ where: { id } });
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Salary record not found.' });
      }
      saved = await prisma.salaryRecord.update({
        where: { id },
        data: payload
      });
    } else {
      saved = await prisma.salaryRecord.create({ data: payload });
    }

    if (saved.status === 'PAID') {
      await syncSalaryExpense(saved, req.user);
      saved = await prisma.salaryRecord.findUnique({ where: { id: saved.id } });
    }

    res.status(id ? 200 : 201).json({
      success: true,
      message: saved.status === 'PAID' ? 'Salary saved & posted to Expense Ledger' : 'Salary record saved',
      data: saved
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/expenses/salaries/:id/pay
exports.paySalaryRecord = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { paidDate, paymentMode, transactionRef, notes } = req.body || {};

    const existing = await prisma.salaryRecord.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Salary record not found.' });
    }

    const nextMode = paymentMode && ['BANK_TRANSFER', 'CASH', 'UPI', 'CHEQUE'].includes(String(paymentMode).toUpperCase())
      ? String(paymentMode).toUpperCase()
      : (existing.paymentMode || 'BANK_TRANSFER');

    const updated = await prisma.salaryRecord.update({
      where: { id },
      data: {
        status: 'PAID',
        paidDate: paidDate ? new Date(paidDate) : (existing.paidDate || new Date()),
        paymentMode: nextMode,
        transactionRef: transactionRef !== undefined ? String(transactionRef || '').trim() : (existing.transactionRef || ''),
        notes: notes !== undefined ? String(notes || '').trim() : (existing.notes || '')
      }
    });

    await syncSalaryExpense(updated, req.user);
    const refreshed = await prisma.salaryRecord.findUnique({ where: { id } });

    res.json({
      success: true,
      message: 'Salary marked PAID and synced to Finance Expense Ledger',
      data: refreshed
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/expenses/salaries/:id
exports.deleteSalaryRecord = async (req, res, next) => {
  try {
    const { id } = req.params;
    const existing = await prisma.salaryRecord.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Salary record not found.' });
    }
    if (existing.status === 'PAID') {
      return res.status(400).json({ success: false, message: 'Paid salary records cannot be deleted once posted to the Expense Ledger.' });
    }
    await prisma.salaryRecord.delete({ where: { id } });
    res.json({ success: true, message: 'Salary record deleted' });
  } catch (error) {
    next(error);
  }
};
