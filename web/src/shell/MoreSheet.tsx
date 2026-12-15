import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { useBackfill } from '../api/hooks'
import { Badge } from '../ui/Badge'
import { Icon, type IconName } from '../ui/Icon'
import { SheetGrip } from '../ui/SheetGrip'

const LINKS: Array<{ to: string; label: string; icon: IconName }> = [
  { to: '/chat', label: 'Chat', icon: 'message' },
  { to: '/agente', label: 'Agente', icon: 'bot' },
  { to: '/execucoes', label: 'Execuções', icon: 'activity' },
  { to: '/seguranca', label: 'Segurança', icon: 'shield' },
  { to: '/configuracoes', label: 'Configurações', icon: 'settings' },
  { to: '/conta', label: 'Conta', icon: 'logout' },
]

const ADMIN_LINK = { to: '/admin', label: 'Administração', icon: 'users' } as const

export function MoreSheet({
  admin,
  onClose,
  onSignOut,
}: {
  admin: boolean
  onClose: () => void
  onSignOut: () => void
}) {
  const sheet = useRef<HTMLElement>(null)
  const backfill = useBackfill()
  const paused = backfill.data ? backfill.data.paused || backfill.data.deferred_until !== null : false

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="sheet-scrim" onClick={onClose}>
      <nav ref={sheet} className="ia-card sheet" aria-label="Mais" onClick={(e) => e.stopPropagation()}>
        <SheetGrip sheet={sheet} onClose={onClose} />
        {[...LINKS, ...(admin ? [ADMIN_LINK] : [])].map((l) => (
          <Link key={l.to} to={l.to} className="ia-sidenav__item sheet__item" onClick={onClose}>
            <Icon name={l.icon} size={18} />
            {l.label}
            {l.to === '/execucoes' && paused ? (
              <span style={{ marginLeft: 'auto' }}>
                <Badge tone="warning" icon="pause">
                  pausado
                </Badge>
              </span>
            ) : null}
          </Link>
        ))}
        <hr className="divider" style={{ margin: '6px 0' }} />
        <button type="button" className="ia-sidenav__item sheet__item sheet__btn" onClick={onSignOut}>
          <span className="ia-ico-danger">
            <Icon name="logout" size={18} />
          </span>
          Sair
        </button>
      </nav>
    </div>
  )
}
