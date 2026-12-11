// src/modules/delivery-persons/delivery-persons.routes.js
const express = require('express');
const controller = require('./delivery-persons.controller');
const { verifyToken, requireRole } = require('../../middleware/auth');

const router = express.Router();

router.use(verifyToken, requireRole('ADMIN'));

router.get('/', controller.listDeliveryPersons);
router.post('/', controller.createDeliveryPerson);
router.put('/:id', controller.updateDeliveryPerson);
router.patch('/:id/status', controller.toggleDeliveryPersonStatus);
router.post('/:id/reset-password', controller.resetDeliveryPersonPassword);
router.get('/:id/activity', controller.getDeliveryPersonActivity);

module.exports = router;
