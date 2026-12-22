import { useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { qk } from '../api/hooks'
import type { RelevantBoard } from '../api/schemas'
import { useToast } from '../ui/Toast'
import { DECISION_DELAY_MS, useDeferred } from './deferred'

interface Marks {
  /** Marked and not yet confirmed by the server. */
  hidden: ReadonlySet<string>
  mark: (id: string, text: string, send: () => Promise<unknown>) => void
}

const MarksContext = createContext<Marks | null>(null)

export function withoutEmails(board: RelevantBoard, gone: (id: string) => boolean): RelevantBoard {
  const left = ({ items, total }: RelevantBoard['unseen']) => {
    const kept = items.filter((e) => !gone(e.id))
    return { items: kept, total: total - (items.length - kept.length) }
  }
  return { deadlines: left(board.deadlines), unseen: left(board.unseen), later: left(board.later) }
}

/** Done, seen and snooze: the e-mail leaves the screen at once and is saved when
 * "Desfazer" runs out. Lives above the screens, so leaving Relevantes keeps the undo. */
export function MarksProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const toast = useToast()
  const deferred = useDeferred(DECISION_DELAY_MS)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())

  const mark = (id: string, text: string, send: () => Promise<unknown>) => {
    const show = () => setHidden((h) => new Set([...h].filter((other) => other !== id)))
    setHidden((h) => new Set(h).add(id))
    deferred.schedule(text, async () => {
      try {
        await send()
        await qc.cancelQueries({ queryKey: qk.relevant }) // an older answer still has it
        qc.setQueryData<RelevantBoard>(qk.relevant, (b) => b && withoutEmails(b, (other) => other === id))
      } catch {
        toast.show('Não foi possível salvar. Tente de novo.')
      }
      show() // from here on the list itself tells
      await qc.invalidateQueries({ queryKey: qk.relevant })
    })
    toast.show(text, {
      undo: () => {
        deferred.cancel()
        show()
      },
      ms: DECISION_DELAY_MS,
    })
  }
  return <MarksContext.Provider value={{ hidden, mark }}>{children}</MarksContext.Provider>
}

export function useMarks(): Marks {
  const marks = useContext(MarksContext)
  if (!marks) throw new Error('useMarks outside MarksProvider')
  return marks
}
