import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// ตอนพัฒนา: ส่ง /api ไปที่ API ในเครื่อง (wrangler dev)
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/': 'http://127.0.0.1:8788',
    },
  },
});
