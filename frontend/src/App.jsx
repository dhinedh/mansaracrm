// src/App.jsx
import React, { useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { hasStaffAccess } from './utils/permissions';

// Layouts
import AdminLayout from './layouts/AdminLayout';
import DealerLayout from './layouts/DealerLayout';

// Auth Pages
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const AccessDeniedPage = lazy(() => import('./pages/auth/AccessDeniedPage'));

// Admin Pages
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const DealersPage = lazy(() => import('./pages/admin/DealersPage'));
const ProductsPage = lazy(() => import('./pages/admin/ProductsPage'));
const InventoryPage = lazy(() => import('./pages/admin/InventoryPage'));
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminAnalyticsPage'));
const NotificationsPage = lazy(() => import('./pages/admin/NotificationsPage'));
const RequestsPage = lazy(() => import('./pages/admin/RequestsPage'));
const ReturnsPage = lazy(() => import('./pages/admin/ReturnsPage'));
const TicketsPage = lazy(() => import('./pages/admin/TicketsPage'));
const ReportsPage = lazy(() => import('./pages/admin/ReportsPage'));
const ForecastingPage = lazy(() => import('./pages/admin/ForecastingPage'));
const CategoriesPage = lazy(() => import('./pages/admin/CategoriesPage'));
const ChannelIntegrationPage = lazy(() => import('./pages/admin/ChannelIntegrationPage'));
const RnDPage = lazy(() => import('./pages/admin/RnDPage'));
const RawMaterialCategoryPage = lazy(() => import('./pages/admin/RawMaterialCategoryPage'));
const InventoriesPage = lazy(() => import('./pages/admin/InventoriesPage'));
const MaterialIssuePage = lazy(() => import('./pages/admin/MaterialIssuePage'));
const AdminInvoiceLedger = lazy(() => import('./pages/admin/AdminInvoiceLedger'));
const AdminInvoiceTemplatePage = lazy(() => import('./pages/admin/AdminInvoiceTemplatePage'));
const AdminAgreementTemplatesPage = lazy(() => import('./pages/admin/AdminAgreementTemplatesPage'));
const UserManagement = lazy(() => import('./pages/admin/UserManagement'));
const ZoneMapPage = lazy(() => import('./pages/admin/ZoneMapPage'));
const StallsPage = lazy(() => import('./pages/admin/StallsPage'));
const StallBillingPage = lazy(() => import('./pages/admin/StallBillingPage'));
const ExpensesPage = lazy(() => import('./pages/admin/ExpensesPage'));
const SalaryModulePage = lazy(() => import('./pages/admin/SalaryModulePage'));
const OffersPage = lazy(() => import('./pages/admin/OffersPage'));
const StoreVisitsPage = lazy(() => import('./pages/admin/StoreVisitsPage'));
const RetailStoresPage = lazy(() => import('./pages/admin/RetailStoresPage'));
const B2CStorePage = lazy(() => import('./pages/admin/B2CStorePage'));
const VendorsPage = lazy(() => import('./pages/admin/VendorsPage'));
const ProcurementPage = lazy(() => import('./pages/admin/ProcurementPage'));
const VendorCategoriesPage = lazy(() => import('./pages/admin/VendorCategoriesPage'));
const VendorPriceAnalysisPage = lazy(() => import('./pages/admin/VendorPriceAnalysisPage'));
const PriceSimulatorPage = lazy(() => import('./pages/admin/PriceSimulatorPage'));
const AdminSalesTeamPage = lazy(() => import('./pages/admin/AdminSalesTeamPage'));
const AdminBeatsPage = lazy(() => import('./pages/admin/AdminBeatsPage'));
const AdminBeatAllocationPage = lazy(() => import('./pages/admin/AdminBeatAllocationPage'));
const AdminApprovalsPage = lazy(() => import('./pages/admin/AdminApprovalsPage'));
const AdminDarAuditPage = lazy(() => import('./pages/admin/AdminDarAuditPage'));
const AdminCompetitorsPage = lazy(() => import('./pages/admin/AdminCompetitorsPage'));
const AdminCollectionsPage = lazy(() => import('./pages/admin/AdminCollectionsPage'));
const AdminSalesPerformancePage = lazy(() => import('./pages/admin/AdminSalesPerformancePage'));
const MarketingCalendarPage = lazy(() => import('./pages/marketing/MarketingCalendarPage'));
const BulkUploadPage = lazy(() => import('./pages/admin/BulkUploadPage'));
const AuditHistoryPage = lazy(() => import('./pages/admin/AuditHistoryPage'));

// E-Commerce Pages
const EcomOrdersPage = lazy(() => import('./pages/admin/EcomOrdersPage'));
const EcomCustomersPage = lazy(() => import('./pages/admin/EcomCustomersPage'));
const EcomCombosPage = lazy(() => import('./pages/admin/EcomCombosPage'));
const EcomBannersPage = lazy(() => import('./pages/admin/EcomBannersPage'));
const EcomReviewsPage = lazy(() => import('./pages/admin/EcomReviewsPage'));
const EcomContentPage = lazy(() => import('./pages/admin/EcomContentPage'));
const EcomSettingsPage = lazy(() => import('./pages/admin/EcomSettingsPage'));
const EcomProductsPage = lazy(() => import('./pages/admin/EcomProductsPage'));
const EcomReportsPage = lazy(() => import('./pages/admin/EcomReportsPage'));
const EcomAnalyticsPage = lazy(() => import('./pages/admin/EcomAnalyticsPage'));

// Dealer Pages
const DealerDashboard = lazy(() => import('./pages/dealer/DealerDashboard'));
const StoresPage = lazy(() => import('./pages/dealer/StoresPage'));
const DealerProductsPage = lazy(() => import('./pages/dealer/DealerProductsPage'));
const CartPage = lazy(() => import('./pages/dealer/CartPage'));
const MyLedgersPage = lazy(() => import('./pages/dealer/MyLedgersPage'));
const DealerAnalyticsPage = lazy(() => import('./pages/dealer/DealerAnalyticsPage'));
const ProfilePage = lazy(() => import('./pages/dealer/ProfilePage'));
// Salesperson Layout & Pages
import SalespersonLayout from './layouts/SalespersonLayout';
const SalesLoginPage = lazy(() => import('./pages/auth/SalesLoginPage'));
const SalesDashboard = lazy(() => import('./pages/sales/SalesDashboard'));
const SalesVisitsPage = lazy(() => import('./pages/sales/SalesVisitsPage'));
const SalesGpsCheckInPage = lazy(() => import('./pages/sales/SalesGpsCheckInPage'));
const SalesCheckInPurposePage = lazy(() => import('./pages/sales/SalesCheckInPurposePage'));
const SalesBeatPage = lazy(() => import('./pages/sales/SalesBeatPage'));
const SalesProductsPage = lazy(() => import('./pages/sales/SalesProductsPage'));
const SalesOrdersPage = lazy(() => import('./pages/sales/SalesOrdersPage'));
const SalesCollectionsPage = lazy(() => import('./pages/sales/SalesCollectionsPage'));
const SalesFollowUpsPage = lazy(() => import('./pages/sales/SalesFollowUpsPage'));
const SalesDarPage = lazy(() => import('./pages/sales/SalesDarPage'));
const SalesPerformancePage = lazy(() => import('./pages/sales/SalesPerformancePage'));
const SalesSyncPage = lazy(() => import('./pages/sales/SalesSyncPage'));
const SalesProfilePage = lazy(() => import('./pages/sales/SalesProfilePage'));
const SalesStoreVisitPage = lazy(() => import('./pages/sales/SalesStoreVisitPage'));
const SalesKpiDetailPage = lazy(() => import('./pages/sales/SalesKpiDetailPage'));

// Delivery Person Layout & Pages
import DeliveryLayout from './layouts/DeliveryLayout';
const DeliveryLoginPage = lazy(() => import('./pages/auth/DeliveryLoginPage'));
const DeliveryDashboard = lazy(() => import('./pages/delivery/DeliveryDashboard'));
const DeliveryDispatchDetailPage = lazy(() => import('./pages/delivery/DeliveryDispatchDetailPage'));
const DeliveryReturnsPage = lazy(() => import('./pages/delivery/DeliveryReturnsPage'));
const DeliveryHistoryPage = lazy(() => import('./pages/delivery/DeliveryHistoryPage'));
const DeliveryPersonsPage = lazy(() => import('./pages/admin/DeliveryPersonsPage'));
const DispatchesPage = lazy(() => import('./pages/admin/DispatchesPage'));
const AdminDeliveryDetailsPage = lazy(() => import('./pages/admin/AdminDeliveryDetailsPage'));

// Loading spinner fallback component
const PageSpinner = () => (
  <div className="min-h-[60vh] flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-rose-500 border-t-transparent rounded-full animate-spin"></div>
  </div>
);

// Simple Route Protection wrapper
const ProtectedRoute = ({ children, allowedRole, allowedStaffRoles }) => {
  const { isAuthenticated, token, user } = useAuthStore();

  if (!isAuthenticated || !token) {
    return <Navigate to="/login" replace />;
  }

  // Primary Role Check
  if (allowedRole && user && user.role !== allowedRole) {
    if (user.role === 'ADMIN') {
      return <Navigate to="/admin/dashboard" replace />;
    } else if (user.role === 'SALESPERSON') {
      return <Navigate to="/sales/dashboard" replace />;
    } else if (user.role === 'DELIVERY_PERSON') {
      return <Navigate to="/delivery/dashboard" replace />;
    } else {
      return <Navigate to="/dealer/dashboard" replace />;
    }
  }

  // Staff Sub-Role Privilege Check (ADMIN, ECOM_MANAGER, B2B_MANAGER, etc.)
  if (allowedStaffRoles && user && user.role === 'ADMIN' && !hasStaffAccess(user, allowedStaffRoles)) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  return children;
};

// Error Boundary for dynamic chunk import errors (e.g. following new deployments)
class ChunkErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error) {
    const errorMsg = error?.message || '';
    const isChunkError =
      errorMsg.includes('Failed to fetch dynamically imported module') ||
      errorMsg.includes('error loading dynamically imported module') ||
      errorMsg.includes('Failed to load module script') ||
      errorMsg.includes('Importing a module script failed');

    if (isChunkError) {
      const reloadKey = 'chunk_error_reload_ts';
      const lastReload = Number(sessionStorage.getItem(reloadKey) || 0);
      const now = Date.now();
      // Auto-reload once if not reloaded within the last 15 seconds
      if (now - lastReload > 15000) {
        sessionStorage.setItem(reloadKey, String(now));
        window.location.reload();
      }
    }
  }

  render() {
    if (this.state.hasError) {
      const errorMsg = this.state.error?.message || '';
      const isChunkError =
        errorMsg.includes('Failed to fetch dynamically imported module') ||
        errorMsg.includes('error loading dynamically imported module') ||
        errorMsg.includes('Failed to load module script');

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-md w-full text-center shadow-xl">
            <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-amber-200">
              <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </div>
            <h3 className="text-base font-black text-slate-900 mb-1">
              {isChunkError ? 'New CRM Update Available' : 'Something Went Wrong'}
            </h3>
            <p className="text-xs text-slate-500 mb-5">
              {isChunkError
                ? 'A new version of Mansara CRM was just deployed. Please reload the page to load the updated application.'
                : 'An unexpected application error occurred.'}
            </p>
            <button
              onClick={() => {
                sessionStorage.removeItem('chunk_error_reload_ts');
                window.location.reload();
              }}
              className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-2.5 px-4 rounded-xl text-xs active:scale-95 transition-all cursor-pointer shadow-sm"
            >
              Refresh Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const { fetchCurrentUser, isAuthenticated, token } = useAuthStore();

  useEffect(() => {
    if (token) {
      fetchCurrentUser();
    }
  }, [token]);

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ChunkErrorBoundary>
        <Suspense fallback={null}>
          <Routes>
            {/* Public Routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/admin/access-denied" element={<AccessDeniedPage />} />

        {/* Admin Dashboard Protected Routes */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRole="ADMIN">
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="dealers" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <DealersPage />
            </ProtectedRoute>
          } />
          <Route path="products" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER']}>
              <ProductsPage />
            </ProtectedRoute>
          } />
          <Route path="categories" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER']}>
              <CategoriesPage />
            </ProtectedRoute>
          } />
          <Route path="inventory" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER']}>
              <InventoryPage />
            </ProtectedRoute>
          } />
          <Route path="inventories" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER']}>
              <InventoriesPage />
            </ProtectedRoute>
          } />
          <Route path="material-issue" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER']}>
              <MaterialIssuePage />
            </ProtectedRoute>
          } />
          <Route path="channel-integration" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <ChannelIntegrationPage />
            </ProtectedRoute>
          } />
          <Route path="rnd" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER']}>
              <RnDPage />
            </ProtectedRoute>
          } />
          <Route path="raw-material-categories" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'OPERATIONS_MANAGER']}>
              <RawMaterialCategoryPage />
            </ProtectedRoute>
          } />
          <Route path="transfers" element={<Navigate to="/admin/invoice-ledger" replace />} />
          <Route path="requests" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <RequestsPage />
            </ProtectedRoute>
          } />
          <Route path="invoice-ledger" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER']}>
              <AdminInvoiceLedger />
            </ProtectedRoute>
          } />
          <Route path="invoice-template" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'FINANCE_OFFICER']}>
              <AdminInvoiceTemplatePage />
            </ProtectedRoute>
          } />
          <Route path="invoice-settings" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'FINANCE_OFFICER']}>
              <AdminInvoiceTemplatePage />
            </ProtectedRoute>
          } />
          <Route path="agreement-templates" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']}>
              <AdminAgreementTemplatesPage />
            </ProtectedRoute>
          } />
          <Route path="agreement-editor" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']}>
              <AdminAgreementTemplatesPage />
            </ProtectedRoute>
          } />
          <Route path="returns" element={<Navigate to="/admin/reports?tab=returns" replace />} />
          <Route path="services" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'SUPPORT_AGENT']}>
              <TicketsPage />
            </ProtectedRoute>
          } />
          <Route path="reports" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'FINANCE_OFFICER']}>
              <ReportsPage />
            </ProtectedRoute>
          } />
          <Route path="forecasting" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'FINANCE_OFFICER']}>
              <ForecastingPage />
            </ProtectedRoute>
          } />
          <Route path="analytics" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'FINANCE_OFFICER']}>
              <AdminAnalyticsPage />
            </ProtectedRoute>
          } />
          <Route path="users" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN']}>
              <UserManagement />
            </ProtectedRoute>
          } />
          <Route path="delivery-persons" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN']}>
              <DeliveryPersonsPage />
            </ProtectedRoute>
          } />
          <Route path="dispatches" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <DispatchesPage />
            </ProtectedRoute>
          } />
          <Route path="dispatches/:id" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <AdminDeliveryDetailsPage />
            </ProtectedRoute>
          } />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="zone-map" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <ZoneMapPage />
            </ProtectedRoute>
          } />
          <Route path="stalls" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <StallsPage />
            </ProtectedRoute>
          } />
          <Route path="expenses" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER', 'OPERATIONS_MANAGER', 'MARKETING_MANAGER']}>
              <ExpensesPage />
            </ProtectedRoute>
          } />
          <Route path="salary" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'FINANCE_OFFICER']}>
              <SalaryModulePage />
            </ProtectedRoute>
          } />
          <Route path="offers" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'FINANCE_OFFICER', 'B2B_MANAGER', 'MARKETING_MANAGER']}>
              <OffersPage />
            </ProtectedRoute>
          } />
          <Route path="stall-billing" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <StallBillingPage />
            </ProtectedRoute>
          } />
          <Route path="store-visits" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <StoreVisitsPage />
            </ProtectedRoute>
          } />
          <Route path="sales-team" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <AdminSalesTeamPage />
            </ProtectedRoute>
          } />
          <Route path="beats" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <AdminBeatsPage />
            </ProtectedRoute>
          } />
          <Route path="beat-allocation" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <AdminBeatAllocationPage />
            </ProtectedRoute>
          } />
          <Route path="sales-approvals" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']}>
              <AdminApprovalsPage />
            </ProtectedRoute>
          } />
          <Route path="approvals" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']}>
              <AdminApprovalsPage />
            </ProtectedRoute>
          } />
          <Route path="sales-dar" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <AdminDarAuditPage />
            </ProtectedRoute>
          } />
          <Route path="competitor-intel" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <AdminCompetitorsPage />
            </ProtectedRoute>
          } />
          <Route path="field-orders" element={<Navigate to="/admin/requests?tab=field" replace />} />
          <Route path="sales-collections" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']}>
              <AdminCollectionsPage />
            </ProtectedRoute>
          } />
          <Route path="sales-performance" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <AdminSalesPerformancePage />
            </ProtectedRoute>
          } />
          <Route path="retail-stores" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'MARKETING_MANAGER']}>
              <RetailStoresPage />
            </ProtectedRoute>
          } />
          <Route path="vendors" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']}>
              <VendorsPage />
            </ProtectedRoute>
          } />
          <Route path="procurement" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']}>
              <ProcurementPage />
            </ProtectedRoute>
          } />
          <Route path="vendor-categories" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']}>
              <VendorCategoriesPage />
            </ProtectedRoute>
          } />
          <Route path="vendor-price-analysis" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']}>
              <VendorPriceAnalysisPage />
            </ProtectedRoute>
          } />
          <Route path="price-simulator" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'FINANCE_OFFICER']}>
              <PriceSimulatorPage />
            </ProtectedRoute>
          } />
          <Route path="b2c-stores" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <B2CStorePage />
            </ProtectedRoute>
          } />
          <Route path="marketing-calendar" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER', 'MARKETING_MANAGER']}>
              <MarketingCalendarPage />
            </ProtectedRoute>
          } />
          <Route path="bulk-upload" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'B2B_MANAGER']}>
              <BulkUploadPage />
            </ProtectedRoute>
          } />
          <Route path="audit-history" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN']}>
              <AuditHistoryPage />
            </ProtectedRoute>
          } />
          
          {/* E-Commerce Routes */}
          <Route path="ecom/orders" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'ECOM_MANAGER']}>
              <EcomOrdersPage />
            </ProtectedRoute>
          } />
          <Route path="ecom/customers" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'ECOM_MANAGER']}>
              <EcomCustomersPage />
            </ProtectedRoute>
          } />
          <Route path="ecom/combos" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'ECOM_MANAGER']}>
              <EcomCombosPage />
            </ProtectedRoute>
          } />
          <Route path="ecom/banners" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'ECOM_MANAGER']}>
              <EcomBannersPage />
            </ProtectedRoute>
          } />
          <Route path="ecom/reviews" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'ECOM_MANAGER']}>
              <EcomReviewsPage />
            </ProtectedRoute>
          } />
          <Route path="ecom/content" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'ECOM_MANAGER']}>
              <EcomContentPage />
            </ProtectedRoute>
          } />
          <Route path="ecom/settings" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'ECOM_MANAGER']}>
              <EcomSettingsPage />
            </ProtectedRoute>
          } />
          <Route path="ecom/products" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'ECOM_MANAGER']}>
              <EcomProductsPage />
            </ProtectedRoute>
          } />
          <Route path="ecom/reports" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'ECOM_MANAGER', 'FINANCE_OFFICER']}>
              <EcomReportsPage />
            </ProtectedRoute>
          } />
          <Route path="ecom/analytics" element={
            <ProtectedRoute allowedStaffRoles={['ADMIN', 'ECOM_MANAGER', 'FINANCE_OFFICER']}>
              <EcomAnalyticsPage />
            </ProtectedRoute>
          } />
        </Route>

            {/* Dealer Portal Protected Routes */}
            <Route
              path="/dealer"
              element={
                <ProtectedRoute allowedRole="DEALER">
                  <DealerLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<DealerDashboard />} />
              <Route path="stores" element={<StoresPage />} />
              <Route path="products" element={<DealerProductsPage />} />
              <Route path="pricing" element={<PriceSimulatorPage />} />
              <Route path="cart" element={<CartPage />} />
              <Route path="ledgers" element={<MyLedgersPage />} />
              <Route path="invoices" element={<Navigate to="/dealer/ledgers" state={{ activeTab: 'invoices' }} replace />} />
              <Route path="transfers" element={<Navigate to="/dealer/ledgers" state={{ activeTab: 'transfers' }} replace />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="requests" element={<RequestsPage />} />
              <Route path="returns" element={<ReturnsPage />} />
              <Route path="services" element={<TicketsPage />} />
              <Route path="analytics" element={<DealerAnalyticsPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
            </Route>

            {/* Separate Field Salesperson Login Routes */}
            <Route path="/sales/login" element={<SalesLoginPage />} />
            <Route path="/sales-login" element={<Navigate to="/sales/login" replace />} />

            {/* Field Salesperson Portal Protected Routes */}
            <Route
              path="/sales"
              element={
                <ProtectedRoute allowedRole="SALESPERSON">
                  <SalespersonLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<SalesDashboard />} />
              <Route path="checkin" element={<SalesGpsCheckInPage />} />
              <Route path="checkin/purpose" element={<SalesCheckInPurposePage />} />
              <Route path="beat" element={<SalesBeatPage />} />
              <Route path="gps" element={<Navigate to="/sales/checkin" replace />} />
              <Route path="visits" element={<SalesVisitsPage />} />
              <Route path="store-visit" element={<SalesStoreVisitPage />} />
              <Route path="store-visit/:storeId" element={<SalesStoreVisitPage />} />
              <Route path="customer-360" element={<SalesVisitsPage />} />
              <Route path="competitor-intel" element={<SalesVisitsPage />} />
              <Route path="catalogue" element={<SalesProductsPage />} />
              <Route path="pricing" element={<PriceSimulatorPage />} />
              <Route path="price-simulator" element={<Navigate to="/sales/pricing" replace />} />
              <Route path="margins" element={<SalesProductsPage />} />
              <Route path="schemes" element={<SalesProductsPage />} />
              <Route path="stock" element={<SalesProductsPage />} />
              <Route path="dispatches" element={<DeliveryDashboard />} />
              <Route path="dispatches/:id" element={<DeliveryDispatchDetailPage />} />
              <Route path="returns" element={<DeliveryReturnsPage />} />
              <Route path="delivery-history" element={<DeliveryHistoryPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="orders" element={<SalesOrdersPage />} />
              <Route path="quotations" element={<SalesOrdersPage />} />
              <Route path="tracking" element={<SalesOrdersPage />} />
              <Route path="amendments" element={<SalesOrdersPage />} />
              <Route path="dispatches" element={<DeliveryDashboard />} />
              <Route path="dispatches/:id" element={<DeliveryDispatchDetailPage />} />
              <Route path="returns" element={<DeliveryReturnsPage />} />
              <Route path="delivery-history" element={<DeliveryHistoryPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="dispatches" element={<DeliveryDashboard />} />
              <Route path="dispatches/:id" element={<DeliveryDispatchDetailPage />} />
              <Route path="returns" element={<DeliveryReturnsPage />} />
              <Route path="delivery-history" element={<DeliveryHistoryPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="dispatches" element={<DeliveryDashboard />} />
              <Route path="dispatches/:id" element={<DeliveryDispatchDetailPage />} />
              <Route path="returns" element={<DeliveryReturnsPage />} />
              <Route path="delivery-history" element={<DeliveryHistoryPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="collections" element={<SalesCollectionsPage />} />
              <Route path="follow-ups" element={<SalesFollowUpsPage />} />
              <Route path="dar" element={<SalesDarPage />} />
              <Route path="marketing-calendar" element={<MarketingCalendarPage />} />
              <Route path="performance" element={<SalesPerformancePage />} />
              <Route path="sync" element={<SalesSyncPage />} />
              <Route path="profile" element={<SalesProfilePage />} />
              <Route path="help" element={<SalesProfilePage />} />
              <Route path="kpi/:type" element={<SalesKpiDetailPage />} />
            </Route>

            {/* Separate Delivery Person Login & Mobile Portal */}
            <Route path="/delivery/login" element={<DeliveryLoginPage />} />
            <Route path="/delivery-login" element={<Navigate to="/delivery/login" replace />} />
            <Route
              path="/delivery"
              element={
                <ProtectedRoute allowedRole="DELIVERY_PERSON">
                  <DeliveryLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<DeliveryDashboard />} />
              <Route path="dispatches" element={<DeliveryDashboard />} />
              <Route path="dispatches/:id" element={<DeliveryDispatchDetailPage />} />
              <Route path="calendar" element={<MarketingCalendarPage />} />
              <Route path="returns" element={<DeliveryReturnsPage />} />
              <Route path="history" element={<DeliveryHistoryPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
            </Route>

            {/* Wildcard Fallback redirects to Login */}
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </ChunkErrorBoundary>
    </BrowserRouter>
  );
}
