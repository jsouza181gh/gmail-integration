import { NavLink } from 'react-router'
import { CrivoMark, CrivoWordmark } from '../ui/Brand'
import { Icon, type IconName } from '../ui/Icon'

export interface NavItem {
  to: string
  label: string
  icon: IconName
  end?: boolean
}

export const MAIN_ITEMS: NavItem[] = [
  { to: '/', label: 'Relevantes', icon: 'sparkles', end: true },
  { to: '/caixa', label: 'Caixa', icon: 'inbox' },
  { to: '/aprovacoes', label: 'Aprovações', icon: 'checkcheck' },
  { to: '/documentos', label: 'Documentos', icon: 'filetext' },
  { to: '/chat', label: 'Chat', icon: 'message' },
]

export const SYSTEM_ITEMS: NavItem[] = [
  { to: '/agente', label: 'Agente', icon: 'bot' },
  { to: '/execucoes', label: 'Execuções', icon: 'activity' },
  { to: '/seguranca', label: 'Segurança', icon: 'shield' },
  { to: '/configuracoes', label: 'Configurações', icon: 'settings' },
  { to: '/conta', label: 'Conta', icon: 'logout' },
]

export const ADMIN_ITEM: NavItem = { to: '/admin', label: 'Administração', icon: 'users' }

function Item({ item, count }: { item: NavItem; count?: number }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className="ia-sidenav__item"
      aria-label={item.label}
      title={item.label}
    >
      <Icon name={item.icon} size={18} />
      <span className="sn-txt">{item.label}</span>
      {count ? <span className="ia-pill">{count}</span> : null}
    </NavLink>
  )
}

export function SideNav({
  pending,
  username,
  admin,
  onSignOut,
  collapsed = false,
  onToggle,
}: {
  pending: number
  username: string
  admin: boolean
  onSignOut: () => void
  /** Icons only (the chat wants the room); onToggle shows the expand/collapse button. */
  collapsed?: boolean
  onToggle?: () => void
}) {
  return (
    <nav className={collapsed ? 'ia-sidenav sn sn--collapsed' : 'ia-sidenav sn'} aria-label="Principal">
      <div className="ia-sidenav__brand">
        <CrivoMark size={30} className="sn-mark" />
        <CrivoWordmark height={22} className="sn-txt" />
      </div>
      {MAIN_ITEMS.map((item) => (
        <Item key={item.to} item={item} count={item.to === '/aprovacoes' ? pending : undefined} />
      ))}
      <span className="ia-label ia-sidenav__section">Sistema</span>
      {[...SYSTEM_ITEMS, ...(admin ? [ADMIN_ITEM] : [])].map((item) => (
        <Item key={item.to} item={item} />
      ))}
      {onToggle ? (
        <button
          type="button"
          className="ia-sidenav__item sn-toggle"
          aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          title={collapsed ? 'Expandir menu' : 'Recolher menu'}
          onClick={onToggle}
        >
          <Icon name={collapsed ? 'panelopen' : 'panelclose'} size={18} />
          <span className="sn-txt">Recolher menu</span>
        </button>
      ) : null}
      <div className="sn-foot">
        <span className="sn-avatar" aria-hidden="true">
          {username.slice(0, 1).toUpperCase()}
        </span>
        <span className="sn-user-txt">{username}</span>
        <button type="button" className="ia-btn ia-btn--ghost ia-btn--icon" aria-label="Sair" onClick={onSignOut}>
          <Icon name="logout" />
        </button>
      </div>
    </nav>
  )
}
