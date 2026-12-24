// La Puerta de la Ciudad con vida: el río corre, las hojas y la bandera se mueven con el viento, las nubes avanzan, la neblina se arrastra
// por el Villonaco, cruzan golondrinas y al arupo se le caen flores. Todo sale de los dibujos de puerta/ y lo pinta la tarjeta gráfica
// (WebGL) en un solo lienzo. Es un adorno: si el equipo no puede, o se pone lento, se apaga solo y queda el dibujo quieto.

// el dibujo completo mide 1800 × 1650; los recortes y los puntos de datos.json van en esas medidas
const VERTICE = "attribute vec2 a; uniform vec4 marco; varying vec2 u; void main(){ gl_Position = vec4(a, 0., 1.); u = marco.xy + vec2(a.x * .5 + .5, .5 - a.y * .5) * marco.zw; }";
const RUIDO = "float azar(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }" +
  "float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(azar(i), azar(i + vec2(1., 0.)), f.x), mix(azar(i + vec2(0., 1.)), azar(i + vec2(1., 1.)), f.x), f.y); }";
// en la máscara: rojo, el agua y la bandera; verde, las hojas; azul, qué tan lejos está. En la otra mitad, cuánto cielo hay
const MASCARA = "uniform sampler2D mascara; vec3 M(vec2 p){ return texture2D(mascara, vec2(clamp(p.x, 2., 1797.) / 3600., p.y / 1650.)).rgb; } float S(vec2 p){ return texture2D(mascara, vec2(.5 + clamp(p.x, 2., 1797.) / 3600., p.y / 1650.)).r; }";
const FONDO = "precision highp float; varying vec2 u; uniform sampler2D foto, cielo; uniform vec4 recorte, bandera; uniform vec2 mira; uniform float t, noche, brillo, bruma, luces;" + RUIDO + MASCARA + `
vec3 B(vec2 p){ return texture2D(foto, (p - recorte.xy) / recorte.zw).rgb; }
vec3 C(vec2 p){ return texture2D(cielo, clamp(p, vec2(2.), vec2(1798., 1648.)) / vec2(1800., 1650.)).rgb; }
vec3 aire(vec2 p){
  if (noche > .5) {                                // titilan solo las estrellas: los puntos mas claros que el cielo de al lado (la luna no)
    vec2 q = p + mira; vec3 k = C(q); float l = dot(k, vec3(.333)), b = dot(C(q + vec2(7., 5.)) + C(q - vec2(7., 5.)), vec3(.1667));
    return k * (1. + smoothstep(.02, .1, l - b) * step(l, .9) * 1.1 * (ruido(p * .05 + t * 1.3) - .45)); }
  float a = fract(t / 80.), b = fract(t / 80. + .5); vec2 d = vec2(-(26. + 30. * smoothstep(520., 0., p.y)), 0.);
  return mix(C(p + mira + d * (a - .5)), C(p + mira + d * (b - .5)), abs(1. - 2. * a));
}
void main(){
  vec2 p = u; vec3 m = M(p);
  if (m.g > .03) {
    float n = ruido(p * .016 + vec2(t * .45, 0.)), r = .35 + 1.1 * ruido(vec2(t * .22 + p.x * .0016, 3.));
    p += vec2(sin(t * 1.25 + p.x * .011 + n * 4.) + .45 * sin(t * 2.9 + p.y * .06 + p.x * .04), .4 * cos(t * 1.7 + p.x * .03 + n * 5.)) * m.g * 1.7 * r * (.45 + n);
    if (M(p).g < .35) p = u;
  }
  float agua = m.r * step(900., u.y);
  if (agua > .03) {
    float cerca = smoothstep(1130., 1650., u.y);
    vec2 d = vec2(ruido(vec2(u.x * .022 + t * .55, u.y * .10 - t * .25)) - .5, ruido(vec2(u.x * .03 - t * .3, u.y * .13 + t * .4)) - .5);
    p += d * vec2(9. + 17. * cerca, 3. + 5. * cerca) * agua;
    if (M(p).r < .35) p = u;
  }
  vec3 c = B(p);
  if (agua > .03) { float g = ruido(vec2(u.x * .05 + t * .9, u.y * .30 - t * .6)) * ruido(vec2(u.x * .021 - t * .5, u.y * .17 + t * .3)); c += agua * smoothstep(.42, .8, g) * brillo * (c + .06); }
  if (m.b > .05 && u.y < 820.) {
    // las luces de la loma tiemblan un poco, como se ven de lejos
    if (luces > .5) {
      float l = dot(c, vec3(.333)), junto = dot(B(u + vec2(9., 6.)) + B(u - vec2(9., 6.)), vec3(.1667));
      c *= 1. + .6 * smoothstep(.12, .34, l - junto) * (ruido(u * .09 + vec2(t * 1.1, -t * .8)) - .45);
    }
    // bancos de neblina que se arrastran despacio; son del color del cielo que tienen detrás
    if (bruma > 0.) {
      vec2 q = vec2(u.x * .0024 - t * .0085, u.y * .0088 + t * .0012);
      float n = ruido(q * 1.6) * .56 + ruido(q * 3.7 + vec2(t * .011, 7.)) * .29 + ruido(q * 8.3 - vec2(t * .016, 3.)) * .15;
      vec3 fondo = (C(vec2(u.x - 420., 520.)) + C(vec2(u.x - 140., 560.)) + C(vec2(u.x + 140., 560.)) + C(vec2(u.x + 420., 520.))) * .25;
      c = mix(c, fondo, smoothstep(.36, .74, n) * bruma * smoothstep(.05, 1., m.b) * smoothstep(820., 690., u.y));
    }
  }
  float s = S(u);
  if (s > .004) c += s * (aire(u) - C(u));
  if (u.x > bandera.x - 4. && u.x < bandera.z + 12. && u.y > bandera.y - 16. && u.y < bandera.w + 16.) {
    float x = clamp((u.x - bandera.x) / (bandera.z - bandera.x), 0., 1.2), f = x * 6.5 - t * 4.6;
    c = mix(c, aire(u), clamp(m.r * 1.6, 0., 1.));
    vec2 q = u + vec2(2.2 * x * sin(f * .5), 5.5 * x * sin(f) + 2.5 * x * sin(f * .43 + 1.));
    c = mix(c, B(q) * (1. + .22 * x * cos(f)), smoothstep(.35, .8, M(q).r));
  }
  gl_FragColor = vec4(c, 1.);
}`;
// lo que va suelto en el aire. w: el lugar dentro del cuadrito (−1 a 1); e.x, cuánto se ve; e.y, cómo va el ala; e.z: 0 golondrina, 1 pétalo
const V_AIRE = "attribute vec4 a; attribute vec4 b; uniform vec4 marco; varying vec2 u, w; varying vec3 e; void main(){ u = a.xy; w = a.zw; e = b.xyz; vec2 q = (a.xy - marco.xy) / marco.zw; gl_Position = vec4(q.x * 2. - 1., 1. - q.y * 2., 0., 1.); }";
const F_AIRE = "precision highp float; varying vec2 u, w; varying vec3 e; uniform vec3 pluma, flor;" + MASCARA + `
void main(){
  if (e.z > .5) { float d = dot(w, w); gl_FragColor = vec4(flor, 1.) * e.x * smoothstep(1., .45, d); return; }
  float x = abs(w.x), ala = e.y * x * (1.25 - .7 * x) * .9, grueso = .15 * (1. - x) + .035;                 // dos alas finas y curvas
  float v = smoothstep(grueso + .10, grueso - .02, abs(w.y + ala)) * step(x, 1.);
  v = max(v, smoothstep(.20, .10, length(vec2(w.x * 1.5, w.y))));                                            // el cuerpo
  gl_FragColor = vec4(pluma, 1.) * v * e.x * S(u);                                                           // solo donde hay cielo: pasan por detrás de la torre
}`;

function programa(gl, vertice, fragmento) {
  const p = gl.createProgram();
  for (const [tipo, texto] of [[gl.VERTEX_SHADER, vertice], [gl.FRAGMENT_SHADER, fragmento]]) {
    const s = gl.createShader(tipo);
    gl.shaderSource(s, texto); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "sombreador");
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("enlace");
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const nombre = gl.getActiveUniform(p, i).name; u[nombre] = gl.getUniformLocation(p, nombre); }
  return { p, u };
}
const cargar = (ruta) => new Promise((bien, mal) => { const i = new Image(); i.onload = () => bien(i); i.onerror = () => mal(new Error(ruta)); i.decoding = "async"; i.src = ruta; });

// ---------- lo que pasa por el aire ----------
/** Golondrinas: cada tanto cruza una bandada chica, a lo lejos, por encima de la ciudad. Van sueltas, no en fila. Medidas del dibujo y segundos. */
export function crearBandadas(azar = Math.random) {
  let aves = [], espera = 2 + azar() * 5, t = 0;
  function paso(dt) {
    t += dt; if (!aves.length) espera -= dt;
    if (espera <= 0 && !aves.length) {
      const hacia = azar() < .5 ? 1 : -1, alto = 190 + azar() * 230, v = 62 + azar() * 26, cuantas = 3 + Math.floor(azar() * 5), sube = (azar() - .5) * 9;
      for (let i = 0; i < cuantas; i++) aves.push({ x: (hacia > 0 ? -60 : 1860) - hacia * azar() * 190, y: alto + (azar() - .5) * 95, hacia, v: v * (.93 + azar() * .14), sube, tam: 8 + azar() * 3.5, fase: azar() * 9, ritmo: 8.5 + azar() * 3 });
      espera = 8 + azar() * 20;
    }
    for (const a of aves) { a.x += a.hacia * a.v * dt; a.y += (a.sube + 7 * Math.sin(t * .6 + a.fase)) * dt; }
    aves = aves.filter((a) => (a.hacia > 0 ? a.x < 1880 : a.x > -80));
  }
  // aletean un rato y planean otro
  const ala = (a) => { const aletea = Math.max(0, Math.min(1, 2.2 * Math.sin(t * .8 + a.fase * 2) + .9)); return .35 + aletea * .75 * Math.sin(t * a.ritmo + a.fase); };
  return { paso, todas: () => aves, ala };
}
/** Las flores que suelta el arupo: pocas a la vez, y cada una cae a su manera. */
export function crearPetalos([copa, borde, suelo], azar = Math.random) {
  const radio = borde[0] - copa[0], uno = (alto) => ({ x: copa[0] + (azar() - .5) * radio * 1.7, y: copa[1] + (azar() - .3) * radio * .7 + alto, cae: 15 + azar() * 13, fase: azar() * 9, tam: 1.9 + azar() * 1.1, espera: alto ? 0 : azar() * 7, fin: suelo[1] - 14 + azar() * 40 });
  const todos = Array.from({ length: 6 }, () => uno(azar() * 100)); let t = 0;
  function paso(dt) {
    t += dt;
    todos.forEach((p, i) => {
      if (p.espera > 0) { p.espera -= dt; return; }
      p.x += (6 + 15 * Math.sin(t * 1.3 + p.fase)) * dt; p.y += p.cae * (1 + .35 * Math.sin(t * 2.1 + p.fase)) * dt;
      if (p.y > p.fin) todos[i] = uno(0);
    });
  }
  return { paso, todos: () => todos.filter((p) => p.espera <= 0) };
}

// cada cielo: cuánta neblina, si hay luces encendidas, el brillo del agua y el color de las golondrinas (sin color: no hay)
const AMBIENTE = {
  dia: { bruma: .10, brillo: .5, pluma: [.17, .20, .25] }, blanco: { bruma: .92, brillo: .22, pluma: [.24, .26, .29] }, nublado: { bruma: .70, brillo: .3 },
  limpio: { luces: 1, brillo: 1.3, pluma: [.09, .06, .05] }, naranja: { luces: 1, brillo: 1.3, pluma: [.10, .06, .06] }, violeta: { luces: 1, brillo: 1.3, pluma: [.09, .05, .11] },
  "blanco-tarde": { bruma: .72, luces: 1, brillo: .5, pluma: [.14, .15, .18] }, noche: { luces: 1, brillo: 1.3 }, "noche-nublada": { bruma: .45, luces: 1, brillo: 1.0 }
};

const NADA = { parar() {}, pausar() {}, sigue: () => false };

/**
 * Si va lenta, primero baja la nitidez. Si bajarla no la hace más rápida, el tope lo pone el equipo (30 cuadros por segundo para ahorrar
 * batería, por ejemplo): se le devuelve la nitidez. Solo se rinde por debajo de unos 20 cuadros por segundo.
 */
export function queHacer({ medio, previo, nitidez, completa }) {
  if (medio <= 25) return { nitidez, conforme: false, lento: false };
  if (previo > 25 && medio > previo * .85) return { nitidez: medio > 50 ? nitidez : completa, conforme: medio <= 50, lento: medio > 50 };
  if (nitidez > .75) return { nitidez: nitidez * .72, conforme: false, lento: false };
  return { nitidez, conforme: medio <= 50, lento: medio > 50 };
}

/**
 * Pone la escena viva en el lienzo. `alDejar` se llama si hay que volver al dibujo quieto ("no-puede" o "lento").
 * Con `insistir` (la encendieron a mano) no se rinde por lenta ni pide tarjeta gráfica. Devuelve { parar, pausar, sigue }.
 */
export async function darVida(lienzo, { cielo, archivo, recorte, datos, insistir = false, alEmpezar, alDejar }) {
  let vivo = true, cuadro = 0, pausada = false, arrancar = () => {};
  const gl = lienzo.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: !insistir });
  const dejar = (motivo) => { if (!vivo) return; vivo = false; cancelAnimationFrame(cuadro); limpiar(); alDejar(motivo); };
  const quitar = [], limpiar = () => { while (quitar.length) quitar.pop()(); };
  const oir = (donde, que, f) => { donde.addEventListener(que, f); quitar.push(() => donde.removeEventListener(que, f)); };
  if (!gl || !(gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT) || {}).precision) { dejar("no-puede"); return NADA; }
  try {
    const ambiente = AMBIENTE[cielo], imagenes = await Promise.all(["puerta/" + cielo + archivo + ".webp", "puerta/mascara.webp", "puerta/" + cielo + "-cielo.webp"].map(cargar));
    if (!vivo) return NADA;
    const fondo = programa(gl, VERTICE, FONDO), aire = programa(gl, V_AIRE, F_AIRE);
    imagenes.forEach((im, i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      for (const [q, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, q, v);
    });
    const entera = gl.createBuffer(), suelta = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, entera); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.useProgram(fondo.p); gl.uniform1i(fondo.u.foto, 0); gl.uniform1i(fondo.u.mascara, 1); gl.uniform1i(fondo.u.cielo, 2); gl.uniform4f(fondo.u.recorte, ...recorte); gl.uniform4f(fondo.u.bandera, datos.bandera[0][0], datos.bandera[1][1], datos.bandera[1][0], datos.bandera[0][1]);
    gl.uniform1f(fondo.u.noche, cielo === "noche" ? 1 : 0); gl.uniform1f(fondo.u.brillo, ambiente.brillo); gl.uniform1f(fondo.u.bruma, ambiente.bruma || 0); gl.uniform1f(fondo.u.luces, ambiente.luces || 0);
    const oscuro = cielo.startsWith("noche");
    gl.useProgram(aire.p); gl.uniform1i(aire.u.mascara, 1); gl.uniform3f(aire.u.pluma, ...(ambiente.pluma || [0, 0, 0])); gl.uniform3f(aire.u.flor, ...(ambiente.luces ? [.72, .36, .42] : [.93, .55, .66]));
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // el lienzo cubre su caja como lo haría «object-fit: cover»
    const completa = Math.min(window.devicePixelRatio || 1, 1.75);
    let nitidez = completa, marco = [0, 0, 1, 1];
    const medir = () => {
      const w = lienzo.clientWidth, h = lienzo.clientHeight;
      if (!w || !h) return;
      lienzo.width = Math.round(w * nitidez); lienzo.height = Math.round(h * nitidez);
      const k = Math.max(w / recorte[2], h / recorte[3]);
      marco = [recorte[0] + (recorte[2] - w / k) / 2, recorte[1] + (recorte[3] - h / k) / 2, w / k, h / k];
      gl.viewport(0, 0, lienzo.width, lienzo.height);
      if (pausada) arrancar();                 // cambiar el tamaño borra el lienzo
    };
    if (window.ResizeObserver) { const r = new ResizeObserver(medir); r.observe(lienzo); quitar.push(() => r.disconnect()); } else oir(window, "resize", medir);
    medir();

    const puntos = [], cuadro4 = (x, y, w, h, e, giro = 0) => {
      const c = Math.cos(giro), d = Math.sin(giro);
      for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]) puntos.push(x + p * w * c - q * h * d, y + p * w * d + q * h * c, p, q, ...e, 0);
    };

    // mover el ratón corre apenas las nubes: da profundidad
    const mira = [0, 0], quiere = [0, 0];
    if (matchMedia("(pointer: fine)").matches && document.documentElement.dataset.calma === undefined) oir(window, "pointermove", (e) => { quiere[0] = (e.clientX / innerWidth - .5) * 14; quiere[1] = (e.clientY / innerHeight - .5) * 6; });
    oir(lienzo, "webglcontextlost", (e) => { e.preventDefault(); dejar("no-puede"); });
    oir(document, "visibilitychange", () => { cancelAnimationFrame(cuadro); if (!document.hidden && vivo && !pausada) { antes = 0; cuadro = requestAnimationFrame(pintar); } });

    const aves = ambiente.pluma ? crearBandadas() : null, flores = oscuro || !datos.arupo ? null : crearPetalos(datos.arupo);
    let antes = 0, t = 20, suma = 0, cuantos = -20, primero = true, previo = 0, conforme = false;       // los primeros cuadros no cuentan: la página aún carga
    function pintar(ahora) {
      if (!vivo) return;
      if (!pausada) cuadro = requestAnimationFrame(pintar);
      const pasado = antes ? ahora - antes : 16;
      if (antes && pasado < 12) return;                    // en pantallas de 120 Hz basta con 60
      antes = ahora;
      const dt = Math.min(.05, pasado / 1000); t += dt;
      for (const i of [0, 1]) mira[i] += (quiere[i] - mira[i]) * Math.min(1, dt * 2.5);
      gl.disable(gl.BLEND); gl.useProgram(fondo.p); gl.bindBuffer(gl.ARRAY_BUFFER, entera); gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.vertexAttribPointer(gl.getAttribLocation(fondo.p, "a"), 2, gl.FLOAT, false, 0, 0);
      gl.uniform4f(fondo.u.marco, ...marco); gl.uniform1f(fondo.u.t, t); gl.uniform2f(fondo.u.mira, ...mira); gl.drawArrays(gl.TRIANGLES, 0, 3);
      puntos.length = 0;
      if (aves) { aves.paso(dt); for (const a of aves.todas()) cuadro4(a.x, a.y, a.tam, a.tam, [.82, aves.ala(a), 0], a.hacia * .06); }
      if (flores) { flores.paso(dt); for (const p of flores.todos()) cuadro4(p.x, p.y, p.tam, p.tam * .62, [.9, 0, 1], t * 1.4 + p.fase); }
      if (puntos.length) {
        gl.enable(gl.BLEND); gl.useProgram(aire.p); gl.uniform4f(aire.u.marco, ...marco); gl.bindBuffer(gl.ARRAY_BUFFER, suelta); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(puntos), gl.DYNAMIC_DRAW);
        ["a", "b"].forEach((n, i) => { const l = gl.getAttribLocation(aire.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, i * 16); });
        gl.drawArrays(gl.TRIANGLES, 0, puntos.length / 8);
      }
      if (primero) { primero = false; alEmpezar(); }
      if (pausada || conforme) return;
      if (pasado > 600) { suma = cuantos = 0; return; }        // no es lentitud: el navegador frena las ventanas que quedaron al fondo
      if (++cuantos > 0) suma += pasado;
      if (cuantos < 45) return;
      const sigue = queHacer({ medio: suma / cuantos, previo, nitidez, completa });
      previo = suma / cuantos; suma = cuantos = 0; conforme = sigue.conforme;
      if (sigue.lento && !insistir) { dejar("lento"); return; }
      if (sigue.nitidez !== nitidez) { nitidez = sigue.nitidez; medir(); }
    }
    arrancar = () => { cancelAnimationFrame(cuadro); antes = 0; cuadro = requestAnimationFrame(pintar); };
    arrancar();
  } catch { dejar("no-puede"); }
  return {
    sigue: () => vivo,
    pausar(si) { if (!vivo || si === pausada) return; pausada = si; cancelAnimationFrame(cuadro); if (!si) arrancar(); },
    parar() { if (!vivo) return; vivo = false; cancelAnimationFrame(cuadro); limpiar(); const fin = gl.getExtension("WEBGL_lose_context"); if (fin) fin.loseContext(); }
  };
}
