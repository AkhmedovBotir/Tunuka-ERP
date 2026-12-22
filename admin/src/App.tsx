import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { ProtectedRoute } from './components/ProtectedRoute'
import { BrigadesPage } from './pages/BrigadesPage'
import { LeadsSitePage, LeadsTargetPage } from './pages/LeadsPage'
import { CategoriesPage } from './pages/CategoriesPage'
import { ProductsPage } from './pages/ProductsPage'
import { DashboardPage } from './pages/DashboardPage'
import {
  FinanceCashflowPage,
  FinanceOrdersSalesPage,
  FinanceStatsPage,
} from './pages/FinancePage'
import { FinanceSettingsPage } from './pages/FinanceSettingsPage'
import { LoginPage } from './pages/LoginPage'
import {
  OrdersClientsPage,
  OrdersDebtsPage,
  OrdersExternalPage,
  OrdersListPage,
} from './pages/OrdersPage'
import {
  SettingsGeneralPage,
  SettingsLandingPage,
  SettingsSystemPage,
} from './pages/SettingsPage'
import { SettingsApiKeysPage } from './pages/ApiKeysPage'
import { StaffPage } from './pages/StaffPage'
import { StatsPage } from './pages/StatsPage'
import {
  StyleDetailPage,
  StylesCatalogPage,
} from './pages/StylesCatalogPage'
import { PublicReceiptPage } from './pages/PublicReceiptPage'
import { StylesPage } from './pages/StylesPage'
import {
  WarehouseNasiyaPage,
  WarehouseOfflinePage,
  WarehouseStockInPage,
} from './pages/WarehousePage'
import { WarehouseSellPage } from './pages/WarehouseSellPage'
import { WarehouseStatsPage } from './pages/WarehouseStatsPage'
import { WarehouseSuppliersPage } from './pages/WarehouseSuppliersPage'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/fasonlar" element={<StylesCatalogPage />} />
      <Route path="/fasonlar/:id" element={<StyleDetailPage />} />
      <Route path="/chek/:code" element={<PublicReceiptPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="orders">
          <Route index element={<Navigate to="clients" replace />} />
          <Route path="clients" element={<OrdersClientsPage />} />
          <Route path="list" element={<OrdersListPage />} />
          <Route path="external" element={<OrdersExternalPage />} />
          <Route path="debts" element={<OrdersDebtsPage />} />
        </Route>
        <Route path="warehouse">
          <Route index element={<Navigate to="stats" replace />} />
          <Route path="stats" element={<WarehouseStatsPage />} />
          <Route path="stock-in" element={<WarehouseStockInPage />} />
          <Route path="suppliers" element={<WarehouseSuppliersPage />} />
          <Route path="sell" element={<WarehouseSellPage />} />
          <Route path="nasiya" element={<WarehouseNasiyaPage />} />
          <Route
            path="items"
            element={<Navigate to="/warehouse/stock-in" replace />}
          />
          <Route
            path="pos"
            element={<Navigate to="/warehouse/sell" replace />}
          />
          <Route
            path="order-out"
            element={<Navigate to="/warehouse/sell" replace />}
          />
          <Route
            path="movement"
            element={<Navigate to="/warehouse/stock-in" replace />}
          />
          <Route
            path="journal"
            element={<Navigate to="/warehouse/stats" replace />}
          />
          <Route path="offline" element={<WarehouseOfflinePage />} />
        </Route>
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="styles" element={<StylesPage />} />
        <Route path="brigades" element={<BrigadesPage />} />
        <Route path="leads">
          <Route index element={<Navigate to="site" replace />} />
          <Route path="site" element={<LeadsSitePage />} />
          <Route path="target" element={<LeadsTargetPage />} />
          <Route path="*" element={<Navigate to="/leads/site" replace />} />
        </Route>
        <Route path="finance">
          <Route index element={<Navigate to="stats" replace />} />
          <Route path="stats" element={<FinanceStatsPage />} />
          <Route path="orders-sales" element={<FinanceOrdersSalesPage />} />
          <Route path="cashflow" element={<FinanceCashflowPage />} />
          <Route path="settings" element={<FinanceSettingsPage />} />
          <Route path="*" element={<Navigate to="/finance/stats" replace />} />
        </Route>
        <Route path="stats" element={<StatsPage />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="settings">
          <Route index element={<Navigate to="general" replace />} />
          <Route path="general" element={<SettingsGeneralPage />} />
          <Route path="landing" element={<SettingsLandingPage />} />
          <Route path="system" element={<SettingsSystemPage />} />
          <Route path="api" element={<SettingsApiKeysPage />} />
          <Route
            path="*"
            element={<Navigate to="/settings/general" replace />}
          />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}