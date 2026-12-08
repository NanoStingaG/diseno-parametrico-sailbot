import { describe, it, expect } from 'vitest'
import { defaultDesign } from '../defaults'
import { applyFixed } from '../fixed'
import { buildBoat } from '../boat'
import { hullTotalVolume, makeHull, sectionPolyline } from '../hull'
import { MICRO_RUTA_HULL } from '../data/cascoMicroRuta'
import { importMesh, splitShells, guessFrame, parseObj } from '../meshHull'
import { effectiveThickness, foilStations, stationAt } from '../profile'
import { normalizeDesign } from '../../ui/io'

/** Caja de a × b × c centrada en (cx, cy, cz) en formato OBJ. */
function box(a: number, b: number, c: number, cx: number, cy: number, cz: number, off: number): string {
  const v: string[] = []
  for (const x of [-a / 2, a / 2]) for (const y of [-b / 2, b / 2]) for (const z of [-c / 2, c / 2]) v.push(`v ${cx + x} ${cy + y} ${cz + z}`)
  const f = [
    [1, 2, 4, 3],
    [5, 7, 8, 6],
    [1, 5, 6, 2],
    [3, 4, 8, 7],
    [1, 3, 7, 5],
    [2, 6, 8, 4],
  ].map((q) => `f ${q.map((i) => i + off).join(' ')}`)
  return [...v, ...f].join('\n')
}

describe('casco y orza del modelo 3D', () => {
  it('el casco del modelo tiene las medidas del fichero (2,35 × 0,225 m, 60 L)', () => {
    const h = makeHull('c', { ...defaultDesign().hull }, 0, 0, 0)
    expect(h.model).toBe(MICRO_RUTA_HULL)
    expect(h.shape.L).toBeCloseTo(2.35, 3)
    let B = 0
    for (let i = 0; i <= 100; i++) B = Math.max(B, h.B((i / 100) * 2.35))
    expect(B).toBeCloseTo(0.225, 2)
    // volumen de la malla: 60,36 L
    expect(hullTotalVolume(h, 200)).toBeCloseTo(0.0604, 3)
    expect(sectionPolyline(h, 1.175).length).toBeGreaterThan(20)
  })

  it('la orza en dos tramos: área, espesor variable y centro de presión', () => {
    const d = applyFixed(defaultDesign())
    const b = buildBoat(d)
    const k = b.keel
    expect(k.kinked).toBe(true)
    expect(k.stations).toHaveLength(3)
    // área lateral de la malla ≈ 0,21 m²
    expect(k.area).toBeGreaterThan(0.19)
    expect(k.area).toBeLessThan(0.23)
    // espesor absoluto casi constante (≈ 4 cm): t/c de 7,5 % en la raíz a 22 % en la punta
    const st = foilStations(d.keel)
    const mid = stationAt(st, 0.2)
    expect(mid.tc * mid.chord).toBeGreaterThan(0.035)
    expect(mid.tc * mid.chord).toBeLessThan(0.045)
    expect(effectiveThickness(d.keel)).toBeGreaterThan(0.09)
    expect(effectiveThickness(d.keel)).toBeLessThan(0.14)
    // con la raíz tan ancha, la carga se acerca a la raíz: centro de presión por encima de 0,42 de la envergadura
    expect(b.keel.rootZ - k.zCP).toBeLessThan(0.42 * k.span)
    expect(k.tipX).toBeLessThan(k.rootX)
  })

  it('sin quiebro y con espesor constante la orza es la de antes', () => {
    const d = applyFixed(defaultDesign())
    d.keel = { ...d.keel, kink: { ...d.keel.kink!, enabled: false }, tipThickness: d.keel.thickness }
    const k = buildBoat(d).keel
    expect(k.area).toBeCloseTo(0.5 * (d.keel.rootChord + d.keel.tipChord) * d.keel.span, 12)
    expect(k.zCP).toBeCloseTo(k.rootZ - 0.42 * k.span, 12)
    expect(k.thickness).toBe(d.keel.thickness)
  })

  it('un diseño guardado antes sigue con casco paramétrico y orza trapecial', () => {
    const old = JSON.parse(JSON.stringify(defaultDesign()))
    delete old.hull.model
    delete old.keel.kink
    delete old.keel.tipThickness
    old.keel.thickness = 0.1
    const d = applyFixed(normalizeDesign(old))
    expect(d.hull.model).toBeNull()
    expect(d.keel.kink!.enabled).toBe(false)
    expect(d.keel.tipThickness).toBe(0.1)
  })

  it('patines de tubo circular con puntas de 30 cm como máximo', () => {
    const d = applyFixed(defaultDesign())
    const a = buildBoat(d).amaStbd
    expect(d.ama.section).toBe('circle')
    const L = a.shape.L
    const R = d.ama.B.q2 / 2
    // tubo de diámetro constante fuera de las puntas
    for (const x of [0.3, 0.5, L / 2, L - 0.3]) expect(a.B(x)).toBeCloseTo(2 * R, 9)
    // en punta, y sin quiebro al empalmar
    expect(a.B(0)).toBeLessThan(1e-9)
    expect(a.B(L)).toBeLessThan(1e-9)
    expect(a.B(0.29)).toBeGreaterThan(2 * R * 0.99)
    expect(a.B(0.15)).toBeLessThan(2 * R)
    // eje recto: el centro de la sección siempre a la altura R
    for (const x of [0.05, 0.2, L / 2]) expect(a.keel(x) + a.B(x) / 2).toBeCloseTo(R, 9)
    // sección circular de área πR²
    const poly = sectionPolyline(a, L / 2)
    let A = 0
    for (let i = 0; i < poly.length / 2; i++) {
      const j = (i + 1) % (poly.length / 2)
      A += poly[2 * i] * poly[2 * j + 1] - poly[2 * j] * poly[2 * i + 1]
    }
    expect(Math.abs(A) / 2).toBeCloseTo(Math.PI * R * R, 3)
    // las puntas no pasan de 30 cm aunque se pida más
    const big = applyFixed({ ...defaultDesign(), ama: { ...defaultDesign().ama, tipLength: 0.6 } })
    expect(big.ama.tipLength).toBe(0.3)
    // definido por volumen: el diámetro sale del volumen elegido
    const dv = applyFixed({ ...defaultDesign(), ama: { ...defaultDesign().ama, volumeMode: true, targetVolume: 0.02 } })
    expect(buildBoat(dv).amaVolume).toBeCloseTo(0.02, 4)
  })

  it('casco central y orza pesan como una sola partida; vela en el centro del casco', () => {
    const d = defaultDesign()
    const names = d.mass.items.map((i) => i.name)
    expect(names).toContain('Casco central y orza')
    expect(names).not.toContain('Quilla')
    expect(d.sail.x).toBe(1.175)
  })

  it('importa una malla: casco y orza como piezas aparte, en milímetros', () => {
    // casco caja 2000 × 200 × 200 mm y orza 300 × 20 × 400 mm colgando
    const obj = [box(2000, 200, 200, 0, 0, 100, 0), box(300, 20, 400, 100, 0, -200, 8)].join('\n')
    const sh = splitShells(parseObj(obj))
    expect(sh).toHaveLength(2)
    const fr = guessFrame(sh)
    expect(fr.scale).toBe(0.001)
    expect(fr.up).toBe(1)
    const r = importMesh(sh, fr, 'caja')
    expect(r.hull.L).toBeCloseTo(2, 6)
    expect(r.info.B).toBeCloseTo(0.2, 3)
    expect(r.info.volume).toBeCloseTo(0.08, 6)
    expect(r.keel?.span).toBeCloseTo(0.4, 2)
    expect(r.keel?.rootChord).toBeCloseTo(0.3, 2)
    expect(r.keel?.kink?.enabled).toBe(false)
  })
})
