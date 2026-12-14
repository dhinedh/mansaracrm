// src/pages/admin/ForecastingPage.jsx
import React, { useEffect, useState, useMemo } from 'react';
import axios from 'axios';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Package,
  ShoppingCart,
  Download,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  IndianRupee,
  Boxes,
  ArrowRight,
  Factory,
  Layers
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  LineChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';

const formatCurrency = (val) => `₹${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function ForecastingPage() {
  const [activeTab, setActiveTab] = useState('sales'); // 'sales' | 'purchase'
  const [period, setPeriod] = useState('6m'); // '6m' | '12m'
  const [maWindow, setMaWindow] = useState(3); // 2 | 3 | 6
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Sales Forecasting state
  const [salesData, setSalesData] = useState(null);
  const [salesSearch, setSalesSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');

  // Purchase Forecasting state
  const [purchaseData, setPurchaseData] = useState(null);
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [selectedItemKey, setSelectedItemKey] = useState('');

  useEffect(() => {
    fetchForecasting();
  }, [period, maWindow]);

  const fetchForecasting = async () => {
    setLoading(true);
    setError('');
    try {
      const [salesRes, purchaseRes] = await Promise.all([
        axios.get('/analytics/forecasting/sales', { params: { period, window: maWindow, forecastMonths: 3 } }),
        axios.get('/analytics/forecasting/purchase', { params: { period, window: maWindow, forecastMonths: 3 } })
      ]);

      const sPayload = salesRes.data?.data || null;
      const pPayload = purchaseRes.data?.data || null;

      setSalesData(sPayload);
      setPurchaseData(pPayload);

      if (sPayload?.products?.length > 0) {
        setSelectedProductId(prev => (
          sPayload.products.some(p => p.productId === prev) ? prev : sPayload.products[0].productId
        ));
      }
      if (pPayload?.items?.length > 0) {
        setSelectedItemKey(prev => (
          pPayload.items.some(i => i.itemKey === prev) ? prev : pPayload.items[0].itemKey
        ));
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed loading forecasting metrics');
    } finally {
      setLoading(false);
    }
  };

  const filteredSalesProducts = useMemo(() => {
    const list = salesData?.products || [];
    const q = salesSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(p =>
      (p.name || '').toLowerCase().includes(q) ||
      (p.sku || '').toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q)
    );
  }, [salesData, salesSearch]);

  const selectedProduct = useMemo(() => {
    const list = salesData?.products || [];
    return list.find(p => p.productId === selectedProductId) || list[0] || null;
  }, [salesData, selectedProductId]);

  const filteredPurchaseItems = useMemo(() => {
    const list = purchaseData?.items || [];
    const q = purchaseSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(i =>
      (i.itemName || '').toLowerCase().includes(q) ||
      (i.category || '').toLowerCase().includes(q)
    );
  }, [purchaseData, purchaseSearch]);

  const selectedPurchaseItem = useMemo(() => {
    const list = purchaseData?.items || [];
    return list.find(i => i.itemKey === selectedItemKey) || list[0] || null;
  }, [purchaseData, selectedItemKey]);

  const exportSalesCsv = () => {
    const rows = filteredSalesProducts;
    if (rows.length === 0) return;
    const headers = [
      'Product Name', 'SKU', 'Category', 'Unit',
      `${period.toUpperCase()} Actual Sold`, 'Monthly Avg',
      `Next Mo Forecast (${maWindow}M MA)`, 'Warehouse Stock', 'Pending Orders', 'Recommended Production'
    ];
    const body = rows.map(p => [
      p.name, p.sku, p.category, p.unit,
      p.totalSoldPeriod, p.monthlyAverageSales,
      p.nextMonthForecast, p.currentStock, p.pendingOrdersQty, p.recommendedProductionQty
    ]);
    downloadCsv([headers, ...body], `sales_forecasting_${period}_${Date.now()}.csv`);
  };

  const exportPurchaseCsv = () => {
    const rows = filteredPurchaseItems;
    if (rows.length === 0) return;
    const headers = [
      'Item Name', 'Category', 'Unit', 'Transactions',
      `${period.toUpperCase()} Purchased Qty`, 'Weighted Avg Price (INR)', 'Latest Price (INR)',
      'Low Qty Avg Price (INR)', 'Bulk Qty Avg Price (INR)',
      'Suggested Next Qty', 'Target Price (INR)', 'Best Vendor'
    ];
    const body = rows.map(i => [
      i.itemName, i.category, i.unit, i.transactionCount,
      i.periodPurchasedQty, i.weightedAvgPrice, i.latestPrice,
      i.priceComparison?.lowQtyTier?.avgPrice ?? '-',
      i.priceComparison?.bulkQtyTier?.avgPrice ?? '-',
      i.suggestedPurchaseQty, i.targetPurchasePrice,
      i.bestVendor?.vendorName || '-'
    ]);
    downloadCsv([headers, ...body], `purchase_forecasting_${period}_${Date.now()}.csv`);
  };

  const downloadCsv = (rows, filename) => {
    const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderTrendBadge = (dir) => {
    if (dir === 'UP') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
          <TrendingUp className="w-3 h-3" /> Growing
        </span>
      );
    }
    if (dir === 'DOWN') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200">
          <TrendingDown className="w-3 h-3" /> Declining
        </span>
      );
    }
    if (dir === 'NO_HISTORY' || dir === 'FLAT') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-600 border border-slate-200">
          <Minus className="w-3 h-3" /> {dir === 'NO_HISTORY' ? 'No History' : 'Steady'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
        <Minus className="w-3 h-3" /> Stable
      </span>
    );
  };

  return (
    <div className="space-y-5 text-xs pb-8">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-rose-600" />
            <span>Moving Average Sales &amp; Purchase Forecasting</span>
          </h2>
          <p className="text-slate-500 text-xs mt-0.5">
            Select any product or raw material to inspect its individual historical trend, Moving Average curve, and quantity/price recommendations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Historical Period Toggle */}
          <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1 shadow-xs">
            {[
              { id: '6m', label: 'Last 6 Months' },
              { id: '12m', label: 'Last 1 Year' }
            ].map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition-all ${
                  period === p.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Moving Average Window */}
          <select
            value={maWindow}
            onChange={(e) => setMaWindow(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold text-slate-700 shadow-xs cursor-pointer"
          >
            <option value={2}>2-Month Moving Avg</option>
            <option value={3}>3-Month Moving Avg</option>
            <option value={6}>6-Month Moving Avg</option>
          </select>

          <button
            type="button"
            onClick={fetchForecasting}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold cursor-pointer shadow-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>

          <button
            type="button"
            onClick={activeTab === 'sales' ? exportSalesCsv : exportPurchaseCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* Primary Section Switcher: Sales Forecasting vs Purchase Forecasting */}
      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap bg-white border border-slate-200 p-1.5 rounded-2xl shadow-xs">
        <button
          type="button"
          onClick={() => setActiveTab('sales')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-black text-xs cursor-pointer transition-all ${
            activeTab === 'sales'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>1. Product-wise Sales Forecasting</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('purchase')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-black text-xs cursor-pointer transition-all ${
            activeTab === 'purchase'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <ShoppingCart className="w-4 h-4" />
          <span>2. Purchase Forecasting &amp; Price Tiers</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-16 text-center space-y-3">
          <div className="w-8 h-8 border-4 border-rose-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-slate-500 font-semibold">Computing product-wise Moving Averages from historical records...</p>
        </div>
      ) : activeTab === 'sales' ? (
        /* ════════════════════════════════════════════════════════════════
           SECTION 1: PRODUCT-WISE SALES FORECASTING
        ════════════════════════════════════════════════════════════════ */
        <div className="space-y-5">
          {/* Aggregate KPI Row */}
          {salesData?.summary && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
                <span className="text-[10px] font-black uppercase text-slate-400 block">Products Tracked</span>
                <strong className="text-xl font-black text-slate-900">{salesData.summary.totalProducts}</strong>
                <p className="text-[10px] text-slate-500 mt-0.5">{salesData.summary.productsWithSales} with sales in last {period === '12m' ? '12M' : '6M'}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
                <span className="text-[10px] font-black uppercase text-slate-400 block">Historical Units Sold</span>
                <strong className="text-xl font-black text-indigo-700">{salesData.summary.totalHistoricalUnitsSold.toLocaleString('en-IN')}</strong>
                <p className="text-[10px] text-slate-500 mt-0.5">Actual across Invoices, Field &amp; Web</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
                <span className="text-[10px] font-black uppercase text-slate-400 block">Next Month Forecast</span>
                <strong className="text-xl font-black text-emerald-700">{salesData.summary.totalPredictedNextMonthUnits.toLocaleString('en-IN')}</strong>
                <p className="text-[10px] text-slate-500 mt-0.5">{maWindow}-Month Moving Average total</p>
              </div>
              <div className="bg-white border border-rose-200 rounded-2xl p-4 shadow-xs bg-rose-50/30">
                <span className="text-[10px] font-black uppercase text-rose-700 block">Production Needed</span>
                <strong className="text-xl font-black text-rose-700">{salesData.summary.totalRecommendedProductionUnits.toLocaleString('en-IN')}</strong>
                <p className="text-[10px] text-rose-600 mt-0.5">Net deficit after warehouse stock</p>
              </div>
            </div>
          )}

          {/* Product Picker + Individual Graph Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Individual Product List (Click any product) */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs flex flex-col max-h-[680px]">
              <div className="flex items-center justify-between">
                <h3 className="font-black uppercase text-slate-800 text-[11px] tracking-wider">
                  Select a Product ({filteredSalesProducts.length})
                </h3>
                <span className="text-[10px] text-slate-400 font-semibold">Click to load curve</span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={salesSearch}
                  onChange={(e) => setSalesSearch(e.target.value)}
                  placeholder="Search product or SKU..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="space-y-2 overflow-y-auto pr-1 flex-1">
                {filteredSalesProducts.length === 0 ? (
                  <p className="py-8 text-center text-slate-400 italic">No matching products.</p>
                ) : (
                  filteredSalesProducts.map(p => {
                    const isSelected = selectedProduct?.productId === p.productId;
                    return (
                      <button
                        key={p.productId}
                        type="button"
                        onClick={() => setSelectedProductId(p.productId)}
                        className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                          isSelected
                            ? 'border-rose-500 bg-rose-50/70 ring-1 ring-rose-500/30 shadow-xs'
                            : 'border-slate-200 bg-white hover:border-rose-300 hover:bg-slate-50/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 text-xs truncate">{p.name}</p>
                            <span className="font-mono text-[10px] text-slate-500">{p.sku} • {p.category}</span>
                          </div>
                          {p.recommendedProductionQty > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-rose-600 text-white shrink-0">
                              Make +{p.recommendedProductionQty}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100 text-slate-600">
                          <span>Sold: <strong>{p.totalSoldPeriod}</strong> {p.unit}</span>
                          <span className="text-indigo-700 font-bold">
                            Fcst: {p.nextMonthForecast} {p.unit}/mo
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Selected Product Moving Average Graph & Production Recommendation */}
            <div className="lg:col-span-8 space-y-4">
              {selectedProduct ? (
                <>
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base sm:text-lg font-black text-slate-900">{selectedProduct.name}</h3>
                          {renderTrendBadge(selectedProduct.trendDirection)}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          SKU: <strong className="font-mono">{selectedProduct.sku}</strong> • Last {period === '12m' ? '12 Months' : '6 Months'} • {selectedProduct.maWindowUsed}-Month Moving Average
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10px]">
                        <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold">B2B/Inv: {selectedProduct.channels?.b2bAndDirect || 0}</span>
                        <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold">Field: {selectedProduct.channels?.fieldSales || 0}</span>
                        <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold">Web: {selectedProduct.channels?.ecommerce || 0}</span>
                      </div>
                    </div>

                    {/* Product 4 KPI Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[9px] font-black uppercase text-slate-400 block">Actual Sold ({period.toUpperCase()})</span>
                        <strong className="text-base font-black text-slate-900">{selectedProduct.totalSoldPeriod.toLocaleString('en-IN')} {selectedProduct.unit}</strong>
                        <span className="text-[10px] text-slate-500 block">Avg {selectedProduct.monthlyAverageSales}/mo</span>
                      </div>
                      <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                        <span className="text-[9px] font-black uppercase text-indigo-700 block">Moving Avg Forecast</span>
                        <strong className="text-base font-black text-indigo-800">{selectedProduct.nextMonthForecast.toLocaleString('en-IN')} {selectedProduct.unit}</strong>
                        <span className="text-[10px] text-indigo-600 block">Next Month Demand</span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[9px] font-black uppercase text-slate-400 block">Warehouse Stock</span>
                        <strong className="text-base font-black text-slate-900">{selectedProduct.currentStock.toLocaleString('en-IN')} {selectedProduct.unit}</strong>
                        <span className="text-[10px] text-orange-600 block">Pending Orders: {selectedProduct.pendingOrdersQty}</span>
                      </div>
                      <div className={`p-3 rounded-xl border ${selectedProduct.recommendedProductionQty > 0 ? 'bg-rose-50 border-rose-200' : 'bg-emerald-50 border-emerald-200'}`}>
                        <span className={`text-[9px] font-black uppercase block ${selectedProduct.recommendedProductionQty > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                          Produce Target
                        </span>
                        <strong className={`text-base font-black ${selectedProduct.recommendedProductionQty > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {selectedProduct.recommendedProductionQty > 0 ? `+${selectedProduct.recommendedProductionQty.toLocaleString('en-IN')}` : '0'} {selectedProduct.unit}
                        </strong>
                        <span className="text-[10px] text-slate-600 block">
                          {selectedProduct.recommendedProductionQty > 0 ? 'Shortfall to manufacture' : 'Stock covers forecast'}
                        </span>
                      </div>
                    </div>

                    {/* Product-Specific Moving Average Chart */}
                    <div className="bg-slate-50/60 border border-slate-200 rounded-2xl p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-black text-slate-800 text-[11px] uppercase tracking-wider">
                          {selectedProduct.name} — Historical Sales &amp; {maWindow}-Month Moving Average Forecast
                        </span>
                        {selectedProduct.totalSoldPeriod === 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                            0 historical units sold in selected period
                          </span>
                        )}
                      </div>
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart data={selectedProduct.chartSeries} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                            <XAxis dataKey="label" tick={{ fontSize: 10, fontWeight: 700, fill: '#475569' }} />
                            <YAxis tick={{ fontSize: 10, fill: '#64748b' }} allowDecimals={false} />
                            <Tooltip formatter={(v, name) => [v !== null && v !== undefined ? `${Number(v).toLocaleString('en-IN')} ${selectedProduct.unit}` : '-', name]} />
                            <Legend wrapperStyle={{ fontSize: '11px', fontWeight: 700 }} />
                            <Bar dataKey="actualSales" name="Actual Sales Qty" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={36} />
                            <Line type="linear" dataKey="movingAverage" name={`${maWindow}M Moving Average`} stroke="#4f46e5" strokeWidth={3} dot={{ r: 3 }} connectNulls={false} />
                            <Line type="linear" dataKey="forecastQty" name="Forecast Curve (Next 3M)" stroke="#e11d48" strokeWidth={3} strokeDasharray="6 4" dot={{ r: 4, fill: '#e11d48' }} connectNulls />
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Production Recommendation Box */}
                    <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 space-y-2">
                      <h4 className="font-black text-indigo-950 flex items-center gap-1.5 text-xs">
                        <Factory className="w-4 h-4 text-indigo-600" />
                        <span>Production Plan &amp; Next 3-Month Forecast ({selectedProduct.name})</span>
                      </h4>
                      <p className="text-slate-700 leading-relaxed">
                        Based on <strong>{selectedProduct.name}</strong>&apos;s real historical sales of{' '}
                        <strong>{selectedProduct.totalSoldPeriod} {selectedProduct.unit}</strong> over the last{' '}
                        <strong>{selectedProduct.periodMonths} months</strong>, the <strong>{selectedProduct.maWindowUsed}-month Moving Average</strong> predicts{' '}
                        <strong>{selectedProduct.nextMonthForecast} {selectedProduct.unit}</strong> for next month (and{' '}
                        <strong>{selectedProduct.horizonForecastTotal} {selectedProduct.unit}</strong> across the next 3 months).{' '}
                        With <strong>{selectedProduct.currentStock} {selectedProduct.unit}</strong> currently in warehouse and{' '}
                        <strong>{selectedProduct.pendingOrdersQty} {selectedProduct.unit}</strong> in pending orders,{' '}
                        {selectedProduct.recommendedProductionQty > 0 ? (
                          <strong className="text-rose-700">
                            you should produce {selectedProduct.recommendedProductionQty} {selectedProduct.unit} before next cycle.
                          </strong>
                        ) : (
                          <strong className="text-emerald-700">
                            your current stock already covers next month&apos;s forecasted demand.
                          </strong>
                        )}
                      </p>

                      {selectedProduct.bomLinked && selectedProduct.bomMaterials?.length > 0 && (
                        <div className="pt-2 border-t border-indigo-200/70">
                          <span className="text-[10px] font-black uppercase text-indigo-800 flex items-center gap-1 mb-1.5">
                            <Layers className="w-3.5 h-3.5" /> R&amp;D BOM Raw Material Estimate ({selectedProduct.bomCode})
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {selectedProduct.bomMaterials.map((m, idx) => (
                              <span key={idx} className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-[11px] font-semibold text-slate-800">
                                {m.itemName}: <strong>{m.requiredQty} {m.unit}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400">
                  Select a product to view its Moving Average sales forecast.
                </div>
              )}
            </div>
          </div>

          {/* All Products Summary Table */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-black text-slate-800 flex items-center gap-2 text-xs uppercase tracking-wider">
                <Boxes className="w-4 h-4 text-rose-600" />
                <span>Product-wise Sales &amp; Production Matrix (Click any row to inspect graph)</span>
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500">
                    <th className="p-3">Product</th>
                    <th className="p-3 text-right">{period.toUpperCase()} Sold</th>
                    <th className="p-3 text-right">Mo. Avg</th>
                    <th className="p-3 text-right">Next Mo Forecast</th>
                    <th className="p-3 text-right">Warehouse Stock</th>
                    <th className="p-3 text-right">Pending Orders</th>
                    <th className="p-3 text-right">Produce Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSalesProducts.map(p => (
                    <tr
                      key={p.productId}
                      onClick={() => setSelectedProductId(p.productId)}
                      className={`cursor-pointer transition-colors ${
                        selectedProduct?.productId === p.productId ? 'bg-rose-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="p-3">
                        <p className="font-bold text-slate-900">{p.name}</p>
                        <span className="font-mono text-[10px] text-slate-500">{p.sku}</span>
                      </td>
                      <td className="p-3 text-right font-bold">{p.totalSoldPeriod} {p.unit}</td>
                      <td className="p-3 text-right text-slate-600">{p.monthlyAverageSales}</td>
                      <td className="p-3 text-right font-black text-indigo-700">{p.nextMonthForecast} {p.unit}</td>
                      <td className="p-3 text-right font-semibold">{p.currentStock}</td>
                      <td className="p-3 text-right text-orange-600 font-semibold">{p.pendingOrdersQty}</td>
                      <td className="p-3 text-right font-black">
                        {p.recommendedProductionQty > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800">+{p.recommendedProductionQty}</span>
                        ) : (
                          <span className="text-emerald-700">Adequate</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* ════════════════════════════════════════════════════════════════
           SECTION 2: PRODUCT / ITEM-WISE PURCHASE FORECASTING & PRICE ANALYSIS
        ════════════════════════════════════════════════════════════════ */
        <div className="space-y-5">
          {purchaseData?.summary && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
                <span className="text-[10px] font-black uppercase text-slate-400 block">Items Tracked</span>
                <strong className="text-xl font-black text-slate-900">{purchaseData.summary.totalItems}</strong>
                <p className="text-[10px] text-slate-500 mt-0.5">{purchaseData.summary.itemsWithHistory} with recorded purchases</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
                <span className="text-[10px] font-black uppercase text-slate-400 block">{period.toUpperCase()} Purchased Qty</span>
                <strong className="text-xl font-black text-indigo-700">{purchaseData.summary.totalPeriodPurchasedQty.toLocaleString('en-IN')}</strong>
                <p className="text-[10px] text-slate-500 mt-0.5">Across GRN, PO &amp; Stock Inward</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
                <span className="text-[10px] font-black uppercase text-slate-400 block">{period.toUpperCase()} Purchase Spend</span>
                <strong className="text-xl font-black text-slate-900">{formatCurrency(purchaseData.summary.totalPeriodSpend)}</strong>
                <p className="text-[10px] text-slate-500 mt-0.5">Weighted across variable txn prices</p>
              </div>
              <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-xs bg-emerald-50/30">
                <span className="text-[10px] font-black uppercase text-emerald-700 block">Bulk Savings Insights</span>
                <strong className="text-xl font-black text-emerald-700">{purchaseData.summary.itemsWithBulkSavings} Items</strong>
                <p className="text-[10px] text-emerald-600 mt-0.5">Cheaper unit price at higher qty</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Item Picker */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs flex flex-col max-h-[760px]">
              <div className="flex items-center justify-between">
                <h3 className="font-black uppercase text-slate-800 text-[11px] tracking-wider">
                  Select Item / Raw Material ({filteredPurchaseItems.length})
                </h3>
                <span className="text-[10px] text-slate-400 font-semibold">Click to analyze</span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={purchaseSearch}
                  onChange={(e) => setPurchaseSearch(e.target.value)}
                  placeholder="Search raw material or item..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-2 overflow-y-auto pr-1 flex-1">
                {filteredPurchaseItems.length === 0 ? (
                  <p className="py-8 text-center text-slate-400 italic">No matching purchase items.</p>
                ) : (
                  filteredPurchaseItems.map(item => {
                    const isSelected = selectedPurchaseItem?.itemKey === item.itemKey;
                    const hasBulkSave = item.priceComparison?.hasComparison && item.priceComparison.savingsPerUnit > 0;
                    return (
                      <button
                        key={item.itemKey}
                        type="button"
                        onClick={() => setSelectedItemKey(item.itemKey)}
                        className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/30 shadow-xs'
                            : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 text-xs truncate">{item.itemName}</p>
                            <span className="text-[10px] text-slate-500">{item.category} • {item.transactionCount} txns</span>
                          </div>
                          {hasBulkSave && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-emerald-100 text-emerald-800 shrink-0">
                              Save {item.priceComparison.savingsPercent}% Bulk
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100 text-slate-600">
                          <span>Avg: <strong className="text-slate-900">₹{item.weightedAvgPrice}/{item.unit}</strong></span>
                          <span className="text-indigo-700 font-bold">
                            Buy ~{item.suggestedPurchaseQty} {item.unit}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Purchase Graph, Price Variance & Qty-vs-Price Comparison */}
            <div className="lg:col-span-8 space-y-4">
              {selectedPurchaseItem ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base sm:text-lg font-black text-slate-900">{selectedPurchaseItem.itemName}</h3>
                        {renderTrendBadge(selectedPurchaseItem.priceTrendDirection)}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {selectedPurchaseItem.category} • Current Stock: <strong>{selectedPurchaseItem.currentStock} {selectedPurchaseItem.unit}</strong>
                        {selectedPurchaseItem.bestVendor && ` • Best Historical Vendor: ${selectedPurchaseItem.bestVendor.vendorName} (₹${selectedPurchaseItem.bestVendor.avgPrice}/${selectedPurchaseItem.unit})`}
                      </p>
                    </div>
                  </div>

                  {/* 4 KPI Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[9px] font-black uppercase text-slate-400 block">Purchased ({period.toUpperCase()})</span>
                      <strong className="text-base font-black text-slate-900">{selectedPurchaseItem.periodPurchasedQty.toLocaleString('en-IN')} {selectedPurchaseItem.unit}</strong>
                      <span className="text-[10px] text-slate-500 block">{selectedPurchaseItem.transactionCount} transactions</span>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                      <span className="text-[9px] font-black uppercase text-amber-800 block">Weighted Avg Price</span>
                      <strong className="text-base font-black text-amber-900">₹{selectedPurchaseItem.weightedAvgPrice}/{selectedPurchaseItem.unit}</strong>
                      <span className="text-[10px] text-amber-700 block">Range: ₹{selectedPurchaseItem.minPrice} – ₹{selectedPurchaseItem.maxPrice}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                      <span className="text-[9px] font-black uppercase text-indigo-700 block">Moving Avg Next Qty</span>
                      <strong className="text-base font-black text-indigo-900">{selectedPurchaseItem.nextMonthForecastQty.toLocaleString('en-IN')} {selectedPurchaseItem.unit}</strong>
                      <span className="text-[10px] text-indigo-600 block">Next 3M: {selectedPurchaseItem.horizonForecastTotal} {selectedPurchaseItem.unit}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                      <span className="text-[9px] font-black uppercase text-emerald-700 block">Suggested Buy &amp; Price</span>
                      <strong className="text-base font-black text-emerald-800">{selectedPurchaseItem.suggestedPurchaseQty.toLocaleString('en-IN')} {selectedPurchaseItem.unit}</strong>
                      <span className="text-[10px] text-emerald-700 font-bold block">@ Target ₹{selectedPurchaseItem.targetPurchasePrice}/{selectedPurchaseItem.unit}</span>
                    </div>
                  </div>

                  {/* Chart 1: Monthly Purchased Quantity + Moving Average Forecast */}
                  <div className="bg-slate-50/60 border border-slate-200 rounded-2xl p-4 space-y-2">
                    <span className="font-black text-slate-800 text-[11px] uppercase tracking-wider block">
                      Purchase Quantity Trend &amp; {maWindow}-Month Moving Average Forecast ({selectedPurchaseItem.itemName})
                    </span>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={selectedPurchaseItem.chartSeries} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                          <XAxis dataKey="label" tick={{ fontSize: 10, fontWeight: 700, fill: '#475569' }} />
                          <YAxis tick={{ fontSize: 10, fill: '#64748b' }} allowDecimals={false} />
                          <Tooltip formatter={(v, name) => [v !== null && v !== undefined ? `${Number(v).toLocaleString('en-IN')} ${selectedPurchaseItem.unit}` : '-', name]} />
                          <Legend wrapperStyle={{ fontSize: '11px', fontWeight: 700 }} />
                          <Bar dataKey="purchasedQty" name="Actual Purchased Qty" fill="#6366f1" radius={[4, 4, 0, 0]} maxBarSize={36} />
                          <Line type="linear" dataKey="movingAverageQty" name={`${maWindow}M Moving Avg`} stroke="#0d9488" strokeWidth={3} dot={{ r: 3 }} connectNulls={false} />
                          <Line type="linear" dataKey="forecastQty" name="Forecast Purchase Qty" stroke="#e11d48" strokeWidth={3} strokeDasharray="6 4" dot={{ r: 4 }} connectNulls />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* High Qty vs Low Qty Price Comparison + Next Purchase Suggestion */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5">
                      <h4 className="font-black text-slate-800 text-xs uppercase flex items-center gap-1.5">
                        <IndianRupee className="w-4 h-4 text-amber-600" />
                        <span>High-Qty vs Low-Qty Price Comparison</span>
                      </h4>
                      {selectedPurchaseItem.priceComparison?.hasComparison ? (
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                            <span className="text-[9px] font-black uppercase text-slate-400 block">Small / Low Qty Orders</span>
                            <p className="font-black text-slate-900 text-sm">₹{selectedPurchaseItem.priceComparison.lowQtyTier.avgPrice}/{selectedPurchaseItem.unit}</p>
                            <p className="text-[10px] text-slate-500">
                              Qty: {selectedPurchaseItem.priceComparison.lowQtyTier.minQty}–{selectedPurchaseItem.priceComparison.lowQtyTier.maxQty} {selectedPurchaseItem.unit} ({selectedPurchaseItem.priceComparison.lowQtyTier.orderCount}x)
                            </p>
                          </div>
                          <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200 space-y-1">
                            <span className="text-[9px] font-black uppercase text-emerald-700 block">Bulk / High Qty Orders</span>
                            <p className="font-black text-emerald-800 text-sm">₹{selectedPurchaseItem.priceComparison.bulkQtyTier.avgPrice}/{selectedPurchaseItem.unit}</p>
                            <p className="text-[10px] text-emerald-700">
                              Qty: {selectedPurchaseItem.priceComparison.bulkQtyTier.minQty}–{selectedPurchaseItem.priceComparison.bulkQtyTier.maxQty} {selectedPurchaseItem.unit} ({selectedPurchaseItem.priceComparison.bulkQtyTier.orderCount}x)
                            </p>
                          </div>
                          <div className="col-span-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-slate-700 flex items-center justify-between">
                            <span>Bulk vs Small Qty Price Difference:</span>
                            {selectedPurchaseItem.priceComparison.savingsPerUnit > 0 ? (
                              <span className="text-emerald-700 font-black">
                                Saves ₹{selectedPurchaseItem.priceComparison.savingsPerUnit}/{selectedPurchaseItem.unit} ({selectedPurchaseItem.priceComparison.savingsPercent}%)
                              </span>
                            ) : (
                              <span className="text-amber-700">
                                {selectedPurchaseItem.priceComparison.savingsPerUnit === 0 ? 'Same avg rate' : `+₹${Math.abs(selectedPurchaseItem.priceComparison.savingsPerUnit)} variance`}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className="text-slate-500 text-[11px] italic py-4">
                          Need at least 2 purchases of differing quantities to compare small-order vs bulk pricing.
                        </p>
                      )}
                    </div>

                    {/* Smart Next Purchase Quantity & Price Suggestion */}
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-2.5 flex flex-col justify-between">
                      <div className="space-y-1.5">
                        <h4 className="font-black text-emerald-950 text-xs uppercase flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>Next Purchase Qty &amp; Price Recommendation</span>
                        </h4>
                        <p className="text-emerald-900 leading-relaxed font-medium">
                          {selectedPurchaseItem.recommendationText}
                        </p>
                      </div>
                      <div className="bg-white rounded-xl border border-emerald-200 p-3 flex items-center justify-between text-[11px]">
                        <div>
                          <span className="text-slate-400 block text-[9px] font-black uppercase">Recommended Order</span>
                          <strong className="text-slate-900 font-black">
                            {selectedPurchaseItem.suggestedPurchaseQty} {selectedPurchaseItem.unit} @ ₹{selectedPurchaseItem.targetPurchasePrice}
                          </strong>
                        </div>
                        <div className="text-right">
                          <span className="text-slate-400 block text-[9px] font-black uppercase">Est. Budget</span>
                          <strong className="text-emerald-700 font-black">{formatCurrency(selectedPurchaseItem.estimatedNextSpend)}</strong>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Chart 2 + Table: Individual Purchase Transaction Price History */}
                  {selectedPurchaseItem.recentTransactions?.length > 0 && (
                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <span className="font-black text-slate-800 text-[11px] uppercase tracking-wider block">
                        Purchase Transaction History (Per-Transaction Unit Price &amp; Qty)
                      </span>
                      <div className="h-44 w-full bg-slate-50/50 border border-slate-200 rounded-xl p-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart
                            data={[...selectedPurchaseItem.recentTransactions].reverse().map(t => ({
                              label: `${new Date(t.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} (${t.quantity})`,
                              unitPrice: t.unitPrice,
                              qty: t.quantity
                            }))}
                            margin={{ top: 8, right: 16, left: -10, bottom: 0 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="label" tick={{ fontSize: 9 }} />
                            <YAxis tick={{ fontSize: 9 }} />
                            <Tooltip formatter={(v, name) => [name === 'Unit Price (₹)' ? `₹${v}` : `${v} ${selectedPurchaseItem.unit}`, name]} />
                            <Line type="linear" dataKey="unitPrice" name="Unit Price (₹)" stroke="#ea580c" strokeWidth={2.5} dot={{ r: 3 }} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-black uppercase text-slate-500">
                              <th className="p-2.5">Date</th>
                              <th className="p-2.5">Ref #</th>
                              <th className="p-2.5">Vendor</th>
                              <th className="p-2.5 text-right">Qty</th>
                              <th className="p-2.5 text-right">Unit Price</th>
                              <th className="p-2.5 text-right">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {selectedPurchaseItem.recentTransactions.map((t, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="p-2.5">{new Date(t.date).toLocaleDateString('en-IN')}</td>
                                <td className="p-2.5 font-mono font-bold text-slate-700">{t.refNo} <span className="text-[9px] text-slate-400">({t.source})</span></td>
                                <td className="p-2.5">{t.vendorName}</td>
                                <td className="p-2.5 text-right font-bold">{t.quantity} {t.unit}</td>
                                <td className="p-2.5 text-right font-black text-amber-700">₹{t.unitPrice}</td>
                                <td className="p-2.5 text-right font-semibold">{formatCurrency(t.totalAmount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400">
                  Select an item to analyze purchase history, variable prices, and bulk order recommendations.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
