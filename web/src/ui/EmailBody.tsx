// The e-mail as the sender wrote it. The API serves it as a document of its
// own (src/api/email_frame.py) with its own CSP: images and styles load,
// scripts and forms don't, links open in a new tab. The sandbox attribute
// repeats that here; same-origin stays only so the height can be measured.
import { useEffect, useRef, useState } from 'react'

export const frameUrl = (emailId: string) => `/api/emails/${encodeURIComponent(emailId)}/frame`

export function EmailBody({ emailId }: { emailId: string }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(240)
  const [loaded, setLoaded] = useState(false)

  // Not the load event: one slow image (a tracking pixel) holds it for long,
  // so show the e-mail once its document is parsed and follow its size.
  useEffect(() => {
    const frame = ref.current
    if (!frame) return
    let observer: ResizeObserver | null = null
    const measure = () => {
      const doc = frame.contentDocument
      // the body's box, zoom included (the frame's own scrollHeight never drops below its height)
      if (doc?.body) setHeight(Math.max(80, Math.ceil(doc.body.getBoundingClientRect().height)))
    }
    // Layouts with fixed widths (a 600px table) are shrunk to the pane, as mail apps do.
    const fit = () => {
      const body = frame.contentDocument?.body
      if (!body) return
      body.style.zoom = ''
      const natural = frame.contentDocument?.documentElement.scrollWidth ?? 0
      const room = frame.clientWidth
      if (natural > room + 1) body.style.zoom = String(Math.max(0.4, room / natural))
      measure()
    }
    const ready = () => {
      const doc = frame.contentDocument
      return doc !== null && doc.URL !== 'about:blank' && doc.readyState !== 'loading' && doc.body !== null
    }
    const timer = window.setInterval(() => {
      if (!ready()) return
      window.clearInterval(timer)
      setLoaded(true)
      fit()
      const body = frame.contentDocument?.body
      if (body && typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure)
        observer.observe(body)
      }
    }, 100)
    frame.addEventListener('load', fit) // late images may widen the layout
    return () => {
      window.clearInterval(timer)
      frame.removeEventListener('load', fit)
      observer?.disconnect()
    }
  }, [emailId])

  return (
    <>
      {loaded ? null : (
        <p className="t-small ia-muted" style={{ margin: 0 }}>
          Carregando e-mail…
        </p>
      )}
      <iframe
        ref={ref}
        className="email-frame"
        title="Corpo do e-mail"
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        src={frameUrl(emailId)}
        style={{ height, visibility: loaded ? 'visible' : 'hidden' }}
      />
    </>
  )
}
