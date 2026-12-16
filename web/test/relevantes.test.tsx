import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http } from 'msw'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { action, backfillStatus, backfillStatusNulls, emailItem, emailItemNulls } from './fixtures'
import { server } from './server'
import { json, renderApp, signedIn, paged } from './render'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 19, 12, 0, 0))
})
afterEach(() => vi.useRealTimers())

const withDoc = { ...emailItem, id: 'a', subject: 'Conta da Light', deadline: '2026-11-21', has_document: true }
const withoutDoc = { ...emailItem, id: 'b', subject: 'Entrevista técnica', deadline: '2026-11-25', has_document: false, due_soon: false }
const pending = Array.from({ length: 12 }, (_, i) => ({ ...action, id: i + 1 }))

type Item = typeof emailItem

/** The server side of /api/emails/relevant: filter, then page; counts ignore the filter. */
function relevantPage(items: Item[], request: Request) {
  const f = new URL(request.url).searchParams.get('filter') ?? 'all'
  const list = items.filter((e) => f === 'all' || (f === 'deadline' ? e.deadline !== null : e.has_document === true))
  return { ...paged(list, request), all: items.length, due_soon: items.filter((e) => e.due_soon).length }
}

function load(items: unknown[], backfill: unknown = backfillStatus) {
  signedIn(pending)
  server.use(
    http.get('/api/emails/relevant', ({ request }) => json(relevantPage(items as Item[], request) as never)),
    http.get('/api/backfill', () => json(backfill as never)),
  )
}

test('renders_items_in_order_with_title_and_links', async () => {
  load([withDoc, withoutDoc, { ...withoutDoc, id: 'c' }, { ...withoutDoc, id: 'd' }])
  renderApp('/')
  expect(await screen.findByRole('heading', { name: /^4 coisas pedem atenção/ })).toBeInTheDocument()
  const rows = within(screen.getByRole('region', { name: 'E-mails relevantes' })).getAllByRole('link')
  expect(rows[0]).toHaveAttribute('href', '/caixa/a')
  expect(rows[0]).toHaveTextContent('Conta da Light')
  expect(rows[0]).toHaveTextContent('Vence em 2 dias')
  expect(rows[1]).toHaveTextContent('Vence 25/11')
  expect(await screen.findByText(/12 sugestões do agente esperando você/)).toBeInTheDocument()
})

test('document_filter_hides_others_and_empty_filter_has_message', async () => {
  load([withoutDoc, { ...withoutDoc, id: 'c' }])
  const user = userEvent.setup()
  renderApp('/')
  await screen.findByRole('heading', { name: /^2 coisas pedem atenção/ })
  await user.click(screen.getByRole('button', { name: 'Com documento' }))
  expect(screen.getByText('Nada aqui com esse filtro.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /^Todos/ }))
  expect(screen.queryByText('Nada aqui com esse filtro.')).not.toBeInTheDocument()
})

test('zero_relevant_shows_calm_empty_state', async () => {
  load([])
  renderApp('/')
  expect(await screen.findByRole('heading', { name: /^Nada pede atenção agora/ })).toBeInTheDocument()
  expect(screen.getByText(/Nenhum e-mail relevante/)).toBeInTheDocument()
})

test('null_fields_render_placeholders_without_crashing', async () => {
  load([emailItemNulls])
  renderApp('/')
  const row = (await screen.findAllByRole('link', { name: /sem assunto/ }))[0]!
  expect(row).toHaveTextContent('(sem assunto)')
  expect(row).toHaveTextContent('—')
  expect(document.body).not.toHaveTextContent('Invalid Date')
})

test('backfill_without_percent_has_no_nan', async () => {
  load([withDoc], backfillStatusNulls)
  renderApp('/')
  await screen.findByRole('heading', { name: /^1 coisa pede atenção/ })
  expect(await screen.findByText(/Histórico/)).toBeInTheDocument()
  expect(document.body).not.toHaveTextContent('NaN')
})

test('summary_failure_does_not_hide_the_list', async () => {
  signedIn([])
  server.use(
    http.get('/api/emails/relevant', ({ request }) => json(relevantPage([withDoc], request) as never)),
    http.get('/api/backfill', () => json({ detail: 'erro' }, 500)),
  )
  renderApp('/')
  expect(await screen.findByText('Conta da Light')).toBeInTheDocument()
})

test('pages_of_ten_from_the_server_and_filter_goes_back_to_page_one', async () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ ...withoutDoc, id: `r${i}`, subject: `Relevante ${i + 1}` }))
  const urls: URL[] = []
  signedIn(pending)
  server.use(
    http.get('/api/emails/relevant', ({ request }) => {
      urls.push(new URL(request.url))
      return json(relevantPage(many, request) as never)
    }),
    http.get('/api/backfill', () => json(backfillStatus as never)),
  )
  const user = userEvent.setup()
  renderApp('/')
  expect(await screen.findByRole('heading', { name: /^12 coisas pedem atenção/ })).toBeInTheDocument()
  const list = () => within(screen.getByRole('region', { name: 'E-mails relevantes' }))
  expect(list().getAllByRole('link')).toHaveLength(10)
  await user.click(screen.getByRole('button', { name: 'Página 2' }))
  expect(await screen.findByText('Relevante 12')).toBeInTheDocument()
  expect(urls.at(-1)?.searchParams.get('offset')).toBe('10')
  await user.click(screen.getByRole('button', { name: 'Com prazo' }))
  await waitFor(() => expect(urls.at(-1)?.searchParams.get('offset')).toBe('0'))
  expect(urls.at(-1)?.searchParams.get('filter')).toBe('deadline')
})

test('greeting_streams_from_the_server_with_the_logo', async () => {
  load([withDoc])
  const enc = new TextEncoder()
  const frames =
    'event: text\ndata: {"text":"Bom dia, João!"}\n\n' +
    'event: done\ndata: {"text":"Bom dia, João! 1 coisa pede atenção hoje."}\n\n'
  server.use(
    http.get(
      '/api/home/greeting',
      () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              c.enqueue(enc.encode(frames))
              c.close()
            },
          }),
          { headers: { 'Content-Type': 'text/event-stream' } },
        ),
    ),
  )
  renderApp('/')
  const head = await screen.findByRole('heading', { name: 'Bom dia, João! 1 coisa pede atenção hoje.' })
  await waitFor(() => expect(head).toHaveAttribute('aria-busy', 'false'))
  expect(within(head.closest('header') as HTMLElement).getByRole('img', { name: 'Crivo' })).toBeInTheDocument()
})
