// src/pages/admin/RnDPage.jsx
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Microscope,
  Plus,
  Search,
  Beaker,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Sparkles,
  Calculator,
  ShieldCheck,
  Scale,
  Package,
  Award,
  Edit3,
  Trash2,
  ArrowRight,
  IndianRupee,
  RefreshCw,
  X
} from 'lucide-react';

const STATUS_META = {
  APPROVED: { label: 'Production Approved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', chip: 'bg-emerald-100 text-emerald-800' },
  LAB_TESTING: { label: 'Lab Testing', cls: 'bg-amber-50 text-amber-700 border-amber-200', chip: 'bg-amber-100 text-amber-800' },
  DRAFT: { label: 'Draft', cls: 'bg-slate-100 text-slate-600 border-slate-200', chip: 'bg-slate-100 text-slate-600' },
  ARCHIVED: { label: 'Archived', cls: 'bg-slate-100 text-slate-500 border-slate-200', chip: 'bg-slate-100 text-slate-500' }
};

const FSSAI_LABEL = {
  CERTIFIED_PASS: 'Certified Pass',
  LAB_TESTING: 'Lab Testing',
  DRAFT: 'Draft Stage',
  FAILED: 'Failed / Rework'
};

const EMPTY_FORM = {
  name: '',
  code: '',
  productId: '',
  productName: '',
  category: 'Malt & Health Mix',
  version: '1.0',
  status: 'LAB_TESTING',
  fssaiStatus: 'LAB_TESTING',
  shelfLifeDays: 180,
  targetBatchKg: 100,
  expectedYieldPct: 95,
  trialNotes: '',
  ingredients: [
    { rawMaterialId: '', itemName: '', category: 'Grains & Millets', percentage: 60, costPerKg: 0 },
    { rawMaterialId: '', itemName: '', category: 'Spices & Flavor', percentage: 25, costPerKg: 0 },
    { rawMaterialId: '', itemName: '', category: 'Additive', percentage: 15, costPerKg: 0 }
  ],
  packaging: [
    { itemName: '250g Stand-up Laminated Pouch', unit: 'Pouches', ratioPerKg: 4, costPerUnit: 8 }
  ]
};

export default function RnDPage() {
  const navigate = useNavigate();
  const [formulations, setFormulations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [batchCalcKg, setBatchCalcKg] = useState(100);
  const [liveMaterials, setLiveMaterials] = useState([]);
  const [liveProducts, setLiveProducts] = useState([]);
  const [liveCategories, setLiveCategories] = useState([]);
  const [banner, setBanner] = useState({ text: '', type: '' });
  const detailSectionRef = useRef(null);

  // Create / Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formState, setFormState] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Log Trial Batch Modal
  const [showTrialModal, setShowTrialModal] = useState(false);
  const [trialForm, setTrialForm] = useState({ batchKg: 50, actualYieldKg: 47, moisturePct: 4.2, outcome: 'PASS', notes: '' });
  const [savingTrial, setSavingTrial] = useState(false);

  const loadAll = async (preserveId = null) => {
    setLoading(true);
    try {
      const [rndRes, rawRes, invRes, prodRes, catRes] = await Promise.all([
        axios.get('/rnd'),
        axios.get('/raw-materials/items').catch(() => ({ data: { data: [] } })),
        axios.get('/inventory/company').catch(() => ({ data: { data: [] } })),
        axios.get('/products', { params: { limit: 250 } }).catch(() => ({ data: { data: [] } })),
        axios.get('/products/categories').catch(() => ({ data: { data: [] } }))
      ]);
      const list = rndRes.data?.data || [];
      setFormulations(list);

      const rmCatalog = Array.isArray(rawRes.data?.data) ? rawRes.data.data : [];
      const invStock = (Array.isArray(invRes.data?.data) ? invRes.data.data : []).filter(
        s => s.category !== 'WIP' && s.category !== 'Finished Goods' && s.itemName
      );
      const rmMap = new Map();
      rmCatalog.forEach(m => {
        const key = String(m.name || '').trim().toLowerCase();
        if (key) rmMap.set(key, m);
      });
      invStock.forEach(s => {
        const key = String(s.itemName || '').trim().toLowerCase();
        if (key && !rmMap.has(key)) {
          rmMap.set(key, {
            id: s.id || s._id,
            name: s.itemName,
            categoryName: s.category || 'Warehouse Raw',
            costPerUnit: s.costPerUnit || 0
          });
        }
      });
      setLiveMaterials(Array.from(rmMap.values()));

      setLiveProducts(prodRes.data?.data || []);
      setLiveCategories(catRes.data?.data || catRes.data?.categories || []);

      const nextTarget =
        (preserveId && list.find(f => f.id === preserveId)) ||
        (selectedId && list.find(f => f.id === selectedId)) ||
        list[0] ||
        null;
      if (nextTarget) {
        setSelectedId(nextTarget.id);
        setBatchCalcKg(nextTarget.targetBatchKg || 100);
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      setBanner({ text: err.response?.data?.message || 'Failed to load R&D formulations', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const selectedFormulation = useMemo(
    () => formulations.find(f => f.id === selectedId) || null,
    [formulations, selectedId]
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return formulations.filter(f => {
      const matchSearch =
        !q ||
        (f.name || '').toLowerCase().includes(q) ||
        (f.code || '').toLowerCase().includes(q) ||
        (f.productName || '').toLowerCase().includes(q);
      const matchStatus = statusFilter === 'all' || f.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [formulations, search, statusFilter]);

  const handleSelectFormulation = (form) => {
    setSelectedId(form.id);
    setBatchCalcKg(form.targetBatchKg || 100);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setTimeout(() => detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    setFormState({
      ...EMPTY_FORM,
      ingredients: EMPTY_FORM.ingredients.map(i => ({ ...i })),
      packaging: EMPTY_FORM.packaging.map(p => ({ ...p }))
    });
    setShowModal(true);
  };

  const openEditModal = (form) => {
    setEditingId(form.id);
    setFormState({
      name: form.name || '',
      code: form.code || '',
      productId: form.productId || '',
      productName: form.productName || '',
      category: form.category || 'General',
      version: form.version || '1.0',
      status: form.status || 'LAB_TESTING',
      fssaiStatus: form.fssaiStatus || 'LAB_TESTING',
      shelfLifeDays: form.shelfLifeDays || 180,
      targetBatchKg: form.targetBatchKg || 100,
      expectedYieldPct: form.expectedYieldPct || 95,
      trialNotes: form.trialNotes || '',
      ingredients: (form.ingredients || []).map(i => ({
        rawMaterialId: i.rawMaterialId || '',
        itemName: i.itemName || i.name || '',
        category: i.category || 'Raw Material',
        percentage: i.percentage ?? 0,
        costPerKg: i.resolvedCostPerKg ?? i.costPerKg ?? 0
      })),
      packaging: (form.packaging || []).map(p => ({
        itemName: p.itemName || p.item || '',
        unit: p.unit || 'Pouches',
        ratioPerKg: p.ratioPerKg ?? 0,
        costPerUnit: p.costPerUnit ?? 0
      }))
    });
    setShowModal(true);
  };

  const handleProductPick = (prodId) => {
    const prod = liveProducts.find(p => (p.id || p._id) === prodId);
    if (!prod) {
      setFormState(prev => ({ ...prev, productId: '', productName: '' }));
      return;
    }
    setFormState(prev => ({
      ...prev,
      productId: prod.id || prod._id,
      productName: prod.name,
      name: prev.name || `${prod.name} Formulation`,
      category: prod.category?.name || prod.categoryName || prev.category
    }));
  };

  const handleIngredientSelect = (idx, rawName) => {
    const mat = liveMaterials.find(m => (m.name || '').toLowerCase() === rawName.toLowerCase());
    setFormState(prev => {
      const next = [...prev.ingredients];
      next[idx] = {
        ...next[idx],
        itemName: rawName,
        rawMaterialId: mat ? (mat.id || mat._id || '') : next[idx].rawMaterialId,
        category: mat?.categoryName || mat?.category?.name || next[idx].category,
        costPerKg: mat?.costPerUnit || mat?.unitPrice || next[idx].costPerKg
      };
      return { ...prev, ingredients: next };
    });
  };

  const ingredientSumPct = useMemo(
    () => Number((formState.ingredients || []).reduce((acc, i) => acc + (Number(i.percentage) || 0), 0).toFixed(2)),
    [formState.ingredients]
  );

  const handleSaveFormulation = async (e) => {
    e.preventDefault();
    setSaving(true);
    setBanner({ text: '', type: '' });
    try {
      const payload = {
        ...formState,
        shelfLifeDays: Number(formState.shelfLifeDays) || 180,
        targetBatchKg: Number(formState.targetBatchKg) || 100,
        expectedYieldPct: Number(formState.expectedYieldPct) || 95,
        ingredients: (formState.ingredients || []).filter(i => i.itemName?.trim()),
        packaging: (formState.packaging || []).filter(p => p.itemName?.trim())
      };
      const res = editingId
        ? await axios.put(`/rnd/${editingId}`, payload)
        : await axios.post('/rnd', payload);
      const savedId = res.data?.data?.id || editingId;
      setShowModal(false);
      setBanner({ text: res.data?.message || 'Formulation saved to database.', type: 'success' });
      await loadAll(savedId);
    } catch (err) {
      setBanner({ text: err.response?.data?.message || 'Failed to save formulation', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (id) => {
    try {
      const res = await axios.post(`/rnd/${id}/approve`);
      setBanner({ text: res.data?.message || 'Approved for commercial production.', type: 'success' });
      await loadAll(id);
    } catch (err) {
      setBanner({ text: err.response?.data?.message || 'Approval failed', type: 'error' });
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this recipe formulation?')) return;
    try {
      await axios.delete(`/rnd/${id}`);
      setBanner({ text: 'Formulation deleted.', type: 'success' });
      await loadAll();
    } catch (err) {
      setBanner({ text: err.response?.data?.message || 'Delete failed', type: 'error' });
    }
  };

  const handleLogTrial = async (e) => {
    e.preventDefault();
    if (!selectedFormulation) return;
    setSavingTrial(true);
    try {
      const res = await axios.post(`/rnd/${selectedFormulation.id}/trials`, trialForm);
      setShowTrialModal(false);
      setBanner({ text: res.data?.message || 'Trial batch logged.', type: 'success' });
      await loadAll(selectedFormulation.id);
    } catch (err) {
      setBanner({ text: err.response?.data?.message || 'Failed to log trial batch', type: 'error' });
    } finally {
      setSavingTrial(false);
    }
  };

  const handlePushToMaterialIssue = () => {
    if (!selectedFormulation) return;
    const expectedOutputKg = Number((((Number(batchCalcKg) || 0) * (Number(selectedFormulation.expectedYieldPct) || 95)) / 100).toFixed(2));
    navigate('/admin/material-issue', {
      state: {
        fromRnD: {
          formulationId: selectedFormulation.id,
          code: selectedFormulation.code,
          name: selectedFormulation.name,
          productId: selectedFormulation.productId || '',
          productName: selectedFormulation.productName || selectedFormulation.name,
          batchKg: Number(batchCalcKg) || 100,
          expectedOutputKg,
          expectedYieldPct: selectedFormulation.expectedYieldPct || 95,
          ingredients: (selectedFormulation.ingredients || []).map(ing => ({
            rawMaterialId: ing.rawMaterialId || '',
            itemName: ing.itemName,
            percentage: ing.percentage,
            requiredKg: Number((((Number(ing.percentage) || 0) / 100) * (Number(batchCalcKg) || 0)).toFixed(2))
          }))
        }
      }
    });
  };

  const batchSummary = useMemo(() => {
    if (!selectedFormulation) return { ingCost: 0, pkgCost: 0, totalCost: 0, yieldKg: 0, hasShortage: false };
    const kg = Math.max(1, Number(batchCalcKg) || 100);
    let ingCost = 0;
    let hasShortage = false;
    (selectedFormulation.ingredients || []).forEach(ing => {
      const reqKg = ((Number(ing.percentage) || 0) / 100) * kg;
      ingCost += reqKg * (Number(ing.resolvedCostPerKg) || 0);
      if (Number(ing.availableStock || 0) < reqKg) hasShortage = true;
    });
    let pkgCost = 0;
    (selectedFormulation.packaging || []).forEach(pkg => {
      const qty = Math.ceil((Number(pkg.ratioPerKg) || 0) * kg);
      pkgCost += qty * (Number(pkg.costPerUnit) || 0);
    });
    const yieldKg = Number(((kg * (Number(selectedFormulation.expectedYieldPct) || 95)) / 100).toFixed(1));
    return {
      ingCost: Math.round(ingCost),
      pkgCost: Math.round(pkgCost),
      totalCost: Math.round(ingCost + pkgCost),
      yieldKg,
      hasShortage
    };
  }, [selectedFormulation, batchCalcKg]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-800 tracking-tight flex items-center gap-2">
            <Microscope className="w-5 h-5 text-rose-600" />
            R&amp;D Lab &amp; Recipe Formulation (BOM)
          </h2>
          <p className="text-slate-500 text-xs mt-0.5">
            Persistent BOM recipes linked to Raw Materials, Product SKUs, Batch Costing, Lab Trials, and Material Issue.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => loadAll(selectedId)}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 font-bold text-xs px-3.5 py-2.5 rounded-xl cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Recipe Formulation
          </button>
        </div>
      </div>

      {banner.text && (
        <div className={`px-4 py-3 rounded-xl text-xs font-bold border flex items-center justify-between ${
          banner.type === 'error'
            ? 'bg-rose-50 border-rose-200 text-rose-700'
            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
        }`}>
          <span>{banner.text}</span>
          <button onClick={() => setBanner({ text: '', type: '' })} className="ml-2 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Overview Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3 shadow-xs">
          <div className="p-2.5 bg-rose-50 text-rose-600 rounded-xl"><Beaker className="w-5 h-5" /></div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Saved BOMs</p>
            <p className="text-lg font-black text-slate-800">{formulations.length}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3 shadow-xs">
          <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl"><ShieldCheck className="w-5 h-5" /></div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Approved</p>
            <p className="text-lg font-black text-slate-800">{formulations.filter(f => f.status === 'APPROVED').length}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3 shadow-xs">
          <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl"><Clock className="w-5 h-5" /></div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Lab Trials</p>
            <p className="text-lg font-black text-slate-800">{formulations.filter(f => f.status === 'LAB_TESTING').length}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3 shadow-xs">
          <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl"><Award className="w-5 h-5" /></div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Catalog Linked</p>
            <p className="text-lg font-black text-slate-800">{liveMaterials.length} RM • {liveProducts.length} SKUs</p>
          </div>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List (Sticky on desktop while scrolling long details) */}
        <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-6 lg:self-start">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search BOM, product, category..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-400"
                />
              </div>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="text-xs px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-600 focus:outline-none"
              >
                <option value="all">All Status</option>
                <option value="APPROVED">Approved</option>
                <option value="LAB_TESTING">Lab Testing</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-slate-400">Loading formulations...</div>
            ) : filtered.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">No formulations match your filter.</div>
            ) : (
              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {filtered.map(form => {
                  const isSelected = selectedFormulation?.id === form.id;
                  const meta = STATUS_META[form.status] || STATUS_META.LAB_TESTING;
                  return (
                    <div
                      key={form.id}
                      onClick={() => handleSelectFormulation(form)}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer space-y-2 ${
                        isSelected
                          ? 'bg-rose-50/70 border-rose-200 shadow-xs'
                          : 'bg-white border-slate-200 hover:border-rose-100 hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-bold text-rose-600 bg-rose-100/60 px-2 py-0.5 rounded-md">
                          {form.code}
                        </span>
                        <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${meta.chip}`}>
                          {meta.label}
                        </span>
                      </div>

                      <div>
                        <h4 className="font-bold text-slate-800 text-xs">{form.name}</h4>
                        <p className="text-[11px] text-slate-500">
                          {form.productName ? `SKU: ${form.productName}` : form.category} • v{form.version}
                        </p>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 pt-2 border-t border-slate-100">
                        <span>{(form.ingredients || []).length} Ingredients • Yield {form.expectedYieldPct || 95}%</span>
                        <span className="font-bold text-slate-700">₹{form.effectiveFinishedCostPerKg || 0}/kg</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Detail */}
        {selectedFormulation && (
          <div ref={detailSectionRef} className="lg:col-span-7 space-y-5 min-w-0">
            {/* Header Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="text-xs font-mono font-bold text-rose-600 bg-rose-50 px-2.5 py-0.5 rounded-lg border border-rose-100">
                      {selectedFormulation.code}
                    </span>
                    <span className="text-xs text-slate-400">v{selectedFormulation.version}</span>
                    {selectedFormulation.productName && (
                      <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-2 py-0.5 rounded-md">
                        Product: {selectedFormulation.productName}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-black text-slate-800 mt-1 break-words">{selectedFormulation.name}</h3>
                  <p className="text-xs text-slate-500">{selectedFormulation.category}</p>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => openEditModal(selectedFormulation)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 whitespace-nowrap cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button
                    onClick={() => {
                      setTrialForm({ batchKg: batchCalcKg, actualYieldKg: Math.round(batchCalcKg * ((selectedFormulation.expectedYieldPct || 95) / 100)), moisturePct: 4.5, outcome: 'PASS', notes: '' });
                      setShowTrialModal(true);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap cursor-pointer"
                  >
                    <Beaker className="w-3.5 h-3.5" /> Log Trial
                  </button>
                  {selectedFormulation.status !== 'APPROVED' && (
                    <button
                      onClick={() => handleApprove(selectedFormulation.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve BOM
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(selectedFormulation.id)}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 sm:border-transparent cursor-pointer shrink-0"
                    title="Delete Formulation"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">FSSAI Status</span>
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1 mt-0.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    {FSSAI_LABEL[selectedFormulation.fssaiStatus] || selectedFormulation.fssaiStatus}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Processing Yield</span>
                  <span className="text-xs font-bold text-slate-800 mt-0.5 block">{selectedFormulation.expectedYieldPct || 95}%</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Est. Shelf Life</span>
                  <span className="text-xs font-bold text-slate-800 mt-0.5 block">{selectedFormulation.shelfLifeDays} Days</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">BOM Cost / kg</span>
                  <span className="text-xs font-black text-emerald-700 mt-0.5 flex items-center gap-0.5">
                    <IndianRupee className="w-3 h-3" />{selectedFormulation.effectiveFinishedCostPerKg || 0} /kg
                  </span>
                </div>
              </div>

              {selectedFormulation.trialNotes && (
                <div className="bg-rose-50/40 border border-rose-100 p-3 rounded-xl text-xs space-y-1">
                  <span className="font-bold text-rose-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-rose-600" /> QC &amp; Trial Notes
                  </span>
                  <p className="text-slate-600 leading-relaxed">{selectedFormulation.trialNotes}</p>
                </div>
              )}
            </div>

            {/* Raw Material Breakdown with Live Stock & Cost */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-black text-slate-800 text-sm flex items-center gap-2">
                  <Scale className="w-4 h-4 text-rose-600" />
                  Raw Material Formulation &amp; Live Stock Check
                </h4>
                <span className="text-xs font-bold text-slate-500">
                  Total Mix: {(selectedFormulation.ingredients || []).reduce((acc, i) => acc + (Number(i.percentage) || 0), 0)}%
                </span>
              </div>

              {/* Mobile Ingredient Cards */}
              <div className="sm:hidden space-y-2">
                {(selectedFormulation.ingredients || []).map((ing, idx) => {
                  const reqKg = Number((((Number(ing.percentage) || 0) / 100) * (Number(batchCalcKg) || 1)).toFixed(2));
                  const avail = Number(ing.availableStock || 0);
                  const ok = avail >= reqKg;
                  return (
                    <div key={`mob-ing-${idx}`} className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-800">{ing.itemName}</p>
                          <p className="text-[10px] text-slate-400">{ing.category}</p>
                        </div>
                        <span className="font-mono font-black text-rose-600">{ing.percentage}%</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200/70">
                        <span className="font-bold text-slate-700">Need: {reqKg} kg</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                          {avail} {ing.stockUnit || 'kg'} {ok ? 'OK' : 'Low'}
                        </span>
                        <span className="font-mono text-slate-600">₹{ing.resolvedCostPerKg || 0}/kg</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Raw Material Table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase">
                      <th className="p-2.5">Ingredient</th>
                      <th className="p-2.5 text-right">Mix %</th>
                      <th className="p-2.5 text-right">Need ({batchCalcKg}kg)</th>
                      <th className="p-2.5 text-right">Live Stock</th>
                      <th className="p-2.5 text-right">Rate/kg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(selectedFormulation.ingredients || []).map((ing, idx) => {
                      const reqKg = Number((((Number(ing.percentage) || 0) / 100) * (Number(batchCalcKg) || 1)).toFixed(2));
                      const avail = Number(ing.availableStock || 0);
                      const ok = avail >= reqKg;
                      return (
                        <tr key={idx} className="hover:bg-slate-50/50">
                          <td className="p-2.5">
                            <div className="font-bold text-slate-800">{ing.itemName}</div>
                            <span className="text-[10px] text-slate-400">{ing.category}</span>
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-rose-600">{ing.percentage}%</td>
                          <td className="p-2.5 text-right font-mono font-bold text-slate-800">{reqKg} kg</td>
                          <td className="p-2.5 text-right font-mono font-bold">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] ${ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                              {avail} {ing.stockUnit || 'kg'} {ok ? 'OK' : 'Low'}
                            </span>
                          </td>
                          <td className="p-2.5 text-right font-mono text-slate-600">₹{ing.resolvedCostPerKg || 0}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Batch Calculator + Push to Material Issue */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-black text-slate-800 text-sm flex items-center gap-2">
                    <Calculator className="w-4 h-4 text-rose-600" />
                    Batch Costing &amp; Operations Handoff
                  </h4>
                  <p className="text-slate-400 text-xs mt-0.5">
                    Est. Output: <strong>{batchSummary.yieldKg} kg</strong> • Total BOM Cost: <strong>₹{batchSummary.totalCost.toLocaleString('en-IN')}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-600">Batch (kg):</label>
                  <input
                    type="number"
                    min="1"
                    value={batchCalcKg}
                    onChange={e => setBatchCalcKg(Math.max(1, Number(e.target.value)))}
                    className="w-24 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-rose-400"
                  />
                </div>
              </div>

              {batchSummary.hasShortage && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Some raw ingredients have lower live inventory than required for a {batchCalcKg} kg batch (rates use last/BOM cost).</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigate('/admin/procurement')}
                      className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[11px] cursor-pointer"
                    >
                      Raise PR
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/admin/inventories')}
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold text-[11px] cursor-pointer"
                    >
                      Add Stock
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-600 space-y-0.5">
                  <div>Ingredients Cost: <strong>₹{batchSummary.ingCost.toLocaleString('en-IN')}</strong></div>
                  <div>Packaging Cost: <strong>₹{batchSummary.pkgCost.toLocaleString('en-IN')}</strong></div>
                </div>
                <button
                  onClick={handlePushToMaterialIssue}
                  className={`inline-flex items-center justify-center gap-2 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xs cursor-pointer ${
                    batchSummary.hasShortage ? 'bg-amber-600 hover:bg-amber-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  <span>{batchSummary.hasShortage ? 'Push Available / Partial BOM' : 'Push Batch to Material Issue'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Packaging Specs */}
            {(selectedFormulation.packaging || []).length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-xs">
                <h4 className="font-black text-slate-800 text-sm flex items-center gap-2">
                  <Package className="w-4 h-4 text-rose-600" /> Packaging BOM Specs
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {selectedFormulation.packaging.map((pkg, idx) => {
                    const reqQty = Math.ceil((Number(pkg.ratioPerKg) || 0) * (Number(batchCalcKg) || 1));
                    return (
                      <div key={idx} className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-800 text-xs">{pkg.itemName}</p>
                          <p className="text-[10px] text-slate-400">{pkg.ratioPerKg} {pkg.unit}/kg • ₹{pkg.costPerUnit || 0}/unit</p>
                        </div>
                        <div className="text-right font-mono">
                          <span className="text-xs font-black text-slate-800 block">{reqQty} {pkg.unit}</span>
                          <span className="text-[9px] text-slate-400">for {batchCalcKg}kg</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Lab Trial Logs */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-black text-slate-800 text-sm">Lab &amp; Grinding Trial History</h4>
                <span className="text-[10px] font-bold text-slate-400">{(selectedFormulation.trialLogs || []).length} trials logged</span>
              </div>
              {(selectedFormulation.trialLogs || []).length === 0 ? (
                <p className="text-xs text-slate-400 italic">No trial runs logged yet. Click &ldquo;Log Trial&rdquo; above to record batch yield &amp; moisture.</p>
              ) : (
                <div className="space-y-2">
                  {selectedFormulation.trialLogs.map((t, idx) => (
                    <div key={idx} className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-800">
                          Input {t.batchKg} kg → Output {t.actualYieldKg} kg ({t.batchKg > 0 ? ((t.actualYieldKg / t.batchKg) * 100).toFixed(1) : 0}% yield)
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(t.date).toLocaleDateString('en-IN')} • {t.moisturePct != null ? `Moisture ${t.moisturePct}% • ` : ''}{t.notes || 'No remarks'}
                        </div>
                      </div>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full self-start sm:self-center ${
                        t.outcome === 'PASS' ? 'bg-emerald-100 text-emerald-700' : t.outcome === 'REWORK' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
                      }`}>
                        {t.outcome}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Formulation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl border border-slate-200 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">
                <Beaker className="w-4 h-4 text-rose-600" />
                {editingId ? 'Edit Recipe Formulation & BOM' : 'New Recipe Formulation & BOM'}
              </h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleSaveFormulation} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Link Finished Product SKU</label>
                  <select
                    value={formState.productId}
                    onChange={e => handleProductPick(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                  >
                    <option value="">-- Optional: Select Catalog SKU --</option>
                    {liveProducts.map(p => (
                      <option key={p.id || p._id} value={p.id || p._id}>{p.name} ({p.sku || 'SKU'})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Recipe / Formulation Name *</label>
                  <input
                    required
                    value={formState.name}
                    onChange={e => setFormState(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g. Ragi Choco Malt v2.0"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-rose-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category</label>
                  <input
                    list="rnd-categories-list"
                    value={formState.category}
                    onChange={e => setFormState(prev => ({ ...prev, category: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                  />
                  <datalist id="rnd-categories-list">
                    {liveCategories.map(c => <option key={c.id || c._id} value={c.name} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Version</label>
                  <input
                    value={formState.version}
                    onChange={e => setFormState(prev => ({ ...prev, version: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Shelf Life (Days)</label>
                  <input
                    type="number"
                    min="1"
                    value={formState.shelfLifeDays}
                    onChange={e => setFormState(prev => ({ ...prev, shelfLifeDays: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Yield %</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={formState.expectedYieldPct}
                    onChange={e => setFormState(prev => ({ ...prev, expectedYieldPct: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                  />
                </div>
              </div>

              {/* Ingredients Builder */}
              <div className="space-y-2 border border-slate-200 rounded-xl p-3 bg-slate-50/70">
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-800">Raw Material Ingredients ({ingredientSumPct}%)</span>
                  <button
                    type="button"
                    onClick={() => setFormState(prev => ({ ...prev, ingredients: [...prev.ingredients, { rawMaterialId: '', itemName: '', category: 'Raw Material', percentage: 0, costPerKg: 0 }] }))}
                    className="text-rose-600 font-bold hover:underline cursor-pointer"
                  >
                    + Add Ingredient
                  </button>
                </div>
                {ingredientSumPct !== 100 && (
                  <p className="text-[10px] font-bold text-amber-700">Note: Recipe percentages currently sum to {ingredientSumPct}% (recommended: 100%).</p>
                )}
                <datalist id="rnd-raw-materials-list">
                  {liveMaterials.map(m => <option key={m.id || m._id} value={m.name} />)}
                </datalist>
                {formState.ingredients.map((ing, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      list="rnd-raw-materials-list"
                      required
                      placeholder="Raw Material Name"
                      value={ing.itemName}
                      onChange={e => handleIngredientSelect(idx, e.target.value)}
                      className="col-span-5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      placeholder="Category"
                      value={ing.category}
                      onChange={e => {
                        const next = [...formState.ingredients];
                        next[idx] = { ...next[idx], category: e.target.value };
                        setFormState(prev => ({ ...prev, ingredients: next }));
                      }}
                      className="col-span-3 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      placeholder="%"
                      value={ing.percentage}
                      onChange={e => {
                        const next = [...formState.ingredients];
                        next[idx] = { ...next[idx], percentage: Number(e.target.value) };
                        setFormState(prev => ({ ...prev, ingredients: next }));
                      }}
                      className="col-span-2 px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-right font-bold"
                    />
                    <input
                      type="number"
                      min="0"
                      placeholder="₹/kg"
                      value={ing.costPerKg}
                      onChange={e => {
                        const next = [...formState.ingredients];
                        next[idx] = { ...next[idx], costPerKg: Number(e.target.value) };
                        setFormState(prev => ({ ...prev, ingredients: next }));
                      }}
                      className="col-span-1 px-1.5 py-1.5 bg-white border border-slate-200 rounded-lg text-right"
                      title="Cost per kg"
                    />
                    <button
                      type="button"
                      onClick={() => setFormState(prev => ({ ...prev, ingredients: prev.ingredients.filter((_, i) => i !== idx) }))}
                      className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Packaging Builder */}
              <div className="space-y-2 border border-slate-200 rounded-xl p-3 bg-slate-50/70">
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-800">Packaging BOM</span>
                  <button
                    type="button"
                    onClick={() => setFormState(prev => ({ ...prev, packaging: [...prev.packaging, { itemName: '', unit: 'Pouches', ratioPerKg: 4, costPerUnit: 5 }] }))}
                    className="text-rose-600 font-bold hover:underline cursor-pointer"
                  >
                    + Add Packaging
                  </button>
                </div>
                {formState.packaging.map((pkg, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      placeholder="Pouch / Carton Spec"
                      value={pkg.itemName}
                      onChange={e => {
                        const next = [...formState.packaging];
                        next[idx] = { ...next[idx], itemName: e.target.value };
                        setFormState(prev => ({ ...prev, packaging: next }));
                      }}
                      className="col-span-5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      placeholder="Unit"
                      value={pkg.unit}
                      onChange={e => {
                        const next = [...formState.packaging];
                        next[idx] = { ...next[idx], unit: e.target.value };
                        setFormState(prev => ({ ...prev, packaging: next }));
                      }}
                      className="col-span-2 px-2 py-1.5 bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Qty/kg"
                      value={pkg.ratioPerKg}
                      onChange={e => {
                        const next = [...formState.packaging];
                        next[idx] = { ...next[idx], ratioPerKg: Number(e.target.value) };
                        setFormState(prev => ({ ...prev, packaging: next }));
                      }}
                      className="col-span-2 px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-right"
                      title="Units per kg"
                    />
                    <input
                      type="number"
                      step="0.1"
                      placeholder="₹/unit"
                      value={pkg.costPerUnit}
                      onChange={e => {
                        const next = [...formState.packaging];
                        next[idx] = { ...next[idx], costPerUnit: Number(e.target.value) };
                        setFormState(prev => ({ ...prev, packaging: next }));
                      }}
                      className="col-span-2 px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-right"
                      title="Cost per unit"
                    />
                    <button
                      type="button"
                      onClick={() => setFormState(prev => ({ ...prev, packaging: prev.packaging.filter((_, i) => i !== idx) }))}
                      className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">QC &amp; Processing Notes</label>
                <textarea
                  rows={2}
                  value={formState.trialNotes}
                  onChange={e => setFormState(prev => ({ ...prev, trialNotes: e.target.value }))}
                  placeholder="Roasting temp, moisture target, sensory notes..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold rounded-xl cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-xs cursor-pointer">
                  {saving ? 'Saving...' : 'Save Formulation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Log Trial Modal */}
      {showTrialModal && selectedFormulation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <form onSubmit={handleLogTrial} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-2xl border border-slate-200 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-black text-slate-800 text-sm">Log Lab / Grinding Trial — {selectedFormulation.code}</h3>
              <button type="button" onClick={() => setShowTrialModal(false)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Input Batch (kg)</label>
                <input type="number" required min="1" step="0.1" value={trialForm.batchKg} onChange={e => setTrialForm({ ...trialForm, batchKg: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Actual Output (kg)</label>
                <input type="number" required min="0.1" step="0.1" value={trialForm.actualYieldKg} onChange={e => setTrialForm({ ...trialForm, actualYieldKg: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Moisture (%)</label>
                <input type="number" step="0.1" value={trialForm.moisturePct} onChange={e => setTrialForm({ ...trialForm, moisturePct: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Outcome</label>
                <select value={trialForm.outcome} onChange={e => setTrialForm({ ...trialForm, outcome: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl">
                  <option value="PASS">PASS</option>
                  <option value="REWORK">REWORK</option>
                  <option value="HOLD">HOLD</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Trial Notes</label>
              <textarea rows={2} value={trialForm.notes} onChange={e => setTrialForm({ ...trialForm, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl" placeholder="Roasting, sieve mesh, aroma..." />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowTrialModal(false)} className="px-3 py-2 bg-slate-100 rounded-xl font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={savingTrial} className="px-4 py-2 bg-rose-600 text-white rounded-xl font-bold cursor-pointer">
                {savingTrial ? 'Saving...' : 'Save Trial'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
