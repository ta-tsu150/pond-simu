import { daylightAt, pondDaylight } from '../game/daylight'
import { startLoop } from '../game/loop'
import { createPace, watchPace } from '../game/pace'
import { createPond, dropFood, resizePond, stepPond, takeEvents, touchWater } from '../game/pond'
import { createRandom } from '../game/random'
import { RAMP_SECONDS, rainStrength, startWeather, windAt } from '../game/weather'
import { createWaterBackground, drawPond } from '../render/drawPond'
import { createSound } from './sound'

/** Canvas の解像度は devicePixelRatio に合わせるが、2 まで。3 の端末で描く量が倍以上になるのを避ける */
const MAX_PIXEL_RATIO = 2

export interface PondControl {
  /**
   * はじめるタップで呼ぶ。音を鳴らせるようにし、触れたところ（画面の座標。なければ池の真ん中）に波紋を広げる。
   * ブラウザは人が触れたときにしか音を出させないので、タップの処理の中でそのまま呼ぶ
   */
  start(point: { x: number; y: number } | null): void
  setMuted(muted: boolean): void
  /** 止めて、つないだものをすべて外す */
  stop(): void
}

/**
 * 池を Canvas につなぐ：大きさの追従、タップ・クリック・キーでのエサやり、音、ループの開始。
 */
export function mountPond(canvas: HTMLCanvasElement, options: { muted: boolean; onFeed: () => void }): PondControl {
  const ctx = canvas.getContext('2d')
  if (!ctx) return { start: () => {}, setMuted: () => {}, stop: () => {} }
  const sound = createSound(options.muted)

  const random = createRandom(randomSeed())
  const size = canvas.getBoundingClientRect()
  const pond = createPond({ width: Math.max(1, size.width), height: Math.max(1, size.height), random })
  let pixelRatio = 1
  let background = createWaterBackground(pond.width, pond.height, pixelRatio)

  // 見た目を確かめるための切り替え。?weather=rain や ?weather=wind で雨・風をすぐ呼び、?hour=19.5 でその時刻の光に止める
  const params = new URLSearchParams(window.location.search)
  const weather = params.get('weather')
  if (weather === 'rain' || weather === 'wind') {
    // 強まるのを待たずに、はじめから本降り（強い風）にする
    startWeather(pond.weather, weather, random)
    pond.weather.time = RAMP_SECONDS
  }
  const hourParam = Number(params.get('hour'))
  const fixedLight = params.has('hour') && Number.isFinite(hourParam) ? daylightAt(hourParam * 60) : null

  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect()
    if (width === 0 || height === 0) return
    pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
    canvas.width = Math.round(width * pixelRatio)
    canvas.height = Math.round(height * pixelRatio)
    resizePond(pond, width, height)
    background = createWaterBackground(width, height, pixelRatio)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  const feedAt = (x: number, y: number) => {
    // ブラウザは、人が触れたときにしか音を出させない。エサをやるタップで音を出せるようにする
    sound.unlock()
    if (dropFood(pond, x, y)) options.onFeed()
  }
  const onVisibilityChange = () => sound.setHidden(document.hidden)
  document.addEventListener('visibilitychange', onVisibilityChange)
  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary) return
    const box = canvas.getBoundingClientRect()
    feedAt(event.clientX - box.left, event.clientY - box.top)
  }
  // キーボードでは、池の真ん中あたりにエサを落とす
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    feedAt(pond.width * (0.3 + random() * 0.4), pond.height * (0.3 + random() * 0.4))
  }
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('keydown', onKeyDown)

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  // 重すぎないかの見張り。間隔だけでなく、計算と描くのに実際にかかった時間も測る（src/game/pace.ts）
  const pace = createPace()
  const debug = params.has('debug')
  let lastFrame = 0
  let work = 0
  let detail = 1
  const stopLoop = startLoop(
    (seconds) => {
      const start = performance.now()
      stepPond(pond, random, seconds)
      work += performance.now() - start
    },
    () => {
      const start = performance.now()
      const gap = lastFrame > 0 ? (start - lastFrame) / 1000 : 0
      lastFrame = start
      // 前のフレームの仕事の量で見張る。軽くすると決まったら、1.5秒かけて細かい演出を薄くしていく
      const lite = watchPace(pace, gap, work / 1000)
      detail = lite ? Math.max(0, detail - Math.min(gap, 0.25) / 1.5) : 1
      work = 0

      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      for (const event of takeEvents(pond)) sound.play(event, pond.width)
      const wind = windAt(pond.weather, pond.time, 1)
      const daylight = fixedLight ?? pondDaylight(pond.time)
      // 夜らしさは、水底の光の強さから決める（昼 1・夕方 0.45・夜 0.12）。夕方の途中からカエルが鳴きはじめる
      const night = Math.min(1, Math.max(0, (0.8 - daylight.caustics) / 0.6))
      sound.update({ rain: rainStrength(pond.weather), wind: Math.min(1, Math.hypot(wind.x, wind.y) / 0.4), night })
      drawPond(ctx, pond, background, { reduceMotion: reduceMotion.matches, pixelRatio, detail, daylight })
      if (debug) drawDebug(ctx, pace.interval, pace.work, detail)
      work += performance.now() - start
    },
  )

  return {
    start: (point) => {
      sound.unlock()
      const box = canvas.getBoundingClientRect()
      const x = point ? point.x - box.left : pond.width / 2
      const y = point ? point.y - box.top : pond.height / 2
      touchWater(pond, x, y)
    },
    setMuted: (muted) => sound.setMuted(muted),
    stop: () => {
      stopLoop()
      observer.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      sound.dispose()
    },
  }
}

/** ?debug を付けて開いたとき、左上に、フレームの間隔・1フレームの仕事の時間・細かい演出の量を出す（スマホで重さを調べる用） */
function drawDebug(ctx: CanvasRenderingContext2D, interval: number, work: number, detail: number): void {
  const text = `${Math.round(1 / interval)}fps  ${(work * 1000).toFixed(1)}ms  detail ${detail.toFixed(2)}`
  ctx.font = '12px system-ui, sans-serif'
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
  ctx.fillRect(8, 8, ctx.measureText(text).width + 12, 20)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(text, 14, 22)
}

/** 開くたびに違う鯉が来るように。段階2で保存するようになったら、保存した池を読み込む */
function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? Date.now()
}
