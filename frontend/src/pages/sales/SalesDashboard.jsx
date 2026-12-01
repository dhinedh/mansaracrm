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
  const [activeKpiModal, setActiveKpiModal] = useState(null); // 'visits' | 'sales' | 'collections' | 'followups' | 'margins' | null
  const [modalLoading, setModalLoading] = useState(false);
  const [todayVisitsList, setTodayVisitsList] = useState([]);
  const [followUpsList, setFollowUpsList] = useState([]);
  const [completingFollowUpId, setCompletingFollowUpId] = useState(null);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const [statsRes, sessionRes, dailyRes] = await Promise.all([
        axios.get('/field-sales/dashboard/stats'),
        axios.get('/field-sales/beats/sessions/active').catch(() => ({ data: null })),
        axios.get('/field-sales/beats/daily').catch(() => ({ data: null }))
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
    } catch (err) {
      console.error('Error fetching dashboard stats:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setActiveKpiModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const openKpiModal = async (type) => {
    setActiveKpiModal(type);
    setModalLoading(true);
    try {
      if (type === 'visits' || type === 'sales' || type === 'collections') {
        const res = await axios.get('/field-sales/visits?limit=50');
        const all = res.data?.data || [];
        const todayStr = new Date().toDateString();
        const todays = all.filter(v => new Date(v.createdAt || v.checkInTime || v.date).toDateString() === todayStr);
        setTodayVisitsList(todays);
      } else if (type === 'followups' || type === 'margins') {
        const res = await axios.get('/field-sales/follow-ups?status=PENDING');
        setFollowUpsList(res.data?.data || []);
      }
    } catch (err) {
      console.error('Error loading KPI details:', err);
    } finally {
      setModalLoading(false);
    }
  };

  const handleCompleteFollowUp = async (id) => {
    setCompletingFollowUpId(id);
    try {
      await axios.put(`/field-sales/follow-ups/${id}/complete`, { outcomeRemarks: 'Completed from Dashboard' });
      setFollowUpsList(prev => prev.filter(f => f.id !== id));
      fetchStats();
    } catch (err) {
      console.error('Failed to complete follow-up:', err);
    } finally {
      setCompletingFollowUpId(null);
    }
  };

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
    <div className="space-y-6">
      {/* Welcome & Beat Route Header */}
      <div className="bg-gradient-to-r from-amber-500/10 via-amber-50 to-orange-50/30 border border-amber-200 p-5 sm:p-6 rounded-3xl relative overflow-hidden shadow-xs">
        <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-300 text-amber-800 text-xs font-bold mb-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Today's Active Beat</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {beatSession?.beat?.name || dailyBeat?.defaultBeat?.name || stats?.activeBeatRoute || 'Select Today\'s Beat'}
            </h1>
            {beatSession ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs font-bold text-slate-700">
                <span className="text-emerald-700">{beatSession.completedCount}/{beatSession.totalStores} Stores ({beatSession.progressPct}%)</span>
                {beatSession.nextPlannedStop?.store && (
                  <span className="text-amber-800">Next: {beatSession.nextPlannedStop.store.name}</span>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-600" />
                <span>{new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' })}</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/sales/beat')}
              className="bg-slate-900 hover:bg-slate-800 text-white font-black px-4 py-2.5 rounded-xl active:scale-95 transition-all text-xs flex items-center gap-2 cursor-pointer"
            >
              <MapPin className="w-4 h-4 text-amber-400" />
              <span>{beatSession ? 'View Route' : 'Start Beat'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/sales/checkin')}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-4 py-2.5 rounded-xl shadow-md shadow-amber-500/20 active:scale-95 transition-all text-xs flex items-center gap-2 cursor-pointer"
            >
              <Navigation className="w-4 h-4" />
              <span>GPS Check-In</span>
            </button>
            <button
              type="button"
              onClick={fetchStats}
              className="p-2.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-600 hover:text-slate-900 shadow-2xs transition-all cursor-pointer"
              title="Refresh Stats"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Primary KPI Grid (Module 2 requirements) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Today's Visits */}
        <button
          type="button"
          onClick={() => openKpiModal('visits')}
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
          onClick={() => openKpiModal('sales')}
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
          onClick={() => openKpiModal('collections')}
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
            onClick={() => openKpiModal('followups')}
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
              onClick={() => openKpiModal('followups')}
              className="flex-1 text-left p-1.5 -m-1.5 rounded-xl hover:bg-amber-50/80 transition-colors cursor-pointer"
            >
              <span className="text-xl font-black text-amber-600">{pendingFollowUps}</span>
              <p className="text-[10px] text-slate-500 font-medium">Follow-ups</p>
            </button>
            <div className="w-px h-8 bg-slate-200"></div>
            <button
              type="button"
              onClick={() => openKpiModal('margins')}
              className="flex-1 text-left p-1.5 -m-1.5 rounded-xl hover:bg-rose-50/80 transition-colors cursor-pointer"
            >
              <span className="text-xl font-black text-rose-600">{pendingMargins}</span>
              <p className="text-[10px] text-slate-500 font-medium">Margin Queued</p>
            </button>
          </div>
          <button
            type="button"
            onClick={() => openKpiModal('followups')}
            className="mt-2 flex items-center justify-end gap-0.5 text-[10px] font-bold text-rose-600 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <span>Manage queue</span>
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Monthly Target & Achievement Card (Module 2, 30) */}
      <div className="bg-white border border-slate-200 p-5 sm:p-6 rounded-3xl shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl border border-amber-200">
              <Target className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">Monthly Sales Target & Achievement</h3>
              <p className="text-xs text-slate-500">Cycle: Current Month Active Performance</p>
            </div>
          </div>
          <div className="text-right">
            <span className="text-xs text-slate-500">Achievement Rate</span>
            <div className="text-xl font-black text-emerald-600">{monthly.achievementPercent}%</div>
          </div>
        </div>

        {/* Progress bar */}
        <div className="space-y-2">
          <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden p-0.5 border border-slate-200">
            <div 
              className="bg-gradient-to-r from-amber-500 to-emerald-500 h-full rounded-full transition-all duration-700"
              style={{ width: `${Math.min(100, monthly.achievementPercent)}%` }}
            ></div>
          </div>
          <div className="flex justify-between text-xs text-slate-600 font-semibold pt-1">
            <span>Achieved: <strong className="text-slate-900">₹{monthly.achieved.toLocaleString('en-IN')}</strong></span>
            <span>Target: <strong className="text-slate-900">₹{monthly.target.toLocaleString('en-IN')}</strong></span>
          </div>
        </div>
      </div>

      {/* Quick Access Matrix (Modules 3-34) */}
      <div className="space-y-3">
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 px-1">
          Quick Field Actions
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <button
            type="button"
            onClick={() => navigate('/sales/visits')}
            className="p-4 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-2xl flex flex-col items-center text-center gap-2 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-3 bg-amber-50 text-amber-600 rounded-xl group-hover:scale-110 transition-transform">
              <MapPin className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-900">Shop Visits</span>
            <span className="text-[10px] text-slate-500">GPS Check-In</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/orders')}
            className="p-4 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-2xl flex flex-col items-center text-center gap-2 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl group-hover:scale-110 transition-transform">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-900">Book Order</span>
            <span className="text-[10px] text-slate-500">Quick Reorder</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/collections')}
            className="p-4 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-2xl flex flex-col items-center text-center gap-2 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-3 bg-cyan-50 text-cyan-600 rounded-xl group-hover:scale-110 transition-transform">
              <DollarSign className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-900">Collections</span>
            <span className="text-[10px] text-slate-500">Record Receipts</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/pricing')}
            className="p-4 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-2xl flex flex-col items-center text-center gap-2 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-3 bg-purple-50 text-purple-600 rounded-xl group-hover:scale-110 transition-transform">
              <TrendingUp className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-900">Price Simulator</span>
            <span className="text-[10px] text-slate-500">Margin Calculation</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/follow-ups')}
            className="p-4 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-2xl flex flex-col items-center text-center gap-2 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-3 bg-amber-50 text-amber-600 rounded-xl group-hover:scale-110 transition-transform">
              <Clock className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-900">Follow-Ups</span>
            <span className="text-[10px] text-slate-500">Pending Tasks</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/sales/dar')}
            className="p-4 bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 rounded-2xl flex flex-col items-center text-center gap-2 group transition-all cursor-pointer shadow-xs"
          >
            <div className="p-3 bg-rose-50 text-rose-600 rounded-xl group-hover:scale-110 transition-transform">
              <Award className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-900">Daily Report</span>
            <span className="text-[10px] text-slate-500">Activity DAR</span>
          </button>
        </div>
      </div>

      {/* Interactive KPI Drill-Down Modal */}
      {activeKpiModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setActiveKpiModal(null)}
        >
          <div
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                {activeKpiModal === 'visits' && <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl"><MapPin className="w-4 h-4" /></div>}
                {activeKpiModal === 'sales' && <div className="p-2 bg-amber-100 text-amber-700 rounded-xl"><ShoppingBag className="w-4 h-4" /></div>}
                {activeKpiModal === 'collections' && <div className="p-2 bg-cyan-100 text-cyan-700 rounded-xl"><DollarSign className="w-4 h-4" /></div>}
                {(activeKpiModal === 'followups' || activeKpiModal === 'margins') && <div className="p-2 bg-rose-100 text-rose-700 rounded-xl"><AlertCircle className="w-4 h-4" /></div>}
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    {activeKpiModal === 'visits' && `Today's Visits (${today.completedVisits} / ${today.targetVisits})`}
                    {activeKpiModal === 'sales' && `Today's Sales (₹${today.ordersValue.toLocaleString('en-IN')})`}
                    {activeKpiModal === 'collections' && `Today's Collections (₹${today.collections.toLocaleString('en-IN')})`}
                    {(activeKpiModal === 'followups' || activeKpiModal === 'margins') && 'Pending Actions'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveKpiModal(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs for Pending Actions */}
            {(activeKpiModal === 'followups' || activeKpiModal === 'margins') && (
              <div className="px-5 pt-3 flex gap-2 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setActiveKpiModal('followups')}
                  className={`pb-2.5 px-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    activeKpiModal === 'followups'
                      ? 'border-amber-500 text-amber-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Follow-ups ({pendingFollowUps})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveKpiModal('margins')}
                  className={`pb-2.5 px-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    activeKpiModal === 'margins'
                      ? 'border-rose-500 text-rose-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Margin Queued ({pendingMargins})
                </button>
              </div>
            )}

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto flex-1 space-y-3">
              {modalLoading ? (
                <div className="py-10 flex flex-col items-center justify-center text-slate-400 gap-2">
                  <RefreshCw className="w-5 h-5 animate-spin text-amber-500" />
                  <span className="text-xs font-medium">Loading live breakdown...</span>
                </div>
              ) : (
                <>
                  {activeKpiModal === 'visits' && (
                    todayVisitsList.length === 0 ? (
                      <div className="text-center py-8 text-slate-500 text-xs">
                        No visits logged yet today. Start with a GPS Check-In!
                      </div>
                    ) : (
                      todayVisitsList.map((v) => {
                        const name = v.store?.name || v.lead?.shopName || v.lead?.name || v.dealer?.businessName || v.dealer?.name || 'Store Visit';
                        const isDone = Boolean(v.checkOutTime);
                        return (
                          <div key={v.id} className="p-3 rounded-2xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-900 truncate">{name}</span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isDone ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                                  {isDone ? 'Completed' : 'In Progress'}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {v.checkInTime ? new Date(v.checkInTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Logged'}
                                {v.purpose ? ` • ${v.purpose}` : ''}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              {parseFloat(v.orderValue) > 0 && (
                                <div className="text-xs font-black text-amber-700">₹{parseFloat(v.orderValue).toLocaleString('en-IN')}</div>
                              )}
                              {parseFloat(v.paymentsCollected) > 0 && (
                                <div className="text-[10px] font-bold text-cyan-700">Coll: ₹{parseFloat(v.paymentsCollected).toLocaleString('en-IN')}</div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )
                  )}

                  {activeKpiModal === 'sales' && (() => {
                    const salesVisits = todayVisitsList.filter(v => (parseFloat(v.orderValue) || 0) > 0);
                    return salesVisits.length === 0 ? (
                      <div className="text-center py-8 text-slate-500 text-xs">
                        No sales booked across field visits today yet.
                      </div>
                    ) : (
                      salesVisits.map((v) => {
                        const name = v.store?.name || v.lead?.shopName || v.lead?.name || v.dealer?.businessName || 'Store';
                        return (
                          <div key={v.id} className="p-3 rounded-2xl border border-amber-200/70 bg-amber-50/40 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{name}</p>
                              <p className="text-[11px] text-slate-500">
                                {v.checkInTime ? new Date(v.checkInTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Today'}
                              </p>
                            </div>
                            <span className="text-sm font-black text-amber-700">₹{parseFloat(v.orderValue).toLocaleString('en-IN')}</span>
                          </div>
                        );
                      })
                    );
                  })()}

                  {activeKpiModal === 'collections' && (() => {
                    const collVisits = todayVisitsList.filter(v => (parseFloat(v.paymentsCollected) || 0) > 0);
                    return collVisits.length === 0 ? (
                      <div className="text-center py-8 text-slate-500 text-xs">
                        No cash or online receipts recorded today yet.
                      </div>
                    ) : (
                      collVisits.map((v) => {
                        const name = v.store?.name || v.lead?.shopName || v.lead?.name || v.dealer?.businessName || 'Store';
                        return (
                          <div key={v.id} className="p-3 rounded-2xl border border-cyan-200/70 bg-cyan-50/40 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{name}</p>
                              <p className="text-[11px] text-slate-500">
                                {v.checkInTime ? new Date(v.checkInTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Today'}
                              </p>
                            </div>
                            <span className="text-sm font-black text-cyan-700">₹{parseFloat(v.paymentsCollected).toLocaleString('en-IN')}</span>
                          </div>
                        );
                      })
                    );
                  })()}

                  {activeKpiModal === 'followups' && (
                    followUpsList.length === 0 ? (
                      <div className="text-center py-8 text-slate-500 text-xs">
                        All caught up! No pending follow-ups due.
                      </div>
                    ) : (
                      followUpsList.map((f) => (
                        <div key={f.id} className="p-3 rounded-2xl border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">{f.notes || f.type || 'Follow-Up Task'}</p>
                            <p className="text-[11px] text-slate-500">
                              Due: {f.dueDate ? new Date(f.dueDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Today'}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={completingFollowUpId === f.id}
                            onClick={() => handleCompleteFollowUp(f.id)}
                            className="shrink-0 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>{completingFollowUpId === f.id ? 'Saving...' : 'Done'}</span>
                          </button>
                        </div>
                      ))
                    )
                  )}

                  {activeKpiModal === 'margins' && (
                    <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200 text-xs text-slate-700 space-y-2">
                      <p className="font-bold text-slate-900">
                        {pendingMargins} custom margin {pendingMargins === 1 ? 'rule' : 'rules'} in queue
                      </p>
                      <p className="text-slate-600">
                        Use the Price Simulator to calculate custom store margins and submit margin requests for admin approval.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Modal Footer Actions */}
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
              {activeKpiModal === 'visits' && (
                <>
                  <button
                    type="button"
                    onClick={() => { setActiveKpiModal(null); navigate('/sales/visits'); }}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    All Visits
                  </button>
                  <button
                    type="button"
                    onClick={() => { setActiveKpiModal(null); navigate('/sales/checkin'); }}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>GPS Check-In</span>
                  </button>
                </>
              )}
              {activeKpiModal === 'sales' && (
                <button
                  type="button"
                  onClick={() => { setActiveKpiModal(null); navigate('/sales/orders'); }}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Book Order</span>
                </button>
              )}
              {activeKpiModal === 'collections' && (
                <button
                  type="button"
                  onClick={() => { setActiveKpiModal(null); navigate('/sales/collections'); }}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  <span>Record Collection</span>
                </button>
              )}
              {activeKpiModal === 'followups' && (
                <button
                  type="button"
                  onClick={() => { setActiveKpiModal(null); navigate('/sales/follow-ups'); }}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Open Follow-Ups</span>
                </button>
              )}
              {activeKpiModal === 'margins' && (
                <button
                  type="button"
                  onClick={() => { setActiveKpiModal(null); navigate('/sales/pricing'); }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Open Price Simulator</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
