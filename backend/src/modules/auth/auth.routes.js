// src/modules/auth/auth.routes.js
const express = require('express');
const { body } = require('express-validator');
const authController = require('./auth.controller');
const { verifyToken, requireRole, requireStaffRole } = require('../../middleware/auth');
const validate = require('../../middleware/validator');

const router = express.Router();

// Public routes
router.post('/login', (req, res, next) => {
  if (!req.body.email && (req.body.username || req.body.identifier)) {
    req.body.email = req.body.username || req.body.identifier;
  }
  next();
}, validate([
  body('email').trim().notEmpty().withMessage('Please enter your User ID, email, or phone number'),
  body('password').notEmpty().withMessage('Password is required')
]), authController.login);

router.post('/forgot-password', (req, res, next) => {
  if (!req.body.identifier && req.body.email) {
    req.body.identifier = req.body.email;
  }
  next();
}, validate([
  body('identifier').trim().notEmpty().withMessage('Please enter your registered email or phone number')
]), authController.forgotPassword);

router.post('/reset-password', (req, res, next) => {
  if (!req.body.identifier && req.body.email) {
    req.body.identifier = req.body.email;
  }
  next();
}, validate([
  body('identifier').trim().notEmpty().withMessage('Email or phone number is required'),
  body('token').trim().notEmpty().withMessage('OTP token is required'),
  body('newPassword').isLength({ min: 6 }).withMessage('Password must be at least 6 characters long')
]), authController.resetPassword);

// Protected routes
router.get('/me', verifyToken, authController.me);

// Admin & Salesperson route: Register a dealer
router.post('/register-dealer', verifyToken, requireRole('ADMIN', 'SALESPERSON'), validate([
  body('email').trim().isEmail().withMessage('Please enter a valid email'),
  body('name').notEmpty().withMessage('Dealer name is required'),
  body('companyName').notEmpty().withMessage('Company name is required'),
  body('phone').notEmpty().withMessage('Phone number is required'),
  body('address').notEmpty().withMessage('Address is required'),
  body('dealerType').optional().isIn(['WHOLESALE', 'RETAIL', 'DISTRIBUTOR', 'SUPER_DISTRIBUTOR'])
]), authController.registerDealer);

// Admin-only staff user CRUD routes
router.post('/staff/create', verifyToken, requireStaffRole('ADMIN'), validate([
  body('email').trim().isEmail().withMessage('Please enter a valid email'),
  body('name').notEmpty().withMessage('Name is required'),
  body('staffRole').isIn(['ADMIN', 'ECOM_MANAGER', 'B2B_MANAGER', 'SUPPORT_AGENT', 'FINANCE_OFFICER', 'OPERATIONS_MANAGER', 'MARKETING_MANAGER', 'VIEWER']).withMessage('Invalid staff role')
]), authController.createStaffUser);

router.get('/staff', verifyToken, requireStaffRole('ADMIN', 'FINANCE_OFFICER'), authController.getStaffUsers);

router.put('/staff/:id', verifyToken, requireStaffRole('ADMIN'), validate([
  body('name').optional().notEmpty().withMessage('Name cannot be empty'),
  body('staffRole').optional().isIn(['ADMIN', 'ECOM_MANAGER', 'B2B_MANAGER', 'SUPPORT_AGENT', 'FINANCE_OFFICER', 'OPERATIONS_MANAGER', 'MARKETING_MANAGER', 'VIEWER']).withMessage('Invalid staff role')
]), authController.updateStaffUser);

router.delete('/staff/:id', verifyToken, requireStaffRole('ADMIN'), authController.deleteStaffUser);

module.exports = router;
