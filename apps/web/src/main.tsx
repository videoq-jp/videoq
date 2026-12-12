import ReactDOM from 'react-dom/client'
import { MeasuredRoot } from './components/common/MeasuredRoot'
import { BrowserRouter } from 'react-router'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { AppRoot } from './AppRoot'
import { i18nReady } from './i18n/config'
import './index.css'

const root = document.getElementById('root')!
const app = <AppRoot router={BrowserRouter} devtools={import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />} />

// Local measurement visits can isolate the initial React root commit from total
// script time. Lazy routes/data may settle later; this is not "all UI ready".
const measurement = new URLSearchParams(location.search).get('measurement') === 'test'
const mode = root.hasChildNodes() ? 'hydrate' : 'mount'
if (measurement) performance.mark(`videoq:root:${mode}:begin`)
const tree = measurement ? <MeasuredRoot mode={mode}>{app}</MeasuredRoot> : app

// Public pages arrive prerendered. Application routes use the empty shell.
// Non-default languages load on demand; wait so hydration matches the prerendered text.
void i18nReady.finally(() => {
  if (root.hasChildNodes()) ReactDOM.hydrateRoot(root, tree)
  else ReactDOM.createRoot(root).render(tree)
})
