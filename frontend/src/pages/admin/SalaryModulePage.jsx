// src/pages/admin/SalaryModulePage.jsx
import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  Wallet,
  Plus,
  Download,
  RefreshCw,
  CheckCircle2,
  Clock,
  IndianRupee,
  Users,
  Search,
  Printer,
  Edit2,
  Trash2,
  Send,
  X,
  FileText
} from 'lucide-react';

const DEPARTMENTS = ['Operations', 'Sales', 'Marketing', 'Finance', 'Delivery', 'R&D', 'Management', 'Support'];
const PAYMENT_MODES = ['BANK_TRANSFER', 'UPI', 'CASH', 'CHEQUE'];

const emptyForm = (defaultMonth) => ({
  id: '',
  staffUserId: '',
  employeeName: '',
  employeeCode: '',
  department: 'Operations',
  designation: 'Staff',
  month: defaultMonth,
  baseSalary: '',
  totalWorkingDays: '26',
  daysWorked: '26',
  allowances: '0',
  incentives: '0',
  deductions: '0',
  status: 'DRAFT',
  paymentMode: 'BANK_TRANSFER',
  transactionRef: '',
  notes: ''
});

export default function SalaryModulePage() {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({ totalPayroll: 0, paidAmount: 0, pendingAmount: 0, staffCount: 0 });
  const [staffDirectory, setStaffDirectory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });

  // Calculator / Upsert modal
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => emptyForm(currentMonth));

  // Quick Mark-Paid modal
  const [payModalItem, setPayModalItem] = useState(null);
  const [payForm, setPayForm] = useState({
    paidDate: new Date().toISOString().split('T')[0],
    paymentMode: 'BANK_TRANSFER',
    transactionRef: '',
    notes: ''
  });
  const [paying, setPaying] = useState(false);

  // Printable Pay Slip modal
  const [slipItem, setSlipItem] = useState(null);

  useEffect(() => {
    fetchStaffDirectory();
  }, []);

  useEffect(() => {
    fetchSalaries();
  }, [selectedMonth, showAllMonths, departmentFilter, statusFilter]);

  const fetchStaffDirectory = async () => {
    try {
      const res = await axios.get('/auth/staff');
      const list = Array.isArray(res.data?.data) ? res.data.data : (Array.isArray(res.data) ? res.data : []);
      setStaffDirectory(list);
    } catch (_) {
      setStaffDirectory([]);
    }
  };

  const fetchSalaries = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (!showAllMonths && selectedMonth) params.append('month', selectedMonth);
      if (departmentFilter !== 'ALL') params.append('department', departmentFilter);
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      const res = await axios.get(`/expenses/salaries?${params.toString()}`);
      setRecords(res.data?.data || []);
      setSummary(res.data?.summary || { totalPayroll: 0, paidAmount: 0, pendingAmount: 0, staffCount: 0 });
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to load payroll records', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter(r =>
      (r.employeeName || '').toLowerCase().includes(q) ||
      (r.employeeCode || '').toLowerCase().includes(q) ||
      (r.department || '').toLowerCase().includes(q) ||
      (r.designation || '').toLowerCase().includes(q)
    );
  }, [records, search]);

  const liveCalc = useMemo(() => {
    const base = Math.max(0, Number(form.baseSalary) || 0);
    const totalDays = Math.max(1, Number(form.totalWorkingDays) || 26);
    const worked = Math.max(0, Number(form.daysWorked) || 0);
    const prorated = Number(((base / totalDays) * worked).toFixed(2));
    const allowances = Math.max(0, Number(form.allowances) || 0);
    const incentives = Math.max(0, Number(form.incentives) || 0);
    const deductions = Math.max(0, Number(form.deductions) || 0);
    const net = Math.max(0, Number((prorated + allowances + incentives - deductions).toFixed(2)));
    return { prorated, net };
  }, [form]);

  const handleStaffSelect = (staffId) => {
    if (!staffId) {
      setForm(prev => ({ ...prev, staffUserId: '' }));
      return;
    }
    const staff = staffDirectory.find(u => (u.id || u._id) === staffId);
    if (!staff) return;
    const roleMap = {
      ADMIN: 'Management',
      FINANCE_OFFICER: 'Finance',
      B2B_MANAGER: 'Sales',
      MARKETING_MANAGER: 'Marketing',
      OPERATIONS_MANAGER: 'Operations',
      ECOM_MANAGER: 'Support',
      SUPPORT_AGENT: 'Support'
    };
    setForm(prev => ({
      ...prev,
      staffUserId: staff.id || staff._id,
      employeeName: staff.name || staff.email || '',
      employeeCode: staff.employeeCode || `EMP-${String(staff.id || staff._id).slice(-4).toUpperCase()}`,
      department: roleMap[staff.staffRole] || 'Operations',
      designation: (staff.staffRole || staff.role || 'Staff').replace(/_/g, ' ')
    }));
  };

  const handleSaveSalary = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage({ text: '', type: '' });
    try {
      const res = await axios.post('/expenses/salaries', {
        id: form.id || undefined,
        staffUserId: form.staffUserId || undefined,
        employeeName: form.employeeName,
        employeeCode: form.employeeCode,
        department: form.department,
        designation: form.designation,
        month: form.month || selectedMonth,
        baseSalary: Number(form.baseSalary),
        totalWorkingDays: Number(form.totalWorkingDays) || 26,
        daysWorked: Number(form.daysWorked),
        allowances: Number(form.allowances) || 0,
        incentives: Number(form.incentives) || 0,
        deductions: Number(form.deductions) || 0,
        status: form.status,
        paymentMode: form.paymentMode,
        transactionRef: form.transactionRef,
        notes: form.notes
      });
      if (res.data?.success) {
        setMessage({ text: res.data.message || 'Salary saved successfully', type: 'success' });
        setShowModal(false);
        setForm(emptyForm(selectedMonth));
        fetchSalaries();
      }
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to save salary entry', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (e) => {
    e.preventDefault();
    if (!payModalItem) return;
    setPaying(true);
    try {
      const res = await axios.put(`/expenses/salaries/${payModalItem.id || payModalItem._id}/pay`, payForm);
      if (res.data?.success) {
        setMessage({ text: res.data.message || 'Salary marked PAID & synced to Expense Ledger', type: 'success' });
        setPayModalItem(null);
        fetchSalaries();
      }
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to mark salary as paid', type: 'error' });
    } finally {
      setPaying(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete draft payroll entry for ${item.employeeName} (${item.month})?`)) return;
    try {
      await axios.delete(`/expenses/salaries/${item.id || item._id}`);
      setMessage({ text: 'Draft salary entry deleted.', type: 'success' });
      fetchSalaries();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Could not delete salary entry', type: 'error' });
    }
  };

  const exportCsv = () => {
    const headers = ['Month', 'Emp Code', 'Employee Name', 'Department', 'Designation', 'Base Salary', 'Days Worked', 'Total Days', 'Prorated', 'Allowances', 'Incentives', 'Deductions', 'Net Salary', 'Status', 'Payment Mode', 'Ref'];
    const rows = filteredRecords.map(r => [
      r.month,
      r.employeeCode || '',
      `"${(r.employeeName || '').replace(/"/g, '""')}"`,
      r.department,
      `"${(r.designation || '').replace(/"/g, '""')}"`,
      r.baseSalary,
      r.daysWorked,
      r.totalWorkingDays,
      r.proratedSalary,
      r.allowances,
      r.incentives,
      r.deductions,
      r.netSalary,
      r.status,
      r.paymentMode,
      `"${(r.transactionRef || '').replace(/"/g, '""')}"`
    ]);
    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mansara_payroll_${showAllMonths ? 'all' : selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusBadge = (status) => {
    if (status === 'PAID') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (status === 'APPROVED') return 'bg-blue-50 text-blue-700 border-blue-200';
    return 'bg-amber-50 text-amber-700 border-amber-200';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
        <div>
          <h2 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-600" />
            Payroll &amp; Salary Module
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Attendance-prorated salary calculations, payout tracking &amp; automatic sync to Finance Expense Ledger (<span className="font-bold text-slate-700">SALARY</span>).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={filteredRecords.length === 0}
            className="px-3.5 py-2 text-xs font-bold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setForm(emptyForm(selectedMonth));
              setShowModal(true);
            }}
            className="px-4 py-2 text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-md shadow-emerald-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add / Calculate Salary</span>
          </button>
        </div>
      </div>

      {/* Feedback alert */}
      {message.text && (
        <div className={`px-4 py-3 rounded-xl text-xs font-bold border flex items-center justify-between ${
          message.type === 'error'
            ? 'bg-red-50 text-red-700 border-red-200'
            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
        }`}>
          <span>{message.text}</span>
          <button type="button" onClick={() => setMessage({ text: '', type: '' })} className="ml-3 font-black cursor-pointer">✕</button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
            <IndianRupee className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase text-slate-400">Total Payroll</p>
            <p className="text-lg font-black text-slate-800">₹{Number(summary.totalPayroll || 0).toLocaleString('en-IN')}</p>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-3">
          <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase text-slate-400">Disbursed (Paid)</p>
            <p className="text-lg font-black text-emerald-700">₹{Number(summary.paidAmount || 0).toLocaleString('en-IN')}</p>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-3">
          <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase text-slate-400">Pending Approval/Pay</p>
            <p className="text-lg font-black text-amber-700">₹{Number(summary.pendingAmount || 0).toLocaleString('en-IN')}</p>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase text-slate-400">Staff Records</p>
            <p className="text-lg font-black text-slate-800">{summary.staffCount || 0} Staff</p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-wrap items-center gap-2.5 text-xs">
        <div className="flex items-center gap-1.5">
          <input
            type="month"
            disabled={showAllMonths}
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-700 disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => setShowAllMonths(prev => !prev)}
            className={`px-3 py-2 rounded-xl font-bold border cursor-pointer ${
              showAllMonths ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {showAllMonths ? 'Showing All Months' : 'All Months'}
          </button>
        </div>

        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-700 cursor-pointer"
        >
          <option value="ALL">All Departments</option>
          {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-700 cursor-pointer"
        >
          <option value="ALL">All Status</option>
          <option value="DRAFT">Draft</option>
          <option value="APPROVED">Approved</option>
          <option value="PAID">Paid</option>
        </select>

        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search employee name, code, designation..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
          />
        </div>

        <button
          type="button"
          onClick={fetchSalaries}
          className="px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-600 font-bold flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Payroll Table / Mobile Cards */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-14 flex justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">
            No payroll records found for the selected filters. Click <span className="font-bold text-emerald-600">"Add / Calculate Salary"</span> to run payroll.
          </div>
        ) : (
          <>
            {/* Mobile Card Layout */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredRecords.map(item => (
                <div key={`mob-${item.id || item._id}`} className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-black text-slate-800 text-sm">{item.employeeName}</p>
                      <p className="text-[11px] text-slate-500">
                        {item.department} • {item.designation} {item.employeeCode ? `(${item.employeeCode})` : ''}
                      </p>
                      <span className="text-[10px] font-bold text-slate-400">Month: {item.month}</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border uppercase ${statusBadge(item.status)}`}>
                      {item.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    <div>
                      <span className="block text-[10px] text-slate-400 font-bold uppercase">Attendance</span>
                      <span className="font-bold text-slate-700">{item.daysWorked}/{item.totalWorkingDays}d</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 font-bold uppercase">Base</span>
                      <span className="font-bold text-slate-700">₹{Number(item.baseSalary || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 font-bold uppercase">Net Payable</span>
                      <span className="font-black text-emerald-700 text-sm">₹{Number(item.netSalary || 0).toLocaleString('en-IN')}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {item.status !== 'PAID' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayModalItem(item);
                          setPayForm({
                            paidDate: new Date().toISOString().split('T')[0],
                            paymentMode: item.paymentMode || 'BANK_TRANSFER',
                            transactionRef: item.transactionRef || '',
                            notes: item.notes || ''
                          });
                        }}
                        className="flex-1 py-2 px-3 bg-emerald-600 text-white font-bold rounded-xl text-[11px] cursor-pointer"
                      >
                        Mark Paid &amp; Post
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSlipItem(item)}
                      className="py-2 px-3 bg-slate-100 text-slate-700 font-bold rounded-xl text-[11px] cursor-pointer"
                    >
                      Pay Slip
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setForm({
                          id: item.id || item._id,
                          staffUserId: item.staffUserId || '',
                          employeeName: item.employeeName || '',
                          employeeCode: item.employeeCode || '',
                          department: item.department || 'Operations',
                          designation: item.designation || 'Staff',
                          month: item.month || selectedMonth,
                          baseSalary: String(item.baseSalary ?? ''),
                          totalWorkingDays: String(item.totalWorkingDays ?? 26),
                          daysWorked: String(item.daysWorked ?? 26),
                          allowances: String(item.allowances ?? 0),
                          incentives: String(item.incentives ?? 0),
                          deductions: String(item.deductions ?? 0),
                          status: item.status || 'DRAFT',
                          paymentMode: item.paymentMode || 'BANK_TRANSFER',
                          transactionRef: item.transactionRef || '',
                          notes: item.notes || ''
                        });
                        setShowModal(true);
                      }}
                      className="py-2 px-3 bg-blue-50 text-blue-700 font-bold rounded-xl text-[11px] cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Month</th>
                    <th className="py-3 px-4">Attendance</th>
                    <th className="py-3 px-4">Base / Prorated</th>
                    <th className="py-3 px-4">Add / Deduct</th>
                    <th className="py-3 px-4">Net Salary</th>
                    <th className="py-3 px-4">Status &amp; Payout</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredRecords.map(item => (
                    <tr key={item.id || item._id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-800">{item.employeeName}</p>
                        <p className="text-[10px] text-slate-500">
                          {item.department} • {item.designation} {item.employeeCode ? `(${item.employeeCode})` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-600">{item.month}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-slate-700 text-[11px]">
                          {item.daysWorked} / {item.totalWorkingDays} Days
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="block font-semibold text-slate-700">Base: ₹{Number(item.baseSalary || 0).toLocaleString('en-IN')}</span>
                        <span className="text-[10px] text-slate-400">Prorated: ₹{Number(item.proratedSalary || 0).toLocaleString('en-IN')}</span>
                      </td>
                      <td className="py-3 px-4 text-[11px]">
                        <span className="text-emerald-600 font-bold block">+₹{(Number(item.allowances || 0) + Number(item.incentives || 0)).toLocaleString('en-IN')}</span>
                        <span className="text-rose-600 font-bold">-₹{Number(item.deductions || 0).toLocaleString('en-IN')}</span>
                      </td>
                      <td className="py-3 px-4 font-black text-emerald-700 text-sm">
                        ₹{Number(item.netSalary || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border uppercase ${statusBadge(item.status)}`}>
                          {item.status}
                        </span>
                        {item.status === 'PAID' && (
                          <span className="block text-[10px] text-slate-400 mt-0.5">
                            {item.paymentMode} {item.transactionRef ? `• ${item.transactionRef}` : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                        {item.status !== 'PAID' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayModalItem(item);
                              setPayForm({
                                paidDate: new Date().toISOString().split('T')[0],
                                paymentMode: item.paymentMode || 'BANK_TRANSFER',
                                transactionRef: item.transactionRef || '',
                                notes: item.notes || ''
                              });
                            }}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-[11px] cursor-pointer"
                          >
                            Pay &amp; Post
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSlipItem(item)}
                          title="Salary Slip"
                          className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setForm({
                              id: item.id || item._id,
                              staffUserId: item.staffUserId || '',
                              employeeName: item.employeeName || '',
                              employeeCode: item.employeeCode || '',
                              department: item.department || 'Operations',
                              designation: item.designation || 'Staff',
                              month: item.month || selectedMonth,
                              baseSalary: String(item.baseSalary ?? ''),
                              totalWorkingDays: String(item.totalWorkingDays ?? 26),
                              daysWorked: String(item.daysWorked ?? 26),
                              allowances: String(item.allowances ?? 0),
                              incentives: String(item.incentives ?? 0),
                              deductions: String(item.deductions ?? 0),
                              status: item.status || 'DRAFT',
                              paymentMode: item.paymentMode || 'BANK_TRANSFER',
                              transactionRef: item.transactionRef || '',
                              notes: item.notes || ''
                            });
                            setShowModal(true);
                          }}
                          title="Edit"
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {item.status !== 'PAID' && (
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            title="Delete"
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Add / Calculate Salary Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-2xl w-full rounded-2xl shadow-xl overflow-hidden my-8">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-emerald-50">
              <div className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-emerald-600" />
                <h3 className="font-black text-slate-800 text-sm uppercase tracking-wide">
                  {form.id ? 'Edit Salary Calculation' : 'Calculate & Add Staff Salary'}
                </h3>
              </div>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSalary} className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
              {/* Pick CRM Staff (optional) */}
              {!form.id && staffDirectory.length > 0 && (
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Autofill from CRM Staff Directory (Optional)</label>
                  <select
                    value={form.staffUserId}
                    onChange={(e) => handleStaffSelect(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="">— Enter Manual Worker / Custom Staff —</option>
                    {staffDirectory.map(u => (
                      <option key={u.id || u._id} value={u.id || u._id}>
                        {u.name || u.email} ({u.staffRole || u.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 font-bold mb-1">Employee Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Karthik M"
                    value={form.employeeName}
                    onChange={(e) => setForm(prev => ({ ...prev, employeeName: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Employee Code</label>
                  <input
                    type="text"
                    placeholder="EMP-01"
                    value={form.employeeCode}
                    onChange={(e) => setForm(prev => ({ ...prev, employeeCode: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Payroll Month *</label>
                  <input
                    type="month"
                    required
                    value={form.month}
                    onChange={(e) => setForm(prev => ({ ...prev, month: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Department</label>
                  <select
                    value={form.department}
                    onChange={(e) => setForm(prev => ({ ...prev, department: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800 cursor-pointer"
                  >
                    {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Designation</label>
                  <input
                    type="text"
                    placeholder="e.g. Production Lead"
                    value={form.designation}
                    onChange={(e) => setForm(prev => ({ ...prev, designation: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Monthly Base (₹) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    placeholder="25000"
                    value={form.baseSalary}
                    onChange={(e) => setForm(prev => ({ ...prev, baseSalary: e.target.value }))}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-black text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Working Days</label>
                  <input
                    type="number"
                    min="1"
                    value={form.totalWorkingDays}
                    onChange={(e) => setForm(prev => ({ ...prev, totalWorkingDays: e.target.value }))}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Days Worked</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={form.daysWorked}
                    onChange={(e) => setForm(prev => ({ ...prev, daysWorked: e.target.value }))}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-bold text-indigo-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Allowances (+₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.allowances}
                    onChange={(e) => setForm(prev => ({ ...prev, allowances: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Incentives / OT (+₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.incentives}
                    onChange={(e) => setForm(prev => ({ ...prev, incentives: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Deductions (-₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.deductions}
                    onChange={(e) => setForm(prev => ({ ...prev, deductions: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-rose-700"
                  />
                </div>
              </div>

              {/* Live Calculation Summary Banner */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-black uppercase text-emerald-700">Live Attendance Proration</p>
                  <p className="text-xs font-bold text-slate-700">
                    Prorated Base: ₹{liveCalc.prorated.toLocaleString('en-IN')} ({form.daysWorked || 0}/{form.totalWorkingDays || 26} days)
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-black uppercase text-emerald-700">Net Payable Salary</p>
                  <p className="text-xl font-black text-emerald-700">₹{liveCalc.net.toLocaleString('en-IN')}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Payroll Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm(prev => ({ ...prev, status: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 cursor-pointer"
                  >
                    <option value="DRAFT">Draft</option>
                    <option value="APPROVED">Approved (Ready to Pay)</option>
                    <option value="PAID">Paid (Post to Expense Ledger)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">Payment Mode</label>
                  <select
                    value={form.paymentMode}
                    onChange={(e) => setForm(prev => ({ ...prev, paymentMode: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800 cursor-pointer"
                  >
                    {PAYMENT_MODES.map(m => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">UTR / Transaction Ref</label>
                  <input
                    type="text"
                    placeholder="Optional ref no."
                    value={form.transactionRef}
                    onChange={(e) => setForm(prev => ({ ...prev, transactionRef: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-bold mb-1">Notes</label>
                <input
                  type="text"
                  placeholder="Optional remarks (overtime shift, advance recovery...)"
                  value={form.notes}
                  onChange={(e) => setForm(prev => ({ ...prev, notes: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-700"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex gap-3">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold rounded-xl cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl shadow-md shadow-emerald-200 cursor-pointer disabled:opacity-50">
                  {saving ? 'Saving...' : (form.id ? 'Update Salary' : 'Save Salary Record')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mark Paid Modal */}
      {payModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4">
          <div className="bg-white max-w-md w-full rounded-2xl shadow-xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 bg-emerald-50 flex justify-between items-center">
              <div>
                <h3 className="font-black text-slate-800 text-sm">Confirm Salary Payout</h3>
                <p className="text-[11px] text-emerald-700 font-bold">
                  {payModalItem.employeeName} — ₹{Number(payModalItem.netSalary || 0).toLocaleString('en-IN')} ({payModalItem.month})
                </p>
              </div>
              <button type="button" onClick={() => setPayModalItem(null)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleMarkPaid} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 font-bold mb-1">Payout Date *</label>
                <input
                  type="date"
                  required
                  value={payForm.paidDate}
                  onChange={(e) => setPayForm(prev => ({ ...prev, paidDate: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-bold mb-1">Payment Mode *</label>
                <select
                  value={payForm.paymentMode}
                  onChange={(e) => setPayForm(prev => ({ ...prev, paymentMode: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold cursor-pointer"
                >
                  {PAYMENT_MODES.map(m => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 font-bold mb-1">Transaction / UTR Reference</label>
                <input
                  type="text"
                  placeholder="e.g. NEFT123456"
                  value={payForm.transactionRef}
                  onChange={(e) => setPayForm(prev => ({ ...prev, transactionRef: e.target.value }))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
              </div>
              <p className="text-[11px] text-slate-500 bg-blue-50 border border-blue-100 rounded-xl p-2.5">
                Confirming payout automatically creates/updates a single <span className="font-bold text-blue-700">APPROVED</span> entry under Expense Category <span className="font-bold">SALARY</span> in Finance &amp; P/L Reports.
              </p>
              <div className="pt-2 flex gap-2">
                <button type="button" onClick={() => setPayModalItem(null)} className="flex-1 py-2.5 bg-slate-100 text-slate-600 font-bold rounded-xl cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={paying} className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                  <Send className="w-3.5 h-3.5" />
                  <span>{paying ? 'Posting...' : 'Mark Paid & Post'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Pay Slip Modal */}
      {slipItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white max-w-lg w-full rounded-2xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <div>
                <h3 className="font-black text-slate-900 text-base">MANSARA FOODS — PAY SLIP</h3>
                <p className="text-xs text-slate-500 font-semibold">Salary Period: {slipItem.month}</p>
              </div>
              <button type="button" onClick={() => setSlipItem(null)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Employee</span>
                  <span className="font-black text-slate-800 text-sm">{slipItem.employeeName}</span>
                  <span className="block text-[11px] text-slate-500">{slipItem.employeeCode || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Department / Role</span>
                  <span className="font-bold text-slate-800">{slipItem.department}</span>
                  <span className="block text-[11px] text-slate-500">{slipItem.designation}</span>
                </div>
              </div>

              <div className="space-y-2 border border-slate-100 rounded-xl p-3">
                <div className="flex justify-between">
                  <span className="text-slate-500">Monthly Base ({slipItem.daysWorked}/{slipItem.totalWorkingDays} days worked)</span>
                  <span className="font-bold text-slate-800">₹{Number(slipItem.proratedSalary || 0).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Allowances</span>
                  <span className="font-bold text-emerald-700">+₹{Number(slipItem.allowances || 0).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Incentives / Overtime</span>
                  <span className="font-bold text-emerald-700">+₹{Number(slipItem.incentives || 0).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Deductions</span>
                  <span className="font-bold text-rose-700">-₹{Number(slipItem.deductions || 0).toLocaleString('en-IN')}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between text-sm font-black text-slate-900">
                  <span>NET SALARY PAYABLE</span>
                  <span className="text-emerald-700">₹{Number(slipItem.netSalary || 0).toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Status: <strong className="text-slate-800">{slipItem.status}</strong></span>
                <span>Mode: <strong className="text-slate-800">{slipItem.paymentMode}</strong></span>
              </div>

              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setSlipItem(null)} className="flex-1 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl cursor-pointer">
                  Close
                </button>
                <button type="button" onClick={() => window.print()} className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer">
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Slip</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
