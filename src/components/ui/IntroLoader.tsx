import { memo, useEffect, useRef, useState } from 'react'
import { useContent } from '@/content/ContentProvider'
import { markIntroDone } from '@/lib/intro'
import { usePrefersReducedMotion } from '@/hooks/useMediaQuery'

const COUNT_MS = 1100
const FONT_WAIT_MS = 500

/**
 * The name, rising letter by letter. The movement is a CSS transform animation (see .intro-* in index.css), so the compositor runs it and it
 * stays smooth while the rest of the page is still mounting. Words never break across lines; memo keeps later content updates from touching it.
 */
const IntroName = memo(function IntroName({ name }: { name: string }) {
  const words = name.split(' ').filter(Boolean)
  let n = 0
  return (
    <h1 aria-hidden className="t-display flex flex-wrap gap-x-[0.24em] text-[clamp(2.6rem,12.4vw,12rem)] md:text-[clamp(3rem,11vw,12rem)] leading-[0.9]">
      {words.map((w, wi) => (
        <span key={wi} className="inline-flex whitespace-nowrap">
          {w.split('').map((ch, i) => (
            <span key={i} className="inline-block overflow-hidden pb-[0.08em]">
              <span className="intro-letter" style={{ animationDelay: `${50 + n++ * 30}ms` }}>{ch}</span>
            </span>
          ))}
          {wi === words.length - 1 && <span className="text-accent">.</span>}
        </span>
      ))}
    </h1>
  )
})

/** 000 → 100. Writes straight to the DOM: a state update per frame would re-render the whole intro 60 times a second. */
function Counter({ run, ms }: { run: boolean; ms: number }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (!run) return
    const start = performance.now()
    let raf = 0, last = -1
    const tick = (t: number) => {
      const p = Math.min(Math.max(0, t - start) / ms, 1), v = Math.round(p * 50) * 2 // steps of two: half the text updates, looks the same
      if (v !== last && ref.current) { last = v; ref.current.textContent = String(v).padStart(3, '0') }
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [run, ms])
  return <p ref={ref} className="t-display ml-6 w-[3ch] text-right text-5xl tabular-nums [contain:layout_paint] sm:text-7xl">000</p>
}

/** Full-screen name intro. Runs once per page load; the site is revealed as the panel lifts. */
export function IntroLoader() {
  const { content, ready } = useContent()
  const portfolio = content.portfolio
  const reduce = usePrefersReducedMotion()
  const total = reduce ? 300 : COUNT_MS
  const [run, setRun] = useState(false) // the display font is in, so letters won't change shape mid-animation
  const [minDone, setMinDone] = useState(false)
  const [phase, setPhase] = useState<'show' | 'lift' | 'gone'>('show')

  useEffect(() => {
    let live = true
    const go = () => { if (live) setRun(true) }
    const cap = setTimeout(go, FONT_WAIT_MS)
    document.fonts?.load('600 48px "Inter Tight Variable"').then(go, go)
    return () => { live = false; clearTimeout(cap) }
  }, [])

  useEffect(() => {
    document.documentElement.style.overflow = 'hidden'
    return () => { document.documentElement.style.overflow = '' }
  }, [])

  // Minimum on-screen time for the animation…
  useEffect(() => {
    if (!run) return
    const t = setTimeout(() => setMinDone(true), total + 100)
    return () => clearTimeout(t)
  }, [run, total])

  // …and it only lifts once the cloud content has arrived (or timed out), so the site never visibly swaps text.
  useEffect(() => {
    if (!minDone || !ready) return
    const lift = setTimeout(() => setPhase('lift'), 50) // let the freshly rendered content paint underneath first
    const reveal = setTimeout(() => { markIntroDone(); document.documentElement.style.overflow = '' }, reduce ? 100 : 350)
    const gone = setTimeout(() => setPhase('gone'), reduce ? 300 : 850)
    return () => { clearTimeout(lift); clearTimeout(reveal); clearTimeout(gone) }
  }, [minDone, ready, reduce])

  if (phase === 'gone') return null
  return (
    <div role="status" aria-label={`Loading ${portfolio.name}`} data-run={run || undefined} data-lift={phase === 'lift' || undefined}
      className="intro fixed inset-0 z-[95] flex flex-col justify-between bg-background p-[var(--gutter)] text-foreground">
      <p className="t-label flex justify-between"><span>{portfolio.title}</span><span>{portfolio.location}</span></p>
      <IntroName name={portfolio.name} />
      <div className="flex items-end justify-between">
        <div className="h-px flex-1 bg-border"><div className="intro-bar h-px bg-accent" style={{ animationDuration: `${total}ms` }} /></div>
        <Counter run={run} ms={total} />
      </div>
    </div>
  )
}
