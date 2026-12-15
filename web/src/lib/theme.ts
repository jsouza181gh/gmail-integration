// Panel theme: a mode (dark | light | auto) and one accent colour per account.
// The accent becomes the whole ember-* scale: each step keeps the lightness and chroma of
// today's Brasa step (measured in OKLCH) and only takes the hue of the chosen colour.
// Backgrounds and text stay neutral; tokens.css holds the light greys.
// public/theme-boot.js replays the cached result before React loads (no dark flash).
import { useEffect } from 'react'

export type ThemeMode = 'dark' | 'light' | 'auto'
export type Resolved = 'dark' | 'light'

export const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const
export type Step = (typeof STEPS)[number]
export type Scale = Record<Step, string>

export const BRASA = '#ff6b35'
const EMBER: Scale = {
  50: '#fff1ea', 100: '#ffdace', 200: '#ffc4a8', 300: '#ffa07a', 400: '#ff8c5f',
  500: '#ff6b35', 600: '#e8541f', 700: '#973c1a', 800: '#4d2410', 900: '#2a150c',
}


const HEX = /^#[0-9a-f]{6}$/i
export const isHex = (v: string): boolean => HEX.test(v)

// --- OKLCH --------------------------------------------------------------------
type Lch = { L: number; C: number; H: number }
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
const channel = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255
const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')

export function toOklch(hex: string): Lch {
  const r = toLinear(channel(hex, 0))
  const g = toLinear(channel(hex, 1))
  const b = toLinear(channel(hex, 2))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { L, C: Math.hypot(A, B), H: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 }
}

function linearRgb(L: number, C: number, H: number): [number, number, number] {
  const h = (H * Math.PI) / 180
  const A = C * Math.cos(h)
  const B = C * Math.sin(h)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

/** OKLCH -> hex; chroma shrinks until the colour fits the screen (sRGB). */
export function fromOklch({ L, C, H }: Lch): string {
  let c = C
  for (let i = 0; i < 80; i++) {
    const rgb = linearRgb(L, c, H)
    if (rgb.every((v) => v >= -0.0005 && v <= 1.0005)) return '#' + rgb.map((v) => byte(toGamma(Math.max(0, v)))).join('')
    c *= 0.96
  }
  return '#' + linearRgb(L, 0, H).map((v) => byte(toGamma(Math.max(0, v)))).join('')
}

const RULER: Record<Step, Lch> = (() => {
  const base = Object.fromEntries(STEPS.map((k) => [k, toOklch(EMBER[k])])) as Record<Step, Lch>
  const hue = base[500].H
  const mid = (a: Lch, b: Lch): Lch => ({ L: (a.L + b.L) / 2, C: (a.C + b.C) / 2, H: hue })
  return { ...base, 100: mid(base[50], base[200]), 700: mid(base[600], base[800]) }
})()

const scaleAt = (H: number): Scale =>
  Object.fromEntries(STEPS.map((k) => [k, fromOklch({ ...RULER[k], H })])) as Scale

// Hues (OKLCH) of the ready-made colours; their hex is the 500 step of that hue.
const PRESET_HUES: readonly [string, string, number | null][] = [
  ['brasa', 'Brasa', null], ['rosa', 'Rosa', 5], ['magenta', 'Magenta', 335], ['violeta', 'Violeta', 300],
  ['indigo', 'Índigo', 275], ['azul', 'Azul', 245], ['turquesa', 'Turquesa', 195], ['verde', 'Verde', 150],
]
export const PRESETS: readonly { key: string; name: string; hex: string; scale: Scale }[] = PRESET_HUES.map(
  ([key, name, H]) => {
    const scale = H === null ? { ...EMBER } : scaleAt(H)
    return { key, name, hex: scale[500], scale }
  },
)

/** The ten ember-* steps for an accent hex (Brasa keeps today's exact values). */
export function scaleFor(accent: string): Scale {
  const hex = isHex(accent) ? accent.toLowerCase() : BRASA
  const preset = PRESETS.find((p) => p.hex === hex)
  return preset ? { ...preset.scale } : scaleAt(toOklch(hex).H)
}

// In light mode some ember-* slots point at other steps so tags and text keep contrast
// on white (tags: deep 800 -> pale 100; text on tags: 400 -> 700).
const LIGHT_SLOT: Record<Step, Step> = {
  50: 50, 100: 100, 200: 200, 300: 400, 400: 700, 500: 500, 600: 600, 700: 700, 800: 100, 900: 50,
}

export function slots(scale: Scale, mode: Resolved): Scale {
  if (mode === 'dark') return scale
  return Object.fromEntries(STEPS.map((k) => [k, scale[LIGHT_SLOT[k]]])) as Scale
}

export const prefersLight = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches

export const resolveMode = (mode: ThemeMode): Resolved =>
  mode === 'auto' ? (prefersLight() ? 'light' : 'dark') : mode

// --- applying -----------------------------------------------------------------
export const STORE_MODE = 'crivo.theme.mode'
export const STORE_SCALE = 'crivo.theme.scale'
const BG: Record<Resolved, string> = { dark: '#121212', light: '#f2f2f2' }

export function applyTheme(mode: ThemeMode, accent: string): void {
  const resolved = resolveMode(mode)
  const scale = scaleFor(accent)
  const root = document.documentElement
  root.dataset.theme = resolved
  const slotted = slots(scale, resolved)
  for (const k of STEPS) root.style.setProperty(`--ember-${k}`, slotted[k])
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BG[resolved])
  try {
    localStorage.setItem(STORE_MODE, mode)
    localStorage.setItem(STORE_SCALE, STEPS.map((k) => scale[k]).join(','))
  } catch {
    // private mode: the boot replay is only a nicety
  }
}

/** Keeps <html> in step with the account theme; "auto" follows the device live. */
export function useThemeSync(mode: ThemeMode | undefined, accent: string | undefined): void {
  useEffect(() => {
    if (!mode || !accent) return
    applyTheme(mode, accent)
    if (mode !== 'auto' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const follow = () => applyTheme(mode, accent)
    mq.addEventListener('change', follow)
    return () => mq.removeEventListener('change', follow)
  }, [mode, accent])
}
