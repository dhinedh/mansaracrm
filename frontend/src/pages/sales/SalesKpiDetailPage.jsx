// src/pages/sales/SalesKpiDetailPage.jsx
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  ArrowLeft, MapPin, ShoppingBag, DollarSign, AlertCircle,
  RefreshCw, Navigation, Clock, TrendingUp, Check
} from 'lucide-react';

export default function SalesKpiDetailPage() {
  const { type } = useParams();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(type || 'visits');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [todayVisits, setTodayVisits] = useState([]);
  const [todayOrders, setTodayOrders] = useState([]);
  const [followUps, setFollowUps] = useState([]);
  const [completingId, setCompletingId] = useState(null);

  useEffect(() => {
    setActiveTab(type || 'visits');
  }, [type]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [statsRes, visitsRes, ordersRes, followUpsRes] = await Promise.all([
        axios.get('/field-sales/dashboard/stats').catch(() => ({ data: null })),
        axios.get('/field-sales/visits?limit=50').catch(() => ({ data: null })),
        axios.get('/field-sales/orders').catch(() => ({ data: null })),
        axios.get('/field-sales/follow-ups?status=PENDING').catch(() => ({ data: null }))
      ]);
      if (statsRes.data?.success) {
        setStats(statsRes.data.data);
      }
      const allVisits = visitsRes.data?.data || [];
      const todayStr = new Date().toDateString();
      setTodayVisits(
        allVisits.filter(v => new Date(v.createdAt || v.checkInTime || v.date).toDateString() === todayStr)
      );
      const allOrders = ordersRes.data?.data || [];
      setTodayOrders(
        allOrders.filter(o => new Date(o.orderDate || o.createdAt).toDateString() === todayStr)
      );
      setFollowUps(followUpsRes.data?.data || []);
    } catch (err) {
      console.error('Error loading KPI detail:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCompleteFollowUp = async (id) => {
    setCompletingId(id);
    try {
      const res = await axios.put(`/field-sales/follow-ups/${id}/complete`, { outcomeRemarks: 'Completed from KPI Detail' });
      if (res.data?.success) {
        setFollowUps(prev => prev.filter(f => (f._id || f.id) !== id));
        loadData();
      }
    } catch (err) {
      console.error('Failed to complete follow-up:', err);
      alert(err.response?.data?.message || 'Failed to complete follow-up');
    } finally {
      setCompletingId(null);
    }
  };

  const today = stats?.today || {
    completedVisits: 0,
    targetVisits: 6,
    ordersValue: 0,
    collections: 0
  };
  const pendingFollowUps = stats?.pendingFollowUpsCount || 0;
  const pendingMargins = stats?.pendingMarginApprovalsCount || 0;

  const salesVisits = todayVisits.filter(v => (parseFloat(v.orderValue) || 0) > 0);
  const collectionVisits = todayVisits.filter(v => (parseFloat(v.paymentsCollected) || 0) > 0);

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-24">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/sales')}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer shadow-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </button>

        <button
          type="button"
          onClick={loadData}
          className="p-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-slate-600 hover:text-slate-900 cursor-pointer shadow-xs"
          title="Refresh"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Page Header Card */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {activeTab === 'visits' && (
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl border border-emerald-100">
              <MapPin className="w-6 h-6" />
            </div>
          )}
          {activeTab === 'sales' && (
            <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl border border-amber-100">
              <ShoppingBag className="w-6 h-6" />
            </div>
          )}
          {activeTab === 'collections' && (
            <div className="p-3 bg-cyan-50 text-cyan-600 rounded-2xl border border-cyan-100">
              <DollarSign className="w-6 h-6" />
            </div>
          )}
          {(activeTab === 'followups' || activeTab === 'margins') && (
            <div className="p-3 bg-rose-50 text-rose-600 rounded-2xl border border-rose-100">
              <AlertCircle className="w-6 h-6" />
            </div>
          )}
          <div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900">
              {activeTab === 'visits' && "Today's Visits"}
              {activeTab === 'sales' && "Today's Sales"}
              {activeTab === 'collections' && "Today's Collections"}
              {(activeTab === 'followups' || activeTab === 'margins') && 'Pending Actions'}
            </h1>
            <p className="text-xs text-slate-500">
              {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
            </p>
          </div>
        </div>

        <div className="text-left sm:text-right">
          {activeTab === 'visits' && (
            <>
              <div className="text-2xl font-black text-slate-900">
                {today.completedVisits} <span className="text-xs font-semibold text-slate-500">/ {today.targetVisits} target</span>
              </div>
              <p className="text-[11px] font-bold text-emerald-700">{todayVisits.length} logged today</p>
            </>
          )}
          {activeTab === 'sales' && (
            <>
              <div className="text-2xl font-black text-slate-900">₹{today.ordersValue.toLocaleString('en-IN')}</div>
              <p className="text-[11px] text-slate-500">Booked across {salesVisits.length} visits</p>
            </>
          )}
          {activeTab === 'collections' && (
            <>
              <div className="text-2xl font-black text-slate-900">₹{today.collections.toLocaleString('en-IN')}</div>
              <p className="text-[11px] text-cyan-700 font-semibold">Cash & Online receipts</p>
            </>
          )}
          {(activeTab === 'followups' || activeTab === 'margins') && (
            <div className="flex items-center gap-4">
              <div>
                <div className="text-xl font-black text-amber-600">{pendingFollowUps}</div>
                <p className="text-[10px] text-slate-500">Follow-ups</p>
              </div>
              <div className="w-px h-7 bg-slate-200"></div>
              <div>
                <div className="text-xl font-black text-rose-600">{pendingMargins}</div>
                <p className="text-[10px] text-slate-500">Margin Queued</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Tabs for Pending Actions */}
      {(activeTab === 'followups' || activeTab === 'margins') && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => { setActiveTab('followups'); navigate('/sales/kpi/followups', { replace: true }); }}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
              activeTab === 'followups'
                ? 'bg-amber-500 text-slate-950 shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Follow-ups ({pendingFollowUps})
          </button>
          <button
            type="button"
            onClick={() => { setActiveTab('margins'); navigate('/sales/kpi/margins', { replace: true }); }}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
              activeTab === 'margins'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Margin Queued ({pendingMargins})
          </button>
        </div>
      )}

      {/* Detail List */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-3">
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-amber-500" />
            <span className="text-xs font-medium">Loading details...</span>
          </div>
        ) : (
          <>
            {activeTab === 'visits' && (
              todayVisits.length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs">
                  No visits logged yet today. Start with a GPS Check-In!
                </div>
              ) : (
                todayVisits.map((v) => {
                  const name = v.storeName || v.store?.name || v.store?.companyName || v.lead?.shopName || v.lead?.name || v.dealer?.businessName || v.dealer?.name || v.locationAddress || 'Store Visit';
                  const subAddress = v.store?.city || v.store?.address || v.locationAddress || '';
                  const isDone = Boolean(v.checkOutTime);
                  return (
                    <div key={v.id || v._id} className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">{name}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${isDone ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                            {isDone ? 'Completed' : 'In Progress'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {v.checkInTime ? new Date(v.checkInTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Logged'}
                          {v.purpose ? ` • ${v.purpose}` : ''}
                          {subAddress ? ` • ${subAddress}` : ''}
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

            {activeTab === 'sales' && (
              todayOrders.length === 0 && salesVisits.length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs">
                  No sales booked across field visits today yet.
                </div>
              ) : todayOrders.length > 0 ? (
                todayOrders.map((o) => (
                  <div key={o._id || o.id} className="p-3.5 rounded-2xl border border-amber-200/70 bg-amber-50/40 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{o.storeName || o.storeId?.name || 'Store Order'}</p>
                      <p className="text-[11px] text-slate-500">
                        {o.orderNo || 'Order'} &bull; {new Date(o.orderDate || o.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <span className="text-sm font-black text-amber-700">₹{parseFloat(o.totalAmount || 0).toLocaleString('en-IN')}</span>
                  </div>
                ))
              ) : (
                salesVisits.map((v) => {
                  const name = v.storeName || v.store?.name || v.lead?.shopName || v.lead?.name || v.dealer?.businessName || 'Store';
                  return (
                    <div key={v.id || v._id} className="p-3.5 rounded-2xl border border-amber-200/70 bg-amber-50/40 flex items-center justify-between gap-3">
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
              )
            )}

            {activeTab === 'collections' && (
              collectionVisits.length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs">
                  No cash or online receipts recorded today yet.
                </div>
              ) : (
                collectionVisits.map((v) => {
                  const name = v.store?.name || v.lead?.shopName || v.lead?.name || v.dealer?.businessName || 'Store';
                  return (
                    <div key={v.id} className="p-3.5 rounded-2xl border border-cyan-200/70 bg-cyan-50/40 flex items-center justify-between gap-3">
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
              )
            )}

            {activeTab === 'followups' && (
              followUps.length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs">
                  All caught up! No pending follow-ups due.
                </div>
              ) : (
                followUps.map((f) => {
                  const fid = f._id || f.id;
                  const storeLabel = f.storeId?.name ? ` · ${f.storeId.name}` : '';
                  return (
                  <div key={fid} className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{f.title || f.notes || f.type || 'Follow-Up Task'}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Due: {f.dueDate ? new Date(f.dueDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Today'}{storeLabel}
                      </p>
                      {f.notes && f.title && (
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{f.notes}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={completingId === fid}
                      onClick={() => handleCompleteFollowUp(fid)}
                      className="shrink-0 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      <span>{completingId === fid ? 'Saving...' : 'Done'}</span>
                    </button>
                  </div>
                );
                })
              )
            )}

            {activeTab === 'margins' && (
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

      {/* Primary Footer Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {activeTab === 'visits' && (
          <>
            <button
              type="button"
              onClick={() => navigate('/sales/visits')}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
            >
              All Visits
            </button>
            <button
              type="button"
              onClick={() => navigate('/sales/checkin')}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>GPS Check-In</span>
            </button>
          </>
        )}
        {activeTab === 'sales' && (
          <button
            type="button"
            onClick={() => navigate('/sales/orders')}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Book Order</span>
          </button>
        )}
        {activeTab === 'collections' && (
          <button
            type="button"
            onClick={() => navigate('/sales/collections')}
            className="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>Record Collection</span>
          </button>
        )}
        {activeTab === 'followups' && (
          <button
            type="button"
            onClick={() => navigate('/sales/follow-ups')}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Open Follow-Ups</span>
          </button>
        )}
        {activeTab === 'margins' && (
          <button
            type="button"
            onClick={() => navigate('/sales/pricing')}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Open Price Simulator</span>
          </button>
        )}
      </div>
    </div>
  );
}
