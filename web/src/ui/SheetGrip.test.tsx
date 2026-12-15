import { fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { expect, test, vi } from 'vitest'
import { SheetGrip } from './SheetGrip'

function Sheet({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div ref={ref} data-testid="sheet">
      <SheetGrip sheet={ref} onClose={onClose} />
    </div>
  )
}

function pull(dy: number, ms: number) {
  const handle = screen.getByTestId('sheet-handle')
  fireEvent.pointerDown(handle, { clientY: 100, timeStamp: 0 })
  fireEvent.pointerMove(handle, { clientY: 100 + dy })
  fireEvent.pointerUp(handle, { clientY: 100 + dy, timeStamp: ms })
}

test('pulling_the_handle_far_closes_the_sheet', () => {
  vi.useFakeTimers()
  const onClose = vi.fn()
  render(<Sheet onClose={onClose} />)
  pull(120, 600)
  expect(screen.getByTestId('sheet').style.transform).toBe('translateY(100%)')
  vi.runAllTimers()
  expect(onClose).toHaveBeenCalledOnce()
  vi.useRealTimers()
})

test('a_short_pull_snaps_back', () => {
  vi.useFakeTimers()
  const onClose = vi.fn()
  render(<Sheet onClose={onClose} />)
  pull(15, 800)
  expect(screen.getByTestId('sheet').style.transform).toBe('')
  vi.runAllTimers()
  expect(onClose).not.toHaveBeenCalled()
  vi.useRealTimers()
})

test('the_sheet_follows_the_finger', () => {
  render(<Sheet onClose={() => {}} />)
  const handle = screen.getByTestId('sheet-handle')
  fireEvent.pointerDown(handle, { clientY: 100 })
  fireEvent.pointerMove(handle, { clientY: 150 })
  expect(screen.getByTestId('sheet').style.transform).toBe('translateY(50px)')
  fireEvent.pointerMove(handle, { clientY: 60 })  // never above its place
  expect(screen.getByTestId('sheet').style.transform).toBe('')
})
