// True when sign-in failed only because the email link has not been opened yet.
export function isUnconfirmedError(error) {
  return error?.code === 'email_not_confirmed' || (error?.message || '').toLowerCase().includes('not confirmed')
}
