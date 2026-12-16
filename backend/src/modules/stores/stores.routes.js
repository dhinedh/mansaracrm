// src/modules/stores/stores.routes.js
const express = require('express');
const { body } = require('express-validator');
const storesController = require('./stores.controller');
const { verifyToken, requireRole } = require('../../middleware/auth');
const validate = require('../../middleware/validator');

const router = express.Router();

router.use(verifyToken);

router.get('/', storesController.getDealerStores);
router.put('/bulk-reclassify', requireRole('ADMIN', 'B2B_MANAGER'), storesController.bulkReclassifyStores);
router.get('/duplicates', requireRole('ADMIN', 'B2B_MANAGER'), storesController.getDuplicateStores);
router.post('/merge', requireRole('ADMIN', 'B2B_MANAGER'), storesController.mergeDuplicateStores);
router.post('/remove-empty-duplicates', requireRole('ADMIN', 'B2B_MANAGER'), storesController.removeEmptyDuplicateStores);
router.post('/sync-invoice-stock', requireRole('ADMIN', 'B2B_MANAGER'), storesController.syncAllStoresFromInvoices);

// Shop-wise Order Tracking & Stock Tracking (accessible without active check-in)
router.get('/:id/orders', storesController.getStoreOrders);
router.get('/:id/stock', storesController.getStoreStock);
router.put('/:id/stock', requireRole('ADMIN', 'B2B_MANAGER', 'DEALER'), storesController.updateStoreStock);

// Location Matching & Verification
router.put('/:id/match-location', storesController.matchStoreLocation);
router.put('/:id/verify-location', requireRole('ADMIN', 'B2B_MANAGER'), storesController.verifyStoreLocation);

router.post('/', requireRole('DEALER', 'ADMIN', 'SALES', 'SALESPERSON', 'B2B_MANAGER'), validate([
  body('name').notEmpty().withMessage('Store name is required'),
  body('address').notEmpty().withMessage('Address is required')
]), storesController.createStore);

router.put('/:id', validate([
  body('name').optional().notEmpty().withMessage('Store name cannot be empty'),
  body('address').optional().notEmpty().withMessage('Address cannot be empty')
]), storesController.updateStore);

router.delete('/:id', storesController.deleteStore);

module.exports = router;
