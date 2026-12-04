import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { getMapboxToken, setMapboxToken } from './lib/mapbox'
import './styles.css'

/**
 * A token can come from the build env, localStorage, or the runtime config
 * endpoint (keeps Vercel deployments working without a rebuild).
 */
async function resolveRuntimeConfig() {
  if (getMapboxToken()) return
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 2500)
  try {
    const res = await fetch('/api/config', { signal: controller.signal })
    if (!res.ok) return
    const data = await res.json()
    if (typeof data?.mapboxToken === 'string' && data.mapboxToken.startsWith('pk.')) {
      setMapboxToken(data.mapboxToken.trim())
    }
  } catch {
    /* offline or no config endpoint — the token gate will handle it */
  } finally {
    window.clearTimeout(timer)
  }
}

function render() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

resolveRuntimeConfig().finally(render)
