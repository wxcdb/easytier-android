export function formatBytes(value: number | undefined | null, suffix = ''): string {
  const n = Number(value ?? 0)
  if (!Number.isFinite(n) || n <= 0) return `0 B${suffix}`
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let idx = 0
  let v = n
  while (v >= 1024 && idx < units.length - 1) {
    v /= 1024
    idx += 1
  }
  const text = v >= 100 || idx === 0 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)
  return `${text} ${units[idx]}${suffix}`
}

export function formatRate(bytesPerSec: number | undefined | null): string {
  return formatBytes(bytesPerSec, '/s')
}

export function formatDuration(ms: number | undefined | null): string {
  const total = Math.floor(Number(ms ?? 0) / 1000)
  if (!Number.isFinite(total) || total <= 0) return '-'
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

export function shortId(id: string | undefined | null): string {
  if (!id) return '-'
  return id.length > 8 ? id.slice(0, 8) : id
}

export function formatTime(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function hostOf(url: string): string {
  try {
    return new URL(url.includes('://') ? url : `tcp://${url}`).host || url
  } catch {
    return url
  }
}

export function networkTitle(meta: { network_name?: string } | undefined, fallback = '-'): string {
  return meta?.network_name?.trim() || fallback
}
