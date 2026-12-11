// src/pages/admin/AdminDeliveryDetailsPage.jsx
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  ArrowLeft,
  Truck,
  MapPin,
  FileText,
  Download,
  Package,
  CheckCircle2,
  Camera,
  RotateCcw,
  ShieldCheck,
  Clock,
  ExternalLink
} from 'lucide-react';
import { BACKEND_URL } from '../../store/authStore';

export default function AdminDeliveryDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [bundle, setBundle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });
  const [adjReason, setAdjReason] = useState('');
  const [adjValues, setAdjValues] = useState({});

  useEffect(() => {
    fetchDetails();
  }, [id]);

  const fetchDetails = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`/dispatches/${id}`);
      const data = res.data?.data;
      setBundle(data);
      const initAdj = {};
      (data?.custody || []).forEach(c => {
        initAdj[c._id] = c.adjustedQty || 0;
      });
      setAdjValues(initAdj);
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed loading delivery details', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleInvoicePdf = async (download = false) => {
    try {
      const res = await axios.get(`/dispatches/${id}/invoice-pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: res.headers['content-type'] || 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      if (download) {
        const a = document.createElement('a');
        a.href = url;
        a.download = `Original_Invoice_${bundle?.dispatch?.invoiceNo || id}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        window.open(url, '_blank');
      }
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Unable to load original invoice PDF', type: 'error' });
    }
  };

  const handleVerifyReturn = async (returnId, verificationStatus) => {
    setBusy(true);
    try {
      await axios.post(`/dispatches/returns/${returnId}/verify`, { verificationStatus });
      setMessage({ text: `Return ${verificationStatus.toLowerCase()} successfully`, type: 'success' });
      await fetchDetails();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed verifying return', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleReconcile = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const adjustments = (bundle?.custody || []).map(c => ({
        custodyId: c._id,
        productId: c.productId?._id || c.productId,
        adjustedQty: Number(adjValues[c._id] || 0),
        reason: adjReason || 'Admin verified reconciliation'
      }));
      await axios.post(`/dispatches/${id}/reconcile`, { adjustments, discrepancyNotes: adjReason });
      setMessage({ text: 'Custody reconciliation saved!', type: 'success' });
      await fetchDetails();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Reconciliation failed', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="py-16 text-center text-xs font-bold text-slate-400">Loading Complete Delivery Details...</div>;

  const dsp = bundle?.dispatch;
  if (!dsp) return <div className="p-8 text-center text-rose-600 font-bold">{message.text || 'Dispatch not found'}</div>;

  const mapsUrl = dsp.gpsLat != null && dsp.gpsLng != null
    ? `https://www.google.com/maps?q=${dsp.gpsLat},${dsp.gpsLng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dsp.deliveryAddress || dsp.shopName || dsp.customerName)}`;

  return (
    <div className="space-y-5 pb-12 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => navigate('/admin/dispatches')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 font-bold text-slate-700 cursor-pointer">
          <ArrowLeft className="w-4 h-4" /> All Dispatches
        </button>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full font-black uppercase bg-rose-50 text-rose-700 border border-rose-200">{dsp.status}</span>
          <span className="px-3 py-1 rounded-full font-black uppercase bg-indigo-50 text-indigo-700 border border-indigo-200">Recon: {dsp.reconciliationStatus}</span>
        </div>
      </div>

      {message.text && (
        <div className={`p-3 rounded-xl font-semibold border ${message.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'}`}>
          {message.text}
        </div>
      )}

      {/* 1. Dispatch Info & 2. Customer Info */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <h3 className="font-black text-slate-800 uppercase flex items-center gap-1.5"><Truck className="w-4 h-4 text-rose-600" /> 1. Dispatch Information</h3>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div>Dispatch ID: <strong className="font-mono text-rose-600">{dsp.dispatchNo}</strong></div>
            <div>Source: <strong>{dsp.orderSource}</strong></div>
            <div>Employee: <strong>{dsp.assignedEmployeeId ? `${dsp.assignedEmployeeId.name} (${dsp.assignedEmployeeId.employeeId})` : 'Unassigned'}</strong></div>
            <div>Delivery Date: <strong>{dsp.scheduledDeliveryDate ? new Date(dsp.scheduledDeliveryDate).toLocaleDateString('en-IN') : '-'}</strong></div>
            <div>Order Date: <strong>{new Date(dsp.orderDate).toLocaleDateString('en-IN')}</strong></div>
            <div>Stock Taken: <strong>{dsp.stockTakenAt ? new Date(dsp.stockTakenAt).toLocaleString('en-IN') : 'Pending'}</strong></div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <h3 className="font-black text-slate-800 uppercase flex items-center gap-1.5"><MapPin className="w-4 h-4 text-rose-600" /> 2. Customer &amp; 8. GPS Location</h3>
          <p className="font-black text-sm text-slate-900">{dsp.shopName || dsp.customerName}</p>
          <p className="text-slate-600">{dsp.deliveryAddress || 'Address on file'} • Phone: <strong>{dsp.customerPhone || '-'}</strong></p>
          <div className="flex items-center justify-between pt-1">
            <span className="font-mono text-[11px] text-slate-500">GPS: {dsp.gpsLat != null && dsp.gpsLng != null ? `${dsp.gpsLat}, ${dsp.gpsLng}` : 'Not pinned'}</span>
            <a href={mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-600 font-bold hover:underline">
              Open Maps <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>

      {/* 3. Original Invoice & 4. Products */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-black text-slate-800 uppercase flex items-center gap-1.5"><FileText className="w-4 h-4 text-rose-600" /> 3. Original Invoice ({dsp.invoiceNo})</h3>
            <p className="text-[11px] text-slate-500">
              Invoice Date: {bundle?.invoice?.invoiceDate ? new Date(bundle.invoice.invoiceDate).toLocaleDateString('en-IN') : '-'} • Total Amount: <strong>₹{Number(bundle?.invoice?.totalAmount || 0).toLocaleString('en-IN')}</strong> • Invoice Status: <strong>{bundle?.invoice?.status}</strong>
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => handleInvoicePdf(false)} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">
              <FileText className="w-3.5 h-3.5" /> View Original Invoice
            </button>
            <button type="button" onClick={() => handleInvoicePdf(true)} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-600 text-white font-bold cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Download Invoice PDF
            </button>
          </div>
        </div>

        <h4 className="font-black text-slate-700 uppercase flex items-center gap-1.5"><Package className="w-3.5 h-3.5" /> 4. Product Details &amp; 5. FIFO Allocations &amp; 6. Stock Outward</h4>
        <div className="space-y-2">
          {(dsp.items || []).map((it, idx) => (
            <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900">{it.productName} ({it.sku || '-'})</p>
                <span className="text-[11px] text-slate-500">Confirmed: {it.confirmedByEmployee ? 'Yes' : 'No'}</span>
              </div>
              <div className="flex gap-4 text-[11px]">
                <span>Req: <strong>{it.requiredQty}</strong></span>
                <span>Alloc: <strong className="text-indigo-700">{it.allocatedQty}</strong></span>
                <span>Del: <strong className="text-emerald-700">{it.deliveredQty}</strong></span>
                <span>Ret: <strong className="text-amber-700">{it.returnedQty}</strong></span>
              </div>
            </div>
          ))}
        </div>

        {(bundle?.allocations || []).length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2">
            {bundle.allocations.map((a, idx) => (
              <div key={idx} className="p-2.5 rounded-xl bg-indigo-50/50 border border-indigo-100 text-[11px] flex justify-between">
                <span><strong>{a.productId?.name || 'Item'}</strong> • Stock {a.stockId} • Batch {a.batchId}</span>
                <strong className="text-indigo-800">{a.allocatedQty} ({a.status})</strong>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 7. Delivery Confirmation & 9. Delivery Proof Photo */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <h3 className="font-black text-slate-800 uppercase flex items-center gap-1.5"><Camera className="w-4 h-4 text-emerald-600" /> 7. Delivery Confirmation &amp; 9. Photo Proof</h3>
          {bundle?.proof ? (
            <div className="space-y-2">
              <p><strong>Delivered At:</strong> {new Date(bundle.proof.deliveredAt).toLocaleString('en-IN')}</p>
              <p><strong>Remarks:</strong> {bundle.proof.remarks}</p>
              <p><strong>GPS Proof:</strong> {bundle.proof.latitude != null ? `${bundle.proof.latitude}, ${bundle.proof.longitude}` : 'N/A'}</p>
              {bundle.proof.photoUrl && (
                <img
                  src={bundle.proof.photoUrl.startsWith('http') ? bundle.proof.photoUrl : `${BACKEND_URL}${bundle.proof.photoUrl}`}
                  alt="Delivery Proof"
                  className="w-full max-h-56 object-cover rounded-xl border border-slate-200"
                />
              )}
            </div>
          ) : (
            <p className="text-slate-400 italic py-4">Delivery proof not uploaded yet.</p>
          )}
        </div>

        {/* 10. Return Stock Information */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <h3 className="font-black text-slate-800 uppercase flex items-center gap-1.5"><RotateCcw className="w-4 h-4 text-amber-600" /> 10. Return Stock Verification</h3>
          {(bundle?.returns || []).length === 0 ? (
            <p className="text-slate-400 italic py-4">No stock returns logged for this dispatch.</p>
          ) : (
            bundle.returns.map(r => (
              <div key={r.id || r._id} className="p-3 rounded-xl bg-amber-50/50 border border-amber-200 space-y-1.5">
                <div className="flex justify-between">
                  <strong className="font-mono text-rose-700">{r.returnNo}</strong>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-white border border-amber-300">{r.verificationStatus || r.status}</span>
                </div>
                <p>{(r.items || []).map(i => `${i.productId?.name || i.productName} x ${i.quantity} (${i.condition || 'SALEABLE'})`).join(', ')}</p>
                <p className="text-slate-500">Notes: {r.notes}</p>
                {(r.verificationStatus === 'PENDING_INSPECTION' || r.status === 'PENDING') && (
                  <div className="flex gap-2 pt-1">
                    <button type="button" disabled={busy} onClick={() => handleVerifyReturn(r.id || r._id, 'VERIFIED')} className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">
                      Verify &amp; Restore
                    </button>
                    <button type="button" disabled={busy} onClick={() => handleVerifyReturn(r.id || r._id, 'REJECTED')} className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer">
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* 11. Custody Reconciliation & Employee Activity History */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <form onSubmit={handleReconcile} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <h3 className="font-black text-slate-800 uppercase flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-rose-600" /> Employee Custody Reconciliation</h3>
          <p className="text-[11px] text-slate-500">Formula: Stock Taken = Delivered + Returned + Remaining + Approved Adjustments</p>
          {(bundle?.custody || []).length === 0 ? (
            <p className="text-slate-400 italic">Stock not yet transferred to employee custody.</p>
          ) : (
            <>
              {bundle.custody.map(c => (
                <div key={c._id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>{c.productId?.name} ({c.batchId})</span>
                    <span className={c.remainingQty > 0 ? 'text-rose-600' : 'text-emerald-700'}>Rem: {c.remainingQty}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span>Taken {c.takenQty} • Del {c.deliveredQty} • Ret {c.returnedQty}</span>
                    <label className="inline-flex items-center gap-1">
                      Adj:
                      <input
                        type="number"
                        value={adjValues[c._id] ?? 0}
                        onChange={(e) => setAdjValues(prev => ({ ...prev, [c._id]: e.target.value }))}
                        className="w-16 px-2 py-1 border border-slate-200 rounded bg-white text-right font-bold"
                      />
                    </label>
                  </div>
                </div>
              ))}
              <input
                type="text"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Adjustment / reconciliation reason"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
              />
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">
                <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" /> Save Reconciliation
              </button>
            </>
          )}
        </form>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h3 className="font-black text-slate-800 uppercase flex items-center gap-1.5"><Clock className="w-4 h-4 text-slate-600" /> 11. Employee Activity &amp; Date History</h3>
          {(bundle?.dateChanges || []).map((dc, i) => (
            <div key={`dc${i}`} className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px]">
              <strong>Date Rescheduled:</strong> {new Date(dc.originalDate).toLocaleDateString('en-IN')} → {new Date(dc.newDate).toLocaleDateString('en-IN')} ({dc.reason})
            </div>
          ))}
          {(bundle?.activityHistory || []).map((log, i) => (
            <div key={i} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex justify-between gap-2 text-[11px]">
              <div>
                <strong className="text-slate-800">{log.action}</strong>
                <p className="text-slate-500">{log.details}</p>
              </div>
              <span className="text-slate-400 shrink-0">{new Date(log.createdAt).toLocaleString('en-IN')}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
