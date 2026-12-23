import { ChevronDown, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SiteContent } from '@/types'
import { placeOf } from './geo'
import { getClient } from './supabase'
import { btnCls } from './ui'
import { joinVisits, listVisits, type Ev, type Step, type Visit } from './visits'

const BASE_COLS = 'id,created_at,visitor,session,type,path,target,referrer,source,device,browser,tz'
const COLS = `${BASE_COLS},country_code,country,region,city,lat,lon`
const PAGE = 1000
const CAP = 100_000
const PER_PAGE = 15 // visits per page of the list
const RANGES = [{ days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }, { days: 0, label: 'All time' }] // 0 = everything
const SECTIONS: [string, string][] = [['work', 'Work'], ['about', 'About'], ['stack', 'Stack'], ['experience', 'Experience'], ['education', 'Education'], ['resume', 'Resume'], ['testimonials', 'Testimonials'], ['contact', 'Contact']]

const dayKey = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const count = <T,>(items: T[], key: (i: T) => string | null | undefined) => {
  const m = new Map<string, number>()
  for (const i of items) { const k = key(i); if (k) m.set(k, (m.get(k) ?? 0) + 1) }
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}
const distinct = (items: Ev[], key: 'visitor' | 'session') => new Set(items.map((e) => e[key])).size

/** Pulls every event ever recorded, newest first (the API returns 1000 rows at a time); past CAP only the oldest are left out. */
async function load(cols = COLS): Promise<Ev[]> {
  const until = new Date().toISOString() // a visit arriving meanwhile would shift the pages and repeat rows
  const out: Ev[] = []
  for (let from = 0; from < CAP; from += PAGE) {
    const { data, error } = await getClient().from('events').select(cols).lte('created_at', until).order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, from + PAGE - 1)
    if (error) {
      // the location columns are added by supabase/geo.sql; until it has been run, show everything else
      if (cols === COLS && /column|country|city|lat|lon/i.test(error.message)) return load(BASE_COLS)
      throw error
    }
    out.push(...(data as unknown as Ev[]))
    if ((data?.length ?? 0) < PAGE) break
  }
  return out
}

/** Visitor analytics: no cookies, no IP addresses stored; one random id per browser and one per visit, plus the place each visit came from. */
export function AnalyticsPanel({ site }: { site: SiteContent }) {
  const [days, setDays] = useState(30)
  const [all, setAll] = useState<Ev[] | null>(null) // every event, already joined into visits
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setBusy(true); setError('')
    try { setAll(joinVisits(await load())) } catch (e) { setError((e as { message?: string }).message ?? 'Could not load analytics.'); setAll(null) }
    setBusy(false)
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const titleOf = useMemo(() => {
    const m = new Map(site.projects.items.map((p) => [p.slug, p.title]))
    return (slug: string) => m.get(slug) ?? slug
  }, [site])

  const pageName = useMemo(() => {
    const posts = new Map<string, string>([...site.blog.items.map((b) => [`/blog/${b.slug}`, `Blog: ${b.title}`] as const), ...site.research.items.map((b) => [`/research/${b.slug}`, `Research: ${b.title}`] as const)])
    const fixed: Record<string, string> = { '/': 'Home', '/after-hours': 'After Hours', '/blog': 'Blog', '/research': 'Research' }
    return (path: string) => fixed[path] ?? (path.startsWith('/work/') ? titleOf(path.slice(6)) : posts.get(path) ?? path)
  }, [site, titleOf])

  const visitList = useMemo(() => (all ? listVisits(all) : []), [all])

  const s = useMemo(() => {
    if (!all) return null
    // Whole visits only: one that began before the range is left out rather than cut in half.
    const since = days ? Date.now() - days * 86_400_000 : 0
    const inRange = new Set(visitList.filter((v) => Date.parse(v.start) >= since).map((v) => v.id))
    const events = all.filter((e) => inRange.has(e.session))
    const views = events.filter((e) => e.type === 'pageview')
    const sessions = distinct(events, 'session')
    const visitors = distinct(events, 'visitor')

    const perVisitor = new Map<string, Set<string>>()
    for (const e of events) { if (!perVisitor.has(e.visitor)) perVisitor.set(e.visitor, new Set()); perVisitor.get(e.visitor)!.add(e.session) }
    const returning = [...perVisitor.values()].filter((x) => x.size > 1).length

    // One bar per day; a long history gets one bar per month, or the bars would be too thin to read.
    const today = new Date(), first = events.length ? new Date(events[0].created_at) : today
    const span = days || Math.round((new Date(dayKey(today.toISOString())).getTime() - new Date(dayKey(first.toISOString())).getTime()) / 86_400_000) + 1
    const monthly = span > 120
    const bucket = (iso: string) => (monthly ? dayKey(iso).slice(0, 7) : dayKey(iso))
    const byDay = new Map<string, { views: number; visitors: Set<string> }>()
    if (monthly) for (let d = new Date(first.getFullYear(), first.getMonth(), 1); d <= today; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) byDay.set(bucket(d.toISOString()), { views: 0, visitors: new Set() })
    else for (let i = span - 1; i >= 0; i--) byDay.set(bucket(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i).toISOString()), { views: 0, visitors: new Set() })
    for (const e of views) { const d = byDay.get(bucket(e.created_at)); if (d) { d.views++; d.visitors.add(e.visitor) } }

    // one row per visit for "where from / what device"
    const firstOfSession = new Map<string, Ev>()
    for (const e of events) if (!firstOfSession.has(e.session)) firstOfSession.set(e.session, e)
    const visits = [...firstOfSession.values()]

    const slugs = new Set<string>()
    for (const e of events) {
      if (e.type === 'pageview' && e.path?.startsWith('/work/')) slugs.add(e.path.slice(6))
      if (e.type === 'project_click' && e.target) slugs.add(e.target)
      if (e.type === 'store_click' && e.target) slugs.add(e.target.split(':')[0])
    }
    const projects = [...slugs].map((slug) => {
      const opened = views.filter((e) => e.path === `/work/${slug}`)
      return {
        slug, clicks: events.filter((e) => e.type === 'project_click' && e.target === slug).length,
        views: opened.length, readers: distinct(opened, 'visitor'),
        stores: events.filter((e) => e.type === 'store_click' && e.target?.split(':')[0] === slug).length,
      }
    }).sort((a, b) => b.views + b.clicks - (a.views + a.clicks))

    const reached = (id: string) => new Set(events.filter((e) => e.type === 'section' && e.target === id).map((e) => e.session)).size
    const sessionsWhere = (f: (e: Ev) => boolean) => new Set(events.filter(f).map((e) => e.session)).size
    return {
      views: views.length, sessions, visitors, returning, monthly, byDay: [...byDay.entries()],
      pages: count(views, (e) => e.path),
      projects,
      sections: SECTIONS.map(([id, label]) => [label, reached(id)] as [string, number]),
      referrers: count(visits, (e) => e.referrer || 'Direct / unknown'),
      tags: count(visits, (e) => e.source),
      countries: count(visits, (e) => placeOf(e).country),
      cities: count(visits, (e) => placeOf(e).city),
      realPlaces: visits.filter((e) => e.country_code).length,
      devices: count(visits, (e) => e.device), browsers: count(visits, (e) => e.browser),
      outbound: count(events.filter((e) => e.type === 'outbound'), (e) => e.target),
      resume: events.filter((e) => e.type === 'resume_download').length,
      contact: events.filter((e) => e.type === 'contact').length,
      funnel: [
        ['Visited the site', sessions],
        ['Looked at projects', reached('work')],
        ['Opened a project', sessionsWhere((e) => e.type === 'pageview' && !!e.path?.startsWith('/work/'))],
        ['Downloaded the resume', sessionsWhere((e) => e.type === 'resume_download')],
        ['Sent a message', sessionsWhere((e) => e.type === 'contact')],
      ] as [string, number][],
    }
  }, [all, visitList, days])

  const missing = /relation|does not exist|schema cache|events/i.test(error)

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-2">
        {RANGES.map((r) => (
          <button key={r.days} onClick={() => setDays(r.days)} aria-pressed={days === r.days}
            className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${days === r.days ? 'border-accent bg-accent text-accent-foreground' : 'border-border hover:border-accent'}`}>{r.days ? `Last ${r.label}` : r.label}</button>
        ))}
        <button className={`${btnCls} ml-auto`} onClick={() => void refresh()} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> Refresh</button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-border p-4 text-sm">
          <p className="text-red-400">{error}</p>
          {missing && <p className="mt-2 text-muted-foreground">The analytics table doesn’t exist yet. In Supabase → SQL Editor, run the “events” block at the bottom of <code>supabase/schema.sql</code> (with your admin email in place of you@example.com), then press Refresh.</p>}
        </div>
      )}
      {!all && !error && <p className="text-muted-foreground">Loading…</p>}

      {s && (
        <>
          <p className="text-xs text-muted-foreground">Your own visits are excluded in this browser. Tracking is skipped on localhost, for bots, and when a visitor has “Do Not Track” on, so numbers are a floor, not an exact count.{(all?.length ?? 0) >= CAP && ` Only the latest ${CAP.toLocaleString()} actions are loaded.`}</p>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Visitors" value={s.visitors} note={s.returning ? `${s.returning} came back` : undefined} />
            <Stat label="Visits" value={s.sessions} note="Pages opened in one sitting count as one visit" />
            <Stat label="Page views" value={s.views} />
            <Stat label="Resume downloads" value={s.resume} note={s.contact ? `${s.contact} message${s.contact > 1 ? 's' : ''} sent` : undefined} />
          </div>

          <Card title={s.monthly ? 'Visitors per month' : 'Visitors per day'}><DayChart days={s.byDay} monthly={s.monthly} /></Card>

          <Card title="All visits" hint="Every visit since tracking began, newest first, whichever range is picked above. Everything one person opens in one sitting is one visit; it ends after 30 quiet minutes. Tap a visit to see it step by step."><VisitList visits={visitList} pageName={pageName} /></Card>

          <Card title="Projects" hint="Clicks are taps on a project card on the home page. Opened is how many times its project page was loaded.">
            {s.projects.length === 0 ? <Empty /> : (
              <div className="overflow-x-auto overscroll-x-contain" data-lenis-prevent>
                <table className="w-full min-w-[30rem] text-left text-sm">
                  <thead className="text-xs text-muted-foreground"><tr><th className="py-2 pr-3 font-normal">Project</th><th className="px-3 font-normal">Card clicks</th><th className="px-3 font-normal">Opened</th><th className="px-3 font-normal">People</th><th className="pl-3 font-normal">Store clicks</th></tr></thead>
                  <tbody className="divide-y divide-border">
                    {s.projects.map((p) => <tr key={p.slug}><td className="py-2.5 pr-3 font-medium">{titleOf(p.slug)}</td><td className="px-3">{p.clicks}</td><td className="px-3">{p.views}</td><td className="px-3">{p.readers}</td><td className="pl-3">{p.stores}</td></tr>)}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="How far visitors scroll" hint="Share of visits that reached each section."><Bars rows={s.sections} total={s.sessions} percent /></Card>
            <Card title="What visitors do"><Bars rows={s.funnel} total={s.sessions} percent /></Card>
            <Card title="Where visitors come from"><Bars rows={s.referrers} total={s.sessions} percent /></Card>
            <Card title="Tagged links" hint="Add ?ref=companyname to a link you send, e.g. yoursite.com/?ref=acme."><Bars rows={s.tags} total={s.sessions} empty="No tagged visits yet." /></Card>
            <Card title="Countries" hint={s.realPlaces ? PLACE_HINT : NO_PLACE_HINT}><Bars rows={s.countries} total={s.sessions} percent /></Card>
            <Card title="Cities"><Bars rows={s.cities} total={s.sessions} percent /></Card>
            <Card title="Pages"><Bars rows={s.pages.map(([path, n]) => [path.startsWith('/work/') ? `Project: ${pageName(path)}` : pageName(path), n] as [string, number])} total={s.views} /></Card>
            <Card title="Links clicked that leave the site"><Bars rows={s.outbound} total={s.outbound.reduce((a, [, n]) => a + n, 0)} empty="No outbound clicks yet." /></Card>
            <Card title="Devices"><Bars rows={s.devices} total={s.sessions} percent /></Card>
            <Card title="Browsers"><Bars rows={s.browsers} total={s.sessions} percent /></Card>
          </div>
        </>
      )}
    </div>
  )
}

const PLACE_HINT = 'Looked up from each visitor’s IP address when they visit. Only the place is stored, never the address. It is where their internet provider is, so a VPN or a mobile network can show a nearby city. Visits from before this was added use a timezone guess.'
const NO_PLACE_HINT = 'Estimated from each visitor’s device timezone. To record real locations, run supabase/geo.sql once in Supabase → SQL Editor.'

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
const lengthOf = (v: Visit) => {
  const m = Math.round((Date.parse(v.end) - Date.parse(v.start)) / 60_000)
  return m < 1 ? 'under a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}
const dayTitle = (key: string) => {
  const [y, m, d] = key.split('-').map(Number), now = new Date(), day = new Date(y, m - 1, d)
  const ago = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - day.getTime()) / 86_400_000)
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

/** Every visit, a page at a time, under day headings. A date narrows the list to that day. */
function VisitList({ visits, pageName }: { visits: Visit[]; pageName: (path: string) => string }) {
  const [page, setPage] = useState(0)
  const [date, setDate] = useState('')
  const [open, setOpen] = useState('')
  const top = useRef<HTMLDivElement>(null)
  const shown = useMemo(() => (date ? visits.filter((v) => dayKey(v.start) === date) : visits), [visits, date])
  const last = Math.max(0, Math.ceil(shown.length / PER_PAGE) - 1), at = Math.min(page, last)
  const rows = shown.slice(at * PER_PAGE, (at + 1) * PER_PAGE)
  const go = (n: number) => { setPage(Math.min(last, Math.max(0, n))); setOpen(''); top.current?.scrollIntoView({ block: 'nearest' }) }
  if (!visits.length) return <Empty />
  return (
    <div ref={top} className="scroll-mt-32">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2 text-muted-foreground">Go to a date
          <input type="date" value={date} min={dayKey(visits[visits.length - 1].start)} max={dayKey(visits[0].start)} onChange={(e) => { setDate(e.target.value); setPage(0); setOpen('') }}
            className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-foreground outline-none focus:border-accent" />
        </label>
        {date && <button type="button" className="underline underline-offset-2 hover:text-accent" onClick={() => { setDate(''); setPage(0) }}>Show all dates</button>}
        <span className="ml-auto text-muted-foreground">{shown.length.toLocaleString()} visit{shown.length === 1 ? '' : 's'}</span>
      </div>

      {!rows.length && <div className="mt-6"><Empty text="No visits on this date." /></div>}
      <ul className="mt-3">
        {rows.map((v, i) => {
          const day = dayKey(v.start), isOpen = open === v.id
          return (
            <li key={v.id}>
              {(i === 0 || dayKey(rows[i - 1].start) !== day) && <p className="pb-1 pt-4 text-xs font-medium text-muted-foreground">{dayTitle(day)}</p>}
              <div className="border-t border-border">
                <button type="button" onClick={() => setOpen(isOpen ? '' : v.id)} aria-expanded={isOpen} className="flex w-full items-start gap-3 py-3 text-left text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="font-medium">{v.place}</span>
                      {!v.realPlace && <span className="text-xs text-muted-foreground">(estimate)</span>}
                      <span className="text-muted-foreground">{timeOf(v.start)} · {lengthOf(v)}</span>
                    </span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {v.pages.slice(0, 6).map((p) => <span key={p} className="max-w-full truncate rounded-full border border-border px-2.5 py-0.5 text-xs">{pageName(p)}</span>)}
                      {v.pages.length > 6 && <span className="text-xs text-muted-foreground">+{v.pages.length - 6} more</span>}
                    </span>
                    <span className="mt-1.5 block text-xs text-muted-foreground">{[v.device, v.browser, `From: ${v.from}`].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 pt-0.5 text-xs text-muted-foreground">{v.pages.length} page{v.pages.length === 1 ? '' : 's'}</span>
                  <ChevronDown size={16} aria-hidden className={`mt-0.5 shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="pb-4 text-sm">
                    <ol className="space-y-1.5 border-l border-border pl-4">
                      {v.steps.map((x, n) => <li key={n} className="flex gap-3"><span className="w-20 shrink-0 tabular-nums text-muted-foreground">{timeOf(x.at)}</span><span className="min-w-0 break-words">{stepText(x, pageName)}</span></li>)}
                    </ol>
                    {v.realPlace && v.lat != null && v.lon != null && <a className="mt-3 inline-block text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" href={`https://www.google.com/maps?q=${v.lat},${v.lon}`} target="_blank" rel="noreferrer noopener">Show the area on a map</a>}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {last > 0 && (
        <nav aria-label="Pages of visits" className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-4 text-sm">
          <button type="button" className={btnCls} onClick={() => go(at - 1)} disabled={at === 0}><ChevronLeft size={14} aria-hidden /> Newer</button>
          <label className="flex items-center gap-2 text-muted-foreground">Page
            <select value={at} onChange={(e) => go(Number(e.target.value))} className="rounded-lg border border-border bg-background px-2 py-1.5 text-foreground outline-none focus:border-accent">
              {Array.from({ length: last + 1 }, (_, n) => <option key={n} value={n}>{n + 1}</option>)}
            </select> of {last + 1}
          </label>
          <button type="button" className={btnCls} onClick={() => go(at + 1)} disabled={at === last}>Older <ChevronRight size={14} aria-hidden /></button>
        </nav>
      )}
    </div>
  )
}

function stepText(x: Step, pageName: (path: string) => string) {
  if (x.type === 'pageview') return `Opened ${pageName(x.path ?? '/')}`
  if (x.type === 'store_click') { const [slug, store] = (x.target ?? '').split(':'); return `Went to the ${store === 'ios' ? 'App Store' : store === 'android' ? 'Google Play' : 'store'} page of ${pageName(`/work/${slug}`)}` }
  if (x.type === 'outbound') return `Followed a link to ${x.target ?? 'another site'}`
  if (x.type === 'resume_download') return 'Downloaded the resume'
  if (x.type === 'contact') return 'Sent a message'
  return x.type
}

const Empty = ({ text = 'No data yet.' }: { text?: string }) => <p className="text-sm text-muted-foreground">{text}</p>

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="rounded-xl border border-border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value.toLocaleString()}</p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-border p-4 sm:p-5">
      <h2 className="font-medium">{title}</h2>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Bars({ rows, total, percent, empty }: { rows: [string, number][]; total: number; percent?: boolean; empty?: string }) {
  if (!rows.length || !total) return <Empty text={empty} />
  return (
    <ul className="space-y-2.5">
      {rows.slice(0, 8).map(([label, n]) => (
        <li key={label}>
          <div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate">{label}</span><span className="shrink-0 tabular-nums text-muted-foreground">{percent ? `${Math.round((n / total) * 100)}% · ` : ''}{n}</span></div>
          <div className="mt-1 h-1.5 rounded-full bg-border"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, Math.min(100, (n / total) * 100))}%` }} /></div>
        </li>
      ))}
    </ul>
  )
}

function DayChart({ days, monthly }: { monthly: boolean; days: [string, { views: number; visitors: Set<string> }][] }) {
  const [picked, setPicked] = useState<string | null>(null) // tap a bar to read its numbers on a phone, where there is no hover
  const peak = Math.max(1, ...days.map(([, d]) => d.visitors.size))
  if (days.every(([, d]) => !d.views)) return <Empty />
  const labelled = days.length <= 31 // beyond that the bars are too thin for a number on top of each
  const sel = days.find(([day]) => day === picked)
  return (
    <div>
      <div className={`flex h-36 items-end gap-[3px] ${labelled ? 'pt-4' : ''}`} role="img" aria-label={monthly ? 'Visitors per month' : 'Visitors per day'}>
        {days.map(([day, d]) => (
          <button type="button" key={day} onClick={() => setPicked(picked === day ? null : day)} aria-label={`${day}: ${d.visitors.size} visitors, ${d.views} page views`} title={`${day}: ${d.visitors.size} visitors, ${d.views} page views`}
            className="group relative flex h-full flex-1 flex-col items-center justify-end">
            {labelled && d.visitors.size > 0 && <span className={`mb-0.5 text-[0.6rem] leading-none tabular-nums ${picked === day ? 'text-foreground' : 'text-muted-foreground'}`}>{d.visitors.size}</span>}
            <div className={`w-full rounded-t transition-colors ${picked === day ? 'bg-accent' : 'bg-accent/80 group-hover:bg-accent'}`} style={{ height: `${(d.visitors.size / peak) * (labelled ? 88 : 100)}%`, minHeight: d.visitors.size ? 3 : 1 }} />
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>{days[0][0]}</span><span>Most in a {monthly ? 'month' : 'day'}: {peak}</span><span>{days[days.length - 1][0]}</span></div>
      <p className="mt-2 min-h-[1.25rem] text-sm">{sel ? <><span className="font-medium">{sel[0]}</span> · {sel[1].visitors.size} visitors · {sel[1].views} page views</> : <span className="text-xs text-muted-foreground">Tap a bar to see that {monthly ? 'month' : 'day'}’s numbers.</span>}</p>
    </div>
  )
}
