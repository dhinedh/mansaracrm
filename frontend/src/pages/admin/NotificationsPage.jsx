// src/pages/admin/NotificationsPage.jsx
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  Bell, CheckCheck, Trash2, Info, TrendingUp, Package,
  ShieldAlert, Truck, AlertCircle, MailOpen, Mail, MapPin, Store
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';

const CATEGORIES = [
  { id: 'ALL',      label: 'All',              icon: Bell },
  { id: 'ORDERS',   label: 'Orders',           icon: Info },
  { id: 'DISPATCH', label: 'Dispatch & Stock', icon: Truck },
  { id: 'BILLING',  label: 'Finance',          icon: TrendingUp },
  { id: 'ACCOUNT',  label: 'Accounts',         icon: ShieldAlert },
  { id: 'SYSTEM',   label: 'System',           icon: AlertCircle },
];

const TYPE_META = {
  STOCK_TRANSFER:     { label: 'Stock Transfer',    color: 'bg-emerald-100 text-emerald-700 border-emerald-200', icon: Package,      dot: 'bg-emerald-500' },
  DELIVERY_UPDATE:    { label: 'Delivery Update',   color: 'bg-sky-100 text-sky-700 border-sky-200',             icon: Truck,        dot: 'bg-sky-500' },
  DISPATCH_AVAILABLE: { label: 'Delivery Available', color: 'bg-amber-100 text-amber-900 border-amber-300',       icon: Truck,        dot: 'bg-amber-500' },
  DISPATCH_ASSIGNED:  { label: 'Dispatch Assigned', color: 'bg-indigo-100 text-indigo-800 border-indigo-200',    icon: Truck,        dot: 'bg-indigo-500' },
  DISPATCH_CLAIMED:   { label: 'Delivery Claimed',  color: 'bg-teal-100 text-teal-800 border-teal-200',          icon: Truck,        dot: 'bg-teal-500' },
  UNCLAIMED_DISPATCH: { label: 'Unclaimed Alert',   color: 'bg-rose-100 text-rose-800 border-rose-300',          icon: ShieldAlert,  dot: 'bg-rose-600' },
  DELIVERY_DATE_CHANGED: { label: 'Date Rescheduled', color: 'bg-amber-100 text-amber-800 border-amber-200',     icon: Truck,        dot: 'bg-amber-500' },
  STOCK_CONFIRMED:    { label: 'Stock Confirmed',   color: 'bg-blue-100 text-blue-800 border-blue-200',          icon: Package,      dot: 'bg-blue-500' },
  STOCK_TAKEN:        { label: 'Out for Delivery',  color: 'bg-emerald-100 text-emerald-800 border-emerald-200', icon: Truck,        dot: 'bg-emerald-600' },
  DELIVERY_COMPLETED: { label: 'Delivered Proof',   color: 'bg-emerald-100 text-emerald-800 border-emerald-300', icon: Truck,        dot: 'bg-emerald-600' },
  RETURN_SUBMITTED:   { label: 'Delivery Return',   color: 'bg-orange-100 text-orange-800 border-orange-200',    icon: AlertCircle,  dot: 'bg-orange-500' },
  STOCK_SHORTAGE:     { label: 'Stock Shortage',    color: 'bg-rose-100 text-rose-800 border-rose-300',          icon: ShieldAlert,  dot: 'bg-rose-600' },
  DISPATCH_REASSIGNED:{ label: 'Dispatch Reassigned', color: 'bg-slate-100 text-slate-700 border-slate-300',      icon: Truck,        dot: 'bg-slate-500' },
  INVOICE_GENERATED:  { label: 'Billing / Invoice', color: 'bg-rose-100 text-rose-700 border-rose-200',          icon: TrendingUp,   dot: 'bg-rose-500' },
  ACCOUNT_UPDATE:    { label: 'Account',           color: 'bg-amber-100 text-amber-700 border-amber-200',       icon: ShieldAlert,  dot: 'bg-amber-500' },
  SYSTEM:            { label: 'System',            color: 'bg-violet-100 text-violet-700 border-violet-200',    icon: AlertCircle,  dot: 'bg-violet-500' },
  // SYSTEM sub-types (differentiated by metadata)
  REQUEST:           { label: 'Purchase Request',  color: 'bg-indigo-100 text-indigo-700 border-indigo-200',   icon: Info,         dot: 'bg-indigo-500' },
  RETURN:            { label: 'Return',             color: 'bg-orange-100 text-orange-700 border-orange-200',   icon: AlertCircle,  dot: 'bg-orange-500' },
  TICKET:            { label: 'Service Ticket',    color: 'bg-teal-100 text-teal-700 border-teal-200',         icon: Info,         dot: 'bg-teal-500' },
  // Field Sales types
  ORDER_REQUEST:     { label: 'Order Request',     color: 'bg-amber-100 text-amber-900 border-amber-300',       icon: Package,      dot: 'bg-amber-500' },
  FIELD_SALES:       { label: 'Field Sales',       color: 'bg-blue-100 text-blue-900 border-blue-300',          icon: MapPin,       dot: 'bg-blue-500' },
};

function groupByDate(list) {
  const groups = {};
  list.forEach(n => {
    const d = new Date(n.createdAt);
    const today = new Date();
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    let key;
    if (d.toDateString() === today.toDateString()) key = 'Today';
    else if (d.toDateString() === yesterday.toDateString()) key = 'Yesterday';
    else key = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
    if (!groups[key]) groups[key] = [];
    groups[key].push(n);
  });
  return groups;
}

// Resolve effective sub-type for SYSTEM & FIELD_SALES notifications
function getEffectiveMeta(n) {
  const m = n.metadata || {};
  if (n.type === 'ORDER_REQUEST' || m.actionType === 'ORDER_REQUEST' || m.fieldOrderId) {
    return TYPE_META.ORDER_REQUEST;
  }
  if (n.type === 'FIELD_SALES' || m.source === 'FIELD_SALES' || m.actionType) {
    return TYPE_META.FIELD_SALES;
  }
  if (n.type === 'SYSTEM') {
    if (m.requestId) return TYPE_META.REQUEST;
    if (m.returnId)  return TYPE_META.RETURN;
    if (m.ticketId)  return TYPE_META.TICKET;
  }
  return TYPE_META[n.type] || TYPE_META.SYSTEM;
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('ALL');
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const navigate = useNavigate();
  const { user } = useAuthStore();

  useEffect(() => { fetchNotifications(); }, []);

  const fetchNotifications = async () => {
    try {
      const res = await axios.get('/notifications');
      setNotifications(res.data.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await axios.patch('/notifications/read-all');
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    } catch (err) { console.error(err); }
  };

  const handleMarkRead = async (id) => {
    try {
      await axios.patch(`/notifications/${id}/read`);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
    } catch (err) { console.error(err); }
  };

  const handleDelete = async (id) => {
    try {
      await axios.delete(`/notifications/${id}`);
      setNotifications(prev => prev.filter(n => n.id !== id));
    } catch (err) { console.error(err); }
  };

  const handleNotificationClick = async (n) => {
    if (!n.isRead) {
      try {
        await axios.patch(`/notifications/${n.id}/read`);
        setNotifications(prev => prev.map(notif => notif.id === n.id ? { ...notif, isRead: true } : notif));
      } catch (err) { console.error(err); }
    }

    const role = user?.role;
    const m = n.metadata || {};
    const { transferId, invoiceId, dealerId, requestId, returnId, ticketId } = m;

    if (role === 'ADMIN') {
      const isQuotation = m.actionType === 'QUOTATION_APPROVAL' || !!m.quotationId || !!m.quotationNo || (n.title && n.title.toLowerCase().includes('quotation approval'));
      const isMargin = m.actionType === 'MARGIN_REQUEST' || !!m.marginRequestId;

      if (m.dispatchId) {
        navigate(`/admin/dispatches/${m.dispatchId}`);
      } else if (isQuotation) {
        const quoteNo = m.quotationNo || (n.title?.match(/MF\/(?:QN|INV)\/[^\s\)\:]+/i)?.[0]) || (n.message?.match(/MF\/(?:QN|INV)\/[^\s\)\:]+/i)?.[0]);
        navigate('/admin/sales-approvals', { state: { quotationId: m.quotationId, quotationNo: quoteNo, activeTab: 'quotations' } });
      } else if (isMargin) {
        navigate('/admin/sales-approvals', { state: { marginRequestId: m.marginRequestId, activeTab: 'margins' } });
      } else if (n.type === 'ORDER_REQUEST' || m.actionType === 'ORDER_REQUEST' || m.fieldOrderId) {
        navigate('/admin/requests?tab=field', { state: { orderId: m.fieldOrderId, orderNumber: m.orderNumber } });
      } else if (m.actionType === 'STORE_VISIT' || m.actionType === 'VISIT_CHECKOUT' || m.actionType === 'BEAT_VISIT' || m.visitId) {
        navigate('/admin/store-visits', { state: { visitId: m.visitId } });
      } else if (m.actionType === 'NEW_STORE_LEAD' || m.actionType === 'STOCK_AUDIT' || m.actionType === 'STOCK_ADJUSTMENT') {
        navigate('/admin/retail-stores', { state: { storeId: m.storeId } });
      } else if (m.actionType === 'PAYMENT_COLLECTION') {
        navigate('/admin/collections');
      } else if (n.type === 'STOCK_TRANSFER' || n.type === 'DELIVERY_UPDATE' || n.type === 'INVOICE_GENERATED' || m.actionType === 'FIELD_INVOICE') {
        navigate('/admin/invoice-ledger', { state: { invoiceId } });
      } else if (n.type === 'ACCOUNT_UPDATE') {
        navigate('/admin/dealers', { state: { dealerId } });
      } else if (m.storeId) {
        navigate('/admin/retail-stores', { state: { storeId: m.storeId } });
      } else if (n.type === 'SYSTEM') {
        // Differentiate SYSTEM sub-types by metadata key
        if (requestId)  navigate('/admin/requests',  { state: { requestId } });
        else if (returnId)  navigate('/admin/returns',   { state: { returnId } });
        else if (ticketId)  navigate('/admin/services',  { state: { ticketId } });
        else if (m.targetUrl) {
          try {
            const urlObj = new URL(m.targetUrl, window.location.origin);
            navigate(urlObj.pathname + urlObj.search);
          } catch (e) {
            navigate(m.targetUrl.startsWith('/') ? m.targetUrl : '/admin/notifications');
          }
        }
        else navigate('/admin/notifications');
      } else if (m.targetUrl) {
        try {
          const urlObj = new URL(m.targetUrl, window.location.origin);
          navigate(urlObj.pathname + urlObj.search);
        } catch (e) {
          navigate(m.targetUrl.startsWith('/') ? m.targetUrl : '/admin/notifications');
        }
      } else {
        navigate('/admin/notifications');
      }
    } else if (role === 'SALESPERSON') {
      if (m.dispatchId) {
        navigate(`/sales/dispatches/${m.dispatchId}`);
      } else if (m.quotationId) {
        navigate('/sales/quotations');
      } else if (m.fieldOrderId) {
        navigate('/sales/orders');
      } else if (m.actionUrl && m.actionUrl.startsWith('/sales')) {
        navigate(m.actionUrl);
      } else {
        navigate('/sales/dispatches');
      }
    } else if (role === 'DELIVERY_PERSON') {
      if (m.dispatchId) {
        navigate(`/delivery/dispatches/${m.dispatchId}`);
      } else if (m.actionUrl && m.actionUrl.startsWith('/delivery')) {
        navigate(m.actionUrl);
      } else {
        navigate('/delivery/dispatches');
      }
    } else {
      // DEALER
      if (n.type === 'STOCK_TRANSFER' || n.type === 'DELIVERY_UPDATE') {
        navigate('/dealer/ledgers', { state: { activeTab: 'transfers', transferId } });
      } else if (n.type === 'INVOICE_GENERATED') {
        navigate('/dealer/ledgers', { state: { activeTab: 'invoices', invoiceId } });
      } else if (n.type === 'ACCOUNT_UPDATE') {
        navigate('/dealer/profile');
      } else if (n.type === 'SYSTEM') {
        if (requestId)  navigate('/dealer/requests',  { state: { requestId } });
        else if (returnId)  navigate('/dealer/returns',   { state: { returnId } });
        else if (ticketId)  navigate('/dealer/services',  { state: { ticketId } });
        else navigate('/dealer/notifications');
      } else {
        navigate('/dealer/notifications');
      }
    }
  };

  // Shared category matcher used by both badge counts and list filter
  const matchesCategory = (n, tabId) => {
    if (tabId === 'ALL') return true;
    const m = n.metadata || {};
    const isQuotation = m.actionType === 'QUOTATION_APPROVAL' || !!m.quotationId || !!m.quotationNo || (n.title && n.title.toLowerCase().includes('quotation approval'));
    const isOrderOrApproval = n.type === 'ORDER_REQUEST' || m.actionType === 'ORDER_REQUEST' || m.actionType === 'MARGIN_REQUEST' || isQuotation || !!m.fieldOrderId || (n.type === 'SYSTEM' && !!(m.requestId || m.ticketId));
    const isDispatchOrStock = ['STOCK_TRANSFER', 'DELIVERY_UPDATE', 'DISPATCH_AVAILABLE', 'DISPATCH_ASSIGNED', 'DISPATCH_CLAIMED', 'UNCLAIMED_DISPATCH', 'DELIVERY_DATE_CHANGED', 'STOCK_CONFIRMED', 'STOCK_TAKEN', 'DELIVERY_COMPLETED', 'RETURN_SUBMITTED', 'STOCK_SHORTAGE', 'DISPATCH_REASSIGNED'].includes(n.type) || m.actionType === 'STOCK_AUDIT' || m.actionType === 'STOCK_ADJUSTMENT' || !!m.dispatchId || !!m.returnId;
    const isBilling = n.type === 'INVOICE_GENERATED' || m.actionType === 'FIELD_INVOICE' || m.actionType === 'PAYMENT_COLLECTION';
    const isAccount = n.type === 'ACCOUNT_UPDATE' || m.actionType === 'NEW_STORE_LEAD';

    if (tabId === 'ORDERS')   return isOrderOrApproval;
    if (tabId === 'DISPATCH') return isDispatchOrStock;
    if (tabId === 'BILLING')  return isBilling || isQuotation;
    if (tabId === 'ACCOUNT')  return isAccount;
    if (tabId === 'SYSTEM')   return !isOrderOrApproval && !isDispatchOrStock && !isBilling && !isAccount;
    return true;
  };

  // Count per category for tab badges
  const countFor = (tabId) => notifications.filter(n => !n.isRead && matchesCategory(n, tabId)).length;

  const filtered = notifications.filter(n => {
    if (showUnreadOnly && n.isRead) return false;
    return matchesCategory(n, activeTab);
  });

  const unreadTotal = notifications.filter(n => !n.isRead).length;
  const grouped = groupByDate(filtered);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-black text-slate-800 tracking-tight flex items-center space-x-2">
            <span>Notification Center</span>
            {unreadTotal > 0 && (
              <span className="bg-rose-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                {unreadTotal} unread
              </span>
            )}
          </h2>
          <p className="text-slate-500 text-xs mt-0.5">
            Real-time alerts for billing, stock movements, deliveries, and account updates.
          </p>
        </div>
        {unreadTotal > 0 && (
          <button
            onClick={handleMarkAllRead}
            className="inline-flex items-center space-x-1.5 text-xs font-bold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 px-3.5 py-2 rounded-xl transition-all border border-rose-100 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {/* Unread spotlight */}
      {unreadTotal > 0 && !showUnreadOnly && activeTab === 'ALL' && (
        <div className="bg-rose-50 border border-rose-100 rounded-2xl px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 bg-rose-100 rounded-full flex items-center justify-center">
              <Mail className="w-4 h-4 text-rose-600" />
            </div>
            <div>
              <p className="text-xs font-bold text-rose-800">You have {unreadTotal} unread notification{unreadTotal > 1 ? 's' : ''}</p>
              <p className="text-[10px] text-rose-600">Click any notification to mark it read and navigate to the related section.</p>
            </div>
          </div>
          <button
            onClick={() => setShowUnreadOnly(true)}
            className="text-[10px] font-bold text-rose-700 bg-white border border-rose-200 px-3 py-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
          >
            Show unread only
          </button>
        </div>
      )}

      {/* Category Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="flex border-b border-slate-100 overflow-x-auto">
          {CATEGORIES.map(tab => {
            const count = countFor(tab.id);
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center space-x-2 px-4 py-3.5 text-xs font-bold whitespace-nowrap transition-all border-b-2 cursor-pointer flex-shrink-0 ${
                  isActive
                    ? 'border-rose-600 text-rose-700 bg-rose-50/50'
                    : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-rose-600' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {count > 0 && (
                  <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${
                    isActive ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}

          {/* Unread toggle on the right */}
          <div className="ml-auto flex items-center pr-4 pl-2 border-l border-slate-100">
            <label className="flex items-center space-x-2 text-[10px] font-bold text-slate-500 cursor-pointer select-none whitespace-nowrap">
              <div
                onClick={() => setShowUnreadOnly(v => !v)}
                className={`w-8 h-4 rounded-full transition-colors cursor-pointer relative ${showUnreadOnly ? 'bg-rose-600' : 'bg-slate-200'}`}
              >
                <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-transform ${showUnreadOnly ? 'translate-x-4' : 'translate-x-0.5'}`} />
              </div>
              <span>Unread only</span>
            </label>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-rose-600" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <MailOpen className="w-10 h-10 text-slate-200 mx-auto mb-3 stroke-1" />
            <p className="text-slate-500 text-xs font-bold">No notifications here</p>
            <p className="text-[10px] text-slate-400 mt-1">
              {showUnreadOnly ? 'No unread notifications in this category.' : 'All caught up in this category.'}
            </p>
            {showUnreadOnly && (
              <button
                onClick={() => setShowUnreadOnly(false)}
                className="mt-4 text-xs font-bold text-rose-600 hover:underline cursor-pointer"
              >
                Show all notifications
              </button>
            )}
          </div>
        ) : (
          <div>
            {Object.entries(grouped).map(([dateLabel, items]) => (
              <div key={dateLabel}>
                {/* Date separator */}
                <div className="px-5 py-2 bg-slate-50/70 border-b border-slate-100 border-t border-t-slate-100">
                  <span className="text-[9px] font-black uppercase text-slate-400 tracking-widest">{dateLabel}</span>
                </div>
                {items.map((n) => {
                  const meta = getEffectiveMeta(n);
                  const Icon = meta.icon;

                  // Compute a human-readable destination label
                  const role = user?.role;
                  const m = n.metadata || {};
                  const { requestId, returnId, ticketId, transferId, invoiceId } = m;
                  let destLabel = null;
                  const isQuotation = m.actionType === 'QUOTATION_APPROVAL' || !!m.quotationId || !!m.quotationNo || (n.title && n.title.toLowerCase().includes('quotation approval'));
                  const isMargin = m.actionType === 'MARGIN_REQUEST' || !!m.marginRequestId;
                  if (m.dispatchId) {
        navigate(`/admin/dispatches/${m.dispatchId}`);
      } else if (isQuotation) {
                    destLabel = '→ Approvals';
                  } else if (isMargin) {
                    destLabel = '→ Approvals';
                  } else if (n.type === 'ORDER_REQUEST' || m.actionType === 'ORDER_REQUEST' || m.fieldOrderId) {
                    destLabel = '→ Field Orders';
                  } else if (m.actionType === 'STORE_VISIT' || m.actionType === 'VISIT_CHECKOUT' || m.actionType === 'BEAT_VISIT' || m.visitId) {
                    destLabel = '→ Store Visits';
                  } else if (m.actionType === 'NEW_STORE_LEAD' || m.actionType === 'STOCK_AUDIT' || m.actionType === 'STOCK_ADJUSTMENT') {
                    destLabel = '→ Stores & Stock';
                  } else if (m.actionType === 'PAYMENT_COLLECTION') {
                    destLabel = '→ Collections';
                  } else if (n.type === 'STOCK_TRANSFER' || n.type === 'DELIVERY_UPDATE') {
                    destLabel = role === 'ADMIN' ? '→ Transfers' : '→ Ledger / Transfers';
                  } else if (n.type === 'INVOICE_GENERATED' || m.actionType === 'FIELD_INVOICE') {
                    destLabel = role === 'ADMIN' ? '→ Invoice Ledger' : '→ Ledger / Invoices';
                  } else if (n.type === 'ACCOUNT_UPDATE') {
                    destLabel = role === 'ADMIN' ? '→ Dealers' : '→ My Profile';
                  } else if (m.storeId) {
                    destLabel = '→ Stores & Stock';
                  } else if (n.type === 'SYSTEM') {
                    if (requestId) destLabel = role === 'ADMIN' ? '→ Purchase Orders' : '→ My Requests';
                    else if (returnId) destLabel = '→ Returns';
                    else if (ticketId) destLabel = '→ Service Tickets';
                  }
                  return (
                    <div
                      key={n.id}
                      onClick={() => handleNotificationClick(n)}
                      className={`flex items-start gap-3 sm:gap-4 px-3.5 py-3 sm:px-5 sm:py-4 border-b border-slate-100 last:border-0 cursor-pointer transition-all group ${
                        n.isRead
                          ? 'hover:bg-slate-50/50'
                          : 'bg-rose-50/20 hover:bg-rose-50/40 border-l-4 border-l-rose-500'
                      }`}
                    >
                      {/* Unread dot */}
                      <div className="pt-1.5 w-2 sm:w-3 shrink-0 flex flex-col items-center">
                        {!n.isRead && (
                          <div className={`w-2 h-2 rounded-full ${meta.dot}`} />
                        )}
                      </div>

                      {/* Icon (desktop / tablet) */}
                      <div className={`hidden sm:flex w-9 h-9 rounded-xl items-center justify-center shrink-0 ${n.isRead ? 'bg-slate-50' : 'bg-white shadow-sm border border-slate-100'}`}>
                        <Icon className="w-4 h-4 text-slate-500" />
                      </div>

                      {/* Body */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center flex-wrap gap-1.5 sm:gap-2">
                          <span className={`inline-flex items-center text-[9px] font-black px-2 py-0.5 rounded-full border uppercase tracking-wide ${meta.color}`}>
                            {meta.label}
                          </span>
                          {!n.isRead && (
                            <span className="text-[9px] bg-rose-600 text-white font-black px-1.5 py-0.5 rounded-full uppercase tracking-wider">
                              New
                            </span>
                          )}
                          {destLabel && (
                            <span className="hidden sm:inline-block text-[9px] font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-md">
                              {destLabel}
                            </span>
                          )}
                        </div>
                        <h4 className={`text-xs font-bold leading-snug ${n.isRead ? 'text-slate-600' : 'text-slate-900'}`}>
                          {n.title}
                        </h4>
                        <p className="hidden sm:block text-[11px] text-slate-500 leading-relaxed line-clamp-2">
                          {n.message}
                        </p>
                        <p className="sm:hidden text-[11px] text-slate-500 leading-snug line-clamp-1">
                          {n.message}
                        </p>
                        <span className="block text-[9px] text-slate-400 font-semibold">
                          {new Date(n.createdAt).toLocaleString('en-IN', {
                            day: '2-digit', month: 'short',
                            hour: '2-digit', minute: '2-digit'
                          })}
                          {destLabel ? ` • ${destLabel.replace('→ ', '')}` : ''}
                        </span>
                      </div>

                      {/* Actions (visible on mobile tap, hover-revealed on desktop) */}
                      <div className="flex items-center space-x-1 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        {!n.isRead && (
                          <button
                            onClick={e => { e.stopPropagation(); handleMarkRead(n.id); }}
                            title="Mark as read"
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <MailOpen className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={e => { e.stopPropagation(); handleDelete(n.id); }}
                          title="Delete notification"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
