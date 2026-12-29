import { useEffect, useState, type ReactNode } from 'react'
import { VeiraLogo } from './VeiraLogo'
import { SpotlightTour } from './SpotlightTour'
import { Link, useRouterState } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@heroui/react'
import {
  Activity,
  Banknote,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  QrCode,
  Receipt,
  Settings,
  UserCheck,
  Users,
} from 'lucide-react'
import { createBrowserSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import { getMeFn } from '@/features/onboarding/onboarding.functions'
import type { GymRole } from '@/lib/standing'

interface AppShellProps {
  role: GymRole
  gymName?: string
  gymSlug?: string
  userName?: string
  children: ReactNode
}

interface NavItem {
  to: string
  label: string
  icon: typeof Activity
}

const THEME_KEY = 'veira_theme_v1'

function getNavItems(role: GymRole, gymSlug: string): NavItem[] {
  if (role === 'member') {
    return [
      { to: '/member', label: 'Live Pass', icon: QrCode },
      { to: '/member/floor', label: 'Floor', icon: Activity },
      { to: '/member/scan', label: 'Scan QR', icon: UserCheck },
    ]
  }
  if (role === 'staff') {
    return [
      { to: '/staff', label: 'Floor', icon: Activity },
      { to: '/staff/checkin', label: 'Logbook', icon: UserCheck },
      { to: '/staff/cash', label: 'Log Cash', icon: Banknote },
      { to: `/desk/${gymSlug}/qr`, label: 'QR', icon: QrCode },
    ]
  }
  return [
    { to: '/owner', label: 'Owner', icon: LayoutDashboard },
    { to: '/staff', label: 'Floor', icon: Activity },
    { to: '/owner/payments', label: 'Payments', icon: Receipt },
    { to: '/owner/members', label: 'Members', icon: Users },
    { to: '/owner/settings', label: 'Settings', icon: Settings },
  ]
}

export function AppShell({
  role,
  gymName = 'Your Gym',
  gymSlug = 'my-gym',
  userName,
  children,
}: AppShellProps) {
  const queryClient = useQueryClient()
  const pathname = useRouterState({ select: (s) => s.location.pathname })

  // Keep the signed-in user's real role across shared routes like /staff, /staff/checkin, /staff/cash
  const meQuery = useQuery({
    queryKey: ['veira-me'],
    queryFn: () => getMeFn(),
    staleTime: 5 * 60_000,
    retry: false,
  })

  const effectiveRole: GymRole = meQuery.data?.role ?? role
  const effectiveGymName =
    gymName !== 'Your Gym' ? gymName : meQuery.data?.membership?.gyms?.name || gymName
  const effectiveGymSlug =
    gymSlug !== 'my-gym' ? gymSlug : meQuery.data?.membership?.gyms?.slug || gymSlug
  const effectiveUserName =
    userName || meQuery.data?.profile?.nickname || meQuery.data?.profile?.full_name || undefined

  const navItems = getNavItems(effectiveRole, effectiveGymSlug)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [tourOpen, setTourOpen] = useState(false)

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY)
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved)
        document.documentElement.classList.toggle('light', saved === 'light')
      }
    } catch {
      // ignore storage errors
    }
  }, [])

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    document.documentElement.classList.toggle('light', next === 'light')
    try {
      window.localStorage.setItem(THEME_KEY, next)
    } catch {
      // ignore storage errors
    }
  }

  const handleSignOut = async () => {
    if (isSupabaseConfigured()) {
      const supabase = createBrowserSupabase()
      await supabase.auth.signOut()
    }
    queryClient.clear()
    window.location.assign('/login')
  }

  return (
    <div className="min-h-screen" style={{ color: 'var(--fc-ink)' }}>
      <header className="fc-nav sticky top-0 z-30 border-b pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <VeiraLogo size={30} />
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-[0.12em] uppercase leading-none">
                Veira
              </div>
              <div className="mt-0.5 text-[11px]" style={{ color: 'var(--fc-ink-soft)' }}>
                {effectiveGymName} ·{' '}
                <span className="capitalize" style={{ color: 'var(--heat-80)' }}>
                  {effectiveRole}
                </span>
              </div>
            </div>
          </div>

          <nav className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => {
              const Icon = item.icon
              const active = pathname === item.to
              return (
                <Link
                  key={item.to}
                  to={item.to as '/'}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    background: active ? 'rgba(255, 84, 13, 0.14)' : 'transparent',
                    color: active ? 'var(--heat-80)' : 'var(--fc-ink-soft)',
                    border: active ? '1px solid rgba(255, 148, 43, 0.32)' : '1px solid transparent',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              )
            })}
          </nav>

          <div className="flex items-center gap-1.5">
            {effectiveUserName && (
              <span className="hidden text-xs sm:inline" style={{ color: 'var(--fc-ink-soft)' }}>
                {effectiveUserName}
              </span>
            )}
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              aria-label="Open feature guide"
              title="Feature guide"
              className="rounded-full border p-1.5 transition-opacity hover:opacity-80"
              style={{ borderColor: 'var(--fc-rule)', color: 'var(--fc-ink-soft)' }}
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              title={theme === 'dark' ? 'Switch to Warm Light' : 'Switch to Graphite Dark'}
              className="rounded-full border p-1.5 transition-opacity hover:opacity-80"
              style={{ borderColor: 'var(--fc-rule)', color: 'var(--fc-ink-soft)' }}
            >
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-1">
                {theme === 'dark' ? 'Light' : 'Dark'}
              </span>
            </button>
            <Button
              size="sm"
              variant="ghost"
              onPress={handleSignOut}
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 md:pb-12">
        {children}
        <footer
          className="mt-10 pb-2 text-center font-mono text-[10px] tracking-[0.12em]"
          style={{ color: 'var(--fc-ink-faint)' }}
        >
          Veira v0.1.0
        </footer>
      </main>

      {/* Mobile bottom nav */}
      <nav className="fc-nav fixed inset-x-0 bottom-0 z-30 border-t px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 md:hidden">
        <div className="mx-auto flex max-w-md items-center justify-around gap-1">
          {navItems.map((item) => {
            const Icon = item.icon
            const active = pathname === item.to
            return (
              <Link
                key={item.to}
                to={item.to as '/'}
                className="flex flex-1 flex-col items-center gap-1 rounded-lg py-1.5 text-[10px] font-medium transition-colors"
                style={{ color: active ? 'var(--heat-62)' : 'var(--fc-ink-soft)' }}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
                <span
                  className="h-1 w-1 rounded-full transition-opacity"
                  style={{ background: 'var(--heat-62)', opacity: active ? 1 : 0 }}
                />
              </Link>
            )
          })}
        </div>
      </nav>

      <SpotlightTour role={effectiveRole} open={tourOpen} onClose={() => setTourOpen(false)} />
    </div>
  )
}
