import { expect, test } from 'vitest'
import { snoozeOptions } from './snooze'

test('snooze_options_follow_today_and_the_deadline', () => {
  const tuesday = new Date(2026, 11, 22)
  expect(snoozeOptions(tuesday, '2026-12-30')).toEqual([
    { label: 'Amanhã de manhã', until: '2026-12-23' },
    { label: 'Segunda-feira', until: '2026-12-28' },
    { label: 'Um dia antes do prazo', until: '2026-12-29' },
  ])
})

test('the_day_before_a_near_or_past_deadline_is_not_offered', () => {
  const tuesday = new Date(2026, 11, 22)
  for (const deadline of ['2026-12-23', '2026-12-22', '2026-12-20', null]) {
    expect(snoozeOptions(tuesday, deadline).map((o) => o.label)).toEqual(['Amanhã de manhã', 'Segunda-feira'])
  }
})

test('the_same_day_is_offered_once', () => {
  const sunday = new Date(2026, 11, 27)
  expect(snoozeOptions(sunday, null).map((o) => o.label)).toEqual(['Amanhã de manhã'])
  const monday = new Date(2026, 11, 28)
  expect(snoozeOptions(monday, null)[1]).toEqual({ label: 'Segunda-feira', until: '2027-01-04' })
})
