import { useEffect } from 'react'
import { CheckIcon, CloseIcon, WarningIcon } from './Icons'

export interface Toast {
  id: string
  message: string
  tone?: 'info' | 'success' | 'error'
  action?: { label: string; onClick: () => void }
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), toast.tone === 'error' ? 7000 : 4200)
    return () => window.clearTimeout(timer)
  }, [toast.id, toast.tone, onDismiss])

  return (
    <div className={`toast toast--${toast.tone ?? 'info'}`} role="status">
      <span className="toast__icon">
        {toast.tone === 'success' ? <CheckIcon size={15} /> : toast.tone === 'error' ? <WarningIcon size={15} /> : null}
      </span>
      <span className="toast__text">{toast.message}</span>
      {toast.action && (
        <button
          className="toast__action"
          onClick={() => {
            toast.action?.onClick()
            onDismiss(toast.id)
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button className="toast__close" onClick={() => onDismiss(toast.id)} aria-label="Dismiss">
        <CloseIcon size={14} />
      </button>
    </div>
  )
}

export default function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: Toast[]
  onDismiss: (id: string) => void
}) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  )
}
