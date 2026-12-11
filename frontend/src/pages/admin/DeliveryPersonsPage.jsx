// src/pages/admin/DeliveryPersonsPage.jsx
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  Truck,
  Plus,
  Search,
  Phone,
  Mail,
  MapPin,
  KeyRound,
  Power,
  Edit3,
  Eye,
  Clock,
  X,
  CheckCircle2,
  Package,
  RotateCcw
} from 'lucide-react';

export default function DeliveryPersonsPage() {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [message, setMessage] = useState({ text: '', type: '' });

  // Create / Edit Modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '',
    username: '',
    phone: '',
    email: '',
    password: '',
    address: '',
    profilePhoto: ''
  });

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  // Activity Modal
  const [activityData, setActivityData] = useState(null);
  const [activityLoading, setActivityLoading] = useState(false);

  useEffect(() => {
    fetchEmployees();
  }, [statusFilter]);

  const fetchEmployees = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/delivery-persons', {
        params: { status: statusFilter, search: search || undefined }
      });
      setEmployees(res.data?.data || []);
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to load delivery employees', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const openCreateModal = () => {
    setEditingEmployee(null);
    setForm({ name: '', username: '', phone: '', email: '', password: '', address: '', profilePhoto: '' });
    setShowFormModal(true);
  };

  const openEditModal = (emp) => {
    setEditingEmployee(emp);
    setForm({
      name: emp.name || '',
      username: emp.username || '',
      phone: emp.phone || '',
      email: emp.email || '',
      password: '',
      address: emp.address || '',
      profilePhoto: emp.profilePhoto || ''
    });
    setShowFormModal(true);
  };

  const handleSaveEmployee = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage({ text: '', type: '' });
    try {
      if (editingEmployee) {
        await axios.put(`/delivery-persons/${editingEmployee.id}`, {
          name: form.name,
          username: form.username,
          phone: form.phone,
          email: form.email,
          address: form.address,
          profilePhoto: form.profilePhoto
        });
        setMessage({ text: `Updated ${form.name} (${editingEmployee.employeeId})`, type: 'success' });
      } else {
        const res = await axios.post('/delivery-persons', form);
        const created = res.data?.data;
        setMessage({
          text: `Created Delivery Person ${created?.name} (${created?.employeeId}) • User ID: ${created?.username}`,
          type: 'success'
        });
      }
      setShowFormModal(false);
      await fetchEmployees();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to save employee', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (emp) => {
    try {
      await axios.patch(`/delivery-persons/${emp.id}/status`, { isActive: !emp.isActive });
      setMessage({ text: `${emp.name} is now ${!emp.isActive ? 'Active' : 'Inactive'}`, type: 'success' });
      await fetchEmployees();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to update status', type: 'error' });
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget || !newPassword) return;
    setResetting(true);
    try {
      await axios.post(`/delivery-persons/${resetTarget.id}/reset-password`, { newPassword });
      setMessage({ text: `Password reset for ${resetTarget.name} (${resetTarget.employeeId})`, type: 'success' });
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Password reset failed', type: 'error' });
    } finally {
      setResetting(false);
    }
  };

  const openActivity = async (emp) => {
    setActivityLoading(true);
    setActivityData({ employee: emp });
    try {
      const res = await axios.get(`/delivery-persons/${emp.id}/activity`);
      if (res.data?.success) setActivityData(res.data.data);
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to fetch employee activity', type: 'error' });
    } finally {
      setActivityLoading(false);
    }
  };

  const filtered = employees.filter(e => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (e.name || '').toLowerCase().includes(q) ||
      (e.employeeId || '').toLowerCase().includes(q) ||
      (e.username || '').toLowerCase().includes(q) ||
      (e.phone || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Truck className="w-6 h-6 text-rose-600" />
            <span>Delivery Person Management</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Create &amp; manage Delivery Employee IDs (DEL-001+), credentials, active status, deliveries, custody stock &amp; returns.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-md cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Delivery Person</span>
        </button>
      </div>

      {message.text && (
        <div className={`px-4 py-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
          message.type === 'success'
            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
            : 'bg-rose-50 text-rose-800 border border-rose-200'
        }`}>
          {message.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      {/* Search & Status Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Employee ID (DEL-001), User ID, name or mobile..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl text-slate-700"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </div>

      {/* Employee Cards / Directory */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-xs text-slate-400 font-semibold">
          Loading Delivery Employees...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
          <p className="text-sm font-bold text-slate-700">No Delivery Person accounts found</p>
          <p className="text-xs text-slate-400">Click "Add Delivery Person" to create DEL-001.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((emp) => (
            <div key={emp.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                      {emp.employeeId}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                      emp.isActive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500 border border-slate-200'
                    }`}>
                      {emp.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <h3 className="text-sm font-black text-slate-900 mt-1">{emp.name}</h3>
                  <p className="text-[11px] font-mono text-slate-500">User ID: <strong>{emp.username}</strong></p>
                </div>
                {emp.profilePhoto && (
                  <img src={emp.profilePhoto} alt={emp.name} className="w-10 h-10 rounded-full object-cover border border-slate-200" />
                )}
              </div>

              <div className="space-y-1 text-xs text-slate-600 border-t border-slate-100 pt-2.5">
                <p className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-slate-400" /> {emp.phone}</p>
                {emp.email && <p className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-slate-400" /> {emp.email}</p>}
                {emp.address && <p className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" /> <span className="truncate">{emp.address}</span></p>}
                <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Last Login: {emp.lastLogin ? new Date(emp.lastLogin).toLocaleString('en-IN') : 'Never logged in'}</span>
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center text-[10px]">
                <div className="bg-slate-50 rounded-lg p-1.5">
                  <span className="text-slate-400 block">Assigned</span>
                  <strong className="text-slate-800 text-xs">{emp.stats?.assigned ?? 0}</strong>
                </div>
                <div className="bg-blue-50/70 rounded-lg p-1.5">
                  <span className="text-blue-500 block">Active</span>
                  <strong className="text-blue-700 text-xs">{emp.stats?.inProgress ?? 0}</strong>
                </div>
                <div className="bg-emerald-50/70 rounded-lg p-1.5">
                  <span className="text-emerald-600 block">Completed</span>
                  <strong className="text-emerald-700 text-xs">{emp.stats?.completed ?? 0}</strong>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => openActivity(emp)}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
                >
                  <Eye className="w-3 h-3" /> Activity
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(emp)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                  title="Edit Employee"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => { setResetTarget(emp); setNewPassword(''); }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-[11px] font-bold cursor-pointer"
                  title="Reset Password"
                >
                  <KeyRound className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleStatus(emp)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    emp.isActive ? 'bg-rose-50 hover:bg-rose-100 text-rose-700' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                  }`}
                  title={emp.isActive ? 'Deactivate' : 'Activate'}
                >
                  <Power className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-md w-full rounded-2xl shadow-2xl overflow-hidden my-6">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-rose-50">
              <div>
                <h3 className="font-black text-slate-900 text-sm">
                  {editingEmployee ? `Edit ${editingEmployee.employeeId}` : 'Create Delivery Person Account'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {editingEmployee ? 'Update employee details & login User ID' : 'Unique Employee ID (DEL-XXX) is auto-generated'}
                </p>
              </div>
              <button onClick={() => setShowFormModal(false)} className="p-1 rounded-lg hover:bg-white text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEmployee} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Sangeetha"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">User ID (Login) *</label>
                  <input
                    type="text"
                    required
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
                    placeholder="delivery001"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono focus:bg-white focus:border-rose-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="9876543210"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-rose-500 focus:outline-none"
                  />
                </div>
              </div>
              {!editingEmployee && (
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Initial Password *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-rose-500 focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-600 mb-1">Email (Optional)</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="optional@mansarafoods.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Address</label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Residential / hub address"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowFormModal(false)} className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50">
                  {submitting ? 'Saving...' : editingEmployee ? 'Save Changes' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white max-w-sm w-full rounded-2xl shadow-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-sm">Reset Password — {resetTarget.employeeId}</h3>
              <button onClick={() => setResetTarget(null)} className="text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-3">
              <div>
                <label className="block font-bold text-slate-600 mb-1">New Password (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResetTarget(null)} className="px-3 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={resetting} className="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold cursor-pointer">
                  {resetting ? 'Updating...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Employee Activity Drawer / Modal */}
      {activityData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-3xl w-full rounded-2xl shadow-2xl p-5 space-y-4 max-h-[88vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase text-rose-600">{activityData.employee?.employeeId}</span>
                <h3 className="font-black text-slate-900 text-base">{activityData.employee?.name} — Activity &amp; Accountability</h3>
              </div>
              <button onClick={() => setActivityData(null)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {activityLoading ? (
              <p className="py-8 text-center text-slate-400">Loading activity history...</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <h4 className="font-black text-slate-800 flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-rose-600" />
                    Assigned ({activityData.assignedDeliveries?.length || 0}) &amp; Completed ({activityData.completedDeliveries?.length || 0})
                  </h4>
                  {[...(activityData.assignedDeliveries || []), ...(activityData.completedDeliveries || [])].slice(0, 8).map((d, i) => (
                    <div key={i} className="p-2 rounded-lg bg-white border border-slate-200 flex justify-between">
                      <span className="font-bold">{d.dispatchNo} — {d.customerName}</span>
                      <span className="text-[10px] font-black text-rose-600">{d.status}</span>
                    </div>
                  ))}
                  {(!activityData.assignedDeliveries?.length && !activityData.completedDeliveries?.length) && (
                    <p className="text-slate-400 italic">No dispatches assigned yet.</p>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <h4 className="font-black text-slate-800 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-indigo-600" />
                    Custody Stock ({activityData.stockTransactions?.length || 0}) &amp; Returns ({activityData.returnHistory?.length || 0})
                  </h4>
                  {(activityData.stockTransactions || []).slice(0, 5).map((s, i) => (
                    <div key={i} className="p-2 rounded-lg bg-white border border-slate-200 flex justify-between">
                      <span>{s.productId?.name || 'Item'} ({s.batchId})</span>
                      <strong>Rem: {s.remainingQty}</strong>
                    </div>
                  ))}
                  {(activityData.returnHistory || []).slice(0, 5).map((r, i) => (
                    <div key={`r${i}`} className="p-2 rounded-lg bg-amber-50 border border-amber-200 flex justify-between">
                      <span className="flex items-center gap-1"><RotateCcw className="w-3 h-3" /> {r.returnNo}</span>
                      <strong>{r.status}</strong>
                    </div>
                  ))}
                  {(!activityData.stockTransactions?.length && !activityData.returnHistory?.length) && (
                    <p className="text-slate-400 italic">No custody transactions or returns logged yet.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
