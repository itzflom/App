import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  // claude.ai does not serve .glb and .bin files to people on a public link, so that build keeps them in the script.
  const claude = mode === 'claude'
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: claude ? 3000 : 1200,
      outDir: claude ? 'dist-claude' : 'dist',
      assetsInlineLimit: claude ? (file: string) => (/\.(glb|bin)$/.test(file) ? true : undefined) : undefined,
    },
  }
})
