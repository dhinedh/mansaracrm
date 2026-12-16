// src/pages/sales/SalesCompetitorPage.jsx
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  ShieldAlert,
  Store,
  Tag,
  Plus,
  Search,
  IndianRupee,
  RefreshCw,
  CheckCircle2,
  ArrowLeft
} from 'lucide-react';

export default function SalesCompetitorPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const prefillStoreId = location.state?.storeId || '';
  const prefillStoreName = location.state?.storeName || '';

  const [intelList, setIntelList] = useState([]);
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');

  const [storeId, setStoreId] = useState(prefillStoreId);
  const [storeName, setStoreName] = useState(prefillStoreName);
  const [competitorBrand, setCompetitorBrand] = useState('');
  const [productName, setProductName] = useState('');
  const [packSize, setPackSize] = useState('');
  const [mrp, setMrp] = useState('');
  const [retailerPrice, setRetailerPrice] = useState('');
  const [schemes, setSchemes] = useState('');
  const [customerFeedback, setCustomerFeedback] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [intelRes, shopsRes] = await Promise.all([
        axios.get('/field-sales/competitor-intel').catch(() => ({ data: { data: [] } })),
        axios.get('/field-sales/shops').catch(() => ({ data: { data: [] } }))
      ]);
      if (intelRes.data?.success) setIntelList(intelRes.data.data || []);
      if (shopsRes.data?.success) {
        const list = shopsRes.data.data || [];
        setShops(list);
        if (prefillStoreId && !prefillStoreName) {
          const match = list.find(s => String(s._id || s.id) === String(prefillStoreId));
          if (match) setStoreName(match.name || '');
        }
      }
    } catch (err) {
      console.error('Failed to load competitor intel:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleStoreChange = (id) => {
    setStoreId(id);
    const match = shops.find(s => String(s._id || s.id) === String(id));
    setStoreName(match?.name || '');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!competitorBrand.trim() || !productName.trim()) {
      alert('Please enter competitor brand and product name');
      return;
    }
    setSubmitting(true);
    try {
      const res = await axios.post('/field-sales/competitor-intel', {
        storeId: storeId || null,
        storeName: storeName || 'Market Store',
        competitorBrand: competitorBrand.trim(),
        productName: productName.trim(),
        packSize: packSize.trim(),
        mrp: mrp ? parseFloat(mrp) : 0,
        retailerPrice: retailerPrice ? parseFloat(retailerPrice) : 0,
        schemes: schemes.trim(),
        customerFeedback: customerFeedback.trim()
      });
      if (res.data?.success) {
        alert('Competitor intelligence submitted to Admin feed!');
        setCompetitorBrand('');
        setProductName('');
        setPackSize('');
        setMrp('');
        setRetailerPrice('');
        setSchemes('');
        setCustomerFeedback('');
        loadData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save competitor intel');
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = intelList.filter(i => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      i.competitorBrand?.toLowerCase().includes(q) ||
      i.productName?.toLowerCase().includes(q) ||
      i.storeName?.toLowerCase().includes(q) ||
      i.schemes?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 block">
            Field Market Intelligence
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900">
            Competitor Intelligence Reporting
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Capture competitor pricing, trade schemes, and shelf observations — synced directly to Admin Competitor Feed.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {prefillStoreId && (
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Visit</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadData}
            className="p-2 bg-white border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Submission Form */}
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5 text-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
          <ShieldAlert className="w-4 h-4 text-rose-600" />
          <h2 className="text-sm font-black text-slate-900">Log Competitor Observation</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-slate-700 uppercase text-[10px] mb-1">Store / Outlet</label>
            <select
              value={storeId}
              onChange={(e) => handleStoreChange(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
            >
              <option value="">General Market / Custom Store</option>
              {shops.map(s => (
                <option key={s._id || s.id} value={s._id || s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 uppercase text-[10px] mb-1">Store Name (Optional override)</label>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="e.g. Sri Murugan Super Market"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-bold text-slate-700 uppercase text-[10px] mb-1">Competitor Brand *</label>
            <input
              type="text"
              required
              value={competitorBrand}
              onChange={(e) => setCompetitorBrand(e.target.value)}
              placeholder="e.g. Manna / Aashirvaad"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 uppercase text-[10px] mb-1">Competitor Product *</label>
            <input
              type="text"
              required
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="e.g. Ragi Malt / Health Mix"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 uppercase text-[10px] mb-1">Pack Size</label>
            <input
              type="text"
              value={packSize}
              onChange={(e) => setPackSize(e.target.value)}
              placeholder="e.g. 250g / 500g"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-bold text-slate-700 uppercase text-[10px] mb-1">MRP (₹)</label>
            <input
              type="number"
              min="0"
              step="any"
              value={mrp}
              onChange={(e) => setMrp(e.target.value)}
              placeholder="0"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 uppercase text-[10px] mb-1">Retailer Rate (₹)</label>
            <input
              type="number"
              min="0"
              step="any"
              value={retailerPrice}
              onChange={(e) => setRetailerPrice(e.target.value)}
              placeholder="0"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block font-bold text-slate-700 uppercase text-[10px] mb-1">Schemes / Offers</label>
            <input
              type="text"
              value={schemes}
              onChange={(e) => setSchemes(e.target.value)}
              placeholder="e.g. 10+1 free / 15% margin"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-slate-700 uppercase text-[10px] mb-1">Store Owner Feedback &amp; Shelf Remarks</label>
          <textarea
            rows="2"
            value={customerFeedback}
            onChange={(e) => setCustomerFeedback(e.target.value)}
            placeholder="Shelf visibility, fast-moving pack sizes, retailer preference..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto px-5 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-black rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{submitting ? 'Submitting...' : 'Submit Competitor Intel'}</span>
        </button>
      </form>

      {/* Recent Feed */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-black text-slate-900">Recent Competitor Reports ({filtered.length})</h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand, product, store..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-6">No competitor intel logged yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {filtered.map((item) => (
              <div key={item._id || item.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-rose-700 flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5" /> {item.competitorBrand}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN') : ''}
                  </span>
                </div>
                <p className="font-bold text-slate-900">
                  {item.productName} {item.packSize ? `(${item.packSize})` : ''}
                </p>
                {item.storeName && (
                  <p className="text-[11px] text-slate-600 flex items-center gap-1">
                    <Store className="w-3 h-3 text-slate-400" /> {item.storeName}
                  </p>
                )}
                <div className="flex items-center gap-3 text-[11px] text-slate-700">
                  <span className="flex items-center gap-0.5"><IndianRupee className="w-3 h-3" /> MRP: <strong>₹{item.mrp || 0}</strong></span>
                  <span>Retail Rate: <strong>₹{item.retailerPrice || 0}</strong></span>
                </div>
                {item.schemes && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg">
                    Scheme: {item.schemes}
                  </p>
                )}
                {item.customerFeedback && (
                  <p className="text-[11px] text-slate-600 italic">{item.customerFeedback}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
