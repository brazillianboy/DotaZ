// From Uiverse.io by kleenpulse - https://uiverse.io/kleenpulse/dangerous-horse-41
// MIT License, Copyright (c) kleenpulse (Liquid)
import type { ButtonHTMLAttributes } from 'react'
import './GradientButton.css'

type GradientButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }

export default function GradientButton({
  children, className, type = 'button', disabled, loading = false, ...props
}: GradientButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={className ? 'home-gradient-button ' + className : 'home-gradient-button'}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {children}
    </button>
  )
}
