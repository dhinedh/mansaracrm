// src/pages/admin/EcomReportsPage.jsx
// E-Commerce Sales Reports — detailed accounting, GST/shipping/payment/city breakdowns & CSV exports
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import {
  BarChart3, Download, RefreshCw, TrendingUp,
  ShoppingCart, Users, IndianRupee, Package,
  Calendar, Search, ChevronDown, ChevronUp, MapPin, CreditCard
} from 'lucide-react';

const downloadCsv = (headers, rows, fileName) => {
  const csvBody = [headers.join(','), ...rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export default function EcomReportsPage() {
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('orders'); // orders | daily | products | customers
  const [timeRange, setTimeRange] = useState('365');
  const [stats, setStats] = useState({ totalRevenue: 0, totalOrders: 0, avgOrderValue: 0, totalCustomers: 0 });
  const [orders, setOrders] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [topCustomers, setTopCustomers] = useState([]);
  const [salesData, setSalesData] = useState([]);

  // Detailed filters & expandable row
  const [orderSearch, setOrderSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [expandedOrderId, setExpandedOrderId] = useState(null);

  useEffect(() => { fetchAll(); }, [timeRange]);

  const fetchAll = async () => {
    setLoading(true);
    const periodParam = timeRange === 'all' ? 'all' : `${timeRange}days`;
    try {
      const [statsRes, ordersRes, prodRes, custRes, salesRes] = await Promise.all([
        axios.get(`/stats?period=${periodParam}`).catch(() => ({ data: {} })),
        axios.get(`/ecom/orders?period=${periodParam}&limit=500`).catch(() => ({ data: { orders: [] } })),
        axios.get(`/stats/products?limit=25&period=${periodParam}`).catch(() => ({ data: [] })),
        axios.get(`/stats/customers?limit=25&period=${periodParam}`).catch(() => ({ data: [] })),
        axios.get(`/stats/sales?period=${timeRange === 'all' ? '365days' : periodParam}`).catch(() => ({ data: [] })),
      ]);

      const statsData = statsRes.data || {};
      const ordersData = ordersRes.data || {};
      const prodData = prodRes.data || [];
      const custData = custRes.data || [];
      const salesD = salesRes.data || [];

      setStats({
        totalRevenue: statsData.totalRevenue || 0,
        totalOrders: statsData.totalOrders || 0,
        avgOrderValue: statsData.totalOrders > 0 ? Math.round(statsData.totalRevenue / statsData.totalOrders) : 0,
        totalCustomers: statsData.totalCustomers || 0,
      });
      setOrders(ordersData.orders || ordersData.data || (Array.isArray(ordersData) ? ordersData : []));
      setTopProducts(Array.isArray(prodData) ? prodData : []);
      setTopCustomers(Array.isArray(custData) ? custData : []);
      setSalesData(Array.isArray(salesD) ? salesD : []);
    } catch (err) {
      console.error('EcomReports fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  const resolveOrderCustomerName = (o) =>
    o.user?.name ||
    o.shippingAddress?.name ||
    [o.deliveryAddress?.firstName, o.deliveryAddress?.lastName].filter(Boolean).join(' ') ||
    'Guest';

  const resolveOrderPhone = (o) => o.deliveryAddress?.phone || o.shippingAddress?.phone || o.user?.phone || '';
  const resolveOrderCity = (o) => o.deliveryAddress?.city || o.shippingAddress?.city || '';
  const resolveOrderState = (o) => o.deliveryAddress?.state || o.shippingAddress?.state || '';
  const resolveOrderPincode = (o) => o.deliveryAddress?.zip || o.deliveryAddress?.pincode || o.shippingAddress?.pincode || '';
  const resolveOrderStatus = (o) => o.orderStatus || o.status || 'Ordered';
  const resolveOrderTotal = (o) => Number(o.totalAmount ?? o.total ?? 0);
  const resolvePaymentMethod = (o) => String(o.paymentMethod || 'ONLINE').toUpperCase();

  const accountingMetrics = useMemo(() => {
    let grossRevenue = 0;
    let cancelledCount = 0;
    let cancelledValue = 0;
    let totalShipping = 0;
    let totalDiscount = 0;
    let totalUnitsSold = 0;
    const byStatus = {};
    const byPayment = {};
    const byCity = {};
    const byDay = {};

    orders.forEach(o => {
      const status = resolveOrderStatus(o);
      const amt = resolveOrderTotal(o);
      const pay = resolvePaymentMethod(o);
      const ship = Number(o.shippingCharge ?? o.shippingCost ?? 0);
      const disc = Number(o.discountAmount ?? o.discount ?? 0);
      const isCancelled = status.toLowerCase() === 'cancelled';

      if (isCancelled) {
        cancelledCount += 1;
        cancelledValue += amt;
      } else {
        grossRevenue += amt;
        totalShipping += ship;
        totalDiscount += disc;
        (o.items || []).forEach(it => { totalUnitsSold += Number(it.quantity || 0); });
      }

      if (!byStatus[status]) byStatus[status] = { status, count: 0, amount: 0 };
      byStatus[status].count += 1;
      byStatus[status].amount += amt;

      if (!byPayment[pay]) byPayment[pay] = { method: pay, count: 0, amount: 0 };
      byPayment[pay].count += 1;
      if (!isCancelled) byPayment[pay].amount += amt;

      const cityLabel = [resolveOrderCity(o), resolveOrderState(o)].filter(Boolean).join(', ') || 'Unspecified';
      if (!byCity[cityLabel]) byCity[cityLabel] = { location: cityLabel, count: 0, revenue: 0 };
      byCity[cityLabel].count += 1;
      if (!isCancelled) byCity[cityLabel].revenue += amt;

      const dateKey = o.createdAt ? new Date(o.createdAt).toISOString().slice(0, 10) : 'Unknown';
      if (!byDay[dateKey]) byDay[dateKey] = { date: dateKey, ordersCount: 0, revenue: 0 };
      if (!isCancelled) {
        byDay[dateKey].ordersCount += 1;
        byDay[dateKey].revenue += amt;
      }
    });

    const dailyRows = Object.values(byDay).length > 0
      ? Object.values(byDay).sort((a, b) => b.date.localeCompare(a.date))
      : salesData.map(d => ({
          date: d._id || d.date,
          ordersCount: d.ordersCount || 0,
          revenue: d.totalSales || d.total || 0
        })).sort((a, b) => String(b.date).localeCompare(String(a.date)));

    return {
      grossRevenue,
      cancelledCount,
      cancelledValue,
      totalShipping,
      totalDiscount,
      totalUnitsSold,
      statusList: Object.values(byStatus).sort((a, b) => b.count - a.count),
      paymentList: Object.values(byPayment).sort((a, b) => b.amount - a.amount),
      cityList: Object.values(byCity).sort((a, b) => b.revenue - a.revenue),
      dailyRows
    };
  }, [orders, salesData]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter(o => {
      const status = resolveOrderStatus(o);
      const pay = resolvePaymentMethod(o);
      if (statusFilter !== 'ALL' && status.toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (paymentFilter !== 'ALL' && pay !== paymentFilter) return false;
      if (!q) return true;
      const orderId = String(o.orderId || o._id || o.id || '').toLowerCase();
      const cust = resolveOrderCustomerName(o).toLowerCase();
      const phone = resolveOrderPhone(o).toLowerCase();
      const city = resolveOrderCity(o).toLowerCase();
      return orderId.includes(q) || cust.includes(q) || phone.includes(q) || city.includes(q);
    });
  }, [orders, orderSearch, statusFilter, paymentFilter]);

  const exportOrders = () => {
    const h = ['Date', 'Order ID', 'Customer', 'Phone', 'Email', 'City', 'State', 'Pincode', 'Items Count', 'Items Summary', 'Shipping (₹)', 'Discount (₹)', 'Total (₹)', 'Status', 'Payment'];
    const rows = filteredOrders.map(o => [
      new Date(o.createdAt || o.date).toLocaleDateString('en-IN'),
      o.orderId || o._id || o.id,
      resolveOrderCustomerName(o),
      resolveOrderPhone(o) || '—',
      o.user?.email || '—',
      resolveOrderCity(o) || '—',
      resolveOrderState(o) || '—',
      resolveOrderPincode(o) || '—',
      o.items?.length || 0,
      (o.items || []).map(it => `${it.name || 'Item'} x${it.quantity || 1}`).join(' | '),
      o.shippingCharge ?? o.shippingCost ?? 0,
      o.discountAmount ?? o.discount ?? 0,
      resolveOrderTotal(o),
      resolveOrderStatus(o),
      resolvePaymentMethod(o),
    ]);
    downloadCsv(h, rows, 'ecom_orders_detailed');
  };

  const exportDailySales = () => {
    const h = ['Date', 'Orders Count', 'Gross Revenue (₹)', 'Avg Order Value (₹)'];
    const rows = accountingMetrics.dailyRows.map(d => [
      d.date,
      d.ordersCount,
      d.revenue,
      d.ordersCount > 0 ? Math.round(d.revenue / d.ordersCount) : 0
    ]);
    downloadCsv(h, rows, 'ecom_daily_sales');
  };

  const exportTopProducts = () => {
    const h = ['Product Name', 'Units Sold', 'Revenue (₹)', 'Avg Selling Price (₹)'];
    const rows = topProducts.map(p => {
      const units = p.totalSold || p.sold || 0;
      const rev = p.revenue || 0;
      return [p.name, units, rev, units > 0 ? Math.round(rev / units) : 0];
    });
    downloadCsv(h, rows, 'ecom_top_products');
  };

  const exportCustomersAndCities = () => {
    const h = ['Location (City/State)', 'Orders Count', 'Gross Revenue (₹)'];
    const rows = accountingMetrics.cityList.map(c => [c.location, c.count, c.revenue]);
    downloadCsv(h, rows, 'ecom_city_breakdown');
  };

  const statCards = [
    { label: 'Total Revenue', value: `₹${(stats.totalRevenue || accountingMetrics.grossRevenue).toLocaleString('en-IN')}`, sub: `Shipping: ₹${accountingMetrics.totalShipping.toLocaleString('en-IN')}`, icon: IndianRupee, color: 'emerald' },
    { label: 'Total Orders', value: stats.totalOrders || orders.length, sub: `${accountingMetrics.totalUnitsSold} units sold`, icon: ShoppingCart, color: 'blue' },
    { label: 'Avg. Order Value', value: `₹${stats.avgOrderValue.toLocaleString('en-IN')}`, sub: `Discounts: ₹${accountingMetrics.totalDiscount.toLocaleString('en-IN')}`, icon: TrendingUp, color: 'purple' },
    { label: 'Cancelled / Void', value: accountingMetrics.cancelledCount, sub: `₹${accountingMetrics.cancelledValue.toLocaleString('en-IN')} voided`, icon: Users, color: 'orange' },
  ];

  const colorMap = {
    emerald: 'bg-emerald-50 text-emerald-600',
    blue: 'bg-blue-50 text-blue-600',
    purple: 'bg-purple-50 text-purple-600',
    orange: 'bg-orange-50 text-orange-600',
  };

  const statusColors = {
    delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    processing: 'bg-blue-50 text-blue-700 border-blue-200',
    shipped: 'bg-purple-50 text-purple-700 border-purple-200',
    cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
    ordered: 'bg-amber-50 text-amber-700 border-amber-200',
    pending: 'bg-amber-50 text-amber-700 border-amber-200',
    closed: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-600" />
            E-Commerce Reports &amp; Accounting Ledger
          </h2>
          <p className="text-slate-500 text-xs mt-0.5">
            Order-level line items, payment/city splits &amp; CSV exports. For visual trends &amp; Admin notes open{' '}
            <Link to="/admin/ecom/analytics" className="text-blue-600 font-bold hover:underline">E-Commerce Analytics →</Link>
          </p>
        </div>
        <div className="flex gap-2 items-center">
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
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-20">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {statCards.map(card => {
              const Icon = card.icon;
              return (
                <div key={card.label} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex items-center gap-3 sm:gap-4 shadow-sm">
                  <div className={`p-2.5 sm:p-3 rounded-xl ${colorMap[card.color]} shrink-0`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">{card.label}</p>
                    <p className="text-base sm:text-lg font-black text-slate-800">{card.value}</p>
                    <p className="text-[10px] text-slate-500 font-medium truncate">{card.sub}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Interactive Status & Payment Breakdown Pills */}
          {orders.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Filter by Order Status</p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setStatusFilter('ALL'); setActiveTab('orders'); }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                      statusFilter === 'ALL' ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    All ({orders.length})
                  </button>
                  {accountingMetrics.statusList.map(st => (
                    <button
                      key={st.status}
                      type="button"
                      onClick={() => { setStatusFilter(st.status); setActiveTab('orders'); }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-all ${
                        statusFilter.toLowerCase() === st.status.toLowerCase()
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {st.status} ({st.count}) • ₹{st.amount.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <CreditCard className="w-3 h-3" /> Filter by Payment Mode
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setPaymentFilter('ALL'); setActiveTab('orders'); }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                      paymentFilter === 'ALL' ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    All Modes
                  </button>
                  {accountingMetrics.paymentList.map(pm => (
                    <button
                      key={pm.method}
                      type="button"
                      onClick={() => { setPaymentFilter(pm.method); setActiveTab('orders'); }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-all ${
                        paymentFilter === pm.method
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {pm.method} ({pm.count}) • ₹{pm.amount.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className="flex overflow-x-auto border-b border-slate-200 gap-1">
            {[
              { id: 'orders', label: `Orders (${filteredOrders.length})`, icon: ShoppingCart },
              { id: 'daily', label: 'Daily Sales Log', icon: Calendar },
              { id: 'products', label: 'Top Products', icon: Package },
              { id: 'customers', label: 'Customers & Cities', icon: Users },
            ].map(t => {
              const Icon = t.icon;
              return (
                <button key={t.id} onClick={() => setActiveTab(t.id)}
                  className={`flex items-center gap-1.5 px-4 sm:px-5 py-3 text-xs font-bold border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                    activeTab === t.id
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}>
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Orders Tab */}
          {activeTab === 'orders' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={e => setOrderSearch(e.target.value)}
                      placeholder="Search Order ID, customer, phone, city..."
                      className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  {(statusFilter !== 'ALL' || paymentFilter !== 'ALL' || orderSearch) && (
                    <button
                      type="button"
                      onClick={() => { setStatusFilter('ALL'); setPaymentFilter('ALL'); setOrderSearch(''); }}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-[11px] font-bold cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
                <button onClick={exportOrders}
                  className="inline-flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-1.5 rounded-xl text-[11px] transition-all cursor-pointer">
                  <Download className="w-3.5 h-3.5" /> Export Detailed CSV
                </button>
              </div>

              {/* Mobile Card View */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredOrders.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400 italic">No matching orders found</p>
                ) : filteredOrders.slice(0, 60).map(o => {
                  const oidKey = o._id || o.id || o.orderId;
                  const statusText = resolveOrderStatus(o);
                  const sc = statusColors[statusText.toLowerCase()] || 'bg-slate-100 text-slate-600 border-slate-200';
                  const orderCode = o.orderId || `#${String(oidKey || '').slice(-8).toUpperCase()}`;
                  const isOpen = expandedOrderId === oidKey;
                  return (
                    <div key={`mob-${oidKey}`} className="p-4 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-slate-700">{orderCode}</span>
                          <p className="font-black text-slate-800 text-sm">{resolveOrderCustomerName(o)}</p>
                          <p className="text-[11px] text-slate-400">
                            {new Date(o.createdAt || o.date).toLocaleDateString('en-IN')} • {resolveOrderCity(o) || '—'}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="font-black text-slate-900 text-sm block">₹{resolveOrderTotal(o).toLocaleString('en-IN')}</span>
                          <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-black border uppercase ${sc}`}>{statusText}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedOrderId(isOpen ? null : oidKey)}
                        className="text-[11px] font-bold text-blue-600 flex items-center gap-1 cursor-pointer"
                      >
                        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        <span>{isOpen ? 'Hide' : 'View'} {o.items?.length || 0} Item(s) &amp; Address</span>
                      </button>
                      {isOpen && (
                        <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-1.5 text-[11px]">
                          {(o.items || []).map((it, idx) => (
                            <div key={idx} className="flex justify-between">
                              <span className="font-semibold text-slate-700">{it.name} × {it.quantity}</span>
                              <span className="font-bold text-slate-800">₹{((it.price || 0) * (it.quantity || 1)).toLocaleString('en-IN')}</span>
                            </div>
                          ))}
                          <p className="text-slate-500 pt-1 border-t border-slate-200">
                            Phone: {resolveOrderPhone(o) || '—'} | City: {resolveOrderCity(o) || '—'} {resolveOrderPincode(o)}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-bold text-slate-500 uppercase">
                      <th className="p-3 px-4">Date</th>
                      <th className="p-3">Order ID</th>
                      <th className="p-3">Customer / City</th>
                      <th className="p-3 text-center">Items</th>
                      <th className="p-3 text-right">Total</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-center">Payment</th>
                      <th className="p-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
                    {filteredOrders.length === 0 ? (
                      <tr><td colSpan="8" className="p-8 text-center text-slate-400 italic">No matching orders found</td></tr>
                    ) : (
                      filteredOrders.slice(0, 100).map(o => {
                        const oidKey = o._id || o.id || o.orderId;
                        const statusText = resolveOrderStatus(o);
                        const sc = statusColors[statusText.toLowerCase()] || 'bg-slate-100 text-slate-600 border-slate-200';
                        const orderCode = o.orderId || `#${String(oidKey || '').slice(-8).toUpperCase()}`;
                        const isOpen = expandedOrderId === oidKey;
                        return (
                          <React.Fragment key={oidKey}>
                            <tr className="hover:bg-slate-50/50">
                              <td className="p-3 px-4 text-slate-400 whitespace-nowrap">{new Date(o.createdAt || o.date).toLocaleDateString('en-IN')}</td>
                              <td className="p-3 font-mono text-[11px] text-slate-600">{orderCode}</td>
                              <td className="p-3">
                                <p className="font-bold text-slate-800">{resolveOrderCustomerName(o)}</p>
                                <p className="text-[10px] text-slate-400">
                                  {[resolveOrderCity(o), resolveOrderState(o), resolveOrderPhone(o)].filter(Boolean).join(' • ') || (o.user?.email || '—')}
                                </p>
                              </td>
                              <td className="p-3 text-center font-bold">{o.items?.length || 0}</td>
                              <td className="p-3 text-right font-black text-slate-800">₹{resolveOrderTotal(o).toLocaleString('en-IN')}</td>
                              <td className="p-3 text-center">
                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${sc}`}>{statusText}</span>
                              </td>
                              <td className="p-3 text-center text-slate-500 font-bold text-[10px]">{resolvePaymentMethod(o)}</td>
                              <td className="p-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => setExpandedOrderId(isOpen ? null : oidKey)}
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] cursor-pointer"
                                >
                                  {isOpen ? 'Hide' : 'Inspect'}
                                </button>
                              </td>
                            </tr>
                            {isOpen && (
                              <tr className="bg-slate-50/70">
                                <td colSpan="8" className="p-4 border-t border-slate-100">
                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[11px]">
                                    <div className="md:col-span-2 space-y-1.5">
                                      <p className="font-black text-slate-500 uppercase text-[10px]">Order Line Items</p>
                                      {(o.items || []).map((it, idx) => (
                                        <div key={idx} className="flex justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                                          <span className="font-semibold text-slate-800">{it.name || 'Product'} × {it.quantity || 1}</span>
                                          <span className="font-bold text-slate-800">₹{((it.price || 0) * (it.quantity || 1)).toLocaleString('en-IN')}</span>
                                        </div>
                                      ))}
                                    </div>
                                    <div className="bg-white p-3 rounded-xl border border-slate-100 space-y-1">
                                      <p className="font-black text-slate-500 uppercase text-[10px]">Delivery &amp; Charges</p>
                                      <p><span className="text-slate-400">Address:</span> {o.deliveryAddress?.street || o.shippingAddress?.street || '—'}</p>
                                      <p><span className="text-slate-400">City/State:</span> {[resolveOrderCity(o), resolveOrderState(o), resolveOrderPincode(o)].filter(Boolean).join(', ') || '—'}</p>
                                      <p><span className="text-slate-400">Shipping:</span> ₹{o.shippingCharge ?? o.shippingCost ?? 0} | <span className="text-slate-400">Discount:</span> ₹{o.discountAmount ?? o.discount ?? 0}</p>
                                      <p><span className="text-slate-400">Payment Ref:</span> {o.razorpayPaymentId || o.paymentStatus || '—'}</p>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Daily Sales Log Tab */}
          {activeTab === 'daily' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                <span className="font-bold text-slate-800 text-xs">Day-wise E-Commerce Revenue ({accountingMetrics.dailyRows.length} Days)</span>
                <button onClick={exportDailySales}
                  className="inline-flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-1.5 rounded-xl text-[11px] cursor-pointer">
                  <Download className="w-3.5 h-3.5" /> Export Daily CSV
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-bold text-slate-500 uppercase">
                      <th className="p-3 px-4">Date</th>
                      <th className="p-3 text-center">Orders Count</th>
                      <th className="p-3 text-right">Gross Revenue</th>
                      <th className="p-3 text-right">Avg. Order Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {accountingMetrics.dailyRows.length === 0 ? (
                      <tr><td colSpan="4" className="p-8 text-center text-slate-400 italic">No daily sales records yet</td></tr>
                    ) : accountingMetrics.dailyRows.map(d => (
                      <tr key={d.date} className="hover:bg-slate-50/50">
                        <td className="p-3 px-4 font-mono font-bold text-slate-700">{d.date}</td>
                        <td className="p-3 text-center font-bold">{d.ordersCount}</td>
                        <td className="p-3 text-right font-black text-emerald-700">₹{Number(d.revenue || 0).toLocaleString('en-IN')}</td>
                        <td className="p-3 text-right text-slate-600">
                          ₹{(d.ordersCount > 0 ? Math.round(d.revenue / d.ordersCount) : 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Top Products Tab */}
          {activeTab === 'products' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                <span className="font-bold text-slate-800 text-xs">Top Selling Products ({topProducts.length})</span>
                <button onClick={exportTopProducts}
                  className="inline-flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-1.5 rounded-xl text-[11px] cursor-pointer">
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {topProducts.length === 0 ? (
                  <p className="p-8 text-center text-slate-400 text-xs italic">No product data available</p>
                ) : topProducts.map((p, i) => {
                  const units = p.totalSold || p.sold || 0;
                  const rev = p.revenue || 0;
                  return (
                    <div key={i} className="flex items-center gap-4 p-4 hover:bg-slate-50/50">
                      <span className="text-slate-400 font-black text-sm w-6 text-center">#{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-slate-800 text-xs truncate">{p.name}</p>
                        <p className="text-[10px] text-slate-400">
                          {units} units sold • Avg ₹{units > 0 ? Math.round(rev / units).toLocaleString('en-IN') : 0}/unit
                        </p>
                      </div>
                      <span className="font-black text-slate-800 text-sm">₹{rev.toLocaleString('en-IN')}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Customers & City Breakdown Tab */}
          {activeTab === 'customers' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                  <span className="font-bold text-slate-800 text-xs">Top Spending Customers</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {topCustomers.length === 0 ? (
                    <p className="p-8 text-center text-slate-400 text-xs italic">No customer data available</p>
                  ) : topCustomers.map((c, i) => (
                    <div key={i} className="flex items-center gap-3 p-4 hover:bg-slate-50/50">
                      <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-black flex items-center justify-center text-xs flex-shrink-0">
                        {(c.name || 'U').charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-slate-800 text-xs truncate">{c.name}</p>
                        <p className="text-[10px] text-slate-400">{c.totalOrders || 0} orders</p>
                      </div>
                      <span className="font-black text-slate-800 text-xs">₹{(c.totalSpent || 0).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                  <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-blue-600" /> City / State Revenue Breakdown
                  </span>
                  <button onClick={exportCustomersAndCities}
                    className="inline-flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-1.5 rounded-xl text-[10px] cursor-pointer">
                    <Download className="w-3 h-3" /> Export CSV
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {accountingMetrics.cityList.length === 0 ? (
                    <p className="p-8 text-center text-slate-400 text-xs italic">No geographic order data yet</p>
                  ) : accountingMetrics.cityList.slice(0, 15).map((city, i) => (
                    <div key={i} className="flex items-center justify-between p-4 text-xs hover:bg-slate-50/50">
                      <div>
                        <p className="font-bold text-slate-800">{city.location}</p>
                        <p className="text-[10px] text-slate-400">{city.count} orders</p>
                      </div>
                      <span className="font-black text-emerald-700">₹{city.revenue.toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
