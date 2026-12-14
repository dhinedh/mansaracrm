// src/modules/dispatches/dispatches.routes.js
const express = require('express');
const controller = require('./dispatches.controller');
const { verifyToken, requireRole } = require('../../middleware/auth');

const router = express.Router();

router.use(verifyToken);

// Admin Creation, External Order Intake & Reconciliation
router.post('/external-order', requireRole('ADMIN'), controller.createExternalOrder);
router.post('/from-invoice/:invoiceId', requireRole('ADMIN'), controller.createFromInvoice);
router.post('/check-unclaimed', requireRole('ADMIN'), controller.checkUnclaimedDispatches);
router.get('/assignable-staff', requireRole('ADMIN'), controller.getAssignableStaff);
router.get('/stock-availability', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.getDispatchStockAvailability);
router.get('/reconciliation-summary', requireRole('ADMIN'), controller.getReconciliationSummary);
router.post('/returns/:returnId/verify', requireRole('ADMIN'), controller.verifyDeliveryReturn);

// Shared Role-Scoped Listing & Details (RBAC enforced in controller)
router.get('/', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.getDispatches);
router.get('/:id', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.getDispatchDetails);
router.get('/:id/invoice-pdf', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.downloadDispatchInvoicePdf);

// Assignment, Sales Claim & Reconciliation
router.post('/:id/claim', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.claimDispatchResponsibility);
router.post('/:id/assign', requireRole('ADMIN'), controller.assignDeliveryPerson);
router.post('/:id/reconcile', requireRole('ADMIN'), controller.reconcileDispatchCustody);

// Date Change (Admin & Assigned Sales/Delivery Executive)
router.post('/:id/change-date', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.changeDeliveryDate);

// FIFO / Custom Batch Stock Allocation, Product Confirmation, Custody Transfer
router.post('/:id/take-fifo', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.takeFifoAllocation);
router.post('/:id/confirm-item', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.confirmProductItem);
router.post('/:id/take-to-delivery', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.takeToDelivery);

// Delivery Proof & Manual Stock Return
router.post('/:id/deliver', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.uploadMiddleware.single('photo'), controller.markDelivered);
router.post('/:id/returns', requireRole('ADMIN', 'SALESPERSON', 'DELIVERY_PERSON'), controller.uploadMiddleware.single('photo'), controller.submitManualReturn);

module.exports = router;
