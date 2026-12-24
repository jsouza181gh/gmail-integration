import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { toIsoDay } from '../../lib/format'
import { addDays, snoozeOptions } from '../../lib/snooze'
import { Icon } from '../../ui/Icon'
import { useIsPhone } from '../../ui/useIsPhone'

const MENU_ROOM = 260 // menu height plus the phone's bottom bar

/** "Lembrar depois": quick days, or any date up to a year ahead. */
export function SnoozeMenu({ deadline, onPick }: { deadline: string | null; onPick: (until: string) => void }) {
  const phone = useIsPhone()
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [date, setDate] = useState('')
  const [today, setToday] = useState(() => new Date())
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  const close = () => {
    setOpen(false)
    setChoosing(false)
    setDate('')
  }

  const toggle = () => {
    if (open) return close()
    setToday(new Date()) // the page may have been open since yesterday
    const below = window.innerHeight - (button.current?.getBoundingClientRect().bottom ?? 0)
    setUp(below < MENU_ROOM)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>(choosing ? 'input' : '[role="menuitem"]')?.focus()
  }, [open, choosing])

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) close()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return
    if (e.key === 'Escape') {
      close()
      button.current?.focus()
    } else if (e.key === 'Tab' && !choosing) {
      close()
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !choosing) {
      e.preventDefault()
      const items = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
      const at = items.findIndex((i) => i === document.activeElement)
      items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
    }
  }

  const place = up ? 'snooze__menu snooze__menu--up' : 'snooze__menu'
  return (
    <div className="snooze" ref={root} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className={phone ? 'ia-btn ia-btn--sm ia-btn--icon' : 'ia-btn ia-btn--ghost ia-btn--sm ia-btn--icon'}
        aria-label="Lembrar depois"
        title="Lembrar depois"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        <Icon name="clock" />
      </button>
      {open && !choosing ? (
        <div className={place} role="menu" aria-label="Lembrar depois">
          {snoozeOptions(today, deadline).map((o) => (
            <button key={o.label} type="button" role="menuitem" tabIndex={-1} onClick={() => onPick(o.until)}>
              {o.label}
            </button>
          ))}
          <button type="button" role="menuitem" tabIndex={-1} onClick={() => setChoosing(true)}>
            Escolher data
          </button>
        </div>
      ) : null}
      {open && choosing ? (
        <form
          className={`${place} snooze__date`}
          onSubmit={(e) => {
            e.preventDefault()
            if (date) onPick(date)
          }}
        >
          <label className="ia-input">
            <input
              type="date"
              aria-label="Escolher data"
              required
              min={toIsoDay(addDays(today, 1))}
              max={toIsoDay(addDays(today, 365))}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <button type="submit" className="ia-btn ia-btn--sm">
            Lembrar
          </button>
        </form>
      ) : null}
    </div>
  )
}
