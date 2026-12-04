import { useEffect, useState } from 'react'
import { getMapboxToken, setMapboxToken } from '../lib/mapbox'
import { getAskWidgetUrl, setAskWidgetUrl } from '../lib/ask'
import { CloseIcon, ExternalIcon, SettingsIcon } from './Icons'

interface Props {
  open: boolean
  onClose: () => void
  onClearData: () => void
  onNotify: (message: string) => void
  savedCount: number
}

export default function SettingsModal({ open, onClose, onClearData, onNotify, savedCount }: Props) {
  const [token, setToken] = useState('')
  const [askUrl, setAskUrlValue] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const [testState, setTestState] = useState<'idle' | 'testing' | 'ok' | 'fail'>('idle')
  const [testMessage, setTestMessage] = useState('')

  useEffect(() => {
    if (!open) return
    setToken(getMapboxToken())
    setAskUrlValue(getAskWidgetUrl())
    setConfirmClear(false)
    setTestState('idle')
    setTestMessage('')
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="modal__head">
          <div className="modal__title">
            <span className="modal__icon"><SettingsIcon size={18} /></span>
            <div>
              <h2>Settings</h2>
              <p>Keys, endpoints, and local data</p>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close settings">
            <CloseIcon size={18} />
          </button>
        </header>

        <div className="modal__body">
          <section className="field-group">
            <label htmlFor="token">Mapbox public token</label>
            <input
              id="token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              placeholder="pk.your_public_token"
            />
            <p className="field-hint">
              Stored in this browser only. Paste a token from your Mapbox account if the map stays blank.
              <a href="https://account.mapbox.com/access-tokens/" target="_blank" rel="noreferrer noopener">
                Open tokens <ExternalIcon size={12} />
              </a>
            </p>
            <div className="token-test">
              <button
                className="btn btn--ghost btn--sm"
                disabled={!token.trim() || testState === 'testing'}
                onClick={async () => {
                  setTestState('testing')
                  setTestMessage('')
                  try {
                    const res = await fetch(
                      `https://api.mapbox.com/styles/v1/mapbox/streets-v12?access_token=${encodeURIComponent(token.trim())}`,
                    )
                    if (res.ok) {
                      setTestState('ok')
                      setTestMessage('Token is valid and can load styles.')
                    } else {
                      const body = await res.json().catch(() => null)
                      setTestState('fail')
                      setTestMessage(body?.message || `Mapbox rejected it (${res.status}). Check URL restrictions.`)
                    }
                  } catch {
                    setTestState('fail')
                    setTestMessage('Could not reach Mapbox from this browser.')
                  }
                }}
              >
                {testState === 'testing' ? 'Testing…' : 'Test token'}
              </button>
              {testState !== 'idle' && testState !== 'testing' && (
                <span className={`token-test__result token-test__result--${testState}`}>{testMessage}</span>
              )}
            </div>
          </section>

          <section className="field-group">
            <label htmlFor="ask-url">Ask Maps widget link</label>
            <input
              id="ask-url"
              value={askUrl}
              onChange={(e) => setAskUrlValue(e.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
            <p className="field-hint">
              Paste the Dappier widget link (<code>https://…web.dappier.com/askai2/wd_…</code>). It opens inside the Ask
              panel as an embedded widget.
            </p>
          </section>

          <section className="shortcuts">
            <h3>Shortcuts</h3>
            <div className="shortcut"><span>Focus search</span><kbd>⌘</kbd><kbd>K</kbd></div>
            <div className="shortcut"><span>Open Ask Maps</span><kbd>⌘</kbd><kbd>J</kbd></div>
            <div className="shortcut"><span>Zoom</span><kbd>+</kbd><kbd>−</kbd></div>
            <div className="shortcut"><span>Reset north / tilt</span><kbd>N</kbd></div>
            <div className="shortcut"><span>Clear route or close panel</span><kbd>Esc</kbd></div>
          </section>

          <section className="danger-zone">
            <div>
              <strong>Local data</strong>
              <p>{savedCount} saved place{savedCount === 1 ? '' : 's'}, recent searches, and view history live in this browser.</p>
            </div>
            {confirmClear ? (
              <div className="danger-zone__actions">
                <button
                  className="btn btn--danger"
                  onClick={() => {
                    onClearData()
                    setConfirmClear(false)
                    onNotify('Local data cleared')
                  }}
                >
                  Yes, clear it
                </button>
                <button className="btn btn--ghost" onClick={() => setConfirmClear(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button className="btn btn--ghost" onClick={() => setConfirmClear(true)}>
                Clear local data
              </button>
            )}
          </section>
        </div>

        <footer className="modal__foot">
          <span className="modal__version">Arena Maps · Mapbox GL</span>
          <div className="modal__actions">
            <button className="btn btn--ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn btn--primary"
              onClick={() => {
                setMapboxToken(token.trim())
                setAskWidgetUrl(askUrl.trim())
                onNotify('Settings saved — reloading map')
                window.setTimeout(() => window.location.reload(), 400)
              }}
            >
              Save & reload
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}


/** First-run gate shown when no Mapbox token is configured. */
export function TokenGate({
  onSave,
  onSkip,
}: {
  onSave: (token: string) => void
  onSkip: () => void
}) {
  const [token, setToken] = useState('')
  const valid = token.trim().startsWith('pk.') && token.trim().length > 20

  return (
    <div className="modal-backdrop">
      <div className="modal modal--token" role="dialog" aria-modal="true" aria-label="Connect Mapbox">
        <header className="modal__head">
          <div className="modal__title">
            <span className="modal__icon"><MapIcon /></span>
            <div>
              <h2>Add your Mapbox token</h2>
              <p>One key turns on the basemap, search, and directions</p>
            </div>
          </div>
        </header>
        <div className="modal__body">
          <section className="field-group">
            <label htmlFor="gate-token">Public access token</label>
            <input
              id="gate-token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="pk.your_public_token"
              spellCheck={false}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && valid) onSave(token.trim())
              }}
            />
            <p className="field-hint">
              Create a free token in your Mapbox account and paste it here. It stays in this browser.
              <a href="https://account.mapbox.com/access-tokens/" target="_blank" rel="noreferrer noopener">
                Get a token <ExternalIcon size={12} />
              </a>
            </p>
          </section>
          <p className="field-hint">
            Deploying? Set <code>VITE_MAPBOX_TOKEN</code> as an environment variable instead and this screen never appears.
          </p>
        </div>
        <footer className="modal__foot">
          <button className="link-btn" onClick={onSkip}>
            Explore without a map
          </button>
          <div className="modal__actions">
            <button className="btn btn--primary" disabled={!valid} onClick={() => onSave(token.trim())}>
              Save token
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

function MapIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4Z" />
      <path d="M9 4v13M15 7v13" />
    </svg>
  )
}
