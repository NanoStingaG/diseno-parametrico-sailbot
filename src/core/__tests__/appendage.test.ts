import { describe, it, expect } from 'vitest'
import { defaultDesign } from '../defaults'
import { applyFixed } from '../fixed'
import { buildBoat } from '../boat'
import { analyze, buildContext } from '../solver'
import { naca63A, nacaSymmetric, sectionProperties, appendageProfile, parseSelig } from '../profile'
import { appendagePolarSet, naca0012Xfoil } from '../polars'
import { foilState, helmbold, hydroSide, leewayFor, sweptLiftSlope, type FoilLift } from '../water'
import { DEG } from '../math'

const maxThickness = (pts: { x: number; y: number }[]) => {
  let best = { t: 0, x: 0 }
  for (const p of pts) if (2 * p.y > best.t) best = { t: 2 * p.y, x: p.x }
  return best
}

describe('perfiles de quilla y timón', () => {
  it('NACA 63A010: 10 % de espesor a un 35 % de la cuerda y borde de salida con espesor', () => {
    const p = naca63A(0.1, 120)
    const m = maxThickness(p)
    expect(m.t).toBeCloseTo(0.1, 2)
    expect(m.x).toBeGreaterThan(0.3)
    expect(m.x).toBeLessThan(0.4)
    expect(p[0].y).toBeCloseTo(0.0029, 4)
    // escala lineal con el espesor
    expect(maxThickness(naca63A(0.12, 120)).t).toBeCloseTo(0.12, 2)
  })

  it('área y perímetro de la sección', () => {
    const s12 = sectionProperties(nacaSymmetric(0.12, 120))
    expect(s12.area).toBeCloseTo(0.685 * 0.12, 2)
    expect(s12.perimeter).toBeGreaterThan(2.0)
    expect(s12.perimeter).toBeLessThan(2.06)
    // el 63A tiene más área que un 00xx del mismo espesor (espesor máximo más atrás, cola recta)
    expect(sectionProperties(naca63A(0.1, 120)).area).toBeGreaterThan(sectionProperties(nacaSymmetric(0.1, 120)).area)
  })

  it('perfil, espesor y flecha llegan a la geometría (ya no se fijan)', () => {
    const d = defaultDesign()
    d.keel.family = 'naca63a'
    d.keel.thickness = 0.1
    d.keel.tipThickness = 0.1
    d.keel.kink!.enabled = false
    d.keel.sweep = 35
    d.rudder.sweep = 10
    const f = applyFixed(d)
    expect(f.keel.profileName).toBe('NACA 63A010')
    expect(f.keel.sweep).toBe(35)
    const b = buildBoat(f)
    expect(b.keel.tipX).toBeCloseTo(d.keel.x - d.keel.span * Math.tan(35 * DEG), 9)
    expect(b.rudder.tipX).toBeLessThan(b.rudder.rootX)
    const b0 = buildBoat(applyFixed({ ...d, keel: { ...d.keel, thickness: 0.12, tipThickness: 0.12 } }))
    // más fino: menos volumen
    expect(b.keel.volume).toBeLessThan(b0.keel.volume)
  })

  it('un perfil cargado sin coordenadas vuelve al NACA 00xx', () => {
    const d = defaultDesign()
    d.keel.family = 'custom'
    expect(applyFixed(d).keel.family).toBe('naca00')
    const dat = 'MI PERFIL\n' + naca63A(0.09, 40).map((p) => `${p.x.toFixed(5)} ${p.y.toFixed(5)}`).join('\n')
    const p = parseSelig(dat)!
    d.keel.profile = p.points
    d.keel.customName = p.name
    d.keel.customThickness = p.thickness
    const f = applyFixed(d)
    expect(f.keel.family).toBe('custom')
    expect(f.keel.profileName).toBe('MI PERFIL')
    expect(f.keel.thickness).toBeCloseTo(0.09, 2)
    expect(appendageProfile(f.keel)).toBe(f.keel.profile)
  })
})

describe('sustentación de los apéndices con flecha y pérdida', () => {
  it('pendiente DATCOM: Helmbold sin flecha y menor con flecha', () => {
    for (const ar of [1, 3, 6]) expect(sweptLiftSlope(ar, 2 * Math.PI, 0)).toBeCloseTo(helmbold(ar), 9)
    expect(sweptLiftSlope(4, 2 * Math.PI, 35 * DEG)).toBeLessThan(sweptLiftSlope(4, 2 * Math.PI, 0))
  })

  const lift = (sweep: number): FoilLift => ({ name: 'q', area: 0.06, ar: 5, sweep: sweep * DEG, chord: 0.15, zCP: 0, xCP: 0, polar: naca0012Xfoil() })

  it('lineal a ángulos pequeños, acotado por cos Λ · cl máx tras la pérdida', () => {
    const re = 3e5
    for (const sw of [0, 35]) {
      const f = lift(sw)
      const s = foilState(f, 2 * DEG, re)
      expect(s.CL).toBeCloseTo(s.slope * 2 * DEG, 1)
      expect(s.stalled).toBe(false)
      let cmax = 0
      for (let a = 0; a <= 40; a += 0.5) cmax = Math.max(cmax, foilState(f, a * DEG, re).CL)
      expect(cmax).toBeLessThanOrEqual(Math.cos(sw * DEG) * naca0012Xfoil().clMax(re) + 1e-9)
      expect(foilState(f, 30 * DEG, re).stalled).toBe(true)
      expect(foilState(f, 30 * DEG, re).dCd).toBeGreaterThan(foilState(f, 2 * DEG, re).dCd)
    }
    // la flecha baja el CL máximo
    const peak = (sw: number) => Math.max(...Array.from({ length: 81 }, (_, i) => foilState(lift(sw), i * 0.5 * DEG, re).CL))
    expect(peak(35)).toBeLessThan(peak(0))
  })

  it('la deriva calculada da la fuerza pedida; si no se puede, se satura', () => {
    const d = applyFixed(defaultDesign())
    const { ctx } = buildContext(d, true)
    const V = 1.2
    for (const F of [0.5, 3, 8]) {
      const r = leewayFor(ctx.side, 1025, V, F, 10 * DEG)
      expect(r.saturated).toBe(false)
      expect(hydroSide(ctx.side, 1025, V, r.lambda, 10 * DEG).F).toBeCloseTo(F, 3)
    }
    expect(leewayFor(ctx.side, 1025, V, 1e5, 0).saturated).toBe(true)
  })

  it('NACA 63A010 con flecha: polares de paneles y equilibrio', () => {
    const d = defaultDesign()
    d.keel.family = 'naca63a'
    d.keel.thickness = 0.1
    d.keel.sweep = 35
    const f = applyFixed(d)
    const set = appendagePolarSet(f, 'keel')
    expect(set.kind).toBe('panel')
    const a0 = set.slope(2e5)
    expect(a0).toBeGreaterThan(5)
    expect(a0).toBeLessThan(7.5)
    const a = analyze(d, { fast: true, skipCurves: true })
    const c = a.condition
    expect(c.V).toBeGreaterThan(0)
    expect(c.lambda).toBeGreaterThan(0)
    expect(c.lambda).toBeLessThan(10 * DEG)
    // con flecha el centro de presión de la quilla se va a popa de la raíz
    expect(a.boat.keel.tipX).toBeLessThan(a.boat.keel.rootX)
  })
})
