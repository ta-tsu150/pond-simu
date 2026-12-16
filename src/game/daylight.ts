import { clamp } from './geometry'

/** 時間帯の光。池の上に、この色を掛け合わせて（乗算して）重ねる */
export interface Daylight {
  /** 掛け合わせる色。白（255, 255, 255）なら昼のまま */
  tint: [number, number, number]
  /** 水底の揺らぐ光の強さ（昼が 1）。夜はほとんど見えない */
  caustics: number
  /**
   * 重ねて明るくする（スクリーンで足す）色と、その濃さ。朝焼け・夕焼けの赤みは、掛け合わせるだけだと
   * 水の青緑に負けてくすんだ緑になるので、こちらで足す
   */
  glow: [number, number, number, number]
}

/**
 * 池の一日。開いたときは昼で、5分（池が動いている時間）ごとに、この並びの次の時刻の光へ1段ずつ移る。
 * 一回りで1時間。昼が長めで、夜は10分ほど。端末の時計は見ない（夜に開いても暗いところから始まらないように）
 */
export const DAYLIGHT_STEP_SECONDS = 5 * 60
export const DAYLIGHT_HOURS = [12, 14, 16, 17, 18, 19, 21, 2, 5, 6, 8, 10] as const
/** 次の段の光へ移るのにかける秒数。変わった瞬間に気づかないくらい、ゆっくり移る */
const DAYLIGHT_FADE_SECONDS = 20

/** 一日の中の、目印になる時刻（分）と、そのときの光。あいだの時刻は前後の目印から決める */
const NIGHT = { tint: [104, 122, 178], caustics: 0.12, glow: [120, 150, 210, 0.04] } satisfies Daylight
const DAY = { tint: [255, 255, 255], caustics: 1, glow: [255, 240, 210, 0] } satisfies Daylight

const KEYS: readonly ({ at: number } & Daylight)[] = [
  { at: 0, ...NIGHT },
  { at: 4 * 60, ...NIGHT },
  // 明け方。紫がかった薄明かり
  { at: 5 * 60, tint: [176, 160, 196], caustics: 0.3, glow: [255, 160, 170, 0.06] },
  // 朝焼け
  { at: 6 * 60, tint: [240, 222, 205], caustics: 0.7, glow: [255, 170, 120, 0.12] },
  { at: 7 * 60 + 30, ...DAY },
  { at: 15 * 60 + 30, ...DAY },
  // 夕方。だんだん橙色に
  { at: 17 * 60, tint: [245, 225, 200], caustics: 0.8, glow: [255, 170, 90, 0.1] },
  { at: 18 * 60, tint: [215, 180, 165], caustics: 0.45, glow: [255, 120, 60, 0.16] },
  // 日が沈んで、青い夕闇
  { at: 19 * 60, tint: [146, 138, 182], caustics: 0.2, glow: [200, 110, 140, 0.06] },
  { at: 20 * 60, ...NIGHT },
  { at: 24 * 60, ...NIGHT },
]

/** 池ができてからの秒数で決まる光。段が変わったところから、前の段の光と混ぜてゆっくり移る */
export function pondDaylight(time: number): Daylight {
  const count = DAYLIGHT_HOURS.length
  const step = Math.max(0, Math.floor(time / DAYLIGHT_STEP_SECONDS))
  const hourOf = (index: number) => DAYLIGHT_HOURS[((index % count) + count) % count] ?? 12
  const now = daylightAt(hourOf(step) * 60)
  if (step === 0) return now
  const t = clamp((time - step * DAYLIGHT_STEP_SECONDS) / DAYLIGHT_FADE_SECONDS, 0, 1)
  return mixDaylight(daylightAt(hourOf(step - 1) * 60), now, t * t * (3 - 2 * t))
}

/** その時刻（0:00 からの分）の光 */
export function daylightAt(minute: number): Daylight {
  const at = ((minute % 1440) + 1440) % 1440
  for (let i = 1; i < KEYS.length; i++) {
    const to = KEYS[i]
    const from = KEYS[i - 1]
    if (!to || !from || at > to.at) continue
    const t = clamp((at - from.at) / Math.max(1, to.at - from.at), 0, 1)
    return mixDaylight(from, to, t)
  }
  return { tint: DAY.tint, caustics: DAY.caustics, glow: DAY.glow }
}

/** 2つの光のあいだ。t が 0 なら from、1 なら to */
export function mixDaylight(from: Daylight, to: Daylight, t: number): Daylight {
  const tint = from.tint.map((value, i) => value + ((to.tint[i] ?? value) - value) * t) as [number, number, number]
  const glow = from.glow.map((value, i) => value + ((to.glow[i] ?? value) - value) * t) as [number, number, number, number]
  return { tint, caustics: from.caustics + (to.caustics - from.caustics) * t, glow }
}
