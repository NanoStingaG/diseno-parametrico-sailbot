import type { ReactNode } from 'react'
import type { AnalysisView } from '../core/view'
import { STATION_PTS } from '../core/view'
import { DEG, interp } from '../core/math'
import { appendageProfile, nacaSymmetric } from '../core/profile'

/** Marco de dibujo: rango del mundo (u, v), escala k (px/m) y origen (ox, oy) dentro del SVG. */
interface Frame {
  umin: number
  umax: number
  vmin: number
  vmax: number
  W: number
  H: number
  k: number
  pad: number
  padTop: number
  ox: number
  oy: number
}

function frameK(umin: number, umax: number, vmin: number, vmax: number, k: number, pad: number, padTop: number, ox = 0, oy = 0): Frame {
  return { umin, umax, vmin, vmax, k, pad, padTop, ox, oy, W: (umax - umin) * k + 2 * pad, H: (vmax - vmin) * k + padTop + pad }
}

function makeFrame(umin: number, umax: number, vmin: number, vmax: number, W: number, pad = 24): Frame {
  return frameK(umin, umax, vmin, vmax, (W - 2 * pad) / (umax - umin), pad, pad)
}

const sx = (f: Frame, u: number) => f.ox + f.pad + (u - f.umin) * f.k
const sy = (f: Frame, v: number) => f.oy + f.padTop + (f.vmax - v) * f.k
const pts = (f: Frame, p: [number, number][]) => p.map(([u, v]) => `${sx(f, u).toFixed(1)},${sy(f, v).toFixed(1)}`).join(' ')

const COLORS = {
  hull: '#3e4c59',
  hullFill: '#e4e7eb',
  deck: '#f5f7fa',
  water: '#2680c2',
  sail: '#c65d21',
  sailFill: '#fbe3d1',
  tail: '#e08a3c',
  force: '#d64545',
  hydro: '#2f8132',
  wind: '#7b61b0',
  apparent: '#b0559e',
  grid: '#cbd2d9',
}

function Arrow({ f, x, y, dx, dy, color, label, width = 2 }: { f: Frame; x: number; y: number; dx: number; dy: number; color: string; label?: string; width?: number }) {
  const x1 = sx(f, x)
  const y1 = sy(f, y)
  const x2 = sx(f, x + dx)
  const y2 = sy(f, y + dy)
  const len = Math.hypot(x2 - x1, y2 - y1)
  if (len < 2) return null
  const ux = (x2 - x1) / len
  const uy = (y2 - y1) / len
  const h = Math.min(9, len * 0.4)
  const p1 = [x2 - ux * h - uy * h * 0.45, y2 - uy * h + ux * h * 0.45]
  const p2 = [x2 - ux * h + uy * h * 0.45, y2 - uy * h - ux * h * 0.45]
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2 - ux * h * 0.6} y2={y2 - uy * h * 0.6} stroke={color} strokeWidth={width} />
      <polygon points={`${x2},${y2} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]}`} fill={color} />
      {label && (
        <text x={x2 + ux * 6} y={y2 + uy * 6 + 4} fontSize={11} fill={color} textAnchor={ux < -0.3 ? 'end' : 'start'} stroke="#fff" strokeWidth={3} paintOrder="stroke">
          {label}
        </text>
      )}
    </g>
  )
}

function Dot({ f, x, y, color, label }: { f: Frame; x: number; y: number; color: string; label: string }) {
  return (
    <g>
      <circle cx={sx(f, x)} cy={sy(f, y)} r={4} fill="#fff" stroke={color} strokeWidth={2} />
      <text x={sx(f, x) + 6} y={sy(f, y) - 6} fontSize={11} fill={color} stroke="#fff" strokeWidth={3} paintOrder="stroke">
        {label}
      </text>
    </g>
  )
}

function Svg({ f, title, children }: { f: Frame; title: string; children: ReactNode }) {
  return (
    <figure className="view">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${f.W} ${f.H}`} width="100%" role="img" aria-label={title}>
        {children}
      </svg>
    </figure>
  )
}

/** Título de un cuadrante dentro del SVG conjunto. */
function Caption({ f, title, sub }: { f: Frame; title: string; sub?: string }) {
  return (
    <g>
      <text x={f.ox + 8} y={f.oy + 14} fontSize={12} fontWeight={600} fill="#334e68">
        {title}
      </text>
      {sub && (
        <text x={f.ox + 8} y={f.oy + 28} fontSize={10.5} fill="#627d98">
          {sub}
        </text>
      )}
    </g>
  )
}

function Water({ f, h }: { f: Frame; h: number }) {
  const y = Math.max(f.oy, Math.min(f.oy + f.H, sy(f, h)))
  return (
    <g>
      <rect x={f.ox} y={y} width={f.W} height={f.oy + f.H - y} fill="#d9ecfa" opacity={0.6} />
      <line x1={f.ox} y1={y} x2={f.ox + f.W} y2={y} stroke={COLORS.water} strokeWidth={1.5} />
    </g>
  )
}

export interface MassDot {
  name: string
  mass: number
  x: number
  y: number
  z: number
  auto?: boolean
}

/** Puntos de masa con área proporcional al peso, y el CG total. u, v: coordenadas en la vista. */
function MassDots({ f, items, uv, G }: { f: Frame; items: MassDot[]; uv: (m: { x: number; y: number; z: number }) => [number, number]; G: [number, number] }) {
  const mMax = Math.max(...items.map((m) => m.mass), 1e-6)
  // etiquetas sin solaparse: se colocan por orden de masa, a la derecha o a la izquierda; si no caben, sólo queda el punto (con su tooltip)
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [{ x0: sx(f, G[0]) - 9, x1: sx(f, G[0]) + 30, y0: sy(f, G[1]) - 20, y1: sy(f, G[1]) + 8 }]
  const order = items.map((_, i) => i).sort((a, b) => items[b].mass - items[a].mass)
  const labels = new Map<number, { x: number; y: number; anchor: 'start' | 'end' }>()
  for (const i of order) {
    const m = items[i]
    const [u, v] = uv(m)
    const r = 3 + 11 * Math.sqrt(Math.max(m.mass, 0) / mMax)
    const w = (m.name.length + 6) * 5.6
    const cx = sx(f, u)
    const cy = sy(f, v)
    for (const side of [1, -1] as const) {
      const box = side > 0 ? { x0: cx + r + 2, x1: cx + r + 2 + w } : { x0: cx - r - 2 - w, x1: cx - r - 2 }
      const b = { ...box, y0: cy - 6, y1: cy + 6 }
      if (b.x0 < f.ox || b.x1 > f.ox + f.W) continue
      if (placed.some((p) => p.x0 < b.x1 && b.x0 < p.x1 && p.y0 < b.y1 && b.y0 < p.y1)) continue
      placed.push(b)
      labels.set(i, { x: side > 0 ? box.x0 : box.x1, y: cy + 3, anchor: side > 0 ? 'start' : 'end' })
      break
    }
  }
  return (
    <g>
      {order
        .slice()
        .reverse()
        .map((i) => {
          const m = items[i]
          const [u, v] = uv(m)
          const r = 3 + 11 * Math.sqrt(Math.max(m.mass, 0) / mMax)
          const l = labels.get(i)
          return (
            <g key={i}>
              <circle cx={sx(f, u)} cy={sy(f, v)} r={r} fill={m.auto ? '#f47230' : '#257de0'} fillOpacity={0.3} stroke={m.auto ? '#c65d21' : '#1757ac'} strokeWidth={1.2}>
                <title>{`${m.name}: ${m.mass.toFixed(2)} kg (x ${m.x.toFixed(2)}, y ${m.y.toFixed(2)}, z ${m.z.toFixed(2)} m)`}</title>
              </circle>
              {l && (
                <text x={l.x} y={l.y} fontSize={10} fill="#334e68" textAnchor={l.anchor} stroke="#fff" strokeWidth={3} paintOrder="stroke">
                  {m.name} · {m.mass.toFixed(2)}
                </text>
              )}
            </g>
          )
        })}
      <g>
        <circle cx={sx(f, G[0])} cy={sy(f, G[1])} r={7} fill="#fff" stroke="#102a43" strokeWidth={2} />
        <path d={`M${sx(f, G[0]) - 7},${sy(f, G[1])} h14 M${sx(f, G[0])},${sy(f, G[1]) - 7} v14`} stroke="#102a43" strokeWidth={1.5} />
        <text x={sx(f, G[0]) + 9} y={sy(f, G[1]) - 8} fontSize={11} fontWeight={600} fill="#102a43">
          CG
        </text>
      </g>
    </g>
  )
}

/** Escala de fuerzas común (m de dibujo por N). */
function forceScale(v: AnalysisView, worldSize: number) {
  const c = v.condition
  const m = Math.max(Math.hypot(c.sail.Fx, c.sail.Fy), Math.abs(c.side.F), Math.abs(c.drive), 1e-6)
  return (0.3 * worldSize) / m
}

// ---------------------------------------------------------------------------------------
// Extensiones de cada vista (en m), para que las cuatro compartan escala y se alineen.

function sailRadius(v: AnalysisView) {
  const d = v.design
  return Math.max(d.tail.arm + 0.75 * d.tail.chord, (1 - d.sail.pivot) * d.sail.rootChord)
}

function planExtent(v: AnalysisView) {
  const d = v.design
  const xMin = Math.min(v.loa.xMinRot, v.loa.xMin, 0) - 0.2
  const xMax = Math.max(v.loa.xMaxRot, v.loa.xMax, d.hull.L) + 0.45
  const yMax = Math.max(d.ama.y + Math.max(...v.hulls[2].B) / 2, sailRadius(v)) + 0.15
  return { xMin, xMax, yMax }
}

function profileExtent(v: AnalysisView) {
  const d = v.design
  const zTop = v.sailDeckZ + d.sail.gap + Math.max(d.sail.height, d.tail.height + d.tail.span) + 0.08
  const zBot = Math.min(v.keel.tipZ, v.rudder.tipZ) - (v.bulb.enabled ? v.bulb.diameter : 0) - 0.06
  return { zTop, zBot }
}

function heelTransform(phi: number) {
  const cp = Math.cos(phi)
  const sp = Math.sin(phi)
  return (y: number, z: number): [number, number] => [y * cp + z * sp, -y * sp + z * cp]
}

function heeledWaterline(v: AnalysisView) {
  const curve = v.stability.curve
  return interp(
    curve.map((p) => p.phi),
    curve.map((p) => p.h),
    Math.abs(v.condition.phi) / DEG,
  )
}

function sectionExtent(v: AnalysisView) {
  const d = v.design
  const T = heelTransform(v.condition.phi)
  const p: [number, number][] = []
  for (const hv of v.hulls) for (let i = 0; i < hv.section.length; i += 2) p.push(T(hv.section[i], hv.section[i + 1]))
  const deck = v.sailDeckZ + d.sail.gap
  p.push(T(0, deck + d.sail.height), T(0, v.keel.tipZ - (v.bulb.enabled ? v.bulb.diameter : 0)))
  const ys = p.map((q) => q[0])
  const zs = p.map((q) => q[1])
  return { yMin: Math.min(...ys) - 0.15, yMax: Math.max(...ys) + 0.15, zMin: Math.min(...zs) - 0.06, zMax: Math.max(...zs) + 0.08 }
}

// ---------------------------------------------------------------------------------------
// Contenido de cada vista, dibujado en un marco dado.

function PlanBody({ f, v, masses }: { f: Frame; v: AnalysisView; masses?: MassDot[] }) {
  const d = v.design
  const c = v.condition
  const P = (x: number, y: number): [number, number] => [x, -y]
  const hullPoly = (h: AnalysisView['hulls'][number]) => {
    const top = h.xs.map((x, i) => P(x, h.yc - h.B[i] / 2))
    const bot = h.xs.map((x, i) => P(x, h.yc + h.B[i] / 2)).reverse()
    return pts(f, [...top, ...bot])
  }
  // vela: perfil de la cuerda inferior girado
  const prof = d.sailProfile ?? nacaSymmetric(d.sail.thickness, 30)
  const ca = c.sail.chordAngle
  const cr = d.sail.rootChord
  const wing = prof.map((p): [number, number] => {
    const xs = (p.x - d.sail.pivot) * cr
    const ys = p.y * cr
    return P(d.sail.x + xs * Math.cos(ca) - ys * Math.sin(ca), xs * Math.sin(ca) + ys * Math.cos(ca))
  })
  const ta = ca - (Number.isFinite(c.tail) ? c.tail : d.tail.angle) * DEG
  const tailC = d.tail.chord
  const tailPivot = [d.sail.x + d.tail.arm * Math.cos(ca), d.tail.arm * Math.sin(ca)]
  const tailPts = nacaSymmetric(d.tail.thickness, 16).map((p): [number, number] => {
    const xs = (p.x - 0.25) * tailC
    const ys = p.y * tailC
    return P(tailPivot[0] + xs * Math.cos(ta) - ys * Math.sin(ta), tailPivot[1] + xs * Math.sin(ta) + ys * Math.cos(ta))
  })
  // secciones de quilla y timón en la raíz (bajo el casco, a trazos)
  const rootSections = (['keel', 'rudder'] as const).map((w) => {
    const g = v[w]
    return appendageProfile(d[w], 30).map((p): [number, number] => P(g.rootX + (0.25 - p.x) * g.rootChord, p.y * g.rootChord))
  })
  const k = forceScale(v, f.umax - f.umin)
  const beamXs = [d.ama.x - d.ama.L * 0.25, d.ama.x + d.ama.L * 0.25]
  // viento real y aparente: flechas que llegan a un punto junto a la esquina de proa y babor
  const windLen = 0.4
  const wind = (ang: number, x0: number, y0: number, color: string, label: string) => (
    <Arrow f={f} x={x0 + windLen * Math.cos(ang)} y={y0 + windLen * Math.sin(ang)} dx={-windLen * Math.cos(ang)} dy={-windLen * Math.sin(ang)} color={color} label={label} width={1.6} />
  )
  const hx = f.umin + 0.5
  return (
    <g>
      <circle cx={sx(f, d.sail.x)} cy={sy(f, 0)} r={sailRadius(v) * f.k} fill="none" stroke={COLORS.grid} strokeDasharray="2 4" />
      {beamXs.map((bx, i) => (
        <line key={i} x1={sx(f, bx)} y1={sy(f, d.ama.y)} x2={sx(f, bx)} y2={sy(f, -d.ama.y)} stroke={COLORS.hull} strokeWidth={4} strokeLinecap="round" opacity={0.6} />
      ))}
      {v.hulls.map((h) => (
        <polygon key={h.name} points={hullPoly(h)} fill={COLORS.hullFill} stroke={COLORS.hull} strokeWidth={1.5} />
      ))}
      {rootSections.map((sec, i) => (
        <polygon key={i} points={pts(f, sec)} fill="none" stroke={COLORS.hull} strokeWidth={1} strokeDasharray="3 2" />
      ))}
      <polygon points={pts(f, wing)} fill={COLORS.sailFill} stroke={COLORS.sail} strokeWidth={1.5} />
      <line x1={sx(f, d.sail.x)} y1={sy(f, 0)} x2={sx(f, tailPivot[0])} y2={sy(f, -tailPivot[1])} stroke={COLORS.sail} strokeWidth={1.5} />
      <polygon points={pts(f, tailPts)} fill={COLORS.sailFill} stroke={COLORS.tail} strokeWidth={1.5} />
      <circle cx={sx(f, d.sail.x)} cy={sy(f, 0)} r={3} fill={COLORS.sail} />
      {masses ? (
        <MassDots f={f} items={masses} uv={(m) => [m.x, -m.y]} G={[v.G.x, -v.G.y]} />
      ) : (
        <>
          <Arrow f={f} x={c.xCE} y={0} dx={c.sail.Fx * k} dy={-c.sail.Fy * k} color={COLORS.force} label={`Vela ${Math.hypot(c.sail.Fx, c.sail.Fy).toFixed(2)} N`} />
          <Arrow f={f} x={c.xCE} y={0} dx={c.drive * k} dy={0} color={COLORS.force} width={1} label={`Propulsión ${c.drive.toFixed(2)} N`} />
          <Arrow f={f} x={c.side.xCLR} y={0} dx={0} dy={c.side.F * k} color={COLORS.hydro} label={`Agua ${c.side.F.toFixed(2)} N`} />
          {wind(d.env.twa * DEG, hx, f.vmax - 0.5, COLORS.wind, 'Viento real')}
          {wind(c.awa * DEG, hx + 0.6, f.vmax - 0.5, COLORS.apparent, 'Aparente')}
          <Dot f={f} x={v.G.x} y={-v.G.y} color={COLORS.hull} label="G" />
        </>
      )}
    </g>
  )
}

function SectionBody({ f, v }: { f: Frame; v: AnalysisView }) {
  const d = v.design
  const c = v.condition
  const phi = c.phi
  const cp = Math.cos(phi)
  const sp = Math.sin(phi)
  const T = heelTransform(phi)
  const curve = v.stability.curve
  const h = heeledWaterline(v)
  const sections = v.hulls.map((hv) => {
    const p: [number, number][] = []
    for (let i = 0; i < hv.section.length; i += 2) p.push(T(hv.section[i], hv.section[i + 1]))
    return pts(f, p)
  })
  const keelT = v.keel.tcRoot * v.keel.rootChord
  const keelPoly = pts(f, [T(-keelT / 2, v.keel.rootZ), T(keelT / 2, v.keel.rootZ), T(keelT / 2, v.keel.tipZ), T(-keelT / 2, v.keel.tipZ)])
  const deck = v.sailDeckZ + d.sail.gap
  const sw = Math.max(0.02, d.sail.thickness * d.sail.rootChord)
  const sailPoly = pts(f, [T(-sw / 2, deck), T(sw / 2, deck), T(sw / 2, deck + d.sail.height), T(-sw / 2, deck + d.sail.height)])
  const k = forceScale(v, f.umax - f.umin)
  const ce = T(0, c.zCE)
  const clr = T(0, c.side.zCLR)
  const G = T(v.G.y, v.G.z)
  const gz = (Math.sign(phi) || 1) * interp(curve.map((p) => p.phi), curve.map((p) => p.GZ), Math.abs(phi) / DEG)
  const beam = d.ama.y
  const beamZ = v.hulls[0].deckZ[Math.floor(v.hulls[0].deckZ.length / 2)]
  const bulb = v.bulb.enabled ? T(0, v.bulb.z) : null
  return (
    <g>
      <Water f={f} h={h} />
      <polyline points={pts(f, [T(-beam, beamZ), T(beam, beamZ)])} stroke={COLORS.hull} strokeWidth={4} opacity={0.6} fill="none" />
      {sections.map((s, i) => (
        <polygon key={i} points={s} fill={COLORS.hullFill} stroke={COLORS.hull} strokeWidth={1.5} />
      ))}
      <polygon points={keelPoly} fill={COLORS.hullFill} stroke={COLORS.hull} />
      {bulb && <circle cx={sx(f, bulb[0])} cy={sy(f, bulb[1])} r={(v.bulb.diameter / 2) * f.k} fill={COLORS.hullFill} stroke={COLORS.hull} />}
      <polygon points={sailPoly} fill={COLORS.sailFill} stroke={COLORS.sail} />
      <Arrow f={f} x={ce[0]} y={ce[1]} dx={c.sail.Fy * k * cp} dy={-c.sail.Fy * k * sp} color={COLORS.force} label="F lateral vela" />
      <Arrow f={f} x={clr[0]} y={clr[1]} dx={-c.side.F * k * cp} dy={c.side.F * k * sp} color={COLORS.hydro} label="F lateral agua" />
      <Dot f={f} x={G[0]} y={G[1]} color={COLORS.hull} label="G" />
      <Dot f={f} x={G[0] + gz} y={Math.min(h - 0.03, G[1])} color={COLORS.water} label="B" />
    </g>
  )
}

function ProfileBody({ f, v, masses }: { f: Frame; v: AnalysisView; masses?: MassDot[] }) {
  const d = v.design
  const c = v.condition
  const main = v.hulls[0]
  const ama = v.hulls[2]
  const outline = (hv: AnalysisView['hulls'][number]) => pts(f, [...hv.xs.map((x, i): [number, number] => [x, hv.keelZ[i]]), ...hv.xs.map((x, i): [number, number] => [x, hv.deckZ[i]]).reverse()])
  // contorno de la planta: bordes de ataque de la raíz a la punta (pasando por el quiebro) y de salida de vuelta
  const foil = (g: AnalysisView['keel']) =>
    pts(f, [
      ...g.stations.map((st): [number, number] => [st.xqc + 0.25 * st.chord, st.z]),
      ...g.stations.map((st): [number, number] => [st.xqc - 0.75 * st.chord, st.z]).reverse(),
    ])
  const deck = v.sailDeckZ + d.sail.gap
  const s = d.sail
  const leR = s.x + s.pivot * s.rootChord
  const teR = leR - s.rootChord
  const leT = s.x + s.pivot * s.rootChord - s.height * Math.tan(s.sweep * DEG) - s.pivot * (s.rootChord - s.tipChord)
  const teT = leT - s.tipChord
  const sail = pts(f, [
    [leR, deck],
    [teR, deck],
    [teT, deck + s.height],
    [leT, deck + s.height],
  ])
  const t = d.tail
  const tl = s.x - t.arm + 0.25 * t.chord
  const tail = pts(f, [
    [tl, deck + t.height],
    [tl - t.chord, deck + t.height],
    [tl - t.chord, deck + t.height + t.span],
    [tl, deck + t.height + t.span],
  ])
  return (
    <g>
      <Water f={f} h={v.upright.h} />
      <polygon points={outline(ama)} fill="none" stroke={COLORS.hull} strokeDasharray="5 3" />
      <polygon points={outline(main)} fill={COLORS.hullFill} stroke={COLORS.hull} strokeWidth={1.5} />
      <polygon points={foil(v.keel)} fill={COLORS.hullFill} stroke={COLORS.hull} />
      <polygon points={foil(v.rudder)} fill={COLORS.hullFill} stroke={COLORS.hull} />
      {v.bulb.enabled && <ellipse cx={sx(f, v.bulb.x)} cy={sy(f, v.bulb.z)} rx={(v.bulb.length / 2) * f.k} ry={(v.bulb.diameter / 2) * f.k} fill={COLORS.hullFill} stroke={COLORS.hull} />}
      <polygon points={sail} fill={COLORS.sailFill} stroke={COLORS.sail} strokeWidth={1.5} />
      <line x1={sx(f, s.x)} y1={sy(f, deck + t.height + t.span / 2)} x2={sx(f, tl - t.chord / 2)} y2={sy(f, deck + t.height + t.span / 2)} stroke={COLORS.sail} />
      <polygon points={tail} fill={COLORS.sailFill} stroke={COLORS.tail} />
      <line x1={sx(f, s.x)} y1={sy(f, v.sailDeckZ)} x2={sx(f, s.x)} y2={sy(f, deck + s.height)} stroke={COLORS.sail} strokeDasharray="3 3" />
      {masses ? (
        <MassDots f={f} items={masses} uv={(m) => [m.x, m.z]} G={[v.G.x, v.G.z]} />
      ) : (
        <>
          <Dot f={f} x={s.x} y={c.zCE} color={COLORS.force} label="CE" />
          <Dot f={f} x={c.side.xCLR} y={c.side.zCLR} color={COLORS.hydro} label="CLR" />
          <Dot f={f} x={v.G.x} y={v.G.z} color={COLORS.hull} label="G" />
        </>
      )}
    </g>
  )
}

const maxDraft = (v: AnalysisView) => v.upright.h - Math.min(v.keel.tipZ - (v.bulb.enabled ? v.bulb.diameter / 2 : 0), v.rudder.tipZ)

// ---------------------------------------------------------------------------------------
// Perspectiva: proyección axonométrica con orden de pintor y el plano del agua entre la
// parte sumergida y la emergida.

type V3 = [number, number, number]
interface Face {
  p: V3[]
  fill: string
  line?: number
}

function hexRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function shade(h: string, s: number) {
  const [r, g, b] = hexRgb(h)
  const f = (x: number) => Math.max(0, Math.min(255, Math.round(x * s)))
  return `rgb(${f(r)},${f(g)},${f(b)})`
}

/** Recorta un polígono 3D con el semiespacio sign·(z − h) ≤ 0. */
function clipZ(p: V3[], h: number, sign: 1 | -1): V3[] {
  const out: V3[] = []
  const n = p.length
  if (n === 2) {
    const s0 = sign * (p[0][2] - h)
    const s1 = sign * (p[1][2] - h)
    if (s0 <= 0 && s1 <= 0) return p
    if (s0 > 0 && s1 > 0) return []
    const t = s0 / (s0 - s1)
    const m: V3 = [p[0][0] + t * (p[1][0] - p[0][0]), p[0][1] + t * (p[1][1] - p[0][1]), h]
    return s0 <= 0 ? [p[0], m] : [m, p[1]]
  }
  for (let i = 0; i < n; i++) {
    const a = p[i]
    const b = p[(i + 1) % n]
    const sa = sign * (a[2] - h)
    const sb = sign * (b[2] - h)
    if (sa <= 0) out.push(a)
    if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
      const t = sa / (sa - sb)
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), h])
    }
  }
  return out
}

function PerspectiveBody({ v, ox, oy, W, H, top }: { v: AnalysisView; ox: number; oy: number; W: number; H: number; top: number }) {
  const d = v.design
  const c = v.condition
  const phi = c.phi
  const cp = Math.cos(phi)
  const sp = Math.sin(phi)
  // ejes del barco (x proa, y estribor, z arriba) → tierra con escora
  const E = (x: number, y: number, z: number): V3 => [x, y * cp + z * sp, -y * sp + z * cp]
  const hW = heeledWaterline(v)
  const faces: Face[] = []
  const quad = (a: V3, b: V3, cc: V3, dd: V3, fill: string) => faces.push({ p: [a, b, cc, dd], fill })
  // cascos
  for (const hv of v.hulls) {
    const S = hv.stations
    const n = S.length
    const M = STATION_PTS
    const P = (i: number, j: number) => E(hv.stationXs[i], S[i][2 * j], S[i][2 * j + 1])
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < M - 1; j++) quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), COLORS.hullFill)
      quad(P(i, 0), P(i, M - 1), P(i + 1, M - 1), P(i + 1, 0), COLORS.deck)
    }
    faces.push({ p: Array.from({ length: M }, (_, j) => P(0, j)), fill: COLORS.hullFill })
    // líneas de cubierta y de quilla
    for (let i = 0; i < n - 1; i++) {
      faces.push({ p: [P(i, 0), P(i + 1, 0)], fill: COLORS.hull, line: 1.2 })
      faces.push({ p: [P(i, M - 1), P(i + 1, M - 1)], fill: COLORS.hull, line: 1.2 })
      faces.push({ p: [P(i, (M - 1) / 2), P(i + 1, (M - 1) / 2)], fill: '#7b8794', line: 0.8 })
    }
  }
  // brazos
  const beamZ = v.hulls[0].deckZ[Math.floor(v.hulls[0].deckZ.length / 2)]
  for (const bx of [d.ama.x - d.ama.L * 0.25, d.ama.x + d.ama.L * 0.25]) {
    const NB = 10
    for (let i = 0; i < NB; i++) {
      const y0 = -d.ama.y + (2 * d.ama.y * i) / NB
      const y1 = -d.ama.y + (2 * d.ama.y * (i + 1)) / NB
      faces.push({ p: [E(bx, y0, beamZ), E(bx, y1, beamZ)], fill: '#52606d', line: 3.5 })
    }
  }
  // quilla y timón como placas
  for (const g of [v.keel, v.rudder]) {
    const NS = 4
    for (let k = 0; k + 1 < g.stations.length; k++) {
      const p = g.stations[k]
      const q = g.stations[k + 1]
      for (let i = 0; i < NS; i++) {
        const a = i / NS
        const b = (i + 1) / NS
        const at = (s: number, fr: number): V3 => {
          const x = p.xqc + s * (q.xqc - p.xqc)
          const ch = p.chord + s * (q.chord - p.chord)
          return E(x + (0.25 - fr) * ch, 0, p.z + s * (q.z - p.z))
        }
        quad(at(a, 0), at(a, 1), at(b, 1), at(b, 0), COLORS.hullFill)
      }
    }
  }
  // bulbo: elipsoide
  if (v.bulb.enabled) {
    const NA = 8
    const NC = 10
    const R = v.bulb.diameter / 2
    const ring = (i: number, j: number): V3 => {
      const t = -1 + (2 * i) / NA
      const r = R * Math.sqrt(Math.max(0, 1 - t * t))
      const a = (2 * Math.PI * j) / NC
      return E(v.bulb.x + t * (v.bulb.length / 2), r * Math.cos(a), v.bulb.z + r * Math.sin(a))
    }
    for (let i = 0; i < NA; i++) for (let j = 0; j < NC; j++) quad(ring(i, j), ring(i, j + 1), ring(i + 1, j + 1), ring(i + 1, j), COLORS.hullFill)
  }
  // vela y cola
  const s = d.sail
  const deck = v.sailDeckZ + s.gap
  const ca = c.sail.chordAngle
  const ec = [Math.cos(ca), Math.sin(ca)]
  const en = [-Math.sin(ca), Math.cos(ca)]
  let prof = d.sailProfile ?? nacaSymmetric(s.thickness, 14)
  if (prof.length > 48) {
    const st = Math.ceil(prof.length / 40)
    prof = prof.filter((_, i) => i % st === 0 || i === prof.length - 1)
  }
  const sweepDx = s.height * Math.tan(s.sweep * DEG) + s.pivot * (s.rootChord - s.tipChord)
  const sailSec = (fr: number): V3[] => {
    const ch = s.rootChord + fr * (s.tipChord - s.rootChord)
    const lead = s.pivot * s.rootChord - fr * sweepDx
    const z = deck + fr * s.height
    return prof.map((p) => {
      const al = -lead + p.x * ch
      const of = p.y * ch
      return E(s.x + al * ec[0] + of * en[0], al * ec[1] + of * en[1], z)
    })
  }
  const loft = (secs: V3[][], fill: string) => {
    for (let a = 0; a < secs.length - 1; a++) {
      const A = secs[a]
      const B = secs[a + 1]
      for (let j = 0; j < A.length - 1; j++) quad(A[j], A[j + 1], B[j + 1], B[j], fill)
    }
    faces.push({ p: secs[secs.length - 1], fill })
  }
  loft(
    Array.from({ length: 7 }, (_, i) => sailSec(i / 6)),
    COLORS.sailFill,
  )
  const t = d.tail
  const ta = ca - (Number.isFinite(c.tail) ? c.tail : t.angle) * DEG
  const tp = [s.x + t.arm * ec[0], t.arm * ec[1]]
  const tprof = nacaSymmetric(t.thickness, 8)
  const tailSec = (fr: number): V3[] =>
    tprof.map((p) => {
      const al = (p.x - 0.25) * t.chord
      const of = p.y * t.chord
      return E(tp[0] + al * Math.cos(ta) - of * Math.sin(ta), tp[1] + al * Math.sin(ta) + of * Math.cos(ta), deck + t.height + fr * t.span)
    })
  loft([tailSec(0), tailSec(0.5), tailSec(1)], '#f9d3b4')
  const boomZ = deck + t.height + t.span / 2
  for (let i = 0; i < 4; i++) {
    const a = i / 4
    const b = (i + 1) / 4
    faces.push({ p: [E(s.x + a * (tp[0] - s.x), a * tp[1], boomZ), E(s.x + b * (tp[0] - s.x), b * tp[1], boomZ)], fill: COLORS.sail, line: 1.5 })
  }
  // cámara: desde popa, estribor y arriba (ejes a derechas: Y' = −y)
  const cam: V3 = (() => {
    const q: V3 = [-0.62, -0.66, 0.42]
    const n = Math.hypot(...q)
    return [q[0] / n, q[1] / n, q[2] / n]
  })()
  const right: V3 = (() => {
    // f × up con f = −cam, up = z
    const r: V3 = [-cam[1], cam[0], 0]
    const n = Math.hypot(...r)
    return [r[0] / n, r[1] / n, 0]
  })()
  const up: V3 = [right[1] * -cam[2] - 0, 0 - right[0] * -cam[2], right[0] * -cam[1] - right[1] * -cam[0]]
  const R = (p: V3): V3 => [p[0], -p[1], p[2]]
  const proj = (p: V3) => {
    const q = R(p)
    return [q[0] * right[0] + q[1] * right[1] + q[2] * right[2], q[0] * up[0] + q[1] * up[1] + q[2] * up[2], q[0] * cam[0] + q[1] * cam[1] + q[2] * cam[2]]
  }
  const light: V3 = (() => {
    const q: V3 = [cam[0] + 0.3, cam[1] + 0.2, cam[2] + 0.9]
    const n = Math.hypot(...q)
    return [q[0] / n, q[1] / n, q[2] / n]
  })()
  const shadeOf = (p: V3[]) => {
    // normal de Newell en ejes a derechas
    let nx = 0
    let ny = 0
    let nz = 0
    for (let i = 0; i < p.length; i++) {
      const a = R(p[i])
      const b = R(p[(i + 1) % p.length])
      nx += (a[1] - b[1]) * (a[2] + b[2])
      ny += (a[2] - b[2]) * (a[0] + b[0])
      nz += (a[0] - b[0]) * (a[1] + b[1])
    }
    const n = Math.hypot(nx, ny, nz) || 1
    return 0.68 + 0.36 * Math.abs((nx * light[0] + ny * light[1] + nz * light[2]) / n)
  }
  // agua
  const xs0 = Math.min(...v.hulls.map((h) => h.x0)) - 0.25
  const xs1 = Math.max(...v.hulls.map((h) => h.x0 + h.L)) + 0.25
  const yw = d.ama.y + Math.max(...v.hulls[2].B) / 2 + 0.3
  const waterPoly: V3[] = [
    [xs0, -yw, hW],
    [xs1, -yw, hW],
    [xs1, yw, hW],
    [xs0, yw, hW],
  ]
  type Item = { uv: number[][]; depth: number; fill: string; line?: number }
  const below: Item[] = []
  const above: Item[] = []
  const all: number[][] = []
  for (const fc of faces) {
    for (const [sign, list] of [
      [1, below],
      [-1, above],
    ] as const) {
      const part = clipZ(fc.p, hW, sign)
      if (part.length < (fc.line ? 2 : 3)) continue
      const uv = part.map(proj)
      const depth = uv.reduce((a, q) => a + q[2], 0) / uv.length
      list.push({ uv, depth, fill: fc.line ? fc.fill : shade(fc.fill, shadeOf(fc.p)), line: fc.line })
      all.push(...uv)
    }
  }
  const wuv = waterPoly.map(proj)
  const u0 = Math.min(...all.map((q) => q[0]))
  const u1 = Math.max(...all.map((q) => q[0]))
  const v0 = Math.min(...all.map((q) => q[1]))
  const v1 = Math.max(...all.map((q) => q[1]))
  const padX = 10
  const k = Math.min((W - 2 * padX) / (u1 - u0 || 1), (H - top - 8) / (v1 - v0 || 1))
  const cx = ox + W / 2 - ((u0 + u1) / 2) * k
  const cy = oy + top + (H - top - 8) / 2 + ((v0 + v1) / 2) * k
  const str = (uv: number[][]) => uv.map((q) => `${(cx + q[0] * k).toFixed(1)},${(cy - q[1] * k).toFixed(1)}`).join(' ')
  const draw = (list: Item[]) =>
    list
      .sort((a, b) => a.depth - b.depth)
      .map((it, i) =>
        it.line ? (
          <polyline key={i} points={str(it.uv)} stroke={it.fill} strokeWidth={it.line} fill="none" strokeLinecap="round" />
        ) : (
          <polygon key={i} points={str(it.uv)} fill={it.fill} stroke={it.fill} strokeWidth={0.6} strokeLinejoin="round" />
        ),
      )
  const clipId = 'persp-clip'
  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <rect x={ox} y={oy + top - 4} width={W} height={H - top + 4} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {draw(below)}
        <polygon points={str(wuv)} fill="#7fb6e3" fillOpacity={0.45} stroke={COLORS.water} strokeWidth={1} />
        {draw(above)}
      </g>
    </g>
  )
}

// ---------------------------------------------------------------------------------------

/**
 * Las cuatro vistas del barco en proyección europea (primer diedro), a la misma escala:
 * perfil (alzado, visto desde estribor) arriba a la izquierda, vista desde popa a su derecha,
 * planta debajo del perfil y la perspectiva en el hueco restante.
 */
export function BoatViews({ v }: { v: AnalysisView }) {
  const d = v.design
  const c = v.condition
  const pe = planExtent(v)
  const pr = profileExtent(v)
  const se = sectionExtent(v)
  const zMin = Math.min(pr.zBot, se.zMin)
  const zMax = Math.max(pr.zTop, se.zMax)
  const X = pe.xMax - pe.xMin
  const Ys = se.yMax - se.yMin
  const W = 1000
  const pad = 10
  const padTop = 34
  const k = (W - 4 * pad) / (X + Ys)
  const fProfile = frameK(pe.xMin, pe.xMax, zMin, zMax, k, pad, padTop, 0, 0)
  const fSection = frameK(se.yMin, se.yMax, zMin, zMax, k, pad, padTop, fProfile.W, 0)
  const fPlan = frameK(pe.xMin, pe.xMax, -pe.yMax, pe.yMax, k, pad, padTop, 0, fProfile.H)
  const H = fProfile.H + fPlan.H
  const grid = '#d9e2ec'
  return (
    <figure className="view views4">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Vistas del barco en proyección europea">
        <ProfileBody f={fProfile} v={v} />
        <SectionBody f={fSection} v={v} />
        <PlanBody f={fPlan} v={v} />
        <PerspectiveBody v={v} ox={fSection.ox} oy={fPlan.oy} W={fSection.W} H={fPlan.H} top={padTop} />
        <line x1={fSection.ox} y1={0} x2={fSection.ox} y2={H} stroke={grid} />
        <line x1={0} y1={fPlan.oy} x2={W} y2={fPlan.oy} stroke={grid} />
        <Caption f={fProfile} title="Perfil, visto desde estribor (vela a crujía)" sub={`Eslora total ${v.loa.aligned.toFixed(2)} m · calado máximo ${maxDraft(v).toFixed(2)} m`} />
        <Caption f={fSection} title={`Desde popa, escora ${(c.phi / DEG).toFixed(1)}°`} sub={`M escorante ${c.heelMoment.toFixed(2)} · adrizante ${c.righting.toFixed(2)} N·m`} />
        <Caption f={fPlan} title="Planta (estribor abajo)" sub={`Vela orientada a ${c.alpha.toFixed(1)}° del viento aparente; TWA ${d.env.twa.toFixed(0)}°`} />
        <Caption f={{ ...fSection, oy: fPlan.oy }} title="Perspectiva" sub="Desde popa y estribor, con la escora de equilibrio" />
      </svg>
    </figure>
  )
}

/** Vista en planta (proa a la derecha, estribor abajo), suelta. */
export function PlanView({ v, masses }: { v: AnalysisView; masses?: MassDot[] }) {
  const pe = planExtent(v)
  const f = makeFrame(pe.xMin, pe.xMax, -pe.yMax, pe.yMax, 560)
  return (
    <Svg f={f} title={masses ? 'Planta: partidas de peso (proa a la derecha, estribor abajo)' : 'Planta (proa a la derecha, estribor abajo)'}>
      <PlanBody f={f} v={v} masses={masses} />
    </Svg>
  )
}

/** Perfil (proa a la derecha), suelto. */
export function ProfileView({ v, masses }: { v: AnalysisView; masses?: MassDot[] }) {
  const pe = planExtent(v)
  const pr = profileExtent(v)
  const f = makeFrame(pe.xMin, pe.xMax, pr.zBot, pr.zTop, 560)
  return (
    <Svg f={f} title={masses ? 'Perfil: partidas de peso, área de cada punto proporcional a su masa (kg)' : 'Perfil (proa a la derecha), vela alineada a crujía'}>
      <ProfileBody f={f} v={v} masses={masses} />
    </Svg>
  )
}

/** Vista desde popa con escora (estribor a la derecha), suelta. */
export function SectionView({ v }: { v: AnalysisView }) {
  const se = sectionExtent(v)
  const f = makeFrame(se.yMin, se.yMax, se.zMin, se.zMax, 360)
  return (
    <Svg f={f} title={`Vista desde popa, escora ${(v.condition.phi / DEG).toFixed(1)}° (estribor a la derecha)`}>
      <SectionBody f={f} v={v} />
    </Svg>
  )
}
