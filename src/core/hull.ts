import { pchip } from './math'
import type { HullModel, HullShape } from './types'
import { MICRO_RUTA_HULL, MICRO_RUTA_ID } from './data/cascoMicroRuta'

/** Modelos de casco incluidos en la herramienta. */
export const HULL_MODELS: Record<string, HullModel> = { [MICRO_RUTA_ID]: MICRO_RUTA_HULL }

/** Tabla del modelo 3D de una forma, o null si es paramétrica. */
export function resolveHullModel(shape: HullShape): HullModel | null {
  const m = shape.model
  if (!m) return null
  if (typeof m === 'string') return HULL_MODELS[m] ?? null
  return Array.isArray(m.x) && m.x.length >= 3 && Array.isArray(m.hb) ? m : null
}

/** Un casco colocado en el sistema del barco. */
export interface HullBody {
  name: string
  shape: HullShape
  /** x de la popa del casco */
  x0: number
  /** y de la crujía del casco */
  yc: number
  /** z del punto más bajo de su quilla */
  zBase: number
  B: (xl: number) => number
  T: (xl: number) => number
  D: (xl: number) => number
  /** Altura de la quilla sobre zBase en xl */
  keel: (xl: number) => number
  /** Calado máximo de la forma (flotación de diseño sobre zBase) */
  Tmax: number
  /** Semimanga a una altura zeta sobre zBase (m) */
  halfBreadth: (xl: number, zeta: number) => number
  /** Media sección de estribor (y, altura sobre la quilla local) desde la quilla hasta la cubierta */
  halfSection: (xl: number) => number[]
  /** Tabla de secciones si el casco viene de un modelo 3D */
  model: HullModel | null
}

export function effectiveStations(s: HullShape) {
  const q3B = s.symmetric ? s.B.q1 : s.B.q3
  const q3T = s.symmetric ? s.T.q1 : s.T.q3
  const q3D = s.symmetric ? s.D.q1 : s.D.q3
  return {
    B: [0, s.B.q1, s.B.q2, q3B, 0],
    T: [0, s.T.q1, s.T.q2, q3T, 0],
    D: [s.D.q1, s.D.q1, s.D.q2, q3D, q3D],
  }
}

export function makeHull(name: string, shape: HullShape, x0: number, yc: number, zBase: number): HullBody {
  const model = resolveHullModel(shape)
  if (model) return makeModelHull(name, { ...shape, L: model.L }, model, x0, yc, zBase)
  if (shape.section === 'circle') return makeCircularHull(name, shape, x0, yc, zBase)
  const L = shape.L
  const xs = [0, L / 4, L / 2, (3 * L) / 4, L]
  const st = effectiveStations(shape)
  const Bf = pchip(xs, st.B)
  const Tf = pchip(xs, st.T)
  const Df = pchip(xs, st.D)
  const Tmax = Math.max(...st.T)
  const B = (xl: number) => Math.max(0, Bf(xl))
  const T = (xl: number) => Math.max(0, Tf(xl))
  const D = (xl: number) => Math.max(Df(xl), Tf(xl))
  const keel = (xl: number) => Tmax - Math.max(0, Tf(xl))
  const n = Math.max(0.5, shape.n)
  return {
    name,
    shape,
    x0,
    yc,
    zBase,
    B,
    T,
    D,
    keel,
    Tmax,
    model: null,
    halfBreadth: (xl, zeta) => {
      const z = zeta - keel(xl)
      if (z <= 0) return 0
      const b = B(xl) / 2
      const t = T(xl)
      if (t <= 1e-9 || z >= t) return b
      const w = (t - z) / t
      return b * Math.pow(Math.max(0, 1 - Math.pow(w, n)), 1 / n)
    },
    halfSection: (xl) => {
      const b = B(xl) / 2
      const t = T(xl)
      const half: number[] = []
      if (t > 1e-6) {
        for (let i = 0; i <= SECTION_PTS; i++) {
          const a = (i / SECTION_PTS) * (Math.PI / 2)
          const y = b * Math.pow(Math.sin(a), 2 / n)
          const w = t * Math.pow(Math.cos(a), 2 / n)
          half.push(y, t - w)
        }
      } else {
        half.push(0, 0, b, 0)
      }
      half.push(b, D(xl))
      return half
    },
  }
}

const CIRCLE_PTS = 16

/**
 * Radio de un tubo de radio R con puntas de longitud Le en ojiva tangente: a una distancia u de la punta,
 * r = √(ρ² − (Le − u)²) + R − ρ con ρ = (R² + Le²)/(2R). Acaba en punta (r = 0 en u = 0) y empalma con el tubo
 * sin quiebro (r = R y pendiente nula en u = Le).
 */
export function ogiveRadius(u: number, R: number, Le: number): number {
  if (u <= 0 || R <= 0) return 0
  if (u >= Le) return R
  const rho = (R * R + Le * Le) / (2 * R)
  return Math.max(0, Math.sqrt(Math.max(0, rho * rho - (Le - u) ** 2)) + R - rho)
}

/**
 * Patín de tubo: sección circular de diámetro constante B (el de L/2) y puntas de proa y popa en ojiva de longitud
 * tipLength. El eje es recto y horizontal a la altura del radio, de modo que el fondo del tubo está en zBase.
 */
function makeCircularHull(name: string, shape: HullShape, x0: number, yc: number, zBase: number): HullBody {
  const L = shape.L
  const R = Math.max(0, shape.B.q2) / 2
  const Le = Math.min(L / 2, Math.max(0.001, shape.tipLength ?? 0.3))
  const inside = (xl: number) => xl >= 0 && xl <= L
  const r = (xl: number) => (inside(xl) ? ogiveRadius(Math.min(xl, L - xl), R, Le) : 0)
  const Rmax = R
  const D = (xl: number) => 2 * r(xl)
  const keel = (xl: number) => Rmax - r(xl)
  return {
    name,
    shape,
    x0,
    yc,
    zBase,
    B: D,
    T: D,
    D,
    keel,
    Tmax: 2 * Rmax,
    model: null,
    halfBreadth: (xl, zeta) => {
      const Rx = r(xl)
      const z = zeta - Rmax
      return Math.abs(z) >= Rx ? 0 : Math.sqrt(Rx * Rx - z * z)
    },
    halfSection: (xl) => {
      const Rx = r(xl)
      const half: number[] = []
      for (let i = 0; i <= CIRCLE_PTS; i++) {
        const a = (i / CIRCLE_PTS) * Math.PI
        half.push(Rx * Math.sin(a), Rx - Rx * Math.cos(a))
      }
      return half
    },
  }
}

/**
 * Casco de un modelo 3D: interpolación lineal entre estaciones de la altura del fondo, la de la cubierta y la
 * semimanga en cada nivel normalizado entre ambas.
 */
function makeModelHull(name: string, shape: HullShape, m: HullModel, x0: number, yc: number, zBase: number): HullBody {
  const nx = m.x.length
  const ns = m.s.length
  const locate = (xl: number) => {
    if (xl <= m.x[0]) return { i: 0, w: 0 }
    if (xl >= m.x[nx - 1]) return { i: nx - 2, w: 1 }
    let i = Math.min(nx - 2, Math.max(0, Math.floor((xl / m.L) * (nx - 1))))
    while (i > 0 && m.x[i] > xl) i--
    while (i < nx - 2 && m.x[i + 1] < xl) i++
    return { i, w: (xl - m.x[i]) / Math.max(1e-12, m.x[i + 1] - m.x[i]) }
  }
  const lerp = (a: number[], xl: number) => {
    const { i, w } = locate(xl)
    return (1 - w) * a[i] + w * a[i + 1]
  }
  const row = (xl: number) => {
    const { i, w } = locate(xl)
    return m.s.map((_, k) => (1 - w) * m.hb[i][k] + w * m.hb[i + 1][k])
  }
  const inside = (xl: number) => xl >= 0 && xl <= m.L
  const keel = (xl: number) => lerp(m.zBot, Math.min(Math.max(xl, 0), m.L))
  const D = (xl: number) => (inside(xl) ? Math.max(0, lerp(m.zTop, xl) - lerp(m.zBot, xl)) : 0)
  const B = (xl: number) => (inside(xl) ? 2 * Math.max(...row(xl)) : 0)
  let Tmax = 0
  for (let i = 0; i < nx; i++) Tmax = Math.max(Tmax, m.zTop[i])
  return {
    name,
    shape,
    x0,
    yc,
    zBase,
    B,
    T: D,
    D,
    keel,
    Tmax,
    model: m,
    halfBreadth: (xl, zeta) => {
      if (!inside(xl)) return 0
      const zb = keel(xl)
      const d = D(xl)
      if (d <= 1e-9) return 0
      const s = (zeta - zb) / d
      if (s < 0 || s > 1) return 0
      const r = row(xl)
      let k = 0
      while (k < ns - 2 && m.s[k + 1] < s) k++
      const w = (s - m.s[k]) / Math.max(1e-12, m.s[k + 1] - m.s[k])
      return (1 - w) * r[k] + w * r[k + 1]
    },
    halfSection: (xl) => {
      if (!inside(xl)) return []
      const d = D(xl)
      const r = row(xl)
      const half: number[] = [0, 0]
      for (let k = 0; k < ns; k++) half.push(r[k], m.s[k] * d)
      return half
    },
  }
}

const SECTION_PTS = 12

/**
 * Polilínea de la sección (y, z) en coordenadas del barco, de cubierta babor a cubierta estribor.
 * En un casco paramétrico es una superelipse bajo la flotación de diseño y costados verticales por encima;
 * en un casco de modelo 3D, la sección de su tabla.
 */
export function sectionPolyline(h: HullBody, xl: number): number[] {
  const b = h.B(xl) / 2
  const D = h.D(xl)
  const zk = h.zBase + h.keel(xl)
  if (b <= 1e-6 || D <= 1e-6) return []
  // media sección estribor desde la quilla hasta cubierta
  const half = h.halfSection(xl)
  const pts: number[] = []
  // babor: recorrer half al revés con y negativa
  for (let i = half.length - 2; i >= 0; i -= 2) pts.push(h.yc - half[i], zk + half[i + 1])
  for (let i = 2; i < half.length; i += 2) pts.push(h.yc + half[i], zk + half[i + 1])
  return pts
}

/** Recorta un polígono cerrado (y,z) con a*y + b*z <= c. Devuelve área y centroide. */
export function clipPolygon(p: number[], a: number, b: number, c: number) {
  const n = p.length / 2
  const out: number[] = []
  if (n < 3) return { area: 0, cy: 0, cz: 0, poly: out }
  for (let i = 0; i < n; i++) {
    const y1 = p[2 * i]
    const z1 = p[2 * i + 1]
    const j = (i + 1) % n
    const y2 = p[2 * j]
    const z2 = p[2 * j + 1]
    const s1 = a * y1 + b * z1 - c
    const s2 = a * y2 + b * z2 - c
    if (s1 <= 0) out.push(y1, z1)
    if ((s1 <= 0) !== (s2 <= 0)) {
      const t = s1 / (s1 - s2)
      out.push(y1 + t * (y2 - y1), z1 + t * (z2 - z1))
    }
  }
  const m = out.length / 2
  let A = 0
  let Cy = 0
  let Cz = 0
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m
    const cr = out[2 * i] * out[2 * j + 1] - out[2 * j] * out[2 * i + 1]
    A += cr
    Cy += (out[2 * i] + out[2 * j]) * cr
    Cz += (out[2 * i + 1] + out[2 * j + 1]) * cr
  }
  A /= 2
  if (Math.abs(A) < 1e-14) return { area: 0, cy: 0, cz: 0, poly: out }
  return { area: Math.abs(A), cy: Cy / (6 * A), cz: Cz / (6 * A), poly: out }
}

/** Longitud de la polilínea abierta por debajo de a*y + b*z <= c (perímetro mojado). */
export function clipPolylineLength(p: number[], a: number, b: number, c: number): number {
  let L = 0
  for (let i = 0; i + 3 < p.length; i += 2) {
    const y1 = p[i]
    const z1 = p[i + 1]
    const y2 = p[i + 2]
    const z2 = p[i + 3]
    const s1 = a * y1 + b * z1 - c
    const s2 = a * y2 + b * z2 - c
    const seg = Math.hypot(y2 - y1, z2 - z1)
    if (s1 <= 0 && s2 <= 0) L += seg
    else if (s1 <= 0 || s2 <= 0) {
      const t = s1 / (s1 - s2)
      L += s1 <= 0 ? seg * t : seg * (1 - t)
    }
  }
  return L
}

/** Volumen total encerrado por un casco hasta su cubierta (m³). */
export function hullTotalVolume(h: HullBody, N = 80): number {
  const dx = h.shape.L / N
  let V = 0
  for (let i = 0; i < N; i++) {
    const xl = (i + 0.5) * dx
    const poly = sectionPolyline(h, xl)
    if (poly.length < 6) continue
    const r = clipPolygon(poly, 0, 1, 1e9)
    V += r.area * dx
  }
  return V
}

/** Escala manga y calado de una forma para alcanzar un volumen objetivo (hasta cubierta). */
export function scaleShapeToVolume(shape: HullShape, target: number): HullShape {
  const make = (s: number): HullShape => ({
    ...shape,
    B: { q1: shape.B.q1 * s, q2: shape.B.q2 * s, q3: shape.B.q3 * s },
    T: { q1: shape.T.q1 * s, q2: shape.T.q2 * s, q3: shape.T.q3 * s },
  })
  const vol = (s: number) => hullTotalVolume(makeHull('tmp', make(s), 0, 0, 0), 40)
  let lo = 0.05
  let hi = 5
  if (vol(hi) < target) return make(hi)
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (lo + hi)
    if (vol(mid) < target) lo = mid
    else hi = mid
  }
  return make(0.5 * (lo + hi))
}
