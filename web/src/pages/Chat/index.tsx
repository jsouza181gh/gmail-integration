import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import * as api from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import type { ChatMessage } from '../../api/schemas'
import { CrivoMark } from '../../ui/Brand'
import { Empty } from '../../ui/Empty'
import { Icon } from '../../ui/Icon'
import { useToast } from '../../ui/Toast'
import type { CardHandlers } from './cards'
import { Composer } from './Composer'
import { ConversationList, ConversationSheet } from './Conversations'
import { MessageList } from './MessageList'
import { ModelPicker } from './ModelPicker'
import { useChat } from './useChat'

function why(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.detail : fallback
}

const MODEL_KEY = 'chat.model'

function readModel(): string | null {
  try {
    return localStorage.getItem(MODEL_KEY)
  } catch {
    return null
  }
}

function writeModel(model: string | null) {
  try {
    if (model) localStorage.setItem(MODEL_KEY, model)
    else localStorage.removeItem(MODEL_KEY)
  } catch {
    // storage may be unavailable
  }
}

const LIVE = new Set(['queued', 'running'])

const SUGGESTIONS = [
  'O que tenho para aprovar?',
  'Boletos que vencem esta semana',
  'Resuma o que chegou hoje',
]

/** Toasts each model call that failed while an answer was in flight, and the
 * answer's own failure - only when the user pinned a model for the turn (in
 * Automático the chain falls back silently); history loaded with the page
 * stays quiet. */
function useFailureToasts(messages: ChatMessage[], show: (text: string) => void) {
  const watched = useRef(new Map<number, number>())
  useEffect(() => {
    let pinned: string | null = null
    for (const m of messages) {
      if (m.role === 'user') {
        pinned = m.model
        continue
      }
      if (!pinned) continue
      const seen = watched.current.get(m.id)
      if (seen === undefined) {
        if (LIVE.has(m.status)) watched.current.set(m.id, m.failures.length)
        continue
      }
      for (const f of m.failures.slice(seen)) show(`${f.model}: ${f.reason}`)
      watched.current.set(m.id, m.failures.length)
      if (!LIVE.has(m.status)) {
        watched.current.delete(m.id)
        if (m.status === 'failed' && m.error) show(m.error)
      }
    }
  }, [messages, show])
}

/** Exposes the visible viewport (it shrinks under the on-screen keyboard) as
 * --vv-height/--vv-top, so the phone layout keeps the composer right above it. */
function useVisualViewport() {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    const apply = () => {
      root.style.setProperty('--vv-height', `${vv.height}px`)
      root.style.setProperty('--vv-top', `${vv.offsetTop}px`)
    }
    apply()
    vv.addEventListener('resize', apply)
    vv.addEventListener('scroll', apply)
    return () => {
      vv.removeEventListener('resize', apply)
      vv.removeEventListener('scroll', apply)
      root.style.removeProperty('--vv-height')
      root.style.removeProperty('--vv-top')
    }
  }, [])
}

export default function Chat() {
  const chat = useChat()
  const toast = useToast()
  const models = useQuery({ queryKey: ['chat', 'models'], queryFn: () => api.chatModels() })
  const [model, setModel] = useState<string | null>(readModel)
  const chosen = model && models.data?.models.includes(model) ? model : null
  const pickModel = (m: string | null) => {
    writeModel(m)
    setModel(m)
  }
  useFailureToasts(chat.messages, toast.show)
  const [params, setParams] = useSearchParams()
  // 'Discutir no chat' (Aprovações) arrives as ?draft=...
  const [text, setText] = useState(() => params.get('draft') ?? '')
  const [now] = useState(() => new Date())

  const hasDraft = params.has('draft')
  useEffect(() => {
    if (hasDraft) setParams({}, { replace: true })
  }, [hasDraft, setParams])

  // Phones: the chat is a full screen of its own (no bottom nav); Voltar leaves it.
  const navigate = useNavigate()
  const back = () => {
    const idx: unknown = (window.history.state as { idx?: unknown } | null)?.idx
    if (typeof idx === 'number' && idx > 0) navigate(-1)
    else navigate('/')
  }
  useVisualViewport()

  const attempt = async (fn: () => Promise<void>, fallback: string): Promise<boolean> => {
    try {
      await fn()
      return true
    } catch (err) {
      toast.show(why(err, fallback))
      return false
    }
  }

  const h: CardHandlers = {
    onConfirm: async (id, opts) => {
      await attempt(() => chat.confirm(id, opts), 'Não foi possível confirmar.')
    },
    onCancel: async (id) => {
      await attempt(() => chat.cancel(id), 'Não foi possível cancelar.')
    },
    onAdjust: async (id) => {
      if (await attempt(() => chat.cancel(id), 'Não foi possível cancelar.')) setText('Ajuste: ')
    },
  }

  const [sheet, setSheet] = useState(false)
  // Phones: close the on-screen keyboard before the sheet covers the page. With it
  // left open, switching conversations from the sheet could leave the composer
  // unpainted and dead to taps on Android Chrome.
  const openSheet = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setSheet(true)
  }
  const newConv = () => void attempt(chat.newConversation, 'Não foi possível abrir uma conversa.')
  const send = (t: string) => attempt(() => chat.send(t, chosen), 'Não foi possível enviar.')
  const empty = !chat.loading && !chat.loadError && chat.messages.length === 0
  const title = chat.conversations.find((c) => c.id === chat.current)?.title ?? 'Nova conversa'
  const list = {
    conversations: chat.conversations,
    current: chat.current,
    now,
    onSelect: chat.select,
    onNew: newConv,
  }

  return (
    <div className="chat-page">
      <aside className="chat-side" aria-label="Histórico">
        <ConversationList {...list} />
      </aside>
      <div className={empty ? 'chat-col chat-col--empty' : 'chat-col'}>
        <header className="chat-head">
          <button type="button" className="ia-btn ia-btn--ghost ia-btn--icon chat-round chat-back" aria-label="Voltar" onClick={back}>
            <Icon name="chevronleft" size={22} />
          </button>
          <h1 className="h-heading chat-title truncate">{title}</h1>
          <button
            type="button"
            className="chat-title-btn"
            aria-label={`Trocar de conversa: ${title}`}
            onClick={openSheet}
          >
            <span className="truncate">{title}</span>
            <Icon name="chevrondown" />
          </button>
          <button type="button" className="ia-btn ia-btn--icon chat-round chat-new" aria-label="Nova conversa" onClick={newConv}>
            <Icon name="plus" size={18} />
          </button>
        </header>

        <main className="chat-main">
          {chat.loadError ? <Empty text="Não foi possível carregar a conversa." /> : null}
          {empty ? (
            <div className="chat-hello">
              <span className="chat-hello__mark" aria-hidden="true">
                <CrivoMark size={28} />
              </span>
              <h2 className="chat-hello__title">Como posso ajudar com seus e-mails?</h2>
              <p className="ia-muted">Pergunte sobre e-mails e documentos, veja o que tem para aprovar ou dite uma regra.</p>
              <div className="chat-hello__chips">
                {SUGGESTIONS.map((t) => (
                  <button key={t} type="button" className="ia-btn chat-round" disabled={chat.busy} onClick={() => void send(t)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <MessageList
            messages={chat.messages}
            h={h}
            onRetry={(id) => void attempt(() => chat.retry(id), 'Não foi possível tentar de novo.')}
          />
        </main>

        <footer className="chat-foot">
          <Composer
            text={text}
            onText={setText}
            busy={chat.busy}
            onSend={send}
            onAudio={(wav) => attempt(() => chat.sendAudio(wav, chosen), 'Não foi possível enviar o áudio.')}
            onError={(m) => toast.show(m)}
            leading={<ModelPicker models={models.data?.models ?? []} value={chosen} onPick={pickModel} />}
          />
          <p className="t-small ia-subtle chat-hint">Enter envia · Shift + Enter quebra a linha</p>
        </footer>
      </div>
      {sheet ? <ConversationSheet {...list} onClose={() => setSheet(false)} /> : null}
    </div>
  )
}
