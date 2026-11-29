import { useSyncExternalStore } from 'react'
import LightRays from './react-bits/LightRays'

const effectsQuery = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

function subscribe(onChange: () => void) {
  const media = window.matchMedia(effectsQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

export function useHeroEffects() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(effectsQuery).matches, () => false)
}

export default function HeroAtmosphere({ animated }: { animated: boolean }) {
  return (
    <div className="home-atmosphere" aria-hidden="true">
      {animated && (
        <LightRays
          raysOrigin="top-right"
          raysColor="#e82444"
          raysSpeed={0.23}
          lightSpread={0.95}
          rayLength={2.1}
          rayDensity={0.65}
          glow={0.44}
          haze={0.32}
          intensity={0.7}
          mouseInfluence={0.48}
          cursorShadow={false}
          clickPulse={false}
          intro={false}
          maxDevicePixelRatio={1}
        />
      )}
    </div>
  )
}
