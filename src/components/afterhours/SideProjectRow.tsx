import { ArrowUpRight } from 'lucide-react'
import { BrowserFrame } from '@/components/projects/BrowserFrame'
import { KIND_LABEL, hostOf, sideKindOf } from '@/lib/projectKind'
import type { SidePanel, SideProject } from '@/types'

const linkProps = (href: string) => ({ href, target: '_blank', rel: 'noreferrer noopener', 'data-cursor': 'view', 'data-cursor-label': 'OPEN' })

function PanelCard({ panel }: { panel: SidePanel }) {
  const body = (
    <>
      {panel.image && (
        <BrowserFrame url={hostOf(panel.href)} className="mb-5 transition-colors duration-500 group-hover:border-accent">
          <img src={panel.image} alt={`${panel.label} screenshot`} loading="lazy" decoding="async" className="block aspect-[16/10] w-full object-cover object-top" />
        </BrowserFrame>
      )}
      <span className="flex items-center justify-center gap-2 font-medium transition-colors group-hover:text-accent">
        {panel.label || hostOf(panel.href)}{panel.href && <ArrowUpRight size={18} aria-hidden className="transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />}
      </span>
      {panel.text && <span className="t-body mt-2 block !text-[0.95rem]">{panel.text}</span>}
    </>
  )
  return panel.href ? <a {...linkProps(panel.href)} className="group block">{body}</a> : <div>{body}</div>
}

/** One After Hours project: a heading (clickable when it has a main link), then a card for each panel such as a storefront and its admin. */
export function SideProjectRow({ p, index }: { p: SideProject; index: number }) {
  const panels = (p.panels ?? []).filter((x) => x.href || x.image)
  const highlights = (p.highlights ?? []).filter(Boolean)
  const details = [p.tech.filter(Boolean).join(' · '), p.year].filter(Boolean)
  const heading = (
    <>
      <span className="text-xs font-medium text-accent">{String(index + 1).padStart(2, '0')}</span>
      <span className={`t-title-lg flex items-center gap-3 ${p.href ? 'transition-transform duration-500 group-hover:scale-[1.03]' : ''}`}>
        {p.title}{p.href && <ArrowUpRight aria-hidden className="h-7 w-7 opacity-0 transition-all duration-500 group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:opacity-100 md:h-10 md:w-10" />}
      </span>
      {p.blurb && <span className="t-body max-w-xl">{p.blurb}</span>}
      <span className="t-label"><span className="text-accent">{KIND_LABEL[sideKindOf(p)]}</span>{details.map((d) => ` — ${d}`)}{p.status && <> — <span className="text-foreground">{p.status}</span></>}</span>
    </>
  )
  const headingCls = 'group flex flex-col items-center gap-3'
  return (
    <div className="py-10 md:py-14">
      {p.href ? <a {...linkProps(p.href)} className={headingCls}>{heading}</a> : <div className={headingCls}>{heading}</div>}
      {highlights.length > 0 && (
        <ul className="mt-6 flex flex-wrap justify-center gap-2">
          {highlights.map((h) => <li key={h} className="rounded-full border border-border px-4 py-1.5 text-sm text-muted-foreground">{h}</li>)}
        </ul>
      )}
      {panels.length > 0 && (
        <div className={`mt-10 grid gap-10 md:gap-8 ${panels.length > 1 ? 'md:grid-cols-2' : 'mx-auto max-w-xl'}`}>
          {panels.map((x, i) => <PanelCard key={i} panel={x} />)}
        </div>
      )}
    </div>
  )
}
