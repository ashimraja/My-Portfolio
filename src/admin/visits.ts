import { placeOf } from './geo'

/** One recorded action (a row of the `events` table). */
export interface Ev { id: number; created_at: string; visitor: string; session: string; type: string; path: string | null; target: string | null; referrer: string | null; source: string | null; device: string | null; browser: string | null; tz: string | null; country_code?: string | null; country?: string | null; region?: string | null; city?: string | null; lat?: number | null; lon?: number | null }

export interface Step { at: string; type: string; path: string | null; target: string | null }
/** Everything one person did in one sitting. */
export interface Visit { id: string; visitor: string; start: string; end: string; first: Ev; steps: Step[]; pages: string[]; place: string; realPlace: boolean; lat?: number | null; lon?: number | null; device: string | null; browser: string | null; from: string }

/** A visit ends after this long without any activity (the usual analytics rule). */
export const VISIT_GAP_MS = 30 * 60_000

/**
 * Puts everything one person did in one sitting under a single visit id. The site records an id per browser tab, so opening a project in a new tab,
 * or closing the site and coming straight back, used to count as another visit; here the person and the time decide instead, for old rows as well.
 * Returns copies, oldest first, with `session` replaced by the visit's id.
 */
export function joinVisits(events: Ev[]): Ev[] {
  const open = new Map<string, { id: string; last: number }>()
  return [...events].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id).map((e) => {
    const t = Date.parse(e.created_at), cur = open.get(e.visitor)
    const visit = cur && t - cur.last <= VISIT_GAP_MS ? cur : { id: `${e.visitor}:${e.id}`, last: t }
    visit.last = t
    open.set(e.visitor, visit)
    return { ...e, session: visit.id }
  })
}

/** One entry per visit, newest first. Expects rows from joinVisits. */
export function listVisits(events: Ev[]): Visit[] {
  const groups = new Map<string, Ev[]>()
  for (const e of events) { const g = groups.get(e.session); if (g) g.push(e); else groups.set(e.session, [e]) }
  return [...groups.entries()].map(([id, g]) => {
    const first = g[0], located = g.find((e) => e.country_code) ?? first, p = placeOf(located), origin = g.find((e) => e.source || e.referrer)
    const views = g.filter((e) => e.type === 'pageview' && e.path).map((e) => e.path as string)
    const pages = [...new Set(views.length ? views : g.map((e) => e.path).filter((x): x is string => !!x))] // each page once, in the order it was opened
    return {
      id, visitor: first.visitor, start: first.created_at, end: g[g.length - 1].created_at, first, pages,
      steps: g.filter((e) => e.type !== 'section' && e.type !== 'project_click').map((e) => ({ at: e.created_at, type: e.type, path: e.path, target: e.target })), // a card click is followed by the page it opens
      place: p.city ?? p.country, realPlace: p.real, lat: located.lat, lon: located.lon,
      device: first.device, browser: first.browser, from: origin?.source || origin?.referrer || 'Direct',
    }
  }).sort((a, b) => Date.parse(b.start) - Date.parse(a.start))
}
