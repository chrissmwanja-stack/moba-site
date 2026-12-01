import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { houses } from '../../src/data/content.js'

// The member form, the admin house picker and the approval workflow must all use the same house names.
// A name that is not in the database house list (moba_houses) is silently dropped at sign-up and rejected at approval.
// Replay the house inserts, renames and deletes in the migrations, in order, to get the list the database ends up with.
const dir = new URL('../../supabase/migrations/', import.meta.url)
const dbHouses = new Set()
for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
  const sql = readFileSync(new URL(file, dir), 'utf8').replace(/--.*$/gm, '')
  for (const block of sql.matchAll(/insert into public\.moba_houses \(name, code\) values([\s\S]*?)(?:on conflict|;)/gi)) {
    for (const row of block[1].matchAll(/\('([A-Za-z]+)',\s*'[A-Z]{3}'\)/g)) dbHouses.add(row[1])
  }
  for (const m of sql.matchAll(/update public\.moba_houses set name = '([A-Za-z]+)'[^;]*?where name = '([A-Za-z]+)'/gi)) {
    if (dbHouses.has(m[2])) { dbHouses.delete(m[2]); dbHouses.add(m[1]) }
  }
  for (const m of sql.matchAll(/delete from public\.moba_houses where name = '([A-Za-z]+)'/gi)) dbHouses.delete(m[1])
}

test('the database ends up with nine houses', () => {
  assert.equal(dbHouses.size, 9)
})

test('every house offered on the site exists in the database house list', () => {
  for (const house of houses) assert.ok(dbHouses.has(house), `"${house}" is offered on the site but is not in moba_houses`)
})

test('the site offers all nine houses, spelled the same way as the database', () => {
  assert.deepEqual([...houses].sort(), [...dbHouses].sort())
  assert.ok(houses.includes('Wako') && !houses.includes('Waako'))
})
