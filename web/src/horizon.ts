// Draw the same mountain contours at two times of day. The scroll transition
// only composites the two canvases, so trees and water never need a frame loop.
export function paintHorizon(canvas: HTMLCanvasElement | OffscreenCanvas, day: boolean,
  width: number, height: number, scale: number) {
  const w = (canvas.width = Math.ceil(width * scale))
  const h = (canvas.height = Math.ceil(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas context unavailable')
  if (!h || !w) return
  let seed = 43023
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  const colors = day
    ? ['#91b9ee', '#bcd7ff', '#ffe5d2', '#ffc9a2', '#b3b7ec', '#6659a4']
    : ['#100e32', '#282157', '#69529f', '#f59a89', '#8e6da2', '#211e52']
  ;[0, 0.32, 0.55, 0.73, 0.81, 1].forEach((y, i) => sky.addColorStop(y, colors[i]))
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
  const sx = w * (w < h ? 0.84 : 0.55),
    water = 0.814 * h
  const glow = (x: number, y: number, radius: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius)
    g.addColorStop(0, color)
    g.addColorStop(1, 'transparent')
    ctx.fillStyle = g
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
  }
  glow(sx, 0.75 * h, h * 0.54, day ? '#fff7d1' : '#ff9879ce')
  glow(w * 0.9, 0.32 * h, h * 0.48, day ? '#ffffff44' : '#9567ff55')
  for (let i = 0; i < (w * h) / 3200; i++) {
    const x = rand() * w,
      y = rand() * h * 0.65,
      r = (0.25 + rand() ** 4 * 1.05) * scale
    ctx.globalAlpha = day ? 0 : (0.18 + rand() * 0.72) * (1 - y / h)
    ctx.fillStyle = '#fff7ff'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    if (i % 22 === 0) {
      glow(x, y, 12 * scale, '#d5baff77')
      ctx.fillStyle = '#fff'
      ctx.fillRect(x - r * 0.3, y - r * 5, 0.6 * r, 10 * r)
      ctx.fillRect(x - r * 4, y - r * 0.3, 8 * r, 0.6 * r)
    }
  }
  ctx.globalAlpha = 1
  // Thin bands of high cloud lit along their lower edges.
  for (let i = 0; i < 95; i++) {
    const x = rand() * w,
      y = (0.46 + rand() * 0.31) * h
    const length = rand() * 0.18 * w
    ctx.fillStyle = day ? '#fff8ee42' : '#ffc0b523'
    ctx.beginPath()
    ctx.moveTo(x - length, y)
    ctx.quadraticCurveTo(x, y - h * rand() * 0.012, x + length, y - h * 0.005)
    ctx.lineTo(x + length * 0.15, y + h * 0.002)
    ctx.fill()
  }
  // A reflecting lake recedes to the valley.
  ctx.fillStyle = day ? '#a8bde6' : '#625484'
  ctx.fillRect(0, water, w, h - water)
  for (let i = 0; i < 2300; i++) {
    const x = rand() * w,
      y = rand(),
      len = (1 + rand() * y * 32) * scale
    ctx.globalAlpha = rand() * 0.45
    ctx.fillStyle = Math.abs(x - sx) < (0.015 + 0.075 * rand()) * w ? '#ffd4a1' : '#c8c6fb'
    ctx.fillRect(x, water + (h - water) * y, len, scale * 0.9)
  }
  ctx.globalAlpha = 1
  const ridges = day
    ? ['#c99fb0', '#ad91b0', '#8881b5', '#706ca5', '#565988', '#333759']
    : ['#ab638a', '#815084', '#574071', '#392d61', '#221e4a', '#110f31']
  // Midpoint displacement gives each skyline its own irregular silhouette.
  const pine = (x: number, y: number, size: number) => {
    ctx.beginPath()
    ctx.moveTo(x, y - size)
    for (let j = 1; j <= 7; j++) {
      const f = j / 7
      ctx.lineTo(x - size * f * (0.12 + rand() * 0.13), y - size * (1 - f))
      ctx.lineTo(x - size * f * 0.06, y - size * (1 - f + 0.052))
    }
    ctx.lineTo(x, y + size * 0.12)
    for (let j = 7; j > 0; j--) {
      const f = j / 7
      ctx.lineTo(x + size * f * (0.12 + rand() * 0.13), y - size * (1 - f))
      ctx.lineTo(x + size * f * 0.06, y - size * (1 - f + 0.052))
    }
    ctx.fill()
  }
  ridges.forEach((color, i) => {
    const profile = new Float32Array(w + 1)
    const valley = [0.55, 0.64, 0.51, 0.68, 0.54, 0.58][i]
    const power = [0.41, 0.47, 0.36, 0.42, 0.35, 0.4][i]
    for (let x = 0; x <= w; x++) profile[x] = h * (0.779 + i * 0.048 - power * Math.abs(x / w - valley))
    const refine = (a: number, b: number, amp: number) => {
      if (b - a < 2) return
      const mid = (a + b) >> 1
      profile[mid] = (profile[a] + profile[b]) / 2 + (rand() - 0.5) * amp
      refine(a, mid, amp * 0.565)
      refine(mid, b, amp * 0.565)
    }
    const centre = Math.round(valley * w)
    refine(0, centre, (0.18 - i * 0.018) * h)
    refine(centre, w, (0.25 - i * 0.018) * h)
    ctx.fillStyle = color
    const base = water + Math.max(0, i - 1) * 0.026 * h
    for (let x = 0; x < w; x++) {
      const y = profile[x]
      if (y >= base && i < 5) continue
      ctx.fillRect(x, y, 1, (i === 5 ? h : base) - y + 1)
      if (i >= 3 && x % Math.max(2, Math.floor(scale * i * 0.68)) === 0) {
        const size = scale * [0, 0, 0, 6, 18, 48][i] * (0.27 + rand() ** 2) * (1 + Math.abs(x / w - 0.5))
        pine(x, y, size)
      }
    }
  })
  // Fine grain keeps the large gradients from banding on low-depth screens.
  const grain = ctx.createImageData(160, 160)
  for (let i = 0; i < grain.data.length; i += 4) {
    const c = rand() > 0.5 ? 255 : 0
    grain.data.set([c, c, c, rand() * 10], i)
  }
  const tile = typeof document === 'undefined' ? new OffscreenCanvas(160, 160) : document.createElement('canvas')
  tile.width = tile.height = 160
  tile.getContext('2d')?.putImageData(grain, 0, 0)
  ctx.fillStyle = ctx.createPattern(tile, 'repeat') || 'transparent'
  ctx.fillRect(0, 0, w, h)
}
