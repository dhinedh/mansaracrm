// src/pages/sales/SalesProductsPage.jsx
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  Package, Search, DollarSign, Calculator, Tag, 
  CheckCircle2, Sparkles, AlertCircle, ShoppingBag, Send, Store 
} from 'lucide-react';
import PriceSimulatorPage from '../admin/PriceSimulatorPage';

export default function SalesProductsPage() {
  const location = useLocation();
  const navigate = useNavigate();

  // Determine initial subtab from URL
  const getInitialTab = () => {
    const p = window.location.pathname;
    if (p.includes('/pricing')) return 'simulator';
    if (p.includes('/schemes')) return 'schemes';
    if (p.includes('/margins')) return 'margins';
    return 'catalogue';
  };

  const [activeSubTab, setActiveSubTab] = useState(getInitialTab);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [schemes, setSchemes] = useState([]);
  const [shops, setShops] = useState([]);
  const [selectedShopId, setSelectedShopId] = useState('');
  const [storeStockMap, setStoreStockMap] = useState({});
  const [stockLoading, setStockLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  // Simulator state (Module 13)
  const [simProduct, setSimProduct] = useState(null);
  const [simDiscount, setSimDiscount] = useState(0);
  const [simMargin, setSimMargin] = useState(10);
  const [simQty, setSimQty] = useState(1);
  const [simResult, setSimResult] = useState(null);

  // Margin Request state (Module 14)
  const [marginReqProduct, setMarginReqProduct] = useState('');
  const [marginReqPercent, setMarginReqPercent] = useState('');
  const [marginReqRemarks, setMarginReqRemarks] = useState('');
  const [marginSubmitting, setMarginSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [catRes, schRes, shopsRes] = await Promise.all([
        axios.get('/field-sales/catalogue'),
        axios.get('/field-sales/schemes'),
        axios.get('/field-sales/shops').catch(() => ({ data: { success: false, data: [] } }))
      ]);

      if (catRes.data?.success) {
        setProducts(catRes.data.data.products || []);
        setCategories(catRes.data.data.categories || []);
        if (catRes.data.data.products?.length > 0) {
          setSimProduct(catRes.data.data.products[0]);
        }
      }
      if (schRes.data?.success) {
        setSchemes(schRes.data.data || []);
      }
      if (shopsRes.data?.success) {
        const shopList = shopsRes.data.data || [];
        setShops(shopList);
        if (shopList.length > 0) {
          setSelectedShopId(prev => prev || shopList[0]._id || shopList[0].id);
        }
      }
    } catch (err) {
      console.error('Error fetching catalogue:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedShopId) {
      setStoreStockMap({});
      return;
    }
    let cancelled = false;
    setStockLoading(true);
    axios.get(`/stores/${selectedShopId}/stock`)
      .then(res => {
        if (cancelled) return;
        const items = res.data?.data?.items || [];
        const map = {};
        items.forEach(item => {
          if (item.productId) {
            map[String(item.productId)] = item.currentStock ?? 0;
          }
        });
        setStoreStockMap(map);
      })
      .catch(err => {
        console.error('Error fetching store stock:', err);
        if (!cancelled) setStoreStockMap({});
      })
      .finally(() => {
        if (!cancelled) setStockLoading(false);
      });
    return () => { cancelled = true; };
  }, [selectedShopId]);

  // Sync activeSubTab when URL pathname changes
  useEffect(() => {
    const path = location.pathname;
    if (path.includes('/pricing')) {
      setActiveSubTab('simulator');
    } else if (path.includes('/schemes')) {
      setActiveSubTab('schemes');
    } else if (path.includes('/margins')) {
      setActiveSubTab('margins');
    } else if (path.includes('/catalogue') || path.includes('/stock')) {
      setActiveSubTab('catalogue');
    }
  }, [location.pathname]);

  const handleTabClick = (tab) => {
    setActiveSubTab(tab);
    if (tab === 'simulator') navigate('/sales/pricing');
    else if (tab === 'schemes') navigate('/sales/schemes');
    else if (tab === 'margins') navigate('/sales/margins');
    else navigate('/sales/catalogue');
  };

  const calculateLocally = (prod, marg, disc, qty) => {
    if (!prod) return null;
    const mrp = parseFloat(prod.mrp || 0);
    const m = parseFloat(marg || 10);
    const d = parseFloat(disc || 0);
    const q = parseInt(qty || 1, 10);

    const retailerPrice = mrp * (1 - (m / 100));
    const effectivePrice = retailerPrice * (1 - (d / 100));
    const orderVal = effectivePrice * q;
    const baseCost = parseFloat(prod.costPrice || (mrp * 0.55));
    const estProfit = (effectivePrice - baseCost) * q;

    return {
      product: { id: prod._id, name: prod.name, mrp },
      discountPercent: d,
      marginPercent: m,
      quantity: q,
      unitSellingPrice: Math.round(effectivePrice * 100) / 100,
      orderValue: Math.round(orderVal * 100) / 100,
      estimatedProfit: Math.round(estProfit * 100) / 100
    };
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Auto-calculate simulation on input change
  useEffect(() => {
    if (simProduct) {
      setSimResult(calculateLocally(simProduct, simMargin, simDiscount, simQty));
    }
  }, [simProduct, simMargin, simDiscount, simQty]);

  // Run price simulation calculation
  const handleCalculateSimulation = async () => {
    if (!simProduct) return;
    try {
      const res = await axios.post('/field-sales/simulate-price', {
        productId: simProduct._id,
        discountPercent: simDiscount,
        marginPercent: simMargin,
        quantity: simQty
      });
      if (res.data?.success) {
        setSimResult(res.data.data);
      }
    } catch (err) {
      console.error('Simulation error:', err);
    }
  };

  // Submit Margin Request
  const handleSubmitMarginRequest = async (e) => {
    e.preventDefault();
    if (!marginReqPercent) return;
    setMarginSubmitting(true);
    try {
      const res = await axios.post('/field-sales/margins/request', {
        productId: marginReqProduct || null,
        proposedMarginPercent: marginReqPercent,
        remarks: marginReqRemarks
      });
      if (res.data?.success) {
        alert('Margin approval request submitted to Admin!');
        setMarginReqPercent('');
        setMarginReqRemarks('');
      }
    } catch (err) {
      alert('Failed to submit margin request');
    } finally {
      setMarginSubmitting(false);
    }
  };

  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name?.toLowerCase().includes(search.toLowerCase());
    const matchesCat = selectedCategory === 'ALL' || p.categoryId === selectedCategory || p.category?._id === selectedCategory;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="space-y-6">
      {/* SubTab 1: Product Catalogue (Module 11, 12, 17) */}
      {activeSubTab === 'catalogue' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products by title..."
                className="w-full pl-11 pr-4 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500"
              />
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c._id} value={c._id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Store Selector */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2 text-slate-700">
              <Store className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="text-xs font-black uppercase tracking-wider">Select Store / Shop</span>
            </div>
            <select
              value={selectedShopId}
              onChange={(e) => setSelectedShopId(e.target.value)}
              className="w-full sm:w-80 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:border-amber-500 cursor-pointer"
            >
              {shops.length === 0 ? (
                <option value="">No assigned stores found</option>
              ) : (
                shops.map((shop) => (
                  <option key={shop._id || shop.id} value={shop._id || shop.id}>
                    {shop.name}{shop.city ? ` (${shop.city})` : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            {filteredProducts.length === 0 ? (
              <div className="p-12 text-center text-slate-400 text-xs font-bold">
                No products found matching your search.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-4">Product</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Stock Available</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProducts.map((p) => {
                      const stockQty = storeStockMap[String(p._id)] ?? 0;
                      const stockBadgeCls = stockQty === 0
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : stockQty <= 10
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                      return (
                        <tr key={p._id} className="hover:bg-amber-50/40 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                                {p.images?.[0] ? (
                                  <img src={p.images[0]} alt={p.name} className="w-full h-full object-cover" />
                                ) : (
                                  <Package className="w-4 h-4 text-slate-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="font-black text-slate-900 text-xs sm:text-sm truncate">{p.name}</div>
                                <div className="text-[11px] text-slate-500 truncate max-w-md">
                                  {p.sku ? <span className="font-mono font-semibold text-slate-600 mr-2">{p.sku}</span> : null}
                                  {p.category?.name ? <span className="text-slate-400">{p.category.name}</span> : null}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {!selectedShopId ? (
                              <span className="text-xs font-semibold text-slate-400">—</span>
                            ) : stockLoading ? (
                              <span className="text-xs font-semibold text-slate-400">Loading...</span>
                            ) : (
                              <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-black border ${stockBadgeCls}`}>
                                {stockQty} {p.unit || 'PCS'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SubTab 2: Price Simulator (Module 13 - Full Mansara B2B Simulator) */}
      {activeSubTab === 'simulator' && (
        <div className="w-full">
          <PriceSimulatorPage isSalesPerson={true} />
        </div>
      )}

      {/* SubTab 3: Trade Promotion & Schemes (Module 16) */}
      {activeSubTab === 'schemes' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {schemes.map((scheme) => (
            <div 
              key={scheme.id} 
              className="bg-white border border-amber-200 p-5 rounded-2xl flex flex-col justify-between relative overflow-hidden shadow-xs"
            >
              <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full blur-2xl pointer-events-none"></div>

              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-black uppercase mb-3">
                  <Tag className="w-3 h-3" />
                  <span>Active Scheme</span>
                </div>
                <h3 className="text-base font-black text-slate-900">{scheme.title}</h3>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">{scheme.description}</p>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">Valid Until:</span>
                <span className="font-mono text-emerald-600 font-bold">{scheme.validUntil}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SubTab 4: Margin Request & Approval (Module 14, 15) */}
      {activeSubTab === 'margins' && (
        <div className="max-w-xl mx-auto bg-white border border-slate-200 p-6 rounded-3xl space-y-5 shadow-xs">
          <div className="flex items-center gap-3 pb-3 border-b border-slate-200">
            <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl border border-amber-200">
              <DollarSign className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">Customer-Specific Margin Request</h3>
              <p className="text-xs text-slate-500">Submit special retailer margin request for Admin approval</p>
            </div>
          </div>

          <form onSubmit={handleSubmitMarginRequest} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">Applicable Product (Optional)</label>
              <select
                value={marginReqProduct}
                onChange={(e) => setMarginReqProduct(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              >
                <option value="">Apply to Entire Order / All Products</option>
                {products.map((p) => (
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">Proposed Margin Percentage (%) *</label>
              <input
                type="number"
                required
                value={marginReqPercent}
                onChange={(e) => setMarginReqPercent(e.target.value)}
                placeholder="e.g. 15"
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">Remarks & Commercial Justification</label>
              <textarea
                rows="3"
                value={marginReqRemarks}
                onChange={(e) => setMarginReqRemarks(e.target.value)}
                placeholder="High volume retail placement, competitor scheme match..."
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              ></textarea>
            </div>

            <button
              type="submit"
              disabled={marginSubmitting}
              className="w-full bg-amber-500 hover:bg-amber-600 text-white font-black py-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20 active:scale-95 transition-all"
            >
              <Send className="w-4 h-4" />
              <span>{marginSubmitting ? 'Submitting Request...' : 'Submit Margin for Approval'}</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
