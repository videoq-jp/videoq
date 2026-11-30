import { defineConfig, type PluginOption } from 'vite'
import { unstable_reactRouterRSC as reactRouterRSC } from '@react-router/dev/vite'
import rsc from '@vitejs/plugin-rsc'
import tailwindcss from '@tailwindcss/vite'
import { deploymentEdition } from '../../packages/domain/src/deployment'
import { deploymentAliases } from './deployment-aliases'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

// Plugins resolve the hoisted Vite types; normalize each before TypeScript tries
// to infer a common type across the different recursive Plugin definitions.
const styles = tailwindcss() as unknown as PluginOption
const router = reactRouterRSC() as unknown as PluginOption
const serverComponents = rsc() as unknown as PluginOption
const javascriptGraph: PluginOption = {
  name: 'videoq-rsc-client-graph',
  generateBundle(_options, bundle) {
    if (this.environment.name !== 'client') return
    const chunks = Object.values(bundle).filter(item => item.type === 'chunk').map(chunk => ({
      file: chunk.fileName, imports: chunk.imports, dynamicImports: chunk.dynamicImports,
      modules: Object.keys(chunk.modules).map(id => path.relative(import.meta.dirname, id).replaceAll('\\', '/')),
    }))
    const directory = path.resolve(import.meta.dirname, 'node_modules/.cache')
    mkdirSync(directory, { recursive: true })
    writeFileSync(path.join(directory, 'videoq-rsc-javascript-graph.json'), JSON.stringify({ schemaVersion: 1, chunks }, null, 2))
  },
}

export default defineConfig(({ command }) => ({
  publicDir: false,
  plugins: [styles, router, serverComponents, javascriptGraph],
  resolve: { alias: deploymentAliases(import.meta.dirname, deploymentEdition(process.env.VITE_DEPLOYMENT_EDITION) === 'onprem') },
  css: { postcss: { plugins: [] } },
  // A prebuilt renderer must not select development React in wrangler dev.
  define: command === 'build' ? { 'process.env.NODE_ENV': JSON.stringify('production') } : {},
  // Native dynamic imports still load their static dependency graph on demand.
  // Avoid embedding every lazy island's speculative preload map in the shared bootstrap.
  environments: { client: { build: { modulePreload: false } }, rsc: { build: { sourcemap: true } }, ssr: { build: { sourcemap: true } } },
}))
