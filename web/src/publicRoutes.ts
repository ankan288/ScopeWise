export const PUBLIC_PATHS = {
  landing: '/',
  features: '/features',
  'how-it-works': '/how-it-works',
  login: '/login',
  register: '/register',
} as const

export type PublicPage = keyof typeof PUBLIC_PATHS
export type LandingRoute = Exclude<PublicPage, 'login' | 'register'>

export function publicPageFromPath(pathname: string): PublicPage {
  const path = pathname.replace(/\/+$/, '') || '/'
  for (const page of Object.keys(PUBLIC_PATHS) as PublicPage[]) {
    if (PUBLIC_PATHS[page] === path) return page
  }
  return 'landing'
}

export function isUnknownPublicPath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/'
  return !Object.values(PUBLIC_PATHS).includes(path as (typeof PUBLIC_PATHS)[PublicPage])
}

// Only an initial public landing-page visit/refresh is eligible. Client
// approval links bypass the greeting, even when hosted at the root path.
export function shouldPlayLandingPreloader(pathname: string, search: string): boolean {
  return publicPageFromPath(pathname) === 'landing' && !new URLSearchParams(search).has('portal')
}
