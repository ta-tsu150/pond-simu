import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages の Project Pages は https://ta-tsu150.github.io/pond-simu/ で配信される。
  // リポジトリ名と大文字小文字まで一致させないと、JS と CSS が 404 になり真っ白な画面になる。
  base: '/pond-simu/',
  plugins: [vue()],
})
