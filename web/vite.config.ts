import path from 'node:path'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { brotliCompress, gzip, constants } from 'node:zlib'
import { promisify } from 'node:util'
import { metadata, publicOrigin } from './src/pageMetadata'
import { PUBLIC_PATHS, type PublicPage } from './src/publicRoutes'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
const brotli = promisify(brotliCompress)
const gzipAsync = promisify(gzip)

export default defineConfig({
  build: { minify: 'esbuild' },
  plugins: [
    tailwindcss(),
    {
      name: 'scopewise-preload-critical-fonts',
      apply: 'build',
      // Keep the exact original variable-font files and all language subsets.
      // The two latin faces are used by the heading and body on every page.
      transformIndexHtml: {
        order: 'post',
        handler(_html, ctx) {
          return Object.values(ctx.bundle ?? {})
            .filter(asset => asset.type === 'asset' && /(?:^|\/)(?:dm-sans|manrope)-latin-wght-normal-[\w-]+\.woff2$/.test(asset.fileName))
            .map(asset => ({
              tag: 'link',
              attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: 'anonymous', href: '/' + asset.fileName },
              injectTo: 'head' as const,
            }))
        },
      },
    },
    {
      name: 'scopewise-precompressed-assets',
      apply: 'build',
      async writeBundle({ dir }) {
        if (!dir) return
        const folder = path.join(dir, 'assets')
        // Vercel handles compression itself; the Render/Docker and local
        // FastAPI static server can negotiate these precompressed variants.
        await Promise.all((await readdir(folder)).filter(name => /\.(js|css)$/.test(name)).map(async name => {
          const filename = path.join(folder, name)
          const original = await readFile(filename)
          if (original.length < 1024) return
          const [br, gz] = await Promise.all([
            brotli(original, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }),
            gzipAsync(original, { level: 9 }),
          ])
          await Promise.all([
            br.length < original.length ? writeFile(filename + '.br', br) : Promise.resolve(),
            gz.length < original.length ? writeFile(filename + '.gz', gz) : Promise.resolve(),
          ])
        }))
      },
    },
    {
      name: 'scopewise-public-page-entries',
      apply: 'build',
      // The Docker deployment serves dist via StaticFiles(html=True).
      // Give each public route its own index so refreshes work on that host too,
      // without changing the backend or requiring a catch-all server route.
      async writeBundle({ dir }, bundle) {
        if (!dir) return
        // Discover the hero and its stylesheet during HTML parsing, without
        // fetching dashboard, export or example code on public page loads.
        const landingHints = Object.keys(bundle)
          .filter(file => /^assets\/LandingPage-[\w-]+\.(js|css)$/.test(file))
          .map(file => file.endsWith('.css')
            ? '<link rel="preload" as="style" href="/' + file + '">'
            : '<link rel="modulepreload" crossorigin href="/' + file + '">')
          .join('')
        const template = await readFile(path.join(dir,'index.html'), 'utf8')
        const urls: string[] = []
        for (const page of Object.keys(PUBLIC_PATHS) as PublicPage[]) {
          const meta = metadata(page)
          const folder = path.join(dir, PUBLIC_PATHS[page].slice(1))
          await mkdir(folder, {recursive:true})
          let html = template.replace(/<title>.*?<\/title>/, '<title>' + meta.title + '</title>')
          for (const key of ['description','robots'] as const)
            html = html.replace(new RegExp('<meta name="' + key + '"[^>]*>'), '<meta name="' + key + '" content="' + meta[key] + '">')
          if (page === 'landing') html = html.replace('</head>', landingHints + '</head>')
          if (meta.canonical) {
            urls.push('<url><loc>' + meta.canonical + '</loc></url>')
            html = html.replace('</head>', '<link rel="canonical" href="' + meta.canonical + '"></head>')
          }
          await writeFile(path.join(folder,'index.html'), html)
        }
        await writeFile(path.join(dir,'sitemap.xml'), '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls.join('') + '</urlset>')
        await writeFile(path.join(dir,'robots.txt'), 'User-agent: *\nDisallow: /v1/\nDisallow: /health\nSitemap: ' + publicOrigin + '/sitemap.xml\n')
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
