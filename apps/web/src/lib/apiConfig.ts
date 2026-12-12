/** Development-only fallback; production builds fail when VITE_API_URL is unset (see api-url-env.ts). */
const DEVELOPMENT_API_URL = 'http://localhost:8787/api'

/** The single source of the API base URL for fetch, tRPC and Better Auth clients. */
export const API_URL: string = import.meta.env.VITE_API_URL?.trim() || DEVELOPMENT_API_URL
