// src/pages/admin/ProductsPage.jsx
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { BACKEND_URL } from '../../store/authStore';
import { 
  Plus, 
  Search, 
  Trash2, 
  Edit3, 
  Inbox, 
  Image as ImageIcon,
  Tag,
  DollarSign,
  Percent,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  X,
  FileText,
  Power,
  PowerOff,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Package,
  Calendar,
  RefreshCw,
  Eye,
  EyeOff,
  List,
  LayoutGrid
} from 'lucide-react';

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusTab, setStatusTab] = useState('active'); // 'active' | 'deactivated' | 'all'
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'grid'
  const [deactivatedReport, setDeactivatedReport] = useState({ summary: {}, data: [] });
  const [loadingDeactivated, setLoadingDeactivated] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [currentProduct, setCurrentProduct] = useState(null);
  const [message, setMessage] = useState({ text: '', type: '' });

  // Bulk Upload states
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkFile, setBulkFile] = useState(null);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);
  const [bulkError, setBulkError] = useState('');

  const downloadTemplate = () => {
    const csvContent = "data:text/csv;charset=utf-8," 
      + "name,sku,description,price,mrp,gstPercent,hsnCode,category,unit,minOrderQty,initialStock,weight,offerPrice,isFeatured,isNewArrival,isOffer,ingredients,howToUse,storage\n"
      + "Sample Porridge Mix,MF-SAMPLE-250,Delicious healthy mix,150,180,5,1901,Urad Porridge Mix,250g,5,100,250g,140,no,yes,no,Whole grains,Boil with milk,Store in cool place";
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "mansara_bulk_upload_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const notifyProductsUpdated = () => {
    try {
      localStorage.setItem('crm_products_updated', Date.now().toString());
      window.dispatchEvent(new Event('crm_products_updated'));
    } catch (e) {}
  };

  const handleBulkUpload = async (e) => {
    e.preventDefault();
    if (!bulkFile) {
      setBulkError("Please select a CSV file first.");
      return;
    }
    setBulkUploading(true);
    setBulkError("");
    setBulkResult(null);

    const formData = new FormData();
    formData.append("file", bulkFile);

    try {
      const res = await axios.post("/products/bulk-upload", formData, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      setBulkResult(res.data);
      fetchProducts(); // Refresh list
      notifyProductsUpdated();
    } catch (err) {
      console.error(err);
      setBulkError(err.response?.data?.message || "Failed to upload bulk file.");
    } finally {
      setBulkUploading(false);
    }
  };

  // Form states
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [gstPercent, setGstPercent] = useState('5');
  const [hsnCode, setHsnCode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unit, setUnit] = useState('KG');
  const [initialStock, setInitialStock] = useState('100');
  const [imageFile, setImageFile] = useState(null);

  // E-commerce specific states
  const [slug, setSlug] = useState('');
  const [offerPrice, setOfferPrice] = useState('');
  const [weight, setWeight] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isNewArrival, setIsNewArrival] = useState(false);
  const [isOffer, setIsOffer] = useState(false);
  const [ingredients, setIngredients] = useState('');
  const [howToUse, setHowToUse] = useState('');
  const [storage, setStorage] = useState('');
  const [pacQuantity, setPacQuantity] = useState('');

  // Quick category creation states
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);

  const handleCreateQuickCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    setCreatingCategory(true);
    try {
      const res = await axios.post('/products/categories', {
        name: trimmed
      });
      const newCat = res.data?.data;
      if (newCat) {
        setCategories(prev => {
          if (prev.some(c => c.id === newCat.id)) return prev;
          return [...prev, newCat];
        });
        setCategoryId(newCat.id);
        setMessage({ text: `Category "${newCat.name}" created & selected!`, type: 'success' });
      } else {
        await fetchCategories();
      }
      setNewCategoryName('');
      setIsAddingCategory(false);
    } catch (err) {
      console.error('Failed to create category:', err);
      setMessage({ text: err.response?.data?.message || 'Failed to create category', type: 'error' });
    } finally {
      setCreatingCategory(false);
    }
  };

  useEffect(() => {
    fetchProducts();
    fetchCategories();
    fetchDeactivatedReport();
  }, [search, categoryFilter, statusTab]);

  const fetchProducts = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/products', {
        params: { search, categoryId: categoryFilter, status: statusTab, limit: 500 }
      });
      // Sort: in-stock items first, then out-of-stock
      const sorted = [...(res.data?.data || [])].sort((a, b) => {
        const qtyA = a.companyStock?.quantity || 0;
        const qtyB = b.companyStock?.quantity || 0;
        if (qtyA > 0 && qtyB <= 0) return -1;
        if (qtyA <= 0 && qtyB > 0) return 1;
        return 0;
      });
      setProducts(sorted);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchDeactivatedReport = async () => {
    try {
      setLoadingDeactivated(true);
      const res = await axios.get('/products/deactivated-report');
      if (res.data?.success) {
        setDeactivatedReport(res.data);
      }
    } catch (err) {
      console.error('Failed to load deactivated products analytics:', err);
    } finally {
      setLoadingDeactivated(false);
    }
  };

  const handleToggleProductStatus = async (product) => {
    const isCurrentlyActive = product.isActive !== false;
    let reason = '';
    if (isCurrentlyActive) {
      reason = window.prompt(
        `Are you sure you want to deactivate "${product.name}"? This will deactivate it across both the website and e-commerce store.\n\nEnter reason (optional):`,
        'Discontinued / Stock Out'
      );
      if (reason === null) return; // user cancelled prompt
    } else {
      if (!window.confirm(`Reactivate "${product.name}"? It will become active again on the website and CRM product catalog.`)) {
        return;
      }
    }

    try {
      const res = await axios.patch(`/products/${product.id}/toggle-status`, {
        isActive: !isCurrentlyActive,
        reason: reason || undefined
      });
      setMessage({
        text: res.data?.message || `Product ${!isCurrentlyActive ? 'activated' : 'deactivated'} successfully!`,
        type: 'success'
      });
      fetchProducts();
      fetchDeactivatedReport();
      notifyProductsUpdated();
    } catch (err) {
      console.error(err);
      setMessage({
        text: err.response?.data?.message || 'Failed to update product status',
        type: 'error'
      });
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await axios.get('/products/categories?limit=5000');
      setCategories(res.data.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddProduct = async (e) => {
    e.preventDefault();
    setMessage({ text: '', type: '' });

    const formData = new FormData();
    formData.append('name', name);
    formData.append('sku', sku);
    formData.append('description', description);
    formData.append('price', price);
    formData.append('mrp', mrp);
    formData.append('gstPercent', gstPercent);
    formData.append('hsnCode', hsnCode);
    formData.append('categoryId', categoryId);
    formData.append('unit', unit);
    formData.append('initialStock', initialStock);
    formData.append('slug', slug);
    formData.append('offerPrice', offerPrice);
    formData.append('isFeatured', isFeatured);
    formData.append('isNewArrival', isNewArrival);
    formData.append('isOffer', isOffer);
    formData.append('ingredients', ingredients);
    formData.append('howToUse', howToUse);
    formData.append('storage', storage);
    formData.append('weight', weight);
    formData.append('pacQuantity', pacQuantity);
    if (imageFile) {
      formData.append('image', imageFile);
    }

    try {
      await axios.post('/products', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setMessage({ text: 'Product added successfully!', type: 'success' });
      if (statusTab === 'deactivated') setStatusTab('active');
      await fetchProducts();
      notifyProductsUpdated();
      setShowAddModal(false);
      resetForm();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to add product', type: 'error' });
    }
  };

  const handleEditProduct = async (e) => {
    e.preventDefault();
    setMessage({ text: '', type: '' });

    const formData = new FormData();
    formData.append('name', name);
    formData.append('sku', sku);
    formData.append('description', description);
    formData.append('price', price);
    formData.append('mrp', mrp);
    formData.append('gstPercent', gstPercent);
    formData.append('hsnCode', hsnCode);
    formData.append('categoryId', categoryId);
    formData.append('unit', unit);
    formData.append('slug', slug);
    formData.append('offerPrice', offerPrice);
    formData.append('isFeatured', isFeatured);
    formData.append('isNewArrival', isNewArrival);
    formData.append('isOffer', isOffer);
    formData.append('ingredients', ingredients);
    formData.append('howToUse', howToUse);
    formData.append('storage', storage);
    formData.append('weight', weight);
    formData.append('pacQuantity', pacQuantity);
    if (imageFile) {
      formData.append('image', imageFile);
    }

    try {
      await axios.put(`/products/${currentProduct.id}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setMessage({ text: 'Product updated successfully!', type: 'success' });
      fetchProducts();
      notifyProductsUpdated();
      setShowEditModal(false);
      resetForm();
    } catch (err) {
      setMessage({ text: err.response?.data?.message || 'Failed to update product', type: 'error' });
    }
  };

  const handleDeleteProduct = async (id) => {
    if (!window.confirm('Are you sure you want to delete this product?')) return;
    try {
      await axios.delete(`/products/${id}`);
      fetchProducts();
      notifyProductsUpdated();
      setMessage({ text: 'Product deleted successfully!', type: 'success' });
    } catch (err) {
      console.error(err);
    }
  };

  const openEditModal = (p) => {
    setCurrentProduct(p);
    setName(p.name);
    setSku(p.sku);
    setDescription(p.description || '');
    setPrice(String(p.price));
    setMrp(p.mrp ? String(p.mrp) : '');
    setGstPercent(String(p.gstPercent));
    setHsnCode(p.hsnCode || '');
    const rawCat = p.categoryId 
      || (typeof p.category === 'object' ? (p.category?.id || p.category?._id || p.category?.name) : p.category) 
      || p.categoryName
      || '';
    const matchedCat = categories.find(c => 
      String(c.id || c._id) === String(rawCat) || 
      (c.name && rawCat && c.name.trim().toLowerCase() === String(rawCat).trim().toLowerCase())
    );
    const resolvedCatId = matchedCat ? String(matchedCat.id || matchedCat._id) : String(rawCat);
    setCategoryId(resolvedCatId);
    setUnit(p.unit);
    setSlug(p.slug || '');
    setOfferPrice(p.offerPrice ? String(p.offerPrice) : '');
    setWeight(p.weight || '');
    setIsFeatured(p.isFeatured || false);
    setIsNewArrival(p.isNewArrival || false);
    setIsOffer(p.isOffer || false);
    setIngredients(p.ingredients || '');
    setHowToUse(p.howToUse || '');
    setStorage(p.storage || '');
    setPacQuantity(p.pacQuantity ? String(p.pacQuantity) : '');
    setIsAddingCategory(false);
    setNewCategoryName('');
    setShowEditModal(true);
  };

  const resetForm = () => {
    setName(''); setSku(''); setDescription(''); setPrice(''); setMrp('');
    setGstPercent('5'); setHsnCode(''); setCategoryId(''); setUnit('KG');
    setInitialStock('100'); setImageFile(null); setCurrentProduct(null);
    setSlug(''); setOfferPrice(''); setWeight(''); setPacQuantity('');
    setIsFeatured(false); setIsNewArrival(false); setIsOffer(false);
    setIngredients(''); setHowToUse(''); setStorage('');
    setIsAddingCategory(false);
    setNewCategoryName('');
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header (Hidden on mobile UI only) */}
      <div className="hidden sm:flex sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800 tracking-tight">Product Catalog</h2>
          <p className="text-slate-500 text-xs">Maintain SKUs, modify tax details, and manage warehouse products.</p>
        </div>
        <div className="flex space-x-3 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => { setBulkFile(null); setBulkResult(null); setBulkError(""); setShowBulkModal(true); }}
            className="inline-flex items-center space-x-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg shadow-indigo-200 transition-all cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Bulk Upload Products</span>
          </button>
          <button
            type="button"
            onClick={() => { resetForm(); setShowAddModal(true); }}
            className="inline-flex items-center space-x-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg shadow-rose-200 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add New SKU</span>
          </button>
        </div>
      </div>

      {/* Status View Switcher: Active | Deactivated & P&L | All SKUs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1 bg-slate-200/70 rounded-2xl w-fit">
          <button
            type="button"
            onClick={() => setStatusTab('active')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              statusTab === 'active'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>Active Catalog</span>
          </button>
          
          <button
            type="button"
            onClick={() => setStatusTab('deactivated')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              statusTab === 'deactivated'
                ? 'bg-rose-600 text-white shadow-sm shadow-rose-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PowerOff className="w-3.5 h-3.5" />
            <span>Deactivated & P&L</span>
            {deactivatedReport?.data?.length > 0 && (
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                statusTab === 'deactivated' ? 'bg-white text-rose-700' : 'bg-rose-100 text-rose-700'
              }`}>
                {deactivatedReport.data.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setStatusTab('all')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              statusTab === 'all'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>All SKUs</span>
          </button>
        </div>

        {statusTab === 'deactivated' && (
          <button
            type="button"
            onClick={fetchDeactivatedReport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-xl shadow-2xs transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDeactivated ? 'animate-spin text-rose-600' : ''}`} />
            <span>Refresh Analytics</span>
          </button>
        )}
      </div>

      {/* Filter and search controls (On mobile: search bar, upload icon, add icon) */}
      <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-4 bg-white p-3 sm:p-4 border border-slate-150 rounded-2xl shadow-sm">
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 sm:left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by product name, SKU, HSN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 sm:pl-11 pr-3 sm:pr-4 py-2 text-xs bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none transition-all font-medium"
            />
          </div>

          {/* Mobile-only action icon buttons in order: [Upload Icon] [Add Icon] */}
          <div className="flex sm:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => { setBulkFile(null); setBulkResult(null); setBulkError(""); setShowBulkModal(true); }}
              className="w-9 h-9 flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-sm shadow-indigo-200 active:scale-95 transition-all cursor-pointer shrink-0"
              title="Bulk Upload Products"
              aria-label="Bulk Upload Products"
            >
              <Upload className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => { resetForm(); setShowAddModal(true); }}
              className="w-9 h-9 flex items-center justify-center bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-sm shadow-rose-200 active:scale-95 transition-all cursor-pointer shrink-0"
              title="Add New SKU"
              aria-label="Add New SKU"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 sm:px-4 py-2 text-xs bg-slate-50 border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none transition-all font-semibold text-slate-600 cursor-pointer w-full sm:w-auto"
        >
          <option value="">All Categories</option>
          {categories.map(c => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <div className="flex items-center bg-slate-100 p-1 rounded-xl gap-1 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            title="List View with Stock Value"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
              viewMode === 'list' ? 'bg-white text-rose-600 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>List</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            title="Card Grid View"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
              viewMode === 'grid' ? 'bg-white text-rose-600 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Cards</span>
          </button>
        </div>
      </div>

      {message.text && (
        <div className={`px-4 py-3 rounded-xl text-xs font-semibold ${message.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-100' : 'bg-rose-50 text-rose-800 border border-rose-100'}`}>
          {message.text}
        </div>
      )}

      {/* Deactivated Analytics & P&L Summary Cards (Shown when on Deactivated tab) */}
      {statusTab === 'deactivated' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-rose-100 p-4 rounded-2xl shadow-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-rose-500">Deactivated Products</span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
                {deactivatedReport?.summary?.totalDeactivated || 0} <span className="text-xs text-slate-400 font-semibold">SKUs</span>
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">Inactive in Website & E-Com</p>
            </div>

            <div className="bg-white border border-indigo-100 p-4 rounded-2xl shadow-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600">Manufactured Stock</span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
                {(deactivatedReport?.summary?.totalManufacturedStock || 0).toLocaleString('en-IN')} <span className="text-xs text-slate-400 font-semibold">PCS</span>
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">Total manufactured / inwarded</p>
            </div>

            <div className="bg-white border border-emerald-100 p-4 rounded-2xl shadow-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600">Sold Stock</span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
                {(deactivatedReport?.summary?.totalSoldStock || 0).toLocaleString('en-IN')} <span className="text-xs text-slate-400 font-semibold">PCS</span>
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">Warehouse + E-Com + Stalls</p>
            </div>

            <div className="bg-white border border-amber-100 p-4 rounded-2xl shadow-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-700">Net Realized P & L</span>
              <div className={`text-xl sm:text-2xl font-black mt-1 ${
                (deactivatedReport?.summary?.netProfit || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}>
                ₹{(deactivatedReport?.summary?.netProfit || 0).toLocaleString('en-IN')}
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Margin: {deactivatedReport?.summary?.profitMarginPct || 0}% • Rev: ₹{(deactivatedReport?.summary?.totalRevenue || 0).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* Deactivated Detailed Audit Table */}
          {deactivatedReport?.data?.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="font-black text-slate-800 text-sm">Deactivated Product Audit & P&L Ledger</h3>
                  <p className="text-slate-400 text-xs">Track deactivated date, manufacturing volume, units sold, and profit & loss.</p>
                </div>
                <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-xl">
                  {deactivatedReport.data.length} Products
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[700px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                      <th className="p-3 pl-4">Product Details</th>
                      <th className="p-3">Deactivated Date</th>
                      <th className="p-3 text-right">Manufactured</th>
                      <th className="p-3 text-right">Sold Stock</th>
                      <th className="p-3 text-right">Remaining</th>
                      <th className="p-3 text-right">Revenue</th>
                      <th className="p-3 text-right">Cost (COGS)</th>
                      <th className="p-3 text-right">P & L</th>
                      <th className="p-3 text-center pr-4">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {deactivatedReport.data.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="p-3 pl-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl.startsWith('http') || item.imageUrl.startsWith('data:') ? item.imageUrl : `${BACKEND_URL}${item.imageUrl.startsWith('/') ? '' : '/'}${item.imageUrl}`}
                                  alt={item.name}
                                  className="w-full h-full object-cover"
                                  onError={(e) => { e.target.style.display = 'none'; }}
                                />
                              ) : (
                                <Package className="w-5 h-5 text-slate-400" />
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-slate-800 line-clamp-1">{item.name}</div>
                              <div className="text-[10px] text-slate-400 font-mono">SKU: {item.sku} • {item.category}</div>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                            <Calendar className="w-3.5 h-3.5 text-rose-500" />
                            <span>{item.deactivatedAt ? new Date(item.deactivatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Recently'}</span>
                          </div>
                          <span className="text-[10px] text-slate-400 block">{item.deactivatedReason}</span>
                        </td>
                        <td className="p-3 text-right font-bold text-indigo-700 whitespace-nowrap">
                          {item.manufacturedStock.toLocaleString('en-IN')} {item.unit}
                        </td>
                        <td className="p-3 text-right font-bold text-slate-800 whitespace-nowrap">
                          {item.soldStock.toLocaleString('en-IN')} {item.unit}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <span className={`font-bold ${item.remainingStock <= 10 ? 'text-rose-600' : 'text-slate-600'}`}>
                            {item.remainingStock.toLocaleString('en-IN')} {item.unit}
                          </span>
                        </td>
                        <td className="p-3 text-right font-bold text-slate-800 whitespace-nowrap">
                          ₹{item.totalRevenue.toLocaleString('en-IN')}
                        </td>
                        <td className="p-3 text-right text-slate-500 whitespace-nowrap">
                          ₹{item.totalCost.toLocaleString('en-IN')}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold text-[11px] ${
                            item.grossProfit >= 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}>
                            {item.grossProfit >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                            <span>₹{Math.abs(item.grossProfit).toLocaleString('en-IN')}</span>
                            <span className="text-[9px] opacity-75">({item.profitMarginPct}%)</span>
                          </span>
                        </td>
                        <td className="p-3 text-center pr-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleProductStatus({ id: item.id, name: item.name, isActive: false })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold rounded-xl transition-all cursor-pointer"
                            title="Reactivate Product"
                          >
                            <Power className="w-3 h-3 text-emerald-600" />
                            <span>Reactivate</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-rose-600"></div>
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-xs">
          <Inbox className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="font-bold text-slate-700 text-sm">No products found</h3>
          <p className="text-slate-400 text-xs mt-1">
            {statusTab === 'deactivated' 
              ? 'There are currently no deactivated products. All products are active.'
              : 'Try clearing your search or category filters.'}
          </p>
        </div>
      ) : viewMode === 'list' ? (
        <div className="bg-white border border-slate-150 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 text-xs">
            <span className="font-black text-slate-700 uppercase tracking-wider text-[11px]">
              Product Inventory & Stock Value List ({products.length} SKUs)
            </span>
            <span className="font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl text-[11px]">
              Total Stock Value: ₹{products.reduce((sum, p) => sum + ((Number(p.companyStock?.quantity || 0)) * (Number(p.price || 0))), 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                  <th className="p-3 pl-4">Product Details</th>
                  <th className="p-3">Category</th>
                  <th className="p-3 text-right">Dist. Price</th>
                  <th className="p-3 text-right">Stock Qty</th>
                  <th className="p-3 text-right">Stock Value</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {products.map((product) => {
                  const qty = Number(product.companyStock?.quantity || 0);
                  const unitPrice = Number(product.price || 0);
                  const stockVal = qty * unitPrice;
                  const img = product.imageUrl || product.image;
                  const finalSrc = img
                    ? (img.startsWith('http') || img.startsWith('data:') ? img : `${BACKEND_URL}${img.startsWith('/') ? '' : '/'}${img}`)
                    : null;
                  return (
                    <tr key={product.id} className="hover:bg-rose-50/30 transition-colors">
                      <td className="p-3 pl-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                            {finalSrc ? (
                              <img src={finalSrc} alt={product.name} className="w-full h-full object-cover" />
                            ) : (
                              <Package className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 truncate max-w-[220px]">{product.name}</p>
                            <p className="text-[10px] text-slate-400 font-semibold">
                              SKU: <span className="text-rose-600 font-mono">{product.sku}</span> • {product.weight || product.unit} • {product.gstPercent}% GST
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                          {product.category?.name || product.categoryName || 'General'}
                        </span>
                      </td>
                      <td className="p-3 text-right font-bold text-slate-800">
                        ₹{unitPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="p-3 text-right">
                        <span className={`font-black ${qty <= 20 ? 'text-rose-600' : 'text-slate-700'}`}>
                          {qty.toLocaleString('en-IN')} {product.unit}
                        </span>
                      </td>
                      <td className="p-3 text-right font-black text-emerald-700">
                        ₹{stockVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="p-3 text-center">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${
                          product.isActive !== false ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}>
                          {product.isActive !== false ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="p-3 pr-4">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => openEditModal(product)} className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer" title="Edit">
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => handleToggleProductStatus(product)} className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer" title={product.isActive !== false ? 'Deactivate' : 'Activate'}>
                            {product.isActive !== false ? <PowerOff className="w-3.5 h-3.5" /> : <Power className="w-3.5 h-3.5" />}
                          </button>
                          <button onClick={() => handleDeleteProduct(product.id)} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer" title="Delete">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
          {products.map((product) => (
            <div key={product.id} className="bg-white border border-slate-150 rounded-2xl shadow-sm overflow-hidden flex flex-col group hover:shadow-md transition-shadow">
              {/* Product Image */}
              <div className="h-32 sm:h-44 bg-slate-50 relative flex items-center justify-center border-b border-slate-100 overflow-hidden">
                {(() => {
                  const img = product.imageUrl || product.image;
                  const finalSrc = img
                    ? (img.startsWith('http') || img.startsWith('data:') ? img : `${BACKEND_URL}${img.startsWith('/') ? '' : '/'}${img}`)
                    : 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=600&q=80';
                  return (
                    <img
                      src={finalSrc}
                      alt={product.name || "Product Image"}
                      width="300"
                      height="300"
                      loading="lazy"
                      decoding="async"
                      className="object-cover h-full w-full group-hover:scale-105 transition-transform duration-300"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=600&q=80';
                      }}
                    />
                  );
                })()}
                
                <span className="absolute top-3 left-3 bg-white/95 backdrop-blur-sm border border-slate-200 text-[9px] font-black uppercase px-2.5 py-1 rounded-full text-rose-700 shadow-sm flex items-center gap-1">
                  <Tag className="w-2.5 h-2.5 text-rose-500" />
                  <span>{product.category?.name || product.categoryName || (typeof product.category === 'string' ? product.category : 'General')}</span>
                </span>

                <span className={`absolute top-3 right-3 backdrop-blur-sm border text-[8px] font-black uppercase px-2 py-0.5 rounded-full shadow-sm flex items-center gap-1 ${
                  product.isActive !== false
                    ? 'bg-emerald-50/95 border-emerald-200 text-emerald-700'
                    : 'bg-rose-50/95 border-rose-200 text-rose-700'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${product.isActive !== false ? 'bg-emerald-500' : 'bg-rose-500'}`}></span>
                  <span>{product.isActive !== false ? 'Active' : 'Deactivated'}</span>
                </span>
              </div>

              {/* Product details */}
              <div className="p-3 sm:p-5 flex-1 flex flex-col justify-between space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="block text-[9px] font-black text-rose-600 tracking-wider">SKU: {product.sku}</span>
                    <span className="text-[9px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md truncate max-w-[120px]" title={product.category?.name || product.categoryName || 'General'}>
                      {product.category?.name || product.categoryName || (typeof product.category === 'string' ? product.category : 'General')}
                    </span>
                  </div>
                  <h3 className="font-bold text-slate-800 text-xs truncate">{product.name}</h3>
                  <p className="text-[10px] text-slate-400 line-clamp-2 h-7">{product.description || 'No description provided.'}</p>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-500 font-medium">Dist. Price:</span>
                    <span className="font-black text-slate-800">₹{parseFloat(product.price).toFixed(2)} / {product.unit}</span>
                  </div>
                  <div className="flex justify-between items-center text-[10px]">
                    <span className="text-slate-400 font-medium">Tax rate:</span>
                    <span className="font-bold text-slate-600">{product.gstPercent}% GST</span>
                  </div>
                  <div className="flex justify-between items-center text-[10px]">
                    <span className="text-slate-400 font-medium">Warehouse Stock:</span>
                    <span className={`font-bold ${product.companyStock?.quantity <= 20 ? 'text-rose-600' : 'text-slate-600'}`}>
                      {product.companyStock?.quantity || 0} {product.unit}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-[10px]">
                    <span className="text-slate-400 font-medium">Stock Value:</span>
                    <span className="font-black text-emerald-700">
                      ₹{((Number(product.companyStock?.quantity || 0)) * (Number(product.price || 0))).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  {product.pacQuantity && (
                    <div className="flex justify-between items-center text-[10px]">
                      <span className="text-slate-400 font-medium">PAC (pcs/carton):</span>
                      <span className="font-bold text-indigo-600">📦 {product.pacQuantity}</span>
                    </div>
                  )}
                  {product.isActive === false && product.deactivatedAt && (
                    <div className="flex justify-between items-center text-[10px] bg-rose-50 px-2 py-1 rounded-lg border border-rose-100">
                      <span className="text-rose-600 font-semibold">Deactivated on:</span>
                      <span className="font-bold text-rose-800">
                        {new Date(product.deactivatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center space-x-1.5 pt-2">
                  <button
                    onClick={() => openEditModal(product)}
                    className="flex-1 inline-flex items-center justify-center space-x-1 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 py-1.5 rounded-xl text-[10px] font-bold cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                  <button
                    onClick={() => handleToggleProductStatus(product)}
                    title={product.isActive !== false ? 'Deactivate product in Website & E-Com' : 'Activate product in Website & E-Com'}
                    className={`inline-flex items-center justify-center space-x-1 px-2.5 py-1.5 rounded-xl text-[10px] font-bold border transition-colors cursor-pointer ${
                      product.isActive !== false
                        ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                    }`}
                  >
                    {product.isActive !== false ? (
                      <>
                        <PowerOff className="w-3 h-3 text-amber-600" />
                        <span>Deactivate</span>
                      </>
                    ) : (
                      <>
                        <Power className="w-3 h-3 text-emerald-600" />
                        <span>Activate</span>
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => handleDeleteProduct(product.id)}
                    className="inline-flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-100 p-1.5 rounded-xl cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Product Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-xl w-full rounded-2xl shadow-xl overflow-hidden animate-zoom-in my-8 max-h-[90vh] flex flex-col">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-rose-50">
              <h3 className="font-black text-slate-800 text-sm uppercase tracking-wide">Add Catalog Product</h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">Close</button>
            </div>
            
            <form onSubmit={handleAddProduct} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-500 font-bold mb-1">Product Name *</label>
                  <input type="text" required value={name} onChange={e => setName(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">SKU Code *</label>
                  <input type="text" required value={sku} onChange={e => setSku(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">Base Distributor Price (₹) *</label>
                  <input type="number" step="0.01" required value={price} onChange={e => setPrice(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">Retail MRP (₹, optional)</label>
                  <input type="number" step="0.01" value={mrp} onChange={e => setMrp(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">GST Tax Rate (%)</label>
                  <select value={gstPercent} onChange={e => setGstPercent(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none cursor-pointer">
                    <option value="0">0% GST</option>
                    <option value="5">5% GST (Standard Spices)</option>
                    <option value="12">12% GST (Processed Foods)</option>
                    <option value="18">18% GST (Luxury Items)</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-500 font-bold">Category *</label>
                    {!isAddingCategory && (
                      <button
                        type="button"
                        onClick={() => setIsAddingCategory(true)}
                        className="text-[10px] font-extrabold text-rose-600 hover:text-rose-700 hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>New Category</span>
                      </button>
                    )}
                  </div>
                  {isAddingCategory ? (
                    <div className="space-y-1.5 animate-fade-in bg-rose-50/50 p-2 border border-rose-200 rounded-xl">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Category name..."
                          value={newCategoryName}
                          onChange={e => setNewCategoryName(e.target.value)}
                          className="flex-1 p-2 text-xs bg-white border border-rose-300 focus:border-rose-500 rounded-lg focus:outline-none font-semibold text-slate-800"
                          autoFocus
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleCreateQuickCategory();
                            } else if (e.key === 'Escape') {
                              setIsAddingCategory(false);
                              setNewCategoryName('');
                            }
                          }}
                        />
                        <button
                          type="button"
                          disabled={creatingCategory || !newCategoryName.trim()}
                          onClick={handleCreateQuickCategory}
                          className="px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold text-xs shadow-xs disabled:opacity-50 cursor-pointer"
                        >
                          {creatingCategory ? 'Adding...' : 'Add'}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setIsAddingCategory(false); setNewCategoryName(''); }}
                          className="p-2 text-slate-400 hover:text-slate-600 hover:bg-white rounded-lg font-bold text-xs cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-400">Press Enter to save or Escape to cancel</p>
                    </div>
                  ) : (
                    <>
                      <select
                        required
                        value={categoryId}
                        onChange={e => {
                          if (e.target.value === '__NEW__') {
                            setIsAddingCategory(true);
                          } else {
                            setCategoryId(e.target.value);
                          }
                        }}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none cursor-pointer font-semibold text-slate-800"
                      >
                        <option value="">Select Category</option>
                        {categories.map(c => (
                          <option key={c.id || c._id} value={c.id || c._id}>{c.name}</option>
                        ))}
                        {Boolean(categoryId && !categories.some(c => String(c.id || c._id) === String(categoryId))) && (
                          <option value={categoryId}>
                            {categories.find(c => c.name?.toLowerCase() === String(categoryId).toLowerCase())?.name || currentProduct?.category?.name || currentProduct?.categoryName || categoryId}
                          </option>
                        )}
                        <option value="__NEW__" className="text-rose-600 font-bold">+ Add New Category...</option>
                      </select>
                      {Boolean(categoryId || currentProduct?.category?.name || currentProduct?.categoryName) && (
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                          <span>Current Category:</span>
                          <span className="font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                            {categories.find(c => String(c.id || c._id) === String(categoryId) || c.name?.toLowerCase() === String(categoryId).toLowerCase())?.name || currentProduct?.category?.name || currentProduct?.categoryName || categoryId}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">Unit of Measure</label>
                  <input type="text" value={unit} onChange={e => setUnit(e.target.value)} placeholder="e.g. KG, PCS, LTR" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">HSN Tax Code</label>
                  <input type="text" value={hsnCode} onChange={e => setHsnCode(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">Initial Warehouse Stock</label>
                  <input type="number" value={initialStock} onChange={e => setInitialStock(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">PAC — Pcs / Carton</label>
                  <input type="number" min="1" value={pacQuantity} onChange={e => setPacQuantity(e.target.value)} placeholder="e.g. 24 or 60" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">Product Photo</label>
                  <input type="file" accept="image/*" onChange={e => setImageFile(e.target.files[0])} className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-[10px] file:font-black file:bg-rose-50 file:text-rose-700 hover:file:bg-rose-100 cursor-pointer" />
                </div>
              </div>

              <div>
                <label className="block text-slate-500 font-bold mb-1">Description</label>
                <textarea value={description} onChange={e => setDescription(e.target.value)} rows="3" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"></textarea>
              </div>

              <div className="border-t border-slate-100 pt-4 mt-2">
                <h4 className="font-bold text-slate-800 text-xs mb-3 uppercase tracking-wide text-rose-600">E-Commerce Store Settings</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Custom URL Slug</label>
                    <input type="text" value={slug} onChange={e => setSlug(e.target.value)} placeholder="e.g. millet-porridge-mix" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Store Offer Price (₹)</label>
                    <input type="number" step="0.01" value={offerPrice} onChange={e => setOfferPrice(e.target.value)} placeholder="Promo retail price" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Net Weight</label>
                    <input type="text" value={weight} onChange={e => setWeight(e.target.value)} placeholder="e.g. 250g, 500g, 1L" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    {pacQuantity && weight && (
                      <div className="pt-6">
                        <p className="text-[10px] text-emerald-600 font-semibold bg-emerald-50 border border-emerald-100/50 rounded-xl px-3 py-2">
                          📦 1 carton = {pacQuantity} pcs × {weight}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center space-x-4 pt-6">
                    <label className="flex items-center space-x-2 font-bold text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={isFeatured} onChange={e => setIsFeatured(e.target.checked)} className="rounded border-slate-300 text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer" />
                      <span>Featured</span>
                    </label>
                    <label className="flex items-center space-x-2 font-bold text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={isNewArrival} onChange={e => setIsNewArrival(e.target.checked)} className="rounded border-slate-300 text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer" />
                      <span>New Arrival</span>
                    </label>
                    <label className="flex items-center space-x-2 font-bold text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={isOffer} onChange={e => setIsOffer(e.target.checked)} className="rounded border-slate-300 text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer" />
                      <span>On Offer</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Ingredients</label>
                    <textarea value={ingredients} onChange={e => setIngredients(e.target.value)} rows="2" placeholder="List of ingredients..." className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"></textarea>
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">How to Use</label>
                    <textarea value={howToUse} onChange={e => setHowToUse(e.target.value)} rows="2" placeholder="Directions of use..." className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"></textarea>
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Storage Instructions</label>
                    <textarea value={storage} onChange={e => setStorage(e.target.value)} rows="2" placeholder="e.g. Store in a cool, dry place..." className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"></textarea>
                  </div>
                </div>
              </div>

              <div className="pt-4">
                <button type="submit" className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold py-3 rounded-xl shadow-lg transition-all text-xs">
                  Create Catalog Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Product Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-xl w-full rounded-2xl shadow-xl overflow-hidden animate-zoom-in my-8 max-h-[90vh] flex flex-col">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-rose-50">
              <h3 className="font-black text-slate-800 text-sm uppercase tracking-wide">Edit Product SKU Details</h3>
              <button onClick={() => setShowEditModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">Close</button>
            </div>
            
            <form onSubmit={handleEditProduct} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-500 font-bold mb-1">Product Name</label>
                  <input type="text" required value={name} onChange={e => setName(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">SKU Code</label>
                  <input type="text" required value={sku} onChange={e => setSku(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">Base Price (₹) *</label>
                  <input type="number" step="0.01" required value={price} onChange={e => setPrice(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">MRP (₹)</label>
                  <input type="number" step="0.01" value={mrp} onChange={e => setMrp(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">GST Tax Rate (%)</label>
                  <select value={gstPercent} onChange={e => setGstPercent(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none cursor-pointer">
                    <option value="0">0% GST</option>
                    <option value="5">5% GST</option>
                    <option value="12">12% GST</option>
                    <option value="18">18% GST</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-500 font-bold">Category</label>
                    {!isAddingCategory && (
                      <button
                        type="button"
                        onClick={() => setIsAddingCategory(true)}
                        className="text-[10px] font-extrabold text-rose-600 hover:text-rose-700 hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>New Category</span>
                      </button>
                    )}
                  </div>
                  {isAddingCategory ? (
                    <div className="space-y-1.5 animate-fade-in bg-rose-50/50 p-2 border border-rose-200 rounded-xl">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="Category name..."
                          value={newCategoryName}
                          onChange={e => setNewCategoryName(e.target.value)}
                          className="flex-1 p-2 text-xs bg-white border border-rose-300 focus:border-rose-500 rounded-lg focus:outline-none font-semibold text-slate-800"
                          autoFocus
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleCreateQuickCategory();
                            } else if (e.key === 'Escape') {
                              setIsAddingCategory(false);
                              setNewCategoryName('');
                            }
                          }}
                        />
                        <button
                          type="button"
                          disabled={creatingCategory || !newCategoryName.trim()}
                          onClick={handleCreateQuickCategory}
                          className="px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold text-xs shadow-xs disabled:opacity-50 cursor-pointer"
                        >
                          {creatingCategory ? 'Adding...' : 'Add'}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setIsAddingCategory(false); setNewCategoryName(''); }}
                          className="p-2 text-slate-400 hover:text-slate-600 hover:bg-white rounded-lg font-bold text-xs cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-400">Press Enter to save or Escape to cancel</p>
                    </div>
                  ) : (
                    <>
                      <select
                        required
                        value={categoryId}
                        onChange={e => {
                          if (e.target.value === '__NEW__') {
                            setIsAddingCategory(true);
                          } else {
                            setCategoryId(e.target.value);
                          }
                        }}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 rounded-xl focus:outline-none cursor-pointer font-semibold text-slate-800"
                      >
                        <option value="">Select Category</option>
                        {categories.map(c => (
                          <option key={c.id || c._id} value={c.id || c._id}>{c.name}</option>
                        ))}
                        {Boolean(categoryId && !categories.some(c => String(c.id || c._id) === String(categoryId))) && (
                          <option value={categoryId}>
                            {categories.find(c => c.name?.toLowerCase() === String(categoryId).toLowerCase())?.name || currentProduct?.category?.name || currentProduct?.categoryName || categoryId}
                          </option>
                        )}
                        <option value="__NEW__" className="text-rose-600 font-bold">+ Add New Category...</option>
                      </select>
                      {Boolean(categoryId || currentProduct?.category?.name || currentProduct?.categoryName) && (
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                          <span>Current Category:</span>
                          <span className="font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                            {categories.find(c => String(c.id || c._id) === String(categoryId) || c.name?.toLowerCase() === String(categoryId).toLowerCase())?.name || currentProduct?.category?.name || currentProduct?.categoryName || categoryId}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">Unit</label>
                  <input type="text" value={unit} onChange={e => setUnit(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">HSN Code</label>
                  <input type="text" value={hsnCode} onChange={e => setHsnCode(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">PAC — Pcs / Carton</label>
                  <input type="number" min="1" value={pacQuantity} onChange={e => setPacQuantity(e.target.value)} placeholder="e.g. 24 or 60" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                </div>
                <div>
                  <label className="block text-slate-500 font-bold mb-1">Product Photo</label>
                  <input type="file" accept="image/*" onChange={e => setImageFile(e.target.files[0])} className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-[10px] file:font-black file:bg-rose-50 file:text-rose-700 hover:file:bg-rose-100 cursor-pointer" />
                </div>
              </div>

              <div>
                <label className="block text-slate-500 font-bold mb-1">Description</label>
                <textarea value={description} onChange={e => setDescription(e.target.value)} rows="3" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"></textarea>
              </div>

              <div className="border-t border-slate-100 pt-4 mt-2">
                <h4 className="font-bold text-slate-800 text-xs mb-3 uppercase tracking-wide text-rose-600">E-Commerce Store Settings</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Custom URL Slug</label>
                    <input type="text" value={slug} onChange={e => setSlug(e.target.value)} placeholder="e.g. millet-porridge-mix" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Store Offer Price (₹)</label>
                    <input type="number" step="0.01" value={offerPrice} onChange={e => setOfferPrice(e.target.value)} placeholder="Promo retail price" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Net Weight</label>
                    <input type="text" value={weight} onChange={e => setWeight(e.target.value)} placeholder="e.g. 250g, 500g, 1L" className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none" />
                  </div>
                  <div>
                    {pacQuantity && weight && (
                      <div className="pt-6">
                        <p className="text-[10px] text-emerald-600 font-semibold bg-emerald-50 border border-emerald-100/50 rounded-xl px-3 py-2">
                          📦 1 carton = {pacQuantity} pcs × {weight}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center space-x-4 pt-6">
                    <label className="flex items-center space-x-2 font-bold text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={isFeatured} onChange={e => setIsFeatured(e.target.checked)} className="rounded border-slate-300 text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer" />
                      <span>Featured</span>
                    </label>
                    <label className="flex items-center space-x-2 font-bold text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={isNewArrival} onChange={e => setIsNewArrival(e.target.checked)} className="rounded border-slate-300 text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer" />
                      <span>New Arrival</span>
                    </label>
                    <label className="flex items-center space-x-2 font-bold text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={isOffer} onChange={e => setIsOffer(e.target.checked)} className="rounded border-slate-300 text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer" />
                      <span>On Offer</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Ingredients</label>
                    <textarea value={ingredients} onChange={e => setIngredients(e.target.value)} rows="2" placeholder="List of ingredients..." className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"></textarea>
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">How to Use</label>
                    <textarea value={howToUse} onChange={e => setHowToUse(e.target.value)} rows="2" placeholder="Directions of use..." className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"></textarea>
                  </div>
                  <div>
                    <label className="block text-slate-500 font-bold mb-1">Storage Instructions</label>
                    <textarea value={storage} onChange={e => setStorage(e.target.value)} rows="2" placeholder="e.g. Store in a cool, dry place..." className="w-full p-2.5 bg-slate-50 border border-slate-200 focus:border-rose-500 focus:bg-white rounded-xl focus:outline-none"></textarea>
                  </div>
                </div>
              </div>

              <div className="pt-4">
                <button type="submit" className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold py-3 rounded-xl shadow-lg transition-all text-xs">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Bulk Upload Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white max-w-2xl w-full rounded-2xl shadow-xl overflow-hidden animate-zoom-in my-8 max-h-[90vh] flex flex-col">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-indigo-50">
              <div>
                <h3 className="font-black text-slate-800 text-sm uppercase tracking-wide">Bulk Upload Products</h3>
                <p className="text-[10px] text-slate-500 font-semibold mt-0.5">Upload a CSV file to add multiple products at once.</p>
              </div>
              <button 
                onClick={() => { setShowBulkModal(false); setBulkFile(null); setBulkResult(null); setBulkError(""); }} 
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                Close
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto flex-1 text-xs space-y-5">
              {/* Instructions and Download Template */}
              <div className="bg-slate-50 border border-slate-200/60 rounded-xl p-4 space-y-3">
                <h4 className="font-bold text-slate-700 text-xs flex items-center space-x-2">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  <span>CSV Formatting Instructions</span>
                </h4>
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  Your CSV file must include headers in the first row. Required columns are:
                  <span className="font-bold text-slate-700"> name, sku, price, gstPercent, category</span>.
                  Optional columns: <span className="text-slate-600">description, mrp, hsnCode, unit, minOrderQty, initialStock, weight, offerPrice, isFeatured, isNewArrival, isOffer, ingredients, howToUse, storage</span>.
                </p>
                <div className="pt-1">
                  <button
                    onClick={downloadTemplate}
                    className="inline-flex items-center space-x-1.5 text-indigo-600 hover:text-indigo-800 font-black text-[10px] uppercase bg-white border border-indigo-200 hover:border-indigo-300 px-3 py-1.5 rounded-lg shadow-sm transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Sample CSV Template</span>
                  </button>
                </div>
              </div>

              {/* Upload Form */}
              {!bulkResult && (
                <form onSubmit={handleBulkUpload} className="space-y-4">
                  <div className="border-2 border-dashed border-slate-200 rounded-2xl p-8 text-center flex flex-col items-center justify-center space-y-3 bg-slate-50/50 hover:bg-slate-50 transition-colors">
                    <Upload className="w-8 h-8 text-slate-400 stroke-1" />
                    <div className="space-y-1">
                      <p className="font-bold text-slate-700">Choose CSV File</p>
                      <p className="text-[10px] text-slate-400">Only standard CSV files are accepted.</p>
                    </div>
                    <input 
                      type="file" 
                      accept=".csv" 
                      onChange={e => { setBulkFile(e.target.files[0]); setBulkError(""); }} 
                      className="hidden" 
                      id="bulk-file-input" 
                    />
                    <label 
                      htmlFor="bulk-file-input" 
                      className="cursor-pointer bg-white border border-slate-200 hover:border-slate-300 px-4 py-2 rounded-xl text-xs font-bold text-slate-600 shadow-sm hover:shadow transition-all inline-block"
                    >
                      Select File
                    </label>
                    {bulkFile && (
                      <p className="text-[10px] text-emerald-600 font-bold bg-emerald-50 border border-emerald-100 rounded-full px-3 py-1 mt-2">
                        📄 {bulkFile.name} ({(bulkFile.size / 1024).toFixed(1)} KB)
                      </p>
                    )}
                  </div>

                  {bulkError && (
                    <div className="p-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-xl text-[10px] font-semibold flex items-center space-x-2">
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>{bulkError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={bulkUploading || !bulkFile}
                    className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-xl shadow-lg shadow-indigo-200 transition-all text-xs disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none flex items-center justify-center space-x-2"
                  >
                    {bulkUploading ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                        <span>Processing File...</span>
                      </>
                    ) : (
                      <span>Upload & Process CSV</span>
                    )}
                  </button>
                </form>
              )}

              {/* Upload Result / Summary */}
              {bulkResult && (
                <div className="space-y-4 animate-fade-in">
                  <div className="grid grid-cols-4 gap-3">
                    <div className="bg-slate-50 border border-slate-150 rounded-xl p-3 text-center">
                      <p className="text-slate-400 text-[10px] uppercase font-bold">Total Rows</p>
                      <p className="text-lg font-black text-slate-700 mt-1">{bulkResult.summary.total}</p>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 text-center">
                      <p className="text-emerald-500 text-[10px] uppercase font-bold">Created</p>
                      <p className="text-lg font-black text-emerald-700 mt-1">{bulkResult.summary.created}</p>
                    </div>
                    <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 text-center">
                      <p className="text-amber-500 text-[10px] uppercase font-bold">Skipped</p>
                      <p className="text-lg font-black text-amber-700 mt-1">{bulkResult.summary.skipped}</p>
                    </div>
                    <div className="bg-rose-50 border border-rose-100 rounded-xl p-3 text-center">
                      <p className="text-rose-500 text-[10px] uppercase font-bold">Errors</p>
                      <p className="text-lg font-black text-rose-700 mt-1">{bulkResult.summary.errors}</p>
                    </div>
                  </div>

                  <div className="border border-slate-150 rounded-xl overflow-hidden bg-white shadow-sm">
                    <div className="bg-slate-50 border-b border-slate-150 px-4 py-2 font-bold text-slate-700 text-[10px] uppercase tracking-wide">
                      Row-by-Row Upload Log
                    </div>
                    <div className="overflow-y-auto max-h-56 divide-y divide-slate-100 text-[10px]">
                      {bulkResult.results.map((r, index) => (
                        <div key={index} className="px-4 py-2.5 flex items-center justify-between hover:bg-slate-50">
                          <div className="space-y-0.5">
                            <span className="font-semibold text-slate-400">Row {r.row} </span>
                            <span className="font-bold text-slate-800">| {r.name} </span>
                            <span className="text-slate-500 text-[9px]">(SKU: {r.sku})</span>
                            <p className="text-slate-400 text-[9px] mt-0.5">{r.message}</p>
                          </div>
                          <div>
                            {r.status === 'created' && (
                              <span className="inline-flex items-center space-x-1 text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Created</span>
                              </span>
                            )}
                            {r.status === 'skipped' && (
                              <span className="inline-flex items-center space-x-1 text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                <span>Skipped</span>
                              </span>
                            )}
                            {r.status === 'error' && (
                              <span className="inline-flex items-center space-x-1 text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full font-bold">
                                <XCircle className="w-3 h-3" />
                                <span>Error</span>
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={() => { setBulkFile(null); setBulkResult(null); setBulkError(""); }}
                    className="w-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold py-2.5 rounded-xl transition-all"
                  >
                    Upload Another File
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
