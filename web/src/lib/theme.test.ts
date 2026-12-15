import { afterEach, describe, expect, it } from 'vitest'
import { applyTheme, PRESETS, scaleFor, slots, STEPS, STORE_MODE, STORE_SCALE, toOklch } from './theme'

afterEach(() => {
  document.documentElement.removeAttribute('style')
  document.documentElement.removeAttribute('data-theme')
  localStorage.clear()
})

describe('scaleFor', () => {
  it('keeps Brasa exactly as today', () => {
    const s = scaleFor('#FF6B35')
    expect([s[50], s[500], s[800]]).toEqual(['#fff1ea', '#ff6b35', '#4d2410'])
  })

  it('gives every preset ten valid steps whose 500 is the preset itself', () => {
    for (const p of PRESETS) {
      const s = scaleFor(p.hex)
      expect(STEPS.every((k) => /^#[0-9a-f]{6}$/.test(s[k]))).toBe(true)
      expect(s[500]).toBe(p.hex)
    }
  })

  it('keeps the Brasa lightness ladder and only moves the hue', () => {
    const blue = scaleFor('#2aa7fe')
    const brasa = scaleFor('#ff6b35')
    for (const k of STEPS) expect(toOklch(blue[k]).L).toBeCloseTo(toOklch(brasa[k]).L, 1)
    expect(Math.abs(toOklch(blue[500]).H - toOklch('#2aa7fe').H)).toBeLessThan(3)
  })

  it('falls back to Brasa on garbage', () => {
    expect(scaleFor('red')[500]).toBe('#ff6b35')
  })
})

describe('slots', () => {
  it('maps tag/background slots to pale steps in light mode', () => {
    const s = scaleFor('#ff6b35')
    const light = slots(s, 'light')
    expect(light[800]).toBe(s[100])
    expect(light[400]).toBe(s[700])
    expect(slots(s, 'dark')).toBe(s)
  })
})

describe('applyTheme', () => {
  it('sets data-theme, the ember vars and the boot cache', () => {
    applyTheme('light', '#2aa7fe')
    const root = document.documentElement
    const s = scaleFor('#2aa7fe')
    expect(root.dataset.theme).toBe('light')
    expect(root.style.getPropertyValue('--ember-800')).toBe(s[100])
    expect(localStorage.getItem(STORE_MODE)).toBe('light')
    expect(localStorage.getItem(STORE_SCALE)?.split(',')).toEqual(STEPS.map((k) => s[k]))
  })

  it('resolves auto to dark when the device does not prefer light', () => {
    applyTheme('auto', '#ff6b35')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(STORE_MODE)).toBe('auto')
  })
})
