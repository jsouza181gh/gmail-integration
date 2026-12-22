import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { logout } from '../api/endpoints'
import { useMe, usePendingCount } from '../api/hooks'
import { MarksProvider } from '../lib/marks'
import { useThemeSync } from '../lib/theme'
import { BottomNav } from './BottomNav'
import { ChatFab } from './ChatFab'
import { MoreSheet } from './MoreSheet'
import { SideNav } from './SideNav'
import { WarningsBanner } from './WarningsBanner'

export function Shell() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const me = useMe()
  const pending = usePendingCount()
  const [moreOpen, setMoreOpen] = useState(false)
  const { pathname } = useLocation()
  const fab = !(pathname === '/chat' || pathname.startsWith('/chat/'))
  // The chat collapses the side menu to icons; the toggle opens it while there.
  const [navOpen, setNavOpen] = useState(false)
  useThemeSync(me.data?.theme_mode, me.data?.theme_accent)

  // a new screen starts at its top (the browser keeps the old scroll otherwise);
  // opening or closing an e-mail keeps the Caixa list where it was
  const section = pathname.split('/')[1] ?? ''
  const scrollKey = section === 'caixa' ? section : pathname
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [scrollKey])

  const signOut = async () => {
    try {
      await logout()
    } finally {
      qc.clear()
      navigate('/login', { replace: true })
    }
  }

  return (
    <div className={fab ? 'shell ia-root' : 'shell shell--chat ia-root'}>
      <div className="shell__side">
        <SideNav
          pending={pending}
          username={me.data?.username ?? ''}
          admin={me.data?.role === 'admin'}
          onSignOut={() => void signOut()}
          collapsed={!fab && !navOpen}
          onToggle={fab ? undefined : () => setNavOpen((v) => !v)}
        />
      </div>
      <main className="shell__main">
        <WarningsBanner />
        <MarksProvider>
          <Outlet />
        </MarksProvider>
      </main>
      {fab ? <ChatFab /> : null}
      <div className="shell__bottom">
        <BottomNav pending={pending} onMore={() => setMoreOpen(true)} />
      </div>
      {moreOpen ? <MoreSheet
          admin={me.data?.role === 'admin'}
          onClose={() => setMoreOpen(false)}
          onSignOut={() => void signOut()}
        /> : null}
    </div>
  )
}
