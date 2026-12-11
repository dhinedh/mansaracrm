// src/components/ReturnReceiveModal.jsx — Embedded Return Receive & Inspection Separation Modal
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  RotateCcw, CheckCircle2, XCircle, X, Package, Warehouse,
  Boxes, AlertTriangle, Truck, Building2, RefreshCw, ExternalLink
} from 'lucide-react';
import { Link } from 'react-router-dom';

const DEST_OPTIONS = [
  {
    value: 'WAREHOUSE_STOCK',
    label: 'Finished Warehouse Stock (Sellable)',
    desc: 'Adds verified saleable units back into Finished Goods batches & FIFO stock.',
    tone: 'border-emerald-300 bg-emerald-50 text-emerald-800'
  },
  {
    value: 'RAW_INVENTORY',
    label: 'Inventories — Inspection Hold',
    desc: 'Holds returned items inside Inventories (QC Hold) without affecting sellable stock.',
    tone: 'border-amber-300 bg-amber-50 text-amber-800'
  },
  {
    value: 'DAMAGED_SCRAP',
    label: 'Inventories — Damaged / Scrap Bay',
    desc: 'Quarantines damaged or expired goods separately from sellable warehouse stock.',
    tone: 'border-rose-300 bg-rose-50 text-rose-800'
  }
];

export default function ReturnReceiveModal({
  isOpen,
  onClose,
  defaultMode = 'STOCK', // 'STOCK' -> WAREHOUSE_STOCK | 'INVENTORY' -> RAW_INVENTORY
  onSuccess
}) {
  const [returns, setReturns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const [receiveDest, setReceiveDest] = useState(
    defaultMode === 'INVENTORY' ? 'RAW_INVENTORY' : 'WAREHOUSE_STOCK'
  );
  const [notes, setNotes] = useState('');
  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState({ text: '', type: '' });

  const loadPending = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/returns', { params: { status: 'PENDING' } });
      const list = (res.data?.data || []).filter(r => r.type !== 'STORE_TO_DEALER');
      setReturns(list);
      if (list.length > 0 && (!selected || !list.some(x => x.id === selected.id))) {
        setSelected(list[0]);
      } else if (list.length === 0) {
        setSelected(null);
      }
    } catch (err) {
      setFeedback({ text: err.response?.data?.message || 'Failed to load pending returns', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setReceiveDest(defaultMode === 'INVENTORY' ? 'RAW_INVENTORY' : 'WAREHOUSE_STOCK');
      setNotes('');
      setFeedback({ text: '', type: '' });
      loadPending();
    }
  }, [isOpen, defaultMode]);

  useEffect(() => {
    if (!selected) return;
    const hasDamaged = (selected.items || []).some(
      it => ['DAMAGED', 'EXPIRED'].includes(String(it.condition || '').toUpperCase())
    );
    if (hasDamaged) {
      setReceiveDest('DAMAGED_SCRAP');
    } else {
      setReceiveDest(defaultMode === 'INVENTORY' ? 'RAW_INVENTORY' : 'WAREHOUSE_STOCK');
    }
  }, [selected?.id]);

  const handleDecision = async (status) => {
    if (!selected) return;
    setProcessing(true);
    setFeedback({ text: '', type: '' });
    try {
      await axios.put(`/returns/${selected.id}/status`, {
        status,
        receiveDestination: status === 'APPROVED' ? receiveDest : undefined,
        notes: notes || (status === 'APPROVED'
          ? `Received via ${defaultMode === 'INVENTORY' ? 'Inventories Hold' : 'Stock Management'} (${receiveDest})`
          : 'Rejected during inspection')
      });
      setFeedback({
        text: `${selected.returnNo} ${status === 'APPROVED' ? `received into ${receiveDest.replace('_', ' ')}` : 'rejected'}.`,
        type: 'success'
      });
      setNotes('');
      await loadPending();
      if (onSuccess) onSuccess();
    } catch (err) {
      setFeedback({ text: err.response?.data?.message || 'Failed to process return', type: 'error' });
    } finally {
      setProcessing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-rose-500/20 text-rose-300 shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black truncate">
                {defaultMode === 'INVENTORY'
                  ? 'Receive Returned / Hold Inventory'
                  : 'Receive Saleable Returns to Stock'}
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Verify Dealer & Delivery returns and route cleanly between Finished Stock vs Inventories Hold/Scrap
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/admin/reports?tab=returns"
              onClick={onClose}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Returns Report
            </Link>
            <button onClick={loadPending} className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer" title="Refresh">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button onClick={onClose} className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {feedback.text && (
            <div className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 border ${
              feedback.type === 'error' ? 'bg-rose-50 text-rose-800 border-rose-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}>
              {feedback.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex justify-center">
              <div className="w-7 h-7 rounded-full border-2 border-rose-600 border-t-transparent animate-spin" />
            </div>
          ) : returns.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <RotateCcw className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">No Pending Returns to Receive</p>
              <p className="text-xs text-slate-500">All dealer and delivery returns have been inspected. View history inside Reports.</p>
              <Link
                to="/admin/reports?tab=returns"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold mt-2"
              >
                Open Returns Log in Reports
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Left Queue */}
              <div className="md:col-span-5 space-y-2 max-h-64 md:max-h-96 overflow-y-auto pr-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Pending Inspection ({returns.length})
                </p>
                {returns.map((r) => {
                  const isSel = selected?.id === r.id;
                  const totalQty = (r.items || []).reduce((s, i) => s + Number(i.quantity || 0), 0);
                  const isDelivery = r.type === 'DELIVERY_RETURN';
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelected(r)}
                      className={`w-full text-left p-3 rounded-2xl border transition cursor-pointer ${
                        isSel ? 'border-rose-500 bg-rose-50/70 shadow-sm' : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-900">{r.returnNo}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                          isDelivery ? 'bg-indigo-100 text-indigo-700' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {isDelivery ? 'DELIVERY RETURN' : 'DEALER RETURN'}
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-slate-600 mt-1 flex items-center gap-1 truncate">
                        {isDelivery ? <Truck className="w-3 h-3 shrink-0" /> : <Building2 className="w-3 h-3 shrink-0" />}
                        <span className="truncate">
                          {isDelivery
                            ? `${r.employeeUser?.name || 'Delivery'} • ${r.dispatch?.dispatchNo || ''}`
                            : (r.dealer?.companyName || 'Dealer')}
                        </span>
                      </p>
                      <p className="text-[10px] text-slate-500 mt-1">
                        {totalQty} units • {(r.items || []).map(i => i.productName || i.product?.name || 'Item').join(', ')}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Right Receive Action Panel */}
              {selected && (
                <div className="md:col-span-7 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-black text-slate-900">{selected.returnNo}</p>
                      <p className="text-[11px] text-slate-500">
                        {selected.type === 'DELIVERY_RETURN'
                          ? `Dispatch ${selected.dispatch?.dispatchNo || '-'} (${selected.dispatch?.customerName || 'Customer'})`
                          : `Dealer: ${selected.dealer?.companyName || '-'}`}
                      </p>
                    </div>
                    <span className="text-[10px] font-bold text-slate-400">
                      {new Date(selected.createdAt).toLocaleDateString('en-IN')}
                    </span>
                  </div>

                  {/* Items */}
                  <div className="space-y-1.5">
                    {(selected.items || []).map((it, idx) => (
                      <div key={idx} className="bg-white border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">{it.productName || it.product?.name || 'Product'}</p>
                          <p className="text-[10px] text-slate-500">
                            {it.batchId ? `Batch ${it.batchId} • ` : ''}{it.reason || 'Return'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-black text-slate-900">{it.quantity}</span>
                          {it.condition && (
                            <span className={`block text-[9px] font-black ${
                              it.condition === 'SALEABLE' ? 'text-emerald-600' : 'text-rose-600'
                            }`}>{it.condition}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Target Routing */}
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                      Route Received Stock To
                    </label>
                    {DEST_OPTIONS.map((opt) => (
                      <label
                        key={opt.value}
                        className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition text-xs ${
                          receiveDest === opt.value ? opt.tone : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="receiveDest"
                          value={opt.value}
                          checked={receiveDest === opt.value}
                          onChange={() => setReceiveDest(opt.value)}
                          className="mt-0.5 accent-rose-600"
                        />
                        <div>
                          <p className="font-black leading-tight">{opt.label}</p>
                          <p className="text-[10px] opacity-80 mt-0.5">{opt.desc}</p>
                        </div>
                      </label>
                    ))}
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                      Inspection Notes
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Condition verified, batch checked..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-rose-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => handleDecision('APPROVED')}
                      className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{processing ? 'Saving...' : 'Confirm Receive'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => handleDecision('REJECTED')}
                      className="py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-50 text-rose-700 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject Return</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
