const DAY = 86400000

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
export const addDays = (d: Date, n: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

export interface Period {
  index: number
  start: Date
  /** exclusive */
  end: Date
}

/**
 * Les périodes de visite sont des fenêtres de `cycleDays` jours alignées sur `anchor`
 * (par défaut un lundi, 7 jours = une semaine). Un centre est "fait" s'il a une visite dans la période courante.
 */
export function periodFor(date: Date, cycleDays: number, anchor: string): Period {
  const a = startOfDay(new Date(anchor + 'T00:00:00'))
  const days = Math.round((startOfDay(date).getTime() - a.getTime()) / DAY)
  const index = Math.floor(days / cycleDays)
  const start = addDays(a, index * cycleDays)
  return { index, start, end: addDays(start, cycleDays) }
}

export const inPeriod = (iso: string, p: Period) => {
  const t = new Date(iso).getTime()
  return t >= p.start.getTime() && t < p.end.getTime()
}
