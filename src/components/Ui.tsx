import { Check, CloudOff, LoaderCircle, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useStore } from '../lib/store'

interface ModalProps {
  label: string
  onClose: () => void
  children: ReactNode
  variant?: 'dialog' | 'drawer'
}

export function Modal({ label, onClose, children, variant = 'dialog' }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={variant}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  disabled?: boolean
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          disabled={disabled}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function SaveStatus() {
  const { saveState } = useStore()
  return (
    <span className={`save-status ${saveState}`} role="status">
      {saveState === 'saved' && (
        <>
          <Check aria-hidden /> Saved
        </>
      )}
      {saveState === 'saving' && (
        <>
          <LoaderCircle aria-hidden className="spin" /> Saving…
        </>
      )}
      {saveState === 'retrying' && (
        <>
          <CloudOff aria-hidden /> Offline: not saved yet, retrying
        </>
      )}
    </span>
  )
}

export function ToastView() {
  const { toast, dismiss } = useStore()
  return (
    <div className="toast-layer" aria-live="polite">
      {toast && (
        <div key={toast.id} className={`toast ${toast.tone}`}>
          {toast.tone === 'good' ? <Check aria-hidden /> : <TriangleAlert aria-hidden />}
          <span>{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              className="button primary small"
              onClick={() => {
                dismiss()
                toast.action!.run()
              }}
            >
              {toast.action.label}
            </button>
          )}
          <button type="button" className="icon-button" aria-label="Dismiss" onClick={dismiss}>
            <X aria-hidden />
          </button>
        </div>
      )}
    </div>
  )
}
