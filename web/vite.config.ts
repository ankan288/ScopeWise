import path from 'node:path'
import { copyFile, mkdir } from 'node:fs/promises'
import { PUBLIC_PATHS } from './src/publicRoutes'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  plugins: [
    tailwindcss(),
    {
      name: 'scopewise-public-page-entries',
      apply: 'build',
      // The Docker deployment serves dist via StaticFiles(html=True).
      // Give each public route its own index so refreshes work on that host too,
      // without changing the backend or requiring a catch-all server route.
      async writeBundle({ dir }) {
        if (!dir) return
        await Promise.all(
          Object.values(PUBLIC_PATHS).filter((route) => route !== '/').map(async (route) => {
            const folder = path.join(dir, route.slice(1))
            await mkdir(folder, { recursive: true })
            await copyFile(path.join(dir, 'index.html'), path.join(folder, 'index.html'))
          }),
        )
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    proxy: {
      '/health': 'http://127.0.0.1:8000',
      '/v1': 'http://127.0.0.1:8000',
    },
  },
})
