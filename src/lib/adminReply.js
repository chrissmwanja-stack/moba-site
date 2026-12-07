// Helpers for "Reply by email" on the admin dashboard. Pure functions (no browser or Cloudflare APIs) so the
// browser form, the server function (functions/api/admin-reply.js) and the unit tests all share the same rules.

export const MAX_SUBJECT = 200
export const MAX_MESSAGE = 5000

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const esc = text => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const firstName = name => String(name || '').trim().split(/\s+/)[0] || ''

// The address to reply to for a row on any admin tab (profile requests keep it in member_email).
export const replyEmailFor = row => String(row?.email || row?.member_email || '').trim()

// The person's name for the greeting (profile requests keep it in member_name).
export const replyNameFor = row => String(row?.name || row?.member_name || '').trim()

const SUBJECTS = {
  messages: row => `Re: ${row.topic || 'your message to MOBA'}`,
  orders: row => `Your MOBA order${row.ref ? ` ${row.ref}` : ''}`,
  membership: () => 'Your MOBA membership',
  register: () => 'Your MOBA membership',
  funeral: () => 'Your MOBA funeral cover',
  members: () => 'Your MOBA member details',
  profile_requests: () => 'Your MOBA profile change request',
  contributions: row => `Your contribution${row.title ? `: ${row.title}` : ' to MOBA'}`,
}
export const defaultReplySubject = (tabId, row) => (SUBJECTS[tabId] ? SUBJECTS[tabId](row || {}) : 'A message from MOBA')

// Plain-language problems; empty means it can be sent. Line breaks are never allowed in the subject or address.
export function replyProblems({ to, subject, message }) {
  const out = []
  const address = String(to || '').trim()
  const s = String(subject || '')
  const m = String(message || '').trim()
  if (!address || address.length > 254 || !EMAIL.test(address)) out.push('This record has no valid email address to reply to.')
  if (!s.trim()) out.push('Write a subject.')
  else if (s.length > MAX_SUBJECT) out.push(`The subject is too long (most ${MAX_SUBJECT} characters).`)
  else if (/[\r\n]/.test(s)) out.push('The subject must be on one line.')
  if (!m) out.push('Write your message.')
  else if (m.length > MAX_MESSAGE) out.push(`The message is too long (most ${MAX_MESSAGE} characters).`)
  return out
}

// { subject, text, html } for Resend. A greeting and the association's sign-off are added around what the admin wrote.
export function buildReplyEmail({ subject, message, name, replyTo = 'info@mwirian.org', siteName = 'Mwiri Old Boys Association' }) {
  const hello = firstName(name) ? `Hello ${firstName(name)},` : 'Hello,'
  const body = String(message || '').trim().replace(/\r\n/g, '\n')
  const text = [hello, '', body, '', siteName, replyTo].join('\n')
  const paragraphs = body.split(/\n{2,}/).map(p => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('')
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a">`
    + `<p style="margin:0 0 14px">${esc(hello)}</p>${paragraphs}`
    + `<p style="margin:18px 0 0;color:#555">${esc(siteName)}<br>${esc(replyTo)}</p></div>`
  return { subject: String(subject || '').trim(), text, html }
}
