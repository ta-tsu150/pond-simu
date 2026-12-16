/**
 * 計算は 1/120 秒きざみで進める（固定タイムステップ）。
 * 画面の更新が 60Hz でも 120Hz でも魚の速さは変わらず、120Hz の端末でも1フレームに1回は計算が進むので動きが滑らか。
 */
export const STEP_SECONDS = 1 / 120

/** タブの切り替えなどで間が空いても、一度に進めるのはこの秒数まで。魚が瞬間移動しないように */
export const MAX_FRAME_SECONDS = 0.25

export interface Steps {
  /** このフレームで進める回数 */
  steps: number
  /** 端数。次のフレームに持ち越す秒数 */
  carry: number
}

export function takeSteps(carry: number, frameSeconds: number): Steps {
  const total = carry + clampFrame(frameSeconds)
  // 浮動小数の誤差で 0.0249999… が1回少なく数えられないよう、わずかに足してから切り捨てる
  const steps = Math.floor(total / STEP_SECONDS + 1e-9)
  return { steps, carry: Math.max(0, total - steps * STEP_SECONDS) }
}

function clampFrame(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 0) return 0
  return Math.min(seconds, MAX_FRAME_SECONDS)
}

/**
 * requestAnimationFrame でループを回す。タブが見えていないあいだは止めて、電池を使わない。
 * 戻り値を呼ぶと止まる。
 */
export function startLoop(update: (seconds: number) => void, draw: () => void): () => void {
  let frame = 0
  let last: number | null = null
  let carry = 0

  const tick = (now: number) => {
    if (last !== null) {
      const result = takeSteps(carry, (now - last) / 1000)
      carry = result.carry
      for (let i = 0; i < result.steps; i++) update(STEP_SECONDS)
    }
    last = now
    draw()
    frame = requestAnimationFrame(tick)
  }

  const onVisibilityChange = () => {
    if (document.hidden) {
      cancelAnimationFrame(frame)
      frame = 0
    } else if (frame === 0) {
      // 戻ってきたときは、離れていた時間を数えずに再開する
      last = null
      frame = requestAnimationFrame(tick)
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange)
  frame = requestAnimationFrame(tick)

  return () => {
    cancelAnimationFrame(frame)
    frame = 0
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
}
