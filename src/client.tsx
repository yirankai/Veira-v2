import { StrictMode } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'

// Register manual service worker for PWA & Web Push (no vite-plugin-pwa)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
      console.warn('[FloorCheck SW] Registration skipped:', err)
    })
  })
}

hydrateRoot(
  document,
  <StrictMode>
    <StartClient />
  </StrictMode>
)
