import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { isPrimarySystemOwner } from '@/lib/auth/owner-guard'
import { getServerDivisionContext } from '@/lib/divisions/division-server'
import { Sidebar } from '@/components/layout/sidebar'
import { Navbar } from '@/components/layout/navbar'
import { AppToaster } from '@/components/ui/app-toast'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()

  // Validate session
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Get user profile details (including division_access with graceful fallback before migration)
  const { data: initialProfile, error: profErr } = await supabase
    .from('profiles')
    .select('id, full_name, role, is_active, division_access')
    .eq('id', user.id)
    .maybeSingle()

  let profile = initialProfile
  if (profErr && profErr.code === '42703') {
    const legacy = await supabase
      .from('profiles')
      .select('id, full_name, role, is_active')
      .eq('id', user.id)
      .maybeSingle()
    profile = legacy.data ? { ...legacy.data, division_access: 'both' } : null
  }

  if (!profile) {
    redirect('/login?error=profile_missing')
  }

  if (!profile.is_active) {
    redirect('/login?error=inactive')
  }

  const divisionContext = await getServerDivisionContext(supabase, {
    userId: profile.id,
    role: profile.role,
    divisionAccess: profile.division_access,
  })

  return (
    <div className="dashboard-canvas min-h-screen flex bg-slate-50 dark:bg-slate-950 print:bg-white print:block">
      {/* Collapsible Sidebar (Hidden on mobile and when printing) */}
      <div className="hidden md:block print:hidden no-print app-shell-ui">
        <Sidebar
          role={profile.role}
          fullName={profile.full_name}
          isPrimaryOwner={isPrimarySystemOwner(profile, user)}
        />
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 print:block">
        <div className="print:hidden no-print app-shell-ui">
          <Navbar
            role={profile.role}
            fullName={profile.full_name}
            isPrimaryOwner={isPrimarySystemOwner(profile, user)}
            divisionAccess={divisionContext.divisionAccess}
            initialActiveDivision={divisionContext.activeView}
          />
        </div>
        <main className="dashboard-main flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto print:p-0 print:overflow-visible">
          {children}
        </main>
        <footer className="dashboard-footer print:hidden no-print app-shell-ui border-t border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 px-4 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
          System Designed and Developed by{' '}
          <a
            href="https://anucreation.online/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-amber-600 dark:text-amber-400 hover:underline underline-offset-2 transition-colors"
          >
            Anu creation
          </a>
        </footer>
      </div>
      <AppToaster />
    </div>
  )
}
