import { useEffect, useRef, useState } from 'react'
import { canRenderThree } from './webgl-support'
import { STANDING_COLORS } from '@/lib/standing'
import type { LiveFloorMember } from '@/features/floor/floor.functions'

interface FloorMap3DProps {
  members: LiveFloorMember[]
  selectedCheckinId?: string | null
  onSelectMember: (member: LiveFloorMember) => void
  onFallback?: () => void
}

type ViewPreset = 'iso' | 'top' | 'low' | 'reset'

/**
 * Interactive isometric Three.js gym floor room with:
 * - drag-to-orbit, scroll-wheel zoom, and Iso / Top / Low / Reset camera presets
 * - raycast-clickable member beacons colored by standing:
 *   Red (overdue), Orange (extension), Yellow (pending_verification), Green (paid).
 * Dynamically imports Three.js strictly inside useEffect (SSR-safe).
 */
export function FloorMap3D({
  members,
  selectedCheckinId = null,
  onSelectMember,
  onFallback,
}: FloorMap3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const onSelectRef = useRef(onSelectMember)
  onSelectRef.current = onSelectMember
  const presetRef = useRef<(preset: ViewPreset) => void>(() => {})
  const [fallback, setFallback] = useState(false)

  useEffect(() => {
    const container = containerRef.current
    if (!container || !canRenderThree()) {
      setFallback(true)
      onFallback?.()
      return
    }

    let disposed = false
    let rafId = 0
    let contextLost = false
    const cleanupFns: Array<() => void> = []

    import('three')
      .then((THREE) => {
        if (disposed || !container) return

        const width = container.clientWidth || 640
        const height = 380

        const scene = new THREE.Scene()
        scene.background = new THREE.Color('#0c1016')

        const aspect = width / height
        const d = 7.6
        const camera = new THREE.OrthographicCamera(
          -d * aspect,
          d * aspect,
          d,
          -d,
          0.1,
          100
        )

        // Orbit spherical state
        let theta = Math.PI / 4
        let phi = 0.88
        let zoom = 1
        const radius = 18

        const updateCamera = () => {
          const clampedPhi = Math.max(0.2, Math.min(1.42, phi))
          phi = clampedPhi
          const clampedZoom = Math.max(0.65, Math.min(1.8, zoom))
          zoom = clampedZoom

          camera.position.set(
            radius * Math.sin(phi) * Math.sin(theta),
            radius * Math.cos(phi),
            radius * Math.sin(phi) * Math.cos(theta)
          )
          camera.lookAt(0, 0.3, 0)
          camera.zoom = zoom
          camera.updateProjectionMatrix()
        }
        updateCamera()

        presetRef.current = (preset: ViewPreset) => {
          if (preset === 'iso' || preset === 'reset') {
            theta = Math.PI / 4
            phi = 0.88
            zoom = 1
          } else if (preset === 'top') {
            theta = 0
            phi = 0.22
            zoom = 1.05
          } else if (preset === 'low') {
            theta = Math.PI / 4
            phi = 1.32
            zoom = 1.15
          }
          updateCamera()
        }

        let renderer: InstanceType<typeof THREE.WebGLRenderer>
        try {
          renderer = new THREE.WebGLRenderer({
            antialias: true,
            powerPreference: 'default',
          })
        } catch {
          setFallback(true)
          onFallback?.()
          return
        }

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        renderer.setSize(width, height)
        renderer.domElement.style.display = 'block'
        renderer.domElement.style.width = '100%'
        renderer.domElement.style.height = '100%'
        renderer.domElement.style.cursor = 'grab'
        renderer.domElement.style.touchAction = 'none'
        container.appendChild(renderer.domElement)

        // Lighting
        scene.add(new THREE.AmbientLight('#e2e8f0', 0.72))
        const keyLight = new THREE.DirectionalLight('#fff4db', 1.25)
        keyLight.position.set(8, 16, 6)
        scene.add(keyLight)

        const disposableGeos: Array<{ dispose: () => void }> = []
        const disposableMats: Array<{ dispose: () => void }> = []

        const trackGeo = <T extends { dispose: () => void }>(g: T): T => {
          disposableGeos.push(g)
          return g
        }
        const trackMat = <T extends { dispose: () => void }>(m: T): T => {
          disposableMats.push(m)
          return m
        }

        // Main floor slab
        const floorGeo = trackGeo(new THREE.BoxGeometry(13.5, 0.25, 9.5))
        const floorMat = trackMat(
          new THREE.MeshStandardMaterial({ color: '#141820', roughness: 0.9, metalness: 0.1 })
        )
        const floorMesh = new THREE.Mesh(floorGeo, floorMat)
        floorMesh.position.y = -0.125
        scene.add(floorMesh)

        const grid = new THREE.GridHelper(13, 13, '#283040', '#1b212d')
        grid.position.y = 0.01
        scene.add(grid)
        disposableGeos.push(grid.geometry)
        const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material]
        gridMats.forEach((m) => disposableMats.push(m))

        // Zone blocks (procedural gym layout)
        const addZone = (
          x: number,
          z: number,
          w: number,
          h: number,
          depth: number,
          color: string
        ) => {
          const geo = trackGeo(new THREE.BoxGeometry(w, h, depth))
          const mat = trackMat(
            new THREE.MeshStandardMaterial({
              color,
              roughness: 0.65,
              metalness: 0.25,
            })
          )
          const mesh = new THREE.Mesh(geo, mat)
          mesh.position.set(x, h / 2, z)
          scene.add(mesh)
          return mesh
        }

        addZone(-4.6, 3.3, 3.2, 0.95, 1.0, '#2a2f3a') // Reception / QR Desk Counter
        addZone(-3.8, -2.2, 2.8, 1.35, 2.2, '#222731') // Squat Rack Zone
        addZone(3.9, -2.2, 3.0, 0.65, 2.4, '#1e2430') // Cardio Zone
        addZone(3.4, 2.2, 3.6, 0.12, 2.4, '#242b29') // Functional / Mat Zone

        interface BeaconEntry {
          member: LiveFloorMember
          mesh: InstanceType<typeof THREE.Mesh>
          ring: InstanceType<typeof THREE.Mesh>
          baseHeight: number
          pulseSpeed: number
          phase: number
        }

        const beacons: BeaconEntry[] = []
        const clickableMeshes: InstanceType<typeof THREE.Mesh>[] = []

        const slots: Array<[number, number]> = [
          [-2.0, -0.3],
          [0.0, -1.6],
          [1.6, 0.1],
          [-0.6, 1.7],
          [1.4, -2.4],
          [-3.1, 0.9],
          [2.8, 1.5],
          [-1.5, 2.9],
          [0.8, 2.9],
          [-4.2, -0.4],
          [4.2, 0.0],
          [0.2, -0.1],
        ]

        members.forEach((member, idx) => {
          const [sx, sz] = slots[idx % slots.length]
          const jitterX = idx >= slots.length ? ((idx % 3) - 1) * 0.6 : 0
          const jitterZ = idx >= slots.length ? (Math.floor(idx / slots.length) % 2) * 0.6 : 0

          const color = STANDING_COLORS[member.standing]
          const isOverdue = member.standing === 'overdue'
          const severity = isOverdue ? Math.min(1, member.days_past_due / 30) : 0
          const baseHeight = isOverdue ? 1.15 + severity * 0.85 : member.standing === 'grace' ? 1.05 : 0.85
          const pulseSpeed = isOverdue ? 2.8 + severity * 3.0 : member.standing === 'grace' ? 1.8 : 0.8

          const geo = trackGeo(new THREE.CylinderGeometry(0.28, 0.34, baseHeight, 18))
          const isSelected = member.checkin_id === selectedCheckinId
          const mat = trackMat(
            new THREE.MeshStandardMaterial({
              color,
              emissive: color,
              emissiveIntensity: isSelected ? 0.78 : isOverdue ? 0.45 : 0.2,
              roughness: 0.3,
              metalness: 0.35,
            })
          )
          const mesh = new THREE.Mesh(geo, mat)
          mesh.position.set(sx + jitterX, baseHeight / 2, sz + jitterZ)
          mesh.userData = { member }
          scene.add(mesh)
          clickableMeshes.push(mesh)

          const ringGeo = trackGeo(new THREE.RingGeometry(0.38, 0.56, 28))
          const ringMat = trackMat(
            new THREE.MeshBasicMaterial({
              color,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: isSelected ? 0.95 : 0.5,
            })
          )
          const ring = new THREE.Mesh(ringGeo, ringMat)
          ring.rotation.x = -Math.PI / 2
          ring.position.set(sx + jitterX, 0.04, sz + jitterZ)
          scene.add(ring)

          beacons.push({ member, mesh, ring, baseHeight, pulseSpeed, phase: idx * 0.85 })
        })

        // Pointer drag-to-orbit + click raycasting
        const raycaster = new THREE.Raycaster()
        const pointer = new THREE.Vector2()
        let dragging = false
        let moved = false
        let lastX = 0
        let lastY = 0

        const handlePointerDown = (e: PointerEvent) => {
          dragging = true
          moved = false
          lastX = e.clientX
          lastY = e.clientY
          renderer.domElement.style.cursor = 'grabbing'
        }

        const handlePointerMove = (e: PointerEvent) => {
          if (!dragging) return
          const dx = e.clientX - lastX
          const dy = e.clientY - lastY
          if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true
          lastX = e.clientX
          lastY = e.clientY
          theta -= dx * 0.0085
          phi -= dy * 0.0075
          updateCamera()
        }

        const handlePointerUp = (e: PointerEvent) => {
          const wasClick = dragging && !moved
          dragging = false
          renderer.domElement.style.cursor = 'grab'
          if (!wasClick) return

          const rect = renderer.domElement.getBoundingClientRect()
          pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
          pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
          raycaster.setFromCamera(pointer, camera)
          const hits = raycaster.intersectObjects(clickableMeshes, false)
          if (hits.length > 0) {
            const member = hits[0].object.userData?.member as LiveFloorMember | undefined
            if (member) onSelectRef.current(member)
          }
        }

        const handleWheel = (e: WheelEvent) => {
          e.preventDefault()
          zoom += e.deltaY < 0 ? 0.1 : -0.1
          updateCamera()
        }

        const handleResize = () => {
          if (disposed || !container) return
          const w = container.clientWidth || 640
          const a = w / height
          camera.left = -d * a
          camera.right = d * a
          camera.updateProjectionMatrix()
          renderer.setSize(w, height)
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

        renderer.domElement.addEventListener('pointerdown', handlePointerDown)
        window.addEventListener('pointermove', handlePointerMove)
        window.addEventListener('pointerup', handlePointerUp)
        renderer.domElement.addEventListener('wheel', handleWheel, { passive: false })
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

          for (const b of beacons) {
            const wave = (Math.sin(elapsed * b.pulseSpeed + b.phase) + 1) / 2
            const scaleY = 1 + wave * (b.member.standing === 'overdue' ? 0.28 : 0.07)
            b.mesh.scale.y = scaleY
            b.mesh.position.y = (b.baseHeight * scaleY) / 2
            const ringScale = 1 + wave * (b.member.standing === 'overdue' ? 0.35 : 0.12)
            b.ring.scale.set(ringScale, ringScale, 1)
          }

          renderer.render(scene, camera)
          rafId = requestAnimationFrame(animate)
        }

        animate()

        cleanupFns.push(() => {
          cancelAnimationFrame(rafId)
          window.removeEventListener('resize', handleResize)
          window.removeEventListener('pointermove', handlePointerMove)
          window.removeEventListener('pointerup', handlePointerUp)
          document.removeEventListener('visibilitychange', handleVisibility)
          renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
          renderer.domElement.removeEventListener('wheel', handleWheel)
          renderer.domElement.removeEventListener('webglcontextlost', handleLost)
          renderer.domElement.removeEventListener('webglcontextrestored', handleRestored)
          disposableGeos.forEach((g) => g.dispose())
          disposableMats.forEach((m) => m.dispose())
          renderer.dispose()
          if (renderer.domElement.parentNode === container) {
            container.removeChild(renderer.domElement)
          }
        })
      })
      .catch(() => {
        if (!disposed) {
          setFallback(true)
          onFallback?.()
        }
      })

    return () => {
      disposed = true
      cleanupFns.forEach((fn) => fn())
    }
  }, [members, selectedCheckinId, onFallback])

  if (fallback) {
    return (
      <div className="fc-card p-6 text-center text-xs" style={{ color: 'var(--fc-ink-soft)' }}>
        3D floor view unavailable on this device (WebGL disabled). Showing floor list below.
      </div>
    )
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0c1016]">
      <div ref={containerRef} className="h-[380px] w-full" />

      {/* Camera preset controls */}
      <div className="absolute right-3 top-3 flex items-center gap-1 rounded-xl bg-[#0a0d12]/80 p-1 text-[10px] font-semibold text-slate-200 backdrop-blur">
        {(['iso', 'top', 'low', 'reset'] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => presetRef.current(p)}
            className="rounded-lg px-2 py-1 capitalize transition-colors hover:bg-white/10"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Standing legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-2.5 rounded-xl bg-[#0a0d12]/80 px-3 py-1.5 text-[10px] font-medium text-slate-200 backdrop-blur">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full" style={{ background: '#f04438' }} /> Overdue
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full" style={{ background: '#ff942b' }} /> Extension
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full" style={{ background: '#facc15' }} /> Pending
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full" style={{ background: '#34d399' }} /> Paid
        </span>
      </div>
    </div>
  )
}
