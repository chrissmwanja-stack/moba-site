// Stock helpers shared by the Store, the Cart, the admin screen and the unit tests. Pure functions only.
//
// `stock` is what the database function store_stock_public() returns:
//   { "tee-navy": { "S": 4, "M": 0 }, "book-lamp-on-a-hill": { "": 12 } }
// A product or size that is missing from it is NOT tracked, which means unlimited, as before stock tracking existed.
// The real check always happens on the server when the order is placed; this only makes the pages honest.

export const LOW_STOCK = 5

export const sizesOf = product =>
  String(product?.sizes || '').split(',').map(s => s.trim()).filter(Boolean)

// Units left of one product/size, or null when it is not tracked.
export function unitsLeft(stock, productId, size = '') {
  const value = stock?.[productId]?.[size || '']
  return Number.isInteger(value) ? value : null
}

// Sold out when the editor ticked "Sold out", or every size (or the single item) is tracked and at zero.
export function isSoldOut(product, stock) {
  if (product.soldOut) return true
  if (product.availability === 'preorder') return false // pre-orders are not limited by stock
  const sizes = sizesOf(product)
  if (sizes.length === 0) return unitsLeft(stock, product.id) === 0
  return sizes.every(s => unitsLeft(stock, product.id, s) === 0)
}

// "Only 3 left" for a small tracked quantity, otherwise ''.
export function lowStockLabel(left) {
  return Number.isInteger(left) && left > 0 && left <= LOW_STOCK ? `Only ${left} left` : ''
}

// A cart line id looks like "tee-navy", "tee-navy:L", "tee-navy:L:preorder" or "book:preorder".
export function parseCartLine(item) {
  const raw = String(item.id || '')
  const preorder = Boolean(item.preorder) || raw.endsWith(':preorder')
  const base = raw.replace(/:preorder$/, '')
  const cut = base.indexOf(':')
  return {
    product_id: cut === -1 ? base : base.slice(0, cut),
    size: cut === -1 ? '' : base.slice(cut + 1),
    qty: item.qty,
    preorder,
  }
}

// What the browser sends when ordering: only which product, which size and how many. Never a price or a total.
export const toOrderLines = items => items.map(parseCartLine)

// Units the customer may still add to a cart line, or null when there is no limit.
export function maxForLine(item, stock) {
  const line = parseCartLine(item)
  if (line.preorder) return null
  return unitsLeft(stock, line.product_id, line.size)
}
