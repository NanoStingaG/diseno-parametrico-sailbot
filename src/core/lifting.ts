import { luDecompose, luSolve } from './math'
import type { Surface } from './vlm'

/**
 * Línea sustentadora no lineal (Prandtl, en la forma numérica de Phillips y Snyder) para varias superficies
 * en el mismo plano: la vela y la cola. Igual que el VLM, todo está en el plano y = 0 del sistema de la vela:
 * x a lo largo de la cuerda (hacia el borde de salida), y normal, z en altura.
 *
 * Cada superficie se divide en franjas (reparto en coseno). Cada franja lleva un torbellino de herradura con el
 * tramo ligado en su línea del 1/4 de cuerda y dos estelas rectas hacia +x. El punto de control está en el
 * 1/4 de cuerda del centro de la franja: allí la sustentación sale de la polar 2D del perfil (con su espesor,
 * su Reynolds y la pérdida) al ángulo efectivo, es decir, el geométrico menos el inducido por todas las
 * herraduras (las de la propia superficie, las de la otra y sus imágenes en el plano del mar).
 *
 * Ecuación de cada franja i:  Γ_i = ½ |V_i| c_i c_l(α_ef,i, Re_i),  con α_ef,i = α_geo,i − α_ind,i(Γ).
 * Se resuelve por Newton con búsqueda lineal (y relajación si Newton no mejora), lo que admite la zona
 * de pérdida y la de placa plana a ángulos grandes.
 */
export interface LLStrip {
  surface: number
  chord: number
  /** x del 1/4 de cuerda en el centro de la franja (respecto al eje de giro) */
  xqc: number
  z: number
  dz: number
  z0: number
  z1: number
}

const FAR = 1e4

/** Velocidad inducida por un segmento rectilíneo (Γ = 1) con núcleo regularizado de radio δ. */
function segVelCore(px: number, pz: number, x1: number, z1: number, x2: number, z2: number, delta: number): number {
  // sólo hace falta la componente y (normal al plano); todos los segmentos están en y = 0
  const r1x = px - x1
  const r1z = pz - z1
  const r2x = px - x2
  const r2z = pz - z2
  // r1 × r2 con y = 0: sólo componente y
  const cy = r1z * r2x - r1x * r2z
  const r0x = x2 - x1
  const r0z = z2 - z1
  const l0 = r0x * r0x + r0z * r0z
  const c2 = cy * cy + delta * delta * l0
  const r1 = Math.hypot(r1x, r1z)
  const r2 = Math.hypot(r2x, r2z)
  if (r1 < 1e-12 || r2 < 1e-12 || c2 < 1e-24) return 0
  const k = (r0x * (r1x / r1 - r2x / r2) + r0z * (r1z / r1 - r2z / r2)) / (4 * Math.PI * c2)
  return k * cy
}

/** Velocidad normal en (px, pz) de una herradura de Γ = 1: estela desde +∞ hasta A, tramo ligado A→B y estela de B a +∞. */
function horseshoe(px: number, pz: number, ax: number, az: number, bx: number, bz: number, delta: number) {
  return segVelCore(px, pz, ax + FAR, az, ax, az, delta) + segVelCore(px, pz, ax, az, bx, bz, 0) + segVelCore(px, pz, bx, bz, bx + FAR, bz, delta)
}

export interface LLInput {
  /** velocidad local del aire en cada franja */
  U: Float64Array
  /** ángulo físico del flujo libre respecto a la cuerda de la vela (rad, convención del plano de la vela) */
  ai: Float64Array
  /** giro de la cuerda de la franja respecto a la de la vela (torsión o ángulo de cola), rad */
  inc: Float64Array
  re: Float64Array
  polar: (strip: number, alphaDeg: number, re: number) => { cl: number; cd: number; cm: number; stalled: boolean }
  maxIter: number
}

export interface LLSolution {
  gamma: Float64Array
  /** ángulo físico del flujo efectivo (con el inducido) en el plano de la vela */
  ae: Float64Array
  /** ángulo de ataque efectivo de cada franja (sentido de usuario, rad) */
  aEff: Float64Array
  /** velocidad efectiva */
  Ve: Float64Array
  cl: Float64Array
  pol: { cl: number; cd: number; cm: number; stalled: boolean }[]
  iterations: number
  converged: boolean
}

export class LiftingLine {
  strips: LLStrip[] = []
  /** extremos del tramo ligado de cada franja */
  private ax: Float64Array
  private az: Float64Array
  private bx: Float64Array
  private bz: Float64Array
  /** A[i*n+j]: velocidad normal en el punto de control i por Γ_j = 1 */
  A: Float64Array
  /** signo que convierte Γ en sustentación positiva para α de usuario positivo */
  sgn: number
  zImage: number | null
  /** LU de la línea sustentadora lineal (pendiente 2π) para el arranque */
  private linLU: ReturnType<typeof luDecompose>
  /** última solución convergida, para arrancar desde ella si el flujo apenas ha cambiado */
  warmStart = true
  private last: { gamma: Float64Array; ai: Float64Array; inc: Float64Array; U: Float64Array } | null = null

  constructor(surfaces: Surface[], zImage: number | null) {
    this.zImage = zImage
    const ax: number[] = []
    const az: number[] = []
    const bx: number[] = []
    const bz: number[] = []
    surfaces.forEach((s, si) => {
      for (let j = 0; j < s.nSpan; j++) {
        const t0 = 0.5 * (1 - Math.cos((Math.PI * j) / s.nSpan))
        const t1 = 0.5 * (1 - Math.cos((Math.PI * (j + 1)) / s.nSpan))
        const tm = 0.5 * (t0 + t1)
        const z0 = s.zRoot + t0 * (s.zTip - s.zRoot)
        const z1 = s.zRoot + t1 * (s.zTip - s.zRoot)
        const qc = (t: number) => s.xLeRoot + t * (s.xLeTip - s.xLeRoot) + 0.25 * (s.cRoot + t * (s.cTip - s.cRoot))
        const cm = s.cRoot + tm * (s.cTip - s.cRoot)
        this.strips.push({ surface: si, chord: cm, xqc: qc(tm), z: 0.5 * (z0 + z1), dz: z1 - z0, z0, z1 })
        ax.push(qc(t0))
        az.push(z0)
        bx.push(qc(t1))
        bz.push(z1)
      }
    })
    this.ax = Float64Array.from(ax)
    this.az = Float64Array.from(az)
    this.bx = Float64Array.from(bx)
    this.bz = Float64Array.from(bz)
    const n = this.strips.length
    const cMin = Math.min(...this.strips.map((s) => s.chord))
    this.A = new Float64Array(n * n)
    for (let i = 0; i < n; i++) {
      const p = this.strips[i]
      for (let j = 0; j < n; j++) {
        // Entre superficies distintas la estela de una atraviesa el plano de la otra: la velocidad se promedia
        // en la altura de la franja para representar la lámina de estela continua y no los torbellinos discretos.
        const same = this.strips[j].surface === p.surface
        const sub = same ? 1 : 8
        // núcleo: despreciable en la propia superficie (los puntos de control quedan entre estelas);
        // entre superficies, del orden de la separación de los puntos de promedio
        const delta = same ? 1e-6 * cMin : Math.max(1e-6, 0.5 * (p.dz / sub))
        let v = 0
        for (let k = 0; k < sub; k++) {
          const z = sub === 1 ? p.z : p.z0 + ((k + 0.5) / sub) * (p.z1 - p.z0)
          v += horseshoe(p.xqc, z, this.ax[j], this.az[j], this.bx[j], this.bz[j], delta)
          if (zImage !== null) v += horseshoe(p.xqc, z, this.bx[j], 2 * zImage - this.bz[j], this.ax[j], 2 * zImage - this.az[j], delta)
        }
        this.A[i * n + j] = v / sub
      }
    }
    let s = 0
    for (let k = 0; k < n * n; k++) s += this.A[k]
    this.sgn = s >= 0 ? 1 : -1
    // línea sustentadora lineal: (I + sgn·½·c·2π·A) Γ = sgn·½·c·2π·U·α_geo
    const M = new Float64Array(n * n)
    for (let i = 0; i < n; i++) {
      const k = this.sgn * 0.5 * this.strips[i].chord * 2 * Math.PI
      for (let j = 0; j < n; j++) M[i * n + j] = k * this.A[i * n + j]
      M[i * n + i] += 1
    }
    this.linLU = luDecompose(M, n)
  }

  solve(inp: LLInput): LLSolution {
    const n = this.strips.length
    const { U, ai, inc, re, polar } = inp
    const A = this.A
    const sg = this.sgn
    const gamma = new Float64Array(n)
    const w = new Float64Array(n)
    const ae = new Float64Array(n)
    const aEff = new Float64Array(n)
    const Ve = new Float64Array(n)
    const cl = new Float64Array(n)
    const dcl = new Float64Array(n)
    const dadw = new Float64Array(n)
    const dVdw = new Float64Array(n)
    const pol: LLSolution['pol'] = new Array(n)
    const R = new Float64Array(n)
    const scale = new Float64Array(n)
    for (let i = 0; i < n; i++) scale[i] = Math.max(1e-9, 0.5 * U[i] * this.strips[i].chord)

    /** Residuo para un Γ dado; con deriv calcula también dcl/dα (para el jacobiano). */
    const residual = (g: Float64Array, deriv: boolean) => {
      let err = 0
      for (let i = 0; i < n; i++) {
        let s = 0
        for (let j = 0; j < n; j++) s += A[i * n + j] * g[j]
        w[i] = s
      }
      for (let i = 0; i < n; i++) {
        const X = U[i] * Math.cos(ai[i])
        const Y = U[i] * Math.sin(ai[i]) + w[i]
        ae[i] = Math.atan2(Y, X)
        Ve[i] = Math.hypot(X, Y)
        aEff[i] = -(ae[i] + inc[i])
        const aDeg = (aEff[i] * 180) / Math.PI
        const p = polar(i, aDeg, re[i])
        pol[i] = p
        cl[i] = p.cl
        R[i] = g[i] - sg * 0.5 * Ve[i] * this.strips[i].chord * p.cl
        err = Math.max(err, Math.abs(R[i]) / scale[i])
        if (deriv) {
          const h = 0.25
          const d = (polar(i, aDeg + h, re[i]).cl - polar(i, aDeg - h, re[i]).cl) / ((2 * h * Math.PI) / 180)
          dcl[i] = d
          dadw[i] = -X / Math.max(1e-12, X * X + Y * Y)
          dVdw[i] = Y / Math.max(1e-12, Ve[i])
        }
      }
      return err
    }

    // Arranque. Si el flujo casi no ha cambiado desde la última solución convergida (iteraciones de deriva y
    // escora del equilibrio), se parte de ella. Si no, de la línea sustentadora lineal más un paso de punto fijo
    // con la polar (así el ángulo inducido de partida es razonable también en pérdida y a ángulos grandes).
    const L = this.last
    let warm = false
    if (L && this.warmStart) {
      warm = true
      for (let i = 0; i < n && warm; i++) {
        if (Math.abs(ai[i] - L.ai[i]) > 0.01 || Math.abs(inc[i] - L.inc[i]) > 1e-9 || Math.abs(U[i] - L.U[i]) > 0.05 * U[i]) warm = false
      }
    }
    if (warm && L) {
      for (let i = 0; i < n; i++) gamma[i] = L.gamma[i] * (U[i] / Math.max(1e-9, L.U[i]))
    } else {
      const rhs = new Float64Array(n)
      for (let i = 0; i < n; i++) rhs[i] = sg * 0.5 * this.strips[i].chord * 2 * Math.PI * U[i] * Math.sin(-(ai[i] + inc[i]))
      const g = luSolve(this.linLU, rhs)
      residual(g, false)
      for (let i = 0; i < n; i++) gamma[i] = sg * 0.5 * Ve[i] * this.strips[i].chord * cl[i]
    }
    let err = residual(gamma, true)
    let iter = 0
    let converged = err < 1e-5
    const J = new Float64Array(n * n)
    const trial = new Float64Array(n)
    const maxIter = Math.max(1, inp.maxIter)
    for (; iter < maxIter && !converged; iter++) {
      for (let i = 0; i < n; i++) {
        const k = -sg * 0.5 * this.strips[i].chord * (Ve[i] * dcl[i] * dadw[i] + dVdw[i] * cl[i])
        for (let j = 0; j < n; j++) J[i * n + j] = k * A[i * n + j]
        J[i * n + i] += 1
      }
      const step = luSolve(luDecompose(J, n), Float64Array.from(R, (r) => -r))
      const g0 = Float64Array.from(gamma)
      const err0 = err
      let accepted = false
      for (let t = 1; t >= 1 / 16; t /= 2) {
        for (let i = 0; i < n; i++) trial[i] = g0[i] + t * (Number.isFinite(step[i]) ? step[i] : 0)
        const e = residual(trial, false)
        if (e < err0) {
          gamma.set(trial)
          err = e
          accepted = true
          break
        }
      }
      if (!accepted) {
        // Newton no mejora (pendiente de la polar negativa en pérdida): punto fijo relajado
        residual(g0, false)
        for (let i = 0; i < n; i++) gamma[i] = g0[i] - 0.3 * R[i]
        err = residual(gamma, false)
      }
      converged = err < 1e-4
      // jacobiano y estado consistentes con el Γ aceptado
      err = residual(gamma, true)
    }
    const ok = converged || err < 1e-4
    this.last = ok ? { gamma: Float64Array.from(gamma), ai: Float64Array.from(ai), inc: Float64Array.from(inc), U: Float64Array.from(U) } : null
    return { gamma, ae, aEff, Ve, cl, pol, iterations: iter + 1, converged: ok }
  }
}
