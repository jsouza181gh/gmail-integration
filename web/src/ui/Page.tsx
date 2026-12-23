import type { ReactNode } from 'react'

export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <div className={wide ? 'page page--wide' : 'page'}>{children}</div>
}

/** Top of a page. The title shows on phones only, where "Mais" hides the menu
 * item; on wider screens the side menu already names the page. */
export function PageHead({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className={subtitle || actions ? 'page-head' : 'page-head page-head--bare'}>
      <div className="page-head__text">
        <h1 className="h-display">{title}</h1>
        {subtitle ? (
          <p className="t-body ia-muted" style={{ margin: 0 }}>
            {subtitle}
          </p>
        ) : null}
      </div>
      {actions ? <div className="toolbar">{actions}</div> : null}
    </header>
  )
}
