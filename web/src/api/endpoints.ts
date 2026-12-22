// The only module that knows URLs. One function per backend route.
import { z } from 'zod'
import { request } from './client'
import * as s from './schemas'

const enc = encodeURIComponent

// --- auth ---------------------------------------------------------------
export const login = (username: string, password: string) =>
  request('POST', '/api/auth/login', { body: { username, password } })
export const secondFactor = (code: string) => request('POST', '/api/auth/2fa', { body: { code } })
export const logout = () => request('POST', '/api/auth/logout')
export const me = () => request('GET', '/api/auth/me', { schema: s.Me })
export const setTheme = (mode: 'dark' | 'light' | 'auto', accent: string) =>
  request('PUT', '/api/auth/theme', { body: { mode, accent } })
export const sessions = () => request('GET', '/api/auth/sessions', { schema: z.array(s.Session) })
export const revokeSession = (familyId: string) =>
  request('DELETE', `/api/auth/sessions/${enc(familyId)}`)

// --- entry (no session yet) and onboarding ------------------------------
export const inviteInfo = (token: string) =>
  request('POST', '/api/entry/invite', { body: { token }, schema: s.InviteInfo })
export const googleSignup = (token: string) =>
  request('POST', '/api/entry/signup', { body: { token }, schema: s.GoogleUrl })
export const googleLogin = () => request('POST', '/api/entry/login', { schema: s.GoogleUrl })
export const onboardingState = () =>
  request('GET', '/api/onboarding/state', { schema: s.OnboardingState })
export const saveOnboardingName = (name: string) =>
  request('POST', '/api/onboarding/name', { body: { name } })
export const totpStart = () => request('POST', '/api/onboarding/totp/start', { schema: s.TotpStart })
export const totpConfirm = (code: string) =>
  request('POST', '/api/onboarding/totp/confirm', { body: { code }, schema: s.RecoveryCodes })
export const recoveryAck = () => request('POST', '/api/onboarding/recovery/ack')
export const setPassword = (password: string) =>
  request('POST', '/api/onboarding/password', { body: { password } })
export const skipPassword = () => request('POST', '/api/onboarding/password/skip')
/** Same-origin image URL of the pending QR code (cookie-authenticated). */
export const TOTP_QR_URL = '/api/onboarding/totp/qr.svg'
// --- onboarding: the user's own Gemini key -------------------------------
export const llmKeyStatus = () =>
  request('GET', '/api/onboarding/llm-key', { schema: s.LlmKeyStatus })
export const saveLlmKey = (appKey: string, backfillKey?: string) =>
  request('POST', '/api/onboarding/llm-key', {
    body: { app_key: appKey, ...(backfillKey ? { backfill_key: backfillKey } : {}) },
    schema: s.LlmKeyStatus,
  })

// --- mail ---------------------------------------------------------------
export interface EmailFilters {
  category?: string
  relevant?: boolean
  q?: string
  offset?: number
  limit?: number
}
export const listEmails = (p: EmailFilters = {}) =>
  request('GET', '/api/emails', { query: { ...p }, schema: s.EmailPage })
export const relevantBoard = () => request('GET', '/api/emails/relevant', { schema: s.RelevantBoard })
export const greeting = () => request('GET', '/api/home/greeting', { schema: s.GreetingOut })
export const markSeen = (id: string) => request('POST', `/api/emails/${enc(id)}/seen`)
export const markDone = (id: string) => request('POST', `/api/emails/${enc(id)}/done`)
export const snooze = (id: string, until: string) =>
  request('POST', `/api/emails/${enc(id)}/snooze`, { body: { until } })
export const emailDetail = (id: string) =>
  request('GET', `/api/emails/${enc(id)}`, { schema: s.EmailDetail })
export const reclassify = (id: string, category: string, comment?: string) =>
  request('POST', `/api/emails/${enc(id)}/reclassify`, {
    body: { category, ...(comment ? { comment } : {}) },
  })
export const categories = () => request('GET', '/api/categories', { schema: s.Taxonomy })

// --- approvals ----------------------------------------------------------
export interface ActionFilters {
  status?: string
  kind?: string
  sender?: string
  rule_id?: number
  limit?: number
}
export const listActions = (p: ActionFilters = {}) =>
  request('GET', '/api/actions', { query: { ...p }, schema: z.array(s.Action) })
const decide = (verb: 'approve' | 'reject', ids: number[], comment?: string) =>
  request('POST', `/api/actions/${verb}`, {
    body: { ids, ...(comment ? { comment } : {}) },
    schema: s.Decision,
  })
export const approve = (ids: number[], comment?: string) => decide('approve', ids, comment)
export const reject = (ids: number[], comment?: string) => decide('reject', ids, comment)

// --- documents ----------------------------------------------------------
export interface DocumentFilters {
  class?: string
  type?: string
  q?: string
  status?: string
  skip_reason?: string
  offset?: number
  limit?: number
}
export const listDocuments = (p: DocumentFilters = {}) =>
  request('GET', '/api/documents', { query: { ...p }, schema: s.DocumentPage })
export const documentLink = (id: number) =>
  request('POST', `/api/documents/${id}/link`, { schema: s.DocumentLink })

// --- ops ----------------------------------------------------------------
export const backfill = () => request('GET', '/api/backfill', { schema: s.BackfillStatus })
export const backfillStart = () => request('POST', '/api/backfill/start', { schema: s.BackfillStatus })
export const backfillPause = () => request('POST', '/api/backfill/pause', { schema: s.BackfillStatus })
/** Turbo: the backfill also uses the app key while the app is not using it. */
export const backfillTurbo = (on: boolean) =>
  request('POST', '/api/backfill/turbo', { body: { on }, schema: s.BackfillStatus })
export const backfillResume = () => request('POST', '/api/backfill/resume', { schema: s.BackfillStatus })
export const runs = (p: { trigger?: string; status?: string; offset?: number; limit?: number } = {}) =>
  request('GET', '/api/runs', { query: { ...p }, schema: s.RunPage })
export const runDetail = (id: number) => request('GET', `/api/runs/${id}`, { schema: s.RunDetail })
export const jobs = (limit = 50) => request('GET', '/api/jobs', { query: { limit }, schema: s.JobsOut })
export const requeueJob = (id: number) => request('POST', `/api/jobs/${id}/requeue`)
export const usage = (days = 7) =>
  request('GET', '/api/usage', { query: { days }, schema: z.array(s.UsageDay) })

// --- agent --------------------------------------------------------------
export const agentConfig = () => request('GET', '/api/agent/config', { schema: s.ConfigsOut })
export const newConfig = (decide_prompt: string, max_turns: number, chat_prompt?: string) =>
  request('POST', '/api/agent/config', {
    body: { decide_prompt, max_turns, ...(chat_prompt ? { chat_prompt } : {}) },
    schema: s.AgentConfig,
  })
export const activateConfig = (id: number) => request('POST', `/api/agent/config/${id}/activate`)
export const policies = () => request('GET', '/api/agent/policies', { schema: z.array(s.Policy) })
export const setPolicy = (target: string, trigger: string, policy: string) =>
  request('PUT', '/api/agent/policies', { body: { target, trigger, policy } })

export interface NewRule {
  name: string
  action: string
  sender_address?: string
  sender_domain?: string
  category?: string
  subject_contains?: string
  unless_document?: boolean
}
export const rules = () => request('GET', '/api/agent/rules', { schema: z.array(s.Rule) })
export const addRule = (r: NewRule) => request('POST', '/api/agent/rules', { body: r, schema: s.Rule })
export const promoteRule = (id: number) =>
  request('POST', `/api/agent/rules/${id}/promote`, { schema: s.Rule })
export const disableRule = (id: number) =>
  request('POST', `/api/agent/rules/${id}/disable`, { schema: s.Rule })

export type KbScope = 'classification' | 'decision'
export const kb = (scope?: KbScope) =>
  request('GET', '/api/agent/kb', { query: { scope }, schema: z.array(s.KbEntry) })
export const addKb = (scope: KbScope, text: string) =>
  request('POST', '/api/agent/kb', { body: { scope, text }, schema: s.KbEntry })
export const deactivateKb = (id: number) => request('DELETE', `/api/agent/kb/${id}`)
export const agentSettings = () => request('GET', '/api/agent/settings', { schema: s.AgentSettings })
export const setAgentSettings = (llm_mode: 'free' | 'fast' | null) =>
  request('PUT', '/api/agent/settings', { body: { llm_mode } })
export const audit = (p: { offset?: number; limit?: number } = {}) =>
  request('GET', '/api/agent/audit', { query: { ...p }, schema: s.AuditPage })

// --- security -----------------------------------------------------------
export const securityEvents = (p: { kind?: string; offset?: number; limit?: number } = {}) =>
  request('GET', '/api/security/events', { query: { ...p }, schema: s.SecurityEventPage })
export const securityBlocks = () => request('GET', '/api/security/blocks', { schema: s.BlocksOut })
// --- gmail ----------------------------------------------------------------
export const gmailStatus = () => request('GET', '/api/gmail/status', { schema: s.GmailStatus })
/** Where to send the browser to (re)connect the Gmail at Google. */
export const connectGmail = () =>
  request('POST', '/api/oauth/google/connect', { schema: z.object({ url: z.string() }) })

export const notifications = () =>
  request('GET', '/api/notifications', { schema: z.array(s.Notification) })

// --- chat ---------------------------------------------------------------
export const conversations = (limit = 30) =>
  request('GET', '/api/chat/conversations', { query: { limit }, schema: z.array(s.Conversation) })
export const newConversation = () =>
  request('POST', '/api/chat/conversations', { schema: s.Conversation })
export const chatMessages = (conversationId: number) =>
  request('GET', `/api/chat/conversations/${conversationId}/messages`, {
    schema: z.array(s.ChatMessage),
  })
export const chatModels = () => request('GET', '/api/chat/models', { schema: s.ChatModels })
/** `model` pins one model of the chat chain for the turn; null = the chain. */
export const sendText = (conversationId: number, text: string, model: string | null = null) =>
  request('POST', `/api/chat/conversations/${conversationId}/messages`, {
    body: model ? { text, model } : { text },
    schema: s.Turn,
  })
export const sendAudio = (conversationId: number, wav: Blob, model: string | null = null) =>
  request('POST', `/api/chat/conversations/${conversationId}/audio${model ? `?model=${encodeURIComponent(model)}` : ''}`, {
    raw: wav,
    contentType: 'audio/wav',
    schema: s.Turn,
  })
export const retryTurn = (messageId: number) =>
  request('POST', `/api/chat/messages/${messageId}/retry`, { schema: s.Turn })
export interface ConfirmOptions {
  apply_existing?: boolean
  verdict?: 'approve' | 'reject'
}
export const confirmCard = (cardId: number, opts: ConfirmOptions = {}) =>
  request('POST', `/api/chat/cards/${cardId}/confirm`, { body: opts, schema: s.ChatCard })
export const cancelCard = (cardId: number) =>
  request('POST', `/api/chat/cards/${cardId}/cancel`, { schema: s.ChatCard })
export const messageAudioUrl = (messageId: number) => `/api/chat/messages/${messageId}/audio`

// --- settings, warnings, onboarding step 6 -------------------------------------
export const settings = () => request('GET', '/api/settings', { schema: s.Settings })
export const replaceLlmKeys = (body: { app_key?: string; backfill_key?: string; drop_backfill?: boolean }) =>
  request('PUT', '/api/settings/llm-keys', { body, schema: s.KeysStatus })
export const changePassword = (current_password: string, new_password: string) =>
  request('POST', '/api/auth/password', { body: { current_password, new_password } })
export const changeTotp = (password: string, code: string) =>
  request('POST', '/api/auth/totp', { body: { password, code }, schema: s.NewTotp })
export const signOutOthers = () => request('DELETE', '/api/auth/sessions', { schema: s.Ended })
export const warnings = () => request('GET', '/api/warnings', { schema: z.array(s.Warning) })
export const finishOnboarding = (backfill: boolean) =>
  request('POST', '/api/onboarding/finish', { body: { backfill }, schema: s.FinishOut })

// --- admin ---------------------------------------------------------------------
export const adminAccounts = () => request('GET', '/api/admin/accounts', { schema: z.array(s.AdminAccount) })
export const adminInvites = () => request('GET', '/api/admin/invites', { schema: z.array(s.AdminInvite) })
export const createInvite = (email: string) =>
  request('POST', '/api/admin/invites', { body: { email }, schema: s.InviteCreated })
export const revokeInvite = (id: number) => request('DELETE', `/api/admin/invites/${id}`)
export const resetTotp = (userId: number) => request('POST', `/api/admin/users/${userId}/reset-2fa`)
export const platformEvents = (p: { offset?: number; limit?: number } = {}) =>
  request('GET', '/api/admin/security/events', { query: { ...p }, schema: s.SecurityEventPage })
// --- account (leaving) --------------------------------------------------
export const account = () => request('GET', '/api/account', { schema: s.AccountInfo })
export const saveAccountName = (name: string) => request('PUT', '/api/account/name', { body: { name } })
export const disconnectGmail = () => request('POST', '/api/account/disconnect')
export interface DeleteAccountBody {
  email: string
  password?: string
  code?: string
}
export const deleteAccount = (body: DeleteAccountBody) =>
  request('POST', '/api/account/delete', { body })
