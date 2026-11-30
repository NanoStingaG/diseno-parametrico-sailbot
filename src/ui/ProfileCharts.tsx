import { useMemo } from 'react'
import type { Data } from 'plotly.js'
import { Plot } from './Plot'
import type { ProfilePolars } from '../core/studies'
import { SERIES } from './colors'
import type { Design } from '../core/types'
import { appendageProfile, nacaSymmetric } from '../core/profile'

/** Polares 2D del perfil a los Reynolds de trabajo: cl(α), cd(cl) y cm(α). */
export function ProfilePolarCharts({ p }: { p: ProfilePolars }) {
  const sets = useMemo(() => {
    const line = (i: number, dash?: 'dash') => ({ color: SERIES[i % SERIES.length], width: 2, dash })
    const lab = (c: ProfilePolars['curves'][number]) => `${c.label} (Re ${(c.re / 1000).toFixed(0)}k)`
    const cl: Data[] = p.curves.map((c, i) => ({ x: c.alpha, y: c.cl, name: lab(c), type: 'scatter', mode: 'lines', line: line(i, /comparación/.test(c.label) ? 'dash' : undefined) }))
    const low = (c: ProfilePolars['curves'][number]) => c.alpha.map((_, j) => j).filter((j) => c.alpha[j] <= 20)
    const cd: Data[] = p.curves.map((c, i) => ({ x: low(c).map((j) => c.cd[j]), y: low(c).map((j) => c.cl[j]), name: lab(c), type: 'scatter', mode: 'lines', line: line(i, /comparación/.test(c.label) ? 'dash' : undefined), showlegend: false }))
    const cda: Data[] = p.curves.map((c, i) => ({ x: c.alpha, y: c.cd, name: lab(c), type: 'scatter', mode: 'lines', line: line(i, /comparación/.test(c.label) ? 'dash' : undefined), showlegend: false }))
    const cm: Data[] = p.curves.map((c, i) => ({ x: c.alpha, y: c.cm, name: lab(c), type: 'scatter', mode: 'lines', line: line(i, /comparación/.test(c.label) ? 'dash' : undefined), showlegend: false }))
    return { cl, cd, cda, cm }
  }, [p])
  return (
    <>
      <div className="chart-grid c4">
        <Plot data={sets.cl} height={300} layout={{ title: { text: 'cl frente a α (hasta 90°)' }, xaxis: { title: { text: 'α (°)' } }, yaxis: { title: { text: 'cl' } }, showlegend: false, margin: { b: 44 } }} />
        <Plot data={sets.cda} height={300} layout={{ title: { text: 'cd frente a α (escala log.)' }, xaxis: { title: { text: 'α (°)' } }, yaxis: { title: { text: 'cd' }, type: 'log' }, margin: { b: 44 } }} />
        <Plot data={sets.cd} height={300} layout={{ title: { text: 'Polar cl – cd (α ≤ 20°)' }, xaxis: { title: { text: 'cd' }, range: [0, 0.12] }, yaxis: { title: { text: 'cl' } }, margin: { b: 44 } }} />
        <Plot data={sets.cm} height={300} layout={{ title: { text: 'cm (c/4) frente a α' }, xaxis: { title: { text: 'α (°)' } }, yaxis: { title: { text: 'cm' } }, margin: { b: 44 } }} />
      </div>
      <div className="legend-row">
        {p.curves.map((c, i) => (
          <span key={i}>
            <span className="swatch" style={{ background: SERIES[i % SERIES.length] }} />
            {c.label} (Re {(c.re / 1000).toFixed(0)}k)
          </span>
        ))}
      </div>
    </>
  )
}

/** Contornos de los perfiles de vela, quilla y timón superpuestos (cuerda unidad, misma escala en x e y). */
export function ProfileShapesChart({ d }: { d: Design }) {
  const data = useMemo(() => {
    const sail = d.sailProfile && d.sailProfile.length > 10 ? d.sailProfile : nacaSymmetric(Math.max(0.02, d.sail.thickness), 80)
    const sets = [
      { name: `Vela · ${d.sail.profileName} (t/c ${(d.sail.thickness * 100).toFixed(1)} %)`, pts: sail },
      { name: `Quilla · ${d.keel.profileName} (t/c ${(d.keel.thickness * 100).toFixed(1)} %)`, pts: appendageProfile(d.keel, 80) },
      { name: `Timón · ${d.rudder.profileName} (t/c ${(d.rudder.thickness * 100).toFixed(1)} %)`, pts: appendageProfile(d.rudder, 80) },
    ]
    return sets.map(
      (s, i): Data => ({
        x: [...s.pts.map((p) => p.x), s.pts[0].x],
        y: [...s.pts.map((p) => p.y), s.pts[0].y],
        name: s.name,
        type: 'scatter',
        mode: 'lines',
        line: { color: SERIES[i], width: 2, dash: i === 2 ? 'dash' : undefined },
      }),
    )
  }, [d])
  return (
    <Plot
      data={data}
      height={320}
      layout={{
        title: { text: 'Perfiles de vela, quilla y timón (cuerda unidad)' },
        xaxis: { title: { text: 'x / c' }, range: [-0.02, 1.02] },
        yaxis: { title: { text: 'y / c' }, scaleanchor: 'x', scaleratio: 1 },
        legend: { orientation: 'h', y: -0.35, yanchor: 'top', x: 0, xanchor: 'left' },
        margin: { b: 96 },
      }}
    />
  )
}
