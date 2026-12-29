import '@fontsource-variable/geologica'
import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { startHistory } from './history.ts'
import { named } from './store.ts'
import { engine } from './world/View.tsx'
import './styles.css'

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(e: Error) { console.error(e) }
  render() { return this.state.failed ? <main className="crash"><h1>Something broke on this screen.</h1><p>Your trips are saved in this browser.</p><button type="button" className="btn primary" onClick={() => location.reload()}>Reload</button></main> : this.props.children }
}
startHistory()
createRoot(document.getElementById('root')!).render(<StrictMode><Boundary><App /></Boundary></StrictMode>)
const splash = document.getElementById('splash')
setTimeout(() => { splash?.classList.add('gone'); setTimeout(() => splash?.remove(), 700) }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.max(0, 900 - performance.now()))
if (import.meta.env.PROD && 'serviceWorker' in navigator) Promise.all([navigator.serviceWorker.register('/sw.js'), named, engine]).then(() => navigator.serviceWorker.ready).then((r) => {
  // Files fetched before the worker took control are handed over, so the first visit is already enough to work offline
  const own = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin) && !u.includes('/api/'))
  r.active?.postMessage({ urls: ['/', ...new Set(own)] })
}).catch((e) => console.warn('Offline mode unavailable', e))
