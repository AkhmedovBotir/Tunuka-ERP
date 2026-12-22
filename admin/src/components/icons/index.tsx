import type { ReactElement, ReactNode, SVGProps } from 'react'

export type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function BaseIcon({
  size = 20,
  children,
  className = '',
  ...props
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  )
}

export function IconHome(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20h14V9.5" />
      <path d="M10 20v-6h4v6" />
    </BaseIcon>
  )
}

export function IconWarehouse(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M3 9.5 12 3l9 6.5V20H3V9.5Z" />
      <path d="M9 20v-6h6v6" />
      <path d="M3 9.5h18" />
    </BaseIcon>
  )
}

export function IconOrders(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M8 6h12" />
      <path d="M8 12h12" />
      <path d="M8 18h12" />
      <path d="M4 6h.01" />
      <path d="M4 12h.01" />
      <path d="M4 18h.01" />
    </BaseIcon>
  )
}

export function IconBrigades(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="9" cy="8" r="3" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M3 19c0-2.8 2.7-5 6-5s6 2.2 6 5" />
      <path d="M15.5 14.2c2.4.3 4.5 2 4.5 4.3" />
    </BaseIcon>
  )
}

export function IconFinance(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M12 3v18" />
      <path d="M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 3 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3" />
    </BaseIcon>
  )
}

export function IconSettings(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v2.2M12 18.8V21M4.9 6.3l1.6 1.6M17.5 16.1l1.6 1.6M3 12h2.2M18.8 12H21M4.9 17.7l1.6-1.6M17.5 7.9l1.6-1.6" />
    </BaseIcon>
  )
}

export function IconLogout(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4" />
      <path d="M15 16l4-4-4-4" />
      <path d="M9 12h10" />
    </BaseIcon>
  )
}

export function IconMenu(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </BaseIcon>
  )
}

export function IconPanelLeft(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 4h7v16H4z" />
      <path d="M11 4h9v16h-9" />
      <path d="M14.5 9 11 12l3.5 3" />
    </BaseIcon>
  )
}

export function IconPanelRight(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 4h7v16H4z" />
      <path d="M11 4h9v16h-9" />
      <path d="M14 9l3.5 3L14 15" />
    </BaseIcon>
  )
}

export function IconBell(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M6 9a6 6 0 0 1 12 0c0 7 2 7 2 9H4c0-2 2-2 2-9" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </BaseIcon>
  )
}

export function IconStaff(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 19c0-3.3 3.1-6 7-6s7 2.7 7 6" />
      <path d="M19 8v4M21 10h-4" />
    </BaseIcon>
  )
}

export function IconCategories(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 5h7v7H4z" />
      <path d="M13 5h7v4h-7z" />
      <path d="M13 11h7v8h-7z" />
      <path d="M4 14h7v5H4z" />
    </BaseIcon>
  )
}

export function IconEdit(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </BaseIcon>
  )
}

export function IconTrash(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 7h16" />
      <path d="M9 7V5h6v2" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M10 11v6M14 11v6" />
    </BaseIcon>
  )
}

export function IconEye(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </BaseIcon>
  )
}

export function IconPlus(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </BaseIcon>
  )
}

export function IconPay(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M3 10h18" />
      <path d="M8 15h3" />
    </BaseIcon>
  )
}

export function IconCart(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="17" cy="20" r="1.5" />
      <path d="M3 4h2l2.2 11h10.3l1.8-7H7.2" />
      <path d="M7.2 8h11.5" />
    </BaseIcon>
  )
}

export function IconHistory(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
      <path d="M12 7v5l3 2" />
    </BaseIcon>
  )
}

export function IconSplit(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="12" cy="18" r="2.5" />
      <path d="M7.5 7.5 10.5 15.5M16.5 7.5 13.5 15.5" />
    </BaseIcon>
  )
}

export function IconBan(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="12" r="8" />
      <path d="M7 7l10 10" />
    </BaseIcon>
  )
}

export function IconCheck(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M5 12.5 10 17l9-10" />
    </BaseIcon>
  )
}

export function IconUndo(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h11a5 5 0 0 1 0 10h-1" />
    </BaseIcon>
  )
}

export function IconSearch(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </BaseIcon>
  )
}

export function IconUpload(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M12 16V6" />
      <path d="m8 10 4-4 4 4" />
      <path d="M4 18h16" />
    </BaseIcon>
  )
}

export function IconX(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </BaseIcon>
  )
}

export function IconUser(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 19a7 7 0 0 1 14 0" />
    </BaseIcon>
  )
}

export type NavIconName =
  | 'home'
  | 'warehouse'
  | 'categories'
  | 'orders'
  | 'brigades'
  | 'staff'
  | 'finance'
  | 'settings'

const NAV_ICONS: Record<NavIconName, (props: IconProps) => ReactElement> = {
    home: IconHome,
    warehouse: IconWarehouse,
    categories: IconCategories,
    orders: IconOrders,
    brigades: IconBrigades,
    staff: IconStaff,
    finance: IconFinance,
    settings: IconSettings,
}

export function NavIcon({
  name,
  ...props
}: IconProps & { name: NavIconName }) {
  const Icon = NAV_ICONS[name]
  return <Icon {...props} />
}
