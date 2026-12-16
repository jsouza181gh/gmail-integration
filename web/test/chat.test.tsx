import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { ChatMessage, Turn } from '../src/api/schemas'
import { modelFull, modelShort } from '../src/pages/Chat/ModelPicker'
import { actionsCard, card, conversation, message, ruleCard, sendCard, turn } from './chatFixtures'
import { rule } from './fixtures'
import { json, renderApp, signedIn } from './render'
import { server } from './server'

beforeEach(() => {
  document.cookie = 'csrf=sess; path=/'
  try {
    localStorage.clear()
  } catch {
    // storage may be unavailable
  }
})
afterEach(() => {
  document.cookie = 'csrf=; max-age=0; path=/'
})

function sse(turns: Turn[]): Response {
  const enc = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const t of turns) c.enqueue(enc.encode(`event: turn\ndata: ${JSON.stringify(t)}\n\n`))
      c.close()
    },
  })
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
}

function chatWith(messages: ChatMessage[]) {
  signedIn()
  server.use(
    http.get('/api/chat/conversations', () => json([conversation])),
    http.get('/api/chat/conversations/1/messages', () => json(messages)),
    http.get('/api/chat/models', () => json({ models: MODELS })),
  )
}

const MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']

test('sends_text_and_renders_streamed_progress_then_answer', async () => {
  chatWith([])
  let sent: unknown
  server.use(
    http.post('/api/chat/conversations/1/messages', async ({ request }) => {
      sent = await request.json()
      return json(turn({ status: 'queued' }, { text: 'quais boletos tenho?' }))
    }),
    http.get('/api/chat/messages/2/stream', () =>
      sse([
        turn({ status: 'running', progress: 'buscando nos e-mails…' }, { text: 'quais boletos tenho?' }),
        turn({ status: 'done', text: 'Achei **2 boletos**.' }, { text: 'quais boletos tenho?' }),
      ]),
    ),
  )
  const user = userEvent.setup()
  renderApp('/chat')
  const box = await screen.findByLabelText('Mensagem')
  await user.type(box, 'quais boletos tenho?{Enter}')
  await waitFor(() => expect(sent).toEqual({ text: 'quais boletos tenho?' }))
  expect(await screen.findByText('2 boletos')).toBeInTheDocument()
  expect(screen.getByText('quais boletos tenho?')).toBeInTheDocument()
})

test('rule_card_confirm_with_existing_suggestions', async () => {
  let body: unknown
  const confirmed = { ...ruleCard, status: 'confirmed' as const, apply_existing: true }
  const card = () => (body === undefined ? ruleCard : confirmed)
  signedIn()
  server.use(
    http.get('/api/chat/conversations', () => json([conversation])),
    http.get('/api/chat/conversations/1/messages', () =>
      json([message({}), message({ id: 2, role: 'assistant', text: 'Entendi assim — confere?', cards: [card()] })]),
    ),
    http.post('/api/chat/cards/11/confirm', async ({ request }) => {
      body = await request.json()
      return json({ ...ruleCard, status: 'confirmed', apply_existing: true })
    }),
  )
  const user = userEvent.setup()
  renderApp('/chat')
  expect(await screen.findByText('lojavertice.com.br')).toBeInTheDocument()
  expect(screen.getByText(/quando tiver documento/)).toBeInTheDocument()
  await user.click(screen.getByLabelText('Gerar sugestões para eles também'))
  await user.click(screen.getByRole('button', { name: 'Confirmar' }))
  await waitFor(() => expect(body).toEqual({ apply_existing: true }))
  expect(await screen.findByText('Confirmada')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
})

test('actions_card_reject_all_posts_verdict', async () => {
  chatWith([message({}), message({ id: 2, role: 'assistant', text: 'Preparei.', cards: [actionsCard] })])
  let body: unknown
  server.use(
    http.post('/api/chat/cards/15/confirm', async ({ request }) => {
      body = await request.json()
      return json({ ...actionsCard, status: 'confirmed' })
    }),
  )
  const user = userEvent.setup()
  renderApp('/chat')
  await user.click(await screen.findByRole('button', { name: 'Recusar' }))
  await waitFor(() => expect(body).toEqual({ verdict: 'reject' }))
})

test('refused_batch_says_recusada_not_confirmada', async () => {
  const done = { ...actionsCard, status: 'confirmed' as const }
  chatWith([message({}), message({ id: 2, role: 'assistant', text: 'Preparei.', cards: [done] })])
  renderApp('/chat')
  expect(await screen.findByText('Recusada')).toBeInTheDocument()
  expect(screen.queryByText('Confirmada')).toBeNull()
})

test('failed_turn_retries_and_streams_new_answer', async () => {
  chatWith([message({}), message({ id: 2, role: 'assistant', status: 'failed', error: 'O Gemini está sobrecarregado agora.' })])
  server.use(
    http.post('/api/chat/messages/2/retry', () => json(turn({ id: 3, status: 'queued' }))),
    http.get('/api/chat/messages/3/stream', () => sse([turn({ id: 3, status: 'done', text: 'Agora foi.' })])),
  )
  const user = userEvent.setup()
  renderApp('/chat')
  expect(await screen.findByText('O Gemini está sobrecarregado agora.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
  expect(await screen.findByText('Agora foi.')).toBeInTheDocument()
})

test('draft_param_fills_composer', async () => {
  chatWith([])
  renderApp('/chat?draft=Sobre%20a%20sugest%C3%A3o%20%237')
  const box = await screen.findByLabelText('Mensagem')
  await waitFor(() => expect(box).toHaveValue('Sobre a sugestão #7'))
})

test('resumes_a_running_turn_after_mount', async () => {
  chatWith([message({}), message({ id: 2, role: 'assistant', status: 'running', progress: 'pensando…' })])
  server.use(http.get('/api/chat/messages/2/stream', () => sse([turn({ status: 'done', text: 'Pronto, retomei.' })])))
  renderApp('/chat')
  expect(await screen.findByText('Pronto, retomei.')).toBeInTheDocument()
})

test('regras_shows_unless_document', async () => {
  signedIn()
  server.use(
    http.get('/api/agent/rules', () => json([{ ...rule, unless_document: true }])),
    http.get('/api/categories', () => HttpResponse.json({ set_id: 1, version: 1, categories: [], flags: [] })),
    http.get('/api/agent/audit', () => json({ items: [], total: 0 })),
  )
  renderApp('/agente?aba=regras')
  expect(await screen.findByText(/exceto com documento/)).toBeInTheDocument()
})

test('confirm_refetches_and_renders_event_note_and_continuation', async () => {
  let fetched = 0
  const before = [message({}), message({ id: 2, role: 'assistant', text: 'Entendi assim — confere?', cards: [ruleCard] })]
  const after = [
    ...before.slice(0, 1),
    message({ id: 2, role: 'assistant', text: 'Entendi assim — confere?', cards: [{ ...ruleCard, status: 'confirmed' }] }),
    message({ id: 3, role: 'user', input: 'event', text: "[evento] O usuário confirmou o cartão #11: regra 'lixo' criada (#3)." }),
    message({ id: 4, role: 'assistant', status: 'queued', text: '' }),
  ]
  signedIn()
  server.use(
    http.get('/api/chat/conversations', () => json([conversation])),
    http.get('/api/chat/conversations/1/messages', () => json(fetched++ === 0 ? before : after)),
    http.post('/api/chat/cards/11/confirm', () => json({ ...ruleCard, status: 'confirmed' })),
    http.get('/api/chat/messages/4/stream', () =>
      sse([turn({ id: 4, status: 'done', text: 'Regra criada; agora apago os 5.' }, { id: 3, input: 'event', text: "[evento] O usuário confirmou o cartão #11: regra 'lixo' criada (#3)." })]),
    ),
  )
  const user = userEvent.setup()
  renderApp('/chat')
  await user.click(await screen.findByRole('button', { name: 'Confirmar' }))
  const note = await screen.findByRole('note')
  expect(note).toHaveTextContent("O usuário confirmou o cartão #11: regra 'lixo' criada (#3).")
  expect(note).not.toHaveTextContent('[evento]')
  expect(await screen.findByText('Regra criada; agora apago os 5.')).toBeInTheDocument()
})


test('model_picker_pins_the_model_of_the_turn', async () => {
  chatWith([])
  const sent: unknown[] = []
  server.use(
    http.post('/api/chat/conversations/1/messages', async ({ request }) => {
      sent.push(await request.json())
      return json(turn({ status: 'done', text: 'ok' }, { text: 'oi' }))
    }),
  )
  const user = userEvent.setup()
  renderApp('/chat')
  await user.type(await screen.findByLabelText('Mensagem'), 'oi{Enter}')
  await waitFor(() => expect(sent).toEqual([{ text: 'oi' }]))  // automático: no model field
  await user.click(screen.getByRole('button', { name: 'Modelo: Auto' }))
  await user.click(await screen.findByRole('button', { name: /Gemini 3\.6 Flash/ }))
  const pill = screen.getByRole('button', { name: 'Modelo: Gemini 3.6 Flash' })
  expect(pill).toHaveTextContent('3.6 Flash')  // short name in the pill, full one in its label
  expect(screen.queryByRole('dialog', { name: 'Modelo do chat' })).toBeNull()
  await user.type(screen.getByLabelText('Mensagem'), 'oi{Enter}')
  await waitFor(() => expect(sent[1]).toEqual({ text: 'oi', model: 'gemini-3.6-flash' }))
})

test('typing_marks_the_composer_so_phones_hide_the_pill', async () => {
  chatWith([])
  const user = userEvent.setup()
  renderApp('/chat')
  const box = await screen.findByLabelText('Mensagem')
  const composer = box.closest('.chat-composer')!
  expect(composer).not.toHaveClass('chat-composer--typing')
  await user.type(box, 'oi')
  expect(composer).toHaveClass('chat-composer--typing')
  await user.clear(box)
  expect(composer).not.toHaveClass('chat-composer--typing')
})

test('model_names_shorten_for_the_pill', () => {
  expect(modelShort('gemini-3.5-flash-lite')).toBe('3.5 Flash Lite')
  expect(modelFull('gemini-3.5-flash-lite')).toBe('Gemini 3.5 Flash Lite')
})

test('history_lists_conversations_by_day_and_switches', async () => {
  signedIn()
  const other = { ...conversation, id: 2, title: 'Regra do LinkedIn', updated_at: '2026-11-10T12:00:00Z' }
  server.use(
    http.get('/api/chat/conversations', () => json([conversation, other])),
    http.get('/api/chat/conversations/1/messages', () => json([message({ text: 'primeira' })])),
    http.get('/api/chat/conversations/2/messages', () => json([message({ id: 9, conversation_id: 2, text: 'segunda' })])),
    http.get('/api/chat/models', () => json({ models: MODELS })),
  )
  const user = userEvent.setup()
  renderApp('/chat')
  const side = await screen.findByRole('complementary', { name: 'Histórico' })
  expect(await screen.findByText('primeira')).toBeInTheDocument()
  expect(within(side).getByRole('heading', { name: 'Conversas' })).toBeInTheDocument()
  await user.click(within(side).getByRole('button', { name: /Regra do LinkedIn/ }))
  expect(await screen.findByText('segunda')).toBeInTheDocument()
  expect(within(side).getByRole('button', { name: /Regra do LinkedIn/ })).toHaveAttribute('aria-current', 'true')
})

test('title_opens_the_history_sheet', async () => {
  chatWith([message({})])
  const user = userEvent.setup()
  renderApp('/chat')
  await user.click(await screen.findByRole('button', { name: 'Trocar de conversa: Boleto da Light' }))
  const sheet = screen.getByRole('dialog', { name: 'Conversas' })
  expect(within(sheet).getByRole('button', { name: /Boleto da Light/ })).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog', { name: 'Conversas' })).toBeNull()
})

test('new_conversation_shows_suggestions_that_send', async () => {
  chatWith([])
  const sent: unknown[] = []
  server.use(
    http.post('/api/chat/conversations/1/messages', async ({ request }) => {
      sent.push(await request.json())
      return json(turn({ status: 'done', text: 'ok' }, { text: 'O que tenho para aprovar?' }))
    }),
  )
  const user = userEvent.setup()
  renderApp('/chat')
  expect(await screen.findByRole('heading', { name: 'Como posso ajudar com seus e-mails?' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'O que tenho para aprovar?' }))
  await waitFor(() => expect(sent).toEqual([{ text: 'O que tenho para aprovar?' }]), { timeout: 2000 })
})

test('failed_model_calls_are_toasted_when_the_model_was_pinned', async () => {
  chatWith([message({ model: 'gemini-3.6-flash' }), message({ id: 2, role: 'assistant', status: 'running', progress: 'pensando…' })])
  server.use(
    http.get('/api/chat/messages/2/stream', () =>
      sse([
        turn({ status: 'running', failures: [{ model: 'gemini-3.8-flash', reason: 'não respondeu a tempo' }] }, { model: 'gemini-3.6-flash' }),
        turn({
          status: 'done',
          text: 'Pronto.',
          failures: [
            { model: 'gemini-3.8-flash', reason: 'não respondeu a tempo' },
            { model: 'gemini-3.6-flash', reason: 'sobrecarregado (503)' },
          ],
        }, { model: 'gemini-3.6-flash' }),
      ]),
    ),
  )
  renderApp('/chat')
  expect(await screen.findByText('Pronto.')).toBeInTheDocument()
  expect(await screen.findByText(/gemini-3\.6-flash: sobrecarregado \(503\)/)).toBeInTheDocument()
})


test('automatic_mode_does_not_toast_failed_calls', async () => {
  chatWith([message({}), message({ id: 2, role: 'assistant', status: 'running', progress: 'pensando…' })])
  server.use(
    http.get('/api/chat/messages/2/stream', () =>
      sse([turn({ status: 'done', text: 'Pronto.', failures: [{ model: 'gemini-3.8-flash', reason: 'não respondeu a tempo' }] })]),
    ),
  )
  renderApp('/chat')
  expect(await screen.findByText('Pronto.')).toBeInTheDocument()
  expect(screen.queryByText(/gemini-3\.8-flash: não respondeu a tempo/)).toBeNull()
})


test('actions_card_shows_its_batch', async () => {
  const batch = card({
    id: 16, kind: 'actions', verdict: null, batch_query: 'in:spam', batch_total: 201, batch_no: 1,
    items: Array.from({ length: 3 }, (_, i) => ({
      email_id: null, action_id: 30 + i, attachment_id: null, title: `Alerta ${i}`,
      subtitle: 'Google Alerts', status: i === 0 ? 'executed' : 'pending', action_kind: 'trash',
    })),
  })
  chatWith([message({}), message({ id: 2, role: 'assistant', text: 'São ~201; lote 1 de 5.', cards: [batch] })])
  renderApp('/chat')
  expect(await screen.findByText('Lote 1 de 5 · 3 de ~201 e-mails')).toBeInTheDocument()
  expect(screen.getAllByText('Lixeira').length).toBeGreaterThan(0)  // action named in Portuguese
  expect(screen.getByText('Feita')).toBeInTheDocument()
  expect(screen.queryByText(/executed|trash/)).toBeNull()
})

test('send_card_shows_the_email_and_sends_on_click', async () => {
  let posted = false
  const sent = { ...sendCard, status: 'confirmed' as const, mail: { to: 'maria@exemplo.com', subject: 'Oi', body: 'oi!', sent_id: 'gm1' } }
  chatWith([])
  server.use(
    http.get('/api/chat/conversations/1/messages', () =>
      json([message({}), message({ id: 2, role: 'assistant', text: 'Preparei o e-mail.', cards: [posted ? sent : sendCard] })]),
    ),
    http.post('/api/chat/cards/16/confirm', () => {
      posted = true
      return json(sent)
    }),
  )
  const user = userEvent.setup()
  renderApp('/chat')
  const box = await screen.findByRole('region', { name: 'Enviar e-mail' })
  expect(within(box).getByText('maria@exemplo.com')).toBeInTheDocument()
  expect(within(box).getByText('oi!')).toBeInTheDocument()
  expect(posted).toBe(false)
  await user.click(within(box).getByRole('button', { name: 'Enviar' }))
  await waitFor(() => expect(posted).toBe(true))
  expect(await within(box).findByText('Enviado')).toBeInTheDocument()
  expect(within(box).queryByRole('button', { name: 'Enviar' })).toBeNull()
})
