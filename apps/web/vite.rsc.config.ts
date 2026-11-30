import { defineConfig, type PluginOption } from 'vite'
import { unstable_reactRouterRSC as reactRouterRSC } from '@react-router/dev/vite'
import rsc from '@vitejs/plugin-rsc'
import tailwindcss from '@tailwindcss/vite'
import { deploymentEdition } from '../../packages/domain/src/deployment'
import { deploymentAliases } from './deployment-aliases'

// Plugins resolve the hoisted Vite types; normalize each before TypeScript tries
// to infer a common type across the different recursive Plugin definitions.
const styles = tailwindcss() as unknown as PluginOption
const router = reactRouterRSC() as unknown as PluginOption
const serverComponents = rsc() as unknown as PluginOption

export default defineConfig(({ command }) => ({
  publicDir: false,
  plugins: [styles, router, serverComponents],
  resolve: { alias: deploymentAliases(import.meta.dirname, deploymentEdition(process.env.VITE_DEPLOYMENT_EDITION) === 'onprem') },
  css: { postcss: { plugins: [] } },
  // A prebuilt renderer must not select development React in wrangler dev.
  define: command === 'build' ? { 'process.env.NODE_ENV': JSON.stringify('production') } : {},
  environments: { rsc: { build: { sourcemap: true } }, ssr: { build: { sourcemap: true } } },
}))
