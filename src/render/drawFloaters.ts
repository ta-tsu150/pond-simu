import type { Bubble, Leaf, LeafColor, LilyPad } from '../game/floaters'

/** 睡蓮の葉の緑（tone で少しずつ変える） */
const PAD_GREENS = [
  ['#4f8a3c', '#2f6129'],
  ['#5c9442', '#36692c'],
  ['#3f7a3a', '#285223'],
] as const

const LEAF_FILL: Record<LeafColor, string> = {
  red: '#b8402a',
  orange: '#c9702a',
  yellow: '#c9a43a',
}

/** 水面に浮くものの影。池の底に、右下へずれて落ちる */
export function drawFloaterShadows(ctx: CanvasRenderingContext2D, pads: LilyPad[], leaves: Leaf[]): void {
  ctx.fillStyle = 'rgba(4, 20, 26, 0.2)'
  for (const pad of pads) {
    const away = pad.radius * 0.35
    ctx.beginPath()
    padPath(ctx, pad.x + away * 0.6, pad.y + away, pad.radius, pad.angle)
    ctx.fill()
  }
  for (const leaf of leaves) {
    const away = leaf.length * 0.5
    ctx.save()
    ctx.translate(leaf.x + away * 0.6, leaf.y + away)
    ctx.rotate(leaf.angle)
    leafPath(ctx, leaf.length)
    ctx.fill()
    ctx.restore()
  }
}

/** 切れ込みのある丸い葉の形 */
function padPath(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, angle: number): void {
  const notch = 0.22
  ctx.moveTo(x, y)
  ctx.arc(x, y, radius, angle + notch, angle + Math.PI * 2 - notch)
  ctx.closePath()
}

/** 睡蓮の葉は形が変わらないので、一度描いた絵を回して貼る */
const padImages = new WeakMap<LilyPad, { canvas: HTMLCanvasElement; pixelRatio: number }>()

export function drawLilyPad(ctx: CanvasRenderingContext2D, pad: LilyPad, pixelRatio: number): void {
  let image = padImages.get(pad)
  const size = Math.ceil(pad.radius * 2.2)
  if (!image || image.pixelRatio !== pixelRatio) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(size * pixelRatio)
    canvas.height = canvas.width
    const pctx = canvas.getContext('2d')
    if (!pctx) return
    pctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    paintLilyPad(pctx, { ...pad, x: size / 2, y: size / 2, angle: 0 })
    image = { canvas, pixelRatio }
    padImages.set(pad, image)
  }
  ctx.save()
  ctx.translate(pad.x, pad.y)
  ctx.rotate(pad.angle)
  ctx.drawImage(image.canvas, -size / 2, -size / 2, size, size)
  ctx.restore()
}

function paintLilyPad(ctx: CanvasRenderingContext2D, pad: LilyPad): void {
  const [light, dark] = PAD_GREENS[Math.floor(pad.tone * PAD_GREENS.length)] ?? PAD_GREENS[0]
  const shade = ctx.createRadialGradient(
    pad.x - pad.radius * 0.3,
    pad.y - pad.radius * 0.3,
    pad.radius * 0.1,
    pad.x,
    pad.y,
    pad.radius,
  )
  shade.addColorStop(0, light)
  shade.addColorStop(1, dark)
  ctx.fillStyle = shade
  ctx.beginPath()
  padPath(ctx, pad.x, pad.y, pad.radius, pad.angle)
  ctx.fill()

  // 縁は少し反って明るい
  ctx.strokeStyle = 'rgba(190, 220, 140, 0.35)'
  ctx.lineWidth = Math.max(1, pad.radius * 0.05)
  ctx.beginPath()
  ctx.arc(pad.x, pad.y, pad.radius * 0.97, pad.angle + 0.26, pad.angle + Math.PI * 2 - 0.26)
  ctx.stroke()

  // 葉脈。真ん中から放射状に。葉の形で切り抜いて、外へはみ出さないようにする
  ctx.save()
  ctx.beginPath()
  padPath(ctx, pad.x, pad.y, pad.radius, pad.angle)
  ctx.clip()
  ctx.strokeStyle = 'rgba(20, 50, 20, 0.22)'
  ctx.lineWidth = Math.max(0.6, pad.radius * 0.018)
  ctx.beginPath()
  for (let k = 1; k < 14; k++) {
    const a = pad.angle + 0.22 + ((Math.PI * 2 - 0.44) * k) / 14
    ctx.moveTo(pad.x, pad.y)
    ctx.lineTo(pad.x + Math.cos(a) * pad.radius * 0.9, pad.y + Math.sin(a) * pad.radius * 0.9)
  }
  ctx.stroke()
  ctx.restore()

  // 水面のつや
  ctx.fillStyle = 'rgba(255, 255, 240, 0.12)'
  ctx.beginPath()
  ctx.ellipse(pad.x - pad.radius * 0.35, pad.y - pad.radius * 0.35, pad.radius * 0.35, pad.radius * 0.18, -0.7, 0, Math.PI * 2)
  ctx.fill()

  if (pad.flower) drawFlower(ctx, pad)
}

/** 睡蓮の花。葉のそばに咲く。花びらを2重に並べ、真ん中は黄色 */
function drawFlower(ctx: CanvasRenderingContext2D, pad: LilyPad): void {
  const size = pad.radius * 0.42
  const x = pad.x + Math.cos(pad.angle + Math.PI) * pad.radius * 0.35
  const y = pad.y + Math.sin(pad.angle + Math.PI) * pad.radius * 0.35
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(pad.angle)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)'
  ctx.beginPath()
  ctx.arc(size * 0.12, size * 0.18, size * 0.95, 0, Math.PI * 2)
  ctx.fill()
  const petals = [
    [10, 1, 0.3, '#f4c6d4', 0],
    [8, 0.72, 0.26, '#fbe3ea', 0.3],
  ] as const
  const petal = (k: number, count: number, reach: number, width: number, offset: number) => {
    const a = (Math.PI * 2 * k) / count + offset
    ctx.ellipse(Math.cos(a) * size * reach * 0.5, Math.sin(a) * size * reach * 0.5, size * reach * 0.5, size * width, a, 0, Math.PI * 2)
  }
  for (const [count, reach, width, color, offset] of petals) {
    ctx.fillStyle = color
    for (let k = 0; k < count; k++) {
      ctx.beginPath()
      petal(k, count, reach, width, offset)
      ctx.fill()
    }
  }
  // 外側の花びらのすじ。花びら1枚ずつの真ん中に、その花びらの中だけ引く
  const [outerCount, outerReach, outerWidth, , outerOffset] = petals[0]
  ctx.strokeStyle = 'rgba(160, 80, 110, 0.25)'
  ctx.lineWidth = Math.max(0.5, size * 0.02)
  for (let k = 0; k < outerCount; k++) {
    ctx.save()
    ctx.beginPath()
    petal(k, outerCount, outerReach, outerWidth, outerOffset)
    ctx.clip()
    const a = (Math.PI * 2 * k) / outerCount + outerOffset
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(Math.cos(a) * size * 0.9, Math.sin(a) * size * 0.9)
    ctx.stroke()
    ctx.restore()
  }
  ctx.fillStyle = '#f2c84b'
  ctx.beginPath()
  ctx.arc(0, 0, size * 0.22, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#d99a2b'
  for (let k = 0; k < 7; k++) {
    const a = (Math.PI * 2 * k) / 7
    ctx.beginPath()
    ctx.arc(Math.cos(a) * size * 0.12, Math.sin(a) * size * 0.12, size * 0.035, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

/** 葉の形（長さ length、原点が真ん中、x の向きに伸びる） */
function leafPath(ctx: CanvasRenderingContext2D, length: number): void {
  const half = length / 2
  const width = length * 0.28
  ctx.beginPath()
  ctx.moveTo(-half, 0)
  ctx.bezierCurveTo(-half * 0.4, -width * 1.2, half * 0.5, -width * 0.9, half, 0)
  ctx.bezierCurveTo(half * 0.5, width * 0.9, -half * 0.4, width * 1.2, -half, 0)
  ctx.closePath()
}

export function drawLeaf(ctx: CanvasRenderingContext2D, leaf: Leaf): void {
  ctx.save()
  ctx.translate(leaf.x, leaf.y)
  ctx.rotate(leaf.angle)
  ctx.fillStyle = LEAF_FILL[leaf.color]
  leafPath(ctx, leaf.length)
  ctx.fill()
  // 葉の付け根側を少し暗く
  const shade = ctx.createLinearGradient(-leaf.length / 2, 0, leaf.length / 2, 0)
  shade.addColorStop(0, 'rgba(60, 20, 10, 0.25)')
  shade.addColorStop(1, 'rgba(255, 230, 160, 0.1)')
  ctx.fillStyle = shade
  ctx.fill()
  // 葉脈。葉の形で切り抜いて、縁から外へはみ出さないようにする
  ctx.clip()
  ctx.strokeStyle = 'rgba(70, 30, 10, 0.45)'
  ctx.lineWidth = Math.max(0.6, leaf.length * 0.025)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-leaf.length * 0.5, 0)
  ctx.lineTo(leaf.length * 0.42, 0)
  for (const t of [-0.25, 0, 0.22]) {
    const at = leaf.length * t
    // 先のほうほど葉が細いので、脇の葉脈も短くする
    const reach = leaf.length * (0.12 - t * 0.08)
    ctx.moveTo(at, 0)
    ctx.lineTo(at + reach, -reach * 0.9)
    ctx.moveTo(at, 0)
    ctx.lineTo(at + reach, reach * 0.9)
  }
  ctx.stroke()
  ctx.restore()
}

/** 泡。ふちが光る透明な玉で、消える直前にふくらんではじける */
export function drawBubble(ctx: CanvasRenderingContext2D, bubble: Bubble): void {
  const t = bubble.age / bubble.life
  const pop = t > 0.85 ? (t - 0.85) / 0.15 : 0
  const radius = bubble.radius * (0.7 + t * 0.4 + pop * 0.6)
  ctx.strokeStyle = `rgba(230, 250, 245, ${0.55 * (1 - pop)})`
  ctx.lineWidth = 0.8
  ctx.beginPath()
  ctx.arc(bubble.x, bubble.y, radius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = `rgba(255, 255, 255, ${0.6 * (1 - pop)})`
  ctx.beginPath()
  ctx.arc(bubble.x - radius * 0.35, bubble.y - radius * 0.35, Math.max(0.5, radius * 0.28), 0, Math.PI * 2)
  ctx.fill()
}
