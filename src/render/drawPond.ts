import { PELLET_LIFE, type Pond, type Ripple } from '../game/pond'
import { between, createRandom } from '../game/random'
import { drawFishInWater, drawFishShadow } from './drawFish'
import { drawBubble, drawFloaterShadows, drawLeaf, drawLilyPad } from './drawFloaters'

export interface DrawOptions {
  /** 「視差効果を減らす」の設定。波紋を控えめにし、水底の光や漂う粒を止める */
  reduceMotion: boolean
  /** Canvas の1px が、画面の何ピクセルか */
  pixelRatio: number
  /**
   * 軽くする。端末が描くのに追いつかないとき（view が測って決める）に、
   * 姿のゆらぎ・水草・手前の粒・光の2枚目を省く
   */
  lite: boolean
}

/**
 * 水底と水の色。大きさが変わったときだけ描き、毎フレームはそれを貼るだけにする。
 * 戻り値は device pixel の大きさのキャンバス。
 */
export function createWaterBackground(width: number, height: number, pixelRatio: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * pixelRatio))
  canvas.height = Math.max(1, Math.round(height * pixelRatio))
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.scale(pixelRatio, pixelRatio)

  // 池の底。砂と小石
  ctx.fillStyle = '#4d6b58'
  ctx.fillRect(0, 0, width, height)
  const random = createRandom(20261216)
  const pebbles = Math.round((width * height) / 260)
  const stones = ['74, 70, 58', '96, 92, 76', '58, 62, 54', '122, 114, 92', '40, 46, 42'] as const
  for (let i = 0; i < pebbles; i++) {
    const x = random() * width
    const y = random() * height
    const r = between(random, 1.2, 5.5)
    const stone = stones[Math.floor(random() * stones.length)] ?? stones[0]
    ctx.fillStyle = `rgba(${stone}, ${between(random, 0.25, 0.55)})`
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * between(random, 0.6, 1), random() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
    // 上から光が当たる面を少し明るく
    ctx.fillStyle = 'rgba(255, 250, 230, 0.07)'
    ctx.beginPath()
    ctx.ellipse(x - r * 0.25, y - r * 0.25, r * 0.5, r * 0.35, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // その上の水。真ん中ほど深く、光が差しこんで明るい
  const reach = Math.hypot(width, height) / 2
  const depth = ctx.createRadialGradient(width * 0.45, height * 0.4, 0, width / 2, height / 2, reach)
  depth.addColorStop(0, 'rgba(40, 116, 124, 0.72)')
  depth.addColorStop(0.55, 'rgba(24, 82, 92, 0.8)')
  depth.addColorStop(1, 'rgba(10, 44, 52, 0.88)')
  ctx.fillStyle = depth
  ctx.fillRect(0, 0, width, height)

  // 岸の近くは浅く、少し緑がかる
  const shore = ctx.createRadialGradient(width / 2, height / 2, reach * 0.7, width / 2, height / 2, reach * 1.05)
  shore.addColorStop(0, 'rgba(60, 96, 60, 0)')
  shore.addColorStop(1, 'rgba(60, 96, 60, 0.35)')
  ctx.fillStyle = shore
  ctx.fillRect(0, 0, width, height)
  return canvas
}

export function drawPond(ctx: CanvasRenderingContext2D, pond: Pond, background: CanvasImageSource, options: DrawOptions): void {
  ctx.drawImage(background, 0, 0, pond.width, pond.height)
  // 動きを減らす設定では、光と粒を止める
  const time = options.reduceMotion ? 0 : pond.time

  if (!options.lite) drawWeeds(ctx, pond, time)
  drawCaustics(ctx, pond, time, options.lite)

  drawFloaterShadows(ctx, pond.pads, pond.leaves)
  // 水面に浮くエサの影
  ctx.fillStyle = 'rgba(4, 20, 26, 0.22)'
  for (const pellet of pond.pellets) {
    // 葉の上のエサの影は、底ではなく葉の上に落ちる（下で描く）
    if (pellet.rest) continue
    ctx.beginPath()
    ctx.arc(pellet.x + 7, pellet.y + 11, 3, 0, Math.PI * 2)
    ctx.fill()
  }
  for (const fish of pond.fish) drawFishShadow(ctx, fish)

  drawSpecks(ctx, pond, time, 0)
  // 深い魚から描いて、水面に近い魚が上に重なるようにする
  const fishByDepth = [...pond.fish].sort((a, b) => b.depth - a.depth)
  const wobble = !options.reduceMotion && !options.lite
  for (const fish of fishByDepth) drawFishInWater(ctx, fish, { pixelRatio: options.pixelRatio, time, wobble })
  if (!options.lite) drawSpecks(ctx, pond, time, 1)

  // 水面に浮くもの。魚はこの下をくぐる
  for (const pad of pond.pads) drawLilyPad(ctx, pad, options.pixelRatio)
  for (const leaf of pond.leaves) drawLeaf(ctx, leaf)

  for (const pellet of pond.pellets) {
    // 沈みはじめたら薄くなる
    const fade = Math.min(1, (PELLET_LIFE - pellet.age) / 3)
    ctx.globalAlpha = fade
    if (pellet.rest) {
      ctx.fillStyle = 'rgba(10, 30, 10, 0.35)'
      ctx.beginPath()
      ctx.arc(pellet.x + 1.2, pellet.y + 1.8, 3.4, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#9c6a34'
    ctx.beginPath()
    ctx.arc(pellet.x, pellet.y, 3.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#d6a466'
    ctx.beginPath()
    ctx.arc(pellet.x - 1, pellet.y - 1, 1.3, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  for (const bubble of pond.bubbles) drawBubble(ctx, bubble)
  for (const ripple of pond.ripples) drawRipple(ctx, ripple, options)
  drawSurface(ctx, pond)
}

/**
 * 池の底から生える水草。岸に沿っていくつかの株があり、水の動きでゆっくりなびく。
 * 位置は池の大きさから決まるので、状態を持たない
 */
function drawWeeds(ctx: CanvasRenderingContext2D, pond: Pond, time: number): void {
  const { width, height } = pond
  const perimeter = (width + height) * 2
  const clumps = Math.round(perimeter / 170)
  ctx.lineCap = 'round'
  for (let c = 0; c < clumps; c++) {
    // 岸に沿った位置（0〜周長）を、岸の上の点と、池の内側への向きにする
    let along = hash(c * 3.1) * perimeter
    let x: number
    let y: number
    let inward: number
    if (along < width) {
      x = along
      y = 0
      inward = Math.PI / 2
    } else if ((along -= width) < height) {
      x = width
      y = along
      inward = Math.PI
    } else if ((along -= height) < width) {
      x = width - along
      y = height
      inward = -Math.PI / 2
    } else {
      along -= width
      x = 0
      y = height - along
      inward = 0
    }
    const strands = 4 + Math.floor(hash(c + 0.5) * 4)
    const reach = 30 + hash(c + 0.9) * 50
    // 1つの株は同じ色・太さで、まとめて1回で描く（線を1本ずつ描くと重い）
    ctx.strokeStyle = `rgba(${28 + Math.round(hash(c) * 20)}, ${72 + Math.round(hash(c * 2) * 24)}, 52, 0.55)`
    ctx.lineWidth = 2 + hash(c * 5) * 2.5
    ctx.beginPath()
    for (let k = 0; k < strands; k++) {
      const spread = (hash(c * 7 + k) - 0.5) * 1.4
      const length = reach * (0.6 + hash(c * 11 + k) * 0.6)
      const sway = Math.sin(time * 0.6 + c * 1.7 + k * 0.6) * 0.25
      const a = inward + spread
      const bx = x + Math.cos(a + Math.PI / 2) * (k - strands / 2) * 3
      const by = y + Math.sin(a + Math.PI / 2) * (k - strands / 2) * 3
      ctx.moveTo(bx, by)
      ctx.quadraticCurveTo(
        bx + Math.cos(a + sway * 0.5) * length * 0.55,
        by + Math.sin(a + sway * 0.5) * length * 0.55,
        bx + Math.cos(a + sway) * length,
        by + Math.sin(a + sway) * length,
      )
    }
    ctx.stroke()
  }
}

/** 水面。空の明るさがうっすら映る */
function drawSurface(ctx: CanvasRenderingContext2D, pond: Pond): void {
  const { width, height } = pond
  const sky = ctx.createLinearGradient(0, 0, width * 0.7, height * 0.6)
  sky.addColorStop(0, 'rgba(235, 245, 255, 0.09)')
  sky.addColorStop(1, 'rgba(235, 245, 255, 0)')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)
}

/** 水面の揺れで集まった光が、池の底で網目のように揺らぐ（コースティクス）。模様は1枚作って、2枚を別々に流して重ねる */
const CAUSTIC_TILE = 200
let causticTile: HTMLCanvasElement | null = null
const causticPatterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>()

function drawCaustics(ctx: CanvasRenderingContext2D, pond: Pond, time: number, lite: boolean): void {
  let pattern = causticPatterns.get(ctx)
  if (!pattern) {
    causticTile ??= createCausticTile()
    pattern = ctx.createPattern(causticTile, 'repeat') ?? undefined
    if (!pattern) return
    causticPatterns.set(ctx, pattern)
  }
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const layers = [
    [2.1, 7, 4, 0.06, 0.3],
    [2.9, -5, 6, 0.05, -0.5],
  ] as const
  for (const [scale, vx, vy, alpha, turn] of lite ? layers.slice(0, 1) : layers) {
    const span = CAUSTIC_TILE * scale
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.rotate(turn)
    ctx.translate(((time * vx) % span) - span, ((time * vy) % span) - span)
    ctx.scale(scale, scale)
    ctx.fillStyle = pattern
    // 回したぶんも覆えるよう、対角線の長さで塗る
    const reach = (Math.hypot(pond.width, pond.height) + span * 2) / scale
    ctx.fillRect(-reach, -reach, reach * 2, reach * 2)
    ctx.restore()
  }
  ctx.restore()
}

/**
 * つなぎ目なく並べられる光の網目を作る。なめらかな波を重ねた値が 0 に近いところを明るくすると、
 * 揺れる水面が底に落とす、ゆがんだ網目のような光になる。波の周波数を整数にして、端と端をつなげる
 */
function createCausticTile(): HTMLCanvasElement {
  const size = CAUSTIC_TILE
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const random = createRandom(7)
  const turn = (Math.PI * 2) / size
  const waves = [
    [2, 1],
    [-1, 3],
    [3, -2],
    [1, -1],
  ].map(([a, b]) => ({ a: a ?? 0, b: b ?? 0, phase: random() * Math.PI * 2 }))
  const image = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 座標そのものも波でゆがめて、まっすぐな線をなくす
      const u = x + 9 * Math.sin(turn * 2 * y + 1.3) + 5 * Math.sin(turn * 3 * (x + y))
      const v = y + 9 * Math.sin(turn * 2 * x + 0.4) + 5 * Math.cos(turn * 3 * (x - y))
      let field = 0
      for (const wave of waves) field += Math.sin(turn * (wave.a * u + wave.b * v) + wave.phase)
      const light = Math.exp(-Math.abs(field) * 3.2)
      const i = (y * size + x) * 4
      image.data[i] = 225
      image.data[i + 1] = 255
      image.data[i + 2] = 238
      image.data[i + 3] = Math.round(255 * light)
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

/** 水の中を漂う細かい粒。layer 0 は魚より奥、1 は手前 */
function drawSpecks(ctx: CanvasRenderingContext2D, pond: Pond, time: number, layer: 0 | 1): void {
  const count = Math.round(Math.min(90, Math.max(24, (pond.width * pond.height) / 9000)))
  const wrapX = pond.width + 20
  const wrapY = pond.height + 20
  for (let i = layer; i < count; i += 2) {
    const a = hash(i)
    const b = hash(i + 0.37)
    const c = hash(i + 0.71)
    const x = (((a * wrapX + time * (2 + c * 5) + Math.sin(time * 0.4 + i) * 6) % wrapX) + wrapX) % wrapX - 10
    const y = (((b * wrapY + time * (1 + a * 3) + Math.cos(time * 0.3 + i) * 5) % wrapY) + wrapY) % wrapY - 10
    ctx.fillStyle = `rgba(214, 236, 222, ${0.1 + c * (layer ? 0.22 : 0.12)})`
    ctx.beginPath()
    ctx.arc(x, y, layer ? 0.9 + c * 1.1 : 0.6 + c * 0.6, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** 0 以上 1 未満の、i ごとに決まった値 */
function hash(i: number): number {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return v - Math.floor(v)
}

function drawRipple(ctx: CanvasRenderingContext2D, ripple: Ripple, options: DrawOptions): void {
  const rings = options.reduceMotion ? 1 : ripple.rings
  const strength = (options.reduceMotion ? 0.25 : 0.5) * ripple.strength
  // 輪ごとに遅れて広がる。最後の輪が消えるときに、波紋全体が終わる
  const span = Math.max(0.1, ripple.life - (ripple.rings - 1) * ripple.gap)
  for (let ring = 0; ring < rings; ring++) {
    const t = (ripple.age - ring * ripple.gap) / span
    if (t <= 0 || t >= 1) continue
    const spread = 1 - (1 - t) ** 3
    const radius = ripple.radius * spread * (1 - ring * 0.16)
    if (radius <= 0) continue
    ctx.strokeStyle = `rgba(220, 245, 240, ${(1 - t) * strength})`
    // 広がるほど細くなる
    ctx.lineWidth = 1.8 - t * 0.9
    ctx.beginPath()
    ctx.ellipse(ripple.x, ripple.y, radius, radius * ripple.aspect, ripple.tilt, 0, Math.PI * 2)
    ctx.stroke()
  }

  // 落ちた瞬間の水しぶき。小さな粒が外へ飛んで消える
  const splashTime = 0.45
  if (options.reduceMotion || ripple.drops === 0 || ripple.age > splashTime) return
  const t = ripple.age / splashTime
  ctx.fillStyle = `rgba(230, 250, 245, ${(1 - t) * 0.7})`
  for (let d = 0; d < ripple.drops; d++) {
    const angle = hash(ripple.seed + d * 1.7) * Math.PI * 2
    const reach = ripple.radius * (0.25 + hash(ripple.seed + d * 2.9) * 0.35) * (1 - (1 - t) ** 2)
    ctx.beginPath()
    ctx.arc(ripple.x + Math.cos(angle) * reach, ripple.y + Math.sin(angle) * reach, 0.8 + hash(ripple.seed + d * 4.1) * 1.2, 0, Math.PI * 2)
    ctx.fill()
  }
}
