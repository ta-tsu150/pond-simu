import type { Fish } from '../game/fish'
import type { Point } from '../game/geometry'

interface BodyShape {
  /** くねらせたあとの背骨 */
  center: Point[]
  /** 各点での横向きの単位ベクトル */
  normal: Point[]
  /** 各点での体の半幅 */
  width: number[]
  /** 鼻先 */
  nose: Point
}

/** 鯉を上から見た形で描く。影 → ひれ → 体 → 模様 → 目・口 の順に重ねる */
export function drawFish(ctx: CanvasRenderingContext2D, fish: Fish): void {
  const shape = bodyShape(fish)
  const { pattern } = fish

  // 影。水底に落ちる影なので、少しずらして薄く
  ctx.save()
  ctx.translate(fish.length * 0.05, fish.length * 0.08)
  ctx.fillStyle = 'rgba(4, 20, 26, 0.28)'
  traceBody(ctx, shape)
  ctx.fill()
  ctx.restore()

  drawFins(ctx, fish, shape, pattern.fin)

  ctx.fillStyle = pattern.body
  traceBody(ctx, shape)
  ctx.fill()

  ctx.save()
  traceBody(ctx, shape)
  ctx.clip()
  for (const spot of pattern.spots) {
    const at = pointOnBody(shape, spot.u, spot.v)
    ctx.fillStyle = spot.color
    ctx.beginPath()
    ctx.arc(at.x, at.y, spot.r * fish.length, 0, Math.PI * 2)
    ctx.fill()
  }
  // 背中の光。黄金は強く光らせる
  ctx.strokeStyle = pattern.sheen ? 'rgba(255, 246, 214, 0.55)' : 'rgba(255, 255, 255, 0.14)'
  ctx.lineWidth = fish.length * 0.035
  ctx.lineCap = 'round'
  ctx.beginPath()
  shape.center.slice(1, -3).forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
  ctx.stroke()
  ctx.restore()

  // 輪郭をうっすら暗くして、丸みを出す
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)'
  ctx.lineWidth = 1
  traceBody(ctx, shape)
  ctx.stroke()

  drawFace(ctx, fish, shape)
}

function bodyShape(fish: Fish): BodyShape {
  const { spine } = fish
  const last = spine.length - 1
  // 速く泳ぐほど大きくくねる
  const effort = Math.min(1, fish.speed / (fish.length * 1.15))
  const sway = fish.length * 0.045 * (0.45 + effort * 0.9)

  const center: Point[] = []
  const normal: Point[] = []
  const width: number[] = []
  spine.forEach((point, i) => {
    const ahead = spine[Math.max(0, i - 1)] ?? point
    const behind = spine[Math.min(last, i + 1)] ?? point
    const dx = ahead.x - behind.x
    const dy = ahead.y - behind.y
    const size = Math.hypot(dx, dy) || 1
    const side = { x: -dy / size, y: dx / size }
    const t = i / last
    const wave = Math.sin(fish.swimPhase - i * 0.6) * sway * t ** 1.4
    center.push({ x: point.x + side.x * wave, y: point.y + side.y * wave })
    normal.push(side)
    width.push(fish.length * 0.115 * bodyProfile(t))
  })

  const head = center[0] ?? { x: fish.x, y: fish.y }
  const nose = {
    x: head.x + Math.cos(fish.heading) * (width[0] ?? 0) * 0.9,
    y: head.y + Math.sin(fish.heading) * (width[0] ?? 0) * 0.9,
  }
  return { center, normal, width, nose }
}

/** 頭から尾の付け根までの体の太さ（いちばん太いところを1）。鯉は頭の少し後ろがいちばん太い */
function bodyProfile(t: number): number {
  if (t < 0.3) return 0.62 + 0.38 * Math.sin((t / 0.3) * (Math.PI / 2))
  return 0.14 + 0.86 * Math.cos(((t - 0.3) / 0.7) * (Math.PI / 2))
}

function side(shape: BodyShape, sign: 1 | -1): Point[] {
  return shape.center.map((p, i) => ({
    x: p.x + (shape.normal[i]?.x ?? 0) * (shape.width[i] ?? 0) * sign,
    y: p.y + (shape.normal[i]?.y ?? 0) * (shape.width[i] ?? 0) * sign,
  }))
}

/** 体の輪郭のパスを作る。点の中点を通る2次曲線でつないで、角を出さない */
function traceBody(ctx: CanvasRenderingContext2D, shape: BodyShape): void {
  const left = side(shape, 1)
  const right = side(shape, -1).reverse()
  const outline = [...left, ...right]
  const first = outline[0]
  if (!first) return
  ctx.beginPath()
  ctx.moveTo(first.x, first.y)
  for (let i = 1; i < outline.length - 1; i++) {
    const p = outline[i]
    const q = outline[i + 1]
    if (!p || !q) continue
    ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2)
  }
  const end = outline[outline.length - 1]
  if (end) ctx.lineTo(end.x, end.y)
  // 頭は鼻先を通る丸みで閉じる
  ctx.quadraticCurveTo(shape.nose.x, shape.nose.y, first.x, first.y)
  ctx.closePath()
}

/** 模様の位置（u：頭→尾、v：体の幅の中の左右）を、いまの体の上の座標にする */
function pointOnBody(shape: BodyShape, u: number, v: number): Point {
  const last = shape.center.length - 1
  const at = Math.min(Math.max(u, 0), 1) * last
  const i = Math.min(Math.floor(at), last - 1)
  const f = at - i
  const mix = (a: number, b: number) => a + (b - a) * f
  const c0 = shape.center[i]
  const c1 = shape.center[i + 1]
  const n0 = shape.normal[i]
  const n1 = shape.normal[i + 1]
  if (!c0 || !c1 || !n0 || !n1) return { x: 0, y: 0 }
  const w = mix(shape.width[i] ?? 0, shape.width[i + 1] ?? 0)
  return {
    x: mix(c0.x, c1.x) + mix(n0.x, n1.x) * w * v,
    y: mix(c0.y, c1.y) + mix(n0.y, n1.y) * w * v,
  }
}

/** 胸びれ2枚と尾びれ。半透明にして、水の中で透ける感じを出す */
function drawFins(ctx: CanvasRenderingContext2D, fish: Fish, shape: BodyShape, color: string): void {
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.fillStyle = color
  const back = fish.heading + Math.PI
  const flap = Math.sin(fish.swimPhase * 0.5) * 0.25

  for (const sign of [1, -1] as const) {
    const base = pointOnBody(shape, 0.22, 0.75 * sign)
    const angle = back - sign * (0.9 + flap)
    fin(ctx, base, angle, fish.length * 0.13, fish.length * 0.05)
  }

  const last = shape.center.length - 1
  const tail = shape.center[last]
  const beforeTail = shape.center[last - 1]
  if (tail && beforeTail) {
    const tailAngle = Math.atan2(tail.y - beforeTail.y, tail.x - beforeTail.x)
    const swing = Math.sin(fish.swimPhase - last * 0.6) * 0.3
    for (const sign of [1, -1] as const) {
      fin(ctx, tail, tailAngle + sign * 0.38 + swing, fish.length * 0.17, fish.length * 0.055)
    }
  }
  ctx.restore()
}

/** 付け根から angle の向きに伸びる楕円のひれ */
function fin(ctx: CanvasRenderingContext2D, base: Point, angle: number, length: number, breadth: number): void {
  ctx.beginPath()
  ctx.ellipse(
    base.x + Math.cos(angle) * length * 0.5,
    base.y + Math.sin(angle) * length * 0.5,
    length * 0.5,
    breadth,
    angle,
    0,
    Math.PI * 2,
  )
  ctx.fill()
}

/** 目と、食べたときにぱくぱくする口 */
function drawFace(ctx: CanvasRenderingContext2D, fish: Fish, shape: BodyShape): void {
  ctx.fillStyle = '#191615'
  for (const sign of [1, -1] as const) {
    const eye = pointOnBody(shape, 0.06, 0.62 * sign)
    ctx.beginPath()
    ctx.arc(eye.x, eye.y, Math.max(1.2, fish.length * 0.012), 0, Math.PI * 2)
    ctx.fill()
  }

  if (fish.gulp > 0) {
    // 1回食べると3回ぱくぱくする
    const open = Math.max(0, Math.sin(fish.gulp * Math.PI * 3))
    ctx.fillStyle = 'rgba(40, 18, 16, 0.85)'
    ctx.beginPath()
    ctx.arc(shape.nose.x, shape.nose.y, fish.length * 0.032 * open, 0, Math.PI * 2)
    ctx.fill()
  }
}
