Build a complete, production-ready full-stack web application in a single unified admin panel for managing a sheet-metal / tonika warehouse, direct walk-in/street & master sales, installation brigades, orders/CRM, flexible percentage-based finance, KPI reports, and role-based access control (RBAC).

Do NOT leave placeholder pages, fake data only, or unimplemented stubs. Implement real PostgreSQL persistence, transactional integrity, authentication, role permissions, offline sync queue, printable Uzbek receipts/invoices (`Nakladnoy`), and clean responsive UI.

---

### 1. Tech Stack & Project Structure
- **Backend:** Python 3.11+, FastAPI, SQLAlchemy 2.0 (async) + `asyncpg`, Pydantic v2, Alembic migrations, Passlib/bcrypt or Argon2 password hashing, JWT access/refresh tokens, and RBAC middleware/dependencies.
- **Database:** PostgreSQL with foreign keys, unique constraints, indexes, atomic transactions (`SELECT FOR UPDATE` when deducting stock or recording payments), and an audit/activity log table.
- **Frontend:** React 18/19, TypeScript, Vite, Tailwind CSS, TanStack Query (or clean state/service layer) + IndexedDB/localStorage offline queue.
- **Language Rule (Strict):**
  - Write code, file names, variables, schemas, and comments in clean English.
  - **100% of visible UI text** — navigation links, page titles, buttons, form labels, placeholders, status badges, table headers, charts/cards, printable `Nakladnoy` documents, toast notifications, confirmation dialogs, and error/validation messages — **MUST be in natural Uzbek (Latin script)**.

Suggested directory layout:
- `backend/app/core/` (`config.py`, `database.py`, `security.py`, `permissions.py`)
- `backend/app/models/` (`user.py`, `warehouse.py`, `order.py`, `brigade.py`, `finance.py`, `audit.py`)
- `backend/app/schemas/` (Pydantic request/response schemas)
- `backend/app/api/v1/` (`auth.py`, `dashboard.py`, `warehouse.py`, `orders.py`, `brigades.py`, `finance.py`, `settings.py`, `sync.py`)
- `backend/app/services/` (`stock_calculator.py`, `finance_splitter.py`, `kpi_service.py`, `sync_service.py`)
- `backend/app/seed.py` (idempotent seed script for demo users, tonika types, accessories, brigades, clients, orders, and finance rules)
- `backend/alembic/` (initial migration + config)
- `frontend/src/api/`, `frontend/src/components/`, `frontend/src/pages/`, `frontend/src/offline/`, `frontend/src/types/`, `frontend/src/utils/`

---

### 2. Roles & Access Control (Single Unified Panel)
All three roles log into the **exact same web panel** (`/login` -> single panel shell). Navigation items, visible columns, financial fields, and allowed actions adapt dynamically by role AND are enforced on the backend API:

1. **`admin` (Admin / Rahbar):**
   - Full access to all pages and operations: Dashboard, Warehouse & Tonika, Orders & Clients, Brigades & Staff, Finance & Reports, Settings.
   - Sees purchase costs (`kirim narxi`), profit margins, percentage split allocations (e.g., Tonika %, Ustanovka %, Foyda %, Marketing %), debts, supplier/client balances, and KPIs.

2. **`warehouse` (Omborchi):**
   - Access to Dashboard (warehouse operational view), Warehouse & Tonika, Order Material fulfillment queue, Printable `Nakladnoy`, and Offline/Printer settings.
   - **Strictly hidden from `warehouse`:** Net profit (`foyda`), marketing budget share, financial percentage split engine, and company-wide profit/cashbox analytics.

3. **`brigadier` (Brigadir):**
   - Access to Dashboard (assigned jobs), Orders (only orders assigned to their brigade), and Brigade view (their brigade members, assigned jobs, and their own brigade's completed work/KPI).
   - **Strictly hidden from `brigadier`:** Warehouse purchase prices (`kirim narxi`), overall company cashbox/finance splits, debt ledger across all clients, and other brigades' earnings/details.

---

### 3. Database Schema & Core Domain Logic

#### A. Users & Brigades
- `users`: `id`, `full_name`, `phone`, `username` (or `email`), `password_hash`, `role` (`admin` | `warehouse` | `brigadier`), `brigade_id` (nullable FK to `brigades`), `is_active`, `created_at`.
- `brigades`: `id`, `name` (e.g., `1-brigada`, `2-brigada`, `3-brigada`, `4-brigada`), `leader_name`, `phone`, `is_active`, `notes`, `created_at`.
- `brigade_members`: `id`, `brigade_id`, `full_name`, `phone`, `role_title` (e.g., `Usta`, `Yordamchi`), `is_active`.

#### B. Warehouse, Tonika, Waste (`Otxod`) & Direct Sales
Support both sheet-metal (`tunika`) inventory and accessory/consumable items (`germetik`, `mix/samorez`, `L-reyka`, etc.).
- `warehouse_items`:
  - `id`, `name`, `category` (`tonika` | `accessory`), `tonika_type` (e.g., 5–6 types), `thickness_mm` (nullable), `color` (nullable), `factory_name` (nullable), `unit` (`m2` | `meter` | `shtuk` | `kg` | `pack`), `default_width_m` (default `1.25` for tonika), `cost_price` (kirim narxi), `sell_price` (chiqim/sotuv narxi), `purchase_type` (`cash` | `credit` / `nasiya`), `stock_qty` (Numeric/Decimal), `min_stock_alert` (Numeric/Decimal), `is_active`, `updated_at`.
- **Tonika Area & Folding Waste (`Otxod`) Logic:**
  - Standard sheet width is `1.25 m` (configurable per item).
  - Cutting and folding (`bukilish`) on edges reduces usable area or adds waste (`otxod`), e.g., a `20 m²` area may require `28 m²` of material including folds and waste (`otxod`).
  - Provide both a reusable backend calculator (`POST /api/v1/warehouse/calculate-area`) and an interactive UI calculator that computes:
    - `raw_area_m2` (from length × width or direct input)
    - `waste_area_m2` / `waste_percent` (accounting for folding allowances and cutting waste)
    - `total_deduct_m2` (`raw_area_m2 + waste_area_m2`)
  - When a stock deduction or sale is confirmed, deduct `total_deduct_m2` atomically inside a DB transaction (`SELECT FOR UPDATE`) and record the exact breakdown in the movement log.
- `stock_movements`:
  - `id`, `movement_type` (`in_factory` | `out_order` | `out_direct_sale` | `adjustment`), `item_id`, `order_id` (nullable), `client_id` (nullable), `brigade_id` (nullable), `figure_or_cut_spec` (e.g., `3m bukilgan figura`, `20m2 kesim`), `dimensions_text` (e.g., `4m x 5m, eni 1.25m`), `input_qty`, `waste_qty`, `total_qty`, `unit_price`, `total_amount`, `paid_amount`, `debt_amount`, `payment_type` (`cash` | `credit` | `mixed`), `receipt_number` (unique `NKL-...`), `created_by_id`, `client_request_id` (for idempotent offline sync), `notes`, `created_at`.

#### C. Orders, Clients, Photos & Debt Ledger (`Qarz daftari`)
- `clients`: `id`, `full_name`, `phone`, `address`, `source` (`instagram` | `target` | `walk_in` | `referral` | `other`), `notes`, `created_at`.
- `orders`:
  - `id`, `order_number`, `client_id`, `assigned_brigade_id` (nullable), `status` (`new_measurement` | `advance_paid` | `cutting_in_warehouse` | `installing` | `completed` | `debt_pending`), `style_name` (`fason`), `style_reference_url` (or uploaded image path), `measurements_summary`, `scheduled_start_date`, `target_completion_date`, `completed_at`, `total_amount`, `advance_amount`, `paid_amount`, `debt_amount`, `notes`, `created_by_id`, `created_at`, `updated_at`.
- `order_photos`:
  - `id`, `order_id`, `stage` (`before` | `after` | `style_ref`), `file_url`, `caption`, `uploaded_by_id`, `created_at`.
- `order_brigade_transfers`:
  - `id`, `order_id`, `from_brigade_id` (nullable), `to_brigade_id`, `reason`, `transferred_by_id`, `created_at`.
- `payments` & `debts`:
  - Track every payment (advance, full payment, debt repayment), payment method, linked order or direct sale/movement, and client debt balance (`Qarz daftari`), including `is_paid_off` and due/last payment timestamps.

#### D. Flexible Finance Percentage Split & KPI
- `finance_split_rules`:
  - Configurable percentages managed by Admin (default example: `Tonika` = `50%`, `Ustanovka` = `20%`, `Foyda` = `20%`, `Marketing` = `10%`, total `100%`, with ability to add/edit/toggle categories and validate percentages).
- `finance_allocations`:
  - Whenever money is received (`payment` or `direct sale` payment), automatically compute and persist the exact UZS breakdown according to the active rules (e.g., if `8,000,000` is collected out of a `10,000,000` contract, allocate `8,000,000` across the configured percentages and track remaining uncollected `2,000,000` separately).
- `finance_transactions`:
  - Record cash inflows (`kirim`), outflows/expenses (`rasxod` such as factory settlement, installation payout, marketing spend), and supplier/brigade/client reconciliation (`sverka`) entries.

---

### 4. Pages Inside the Single Admin Panel (All UI in Uzbek)

1. **`Bosh sahifa` (`/`) — Tezkor pult:**
   - Role-specific widgets and quick action buttons (`+ Yangi buyurtma`, `+ Omborga kirim`, `+ Ko'chaga / ustaga chiqim`, `+ Qarz to'lovi`).
   - Shows today's revenue, advances, remaining debts (Admin), today's cut/issued tonika & low-stock items (Omborchi), and today's assigned jobs (Brigadir).

2. **`Ombor va Tunika` (`/warehouse`):**
   - Tabs or unified sections for:
     - **Tovarlar va Tunika** (add/edit tonika types with thickness, color, factory, width `1.25 m`, `naqd`/`nasiya`, buy/sell price, stock balance).
     - **Kirim va Ko'chaga / Ustaga Sotuv** (record factory arrival or direct street/master sale without requiring a full installation order; auto-generate printable `Nakladnoy`).
     - **Kvadrat va Otxod Kalkulyatori** (calculate area, folding allowance, cutting waste `otxod`, and deduct real `m²` from stock).
     - **Kunlik Harakat Jurnali** (today vs. yesterday cut/sold area, remaining stock, figures/dimensions taken, and filterable history).
     - **Offline Holati** (shows online/offline badge, pending queued items count, and manual/automatic sync button).

3. **`Buyurtmalar va Mijozlar` (`/orders`):**
   - Filterable list/board by Uzbek status (`Yangi / O'lchov`, `Avans olingan`, `Omborda kesilmoqda`, `O'rnatishda`, `Yakunlangan`, `Qarz bor`), search by client name/phone/order number.
   - Create/edit orders with measurements, fason/style selection, advance payment, scheduled dates, and brigade assignment.
   - Order detail drawer/modal with **Oldingi holat rasmlari (Before)** and **Keyingi holat rasmlari (After)** upload, status updates, **Brigadani almashtirish** (reassign to a faster/free brigade with reason), printable `Nakladnoy`, and SMS/completion summary copy/preview.
   - **Mijozlar va Qarz daftari** tab: client history, total debt, debt repayment modal, and overdue/highest/lowest debtor highlights.

4. **`Brigadalar va Xodimlar` (`/brigades`):**
   - Manage brigades (`1-brigada`, etc.), add/remove workers with phone numbers, see each brigade's current active orders and availability.
   - Reassign orders between brigades when one brigade is busy/delayed and another is freer.
   - Show brigade & worker **KPI** (completed orders count, total area installed/cut, generated revenue for Admin, and complaint/issue log `Shikoyat / muammo`).

5. **`Moliya va Hisobotlar` (`/finance`) — Admin Only:**
   - Configure percentage split rules (e.g., `50%` Tonika, `20%` Ustanovka, `20%` Foyda, `10%` Marketing — editable anytime) and preview split calculations on any amount (full or partial advance).
   - Cash inflow/outflow (`Kirim / Chiqim`), supplier/brigade/client reconciliation (`Sverka`) views, and date-range reports (daily, monthly, sales by period/source, advances, debts, and KPI summary).

6. **`Sozlamalar` (`/settings`):**
   - User management (create users, assign `Admin` / `Omborchi` / `Brigadir` roles, reset passwords, toggle active status).
   - Tonika categories/factories/units management, receipt/printer settings (`Nakladnoy` header/company details), and offline cache/sync management.

---

### 5. Offline-First & Printable `Nakladnoy` Requirements
- **Offline Queue:** Intercept failed network/offline mutations in the frontend and save operations in IndexedDB with a unique `client_request_id`. Display an Uzbek offline indicator (`Oflayn rejim — ma'lumotlar navbatda saqlanmoqda`) and sync via `POST /api/v1/sync/batch` when connection returns, handling duplicates idempotently and showing sync results.
- **Printable `Nakladnoy`:** Provide a dedicated Uzbek receipt/invoice modal and `window.print()` print stylesheet (`@media print`) showing company name, `Nakladnoy` number, date/time, client/master/brigade info, items, dimensions/waste/quantity, unit & total price, paid/debt amounts, and signature lines (`Topshirdi` / `Qabul qildi`).

---

### 6. Setup & Verification
- Provide clear step-by-step instructions to start PostgreSQL, run Alembic migrations, seed sample data, start FastAPI (`uvicorn`), and start Vite/React.
- Include seeded demo accounts (e.g., `admin`, `omborchi`, `brigadir1`) so all three roles can be tested immediately.

Begin by outlining the database models, backend architecture, and API contract, then implement the complete backend and frontend files cleanly.