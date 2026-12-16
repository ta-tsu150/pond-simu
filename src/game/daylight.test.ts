import { describe, expect, it } from 'vitest'
import { daylightAt, daylightMinute } from './daylight'

const brightness = (minute: number) => daylightAt(minute).tint.reduce((sum, value) => sum + value, 0) / 3

describe('時間帯の光', () => {
  it('光が変わるのは5分ごと。そのあいだは同じ光', () => {
    expect(daylightMinute(17, 0)).toBe(1020)
    expect(daylightMinute(17, 4.9)).toBe(1020)
    expect(daylightMinute(17, 5)).toBe(1025)
    expect(daylightAt(daylightMinute(17, 1))).toEqual(daylightAt(daylightMinute(17, 3)))
  })

  it('昼は何も重ねず、夕方は暖かい色、夜は暗く青い', () => {
    expect(daylightAt(12 * 60).tint).toEqual([255, 255, 255])
    const [r, , b] = daylightAt(17 * 60 + 30).tint
    expect(r).toBeGreaterThan(b + 40)
    const night = daylightAt(23 * 60).tint
    expect(night[2]).toBeGreaterThan(night[0])
    expect(brightness(23 * 60)).toBeLessThan(brightness(12 * 60) * 0.6)
    expect(daylightAt(1 * 60).caustics).toBeLessThan(0.2)
  })

  it('5分ごとの変わり方は小さく、真夜中もつながっている', () => {
    for (let minute = 0; minute < 1440; minute += 5) {
      const now = daylightAt(minute)
      const next = daylightAt(minute + 5)
      for (let i = 0; i < 3; i++) expect(Math.abs((next.tint[i] ?? 0) - (now.tint[i] ?? 0))).toBeLessThan(12)
    }
    expect(daylightAt(1440)).toEqual(daylightAt(0))
  })
})
