export const NAME_MAX = 40 // same as src/accounts/name.py

export type Period = 'Bom dia' | 'Boa tarde' | 'Boa noite'

export function period(now: Date): Period {
  const h = now.getHours()
  if (h >= 5 && h < 12) return 'Bom dia'
  return h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite'
}

export function headline(now: Date, name: string | null): string {
  return name ? `${period(now)}, ${name}!` : `${period(now)}!`
}

/** On the phone the headline stays on one line: longer names get smaller letters. */
export function headlineSize(text: string): 'lg' | 'md' | 'sm' {
  if (text.length <= 20) return 'lg'
  return text.length <= 27 ? 'md' : 'sm'
}
