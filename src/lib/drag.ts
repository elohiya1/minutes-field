/**
 * Drag and drop built on Pointer Events, so one code path serves iPad touch, Apple
 * Pencil and mouse. A press that doesn't move is left alone and arrives as a click.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

const THRESHOLD = 8
/** Lift the dragged marker above the fingertip so the coach can see the target. */
const TOUCH_LIFT = 34

export interface Dragging<P, T> {
  payload: P
  x: number
  y: number
  target: T
}

interface Options<P, T> {
  resolve: (x: number, y: number, payload: P) => T
  onDrop: (payload: P, target: T) => void
}

export function useDrag<P, T>(options: Options<P, T>) {
  const [dragging, setDragging] = useState<Dragging<P, T> | null>(null)
  const latest = useRef(options)
  latest.current = options
  const active = useRef(false)
  const swallowClick = useRef(false)
  const cleanup = useRef<(() => void) | null>(null)

  useEffect(() => {
    // Safari only honours preventDefault from a listener that exists before the touch.
    const block = (event: TouchEvent) => {
      if (active.current) event.preventDefault()
    }
    document.addEventListener('touchmove', block, { passive: false })
    return () => {
      document.removeEventListener('touchmove', block)
      cleanup.current?.()
    }
  }, [])

  const start = useCallback((event: ReactPointerEvent, payload: P) => {
    if (!event.isPrimary || event.button !== 0) return
    cleanup.current?.()
    swallowClick.current = false
    const { pointerId, clientX: x0, clientY: y0, pointerType } = event
    const lift = pointerType === 'mouse' ? 0 : TOUCH_LIFT

    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return
      if (!active.current) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) < THRESHOLD) return
        active.current = true
        swallowClick.current = true
      }
      const x = e.clientX
      const y = e.clientY - lift
      setDragging({ payload, x, y, target: latest.current.resolve(x, y, payload) })
    }
    const finish = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return
      const dropped = active.current && e.type === 'pointerup'
      stop()
      // Forget the drag once its trailing click has had a chance to arrive.
      setTimeout(() => (swallowClick.current = false), 400)
      if (dropped) {
        const x = e.clientX
        const y = e.clientY - lift
        latest.current.onDrop(payload, latest.current.resolve(x, y, payload))
      }
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop()
    }
    function stop() {
      active.current = false
      cleanup.current = null
      setDragging(null)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('keydown', escape)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('keydown', escape)
    cleanup.current = stop
  }, [])

  /** True when the click that follows a drag should be ignored. */
  const wasDragged = useCallback(() => swallowClick.current, [])

  return { dragging, start, wasDragged }
}
