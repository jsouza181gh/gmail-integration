import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { listDocuments } from '../api/endpoints'
import { ApiError } from '../api/errors'
import type { DocumentOut } from '../api/schemas'
import { useDebounced } from '../lib/debounce'
import { downloadDocument } from '../lib/download'
import { dueLabel, formatDate, formatMoney } from '../lib/format'
import { useHotkey } from '../lib/hotkeys'
import { PAGE_SIZE, usePage } from '../lib/paging'
import { Badge } from '../ui/Badge'
import { Chip } from '../ui/Chip'
import { Empty } from '../ui/Empty'
import { Icon } from '../ui/Icon'
import { Page, PageHead } from '../ui/Page'
import { Pagination } from '../ui/Pagination'
import { useToast } from '../ui/Toast'

type ClassFilter = 'todos' | 'fiscal' | 'pessoal' | 'trabalho' | 'senha'

const CLASSES: Array<[ClassFilter, string]> = [
  ['todos', 'Todos'],
  ['fiscal', 'Fiscal'],
  ['pessoal', 'Pessoal'],
  ['trabalho', 'Trabalho'],
  ['senha', 'Com senha'],
]

const titleOf = (d: DocumentOut): string => d.title?.trim() || d.filename

export default function Documentos() {
  const toast = useToast()
  const searchRef = useRef<HTMLInputElement>(null)
  const [cls, setCls] = useState<ClassFilter>('todos')
  const [text, setText] = useState('')
  const [now] = useState(() => new Date())

  const q = useDebounced(text.trim(), 300)
  const [page, setPage] = usePage(`${cls}|${q}`)

  // Password-protected files couldn't be read (no title, value or due date), but
  // they are still in Gmail and download like any other.
  const locked = cls === 'senha'
  const done = useQuery({
    queryKey: ['documents', 'done', { cls, q, page }],
    queryFn: () =>
      listDocuments({
        ...(locked
          ? { status: 'skipped', skip_reason: 'encrypted' }
          : { class: cls === 'todos' ? undefined : cls }),
        q: q || undefined,
        offset: (page - 1) * PAGE_SIZE,
        limit: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
  })
  const doneCounts = useQuery({
    queryKey: ['documents', 'done', { cls: 'todos', q, page: 0 }],
    queryFn: () => listDocuments({ q: q || undefined, limit: 1 }),
    enabled: locked,
    placeholderData: keepPreviousData,
  })
  const encryptedQ = useQuery({
    queryKey: ['documents', 'encrypted', { q }],
    queryFn: () => listDocuments({ status: 'skipped', skip_reason: 'encrypted', q: q || undefined, limit: 1 }),
    placeholderData: keepPreviousData,
  })

  useHotkey('/', () => searchRef.current?.focus())

  const counts = (locked ? doneCounts.data : done.data)?.counts
  const encrypted = encryptedQ.data?.total ?? 0
  const count = (k: ClassFilter): number =>
    k === 'senha' ? encrypted : counts ? (k === 'todos' ? counts.all : counts[k]) : 0
  const visible = done.data?.items ?? []
  const nothingIndexed = done.isSuccess && !locked && counts?.all === 0 && encrypted === 0 && !q

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      toast.show('Linha digitável copiada')
    } catch {
      toast.show('Não foi possível copiar. Selecione e copie manualmente.')
    }
  }

  const download = async (d: DocumentOut) => {
    try {
      await downloadDocument(d.id)
    } catch (err) {
      toast.show(`Não foi possível baixar: ${err instanceof ApiError ? err.detail : 'erro inesperado'}`)
    }
  }

  return (
    <Page>
      <PageHead
        title="Documentos"
        subtitle="Anexos lidos pelo agente. O arquivo continua no Gmail e é baixado na hora."
        actions={
          <label className="ia-input" style={{ width: 300, maxWidth: '100%' }}>
            <Icon name="search" />
            <input
              ref={searchRef}
              type="search"
              aria-label="Buscar documentos"
              placeholder="Emissor, título, arquivo…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <span className="ia-kbd">/</span>
          </label>
        }
      />

      <div className="spread" style={{ flexWrap: 'wrap' }}>
        <div className="chips" role="group" aria-label="Classe">
          {CLASSES.filter(([id]) => id !== 'senha' || encrypted > 0 || locked).map(([id, label]) => (
            <Chip key={id} pressed={cls === id} onClick={() => setCls(id)}>
              {`${label} ${count(id)}`}
            </Chip>
          ))}
        </div>
        <span className="t-small ia-subtle">Mais recentes primeiro</span>
      </div>

      {done.isError ? <Empty text="Não foi possível carregar os documentos." /> : null}
      {nothingIndexed ? <Empty text="Nenhum documento indexado ainda." /> : null}
      {done.isSuccess && !nothingIndexed && visible.length === 0 ? (
        <Empty text="Nenhum documento com esse filtro." />
      ) : null}

      {visible.length > 0 ? (
        <section className="ia-card" style={{ padding: 0, overflow: 'hidden' }} aria-label="Lista de documentos">
          <div className="doc-row doc-head" aria-hidden="true">
            <span />
            <span>Documento</span>
            <span className="doc-col-issuer">Emissor</span>
            <span className="doc-col-amount" style={{ textAlign: 'right' }}>Valor</span>
            <span className="doc-col-due">Vencimento</span>
            <span />
          </div>
          <ul className="ia-list" style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid var(--line)' }}>
            {visible.map((d) => {
              const due = dueLabel(d.due_on, now)
              return (
                <li key={d.id} className="doc-row">
                  <span className="ia-ico-info doc-row__icon">
                    <Icon name={locked ? 'lock' : 'filetext'} />
                  </span>
                  <span className="doc-row__main">
                    <span className="row" style={{ minWidth: 0 }}>
                      <span className="h-heading doc-row__title">{titleOf(d)}</span>
                      {d.doc_type ? <Badge>{d.doc_type}</Badge> : null}
                    </span>
                    <span className="t-small ia-subtle">
                      Recebido em <span className="ia-num">{formatDate(d.email_received_at)}</span>
                    </span>
                    {locked ? (
                      <span className="t-small ia-muted">Protegido por senha: baixe e abra com a senha</span>
                    ) : (
                      <span className="t-small ia-muted doc-meta-sm">
                        {d.issuer ?? '—'} {formatMoney(d.amount_cents)}
                      </span>
                    )}
                  </span>
                  <span className="t-small ia-muted doc-col-issuer doc-row__ellipsis">{d.issuer ?? '—'}</span>
                  <span className="ia-num doc-col-amount" style={{ textAlign: 'right', fontSize: 14 }}>
                    {formatMoney(d.amount_cents)}
                  </span>
                  <span className="doc-col-due row" style={{ gap: 6 }}>
                    <span className="ia-num t-small">{formatDate(d.due_on)}</span>
                    {due?.soon ? (
                      <span className="ia-ico-warning" aria-label="vence em breve" role="img">
                        <Icon name="calendar" />
                      </span>
                    ) : null}
                  </span>
                  <span className="doc-row__actions">
                    {d.barcode ? (
                      <button type="button" className="ia-btn ia-btn--ghost ia-btn--sm doc-copy" onClick={() => void copy(d.barcode ?? '')}>
                        Copiar código
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="ia-btn ia-btn--accent ia-btn--sm ia-btn--icon"
                      aria-label={`Baixar ${titleOf(d)}`}
                      onClick={() => void download(d)}
                    >
                      <Icon name="download" />
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
      <Pagination page={page} total={done.data?.total ?? 0} onPage={setPage} label="Páginas de documentos" />
    </Page>
  )
}
