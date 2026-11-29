import type { AnalysisView } from '../core/view'
import { DEG } from '../core/math'

interface Seg {
  name: string
  group: string
  color: string
  /** inicio y fin en ejes del barco (x proa, y estribor), N */
  a: [number, number]
  b: [number, number]
  value: number
  width: number
  dash?: string
}

/** Escalones "bonitos" para los anillos. */
function niceStep(max: number) {
  const raw = max / 4
  const p = Math.pow(10, Math.floor(Math.log10(raw)))
  const m = raw / p
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p
}

const GROUPS = {
  aero: { name: 'Aerodinámica', colors: ['#8f3b0e', '#c65d21', '#f08c4a', '#f7b989'] },
  hydro: { name: 'Fuerza lateral del agua', colors: ['#1d5a20', '#2f8132', '#5fae55', '#9fd08f'] },
  res: { name: 'Resistencia al avance', colors: ['#0d3a6e', '#1757ac', '#257de0', '#5fa3ec', '#9cc6f3', '#c9e0f8'] },
}

/**
 * Roseta de fuerzas en planta: proa arriba y estribor a la derecha. Todas las fuerzas salen del
 * centro (o se apilan en su dirección), con la misma escala y colores graduados por familia.
 */
export function ForceRose({ v }: { v: AnalysisView }) {
  const c = v.condition
  const r = c.resistance
  const segs: Seg[] = []
  // aerodinámica: total, sustentación y resistencia respecto al viento aparente, y la cola por separado
  const psi = c.sail.chordAngle - c.alpha * DEG
  const u: [number, number] = [Math.cos(psi), Math.sin(psi)]
  const F: [number, number] = [c.sail.Fx, c.sail.Fy]
  const Dm = F[0] * u[0] + F[1] * u[1]
  const D: [number, number] = [Dm * u[0], Dm * u[1]]
  const L: [number, number] = [F[0] - D[0], F[1] - D[1]]
  const ga = GROUPS.aero.colors
  segs.push({ name: 'Vela y cola (total)', group: 'aero', color: ga[0], a: [0, 0], b: F, value: Math.hypot(...F), width: 4 })
  segs.push({ name: 'Sustentación (⊥ viento aparente)', group: 'aero', color: ga[1], a: [0, 0], b: L, value: Math.hypot(...L), width: 2.5 })
  segs.push({ name: 'Resistencia aerodinámica (∥ viento)', group: 'aero', color: ga[2], a: [0, 0], b: D, value: Math.hypot(...D), width: 2.5 })
  segs.push({ name: 'Viento sobre cascos y equipos', group: 'aero', color: ga[3], a: [0, 0], b: [c.windage.Fx, c.windage.Fy], value: Math.hypot(c.windage.Fx, c.windage.Fy), width: 2.5 })
  // descomposición en crujía: propulsión y fuerza escorante (aerodinámica total)
  const Fy = c.sail.Fy + c.windage.Fy
  segs.push({ name: 'Propulsión (en crujía)', group: 'comp', color: '#c65d21', a: [0, 0], b: [c.drive, 0], value: c.drive, width: 1.5, dash: '5 3' })
  segs.push({ name: 'Fuerza escorante (⊥ crujía)', group: 'comp', color: '#c65d21', a: [0, 0], b: [0, Fy], value: Fy, width: 1.5, dash: '5 3' })
  // agua: fuerza lateral apilada (quilla, timón, casco), hacia barlovento
  const gh = GROUPS.hydro.colors
  let y0 = 0
  const sideParts: [string, number][] = [
    ['Quilla', c.side.Lk],
    ['Timón', c.side.Lr],
    ['Casco', c.side.Lh],
  ]
  sideParts.forEach(([n, val], i) => {
    const y1 = y0 - val
    segs.push({ name: n, group: 'hydro', color: gh[i], a: [0, y0], b: [0, y1], value: val, width: 7 })
    y0 = y1
  })
  // resistencia apilada hacia popa
  const gr = GROUPS.res.colors
  const resParts: [string, number][] = [
    ...r.hulls.map((h): [string, number] => [`Fricción ${h.name.toLowerCase()}`, h.friction]),
    ...r.hulls.map((h): [string, number] => [`Olas ${h.name.toLowerCase()}`, h.wave]),
    ['Quilla, timón y bulbo', r.appendages] as [string, number],
    ['Inducida de los apéndices', r.induced] as [string, number],
  ].filter(([, val]) => Math.abs(val) > 1e-6)
  let x0 = 0
  resParts.forEach(([n, val], i) => {
    const x1 = x0 - val
    segs.push({ name: n, group: 'res', color: gr[Math.min(i, gr.length - 1)], a: [x0, 0], b: [x1, 0], value: val, width: 7 })
    x0 = x1
  })
  const extent = Math.max(...segs.map((s) => Math.max(Math.hypot(...s.a), Math.hypot(...s.b))), 1e-6)
  const step = niceStep(extent)
  const nR = Math.ceil(extent / step)
  const Rmax = nR * step
  const S = 560
  const cx = S / 2
  const cy = S / 2
  const Rpx = S / 2 - 44
  const k = Rpx / Rmax
  // proa arriba, estribor a la derecha
  const X = (p: [number, number]) => cx + p[1] * k
  const Y = (p: [number, number]) => cy - p[0] * k
  const arrow = (s: Seg, i: number) => {
    const x1 = X(s.a)
    const y1 = Y(s.a)
    const x2 = X(s.b)
    const y2 = Y(s.b)
    const len = Math.hypot(x2 - x1, y2 - y1)
    if (len < 1.5) return null
    const ux = (x2 - x1) / len
    const uy = (y2 - y1) / len
    const stacked = s.group === 'hydro' || s.group === 'res'
    const last = stacked && segs.filter((q) => q.group === s.group).slice(-1)[0] === s
    const h = stacked ? (last ? 10 : 0) : Math.min(11, len * 0.4)
    const hw = stacked ? 7 : 4.5 + s.width * 0.5
    const lineEnd = [x2 - ux * h * 0.7, y2 - uy * h * 0.7]
    return (
      <g key={i}>
        <title>{`${s.name}: ${s.value.toFixed(3)} N`}</title>
        <line x1={x1} y1={y1} x2={h ? lineEnd[0] : x2} y2={h ? lineEnd[1] : y2} stroke={s.color} strokeWidth={s.width} strokeDasharray={s.dash} strokeLinecap="butt" />
        {h > 0 && <polygon points={`${x2},${y2} ${x2 - ux * h - uy * hw},${y2 - uy * h + ux * hw} ${x2 - ux * h + uy * hw},${y2 - uy * h - ux * hw}`} fill={s.color} />}
      </g>
    )
  }
  // viento real y aparente: marcas en el borde, en la dirección de la que vienen (por babor)
  const windMark = (ang: number, color: string, label: string) => {
    const from: [number, number] = [Math.cos(ang * DEG), -Math.sin(ang * DEG)]
    const r0 = Rpx + 30
    const r1 = Rpx + 4
    const xa = cx + from[1] * r0
    const ya = cy - from[0] * r0
    const xb = cx + from[1] * r1
    const yb = cy - from[0] * r1
    const ux = (xb - xa) / (r0 - r1)
    const uy = (yb - ya) / (r0 - r1)
    return (
      <g>
        <line x1={xa} y1={ya} x2={xb - ux * 6} y2={yb - uy * 6} stroke={color} strokeWidth={2} />
        <polygon points={`${xb},${yb} ${xb - ux * 8 - uy * 4},${yb - uy * 8 + ux * 4} ${xb - ux * 8 + uy * 4},${yb - uy * 8 - ux * 4}`} fill={color} />
        <text x={xa} y={ya - 7} fontSize={10.5} fill={color} textAnchor={from[1] < -0.2 ? 'start' : from[1] > 0.2 ? 'end' : 'middle'} stroke="#fff" strokeWidth={3} paintOrder="stroke">
          {label}
        </text>
      </g>
    )
  }
  const legend = (g: keyof typeof GROUPS | 'comp', title: string) => {
    const list = segs.filter((s) => s.group === g)
    const total = g === 'hydro' ? c.side.F : g === 'res' ? r.hydroTotal : null
    return (
      <div className="rose-group">
        <div className="rose-title">{title}</div>
        {list.map((s, i) => (
          <div key={i} className="rose-row">
            <span className="swatch" style={{ background: s.color, opacity: s.dash ? 0.6 : 1 }} />
            <span className="rose-name">{s.name}</span>
            <span className="num">{s.value.toFixed(2)} N</span>
          </div>
        ))}
        {total !== null && (
          <div className="rose-row total">
            <span className="swatch" style={{ background: 'transparent' }} />
            <span className="rose-name">Total</span>
            <span className="num">{total.toFixed(2)} N</span>
          </div>
        )}
      </div>
    )
  }
  return (
    <div className="rose">
      <svg viewBox={`0 0 ${S} ${S}`} width="100%" role="img" aria-label="Roseta de fuerzas en planta">
        {Array.from({ length: nR }, (_, i) => (
          <g key={i}>
            <circle cx={cx} cy={cy} r={(i + 1) * step * k} fill="none" stroke="#e4e7eb" />
            <text x={cx + 3} y={cy - (i + 1) * step * k - 2} fontSize={9.5} fill="#9aa5b1">
              {+((i + 1) * step).toPrecision(3)} N
            </text>
          </g>
        ))}
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i * 30 * Math.PI) / 180
          return <line key={i} x1={cx} y1={cy} x2={cx + Math.sin(a) * Rpx} y2={cy - Math.cos(a) * Rpx} stroke="#eef1f4" />
        })}
        <text x={cx} y={14} fontSize={11} textAnchor="middle" fill="#486581" fontWeight={600}>
          Proa
        </text>
        <text x={S - 4} y={cy + 16} fontSize={11} textAnchor="end" fill="#486581">
          Estribor
        </text>
        <text x={4} y={cy + 16} fontSize={11} fill="#486581">
          Babor
        </text>
        {/* silueta del casco central */}
        <path d={`M${cx},${cy - 26} C${cx + 8},${cy - 10} ${cx + 8},${cy + 14} ${cx + 5},${cy + 22} L${cx - 5},${cy + 22} C${cx - 8},${cy + 14} ${cx - 8},${cy - 10} ${cx},${cy - 26} Z`} fill="#f0f4f8" stroke="#9aa5b1" />
        {segs.filter((s) => s.group === 'comp').map(arrow)}
        {segs.filter((s) => s.group === 'res' || s.group === 'hydro').map(arrow)}
        {segs.filter((s) => s.group === 'aero').slice().reverse().map(arrow)}
        {windMark(v.design.env.twa, '#7b61b0', 'Viento real')}
        {windMark(c.awa, '#b0559e', 'Aparente')}
      </svg>
      <div className="rose-legend">
        {legend('aero', GROUPS.aero.name)}
        {legend('comp', 'Componentes en crujía')}
        {legend('hydro', GROUPS.hydro.name)}
        {legend('res', GROUPS.res.name)}
        <p className="hint">
          Equilibrio: propulsión = resistencia ({c.drive.toFixed(2)} / {r.hydroTotal.toFixed(2)} N) y fuerza escorante = fuerza lateral del agua ({Fy.toFixed(2)} / {c.side.F.toFixed(2)} N). Cola:{' '}
          {c.sail.tail.lift.toFixed(2)} N de sustentación; resistencia inducida / de perfil de la vela {c.sail.dragInduced.toFixed(2)} / {c.sail.dragProfile.toFixed(2)} N.
        </p>
      </div>
    </div>
  )
}
