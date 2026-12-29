import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Stable vendor chunks cache well between deployments.
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('recharts') || id.includes('d3-')) return 'charts'
          if (id.includes('leaflet')) return 'map'
          if (id.includes('react-redux') || id.includes('@reduxjs') || id.includes('immer') || id.includes('reselect')) return 'state'
        },
      },
    },
  },
})
