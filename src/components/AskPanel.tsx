import { useMemo } from 'react'
import type { AskPlace, ChatMessage } from '../lib/types'
import { getAskWidgetUrl, normaliseWidgetUrl } from '../lib/ask'
import { CloseIcon, ExternalIcon, SparkleIcon, WarningIcon } from './Icons'

/**
 * Dappier's Ask AI ships as a hosted widget page, not a JSON API: the
 * `https://<tenant>.web.dappier.com/askai2/wd_...` URL *is* the product, and it
 * is designed to be embedded in an iframe (that is what the Dappier loader
 * script does on publisher sites). Calling it with fetch() only ever returns
 * the page markup, which is why the old proxy path reported "unreachable".
 *
 * The chat-specific props below are kept so existing callers keep compiling
 * and so the answer parser stays reachable if a JSON endpoint is wired up
 * later; this panel itself renders the widget.
 */
interface Props {
  open: boolean
  onClose: () => void
  messages?: ChatMessage[]
  pending?: boolean
  draft?: string
  onDraftChange?: (value: string) => void
  onSend?: (text: string) => void
  onClear?: () => void
  onPlaceClick?: (place: AskPlace) => void
  onDirections?: (place: AskPlace) => void
  onShowAll?: (places: AskPlace[]) => void
  onRetry?: () => void
  status?: string | null
}

export default function AskPanel(props: Props) {
  const { open, onClose } = props
  // Re-read whenever the panel opens so a URL saved in Settings takes effect.
  const rawUrl = useMemo(() => getAskWidgetUrl(), [open])
  const widgetUrl = normaliseWidgetUrl(rawUrl)

  return (
    <aside className={`ask ${open ? 'is-open' : ''}`} aria-hidden={!open} aria-label="Ask Maps">
      <header className="ask__head">
        <div className="ask__badge">
          <SparkleIcon size={18} />
        </div>
        <div className="ask__titles">
          <h2>Ask Maps</h2>
          <span>Powered by Dappier</span>
        </div>
        <div className="ask__head-actions">
          {widgetUrl && (
            <a
              className="icon-btn"
              href={widgetUrl}
              target="_blank"
              rel="noreferrer noopener"
              aria-label="Open Ask Maps in a new tab"
              title="Open in a new tab"
            >
              <ExternalIcon size={16} />
            </a>
          )}
          <button className="icon-btn" onClick={onClose} aria-label="Close Ask Maps">
            <CloseIcon size={18} />
          </button>
        </div>
      </header>

      <div className="ask__embed">
        {widgetUrl ? (
          <iframe
            key={widgetUrl}
            className="ask__frame"
            src={widgetUrl}
            title="Ask Maps chat"
            allow="clipboard-write"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <div className="ask__fallback">
            <WarningIcon size={22} />
            <strong>Ask Maps is not configured</strong>
            <p>
              Add the widget link from Dappier (it looks like
              <code> https://…web.dappier.com/askai2/wd_…</code>) under Settings → Ask Maps.
            </p>
          </div>
        )}
      </div>

      <footer className="ask__footnote">
        <span>{widgetUrl ? 'Answers come from your Dappier agent' : 'No widget URL set'}</span>
        {widgetUrl && (
          <a className="link-btn" href={widgetUrl} target="_blank" rel="noreferrer noopener">
            Open in new tab
            <ExternalIcon size={12} />
          </a>
        )}
      </footer>
    </aside>
  )
}
