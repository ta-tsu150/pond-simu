<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import { mountPond, type PondControl } from '../view/mountPond'

const props = defineProps<{ muted: boolean }>()
const emit = defineEmits<{ feed: [] }>()

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
let control: PondControl | null = null

// 池の中身は Vue の外（src/game・src/render・src/view）で動かす。ここは Canvas を渡して、エサやりと音の切り替えをつなぐだけ
onMounted(() => {
  if (canvas.value) control = mountPond(canvas.value, { muted: props.muted, onFeed: () => emit('feed') })
})
watch(
  () => props.muted,
  (muted) => control?.setMuted(muted),
)
onBeforeUnmount(() => control?.stop())

defineExpose({
  /** はじめるタップの処理の中で呼ぶ（音を鳴らせるのは、人が触れたその瞬間だけ） */
  start: (point: { x: number; y: number } | null) => control?.start(point),
  focus: () => canvas.value?.focus(),
})
</script>

<template>
  <canvas
    ref="canvas"
    class="pond"
    tabindex="0"
    role="img"
    aria-label="鯉が泳ぐ池。Enter キーかスペースキーでエサをあげられます"
  />
</template>

<style scoped>
.pond {
  display: block;
  width: 100%;
  height: 100%;
  cursor: pointer;
  /* 指でのスクロール・拡大・長押しのメニューを止めて、タップをすべてエサやりにする */
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}

.pond:focus-visible {
  outline: 3px solid rgba(220, 245, 240, 0.8);
  outline-offset: -3px;
}
</style>
