import { startLoop } from '../game/loop'
import { createPond, dropFood, resizePond, stepPond } from '../game/pond'
import { createRandom } from '../game/random'
import { createWaterBackground, drawPond } from '../render/drawPond'

/** Canvas の解像度は devicePixelRatio に合わせるが、2 まで。3 の端末で描く量が倍以上になるのを避ける */
const MAX_PIXEL_RATIO = 2

/**
 * 池を Canvas につなぐ：大きさの追従、タップ・クリック・キーでのエサやり、ループの開始。
 * 戻り値を呼ぶと止まる。
 */
export function mountPond(canvas: HTMLCanvasElement, onFeed: () => void): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}

  const random = createRandom(randomSeed())
  const size = canvas.getBoundingClientRect()
  const pond = createPond({ width: Math.max(1, size.width), height: Math.max(1, size.height), random })
  let pixelRatio = 1
  let background = createWaterBackground(pond.width, pond.height, pixelRatio)

  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect()
    if (width === 0 || height === 0) return
    pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
    canvas.width = Math.round(width * pixelRatio)
    canvas.height = Math.round(height * pixelRatio)
    resizePond(pond, width, height)
    background = createWaterBackground(width, height, pixelRatio)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  const feedAt = (x: number, y: number) => {
    if (dropFood(pond, x, y)) onFeed()
  }
  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary) return
    const box = canvas.getBoundingClientRect()
    feedAt(event.clientX - box.left, event.clientY - box.top)
  }
  // キーボードでは、池の真ん中あたりにエサを落とす
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    feedAt(pond.width * (0.3 + random() * 0.4), pond.height * (0.3 + random() * 0.4))
  }
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('keydown', onKeyDown)

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const stopLoop = startLoop(
    (seconds) => stepPond(pond, random, seconds),
    () => {
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      drawPond(ctx, pond, background, { reduceMotion: reduceMotion.matches, pixelRatio })
    },
  )

  return () => {
    stopLoop()
    observer.disconnect()
    canvas.removeEventListener('pointerdown', onPointerDown)
    canvas.removeEventListener('keydown', onKeyDown)
  }
}

/** 開くたびに違う鯉が来るように。段階2で保存するようになったら、保存した池を読み込む */
function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? Date.now()
}
