import { useState } from 'react'
import { Link } from 'react-router-dom'
import PageHeader from '../components/PageHeader.jsx'
import OrderForm from '../components/OrderForm.jsx'
import { useCart } from '../context/CartContext.jsx'
import { ugx } from '../lib/format.js'
import { hasPreorder } from '../lib/cart.js'
import { isPayNow } from '../lib/orderPayment.js'
import { useStock } from '../lib/useStock.js'
import { maxForLine, lowStockLabel } from '../lib/stock.js'

export default function Cart() {
  const { items, setQty, remove, total, clear } = useCart()
  const [placed, setPlaced] = useState(null)
  const stock = useStock()

  if (placed) {
    return (
      <>
        <PageHeader title="Order received" />
        <section className="max-w-2xl mx-auto px-4 mt-10 text-center">
          <p className="text-lg">Thank you! Your order reference is</p>
          <p className="text-3xl font-bold text-brand mt-2">{placed.ref}</p>
          {placed.total > 0 && <p className="mt-2 text-ink/80">Order total: <strong>{ugx(placed.total)}</strong></p>}
          {!placed.fallback && (
            <p className="mt-4 rounded-md bg-brand/5 p-3 text-sm text-ink">
              {placed.emailed
                ? <>We have emailed a confirmation to <strong>{placed.email}</strong>. If it does not arrive in a few minutes, check your spam folder.</>
                : <>Please write down or screenshot this reference. We will contact you, and you can quote it to us at any time.</>}
            </p>
          )}
          <p className="mt-4 text-ink/70">
            {placed.fallback
              ? 'Your email app should have opened with the order. Please press Send so we receive it.'
              : placed.paidNow
                ? 'We have received your order and payment reference. MOBA will verify the payment and call you to confirm delivery.' + (placed.preorder ? ' It includes pre-order items, so we will give you the delivery date once they arrive.' : '')
                : placed.preorder
                ? 'We have received your order. It includes pre-order items, so we will call you with the delivery date once they arrive. You pay on delivery.'
                : 'We have received your order and will call you to confirm delivery. You pay on delivery.'}
            {' '}We will quote the delivery fee when we call; you pay it on delivery.
          </p>
          <Link to="/store" className="inline-block mt-6 bg-gold text-brand-dark font-semibold px-6 py-3 rounded-md">Back to the store</Link>
        </section>
      </>
    )
  }

  return (
    <>
      <PageHeader title="Your Cart" image="/gallery/mwiri-today/campus-campus-road.webp" position="50% 60%" />
      <section className="max-w-4xl mx-auto px-4 mt-10">
        {items.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-ink/70">Your cart is empty.</p>
            <Link to="/store" className="inline-block mt-4 bg-gold text-brand-dark font-semibold px-6 py-3 rounded-md">Browse the store</Link>
          </div>
        ) : (
          <div className="space-y-8">
            <ul className="bg-white rounded-lg shadow divide-y">
              {items.map(i => {
                const max = maxForLine(i, stock)
                const atMax = max !== null && i.qty >= max
                return (
                <li key={i.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium">{i.name}</p>
                    {i.preorder && <p className="text-xs font-semibold text-brand">Pre-order: delivered when it arrives</p>}
                    <p className="text-sm text-ink/70">{ugx(i.price)}</p>
                    {max !== null && (max < i.qty
                      ? <p role="alert" className="text-xs font-semibold text-red-700">{max === 0 ? 'Sold out. Please remove it.' : `Only ${max} left. Please reduce the quantity.`}</p>
                      : lowStockLabel(max) && <p className="text-xs font-semibold text-red-700">{lowStockLabel(max)}</p>)}
                  </div>
                  <div className="flex items-center gap-3">
                    <button onClick={() => setQty(i.id, i.qty - 1)} className="w-8 h-8 rounded border">−</button>
                    <span className="w-6 text-center">{i.qty}</span>
                    <button onClick={() => setQty(i.id, i.qty + 1)} disabled={atMax} aria-label={atMax ? 'No more in stock' : 'Add one more'} className="w-8 h-8 rounded border disabled:opacity-40 disabled:cursor-not-allowed">+</button>
                    <button onClick={() => remove(i.id)} className="text-sm text-red-700 ml-2">Remove</button>
                  </div>
                </li>
                )
              })}
              <li className="p-4 flex justify-between font-bold">
                <span>Total</span><span className="text-brand">{ugx(total)}</span>
              </li>
            </ul>
            <p className="rounded-md border border-brand/20 bg-brand/5 p-4 text-sm text-ink">
              <strong>Delivery fee to be confirmed.</strong> Delivery is not included in the total above. We will quote the delivery fee when we call you, and you pay it on delivery.
            </p>
            {hasPreorder(items) && (
              <p className="rounded-md bg-gold/20 p-4 text-sm text-ink">
                Your cart has pre-order items. We will call you with a delivery date once they arrive. You can pay on delivery, or pay now with mobile money at checkout.
              </p>
            )}
            <OrderForm items={items} total={total} onSuccess={r => { setPlaced({ ...r, paidNow: isPayNow(r.paymentOption), preorder: hasPreorder(items) }); clear() }} />
          </div>
        )}
      </section>
    </>
  )
}
