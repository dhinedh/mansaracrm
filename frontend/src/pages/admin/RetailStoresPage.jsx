 // src/pages/admin/RetailStoresPage.jsx
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import axios from 'axios';
import {
  Store,
  MapPin,
  Phone,
  ShieldCheck,
  Calendar,
  IndianRupee,
  Clock,
  Search,
  Filter,
  X,
  User,
  ShoppingBag,
  Package,
  Layers,
  History,
  CheckCircle2,
  AlertTriangle,
  Edit3,
  Plus,
  Navigation,
  ExternalLink,
  RefreshCw,
  TrendingDown,
  BarChart3,
  Receipt,
  Lock,
  Unlock,
  Gift,
  Trash2
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { getGoogleGstSearchUrl, isValidGstin, lookupGstinDetails } from '../../utils/gstLookup';

function StatCard({ label, value, sub, icon: Icon, color = 'rose' }) {
  const colors = {
    rose:    { bg: 'bg-rose-50',    icon: 'text-rose-600',    val: 'text-rose-700' },
    emerald: { bg: 'bg-emerald-50', icon: 'text-emerald-600', val: 'text-emerald-700' },
    amber:   { bg: 'bg-amber-50',   icon: 'text-amber-600',   val: 'text-amber-700' },
    blue:    { bg: 'bg-blue-50',    icon: 'text-blue-600',    val: 'text-blue-700' },
  };
  const c = colors[color] || colors.rose;
  return (
    <div className="bg-white border border-slate-150 rounded-2xl p-5 flex items-center gap-4 shadow-sm">
      <div className={`w-11 h-11 rounded-xl ${c.bg} flex items-center justify-center shrink-0`}>
        <Icon className={`w-5 h-5 ${c.icon}`} />
      </div>
      <div>
        <p className="text-[11px] text-slate-500 font-bold uppercase tracking-wide">{label}</p>
        <p className={`text-2xl font-black ${c.val}`}>{value}</p>
        {sub && <p className="text-[10px] text-slate-400 font-medium mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function ClassificationBadge({ type }) {
  if (type === 'KIRANA') {
    return (
      <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase bg-amber-50 text-amber-800 border border-amber-100">
        Kirana
      </span>
    );
  }
  if (type === 'DEALER') {
    return (
      <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase bg-blue-50 text-blue-800 border border-blue-100">
        Dealer / B2B
      </span>
    );
  }
  if (type === 'D2C') {
    return (
      <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase bg-purple-50 text-purple-800 border border-purple-100">
        D2C / Person
      </span>
    );
  }
  return (
    <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase bg-emerald-50 text-emerald-800 border border-emerald-100">
      Retail
    </span>
  );
}

function LocationStatusBadge({ status, isVerified }) {
  if (isVerified || status === 'VERIFIED') {
    return (
      <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 w-fit">
        <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
        Verified GPS
      </span>
    );
  }
  if (status === 'COORDINATES_CAPTURED') {
    return (
      <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1 w-fit">
        <Navigation className="w-2.5 h-2.5 text-blue-600" />
        GPS Captured
      </span>
    );
  }
  return (
    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1 w-fit">
      <AlertTriangle className="w-2.5 h-2.5 text-amber-600" />
      Pending GPS
    </span>
  );
}

export default function RetailStoresPage() {
  const { user } = useAuthStore();
  const location = useLocation();
  const handledStateStoreRef = useRef(null);
  const isAdmin = ['ADMIN', 'B2B_MANAGER'].includes(user?.role);

  const [dealers, setDealers] = useState([]);
  const [allStores, setAllStores] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });

  // Filters
  const [filterDealer, setFilterDealer] = useState('');
  const [filterClassification, setFilterClassification] = useState('');
  const [filterZone, setFilterZone] = useState('');
  const [filterLocationStatus, setFilterLocationStatus] = useState('');
  const [quickViewFilter, setQuickViewFilter] = useState('ALL'); // 'ALL' | 'TODAY' | 'PENDING_GPS' | 'OUTLETS_ONLY' | 'INDIVIDUAL_BILLS'
  const [selectedStoreIds, setSelectedStoreIds] = useState([]);
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // 360 Store Modal States
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyStore, setHistoryStore] = useState(null);
  const [historyTab, setHistoryTab] = useState('orders'); // 'orders' | 'stock' | 'b2c_ops' | 'pnl' | 'location' | 'visits' | 'audit'
  const [historyLoading, setHistoryLoading] = useState(false);
  const [b2cDetail, setB2cDetail] = useState(null);
  const [b2cExpenses, setB2cExpenses] = useState([]);
  const [b2cOffers, setB2cOffers] = useState([]);
  const [b2cReport, setB2cReport] = useState(null);
  const [newExpForm, setNewExpForm] = useState({ title: '', amount: '', category: 'STORE', date: new Date().toISOString().split('T')[0], notes: '' });
  const [savingExp, setSavingExp] = useState(false);

  // Store Orders State
  const [storeOrdersData, setStoreOrdersData] = useState({ orders: [], totalOrders: 0, totalOrderValue: 0 });
  // Store Stock State
  const [storeStockData, setStoreStockData] = useState({ items: [], lowStockCount: 0, outOfStockCount: 0 });
  // Store Visits & Invoices
  const [historyVisits, setHistoryVisits] = useState([]);
  // Store Audit Trail State
  const [storeAuditLogs, setStoreAuditLogs] = useState([]);

  // Stock Adjustment Modal
  const [showStockModal, setShowStockModal] = useState(false);
  const [selectedProductStock, setSelectedProductStock] = useState(null);
  const [adjustStockQty, setAdjustStockQty] = useState('');
  const [adjustStockMin, setAdjustStockMin] = useState('10');
  const [adjustStockNotes, setAdjustStockNotes] = useState('');
  const [stockUpdating, setStockUpdating] = useState(false);

  // Edit Store Modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editFormData, setEditFormData] = useState({});
  const [editSaving, setEditSaving] = useState(false);

  // Duplicate Store Merge & Invoice Stock Sync State
  const [showDuplicatesModal, setShowDuplicatesModal] = useState(false);
  const [duplicateGroups, setDuplicateGroups] = useState([]);
  const [dupLoading, setDupLoading] = useState(false);
  const [dupMerging, setDupMerging] = useState(false);
  const [selectedTargets, setSelectedTargets] = useState({});
  const [syncingStock, setSyncingStock] = useState(false);

  // Add Store Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addFormData, setAddFormData] = useState({
    name: '', ownerName: '', phone: '', address: '', city: '', state: 'Tamil Nadu',
    pincode: '', zone: '', category: 'RETAIL', gstNumber: '', gstLegalName: '', gstAddress: '', gstCity: '', gstState: '', gstPincode: '', dealerId: '',
    latitude: '', longitude: '', marginPercent: '10'
  });
  const [addSaving, setAddSaving] = useState(false);

  // Location Matching State
  const [matchingGps, setMatchingGps] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');

  useEffect(() => {
    fetchDealers();
  }, []);

  useEffect(() => {
    fetchStores();
  }, [filterDealer]);

  useEffect(() => {
    const targetId = location.state?.storeId;
    if (!targetId || handledStateStoreRef.current === targetId || allStores.length === 0) return;
    const match = allStores.find(s => String(s.id) === String(targetId) || String(s._id) === String(targetId));
    if (match) {
      handledStateStoreRef.current = targetId;
      openHistoryModal(match);
    }
  }, [location.state?.storeId, allStores]);

  const fetchDealers = async () => {
    try {
      const res = await axios.get('/dealers');
      setDealers(res.data.data || []);
    } catch (err) {
      console.error('Failed to load dealers', err);
    }
  };

  /**
   * Fetch stores from backend.
   * FIX: Backend now accurately enriches each store with its actual assigned dealer.
   * No arbitrary fallback to 'Dealer Tamil Enterprises' or looping that causes mapping bugs.
   */
  const fetchStores = async () => {
    setLoading(true);
    try {
      const url = filterDealer ? `/stores?dealerId=${filterDealer}` : '/stores';
      const res = await axios.get(url);
      setAllStores(res.data.data || []);
    } catch (err) {
      console.error('Failed to load stores', err);
      setMessage({ text: 'Failed to load store data.', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  /**
   * Open 360 Store Modal: loads orders, stock, audit trail, and visits for this store
   */
  const openHistoryModal = async (store, initialTab = 'orders') => {
    setHistoryStore(store);
    setShowHistoryModal(true);
    setHistoryLoading(true);
    setHistoryTab(initialTab);

    setManualLat(store.latitude ? String(store.latitude) : '');
    setManualLng(store.longitude ? String(store.longitude) : '');

    try {
      const [ordersRes, stockRes, auditRes, visitsRes, b2cRes, expRes, offRes, repRes] = await Promise.all([
        axios.get(`/stores/${store.id}/orders`).catch(() => ({ data: { data: { orders: [] } } })),
        axios.get(`/stores/${store.id}/stock`).catch(() => ({ data: { data: { items: [] } } })),
        axios.get(`/audit/logs/Store/${store.id}`).catch(() => ({ data: { data: [] } })),
        axios.get('/field-sales/visits').catch(() => ({ data: { data: [] } })),
        axios.get(`/b2c-stores/${store.id}`).catch(() => ({ data: { data: null } })),
        axios.get(`/b2c-stores/${store.id}/expenses`).catch(() => ({ data: { data: [] } })),
        axios.get(`/b2c-stores/${store.id}/offers`).catch(() => ({ data: { data: [] } })),
        axios.get(`/b2c-stores/${store.id}/report`).catch(() => ({ data: { data: null } }))
      ]);

      setStoreOrdersData(ordersRes.data?.data || { orders: [] });
      setStoreStockData(stockRes.data?.data || { items: [] });
      setStoreAuditLogs(auditRes.data?.data || []);
      const storeIdStr = store.id?.toString();
      setHistoryVisits((visitsRes.data?.data || []).filter(v => String(v.storeId?._id || v.storeId) === storeIdStr));
      setB2cDetail(b2cRes.data?.data || null);
      setB2cExpenses(expRes.data?.data || []);
      setB2cOffers(offRes.data?.data || []);
      setB2cReport(repRes.data?.data || null);
    } catch (err) {
      console.error('Failed to load full store 360 data', err);
    } finally {
      setHistoryLoading(false);
    }
  };

  const closeHistoryModal = () => {
    setShowHistoryModal(false);
    setHistoryStore(null);
  };

  /**
   * Handle Location Matching (Requirement 7)
   */
  const handleMatchGpsCoordinates = async () => {
    if (!historyStore) return;
    setMatchingGps(true);
    try {
      let lat = parseFloat(manualLat);
      let lng = parseFloat(manualLng);

      // If user clicked auto-fetch current device coordinates
      if (isNaN(lat) || isNaN(lng)) {
        if (!navigator.geolocation) {
          alert('Geolocation is not supported by your browser');
          setMatchingGps(false);
          return;
        }
        await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            pos => {
              lat = pos.coords.latitude;
              lng = pos.coords.longitude;
              setManualLat(String(lat));
              setManualLng(String(lng));
              resolve();
            },
            err => reject(err),
            { enableHighAccuracy: true, timeout: 10000 }
          );
        });
      }

      const res = await axios.put(`/stores/${historyStore.id}/match-location`, {
        latitude: lat,
        longitude: lng
      });

      if (res.data?.success) {
        setMessage({ text: 'GPS coordinates matched successfully!', type: 'success' });
        setHistoryStore(res.data.data);
        fetchStores();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to match GPS coordinates');
    } finally {
      setMatchingGps(false);
    }
  };

  /**
   * Admin Location Verification (Requirement 7)
   */
  const handleVerifyLocation = async () => {
    if (!historyStore) return;
    try {
      const res = await axios.put(`/stores/${historyStore.id}/verify-location`);
      if (res.data?.success) {
        setMessage({ text: 'Shop location marked as VERIFIED!', type: 'success' });
        setHistoryStore(res.data.data);
        fetchStores();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to verify location');
    }
  };

  /**
   * Admin Stock Adjustment (Requirement 6)
   */
  const handleOpenStockModal = (productItem) => {
    setSelectedProductStock(productItem);
    setAdjustStockQty(String(productItem.currentStock || 0));
    setAdjustStockMin(String(productItem.minThreshold || 10));
    setAdjustStockNotes('');
    setShowStockModal(true);
  };

  const handleSaveStockAdjustment = async (e) => {
    e.preventDefault();
    if (!historyStore || !selectedProductStock) return;
    setStockUpdating(true);
    try {
      const res = await axios.put(`/stores/${historyStore.id}/stock`, {
        productId: selectedProductStock.productId,
        currentStock: parseInt(adjustStockQty, 10) || 0,
        minThreshold: parseInt(adjustStockMin, 10) || 10,
        notes: adjustStockNotes
      });

      if (res.data?.success) {
        setMessage({ text: 'Stock quantity updated successfully!', type: 'success' });
        setShowStockModal(false);
        // Refresh stock tab data
        const stockRes = await axios.get(`/stores/${historyStore.id}/stock`);
        setStoreStockData(stockRes.data?.data || { items: [] });
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update stock');
    } finally {
      setStockUpdating(false);
    }
  };

  /**
   * Admin Edit Store (Requirement 8)
   */
  const handleOpenEditModal = (store) => {
    setEditFormData({
      id: store.id,
      name: store.name || '',
      ownerName: store.ownerName || '',
      phone: store.phone || '',
      address: store.address || '',
      manualAddress: store.manualAddress || store.address || '',
      city: store.city || '',
      state: store.state || 'Tamil Nadu',
      pincode: store.pincode || '',
      zone: store.zone || '',
      category: store.category || store.classification || 'RETAIL',
      gstNumber: store.gstNumber || '',
      gstLegalName: store.gstLegalName || '',
      gstAddress: store.gstAddress || '',
      gstCity: store.gstCity || '',
      gstState: store.gstState || '',
      gstPincode: store.gstPincode || '',
      dealerId: store.dealerId || store.dealer?.id || '',
      marginPercent: store.marginPercent !== null && store.marginPercent !== undefined ? String(store.marginPercent) : '10',
      latitude: store.latitude ? String(store.latitude) : '',
      longitude: store.longitude ? String(store.longitude) : '',
      isLocationVerified: !!store.isLocationVerified
    });
    setShowEditModal(true);
  };

  const handleSaveEditStore = async (e) => {
    e.preventDefault();
    setEditSaving(true);
    try {
      const res = await axios.put(`/stores/${editFormData.id}`, {
        ...editFormData,
        classification: editFormData.category || 'RETAIL'
      });
      if (res.data?.success) {
        setMessage({ text: 'Store details updated successfully!', type: 'success' });
        setShowEditModal(false);
        fetchStores();
        if (historyStore && historyStore.id === editFormData.id) {
          setHistoryStore(res.data.data);
        }
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update store details');
    } finally {
      setEditSaving(false);
    }
  };

  const handleOpenDuplicatesModal = async () => {
    setShowDuplicatesModal(true);
    setDupLoading(true);
    try {
      const res = await axios.get('/stores/duplicates');
      const groups = res.data?.data || [];
      setDuplicateGroups(groups);
      const defaults = {};
      groups.forEach(g => { defaults[g.key] = g.suggestedTargetId; });
      setSelectedTargets(defaults);
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to scan duplicate stores', type: 'error' });
    } finally {
      setDupLoading(false);
    }
  };

  const handleMergeGroup = async (group) => {
    const targetId = selectedTargets[group.key] || group.suggestedTargetId;
    const sourceIds = group.stores.map(s => s.id).filter(id => id !== targetId);
    if (!targetId || sourceIds.length === 0) return;
    setDupMerging(true);
    try {
      const res = await axios.post('/stores/merge', { sourceIds, targetId });
      if (res.data?.success) {
        setMessage({ text: res.data.message || 'Stores merged successfully!', type: 'success' });
        setDuplicateGroups(prev => prev.filter(g => g.key !== group.key));
        fetchStores();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to merge stores');
    } finally {
      setDupMerging(false);
    }
  };

  const handleRemoveEmptyDuplicates = async () => {
    if (duplicateGroups.length === 0) return;
    setDupMerging(true);
    try {
      const res = await axios.post('/stores/remove-empty-duplicates');
      if (res.data?.success) {
        const remaining = res.data.data?.remainingGroups || [];
        setMessage({ text: res.data.message || 'Removed empty duplicate shops!', type: 'success' });
        setDuplicateGroups(remaining);
        const defaults = {};
        remaining.forEach(g => { defaults[g.key] = g.suggestedTargetId; });
        setSelectedTargets(defaults);
        if (remaining.length === 0) setShowDuplicatesModal(false);
        fetchStores();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to remove empty duplicates');
    } finally {
      setDupMerging(false);
    }
  };

  const handleMergeAllGroups = async () => {
    if (duplicateGroups.length === 0) return;
    setDupMerging(true);
    try {
      for (const group of duplicateGroups) {
        const targetId = selectedTargets[group.key] || group.suggestedTargetId;
        const sourceIds = group.stores.map(s => s.id).filter(id => id !== targetId);
        if (targetId && sourceIds.length > 0) {
          await axios.post('/stores/merge', { sourceIds, targetId });
        }
      }
      setMessage({ text: `Merged ${duplicateGroups.length} duplicate store group(s)!`, type: 'success' });
      setDuplicateGroups([]);
      setShowDuplicatesModal(false);
      fetchStores();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to merge all duplicates');
    } finally {
      setDupMerging(false);
    }
  };

  const handleSyncInvoiceStock = async () => {
    setSyncingStock(true);
    try {
      const res = await axios.post('/stores/sync-invoice-stock');
      if (res.data?.success) {
        setMessage({ text: res.data.message || 'Store stocks synced from invoices!', type: 'success' });
        fetchStores();
      }
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to sync store stocks from invoices', type: 'error' });
    } finally {
      setSyncingStock(false);
    }
  };

  /**
   * Add New Store
   */
  const handleSaveAddStore = async (e) => {
    e.preventDefault();
    setAddSaving(true);
    try {
      const res = await axios.post('/stores', addFormData);
      if (res.data?.success) {
        setMessage({ text: 'New retail shop registered successfully!', type: 'success' });
        setShowAddModal(false);
        fetchStores();
        setAddFormData({
          name: '', ownerName: '', phone: '', address: '', city: '', state: 'Tamil Nadu',
          pincode: '', zone: '', category: 'RETAIL', gstNumber: '', gstLegalName: '', gstAddress: '', gstCity: '', gstState: '', gstPincode: '', dealerId: '',
          latitude: '', longitude: '', marginPercent: '10'
        });
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add store');
    } finally {
      setAddSaving(false);
    }
  };

  // ─── Derived data ───────────────────────────────────────────────────────────

  const isRegisteredToday = (s) => {
    if (!s?.createdAt) return false;
    return new Date(s.createdAt).toDateString() === new Date().toDateString();
  };

  const toggleSelectStore = (id) => {
    setSelectedStoreIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleBulkReclassify = async ({ classification, isActive }) => {
    if (selectedStoreIds.length === 0) return;
    const label = classification ? `reclassify ${selectedStoreIds.length} record(s) as ${classification}` : `archive ${selectedStoreIds.length} non-store entry(ies) from Store Beats`;
    if (!window.confirm(`Confirm: ${label}?`)) return;
    setBulkActionLoading(true);
    try {
      const res = await axios.put('/stores/bulk-reclassify', {
        storeIds: selectedStoreIds,
        ...(classification ? { classification } : {}),
        ...(typeof isActive === 'boolean' ? { isActive } : {})
      });
      if (res.data?.success) {
        setMessage({ text: res.data.message || 'Stores updated!', type: 'success' });
        setSelectedStoreIds([]);
        fetchStores();
      }
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Bulk update failed', type: 'error' });
    } finally {
      setBulkActionLoading(false);
    }
  };

  const handleToggleB2CFreeze = async () => {
    if (!historyStore) return;
    const isFrozen = (b2cDetail?.stockStatus || historyStore.stockStatus) === 'FROZEN';
    try {
      const url = isFrozen ? `/b2c-stores/${historyStore.id}/stock/unfreeze` : `/b2c-stores/${historyStore.id}/stock/freeze`;
      const res = await axios.post(url);
      if (res.data?.success) {
        setMessage({ text: isFrozen ? 'Stock config unlocked to DRAFT' : 'Stock config FROZEN for store', type: 'success' });
        openHistoryModal(historyStore, 'b2c_ops');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update stock lock status');
    }
  };

  const handleAddB2CExpense = async (e) => {
    e.preventDefault();
    if (!historyStore || !newExpForm.title || !newExpForm.amount) return;
    setSavingExp(true);
    try {
      const res = await axios.post(`/b2c-stores/${historyStore.id}/expenses`, newExpForm);
      if (res.data?.success) {
        setNewExpForm({ title: '', amount: '', category: 'STORE', date: new Date().toISOString().split('T')[0], notes: '' });
        openHistoryModal(historyStore, 'b2c_ops');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to log store expense');
    } finally {
      setSavingExp(false);
    }
  };

  const zones = useMemo(() => {
    const z = new Set(allStores.map(s => s.zone).filter(Boolean));
    return [...z].sort();
  }, [allStores]);

  const filteredStores = useMemo(() => {
    let result = allStores;
    if (quickViewFilter === 'TODAY') {
      result = result.filter(isRegisteredToday);
    } else if (quickViewFilter === 'PENDING_GPS') {
      result = result.filter(s => s.locationStatus === 'PENDING_COORDINATES' || (!s.latitude && !s.longitude));
    } else if (quickViewFilter === 'OUTLETS_ONLY') {
      result = result.filter(s => s.classification !== 'D2C');
    } else if (quickViewFilter === 'INDIVIDUAL_BILLS') {
      result = result.filter(s => s.classification === 'D2C');
    }
    if (filterClassification) result = result.filter(s => s.classification === filterClassification);
    if (filterZone) result = result.filter(s => s.zone === filterZone);
    if (filterLocationStatus) {
      if (filterLocationStatus === 'VERIFIED') {
        result = result.filter(s => s.isLocationVerified || s.locationStatus === 'VERIFIED');
      } else if (filterLocationStatus === 'CAPTURED') {
        result = result.filter(s => s.locationStatus === 'COORDINATES_CAPTURED' && !s.isLocationVerified);
      } else if (filterLocationStatus === 'PENDING') {
        result = result.filter(s => s.locationStatus === 'PENDING_COORDINATES' || (!s.latitude && !s.longitude));
      }
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(s =>
        s.name?.toLowerCase().includes(q) ||
        s.city?.toLowerCase().includes(q) ||
        s.phone?.includes(q) ||
        s.gstNumber?.toLowerCase().includes(q) ||
        s.dealerName?.toLowerCase().includes(q) ||
        s.beatName?.toLowerCase().includes(q)
      );
    }
    return result;
  }, [allStores, quickViewFilter, filterClassification, filterZone, filterLocationStatus, searchQuery]);

  const stats = useMemo(() => ({
    total: allStores.length,
    registeredToday: allStores.filter(isRegisteredToday).length,
    outlets: allStores.filter(s => s.classification !== 'D2C').length,
    individualD2C: allStores.filter(s => s.classification === 'D2C').length,
    verifiedGps: allStores.filter(s => s.isLocationVerified || s.locationStatus === 'VERIFIED').length,
    pendingGps: allStores.filter(s => s.locationStatus === 'PENDING_COORDINATES' || (!s.latitude && !s.longitude)).length
  }), [allStores]);

  const selectedDealerName = useMemo(() => {
    if (!filterDealer) return 'All Distributors';
    const d = dealers.find(item => item.id === filterDealer || item._id === filterDealer);
    return d ? (d.companyName || d.name || 'Selected Distributor') : 'Selected Distributor';
  }, [filterDealer, dealers]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-black uppercase tracking-widest text-rose-500 block">
            Unified Retail &amp; B2C Outlets Network
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-800 tracking-tight">
            Retail &amp; B2C Stores Directory
          </h1>
          <p className="text-slate-500 text-xs mt-1">
            Unified module combining Retail Outlets, B2C Stock Config, Expenses/P&amp;L, Verified GPS Locations, and Today&apos;s Field Registrations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenDuplicatesModal}
            className="inline-flex items-center gap-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-bold px-3.5 py-2.5 rounded-xl text-xs transition-all cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Merge Duplicates
          </button>
          <button
            type="button"
            disabled={syncingStock}
            onClick={handleSyncInvoiceStock}
            className="inline-flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-bold px-3.5 py-2.5 rounded-xl text-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <Package className={`w-3.5 h-3.5 ${syncingStock ? 'animate-spin' : ''}`} />
            {syncingStock ? 'Syncing...' : 'Sync Invoice Stock'}
          </button>
          <button
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add New Shop
          </button>
        </div>
      </div>

      {/* Global Alert Notification */}
      {message.text && (
        <div
          className={`p-4 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            message.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          <span>{message.text}</span>
          <button onClick={() => setMessage({ text: '', type: '' })} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Stats Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5 sm:gap-4">
        <StatCard
          label="Total Records"
          value={stats.total}
          icon={Store}
          color="rose"
          sub={`${stats.outlets} outlets · ${stats.individualD2C} D2C`}
        />
        <StatCard
          label="Registered Today"
          value={stats.registeredToday}
          icon={Calendar}
          color="emerald"
          sub="New field onboardings"
        />
        <StatCard
          label="Retail / Kirana Outlets"
          value={stats.outlets}
          icon={Store}
          color="amber"
          sub="Excluding D2C person bills"
        />
        <StatCard
          label="Verified GPS"
          value={stats.verifiedGps}
          icon={CheckCircle2}
          color="blue"
          sub="Pinpoint locations"
        />
        <StatCard
          label="Needs GPS Verification"
          value={stats.pendingGps}
          icon={AlertTriangle}
          color="amber"
          sub="Billed / unverified stores"
        />
      </div>

      {/* Quick Segment Tabs + Bulk Cleanup Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-slate-150 rounded-2xl p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'ALL', label: `All (${stats.total})` },
            { id: 'TODAY', label: `Registered Today (${stats.registeredToday})` },
            { id: 'PENDING_GPS', label: `Needs GPS (${stats.pendingGps})` },
            { id: 'OUTLETS_ONLY', label: `Outlets Only (${stats.outlets})` },
            { id: 'INDIVIDUAL_BILLS', label: `Individual / D2C Bills (${stats.individualD2C})` }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setQuickViewFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                quickViewFilter === tab.id
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {isAdmin && selectedStoreIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl text-xs">
            <span className="font-black text-amber-900">{selectedStoreIds.length} selected</span>
            <button
              type="button"
              disabled={bulkActionLoading}
              onClick={() => handleBulkReclassify({ classification: 'D2C' })}
              className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold cursor-pointer"
            >
              Mark Individual / D2C
            </button>
            <button
              type="button"
              disabled={bulkActionLoading}
              onClick={() => handleBulkReclassify({ isActive: false })}
              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" /> Archive
            </button>
            <button
              type="button"
              onClick={() => setSelectedStoreIds([])}
              className="text-slate-600 font-bold hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white border border-slate-150 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Dealer Selector */}
          <div className="relative">
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
              Filter by Distributor / Dealer
            </label>
            <select
              value={filterDealer}
              onChange={(e) => setFilterDealer(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            >
              <option value="">All Distributors &amp; Direct Stores</option>
              {dealers.map((d) => (
                <option key={d.id || d._id} value={d.id || d._id}>
                  {d.companyName || d.name} {d.city ? `(${d.city})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Classification Filter */}
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
              Store Category
            </label>
            <select
              value={filterClassification}
              onChange={(e) => setFilterClassification(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            >
              <option value="">All Categories</option>
              <option value="RETAIL">Retail / Supermarket</option>
              <option value="KIRANA">Kirana Store</option>
              <option value="DEALER">Dealer / B2B</option>
              <option value="D2C">Individual / D2C</option>
            </select>
          </div>

          {/* Location Status Filter */}
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
              GPS Location Status
            </label>
            <select
              value={filterLocationStatus}
              onChange={(e) => setFilterLocationStatus(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            >
              <option value="">All Location Statuses</option>
              <option value="VERIFIED">Verified GPS (Approved)</option>
              <option value="CAPTURED">GPS Captured (Unverified)</option>
              <option value="PENDING">Pending GPS Coordinates</option>
            </select>
          </div>

          {/* Search Query */}
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
              Search Shops
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name, city, phone, GST, distributor..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Active Filter Chips */}
        {(filterDealer || filterClassification || filterZone || filterLocationStatus || searchQuery) && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-[11px]">
            <span className="text-slate-400 font-bold uppercase text-[9px]">Active Filters:</span>
            {filterDealer && (
              <span className="bg-rose-50 text-rose-700 font-semibold px-2.5 py-0.5 rounded-full border border-rose-100 flex items-center gap-1">
                Distributor: {selectedDealerName}
                <button onClick={() => setFilterDealer('')}><X className="w-2.5 h-2.5" /></button>
              </span>
            )}
            {filterClassification && (
              <span className="bg-slate-100 text-slate-700 font-semibold px-2.5 py-0.5 rounded-full border border-slate-200 flex items-center gap-1">
                {filterClassification}
                <button onClick={() => setFilterClassification('')}><X className="w-2.5 h-2.5" /></button>
              </span>
            )}
            {filterLocationStatus && (
              <span className="bg-blue-50 text-blue-700 font-semibold px-2.5 py-0.5 rounded-full border border-blue-200 flex items-center gap-1">
                GPS: {filterLocationStatus}
                <button onClick={() => setFilterLocationStatus('')}><X className="w-2.5 h-2.5" /></button>
              </span>
            )}
            <button
              onClick={() => {
                setFilterDealer('');
                setFilterClassification('');
                setFilterZone('');
                setFilterLocationStatus('');
                setSearchQuery('');
              }}
              className="text-rose-600 hover:underline font-bold text-[10px] ml-auto cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Store Count Summary */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          Showing <strong className="text-slate-800 font-bold">{filteredStores.length}</strong> of{' '}
          <strong className="text-slate-800 font-bold">{allStores.length}</strong> outlets
          {filterDealer ? ` · ${selectedDealerName}` : ' · All Outlets'}
        </span>
      </div>

      {/* Stores Grid */}
      {loading ? (
        <div className="py-20 text-center">
          <div className="inline-block animate-spin w-8 h-8 border-4 border-rose-600 border-t-transparent rounded-full mb-3" />
          <p className="text-xs text-slate-500 font-medium">Loading retail store records...</p>
        </div>
      ) : filteredStores.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-16 text-center space-y-3">
          <Store className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="font-bold text-slate-700 text-sm">No retail stores found</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Try adjusting your search query, distributor filter, or store classification.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredStores.map((store) => (
            <div
              key={store.id}
              className="bg-white border border-slate-150 rounded-2xl shadow-xs p-5 space-y-4 hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between"
            >
              <div className="space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center space-x-3">
                    {isAdmin && (
                      <input
                        type="checkbox"
                        checked={selectedStoreIds.includes(store.id)}
                        onChange={() => toggleSelectStore(store.id)}
                        title="Select for bulk reclassify / archive"
                        className="w-4 h-4 accent-rose-600 cursor-pointer shrink-0"
                      />
                    )}
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${store.classification === 'KIRANA' ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600'}`}>
                      <Store className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="font-bold text-slate-800 text-sm leading-tight">{store.name}</h3>
                        {isRegisteredToday(store) && (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">NEW TODAY</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {isAdmin ? (
                          <select
                            value={store.classification || 'RETAIL'}
                            onChange={async (e) => {
                              const nextType = e.target.value;
                              try {
                                const res = await axios.put(`/stores/${store.id}`, { classification: nextType });
                                if (res.data?.success) {
                                  setMessage({ text: `Updated "${store.name}" to ${nextType}`, type: 'success' });
                                  fetchStores();
                                }
                              } catch (err) {
                                setMessage({ text: err.response?.data?.message || 'Failed to update store type', type: 'error' });
                              }
                            }}
                            className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 cursor-pointer focus:outline-none"
                            title="Change Store Type"
                          >
                            <option value="RETAIL">Retail</option>
                            <option value="KIRANA">Kirana</option>
                            <option value="DEALER">Dealer / B2B</option>
                            <option value="D2C">D2C / Person</option>
                          </select>
                        ) : (
                          <ClassificationBadge type={store.classification} />
                        )}
                        <LocationStatusBadge status={store.locationStatus} isVerified={store.isLocationVerified} />
                      </div>
                    </div>
                  </div>

                  {isAdmin && (
                    <button
                      onClick={() => handleOpenEditModal(store)}
                      title="Edit shop details"
                      className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Distributor / Dealer Name (Accurately mapped from DB) */}
                <div className="bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-[10px] text-slate-600">
                      Distributor: <strong className="text-slate-800 font-bold">{store.dealerName || 'Direct / Head Office'}</strong>
                    </span>
                  </div>
                  {store.dealerCity && (
                    <span className="text-[9px] font-semibold text-slate-400">{store.dealerCity}</span>
                  )}
                </div>

                {/* Store Info */}
                <div className="space-y-1.5 text-xs text-slate-600 border-t border-slate-100 pt-2.5">
                  {store.phone && (
                    <p className="flex items-center space-x-2">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-700">{store.phone}</span>
                    </p>
                  )}
                  <p className="flex items-center space-x-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-[11px]">
                      GSTIN:{' '}
                      {store.gstNumber ? (
                        <strong className="font-mono font-bold text-slate-800">{store.gstNumber}</strong>
                      ) : (
                        <span className="text-amber-600 font-semibold">Not Added</span>
                      )}
                    </span>
                  </p>
                  <p className="flex items-start space-x-2">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span className="text-[11px] line-clamp-2">
                      {store.address}{store.city ? `, ${store.city}` : ''}
                      {store.pincode ? ` - ${store.pincode}` : ''}
                    </span>
                  </p>
                  {store.latitude && store.longitude && (
                    <p className="text-[10px] text-slate-400 font-mono pl-5.5">
                      GPS: {store.latitude.toFixed(4)}, {store.longitude.toFixed(4)}
                    </p>
                  )}
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
                    <span className="text-slate-500 font-medium">Margin Discount:</span>
                    <strong className="text-rose-600 font-bold">
                      {store.marginPercent !== null && store.marginPercent !== undefined ? `${store.marginPercent}%` : 'Default (10%)'}
                    </strong>
                  </div>
                  {(store.revisitDate || store.beatName) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] pt-1">
                      {store.beatName && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                          Beat: {store.beatName}
                        </span>
                      )}
                      {store.revisitDate && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold flex items-center gap-1">
                          <Calendar className="w-2.5 h-2.5" />
                          Next Visit: {new Date(store.revisitDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons: 360 View, Orders, Stocks & P&L */}
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
                <button
                  onClick={() => openHistoryModal(store, 'orders')}
                  className="flex items-center justify-center gap-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold py-2 rounded-xl text-xs transition-colors cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Orders</span>
                </button>
                <button
                  onClick={() => openHistoryModal(store, 'stock')}
                  className="flex items-center justify-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 rounded-xl text-xs transition-colors cursor-pointer"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>Stock</span>
                </button>
                <button
                  onClick={() => openHistoryModal(store, 'pnl')}
                  className="flex items-center justify-center gap-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold py-2 rounded-xl text-xs transition-colors cursor-pointer"
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>B2C / P&amp;L</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ─── 360 Store Details Modal (Orders, Stock, Location, Visits, Audit) ─── */}
      {showHistoryModal && historyStore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-4xl w-full rounded-2xl shadow-2xl overflow-hidden my-8 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 flex justify-between items-start bg-slate-50 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-slate-900 text-lg">
                    🏪 {historyStore.name}
                  </h3>
                  <ClassificationBadge type={historyStore.classification} />
                  <LocationStatusBadge status={historyStore.locationStatus} isVerified={historyStore.isLocationVerified} />
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {historyStore.address}{historyStore.city ? `, ${historyStore.city}` : ''} · Distributor:{' '}
                  <strong className="text-slate-800">{historyStore.dealerName || 'Direct / Head Office'}</strong>
                  {historyStore.gstNumber && (
                    <> · GSTIN: <strong className="font-mono text-slate-800">{historyStore.gstNumber}</strong></>
                  )}
                </p>
              </div>
              <button
                onClick={closeHistoryModal}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Tab Navigation */}
            <div className="flex border-b border-slate-200 bg-white px-6 shrink-0 gap-6 text-xs font-bold overflow-x-auto">
              <button
                onClick={() => setHistoryTab('orders')}
                className={`py-3.5 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  historyTab === 'orders'
                    ? 'border-rose-600 text-rose-600 font-black'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <ShoppingBag className="w-4 h-4" />
                Order Tracking ({storeOrdersData.orders?.length || 0})
              </button>
              <button
                onClick={() => setHistoryTab('stock')}
                className={`py-3.5 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  historyTab === 'stock'
                    ? 'border-rose-600 text-rose-600 font-black'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Package className="w-4 h-4" />
                Stock Tracking ({storeStockData.items?.length || 0})
                {storeStockData.lowStockCount > 0 && (
                  <span className="bg-rose-500 text-white text-[9px] px-1.5 py-0.2 rounded-full font-black">
                    {storeStockData.lowStockCount} low
                  </span>
                )}
              </button>
              <button
                onClick={() => setHistoryTab('location')}
                className={`py-3.5 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  historyTab === 'location'
                    ? 'border-rose-600 text-rose-600 font-black'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <MapPin className="w-4 h-4" />
                Address &amp; GPS Match
              </button>
              <button
                onClick={() => setHistoryTab('visits')}
                className={`py-3.5 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  historyTab === 'visits'
                    ? 'border-rose-600 text-rose-600 font-black'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Clock className="w-4 h-4" />
                Visit History ({historyVisits.length})
              </button>
              <button
                onClick={() => setHistoryTab('b2c_ops')}
                className={`py-3.5 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  historyTab === 'b2c_ops'
                    ? 'border-rose-600 text-rose-600 font-black'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Receipt className="w-4 h-4" />
                B2C Expenses &amp; Lock ({b2cExpenses.length})
              </button>
              <button
                onClick={() => setHistoryTab('pnl')}
                className={`py-3.5 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  historyTab === 'pnl'
                    ? 'border-rose-600 text-rose-600 font-black'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                Store P&amp;L
              </button>
              <button
                onClick={() => setHistoryTab('audit')}
                className={`py-3.5 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  historyTab === 'audit'
                    ? 'border-rose-600 text-rose-600 font-black'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <History className="w-4 h-4" />
                Audit Trail ({storeAuditLogs.length})
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1">
              {historyLoading ? (
                <div className="py-16 text-center">
                  <div className="inline-block animate-spin w-8 h-8 border-4 border-rose-600 border-t-transparent rounded-full mb-3" />
                  <p className="text-xs text-slate-500">Loading shop intelligence...</p>
                </div>
              ) : (
                <>
                  {/* TAB 1: SHOP-WISE ORDER TRACKING (Requirement 5) */}
                  {historyTab === 'orders' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-600">
                          Total Orders: <strong className="text-slate-900 font-bold">{storeOrdersData.totalOrders || storeOrdersData.orders?.length || 0}</strong>
                        </span>
                        <span className="text-xs text-slate-600">
                          Total Value:{' '}
                          <strong className="text-rose-600 font-black">
                            ₹{(storeOrdersData.totalOrderValue || 0).toLocaleString('en-IN')}
                          </strong>
                        </span>
                      </div>

                      {storeOrdersData.orders?.length === 0 ? (
                        <div className="py-12 text-center text-slate-400 text-xs">
                          <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          No orders recorded for this outlet yet.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {storeOrdersData.orders.map((ord) => (
                            <div key={ord.id} className="border border-slate-200 rounded-xl p-4 bg-white shadow-2xs space-y-2">
                              <div className="flex items-center justify-between">
                                <div>
                                  <span className="text-xs font-black text-slate-900">{ord.orderNumber}</span>
                                  <span className="text-[10px] text-slate-400 block">
                                    {new Date(ord.orderDate).toLocaleDateString('en-IN', {
                                      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
                                    })} · Handled by {ord.salespersonName}
                                  </span>
                                </div>
                                <div className="text-right">
                                  <span className="text-sm font-black text-emerald-700 block">
                                    ₹{Number(ord.totalAmount).toLocaleString('en-IN')}
                                  </span>
                                  <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                    {ord.status}
                                  </span>
                                </div>
                              </div>

                              {/* Products List */}
                              {ord.items && ord.items.length > 0 && (
                                <div className="bg-slate-50 rounded-lg p-2 text-xs space-y-1">
                                  {ord.items.map((item, idx) => (
                                    <div key={idx} className="flex justify-between text-[11px] text-slate-600">
                                      <span>{item.productName} × {item.quantity}</span>
                                      <span className="font-semibold">₹{Number(item.lineTotal || (item.unitPrice * item.quantity)).toLocaleString('en-IN')}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 2: SHOP-WISE STOCK TRACKING (Requirement 6) */}
                  {historyTab === 'stock' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-600 font-medium">
                          Product-wise stock catalog for this store.
                        </span>
                        {storeStockData.lowStockCount > 0 && (
                          <span className="text-xs font-bold text-rose-600 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {storeStockData.lowStockCount} Products Need Replenishment
                          </span>
                        )}
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-100 text-slate-600 text-[10px] font-black uppercase">
                            <tr>
                              <th className="py-2.5 px-3">Product Name &amp; SKU</th>
                              <th className="py-2.5 px-3">Category</th>
                              <th className="py-2.5 px-3 text-center">Current Stock</th>
                              <th className="py-2.5 px-3 text-center">Min Threshold</th>
                              <th className="py-2.5 px-3 text-center">Health</th>
                              {isAdmin && <th className="py-2.5 px-3 text-right">Action</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {storeStockData.items?.map((item) => (
                              <tr key={item.productId} className="hover:bg-slate-50/50">
                                <td className="py-2.5 px-3">
                                  <p className="font-bold text-slate-900">{item.name}</p>
                                  <p className="text-[10px] font-mono text-slate-400">{item.sku}</p>
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">{item.category}</td>
                                <td className="py-2.5 px-3 text-center">
                                  <span className={`font-black text-xs ${item.currentStock === 0 ? 'text-red-600' : item.isLowStock ? 'text-amber-600' : 'text-emerald-700'}`}>
                                    {item.currentStock} units
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-center text-slate-500 font-mono">
                                  {item.minThreshold}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  {item.currentStock === 0 ? (
                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-red-100 text-red-700">
                                      Out of Stock
                                    </span>
                                  ) : item.isLowStock ? (
                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-100 text-amber-700">
                                      Low Stock
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-100 text-emerald-700">
                                      Optimal
                                    </span>
                                  )}
                                </td>
                                {isAdmin && (
                                  <td className="py-2.5 px-3 text-right">
                                    <button
                                      onClick={() => handleOpenStockModal(item)}
                                      className="text-rose-600 hover:text-rose-800 font-bold text-xs cursor-pointer"
                                    >
                                      Adjust Stock
                                    </button>
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: LOCATION & GPS MATCHING (Requirement 7) */}
                  {historyTab === 'location' && (
                    <div className="space-y-4">
                      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                        <h4 className="font-bold text-slate-800 text-sm">Shop Address &amp; Location Matching</h4>
                        <p className="text-xs text-slate-500">
                          Initial entry accepts manual address. Later, when GPS coordinates are available from a sales visit or device capture, match and save them below without creating duplicate records.
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div>
                            <span className="text-slate-400 font-medium block">Registered Address:</span>
                            <p className="font-bold text-slate-800 mt-0.5">{historyStore.address}</p>
                          </div>
                          <div>
                            <span className="text-slate-400 font-medium block">City &amp; Pincode:</span>
                            <p className="font-bold text-slate-800 mt-0.5">{historyStore.city || 'N/A'} - {historyStore.pincode || 'N/A'}</p>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-200">
                          <label className="text-[10px] font-black uppercase text-slate-500 block mb-1">
                            Current GPS Coordinates
                          </label>
                          <div className="flex flex-wrap items-center gap-3">
                            <input
                              type="number"
                              step="any"
                              value={manualLat}
                              onChange={(e) => setManualLat(e.target.value)}
                              placeholder="Latitude (e.g. 13.0418)"
                              className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono w-44 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                            />
                            <input
                              type="number"
                              step="any"
                              value={manualLng}
                              onChange={(e) => setManualLng(e.target.value)}
                              placeholder="Longitude (e.g. 80.2341)"
                              className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono w-44 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                            />
                            <button
                              type="button"
                              onClick={handleMatchGpsCoordinates}
                              disabled={matchingGps}
                              className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer shadow-xs disabled:opacity-50"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              {matchingGps ? 'Matching GPS...' : 'Capture / Save GPS'}
                            </button>
                            {isAdmin && !historyStore.isLocationVerified && historyStore.latitude && (
                              <button
                                type="button"
                                onClick={handleVerifyLocation}
                                className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer shadow-xs"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Approve Location
                              </button>
                            )}
                          </div>
                        </div>

                        {historyStore.latitude && historyStore.longitude && (
                          <div className="pt-2">
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${historyStore.latitude},${historyStore.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 hover:underline"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              View Pinpoint on Google Maps ({historyStore.latitude.toFixed(4)}, {historyStore.longitude.toFixed(4)})
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 4: VISIT LOGS */}
                  {historyTab === 'visits' && (
                    <div className="space-y-3">
                      {historyVisits.length === 0 ? (
                        <div className="py-12 text-center text-slate-400 text-xs">
                          No visits logged for this outlet yet.
                        </div>
                      ) : (
                        historyVisits.map((v, i) => (
                          <div key={i} className="border border-slate-200 rounded-xl p-3 text-xs bg-slate-50 space-y-1">
                            <div className="flex justify-between items-center font-bold text-slate-800">
                              <span>Visit on {new Date(v.createdAt).toLocaleDateString('en-IN')}</span>
                              <span className="text-[10px] text-slate-500 font-normal">{v.purpose || 'Store Visit'}</span>
                            </div>
                            <p className="text-slate-600 text-[11px]">{v.notes || 'No remarks added'}</p>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* TAB: B2C OPERATIONS (Stock Lock + Expenses + Offers) */}
                  {historyTab === 'b2c_ops' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                        <div>
                          <p className="text-xs font-black text-slate-900">B2C Store Stock Allocation Status</p>
                          <p className="text-[11px] text-slate-500">
                            Current state: <strong>{b2cDetail?.stockStatus || historyStore?.stockStatus || 'DRAFT'}</strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleToggleB2CFreeze}
                          className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          {(b2cDetail?.stockStatus || historyStore?.stockStatus) === 'FROZEN'
                            ? <><Unlock className="w-3.5 h-3.5" /> Unfreeze Stock</>
                            : <><Lock className="w-3.5 h-3.5" /> Freeze Stock</>}
                        </button>
                      </div>

                      <form onSubmit={handleAddB2CExpense} className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2.5 text-xs">
                        <p className="font-black text-slate-800">Log Store Expense</p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            required
                            placeholder="Expense title..."
                            value={newExpForm.title}
                            onChange={(e) => setNewExpForm(f => ({ ...f, title: e.target.value }))}
                            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                          />
                          <input
                            type="number"
                            required
                            min="1"
                            placeholder="Amount (₹)"
                            value={newExpForm.amount}
                            onChange={(e) => setNewExpForm(f => ({ ...f, amount: e.target.value }))}
                            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                          />
                          <button
                            type="submit"
                            disabled={savingExp}
                            className="bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl px-3 py-2 cursor-pointer"
                          >
                            {savingExp ? 'Saving...' : 'Add Expense'}
                          </button>
                        </div>
                      </form>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2">
                          <p className="font-black text-slate-800">Store Expenses ({b2cExpenses.length})</p>
                          {b2cExpenses.length === 0 ? (
                            <p className="text-slate-400">No expenses logged.</p>
                          ) : b2cExpenses.map(ex => (
                            <div key={ex.id || ex._id} className="flex justify-between border-b border-slate-100 pb-1.5">
                              <span>{ex.title} <span className="text-slate-400">({ex.category})</span></span>
                              <strong className="text-rose-700">₹{(ex.amount || 0).toLocaleString('en-IN')}</strong>
                            </div>
                          ))}
                        </div>
                        <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2">
                          <p className="font-black text-slate-800 flex items-center gap-1"><Gift className="w-3.5 h-3.5 text-amber-600" /> Promotional Offers ({b2cOffers.length})</p>
                          {b2cOffers.length === 0 ? (
                            <p className="text-slate-400">No offer items distributed.</p>
                          ) : b2cOffers.map(of => (
                            <div key={of.id || of._id} className="flex justify-between border-b border-slate-100 pb-1.5">
                              <span>{of.offerItem?.name || 'Offer Item'}</span>
                              <strong>{of.quantity} pcs</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB: B2C P&L REPORT */}
                  {historyTab === 'pnl' && (
                    <div className="space-y-4 text-xs">
                      {!b2cReport?.metrics ? (
                        <div className="py-12 text-center text-slate-400">No B2C P&amp;L report metrics available for this store.</div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {[
                            { label: 'Total Net Billed', val: b2cReport.metrics.totalNetBilled, cls: 'text-slate-900' },
                            { label: 'Total Collected', val: b2cReport.metrics.totalCollected, cls: 'text-emerald-700' },
                            { label: 'Pending Due', val: b2cReport.metrics.pendingAmount, cls: 'text-amber-700' },
                            { label: 'Store Expenses', val: b2cReport.metrics.totalExpenses, cls: 'text-rose-700' },
                            { label: 'Offer / Promo Cost', val: b2cReport.metrics.totalOfferCost, cls: 'text-purple-700' },
                            { label: 'Net P&L', val: b2cReport.metrics.netProfit, cls: (b2cReport.metrics.netProfit || 0) >= 0 ? 'text-emerald-700' : 'text-rose-700' }
                          ].map(m => (
                            <div key={m.label} className="p-4 rounded-2xl border border-slate-200 bg-slate-50">
                              <p className="text-[10px] font-bold uppercase text-slate-500">{m.label}</p>
                              <p className={`text-lg font-black mt-1 ${m.cls}`}>₹{(m.val || 0).toLocaleString('en-IN')}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 5: AUDIT TRAIL (Requirement 2) */}
                  {historyTab === 'audit' && (
                    <div className="space-y-3">
                      {storeAuditLogs.length === 0 ? (
                        <div className="py-12 text-center text-slate-400 text-xs">
                          No data modification history logged for this store yet.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {storeAuditLogs.map((log) => (
                            <div key={log.id} className="border border-slate-200 rounded-xl p-3 bg-white text-xs space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-slate-800">
                                  {log.action} by <span className="text-rose-600">{log.userName}</span> ({log.userRole})
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {new Date(log.createdAt).toLocaleDateString('en-IN', {
                                    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
                                  })}
                                </span>
                              </div>
                              <p className="text-slate-600 text-[11px]">{log.details || 'Store record updated'}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── Adjust Stock Modal (Requirement 6) ─── */}
      {showStockModal && selectedProductStock && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="bg-white max-w-md w-full rounded-2xl shadow-xl overflow-hidden p-6 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Adjust Shop Stock</h3>
                <p className="text-xs text-slate-500 mt-0.5">{selectedProductStock.name} ({selectedProductStock.sku})</p>
              </div>
              <button onClick={() => setShowStockModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStockAdjustment} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Current Stock Quantity (units)*</label>
                <input
                  type="number"
                  min="0"
                  value={adjustStockQty}
                  onChange={(e) => setAdjustStockQty(e.target.value)}
                  required
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Minimum Alert Threshold</label>
                <input
                  type="number"
                  min="0"
                  value={adjustStockMin}
                  onChange={(e) => setAdjustStockMin(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Audit Notes / Reason</label>
                <textarea
                  rows="2"
                  value={adjustStockNotes}
                  onChange={(e) => setAdjustStockNotes(e.target.value)}
                  placeholder="e.g. Physical stock count adjustment by sales manager"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStockModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={stockUpdating}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer disabled:opacity-50"
                >
                  {stockUpdating ? 'Saving...' : 'Save Stock Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Edit Store Modal (Requirement 8) ─── */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-xl w-full rounded-2xl shadow-xl overflow-hidden p-6 space-y-4 my-8">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Edit Shop Details</h3>
                <p className="text-xs text-slate-500">Update outlet profile, distributor mapping, and GPS coordinates.</p>
              </div>
              <button onClick={() => setShowEditModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditStore} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Shop Name*</label>
                  <input
                    type="text"
                    value={editFormData.name || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                    required
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Owner Name</label>
                  <input
                    type="text"
                    value={editFormData.ownerName || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, ownerName: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Contact Phone*</label>
                  <input
                    type="text"
                    value={editFormData.phone || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                    required
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Assigned Distributor / Dealer</label>
                  <select
                    value={editFormData.dealerId || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, dealerId: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  >
                    <option value="">Direct / Head Office (No Dealer)</option>
                    {dealers.map(d => (
                      <option key={d.id || d._id} value={d.id || d._id}>
                        {d.companyName || d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Street Address*</label>
                <textarea
                  rows="2"
                  value={editFormData.address || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, address: e.target.value })}
                  required
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">City*</label>
                  <input
                    type="text"
                    value={editFormData.city || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, city: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Pincode</label>
                  <input
                    type="text"
                    value={editFormData.pincode || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, pincode: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Zone</label>
                  <input
                    type="text"
                    value={editFormData.zone || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, zone: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Category</label>
                  <select
                    value={editFormData.category || 'RETAIL'}
                    onChange={(e) => setEditFormData({ ...editFormData, category: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  >
                    <option value="RETAIL">Retail / Supermarket</option>
                    <option value="KIRANA">Kirana Store</option>
                    <option value="DEALER">Dealer / B2B</option>
                    <option value="D2C">Individual / D2C</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">GST Number (GSTIN)</label>
                    {editFormData.gstNumber && (
                      <a
                        href={getGoogleGstSearchUrl(editFormData.gstNumber, editFormData.name)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-amber-600 hover:underline flex items-center gap-0.5"
                      >
                        <ExternalLink className="w-2.5 h-2.5" /> Google
                      </a>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={15}
                      value={editFormData.gstNumber || ''}
                      onChange={(e) => setEditFormData({ ...editFormData, gstNumber: e.target.value.toUpperCase() })}
                      placeholder="e.g. 33AAICR1148K1ZC"
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-mono uppercase"
                    />
                    <button
                      type="button"
                      disabled={!isValidGstin(editFormData.gstNumber)}
                      onClick={async () => {
                        const r = await lookupGstinDetails(editFormData.gstNumber, { storeName: editFormData.name, city: editFormData.city });
                        if (!r.ok) return alert(r.error);
                        const d = r.data;
                        setEditFormData(prev => ({
                          ...prev,
                          gstLegalName: d.tradeName || d.legalName || prev.gstLegalName,
                          gstAddress: d.gstAddress || prev.gstAddress,
                          gstCity: d.gstCity || prev.gstCity,
                          gstState: d.gstState || d.state || prev.gstState,
                          gstPincode: d.gstPincode || prev.gstPincode
                        }));
                        if (!d.gstAddress) {
                          window.open(d.googleSearchUrl, '_blank', 'noopener,noreferrer');
                        }
                      }}
                      className="px-2.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-white font-bold text-[11px] cursor-pointer shrink-0"
                    >
                      Find
                    </button>
                  </div>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Margin Percentage (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={editFormData.marginPercent || '10'}
                    onChange={(e) => setEditFormData({ ...editFormData, marginPercent: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  GST Registered Address <span className="text-[10px] font-normal text-amber-700">(Used ONLY for Billing, Invoices &amp; Quotations)</span>
                </label>
                <textarea
                  rows="2"
                  value={editFormData.gstAddress || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, gstAddress: e.target.value })}
                  placeholder="Exact GST portal address for invoices & quotations (leaves shop delivery/GPS address unchanged)"
                  className="w-full bg-amber-50/50 border border-amber-200 rounded-xl px-3 py-2 text-slate-800 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Latitude</label>
                  <input
                    type="text"
                    value={editFormData.latitude || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, latitude: e.target.value })}
                    placeholder="13.0418"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Longitude</label>
                  <input
                    type="text"
                    value={editFormData.longitude || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, longitude: e.target.value })}
                    placeholder="80.2341"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer disabled:opacity-50"
                >
                  {editSaving ? 'Saving Changes...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Add New Store Modal ─── */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-xl w-full rounded-2xl shadow-xl overflow-hidden p-6 space-y-4 my-8">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Register New Retail Shop</h3>
                <p className="text-xs text-slate-500">Manual address entry supported. GPS location can be captured later.</p>
              </div>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAddStore} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Shop Name*</label>
                  <input
                    type="text"
                    value={addFormData.name}
                    onChange={(e) => setAddFormData({ ...addFormData, name: e.target.value })}
                    required
                    placeholder="e.g. Annai Maligai Store"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Owner Name</label>
                  <input
                    type="text"
                    value={addFormData.ownerName}
                    onChange={(e) => setAddFormData({ ...addFormData, ownerName: e.target.value })}
                    placeholder="e.g. R. Murugan"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Phone Number*</label>
                  <input
                    type="text"
                    value={addFormData.phone}
                    onChange={(e) => setAddFormData({ ...addFormData, phone: e.target.value })}
                    required
                    placeholder="10 digit mobile"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Distributor / Dealer</label>
                  <select
                    value={addFormData.dealerId}
                    onChange={(e) => setAddFormData({ ...addFormData, dealerId: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  >
                    <option value="">Direct Store (No Distributor)</option>
                    {dealers.map(d => (
                      <option key={d.id || d._id} value={d.id || d._id}>
                        {d.companyName || d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Shop Address*</label>
                <textarea
                  rows="2"
                  value={addFormData.address}
                  onChange={(e) => setAddFormData({ ...addFormData, address: e.target.value })}
                  required
                  placeholder="Street name, door no, landmark"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">City*</label>
                  <input
                    type="text"
                    value={addFormData.city}
                    onChange={(e) => setAddFormData({ ...addFormData, city: e.target.value })}
                    required
                    placeholder="Chennai"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Pincode</label>
                  <input
                    type="text"
                    value={addFormData.pincode}
                    onChange={(e) => setAddFormData({ ...addFormData, pincode: e.target.value })}
                    placeholder="600017"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Zone</label>
                  <input
                    type="text"
                    value={addFormData.zone}
                    onChange={(e) => setAddFormData({ ...addFormData, zone: e.target.value })}
                    placeholder="Central Zone"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Category</label>
                  <select
                    value={addFormData.category}
                    onChange={(e) => setAddFormData({ ...addFormData, category: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                  >
                    <option value="RETAIL">Retail / Supermarket</option>
                    <option value="KIRANA">Kirana Store</option>
                    <option value="DEALER">Dealer / B2B</option>
                    <option value="D2C">Individual / D2C</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">GST Number (GSTIN)</label>
                    {addFormData.gstNumber && (
                      <a
                        href={getGoogleGstSearchUrl(addFormData.gstNumber, addFormData.name)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-amber-600 hover:underline flex items-center gap-0.5"
                      >
                        <ExternalLink className="w-2.5 h-2.5" /> Google
                      </a>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={15}
                      value={addFormData.gstNumber}
                      onChange={(e) => setAddFormData({ ...addFormData, gstNumber: e.target.value.toUpperCase() })}
                      placeholder="e.g. 33AAICR1148K1ZC"
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-mono uppercase"
                    />
                    <button
                      type="button"
                      disabled={!isValidGstin(addFormData.gstNumber)}
                      onClick={async () => {
                        const r = await lookupGstinDetails(addFormData.gstNumber, { storeName: addFormData.name, city: addFormData.city });
                        if (!r.ok) return alert(r.error);
                        const d = r.data;
                        setAddFormData(prev => ({
                          ...prev,
                          gstLegalName: d.tradeName || d.legalName || prev.gstLegalName,
                          gstAddress: d.gstAddress || prev.gstAddress,
                          gstCity: d.gstCity || prev.gstCity,
                          gstState: d.gstState || d.state || prev.gstState,
                          gstPincode: d.gstPincode || prev.gstPincode
                        }));
                        if (!d.gstAddress) {
                          window.open(d.googleSearchUrl, '_blank', 'noopener,noreferrer');
                        }
                      }}
                      className="px-2.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-white font-bold text-[11px] cursor-pointer shrink-0"
                    >
                      Find
                    </button>
                  </div>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Margin (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={addFormData.marginPercent}
                    onChange={(e) => setAddFormData({ ...addFormData, marginPercent: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  GST Registered Address <span className="text-[10px] font-normal text-amber-700">(Used ONLY for Billing, Invoices &amp; Quotations)</span>
                </label>
                <textarea
                  rows="2"
                  value={addFormData.gstAddress || ''}
                  onChange={(e) => setAddFormData({ ...addFormData, gstAddress: e.target.value })}
                  placeholder="Exact GST portal address for invoices & quotations (leaves shop delivery/GPS address unchanged)"
                  className="w-full bg-amber-50/50 border border-amber-200 rounded-xl px-3 py-2 text-slate-800 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Optional Latitude</label>
                  <input
                    type="text"
                    value={addFormData.latitude}
                    onChange={(e) => setAddFormData({ ...addFormData, latitude: e.target.value })}
                    placeholder="Optional (match later)"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Optional Longitude</label>
                  <input
                    type="text"
                    value={addFormData.longitude}
                    onChange={(e) => setAddFormData({ ...addFormData, longitude: e.target.value })}
                    placeholder="Optional (match later)"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addSaving}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer disabled:opacity-50"
                >
                  {addSaving ? 'Registering...' : 'Register Shop'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Duplicate Stores Merge Modal */}
      {showDuplicatesModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-black text-slate-900">Duplicate Stores Finder &amp; Merge</h3>
                <p className="text-xs text-slate-500">Select the primary store to keep; invoices, stock, visits, and beats will be merged into it.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowDuplicatesModal(false)}
                className="p-2 rounded-xl hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              {dupLoading ? (
                <div className="py-12 text-center text-slate-500 font-semibold">Scanning stores for duplicates...</div>
              ) : duplicateGroups.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                  <p className="font-black text-slate-900 text-sm">No duplicate stores found!</p>
                  <p className="text-slate-500">All active stores have unique names.</p>
                </div>
              ) : (
                duplicateGroups.map((group) => {
                  const targetId = selectedTargets[group.key] || group.suggestedTargetId;
                  return (
                    <div key={group.key} className="border border-slate-200 rounded-2xl p-4 space-y-3 bg-slate-50/50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black uppercase text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full">
                          {group.stores.length} Matching Stores
                        </span>
                        <button
                          type="button"
                          disabled={dupMerging}
                          onClick={() => handleMergeGroup(group)}
                          className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs cursor-pointer disabled:opacity-50"
                        >
                          {dupMerging ? 'Merging...' : 'Merge Group'}
                        </button>
                      </div>

                      <div className="space-y-2">
                        {group.stores.map((st) => {
                          const isTarget = st.id === targetId;
                          return (
                            <label
                              key={st.id}
                              className={`flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                isTarget ? 'bg-white border-emerald-400 ring-2 ring-emerald-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="radio"
                                  name={`dup-${group.key}`}
                                  checked={isTarget}
                                  onChange={() => setSelectedTargets(prev => ({ ...prev, [group.key]: st.id }))}
                                  className="accent-emerald-600"
                                />
                                <div className="min-w-0">
                                  <div className="font-black text-slate-900 truncate">
                                    {st.name}
                                    {isTarget && (
                                      <span className="ml-2 text-[10px] font-black text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                        KEEP PRIMARY
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">
                                    {st.city || 'No city'} • {st.phone || 'No phone'}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right shrink-0 font-mono text-[11px]">
                                <div className="font-bold text-slate-800">
                                  {st.invoiceCount} inv{st.orderCount ? ` • ${st.orderCount} ord` : ''}{st.visitCount ? ` • ${st.visitCount} vis` : ''}
                                </div>
                                <div className="text-slate-500">
                                  {st.stockUnits} units ({st.stockSkus} SKUs)
                                  {!isTarget && st.hasData === false && (
                                    <span className="ml-1.5 text-[9px] font-black text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                                      NO DATA
                                    </span>
                                  )}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {duplicateGroups.length > 0 && (
              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDuplicatesModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={dupMerging}
                  onClick={handleRemoveEmptyDuplicates}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs cursor-pointer disabled:opacity-50"
                >
                  {dupMerging ? 'Cleaning...' : 'Remove Empty Duplicates'}
                </button>
                <button
                  type="button"
                  disabled={dupMerging}
                  onClick={handleMergeAllGroups}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                >
                  {dupMerging ? 'Merging All...' : `Merge All (${duplicateGroups.length} Groups)`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
