export interface Point {
  x: number
  y: number
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** from から to へ回るときの、いちばん小さい角度（-π〜π） */
export function angleDifference(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2)
  if (turn > Math.PI) return turn - Math.PI * 2
  if (turn < -Math.PI) return turn + Math.PI * 2
  return turn
}
