import { daylightAt, daylightMinute, mixDaylight, type Daylight } from '../game/daylight'
import { startLoop } from '../game/loop'
import { createPond, dropFood, resizePond, stepPond, takeEvents } from '../game/pond'
import { createRandom } from '../game/random'
import { RAMP_SECONDS, rainStrength, startWeather, windAt } from '../game/weather'
import { createWaterBackground, drawPond } from '../render/drawPond'
import { createSound } from './sound'

/** Canvas の解像度は devicePixelRatio に合わせるが、2 まで。3 の端末で描く量が倍以上になるのを避ける */
const MAX_PIXEL_RATIO = 2

export interface PondControl {
  setMuted(muted: boolean): void
  /** 止めて、つないだものをすべて外す */
  stop(): void
}

/**
 * 池を Canvas につなぐ：大きさの追従、タップ・クリック・キーでのエサやり、音、ループの開始。
 */
export function mountPond(canvas: HTMLCanvasElement, options: { muted: boolean; onFeed: () => void }): PondControl {
  const ctx = canvas.getContext('2d')
  if (!ctx) return { setMuted: () => {}, stop: () => {} }
  const sound = createSound(options.muted)

  const random = createRandom(randomSeed())
  const size = canvas.getBoundingClientRect()
  const pond = createPond({ width: Math.max(1, size.width), height: Math.max(1, size.height), random })
  let pixelRatio = 1
  let background = createWaterBackground(pond.width, pond.height, pixelRatio)

  // 見た目を確かめるための切り替え。?weather=rain や ?weather=wind で雨・風をすぐ呼び、?hour=19.5 で時刻を決める
  const params = new URLSearchParams(window.location.search)
  const weather = params.get('weather')
  if (weather === 'rain' || weather === 'wind') {
    // 強まるのを待たずに、はじめから本降り（強い風）にする
    startWeather(pond.weather, weather, random)
    pond.weather.time = RAMP_SECONDS
  }
  const hourParam = Number(params.get('hour'))
  const daylight = createDaylightWatch(params.has('hour') && Number.isFinite(hourParam) ? hourParam : null)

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
  const pace = createPaceWatch()
  const stopLoop = startLoop(
    (seconds) => stepPond(pond, random, seconds),
    () => {
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      const now = performance.now()
      for (const event of takeEvents(pond)) sound.play(event, pond.width)
      const wind = windAt(pond.weather, pond.time, 1)
      sound.setWeather(rainStrength(pond.weather), Math.min(1, Math.hypot(wind.x, wind.y) / 0.4))
      drawPond(ctx, pond, background, { reduceMotion: reduceMotion.matches, pixelRatio, lite: pace(now), daylight: daylight(now) })
    },
  )

  return {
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

/** 時間帯の光が次の5分の光へ移るのにかける時間。ゆっくり移して、変わった瞬間に気づかないようにする */
const DAYLIGHT_FADE_MS = 20_000

/**
 * 時計を見て、時間帯の光を返す。光が変わるのは5分ごとで、変わるときは20秒かけて移る。
 * 時計を読むのは1秒に1回だけ。fixedHour を渡すと、その時刻のまま止める
 */
function createDaylightWatch(fixedHour: number | null): (now: number) => Daylight {
  let minute = -1
  let checkedAt = -Infinity
  let from: Daylight = daylightAt(0)
  let to: Daylight = from
  let shown: Daylight = from
  let changedAt = -Infinity
  return (now) => {
    if (now - checkedAt >= 1000) {
      checkedAt = now
      const clock = new Date()
      const next =
        fixedHour === null
          ? daylightMinute(clock.getHours(), clock.getMinutes())
          : daylightMinute(Math.floor(fixedHour), (fixedHour % 1) * 60)
      if (next !== minute) {
        // 最初の1回は、移らずにすぐその光にする
        from = minute < 0 ? daylightAt(next) : shown
        to = daylightAt(next)
        changedAt = now
        minute = next
      }
    }
    const t = Math.min(1, (now - changedAt) / DAYLIGHT_FADE_MS)
    shown = mixDaylight(from, to, t * t * (3 - 2 * t))
    return shown
  }
}

/**
 * 描くのが端末に重すぎないかを見張る。フレームの間隔の平均が 1/45 秒より長い状態が2秒続いたら、
 * それ以降は軽くして描く（戻さない。行ったり来たりすると、演出がちらつくため）。
 * タブを離れたあとの長い間隔は数えない
 */
function createPaceWatch(): (now: number) => boolean {
  let last = 0
  let average = 1 / 60
  let slowFor = 0
  let lite = false
  return (now) => {
    const gap = (now - last) / 1000
    last = now
    if (lite || gap <= 0 || gap > 0.25) return lite
    average += (gap - average) * 0.1
    slowFor = average > 1 / 45 ? slowFor + gap : 0
    if (slowFor > 2) lite = true
    return lite
  }
}

/** 開くたびに違う鯉が来るように。段階2で保存するようになったら、保存した池を読み込む */
function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? Date.now()
}
