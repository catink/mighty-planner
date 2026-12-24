// A seekable scene. Playback and video capture use the same clock, including all particle motion.
export type FilmScene = { label: string; headline: string; body: string }
const tau = Math.PI * 2
const unit = (x: number) => Math.max(0, Math.min(1, x))
const ease = (x: number) => unit(x) ** 2 * (3 - 2 * unit(x))
const phase = (x: number) => x - Math.floor(x)
function rand(i: number) {
  return phase(Math.sin(i * 78.233 + 45.23) * 43758.5453)
}
function tint(a: number, b: number, f: number) {
  const channel = (n: number) => Math.round(((a >> n) & 255) * (1 - f) + ((b >> n) & 255) * f)
  return 'rgb(' + channel(16) + ',' + channel(8) + ',' + channel(0) + ')'
}

const family = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif'
function lines(ctx: CanvasRenderingContext2D, value: string, width: number, balance = false) {
  const chars = Array.from(value.replace(/\s+/g, ' ').trim())
  const size = ctx.measureText(chars.join('')).width
  const goal =
    balance && size > width
      ? Math.min(width, size / Math.ceil(size / width) + ctx.measureText('日').width * 0.75)
      : width
  const rows: string[] = []
  let row = ''
  for (const c of chars) {
    if (row && ctx.measureText(row + c).width > goal && !/[，。！？、；：,.:;!?”’》」）]/.test(c)) {
      rows.push(row.trim())
      row = ''
    }
    row += c
  }
  if (row.trim()) rows.push(row.trim())
  return rows
}

const gold = '#ffe0a0'
export function drawFilm(
  ctx: CanvasRenderingContext2D,
  scenes: FilmScene[],
  year: number,
  seconds: number,
): void {
  if (!scenes.length) return
  const duration = scenes.length * 6
  const t = Math.max(0, Math.min(duration, seconds))
  const index = Math.min(scenes.length - 1, Math.floor(t / 6)),
    local = t - index * 6
  const dawn = ease((t / duration - 0.27) / 0.72)
  const scene = scenes[index]
  ctx.save()
  ctx.setTransform(ctx.canvas.width / 720, 0, 0, ctx.canvas.height / 1280, 0, 0)
  ctx.globalAlpha = 1
  ctx.lineCap = 'round'
  function dot(x: number, y: number, r: number, color: string, opacity = 1) {
    ctx.globalAlpha = opacity
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, tau)
    ctx.fill()
  }
  function glow(x: number, y: number, r: number, start: string, end: string) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, start)
    gradient.addColorStop(1, end)
    ctx.fillStyle = gradient
    ctx.globalAlpha = 1
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  function sparkle(x: number, y: number, r: number, opacity: number) {
    ctx.beginPath()
    for (let j = 0; j < 8; j++) {
      const a = (j * tau) / 8,
        rr = j % 2 ? r * 0.24 : r
      ctx.lineTo(x + Math.cos(a) * rr * 0.72, y + Math.sin(a) * rr)
    }
    ctx.closePath()
    ctx.globalAlpha = opacity
    ctx.fillStyle = gold
    ctx.fill()
  }
  const sky = ctx.createLinearGradient(0, 0, 0, 1020)
  sky.addColorStop(0, tint(0x060e2b, 0x171c49, dawn))
  sky.addColorStop(0.47, tint(0x132750, 0x544672, dawn))
  sky.addColorStop(0.74, tint(0x265681, 0xec9074, dawn))
  sky.addColorStop(1, tint(0x7dcac8, 0xffe9ab, dawn))
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 720, 1280)
  glow(100 + Math.sin(t / 9) * 420, 155, 540, '#3a7dad4d', '#3a7dad00')
  glow(658, 536 + Math.cos(t / 5) * 80, 460, '#9051b139', '#9051b100')
  for (let i = 0; i < 185; i++) {
    const x = phase(rand(i) + t * ((i % 4) + 1) * 0.00042) * 720,
      y = rand(i + 330) * 922
    const opacity = (0.57 + 0.37 * Math.sin(t * 1.7 + i * 11)) * (1 - 0.68 * dawn)
    const f = x > 62 && x < 658 && y > 170 && y < 670 ? 0.36 : 1
    if (i % 14 === 0) sparkle(x, y, 4 + rand(i) * 5, f * opacity)
    else dot(x, y, 0.5 + rand(i + 201) * 1.45, '#ecf6ff', opacity * f)
  }
  // A small, intermittent meteor with a tapered tail.
  const flight = phase((t + 2.7) / 5.3) * 4.5
  if (flight < 1) {
    const x = 780 - flight * 630,
      y = 34 + flight * 230
    const trail = ctx.createLinearGradient(x, y, x + 208, y - 76)
    trail.addColorStop(0, '#fff5ca')
    trail.addColorStop(1, '#ffe1ad00')
    ctx.globalAlpha = Math.sin(Math.PI * flight) * 0.77
    ctx.fillStyle = trail
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + 208, y - 78)
    ctx.lineTo(x + 1, y + 3)
    ctx.fill()
    sparkle(x, y, 7, Math.sin(Math.PI * flight))
  }
  const cx = 360,
    cy = 897 - 116 * dawn + Math.sin(t / 4) * 5
  glow(cx, cy, 286, '#ffa64877', '#ffa64800')
  glow(cx, cy, 149, '#ffca72ae', '#ffca7200')
  // The celestial clock advances continuously across chapter boundaries.
  for (let ring = 0; ring < 3; ring++) {
    const r = [106, 151, 186][ring]
    const a = t * (ring === 1 ? -0.17 : 0.14) + [0.4, 2.4, 4.5][ring]
    ctx.globalAlpha = ring === 0 ? 0.55 : 0.35
    ctx.strokeStyle = gold
    ctx.lineWidth = 1.2
    ctx.setLineDash(ring === 2 ? [1, 8] : [])
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, tau)
    ctx.stroke()
    ctx.setLineDash([])
    const x = cx + Math.cos(a) * r,
      y = cy + Math.sin(a) * r
    glow(x, y, 22, '#ffd37d99', '#ffd37d00')
    sparkle(x, y, ring === 1 ? 15 : 10, 1)
    for (let j = 0; j < 36; j++) {
      const phi = a - j * 0.026 * (ring === 1 ? -1 : 1)
      dot(cx + Math.cos(phi) * r, cy + Math.sin(phi) * r, 1.8 - j * 0.04, gold, (1 - j / 36) * 0.85)
    }
  }
  const radius = 65 + dawn * 15
  const sun = ctx.createLinearGradient(cx, cy - radius, cx, cy + radius)
  sun.addColorStop(0, '#fffce7')
  sun.addColorStop(1, '#ffbc69')
  ctx.globalAlpha = 1
  ctx.fillStyle = sun
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, tau)
  ctx.fill()
  // Parallax ridges, each drifting at a different speed.
  for (let k = 0; k < 4; k++) {
    const ridge = ctx.createLinearGradient(0, 790 + k * 46, 0, 1050)
    ridge.addColorStop(
      0,
      tint(
        [0x4f849e, 0x2e5682, 0x1b355f, 0x101c37][k],
        [0xd67473, 0x994f69, 0x482f55, 0x201937][k],
        dawn,
      ),
    )
    ridge.addColorStop(
      1,
      tint(
        [0x87b2ba, 0x678da4, 0x35537a, 0x172947][k],
        [0xffdca9, 0xfbaf8b, 0x95617c, 0x392746][k],
        dawn,
      ),
    )
    ctx.fillStyle = ridge
    ctx.beginPath()
    ctx.moveTo(0, 1051)
    for (let x = 0; x <= 720; x += 4) {
      const u = x + t * (k + 1) * 1.35 + 200 * k
      const y =
        942 +
        k * 36 -
        Math.abs(x - 360) * 0.39 +
        Math.sin(u * 0.013) * 34 +
        Math.cos(u * 0.042) * 9 +
        Math.sin(u * 0.13) * 2.8
      ctx.lineTo(x, Math.min(1049, y))
    }
    ctx.lineTo(720, 1051)
    ctx.closePath()
    ctx.fill()
  }
  const sea = ctx.createLinearGradient(0, 1049, 0, 1280)
  sea.addColorStop(0, tint(0x5888a6, 0xffc197, dawn))
  sea.addColorStop(0.41, tint(0x223958, 0x71486a, dawn))
  sea.addColorStop(1, '#0a132c')
  ctx.fillStyle = sea
  ctx.fillRect(0, 1049, 720, 231)
  for (let i = 0; i < 210; i++) {
    const z = rand(i + 19),
      light = i % 2 === 0
    const x = 360 + (light ? 70 + z * 190 : 730) * (rand(i + 133) - 0.5) + Math.sin(i + t * 1.8) * 9
    ctx.globalAlpha = (0.44 + 0.25 * Math.sin(i + t * 2)) * (1 - z)
    ctx.fillStyle = light ? '#ffe9bc' : '#14213f'
    ctx.fillRect(x, 1050 + z * 195, rand(i) * 34 + 3, 1 + z * 2)
  }
  // Foreground pines and the two banks of the lake.
  ctx.fillStyle = '#0c162f'
  ctx.globalAlpha = 1
  for (const side of [1, -1]) {
    ctx.save()
    if (side < 0) {
      ctx.translate(720, 0)
      ctx.scale(-1, 1)
    }
    ctx.beginPath()
    ctx.moveTo(0, 980)
    ctx.quadraticCurveTo(118, 1090, 251, 1110)
    ctx.lineTo(0, 1130)
    ctx.fill()
    for (let i = 0; i < 32; i++) {
      const x = rand(i + 27 * side) * 201
      const y = 983 + x * 0.85 - 0.001 * x * x
      const h = (215 - x) * (0.19 + 0.46 * rand(55 + i * side))
      for (let layer = 0; layer < 4; layer++) {
        const w = h * (0.06 + 0.034 * layer),
          base = y - h * (0.6 - 0.21 * layer)
        ctx.beginPath()
        ctx.moveTo(x - w, base)
        ctx.lineTo(x, base - h * 0.46)
        ctx.lineTo(x + w, base)
        ctx.fill()
      }
    }
    ctx.restore()
  }
  // Keep measured text within the middle 84% even for long unbroken Latin titles.
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const face = (size: number, weight = 500) => {
    ctx.font = weight + ' ' + size + 'px ' + family
  }
  face(24, 600)
  ctx.fillStyle = '#fff0cf'
  ctx.fillText(year + '    /    年度回望', 360, 93)
  sparkle(187, 92, 8, 0.94)
  sparkle(533, 92, 8, 0.94)
  const fadeOut = index === scenes.length - 1 ? 1 : ease((6 - local) / 0.35)
  function reveal(delay: number) {
    const u = index === 0 ? 0.84 + 0.16 * ease(local / 0.4) : ease((local - delay) / 0.45)
    ctx.globalAlpha = u * fadeOut
    return 26 * (1 - u) - 12 * (1 - fadeOut)
  }
  face(28, 600)
  ctx.fillStyle = gold
  ctx.fillText(scene.label, 360, 218 + reveal(0), 592)
  face(59, 700)
  const heading = lines(ctx, scene.headline, 592, true)
  ctx.fillStyle = '#fffdf6'
  const headingY = 337 - (heading.length - 1) * 39 + reveal(0.07)
  heading.forEach((line, i) => ctx.fillText(line, 360, headingY + i * 78, 610))
  face(34, 500)
  const body = scene.body.split('\n').flatMap((part) => lines(ctx, part, 582, true))
  ctx.fillStyle = '#f1f5ff'
  const bodyY = headingY + (heading.length - 1) * 78 + 79 + reveal(0.21)
  body.forEach((line, i) => ctx.fillText(line, 360, bodyY + i * 54, 611))
  ctx.globalAlpha = 1
  face(22)
  ctx.fillStyle = '#fff4da'
  ctx.fillText('无敌计划大王', 360, 1208)
  const n = scenes.length,
    w = (420 - (n - 1) * 10) / n
  for (let i = 0; i < n; i++) {
    const x = 150 + i * (w + 10)
    ctx.fillStyle = '#ffffff40'
    ctx.fillRect(x, 1160, w, 4)
    ctx.fillStyle = gold
    ctx.fillRect(x, 1160, w * unit(t / 6 - i), 4)
  }
  ctx.restore()
}
