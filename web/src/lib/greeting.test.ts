import { expect, test } from 'vitest'
import { headline, headlineSize } from './greeting'

const at = (hour: number) => new Date(2026, 11, 22, hour)

test('headline_follows_the_hour_and_the_name', () => {
  expect(headline(at(9), 'João')).toBe('Bom dia, João!')
  expect(headline(at(20), null)).toBe('Boa noite!')
  expect([4, 5, 11, 12, 17, 18].map((h) => headline(at(h), null))).toEqual([
    'Boa noite!', 'Bom dia!', 'Bom dia!', 'Boa tarde!', 'Boa tarde!', 'Boa noite!',
  ])
})

test('long_names_get_a_smaller_headline', () => {
  expect(headlineSize('Bom dia, João!')).toBe('lg')
  expect(headlineSize('x'.repeat(20))).toBe('lg')
  expect(headlineSize('x'.repeat(21))).toBe('md')
  expect(headlineSize('x'.repeat(27))).toBe('md')
  expect(headlineSize('Boa tarde, Maria Aparecida dos Santos!')).toBe('sm')
})
