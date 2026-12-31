// Use the same browser origin for the UI and session cookie.
// This variable is read by Vercel during configuration, never bundled by Vite.
export function hosting(origin) {
  const url = new URL(origin)
  if (url.protocol !== 'https:' || url.origin !== origin.replace(/\/$/, ''))
    throw new Error('Set RENDER_API_ORIGIN to the HTTPS origin of the API')
  return {
    framework: 'vite',
    buildCommand: 'npm run build',
    outputDirectory: 'dist',
    rewrites: [
      ...['/v1/:path*', '/health', '/ready', '/live'].map(source => ({
        source, destination: url.origin + source,
      })),
      {source: '/(.*)', destination: '/index.html'},
    ],
  }
}

export const config = hosting(process.env.RENDER_API_ORIGIN)
