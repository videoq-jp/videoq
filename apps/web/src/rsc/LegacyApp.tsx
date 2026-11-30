'use client'
import { useSyncExternalStore, type ReactNode } from 'react'
import { AppRoot } from '../AppRoot'
import '../index.css'

const subscribe = () => () => undefined
const browserSnapshot = () => true
const serverSnapshot = () => false
const ExistingRouter = ({ children }: { children: ReactNode }) => children

/** Transitional leaf: page display moves to Server Components in #1820. */
export function LegacyApp({ locale }: { locale: 'en' | 'ja' }) {
  const mounted = useSyncExternalStore(subscribe, browserSnapshot, serverSnapshot)
  return mounted ? <AppRoot router={ExistingRouter} /> : <main aria-busy="true"><p role="status">{locale === 'en' ? 'Loading…' : '読み込み中…'}</p></main>
}
