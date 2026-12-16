import { describe, expect, it } from 'vitest'
import { createPace, watchPace } from './pace'

/** seconds 秒のあいだ、gap 秒おきに、work 秒かかるフレームを見張らせる */
function frames(seconds: number, gap: number, work: number): boolean {
  const pace = createPace()
  let lite = false
  for (let t = 0; t < seconds; t += gap) lite = watchPace(pace, gap, work)
  return lite
}

describe('重すぎるときに軽くする見張り', () => {
  it('1/60 秒で描けていれば、軽くしない', () => {
    expect(frames(20, 1 / 60, 0.004)).toBe(false)
  })

  it('低電力モードなどで 1/30 秒に抑えられていても、描くのが軽ければ軽くしない（スマホで水草が消えた不具合）', () => {
    expect(frames(60, 1 / 30, 0.005)).toBe(false)
  })

  it('間隔が長く、描くのにも時間がかかっているときは、2秒ほどで軽くする', () => {
    expect(frames(1.5, 1 / 25, 0.03)).toBe(false)
    expect(frames(4, 1 / 25, 0.03)).toBe(true)
  })

  it('タブを離れていたあいだの長い間隔は数えない', () => {
    const pace = createPace()
    for (let i = 0; i < 10; i++) watchPace(pace, 5, 0.03)
    expect(pace.lite).toBe(false)
  })
})
