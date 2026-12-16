<script setup lang="ts">
import { ref } from 'vue'
import PondCanvas from './components/PondCanvas.vue'

/** 一度エサをあげたら、案内を消す */
const hasFed = ref(false)
</script>

<template>
  <main class="app">
    <h1 class="visually-hidden">
      pond-simu
    </h1>
    <PondCanvas @feed="hasFed = true" />
    <p
      class="hint"
      :class="{ 'is-hidden': hasFed }"
    >
      <!-- 改行が空白になって「タップして エサ」と間が空かないよう、1行に書く -->
      <span class="hint-touch">水面をタップして</span><span class="hint-mouse">水面をクリックして</span>エサをあげよう
    </p>
  </main>
</template>

<style scoped>
.app {
  position: relative;
  height: 100dvh;
  overflow: hidden;
}

.hint {
  position: absolute;
  left: 50%;
  bottom: calc(1.5rem + env(safe-area-inset-bottom));
  margin: 0;
  padding: 0.5rem 1rem;
  border-radius: 999px;
  background: rgba(8, 30, 36, 0.55);
  color: var(--text);
  font-size: 0.9rem;
  white-space: nowrap;
  transform: translateX(-50%);
  /* 案内の上をタップしても、池にエサが落ちるように */
  pointer-events: none;
  transition: opacity 0.6s ease;
}

.hint.is-hidden {
  opacity: 0;
}

.hint-mouse {
  display: none;
}

@media (hover: hover) and (pointer: fine) {
  .hint-touch {
    display: none;
  }

  .hint-mouse {
    display: inline;
  }
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
