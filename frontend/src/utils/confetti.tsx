import { useEffect, useRef, useState } from "react"
import "../css/confetti.css"

type ConfettiShape = "rectangle" | "circle" | "triangle"

type ConfettiParticle = {
  id: number;
  x: number;
  y: number;
  colour: string;
  shape: ConfettiShape;
  fallSpeed: number
  drift: number
  waveAmplitude: number
  waveFrequency: number
  phase: number
  spin: number
};

const COLOURS = [
  "#FF595E", "#FFCA3A", "#8AC926", "#1982C4",
  "#6A4C93", "#FF70A6", "#00C2A8", "#FF8C42",
]

const SHAPES: ConfettiShape[] = ["rectangle", "circle", "triangle"]
const DURATION_MS = 2200

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

export function Confetti({ parent }: { parent: HTMLDivElement }) {
  const [particles, setParticles] = useState<ConfettiParticle[]>([])
  const elements = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    const { width, height } = parent.getBoundingClientRect()

    setParticles(
      Array.from({ length: 200 }, (_, id) => ({
        id,
        x: Math.random() * width,
        y: Math.random() * height * 0.2,
        colour: pick(COLOURS),
        shape: pick(SHAPES),
        fallSpeed: 70 + Math.random() * 130,
        drift: (Math.random() - 0.5) * 40,
        waveAmplitude: 8 + Math.random() * 24,
        waveFrequency: 2 + Math.random() * 4,
        phase: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 360,
      }))
    )
  }, [parent])

  useEffect(() => {
    if (particles.length === 0) return

    let frame = 0
    let startTime: number | null = null

    const animate = (timestamp: number) => {
      if (startTime === null) startTime = timestamp
      const elapsed = timestamp - startTime
      const seconds = elapsed / 1000

      particles.forEach((particle, i) => {
        const element = elements.current[i]
        if (!element) return

        const wave = particle.waveAmplitude * (Math.sin(seconds * particle.waveFrequency + particle.phase) - Math.sin(particle.phase))

        const xOffset = particle.drift * seconds + wave
        const yOffset = particle.fallSpeed * seconds

        element.style.transform =
          `translate3d(${xOffset}px, ${yOffset}px, 0) ` +
          `rotate(${particle.spin * seconds}deg)`
        element.style.opacity = String(Math.max(0, 1 - elapsed / DURATION_MS))
      })

      if (elapsed < DURATION_MS) {
        frame = requestAnimationFrame(animate)
      }
    };

    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [particles])

  return (
    <div className="confetti-wrapper" aria-hidden="true">
      {particles.map((particle, i) => (
        <div
          key={particle.id}
          ref={element => { elements.current[i] = element }}
          className={`confetti confetti--${particle.shape}`}
          style={{
            left: `${particle.x}px`,
            top: `${particle.y}px`,
            backgroundColor: particle.colour,
          }}
        />
      ))}
    </div>
  )
}