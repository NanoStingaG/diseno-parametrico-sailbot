import { useMemo } from 'react'
import type { Data } from 'plotly.js'
import { Plot } from './Plot'
import type { ProfilePolars } from '../core/studies'
import { SERIES } from './colors'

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
