import { RESOLUTION } from './params'
import { GroupCard } from './Fields'
import { ProfilePolarCharts } from './ProfileCharts'
import type { AnalysisView } from '../core/view'
import type { Design } from '../core/types'
import type { ProfilePolars } from '../core/studies'

const TIMINGS: [string, string, string][] = [
  ['hydrostatics', 'Hidrostática y curva GZ', 'ms'],
  ['vlm', 'Malla aerodinámica y polares', 'ms'],
  ['michell', 'Tablas de Michell', 'ms'],
  ['vpp', 'Equilibrio (VPP)', 'ms'],
  ['curves', 'Curvas de la vela', 'ms'],
  ['heelArms', 'Vuelco y brazos escorantes', 'ms'],
  ['total', 'Total', 'ms'],
  ['sailEvals', 'Evaluaciones de la vela', ''],
  ['sailIters', 'Iteraciones de la vela (Newton / VLM)', ''],
  ['eq', 'Equilibrios vela-cola', ''],
]

export function ResolutionWindow(props: {
  design: Design
  onChange: (d: Design) => void
  view: AnalysisView | null
  profile: ProfilePolars | null
  profileBusy: boolean
}) {
  const { design, onChange, view, profile, profileBusy } = props
  return (
    <div className="window">
      <div className="cards masonry">
        {RESOLUTION.map((g) => (
          <GroupCard key={g.id} g={g} design={design} onChange={onChange}>
            {g.id === 'vlm' && (
              <p className="hint">
                <b>Plano imagen:</b> la línea sustentadora (y el VLM) suponen aire en todas direcciones. Para que el aire no atraviese la superficie del mar se añade una vela
                «reflejada» bajo el agua (método de las imágenes): equivale a que el mar sea una pared. Con la imagen en el mar el pie de la vela pierde poca carga; en la cubierta,
                el pie queda sellado (cota optimista); sin imagen, el pie se comporta como una punta libre (cota pesimista).
              </p>
            )}
            {g.id === 'foil' && (
              <p className="hint">
                Fuente activa de la vela: <b>{profile?.sailLabel ?? '…'}</b>. Cola: <b>{profile?.tailLabel ?? '…'}</b>. Más paneles e iteraciones mejoran el método 2D a costa de
                tiempo; las polares se calculan una vez por perfil y espesor y se guardan.
              </p>
            )}
            {g.id === 'hydro' && <p className="hint">Secciones transversales por casco para integrar volumen, centro de carena y superficie mojada (abajo, las del casco central). 60 es suficiente; 120 para comprobar.</p>}
          </GroupCard>
        ))}
        <section className="card">
          <h2>{design.numeric.aeroMethod === 'vlm' ? 'Malla VLM de la vela y la cola' : 'Franjas de la línea sustentadora'}</h2>
          <MeshPreview design={design} view={view} />
        </section>
        <section className="card">
          <h2>Tiempos del último cálculo</h2>
          {view ? (
            <table className="table compact">
              <tbody>
                {TIMINGS.filter(([k]) => view.timings[k] !== undefined).map(([k, label, unit]) => (
                  <tr key={k}>
                    <td>{label}</td>
                    <td className="num">
                      {view.timings[k].toFixed(0)} {unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="hint">Calculando…</div>
          )}
        </section>
      </div>
      {view && (
        <section className="card wide">
          <h2>Secciones hidrostáticas del casco central</h2>
          <p className="hint">
            Las {view.mainSections.length} secciones con las que se integran volumen, centro de carena y superficie mojada, en la caja de cuadernas (popa a la izquierda, proa a la
            derecha) y la curva de áreas sumergidas en adrizado. La línea azul es la flotación de equilibrio sin escora.
          </p>
          <HullSections v={view} />
        </section>
      )}
      <section className="card wide">
        <h2>Polares 2D a los Reynolds de trabajo</h2>
        <p className="hint">
          Las líneas discontinuas son el método de paneles 2D con capa límite calculado aquí, para compararlo con la tabla XFOIL o las polares cargadas. Más allá de la tabla, y hasta 90°,
          se enlaza con la placa plana en pérdida.
          {profile && ` Reynolds de la cuerda media de la vela ≈ ${(profile.sailRe / 1000).toFixed(0)}k; de la cola ≈ ${(profile.tailRe / 1000).toFixed(0)}k.`}
        </p>
        {profile ? <ProfilePolarCharts p={profile} /> : <div className="hint">{profileBusy ? 'Calculando polares…' : 'Sin datos'}</div>}
      </section>
    </div>
  )
}

/** Caja de cuadernas del casco central y curva de áreas. */
function HullSections({ v }: { v: AnalysisView }) {
  const secs = v.mainSections
  const h = v.upright.h
  const L = v.design.hull.L
  const x0 = v.hulls[0].x0
  const ys = secs.flatMap((s) => s.pts.filter((_, i) => i % 2 === 0))
  const zs = secs.flatMap((s) => s.pts.filter((_, i) => i % 2 === 1))
  const yMax = Math.max(0.01, ...ys.map(Math.abs)) * 1.15
  const zMin = Math.min(h, ...zs) - 0.01
  const zMax = Math.max(h, ...zs) + 0.01
  const W = 460
  const k = Math.min((W - 40) / (2 * yMax), 360 / (zMax - zMin))
  const H = (zMax - zMin) * k + 40
  const X = (y: number) => W / 2 + y * k
  const Z = (z: number) => 20 + (zMax - z) * k
  const col = (i: number) => {
    const t = i / Math.max(1, secs.length - 1)
    return `hsl(${210 - 190 * t}, 65%, ${42 + 10 * Math.sin(Math.PI * t)}%)`
  }
  // media sección: popa (x < L/2) a la izquierda, proa a la derecha
  const half = (s: (typeof secs)[number]) => {
    const fwd = s.x - x0 > L / 2
    const p: string[] = []
    for (let i = 0; i < s.pts.length; i += 2) {
      const y = s.pts[i]
      if ((fwd && y < -1e-9) || (!fwd && y > 1e-9)) continue
      p.push(`${X(y).toFixed(1)},${Z(s.pts[i + 1]).toFixed(1)}`)
    }
    return p.join(' ')
  }
  const Amax = Math.max(1e-9, ...secs.map((s) => s.area))
  const AW = 640
  const AH = 300
  const ax = (x: number) => 40 + ((x - x0) / L) * (AW - 56)
  const ay = (a: number) => AH - 30 - (a / Amax) * (AH - 60)
  const vol = secs.reduce((acc, s) => acc + s.area, 0) * (L / secs.length)
  const xb = secs.reduce((acc, s) => acc + s.area * s.x, 0) / Math.max(1e-12, secs.reduce((acc, s) => acc + s.area, 0))
  return (
    <div className="chart-grid c2">
      <figure className="view">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxHeight: 440 }} role="img" aria-label="Caja de cuadernas del casco central">
          <line x1={X(0)} x2={X(0)} y1={10} y2={H - 6} stroke="#9aa5b1" strokeDasharray="4 3" />
          <line x1={0} x2={W} y1={Z(h)} y2={Z(h)} stroke="#2680c2" strokeWidth={1.5} />
          <text x={W - 4} y={Z(h) - 4} fontSize={10} textAnchor="end" fill="#2680c2">
            flotación
          </text>
          <text x={8} y={14} fontSize={11} fill="#486581">
            popa
          </text>
          <text x={W - 8} y={14} fontSize={11} fill="#486581" textAnchor="end">
            proa
          </text>
          {secs.map((s, i) => (
            <polyline key={i} points={half(s)} fill="none" stroke={col(i)} strokeWidth={1.2}>
              <title>{`x = ${s.x.toFixed(3)} m · área sumergida ${(s.area * 1e4).toFixed(1)} cm²`}</title>
            </polyline>
          ))}
        </svg>
      </figure>
      <figure className="view">
        <svg viewBox={`0 0 ${AW} ${AH}`} width="100%" role="img" aria-label="Curva de áreas">
          <line x1={40} x2={AW - 16} y1={ay(0)} y2={ay(0)} stroke="#9aa5b1" />
          <line x1={40} x2={40} y1={ay(Amax)} y2={ay(0)} stroke="#9aa5b1" />
          <text x={36} y={ay(Amax) + 4} fontSize={10} textAnchor="end" fill="#52606d">
            {(Amax * 1e4).toFixed(0)}
          </text>
          <text x={36} y={ay(0) + 4} fontSize={10} textAnchor="end" fill="#52606d">
            0
          </text>
          <text x={8} y={16} fontSize={11} fill="#486581">
            Área sumergida (cm²) frente a la eslora
          </text>
          <polygon points={[`${ax(x0)},${ay(0)}`, ...secs.map((s) => `${ax(s.x).toFixed(1)},${ay(s.area).toFixed(1)}`), `${ax(x0 + L)},${ay(0)}`].join(' ')} fill="#d9ecfa" stroke="#2680c2" />
          {secs.map((s, i) => (
            <circle key={i} cx={ax(s.x)} cy={ay(s.area)} r={2.2} fill={col(i)} />
          ))}
          <line x1={ax(xb)} x2={ax(xb)} y1={ay(Amax)} y2={ay(0)} stroke="#c65d21" strokeDasharray="3 3" />
          <text x={ax(xb) + 4} y={ay(0) - 8} fontSize={10} fill="#c65d21">
            centro de carena x = {xb.toFixed(3)} m
          </text>
          <text x={40} y={AH - 10} fontSize={10} fill="#52606d">
            popa (x = {x0.toFixed(2)} m)
          </text>
          <text x={AW - 16} y={AH - 10} fontSize={10} fill="#52606d" textAnchor="end">
            proa (x = {(x0 + L).toFixed(2)} m)
          </text>
        </svg>
        <figcaption>
          Volumen sumergido del casco central {(vol * 1e3).toFixed(2)} L (suma de áreas × {((L / secs.length) * 100).toFixed(1)} cm).
        </figcaption>
      </figure>
    </div>
  )
}

/** Paneles del VLM, o franjas de la línea sustentadora con su vórtice ligado en c/4, en el plano de la vela, y el plano imagen. */
function MeshPreview({ design, view }: { design: Design; view: AnalysisView | null }) {
  const s = design.sail
  const t = design.tail
  const n = design.numeric
  const fb = view?.upright.freeboardMast ?? 0.1
  const x0 = -s.pivot * s.rootChord
  const xLeTip = x0 + s.pivot * (s.rootChord - s.tipChord)
  const xMin = Math.min(x0, xLeTip) - 0.05
  const xMax = Math.max(t.arm + 0.75 * t.chord, x0 + s.rootChord, xLeTip + s.tipChord) + 0.05
  const zMin = n.imagePlane === 'sea' ? -fb - 0.05 : -0.08
  const zMax = s.height + 0.05
  const W = 360
  const k = (W - 20) / (xMax - xMin)
  const H = (zMax - zMin) * k + 20
  const X = (x: number) => 10 + (x - xMin) * k
  const Z = (z: number) => 10 + (zMax - z) * k
  const lines: string[] = []
  const quad = (le0: number, le1: number, c0: number, c1: number, z0: number, z1: number, ns: number, nc: number) => {
    for (let j = 0; j <= ns; j++) {
      const f = 0.5 * (1 - Math.cos((Math.PI * j) / ns))
      const z = z0 + f * (z1 - z0)
      const le = le0 + f * (le1 - le0)
      const c = c0 + f * (c1 - c0)
      lines.push(`M${X(le)},${Z(z)}H${X(le + c)}`)
    }
    for (let i = 0; i <= nc; i++) {
      const g = i / nc
      lines.push(`M${X(le0 + g * c0)},${Z(z0)}L${X(le1 + g * c1)},${Z(z1)}`)
    }
  }
  const llt = n.aeroMethod !== 'vlm'
  const bound: string[] = []
  const quarter = (le0: number, le1: number, c0: number, c1: number, z0: number, z1: number) => bound.push(`M${X(le0 + 0.25 * c0)},${Z(z0)}L${X(le1 + 0.25 * c1)},${Z(z1)}`)
  quad(x0, xLeTip, s.rootChord, s.tipChord, 0, s.height, n.sailSpan, llt ? 1 : n.sailChord)
  const tLe = t.arm - 0.25 * t.chord
  quad(tLe, tLe, t.chord, t.chord, t.height, t.height + t.span, n.tailSpan, llt ? 1 : n.tailChord)
  if (llt) {
    quarter(x0, xLeTip, s.rootChord, s.tipChord, 0, s.height)
    quarter(tLe, tLe, t.chord, t.chord, t.height, t.height + t.span)
  }
  const zImg = n.imagePlane === 'sea' ? -fb : n.imagePlane === 'deck' ? 0 : null
  return (
    <figure className="view">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxHeight: 380 }} role="img" aria-label="Malla aerodinámica">
        <path d={lines.join('')} stroke="#2680c2" strokeWidth={0.8} fill="none" />
        {llt && <path d={bound.join('')} stroke="#c65d21" strokeWidth={1.6} fill="none" />}
        <line x1={0} x2={W} y1={Z(0)} y2={Z(0)} stroke="#9aa5b1" strokeDasharray="3 3" />
        <text x={W - 4} y={Z(0) - 3} fontSize={10} textAnchor="end" fill="#52606d">
          cubierta
        </text>
        {zImg !== null && (
          <>
            <line x1={0} x2={W} y1={Z(zImg)} y2={Z(zImg)} stroke="#257de0" strokeWidth={2} />
            <text x={4} y={Z(zImg) - 4} fontSize={10} fill="#257de0">
              plano imagen ({n.imagePlane === 'sea' ? 'mar' : 'cubierta'})
            </text>
          </>
        )}
      </svg>
      <figcaption>
        {llt
          ? `${n.sailSpan} franjas en la vela y ${n.tailSpan} en la cola (${n.sailSpan + n.tailSpan} herraduras con el vórtice ligado en c/4, en naranja); cada franja usa la polar 2D de su Reynolds. `
          : `${n.sailSpan}×${n.sailChord} paneles en la vela y ${n.tailSpan}×${n.tailChord} en la cola (${n.sailSpan * n.sailChord + n.tailSpan * n.tailChord} vórtices de herradura). `}
        Vista lateral, borde de ataque a la izquierda.
      </figcaption>
    </figure>
  )
}
