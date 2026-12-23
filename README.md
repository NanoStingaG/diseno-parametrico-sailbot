# Diseño paramétrico del trimarán · Micro Ruta de la Sal 2027

Herramienta web para diseñar el velero autónomo (trimarán con vela rígida y ala de cola) del equipo.
Al cambiar un parámetro, la aplicación recalcula el equilibrio del barco: velocidad, escora, deriva, ángulo
de ataque de la vela, fuerzas, estabilidad y avisos.

Todo el cálculo se hace en el navegador, en Web Workers (no hay servidor). Los diseños se guardan en el
propio navegador, en archivos JSON o en un enlace que se puede pasar a los compañeros.

## Ventanas (versión 3)

Todas las velocidades de viento se dan en nudos. Los avisos del cálculo están en el icono de la barra de
ventanas, y cada número del panel de resultados explica qué es al pasar el ratón o pulsarlo.

- **Principal**: el barco en cuatro vistas a la misma escala y en proyección europea (perfil, vista desde popa
  con la escora, planta y perspectiva), con las fuerzas; resumen de resultados; curva GZ con los brazos
  escorantes de la vela (viento actual, racha ×1,4, vela a máxima fuerza y en bandera), escora de equilibrio,
  brazo adrizante restante y área de reserva; roseta de fuerzas en planta con todas sus componentes.
- **Curvas de diseño**, agrupadas por áreas: aerodinámica (vela y cola en la condición actual de −4 a 90°,
  carga en altura, momento en el eje, curva ángulo de cola → α y polares del perfil hasta 90°), resistencia
  por componentes, VPP (polar de velocidades e inmersión de los patines frente al viento), hidrostática
  (patines frente a la escora, calado, francobordo, GM y KM) y sensibilidad (tornado).
- **Parámetros**: los parámetros de diseño en grupos desplegables (casco central con el modelo 3D incluido, un OBJ / STL
  cargado o la forma paramétrica; patines, quilla y bulbo, timón, vela
  con el espesor del perfil NACA 00xx; quilla y timón con su perfil NACA 00xx, NACA 63A-0xx o `.dat`, espesor y flecha, cola, viento y manejo de la vela), la carga del perfil `.dat` y de
  varias polares (XFOIL o CSV, una por Reynolds).
- **Centro de gravedad**: todas las partidas de peso, con su posición en perfil y planta (área de cada punto
  proporcional a su masa). Vela, cola, contrapeso y bulbo se colocan solos. El CG que sale de aquí es el que
  usa el resto de la herramienta.
- **Resolución**: método aerodinámico (línea sustentadora o VLM de verificación), franjas, plano imagen,
  iteraciones, origen de las polares, método 2D, Ncrit y secciones hidrostáticas; franjas de la vela, caja
  de cuadernas y curva de áreas del casco central, y tiempos.
- **Optimización**: optimizador (Nelder-Mead con las variables en grupos desplegables, también el ángulo de
  ataque de la vela de 0 a 90°, o el ángulo optimizado en cada condición), barrido de un parámetro, mapa de
  dos parámetros y comparación de variantes.
- **Flujo y teoría**: diagrama del cálculo coloreado por áreas; cada bloque abre su base teórica con
  ecuaciones, método numérico, hipótesis, límites, referencias y cómo se ha comprobado.

Los valores por defecto son de ejemplo: sustitúyelos por los del barco real.

El botón **Exportar CSV** de la cabecera abre una ventana para elegir qué se exporta: los indicadores, los pesos y la
curva GZ del diseño actual, y todos los resultados de la ventana de Optimización (base frente a óptimo, todas las
evaluaciones, polar de velocidades, barrido, mapa y variantes). Sale un CSV por resultado o uno solo con todo.

## Modelo físico (resumen)

- **Polares 2D**: tabla de XFOIL 6.99 del NACA 0012 (10 Reynolds, Ncrit 9), corregida por espesor para otros
  NACA 00xx con el método de paneles propio; polares cargadas por el usuario; o el método de paneles 2D
  (Hess-Smith + capa límite integral: Thwaites, transición eⁿ, Head, Squire-Young, acoplamiento por
  transpiración y pérdida de Kirchhoff) para cualquier perfil `.dat`. Interpolación en α y log(Re), y placa
  plana hasta 90° con la resistencia a 90° corregida por el alargamiento (Viterna).
- **Vela y cola**: línea sustentadora no lineal (Prandtl, resuelta con Newton) de las dos superficies juntas,
  cada franja con la polar 2D a su Reynolds, plano imagen en el mar y gradiente de viento; trabaja también
  en pérdida y hasta 90°. Equilibrio de momentos vela-cola y margen estático. El VLM no lineal queda como
  verificación.
- **Casco central y orza**: por defecto, los del modelo 3D «Casco con Orza_Micro_Ruta» (2,35 × 0,225 m, 60 L; orza de
  0,66 m en dos tramos, NACA 00xx del 7,5 % en la raíz al 22 % en la punta). El casco se corta en 61 cuadernas
  (`src/core/data/cascoMicroRuta.ts`, generado con `node --experimental-strip-types tools/importar-casco.ts <fichero>`).
- **Hidrostática**: integración por secciones, equilibrio en calado y asiento a cada escora, curva GZ hasta 90°.
- **Agua**: fuerza lateral de quilla, timón y casco: los apéndices con la pendiente de DATCOM (flecha y pendiente
  2D del perfil) y la polar de su perfil para la pérdida y la resistencia de perfil; el casco como cuerpo esbelto; fricción ITTC-57 con factor de
  forma, olas con la integral de Michell (en los patines, según su inmersión real a cada escora) y
  resistencia inducida.
- **Equilibrio (VPP)**: velocidad a la que la propulsión iguala la resistencia, con escora, deriva y vela en
  equilibrio a la vez; viento de vuelco y brazos escorantes.

La ventana «Flujo y teoría» lo detalla con las ecuaciones y referencias.

## Desarrollo

Requiere Node.js 20.19 o superior.

```bash
npm install      # instala dependencias
npm run dev      # servidor local en http://localhost:5173
npm test         # pruebas del núcleo de cálculo
npm run build    # genera la versión estática en dist/
```

Estructura:

- `src/core/`: cálculo (geometría, hidrostática, polares, paneles 2D, línea sustentadora, VLM, vela, agua, solver, estudios),
  sin dependencias de la interfaz. `src/core/data/naca0012.ts` contiene la tabla de XFOIL.
- `src/worker.ts`: ejecuta los cálculos en Web Workers para no bloquear la página.
- `src/ui/`: ventanas, vistas y gráficas de React. `src/ui/theory.ts` contiene las fichas de teoría.

## Publicación

El flujo `.github/workflows/deploy.yml` prueba, compila y publica la aplicación en GitHub Pages en cada
push a `main`. Hay que activarlo una vez en *Settings → Pages → Source: GitHub Actions*. En un repositorio
privado, GitHub Pages necesita un plan de pago (Pro, Team o Enterprise); si no se dispone de él, la
carpeta `dist/` generada con `npm run build` se puede servir desde cualquier alojamiento estático.
