// Server-sent events over fetch + ReadableStream instead of EventSource, so the
// 401 -> refresh path is the same as every other call.
//  - GET /api/chat/messages/:id/stream: snapshots of one chat turn (`turn`)
//  - GET /api/home/greeting: the greeting being written (`text`), then `done`
import { z } from 'zod'
import { authedFetch } from './client'
import { ApiError, BAD_RESPONSE, fallbackDetail } from './errors'
import { Turn } from './schemas'

const FINAL = new Set(['done', 'failed'])

type SseEvent = { event: string; data: unknown }

/** Opens `path` and yields each event with its JSON data; comments (pings) skipped. */
async function* sseEvents(path: string, signal: AbortSignal): AsyncGenerator<SseEvent> {
  const res = await authedFetch(path, { signal })
  if (!res.ok || !res.body) throw new ApiError(res.status, fallbackDetail(res.status))
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return
      buffer += value.replaceAll('\r\n', '\n')
      let cut = buffer.indexOf('\n\n')
      while (cut >= 0) {
        const parsed = parseFrame(buffer.slice(0, cut))
        buffer = buffer.slice(cut + 2)
        if (parsed) yield parsed
        cut = buffer.indexOf('\n\n')
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

function parseFrame(frame: string): SseEvent | null {
  let event = 'message'
  const data: string[] = []
  for (const line of frame.split('\n')) {
    if (line.startsWith(':')) continue
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
  }
  if (data.length === 0) return null
  try {
    return { event, data: JSON.parse(data.join('\n')) as unknown }
  } catch {
    throw new ApiError(0, BAD_RESPONSE)
  }
}

/** Calls `onTurn` with every snapshot; 'done' after a final one, 'closed' if the
 * server ended the stream first (it caps each stream; the caller re-opens). */
export async function streamTurn(
  messageId: number,
  onTurn: (t: Turn) => void,
  signal: AbortSignal,
): Promise<'done' | 'closed'> {
  for await (const { event, data } of sseEvents(`/api/chat/messages/${messageId}/stream`, signal)) {
    if (event !== 'turn') continue
    const parsed = Turn.safeParse(data)
    if (!parsed.success) throw new ApiError(0, BAD_RESPONSE)
    onTurn(parsed.data)
    if (FINAL.has(parsed.data.assistant.status)) return 'done'
  }
  return 'closed'
}

const GreetingText = z.object({ text: z.string() })

/** Calls `onText` with the greeting written so far; resolves with the one to keep. */
export async function streamGreeting(onText: (text: string) => void, signal: AbortSignal): Promise<string> {
  let last = ''
  for await (const { event, data } of sseEvents('/api/home/greeting', signal)) {
    const parsed = GreetingText.safeParse(data)
    if (!parsed.success) throw new ApiError(0, BAD_RESPONSE)
    last = parsed.data.text
    onText(last)
    if (event === 'done') return last
  }
  if (!last) throw new ApiError(0, BAD_RESPONSE)
  return last
}
