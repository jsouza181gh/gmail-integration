import type { Action, Rule } from '../api/schemas'
import { senderAddress, senderName } from './format'
import { actionKind } from './labels'

export type GroupBy = 'rule' | 'sender' | 'kind'

export interface ActionGroup {
  key: string
  title: string
  /** Every action in the group and how many ask for it, most asked first. */
  kinds: Array<{ kind: string; count: number }>
  items: Action[]
  hasImportantAttachment: boolean
}

function keyAndTitle(a: Action, by: GroupBy, rules: Rule[]): { key: string; title: string } {
  if (by === 'kind') return { key: `kind:${a.kind}`, title: actionKind(a.kind).label }
  if (by === 'sender') {
    return { key: `sender:${senderAddress(a.sender) ?? ''}`, title: senderName(a.sender) }
  }
  const rule = a.rule_id === null ? null : (rules.find((r) => r.id === a.rule_id) ?? null)
  if (rule) return { key: `rule:${rule.id}`, title: rule.name }
  return { key: 'agent', title: 'Sem regra' }
}

export function groupActions(actions: Action[], by: GroupBy, rules: Rule[]): ActionGroup[] {
  const groups = new Map<string, ActionGroup>()
  for (const a of actions) {
    const { key, title } = keyAndTitle(a, by, rules)
    const group = groups.get(key) ?? {
      key,
      title,
      kinds: [],
      items: [],
      hasImportantAttachment: false,
    }
    group.items.push(a)
    const same = group.kinds.find((k) => k.kind === a.kind)
    if (same) same.count += 1
    else group.kinds.push({ kind: a.kind, count: 1 })
    if (a.has_important_attachment) group.hasImportantAttachment = true
    groups.set(key, group)
  }
  for (const g of groups.values()) g.kinds.sort((x, y) => y.count - x.count)
  return [...groups.values()].sort((x, y) => y.items.length - x.items.length)
}
