import type { PollStatus } from '../types'
import { formatTimestamp } from '../utils/format'

interface Props {
  status: PollStatus
  trackedCoinCount: number
}

export function PollStatusBadge({ status, trackedCoinCount }: Props) {
  let dot = 'bg-slate-500'
  let label = 'Idle'
  let detail = ''

  switch (status.state) {
    case 'idle':
      dot = 'bg-slate-500'
      label = 'Idle'
      detail = trackedCoinCount === 0 ? 'No pending orders' : 'Waiting…'
      break
    case 'polling':
      dot = 'bg-sky-500 animate-pulse'
      label = 'Polling…'
      detail = `${trackedCoinCount} coin${trackedCoinCount === 1 ? '' : 's'}`
      break
    case 'paused-hidden':
      dot = 'bg-amber-500'
      label = 'Paused (tab hidden)'
      detail = 'Will resume immediately when you return.'
      break
    case 'ok':
      dot = 'bg-emerald-500'
      label = 'Live'
      detail = `Last poll ${formatTimestamp(status.lastSuccessAt)} · ${trackedCoinCount} coin${
        trackedCoinCount === 1 ? '' : 's'
      }`
      break
    case 'error':
      dot = 'bg-rose-500'
      label = 'Error'
      detail = status.lastSuccessAt
        ? `${status.message} · last good poll ${formatTimestamp(status.lastSuccessAt)}`
        : status.message
      break
  }

  return (
    <div className="flex items-center gap-2 text-xs">
      <span className={`inline-block h-2 w-2 rounded-full ${dot}`} />
      <span className="font-medium text-slate-200">{label}</span>
      {detail && <span className="text-slate-400">· {detail}</span>}
    </div>
  )
}
