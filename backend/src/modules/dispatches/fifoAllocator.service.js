// src/modules/dispatches/fifoAllocator.service.js
const mongoose = require('mongoose');
const { logAudit } = require('../../utils/auditLogger');
const { notifyUsers, getActiveAdminIds, recordWorkflowCalendarEvent } = require('./dispatchAutomation.service');

const isRawOrHoldLot = (lot) => {
  const cat = String(lot.category || '').toLowerCase();
  const status = String(lot.status || '').toLowerCase();
  if (cat.includes('raw') || cat.includes('wip') || cat.includes('scrap') || cat.includes('hold')) return true;
  if (status.includes('rejected') || status.includes('scrap') || status.includes('hold')) return true;
  return false;
};

const getEligibleLotsForProduct = async ({ productId, policy = 'FIFO', dispatchId = null }) => {
  const CompanyInventory = mongoose.model('CompanyInventory');
  const DispatchStockAllocation = mongoose.model('DispatchStockAllocation');

  const sortOrder = String(policy).toUpperCase() === 'FEFO'
    ? { expiryDate: 1, mfgDate: 1, inwardTime: 1, createdAt: 1 }
    : { mfgDate: 1, inwardTime: 1, createdAt: 1 };

  const lots = await CompanyInventory.find({ productId })
    .sort(sortOrder)
    .lean();

  // Existing RESERVED allocations already held by THIS dispatch (so re-running TAKE is safe)
  const ownReservedByLot = new Map();
  if (dispatchId) {
    const ownAllocs = await DispatchStockAllocation.find({
      dispatchId,
      productId,
      status: 'RESERVED'
    }).lean();
    for (const a of ownAllocs) {
      const k = String(a.companyInventoryId);
      ownReservedByLot.set(k, (ownReservedByLot.get(k) || 0) + Number(a.allocatedQty || 0));
    }
  }

  const result = [];
  for (let i = 0; i < lots.length; i++) {
    const lot = lots[i];
    if (isRawOrHoldLot(lot)) continue;
    const totalQty = Number(lot.quantity || 0);
    const otherReserved = Math.max(0, Number(lot.reservedQuantity || 0) - (ownReservedByLot.get(String(lot._id)) || 0));
    const availableQty = Math.max(0, totalQty - otherReserved);
    if (availableQty <= 0) continue;

    result.push({
      stockNo: lot.stockId || `STK-${i + 1}`,
      companyInventoryId: lot._id,
      batchId: lot.batchId || lot.batches?.[0]?.batchId || `BATCH-${i + 1}`,
      mfgDate: lot.mfgDate || lot.inwardTime || lot.createdAt,
      expiryDate: lot.expiryDate || null,
      totalQty,
      otherReserved,
      availableQty
    });
  }

  return result;
};

/**
 * Release any RESERVED (not yet taken) allocations for a dispatch safely.
 */
const releaseDispatchReservations = async (dispatchId) => {
  const CompanyInventory = mongoose.model('CompanyInventory');
  const DispatchStockAllocation = mongoose.model('DispatchStockAllocation');

  const reservedRows = await DispatchStockAllocation.find({ dispatchId, status: 'RESERVED' });
  for (const row of reservedRows) {
    const qty = Number(row.allocatedQty || 0);
    if (qty > 0) {
      await CompanyInventory.updateOne(
        { _id: row.companyInventoryId },
        [{ $set: { reservedQuantity: { $max: [0, { $subtract: [{ $ifNull: ['$reservedQuantity', 0] }, qty] }] } } }]
      ).catch(async () => {
        const cur = await CompanyInventory.findById(row.companyInventoryId);
        if (cur) {
          cur.reservedQuantity = Math.max(0, Number(cur.reservedQuantity || 0) - qty);
          await cur.save();
        }
      });
    }
    row.status = 'RELEASED';
    await row.save();
  }
};

/**
 * Computes FIFO/FEFO allocation and atomically reserves stock when employee clicks TAKE.
 */
const calculateAndAllocateStock = async ({ dispatchId, policy = 'FIFO', userId, userRole, reserve = true, customAllocations = null }) => {
  const DispatchOrder = mongoose.model('DispatchOrder');
  const CompanyInventory = mongoose.model('CompanyInventory');
  const DispatchStockAllocation = mongoose.model('DispatchStockAllocation');
  const Invoice = mongoose.model('Invoice');

  const dispatch = await DispatchOrder.findById(dispatchId);
  if (!dispatch) throw Object.assign(new Error('Dispatch not found'), { statusCode: 404 });

  if (['DELIVERY_PERSON', 'SALESPERSON'].includes(userRole) && String(dispatch.assignedEmployeeId) !== String(userId)) {
    throw Object.assign(new Error('Access denied: Please claim or be assigned this dispatch before picking stock'), { statusCode: 403 });
  }

  if (['OUT_FOR_DELIVERY', 'DELIVERED', 'RETURN_SUBMITTED', 'RECONCILED', 'CANCELLED'].includes(dispatch.status)) {
    // Return existing recorded allocations without mutating stock
    const existingAllocs = await DispatchStockAllocation.find({ dispatchId: dispatch._id }).lean();
    return { dispatch: dispatch.toObject(), allocations: existingAllocs, summary: [], hasShortage: false, alreadyDispatched: true };
  }

  const chosenPolicy = String(policy || dispatch.allocationPolicy || 'FIFO').toUpperCase() === 'FEFO' ? 'FEFO' : 'FIFO';

  if (reserve) {
    await releaseDispatchReservations(dispatch._id);
  }

  const allocationDocs = [];
  const productSummaries = [];
  const shortageProducts = [];

  for (const item of dispatch.items) {
    const requiredQty = Number(item.requiredQty || 0);
    let remainingToAllocate = requiredQty;
    let totalAllocated = 0;

    const lots = await getEligibleLotsForProduct({
      productId: item.productId,
      policy: chosenPolicy,
      dispatchId: reserve ? null : dispatch._id
    });

    // If executive explicitly selected specific warehouse batches for this product, order/filter by selection
    let orderedLots = lots;
    const customMap = new Map();
    if (Array.isArray(customAllocations) && customAllocations.length > 0) {
      const prodCustom = customAllocations.filter(c => String(c.productId) === String(item.productId) && Number(c.quantity) > 0);
      if (prodCustom.length > 0) {
        const selectedIds = new Set();
        const selectedLots = [];
        for (const c of prodCustom) {
          const lotMatch = lots.find(l => String(l.companyInventoryId) === String(c.companyInventoryId));
          if (lotMatch) {
            customMap.set(String(lotMatch.companyInventoryId), Number(c.quantity));
            selectedIds.add(String(lotMatch.companyInventoryId));
            selectedLots.push(lotMatch);
          }
        }
        orderedLots = selectedLots;
      }
    }

    const itemLots = [];
    for (const lot of orderedLots) {
      if (remainingToAllocate <= 0) break;
      const requestedLotQty = customMap.has(String(lot.companyInventoryId))
        ? Math.min(remainingToAllocate, customMap.get(String(lot.companyInventoryId)), lot.availableQty)
        : Math.min(remainingToAllocate, lot.availableQty);
      const takeQty = requestedLotQty;
      if (takeQty <= 0) continue;

      if (reserve) {
        // Atomic guard: only increment reservedQuantity if (quantity - reservedQuantity) >= takeQty
        const reservedOk = await CompanyInventory.findOneAndUpdate(
          {
            _id: lot.companyInventoryId,
            $expr: {
              $gte: [
                { $subtract: ['$quantity', { $ifNull: ['$reservedQuantity', 0] }] },
                takeQty
              ]
            }
          },
          { $inc: { reservedQuantity: takeQty } },
          { new: true }
        );
        if (!reservedOk) continue;

        const allocDoc = await DispatchStockAllocation.create({
          dispatchId: dispatch._id,
          invoiceId: dispatch.invoiceId,
          productId: item.productId,
          companyInventoryId: lot.companyInventoryId,
          stockId: lot.stockNo,
          batchId: lot.batchId,
          mfgDate: lot.mfgDate,
          expiryDate: lot.expiryDate,
          availableAtAllocation: lot.availableQty,
          allocatedQty: takeQty,
          status: 'RESERVED'
        });
        allocationDocs.push(allocDoc.toObject());
      }

      itemLots.push({
        stockId: lot.stockNo,
        batchId: lot.batchId,
        availableQty: lot.availableQty,
        allocatedQty: takeQty,
        remainingAfter: Math.max(0, lot.availableQty - takeQty)
      });
      totalAllocated += takeQty;
      remainingToAllocate -= takeQty;
    }

    const totalAvailableAcrossLots = lots.reduce((s, l) => s + l.availableQty, 0);
    const indicator = totalAllocated >= requiredQty ? 'GREEN' : (totalAllocated > 0 ? 'YELLOW' : 'RED');
    if (totalAllocated < requiredQty) {
      shortageProducts.push({
        productName: item.productName,
        requiredQty,
        allocatedQty: totalAllocated,
        shortageQty: requiredQty - totalAllocated
      });
    }

    item.allocatedQty = totalAllocated;
    item.confirmedByEmployee = false;
    item.confirmedAt = undefined;

    productSummaries.push({
      productId: String(item.productId),
      productName: item.productName,
      sku: item.sku,
      requiredQty,
      availableQty: totalAvailableAcrossLots,
      allocatedQty: totalAllocated,
      remainingQty: Math.max(0, requiredQty - totalAllocated),
      indicator,
      lots: itemLots
    });
  }

  if (reserve) {
    dispatch.allocationPolicy = chosenPolicy;
    dispatch.status = 'STOCK_ALLOCATED';
    await dispatch.save();
    await Invoice.updateOne({ _id: dispatch.invoiceId }, { $set: { fulfillmentStatus: 'STOCK_ALLOCATED' } });

    if (shortageProducts.length > 0) {
      const adminIds = await getActiveAdminIds();
      const shortDesc = shortageProducts.map(s => `${s.productName}: need ${s.requiredQty}, avail ${s.allocatedQty}`).join('; ');
      await notifyUsers({
        userIds: adminIds,
        type: 'STOCK_SHORTAGE',
        title: `STOCK SHORTAGE — ${dispatch.dispatchNo}`,
        message: `Insufficient stock for ${dispatch.dispatchNo} (${dispatch.shopName || dispatch.customerName}): ${shortDesc}`,
        metadata: {
          dispatchId: String(dispatch._id),
          dispatchNo: dispatch.dispatchNo,
          shortageProducts,
          actionUrl: `/admin/dispatches/${dispatch._id}`
        }
      });
    }
  }

  return {
    dispatch: dispatch.toObject(),
    allocations: allocationDocs,
    summary: productSummaries,
    hasShortage: shortageProducts.length > 0,
    shortageProducts
  };
};

/**
 * Product-wise employee confirmation before TAKE TO DELIVERY.
 */
const confirmProductAllocation = async ({ dispatchId, productId, employeeId, userRole, req = null }) => {
  const DispatchOrder = mongoose.model('DispatchOrder');
  const DispatchStockAllocation = mongoose.model('DispatchStockAllocation');

  const dispatch = await DispatchOrder.findById(dispatchId);
  if (!dispatch) throw Object.assign(new Error('Dispatch not found'), { statusCode: 404 });

  if (['DELIVERY_PERSON', 'SALESPERSON'].includes(userRole) && String(dispatch.assignedEmployeeId) !== String(employeeId)) {
    throw Object.assign(new Error('Access denied: Dispatch not assigned to you'), { statusCode: 403 });
  }

  if (['OUT_FOR_DELIVERY', 'DELIVERED', 'RETURN_SUBMITTED', 'RECONCILED'].includes(dispatch.status)) {
    throw Object.assign(new Error(`Dispatch is already ${dispatch.status}`), { statusCode: 400 });
  }

  const item = dispatch.items.find(i => String(i.productId) === String(productId));
  if (!item) throw Object.assign(new Error('Product not part of this dispatch'), { statusCode: 404 });

  if (item.confirmedByEmployee) {
    return { dispatch: dispatch.toObject(), alreadyConfirmed: true, allConfirmed: dispatch.items.every(i => i.confirmedByEmployee) };
  }

  if (Number(item.allocatedQty || 0) < Number(item.requiredQty || 0)) {
    throw Object.assign(
      new Error(`Stock shortage for ${item.productName}: required ${item.requiredQty}, allocated ${item.allocatedQty || 0}. Full dispatch blocked.`),
      { statusCode: 400 }
    );
  }

  const now = new Date();
  item.confirmedByEmployee = true;
  item.confirmedAt = now;
  item.confirmedBy = employeeId;

  await DispatchStockAllocation.updateMany(
    { dispatchId: dispatch._id, productId: item.productId, status: 'RESERVED' },
    { $set: { confirmedBy: employeeId, confirmedAt: now } }
  );

  const allConfirmed = dispatch.items.length > 0 && dispatch.items.every(i => i.confirmedByEmployee);
  if (allConfirmed) {
    dispatch.status = 'STOCK_CONFIRMED';
  }
  await dispatch.save();

  const adminIds = await getActiveAdminIds();
  await notifyUsers({
    userIds: adminIds,
    type: 'STOCK_CONFIRMED',
    title: `Stock Confirmed — ${dispatch.dispatchNo}`,
    message: `${item.productName} (${item.allocatedQty} ${item.unit}) confirmed for ${dispatch.dispatchNo}.${allConfirmed ? ' All products ready for Take to Delivery.' : ''}`,
    metadata: {
      dispatchId: String(dispatch._id),
      productId: String(item.productId),
      allConfirmed,
      actionUrl: `/admin/dispatches/${dispatch._id}`
    }
  });

  await logAudit({
    userId: employeeId,
    action: 'CONFIRM_DISPATCH_ITEM',
    entity: 'DispatchOrder',
    entityId: String(dispatch._id),
    recordTitle: `${dispatch.dispatchNo} - ${item.productName}`,
    details: `Confirmed ${item.allocatedQty} ${item.unit} for ${item.productName}`,
    req
  });

  return { dispatch: dispatch.toObject(), alreadyConfirmed: false, allConfirmed };
};

/**
 * Atomically move confirmed reserved warehouse stock into employee custody (TAKE TO DELIVERY).
 */
const executeTakeToDelivery = async ({ dispatchId, employeeId, userRole, req = null }) => {
  const DispatchOrder = mongoose.model('DispatchOrder');
  const DispatchStockAllocation = mongoose.model('DispatchStockAllocation');
  const CompanyInventory = mongoose.model('CompanyInventory');
  const StockMovement = mongoose.model('StockMovement');
  const EmployeeStockCustody = mongoose.model('EmployeeStockCustody');
  const Invoice = mongoose.model('Invoice');

  const dispatch = await DispatchOrder.findById(dispatchId);
  if (!dispatch) throw Object.assign(new Error('Dispatch not found'), { statusCode: 404 });

  if (['DELIVERY_PERSON', 'SALESPERSON'].includes(userRole) && String(dispatch.assignedEmployeeId) !== String(employeeId)) {
    throw Object.assign(new Error('Access denied: Dispatch not assigned to you'), { statusCode: 403 });
  }

  // Idempotency guard against duplicate clicks
  if (['OUT_FOR_DELIVERY', 'DELIVERED', 'RETURN_SUBMITTED', 'RECONCILED'].includes(dispatch.status)) {
    return { dispatch: dispatch.toObject(), alreadyTaken: true };
  }

  if (!dispatch.items || dispatch.items.length === 0) {
    throw Object.assign(new Error('Dispatch has no line items'), { statusCode: 400 });
  }

  for (const item of dispatch.items) {
    if (!item.confirmedByEmployee) {
      throw Object.assign(new Error(`Confirm product "${item.productName}" before Take to Delivery`), { statusCode: 400 });
    }
    if (Number(item.allocatedQty || 0) < Number(item.requiredQty || 0)) {
      throw Object.assign(new Error(`Insufficient FIFO stock allocated for "${item.productName}"`), { statusCode: 400 });
    }
  }

  const allocations = await DispatchStockAllocation.find({
    dispatchId: dispatch._id,
    status: 'RESERVED'
  });

  if (allocations.length === 0) {
    throw Object.assign(new Error('No reserved FIFO allocations found. Click TAKE first.'), { statusCode: 400 });
  }

  // Validate physical stock before any mutation
  for (const alloc of allocations) {
    const lot = await CompanyInventory.findById(alloc.companyInventoryId).lean();
    if (!lot || Number(lot.quantity || 0) < Number(alloc.allocatedQty || 0)) {
      throw Object.assign(
        new Error(`Warehouse stock changed for batch ${alloc.batchId} (${alloc.stockId}). Cannot deduct negative inventory.`),
        { statusCode: 409 }
      );
    }
  }

  const targetEmployeeId = dispatch.assignedEmployeeId || employeeId;
  const now = new Date();

  // Atomically transition dispatch status first as optimistic lock against concurrent clicks
  const lockedDispatch = await DispatchOrder.findOneAndUpdate(
    { _id: dispatch._id, status: { $in: ['STOCK_CONFIRMED', 'STOCK_ALLOCATED', 'ASSIGNED'] } },
    { $set: { status: 'OUT_FOR_DELIVERY', stockTakenAt: now, stockTakenBy: employeeId } },
    { new: true }
  );

  if (!lockedDispatch) {
    const latest = await DispatchOrder.findById(dispatch._id).lean();
    return { dispatch: latest, alreadyTaken: true };
  }

  const deductedLots = [];
  try {
    for (const alloc of allocations) {
      const takeQty = Number(alloc.allocatedQty || 0);
      const decResult = await CompanyInventory.findOneAndUpdate(
        { _id: alloc.companyInventoryId, quantity: { $gte: takeQty } },
        [
          {
            $set: {
              quantity: { $subtract: ['$quantity', takeQty] },
              reservedQuantity: { $max: [0, { $subtract: [{ $ifNull: ['$reservedQuantity', 0] }, takeQty] }] }
            }
          }
        ],
        { new: true }
      );

      if (!decResult) {
        throw new Error(`Concurrent stock depletion detected on batch ${alloc.batchId}`);
      }
      deductedLots.push({ lotId: alloc.companyInventoryId, qty: takeQty });

      alloc.status = 'TAKEN_TO_DELIVERY';
      await alloc.save();

      await StockMovement.create({
        productId: alloc.productId,
        type: 'TRANSFER_OUT',
        quantity: takeQty,
        referenceId: `${dispatch.dispatchNo} | ${alloc.batchId}`,
        notes: `Warehouse Outward to Delivery Employee (${dispatch.dispatchNo} / Inv ${dispatch.invoiceNo} / Batch ${alloc.batchId})`
      });

      await EmployeeStockCustody.create({
        employeeId: targetEmployeeId,
        dispatchId: dispatch._id,
        invoiceId: dispatch.invoiceId,
        productId: alloc.productId,
        companyInventoryId: alloc.companyInventoryId,
        stockId: alloc.stockId,
        batchId: alloc.batchId,
        takenQty: takeQty,
        deliveredQty: 0,
        returnedQty: 0,
        adjustedQty: 0,
        remainingQty: takeQty,
        status: 'WITH_EMPLOYEE'
      });
    }
  } catch (txErr) {
    // Compensate any deducted lots + revert lock if failure occurred mid-batch
    for (const d of deductedLots) {
      await CompanyInventory.updateOne({ _id: d.lotId }, { $inc: { quantity: d.qty, reservedQuantity: d.qty } }).catch(() => null);
    }
    await DispatchOrder.updateOne({ _id: dispatch._id }, { $set: { status: 'STOCK_CONFIRMED' } }).catch(() => null);
    throw Object.assign(txErr, { statusCode: 409 });
  }

  await Invoice.updateOne({ _id: dispatch.invoiceId }, { $set: { fulfillmentStatus: 'OUT_FOR_DELIVERY' } });

  await recordWorkflowCalendarEvent({
    eventType: 'STOCK_TAKEN',
    title: `Out for Delivery: ${dispatch.dispatchNo} (${dispatch.shopName || dispatch.customerName})`,
    description: `${dispatch.totalCartons || 0} cartons transferred to delivery employee custody`,
    eventDate: now,
    dispatchId: dispatch._id,
    invoiceId: dispatch.invoiceId,
    customerName: dispatch.shopName || dispatch.customerName,
    assignedEmployeeId: targetEmployeeId,
    salespersonId: dispatch.salespersonId || null,
    status: 'OUT_FOR_DELIVERY',
    createdBy: employeeId
  });

  const adminIds = await getActiveAdminIds();
  const recipients = [...adminIds, dispatch.salespersonId].filter(Boolean);
  await notifyUsers({
    userIds: recipients,
    type: 'STOCK_TAKEN',
    title: `Stock Taken & Out for Delivery — ${dispatch.dispatchNo}`,
    message: `Stock transferred to delivery custody for ${dispatch.shopName || dispatch.customerName} (Inv ${dispatch.invoiceNo}).`,
    metadata: {
      dispatchId: String(dispatch._id),
      dispatchNo: dispatch.dispatchNo,
      invoiceId: String(dispatch.invoiceId),
      actionUrl: `/admin/dispatches/${dispatch._id}`
    }
  });

  await logAudit({
    userId: employeeId,
    action: 'TAKE_TO_DELIVERY',
    entity: 'DispatchOrder',
    entityId: String(dispatch._id),
    recordTitle: dispatch.dispatchNo,
    details: `Transferred ${allocations.length} batch lot(s) into employee custody`,
    req
  });

  return { dispatch: lockedDispatch.toObject(), alreadyTaken: false };
};

module.exports = {
  getEligibleLotsForProduct,
  releaseDispatchReservations,
  calculateAndAllocateStock,
  confirmProductAllocation,
  executeTakeToDelivery
};
