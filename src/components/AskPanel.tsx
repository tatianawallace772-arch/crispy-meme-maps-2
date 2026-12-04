import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { AskPlace, ChatMessage } from '../lib/types'
import {
  ArrowLeftIcon,
  CloseIcon,
  DirectionsIcon,
  PinIcon,
  SendIcon,
  SparkleIcon,
  SpinnerIcon,
  TrashIcon,
  WarningIcon,
} from './Icons'

interface Props {
  open: boolean
  messages: ChatMessage[]
  pending: boolean
  draft: string
  onDraftChange: (value: string) => void
  onSend: (text: string) => void
  onClose: () => void
  onClear: () => void
  onPlaceClick: (place: AskPlace) => void
  onDirections: (place: AskPlace) => void
  onShowAll: (places: AskPlace[]) => void
  onRetry: () => void
  status: string | null
}

const SUGGESTIONS = [
  'Best coffee near me',
  'Plan a 3-hour afternoon around here',
  'Where should I eat within walking distance?',
  'What is this neighborhood known for?',
]

function renderInline(text: string, keyPrefix: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g)
  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`
    if (/^\*\*[^*]+\*\*$/.test(part)) {
      return <strong key={key}>{part.slice(2, -2)}</strong>
    }
    if (/^`[^`]+`$/.test(part)) {
      return <code key={key}>{part.slice(1, -1)}</code>
    }
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (link) {
      return (
        <a key={key} href={link[2]} target="_blank" rel="noreferrer noopener">
          {link[1]}
        </a>
      )
    }
    return <Fragment key={key}>{part}</Fragment>
  })
}

function RichText({ text }: { text: string }) {
  const blocks = useMemo(() => {
    const lines = text.split(/\n/)
    const out: { type: 'p' | 'ul' | 'ol'; items: string[] }[] = []
    for (const raw of lines) {
      const line = raw.trimEnd()
      if (!line.trim()) {
        if (out.length && out[out.length - 1].items.length) out.push({ type: 'p', items: [] })
        continue
      }
      const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
      const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
      if (bullet) {
        const last = out[out.length - 1]
        if (last && last.type === 'ul') last.items.push(bullet[1])
        else out.push({ type: 'ul', items: [bullet[1]] })
      } else if (numbered) {
        const last = out[out.length - 1]
        if (last && last.type === 'ol') last.items.push(numbered[1])
        else out.push({ type: 'ol', items: [numbered[1]] })
      } else if (/^#{1,4}\s/.test(line)) {
        out.push({ type: 'p', items: [line.replace(/^#{1,4}\s/, '')] })
      } else {
        out.push({ type: 'p', items: [line] })
      }
    }
    return out.filter((b) => (b.type === 'p' ? b.items.length : true))
  }, [text])

  return (
    <div className="rich">
      {blocks.map((block, blockIndex) => {
        if (block.type === 'ul') {
          return (
            <ul key={blockIndex}>
              {block.items.map((item, i) => (
                <li key={i}>{renderInline(item, `${blockIndex}-${i}`)}</li>
              ))}
            </ul>
          )
        }
        if (block.type === 'ol') {
          return (
            <ol key={blockIndex}>
              {block.items.map((item, i) => (
                <li key={i}>{renderInline(item, `${blockIndex}-${i}`)}</li>
              ))}
            </ol>
          )
        }
        return (
          <p key={blockIndex}>
            {block.items.map((line, i) => (
              <Fragment key={i}>
                {renderInline(line, `${blockIndex}-${i}`)}
                {i < block.items.length - 1 && <br />}
              </Fragment>
            ))}
          </p>
        )
      })}
    </div>
  )
}

export default function AskPanel(props: Props) {
  const {
    open,
    messages,
    pending,
    draft,
    onDraftChange,
    onSend,
    onClose,
    onClear,
    onPlaceClick,
    onDirections,
    onShowAll,
    onRetry,
    status,
  } = props
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const [showJump, setShowJump] = useState(false)

  useEffect(() => {
    if (!open) return
    const el = scrollRef.current
    if (!el) return
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    else el.scrollTop = el.scrollHeight
  }, [messages.length, pending, open])

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 200)
  }, [open])

  const submit = (value?: string) => {
    const text = (value ?? draft).trim()
    if (!text || pending) return
    onSend(text)
    onDraftChange('')
  }

  const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user')
  const isEmpty = messages.length === 0

  return (
    <aside className={`ask ${open ? 'is-open' : ''}`} aria-hidden={!open} aria-label="Ask Maps">
      <header className="ask__head">
        <div className="ask__badge">
          <SparkleIcon size={18} />
        </div>
        <div className="ask__titles">
          <h2>Ask Maps</h2>
          <span>AI copilot for the map</span>
        </div>
        <div className="ask__head-actions">
          {messages.length > 0 && (
            <button className="icon-btn" onClick={onClear} aria-label="Clear conversation" title="Clear chat">
              <TrashIcon size={16} />
            </button>
          )}
          <button className="icon-btn" onClick={onClose} aria-label="Close Ask Maps">
            <CloseIcon size={18} />
          </button>
        </div>
      </header>

      <div
        className="ask__scroll"
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          setShowJump(el.scrollHeight - el.scrollTop - el.clientHeight > 160)
        }}
      >
        {isEmpty && (
          <div className="ask__welcome">
            <div className="ask__welcome-art" aria-hidden>
              <span className="orb orb--1" />
              <span className="orb orb--2" />
              <span className="orb orb--3" />
              <SparkleIcon size={26} />
            </div>
            <h3>Ask anything about the map</h3>
            <p>
              Get recommendations, compare neighborhoods, or have me drop the right places on the map for you.
            </p>
            <div className="ask__suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="ask__chip" onClick={() => submit(s)}>
                  {s}
                </button>
              ))}
            </div>
            <div className="ask__hint">
              <PinIcon size={13} /> Answers are placed on the map when I can find them.
            </div>
          </div>
        )}

        {messages.map((message) => (
          <div key={message.id} className={`msg msg--${message.role} ${message.error ? 'msg--error' : ''}`}>
            {message.role === 'assistant' && (
              <div className="msg__avatar" aria-hidden>
                {message.error ? <WarningIcon size={14} /> : <SparkleIcon size={14} />}
              </div>
            )}
            <div className="msg__bubble">
              {message.pending ? (
                <div className="typing" aria-label="Thinking">
                  <span />
                  <span />
                  <span />
                </div>
              ) : message.error ? (
                <div className="msg__error">
                  <strong>{message.text}</strong>
                  {message.places?.[0]?.note && <p>{message.places[0].note}</p>}
                  <div className="msg__error-actions">
                    <button className="btn btn--ghost btn--sm" onClick={onRetry}>
                      Retry
                    </button>
                  </div>
                </div>
              ) : (
                <RichText text={message.text} />
              )}

              {!!message.places?.length && (
                <div className="ask-places">
                  <div className="ask-places__head">
                    <span>{message.places.length} place{message.places.length > 1 ? 's' : ''} on the map</span>
                    <button className="link-btn" onClick={() => onShowAll(message.places!)}>
                      Show all
                    </button>
                  </div>
                  {message.places.map((place, index) => (
                    <div className="ask-place" key={`${place.name}-${index}`}>
                      <button className="ask-place__main" onClick={() => onPlaceClick(place)}>
                        <span className="ask-place__pin">{index + 1}</span>
                        <span className="ask-place__text">
                          <span className="ask-place__name">{place.name}</span>
                          {place.address && <span className="ask-place__meta">{place.address}</span>}
                        </span>
                      </button>
                      <button
                        className="icon-btn icon-btn--sm"
                        onClick={() => onDirections(place)}
                        aria-label={`Directions to ${place.name}`}
                        title="Directions"
                      >
                        <DirectionsIcon size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {showJump && (
        <button
          className="ask__jump"
          onClick={() => {
            const el = scrollRef.current
            if (!el) return
            if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
            else el.scrollTop = el.scrollHeight
          }}
        >
          Latest ↓
        </button>
      )}

      <footer className="ask__footer">
        {lastUserMessage && !pending && (
          <div className="ask__followups">
            <button onClick={() => submit('What else is nearby?')}>What else is nearby?</button>
            <button onClick={() => submit('Which one is closest to me?')}>Closest to me</button>
            <button onClick={() => submit('Make it a walking route')}>Walking route</button>
          </div>
        )}
        <div className="ask__composer">
          <textarea
            ref={inputRef}
            value={draft}
            rows={1}
            placeholder="Ask about places, routes, neighborhoods…"
            onChange={(e) => {
              onDraftChange(e.target.value)
              const el = e.currentTarget
              el.style.height = 'auto'
              el.style.height = `${Math.min(140, el.scrollHeight)}px`
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <button
            className="ask__send"
            onClick={() => submit()}
            disabled={!draft.trim() || pending}
            aria-label="Send message"
          >
            {pending ? <SpinnerIcon size={17} /> : <SendIcon size={17} />}
          </button>
        </div>
        <div className="ask__footnote">
          {status ? <span>{status}</span> : <span>Powered by your Ask Maps workflow</span>}
          <button className="link-btn" onClick={onClose} aria-label="Minimize">
            <ArrowLeftIcon size={12} /> Hide
          </button>
        </div>
      </footer>
    </aside>
  )
}
