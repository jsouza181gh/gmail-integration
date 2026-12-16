import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { relevantEmails, type RelevantFilter } from '../api/endpoints'
import { streamGreeting } from '../api/stream'
import { useBackfill, usePendingCount } from '../api/hooks'
import { dueLabel, formatPercent, formatWhen, longDate, senderName, subjectOf } from '../lib/format'
import { PAGE_SIZE, usePage } from '../lib/paging'
import { useTypewriter } from '../lib/typewriter'
import { CrivoMark, CrivoWordmark } from '../ui/Brand'
import { Badge } from '../ui/Badge'
import { Chip } from '../ui/Chip'
import { Empty } from '../ui/Empty'
import { EmailRow } from '../ui/Row'
import { Icon } from '../ui/Icon'
import { Page } from '../ui/Page'
import { Pagination } from '../ui/Pagination'
import { Progress } from '../ui/Progress'

function title(n: number, loading: boolean): string {
  if (loading) return 'Relevantes'
  if (n === 0) return 'Nada pede atenção agora'
  return n === 1 ? '1 coisa pede atenção' : `${n} coisas pedem atenção`
}

function subtitle(due: number, pending: number): string | undefined {
  const parts: string[] = []
  if (due > 0) parts.push(`${due} com prazo próximo`)
  if (pending > 0) parts.push(`${pending} ${pending === 1 ? 'sugestão' : 'sugestões'} do agente esperando você`)
  return parts.length ? `${parts.join(' e ')}.` : undefined
}

/** The same facts without the model: the header when the greeting can't load. */
function plainHead(n: number, loading: boolean, due: number, pending: number): string {
  const sub = subtitle(due, pending)
  return sub ? `${title(n, loading)}. ${sub}` : title(n, loading)
}

type GreetingState = 'loading' | 'writing' | 'done' | 'error'

/** The greeting the server streams (written by the model, from the same counts). */
function useGreeting(): { text: string; state: GreetingState } {
  const [text, setText] = useState('')
  const [state, setState] = useState<GreetingState>('loading')
  useEffect(() => {
    const ctl = new AbortController()
    streamGreeting((t) => {
      setText(t)
      setState('writing')
    }, ctl.signal)
      .then((final) => {
        setText(final)
        setState('done')
      })
      .catch(() => {
        if (!ctl.signal.aborted) setState('error')
      })
    return () => ctl.abort()
  }, [])
  return { text, state }
}

function Greeting({ kicker, fallback }: { kicker: string; fallback: string }) {
  const g = useGreeting()
  const text = g.state === 'error' ? fallback : g.text
  const typed = useTypewriter(text, true)
  const writing = g.state === 'loading' || g.state === 'writing' || typed.length < text.length
  return (
    <header className="greet">
      <span className="greet__brand">
        <CrivoMark size={30} />
        <CrivoWordmark height={22} />
      </span>
      <div className="greet__text">
        <span className="t-small ia-subtle">{kicker}</span>
        <h1 className={writing ? 'greet__line typing' : 'greet__line'} aria-busy={writing}>
          {typed || <span className="sr-only">Relevantes</span>}
        </h1>
      </div>
    </header>
  )
}

export default function Relevantes() {
  const [filter, setFilter] = useState<RelevantFilter>('all')
  const [page, setPage] = usePage(filter)
  const emails = useQuery({
    queryKey: ['emails', 'relevant', filter, page],
    queryFn: () => relevantEmails({ filter, offset: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  })
  const backfill = useBackfill()
  const pending = usePendingCount()
  const [now] = useState(() => new Date())

  const visible = emails.data?.items ?? []
  const all = emails.data?.all ?? 0
  const due = emails.data?.due_soon ?? 0
  const percent = backfill.data?.percent ?? null

  return (
    <Page>
      <Greeting kicker={longDate(now)} fallback={plainHead(all, emails.isPending, due, pending)} />

      <nav className="summary" aria-label="Resumo">
        <Link className="summary__item" to="/aprovacoes">
          <span className="ia-ico-accent">
            <Icon name="checkcheck" size={18} />
          </span>
          <span className="summary__text">
            {pending > 0 ? (
              <>
                <b className="ia-num">{pending}</b> {pending === 1 ? 'sugestão' : 'sugestões'} para aprovar
              </>
            ) : (
              'Nenhuma sugestão para aprovar'
            )}
          </span>
          <Icon name="chevronright" />
        </Link>
        <Link className="summary__item" to="/caixa">
          <span className="ia-ico-warning">
            <Icon name="calendar" size={18} />
          </span>
          <span className="summary__text">
            {due > 0 ? (
              <>
                <b className="ia-num">{due}</b> {due === 1 ? 'prazo próximo' : 'prazos próximos'}
              </>
            ) : (
              'Nenhum prazo próximo'
            )}
          </span>
          <Icon name="chevronright" />
        </Link>
        {backfill.data ? (
          <Link className="summary__item" to="/execucoes">
            <span style={{ color: 'var(--ink-subtle)' }}>
              <Icon name="activity" size={18} />
            </span>
            <span className="summary__text">
              {percent === null ? (
                'Histórico sendo indexado'
              ) : (
                <>
                  Histórico <b className="ia-num">{formatPercent(percent)}</b> indexado
                </>
              )}
            </span>
            <span style={{ width: 64, flex: 'none' }}>
              <Progress value={percent} />
            </span>
          </Link>
        ) : null}
      </nav>

      {all > 0 ? (
        <div className="spread" style={{ flexWrap: 'wrap' }}>
          <div className="chips" role="group" aria-label="Filtro">
            <Chip pressed={filter === 'all'} onClick={() => setFilter('all')}>{`Todos, ${all}`}</Chip>
            <Chip pressed={filter === 'deadline'} onClick={() => setFilter('deadline')}>Com prazo</Chip>
            <Chip pressed={filter === 'document'} onClick={() => setFilter('document')}>Com documento</Chip>
          </div>
          <span className="t-small ia-subtle">Ordenado por prazo</span>
        </div>
      ) : null}

      {emails.isError ? (
        <Empty text="Não foi possível carregar os e-mails relevantes." />
      ) : all === 0 && emails.isSuccess ? (
        <Empty text="Nenhum e-mail relevante no momento." />
      ) : (
        <section
          className="ia-card"
          style={{ padding: 6, display: 'flex', flexDirection: 'column', gap: 2 }}
          aria-label="E-mails relevantes"
        >
          {visible.map((e) => {
            const dl = dueLabel(e.deadline, now)
            return (
              <EmailRow
                key={e.id}
                to={`/caixa/${encodeURIComponent(e.id)}`}
                from={senderName(e.sender)}
                date={formatWhen(e.received_at, now)}
                subject={subjectOf(e)}
                snippet={e.snippet}
                meta={
                  <>
                    {e.category ? <Badge>{e.category}</Badge> : null}
                    {dl ? (
                      <Badge tone={dl.soon ? 'warning' : 'neutral'} icon="calendar">
                        {dl.text}
                      </Badge>
                    ) : null}
                    {e.has_document ? (
                      <Badge tone="info" icon="filetext">
                        Documento
                      </Badge>
                    ) : null}
                  </>
                }
              />
            )
          })}
          {visible.length === 0 && all > 0 ? (
            <p className="empty" style={{ margin: 0 }}>
              Nada aqui com esse filtro.
            </p>
          ) : null}
        </section>
      )}
      <Pagination page={page} total={emails.data?.total ?? 0} onPage={setPage} label="Páginas de relevantes" />
    </Page>
  )
}
