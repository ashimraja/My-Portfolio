import { ArrowLeft } from 'lucide-react'
import { useLayoutEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Reveal, Stagger, StaggerItem } from '@/components/animations/Reveal'
import { RevealText } from '@/components/animations/RevealText'
import { Lamp } from '@/components/afterhours/Lamp'
import { SideProjectRow } from '@/components/afterhours/SideProjectRow'
import { Button } from '@/components/ui/Button'
import { KindToggle } from '@/components/ui/KindToggle'
import { Footer } from '@/components/layout/Footer'
import { useContent } from '@/content/ContentProvider'
import { scrollToTarget } from '@/lib/scroll'
import { useSeo } from '@/hooks/useSeo'
import { sideKindOf, type KindFilter } from '@/lib/projectKind'

export default function AfterHours() {
  const c = useContent().content.afterHours
  useSeo('After Hours', c.text, '/after-hours')
  // Night room: swap the palette tokens at the root while this page is mounted.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = 'night'
    const bar = document.querySelector('meta[name="theme-color"]') // the phone browser's own bar goes dark with the room
    bar?.setAttribute('content', '#050505')
    return () => { delete document.documentElement.dataset.theme; bar?.setAttribute('content', document.documentElement.dataset.mode === 'light' ? '#ffffff' : '#141413') }
  }, [c]) // again when the saved content arrives, since that re-applies the site's colour mode
  const navigate = useNavigate()
  const [filter, setFilter] = useState<KindFilter>('all')
  const counts: Record<KindFilter, number> = { all: c.projects.length, mobile: c.projects.filter((p) => sideKindOf(p) === 'mobile').length, web: c.projects.filter((p) => sideKindOf(p) === 'web').length }
  const projects = filter === 'all' ? c.projects : c.projects.filter((p) => sideKindOf(p) === filter)
  // Go back to wherever the visitor came from; fall back to home on a direct visit.
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))

  return (
    <>
      <button onClick={goBack} data-cursor="hover" className="fixed left-4 top-4 z-[60] flex items-center gap-2 rounded-full border border-border bg-background/70 px-5 py-3 text-sm font-medium backdrop-blur-md transition-colors hover:border-accent hover:text-accent sm:left-6 sm:top-6">
        <ArrowLeft size={16} aria-hidden /> Go back
      </button>
      <main id="main" className="relative">
        <section aria-label="After Hours" className="relative flex min-h-[100svh] items-end justify-center overflow-clip pb-[9vh] pt-[17rem] text-center md:pt-[21rem]">
          <Lamp />
          <div className="container-x relative w-full">
            <h1 className="sr-only">{c.headline.join(' ')}</h1>
            <RevealText immediate delay={0.9} lines={c.headline} className="t-display t-hero" />
            <Reveal delay={1.6}><p className="t-body mx-auto mt-8 max-w-lg">{c.text}</p></Reveal>
            <Reveal delay={1.8}><div className="mt-8 flex flex-wrap justify-center gap-4"><Button to="/#contact">{c.cta.primary}</Button>{c.projects.length > 0 && <Button variant="outline" onClick={() => scrollToTarget('#side-projects')}>{c.cta.secondary}</Button>}</div></Reveal>
          </div>
        </section>

        {c.projects.length > 0 && <section id="side-projects" className="border-t border-border py-20 md:py-32" aria-labelledby="side-h">
          <div className="container-x mx-auto max-w-4xl text-center">
            <h2 id="side-h" className="t-display t-xl mb-8">{c.projectsTitle}</h2>
            <div className="mb-14 flex justify-center"><KindToggle value={filter} onChange={setFilter} counts={counts} label="Show mobile or web side projects" /></div>
            <Stagger as="ul" className="border-t border-border">
              {projects.map((p, i) => (
                <StaggerItem as="li" key={p.title} className="border-b border-border">
                  <SideProjectRow p={p} index={i} />
                </StaggerItem>
              ))}
            </Stagger>
          </div>
        </section>}

        <section className="border-t border-border py-20 text-center md:py-32" aria-label="Contact">
          <div className="container-x">
            <RevealText as="h2" lines={['Got an idea?', '*Let’s build it.*']} className="t-display t-xl" />
            <div className="mt-10 flex justify-center"><Button to="/#contact">{c.cta.primary}</Button></div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
