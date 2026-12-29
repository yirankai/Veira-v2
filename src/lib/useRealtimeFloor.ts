import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { createBrowserSupabase, isSupabaseConfigured } from './supabase/client'

/**
 * Subscribes to live Postgres changes on floor_checkins and payment_records
 * so multiple phones (owner, staff, member) stay synchronized immediately.
 * Safely no-ops when Supabase environment variables are not configured yet.
 */
export function useRealtimeFloorSync() {
  const qc = useQueryClient()

  useEffect(() => {
    if (!isSupabaseConfigured()) return

    const supabase = createBrowserSupabase()
    const channel = supabase
      .channel('veira-live-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'floor_checkins' },
        () => {
          void qc.invalidateQueries({ queryKey: ['live-floor'] })
          void qc.invalidateQueries({ queryKey: ['owner-summary'] })
          void qc.invalidateQueries({ queryKey: ['member-dashboard'] })
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payment_records' },
        () => {
          void qc.invalidateQueries({ queryKey: ['live-floor'] })
          void qc.invalidateQueries({ queryKey: ['owner-summary'] })
          void qc.invalidateQueries({ queryKey: ['owner-payments'] })
          void qc.invalidateQueries({ queryKey: ['member-dashboard'] })
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [qc])
}
