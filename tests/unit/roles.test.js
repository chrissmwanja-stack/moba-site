import test from 'node:test'
import assert from 'node:assert/strict'
import { canOpen, homeFor } from '../../src/lib/roles.js'

test('approvers can open the dashboard and nothing else', () => {
  assert.equal(canOpen('approver', 'dashboard'), true)
  for (const area of ['content', 'stock', 'activity']) assert.equal(canOpen('approver', area), false, area)
})

test('administrators open everything; editors only content and stock', () => {
  for (const area of ['dashboard', 'content', 'stock', 'activity']) assert.equal(canOpen('admin', area), true, area)
  assert.equal(canOpen('editor', 'content'), true)
  assert.equal(canOpen('editor', 'stock'), true)
  assert.equal(canOpen('editor', 'dashboard'), false)
  assert.equal(canOpen('editor', 'activity'), false)
})

test('unknown or missing roles open nothing and have no home', () => {
  assert.equal(canOpen(null, 'dashboard'), false)
  assert.equal(canOpen('visitor', 'dashboard'), false)
  assert.equal(homeFor(null), null)
})

test('each role lands on the right page after signing in', () => {
  assert.equal(homeFor('admin'), '/admin')
  assert.equal(homeFor('approver'), '/admin')
  assert.equal(homeFor('editor'), '/admin/content')
})
