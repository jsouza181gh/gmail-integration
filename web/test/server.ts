import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

// The shell always asks for warnings; tests that care override this.
export const server = setupServer(
  http.get('/api/warnings', () => HttpResponse.json([])),
  http.get('/api/home/greeting', () => HttpResponse.json({ text: '', name: null })),
  http.post('/api/emails/:id/seen', () => new HttpResponse(null, { status: 204 })),
)
