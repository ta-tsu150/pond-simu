import { describe, expect, it } from 'vitest'
import { MAX_FRAME_SECONDS, STEP_SECONDS, takeSteps } from './loop'

describe('takeSteps', () => {
  it('60Hz の1フレームで2回、120Hz の1フレームで1回進める', () => {
    expect(takeSteps(0, 1 / 60).steps).toBe(2)
    expect(takeSteps(0, 1 / 120).steps).toBe(1)
  })

  it('端数は次のフレームに持ち越す', () => {
    const first = takeSteps(0, STEP_SECONDS * 1.5)
    expect(first.steps).toBe(1)
    const second = takeSteps(first.carry, STEP_SECONDS * 0.5)
    expect(second.steps).toBe(1)
    expect(second.carry).toBeCloseTo(0)
  })

  it('間が空いても、一度に進めるのは上限まで', () => {
    expect(takeSteps(0, 10).steps).toBe(Math.floor(MAX_FRAME_SECONDS / STEP_SECONDS + 1e-9))
  })

  it('負の値や NaN では進めない', () => {
    expect(takeSteps(0, -1).steps).toBe(0)
    expect(takeSteps(0, Number.NaN).steps).toBe(0)
  })
})
