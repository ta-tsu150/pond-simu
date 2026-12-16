import { describe, expect, it } from 'vitest'
import { STEP_SECONDS } from './loop'
import { createPond, stepPond, type Pond } from './pond'
import { createRandom, type Random } from './random'
import { CALM_SECONDS, createWeather, startWeather, stepWeather, weatherStrength, windAt } from './weather'

function run(pond: Pond, random: Random, seconds: number, each?: () => void): void {
  const steps = Math.round(seconds / STEP_SECONDS)
  for (let i = 0; i < steps; i++) {
    stepPond(pond, random, STEP_SECONDS)
    each?.()
  }
}

describe('天気', () => {
  it('雨や風はまれにしか来ない。穏やかな時間は20分より短くならない', () => {
    const random = createRandom(1)
    const weather = createWeather(random)
    let events = 0
    let calmFor = 0
    let shortestCalm = Infinity
    let before = weather.kind
    // 6時間ぶん
    for (let t = 0; t < 6 * 60 * 60; t++) {
      stepWeather(weather, random, 1)
      if (weather.kind === 'calm') calmFor += 1
      if (weather.kind !== before) {
        if (weather.kind !== 'calm') {
          events += 1
          shortestCalm = Math.min(shortestCalm, calmFor)
          calmFor = 0
        }
        before = weather.kind
      }
    }
    expect(events).toBeGreaterThanOrEqual(5)
    expect(events).toBeLessThanOrEqual(18)
    expect(shortestCalm).toBeGreaterThanOrEqual(CALM_SECONDS.min - 1)
  })

  it('雨や風は急に始まったり止んだりせず、なめらかに強まって弱まる', () => {
    const random = createRandom(2)
    for (const kind of ['rain', 'wind'] as const) {
      const weather = createWeather(random)
      startWeather(weather, kind, random)
      expect(weatherStrength(weather)).toBe(0)
      let last = 0
      let biggestJump = 0
      let peak = 0
      while (weather.kind === kind) {
        stepWeather(weather, random, STEP_SECONDS)
        const now = weatherStrength(weather)
        biggestJump = Math.max(biggestJump, Math.abs(now - last))
        peak = Math.max(peak, now)
        last = now
      }
      expect(peak).toBe(1)
      expect(biggestJump).toBeLessThan(0.002)
    }
  })

  it('雨が降ると、あちこちに雨粒の小さな波紋ができる', () => {
    const random = createRandom(3)
    const pond = createPond({ width: 375, height: 812, random, koiCount: 0 })
    startWeather(pond.weather, 'rain', random)
    pond.weather.time = 20
    run(pond, random, 3)
    const drops = pond.ripples.filter((ripple) => ripple.radius < 20)
    expect(drops.length).toBeGreaterThan(20)
    const left = drops.filter((ripple) => ripple.x < 187).length
    expect(left).toBeGreaterThan(drops.length * 0.2)
    expect(left).toBeLessThan(drops.length * 0.8)
  })

  it('風が吹くと、落ち葉は風下へ流されるが、池の外へは出ない。睡蓮の葉は茎につながったまま', () => {
    const random = createRandom(4)
    const pond = createPond({ width: 375, height: 812, random, koiCount: 0 })
    startWeather(pond.weather, 'wind', random)
    pond.weather.windAngle = 0
    pond.weather.length = 60
    const startX = pond.leaves.map((leaf) => leaf.x)
    let farthestPad = 0
    let biggestJump = 0
    const lastSpeed = pond.leaves.map((leaf) => Math.hypot(leaf.vx, leaf.vy))
    run(pond, random, 25, () => {
      for (const pad of pond.pads) farthestPad = Math.max(farthestPad, Math.hypot(pad.x - pad.anchorX, pad.y - pad.anchorY) / pad.radius)
      pond.leaves.forEach((leaf, i) => {
        expect(leaf.x).toBeGreaterThanOrEqual(0)
        expect(leaf.x).toBeLessThanOrEqual(375)
        const speed = Math.hypot(leaf.vx, leaf.vy)
        biggestJump = Math.max(biggestJump, Math.abs(speed - (lastSpeed[i] ?? 0)))
        lastSpeed[i] = speed
      })
    })
    pond.leaves.forEach((leaf, i) => {
      // 右へ吹く風で、右へ流れたか、もう右の岸の近くにいる
      expect(leaf.x > (startX[i] ?? 0) + 30 || leaf.x > 375 - leaf.length * 2).toBe(true)
    })
    expect(farthestPad).toBeLessThan(0.8)
    // 1/120 秒で速さが 1 px/秒 より大きく変わらない（カクッと流されない）
    expect(biggestJump).toBeLessThan(1)
  })

  it('風の強さは一定ではなく、強まったり弱まったりする', () => {
    const random = createRandom(5)
    const weather = createWeather(random)
    startWeather(weather, 'wind', random)
    weather.time = 15
    weather.length = 100
    const speeds = Array.from({ length: 40 }, (_, i) => Math.hypot(windAt(weather, i * 0.5, 90).x, windAt(weather, i * 0.5, 90).y))
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(8)
  })
})
