import { useEffect, useState } from 'react'
import { track } from '@/lib/analytics'

/**
 * The active section is the last one whose top has passed the middle of the viewport.
 * Sections are looked up on every update because some (the resume) are lazy-loaded and mount after this hook runs.
 */
export function useActiveSection(ids: string[], enabled: boolean) {
  const [active, setActive] = useState('top')
  useEffect(() => {
    if (!enabled) return
    const update = () => {
      const line = window.innerHeight * 0.45
      let current = ids[0]
      for (const id of ids) {
        const el = document.getElementById(id)
        if (el && el.getBoundingClientRect().top <= line) current = id
      }
      setActive(current)
      if (current !== 'top') track('section', current, { once: true })
    }
    let raf = 0
    const schedule = () => { raf ||= requestAnimationFrame(() => { raf = 0; update() }) } // at most one measurement per frame, however many events arrive
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    const mo = new MutationObserver(schedule) // a lazy section mounting shifts the layout without a scroll event
    mo.observe(document.getElementById('root') ?? document.body, { childList: true, subtree: true })
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); mo.disconnect() }
  }, [ids, enabled])
  return enabled ? active : ''
}
