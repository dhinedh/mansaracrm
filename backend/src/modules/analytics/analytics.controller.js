// src/modules/analytics/analytics.controller.js
const prisma = require('../../config/database');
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
    const channelSales = { B2B: 0, RETAIL: 0, WEBSITE: 0, E_COMMERCE: 0 };

    invoices.forEach(inv => {
      const dealerZones = (inv.dealer.zones && inv.dealer.zones.length > 0)
        ? inv.dealer.zones
        : (inv.dealer.zone ? [inv.dealer.zone] : ['Unknown']);
      const area = inv.dealer.area || 'Unknown';
      const amt = parseFloat(inv.totalAmount);
      // Determine effective channel:
      // B2B = warehouse-to-dealer transfer invoice
      // RETAIL = dealer-to-store billing (no B2B channel but has storeId or channel=null)
      let chan = inv.channel || 'B2B';
      if (chan === 'B2B' && inv.storeId) chan = 'RETAIL'; // dealer billing to a store is retail

      dealerZones.forEach(zone => {
        zoneSales[zone] = (zoneSales[zone] || 0) + amt;
        if (!zonePlayers[zone]) zonePlayers[zone] = {};
        const co = inv.dealer.companyName || 'Unknown';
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

// GET /analytics/executive-summary (MD / Directors Fast Unified Hub across Sectors & 6 Core Logs)
exports.getExecutiveSummary = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    const start = startDate ? new Date(startDate) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    start.setHours(0, 0, 0, 0);
    const end = endDate ? new Date(endDate) : new Date();
    end.setHours(23, 59, 59, 999);

    const PurchaseOrder = mongoose.models.PurchaseOrder;
    const GoodsReceiptNote = mongoose.models.GoodsReceiptNote;
    const RawMaterialItem = mongoose.models.RawMaterialItem;
    const StockMovement = mongoose.models.StockMovement;
    const Transfer = mongoose.models.Transfer;
    const Return = mongoose.models.Return;
    const Expense = mongoose.models.Expense;
    const OfferDistribution = mongoose.models.OfferDistribution;
    const Invoice = mongoose.models.Invoice;
    const Lead = mongoose.models.Lead;
    const Visit = mongoose.models.Visit;
    const ComplaintTicket = mongoose.models.ComplaintTicket;
    const MarketingEvent = mongoose.models.MarketingEvent;
    const CompanyInventory = mongoose.models.CompanyInventory;
    const Order = mongoose.models.Order;

    const dateFilter = { createdAt: { $gte: start, $lte: end } };

    const [
      pos,
      grns,
      rawMaterials,
      companyStocks,
      movements,
      transfers,
      returns,
      invoices,
      expenses,
      promos,
      leadsCount,
      visitsCount,
      ticketsOpen,
      ticketsTotal,
      marketingEventsCount,
      ecomOrders
    ] = await Promise.all([
      PurchaseOrder ? PurchaseOrder.find(dateFilter).sort({ createdAt: -1 }).limit(50).lean() : Promise.resolve([]),
      GoodsReceiptNote ? GoodsReceiptNote.find(dateFilter).sort({ createdAt: -1 }).limit(50).lean() : Promise.resolve([]),
      RawMaterialItem ? RawMaterialItem.find({}).lean() : Promise.resolve([]),
      CompanyInventory ? CompanyInventory.find({}).lean() : Promise.resolve([]),
      StockMovement ? StockMovement.find(dateFilter).sort({ createdAt: -1 }).limit(200).lean() : Promise.resolve([]),
      Transfer ? Transfer.find(dateFilter).sort({ createdAt: -1 }).limit(100).lean() : Promise.resolve([]),
      Return ? Return.find(dateFilter).sort({ createdAt: -1 }).limit(50).lean() : Promise.resolve([]),
      Invoice ? Invoice.find({ createdAt: { $gte: start, $lte: end }, status: { $in: ['GENERATED', 'PAID', 'CLOSED', 'OPEN'] } }).lean() : Promise.resolve([]),
      Expense ? Expense.find({ date: { $gte: start, $lte: end } }).lean() : Promise.resolve([]),
      OfferDistribution ? OfferDistribution.find(dateFilter).lean() : Promise.resolve([]),
      Lead ? Lead.countDocuments(dateFilter) : Promise.resolve(0),
      Visit ? Visit.countDocuments(dateFilter) : Promise.resolve(0),
      ComplaintTicket ? ComplaintTicket.countDocuments({ status: { $in: ['OPEN', 'IN_PROGRESS'] } }) : Promise.resolve(0),
      ComplaintTicket ? ComplaintTicket.countDocuments(dateFilter) : Promise.resolve(0),
      MarketingEvent ? MarketingEvent.countDocuments(dateFilter) : Promise.resolve(0),
      Order ? Order.find(dateFilter).lean().catch(() => []) : Promise.resolve([])
    ]);

    const purchaseSpend = pos.reduce((s, po) => s + Number(po.totalAmount || po.grandTotal || 0), 0);
    const grnSpend = grns.reduce((s, g) => s + Number(g.totalAmount || 0), 0);
    const fundsCommitted = purchaseSpend || grnSpend;

    const rawIn = movements.filter(m => m.type === 'IN').reduce((s, m) => s + Number(m.quantity || 0), 0);
    const rawOut = movements.filter(m => m.type === 'OUT').reduce((s, m) => s + Number(m.quantity || 0), 0);
    const stockGeneratedUnits = transfers.length > 0 || movements.length > 0
      ? movements.filter(m => m.type === 'IN' && !(m.notes || '').includes('[INVENTORY RECEIVE')).reduce((s, m) => s + Number(m.quantity || 0), 0)
      : 0;
    const stockTransferredUnits = transfers.reduce((s, t) => s + Number(t.totalQty || (t.items || []).reduce((a, b) => a + Number(b.quantity || 0), 0) || 0), 0);
    const totalFinishedUnits = companyStocks.filter(c => c.category === 'Finished Goods' || c.productId).reduce((s, c) => s + Number(c.quantity || 0), 0);

    const monthlyRevenue = invoices.reduce((s, inv) => s + Number(inv.totalAmount || 0), 0);
    const ecomRevenue = (ecomOrders || []).reduce((s, o) => s + Number(o.totalAmount || o.total || 0), 0);
    const transferCostOfGoods = transfers.reduce((s, t) => s + Number(t.totalCost || 0), 0);
    const grossCost = transferCostOfGoods > 0 ? transferCostOfGoods : purchaseSpend;
    const monthlyProfitLoss = monthlyRevenue - grossCost;

    const generalOpEx = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const salaryExpenses = expenses.filter(e => String(e.category || '').toUpperCase().includes('SALARY')).reduce((s, e) => s + Number(e.amount || 0), 0);
    const promoExpenses = promos.reduce((s, p) => s + (Number(p.quantity || 0) * Number(p.unitCost || 0)), 0);
    const operationalExpenses = generalOpEx + promoExpenses;
    const netProfitLoss = monthlyProfitLoss - operationalExpenses;

    res.json({
      success: true,
      data: {
        dateRange: { startDate: start, endDate: end },
        sixCoreMetrics: {
          purchaseLog: { count: pos.length, grnCount: grns.length, totalFunds: fundsCommitted, recent: pos.slice(0, 10) },
          inventoriesProcessed: { rawMaterialSkus: rawMaterials.length, inUnits: rawIn, outUnits: rawOut, movementCount: movements.length },
          stockGenerated: { unitsGenerated: stockGeneratedUnits, currentFinishedStock: totalFinishedUnits },
          stockTransferredAndOrders: {
            transfersCount: transfers.length,
            transferredUnits: stockTransferredUnits,
            invoicesCount: invoices.length,
            returnsCount: returns.length
          },
          monthlyPL: { revenue: monthlyRevenue, cogsOrPurchases: grossCost, grossProfit: monthlyProfitLoss },
          netPL: { grossProfit: monthlyProfitLoss, operationalExpenses, netProfit: netProfitLoss, outcome: netProfitLoss >= 0 ? 'PROFIT' : 'LOSS' }
        },
        sectors: [
          { sector: 'R&D', metricLabel: 'Active Products & Formulations', value: `${companyStocks.filter(c => c.productId).length} SKUs` },
          { sector: 'Vendor Procurement', metricLabel: 'Purchase Orders & Spend', value: `${pos.length} POs (₹${fundsCommitted.toLocaleString('en-IN')})` },
          { sector: 'Operations Process', metricLabel: 'Raw Material Movements', value: `${movements.length} Logs (${rawIn} IN / ${rawOut} OUT)` },
          { sector: 'Manufactured', metricLabel: 'Stock Added & Warehouse Balance', value: `+${stockGeneratedUnits} units (${totalFinishedUnits} on hand)` },
          { sector: 'Marketing', metricLabel: 'Campaigns & Promo Value', value: `${marketingEventsCount} Events (₹${promoExpenses.toLocaleString('en-IN')})` },
          { sector: 'Sales', metricLabel: 'B2B / Field Invoices & Visits', value: `${invoices.length} Invoices • ${visitsCount} Visits • ${leadsCount} Leads` },
          { sector: 'HR', metricLabel: 'Payroll & Salary Outflow', value: `₹${salaryExpenses.toLocaleString('en-IN')}` },
          { sector: 'Services', metricLabel: 'Support Tickets & Returns', value: `${ticketsOpen} Open / ${ticketsTotal} Total • ${returns.length} Returns` },
          { sector: 'ECommerce', metricLabel: 'Online Store Orders', value: `${(ecomOrders || []).length} Orders (₹${ecomRevenue.toLocaleString('en-IN')})` }
        ]
      }
    });
  } catch (error) {
    next(error);
  }
};
