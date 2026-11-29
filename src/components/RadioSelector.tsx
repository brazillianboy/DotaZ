import { useEffect, useId, useRef, type ReactNode } from 'react'

import './GlassRadioGroup.css'
import './QuickPanther.css'

interface RadioSelectorProps<Value extends string> {
  legend: string
  options: readonly { value: Value; label: ReactNode }[]
  value: Value
  onChange: (value: Value) => void
  variant: 'glass' | 'panther'
}

/** Native, controlled radios with a decorative indicator that follows the active label. */
export default function RadioSelector<Value extends string>({
  legend,
  options,
  value,
  onChange,
  variant,
}: RadioSelectorProps<Value>) {
  const groupId = useId()
  const trackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const track = trackRef.current
    if (!track) return

    const labels = Array.from(track.querySelectorAll('label'))
    const selected = track.querySelector('input:checked')?.closest('label')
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
    labels.forEach((label) => observer.observe(label))
    return () => observer.disconnect()
  }, [options, value])

  return (
    <fieldset className={`radio-selector radio-selector--${variant}`}>
      <legend>{legend}</legend>
      <div className="radio-selector__track" ref={trackRef}>
        {options.map((option) => (
          <label className="radio-selector__option" key={option.value}>
            <input
              name={groupId}
              type="radio"
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
        <span className="radio-selector__glider" aria-hidden="true" />
      </div>
    </fieldset>
  )
}
