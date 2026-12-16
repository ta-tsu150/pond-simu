import { describe, expect, it } from 'vitest'
import { createKoiPattern, KOI_VARIETIES } from './koiPattern'
import { createRandom } from './random'

describe('createKoiPattern', () => {
  it('同じシードからは同じ模様になる', () => {
    expect(createKoiPattern(createRandom(42))).toEqual(createKoiPattern(createRandom(42)))
  })

  it('シードが違えば模様も違う', () => {
    const patterns = Array.from({ length: 5 }, (_, seed) => createKoiPattern(createRandom(seed), 'kohaku'))
    const unique = new Set(patterns.map((pattern) => JSON.stringify(pattern.spots)))
    expect(unique.size).toBe(5)
  })

  it.each(KOI_VARIETIES)('%s の模様は体の上に収まる', (variety) => {
    for (let seed = 0; seed < 20; seed++) {
      const pattern = createKoiPattern(createRandom(seed), variety)
      expect(pattern.variety).toBe(variety)
      for (const spot of pattern.spots) {
        expect(spot.u).toBeGreaterThanOrEqual(-0.1)
        expect(spot.u).toBeLessThanOrEqual(1)
        expect(Math.abs(spot.v)).toBeLessThanOrEqual(1)
        expect(spot.r).toBeGreaterThan(0)
      }
    }
  })

  it('黄金は模様がなく、光沢がある', () => {
    const pattern = createKoiPattern(createRandom(1), 'ogon')
    expect(pattern.spots).toHaveLength(0)
    expect(pattern.sheen).toBe(true)
  })
})
