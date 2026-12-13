import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { ProtectedRoute } from './components/ProtectedRoute'
import { BrigadesPage } from './pages/BrigadesPage'
import { CategoriesPage } from './pages/CategoriesPage'
import { ProductsPage } from './pages/ProductsPage'
import { DashboardPage } from './pages/DashboardPage'
import {
  FinanceCashflowPage,
  FinanceOrdersSalesPage,
  FinanceStatsPage,
} from './pages/FinancePage'
import { LoginPage } from './pages/LoginPage'
import {
  OrdersClientsPage,
  OrdersDebtsPage,
  OrdersExternalPage,
  OrdersListPage,
} from './pages/OrdersPage'
import { SettingsPage } from './pages/SettingsPage'
import { StaffPage } from './pages/StaffPage'
import { StatsPage } from './pages/StatsPage'
import {
  StyleDetailPage,
  StylesCatalogPage,
} from './pages/StylesCatalogPage'
import { PublicReceiptPage } from './pages/PublicReceiptPage'
import { StylesPage } from './pages/StylesPage'
import {
  WarehouseJournalPage,
  WarehouseNasiyaPage,
  WarehouseOfflinePage,
  WarehouseOrderOutPage,
  WarehouseStockInPage,
} from './pages/WarehousePage'
import { WarehousePosPage } from './pages/WarehousePosPage'
import { WarehouseStatsPage } from './pages/WarehouseStatsPage'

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
          <Route path="order-out" element={<WarehouseOrderOutPage />} />
          <Route path="pos" element={<WarehousePosPage />} />
          <Route path="nasiya" element={<WarehouseNasiyaPage />} />
          <Route
            path="items"
            element={<Navigate to="/warehouse/stock-in" replace />}
          />
          <Route
            path="sell"
            element={<Navigate to="/warehouse/pos" replace />}
          />
          <Route
            path="movement"
            element={<Navigate to="/warehouse/stock-in" replace />}
          />
          <Route path="journal" element={<WarehouseJournalPage />} />
          <Route path="offline" element={<WarehouseOfflinePage />} />
        </Route>
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="styles" element={<StylesPage />} />
        <Route path="brigades" element={<BrigadesPage />} />
        <Route path="finance">
          <Route index element={<Navigate to="stats" replace />} />
          <Route path="stats" element={<FinanceStatsPage />} />
          <Route path="orders-sales" element={<FinanceOrdersSalesPage />} />
          <Route path="cashflow" element={<FinanceCashflowPage />} />
          <Route path="*" element={<Navigate to="/finance/stats" replace />} />
        </Route>
        <Route path="stats" element={<StatsPage />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route
          path="settings/*"
          element={<Navigate to="/settings" replace />}
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}