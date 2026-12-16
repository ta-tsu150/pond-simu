import type { Fish } from '../game/fish'
import type { Point } from '../game/geometry'
import type { KoiVariety } from '../game/koiPattern'

interface BodyShape {
  /** 背骨 */
  center: Point[]
  /** 各点での横向きの単位ベクトル */
  normal: Point[]
  /** 各点での体の半幅 */
  width: number[]
  /** 頭の向き（ラジアン）。泳ぐ向きより、尾の振りの反動で少し左右に揺れる */
  headAngle: number
  /** 鼻先。口を突き出すと前に出る */
  nose: Point
}

/** 口のまわり（唇）の色。上から見て、口を突き出したときに見える */
const LIP: Record<KoiVariety, string> = {
  kohaku: '#efc3b4',
  taisho: '#efc3b4',
  showa: '#d8a99a',
  ogon: '#f2d38a',
}

/** 深い水の色。深いところの魚は、この色に沈んで見える */
const DEEP_WATER = '23, 72, 82'

/** 魚ごとの下書き用キャンバス。魚を一度ここに描いてから、深さに応じて水の色をかぶせて池に貼る */
const layers = new WeakMap<Fish, HTMLCanvasElement>()

/** 深さで変わる見た目。水面に近いほど大きく（カメラに近い）、深いほど小さく、水の色に沈む */
function depthLook(fish: Fish): { scale: number; tint: number } {
  return { scale: 1.05 - fish.depth * 0.13, tint: fish.depth * 0.5 }
}

/** 体の真ん中あたり。深さで大きさを変えるときの中心 */
function middle(fish: Fish): Point {
  return fish.spine[Math.floor(fish.spine.length / 2)] ?? { x: fish.x, y: fish.y }
}

/**
 * 池の底に落ちる影。光は左上から差すので右下にずれる。
 * 水面に近い魚ほど底から遠いので、影は大きくずれて薄くなる。深い魚の影は近くて濃い
 */
export function drawFishShadow(ctx: CanvasRenderingContext2D, fish: Fish): void {
  const shape = bodyShape(fish)
  const { scale } = depthLook(fish)
  const center = middle(fish)
  const away = fish.length * (0.04 + (1 - fish.depth) * 0.16)
  ctx.save()
  ctx.translate(center.x + away * 0.6, center.y + away)
  ctx.scale(scale, scale)
  ctx.translate(-center.x, -center.y)
  ctx.fillStyle = `rgba(4, 20, 26, ${0.12 + fish.depth * 0.16})`
  traceBody(ctx, shape)
  ctx.fill()
  traceTail(ctx, fish, shape)
  ctx.fill()
  ctx.restore()
}

export interface WaterLook {
  pixelRatio: number
  /** 池の時刻。ゆらぎに使う */
  time: number
  /** 水越しに見える姿を、水面の揺れでゆらがせるか */
  wobble: boolean
}

/** 水越しに見た姿を横に細切れにして、切れごとに左右へずらす数 */
const WOBBLE_STRIPS = 14

/** 深さに合わせて、水の色に沈めて描く。深い魚ほど、水面の揺れで姿がゆらいで見える */
export function drawFishInWater(ctx: CanvasRenderingContext2D, fish: Fish, look: WaterLook): void {
  const { pixelRatio } = look
  const { scale, tint } = depthLook(fish)
  const center = middle(fish)
  // 体長の 2.2 倍の四角に、尾びれ・胸びれまで収まる
  const size = Math.ceil(fish.length * 2.2)
  let layer = layers.get(fish)
  if (!layer) {
    layer = document.createElement('canvas')
    layers.set(fish, layer)
  }
  const pixels = Math.ceil(size * pixelRatio)
  if (layer.width !== pixels) {
    layer.width = pixels
    layer.height = pixels
  }
  const lctx = layer.getContext('2d')
  if (!lctx) return
  lctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  lctx.clearRect(0, 0, size, size)
  lctx.translate(size / 2 - center.x, size / 2 - center.y)
  drawFish(lctx, fish)
  lctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  lctx.globalCompositeOperation = 'source-atop'
  lctx.fillStyle = `rgba(${DEEP_WATER}, ${tint})`
  lctx.fillRect(0, 0, size, size)
  lctx.globalCompositeOperation = 'source-over'

  ctx.save()
  ctx.translate(center.x, center.y)
  ctx.scale(scale, scale)
  ctx.globalAlpha = 1 - fish.depth * 0.18
  const amplitude = look.wobble ? 0.4 + fish.depth * 1.8 : 0
  if (amplitude === 0) {
    ctx.drawImage(layer, -size / 2, -size / 2, size, size)
  } else {
    const strip = size / WOBBLE_STRIPS
    for (let k = 0; k < WOBBLE_STRIPS; k++) {
      const top = k * strip
      const shift = Math.sin((center.y + top) * 0.05 + look.time * 1.9) * amplitude
      // 切れ目が見えないよう、少し重ねる。元の絵の外を指すと何も描かない端末（古い Safari）があるので、はみ出さない
      const from = Math.floor(top * pixelRatio)
      const rows = Math.min(pixels - from, Math.ceil(strip * pixelRatio) + 1)
      if (rows <= 0) continue
      ctx.drawImage(layer, 0, from, pixels, rows, -size / 2 + shift, -size / 2 + from / pixelRatio, size, rows / pixelRatio)
    }
  }
  ctx.restore()
}

/** 鯉を上から見た形で描く。腹びれ・胸びれ → 尾びれ → 体 → 背びれ → 頭（えらぶた・目・ひげ・口）の順に重ねる */
export function drawFish(ctx: CanvasRenderingContext2D, fish: Fish): void {
  const shape = bodyShape(fish)
  const { pattern } = fish

  drawLowerFins(ctx, fish, shape, pattern.fin)
  drawTail(ctx, fish, shape, pattern.fin)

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
  // 縁を暗くして、体の丸みを出す
  ctx.strokeStyle = 'rgba(10, 20, 24, 0.16)'
  ctx.lineWidth = fish.length * 0.07
  traceBody(ctx, shape)
  ctx.stroke()
  // 背中の光。黄金は強く光らせる
  ctx.strokeStyle = pattern.sheen ? 'rgba(255, 246, 214, 0.55)' : 'rgba(255, 255, 255, 0.13)'
  ctx.lineWidth = fish.length * 0.035
  ctx.lineCap = 'round'
  strokeAlong(ctx, shape, 0.1, 0.7, 0)
  ctx.restore()

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)'
  ctx.lineWidth = 1
  traceBody(ctx, shape)
  ctx.stroke()

  drawDorsalFin(ctx, fish, shape, pattern.fin)
  drawHead(ctx, fish, shape)
}

function bodyShape(fish: Fish): BodyShape {
  const { spine } = fish
  const last = spine.length - 1
  // 食べた直後は、口から吸った水をえらから出すので、えらぶたのあたりがふくらむ
  const flare = Math.sin(fish.gulp * Math.PI) * 0.09
  // 口を開けるときは頭を水面へ持ち上げるので、頭が少し大きく見える
  const lift = fish.mouth * 0.06

  const center: Point[] = []
  const normal: Point[] = []
  const width: number[] = []
  spine.forEach((point, i) => {
    const ahead = spine[Math.max(0, i - 1)] ?? point
    const behind = spine[Math.min(last, i + 1)] ?? point
    const dx = ahead.x - behind.x
    const dy = ahead.y - behind.y
    const size = Math.hypot(dx, dy) || 1
    const t = i / last
    const head = Math.max(0, 1 - t / 0.3)
    const gill = Math.exp(-(((t - 0.18) / 0.08) ** 2))
    center.push(point)
    normal.push({ x: -dy / size, y: dx / size })
    width.push(fish.length * 0.115 * bodyProfile(t) * (1 + lift * head + flare * gill))
  })

  const first = spine[0] ?? { x: fish.x, y: fish.y }
  const second = spine[1] ?? first
  const headAngle = Math.atan2(first.y - second.y, first.x - second.x)
  const reach = (width[0] ?? 0) * 0.85 + fish.length * 0.025 * fish.mouth
  const nose = { x: first.x + Math.cos(headAngle) * reach, y: first.y + Math.sin(headAngle) * reach }
  return { center, normal, width, headAngle, nose }
}

/** 頭から尾の付け根までの体の太さ（いちばん太いところを1）。鯉は頭の少し後ろがいちばん太く、尾の付け根で細くくびれる */
function bodyProfile(t: number): number {
  if (t < 0.32) return 0.66 + 0.34 * Math.sin((t / 0.32) * (Math.PI / 2))
  return 0.16 + 0.84 * Math.cos(((t - 0.32) / 0.68) * (Math.PI / 2)) ** 1.15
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
  // 頭は鼻先を通る丸みで閉じる。鯉の頭は丸く、鼻先は尖らない
  const across = { x: -Math.sin(shape.headAngle), y: Math.cos(shape.headAngle) }
  const half = (shape.width[0] ?? 0) * 0.55
  ctx.bezierCurveTo(
    end ? end.x + Math.cos(shape.headAngle) * half : shape.nose.x,
    end ? end.y + Math.sin(shape.headAngle) * half : shape.nose.y,
    shape.nose.x - across.x * half,
    shape.nose.y - across.y * half,
    shape.nose.x,
    shape.nose.y,
  )
  ctx.bezierCurveTo(
    shape.nose.x + across.x * half,
    shape.nose.y + across.y * half,
    first.x + Math.cos(shape.headAngle) * half,
    first.y + Math.sin(shape.headAngle) * half,
    first.x,
    first.y,
  )
  ctx.closePath()
}

/** 模様の位置（u：頭→尾、v：体の幅の中の左右）を、いまの体の上の座標にする */
function pointOnBody(shape: BodyShape, u: number, v: number): Point {
  const { center, normal } = sampleAt(shape, u)
  return { x: center.x + normal.x * center.w * v, y: center.y + normal.y * center.w * v }
}

function sampleAt(shape: BodyShape, u: number): { center: Point & { w: number }; normal: Point; angle: number } {
  const last = shape.center.length - 1
  const at = Math.min(Math.max(u, 0), 1) * last
  const i = Math.min(Math.floor(at), last - 1)
  const f = at - i
  const mix = (a: number, b: number) => a + (b - a) * f
  const c0 = shape.center[i] ?? { x: 0, y: 0 }
  const c1 = shape.center[i + 1] ?? c0
  const n0 = shape.normal[i] ?? { x: 0, y: 1 }
  const n1 = shape.normal[i + 1] ?? n0
  return {
    center: { x: mix(c0.x, c1.x), y: mix(c0.y, c1.y), w: mix(shape.width[i] ?? 0, shape.width[i + 1] ?? 0) },
    normal: { x: mix(n0.x, n1.x), y: mix(n0.y, n1.y) },
    // 頭の向き（後ろ → 前）
    angle: Math.atan2(c0.y - c1.y, c0.x - c1.x),
  }
}

/** 背骨に沿って、u0 から u1 まで線を引く（v は左右のずれ） */
function strokeAlong(ctx: CanvasRenderingContext2D, shape: BodyShape, u0: number, u1: number, v: number): void {
  ctx.beginPath()
  for (let k = 0; k <= 8; k++) {
    const p = pointOnBody(shape, u0 + ((u1 - u0) * k) / 8, v)
    if (k === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
  ctx.stroke()
}

/**
 * 胸びれと腹びれ。体の下から左右に張り出す。速く泳ぐときは体にたたみ、
 * ゆっくりのときや止まってエサを食べるときは広げて、交互にかいて姿勢を保つ
 */
function drawLowerFins(ctx: CanvasRenderingContext2D, fish: Fish, shape: BodyShape, color: string): void {
  const effort = Math.min(1, fish.speed / (fish.length * 1.0))
  const spread = Math.min(1, Math.max(0, 1 - effort * 1.1) + fish.mouth * 0.6)
  ctx.save()
  ctx.fillStyle = color
  for (const sign of [1, -1] as const) {
    // 左右で少しずらしてかく
    const scull = Math.sin(fish.swimPhase * 0.8 + (sign > 0 ? 0 : 1.3)) * 0.22 * spread
    const pectoral = sampleAt(shape, 0.2)
    const base = pointOnBody(shape, 0.2, 0.7 * sign)
    const angle = pectoral.angle + Math.PI - sign * (0.35 + 0.8 * spread + scull)
    ctx.globalAlpha = 0.62
    fanFin(ctx, base, angle, fish.length * 0.17, fish.length * 0.075, sign)

    const pelvic = sampleAt(shape, 0.52)
    const pelvicBase = pointOnBody(shape, 0.52, 0.55 * sign)
    ctx.globalAlpha = 0.5
    fanFin(ctx, pelvicBase, pelvic.angle + Math.PI - sign * (0.4 + 0.4 * spread), fish.length * 0.09, fish.length * 0.04, sign)
  }
  ctx.restore()
}

/** 付け根が細く、先が丸く広がるうちわのようなひれ。すじ（鰭条）も薄く描く */
function fanFin(ctx: CanvasRenderingContext2D, base: Point, angle: number, length: number, breadth: number, sign: 1 | -1): void {
  const dir = { x: Math.cos(angle), y: Math.sin(angle) }
  // 前側（頭のほう）の縁はまっすぐ、後ろ側が丸く張り出す
  const out = { x: -dir.y * sign, y: dir.x * sign }
  const tip = { x: base.x + dir.x * length, y: base.y + dir.y * length }
  ctx.beginPath()
  ctx.moveTo(base.x, base.y)
  ctx.bezierCurveTo(
    base.x + dir.x * length * 0.4 + out.x * breadth * 0.3,
    base.y + dir.y * length * 0.4 + out.y * breadth * 0.3,
    tip.x + out.x * breadth * 0.5,
    tip.y + out.y * breadth * 0.5,
    tip.x,
    tip.y,
  )
  ctx.bezierCurveTo(
    tip.x - out.x * breadth * 1.2 - dir.x * length * 0.1,
    tip.y - out.y * breadth * 1.2 - dir.y * length * 0.1,
    base.x + dir.x * length * 0.3 - out.x * breadth * 1.3,
    base.y + dir.y * length * 0.3 - out.y * breadth * 1.3,
    base.x,
    base.y,
  )
  ctx.fill()

  ctx.save()
  ctx.globalAlpha = 0.18
  ctx.strokeStyle = '#000'
  ctx.lineWidth = Math.max(0.5, length * 0.02)
  ctx.beginPath()
  for (const spreadRay of [-0.7, -0.25, 0.2]) {
    ctx.moveTo(base.x, base.y)
    ctx.lineTo(
      base.x + dir.x * length * 0.85 + out.x * breadth * spreadRay,
      base.y + dir.y * length * 0.85 + out.y * breadth * spreadRay,
    )
  }
  ctx.stroke()
  ctx.restore()
}

/** 尾びれの向き。尾の付け根の向きに、遅れてしなるぶん（game 側でばねとして動かしている）を足す */
function tailAngle(fish: Fish, shape: BodyShape): number {
  const last = shape.center.length - 1
  const tail = shape.center[last]
  const before = shape.center[last - 1]
  if (!tail || !before) return 0
  return Math.atan2(tail.y - before.y, tail.x - before.x) + fish.tailFin
}

/** 尾びれのパス。真ん中がくぼんだ二股で、大きく薄い */
function traceTail(ctx: CanvasRenderingContext2D, fish: Fish, shape: BodyShape): void {
  const base = shape.center[shape.center.length - 1]
  if (!base) return
  const angle = tailAngle(fish, shape)
  const len = fish.length * 0.3
  const spread = fish.length * 0.13
  const dir = { x: Math.cos(angle), y: Math.sin(angle) }
  const across = { x: -dir.y, y: dir.x }
  const at = (along: number, side: number) => ({
    x: base.x + dir.x * len * along + across.x * side,
    y: base.y + dir.y * len * along + across.y * side,
  })
  const root = fish.length * 0.02
  const upperTip = at(1, spread)
  const lowerTip = at(1, -spread)
  const notch = at(0.68, 0)
  ctx.beginPath()
  const start = at(0, root)
  ctx.moveTo(start.x, start.y)
  const c1 = at(0.45, spread * 0.55)
  ctx.quadraticCurveTo(c1.x, c1.y, upperTip.x, upperTip.y)
  const c2 = at(0.85, spread * 0.35)
  ctx.quadraticCurveTo(c2.x, c2.y, notch.x, notch.y)
  const c3 = at(0.85, -spread * 0.35)
  ctx.quadraticCurveTo(c3.x, c3.y, lowerTip.x, lowerTip.y)
  const c4 = at(0.45, -spread * 0.55)
  const end = at(0, -root)
  ctx.quadraticCurveTo(c4.x, c4.y, end.x, end.y)
  ctx.closePath()
}

function drawTail(ctx: CanvasRenderingContext2D, fish: Fish, shape: BodyShape, color: string): void {
  const base = shape.center[shape.center.length - 1]
  if (!base) return
  ctx.save()
  ctx.globalAlpha = 0.6
  ctx.fillStyle = color
  traceTail(ctx, fish, shape)
  ctx.fill()

  // すじ（鰭条）
  const angle = tailAngle(fish, shape)
  ctx.globalAlpha = 0.16
  ctx.strokeStyle = '#000'
  ctx.lineWidth = Math.max(0.5, fish.length * 0.005)
  ctx.beginPath()
  for (const ray of [-0.8, -0.4, 0.4, 0.8]) {
    const a = angle + ray * 0.38
    const reach = fish.length * 0.3 * (1 - Math.abs(ray) * 0.05 - (Math.abs(ray) < 0.5 ? 0.15 : 0))
    ctx.moveTo(base.x, base.y)
    ctx.lineTo(base.x + Math.cos(a) * reach, base.y + Math.sin(a) * reach)
  }
  ctx.stroke()
  ctx.restore()
}

/** 背びれ。上から見ると背骨に沿った細い帯で、体の振りに遅れて左右へ倒れる */
function drawDorsalFin(ctx: CanvasRenderingContext2D, fish: Fish, shape: BodyShape, color: string): void {
  const lean = Math.sin(fish.swimPhase - 2.2) * 0.35 * fish.beat - fish.bend * 0.25
  ctx.save()
  ctx.globalAlpha = 0.45
  ctx.fillStyle = color
  ctx.beginPath()
  const from = 0.3
  const to = 0.7
  for (let k = 0; k <= 8; k++) {
    const u = from + ((to - from) * k) / 8
    const p = pointOnBody(shape, u, 0)
    if (k === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
  for (let k = 8; k >= 0; k--) {
    const u = from + ((to - from) * k) / 8
    // 前が高く、後ろへ低くなる
    const height = Math.sin((k / 8) * Math.PI) ** 0.6 * (1 - k / 16)
    const p = pointOnBody(shape, u, lean * height * 1.6 + 0.08)
    ctx.lineTo(p.x, p.y)
  }
  ctx.closePath()
  ctx.fill()
  ctx.globalAlpha = 0.3
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)'
  ctx.lineWidth = Math.max(0.6, fish.length * 0.006)
  strokeAlong(ctx, shape, from, to, 0)
  ctx.restore()
}

/** えらぶた・目・ひげ・口 */
function drawHead(ctx: CanvasRenderingContext2D, fish: Fish, shape: BodyShape): void {
  const { length } = fish

  // えらぶたの縁。食べた直後はふくらんで、はっきり見える
  ctx.save()
  ctx.strokeStyle = `rgba(0, 0, 0, ${0.13 + Math.sin(fish.gulp * Math.PI) * 0.12})`
  ctx.lineWidth = Math.max(0.7, length * 0.007)
  ctx.lineCap = 'round'
  for (const sign of [1, -1] as const) {
    const a = pointOnBody(shape, 0.11, 0.92 * sign)
    const b = pointOnBody(shape, 0.21, 0.72 * sign)
    const c = pointOnBody(shape, 0.2, 0.28 * sign)
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.quadraticCurveTo(b.x, b.y, c.x, c.y)
    ctx.stroke()
  }
  ctx.restore()

  // 目。頭の横にあって、上から見ると少し外へ出っぱる
  for (const sign of [1, -1] as const) {
    const eye = pointOnBody(shape, 0.075, 0.86 * sign)
    const r = Math.max(1.4, length * 0.02)
    ctx.fillStyle = '#c9ad6e'
    ctx.beginPath()
    ctx.arc(eye.x, eye.y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#151211'
    ctx.beginPath()
    ctx.arc(eye.x, eye.y, r * 0.66, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
    ctx.beginPath()
    ctx.arc(eye.x - r * 0.25, eye.y - r * 0.25, r * 0.22, 0, Math.PI * 2)
    ctx.fill()
  }

  drawBarbels(ctx, fish, shape)
  drawMouth(ctx, fish, shape)
}

/** ひげ。鯉は口のまわりに2対。泳ぐと水に流されて後ろへなびく */
function drawBarbels(ctx: CanvasRenderingContext2D, fish: Fish, shape: BodyShape): void {
  const { length } = fish
  const flow = Math.min(1, fish.speed / length) * 0.5
  const across = { x: -Math.sin(shape.headAngle), y: Math.cos(shape.headAngle) }
  const forward = { x: Math.cos(shape.headAngle), y: Math.sin(shape.headAngle) }
  ctx.save()
  ctx.strokeStyle = fish.pattern.variety === 'showa' ? 'rgba(70, 60, 56, 0.9)' : 'rgba(226, 196, 172, 0.95)'
  ctx.lineWidth = Math.max(0.8, length * 0.008)
  ctx.lineCap = 'round'
  for (const sign of [1, -1] as const) {
    const wobble = Math.sin(fish.swimPhase * 0.7 + sign) * 0.15
    for (const [back, out, reach, sweep] of [
      // 上あごの短いひげと、口の端の少し長いひげ。どちらも短く、前寄りに出る
      [0.012, 0.012, 0.028, 0.45],
      [0.03, 0.022, 0.042, 0.85],
    ] as const) {
      const root = {
        x: shape.nose.x - forward.x * length * back + across.x * length * out * sign,
        y: shape.nose.y - forward.y * length * back + across.y * length * out * sign,
      }
      // 根元は前へ出て、先は水に流されて外へ曲がる
      const start = shape.headAngle + sign * (sweep * 0.5 + wobble)
      const end = shape.headAngle + sign * (sweep + flow + wobble)
      const mid = {
        x: root.x + Math.cos(start) * length * reach * 0.5,
        y: root.y + Math.sin(start) * length * reach * 0.5,
      }
      const tip = { x: mid.x + Math.cos(end) * length * reach * 0.5, y: mid.y + Math.sin(end) * length * reach * 0.5 }
      ctx.beginPath()
      ctx.moveTo(root.x, root.y)
      ctx.quadraticCurveTo(mid.x, mid.y, tip.x, tip.y)
      ctx.stroke()
    }
  }
  ctx.restore()
}

/**
 * 口。閉じているときは鼻先の小さな切れ込み。エサを食べるときは唇を筒のように突き出して、
 * 上を向いた丸い口を開く（上から見ると、唇の輪の中に暗い穴が見える）
 */
function drawMouth(ctx: CanvasRenderingContext2D, fish: Fish, shape: BodyShape): void {
  const { length, mouth } = fish
  const forward = { x: Math.cos(shape.headAngle), y: Math.sin(shape.headAngle) }

  if (mouth < 0.05) {
    ctx.save()
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)'
    ctx.lineWidth = Math.max(0.6, length * 0.006)
    const r = (shape.width[0] ?? 0) * 0.45
    const cx = shape.nose.x - forward.x * r * 0.9
    const cy = shape.nose.y - forward.y * r * 0.9
    ctx.beginPath()
    ctx.arc(cx, cy, r, shape.headAngle - 0.7, shape.headAngle + 0.7)
    ctx.stroke()
    ctx.restore()
    return
  }

  const lipRadius = length * (0.018 + 0.026 * mouth)
  const center = {
    x: shape.nose.x - forward.x * lipRadius * 0.55,
    y: shape.nose.y - forward.y * lipRadius * 0.55,
  }
  ctx.save()
  ctx.globalAlpha = Math.min(1, mouth * 3)
  ctx.fillStyle = LIP[fish.pattern.variety]
  ctx.beginPath()
  ctx.ellipse(center.x, center.y, lipRadius, lipRadius * 1.08, shape.headAngle, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(80, 40, 30, 0.35)'
  ctx.lineWidth = Math.max(0.6, length * 0.005)
  ctx.stroke()

  const hole = lipRadius * 0.68 * mouth
  if (hole > 0.4) {
    const inside = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, hole)
    inside.addColorStop(0, '#1a0c0a')
    inside.addColorStop(0.7, '#3b1a15')
    inside.addColorStop(1, '#6e3a30')
    ctx.fillStyle = inside
    ctx.beginPath()
    ctx.ellipse(center.x, center.y, hole, hole * 1.05, shape.headAngle, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
