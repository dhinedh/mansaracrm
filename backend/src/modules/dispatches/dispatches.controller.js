// src/modules/dispatches/dispatches.controller.js
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const upload = require('../../utils/fileUpload');
const { logAudit } = require('../../utils/auditLogger');
const { generateInvoicePdf } = require('../../utils/pdfGenerator');
const { buildInvoiceHtml, buildSimpleRetailInvoiceHtml } = require('../../utils/pdfTemplate');
const { getNextInvoiceNumber } = require('../../utils/invoiceSequenceHelper');
const {
  notifyUsers,
  getActiveAdminIds,
  recordWorkflowCalendarEvent,
  formatDispatchAssignmentMessage,
  ensureDispatchForInvoice,
  persistOriginalInvoicePdf
} = require('./dispatchAutomation.service');
const {
  calculateAndAllocateStock,
  confirmProductAllocation,
  executeTakeToDelivery
} = require('./fifoAllocator.service');

exports.uploadMiddleware = upload;

const assertDispatchAccess = (dispatch, user) => {
  if (!dispatch) {
    throw Object.assign(new Error('Dispatch not found'), { statusCode: 404 });
  }
  const role = String(user.role || '').toUpperCase();
  if (role === 'ADMIN') return;
  if (role === 'DELIVERY_PERSON') {
    if (!dispatch.assignedEmployeeId || String(dispatch.assignedEmployeeId) !== String(user.id)) {
      throw Object.assign(new Error('Access denied: Dispatch belongs to another employee'), { statusCode: 403 });
    }
    return;
  }
  if (role === 'SALESPERSON') {
    if (!dispatch.salespersonId || String(dispatch.salespersonId) !== String(user.id)) {
      throw Object.assign(new Error('Access denied: Dispatch not linked to your sales orders'), { statusCode: 403 });
    }
    return;
  }
  throw Object.assign(new Error('Insufficient permissions'), { statusCode: 403 });
};

exports.createFromInvoice = async (req, res, next) => {
  try {
    const { invoiceId } = req.params;
    const { assignedEmployeeId, scheduledDeliveryDate, gpsLat, gpsLng, orderSource } = req.body || {};
    const result = await ensureDispatchForInvoice(invoiceId, {
      triggerBy: req.user.id,
      assignedEmployeeId,
      scheduledDeliveryDate,
      gpsLat,
      gpsLng,
      orderSource
    });
    res.status(result.created ? 201 : 200).json({
      success: true,
      created: result.created,
      message: result.created ? 'Dispatch created from invoice' : 'Dispatch already exists for this invoice',
      data: result.dispatch
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};

exports.createExternalOrder = async (req, res, next) => {
  try {
    const {
      orderSource = 'MANUAL_EXTERNAL',
      externalOrderRef = '',
      externalInvoiceNo = '',
      customerName,
      customerPhone = '',
      deliveryAddress = '',
      gpsLat = null,
      gpsLng = null,
      orderRemarks = '',
      orderDate,
      scheduledDeliveryDate,
      assignedEmployeeId = null,
      storeId = null,
      dealerId = null,
      items = []
    } = req.body;

    if (!customerName || !String(customerName).trim()) {
      return res.status(400).json({ success: false, message: 'Customer Name is required' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one product is required' });
    }

    const Product = mongoose.model('Product');
    const Invoice = mongoose.model('Invoice');
    const InvoiceItem = mongoose.model('InvoiceItem');

    // If externalInvoiceNo is already linked in CRM, reuse or prevent duplicate financial invoice
    let invoiceDoc = null;
    if (externalInvoiceNo && String(externalInvoiceNo).trim()) {
      invoiceDoc = await Invoice.findOne({
        $or: [{ invoiceNo: String(externalInvoiceNo).trim() }, { externalInvoiceNo: String(externalInvoiceNo).trim() }]
      });
    }

    if (!invoiceDoc) {
      let subtotal = 0;
      let totalGst = 0;
      const lineDocs = [];

      for (const it of items) {
        const prod = await Product.findById(it.productId).lean();
        if (!prod) {
          return res.status(404).json({ success: false, message: `Product not found: ${it.productId}` });
        }
        const qty = Number(it.quantity || 0);
        if (qty <= 0) continue;
        const unitPrice = Number(it.unitPrice !== undefined ? it.unitPrice : prod.price || prod.mrp || 0);
        const gstPct = Number(prod.gstPercent || 5);
        const lineSub = unitPrice * qty;
        const lineGst = (lineSub * gstPct) / 100;
        const lineTot = lineSub + lineGst;

        subtotal += lineSub;
        totalGst += lineGst;

        lineDocs.push({
          productId: prod._id,
          productName: prod.name,
          quantity: qty,
          unit: it.unit === 'PCS' ? 'PCS' : 'CTN',
          unitPrice,
          sellingPrice: unitPrice,
          gstPercent: gstPct,
          gstAmount: Math.round(lineGst * 100) / 100,
          lineTotal: Math.round(lineTot * 100) / 100
        });
      }

      if (lineDocs.length === 0) {
        return res.status(400).json({ success: false, message: 'Valid product quantities are required' });
      }

      let invoiceNo = externalInvoiceNo && String(externalInvoiceNo).trim();
      if (!invoiceNo) {
        const seq = await getNextInvoiceNumber({ commit: true, category: 'DC' });
        invoiceNo = seq.invoiceNo;
      }

      const validOrderSources = ['CRM_SALES', 'ADMIN', 'DEALER_PORTAL', 'AMAZON', 'OTHER_MARKETPLACE', 'MANUAL_EXTERNAL', 'E_COMMERCE'];
      const resolvedSource = validOrderSources.includes(String(orderSource).toUpperCase())
        ? String(orderSource).toUpperCase()
        : 'MANUAL_EXTERNAL';

      invoiceDoc = await Invoice.create({
        invoiceNo,
        invoiceDate: orderDate ? new Date(orderDate) : new Date(),
        storeId: storeId && mongoose.Types.ObjectId.isValid(storeId) ? storeId : undefined,
        dealerId: dealerId && mongoose.Types.ObjectId.isValid(dealerId) ? dealerId : undefined,
        customerName: String(customerName).trim(),
        customerPhone: String(customerPhone || '').trim(),
        customerAddress: String(deliveryAddress || '').trim(),
        channel: resolvedSource === 'AMAZON' || resolvedSource === 'OTHER_MARKETPLACE' ? 'E_COMMERCE' : 'DIRECT',
        orderSource: resolvedSource,
        externalOrderRef: String(externalOrderRef || '').trim(),
        externalInvoiceNo: String(externalInvoiceNo || '').trim(),
        subtotal: Math.round(subtotal * 100) / 100,
        totalGst: Math.round(totalGst * 100) / 100,
        cgst: Math.round((totalGst / 2) * 100) / 100,
        sgst: Math.round((totalGst / 2) * 100) / 100,
        isGstEnabled: true,
        totalAmount: Math.round((subtotal + totalGst) * 100) / 100,
        status: externalInvoiceNo ? 'GENERATED' : 'OPEN',
        salespersonId: req.user.id,
        billingReason: `External / Manual Order (${resolvedSource})`,
        notes: orderRemarks || ''
      });

      for (const line of lineDocs) {
        await InvoiceItem.create({ invoiceId: invoiceDoc._id, ...line });
      }
    }

    const result = await ensureDispatchForInvoice(invoiceDoc._id, {
      triggerBy: req.user.id,
      assignedEmployeeId,
      scheduledDeliveryDate,
      gpsLat,
      gpsLng,
      orderSource,
      externalOrderRef,
      externalInvoiceNo,
      orderRemarks
    });

    await logAudit({
      userId: req.user.id,
      action: 'CREATE_EXTERNAL_ORDER_DISPATCH',
      entity: 'DispatchOrder',
      entityId: String(result.dispatch._id),
      recordTitle: `${result.dispatch.dispatchNo} (${orderSource})`,
      details: `Created external order dispatch for ${customerName}`,
      req
    });

    res.status(201).json({
      success: true,
      message: `External Order Dispatch ${result.dispatch.dispatchNo} created`,
      data: result.dispatch
    });
  } catch (error) {
    next(error);
  }
};

exports.getDispatches = async (req, res, next) => {
  try {
    const DispatchOrder = mongoose.model('DispatchOrder');
    const role = String(req.user.role || '').toUpperCase();
    const { status, employeeId, date, orderSource, search } = req.query;

    const query = {};
    if (role === 'DELIVERY_PERSON') {
      query.assignedEmployeeId = req.user.id;
    } else if (role === 'SALESPERSON') {
      query.salespersonId = req.user.id;
    } else if (role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Insufficient permissions' });
    }

    if (status && status !== 'ALL') query.status = status;
    if (role === 'ADMIN' && employeeId) query.assignedEmployeeId = employeeId;
    if (orderSource && orderSource !== 'ALL') query.orderSource = orderSource;

    if (date) {
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(date);
      end.setHours(23, 59, 59, 999);
      query.scheduledDeliveryDate = { $gte: start, $lte: end };
    }

    if (search && String(search).trim()) {
      const rx = new RegExp(String(search).trim(), 'i');
      query.$or = [
        { dispatchNo: rx },
        { invoiceNo: rx },
        { customerName: rx },
        { shopName: rx },
        { customerPhone: rx },
        { externalOrderRef: rx }
      ];
    }

    const dispatches = await DispatchOrder.find(query)
      .populate('assignedEmployeeId', 'name employeeId username phone isActive')
      .populate('salespersonId', 'name email phone')
      .sort({ scheduledDeliveryDate: 1, createdAt: -1 })
      .limit(250)
      .lean();

    res.json({ success: true, data: dispatches });
  } catch (error) {
    next(error);
  }
};

exports.getDispatchDetails = async (req, res, next) => {
  try {
    const { id } = req.params;
    const DispatchOrder = mongoose.model('DispatchOrder');
    const Invoice = mongoose.model('Invoice');
    const InvoiceItem = mongoose.model('InvoiceItem');
    const DispatchStockAllocation = mongoose.model('DispatchStockAllocation');
    const DispatchDateChange = mongoose.model('DispatchDateChange');
    const DeliveryProof = mongoose.model('DeliveryProof');
    const EmployeeStockCustody = mongoose.model('EmployeeStockCustody');
    const ReturnModel = mongoose.model('Return');
    const AuditLog = mongoose.model('AuditLog');

    const dispatch = await DispatchOrder.findById(id)
      .populate('assignedEmployeeId', 'name employeeId username phone email isActive')
      .populate('salespersonId', 'name email phone')
      .populate('storeId', 'name ownerName address phone gstNumber latitude longitude')
      .populate('dealerId', 'companyName phone gstNumber address')
      .lean();

    assertDispatchAccess(dispatch, req.user);

    const [invoice, invoiceItems, allocations, dateChanges, proof, custody, returnsList, auditLogs] = await Promise.all([
      dispatch.invoiceId ? Invoice.findById(dispatch.invoiceId).lean() : Promise.resolve(null),
      dispatch.invoiceId ? InvoiceItem.find({ invoiceId: dispatch.invoiceId }).populate('productId', 'name sku unit').lean() : Promise.resolve([]),
      DispatchStockAllocation.find({ dispatchId: dispatch._id }).populate('productId', 'name sku unit').lean(),
      DispatchDateChange.find({ dispatchId: dispatch._id }).populate('changedBy', 'name employeeId username role').sort({ changedAt: -1 }).lean(),
      DeliveryProof.findOne({ dispatchId: dispatch._id }).populate('employeeId', 'name employeeId username').lean(),
      EmployeeStockCustody.find({ dispatchId: dispatch._id }).populate('productId', 'name sku unit').lean(),
      ReturnModel.find({ dispatchId: dispatch._id }).populate('items.productId', 'name sku').sort({ createdAt: -1 }).lean(),
      AuditLog.find({ entityId: String(dispatch._id) }).populate('userId', 'name employeeId role').sort({ createdAt: -1 }).limit(50).lean()
    ]);

    res.json({
      success: true,
      data: {
        dispatch,
        invoice,
        invoiceItems,
        allocations,
        dateChanges,
        proof,
        custody,
        returns: returnsList,
        activityHistory: auditLogs
      }
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};

exports.assignDeliveryPerson = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { employeeId, scheduledDeliveryDate, gpsLat, gpsLng } = req.body;

    if (!employeeId) {
      return res.status(400).json({ success: false, message: 'Active Delivery Person is required' });
    }

    const User = mongoose.model('User');
    const DispatchOrder = mongoose.model('DispatchOrder');
    const Invoice = mongoose.model('Invoice');

    const employee = await User.findOne({ _id: employeeId, role: 'DELIVERY_PERSON', isActive: true }).lean();
    if (!employee) {
      return res.status(400).json({ success: false, message: 'Selected Delivery Person is inactive or not found' });
    }

    const dispatch = await DispatchOrder.findById(id);
    if (!dispatch) return res.status(404).json({ success: false, message: 'Dispatch not found' });

    if (['OUT_FOR_DELIVERY', 'DELIVERED', 'RECONCILED', 'CANCELLED'].includes(dispatch.status)) {
      return res.status(400).json({ success: false, message: `Cannot reassign dispatch in ${dispatch.status} status` });
    }

    const previousEmployeeId = dispatch.assignedEmployeeId ? String(dispatch.assignedEmployeeId) : null;
    dispatch.assignedEmployeeId = employee._id;
    dispatch.assignedBy = req.user.id;
    dispatch.assignedAt = new Date();
    if (scheduledDeliveryDate) {
      dispatch.scheduledDeliveryDate = new Date(scheduledDeliveryDate);
      if (!dispatch.originalDeliveryDate) dispatch.originalDeliveryDate = dispatch.scheduledDeliveryDate;
    }
    if (gpsLat !== undefined && gpsLat !== null && gpsLat !== '') dispatch.gpsLat = Number(gpsLat);
    if (gpsLng !== undefined && gpsLng !== null && gpsLng !== '') dispatch.gpsLng = Number(gpsLng);
    if (dispatch.status === 'PENDING_ASSIGNMENT') dispatch.status = 'ASSIGNED';
    await dispatch.save();

    await Invoice.updateOne({ _id: dispatch.invoiceId }, { $set: { fulfillmentStatus: dispatch.status } });

    await recordWorkflowCalendarEvent({
      eventType: 'DISPATCH_ASSIGNED',
      title: `Assigned to ${employee.name}: ${dispatch.dispatchNo} (${dispatch.shopName || dispatch.customerName})`,
      description: `Scheduled ${new Date(dispatch.scheduledDeliveryDate).toLocaleDateString('en-IN')}`,
      eventDate: dispatch.scheduledDeliveryDate || new Date(),
      dispatchId: dispatch._id,
      invoiceId: dispatch.invoiceId,
      customerName: dispatch.shopName || dispatch.customerName,
      assignedEmployeeId: employee._id,
      salespersonId: dispatch.salespersonId || null,
      status: dispatch.status,
      createdBy: req.user.id
    });

    await notifyUsers({
      userIds: [employee._id],
      type: 'DISPATCH_ASSIGNED',
      title: 'NEW DISPATCH ASSIGNED',
      message: formatDispatchAssignmentMessage(dispatch),
      metadata: {
        dispatchId: String(dispatch._id),
        dispatchNo: dispatch.dispatchNo,
        invoiceId: String(dispatch.invoiceId),
        invoiceNo: dispatch.invoiceNo,
        actionLabel: 'VIEW DISPATCH',
        actionUrl: `/delivery/dispatches/${dispatch._id}`
      }
    });

    if (previousEmployeeId && previousEmployeeId !== String(employee._id)) {
      await notifyUsers({
        userIds: [previousEmployeeId],
        type: 'DISPATCH_REASSIGNED',
        title: `Dispatch Reassigned — ${dispatch.dispatchNo}`,
        message: `Dispatch ${dispatch.dispatchNo} has been reassigned to another employee.`,
        metadata: { dispatchId: String(dispatch._id), dispatchNo: dispatch.dispatchNo }
      });
    }

    await logAudit({
      userId: req.user.id,
      action: 'ASSIGN_DISPATCH',
      entity: 'DispatchOrder',
      entityId: String(dispatch._id),
      recordTitle: dispatch.dispatchNo,
      details: `Assigned to ${employee.name} (${employee.employeeId})`,
      req
    });

    res.json({ success: true, message: `Dispatch assigned to ${employee.name}`, data: dispatch });
  } catch (error) {
    next(error);
  }
};

exports.changeDeliveryDate = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { newDate, reason } = req.body;
    if (!newDate) return res.status(400).json({ success: false, message: 'New delivery date is required' });
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'Reason for delivery date change is required' });
    }

    const DispatchOrder = mongoose.model('DispatchOrder');
    const DispatchDateChange = mongoose.model('DispatchDateChange');

    const dispatch = await DispatchOrder.findById(id);
    assertDispatchAccess(dispatch, req.user);

    if (['DELIVERED', 'RECONCILED', 'CANCELLED'].includes(dispatch.status)) {
      return res.status(400).json({ success: false, message: `Cannot change delivery date when ${dispatch.status}` });
    }

    const originalDate = dispatch.scheduledDeliveryDate || dispatch.createdAt || new Date();
    const parsedNew = new Date(newDate);
    if (isNaN(parsedNew.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid new date format' });
    }

    const historyRow = await DispatchDateChange.create({
      dispatchId: dispatch._id,
      originalDate,
      newDate: parsedNew,
      reason: String(reason).trim(),
      changedBy: req.user.id,
      changedAt: new Date()
    });

    if (!dispatch.originalDeliveryDate) dispatch.originalDeliveryDate = originalDate;
    dispatch.scheduledDeliveryDate = parsedNew;
    await dispatch.save();

    await recordWorkflowCalendarEvent({
      eventType: 'DATE_CHANGED',
      title: `Date Changed (${dispatch.dispatchNo}): ${parsedNew.toLocaleDateString('en-IN')}`,
      description: `${dispatch.shopName || dispatch.customerName} • Reason: ${String(reason).trim()}`,
      eventDate: parsedNew,
      dispatchId: dispatch._id,
      invoiceId: dispatch.invoiceId,
      customerName: dispatch.shopName || dispatch.customerName,
      assignedEmployeeId: dispatch.assignedEmployeeId || null,
      salespersonId: dispatch.salespersonId || null,
      status: dispatch.status,
      createdBy: req.user.id
    });

    const adminIds = await getActiveAdminIds();
    await notifyUsers({
      userIds: adminIds,
      type: 'DELIVERY_DATE_CHANGED',
      title: `Delivery Date Changed — ${dispatch.dispatchNo}`,
      message: `${req.user.name} (${req.user.employeeId || req.user.role}) rescheduled ${dispatch.dispatchNo} from ${new Date(originalDate).toLocaleDateString('en-IN')} to ${parsedNew.toLocaleDateString('en-IN')}. Reason: ${String(reason).trim()}`,
      metadata: {
        dispatchId: String(dispatch._id),
        dispatchNo: dispatch.dispatchNo,
        originalDate,
        newDate: parsedNew,
        reason: String(reason).trim(),
        actionUrl: `/admin/dispatches/${dispatch._id}`
      }
    });

    await logAudit({
      userId: req.user.id,
      action: 'CHANGE_DELIVERY_DATE',
      entity: 'DispatchOrder',
      entityId: String(dispatch._id),
      recordTitle: dispatch.dispatchNo,
      details: `Rescheduled from ${new Date(originalDate).toLocaleDateString('en-IN')} to ${parsedNew.toLocaleDateString('en-IN')}: ${String(reason).trim()}`,
      req
    });

    res.json({
      success: true,
      message: 'Delivery date updated and Admin notified',
      data: { dispatch, dateChange: historyRow }
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};

exports.takeFifoAllocation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { policy = 'FIFO', preview = false } = req.body || {};
    const result = await calculateAndAllocateStock({
      dispatchId: id,
      policy,
      userId: req.user.id,
      userRole: req.user.role,
      reserve: !preview
    });
    res.json({ success: true, data: result });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};

exports.confirmProductItem = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { productId } = req.body;
    if (!productId) return res.status(400).json({ success: false, message: 'productId is required' });

    const result = await confirmProductAllocation({
      dispatchId: id,
      productId,
      employeeId: req.user.id,
      userRole: req.user.role,
      req
    });
    res.json({
      success: true,
      message: result.alreadyConfirmed ? 'Product already confirmed' : 'Product stock confirmed',
      data: result
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};

exports.takeToDelivery = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await executeTakeToDelivery({
      dispatchId: id,
      employeeId: req.user.id,
      userRole: req.user.role,
      req
    });
    res.json({
      success: true,
      message: result.alreadyTaken ? 'Dispatch already in custody / out for delivery' : 'Stock transferred to delivery custody',
      data: result.dispatch
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};

exports.markDelivered = async (req, res, next) => {
  try {
    const { id } = req.params;
    const DispatchOrder = mongoose.model('DispatchOrder');
    const DeliveryProof = mongoose.model('DeliveryProof');
    const DispatchStockAllocation = mongoose.model('DispatchStockAllocation');
    const EmployeeStockCustody = mongoose.model('EmployeeStockCustody');
    const Invoice = mongoose.model('Invoice');

    const dispatch = await DispatchOrder.findById(id);
    assertDispatchAccess(dispatch, req.user);

    if (dispatch.status === 'DELIVERED' || dispatch.status === 'RECONCILED') {
      return res.status(400).json({ success: false, message: 'Dispatch already marked Delivered' });
    }
    if (dispatch.status !== 'OUT_FOR_DELIVERY') {
      return res.status(400).json({ success: false, message: 'Complete TAKE TO DELIVERY before marking Delivered' });
    }

    const uploadedPath = req.file ? `/${process.env.UPLOAD_DIR || 'uploads'}/${req.file.filename}` : '';
    const photoUrl = uploadedPath || String(req.body.photoUrl || '').trim();
    const remarks = String(req.body.remarks || '').trim();

    if (!photoUrl) {
      return res.status(400).json({ success: false, message: 'Delivery proof photograph is required' });
    }
    if (!remarks) {
      return res.status(400).json({ success: false, message: 'Delivery remarks are required' });
    }

    let parsedItems = [];
    if (req.body.deliveredItems) {
      parsedItems = typeof req.body.deliveredItems === 'string'
        ? JSON.parse(req.body.deliveredItems)
        : req.body.deliveredItems;
    }

    const deliveredItemsNormalized = (dispatch.items || []).map(it => {
      const match = Array.isArray(parsedItems)
        ? parsedItems.find(p => String(p.productId) === String(it.productId))
        : null;
      const qty = match && match.deliveredQty !== undefined ? Number(match.deliveredQty) : Number(it.allocatedQty || it.requiredQty || 0);
      return {
        productId: it.productId,
        productName: it.productName,
        deliveredQty: Math.max(0, Math.min(qty, Number(it.allocatedQty || it.requiredQty || qty)))
      };
    });

    const deliveredAt = req.body.deliveredAt ? new Date(req.body.deliveredAt) : new Date();
    const lat = req.body.latitude !== undefined && req.body.latitude !== '' ? Number(req.body.latitude) : null;
    const lng = req.body.longitude !== undefined && req.body.longitude !== '' ? Number(req.body.longitude) : null;

    const proof = await DeliveryProof.create({
      dispatchId: dispatch._id,
      invoiceId: dispatch.invoiceId,
      employeeId: dispatch.assignedEmployeeId || req.user.id,
      photoUrl,
      remarks,
      deliveredAt,
      latitude: lat,
      longitude: lng,
      deliveredItems: deliveredItemsNormalized
    });

    // Update item & custody quantities (do NOT auto-classify undelivered items as returned; employee submits return manually)
    for (const it of dispatch.items) {
      const dItem = deliveredItemsNormalized.find(d => String(d.productId) === String(it.productId));
      const dQty = dItem ? dItem.deliveredQty : 0;
      it.deliveredQty = dQty;

      // Distribute delivered qty across EmployeeStockCustody lots for this product
      let toApply = dQty;
      const custodyLots = await EmployeeStockCustody.find({ dispatchId: dispatch._id, productId: it.productId });
      for (const cLot of custodyLots) {
        if (toApply <= 0) break;
        const canApply = Math.min(toApply, Number(cLot.remainingQty || cLot.takenQty || 0));
        cLot.deliveredQty = Number(cLot.deliveredQty || 0) + canApply;
        cLot.remainingQty = Math.max(0, Number(cLot.takenQty || 0) - cLot.deliveredQty - Number(cLot.returnedQty || 0) - Number(cLot.adjustedQty || 0));
        cLot.status = cLot.remainingQty === 0 ? 'RECONCILED' : 'WITH_EMPLOYEE';
        await cLot.save();
        toApply -= canApply;
      }
    }

    const allReconciled = await EmployeeStockCustody.countDocuments({ dispatchId: dispatch._id, remainingQty: { $gt: 0 } }) === 0;
    dispatch.status = 'DELIVERED';
    dispatch.deliveredAt = deliveredAt;
    dispatch.deliveredBy = req.user.id;
    dispatch.reconciliationStatus = allReconciled ? 'RECONCILED' : 'PENDING';
    await dispatch.save();

    await DispatchStockAllocation.updateMany(
      { dispatchId: dispatch._id, status: 'TAKEN_TO_DELIVERY' },
      { $set: { status: 'DELIVERED' } }
    );

    await Invoice.updateOne({ _id: dispatch.invoiceId }, { $set: { fulfillmentStatus: 'DELIVERED' } });

    await recordWorkflowCalendarEvent({
      eventType: 'DELIVERED',
      title: `Delivered: ${dispatch.dispatchNo} (${dispatch.shopName || dispatch.customerName})`,
      description: `Remarks: ${remarks}`,
      eventDate: deliveredAt,
      dispatchId: dispatch._id,
      invoiceId: dispatch.invoiceId,
      customerName: dispatch.shopName || dispatch.customerName,
      assignedEmployeeId: dispatch.assignedEmployeeId || req.user.id,
      salespersonId: dispatch.salespersonId || null,
      status: 'DELIVERED',
      createdBy: req.user.id
    });

    const prodSummary = deliveredItemsNormalized.map(i => `${i.productName} x ${i.deliveredQty}`).join(', ');
    const adminIds = await getActiveAdminIds();
    const recipients = [...adminIds, dispatch.salespersonId].filter(Boolean);
    await notifyUsers({
      userIds: recipients,
      type: 'DELIVERY_COMPLETED',
      title: 'DELIVERY SUCCESSFULLY COMPLETED',
      message: `${dispatch.dispatchNo} (Invoice ${dispatch.invoiceNo}) delivered to ${dispatch.shopName || dispatch.customerName} by ${req.user.name}. Items: ${prodSummary}. Time: ${deliveredAt.toLocaleString('en-IN')}. Remarks: ${remarks}`,
      metadata: {
        dispatchId: String(dispatch._id),
        dispatchNo: dispatch.dispatchNo,
        invoiceId: String(dispatch.invoiceId),
        invoiceNo: dispatch.invoiceNo,
        photoUrl,
        latitude: lat,
        longitude: lng,
        deliveredItems: deliveredItemsNormalized,
        actionLabel: 'VIEW DELIVERY DETAILS',
        actionUrl: `/admin/dispatches/${dispatch._id}`
      }
    });

    await logAudit({
      userId: req.user.id,
      action: 'DELIVERY_COMPLETED',
      entity: 'DispatchOrder',
      entityId: String(dispatch._id),
      recordTitle: dispatch.dispatchNo,
      details: `Delivery completed at ${deliveredAt.toISOString()} (${prodSummary})`,
      req
    });

    res.json({ success: true, message: 'Delivery confirmed successfully', data: { dispatch, proof } });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};

exports.submitManualReturn = async (req, res, next) => {
  try {
    const { id } = req.params;
    const DispatchOrder = mongoose.model('DispatchOrder');
    const ReturnModel = mongoose.model('Return');
    const EmployeeStockCustody = mongoose.model('EmployeeStockCustody');
    const Product = mongoose.model('Product');

    const dispatch = await DispatchOrder.findById(id);
    assertDispatchAccess(dispatch, req.user);

    const { productId, batchId = '', stockId = '', quantity, condition = 'SALEABLE', reason = 'Undelivered Return', remarks = '' } = req.body;
    const qty = Number(quantity || 0);
    if (!productId || qty <= 0) {
      return res.status(400).json({ success: false, message: 'Valid productId and return quantity (> 0) are required' });
    }

    const custodyFilter = { dispatchId: dispatch._id, productId };
    let custodyRows = batchId
      ? await EmployeeStockCustody.find({ ...custodyFilter, batchId })
      : await EmployeeStockCustody.find(custodyFilter);

    let totalRemaining = custodyRows.reduce((s, r) => s + Number(r.remainingQty || 0), 0);
    if (batchId && totalRemaining < qty) {
      const allProductCustody = await EmployeeStockCustody.find(custodyFilter);
      const allRemaining = allProductCustody.reduce((s, r) => s + Number(r.remainingQty || 0), 0);
      if (allRemaining >= qty) {
        custodyRows = allProductCustody.filter(r => Number(r.remainingQty || 0) > 0);
        totalRemaining = allRemaining;
      }
    }

    if (custodyRows.length > 0 && qty > totalRemaining) {
      return res.status(400).json({
        success: false,
        message: `Return quantity (${qty}) exceeds employee custody remaining quantity (${totalRemaining})`
      });
    }

    const prod = await Product.findById(productId).select('name').lean();
    const uploadedPath = req.file ? `/${process.env.UPLOAD_DIR || 'uploads'}/${req.file.filename}` : (req.body.photoUrl || '');
    const returnNo = `RET-DEL-${Date.now().toString().slice(-6)}`;
    const validCondition = ['SALEABLE', 'DAMAGED', 'EXPIRED'].includes(String(condition).toUpperCase())
      ? String(condition).toUpperCase()
      : 'SALEABLE';

    const returnDoc = await ReturnModel.create({
      returnNo,
      dealerId: dispatch.dealerId || undefined,
      storeId: dispatch.storeId || undefined,
      invoiceId: dispatch.invoiceId || undefined,
      dispatchId: dispatch._id,
      employeeUserId: dispatch.assignedEmployeeId || req.user.id,
      type: 'DELIVERY_RETURN',
      items: [{
        productId,
        productName: prod?.name || 'Product',
        stockId: stockId || custodyRows[0]?.stockId || '',
        batchId: batchId || custodyRows[0]?.batchId || '',
        quantity: qty,
        condition: validCondition,
        reason
      }],
      status: 'PENDING',
      verificationStatus: 'PENDING_INSPECTION',
      photoUrl: uploadedPath,
      notes: remarks || reason
    });

    // Update custody & dispatch returned counter (warehouse stock stays untouched until Admin verification!)
    let remToLog = qty;
    for (const c of custodyRows) {
      if (remToLog <= 0) break;
      const take = Math.min(remToLog, Number(c.remainingQty || 0));
      c.returnedQty = Number(c.returnedQty || 0) + take;
      c.remainingQty = Math.max(0, Number(c.takenQty || 0) - Number(c.deliveredQty || 0) - c.returnedQty - Number(c.adjustedQty || 0));
      c.status = c.remainingQty === 0 ? 'RECONCILED' : 'WITH_EMPLOYEE';
      await c.save();
      remToLog -= take;
    }

    const dItem = dispatch.items.find(i => String(i.productId) === String(productId));
    if (dItem) dItem.returnedQty = Number(dItem.returnedQty || 0) + qty;
    if (dispatch.status === 'DELIVERED' || dispatch.status === 'OUT_FOR_DELIVERY') {
      dispatch.status = 'RETURN_SUBMITTED';
    }
    await dispatch.save();

    await recordWorkflowCalendarEvent({
      eventType: 'RETURN_SUBMITTED',
      title: `Return Submitted (${returnNo}): ${dispatch.dispatchNo}`,
      description: `${prod?.name || 'Product'} x ${qty} (${validCondition}) — Pending Admin Verification`,
      eventDate: new Date(),
      dispatchId: dispatch._id,
      invoiceId: dispatch.invoiceId,
      customerName: dispatch.shopName || dispatch.customerName,
      assignedEmployeeId: dispatch.assignedEmployeeId || req.user.id,
      salespersonId: dispatch.salespersonId || null,
      status: 'RETURN_SUBMITTED',
      createdBy: req.user.id
    });

    const adminIds = await getActiveAdminIds();
    await notifyUsers({
      userIds: adminIds,
      type: 'RETURN_SUBMITTED',
      title: `Stock Return Submitted — ${returnNo}`,
      message: `${req.user.name} submitted manual return for ${dispatch.dispatchNo}: ${prod?.name || 'Product'} x ${qty} (${validCondition}). Pending inspection.`,
      metadata: {
        dispatchId: String(dispatch._id),
        returnId: String(returnDoc._id),
        returnNo,
        actionUrl: `/admin/dispatches/${dispatch._id}`
      }
    });

    await logAudit({
      userId: req.user.id,
      action: 'SUBMIT_DELIVERY_RETURN',
      entity: 'DispatchOrder',
      entityId: String(dispatch._id),
      recordTitle: returnNo,
      details: `Manual return ${qty} x ${prod?.name || productId} (${validCondition})`,
      req
    });

    res.status(201).json({ success: true, message: `Return ${returnNo} submitted for Admin verification`, data: returnDoc });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};

exports.verifyDeliveryReturn = async (req, res, next) => {
  try {
    const { returnId } = req.params;
    const { verificationStatus = 'VERIFIED', notes = '' } = req.body;
    const ReturnModel = mongoose.model('Return');
    const CompanyInventory = mongoose.model('CompanyInventory');
    const StockMovement = mongoose.model('StockMovement');
    const DispatchOrder = mongoose.model('DispatchOrder');

    const ret = await ReturnModel.findById(returnId);
    if (!ret) return res.status(404).json({ success: false, message: 'Return record not found' });

    if (ret.verificationStatus === 'VERIFIED' || ret.status === 'APPROVED') {
      return res.status(400).json({ success: false, message: 'Return already verified' });
    }

    const decision = String(verificationStatus).toUpperCase() === 'REJECTED' ? 'REJECTED' : 'VERIFIED';
    ret.verificationStatus = decision;
    ret.status = decision === 'VERIFIED' ? 'APPROVED' : 'REJECTED';
    ret.verifiedBy = req.user.name || req.user.id;
    ret.verifiedAt = new Date();
    ret.receivedAt = new Date();
    ret.receivedBy = req.user.name || req.user.id;
    if (notes) ret.notes = notes;

    if (decision === 'VERIFIED') {
      let hasSaleable = false;
      let hasDamaged = false;

      for (const item of ret.items) {
        const qty = Number(item.quantity || 0);
        if (qty <= 0) continue;
        const cond = String(item.condition || 'SALEABLE').toUpperCase();

        if (cond === 'SALEABLE') {
          hasSaleable = true;
          const lotFilter = { productId: item.productId };
          if (item.batchId) lotFilter.batchId = item.batchId;
          const targetLot = await CompanyInventory.findOne(lotFilter).sort({ createdAt: -1 });
          if (targetLot) {
            targetLot.quantity = Number(targetLot.quantity || 0) + qty;
            await targetLot.save();
          } else {
            await CompanyInventory.create({
              stockId: item.stockId || `STK-RET-${Date.now().toString().slice(-4)}`,
              batchId: item.batchId || `BATCH-RET-${Date.now().toString().slice(-4)}`,
              productId: item.productId,
              itemName: item.productName || 'Returned Stock',
              category: 'Finished Goods',
              quantity: qty,
              status: 'Available',
              notes: `Verified saleable return (${ret.returnNo})`
            });
          }

          await StockMovement.create({
            productId: item.productId,
            type: 'IN',
            quantity: qty,
            referenceId: ret.returnNo,
            notes: `[STOCK RECEIVE] Verified Saleable Return (${ret.returnNo}) restored to warehouse`
          });
        } else {
          hasDamaged = true;
          await CompanyInventory.create({
            stockId: `SCRAP-${Date.now().toString().slice(-5)}`,
            batchId: item.batchId || 'SCRAP',
            productId: item.productId,
            itemName: `${item.productName || 'Item'} (${cond})`,
            category: 'Damaged / Scrap',
            quantity: qty,
            status: cond,
            storageLocation: 'Scrap & Damage Hold',
            notes: `Isolated ${cond} return from ${ret.returnNo}`
          });

          await StockMovement.create({
            productId: item.productId,
            type: 'ADJUSTMENT',
            quantity: qty,
            referenceId: ret.returnNo,
            notes: `[DAMAGED RETURN HOLD] ${cond} return (${ret.returnNo}) kept separate from saleable stock`
          });
        }
      }

      ret.receiveDestination = hasSaleable && !hasDamaged ? 'WAREHOUSE_STOCK' : (hasDamaged ? 'DAMAGED_SCRAP' : 'WAREHOUSE_STOCK');
    }

    await ret.save();

    if (ret.dispatchId) {
      const dispatch = await DispatchOrder.findById(ret.dispatchId);
      if (dispatch) {
        await recordWorkflowCalendarEvent({
          eventType: 'RETURN_VERIFIED',
          title: `Return ${decision}: ${ret.returnNo}`,
          description: `${dispatch.dispatchNo} • ${ret.receiveDestination || decision}`,
          eventDate: new Date(),
          dispatchId: dispatch._id,
          invoiceId: dispatch.invoiceId,
          customerName: dispatch.shopName || dispatch.customerName,
          assignedEmployeeId: dispatch.assignedEmployeeId || null,
          salespersonId: dispatch.salespersonId || null,
          status: decision,
          createdBy: req.user.id
        });
      }
    }

    await logAudit({
      userId: req.user.id,
      action: 'VERIFY_DELIVERY_RETURN',
      entity: 'Return',
      entityId: String(ret._id),
      recordTitle: ret.returnNo,
      details: `Return ${ret.returnNo} ${decision} -> ${ret.receiveDestination || 'N/A'}`,
      req
    });

    res.json({ success: true, message: `Return ${ret.returnNo} ${decision.toLowerCase()}`, data: ret });
  } catch (error) {
    next(error);
  }
};

exports.reconcileDispatchCustody = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { adjustments = [], discrepancyNotes = '' } = req.body;
    const DispatchOrder = mongoose.model('DispatchOrder');
    const EmployeeStockCustody = mongoose.model('EmployeeStockCustody');

    const dispatch = await DispatchOrder.findById(id);
    if (!dispatch) return res.status(404).json({ success: false, message: 'Dispatch not found' });

    const custodyRows = await EmployeeStockCustody.find({ dispatchId: dispatch._id });
    for (const row of custodyRows) {
      const adj = Array.isArray(adjustments)
        ? adjustments.find(a => String(a.custodyId || a.productId) === String(row._id) || String(a.productId) === String(row.productId))
        : null;
      if (adj && adj.adjustedQty !== undefined) {
        if (!adj.reason || !String(adj.reason).trim()) {
          return res.status(400).json({ success: false, message: 'Reason is required for stock adjustment' });
        }
        row.adjustedQty = Number(adj.adjustedQty || 0);
        row.adjustmentReason = String(adj.reason).trim();
        row.remainingQty = Math.max(0, Number(row.takenQty || 0) - Number(row.deliveredQty || 0) - Number(row.returnedQty || 0) - row.adjustedQty);
        row.reconciledBy = req.user.id;
        row.reconciledAt = new Date();
      }
      row.status = row.remainingQty === 0 ? 'RECONCILED' : 'DISCREPANCY';
      await row.save();

      const item = dispatch.items.find(i => String(i.productId) === String(row.productId));
      if (item && adj) item.adjustmentQty = Number(adj.adjustedQty || 0);
    }

    const totalRemaining = custodyRows.reduce((s, r) => s + Number(r.remainingQty || 0), 0);
    dispatch.reconciliationStatus = totalRemaining === 0 ? 'RECONCILED' : 'DISCREPANCY';
    if (totalRemaining === 0) dispatch.status = 'RECONCILED';
    if (discrepancyNotes) dispatch.discrepancyNotes = discrepancyNotes;
    dispatch.reconciledBy = req.user.id;
    dispatch.reconciledAt = new Date();
    await dispatch.save();

    await logAudit({
      userId: req.user.id,
      action: 'RECONCILE_DISPATCH_CUSTODY',
      entity: 'DispatchOrder',
      entityId: String(dispatch._id),
      recordTitle: dispatch.dispatchNo,
      details: `Reconciliation status: ${dispatch.reconciliationStatus}. Remaining unaccounted: ${totalRemaining}`,
      req
    });

    res.json({
      success: true,
      message: totalRemaining === 0 ? 'Dispatch custody fully reconciled' : `Discrepancy flagged (${totalRemaining} remaining)`,
      data: { dispatch, custody: custodyRows, remainingUnaccounted: totalRemaining }
    });
  } catch (error) {
    next(error);
  }
};

exports.getReconciliationSummary = async (req, res, next) => {
  try {
    const EmployeeStockCustody = mongoose.model('EmployeeStockCustody');
    const rows = await EmployeeStockCustody.find({})
      .populate('employeeId', 'name employeeId username phone')
      .populate('dispatchId', 'dispatchNo invoiceNo customerName status scheduledDeliveryDate')
      .populate('productId', 'name sku unit')
      .sort({ updatedAt: -1 })
      .limit(300)
      .lean();

    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
};

exports.downloadDispatchInvoicePdf = async (req, res, next) => {
  try {
    const { id } = req.params;
    const DispatchOrder = mongoose.model('DispatchOrder');
    const Invoice = mongoose.model('Invoice');
    const InvoiceItem = mongoose.model('InvoiceItem');
    const Store = mongoose.model('Store');
    const Dealer = mongoose.model('Dealer');
    const Product = mongoose.model('Product');

    const dispatch = await DispatchOrder.findById(id).lean();
    assertDispatchAccess(dispatch, req.user);

    if (!dispatch.invoiceId) {
      return res.status(404).json({ success: false, message: 'No invoice linked to this dispatch' });
    }

    const invoice = await Invoice.findById(dispatch.invoiceId).lean();
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Original invoice not found' });
    }

    if (invoice.originalPdfPath) {
      const absPath = path.resolve(process.cwd(), invoice.originalPdfPath.replace(/^\//, ''));
      if (fs.existsSync(absPath)) {
        res.contentType('application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="Original_Invoice_${invoice.invoiceNo}.pdf"`);
        return res.sendFile(absPath);
      }
    }

    // Deterministic rebuild from stored original invoice & snapshot (never creates a second invoice)
    const [items, store, dealer] = await Promise.all([
      InvoiceItem.find({ invoiceId: invoice._id }).lean(),
      invoice.storeId ? Store.findById(invoice.storeId).lean() : Promise.resolve(null),
      invoice.dealerId ? Dealer.findById(invoice.dealerId).populate('userId', 'name email').lean() : Promise.resolve(null)
    ]);
    const pids = items.map(i => i.productId).filter(Boolean);
    const prods = pids.length > 0 ? await Product.find({ _id: { $in: pids } }).lean() : [];
    const prodMap = new Map(prods.map(p => [String(p._id), p]));

    const hydratedInvoice = {
      ...invoice,
      store,
      dealer: dealer ? { ...dealer, user: dealer.userId || null } : null,
      items: items.map(it => ({ ...it, product: it.productId ? prodMap.get(String(it.productId)) || null : null }))
    };

    const company = {
      name: 'MANSARA FOODS PVT. LTD.',
      address: process.env.COMPANY_ADDRESS || 'Chennai, Tamil Nadu',
      gstNumber: process.env.COMPANY_GST || '33AAUCM3644B1ZJ',
      phone: process.env.COMPANY_PHONE || '+91 98400 00000',
      email: process.env.COMPANY_EMAIL || 'support@mansarafoods.com'
    };

    const isDealerRetailSlip = !!(hydratedInvoice.dealerId && hydratedInvoice.channel === 'RETAIL');
    const html = isDealerRetailSlip
      ? buildSimpleRetailInvoiceHtml(company, hydratedInvoice)
      : buildInvoiceHtml(company, hydratedInvoice);

    try {
      const pdfBuffer = await generateInvoicePdf(html);
      res.contentType('application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Original_Invoice_${invoice.invoiceNo}.pdf"`);
      return res.send(pdfBuffer);
    } catch (_) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `inline; filename="Original_Invoice_${invoice.invoiceNo}.html"`);
      return res.send(html);
    }
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};
