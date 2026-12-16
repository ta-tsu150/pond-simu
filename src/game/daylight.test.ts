import { describe, expect, it } from 'vitest'
import { DAYLIGHT_HOURS, DAYLIGHT_STEP_SECONDS, daylightAt, pondDaylight } from './daylight'

const brightness = (tint: readonly number[]) => tint.reduce((sum, value) => sum + value, 0) / 3

describe('時間帯の光', () => {
  it('開いたときは昼の光で、5分たつまで変わらない', () => {
    expect(pondDaylight(0).tint).toEqual([255, 255, 255])
    expect(pondDaylight(DAYLIGHT_STEP_SECONDS - 1)).toEqual(pondDaylight(0))
  })

  it('5分ごとに1段ずつ進み、一回りのうちに夕方・夜・朝が来て、また昼に戻る', () => {
    const lights = DAYLIGHT_HOURS.map((_, i) => pondDaylight(i * DAYLIGHT_STEP_SECONDS + 60))
    const warm = lights.some(({ tint: [r, , b] }) => r > b + 40)
    const night = lights.filter(({ tint }) => brightness(tint) < 255 * 0.6)
    expect(warm).toBe(true)
    expect(night.length).toBeGreaterThanOrEqual(2)
    expect(pondDaylight(DAYLIGHT_HOURS.length * DAYLIGHT_STEP_SECONDS + 60)).toEqual(lights[0])
  })

  it('段が変わるときは、ゆっくり移る（1秒で色が 6 より大きく変わらない）', () => {
    for (let t = 0; t < DAYLIGHT_HOURS.length * DAYLIGHT_STEP_SECONDS; t += 1) {
      const now = pondDaylight(t).tint
      const next = pondDaylight(t + 1).tint
      for (let i = 0; i < 3; i++) expect(Math.abs((next[i] ?? 0) - (now[i] ?? 0))).toBeLessThan(6)
    }
  })

  it('夕方は暖かい色、夜は暗く青い', () => {
    const [r, , b] = daylightAt(17 * 60 + 30).tint
    expect(r).toBeGreaterThan(b + 40)
    const night = daylightAt(23 * 60).tint
    expect(night[2]).toBeGreaterThan(night[0])
    expect(daylightAt(1 * 60).caustics).toBeLessThan(0.2)
  })
})
