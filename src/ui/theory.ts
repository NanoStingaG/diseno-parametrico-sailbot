/**
 * Contenido de la ventana «Flujo de cálculo y teoría». Cada bloque del diagrama tiene su ficha:
 * qué hace, ecuaciones (KaTeX entre $…$ o $$…$$), cómo se resuelve numéricamente, hipótesis,
 * límites de validez, referencias y cómo se ha comprobado.
 * Párrafos separados por una línea en blanco; las líneas que empiezan por «- » forman listas.
 */

export type TheoryGroup = 'entrada' | 'aero' | 'agua' | 'equilibrio' | 'estudios'

/** Grupos del diagrama, con sus colores (fondo claro, borde y color activo). */
export const GROUPS: Record<TheoryGroup, { name: string; light: string; strong: string }> = {
  entrada: { name: 'Datos de entrada y geometría', light: '#eef2f6', strong: '#486581' },
  aero: { name: 'Aerodinámica', light: '#fde9dc', strong: '#c65d21' },
  agua: { name: 'Hidrostática e hidrodinámica', light: '#e1effb', strong: '#1757ac' },
  equilibrio: { name: 'Equilibrio y estabilidad', light: '#ece7fb', strong: '#6a4ce2' },
  estudios: { name: 'Estudios', light: '#e0f4ea', strong: '#1d7a4c' },
}

export interface TheoryBlock {
  id: string
  title: string
  group: TheoryGroup
  /** posición en el diagrama (columna, fila) */
  col: number
  row: number
  summary: string
  sections: { h: string; body: string }[]
  refs: string[]
  validation: string
}

export const EDGES: [string, string][] = [
  ['entrada', 'geometria'],
  ['entrada', 'masas'],
  ['entrada', 'viento'],
  ['geometria', 'masas'],
  ['geometria', 'hidro'],
  ['masas', 'hidro'],
  ['geometria', 'agua'],
  ['geometria', 'resistencia'],
  ['foil2d', 'polares'],
  ['polares', 'llt'],
  ['viento', 'llt'],
  ['llt', 'cola'],
  ['hidro', 'vpp'],
  ['agua', 'vpp'],
  ['resistencia', 'vpp'],
  ['cola', 'vpp'],
  ['vpp', 'estabilidad'],
  ['hidro', 'estabilidad'],
  ['vpp', 'estudios'],
  ['estabilidad', 'estudios'],
]

const r = String.raw

export const BLOCKS: TheoryBlock[] = [
  {
    id: 'entrada',
    group: 'entrada',
    title: 'Parámetros y valores fijos',
    col: 0,
    row: 1.8,
    summary: 'Los 34 parámetros de diseño, las partidas de peso y los ajustes de resolución; el resto se fija.',
    sections: [
      {
        h: 'Qué entra',
        body: r`El diseño se describe con 48 parámetros (ventana Parámetros): 7 del casco central (que no se usan si el casco viene de un modelo 3D), 5 de los patines, 16 de quilla y bulbo (con el perfil, el espesor en la raíz, el quiebro y la punta, la flecha y la planta en dos tramos), 6 del timón (también con perfil, espesor y flecha), 5 de la vela, 3 de la cola y la condición de viento con el modo de manejo de la vela y su consigna. Las partidas de peso están en la ventana Centro de gravedad y los parámetros numéricos en la ventana Resolución.

Antes de cualquier cálculo, la función applyFixed impone los valores que ya no se editan, de forma que un diseño antiguo (JSON o enlace) se calcula igual que uno nuevo:
- Cascos paramétricos simétricos proa-popa (valores en 3L/4 iguales a L/4) y sección con exponente $n = 2$ (semielipse). Con un modelo 3D, la eslora del casco central es la del modelo. Un diseño guardado antes de que existiera el modelo sigue con su casco paramétrico y su orza trapecial de espesor constante.
- Patines definidos por volumen: su manga y calado se escalan con un único factor $s$ hasta que el volumen total del patín es el elegido (bisección sobre $s$).
- Quilla y timón con perfil a elegir: NACA 00xx, NACA 63A-0xx (el NACA 63A010 de las orzas del WRSC) o un .dat cargado; espesor y flecha del 1/4 de cuerda editables; timón rectangular.
- Bulbo centrado bajo la punta de la quilla. Su diámetro sale de la masa de plomo y la longitud, tratándolo como un esferoide prolato: $$V_b = \frac{m_b}{\rho_{Pb}} = \frac{\pi}{6} L_b D_b^2 \;\Rightarrow\; D_b = \sqrt{\frac{6\, m_b}{\pi\, \rho_{Pb}\, L_b}},\qquad \rho_{Pb} = 11\,340\ \mathrm{kg/m^3}.$$
- Vela a ras de cubierta, sin flecha ni torsión; cola NACA 0012 con su pie a 0,30 m sobre la cubierta.
- Atmósfera y mar: $\rho_{aire} = 1{,}225$, $\rho_{agua} = 1025\ \mathrm{kg/m^3}$, $\nu_{aire} = 1{,}5\cdot10^{-5}$, $\nu_{agua} = 1{,}19\cdot10^{-6}\ \mathrm{m^2/s}$; perfil de viento logarítmico con $z_{ref} = 10$ m y $z_0 = 0{,}2$ mm.
- Resistencia aerodinámica de cascos y equipos $C_D A = 0{,}04\ \mathrm{m^2}$ a 0,30 m sobre la línea base; factor de calibración de la resistencia 1.`,
      },
      {
        h: 'Sistema de referencia',
        body: r`Ejes del barco: $x$ hacia proa desde la popa del casco central, $y$ positiva a estribor, $z$ hacia arriba desde la quilla del casco central. El viento real entra por babor con ángulo TWA medido desde la proa. La escora $\varphi$ es positiva hacia estribor (sotavento).`,
      },
      {
        h: 'Unidades',
        body: r`El cálculo se hace en el Sistema Internacional (m, kg, s, N). En la interfaz todas las velocidades de viento (viento real, aparente, de vuelco, vientos de las curvas y condiciones del optimizador) y la del barco se muestran en nudos, $1\ \mathrm{nudo} = 1852/3600 = 0{,}5144\ \mathrm{m/s}$; los ficheros JSON guardan el viento en m/s, así que los diseños antiguos se leen igual.`,
      },
      {
        h: 'Hipótesis generales',
        body: r`- Régimen estacionario en aguas tranquilas: sin olas, sin dinámica ni aceleraciones.
- Sólidos rígidos; el timón va a 0° (la guiñada se supone equilibrada).
- Los patines y el casco central no interfieren hidrodinámicamente.`,
      },
    ],
    refs: ['Larsson, L., Eliasson, R. E. y Orych, M. (2014). Principles of Yacht Design, 4.ª ed. Adlard Coles.'],
    validation: r`El análisis completo del diseño base se ejecuta en los tests (solver.test.ts y robust.test.ts) con varios vientos, ángulos y los tres modos de manejo, comprobando que todos los resultados son finitos y físicamente coherentes.`,
  },
  {
    id: 'geometria',
    group: 'entrada',
    title: 'Geometría de cascos y apéndices',
    col: 1,
    row: 0.6,
    summary: 'Casco central del modelo 3D (o por estaciones), patines por estaciones, orza en dos tramos, timón, bulbo y vela.',
    sections: [
      {
        h: 'Cascos',
        body: r`Cada casco se define con su eslora $L$ y la manga $B$, el calado $T$ y el puntal $D$ en $L/4$ y $L/2$ (y en $3L/4$ por simetría). En los extremos $B = T = 0$. Entre estaciones se interpola con splines cúbicos monótonos PCHIP (Fritsch y Carlson), que no producen oscilaciones ni valores negativos entre puntos.

La sección bajo la flotación de diseño es una superelipse de semimanga $b = B/2$ y calado $T$: $$\left(\frac{|y|}{b}\right)^{n} + \left(\frac{T - z}{T}\right)^{n} = 1,\qquad n = 2,$$ y por encima de $z = T$ los costados son verticales hasta el puntal $D$. La quilla del casco sube hacia los extremos: $z_{quilla}(x) = T_{max} - T(x)$.

Los patines son tubos de sección circular de radio $R$ constante y eje recto, con puntas de proa y popa de longitud $L_p \le 0{,}30$ m en ojiva tangente: a una distancia $u$ de la punta, $$r(u) = \sqrt{\rho^2 - (L_p - u)^2} + R - \rho,\qquad \rho = \frac{R^2 + L_p^2}{2R},$$ que vale 0 en la punta y empalma con el tubo sin quiebro. El eje está a la altura $R$ sobre el fondo del tubo. Se definen por el diámetro del tubo o por el volumen de cada patín (el diámetro sale entonces por bisección).`,
      },
      {
        h: 'Casco central del modelo 3D',
        body: r`Por defecto el casco central es el del modelo «Casco con Orza_Micro_Ruta» (OBJ y STL dan lo mismo: 2,350 × 0,225 m, puntal 0,223 m, 60,4 L hasta cubierta). También se puede cargar otro OBJ o STL. La malla se separa en piezas conexas: la de más volumen es el casco y la mayor pieza estrecha que cuelga debajo, la orza. La orientación se deduce sola (la eslora es el eje más largo, la manga el eje en el que el casco es simétrico, la orza cuelga hacia abajo y su espesor máximo está hacia proa) y las unidades se eligen para que la eslora quede entre 0,4 y 8 m; las dos cosas se pueden corregir a mano.

El casco se corta con 61 planos transversales. En cada cuaderna se guardan la altura del fondo $z_f$, la de la cubierta $z_c$ y la semimanga $y(s)$ en 25 niveles $s = (z - z_f)/(z_c - z_f)$ más juntos cerca del fondo y de la cubierta: $$y(x, z) = 	ext{interpolación lineal en } x 	ext{ y en } s.$$ Esa tabla da las secciones de la hidrostática, de las vistas y de la integral de Michell (la semimanga $f(x, z)$ es la de la tabla), sin superelipse. La eslora, la manga y el puntal paramétricos dejan de usarse.`,
      },
      {
        h: 'Apéndices',
        body: r`Quilla y timón son alas trapeciales con el 1/4 de cuerda inclinado hacia popa el ángulo de flecha $\Lambda$: la punta queda $b\tan\Lambda$ detrás de la raíz. Superficie $S = \tfrac{1}{2}(c_r + c_t)\,b$. La quilla puede tener la planta quebrada en dos tramos, como la orza del modelo 3D: un tramo superior de la raíz $c_r$ al quiebro $c_k$ (a la profundidad $b_k$, con flecha $\Lambda_1$) y uno inferior hasta la punta (flecha $\Lambda_2$); $S$ es la suma de los dos trapecios y la flecha que usan las fórmulas de sustentación es la media de $\Lambda_1$ y $\Lambda_2$ ponderada con el área de cada tramo. El espesor relativo se da en la raíz, el quiebro y la punta; entre secciones varía linealmente el espesor absoluto (superficie reglada), y las polares son las del espesor relativo medio ponderado con la cuerda, $\bar t = \int (t/c)\,c\,db / \int c\,db$, redondeado al 0,5 %. El área de la sección sale del contorno del perfil elegido, $A = a_s\,c^2$ (para un NACA de 4 cifras simétrico $a_s \approx 0{,}685\,t$), y se integra en envergadura para el volumen sumergido y su centro. La superficie mojada es el perímetro del perfil por la superficie, $p_s\,S$ ($p_s \approx 2{,}03$ con $t/c = 0{,}12$). El NACA 63A-0xx usa las ordenadas del 63A010 de Abbott y von Doenhoff escaladas con el espesor, con el último 20 % recto y borde de salida de espesor finito. El bulbo es un esferoide prolato de superficie $$S_b = 2\pi b^2\left(1 + \frac{a}{b\,e}\arcsin e\right),\quad e = \sqrt{1 - b^2/a^2},\ a = L_b/2,\ b = D_b/2.$$`,
      },
      {
        h: 'Vela y cola',
        body: r`La vela es un ala trapecial vertical de cuerdas inferior y superior dadas, con perfil NACA 00xx de espesor elegible (o un perfil cargado), que gira alrededor de un eje situado a una fracción de la cuerda desde el borde de ataque. La cola es un ala rectangular unida al eje por un brazo, con un ángulo de calado respecto a la vela. Se calcula también la envolvente de eslora con la vela girando.`,
      },
      {
        h: 'Representación',
        body: r`La ventana Principal dibuja el barco en proyección europea (primer diedro) y a una sola escala: el perfil visto desde estribor es el alzado; la vista desde popa, que es la que ve un observador situado a la izquierda del alzado, se coloca a su derecha, y la planta, vista desde arriba, debajo, con estribor hacia abajo. Así las cotas $x$ del perfil y la planta y las cotas $z$ del perfil y la vista de popa quedan alineadas. La cuarta vista es una axonometría desde popa y estribor: cada casco se reconstruye con 22 secciones transversales, la vela y la cola con su perfil en varias alturas, y las caras se ordenan por profundidad (algoritmo del pintor) a ambos lados del plano del agua, recortadas con él, para que la parte sumergida se vea a través del agua.`,
      },
    ],
    refs: ['Fritsch, F. N. y Carlson, R. E. (1980). Monotone piecewise cubic interpolation. SIAM J. Numer. Anal. 17(2), 238–246.', 'Abbott, I. H. y von Doenhoff, A. E. (1959). Theory of Wing Sections. Dover.'],
    validation: r`hydro.test.ts compara el volumen de cascos de sección semielíptica con la integral analítica. model.test.ts comprueba que el casco del modelo conserva la eslora, la manga y el volumen de la malla (60,4 L), el área y el espesor de la orza en dos tramos, que sin quiebro la orza es la trapecial de siempre, y la importación de una malla de prueba en milímetros con casco y orza aparte.`,
  },
  {
    id: 'masas',
    group: 'entrada',
    title: 'Masas y centro de gravedad',
    col: 1,
    row: 1.8,
    summary: 'Suma de partidas de peso; vela, cola, contrapeso y bulbo se colocan solos.',
    sections: [
      {
        h: 'Cálculo',
        body: r`Desplazamiento y centro de gravedad: $$\Delta = \sum_i m_i,\qquad \mathbf{G} = \frac{1}{\Delta}\sum_i m_i\,\mathbf{r}_i .$$ A las partidas introducidas se añaden automáticamente la vela (en su eje, a la altura de su CG sobre la cubierta), la cola (en el extremo del brazo, a media envergadura), el contrapeso (por delante del eje) y el bulbo (bajo la punta de la quilla).`,
      },
      {
        h: 'Equilibrio de masas del conjunto que gira',
        body: r`El conjunto vela-cola-contrapeso gira libremente en su eje. Si su CG no está en el eje, al escorar aparece un par de gravedad que desorienta la vela: $$M_{grav} = m_{conj}\, e\, g\, \sin\varphi \cos\theta_c,\qquad e = \frac{m_v x_v + m_t\, l_t - m_{cp}\, l_{cp}}{m_{conj}},$$ con $x_v$ la posición del CG de la vela respecto al eje (a 0,4 de la cuerda media), $l_t$ el brazo de la cola, $l_{cp}$ el del contrapeso y $\theta_c$ el ángulo de la cuerda respecto a crujía. La ventana Centro de gravedad indica el contrapeso que anula $e$.`,
      },
      {
        h: 'Efecto de la altura del CG',
        body: r`La altura de $\mathbf{G}$ entra directamente en la estabilidad. Para escoras pequeñas $GM = KB + BM - KG$, y a cualquier escora el brazo adrizante se puede escribir con las curvas cruzadas $KN(\varphi)$, que sólo dependen de la forma: $$GZ(\varphi) = KN(\varphi) - KG\,\sin\varphi .$$ Subir 1 cm el CG quita $0{,}01\sin\varphi$ m de brazo a todas las escoras; en un trimarán, donde casi todo el brazo lo da la separación de los patines, el efecto es pequeño a escoras moderadas pero adelanta el ángulo de estabilidad nula. Bajar masa (bulbo, baterías) es la forma más barata de ganar viento de vuelco.`,
      },
    ],
    refs: ['Larsson, L., Eliasson, R. E. y Orych, M. (2014). Principles of Yacht Design, cap. 6.'],
    validation: r`El desplazamiento obtenido en el equilibrio hidrostático coincide con la masa total (hydro.test.ts: $\rho V = \Delta$ con error < 1 %).`,
  },
  {
    id: 'hidro',
    group: 'agua',
    title: 'Hidrostática y curva GZ',
    col: 2,
    row: 0,
    summary: 'Volumen sumergido por secciones a cualquier escora y asiento; equilibrio y GZ hasta 90°.',
    sections: [
      {
        h: 'Integración por secciones',
        body: r`Cada casco se divide en $N$ secciones transversales (ventana Resolución). Para una postura $(\varphi, \theta, h)$ —escora, asiento y altura de la flotación en $x_{ref} = L/2$— cada polígono de sección se transforma a ejes tierra y se recorta con el plano del agua (Sutherland-Hodgman). Su área y centroide dan $$V = \sum_k A_k\,\Delta x,\qquad \mathbf{B} = \frac{1}{V}\sum_k A_k\,\mathbf{c}_k\,\Delta x ,$$ más los volúmenes de quilla, timón y bulbo, que se consideran siempre sumergidos. La longitud mojada del contorno recortado da la superficie mojada de cada casco.`,
      },
      {
        h: 'Equilibrio y GZ',
        body: r`Para cada escora $\varphi$ se buscan $h$ y $\theta$ tales que $$\rho\, V(\varphi,\theta,h) = \Delta,\qquad x_B(\varphi,\theta,h) = x_G \text{ (en ejes tierra)},$$ con dos métodos de Brent anidados (hundimiento dentro de asiento). El brazo adrizante es la distancia horizontal entre $\mathbf{B}$ y $\mathbf{G}$ en ejes tierra, y el momento adrizante $RM = \Delta\, g\, GZ$. La curva se calcula de 0 a 90° cada 3° (5° en barridos). El GM inicial se obtiene de la pendiente en el origen, $GM \approx GZ(\varphi)/\sin\varphi$ a ángulo pequeño.

Se marcan los ángulos característicos del trimarán: salida del patín de barlovento, inmersión total del patín de sotavento, salida del casco central y ángulo de estabilidad nula. La reserva de flotabilidad de cada patín es $\rho V_{patín}/\Delta$.`,
      },
      {
        h: 'Hipótesis y límites',
        body: r`- Hidrostática pura: no incluye la sustentación dinámica ni el cambio de flotación por la ola propia.
- Las cubiertas son estancas: más allá del puntal el casco se trata como cerrado.
- Las curvas hidrostáticas de la ventana Curvas añaden masa en el CG (de 0,6 a 1,6 veces el desplazamiento) manteniendo $\mathbf{G}$.`,
      },
      {
        h: 'Altura metacéntrica de un trimarán',
        body: r`El radio metacéntrico transversal es $BM = I_T/V$, con $I_T$ la inercia de la flotación respecto al eje longitudinal. Con los patines tocando el agua, cada uno suma su propia inercia más la de Steiner: $$I_T \approx I_{T,central} + 2\left(I_{T,patín} + A_{f,patín}\, y_p^2\right),$$ donde $A_{f,patín}$ es su área de flotación e $y_p$ la distancia a crujía. El término $A\,y_p^2$ domina, por eso el GM de un trimarán es muy grande (metros) aunque el casco central solo sea poco estable. En cuanto el patín de barlovento sale del agua el término desaparece y la curva GZ cambia de pendiente: es el codo que se ve en la curva y que se marca como «sale patín barlovento». La ventana Resolución dibuja las secciones del casco central con las que se integran volumen y centro de carena.`,
      },
    ],
    refs: [
      'Biran, A. y López-Pulido, R. (2014). Ship Hydrostatics and Stability, 2.ª ed. Butterworth-Heinemann.',
      'Sutherland, I. E. y Hodgman, G. W. (1974). Reentrant polygon clipping. Comm. ACM 17(1), 32–42.',
      'Brent, R. P. (1973). Algorithms for Minimization without Derivatives. Prentice-Hall.',
    ],
    validation: r`hydro.test.ts: volumen de cascos de sección rectangular y semielíptica frente a la solución analítica, y equilibrio del diseño base con $\rho V = \Delta$ y $GZ(0) \approx 0$.`,
  },
  {
    id: 'viento',
    group: 'aero',
    title: 'Viento real y aparente',
    col: 0,
    row: 5.1,
    summary: 'Perfil logarítmico del viento real y viento aparente en cada altura de la vela.',
    sections: [
      {
        h: 'Gradiente de viento',
        body: r`El viento real se da a $z_{ref} = 10$ m y se reparte en altura con la capa límite atmosférica neutra sobre mar abierto: $$V_T(z) = V_{T,ref}\,\frac{\ln(z/z_0)}{\ln(z_{ref}/z_0)},\qquad z_0 = 2\cdot10^{-4}\ \mathrm{m}.$$ A la altura de la vela de un barco pequeño (0,2–2 m) el viento es un 65–85 % del de referencia, lo que importa mucho para la fuerza y el centro vélico.`,
      },
      {
        h: 'Viento aparente',
        body: r`En cada altura sobre la cubierta $z_d$, con el barco a velocidad $V$, deriva $\lambda$ y escora $\varphi$, el flujo relativo en ejes del barco es $$u_x = -V_T\cos\beta_T - V\cos\lambda,\qquad u_y = \left(V_T\sin\beta_T - V\sin\lambda\right)\cos\varphi ,$$ con $V_T$ evaluado a la altura real sobre el agua $z = (f + z_d)\cos\varphi$ ($f$: francobordo en el palo). El factor $\cos\varphi$ proyecta el viento sobre el plano de la vela escorada. Así cada franja de la vela ve su propia velocidad y dirección (torsión del viento aparente).`,
      },
      {
        h: 'Velocidad y ángulo del viento aparente',
        body: r`Los valores que se muestran como viento aparente (en nudos y grados desde proa) son los de la altura de referencia, el 45 % de la altura de la vela: $$AWS = \sqrt{u_x^2 + u_y^2},\qquad AWA = \operatorname{atan2}\!\left(|u_y|,\ -u_x\right).$$ Ciñendo el viento aparente es mayor que el real y está más cerrado; con viento de popa es menor, y a la velocidad típica del barco (1–3 nudos) frente a vientos de 6–15 nudos el AWA se aparta poco del TWA. Por eso los rumbos abiertos tienen poco viento aparente y la vela necesita toda la fuerza que pueda dar, incluso en pérdida.`,
      },
    ],
    refs: ['Det Norske Veritas (2010). DNV-RP-C205 Environmental conditions and environmental loads, §2.3.', 'Fossati, F. (2009). Aero-hydrodynamics and the Performance of Sailing Yachts. Adlard Coles, cap. 2.'],
    validation: r`Se comprueba indirectamente: el VLM con viento uniforme reproduce las soluciones de referencia (vlm.test.ts) y el perfil logarítmico sólo cambia la velocidad local de cada franja.`,
  },
  {
    id: 'foil2d',
    group: 'aero',
    title: 'Paneles 2D con capa límite',
    col: 1,
    row: 3.6,
    summary: 'Método propio para cualquier perfil cargado: Hess-Smith, Thwaites, eⁿ, Head y Squire-Young.',
    sections: [
      {
        h: 'Flujo potencial (Hess-Smith)',
        body: r`El contorno se reparte en $N$ paneles rectos (espaciado en coseno por longitud de arco, ventana Resolución). Cada panel lleva una fuente de intensidad constante $q_j$ y todos un vórtice común $\gamma$. Se impone tangencia en el punto medio de cada panel y la condición de Kutta de igual velocidad tangencial en los dos paneles del borde de salida: $$\sum_j A^n_{ij} q_j + \gamma\sum_j B^n_{ij} + \mathbf{U}_\infty\!\cdot\mathbf{n}_i = v_{n,i},\qquad V_{t,1} + V_{t,N} = 0 ,$$ un sistema de $N+1$ ecuaciones. $v_{n,i}$ es la transpiración del acoplamiento viscoso (cero en flujo potencial). $C_p = 1 - V_t^2$; integrando la presión se obtienen $c_l$ y $c_m$ respecto a $c/4$.`,
      },
      {
        h: 'Capa límite laminar y transición',
        body: r`Desde el punto de remanso, en cada cara se integra el método de Thwaites: $$\theta^2 = \frac{0{,}45\,\nu}{U_e^6}\int_0^s U_e^5\,ds,\qquad \lambda = \frac{\theta^2}{\nu}\frac{dU_e}{ds},$$ con las correlaciones de Cebeci y Bradshaw para $H(\lambda)$ y $\ell(\lambda)$. La transición se predice con el método $e^N$ en la forma envolvente de Drela y Giles: $$\frac{d\tilde n}{d Re_\theta} = 0{,}01\sqrt{\left[2{,}4H - 3{,}7 + 2{,}5\tanh(1{,}5H - 4{,}65)\right]^2 + 0{,}25},$$ activa a partir de $Re_{\theta,0}(H)$; transición cuando $\tilde n = N_{crit}$ (9 por defecto, mar abierto con poca turbulencia) o si la laminar se separa ($\lambda < -0{,}09$).`,
      },
      {
        h: 'Capa límite turbulenta y resistencia',
        body: r`La turbulenta se integra con el método de entrada de Head y la fricción de Ludwieg-Tillmann: $$\frac{d\theta}{ds} = \frac{C_f}{2} - (H + 2)\frac{\theta}{U_e}\frac{dU_e}{ds},\qquad \frac{1}{U_e}\frac{d(U_e\theta H_1)}{ds} = 0{,}0306\,(H_1 - 3)^{-0{,}6169},$$ $$C_f = 0{,}246\cdot10^{-0{,}678H}\,Re_\theta^{-0{,}268}.$$ Hay separación turbulenta cuando $H > 2{,}4$. La resistencia de perfil se obtiene en el borde de salida con la fórmula de Squire y Young: $$c_d = 2\,\theta_{TE}\left(U_{e,TE}\right)^{(H_{TE}+5)/2},$$ sumando las dos caras.`,
      },
      {
        h: 'Acoplamiento viscoso y pérdida',
        body: r`El espesor de desplazamiento modifica el flujo potencial mediante una velocidad de transpiración $v_n = d(U_e\,\delta^*)/ds$, que se vuelve a introducir en el sistema de paneles. El acoplamiento directo es inestable cerca de la separación, así que se itera con relajación fuerte (0,25), suavizado de 3 puntos y límite de $\pm0{,}2$, y se trunca en pocas iteraciones (4 por defecto, ventana Resolución): calibrado frente a XFOIL, ese número reproduce mejor la reducción de pendiente que la convergencia completa, que tiende a sobrecorregir un 10 %.

La pérdida por separación del borde de salida se modela con la teoría de Kirchhoff: si la turbulenta se separa en $x_s/c$ en la cara de succión, $$c_l = c_{l,ad}\left(\frac{1 + \sqrt{f}}{2}\right)^2,\qquad f = x_s/c ,$$ con una resistencia de presión $\Delta c_d = |c_n\, k\,\sin\alpha|\,(1 - \sqrt f)$ y un desplazamiento del centro de presión hacia el borde de salida. Más allá del último ángulo calculado se mezcla con la placa plana (ver Polares 2D).`,
      },
      {
        h: 'Límites',
        body: r`- No reproduce las burbujas de separación laminar de forma completa: por debajo de $Re \approx 2\cdot10^5$ XFOIL predice un $c_l$ no lineal a ángulos pequeños que este método integral no capta.
- El $c_{l,max}$ y la post-pérdida son aproximados (modelo de Kirchhoff con punto de separación de Head).
- Por eso, para el NACA 0012 se usa por defecto la tabla de XFOIL, y este método queda para perfiles cargados sin polares, para la corrección por espesor de otros NACA 00xx y como comparación.`,
      },
      {
        h: 'Uso para el espesor de la vela',
        body: r`Aunque el valor absoluto del método integral tenga errores del 5–15 %, la diferencia entre dos espesores calculados con él es mucho más fiable, porque los errores sistemáticos (burbuja laminar, transición) se cancelan en buena parte. Por eso la vela de espesor $t$ usa la tabla de XFOIL del 0012 más el incremento del método de paneles entre $t$ y 0,12 (ver Polares 2D).`,
      },
    ],
    refs: [
      'Hess, J. L. y Smith, A. M. O. (1967). Calculation of potential flow about arbitrary bodies. Prog. Aerospace Sci. 8, 1–138.',
      'Katz, J. y Plotkin, A. (2001). Low-Speed Aerodynamics, 2.ª ed. Cambridge University Press, cap. 11.',
      'Thwaites, B. (1949). Approximate calculation of the laminar boundary layer. Aeronaut. Q. 1, 245–280.',
      'Cebeci, T. y Bradshaw, P. (1977). Momentum Transfer in Boundary Layers. Hemisphere.',
      'Drela, M. y Giles, M. B. (1987). Viscous-inviscid analysis of transonic and low Reynolds number airfoils. AIAA J. 25(10), 1347–1355.',
      'Head, M. R. (1958). Entrainment in the turbulent boundary layer. ARC R&M 3152.',
      'Squire, H. B. y Young, A. D. (1938). The calculation of the profile drag of aerofoils. ARC R&M 1838.',
      'Moran, J. (1984). An Introduction to Theoretical and Computational Aerodynamics. Wiley, cap. 4 y 7.',
    ],
    validation: r`foil2d.test.ts: (1) en flujo potencial $c_l(0) = 0$ y la pendiente del NACA 0012 está entre 6,0 y 7,2 /rad (teoría de perfil grueso: $2\pi(1 + 0{,}77\,t/c) \approx 6{,}86$); (2) frente a XFOIL a $Re = 5\cdot10^5$ y $10^6$, entre 2° y 10°, el $c_l$ queda dentro de un 15 % (+0,03) y el $c_d$ entre 0,5 y 1,8 veces el de XFOIL. En la práctica el $c_l$ sale un 2–16 % por debajo y el $c_d$ hasta un 35 % por encima cerca de la pérdida.`,
  },
  {
    id: 'polares',
    group: 'aero',
    title: 'Polares 2D por Reynolds',
    col: 2,
    row: 3.6,
    summary: 'Tabla XFOIL del NACA 0012 corregida por espesor, polares cargadas o de paneles, de 0 a 90° y por Reynolds.',
    sections: [
      {
        h: 'Fuentes',
        body: r`La vela usa, por orden: (1) las polares cargadas por el usuario (ficheros de XFOIL o CSV con columnas alfa, CL, CD y opcionalmente CM, una por Reynolds); (2) si el perfil es el NACA 0012, la tabla incluida, calculada con XFOIL 6.99 con 160 paneles, transición libre $N_{crit} = 9$, de 0 a 22° cada 0,5° y diez Reynolds entre $2\cdot10^4$ y $10^6$; (3) si es otro NACA 00xx, esa misma tabla corregida por espesor; (4) en otro caso, las polares del método de paneles 2D a esos mismos Reynolds. La cola, NACA 0012, usa la tabla XFOIL. La ventana Resolución puede forzar el método de paneles para todo.`,
      },
      {
        h: 'Corrección por espesor de los NACA 00xx',
        body: r`El espesor de un perfil simétrico cambia la pendiente de sustentación (algo más con más espesor), retrasa la pérdida y la hace más suave, y aumenta la resistencia de forma. Para una vela de espesor $t$ se suma a la tabla de XFOIL el incremento que da el método de paneles con capa límite entre ese espesor y el 12 %: $$c(\alpha, Re;\,t) = c_{XFOIL,0012}(\alpha, Re) + \left[c_{pan}(\alpha, Re;\,t) - c_{pan}(\alpha, Re;\,0{,}12)\right],\qquad c \in \{c_l, c_d, c_m\}.$$ Así se conserva el comportamiento de Reynolds bajo de XFOIL, el resultado es continuo en $t = 0{,}12$ y el espesor se nota donde importa: $c_{l,max}$, ángulo de pérdida y $c_{d0}$. Se calcula una vez por espesor (unos 0,2–0,3 s) y se guarda.`,
      },
      {
        h: 'Interpolación',
        body: r`Para un ángulo $\alpha$ y un Reynolds $Re$ se interpola linealmente en $\alpha$ dentro de cada tabla y después linealmente en $\log Re$ entre las dos tablas vecinas (fuera del rango se usa la más cercana). Un perfil simétrico se completa por simetría: $c_l(-\alpha) = -c_l(\alpha)$, $c_d(-\alpha) = c_d(\alpha)$, $c_m(-\alpha) = -c_m(\alpha)$.

Más allá del último punto de la tabla se mezcla progresivamente con la placa plana a ángulos grandes (Lindenburg): $$c_n = \frac{2\sin\alpha}{0{,}56 + 0{,}44\,|\sin\alpha|},\qquad c_l = c_n\cos\alpha,\qquad c_d = c_{d0} + |c_n\sin\alpha| ,$$ con el centro de presión pasando de $c/4$ a $c/2$ a 90°. Esto da un comportamiento acotado en pérdida profunda y en la vela en bandera con viento de través.

La resistencia de placa plana a 90° depende del alargamiento: un perfil 2D llega a $c_{d,90} \approx 2$, pero un ala finita deja escapar el aire por las puntas. En la vela se usa la corrección de Viterna y Corrigan, $$c_{d,90} = 1{,}11 + 0{,}018\,AR\quad(\le 2),$$ con el alargamiento efectivo doble cuando hay plano imagen. Así las polares cubren de 0 a 90°, lo que permite que la vela trabaje en pérdida a rumbos abiertos.`,
      },
      {
        h: 'Aviso sobre el Reynolds bajo',
        body: r`A los Reynolds de la cola ($\sim 3\cdot10^4$) el NACA 0012 tiene en XFOIL una zona muerta: entre 0 y unos 3° la sustentación es casi nula (burbuja laminar). Eso hace muy sensible el equilibrio vela-cola a ángulos de cola pequeños. Por eso el ángulo de cola por defecto es 7°, fuera de esa zona y con la vela a unos 8° de ataque.`,
      },
    ],
    refs: [
      'Drela, M. (1989). XFOIL: an analysis and design system for low Reynolds number airfoils. En Low Reynolds Number Aerodynamics, Springer, 1–12.',
      'Lindenburg, C. (2003). Investigation into rotor blade aerodynamics. ECN-C-03-025.',
      'Viterna, L. A. y Corrigan, R. D. (1982). Fixed pitch rotor performance of large HAWTs. NASA CP-2230.',
    ],
    validation: r`foil2d.test.ts: simetría de la tabla, interpolación en Re acotada entre las tablas vecinas, transición a la placa plana a 60° y lectura e interpolación de polares cargadas. lifting.test.ts: con $t = 0{,}12$ la polar corregida reproduce exactamente la tabla XFOIL, y un perfil más grueso tiene mayor $c_{l,max}$ y mayor $c_{d0}$.`,
  },
  {
    id: 'llt',
    group: 'aero',
    title: 'Línea sustentadora (vela y cola)',
    col: 3,
    row: 3.6,
    summary: 'Línea sustentadora no lineal de Prandtl para vela y cola juntas, con plano imagen y polares 2D de 0 a 90°.',
    sections: [
      {
        h: 'Idea',
        body: r`Vela y cola son alas de alargamiento moderado (la vela, con su imagen en el mar, se comporta como un ala de alargamiento 8–10). Para ellas la teoría de la línea sustentadora de Prandtl es suficiente: cada ala se sustituye por un vórtice ligado a lo largo de su línea del 1/4 de cuerda, cuya circulación $\Gamma(z)$ varía en altura y suelta una estela de vórtices libres. La estela induce en cada sección una velocidad que reduce su ángulo de ataque (ángulo inducido), y con ese ángulo efectivo cada sección trabaja como el perfil 2D de su polar: así entran el espesor, la viscosidad, el Reynolds local y la pérdida, sin necesidad de un acoplamiento aparte.`,
      },
      {
        h: 'Discretización',
        body: r`Cada superficie se divide en franjas con espaciado en coseno (ventana Resolución). Cada franja lleva un vórtice de herradura: el segmento ligado en el 1/4 de cuerda y dos estelas semiinfinitas, rectas y paralelas a la cuerda. El plano imagen añade la herradura reflejada respecto a la superficie del mar (o la cubierta), de modo que el aire no atraviesa ese plano. La velocidad que induce cada segmento sale de Biot-Savart: $$\mathbf{v} = \frac{\Gamma}{4\pi}\,\frac{\mathbf{r}_1\times\mathbf{r}_2}{|\mathbf{r}_1\times\mathbf{r}_2|^2 + \delta^2}\,\mathbf{r}_0\cdot\left(\frac{\mathbf{r}_1}{r_1} - \frac{\mathbf{r}_2}{r_2}\right),$$ con un núcleo $\delta$ muy pequeño dentro de cada superficie. La cola está casi en la estela plana de la vela, donde los vórtices libres discretos producen picos espurios; por eso la influencia entre superficies se promedia en 8 puntos a lo largo de cada franja, que equivale a repartir la estela de forma continua. Las influencias forman una matriz $\mathbf{A}$ que se calcula una vez por geometría.`,
      },
      {
        h: 'Ecuación no lineal y su resolución',
        body: r`En cada franja $i$, con la velocidad local del viento aparente $U_i$ (perfil logarítmico y escora incluidos), el ángulo geométrico $\alpha_{g,i}$ y la velocidad inducida $w_i = \sum_j A_{ij}\Gamma_j$: $$\alpha_{ef,i} = \alpha_{g,i} - \arctan\frac{w_i}{U_i},\qquad V_{e,i} = \sqrt{U_i^2 + w_i^2},$$ y la circulación debe dar la sustentación del perfil 2D (Kutta-Joukowski): $$R_i(\boldsymbol\Gamma) = \Gamma_i - \tfrac12\,V_{e,i}\,c_i\,c_l\!\left(\alpha_{ef,i},\ Re_i\right) = 0,\qquad Re_i = \frac{V_{e,i}\,c_i}{\nu}.$$ El sistema se resuelve con Newton (Phillips y Snyder): el jacobiano incluye la pendiente de la polar y la variación de $V_e$, con búsqueda lineal y, si un paso no reduce el residuo (pendiente negativa en pérdida), un paso de punto fijo relajado. La solución inicial es la de la línea sustentadora lineal ($c_l = 2\pi\alpha$), y entre cálculos parecidos se reutiliza la última (arranque en caliente). Converge en unas 5–10 iteraciones a un residuo de $10^{-4}$ en $c_l$, también en pérdida y hasta 90°.`,
      },
      {
        h: 'Fuerzas',
        body: r`La sustentación de cada franja es perpendicular a su velocidad efectiva y la resistencia de perfil paralela a ella: $$\mathrm{d}\mathbf{L}_i = \rho\,V_{e,i}\,\Gamma_i\,\Delta z_i\ (\perp\ \mathbf{V}_{e,i}),\qquad \mathrm{d}D_{p,i} = \tfrac12\rho V_{e,i}^2\,c_i\,\Delta z_i\,c_d(\alpha_{ef,i}, Re_i),$$ $$\mathrm{d}M_i = x_{c/4,i}\,\mathrm{d}F_{y,i} + \tfrac12\rho V_{e,i}^2\,c_i^2\,\Delta z_i\,c_m .$$ Como la sustentación está inclinada el ángulo inducido respecto al viento libre, su componente a lo largo del viento es la resistencia inducida. Sumando las franjas se obtienen las fuerzas $F_x$, $F_y$, el centro vélico (altura y posición) y el momento respecto al eje de giro que usa el equilibrio vela-cola.`,
      },
      {
        h: 'Pérdida y ángulos grandes',
        body: r`Las polares 2D llegan hasta 90° enlazando con la placa plana (ver Polares 2D), con $c_{d,90}$ corregido por el alargamiento. Con la vela en pérdida la sustentación cae y la resistencia crece mucho; a rumbos abiertos, donde la resistencia empuja, eso puede dar más propulsión que trabajar antes de la pérdida. En pérdida la línea sustentadora sigue siendo una aproximación razonable para fuerzas medias (el flujo real es inestacionario), y es la práctica habitual en palas de aerogenerador y hélices.`,
      },
      {
        h: 'Comparación con el VLM',
        body: r`El método de red de vórtices (VLM) no lineal de la versión 2 sigue disponible en la ventana Resolución como verificación. Reparte vórtices también en cuerda, así que ve la curvatura de la estela y la interacción en cuerda, pero necesita un acoplamiento iterativo con las polares («decambering») que converge peor en pérdida. Con la geometría de la vela (alargamiento alto, sin flecha ni curvatura) los dos dan el mismo $C_L$ antes de la pérdida con diferencias menores del 12 %, y la línea sustentadora es más rápida y robusta.`,
      },
      {
        h: 'Hipótesis y límites',
        body: r`- Secciones independientes (flujo 2D por franja): válido para alargamientos mayores de 3–4 y sin flecha grande.
- Estela recta en la dirección de la cuerda; sin deformación ni enrollamiento.
- Flujo estacionario; la pérdida profunda real es inestacionaria y la polar 2D da sólo su media.
- La interferencia con cascos y cubierta se limita al plano imagen.`,
      },
    ],
    refs: [
      'Prandtl, L. (1918). Tragflügeltheorie. Nachrichten der Gesellschaft der Wissenschaften zu Göttingen, 451–477.',
      'Phillips, W. F. y Snyder, D. O. (2000). Modern adaptation of Prandtl’s classic lifting-line theory. J. Aircraft 37(4), 662–670.',
      'Anderson, J. D. (2017). Fundamentals of Aerodynamics, 6.ª ed. McGraw-Hill, cap. 5.',
      'Katz, J. y Plotkin, A. (2001). Low-Speed Aerodynamics, 2.ª ed. Cambridge University Press, cap. 8 y 12.',
      'Gallay, S. y Laurendeau, E. (2015). Nonlinear generalized lifting-line coupling algorithms for pre/poststall flows. AIAA J. 53(7), 1784–1792.',
      'Viterna, L. A. y Corrigan, R. D. (1982). Fixed pitch rotor performance of large HAWTs. NASA CP-2230.',
    ],
    validation: r`lifting.test.ts: (1) ala rectangular de alargamiento 6 con polar lineal: $C_{L\alpha}$ entre 4,3 y 4,85 /rad y factor de Oswald entre 0,85 y 1,02 (Prandtl-Glauert: ≈ 4,6 y 0,95); (2) semiala con plano imagen igual al ala completa; (3) la vela del diseño base da el mismo $C_L$ que el VLM a 2, 4 y 8° (±12 %); (4) converge en pérdida de 20 a 90°, con $C_D$ a 90° entre 1,1 y 1,7; (5) el ángulo optimizado es grande con el viento de popa y pequeño ciñendo.`,
  },
  {
    id: 'cola',
    group: 'aero',
    title: 'Equilibrio vela-cola',
    col: 3,
    row: 2.45,
    summary: 'Ángulo de ataque al que se anula el momento respecto al eje para un ángulo de cola dado.',
    sections: [
      {
        h: 'Condición de equilibrio',
        body: r`La vela es libre de girar en su eje; la cola la orienta. Para un ángulo de cola $\delta$ y el flujo aparente, el ángulo de ataque de la vela es el que anula el momento total respecto al eje (aerodinámico más gravedad del conjunto): $$M(\alpha;\delta) = M_{aero}(\alpha,\delta) + M_{grav}(\varphi) = 0 .$$ Se resuelve con un atajo secante desde la solución anterior y, si no basta, con una búsqueda direccional: desde la estimación se avanza en el sentido en que el momento hace girar la vela (paso 0,5° que se duplica, hasta ±40°) hasta acotar una raíz, que se refina con Brent. Así se elige la raíz físicamente alcanzable (la primera estable en el sentido del giro).`,
      },
      {
        h: 'Estabilidad y margen',
        body: r`El equilibrio es estable si $\partial M/\partial\alpha < 0$. El margen estático se expresa como la distancia del punto neutro por detrás del eje, en % de la cuerda media: $$\text{margen} = -\frac{\partial M/\partial\alpha}{\partial L/\partial\alpha\;\bar c}\times 100 .$$ Si la cola trabaja en pérdida o no se encuentra equilibrio, el margen no tiene sentido y se muestra «—».`,
      },
      {
        h: 'Modos de manejo',
        body: r`- Ángulo de cola: la vela busca su equilibrio (barco real).
- Ángulo de ataque impuesto: se fija $\alpha$ directamente (útil para estudiar la vela).
- Optimizar velocidad: se busca el $\alpha$ de máxima velocidad entre 0 y 90°, pérdida incluida: primero un barrido grueso (cada 4° hasta 24° y cada 10° hasta 90°) y después sección áurea alrededor del mejor, penalizando la escora excesiva y el vuelco. Después se busca, si existe, el ángulo de cola que lo produce.`,
      },
      {
        h: 'Por qué la pérdida puede ser mejor a rumbos abiertos',
        body: r`Con el viento aparente a un ángulo $\beta$ de la proa, la propulsión es $$F_x = L\,\sin\beta - D\,\cos\beta .$$ Ciñendo ($\beta$ pequeño) la resistencia resta y conviene la máxima finura $L/D$, antes de la pérdida. A partir de $\beta \approx 90°$ el término de resistencia cambia de signo y empuja: con el viento de popa ($\beta \to 180°$) toda la propulsión es resistencia, y la vela debe ponerse perpendicular al viento ($\alpha \to 90°$), como un spinnaker. Entre medias, desde unos 70° de TWA, el máximo de $F_x$ se desplaza a ángulos de ataque por encima de la pérdida. Una cola autoorientable no puede llevar la vela de forma estable a esos ángulos (su equilibrio es poco fiable en pérdida); el modo «Optimizar» y el optimizador los estudian imponiendo $\alpha$.`,
      },
    ],
    refs: [
      'Elkaim, G. H. (2008). System identification-based control of an unmanned autonomous wind-propelled catamaran. Control Eng. Practice 17(1), 158–169.',
      'Etkin, B. y Reid, L. D. (1996). Dynamics of Flight: Stability and Control, 3.ª ed. Wiley, cap. 2 (margen estático).',
    ],
    validation: r`El test de robustez (robust.test.ts) resuelve el equilibrio en varios vientos y ángulos; la curva «ángulo de cola → α» de la ventana Curvas de diseño permite ver la zona muerta de la cola a Reynolds bajo. lifting.test.ts comprueba que el α optimizado supera los 30° con el viento de popa y queda por debajo de 20° ciñendo.`,
  },
  {
    id: 'agua',
    group: 'agua',
    title: 'Fuerzas laterales del agua',
    col: 2,
    row: 1.1,
    summary: 'Quilla y timón con la polar de su perfil y la flecha (pérdida incluida), casco de cuerpo esbelto; downwash de la quilla sobre el timón.',
    sections: [
      {
        h: 'Sustentación de los apéndices',
        body: r`Quilla y timón se tratan como alas con el casco como plano imagen (alargamiento efectivo doble, $AR = 2b^2/S$). La pendiente 3D es la de DATCOM (Polhamus), que añade la flecha $\Lambda$ y la pendiente 2D real del perfil $a_0$ a la de Helmbold: $$C_{L\alpha} = \frac{2\pi\,AR}{2 + \sqrt{\dfrac{AR^2\,(1 + \tan^2\Lambda)}{\kappa^2} + 4}},\qquad \kappa = \frac{a_0}{2\pi},$$ con $a_0$ la pendiente de la polar del perfil entre −4° y 4° al Reynolds de la orza, $Re = V\bar c/\nu$. Sin flecha y con $\kappa = 1$ es la fórmula de Helmbold. Para pasar de la parte lineal a la pérdida se usa la teoría de la flecha simple: la sección normal al 1/4 de cuerda trabaja a $$\alpha_n = \frac{C_{L\alpha}\,\alpha}{a_0\cos\Lambda},\qquad C_L = \cos\Lambda\; c_l(\alpha_n, Re),$$ que en la parte lineal da $C_L = C_{L\alpha}\alpha$ y más allá sigue la polar 2D del perfil (pérdida y placa plana). Así la flecha baja la pendiente y el $C_{L,max}$ ($\propto\cos\Lambda$) y aleja el centro de presión hacia popa. Las polares son las del perfil elegido: tabla XFOIL corregida por espesor para el NACA 00xx y el método de paneles 2D con capa límite para el 63A y los perfiles cargados. El ángulo de ataque efectivo con escora es $\alpha_k = \arctan(\tan\lambda\cos\varphi)$. El timón trabaja en el downwash de la quilla, $\alpha_r = \alpha_k - \varepsilon$ con $\varepsilon = 2C_{L,k}/(\pi AR_k)$ (como mucho 0,6 $\alpha_k$). El casco aporta una fuerza lateral de cuerpo esbelto con área $L\,T$ y pendiente $\pi T/L$ (Jones). La resistencia inducida de quilla y timón es $D_i = L^2/(q\,\pi\,AR\,e\,S)$ con $e = 0{,}9$, y la de perfil crece con la sustentación como en la polar: $\Delta D_p = q\,S\,[c_d(\alpha_n) - c_d(0)]$, que se suma a la de fricción ITTC con factor de forma.`,
      },
      {
        h: 'Uso en el equilibrio',
        body: r`La fuerza lateral total del agua debe igualar la lateral aerodinámica; de ahí sale la deriva $\lambda$, buscando el primer cruce en un barrido de la deriva y afinándolo por bisección (la polar no es monótona a bajo Reynolds ni tras la pérdida). Si ni a la deriva de máxima fuerza lateral se alcanza, el resultado se marca como error: quilla y timón en pérdida. El centro de resistencia lateral (CLR) es la media ponderada de los centros de presión (a 0,42 de la envergadura de cada apéndice) y da el brazo del momento escorante. En una quilla de dos tramos el centro de presión sale de la carga de Schrenk, media de la cuerda y de la elipse de igual área, $\ell(\eta) \propto \tfrac{1}{2}\left[c(\eta) + \tfrac{4S}{\pi b}\sqrt{1 - \eta^2}\right]$, que sube la carga hacia una raíz ancha; la sustentación sigue siendo la de un ala equivalente (alargamiento $2b^2/S$, flecha media), no una línea sustentadora por tramos. Los patines no aportan fuerza lateral.`,
      },
      {
        h: 'Hipótesis y límites',
        body: r`- Con escora la quilla se inclina y sólo la componente horizontal de su sustentación equilibra la vela; la vertical se desprecia frente al peso.
- La pérdida 3D se estima con la polar 2D y la flecha simple, sin la pérdida progresiva desde la punta ni el efecto de la superficie libre; se avisa cuando la quilla o el timón pasan del $c_{l,max}$ de su polar.
- La flecha sólo cambia la pendiente, la pérdida y la posición del centro de presión; no se modela la sustentación vertical de una orza inclinada ni el posible enganche de algas.
- No se modela la superficie libre sobre la quilla (válido con la quilla bien sumergida, $Fn_{h} < 1$).`,
      },
    ],
    refs: [
      'Helmbold, H. B. (1942). Der unverwundene Ellipsenflügel als tragende Wirbelfläche. Jahrbuch der Deutschen Luftfahrtforschung.',
      'Abbott, I. H. y von Doenhoff, A. E. (1959). Theory of Wing Sections. Dover (ordenadas del NACA 63A010).',
      'Finck, R. D. (1978). USAF Stability and Control DATCOM, sección 4.1.3.2 (pendiente de sustentación con flecha).',
      'Jones, R. T. (1946). Properties of low-aspect-ratio pointed wings at speeds below and above the speed of sound. NACA Report 835.',
      'Whicker, L. F. y Fehlner, L. F. (1958). Free-stream characteristics of a family of low-aspect-ratio all-movable control surfaces. DTMB Report 933.',
    ],
    validation: r`Sin flecha y con $a_0 = 2\pi$ la pendiente es la de Helmbold, que coincide con la línea sustentadora para alargamiento grande y con la de ala esbelta ($\pi AR/2$) para alargamiento pequeño. Los tests comprueban que la flecha baja la pendiente, que en la parte lineal $C_L = C_{L\alpha}\alpha$, que tras la pérdida $C_L$ no pasa de $\cos\Lambda\,c_{l,max}$ y que la flecha lo baja, que la deriva calculada reproduce la fuerza pedida y que el espesor del 63A010 es del 10 % a un 35 % de la cuerda.`,
  },
  {
    id: 'resistencia',
    group: 'agua',
    title: 'Resistencia al avance',
    col: 2,
    row: 2.2,
    summary: 'Fricción ITTC-57 con factor de forma, olas con Michell por casco, apéndices e inducida.',
    sections: [
      {
        h: 'Fricción y forma',
        body: r`Para cada casco con su estado de inmersión real a la escora de equilibrio (superficie mojada $S$, eslora en la flotación $L_{WL}$, sección máxima $A_x$): $$R_F = \tfrac12\rho V^2 S\, C_F(Re)\,(1 + k),\qquad C_F = \frac{0{,}075}{(\log_{10}Re - 2)^2},\qquad Re = \frac{V L_{WL}}{\nu},$$ con el factor de forma de Hoerner para cuerpos esbeltos $1 + k = 1 + 1{,}5(d/L)^{3/2} + 7(d/L)^3$, donde $d = \sqrt{8A_x/\pi}$ es el diámetro equivalente de la sección sumergida máxima. Quilla, timón y bulbo usan su cuerda o longitud y el factor de forma de perfil $1 + 2t/c + 60(t/c)^4$ con el espesor del perfil elegido. A la quilla y el timón se les suma la resistencia de perfil debida a la sustentación, $q\,S\,[c_d(\alpha_n) - c_d(0)]$, de la polar de su perfil (crece mucho en pérdida).`,
      },
      {
        h: 'Olas: integral de Michell',
        body: r`La resistencia por olas de cada casco esbelto se calcula con la integral de Michell (1898) a partir de su semimanga $f(x,z)$ en la flotación de adrizado: $$R_W = \frac{4\rho g^2}{\pi U^2}\int_1^\infty \left(P^2 + Q^2\right)\frac{\lambda^2}{\sqrt{\lambda^2 - 1}}\,d\lambda,$$ $$P + iQ = \iint \frac{\partial f}{\partial x}\, e^{-\lambda^2 k_0 z}\, e^{i\lambda k_0 x}\,dx\,dz,\qquad k_0 = g/U^2 ,$$ integrando con el cambio $\lambda = \cosh t$ para eliminar la singularidad. Para el casco central se tabula una vez frente a la velocidad en su flotación de adrizado y, con escora, se escala con el cuadrado de la relación de volúmenes sumergidos. No se incluye la interferencia entre cascos.`,
      },
      {
        h: 'Olas de los patines según su inmersión',
        body: r`Un patín puede ir seco, rozando el agua o muy hundido según la escora, así que su resistencia por olas no se puede escalar desde la flotación de adrizado (si en adrizado está seco, esa tabla vale cero y el patín nunca haría olas). Por eso cada patín tiene sus propias tablas de Michell para varias alturas de la flotación sobre su quilla, $d_k = \{0;\ 0{,}1;\ 0{,}2;\ 0{,}35;\ 0{,}5;\ 0{,}7;\ 1\}\times D_{patín}$, y en cada condición se interpola bilinealmente en la inmersión $d$ y la velocidad: $$R_{W,patín}(d, V) = (1-w)\,R_W(d_k, V) + w\,R_W(d_{k+1}, V),\qquad w = \frac{d - d_k}{d_{k+1} - d_k}.$$ La inmersión de cada patín (sotavento y barlovento) se calcula a la altura de su centro con la flotación de equilibrio de esa escora. Un patín seco no tiene resistencia, y la del de sotavento crece con la escora.`,
      },
      {
        h: 'Límites',
        body: r`- Michell supone casco delgado y flujo no viscoso; es fiable para $Fn < 0{,}5$ en cascos esbeltos ($L/B > 8$). Fuera de ese rango se avisa.
- No hay resistencia añadida en olas ni por escora más allá del cambio de inmersión.`,
      },
    ],
    refs: [
      'ITTC (1957). Recommended procedures: friction line ITTC-1957.',
      'Hoerner, S. F. (1965). Fluid-Dynamic Drag. Hoerner Fluid Dynamics, cap. 6.',
      'Michell, J. H. (1898). The wave resistance of a ship. Phil. Mag. 45, 106–123.',
      'Tuck, E. O. (1989). The wave resistance formula of J. H. Michell (1898) and its significance to recent research in ship hydrodynamics. J. Austral. Math. Soc. B 30, 365–377.',
    ],
    validation: r`michell.test.ts: casco Wigley ($B/L = 0{,}1$, $T/L = 0{,}0625$) con coeficiente de olas en $Fn = 0{,}3$ del orden de los valores publicados de Michell ($0{,}5$–$3\cdot10^{-3}$); y un patín seco en adrizado que, al escorar y mojarse, sí tiene resistencia por olas.`,
  },
  {
    id: 'vpp',
    group: 'equilibrio',
    title: 'Equilibrio de navegación (VPP)',
    col: 4,
    row: 1.6,
    summary: 'Velocidad a la que el empuje iguala la resistencia, con deriva, escora y vela en equilibrio.',
    sections: [
      {
        h: 'Ecuaciones',
        body: r`Se resuelven a la vez el equilibrio de fuerzas en $x$ y en $y$, el de momentos de escora y el de la vela: $$F_{x,aero}(V,\lambda,\varphi,\alpha) = R(V,\varphi,\lambda),\qquad F_{y,aero} = F_{y,agua}(V,\lambda,\varphi),$$ $$M_{esc} = F_{y,vela}\,(z_{CE} - z_{CLR}) + F_{y,cascos}\,(z_w - z_{CLR}) = RM(\varphi),\qquad M_{eje}(\alpha) = 0 .$$`,
      },
      {
        h: 'Algoritmo',
        body: r`- Bucle interno a velocidad fija: con la deriva y la escora actuales se calcula el viento aparente, el equilibrio vela-cola y las fuerzas de la vela; la deriva se obtiene de la fuerza lateral y la escora invirtiendo la curva de momento adrizante. Se itera con relajación 0,6 hasta cambios menores que $10^{-4}$ rad.
- Bucle externo: método de Brent sobre la velocidad para anular $F_x - R$ (tolerancia $10^{-3}$ m/s), acotando primero el intervalo. Si a velocidad casi nula la vela no vence la resistencia, el barco no avanza.
- Si el momento escorante supera el adrizante máximo, el barco vuelca en esa condición.
- Al final se comprueba el asiento con el momento de cabeceo del empuje y el francobordo en proa del casco central y del patín de sotavento.`,
      },
      {
        h: 'Hipótesis y límites',
        body: r`- Equilibrio en tres grados de libertad (avance, deriva y escora) más el giro de la vela; el asiento sólo se comprueba al final y el timón va a 0°.
- Las fuerzas aerodinámicas de la vela se recalculan con la escora: el viento sobre la vela escorada se proyecta con $\cos\varphi$ y la altura de cada franja cambia.
- Sin olas ni rachas; la racha se estudia aparte con los brazos escorantes.`,
      },
    ],
    refs: [
      'Kerwin, J. E. (1978). A velocity prediction program for ocean racing yachts. MIT Report 78-11.',
      'Larsson, L., Eliasson, R. E. y Orych, M. (2014). Principles of Yacht Design, cap. 12.',
      'Brent, R. P. (1973). Algorithms for Minimization without Derivatives. Prentice-Hall.',
    ],
    validation: r`solver.test.ts y robust.test.ts: el equilibrio converge en todos los casos ensayados, el empuje iguala la resistencia en la solución y la escora coincide con la que da la curva de brazos escorantes (studies.test.ts, ±1,5°).`,
  },
  {
    id: 'estabilidad',
    group: 'equilibrio',
    title: 'Brazos escorantes y vuelco',
    col: 5,
    row: 0.9,
    summary: 'Curva GZ frente a los brazos de la vela en cuatro casos y viento de vuelco.',
    sections: [
      {
        h: 'Brazos escorantes',
        body: r`A cada escora $\varphi$ de la curva GZ se recalcula la fuerza de la vela con la velocidad y la deriva de la solución, y se convierte en brazo: $$a(\varphi) = \frac{M_{esc}(\varphi)}{\Delta\, g}.$$ Casos: viento actual; racha ($V_T\times1{,}4$) con el mismo ángulo de ataque; vela al ángulo de máxima fuerza escorante; vela en bandera ($\alpha = 0$). El equilibrio es el primer corte $GZ = a$; el brazo adrizante restante es $GZ - a$, y su máximo indica cuánto momento extra admite el barco antes de volcar. El área entre las dos curvas desde el equilibrio hasta el segundo corte (ángulo límite) es la reserva de energía frente a una racha, en $\mathrm{m\cdot rad}$, como en los criterios de viento de la IMO.`,
      },
      {
        h: 'Viento de vuelco',
        body: r`Sin arrancada y con viento de través, el viento de vuelco es aquel cuyo momento escorante máximo iguala el adrizante máximo. Como el momento escala aproximadamente con $V_T^2$ pero las polares dependen de Re, se itera un punto fijo $$V_{T,k+1} = V_{T,k}\sqrt{\frac{RM_{max}}{M_{esc}(V_{T,k})}}$$ desde 10 m/s. «Trimada» toma la máxima fuerza aerodinámica total orientada de costado (peor caso); «en bandera» la vela a $\alpha = 0$ más la resistencia de cascos y equipos. Ambos se muestran en nudos.`,
      },
      {
        h: 'Cómo leer la gráfica',
        body: r`- La distancia vertical entre la GZ y el brazo del viento actual en la escora de equilibrio es cero; a su derecha, la zona sombreada es lo que queda de estabilidad.
- Si la curva de racha corta la GZ antes de su máximo, el barco aguanta la racha escorando más; si no la corta, vuelca.
- Un trimarán tiene la GZ máxima muy pronto (cuando el patín de sotavento se hunde del todo o sale el casco central): a partir de ahí cada grado de escora quita estabilidad, por eso el diseño debe dejar un margen grande al viento de trabajo.`,
      },
    ],
    refs: [
      'IMO (2008). International Code on Intact Stability (2008 IS Code), parte A, §2.3 (criterio meteorológico).',
      'ISO 12217-2:2022. Small craft — Stability and buoyancy assessment and categorization — Part 2: Sailing boats.',
      'Deakin, B. (1991). The development of stability standards for UK sailing vessels. RINA Trans. 133.',
    ],
    validation: r`studies.test.ts: el equilibrio de la curva de brazos con el viento actual coincide con la escora del VPP (±1,5°), la racha escora más y la vela en bandera menos, y el brazo restante es positivo.`,
  },
  {
    id: 'estudios',
    group: 'estudios',
    title: 'Curvas, sensibilidad y optimización',
    col: 5,
    row: 2.4,
    summary: 'Polar de velocidades, barridos, mapas, sensibilidad y optimizador Nelder-Mead.',
    sections: [
      {
        h: 'Curvas de diseño',
        body: r`La ventana Curvas de diseño agrupa las gráficas por áreas. Aerodinámica: coeficientes del conjunto vela-cola de −4 a 90°, carga en altura, momento en el eje, curva ángulo de cola → α y polares del perfil. Resistencia: componentes apiladas a velocidad impuesta, resolviendo el equilibrio lateral a cada velocidad. VPP: polar de velocidades de 30° a 180° cada 15° para varios vientos (en nudos) e inmersión de los patines frente al viento. Hidrostática: inmersión de los patines frente a la escora, calado, francobordo, GM y KM frente al desplazamiento.`,
      },
      {
        h: 'Sensibilidad',
        body: r`Cada parámetro de diseño se varía $\pm10$ % con el resto fijo y se mide el cambio relativo de la velocidad y del viento de vuelco: $$S_i^\pm = \frac{y(p_i(1\pm0{,}1)) - y(p_i)}{y(p_i)}\times100 .$$ El gráfico de tornado ordena los parámetros por su efecto sobre la velocidad.`,
      },
      {
        h: 'Optimización',
        body: r`El optimizador maximiza la velocidad (en la condición actual o la media de varias) con restricciones de escora, viento de vuelco, reserva del patín y margen vela-cola, impuestas como penalizaciones: $$J(\mathbf{x}) = \bar V(\mathbf{x}) - \sum_j \frac{\max(0,\,g_j(\mathbf{x}))}{s_j} - 5\,[\text{vuelca}] .$$ Las variables se normalizan a $[0,1]$ dentro de su rango y se usa el método simplex de Nelder-Mead (reflexión 1, expansión 2, contracción 0,5, encogimiento 0,5), que no necesita derivadas, adecuado para una función con pequeños saltos numéricos. Se detiene por número de evaluaciones o cuando el simplex se reduce por debajo de $10^{-3}$. Es un óptimo local: conviene repetirlo desde otros diseños.`,
      },
      {
        h: 'El ángulo de la vela en la optimización',
        body: r`Las variables se eligen por grupos (casco central, patines, quilla y bulbo, timón, vela, cola y manejo de la vela). El ángulo de ataque $\alpha$ se puede tratar de dos formas:
- Como variable de diseño (grupo «Manejo de la vela», de 0 a 90°): un único ángulo fijo para todas las condiciones. Sirve para encontrar el ángulo de trabajo de un rumbo concreto, por ejemplo en pérdida con el viento abierto.
- Con «Optimizar α en cada condición»: en cada evaluación y cada condición se busca el $\alpha$ de máxima velocidad entre 0 y 90° (como el modo de manejo Optimizar). Es más lento, pero compara los diseños con la vela bien llevada en todos los rumbos.
Con la cola autoorientable se penaliza la pérdida (punto de trabajo poco fiable); con $\alpha$ impuesto u optimizado se admite.`,
      },
    ],
    refs: [
      'Nelder, J. A. y Mead, R. (1965). A simplex method for function minimization. Computer J. 7(4), 308–313.',
      'Saltelli, A. et al. (2008). Global Sensitivity Analysis: The Primer. Wiley, cap. 1.',
    ],
    validation: r`studies.test.ts: polar de velocidades con velocidad positiva de través, sensibilidad con el signo físico esperado (más altura de vela, menos viento de vuelco) y optimizador que no empeora la base y respeta los rangos.`,
  },
]
