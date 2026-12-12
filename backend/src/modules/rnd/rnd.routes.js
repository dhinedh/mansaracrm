// src/modules/rnd/rnd.routes.js
const express = require('express');
const rndController = require('./rnd.controller');
const { verifyToken, requireRole } = require('../../middleware/auth');

const router = express.Router();

router.use(verifyToken);
router.use(requireRole('ADMIN', 'B2B_MANAGER'));

router.get('/', rndController.getFormulations);
router.get('/:id', rndController.getFormulationById);
router.post('/', rndController.createFormulation);
router.put('/:id', rndController.updateFormulation);
router.post('/:id/approve', rndController.approveFormulation);
router.post('/:id/trials', rndController.addTrialLog);
router.delete('/:id', rndController.deleteFormulation);

module.exports = router;
