import { useEffect, useRef, useState } from 'react'
import { canRenderThree } from './webgl-support'

interface GymHeroScene3DProps {
  className?: string
  accentHex?: string
}

/**
 * Subtle ambient low-poly spatial grid & ring backdrop for /login and /desk/$gymSlug/qr.
 * Always keeps foreground QR/card surfaces opaque and unobstructed.
 * Dynamically imports Three.js strictly inside useEffect (SSR-safe).
 */
export function GymHeroScene3D({
  className = '',
  accentHex = '#10b981',
}: GymHeroScene3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [fallback, setFallback] = useState(false)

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

        const width = container.clientWidth || window.innerWidth
        const height = container.clientHeight || window.innerHeight

        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100)
        camera.position.set(0, 4.8, 10.5)
        camera.lookAt(0, 0, 0)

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
        renderer.setSize(width, height)
        renderer.domElement.style.display = 'block'
        renderer.domElement.style.width = '100%'
        renderer.domElement.style.height = '100%'
        container.appendChild(renderer.domElement)

        // Procedural floor grid
        const grid = new THREE.GridHelper(28, 28, accentHex, '#1e293b')
        grid.position.y = -2.2
        const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material]
        gridMats.forEach((m) => {
          m.transparent = true
          m.opacity = 0.28
        })
        scene.add(grid)

        // Procedural orbital rings
        const ringGeo1 = new THREE.TorusGeometry(4.2, 0.03, 12, 96)
        const ringMat1 = new THREE.MeshBasicMaterial({
          color: accentHex,
          transparent: true,
          opacity: 0.25,
        })
        const ring1 = new THREE.Mesh(ringGeo1, ringMat1)
        ring1.rotation.x = Math.PI * 0.42
        ring1.position.y = -0.3
        scene.add(ring1)

        const ringGeo2 = new THREE.TorusGeometry(6.1, 0.02, 8, 96)
        const ringMat2 = new THREE.MeshBasicMaterial({
          color: '#38bdf8',
          transparent: true,
          opacity: 0.16,
        })
        const ring2 = new THREE.Mesh(ringGeo2, ringMat2)
        ring2.rotation.x = Math.PI * 0.52
        ring2.rotation.z = 0.2
        ring2.position.y = -0.8
        scene.add(ring2)

        // Subtle floating node points
        const count = 48
        const positions = new Float32Array(count * 3)
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2
          const r = 3.6 + (i % 5) * 1.1
          positions[i * 3] = Math.cos(angle) * r
          positions[i * 3 + 1] = -1.6 + ((i * 17) % 10) * 0.35
          positions[i * 3 + 2] = Math.sin(angle) * r
        }
        const ptGeo = new THREE.BufferGeometry()
        ptGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
        const ptMat = new THREE.PointsMaterial({
          color: accentHex,
          size: 0.1,
          transparent: true,
          opacity: 0.5,
        })
        const pts = new THREE.Points(ptGeo, ptMat)
        scene.add(pts)

        const handleResize = () => {
          if (disposed || !container) return
          const w = container.clientWidth || window.innerWidth
          const h = container.clientHeight || window.innerHeight
          camera.aspect = w / h
          camera.updateProjectionMatrix()
          renderer.setSize(w, h)
        }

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
        window.addEventListener('resize', handleResize)
        document.addEventListener('visibilitychange', handleVisibility)

        let lastTime = performance.now()
        let elapsed = 0

        const animate = () => {
          if (disposed || contextLost || isHidden) return
          const now = performance.now()
          const dt = Math.min((now - lastTime) / 1000, 0.05)
          lastTime = now
          elapsed += dt

          ring1.rotation.z = elapsed * 0.08
          ring2.rotation.z = -elapsed * 0.05
          pts.rotation.y = elapsed * 0.04
          grid.position.z = (elapsed * 0.3) % 1

          renderer.render(scene, camera)
          rafId = requestAnimationFrame(animate)
        }

        animate()

        cleanupFns.push(() => {
          cancelAnimationFrame(rafId)
          window.removeEventListener('resize', handleResize)
          document.removeEventListener('visibilitychange', handleVisibility)
          renderer.domElement.removeEventListener('webglcontextlost', handleLost)
          renderer.domElement.removeEventListener('webglcontextrestored', handleRestored)
          ringGeo1.dispose()
          ringMat1.dispose()
          ringGeo2.dispose()
          ringMat2.dispose()
          ptGeo.dispose()
          ptMat.dispose()
          grid.geometry.dispose()
          gridMats.forEach((m) => m.dispose())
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
  }, [accentHex])

  if (fallback) {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(circle_at_50%_20%,rgba(16,185,129,0.14),transparent_55%),linear-gradient(to_bottom,#0a0d12,#0d131c)] ${className}`}
      />
    )
  }

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    />
  )
}
