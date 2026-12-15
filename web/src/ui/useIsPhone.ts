import { useSyncExternalStore } from 'react'

const PHONE = '(max-width: 639px)'

function subscribePhone(fn: () => void) {
  const mq = window.matchMedia?.(PHONE)
  mq?.addEventListener('change', fn)
  return () => mq?.removeEventListener('change', fn)
}

/** True on the phone layout (the same breakpoint as the CSS). */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribePhone, () => window.matchMedia?.(PHONE).matches ?? false)
}
