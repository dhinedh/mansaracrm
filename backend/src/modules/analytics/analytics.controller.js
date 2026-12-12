// src/modules/analytics/analytics.controller.js
const prisma = require('../../config/database');
const mongoose = require('mongoose');
const { generateInvoicePdf } = require('../../utils/pdfGenerator');

exports.getAdminAnalytics = async (req, res, next) => {
  try {
    // 1. Core time boundaries
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    // 2. Daily metrics
    // Today's sales (all invoices generated today)
    const todayInvoices = await prisma.invoice.findMany({
      where: {
        createdAt: { gte: startOfToday, lte: endOfToday },
        status: { in: ['GENERATED', 'PAID', 'OPEN', 'CLOSED'] }
      }
    });
    const todaySales = todayInvoices.reduce((acc, inv) => acc + parseFloat(inv.totalAmount || 0), 0);

    // Today's collections received (invoices marked PAID today)
    const todayPaidInvoices = await prisma.invoice.findMany({
      where: {
        paidAt: { gte: startOfToday, lte: endOfToday },
        status: 'PAID'
      }
    });
    const collectionsReceived = todayPaidInvoices.reduce((acc, inv) => acc + parseFloat(inv.totalAmount || 0), 0);

    // Today's orders received (count of dealer stock requests today + invoices today)
    const todayRequestsCount = await prisma.stockRequest.count({
      where: {
        createdAt: { gte: startOfToday, lte: endOfToday }
      }
    });
    const ordersReceived = todayInvoices.length + todayRequestsCount;

    // Dispatch pending count
    const dispatchPending = await prisma.stockTransfer.count({
      where: { status: 'PENDING' }
    });

    // 3. Financial metrics
    // Outstanding amount (unpaid invoices)
    const outstandingInvoices = await prisma.invoice.findMany({
      where: { status: { in: ['GENERATED', 'OPEN'] } }
    });
    const outstandingAmount = outstandingInvoices.reduce((acc, inv) => acc + parseFloat(inv.totalAmount || 0), 0);

    // Total sales stats
    const totalSales = await prisma.invoice.aggregate({
      _sum: {
        totalAmount: true,
        subtotal: true,
        totalGst: true
      },
      where: {
        status: { in: ['GENERATED', 'PAID', 'CLOSED', 'OPEN'] }
      }
    });
    const revenue = parseFloat(totalSales._sum.totalAmount || 0);
    const profitEstimate = revenue * 0.15; // 15% estimated profit margin

    // 4. Zone-wise/Area-wise sales distribution
    const invoices = await prisma.invoice.findMany({
      where: { status: { in: ['GENERATED', 'PAID', 'CLOSED', 'OPEN'] } },
      include: { dealer: true }
    });

    const zoneSales = {};
    const zonePlayers = {}; 
    const areaSales = {};
    const channelSales = { B2B: 0, RETAIL: 0, WEBSITE: 0, E_COMMERCE: 0, ECOMMERCE: 0, QUICK_COMMERCE: 0 };

    invoices.forEach(inv => {
      const dealerObj = inv.dealer || null;
      const dealerZones = (dealerObj?.zones && dealerObj.zones.length > 0)
        ? dealerObj.zones
        : (dealerObj?.zone ? [dealerObj.zone] : ['Direct / Retail']);
      const area = dealerObj?.area || 'Direct / Retail';
      const amt = parseFloat(inv.totalAmount || 0);
      // Determine effective channel:
      // B2B = warehouse-to-dealer transfer invoice
      // RETAIL = dealer-to-store billing (no B2B channel but has storeId or channel=null)
      let chan = inv.channel || 'B2B';
      if (chan === 'B2B' && inv.storeId) chan = 'RETAIL'; // dealer billing to a store is retail

      dealerZones.forEach(zone => {
        zoneSales[zone] = (zoneSales[zone] || 0) + amt;
        if (!zonePlayers[zone]) zonePlayers[zone] = {};
        const co = dealerObj?.companyName || inv.customerName || 'Direct / Retail';
        zonePlayers[zone][co] = (zonePlayers[zone][co] || 0) + amt;
      });

      areaSales[area] = (areaSales[area] || 0) + amt;
      channelSales[chan] = (channelSales[chan] || 0) + amt;
    });

    const zoneData = Object.keys(zoneSales).map(name => ({
      name,
      value: zoneSales[name],
      dealerCount: Object.keys(zonePlayers[name] || {}).length,
      players: Object.entries(zonePlayers[name] || {}).map(([co, rev]) => ({ companyName: co, revenue: rev }))
    }));
    const areaData = Object.keys(areaSales).map(name => ({ name, value: areaSales[name] }));
    const channelData = Object.keys(channelSales).map(name => ({ name, value: channelSales[name] }));

    // 5. Performance Rankings (Distributor vs Retailer)
    const dealerPerformanceRaw = await prisma.invoice.groupBy({
      by: ['dealerId'],
      _sum: { totalAmount: true },
      where: { status: { in: ['GENERATED', 'PAID', 'CLOSED', 'OPEN'] } },
      orderBy: { _sum: { totalAmount: 'desc' } }
    });

    const dealerPerformance = [];
    const distributorPerformance = [];

    const uniqueDealerIds = [...new Set(dealerPerformanceRaw.map(i => i.dealerId).filter(Boolean))];
    const dealersRes = uniqueDealerIds.length > 0
      ? await prisma.dealer.findMany({ where: { id: { in: uniqueDealerIds } }, take: uniqueDealerIds.length })
      : { data: [] };
    const dealerMap = new Map((dealersRes.data || dealersRes).map(d => [d.id, d]));

    for (const item of dealerPerformanceRaw) {
      const dealer = dealerMap.get(item.dealerId);
      if (dealer) {
        const perfData = {
          dealerId: item.dealerId,
          companyName: dealer.companyName,
          dealerType: dealer.dealerType,
          totalAmount: parseFloat(item._sum.totalAmount)
        };
        if (['DISTRIBUTOR', 'SUPER_DISTRIBUTOR'].includes(dealer.dealerType)) {
          distributorPerformance.push(perfData);
        } else {
          dealerPerformance.push(perfData);
        }
      }
    }

    // 6. Fast & Slow Movers (Warehouse Transfers log)
    const productTransfers = await prisma.stockTransferItem.groupBy({
      by: ['productId'],
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } }
    });

    const productMovement = [];
    const uniqueTransferProductIds = [...new Set(productTransfers.map(i => i.productId).filter(Boolean))];
    const productsRes = uniqueTransferProductIds.length > 0
      ? await prisma.product.findMany({ where: { id: { in: uniqueTransferProductIds } }, take: uniqueTransferProductIds.length })
      : { data: [] };
    const productMap = new Map((productsRes.data || productsRes).map(p => [p.id, p]));

    for (const item of productTransfers) {
      const product = productMap.get(item.productId);
      if (product) {
        productMovement.push({
          productId: item.productId,
          name: product.name,
          sku: product.sku,
          quantityTransferred: item._sum.quantity
        });
      }
    }

    // If no transfers yet, fallback to all active products with 0
    if (productMovement.length === 0) {
      const allProdsRes = await prisma.product.findMany({ where: { isActive: true }, take: 10 });
      const allProds = allProdsRes.data || allProdsRes;
      allProds.forEach(p => {
        productMovement.push({
          productId: p.id,
          name: p.name,
          sku: p.sku,
          quantityTransferred: 0
        });
      });
    }

    const fastMovers = productMovement.slice(0, 5);
    const slowMovers = [...productMovement].reverse().slice(0, 5);

    // 7. Core Counts
    const totalDealers = await prisma.dealer.count();
    const activeDealers = await prisma.user.count({ where: { role: 'DEALER', isActive: true } });
    const totalProducts = await prisma.product.count({ where: { isActive: true } });
    const totalInvoices = await prisma.invoice.count();

    // 8. Lead and Visit metrics (for CRM Reports conversion)
    const totalLeads = await prisma.lead.count();
    const convertedLeads = await prisma.lead.count({ where: { status: 'CONVERTED' } });
    const leadConversionRate = totalLeads > 0 ? (convertedLeads / totalLeads) * 100 : 0;
    const totalVisits = await prisma.visit.count();
    const totalSamples = await prisma.sample.count();

    res.json({
      success: true,
      data: {
        kpis: {
          totalRevenue: revenue,
          totalSubtotal: parseFloat(totalSales._sum.subtotal || 0),
          totalGst: parseFloat(totalSales._sum.totalGst || 0),
          totalDealers,
          activeDealers,
          totalProducts,
          totalInvoices,
          // Daily Stats
          todaySales,
          ordersReceived,
          dispatchPending,
          collectionsReceived,
          // Financial Stats
          outstandingAmount,
          revenue,
          profitEstimate
        },
        zoneSales: zoneData,
        areaSales: areaData,
        channelSales: channelData,
        dealerPerformance: dealerPerformance.slice(0, 10),
        distributorPerformance: distributorPerformance.slice(0, 10),
        fastMovers,
        slowMovers,
        crmStats: {
          totalLeads,
          convertedLeads,
          leadConversionRate,
          totalVisits,
          totalSamples
        }
      }
    });
  } catch (error) {
    next(error);
  }
};


exports.getDealerAnalytics = async (req, res, next) => {
  try {
    const dealerId = req.user.dealer.id;

    // 1. Dealer Sales Stats (My Invoices generated)
    const mySales = await prisma.invoice.aggregate({
      _sum: {
        totalAmount: true
      },
      _count: {
        id: true
      },
      where: {
        dealerId,
        status: { in: ['GENERATED', 'PAID', 'CLOSED', 'OPEN'] }
      }
    });

    // 2. Fast/Slow Moving products in Dealer Store bills
    // Aggregate by quantity in invoice items
    const invoiceItemsGrouped = await prisma.invoiceItem.groupBy({
      by: ['productId'],
      _sum: {
        quantity: true
      },
      where: {
        invoice: {
          dealerId,
          status: { in: ['GENERATED', 'PAID', 'CLOSED', 'OPEN'] }
        }
      },
      orderBy: {
        _sum: {
          quantity: 'desc'
        }
      }
    });

    const fastMovers = [];
    const slowMovers = [];

    const uniqueDealerProductIds = [...new Set(invoiceItemsGrouped.map(i => i.productId).filter(Boolean))];
    const dealerProdsRes = uniqueDealerProductIds.length > 0
      ? await prisma.product.findMany({ where: { id: { in: uniqueDealerProductIds } }, take: uniqueDealerProductIds.length })
      : { data: [] };
    const dealerProductMap = new Map((dealerProdsRes.data || dealerProdsRes).map(p => [p.id, p]));

    // Let's split into fast (> 50 qty) or slow (< 10 qty) or simple top 5 vs bottom 5
    for (let i = 0; i < invoiceItemsGrouped.length; i++) {
      const item = invoiceItemsGrouped[i];
      const product = dealerProductMap.get(item.productId);
      if (product) {
        const productStats = {
          productId: item.productId,
          name: product.name,
          sku: product.sku,
          quantitySold: item._sum.quantity
        };

        if (i < 5) {
          fastMovers.push(productStats);
        } else {
          slowMovers.push(productStats);
        }
      }
    }

    // 3. Store-wise performance
    const storeSalesRaw = await prisma.invoice.groupBy({
      by: ['storeId'],
      _sum: {
        totalAmount: true
      },
      where: {
        dealerId,
        status: { in: ['GENERATED', 'PAID', 'CLOSED', 'OPEN'] }
      },
      orderBy: {
        _sum: {
          totalAmount: 'desc'
        }
      }
    });

    const storeSales = [];
    const uniqueStoreIds = [...new Set(storeSalesRaw.map(i => i.storeId).filter(Boolean))];
    const storesRes = uniqueStoreIds.length > 0
      ? await prisma.store.findMany({ where: { id: { in: uniqueStoreIds } }, take: uniqueStoreIds.length })
      : { data: [] };
    const storeMap = new Map((storesRes.data || storesRes).map(s => [s.id, s]));

    for (const item of storeSalesRaw) {
      const store = storeMap.get(item.storeId);
      if (store) {
        storeSales.push({
          storeId: item.storeId,
          name: store.name,
          totalSales: parseFloat(item._sum.totalAmount)
        });
      }
    }

    // 4. Stock alert level (products running low in dealer's inventory)
    const lowStockAlertsRes = await prisma.dealerInventory.findMany({
      where: {
        dealerId,
        quantity: { lte: 10 } // Alert threshold
      },
      include: {
        product: true
      },
      orderBy: { quantity: 'asc' }
    });
    const lowStockAlerts = lowStockAlertsRes.data || lowStockAlertsRes;

    res.json({
      success: true,
      data: {
        kpis: {
          totalSales: parseFloat(mySales._sum.totalAmount || 0),
          totalBills: mySales._count.id
        },
        fastMovers,
        slowMovers: slowMovers.slice(-5), // bottom 5
        storeSales,
        lowStockAlerts: lowStockAlerts.map(inv => ({
          productId: inv.productId,
          name: inv.product.name,
          sku: inv.product.sku,
          quantity: inv.quantity
        }))
      }
    });
  } catch (error) {
    next(error);
  }
};

exports.getConsolidatedReport = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    
    let start = startDate ? new Date(startDate) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    start.setHours(0, 0, 0, 0);

    let end = endDate ? new Date(endDate) : new Date();
    end.setHours(23, 59, 59, 999);

    let dealerId = null;
    if (req.user.role === 'DEALER') {
      dealerId = req.user.dealer.id;
    } else if (req.query.dealerId) {
      dealerId = req.query.dealerId;
    }

    const invoiceWhere = {
      createdAt: { gte: start, lte: end },
      status: { in: ['GENERATED', 'PAID', 'CLOSED', 'OPEN'] }
    };
    if (dealerId) {
      invoiceWhere.dealerId = dealerId;
    }

    const invoices = await prisma.invoice.findMany({
      where: invoiceWhere,
      include: { dealer: true, store: true }
    });

    let grossSales = 0;
    let totalDiscount = 0;
    let netSales = 0;
    let totalGst = 0;
    let shipping = 0;
    
    let cashSales = 0;
    let onlineSales = 0;
    let creditSales = 0;

    invoices.forEach(inv => {
      const sub = parseFloat(inv.subtotal || 0);
      const gst = parseFloat(inv.totalGst || 0);
      const ship = parseFloat(inv.shippingCharges || 0);
      const disc = parseFloat(inv.totalDiscount || 0);
      const original = sub + gst + ship;
      const finalAmt = parseFloat(inv.totalAmount || 0);

      grossSales += original;
      totalDiscount += disc;
      netSales += finalAmt;
      totalGst += gst;
      shipping += ship;

      if (inv.status === 'OPEN') {
        creditSales += finalAmt;
      } else {
        const method = inv.paymentMethod || 'CASH';
        if (method === 'ONLINE') {
          onlineSales += finalAmt;
        } else {
          cashSales += finalAmt;
        }
      }
    });

    const expenseWhere = {
      date: { gte: start, lte: end }
    };
    if (dealerId) {
      expenseWhere.dealerId = dealerId;
    }

    const expenses = await prisma.expense.findMany({
      where: expenseWhere
    });

    let totalGeneralExpenses = 0;
    const categoryExpenses = {};
    expenses.forEach(exp => {
      const amt = parseFloat(exp.amount || 0);
      totalGeneralExpenses += amt;
      categoryExpenses[exp.category] = (categoryExpenses[exp.category] || 0) + amt;
    });

    const promoWhere = {
      createdAt: { gte: start, lte: end }
    };
    if (dealerId) {
      const dealerStores = await prisma.store.findMany({
        where: { dealerId, isActive: true }
      });
      const storeIds = dealerStores.map(s => s.id);
      promoWhere.OR = [
        { storeId: { in: storeIds } },
        { distributedTo: 'STORE', storeId: { in: storeIds } }
      ];
    }
    
    const promoDistributions = await prisma.offerDistribution.findMany({
      where: promoWhere,
      include: { offerItem: true }
    });

    let totalPromoExpenses = 0;
    promoDistributions.forEach(dist => {
      const qty = parseInt(dist.quantity || 0);
      const cost = parseFloat(dist.unitCost || (dist.offerItem ? dist.offerItem.unitCost : 0) || 0);
      totalPromoExpenses += qty * cost;
    });

    const totalExpenses = totalGeneralExpenses + totalPromoExpenses;
    const netProfit = netSales - totalExpenses;

    res.json({
      success: true,
      data: {
        dateRange: { startDate: start, endDate: end },
        sales: {
          grossSales,
          totalDiscount,
          netSales,
          totalGst,
          cgst: totalGst / 2,
          sgst: totalGst / 2,
          shipping,
          invoiceCount: invoices.length,
          breakdown: {
            cashSales,
            onlineSales,
            creditSales
          }
        },
        expenses: {
          totalExpenses,
          generalExpenses: totalGeneralExpenses,
          promotionalExpenses: totalPromoExpenses,
          categoryBreakdown: categoryExpenses
        },
        financials: {
          totalIncome: netSales,
          totalExpenses,
          netProfit,
          outcome: netProfit >= 0 ? 'PROFIT' : 'LOSS'
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

const buildReportHtml = (data, user, startDate, endDate) => {
  const { sales, expenses, financials } = data;
  const formattedStart = new Date(startDate).toLocaleDateString('en-IN');
  const formattedEnd = new Date(endDate).toLocaleDateString('en-IN');
  const generatedAt = new Date().toLocaleString('en-IN');

  const categoryRows = Object.entries(expenses.categoryBreakdown)
    .map(([cat, amt]) => `
      <tr style="border-bottom: 1px solid #f1f5f9;">
        <td style="padding: 10px; font-weight: 550; color: #475569;">${cat}</td>
        <td style="padding: 10px; text-align: right; font-weight: bold; color: #1e293b;">₹${amt.toFixed(2)}</td>
      </tr>
    `).join('') || `<tr><td colspan="2" style="padding: 12px; text-align: center; color: #94a3b8;">No general expenses recorded</td></tr>`;

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Consolidated Financial Report</title>
      <style>
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;800&display=swap');
        body {
          font-family: 'Outfit', sans-serif;
          margin: 0;
          padding: 0;
          color: #1e293b;
          font-size: 13px;
        }
        .header {
          background-color: #fff1f2;
          padding: 30px;
          border-bottom: 2px solid #fda4af;
          border-radius: 12px;
          margin-bottom: 30px;
        }
        .header h1 {
          margin: 0;
          color: #e11d48;
          font-size: 24px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        .header p {
          margin: 5px 0 0 0;
          color: #4f46e5;
          font-weight: 600;
        }
        .metadata {
          display: flex;
          justify-content: space-between;
          margin-top: 15px;
          font-size: 11px;
          color: #64748b;
        }
        .grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 20px;
          margin-bottom: 30px;
        }
        .card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 20px;
          box-shadow: 0 1px 3px rgba(0,0,0,0.02);
        }
        .card h2 {
          margin: 0 0 15px 0;
          font-size: 14px;
          font-weight: 800;
          color: #0f172a;
          border-bottom: 1.5px solid #f1f5f9;
          padding-bottom: 8px;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        table {
          width: 100%;
          border-collapse: collapse;
        }
        table th {
          background-color: #f8fafc;
          padding: 8px;
          font-weight: 600;
          color: #64748b;
          text-align: left;
          font-size: 10px;
          text-transform: uppercase;
        }
        table td {
          padding: 10px 8px;
        }
        .val-row {
          display: flex;
          justify-content: space-between;
          padding: 10px 0;
          border-bottom: 1px solid #f8fafc;
        }
        .val-label {
          color: #475569;
          font-weight: 500;
        }
        .val-value {
          font-weight: bold;
          color: #0f172a;
        }
        .pl-banner {
          background-color: ${financials.netProfit >= 0 ? '#ecfdf5' : '#fef2f2'};
          border: 1.5px solid ${financials.netProfit >= 0 ? '#10b981' : '#ef4444'};
          color: ${financials.netProfit >= 0 ? '#065f46' : '#991b1b'};
          padding: 20px;
          border-radius: 12px;
          text-align: center;
          margin-bottom: 30px;
        }
        .pl-banner h3 {
          margin: 0;
          font-size: 13px;
          text-transform: uppercase;
          font-weight: 800;
          letter-spacing: 1px;
        }
        .pl-banner .amount {
          font-size: 28px;
          font-weight: 800;
          margin: 5px 0 0 0;
        }
        .footer {
          margin-top: 50px;
          text-align: center;
          font-size: 10px;
          color: #94a3b8;
          border-top: 1px dashed #e2e8f0;
          padding-top: 15px;
        }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>Consolidated Financial Report</h1>
        <p>Mansara Foods Management Portal</p>
        <div class="metadata">
          <div><strong>Report Period:</strong> ${formattedStart} to ${formattedEnd}</div>
          <div><strong>Generated At:</strong> ${generatedAt}</div>
        </div>
      </div>

      <div class="pl-banner">
        <h3>Net Profit / Loss Outcome</h3>
        <div class="amount">₹${financials.netProfit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        <p style="margin: 5px 0 0 0; font-size: 11px; font-weight: bold; text-transform: uppercase;">
          Status: ${financials.outcome}
        </p>
      </div>

      <div class="grid">
        <!-- Sales Card -->
        <div class="card">
          <h2>Sales Summary</h2>
          <div class="val-row">
            <span class="val-label">Total Gross Sales:</span>
            <span class="val-value">₹${sales.grossSales.toFixed(2)}</span>
          </div>
          <div class="val-row">
            <span class="val-label">Total Discounts Given:</span>
            <span class="val-value" style="color: #ef4444;">-₹${sales.totalDiscount.toFixed(2)}</span>
          </div>
          <div class="val-row" style="background-color: #f8fafc; border-radius: 8px; padding: 10px 6px;">
            <span class="val-label" style="font-weight: bold;">Net Revenue:</span>
            <span class="val-value" style="color: #4f46e5;">₹${sales.netSales.toFixed(2)}</span>
          </div>
          <div class="val-row">
            <span class="val-label">GST Tax Collected:</span>
            <span class="val-value">₹${sales.totalGst.toFixed(2)}</span>
          </div>
          <div style="font-size: 10px; color: #64748b; margin-top: 10px; padding-left: 10px;">
            CGST (50%): ₹${sales.cgst.toFixed(2)} | SGST (50%): ₹${sales.sgst.toFixed(2)}
          </div>
        </div>

        <!-- Collections Card -->
        <div class="card">
          <h2>Payment Collections Breakdown</h2>
          <div class="val-row">
            <span class="val-label">Cash Payments:</span>
            <span class="val-value">₹${sales.breakdown.cashSales.toFixed(2)}</span>
          </div>
          <div class="val-row">
            <span class="val-label">Online / UPI Payments:</span>
            <span class="val-value">₹${sales.breakdown.onlineSales.toFixed(2)}</span>
          </div>
          <div class="val-row" style="background-color: #f8fafc; border-radius: 8px; padding: 10px 6px;">
            <span class="val-label" style="font-weight: bold;">Credit / Open Sales:</span>
            <span class="val-value" style="color: #ea580c;">₹${sales.breakdown.creditSales.toFixed(2)}</span>
          </div>
          <div class="val-row">
            <span class="val-label">Total Billed Invoices:</span>
            <span class="val-value">${sales.invoiceCount} Invoices</span>
          </div>
        </div>
      </div>

      <div class="grid">
        <!-- Expenses Card -->
        <div class="card">
          <h2>Expenses Summary</h2>
          <div class="val-row">
            <span class="val-label">General Expenses:</span>
            <span class="val-value">₹${expenses.generalExpenses.toFixed(2)}</span>
          </div>
          <div class="val-row">
            <span class="val-label">Promotional Material Cost:</span>
            <span class="val-value">₹${expenses.promotionalExpenses.toFixed(2)}</span>
          </div>
          <div class="val-row" style="background-color: #f8fafc; border-radius: 8px; padding: 10px 6px; margin-top: 10px;">
            <span class="val-label" style="font-weight: bold;">Total Expenses:</span>
            <span class="val-value" style="color: #ef4444;">₹${expenses.totalExpenses.toFixed(2)}</span>
          </div>
        </div>

        <!-- Expenses Categories -->
        <div class="card">
          <h2>General Category Sums</h2>
          <table style="font-size: 11px;">
            <thead>
              <tr style="border-bottom: 2px solid #e2e8f0;">
                <th style="padding: 10px;">Category</th>
                <th style="padding: 10px; text-align: right;">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${categoryRows}
            </tbody>
          </table>
        </div>
      </div>

      <div class="footer">
        Consolidated Financial Report &copy; 2026 Mansara Foods Pvt. Ltd. | Confidential
      </div>
    </body>
    </html>
  `;
};

exports.exportConsolidatedReportPdf = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    
    let start = startDate ? new Date(startDate) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    start.setHours(0, 0, 0, 0);

    let end = endDate ? new Date(endDate) : new Date();
    end.setHours(23, 59, 59, 999);

    let dealerId = null;
    if (req.user.role === 'DEALER') {
      dealerId = req.user.dealer.id;
    } else if (req.query.dealerId) {
      dealerId = req.query.dealerId;
    }

    const invoiceWhere = {
      createdAt: { gte: start, lte: end },
      status: { in: ['GENERATED', 'PAID', 'CLOSED', 'OPEN'] }
    };
    if (dealerId) {
      invoiceWhere.dealerId = dealerId;
    }

    const invoices = await prisma.invoice.findMany({
      where: invoiceWhere,
      include: { dealer: true, store: true }
    });

    let grossSales = 0;
    let totalDiscount = 0;
    let netSales = 0;
    let totalGst = 0;
    let shipping = 0;
    
    let cashSales = 0;
    let onlineSales = 0;
    let creditSales = 0;

    invoices.forEach(inv => {
      const sub = parseFloat(inv.subtotal || 0);
      const gst = parseFloat(inv.totalGst || 0);
      const ship = parseFloat(inv.shippingCharges || 0);
      const disc = parseFloat(inv.totalDiscount || 0);
      const original = sub + gst + ship;
      const finalAmt = parseFloat(inv.totalAmount || 0);

      grossSales += original;
      totalDiscount += disc;
      netSales += finalAmt;
      totalGst += gst;
      shipping += ship;

      if (inv.status === 'OPEN') {
        creditSales += finalAmt;
      } else {
        const method = inv.paymentMethod || 'CASH';
        if (method === 'ONLINE') {
          onlineSales += finalAmt;
        } else {
          cashSales += finalAmt;
        }
      }
    });

    const expenseWhere = {
      date: { gte: start, lte: end }
    };
    if (dealerId) {
      expenseWhere.dealerId = dealerId;
    }

    const expenses = await prisma.expense.findMany({
      where: expenseWhere
    });

    let totalGeneralExpenses = 0;
    const categoryExpenses = {};
    expenses.forEach(exp => {
      const amt = parseFloat(exp.amount || 0);
      totalGeneralExpenses += amt;
      categoryExpenses[exp.category] = (categoryExpenses[exp.category] || 0) + amt;
    });

    const promoWhere = {
      createdAt: { gte: start, lte: end }
    };
    if (dealerId) {
      const dealerStores = await prisma.store.findMany({
        where: { dealerId, isActive: true }
      });
      const storeIds = dealerStores.map(s => s.id);
      promoWhere.OR = [
        { storeId: { in: storeIds } },
        { distributedTo: 'STORE', storeId: { in: storeIds } }
      ];
    }
    
    const promoDistributions = await prisma.offerDistribution.findMany({
      where: promoWhere,
      include: { offerItem: true }
    });

    let totalPromoExpenses = 0;
    promoDistributions.forEach(dist => {
      const qty = parseInt(dist.quantity || 0);
      const cost = parseFloat(dist.unitCost || (dist.offerItem ? dist.offerItem.unitCost : 0) || 0);
      totalPromoExpenses += qty * cost;
    });

    const totalExpenses = totalGeneralExpenses + totalPromoExpenses;
    const netProfit = netSales - totalExpenses;

    const data = {
      sales: { grossSales, totalDiscount, netSales, totalGst, cgst: totalGst / 2, sgst: totalGst / 2, shipping, invoiceCount: invoices.length, breakdown: { cashSales, onlineSales, creditSales } },
      expenses: { totalExpenses, generalExpenses: totalGeneralExpenses, promotionalExpenses: totalPromoExpenses, categoryBreakdown: categoryExpenses },
      financials: { totalIncome: netSales, totalExpenses, netProfit, outcome: netProfit >= 0 ? 'PROFIT' : 'LOSS' }
    };

    const htmlContent = buildReportHtml(data, req.user, start, end);
    const pdfBuffer = await generateInvoicePdf(htmlContent);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=financial-report-${startDate || 'current'}.pdf`);
    res.send(pdfBuffer);
  } catch (error) {
    next(error);
  }
};

// POST /analytics/saved-reports
exports.createSavedReport = async (req, res, next) => {
  try {
    const { title, type, parameters, data } = req.body;
    if (!title || !type || !data) {
      return res.status(400).json({ success: false, message: 'Title, type, and data are required.' });
    }
    const saved = await prisma.savedReport.create({
      data: {
        title,
        type,
        parameters: parameters || {},
        data,
        createdBy: req.user.id,
        creatorName: req.user.name || req.user.email || 'Admin'
      }
    });
    res.status(201).json({ success: true, message: 'Report saved successfully.', data: saved });
  } catch (error) {
    next(error);
  }
};

// GET /analytics/saved-reports
exports.getSavedReports = async (req, res, next) => {
  try {
    const { type } = req.query;
    const where = {};
    if (type) where.type = type;

    const reports = await prisma.savedReport.findMany({
      where,
      orderBy: { createdAt: 'desc' }
    });
    res.json({ success: true, data: reports });
  } catch (error) {
    next(error);
  }
};

// GET /analytics/saved-reports/:id
exports.getSavedReportById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const report = await prisma.savedReport.findUnique({ where: { id } });
    if (!report) return res.status(404).json({ success: false, message: 'Saved report not found.' });
    res.json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
};

// DELETE /analytics/saved-reports/:id
exports.deleteSavedReport = async (req, res, next) => {
  try {
    const { id } = req.params;
    const report = await prisma.savedReport.findUnique({ where: { id } });
    if (!report) return res.status(404).json({ success: false, message: 'Saved report not found.' });

    await prisma.savedReport.delete({ where: { id } });
    res.json({ success: true, message: 'Saved report deleted successfully.' });
  } catch (error) {
    next(error);
  }
};

// GET /analytics/saved-reports/:id/pdf
exports.exportSavedReportPdf = async (req, res, next) => {
  try {
    const { id } = req.params;
    const report = await prisma.savedReport.findUnique({ where: { id } });
    if (!report) return res.status(404).json({ success: false, message: 'Saved report not found.' });

    let htmlContent = '';
    if (report.type === 'CONSOLIDATED') {
      const startDate = report.parameters?.startDate || report.createdAt;
      const endDate = report.parameters?.endDate || report.createdAt;
      htmlContent = buildReportHtml(report.data, { name: report.creatorName }, startDate, endDate);
    } else {
      htmlContent = buildGenericPdfHtml(report);
    }

    const pdfBuffer = await generateInvoicePdf(htmlContent);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=saved-report-${id}.pdf`);
    res.send(pdfBuffer);
  } catch (error) {
    next(error);
  }
};

// Helper for generic tabular PDF rendering
const buildGenericPdfHtml = (report) => {
  const headers = report.data.headers || [];
  const rows = report.data.rows || [];

  const ths = headers.map(h => `<th style="text-align: left; padding: 10px; background: #f1f5f9; color: #475569; font-weight: bold; border-bottom: 2px solid #cbd5e1; font-size: 10px; text-transform: uppercase;">${h}</th>`).join('');
  const trs = rows.map(row => `
    <tr style="border-bottom: 1px solid #f1f5f9;">
      ${row.map(val => `<td style="padding: 10px; color: #334155; font-size: 11px;">${val !== null && val !== undefined ? val : ''}</td>`).join('')}
    </tr>
  `).join('');

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${report.title}</title>
      <style>
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;800&display=swap');
        body { font-family: 'Outfit', sans-serif; color: #1e293b; font-size: 11px; margin: 0; padding: 20px; }
        .header { background: #f8fafc; border: 1px solid #e2e8f0; padding: 20px; border-radius: 12px; margin-bottom: 20px; }
        .header h1 { margin: 0 0 5px 0; font-size: 18px; color: #0f172a; font-weight: 800; }
        .header p { margin: 0; color: #64748b; font-size: 10px; font-weight: 600; }
        table { width: 100%; border-collapse: collapse; margin-top: 15px; }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>${report.title}</h1>
        <p>Report Type: ${report.type} | Date Generated: ${new Date(report.createdAt).toLocaleDateString('en-IN')} | Saved By: ${report.creatorName}</p>
      </div>
      <table>
        <thead>
          <tr>${ths}</tr>
        </thead>
        <tbody>
          ${trs}
        </tbody>
      </table>
    </body>
    </html>
  `;
};

// Short-TTL in-memory cache for executive & detailed reports (15s TTL)
const reportCache = new Map();
const REPORT_CACHE_TTL_MS = 15000;
const getCachedReport = (key) => {
  const hit = reportCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.payload;
  reportCache.delete(key);
  return null;
};
const setCachedReport = (key, payload) => {
  if (reportCache.size > 50) reportCache.clear();
  reportCache.set(key, { payload, expiresAt: Date.now() + REPORT_CACHE_TTL_MS });
};

// GET /analytics/executive-summary (MD / Directors Fast Unified Hub across Sectors & 6 Core Logs)
exports.getExecutiveSummary = async (req, res, next) => {
  try {
    const { startDate, endDate, refresh } = req.query;
    const cacheKey = `exec:${startDate || 'month'}:${endDate || 'today'}`;
    if (refresh !== 'true') {
      const cached = getCachedReport(cacheKey);
      if (cached) {
        return res.json({ success: true, cached: true, data: cached });
      }
    }

    const rawStart = startDate ? new Date(startDate) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const start = isNaN(rawStart.getTime()) ? new Date(new Date().getFullYear(), new Date().getMonth(), 1) : rawStart;
    start.setHours(0, 0, 0, 0);
    const rawEnd = endDate ? new Date(endDate) : new Date();
    const end = isNaN(rawEnd.getTime()) ? new Date() : rawEnd;
    end.setHours(23, 59, 59, 999);

    const safeFind = (model, filter = {}, projection = null, sort = null, lim = 0) => {
      if (!model) return Promise.resolve([]);
      let q = model.find(filter);
      if (projection) q = q.select(projection);
      if (sort) q = q.sort(sort);
      if (lim > 0) q = q.limit(lim);
      return q.lean().catch(() => []);
    };
    const safeCount = (model, filter = {}) =>
      model ? model.countDocuments(filter).catch(() => 0) : Promise.resolve(0);

    const PurchaseOrder = mongoose.models.PurchaseOrder;
    const GoodsReceiptNote = mongoose.models.GoodsReceiptNote;
    const RawMaterialItem = mongoose.models.RawMaterialItem;
    const StockMovement = mongoose.models.StockMovement;
    const StockTransfer = mongoose.models.StockTransfer;
    const Return = mongoose.models.Return;
    const Expense = mongoose.models.Expense;
    const OfferDistribution = mongoose.models.OfferDistribution;
    const Invoice = mongoose.models.Invoice;
    const FieldSalesOrder = mongoose.models.FieldSalesOrder;
    const Lead = mongoose.models.Lead;
    const Visit = mongoose.models.Visit;
    const ComplaintTicket = mongoose.models.ComplaintTicket;
    const MarketingEvent = mongoose.models.MarketingEvent;
    const CompanyInventory = mongoose.models.CompanyInventory;
    const Order = mongoose.models.Order;
    const Product = mongoose.models.Product;
    const PriceSimulation = mongoose.models.PriceSimulation;
    const Vendor = mongoose.models.Vendor;
    const SalespersonProfile = mongoose.models.SalespersonProfile;
    const Formulation = mongoose.models.Formulation;

    const dateFilter = { createdAt: { $gte: start, $lte: end } };

    const [
      pos,
      grns,
      vendorsCount,
      rawMaterials,
      companyStocks,
      movements,
      transfers,
      returns,
      invoices,
      fieldOrdersCount,
      expenses,
      promos,
      leadsCount,
      visitsCount,
      ticketsList,
      ticketsOpen,
      ticketsTotal,
      marketingEventsList,
      marketingEventsCount,
      ecomOrders,
      activeProductsCount,
      rndSimulations,
      rndSimulationsCount,
      staffCount,
      staffList,
      productsLookup,
      rndFormulations
    ] = await Promise.all([
      safeFind(PurchaseOrder, dateFilter, 'poNumber vendorName totalAmount grandTotal status items createdAt', { createdAt: -1 }, 50),
      safeFind(GoodsReceiptNote, dateFilter, 'grnNumber vendorName totalAmount poId createdAt', { createdAt: -1 }, 50),
      safeCount(Vendor, {}),
      safeFind(RawMaterialItem, {}, 'name category unit currentStock minStock createdAt'),
      safeFind(CompanyInventory, {}, 'stockId inventoryId itemName category quantity unit productId storageLocation status createdAt updatedAt', { updatedAt: -1 }, 300),
      safeFind(StockMovement, dateFilter, 'productId type quantity referenceId notes createdAt', { createdAt: -1 }, 200),
      safeFind(StockTransfer, dateFilter, 'transferNo recipientName recipientType totalQty totalCost status items createdAt', { createdAt: -1 }, 50),
      safeFind(Return, dateFilter, 'returnNo dealerId type items status receiveDestination receivedAt receivedBy notes createdAt', { createdAt: -1 }, 50),
      safeFind(Invoice, { createdAt: { $gte: start, $lte: end }, status: { $in: ['GENERATED', 'PAID', 'CLOSED', 'OPEN'] } }, 'invoiceNo totalAmount subtotal gstAmount status createdAt', { createdAt: -1 }, 100),
      safeCount(FieldSalesOrder, dateFilter),
      safeFind(Expense, { date: { $gte: start, $lte: end } }, 'title category amount date notes', { date: -1 }, 100),
      safeFind(OfferDistribution, dateFilter, 'title quantity unitCost createdAt', { createdAt: -1 }, 30),
      safeCount(Lead, dateFilter),
      safeCount(Visit, { ...dateFilter, isRevisit: { $ne: true } }),
      safeFind(ComplaintTicket, {}, 'ticketNo subject category priority status createdAt', { createdAt: -1 }, 20),
      safeCount(ComplaintTicket, { status: { $in: ['OPEN', 'IN_PROGRESS'] } }),
      safeCount(ComplaintTicket, dateFilter),
      safeFind(MarketingEvent, dateFilter, 'title eventType location status startDate createdAt', { startDate: -1 }, 20),
      safeCount(MarketingEvent, dateFilter),
      safeFind(Order, dateFilter, 'orderNumber customerName totalAmount total status paymentStatus createdAt', { createdAt: -1 }, 50),
      safeCount(Product, { isActive: { $ne: false } }),
      safeFind(PriceSimulation, {}, 'productName mrp targetMarginPct finalRate createdAt', { createdAt: -1 }, 20),
      safeCount(PriceSimulation, {}),
      safeCount(SalespersonProfile, {}),
      safeFind(SalespersonProfile, {}, 'name phone monthlyTarget beatCount isActive', { name: 1 }, 25),
      safeFind(Product, {}, '_id name sku price mrp unit isActive'),
      safeFind(Formulation, {}, 'code name productName category version status fssaiStatus shelfLifeDays expectedYieldPct updatedAt', { updatedAt: -1 }, 30)
    ]);

    const prodMap = new Map(productsLookup.map(p => [String(p._id), p]));

    const purchaseSpend = pos.reduce((s, po) => s + Number(po.totalAmount || po.grandTotal || 0), 0);
    const grnSpend = grns.reduce((s, g) => s + Number(g.totalAmount || 0), 0);
    const fundsCommitted = purchaseSpend || grnSpend;

    const isFinishedInv = (c) => {
      const cat = String(c.category || '').toLowerCase().trim();
      return cat === 'finished goods' || cat === 'end product' || cat === 'finished goods (prepared)';
    };
    const rawCompanyEntries = companyStocks.filter(c => !isFinishedInv(c));
    const finishedCompanyEntries = companyStocks.filter(c => isFinishedInv(c) || (c.productId && !String(c.category || '').toLowerCase().includes('hold') && !String(c.category || '').toLowerCase().includes('scrap')));

    const rawInWindowEntries = rawCompanyEntries.filter(c => {
      const dt = new Date(c.createdAt || c.updatedAt || 0);
      return dt >= start && dt <= end;
    });

    const isStockReturnNote = (notes = '') => String(notes).includes('[STOCK RECEIVE]');
    const isInvReturnNote = (notes = '') => String(notes).includes('[INVENTORY RECEIVE');

    const rawMovements = movements.filter(m => !isStockReturnNote(m.notes));
    const rawIn = rawMovements.filter(m => m.type === 'IN').reduce((s, m) => s + Number(m.quantity || 0), 0)
      + rawInWindowEntries.reduce((s, r) => s + Number(r.quantity || 0), 0);
    const rawOut = rawMovements.filter(m => m.type === 'OUT' || m.type === 'ADJUSTMENT').reduce((s, m) => s + Number(m.quantity || 0), 0);

    const stockGeneratedMovements = movements.filter(m => (m.type === 'IN' || m.type === 'TRANSFER_IN') && !isInvReturnNote(m.notes));
    const stockGeneratedUnits = stockGeneratedMovements.reduce((s, m) => s + Number(m.quantity || 0), 0);
    const totalFinishedUnits = finishedCompanyEntries.reduce((s, c) => s + Number(c.quantity || 0), 0);

    const stockTransferredUnits = transfers.reduce(
      (s, t) => s + Number(t.totalQty || (t.items || []).reduce((a, b) => a + Number(b.quantity || 0), 0) || 0),
      0
    );

    let pendingReturns = 0;
    let warehouseStockReturns = 0;
    let rawInventoryReturns = 0;
    let scrapReturns = 0;
    let totalReturnValue = 0;

    const recentReturns = returns.slice(0, 20).map((ret) => {
      if (ret.status === 'PENDING') pendingReturns += 1;
      let units = 0;
      let value = 0;
      (ret.items || []).forEach((it) => {
        const q = Number(it.quantity || 0);
        const prod = prodMap.get(String(it.productId));
        units += q;
        value += q * Number(prod?.price || 0);
      });
      totalReturnValue += value;

      if (ret.status === 'APPROVED') {
        if (ret.receiveDestination === 'RAW_INVENTORY') rawInventoryReturns += units;
        else if (ret.receiveDestination === 'DAMAGED_SCRAP') scrapReturns += units;
        else warehouseStockReturns += units;
      }

      return {
        id: ret._id,
        returnNo: ret.returnNo,
        type: ret.type,
        status: ret.status,
        receiveDestination: ret.receiveDestination || (ret.status === 'APPROVED' ? 'WAREHOUSE_STOCK' : 'PENDING_QC'),
        units,
        value,
        createdAt: ret.createdAt
      };
    });

    const b2bRevenue = invoices.reduce((s, inv) => s + Number(inv.totalAmount || 0), 0);
    const ecomRevenue = (ecomOrders || []).reduce((s, o) => s + Number(o.totalAmount || o.total || 0), 0);
    const monthlyRevenue = b2bRevenue + ecomRevenue;
    const transferCostOfGoods = transfers.reduce((s, t) => s + Number(t.totalCost || 0), 0);
    const grossCost = transferCostOfGoods > 0 ? transferCostOfGoods : purchaseSpend;
    const monthlyProfitLoss = monthlyRevenue - grossCost;
    const marginPercent = monthlyRevenue > 0 ? Number(((monthlyProfitLoss / monthlyRevenue) * 100).toFixed(1)) : 0;

    const salaryExpenseList = expenses.filter(e => String(e.category || '').toUpperCase().includes('SALARY'));
    const generalOpEx = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const salaryExpenses = salaryExpenseList.reduce((s, e) => s + Number(e.amount || 0), 0);
    const promoExpenses = promos.reduce((s, p) => s + (Number(p.quantity || 0) * Number(p.unitCost || 0)), 0);
    const operationalExpenses = generalOpEx + promoExpenses;
    const netProfitLoss = monthlyProfitLoss - operationalExpenses;

    const expenseCategoryMap = {};
    expenses.forEach((e) => {
      const cat = e.category || 'General OpEx';
      expenseCategoryMap[cat] = (expenseCategoryMap[cat] || 0) + Number(e.amount || 0);
    });
    if (promoExpenses > 0) {
      expenseCategoryMap['Promotional Offers'] = (expenseCategoryMap['Promotional Offers'] || 0) + promoExpenses;
    }

    const returnHoldCount = rawCompanyEntries.filter(c => String(c.category || '').toLowerCase().includes('hold')).reduce((s, c) => s + Number(c.quantity || 0), 0);
    const scrapHoldCount = rawCompanyEntries.filter(c => String(c.category || '').toLowerCase().includes('scrap')).reduce((s, c) => s + Number(c.quantity || 0), 0);

    const payload = {
      dateRange: { startDate: start, endDate: end },
      sixCoreMetrics: {
        purchaseLog: {
          count: pos.length,
          grnCount: grns.length,
          totalFunds: fundsCommitted,
          recent: pos.slice(0, 15).map(po => ({
            id: po._id,
            poNumber: po.poNumber || 'PO',
            vendorName: po.vendorName || 'Vendor',
            totalAmount: Number(po.totalAmount || po.grandTotal || 0),
            status: po.status || 'OPEN',
            itemsCount: Array.isArray(po.items) ? po.items.length : 0,
            createdAt: po.createdAt
          }))
        },
        inventoriesProcessed: {
          rawMaterialSkus: rawMaterials.length + rawCompanyEntries.length,
          rawInventoryItemsCount: rawInWindowEntries.length,
          inUnits: rawIn,
          outUnits: rawOut,
          returnHoldUnits: returnHoldCount,
          scrapUnits: scrapHoldCount,
          movementCount: rawMovements.length,
          recentRawActivity: rawInWindowEntries.slice(0, 15).map(r => ({
            id: r._id,
            stockId: r.inventoryId || r.stockId || 'INV',
            itemName: r.itemName,
            category: r.category,
            quantity: Number(r.quantity || 0),
            unit: r.unit || 'kg',
            location: r.storageLocation || 'Warehouse',
            createdAt: r.createdAt
          }))
        },
        stockGenerated: {
          unitsGenerated: stockGeneratedUnits,
          currentFinishedStock: totalFinishedUnits,
          recentGenerated: stockGeneratedMovements.slice(0, 15).map(m => {
            const p = prodMap.get(String(m.productId));
            return {
              id: m._id,
              productName: p?.name || 'Product Stock',
              sku: p?.sku || '-',
              quantity: Number(m.quantity || 0),
              type: m.type,
              notes: m.notes || 'Stock Receipt / Production',
              createdAt: m.createdAt
            };
          })
        },
        stockTransferredAndOrders: {
          transfersCount: transfers.length,
          transferredUnits: stockTransferredUnits,
          invoicesCount: invoices.length,
          fieldOrdersCount,
          returnsCount: returns.length,
          pendingReturns,
          warehouseStockReturns,
          rawInventoryReturns,
          scrapReturns,
          totalReturnValue,
          recentTransfers: transfers.slice(0, 15).map(t => ({
            id: t._id,
            transferNo: t.transferNo || 'TRF',
            recipientName: t.recipientName || t.recipientType || 'Dealer',
            totalQty: Number(t.totalQty || (t.items || []).reduce((a, b) => a + Number(b.quantity || 0), 0) || 0),
            totalCost: Number(t.totalCost || 0),
            status: t.status || 'DISPATCHED',
            createdAt: t.createdAt
          })),
          recentReturns
        },
        monthlyPL: {
          revenue: monthlyRevenue,
          b2bRevenue,
          ecomRevenue,
          cogsOrPurchases: grossCost,
          grossProfit: monthlyProfitLoss,
          marginPercent
        },
        netPL: {
          grossProfit: monthlyProfitLoss,
          operationalExpenses,
          salaryExpenses,
          promoExpenses,
          otherOpEx: Math.max(0, operationalExpenses - salaryExpenses - promoExpenses),
          expenseByCategory: Object.entries(expenseCategoryMap).map(([category, amount]) => ({ category, amount })),
          recentExpenses: expenses.slice(0, 12),
          netProfit: netProfitLoss,
          outcome: netProfitLoss >= 0 ? 'PROFIT' : 'LOSS'
        }
      },
      sectors: [
        { key: 'rnd', sector: 'R&D', metricLabel: 'Active Products & Formulations', value: `${rndFormulations.filter(f => f.status === 'APPROVED').length}/${rndFormulations.length} BOMs • ${activeProductsCount} SKUs` },
        { key: 'procurement', sector: 'Vendor Procurement', metricLabel: 'Purchase Orders, GRNs & Vendors', value: `${pos.length} POs • ${vendorsCount} Vendors (₹${fundsCommitted.toLocaleString('en-IN')})` },
        { key: 'operations', sector: 'Operations Process', metricLabel: 'Raw Inventories & QC Hold', value: `${rawMovements.length + rawInWindowEntries.length} Logs (${rawIn} IN / ${rawOut} OUT)` },
        { key: 'manufactured', sector: 'Manufactured', metricLabel: 'Stock Added & Warehouse Balance', value: `+${stockGeneratedUnits} units (${totalFinishedUnits.toLocaleString('en-IN')} on hand)` },
        { key: 'marketing', sector: 'Marketing', metricLabel: 'Campaigns & Promo Value', value: `${marketingEventsCount} Events (₹${promoExpenses.toLocaleString('en-IN')})` },
        { key: 'sales', sector: 'Sales', metricLabel: 'Invoices, Field Orders, Visits & Leads', value: `${invoices.length} Inv • ${fieldOrdersCount} Orders • ${visitsCount} Visits` },
        { key: 'hr', sector: 'HR', metricLabel: 'Payroll & Field Force', value: `₹${salaryExpenses.toLocaleString('en-IN')} (${staffCount} Staff)` },
        { key: 'services', sector: 'Services', metricLabel: 'Tickets & Returns Separation', value: `${ticketsOpen} Open / ${ticketsTotal} Tickets • ${returns.length} Returns` },
        { key: 'ecommerce', sector: 'ECommerce', metricLabel: 'Online Store Orders', value: `${(ecomOrders || []).length} Orders (₹${ecomRevenue.toLocaleString('en-IN')})` }
      ],
      sectorDetails: {
        rnd: {
          title: 'R&D — Recipe Formulations (BOM) & Active SKUs',
          route: '/admin/rnd',
          rows: [
            ...rndFormulations.slice(0, 12).map(f => ({
              label: `${f.code} — ${f.name}`,
              sub: `${f.productName || f.category || 'General'} • v${f.version || '1.0'} • Yield ${f.expectedYieldPct || 95}%`,
              metric: `${f.shelfLifeDays || 180}d shelf`,
              status: f.status || 'LAB_TESTING'
            })),
            ...rndSimulations.slice(0, 6).map(s => ({
              label: s.productName || 'Price Simulation',
              sub: `MRP ₹${s.mrp || 0} • Margin ${s.targetMarginPct || 0}%`,
              metric: `₹${Number(s.finalRate || 0).toLocaleString('en-IN')}`,
              status: 'SIMULATION'
            })),
            ...productsLookup.filter(p => p.isActive !== false).slice(0, 6).map(p => ({
              label: p.name,
              sub: `SKU: ${p.sku || '-'} • MRP ₹${p.mrp || p.price || 0}`,
              metric: `₹${Number(p.price || 0).toLocaleString('en-IN')}`,
              status: 'ACTIVE SKU'
            }))
          ].slice(0, 15)
        },
        procurement: {
          title: 'Vendor Procurement — Purchase Orders & GRNs',
          route: '/admin/procurement',
          rows: pos.slice(0, 15).map(po => ({
            label: `${po.poNumber || 'PO'} — ${po.vendorName || 'Vendor'}`,
            sub: `${Array.isArray(po.items) ? po.items.length : 0} items • ${new Date(po.createdAt).toLocaleDateString('en-IN')}`,
            metric: `₹${Number(po.totalAmount || po.grandTotal || 0).toLocaleString('en-IN')}`,
            status: po.status || 'OPEN'
          }))
        },
        operations: {
          title: 'Operations Process — Raw Inventories & QC Hold',
          route: '/admin/inventories',
          rows: rawInWindowEntries.slice(0, 15).map(r => ({
            label: r.itemName,
            sub: `${r.category || 'Raw Material'} • ${r.storageLocation || 'Warehouse'}`,
            metric: `${Number(r.quantity || 0)} ${r.unit || 'kg'}`,
            status: r.status || 'AVAILABLE'
          }))
        },
        manufactured: {
          title: 'Manufactured — Finished Stock & Production Receipts',
          route: '/admin/inventory',
          rows: finishedCompanyEntries.slice(0, 15).map(f => ({
            label: f.itemName || 'Finished Stock',
            sub: `${f.category || 'Finished Goods'} • ${f.storageLocation || 'Central Depot'}`,
            metric: `${Number(f.quantity || 0).toLocaleString('en-IN')} ${f.unit || 'Units'}`,
            status: f.status || 'IN STOCK'
          }))
        },
        marketing: {
          title: 'Marketing — Campaigns & Promotional Spend',
          route: '/admin/marketing-calendar',
          rows: [
            ...marketingEventsList.map(ev => ({
              label: ev.title,
              sub: `${ev.eventType} • ${ev.location || '-'} • ${new Date(ev.startDate).toLocaleDateString('en-IN')}`,
              metric: ev.status || 'UPCOMING',
              status: ev.eventType
            })),
            ...promos.slice(0, 8).map(pr => ({
              label: pr.title || 'Promotional Offer',
              sub: `${pr.quantity || 0} units @ ₹${pr.unitCost || 0}`,
              metric: `₹${(Number(pr.quantity || 0) * Number(pr.unitCost || 0)).toLocaleString('en-IN')}`,
              status: 'PROMO COST'
            }))
          ].slice(0, 15)
        },
        sales: {
          title: 'Sales — Invoices, Field Orders & Visits',
          route: '/admin/invoice-ledger',
          rows: invoices.slice(0, 15).map(inv => ({
            label: inv.invoiceNo || 'Invoice',
            sub: `Subtotal ₹${Number(inv.subtotal || 0).toLocaleString('en-IN')} • ${new Date(inv.createdAt).toLocaleDateString('en-IN')}`,
            metric: `₹${Number(inv.totalAmount || 0).toLocaleString('en-IN')}`,
            status: inv.status || 'GENERATED'
          }))
        },
        hr: {
          title: 'HR — Payroll Expenses & Field Roster',
          route: '/admin/expenses',
          rows: [
            ...salaryExpenseList.slice(0, 10).map(e => ({
              label: e.title || 'Salary Expense',
              sub: `${e.category} • ${new Date(e.date).toLocaleDateString('en-IN')}`,
              metric: `₹${Number(e.amount || 0).toLocaleString('en-IN')}`,
              status: 'PAYROLL'
            })),
            ...staffList.slice(0, 10).map(st => ({
              label: st.name || 'Sales Executive',
              sub: `Phone: ${st.phone || '-'} • Target ₹${Number(st.monthlyTarget || 0).toLocaleString('en-IN')}`,
              metric: `${st.beatCount || 0} Beats`,
              status: st.isActive === false ? 'INACTIVE' : 'ACTIVE'
            }))
          ].slice(0, 15)
        },
        services: {
          title: 'Services — Support Tickets & Separated Returns',
          route: '/admin/services',
          rows: [
            ...ticketsList.slice(0, 8).map(t => ({
              label: `${t.ticketNo || 'TKT'} — ${t.subject}`,
              sub: `${t.category} • Priority: ${t.priority}`,
              metric: t.status,
              status: 'TICKET'
            })),
            ...recentReturns.slice(0, 8).map(r => ({
              label: `${r.returnNo} (${r.receiveDestination})`,
              sub: `${r.units} units • ${new Date(r.createdAt).toLocaleDateString('en-IN')}`,
              metric: `₹${Number(r.value || 0).toLocaleString('en-IN')}`,
              status: r.status
            }))
          ].slice(0, 15)
        },
        ecommerce: {
          title: 'ECommerce — Online Website Orders',
          route: '/admin/ecom/orders',
          rows: (ecomOrders || []).slice(0, 15).map(o => ({
            label: o.orderNumber || o.customerName || 'Online Order',
            sub: `${o.customerName || 'Customer'} • ${new Date(o.createdAt).toLocaleDateString('en-IN')}`,
            metric: `₹${Number(o.totalAmount || o.total || 0).toLocaleString('en-IN')}`,
            status: o.status || o.paymentStatus || 'PAID'
          }))
        }
      }
    };

    setCachedReport(cacheKey, payload);
    res.json({ success: true, data: payload });
  } catch (error) {
    next(error);
  }
};

// GET /analytics/detailed-report (Lean bundle for Sales, Financial, Inventory Aging & CRM Funnel tabs)
exports.getDetailedReport = async (req, res, next) => {
  try {
    const cacheKey = 'detailed:bundle';
    if (req.query.refresh !== 'true') {
      const cached = getCachedReport(cacheKey);
      if (cached) return res.json({ success: true, cached: true, data: cached });
    }

    const safeFind = (model, filter = {}, projection = null, sort = null, lim = 0) => {
      if (!model) return Promise.resolve([]);
      let q = model.find(filter);
      if (projection) q = q.select(projection);
      if (sort) q = q.sort(sort);
      if (lim > 0) q = q.limit(lim);
      return q.lean().catch(() => []);
    };

    const Invoice = mongoose.models.Invoice;
    const InvoiceItem = mongoose.models.InvoiceItem;
    const Dealer = mongoose.models.Dealer;
    const Store = mongoose.models.Store;
    const User = mongoose.models.User;
    const Product = mongoose.models.Product;
    const Category = mongoose.models.Category;
    const CompanyInventory = mongoose.models.CompanyInventory;
    const Lead = mongoose.models.Lead;
    const Visit = mongoose.models.Visit;
    const Sample = mongoose.models.Sample;

    const [
      rawInvoices,
      rawInvoiceItems,
      dealers,
      stores,
      users,
      products,
      categories,
      companyStocks,
      leads,
      visits,
      samples
    ] = await Promise.all([
      safeFind(Invoice, { status: { $nin: ['INVALID', 'DELETED'] } }, 'invoiceNo dealerId storeId subtotal totalGst totalAmount status isCredit dueDate paidAt channel createdAt updatedAt', { createdAt: -1 }, 500),
      safeFind(InvoiceItem, {}, 'invoiceId productId quantity lineTotal gstAmount marginPct', null, 3000),
      safeFind(Dealer, {}, '_id userId companyName dealerType phone zone zones'),
      safeFind(Store, {}, '_id name'),
      safeFind(User, {}, '_id email name'),
      safeFind(Product, {}, '_id name sku categoryId mrp price unit'),
      safeFind(Category, {}, '_id name'),
      safeFind(CompanyInventory, {}, '_id stockId itemName category quantity unit productId storageLocation status updatedAt createdAt batches', { updatedAt: -1 }, 300),
      safeFind(Lead, {}, '_id name companyName email phone status createdAt', { createdAt: -1 }, 200),
      safeFind(Visit, {}, '_id leadId dealerId visitorName purpose outcome date createdAt', { createdAt: -1 }, 200),
      safeFind(Sample, {}, '_id leadId dealerId products status notes createdAt', { createdAt: -1 }, 200)
    ]);

    const userMap = new Map(users.map(u => [String(u._id), u]));
    const catMap = new Map(categories.map(c => [String(c._id), c]));
    const prodMap = new Map(products.map(p => [String(p._id), {
      ...p,
      id: String(p._id),
      category: catMap.get(String(p.categoryId)) || { name: 'General' }
    }]));
    const dealerMap = new Map(dealers.map(d => [String(d._id), {
      ...d,
      id: String(d._id),
      user: userMap.get(String(d.userId)) || null
    }]));
    const storeMap = new Map(stores.map(s => [String(s._id), s]));

    const itemsByInv = new Map();
    rawInvoiceItems.forEach((it) => {
      const key = String(it.invoiceId);
      if (!itemsByInv.has(key)) itemsByInv.set(key, []);
      itemsByInv.get(key).push({
        ...it,
        productId: String(it.productId),
        product: prodMap.get(String(it.productId)) || null
      });
    });

    const invoices = rawInvoices.map((inv) => ({
      ...inv,
      id: String(inv._id),
      dealerId: inv.dealerId ? String(inv.dealerId) : null,
      dealer: inv.dealerId ? dealerMap.get(String(inv.dealerId)) || null : null,
      store: inv.storeId ? storeMap.get(String(inv.storeId)) || null : null,
      items: itemsByInv.get(String(inv._id)) || []
    }));

    const inventory = companyStocks.map((c) => ({
      ...c,
      id: String(c._id),
      product: c.productId ? prodMap.get(String(c.productId)) || null : null
    }));

    const normalizedLeads = leads.map(l => ({ ...l, id: String(l._id) }));
    const normalizedVisits = visits.map(v => ({
      ...v,
      id: String(v._id),
      leadId: v.leadId ? String(v.leadId) : null,
      dealer: v.dealerId ? dealerMap.get(String(v.dealerId)) || null : null
    }));
    const normalizedSamples = samples.map(s => ({
      ...s,
      id: String(s._id),
      leadId: s.leadId ? String(s.leadId) : null
    }));

    const payload = {
      invoices,
      inventory,
      leads: normalizedLeads,
      visits: normalizedVisits,
      samples: normalizedSamples
    };

    setCachedReport(cacheKey, payload);
    res.json({ success: true, data: payload });
  } catch (error) {
    next(error);
  }
};

exports.getWorkflowReports = async (req, res, next) => {
  try {
    const { startDate, endDate, employeeId, customer, status } = req.query;
    const role = String(req.user.role || '').toUpperCase();

    const dateQuery = {};
    if (startDate || endDate) {
      dateQuery.createdAt = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        dateQuery.createdAt.$gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        dateQuery.createdAt.$lte = e;
      }
    }

    const Invoice = mongoose.models.Invoice;
    const InvoiceItem = mongoose.models.InvoiceItem;
    const DispatchOrder = mongoose.models.DispatchOrder;
    const DispatchDateChange = mongoose.models.DispatchDateChange;
    const DeliveryProof = mongoose.models.DeliveryProof;
    const StockMovement = mongoose.models.StockMovement;
    const EmployeeStockCustody = mongoose.models.EmployeeStockCustody;
    const PurchaseOrder = mongoose.models.PurchaseOrder;
    const GoodsReceiptNote = mongoose.models.GoodsReceiptNote;
    const ReturnModel = mongoose.models.Return;

    const dspFilter = { ...dateQuery };
    if (role === 'DELIVERY_PERSON') dspFilter.assignedEmployeeId = req.user.id;
    else if (role === 'SALESPERSON') dspFilter.salespersonId = req.user.id;
    else if (employeeId) dspFilter.assignedEmployeeId = employeeId;
    if (status && status !== 'ALL') dspFilter.status = status;
    if (customer && String(customer).trim()) {
      const rx = new RegExp(String(customer).trim(), 'i');
      dspFilter.$or = [{ customerName: rx }, { shopName: rx }];
    }

    const [
      dispatches,
      custodyRows,
      movements,
      invoicesRaw,
      invoiceItemsRaw,
      grnsRaw,
      posRaw,
      returnsRaw,
      proofsRaw,
      dateChangesRaw
    ] = await Promise.all([
      DispatchOrder
        ? DispatchOrder.find(dspFilter)
            .populate('assignedEmployeeId', 'name employeeId username')
            .populate('salespersonId', 'name email')
            .sort({ createdAt: -1 })
            .limit(300)
            .lean()
            .catch(() => [])
        : Promise.resolve([]),
      EmployeeStockCustody
        ? EmployeeStockCustody.find(role === 'DELIVERY_PERSON' ? { employeeId: req.user.id } : (employeeId ? { employeeId } : {}))
            .populate('employeeId', 'name employeeId username')
            .populate('dispatchId', 'dispatchNo invoiceNo customerName')
            .populate('productId', 'name sku unit')
            .sort({ updatedAt: -1 })
            .limit(300)
            .lean()
            .catch(() => [])
        : Promise.resolve([]),
      role === 'ADMIN' && StockMovement
        ? StockMovement.find(dateQuery)
            .populate('productId', 'name sku unit')
            .sort({ createdAt: -1 })
            .limit(300)
            .lean()
            .catch(() => [])
        : Promise.resolve([]),
      Invoice
        ? Invoice.find(role === 'SALESPERSON' ? { ...dateQuery, salespersonId: req.user.id } : dateQuery)
            .populate('salespersonId', 'name email')
            .sort({ createdAt: -1 })
            .limit(250)
            .lean()
            .catch(() => [])
        : Promise.resolve([]),
      InvoiceItem
        ? InvoiceItem.find({}).populate('productId', 'name sku').limit(1500).lean().catch(() => [])
        : Promise.resolve([]),
      role === 'ADMIN' && GoodsReceiptNote
        ? GoodsReceiptNote.find(dateQuery).sort({ createdAt: -1 }).limit(200).lean().catch(() => [])
        : Promise.resolve([]),
      role === 'ADMIN' && PurchaseOrder
        ? PurchaseOrder.find(dateQuery).sort({ createdAt: -1 }).limit(200).lean().catch(() => [])
        : Promise.resolve([]),
      ReturnModel
        ? ReturnModel.find(role === 'DELIVERY_PERSON' ? { ...dateQuery, employeeUserId: req.user.id } : dateQuery)
            .populate('dealerId', 'companyName phone')
            .populate('employeeUserId', 'name employeeId')
            .populate('dispatchId', 'dispatchNo invoiceNo')
            .populate('items.productId', 'name sku')
            .sort({ createdAt: -1 })
            .limit(250)
            .lean()
            .catch(() => [])
        : Promise.resolve([]),
      DeliveryProof ? DeliveryProof.find({}).lean().catch(() => []) : Promise.resolve([]),
      DispatchDateChange ? DispatchDateChange.find({}).sort({ changedAt: -1 }).lean().catch(() => []) : Promise.resolve([])
    ]);

    const itemsByInv = new Map();
    for (const it of invoiceItemsRaw) {
      const k = String(it.invoiceId);
      if (!itemsByInv.has(k)) itemsByInv.set(k, []);
      itemsByInv.get(k).push(it);
    }
    const dspByInv = new Map(dispatches.filter(d => d.invoiceId).map(d => [String(d.invoiceId), d]));
    const proofByDsp = new Map(proofsRaw.map(p => [String(p.dispatchId), p]));
    const changesByDsp = new Map();
    for (const dc of dateChangesRaw) {
      const k = String(dc.dispatchId);
      if (!changesByDsp.has(k)) changesByDsp.set(k, []);
      changesByDsp.get(k).push(dc);
    }

    const salesLog = invoicesRaw.map(inv => {
      const lines = itemsByInv.get(String(inv._id)) || inv.rawItems || [];
      const linkedDsp = dspByInv.get(String(inv._id));
      return {
        invoiceId: String(inv._id),
        invoiceNo: inv.invoiceNo,
        date: inv.invoiceDate || inv.createdAt,
        customer: inv.customerName || 'Customer',
        salesperson: inv.salespersonId?.name || '-',
        products: lines.map(l => `${l.productId?.name || l.productName || 'Item'} x ${l.quantity}`).join(', '),
        totalQuantity: lines.reduce((s, l) => s + Number(l.quantity || 0), 0),
        invoiceAmount: Number(inv.totalAmount || 0),
        paymentMethod: inv.isCredit ? 'CREDIT' : (inv.resultStatus || 'STANDARD'),
        invoiceStatus: inv.status,
        fulfillmentStatus: linkedDsp?.status || inv.fulfillmentStatus || 'UNASSIGNED'
      };
    });

    const stockMovementLog = movements.map(m => ({
      transactionId: String(m._id),
      date: m.createdAt,
      product: m.productId?.name || 'Product',
      sku: m.productId?.sku || '',
      type: m.type,
      inwardQty: ['IN', 'TRANSFER_IN'].includes(m.type) ? Number(m.quantity || 0) : 0,
      outwardQty: ['OUT', 'TRANSFER_OUT'].includes(m.type) ? Number(m.quantity || 0) : 0,
      referenceId: m.referenceId || '',
      notes: m.notes || ''
    }));

    const deliveryLog = dispatches.map(d => ({
      dispatchId: String(d._id),
      dispatchNo: d.dispatchNo,
      invoiceNo: d.invoiceNo,
      customer: d.shopName || d.customerName,
      deliveryPerson: d.assignedEmployeeId ? `${d.assignedEmployeeId.name} (${d.assignedEmployeeId.employeeId || d.assignedEmployeeId.username})` : 'Unassigned',
      assignedDate: d.assignedAt || null,
      scheduledDate: d.scheduledDeliveryDate || null,
      actualDeliveryDate: d.deliveredAt || null,
      status: d.status,
      reconciliationStatus: d.reconciliationStatus || 'PENDING',
      proofPhoto: proofByDsp.get(String(d._id))?.photoUrl || '',
      dateChangesCount: (changesByDsp.get(String(d._id)) || []).length,
      dateChangeHistory: changesByDsp.get(String(d._id)) || []
    }));

    const purchaseLog = [
      ...grnsRaw.map(g => ({
        purchaseRef: g.grnNumber || String(g._id),
        supplier: g.vendorName || 'Vendor',
        product: (g.items || []).map(i => i.itemName || i.name).join(', ') || 'Materials',
        batch: g.batchNumber || '-',
        receivedQty: (g.items || []).reduce((s, i) => s + Number(i.receivedQty || i.quantity || 0), 0),
        receivedBy: g.receivedBy || 'Warehouse',
        receivedDate: g.createdAt
      })),
      ...posRaw.map(po => ({
        purchaseRef: po.poNumber || String(po._id),
        supplier: po.vendorName || 'Vendor',
        product: (po.items || []).map(i => i.itemName || i.name).join(', ') || 'PO Items',
        batch: po.status || 'PO',
        receivedQty: (po.items || []).reduce((s, i) => s + Number(i.quantity || 0), 0),
        receivedBy: po.createdBy || 'Admin',
        receivedDate: po.createdAt
      }))
    ];

    const returnLog = returnsRaw.map(r => ({
      id: String(r._id),
      returnId: r.returnNo || String(r._id),
      type: r.type || 'DEALER_TO_WAREHOUSE',
      dealerName: r.dealerId?.companyName || '',
      dispatchNo: r.dispatchId?.dispatchNo || '-',
      invoiceNo: r.dispatchId?.invoiceNo || '-',
      product: (r.items || []).map(i => `${i.productId?.name || i.productName || 'Item'}`).join(', '),
      batch: (r.items || []).map(i => i.batchId || '-').join(', '),
      returnQty: (r.items || []).reduce((s, i) => s + Number(i.quantity || 0), 0),
      condition: (r.items || []).map(i => i.condition || r.receiveDestination || 'SALEABLE').join(', '),
      receiveDestination: r.receiveDestination || (r.status === 'APPROVED' ? 'WAREHOUSE_STOCK' : 'PENDING'),
      reason: (r.items || []).map(i => i.reason || r.notes || '').join('; '),
      employee: r.employeeUserId?.name || r.dealerId?.companyName || r.receivedBy || 'Dealer',
      status: r.status || 'PENDING',
      verificationStatus: r.verificationStatus || r.status,
      receivedBy: r.receivedBy || '-',
      receivedAt: r.receivedAt || null,
      createdAt: r.createdAt
    }));

    const employeeReconciliation = custodyRows.map(c => ({
      id: String(c._id),
      employeeName: c.employeeId?.name || 'Employee',
      employeeIdCode: c.employeeId?.employeeId || '',
      dispatchNo: c.dispatchId?.dispatchNo || '-',
      invoiceNo: c.dispatchId?.invoiceNo || '-',
      customerName: c.dispatchId?.customerName || '',
      productName: c.productId?.name || 'Product',
      batchId: c.batchId,
      stockId: c.stockId,
      takenQty: c.takenQty,
      deliveredQty: c.deliveredQty,
      returnedQty: c.returnedQty,
      adjustedQty: c.adjustedQty,
      remainingQty: c.remainingQty,
      status: c.status
    }));

    res.json({
      success: true,
      data: {
        salesLog,
        stockMovementLog,
        deliveryLog,
        purchaseLog,
        returnLog,
        employeeReconciliation
      }
    });
  } catch (error) {
    next(error);
  }
};
