// src/modules/stores/stores.controller.js
const prisma = require('../../config/database');
const mongoose = require('mongoose');
const { sendStoreWhatsAppRegistration } = require('../../utils/whatsappService');
const { logAudit } = require('../../utils/auditLogger');

const invalidateFieldShopsCache = () => {
  try {
    require('../field-sales/field-sales.controller').clearShopsCache?.();
  } catch (_) {}
};

/**
 * GET /api/stores
 * Fetches stores with accurate dealer mapping, zone, and margin rule enrichment
 */
exports.getDealerStores = async (req, res, next) => {
  try {
    const where = { isActive: true };

    if (req.user.role === 'DEALER') {
      if (req.user.dealer) {
        where.dealerId = req.user.dealer.id;
      }
    } else if (req.query.dealerId) {
      where.dealerId = req.query.dealerId;
    }

    if (req.query.classification) {
      where.classification = req.query.classification;
    }
    if (req.query.zone) {
      where.zone = req.query.zone;
    }

    const stores = await prisma.store.findMany({
      where,
      orderBy: { name: 'asc' }
    });

    // Load dealers & beats & capturing users to map accurately without hardcoded fallbacks
    const BeatModel = mongoose.model('Beat');
    const UserModel = mongoose.model('User');
    const [allDealers, allBeats, capturerUsers] = await Promise.all([
      prisma.dealer.findMany({
        select: { id: true, companyName: true, name: true, phone: true, city: true, zone: true }
      }),
      BeatModel.find({}).select('name stores').lean().catch(() => []),
      UserModel.find({}).select('name phone role').lean().catch(() => [])
    ]);
    const dealerMap = new Map();
    allDealers.forEach(d => {
      dealerMap.set(String(d.id), d);
      if (d._id) dealerMap.set(String(d._id), d);
    });
    const userMap = new Map(capturerUsers.map(u => [String(u._id), u.name]));
    const beatByStoreMap = new Map();
    const beatByIdMap = new Map();
    for (const b of allBeats) {
      beatByIdMap.set(String(b._id), b.name);
      for (const sid of (b.stores || [])) {
        beatByStoreMap.set(String(sid), b.name);
      }
    }

    const enriched = [];
    for (const store of stores) {
      let marginRule = null;
      if (store.dealerId) {
        marginRule = await prisma.margin.findFirst({
          where: {
            dealerId: store.dealerId,
            storeId: store.id,
            productId: null,
            categoryId: null
          }
        });
      }

      const assignedDealer = store.dealerId ? dealerMap.get(String(store.dealerId)) : null;
      const dealerName = assignedDealer 
        ? (assignedDealer.companyName || assignedDealer.name || 'Assigned Dealer')
        : 'Direct / Head Office';
      const sid = String(store.id || store._id);
      const beatName = (store.primaryBeatId && beatByIdMap.get(String(store.primaryBeatId))) || beatByStoreMap.get(sid) || null;
      const registeredByName = store.locationCapturedBy ? (userMap.get(String(store.locationCapturedBy)) || null) : null;

      enriched.push({
        ...store,
        dealer: assignedDealer ? {
          id: assignedDealer.id,
          companyName: assignedDealer.companyName || assignedDealer.name,
          phone: assignedDealer.phone,
          city: assignedDealer.city,
          zone: assignedDealer.zone
        } : null,
        dealerName,
        dealerCity: assignedDealer ? assignedDealer.city : '',
        beatName,
        registeredByName,
        revisitDate: store.revisitDate || null,
        lastVisitDate: store.lastVisitDate || null,
        stockStatus: store.stockStatus || 'DRAFT',
        marginPercent: marginRule ? marginRule.marginPercent : null,
        locationStatus: store.locationStatus || (store.latitude && store.longitude ? 'COORDINATES_CAPTURED' : 'PENDING_COORDINATES'),
        isLocationVerified: !!store.isLocationVerified
      });
    }

    res.json({ success: true, data: enriched });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/stores
 * Create shop with manual address entry (GPS optional), duplicate prevention, and audit logging
 */
exports.createStore = async (req, res, next) => {
  try {
    let dealerId = null;
    const allowedRoles = ['ADMIN', 'SALES', 'SALESPERSON', 'B2B_MANAGER'];
    if (req.user.role === 'DEALER') {
      dealerId = req.user.dealer?.id || null;
    } else if (allowedRoles.includes(req.user.role) || allowedRoles.includes(req.user.staffRole)) {
      // Optional explicit dealerId assignment; do NOT force arbitrary default dealer
      if (req.body.dealerId && mongoose.Types.ObjectId.isValid(req.body.dealerId)) {
        dealerId = req.body.dealerId;
      }
    } else {
      return res.status(403).json({ success: false, message: 'Unauthorized to create stores' });
    }

    const {
      name, gstNumber, gstLegalName, gstAddress, gstCity, gstState, gstPincode,
      address, city, state, pincode, zone, phone,
      ownerName, ownerPhone, initialInvestment, notes,
      marginPercent, classification, revisitDate,
      latitude, longitude, manualAddress
    } = req.body;

    if (!name || !address) {
      return res.status(400).json({ success: false, message: 'Store name and address are required' });
    }

    // 1. Duplicate Prevention
    const StoreModel = mongoose.model('Store');
    const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';
    if (cleanPhone) {
      const existing = await StoreModel.findOne({ phone: cleanPhone, isActive: true });
      if (existing) {
        return res.status(400).json({
          success: false,
          message: `A shop with phone number ${phone} is already registered (${existing.name})`
        });
      }
    }

    const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Check for exact name + city duplicate
    if (city) {
      const existingName = await StoreModel.findOne({
        name: new RegExp(`^${escapeRegex(name.trim())}$`, 'i'),
        city: new RegExp(`^${escapeRegex(city.trim())}$`, 'i'),
        isActive: true
      });
      if (existingName) {
        return res.status(400).json({
          success: false,
          message: `A shop named "${name}" in ${city} is already registered`
        });
      }
    }

    // GPS coordinates validation
    const lat = latitude ? parseFloat(latitude) : undefined;
    const lng = longitude ? parseFloat(longitude) : undefined;
    const hasGps = !isNaN(lat) && !isNaN(lng) && (lat !== 0 || lng !== 0);

    const cleanGst = gstNumber && String(gstNumber).trim() ? String(gstNumber).trim().toUpperCase() : undefined;
    const cleanStorePhone = cleanPhone || (phone && String(phone).trim() ? String(phone).trim() : undefined);
    const cleanOwnerPhone = ownerPhone && String(ownerPhone).trim() ? String(ownerPhone).trim() : undefined;
    const validDealerId = dealerId && mongoose.Types.ObjectId.isValid(dealerId) ? dealerId : undefined;

    const store = await StoreModel.create({
      dealerId: validDealerId,
      name: name.trim(),
      gstNumber: cleanGst,
      gstLegalName: gstLegalName ? String(gstLegalName).trim() : undefined,
      gstAddress: gstAddress ? String(gstAddress).trim() : undefined,
      gstCity: gstCity ? String(gstCity).trim() : undefined,
      gstState: gstState ? String(gstState).trim() : undefined,
      gstPincode: gstPincode ? String(gstPincode).trim() : undefined,
      address: address.trim(),
      manualAddress: manualAddress ? manualAddress.trim() : address.trim(),
      city: city ? city.trim() : '',
      state: state ? state.trim() : 'Tamil Nadu',
      pincode: pincode ? pincode.trim() : '',
      zone: zone ? zone.trim() : '',
      phone: cleanStorePhone,
      ownerName: ownerName ? ownerName.trim() : '',
      ownerPhone: cleanOwnerPhone,
      initialInvestment: parseFloat(initialInvestment || 0),
      notes: notes || '',
      classification: classification || 'RETAIL',
      revisitDate: revisitDate && !isNaN(new Date(revisitDate).getTime()) ? new Date(revisitDate) : null,
      latitude: hasGps ? lat : undefined,
      longitude: hasGps ? lng : undefined,
      isLocationVerified: hasGps && req.user.role === 'ADMIN',
      locationStatus: hasGps ? (req.user.role === 'ADMIN' ? 'VERIFIED' : 'COORDINATES_CAPTURED') : 'PENDING_COORDINATES',
      isActive: true
    });

    if (validDealerId && marginPercent !== undefined && marginPercent !== null && marginPercent !== '' && !isNaN(parseFloat(marginPercent))) {
      try {
        await prisma.margin.create({
          data: {
            dealerId: validDealerId,
            storeId: store._id.toString(),
            marginPercent: parseFloat(marginPercent)
          }
        });
      } catch (mErr) {
        console.warn('[STORES CONTROLLER] Margin save skipped:', mErr.message);
      }
    }

    // Resolve servicing dealer name for notification
    let dealerName = 'Direct / Head Office';
    if (validDealerId) {
      try {
        const d = await prisma.dealer.findUnique({ where: { id: validDealerId }, select: { companyName: true, name: true } });
        if (d) dealerName = d.companyName || d.name || 'Assigned Distributor';
      } catch (_) {}
    }

    // Audit Log
    try {
      await logAudit({
        userId: req.user.id || req.user._id,
        action: 'CREATE',
        entity: 'Store',
        entityId: store._id.toString(),
        recordTitle: store.name,
        details: `Created new shop "${store.name}" in ${store.city || 'unspecified'}. Location Status: ${store.locationStatus}`,
        newValues: store.toObject(),
        req
      });
    } catch (auditErr) {
      console.warn('[STORES CONTROLLER] Audit log skipped:', auditErr.message);
    }

    // Dispatch WhatsApp registration notification
    let whatsappResult = { success: false };
    const storeContactPhone = cleanStorePhone || cleanOwnerPhone;
    if (storeContactPhone) {
      try {
        whatsappResult = await sendStoreWhatsAppRegistration({
          name: store.name,
          ownerName: store.ownerName,
          phone: storeContactPhone,
          address: store.address,
          city: store.city,
          state: store.state,
          gstNumber: store.gstNumber,
          dealerName,
          marginPercent: marginPercent !== undefined && marginPercent !== null && marginPercent !== '' ? marginPercent : null
        });
      } catch (waErr) {
        console.warn('[STORES CONTROLLER] Store registration message error:', waErr.message);
      }
    }

    res.status(201).json({
      success: true,
      message: 'Store created successfully' + (whatsappResult.success ? ' and WhatsApp confirmation sent' : ''),
      data: {
        ...store.toObject(),
        dealerName,
        whatsappNotificationSent: whatsappResult.success
      }
    });
    invalidateFieldShopsCache();
  } catch (error) {
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern || error.keyValue || {})[0] || 'field';
      const val = error.keyValue ? error.keyValue[field] : '';
      return res.status(400).json({
        success: false,
        message: `A store with this ${field}${val ? ` ("${val}")` : ''} already exists.`
      });
    }
    next(error);
  }
};

/**
 * PUT /api/stores/:id
 * Full Admin editing capabilities with Audit Logging
 */
exports.updateStore = async (req, res, next) => {
  try {
    const { id } = req.params;
    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(id);

    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    // Authorization: Admin, B2B Manager, or the owning dealer
    const isAdmin = ['ADMIN', 'B2B_MANAGER'].includes(req.user.role);
    if (!isAdmin && req.user.role === 'DEALER') {
      if (String(store.dealerId) !== String(req.user.dealer?.id)) {
        return res.status(403).json({ success: false, message: 'Unauthorized: Store belongs to another dealer' });
      }
    } else if (!isAdmin && req.user.role !== 'SALES') {
      return res.status(403).json({ success: false, message: 'Unauthorized to edit store' });
    }

    const oldValues = store.toObject();

    const {
      name, gstNumber, gstLegalName, gstAddress, gstCity, gstState, gstPincode,
      address, manualAddress, city, state, pincode, zone, phone,
      ownerName, ownerPhone, initialInvestment, notes,
      marginPercent, classification, revisitDate,
      dealerId, latitude, longitude, locationStatus, isLocationVerified
    } = req.body;

    if (name) store.name = name.trim();
    if (gstNumber !== undefined) store.gstNumber = gstNumber ? String(gstNumber).trim().toUpperCase() : '';
    if (gstLegalName !== undefined) store.gstLegalName = String(gstLegalName || '').trim();
    if (gstAddress !== undefined) store.gstAddress = String(gstAddress || '').trim();
    if (gstCity !== undefined) store.gstCity = String(gstCity || '').trim();
    if (gstState !== undefined) store.gstState = String(gstState || '').trim();
    if (gstPincode !== undefined) store.gstPincode = String(gstPincode || '').trim();
    if (address) store.address = address.trim();
    if (manualAddress !== undefined) store.manualAddress = manualAddress.trim();
    if (city !== undefined) store.city = city.trim();
    if (state !== undefined) store.state = state.trim();
    if (pincode !== undefined) store.pincode = pincode.trim();
    if (zone !== undefined) store.zone = zone.trim();
    if (phone !== undefined) store.phone = phone.trim();
    if (ownerName !== undefined) store.ownerName = ownerName.trim();
    if (ownerPhone !== undefined) store.ownerPhone = ownerPhone.trim();
    if (initialInvestment !== undefined) store.initialInvestment = parseFloat(initialInvestment || 0);
    if (notes !== undefined) store.notes = notes;
    if (classification !== undefined) store.classification = classification;
    if (revisitDate !== undefined) store.revisitDate = revisitDate ? new Date(revisitDate) : null;

    // Admin-only fields: Dealer assignment & Location verification
    if (isAdmin) {
      if (dealerId !== undefined) {
        store.dealerId = (dealerId && mongoose.Types.ObjectId.isValid(dealerId)) ? dealerId : undefined;
      }
      if (isLocationVerified !== undefined) {
        store.isLocationVerified = !!isLocationVerified;
        if (store.isLocationVerified) store.locationStatus = 'VERIFIED';
      }
      if (locationStatus) {
        store.locationStatus = locationStatus;
      }
    }

    if (latitude !== undefined && longitude !== undefined) {
      const lat = parseFloat(latitude);
      const lng = parseFloat(longitude);
      if (!isNaN(lat) && !isNaN(lng)) {
        store.latitude = lat;
        store.longitude = lng;
        if (store.locationStatus === 'PENDING_COORDINATES') {
          store.locationStatus = isAdmin ? 'VERIFIED' : 'COORDINATES_CAPTURED';
        }
      }
    }

    await store.save();

    // Update margin rule if provided
    if (store.dealerId && marginPercent !== undefined && marginPercent !== null) {
      const existingMargin = await prisma.margin.findFirst({
        where: {
          dealerId: store.dealerId.toString(),
          storeId: id,
          productId: null,
          categoryId: null
        }
      });

      if (marginPercent === '') {
        if (existingMargin) {
          await prisma.margin.delete({ where: { id: existingMargin.id } });
        }
      } else {
        if (existingMargin) {
          await prisma.margin.update({
            where: { id: existingMargin.id },
            data: { marginPercent: parseFloat(marginPercent) }
          });
        } else {
          await prisma.margin.create({
            data: {
              dealerId: store.dealerId.toString(),
              storeId: id,
              marginPercent: parseFloat(marginPercent)
            }
          });
        }
      }
    }

    await logAudit({
      userId: req.user.id,
      action: 'UPDATE',
      entity: 'Store',
      entityId: id,
      recordTitle: store.name,
      details: `Updated details for shop "${store.name}"`,
      oldValues,
      newValues: store.toObject(),
      req
    });

    invalidateFieldShopsCache();

    res.json({
      success: true,
      message: 'Store details updated successfully',
      data: store
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/stores/:id/match-location
 * Matches/captures GPS location for existing shop (Requirement 7)
 */
exports.matchStoreLocation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { latitude, longitude, locationName, addressNotes } = req.body;

    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    if (isNaN(lat) || isNaN(lng) || (lat === 0 && lng === 0)) {
      return res.status(400).json({ success: false, message: 'Valid GPS latitude and longitude are required' });
    }

    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(id);
    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const oldValues = { latitude: store.latitude, longitude: store.longitude, locationStatus: store.locationStatus };
    const isAdmin = ['ADMIN', 'B2B_MANAGER'].includes(req.user.role);

    store.latitude = lat;
    store.longitude = lng;
    if (locationName) store.locationName = locationName;
    if (addressNotes) store.addressVerificationNotes = addressNotes;
    store.locationStatus = isAdmin ? 'VERIFIED' : 'COORDINATES_CAPTURED';
    store.isLocationVerified = isAdmin;

    await store.save();

    await logAudit({
      userId: req.user.id,
      action: 'LOCATION_MATCH',
      entity: 'Store',
      entityId: id,
      recordTitle: store.name,
      details: `Matched GPS coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)}) for shop "${store.name}"`,
      oldValues,
      newValues: { latitude: lat, longitude: lng, locationStatus: store.locationStatus },
      req
    });

    res.json({
      success: true,
      message: `GPS coordinates successfully matched for ${store.name}`,
      data: store
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/stores/:id/verify-location
 * Admin approves and verifies shop address & coordinates
 */
exports.verifyStoreLocation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(id);

    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    store.isLocationVerified = true;
    store.locationStatus = 'VERIFIED';
    await store.save();

    await logAudit({
      userId: req.user.id,
      action: 'LOCATION_VERIFIED',
      entity: 'Store',
      entityId: id,
      recordTitle: store.name,
      details: `Admin verified location for ${store.name}`,
      req
    });

    res.json({
      success: true,
      message: `Location verified for ${store.name}`,
      data: store
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/stores/:id/orders
 * Shop-wise Order Tracking: Returns all orders placed by this shop (Requirement 5)
 * Accessible by Admin and Sales users without requiring active check-in
 */
exports.getStoreOrders = async (req, res, next) => {
  try {
    const { id } = req.params;
    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(id).lean();

    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const FieldOrderModel = mongoose.model('FieldSalesOrder');
    const InvoiceModel = mongoose.model('Invoice');

    // Fetch field orders
    const fieldOrders = await FieldOrderModel.find({ storeId: id })
      .populate('salespersonId', 'name phone email')
      .populate('dealerId', 'companyName phone')
      .sort({ createdAt: -1 })
      .lean();

    // Fetch invoices for this store
    const invoices = await InvoiceModel.find({ storeId: id })
      .populate('dealer', 'companyName phone')
      .populate('items.productId', 'name sku price mrp')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    // Combine & normalize orders
    const normalizedOrders = [];

    fieldOrders.forEach(o => {
      normalizedOrders.push({
        id: o._id,
        orderNumber: o.orderNumber,
        source: 'FIELD_SALES',
        orderDate: o.createdAt,
        totalAmount: o.totalAmount || 0,
        status: o.status || 'PENDING',
        paymentMethod: o.paymentMethod || 'NONE',
        salespersonName: o.salespersonId?.name || o.salespersonName || 'Sales Representative',
        dealerName: o.dealerId?.companyName || (o.dealerId ? 'Distributor Partner' : 'Direct / Head Office'),
        itemsCount: (o.items || []).length,
        items: (o.items || []).map(i => ({
          productName: i.productName || 'Product',
          quantity: i.quantity || 1,
          unitPrice: i.unitPrice || 0,
          lineTotal: (i.unitPrice || 0) * (i.quantity || 1)
        })),
        notes: o.notes || ''
      });
    });

    invoices.forEach(inv => {
      // Prevent duplicates if already represented by field order
      normalizedOrders.push({
        id: inv._id,
        orderNumber: inv.invoiceNo,
        source: 'INVOICE_BILLING',
        orderDate: inv.createdAt,
        totalAmount: inv.totalAmount || 0,
        status: inv.status || 'OPEN',
        paymentMethod: inv.isCredit ? 'CREDIT' : 'DIRECT',
        salespersonName: 'Invoice Direct',
        dealerName: inv.dealer?.companyName || 'Direct / Head Office',
        itemsCount: (inv.items || []).length,
        items: (inv.items || []).map(i => ({
          productName: i.product?.name || i.productId?.name || 'Item',
          quantity: i.quantity || 1,
          unitPrice: i.sellingPrice || i.unitPrice || 0,
          lineTotal: i.lineTotal || 0
        })),
        notes: inv.notes || ''
      });
    });

    // Sort combined by orderDate descending
    normalizedOrders.sort((a, b) => new Date(b.orderDate) - new Date(a.orderDate));

    const totalValue = normalizedOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    res.json({
      success: true,
      data: {
        store: {
          id: store._id,
          name: store.name,
          phone: store.phone,
          address: store.address,
          city: store.city
        },
        totalOrders: normalizedOrders.length,
        totalOrderValue: totalValue,
        orders: normalizedOrders
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/stores/:id/stock
 * Shop-wise Stock Tracking: Product-wise stock, low stock alerts, replenishment info (Requirement 6)
 * Accessible by Admin and Sales users without active check-in
 */
exports.getStoreStock = async (req, res, next) => {
  try {
    const { id } = req.params;
    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(id).lean();

    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const StoreStockModel = mongoose.model('StoreStock');
    const ProductModel = mongoose.model('Product');
    const InvoiceModel = mongoose.model('Invoice');
    const InvoiceItemModel = mongoose.model('InvoiceItem');

    // Auto-seed StoreStock from InvoiceHistory.xlsx once if collection is empty
    const existingCount = await StoreStockModel.estimatedDocumentCount();
    if (existingCount === 0) {
      try {
        const fs = require('fs');
        const path = require('path');
        const excelPath = path.join(__dirname, '../../../..', 'InvoiceHistory.xlsx');
        if (fs.existsSync(excelPath)) {
          const { run: syncExcelStocks } = require('../../../scripts/importStoreStocksFromExcel');
          await syncExcelStocks();
        }
      } catch (e) {}
    }

    // Fetch existing StoreStock records for this shop
    const storeStocks = await StoreStockModel.find({ storeId: id })
      .populate('productId', 'name sku mrp price cartonSize netWeightG category')
      .lean();

    // Fallback: aggregate billed quantities from Invoices for this store if StoreStock is missing
    const invoiceStockMap = new Map();
    try {
      const storeObjId = mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(id) : id;
      const invoices = await InvoiceModel.find({
        $or: [{ storeId: id }, { storeId: storeObjId }],
        status: { $ne: 'CANCELLED' }
      }).select('_id').lean();
      if (invoices.length > 0) {
        const invItems = await InvoiceItemModel.find({ invoiceId: { $in: invoices.map(i => i._id) } }).lean();
        for (const it of invItems) {
          if (it.productId) {
            const pid = String(it.productId);
            invoiceStockMap.set(pid, (invoiceStockMap.get(pid) || 0) + (Number(it.quantity) || 0));
          }
        }
      }
    } catch (e) {}

    // Also get all active catalog products to ensure visibility of unstocked items
    const allProducts = await ProductModel.find({ isActive: true }).select('name sku mrp price cartonSize category').lean();

    const stockMap = new Map();
    storeStocks.forEach(s => {
      if (s.productId?._id) stockMap.set(String(s.productId._id), s);
    });

    // Also check store.stockConfig if any
    const legacyConfigMap = new Map();
    if (store.stockConfig && Array.isArray(store.stockConfig)) {
      store.stockConfig.forEach(sc => {
        legacyConfigMap.set(String(sc.productId), sc);
      });
    }

    const items = allProducts.map(prod => {
      const pid = String(prod._id);
      const st = stockMap.get(pid);
      const leg = legacyConfigMap.get(pid);
      const invQty = invoiceStockMap.get(pid) || 0;

      const currentStock = st ? st.currentStock : (leg ? leg.currentStock || leg.assignedStock || invQty : invQty);
      const minThreshold = st ? st.minThreshold : 10;
      const reorderQty = st ? st.reorderQuantity : 24;
      const isLowStock = currentStock <= minThreshold;
      const needsReplenishment = currentStock === 0 || isLowStock;

      return {
        productId: prod._id,
        name: prod.name,
        sku: prod.sku,
        category: prod.category || 'General',
        mrp: prod.mrp || 0,
        currentStock,
        minThreshold,
        reorderQuantity: reorderQty,
        isLowStock,
        needsReplenishment,
        lastRestockedAt: st?.lastRestockedAt || null,
        lastAuditAt: st?.lastAuditAt || null,
        history: st?.history || []
      };
    });

    const lowStockCount = items.filter(i => i.isLowStock).length;
    const outOfStockCount = items.filter(i => i.currentStock === 0).length;

    res.json({
      success: true,
      data: {
        store: {
          id: store._id,
          name: store.name,
          phone: store.phone,
          address: store.address,
          city: store.city
        },
        totalProducts: items.length,
        lowStockCount,
        outOfStockCount,
        items
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/stores/:id/stock
 * Update product stock quantity for a shop (Admin or authorized manager) (Requirement 6)
 */
exports.updateStoreStock = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { productId, currentStock, minThreshold = 10, notes = '' } = req.body;

    if (!productId || currentStock === undefined) {
      return res.status(400).json({ success: false, message: 'Product ID and current stock quantity are required' });
    }

    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(id);
    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    const ProductModel = mongoose.model('Product');
    const product = await ProductModel.findById(productId);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const StoreStockModel = mongoose.model('StoreStock');
    let record = await StoreStockModel.findOne({ storeId: id, productId });

    const newStockQty = parseInt(currentStock, 10) || 0;
    const prevStockQty = record ? record.currentStock : 0;
    const change = newStockQty - prevStockQty;

    if (record) {
      record.currentStock = newStockQty;
      if (minThreshold !== undefined) record.minThreshold = parseInt(minThreshold, 10);
      record.updatedBy = req.user.id;
      record.lastAuditAt = new Date();
      if (change > 0) record.lastRestockedAt = new Date();

      record.history.push({
        action: 'MANUAL_UPDATE',
        quantityChanged: change,
        previousStock: prevStockQty,
        newStock: newStockQty,
        notes: notes.trim() || `Adjusted by ${req.user.name || 'Admin'}`,
        updatedBy: req.user.id,
        date: new Date()
      });

      await record.save();
    } else {
      record = await StoreStockModel.create({
        storeId: id,
        productId,
        currentStock: newStockQty,
        minThreshold: parseInt(minThreshold, 10) || 10,
        updatedBy: req.user.id,
        lastRestockedAt: newStockQty > 0 ? new Date() : undefined,
        lastAuditAt: new Date(),
        history: [{
          action: 'INITIAL',
          quantityChanged: newStockQty,
          previousStock: 0,
          newStock: newStockQty,
          notes: notes.trim() || `Initial stock setup by ${req.user.name || 'Admin'}`,
          updatedBy: req.user.id,
          date: new Date()
        }]
      });
    }

    // Sync with store.stockConfig if present
    if (!store.stockConfig) store.stockConfig = [];
    const existingConfigIndex = store.stockConfig.findIndex(c => String(c.productId) === String(productId));
    if (existingConfigIndex >= 0) {
      store.stockConfig[existingConfigIndex].currentStock = newStockQty;
    } else {
      store.stockConfig.push({
        productId: product._id,
        productName: product.name,
        assignedStock: newStockQty,
        currentStock: newStockQty,
        price: product.price || product.mrp || 0
      });
    }
    await store.save();

    await logAudit({
      userId: req.user.id,
      action: 'STOCK_ADJUSTMENT',
      entity: 'StoreStock',
      entityId: id,
      recordTitle: `${store.name} · ${product.name}`,
      details: `Stock updated for "${product.name}" from ${prevStockQty} to ${newStockQty} (${change >= 0 ? '+' : ''}${change})`,
      oldValues: { currentStock: prevStockQty },
      newValues: { currentStock: newStockQty },
      req
    });

    res.json({
      success: true,
      message: `Stock updated for ${product.name}: ${newStockQty} units`,
      data: record
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/stores/:id
 */
exports.deleteStore = async (req, res, next) => {
  try {
    const { id } = req.params;
    const StoreModel = mongoose.model('Store');
    const store = await StoreModel.findById(id);

    if (!store) {
      return res.status(404).json({ success: false, message: 'Store not found' });
    }

    if (req.user.role === 'DEALER' && String(store.dealerId) !== String(req.user.dealer?.id)) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    // Soft delete
    store.isActive = false;
    await store.save();

    await logAudit({
      userId: req.user.id,
      action: 'DELETE',
      entity: 'Store',
      entityId: id,
      recordTitle: store.name,
      details: `Soft-deleted shop "${store.name}"`,
      req
    });

    invalidateFieldShopsCache();

    res.json({
      success: true,
      message: 'Store deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};

async function scanDuplicateStoreGroups() {
  const StoreModel = mongoose.model('Store');
  const InvoiceModel = mongoose.model('Invoice');
  const StoreStockModel = mongoose.model('StoreStock');
  const VisitModel = mongoose.model('Visit');
  const FieldOrderModel = mongoose.model('FieldSalesOrder');

  const [stores, invAgg, ssAgg, visAgg, ordAgg] = await Promise.all([
    StoreModel.find({ isActive: { $ne: false } }).select('name phone city address classification createdAt').lean(),
    InvoiceModel.aggregate([
      { $match: { status: { $nin: ['CANCELLED', 'INVALID', 'DELETED'] }, storeId: { $ne: null } } },
      { $group: { _id: '$storeId', count: { $sum: 1 } } }
    ]),
    StoreStockModel.aggregate([
      { $group: { _id: '$storeId', skus: { $sum: 1 }, units: { $sum: '$currentStock' } } }
    ]),
    VisitModel.aggregate([
      { $match: { storeId: { $ne: null } } },
      { $group: { _id: '$storeId', count: { $sum: 1 } } }
    ]),
    FieldOrderModel.aggregate([
      { $match: { storeId: { $ne: null } } },
      { $group: { _id: '$storeId', count: { $sum: 1 } } }
    ])
  ]);

  const invMap = new Map(invAgg.map(x => [String(x._id), x.count]));
  const ssMap = new Map(ssAgg.map(x => [String(x._id), x]));
  const visMap = new Map(visAgg.map(x => [String(x._id), x.count]));
  const ordMap = new Map(ordAgg.map(x => [String(x._id), x.count]));

  const norm = (s) => {
    const cleaned = String(s || '')
      .toLowerCase()
      .replace(/\b(super\s*market|supermarket|mart|store|stores|shop|shops|bazaar|mini|chennai)\b/g, '')
      .replace(/[^a-z0-9]/g, '');
    const noTrailingDigits = cleaned.replace(/\d+$/, '');
    return noTrailingDigits.length >= 4 ? noTrailingDigits : cleaned;
  };

  const groups = new Map();
  for (const s of stores) {
    const k = norm(s.name) || String(s.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    const ss = ssMap.get(String(s._id));
    const invoiceCount = invMap.get(String(s._id)) || 0;
    const stockSkus = ss ? ss.skus : 0;
    const stockUnits = ss ? ss.units : 0;
    const visitCount = visMap.get(String(s._id)) || 0;
    const orderCount = ordMap.get(String(s._id)) || 0;
    groups.get(k).push({
      id: String(s._id),
      name: s.name,
      phone: s.phone || '',
      city: s.city || '',
      address: s.address || '',
      classification: s.classification || 'RETAIL',
      invoiceCount,
      stockSkus,
      stockUnits,
      visitCount,
      orderCount,
      hasData: (invoiceCount + stockSkus + stockUnits + visitCount + orderCount) > 0,
      createdAt: s.createdAt
    });
  }

  const score = (st) =>
    st.invoiceCount * 10000 +
    st.stockUnits * 100 +
    st.orderCount * 20 +
    st.visitCount * 10 +
    (st.phone ? 2 : 0) +
    (st.address ? 1 : 0);

  const duplicateGroups = [];
  for (const [key, list] of groups.entries()) {
    if (list.length > 1) {
      list.sort((a, b) => score(b) - score(a));
      duplicateGroups.push({ key, stores: list, suggestedTargetId: list[0].id });
    }
  }
  return duplicateGroups;
}

// Scan active stores for near-duplicate names (e.g. Thawa mart vs THAWA MART, Garuda Super Market vs GARUDA SUPERMARKET)
exports.getDuplicateStores = async (req, res, next) => {
  try {
    const duplicateGroups = await scanDuplicateStoreGroups();
    res.json({ success: true, data: duplicateGroups });
  } catch (error) {
    next(error);
  }
};

// Remove duplicate stores that have zero data (no invoices, stock, visits, or orders), keeping the primary store
exports.removeEmptyDuplicateStores = async (req, res, next) => {
  try {
    const StoreModel = mongoose.model('Store');
    const BeatModel = mongoose.model('Beat');

    const duplicateGroups = await scanDuplicateStoreGroups();
    const idsToDelete = [];

    for (const group of duplicateGroups) {
      const targetId = group.suggestedTargetId;
      for (const st of group.stores) {
        if (st.id !== targetId && !st.hasData) {
          idsToDelete.push(st.id);
        }
      }
    }

    if (idsToDelete.length > 0) {
      await Promise.all([
        BeatModel.updateMany({ stores: { $in: idsToDelete } }, { $pull: { stores: { $in: idsToDelete } } }),
        BeatModel.updateMany({ storeIds: { $in: idsToDelete } }, { $pull: { storeIds: { $in: idsToDelete } } }),
        StoreModel.deleteMany({ _id: { $in: idsToDelete } })
      ]);

      try { require('../field-sales/field-sales.controller').clearShopsCache(); } catch (e) {}

      await logAudit({
        userId: req.user.id,
        action: 'DELETE',
        entity: 'Store',
        recordTitle: 'Empty Duplicate Stores Cleanup',
        details: `Removed ${idsToDelete.length} empty duplicate store(s) with no data`,
        req
      });
    }

    const remainingGroups = await scanDuplicateStoreGroups();
    res.json({
      success: true,
      message: idsToDelete.length > 0
        ? `Removed ${idsToDelete.length} empty duplicate shop(s) with no data`
        : 'No empty duplicate shops found',
      data: { removedCount: idsToDelete.length, remainingGroups }
    });
  } catch (error) {
    next(error);
  }
};

// Merge duplicate stores into a single target store
exports.mergeDuplicateStores = async (req, res, next) => {
  try {
    const { sourceIds = [], targetId } = req.body;
    if (!targetId || !mongoose.Types.ObjectId.isValid(targetId) || !Array.isArray(sourceIds) || sourceIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Valid targetId and sourceIds[] are required' });
    }

    const StoreModel = mongoose.model('Store');
    const InvoiceModel = mongoose.model('Invoice');
    const FieldOrderModel = mongoose.model('FieldSalesOrder');
    const VisitModel = mongoose.model('Visit');
    const FollowUpModel = mongoose.model('FollowUp');
    const StoreStockModel = mongoose.model('StoreStock');
    const StockAuditModel = mongoose.model('StockAudit');
    const StockAdjustmentModel = mongoose.model('StockAdjustment');
    const BeatModel = mongoose.model('Beat');

    const dstStore = await StoreModel.findById(targetId);
    if (!dstStore) return res.status(404).json({ success: false, message: 'Target store not found' });

    const validSources = sourceIds.filter(id => mongoose.Types.ObjectId.isValid(id) && String(id) !== String(targetId));
    let mergedCount = 0;

    for (const srcId of validSources) {
      const srcStore = await StoreModel.findById(srcId);
      if (!srcStore) continue;

      await Promise.all([
        InvoiceModel.updateMany({ storeId: srcId }, { $set: { storeId: targetId } }),
        FieldOrderModel.updateMany({ storeId: srcId }, { $set: { storeId: targetId } }),
        VisitModel.updateMany({ storeId: srcId }, { $set: { storeId: targetId } }),
        FollowUpModel.updateMany({ storeId: srcId }, { $set: { storeId: targetId } }),
        StockAuditModel.updateMany({ storeId: srcId }, { $set: { storeId: targetId } }),
        StockAdjustmentModel.updateMany({ storeId: srcId }, { $set: { storeId: targetId } })
      ]);

      const srcStocks = await StoreStockModel.find({ storeId: srcId });
      for (const ss of srcStocks) {
        const existing = await StoreStockModel.findOne({ storeId: targetId, productId: ss.productId });
        if (existing) {
          const prevQty = Number(existing.currentStock) || 0;
          const addQty = Number(ss.currentStock) || 0;
          existing.currentStock = prevQty + addQty;
          existing.history.push({
            action: 'MANUAL_UPDATE',
            quantityChanged: addQty,
            previousStock: prevQty,
            newStock: existing.currentStock,
            notes: `Merged from duplicate store "${srcStore.name}"`,
            updatedBy: req.user.id,
            date: new Date()
          });
          await existing.save();
          await StoreStockModel.deleteOne({ _id: ss._id });
        } else {
          ss.storeId = targetId;
          await ss.save();
        }
      }

      // Preserve GPS coordinates on target if target is missing them
      if ((!dstStore.latitude || !dstStore.longitude) && srcStore.latitude && srcStore.longitude) {
        dstStore.latitude = srcStore.latitude;
        dstStore.longitude = srcStore.longitude;
        dstStore.isLocationVerified = srcStore.isLocationVerified;
        dstStore.locationStatus = srcStore.locationStatus;
      }

      await BeatModel.updateMany({ stores: srcId }, { $addToSet: { stores: targetId } });
      await BeatModel.updateMany({ stores: srcId }, { $pull: { stores: srcId } });
      await StoreModel.deleteOne({ _id: srcId });
      mergedCount++;
    }

    await dstStore.save();
    try { require('../field-sales/field-sales.controller').clearShopsCache(); } catch (e) {}

    await logAudit({
      userId: req.user.id,
      action: 'UPDATE',
      entity: 'Store',
      entityId: targetId,
      recordTitle: dstStore.name,
      details: `Merged ${mergedCount} duplicate store(s) into "${dstStore.name}"`,
      req
    });

    res.json({ success: true, message: `Merged ${mergedCount} duplicate store(s) into ${dstStore.name}`, data: { mergedCount } });
  } catch (error) {
    next(error);
  }
};

// Bulk reclassify or archive non-store individual bill entries (e.g. D2C personal invoices)
exports.bulkReclassifyStores = async (req, res, next) => {
  try {
    const { storeIds = [], classification, isActive } = req.body;
    if (!Array.isArray(storeIds) || storeIds.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one store ID is required' });
    }
    const validIds = storeIds.filter(id => mongoose.Types.ObjectId.isValid(id));
    if (validIds.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid store IDs provided' });
    }

    const patch = {};
    if (classification && ['RETAIL', 'KIRANA', 'DEALER', 'D2C'].includes(String(classification).toUpperCase())) {
      patch.classification = String(classification).toUpperCase();
    }
    if (typeof isActive === 'boolean') {
      patch.isActive = isActive;
    }
    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ success: false, message: 'classification or isActive update is required' });
    }

    const StoreModel = mongoose.model('Store');
    const result = await StoreModel.updateMany({ _id: { $in: validIds } }, { $set: patch });
    invalidateFieldShopsCache();

    await logAudit({
      userId: req.user.id,
      action: 'UPDATE',
      entity: 'Store',
      recordTitle: 'Bulk Store Reclassification',
      details: `Updated ${result.modifiedCount ?? validIds.length} store(s): ${JSON.stringify(patch)}`,
      req
    });

    res.json({
      success: true,
      message: `Updated ${validIds.length} store record(s)`,
      data: { updatedCount: validIds.length, ...patch }
    });
  } catch (error) {
    next(error);
  }
};

// Sync missing StoreStock from Invoices + mark Nil/₹0 blank invoices INVALID directly on live DB
exports.syncAllStoresFromInvoices = async (req, res, next) => {
  try {
    const InvoiceModel = mongoose.model('Invoice');
    const nilRes = await InvoiceModel.updateMany(
      {
        $or: [{ storeId: null }, { storeId: { $exists: false } }],
        customerName: /^Nil$/i,
        totalAmount: { $lte: 0 }
      },
      { $set: { status: 'INVALID', notes: 'Auto-marked INVALID (blank/unused Excel row)' } }
    );

    const { run: syncFromInvoices } = require('../../../scripts/syncStoreStocksFromInvoices');
    const syncRes = await syncFromInvoices();

    res.json({
      success: true,
      message: `Synced ${syncRes.created} StoreStock rows across ${syncRes.storesUpdatedCount} stores (${nilRes.modifiedCount} Nil invoices marked INVALID).`,
      data: { ...syncRes, nilMarkedInvalid: nilRes.modifiedCount }
    });
  } catch (error) {
    next(error);
  }
};
