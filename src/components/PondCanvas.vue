<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import { mountPond } from '../view/mountPond'

const emit = defineEmits<{ feed: [] }>()

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
let unmount: (() => void) | null = null

// 池の中身は Vue の外（src/game・src/render）で動かす。ここは Canvas を渡して、エサやりを知らせるだけ
onMounted(() => {
  if (canvas.value) unmount = mountPond(canvas.value, () => emit('feed'))
})
onBeforeUnmount(() => unmount?.())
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
