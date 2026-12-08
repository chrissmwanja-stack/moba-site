// Pure helpers for the admin "Edit details" form on a member card (Admin > Member register).
// The database re-checks every rule (moba_admin_update_member_details); these only give quick, readable feedback.

export const HELP_OPTIONS = ['Mentoring current students', 'Association projects', 'Reunions and events', 'Professional networking']

const asText = v => (v === null || v === undefined ? '' : String(v))

// The register row, with the member's profile fields merged in by the admin page.
export function memberFormFromRow(row) {
  return {
    name: asText(row.name), email: asText(row.email), phone: asText(row.phone),
    cohort: asText(row.cohort), house: asText(row.house),
    year_left: asText(row.year_left), location: asText(row.location), profession: asText(row.profession),
    help_with: Array.isArray(row.help_with) ? [...row.help_with] : [],
  }
}

const isYear = v => /^\d{4}$/.test(v) && Number(v) >= 1900 && Number(v) <= 2100

// Returns a list of plain-language problems (empty when the form can be saved).
export function memberFormProblems(form, row) {
  const out = []
  const name = form.name.trim(); const email = form.email.trim(); const phone = form.phone.trim()
  if (name.length < 2 || name.length > 120) out.push('Name must be 2 to 120 characters.')
  if (email && (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) out.push('Enter a valid email address, or leave it empty.')
  if (phone && (phone.length < 5 || phone.length > 30)) out.push('Phone number must be 5 to 30 characters.')
  if (form.cohort.trim() && !isYear(form.cohort.trim())) out.push('Cohort must be a four-digit year.')
  if (form.year_left.trim() && !isYear(form.year_left.trim())) out.push('Year left must be a four-digit year.')
  if (form.location.trim().length > 120) out.push('Location is too long.')
  if (form.profession.trim().length > 160) out.push('Profession is too long.')
  if (row?.moba_number) {
    const cohortChanged = (form.cohort.trim() || '') !== asText(row.cohort)
    const houseChanged = (form.house || '') !== asText(row.house)
    if (cohortChanged || houseChanged) out.push('Cohort and house are locked because this member has a permanent MOBA number.')
  }
  return out
}

const num = v => (v.trim() ? Number(v.trim()) : null)
const text = v => v.trim() || null

// Arguments for the moba_admin_update_member_details RPC.
export function memberRpcArgs(memberId, form) {
  return {
    p_member_id: memberId,
    p_name: form.name.trim(), p_email: text(form.email), p_phone: text(form.phone),
    p_cohort: num(form.cohort), p_house: form.house || null,
    p_year_left: num(form.year_left), p_location: text(form.location), p_profession: text(form.profession),
    p_help_with: form.help_with,
  }
}

// What to merge back into the row on screen after a successful save.
export function rowChangesFromForm(form) {
  return {
    name: form.name.trim(), email: text(form.email), phone: text(form.phone),
    cohort: num(form.cohort), house: form.house || null,
    year_left: num(form.year_left), location: text(form.location), profession: text(form.profession),
    help_with: [...form.help_with],
  }
}

// ---- Correcting cohort/house on a member who already has a MOBA number (reissues the number) ----

export function numberCorrectionDefaults(row) {
  return { cohort: asText(row.cohort), house: asText(row.house), reason: '' }
}

export function numberCorrectionProblems(form, row) {
  const out = []
  const cohort = form.cohort.trim()
  if (!isYear(cohort)) out.push('Enter the correct cohort as a four-digit year.')
  const mps = row?.school === 'mps' // MPS-only members have no house
  if (!mps && !form.house) out.push('Choose the correct house.')
  if (cohort === asText(row.cohort) && (mps || form.house === asText(row.house))) out.push(mps ? 'Change the cohort year first.' : 'Change the cohort or the house first.')
  const reason = form.reason.trim()
  if (reason.length < 5 || reason.length > 500) out.push('Write a short reason (5 to 500 characters), for example “Member confirmed cohort 1995”.')
  return out
}

export function numberCorrectionArgs(memberId, form) {
  return { p_member_id: memberId, p_cohort: Number(form.cohort.trim()), p_house: form.house || null, p_reason: form.reason.trim() }
}
