import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { PollStatusBadge } from '../../src/components/PollStatusBadge'
import type { PollStatus } from '../../src/types'

// formatTimestamp uses toLocaleString(), which depends on the host TZ/locale
// and would make snapshots non-deterministic across machines. Stub it.
vi.mock('../../src/utils/format', async () => {
  const actual = await vi.importActual<typeof import('../../src/utils/format')>(
    '../../src/utils/format',
  )
  return {
    ...actual,
    formatTimestamp: (iso: string) => `ts(${iso})`,
  }
})

const FIXED_TS = '2026-04-29T16:30:00.000Z'

const STATES: Array<{ name: string; status: PollStatus; tracked: number }> = [
  { name: 'idle / no orders', status: { state: 'idle' }, tracked: 0 },
  { name: 'idle / waiting', status: { state: 'idle' }, tracked: 3 },
  { name: 'polling', status: { state: 'polling' }, tracked: 2 },
  { name: 'paused-hidden', status: { state: 'paused-hidden' }, tracked: 5 },
  { name: 'ok / single coin', status: { state: 'ok', lastSuccessAt: FIXED_TS }, tracked: 1 },
  { name: 'ok / many coins', status: { state: 'ok', lastSuccessAt: FIXED_TS }, tracked: 4 },
  {
    name: 'error / no prior success',
    status: { state: 'error', message: 'Network down', lastSuccessAt: null },
    tracked: 2,
  },
  {
    name: 'error / with prior success',
    status: { state: 'error', message: 'Rate limited', lastSuccessAt: FIXED_TS },
    tracked: 2,
  },
]

describe('PollStatusBadge', () => {
  for (const { name, status, tracked } of STATES) {
    it(`renders state: ${name}`, () => {
      const { container } = render(
        <PollStatusBadge status={status} trackedCoinCount={tracked} />,
      )
      expect(container.firstChild).toMatchSnapshot()
    })
  }
})
