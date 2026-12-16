import { PELLET_LIFE, type Pond, type Ripple } from '../game/pond'
import { drawFish } from './drawFish'

export interface DrawOptions {
  /** 「視差効果を減らす」の設定。波紋を控えめにする */
  reduceMotion: boolean
}

/**
 * 水面の背景は大きさが変わったときだけ描き、毎フレームはそれを貼るだけにする。
 * 戻り値は device pixel の大きさのキャンバス。
 */
export function createWaterBackground(width: number, height: number, pixelRatio: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * pixelRatio))
  canvas.height = Math.max(1, Math.round(height * pixelRatio))
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.scale(pixelRatio, pixelRatio)

  const reach = Math.hypot(width, height) / 2
  const depth = ctx.createRadialGradient(width * 0.45, height * 0.4, 0, width / 2, height / 2, reach)
  depth.addColorStop(0, '#2d7a83')
  depth.addColorStop(0.55, '#1a5560')
  depth.addColorStop(1, '#0c2f38')
  ctx.fillStyle = depth
  ctx.fillRect(0, 0, width, height)

  // 岸の近くは浅く、少し緑がかる
  const shore = ctx.createRadialGradient(width / 2, height / 2, reach * 0.7, width / 2, height / 2, reach * 1.05)
  shore.addColorStop(0, 'rgba(60, 96, 60, 0)')
  shore.addColorStop(1, 'rgba(60, 96, 60, 0.35)')
  ctx.fillStyle = shore
  ctx.fillRect(0, 0, width, height)
  return canvas
}

export function drawPond(ctx: CanvasRenderingContext2D, pond: Pond, background: CanvasImageSource, options: DrawOptions): void {
  ctx.drawImage(background, 0, 0, pond.width, pond.height)

  // 大きい魚から先に描いて、小さい魚が上に重なるようにする
  const fishByDepth = [...pond.fish].sort((a, b) => b.length - a.length)
  for (const fish of fishByDepth) drawFish(ctx, fish)

  for (const pellet of pond.pellets) {
    // 沈みはじめたら薄くなる
    const fade = Math.min(1, (PELLET_LIFE - pellet.age) / 3)
    ctx.globalAlpha = fade
    ctx.fillStyle = '#9c6a34'
    ctx.beginPath()
    ctx.arc(pellet.x, pellet.y, 3.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#d6a466'
    ctx.beginPath()
    ctx.arc(pellet.x - 1, pellet.y - 1, 1.3, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  for (const ripple of pond.ripples) drawRipple(ctx, ripple, options)
}

function drawRipple(ctx: CanvasRenderingContext2D, ripple: Ripple, options: DrawOptions): void {
  const t = ripple.age / ripple.life
  const spread = 1 - (1 - t) ** 3
  const rings = options.reduceMotion ? 1 : ripple.rings
  const strength = options.reduceMotion ? 0.25 : 0.5
  ctx.lineWidth = 1.5
  for (let ring = 0; ring < rings; ring++) {
    const radius = ripple.radius * spread * (1 - ring * 0.4)
    if (radius <= 0) continue
    ctx.strokeStyle = `rgba(220, 245, 240, ${(1 - t) * strength})`
    ctx.beginPath()
    ctx.arc(ripple.x, ripple.y, radius, 0, Math.PI * 2)
    ctx.stroke()
  }
}
