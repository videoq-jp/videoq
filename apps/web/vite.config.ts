import { defineConfig, loadEnv, type PluginOption } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'path'
import { readFileSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { deploymentEdition } from '../../packages/domain/src/deployment'
import { deploymentAliases } from './deployment-aliases'
import { assertProductionApiUrl } from './api-url-env'

// Production builds (Cloudflare and on-premises images alike) must not fall back to localhost.
const requireApiUrl: PluginOption = {
  name: 'videoq-require-api-url',
  config(_config, { command, mode }) {
    assertProductionApiUrl(command, mode, loadEnv(mode, import.meta.dirname, 'VITE_').VITE_API_URL)
  },
}

// plugin-react-swc resolves the hoisted vite copy, whose Plugin type differs from this workspace's vite.
const reactPlugin = react() as unknown as PluginOption

// Keep the module graph outside dist: source names are build evidence, not public assets.
const javascriptGraph: PluginOption = {
  name: 'videoq-javascript-graph',
  generateBundle(_options, bundle) {
    const chunks = Object.values(bundle).filter(item => item.type === 'chunk').map(chunk => ({
      file: chunk.fileName,
      imports: chunk.imports,
      dynamicImports: chunk.dynamicImports,
      modules: Object.keys(chunk.modules).map(id => path.relative(import.meta.dirname, id).replaceAll('\\', '/')),
    }))
    const directory = path.resolve(import.meta.dirname, 'node_modules/.cache')
    mkdirSync(directory, { recursive: true })
    writeFileSync(path.join(directory, 'videoq-javascript-graph.json'), JSON.stringify({ schemaVersion: 1, chunks }, null, 2))
  },
}

const onprem = deploymentEdition(process.env.VITE_DEPLOYMENT_EDITION) === 'onprem'

const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8787'
// React (and small libraries the shell shares with recharts) must be claimed before
// recharts' group captures them as dependencies; otherwise every page preloads
// vendor-charts (#2007). Higher priority wins when groups overlap.
const chunkPriority: Record<string, number> = { 'vendor-react': 30, 'vendor-ui': 20 }
const vendorChunks: Record<string, string[]> = {
  'vendor-react': ['react', 'react-dom', 'scheduler', 'use-sync-external-store', 'react-is'],
  'vendor-router': ['react-router'],
  'vendor-i18n': ['i18next', 'react-i18next'],
  'vendor-ui': ['lucide-react', 'clsx'],
  'vendor-charts': ['recharts'],
  'vendor-dnd': ['@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
  'vendor-query': ['@tanstack/react-query', '@trpc/client', '@trpc/tanstack-react-query'],
  'vendor-radix': ['@radix-ui/react-checkbox', '@radix-ui/react-select', '@radix-ui/react-slot'],
}

// https://vite.dev/config/
export default defineConfig({
  publicDir: onprem ? false : 'public',
  plugins: [requireApiUrl, reactPlugin, javascriptGraph,...(onprem ? [{
    name: 'videoq-onprem-assets',
    transformIndexHtml: {
      order: 'pre' as const,
      handler: () => readFileSync(path.resolve(__dirname, 'index.onprem.html'), 'utf8'),
    },
    writeBundle(options: { dir?: string }) {
      const output = options.dir || path.resolve(__dirname, 'dist')
      mkdirSync(path.join(output, 'licenses'), { recursive: true })
      for (const file of ['favicon.ico', 'apple-touch-icon.png', 'logo192.png', 'logo512.png', 'licenses/mediabunny.txt']) {
        copyFileSync(path.resolve(__dirname, 'public', file), path.join(output, file))
      }
      writeFileSync(path.join(output, 'robots.txt'), 'User-agent: *\nDisallow: /\n')
      writeFileSync(path.join(output, 'manifest.json'), JSON.stringify({ name: 'VideoQ', short_name: 'VideoQ',
        start_url: '/', display: 'standalone', icons: [{ src: '/logo192.png', sizes: '192x192', type: 'image/png' }] }))
    },
  }] : [])],
  resolve: {
    alias: deploymentAliases(import.meta.dirname, onprem),
  },
  server: {
    // CLI `--host 0.0.0.0` (compose) overrides; default stays loopback for host-only Vite.
    host: process.env.VITE_DEV_HOST || '127.0.0.1',
    port: 3000,
    proxy: {
      // Local Hono (wrangler). Client should use VITE_API_URL=/api so cookies stay same-origin.
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
      // Health endpoints live at the API origin root rather than below /api.
      '/health': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
      '/ready': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: Object.entries(vendorChunks).map(([name, packages]) => ({
            name,
            test: (id: string) => packages.some(dependency => id.includes(`/node_modules/${dependency}/`)),
            priority: chunkPriority[name] ?? 10,
          })),
        },
      },
    },
  },
})
