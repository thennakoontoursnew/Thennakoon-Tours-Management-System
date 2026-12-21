import { getColomboTodayString } from '@/lib/utils/colombo-date-utils'
import { isMissingColumnError, type BusinessDivision } from '@/lib/divisions/division-config'
import { getInitialUserAgreementFormData } from './user-agreement-service'
import { USER_AGREEMENT_VERSION, USER_AGREEMENT_COMPANY_REG_NO } from './templates/user-agreement-v1'

export interface AgreementsKPIs {
  totalAgreements: number
  userAgreementsCount: number
  ownerAgreementsCount: number
  activeAgreementsCount: number
  expiringSoonCount: number
}

export async function getAgreementsKPIs(
  supabase: any,
  division?: BusinessDivision
): Promise<AgreementsKPIs> {
  const todayStr = getColomboTodayString()
  const d30Future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  const fetchUserAgreementsSummary = async () => {
    const res = division
      ? await supabase.from('rental_agreements').select('id, status, rental_end_at').eq('business_division', division)
      : await supabase.from('rental_agreements').select('id, status, rental_end_at')
    if (res.error && isMissingColumnError(res.error)) {
      return supabase.from('rental_agreements').select('id, status, rental_end_at')
    }
    return res
  }

  const [userRes, ownerRes] = await Promise.all([
    fetchUserAgreementsSummary(),
    supabase.from('owner_agreements').select('id, status, agreement_end_date').eq('is_archived', false),
  ])

  const userItems = userRes.data || []
  const ownerItems = ownerRes.data || []

  const userAgreementsCount = userItems.length
  const ownerAgreementsCount = ownerItems.length
  const totalAgreements = userAgreementsCount + ownerAgreementsCount

  // Active status: excludes cancelled and completed
  const activeUser = userItems.filter((u: any) => ['active', 'generated', 'signed'].includes(u.status)).length
  const activeOwner = ownerItems.filter((o: any) => ['active', 'signed'].includes(o.status)).length
  const activeAgreementsCount = activeUser + activeOwner

  let expiringSoonCount = 0

  userItems.forEach((u: any) => {
    if (['active', 'generated', 'signed'].includes(u.status) && u.rental_end_at) {
      const endDay = u.rental_end_at.slice(0, 10)
      if (endDay >= todayStr && endDay <= d30Future) {
        expiringSoonCount++
      }
    }
  })

  ownerItems.forEach((o: any) => {
    if (['active', 'signed'].includes(o.status) && o.agreement_end_date) {
      if (o.agreement_end_date >= todayStr && o.agreement_end_date <= d30Future) {
        expiringSoonCount++
      }
    }
  })

  return {
    totalAgreements,
    userAgreementsCount,
    ownerAgreementsCount,
    activeAgreementsCount,
    expiringSoonCount,
  }
}

export async function getUserAgreements(supabase: any, division?: BusinessDivision) {
  let res = await supabase
    .from('rental_agreements')
    .select(
      '*, customer:customers(id, full_name, company_name, mobile, email, signature_url), booking:bookings(id, booking_number, business_division, pickup_location, dropoff_location, vehicles:booking_vehicles(vehicle_rate, vehicle:vehicles(id, vehicle_name, registration_number, daily_rate, monthly_rate))), extensions:agreement_extensions(id, extension_number, issue_date, extension_period_type, extension_duration_label, new_end_date, renewal_amount, currency, custom_notes, created_at)'
    )
    .order('created_at', { ascending: false })

  if (division && res.error && isMissingColumnError(res.error)) {
    res = await supabase
      .from('rental_agreements')
      .select(
        '*, customer:customers(id, full_name, company_name, mobile, email, signature_url), booking:bookings(id, booking_number, pickup_location, dropoff_location, vehicles:booking_vehicles(vehicle_rate, vehicle:vehicles(id, vehicle_name, registration_number, daily_rate, monthly_rate))), extensions:agreement_extensions(id, extension_number, issue_date, extension_period_type, extension_duration_label, new_end_date, renewal_amount, currency, custom_notes, created_at)'
      )
      .order('created_at', { ascending: false })
  }

  const rows = (res.data || []) as Array<Record<string, unknown> & { business_division?: string | null; booking?: { business_division?: string | null } | null }>
  if (!division) return rows

  // Apply filter gracefully (handles rows before migration cleanly too)
  return rows.filter((row) => {
    const rowDiv = row.business_division || row.booking?.business_division || 'rent_a_car'
    return rowDiv === division
  })
}

export async function getUserAgreementById(supabase: any, id: string) {
  console.log('[USER AGREEMENT PREVIEW] STEP 1 - Load Agreement ID:', id)
  const { data: agreement, error: aErr } = await supabase
    .from('rental_agreements')
    .select('*, customer:customers(*), booking:bookings(*)')
    .eq('id', id)
    .maybeSingle()

  if (aErr) {
    console.error('[USER AGREEMENT PREVIEW] STEP 1 ERROR:', {
      code: aErr.code,
      message: aErr.message,
      details: aErr.details,
      hint: aErr.hint,
    })
  }

  if (!agreement) return null

  // Fetch Version History
  const { data: versionHistory } = await supabase
    .from('rental_agreement_versions')
    .select('*, creator:profiles(full_name)')
    .eq('agreement_id', id)
    .order('version_number', { ascending: false })

  // STEP 2 - Detect Template Version & Snapshot Health
  let isV1 = agreement.template_version === USER_AGREEMENT_VERSION || (agreement.lessee_snapshot && Object.keys(agreement.lessee_snapshot).length > 0)

  // If template_version is missing/NULL or V1 snapshots are unpopulated, but a booking exists, auto-populate V1 snapshots dynamically!
  if (!isV1 && agreement.booking_id) {
    try {
      console.log('[USER AGREEMENT PREVIEW] Dynamically upgrading agreement record to USER_AGREEMENT_V1 snapshots')
      const initialForm = await getInitialUserAgreementFormData(supabase, agreement.booking_id)
      agreement.template_version = USER_AGREEMENT_VERSION
      agreement.lessee_snapshot = agreement.lessee_snapshot || initialForm.lessee
      agreement.vehicle_snapshot = agreement.vehicle_snapshot || initialForm.vehicle
      agreement.rental_snapshot = agreement.rental_snapshot || initialForm.rental
      agreement.agreement_variables_snapshot = agreement.agreement_variables_snapshot || initialForm.variables
      agreement.company_snapshot = agreement.company_snapshot || { name: 'Thennakoon Tours (Pvt) Ltd', reg_no: USER_AGREEMENT_COMPANY_REG_NO }
      agreement.nominated_drivers_snapshot = agreement.nominated_drivers_snapshot || initialForm.nominated_drivers
      agreement.witnesses_snapshot = agreement.witnesses_snapshot || initialForm.witnesses
      agreement.lessor_representative_snapshot = agreement.lessor_representative_snapshot || initialForm.lessor_representative
      agreement.pickup_delivery_snapshot = agreement.pickup_delivery_snapshot || initialForm.pickup_delivery
      isV1 = true

      // Persist the V1 upgrade to database asynchronously for future loads
      await supabase
        .from('rental_agreements')
        .update({
          template_version: USER_AGREEMENT_VERSION,
          lessee_snapshot: agreement.lessee_snapshot,
          vehicle_snapshot: agreement.vehicle_snapshot,
          rental_snapshot: agreement.rental_snapshot,
          agreement_variables_snapshot: agreement.agreement_variables_snapshot,
          company_snapshot: agreement.company_snapshot,
          nominated_drivers_snapshot: agreement.nominated_drivers_snapshot,
          witnesses_snapshot: agreement.witnesses_snapshot,
          lessor_representative_snapshot: agreement.lessor_representative_snapshot,
          pickup_delivery_snapshot: agreement.pickup_delivery_snapshot,
          updated_at: new Date().toISOString(),
        })
        .eq('id', agreement.id)
    } catch (err) {
      console.warn('[USER AGREEMENT PREVIEW] Dynamic V1 upgrade failed:', err)
    }
  }

  // Mandatory V1 Enforcement: If template_version === 'USER_AGREEMENT_V1', isV1 MUST BE TRUE!
  if (agreement.template_version === USER_AGREEMENT_VERSION) {
    isV1 = true
  }

  console.log('[USER AGREEMENT PREVIEW] STEP 2 - Final Template Version Decision:', {
    template_version: agreement.template_version,
    isV1,
  })

  // STEP 3 - Load Legacy/New Data
  let bookingData: any = agreement.booking || null
  let customerData: any = agreement.customer || null
  let vehicleData: any = null

  if (agreement.booking_id && !bookingData) {
    const { data: b } = await supabase.from('bookings').select('*, customer:customers(*)').eq('id', agreement.booking_id).maybeSingle()
    if (b) {
      bookingData = b
      if (!customerData) customerData = b.customer
    }
  }

  if (agreement.customer_id && !customerData) {
    const { data: c } = await supabase.from('customers').select('*').eq('id', agreement.customer_id).maybeSingle()
    if (c) customerData = c
  }

  // Fetch allocated vehicle for legacy records
  if (agreement.booking_id) {
    const { data: bvs } = await supabase
      .from('booking_vehicles')
      .select('*, vehicle:vehicles(*)')
      .eq('booking_id', agreement.booking_id)
      .limit(1)

    if (bvs && bvs.length > 0) {
      vehicleData = bvs[0].vehicle
    }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const [{ data: companySettings }, { data: extensions }, { data: staffRes }, { data: ownProf }] = await Promise.all([
    supabase.from('company_settings').select('*').limit(1).maybeSingle(),
    supabase
      .from('agreement_extensions')
      .select('*')
      .eq('user_agreement_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('id, full_name, role, designation, nic, address, signature_url')
      .eq('is_active', true)
      .order('full_name', { ascending: true }),
    user?.id
      ? supabase
          .from('profiles')
          .select('id, full_name, role, designation, nic, address, signature_url')
          .eq('id', user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const staffList = staffRes || []
  if (ownProf && !staffList.some((p: any) => p.id === ownProf.id)) {
    staffList.unshift(ownProf)
  }

  let preparedByProfile =
    staffList.find((p: any) => p.id === (agreement.lessor_officer_id || agreement.prepared_by)) || null
  if (!preparedByProfile && (agreement.lessor_officer_id || agreement.prepared_by)) {
    const targetOfficerId = agreement.lessor_officer_id || agreement.prepared_by
    const { data: prepProf } = await supabase
      .from('profiles')
      .select('id, full_name, role, designation, nic, address, signature_url')
      .eq('id', targetOfficerId)
      .maybeSingle()
    preparedByProfile = prepProf || null
  }
  if (preparedByProfile && !agreement.prepared_by_profile) {
    agreement.prepared_by_profile = preparedByProfile
  }

  return {
    agreement,
    isV1,
    booking: bookingData,
    customer: customerData,
    vehicle: vehicleData,
    companySettings,
    versionHistory: versionHistory || [],
    extensions: extensions || [],
    staffProfiles: staffList,
    currentUserId: user?.id || null,
  }
}

export async function getOwnerAgreements(supabase: any, ownerId?: string) {
  let query = supabase
    .from('owner_agreements')
    .select(
      '*, owner:vehicle_owners(id, owner_number, full_name, mobile, email, company_name, signature_url), vehicles:owner_agreement_vehicles(id, vehicle_id, vehicle:vehicles(id, vehicle_name, registration_number)), extensions:agreement_extensions(id, extension_number, issue_date, extension_period_type, extension_duration_label, new_end_date, created_at)'
    )
    .eq('is_archived', false)
    .order('created_at', { ascending: false })

  if (ownerId) {
    query = query.eq('vehicle_owner_id', ownerId)
  }

  const { data } = await query
  return data || []
}

function parseJsonSafe<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return fallback
    try {
      return JSON.parse(trimmed) as T
    } catch {
      return fallback
    }
  }
  return value as T
}

function unwrapSingleObj<T>(value: unknown): T | null {
  if (!value) return null
  if (Array.isArray(value)) return (value[0] as T) ?? null
  return value as T
}

export async function getOwnerAgreementById(supabase: any, id: string) {
  if (!id || typeof id !== 'string') return null

  const { data: rawAgreement, error: agreementError } = await supabase
    .from('owner_agreements')
    .select(
      '*, owner:vehicle_owners(*), vehicles:owner_agreement_vehicles(id, vehicle_id, agreed_rate, revenue_share_pct, flat_rate_per_day, notes, vehicle:vehicles(*))'
    )
    .eq('id', id)
    .maybeSingle()

  if (agreementError) {
    console.error('[getOwnerAgreementById] agreement query failed:', agreementError.message)
    return null
  }
  if (!rawAgreement) return null

  const parsedAgreementData = parseJsonSafe<Record<string, any>>(rawAgreement.agreement_data, {})
  const parsedSections = parseJsonSafe<unknown[]>(rawAgreement.rendered_sections_snapshot, [])
  const rawVehicles = Array.isArray(rawAgreement.vehicles) ? rawAgreement.vehicles : []
  const normalizedVehicles = rawVehicles.map((item: any) => ({
    ...item,
    vehicle: unwrapSingleObj(item?.vehicle),
  }))

  const agreement = {
    ...rawAgreement,
    owner: unwrapSingleObj(rawAgreement.owner),
    vehicles: normalizedVehicles,
    agreement_data:
      parsedAgreementData && typeof parsedAgreementData === 'object' && !Array.isArray(parsedAgreementData)
        ? parsedAgreementData
        : {},
    rendered_sections_snapshot: Array.isArray(parsedSections) ? parsedSections : null,
  }

  let user: { id?: string } | null = null
  try {
    const authRes = await supabase.auth.getUser()
    user = authRes?.data?.user || null
  } catch {
    user = null
  }

  // Fetch related payouts, statements, extensions, staff profiles, and company settings defensively
  const [payoutsRes, statementsRes, extensionsRes, staffRes, ownProfRes, csRes] = await Promise.all([
    agreement.vehicle_owner_id
      ? supabase
          .from('owner_payouts')
          .select('*')
          .eq('vehicle_owner_id', agreement.vehicle_owner_id)
          .order('period_start', { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [], error: null }),
    agreement.vehicle_owner_id
      ? supabase
          .from('owner_statements')
          .select('*')
          .eq('vehicle_owner_id', agreement.vehicle_owner_id)
          .order('period_start', { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('agreement_extensions')
      .select('*')
      .eq('owner_agreement_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('id, full_name, role, designation, nic, address, signature_url')
      .eq('is_active', true)
      .order('full_name', { ascending: true }),
    user?.id
      ? supabase
          .from('profiles')
          .select('id, full_name, role, designation, nic, address, signature_url')
          .eq('id', user.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from('company_settings')
      .select('id, company_name, address, company_seal_url, letterhead_url')
      .limit(1)
      .maybeSingle(),
  ])

  const staffList = Array.isArray(staffRes?.data) ? [...staffRes.data] : []
  if (ownProfRes?.data && !staffList.some((p: any) => p.id === ownProfRes.data.id)) {
    staffList.unshift(ownProfRes.data)
  }

  return {
    agreement,
    payouts: Array.isArray(payoutsRes?.data) ? payoutsRes.data : [],
    statements: Array.isArray(statementsRes?.data) ? statementsRes.data : [],
    extensions: Array.isArray(extensionsRes?.data) ? extensionsRes.data : [],
    staffProfiles: staffList,
    currentUserId: user?.id || null,
    companySettings: csRes?.data || null,
  }
}

export async function getExtensionLetterById(supabase: any, extensionId: string) {
  const { data: extension, error } = await supabase
    .from('agreement_extensions')
    .select('*')
    .eq('id', extensionId)
    .maybeSingle()

  if (error || !extension) return null

  const { data: companySettings } = await supabase
    .from('company_settings')
    .select('*')
    .limit(1)
    .maybeSingle()

  let parentAgreement: any = null
  let parentVehicle: any = null
  if (extension.agreement_type === 'user' && extension.user_agreement_id) {
    const { data } = await supabase
      .from('rental_agreements')
      .select(
        'id, agreement_number, agreement_date, rental_start_at, rental_end_at, booking_id, monthly_km_quota, allowed_km_per_day, extra_km_charge, rental_snapshot, agreement_variables_snapshot'
      )
      .eq('id', extension.user_agreement_id)
      .maybeSingle()
    parentAgreement = data
    if (data?.booking_id) {
      const { data: bvRow } = await supabase
        .from('booking_vehicles')
        .select('vehicle:vehicles(monthly_km_quota, allowed_km_per_day, extra_km_charge, owner_excess_km_rate)')
        .eq('booking_id', data.booking_id)
        .limit(1)
        .maybeSingle()
      const rawV = bvRow?.vehicle
      parentVehicle = Array.isArray(rawV) ? rawV[0] : rawV
    }
  } else if (extension.agreement_type === 'owner' && extension.owner_agreement_id) {
    const { data } = await supabase
      .from('owner_agreements')
      .select('id, agreement_number, agreement_start_date, agreement_end_date, monthly_km_quota, allowed_km_per_day, extra_km_charge, agreement_data')
      .eq('id', extension.owner_agreement_id)
      .maybeSingle()
    parentAgreement = data
    const { data: ovRow } = await supabase
      .from('owner_agreement_vehicles')
      .select('vehicle:vehicles(monthly_km_quota, allowed_km_per_day, extra_km_charge, owner_excess_km_rate)')
      .eq('owner_agreement_id', extension.owner_agreement_id)
      .limit(1)
      .maybeSingle()
    const rawV = ovRow?.vehicle
    parentVehicle = Array.isArray(rawV) ? rawV[0] : rawV
  }

  return {
    extension,
    companySettings,
    parentAgreement: parentAgreement ? { ...parentAgreement, vehicle: parentVehicle } : null,
  }
}
