import type { CSSProperties } from 'react'

const layers = Array.from({ length: 13 }, (_, index) => index)

export default function HeroMark() {
  return (
    <div className="home-mark" aria-hidden="true">
      <div className="home-mark__scene">
        <div className="home-mark__object">
          {layers.map((layer) => (
            <span key={layer} className="home-mark__layer" style={{ '--layer': layer } as CSSProperties} />
          ))}
          <div className="home-mark__face">
            <img src="/favicon.svg" width="64" height="64" alt="" />
          </div>
        </div>
      </div>
    </div>
  )
}
