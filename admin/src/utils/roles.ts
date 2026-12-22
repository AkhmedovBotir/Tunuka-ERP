import type { NavIconName } from '../components/icons'
import type { User, UserRole } from '../types'

export const ORDER_STATUS_LABELS: Record<
  import('../types').OrderStatus,
  string
> = {
  new_measurement: "Yangi / O'lchov",
  advance_paid: 'Avans olingan',
  cutting_in_warehouse: 'Ombor ishida',
  installing: "O'rnatishda",
  completed: 'Yakunlangan',
  debt_pending: 'Qarz bor',
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Rahbar (Admin)',
  warehouse: 'Omborchi',
  brigadier: 'Brigadir',
}

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin:
    "Barcha bo'limlar, moliya, sozlamalar va xodimlarni boshqarish huquqi.",
  warehouse:
    "Ombor, tunika kirim-chiqim, nakladnoy va buyurtma materiallarini bajarish.",
  brigadier:
    "O'z brigadasidagi buyurtmalar, jamoa a'zolari va KPI ko'rsatkichlari.",
}

export const HIREABLE_ROLES: UserRole[] = ['warehouse', 'admin']

export interface NavLeaf {
  to: string
  label: string
  roles: UserRole[]
  end?: boolean
}

export interface NavGroup {
  id: string
  label: string
  icon: NavIconName
  roles: UserRole[]
  /** Single-link group (no accordion children) */
  to?: string
  end?: boolean
  children?: NavLeaf[]
}

/** Flat list for title / access checks */
export interface NavItem {
  to: string
  label: string
  icon: NavIconName
  roles: UserRole[]
  end?: boolean
  groupId?: string
}

/**
 * Menyu tartibi — ish jarayoni bo‘yicha:
 * Bosh → Buyurtmalar → Katalog → Ombor → Brigadalar → Moliya → Xodimlar → Sozlamalar
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'home',
    label: 'Bosh sahifa',
    icon: 'home',
    roles: ['admin', 'warehouse'],
    to: '/',
    end: true,
  },
  {
    id: 'orders',
    label: 'Buyurtmalar',
    icon: 'orders',
    roles: ['admin', 'warehouse'],
    children: [
      {
        to: '/orders/clients',
        label: 'Mijozlar',
        roles: ['admin', 'warehouse'],
      },
      {
        to: '/orders/list',
        label: "Buyurtmalar ro'yxati",
        roles: ['admin', 'warehouse'],
      },
      {
        to: '/orders/external',
        label: 'Tashqi brigada',
        roles: ['admin', 'warehouse'],
      },
      {
        to: '/orders/debts',
        label: 'Qarz daftari',
        roles: ['admin', 'warehouse'],
      },
    ],
  },
  {
    id: 'catalog',
    label: 'Katalog',
    icon: 'categories',
    roles: ['admin'],
    children: [
      {
        to: '/categories',
        label: 'Kategoriyalar',
        roles: ['admin'],
      },
      {
        to: '/products',
        label: 'Mahsulotlar',
        roles: ['admin'],
      },
      {
        to: '/styles',
        label: 'Fasonlar',
        roles: ['admin'],
      },
    ],
  },
  {
    id: 'warehouse',
    label: 'Ombor',
    icon: 'warehouse',
    roles: ['admin', 'warehouse'],
    children: [
      {
        to: '/warehouse/stats',
        label: 'Statistika',
        roles: ['admin', 'warehouse'],
      },
      {
        to: '/warehouse/stock-in',
        label: 'Kirim',
        roles: ['admin', 'warehouse'],
      },
      {
        to: '/warehouse/suppliers',
        label: 'Yetkazib beruvchilar',
        roles: ['admin', 'warehouse'],
      },
      {
        to: '/warehouse/sell',
        label: 'Sotuv',
        roles: ['admin', 'warehouse'],
      },
      {
        to: '/warehouse/nasiya',
        label: 'Nasiya',
        roles: ['admin', 'warehouse'],
      },
      {
        to: '/warehouse/offline',
        label: 'Offline holati',
        roles: ['admin', 'warehouse'],
      },
    ],
  },
  {
    id: 'team',
    label: 'Brigada va Xodimlar',
    icon: 'brigades',
    roles: ['admin'],
    children: [
      {
        to: '/brigades',
        label: 'Brigadalar',
        roles: ['admin'],
      },
      {
        to: '/staff',
        label: 'Xodimlar',
        roles: ['admin'],
      },
    ],
  },
  {
    id: 'leads',
    label: 'Leadlar',
    icon: 'orders',
    roles: ['admin'],
    children: [
      {
        to: '/leads/site',
        label: 'Saytdan',
        roles: ['admin'],
      },
      {
        to: '/leads/target',
        label: 'Targetdan',
        roles: ['admin'],
      },
    ],
  },
  {
    id: 'finance',
    label: 'Moliya',
    icon: 'finance',
    roles: ['admin'],
    children: [
      {
        to: '/finance/stats',
        label: 'Statistika',
        roles: ['admin'],
      },
      {
        to: '/finance/orders-sales',
        label: 'Buyurtmalar va sotuv',
        roles: ['admin'],
      },
      {
        to: '/finance/cashflow',
        label: 'Kirim / Chiqim',
        roles: ['admin'],
      },
      {
        to: '/finance/settings',
        label: 'Sozlamalar',
        roles: ['admin'],
      },
    ],
  },
  {
    id: 'stats',
    label: 'Statistika',
    icon: 'home',
    roles: ['admin'],
    to: '/stats',
  },
  {
    id: 'settings',
    label: 'Sozlamalar',
    icon: 'settings',
    roles: ['admin'],
    children: [
      {
        to: '/settings/general',
        label: 'Umumiy & Chek',
        roles: ['admin'],
      },
      {
        to: '/settings/landing',
        label: 'Landing / Sayt',
        roles: ['admin'],
      },
      {
        to: '/settings/system',
        label: 'Printer & Tizim',
        roles: ['admin'],
      },
      {
        to: '/settings/api',
        label: 'API kalitlari',
        roles: ['admin'],
      },
    ],
  },
]

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => {
  if (g.children?.length) {
    return g.children.map((c) => ({
      to: c.to,
      label: c.label,
      icon: g.icon,
      roles: c.roles,
      end: c.end,
      groupId: g.id,
    }))
  }
  return [
    {
      to: g.to!,
      label: g.label,
      icon: g.icon,
      roles: g.roles,
      end: g.end,
      groupId: g.id,
    },
  ]
})

export function canAccessRoute(role: UserRole, path: string): boolean {
  if (path === '/') return NAV_GROUPS[0].roles.includes(role)

  // Legacy redirects still protected
  const aliases: Record<string, string> = {
    '/warehouse': '/warehouse/stats',
    '/warehouse/items': '/warehouse/stock-in',
    '/warehouse/pos': '/warehouse/sell',
    '/warehouse/order-out': '/warehouse/sell',
    '/warehouse/movement': '/warehouse/stock-in',
    '/orders': '/orders/clients',
    '/finance': '/finance/stats',
    '/settings/receipt': '/settings',
    '/settings/offline': '/settings',
  }
  const normalized = aliases[path] ?? path

  const item = NAV_ITEMS.find(
    (n) =>
      n.to === normalized ||
      (n.to !== '/' && normalized.startsWith(n.to + '/')) ||
      normalized === n.to,
  )
  if (item) return item.roles.includes(role)

  // Parent prefixes
  const group = NAV_GROUPS.find(
    (g) =>
      (g.to && (normalized === g.to || normalized.startsWith(g.to + '/'))) ||
      g.children?.some(
        (c) => normalized === c.to || normalized.startsWith(c.to + '/'),
      ),
  )
  if (group) return group.roles.includes(role)

  return role === 'admin'
}

export function visibleNavGroups(user: User | null): NavGroup[] {
  if (!user) return []
  return NAV_GROUPS.filter((g) => g.roles.includes(user.role))
    .map((g) => {
      if (!g.children) return g
      const children = g.children.filter((c) => c.roles.includes(user.role))
      if (children.length === 0) return null
      return { ...g, children }
    })
    .filter(Boolean) as NavGroup[]
}

/** @deprecated use visibleNavGroups */
export function visibleNavForUser(user: User | null): NavItem[] {
  if (!user) return []
  return NAV_ITEMS.filter((n) => n.roles.includes(user.role))
}

export function pageTitleForPath(pathname: string): string {
  const exact = NAV_ITEMS.find((n) => n.to === pathname)
  if (exact) return exact.label
  const group = NAV_GROUPS.find((g) => g.to === pathname)
  if (group) return group.label
  const starts = NAV_ITEMS.find(
    (n) => n.to !== '/' && pathname.startsWith(n.to),
  )
  return starts?.label ?? 'Tunika ERP'
}

export function canSeeCostPrices(user: User | null): boolean {
  return user?.role === 'admin'
}

export function canSeeFinance(user: User | null): boolean {
  return user?.role === 'admin'
}

export function canSeeAllBrigades(user: User | null): boolean {
  return user?.role === 'admin'
}

export function canSeeDebtLedger(user: User | null): boolean {
  return user?.role === 'admin' || user?.role === 'warehouse'
}
