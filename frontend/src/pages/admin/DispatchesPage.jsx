// src/pages/admin/DispatchesPage.jsx
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import {
  Truck,
  Plus,
  Search,
  UserCheck,
  Eye,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  X,
  MapPin
} from 'lucide-react';

export default function DispatchesPage() {
  const [tab, setTab] = useState('dispatches'); // 'dispatches' | 'returns' | 'reconciliation'
  const [dispatches, setDispatches] = useState([]);
  const [deliveryPersons, setDeliveryPersons] = useState([]);
  const [returnsList, setReturnsList] = useState([]);
  const [custodyRows, setCustodyRows] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState({ text: '', type: '' });

  // Assign Modal
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignForm, setAssignForm] = useState({ employeeId: '', scheduledDeliveryDate: '', gpsLat: '', gpsLng: '' });
  const [assigning, setAssigning] = useState(false);

  // External Order Modal
  const [showExtModal, setShowExtModal] = useState(false);
  const [extForm, setExtForm] = useState({
    orderSource: 'AMAZON',
    externalOrderRef: '',
    externalInvoiceNo: '',
    customerName: '',
    customerPhone: '',
    deliveryAddress: '',
    scheduledDeliveryDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
    assignedEmployeeId: '',
    orderRemarks: '',
    items: [{ productId: '', quantity: 1 }]
  });
  const [creatingExt, setCreatingExt] = useState(false);

  useEffect(() => {
    fetchAll();
  }, [tab, statusFilter]);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [dspRes, dpRes, prodRes] = await Promise.all([
        axios.get('/dispatches', { params: { status: statusFilter !== 'ALL' ? statusFilter : undefined, search: search || undefined } }),
        axios.get('/dispatches/assignable-staff').catch(() => axios.get('/delivery-persons', { params: { status: 'active' } })),
        axios.get('/products', { params: { limit: 500, status: 'active' } }).catch(() => ({ data: { data: [] } }))
      ]);
      setDispatches(dspRes.data?.data || []);
      setDeliveryPersons(dpRes.data?.data || []);
      setProducts(prodRes.data?.data || []);

      if (tab === 'returns') {
        const retRes = await axios.get('/returns', { params: { type: 'DELIVERY_RETURN' } });
        setReturnsList(retRes.data?.data || []);
      } else if (tab === 'reconciliation') {
        const recRes = await axios.get('/dispatches/reconciliation-summary');
        setCustodyRows(recRes.data?.data || []);
      }
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to load dispatches', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleCheckUnclaimed = async () => {
    try {
      const res = await axios.post('/dispatches/check-unclaimed', { maxAgeMinutes: 0 });
      setMessage({ text: res.data?.message || 'Checked unclaimed deliveries', type: 'success' });
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed checking unclaimed alerts', type: 'error' });
    }
  };

  const openAssignModal = (dsp) => {
    setAssignTarget(dsp);
    setAssignForm({
      employeeId: dsp.assignedEmployeeId?._id || dsp.assignedEmployeeId || '',
      scheduledDeliveryDate: dsp.scheduledDeliveryDate
        ? new Date(dsp.scheduledDeliveryDate).toISOString().split('T')[0]
        : new Date(Date.now() + 86400000).toISOString().split('T')[0],
      gpsLat: dsp.gpsLat ?? '',
      gpsLng: dsp.gpsLng ?? ''
    });
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    setAssigning(true);
    try {
      await axios.post(`/dispatches/${assignTarget._id || assignTarget.id}/assign`, assignForm);
      setMessage({ text: `Assigned ${assignTarget.dispatchNo} and notified Delivery Person!`, type: 'success' });
      setAssignTarget(null);
      await fetchAll();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Assignment failed', type: 'error' });
    } finally {
      setAssigning(false);
    }
  };

  const handleCreateExternal = async (e) => {
    e.preventDefault();
    setCreatingExt(true);
    try {
      await axios.post('/dispatches/external-order', extForm);
      setMessage({ text: 'External order invoice & dispatch created!', type: 'success' });
      setShowExtModal(false);
      await fetchAll();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed creating external order', type: 'error' });
    } finally {
      setCreatingExt(false);
    }
  };

  const handleVerifyReturn = async (returnId, verificationStatus) => {
    try {
      await axios.post(`/dispatches/returns/${returnId}/verify`, { verificationStatus });
      setMessage({ text: `Return ${verificationStatus.toLowerCase()} & inventory updated.`, type: 'success' });
      await fetchAll();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Verification failed', type: 'error' });
    }
  };

  const filteredDispatches = dispatches.filter(d => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (d.dispatchNo || '').toLowerCase().includes(q) ||
      (d.invoiceNo || '').toLowerCase().includes(q) ||
      (d.customerName || '').toLowerCase().includes(q) ||
      (d.shopName || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Truck className="w-6 h-6 text-rose-600" />
            <span>Dispatch Management &amp; Delivery Control</span>
          </h2>
          <p className="text-slate-500 text-xs">
            Allocate or reassign Sales Executives (&amp; Delivery Staff), inspect FIFO/custom stock dispatches, log Amazon/external orders &amp; reconcile custody.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleCheckUnclaimed}
            className="inline-flex items-center gap-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold px-3 py-2.5 rounded-xl cursor-pointer"
          >
            Alert Unclaimed
          </button>
          <Link
            to="/admin/delivery-persons"
            className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold px-3 py-2.5 rounded-xl"
          >
            Legacy Delivery IDs
          </Link>
          <button
            type="button"
            onClick={() => setShowExtModal(true)}
            className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 py-2.5 rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Manual / External Order
          </button>
        </div>
      </div>

      {message.text && (
        <div className={`px-4 py-3 rounded-xl font-semibold flex items-center gap-2 border ${
          message.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message.text}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'dispatches', label: 'Dispatch Queue', icon: Truck },
          { id: 'returns', label: 'Return Verification', icon: RotateCcw },
          { id: 'reconciliation', label: 'Employee Stock Reconciliation', icon: ShieldCheck }
        ].map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer ${
                tab === t.id ? 'bg-rose-600 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'dispatches' && (
        <>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Dispatch #, Invoice #, Customer..."
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
              />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold">
              <option value="ALL">All Statuses</option>
              <option value="PENDING_ASSIGNMENT">Pending Assignment</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="STOCK_ALLOCATED">Stock Allocated</option>
              <option value="STOCK_CONFIRMED">Stock Confirmed</option>
              <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
              <option value="DELIVERED">Delivered</option>
              <option value="RETURN_SUBMITTED">Return Submitted</option>
              <option value="RECONCILED">Reconciled</option>
            </select>
          </div>

          <div className="space-y-3">
            {loading ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-400">Loading dispatches...</div>
            ) : filteredDispatches.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-400 italic">No dispatches found.</div>
            ) : (
              filteredDispatches.map(d => (
                <div key={d._id || d.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-rose-600 text-sm">{d.dispatchNo}</span>
                        <span className="font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">Inv: {d.invoiceNo}</span>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {d.orderSource}
                        </span>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          {d.status}
                        </span>
                      </div>
                      <h3 className="text-sm font-black text-slate-900 mt-1">{d.shopName || d.customerName}</h3>
                      <p className="text-[11px] text-slate-500 flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {d.deliveryAddress || 'Address on file'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!['OUT_FOR_DELIVERY', 'DELIVERED', 'RECONCILED', 'CANCELLED'].includes(d.status) && (
                        <button
                          type="button"
                          onClick={() => openAssignModal(d)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" /> {d.assignedEmployeeId ? 'Reassign' : 'Assign Delivery'}
                        </button>
                      )}
                      <Link
                        to={`/admin/dispatches/${d._id || d.id}`}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
                      >
                        <Eye className="w-3.5 h-3.5" /> Delivery Details
                      </Link>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600">
                    <div>Employee: <strong>{d.assignedEmployeeId ? `${d.assignedEmployeeId.name} (${d.assignedEmployeeId.employeeId})` : 'Unassigned'}</strong></div>
                    <div>Delivery Date: <strong>{d.scheduledDeliveryDate ? new Date(d.scheduledDeliveryDate).toLocaleDateString('en-IN') : '-'}</strong></div>
                    <div>Cartons: <strong>{d.totalCartons || 0}</strong></div>
                    <div className="sm:text-right">Items: <strong>{(d.items || []).map(i => `${i.productName} x${i.requiredQty}`).join(', ')}</strong></div>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {tab === 'returns' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          {returnsList.length === 0 ? (
            <p className="py-8 text-center text-slate-400 italic">No Delivery Returns waiting inspection.</p>
          ) : (
            returnsList.map(r => (
              <div key={r.id || r._id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-black text-rose-600">{r.returnNo}</span>
                  <p className="font-bold text-slate-800">{(r.items || []).map(i => `${i.productName || 'Item'} x ${i.quantity} (${i.condition || 'SALEABLE'})`).join(', ')}</p>
                  <p className="text-[11px] text-slate-500">Status: <strong>{r.verificationStatus || r.status}</strong> • {r.notes}</p>
                </div>
                {(r.verificationStatus === 'PENDING_INSPECTION' || r.status === 'PENDING') && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => handleVerifyReturn(r.id || r._id, 'VERIFIED')} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">
                      Verify &amp; Receive
                    </button>
                    <button type="button" onClick={() => handleVerifyReturn(r.id || r._id, 'REJECTED')} className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold cursor-pointer">
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'reconciliation' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          {custodyRows.length === 0 ? (
            <p className="py-8 text-center text-slate-400 italic">No custody movements recorded yet.</p>
          ) : (
            custodyRows.map(c => (
              <div key={c._id || c.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-rose-600">{c.dispatchId?.dispatchNo}</span> • <strong>{c.employeeId?.name} ({c.employeeId?.employeeId})</strong>
                  <p className="font-bold text-slate-800">{c.productId?.name} • Batch: {c.batchId}</p>
                </div>
                <div className="flex items-center gap-3 text-[11px]">
                  <span>Taken: <strong>{c.takenQty}</strong></span>
                  <span className="text-emerald-700">Del: <strong>{c.deliveredQty}</strong></span>
                  <span className="text-amber-700">Ret: <strong>{c.returnedQty}</strong></span>
                  <span className={c.remainingQty > 0 ? 'text-rose-600 font-black' : 'text-slate-600 font-bold'}>Rem: {c.remainingQty}</span>
                  <Link to={`/admin/dispatches/${c.dispatchId?._id || c.dispatchId}`} className="px-2.5 py-1 rounded bg-slate-900 text-white font-bold">Open</Link>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Assign Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleAssignSubmit} className="bg-white max-w-md w-full rounded-2xl p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-black text-slate-900 text-sm">Assign Delivery — {assignTarget.dispatchNo}</h3>
              <button type="button" onClick={() => setAssignTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-bold mb-1">Active Sales / Delivery Executive *</label>
              <select required value={assignForm.employeeId} onChange={(e) => setAssignForm({ ...assignForm, employeeId: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl">
                <option value="">Select Executive...</option>
                {deliveryPersons.map(dp => (
                  <option key={dp.id} value={dp.id}>
                    {dp.name} • {dp.role === 'SALESPERSON' ? 'Sales Exec' : 'Delivery'} ({dp.employeeId || dp.username}{dp.activeDispatches ? ` • ${dp.activeDispatches} active` : ''})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Scheduled Delivery Date *</label>
              <input type="date" required value={assignForm.scheduledDeliveryDate} onChange={(e) => setAssignForm({ ...assignForm, scheduledDeliveryDate: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="text" value={assignForm.gpsLat} onChange={(e) => setAssignForm({ ...assignForm, gpsLat: e.target.value })} placeholder="GPS Lat (optional)" className="px-3 py-2 border border-slate-200 rounded-xl" />
              <input type="text" value={assignForm.gpsLng} onChange={(e) => setAssignForm({ ...assignForm, gpsLng: e.target.value })} placeholder="GPS Lng (optional)" className="px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAssignTarget(null)} className="px-3 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={assigning} className="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold cursor-pointer">Save &amp; Notify Employee</button>
            </div>
          </form>
        </div>
      )}

      {/* External Order Modal */}
      {showExtModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleCreateExternal} className="bg-white max-w-lg w-full rounded-2xl p-5 space-y-3 my-6">
            <div className="flex justify-between items-center">
              <h3 className="font-black text-slate-900 text-sm">External / Manual Order Dispatch</h3>
              <button type="button" onClick={() => setShowExtModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold mb-1">Order Source</label>
                <select value={extForm.orderSource} onChange={(e) => setExtForm({ ...extForm, orderSource: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl">
                  <option value="AMAZON">Amazon</option>
                  <option value="OTHER_MARKETPLACE">Other Marketplace</option>
                  <option value="MANUAL_EXTERNAL">Manual External Entry</option>
                  <option value="ADMIN">Admin Direct</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Existing Invoice # (Optional)</label>
                <input type="text" value={extForm.externalInvoiceNo} onChange={(e) => setExtForm({ ...extForm, externalInvoiceNo: e.target.value })} placeholder="Avoid duplicate invoice" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="text" required value={extForm.customerName} onChange={(e) => setExtForm({ ...extForm, customerName: e.target.value })} placeholder="Customer / Store Name *" className="px-3 py-2 border border-slate-200 rounded-xl" />
              <input type="tel" value={extForm.customerPhone} onChange={(e) => setExtForm({ ...extForm, customerPhone: e.target.value })} placeholder="Customer Phone" className="px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <input type="text" value={extForm.deliveryAddress} onChange={(e) => setExtForm({ ...extForm, deliveryAddress: e.target.value })} placeholder="Full Delivery Address" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            <div className="grid grid-cols-2 gap-2">
              <select value={extForm.assignedEmployeeId} onChange={(e) => setExtForm({ ...extForm, assignedEmployeeId: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-xl">
                <option value="">Broadcast to All Sales Execs (Claim)</option>
                {deliveryPersons.map(dp => (
                  <option key={dp.id} value={dp.id}>
                    {dp.name} ({dp.role === 'SALESPERSON' ? 'Sales' : 'Del'} • {dp.employeeId || dp.username})
                  </option>
                ))}
              </select>
              <input type="date" value={extForm.scheduledDeliveryDate} onChange={(e) => setExtForm({ ...extForm, scheduledDeliveryDate: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block font-bold mb-1">Products *</label>
              {extForm.items.map((row, idx) => (
                <div key={idx} className="flex gap-2 mb-1.5">
                  <select required value={row.productId} onChange={(e) => {
                    const next = [...extForm.items];
                    next[idx].productId = e.target.value;
                    setExtForm({ ...extForm, items: next });
                  }} className="flex-1 px-2.5 py-2 border border-slate-200 rounded-xl">
                    <option value="">Select Product...</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                  </select>
                  <input type="number" min={1} value={row.quantity} onChange={(e) => {
                    const next = [...extForm.items];
                    next[idx].quantity = Number(e.target.value || 1);
                    setExtForm({ ...extForm, items: next });
                  }} className="w-20 px-2 py-2 border border-slate-200 rounded-xl text-right font-bold" />
                </div>
              ))}
              <button type="button" onClick={() => setExtForm({ ...extForm, items: [...extForm.items, { productId: '', quantity: 1 }] })} className="text-rose-600 font-bold cursor-pointer">
                + Add Product
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowExtModal(false)} className="px-3 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={creatingExt} className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">Create Dispatch</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
