import { useId, type ReactNode } from 'react'
import useSelectionGlider from './useSelectionGlider'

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
  const trackRef = useSelectionGlider(value, 'input:checked', options.length)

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
