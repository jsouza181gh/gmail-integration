import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { markDone, markSeen, relevantBoard, snooze } from '../../api/endpoints'
import { qk, useBackfill, usePendingCount } from '../../api/hooks'
import type { EmailListItem } from '../../api/schemas'
import { formatDayMonth, formatPercent } from '../../lib/format'
import { useMarks, withoutEmails } from '../../lib/marks'
import { Empty } from '../../ui/Empty'
import { Icon } from '../../ui/Icon'
import { Page } from '../../ui/Page'
import { Progress } from '../../ui/Progress'
import { Block, LaterBlock } from './Block'
import { Greeting } from './Greeting'

const EMPTY = { items: [], total: 0 }

export default function Relevantes() {
  const board = useQuery({ queryKey: qk.relevant, queryFn: relevantBoard })
  const backfill = useBackfill()
  const pending = usePendingCount()
  const [now] = useState(() => new Date())
  const { hidden, mark } = useMarks()

  const percent = backfill.data?.percent ?? null
  const { deadlines, unseen, later } = board.data
    ? withoutEmails(board.data, (id) => hidden.has(id))
    : { deadlines: EMPTY, unseen: EMPTY, later: EMPTY }
  const nothing = deadlines.items.length + unseen.items.length + later.items.length === 0

  const done = (e: EmailListItem) => mark(e.id, 'Marcado como feito', () => markDone(e.id))
  const seen = (e: EmailListItem) => mark(e.id, 'Marcado como visto', () => markSeen(e.id))
  const onSnooze = (e: EmailListItem, until: string) =>
    mark(e.id, `Volta em ${formatDayMonth(until)}`, () => snooze(e.id, until))

  return (
    <Page>
      <Greeting now={now} />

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
