import { useCallback, useEffect, useRef, useState } from 'react'
import { messageAudioUrl } from '../../api/endpoints'
import type { ChatMessage } from '../../api/schemas'
import { renderMarkdown } from '../../lib/markdown'
import { useLatch, useTypewriter } from '../../lib/typewriter'
import { CrivoMark } from '../../ui/Brand'
import { Icon } from '../../ui/Icon'
import { CardView, type CardHandlers } from './cards'
import { duration } from './Composer'

function UserBubble({ m }: { m: ChatMessage }) {
  const [play, setPlay] = useState(false)
  return (
    <div className="chat-user t-body">
      {m.input === 'audio' ? (
        <span className="row t-small ia-subtle chat-user__audio">
          <Icon name="mic" />
          {`áudio, ${duration(m.audio_ms ?? 0)}`}
          {play ? null : (
            <button type="button" className="chat-link" onClick={() => setPlay(true)}>
              <Icon name="play" />
              Ouvir
            </button>
          )}
        </span>
      ) : null}
      {play ? <audio controls autoPlay src={messageAudioUrl(m.id)} className="chat-audio" /> : null}
      {m.text ? <span className="chat-user__text">{m.text}</span> : null}
      {!m.text && m.input === 'audio' ? <span className="ia-muted">transcrevendo…</span> : null}
    </div>
  )
}

const EVENT_PREFIX = '[evento] '

/** What the user did on a card, as the agent was told it: a quiet note, not a bubble. */
function EventNote({ m }: { m: ChatMessage }) {
  return (
    <p role="note" className="t-small ia-subtle chat-event">
      {m.text.startsWith(EVENT_PREFIX) ? m.text.slice(EVENT_PREFIX.length) : m.text}
    </p>
  )
}

function AssistantMessage({
  m,
  h,
  onRetry,
  onGrow,
}: {
  m: ChatMessage
  h: CardHandlers
  onRetry: (id: number) => void
  onGrow: () => void
}) {
  const live = m.status === 'queued' || m.status === 'running'
  // seen live: the answer is typed out as it streams in (history shows whole)
  const typed = useTypewriter(m.text, useLatch(live))
  const writing = typed.length < m.text.length || (live && m.text !== '')
  useEffect(() => {
    if (writing) onGrow()
  }, [typed, writing, onGrow])
  return (
    <div className="chat-bot">
      <span className="chat-bot__who" aria-hidden="true">
        <span className="chat-bot__avatar">
          <CrivoMark size={18} />
        </span>
        <span className="chat-bot__name">Crivo</span>
      </span>
      <div className="chat-bot__body">
        {typed ? (
          <div className={writing ? 't-body chat-md chat-md--writing' : 't-body chat-md'}>{renderMarkdown(typed)}</div>
        ) : null}
        {live && !m.text ? (
          <p className="t-small ia-muted chat-progress" role="status">
            <span className="chat-spinner" aria-hidden="true" />
            {m.progress ?? 'na fila…'}
          </p>
        ) : null}
        {m.status === 'failed' ? (
          <div className="toolbar">
            <p className="warn-line" role="alert" style={{ margin: 0 }}>
              <span className="ia-ico-warning">
                <Icon name="alert" />
              </span>
              {m.error ?? 'Não consegui responder.'}
            </p>
            <button type="button" className="ia-btn ia-btn--sm" onClick={() => onRetry(m.id)}>
              <Icon name="refresh" />
              Tentar de novo
            </button>
          </div>
        ) : null}
        {m.cards.map((c) => (
          <CardView key={c.id} card={c} h={h} />
        ))}
      </div>
    </div>
  )
}

export function MessageList({
  messages,
  h,
  onRetry,
}: {
  messages: ChatMessage[]
  h: CardHandlers
  onRetry: (id: number) => void
}) {
  const end = useRef<HTMLDivElement>(null)
  const follow = useCallback(() => end.current?.scrollIntoView?.({ block: 'end' }), [])
  const last = messages.at(-1)
  const signature = `${messages.length}:${last?.status}:${last?.text.length}:${last?.cards.length}`
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [signature])
  return (
    <div className="chat-thread" aria-live="polite">
      {messages.map((m) =>
        m.role === 'user' ? (
          m.input === 'event' ? (
            <EventNote key={m.id} m={m} />
          ) : (
            <UserBubble key={m.id} m={m} />
          )
        ) : (
          <AssistantMessage key={m.id} m={m} h={h} onRetry={onRetry} onGrow={follow} />
        ),
      )}
      <div ref={end} />
    </div>
  )
}
