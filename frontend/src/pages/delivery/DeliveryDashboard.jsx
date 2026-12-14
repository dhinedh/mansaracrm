// src/pages/delivery/DeliveryDashboard.jsx
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Truck,
  Package,
  Clock,
  CheckCircle2,
  RotateCcw,
  Bell,
  CalendarDays,
  History,
  ArrowRight
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

export default function DeliveryDashboard() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const isSales = user?.role === 'SALESPERSON';
  const basePath = isSales ? '/sales' : '/delivery';
  const historyPath = isSales ? '/sales/delivery-history' : '/delivery/history';
  const [dispatches, setDispatches] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [returnsList, setReturnsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [claimingId, setClaimingId] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    fetchOverview();
  }, []);

  const fetchOverview = async () => {
    setLoading(true);
    try {
      const [dspRes, notifRes, retRes] = await Promise.all([
        axios.get('/dispatches').catch(() => ({ data: { data: [] } })),
        axios.get('/notifications').catch(() => ({ data: { data: [] } })),
        axios.get('/returns').catch(() => ({ data: { data: [] } }))
      ]);
      setDispatches(dspRes.data?.data || []);
      setNotifications((notifRes.data?.data || []).slice(0, 5));
      setReturnsList(retRes.data?.data || []);
    } finally {
      setLoading(false);
    }
  };

  const myUid = String(user?.id || user?._id || '');

  const handleClaimDispatch = async (dspId, dispatchNo) => {
    setClaimingId(dspId);
    setToast('');
    try {
      const res = await axios.post(`/dispatches/${dspId}/claim`);
      setToast(res.data?.message || `Claimed ${dispatchNo} successfully!`);
      await fetchOverview();
    } catch (err) {
      setToast(err.response?.data?.message || 'Could not claim dispatch');
    } finally {
      setClaimingId('');
    }
  };

  const todayStr = new Date().toISOString().split('T')[0];

  const unclaimedDispatches = dispatches.filter(d => d.status === 'PENDING_ASSIGNMENT' && !d.assignedEmployeeId);
  const myDispatches = isSales
    ? dispatches.filter(d => {
        const empId = String(d.assignedEmployeeId?._id || d.assignedEmployeeId || '');
        const spId = String(d.salespersonId?._id || d.salespersonId || '');
        return empId === myUid || (!d.assignedEmployeeId && spId === myUid && d.status !== 'PENDING_ASSIGNMENT');
      })
    : dispatches;

  const todaysDeliveries = myDispatches.filter(d => {
    const sched = d.scheduledDeliveryDate ? new Date(d.scheduledDeliveryDate).toISOString().split('T')[0] : '';
    return sched === todayStr && !['DELIVERED', 'RECONCILED', 'CANCELLED'].includes(d.status);
  });

  const upcomingDeliveries = myDispatches.filter(d => {
    const sched = d.scheduledDeliveryDate ? new Date(d.scheduledDeliveryDate).toISOString().split('T')[0] : '';
    return sched > todayStr && !['DELIVERED', 'RECONCILED', 'CANCELLED'].includes(d.status);
  });

  const newDispatches = myDispatches.filter(d => d.status === 'ASSIGNED');
  const pendingPickup = myDispatches.filter(d => ['ASSIGNED', 'STOCK_ALLOCATED', 'STOCK_CONFIRMED'].includes(d.status));
  const outForDelivery = myDispatches.filter(d => d.status === 'OUT_FOR_DELIVERY');
  const completedDeliveries = myDispatches.filter(d => ['DELIVERED', 'RECONCILED'].includes(d.status));
  const pendingReturns = returnsList.filter(r => r.status === 'PENDING' || r.verificationStatus === 'PENDING_INSPECTION');

  const sourceList = statusFilter === 'PENDING_ASSIGNMENT' ? unclaimedDispatches : myDispatches;
  const filteredDispatches = sourceList.filter(d => {
    if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
    if (dateFilter) {
      const sched = d.scheduledDeliveryDate ? new Date(d.scheduledDeliveryDate).toISOString().split('T')[0] : '';
      if (sched !== dateFilter) return false;
    }
    return true;
  });

  const kpiCards = [
    { label: 'Today', count: todaysDeliveries.length, icon: CalendarDays, color: 'text-rose-600', bg: 'bg-rose-50', filter: 'ALL' },
    { label: 'Pickup', count: pendingPickup.length, icon: Package, color: 'text-amber-600', bg: 'bg-amber-50', filter: 'ASSIGNED' },
    { label: 'In Transit', count: outForDelivery.length, icon: Truck, color: 'text-blue-600', bg: 'bg-blue-50', filter: 'OUT_FOR_DELIVERY' },
    { label: 'Delivered', count: completedDeliveries.length, icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', filter: 'DELIVERED' }
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Greeting Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-rose-600">
            {user?.employeeId || (isSales ? 'SALES EXECUTIVE' : 'DELIVERY')}
          </span>
          <h1 className="text-base sm:text-lg font-black text-slate-900">
            {isSales ? `Deliveries & Dispatches — ${user?.name || 'Sales Officer'}` : `Hello, ${user?.name || 'Delivery Partner'}`}
          </h1>
          <p className="text-[11px] text-slate-500">
            {isSales ? `${unclaimedDispatches.length} open to claim • ` : ''}{newDispatches.length} new • {upcomingDeliveries.length} upcoming • {pendingReturns.length} pending returns
          </p>
        </div>
        <button
          type="button"
          onClick={fetchOverview}
          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer shrink-0"
        >
          Refresh
        </button>
      </div>

      {toast && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
          {toast}
        </div>
      )}

      {/* Open Invoice Dispatches Available to Claim (Sales Executives) */}
      {isSales && unclaimedDispatches.length > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 space-y-2.5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-amber-600" />
              <span>Open Invoices Ready to Claim ({unclaimedDispatches.length})</span>
            </h2>
            <span className="text-[10px] font-bold text-amber-800">Any executive can take delivery</span>
          </div>
          <div className="space-y-2">
            {unclaimedDispatches.map((dsp) => (
              <div key={dsp.id || dsp._id} className="bg-white border border-amber-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-black text-rose-600">{dsp.dispatchNo}</span>
                    <span className="font-mono text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">Inv: {dsp.invoiceNo}</span>
                    <span className="text-[10px] font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">{dsp.totalCartons || 0} CTN</span>
                  </div>
                  <p className="font-bold text-slate-900 text-xs sm:text-sm truncate mt-0.5">{dsp.shopName || dsp.customerName}</p>
                  <p className="text-[11px] text-slate-500 truncate">{dsp.deliveryAddress || 'Address on invoice'}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={claimingId === (dsp.id || dsp._id)}
                    onClick={() => handleClaimDispatch(dsp.id || dsp._id, dsp.dispatchNo)}
                    className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                  >
                    {claimingId === (dsp.id || dsp._id) ? 'Claiming...' : 'Take Responsibility'}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`${basePath}/dispatches/${dsp.id || dsp._id}`)}
                    className="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs cursor-pointer"
                  >
                    View
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4 Single-Row KPI Square Tiles */}
      <div className="grid grid-cols-4 gap-2 sm:gap-4">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.label}
              type="button"
              onClick={() => setStatusFilter(c.filter)}
              className="bg-white border border-slate-200 rounded-xl sm:rounded-2xl p-2 sm:p-4 flex flex-col items-center justify-center text-center aspect-square sm:aspect-auto cursor-pointer hover:border-rose-300 shadow-xs"
            >
              <div className={`p-1.5 sm:p-2.5 rounded-lg ${c.bg} mb-1`}>
                <Icon className={`w-4 h-4 sm:w-5 sm:h-5 ${c.color}`} />
              </div>
              <span className="text-[9px] sm:text-[11px] font-black uppercase text-slate-400 truncate w-full">{c.label}</span>
              <strong className="text-sm sm:text-xl font-black text-slate-900">{loading ? '-' : c.count}</strong>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center gap-2.5">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="flex-1 min-w-[140px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700"
        >
          <option value="ALL">All Assigned ({myDispatches.length})</option>
          {isSales && <option value="PENDING_ASSIGNMENT">Open to Claim ({unclaimedDispatches.length})</option>}
          <option value="ASSIGNED">Pending Pickup / New ({newDispatches.length})</option>
          <option value="STOCK_ALLOCATED">Stock Allocated</option>
          <option value="STOCK_CONFIRMED">Stock Confirmed</option>
          <option value="OUT_FOR_DELIVERY">Out for Delivery ({outForDelivery.length})</option>
          <option value="DELIVERED">Delivered ({completedDeliveries.length})</option>
        </select>
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700"
        />
        {(statusFilter !== 'ALL' || dateFilter) && (
          <button
            type="button"
            onClick={() => { setStatusFilter('ALL'); setDateFilter(''); }}
            className="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>

      {/* Assigned Dispatches Queue */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
            <Truck className="w-4 h-4 text-rose-600" />
            <span>Assigned Dispatches</span>
          </h2>
          <Link to={historyPath} className="text-[11px] font-bold text-rose-600 inline-flex items-center gap-1">
            <History className="w-3.5 h-3.5" />
            <span>History</span>
          </Link>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-400 font-semibold">Loading assigned deliveries...</div>
        ) : filteredDispatches.length === 0 ? (
          <div className="py-8 text-center space-y-1">
            <p className="text-xs font-bold text-slate-600">No dispatches assigned yet</p>
            <p className="text-[11px] text-slate-400">New assignments from Admin will appear here immediately.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredDispatches.map((dsp) => (
              <button
                key={dsp.id || dsp._id}
                type="button"
                onClick={() => navigate(`${basePath}/dispatches/${dsp.id || dsp._id}`)}
                className="w-full text-left p-3.5 rounded-xl border border-slate-200 hover:border-rose-300 bg-slate-50/50 space-y-2 cursor-pointer transition-all"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-black text-rose-600">{dsp.dispatchNo}</span>
                    <p className="font-bold text-slate-900 text-sm">{dsp.customerName || 'Customer'}</p>
                    <p className="text-[11px] text-slate-500 line-clamp-1">{dsp.deliveryAddress}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-white border border-slate-200 text-slate-700 shrink-0">
                    {dsp.status}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                  <span>
                    Delivery: {dsp.scheduledDeliveryDate ? new Date(dsp.scheduledDeliveryDate).toLocaleDateString('en-IN') : 'TBD'}
                  </span>
                  <span className="font-bold text-rose-600 inline-flex items-center gap-1">
                    Open Dispatch <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Recent Notifications & Returns Quick Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5 text-rose-600" /> Alerts
            </h3>
            <Link to={`${basePath}/notifications`} className="text-[11px] font-bold text-rose-600">View All</Link>
          </div>
          {notifications.length === 0 ? (
            <p className="text-[11px] text-slate-400 italic py-2">No recent alerts.</p>
          ) : (
            notifications.map(n => (
              <div key={n.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <p className="font-bold text-slate-800">{n.title}</p>
                <p className="text-[11px] text-slate-500 line-clamp-2">{n.message}</p>
              </div>
            ))
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5 text-amber-600" /> Pending Returns ({pendingReturns.length})
            </h3>
            <Link to={`${basePath}/returns`} className="text-[11px] font-bold text-rose-600">Open Returns</Link>
          </div>
          {pendingReturns.length === 0 ? (
            <p className="text-[11px] text-slate-400 italic py-2">No pending stock returns.</p>
          ) : (
            pendingReturns.slice(0, 4).map(r => (
              <div key={r.id || r._id} className="p-2.5 rounded-xl bg-amber-50/60 border border-amber-100 text-xs flex justify-between">
                <span className="font-bold text-slate-800">{r.returnNo}</span>
                <span className="text-[10px] font-black text-amber-700">{r.status}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
