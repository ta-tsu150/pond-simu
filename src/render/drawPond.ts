import { PELLET_LIFE, type Pond, type Ripple } from '../game/pond'
import { between, createRandom } from '../game/random'
import { drawFishInWater, drawFishShadow } from './drawFish'

export interface DrawOptions {
  /** 「視差効果を減らす」の設定。波紋を控えめにし、水底の光や漂う粒を止める */
  reduceMotion: boolean
  /** Canvas の1px が、画面の何ピクセルか */
  pixelRatio: number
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

  drawCaustics(ctx, pond, time)

  // 水面に浮くエサの影
  ctx.fillStyle = 'rgba(4, 20, 26, 0.22)'
  for (const pellet of pond.pellets) {
    ctx.beginPath()
    ctx.arc(pellet.x + 7, pellet.y + 11, 3, 0, Math.PI * 2)
    ctx.fill()
  }
  for (const fish of pond.fish) drawFishShadow(ctx, fish)

  drawSpecks(ctx, pond, time, 0)
  // 深い魚から描いて、水面に近い魚が上に重なるようにする
  const fishByDepth = [...pond.fish].sort((a, b) => b.depth - a.depth)
  for (const fish of fishByDepth) drawFishInWater(ctx, fish, options.pixelRatio)
  drawSpecks(ctx, pond, time, 1)

  for (const pellet of pond.pellets) {
    // 沈みはじめたら薄くなる
    const fade = Math.min(1, (PELLET_LIFE - pellet.age) / 3)
    ctx.globalAlpha = fade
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

  for (const ripple of pond.ripples) drawRipple(ctx, ripple, options)
}

/** 水面の揺れで集まった光が、池の底で網目のように揺らぐ（コースティクス）。模様は1枚作って、2枚を別々に流して重ねる */
const CAUSTIC_TILE = 200
let causticTile: HTMLCanvasElement | null = null
const causticPatterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>()

function drawCaustics(ctx: CanvasRenderingContext2D, pond: Pond, time: number): void {
  let pattern = causticPatterns.get(ctx)
  if (!pattern) {
    causticTile ??= createCausticTile()
    pattern = ctx.createPattern(causticTile, 'repeat') ?? undefined
    if (!pattern) return
    causticPatterns.set(ctx, pattern)
  }
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const [scale, vx, vy, alpha, turn] of [
    [2.1, 7, 4, 0.06, 0.3],
    [2.9, -5, 6, 0.05, -0.5],
  ] as const) {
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
  const t = ripple.age / ripple.life
  const spread = 1 - (1 - t) ** 3
  const rings = options.reduceMotion ? 1 : ripple.rings
  const strength = options.reduceMotion ? 0.25 : 0.5
  ctx.lineWidth = 1.5
  for (let ring = 0; ring < rings; ring++) {
    const radius = ripple.radius * spread * (1 - ring * 0.4)
    if (radius <= 0) continue
    ctx.strokeStyle = `rgba(220, 245, 240, ${(1 - t) * strength})`
    ctx.beginPath()
    ctx.arc(ripple.x, ripple.y, radius, 0, Math.PI * 2)
    ctx.stroke()
  }
}
