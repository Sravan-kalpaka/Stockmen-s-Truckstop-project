import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  
  // CRITICAL: This makes the app work when double-clicked as an .exe
  // It forces the app to look for files in the current folder, not the root drive.
  base: './', 
  
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  
  server: {
    port: 5173,
    strictPort: true,
  }
})