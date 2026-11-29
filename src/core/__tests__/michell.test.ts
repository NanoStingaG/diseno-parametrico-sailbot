import { it, expect } from 'vitest'
import { michellCore } from '../water'

it('Michell: casco Wigley (B/L=0.1, T/L=0.0625)', () => {
  const L = 1, B = 0.1, T = 0.0625
  const f = (xl: number, d: number) => {
    const x = 2 * xl / L - 1
    if (d > T) return 0
    return (B / 2) * (1 - x * x) * (1 - (d / T) ** 2)
  }
  const S = 0.148 * L * L
  const fns = [0.2, 0.25, 0.3, 0.35, 0.4, 0.5]
  const speeds = fns.map(fn => fn * Math.sqrt(9.81 * L))
  const t = michellCore(f, L, T, 1000, speeds)
  const cw = t.rw.map((r, i) => r / (0.5 * 1000 * speeds[i] ** 2 * S))
  console.log(fns.map((fn, i) => `Fn ${fn}: Cw=${(cw[i] * 1000).toFixed(3)}e-3`).join('\n'))
  // valores publicados de Michell para Wigley: ~1.5e-3 en Fn 0.3, ~2.5e-3 hacia Fn 0.5 (orden de magnitud)
  expect(cw[2]).toBeGreaterThan(0.5e-3)
  expect(cw[2]).toBeLessThan(3e-3)
})

it('patín seco en adrizado: al escorar y sumergirse genera resistencia por olas', async () => {
  const { analyze } = await import('../solver')
  const { defaultDesign } = await import('../defaults')
  const d = defaultDesign()
  d.ama.z = 0.13
  d.env.tws = 6
  d.control.mode = 'alpha'
  d.control.alpha = 8
  const a = analyze(d, { skipCurves: true })
  // en adrizado los patines no tocan el agua
  expect(a.upright.hulls[1].V + a.upright.hulls[2].V).toBeLessThan(1e-9)
  const c = a.condition
  const lee = c.phi > 0 ? c.resistance.hulls[2] : c.resistance.hulls[1]
  // escorado, el patín de sotavento se moja y hace olas
  expect(lee.wetted).toBeGreaterThan(0)
  expect(lee.wave).toBeGreaterThan(0)
}, 60000)
