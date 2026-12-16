// One component per card kind (src/chat/store.py CardView). Proposed cards
// carry the buttons; decided ones show their outcome.
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { ConfirmOptions } from '../../api/endpoints'
import type { ChatCard } from '../../api/schemas'
import { downloadDocument } from '../../lib/download'
import { POLICY_LABELS, TRIGGER_LABELS, actionKind } from '../../lib/labels'
import { Badge } from '../../ui/Badge'
import { Icon } from '../../ui/Icon'
import { usePaged } from '../../lib/paging'
import { Pagination } from '../../ui/Pagination'

export interface CardHandlers {
  onConfirm: (cardId: number, opts?: ConfirmOptions) => Promise<void>
  onCancel: (cardId: number) => Promise<void>
  onAdjust: (cardId: number) => Promise<void>
}

// SuggestedAction.status, as the Aprovações screen says it.
const SUGGESTION_STATUS: Record<string, string> = {
  pending: 'Pendente',
  approved: 'Aprovada',
  executed: 'Feita',
  rejected: 'Recusada',
  failed: 'Falhou',
}

export function suggestionStatus(status: string): string {
  return SUGGESTION_STATUS[status] ?? status
}

const SCOPES: Record<string, string> = {
  classification: 'ao classificar e-mails',
  decision: 'ao sugerir ações',
}

function Outcome({ card }: { card: ChatCard }) {
  if (card.status === 'confirmed') {
    // a suggestions card confirmed with "Recusar todas" was a refusal, not an approval
    if (card.kind === 'send') return <Badge tone="accent">Enviado</Badge>
    return card.verdict === 'reject' ? <Badge>Recusada</Badge> : <Badge tone="accent">Confirmada</Badge>
  }
  if (card.status === 'cancelled') return <Badge>Cancelada</Badge>
  if (card.status === 'failed') {
    return (
      <p className="warn-line" role="alert" style={{ margin: 0 }}>
        <span className="ia-ico-warning">
          <Icon name="alert" />
        </span>
        {`Não deu certo: ${card.error ?? 'erro desconhecido'}`}
      </p>
    )
  }
  return null
}

function Shell({ label, card, children }: { label: string; card: ChatCard; children: ReactNode }) {
  return (
    <section className="ia-card chat-card" aria-label={label}>
      <span className="ia-label">{label}</span>
      {children}
      <Outcome card={card} />
    </section>
  )
}

function useBusy(): [boolean, (run: () => Promise<void>) => void] {
  const [busy, setBusy] = useState(false)
  const run = (fn: () => Promise<void>) => {
    setBusy(true)
    void fn().finally(() => setBusy(false))
  }
  return [busy, run]
}

function DecideButtons({
  card,
  h,
  opts,
  confirmLabel = 'Confirmar',
  confirmIcon = 'check',
}: {
  card: ChatCard
  h: CardHandlers
  opts?: ConfirmOptions
  confirmLabel?: string
  confirmIcon?: 'check' | 'send'
}) {
  const [busy, run] = useBusy()
  if (card.status !== 'proposed') return null
  return (
    <div className="toolbar">
      <button
        type="button"
        className="ia-btn ia-btn--primary ia-btn--sm"
        disabled={busy}
        onClick={() => run(() => h.onConfirm(card.id, opts))}
      >
        <Icon name={confirmIcon} />
        {confirmLabel}
      </button>
      <button type="button" className="ia-btn ia-btn--sm" disabled={busy} onClick={() => run(() => h.onAdjust(card.id))}>
        Ajustar
      </button>
      <button
        type="button"
        className="ia-btn ia-btn--ghost ia-btn--sm"
        disabled={busy}
        onClick={() => run(() => h.onCancel(card.id))}
      >
        Cancelar
      </button>
    </div>
  )
}

function ActionLabel({ action }: { action: string }) {
  const info = actionKind(action)
  return (
    <dd className="row">
      <span style={info.danger ? { color: 'var(--danger)' } : undefined}>
        <Icon name={info.icon} />
      </span>
      {info.label}
    </dd>
  )
}

function RuleCard({ card, h }: { card: ChatCard; h: CardHandlers }) {
  const [existing, setExisting] = useState(card.apply_existing)
  const r = card.rule
  if (!r) return null
  const when = [
    r.sender_address && ['remetente for', r.sender_address],
    r.sender_domain && ['remetente for', r.sender_domain],
    r.category && ['categoria for', r.category],
    r.subject_contains && ['assunto contiver', `“${r.subject_contains}”`],
  ].filter((x): x is string[] => Array.isArray(x))
  const affected = card.affected ?? 0
  return (
    <Shell label="Nova regra de automação" card={card}>
      <dl className="kv">
        {when.map(([what, value], i) => (
          <div key={i} style={{ display: 'contents' }}>
            <dt>{i === 0 ? 'Quando' : 'E'}</dt>
            <dd>
              {`${what} `}
              <b>{value}</b>
            </dd>
          </div>
        ))}
        {r.unless_document ? (
          <>
            <dt>Exceto</dt>
            <dd>quando tiver documento (nota, boleto…)</dd>
          </>
        ) : null}
        <dt>Ação</dt>
        <ActionLabel action={r.action} />
        <dt>Modo</dt>
        <dd>
          <Badge>Sugerir (você aprova)</Badge>
        </dd>
      </dl>
      <p className="t-small ia-muted" style={{ margin: 0 }}>
        {affected > 0 ? (
          <>
            {'Afeta '}
            <span className="ia-num">{affected}</span>
            {affected === 1 ? ' e-mail que você já tem.' : ' e-mails que você já tem.'}
          </>
        ) : (
          'Não afeta nenhum e-mail que você já tem; vale do próximo em diante.'
        )}
      </p>
      {affected > 0 && card.status === 'proposed' ? (
        <label className="row t-small">
          <input type="checkbox" checked={existing} onChange={(e) => setExisting(e.target.checked)} />
          Gerar sugestões para eles também
        </label>
      ) : null}
      <DecideButtons card={card} h={h} opts={existing ? { apply_existing: true } : {}} />
    </Shell>
  )
}

function PreferenceCard({ card, h }: { card: ChatCard; h: CardHandlers }) {
  const p = card.preference
  if (!p) return null
  return (
    <Shell label="Nova preferência" card={card}>
      <p className="t-body" style={{ margin: 0 }}>
        {p.text}
      </p>
      <p className="t-small ia-muted" style={{ margin: 0 }}>{`O agente vai considerar isso ${SCOPES[p.scope] ?? p.scope}.`}</p>
      <DecideButtons card={card} h={h} />
    </Shell>
  )
}

function PromoteCard({ card, h }: { card: ChatCard; h: CardHandlers }) {
  const p = card.promote
  if (!p) return null
  return (
    <Shell label="Tornar regra automática" card={card}>
      <dl className="kv">
        <dt>Regra</dt>
        <dd>{p.name}</dd>
        <dt>Ação</dt>
        <ActionLabel action={p.action} />
        <dt>Histórico</dt>
        <dd className="ia-num">{`${p.fired} disparos, ${p.approved} aprovadas, ${p.rejected} recusadas`}</dd>
      </dl>
      <p className="t-small ia-muted" style={{ margin: 0 }}>
        Passa a agir sozinha, sem pedir sua aprovação.
      </p>
      <DecideButtons card={card} h={h} />
    </Shell>
  )
}

function PolicyCard({ card, h }: { card: ChatCard; h: CardHandlers }) {
  const p = card.policy
  if (!p) return null
  return (
    <Shell label="Mudar política" card={card}>
      <dl className="kv">
        <dt>Ação</dt>
        {p.target === 'apply_labels' ? <dd>Rótulos da IA</dd> : <ActionLabel action={p.target} />}
        <dt>Quando</dt>
        <dd>{TRIGGER_LABELS[p.trigger] ?? p.trigger}</dd>
        <dt>Passa a ser</dt>
        <dd>
          <Badge tone={p.policy === 'auto' ? 'accent' : 'neutral'}>{POLICY_LABELS[p.policy] ?? p.policy}</Badge>
        </dd>
      </dl>
      <DecideButtons card={card} h={h} />
    </Shell>
  )
}

/** "Lote 1 de 5 · 50 de ~201 e-mails" for a batch proposed from a Gmail search. */
function batchLabel(card: ChatCard): string | null {
  if (card.batch_no === null || card.batch_total === null) return null
  const batches = Math.max(card.batch_no, Math.ceil(card.batch_total / 50))
  return `Lote ${card.batch_no} de ${batches} · ${card.items.length} de ~${card.batch_total} e-mails`
}

function ActionsCard({ card, h }: { card: ChatCard; h: CardHandlers }) {
  const [busy, run] = useBusy()
  const n = card.items.length
  const batch = batchLabel(card)
  const pg = usePaged(card.items)
  return (
    <Shell label={batch ?? (n === 1 ? 'Sugestão' : `${n} sugestões`)} card={card}>
      <div className="chat-card__list">
        {pg.slice.map((it) => {
          const kind = it.action_kind ? actionKind(it.action_kind).label : null
          return (
            <div key={it.action_id} className="ia-row chat-card__item">
              {kind ? <span className="chat-card__kind">{kind}</span> : null}
              <span className="chat-card__text">
                <span className="truncate">{it.title}</span>
                <span className="t-small ia-muted truncate">
                  {kind ? <span className="chat-card__kind-inline">{`${kind} · `}</span> : null}
                  {it.subtitle}
                </span>
              </span>
              {it.status ? <span className="t-small ia-muted chat-card__status">{suggestionStatus(it.status)}</span> : null}
            </div>
          )
        })}
      </div>
      <Pagination page={pg.page} total={pg.total} onPage={pg.setPage} compact label="Páginas das sugestões" />
      {card.comment ? <p className="t-small ia-muted" style={{ margin: 0 }}>{`Comentário: ${card.comment}`}</p> : null}
      <div className="toolbar">
        {card.status === 'proposed' && n > 0 ? (
          <>
            <button
              type="button"
              className={card.verdict === 'reject' ? 'ia-btn ia-btn--sm' : 'ia-btn ia-btn--primary ia-btn--sm'}
              disabled={busy}
              onClick={() => run(() => h.onConfirm(card.id, { verdict: 'approve' }))}
            >
              <Icon name="check" />
              {n === 1 ? 'Aprovar' : 'Aprovar todas'}
            </button>
            <button
              type="button"
              className={card.verdict === 'reject' ? 'ia-btn ia-btn--primary ia-btn--sm' : 'ia-btn ia-btn--sm'}
              disabled={busy}
              onClick={() => run(() => h.onConfirm(card.id, { verdict: 'reject' }))}
            >
              <Icon name="x" />
              {n === 1 ? 'Recusar' : 'Recusar todas'}
            </button>
          </>
        ) : null}
        <Link className="ia-btn ia-btn--ghost ia-btn--sm" to="/aprovacoes">
          Abrir em Aprovações
        </Link>
      </div>
    </Shell>
  )
}

function EmailsCard({ card }: { card: ChatCard }) {
  const pg = usePaged(card.items)
  return (
    <section className="ia-card chat-card" aria-label="E-mails">
      {pg.slice.map((it) =>
        it.email_id ? (
          <Link key={it.email_id} className="ia-row chat-card__item" to={`/caixa/${encodeURIComponent(it.email_id)}`}>
            <Icon name="mail" />
            <span className="chat-card__text">
              <span className="truncate">{it.title}</span>
              <span className="t-small ia-muted truncate">{it.subtitle}</span>
            </span>
            <Icon name="chevronright" />
          </Link>
        ) : null,
      )}
      <Pagination page={pg.page} total={pg.total} onPage={pg.setPage} compact label="Páginas dos e-mails" />
    </section>
  )
}

function DocumentsCard({ card }: { card: ChatCard }) {
  const [busy, run] = useBusy()
  const pg = usePaged(card.items)
  return (
    <>
      {pg.slice.map((it) =>
        it.attachment_id !== null ? (
          <div key={it.attachment_id} className="ia-card doc-card">
            <span className="doc-card__icon" style={{ color: 'var(--info)' }}>
              <Icon name="filetext" />
            </span>
            <span className="doc-card__text">
              <span className="h-heading truncate" style={{ fontSize: 14 }}>
                {it.title}
              </span>
              <span className="t-small ia-muted">{it.subtitle}</span>
            </span>
            <button
              type="button"
              className="ia-btn ia-btn--accent ia-btn--sm"
              disabled={busy}
              onClick={() => run(() => downloadDocument(it.attachment_id as number))}
            >
              <Icon name="download" />
              Baixar
            </button>
          </div>
        ) : null,
      )}
      <Pagination page={pg.page} total={pg.total} onPage={pg.setPage} compact label="Páginas dos documentos" />
    </>
  )
}

function SendCard({ card, h }: { card: ChatCard; h: CardHandlers }) {
  const m = card.mail
  if (!m) return null
  return (
    <Shell label="Enviar e-mail" card={card}>
      <dl className="kv">
        <dt>Para</dt>
        <dd>{m.to}</dd>
        <dt>Assunto</dt>
        <dd>{m.subject}</dd>
      </dl>
      <p className="t-body chat-card__mail">{m.body}</p>
      {card.status === 'proposed' ? (
        <p className="t-small ia-muted" style={{ margin: 0 }}>
          Sai da sua conta do Gmail só quando você tocar em Enviar.
        </p>
      ) : null}
      <DecideButtons card={card} h={h} confirmLabel="Enviar" confirmIcon="send" />
    </Shell>
  )
}

export function CardView({ card, h }: { card: ChatCard; h: CardHandlers }) {
  switch (card.kind) {
    case 'rule':
      return <RuleCard card={card} h={h} />
    case 'preference':
      return <PreferenceCard card={card} h={h} />
    case 'promote':
      return <PromoteCard card={card} h={h} />
    case 'policy':
      return <PolicyCard card={card} h={h} />
    case 'actions':
      return <ActionsCard card={card} h={h} />
    case 'emails':
      return <EmailsCard card={card} />
    case 'documents':
      return <DocumentsCard card={card} />
    case 'send':
      return <SendCard card={card} h={h} />
  }
}
