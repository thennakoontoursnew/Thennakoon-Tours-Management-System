import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import {
  getDashboardHeaderData,
  getRecentActivity,
} from '@/lib/dashboard/dashboard-service'
import { getServerDivisionContext } from '@/lib/divisions/division-server'
import {
  getDivisionScopedDashboardBundle,
  getDualDivisionFinanceComparison,
} from '@/lib/finance/division-finance-service'
import { DivisionBadge } from '@/components/divisions/division-badge'
import { OverallDivisionSummaryCard } from '@/components/finance/overall-division-summary-card'
import { getSanitizedContextForPeriod, generateDeterministicExecutiveBrief } from '@/lib/ai/management-intelligence-service'
import { calculateDeterministicForecast } from '@/lib/ai/ai-forecast-service'
import { RevenueOverviewChart } from '@/components/dashboard/revenue-overview-chart'
import { FleetStatusChart } from '@/components/dashboard/fleet-status-chart'
import { TodaysOperationsWidget } from '@/components/dashboard/todays-operations-widget'
import { BookingCalendarWidget } from '@/components/dashboard/booking-calendar-widget'
import { FinancialOverviewCard } from '@/components/dashboard/financial-overview-card'
import { AlertsPanel } from '@/components/dashboard/alerts-panel'
import { RecentBookingsTable } from '@/components/dashboard/recent-bookings-table'
import { RecentActivityTimeline } from '@/components/dashboard/recent-activity-timeline'
import { ManagementIntelligenceWidget } from '@/components/dashboard/management-intelligence-widget'
import { DashboardSkeleton } from '@/components/dashboard/dashboard-skeleton'
import { UpcomingTasksPopup } from '@/components/dashboard/upcoming-tasks-popup'
import { getUpcomingActionTasks, type UpcomingTasksResult } from '@/lib/actions/upcoming-tasks-actions'
import {
  TrendingUp,
  CalendarCheck,
  Car,
  WalletCards,
  Users,
  UserRound,
  ArrowUpRight,
  Plus,
  Clock,
} from 'lucide-react'

export const metadata = {
  title: 'Executive & Operations Dashboard — Thennakoon Tours',
}

function getForecastWindowDates() {
  const today = new Date()
  const future = new Date(today)
  future.setUTCDate(future.getUTCDate() + 30)
  return {
    todayStr: today.toISOString().slice(0, 10),
    d30Future: future.toISOString().slice(0, 10),
  }
}

async function ManagementIntelligenceSection({ criticalAlertCount }: { criticalAlertCount: number }) {
  const supabase = await createClient()
  const aiData = await getSanitizedContextForPeriod(supabase, 'this_month').catch(() => null)
  const sanitizedContext = aiData?.sanitized
  const brief = sanitizedContext ? generateDeterministicExecutiveBrief(sanitizedContext, aiData.comparisons) : null
  const topInsights = brief?.recommendedActions || []

  const { todayStr, d30Future } = getForecastWindowDates()

  const forecast30d = sanitizedContext
    ? calculateDeterministicForecast({
        forecastType: 'revenue_30d',
        periodStart: todayStr,
        periodEnd: d30Future,
        historicalCompletedRevenue: sanitizedContext.finance.collectedRevenue,
        knownFutureBookingRevenue: 0,
        completedRentalsCount: sanitizedContext.bookings.completedRentals,
        totalBookingsCount: sanitizedContext.bookings.totalBookings,
        historicalDays: 30,
      }).forecast_value
    : 0

  return (
    <ManagementIntelligenceWidget
      insights={topInsights}
      forecast30d={forecast30d}
      criticalAlertCount={criticalAlertCount}
    />
  )
}

export default async function DashboardPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Fetch Header + Division Context + All Scoped Dashboard Data in parallel
  const headerPromise = getDashboardHeaderData(user?.id)
  const divCtxPromise = headerPromise.then((hdr) =>
    getServerDivisionContext(supabase, {
      userId: user?.id,
      role: hdr.role,
      allowOverall: true,
    })
  )

  const [
    headerData,
    divCtx,
    scopedBundle,
    recentActivity,
    upcomingTasks,
    divisionComparison,
  ] = await Promise.all([
    headerPromise,
    divCtxPromise,

    Promise.all([headerPromise, divCtxPromise]).then(([hdr, ctx]) =>
      getDivisionScopedDashboardBundle(hdr.role, ctx.activeView).catch((err) => {
        console.error('Error fetching dashboard bundle:', err)
        return {
          kpis: {
            totalRevenue: 0,
            monthRevenue: 0,
            revenueGrowthPct: null,
            activeBookingsCount: 0,
            todayPickupsCount: 0,
            availableVehiclesCount: 0,
            totalFleetCount: 0,
            outstandingBalance: 0,
            overdueBalance: 0,
            totalCustomersCount: 0,
            activeDriversCount: 0,
          },
          revenueData: {
            series: [],
            summary: { totalInvoiced: 0, totalCollected: 0, outstanding: 0, collectionRate: 0 },
          },
          fleetData: { items: [], totalFleet: 0 },
          operationsData: { pickups: [], returns: [], activeTrips: [], driverMissing: [] },
          calendarEvents: [],
          alertsData: [],
          recentBookings: [],
        }
      })
    ),

    getRecentActivity(8).catch((err) => {
      console.error('Error fetching recent activity:', err)
      return []
    }),

    getUpcomingActionTasks().catch((err): UpcomingTasksResult => {
      console.error('Error fetching upcoming action tasks:', err)
      return {
        tasks: [],
        counts: {
          total: 0,
          critical: 0,
          urgent: 0,
          soon: 0,
          upcoming: 0,
          urgentOrCritical: 0,
          approval: 0,
          handover: 0,
          return: 0,
          payment: 0,
          agreement: 0,
          lead: 0,
          maintenance: 0,
        },
        todayColombo: '',
        generatedAt: new Date().toISOString(),
      }
    }),

    Promise.all([headerPromise, divCtxPromise]).then(([hdr, ctx]) => {
      const canCompare = ['owner', 'admin', 'manager', 'finance_staff', 'accountant'].includes(
        hdr.role
      )
      if (!canCompare || ctx.activeView !== 'overall') return null
      return getDualDivisionFinanceComparison(supabase, 'this_month').catch(() => null)
    }),
  ])

  const {
    kpis,
    revenueData,
    fleetData,
    operationsData,
    calendarEvents,
    alertsData,
    recentBookings,
  } = scopedBundle

  const isFinanceAuthorized = ['owner', 'admin', 'manager', 'finance_staff', 'accountant'].includes(
    headerData.role
  )
  const criticalCount = (alertsData || []).filter((a) => a.priority === 'critical').length

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-16">
      <UpcomingTasksPopup initialData={upcomingTasks} />

      {/* 1. Header & Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-bold uppercase tracking-wider">
              <Clock size={13} />
              <span>{headerData.todayFormatted} (Asia/Colombo)</span>
            </div>
            <DivisionBadge division={divCtx.activeView} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            {headerData.greeting}, {headerData.firstName}!
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Here&apos;s what&apos;s happening at Thennakoon Tours today.
          </p>
        </div>

        {/* Quick Actions Bar */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            href={`/dashboard/quotations/new?division=${divCtx.concreteDivision}`}
            className="px-3.5 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
          >
            <Plus size={15} />
            <span>New Quotation</span>
          </Link>
          <Link
            href={`/dashboard/bookings/new?division=${divCtx.concreteDivision}`}
            className="px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-800 dark:hover:bg-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
          >
            <Plus size={15} />
            <span>New Booking</span>
          </Link>
          <Link
            href="/dashboard/customers/new"
            className="px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold rounded-xl text-xs hover:bg-slate-100 dark:hover:bg-slate-750 flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
          >
            <Plus size={15} />
            <span>New Customer</span>
          </Link>
          {isFinanceAuthorized && (
            <Link
              href={`/dashboard/invoices/new?division=${divCtx.concreteDivision}`}
              className="px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold rounded-xl text-xs hover:bg-slate-100 dark:hover:bg-slate-750 flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
            >
              <Plus size={15} />
              <span>New Invoice</span>
            </Link>
          )}
        </div>
      </div>

      {divisionComparison && isFinanceAuthorized && (
        <OverallDivisionSummaryCard comparison={divisionComparison} periodLabel="This Month" />
      )}

      {/* 2. Primary KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Total Revenue (Finance Authorized Only) */}
        {isFinanceAuthorized ? (
          <Link
            href="/dashboard/invoices"
            className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3 hover:border-amber-400/50 transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Revenue</span>
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500">
                <TrendingUp size={18} />
              </div>
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white font-mono">
              LKR {kpis.totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 0 })}
            </div>
            <div className="text-[11px] text-emerald-500 font-semibold flex items-center gap-1">
              <ArrowUpRight size={13} />
              <span>Completed Payments</span>
            </div>
          </Link>
        ) : (
          <div className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3 opacity-60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Revenue</span>
              <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400">
                <TrendingUp size={18} />
              </div>
            </div>
            <div className="text-sm font-bold text-slate-400 font-mono">Restricted Access</div>
            <div className="text-[11px] text-slate-400">Finance Role Only</div>
          </div>
        )}

        {/* Active Bookings */}
        <Link
          href="/dashboard/bookings"
          className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3 hover:border-amber-400/50 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Bookings</span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500">
              <CalendarCheck size={18} />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white font-mono">{kpis.activeBookingsCount}</div>
          <div className="text-[11px] text-amber-500 font-semibold flex items-center justify-between">
            <span>Today&apos;s Pickups: {kpis.todayPickupsCount}</span>
            <ArrowUpRight size={13} />
          </div>
        </Link>

        {/* Available Vehicles */}
        <Link
          href="/dashboard/vehicles"
          className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3 hover:border-amber-400/50 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Available Fleet</span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-500">
              <Car size={18} />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white font-mono">{kpis.availableVehiclesCount}</div>
          <div className="text-[11px] text-purple-500 font-semibold flex items-center justify-between">
            <span>Total Fleet: {kpis.totalFleetCount}</span>
            <ArrowUpRight size={13} />
          </div>
        </Link>

        {/* Outstanding Balance */}
        {isFinanceAuthorized ? (
          <Link
            href="/dashboard/invoices"
            className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3 hover:border-amber-400/50 transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Outstanding Balance</span>
              <div className="p-2 rounded-xl bg-rose-500/10 text-rose-500">
                <WalletCards size={18} />
              </div>
            </div>
            <div className="text-xl font-black text-rose-500 dark:text-rose-400 font-mono">
              LKR {kpis.outstandingBalance.toLocaleString('en-US', { minimumFractionDigits: 0 })}
            </div>
            <div className="text-[11px] text-rose-400 font-semibold">
              Overdue: LKR {kpis.overdueBalance.toLocaleString('en-US', { minimumFractionDigits: 0 })}
            </div>
          </Link>
        ) : (
          <div className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3 opacity-60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Outstanding</span>
              <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400">
                <WalletCards size={18} />
              </div>
            </div>
            <div className="text-sm font-bold text-slate-400 font-mono">Restricted Access</div>
            <div className="text-[11px] text-slate-400">Finance Role Only</div>
          </div>
        )}

        {/* Total Customers */}
        <Link
          href="/dashboard/customers"
          className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3 hover:border-amber-400/50 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Customers</span>
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-500">
              <Users size={18} />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white font-mono">{kpis.totalCustomersCount}</div>
          <div className="text-[11px] text-indigo-500 font-semibold flex items-center justify-between">
            <span>Customer Directory</span>
            <ArrowUpRight size={13} />
          </div>
        </Link>

        {/* Active Drivers */}
        <Link
          href="/dashboard/drivers"
          className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3 hover:border-amber-400/50 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Drivers</span>
            <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-500">
              <UserRound size={18} />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white font-mono">{kpis.activeDriversCount}</div>
          <div className="text-[11px] text-cyan-500 font-semibold flex items-center justify-between">
            <span>Driver Roster</span>
            <ArrowUpRight size={13} />
          </div>
        </Link>
      </div>

      {/* 2.5 Stage 12: Compact Management Intelligence Widget */}
      <Suspense fallback={<DashboardSkeleton />}>
        <ManagementIntelligenceSection criticalAlertCount={criticalCount} />
      </Suspense>

      {/* 3. Revenue Overview & Fleet Status Grid */}
      <Suspense fallback={<DashboardSkeleton />}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <RevenueOverviewChart
              initialSeries={revenueData.series}
              initialSummary={revenueData.summary}
            />
          </div>
          <div>
            <FleetStatusChart
              items={fleetData.items}
              totalFleet={fleetData.totalFleet}
            />
          </div>
        </div>
      </Suspense>

      {/* 4. Booking Calendar & Today's Operations Grid */}
      <Suspense fallback={<DashboardSkeleton />}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <BookingCalendarWidget initialEvents={calendarEvents} />
          </div>
          <div>
            <TodaysOperationsWidget operations={operationsData} />
          </div>
        </div>
      </Suspense>

      {/* 5. Financial Overview & Alerts Panel Grid */}
      <Suspense fallback={<DashboardSkeleton />}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {isFinanceAuthorized ? (
            <FinancialOverviewCard summary={revenueData.summary} />
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
              <WalletCards size={32} className="opacity-50" />
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300">Financial Overview Restricted</h3>
              <p className="text-xs max-w-xs">Detailed cash flow metrics are restricted to authorized finance roles.</p>
            </div>
          )}

          <AlertsPanel alerts={alertsData} />
        </div>
      </Suspense>

      {/* 6. Recent Bookings Table */}
      <Suspense fallback={<DashboardSkeleton />}>
        <RecentBookingsTable bookings={recentBookings} />
      </Suspense>

      {/* 7. Recent Activity Timeline Stream */}
      <Suspense fallback={<DashboardSkeleton />}>
        <RecentActivityTimeline activities={recentActivity} />
      </Suspense>
    </div>
  )
}
