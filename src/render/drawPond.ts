import type { Daylight } from '../game/daylight'
import type { Pellet } from '../game/fish'
import { pelletDepth, pelletSoak, type Pond, type Ripple } from '../game/pond'
import { between, createRandom } from '../game/random'
import { rainStrength, windAt } from '../game/weather'
import { drawFishInWater, drawFishShadow } from './drawFish'
import { drawBubble, drawFloaterShadows, drawLeaf, drawLilyPad } from './drawFloaters'

export interface DrawOptions {
  /** 「視差効果を減らす」の設定。波紋を控えめにし、水底の光や漂う粒を止める */
  reduceMotion: boolean
  /** Canvas の1px が、画面の何ピクセルか */
  pixelRatio: number
  /**
   * 細かい演出をどれだけ描くか（1 ですべて、0 で軽くしたとき）。端末が描くのに追いつかないとき（view が測って決める）に、
   * 水草・手前の粒・光の2枚目・突風の帯を薄くして消し、姿のゆらぎを止める。急に消えないよう、view が少しずつ下げる
   */
  detail: number
  /** 時間帯の光（view が時計から決める） */
  daylight: Daylight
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

  if (options.detail > 0) {
    ctx.globalAlpha = options.detail
    drawWeeds(ctx, pond, time)
    ctx.globalAlpha = 1
  }
  // 曇り（雨）の日と、朝夕・夜は、水底の光が弱い
  const rain = rainStrength(pond.weather)
  const causticLight = options.daylight.caustics * (1 - rain * 0.65)
  if (causticLight > 0.03) drawCaustics(ctx, pond, time, options.detail, causticLight)

  drawFloaterShadows(ctx, pond.pads, pond.leaves)
  // エサの影。沈むほど、エサの真下へ寄って薄くなる
  for (const pellet of pond.pellets) {
    // 葉の上のエサの影は、底ではなく葉の上に落ちる（下で描く）
    if (pellet.rest) continue
    const depth = pelletDepth(pellet)
    ctx.fillStyle = `rgba(4, 20, 26, ${0.22 * (1 - depth)})`
    ctx.beginPath()
    ctx.arc(pellet.x + 7 * (1 - depth * 0.8), pellet.y + 11 * (1 - depth * 0.8), 3 * (1 - depth * 0.4), 0, Math.PI * 2)
    ctx.fill()
  }
  for (const fish of pond.fish) drawFishShadow(ctx, fish)

  drawSpecks(ctx, pond, time, 0)
  // 水の中にあるもの（魚と、沈みかけのエサ）を深いほうから描いて、水面に近いものが上に重なるようにする
  const wobble = !options.reduceMotion && options.detail > 0.5
  const underwater: { depth: number; draw: () => void }[] = pond.fish.map((fish) => ({
    depth: fish.depth,
    draw: () => drawFishInWater(ctx, fish, { pixelRatio: options.pixelRatio, time, wobble }),
  }))
  for (const pellet of pond.pellets) {
    const depth = pellet.rest ? 0 : pelletDepth(pellet)
    if (depth > 0.02) underwater.push({ depth, draw: () => drawPellet(ctx, pellet, depth) })
  }
  underwater.sort((a, b) => b.depth - a.depth)
  for (const item of underwater) item.draw()
  if (options.detail > 0) drawSpecks(ctx, pond, time, 1, options.detail)

  // 水面に浮くもの。魚はこの下をくぐる
  for (const pad of pond.pads) drawLilyPad(ctx, pad, options.pixelRatio)
  for (const leaf of pond.leaves) drawLeaf(ctx, leaf)

  for (const pellet of pond.pellets) {
    if (pellet.rest) {
      ctx.fillStyle = 'rgba(10, 30, 10, 0.35)'
      ctx.beginPath()
      ctx.arc(pellet.x + 1.2, pellet.y + 1.8, 3.4, 0, Math.PI * 2)
      ctx.fill()
      drawPellet(ctx, pellet, 0)
    } else if (pelletDepth(pellet) <= 0.02) {
      drawPellet(ctx, pellet, 0)
    }
  }

  for (const bubble of pond.bubbles) drawBubble(ctx, bubble)
  for (const ripple of pond.ripples) drawRipple(ctx, ripple, options)
  drawSurface(ctx, pond)
  drawWindRuffle(ctx, pond, time, options.detail)
  if (rain > 0) {
    // 雨雲で、池全体が少し暗く、灰色がかる
    ctx.fillStyle = `rgba(64, 74, 84, ${0.2 * rain})`
    ctx.fillRect(0, 0, pond.width, pond.height)
    if (!options.reduceMotion) drawRainStreaks(ctx, pond, pond.time, rain)
  }
  drawDaylight(ctx, pond, options.daylight)
}

/** 時間帯の光。池全体に色を掛け合わせる。昼（白）なら何もしない */
function drawDaylight(ctx: CanvasRenderingContext2D, pond: Pond, daylight: Daylight): void {
  const [r, g, b] = daylight.tint
  const [gr, gg, gb, glow] = daylight.glow
  if (r >= 254 && g >= 254 && b >= 254 && glow < 0.005) return
  ctx.save()
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`
  ctx.fillRect(0, 0, pond.width, pond.height)
  if (glow >= 0.005) {
    // 朝焼け・夕焼けの光。西（左上）の空から差すように、片側から濃くする
    ctx.globalCompositeOperation = 'screen'
    const light = ctx.createLinearGradient(0, 0, pond.width, pond.height)
    light.addColorStop(0, `rgba(${Math.round(gr)}, ${Math.round(gg)}, ${Math.round(gb)}, ${glow * 1.5})`)
    light.addColorStop(1, `rgba(${Math.round(gr)}, ${Math.round(gg)}, ${Math.round(gb)}, ${glow * 0.5})`)
    ctx.fillStyle = light
    ctx.fillRect(0, 0, pond.width, pond.height)
  }
  ctx.restore()
}

/**
 * 降ってくる雨粒。水面より手前を、斜めに短い線で流れ落ちる。位置は時刻から決まるので、状態を持たない
 */
function drawRainStreaks(ctx: CanvasRenderingContext2D, pond: Pond, time: number, rain: number): void {
  const count = Math.round(Math.min(90, (pond.width * pond.height) / 6000) * rain)
  const wrapX = pond.width + 40
  const wrapY = pond.height + 40
  ctx.strokeStyle = 'rgba(230, 240, 245, 0.16)'
  ctx.lineWidth = 1
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i < count; i++) {
    const fall = time * (420 + hash(i + 0.4) * 200)
    const x = ((((hash(i + 0.15) * wrapX + fall * 0.18) % wrapX) + wrapX) % wrapX) - 20
    const y = ((((hash(i + 0.65) * wrapY + fall) % wrapY) + wrapY) % wrapY) - 20
    const length = 10 + hash(i + 0.85) * 10
    ctx.moveTo(x, y)
    ctx.lineTo(x - length * 0.18, y - length)
  }
  ctx.stroke()
}

/**
 * 風が水面を渡るときの、細かいさざ波。風下へ流れながら、1つずつ伸びては消える。
 * 位置は時刻から決まるので、状態を持たない。まとめて1回で描く（線を1本ずつ描くと重い）
 */
function drawWindRuffle(ctx: CanvasRenderingContext2D, pond: Pond, time: number, detail: number): void {
  if (pond.weather.kind !== 'wind') return
  const wind = windAt(pond.weather, pond.time, 1)
  const strength = Math.hypot(wind.x, wind.y) / 0.4
  if (strength < 0.02) return
  const along = { x: Math.cos(pond.weather.windAngle), y: Math.sin(pond.weather.windAngle) }
  const across = { x: -along.y, y: along.x }
  // 突風が水面を渡っていく、幅の広い帯。風が当たったところは水面がざわついて、少し白っぽく見える
  if (detail > 0) {
    const span = 280
    const reach = Math.abs(along.x) * pond.width + Math.abs(along.y) * pond.height
    const origin = { x: along.x < 0 ? pond.width : 0, y: along.y < 0 ? pond.height : 0 }
    for (let k = 0; k < 3; k++) {
      const center = ((time * 45 + k * (reach + span) / 3) % (reach + span)) - span / 2
      const from = { x: origin.x + along.x * (center - span / 2), y: origin.y + along.y * (center - span / 2) }
      const to = { x: origin.x + along.x * (center + span / 2), y: origin.y + along.y * (center + span / 2) }
      const band = ctx.createLinearGradient(from.x, from.y, to.x, to.y)
      band.addColorStop(0, 'rgba(210, 236, 240, 0)')
      band.addColorStop(0.5, `rgba(210, 236, 240, ${0.07 * Math.min(1, strength) * detail})`)
      band.addColorStop(1, 'rgba(210, 236, 240, 0)')
      ctx.fillStyle = band
      ctx.fillRect(0, 0, pond.width, pond.height)
    }
  }

  const count = Math.round(Math.min(220, (pond.width * pond.height) / 2200))
  const wrapX = pond.width + 40
  const wrapY = pond.height + 40
  ctx.strokeStyle = `rgba(226, 244, 246, ${0.3 * Math.min(1, strength)})`
  ctx.lineWidth = 1.3
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i < count; i++) {
    const drift = time * (34 + hash(i + 0.21) * 30)
    const x = ((((hash(i) * wrapX + along.x * drift) % wrapX) + wrapX) % wrapX) - 20
    const y = ((((hash(i + 0.53) * wrapY + along.y * drift) % wrapY) + wrapY) % wrapY) - 20
    // 1つのさざ波は、生まれて伸び、縮んで消える
    const life = (time * (0.35 + hash(i + 0.77) * 0.4) + hash(i + 0.91)) % 1
    const half = (5 + hash(i + 0.33) * 9) * Math.sin(life * Math.PI) * Math.min(1, strength * 1.3)
    if (half < 0.6) continue
    ctx.moveTo(x - across.x * half, y - across.y * half)
    ctx.quadraticCurveTo(x + along.x * half * 0.5, y + along.y * half * 0.5, x + across.x * half, y + across.y * half)
  }
  ctx.stroke()
}

/** 水の色。沈んだものは、この色に近づいて見えにくくなる */
const WATER = [24, 82, 92] as const

/**
 * エサを1粒描く。水を吸うほど色が濃くなり、沈むほど小さく、水の色に溶けて薄くなる
 */
function drawPellet(ctx: CanvasRenderingContext2D, pellet: Pellet, depth: number): void {
  const soak = pelletSoak(pellet)
  const fade = depth * 0.75
  const mix = (dry: readonly number[], wet: readonly number[]) =>
    dry.map((value, i) => Math.round((value + ((wet[i] ?? value) - value) * soak) * (1 - fade) + (WATER[i] ?? 0) * fade)).join(', ')
  const radius = 3.4 * (1 - depth * 0.35)
  ctx.globalAlpha = 1 - depth ** 1.5
  ctx.fillStyle = `rgb(${mix([156, 106, 52], [104, 66, 34])})`
  ctx.beginPath()
  ctx.arc(pellet.x, pellet.y, radius, 0, Math.PI * 2)
  ctx.fill()
  // 乾いているうちは、上に光が当たって明るい
  ctx.globalAlpha *= 1 - soak * 0.7
  ctx.fillStyle = `rgb(${mix([214, 164, 102], [150, 104, 60])})`
  ctx.beginPath()
  ctx.arc(pellet.x - radius * 0.3, pellet.y - radius * 0.3, radius * 0.38, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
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

function drawCaustics(ctx: CanvasRenderingContext2D, pond: Pond, time: number, detail: number, light: number): void {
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
  for (const [index, [scale, vx, vy, alpha, turn]] of layers.entries()) {
    // 2枚目は細かい演出。軽くするときは薄くして消す
    const fade = index === 0 ? 1 : detail
    if (fade <= 0) continue
    const span = CAUSTIC_TILE * scale
    ctx.save()
    ctx.globalAlpha = alpha * light * fade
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

/** 水の中を漂う細かい粒。layer 0 は魚より奥、1 は手前。fade で全体を薄くする */
function drawSpecks(ctx: CanvasRenderingContext2D, pond: Pond, time: number, layer: 0 | 1, fade = 1): void {
  const count = Math.round(Math.min(90, Math.max(24, (pond.width * pond.height) / 9000)))
  const wrapX = pond.width + 20
  const wrapY = pond.height + 20
  for (let i = layer; i < count; i += 2) {
    const a = hash(i)
    const b = hash(i + 0.37)
    const c = hash(i + 0.71)
    const x = (((a * wrapX + time * (2 + c * 5) + Math.sin(time * 0.4 + i) * 6) % wrapX) + wrapX) % wrapX - 10
    const y = (((b * wrapY + time * (1 + a * 3) + Math.cos(time * 0.3 + i) * 5) % wrapY) + wrapY) % wrapY - 10
    ctx.fillStyle = `rgba(214, 236, 222, ${(0.1 + c * (layer ? 0.22 : 0.12)) * fade})`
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
