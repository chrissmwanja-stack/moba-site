import test from 'node:test'
import assert from 'node:assert/strict'
import { HELP_OPTIONS, memberFormFromRow, memberFormProblems, memberRpcArgs, numberCorrectionArgs, numberCorrectionDefaults, numberCorrectionProblems, rowChangesFromForm } from '../../src/lib/memberEdit.js'

const row = { id: 'm1', name: 'John Okello', email: 'john@example.com', phone: '+256700000000', cohort: 1995, house: 'Hannington', moba_number: null, year_left: 1995, location: 'Jinja', profession: 'Engineer', help_with: ['Reunions and events'] }

test('form is filled from the register row, with empty strings for missing values', () => {
  const f = memberFormFromRow({ name: 'A B' })
  assert.deepEqual(f, { name: 'A B', email: '', phone: '', cohort: '', house: '', year_left: '', location: '', profession: '', help_with: [] })
  assert.equal(memberFormFromRow(row).cohort, '1995')
})

test('an unchanged form has no problems', () => {
  assert.deepEqual(memberFormProblems(memberFormFromRow(row), row), [])
})

test('catches a short name, a bad email, a short phone and bad years', () => {
  const f = { ...memberFormFromRow(row), name: 'A', email: 'not-an-email', phone: '123', cohort: '95', year_left: '19999' }
  const problems = memberFormProblems(f, row)
  assert.equal(problems.length, 5)
})

test('empty optional fields are allowed', () => {
  const f = { ...memberFormFromRow(row), email: '', phone: '', cohort: '', year_left: '', location: '', profession: '' }
  assert.deepEqual(memberFormProblems(f, row), [])
})

test('cohort and house cannot change once a MOBA number exists, but the same values are fine', () => {
  const numbered = { ...row, moba_number: 'MWI-1995-HAN-023' }
  assert.deepEqual(memberFormProblems(memberFormFromRow(numbered), numbered), [])
  assert.equal(memberFormProblems({ ...memberFormFromRow(numbered), cohort: '1996' }, numbered).length, 1)
  assert.equal(memberFormProblems({ ...memberFormFromRow(numbered), house: 'Wilson' }, numbered).length, 1)
})

test('RPC arguments are trimmed and blanks become null', () => {
  const f = { ...memberFormFromRow(row), name: '  John Okello ', phone: ' ', location: '', house: '', cohort: '1996', help_with: [HELP_OPTIONS[0]] }
  assert.deepEqual(memberRpcArgs('m1', f), {
    p_member_id: 'm1', p_name: 'John Okello', p_email: 'john@example.com', p_phone: null,
    p_cohort: 1996, p_house: null, p_year_left: 1995, p_location: null, p_profession: 'Engineer', p_help_with: [HELP_OPTIONS[0]],
  })
})

test('row changes mirror what was saved', () => {
  const c = rowChangesFromForm({ ...memberFormFromRow(row), cohort: '', location: ' Kampala ' })
  assert.equal(c.cohort, null)
  assert.equal(c.location, 'Kampala')
  assert.equal(c.year_left, 1995)
})

test('number correction needs a changed cohort or house, valid values and a reason', () => {
  const numbered = { ...row, cohort: 2001, house: 'Willis', moba_number: 'MWI-2001-WLS-002' }
  const same = numberCorrectionDefaults(numbered)
  assert.equal(numberCorrectionProblems({ ...same, reason: 'Member confirmed 1995' }, numbered).length, 1) // nothing changed
  assert.equal(numberCorrectionProblems({ ...same, cohort: '1995' }, numbered).length, 1)                  // no reason
  assert.equal(numberCorrectionProblems({ cohort: '95', house: '', reason: '' }, numbered).length, 3)
  assert.deepEqual(numberCorrectionProblems({ ...same, cohort: '1995', reason: 'Member confirmed 1995' }, numbered), [])
})

test('number correction RPC arguments', () => {
  assert.deepEqual(numberCorrectionArgs('m1', { cohort: ' 1995 ', house: 'Willis', reason: ' Member confirmed 1995 ' }),
    { p_member_id: 'm1', p_cohort: 1995, p_house: 'Willis', p_reason: 'Member confirmed 1995' })
})

test('an MPS-only member is corrected by cohort year alone, with no house', () => {
  const mps = { ...row, school: 'mps', cohort: 2003, house: null, moba_number: 'MPS-2003-014' }
  const same = numberCorrectionDefaults(mps)
  assert.equal(numberCorrectionProblems({ ...same, reason: 'Member confirmed 2001' }, mps).length, 1) // nothing changed
  assert.deepEqual(numberCorrectionProblems({ ...same, cohort: '2001', reason: 'Member confirmed 2001' }, mps), [])
  assert.equal(numberCorrectionArgs('m1', { cohort: '2001', house: '', reason: 'Member confirmed 2001' }).p_house, null)
})

test('a BCM member still has to choose a house when correcting a number', () => {
  const bcm = { ...row, school: 'bcm', cohort: 2001, house: 'Willis', moba_number: 'MWI-2001-WIL-002' }
  assert.equal(numberCorrectionProblems({ cohort: '1995', house: '', reason: 'Member confirmed 1995' }, bcm).length, 1)
})
