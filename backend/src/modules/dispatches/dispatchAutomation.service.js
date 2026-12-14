// src/modules/dispatches/dispatchAutomation.service.js
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { generateInvoicePdf } = require('../../utils/pdfGenerator');
const { buildInvoiceHtml, buildSimpleRetailInvoiceHtml } = require('../../utils/pdfTemplate');

let webPush = null;
try {
  webPush = require('web-push');
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    webPush.setVapidDetails(
      process.env.VAPID_SUBJECT || 'mailto:support@mansarafoods.com',
      process.env.VAPID_PUBLIC_KEY,
      process.env.VAPID_PRIVATE_KEY
    );
  }
} catch (_) {
  webPush = null;
}

const getNextDispatchNo = async () => {
  const DispatchOrder = mongoose.model('DispatchOrder');
  const year = new Date().getFullYear();
  const prefix = `DSP-${year}-`;
  const existing = await DispatchOrder.find({ dispatchNo: new RegExp(`^${prefix}\\d+$`) })
    .select('dispatchNo')
    .lean();
  let maxNum = 0;
  for (const row of existing) {
    const m = String(row.dispatchNo || '').match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
};

const notifyUsers = async ({ userIds = [], type = 'SYSTEM', title, message, metadata = {} }) => {
  const Notification = mongoose.model('Notification');
  const PushSubscription = mongoose.models.PushSubscription;
  const uniqueIds = [...new Set((userIds || []).filter(Boolean).map(id => String(id)))];
  if (uniqueIds.length === 0) return [];

  const created = [];
  for (const uid of uniqueIds) {
    try {
      const doc = await Notification.create({
        userId: uid,
        type,
        title,
        message,
        metadata
      });
      created.push(doc);

      if (webPush && PushSubscription && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
        const subs = await PushSubscription.find({ userId: uid }).lean().catch(() => []);
        for (const sub of subs) {
          webPush.sendNotification(
            { endpoint: sub.endpoint, keys: sub.keys },
            JSON.stringify({ title, body: message, url: metadata?.actionUrl || '/delivery/dashboard', data: metadata })
          ).catch(() => null);
        }
      }
    } catch (err) {
      console.warn('[DispatchNotif] Failed notifying user', uid, err.message);
    }
  }
  return created;
};

const getActiveAdminIds = async () => {
  const User = mongoose.model('User');
  const admins = await User.find({ role: 'ADMIN', isActive: { $ne: false } }).select('_id').lean();
  return admins.map(a => String(a._id));
};

const getActiveSalespersonIds = async () => {
  const User = mongoose.model('User');
  const reps = await User.find({ role: 'SALESPERSON', isActive: { $ne: false } }).select('_id').lean();
  return reps.map(r => String(r._id));
};

const getDispatchActionUrl = (role, dispatchId) => {
  const r = String(role || '').toUpperCase();
  if (r === 'SALESPERSON') return `/sales/dispatches/${dispatchId}`;
  if (r === 'ADMIN') return `/admin/dispatches/${dispatchId}`;
  return `/delivery/dispatches/${dispatchId}`;
};

const checkAndNotifyUnclaimedDispatches = async ({ maxAgeMinutes } = {}) => {
  const DispatchOrder = mongoose.model('DispatchOrder');
  const envMins = Number(process.env.UNCLAIMED_DISPATCH_ALERT_MINUTES);
  const thresholdMins = maxAgeMinutes !== undefined && maxAgeMinutes !== null
    ? Math.max(0, Number(maxAgeMinutes))
    : (Number.isFinite(envMins) && envMins >= 0 ? envMins : 60);

  const cutoff = new Date(Date.now() - thresholdMins * 60 * 1000);
  const candidates = await DispatchOrder.find({
    status: 'PENDING_ASSIGNMENT',
    assignedEmployeeId: null,
    unclaimedAlertSentAt: null,
    createdAt: { $lte: cutoff }
  }).lean();

  if (!candidates || candidates.length === 0) {
    return { alertsSent: 0, dispatches: [] };
  }

  const adminIds = await getActiveAdminIds();
  const alerted = [];
  const now = new Date();

  for (const d of candidates) {
    const locked = await DispatchOrder.findOneAndUpdate(
      { _id: d._id, status: 'PENDING_ASSIGNMENT', unclaimedAlertSentAt: null },
      { $set: { unclaimedAlertSentAt: now } },
      { new: true }
    ).lean();
    if (!locked) continue;

    await notifyUsers({
      userIds: adminIds,
      type: 'UNCLAIMED_DISPATCH',
      title: `UNCLAIMED DELIVERY ALERT — ${locked.dispatchNo}`,
      message: `No sales executive has taken responsibility for Dispatch ${locked.dispatchNo} (Invoice ${locked.invoiceNo || '-'}, ${locked.shopName || locked.customerName}, ${locked.totalCartons || 0} cartons). Please allocate or reassign delivery.`,
      metadata: {
        dispatchId: String(locked._id),
        dispatchNo: locked.dispatchNo,
        invoiceId: locked.invoiceId ? String(locked.invoiceId) : '',
        invoiceNo: locked.invoiceNo || '',
        actionLabel: 'ALLOCATE DELIVERY',
        actionUrl: `/admin/dispatches/${locked._id}`
      }
    });
    alerted.push(locked);
  }

  return { alertsSent: alerted.length, dispatches: alerted };
};

const recordWorkflowCalendarEvent = async ({
  eventType,
  title,
  description = '',
  eventDate = new Date(),
  dispatchId = null,
  invoiceId = null,
  customerName = '',
  assignedEmployeeId = null,
  salespersonId = null,
  status = 'SCHEDULED',
  createdBy = null
}) => {
  const WorkflowCalendarEvent = mongoose.models.WorkflowCalendarEvent;
  if (!WorkflowCalendarEvent) return null;
  try {
    return await WorkflowCalendarEvent.create({
      eventType,
      title,
      description,
      eventDate: new Date(eventDate),
      dispatchId,
      invoiceId,
      customerName,
      assignedEmployeeId: assignedEmployeeId || undefined,
      salespersonId: salespersonId || undefined,
      status,
      createdBy: createdBy || undefined
    });
  } catch (err) {
    console.warn('[WorkflowCalendar] Event log failed:', err.message);
    return null;
  }
};

const persistOriginalInvoicePdf = async (invoiceDoc, companyDetails = null) => {
  if (!invoiceDoc) return null;
  const Invoice = mongoose.model('Invoice');
  const InvoiceItem = mongoose.model('InvoiceItem');
  const Store = mongoose.model('Store');
  const Dealer = mongoose.model('Dealer');
  const Product = mongoose.model('Product');

  try {
    const invId = invoiceDoc._id || invoiceDoc.id;
    const freshInv = await Invoice.findById(invId).lean();
    if (!freshInv) return null;

    if (freshInv.originalPdfPath && fs.existsSync(path.resolve(process.cwd(), freshInv.originalPdfPath.replace(/^\//, '')))) {
      return freshInv.originalPdfPath;
    }

    const [items, store, dealer] = await Promise.all([
      InvoiceItem.find({ invoiceId: invId }).lean(),
      freshInv.storeId ? Store.findById(freshInv.storeId).lean().catch(() => null) : Promise.resolve(null),
      freshInv.dealerId ? Dealer.findById(freshInv.dealerId).populate('userId', 'name email').lean().catch(() => null) : Promise.resolve(null)
    ]);

    const productIds = items.map(i => i.productId).filter(Boolean);
    const products = productIds.length > 0 ? await Product.find({ _id: { $in: productIds } }).lean() : [];
    const prodMap = new Map(products.map(p => [String(p._id), p]));

    const hydratedInvoice = {
      ...freshInv,
      store,
      dealer: dealer ? { ...dealer, user: dealer.userId || null } : null,
      items: items.map(it => ({
        ...it,
        product: it.productId ? prodMap.get(String(it.productId)) || null : null
      }))
    };

    const company = companyDetails || {
      name: 'MANSARA FOODS PVT. LTD.',
      address: process.env.COMPANY_ADDRESS || 'Chennai, Tamil Nadu',
      gstNumber: process.env.COMPANY_GST || '33AAUCM3644B1ZJ',
      phone: process.env.COMPANY_PHONE || '+91 98400 00000',
      email: process.env.COMPANY_EMAIL || 'support@mansarafoods.com'
    };

    const snapshot = {
      invoiceNo: hydratedInvoice.invoiceNo,
      invoiceDate: hydratedInvoice.invoiceDate || hydratedInvoice.createdAt,
      customerName: hydratedInvoice.customerName || store?.name || dealer?.companyName || 'Customer',
      customerPhone: hydratedInvoice.customerPhone || store?.phone || dealer?.phone || '',
      customerAddress: hydratedInvoice.customerAddress || store?.address || dealer?.address || '',
      customerGst: hydratedInvoice.customerGst || store?.gstNumber || dealer?.gstNumber || '',
      subtotal: hydratedInvoice.subtotal,
      totalGst: hydratedInvoice.totalGst,
      totalAmount: hydratedInvoice.totalAmount,
      items: hydratedInvoice.items.map(i => ({
        productName: i.product?.name || i.productName || i.name || 'Product',
        sku: i.product?.sku || '',
        quantity: i.quantity,
        unit: i.unit || 'PCS',
        unitPrice: i.unitPrice,
        sellingPrice: i.sellingPrice,
        gstPercent: i.gstPercent,
        gstAmount: i.gstAmount,
        lineTotal: i.lineTotal
      }))
    };

    const isDealerRetailSlip = !!(hydratedInvoice.dealerId && hydratedInvoice.channel === 'RETAIL');
    const html = isDealerRetailSlip
      ? buildSimpleRetailInvoiceHtml(company, hydratedInvoice)
      : buildInvoiceHtml(company, hydratedInvoice);

    let savedRelPath = '';
    try {
      const pdfBuffer = await generateInvoicePdf(html);
      const baseDir = path.join(process.cwd(), process.env.UPLOAD_DIR || 'uploads', 'invoices');
      fs.mkdirSync(baseDir, { recursive: true });
      const safeInvNo = String(freshInv.invoiceNo || invId).replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `Original_${safeInvNo}.pdf`;
      fs.writeFileSync(path.join(baseDir, fileName), pdfBuffer);
      savedRelPath = `/uploads/invoices/${fileName}`;
    } catch (_) {
      // Fallback safely: immutable snapshot stays in DB so PDF can still be streamed cleanly
    }

    await Invoice.updateOne(
      { _id: invId },
      {
        $set: {
          originalPdfPath: savedRelPath || freshInv.originalPdfPath || '',
          originalPdfGeneratedAt: freshInv.originalPdfGeneratedAt || new Date(),
          originalPdfSnapshot: snapshot
        }
      }
    );

    return savedRelPath;
  } catch (err) {
    console.warn('[OriginalPDF] Persist error:', err.message);
    return null;
  }
};

const formatDispatchAssignmentMessage = (dispatch) => {
  const prodList = (dispatch.items || [])
    .map(i => `${i.productName} x ${i.requiredQty} ${i.unit || 'CTN'}`)
    .join(', ');
  const dateStr = dispatch.scheduledDeliveryDate
    ? new Date(dispatch.scheduledDeliveryDate).toLocaleDateString('en-IN')
    : 'Next Day';
  const gps = (dispatch.gpsLat != null && dispatch.gpsLng != null)
    ? `${dispatch.gpsLat.toFixed(5)}, ${dispatch.gpsLng.toFixed(5)}`
    : 'Not pinned';

  return `Dispatch ${dispatch.dispatchNo} (Invoice ${dispatch.invoiceNo}) for ${dispatch.shopName || dispatch.customerName} (${dispatch.customerPhone || 'No Phone'}). Addr: ${dispatch.deliveryAddress || '-'}. GPS: ${gps}. Date: ${dateStr}. Total Cartons: ${dispatch.totalCartons || 0}. Items: ${prodList}`;
};

/**
 * Idempotent Invoice -> Dispatch creation helper.
 * Safe to invoke from billing, quotation approval, external orders, or PO dispatch.
 */
const ensureDispatchForInvoice = async (invoiceId, opts = {}) => {
  const Invoice = mongoose.model('Invoice');
  const InvoiceItem = mongoose.model('InvoiceItem');
  const DispatchOrder = mongoose.model('DispatchOrder');
  const Store = mongoose.model('Store');
  const Dealer = mongoose.model('Dealer');
  const Product = mongoose.model('Product');
  const User = mongoose.model('User');

  if (!invoiceId || !mongoose.Types.ObjectId.isValid(String(invoiceId))) {
    throw new Error('Valid invoiceId is required to create dispatch');
  }

  // 1. Idempotency guard
  const existing = await DispatchOrder.findOne({ invoiceId }).lean();
  if (existing) {
    return { dispatch: existing, created: false };
  }

  const invoice = await Invoice.findById(invoiceId).lean();
  if (!invoice) {
    throw new Error('Invoice not found');
  }

  if (['CANCELLED', 'INVALID', 'DELETED'].includes(String(invoice.status || '').toUpperCase())) {
    throw new Error(`Cannot create dispatch for ${invoice.status} invoice`);
  }

  const [invItems, store, dealer] = await Promise.all([
    InvoiceItem.find({ invoiceId: invoice._id }).lean(),
    invoice.storeId ? Store.findById(invoice.storeId).lean().catch(() => null) : Promise.resolve(null),
    invoice.dealerId ? Dealer.findById(invoice.dealerId).lean().catch(() => null) : Promise.resolve(null)
  ]);

  const itemSources = invItems.length > 0 ? invItems : (Array.isArray(invoice.rawItems) ? invoice.rawItems : []);
  const productIds = itemSources.map(i => i.productId).filter(id => id && mongoose.Types.ObjectId.isValid(String(id)));
  const products = productIds.length > 0 ? await Product.find({ _id: { $in: productIds } }).lean() : [];
  const prodMap = new Map(products.map(p => [String(p._id), p]));

  const dispatchItems = [];
  for (const row of itemSources) {
    const pid = row.productId && mongoose.Types.ObjectId.isValid(String(row.productId)) ? row.productId : null;
    if (!pid) continue;
    const prod = prodMap.get(String(pid));
    const qty = Number(row.quantity || 0);
    if (qty <= 0) continue;
    dispatchItems.push({
      productId: pid,
      sku: prod?.sku || row.sku || '',
      productName: prod?.name || row.productName || row.name || 'Product',
      unit: row.unit || prod?.unit || 'CTN',
      requiredQty: qty,
      cartonCount: qty,
      allocatedQty: 0,
      confirmedByEmployee: false,
      deliveredQty: 0,
      returnedQty: 0,
      adjustmentQty: 0
    });
  }

  const totalCartons = dispatchItems.reduce((s, i) => s + Number(i.cartonCount || i.requiredQty || 0), 0);

  let assignedEmp = null;
  if (opts.assignedEmployeeId && mongoose.Types.ObjectId.isValid(String(opts.assignedEmployeeId))) {
    assignedEmp = await User.findOne({
      _id: opts.assignedEmployeeId,
      role: { $in: ['DELIVERY_PERSON', 'SALESPERSON'] },
      isActive: true
    }).lean();
  }

  const defaultDate = opts.scheduledDeliveryDate
    ? new Date(opts.scheduledDeliveryDate)
    : new Date(Date.now() + 86400000);
  defaultDate.setHours(10, 0, 0, 0);

  const customerName = invoice.customerName || store?.name || dealer?.companyName || 'Customer';
  const shopName = store?.name || dealer?.companyName || customerName;
  const customerPhone = invoice.customerPhone || store?.phone || store?.ownerPhone || dealer?.phone || '';
  const deliveryAddress = invoice.customerAddress || store?.address || dealer?.address || '';
  const gpsLat = opts.gpsLat !== undefined ? opts.gpsLat : (store?.latitude ?? null);
  const gpsLng = opts.gpsLng !== undefined ? opts.gpsLng : (store?.longitude ?? null);

  const dispatchNo = await getNextDispatchNo();
  const initialStatus = assignedEmp ? 'ASSIGNED' : 'PENDING_ASSIGNMENT';

  let dispatchDoc;
  try {
    dispatchDoc = await DispatchOrder.create({
      dispatchNo,
      invoiceId: invoice._id,
      invoiceNo: invoice.invoiceNo,
      orderId: opts.orderId || invoice.quotationNo || '',
      orderSource: opts.orderSource || invoice.orderSource || 'CRM_SALES',
      externalOrderRef: opts.externalOrderRef || invoice.externalOrderRef || '',
      externalInvoiceNo: opts.externalInvoiceNo || invoice.externalInvoiceNo || '',
      customerType: store ? 'STORE' : (dealer ? 'DEALER' : 'DIRECT'),
      customerId: String(store?._id || dealer?._id || ''),
      storeId: store?._id || undefined,
      dealerId: dealer?._id || undefined,
      customerName,
      shopName,
      customerPhone,
      deliveryAddress,
      gpsLat: gpsLat !== null && gpsLat !== undefined && gpsLat !== '' ? Number(gpsLat) : null,
      gpsLng: gpsLng !== null && gpsLng !== undefined && gpsLng !== '' ? Number(gpsLng) : null,
      salespersonId: invoice.salespersonId || undefined,
      assignedEmployeeId: assignedEmp?._id || null,
      claimedByRole: assignedEmp?.role || '',
      assignedBy: assignedEmp ? (opts.triggerBy || undefined) : undefined,
      assignedAt: assignedEmp ? new Date() : undefined,
      salesBroadcastSentAt: !assignedEmp ? new Date() : undefined,
      orderDate: invoice.invoiceDate || invoice.createdAt || new Date(),
      originalDeliveryDate: defaultDate,
      scheduledDeliveryDate: defaultDate,
      orderRemarks: opts.orderRemarks || invoice.notes || '',
      status: initialStatus,
      totalCartons,
      items: dispatchItems,
      createdBy: opts.triggerBy || undefined
    });
  } catch (dupErr) {
    if (dupErr?.code === 11000) {
      const winner = await DispatchOrder.findOne({ invoiceId: invoice._id }).lean();
      if (winner) return { dispatch: winner, created: false };
    }
    throw dupErr;
  }

  await Invoice.updateOne(
    { _id: invoice._id },
    { $set: { fulfillmentStatus: initialStatus } }
  );

  // Persist Original PDF snapshot cleanly
  await persistOriginalInvoicePdf(invoice);

  // Calendar events: Invoice Billed + Scheduled Delivery / Dispatch Assigned
  await recordWorkflowCalendarEvent({
    eventType: 'INVOICE_BILLED',
    title: `Invoice Billed: ${invoice.invoiceNo}`,
    description: `${shopName} • ₹${Number(invoice.totalAmount || 0).toLocaleString('en-IN')}`,
    eventDate: invoice.invoiceDate || invoice.createdAt || new Date(),
    dispatchId: dispatchDoc._id,
    invoiceId: invoice._id,
    customerName: shopName,
    assignedEmployeeId: assignedEmp?._id || null,
    salespersonId: invoice.salespersonId || null,
    status: 'BILLED',
    createdBy: opts.triggerBy || null
  });

  await recordWorkflowCalendarEvent({
    eventType: assignedEmp ? 'DISPATCH_ASSIGNED' : 'SCHEDULED_DELIVERY',
    title: assignedEmp
      ? `Delivery (${dispatchDoc.dispatchNo}): ${shopName}`
      : `Pending Assignment (${dispatchDoc.dispatchNo}): ${shopName}`,
    description: `${totalCartons} cartons • Inv ${invoice.invoiceNo}`,
    eventDate: defaultDate,
    dispatchId: dispatchDoc._id,
    invoiceId: invoice._id,
    customerName: shopName,
    assignedEmployeeId: assignedEmp?._id || null,
    salespersonId: invoice.salespersonId || null,
    status: initialStatus,
    createdBy: opts.triggerBy || null
  });

  // Notifications: broadcast new invoice dispatch to ALL active sales users + assigned/admin alerts
  const allSalesIds = await getActiveSalespersonIds();
  if (assignedEmp) {
    await notifyUsers({
      userIds: [assignedEmp._id],
      type: 'DISPATCH_ASSIGNED',
      title: 'NEW DISPATCH ASSIGNED',
      message: formatDispatchAssignmentMessage(dispatchDoc),
      metadata: {
        dispatchId: String(dispatchDoc._id),
        dispatchNo: dispatchDoc.dispatchNo,
        invoiceId: String(invoice._id),
        invoiceNo: invoice.invoiceNo,
        actionLabel: 'VIEW DISPATCH',
        actionUrl: getDispatchActionUrl(assignedEmp.role, dispatchDoc._id)
      }
    });

    const otherSalesIds = allSalesIds.filter(sid => String(sid) !== String(assignedEmp._id));
    if (otherSalesIds.length > 0) {
      await notifyUsers({
        userIds: otherSalesIds,
        type: 'INVOICE_GENERATED',
        title: `Invoice Generated — ${invoice.invoiceNo}`,
        message: `Invoice ${invoice.invoiceNo} for ${shopName} (${totalCartons} cartons) generated & assigned to ${assignedEmp.name}. Dispatch ${dispatchNo}.`,
        metadata: {
          dispatchId: String(dispatchDoc._id),
          dispatchNo,
          invoiceId: String(invoice._id),
          invoiceNo: invoice.invoiceNo,
          actionLabel: 'VIEW DISPATCH',
          actionUrl: `/sales/dispatches/${dispatchDoc._id}`
        }
      });
    }
  } else {
    if (allSalesIds.length > 0) {
      await notifyUsers({
        userIds: allSalesIds,
        type: 'DISPATCH_AVAILABLE',
        title: `INVOICE GENERATED • DELIVERY AVAILABLE — ${invoice.invoiceNo}`,
        message: `New invoice ${invoice.invoiceNo} for ${shopName} (${totalCartons} cartons). Open Dispatch ${dispatchNo} to take delivery responsibility & select stock.`,
        metadata: {
          dispatchId: String(dispatchDoc._id),
          dispatchNo,
          invoiceId: String(invoice._id),
          invoiceNo: invoice.invoiceNo,
          actionLabel: 'CLAIM DELIVERY',
          actionUrl: `/sales/dispatches/${dispatchDoc._id}`
        }
      });
    }

    const adminIds = await getActiveAdminIds();
    await notifyUsers({
      userIds: adminIds,
      type: 'SYSTEM',
      title: 'Dispatch Pending Sales Claim / Assignment',
      message: `Dispatch ${dispatchNo} created for Invoice ${invoice.invoiceNo} (${shopName}, ${totalCartons} cartons). All active sales executives notified; awaiting claim or Admin assignment.`,
      metadata: {
        dispatchId: String(dispatchDoc._id),
        dispatchNo,
        invoiceId: String(invoice._id),
        invoiceNo: invoice.invoiceNo,
        actionLabel: 'ASSIGN DISPATCH',
        actionUrl: `/admin/dispatches/${dispatchDoc._id}`
      }
    });
  }

  return { dispatch: dispatchDoc.toObject(), created: true };
};

module.exports = {
  getNextDispatchNo,
  notifyUsers,
  getActiveAdminIds,
  getActiveSalespersonIds,
  getDispatchActionUrl,
  checkAndNotifyUnclaimedDispatches,
  recordWorkflowCalendarEvent,
  persistOriginalInvoicePdf,
  formatDispatchAssignmentMessage,
  ensureDispatchForInvoice
};
