import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http } from 'msw'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { action, backfillStatus, backfillStatusNulls, board, emailItem, emailItemNulls } from './fixtures'
import { server } from './server'
import { json, noContent, renderApp, signedIn } from './render'

vi.mock('../src/lib/deferred', async (orig) => ({
  ...(await orig<typeof import('../src/lib/deferred')>()),
  DECISION_DELAY_MS: 1000,
}))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 19, 12, 0, 0)) // a Thursday
})
afterEach(() => vi.useRealTimers())

const light = { ...emailItem, id: 'a', subject: 'Conta da Light', deadline: '2026-11-21', has_document: true }
const school = { ...emailItem, id: 'b', subject: 'Rematrícula', deadline: '2026-11-19', has_document: false }
const invite = { ...emailItem, id: 'c', subject: 'Convite para palestra', deadline: null, has_document: false }
const tax = { ...emailItem, id: 'd', subject: 'IPTU 2027', deadline: '2026-12-12' }
const course = { ...emailItem, id: 'e', subject: 'Curso', deadline: '2026-12-20' }
const pending = Array.from({ length: 12 }, (_, i) => ({ ...action, id: i + 1 }))

/** The server side: what was marked leaves the board, as in src/api/relevant.py. */
function load(blocks: Parameters<typeof board>[0], opts: { backfill?: unknown; fail?: boolean } = {}) {
  signedIn(pending)
  const posts: { path: string; body: unknown }[] = []
  const gone = new Set<string>()
  const mark = async ({ request, params }: { request: Request; params: Record<string, unknown> }) => {
    const text = await request.text()
    posts.push({ path: new URL(request.url).pathname, body: text ? JSON.parse(text) : null })
    if (opts.fail) return json({ detail: 'erro' }, 500)
    gone.add(String(params.id))
    return noContent()
  }
  server.use(
    http.get('/api/emails/relevant', () => json(board(blocks, gone) as never)),
    http.get('/api/backfill', () => json((opts.backfill ?? backfillStatus) as never)),
    http.post('/api/emails/:id/done', mark as never),
    http.post('/api/emails/:id/seen', mark as never),
    http.post('/api/emails/:id/snooze', mark as never),
  )
  return posts
}

const block = (name: string) => within(screen.getByRole('region', { name }))
const settle = (ms: number) => new Promise((r) => setTimeout(r, ms))

const tab = (name: RegExp) => screen.getByRole('button', { name })

test('tabs_open_on_deadlines_and_empty_ones_disappear', async () => {
  load({ deadlines: [school, light], later: [tax] })
  renderApp('/')
  await screen.findByRole('region', { name: 'Prazos' })
  const rows = block('Prazos').getAllByRole('link')
  expect(rows[0]).toHaveAttribute('href', '/caixa/b')
  expect(rows[0]).toHaveTextContent('Vence hoje')
  expect(rows[1]).toHaveTextContent('Vence em 2 dias')
  expect(tab(/^Prazos 2$/)).toHaveAttribute('aria-pressed', 'true')
  expect(tab(/^Mais para frente 1$/)).toHaveAttribute('aria-pressed', 'false')
  expect(screen.queryByRole('button', { name: /^Não vistos/ })).not.toBeInTheDocument()
  expect(await screen.findByText(/sugestões/)).toHaveTextContent('12 sugestões para aprovar')
})

test('a_tab_shows_only_its_own_list', async () => {
  load({ deadlines: [school], unseen: [invite], later: [tax, course] })
  const user = userEvent.setup()
  renderApp('/')
  await screen.findByText('Rematrícula')
  expect(screen.queryByText('IPTU 2027')).not.toBeInTheDocument()
  await user.click(tab(/^Mais para frente 2$/))
  expect(block('Mais para frente').getAllByRole('link')).toHaveLength(2)
  expect(block('Mais para frente').getAllByRole('button', { name: 'Feito' })).toHaveLength(2)
  expect(screen.queryByText('Rematrícula')).not.toBeInTheDocument()
  await user.click(tab(/^Não vistos 1$/))
  expect(block('Não vistos').getByRole('button', { name: 'Já vi' })).toBeInTheDocument()
})

test('emptying_a_tab_moves_on_and_undo_comes_back_to_it', async () => {
  load({ deadlines: [school], unseen: [invite] })
  const user = userEvent.setup()
  renderApp('/')
  await user.click(await screen.findByRole('button', { name: /^Não vistos 1$/ }))
  await user.click(screen.getByRole('button', { name: 'Já vi' }))
  expect(screen.getByRole('region', { name: 'Prazos' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Desfazer/ }))
  expect(block('Não vistos').getByText('Convite para palestra')).toBeInTheDocument()
})

test('done_hides_the_item_at_once_and_saves_later', async () => {
  const posts = load({ deadlines: [school, light] })
  const user = userEvent.setup()
  renderApp('/')
  await screen.findByText('Rematrícula')
  await user.click(block('Prazos').getAllByRole('button', { name: 'Feito' })[0]!)
  expect(screen.queryByText('Rematrícula')).not.toBeInTheDocument()
  expect(screen.getByText('Marcado como feito')).toBeInTheDocument()
  expect(posts).toEqual([])
  await waitFor(() => expect(posts).toEqual([{ path: '/api/emails/b/done', body: null }]))
})

test('undo_brings_the_item_back_and_saves_nothing', async () => {
  const posts = load({ unseen: [invite] })
  const user = userEvent.setup()
  renderApp('/')
  await user.click(await screen.findByRole('button', { name: 'Já vi' }))
  expect(screen.queryByText('Convite para palestra')).not.toBeInTheDocument()
  expect(screen.getByText('Marcado como visto')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Desfazer/ }))
  expect(screen.getByText('Convite para palestra')).toBeInTheDocument()
  await settle(1200)
  expect(posts).toEqual([])
})

test('undo_still_works_after_leaving_the_screen', async () => {
  const posts = load({ deadlines: [school, light] })
  const user = userEvent.setup()
  renderApp('/')
  await screen.findByText('Rematrícula')
  await user.click(screen.getAllByRole('button', { name: 'Feito' })[0]!)
  await user.click(screen.getAllByRole('link', { name: /Conta/ }).find((a) => a.getAttribute('href') === '/conta')!)
  await user.click(screen.getByRole('button', { name: /Desfazer/ }))
  await settle(1200)
  expect(posts).toEqual([])
  await user.click(screen.getAllByRole('link', { name: /Relevantes/ })[0]!)
  expect(await screen.findByText('Rematrícula')).toBeInTheDocument()
})

test('a_mark_is_saved_after_leaving_and_stays_hidden_on_return', async () => {
  const posts = load({ deadlines: [school, light] })
  const user = userEvent.setup()
  renderApp('/')
  await screen.findByText('Rematrícula')
  await user.click(screen.getAllByRole('button', { name: 'Feito' })[0]!)
  await user.click(screen.getAllByRole('link', { name: /Conta/ }).find((a) => a.getAttribute('href') === '/conta')!)
  await user.click(screen.getAllByRole('link', { name: /Relevantes/ })[0]!)
  expect(await screen.findByText('Conta da Light')).toBeInTheDocument()
  expect(screen.queryByText('Rematrícula')).not.toBeInTheDocument()
  await waitFor(() => expect(posts).toEqual([{ path: '/api/emails/b/done', body: null }]))
  await settle(50)
  expect(screen.queryByText('Rematrícula')).not.toBeInTheDocument()
})

test('two_done_in_a_row_stay_hidden_after_refetch', async () => {
  const posts = load({ deadlines: [school, light], unseen: [invite] })
  const user = userEvent.setup()
  renderApp('/')
  await screen.findByText('Rematrícula')
  await user.click(screen.getAllByRole('button', { name: 'Feito' })[0]!)
  await user.click(screen.getAllByRole('button', { name: 'Feito' })[0]!)
  // the first was sent at once and the list refetched while the second still waits
  await waitFor(() => expect(posts.map((p) => p.path)).toEqual(['/api/emails/b/done']))
  expect(screen.queryByText('Conta da Light')).not.toBeInTheDocument()
  await waitFor(() => expect(posts).toHaveLength(2))
  await settle(50)
  expect(screen.queryByText('Conta da Light')).not.toBeInTheDocument()
  expect(screen.queryByText('Rematrícula')).not.toBeInTheDocument()
  expect(screen.getByText('Convite para palestra')).toBeInTheDocument()
})

test('failed_done_returns_the_item_with_a_message', async () => {
  load({ deadlines: [school] }, { fail: true })
  const user = userEvent.setup()
  renderApp('/')
  await user.click(await screen.findByRole('button', { name: 'Feito' }))
  expect(await screen.findByText('Não foi possível salvar. Tente de novo.')).toBeInTheDocument()
  expect(screen.getByText('Rematrícula')).toBeInTheDocument()
})

test('failed_done_returns_the_item_even_when_the_list_cannot_reload', async () => {
  load({ deadlines: [school] }, { fail: true })
  const user = userEvent.setup()
  renderApp('/')
  await user.click(await screen.findByRole('button', { name: 'Feito' }))
  server.use(http.get('/api/emails/relevant', () => json({ detail: 'erro' }, 500)))
  expect(await screen.findByText('Não foi possível salvar. Tente de novo.')).toBeInTheDocument()
  await settle(100)
  expect(screen.getByText('Rematrícula')).toBeInTheDocument()
})

test('snooze_menu_picks_a_day', async () => {
  const posts = load({ deadlines: [light] })
  const user = userEvent.setup()
  renderApp('/')
  await user.click(await screen.findByRole('button', { name: 'Lembrar depois' }))
  const menu = screen.getByRole('menu', { name: 'Lembrar depois' })
  expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual([
    'Amanhã de manhã', 'Segunda-feira', 'Escolher data',
  ])
  await user.click(within(menu).getByRole('menuitem', { name: 'Segunda-feira' }))
  expect(screen.queryByText('Conta da Light')).not.toBeInTheDocument()
  expect(screen.getByText('Volta em 23/11')).toBeInTheDocument()
  await waitFor(() => expect(posts).toEqual([{ path: '/api/emails/a/snooze', body: { until: '2026-11-23' } }]))
})

test('snooze_menu_takes_any_date_ahead', async () => {
  const posts = load({ unseen: [invite] })
  const user = userEvent.setup()
  renderApp('/')
  await user.click(await screen.findByRole('button', { name: 'Lembrar depois' }))
  await user.click(screen.getByRole('menuitem', { name: 'Escolher data' }))
  const input = screen.getByLabelText('Escolher data')
  expect(input).toHaveAttribute('min', '2026-11-20')
  await user.type(input, '2026-12-01')
  await user.click(screen.getByRole('button', { name: 'Lembrar' }))
  await waitFor(() => expect(posts).toEqual([{ path: '/api/emails/c/snooze', body: { until: '2026-12-01' } }]))
})

test('snooze_menu_works_with_the_keyboard', async () => {
  load({ unseen: [invite] })
  const user = userEvent.setup()
  renderApp('/')
  const button = await screen.findByRole('button', { name: 'Lembrar depois' })
  await user.click(button)
  expect(screen.getByRole('menuitem', { name: 'Amanhã de manhã' })).toHaveFocus()
  await user.keyboard('{ArrowDown}')
  expect(screen.getByRole('menuitem', { name: 'Segunda-feira' })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  expect(button).toHaveFocus()
})

const onPhone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width: 639px'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
afterEach(() => vi.unstubAllGlobals())

test('phone_card_has_round_buttons_and_a_clip_by_the_subject', async () => {
  onPhone()
  const posts = load({ deadlines: [{ ...light, category: 'Finanças' }, school] })
  const user = userEvent.setup()
  renderApp('/')
  await screen.findByText('Conta da Light')
  const [first, second] = block('Prazos').getAllByRole('link')
  expect(first).toHaveTextContent(/, Finanças/)
  expect(first).not.toHaveTextContent('Documento')
  expect(document.querySelector('.rel-item .ia-badge')).toHaveTextContent('Vence em 2 dias')
  const clip = within(first!).getByRole('img', { name: 'Tem documento' })
  expect(clip.closest('.ia-row__subject')).toHaveTextContent('Conta da Light')
  expect(within(second!).queryByRole('img', { name: 'Tem documento' })).not.toBeInTheDocument()
  const actions = document.querySelector<HTMLElement>('.rel-item__actions')!
  const names = within(actions).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
  expect(names).toEqual(['Feito', 'Lembrar depois'])
  expect(actions).toHaveTextContent('')
  await user.click(within(actions).getByRole('button', { name: 'Feito' }))
  await waitFor(() => expect(posts).toEqual([{ path: '/api/emails/a/done', body: null }]))
})

test('desktop_card_keeps_the_text_button_and_the_document_badge', async () => {
  load({ deadlines: [light] })
  renderApp('/')
  const row = await screen.findByRole('link', { name: /Conta da Light/ })
  expect(row).toHaveTextContent('Documento')
  expect(within(row).queryByRole('img', { name: 'Tem documento' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Feito' })).toHaveTextContent('Feito')
})

test('block_with_more_than_ten_items_paginates', async () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ ...invite, id: `r${i}`, subject: `Relevante ${i + 1}` }))
  load({ unseen: many })
  const user = userEvent.setup()
  renderApp('/')
  await screen.findByText('Relevante 1')
  expect(block('Não vistos').getAllByRole('link')).toHaveLength(10)
  await user.click(screen.getByRole('button', { name: 'Página 2' }))
  expect(screen.getByText('Relevante 12')).toBeInTheDocument()
})

test('all_empty_shows_nothing_pending', async () => {
  load({})
  renderApp('/')
  expect(await screen.findByText('Nada pede sua atenção agora.')).toBeInTheDocument()
})

test('null_fields_render_placeholders_without_crashing', async () => {
  load({ unseen: [emailItemNulls], later: [{ ...emailItemNulls, id: 'z', deadline: '2026-12-12' }] })
  renderApp('/')
  const row = await screen.findByRole('link', { name: /sem assunto/ })
  expect(row).toHaveTextContent('—')
  expect(document.body).not.toHaveTextContent('Invalid Date')
})

test('backfill_without_percent_has_no_nan', async () => {
  load({ deadlines: [light] }, { backfill: backfillStatusNulls })
  renderApp('/')
  expect(await screen.findByText(/Histórico/)).toBeInTheDocument()
  expect(document.body).not.toHaveTextContent('NaN')
})

test('summary_failure_does_not_hide_the_list', async () => {
  load({ deadlines: [light] })
  server.use(http.get('/api/backfill', () => json({ detail: 'erro' }, 500)))
  renderApp('/')
  expect(await screen.findByText('Conta da Light')).toBeInTheDocument()
})

const ANSWER = 'Comece pela rematrícula da Escola Viva, que fecha hoje.'

/** /me with a name (or none) and the greeting answer, held until `release()`. */
function greetWith(answer: { text: string; name: string | null } | null, displayName: string | null = 'João') {
  load({ deadlines: [school] })
  let release = () => {}
  const held = new Promise<void>((r) => { release = r })
  server.use(
    http.get('/api/auth/me', () => json({ username: 'joao', role: 'admin', display_name: displayName })),
    http.get('/api/home/greeting', async () => {
      await held
      return answer ? json(answer) : json({ detail: 'erro' }, 500)
    }),
  )
  return () => release()
}
const typed = () => document.querySelector('.greet__typed')?.textContent ?? ''

test('headline_shows_before_the_model_answers', async () => {
  const release = greetWith({ text: ANSWER, name: 'João' })
  renderApp('/')
  expect(await screen.findByRole('heading', { level: 1, name: 'Boa tarde, João!' })).toBeInTheDocument()
  await settle(50)
  expect(document.querySelector('.typing')).toBeNull()
  expect(typed()).toBe('')
  release()
})

test('answer_is_typed_then_the_caret_goes_away', async () => {
  const release = greetWith({ text: ANSWER, name: 'João' })
  renderApp('/')
  await screen.findByRole('heading', { level: 1 })
  release()
  await waitFor(() => expect(document.querySelector('.typing')).not.toBeNull())
  expect(typed().length).toBeLessThan(ANSWER.length)
  await waitFor(() => expect(typed()).toBe(ANSWER))
  expect(document.querySelector('.typing')).toBeNull()
  // read out once and whole, not letter by letter
  expect(document.querySelector('.greet [aria-live="polite"]')).toHaveTextContent(ANSWER)
  expect(document.querySelector('.greet__line')).toHaveAttribute('aria-hidden', 'true')
})

test('the_answer_is_typed_even_with_reduced_motion', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  try {
    greetWith({ text: ANSWER, name: 'João' })()
    renderApp('/')
    await waitFor(() => expect(typed()).not.toBe(''))
    expect(typed().length).toBeLessThan(ANSWER.length)
    expect(document.querySelector('.typing')).not.toBeNull()
    await waitFor(() => expect(typed()).toBe(ANSWER), { timeout: 4000 })
    expect(document.querySelector('.typing')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})

test('greeting_error_keeps_only_the_headline', async () => {
  greetWith(null)()
  renderApp('/')
  expect(await screen.findByRole('heading', { level: 1, name: 'Boa tarde, João!' })).toBeInTheDocument()
  await settle(100)
  expect(typed()).toBe('')
  expect(screen.getByText('Rematrícula')).toBeInTheDocument()
})

test('name_from_the_answer_fills_a_missing_one', async () => {
  const release = greetWith({ text: '', name: 'Ana' }, null)
  renderApp('/')
  expect(await screen.findByRole('heading', { level: 1, name: 'Boa tarde!' })).toBeInTheDocument()
  release()
  expect(await screen.findByRole('heading', { level: 1, name: 'Boa tarde, Ana!' })).toBeInTheDocument()
})

test('phone_bar_leads_to_the_inbox_search', async () => {
  greetWith(null)()
  renderApp('/')
  expect(await screen.findByRole('link', { name: 'Buscar na caixa' })).toHaveAttribute('href', '/caixa?buscar=1')
  // the whole bar opens the search, not only the magnifier
  expect(document.querySelector('.greet__bar')?.closest('a')).toBe(screen.getByRole('link', { name: 'Buscar na caixa' }))
})
