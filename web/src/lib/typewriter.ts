// Streamed text arrives in bursts (one per poll / model chunk); this reveals it a
// few characters per frame so it reads as being written. The pace follows the
// backlog: a big burst catches up in about a quarter of a second.
import { useEffect, useRef, useState } from 'react'

const MIN_CPS = 60 // characters per second when little is left to show
const CATCH_UP_S = 0.25
const MAX_FRAME_MS = 100 // a frozen screen counts as this much, so it never swallows the typing

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

function commonPrefix(a: string, b: string): number {
  const n = Math.min(a.length, b.length)
  let i = 0
  while (i < n && a[i] === b[i]) i++
  return i
}

const nextFrame: (cb: (now: number) => void) => number =
  typeof requestAnimationFrame === 'function'
    ? (cb) => requestAnimationFrame(cb)
    : (cb) => window.setTimeout(() => cb(performance.now()), 16)
const cancelFrame: (id: number) => void =
  typeof cancelAnimationFrame === 'function' ? (id) => cancelAnimationFrame(id) : (id) => window.clearTimeout(id)

/** The part of `target` shown so far. `animate` false (or reduced motion) shows
 * it whole. A target that is not a continuation (the text started over) keeps
 * only what both share and writes the rest anew. With `seconds`, a text that
 * arrived whole is written at a steady pace over that time. With
 * `ignoreReducedMotion` it is written even so: letters show up in place, nothing
 * slides. */
export function useTypewriter(
  target: string,
  animate: boolean,
  { seconds, ignoreReducedMotion = false }: { seconds?: number; ignoreReducedMotion?: boolean } = {},
): string {
  const still = !animate || (!ignoreReducedMotion && reducedMotion())
  const [count, setCount] = useState(0)
  const shown = useRef(0)
  const previous = useRef(target)

  useEffect(() => {
    if (still) return
    shown.current = Math.min(shown.current, commonPrefix(previous.current, target))
    previous.current = target
    let last = performance.now()
    let owed = 0 // fractions of a letter carried to the next frame
    let id = nextFrame(function step(now: number) {
      const backlog = target.length - shown.current
      const pace = seconds ? target.length / seconds : Math.max(MIN_CPS, backlog / CATCH_UP_S)
      owed += (pace * Math.min(now - last, MAX_FRAME_MS)) / 1000
      const add = Math.max(0, Math.floor(owed))
      owed -= add
      last = now
      shown.current = Math.min(target.length, shown.current + add)
      setCount(shown.current)
      if (shown.current < target.length) id = nextFrame(step)
    })
    return () => cancelFrame(id)
  }, [target, still, seconds])

  return still ? target : target.slice(0, count)
}

/** Whether a value was ever true since mount (a message seen live keeps typing
 * its last words after it is done). */
export function useLatch(value: boolean): boolean {
  const [seen, setSeen] = useState(value)
  if (value && !seen) setSeen(true)
  return seen || value
}
