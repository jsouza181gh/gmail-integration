import { useEffect, useState } from 'react'
import { streamGreeting } from '../../api/stream'
import { useTypewriter } from '../../lib/typewriter'
import { CrivoMark, CrivoWordmark } from '../../ui/Brand'

type GreetingState = 'loading' | 'writing' | 'done' | 'error'

/** The greeting the server streams (written by the model, from the same counts). */
function useGreeting(): { text: string; state: GreetingState } {
  const [text, setText] = useState('')
  const [state, setState] = useState<GreetingState>('loading')
  useEffect(() => {
    const ctl = new AbortController()
    streamGreeting((t) => {
      setText(t)
      setState('writing')
    }, ctl.signal)
      .then((final) => {
        setText(final)
        setState('done')
      })
      .catch(() => {
        if (!ctl.signal.aborted) setState('error')
      })
    return () => ctl.abort()
  }, [])
  return { text, state }
}

export function Greeting({ kicker, fallback }: { kicker: string; fallback: string }) {
  const g = useGreeting()
  const text = g.state === 'error' ? fallback : g.text
  const typed = useTypewriter(text, true)
  const writing = g.state === 'loading' || g.state === 'writing' || typed.length < text.length
  return (
    <header className="greet">
      <span className="greet__brand">
        <CrivoMark size={30} />
        <CrivoWordmark height={22} />
      </span>
      <div className="greet__text">
        <span className="t-small ia-subtle">{kicker}</span>
        <h1 className={writing ? 'greet__line typing' : 'greet__line'} aria-busy={writing}>
          {typed || <span className="sr-only">Relevantes</span>}
        </h1>
      </div>
    </header>
  )
}
