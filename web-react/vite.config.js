import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/auth': 'https://vybe-y5bt.onrender.com',
      '/playlists': 'https://vybe-y5bt.onrender.com'
    }
  }
})
