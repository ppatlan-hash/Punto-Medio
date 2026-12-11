import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// DEMO_SINGLEFILE=1 genera un solo HTML para vista previa (modo demostración).
export default defineConfig({
  plugins: process.env.DEMO_SINGLEFILE ? [react(), viteSingleFile()] : [react()],
})
