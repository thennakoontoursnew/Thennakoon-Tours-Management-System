/**
 * Authorization helpers restricting Company Settings & Document Settings
 * exclusively to Senitha Anujaya (Primary System Owner).
 */

export const PRIMARY_OWNER_ID = 'c48edc5f-886b-4efc-975c-c5005ad3ce80'
export const PRIMARY_OWNER_EMAIL = 'anujaya@thennakoontours.com'
export const PRIMARY_OWNER_NAME = 'senitha anujaya'

export interface OwnerCheckProfile {
  id?: string | null
  email?: string | null
  full_name?: string | null
  role?: string | null
  is_active?: boolean | null
}

/**
 * Returns true strictly for Senitha Anujaya holding an active `owner` role.
 */
export function isPrimarySystemOwner(
  profile: OwnerCheckProfile | null | undefined,
  authUser?: { id?: string | null; email?: string | null } | null
): boolean {
  if (!profile || profile.is_active === false || profile.role !== 'owner') {
    return false
  }

  const candidateId = (authUser?.id || profile.id || '').trim().toLowerCase()
  const candidateEmail = (authUser?.email || profile.email || '').trim().toLowerCase()
  const candidateName = (profile.full_name || '').trim().toLowerCase()

  return (
    candidateId === PRIMARY_OWNER_ID ||
    candidateEmail === PRIMARY_OWNER_EMAIL ||
    candidateName === PRIMARY_OWNER_NAME
  )
}
