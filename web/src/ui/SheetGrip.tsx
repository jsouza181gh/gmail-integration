import { useRef, type PointerEvent, type RefObject } from 'react'

const CLOSE_AT = 80 // px pulled down that close the sheet
const FLICK = 0.5 // px/ms: a quick pull closes it sooner
const SETTLE = 'transform .2s ease'

// Direct style writes: the drag must follow the finger without a render per move.
function paint(el: HTMLElement | null, transform: string, transition: string): void {
  if (!el) return
  el.style.transition = transition
  el.style.transform = transform
}

/** The bar on top of a bottom sheet: pull it down to close the sheet. */
export function SheetGrip({
  sheet,
  onClose,
  className,
}: {
  sheet: RefObject<HTMLElement | null>
  onClose: () => void
  className?: string
}) {
  const from = useRef<{ y: number; t: number } | null>(null)
  const pulled = (e: PointerEvent) => Math.max(0, e.clientY - (from.current?.y ?? e.clientY))

  const end = (e: PointerEvent, cancelled: boolean) => {
    const el = sheet.current
    const start = from.current
    from.current = null
    if (!el || !start) return
    const dy = Math.max(0, e.clientY - start.y)
    const fast = dy > 20 && dy / Math.max(1, e.timeStamp - start.t) > FLICK
    if (!cancelled && (dy > CLOSE_AT || fast)) {
      paint(el, 'translateY(100%)', SETTLE)
      window.setTimeout(onClose, 180)
    } else {
      paint(el, '', SETTLE)
    }
  }

  return (
    <div
      className={className ? `sheet__handle ${className}` : 'sheet__handle'}
      aria-hidden="true"
      data-testid="sheet-handle"
      onPointerDown={(e) => {
        from.current = { y: e.clientY, t: e.timeStamp }
        e.currentTarget.setPointerCapture?.(e.pointerId)
        paint(sheet.current, '', 'none')
      }}
      onPointerMove={(e) => {
        if (from.current) {
          const dy = pulled(e)
          paint(sheet.current, dy > 0 ? `translateY(${dy}px)` : '', 'none')
        }
      }}
      onPointerUp={(e) => end(e, false)}
      onPointerCancel={(e) => end(e, true)}
    >
      <span className="sheet__grip" />
    </div>
  )
}
