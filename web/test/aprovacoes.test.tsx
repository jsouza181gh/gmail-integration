import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import type { Action } from '../src/api/schemas'
import { action, rule } from './fixtures'
import { server } from './server'
import { json, renderApp, signedIn } from './render'

vi.mock('../src/lib/deferred', async (orig) => ({
  ...(await orig<typeof import('../src/lib/deferred')>()),
  DECISION_DELAY_MS: 400,
}))

const a = (over: Partial<Action>): Action => ({ ...action, ...over })

const trash = [1, 2, 3].map((id) =>
  a({ id, rule_id: 5, kind: 'trash', subject: `Promoção ${id}`, sender: 'Loja <x@loja.com>' }),
)
const archive = [4, 5].map((id) =>
  a({ id, rule_id: null, kind: 'archive', subject: `Vaga ${id}`, sender: 'Catho <v@catho.com>' }),
)
const block = a({ id: 6, rule_id: null, kind: 'block_sender', subject: 'Prêmio!!!', sender: 'premios@exemplo.net' })
const all = [...trash, ...archive, block]

function load(pending: Action[] = all) {
  signedIn(pending)
  server.use(http.get('/api/agent/rules', () => json([rule])))
}

function captureDecisions(verb: 'approve' | 'reject', reply: (ids: number[]) => Response) {
  const sent: Array<{ ids: number[]; comment?: string }> = []
  server.use(
    http.post(`/api/actions/${verb}`, async ({ request }) => {
      const body = (await request.json()) as { ids: number[]; comment?: string }
      sent.push(body)
      return reply(body.ids)
    }),
  )
  return sent
}

const ok = (ids: number[]) => json({ decided: ids.length })

const bar = () => within(screen.getByRole('region', { name: 'Decisão em lote' }))

async function selectGroup(user: ReturnType<typeof userEvent.setup>, title: string) {
  const group = await screen.findByRole('region', { name: title })
  await user.click(within(group).getAllByRole('checkbox')[0]!)
}

test('groups_by_action_then_sender_then_rule', async () => {
  load()
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  expect(await screen.findByRole('region', { name: 'Lixeira' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Por ação' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('region', { name: 'Arquivar' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Bloquear' })).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Lixeira' })).getByText('3')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Por remetente' }))
  expect(await screen.findByRole('region', { name: 'Loja' })).toHaveTextContent('Lixeira 3')
  expect(screen.getByRole('region', { name: 'Catho' })).toHaveTextContent('Arquivar 2')

  await user.click(screen.getByRole('button', { name: 'Por regra' }))
  expect(await screen.findByRole('region', { name: 'lojas → lixeira' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Sem regra' })).toHaveTextContent('Arquivar 2')
})

test('sender_with_mixed_actions_shows_a_badge_for_each', async () => {
  const from = { rule_id: null, sender: 'Loja <x@loja.com>' }
  load([a({ id: 1, kind: 'trash', ...from }), a({ id: 2, kind: 'trash', ...from }), a({ id: 3, kind: 'star', ...from })])
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  await user.click(await screen.findByRole('button', { name: 'Por remetente' }))
  const group = await screen.findByRole('region', { name: 'Loja' })
  expect(within(group).getByText('Lixeira 2')).toBeInTheDocument()
  expect(within(group).getByText('Estrela 1')).toBeInTheDocument()
  expect(within(group).getByText(/^Estrela, /)).toBeInTheDocument()
})

test('by_rule_is_offered_only_when_a_rule_made_a_suggestion', async () => {
  load([...archive, block])
  renderApp('/aprovacoes')
  await screen.findByRole('region', { name: 'Arquivar' })
  expect(screen.queryByRole('button', { name: 'Por regra' })).not.toBeInTheDocument()
})

test('approve_group_sends_ids_and_omits_empty_comment_after_the_undo_window', async () => {
  load()
  const sent = captureDecisions('approve', ok)
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  await selectGroup(user, 'Lixeira')
  expect(screen.getByText('3 selecionadas')).toBeInTheDocument()
  await user.click(bar().getByRole('button', { name: 'Aprovar' }))
  expect(sent).toEqual([])
  await waitFor(() => expect(sent).toEqual([{ ids: [1, 2, 3] }]))
})

test('comment_is_sent_with_the_decision', async () => {
  load()
  const sent = captureDecisions('reject', ok)
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  await selectGroup(user, 'Arquivar')
  await user.type(screen.getByLabelText('Comentário'), 'nunca arquivar vagas de backend')
  await user.click(bar().getByRole('button', { name: 'Recusar' }))
  await waitFor(() => expect(sent).toEqual([{ ids: [4, 5], comment: 'nunca arquivar vagas de backend' }]))
})

test('comment_input_is_limited_to_500_characters', async () => {
  load()
  renderApp('/aprovacoes')
  expect(await screen.findByLabelText('Comentário')).toHaveAttribute('maxlength', '500')
})

test('undo_before_the_window_ends_sends_nothing', async () => {
  load()
  const sent = captureDecisions('approve', ok)
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  await selectGroup(user, 'Lixeira')
  await user.click(bar().getByRole('button', { name: 'Aprovar' }))
  await user.click(await screen.findByRole('button', { name: /Desfazer/ }))
  await new Promise((r) => setTimeout(r, 700))
  expect(sent).toEqual([])
  expect(screen.getByText('3 selecionadas')).toBeInTheDocument()
})

test('leaving_the_page_sends_the_pending_decision_at_once', async () => {
  load()
  const sent = captureDecisions('approve', ok)
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  await selectGroup(user, 'Lixeira')
  await user.click(bar().getByRole('button', { name: 'Aprovar' }))
  await user.click(within(screen.getAllByRole('navigation', { name: 'Principal' })[0]!).getByRole('link', { name: /Chat/ }))
  await waitFor(() => expect(sent).toEqual([{ ids: [1, 2, 3] }]), { timeout: 250 })
})

test('fewer_decided_than_sent_reports_the_real_number_and_reloads', async () => {
  load()
  let lists = 0
  signedIn(all)
  server.use(
    http.get('/api/actions', () => {
      lists += 1
      return json(all)
    }),
    http.get('/api/agent/rules', () => json([rule])),
  )
  captureDecisions('approve', () => json({ decided: 2 }))
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  await selectGroup(user, 'Lixeira')
  await user.click(bar().getByRole('button', { name: 'Aprovar' }))
  expect(
    await screen.findByText('2 de 3 sugestões aprovadas. As outras já tinham sido decididas.', {}, { timeout: 2000 }),
  ).toBeInTheDocument()
  expect(lists).toBeGreaterThanOrEqual(2)
  expect(screen.getByText('0 selecionadas')).toBeInTheDocument()
})

test('rate_limit_and_csrf_errors_show_messages_and_keep_the_selection', async () => {
  load()
  let n = 0
  captureDecisions('approve', () => (++n === 1 ? json({ detail: 'muitas requisições' }, 429) : json({ detail: 'requisição recusada' }, 403)))
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  await selectGroup(user, 'Lixeira')
  await user.click(bar().getByRole('button', { name: 'Aprovar' }))
  expect(await screen.findByText('Muitas requisições, tente de novo em instantes', {}, { timeout: 2000 })).toBeInTheDocument()
  expect(screen.getByText('3 selecionadas')).toBeInTheDocument()

  await user.click(bar().getByRole('button', { name: 'Aprovar' }))
  expect(await screen.findByText('Requisição recusada. Recarregue a página.', {}, { timeout: 2000 })).toBeInTheDocument()
  expect(screen.getByText('3 selecionadas')).toBeInTheDocument()
})

test('empty_queue_has_message_and_link_to_the_mailbox', async () => {
  load([])
  renderApp('/aprovacoes')
  expect(await screen.findByText('Tudo decidido por aqui.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Ir para a Caixa' })).toHaveAttribute('href', '/caixa')
})

test('approve_is_disabled_until_something_is_selected', async () => {
  load()
  renderApp('/aprovacoes')
  expect(await within(await screen.findByRole('region', { name: 'Decisão em lote' })).findByRole('button', { name: 'Aprovar' })).toBeDisabled()
})

test('group_with_important_attachment_shows_a_warning', async () => {
  load([a({ id: 1, rule_id: 5, kind: 'trash', has_important_attachment: true }), a({ id: 2, rule_id: 5, kind: 'trash' })])
  renderApp('/aprovacoes')
  expect(
    await screen.findByText('1 destes e-mails tem um documento importante indexado. Confira antes de aprovar.'),
  ).toBeInTheDocument()
})

test('big_group_pages_its_items_but_approve_covers_the_whole_group', async () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    a({ id: 100 + i, rule_id: 5, kind: 'trash', subject: `Oferta ${i + 1}`, sender: 'Loja <x@loja.com>' }),
  )
  load(many)
  const sent = captureDecisions('approve', ok)
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  const group = await screen.findByRole('region', { name: 'Lixeira' })
  expect(within(group).getByText('Oferta 10')).toBeInTheDocument()
  expect(within(group).queryByText('Oferta 11')).not.toBeInTheDocument()
  expect(within(group).getByRole('button', { name: 'Página 1' })).toHaveAttribute('aria-current', 'page')
  await user.click(within(group).getByRole('button', { name: 'Página 2' }))
  expect(within(group).getByText('Oferta 12')).toBeInTheDocument()
  expect(within(group).queryByText('Oferta 1')).not.toBeInTheDocument()
  await user.click(within(group).getByRole('button', { name: 'Aprovar' }))
  await waitFor(() => expect(sent).toHaveLength(1), { timeout: 3000 })
  expect(sent[0]?.ids).toHaveLength(12)
})

const onPhone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width: 639px'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))

afterEach(() => vi.unstubAllGlobals())

test('phone_by_sender_has_no_counts_and_shows_the_action_icon_instead_of_the_chat_link', async () => {
  onPhone()
  load([...archive, a({ id: 7, rule_id: null, kind: 'block_sender', subject: 'Vaga 7', sender: 'Catho <v@catho.com>' })])
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  await user.click(await screen.findByRole('button', { name: 'Por remetente' }))
  const group = await screen.findByRole('region', { name: 'Catho' })
  expect(within(group).queryByText(/Arquivar 2|Bloquear 1|^3$/)).not.toBeInTheDocument()
  expect(within(group).getAllByRole('img', { name: 'Arquivar' })).toHaveLength(2)
  expect(within(group).getAllByRole('img', { name: 'Bloquear' })).toHaveLength(1)
  expect(within(group).queryByRole('link', { name: /Discutir no chat/ })).not.toBeInTheDocument()
})

test('phone_round_buttons_decide_the_whole_group', async () => {
  onPhone()
  load()
  const approved = captureDecisions('approve', ok)
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  const group = await screen.findByRole('region', { name: 'Lixeira' })
  expect(within(group).getByText('3')).toBeInTheDocument()
  expect(within(group).getByRole('button', { name: 'Recusar 3' })).toBeEnabled()
  await user.click(within(group).getByRole('button', { name: 'Aprovar 3' }))
  await waitFor(() => expect(approved).toEqual([{ ids: [1, 2, 3] }]), { timeout: 2000 })
})

test('y_still_approves_the_selection_without_key_hints_on_the_buttons', async () => {
  load()
  const approved = captureDecisions('approve', ok)
  const user = userEvent.setup()
  renderApp('/aprovacoes')
  await selectGroup(user, 'Lixeira')
  expect(bar().queryByText('Y')).not.toBeInTheDocument()
  expect(bar().queryByText('N')).not.toBeInTheDocument()
  await user.keyboard('y')
  await waitFor(() => expect(approved).toEqual([{ ids: [1, 2, 3] }]), { timeout: 2000 })
})
