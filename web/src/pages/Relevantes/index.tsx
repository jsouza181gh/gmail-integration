import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { markDone, markSeen, relevantBoard, snooze } from '../../api/endpoints'
import { qk, useBackfill, usePendingCount } from '../../api/hooks'
import type { EmailListItem, RelevantBoard } from '../../api/schemas'
import { DECISION_DELAY_MS, useDeferred } from '../../lib/deferred'
import { formatDayMonth, formatPercent, longDate } from '../../lib/format'
import { Empty } from '../../ui/Empty'
import { Icon } from '../../ui/Icon'
import { Page } from '../../ui/Page'
import { Progress } from '../../ui/Progress'
import { useToast } from '../../ui/Toast'
import { Block, LaterBlock } from './Block'
import { Greeting } from './Greeting'

const EMPTY = { items: [], total: 0 }

function without(board: RelevantBoard, gone: (id: string) => boolean): RelevantBoard {
  const left = ({ items, total }: RelevantBoard['unseen']) => {
    const kept = items.filter((e) => !gone(e.id))
    return { items: kept, total: total - (items.length - kept.length) }
  }
  return { deadlines: left(board.deadlines), unseen: left(board.unseen), later: left(board.later) }
}

/** Marks an e-mail: it leaves the screen at once and is saved when "Desfazer" runs out. */
function useMarks() {
  const qc = useQueryClient()
  const toast = useToast()
  const deferred = useDeferred(DECISION_DELAY_MS)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())

  const mark = (id: string, text: string, send: () => Promise<unknown>) => {
    const show = () => setHidden((h) => new Set([...h].filter((other) => other !== id)))
    setHidden((h) => new Set(h).add(id))
    deferred.schedule(text, async () => {
      // also out of the cache: leaving the screen now and coming back must not bring it back
      const before = qc.getQueryData<RelevantBoard>(qk.relevant)
      qc.setQueryData<RelevantBoard>(qk.relevant, (b) => b && without(b, (other) => other === id))
      try {
        await send()
      } catch {
        qc.setQueryData(qk.relevant, before) // offline, the refetch below fails too
        toast.show('Não foi possível salvar. Tente de novo.')
      }
      show() // from here on the list itself tells
      await qc.invalidateQueries({ queryKey: qk.relevant })
    })
    toast.show(text, {
      undo: () => {
        deferred.cancel()
        show()
      },
      ms: DECISION_DELAY_MS,
    })
  }
  return { hidden, mark }
}

export default function Relevantes() {
  const board = useQuery({ queryKey: qk.relevant, queryFn: relevantBoard })
  const backfill = useBackfill()
  const pending = usePendingCount()
  const [now] = useState(() => new Date())
  const { hidden, mark } = useMarks()

  const percent = backfill.data?.percent ?? null
  const { deadlines, unseen, later } = board.data
    ? without(board.data, (id) => hidden.has(id))
    : { deadlines: EMPTY, unseen: EMPTY, later: EMPTY }
  const nothing = deadlines.items.length + unseen.items.length + later.items.length === 0

  const done = (e: EmailListItem) => mark(e.id, 'Marcado como feito', () => markDone(e.id))
  const seen = (e: EmailListItem) => mark(e.id, 'Marcado como visto', () => markSeen(e.id))
  const onSnooze = (e: EmailListItem, until: string) =>
    mark(e.id, `Volta em ${formatDayMonth(until)}`, () => snooze(e.id, until))

  return (
    <Page>
      <Greeting kicker={longDate(now)} fallback="Relevantes" />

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

      {board.isError ? <Empty text="Não foi possível carregar os e-mails relevantes." /> : null}
      {board.isSuccess && nothing ? <Empty text="Nada pede sua atenção agora." /> : null}
      <Block title="Prazos próximos" label="Feito" {...deadlines} now={now} onMark={done} onSnooze={onSnooze} />
      <Block title="Ainda não vistos" label="Já vi" {...unseen} now={now} unread onMark={seen} onSnooze={onSnooze} />
      <LaterBlock title="Mais para frente" label="Feito" {...later} now={now} onMark={done} onSnooze={onSnooze} />
    </Page>
  )
}
