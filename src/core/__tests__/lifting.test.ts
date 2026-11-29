import { describe, it, expect } from 'vitest'
import { LiftingLine } from '../lifting'
import type { Surface } from '../vlm'
import { buildContext, analyze } from '../solver'
import { applyFixed } from '../fixed'
import { defaultDesign } from '../defaults'
import { apparentFlow } from '../wind'
import { naca0012Xfoil, thicknessCorrectedPolars } from '../polars'

/** Línea sustentadora con polar lineal 2π (sin pérdida), flujo uniforme a α. */
function linearCL(surfs: Surface[], zImage: number | null, alphaDeg: number, area: number) {
  const ll = new LiftingLine(surfs, zImage)
  const n = ll.strips.length
  const a = (alphaDeg * Math.PI) / 180
  const sol = ll.solve({
    U: new Float64Array(n).fill(1),
    ai: new Float64Array(n).fill(-a),
    inc: new Float64Array(n),
    re: new Float64Array(n).fill(1e6),
    polar: (_i, ad) => ({ cl: 2 * Math.PI * ((ad * Math.PI) / 180), cd: 0, cm: 0, stalled: false }),
    maxIter: 30,
  })
  let L = 0
  let Di = 0
  ll.strips.forEach((s, i) => {
    const l = sol.Ve[i] * Math.abs(sol.gamma[i]) * s.dz
    L += l
    Di += l * Math.sin(Math.abs(sol.ae[i] + a))
  })
  return { CL: L / (0.5 * area), CDi: Di / (0.5 * area), sol }
}

describe('Línea sustentadora', () => {
  it('ala rectangular AR 6: pendiente y factor de Oswald de la teoría de Prandtl', () => {
    const s: Surface = { name: 'w', xLeRoot: 0, xLeTip: 0, zRoot: -3, zTip: 3, cRoot: 1, cTip: 1, nSpan: 40, nChord: 1 }
    const r = linearCL([s], null, 4, 6)
    const cla = r.CL / ((4 * Math.PI) / 180)
    const e = (r.CL * r.CL) / (Math.PI * 6 * r.CDi)
    // Prandtl (Glauert) para AR 6 rectangular: CLα ≈ 4,6 /rad, e ≈ 0,95
    expect(cla).toBeGreaterThan(4.3)
    expect(cla).toBeLessThan(4.85)
    expect(e).toBeGreaterThan(0.85)
    expect(e).toBeLessThan(1.02)
    expect(r.sol.converged).toBe(true)
  })

  it('semiala con plano imagen = ala completa', () => {
    const full: Surface = { name: 'w', xLeRoot: 0, xLeTip: 0, zRoot: -3, zTip: 3, cRoot: 1, cTip: 1, nSpan: 40, nChord: 1 }
    const half: Surface = { name: 'w', xLeRoot: 0, xLeTip: 0, zRoot: 0, zTip: 3, cRoot: 1, cTip: 1, nSpan: 20, nChord: 1 }
    const a = linearCL([full], null, 5, 6)
    const b = linearCL([half], 0, 5, 3)
    expect(b.CL).toBeCloseTo(a.CL, 2)
  })

  it('la vela del diseño base coincide con el VLM antes de la pérdida', () => {
    const cl = (m: 'llt' | 'vlm') => {
      const d0 = defaultDesign()
      d0.numeric.aeroMethod = m
      const d = applyFixed(d0)
      const { ctx } = buildContext(d)
      const flow = apparentFlow(d.env, 1, 0, 0, ctx.freeboard)
      return [2, 4, 8].map((a) => ctx.sail.evaluate(flow, a, 0, 0).CL)
    }
    const a = cl('llt')
    const b = cl('vlm')
    a.forEach((x, i) => expect(Math.abs(x - b[i]) / b[i]).toBeLessThan(0.12))
  })

  it('converge en pérdida y a 90° con la resistencia de placa plana del alargamiento', () => {
    const d = applyFixed(defaultDesign())
    const { ctx } = buildContext(d)
    const flow = apparentFlow(d.env, 0, 0, 0, ctx.freeboard)
    for (const a of [20, 30, 45, 60, 75, 90]) {
      const r = ctx.sail.evaluate(flow, a, 0, 0)
      expect(Number.isFinite(r.CL)).toBe(true)
      expect(r.anyStall).toBe(true)
    }
    const r90 = ctx.sail.evaluate(flow, 90, 0, 0)
    // vela con imagen: alargamiento efectivo ≈ 9 → cd90 ≈ 1,28 (más la cola)
    expect(r90.CD).toBeGreaterThan(1.1)
    expect(r90.CD).toBeLessThan(1.7)
    expect(Math.abs(r90.CL)).toBeLessThan(0.1)
  })
})

describe('Polares con espesor', () => {
  const ps = { panels: 140, ncrit: 9, iterations: 4 }
  it('t/c = 0,12 reproduce la tabla XFOIL y un perfil más grueso entra en pérdida más tarde', () => {
    const x = naca0012Xfoil()
    const t12 = thicknessCorrectedPolars(0.12, ps)
    expect(t12.at(6, 1e5).cl).toBeCloseTo(x.at(6, 1e5).cl, 6)
    const t18 = thicknessCorrectedPolars(0.18, ps)
    const t09 = thicknessCorrectedPolars(0.09, ps)
    expect(t18.clMax(1e5)).toBeGreaterThan(t09.clMax(1e5))
    // más espesor, más resistencia de perfil a sustentación nula
    expect(t18.at(0, 1e5).cd).toBeGreaterThan(t09.at(0, 1e5).cd)
  }, 30000)
})

describe('Ángulo de la vela optimizado', () => {
  it('a rumbos abiertos busca ángulos grandes (pérdida) y ciñendo no', () => {
    const run = (twa: number) => {
      const d = defaultDesign()
      d.control.mode = 'optimize'
      d.env.twa = twa
      return analyze(d, { skipCurves: true, fast: true }).condition
    }
    const close = run(45)
    const run180 = run(180)
    expect(close.alpha).toBeLessThan(20)
    expect(run180.alpha).toBeGreaterThan(30)
    expect(run180.V).toBeGreaterThan(0.3)
  }, 60000)
})
