// Replays the last theme (web/src/lib/theme.ts) before the app loads, so a light or
// coloured panel does not flash dark. External file: the CSP blocks inline scripts.
;(function () {
  try {
    var mode = localStorage.getItem('crivo.theme.mode') || 'dark'
    if (mode === 'auto') mode = window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
    if (mode !== 'light') mode = 'dark'
    var root = document.documentElement
    root.setAttribute('data-theme', mode)
    var steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]
    var light = { 300: 400, 400: 700, 800: 100, 900: 50 }
    var raw = (localStorage.getItem('crivo.theme.scale') || '').split(',')
    if (raw.length !== 10 || !raw.every(function (h) { return /^#[0-9a-f]{6}$/i.test(h) })) return
    var byStep = {}
    steps.forEach(function (k, i) { byStep[k] = raw[i] })
    steps.forEach(function (k) {
      var from = mode === 'light' && light[k] ? light[k] : k
      root.style.setProperty('--ember-' + k, byStep[from])
    })
    var meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', mode === 'light' ? '#f2f2f2' : '#121212')
  } catch {
    // storage blocked: the app applies the theme once it loads
  }
})()
