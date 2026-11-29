// Isolated dependency/build smoke check; does not install into the workspace or
// claim Cloudflare compatibility. To verify hydration, serve the printed folder
// with `PORT=4280 npm start` and click its counter through ego-browser.
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const directory = await mkdtemp(join(tmpdir(), 'videoq-rsc-compat-'));
const dependencies = {
  react: '19.3.1', 'react-dom': '19.3.1', 'react-server-dom-webpack': '19.3.1',
  'react-router': '7.18.5', '@react-router/serve': '7.18.5', '@remix-run/node-fetch-server': '0.13.0',
};
const devDependencies = { '@react-router/dev': '7.18.5', '@vitejs/plugin-rsc': '0.5.39', vite: '8.3.8', typescript: '5.9.3', '@types/react': '19.3.0', '@types/react-dom': '19.3.0' };
await mkdir(join(directory, 'app/routes'), { recursive: true });
const files = {
  'package.json': JSON.stringify({ private: true, type: 'module', scripts: { build: 'react-router build', start: 'react-router-serve build/server/index.js' }, dependencies, devDependencies }, null, 2),
  'vite.config.ts': `import { unstable_reactRouterRSC as reactRouterRSC } from '@react-router/dev/vite';
import rsc from '@vitejs/plugin-rsc';
import { defineConfig } from 'vite';
export default defineConfig({ plugins: [reactRouterRSC(), rsc()] });`,
  'react-router.config.ts': 'export default {};',
  'app/routes.ts': `import { index } from '@react-router/dev/routes'; export default [index('routes/home.tsx')];`,
  'app/root.tsx': `import { Links, Meta, Outlet } from 'react-router';
export function Layout({children}:{children:React.ReactNode}) { return <html lang="en"><head><Meta/><Links/></head><body>{children}</body></html> }
export default function App(){ return <Outlet/> }`,
  'app/routes/home.tsx': `import Counter from '../counter';
export async function ServerComponent(){ const text=await Promise.resolve('VideoQ RSC compatibility probe'); return <main><h1>{text}</h1><Counter/></main> }`,
  'app/counter.tsx': `'use client';
import {useState} from 'react';
export default function Counter(){ const [count,setCount]=useState(0); return <button onClick={()=>setCount(count+1)}>Count {count}</button> }`,
};
for (const [name, contents] of Object.entries(files)) await writeFile(join(directory, name), contents + '\n');
for (const args of [['install', '--ignore-scripts', '--no-audit', '--no-fund'], ['run', 'build']]) {
  const result = spawnSync('npm', args, { cwd: directory, stdio: 'inherit' });
  if (result.error || result.status !== 0) throw result.error ?? new Error(`npm ${args.join(' ')} failed (${result.status})`);
}
const lock = JSON.parse(await readFile(join(directory, 'package-lock.json'), 'utf8'));
console.log(JSON.stringify({ directory, dependencies, devDependencies,
  resolved: Object.fromEntries([...Object.keys(dependencies), ...Object.keys(devDependencies)].map(name => [name, lock.packages[`node_modules/${name}`]?.version])),
  scope: 'Node production build; browser counter and Cloudflare/CSP/authentication require separate verification',
}, null, 2));
