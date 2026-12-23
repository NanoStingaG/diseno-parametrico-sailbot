import { getPath } from '../core/path'
import { KNOT } from '../core/math'
import { METRICS, type AnalysisView } from '../core/view'
import type { OptProgress } from '../core/studies'
import type { OptState, Studies } from './OptimizeWindow'
import { SWEEP_FIELDS, fieldFactor } from './params'

export type Row = (string | number)[]

/** Un resultado que se puede exportar como tabla. */
export interface ExportItem {
  id: string
  /** sufijo del nombre del fichero */
  file: string
  label: string
  /** qué contiene, o por qué no está disponible */
  detail: string
  /** null si todavía no se ha calculado */
  rows: (() => Row[]) | null
}

export interface ExportGroup {
  title: string
  items: ExportItem[]
}

/** Número con 7 cifras significativas; vacío si no hay valor (el margen vela-cola con la vela en pérdida, por ejemplo). */
const num = (x: number | null | undefined): string | number => (x === null || x === undefined || !Number.isFinite(x) ? '' : Number(x.toPrecision(7)))
/** Cambio en %, sin el ruido de redondeo de dos valores iguales. */
const pct = (a: number, b: number) => (Math.abs(a) < 1e-12 ? '' : num(Number((((b - a) / Math.abs(a)) * 100).toFixed(6))))
const yesNo = (b: boolean) => (b ? 'Sí' : 'No')
const withUnit = (label: string, unit?: string) => (unit ? `${label} (${unit})` : label)
const metricHeads = () => METRICS.map((m) => withUnit(m.label, m.unit))
const metricCells = (r: Record<string, number>) => METRICS.map((m) => num(r[m.key]))

/** Nombre completo de un parámetro, con su grupo: «Altura» sola no dice de qué pieza es. */
function fieldLabel(path: string): string {
  const f = SWEEP_FIELDS.find((x) => x.path === path)
  return f ? withUnit(`${f.group}: ${f.label}`, f.unit) : path
}

// ---------- diseño actual ----------

function indicatorRows(v: AnalysisView): Row[] {
  return [['Indicador', 'Valor', 'Unidad'], ...METRICS.map((m): Row => [m.label, Number((v.metrics[m.key] ?? NaN).toFixed(5)), m.unit])]
}

function massRows(v: AnalysisView): Row[] {
  return [
    ['Partida', 'Masa (kg)', 'x (m)', 'y (m)', 'z (m)'],
    ...v.massItems.map((it): Row => [it.name, it.mass, it.x, it.y, it.z]),
    ['Total y CG', v.mass, v.G.x, v.G.y, v.G.z],
  ]
}

function stabilityRows(v: AnalysisView): Row[] {
  const cases = v.heelArms?.cases ?? []
  return [
    ['Escora (°)', 'GZ (m)', 'Momento adrizante (N·m)', ...cases.map((c) => `Brazo: ${c.label} (m)`)],
    ...v.stability.curve.map((p, i): Row => [p.phi, Number(p.GZ.toFixed(5)), Number(p.RM.toFixed(4)), ...cases.map((c) => Number(c.arm[i].toFixed(5)))]),
  ]
}

// ---------- optimizador ----------

const EVAL_COLS: { label: string; key: 'speed' | 'heel' | 'capsize' | 'amaReserve' | 'tailMargin' | 'penalty' | 'score' }[] = [
  { label: 'Velocidad (nudos)', key: 'speed' },
  { label: 'Escora máxima (°)', key: 'heel' },
  { label: 'Viento de vuelco, vela trimada (nudos)', key: 'capsize' },
  { label: 'Reserva del patín (%)', key: 'amaReserve' },
  { label: 'Margen vela-cola (% c)', key: 'tailMargin' },
  { label: 'Penalización', key: 'penalty' },
  { label: 'Puntuación', key: 'score' },
]

function optSummaryRows(opt: OptState, p: OptProgress): Row[] {
  const s = opt.settings
  const best = p.best!
  const alphaVar = s.variables.some((v) => v.path === 'control.alpha')
  return [
    ['Variable', 'Base', 'Óptimo', 'Cambio (%)', 'Mínimo', 'Máximo'],
    ...s.variables.map((v, i): Row => {
      const k = fieldFactor(v.path)
      const a = p.base.values[i]
      const b = best.values[i]
      return [fieldLabel(v.path), num(a / k), num(b / k), pct(a, b), num(v.min / k), num(v.max / k)]
    }),
    [],
    ['Resultado', 'Base', 'Óptimo', 'Cambio (%)'],
    ...EVAL_COLS.map((c): Row => [c.label, num(p.base.eval[c.key]), num(best.eval[c.key]), pct(p.base.eval[c.key], best.eval[c.key])]),
    ['Cumple las restricciones', yesNo(p.base.eval.feasible), yesNo(best.eval.feasible)],
    [],
    ['Ajuste', 'Valor'],
    ['Objetivo', s.objective === 'mean' ? 'Velocidad media en varias condiciones' : 'Velocidad en la condición actual'],
    ...(s.objective === 'mean' ? [['Condiciones (nudos @ TWA)', s.conditions.map((c) => `${num(c.tws / KNOT)}@${c.twa}`).join(', ')]] : []),
    ['Ángulo de la vela', alphaVar ? 'α como variable de diseño' : s.sailControl === 'optimize' ? 'α optimizado en cada condición' : 'Como en el diseño'],
    ['Escora máxima admitida (°)', s.constraints.maxHeel],
    ['Viento de vuelco mínimo (nudos)', s.constraints.minCapsize],
    ['Reserva mínima del patín (%)', s.constraints.minAmaReserve],
    ['Margen vela-cola mínimo (% c)', s.constraints.minTailMargin],
    ['Evaluaciones realizadas', p.evals],
    ['Evaluaciones máximas', p.maxEvals],
    ['Estado', opt.stopped ? 'Detenido por el usuario' : opt.done ? 'Terminado' : 'En curso'],
  ]
}

function optHistoryRows(opt: OptState, p: OptProgress): Row[] {
  const vars = opt.settings.variables
  return [
    ['Evaluación', ...vars.map((v) => fieldLabel(v.path)), ...EVAL_COLS.map((c) => c.label), 'Cumple las restricciones', 'Mejor puntuación hasta ahora', 'Velocidad del mejor (nudos)'],
    ...p.history.map((h): Row => [
      h.evals,
      ...vars.map((v, i) => num(h.values[i] / fieldFactor(v.path))),
      ...EVAL_COLS.map((c) => num(h.eval[c.key])),
      yesNo(h.eval.feasible),
      num(h.best),
      num(h.bestSpeed),
    ]),
  ]
}

function optPolarRows({ base, best }: NonNullable<OptState['polars']>): Row[] {
  const side = (n: string) => [`${n}: velocidad (nudos)`, `${n}: escora (°)`, `${n}: ángulo de ataque (°)`, `${n}: vuelca`]
  const cells = (q: (typeof base.points)[number]) => [num(q.kn), num(q.heel), num(q.alpha), yesNo(q.capsized)]
  return [
    ['TWS (nudos)', 'TWA (°)', ...side('Base'), ...side('Óptimo'), 'Mejora de velocidad (%)'],
    ...base.points.map((q, i): Row => [num(base.tws / KNOT), q.twa, ...cells(q), ...cells(best.points[i]), pct(q.kn, best.points[i].kn)]),
  ]
}

// ---------- barrido, mapa y comparación ----------

function sweepRows(s: NonNullable<Studies['sweep']>): Row[] {
  const k = fieldFactor(s.path)
  return [[fieldLabel(s.path), ...metricHeads(), 'Avisos graves'], ...s.rows.map((r): Row => [num(r.value / k), ...metricCells(r.metrics), r.warnings])]
}

function mapRows(m: NonNullable<Studies['map']>): Row[] {
  const kx = fieldFactor(m.pathX)
  const ky = fieldFactor(m.pathY)
  return [
    [fieldLabel(m.pathX), fieldLabel(m.pathY), ...metricHeads()],
    ...m.ys.flatMap((y, iy) => m.xs.map((x, ix): Row => [num(x / kx), num(y / ky), ...metricCells(m.metrics[iy][ix])])),
  ]
}

function compareRows(items: AnalysisView[]): Row[] {
  const ref = items[0]
  const others = items.slice(1)
  const head = (first: string): Row => [first, 'Unidad', ...items.map((v) => v.design.name), ...others.map((v) => `${v.design.name}: diferencia con ${ref.design.name} (%)`)]
  const line = (label: string, unit: string, vals: number[]): Row => [label, unit, ...vals.map(num), ...vals.slice(1).map((x) => pct(vals[0], x))]
  // parámetros en los que las variantes no coinciden: es lo que explica las diferencias
  const changed = SWEEP_FIELDS.map((f) => ({ f, vals: items.map((v) => Number(getPath(v.design, f.path)) / fieldFactor(f.path)) })).filter(({ vals }) =>
    vals.some((x) => Math.abs(x - vals[0]) > 1e-9),
  )
  return [
    head('Indicador'),
    ...METRICS.map((m) => line(m.label, m.unit, items.map((v) => v.metrics[m.key]))),
    ...(changed.length ? [[], head('Parámetro distinto'), ...changed.map(({ f, vals }) => line(`${f.group}: ${f.label}`, f.unit ?? '', vals))] : []),
  ]
}

// ---------- lista completa ----------

export function exportGroups(view: AnalysisView | null, st: Pick<Studies, 'opt' | 'sweep' | 'map' | 'compare'>): ExportGroup[] {
  const { opt, sweep, map, compare } = st
  const p = opt?.progress ?? null
  const pending = 'Sin calcular'
  const live = opt && !opt.done ? ' (en curso)' : ''
  return [
    {
      title: 'Diseño actual',
      items: [
        { id: 'indicators', file: 'indicadores', label: 'Indicadores', detail: view ? `${METRICS.length} valores` : pending, rows: view && (() => indicatorRows(view)) },
        { id: 'mass', file: 'pesos', label: 'Partidas de peso y CG', detail: view ? `${view.massItems.length} partidas` : pending, rows: view && (() => massRows(view)) },
        { id: 'stability', file: 'estabilidad', label: 'Curva GZ y brazos escorantes', detail: view ? `${view.stability.curve.length} escoras` : pending, rows: view && (() => stabilityRows(view)) },
      ],
    },
    {
      title: 'Optimización',
      items: [
        {
          id: 'opt',
          file: 'optimizador',
          label: 'Optimizador: base frente a óptimo',
          detail: opt && p?.best ? `${opt.settings.variables.length} variables${live}` : pending,
          rows: opt && p?.best ? () => optSummaryRows(opt, p) : null,
        },
        {
          id: 'history',
          file: 'evaluaciones',
          label: 'Optimizador: todas las evaluaciones',
          detail: p?.history.length ? `${p.history.length} evaluaciones${live}` : pending,
          rows: opt && p?.history.length ? () => optHistoryRows(opt, p) : null,
        },
        {
          id: 'polars',
          file: 'polar_base_optimo',
          label: 'Optimizador: polar de velocidades',
          detail: opt?.polars ? `${opt.polars.base.points.length} rumbos, base y óptimo` : pending,
          rows: opt?.polars ? () => optPolarRows(opt.polars!) : null,
        },
        { id: 'sweep', file: 'barrido', label: 'Barrido de un parámetro', detail: sweep ? `${fieldLabel(sweep.path)}, ${sweep.rows.length} puntos` : pending, rows: sweep && (() => sweepRows(sweep)) },
        {
          id: 'map',
          file: 'mapa',
          label: 'Mapa de dos parámetros',
          detail: map ? `${fieldLabel(map.pathX)} y ${fieldLabel(map.pathY)}, ${map.xs.length * map.ys.length} diseños` : pending,
          rows: map && (() => mapRows(map)),
        },
        {
          id: 'compare',
          file: 'variantes',
          label: 'Comparación de variantes',
          detail: compare.length ? `${compare.length} ${compare.length === 1 ? 'variante' : 'variantes'}` : pending,
          rows: compare.length ? () => compareRows(compare) : null,
        },
      ],
    },
  ]
}

/** Ficheros que salen de una selección: uno por resultado, o uno solo con cada tabla precedida de su título. */
export function exportFiles(items: ExportItem[], prefix: string, single: boolean): { name: string; rows: Row[] }[] {
  const ready = items.filter((it) => it.rows)
  if (single && ready.length > 1)
    return [{ name: `${prefix}_resultados.csv`, rows: ready.flatMap((it, i): Row[] => [...(i ? [[]] : []), [it.label], ...it.rows!()]) }]
  return ready.map((it) => ({ name: `${prefix}_${it.file}.csv`, rows: it.rows!() }))
}
