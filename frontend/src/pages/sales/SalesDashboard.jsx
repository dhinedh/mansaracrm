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
    <div className="space-y-3 sm:space-y-4">
      {/* Compact Welcome & Today's Beat Bar */}
      <div className="bg-amber-50/80 border border-amber-200 p-3 sm:p-3.5 rounded-2xl shadow-xs relative">
        <button
          type="button"
          onClick={fetchStats}
          className="absolute top-2.5 right-2.5 p-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 transition-all cursor-pointer"
          title="Refresh Stats"
          aria-label="Refresh Stats"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0 pr-8">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-black uppercase tracking-wider">
                {beatSession ? 'Beat Active' : "Today's Beat"}
              </span>
              <h1 className="text-sm sm:text-base font-black text-slate-900 tracking-tight truncate">
                {beatSession?.beat?.name || dailyBeat?.defaultBeat?.name || "Select Today's Beat"}
              </h1>
            </div>
            {beatSession ? (
              <p className="mt-0.5 text-[11px] font-bold text-emerald-700 truncate">
                {beatSession.completedCount}/{beatSession.totalStores} Stores ({beatSession.progressPct}%)
                {beatSession.nextPlannedStop?.store ? ` • Next: ${beatSession.nextPlannedStop.store.name}` : ''}
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-slate-500 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-amber-600 shrink-0" />
                <span>{new Date().toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 shrink-0 sm:pr-8">
            <button
              type="button"
              onClick={() => navigate('/sales/beat')}
              className="bg-slate-900 hover:bg-slate-800 text-white font-black px-3 py-1.5 rounded-xl active:scale-95 transition-all text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{beatSession ? 'Open Beat' : 'Start Beat'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/sales/checkin')}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-3 py-1.5 rounded-xl shadow-xs active:scale-95 transition-all text-[11px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Navigation className="w-3.5 h-3.5 shrink-0" />
              <span>GPS Check-In</span>
            </button>
          </div>
        </div>
      </div>

      {/* Primary KPI Grid - Compact for Single-Page View */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {/* Today's Visits */}
        <button
          type="button"
          onClick={() => navigate('/sales/kpi/visits')}
          className="text-left bg-white border border-slate-200 hover:border-emerald-400 hover:shadow-md active:scale-[0.99] p-4 rounded-2xl relative overflow-hidden shadow-xs transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-500 uppercase">Today's Visits</span>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100 group-hover:scale-105 transition-transform">
              <MapPin className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900">{today.completedVisits}</span>
            <span className="text-xs text-slate-500">/ {today.targetVisits} target</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-3 overflow-hidden">
            <div 
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, (today.completedVisits / (today.targetVisits || 1)) * 100)}%` }}
            ></div>
          </div>
          <div className="mt-2 flex items-center justify-end gap-0.5 text-[10px] font-bold text-emerald-700 opacity-75 group-hover:opacity-100">
            <span>View visits</span>
            <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </button>

        {/* Orders & Sales Value */}
        <button
          type="button"
          onClick={() => navigate('/sales/kpi/sales')}
          className="text-left bg-white border border-slate-200 hover:border-amber-400 hover:shadow-md active:scale-[0.99] p-4 rounded-2xl relative overflow-hidden shadow-xs transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-500 uppercase">Today's Sales</span>
              <div className="p-2 bg-amber-50 text-amber-600 rounded-xl border border-amber-100 group-hover:scale-105 transition-transform">
                <ShoppingBag className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-slate-900">
              ₹{today.ordersValue.toLocaleString('en-IN')}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">Booked across field visits</p>
          </div>
          <div className="mt-2 flex items-center justify-end gap-0.5 text-[10px] font-bold text-amber-700 opacity-75 group-hover:opacity-100">
            <span>View orders</span>
            <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </button>

        {/* Collections */}
        <button
          type="button"
          onClick={() => navigate('/sales/kpi/collections')}
          className="text-left bg-white border border-slate-200 hover:border-cyan-400 hover:shadow-md active:scale-[0.99] p-4 rounded-2xl relative overflow-hidden shadow-xs transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-500 uppercase">Today's Collections</span>
              <div className="p-2 bg-cyan-50 text-cyan-600 rounded-xl border border-cyan-100 group-hover:scale-105 transition-transform">
                <DollarSign className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-slate-900">
              ₹{today.collections.toLocaleString('en-IN')}
            </div>
            <p className="text-[11px] text-cyan-700 font-semibold mt-1">Cash & Online receipts</p>
          </div>
          <div className="mt-2 flex items-center justify-end gap-0.5 text-[10px] font-bold text-cyan-700 opacity-75 group-hover:opacity-100">
            <span>View receipts</span>
            <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </button>

        {/* Pending Follow-Ups & Approvals */}
        <div className="bg-white border border-slate-200 hover:border-rose-300 hover:shadow-md p-4 rounded-2xl relative overflow-hidden shadow-xs transition-all flex flex-col justify-between">
          <button
            type="button"
            onClick={() => navigate('/sales/kpi/followups')}
            className="flex items-center justify-between mb-2 w-full text-left cursor-pointer group"
          >
            <span className="text-xs font-bold text-slate-500 uppercase">Pending Actions</span>
            <div className="p-2 bg-rose-50 text-rose-600 rounded-xl border border-rose-100 group-hover:scale-105 transition-transform">
              <AlertCircle className="w-4 h-4" />
            </div>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/sales/kpi/followups')}
              className="flex-1 text-left p-1.5 -m-1.5 rounded-xl hover:bg-amber-50/80 transition-colors cursor-pointer"
            >
              <span className="text-xl font-black text-amber-600">{pendingFollowUps}</span>
              <p className="text-[10px] text-slate-500 font-medium">Follow-ups</p>
            </button>
            <div className="w-px h-8 bg-slate-200"></div>
            <button
              type="button"
              onClick={() => navigate('/sales/kpi/margins')}
              className="flex-1 text-left p-1.5 -m-1.5 rounded-xl hover:bg-rose-50/80 transition-colors cursor-pointer"
            >
              <span className="text-xl font-black text-rose-600">{pendingMargins}</span>
              <p className="text-[10px] text-slate-500 font-medium">Margin Queued</p>
            </button>
          </div>
          <button
            type="button"
            onClick={() => navigate('/sales/kpi/followups')}
            className="mt-2 flex items-center justify-end gap-0.5 text-[10px] font-bold text-rose-600 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <span>Manage queue</span>
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Compact Monthly Sales Target Strip */}
      <div className="bg-white border border-slate-200 p-3 sm:p-4 rounded-2xl shadow-xs space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 bg-amber-50 text-amber-600 rounded-xl border border-amber-200 shrink-0">
              <Target className="w-4 h-4" />
            </div>
            <h3 className="text-xs sm:text-sm font-black text-slate-900 truncate">Monthly Sales Target</h3>
          </div>
          <div className="text-right shrink-0 flex items-baseline gap-2">
            <span className="text-[11px] font-semibold text-slate-500">
              ₹{monthly.achieved.toLocaleString('en-IN')} / ₹{monthly.target.toLocaleString('en-IN')}
            </span>
            <span className="text-sm sm:text-base font-black text-emerald-600">{monthly.achievementPercent}%</span>
          </div>
        </div>
        <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden border border-slate-200/80">
          <div 
            className="bg-gradient-to-r from-amber-500 to-emerald-500 h-full rounded-full transition-all duration-700"
            style={{ width: `${Math.min(100, monthly.achievementPercent)}%` }}
          ></div>
        </div>
      </div>

      {/* Today's Assigned Marketing Events + Quick Actions side-by-side / single-page compact */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-xs flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-rose-600 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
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
            <p className="text-[11px] text-slate-400 italic py-1">No marketing events assigned for today.</p>
          ) : (
            <div className="space-y-1.5 max-h-24 overflow-y-auto pr-1">
              {todayEvents.map(ev => (
                <div
                  key={ev._id || ev.id}
                  onClick={() => navigate('/sales/marketing-calendar')}
                  className="p-2 rounded-xl bg-rose-50/50 border border-rose-100 flex items-center justify-between gap-2 cursor-pointer hover:bg-rose-50"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">{ev.title}</p>
                    <p className="text-[10px] text-slate-500 truncate">{ev.eventType}{ev.location ? ` • ${ev.location}` : ''}</p>
                  </div>
                  <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-white text-rose-600 border border-rose-200 shrink-0">
                    {ev.status || 'TODAY'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => navigate('/sales/orders')}
            className="p-2.5 sm:p-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-2xl flex flex-col items-center justify-center text-center gap-1.5 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl group-hover:scale-110 transition-transform">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-bold text-slate-900 leading-tight">Book Order</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/collections')}
            className="p-2.5 sm:p-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-2xl flex flex-col items-center justify-center text-center gap-1.5 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-2 bg-cyan-50 text-cyan-600 rounded-xl group-hover:scale-110 transition-transform">
              <DollarSign className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-bold text-slate-900 leading-tight">Collections</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/follow-ups')}
            className="p-2.5 sm:p-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-2xl flex flex-col items-center justify-center text-center gap-1.5 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl group-hover:scale-110 transition-transform">
              <Clock className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-bold text-slate-900 leading-tight">Follow-Ups</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/dar')}
            className="p-2.5 sm:p-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-2xl flex flex-col items-center justify-center text-center gap-1.5 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-2 bg-rose-50 text-rose-600 rounded-xl group-hover:scale-110 transition-transform">
              <Award className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-bold text-slate-900 leading-tight">Daily DAR</span>
          </button>
        </div>
      </div>

    </div>
  );
}
