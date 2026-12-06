import { useEffect, useState } from 'react'
import { rpc } from './db.js'

// Loads the public stock counts once. While loading, or if the database cannot be reached, the result is {}
// (nothing tracked), so the Store behaves exactly as it did before stock tracking.
export function useStock() {
  const [stock, setStock] = useState({})
  useEffect(() => {
    let live = true
    rpc('store_stock_public').then(r => {
      if (live && r.ok && r.data && typeof r.data === 'object' && !Array.isArray(r.data)) setStock(r.data)
    })
    return () => { live = false }
  }, [])
  return stock
}
