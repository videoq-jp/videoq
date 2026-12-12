/**
 * Production bundles must name their API origin explicitly. Without this check
 * an empty VITE_API_URL silently falls back to the local development API.
 */
export function assertProductionApiUrl(command: 'build' | 'serve', mode: string, value: string | undefined): void {
  if (command !== 'build' || mode !== 'production') return
  if (!value?.trim()) {
    throw new Error('VITE_API_URL must be set for production builds (for example VITE_API_URL=/api).')
  }
}
