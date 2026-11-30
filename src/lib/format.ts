const pad = (n: number) => String(n).padStart(2, '0')

export const fmtDate = (iso: string | Date | null | undefined) => {
  if (!iso) return '-'
  const d = typeof iso === 'string' ? new Date(iso) : iso
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
}

export const fmtShort = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`

export const fmtDateTime = (iso: string) => {
  const d = new Date(iso)
  return `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "aujourd'hui", "hier", "il y a 5 j" : compare des jours calendaires, pas des tranches de 24 h. */
export const relDays = (iso: string | null | undefined, now: Date) => {
  if (!iso) return 'jamais'
  const d = new Date(iso)
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((day(now) - day(d)) / 86400000)
  if (days <= 0) return "aujourd'hui"
  if (days === 1) return 'hier'
  if (days < 14) return `il y a ${days} j`
  if (days < 60) return `il y a ${Math.floor(days / 7)} sem.`
  return `il y a ${Math.floor(days / 30)} mois`
}

/** pct 0-100 -> note /5 avec virgule : 84 -> "4,2" */
export const fmtScore = (pct: number | null | undefined) =>
  pct == null || Number.isNaN(pct) ? '-' : (pct / 20).toFixed(1).replace('.', ',')

export const fmtPct = (pct: number | null | undefined) =>
  pct == null || Number.isNaN(pct) ? '-' : `${Math.round(pct)} %`

/** Écart en points de note (/5) : +0,3 / -0,2 ; "0,0" si la variation est sous 0,05 point. */
export const fmtDelta = (deltaPct: number | null | undefined) => {
  if (deltaPct == null || Number.isNaN(deltaPct)) return null
  const v = deltaPct / 20
  const r = Math.round(Math.abs(v) * 10) / 10
  if (r === 0) return '0,0'
  return `${v > 0 ? '+' : '-'}${r.toFixed(1).replace('.', ',')}`
}

export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`

export const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
      })

/** 63290.14 -> "63 290" */
export const fmtNum = (n: number | null | undefined) =>
  n == null || Number.isNaN(n) ? '-' : Math.round(n).toLocaleString('fr-FR')

/** "2026-12-01" -> "décembre 2026" */
export const fmtMonth = (m: string | null | undefined) => {
  if (!m) return '-'
  return new Date(m.slice(0, 7) + '-01T00:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
}
