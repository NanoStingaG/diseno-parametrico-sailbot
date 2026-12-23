import { describe, it, expect } from 'vitest'
import { defaultDesign } from '../../core/defaults'
import { KNOT } from '../../core/math'
import { setPath } from '../../core/path'
import { analyze } from '../../core/solver'
import { map2d, optimize, speedPolar, type OptSettings } from '../../core/studies'
import { METRICS, toView } from '../../core/view'
import { exportFiles, exportGroups } from '../exports'

describe('exportación a CSV', () => {
  const d = { ...defaultDesign(), name: 'Base' }
  const none = { opt: null, sweep: null, map: null, compare: [] }
  const flat = (...a: Parameters<typeof exportGroups>) => exportGroups(...a).flatMap((g) => g.items)

  it('sin estudios calculados solo se ofrece el diseño actual', () => {
    const items = flat(toView(analyze(d, { fast: true })), none)
    expect(items.filter((i) => i.rows).map((i) => i.id)).toEqual(['indicators', 'mass', 'stability'])
    expect(flat(null, none).every((i) => !i.rows)).toBe(true)
  }, 60000)

  it('exporta todos los resultados de optimización con sus datos', () => {
    const view = toView(analyze(d, { fast: true }))
    const settings: OptSettings = {
      variables: [{ path: 'sail.height', label: 'Altura', min: 1.0, max: 1.8 }],
      objective: 'speed',
      conditions: [],
      constraints: { maxHeel: 20, minCapsize: 8, minAmaReserve: 100, minTailMargin: 0 },
      maxEvals: 5,
    }
    const progress = optimize(d, settings)
    const polar = speedPolar(d, d.env.tws)
    const other = { ...view, design: { ...setPath(d, 'sail.height', 1.5), name: 'Otra' } }
    const st = {
      opt: { settings, progress, polars: { base: polar, best: polar }, bestDesign: d, done: true, stopped: false },
      sweep: { path: 'env.tws', rows: [{ value: 10 * KNOT, metrics: view.metrics, warnings: 1 }] },
      map: map2d(d, 'ama.y', [0.5, 0.6], 'sail.height', [1.1, 1.2, 1.3]),
      compare: [view, other],
    }
    const items = flat(view, st)
    const rows = Object.fromEntries(items.map((i) => [i.id, i.rows!()]))

    // cada evaluación lleva los valores de las variables con los que se calculó
    expect(rows.history.length).toBe(progress.evals + 1)
    const bestRow = rows.history.slice(1).find((r) => r[8] === Number(progress.best!.eval.score.toPrecision(7)))!
    expect(bestRow[1]).toBeCloseTo(progress.best!.values[0], 5)

    expect(rows.opt[1][2]).toBeCloseTo(progress.best!.values[0], 5)
    expect(rows.polars.length).toBe(polar.points.length + 1)
    // el viento sale en nudos, como en pantalla
    expect(rows.sweep[1][0]).toBeCloseTo(10, 5)
    expect(rows.sweep[1].length).toBe(METRICS.length + 2)
    // el mapa sale en filas: un diseño por fila, con su pareja de valores
    expect(rows.map.slice(1).map((r) => [r[0], r[1]])).toEqual([1.1, 1.2, 1.3].flatMap((y) => [0.5, 0.6].map((x) => [x, y])))
    expect(rows.map[4][2]).toBeCloseTo(st.map.metrics[1][1].speedKn, 5)
    // de las variantes salen también los parámetros que cambian, y solo esos
    const from = rows.compare.findIndex((r) => r[0] === 'Parámetro distinto')
    expect(rows.compare.slice(from + 1).map((r) => [r[2], r[3]])).toEqual([[d.sail.height, 1.5]])
    // las tablas de datos son rectangulares
    for (const id of ['history', 'polars', 'sweep', 'map']) expect(new Set(rows[id].map((r) => r.length)).size).toBe(1)

    const sep = exportFiles(items, 'x', false)
    expect(new Set(sep.map((f) => f.name)).size).toBe(items.length)
    const one = exportFiles(items, 'x', true)
    expect(one.map((f) => f.name)).toEqual(['x_resultados.csv'])
    expect(one[0].rows.length).toBe(sep.reduce((n, f) => n + f.rows.length + 2, -1))
  }, 120000)
})
