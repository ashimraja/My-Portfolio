import { useLayoutEffect, useRef } from 'react'
import { usePrefersReducedMotion } from '@/hooks/useMediaQuery'
import { createFluidSmoke, type FluidSmoke } from './fluidSmoke'

/**
 * Pendant lamp that hangs from the top of the screen and swings toward the pointer / finger.
 * The room is dark: a "darkness" layer covers the page and is open where the lamp's cone falls, so content is only really visible in the light.
 *
 * Light, darkness and lamp all turn rigidly around the hook, so the light is drawn once into one soft bitmap (paintLight) and then only
 * rotated. Nothing on the page is repainted while the lamp swings, which is what keeps this room smooth on phones.
 */
const FEATHER = 34         // soft edge width in degrees
const HALF = 34            // half of the fully lit cone, in degrees
const MAX_SWING = 30       // max sideways lamp angle in degrees
const LIGHT_SCALE = 4      // css px per bitmap px: everything in it is a soft gradient, so a small bitmap looks the same

const unit = (v: number) => Math.min(1, Math.max(0, v))

/** Draws darkness and warm glow for a lamp hanging straight down from (0, 0), sized to still cover a W × H screen when it is turned about that point. */
function paintLight(cv: HTMLCanvasElement, W: number, H: number, geo: { s: number; cord: number; D: number }, dark: number) {
  const R = Math.ceil(Math.hypot(W / 2, H)) + 12, top = Math.ceil(W * 0.36) + 12
  const w = Math.ceil(R / LIGHT_SCALE), h = Math.ceil((R + top) / LIGHT_SCALE)
  cv.width = w * 2; cv.height = h
  Object.assign(cv.style, { width: `${w * 2 * LIGHT_SCALE}px`, height: `${h * LIGHT_SCALE}px`, left: `${-w * LIGHT_SCALE}px`, top: `${-top}px` })
  const cx = cv.getContext('2d')!, img = cx.createImageData(w * 2, h), px = img.data
  const vh = H / 100, rim = geo.cord + 98 * geo.s, deg = 180 / Math.PI
  for (let j = 0; j < h; j++) {
    const y = (j + 0.5) * LIGHT_SCALE - top
    for (let i = 0; i < w; i++) { // the pattern is symmetric: work out one half, write both
      const x = (i + 0.5) * LIGHT_SCALE
      const angle = Math.atan2(x, y - geo.D) * deg, dist = Math.hypot(x, y - geo.D) // around the bulb
      const below = unit((90 - Math.atan2(x, y - rim) * deg) / 9) // light exists only under the rim, so none spills beside the neck
      // darkness: outside the cone, growing with distance from the bulb, and everything above the rim
      const through = (1 - dark * unit((angle - HALF) / FEATHER)) * (1 - 0.55 * unit((dist - 26 * vh) / (66 * vh)) * below) * (1 - 0.97 * (1 - below))
      // glow: a smooth bell across the cone that fades with distance, plus a small halo at the bulb
      const u = angle / (HALF + 8), bell = Math.exp(-3 * u * u)
      const reach = dist < 36 * vh ? 1 - (0.4 * dist) / (36 * vh) : 0.6 * unit((98 * vh - dist) / (62 * vh))
      const a1 = 0.32 * Math.exp(-3.2 * u * u) * unit(HALF + 9 - angle) * reach * below, a2 = 0.28 * unit(1 - dist / (20 * vh)) * below
      // both glows added like light (screen), over the faint tint of the dark; written out per channel because this runs for every pixel
      const tint = (1 - through) * 0.022
      const r = 1 - (1 - a1) * (1 - a2) * (1 - tint)
      const gr = 1 - (1 - a1 * (196 + 14 * bell) / 255) * (1 - a2 * 0.745) * (1 - tint)
      const b = 1 - (1 - a1 * (124 + 16 * bell) / 255) * (1 - a2 * 0.431) * (1 - tint)
      const alpha = Math.max(1 - through * (1 - (r + gr + b) / 3), r, 1 / 255)
      const noise = Math.random() - 0.5 // a little dither, so the long fades do not show bands
      const o = (j * w * 2 + w + i) * 4, m = (j * w * 2 + w - 1 - i) * 4
      px[o] = px[m] = (r / alpha) * 255; px[o + 1] = px[m + 1] = (gr / alpha) * 255; px[o + 2] = px[m + 2] = (b / alpha) * 255
      px[o + 3] = px[m + 3] = alpha * 255 + noise
    }
  }
  cx.putImageData(img, 0, 0)
}

export function Lamp() {
  const light = useRef<HTMLDivElement>(null)
  const bitmap = useRef<HTMLCanvasElement>(null)
  const lamp = useRef<HTMLDivElement>(null)
  const smoke = useRef<HTMLCanvasElement>(null)
  const fluidCv = useRef<HTMLCanvasElement>(null)
  const reduce = usePrefersReducedMotion()

  useLayoutEffect(() => {
    const beam = light.current!, el = lamp.current!
    let W = window.innerWidth, H = window.innerHeight
    const geom = () => {
      W = window.innerWidth; H = window.innerHeight
      const s = W < 640 ? 0.74 : 1
      const cord = Math.max(36, Math.min(96, H * 0.085))
      el.style.setProperty('--s', String(s))
      el.style.setProperty('--cord', `${cord}px`)
      return { s, cord, D: cord + 40 * s }
    }
    let g = geom()
    let angle = reduce ? -10 : 0, vel = 0, st = 0, stVel = 0, target = angle, lastInput = -1e9, raf = 0, prev = performance.now()
    let painted = { W: 0, H: 0 }
    const relight = () => { // a phone's address bar sliding away changes only the height a little: no need to redraw for that
      if (W === painted.W && Math.abs(H - painted.H) < 140) return
      painted = { W, H }; paintLight(bitmap.current!, W, H + 140, g, reduce ? 0.62 : 0.9)
    }
    relight()

    // Smoke: soft puffs leave the socket in world space, so when the lamp swings it drags a trail and the plume bends and curls behind it.
    const cv = smoke.current!, cx = cv.getContext('2d')!
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const sizeCanvas = () => { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0) }
    sizeCanvas()
    // Preferred: a GPU fluid simulation over the top of the screen. The 2-D puff plume below is the fallback.
    const fluidH = () => Math.round(Math.min(H, 460))
    let fluid: FluidSmoke | null = null
    let smoking = false, live = true
    // Lit a moment later: preparing the simulation is the heaviest part of the page and would otherwise land in the middle of the page change.
    const lightUp = window.setTimeout(async () => {
      const made = await createFluidSmoke(fluidCv.current!).catch(() => null)
      if (!live) { made?.dispose(); return }
      fluid = made; fluid?.resize(W, fluidH()); prevSmoke = performance.now(); smoking = true
    }, reduce ? 1e9 : 1100)
    const phone = W < 768
    let prevSmoke = 0
    let pcx = NaN, pcy = 0, pbx = 0, pby = 0
    const sprite = document.createElement('canvas'); sprite.width = sprite.height = 64
    const sg = sprite.getContext('2d')!, grad = sg.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(214,210,206,1)'); grad.addColorStop(0.35, 'rgba(204,198,192,.35)'); grad.addColorStop(1, 'rgba(196,190,184,0)')
    sg.fillStyle = grad; sg.fillRect(0, 0, 64, 64)
    type Puff = { x: number; y: number; vx: number; vy: number; age: number; life: number; r: number; ph: number }
    const puffs: Puff[] = []
    let emit = 0, sx = 0, sy = 0, psx = NaN
    const stepSmoke = (dt: number, now: number) => {
      const rad = (angle * Math.PI) / 180
      if (fluid) {
        const along = (k: number) => proj(g.cord * (1 + st) + k * g.s)
        const [ex, ey] = along(8), [bx, by] = along(95) // emitter just above the shade's apex; the shade's body pushes the air
        const first = Number.isNaN(pcx)
        const stir = [{ x: bx, y: by, vx: first ? 0 : (bx - pbx) / dt, vy: first ? 0 : (by - pby) / dt }, { x: ex, y: ey, vx: first ? 0 : (ex - pcx) / dt, vy: first ? 0 : (ey - pcy) / dt }]
        pcx = ex; pcy = ey; pbx = bx; pby = by
        fluid.step(dt, { x: ex, y: ey }, stir)
        return
      }
      const d = g.cord * (1 + st) + 14 * g.s // just above the shade's apex
      sx = W / 2 - Math.sin(rad) * d; sy = Math.cos(rad) * d
      const mvx = Number.isNaN(psx) ? 0 : (sx - psx) / dt
      psx = sx
      emit += dt * 70
      while (emit >= 1 && puffs.length < 260) {
        emit -= 1
        puffs.push({ x: sx + (Math.random() - 0.5) * 3, y: sy, vx: mvx * 0.1, vy: -(15 + Math.random() * 4), age: 0, life: 4.5 + Math.random() * 1.5, r: 2.5 + Math.random() * 2, ph: Math.random() * 6.28 })
      }
      emit %= 1
      cx.clearRect(0, 0, W, H)
      cx.globalCompositeOperation = 'lighter'
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i]
        p.age += dt
        if (p.age >= p.life || p.y < -60) { puffs.splice(i, 1); continue }
        const u = p.age / p.life
        // swirl: slow sideways sway that grows as the smoke rises, plus a push from the lamp's own motion
        const sway = Math.sin(p.y * 0.07 + now * 0.0021 + p.ph * u * 1.5) * 16 + Math.sin(p.y * 0.031 - now * 0.0009 + p.ph * u) * 12
        p.vx += (sway * (0.2 + u * 1.2) + (Math.random() - 0.5) * 220 * u * u + mvx * 0.3 * (1 - u) - p.vx * 1.6) * dt
        p.vy += (-12 - p.vy * 0.6) * dt
        p.x += p.vx * dt; p.y += p.vy * dt
        const r = p.r + 34 * Math.pow(u, 1.2) // starts as a thread, then diffuses outward
        const a = Math.sin(Math.PI * Math.min(1, u * 1.1)) * 0.9 / (r * 1.1 + 6) // wider means thinner, so the plume doesn't turn into a fat tube
        cx.globalAlpha = a
        cx.drawImage(sprite, p.x - r, p.y - r, r * 2, r * 2)
      }
      cx.globalAlpha = 1
    }

    const proj = (dist: number) => {
      const r = (angle * Math.PI) / 180
      return [W / 2 - Math.sin(r) * dist, Math.cos(r) * dist] as const
    }
    const apply = () => {
      const t = `rotate(${angle.toFixed(3)}deg) translateY(${(g.cord * st).toFixed(2)}px)` // the stretch of the cord slides everything down the axis
      el.style.transform = t; beam.style.transform = t
    }
    const aim = (clientX: number) => {
      const m = Math.max(-1, Math.min(1, (clientX - W / 2) / (W / 2)))
      target = -m * MAX_SWING // rotating clockwise swings the bottom to the left, hence the minus
      lastInput = performance.now()
    }
    const onPointer = (e: PointerEvent) => aim(e.clientX)
    const onTouch = (e: TouchEvent) => { if (e.touches[0]) aim(e.touches[0].clientX) }
    const onResize = () => { g = geom(); relight(); sizeCanvas(); fluid?.resize(W, fluidH()); apply() }

    const tick = (now: number) => {
      const dt = Math.min(0.033, (now - prev) / 1000); prev = now
      // Nobody touching? Drift gently so the room never feels frozen (and mobile has motion without input).
      const idle = now - lastInput > 2500
      const t = idle ? Math.sin(now * 0.0006) * 16 + Math.sin(now * 0.00023) * 6 : target
      // Damped spring => pendulum overshoot and wobble.
      const acc = 26 * (t - angle) - 2.6 * vel
      vel += acc * dt; angle += vel * dt
      // A touch of elasticity: the cord stretches a little when the lamp is whipped around, then bounces back.
      const pull = Math.min(0.09, (Math.abs(vel) / 260) * 0.09 + Math.abs(vel) * 0.0002)
      stVel += (140 * (pull - st) - 7 * stVel) * dt; st += stVel * dt
      apply()
      // Smoke drifts slowly, so on phones every other frame is enough; the lamp itself still moves on every frame.
      const since = now - prevSmoke
      if (smoking && since > (phone ? 25 : 0)) { prevSmoke = now; stepSmoke(Math.min(0.05, Math.max(since / 1000, 0.001)), now) }
      raf = requestAnimationFrame(tick)
    }

    apply()
    window.addEventListener('resize', onResize)
    if (!reduce) {
      window.addEventListener('pointermove', onPointer, { passive: true })
      window.addEventListener('touchstart', onTouch, { passive: true })
      window.addEventListener('touchmove', onTouch, { passive: true })
      raf = requestAnimationFrame(tick)
    }
    return () => {
      live = false; window.clearTimeout(lightUp)
      cancelAnimationFrame(raf)
      fluid?.dispose()
      window.removeEventListener('resize', onResize); window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('touchstart', onTouch); window.removeEventListener('touchmove', onTouch)
    }
  }, [reduce])

  return (
    <div aria-hidden>
      {/* darkness and glow, turning with the lamp */}
      <div className="pointer-events-none fixed inset-0 z-[30] overflow-hidden">
        <div ref={light} className="absolute left-1/2 top-0 h-0 w-0" style={{ transformOrigin: '0 0', willChange: 'transform' }}><canvas ref={bitmap} className="absolute max-w-none" /></div>
      </div>

      <canvas ref={fluidCv} className="pointer-events-none fixed left-0 top-0 z-[34] w-full" style={{ height: 'min(100vh, 460px)' }} />
      <canvas ref={smoke} className="pointer-events-none fixed inset-0 z-[34] h-full w-full" />

      {/* the lamp */}
      <div ref={lamp} className="pointer-events-none fixed left-1/2 top-0 z-[35] w-0" style={{ transformOrigin: '0 0', willChange: 'transform' }}>
        <div className="absolute left-0 -top-6 -translate-x-1/2" style={{ width: 'calc(300px * var(--s))' }}>
          <div className="mx-auto w-px bg-gradient-to-b from-[#3a332b] to-[#8a7358]" style={{ height: 'calc(var(--cord) + 1.5rem)' }} />
          <LampSvg />
        </div>
      </div>
    </div>
  )
}

function LampSvg() {
  const rim = (x: number) => 78 + Math.sqrt(Math.max(0, 1 - (x / 112) ** 2)) * 22 // y of the shade's front rim at offset x from the centre
  return (
    <svg viewBox="0 0 240 110" className="block w-full overflow-visible">
      <defs>
        <linearGradient id="lp-brass" x1="0" x2="1"><stop offset="0" stopColor="#8a5a3a" /><stop offset=".45" stopColor="#ffd9b0" /><stop offset="1" stopColor="#7a4a2c" /></linearGradient>
        <linearGradient id="lp-body" x1="0" x2="1"><stop offset="0" stopColor="#050505" /><stop offset=".35" stopColor="#24201c" /><stop offset=".6" stopColor="#0c0b0a" /><stop offset="1" stopColor="#030303" /></linearGradient>
        <radialGradient id="lp-inner" cx=".5" cy=".42" r=".6"><stop offset="0" stopColor="#fffaf0" /><stop offset=".3" stopColor="#ffdcaa" /><stop offset=".7" stopColor="#f4a456" /><stop offset="1" stopColor="#9a4a1a" /></radialGradient>
        <radialGradient id="lp-bulb" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fffdf2" /><stop offset=".55" stopColor="#ffe3ad" /><stop offset="1" stopColor="#ffb867" /></radialGradient>
        <clipPath id="lp-lit"><path d="M8 78 A112 11 0 0 1 232 78 A112 22 0 0 1 8 78 Z" /></clipPath>
        <filter id="lp-blur" x="-50%" y="-100%" width="200%" height="300%"><feGaussianBlur stdDeviation="8" /></filter>
        <filter id="lp-blur-s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" /></filter>
      </defs>
      {/* light bleeding out of the rim */}
      <ellipse cx="120" cy="80" rx="112" ry="18" fill="#ffae55" opacity=".35" filter="url(#lp-blur)" />
      {/* glowing inside of the shade, with soft rays fanning out from the bulb */}
      <path d="M8 78 A112 11 0 0 1 232 78 A112 22 0 0 1 8 78 Z" fill="url(#lp-inner)" />
      <g clipPath="url(#lp-lit)">
      <g fill="#fff4dc" opacity=".2">
        {[[-104, -86], [-72, -54], [-38, -18], [16, 38], [58, 80], [92, 108]].map(([a, b]) => <path key={a} d={`M120 80 L${120 + a} ${rim(a)} L${120 + b} ${rim(b)} Z`} />)}
      </g>
      <g stroke="#fff0cf" strokeOpacity=".16" strokeWidth=".8">
        {[-96, -64, -28, 0, 30, 66, 98].map((x) => <line key={x} x1="120" y1="80" x2={120 + x} y2={rim(x)} />)}
      </g>
      </g>
      {/* socket */}
      <ellipse cx="120" cy="22" rx="16" ry="12" fill="#ffb878" opacity=".35" filter="url(#lp-blur-s)" />
      <rect x="111" y="0" width="18" height="20" rx="3" fill="url(#lp-brass)" />
      <rect x="107" y="18" width="26" height="12" rx="3" fill="url(#lp-brass)" opacity=".95" />
      {/* shade body: a wide, shallow cone; its lower edge domes up so we look into the lit interior */}
      <path d="M111 30 L129 30 L232 78 A112 11 0 0 0 8 78 Z" fill="url(#lp-body)" />
      <path d="M8 78 A112 22 0 0 0 232 78" fill="none" stroke="#ffdcae" strokeOpacity=".3" strokeWidth="1.2" />
      {/* bulb */}
      <ellipse cx="120" cy="86" rx="16" ry="14" fill="#ffd591" opacity=".6" filter="url(#lp-blur-s)" />
      <path d="M120 70 C112 72 110 84 115 91 C117 94 123 94 125 91 C130 84 128 72 120 70 Z" fill="url(#lp-bulb)" />
      <path d="M116 90 q2 -7 4 0 q2 -7 4 0" fill="none" stroke="#c7772d" strokeWidth="1" strokeLinecap="round" />
    </svg>
  )
}
