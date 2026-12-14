// src/pages/admin/EcomAnalyticsPage.jsx
// E-Commerce Analytics Dashboard — connects to mansara-nourish-hub backend & CRM ecom module
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import {
  TrendingUp, Users, ShoppingCart, IndianRupee, Package,
  RefreshCw, Calendar, AlertTriangle, Star, Clock, Zap, MessageSquare, Trash2, Tag
} from 'lucide-react';

const getEcomApiUrl = () => {
  const envUrl = import.meta.env.VITE_ECOM_API_URL || import.meta.env.VITE_API_URL;
  if (envUrl) return envUrl;
  const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  return isLocal ? 'http://localhost:5000/api' : 'https://mansara-crm-demo.onrender.com/api';
};

const ECOM_API = getEcomApiUrl();
const getEcomToken = () => localStorage.getItem('mansara_token') || localStorage.getItem('mansara-token') || '';

// Interactive bar chart with tap/click selection for desktop & mobile touch
function MiniBar({ data, valueKey, labelKey, color = '#3b82f6', formatValue = (v) => v?.toLocaleString?.() ?? v }) {
  const [selectedIdx, setSelectedIdx] = useState(null);
  if (!data || data.length === 0) return <p className="text-xs text-slate-400 text-center py-4">No data</p>;
  const slice = data.slice(-14);
  const max = Math.max(...slice.map(d => d[valueKey] || 0));
  const activeBar = selectedIdx !== null && slice[selectedIdx] ? slice[selectedIdx] : slice[slice.length - 1];
  return (
    <div className="space-y-3">
      <div className="flex items-end gap-1.5 h-36 px-1">
        {slice.map((d, i) => {
          const val = d[valueKey] || 0;
          const h = max > 0 ? Math.max(6, (val / max) * 100) : 6;
          const isSelected = selectedIdx === i;
          return (
            <button
              key={i}
              type="button"
              onClick={() => setSelectedIdx(isSelected ? null : i)}
              className="flex-1 h-full flex flex-col justify-end items-center gap-1 group relative cursor-pointer focus:outline-none"
              title={`${d[labelKey]}: ${formatValue(val)}`}
            >
              <div className="absolute -top-6 opacity-0 group-hover:opacity-100 bg-slate-800 text-white text-[9px] rounded px-1.5 py-0.5 whitespace-nowrap z-10 pointer-events-none transition-opacity">
                {d[labelKey]}: {formatValue(val)}
              </div>
              <div
                className={`w-full rounded-t-md transition-all ${isSelected ? 'ring-2 ring-slate-900 ring-offset-1 opacity-100' : 'opacity-85 hover:opacity-100'}`}
                style={{ height: `${h}%`, backgroundColor: isSelected ? '#1d4ed8' : color }}
              />
              <span className="text-[8px] text-slate-400 font-semibold truncate w-full text-center">
                {String(d[labelKey] || '').slice(5)}
              </span>
            </button>
          );
        })}
      </div>
      {activeBar && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 text-[11px]">
          <span className="font-bold text-slate-700">
            {selectedIdx !== null ? 'Selected Date:' : 'Latest Point:'}{' '}
            <span className="font-mono text-blue-700">{activeBar[labelKey]}</span>
          </span>
          <div className="flex items-center gap-3">
            <span className="font-black text-slate-800">{formatValue(activeBar[valueKey] || 0)}</span>
            {activeBar.ordersCount !== undefined && (
              <span className="text-slate-500 font-semibold">{activeBar.ordersCount} order(s)</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Interactive Donut Chart with clickable slices & legend selection
function DonutChart({ data, valueKey, nameKey, formatValue = (v) => v?.toLocaleString?.() ?? v, onSelectAction, actionLabel }) {
  const [activeIdx, setActiveIdx] = useState(null);
  if (!data || data.length === 0) return <p className="text-xs text-slate-400 text-center py-4">No data</p>;
  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];
  const total = data.reduce((s, d) => s + (d[valueKey] || 0), 0);
  let cumAngle = 0;
  const slices = data.map((d, i) => {
    const frac = total > 0 ? (d[valueKey] || 0) / total : 0;
    const angle = frac * 360;
    const startAngle = cumAngle;
    cumAngle += angle;
    const r = 40, cx = 50, cy = 50;
    const toRad = a => (a - 90) * (Math.PI / 180);
    const x1 = cx + r * Math.cos(toRad(startAngle));
    const y1 = cy + r * Math.sin(toRad(startAngle));
    const x2 = cx + r * Math.cos(toRad(cumAngle));
    const y2 = cy + r * Math.sin(toRad(cumAngle));
    const largeArc = angle > 180 ? 1 : 0;
    const pathD = angle >= 359.9
      ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
      : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    return { pathD, color: COLORS[i % COLORS.length], name: d[nameKey] || 'Other', value: d[valueKey] || 0, frac, raw: d };
  });

  const activeSlice = activeIdx !== null ? slices[activeIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <svg viewBox="0 0 100 100" className="w-28 h-28 flex-shrink-0">
          {slices.map((s, i) => (
            <path
              key={i}
              d={s.pathD}
              fill={s.color}
              opacity={activeIdx === null || activeIdx === i ? 1 : 0.35}
              className="cursor-pointer transition-opacity duration-150"
              onClick={() => setActiveIdx(activeIdx === i ? null : i)}
            />
          ))}
          <circle cx="50" cy="50" r="25" fill="white" />
          <text x="50" y="48" textAnchor="middle" className="fill-slate-800 text-[10px] font-black">
            {activeSlice ? `${(activeSlice.frac * 100).toFixed(0)}%` : slices.length}
          </text>
          <text x="50" y="58" textAnchor="middle" className="fill-slate-400 text-[5.5px] font-bold">
            {activeSlice ? String(activeSlice.name).slice(0, 10) : 'SEGMENTS'}
          </text>
        </svg>
        <div className="space-y-1 flex-1 min-w-0">
          {slices.map((s, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setActiveIdx(activeIdx === i ? null : i)}
              className={`w-full flex items-center gap-2 text-[11px] px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                activeIdx === i ? 'bg-blue-50 text-blue-800 font-bold' : 'hover:bg-slate-50 text-slate-600'
              }`}
            >
              <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
              <span className="truncate text-left">{s.name}</span>
              <span className="font-bold text-slate-800 ml-auto shrink-0">{(s.frac * 100).toFixed(0)}%</span>
            </button>
          ))}
        </div>
      </div>

      {activeSlice && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-blue-50/70 border border-blue-100 rounded-xl px-3 py-2 text-[11px]">
          <span className="font-bold text-slate-800">
            {activeSlice.name}: <span className="text-blue-700 font-black">{formatValue(activeSlice.value)}</span>
          </span>
          {onSelectAction && (
            <button
              type="button"
              onClick={() => onSelectAction(activeSlice)}
              className="text-[10px] font-black text-blue-700 hover:underline cursor-pointer"
            >
              {actionLabel || 'Inspect'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function EcomAnalyticsPage() {
  const [loading, setLoading] = useState(false);
  const [timeRange, setTimeRange] = useState('365');
  const [stats, setStats] = useState({ totalRevenue: 0, totalOrders: 0, avgOrderValue: 0, totalCustomers: 0 });
  const [salesData, setSalesData] = useState([]);
  const [categoryData, setCategoryData] = useState([]);
  const [paymentData, setPaymentData] = useState([]);
  const [stockData, setStockData] = useState({ inStock: 0, lowStock: 0, outOfStock: 0 });
  const [topProducts, setTopProducts] = useState([]);
  const [inactiveCustomers, setInactiveCustomers] = useState([]);
  const [slowMoving, setSlowMoving] = useState([]);
  const [error, setError] = useState('');
  const [trendMetric, setTrendMetric] = useState('revenue'); // revenue | orders
  const [selectedStockBucket, setSelectedStockBucket] = useState(null);
  const [selectedProductIdx, setSelectedProductIdx] = useState(null);
  const [adminNotes, setAdminNotes] = useState([]);
  const [noteInput, setNoteInput] = useState('');
  const [noteCategory, setNoteCategory] = useState('GENERAL');
  const [commentFilter, setCommentFilter] = useState('ALL');
  const [commentSaving, setCommentSaving] = useState(false);
  const [commentError, setCommentError] = useState('');

  const fetchComments = async () => {
    try {
      const res = await axios.get('/stats/comments');
      let list = Array.isArray(res.data?.data) ? res.data.data : [];

      // One-time migration of legacy localStorage notes to MongoDB
      if (list.length === 0) {
        try {
          const rawLegacy = localStorage.getItem('mansara_ecom_analytics_notes');
          const legacyNotes = rawLegacy ? JSON.parse(rawLegacy) : [];
          if (Array.isArray(legacyNotes) && legacyNotes.length > 0) {
            const migrated = [];
            for (const oldNote of legacyNotes.slice(0, 10)) {
              const txt = String(oldNote?.text || '').trim();
              if (!txt) continue;
              const postRes = await axios.post('/stats/comments', { text: txt, category: 'GENERAL' }).catch(() => null);
              if (postRes?.data?.data) migrated.push(postRes.data.data);
            }
            if (migrated.length > 0) {
              list = migrated;
              localStorage.removeItem('mansara_ecom_analytics_notes');
            }
          }
        } catch (_) {}
      }

      setAdminNotes(list);
    } catch (_) {
      setAdminNotes([]);
    }
  };

  const handleSaveNote = async (e) => {
    e.preventDefault();
    if (!noteInput.trim() || commentSaving) return;
    setCommentSaving(true);
    setCommentError('');
    try {
      const res = await axios.post('/stats/comments', {
        text: noteInput.trim(),
        category: noteCategory
      });
      if (res.data?.data) {
        setAdminNotes(prev => [res.data.data, ...prev]);
        setNoteInput('');
      }
    } catch (err) {
      setCommentError(err.response?.data?.message || 'Failed to save comment to server.');
    } finally {
      setCommentSaving(false);
    }
  };

  const handleDeleteNote = async (commentId) => {
    try {
      await axios.delete(`/stats/comments/${commentId}`);
      setAdminNotes(prev => prev.filter(c => (c.id || c._id) !== commentId));
    } catch (err) {
      setCommentError(err.response?.data?.message || 'Could not delete comment.');
    }
  };

  useEffect(() => { fetchAll(); }, [timeRange]);
  useEffect(() => { fetchComments(); }, []);

  const fetchAll = async () => {
    setLoading(true);
    setError('');
    const periodParam = timeRange === 'all' ? 'all' : `${timeRange}days`;
    try {
      const [statsD, salesD, prodD, catD, payD, stockD, inactiveD, slowD] = await Promise.all([
        axios.get(`/stats?period=${periodParam}`).then(r => r.data).catch(() => null),
        axios.get(`/stats/sales?period=${timeRange === 'all' ? '365days' : periodParam}`).then(r => r.data).catch(() => []),
        axios.get(`/stats/products?limit=5&period=${periodParam}`).then(r => r.data).catch(() => []),
        axios.get(`/stats/categories?period=${periodParam}`).then(r => r.data).catch(() => []),
        axios.get(`/stats/payment-methods?period=${periodParam}`).then(r => r.data).catch(() => []),
        axios.get('/stats/stock-health').then(r => r.data).catch(() => ({ inStock: 0, lowStock: 0, outOfStock: 0 })),
        axios.get('/stats/insights/inactive-customers').then(r => r.data).catch(() => []),
        axios.get('/stats/insights/slow-moving').then(r => r.data).catch(() => []),
      ]);

      if (statsD) setStats({
        totalRevenue: statsD.totalRevenue || 0,
        totalOrders: statsD.totalOrders || 0,
        avgOrderValue: statsD.totalOrders > 0 ? Math.round(statsD.totalRevenue / statsD.totalOrders) : 0,
        totalCustomers: statsD.totalCustomers || 0,
      });
      setSalesData(Array.isArray(salesD) ? salesD : []);
      setTopProducts(Array.isArray(prodD) ? prodD : []);
      setCategoryData(Array.isArray(catD) ? catD : []);
      setPaymentData(Array.isArray(payD) ? payD : []);
      setStockData(stockD || { inStock: 0, lowStock: 0, outOfStock: 0 });
      setInactiveCustomers(Array.isArray(inactiveD) ? inactiveD : []);
      setSlowMoving(Array.isArray(slowD) ? slowD : []);
    } catch (err) {
      console.error('Failed to load e-commerce analytics:', err);
      setError('Could not connect to e-commerce statistics service.');
    } finally {
      setLoading(false);
    }
  };

  const kpiCards = [
    { label: 'Total Revenue', value: `₹${stats.totalRevenue.toLocaleString('en-IN')}`, icon: IndianRupee, bg: 'bg-emerald-50', text: 'text-emerald-600', border: 'border-emerald-100' },
    { label: 'Total Orders', value: stats.totalOrders, icon: ShoppingCart, bg: 'bg-blue-50', text: 'text-blue-600', border: 'border-blue-100' },
    { label: 'Avg. Order Value', value: `₹${stats.avgOrderValue.toLocaleString('en-IN')}`, icon: TrendingUp, bg: 'bg-purple-50', text: 'text-purple-600', border: 'border-purple-100' },
    { label: 'Total Customers', value: stats.totalCustomers, icon: Users, bg: 'bg-orange-50', text: 'text-orange-600', border: 'border-orange-100' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-blue-600" />
            E-Commerce Analytics
          </h2>
          <p className="text-slate-500 text-xs mt-0.5">Charts, conversion insights &amp; Admin observations. For CSV/tax logs open <Link to="/admin/ecom/reports" className="text-blue-600 font-bold hover:underline">E-Commerce Reports →</Link></p>
        </div>
        <div className="flex gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-2">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <select value={timeRange} onChange={e => setTimeRange(e.target.value)}
              className="text-xs bg-transparent border-none focus:outline-none font-semibold text-slate-600 cursor-pointer">
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 3 months</option>
              <option value="365">Last 1 year</option>
              <option value="all">All Time</option>
            </select>
          </div>
          <button onClick={fetchAll}
            className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200 text-xs font-bold px-4 py-2.5 rounded-xl transition-all cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 bg-amber-50 border border-amber-100 rounded-xl text-xs text-amber-800 font-semibold">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          {error} Make sure the e-commerce backend is running at {ECOM_API}.
        </div>
      )}

      {loading ? (
        <div className="flex justify-center items-center py-20">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {kpiCards.map(card => {
              const Icon = card.icon;
              return (
                <div key={card.label} className={`bg-white border ${card.border} rounded-2xl p-5 flex items-center gap-4 shadow-sm`}>
                  <div className={`p-3 rounded-xl ${card.bg}`}>
                    <Icon className={`w-5 h-5 ${card.text}`} />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{card.label}</p>
                    <p className="text-lg font-black text-slate-800">{card.value}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Interactive Sales Trend */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-blue-600" /> Sales Trend
                </h3>
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setTrendMetric('revenue')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${trendMetric === 'revenue' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'}`}
                  >
                    Revenue (₹)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendMetric('orders')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${trendMetric === 'orders' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500'}`}
                  >
                    Orders
                  </button>
                </div>
              </div>
              <MiniBar
                data={salesData.map(d => ({
                  label: d._id || d.date,
                  value: trendMetric === 'orders' ? (d.ordersCount || 0) : (d.totalSales || d.total || 0),
                  ordersCount: d.ordersCount
                }))}
                valueKey="value"
                labelKey="label"
                color={trendMetric === 'orders' ? '#10b981' : '#3b82f6'}
                formatValue={(v) => trendMetric === 'orders' ? `${v} orders` : `₹${Number(v || 0).toLocaleString('en-IN')}`}
              />
            </div>

            {/* Interactive Stock Health */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
              <div>
                <h3 className="font-black text-slate-800 text-sm mb-4 flex items-center gap-2">
                  <Package className="w-4 h-4 text-emerald-600" /> Stock Health
                </h3>
                <div className="space-y-2.5">
                  {[
                    { key: 'in', label: 'In Stock', value: stockData.inStock, color: 'emerald' },
                    { key: 'low', label: 'Low Stock', value: stockData.lowStock, color: 'amber' },
                    { key: 'out', label: 'Out of Stock', value: stockData.outOfStock, color: 'rose' },
                  ].map(item => {
                    const total = (stockData.inStock || 0) + (stockData.lowStock || 0) + (stockData.outOfStock || 0);
                    const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
                    const barColors = { emerald: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-500' };
                    const textColors = { emerald: 'text-emerald-700', amber: 'text-amber-700', rose: 'text-rose-700' };
                    const active = selectedStockBucket?.key === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setSelectedStockBucket(active ? null : { ...item, pct })}
                        className={`w-full text-left p-2 rounded-xl transition-colors cursor-pointer ${active ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                      >
                        <div className="flex justify-between text-[11px] font-semibold mb-1">
                          <span className="text-slate-600">{item.label}</span>
                          <span className={textColors[item.color]}>{item.value} SKUs ({pct}%)</span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className={`h-full ${barColors[item.color]} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              {selectedStockBucket && (
                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-700">{selectedStockBucket.label}: {selectedStockBucket.value} SKUs</span>
                  <button
                    type="button"
                    onClick={() => {
                      setNoteCategory('INVENTORY');
                      setNoteInput(`Inventory check: ${selectedStockBucket.label} has ${selectedStockBucket.value} SKUs (${selectedStockBucket.pct}%)`);
                    }}
                    className="font-black text-blue-600 hover:underline cursor-pointer"
                  >
                    + Note
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Category + Payment Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <h3 className="font-black text-slate-800 text-sm mb-4">Sales by Category</h3>
              <DonutChart
                data={categoryData}
                valueKey="revenue"
                nameKey="_id"
                formatValue={(v) => `₹${Number(v || 0).toLocaleString('en-IN')}`}
                actionLabel="+ Log Admin Note"
                onSelectAction={(slice) => {
                  setNoteCategory('PRODUCTS');
                  setNoteInput(`Category "${slice.name}" contributed ₹${Number(slice.value || 0).toLocaleString('en-IN')} (${(slice.frac * 100).toFixed(0)}%)`);
                }}
              />
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <h3 className="font-black text-slate-800 text-sm mb-4">Payment Methods</h3>
              <DonutChart
                data={paymentData}
                valueKey="count"
                nameKey="_id"
                formatValue={(v) => `${v} orders`}
                actionLabel="+ Log Admin Note"
                onSelectAction={(slice) => {
                  setNoteCategory('REVENUE');
                  setNoteInput(`Payment channel "${slice.name}" processed ${slice.value} orders (${(slice.frac * 100).toFixed(0)}%)`);
                }}
              />
            </div>
          </div>

          {/* Insights Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Interactive Top Products */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <h3 className="font-black text-slate-800 text-sm mb-4 flex items-center gap-2">
                <Star className="w-4 h-4 text-amber-500" /> Top Products
              </h3>
              <div className="space-y-2">
                {topProducts.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">No data</p>
                ) : topProducts.map((p, i) => {
                  const isSel = selectedProductIdx === i;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setSelectedProductIdx(isSel ? null : i)}
                      className={`w-full flex items-center gap-3 p-2 rounded-xl text-left transition-colors cursor-pointer ${isSel ? 'bg-blue-50 border border-blue-100' : 'hover:bg-slate-50'}`}
                    >
                      <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-black text-[10px] flex items-center justify-center flex-shrink-0">
                        {i + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate">{p.name}</p>
                        <p className="text-[10px] text-slate-400">{p.totalSold || p.sold || 0} units</p>
                      </div>
                      <span className="font-black text-slate-700 text-xs">₹{(p.revenue || 0).toLocaleString('en-IN')}</span>
                    </button>
                  );
                })}
                {selectedProductIdx !== null && topProducts[selectedProductIdx] && (
                  <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className="text-slate-600 font-semibold truncate">{topProducts[selectedProductIdx].name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const prod = topProducts[selectedProductIdx];
                        setNoteCategory('PRODUCTS');
                        setNoteInput(`Top SKU "${prod.name}": ${prod.totalSold || prod.sold || 0} units, ₹${(prod.revenue || 0).toLocaleString('en-IN')}`);
                      }}
                      className="font-black text-blue-600 hover:underline shrink-0 cursor-pointer"
                    >
                      + Tag in Note
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* At-Risk & Slow Moving */}
            <div className="space-y-4">
              {/* At-Risk Customers */}
              <div className="bg-rose-50 border border-rose-100 rounded-2xl p-4">
                <h3 className="font-black text-rose-800 text-xs mb-3 flex items-center gap-2">
                  <Users className="w-3.5 h-3.5" /> At-Risk VIP Customers
                  <span className="ml-auto text-[10px] text-rose-600">Inactive 45+ days</span>
                </h3>
                {inactiveCustomers.length === 0 ? (
                  <p className="text-[11px] text-rose-400 italic">No at-risk customers 🎉</p>
                ) : inactiveCustomers.slice(0, 3).map((c, i) => (
                  <div key={i} className="flex items-center justify-between py-1.5 border-b border-rose-100 last:border-none">
                    <div>
                      <p className="text-xs font-bold text-slate-800">{c.name}</p>
                      <p className="text-[10px] text-rose-500">{c.daysSinceLastOrder}d since last order</p>
                    </div>
                    <span className="text-xs font-black text-slate-700">₹{(c.totalSpent || 0).toLocaleString()}</span>
                  </div>
                ))}
              </div>

              {/* Slow Moving Stock */}
              <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4">
                <h3 className="font-black text-amber-800 text-xs mb-3 flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5" /> Clearance Candidates
                  <span className="ml-auto text-[10px] text-amber-600">High stock, low sales</span>
                </h3>
                {slowMoving.length === 0 ? (
                  <p className="text-[11px] text-amber-400 italic">No slow-moving stock 🎉</p>
                ) : slowMoving.slice(0, 3).map((p, i) => (
                  <div key={i} className="flex items-center justify-between py-1.5 border-b border-amber-100 last:border-none">
                    <div>
                      <p className="text-xs font-bold text-slate-800 truncate max-w-[140px]">{p.name}</p>
                      <p className="text-[10px] text-amber-600">{p.soldLast30Days || 0} sold last 30d</p>
                    </div>
                    <span className="text-xs font-black text-amber-700">{p.stock} in stock</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Admin Analytics Observations / Notes (DB Persisted) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-600" />
                Admin Analytics Notes &amp; Action Comments
              </h3>
              <div className="flex flex-wrap gap-1">
                {['ALL', 'GENERAL', 'REVENUE', 'PRODUCTS', 'CUSTOMERS', 'INVENTORY'].map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCommentFilter(cat)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors cursor-pointer ${
                      commentFilter === cat ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {commentError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-1.5 font-semibold">{commentError}</p>
            )}

            <form onSubmit={handleSaveNote} className="flex flex-col sm:flex-row gap-2">
              <select
                value={noteCategory}
                onChange={(e) => setNoteCategory(e.target.value)}
                className="px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 text-slate-700 cursor-pointer"
              >
                <option value="GENERAL">General</option>
                <option value="REVENUE">Revenue</option>
                <option value="PRODUCTS">Products</option>
                <option value="CUSTOMERS">Customers</option>
                <option value="INVENTORY">Inventory</option>
              </select>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Log a cross-device analytics observation or promotional action item..."
                className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={commentSaving || !noteInput.trim()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                {commentSaving ? 'Saving...' : 'Add Comment'}
              </button>
            </form>

            {adminNotes.filter(n => commentFilter === 'ALL' || (n.category || 'GENERAL') === commentFilter).length > 0 ? (
              <div className="space-y-2 pt-1 max-h-72 overflow-y-auto pr-1">
                {adminNotes
                  .filter(n => commentFilter === 'ALL' || (n.category || 'GENERAL') === commentFilter)
                  .map(note => {
                    const cid = note.id || note._id;
                    return (
                      <div key={cid} className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-2 text-xs">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100 text-[10px] font-black">
                              <Tag className="w-2.5 h-2.5" />
                              {note.category || 'GENERAL'}
                            </span>
                            <span className="text-[10px] font-bold text-slate-600">{note.authorName || 'Admin'}</span>
                            <span className="text-[10px] text-slate-400">
                              {new Date(note.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="text-slate-700 font-medium break-words">{note.text}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(cid)}
                          title="Delete Comment"
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400 italic pt-1">No comments logged yet for this category.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
