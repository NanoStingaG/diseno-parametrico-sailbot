import type { Analysis } from './solver'
import { clipPolygon, sectionPolyline } from './hull'
import { DEG, KNOT } from './math'
import type { Design } from './types'

/** Datos planos (serializables) para dibujar y mostrar resultados. */
export interface HullView {
  name: string
  x0: number
  L: number
  yc: number
  xs: number[]
  B: number[]
  keelZ: number[]
  deckZ: number[]
  /** sección de manga máxima */
  section: number[]
  sectionX: number
  /** secciones transversales (y, z) remuestreadas con el mismo número de puntos, para la perspectiva */
  stationXs: number[]
  stations: number[][]
}

/** Sección de integración hidrostática del casco central, con su área sumergida en adrizado. */
export interface MainSection {
  x: number
  pts: number[]
  area: number
}

export interface AnalysisView {
  design: Design
  hulls: HullView[]
  /** secciones del casco central usadas en la hidrostática (numeric.sections) */
  mainSections: MainSection[]
  keel: Analysis['boat']['keel']
  rudder: Analysis['boat']['rudder']
  bulb: Analysis['boat']['bulb']
  mass: number
  G: { x: number; y: number; z: number }
  massItems: Analysis['boat']['massItems']
  loa: Analysis['boat']['loa']
  sailDeckZ: number
  sailAssembly: Analysis['boat']['sailAssembly']
  amaVolume: number
  mainVolume: number
  stability: Analysis['stability']
  upright: Analysis['upright']
  condition: Analysis['condition']
  sailCurves: Analysis['sailCurves']
  tailCurve: Analysis['tailCurve']
  capsize: Analysis['capsize']
  heelArms: Analysis['heelArms']
  amaReserve: number
  warnings: Analysis['warnings']
  timings: Record<string, number>
  metrics: Record<string, number>
}

export const METRICS: { key: string; label: string; unit: string }[] = [
  { key: 'speedKn', label: 'Velocidad', unit: 'nudos' },
  { key: 'heel', label: 'Escora', unit: '°' },
  { key: 'leeway', label: 'Deriva', unit: '°' },
  { key: 'alpha', label: 'Ángulo de ataque de la vela', unit: '°' },
  { key: 'drive', label: 'Fuerza propulsora', unit: 'N' },
  { key: 'resistance', label: 'Resistencia total', unit: 'N' },
  { key: 'heelMoment', label: 'Momento escorante', unit: 'N·m' },
  { key: 'rmMax', label: 'Momento adrizante máximo', unit: 'N·m' },
  { key: 'gzMax', label: 'GZ máximo', unit: 'm' },
  { key: 'gm', label: 'GM inicial', unit: 'm' },
  { key: 'capsizeTrimmed', label: 'Viento de vuelco (vela trimada)', unit: 'nudos' },
  { key: 'capsizeFeathered', label: 'Viento de vuelco (en bandera)', unit: 'nudos' },
  { key: 'amaReserve', label: 'Reserva de flotabilidad del patín', unit: '%' },
  { key: 'amaShare', label: 'Empuje de patines en adrizado', unit: '%' },
  { key: 'mass', label: 'Desplazamiento', unit: 'kg' },
  { key: 'draft', label: 'Calado del casco central', unit: 'm' },
  { key: 'freeboard', label: 'Francobordo del casco central', unit: 'm' },
  { key: 'loa', label: 'Eslora total (vela a crujía)', unit: 'm' },
  { key: 'tailMargin', label: 'Margen de estabilidad vela-cola', unit: '% c' },
]

/** Remuestrea una polilínea (y, z) a m puntos equiespaciados en longitud de arco. */
function resample(p: number[], m: number, fallback: [number, number]): number[] {
  const n = p.length / 2
  if (n < 2) return Array.from({ length: m }, () => fallback).flat()
  const s = [0]
  for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]))
  const L = s[n - 1] || 1
  const out: number[] = []
  let j = 0
  for (let k = 0; k < m; k++) {
    const t = (k / (m - 1)) * L
    while (j < n - 2 && s[j + 1] < t) j++
    const u = s[j + 1] > s[j] ? Math.min(1, Math.max(0, (t - s[j]) / (s[j + 1] - s[j]))) : 0
    out.push(p[2 * j] + u * (p[2 * j + 2] - p[2 * j]), p[2 * j + 1] + u * (p[2 * j + 3] - p[2 * j + 1]))
  }
  return out
}

export const STATION_PTS = 15

function hullView(h: Analysis['boat']['main']): HullView {
  const N = 48
  const xs: number[] = []
  const B: number[] = []
  const keelZ: number[] = []
  const deckZ: number[] = []
  let bestX = h.shape.L / 2
  let bestB = -1
  for (let i = 0; i <= N; i++) {
    const xl = (i / N) * h.shape.L
    xs.push(h.x0 + xl)
    const b = h.B(xl)
    B.push(b)
    keelZ.push(h.zBase + h.keel(xl))
    deckZ.push(h.zBase + h.keel(xl) + h.D(xl))
    if (b > bestB) {
      bestB = b
      bestX = xl
    }
  }
  const stationXs: number[] = []
  const stations: number[][] = []
  const NS = 22
  for (let i = 0; i < NS; i++) {
    const xl = h.shape.L * (0.5 - 0.5 * Math.cos((Math.PI * i) / (NS - 1)))
    const zk = h.zBase + h.keel(xl)
    stationXs.push(h.x0 + xl)
    stations.push(resample(sectionPolyline(h, xl), STATION_PTS, [h.yc, zk + Math.max(0, h.D(xl)) / 2]))
  }
  return {
    name: h.name,
    x0: h.x0,
    L: h.shape.L,
    yc: h.yc,
    xs,
    B,
    keelZ,
    deckZ,
    section: sectionPolyline(h, bestX),
    sectionX: h.x0 + bestX,
    stationXs,
    stations,
  }
}

export function toView(a: Analysis): AnalysisView {
  const b = a.boat
  const d = b.design
  const c = a.condition
  const metrics: Record<string, number> = {
    speedKn: c.V / KNOT,
    heel: c.phi / DEG,
    leeway: c.lambda / DEG,
    alpha: c.alpha,
    drive: c.drive,
    resistance: c.resistance.hydroTotal,
    heelMoment: c.heelMoment,
    rmMax: a.stability.rmMax,
    gzMax: a.stability.gzMax,
    gm: a.stability.gm,
    capsizeTrimmed: a.capsize.trimmed / KNOT,
    capsizeFeathered: a.capsize.feathered / KNOT,
    amaReserve: a.amaReserve,
    amaShare: a.upright.buoyancyShare.amas * 100,
    mass: b.mass,
    draft: a.upright.draftMain,
    freeboard: a.upright.freeboardMain,
    loa: b.loa.aligned,
    tailMargin: c.tailMargin,
  }
  const N = d.numeric.sections
  const mh = b.hulls[0]
  const mainSections: MainSection[] = []
  for (let i = 0; i < N; i++) {
    const xl = ((i + 0.5) / N) * mh.shape.L
    const pts = sectionPolyline(mh, xl)
    mainSections.push({ x: mh.x0 + xl, pts, area: pts.length >= 6 ? clipPolygon(pts, 0, 1, a.upright.h).area : 0 })
  }
  return {
    design: d,
    hulls: b.hulls.map(hullView),
    mainSections,
    keel: b.keel,
    rudder: b.rudder,
    bulb: b.bulb,
    mass: b.mass,
    G: b.G,
    massItems: b.massItems,
    loa: b.loa,
    sailDeckZ: b.sailDeckZ,
    sailAssembly: b.sailAssembly,
    amaVolume: b.amaVolume,
    mainVolume: b.mainVolume,
    stability: a.stability,
    upright: a.upright,
    condition: c,
    sailCurves: a.sailCurves,
    tailCurve: a.tailCurve,
    capsize: a.capsize,
    heelArms: a.heelArms,
    amaReserve: a.amaReserve,
    warnings: a.warnings,
    timings: a.timings,
    metrics,
  }
}
