import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useTypewriter } from './typewriter'

const TEXT = 'x'.repeat(90)
let clock = 0
let frames: ((now: number) => void)[] = []

/** The next frame, `ms` after the last one. */
function frame(ms: number) {
  clock += ms
  const due = frames
  frames = []
  act(() => due.forEach((cb) => cb(clock)))
}

beforeEach(() => {
  clock = 0
  frames = []
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  vi.stubGlobal('requestAnimationFrame', (cb: (now: number) => void) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function reduceMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') }))
}

test('a_frozen_screen_does_not_swallow_the_typing', () => {
  const { result } = renderHook(() => useTypewriter(TEXT, true, { seconds: 1.5 }))
  frame(1600)
  expect(result.current.length).toBeGreaterThan(0)
  expect(result.current.length).toBeLessThan(TEXT.length / 4)
  for (let i = 0; i < 100; i++) frame(16)
  expect(result.current).toBe(TEXT)
})

test('reduced_motion_shows_streamed_text_whole', () => {
  reduceMotion()
  const { result } = renderHook(() => useTypewriter(TEXT, true))
  expect(result.current).toBe(TEXT)
})

test('text_that_ignores_reduced_motion_is_still_typed', () => {
  reduceMotion()
  const { result } = renderHook(() => useTypewriter(TEXT, true, { seconds: 1.5, ignoreReducedMotion: true }))
  frame(16)
  expect(result.current.length).toBeLessThan(TEXT.length)
})
