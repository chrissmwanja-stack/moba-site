import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LEVELS, effectiveRole, levelLabel, normalizeLevel } from '../../src/lib/staffLevels.js'
import { canOpen } from '../../src/lib/roles.js'

test('a dashboard-only person on the shared login works like an approver', () => {
  assert.equal(effectiveRole('admin', 'dashboard'), 'approver')
  for (const area of ['content', 'stock', 'activity']) assert.equal(canOpen(effectiveRole('admin', 'dashboard'), area), false, area)
  assert.equal(canOpen(effectiveRole('admin', 'dashboard'), 'dashboard'), true)
})

test('full access, nobody chosen yet, and other accounts are unchanged', () => {
  assert.equal(effectiveRole('admin', 'full'), 'admin')
  assert.equal(effectiveRole('admin', null), 'admin')
  assert.equal(effectiveRole('editor', 'dashboard'), 'editor')
  assert.equal(effectiveRole('approver', null), 'approver')
  for (const area of ['content', 'stock', 'activity', 'dashboard']) assert.equal(canOpen(effectiveRole('admin', 'full'), area), true, area)
})

test('a missing level means full access, so sites without the migration behave as before', () => {
  for (const v of [undefined, null, '', 'full', 'something-else']) assert.equal(normalizeLevel(v), 'full')
  assert.equal(normalizeLevel('dashboard'), 'dashboard')
})

test('the levels offered match the ones the database accepts', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/202612090001_staff_access_levels.sql', import.meta.url), 'utf8')
  const allowed = sql.match(/check \(level in \(([^)]+)\)\)/)[1].split(',').map(x => x.trim().replace(/'/g, ''))
  assert.deepEqual([...allowed].sort(), LEVELS.map(l => l.id).sort())
  assert.equal(levelLabel('dashboard'), 'Dashboard only')
  assert.equal(levelLabel('full'), 'Full access')
})

test('the first choice in the add form is the smaller set of powers', () => {
  assert.equal(LEVELS[0].id, 'dashboard')
})
