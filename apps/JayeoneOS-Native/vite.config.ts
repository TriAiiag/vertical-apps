// @ts-expect-error: vite resolution bug
import { defineConfig } from 'vite'
// @ts-expect-error: vite resolution bug
import react from '@vitejs/plugin-react'
// @ts-expect-error: vite resolution bug
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  build: {
    minify: 'esbuild',
    sourcemap: false,
  },
  esbuild: {
    drop: ['debugger'],
  },
})
