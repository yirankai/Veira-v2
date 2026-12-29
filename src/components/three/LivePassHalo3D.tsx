import { useEffect, useRef, useState } from 'react'
import { canRenderThree } from './webgl-support'
import { STANDING_COLORS, type FloorStanding } from '@/lib/standing'

interface LivePassHalo3DProps {
  standing: FloorStanding
  className?: string
}

/**
 * Subtle metallic/holographic rotating status ring behind the member avatar on /member.
 * Reinforces anti-screenshot liveness and reacts gently to pointer/touch tilt.
 * Strictly client-side dynamic import of Three.js with full disposal and 2D fallback.
 */
export function LivePassHalo3D({ standing, className = '' }: LivePassHalo3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [fallback, setFallback] = useState(false)
  const colorHex = STANDING_COLORS[standing]

  useEffect(() => {
    const container = containerRef.current
    if (!container || !canRenderThree()) {
      setFallback(true)
      return
    }

    let disposed = false
    let rafId = 0
    let contextLost = false
    let cleanupFns: Array<() => void> = []

    import('three')
      .then((THREE) => {
        if (disposed || !container) return

        const size = container.clientWidth || 180
        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50)
        camera.position.set(0, 0, 4.6)

        let renderer: InstanceType<typeof THREE.WebGLRenderer>
        try {
          renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: true,
            powerPreference: 'low-power',
          })
        } catch {
          setFallback(true)
          return
        }

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        renderer.setSize(size, size)
        renderer.domElement.style.display = 'block'
        renderer.domElement.style.width = '100%'
        renderer.domElement.style.height = '100%'
        container.appendChild(renderer.domElement)

        const amb = new THREE.AmbientLight('#ffffff', 0.9)
        scene.add(amb)
        const dir = new THREE.DirectionalLight(colorHex, 2.2)
        dir.position.set(3, 4, 5)
        scene.add(dir)

        const group = new THREE.Group()
        scene.add(group)

        const outerGeo = new THREE.TorusGeometry(1.42, 0.065, 20, 80)
        const outerMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          metalness: 0.85,
          roughness: 0.22,
          emissive: colorHex,
          emissiveIntensity: 0.35,
        })
        const outerRing = new THREE.Mesh(outerGeo, outerMat)
        group.add(outerRing)

        const innerGeo = new THREE.TorusGeometry(1.18, 0.025, 12, 64)
        const innerMat = new THREE.MeshStandardMaterial({
          color: '#e2e8f0',
          metalness: 0.9,
          roughness: 0.18,
          transparent: true,
          opacity: 0.65,
        })
        const innerRing = new THREE.Mesh(innerGeo, innerMat)
        innerRing.rotation.x = 0.55
        group.add(innerRing)

        let targetTiltX = 0
        let targetTiltY = 0
        const handlePointer = (e: PointerEvent) => {
          const rect = container.getBoundingClientRect()
          const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2
          const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2
          targetTiltY = Math.max(-0.35, Math.min(0.35, nx * 0.35))
          targetTiltX = Math.max(-0.35, Math.min(0.35, ny * 0.35))
        }
        window.addEventListener('pointermove', handlePointer, { passive: true })

        const handleLost = (e: Event) => {
          e.preventDefault()
          contextLost = true
          cancelAnimationFrame(rafId)
        }
        const handleRestored = () => {
          contextLost = false
          animate()
        }

        let isHidden = document.hidden
        const handleVisibility = () => {
          isHidden = document.hidden
          if (!isHidden && !contextLost && !disposed) {
            lastTime = performance.now()
            animate()
          } else {
            cancelAnimationFrame(rafId)
          }
        }

        renderer.domElement.addEventListener('webglcontextlost', handleLost)
        renderer.domElement.addEventListener('webglcontextrestored', handleRestored)
        document.addEventListener('visibilitychange', handleVisibility)

        let lastTime = performance.now()
        let elapsed = 0
        const animate = () => {
          if (disposed || contextLost || isHidden) return
          const now = performance.now()
          const dt = Math.min((now - lastTime) / 1000, 0.05)
          lastTime = now
          elapsed += dt

          group.rotation.x += (targetTiltX - group.rotation.x) * 0.08
          group.rotation.y += (targetTiltY - group.rotation.y) * 0.08
          outerRing.rotation.z = elapsed * 0.55
          innerRing.rotation.z = -elapsed * 0.85
          innerRing.rotation.y = Math.sin(elapsed * 0.7) * 0.35

          renderer.render(scene, camera)
          rafId = requestAnimationFrame(animate)
        }

        animate()

        cleanupFns.push(() => {
          cancelAnimationFrame(rafId)
          window.removeEventListener('pointermove', handlePointer)
          document.removeEventListener('visibilitychange', handleVisibility)
          renderer.domElement.removeEventListener('webglcontextlost', handleLost)
          renderer.domElement.removeEventListener('webglcontextrestored', handleRestored)
          outerGeo.dispose()
          outerMat.dispose()
          innerGeo.dispose()
          innerMat.dispose()
          renderer.dispose()
          if (renderer.domElement.parentNode === container) {
            container.removeChild(renderer.domElement)
          }
        })
      })
      .catch(() => {
        if (!disposed) setFallback(true)
      })

    return () => {
      disposed = true
      cleanupFns.forEach((fn) => fn())
      cleanupFns = []
    }
  }, [colorHex])

  if (fallback) {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-full border-2 ${className}`}
        style={{
          borderColor: colorHex,
          boxShadow: `0 0 28px ${colorHex}44`,
        }}
      />
    )
  }

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 ${className}`}
    />
  )
}
