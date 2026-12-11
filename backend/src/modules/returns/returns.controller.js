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

    // Resolve products manually because items are embedded inside Returns
    const enrichedReturns = [];
    for (const ret of returns) {
      const enrichedItems = [];
      for (const item of ret.items || []) {
        const prod = await prisma.product.findUnique({ where: { id: item.productId } });
        enrichedItems.push({
          ...item,
          product: prod
        });
      }
      enrichedReturns.push({
        ...ret,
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
      const up = await tx.return.update({
        where: { id },
        data: {
          status,
          notes,
          receiveDestination: dest,
          receivedAt: status === 'APPROVED' ? new Date() : undefined,
          receivedBy: req.user?.name || req.user?.email || req.user?.role || 'Admin'
        }
      });

      if (status === 'APPROVED') {
        // Adjust stock vs separated inventory
        for (const item of ret.items || []) {
          const prodRecord = await prisma.product.findUnique({ where: { id: item.productId } }).catch(() => null);
          const itemLabel = prodRecord?.name || item.product?.name || 'Returned Item';

          if (ret.type === 'DEALER_TO_WAREHOUSE') {
            // A. Decrement Dealer Stock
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

            // B. Strict separation between Stock Management (WAREHOUSE_STOCK) & Inventory Hold / Scrap (RAW_INVENTORY / DAMAGED_SCRAP)
            if (dest === 'WAREHOUSE_STOCK') {
              const cStock = await tx.companyInventory.findUnique({ where: { productId: item.productId } });
              if (cStock) {
                await tx.companyInventory.update({
                  where: { id: cStock.id },
                  data: { quantity: Number(cStock.quantity || 0) + Number(item.quantity || 0) }
                });
              } else {
                await tx.companyInventory.create({
                  data: {
                    productId: item.productId,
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
                  referenceId: ret.id,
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
                    stockId: separatedStockId,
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
                  referenceId: ret.id,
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

      // Notify dealer if admin approved/rejected
      if (req.user.role === 'ADMIN') {
        await tx.notification.create({
          data: {
            userId: ret.dealer.userId,
            type: 'ACCOUNT_UPDATE',
            title: `Return Request ${status}`,
            message: `Your return request ${ret.returnNo} has been ${status.toLowerCase()}. Remarks: ${notes || 'N/A'}`,
            metadata: { returnId: ret.id, status }
          }
        });
      }

      return up;
    });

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

