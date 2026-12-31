import { PUBLIC_PATHS, type PublicPage } from './publicRoutes'

export const publicOrigin = 'https://scopewise-pi.vercel.app'
const pages = {
  'not-found': ['Page not found · ScopeWise', 'The page you requested does not exist or may have moved.'],
  landing: ['ScopeWise · Turn client requests into clear project briefs', 'Turn client messages into project briefs with source quotes, missing details, follow-up questions and client approval.'],
  features: ['Features · ScopeWise', 'Explore how ScopeWise highlights unclear requirements, tracks decisions and exports project briefs.'],
  'how-it-works': ['How It Works · ScopeWise', 'Follow a client request from the first message through requirement review and client approval.'],
  login: ['Log in · ScopeWise', 'Log in to your ScopeWise workspace.'],
  register: ['Create an account · ScopeWise', 'Create your ScopeWise account to review project requests.'],
}

export function metadata(page: PublicPage | 'not-found', privateView = false) {
  const [title, description] = privateView
    ? ['Project workspace · ScopeWise', 'Private project review and approval.'] : pages[page]
  const indexable = !privateView && page !== 'not-found' && page !== 'login' && page !== 'register'
  return {title, description, robots:indexable ? 'index,follow' : 'noindex,nofollow',
    canonical:indexable ? publicOrigin + PUBLIC_PATHS[page] : ''}
}
