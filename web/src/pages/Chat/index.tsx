import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import * as api from '../../api/endpoints'
import { ApiError } from '../../api/errors'
import type { ChatMessage } from '../../api/schemas'
import { formatWhen } from '../../lib/format'
import { Empty } from '../../ui/Empty'
import { Icon } from '../../ui/Icon'
import { useToast } from '../../ui/Toast'
import type { CardHandlers } from './cards'
import { Composer } from './Composer'
import { MessageList } from './MessageList'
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

  return (
    <div className="chat-page">
      <header className="chat-head">
        <h1 className="h-heading">Chat</h1>
        <span className="toolbar chat-head__tools">
          <label className="chat-model" title="Modelo do chat: Auto tenta do melhor ao mais leve">
            <span>Modelo:</span>
            <select aria-label="Modelo" value={chosen ?? ''} onChange={(e) => pickModel(e.target.value || null)}>
              <option value="">Auto</option>
              {(models.data?.models ?? []).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <Icon name="chevrondown" />
          </label>
          {chat.conversations.length > 1 ? (
            <label className="ia-input ia-input--dark chat-conv" style={{ height: 32 }}>
              <select
                aria-label="Conversa"
                value={chat.current ?? ''}
                onChange={(e) => chat.select(Number(e.target.value))}
              >
                {chat.conversations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {`${c.title ?? 'Sem título'} · ${formatWhen(c.updated_at, now)}`}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <button
            type="button"
            className="ia-btn ia-btn--sm chat-new"
            aria-label="Nova conversa"
            onClick={() => void attempt(chat.newConversation, 'Não foi possível abrir uma conversa.')}
          >
            <Icon name="plus" />
            <span className="chat-new__text">Nova conversa</span>
          </button>
          <button type="button" className="ia-btn ia-btn--ghost ia-btn--sm chat-back" onClick={back}>
            Voltar
          </button>
        </span>
      </header>

      <main className="chat-main">
        {chat.loadError ? <Empty text="Não foi possível carregar a conversa." /> : null}
        {!chat.loading && !chat.loadError && chat.messages.length === 0 ? (
          <Empty text="Pergunte sobre seus e-mails e documentos, peça o que tem para aprovar ou dite uma regra." />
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
          onSend={(t) => attempt(() => chat.send(t, chosen), 'Não foi possível enviar.')}
          onAudio={(wav) => attempt(() => chat.sendAudio(wav, chosen), 'Não foi possível enviar o áudio.')}
          onError={(m) => toast.show(m)}
        />
      </footer>
    </div>
  )
}
