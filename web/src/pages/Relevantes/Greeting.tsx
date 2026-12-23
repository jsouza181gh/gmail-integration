import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { greeting } from '../../api/endpoints'
import { useMe } from '../../api/hooks'
import { longDate } from '../../lib/format'
import { headline, headlineSize } from '../../lib/greeting'
import { useTypewriter } from '../../lib/typewriter'
import { CrivoMark } from '../../ui/Brand'
import { Icon } from '../../ui/Icon'
import { useIsPhone } from '../../ui/useIsPhone'

// The same text fills more lines on a phone, so there it is written faster.
const TYPING_S = 1.5
const TYPING_PHONE_S = 0.8

/** The fixed greeting, then what the model has to say, typed when it arrives. */
export function Greeting({ now }: { now: Date }) {
  const me = useMe()
  const phone = useIsPhone()
  // one answer per visit: a new one while reading would retype the text
  const answer = useQuery({
    queryKey: ['greeting'],
    queryFn: greeting,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
  const title = headline(now, me.data?.display_name ?? answer.data?.name ?? null)
  const text = answer.data?.text ?? ''
  const typed = useTypewriter(text, true, { seconds: phone ? TYPING_PHONE_S : TYPING_S, ignoreReducedMotion: true })
  return (
    <header className="greet">
      <Link to="/caixa?buscar=1" className="greet__bar" aria-label="Buscar na caixa">
        <CrivoMark size={30} />
        <span className="greet__hint">Buscar na caixa</span>
        <span className="greet__search">
          <Icon name="search" size={20} />
        </span>
      </Link>
      <div>
        <div className="greet__top">
          <h1 className={`greet__title greet__title--${headlineSize(title)}`}>{title}</h1>
          <span className="greet__date t-small ia-subtle">{longDate(now)}</span>
        </div>
        <div className={text ? 'greet__answer greet__answer--open' : 'greet__answer'}>
          {/* the part not typed yet already takes its room, so nothing below moves */}
          <p className="greet__line" aria-hidden="true">
            <span className={typed.length < text.length ? 'greet__typed typing' : 'greet__typed'}>{typed}</span>
            <span className="greet__rest">{text.slice(typed.length)}</span>
          </p>
        </div>
        <p className="sr-only" aria-live="polite">
          {text}
        </p>
      </div>
    </header>
  )
}
