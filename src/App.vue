<script setup lang="ts">
// 段階0の仮の画面。段階1で池の Canvas に置き換える。
</script>

<template>
  <main class="placeholder">
    <h1 class="title">
      pond-simu
    </h1>
    <p class="lead">
      池を準備しています。
    </p>
  </main>
</template>

<style scoped>
.placeholder {
  display: grid;
  place-content: center;
  gap: 0.25rem;
  min-height: 100dvh;
  padding: 1.5rem;
  text-align: center;
  background: radial-gradient(circle at 50% 40%, var(--water-shallow), var(--water-deep) 70%);
}

.title {
  margin: 0;
  font-size: 2rem;
  letter-spacing: 0.04em;
}

.lead {
  margin: 0;
  color: var(--text-muted);
}
</style>
