import { useEffect, useMemo, useRef, useState } from 'react'
import type { Coin } from '../types'

interface Props {
  coins: Coin[]
  value: Coin | null
  onChange: (coin: Coin | null) => void
  disabled?: boolean
  placeholder?: string
}

export function CoinSelect({ coins, value, onChange, disabled, placeholder }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return coins.slice(0, 50)
    return coins
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q),
      )
      .slice(0, 50)
  }, [coins, query])

  useEffect(() => {
    setHighlight(0)
  }, [query])

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (!containerRef.current) return
      if (!containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  function pick(coin: Coin) {
    onChange(coin)
    setQuery('')
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="w-full text-left rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm hover:border-slate-500 disabled:opacity-50"
      >
        {value ? (
          <span>
            <span className="font-medium">{value.name}</span>{' '}
            <span className="text-slate-400">({value.symbol})</span>
          </span>
        ) : (
          <span className="text-slate-400">{placeholder ?? 'Select a coin…'}</span>
        )}
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-full rounded-md border border-slate-700 bg-slate-900 shadow-xl">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setHighlight((h) => Math.min(h + 1, filtered.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setHighlight((h) => Math.max(h - 1, 0))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                const c = filtered[highlight]
                if (c) pick(c)
              } else if (e.key === 'Escape') {
                setOpen(false)
              }
            }}
            placeholder="Search by name, symbol, or id…"
            className="w-full bg-transparent border-b border-slate-700 px-3 py-2 text-sm focus:outline-none"
          />
          <ul className="max-h-72 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-sm text-slate-400">No matches</li>
            ) : (
              filtered.map((coin, i) => (
                <li key={coin.id}>
                  <button
                    type="button"
                    onClick={() => pick(coin)}
                    onMouseEnter={() => setHighlight(i)}
                    className={`w-full text-left px-3 py-1.5 text-sm flex items-center justify-between ${
                      i === highlight ? 'bg-slate-800' : ''
                    }`}
                  >
                    <span>
                      <span className="font-medium">{coin.name}</span>{' '}
                      <span className="text-slate-400">({coin.symbol})</span>
                    </span>
                    <span className="text-xs text-slate-500">#{coin.rank}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
