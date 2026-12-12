// src/pages/admin/DealersPage.jsx
import React, { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import { 
  Plus, 
  Search, 
  MapPin, 
  FileText, 
  Phone, 
  Mail, 
  CheckCircle2, 
  XCircle, 
  Power,
  ShieldCheck,
  Building2,
  CreditCard,
  Clock,
  Package,
  Store,
  Activity,
  User,
  KeyRound,
  Eye,
  EyeOff,
  Tag,
  X,
  IndianRupee,
  Trash2,
  Truck,
  UserX,
  FileX2,
  RotateCcw,
  AlertTriangle,
  FileSignature,
  Send,
  Copy,
  Check,
  List,
  LayoutGrid,
  Edit
} from 'lucide-react';
import ZoneSelectionMap from '../../components/ZoneSelectionMap';
import { isValidGstin, lookupGstinDetails } from '../../utils/gstLookup';

const DEALER_FIELDS = [
  // Contact details
  { key: 'companyName', label: 'Company / Firm Name', type: 'text', section: 'contact', required: true },
  { key: 'phone', label: 'Phone Number', type: 'text', section: 'contact', required: true },
  
  // Address details
  { key: 'address', label: 'Street Address', type: 'textarea', section: 'address', required: true },
  { key: 'city', label: 'City / Town', type: 'text', section: 'address' },
  { key: 'state', label: 'State / Region', type: 'text', section: 'address' },
  { key: 'pincode', label: 'Pincode', type: 'text', section: 'address' },
  { key: 'area', label: 'Area / Landmark', type: 'text', section: 'address' },

  // Financial details
  { key: 'gstNumber', label: 'GST Identification', type: 'text', section: 'financial' },
  { key: 'dealerType', label: 'Dealer Type', type: 'select', section: 'financial', options: [
      { value: 'RETAIL', label: 'Retail' },
      { value: 'WHOLESALE', label: 'Wholesale' },
      { value: 'DISTRIBUTOR', label: 'Distributor' },
      { value: 'SUPER_DISTRIBUTOR', label: 'Super Distributor' }
    ]
  },
  { key: 'dealerCategory', label: 'Dealer Tier / Category', type: 'select', section: 'financial', options: [
      { value: 'STARTER', label: 'Starter' },
      { value: 'GROWTH', label: 'Growth' },
      { value: 'PREMIUM', label: 'Premium' },
      { value: 'SUPER', label: 'Super' }
    ]
  },
  { key: 'initialDeposit', label: 'Initial Deposit (₹)', type: 'number', section: 'financial' },
  { key: 'creditLimit', label: 'Credit Limit (₹)', type: 'number', section: 'financial' },
  { key: 'billingProfile', label: 'Billing Profile', type: 'billingProfile', section: 'financial' },
  { key: 'defaultMargin', label: 'Default Margin (%)', type: 'number', section: 'financial', defaultValue: 10 },
  
  // System / notes
  { key: 'notes', label: 'Admin Remarks / Notes', type: 'textarea', section: 'notes' },
];

export default function DealersPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [dealers, setDealers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });

  // Proximity Map states
  const [showDirectoryMap, setShowDirectoryMap] = useState(false);
  const [mapZoneFilter, setMapZoneFilter] = useState(null);

  // Detail Modal states
  const [selectedDealerId, setSelectedDealerId] = useState(null);
  const [dealerDetail, setDealerDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [downloadingAgreementType, setDownloadingAgreementType] = useState('');
  const [activeTab, setActiveTab] = useState('profile'); // 'profile' | 'stores' | 'inventory'

  // Change Password states (inside detail modal)
  const [pwNew, setPwNew] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwShowNew, setPwShowNew] = useState(false);
  const [pwShowConfirm, setPwShowConfirm] = useState(false);
  const [pwLoading, setPwLoading] = useState(false);
  const [pwMessage, setPwMessage] = useState({ text: '', type: '' });

  // Edit Profile States
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [editZoneInput, setEditZoneInput] = useState('');
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState('');
  const [zoneConflicts, setZoneConflicts] = useState([]);
  const [editZoneConflicts, setEditZoneConflicts] = useState([]);
  const [showMap, setShowMap] = useState(false);
  const [showEditMap, setShowEditMap] = useState(false);

  // Close Relationship Modal states
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [closingDealer, setClosingDealer] = useState(null);
  const [closeForm, setCloseForm] = useState({
    closureReason: 'Mutual Agreement of both Parties',
    customReason: '',
    effectiveDate: new Date().toISOString().split('T')[0],
    closureSettlementStatus: 'SETTLED',
    closureNotes: 'Accounts reconciled. Zero outstanding balance. Security deposit accounted for.',
    deactivateUser: true
  });
  const [closeLoading, setCloseLoading] = useState(false);
  const [closeError, setCloseError] = useState('');

  const handleFieldChange = (key, value) => {
    setEditForm(prev => ({
      ...prev,
      [key]: value
    }));
  };

  const renderEditField = (field) => {
    const value = editForm[field.key] ?? '';
    
    if (field.type === 'billingProfile') {
      return (
        <div key={field.key} className="col-span-1 sm:col-span-2">
          <label className="block text-slate-500 font-bold mb-2">{field.label}</label>
          <div className="grid grid-cols-2 gap-2">
            {[
              { value: 'NORMAL', label: '📄 Normal', desc: 'Invoice on delivery' },
              { value: 'ADVANCE', label: '⚡ Advance', desc: 'Payment before dispatch' }
            ].map(opt => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleFieldChange('billingProfile', opt.value)}
                className={`py-2.5 px-3 rounded-xl text-[11px] font-black border transition-all text-left cursor-pointer ${
                  editForm.billingProfile === opt.value
                    ? opt.value === 'ADVANCE'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-slate-700 text-white border-slate-700 shadow-sm'
                    : 'bg-white text-slate-500 border-slate-200 hover:border-rose-300'
                }`}
              >
                <div>{opt.label}</div>
                <div className={`text-[9px] font-medium mt-0.5 ${editForm.billingProfile === opt.value ? 'opacity-80' : 'text-slate-400'}`}>{opt.desc}</div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (field.type === 'select') {
      return (
        <div key={field.key}>
          <label className="block text-slate-500 font-bold mb-1">{field.label}</label>
          <select
            value={value}
            onChange={e => handleFieldChange(field.key, e.target.value)}
            className="w-full p-2.5 bg-white border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none cursor-pointer"
          >
            {field.options.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      );
    }

    if (field.type === 'textarea') {
      return (
        <div key={field.key} className="col-span-1 sm:col-span-2">
          <label className="block text-slate-500 font-bold mb-1">{field.label}</label>
          <textarea
            required={field.required}
            value={value}
            onChange={e => handleFieldChange(field.key, e.target.value)}
            rows="2"
            className="w-full p-2.5 bg-white border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none"
          />
        </div>
      );
    }

    return (
      <div key={field.key}>
        <label className="block text-slate-500 font-bold mb-1">{field.label}</label>
        <input
          type={field.type}
          required={field.required}
          value={value}
          onChange={e => handleFieldChange(field.key, e.target.value)}
          className="w-full p-2.5 bg-white border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none"
        />
      </div>
    );
  };

  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [dealerGstLookingUp, setDealerGstLookingUp] = useState(false);
  const [dealerGstStatus, setDealerGstStatus] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [zones, setZones] = useState([]);         // multi-zone array
  const [zoneInput, setZoneInput] = useState(''); // zone tag input buffer
  const [area, setArea] = useState('');
  const [phone, setPhone] = useState('');
  const [dealerType, setDealerType] = useState('RETAIL');
  const [dealerCategory, setDealerCategory] = useState('STARTER');
  const [initialDeposit, setInitialDeposit] = useState('');
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [categoryList, setCategoryList] = useState([]);
  const [pincodeSuggestions, setPincodeSuggestions] = useState([]);
  const [defaultMargin, setDefaultMargin] = useState(10);
  const [billingProfile, setBillingProfile] = useState('NORMAL');
  const [margins, setMargins] = useState([]);
  const [marginsLoading, setMarginsLoading] = useState(false);
  const [productsList, setProductsList] = useState([]);
  const [newMarginType, setNewMarginType] = useState('DEFAULT');
  const [newMarginStoreId, setNewMarginStoreId] = useState('');
  const [newMarginProductId, setNewMarginProductId] = useState('');
  const [newMarginCategoryId, setNewMarginCategoryId] = useState('');
  const [newMarginPercent, setNewMarginPercent] = useState('');
  const [newMarginSubmitting, setNewMarginSubmitting] = useState(false);
  const [newMarginError, setNewMarginError] = useState('');
  const [newMarginSuccess, setNewMarginSuccess] = useState('');
  const [viewMode, setViewMode] = useState('list');
  const [allStoresList, setAllStoresList] = useState([]);
  const [selectedStoreToAssign, setSelectedStoreToAssign] = useState('');
  const [storeAssignLoading, setStoreAssignLoading] = useState(false);

  // Check conflicts for registration modal
  useEffect(() => {
    if (zones.length === 0) {
      setZoneConflicts([]);
      return;
    }
    const checkConflicts = async () => {
      try {
        const queryParams = zones.map(z => `zones[]=${encodeURIComponent(z)}`).join('&');
        const res = await axios.get(`/dealers/zone-check?${queryParams}`);
        setZoneConflicts(res.data.conflicts || []);
      } catch (err) {
        console.error('Zone conflict check error:', err);
      }
    };
    const debounce = setTimeout(checkConflicts, 400);
    return () => clearTimeout(debounce);
  }, [zones]);

  // Check conflicts for edit modal
  useEffect(() => {
    const editZones = editForm.zones || [];
    if (editZones.length === 0) {
      setEditZoneConflicts([]);
      return;
    }
    const checkConflicts = async () => {
      try {
        const queryParams = editZones.map(z => `zones[]=${encodeURIComponent(z)}`).join('&');
        const res = await axios.get(`/dealers/zone-check?${queryParams}`);
        const otherConflicts = (res.data.conflicts || []).filter(c => c.dealerId !== dealerDetail?.id);
        setEditZoneConflicts(otherConflicts);
      } catch (err) {
        console.error('Zone conflict check error:', err);
      }
    };
    const debounce = setTimeout(checkConflicts, 400);
    return () => clearTimeout(debounce);
  }, [editForm.zones, dealerDetail]);

  const downloadAgreement = async (dealerId, companyName) => {
    if (downloadingAgreementType) return;
    setDownloadingAgreementType('appointment');
    try {
      const response = await axios.get(`/billing/agreement/${dealerId}`, { responseType: 'blob' });
      const contentType = response.headers['content-type'] || response.data?.type || '';
      const isHtml = contentType.includes('text/html');
      const ext = isHtml ? 'html' : 'pdf';
      const mime = isHtml ? 'text/html' : 'application/pdf';

      const file = new Blob([response.data], { type: mime });
      const fileURL = window.URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = fileURL;
      link.style.display = 'none';
      link.setAttribute('download', `Agreement_${(companyName || 'Dealer').replace(/\s+/g, '_')}.${ext}`);
      document.body.appendChild(link);
      link.click();

      setTimeout(() => {
        if (link && link.parentNode) {
          link.parentNode.removeChild(link);
        }
        window.URL.revokeObjectURL(fileURL);
      }, 350);
    } catch (err) {
      console.error('Failed to download agreement:', err);
      alert('Failed to download agreement. Please check server logs.');
    } finally {
      setDownloadingAgreementType('');
    }
  };

  const downloadClosureAgreement = async (dealerId, companyName) => {
    if (downloadingAgreementType) return;
    setDownloadingAgreementType('closure');
    try {
      const response = await axios.get(`/billing/closure-agreement/${dealerId}`, { responseType: 'blob' });
      const contentType = response.headers['content-type'] || response.data?.type || '';
      const isHtml = contentType.includes('text/html');
      const ext = isHtml ? 'html' : 'pdf';
      const mime = isHtml ? 'text/html' : 'application/pdf';

      const file = new Blob([response.data], { type: mime });
      const fileURL = window.URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = fileURL;
      link.style.display = 'none';
      link.setAttribute('download', `Closure_Agreement_${(companyName || 'Dealer').replace(/\s+/g, '_')}.${ext}`);
      document.body.appendChild(link);
      link.click();

      setTimeout(() => {
        if (link && link.parentNode) {
          link.parentNode.removeChild(link);
        }
        window.URL.revokeObjectURL(fileURL);
      }, 350);
    } catch (err) {
      console.error('Failed to download closure agreement:', err);
      alert('Failed to download closure agreement. Please check server logs.');
    } finally {
      setDownloadingAgreementType('');
    }
  };

  const handleOpenCloseModal = (dealer) => {
    setClosingDealer(dealer);
    setCloseForm({
      closureReason: 'Mutual Agreement of both Parties',
      customReason: '',
      effectiveDate: new Date().toISOString().split('T')[0],
      closureSettlementStatus: 'SETTLED',
      closureNotes: `Accounts reconciled for ${dealer.companyName}. Zero outstanding dues confirmed. Security deposit accounted for.`,
      deactivateUser: true
    });
    setCloseError('');
    setShowCloseModal(true);
  };

  const handleConfirmCloseRelationship = async (e) => {
    if (e) e.preventDefault();
    if (!closingDealer) return;
    setCloseLoading(true);
    setCloseError('');

    const reasonToSave = closeForm.closureReason === 'Other'
      ? (closeForm.customReason.trim() || 'Other / Special Circumstances')
      : closeForm.closureReason;

    try {
      const res = await axios.patch(`/dealers/${closingDealer.id}/close-relationship`, {
        closureReason: reasonToSave,
        closedAt: closeForm.effectiveDate,
        closureNotes: closeForm.closureNotes,
        closureSettlementStatus: closeForm.closureSettlementStatus,
        deactivateUser: closeForm.deactivateUser
      });

      setMessage({
        text: `Dealership relationship with "${closingDealer.companyName}" successfully closed.`,
        type: 'success'
      });

      setShowCloseModal(false);

      if (dealerDetail && dealerDetail.id === closingDealer.id) {
        setDealerDetail(res.data.data);
      }

      fetchDealers();
    } catch (err) {
      console.error('Failed to close relationship:', err);
      setCloseError(err.response?.data?.message || 'Failed to close dealer relationship.');
    } finally {
      setCloseLoading(false);
    }
  };

  const handleReopenRelationship = async (dealerId, companyName) => {
    const confirm = window.confirm(`Are you sure you want to reopen and restore the dealership relationship with "${companyName}"? This will restore their active status.`);
    if (!confirm) return;

    try {
      const res = await axios.patch(`/dealers/${dealerId}/reopen-relationship`);
      setMessage({
        text: `Dealership relationship for "${companyName}" restored to Active.`,
        type: 'success'
      });
      if (dealerDetail && dealerDetail.id === dealerId) {
        setDealerDetail(res.data.data);
      }
      fetchDealers();
    } catch (err) {
      console.error('Failed to reopen relationship:', err);
      alert(err.response?.data?.message || 'Failed to restore relationship.');
    }
  };

  const startEditing = () => {
    const initialForm = {};
    DEALER_FIELDS.forEach(field => {
      initialForm[field.key] = dealerDetail[field.key] ?? field.defaultValue ?? '';
    });
    // Special nested fields/arrays
    initialForm.name = dealerDetail.user?.name || '';
    initialForm.zones = dealerDetail.zones || [];
    initialForm.categories = dealerDetail.categories || [];
    setEditForm(initialForm);
    setEditZoneInput('');
    setEditError('');
    setIsEditingProfile(true);
    fetchCategories();
  };

  const handleUpdateDealer = async (e) => {
    e.preventDefault();
    setEditLoading(true);
    setEditError('');

    if (editZoneConflicts.length > 0) {
      const conflictMsg = editZoneConflicts.map(c => `- Zone "${c.zones.join(', ')}" is already assigned to active dealer "${c.companyName}"`).join('\n');
      const proceed = window.confirm(`⚠️ Warning: Zone Assignment Conflicts Detected!\n\n${conflictMsg}\n\nDo you still want to save these profile changes?`);
      if (!proceed) {
        setEditLoading(false);
        return;
      }
    }

    try {
      const payload = {
        name: editForm.name,
        zones: editForm.zones,
        categories: editForm.categories,
      };

      DEALER_FIELDS.forEach(field => {
        let val = editForm[field.key];
        if (field.type === 'number') {
          val = val !== '' && val !== null && val !== undefined ? parseFloat(val) : null;
        }
        payload[field.key] = val;
      });

      const res = await axios.put(`/dealers/${dealerDetail.id}`, payload);
      if (res.data.success) {
        setDealerDetail(res.data.data);
        setIsEditingProfile(false);
        fetchDealers(); // refresh main directory list
      } else {
        setEditError(res.data.message || 'Failed to update dealer');
      }
    } catch (err) {
      console.error(err);
      setEditError(err.response?.data?.message || 'Failed to update dealer details');
    } finally {
      setEditLoading(false);
    }
  };

  const addEditZone = (val) => {
    const trimmed = val.trim();
    if (trimmed && !(editForm.zones || []).includes(trimmed)) {
      setEditForm(prev => ({
        ...prev,
        zones: [...(prev.zones || []), trimmed]
      }));
    }
    setEditZoneInput('');
  };

  const removeEditZone = (z) => {
    setEditForm(prev => ({
      ...prev,
      zones: (prev.zones || []).filter(x => x !== z)
    }));
  };

  const toggleEditCategory = (id) => {
    setEditForm(prev => {
      const current = prev.categories || [];
      const updated = current.includes(id) ? current.filter(x => x !== id) : [...current, id];
      return {
        ...prev,
        categories: updated
      };
    });
  };

  const fetchDealerDetail = async (id) => {
    setDetailLoading(true);
    setSelectedDealerId(id);
    setShowDetailModal(true);
    setActiveTab('profile');
    try {
      const [res, storesRes] = await Promise.all([
        axios.get(`/dealers/${id}`),
        axios.get('/stores', { params: { limit: 500 } }).catch(() => ({ data: { data: [] } }))
      ]);
      setDealerDetail(res.data.data);
      setAllStoresList(storesRes.data?.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleAssignStoreToDealer = async () => {
    if (!selectedStoreToAssign || !dealerDetail?.id) return;
    setStoreAssignLoading(true);
    try {
      await axios.put(`/stores/${selectedStoreToAssign}`, { dealerId: dealerDetail.id });
      setSelectedStoreToAssign('');
      const [res, storesRes] = await Promise.all([
        axios.get(`/dealers/${dealerDetail.id}`),
        axios.get('/stores', { params: { limit: 500 } }).catch(() => ({ data: { data: [] } }))
      ]);
      setDealerDetail(res.data.data);
      setAllStoresList(storesRes.data?.data || []);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to assign store to dealer');
    } finally {
      setStoreAssignLoading(false);
    }
  };

  const handleUnassignStoreFromDealer = async (storeId) => {
    if (!dealerDetail?.id) return;
    setStoreAssignLoading(true);
    try {
      await axios.put(`/stores/${storeId}`, { dealerId: null });
      const [res, storesRes] = await Promise.all([
        axios.get(`/dealers/${dealerDetail.id}`),
        axios.get('/stores', { params: { limit: 500 } }).catch(() => ({ data: { data: [] } }))
      ]);
      setDealerDetail(res.data.data);
      setAllStoresList(storesRes.data?.data || []);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to unassign store');
    } finally {
      setStoreAssignLoading(false);
    }
  };



  useEffect(() => {
    fetchDealers();
  }, [search, statusFilter]);

  useEffect(() => {
    if (location.state?.dealerId) {
      fetchDealerDetail(location.state.dealerId);
    }
  }, [location.state]);

  const fetchCategories = async () => {
    try {
      const res = await axios.get('/products/categories');
      setCategoryList(res.data.data || []);
    } catch (err) {
      console.error('Failed to fetch categories', err);
    }
  };

  const openAddModal = () => {
    fetchCategories();
    setShowAddModal(true);
  };

  const fetchDealers = async () => {
    try {
      const params = { search, limit: 200 };
      if (statusFilter === 'CLOSED') {
        params.relationshipStatus = 'CLOSED';
      } else if (statusFilter) {
        params.status = statusFilter;
      }
      const res = await axios.get('/dealers', { params });
      setDealers(res.data.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchMargins = async () => {
    if (!dealerDetail?.id) return;
    setMarginsLoading(true);
    try {
      const res = await axios.get(`/margins?dealerId=${dealerDetail.id}`);
      if (res.data.success) {
        setMargins(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to fetch margins', err);
    } finally {
      setMarginsLoading(false);
    }
  };

  const fetchProducts = async () => {
    try {
      const res = await axios.get('/products', { params: { limit: 500 } });
      setProductsList(res.data.data || []);
    } catch (err) {
      console.error('Failed to fetch products', err);
    }
  };

  const handleDeleteMargin = async (id) => {
    if (!window.confirm('Are you sure you want to delete this margin rule?')) return;
    try {
      const res = await axios.delete(`/margins/${id}`);
      if (res.data.success) {
        fetchMargins();
      }
    } catch (err) {
      console.error('Failed to delete margin', err);
      alert(err.response?.data?.message || 'Failed to delete margin');
    }
  };

  const handleAddMargin = async (e) => {
    e.preventDefault();
    setNewMarginError('');
    setNewMarginSuccess('');
    setNewMarginSubmitting(true);

    try {
      const payload = {
        dealerId: dealerDetail.id,
        marginPercent: parseFloat(newMarginPercent),
        isDefault: newMarginType === 'DEFAULT'
      };

      if (newMarginType === 'STORE') {
        payload.storeId = newMarginStoreId;
      } else if (newMarginType === 'PRODUCT') {
        payload.productId = newMarginProductId;
      } else if (newMarginType === 'CATEGORY') {
        payload.categoryId = newMarginCategoryId;
      }

      const res = await axios.post('/margins', payload);
      if (res.data.success) {
        setNewMarginSuccess('Margin rule saved successfully!');
        setNewMarginPercent('');
        setNewMarginStoreId('');
        setNewMarginProductId('');
        setNewMarginCategoryId('');
        fetchMargins();
        setTimeout(() => setNewMarginSuccess(''), 2000);
      }
    } catch (err) {
      console.error('Failed to save margin', err);
      setNewMarginError(err.response?.data?.message || 'Failed to save margin rule');
    } finally {
      setNewMarginSubmitting(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'margins' && dealerDetail?.id) {
      fetchMargins();
      fetchProducts();
      fetchCategories();
    }
  }, [activeTab, dealerDetail]);

  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [registeredSummary, setRegisteredSummary] = useState(null);
  const [copiedField, setCopiedField] = useState(null);
  const [sendingCredsId, setSendingCredsId] = useState(null);

  const copyToClipboard = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard.writeText(String(text));
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSendCredentials = async (dealer, customPassword = '') => {
    const dealerName = dealer.companyName || dealer.name || 'this dealer';
    const targetEmail = dealer.user?.email || dealer.email || '';
    const targetPhone = dealer.phone || '';
    const confirmSend = window.confirm(`Send login User ID & Password to "${dealerName}" (${targetPhone || targetEmail}) via WhatsApp and Mail?`);
    if (!confirmSend) return;

    try {
      setSendingCredsId(dealer.id);
      const res = await axios.post(`/dealers/${dealer.id}/send-credentials`, {
        password: customPassword || undefined
      });
      if (res.data?.success) {
        setMessage({
          text: `✓ User ID and Password dispatched to ${dealerName} via WhatsApp & Mail!`,
          type: 'success'
        });
        if (res.data.data?.whatsappUrl) {
          window.open(res.data.data.whatsappUrl, '_blank');
        }
      }
    } catch (err) {
      console.error(err);
      setMessage({
        text: err.response?.data?.message || 'Failed to dispatch credentials',
        type: 'error'
      });
    } finally {
      setSendingCredsId(null);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess(false);
    setRegisteredSummary(null);
    setSubmitting(true);

    if (zoneConflicts.length > 0) {
      const conflictMsg = zoneConflicts.map(c => `- Zone "${c.zones.join(', ')}" is already assigned to active dealer "${c.companyName}"`).join('\n');
      const proceed = window.confirm(`⚠️ Warning: Zone Assignment Conflicts Detected!\n\n${conflictMsg}\n\nDo you still want to proceed with this registration?`);
      if (!proceed) {
        setSubmitting(false);
        return;
      }
    }

    try {
      const res = await axios.post('/auth/register-dealer', {
        email, password, name, companyName, gstNumber, address, city, state, pincode,
        zones,     // send zones array
        area, phone, dealerType, dealerCategory,
        initialDeposit: initialDeposit ? parseFloat(initialDeposit) : 0,
        categories: selectedCategories,
        defaultMargin: parseFloat(defaultMargin),
        billingProfile
      });
      
      setFormSuccess(true);
      if (res.data?.data) {
        setRegisteredSummary({
          ...res.data.data,
          password: password || 'Dealer@123'
        });
      }
      fetchDealers();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to register dealer. Please try again.';
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (id, status) => {
    try {
      await axios.patch(`/dealers/${id}/approve`, { status });
      fetchDealers();
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleActive = async (id, currentActive) => {
    try {
      await axios.patch(`/dealers/${id}/toggle-active`, { isActive: !currentActive });
      fetchDealers();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteDealer = async (id, companyName) => {
    if (!window.confirm(`⚠️ Are you sure you want to PERMANENTLY delete dealer profile "${companyName || 'this dealer'}" and its user account?\n\nThis action will remove all user login records, profile data, and configurations permanently.`)) {
      return;
    }
    try {
      const res = await axios.delete(`/dealers/${id}`);
      if (res.data.success) {
        setMessage({ text: res.data.message || 'Dealer profile and user account deleted successfully.', type: 'success' });
        setShowDetailModal(false);
        setDealerDetail(null);
        fetchDealers();
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'Failed to delete dealer profile');
    }
  };

  const resetForm = () => {
    setEmail(''); setPassword(''); setName(''); setCompanyName(''); setGstNumber('');
    setAddress(''); setCity(''); setState(''); setPincode(''); setZones([]); setZoneInput(''); setArea('');
    setPhone(''); setDealerType('RETAIL'); setDealerCategory('STARTER'); setInitialDeposit(''); setSelectedCategories([]);
    setDefaultMargin(10);
    setBillingProfile('NORMAL');
    setFormError(''); setFormSuccess(false); setSubmitting(false); setRegisteredSummary(null);
    setPincodeSuggestions([]);
    setShowMap(false);
    setShowEditMap(false);
  };

  const handlePincodeChange = async (val) => {
    setPincode(val);
    if (val.length === 6) {
      try {
        const res = await axios.get(`/dealers/pincode-lookup/${val}`);
        if (res.data.success) {
          const { district, state: st, suggestedZones } = res.data.data;
          setCity(district || '');
          setState(st || '');
          setPincodeSuggestions(suggestedZones || []);
        } else {
          setPincodeSuggestions([]);
        }
      } catch (err) {
        console.error('Failed pincode lookup', err);
        setPincodeSuggestions([]);
      }
    } else {
      setPincodeSuggestions([]);
    }
  };

  // Zone tag helpers
  const addZone = (val) => {
    const trimmed = val.trim();
    if (trimmed && !zones.includes(trimmed)) {
      setZones(prev => [...prev, trimmed]);
    }
    setZoneInput('');
  };

  const removeZone = (z) => setZones(prev => prev.filter(x => x !== z));

  const toggleCategory = (id) => {
    setSelectedCategories(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const displayedDealers = dealers.filter(d => {
    if (!mapZoneFilter) return true;
    return d.zones && d.zones.includes(mapZoneFilter);
  });

  return (
    <div className="space-y-3 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-slate-800 tracking-tight">Partner Dealers Directory</h2>
          <p className="text-slate-500 text-[11px] sm:text-xs">Tap any dealer to open their full profile &amp; assigned stores.</p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 sm:gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setShowDirectoryMap(!showDirectoryMap)}
            className={`inline-flex items-center justify-center gap-1 text-[11px] sm:text-xs font-bold px-2 sm:px-3 py-2 sm:py-2.5 rounded-xl border transition-all cursor-pointer ${
              showDirectoryMap
                ? 'bg-rose-50 border-rose-200 text-rose-700 font-black shadow-xs'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="sm:hidden truncate">{showDirectoryMap ? 'Hide' : 'Map'}</span>
            <span className="hidden sm:inline truncate">{showDirectoryMap ? 'Hide Map' : 'Map Filter'}</span>
          </button>

          <Link
            to="/admin/zone-map"
            className="inline-flex items-center justify-center gap-1 bg-white border border-slate-200 text-slate-700 hover:text-emerald-700 hover:border-emerald-200 hover:bg-emerald-50/50 text-[11px] sm:text-xs font-bold px-2 sm:px-3 py-2 sm:py-2.5 rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0" />
            <span className="sm:hidden truncate">Zones</span>
            <span className="hidden sm:inline truncate">Territory Zone Map</span>
          </Link>

          <Link
            to="/admin/agreement-templates"
            className="inline-flex items-center justify-center gap-1 bg-white border border-slate-200 text-slate-700 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50/50 text-[11px] sm:text-xs font-bold px-2 sm:px-3 py-2 sm:py-2.5 rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <FileSignature className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-500 shrink-0" />
            <span className="sm:hidden truncate">Agreements</span>
            <span className="hidden sm:inline truncate">Agreement Templates</span>
          </Link>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center justify-center gap-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] sm:text-xs font-bold px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl shadow-sm shadow-rose-200 transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="sm:hidden">Register</span>
            <span className="hidden sm:inline">Register Dealer</span>
          </button>
        </div>
      </div>

      {/* Porridge Mixes Partner Banner */}
      <div className="relative overflow-hidden rounded-xl sm:rounded-2xl border border-slate-200 bg-slate-950 shadow-sm">
        {/* Desktop Banner */}
        <div className="hidden sm:block relative h-44 md:h-48">
          <img
            src="/banners/porridge-mixes-desktop.png"
            alt="Mansara Porridge Mixes Range"
            className="w-full h-full object-cover object-right"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/60 to-transparent flex flex-col justify-center px-6 md:px-8 max-w-xl">
            <span className="inline-flex items-center gap-1.5 w-fit px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[10px] font-black uppercase tracking-wider mb-2">
              Dealer Distribution Showcase
            </span>
            <h3 className="text-lg md:text-2xl font-black text-white leading-tight">
              Porridge Mixes Collection
            </h3>
            <p className="text-xs text-slate-200 mt-1 line-clamp-2">
              Salt &amp; Pepper • Delicious • Black Rice Delight • Millet Magic • Classic
            </p>
          </div>
        </div>
        {/* Mobile Banner (compact uncropped panorama + slim title strip so dealer list shows immediately below) */}
        <div className="sm:hidden flex flex-col bg-slate-950">
          <div className="px-3 py-1.5 flex items-center justify-between gap-2 bg-gradient-to-r from-rose-950 to-slate-900">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[9px] font-black uppercase tracking-wider text-amber-300 shrink-0">Porridge Mixes</span>
              <span className="text-[10px] text-slate-300 truncate">• 5 Distributor SKUs</span>
            </div>
            <span className="text-[9px] font-bold text-amber-200 bg-white/10 px-2 py-0.5 rounded-full shrink-0">Range</span>
          </div>
          <div className="w-full aspect-[21/9] bg-slate-900 overflow-hidden">
            <img
              src="/banners/porridge-mixes-desktop.png"
              alt="Mansara Porridge Mixes Range"
              className="w-full h-full object-cover object-right"
            />
          </div>
        </div>
      </div>

      {showDirectoryMap && (
        <div className="bg-white border border-slate-150 p-6 rounded-2xl shadow-sm animate-fade-in space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <MapPin className="w-4.5 h-4.5 text-rose-600" />
              <span>Proximity Zone Filter</span>
            </h3>
            {mapZoneFilter && (
              <button
                type="button"
                onClick={() => setMapZoneFilter(null)}
                className="text-[10px] font-black text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-lg border border-rose-200 transition-all cursor-pointer"
              >
                ✕ Clear Filter ({mapZoneFilter})
              </button>
            )}
          </div>
          
          <ZoneSelectionMap
            selectedZones={mapZoneFilter ? [mapZoneFilter] : []}
            onToggleZone={(z) => setMapZoneFilter(mapZoneFilter === z ? null : z)}
            zoneConflicts={dealers.map(d => ({
              companyName: d.companyName,
              zones: d.zones || []
            }))}
          />
        </div>
      )}

      {/* Filter and search controls */}
      <div className="flex flex-col sm:flex-row gap-2 sm:gap-4 bg-white p-2.5 sm:p-4 border border-slate-150 rounded-xl sm:rounded-2xl shadow-sm">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 absolute left-3 sm:left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by company, dealer, phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 sm:pl-11 pr-3 sm:pr-4 py-1.5 sm:py-2 text-xs bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none transition-all"
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="flex-1 sm:flex-initial px-3 sm:px-4 py-1.5 sm:py-2 text-xs bg-slate-50 border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none transition-all font-semibold text-slate-600 cursor-pointer"
          >
            <option value="">All Status</option>
            <option value="PENDING">Pending Approval</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="CLOSED">Closed</option>
          </select>
          <div className="flex items-center bg-slate-100 p-0.5 sm:p-1 rounded-xl gap-0.5 sm:gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-rose-600 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                viewMode === 'grid' ? 'bg-white text-rose-600 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards</span>
            </button>
          </div>
        </div>
      </div>

      {message.text && (
        <div className={`px-4 py-3 rounded-xl text-xs font-semibold ${message.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-100' : 'bg-rose-50 text-rose-800 border border-rose-100'}`}>
          {message.text}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-rose-600"></div>
        </div>
      ) : viewMode === 'list' ? (
        <div className="bg-white border border-slate-150 rounded-2xl shadow-xs overflow-hidden">
          {displayedDealers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400 font-semibold">
              No dealers match your current search or filter.
            </div>
          ) : (
          <div className="divide-y divide-slate-100">
            {displayedDealers.map((dealer) => (
              <div
                key={dealer.id}
                onClick={() => fetchDealerDetail(dealer.id)}
                className="p-3.5 sm:px-5 sm:py-3.5 hover:bg-rose-50/40 active:bg-rose-50/70 transition-colors cursor-pointer flex items-center justify-between gap-3 group"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-slate-800 text-xs sm:text-sm truncate group-hover:text-rose-600 transition-colors">
                        {dealer.companyName}
                      </h3>
                      <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                        dealer.approvalStatus === 'APPROVED' ? 'bg-emerald-50 text-emerald-700' :
                        dealer.approvalStatus === 'REJECTED' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                      }`}>
                        {dealer.approvalStatus}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {dealer.user?.name || dealer.name ? `${dealer.user?.name || dealer.name} • ` : ''}{dealer.phone} • {dealer.city || dealer.address || 'No location'}{dealer.gstNumber ? ` • GST: ${dealer.gstNumber}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2.5 py-1 rounded-lg group-hover:bg-rose-600 group-hover:text-white transition-colors">
                    Profile →
                  </span>
                </div>
              </div>
            ))}
          </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {displayedDealers.map((dealer) => (
            <div 
              key={dealer.id} 
              onClick={() => fetchDealerDetail(dealer.id)}
              className="bg-white border border-slate-150 rounded-2xl shadow-xs p-4 sm:p-5 space-y-3.5 hover:shadow-md hover:border-rose-300 transition-all cursor-pointer relative overflow-hidden group"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-slate-800 flex items-center space-x-1.5">
                    <Building2 className="w-4 h-4 text-rose-600 shrink-0" />
                    <span className="truncate max-w-[190px] sm:max-w-[220px]">{dealer.companyName}</span>
                  </h3>
                  <p className="text-[10px] text-slate-400 font-medium">Type: {dealer.dealerType}</p>
                  {dealer.dealerCategory && (
                    <span className={`inline-block mt-1 text-[9px] font-black px-2 py-0.5 rounded-full ${
                      dealer.dealerCategory === 'SUPER' ? 'bg-purple-100 text-purple-700' :
                      dealer.dealerCategory === 'PREMIUM' ? 'bg-amber-100 text-amber-700' :
                      dealer.dealerCategory === 'GROWTH' ? 'bg-blue-100 text-blue-700' :
                      'bg-slate-100 text-slate-600'
                    }`}>
                      ⭐ {dealer.dealerCategory}
                    </span>
                  )}
                </div>
                
                {/* Status Badges */}
                <div className="flex flex-col items-end space-y-1 shrink-0">
                  <div className="flex items-center space-x-1">
                    <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                      dealer.approvalStatus === 'APPROVED' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' :
                      dealer.approvalStatus === 'REJECTED' ? 'bg-rose-50 text-rose-700 border border-rose-100' : 'bg-amber-50 text-amber-700 border border-amber-100'
                    }`}>
                      {dealer.approvalStatus}
                    </span>
                    {dealer.relationshipStatus === 'CLOSED' && (
                      <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                        Closed
                      </span>
                    )}
                  </div>
                  <span className={`text-[9px] font-semibold px-2 py-0.5 rounded-full ${
                    dealer.user?.isActive ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {dealer.user?.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>

              {/* Contacts */}
              <div className="space-y-1.5 border-y border-slate-100 py-2.5 text-xs text-slate-600">
                <p className="flex items-center space-x-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>GST: <strong className="text-slate-800">{dealer.gstNumber || 'N/A'}</strong></span>
                </p>
                <p className="flex items-center space-x-2">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{dealer.phone}</span>
                </p>
                <p className="flex items-center space-x-2">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{dealer.user?.email}</span>
                </p>
                <p className="flex items-center space-x-2">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{dealer.address}, {dealer.city}</span>
                </p>
              </div>

              {/* Action buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {dealer.approvalStatus === 'PENDING' && (
                  <div className="flex space-x-2">
                    <button
                      onClick={(e) => { e.stopPropagation(); handleApprove(dealer.id, 'APPROVED'); }}
                      className="inline-flex items-center space-x-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold px-2.5 py-1.5 rounded-lg border border-emerald-100"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Approve</span>
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); handleApprove(dealer.id, 'REJECTED'); }}
                      className="inline-flex items-center space-x-1 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold px-2.5 py-1.5 rounded-lg border border-rose-100"
                    >
                      <XCircle className="w-3 h-3" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
                
                {dealer.approvalStatus === 'APPROVED' && (
                  <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                    <button
                      onClick={(e) => { e.stopPropagation(); handleToggleActive(dealer.id, dealer.user?.isActive); }}
                      className={`inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-1.5 rounded-lg border ${
                        dealer.user?.isActive 
                          ? 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          : 'bg-rose-600 border-rose-600 text-white hover:bg-rose-700'
                      }`}
                    >
                      <Power className="w-3 h-3" />
                      <span>{dealer.user?.isActive ? 'Deactivate' : 'Activate'}</span>
                    </button>

                    {dealer.relationshipStatus === 'CLOSED' ? (
                      <button
                        onClick={(e) => { e.stopPropagation(); handleReopenRelationship(dealer.id, dealer.companyName); }}
                        className="inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                        title="Reopen / Restore Dealer Relationship"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reopen</span>
                      </button>
                    ) : (
                      <button
                        onClick={(e) => { e.stopPropagation(); handleOpenCloseModal(dealer); }}
                        className="inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
                        title="Close Dealer Relationship"
                      >
                        <UserX className="w-3 h-3 text-amber-600" />
                        <span>Close Rel</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={sendingCredsId === dealer.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSendCredentials(dealer);
                      }}
                      className="inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition cursor-pointer"
                      title="Send User ID & Password via WhatsApp and Mail"
                    >
                      <Send className="w-3 h-3 text-emerald-600" />
                      <span>{sendingCredsId === dealer.id ? 'Sending...' : 'Credentials'}</span>
                    </button>
                  </div>
                )}

                <div className="flex items-center space-x-2 ml-auto">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteDealer(dealer.id, dealer.companyName);
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg border border-transparent hover:border-rose-200 transition-all cursor-pointer"
                    title="Delete dealer profile & user"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[10px] font-bold text-rose-600 group-hover:underline flex items-center space-x-1">
                    <span>View Profile</span>
                    <span>→</span>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Dealer Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white max-w-2xl w-full rounded-2xl shadow-xl overflow-hidden animate-zoom-in my-auto sm:my-8 max-h-[94vh] sm:max-h-[90vh] flex flex-col">
            <div className="p-4 sm:p-6 border-b border-slate-100 flex justify-between items-center bg-rose-50">
              <div>
                <h3 className="font-black text-slate-800 text-sm uppercase tracking-wide">Register New Dealer Partner</h3>
                <p className="text-[10px] text-slate-400 mt-0.5">All fields marked * are required</p>
              </div>
              <button 
                onClick={() => { setShowAddModal(false); resetForm(); }} 
                className="text-slate-400 hover:text-slate-600 font-bold text-xs px-3 py-1.5 bg-white rounded-lg border border-slate-200 hover:bg-slate-50 transition-all cursor-pointer"
              >
                ✕ Close
              </button>
            </div>

            {/* Error Banner - shown prominently inside modal */}
            {formError && (
              <div className="mx-4 sm:mx-6 mt-4 px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start space-x-3">
                <div className="w-5 h-5 bg-rose-500 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                  <span className="text-white text-[10px] font-black">!</span>
                </div>
                <div>
                  <p className="text-rose-800 font-bold text-xs">Registration Failed</p>
                  <p className="text-rose-700 text-[11px] mt-0.5">{formError}</p>
                  {formError.toLowerCase().includes('email') && (
                    <p className="text-rose-600 text-[10px] mt-1 font-medium">💡 Tip: Use a different email address that hasn't been registered yet.</p>
                  )}
                </div>
              </div>
            )}

            {/* Success Banner */}
            {formSuccess && (
              <div className="mx-4 sm:mx-6 mt-4 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center space-x-3">
                <div className="w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center shrink-0">
                  <span className="text-white text-[10px] font-black">✓</span>
                </div>
                <p className="text-emerald-800 font-bold text-xs">Dealer registered successfully! Awaiting approval.</p>
              </div>
            )}
            
            {registeredSummary ? (
              <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 animate-fade-in text-xs overflow-y-auto flex-1">
                {/* Header Banner */}
                <div className="bg-emerald-50 border-2 border-emerald-200 p-4 sm:p-5 rounded-2xl flex items-start space-x-3.5 shadow-sm">
                  <div className="w-10 h-10 bg-emerald-600 text-white rounded-xl flex items-center justify-center font-bold text-base shrink-0 shadow-md">
                    ✓
                  </div>
                  <div className="flex-1">
                    <h4 className="font-black text-emerald-950 text-sm sm:text-base">
                      Dealer Registered & Credentials Dispatched!
                    </h4>
                    <p className="text-emerald-800 text-xs mt-1 leading-relaxed">
                      Login credentials have been generated and dispatched via WhatsApp to <strong>{registeredSummary.phone}</strong> and via Email to <strong>{registeredSummary.email}</strong>.
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-2.5">
                      <span className="inline-flex items-center space-x-1 bg-emerald-100 text-emerald-800 text-[10px] font-black px-2.5 py-1 rounded-lg">
                        <span>📲 WhatsApp:</span>
                        <span>{registeredSummary.whatsappNotificationSent ? 'Dispatched via Cloud API' : 'Direct Link Ready'}</span>
                      </span>
                      <span className="inline-flex items-center space-x-1 bg-indigo-100 text-indigo-800 text-[10px] font-black px-2.5 py-1 rounded-lg">
                        <span>✉️ Mail:</span>
                        <span>{registeredSummary.emailSimulated ? 'Queued (Dev Simulation)' : 'Dispatched'}</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Prominent Login Credentials Card */}
                <div className="bg-gradient-to-br from-rose-50 via-white to-amber-50/40 border-2 border-rose-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-rose-100 pb-2.5">
                    <h5 className="font-black text-rose-950 text-xs sm:text-sm uppercase tracking-wider flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-rose-600" />
                      <span>Official Dealer Login Credentials</span>
                    </h5>
                    <span className="bg-rose-100 text-rose-800 font-black text-[10px] px-2.5 py-0.5 rounded-full">
                      🔑 Share with Partner
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* User ID */}
                    <div className="p-3.5 bg-white border border-rose-100 rounded-xl shadow-2xs space-y-1.5 relative group">
                      <span className="text-slate-400 font-bold block text-[10px] uppercase tracking-wider">
                        User ID / Login ID
                      </span>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-black text-slate-900 text-sm select-all truncate">
                          {registeredSummary.userId || registeredSummary.email}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(registeredSummary.userId || registeredSummary.email, 'userId')}
                          className="p-1.5 hover:bg-rose-50 text-rose-600 rounded-lg transition-colors cursor-pointer shrink-0"
                          title="Copy User ID"
                        >
                          {copiedField === 'userId' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Password */}
                    <div className="p-3.5 bg-white border border-rose-100 rounded-xl shadow-2xs space-y-1.5 relative group">
                      <span className="text-slate-400 font-bold block text-[10px] uppercase tracking-wider">
                        Login Password
                      </span>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-black text-rose-600 text-sm select-all">
                          {registeredSummary.password}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(registeredSummary.password, 'password')}
                          className="p-1.5 hover:bg-rose-50 text-rose-600 rounded-lg transition-colors cursor-pointer shrink-0"
                          title="Copy Password"
                        >
                          {copiedField === 'password' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Login Portal URL */}
                    <div className="p-3.5 bg-white border border-rose-100 rounded-xl shadow-2xs space-y-1.5 sm:col-span-2">
                      <span className="text-slate-400 font-bold block text-[10px] uppercase tracking-wider">
                        Portal Login URL
                      </span>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-slate-700 text-xs truncate">
                          {window.location.origin}/login
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(`${window.location.origin}/login`, 'url')}
                          className="p-1.5 hover:bg-rose-50 text-rose-600 rounded-lg transition-colors cursor-pointer shrink-0"
                          title="Copy Portal URL"
                        >
                          {copiedField === 'url' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Additional Registered Details */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
                  <h5 className="font-black text-slate-800 text-xs uppercase tracking-wider flex items-center gap-2 border-b border-slate-200 pb-2">
                    <Building2 className="w-4 h-4 text-slate-500" />
                    <span>Registered Business Information</span>
                  </h5>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-slate-700">
                    <div className="p-2.5 bg-white border border-slate-200 rounded-xl space-y-0.5">
                      <span className="text-slate-400 font-bold block text-[9px] uppercase">Company</span>
                      <span className="font-bold text-slate-800 truncate block text-[11px]">{registeredSummary.companyName}</span>
                    </div>

                    <div className="p-2.5 bg-white border border-slate-200 rounded-xl space-y-0.5">
                      <span className="text-slate-400 font-bold block text-[9px] uppercase">Contact Person</span>
                      <span className="font-bold text-slate-800 truncate block text-[11px]">{registeredSummary.name}</span>
                    </div>

                    <div className="p-2.5 bg-white border border-slate-200 rounded-xl space-y-0.5">
                      <span className="text-slate-400 font-bold block text-[9px] uppercase">Phone</span>
                      <span className="font-bold text-slate-800 truncate block text-[11px]">{registeredSummary.phone || 'N/A'}</span>
                    </div>

                    <div className="p-2.5 bg-white border border-slate-200 rounded-xl space-y-0.5">
                      <span className="text-slate-400 font-bold block text-[9px] uppercase">Tier & Margin</span>
                      <span className="font-black text-purple-700 truncate block text-[11px]">
                        {registeredSummary.dealerCategory || 'STARTER'} ({registeredSummary.defaultMargin || 10}%)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions Bar */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    {registeredSummary.phone && (
                      <a
                        href={registeredSummary.whatsappUrl || `https://wa.me/91${registeredSummary.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(`🎉 *Welcome to Mansara Foods B2B Portal!*\nHello ${registeredSummary.name}, your dealer partner account for ${registeredSummary.companyName} has been registered.\n\n🔑 *Your Login Credentials:*\n• *User ID / Login ID:* ${registeredSummary.userId || registeredSummary.email}\n• *Password:* ${registeredSummary.password}\n• *Portal Login URL:* ${window.location.origin}/login\n\nStatus: ${registeredSummary.approvalStatus || 'PENDING'}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 sm:flex-none px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center space-x-2 shadow-md"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>📲 Open WhatsApp (Send Credentials)</span>
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const fullText = `🎉 *Mansara Foods - Dealer Account Credentials*\nCompany: ${registeredSummary.companyName}\nContact: ${registeredSummary.name}\n\n🔑 *Login Credentials:*\n• User ID / Login ID: ${registeredSummary.userId || registeredSummary.email}\n• Password: ${registeredSummary.password}\n• Login Portal: ${window.location.origin}/login\n\nPhone: ${registeredSummary.phone}\nTier: ${registeredSummary.dealerCategory || 'STARTER'} (${registeredSummary.defaultMargin || 10}% margin)`;
                        copyToClipboard(fullText, 'full');
                        alert('✓ Full credentials & login details copied to clipboard!');
                      }}
                      className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl text-xs transition cursor-pointer flex items-center space-x-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Full Details</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowAddModal(false);
                      resetForm();
                    }}
                    className="w-full sm:w-auto px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs shadow-md transition cursor-pointer"
                  >
                    Done & Return to Directory
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRegister} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Company / Firm Name *</label>
                    <input type="text" required value={companyName} onChange={e => setCompanyName(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">GST Number (optional)</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={15}
                        value={gstNumber}
                        onChange={e => {
                          setGstNumber(e.target.value.toUpperCase());
                          if (dealerGstStatus) setDealerGstStatus('');
                        }}
                        placeholder="e.g. 33AABCU9603R1ZM"
                        className="flex-1 p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none font-mono"
                      />
                      <button
                        type="button"
                        disabled={!isValidGstin(gstNumber) || dealerGstLookingUp}
                        onClick={async () => {
                          setDealerGstLookingUp(true);
                          setDealerGstStatus('');
                          const r = await lookupGstinDetails(gstNumber, { storeName: companyName, city });
                          setDealerGstLookingUp(false);
                          if (!r.ok) {
                            setDealerGstStatus(r.error);
                            return;
                          }
                          const d = r.data;
                          if (!companyName.trim() && (d.tradeName || d.legalName)) setCompanyName(d.tradeName || d.legalName);
                          if (d.gstAddress) setAddress(d.gstAddress);
                          if (d.gstCity) setCity(d.gstCity);
                          if (d.gstState || d.state) setState(d.gstState || d.state);
                          if (d.gstPincode) setPincode(d.gstPincode);
                          setDealerGstStatus(
                            d.gstAddress
                              ? `Fetched${d.tradeName || d.legalName ? ` ${d.tradeName || d.legalName}` : ''} (${d.gstStatus || d.state})`
                              : `Verified${d.tradeName || d.legalName ? ` ${d.tradeName || d.legalName}` : ''} (${d.state})`
                          );
                        }}
                        className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-400 text-slate-950 font-black text-[11px] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {dealerGstLookingUp ? 'Finding...' : 'Find GST Addr'}
                      </button>
                    </div>
                    {dealerGstStatus && (
                      <p className="text-[10px] font-semibold text-amber-700 mt-1">{dealerGstStatus}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Dealer Name *</label>
                    <input type="text" required value={name} onChange={e => setName(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Phone Number *</label>
                    <input type="text" required value={phone} onChange={e => setPhone(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Email ID *</label>
                    <input 
                      type="email" 
                      required 
                      autoComplete="off" 
                      value={email} 
                      onChange={e => { setEmail(e.target.value); if (formError) setFormError(''); }} 
                      className={`w-full p-2.5 bg-slate-50 border focus:bg-white rounded-xl focus:outline-none transition-all ${
                        formError && formError.toLowerCase().includes('email') 
                          ? 'border-rose-400 bg-rose-50/30 focus:border-rose-500' 
                          : 'border-slate-200 focus:border-rose-500'
                      }`}
                      placeholder="dealer@example.com"
                    />
                    {formError && formError.toLowerCase().includes('email') && (
                      <p className="text-rose-600 text-[10px] mt-1 font-semibold">⚠ This email is already taken</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Password *</label>
                    <input type="password" required autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" placeholder="Min. 6 characters" />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Dealer Type</label>
                    <select value={dealerType} onChange={e => setDealerType(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none cursor-pointer">
                      <option value="RETAIL">Retail</option>
                      <option value="WHOLESALE">Wholesale</option>
                      <option value="DISTRIBUTOR">Distributor</option>
                      <option value="SUPER_DISTRIBUTOR">Super Distributor</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Dealer Tier / Category *</label>
                    <div className="grid grid-cols-2 gap-2 mt-1">
                      {['STARTER', 'GROWTH', 'PREMIUM', 'SUPER'].map(tier => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setDealerCategory(tier)}
                          className={`py-2 rounded-xl text-[11px] font-black border transition-all ${
                            dealerCategory === tier
                              ? tier === 'SUPER' ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                                : tier === 'PREMIUM' ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                                : tier === 'GROWTH' ? 'bg-blue-500 text-white border-blue-500 shadow-sm'
                                : 'bg-slate-600 text-white border-slate-600 shadow-sm'
                              : 'bg-white text-slate-500 border-slate-200 hover:border-rose-300'
                          }`}
                        >
                          {tier === 'SUPER' ? '⭐ SUPER' : tier === 'PREMIUM' ? '🥇 PREMIUM' : tier === 'GROWTH' ? '📈 GROWTH' : '🌱 STARTER'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1 flex items-center space-x-1">
                      <IndianRupee className="w-3 h-3" />
                      <span>Initial Deposit (₹)</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={initialDeposit}
                      onChange={e => setInitialDeposit(e.target.value)}
                      placeholder="e.g. 5000"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Default Margin (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={defaultMargin}
                      onChange={e => setDefaultMargin(e.target.value)}
                      placeholder="e.g. 10"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-2">Billing Profile</label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { value: 'NORMAL', label: '📄 Normal', desc: 'Invoice on delivery' },
                        { value: 'ADVANCE', label: '⚡ Advance', desc: 'Payment before dispatch' }
                      ].map(opt => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setBillingProfile(opt.value)}
                          className={`py-2.5 px-3 rounded-xl text-[11px] font-black border transition-all text-left ${
                            billingProfile === opt.value
                              ? opt.value === 'ADVANCE'
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                : 'bg-slate-700 text-white border-slate-700 shadow-sm'
                              : 'bg-white text-slate-500 border-slate-200 hover:border-rose-300'
                          }`}
                        >
                          <div>{opt.label}</div>
                          <div className={`text-[9px] font-medium mt-0.5 ${billingProfile === opt.value ? 'opacity-80' : 'text-slate-400'}`}>{opt.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Zones Tag Builder */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-slate-500 font-bold">Zones / Territories (add multiple)</label>
                    <button
                      type="button"
                      onClick={() => setShowMap(!showMap)}
                      className="text-[10px] font-bold text-rose-600 hover:text-rose-700 bg-rose-50 border border-rose-100 hover:bg-rose-100 px-2.5 py-1.5 rounded-xl transition-all"
                    >
                      {showMap ? '🗺️ Hide Interactive Map' : '🗺️ Use Interactive Map'}
                    </button>
                  </div>

                  {showMap && (
                    <div className="mb-3 animate-fade-in">
                      <ZoneSelectionMap
                        selectedZones={zones}
                        onToggleZone={z => zones.includes(z) ? removeZone(z) : addZone(z)}
                        zoneConflicts={zoneConflicts}
                        isGrowthPartner={dealerCategory === 'GROWTH'}
                      />
                    </div>
                  )}

                  <div className="border border-slate-200 rounded-xl bg-slate-50 p-2.5 min-h-[42px] flex flex-wrap gap-1.5 items-center focus-within:border-rose-500 focus-within:bg-white transition-all">
                    {zones.map(z => (
                      <span key={z} className="inline-flex items-center space-x-1 bg-rose-100 text-rose-700 font-bold text-[10px] px-2.5 py-1 rounded-lg">
                        <span>{z}</span>
                        <button type="button" onClick={() => removeZone(z)} className="text-rose-500 hover:text-rose-700 ml-0.5">
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      value={zoneInput}
                      onChange={e => setZoneInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addZone(zoneInput); }
                      }}
                      onBlur={() => { if (zoneInput.trim()) addZone(zoneInput); }}
                      placeholder={zones.length === 0 ? 'Type zone name, press Enter or comma to add...' : 'Add another zone...'}
                      className="flex-1 min-w-[140px] bg-transparent text-xs focus:outline-none text-slate-700 placeholder-slate-400"
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">e.g. North, South, East · Press Enter or comma to add each zone</p>
                </div>

                {zoneConflicts.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 text-amber-800 p-3 rounded-xl space-y-1">
                    <p className="font-bold text-[10px] flex items-center gap-1">
                      <span>⚠️ Warning: Zone Assignment Conflict</span>
                    </p>
                    <ul className="list-disc pl-4 text-[10px]">
                      {zoneConflicts.map((c, idx) => (
                        <li key={idx}>
                          Zone <strong>{c.zones.join(', ')}</strong> is already assigned to active dealer <strong>{c.companyName}</strong>.
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {pincodeSuggestions.length > 0 && (
                  <div className="bg-rose-50/20 border border-rose-100/50 p-3.5 rounded-xl space-y-2">
                    <span className="block text-[10px] font-black uppercase text-rose-600 tracking-wider">Quick Add Suggested Zones:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {pincodeSuggestions.map(sz => {
                        const isAdded = zones.includes(sz);
                        return (
                          <button
                            key={sz}
                            type="button"
                            disabled={isAdded}
                            onClick={() => addZone(sz)}
                            className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border transition-all ${
                              isAdded
                                ? 'bg-slate-200 text-slate-400 border-slate-200 cursor-not-allowed'
                                : 'bg-white text-rose-600 border-slate-200 hover:border-rose-300 hover:bg-rose-50/50 cursor-pointer'
                            }`}
                          >
                            + {sz}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Category Multi-select */}
                <div>
                  <label className="block text-slate-500 font-bold mb-2">Dealer Categories (select applicable)</label>
                  {categoryList.length === 0 ? (
                    <p className="text-slate-400 text-[11px] italic">No categories found. Create categories in the Products section first.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {categoryList.map(cat => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => toggleCategory(cat.id)}
                          className={`text-[11px] font-bold px-3 py-1.5 rounded-lg border transition-all ${
                            selectedCategories.includes(cat.id)
                              ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-rose-400 hover:text-rose-600'
                          }`}
                        >
                          {selectedCategories.includes(cat.id) && '✓ '}{cat.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-slate-500 font-bold mb-1">Street Address *</label>
                  <textarea required value={address} onChange={e => setAddress(e.target.value)} rows="2" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"></textarea>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">City</label>
                    <input type="text" value={city} onChange={e => setCity(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">State</label>
                    <input type="text" value={state} onChange={e => setState(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Pincode</label>
                    <input type="text" value={pincode} onChange={e => handlePincodeChange(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                </div>

                <div className="pt-4">
                  <button 
                    type="submit" 
                    disabled={submitting || formSuccess}
                    className="w-full bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl shadow-lg transition-all text-xs flex items-center justify-center space-x-2"
                  >
                    {submitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Registering & Sending Message...</span>
                      </>
                    ) : (
                      <span>Register Partner Account & Send Message</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Dealer Detail Profile Modal */}
      {showDetailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white max-w-4xl w-full rounded-2xl shadow-xl overflow-hidden animate-zoom-in my-auto sm:my-8 max-h-[94vh] sm:max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="p-3.5 sm:p-5 border-b border-slate-100 flex justify-between items-start bg-slate-50 gap-2 shrink-0">
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-rose-600 shrink-0" />
                  <h3 className="font-black text-slate-800 text-sm sm:text-lg tracking-tight truncate max-w-[210px] sm:max-w-none">
                    {dealerDetail ? dealerDetail.companyName : 'Loading Dealer details...'}
                  </h3>
                  {dealerDetail && (
                    <div className="flex items-center gap-1.5">
                      {dealerDetail.approvalStatus && (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          dealerDetail.approvalStatus === 'APPROVED' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' :
                          dealerDetail.approvalStatus === 'REJECTED' ? 'bg-rose-50 text-rose-700 border border-rose-100' : 
                          'bg-amber-50 text-amber-700 border border-amber-100'
                        }`}>
                          {dealerDetail.approvalStatus}
                        </span>
                      )}
                      {dealerDetail.relationshipStatus === 'CLOSED' && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                          CLOSED
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {dealerDetail && (
                  <div className="text-[11px] text-slate-500 font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>Type: <strong className="text-slate-700">{dealerDetail.dealerType || 'DISTRIBUTOR'}</strong></span>
                    <span className="text-slate-300">•</span>
                    <span>Zone: <strong className="text-slate-700">{dealerDetail.zone || 'Unassigned'}</strong></span>
                    <span className="text-slate-300">•</span>
                    <span>Account: <strong className={dealerDetail.user ? (dealerDetail.user.isActive ? 'text-emerald-600' : 'text-rose-600') : 'text-slate-500'}>
                      {dealerDetail.user ? (dealerDetail.user.isActive ? 'Active' : 'Inactive') : 'No Login'}
                    </strong></span>
                    {dealerDetail.relationshipStatus === 'CLOSED' && (
                      <>
                        <span className="text-slate-300">•</span>
                        <span>Relationship: <strong className="text-rose-600 font-bold">Closed</strong></span>
                      </>
                    )}
                  </div>
                )}
              </div>
              <button 
                onClick={() => { 
                  setShowDetailModal(false); 
                  setDealerDetail(null); 
                  setPwNew(''); 
                  setPwConfirm(''); 
                  setPwMessage({ text: '', type: '' }); 
                  setIsEditingProfile(false);
                  setEditError('');
                }}
                className="text-slate-400 hover:text-slate-600 p-1.5 hover:bg-slate-200/60 rounded-xl transition-colors shrink-0 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {detailLoading ? (
              <div className="flex-1 flex flex-col items-center justify-center p-12 space-y-4">
                <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-rose-600"></div>
                <p className="text-slate-500 text-xs font-semibold">Fetching complete profile...</p>
              </div>
            ) : dealerDetail ? (
              <>
                {/* Modal Tabs Bar */}
                <div className="flex border-b border-slate-100 bg-white px-2 sm:px-6 overflow-x-auto no-scrollbar scroll-smooth gap-1 shrink-0">
                  <button
                    onClick={() => setActiveTab('profile')}
                    className={`flex items-center space-x-1.5 px-3.5 py-2.5 sm:py-3 text-xs font-bold border-b-2 -mb-px transition-all shrink-0 cursor-pointer ${
                      activeTab === 'profile'
                        ? 'border-rose-600 text-rose-600'
                        : 'border-transparent text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <User className="w-4 h-4 shrink-0" />
                    <span>Profile</span>
                  </button>
                  <button
                    onClick={() => setActiveTab('stores')}
                    className={`flex items-center space-x-1.5 px-3.5 py-2.5 sm:py-3 text-xs font-bold border-b-2 -mb-px transition-all shrink-0 cursor-pointer ${
                      activeTab === 'stores'
                        ? 'border-rose-600 text-rose-600'
                        : 'border-transparent text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <Store className="w-4 h-4 shrink-0" />
                    <span>Stores ({dealerDetail.stores?.length || 0})</span>
                  </button>
                  <button
                    onClick={() => setActiveTab('inventory')}
                    className={`flex items-center space-x-1.5 px-3.5 py-2.5 sm:py-3 text-xs font-bold border-b-2 -mb-px transition-all shrink-0 cursor-pointer ${
                      activeTab === 'inventory'
                        ? 'border-rose-600 text-rose-600'
                        : 'border-transparent text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <Package className="w-4 h-4 shrink-0" />
                    <span>Inventory ({dealerDetail.inventory?.length || 0})</span>
                  </button>
                  <button
                    onClick={() => setActiveTab('margins')}
                    className={`flex items-center space-x-1.5 px-3.5 py-2.5 sm:py-3 text-xs font-bold border-b-2 -mb-px transition-all shrink-0 cursor-pointer ${
                      activeTab === 'margins'
                        ? 'border-rose-600 text-rose-600'
                        : 'border-transparent text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <Tag className="w-4 h-4 shrink-0" />
                    <span>Margins</span>
                  </button>
                </div>

                {/* Modal Body Content */}
                <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-3 sm:space-y-5">
                  
                  {/* Tab 1: Profile Info */}
                  {activeTab === 'profile' && (
                    <div className="space-y-6 text-xs animate-fade-in">
                      {isEditingProfile ? (
                        <form onSubmit={handleUpdateDealer} className="space-y-4 bg-slate-50 border border-slate-200/60 rounded-xl p-5">
                          <h4 className="font-black text-slate-800 text-xs flex items-center space-x-2 border-b border-slate-200/60 pb-2">
                            <Building2 className="w-4 h-4 text-rose-600" />
                            <span>EDIT DEALER PROFILE DETAILS</span>
                          </h4>

                          {editError && (
                            <div className="px-4 py-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg font-semibold mb-2">
                              {editError}
                            </div>
                          )}

                          {/* Dynamic fields layout */}
                          <div className="space-y-4">
                            {/* Group 1: Primary Identity & Contact */}
                            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                              <h5 className="font-black text-slate-700 text-[10px] uppercase tracking-wider border-b border-slate-100 pb-1.5 flex items-center space-x-1.5">
                                <User className="w-3.5 h-3.5 text-rose-600" />
                                <span>Primary Contact & Company</span>
                              </h5>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                  <label className="block text-slate-500 font-bold mb-1">Dealer Contact Name *</label>
                                  <input
                                    type="text"
                                    required
                                    value={editForm.name || ''}
                                    onChange={e => handleFieldChange('name', e.target.value)}
                                    className="w-full p-2.5 bg-white border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none"
                                  />
                                </div>
                                {DEALER_FIELDS.filter(f => f.section === 'contact').map(field => renderEditField(field))}
                              </div>
                            </div>

                            {/* Group 2: Office & Billing Location */}
                            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                              <h5 className="font-black text-slate-700 text-[10px] uppercase tracking-wider border-b border-slate-100 pb-1.5 flex items-center space-x-1.5">
                                <MapPin className="w-3.5 h-3.5 text-rose-600" />
                                <span>Office / Billing Address</span>
                              </h5>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {DEALER_FIELDS.filter(f => f.section === 'address').map(field => renderEditField(field))}
                              </div>

                              {/* Zones Tag Builder */}
                              <div>
                                <div className="flex items-center justify-between mb-2">
                                  <label className="block text-slate-500 font-bold">Zones / Territories (add multiple)</label>
                                  <button
                                    type="button"
                                    onClick={() => setShowEditMap(!showEditMap)}
                                    className="text-[10px] font-bold text-rose-600 hover:text-rose-700 bg-rose-50 border border-rose-100 hover:bg-rose-100 px-2.5 py-1.5 rounded-xl transition-all"
                                  >
                                    {showEditMap ? '🗺️ Hide Interactive Map' : '🗺️ Use Interactive Map'}
                                  </button>
                                </div>

                                {showEditMap && (
                                  <div className="mb-3 animate-fade-in">
                                    <ZoneSelectionMap
                                      selectedZones={editForm.zones || []}
                                      onToggleZone={z => (editForm.zones || []).includes(z) ? removeEditZone(z) : addEditZone(z)}
                                      zoneConflicts={editZoneConflicts}
                                      isGrowthPartner={editForm.dealerCategory === 'GROWTH'}
                                    />
                                  </div>
                                )}

                                <div className="border border-slate-200 rounded-xl bg-white p-2.5 min-h-[42px] flex flex-wrap gap-1.5 items-center focus-within:border-rose-500 transition-all">
                                  {(editForm.zones || []).map(z => (
                                    <span key={z} className="inline-flex items-center space-x-1 bg-rose-100 text-rose-700 font-bold text-[10px] px-2.5 py-1 rounded-lg">
                                      <span>{z}</span>
                                      <button type="button" onClick={() => removeEditZone(z)} className="text-rose-500 hover:text-rose-700 ml-0.5">
                                        <X className="w-2.5 h-2.5" />
                                      </button>
                                    </span>
                                  ))}
                                  <input
                                    type="text"
                                    value={editZoneInput}
                                    onChange={e => setEditZoneInput(e.target.value)}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addEditZone(editZoneInput); }
                                    }}
                                    onBlur={() => { if (editZoneInput.trim()) addEditZone(editZoneInput); }}
                                    placeholder={(editForm.zones || []).length === 0 ? "Type zone name, press Enter..." : "Add zone..."}
                                    className="flex-1 min-w-[140px] bg-transparent text-xs focus:outline-none text-slate-700 placeholder-slate-400"
                                  />
                                </div>
                              </div>

                              {editZoneConflicts.length > 0 && (
                                <div className="bg-amber-50 border border-amber-200 text-amber-800 p-3 rounded-xl space-y-1">
                                  <p className="font-bold text-[10px] flex items-center gap-1">
                                    <span>⚠️ Warning: Zone Assignment Conflict</span>
                                  </p>
                                  <ul className="list-disc pl-4 text-[10px]">
                                    {editZoneConflicts.map((c, idx) => (
                                      <li key={idx}>
                                        Zone <strong>{c.zones.join(', ')}</strong> is already assigned to active dealer <strong>{c.companyName}</strong>.
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>

                            {/* Group 3: Financial & Dealer Configuration */}
                            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                              <h5 className="font-black text-slate-700 text-[10px] uppercase tracking-wider border-b border-slate-100 pb-1.5 flex items-center space-x-1.5">
                                <CreditCard className="w-3.5 h-3.5 text-rose-600" />
                                <span>Financial & Margin Config</span>
                              </h5>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {DEALER_FIELDS.filter(f => f.section === 'financial').map(field => renderEditField(field))}
                              </div>

                              {/* Category Multi-select */}
                              <div>
                                <label className="block text-slate-500 font-bold mb-2">Dealer Product Categories</label>
                                <div className="flex flex-wrap gap-2">
                                  {categoryList.map(cat => {
                                    const isSelected = (editForm.categories || []).includes(cat.id);
                                    return (
                                      <button
                                        key={cat.id}
                                        type="button"
                                        onClick={() => toggleEditCategory(cat.id)}
                                        className={`text-[11px] font-bold px-3 py-1.5 rounded-lg border transition-all ${
                                          isSelected
                                            ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                            : 'bg-white text-slate-600 border-slate-200 hover:border-rose-400 hover:text-rose-600'
                                        }`}
                                      >
                                        {isSelected && '✓ '}{cat.name}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>

                            {/* Group 4: Administrative Notes */}
                            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                              <h5 className="font-black text-slate-700 text-[10px] uppercase tracking-wider border-b border-slate-100 pb-1.5 flex items-center space-x-1.5">
                                <FileText className="w-3.5 h-3.5 text-rose-600" />
                                <span>Remarks & Notes</span>
                              </h5>
                              <div className="grid grid-cols-1">
                                {DEALER_FIELDS.filter(f => f.section === 'notes').map(field => renderEditField(field))}
                              </div>
                            </div>
                          </div>

                          <div className="flex space-x-3 pt-4">
                            <button
                              type="submit"
                              disabled={editLoading}
                              className="flex-1 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 text-white font-bold py-2.5 rounded-xl transition-all shadow-md flex items-center justify-center space-x-2"
                            >
                              {editLoading ? 'Saving...' : 'Save Changes'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsEditingProfile(false)}
                              className="px-6 bg-white border border-slate-250 hover:bg-slate-50 text-slate-700 font-bold py-2.5 rounded-xl transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          {dealerDetail.relationshipStatus === 'CLOSED' && (
                            <div className="bg-rose-50 border-2 border-rose-200 rounded-2xl p-4 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs animate-fade-in">
                              <div className="flex items-start space-x-3">
                                <div className="w-9 h-9 bg-rose-600 text-white rounded-xl flex items-center justify-center font-bold text-sm shrink-0 shadow-sm mt-0.5">
                                  ⚠️
                                </div>
                                <div>
                                  <div className="flex items-center space-x-2">
                                    <h4 className="font-black text-rose-950 text-xs uppercase tracking-wider">
                                      Dealership Relationship Closed
                                    </h4>
                                    <span className="text-[10px] bg-rose-200 text-rose-900 px-2 py-0.5 rounded-full font-bold">
                                      {dealerDetail.closureAgreementNumber || 'TERMINATED'}
                                    </span>
                                  </div>
                                  <p className="text-rose-800 text-[11px] mt-1">
                                    Effective Date: <strong>{new Date(dealerDetail.closedAt || dealerDetail.updatedAt).toLocaleDateString()}</strong> &bull; Reason: <strong>{dealerDetail.closureReason || 'Mutual Agreement'}</strong> &bull; Settlement: <strong>{dealerDetail.closureSettlementStatus || 'Settled'}</strong>
                                  </p>
                                  {dealerDetail.closureNotes && (
                                    <p className="text-slate-600 text-[10px] mt-1 bg-white/80 p-2 rounded-lg border border-rose-100">
                                      {dealerDetail.closureNotes}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={!!downloadingAgreementType}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  downloadClosureAgreement(dealerDetail.id, dealerDetail.companyName);
                                }}
                                className="bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1.5 shrink-0 shadow-sm cursor-pointer transition-all self-start sm:self-auto"
                              >
                                {downloadingAgreementType === 'closure' ? (
                                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                ) : (
                                  <FileX2 className="w-3.5 h-3.5" />
                                )}
                                <span>{downloadingAgreementType === 'closure' ? 'Downloading...' : 'Download Closer Agreement'}</span>
                              </button>
                            </div>
                          )}

                          {/* Safe Primary Actions at Top (Compact) */}
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                              <button
                                type="button"
                                onClick={startEditing}
                                className="justify-center bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl shadow-xs text-[11px] sm:text-xs flex items-center gap-1.5 cursor-pointer transition-all"
                              >
                                <Edit className="w-3.5 h-3.5 shrink-0" />
                                <span>Edit Details</span>
                              </button>

                              {dealerDetail.phone && (
                                <a
                                  href={`tel:${dealerDetail.phone}`}
                                  className="justify-center bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs flex items-center gap-1.5 transition-all"
                                >
                                  <Phone className="w-3.5 h-3.5 shrink-0" />
                                  <span>Call</span>
                                </a>
                              )}

                              {dealerDetail.approvalStatus === 'APPROVED' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={!!downloadingAgreementType}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      downloadAgreement(dealerDetail.id, dealerDetail.companyName);
                                    }}
                                    className="justify-center bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 disabled:opacity-60 font-bold px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs flex items-center gap-1.5 cursor-pointer transition-all"
                                    title="Download Original Appointment Agreement PDF"
                                  >
                                    {downloadingAgreementType === 'appointment' ? (
                                      <div className="w-3.5 h-3.5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                                    ) : (
                                      <FileText className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span>{downloadingAgreementType === 'appointment' ? 'PDF...' : 'Agreement PDF'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={!!downloadingAgreementType}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      downloadClosureAgreement(dealerDetail.id, dealerDetail.companyName);
                                    }}
                                    className="justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 disabled:opacity-60 font-bold px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs flex items-center gap-1.5 cursor-pointer transition-all"
                                    title="Download Dealership Relationship Closure Agreement PDF"
                                  >
                                    {downloadingAgreementType === 'closure' ? (
                                      <div className="w-3.5 h-3.5 border-2 border-slate-600 border-t-transparent rounded-full animate-spin" />
                                    ) : (
                                      <FileX2 className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span>{downloadingAgreementType === 'closure' ? 'PDF...' : 'Closure PDF'}</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-5">
                            {/* Box 1: Owner & Contact details */}
                            <div className="bg-slate-50 border border-slate-200/60 rounded-xl p-3.5 sm:p-5 space-y-2.5 sm:space-y-3.5">
                              <h4 className="font-black text-slate-800 text-xs flex items-center space-x-2 border-b border-slate-200/60 pb-2">
                                <User className="w-4 h-4 text-rose-600 shrink-0" />
                                <span>PRIMARY CONTACT DETAILS</span>
                              </h4>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-2.5 sm:gap-y-3 gap-x-3 text-xs">
                                <div className="sm:contents">
                                  <span className="text-slate-400 font-medium text-[10px] sm:text-xs block">Contact Name</span>
                                  <span className="sm:col-span-2 text-slate-800 font-semibold break-words block">{dealerDetail.user?.name || 'N/A'}</span>
                                </div>

                                {DEALER_FIELDS.filter(f => f.section === 'contact' && f.key !== 'companyName').map(field => (
                                  <div key={field.key} className="sm:contents">
                                    <span className="text-slate-400 font-medium text-[10px] sm:text-xs block">{field.label}</span>
                                    {field.key === 'phone' && dealerDetail[field.key] ? (
                                      <a href={`tel:${dealerDetail[field.key]}`} className="sm:col-span-2 text-rose-600 font-bold underline break-words block">
                                        {dealerDetail[field.key]}
                                      </a>
                                    ) : (
                                      <span className="sm:col-span-2 text-slate-800 font-semibold break-words block">{dealerDetail[field.key] || 'N/A'}</span>
                                    )}
                                  </div>
                                ))}

                                <div className="col-span-2 sm:contents">
                                  <span className="text-slate-400 font-medium text-[10px] sm:text-xs block">Email Address</span>
                                  <span className="sm:col-span-2 text-slate-800 font-semibold break-all block">{dealerDetail.user?.email || 'N/A'}</span>
                                </div>
                                
                                <div className="col-span-2 sm:contents">
                                  <span className="text-slate-400 font-medium text-[10px] sm:text-xs block">Last Login</span>
                                  <span className="sm:col-span-2 text-slate-800 font-semibold break-words block">
                                    {dealerDetail.user?.lastLogin ? new Date(dealerDetail.user.lastLogin).toLocaleString() : 'Never logged in'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Box 2: Billing & Location details */}
                            <div className="bg-slate-50 border border-slate-200/60 rounded-xl p-3.5 sm:p-5 space-y-2.5 sm:space-y-3.5">
                              <h4 className="font-black text-slate-800 text-xs flex items-center space-x-2 border-b border-slate-200/60 pb-2">
                                <MapPin className="w-4 h-4 text-rose-600 shrink-0" />
                                <span>OFFICE / BILLING ADDRESS</span>
                              </h4>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-2.5 sm:gap-y-3 gap-x-3 text-xs">
                                {DEALER_FIELDS.filter(f => f.section === 'address').map(field => (
                                  <div key={field.key} className={`${field.key === 'address' ? 'col-span-2' : ''} sm:contents`}>
                                    <span className="text-slate-400 font-medium text-[10px] sm:text-xs block">{field.label}</span>
                                    <span className="sm:col-span-2 text-slate-800 font-semibold break-words block">{dealerDetail[field.key] || 'N/A'}</span>
                                  </div>
                                ))}

                                <div className="col-span-2 sm:contents">
                                  <span className="text-slate-400 font-medium text-[10px] sm:text-xs block mb-1 sm:mb-0">Zones</span>
                                  <span className="sm:col-span-2 block">
                                    {dealerDetail.zones && dealerDetail.zones.length > 0 ? (
                                      <div className="flex flex-wrap gap-1.5">
                                        {dealerDetail.zones.map(z => (
                                          <span key={z} className="text-[10px] font-bold px-2.5 py-1 bg-rose-50 text-rose-700 rounded-lg border border-rose-100">{z}</span>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="text-slate-500 font-semibold">No zones assigned</span>
                                    )}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Box 3: Financial Details */}
                            <div className="bg-slate-50 border border-slate-200/60 rounded-xl p-4 sm:p-5 space-y-3.5 sm:space-y-4">
                              <h4 className="font-black text-slate-800 text-xs flex items-center space-x-2 border-b border-slate-200/60 pb-2">
                                <CreditCard className="w-4 h-4 text-rose-600 shrink-0" />
                                <span>FINANCIAL & GST INFO</span>
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-2 sm:gap-y-3 gap-x-2 text-xs">
                                {DEALER_FIELDS.filter(f => f.section === 'financial').map(field => {
                                  let value = dealerDetail[field.key];
                                  
                                  if (field.key === 'billingProfile') {
                                    return (
                                      <React.Fragment key={field.key}>
                                        <span className="text-slate-400 font-medium text-[11px] sm:text-xs">{field.label}</span>
                                        <span className="sm:col-span-2">
                                          {value === 'ADVANCE' ? (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-700 border border-indigo-200">
                                              ⚡ ADVANCE — Payment before dispatch
                                            </span>
                                          ) : (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200">
                                              📄 NORMAL — Invoice on delivery
                                            </span>
                                          )}
                                        </span>
                                      </React.Fragment>
                                    );
                                  }
                                  
                                  if (field.key === 'dealerCategory') {
                                    return (
                                      <React.Fragment key={field.key}>
                                        <span className="text-slate-400 font-medium text-[11px] sm:text-xs">{field.label}</span>
                                        <span className="sm:col-span-2">
                                          {value ? (
                                            <span className={`text-[10px] font-black px-2.5 py-1 rounded-lg ${
                                              value === 'SUPER' ? 'bg-purple-100 text-purple-700 border border-purple-200' :
                                              value === 'PREMIUM' ? 'bg-amber-100 text-amber-700 border border-amber-200' :
                                              value === 'GROWTH' ? 'bg-blue-100 text-blue-700 border border-blue-200' :
                                              'bg-slate-100 text-slate-600 border border-slate-200'
                                            }`}>
                                              {value === 'SUPER' ? '⭐ SUPER' : value === 'PREMIUM' ? '🥇 PREMIUM' : value === 'GROWTH' ? '📈 GROWTH' : '🌱 STARTER'}
                                            </span>
                                          ) : <span className="text-slate-500 font-semibold">Not assigned</span>}
                                        </span>
                                      </React.Fragment>
                                    );
                                  }

                                  if (field.type === 'number') {
                                    if (value !== undefined && value !== null && value !== '') {
                                      if (field.key === 'defaultMargin') {
                                        value = `${value}%`;
                                      } else {
                                        value = `₹${Number(value).toLocaleString('en-IN')}`;
                                      }
                                    } else {
                                      value = field.key === 'creditLimit' ? 'No Credit Limit Set' : 'N/A';
                                    }
                                  }

                                  return (
                                    <React.Fragment key={field.key}>
                                      <span className="text-slate-400 font-medium text-[11px] sm:text-xs">{field.label}</span>
                                      <span className="sm:col-span-2 text-slate-800 font-semibold break-words">{value ?? 'N/A'}</span>
                                    </React.Fragment>
                                  );
                                })}

                                <span className="text-slate-400 font-medium text-[11px] sm:text-xs">Categories</span>
                                <span className="sm:col-span-2">
                                  {dealerDetail.categoryDetails && dealerDetail.categoryDetails.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                      {dealerDetail.categoryDetails.map(cat => (
                                        <span key={cat.id} className="text-[10px] font-bold px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-lg border border-indigo-100">{cat.name}</span>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-slate-500 font-semibold">No categories assigned</span>
                                  )}
                                </span>
                              </div>
                            </div>

                            {/* Box 4: Metadata / System Log */}
                            <div className="bg-slate-50 border border-slate-200/60 rounded-xl p-4 sm:p-5 space-y-3.5 sm:space-y-4">
                              <h4 className="font-black text-slate-800 text-xs flex items-center space-x-2 border-b border-slate-200/60 pb-2">
                                <Clock className="w-4 h-4 text-rose-600 shrink-0" />
                                <span>VERIFICATION LOGS</span>
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-2 sm:gap-y-3 gap-x-2 text-xs">
                                <span className="text-slate-400 font-medium text-[11px] sm:text-xs">Registered on</span>
                                <span className="sm:col-span-2 text-slate-800 font-semibold break-words">
                                  {dealerDetail.createdAt ? new Date(dealerDetail.createdAt).toLocaleDateString() : 'N/A'}
                                </span>

                                <span className="text-slate-400 font-medium text-[11px] sm:text-xs">Approved on</span>
                                <span className="sm:col-span-2 text-slate-800 font-semibold break-words">
                                  {dealerDetail.approvedAt ? new Date(dealerDetail.approvedAt).toLocaleString() : 'N/A'}
                                </span>

                                <span className="text-slate-400 font-medium text-[11px] sm:text-xs">Agreement Ref</span>
                                <span className="sm:col-span-2 font-mono text-[11px] text-indigo-700 font-bold break-all">
                                  {dealerDetail.agreementNumber || 'Auto-generated on PDF download'}
                                </span>

                                <span className="text-slate-400 font-medium text-[11px] sm:text-xs">Relationship</span>
                                <span className="sm:col-span-2">
                                  {dealerDetail.relationshipStatus === 'CLOSED' ? (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                                      Closed
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                                      Active Partner
                                    </span>
                                  )}
                                </span>

                                {dealerDetail.relationshipStatus === 'CLOSED' && (
                                  <>
                                    <span className="text-slate-400 font-medium text-[11px] sm:text-xs">Closed On</span>
                                    <span className="sm:col-span-2 text-rose-700 font-bold text-xs break-words">
                                      {dealerDetail.closedAt ? new Date(dealerDetail.closedAt).toLocaleDateString() : 'N/A'}
                                    </span>

                                    <span className="text-slate-400 font-medium text-[11px] sm:text-xs">Closure Reason</span>
                                    <span className="sm:col-span-2 text-slate-800 font-medium text-xs break-words">
                                      {dealerDetail.closureReason || 'Mutual Agreement'}
                                    </span>

                                    <span className="text-slate-400 font-medium text-[11px] sm:text-xs">Closure Ref</span>
                                    <span className="sm:col-span-2 font-mono text-[11px] text-slate-800 font-bold break-all">
                                      {dealerDetail.closureAgreementNumber || 'N/A'}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Notes Section */}
                          <div className="bg-slate-50 border border-slate-200/60 rounded-xl p-4 sm:p-5 space-y-2">
                            <h4 className="font-black text-slate-800 text-xs border-b border-slate-200/60 pb-2">ADMIN NOTES / REMARKS</h4>
                            <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                              {dealerDetail.notes || 'No administrative notes added to this profile yet.'}
                            </p>
                          </div>

                          {/* Change Password Section */}
                          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 sm:p-5 space-y-3.5 sm:space-y-4">
                            <h4 className="font-black text-slate-800 text-xs flex items-center space-x-2 border-b border-amber-200 pb-2">
                              <KeyRound className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>RESET DEALER PASSWORD</span>
                            </h4>
                            <p className="text-[10px] text-amber-700 font-medium">
                              Set a new login password for <strong>{dealerDetail.companyName}</strong>. The dealer will be notified via their account.
                            </p>

                            {pwMessage.text && (
                              <div className={`px-3 py-2.5 rounded-lg text-[11px] font-semibold flex items-center space-x-2 ${
                                pwMessage.type === 'success'
                                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                                  : 'bg-rose-50 border border-rose-200 text-rose-800'
                              }`}>
                                <span>{pwMessage.type === 'success' ? '✓' : '!'}</span>
                                <span>{pwMessage.text}</span>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 mb-1">New Password</label>
                                <div className="relative">
                                  <input
                                    type={pwShowNew ? 'text' : 'password'}
                                    value={pwNew}
                                    onChange={e => { setPwNew(e.target.value); setPwMessage({ text: '', type: '' }); }}
                                    placeholder="Min. 6 characters"
                                    className="w-full pr-9 pl-3 py-2 text-xs bg-white border border-amber-200 focus:border-amber-400 rounded-lg focus:outline-none transition-all"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setPwShowNew(v => !v)}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                  >
                                    {pwShowNew ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                                {/* Strength bar */}
                                {pwNew.length > 0 && (
                                  <div className="mt-1.5 flex space-x-1">
                                    {[1,2,3,4].map(i => (
                                      <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${
                                        pwNew.length >= i * 3
                                          ? i <= 1 ? 'bg-rose-400'
                                            : i <= 2 ? 'bg-amber-400'
                                            : i <= 3 ? 'bg-blue-400'
                                            : 'bg-emerald-500'
                                          : 'bg-slate-200'
                                      }`} />
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-slate-500 mb-1">Confirm Password</label>
                                <div className="relative">
                                  <input
                                    type={pwShowConfirm ? 'text' : 'password'}
                                    value={pwConfirm}
                                    onChange={e => { setPwConfirm(e.target.value); setPwMessage({ text: '', type: '' }); }}
                                    placeholder="Re-enter password"
                                    className={`w-full pr-9 pl-3 py-2 text-xs border rounded-lg focus:outline-none transition-all ${
                                      pwConfirm.length > 0 && pwNew !== pwConfirm
                                        ? 'border-rose-300 bg-rose-50/30 focus:border-rose-400'
                                        : 'bg-white border-amber-200 focus:border-amber-400'
                                    }`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setPwShowConfirm(v => !v)}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                  >
                                    {pwShowConfirm ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                                {pwConfirm.length > 0 && pwNew !== pwConfirm && (
                                  <p className="text-[10px] text-rose-600 font-semibold mt-1">⚠ Passwords do not match</p>
                                )}
                                {pwConfirm.length > 0 && pwNew === pwConfirm && pwNew.length >= 6 && (
                                  <p className="text-[10px] text-emerald-600 font-semibold mt-1">✓ Passwords match</p>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={!pwNew || !pwConfirm || pwNew !== pwConfirm || pwNew.length < 6 || pwLoading}
                              onClick={async () => {
                                setPwLoading(true);
                                setPwMessage({ text: '', type: '' });
                                try {
                                  const res = await axios.patch(`/dealers/${dealerDetail.id}/change-password`, { newPassword: pwNew });
                                  setPwMessage({ text: res.data.message || 'Password updated successfully!', type: 'success' });
                                  setPwNew('');
                                  setPwConfirm('');
                                } catch (err) {
                                  setPwMessage({ text: err.response?.data?.message || 'Failed to update password.', type: 'error' });
                                } finally {
                                  setPwLoading(false);
                                }
                              }}
                              className="w-full flex items-center justify-center space-x-2 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-200 disabled:cursor-not-allowed text-white font-bold text-xs py-2.5 rounded-xl transition-all shadow-sm"
                            >
                              {pwLoading ? (
                                <>
                                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                  <span>Updating Password...</span>
                                </>
                              ) : (
                                <>
                                  <KeyRound className="w-3.5 h-3.5" />
                                  <span>Update Password</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={sendingCredsId === dealerDetail.id}
                              onClick={() => handleSendCredentials(dealerDetail)}
                              className="w-full flex items-center justify-center space-x-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs py-2.5 rounded-xl transition-all shadow-sm cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{sendingCredsId === dealerDetail.id ? 'Dispatching...' : 'Dispatch Login Credentials via WhatsApp & Mail'}</span>
                            </button>
                          </div>

                          {/* Account & Relationship Actions (Safely placed at bottom away from accidental taps) */}
                          <div className="bg-rose-50/40 border border-rose-200/70 rounded-xl p-3.5 sm:p-4 space-y-2.5">
                            <h4 className="font-black text-rose-800 text-[11px] uppercase tracking-wider">
                              Relationship &amp; Account Actions
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {dealerDetail.relationshipStatus === 'CLOSED' ? (
                                <button
                                  type="button"
                                  onClick={() => handleReopenRelationship(dealerDetail.id, dealerDetail.companyName)}
                                  className="justify-center bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                  <span>Reopen Relationship</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleOpenCloseModal(dealerDetail)}
                                  className="justify-center bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all"
                                >
                                  <UserX className="w-3.5 h-3.5 shrink-0" />
                                  <span>Close Relationship</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteDealer(dealerDetail.id, dealerDetail.companyName)}
                                className="justify-center bg-white hover:bg-rose-50 text-rose-700 font-bold px-3 py-2 rounded-xl border border-rose-200 text-xs flex items-center gap-1.5 cursor-pointer transition-all"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                <span>Delete Profile</span>
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Tab 2: Registered Stores */}
                  {activeTab === 'stores' && (
                    <div className="space-y-4 text-xs animate-fade-in">
                      {/* Assign Existing Store to Dealer */}
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <div className="flex-1 min-w-0">
                          <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                            Assign Retail Store to {dealerDetail.companyName}
                          </label>
                          <select
                            value={selectedStoreToAssign}
                            onChange={(e) => setSelectedStoreToAssign(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-rose-500 font-semibold text-slate-700"
                          >
                            <option value="">Select a store to assign...</option>
                            {allStoresList
                              .filter(s => String(s.dealerId || s.dealer?.id || '') !== String(dealerDetail.id))
                              .map(s => (
                                <option key={s.id} value={s.id}>
                                  {s.name} ({s.city || s.zone || 'Store'}) {s.dealer?.companyName ? `[Currently: ${s.dealer.companyName}]` : '[Unassigned]'}
                                </option>
                              ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          disabled={!selectedStoreToAssign || storeAssignLoading}
                          onClick={handleAssignStoreToDealer}
                          className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold rounded-lg text-xs cursor-pointer sm:self-end shrink-0"
                        >
                          {storeAssignLoading ? 'Saving...' : 'Assign Store'}
                        </button>
                      </div>

                      {(!dealerDetail.stores || dealerDetail.stores.length === 0) ? (
                        <div className="flex flex-col items-center justify-center py-10 text-slate-400 space-y-2 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                          <Store className="w-10 h-10 text-slate-300" />
                          <p className="font-semibold text-xs">No registered outlets assigned to this dealer partner.</p>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
                          {dealerDetail.stores.map((store) => (
                            <div
                              key={store.id}
                              onClick={() => navigate('/admin/retail-stores', { state: { storeId: store.id } })}
                              className="p-3.5 sm:px-4 hover:bg-rose-50/40 transition-colors cursor-pointer flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <Store className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                  <h5 className="font-black text-slate-800 text-xs truncate">{store.name}</h5>
                                  <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                                    store.isActive ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-500'
                                  }`}>
                                    {store.isActive ? 'Active' : 'Inactive'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                  {store.phone || 'No phone'} • {store.city || store.address || 'N/A'}{store.zone ? ` • Zone: ${store.zone}` : ''}{store.gstNumber ? ` • GST: ${store.gstNumber}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={storeAssignLoading}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleUnassignStoreFromDealer(store.id);
                                  }}
                                  className="px-2.5 py-1 text-[10px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg border border-rose-200 cursor-pointer"
                                >
                                  Unassign
                                </button>
                                <span className="text-[10px] font-bold text-slate-400">Open →</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Tab 3: Current Inventory Stock */}
                  {activeTab === 'inventory' && (
                    <div className="space-y-4 text-xs animate-fade-in">
                      {(!dealerDetail.inventory || dealerDetail.inventory.length === 0) ? (
                        <div className="flex flex-col items-center justify-center py-12 text-slate-400 space-y-2 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                          <Package className="w-10 h-10 text-slate-300" />
                          <p className="font-semibold text-xs">No inventory stock allocated to this dealer partner.</p>
                        </div>
                      ) : (
                        <>
                          {/* Desktop/Tablet Table View */}
                          <div className="hidden sm:block border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse">
                                <thead>
                                  <tr className="bg-slate-50 text-[10px] font-black uppercase text-slate-500 border-b border-slate-200">
                                    <th className="p-3 px-4">Product Name</th>
                                    <th className="p-3">SKU</th>
                                    <th className="p-3 text-right">In-Stock Quantity</th>
                                    <th className="p-3 text-right">Unit Price</th>
                                    <th className="p-3 text-right">Total Est. Value</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-slate-700">
                                  {dealerDetail.inventory.map((inv) => {
                                    const prod = inv.product || {};
                                    const totalValue = (inv.quantity || 0) * (prod.price || 0);
                                    return (
                                      <tr key={inv.id} className="hover:bg-slate-50/50 transition-colors">
                                        <td className="p-3 px-4 font-bold text-slate-800">
                                          {prod.name || 'Unknown Product'}
                                        </td>
                                        <td className="p-3 font-mono text-[10px] text-slate-500">
                                          {prod.sku || 'N/A'}
                                        </td>
                                        <td className="p-3 text-right font-black text-slate-800">
                                          {inv.quantity} <span className="text-[10px] text-slate-400 font-normal">{prod.unit || 'PCS'}</span>
                                        </td>
                                        <td className="p-3 text-right font-semibold">
                                          ₹{(prod.price || 0).toLocaleString('en-IN')}
                                        </td>
                                        <td className="p-3 text-right font-black text-rose-600">
                                          ₹{totalValue.toLocaleString('en-IN')}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Mobile Cards View */}
                          <div className="sm:hidden space-y-2.5">
                            {dealerDetail.inventory.map((inv) => {
                              const prod = inv.product || {};
                              const totalValue = (inv.quantity || 0) * (prod.price || 0);
                              return (
                                <div key={inv.id} className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2 shadow-xs">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                      <h5 className="font-bold text-slate-800 text-xs truncate">{prod.name || 'Unknown Product'}</h5>
                                      <p className="font-mono text-[10px] text-slate-400">SKU: {prod.sku || 'N/A'}</p>
                                    </div>
                                    <span className="bg-rose-50 border border-rose-100 text-rose-700 font-black text-xs px-2.5 py-1 rounded-lg shrink-0">
                                      ₹{totalValue.toLocaleString('en-IN')}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1.5 border-t border-slate-100">
                                    <span>Stock: <strong className="text-slate-800 font-bold">{inv.quantity}</strong> {prod.unit || 'PCS'}</span>
                                    <span>Unit: <strong className="text-slate-700">₹{(prod.price || 0).toLocaleString('en-IN')}</strong></span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Tab 4: Price Margins */}
                  {activeTab === 'margins' && (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 animate-fade-in text-xs">
                      {/* Left Column: Margins List */}
                      <div className="lg:col-span-2 space-y-4">
                        <div className="bg-slate-50 border border-slate-200/60 rounded-xl p-4 sm:p-5 space-y-3.5 sm:space-y-4">
                          <h4 className="font-black text-slate-800 text-xs flex items-center space-x-2 border-b border-slate-200/60 pb-2">
                            <Tag className="w-4 h-4 text-rose-600 shrink-0" />
                            <span>DEALER MARGIN RULES</span>
                          </h4>

                          {marginsLoading ? (
                            <div className="flex items-center justify-center py-12">
                              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-rose-600"></div>
                            </div>
                          ) : margins.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-12 text-slate-400 space-y-2 bg-white rounded-xl border border-dashed border-slate-200">
                              <Tag className="w-8 h-8 text-slate-300" />
                              <p className="font-semibold text-xs">No custom margin rules defined yet.</p>
                            </div>
                          ) : (
                            <div className="space-y-2.5 sm:space-y-3">
                              {margins.map((rule) => {
                                let typeLabel = 'Default Fallback';
                                let targetName = 'Applies to all transactions';
                                let badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';

                                if (rule.isDefault) {
                                  typeLabel = 'Default Fallback';
                                  badgeClass = 'bg-rose-50 text-rose-700 border-rose-100';
                                } else if (rule.storeId) {
                                  typeLabel = 'Store Specific';
                                  targetName = rule.store?.name || 'Unknown Store';
                                  badgeClass = 'bg-blue-50 text-blue-700 border-blue-100';
                                } else if (rule.productId) {
                                  typeLabel = 'Product Specific';
                                  targetName = rule.product?.name || 'Unknown Product';
                                  badgeClass = 'bg-amber-50 text-amber-700 border-amber-100';
                                } else if (rule.categoryId) {
                                  typeLabel = 'Category Specific';
                                  const cat = categoryList.find(c => c.id === rule.categoryId);
                                  targetName = cat?.name || 'Unknown Category';
                                  badgeClass = 'bg-purple-50 text-purple-700 border-purple-100';
                                }

                                return (
                                  <div key={rule.id} className="flex items-center justify-between p-3.5 sm:p-4 bg-white border border-slate-150 rounded-xl hover:shadow-xs transition-shadow">
                                    <div className="space-y-1">
                                      <div className="flex items-center space-x-2">
                                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${badgeClass}`}>
                                          {typeLabel}
                                        </span>
                                        {!rule.isDefault && (
                                          <span className="font-bold text-slate-800 text-xs">{targetName}</span>
                                        )}
                                      </div>
                                      {rule.isDefault && (
                                        <p className="text-slate-400 text-[10px]">{targetName}</p>
                                      )}
                                    </div>
                                    <div className="flex items-center space-x-3 sm:space-x-4">
                                      <span className="text-sm font-black text-rose-600">{rule.marginPercent}%</span>
                                      <button
                                        onClick={() => handleDeleteMargin(rule.id)}
                                        className="p-1.5 hover:bg-rose-50 rounded-lg text-rose-600 transition-colors cursor-pointer"
                                        title="Delete Rule"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right Column: Add Margin Form */}
                      <div className="space-y-4">
                        <form onSubmit={handleAddMargin} className="bg-slate-50 border border-slate-200/60 rounded-xl p-4 sm:p-5 space-y-3.5 sm:space-y-4">
                          <h4 className="font-black text-slate-800 text-xs flex items-center space-x-2 border-b border-slate-200/60 pb-2">
                            <Plus className="w-4 h-4 text-rose-600" />
                            <span>ADD MARGIN RULE</span>
                          </h4>

                          {newMarginError && (
                            <div className="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg font-semibold text-[10px]">
                              {newMarginError}
                            </div>
                          )}

                          {newMarginSuccess && (
                            <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg font-semibold text-[10px]">
                              {newMarginSuccess}
                            </div>
                          )}

                          <div className="space-y-3">
                            <div>
                              <label className="block text-slate-500 font-bold mb-1">Rule Type</label>
                              <select
                                value={newMarginType}
                                onChange={e => {
                                  setNewMarginType(e.target.value);
                                  setNewMarginStoreId('');
                                  setNewMarginProductId('');
                                  setNewMarginCategoryId('');
                                }}
                                className="w-full p-2.5 bg-white border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none cursor-pointer"
                              >
                                <option value="DEFAULT">Default Fallback</option>
                                <option value="STORE">Store Specific</option>
                                <option value="PRODUCT">Product Specific</option>
                                <option value="CATEGORY">Category Specific</option>
                              </select>
                            </div>

                            {newMarginType === 'STORE' && (
                              <div>
                                <label className="block text-slate-500 font-bold mb-1">Select Store / Outlet</label>
                                <select
                                  required
                                  value={newMarginStoreId}
                                  onChange={e => setNewMarginStoreId(e.target.value)}
                                  className="w-full p-2.5 bg-white border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none cursor-pointer"
                                >
                                  <option value="">-- Select Store --</option>
                                  {(dealerDetail.stores || []).map(store => (
                                    <option key={store.id} value={store.id}>{store.name}</option>
                                  ))}
                                </select>
                              </div>
                            )}

                            {newMarginType === 'PRODUCT' && (
                              <div>
                                <label className="block text-slate-500 font-bold mb-1">Select Product</label>
                                <select
                                  required
                                  value={newMarginProductId}
                                  onChange={e => setNewMarginProductId(e.target.value)}
                                  className="w-full p-2.5 bg-white border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none cursor-pointer"
                                >
                                  <option value="">-- Select Product --</option>
                                  {productsList.map(prod => (
                                    <option key={prod.id} value={prod.id}>{prod.name} ({prod.sku})</option>
                                  ))}
                                </select>
                              </div>
                            )}

                            {newMarginType === 'CATEGORY' && (
                              <div>
                                <label className="block text-slate-500 font-bold mb-1">Select Category</label>
                                <select
                                  required
                                  value={newMarginCategoryId}
                                  onChange={e => setNewMarginCategoryId(e.target.value)}
                                  className="w-full p-2.5 bg-white border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none cursor-pointer"
                                >
                                  <option value="">-- Select Category --</option>
                                  {categoryList.map(cat => (
                                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                                  ))}
                                </select>
                              </div>
                            )}

                            <div>
                              <label className="block text-slate-500 font-bold mb-1">Margin Percentage (%)</label>
                              <input
                                type="number"
                                required
                                min="0"
                                max="100"
                                step="0.01"
                                value={newMarginPercent}
                                onChange={e => setNewMarginPercent(e.target.value)}
                                placeholder="e.g. 12.5"
                                className="w-full p-2.5 bg-white border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none"
                              />
                            </div>

                            <button
                              type="submit"
                              disabled={newMarginSubmitting}
                              className="w-full bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 text-white font-bold py-2.5 rounded-xl transition-all shadow-md flex items-center justify-center space-x-2"
                            >
                              {newMarginSubmitting ? 'Saving Rule...' : 'Save Margin Rule'}
                            </button>
                          </div>
                        </form>
                      </div>
                    </div>
                  )}

                </div>
              </>
            ) : (
              <div className="flex-1 p-12 text-center text-slate-400 text-xs font-semibold">
                Failed to load dealer profile.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Close Dealer Relationship Modal */}
      {showCloseModal && closingDealer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white max-w-xl w-full rounded-2xl shadow-2xl overflow-hidden animate-zoom-in my-auto sm:my-8 flex flex-col border border-slate-150">
            {/* Modal Header */}
            <div className="p-4 sm:p-6 border-b border-rose-100 bg-linear-to-r from-rose-50 to-amber-50 flex justify-between items-start gap-2">
              <div className="flex items-start space-x-3 min-w-0">
                <div className="w-10 h-10 bg-rose-600 text-white rounded-xl flex items-center justify-center font-bold text-base shadow-sm shrink-0 mt-0.5">
                  <UserX className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-black text-slate-800 text-base">Close Dealer Relationship</h3>
                  <p className="text-slate-500 text-xs mt-0.5">
                    Formally terminate relationship with <strong className="text-slate-700">{closingDealer.companyName}</strong> and generate closure agreement.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setShowCloseModal(false); setClosingDealer(null); }}
                className="text-slate-400 hover:text-slate-600 p-1.5 hover:bg-white/80 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Dealer Overview Strip */}
            <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-150 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <span className="text-slate-400 font-semibold block text-[10px] uppercase">Dealer Type</span>
                <strong className="text-slate-700 font-bold">{closingDealer.dealerType}</strong>
              </div>
              <div>
                <span className="text-slate-400 font-semibold block text-[10px] uppercase">Territory / Zone</span>
                <strong className="text-slate-700 font-bold truncate block">{Array.isArray(closingDealer.zones) ? closingDealer.zones.join(', ') || 'N/A' : (closingDealer.zones || 'N/A')}</strong>
              </div>
              <div>
                <span className="text-slate-400 font-semibold block text-[10px] uppercase">Security Deposit</span>
                <strong className="text-emerald-700 font-bold">₹{(closingDealer.initialDeposit || 0).toLocaleString('en-IN')}</strong>
              </div>
              <div>
                <span className="text-slate-400 font-semibold block text-[10px] uppercase">Contact Person</span>
                <strong className="text-slate-700 font-bold truncate block">{closingDealer.user?.name || closingDealer.contactName || 'N/A'}</strong>
              </div>
            </div>

            {closeError && (
              <div className="mx-4 sm:mx-6 mt-4 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{closeError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleConfirmCloseRelationship} className="p-4 sm:p-6 space-y-3.5 sm:space-y-4 overflow-y-auto max-h-[60vh] text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1.5">
                  Reason for Relationship Closure <span className="text-rose-500">*</span>
                </label>
                <select
                  value={closeForm.closureReason}
                  onChange={(e) => setCloseForm({ ...closeForm, closureReason: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-hidden font-semibold text-slate-700 cursor-pointer"
                  required
                >
                  <option value="Mutual Agreement of both Parties">Mutual Agreement of both Parties</option>
                  <option value="Contract Expiry / Non-Renewal">Contract Expiry / Non-Renewal</option>
                  <option value="Voluntary Resignation / Exit">Voluntary Resignation / Exit</option>
                  <option value="Non-performance / Low Sales Volume">Non-performance / Low Sales Volume</option>
                  <option value="Breach of Dealership Terms / Non-compliance">Breach of Dealership Terms / Non-compliance</option>
                  <option value="Business Relocation / Closure of Store">Business Relocation / Closure of Store</option>
                  <option value="Other">Other (Please specify below)</option>
                </select>
              </div>

              {closeForm.closureReason === 'Other' && (
                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    Specify Custom Reason <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Enter reason for closing dealership..."
                    value={closeForm.customReason}
                    onChange={(e) => setCloseForm({ ...closeForm, customReason: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-hidden"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                <div>
                  <label className="block text-slate-700 font-bold mb-1.5">
                    Effective Closure Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={closeForm.effectiveDate}
                    onChange={(e) => setCloseForm({ ...closeForm, effectiveDate: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-hidden font-medium"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1.5">
                    Security Deposit & Settlement Status <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={closeForm.closureSettlementStatus}
                    onChange={(e) => setCloseForm({ ...closeForm, closureSettlementStatus: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-hidden font-semibold text-slate-700 cursor-pointer"
                    required
                  >
                    <option value="SETTLED">SETTLED — Reconciled with Zero Dues</option>
                    <option value="REFUNDED">REFUNDED — Deposit Refunded to Dealer</option>
                    <option value="ADJUSTED">ADJUSTED — Adjusted Against Ledger Invoices</option>
                    <option value="PENDING">PENDING — Final Audit in Progress</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1.5">
                  Accounts & Reconciliation Notes
                </label>
                <textarea
                  rows="3"
                  value={closeForm.closureNotes}
                  onChange={(e) => setCloseForm({ ...closeForm, closureNotes: e.target.value })}
                  placeholder="Record ledger status, returned stock reconciliation, or mutual release remarks..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-hidden text-xs"
                ></textarea>
              </div>

              <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl space-y-2">
                <label className="flex items-center space-x-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={closeForm.deactivateUser}
                    onChange={(e) => setCloseForm({ ...closeForm, deactivateUser: e.target.checked })}
                    className="w-4 h-4 text-rose-600 rounded-md border-slate-300 focus:ring-rose-500"
                  />
                  <span className="text-amber-950 font-bold text-xs">Deactivate dealer login access immediately</span>
                </label>
                <p className="text-[11px] text-amber-800/90 pl-6 leading-tight">
                  Prevents the dealer from creating new orders or logging into the B2B portal. Their historical data and ledgers will remain intact.
                </p>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-slate-600 text-[11px] flex items-center space-x-2">
                <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  A formal <strong>Dealer Relationship Closure &amp; No-Dues Clearance Agreement</strong> will be generated. You can download the PDF at any time.
                </span>
              </div>

              {/* Modal Actions */}
              <div className="pt-3 border-t border-slate-150 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 sm:space-x-3">
                <button
                  type="button"
                  onClick={() => { setShowCloseModal(false); setClosingDealer(null); }}
                  disabled={closeLoading}
                  className="w-full sm:w-auto px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors cursor-pointer text-center justify-center flex items-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={closeLoading}
                  className="w-full sm:w-auto px-6 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 text-white font-bold rounded-xl text-xs transition-all shadow-md flex items-center justify-center space-x-1.5 cursor-pointer"
                >
                  {closeLoading ? (
                    <>
                      <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></div>
                      <span>Closing Relationship...</span>
                    </>
                  ) : (
                    <>
                      <UserX className="w-4 h-4" />
                      <span>Confirm &amp; Close Dealer Relationship</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
