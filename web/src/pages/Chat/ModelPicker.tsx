// Model of the chat, picked from a pill inside the composer: a menu above it on
// wide screens, a bottom sheet on phones (same markup, CSS decides).
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../ui/Icon'
import { SheetGrip } from '../../ui/SheetGrip'

/** "gemini-3.5-flash-lite" -> "3.5 Flash Lite": what fits in the pill. */
export function modelShort(id: string): string {
  return id
    .replace(/^gemini-/, '')
    .split('-')
    .map((w) => (/^\d/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
}

/** "gemini-3.5-flash-lite" -> "Gemini 3.5 Flash Lite". */
export function modelFull(id: string): string {
  return id.startsWith('gemini-') ? `Gemini ${modelShort(id)}` : modelShort(id)
}

interface Props {
  models: string[]
  value: string | null
  onPick: (model: string | null) => void
}

export function ModelPicker({ models, value, onPick }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  const pick = (m: string | null) => {
    onPick(m)
    setOpen(false)
  }
  const options: Array<{ id: string | null; name: string; note: string }> = [
    { id: null, name: 'Auto', note: 'Recomendado · tenta do melhor ao mais leve' },
    ...models.map((m) => ({ id: m, name: modelFull(m), note: m })),
  ]

  return (
    <div className="chat-model" ref={root}>
      <button
        type="button"
        className="chat-model__pill"
        aria-label={`Modelo: ${value ? modelFull(value) : 'Auto'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={value ? modelFull(value) : 'Auto: tenta do melhor ao mais leve'}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="chat-model__name">{value ? modelShort(value) : 'Auto'}</span>
        <Icon name="chevrondown" size={14} />
      </button>
      {open ? (
        <div className="chat-model__scrim" onClick={() => setOpen(false)}>
          <div
            ref={menu}
            className="chat-model__menu"
            role="dialog"
            aria-label="Modelo do chat"
            onClick={(e) => e.stopPropagation()}
          >
            <SheetGrip sheet={menu} onClose={() => setOpen(false)} className="chat-model__grip" />
            <div className="chat-model__head">
              <span className="h-heading">Modelo</span>
              <span className="t-small ia-muted">Vale para as próximas mensagens.</span>
            </div>
            {options.map((o) => (
              <button
                key={o.id ?? 'auto'}
                type="button"
                className="chat-model__option"
                aria-pressed={o.id === value}
                onClick={() => pick(o.id)}
              >
                <span className="chat-model__text">
                  <span>{o.name}</span>
                  <span className="t-small ia-muted">{o.note}</span>
                </span>
                {o.id === value ? <Icon name="check" size={18} /> : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
