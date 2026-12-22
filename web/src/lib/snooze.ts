import { toIsoDay } from './format'

export interface SnoozeOption {
  label: string
  until: string // YYYY-MM-DD
}

export function addDays(day: Date, n: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + n)
}

/** The quick choices of "Lembrar depois": always after today, each day only once. */
export function snoozeOptions(today: Date, deadline: string | null): SnoozeOption[] {
  const tomorrow = toIsoDay(addDays(today, 1))
  const options = [
    { label: 'Amanhã de manhã', until: tomorrow },
    { label: 'Segunda-feira', until: toIsoDay(addDays(today, (8 - today.getDay()) % 7 || 7)) },
  ]
  if (deadline !== null) {
    const [y = 0, m = 1, d = 1] = deadline.split('-').map(Number)
    options.push({ label: 'Um dia antes do prazo', until: toIsoDay(new Date(y, m - 1, d - 1)) })
  }
  return options.filter(
    (o, i) => o.until >= tomorrow && options.findIndex((other) => other.until === o.until) === i,
  )
}
