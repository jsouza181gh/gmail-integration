import type { EmailListItem } from '../../api/schemas'
import { dueLabel, formatWhen, senderName, subjectOf } from '../../lib/format'
import { usePaged } from '../../lib/paging'
import { Badge } from '../../ui/Badge'
import { Icon } from '../../ui/Icon'
import { Pagination } from '../../ui/Pagination'
import { EmailRow } from '../../ui/Row'
import { useIsPhone } from '../../ui/useIsPhone'
import { SnoozeMenu } from './SnoozeMenu'

export interface Marks {
  /** Text of the button that takes the e-mail out: "Feito" or "Já vi". */
  label: string
  onMark: (e: EmailListItem) => void
  onSnooze: (e: EmailListItem, until: string) => void
}

interface BlockProps extends Marks {
  title: string
  items: EmailListItem[]
  now: Date
  unread?: boolean
}

/** Phones: category by the sender, document as a paperclip, round buttons on the deadline's line. */
function Item({ e, now, unread, label, onMark, onSnooze }: { e: EmailListItem; now: Date; unread: boolean } & Marks) {
  const phone = useIsPhone()
  const dl = dueLabel(e.deadline, now)
  const sender = senderName(e.sender)
  return (
    <div className="rel-item">
      <EmailRow
        to={`/caixa/${encodeURIComponent(e.id)}`}
        from={phone && e.category ? `${sender}, ${e.category}` : sender}
        date={formatWhen(e.received_at, now)}
        subject={subjectOf(e)}
        snippet={e.snippet}
        unread={unread}
        clip={phone && e.has_document === true}
        meta={
          <>
            {e.category && !phone ? <Badge>{e.category}</Badge> : null}
            {dl ? (
              <Badge tone={dl.soon ? 'warning' : 'neutral'} icon="calendar">
                {dl.text}
              </Badge>
            ) : null}
            {e.has_document && !phone ? (
              <Badge tone="info" icon="filetext">
                Documento
              </Badge>
            ) : null}
          </>
        }
      />
      <div className="rel-item__actions">
        {phone ? (
          <button
            type="button"
            className="ia-btn ia-btn--primary ia-btn--sm ia-btn--icon"
            aria-label={label}
            title={label}
            onClick={() => onMark(e)}
          >
            <Icon name="check" />
          </button>
        ) : (
          <button type="button" className="ia-btn ia-btn--sm" onClick={() => onMark(e)}>
            <Icon name="check" />
            {label}
          </button>
        )}
        <SnoozeMenu deadline={e.deadline} onPick={(until) => onSnooze(e, until)} />
      </div>
    </div>
  )
}

function Items({ title, items, now, unread = false, ...marks }: BlockProps) {
  const paged = usePaged(items)
  return (
    <>
      {paged.slice.map((e) => (
        <Item key={e.id} e={e} now={now} unread={unread} {...marks} />
      ))}
      <Pagination page={paged.page} total={paged.total} onPage={paged.setPage} label={`Páginas de ${title}`} />
    </>
  )
}

/** One list of the board: the tab picked above it says which. */
export function Block(props: BlockProps) {
  return (
    <section className="ia-card rel-list" aria-label={props.title}>
      <Items {...props} />
    </section>
  )
}
