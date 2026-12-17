import { describe, expect, it } from 'vitest'
import type { Fish } from './fish'
import { STEP_SECONDS } from './loop'
import { createPond, dropFood, stepPond, type Pond } from './pond'
import { createRandom, type Random } from './random'
import { LEAVE_AFTER, LEAVE_GAP, MAX_KOI, mealsForNext } from './visitors'

function run(pond: Pond, random: Random, seconds: number, each?: () => void): void {
  const steps = Math.round(seconds / STEP_SECONDS)
  for (let i = 0; i < steps; i++) {
    stepPond(pond, random, STEP_SECONDS)
    each?.()
  }
}

function isInside(fish: Fish, pond: Pond): boolean {
  return fish.x >= 0 && fish.x <= pond.width && fish.y >= 0 && fish.y <= pond.height
}

/** 池の真ん中あたりにエサを落とし、食べられるまで待つ。これを count 回 */
function feed(pond: Pond, random: Random, count: number): void {
  for (let i = 0; i < count; i++) {
    dropFood(pond, pond.width * (0.4 + random() * 0.2), pond.height * (0.4 + random() * 0.2))
    run(pond, random, 6)
  }
}

describe('やって来る鯉', () => {
  it('エサを食べるとたまって、池の外から1匹入ってきて、池の中でふつうに泳ぐようになる', () => {
    const random = createRandom(3)
    const pond = createPond({ width: 400, height: 700, random, floaters: false })
    const before = pond.visits.progress
    feed(pond, random, mealsForNext(0) - 1)
    expect(pond.fish).toHaveLength(3)
    expect(pond.visits.progress).toBeGreaterThan(before)

    dropFood(pond, 200, 350)
    let newcomer: Fish | undefined
    let startedOutside = false
    run(pond, random, 6, () => {
      newcomer ??= pond.fish.find((one) => !one.resident)
      if (newcomer && !startedOutside) startedOutside = !isInside(newcomer, pond)
    })
    expect(newcomer).toBeDefined()
    expect(startedOutside).toBe(true)

    run(pond, random, 40)
    expect(newcomer?.travel).toBeNull()
    expect(newcomer && isInside(newcomer, pond)).toBe(true)
    expect(pond.fish).toHaveLength(4)
  })

  it('にぎやかになるほど、次の鯉に要るエサが増える', () => {
    expect(mealsForNext(1)).toBeGreaterThan(mealsForNext(0))
    expect(mealsForNext(5)).toBeGreaterThan(mealsForNext(1))
  })

  it('いくらエサをやっても、上限より増えない', () => {
    const random = createRandom(5)
    const pond = createPond({ width: 400, height: 700, random, floaters: false })
    for (let i = 0; i < 40; i++) {
      pond.visits.progress = 1000
      run(pond, random, 15)
    }
    expect(pond.fish.length).toBe(MAX_KOI)
    // いっぱいのあいだは、食べたぶんを先へためこまない
    expect(pond.visits.progress).toBeLessThanOrEqual(mealsForNext(MAX_KOI))
  })
})

describe('帰っていく鯉', () => {
  /** あとから来た鯉が n 匹いる池（入りきるまで泳がせておく） */
  function pondWithVisitors(n: number, seed: number): { pond: Pond; random: Random } {
    const random = createRandom(seed)
    const pond = createPond({ width: 400, height: 700, random, floaters: false })
    for (let i = 0; i < n; i++) {
      pond.visits.progress = 1000
      run(pond, random, 15)
    }
    run(pond, random, 30)
    pond.visits.progress = 0
    pond.visits.idle = 0
    return { pond, random }
  }

  it('しばらくエサをやらないと、あとから来た鯉が1匹ずつ岸の外へ帰り、はじめの3匹は残る', () => {
    const { pond, random } = pondWithVisitors(3, 7)
    expect(pond.fish).toHaveLength(6)

    // 帰りはじめるまでは誰も帰らない
    run(pond, random, LEAVE_AFTER - 5)
    expect(pond.fish.some((one) => one.travel?.kind === 'leaving')).toBe(false)

    let wentOutside = false
    run(pond, random, 40, () => {
      const leaver = pond.fish.find((one) => one.travel?.kind === 'leaving')
      if (leaver && !isInside(leaver, pond)) wentOutside = true
    })
    expect(wentOutside).toBe(true)
    expect(pond.fish).toHaveLength(5)

    // 一度にではなく、間をあけて1匹ずつ
    run(pond, random, LEAVE_GAP * 2 + 40)
    expect(pond.fish).toHaveLength(3)
    expect(pond.fish.every((one) => one.resident)).toBe(true)

    // はじめからいる鯉は、いつまでも帰らない
    run(pond, random, 600)
    expect(pond.fish).toHaveLength(3)
    expect(pond.fish.every((one) => isInside(one, pond))).toBe(true)
  })

  it('帰る途中でもエサが落ちてくると、引き返してくる', () => {
    const { pond, random } = pondWithVisitors(1, 11)
    run(pond, random, LEAVE_AFTER + 1)
    const leaver = pond.fish.find((one) => one.travel?.kind === 'leaving')
    expect(leaver).toBeDefined()

    dropFood(pond, 200, 350)
    run(pond, random, 3)
    expect(leaver?.travel?.kind).not.toBe('leaving')
    run(pond, random, 30)
    expect(pond.fish).toContain(leaver)
    expect(leaver && isInside(leaver, pond)).toBe(true)
  })

  it('エサを食べているあいだは帰らない', () => {
    const { pond, random } = pondWithVisitors(2, 13)
    for (let i = 0; i < 12; i++) {
      pond.visits.progress = 0
      dropFood(pond, 200, 350)
      run(pond, random, 40)
    }
    expect(pond.fish).toHaveLength(5)
  })
})
