/**
 * アイコンとリンクを共有したときのプレビュー画像（OGP、1200×630）を描く。開発用（brand.html）。本番のビルドには入らない。
 * 鯉・水面・睡蓮は、ゲームと同じ描き方（src/render）で描く。画像素材は使わない。
 *
 * 描いた画像は public/ に置き、index.html から指す。描き直したら、?save=ポート番号 を付けて開くと、
 * PNG をそのポートへ送る（作業用の受け取り口で public/ に保存する）。右クリックで1枚ずつ保存してもよい
 */
import { daylightAt } from '../game/daylight'
import { createFish, poseSpine, SPINE_POINTS, type Fish } from '../game/fish'
import type { LilyPad } from '../game/floaters'
import { createKoiPattern, type KoiVariety } from '../game/koiPattern'
import { createPond, dropFood } from '../game/pond'
import { createRandom } from '../game/random'
import { drawFish, drawFishShadow } from '../render/drawFish'
import { drawLilyPad } from '../render/drawFloaters'
import { createWaterBackground, drawPond } from '../render/drawPond'
import handFontUrl from '../assets/fonts/yosugara-title.woff2'

/** ゲームのタイトルと同じ手書きの文字（夜すがら手書きフォントから、使う文字だけ抜き出したもの） */
const HAND = "'Yosugara Title'"
const SANS = "system-ui, 'Segoe UI', 'Hiragino Sans', 'Yu Gothic UI', 'Noto Sans JP', sans-serif"
const TITLE = 'pond-simu'
const TAGLINE = 'コイにエサやるだけ'

interface KoiPose {
  variety: KoiVariety
  seed: number
  x: number
  y: number
  heading: number
  length: number
  /** 体の曲がり（正で右回りに曲がる弧） */
  bend?: number
  /** 尾を振る途中のどこか */
  phase?: number
  mouth?: number
  depth?: number
  /** x, y を鼻先ではなく体の真ん中にする（アイコンで、体が枠からはみ出さないように） */
  centered?: boolean
}

/** 鯉を1匹、決めた位置・向き・曲がりで置く */
function koi(pose: KoiPose): Fish {
  const random = createRandom(pose.seed)
  const fish = createFish(pose.seed, { x: pose.x, y: pose.y }, pose.heading, pose.length, createKoiPattern(random, pose.variety), random)
  fish.bend = pose.bend ?? 0
  fish.swimPhase = pose.phase ?? 0
  fish.beat = 0.7
  fish.mouth = pose.mouth ?? 0
  fish.depth = pose.depth ?? 0
  poseSpine(fish)
  if (pose.centered) {
    const middle = fish.spine[Math.floor(SPINE_POINTS / 2)] ?? { x: fish.x, y: fish.y }
    const dx = pose.x - middle.x
    const dy = pose.y - middle.y
    fish.x += dx
    fish.y += dy
    for (const point of fish.spine) {
      point.x += dx
      point.y += dy
    }
  }
  return fish
}

function lilyPad(x: number, y: number, radius: number, angle: number, flower: boolean, tone = 0.3): LilyPad {
  return { id: Math.round(x * 7 + y), x, y, anchorX: x, anchorY: y, vx: 0, vy: 0, turn: 0, kickX: 0, kickY: 0, kickTurn: 0, radius, angle, spin: 0, flower, tone }
}

// ---------------------------------------------------------------- アイコン（512×512 で描いて縮める）

/** 睡蓮の葉が右上と左下にあり、そのあいだを紅白の鯉が泳ぐ */
function drawIcon(ctx: CanvasRenderingContext2D): void {
  ctx.drawImage(createWaterBackground(512, 512, 1), 0, 0, 512, 512)
  // 真ん中に光が差しこんだ明るさ
  const light = ctx.createRadialGradient(205, 180, 0, 256, 256, 384)
  light.addColorStop(0, 'rgba(120, 200, 190, 0.22)')
  light.addColorStop(1, 'rgba(120, 200, 190, 0)')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, 512, 512)

  const pads = [lilyPad(400, 108, 112, 2.4, true), lilyPad(96, 440, 64, 0.6, false, 0.8)]
  const one = koi({ variety: 'kohaku', seed: 31, x: 262, y: 268, heading: -Math.PI * 0.75 + 0.2, length: 270, bend: -0.5, phase: 2.6, centered: true })
  drawFishShadow(ctx, one)
  drawFish(ctx, one)
  for (const pad of pads) drawLilyPad(ctx, pad, 1)
}

/** size の大きさに縮めたアイコン。rounded はスマホのホーム画面での見え方（角が丸く切られる）の確認用 */
function iconCanvas(size: number, rounded: boolean): HTMLCanvasElement {
  const full = document.createElement('canvas')
  full.width = 512
  full.height = 512
  const fctx = full.getContext('2d')
  if (fctx) drawIcon(fctx)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  if (rounded) {
    ctx.beginPath()
    ctx.roundRect(0, 0, size, size, size * 0.22)
    ctx.clip()
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(full, 0, 0, size, size)
  return canvas
}

// ---------------------------------------------------------------- リンクプレビュー（1200×630）

const WIDTH = 1200
const HEIGHT = 630

/** 画面いっぱいの池。右で鯉3匹がエサに集まり、左に名前とひとこと */
function drawOgp(ctx: CanvasRenderingContext2D): void {
  const pond = createPond({ width: WIDTH, height: HEIGHT, random: createRandom(5), koiCount: 0 })
  // 落ち葉は鯉の近くに来ると、鯉が見えにくくなるので入れない
  pond.leaves = []
  const x = 860
  const y = 300
  const size = 230
  pond.fish = [
    koi({ variety: 'kohaku', seed: 51, x: x - size * 0.2, y: y + size * 0.05, heading: -0.2, length: size, bend: 0.3, phase: 0.8, mouth: 0.95 }),
    koi({ variety: 'ogon', seed: 52, x: x + size * 0.18, y: y - size * 0.1, heading: Math.PI - 0.5, length: size * 0.95, bend: -0.45, phase: 2.4, mouth: 0.7 }),
    koi({ variety: 'showa', seed: 53, x: x + size * 0.05, y: y + size * 0.24, heading: -Math.PI / 2 - 0.4, length: size * 0.9, bend: 0.55, phase: 1.7, mouth: 0.5, depth: 0.12 }),
  ]
  dropFood(pond, x, y)
  for (const one of pond.ripples) one.age = 0.45
  for (const one of pond.pellets) one.age = 1
  drawPond(ctx, pond, createWaterBackground(WIDTH, HEIGHT, 1), { reduceMotion: false, pixelRatio: 1, detail: 1, daylight: daylightAt(12 * 60) })

  // 文字が読めるよう、左側だけ少し暗くする
  const shade = ctx.createLinearGradient(0, 0, 640, 0)
  shade.addColorStop(0, 'rgba(6, 28, 34, 0.62)')
  shade.addColorStop(1, 'rgba(6, 28, 34, 0)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  ctx.save()
  ctx.fillStyle = '#eef7f4'
  ctx.textBaseline = 'alphabetic'
  ctx.shadowColor = 'rgba(0, 20, 26, 0.55)'
  ctx.shadowBlur = 18
  const left = 72
  const top = 270
  // タイトルと「コイにエサやるだけ」は、ゲームのタイトル画面と同じ手書きの文字。
  // 手書きは線が細いので、ぼかした影を小さくして、にじまないようにする。アドレスはこの字体に入っていない文字があるので、ふつうの字体
  ctx.shadowBlur = 10
  ctx.font = `128px ${HAND}`
  ctx.fillText(TITLE, left - 4, top)
  ctx.font = `58px ${HAND}`
  ctx.fillText(TAGLINE, left, top + 92)
  ctx.shadowBlur = 18
  ctx.globalAlpha = 0.7
  ctx.font = `500 22px ${SANS}`
  ctx.fillText('ta-tsu150.github.io/pond-simu', left, top + 156)
  ctx.restore()
}

// ---------------------------------------------------------------- 並べて表示し、求められたら保存する

/** public/ に置くファイルと、その大きさ */
const ICON_FILES = [
  { name: 'favicon-32', size: 32 },
  { name: 'apple-touch-icon', size: 180 },
  { name: 'icon-192', size: 192 },
] as const

const sheet = document.getElementById('sheet')
const saveTo = new URLSearchParams(window.location.search).get('save')
const saving: Promise<void>[] = []

/** 写真のような絵は JPEG のほうがずっと軽い（プレビュー画像は PNG だと 1MB を超える） */
function save(name: string, canvas: HTMLCanvasElement, type: 'png' | 'jpg' = 'png'): void {
  if (!saveTo) return
  saving.push(
    new Promise<void>((resolve) => {
      canvas.toBlob((blob) => {
        if (!blob) return resolve()
        fetch(`http://127.0.0.1:${saveTo}/${name}.${type}`, { method: 'POST', body: blob }).then(
          () => resolve(),
          () => resolve(),
        )
      }, type === 'png' ? 'image/png' : 'image/jpeg', 0.88)
    }),
  )
}

function figure(parent: HTMLElement, canvas: HTMLCanvasElement, caption: string): void {
  const box = document.createElement('figure')
  box.append(canvas)
  const label = document.createElement('figcaption')
  label.textContent = caption
  box.append(label)
  parent.append(box)
}

/** 手書きの文字を読みこんでから描く（読みこむ前に描くと、ふつうの字体で描かれてしまう） */
async function loadHandFont(): Promise<void> {
  const face = new FontFace('Yosugara Title', `url(${handFontUrl})`)
  document.fonts.add(await face.load())
}

if (sheet) void loadHandFont().then(() => drawSheet(sheet))

function drawSheet(sheet: HTMLElement): void {
  const iconTitle = document.createElement('h2')
  iconTitle.textContent = 'アイコン'
  sheet.append(iconTitle)
  const row = document.createElement('div')
  row.className = 'row'
  sheet.append(row)
  figure(row, iconCanvas(180, true), '180px（ホーム画面。角は端末が丸める）')
  figure(row, iconCanvas(48, true), '48px')
  figure(row, iconCanvas(32, false), '32px（タブ）')
  figure(row, iconCanvas(16, false), '16px')
  for (const file of ICON_FILES) save(file.name, iconCanvas(file.size, false))

  const ogpTitle = document.createElement('h2')
  ogpTitle.textContent = 'リンクのプレビュー（1200×630）'
  sheet.append(ogpTitle)
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  canvas.className = 'ogp'
  const ctx = canvas.getContext('2d')
  if (ctx) drawOgp(ctx)
  sheet.append(canvas)
  save('ogp', canvas, 'jpg')

  // 見比べ用の1枚（保存先は Docs/brand/ にしたいので、名前を分ける）
  const board = document.createElement('canvas')
  board.width = 640
  board.height = 260
  const bctx = board.getContext('2d')
  if (bctx) {
    bctx.fillStyle = '#2a2f31'
    bctx.fillRect(0, 0, board.width, board.height)
    bctx.drawImage(iconCanvas(180, true), 30, 40)
    bctx.drawImage(iconCanvas(96, true), 250, 124)
    bctx.drawImage(iconCanvas(48, true), 380, 172)
    bctx.drawImage(iconCanvas(32, false), 460, 188)
    bctx.drawImage(iconCanvas(16, false), 530, 204)
  }
  save('icon-board', board)

  void Promise.all(saving).then(() => {
    document.body.dataset.saved = String(saving.length)
  })
}
