import { render } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import App from '../src/App'
import { server } from './server'

export function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

type JsonBody = Parameters<typeof HttpResponse.json>[0]
export const json = (body: JsonBody, status = 200) => HttpResponse.json(body, { status })
/** Serves `items` as an offset page (src/api/paging.py) honouring `offset`/`limit` of the request. */
export function paged<T>(items: readonly T[], request: Request): { items: T[]; total: number } {
  const p = new URL(request.url).searchParams
  const offset = Number(p.get('offset') ?? 0)
  const limit = Number(p.get('limit') ?? 10)
  return { items: items.slice(offset, offset + limit), total: items.length }
}
export const noContent = () => new HttpResponse(null, { status: 204 })
export const unauthorized = () => new HttpResponse(null, { status: 401 })

/** Session is valid and `n` actions are pending. */
export function signedIn(pending: JsonBody = [], role: 'admin' | 'member' = 'admin') {
  server.use(
    http.get('/api/auth/me', () => json({ username: 'joao', role })),
    http.get('/api/actions', () => json(pending)),
  )
}
