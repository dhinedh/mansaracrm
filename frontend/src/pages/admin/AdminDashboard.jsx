// src/pages/admin/AdminDashboard.jsx
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { hasStaffAccess } from '../../utils/permissions';
import {
  Users, ShoppingBag, Warehouse, Truck, FileText, RotateCcw,
  HelpCircle, BarChart3, TrendingUp, Bell, Tag, Cable, Microscope,
  Globe, ShoppingCart, Image, MessageSquare, Settings, PackageSearch,
  Boxes, Package, DollarSign, AlertCircle, BookOpen, UserCog,
  LayoutGrid, MapPin, X, Store, Receipt, Gift, Calculator,
  ShieldCheck, Calendar, Search, ArrowRightLeft, Wallet
} from 'lucide-react';

// ─── Top Quick Shortcuts & Finance Strip (Desktop Quick Bar per S.No 35) ─────
const topShortcuts = [
  { name: 'Price Simulator', path: '/admin/price-simulator', icon: Calculator, bg: 'bg-rose-50 text-rose-600', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'] },
  { name: 'Dealers',         path: '/admin/dealers',         icon: Users,      bg: 'bg-rose-50 text-rose-600', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Products',        path: '/admin/products',        icon: ShoppingBag,bg: 'bg-sky-50 text-sky-600', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Stock Mgmt',      path: '/admin/inventory',       icon: Warehouse,  bg: 'bg-teal-50 text-teal-600', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Inventories',     path: '/admin/inventories',     icon: Boxes,      bg: 'bg-amber-50 text-amber-700', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Invoice Ledger',  path: '/admin/invoice-ledger',  icon: FileText,   bg: 'bg-rose-50 text-rose-600', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER'] },
  { name: 'Expenses',        path: '/admin/expenses',        icon: Receipt,    bg: 'bg-emerald-50 text-emerald-700', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER', 'OPERATIONS_MANAGER', 'MARKETING_MANAGER'] },
  { name: 'Salary Module',   path: '/admin/salary',          icon: Wallet,     bg: 'bg-indigo-50 text-indigo-700', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER'] },
  { name: 'Offer Expenses',  path: '/admin/offers',          icon: Gift,       bg: 'bg-orange-50 text-orange-600', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER', 'MARKETING_MANAGER'] },
];

// ─── Mobile Simplified Groups (S.No 33 & 34) ──────────────────────────────────
const mobileOperationsTiles = [
  { name: 'Inventory Upload', path: '/admin/inventories',    icon: Boxes,          color: '#92400e', bg: '#fef3c7', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Stock Upload',     path: '/admin/inventory?tab=inward', icon: Warehouse, color: '#0f766e', bg: '#f0fdfa', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Formula & Work',   path: '/admin/material-issue', icon: ArrowRightLeft, color: '#be185d', bg: '#fdf2f8', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Ops Expenses',     path: '/admin/expenses',       icon: Receipt,        color: '#047857', bg: '#ecfdf5', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
];

const mobileMarketingTiles = [
  { name: 'Mktg Calendar',    path: '/admin/marketing-calendar', icon: Calendar, color: '#7c3aed', bg: '#faf5ff', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'MARKETING_MANAGER'] },
  { name: 'Retail Outlets',   path: '/admin/retail-stores',      icon: Store,    color: '#059669', bg: '#ecfdf5', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'MARKETING_MANAGER'] },
  { name: 'Offer Expenses',   path: '/admin/offers',             icon: Gift,     color: '#c2410c', bg: '#fff7ed', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER', 'MARKETING_MANAGER'] },
  { name: 'Mktg Expenses',    path: '/admin/expenses?category=MARKETING', icon: Receipt, color: '#be185d', bg: '#fdf2f8', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER', 'MARKETING_MANAGER'] },
];

// ─── Module Tiles Config (Desktop removes Dealers/Products/Stock/Inventories into Top Icons) ───
const crmModules = [
  { name: 'Dealers',         path: '/admin/dealers',             icon: Users,         color: '#e11d48', bg: '#fff1f2', desc: 'Manage distributor partners', hideOnDesktop: true, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Price Simulator', path: '/admin/price-simulator',     icon: Calculator,    color: '#e11d48', bg: '#fff1f2', desc: 'Margin calculator & pricing suite', hideOnMobile: true, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'] },
  { name: 'Products',        path: '/admin/products',            icon: ShoppingBag,   color: '#0369a1', bg: '#e0f2fe', desc: 'Product catalog & pricing', hideOnMobile: true, hideOnDesktop: true, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Categories',      path: '/admin/categories',          icon: Tag,           color: '#7c3aed', bg: '#ede9fe', desc: 'Product groupings', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Inventories',     path: '/admin/inventories',         icon: Boxes,         color: '#92400e', bg: '#fef3c7', desc: 'Raw materials, hold & scrap inventory', hideOnDesktop: true, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Stock Mgmt',      path: '/admin/inventory',           icon: Warehouse,     color: '#0f766e', bg: '#f0fdfa', desc: 'Finished warehouse goods & return receive', hideOnMobile: true, hideOnDesktop: true, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Order Requests',  path: '/admin/requests',            icon: FileText,      color: '#be185d', bg: '#fdf2f8', desc: 'Pending order queue', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Returns Log',     path: '/admin/reports?tab=returns', icon: RotateCcw,     color: '#b45309', bg: '#fffbeb', desc: 'Combined returns report inside Reports', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER'] },
  { name: 'Support Desk',    path: '/admin/services',            icon: HelpCircle,    color: '#065f46', bg: '#ecfdf5', desc: 'Customer service tickets', allowedStaffRoles: ['ADMIN', 'SUPPORT_AGENT'] },
  { name: 'Reports',         path: '/admin/reports',             icon: BarChart3,     color: '#6d28d9', bg: '#f5f3ff', desc: 'Business reports & exports', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER'] },
  { name: 'Forecasting',     path: '/admin/forecasting',         icon: TrendingUp,    color: '#0e7490', bg: '#ecfeff', desc: 'Demand & sales forecast', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER'] },
  { name: 'Analytics',       path: '/admin/analytics',           icon: BarChart3,     color: '#7c3aed', bg: '#faf5ff', desc: 'Deep data analytics', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER'] },
  { name: 'Notifications',   path: '/admin/notifications',       icon: Bell,          color: '#dc2626', bg: '#fef2f2', desc: 'System alerts & messages', allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER', 'B2B_MANAGER', 'SUPPORT_AGENT', 'FINANCE_OFFICER', 'OPERATIONS_MANAGER', 'MARKETING_MANAGER', 'VIEWER'] },
  { name: 'Channels',        path: '/admin/channel-integration', icon: Cable,         color: '#0891b2', bg: '#ecfeff', desc: 'Platform integrations', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'R&D Lab',         path: '/admin/rnd',                 icon: Microscope,    color: '#475569', bg: '#f8fafc', desc: 'Research & development', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER'] },
  { name: 'Invoice Ledger',  path: '/admin/invoice-ledger',      icon: FileText,      color: '#e11d48', bg: '#fff1f2', desc: 'B2B & B2C tax invoices ledger', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER'] },
  { name: 'Expenses',        path: '/admin/expenses',            icon: Receipt,       color: '#047857', bg: '#ecfdf5', desc: 'General business expense ledger', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER', 'OPERATIONS_MANAGER', 'MARKETING_MANAGER'] },
  { name: 'Salary Module',   path: '/admin/salary',              icon: Wallet,        color: '#4f46e5', bg: '#eef2ff', desc: 'Payroll & attendance proration', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER'] },
  { name: 'Offer Exp',       path: '/admin/offers',              icon: Gift,          color: '#c2410c', bg: '#fff7ed', desc: 'Promotional gift tracking', allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER', 'MARKETING_MANAGER'] },
  { name: 'Privileges',      path: '/admin/users',               icon: UserCog,       color: '#0f766e', bg: '#f0fdfa', desc: 'Manage access privileges & roles', allowedStaffRoles: ['ADMIN'] },
];

const fieldModules = [
  { name: 'Sales Executives', path: '/admin/sales-team',       icon: Users,        color: '#e11d48', bg: '#fff1f2', desc: 'Roster, credentials & monthly targets', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Beats & Routes',   path: '/admin/beats',            icon: MapPin,       color: '#2563eb', bg: '#eff6ff', desc: 'Territory beats & retail store mapping', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Collections',      path: '/admin/sales-collections',icon: Receipt,      color: '#d97706', bg: '#fffbeb', desc: 'Cash/UPI payments & settlement ledger', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'] },
  { name: 'Approvals Hub',    path: '/admin/sales-approvals',  icon: ShieldCheck,  color: '#dc2626', bg: '#fef2f2', desc: 'Margins, quotations & order amendments', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'] },
  { name: 'Store Visits',     path: '/admin/store-visits',     icon: Truck,        color: '#16a34a', bg: '#f0fdf4', desc: 'Manage store check-ins & spot billing', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'DAR Audit',        path: '/admin/sales-dar',        icon: Calendar,     color: '#7c3aed', bg: '#faf5ff', desc: 'Daily activity reports & shift verification', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Performance',      path: '/admin/sales-performance',icon: TrendingUp,   color: '#0891b2', bg: '#ecfeff', desc: 'MTD target tracking & rep leaderboards', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Competitor Intel', path: '/admin/competitor-intel', icon: Search,       color: '#4f46e5', bg: '#eef2ff', desc: 'Market pricing & scheme tracking', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'B2C Stalls',       path: '/admin/stalls',           icon: Store,        color: '#be185d', bg: '#fdf2f8', desc: 'Direct-to-customer stall events & billing', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'B2C Stores',       path: '/admin/b2c-stores',       icon: ShoppingBag,  color: '#059669', bg: '#ecfdf5', desc: 'Retail outlets directory & ledger', allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
];

const ecomModules = [
  { name: 'Website Orders', path: '/admin/ecom/orders',    icon: ShoppingCart,  color: '#059669', bg: '#ecfdf5', desc: 'Online customer orders', allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Customers',      path: '/admin/ecom/customers', icon: Users,         color: '#7c3aed', bg: '#faf5ff', desc: 'B2C customer database', allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Combos',         path: '/admin/ecom/combos',    icon: PackageSearch, color: '#dc2626', bg: '#fef2f2', desc: 'Product bundle deals', allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Banners',        path: '/admin/ecom/banners',   icon: Image,         color: '#d97706', bg: '#fffbeb', desc: 'Homepage visuals', allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Reviews',        path: '/admin/ecom/reviews',   icon: MessageSquare, color: '#0891b2', bg: '#ecfeff', desc: 'Customer feedback', allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Web Content',    path: '/admin/ecom/content',   icon: BookOpen,      color: '#4f46e5', bg: '#eef2ff', desc: 'Pages & descriptions', allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Store Settings', path: '/admin/ecom/settings',  icon: Settings,      color: '#475569', bg: '#f8fafc', desc: 'E-com configuration', allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Ecom Reports',   path: '/admin/ecom/reports',   icon: BarChart3,     color: '#065f46', bg: '#ecfdf5', desc: 'Online sales reports', allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER', 'FINANCE_OFFICER'] },
  { name: 'Ecom Analytics', path: '/admin/ecom/analytics', icon: TrendingUp,    color: '#1d4ed8', bg: '#eff6ff', desc: 'Traffic & conversion', allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER', 'FINANCE_OFFICER'] },
];

// ─── App Tile Component ───────────────────────────────────────────────────────
function AppTile({ module, onClick, badge }) {
  const Icon = module.icon;
  let visibility = 'flex';
  if (module.hideOnMobile && module.hideOnDesktop) visibility = 'hidden';
  else if (module.hideOnMobile) visibility = 'hidden lg:flex';
  else if (module.hideOnDesktop) visibility = 'flex lg:hidden';
  return (
    <button
      onClick={onClick}
      className={`group relative ${visibility} flex-col items-center text-center p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white border border-slate-100 hover:border-slate-200 hover:shadow-lg hover:-translate-y-1 transition-all duration-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-rose-300`}
      title={module.desc}
    >
      {badge > 0 && (
        <span className="absolute top-2 right-2 bg-rose-600 text-white text-[9px] font-black w-4.5 h-4.5 rounded-full flex items-center justify-center border border-white animate-pulse z-10 shadow-sm">
          {badge}
        </span>
      )}
      <div
        className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl flex items-center justify-center mb-2 sm:mb-3 shadow-sm group-hover:scale-110 transition-transform duration-200"
        style={{ backgroundColor: module.bg }}
      >
        <Icon style={{ color: module.color }} className="w-5 h-5 sm:w-7 sm:h-7" strokeWidth={1.8} />
      </div>
      <span className="text-[10px] sm:text-[11px] font-bold text-slate-700 leading-tight group-hover:text-slate-900 transition-colors line-clamp-2">
        {module.name}
      </span>
    </button>
  );
}

// ─── KPI Pill ─────────────────────────────────────────────────────────────────
function KpiPill({ icon: Icon, label, value, color }) {
  return (
    <div className="flex items-center gap-2 bg-white border border-slate-100 rounded-xl px-4 py-2.5 shadow-sm">
      <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ backgroundColor: color + '15' }}>
        <Icon className="w-3.5 h-3.5" style={{ color }} />
      </div>
      <div>
        <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400">{label}</p>
        <p className="text-sm font-black text-slate-800">{value}</p>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function AdminDashboard() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [licensing, setLicensing] = useState({ enableB2cStall: true, enableFieldSales: true });
  const [stats, setStats] = useState({
    productsCount: 0,
    dealersCount: 0,
    totalStock: 0,
    lowStockCount: 0
  });
  const [statsLoading, setStatsLoading] = useState(false);

  useEffect(() => {
    const fetchStats = () => {
      axios.get('/products', { params: { limit: 500, status: 'active' } }).then(prodRes => {
        const prods = prodRes.data?.data || [];
        setStats(prev => ({
          ...prev,
          productsCount: prodRes.data?.total !== undefined ? Math.max(prods.length, prodRes.data.total) : prods.length
        }));
      }).catch(err => console.error(err));

      axios.get('/inventory/company').then(stockRes => {
        const stocks = stockRes.data.data || [];
        const totalStock = stocks.reduce((acc, curr) => acc + (curr.quantity || 0), 0);
        const lowStockCount = stocks.filter(s => (s.quantity || 0) <= (s.minQuantity || 10)).length;
        setStats(prev => ({
          ...prev,
          totalStock,
          lowStockCount
        }));
      }).catch(err => console.error(err));

      if (!user?.staffRole || ['ADMIN', 'B2B_MANAGER'].includes(user.staffRole)) {
        axios.get('/dealers', { params: { limit: 500 } }).then(dealersRes => {
          const dealers = dealersRes.data.data || [];
          setStats(prev => ({ ...prev, dealersCount: dealers.length }));
        }).catch(err => console.error(err));
      }

      axios.get('/notifications').then(notifRes => {
        const notifications = notifRes.data.data || [];
        const unreadCount = notifications.filter(n => !n.isRead).length;
        setUnreadNotifications(unreadCount);
      }).catch(err => console.error(err));

      axios.get('/ecom/settings').then(settingsRes => {
        if (settingsRes.data?.success && settingsRes.data?.settings) {
          setLicensing({
            enableB2cStall: settingsRes.data.settings.enableB2cStall !== false,
            enableFieldSales: settingsRes.data.settings.enableFieldSales !== false
          });
        }
      }).catch(err => console.error(err));
    };

    fetchStats();
  }, []);

  return (
    <div className="space-y-8 animate-fade-in">
      {/* KPI Stats Cards - 4 compact square buttons in a single horizontal line */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-4">
        {statsLoading ? (
          Array(4).fill(0).map((_, idx) => (
            <div key={idx} className="bg-white border border-slate-150 rounded-xl sm:rounded-2xl p-2 sm:p-4 shadow-sm animate-pulse space-y-2 aspect-square sm:aspect-auto">
              <div className="w-7 h-7 sm:w-10 sm:h-10 bg-slate-100 rounded-lg sm:rounded-xl mx-auto sm:mx-0"></div>
              <div className="h-2.5 sm:h-3 bg-slate-100 rounded-full w-12 sm:w-20 mx-auto sm:mx-0"></div>
              <div className="h-4 sm:h-5 bg-slate-100 rounded-full w-8 sm:w-14 mx-auto sm:mx-0"></div>
            </div>
          ))
        ) : (
          <>
            <button
              onClick={() => navigate('/admin/products')}
              className="bg-white border border-slate-150 rounded-xl sm:rounded-2xl p-2 sm:p-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col items-center text-center sm:flex-row sm:text-left sm:items-center gap-1.5 sm:gap-3.5 animate-fade-in cursor-pointer w-full group min-w-0 overflow-hidden"
            >
              <div className="p-2 sm:p-3 bg-sky-50 rounded-xl shrink-0 group-hover:scale-110 transition-transform duration-200">
                <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 text-sky-600" />
              </div>
              <div className="min-w-0 w-full">
                <span className="block text-[8px] sm:text-[10px] font-black uppercase tracking-wider text-slate-400 truncate">Products</span>
                <div className="flex items-baseline justify-center sm:justify-start gap-0.5 sm:gap-1 mt-0.5 flex-wrap">
                  <span className="text-sm sm:text-xl font-black text-slate-800 leading-tight">{stats.productsCount}</span>
                  <span className="text-[9px] sm:text-xs font-bold text-slate-500 leading-tight">SKUs</span>
                </div>
              </div>
            </button>
            <button
              onClick={() => navigate('/admin/dealers')}
              className="bg-white border border-slate-150 rounded-xl sm:rounded-2xl p-2 sm:p-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col items-center text-center sm:flex-row sm:text-left sm:items-center gap-1.5 sm:gap-3.5 animate-fade-in cursor-pointer w-full group min-w-0 overflow-hidden"
            >
              <div className="p-2 sm:p-3 bg-rose-50 rounded-xl shrink-0 group-hover:scale-110 transition-transform duration-200">
                <Users className="w-4 h-4 sm:w-5 sm:h-5 text-rose-600" />
              </div>
              <div className="min-w-0 w-full">
                <span className="block text-[8px] sm:text-[10px] font-black uppercase tracking-wider text-slate-400 truncate">Dealers</span>
                <div className="flex items-baseline justify-center sm:justify-start gap-0.5 sm:gap-1 mt-0.5 flex-wrap">
                  <span className="text-sm sm:text-xl font-black text-slate-800 leading-tight">{stats.dealersCount}</span>
                  <span className="text-[9px] sm:text-xs font-bold text-slate-500 leading-tight">Active</span>
                </div>
              </div>
            </button>
            <button
              onClick={() => navigate('/admin/inventory')}
              className="bg-white border border-slate-150 rounded-xl sm:rounded-2xl p-2 sm:p-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col items-center text-center sm:flex-row sm:text-left sm:items-center gap-1.5 sm:gap-3.5 animate-fade-in cursor-pointer w-full group min-w-0 overflow-hidden"
            >
              <div className="p-2 sm:p-3 bg-emerald-50 rounded-xl shrink-0 group-hover:scale-110 transition-transform duration-200">
                <Boxes className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600" />
              </div>
              <div className="min-w-0 w-full">
                <span className="block text-[8px] sm:text-[10px] font-black uppercase tracking-wider text-slate-400 truncate">Total Stock</span>
                <div className="flex items-baseline justify-center sm:justify-start gap-0.5 sm:gap-1 mt-0.5 flex-wrap">
                  <span className="text-sm sm:text-xl font-black text-slate-800 leading-tight">{stats.totalStock.toLocaleString()}</span>
                  <span className="text-[9px] sm:text-xs font-bold text-slate-500 leading-tight">Units</span>
                </div>
              </div>
            </button>
            <button
              onClick={() => navigate('/admin/inventory', { state: { filter: 'low_stock' } })}
              className="bg-white border border-slate-150 rounded-xl sm:rounded-2xl p-2 sm:p-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col items-center text-center sm:flex-row sm:text-left sm:items-center gap-1.5 sm:gap-3.5 animate-fade-in cursor-pointer w-full group min-w-0 overflow-hidden"
            >
              <div className="p-2 sm:p-3 bg-amber-50 rounded-xl shrink-0 group-hover:scale-110 transition-transform duration-200">
                <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600" />
              </div>
              <div className="min-w-0 w-full">
                <span className="block text-[8px] sm:text-[10px] font-black uppercase tracking-wider text-slate-400 truncate">Low Stock</span>
                <div className="flex items-baseline justify-center sm:justify-start gap-0.5 sm:gap-1 mt-0.5 flex-wrap">
                  <span className={`text-sm sm:text-xl font-black leading-tight ${stats.lowStockCount > 0 ? 'text-amber-600 animate-pulse' : 'text-slate-800'}`}>
                    {stats.lowStockCount}
                  </span>
                  <span className={`text-[9px] sm:text-xs font-bold leading-tight ${stats.lowStockCount > 0 ? 'text-amber-600' : 'text-slate-500'}`}>
                    items
                  </span>
                </div>
              </div>
            </button>
          </>
        )}
      </div>

      {/* Desktop Top Quick Icons + Finance Strip */}
      {(() => {
        const visibleTopShortcuts = topShortcuts.filter(item => hasStaffAccess(user, item.allowedStaffRoles));
        if (visibleTopShortcuts.length === 0) return null;
        return (
          <div className="hidden lg:grid grid-cols-9 gap-2.5">
            {visibleTopShortcuts.map(item => {
              const Icon = item.icon;
              return (
                <button
                  key={item.name}
                  onClick={() => navigate(item.path)}
                  className="bg-white border border-slate-150 hover:border-rose-200 hover:shadow-md rounded-2xl p-3 flex flex-col items-center justify-center text-center gap-1.5 transition-all cursor-pointer group"
                >
                  <div className={`w-9 h-9 rounded-xl ${item.bg} flex items-center justify-center group-hover:scale-110 transition-transform`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] font-bold text-slate-700 leading-tight">{item.name}</span>
                </button>
              );
            })}
          </div>
        );
      })()}

      {/* CRM Modules Section */}
      {(() => {
        const visibleCrm = crmModules.filter(m => hasStaffAccess(user, m.allowedStaffRoles));
        if (visibleCrm.length === 0) return null;
        return (
          <div className="bg-white border border-slate-150 p-4 sm:p-6 rounded-2xl shadow-sm space-y-4">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <h2 className="text-xs font-black text-rose-700 uppercase tracking-widest flex items-center gap-2">
                <LayoutGrid className="w-4 h-4" /> CRM Management Modules
              </h2>
              <span className="text-[10px] text-slate-400 font-semibold hidden lg:inline">{visibleCrm.filter(m => !m.hideOnDesktop).length} Modules</span>
              <span className="text-[10px] text-slate-400 font-semibold lg:hidden">{visibleCrm.filter(m => !m.hideOnMobile).length} Modules</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-2.5 sm:gap-4">
              {visibleCrm.map(m => (
                <AppTile key={m.name} module={m} onClick={() => navigate(m.path)} badge={m.name === 'Notifications' ? unreadNotifications : 0} />
              ))}
            </div>
          </div>
        );
      })()}

      {/* Mobile Operations Group (S.No 33) */}
      {(() => {
        const visibleOps = mobileOperationsTiles.filter(m => hasStaffAccess(user, m.allowedStaffRoles));
        if (visibleOps.length === 0) return null;
        return (
          <div className="lg:hidden bg-white border border-slate-150 p-4 rounded-2xl shadow-sm space-y-3">
            <div className="border-b border-slate-100 pb-2.5 flex items-center justify-between">
              <h2 className="text-xs font-black text-teal-700 uppercase tracking-widest flex items-center gap-2">
                <Boxes className="w-4 h-4" /> Mobile — Operations
              </h2>
              <span className="text-[10px] text-slate-400 font-semibold">Stock &amp; Production</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {visibleOps.map(m => (
                <AppTile key={m.name} module={m} onClick={() => navigate(m.path)} />
              ))}
            </div>
          </div>
        );
      })()}

      {/* Mobile Marketing Group (S.No 34) */}
      {(() => {
        const visibleMktg = mobileMarketingTiles.filter(m => hasStaffAccess(user, m.allowedStaffRoles));
        if (visibleMktg.length === 0) return null;
        return (
          <div className="lg:hidden bg-white border border-slate-150 p-4 rounded-2xl shadow-sm space-y-3">
            <div className="border-b border-slate-100 pb-2.5 flex items-center justify-between">
              <h2 className="text-xs font-black text-purple-700 uppercase tracking-widest flex items-center gap-2">
                <Calendar className="w-4 h-4" /> Mobile — Marketing
              </h2>
              <span className="text-[10px] text-slate-400 font-semibold">Calendar &amp; Outlets</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {visibleMktg.map(m => (
                <AppTile key={m.name} module={m} onClick={() => navigate(m.path)} />
              ))}
            </div>
          </div>
        );
      })()}

      {/* E-Commerce Section */}
      {(() => {
        const visibleEcom = ecomModules.filter(m => hasStaffAccess(user, m.allowedStaffRoles));
        if (visibleEcom.length === 0) return null;
        return (
          <div className="bg-white border border-slate-150 p-4 sm:p-6 rounded-2xl shadow-sm space-y-4">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <h2 className="text-xs font-black text-blue-700 uppercase tracking-widest flex items-center gap-2">
                <LayoutGrid className="w-4 h-4" /> E-Commerce Modules
              </h2>
              <span className="text-[10px] text-slate-400 font-semibold">{visibleEcom.length} Modules</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-2.5 sm:gap-4">
              {visibleEcom.map(m => (
                <AppTile key={m.name} module={m} onClick={() => navigate(m.path)} />
              ))}
            </div>
          </div>
        );
      })()}

      {/* Stalls & Field Sales Section */}
      {(() => {
        const activeFieldModules = fieldModules.filter(m => {
          if (!hasStaffAccess(user, m.allowedStaffRoles)) return false;
          if (m.path === '/admin/stalls' && !licensing.enableB2cStall) return false;
          if (m.path === '/admin/store-visits' && !licensing.enableFieldSales) return false;
          return true;
        });

        if (activeFieldModules.length === 0) return null;

        return (
          <div className="bg-white border border-slate-150 p-4 sm:p-6 rounded-2xl shadow-sm space-y-4">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <h2 className="text-xs font-black text-rose-700 uppercase tracking-widest flex items-center gap-2">
                <LayoutGrid className="w-4 h-4" /> Stalls & Field Sales
              </h2>
              <span className="text-[10px] text-slate-400 font-semibold">{activeFieldModules.length} Modules</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-2.5 sm:gap-4">
              {activeFieldModules.map(m => (
                <AppTile key={m.name} module={m} onClick={() => navigate(m.path)} />
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
