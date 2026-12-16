// src/pages/sales/SalesFollowUpsPage.jsx
import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  Clock, Plus, CheckCircle2, AlertCircle, Calendar, 
  Search, Phone, X, Check, ArrowRight, User, Store, Edit3, Trash2
} from 'lucide-react';

export default function SalesFollowUpsPage() {
  const [followUps, setFollowUps] = useState([]);
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [searchQuery, setSearchQuery] = useState('');

  // New / Edit follow-up modal state (Module 26)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [title, setTitle] = useState('');
  const [selectedShopId, setSelectedShopId] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [priority, setPriority] = useState('MEDIUM');
  const [reason, setReason] = useState('PAYMENT_COLLECTION');
  const [notes, setNotes] = useState('');

  // Completion modal state
  const [completeTarget, setCompleteTarget] = useState(null);
  const [outcomeRemarks, setOutcomeRemarks] = useState('');
  const [completing, setCompleting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [fRes, sRes] = await Promise.all([
        axios.get('/field-sales/follow-ups'),
        axios.get('/field-sales/shops')
      ]);

      if (fRes.data?.success) setFollowUps(fRes.data.data || []);
      if (sRes.data?.success) {
        const shopList = sRes.data.data || [];
        setShops(shopList);
        if (!selectedShopId && shopList.length > 0) {
          const first = shopList[0];
          setSelectedShopId(first._id || first.id);
          setContactPerson(first.ownerName || '');
          setPhone(first.phone || '');
        }
      }
    } catch (err) {
      console.error('Error fetching follow-ups:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleShopChange = (shopId) => {
    setSelectedShopId(shopId);
    const shop = shops.find(s => String(s._id || s.id) === String(shopId));
    if (shop) {
      setContactPerson(shop.ownerName || '');
      setPhone(shop.phone || '');
    } else {
      setContactPerson('');
      setPhone('');
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    setTitle('');
    setDueDate(new Date().toISOString().split('T')[0]);
    setPriority('MEDIUM');
    setReason('PAYMENT_COLLECTION');
    setNotes('');
    if (shops.length > 0 && !selectedShopId) {
      handleShopChange(shops[0]._id || shops[0].id);
    }
    setModalOpen(true);
  };

  const openEditModal = (f) => {
    const fid = f._id || f.id;
    setEditingId(fid);
    setTitle(f.title || '');
    setSelectedShopId(f.storeId?._id || f.storeId || '');
    setContactPerson(f.contactPerson || f.storeId?.ownerName || '');
    setPhone(f.phone || f.storeId?.phone || '');
    setDueDate(f.dueDate ? new Date(f.dueDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
    setPriority(f.priority || 'MEDIUM');
    setReason(f.reason || 'GENERAL');
    setNotes(f.notes || '');
    setModalOpen(true);
  };

  const handleSaveFollowUp = async (e) => {
    e.preventDefault();
    if (!title.trim() || !dueDate) {
      alert('Please enter title and due date');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        storeId: selectedShopId || null,
        contactPerson,
        phone,
        dueDate,
        priority,
        reason,
        notes
      };
      const res = editingId
        ? await axios.put(`/field-sales/follow-ups/${editingId}`, payload)
        : await axios.post('/field-sales/follow-ups', payload);

      if (res.data?.success) {
        alert(editingId ? 'Follow-up task updated!' : 'Follow-up task scheduled!');
        setModalOpen(false);
        setEditingId(null);
        setTitle('');
        setNotes('');
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save follow-up task');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmComplete = async (e) => {
    e.preventDefault();
    if (!completeTarget) return;
    const fid = completeTarget._id || completeTarget.id;
    setCompleting(true);
    try {
      const res = await axios.put(`/field-sales/follow-ups/${fid}/complete`, {
        outcomeRemarks: outcomeRemarks.trim() || 'Completed'
      });
      if (res.data?.success) {
        setCompleteTarget(null);
        setOutcomeRemarks('');
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update task');
    } finally {
      setCompleting(false);
    }
  };

  const handleDeleteFollowUp = async (f) => {
    const fid = f._id || f.id;
    if (!window.confirm(`Delete follow-up "${f.title}"?`)) return;
    try {
      const res = await axios.delete(`/field-sales/follow-ups/${fid}`);
      if (res.data?.success) {
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete follow-up');
    }
  };

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const isOverdue = (f) => f.status === 'PENDING' && f.dueDate && new Date(f.dueDate) < startOfToday;

  const counts = {
    PENDING: followUps.filter(f => f.status === 'PENDING').length,
    OVERDUE: followUps.filter(isOverdue).length,
    COMPLETED: followUps.filter(f => f.status === 'COMPLETED').length,
    ALL: followUps.length
  };

  const filteredFollowUps = followUps.filter((f) => {
    if (statusFilter === 'PENDING' && f.status !== 'PENDING') return false;
    if (statusFilter === 'OVERDUE' && !isOverdue(f)) return false;
    if (statusFilter === 'COMPLETED' && f.status !== 'COMPLETED') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = `${f.title || ''} ${f.storeId?.name || ''} ${f.notes || ''} ${f.phone || ''} ${f.contactPerson || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Follow-Up & Reminder Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Modules 26–27: Payment Collections, Delivery Re-visits, Order Bookings & Complaints
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="bg-amber-500 hover:bg-amber-600 text-white font-black px-3.5 py-2 rounded-xl text-xs flex items-center gap-2 cursor-pointer transition-all shadow-md active:scale-95"
        >
          <Plus className="w-4 h-4" />
          <span>Schedule New Follow-Up</span>
        </button>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'PENDING', label: `Pending (${counts.PENDING})` },
            { id: 'OVERDUE', label: `Overdue (${counts.OVERDUE})` },
            { id: 'COMPLETED', label: `Completed (${counts.COMPLETED})` },
            { id: 'ALL', label: `All (${counts.ALL})` }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                statusFilter === tab.id
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search store, title, phone..."
            className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Follow-Ups Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-xs text-slate-500 bg-white rounded-3xl border border-slate-200 shadow-xs">
            Loading follow-up tasks...
          </div>
        ) : filteredFollowUps.length === 0 ? (
          <div className="col-span-full py-12 text-center text-xs text-slate-500 bg-white rounded-3xl border border-slate-200 shadow-xs">
            {statusFilter === 'PENDING' ? 'No pending follow-ups. All clear!' : 'No follow-ups match this filter.'}
          </div>
        ) : (
          filteredFollowUps.map((f) => {
            const fid = f._id || f.id;
            const overdue = isOverdue(f);
            const storeName = f.storeId?.name || '';
            return (
            <div 
              key={fid} 
              className={`bg-white border p-5 rounded-2xl flex flex-col justify-between space-y-3 shadow-xs ${
                overdue ? 'border-rose-300 bg-rose-50/20' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2 gap-2">
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${
                    overdue ? 'bg-rose-100 text-rose-700 border border-rose-200' :
                    f.priority === 'HIGH' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                    'bg-slate-100 text-slate-700'
                  }`}>
                    {overdue ? 'OVERDUE' : f.priority}
                  </span>
                  <span className={`text-[10px] font-bold ${
                    f.status === 'COMPLETED' ? 'text-emerald-600' : 'text-amber-600'
                  }`}>
                    {f.status}
                  </span>
                </div>

                <h3 className="text-sm font-black text-slate-900">{f.title}</h3>
                {storeName && (
                  <p className="text-[11px] font-bold text-amber-700 flex items-center gap-1 mt-1">
                    <Store className="w-3 h-3 shrink-0" />
                    <span className="truncate">{storeName}</span>
                  </p>
                )}
                <p className="text-xs text-slate-600 mt-1 line-clamp-2">{f.notes || 'Routine follow-up task'}</p>

                <div className="mt-3 space-y-1 text-xs text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-500" />
                    <span>Due: {f.dueDate ? new Date(f.dueDate).toLocaleDateString('en-IN') : 'N/A'}</span>
                  </div>
                  {(f.contactPerson || f.storeId?.ownerName) && (
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      <span>{f.contactPerson || f.storeId?.ownerName}</span>
                    </div>
                  )}
                  {(f.phone || f.storeId?.phone) && (
                    <div className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{f.phone || f.storeId?.phone}</span>
                    </div>
                  )}
                  {f.status === 'COMPLETED' && f.outcomeRemarks && (
                    <div className="mt-2 p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800">
                      <strong className="font-bold">Outcome:</strong> {f.outcomeRemarks}
                    </div>
                  )}
                </div>
              </div>

              {f.status === 'PENDING' && (
                <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setCompleteTarget(f); setOutcomeRemarks(''); }}
                    className="flex-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Complete</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(f)}
                    title="Edit / Reschedule"
                    className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl cursor-pointer transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteFollowUp(f)}
                    title="Delete Follow-Up"
                    className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            );
          })
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 w-full max-w-md rounded-3xl p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 rounded-xl bg-slate-100 hover:bg-slate-200"
            >
              <X className="w-4 h-4" />
            </button>

            <h3 className="text-base font-black text-slate-900 mb-1">
              {editingId ? 'Reschedule / Edit Follow-Up' : 'Schedule Follow-Up Task'}
            </h3>
            <p className="text-xs text-slate-500 mb-4">Module 26: Set target date, reason and priority</p>

            <form onSubmit={handleSaveFollowUp} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Task Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Collect ₹12,500 pending invoice payment"
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Linked Retail Shop</label>
                <select
                  value={selectedShopId}
                  onChange={(e) => handleShopChange(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                >
                  <option value="">General Task (No Shop)</option>
                  {shops.map((s) => (
                    <option key={s._id || s.id} value={s._id || s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="Owner / Buyer name"
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Phone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Mobile number"
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Due Date *</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High / Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Reason / Category</label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                >
                  <option value="PAYMENT_COLLECTION">Payment Collection</option>
                  <option value="ORDER_BOOKING">Order Booking</option>
                  <option value="PROPOSAL_REVIEW">Proposal Review</option>
                  <option value="COMPLAINT">Complaint Resolution</option>
                  <option value="GENERAL">General Routine</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Notes</label>
                <textarea
                  rows="2"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Additional context or customer remarks..."
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                ></textarea>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-black py-3 rounded-xl text-xs active:scale-95 transition-all cursor-pointer shadow-lg shadow-amber-500/20"
              >
                {submitting ? 'Saving...' : editingId ? 'Update Follow-Up Task' : 'Save Follow-Up Task'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Complete Task Modal */}
      {completeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 w-full max-w-sm rounded-3xl p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setCompleteTarget(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 rounded-xl bg-slate-100 hover:bg-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-base font-black text-slate-900 mb-1">Complete Follow-Up</h3>
            <p className="text-xs text-slate-600 mb-3 truncate">{completeTarget.title}</p>
            <form onSubmit={handleConfirmComplete} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Outcome / Remarks</label>
                <textarea
                  rows="3"
                  required
                  value={outcomeRemarks}
                  onChange={(e) => setOutcomeRemarks(e.target.value)}
                  placeholder="e.g. Order booked for ₹8,500 / Payment collected via UPI"
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={completing}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black py-2.5 rounded-xl text-xs cursor-pointer"
              >
                {completing ? 'Saving...' : 'Confirm Completion'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
