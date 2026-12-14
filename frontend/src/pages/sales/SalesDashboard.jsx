// src/pages/sales/SalesDashboard.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  CheckCircle2, Clock, MapPin, IndianRupee, ShoppingBag, 
  TrendingUp, AlertCircle, Calendar, ArrowRight, RefreshCw, 
  Store, Target, Award, ChevronRight, Sparkles, Navigation, X, Check, Truck
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

export default function SalesDashboard() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [beatSession, setBeatSession] = useState(null);
  const [dailyBeat, setDailyBeat] = useState(null);
  const [activeVisit, setActiveVisit] = useState(null);
  const [todayEvents, setTodayEvents] = useState([]);
  const [dispatchSummary, setDispatchSummary] = useState({ available: 0, myActive: 0 });

  const fetchStats = async () => {
    setLoading(true);
    try {
      const [statsRes, sessionRes, dailyRes, activeVisitRes, eventsRes, dispatchesRes] = await Promise.all([
        axios.get('/field-sales/dashboard/stats'),
        axios.get('/field-sales/beats/sessions/active').catch(() => ({ data: null })),
        axios.get('/field-sales/beats/daily').catch(() => ({ data: null })),
        axios.get('/field-sales/visits/active').catch(() => ({ data: null })),
        axios.get('/marketing/events', { params: { today: true, view: 'MY_EVENTS' } }).catch(() => ({ data: null })),
        axios.get('/dispatches').catch(() => ({ data: { data: [] } }))
      ]);
      if (statsRes.data?.success) {
        setStats(statsRes.data.data);
      }
      if (sessionRes.data?.success && sessionRes.data.hasActiveSession) {
        setBeatSession(sessionRes.data.data);
      } else {
        setBeatSession(null);
      }
      if (dailyRes.data?.success) {
        setDailyBeat(dailyRes.data.data);
      }
      if (activeVisitRes.data?.success && activeVisitRes.data.hasActiveCheckIn) {
        setActiveVisit(activeVisitRes.data.data);
      } else {
        setActiveVisit(null);
      }
      if (eventsRes.data?.success) {
        setTodayEvents(eventsRes.data.data || []);
      }
      const allDispatches = dispatchesRes?.data?.data || [];
      const myUid = String(user?.id || user?._id || '');
      const available = allDispatches.filter(d => d.status === 'PENDING_ASSIGNMENT' && !d.assignedEmployeeId).length;
      const myActive = allDispatches.filter(d => {
        const empId = String(d.assignedEmployeeId?._id || d.assignedEmployeeId || '');
        return empId === myUid && !['DELIVERED', 'RECONCILED', 'CANCELLED'].includes(d.status);
      }).length;
      setDispatchSummary({ available, myActive });
    } catch (err) {
      console.error('Error fetching dashboard stats:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const today = stats?.today || {
    totalVisits: 0,
    completedVisits: 0,
    targetVisits: 6,
    ordersValue: 0,
    collections: 0
  };

  const monthly = stats?.monthly || {
    target: 100000,
    achieved: 0,
    achievementPercent: 0,
    collections: 0,
    visitsTotal: 0
  };

  const pendingFollowUps = stats?.pendingFollowUpsCount || 0;
  const pendingMargins = stats?.pendingMarginApprovalsCount || 0;
  const beatTotalStores = beatSession?.totalStores || dailyBeat?.defaultBeat?.stores?.length || 0;
  const effectiveVisitTarget = beatTotalStores > 0 ? beatTotalStores : today.targetVisits;
  const activeVisitStoreId = activeVisit?.storeId?._id || activeVisit?.storeId || activeVisit?.store?._id || activeVisit?.store?.id;
  const activeVisitStoreName = activeVisit?.store?.name || activeVisit?.storeId?.name || 'Active Store Visit';

  return (
    <div className="space-y-2.5 sm:space-y-3">
      {/* Compact Interactive Today's Beat Bar */}
      <div className="bg-amber-50/95 border border-amber-200 px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/sales/beat')}
            className="min-w-0 flex-1 text-left group cursor-pointer"
          >
            <div className="flex items-center gap-1.5">
              <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shrink-0 border ${
                beatSession
                  ? 'bg-emerald-100 border-emerald-200 text-emerald-800'
                  : 'bg-amber-100 border-amber-300 text-amber-900'
              }`}>
                {beatSession ? 'Active Beat' : 'Step 1 • Beat'}
              </span>
              <h1 className="text-xs sm:text-sm font-black text-slate-900 tracking-tight truncate group-hover:text-amber-700 transition-colors">
                {beatSession?.beat?.name || dailyBeat?.defaultBeat?.name || "Select Today's Beat"}
              </h1>
              <ChevronRight className="w-3.5 h-3.5 text-amber-600 shrink-0 group-hover:translate-x-0.5 transition-transform" />
            </div>
            <p className="mt-0.5 text-[10px] font-semibold truncate text-slate-600">
              {beatSession ? (
                <span className="text-emerald-700 font-bold">
                  {beatSession.completedCount}/{beatSession.totalStores} Stores ({beatSession.progressPct}%)
                  {beatSession.nextPlannedStop?.store ? ` • Next: ${beatSession.nextPlannedStop.store.name}` : ''}
                </span>
              ) : (
                <span>
                  {new Date().toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' })} • Tap to choose route
                </span>
              )}
            </p>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {!beatSession ? (
              <>
                <button
                  type="button"
                  onClick={() => navigate('/sales/beat')}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-2.5 py-1.5 rounded-lg shadow-xs active:scale-95 transition-all text-[10px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span>Start Beat</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/sales/checkin')}
                  className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold px-2 py-1.5 rounded-lg active:scale-95 transition-all text-[10px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Navigation className="w-3 h-3 text-amber-600 shrink-0" />
                  <span>Check-In</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigate('/sales/checkin')}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-2.5 py-1.5 rounded-lg shadow-xs active:scale-95 transition-all text-[10px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Navigation className="w-3 h-3 shrink-0" />
                  <span>Check-In</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/sales/beat')}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-2 py-1.5 rounded-lg active:scale-95 transition-all text-[10px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <MapPin className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>Route</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={fetchStats}
              className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 transition-all cursor-pointer"
              title="Refresh Stats"
              aria-label="Refresh Stats"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Primary KPI Grid - Ultra Compact Single-Page Layout */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
        {/* Today's Visits */}
        <button
          type="button"
          onClick={() => navigate('/sales/kpi/visits')}
          className="text-left bg-white border border-slate-200 hover:border-emerald-400 active:scale-[0.99] p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl shadow-xs transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase truncate">Today's Visits</span>
            <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg border border-emerald-100 shrink-0">
              <MapPin className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg sm:text-xl font-black text-slate-900">{today.completedVisits}</span>
            <span className="text-[11px] text-slate-500">/ {effectiveVisitTarget}</span>
          </div>
          <p className="text-[9px] font-semibold text-slate-400 truncate mt-0.5">
            {beatSession ? 'Beat stores completed' : 'Daily visit goal'}
          </p>
          <div className="w-full bg-slate-200/80 h-1.5 rounded-full mt-1.5 overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, (today.completedVisits / (effectiveVisitTarget || 1)) * 100)}%` }}
            />
          </div>
        </button>

        {/* Orders & Sales Value */}
        <button
          type="button"
          onClick={() => navigate('/sales/kpi/sales')}
          className="text-left bg-white border border-slate-200 hover:border-amber-400 active:scale-[0.99] p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl shadow-xs transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase truncate">Today's Sales</span>
            <div className="p-1.5 bg-amber-50 text-amber-600 rounded-lg border border-amber-100 shrink-0">
              <ShoppingBag className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black text-slate-900 truncate">
            ₹{today.ordersValue.toLocaleString('en-IN')}
          </div>
          <p className="text-[10px] text-slate-400 truncate mt-0.5">Field order bookings</p>
        </button>

        {/* Collections */}
        <button
          type="button"
          onClick={() => navigate('/sales/kpi/collections')}
          className="text-left bg-white border border-slate-200 hover:border-cyan-400 active:scale-[0.99] p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl shadow-xs transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold text-slate-500 uppercase truncate">Collections</span>
            <div className="p-1.5 bg-cyan-50 text-cyan-600 rounded-lg border border-cyan-100 shrink-0">
              <IndianRupee className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black text-slate-900 truncate">
            ₹{today.collections.toLocaleString('en-IN')}
          </div>
          <p className="text-[10px] text-cyan-700 font-semibold truncate mt-0.5">Cash &amp; UPI today</p>
        </button>

        {/* Pending Follow-Ups & Approvals */}
        <div className="bg-white border border-slate-200 hover:border-rose-300 p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl shadow-xs transition-all flex flex-col justify-between">
          <button
            type="button"
            onClick={() => navigate('/sales/kpi/followups')}
            className="flex items-center justify-between mb-1 w-full text-left cursor-pointer"
          >
            <span className="text-[10px] font-bold text-slate-500 uppercase truncate">Pending Actions</span>
            <div className="p-1.5 bg-rose-50 text-rose-600 rounded-lg border border-rose-100 shrink-0">
              <AlertCircle className="w-3.5 h-3.5" />
            </div>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/sales/kpi/followups')}
              className="flex-1 text-left rounded-lg hover:bg-amber-50/80 transition-colors cursor-pointer"
            >
              <span className="text-base sm:text-lg font-black text-amber-600 block leading-none">{pendingFollowUps}</span>
              <span className="text-[9px] text-slate-500 font-bold">Follow-ups</span>
            </button>
            <div className="w-px h-6 bg-slate-200" />
            <button
              type="button"
              onClick={() => navigate('/sales/kpi/margins')}
              className="flex-1 text-left rounded-lg hover:bg-rose-50/80 transition-colors cursor-pointer"
            >
              <span className="text-base sm:text-lg font-black text-rose-600 block leading-none">{pendingMargins}</span>
              <span className="text-[9px] text-slate-500 font-bold">Margins</span>
            </button>
          </div>
        </div>
      </div>

      {/* Slim Monthly Sales Target Bar */}
      <div className="bg-white border border-slate-200 px-3 py-2.5 sm:px-3.5 sm:py-2.5 rounded-xl sm:rounded-2xl shadow-xs space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Target className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <h3 className="text-[11px] sm:text-xs font-black text-slate-900 truncate">Monthly Sales Target</h3>
          </div>
          <div className="text-right shrink-0 flex items-baseline gap-1.5">
            <span className="text-[10px] font-semibold text-slate-500">
              ₹{monthly.achieved.toLocaleString('en-IN')} / ₹{monthly.target.toLocaleString('en-IN')}
            </span>
            <span className="text-xs font-black text-emerald-600">{monthly.achievementPercent}%</span>
          </div>
        </div>
        <div className="w-full bg-slate-200/80 h-2 rounded-full overflow-hidden">
          <div
            className="bg-gradient-to-r from-amber-500 to-emerald-500 h-full rounded-full transition-all duration-700"
            style={{ width: `${Math.min(100, monthly.achievementPercent)}%` }}
          />
        </div>
      </div>

      {/* Today's Assigned Marketing Events + Field Quick Actions + Next Action Context */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl sm:rounded-2xl px-3 py-2.5 sm:p-3 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              <span>Today's Planned Events ({todayEvents.length})</span>
            </span>
            <button
              type="button"
              onClick={() => navigate('/sales/marketing-calendar')}
              className="text-[10px] font-bold text-slate-600 hover:text-rose-600 cursor-pointer"
            >
              Open Calendar →
            </button>
          </div>
          {todayEvents.length === 0 ? (
            <button
              type="button"
              onClick={() => navigate('/sales/marketing-calendar')}
              className="w-full text-left px-2.5 py-2 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-[10px] text-slate-500 hover:border-rose-300 hover:text-slate-700 transition-colors flex items-center justify-between cursor-pointer"
            >
              <span>No marketing events planned for you today.</span>
              <span className="text-rose-600 font-bold shrink-0 ml-2">Schedule</span>
            </button>
          ) : (
            <div className="space-y-1 max-h-20 overflow-y-auto pr-0.5">
              {todayEvents.map(ev => (
                <div
                  key={ev._id || ev.id}
                  onClick={() => navigate('/sales/marketing-calendar')}
                  className="px-2 py-1.5 rounded-lg bg-rose-50/60 border border-rose-100 flex items-center justify-between gap-2 cursor-pointer hover:bg-rose-50"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-800 truncate leading-tight">{ev.title}</p>
                    <p className="text-[9px] text-slate-500 truncate">{ev.eventType}{ev.location ? ` • ${ev.location}` : ''}</p>
                  </div>
                  <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded-full bg-white text-rose-600 border border-rose-200 shrink-0">
                    {ev.status || 'TODAY'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-2.5">
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => navigate('/sales/visits')}
              className="py-2.5 px-1.5 sm:p-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-xl sm:rounded-2xl flex flex-col items-center justify-center text-center gap-1.5 group transition-all cursor-pointer shadow-xs"
            >
              <div className="p-1.5 bg-amber-50 text-amber-600 rounded-lg group-hover:scale-110 transition-transform">
                <Store className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-slate-900 leading-tight">Shop Visits</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/sales/orders')}
              className="py-2.5 px-1.5 sm:p-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-xl sm:rounded-2xl flex flex-col items-center justify-center text-center gap-1.5 group transition-all cursor-pointer shadow-xs"
            >
              <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg group-hover:scale-110 transition-transform">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-slate-900 leading-tight">Book Order</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/sales/collections')}
              className="py-2.5 px-1.5 sm:p-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-xl sm:rounded-2xl flex flex-col items-center justify-center text-center gap-1.5 group transition-all cursor-pointer shadow-xs"
            >
              <div className="p-1.5 bg-cyan-50 text-cyan-600 rounded-lg group-hover:scale-110 transition-transform">
                <IndianRupee className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-slate-900 leading-tight">Collections</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/sales/dar')}
              className="py-2.5 px-1.5 sm:p-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-xl sm:rounded-2xl flex flex-col items-center justify-center text-center gap-1.5 group transition-all cursor-pointer shadow-xs"
            >
              <div className="p-1.5 bg-rose-50 text-rose-600 rounded-lg group-hover:scale-110 transition-transform">
                <Award className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-slate-900 leading-tight">Daily DAR</span>
            </button>
          </div>

          {/* Active Check-In / Next Field Step Card (fills dead space with actionable context) */}
          {activeVisit ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl sm:rounded-2xl p-3 shadow-xs flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-emerald-700">
                  <CheckCircle2 className="w-3 h-3" />
                  Checked In Now
                </span>
                <p className="text-xs font-black text-slate-900 truncate mt-0.5">{activeVisitStoreName}</p>
                <p className="text-[10px] text-slate-600 truncate">
                  {activeVisit.purpose || 'Field Visit in progress'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  activeVisitStoreId
                    ? navigate(`/sales/store-visit/${activeVisitStoreId}`, {
                        state: { visit: activeVisit, activeVisitId: activeVisit._id || activeVisit.id }
                      })
                    : navigate('/sales/visits')
                }
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] shrink-0 cursor-pointer shadow-xs flex items-center gap-1"
              >
                <span>Resume</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : beatSession?.nextPlannedStop?.store ? (
            <div className="bg-white border border-slate-200 rounded-xl sm:rounded-2xl p-3 shadow-xs flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <span className="text-[9px] font-black uppercase tracking-wider text-amber-600">
                  Next Stop in Beat
                </span>
                <p className="text-xs font-black text-slate-900 truncate mt-0.5">
                  {beatSession.nextPlannedStop.store.name}
                </p>
                <p className="text-[10px] text-slate-500 truncate">
                  {beatSession.nextPlannedStop.store.city || beatSession.nextPlannedStop.store.address || 'Tap to check in via GPS'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/sales/checkin')}
                className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] shrink-0 cursor-pointer shadow-xs flex items-center gap-1"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Check-In</span>
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl sm:rounded-2xl p-3 shadow-xs flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                  Field Workflow
                </span>
                <p className="text-xs font-bold text-slate-900 truncate mt-0.5">
                  Start your Beat or Check-In at a store
                </p>
                <p className="text-[10px] text-slate-500 truncate">
                  Choose assigned route first for store-wise tracking &amp; orders.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/sales/beat')}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-[11px] shrink-0 cursor-pointer flex items-center gap-1"
              >
                <span>Open Beat</span>
                <ArrowRight className="w-3.5 h-3.5 text-amber-400" />
              </button>
            </div>
          )}

          {/* Unified Delivery & Dispatches Queue Summary */}
          <div className="bg-white border border-slate-200 rounded-xl sm:rounded-2xl p-3 shadow-xs flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-rose-600">
                <Truck className="w-3 h-3" />
                Sales &amp; Delivery Desk
              </span>
              <p className="text-xs font-black text-slate-900 truncate mt-0.5">
                {dispatchSummary.available} Open to Claim • {dispatchSummary.myActive} My Deliveries
              </p>
              <p className="text-[10px] text-slate-500 truncate">
                Claim invoice dispatches, pick FIFO/batch stock &amp; upload proof.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/sales/dispatches')}
              className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-[11px] shrink-0 cursor-pointer flex items-center gap-1"
            >
              <span>Deliveries</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
