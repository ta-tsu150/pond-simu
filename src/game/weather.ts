import { clamp } from './geometry'
import { between, type Random } from './random'

/** 池の天気。ふだんは穏やかで、ごくまれに雨か風が来る */
export type WeatherKind = 'calm' | 'rain' | 'wind'

export interface Weather {
  kind: WeatherKind
  /** 今の天気になってからの秒数 */
  time: number
  /** 今の天気が続く秒数 */
  length: number
  /** 風が吹いていく向き（ラジアン） */
  windAngle: number
}

/** 穏やかな時間の長さ（秒）。雨や風は、この長さの合間にしか来ない */
export const CALM_SECONDS = { min: 20 * 60, max: 45 * 60 } as const
const RAIN_SECONDS = { min: 50, max: 100 } as const
const WIND_SECONDS = { min: 25, max: 50 } as const
/** 雨や風が強まるまで・弱まって止むまでの秒数。急に降り出したり止んだりしない */
export const RAMP_SECONDS = 10

export function createWeather(random: Random): Weather {
  return { kind: 'calm', time: 0, length: between(random, CALM_SECONDS.min, CALM_SECONDS.max), windAngle: 0 }
}

/** 天気を進める。今の天気が終わったら、穏やかな時間と、雨か風を交互にくり返す */
export function stepWeather(weather: Weather, random: Random, seconds: number): void {
  weather.time += seconds
  if (weather.time < weather.length) return
  if (weather.kind === 'calm') startWeather(weather, random() < 0.5 ? 'rain' : 'wind', random)
  else startWeather(weather, 'calm', random)
}

/** 天気を切り替える。テストや、見た目を確かめるときに雨や風を呼ぶのにも使う */
export function startWeather(weather: Weather, kind: WeatherKind, random: Random): void {
  const span = kind === 'calm' ? CALM_SECONDS : kind === 'rain' ? RAIN_SECONDS : WIND_SECONDS
  weather.kind = kind
  weather.time = 0
  weather.length = between(random, span.min, span.max)
  if (kind === 'wind') weather.windAngle = random() * Math.PI * 2
}

/** 雨や風の強さ（0〜1）。来はじめと終わりぎわは、なめらかに強まり、弱まる */
export function weatherStrength(weather: Weather): number {
  if (weather.kind === 'calm') return 0
  const ramp = clamp(Math.min(weather.time, weather.length - weather.time) / RAMP_SECONDS, 0, 1)
  return ramp * ramp * (3 - 2 * ramp)
}

export function rainStrength(weather: Weather): number {
  return weather.kind === 'rain' ? weatherStrength(weather) : 0
}

/**
 * 水面を吹く風の速さ（px/秒）。強さは一定ではなく、ゆっくり強まったり弱まったりする（突風）。
 * scale は鯉の体長。画面の大きさが違っても、同じくらいに流れて見えるように
 */
export function windAt(weather: Weather, time: number, scale: number): { x: number; y: number } {
  if (weather.kind !== 'wind') return { x: 0, y: 0 }
  const gust = 0.65 + 0.2 * Math.sin(time * 0.9) + 0.15 * Math.sin(time * 2.3 + 1.1)
  const speed = weatherStrength(weather) * gust * scale * 0.4
  return { x: Math.cos(weather.windAngle) * speed, y: Math.sin(weather.windAngle) * speed }
}
