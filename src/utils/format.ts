export function formatUsd(value: number | null | undefined, opts?: { compact?: boolean }): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const abs = Math.abs(value)
  // Pick reasonable precision so sub-cent prices (think SHIB) are still readable.
  let maximumFractionDigits = 2
  if (abs > 0 && abs < 0.01) maximumFractionDigits = 8
  else if (abs < 1) maximumFractionDigits = 4
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: opts?.compact ? 'compact' : 'standard',
    maximumFractionDigits,
  }).format(value)
}

export function formatQuantity(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(value)
}

export function formatTimestamp(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString()
}
