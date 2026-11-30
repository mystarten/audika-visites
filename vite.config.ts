import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' : fonctionne sur Render, GitHub Pages, Netlify, etc.
export default defineConfig({
  base: './',
  plugins: [react()],
})
