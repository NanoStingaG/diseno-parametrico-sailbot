import { NACA0012_XFOIL, type PolarTable } from './data/naca0012'
import { Foil2D } from './foil2d'
import { appendageProfile, effectiveThickness, foilFamilyName, nacaSymmetric } from './profile'
import type { Design, Polar2D } from './types'

export interface PolarPoint {
  cl: number
  cd: number
  cm: number
  /** el ángulo está más allá del de CL máximo */
  stalled: boolean
}

/** Rejilla de Reynolds para las polares calculadas por la herramienta. */
export const RE_GRID = [20000, 30000, 50000, 70000, 100000, 150000, 200000, 300000, 500000, 1000000]

/** Ángulo de mezcla con la placa plana a partir del último punto de la tabla (grados). */
const BLEND = 8

/**
 * Placa plana a ángulos grandes (Lindenburg): fuerza normal y centro de presión.
 * cd90 es el coeficiente de resistencia a 90°: 2,0 en 2D; en un ala finita se reduce con el alargamiento
 * (Viterna y Corrigan: cd90 ≈ 1,11 + 0,018·AR).
 */
export function flatPlate(alphaDeg: number, cd0 = 0.02, cd90 = 2.0): PolarPoint {
  const a = (alphaDeg * Math.PI) / 180
  const s = Math.sin(a)
  const cn = (cd90 * s) / (0.56 + 0.44 * Math.abs(s))
  const xcp = 0.25 + 0.25 * Math.min(1, Math.abs(a) / (Math.PI / 2))
  return { cl: cn * Math.cos(a), cd: cd0 + Math.abs(cn * s), cm: -cn * (xcp - 0.25), stalled: true }
}

/** cd a 90° de un ala de alargamiento efectivo AR (Viterna y Corrigan, AR ≤ 50). */
export function cd90ForAspect(ar: number) {
  return Math.min(2.0, 1.11 + 0.018 * Math.min(50, Math.max(0, ar)))
}

interface Table extends PolarTable {
  aMin: number
  aMax: number
  clMax: number
  aClMax: number
  clMin: number
  aClMin: number
}

function prepare(t: PolarTable): Table {
  // ordenar, completar por simetría si sólo hay α ≥ 0
  const idx = t.alpha.map((_, i) => i).sort((a, b) => t.alpha[a] - t.alpha[b])
  let alpha = idx.map((i) => t.alpha[i])
  let cl = idx.map((i) => t.cl[i])
  let cd = idx.map((i) => t.cd[i])
  let cm = idx.map((i) => t.cm[i] ?? 0)
  if (alpha.length && alpha[0] >= -1e-9) {
    const start = alpha[0] <= 1e-9 ? 1 : 0
    const na: number[] = []
    const ncl: number[] = []
    const ncd: number[] = []
    const ncm: number[] = []
    for (let i = alpha.length - 1; i >= start; i--) {
      na.push(-alpha[i])
      ncl.push(-cl[i])
      ncd.push(cd[i])
      ncm.push(-cm[i])
    }
    alpha = [...na, ...alpha]
    cl = [...ncl, ...cl]
    cd = [...ncd, ...cd]
    cm = [...ncm, ...cm]
  }
  let iMax = 0
  let iMin = 0
  for (let i = 0; i < alpha.length; i++) {
    if (cl[i] > cl[iMax]) iMax = i
    if (cl[i] < cl[iMin]) iMin = i
  }
  return {
    re: t.re,
    alpha,
    cl,
    cd,
    cm,
    aMin: alpha[0],
    aMax: alpha[alpha.length - 1],
    clMax: cl[iMax],
    aClMax: alpha[iMax],
    clMin: cl[iMin],
    aClMin: alpha[iMin],
  }
}

function lin(xs: number[], ys: number[], x: number) {
  let lo = 0
  let hi = xs.length - 1
  if (x <= xs[0]) return ys[0]
  if (x >= xs[hi]) return ys[hi]
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (xs[m] > x) hi = m
    else lo = m
  }
  const t = (x - xs[lo]) / (xs[hi] - xs[lo])
  return ys[lo] + t * (ys[hi] - ys[lo])
}

function tableAt(t: Table, a: number, cd90: number): PolarPoint {
  const stalled = a > t.aClMax || a < t.aClMin
  if (a >= t.aMin && a <= t.aMax) return { cl: lin(t.alpha, t.cl, a), cd: lin(t.alpha, t.cd, a), cm: lin(t.alpha, t.cm, a), stalled }
  const edge = a > t.aMax ? t.aMax : t.aMin
  const w = Math.min(1, Math.abs(a - edge) / BLEND)
  const e = { cl: lin(t.alpha, t.cl, edge), cd: lin(t.alpha, t.cd, edge), cm: lin(t.alpha, t.cm, edge) }
  const fp = flatPlate(a, Math.min(...t.cd), cd90)
  return { cl: (1 - w) * e.cl + w * fp.cl, cd: (1 - w) * e.cd + w * fp.cd, cm: (1 - w) * e.cm + w * fp.cm, stalled: true }
}

export class PolarSet {
  tables: Table[]
  label: string
  kind: 'xfoil' | 'panel' | 'external'

  constructor(tables: PolarTable[], label: string, kind: PolarSet['kind']) {
    this.tables = tables.filter((t) => t.alpha.length >= 2).map(prepare).sort((a, b) => a.re - b.re)
    this.label = label
    this.kind = kind
  }

  private bracket(re: number): [Table, Table, number] {
    const ts = this.tables
    if (ts.length === 1 || re <= ts[0].re) return [ts[0], ts[0], 0]
    if (re >= ts[ts.length - 1].re) return [ts[ts.length - 1], ts[ts.length - 1], 0]
    let i = 0
    while (i < ts.length - 2 && ts[i + 1].re < re) i++
    const w = Math.log(re / ts[i].re) / Math.log(ts[i + 1].re / ts[i].re)
    return [ts[i], ts[i + 1], w]
  }

  /** Coeficientes a un ángulo (grados) y Reynolds, interpolando en log(Re). cd90: resistencia de placa plana a 90°. */
  at(alphaDeg: number, re: number, cd90 = 2.0): PolarPoint {
    const [a, b, w] = this.bracket(re)
    const pa = tableAt(a, alphaDeg, cd90)
    if (w === 0) return pa
    const pb = tableAt(b, alphaDeg, cd90)
    return {
      cl: (1 - w) * pa.cl + w * pb.cl,
      cd: (1 - w) * pa.cd + w * pb.cd,
      cm: (1 - w) * pa.cm + w * pb.cm,
      stalled: w < 0.5 ? pa.stalled : pb.stalled,
    }
  }

  clMax(re: number): number {
    const [a, b, w] = this.bracket(re)
    return (1 - w) * a.clMax + w * b.clMax
  }

  /** Pendiente media entre −4° y 4° (por radián). */
  slope(re: number): number {
    const p = this.at(4, re).cl - this.at(-4, re).cl
    return p / ((8 * Math.PI) / 180)
  }
}

// ---------- fuentes ----------

let xfoilSet: PolarSet | null = null
export function naca0012Xfoil(): PolarSet {
  if (!xfoilSet) xfoilSet = new PolarSet(NACA0012_XFOIL, 'NACA 0012 · XFOIL 6.99, Ncrit 9 (tabla incluida)', 'xfoil')
  return xfoilSet
}

const panelCache = new Map<string, PolarSet>()

export interface PanelSettings {
  panels: number
  ncrit: number
  iterations: number
}

/** Polares calculadas con el método de paneles 2D + capa límite para un perfil y la rejilla de Reynolds. */
export function panelPolars(points: { x: number; y: number }[], name: string, s: PanelSettings): PolarSet {
  const key = `${s.panels}|${s.ncrit}|${s.iterations}|${points.length}|${points.map((p) => p.x.toFixed(4) + ',' + p.y.toFixed(4)).join(';')}`
  const hit = panelCache.get(key)
  if (hit) return hit
  const foil = new Foil2D(points, s)
  const alphas: number[] = []
  for (let a = -20; a <= 20; a += 1) alphas.push(a)
  const symmetric = isSymmetric(points)
  const list = symmetric ? alphas.filter((a) => a >= 0) : alphas
  const tables = RE_GRID.map((re) => foil.polar(re, list))
  const set = new PolarSet(tables, `${name} · paneles 2D + capa límite (calculada)`, 'panel')
  if (panelCache.size > 8) panelCache.clear()
  panelCache.set(key, set)
  return set
}

function isSymmetric(pts: { x: number; y: number }[]) {
  const up = pts.filter((p) => p.y >= 0)
  const lo = pts.filter((p) => p.y < 0)
  if (!up.length || !lo.length) return false
  const area = (arr: { x: number; y: number }[]) => arr.reduce((s, p) => s + Math.abs(p.y), 0) / arr.length
  const yMean = pts.reduce((s, p) => s + p.y, 0) / pts.length
  return Math.abs(yMean) < 0.002 && Math.abs(area(up) - area(lo)) < 0.004
}

export function externalPolars(polars: Polar2D[]): PolarSet {
  const tables: PolarTable[] = polars.map((p) => ({
    re: p.reynolds ?? 1e5,
    alpha: p.points.map((q) => q.alpha),
    cl: p.points.map((q) => q.cl),
    cd: p.points.map((q) => q.cd),
    cm: p.points.map((q) => q.cm ?? 0),
  }))
  // varias polares con el mismo Re: quedarse con la última
  const byRe = new Map<number, PolarTable>()
  for (const t of tables) byRe.set(t.re, t)
  const res = [...byRe.keys()].sort((a, b) => a - b).map((r) => `${(r / 1000).toFixed(0)}k`)
  return new PolarSet([...byRe.values()], `Polares cargadas (Re ${res.join(', ')})`, 'external')
}

/** Perfil NACA simétrico de 4 cifras (sin perfil cargado, o con un NACA 00xx). */
export function isNacaSymmetric(d: Design) {
  return !d.sailProfile || d.sailProfile.length <= 10 || /naca\s*00\d\d/i.test(d.sail.profileName)
}

/** Perfil de la vela como puntos (el cargado o un NACA 00xx con el espesor del diseño). */
export function sailProfilePoints(d: Design) {
  return isNacaSymmetric(d) ? nacaSymmetric(Math.max(0.02, d.sail.thickness), 160) : d.sailProfile!
}

const thickCache = new Map<string, PolarSet>()

/**
 * NACA 00xx de cualquier espesor: tabla XFOIL del NACA 0012 más el efecto del espesor calculado con el
 * método de paneles 2D con capa límite, Δc(α, Re) = c_paneles(t) − c_paneles(0,12). Así se conserva el
 * comportamiento de bajo Reynolds de XFOIL (burbuja laminar) y el resultado es continuo en t/c = 0,12.
 */
export function thicknessCorrectedPolars(t: number, s: PanelSettings): PolarSet {
  const key = `${t.toFixed(4)}|${s.panels}|${s.ncrit}|${s.iterations}`
  const hit = thickCache.get(key)
  if (hit) return hit
  const xf = naca0012Xfoil()
  const pT = panelPolars(nacaSymmetric(t, 160), `NACA 00${Math.round(t * 100)}`, s)
  const p12 = panelPolars(nacaSymmetric(0.12, 160), 'NACA 0012', s)
  const alphas: number[] = []
  for (let a = 0; a <= 20.001; a += 0.5) alphas.push(a)
  const tables: PolarTable[] = RE_GRID.map((re) => {
    const cl: number[] = []
    const cd: number[] = []
    const cm: number[] = []
    for (const a of alphas) {
      const x = xf.at(a, re)
      const pt = pT.at(a, re)
      const p0 = p12.at(a, re)
      cl.push(x.cl + pt.cl - p0.cl)
      cd.push(Math.max(0.002, x.cd + pt.cd - p0.cd))
      cm.push(x.cm + pt.cm - p0.cm)
    }
    return { re, alpha: alphas, cl, cd, cm }
  })
  const set = new PolarSet(tables, `NACA 00${String(Math.round(t * 100)).padStart(2, '0')} · XFOIL del 0012 corregida por espesor (paneles 2D)`, 'xfoil')
  if (thickCache.size > 8) thickCache.clear()
  thickCache.set(key, set)
  return set
}

/** Polares de la vela según la fuente elegida en la ventana de Resolución. */
export function sailPolarSet(d: Design): PolarSet {
  const n = d.numeric
  const ps = { panels: n.foilPanels, ncrit: n.ncrit, iterations: n.couplingIter }
  if (d.sailPolars && d.sailPolars.length > 0 && n.polarSource !== 'panel') return externalPolars(d.sailPolars)
  if (n.polarSource !== 'panel' && isNacaSymmetric(d)) {
    if (Math.abs(d.sail.thickness - 0.12) < 5e-4) return naca0012Xfoil()
    return thicknessCorrectedPolars(d.sail.thickness, ps)
  }
  return panelPolars(sailProfilePoints(d), d.sail.profileName || 'Perfil', ps)
}

/** Polares de la cola (NACA 0012). */
export function tailPolarSet(d: Design): PolarSet {
  const n = d.numeric
  if (n.polarSource === 'panel') return panelPolars(nacaSymmetric(0.12, 160), 'NACA 0012', { panels: n.foilPanels, ncrit: n.ncrit, iterations: n.couplingIter })
  return naca0012Xfoil()
}

/**
 * Polares del perfil de la quilla o del timón: NACA 00xx con la tabla XFOIL (corregida por espesor),
 * NACA 63A-0xx y perfiles cargados con el método de paneles 2D con capa límite.
 */
export function appendagePolarSet(d: Design, which: 'keel' | 'rudder'): PolarSet {
  // con espesor variable, el perfil de espesor medio ponderado con la cuerda (redondeado al 0,5 %)
  const t = effectiveThickness(d[which])
  const tr = Math.round(t * 200) / 200
  const f = t === d[which].thickness ? d[which] : { ...d[which], thickness: tr, profileName: foilFamilyName(d[which].family, tr) }
  const n = d.numeric
  const ps = { panels: n.foilPanels, ncrit: n.ncrit, iterations: n.couplingIter }
  if (f.family === 'naca00' && n.polarSource !== 'panel') {
    if (Math.abs(f.thickness - 0.12) < 5e-4) return naca0012Xfoil()
    return thicknessCorrectedPolars(f.thickness, ps)
  }
  return panelPolars(appendageProfile(f, 80), f.profileName || 'Perfil', ps)
}
