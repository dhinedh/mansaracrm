// src/pages/sales/SalesDashboard.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  CheckCircle2, Clock, MapPin, DollarSign, ShoppingBag, 
  TrendingUp, AlertCircle, Calendar, ArrowRight, RefreshCw, 
  Store, Target, Award, ChevronRight, Sparkles, Navigation, X, Check
} from 'lucide-react';

export default function SalesDashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [beatSession, setBeatSession] = useState(null);
  const [dailyBeat, setDailyBeat] = useState(null);
  const [todayEvents, setTodayEvents] = useState([]);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const [statsRes, sessionRes, dailyRes, eventsRes] = await Promise.all([
        axios.get('/field-sales/dashboard/stats'),
        axios.get('/field-sales/beats/sessions/active').catch(() => ({ data: null })),
        axios.get('/field-sales/beats/daily').catch(() => ({ data: null })),
        axios.get('/marketing/events', { params: { today: true, view: 'MY_EVENTS' } }).catch(() => ({ data: null }))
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
      if (eventsRes.data?.success) {
        setTodayEvents(eventsRes.data.data || []);
      }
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

  return (
    <div className="space-y-2 sm:space-y-3">
      {/* Compact Today's Beat Bar */}
      <div className="bg-amber-50/90 border border-amber-200 px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-xl sm:rounded-2xl shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-amber-100 border border-amber-200 text-amber-800 text-[9px] font-black uppercase tracking-wider shrink-0">
                {beatSession ? 'Active' : 'Beat'}
              </span>
              <h1 className="text-xs sm:text-sm font-black text-slate-900 tracking-tight truncate">
                {beatSession?.beat?.name || dailyBeat?.defaultBeat?.name || "Select Today's Beat"}
              </h1>
            </div>
            <p className="mt-0.5 text-[10px] font-semibold truncate text-slate-500">
              {beatSession ? (
                <span className="text-emerald-700 font-bold">
                  {beatSession.completedCount}/{beatSession.totalStores} Stores ({beatSession.progressPct}%)
                  {beatSession.nextPlannedStop?.store ? ` • ${beatSession.nextPlannedStop.store.name}` : ''}
                </span>
              ) : (
                <span>{new Date().toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/sales/beat')}
              className="bg-slate-900 hover:bg-slate-800 text-white font-black px-2 py-1 rounded-lg active:scale-95 transition-all text-[10px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <MapPin className="w-3 h-3 text-amber-400 shrink-0" />
              <span>{beatSession ? 'Beat' : 'Start'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/sales/checkin')}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-2 py-1 rounded-lg shadow-xs active:scale-95 transition-all text-[10px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Navigation className="w-3 h-3 shrink-0" />
              <span>Check-In</span>
            </button>
            <button
              type="button"
              onClick={fetchStats}
              className="p-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 transition-all cursor-pointer"
              title="Refresh Stats"
              aria-label="Refresh Stats"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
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
            <span className="text-[11px] text-slate-500">/ {today.targetVisits}</span>
          </div>
          <div className="w-full bg-slate-100 h-1 rounded-full mt-1.5 overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, (today.completedVisits / (today.targetVisits || 1)) * 100)}%` }}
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
              <DollarSign className="w-3.5 h-3.5" />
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
      <div className="bg-white border border-slate-200 px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-xl sm:rounded-2xl shadow-xs space-y-1.5">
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
        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
          <div
            className="bg-gradient-to-r from-amber-500 to-emerald-500 h-full rounded-full transition-all duration-700"
            style={{ width: `${Math.min(100, monthly.achievementPercent)}%` }}
          />
        </div>
      </div>

      {/* Today's Assigned Marketing Events + Quick Actions Single-Page Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-3">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl sm:rounded-2xl px-3 py-2 sm:p-3 shadow-xs space-y-1.5">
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
              Calendar →
            </button>
          </div>
          {todayEvents.length === 0 ? (
            <p className="text-[10px] text-slate-400 italic">No marketing events planned for you today.</p>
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

        <div className="lg:col-span-7 grid grid-cols-4 gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => navigate('/sales/orders')}
            className="p-2 sm:p-2.5 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-xl sm:rounded-2xl flex flex-col items-center justify-center text-center gap-1 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg group-hover:scale-110 transition-transform">
              <ShoppingBag className="w-3.5 h-3.5" />
            </div>
            <span className="text-[10px] font-bold text-slate-900 leading-tight">Book Order</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/collections')}
            className="p-2 sm:p-2.5 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-xl sm:rounded-2xl flex flex-col items-center justify-center text-center gap-1 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-1.5 bg-cyan-50 text-cyan-600 rounded-lg group-hover:scale-110 transition-transform">
              <DollarSign className="w-3.5 h-3.5" />
            </div>
            <span className="text-[10px] font-bold text-slate-900 leading-tight">Collections</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/follow-ups')}
            className="p-2 sm:p-2.5 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-xl sm:rounded-2xl flex flex-col items-center justify-center text-center gap-1 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-1.5 bg-amber-50 text-amber-600 rounded-lg group-hover:scale-110 transition-transform">
              <Clock className="w-3.5 h-3.5" />
            </div>
            <span className="text-[10px] font-bold text-slate-900 leading-tight">Follow-Ups</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/dar')}
            className="p-2 sm:p-2.5 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-xl sm:rounded-2xl flex flex-col items-center justify-center text-center gap-1 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-1.5 bg-rose-50 text-rose-600 rounded-lg group-hover:scale-110 transition-transform">
              <Award className="w-3.5 h-3.5" />
            </div>
            <span className="text-[10px] font-bold text-slate-900 leading-tight">Daily DAR</span>
          </button>
        </div>
      </div>
    </div>
  );
}
