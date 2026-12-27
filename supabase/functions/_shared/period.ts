/**
 * Fuseau de référence. Toutes les périodes de visite, les jours calendaires et les dates affichées sont calculés
 * en heure de Paris, quel que soit le fuseau du navigateur ou du serveur (une Edge Function tourne en UTC).
 * C'est ce qui garantit que l'application et le serveur MCP donnent les mêmes résultats.
 */
export const TZ = 'Europe/Paris'

const DAY = 86400000
const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(tz: string) {
  let f = formatters.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    formatters.set(tz, f)
  }
  return f
}

export interface Civil {
  y: number
  m: number
  d: number
  h: number
  mi: number
  s: number
}

/** Date et heure "murales" d'un instant dans le fuseau tz. */
export function civil(ms: number, tz: string = TZ): Civil {
  const p: Record<string, number> = {}
  for (const x of formatter(tz).formatToParts(new Date(ms))) if (x.type !== 'literal') p[x.type] = Number(x.value)
  return { y: p.year, m: p.month, d: p.day, h: p.hour, mi: p.minute, s: p.second }
}

function offsetMs(ms: number, tz: string): number {
  const c = civil(ms, tz)
  return Date.UTC(c.y, c.m - 1, c.d, c.h, c.mi, c.s) - Math.floor(ms / 1000) * 1000
}

/** Instant correspondant à une date et heure murales dans tz (gère l'heure d'été). Les jours hors plage débordent proprement. */
export function zoned(y: number, m: number, d: number, h = 0, mi = 0, s = 0, tz: string = TZ): Date {
  const guess = Date.UTC(y, m - 1, d, h, mi, s)
  let t = guess - offsetMs(guess, tz)
  t = guess - offsetMs(t, tz)
  return new Date(t)
}

export const startOfDay = (d: Date, tz: string = TZ) => {
  const c = civil(d.getTime(), tz)
  return zoned(c.y, c.m, c.d, 0, 0, 0, tz)
}

/** Ajoute n jours calendaires en conservant l'heure murale. */
export const addDays = (d: Date, n: number, tz: string = TZ) => {
  const c = civil(d.getTime(), tz)
  return zoned(c.y, c.m, c.d + n, c.h, c.mi, c.s, tz)
}

/** Nombre de jours calendaires entre deux instants (0 = même jour, 1 = hier...). */
export const calendarDaysBetween = (from: Date | string, to: Date, tz: string = TZ) =>
  Math.round((startOfDay(to, tz).getTime() - startOfDay(new Date(from), tz).getTime()) / DAY)

/** "YYYY-MM-DD" du jour (en heure de Paris par défaut). */
export const isoDay = (d: Date = new Date(), tz: string = TZ) => {
  const c = civil(d.getTime(), tz)
  return `${c.y}-${String(c.m).padStart(2, '0')}-${String(c.d).padStart(2, '0')}`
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
export function periodFor(date: Date, cycleDays: number, anchor: string, tz: string = TZ): Period {
  const [ay, am, ad] = anchor.split('-').map(Number)
  const a = zoned(ay, am, ad, 0, 0, 0, tz)
  const days = Math.round((startOfDay(date, tz).getTime() - a.getTime()) / DAY)
  const index = Math.floor(days / cycleDays)
  const start = addDays(a, index * cycleDays, tz)
  return { index, start, end: addDays(start, cycleDays, tz) }
}

export const inPeriod = (iso: string, p: Period) => {
  const t = new Date(iso).getTime()
  return t >= p.start.getTime() && t < p.end.getTime()
}
