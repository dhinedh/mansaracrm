// src/pages/delivery/DeliveryDispatchDetailPage.jsx
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  ArrowLeft,
  MapPin,
  Phone,
  Navigation,
  FileText,
  Download,
  CalendarDays,
  Package,
  CheckCircle2,
  Truck,
  Camera,
  RotateCcw,
  AlertTriangle,
  ExternalLink
} from 'lucide-react';
import { BACKEND_URL, useAuthStore } from '../../store/authStore';

export default function DeliveryDispatchDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isSales = user?.role === 'SALESPERSON';
  const basePath = isSales ? '/sales' : '/delivery';
  const myUserId = String(user?.id || user?._id || '');

  const [bundle, setBundle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });
  const [fifoSummary, setFifoSummary] = useState(null);
  const [policy, setPolicy] = useState('FIFO');
  const [selectionMode, setSelectionMode] = useState('AUTO'); // 'AUTO' | 'MANUAL'
  const [customLotQtys, setCustomLotQtys] = useState({});

  // Change Date Modal
  const [showDateModal, setShowDateModal] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [dateReason, setDateReason] = useState('');

  // Delivery Confirmation Modal
  const [showDeliverModal, setShowDeliverModal] = useState(false);
  const [deliverPhoto, setDeliverPhoto] = useState(null);
  const [deliverRemarks, setDeliverRemarks] = useState('');
  const [deliverDate, setDeliverDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [gpsCoords, setGpsCoords] = useState({ latitude: '', longitude: '', status: 'pending' });
  const [deliveredQtys, setDeliveredQtys] = useState({});

  // Manual Return Modal
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [retForm, setRetForm] = useState({
    productId: '',
    batchId: '',
    stockId: '',
    quantity: 1,
    condition: 'SALEABLE',
    reason: '',
    remarks: '',
    photo: null
  });

  useEffect(() => {
    fetchDetails();
  }, [id]);

  const fetchDetails = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`/dispatches/${id}`);
      const data = res.data?.data;
      setBundle(data);
      const initQty = {};
      (data?.dispatch?.items || []).forEach(it => {
        initQty[String(it.productId)] = Number(it.allocatedQty || it.requiredQty || 0);
      });
      setDeliveredQtys(initQty);
      if (data?.dispatch?.items?.[0]) {
        const remLot = (data.custody || []).find(c => Number(c.remainingQty || 0) > 0) || data.allocations?.[0];
        setRetForm(prev => ({
          ...prev,
          productId: String(data.dispatch.items[0].productId),
          batchId: remLot?.batchId || '',
          stockId: remLot?.stockId || ''
        }));
      }
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to load dispatch details', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleOpenInvoicePdf = async (download = false) => {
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

  const handleRequestDateChange = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await axios.post(`/dispatches/${id}/change-date`, { newDate, reason: dateReason });
      setMessage({ text: 'Delivery date updated & Admin notified.', type: 'success' });
      setShowDateModal(false);
      setDateReason('');
      await fetchDetails();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Date change failed', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleClaimDispatch = async () => {
    setBusy(true);
    setMessage({ text: '', type: '' });
    try {
      const res = await axios.post(`/dispatches/${id}/claim`);
      setMessage({ text: res.data?.message || 'Delivery responsibility claimed! Select stock below.', type: 'success' });
      await fetchDetails();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Could not claim dispatch', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleTakeFifo = async () => {
    setBusy(true);
    setMessage({ text: '', type: '' });
    try {
      const customAllocations = [];
      if (selectionMode === 'MANUAL') {
        const lotsByProd = bundle?.eligibleLotsByProduct || {};
        for (const [productId, lots] of Object.entries(lotsByProd)) {
          for (const lot of lots || []) {
            const qty = Number(customLotQtys[String(lot.companyInventoryId)] || 0);
            if (qty > 0) {
              customAllocations.push({
                productId,
                companyInventoryId: lot.companyInventoryId,
                quantity: qty
              });
            }
          }
        }
        if (customAllocations.length === 0) {
          setMessage({ text: 'Enter quantity for at least one warehouse batch lot, or switch to Auto FIFO/FEFO.', type: 'error' });
          setBusy(false);
          return;
        }
      }

      const res = await axios.post(`/dispatches/${id}/take-fifo`, {
        policy,
        ...(selectionMode === 'MANUAL' ? { customAllocations } : {})
      });
      const data = res.data?.data;
      setFifoSummary(data?.summary || []);
      if (data?.hasShortage) {
        setMessage({ text: 'Stock shortage detected on one or more items. Admin notified.', type: 'error' });
      } else {
        setMessage({ text: `${selectionMode === 'MANUAL' ? 'Selected' : policy} batches allocated! Confirm each product below.`, type: 'success' });
      }
      await fetchDetails();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Stock allocation failed', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmProduct = async (productId) => {
    setBusy(true);
    try {
      await axios.post(`/dispatches/${id}/confirm-item`, { productId });
      setMessage({ text: 'Product confirmed!', type: 'success' });
      await fetchDetails();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Confirmation failed', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleTakeToDelivery = async () => {
    setBusy(true);
    try {
      await axios.post(`/dispatches/${id}/take-to-delivery`);
      setMessage({ text: 'Stock transferred to your delivery custody! Status: Out for Delivery.', type: 'success' });
      await fetchDetails();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Take to Delivery failed', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const openDeliverDialog = () => {
    setShowDeliverModal(true);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setGpsCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, status: 'captured' }),
        () => setGpsCoords(prev => ({ ...prev, status: 'denied' })),
        { timeout: 6000 }
      );
    }
  };

  const handleMarkDelivered = async (e) => {
    e.preventDefault();
    if (!deliverPhoto) {
      setMessage({ text: 'Please capture or upload a delivery proof photograph.', type: 'error' });
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('photo', deliverPhoto);
      fd.append('remarks', deliverRemarks);
      fd.append('deliveredAt', deliverDate);
      if (gpsCoords.latitude) fd.append('latitude', String(gpsCoords.latitude));
      if (gpsCoords.longitude) fd.append('longitude', String(gpsCoords.longitude));
      const dItems = Object.entries(deliveredQtys).map(([productId, deliveredQty]) => ({ productId, deliveredQty: Number(deliveredQty || 0) }));
      fd.append('deliveredItems', JSON.stringify(dItems));

      await axios.post(`/dispatches/${id}/deliver`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setMessage({ text: 'Delivery confirmed & Admin notified!', type: 'success' });
      setShowDeliverModal(false);
      await fetchDetails();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Delivery confirmation failed', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('productId', retForm.productId);
      fd.append('batchId', retForm.batchId);
      fd.append('stockId', retForm.stockId);
      fd.append('quantity', String(retForm.quantity));
      fd.append('condition', retForm.condition);
      fd.append('reason', retForm.reason);
      fd.append('remarks', retForm.remarks);
      if (retForm.photo) fd.append('photo', retForm.photo);

      await axios.post(`/dispatches/${id}/returns`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setMessage({ text: 'Manual stock return submitted for Admin inspection.', type: 'success' });
      setShowReturnModal(false);
      await fetchDetails();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Return submission failed', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="py-16 text-center text-xs font-bold text-slate-400">Loading Dispatch Workflow...</div>;
  }

  const dispatch = bundle?.dispatch;
  if (!dispatch) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-bold text-rose-600">{message.text || 'Dispatch unavailable'}</p>
        <button onClick={() => navigate(`${basePath}/dispatches`)} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer">
          Back to Dispatches
        </button>
      </div>
    );
  }

  const items = dispatch.items || [];
  const assignedEmpId = String(dispatch.assignedEmployeeId?._id || dispatch.assignedEmployeeId || '');
  const isAssignedToMe = user?.role === 'ADMIN' || (assignedEmpId && assignedEmpId === myUserId);
  const isUnclaimed = dispatch.status === 'PENDING_ASSIGNMENT' && !assignedEmpId;
  const allConfirmed = items.length > 0 && items.every(i => i.confirmedByEmployee);
  const canTake = isAssignedToMe && ['ASSIGNED', 'STOCK_ALLOCATED', 'STOCK_CONFIRMED'].includes(dispatch.status);
  const canTakeToDelivery = isAssignedToMe && allConfirmed && ['STOCK_ALLOCATED', 'STOCK_CONFIRMED'].includes(dispatch.status);
  const isOutForDelivery = isAssignedToMe && dispatch.status === 'OUT_FOR_DELIVERY';
  const canReturn = isAssignedToMe && ['OUT_FOR_DELIVERY', 'DELIVERED', 'RETURN_SUBMITTED'].includes(dispatch.status);
  const mapsUrl = dispatch.gpsLat != null && dispatch.gpsLng != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${dispatch.gpsLat},${dispatch.gpsLng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dispatch.deliveryAddress || dispatch.shopName || dispatch.customerName)}`;

  return (
    <div className="space-y-4 pb-8 text-xs">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate(`${basePath}/dispatches`)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-bold text-slate-700 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </button>
        <div className="flex items-center gap-1.5">
          {dispatch.assignedEmployeeId?.name && (
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
              Rep: {dispatch.assignedEmployeeId.name}
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-rose-50 text-rose-700 border border-rose-200">
            {dispatch.status}
          </span>
        </div>
      </div>

      {isUnclaimed && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="font-black text-amber-900 text-sm">Open Dispatch — Take Responsibility to Fulfill</p>
            <p className="text-[11px] text-amber-800">
              No sales executive has claimed this invoice delivery yet. Claim it now to allocate stock &amp; proceed to delivery.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleClaimDispatch}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase tracking-wider cursor-pointer shrink-0 disabled:opacity-50"
          >
            {busy ? 'Claiming...' : 'Take Delivery Responsibility'}
          </button>
        </div>
      )}

      {message.text && (
        <div className={`p-3 rounded-xl font-semibold border ${
          message.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          {message.text}
        </div>
      )}

      {/* A. Dispatch Info */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase text-slate-400">Dispatch ID</span>
            <h1 className="text-base font-black text-slate-900 font-mono">{dispatch.dispatchNo}</h1>
          </div>
          <div className="text-right">
            <span className="text-[10px] font-black uppercase text-slate-400">Invoice ID</span>
            <p className="font-mono font-bold text-rose-600">{dispatch.invoiceNo}</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
          <div><span className="text-slate-400 block">Order Date</span><strong>{new Date(dispatch.orderDate).toLocaleDateString('en-IN')}</strong></div>
          <div><span className="text-slate-400 block">Assigned</span><strong>{dispatch.assignedAt ? new Date(dispatch.assignedAt).toLocaleDateString('en-IN') : '-'}</strong></div>
          <div><span className="text-slate-400 block">Delivery Date</span><strong className="text-rose-700">{dispatch.scheduledDeliveryDate ? new Date(dispatch.scheduledDeliveryDate).toLocaleDateString('en-IN') : '-'}</strong></div>
        </div>
      </div>

      {/* B. Customer Info & GPS Navigation */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-xs">
        <span className="text-[10px] font-black uppercase text-slate-400 block">Customer &amp; Delivery Location</span>
        <p className="text-sm font-black text-slate-900">{dispatch.shopName || dispatch.customerName}</p>
        {dispatch.customerPhone && (
          <a href={`tel:${dispatch.customerPhone}`} className="inline-flex items-center gap-1.5 text-rose-600 font-bold">
            <Phone className="w-3.5 h-3.5" /> {dispatch.customerPhone}
          </a>
        )}
        <p className="text-slate-600 flex items-start gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
          <span>{dispatch.deliveryAddress || 'Address on invoice'}</span>
        </p>
        <div className="flex items-center justify-between pt-1">
          <span className="text-[10px] font-mono text-slate-500">
            GPS: {dispatch.gpsLat != null && dispatch.gpsLng != null ? `${dispatch.gpsLat}, ${dispatch.gpsLng}` : 'Address Search'}
          </span>
          <a
            href={mapsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 text-white font-bold text-[11px]"
          >
            <Navigation className="w-3.5 h-3.5" /> Navigate to Customer <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* D. Original Invoice PDF */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 shadow-xs">
        <div>
          <span className="text-[10px] font-black uppercase text-slate-400 block">Original Invoice Document</span>
          <p className="font-bold text-slate-800">{dispatch.invoiceNo} • ₹{Number(bundle?.invoice?.totalAmount || 0).toLocaleString('en-IN')}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => handleOpenInvoicePdf(false)} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">
            <FileText className="w-3.5 h-3.5" /> View Original
          </button>
          <button type="button" onClick={() => handleOpenInvoicePdf(true)} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 font-bold cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Download PDF
          </button>
        </div>
      </div>

      {/* E. Main Actions Row */}
      <div className="grid grid-cols-2 gap-2.5">
        {canTake && (
          <div className="col-span-2 bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectionMode('AUTO')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${selectionMode === 'AUTO' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  Auto FIFO / FEFO
                </button>
                <button
                  type="button"
                  onClick={() => setSelectionMode('MANUAL')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${selectionMode === 'MANUAL' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  Manual Batch Select
                </button>
              </div>
              {selectionMode === 'AUTO' && (
                <select value={policy} onChange={(e) => setPolicy(e.target.value)} className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-bold">
                  <option value="FIFO">FIFO (Oldest Receipt)</option>
                  <option value="FEFO">FEFO (Earliest Expiry)</option>
                </select>
              )}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleTakeFifo}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {selectionMode === 'MANUAL' ? '1. Allocate Selected Warehouse Batches' : '1. TAKE (Auto Allocate Stock)'}
            </button>
          </div>
        )}

        {isAssignedToMe && !['DELIVERED', 'RECONCILED', 'CANCELLED'].includes(dispatch.status) && (
          <button
            type="button"
            onClick={() => {
              setNewDate(dispatch.scheduledDeliveryDate ? new Date(dispatch.scheduledDeliveryDate).toISOString().split('T')[0] : '');
              setShowDateModal(true);
            }}
            className="py-2.5 px-3 rounded-xl bg-white border border-slate-200 text-slate-800 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CalendarDays className="w-3.5 h-3.5 text-rose-600" /> Change Date
          </button>
        )}

        {canTakeToDelivery && (
          <button
            type="button"
            disabled={busy}
            onClick={handleTakeToDelivery}
            className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Truck className="w-4 h-4" /> TAKE TO DELIVERY
          </button>
        )}

        {isOutForDelivery && (
          <button
            type="button"
            onClick={openDeliverDialog}
            className="col-span-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            <Camera className="w-4 h-4" /> MARK AS DELIVERED (Upload Proof)
          </button>
        )}

        {canReturn && (
          <button
            type="button"
            onClick={() => setShowReturnModal(true)}
            className="col-span-2 py-2.5 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-black inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" /> RETURN STOCK (Manual Entry)
          </button>
        )}
      </div>

      {/* C. Product & Batch Confirmation Breakdown */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
        <h3 className="font-black uppercase text-slate-800 flex items-center gap-1.5">
          <Package className="w-4 h-4 text-rose-600" /> Products, Batches &amp; Confirmation
        </h3>
        <div className="space-y-2.5">
          {items.map((item) => {
            const allocs = (bundle?.allocations || []).filter(a => String(a.productId?._id || a.productId) === String(item.productId));
            const eligibleLots = bundle?.eligibleLotsByProduct?.[String(item.productId)] || [];
            const totalWarehouseAvail = eligibleLots.reduce((s, l) => s + Number(l.availableQty || 0), 0);
            const summaryRow = (fifoSummary || []).find(s => String(s.productId) === String(item.productId));
            const fullOk = Number(item.allocatedQty || 0) >= Number(item.requiredQty || 0);
            const badgeColor = fullOk ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : (Number(item.allocatedQty || 0) > 0 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200');
            return (
              <div key={String(item.productId)} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-black text-slate-900 text-sm">{item.productName}</p>
                    <span className="font-mono text-[10px] text-slate-500">
                      SKU: {item.sku || '-'} • {item.unit} • Warehouse Avail: <strong className="text-slate-800">{totalWarehouseAvail}</strong>
                    </span>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border uppercase ${badgeColor}`}>
                    {fullOk ? 'GREEN • Full Stock' : Number(item.allocatedQty || 0) > 0 ? 'YELLOW • Partial' : 'RED • Pending/Short'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px] bg-white p-2 rounded-lg border border-slate-100">
                  <div>Required: <strong>{item.requiredQty}</strong></div>
                  <div>Allocated: <strong className="text-indigo-700">{item.allocatedQty || 0}</strong></div>
                  <div className="text-right">Status: <strong>{item.confirmedByEmployee ? 'Confirmed' : 'Pending'}</strong></div>
                </div>

                {eligibleLots.length > 0 && canTake && (
                  <div className="space-y-1 bg-white p-2 rounded-lg border border-slate-200">
                    <span className="text-[10px] font-black uppercase text-slate-500 block">
                      Available Warehouse Batches {selectionMode === 'MANUAL' ? '(Enter Pick Qty)' : '(FIFO Visibility)'}
                    </span>
                    {eligibleLots.map((lot) => (
                      <div key={String(lot.companyInventoryId)} className="text-[10px] flex items-center justify-between gap-2 py-1 border-b last:border-b-0 border-slate-100">
                        <div className="min-w-0">
                          <span className="font-bold text-slate-800">{lot.stockNo}</span> • Batch <strong>{lot.batchId}</strong>
                          <span className="text-slate-500 ml-1">(Avail: {lot.availableQty})</span>
                        </div>
                        {selectionMode === 'MANUAL' && (
                          <input
                            type="number"
                            min={0}
                            max={Math.min(lot.availableQty, item.requiredQty)}
                            value={customLotQtys[String(lot.companyInventoryId)] ?? ''}
                            placeholder="0"
                            onChange={(e) => setCustomLotQtys(prev => ({
                              ...prev,
                              [String(lot.companyInventoryId)]: e.target.value
                            }))}
                            className="w-16 px-2 py-0.5 border border-indigo-300 rounded text-right font-bold bg-indigo-50/40"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {allocs.length > 0 && (
                  <div className="space-y-1">
                    {allocs.map((a, idx) => (
                      <div key={idx} className="text-[10px] flex justify-between px-2 py-1 rounded bg-white border border-slate-100">
                        <span>Stock <strong>{a.stockId}</strong> • Batch <strong>{a.batchId}</strong></span>
                        <span className="font-black text-emerald-700">Collect: {a.allocatedQty}</span>
                      </div>
                    ))}
                  </div>
                )}

                {summaryRow?.indicator === 'RED' && (
                  <p className="text-[10px] font-bold text-rose-600 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> Shortage: Available {summaryRow.availableQty}, Needed {summaryRow.requiredQty}
                  </p>
                )}

                {dispatch.status === 'STOCK_ALLOCATED' && isAssignedToMe && !item.confirmedByEmployee && (
                  <button
                    type="button"
                    disabled={busy || !fullOk}
                    onClick={() => handleConfirmProduct(item.productId)}
                    className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer disabled:opacity-40"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" /> Confirm {item.productName}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Proof / Custody / Returns Preview */}
      {bundle?.proof && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-2">
          <h4 className="font-black text-emerald-900">Delivery Confirmed ({new Date(bundle.proof.deliveredAt).toLocaleString('en-IN')})</h4>
          <p className="text-emerald-800">{bundle.proof.remarks}</p>
          {bundle.proof.photoUrl && (
            <img src={bundle.proof.photoUrl.startsWith('http') ? bundle.proof.photoUrl : `${BACKEND_URL}${bundle.proof.photoUrl}`} alt="Delivery Proof" className="w-full max-h-48 object-cover rounded-xl border border-emerald-200" />
          )}
        </div>
      )}

      {/* Date Change Modal */}
      {showDateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleRequestDateChange} className="bg-white max-w-sm w-full rounded-2xl p-5 space-y-3">
            <h3 className="font-black text-slate-900 text-sm">Change Delivery Date</h3>
            <input type="date" required value={newDate} onChange={(e) => setNewDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            <textarea required rows={3} value={dateReason} onChange={(e) => setDateReason(e.target.value)} placeholder="Reason for rescheduling (sent to Admin)" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowDateModal(false)} className="px-3 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold cursor-pointer">Update Date</button>
            </div>
          </form>
        </div>
      )}

      {/* Mark Delivered Modal */}
      {showDeliverModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleMarkDelivered} className="bg-white max-w-md w-full rounded-2xl p-5 space-y-3 my-6">
            <h3 className="font-black text-slate-900 text-sm">Confirm Delivery &amp; Upload Proof</h3>
            <p className="text-[11px] text-slate-500">
              GPS Status: <strong className={gpsCoords.status === 'captured' ? 'text-emerald-600' : 'text-amber-600'}>{gpsCoords.status === 'captured' ? `${gpsCoords.latitude.toFixed(5)}, ${gpsCoords.longitude.toFixed(5)}` : 'Optional / Permission not granted'}</strong>
            </p>
            <div>
              <label className="block font-bold mb-1">Delivery Photograph *</label>
              <input type="file" accept="image/*" capture="environment" required onChange={(e) => setDeliverPhoto(e.target.files?.[0] || null)} className="w-full text-xs" />
            </div>
            <div>
              <label className="block font-bold mb-1">Delivered Quantities</label>
              <div className="space-y-1.5">
                {items.map(it => (
                  <div key={String(it.productId)} className="flex items-center justify-between gap-2 bg-slate-50 p-2 rounded-lg">
                    <span className="truncate font-semibold">{it.productName} (Taken: {it.allocatedQty})</span>
                    <input
                      type="number"
                      min={0}
                      max={it.allocatedQty}
                      value={deliveredQtys[String(it.productId)] ?? it.allocatedQty}
                      onChange={(e) => setDeliveredQtys(prev => ({ ...prev, [String(it.productId)]: e.target.value }))}
                      className="w-20 px-2 py-1 border border-slate-200 rounded-lg text-right font-bold"
                    />
                  </div>
                ))}
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Actual Date &amp; Time *</label>
              <input type="datetime-local" required value={deliverDate} onChange={(e) => setDeliverDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block font-bold mb-1">Delivery Remarks *</label>
              <textarea required rows={2} value={deliverRemarks} onChange={(e) => setDeliverRemarks(e.target.value)} placeholder="Received by shop manager..." className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowDeliverModal(false)} className="px-3 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-black cursor-pointer">Submit Proof &amp; Complete</button>
            </div>
          </form>
        </div>
      )}

      {/* Manual Return Modal */}
      {showReturnModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSubmitReturn} className="bg-white max-w-md w-full rounded-2xl p-5 space-y-3 my-6">
            <h3 className="font-black text-slate-900 text-sm">Manual Stock Return Entry</h3>
            <div>
              <label className="block font-bold mb-1">Product *</label>
              <select value={retForm.productId} onChange={(e) => setRetForm({ ...retForm, productId: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl">
                {items.map(it => <option key={String(it.productId)} value={String(it.productId)}>{it.productName} (Max: {it.allocatedQty})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold mb-1">Batch / Stock No.</label>
                <input type="text" value={retForm.batchId} onChange={(e) => setRetForm({ ...retForm, batchId: e.target.value })} placeholder="Batch ID" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold mb-1">Return Quantity *</label>
                <input type="number" min={1} required value={retForm.quantity} onChange={(e) => setRetForm({ ...retForm, quantity: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Stock Condition *</label>
              <select value={retForm.condition} onChange={(e) => setRetForm({ ...retForm, condition: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl">
                <option value="SALEABLE">Saleable (Good Condition)</option>
                <option value="DAMAGED">Damaged</option>
                <option value="EXPIRED">Expired</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Return Reason *</label>
              <input type="text" required value={retForm.reason} onChange={(e) => setRetForm({ ...retForm, reason: e.target.value })} placeholder="Customer refused / shop closed" className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block font-bold mb-1">Return Photo (Optional)</label>
              <input type="file" accept="image/*" onChange={(e) => setRetForm({ ...retForm, photo: e.target.files?.[0] || null })} className="w-full text-xs" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowReturnModal(false)} className="px-3 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold cursor-pointer">Submit Return</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
