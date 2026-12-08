import test from 'node:test'
import assert from 'node:assert/strict'
import { SCHOOLS, isMpsOnly, schoolLabel, showNumber } from '../../src/lib/schools.js'

test('sign-up offers all three schools, Mwiri College first', () => {
  assert.deepEqual(SCHOOLS.map(s => s.id), ['bcm', 'mps', 'both'])
})

test('only "mps" counts as MPS-only; both and bcm keep the house and the MWI number', () => {
  assert.equal(isMpsOnly('mps'), true)
  assert.equal(isMpsOnly('both'), false)
  assert.equal(isMpsOnly('bcm'), false)
  assert.equal(isMpsOnly(undefined), false) // rows from before the school column
})

test('school labels fall back to Mwiri College for older rows', () => {
  assert.match(schoolLabel('mps'), /Primary/)
  assert.match(schoolLabel(undefined), /College/)
})

test('both number formats display with separators', () => {
  assert.equal(showNumber('MPS-2003-014'), 'MPS · 2003 · 014')
  assert.equal(showNumber('MWI-1995-HAN-023'), 'MWI · 1995 · HAN · 023')
})
