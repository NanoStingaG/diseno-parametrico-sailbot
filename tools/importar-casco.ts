// Genera src/core/data/cascoMicroRuta.ts a partir del modelo 3D del casco con su orza (OBJ o STL).
// Uso: node --experimental-strip-types tools/importar-casco.ts "Casco con Orza_Micro_Ruta.obj"
import { readFileSync, writeFileSync } from 'node:fs'
import { guessFrame, importMesh, parseObj, parseStl, splitShells } from '../src/core/meshHull.ts'

const file = process.argv[2]
if (!file) throw new Error('Falta el fichero OBJ o STL')
const mesh = /\.stl$/i.test(file) ? parseStl(new Uint8Array(readFileSync(file)).buffer) : parseObj(readFileSync(file, 'utf8'))
const shells = splitShells(mesh)
const frame = guessFrame(shells)
const r = importMesh(shells, frame, 'Casco Micro Ruta de la Sal')
console.log('Orientación', frame, 'Casco', r.info, 'Orza', r.keel)
const out = `// Generado con tools/importar-casco.ts a partir de «Casco con Orza_Micro_Ruta» (OBJ/STL). No editar a mano.
import type { FoilAppendage, HullModel } from '../types'

export const MICRO_RUTA_ID = 'micro-ruta-2027'

export const MICRO_RUTA_HULL: HullModel = ${JSON.stringify(r.hull)}

/** Orza del mismo modelo: planta en dos tramos y espesor relativo variable (NACA 00xx). */
export const MICRO_RUTA_KEEL: Partial<FoilAppendage> = ${JSON.stringify(r.keel)}
`
writeFileSync(new URL('../src/core/data/cascoMicroRuta.ts', import.meta.url), out)
