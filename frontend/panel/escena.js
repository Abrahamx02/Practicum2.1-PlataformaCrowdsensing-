// La Puerta de la Ciudad con vida: el río corre, las hojas y la bandera se mueven con el viento, las nubes avanzan y pasan autos
// hacia la ciudad, a paso de puente. Todo sale de los dibujos de puerta/ y lo pinta la tarjeta gráfica (WebGL) en un solo lienzo.
// Es un adorno: si el equipo no puede, o se pone lento, se apaga solo y queda el dibujo quieto (ver js/nivel.js).

const TODO = [1800, 1650];                    // tamaño del dibujo completo; los recortes y los puntos de datos.json van en estas medidas
const VERTICE = "attribute vec2 a; uniform vec4 marco; varying vec2 u; void main(){ gl_Position = vec4(a, 0., 1.); u = marco.xy + vec2(a.x * .5 + .5, .5 - a.y * .5) * marco.zw; }";
const RUIDO = "float azar(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }" +
  "float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(azar(i), azar(i + vec2(1., 0.)), f.x), mix(azar(i + vec2(0., 1.)), azar(i + vec2(1., 1.)), f.x), f.y); }";
// en la máscara: rojo, el agua y la bandera; verde, las hojas; azul, lo que tapa a los autos. En la otra mitad, cuánto cielo hay
const MASCARA = "uniform sampler2D mascara; vec3 M(vec2 p){ return texture2D(mascara, vec2(clamp(p.x, 2., 1797.) / 3600., p.y / 1650.)).rgb; } float S(vec2 p){ return texture2D(mascara, vec2(.5 + clamp(p.x, 2., 1797.) / 3600., p.y / 1650.)).r; }";
const FONDO = "precision highp float; varying vec2 u; uniform sampler2D foto, cielo; uniform vec4 recorte, bandera; uniform vec2 mira; uniform float t, noche, brillo;" + RUIDO + MASCARA + `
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
const V_AUTO = "attribute vec4 a; attribute vec4 b; uniform vec4 marco; varying vec2 u, w; varying vec3 e; void main(){ u = a.xy; w = a.zw; e = b.xyz; vec2 q = (a.xy - marco.xy) / marco.zw; gl_Position = vec4(q.x * 2. - 1., 1. - q.y * 2., 0., 1.); }";
// e.x: cuánto se ve · e.y: qué tan adentro del arco va · e.z: 0 auto, 1 luz de los faros
const F_AUTO = "precision highp float; varying vec2 u, w; varying vec3 e; uniform sampler2D autos;" + MASCARA + `
void main(){
  float b = M(u).b, tapa = e.y > .02 ? smoothstep(.28, .44, b) : smoothstep(.72, .92, b);
  if (e.z > .5) { float d = dot(w, w); gl_FragColor = vec4(vec3(1., .80, .52) * exp(-d * 3.4) * e.x * (1. - tapa) * step(d, 1.), 0.); return; }
  vec4 c = texture2D(autos, w); c.rgb *= 1. - .62 * e.y; gl_FragColor = c * e.x * (1. - tapa);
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

// ---------- el tránsito ----------
const DESDE = -67, HASTA = 8.5, ARCO = -2, SEPARACION = 14, AUTOS = ["blanco", "plomo", "azul", "vino", "negro"];
/** Los autos del puente: una sola vía, hacia la ciudad. Salen de rato en rato y frenan un poco antes del arco. Metros y segundos. */
export function crearTransito(azar = Math.random) {
  let autos = [], espera = .3, turno = Math.floor(azar() * AUTOS.length);
  function paso(dt) {
    espera -= dt;
    const ultimo = autos[autos.length - 1];
    if (espera <= 0 && (!ultimo || ultimo.y - DESDE > SEPARACION + 4)) {
      turno = (turno + 1 + Math.floor(azar() * (AUTOS.length - 1))) % AUTOS.length;            // nunca dos iguales seguidos
      autos.push({ tipo: AUTOS[turno], y: DESDE, v: 7, tope: 6.4 + azar() * 1.9 });
      espera = 3.5 + azar() * 6.5;
    }
    autos.forEach((a, i) => {
      const delante = autos[i - 1], hueco = delante ? delante.y - a.y : 99, alArco = Math.abs(a.y - ARCO);
      const quiere = Math.min(a.tope, alArco < 17 ? 4 + alArco * .16 : 99, hueco < SEPARACION ? delante.v * .9 : 99);
      a.v += Math.max(-3.2 * dt, Math.min(1.7 * dt, quiere - a.v));
      a.y += a.v * dt;
    });
    autos = autos.filter((a) => a.y < HASTA);
  }
  return { paso, todos: () => autos };                    // el que va más lejos se pinta primero
}

const NADA = { parar() {}, pausar() {}, sigue: () => false };
const LUZ = { dia: "dia", nublado: "nublado", limpio: "naranja", naranja: "naranja", violeta: "naranja", noche: "noche", "noche-nublada": "noche" };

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
    const luz = LUZ[cielo], imagenes = await Promise.all(["puerta/" + cielo + archivo + ".webp", "puerta/mascara.webp", "puerta/" + cielo + "-cielo.webp", "puerta/autos-" + luz + ".webp"].map(cargar));
    if (!vivo) return NADA;
    const fondo = programa(gl, VERTICE, FONDO), movil = programa(gl, V_AUTO, F_AUTO), flota = datos.autos[luz], via = datos.via;
    imagenes.forEach((im, i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, i === 3);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      for (const [q, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, q, v);
    });
    const [aw, ah] = [imagenes[3].naturalWidth, imagenes[3].naturalHeight], entera = gl.createBuffer(), suelta = gl.createBuffer(), luces = luz === "noche" || luz === "naranja";
    gl.bindBuffer(gl.ARRAY_BUFFER, entera); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.useProgram(fondo.p); gl.uniform1i(fondo.u.foto, 0); gl.uniform1i(fondo.u.mascara, 1); gl.uniform1i(fondo.u.cielo, 2); gl.uniform4f(fondo.u.recorte, ...recorte); gl.uniform4f(fondo.u.bandera, datos.bandera[0][0], datos.bandera[1][1], datos.bandera[1][0], datos.bandera[0][1]);
    gl.uniform1f(fondo.u.noche, cielo === "noche" ? 1 : 0); gl.uniform1f(fondo.u.brillo, luz === "dia" ? .5 : luces ? 1.3 : .3);
    gl.useProgram(movil.p); gl.uniform1i(movil.u.mascara, 1); gl.uniform1i(movil.u.autos, 3);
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

    // un punto de la calle: dónde cae en el dibujo y cuántos puntos mide un metro ahí
    const enVia = (y) => {
      const i = Math.max(0, Math.min(via.length - 2, Math.floor((y - via[0][0]) / 2))), a = via[i], b = via[i + 1], f = (y - a[0]) / 2, m = (j) => a[j] + (b[j] - a[j]) * f;
      return [m(1), m(2), m(3)];
    };
    const puntos = [];
    const cuadroDe = (esquinas, texturas, e) => { for (const i of [0, 1, 2, 2, 1, 3]) puntos.push(...esquinas[i], ...texturas[i], ...e, 0); };
    function pintarAuto(a) {
      const lista = flota.autos[a.tipo], [x, y, k] = enVia(a.y), dentro = Math.max(0, Math.min(1, (a.y - ARCO) / 7)), ve = 1 - Math.max(0, Math.min(1, (a.y - 5.5) / 3));
      let i = lista.findIndex((f) => f[0] > a.y); i = i < 0 ? lista.length - 1 : Math.max(1, i);
      const antes = lista[i - 1], despues = lista[i], mezcla = Math.max(0, Math.min(1, (a.y - antes[0]) / (despues[0] - antes[0])));
      // entre un puesto y el siguiente se ve uno y encima aparece el otro: así el auto gira sin saltos
      for (const [f, cuanto] of mezcla < .5 ? [[antes, 1], [despues, mezcla * 2]] : [[despues, 1], [antes, (1 - mezcla) * 2]]) {
        if (cuanto < .02) continue;
        const s = k / enVia(f[0])[2] / flota.escala, [, tx, ty, w, h, ax, ay] = f, x0 = x - ax * s, y0 = y - ay * s, x1 = x0 + w * s, y1 = y0 + h * s;
        cuadroDe([[x0, y0], [x1, y0], [x0, y1], [x1, y1]], [[tx / aw, ty / ah], [(tx + w) / aw, ty / ah], [tx / aw, (ty + h) / ah], [(tx + w) / aw, (ty + h) / ah]], [ve * cuanto, dentro, 0]);
      }
      if (!luces) return;
      // la luz de los faros sobre la calle, delante del auto
      const borde = [[-1, -1], [1, -1], [-1, 1], [1, 1]], metro = k * 2.344, [cx, cy] = enVia(a.y + 7), [ex, ey] = enVia(a.y + 12.5), l = [ex - cx, ey - cy], n = [metro * 1.75, metro * .32];
      cuadroDe(borde.map(([p, q]) => [cx + l[0] * p + n[0] * q, cy + l[1] * p + n[1] * q]), borde, [.34 * ve, dentro, 1]);
    }

    // mover el ratón corre apenas las nubes: da profundidad
    const mira = [0, 0], quiere = [0, 0];
    if (matchMedia("(pointer: fine)").matches && document.documentElement.dataset.calma === undefined) oir(window, "pointermove", (e) => { quiere[0] = (e.clientX / innerWidth - .5) * 14; quiere[1] = (e.clientY / innerHeight - .5) * 6; });
    oir(lienzo, "webglcontextlost", (e) => { e.preventDefault(); dejar("no-puede"); });
    oir(document, "visibilitychange", () => { cancelAnimationFrame(cuadro); if (!document.hidden && vivo && !pausada) { antes = 0; cuadro = requestAnimationFrame(pintar); } });

    const transito = crearTransito(); for (let i = 0; i < 90; i++) transito.paso(.1);        // al abrir ya hay alguien pasando
    let antes = 0, t = 20, suma = 0, cuantos = -20, primero = true, previo = 0, conforme = false;       // los primeros cuadros no cuentan: la página aún carga
    function pintar(ahora) {
      if (!vivo) return;
      if (!pausada) cuadro = requestAnimationFrame(pintar);
      const pasado = antes ? ahora - antes : 16;
      if (antes && pasado < 12) return;                    // en pantallas de 120 Hz basta con 60
      antes = ahora;
      const dt = Math.min(.05, pasado / 1000); t += dt; transito.paso(dt);
      for (const i of [0, 1]) mira[i] += (quiere[i] - mira[i]) * Math.min(1, dt * 2.5);
      gl.disable(gl.BLEND); gl.useProgram(fondo.p); gl.bindBuffer(gl.ARRAY_BUFFER, entera); gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.vertexAttribPointer(gl.getAttribLocation(fondo.p, "a"), 2, gl.FLOAT, false, 0, 0);
      gl.uniform4f(fondo.u.marco, ...marco); gl.uniform1f(fondo.u.t, t); gl.uniform2f(fondo.u.mira, ...mira); gl.drawArrays(gl.TRIANGLES, 0, 3);
      puntos.length = 0; transito.todos().forEach(pintarAuto);
      if (puntos.length) {
        gl.enable(gl.BLEND); gl.useProgram(movil.p); gl.uniform4f(movil.u.marco, ...marco); gl.bindBuffer(gl.ARRAY_BUFFER, suelta); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(puntos), gl.DYNAMIC_DRAW);
        ["a", "b"].forEach((n, i) => { const l = gl.getAttribLocation(movil.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, i * 16); });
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
