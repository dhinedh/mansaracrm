// src/pages/sales/SalesOrdersPage.jsx
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  ShoppingBag, Plus, Trash2, Clock, CheckCircle2, 
  FileText, Send, ArrowRight, RefreshCw, X, AlertCircle,
  Download, Eye, Printer, Copy, Search
} from 'lucide-react';
import WhatsAppShareModal from '../../components/WhatsAppShareModal';
import {
  buildQuotationHtml,
  triggerPrintQuotation,
  downloadQuotationHtml,
  downloadQuotationPdf,
  formatQuotationWhatsAppText
} from '../../utils/quotationHelper';

export default function SalesOrdersPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const getInitialTab = () => {
    const p = window.location.pathname;
    if (p.includes('/quotations')) return 'quotations';
    if (p.includes('/amendments')) return 'amendments';
    return 'orders';
  };

  const [activeTab, setActiveTab] = useState(getInitialTab);
  const [shops, setShops] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  // New Order Form state (Module 18, 19)
  const [selectedShopId, setSelectedShopId] = useState('');
  const [orderItems, setOrderItems] = useState([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [orderSubmitting, setOrderSubmitting] = useState(false);

  // Booked Orders state
  const [bookedOrders, setBookedOrders] = useState([]);
  const [orderSearch, setOrderSearch] = useState('');

  // Quotation state (Module 20)
  const [quotations, setQuotations] = useState([]);
  const [quoteSearch, setQuoteSearch] = useState('');
  const [quoteStatusFilter, setQuoteStatusFilter] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('status') || 'ALL';
  });
  const [quoteCustomerName, setQuoteCustomerName] = useState('');
  const [quoteCustomerPhone, setQuoteCustomerPhone] = useState('');
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [whatsAppPhone, setWhatsAppPhone] = useState('');
  const [whatsAppMessage, setWhatsAppMessage] = useState('');
  const [activeQuotationData, setActiveQuotationData] = useState(null);
  const [previewQuote, setPreviewQuote] = useState(null);

  // Amendments & returns state (Module 22, 23)
  const [amendments, setAmendments] = useState([]);
  const [amendModalOpen, setAmendModalOpen] = useState(false);
  const [amendRefNo, setAmendRefNo] = useState('');
  const [amendType, setAmendType] = useState('AMENDMENT');
  const [amendReason, setAmendReason] = useState('');
  const [companySettings, setCompanySettings] = useState(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [shopsRes, prodRes, quoteRes, amendRes, ordersRes, settingsRes] = await Promise.all([
        axios.get('/field-sales/shops'),
        axios.get('/field-sales/catalogue'),
        axios.get('/field-sales/quotations'),
        axios.get('/field-sales/amendments'),
        axios.get('/field-sales/orders'),
        axios.get('/billing/settings').catch(() => ({ data: { data: null } }))
      ]);

      if (shopsRes.data?.success) setShops(shopsRes.data.data || []);
      if (prodRes.data?.success) setProducts(prodRes.data.data.products || []);
      if (quoteRes.data?.success) setQuotations(quoteRes.data.data || []);
      if (amendRes.data?.success) setAmendments(amendRes.data.data || []);
      if (ordersRes.data?.success) setBookedOrders(ordersRes.data.data || []);
      if (settingsRes.data?.success && settingsRes.data.data) setCompanySettings(settingsRes.data.data);

      if (shopsRes.data?.data?.length > 0) {
        setSelectedShopId(shopsRes.data.data[0]._id);
      }
    } catch (err) {
      console.error('Error loading order data:', err);
    } finally {
      setLoading(false);
    }
  };

  // Sync tab & quotation filter with URL
  useEffect(() => {
    const path = location.pathname;
    const params = new URLSearchParams(location.search);
    const statusParam = params.get('status');
    setQuoteStatusFilter(statusParam || 'ALL');
    if (path.includes('/quotations')) {
      setActiveTab('quotations');
    } else if (path.includes('/amendments')) {
      setActiveTab('amendments');
    } else {
      setActiveTab('orders');
    }
  }, [location.pathname, location.search]);

  const handleTabClick = (tab) => {
    setActiveTab(tab);
    if (tab === 'quotations') navigate('/sales/quotations');
    else if (tab === 'orders') navigate('/sales/tracking');
    else if (tab === 'amendments') navigate('/sales/amendments');
    else navigate('/sales/orders');
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Add Item to Order
  const handleAddItem = (productId) => {
    const prod = products.find(p => p._id === productId);
    if (!prod) return;

    const existing = orderItems.find(item => item.productId === productId);
    if (existing) {
      setOrderItems(orderItems.map(item => 
        item.productId === productId 
          ? { ...item, quantity: item.quantity + 1 } 
          : item
      ));
    } else {
      setOrderItems([...orderItems, {
        productId: prod._id,
        productName: prod.name,
        unitPrice: prod.mrp || 100,
        quantity: 1
      }]);
    }
  };

  // Remove Item
  const handleRemoveItem = (productId) => {
    setOrderItems(orderItems.filter(i => i.productId !== productId));
  };

  // Order Subtotal
  const orderSubtotal = orderItems.reduce((acc, item) => acc + (item.unitPrice * item.quantity), 0);

  // Submit Order (Module 18)
  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    if (!selectedShopId || orderItems.length === 0) {
      alert('Please select a customer shop and add at least one product.');
      return;
    }

    setOrderSubmitting(true);
    try {
      const res = await axios.post('/field-sales/orders', {
        storeId: selectedShopId,
        items: orderItems,
        notes: orderNotes
      });

      if (res.data?.success) {
        alert('Order booked successfully! Order No: ' + res.data.data.orderNumber);
        setOrderItems([]);
        setOrderNotes('');
        await fetchData();
        setActiveTab('orders');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to submit order');
    } finally {
      setOrderSubmitting(false);
    }
  };

  const handleDownloadQuotation = async (q) => {
    const isApproved = q.status === 'APPROVED';
    const enriched = {
      ...q,
      isInvoice: isApproved,
      companySettings: companySettings || q.companySettings
    };
    try {
      await downloadQuotationPdf(enriched);
    } catch (err) {
      const htmlContent = buildQuotationHtml(enriched);
      const prefix = isApproved ? 'Invoice' : 'Quotation';
      const num = isApproved ? (q.invoiceNo || (q.quotationNo ? q.quotationNo.replace(/QTN|qtn|QN|qn|QT-/g, 'INV-') : 'INV')) : q.quotationNo;
      const fileName = `${prefix}_${(num || 'Mansara').replace(/[^a-zA-Z0-9_-]/g, '_')}.html`;
      downloadQuotationHtml(htmlContent, fileName);
      triggerPrintQuotation(htmlContent);
    }
  };

  const handleShareWhatsApp = (q) => {
    const isApproved = q.status === 'APPROVED';
    const enriched = {
      ...q,
      isInvoice: isApproved,
      companySettings: companySettings || q.companySettings
    };
    setActiveQuotationData(enriched);
    const text = formatQuotationWhatsAppText(enriched);
    const phone = q.customerPhone || q.customerId?.phone || q.dealerId?.phone || '';
    setWhatsAppPhone(phone);
    setWhatsAppMessage(text);
    setShowWhatsAppModal(true);
  };

  // Submit Quotation (Module 20)
  const handleCreateQuotation = async (e) => {
    e.preventDefault();
    if (!quoteCustomerName || orderItems.length === 0) {
      alert('Please enter customer name and at least one item');
      return;
    }

    try {
      const res = await axios.post('/field-sales/quotations', {
        customerName: quoteCustomerName,
        customerPhone: quoteCustomerPhone,
        items: orderItems
      });

      if (res.data?.success) {
        const createdQuote = res.data.data;
        alert('Quotation submitted for review! Quotation No: ' + createdQuote.quotationNo);
        setQuoteCustomerName('');
        setQuoteCustomerPhone('');
        const qRes = await axios.get('/field-sales/quotations');
        if (qRes.data?.success) setQuotations(qRes.data.data);
        // Automatically open WhatsApp share modal with the newly created quote
        handleShareWhatsApp(createdQuote);
      }
    } catch (err) {
      alert('Failed to create quotation');
    }
  };

  // Submit Amendment / Return (Module 22, 23)
  const handleSubmitAmendment = async (e) => {
    e.preventDefault();
    if (!amendRefNo || !amendReason) return;

    try {
      const res = await axios.post('/field-sales/amendments', {
        referenceNo: amendRefNo,
        requestType: amendType,
        reason: amendReason
      });

      if (res.data?.success) {
        alert('Request submitted to Admin for review');
        setAmendModalOpen(false);
        setAmendRefNo('');
        setAmendReason('');
        const aRes = await axios.get('/field-sales/amendments');
        if (aRes.data?.success) setAmendments(aRes.data.data);
      }
    } catch (err) {
      alert('Failed to submit amendment request');
    }
  };

  return (
    <div className="space-y-5">
      {/* 3 Tabs in a Single Line */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => handleTabClick('orders')}
          className={`px-2 py-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer text-center truncate ${
            activeTab === 'orders' ? 'bg-amber-500 text-slate-950 shadow-xs' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Book Order ({bookedOrders.length})
        </button>
        <button
          type="button"
          onClick={() => handleTabClick('quotations')}
          className={`px-2 py-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer text-center truncate ${
            activeTab === 'quotations' ? 'bg-amber-500 text-slate-950 shadow-xs' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Quotation ({quotations.length})
        </button>
        <button
          type="button"
          onClick={() => handleTabClick('amendments')}
          className={`px-2 py-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer text-center truncate ${
            activeTab === 'amendments' ? 'bg-amber-500 text-slate-950 shadow-xs' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Returns ({amendments.length})
        </button>
      </div>

      {/* Tab 1: New Sales Order Creation */}
      {activeTab === 'new' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Product Picker */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white border border-slate-200 p-4 rounded-2xl space-y-2.5 shadow-xs">
              <label className="block text-xs font-bold text-slate-700 uppercase">
                1. Select Retail Customer Shop
              </label>
              <select
                value={selectedShopId}
                onChange={(e) => setSelectedShopId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-medium focus:outline-none focus:border-amber-500"
              >
                {shops.map((s) => (
                  <option key={s._id} value={s._id}>{s.name} - {s.address || 'Chennai'}</option>
                ))}
              </select>
            </div>

            <div className="bg-white border border-slate-200 p-4 rounded-2xl space-y-3 shadow-xs">
              <h3 className="text-xs font-bold text-slate-700 uppercase">
                2. Tap Products to Add to Order
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-96 overflow-y-auto pr-1">
                {products.map((p) => (
                  <div
                    key={p._id}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between hover:border-amber-400 transition-all"
                  >
                    <div className="min-w-0 pr-2">
                      <h4 className="text-xs font-bold text-slate-900 line-clamp-1">{p.name}</h4>
                      <p className="text-[11px] text-amber-700 font-bold mt-0.5">₹{p.mrp}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddItem(p._id)}
                      className="p-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg cursor-pointer active:scale-95 transition-all shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Col: Order Cart & Summary */}
          <div className="bg-white border border-slate-200 p-5 rounded-3xl flex flex-col justify-between h-fit space-y-4 shadow-xs">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
                <h3 className="text-sm font-black text-slate-900">Order Summary</h3>
                <span className="text-xs text-amber-700 font-bold">{orderItems.length} Items</span>
              </div>

              {orderItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No items added yet. Click (+) on any product to add.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {orderItems.map((item) => (
                    <div key={item.productId} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100">
                      <div className="max-w-[140px] truncate">
                        <span className="font-semibold text-slate-900">{item.productName}</span>
                        <div className="text-[10px] text-slate-500">₹{item.unitPrice} × {item.quantity}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">₹{item.unitPrice * item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.productId)}
                          className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3 pt-3 border-t border-slate-100">
              <div className="flex justify-between text-xs text-slate-500">
                <span>Subtotal:</span>
                <span className="text-slate-900 font-bold">₹{orderSubtotal.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <span>Estimated GST (5%):</span>
                <span className="text-slate-900 font-bold">₹{(orderSubtotal * 0.05).toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-sm font-black text-amber-700 pt-1 border-t border-slate-100">
                <span>Order Grand Total:</span>
                <span>₹{(orderSubtotal * 1.05).toLocaleString('en-IN')}</span>
              </div>

              <textarea
                rows="2"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Delivery instructions / notes..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              ></textarea>

              <button
                type="button"
                onClick={handleSubmitOrder}
                disabled={orderSubmitting || orderItems.length === 0}
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-3 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-amber-500/20 active:scale-95 transition-all disabled:opacity-50"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>{orderSubmitting ? 'Booking Order...' : 'Submit Sales Order'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Booked Orders (Salesperson Traceability) */}
      {activeTab === 'orders' && (() => {
        const oq = orderSearch.trim().toLowerCase();
        const filteredOrders = oq
          ? bookedOrders.filter(o =>
              (o.orderNumber || o.orderNo || '').toLowerCase().includes(oq) ||
              (o.storeId?.name || o.storeName || o.customerName || '').toLowerCase().includes(oq) ||
              (o.status || '').toLowerCase().includes(oq)
            )
          : bookedOrders;
        return (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Live status and fulfillment tracking for your booked orders.
            </p>
            <button
              type="button"
              onClick={fetchData}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs text-amber-800 font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search orders by order #, store name, status..."
              className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500"
            />
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center shadow-xs">
              <ShoppingBag className="w-10 h-10 text-slate-400 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-900 mb-1">
                {bookedOrders.length === 0 ? 'No Orders Booked Yet' : 'No matching orders found'}
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
                Use the "Create Order" tab to take spot bookings from retail stores.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('new')}
                className="bg-amber-500 text-slate-950 text-xs font-black px-4 py-2 rounded-xl cursor-pointer"
              >
                Create First Order
              </button>
            </div>
          ) : (
            <>
              {/* Mobile Table View */}
              <div className="md:hidden bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-black text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5">Order / Store</th>
                      <th className="px-2 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.map((ord) => (
                      <tr key={`mo-${ord._id}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5">
                          <div className="font-black text-slate-900 truncate max-w-[140px]">
                            {ord.storeId?.name || ord.storeName || 'Retail Outlet'}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">{ord.orderNumber || ord.orderNo}</div>
                        </td>
                        <td className="px-2 py-2.5 text-right font-black text-amber-700 whitespace-nowrap">
                          ₹{(ord.totalAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-black uppercase">
                            {ord.status || 'PENDING'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Desktop Card ("Dabba") View */}
              <div className="hidden md:grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredOrders.map((ord) => {
                const statusColors = {
                  PENDING: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
                  APPROVED: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
                  DISPATCHED: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30',
                  DELIVERED: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
                  CANCELLED: 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                };
                const color = statusColors[ord.status] || 'bg-slate-500/10 text-slate-300 border-slate-500/30';

                return (
                  <div key={ord._id} className="bg-slate-800/90 border border-white/10 rounded-2xl p-4 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-black text-amber-400">
                          {ord.orderNumber}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {new Date(ord.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                        </span>
                      </div>
                      <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${color}`}>
                        {ord.status}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-sm font-black text-white">{ord.storeName || ord.store?.name || 'Retail Outlet'}</h4>
                      <p className="text-[11px] text-slate-400">
                        {ord.store?.address || ord.store?.phone ? `${ord.store?.address || ''} • ${ord.store?.phone || ''}` : 'Secondary Outlet Booking'}
                      </p>
                      {ord.dealer && (
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Assigned Distributor: <span className="text-slate-300 font-semibold">{ord.dealer.companyName || ord.dealer.name}</span>
                        </p>
                      )}
                    </div>

                    <div className="bg-slate-900/80 rounded-xl p-2.5 border border-white/5 space-y-1.5">
                      <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Booked Line Items</div>
                      {ord.items?.map((it, idx) => (
                        <div key={idx} className="flex justify-between items-center text-xs">
                          <span className="text-slate-300 font-medium truncate max-w-[200px]">{it.productName || it.name}</span>
                          <span className="text-slate-400 font-mono text-[11px]">
                            {it.quantity} x ₹{it.unitPrice} = <strong className="text-white">₹{(it.quantity * it.unitPrice).toLocaleString('en-IN')}</strong>
                          </span>
                        </div>
                      ))}
                    </div>

                    {(ord.adminNotes || ord.dispatchDetails) && (
                      <div className="bg-slate-900/90 rounded-xl p-2.5 border border-white/10 space-y-1 text-xs">
                        {ord.adminNotes && (
                          <p className="text-slate-300">
                            <span className="font-bold text-amber-400">Admin Remarks: </span>
                            <span className="italic">"{ord.adminNotes}"</span>
                          </p>
                        )}
                        {ord.dispatchDetails && (
                          <p className="text-slate-300">
                            <span className="font-bold text-blue-400">Dispatch Details: </span>
                            <span className="font-mono text-[11px]">{ord.dispatchDetails}</span>
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400">Payment: </span>
                        <span className="text-[11px] font-bold text-slate-200">{ord.paymentMethod || 'CASH'}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 mr-1.5">Total Value:</span>
                        <span className="text-sm font-black text-amber-400">
                          ₹{(ord.totalAmount || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
              </div>
            </>
          )}
        </div>
        );
      })()}

      {/* Tab 2: Quotations (Module 20) */}
      {activeTab === 'quotations' && (() => {
        const isPendingQuote = (q) => ['PENDING', 'PENDING_APPROVAL'].includes(q.status || 'PENDING');
        const qq = quoteSearch.trim().toLowerCase();
        const statusFilteredQuotes = quoteStatusFilter === 'ALL'
          ? quotations
          : quoteStatusFilter === 'PENDING'
            ? quotations.filter(isPendingQuote)
            : quotations.filter(q => q.status === quoteStatusFilter);
        const filteredQuotes = qq
          ? statusFilteredQuotes.filter(q =>
              (q.quotationNo || '').toLowerCase().includes(qq) ||
              (q.customerName || '').toLowerCase().includes(qq) ||
              (q.customerPhone || '').toLowerCase().includes(qq) ||
              (q.status || '').toLowerCase().includes(qq)
            )
          : statusFilteredQuotes;
        return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { key: 'ALL', label: `All (${quotations.length})` },
              { key: 'PENDING', label: `Pending Quotation (${quotations.filter(isPendingQuote).length})` },
              { key: 'APPROVED', label: `Approved Quotations (${quotations.filter(q => q.status === 'APPROVED').length})` },
            ].map(f => (
              <button
                key={f.key}
                type="button"
                onClick={() => {
                  setQuoteStatusFilter(f.key);
                  navigate(f.key === 'ALL' ? '/sales/quotations' : `/sales/quotations?status=${f.key}`);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  quoteStatusFilter === f.key
                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={quoteSearch}
              onChange={(e) => setQuoteSearch(e.target.value)}
              placeholder="Search quotations by quote #, store / customer, phone..."
              className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500"
            />
          </div>

          {filteredQuotes.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500 shadow-xs">
              <FileText className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <p className="font-bold text-slate-900 text-sm">
                {quoteStatusFilter === 'PENDING' ? 'No pending quotations' : quoteStatusFilter === 'APPROVED' ? 'No approved quotations yet' : 'No quotations created yet'}
              </p>
              <p className="text-xs text-slate-500 mt-1">Draft a commercial quote from a store visit or order.</p>
            </div>
          ) : (
            <>
              {/* Mobile Table View */}
              <div className="md:hidden bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase font-black text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5">Quote / Store</th>
                      <th className="px-2 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredQuotes.map((q) => (
                      <tr key={`m-${q._id}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5">
                          <div className="font-black text-slate-900 truncate max-w-[130px]">{q.customerName}</div>
                          <div className="text-[10px] font-mono text-slate-500">{q.quotationNo}</div>
                        </td>
                        <td className="px-2 py-2.5 text-right font-black text-amber-700 whitespace-nowrap">
                          ₹{(q.grandTotal || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleShareWhatsApp(q)}
                              className="p-2 rounded-lg bg-emerald-600 text-white cursor-pointer"
                              aria-label="WhatsApp"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadQuotation(q)}
                              className="p-2 rounded-lg bg-rose-600 text-white cursor-pointer"
                              aria-label="Download"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewQuote(q)}
                              className="p-2 rounded-lg bg-slate-100 text-slate-800 cursor-pointer"
                              aria-label="View"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Desktop Card ("Dabba") View */}
              <div className="hidden md:grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredQuotes.map((q) => (
                <div key={q._id} className="bg-white border border-slate-200 p-5 rounded-2xl space-y-3 hover:border-amber-400 transition flex flex-col justify-between shadow-xs">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {q.quotationNo}
                      </span>
                      <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase ${
                        q.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                        q.status === 'REJECTED' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {q.status}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-black text-slate-900">{q.customerName}</h3>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mt-1">
                        <span className="font-mono truncate">
                          {q.customerPhone ? `Ph: ${q.customerPhone}` : ''}
                        </span>
                        <span className="shrink-0 text-[10px]">
                          {q.items?.length || 0} {q.items?.length === 1 ? 'Item' : 'Items'} &bull; {new Date(q.createdAt || Date.now()).toLocaleDateString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-500">Total Value:</span>
                      <span className="font-black text-amber-700 text-sm">₹{(q.grandTotal || 0).toLocaleString('en-IN')}</span>
                    </div>

                    {/* Quick Action Buttons */}
                    <div className="grid grid-cols-3 gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => handleShareWhatsApp(q)}
                        className="py-1.5 px-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center justify-center gap-1 shadow-sm active:scale-95 transition cursor-pointer text-[11px]"
                        title="Share on WhatsApp"
                      >
                        <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24">
                          <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.86s.275.072.376-.043c.101-.116.433-.506.549-.68.116-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.043.073.043.419-.101.825zM12 2C6.477 2 2 6.477 2 12c0 1.891.524 3.66 1.436 5.176L2 22l4.981-1.306A9.957 9.957 0 0012 22c5.523 0 10-4.477 10-10S17.523 2 12 2z"/>
                        </svg>
                        <span>WhatsApp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadQuotation(q)}
                        className="py-1.5 px-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold flex items-center justify-center gap-1 shadow-sm active:scale-95 transition cursor-pointer text-[11px]"
                        title="Download Quotation Document & Print"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewQuote(q)}
                        className="py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold flex items-center justify-center gap-1 active:scale-95 transition cursor-pointer text-[11px]"
                        title="Preview Details"
                      >
                        <Eye className="w-3.5 h-3.5 text-amber-600" />
                        <span>View</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              </div>
            </>
          )}
        </div>
        );
      })()}

      {/* Tab 3: Amendments & Returns */}
      {activeTab === 'amendments' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-black text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Reference No</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {amendments.length === 0 ? (
                <tr>
                  <td colSpan="5" className="px-4 py-8 text-center text-slate-500">
                    No amendment or return requests logged.
                  </td>
                </tr>
              ) : (
                amendments.map((a) => (
                  <tr key={a._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{a.referenceNo}</td>
                    <td className="px-4 py-3">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {a.requestType}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs truncate text-slate-500">{a.reason}</td>
                    <td className="px-4 py-3">
                      <span className="text-[10px] font-bold text-amber-700 uppercase">{a.status}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-500 font-mono">
                      {new Date(a.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Amendment Modal */}
      {amendModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 w-full max-w-md rounded-3xl p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setAmendModalOpen(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <h3 className="text-base font-black text-slate-900 mb-1">Request Order Amendment / Return</h3>
            <p className="text-xs text-slate-500 mb-4">Submit cancellation, item quantity amendment or replacement request</p>

            <form onSubmit={handleSubmitAmendment} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Request Type *</label>
                <select
                  value={amendType}
                  onChange={(e) => setAmendType(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                >
                  <option value="AMENDMENT">Order Quantity Amendment</option>
                  <option value="CANCELLATION">Order Cancellation</option>
                  <option value="RETURN_REPLACEMENT">Product Return & Replacement</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Order / Invoice Reference No *</label>
                <input
                  type="text"
                  required
                  value={amendRefNo}
                  onChange={(e) => setAmendRefNo(e.target.value)}
                  placeholder="e.g. SO-123456 or MF-INV-0038"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-300 uppercase mb-1">Reason & Customer Request Details *</label>
                <textarea
                  rows="3"
                  required
                  value={amendReason}
                  onChange={(e) => setAmendReason(e.target.value)}
                  placeholder="Retailer requested 2 fewer cartons due to shelf constraint..."
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                ></textarea>
              </div>

              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-3 rounded-xl text-xs active:scale-95 transition-all cursor-pointer shadow-lg shadow-amber-500/20"
              >
                Submit Amendment Request
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ─── QUOTATION PREVIEW MODAL ─────────────────────────────────────── */}
      {previewQuote && (
        <div
          onClick={() => setPreviewQuote(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-white/10 rounded-3xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 font-bold">
                  {previewQuote.quotationNo}
                </span>
                <h3 className="text-base font-black text-white mt-1">{previewQuote.customerName}</h3>
                {previewQuote.customerPhone && (
                  <p className="text-xs text-slate-400">Phone: {previewQuote.customerPhone}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewQuote(null)}
                className="p-1 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Items List */}
            <div className="space-y-2">
              <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-400">Itemized Products</h4>
              <div className="divide-y divide-white/5 border border-white/5 rounded-2xl overflow-hidden bg-slate-950/40">
                {(previewQuote.items || []).map((it, idx) => (
                  <div key={idx} className="p-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-white">{it.productName || 'Product'}</p>
                      <p className="text-[10px] text-slate-400 font-mono">Qty: {it.quantity} &bull; Rate: ₹{(it.unitPrice || 0).toFixed(2)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-black text-amber-400">₹{(it.totalPrice || (it.quantity * it.unitPrice) || 0).toLocaleString('en-IN')}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Financials */}
            <div className="p-3.5 bg-white/5 rounded-2xl space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Subtotal:</span>
                <span className="font-mono text-white">₹{(previewQuote.subtotal || 0).toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>GST (Tax):</span>
                <span className="font-mono text-white">₹{(previewQuote.taxTotal || 0).toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-white font-bold pt-1.5 border-t border-white/10 text-sm">
                <span>Grand Total:</span>
                <span className="text-amber-400 font-black">₹{(previewQuote.grandTotal || 0).toLocaleString('en-IN')}</span>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  const q = previewQuote;
                  setPreviewQuote(null);
                  handleShareWhatsApp(q);
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-md shadow-emerald-600/20 active:scale-95"
              >
                <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                  <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.86s.275.072.376-.043c.101-.116.433-.506.549-.68.116-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.043.073.043.419-.101.825zM12 2C6.477 2 2 6.477 2 12c0 1.891.524 3.66 1.436 5.176L2 22l4.981-1.306A9.957 9.957 0 0012 22c5.523 0 10-4.477 10-10S17.523 2 12 2z"/>
                </svg>
                <span>Share WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadQuotation(previewQuote)}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-md shadow-rose-600/20 active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download / Print</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── WHATSAPP SHARE MODAL ─────────────────────────────────────────── */}
      <WhatsAppShareModal
        isOpen={showWhatsAppModal}
        onClose={() => setShowWhatsAppModal(false)}
        defaultPhone={whatsAppPhone}
        defaultMessage={whatsAppMessage}
        quotationData={activeQuotationData}
      />
    </div>
  );
}
