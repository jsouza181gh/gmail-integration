// Configurações → Aparência: mode + accent colour (Figma: "Conceito — Temas").
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type CSSProperties, type FormEvent } from 'react'
import * as api from '../api/endpoints'
import { ApiError } from '../api/errors'
import { qk, useMe } from '../api/hooks'
import type { Me } from '../api/schemas'
import {
  applyTheme,
  BRASA,
  isHex,
  PRESETS,
  scaleFor,
  STEPS,
  type Scale,
  type ThemeMode,
} from '../lib/theme'
import { Badge } from '../ui/Badge'
import { Chip } from '../ui/Chip'
import { Icon } from '../ui/Icon'
import { Switch } from '../ui/Switch'
import { useToast } from '../ui/Toast'

const MODES: { key: ThemeMode; label: string }[] = [
  { key: 'dark', label: 'Escuro' },
  { key: 'light', label: 'Claro' },
  { key: 'auto', label: 'Automático' },
]

const DARK = { bg: '#121212', card: '#232323', ink: '#f5f5f5' }
const LIGHT = { bg: '#f2f2f2', card: '#ffffff', ink: '#161616' }

function Mini({ look, accent, soft }: { look: typeof DARK; accent: string; soft: string }) {
  return (
    <span className="theme-mini" style={{ background: look.bg }}>
      <span className="theme-mini__card" style={{ background: look.card }}>
        <span className="theme-mini__line" style={{ background: look.ink }} />
        <span className="theme-mini__line theme-mini__line--short" style={{ background: look.ink }} />
      </span>
      <span className="theme-mini__pills">
        <span style={{ background: accent }} />
        <span style={{ background: soft }} />
      </span>
    </span>
  )
}

function Thumb({ mode, scale }: { mode: ThemeMode; scale: Scale }) {
  const dark = <Mini look={DARK} accent={scale[500]} soft={scale[800]} />
  const light = <Mini look={LIGHT} accent={scale[500]} soft={scale[100]} />
  return (
    <span className="theme-thumb" aria-hidden="true">
      {mode === 'dark' ? dark : mode === 'light' ? light : <>{dark}{light}</>}
    </span>
  )
}

const presetOf = (accent: string) => PRESETS.find((p) => p.hex === accent.toLowerCase())

export function AppearanceCard() {
  const me = useMe()
  const qc = useQueryClient()
  const toast = useToast()
  const mode = me.data?.theme_mode ?? 'dark'
  const accent = me.data?.theme_accent ?? BRASA
  const [custom, setCustom] = useState(false)
  const [hex, setHex] = useState(accent)
  const [preview, setPreview] = useState(true)

  const save = useMutation({
    mutationFn: (next: { mode: ThemeMode; accent: string }) => api.setTheme(next.mode, next.accent),
    onMutate: (next) => {
      const before = qc.getQueryData<Me>(qk.me)
      if (before) qc.setQueryData<Me>(qk.me, { ...before, theme_mode: next.mode, theme_accent: next.accent })
      applyTheme(next.mode, next.accent)
      return before
    },
    onError: (err, _next, before) => {
      if (before) {
        qc.setQueryData<Me>(qk.me, before)
        applyTheme(before.theme_mode, before.theme_accent)
      }
      toast.show(err instanceof ApiError ? err.detail : 'Não foi possível salvar a aparência.')
    },
  })

  const pick = (next: { mode?: ThemeMode; accent?: string }) =>
    save.mutate({ mode: next.mode ?? mode, accent: (next.accent ?? accent).toLowerCase() })

  const submitHex = (e: FormEvent) => {
    e.preventDefault()
    const v = hex.trim().startsWith('#') ? hex.trim() : `#${hex.trim()}`
    if (!isHex(v)) {
      toast.show('Use um hex de 6 dígitos, como #2AA7FE.')
      return
    }
    pick({ accent: v })
    setCustom(false)
  }

  const scale = scaleFor(accent)
  const preset = presetOf(accent)
  const swatch = (bg: string): CSSProperties => ({ background: bg })

  return (
    <section className="ia-card stack" aria-label="Aparência">
      <div className="row">
        <h2 className="h-heading">Aparência</h2>
        <Badge tone="accent">Novo</Badge>
      </div>
      <p className="t-small ia-muted" style={{ margin: 0 }}>
        Escolha o modo e a cor do Crivo. A cor escolhida gera todos os tons do sistema e vale só para a sua conta, em
        todos os aparelhos.
      </p>
      <div className="theme-grid">
        <div className="stack">
          <div className="theme-group">
            <span className="ia-label">Modo</span>
            <div className="theme-modes" role="radiogroup" aria-label="Modo">
              {MODES.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  role="radio"
                  aria-checked={mode === m.key}
                  className="theme-mode"
                  onClick={() => pick({ mode: m.key })}
                >
                  <Thumb mode={m.key} scale={scale} />
                  <span className="theme-mode__label">
                    <span className="theme-radio" aria-hidden="true" />
                    {m.label}
                  </span>
                </button>
              ))}
            </div>
            <p className="t-small ia-subtle" style={{ margin: 0 }}>
              Automático segue o modo do aparelho (claro de dia, escuro à noite, se o sistema fizer isso).
            </p>
          </div>
          <div className="theme-group">
            <span className="ia-label">Cor</span>
            <div className="theme-swatches" role="radiogroup" aria-label="Cor">
              {PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  role="radio"
                  aria-checked={preset?.key === p.key}
                  aria-label={p.name}
                  title={p.name}
                  className="theme-swatch"
                  onClick={() => pick({ accent: p.hex })}
                >
                  <span style={swatch(p.hex)} />
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={!preset}
                aria-label="Personalizada"
                title="Personalizada"
                className="theme-swatch theme-swatch--custom"
                onClick={() => {
                  setHex(accent.toUpperCase())
                  setCustom((v) => !v)
                }}
              >
                {preset ? <Icon name="plus" size={16} /> : <span style={swatch(scale[500])} />}
              </button>
            </div>
            {custom ? (
              <form className="theme-hex-form" onSubmit={submitHex}>
                <span className="ia-input">
                  <input
                    type="color"
                    aria-label="Escolher no seletor"
                    value={isHex(hex) ? hex.toLowerCase() : accent}
                    onChange={(e) => setHex(e.target.value.toUpperCase())}
                    className="theme-hex-form__picker"
                  />
                  <input
                    aria-label="Hex personalizado"
                    value={hex}
                    maxLength={7}
                    spellCheck={false}
                    onChange={(e) => setHex(e.target.value)}
                  />
                </span>
                <button type="submit" className="ia-btn ia-btn--primary ia-btn--sm">
                  Aplicar
                </button>
              </form>
            ) : null}
            <div className="row theme-current">
              <span className="h-heading">{preset?.name ?? 'Personalizada'}</span>
              <span className="theme-hex">
                <span style={swatch(scale[500])} />
                {scale[500].toUpperCase()}
              </span>
            </div>
          </div>
        </div>
        <div className="stack">
          <div className="theme-group">
            <span className="ia-label">Tons gerados a partir da cor</span>
            <div className="theme-tones">
              {STEPS.map((k) => (
                <span key={k} className="theme-tone">
                  <span style={swatch(scale[k])} />
                  <span className="theme-tone__k">{k}</span>
                </span>
              ))}
            </div>
            <p className="t-small ia-subtle" style={{ margin: 0 }}>
              Mesma luminosidade e intensidade dos tons da Brasa; só o matiz muda. Fundo e texto ficam neutros (claro ou
              escuro).
            </p>
          </div>
          <div className="theme-group">
            <span className="ia-label">Prévia</span>
            <div className="toolbar theme-preview">
              <button type="button" className="ia-btn ia-btn--primary ia-btn--sm" tabIndex={-1}>
                Aprovar
              </button>
              <button type="button" className="ia-btn ia-btn--sm" tabIndex={-1}>
                Discutir no chat
              </button>
              <Badge tone="accent">Conectado</Badge>
              <Chip pressed onClick={() => undefined}>Fiscal</Chip>
              <Chip pressed={false} onClick={() => undefined}>Bancos</Chip>
            </div>
            <Switch checked={preview} onChange={setPreview} label="Aprovar sozinho os de alta confiança" />
          </div>
        </div>
      </div>
    </section>
  )
}
