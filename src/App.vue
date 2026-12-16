<script setup lang="ts">
import { ref, watch } from 'vue'
import PondCanvas from './components/PondCanvas.vue'
import { loadSettings, saveSettings } from './view/settings'

/** 一度エサをあげたら、案内を消す */
const hasFed = ref(false)

/** 音を消しているか。次に開いたときも同じにする */
const muted = ref(loadSettings().muted)
watch(muted, (value) => saveSettings({ muted: value }))
</script>

<template>
  <main class="app">
    <h1 class="visually-hidden">
      pond-simu
    </h1>
    <PondCanvas
      :muted="muted"
      @feed="hasFed = true"
    />
    <button
      type="button"
      class="sound"
      :aria-label="muted ? '音を出す' : '音を消す'"
      :aria-pressed="muted"
      @click="muted = !muted"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"
          fill="currentColor"
        />
        <template v-if="muted">
          <path d="M16 9.5l5 5M21 9.5l-5 5" />
        </template>
        <template v-else>
          <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
          <path d="M18 6.5a7.8 7.8 0 0 1 0 11" />
        </template>
      </svg>
    </button>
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

.sound {
  position: absolute;
  top: calc(0.75rem + env(safe-area-inset-top));
  right: calc(0.75rem + env(safe-area-inset-right));
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: rgba(8, 30, 36, 0.45);
  color: var(--text);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.sound svg {
  width: 1.4rem;
  height: 1.4rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.sound:focus-visible {
  outline: 2px solid rgba(220, 245, 240, 0.9);
  outline-offset: 2px;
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
