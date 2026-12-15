// The conversation history: a column beside the chat on wide screens, a bottom
// sheet (opened from the title) below that.
import { useEffect, useRef, useState } from 'react'
import type { Conversation } from '../../api/schemas'
import { formatWhen } from '../../lib/format'
import { Icon } from '../../ui/Icon'
import { SheetGrip } from '../../ui/SheetGrip'

const DAY_MS = 86_400_000

function dayStart(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Hoje / Ontem / Esta semana / Antes, newest first (the API already sorts). */
export function groupByDay(convs: Conversation[], now: Date): Array<{ label: string; items: Conversation[] }> {
  const today = dayStart(now)
  const groups = new Map<string, Conversation[]>()
  for (const c of convs) {
    const ago = Math.round((today - dayStart(new Date(c.updated_at))) / DAY_MS)
    const label = ago <= 0 ? 'Hoje' : ago === 1 ? 'Ontem' : ago < 7 ? 'Esta semana' : 'Antes'
    groups.set(label, [...(groups.get(label) ?? []), c])
  }
  return [...groups].map(([label, items]) => ({ label, items }))
}

interface Props {
  conversations: Conversation[]
  current: number | null
  now: Date
  onSelect: (id: number) => void
  onNew: () => void
}

export function ConversationList({ conversations, current, now, onSelect, onNew }: Props) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const shown = q ? conversations.filter((c) => (c.title ?? '').toLowerCase().includes(q)) : conversations
  return (
    <div className="chat-convs">
      <div className="chat-convs__head">
        <h2 className="h-heading">Conversas</h2>
        <button type="button" className="ia-btn ia-btn--primary ia-btn--sm chat-round" onClick={onNew}>
          <Icon name="plus" />
          Nova
        </button>
      </div>
      {conversations.length > 5 ? (
        <label className="chat-convs__search">
          <Icon name="search" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar conversas"
            aria-label="Buscar conversas"
          />
        </label>
      ) : null}
      <div className="chat-convs__list">
        {groupByDay(shown, now).map((g) => (
          <div key={g.label} className="chat-convs__group">
            <span className="t-small ia-muted chat-convs__label">{g.label}</span>
            {g.items.map((c) => (
              <button
                key={c.id}
                type="button"
                className="chat-convs__item"
                aria-current={c.id === current ? 'true' : undefined}
                onClick={() => onSelect(c.id)}
              >
                <span className="truncate">{c.title ?? 'Nova conversa'}</span>
                <span className="t-small ia-muted">{formatWhen(c.updated_at, now)}</span>
              </button>
            ))}
          </div>
        ))}
        {q && shown.length === 0 ? <p className="t-small ia-muted chat-convs__label">Nenhuma conversa com esse título.</p> : null}
      </div>
    </div>
  )
}

export function ConversationSheet({ onClose, ...props }: Props & { onClose: () => void }) {
  const sheet = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="sheet-scrim chat-convs-sheet" onClick={onClose}>
      <div ref={sheet} className="sheet" role="dialog" aria-label="Conversas" onClick={(e) => e.stopPropagation()}>
        <SheetGrip sheet={sheet} onClose={onClose} />
        <ConversationList
          {...props}
          onSelect={(id) => {
            props.onSelect(id)
            onClose()
          }}
          onNew={() => {
            props.onNew()
            onClose()
          }}
        />
      </div>
    </div>
  )
}
