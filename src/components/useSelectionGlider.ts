import { useEffect, useRef } from 'react'

/** Aligns the shared selector indicator to the active radio label or tab. */
export default function useSelectionGlider(value: string, selector: string, optionCount?: number) {
  const trackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const track = trackRef.current
    if (!track) return

    const options = Array.from(track.querySelectorAll<HTMLElement>('.radio-selector__option'))
    const selected = track.querySelector<HTMLElement>(selector)?.closest<HTMLElement>('.radio-selector__option')
    if (!selected) {
      track.removeAttribute('data-aligned')
      return
    }

    const align = () => {
      track.style.setProperty('--selector-x', `${selected.offsetLeft}px`)
      track.style.setProperty('--selector-y', `${selected.offsetTop}px`)
      track.style.setProperty('--selector-width', `${selected.offsetWidth}px`)
      track.style.setProperty('--selector-height', `${selected.offsetHeight}px`)
      track.setAttribute('data-aligned', '')
    }

    align()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', align)
      return () => window.removeEventListener('resize', align)
    }
    const observer = new ResizeObserver(align)
    observer.observe(track)
    options.forEach(option => observer.observe(option))
    return () => observer.disconnect()
  }, [selector, value, optionCount])

  return trackRef
}
