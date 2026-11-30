import type { Boat, FoilGeom } from './boat'
import type { HullBody } from './hull'
import { cfITTC, DEG, G as g, interp } from './math'
import { cd90ForAspect, type PolarSet } from './polars'

/** Pendiente de sustentación de un ala de alargamiento bajo (Helmbold), por rad. */
export function helmbold(ar: number): number {
  return (2 * Math.PI * ar) / (2 + Math.sqrt(ar * ar + 4))
}

/** Factor de forma de perfil (Hoerner). */
export function foilFormFactor(tc: number) {
  return 1 + 2 * tc + 60 * tc ** 4
}

/** Factor de forma de cuerpo esbelto (Hoerner), d/L diámetro equivalente / eslora. */
export function bodyFormFactor(dl: number) {
  return 1 + 1.5 * dl ** 1.5 + 7 * dl ** 3
}

export interface FoilLift {
  name: string
  area: number
  /** Alargamiento efectivo (doble del geométrico por el casco como plano imagen) */
  ar: number
  /** Flecha del 1/4 de cuerda (rad) */
  sweep: number
  /** Cuerda media (m) */
  chord: number
  zCP: number
  xCP: number
  /** Polares 2D del perfil */
  polar: PolarSet
  /** Pendiente 2D y resistencia a α = 0 del último Reynolds usado */
  memo?: { re: number; a0: number; cd0: number }
}

function foilLift(f: FoilGeom, polar: PolarSet): FoilLift {
  // casco como plano imagen: alargamiento efectivo doble
  const ar = (2 * f.span * f.span) / Math.max(f.area, 1e-9)
  const xr = f.rootX
  const xt = f.tipX
  return {
    name: f.name,
    area: f.area,
    ar,
    sweep: f.sweep * DEG,
    chord: 0.5 * (f.rootChord + f.tipChord),
    zCP: f.zCP,
    xCP: xr + 0.42 * (xt - xr),
    polar,
  }
}

/**
 * Pendiente de sustentación 3D con flecha (DATCOM, Polhamus): CLα = 2πA / (2 + √(A²(1 + tan²Λ)/κ² + 4)),
 * con κ = a₀/2π la pendiente 2D del perfil relativa a la teórica. Sin flecha y con κ = 1 es la de Helmbold.
 */
export function sweptLiftSlope(ar: number, a0: number, sweepRad: number): number {
  const k = Math.max(0.3, a0 / (2 * Math.PI))
  const t = Math.tan(sweepRad)
  return (2 * Math.PI * ar) / (2 + Math.sqrt((ar * ar * (1 + t * t)) / (k * k) + 4))
}

export interface FoilState {
  /** Ángulo de ataque geométrico (rad) */
  alpha: number
  /** Ángulo de la sección normal al borde de ataque que da el mismo CL en la parte lineal (grados) */
  alphaSection: number
  CL: number
  /** Resistencia de perfil 2D (polar) a ese ángulo menos la de α = 0 */
  dCd: number
  /** Pendiente 3D (por rad) */
  slope: number
  /** Más allá del CL máximo de la polar */
  stalled: boolean
  re: number
}

/**
 * Coeficientes de una orza a un ángulo de ataque α (rad) con la teoría de la flecha simple: la sección
 * normal al 1/4 de cuerda trabaja a αₙ = CLα·α / (a₀·cos Λ) y CL = cos Λ · cl(αₙ). En la parte lineal
 * CL = CLα·α; a ángulos mayores sigue la polar 2D (pérdida, post-pérdida hasta placa plana).
 */
export function foilState(f: FoilLift, alpha: number, re: number): FoilState {
  if (f.memo?.re !== re) f.memo = { re, a0: Math.max(1, f.polar.slope(re)), cd0: f.polar.at(0, re, cd90ForAspect(f.ar)).cd }
  const a0 = f.memo.a0
  const slope = sweptLiftSlope(f.ar, a0, f.sweep)
  const cosL = Math.max(0.3, Math.cos(f.sweep))
  const an = ((slope * alpha) / (a0 * cosL)) / DEG
  const cd90 = cd90ForAspect(f.ar)
  const p = f.polar.at(an, re, cd90)
  return { alpha, alphaSection: an, CL: cosL * p.cl, dCd: Math.max(0, p.cd - f.memo.cd0), slope, stalled: p.stalled, re }
}

export interface SideForceModel {
  keel: FoilLift
  rudder: FoilLift
  hull: { area: number; slope: number; zCP: number; xCP: number }
  e: number
  nu: number
}

export function sideForceModel(
  boat: Boat,
  mainDraft: number,
  mainLwl: number,
  waterZ: number,
  polars: { keel: PolarSet; rudder: PolarSet },
  nu: number,
): SideForceModel {
  const L = Math.max(mainLwl, 0.1)
  const T = Math.max(mainDraft, 0.005)
  return {
    keel: foilLift(boat.keel, polars.keel),
    rudder: foilLift(boat.rudder, polars.rudder),
    // teoría de cuerpo esbelto: CLα = π AR / 2 con AR = 2T/L, área L·T
    hull: { area: L * T, slope: (Math.PI * T) / L, zCP: waterZ - 0.5 * T, xCP: boat.design.hull.L / 2 },
    e: 0.9,
    nu,
  }
}

/**
 * Fuerza lateral del agua (N, hacia barlovento) y su centro, para deriva lambda (rad),
 * escora phi y velocidad V. La quilla y el timón siguen la polar de su perfil (pérdida incluida);
 * el timón trabaja en la estela de la quilla con la deflexión 2CL/(πA).
 */
export function hydroSide(m: SideForceModel, rho: number, V: number, lambda: number, phi: number) {
  const q = 0.5 * rho * V * V
  const ak = Math.atan(Math.tan(lambda) * Math.cos(phi))
  const Vs = Math.max(V, 0.05)
  const keel = foilState(m.keel, ak, (Vs * m.keel.chord) / m.nu)
  const downwash = Math.min(0.6, (2 * keel.slope) / (Math.PI * m.keel.ar))
  const eps = Math.max(-0.6 * Math.abs(ak), Math.min(0.6 * Math.abs(ak), (2 * keel.CL) / (Math.PI * m.keel.ar)))
  const rudder = foilState(m.rudder, ak - eps, (Vs * m.rudder.chord) / m.nu)
  const Lk = q * m.keel.area * keel.CL
  const Lr = q * m.rudder.area * rudder.CL
  const Lh = q * m.hull.area * m.hull.slope * ak
  const F = Lk + Lr + Lh
  const zCLR = F !== 0 ? (Lk * m.keel.zCP + Lr * m.rudder.zCP + Lh * m.hull.zCP) / F : m.keel.zCP
  const xCLR = F !== 0 ? (Lk * m.keel.xCP + Lr * m.rudder.xCP + Lh * m.hull.xCP) / F : m.keel.xCP
  const Dik = q > 0 ? (Lk * Lk) / (q * Math.PI * m.keel.ar * m.e * m.keel.area) : 0
  const Dir = q > 0 ? (Lr * Lr) / (q * Math.PI * m.rudder.ar * m.e * m.rudder.area) : 0
  // resistencia de perfil por la sustentación (y la pérdida) sobre la de deriva nula
  const Dp = q * (m.keel.area * keel.dCd + m.rudder.area * rudder.dCd)
  return { F, Lk, Lr, Lh, zCLR, xCLR, Di: Dik + Dir, Dp, ak, downwash, keel, rudder }
}

export type HydroSide = ReturnType<typeof hydroSide>

/**
 * Deriva necesaria para una fuerza lateral F (N). Si la quilla y el timón no la pueden dar (pérdida),
 * devuelve la deriva de máxima fuerza lateral y saturated = true.
 */
export function leewayFor(m: SideForceModel, rho: number, V: number, F: number, phi: number): { lambda: number; saturated: boolean } {
  const s = F < 0 ? -1 : 1
  const target = Math.abs(F)
  if (target < 1e-12) return { lambda: 0, saturated: false }
  const LMAX = 1.2
  const force = (lam: number) => s * hydroSide(m, rho, V, s * lam, phi).F
  // barrido geométrico de la deriva (la polar no es monótona a bajo Reynolds ni tras la pérdida):
  // primer cruce con la fuerza pedida, o la deriva de máxima fuerza si no se alcanza
  let lo = 0
  let best = 0
  let fBest = 0
  let hi = 0.002
  while (true) {
    const fh = force(hi)
    if (fh >= target) break
    if (fh > fBest) {
      fBest = fh
      best = hi
    }
    if (hi >= LMAX) return { lambda: s * best, saturated: true }
    lo = hi
    hi = Math.min(LMAX, hi * 1.2)
  }
  // bisección en [lo, hi]
  for (let i = 0; i < 40 && hi - lo > 1e-7; i++) {
    const x = 0.5 * (lo + hi)
    if (force(x) >= target) hi = x
    else lo = x
  }
  return { lambda: s * 0.5 * (lo + hi), saturated: false }
}

// ---------- Resistencia por olas: integral de Michell ----------

export interface MichellTable {
  speeds: number[]
  rw: number[]
}

/**
 * Resistencia por olas de un casco esbelto con la integral de Michell, para su flotación
 * en adrizado (nivel de agua waterZ en ejes del barco).
 */
export function michellTable(h: HullBody, waterZ: number, rho: number, speeds: number[], nt = 240): MichellTable {
  const L = h.shape.L
  let Tmax = 0
  for (let i = 0; i <= 200; i++) {
    const xl = (i / 200) * L
    const zk = h.zBase + h.keel(xl)
    Tmax = Math.max(Tmax, waterZ - zk)
  }
  const halfBreadth = (xl: number, depth: number) => {
    const z = waterZ - depth
    const zk = h.zBase + h.keel(xl)
    const zeta = z - zk
    if (zeta <= 0) return 0
    const b = h.B(xl) / 2
    const T = h.T(xl)
    if (T <= 1e-9 || zeta >= T) return b
    const w = (T - zeta) / T
    const n = Math.max(0.5, h.shape.n)
    return b * Math.pow(Math.max(0, 1 - Math.pow(w, n)), 1 / n)
  }
  return michellCore(halfBreadth, L, Tmax, rho, speeds, nt)
}

/** Integral de Michell para una semimanga f(x, profundidad), x de 0 a L. */
export function michellCore(
  halfBreadth: (xl: number, depth: number) => number,
  L: number,
  Tmax: number,
  rho: number,
  speeds: number[],
  NT = 240,
): MichellTable {
  const NX = 240
  const NZ = 10
  const dx = L / NX
  if (Tmax <= 1e-6) return { speeds, rw: speeds.map(() => 0) }
  const dz = Tmax / NZ
  // fx[i][k] = ∂f/∂x en x_i, profundidad z_k
  const xs: number[] = []
  const fx: Float64Array[] = []
  for (let i = 0; i < NX; i++) {
    const xl = (i + 0.5) * dx
    xs.push(xl - L / 2)
    const row = new Float64Array(NZ)
    for (let k = 0; k < NZ; k++) {
      const depth = (k + 0.5) * dz
      row[k] = (halfBreadth(xl + dx / 2, depth) - halfBreadth(xl - dx / 2, depth)) / dx
    }
    fx.push(row)
  }
  const rw = speeds.map((U) => {
    const fn = U / Math.sqrt(g * L)
    if (fn < 0.08) return 0
    const k0 = g / (U * U)
    const lmax = Math.min(40, Math.max(3, Math.sqrt(12 / (k0 * Math.max(Tmax * 0.15, 1e-3)))))
    const tmax = Math.acosh(lmax)
    const dt = tmax / NT
    let sum = 0
    for (let j = 0; j <= NT; j++) {
      const t = j * dt
      const lam = Math.cosh(t)
      const w = j === 0 || j === NT ? 0.5 : 1
      let P = 0
      let Q = 0
      const decay: number[] = []
      for (let k = 0; k < NZ; k++) decay.push(Math.exp(-lam * lam * k0 * (k + 0.5) * dz))
      const kx = lam * k0
      // cos y sen de kx·x_i por recurrencia (x_i equiespaciados)
      let c = Math.cos(kx * xs[0])
      let sn = Math.sin(kx * xs[0])
      const cd = Math.cos(kx * dx)
      const sd = Math.sin(kx * dx)
      for (let i = 0; i < NX; i++) {
        const row = fx[i]
        let s = 0
        for (let k = 0; k < NZ; k++) s += row[k] * decay[k]
        if (s !== 0) {
          s *= dz * dx
          P += s * c
          Q += s * sn
        }
        const c2 = c * cd - sn * sd
        sn = sn * cd + c * sd
        c = c2
      }
      sum += w * (P * P + Q * Q) * lam * lam * dt
    }
    // dos lados del casco: el integrando usa la semimanga f; el factor 4ρg²/(πU²) es para el casco completo
    return ((4 * rho * g * g) / (Math.PI * U * U)) * sum
  })
  return { speeds, rw }
}

/**
 * Resistencia por olas de un patín en función de su inmersión: tablas de Michell a varias alturas de la
 * flotación sobre su quilla (de seco a la cubierta). Sirve para los dos patines a cualquier escora, también
 * cuando en adrizado no tocan el agua.
 */
export interface AmaWaveTables {
  /** altura de la flotación sobre el punto más bajo del patín (m) */
  depths: number[]
  tables: MichellTable[]
}

export function amaWaveTables(h: HullBody, rho: number, speeds: number[], fast = false): AmaWaveTables {
  const L = h.shape.L
  let top = 0
  for (let i = 0; i <= 40; i++) {
    const xl = (i / 40) * L
    top = Math.max(top, h.keel(xl) + h.D(xl))
  }
  const fr = fast ? [0.15, 0.35, 0.6, 1] : [0.1, 0.2, 0.35, 0.5, 0.7, 1]
  const depths = [0, ...fr.map((f) => f * top)]
  // tablas más ligeras que la del casco central: la mitad de velocidades y 160 ángulos de ola
  const sp = speeds.filter((_, i) => i % 2 === 1 || i === speeds.length - 1)
  const tables = depths.map((dep) => (dep <= 0 ? { speeds: sp, rw: sp.map(() => 0) } : michellTable(h, h.zBase + dep, rho, sp, 160)))
  return { depths, tables }
}

/** Rw de un patín con la flotación a una altura depth sobre su quilla y velocidad V (interpolación bilineal). */
export function amaWaveAt(t: AmaWaveTables, depth: number, V: number): number {
  const ds = t.depths
  if (depth <= 0) return 0
  const n = ds.length
  const dd = Math.min(depth, ds[n - 1])
  let k = 0
  while (k < n - 2 && ds[k + 1] < dd) k++
  const w = (dd - ds[k]) / Math.max(1e-12, ds[k + 1] - ds[k])
  const a = interp(t.tables[k].speeds, t.tables[k].rw, V)
  const b = interp(t.tables[k + 1].speeds, t.tables[k + 1].rw, V)
  return (1 - w) * a + w * b
}

export interface HullState {
  V: number
  wetted: number
  lwl: number
  aMax: number
}

export interface ResistanceBreakdown {
  total: number
  friction: number
  wave: number
  appendages: number
  induced: number
  windage: number
  hulls: { name: string; friction: number; wave: number; wetted: number }[]
}

/**
 * Resistencia hidrodinámica al avance (N) a velocidad V con el estado de inmersión de cada casco.
 * waveTables: Michell en adrizado del casco central; se escala con (volumen actual / volumen en adrizado)².
 * ama: tablas de los patines por inmersión y altura de la flotación de cada patín [babor, estribor] sobre su quilla.
 */
export function resistance(
  boat: Boat,
  V: number,
  states: HullState[],
  upright: HullState[],
  waveTables: MichellTable[],
  inducedDrag: number,
  ama?: { tables: AmaWaveTables; depths: [number, number] },
  /** Resistencia de perfil de quilla y timón debida a la sustentación y la pérdida (N) */
  liftProfileDrag = 0,
): Omit<ResistanceBreakdown, 'windage' | 'total'> & { hydroTotal: number } {
  const d = boat.design
  const rho = d.env.rhoWater
  const nu = d.env.nuWater
  const q = 0.5 * rho * V * V
  let friction = 0
  let wave = 0
  const hulls: ResistanceBreakdown['hulls'] = []
  states.forEach((s, i) => {
    if (s.V <= 1e-9 || s.wetted <= 0) {
      hulls.push({ name: boat.hulls[i].name, friction: 0, wave: 0, wetted: 0 })
      return
    }
    const re = (V * s.lwl) / nu
    const deq = Math.sqrt((8 * s.aMax) / Math.PI)
    const ff = bodyFormFactor(deq / Math.max(s.lwl, 1e-3))
    const rf = q * s.wetted * cfITTC(re) * ff
    let rw: number
    if (i > 0 && ama) rw = amaWaveAt(ama.tables, ama.depths[i - 1], V)
    else {
      const ratio = upright[i].V > 1e-9 ? s.V / upright[i].V : 0
      rw = interp(waveTables[i].speeds, waveTables[i].rw, V) * ratio * ratio
    }
    friction += rf
    wave += rw
    hulls.push({ name: boat.hulls[i].name, friction: rf, wave: rw, wetted: s.wetted })
  })
  let app = 0
  for (const f of [boat.keel, boat.rudder]) {
    const c = 0.5 * (f.rootChord + f.tipChord)
    app += q * f.wetted * cfITTC((V * c) / nu) * foilFormFactor(f.thickness)
  }
  app += liftProfileDrag
  if (boat.bulb.enabled) {
    const b = boat.bulb
    app += q * b.wetted * cfITTC((V * b.length) / nu) * bodyFormFactor(b.diameter / b.length)
  }
  const k = d.resistanceFactor
  return {
    friction: friction * k,
    wave: wave * k,
    appendages: app * k,
    induced: inducedDrag * k,
    hulls,
    hydroTotal: (friction + wave + app + inducedDrag) * k,
  }
}
