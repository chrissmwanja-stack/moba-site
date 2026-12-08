import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMemberListHtml, membershipKind, sortForList } from '../../src/lib/memberList.js'

const base = { status: 'active', name: 'A', cohort: 1993, house: 'Nabikamba', moba_number: 'MWI-1993-NAB-001' }

test('membershipKind separates life, standard and lapsed members, active only', () => {
  assert.equal(membershipKind({ ...base, life_member: true }, '2026-12-08'), 'life')
  assert.equal(membershipKind({ ...base, paid_until: '2026-12-31' }, '2026-12-08'), 'standard')
  assert.equal(membershipKind({ ...base, paid_until: '2025-12-31' }, '2026-12-08'), 'lapsed')
  assert.equal(membershipKind({ ...base }, '2026-12-08'), 'lapsed')
  assert.equal(membershipKind({ ...base, status: 'pending', life_member: true }, '2026-12-08'), null)
  assert.equal(membershipKind({ ...base, status: 'suspended', paid_until: '2999-01-01' }, '2026-12-08'), null)
})

test('lists are sorted by cohort then name', () => {
  const rows = [{ name: 'Zed', cohort: 2000 }, { name: 'Amy', cohort: 2000 }, { name: 'Old', cohort: 1980 }, { name: 'None' }]
  assert.deepEqual(sortForList(rows).map(r => r.name), ['Old', 'Amy', 'Zed', 'None'])
})

test('printed list escapes member-typed text and only adds contact columns when asked', () => {
  const rows = [{ ...base, name: '<script>alert(1)</script>', life_member: true, phone: '+256700000000', email: 'a@b.ug' }]
  const plain = buildMemberListHtml({ kind: 'life', rows })
  assert.ok(!plain.includes('<script>alert'))
  assert.ok(plain.includes('&lt;script&gt;'))
  assert.ok(plain.includes('MWI · 1993 · NAB · 001'))
  assert.ok(!plain.includes('a@b.ug') && !plain.includes('Subscribed until'))
  const withContact = buildMemberListHtml({ kind: 'standard', rows, withContact: true })
  assert.ok(withContact.includes('a@b.ug') && withContact.includes('Subscribed until'))
})
