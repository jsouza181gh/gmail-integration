import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { server } from './server'

// the first render of a file pays for cold module loading: be patient on slow machines
configure({ asyncUtilTimeout: 5000 })

// jsdom does not implement scrolling; the shell scrolls to the top on every new screen
window.scrollTo = () => {}

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  server.resetHandlers()
  cleanup()
})
afterAll(() => server.close())
