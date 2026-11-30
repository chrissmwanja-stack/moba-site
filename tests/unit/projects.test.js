import test from 'node:test'
import assert from 'node:assert/strict'
import { sortProjects } from '../../src/lib/projects.js'

const p = (title, year, status) => ({ title, year, status })

test('ongoing projects come first, then planned, then completed', () => {
  const out = sortProjects([p('Done', 2026, 'Completed'), p('Plan', 2026, 'Planned'), p('Live', 2024, 'Ongoing')])
  assert.deepEqual(out.map(x => x.title), ['Live', 'Plan', 'Done'])
})

test('newest year first within a group, and nothing is removed', () => {
  const input = [p('Gate', 2025, 'Completed'), p('Mess', 2022, 'Completed'), p('Chapel', 2024, 'Completed')]
  const out = sortProjects(input)
  assert.deepEqual(out.map(x => x.title), ['Gate', 'Chapel', 'Mess'])
  assert.equal(out.length, input.length)
})

test('same group and year keep their original order', () => {
  const out = sortProjects([p('B', 2025, 'Completed'), p('A', 2025, 'Completed'), p('C', 2025, 'Completed')])
  assert.deepEqual(out.map(x => x.title), ['B', 'A', 'C'])
})

test('missing years sort last in their group, status is case-insensitive, input is not mutated', () => {
  const input = [p('NoYear', null, 'ongoing'), p('Dated', 2020, 'Ongoing')]
  const out = sortProjects(input)
  assert.deepEqual(out.map(x => x.title), ['Dated', 'NoYear'])
  assert.deepEqual(input.map(x => x.title), ['NoYear', 'Dated'])
  assert.deepEqual(sortProjects(undefined), [])
})
