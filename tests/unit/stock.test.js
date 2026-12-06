import test from 'node:test'
import assert from 'node:assert/strict'
import { unitsLeft, isSoldOut, lowStockLabel, parseCartLine, toOrderLines, maxForLine, sizesOf } from '../../src/lib/stock.js'
import { addCartItem } from '../../src/lib/cart.js'

const stock = { 'tee-navy': { S: 4, M: 0, L: 0 }, cap: { '': 3 }, mug: { '': 0 } }
const tee = { id: 'tee-navy', name: 'Tee', price: 50000, sizes: 'S, M, L' }

test('untracked products and sizes are unlimited (null)', () => {
  assert.equal(unitsLeft(stock, 'book'), null)
  assert.equal(unitsLeft(stock, 'tee-navy', 'XL'), null)
  assert.equal(unitsLeft({}, 'cap'), null)
  assert.equal(unitsLeft(undefined, 'cap'), null)
})

test('units left reads the right size', () => {
  assert.equal(unitsLeft(stock, 'tee-navy', 'S'), 4)
  assert.equal(unitsLeft(stock, 'tee-navy', 'M'), 0)
  assert.equal(unitsLeft(stock, 'cap'), 3)
})

test('a sized product is sold out only when every size is tracked at zero', () => {
  assert.equal(isSoldOut(tee, stock), false)
  assert.equal(isSoldOut(tee, { 'tee-navy': { S: 0, M: 0, L: 0 } }), true)
  assert.equal(isSoldOut(tee, { 'tee-navy': { S: 0, M: 0 } }), false, 'an uncounted size is still available')
})

test('a single item is sold out at zero, or when the editor ticked Sold out', () => {
  assert.equal(isSoldOut({ id: 'mug', name: 'Mug' }, stock), true)
  assert.equal(isSoldOut({ id: 'cap', name: 'Cap' }, stock), false)
  assert.equal(isSoldOut({ id: 'book', name: 'Book', soldOut: true }, {}), true)
})

test('pre-order items are never limited by stock', () => {
  assert.equal(isSoldOut({ id: 'mug', name: 'Mug', availability: 'preorder' }, stock), false)
})

test('low stock label only for small positive counts', () => {
  assert.equal(lowStockLabel(3), 'Only 3 left')
  assert.equal(lowStockLabel(5), 'Only 5 left')
  assert.equal(lowStockLabel(6), '')
  assert.equal(lowStockLabel(0), '')
  assert.equal(lowStockLabel(null), '')
})

test('sizesOf splits and trims', () => {
  assert.deepEqual(sizesOf({ sizes: 'S, M ,L' }), ['S', 'M', 'L'])
  assert.deepEqual(sizesOf({}), [])
})

test('cart lines parse back into product, size and pre-order flag', () => {
  assert.deepEqual(parseCartLine({ id: 'tee-navy:L', qty: 2 }), { product_id: 'tee-navy', size: 'L', qty: 2, preorder: false })
  assert.deepEqual(parseCartLine({ id: 'book:preorder', qty: 1 }), { product_id: 'book', size: '', qty: 1, preorder: true })
  assert.deepEqual(parseCartLine({ id: 'tee-navy:XL:preorder', qty: 1 }), { product_id: 'tee-navy', size: 'XL', qty: 1, preorder: true })
})

test('lines built by addCartItem round-trip through the order lines, and carry no price', () => {
  let items = addCartItem([], tee, 'L')
  items = addCartItem(items, tee, 'L')
  items = addCartItem(items, { id: 'bk', name: 'Book', price: 1, availability: 'preorder' })
  const lines = toOrderLines(items)
  assert.deepEqual(lines, [
    { product_id: 'tee-navy', size: 'L', qty: 2, preorder: false },
    { product_id: 'bk', size: '', qty: 1, preorder: true },
  ])
  assert.ok(!JSON.stringify(lines).includes('price'))
})

test('max per cart line follows the stock of that size, none for pre-orders', () => {
  assert.equal(maxForLine({ id: 'tee-navy:S', qty: 1 }, stock), 4)
  assert.equal(maxForLine({ id: 'tee-navy:XL', qty: 1 }, stock), null)
  assert.equal(maxForLine({ id: 'cap:preorder', qty: 1 }, stock), null)
})
