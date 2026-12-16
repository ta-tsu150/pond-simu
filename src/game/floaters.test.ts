import { describe, expect, it } from 'vitest'
import { distance } from './geometry'
import { STEP_SECONDS } from './loop'
import { createPond, dropFood, resizePond, stepPond, type Pond } from './pond'
import { createRandom, type Random } from './random'

function run(pond: Pond, random: Random, seconds: number, each?: () => void): void {
  const steps = Math.round(seconds / STEP_SECONDS)
  for (let i = 0; i < steps; i++) {
    stepPond(pond, random, STEP_SECONDS)
    each?.()
  }
}

describe('睡蓮の葉と落ち葉', () => {
  it('スマホでは睡蓮の葉が1かたまり、PC では2かたまり。どのかたまりにも花が1つ', () => {
    const phone = createPond({ width: 375, height: 812, random: createRandom(1) })
    const pc = createPond({ width: 1280, height: 800, random: createRandom(1) })
    expect(phone.pads.length).toBeGreaterThanOrEqual(2)
    expect(phone.pads.length).toBeLessThanOrEqual(3)
    expect(phone.pads.filter((pad) => pad.flower)).toHaveLength(1)
    expect(pc.pads.filter((pad) => pad.flower)).toHaveLength(2)
    expect(phone.leaves).toHaveLength(2)
    expect(pc.leaves).toHaveLength(3)
  })

  it('睡蓮の葉は岸の近くにあり、真ん中（エサをやる場所）をふさがない', () => {
    for (let seed = 0; seed < 20; seed++) {
      const pond = createPond({ width: 375, height: 812, random: createRandom(seed) })
      for (const pad of pond.pads) {
        const center = { x: pond.width / 2, y: pond.height / 2 }
        expect(distance(pad, center) - pad.radius).toBeGreaterThan(Math.min(pond.width, pond.height) * 0.2)
      }
    }
  })

  it('長いあいだ漂っても、落ち葉は池から出ず、睡蓮の葉はもとの場所から離れない', () => {
    const random = createRandom(8)
    const pond = createPond({ width: 375, height: 812, random })
    const anchors = pond.pads.map((pad) => ({ x: pad.x, y: pad.y, radius: pad.radius }))
    run(pond, random, 180, () => {
      for (const leaf of pond.leaves) {
        expect(leaf.x).toBeGreaterThanOrEqual(0)
        expect(leaf.x).toBeLessThanOrEqual(pond.width)
        expect(leaf.y).toBeGreaterThanOrEqual(0)
        expect(leaf.y).toBeLessThanOrEqual(pond.height)
      }
    })
    pond.pads.forEach((pad, i) => {
      const anchor = anchors[i]
      if (!anchor) throw new Error('pad is missing')
      expect(distance(pad, anchor)).toBeLessThan(anchor.radius * 0.2)
    })
  })

  it('水面近くを泳ぐ魚がそばを通ると、落ち葉は押しのけられる', () => {
    const random = createRandom(2)
    const pond = createPond({ width: 375, height: 812, random, koiCount: 1 })
    const fish = pond.fish[0]
    const leaf = pond.leaves[0]
    if (!fish || !leaf) throw new Error('setup failed')
    leaf.x = 200
    leaf.y = 400
    fish.depth = 0
    fish.depthGoal = 0
    fish.x = 200 - fish.length * 0.2
    fish.y = 400
    const before = Math.hypot(leaf.vx, leaf.vy)
    stepPond(pond, random, STEP_SECONDS)
    expect(Math.hypot(leaf.vx, leaf.vy)).toBeGreaterThan(before)
  })

  it('画面の大きさが変わっても、睡蓮の葉は池に対して同じ位置にある', () => {
    const random = createRandom(3)
    const pond = createPond({ width: 1280, height: 800, random })
    const pad = pond.pads[0]
    if (!pad) throw new Error('no pad')
    const ratio = { x: pad.anchorX / 1280, y: pad.anchorY / 800 }
    resizePond(pond, 375, 812)
    expect(pad.anchorX / 375).toBeCloseTo(ratio.x)
    expect(pad.anchorY / 812).toBeCloseTo(ratio.y)
  })
})

describe('泡と航跡', () => {
  it('エサを食べると泡が出て、しばらくするとはじけて消える', () => {
    const random = createRandom(7)
    const pond = createPond({ width: 375, height: 812, random })
    dropFood(pond, 187, 406)
    let most = 0
    let eatenAt = -1
    run(pond, random, 8, () => {
      if (eatenAt < 0 && pond.fish.some((fish) => fish.eaten > 0)) {
        eatenAt = pond.time
        most = pond.bubbles.length
      }
    })
    expect(eatenAt).toBeGreaterThan(0)
    expect(most).toBeGreaterThanOrEqual(4)
    // 泡は 2 秒もたない。食べてから時間がたてば、えらから出るぶんだけになる
    expect(pond.bubbles.length).toBeLessThan(most)
  })

  it('水面近くを速く泳ぐと航跡の波紋が出て、深いところでは出ない', () => {
    const shallow = createPond({ width: 375, height: 812, random: createRandom(1), koiCount: 1, floaters: false })
    const deep = createPond({ width: 375, height: 812, random: createRandom(1), koiCount: 1, floaters: false })
    for (const [pond, depth] of [
      [shallow, 0],
      [deep, 0.8],
    ] as const) {
      const fish = pond.fish[0]
      if (!fish) throw new Error('no fish')
      const random = createRandom(5)
      run(pond, random, 3, () => {
        fish.depth = depth
        fish.depthGoal = depth
        fish.speed = fish.length * 0.6
      })
    }
    expect(shallow.ripples.length).toBeGreaterThan(3)
    expect(deep.ripples).toHaveLength(0)
  })
})
