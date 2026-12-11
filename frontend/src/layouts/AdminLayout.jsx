// src/layouts/AdminLayout.jsx
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation, Outlet } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import {
  LayoutDashboard,
  Users,
  ShoppingBag,
  Warehouse,
  BarChart3,
  Bell,
  LogOut,
  Menu,
  X,
  User,
  Truck,
  FileText,
  RotateCcw,
  TrendingUp,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Cable,
  Microscope,
  Tag,
  Globe,
  ShoppingCart,
  Image,
  MessageSquare,
  Settings,
  PackageSearch,
  Boxes,
  Package,
  Store,
  Receipt,
  Gift,
  Building2,
  Calculator,
  MapPin,
  ShieldCheck,
  Calendar,
  CalendarDays,
  Search,
  SlidersHorizontal,
  FileSignature,
  Home,
  ArrowRightLeft,
  Layers,
  UploadCloud,
  History
} from 'lucide-react';
import axios from 'axios';

// ─── Menu Items Configuration ────────────────────────────────────────────────
const getOverviewMenuItems = (unreadNotifications) => [
  { name: 'Dashboard',             path: '/admin/dashboard',           icon: LayoutDashboard, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER', 'B2B_MANAGER', 'SUPPORT_AGENT', 'FINANCE_OFFICER', 'VIEWER'] },
  {
    name: 'Notifications',
    path: '/admin/notifications',
    icon: Bell,
    badge: unreadNotifications,
    allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER', 'B2B_MANAGER', 'SUPPORT_AGENT', 'FINANCE_OFFICER', 'VIEWER']
  },
];

const getEcomMenuItems = () => [
  { name: 'Website Orders',     path: '/admin/ecom/orders',     icon: ShoppingCart,  isEcom: true, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Online Customers',  path: '/admin/ecom/customers',  icon: Users,         isEcom: true, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Combos & Offers',   path: '/admin/ecom/combos',     icon: Boxes,         isEcom: true, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Hero Banners',      path: '/admin/ecom/banners',    icon: Image,         isEcom: true, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Customer Reviews',  path: '/admin/ecom/reviews',    icon: MessageSquare, isEcom: true, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Web Content',       path: '/admin/ecom/content',    icon: FileText,      isEcom: true, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Ecom Reports',      path: '/admin/ecom/reports',    icon: BarChart3,     isEcom: true, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Ecom Analytics',    path: '/admin/ecom/analytics',  icon: TrendingUp,    isEcom: true, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Store Settings',    path: '/admin/ecom/settings',   icon: Settings,      isEcom: true, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
];

const getRndMenuItems = () => [
  { name: 'R&D',                   path: '/admin/rnd',                 icon: Microscope, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Raw Material Category', path: '/admin/raw-material-categories', icon: Layers, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  {
    name: 'Products',
    icon: ShoppingBag,
    allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'],
    subItems: [
      { name: 'All Products', path: '/admin/products',   icon: ShoppingBag },
      { name: 'Categories',   path: '/admin/categories', icon: Tag }
    ]
  },
];

const getInventoryMenuItems = () => [
  { name: 'Multi Inventory',              path: '/admin/inventories',    icon: Boxes, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Material Issue for Products',  path: '/admin/material-issue', icon: ArrowRightLeft, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
];

const getStockMenuItems = () => [
  { name: 'Warehouse Stock',       path: '/admin/inventory',           icon: Warehouse, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Stock Transfers',       path: '/admin/transfers',           icon: Truck, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
];

const getVendorMenuItems = () => [
  { name: 'Vendors',               path: '/admin/vendors',             icon: Building2, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'] },
  { name: 'Procurement & POs',     path: '/admin/procurement',         icon: Package, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'] },
  { name: 'Supply Categories',     path: '/admin/vendor-categories',   icon: Tag, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'] },
  { name: 'Price Movement / Analysis', path: '/admin/vendor-price-analysis', icon: TrendingUp, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'] },
];

const getSalesMarketingMenuItems = (licensing) => {
  const fieldSubItems = [
    { name: 'Marketing Calendar', path: '/admin/marketing-calendar', icon: CalendarDays, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'Retail Stores & Outlets', path: '/admin/retail-stores', icon: Store, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'Sales Executives', path: '/admin/sales-team', icon: Users, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'Beats & Routes', path: '/admin/beats', icon: MapPin, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'Beat Allocation', path: '/admin/beat-allocation', icon: Calendar, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'Field Orders', path: '/admin/field-orders', icon: ShoppingCart, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'Store Visits', path: '/admin/store-visits', icon: Truck, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'Collections Ledger', path: '/admin/sales-collections', icon: Receipt, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'] },
    { name: 'Approvals Hub', path: '/admin/sales-approvals', icon: ShieldCheck, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER'] },
    { name: 'DAR Audit', path: '/admin/sales-dar', icon: Calendar, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'Performance Matrix', path: '/admin/sales-performance', icon: TrendingUp, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'Competitor Intel', path: '/admin/competitor-intel', icon: Search, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'B2C Stalls', path: '/admin/stalls', icon: Store, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
    { name: 'B2C Stores', path: '/admin/b2c-stores', icon: ShoppingBag, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  ].filter(item => {
    if (item.path === '/admin/stalls' && !licensing.enableB2cStall) return false;
    if ((item.path === '/admin/store-visits' || item.path === '/admin/sales-team' || item.path === '/admin/beats' || item.path === '/admin/beat-allocation' || item.path === '/admin/field-orders' || item.path === '/admin/sales-collections' || item.path === '/admin/sales-approvals' || item.path === '/admin/sales-dar' || item.path === '/admin/sales-performance' || item.path === '/admin/competitor-intel' || item.path === '/admin/marketing-calendar' || item.path === '/admin/retail-stores') && !licensing.enableFieldSales) return false;
    return true;
  });

  return [
    {
      name: 'B2B Sales',
      icon: Users,
      allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'],
      subItems: [
        { name: 'Dealers',             path: '/admin/dealers',             icon: Users },
        { name: 'Agreement Templates', path: '/admin/agreement-templates', icon: FileSignature },
        { name: 'Order Requests',      path: '/admin/requests',            icon: FileText }
      ]
    },
    {
      name: 'Price Simulator',
      path: '/admin/price-simulator',
      icon: Calculator,
      allowedStaffRoles: ['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']
    },
    {
      name: 'Field Sales',
      icon: Store,
      allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'],
      subItems: fieldSubItems
    }
  ];
};

const getFinanceMenuItems = () => [
  { name: 'Invoice Ledger',        path: '/admin/invoice-ledger',      icon: FileText, allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER'] },
  { name: 'Invoice Template',      path: '/admin/invoice-template',    icon: SlidersHorizontal, allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER'] },
  { name: 'Agreement Templates',   path: '/admin/agreement-templates', icon: FileSignature, allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER'] },
  { name: 'Expenses Log',          path: '/admin/expenses',            icon: Receipt, allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER'] },
  { name: 'Offer Expenses',        path: '/admin/offers',              icon: Gift, allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER'] },
];

const getSupportMenuItems = () => [
  { name: 'Tickets / Support',     path: '/admin/services',            icon: HelpCircle, allowedStaffRoles: ['ADMIN', 'SUPPORT_AGENT'] },
  { name: 'Returns Log',           path: '/admin/returns',             icon: RotateCcw, allowedStaffRoles: ['ADMIN', 'SUPPORT_AGENT', 'B2B_MANAGER'] },
];

const getAnalyticsMenuItems = () => [
  { name: 'Reports',               path: '/admin/reports',             icon: BarChart3, allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER'] },
  { name: 'Forecasting',           path: '/admin/forecasting',         icon: TrendingUp, allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER'] },
  { name: 'Analytics',             path: '/admin/analytics',           icon: BarChart3, allowedStaffRoles: ['ADMIN', 'FINANCE_OFFICER'] },
  { name: 'Ecom Reports',          path: '/admin/ecom/reports',        icon: BarChart3, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
  { name: 'Ecom Analytics',        path: '/admin/ecom/analytics',      icon: TrendingUp, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
];

const getIntegrationMenuItems = () => [
  { name: 'Channel Integration', path: '/admin/channel-integration', icon: Cable, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
];

const getSystemMenuItems = () => [
  { name: 'Bulk Data Upload',       path: '/admin/bulk-upload',         icon: UploadCloud, allowedStaffRoles: ['ADMIN', 'B2B_MANAGER'] },
  { name: 'Audit Trail & History', path: '/admin/audit-history',       icon: History, allowedStaffRoles: ['ADMIN'] },
  { name: 'Privilege Management',  path: '/admin/users',               icon: Settings, allowedStaffRoles: ['ADMIN'] },
  { name: 'Store Settings',        path: '/admin/ecom/settings',       icon: Settings, allowedStaffRoles: ['ADMIN', 'ECOM_MANAGER'] },
];

const getAllMenuItems = (unreadNotifications, licensing = { enableB2cStall: true, enableFieldSales: true }) => [
  ...getOverviewMenuItems(unreadNotifications),
  ...getRndMenuItems(),
  ...getInventoryMenuItems(),
  ...getVendorMenuItems(),
  ...getStockMenuItems(),
  ...getSalesMarketingMenuItems(licensing),
  ...getFinanceMenuItems(),
  ...getEcomMenuItems(),
  ...getSupportMenuItems(),
  ...getAnalyticsMenuItems(),
  ...getIntegrationMenuItems(),
  ...getSystemMenuItems(),
];

// Backward compatibility alias
const getCrmMenuItems = (unreadNotifications) => getAllMenuItems(unreadNotifications);

// ─── Reusable Nav Item Components ────────────────────────────────────────────

function NavLink({ item, onLinkClick }) {
  const location = useLocation();
  const isActive = location.pathname === item.path;
  const Icon = item.icon;
  return (
    <Link
      to={item.path}
      onClick={onLinkClick}
      className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl font-medium text-sm transition-all duration-200 ${
        isActive
          ? 'bg-rose-50 text-rose-700 shadow-sm border border-rose-100/50 font-bold'
          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
      }`}
    >
      <div className="flex items-center space-x-3">
        <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-rose-600' : 'text-slate-400'}`} />
        <span>{item.name}</span>
      </div>
      {item.badge > 0 && (
        <span className="bg-rose-600 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
          {item.badge}
        </span>
      )}
    </Link>
  );
}

function NavLinkEcom({ item, onLinkClick }) {
  const location = useLocation();
  const isActive = location.pathname === item.path;
  const Icon = item.icon;
  return (
    <Link
      to={item.path}
      onClick={onLinkClick}
      className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl font-medium text-sm transition-all duration-200 ${
        isActive
          ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100/50 font-bold'
          : 'text-slate-600 hover:bg-blue-50/40 hover:text-blue-800'
      }`}
    >
      <div className="flex items-center space-x-3">
        <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
        <span>{item.name}</span>
      </div>
      {item.badge > 0 && (
        <span className="bg-blue-600 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
          {item.badge}
        </span>
      )}
    </Link>
  );
}

function NavGroup({ item, submenusOpen, toggleSubmenu, onLinkClick, forceOpen }) {
  const location = useLocation();
  const isOpen = forceOpen || !!submenusOpen[item.name];
  const isAnySubActive = item.subItems?.some(sub => location.pathname === sub.path);
  const ParentIcon = item.icon;
  return (
    <div className="space-y-1">
      <button
        onClick={() => toggleSubmenu(item.name)}
        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl font-medium text-sm transition-all duration-200 cursor-pointer ${
          isAnySubActive
            ? 'bg-rose-50/70 text-rose-800 font-bold border border-rose-100/30 shadow-sm'
            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <div className="flex items-center space-x-3">
          <ParentIcon className={`w-4 h-4 flex-shrink-0 ${isAnySubActive ? 'text-rose-600' : 'text-slate-400'}`} />
          <span>{item.name}</span>
        </div>
        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
      {isOpen && (
        <div className="pl-6 space-y-1 transition-all">
          {item.subItems?.map((sub) => {
            const SubIcon = sub.icon;
            const isSubActive = location.pathname === sub.path;
            return (
              <Link
                key={sub.name}
                to={sub.path}
                onClick={onLinkClick}
                className={`flex items-center space-x-3 px-3.5 py-2 rounded-lg font-medium text-xs transition-all duration-200 ${
                  isSubActive
                    ? 'bg-rose-50/50 text-rose-700 font-bold'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                <SubIcon className={`w-3.5 h-3.5 flex-shrink-0 ${isSubActive ? 'text-rose-600' : 'text-slate-400'}`} />
                <span>{sub.name}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Section Label ────────────────────────────────────────────────────────────
function SectionLabel({ label, color = 'slate' }) {
  const colorMap = {
    slate: 'text-slate-400 border-slate-200',
    blue:  'text-blue-400  border-blue-100',
    rose:  'text-rose-500  border-rose-100',
  };
  return (
    <div className={`flex items-center gap-2 px-3 pt-3 pb-1`}>
      <span className={`text-[10px] font-bold uppercase tracking-widest ${colorMap[color].split(' ')[0]}`}>
        {label}
      </span>
      <div className={`flex-1 border-t ${colorMap[color].split(' ')[1]}`} />
    </div>
  );
}

function SidebarNav({ submenusOpen, toggleSubmenu, onLinkClick, unreadNotifications, staffRole, licensing = { enableB2cStall: true, enableFieldSales: true } }) {
  const [navSearch, setNavSearch] = useState('');

  const overviewItems = getOverviewMenuItems(unreadNotifications);
  const ecomItems = getEcomMenuItems();
  const rndItems = getRndMenuItems();
  const inventoryItems = getInventoryMenuItems();
  const stockItems = getStockMenuItems();
  const vendorItems = getVendorMenuItems();
  const salesMarketingItems = getSalesMarketingMenuItems(licensing);
  const financeItems = getFinanceMenuItems();
  const supportItems = getSupportMenuItems();
  const analyticsItems = getAnalyticsMenuItems();
  const integrationItems = getIntegrationMenuItems();
  const systemItems = getSystemMenuItems();

  const sections = [
    { label: 'Overview', items: overviewItems, color: 'slate' },
    { label: 'R&D Department', items: rndItems, color: 'rose' },
    { label: 'Inventory', items: inventoryItems, color: 'slate' },
    { label: 'Vendor & Procurement', items: vendorItems, color: 'slate' },
    { label: 'Stock Management', items: stockItems, color: 'slate' },
    { label: 'Sales & Marketing', items: salesMarketingItems, color: 'rose' },
    { label: 'Finance & Accounting', items: financeItems, color: 'slate' },
    { label: 'E-Commerce (Online Store)', items: ecomItems, color: 'blue' },
    { label: 'Customer Support', items: supportItems, color: 'slate' },
    { label: 'Analytics & Reports', items: analyticsItems, color: 'blue' },
    { label: 'Integrations', items: integrationItems, color: 'slate' },
    { label: 'System & Settings', items: systemItems, color: 'slate' }
  ];

  const query = navSearch.toLowerCase().trim();

  // Filter sections and items based on search query
  const filteredSections = sections.map(section => {
    if (!query) return section;

    const filteredItems = section.items
      .map(item => {
        if (item.subItems) {
          const parentMatches = item.name.toLowerCase().includes(query);
          const matchingSubs = item.subItems.filter(sub => sub.name.toLowerCase().includes(query));

          if (parentMatches) {
            return item;
          }
          if (matchingSubs.length > 0) {
            return { ...item, subItems: matchingSubs };
          }
          return null;
        }

        return item.name.toLowerCase().includes(query) ? item : null;
      })
      .filter(Boolean);

    return { ...section, items: filteredItems };
  }).filter(section => section.items.length > 0);

  const totalResults = filteredSections.reduce((acc, s) => acc + s.items.length, 0);

  const renderNavSection = (label, items, color = 'slate') => {
    if (!items || items.length === 0) return null;
    const isEcom = (color === 'blue' && label.toLowerCase().includes('e-commerce')) || false;
    return (
      <div key={label} className="space-y-0.5">
        <SectionLabel label={label} color={color} />
        {items.map((item) =>
          item.subItems ? (
            <NavGroup
              key={item.name}
              item={item}
              submenusOpen={submenusOpen}
              toggleSubmenu={toggleSubmenu}
              onLinkClick={onLinkClick}
              forceOpen={Boolean(query)}
            />
          ) : isEcom || item.isEcom ? (
            <NavLinkEcom key={item.name} item={item} onLinkClick={onLinkClick} />
          ) : (
            <NavLink key={item.name} item={item} onLinkClick={onLinkClick} />
          )
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Sidebar Search Bar */}
      <div className="px-3.5 pt-3 pb-2 shrink-0 border-b border-slate-100">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder="Search menu or pages..."
            className="w-full bg-slate-50 hover:bg-slate-100/70 focus:bg-white text-slate-800 placeholder-slate-400 text-xs rounded-xl pl-8 pr-7 py-2 border border-slate-200/90 focus:border-rose-400 focus:outline-none transition-all shadow-2xs"
          />
          {navSearch && (
            <button
              type="button"
              onClick={() => setNavSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200 cursor-pointer"
              title="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3.5 py-2 space-y-2 overflow-y-auto">
        {totalResults === 0 && query ? (
          <div className="py-8 px-4 text-center">
            <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-400 mx-auto flex items-center justify-center mb-2">
              <Search className="w-4 h-4" />
            </div>
            <p className="text-xs font-bold text-slate-700">No menu items found</p>
            <p className="text-[11px] text-slate-400 mt-0.5">No results matching "{navSearch}"</p>
            <button
              type="button"
              onClick={() => setNavSearch('')}
              className="mt-3 px-3 py-1.5 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer transition-colors"
            >
              Clear Search
            </button>
          </div>
        ) : (
          filteredSections.map(section => renderNavSection(section.label, section.items, section.color))
        )}
      </nav>
    </div>
  );
}

// ─── Main Layout ──────────────────────────────────────────────────────────────
export default function AdminLayout() {
  const { user, logout, fetchCurrentUser } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [licensing, setLicensing] = useState({ enableB2cStall: true, enableFieldSales: true });
  const isDashboard = location.pathname === '/admin/dashboard' || location.pathname === '/admin';
  const isBillingActive = location.pathname.startsWith('/admin/invoice') || location.pathname === '/admin/price-simulator';
  const isProductStockActive = location.pathname === '/admin/products' || location.pathname === '/admin/inventory' || location.pathname === '/admin/categories' || location.pathname === '/admin/inventories' || location.pathname === '/admin/material-issue';
  const isSummaryActive = location.pathname === '/admin/reports' || location.pathname === '/admin/analytics';

  const [submenusOpen, setSubmenusOpen] = useState(() => {
    const allItems = getAllMenuItems(0, { enableB2cStall: true, enableFieldSales: true });
    const initial = {};
    allItems.forEach(item => {
      if (item.subItems && item.subItems.some(sub => sub.path === location.pathname)) {
        initial[item.name] = true;
      }
    });
    return initial;
  });

  const toggleSubmenu = (name) => {
    setSubmenusOpen(prev => ({ ...prev, [name]: !prev[name] }));
  };

  const getActivePageName = () => {
    const allItems = getAllMenuItems(0, licensing);
    for (const item of allItems) {
      if (item.path === location.pathname) return item.name;
      if (item.subItems) {
        const sub = item.subItems.find(s => s.path === location.pathname);
        if (sub) return sub.name;
      }
    }
    return 'Admin Panel';
  };

  useEffect(() => {
    fetchCurrentUser();
    fetchNotificationsCount();
    fetchLicensingSettings();

    const handleStorageChange = () => {
      fetchLicensingSettings();
    };
    window.addEventListener('storage', handleStorageChange);

    const interval = setInterval(fetchNotificationsCount, 30000);
    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const fetchLicensingSettings = async () => {
    try {
      const res = await axios.get('/ecom/settings');
      if (res.data.success && res.data.settings) {
        setLicensing({
          enableB2cStall: res.data.settings.enableB2cStall !== false,
          enableFieldSales: res.data.settings.enableFieldSales !== false
        });
      }
    } catch {
      // silent fail
    }
  };

  const fetchNotificationsCount = async () => {
    try {
      const res = await axios.get('/notifications');
      const unread = res.data.data.filter(n => !n.isRead).length;
      setUnreadNotifications(unread);
    } catch {
      // silent fail
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50 flex">
      {/* Sidebar Nav (Only shown when not on Dashboard on desktop) */}
      {!isDashboard && (
        <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0 h-screen sticky top-0 overflow-hidden">
          {/* Logo / Header area for Sidebar */}
          <div className="h-16 border-b border-slate-200 flex items-center px-6 shrink-0">
            <Link to="/admin/dashboard" className="flex items-center space-x-2.5">
              <img src="/logo.png" alt="Mansara Foods" className="h-9 w-auto object-contain" />
              <span className="font-black text-slate-800 text-sm tracking-wide uppercase">Mansara CRM</span>
            </Link>
          </div>
          {/* Nav Items */}
          <SidebarNav
            submenusOpen={submenusOpen}
            toggleSubmenu={toggleSubmenu}
            unreadNotifications={unreadNotifications}
            staffRole={user?.staffRole || 'ADMIN'}
            licensing={licensing}
          />
        </aside>
      )}

      {/* Mobile Drawer (Accessible from mobile downbar on any page) */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          {/* Sidebar content */}
          <div className="relative w-72 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col z-10 animate-slide-in-left border-r border-slate-200">
            {/* Drawer Header */}
            <div className="h-16 border-b border-slate-200 flex items-center justify-between px-5 shrink-0 bg-white">
              <div className="flex items-center space-x-2.5">
                <img src="/logo.png" alt="Mansara Foods" className="h-8 w-auto object-contain" />
                <span className="font-black text-slate-800 text-xs tracking-wide uppercase">Admin Menu</span>
              </div>
              <button 
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close Navigation Menu"
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mobile User Profile & Notification Bar */}
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="min-w-0 pr-2">
                <p className="text-xs font-bold text-slate-800 truncate">{user?.name || 'Administrator'}</p>
                <span className="text-[9px] bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full font-bold uppercase inline-block mt-0.5">
                  {user?.staffRole || user?.role || 'ADMIN'}
                </span>
              </div>
              <Link
                to="/admin/notifications"
                onClick={() => setMobileMenuOpen(false)}
                className="relative p-2 text-slate-500 hover:text-rose-600 hover:bg-white rounded-lg border border-slate-200/60"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 bg-rose-600 text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center">
                    {unreadNotifications}
                  </span>
                )}
              </Link>
            </div>

            {/* Navigation links */}
            <SidebarNav
              submenusOpen={submenusOpen}
              toggleSubmenu={toggleSubmenu}
              onLinkClick={() => setMobileMenuOpen(false)}
              unreadNotifications={unreadNotifications}
              staffRole={user?.staffRole || 'ADMIN'}
              licensing={licensing}
            />

            {/* Mobile Drawer Logout */}
            <div className="p-4 border-t border-slate-200 bg-white shrink-0">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleLogout();
                }}
                className="w-full flex items-center justify-center space-x-2 py-2.5 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl transition-all cursor-pointer border border-rose-200/50"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Main Content ── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden h-[100dvh]">
        {/* Top Header - Hidden on mobile UI as top navbar is replaced by downbar */}
        <header className="hidden lg:flex h-16 bg-white border-b border-slate-200 items-center justify-between px-6 z-10 shrink-0">
          <div className="flex items-center space-x-4">
            {isDashboard ? (
              <div className="flex items-center space-x-2.5">
                <img src="/logo.png" alt="Mansara Foods" className="h-10 w-auto object-contain" />
                <span className="font-bold text-slate-800 text-base tracking-wide uppercase">Mansara CRM</span>
              </div>
            ) : (
              <div className="flex items-center space-x-3">
                <Link
                  to="/admin/dashboard"
                  aria-label="Return to Admin Dashboard"
                  className="p-2 text-slate-500 hover:text-rose-600 hover:bg-slate-50 rounded-xl transition-all duration-200 cursor-pointer flex items-center justify-center border border-slate-100/50"
                  title="Return to Dashboard"
                >
                  <LayoutDashboard className="w-4.5 h-4.5" />
                </Link>
                <h1 className="text-base font-bold text-slate-800 md:text-lg tracking-tight">
                  {getActivePageName()}
                </h1>
              </div>
            )}
          </div>
          <div className="flex items-center space-x-4">
            <Link
              to="/admin/notifications"
              aria-label="View Notifications"
              className="relative p-2 text-slate-500 hover:text-rose-600 hover:bg-slate-50 rounded-xl transition-all duration-200 cursor-pointer flex items-center justify-center border border-slate-100/50"
              title="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white text-[9px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white animate-pulse">
                  {unreadNotifications}
                </span>
              )}
            </Link>

            <div className="text-right hidden sm:block">
              <p className="text-xs font-bold text-slate-800">{user?.name || 'Administrator'}</p>
              <span className="text-[9px] bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full font-bold uppercase text-rose-700">
                {user?.staffRole || user?.role}
              </span>
            </div>
            <button
              onClick={handleLogout}
              aria-label="Sign out of account"
              className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition-all duration-200 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto p-3 sm:p-6 md:p-8 pb-24 lg:pb-8">
          <Outlet />
        </main>
      </div>

      {/* ── Mobile Downbar (Bottom Navigation Bar) ── */}
      <nav 
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xl border-t border-slate-200 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] px-1.5 pt-1 pb-[max(0.4rem,env(safe-area-inset-bottom))] flex items-center justify-around"
      >
        {/* 1. Home */}
        <Link
          to="/admin/dashboard"
          onClick={() => setMobileMenuOpen(false)}
          className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-0.5 rounded-xl transition-all duration-200 active:scale-95 ${
            isDashboard
              ? 'text-rose-600 font-bold'
              : 'text-slate-500 hover:text-slate-800 font-medium'
          }`}
        >
          <div className={`p-1 rounded-lg transition-colors ${isDashboard ? 'bg-rose-50 text-rose-600' : ''}`}>
            <Home className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-[9px] sm:text-[10px] tracking-tight leading-none mt-1 truncate max-w-full">Home</span>
        </Link>

        {/* 2. Invoice Billing */}
        <Link
          to="/admin/price-simulator"
          onClick={() => setMobileMenuOpen(false)}
          className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-0.5 rounded-xl transition-all duration-200 active:scale-95 ${
            isBillingActive
              ? 'text-rose-600 font-bold'
              : 'text-slate-500 hover:text-slate-800 font-medium'
          }`}
        >
          <div className={`p-1 rounded-lg transition-colors ${isBillingActive ? 'bg-rose-50 text-rose-600' : ''}`}>
            <Receipt className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-[9px] sm:text-[10px] tracking-tight leading-none mt-1 truncate max-w-full">Billing</span>
        </Link>

        {/* 3. Product and Stock Page */}
        <Link
          to="/admin/products"
          onClick={() => setMobileMenuOpen(false)}
          className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-0.5 rounded-xl transition-all duration-200 active:scale-95 ${
            isProductStockActive
              ? 'text-rose-600 font-bold'
              : 'text-slate-500 hover:text-slate-800 font-medium'
          }`}
        >
          <div className={`p-1 rounded-lg transition-colors ${isProductStockActive ? 'bg-rose-50 text-rose-600' : ''}`}>
            <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-[9px] sm:text-[10px] tracking-tight leading-none mt-1 truncate max-w-full">Products</span>
        </Link>

        {/* 4. Summary */}
        <Link
          to="/admin/reports"
          onClick={() => setMobileMenuOpen(false)}
          className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-0.5 rounded-xl transition-all duration-200 active:scale-95 ${
            isSummaryActive
              ? 'text-rose-600 font-bold'
              : 'text-slate-500 hover:text-slate-800 font-medium'
          }`}
        >
          <div className={`p-1 rounded-lg transition-colors ${isSummaryActive ? 'bg-rose-50 text-rose-600' : ''}`}>
            <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <span className="text-[9px] sm:text-[10px] tracking-tight leading-none mt-1 truncate max-w-full">Summary</span>
        </Link>

        {/* 5. Menu Icon */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(prev => !prev)}
          className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-0.5 rounded-xl transition-all duration-200 active:scale-95 cursor-pointer relative ${
            mobileMenuOpen
              ? 'text-rose-600 font-bold'
              : 'text-slate-500 hover:text-slate-800 font-medium'
          }`}
        >
          <div className={`p-1 rounded-lg transition-colors relative ${mobileMenuOpen ? 'bg-rose-50 text-rose-600' : ''}`}>
            <Menu className="w-4 h-4 sm:w-5 sm:h-5" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-rose-600 text-white text-[8px] font-black w-3.5 h-3.5 rounded-full flex items-center justify-center">
                {unreadNotifications}
              </span>
            )}
          </div>
          <span className="text-[9px] sm:text-[10px] tracking-tight leading-none mt-1 truncate max-w-full">Menu</span>
        </button>
      </nav>
    </div>
  );
}
