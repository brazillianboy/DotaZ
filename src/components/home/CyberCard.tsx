// From Uiverse.io by 00Kubi - https://uiverse.io/00Kubi/cowardly-eagle-56
// MIT License, Copyright (c) kennyotsu (kotsu), 00Kubi (Kubi)
import type { PointerEvent, ReactNode } from 'react'
import './CyberCard.css'

const corners = [1, 2, 3, 4]
const particles = [1, 2, 3, 4, 5, 6]

function trackPointer(event: PointerEvent<HTMLLIElement>) {
  if (event.pointerType !== 'mouse') return
  const { currentTarget, clientX, clientY } = event
  const box = currentTarget.getBoundingClientRect()
  const x = (clientX - box.left) / box.width
  const y = (clientY - box.top) / box.height
  currentTarget.style.setProperty('--cyber-x', x * 100 + '%')
  currentTarget.style.setProperty('--cyber-y', y * 100 + '%')
  currentTarget.style.setProperty('--cyber-rx', (0.5 - y) * 12 + 'deg')
  currentTarget.style.setProperty('--cyber-ry', (x - 0.5) * 10 + 'deg')
}

export default function CyberCard({ children }: { children: ReactNode }) {
  return (
    <li className="home-cyber" onPointerMove={trackPointer}>
      <div className="home-cyber__face">
        <div className="home-cyber__effects" aria-hidden="true">
          <span className="home-cyber__glare" />
          <span className="home-cyber__scan" />
          <span className="home-cyber__lines">{corners.map((n) => <i key={n} />)}</span>
          <span className="home-cyber__corners">{corners.map((n) => <i key={n} />)}</span>
          <span className="home-cyber__particles">{particles.map((n) => <i key={n} />)}</span>
        </div>
        <div className="home-cyber__content">{children}</div>
      </div>
    </li>
  )
}
