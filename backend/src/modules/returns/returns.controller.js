// src/modules/returns/returns.controller.js
const prisma = require('../../config/database');
const centralNotificationService = require('../../utils/centralNotificationService');


exports.createReturn = async (req, res, next) => {
  try {
    const { invoiceId, transferId, storeId, type, items, notes, receiveDestination, autoReceive } = req.body;
    let dealerId;

    if (req.user.role === 'DEALER') {
      dealerId = req.user.dealer.id;
    } else {
      dealerId = req.body.dealerId;
    }

    if (!dealerId) {
      return res.status(400).json({ success: false, message: 'Dealer ID is required' });
    }

    if (!items || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Return list must contain at least one product' });
    }

    const returnNo = `RET-${Date.now()}`;
    const resolvedType = type || 'DEALER_TO_WAREHOUSE';

    const returnRecord = await prisma.return.create({
      data: {
        returnNo,
        dealerId,
        storeId: storeId || undefined,
        invoiceId,
        transferId,
        type: resolvedType,
        items,
        status: 'PENDING',
        receiveDestination: receiveDestination || null,
        notes
      }
    });

    // If Admin logged & chose immediate receive destination, process receive right away
    if (req.user.role === 'ADMIN' && autoReceive && receiveDestination) {
      req.params.id = returnRecord.id;
      req.body.status = 'APPROVED';
      req.body.receiveDestination = receiveDestination;
      return exports.updateReturnStatus(req, res, next);
    }

    // Notify Admin or Dealer
    if (req.user.role === 'DEALER' && resolvedType === 'DEALER_TO_WAREHOUSE') {
      const admins = await prisma.user.findMany({ where: { role: 'ADMIN' } });
      for (const admin of admins) {
        await prisma.notification.create({
          data: {
            userId: admin.id,
            type: 'SYSTEM',
            title: 'New Return Request',
            message: `Dealer ${req.user.dealer.companyName} submitted a return request ${returnNo} for warehouse stock.`,
            metadata: { returnId: returnRecord.id }
          }
        });
      }
    }

    res.status(201).json({
      success: true,
      message: 'Return log created successfully',
      data: returnRecord
    });
  } catch (error) {
    next(error);
  }
};

exports.getReturns = async (req, res, next) => {
  try {
    const where = {};
    if (req.user.role === 'DEALER') {
      where.dealerId = req.user.dealer.id;
    } else if (['SALESPERSON', 'DELIVERY_PERSON'].includes(req.user.role)) {
      where.employeeUserId = req.user.id;
    } else if (req.query.dealerId) {
      where.dealerId = req.query.dealerId;
    }

    if (req.query.status) {
      where.status = req.query.status;
    }
    if (req.query.type) {
      where.type = req.query.type;
    }

    const returns = await prisma.return.findMany({
      where,
      include: {
        dealer: true
      },
      orderBy: { createdAt: 'desc' }
    });

    const DispatchOrder = prisma.mongoose?.models?.DispatchOrder;
    const UserModel = prisma.mongoose?.models?.User;

    // Resolve products, dispatch & delivery employee metadata for embedded Return items
    const enrichedReturns = [];
    for (const ret of returns) {
      const enrichedItems = [];
      for (const item of ret.items || []) {
        const prod = await prisma.product.findUnique({ where: { id: item.productId } }).catch(() => null);
        enrichedItems.push({
          ...item,
          product: prod
        });
      }
      let dispatchInfo = null;
      let employeeUser = null;
      if (ret.dispatchId && DispatchOrder) {
        dispatchInfo = await DispatchOrder.findById(ret.dispatchId).select('dispatchNo invoiceNo customerName shopName').lean().catch(() => null);
      }
      if (ret.employeeUserId && UserModel) {
        employeeUser = await UserModel.findById(ret.employeeUserId).select('name employeeId username phone').lean().catch(() => null);
      }
      enrichedReturns.push({
        ...ret,
        dispatch: dispatchInfo,
        employeeUser,
        items: enrichedItems
      });
    }

    res.json({ success: true, data: enrichedReturns });
  } catch (error) {
    next(error);
  }
};

exports.updateReturnStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, notes, receiveDestination } = req.body;

    if (!['APPROVED', 'REJECTED'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    const ret = await prisma.return.findUnique({
      where: { id },
      include: { dealer: true }
    });

    if (!ret) {
      return res.status(404).json({ success: false, message: 'Return record not found' });
    }

    if (ret.status !== 'PENDING') {
      return res.status(400).json({ success: false, message: 'Return is already processed' });
    }

    // Auth validation
    if (req.user.role === 'DEALER') {
      if (ret.type !== 'STORE_TO_DEALER') {
        return res.status(403).json({ success: false, message: 'Dealers can only approve returns from retail stores' });
      }
      if (ret.dealerId !== req.user.dealer.id) {
        return res.status(403).json({ success: false, message: 'Unauthorized' });
      }
    }

    const dest = status === 'APPROVED'
      ? (ret.type === 'STORE_TO_DEALER' ? 'DEALER_STOCK' : (receiveDestination || 'WAREHOUSE_STOCK'))
      : null;

    const updated = await prisma.$transaction(async (tx) => {
      const updatePayload = {
        status,
        notes,
        receiveDestination: dest,
        receivedAt: status === 'APPROVED' ? new Date() : undefined,
        receivedBy: req.user?.name || req.user?.email || req.user?.role || 'Admin'
      };
      if (ret.type === 'DELIVERY_RETURN') {
        updatePayload.verificationStatus = status === 'APPROVED' ? 'VERIFIED' : 'REJECTED';
        updatePayload.verifiedBy = updatePayload.receivedBy;
        updatePayload.verifiedAt = new Date();
      }
      const up = await tx.return.update({
        where: { id },
        data: updatePayload
      });

      if (status === 'APPROVED') {
        // Adjust stock vs separated inventory
        for (const item of ret.items || []) {
          const prodRecord = await prisma.product.findUnique({ where: { id: item.productId } }).catch(() => null);
          const itemLabel = prodRecord?.name || item.productName || item.product?.name || 'Returned Item';

          if (ret.type === 'DEALER_TO_WAREHOUSE' || ret.type === 'DELIVERY_RETURN') {
            // A. Decrement Dealer Stock if Dealer Return
            if (ret.type === 'DEALER_TO_WAREHOUSE' && ret.dealerId) {
              const dStock = await tx.dealerInventory.findUnique({
                where: { dealerId_productId: { dealerId: ret.dealerId, productId: item.productId } }
              });
              if (dStock) {
                const deductQty = Math.min(dStock.quantity, item.quantity);
                await tx.dealerInventory.update({
                  where: { id: dStock.id },
                  data: { quantity: dStock.quantity - deductQty }
                });

                await tx.stockMovement.create({
                  data: {
                    productId: item.productId,
                    type: 'OUT',
                    quantity: deductQty,
                    referenceId: ret.id,
                    notes: `Stock Return ${ret.returnNo} to warehouse: ${deductQty} items deducted`
                  }
                });
              }
            }

            // B. Strict separation between Stock Management (WAREHOUSE_STOCK) & Inventory Hold / Scrap (RAW_INVENTORY / DAMAGED_SCRAP)
            if (dest === 'WAREHOUSE_STOCK') {
              const CompanyInventoryModel = prisma.mongoose?.models?.CompanyInventory;
              const finishedLot = CompanyInventoryModel
                ? await CompanyInventoryModel.findOne({
                    productId: item.productId,
                    ...(item.batchId ? { batchId: item.batchId } : {}),
                    category: { $nin: ['Damaged / Scrap', 'Return Inspection Hold', 'Raw Material', 'Packaging'] }
                  }).sort({ createdAt: -1 })
                : null;
              if (finishedLot) {
                finishedLot.quantity = Number(finishedLot.quantity || 0) + Number(item.quantity || 0);
                await finishedLot.save();
              } else {
                await tx.companyInventory.create({
                  data: {
                    productId: item.productId,
                    stockId: item.stockId || `STK-RET-${Date.now().toString().slice(-4)}`,
                    batchId: item.batchId || `BATCH-RET-${Date.now().toString().slice(-4)}`,
                    itemName: itemLabel,
                    quantity: item.quantity,
                    category: 'Finished Goods',
                    status: 'Available'
                  }
                });
              }

              await prisma.product.updateMany({
                where: { id: item.productId },
                data: { stock: { increment: item.quantity } }
              }).catch(() => { });

              await tx.stockMovement.create({
                data: {
                  productId: item.productId,
                  type: 'IN',
                  quantity: item.quantity,
                  referenceId: ret.returnNo || ret.id,
                  notes: `[STOCK RECEIVE] Return ${ret.returnNo} received into sellable warehouse stock (+${item.quantity})`
                }
              });
            } else {
              // Separated Inventory Hold or Damaged/Scrap — do NOT add to Product.stock or Finished Goods!
              const isScrap = dest === 'DAMAGED_SCRAP';
              const targetCategory = isScrap ? 'Damaged / Scrap' : 'Return Inspection Hold';
              const separatedStockId = `${isScrap ? 'SCRAP' : 'RET-INV'}-${String(item.productId).slice(-6).toUpperCase()}`;

              const existingHold = await tx.companyInventory.findFirst({
                where: { stockId: separatedStockId }
              }).catch(() => null);

              if (existingHold) {
                await tx.companyInventory.update({
                  where: { id: existingHold.id },
                  data: { quantity: Number(existingHold.quantity || 0) + Number(item.quantity || 0) }
                });
              } else {
                await tx.companyInventory.create({
                  data: {
                    productId: item.productId,
                    stockId: separatedStockId,
                    batchId: item.batchId || (isScrap ? 'SCRAP' : 'HOLD'),
                    itemName: `${itemLabel} (${isScrap ? 'Damaged/Scrap' : 'Return Hold'})`,
                    quantity: item.quantity,
                    category: targetCategory,
                    storageLocation: isScrap ? 'Quarantine Scrap Bay' : 'QC Inspection Hold Bay',
                    status: isScrap ? 'Damaged' : 'Inspection Hold'
                  }
                });
              }

              await tx.stockMovement.create({
                data: {
                  productId: item.productId,
                  type: 'ADJUSTMENT',
                  quantity: item.quantity,
                  referenceId: ret.returnNo || ret.id,
                  notes: `[INVENTORY RECEIVE - ${dest}] Return ${ret.returnNo} routed to ${targetCategory} (${item.quantity} units, excluded from sellable stock)`
                }
              });
            }
          } else if (ret.type === 'STORE_TO_DEALER') {
            // Retail outlet returns to Dealer -> Dealer inventory goes back up
            const dStock = await tx.dealerInventory.findUnique({
              where: { dealerId_productId: { dealerId: ret.dealerId, productId: item.productId } }
            });
            if (dStock) {
              await tx.dealerInventory.update({
                where: { id: dStock.id },
                data: { quantity: dStock.quantity + item.quantity }
              });
            } else {
              await tx.dealerInventory.create({
                data: {
                  dealerId: ret.dealerId,
                  productId: item.productId,
                  quantity: item.quantity
                }
              });
            }

            await tx.stockMovement.create({
              data: {
                productId: item.productId,
                type: 'IN',
                quantity: item.quantity,
                referenceId: ret.id,
                notes: `Store Return ${ret.returnNo} to dealer: ${item.quantity} items returned`
              }
            });
          }
        }
      }

      // Notify dealer or delivery employee if admin approved/rejected
      const recipientUserId = ret.dealer?.userId || ret.employeeUserId || null;
      if (req.user.role === 'ADMIN' && recipientUserId) {
        await tx.notification.create({
          data: {
            userId: recipientUserId,
            type: 'ACCOUNT_UPDATE',
            title: `Return Request ${status}`,
            message: `Return ${ret.returnNo} has been ${status.toLowerCase()}${dest ? ` -> ${dest.replace('_', ' ')}` : ''}. Remarks: ${notes || 'N/A'}`,
            metadata: { returnId: ret.id, dispatchId: ret.dispatchId ? String(ret.dispatchId) : undefined, status }
          }
        });
      }

      return up;
    });

    if (ret.type === 'DELIVERY_RETURN' && ret.dispatchId) {
      const { recordWorkflowCalendarEvent } = require('../dispatches/dispatchAutomation.service');
      const DispatchOrder = prisma.mongoose?.models?.DispatchOrder;
      const dispatch = DispatchOrder ? await DispatchOrder.findById(ret.dispatchId).lean().catch(() => null) : null;
      if (dispatch) {
        recordWorkflowCalendarEvent({
          eventType: 'RETURN_VERIFIED',
          title: `Return ${status}: ${ret.returnNo}`,
          description: `${dispatch.dispatchNo} • ${dest || status}`,
          eventDate: new Date(),
          dispatchId: dispatch._id,
          invoiceId: dispatch.invoiceId,
          customerName: dispatch.shopName || dispatch.customerName,
          assignedEmployeeId: dispatch.assignedEmployeeId || null,
          salespersonId: dispatch.salespersonId || null,
          status: status === 'APPROVED' ? 'VERIFIED' : 'REJECTED',
          createdBy: req.user.id
        }).catch(() => {});
      }
    }

    if (status === 'APPROVED' && ret.dealer) {
      centralNotificationService.notifyCreditNoteIssued({
        creditNoteNumber: `CN-${ret.returnNo}`,
        amount: ret.items?.reduce((sum, i) => sum + ((i.quantity || 1) * (i.price || 100)), 0) || 0
      }, ret, ret.dealer).catch(err => console.error('[NOTIF ERROR] Credit note alert failed:', err.message));
    }

    res.json({ success: true, message: `Return request ${status.toLowerCase()} successfully`, data: updated });
  } catch (error) {
    next(error);
  }
};

exports.getReturnsSummary = async (req, res, next) => {
  try {
    const where = {};
    if (req.user.role === 'DEALER') {
      where.dealerId = req.user.dealer.id;
    }
    const returns = await prisma.return.findMany({
      where,
      include: { dealer: true },
      orderBy: { createdAt: 'desc' }
    });
    const products = await prisma.product.findMany({});
    const prodMap = new Map(products.map(p => [String(p.id || p._id), p]));

    const summary = {
      total: returns.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      warehouseStockQty: 0,
      rawInventoryQty: 0,
      damagedScrapQty: 0,
      dealerStockQty: 0,
      totalUnits: 0,
      totalValue: 0,
      reasonBreakdown: {}
    };

    returns.forEach((ret) => {
      if (ret.status === 'PENDING') summary.pending += 1;
      else if (ret.status === 'APPROVED') summary.approved += 1;
      else if (ret.status === 'REJECTED') summary.rejected += 1;

      (ret.items || []).forEach((item) => {
        const qty = Number(item.quantity || 0);
        const prod = prodMap.get(String(item.productId));
        const val = qty * Number(prod?.price || 0);
        summary.totalUnits += qty;
        summary.totalValue += val;

        const rsn = item.reason || 'Defective/Return';
        summary.reasonBreakdown[rsn] = (summary.reasonBreakdown[rsn] || 0) + qty;

        if (ret.status === 'APPROVED') {
          if (ret.receiveDestination === 'RAW_INVENTORY') summary.rawInventoryQty += qty;
          else if (ret.receiveDestination === 'DAMAGED_SCRAP') summary.damagedScrapQty += qty;
          else if (ret.receiveDestination === 'DEALER_STOCK' || ret.type === 'STORE_TO_DEALER') summary.dealerStockQty += qty;
          else summary.warehouseStockQty += qty;
        }
      });
    });

    res.json({ success: true, data: summary });
  } catch (error) {
    next(error);
  }
};

