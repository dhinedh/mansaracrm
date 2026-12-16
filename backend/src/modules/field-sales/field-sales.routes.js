// src/modules/field-sales/field-sales.routes.js
const express = require('express');
const fieldSalesController = require('./field-sales.controller');
const beatController = require('./beat.controller');
const { verifyToken } = require('../../middleware/auth');

const router = express.Router();

// Public geocode proxy (No CORS, No 429)
router.get('/geocode/reverse', fieldSalesController.reverseGeocode);
router.get('/gst/:gstin', fieldSalesController.lookupGstin);
router.post('/travel-eta', verifyToken, fieldSalesController.getTravelEta);

// Apply auth middleware to all field sales endpoints
router.use(verifyToken);

// 1. Profile & Settings (Module 1, 34)
router.get('/profile', fieldSalesController.getSalespersonProfile);
router.put('/profile', fieldSalesController.updateSalespersonProfile);
router.post('/change-password', fieldSalesController.changePassword);

// 2. Salesperson Dashboard (Module 2)
router.get('/dashboard/stats', fieldSalesController.getDashboardStats);

// 3–10. Shops, Check-in/Check-out, Visits, Customer 360, Beat Planning (Modules 3–9)
router.get('/shops', fieldSalesController.getShops);
router.get('/shops/:id', fieldSalesController.getShopById);
router.post('/shops', fieldSalesController.registerShopLead);
router.put('/shops/:id/verify-gps', fieldSalesController.verifyShopGps);
router.get('/shops/:id/360', fieldSalesController.getCustomer360);
router.put('/shops/:id/stock', fieldSalesController.updateFieldStoreStock);
router.get('/visits/active', fieldSalesController.getActiveVisit);
router.get('/visits/active-checkin', fieldSalesController.getActiveVisit);
router.post('/visits/check-in', fieldSalesController.checkInVisit);
router.put('/visits/:id/purpose', fieldSalesController.updateVisitPurpose);
router.put('/visits/:id', fieldSalesController.updateVisit);
router.post('/visits/initial-visit-report', fieldSalesController.saveInitialVisitReport);
router.post('/visits/active/check-out', fieldSalesController.checkOutActiveVisit);
router.post('/visits/active-checkout', fieldSalesController.checkOutActiveVisit);
router.post('/visits/:id/check-out', fieldSalesController.checkOutVisit);
router.get('/visits', fieldSalesController.getVisits);
router.post('/beat-visits', fieldSalesController.recordBeatVisit);

// 10. Competitor Intelligence (Module 10)
router.post('/competitor-intel', fieldSalesController.recordCompetitorIntel);
router.get('/competitor-intel', fieldSalesController.getCompetitorIntel);

// 11–17. Products, Catalogue, Price Simulator, Margin Requests, Schemes (Modules 11–17)
router.get('/catalogue', fieldSalesController.getCatalogue);
router.post('/simulate-price', fieldSalesController.simulatePrice);
router.post('/margins/request', fieldSalesController.requestMarginApproval);
router.get('/schemes', fieldSalesController.getActiveSchemes);
// 18–23. Orders, Quick Reorder, Quotations, Amendments, Returns (Modules 18–23)
router.post('/orders', fieldSalesController.createSalesOrder);
router.post('/orders/issue-bill', fieldSalesController.issueFieldBill);
router.post('/invoices/issue', fieldSalesController.issueFieldBill);
router.post('/stock-audits', fieldSalesController.recordStockAudit);
router.post('/stock-adjustments', fieldSalesController.recordStockAdjustment);
router.get('/orders', fieldSalesController.getSalesOrders);
router.post('/quotations', fieldSalesController.createQuotation);
router.post('/quotations/pdf', fieldSalesController.exportQuotationPdf);
router.get('/quotations', fieldSalesController.getQuotations);
router.post('/amendments', fieldSalesController.requestAmendmentOrReturn);
router.get('/amendments', fieldSalesController.getAmendmentRequests);
// 24–29. Payments, Collections, Commitments, Follow-ups, DAR (Modules 24–29)
router.post('/collections', fieldSalesController.recordPaymentCollection);
router.post('/commitments', fieldSalesController.recordPaymentCommitment);
router.get('/commitments', fieldSalesController.getPaymentCommitments);
router.post('/follow-ups', fieldSalesController.createFollowUp);
router.get('/follow-ups', fieldSalesController.getFollowUps);
router.put('/follow-ups/:id', fieldSalesController.updateFollowUp);
router.put('/follow-ups/:id/complete', fieldSalesController.completeFollowUp);
router.delete('/follow-ups/:id', fieldSalesController.deleteFollowUp);
router.get('/dar', fieldSalesController.getDailyActivityReport);
// 30–34. Performance & Offline Sync (Modules 30–34)
router.get('/performance', fieldSalesController.getPerformanceHistory);
router.post('/sync', fieldSalesController.syncOfflineData);
// Invoices fulfillment / adjustments
router.post('/invoices/:id/fulfill', fieldSalesController.fulfillInvoiceItems);
router.put('/invoices/:id/adjust', fieldSalesController.adjustInvoice);
// ======================================================
// ADMIN FIELD SALES ROUTES (Excluding Live GPS)
// ======================================================
router.get('/admin/team', fieldSalesController.getAdminSalesTeam);
router.get('/admin/team/:id/details', fieldSalesController.getAdminSalespersonDetails);
router.post('/admin/team', fieldSalesController.createAdminSalesperson);
router.put('/admin/team/:id', fieldSalesController.updateAdminSalesperson);

router.get('/admin/beats', fieldSalesController.getAdminBeats);
router.post('/admin/beats/assign', fieldSalesController.updateAdminBeatRoute);

router.get('/admin/approvals', fieldSalesController.getAdminApprovals);
router.put('/admin/approvals/margins/:id', fieldSalesController.reviewMarginApproval);
router.put('/admin/approvals/quotations/:id', fieldSalesController.reviewQuotationApproval);
router.put('/admin/approvals/quotations/:id/edit', fieldSalesController.editQuotationApproval);
router.delete('/admin/approvals/quotations/:id', fieldSalesController.deleteQuotationApproval);
router.put('/admin/approvals/amendments/:id', fieldSalesController.reviewAmendmentApproval);
router.get('/admin/competitors', fieldSalesController.getAdminCompetitorFeed);
router.get('/admin/dar-audit', fieldSalesController.getAdminDarAudit);
router.get('/admin/orders', fieldSalesController.getAdminSalesOrders);
router.put('/admin/orders/:id/status', fieldSalesController.updateAdminOrderStatus);
router.get('/admin/collections', fieldSalesController.getAdminCollections);
router.get('/admin/performance', fieldSalesController.getAdminPerformance);
// Admin Store Visits & Allocations
router.get('/admin/visits/today', fieldSalesController.getAdminTodayVisits);
router.post('/admin/visits/allocate', fieldSalesController.allocateStoreVisit);
router.put('/admin/visits/:id/status', fieldSalesController.updateAdminVisitStatus);

// Beat & Route Management System
router.post('/beats', beatController.createBeat);
router.post('/beats/auto-generate', beatController.autoGenerateBeatsFromStores);
router.get('/beats', beatController.listBeats);
router.get('/beats/daily', beatController.getDailyBeats);
router.get('/beats/reports', beatController.getBeatReports);
router.get('/beats/assignments', beatController.listBeatAssignments);
router.post('/beats/assignments', beatController.assignDailyBeat);
router.delete('/beats/assignments/:id', beatController.deleteBeatAssignment);
router.post('/beats/sessions/start', beatController.startBeatSession);
router.get('/beats/sessions/active', beatController.getActiveBeatSession);
router.post('/beats/sessions/:sessionId/stop', beatController.recordStopInSession);
router.post('/beats/sessions/:sessionId/add-stop', beatController.addStopToSession);
router.post('/beats/sessions/:sessionId/switch', beatController.switchBeatSession);
router.post('/beats/sessions/:sessionId/complete', beatController.completeBeatSession);
router.put('/beats/:id', beatController.updateBeat);
router.delete('/beats/:id', beatController.deleteBeat);
router.post('/beats/:id/stores', beatController.addStoresToBeat);
router.delete('/beats/:id/stores/:storeId', beatController.removeStoreFromBeat);
router.put('/beats/stores/:storeId/config', beatController.updateStoreBeatConfig);
router.get('/beats/:id/route', beatController.getBeatRoute);
router.put('/beats/:id/route', beatController.saveBeatRoute);
router.post('/routes/optimize', beatController.optimizeBeatRoute);
router.get('/stores/nearby', beatController.getNearbyStores);
router.post('/stores/auto-assign-beat', beatController.autoAssignBeatForStore);

module.exports = router;
