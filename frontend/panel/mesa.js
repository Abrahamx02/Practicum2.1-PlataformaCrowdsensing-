// La Bandeja del operador: la lista y el mapa son lo mismo. Al tocar una fila el mapa va al lugar, al tocar un punto se marca su
// fila, y al mover el mapa la lista muestra lo que se ve en esa parte. En el celular la lista es una hoja que sube y baja con el
// dedo (mitad, solo lista, solo mapa) y cada posición tiene también su botón. En el computador se recorre con las flechas.
import { crearMapaBase } from "../js/mapa-base.js";
import { gestoCompleto, velocidadFinal } from "../js/gestos.js";
import { partirDireccion } from "../js/seguimiento.js";
import { api, estado, urlDeFoto } from "./datos.js";
import { cambiar, oyentes, paraCuando } from "./acciones.js";
import { abrirAsignar } from "./asignar.js";
import { NOMBRE_ATENCION, aviso, cuantos, el, icono, nombreCategoria, num, placa } from "./ui.js";

const GRUPOS = [["por_atender", "Por atender"], ["en_camino", "En camino"], ["por_confirmar", "Por confirmar"], ["cerrados", "Cerrados"]];
const ORDENES = [["espera", "Más días esperando"], ["urgente", "Lo más urgente"], ["nuevos", "Recién llegados"]];
const VACIO = { por_atender: ["check", "Nada por atender", "Cuando llegue un reporte, aparece aquí."], en_camino: ["ruta", "Nadie va en camino", "Al asignar un lugar, pasa a esta lista."],
  por_confirmar: ["camara", "Nada por confirmar", "Cuando una cuadrilla termina, aquí ves cómo quedó."], cerrados: ["archivo", "Nada cerrado en este tiempo", ""] };
const PAGINA = 50, MAXIMO_JUNTOS = 50;
const esHoja = matchMedia("(max-width: 899px) and (min-height: 481px)");
export const conCuadrillas = () => reglas.cuadrillas;
export let reglas = { cuadrillas: true, lugares_por_dia: 8 };

// ---------- lo que se dice de un problema en una línea ----------
export function titulo(r) { return partirDireccion(r.direccion)[0] || (r.zona ? "Parroquia " + r.zona : "Fuera de las parroquias"); }
export function vecinos(r) { return r.confirmaciones ? r.confirmaciones + (r.confirmaciones === 1 ? " vecino más" : " vecinos más") : ""; }
export function avisosDe(r) {
  const a = r.asignacion, salida = [], tarde = r.dias - r.plazo;
  if (r.primero) salida.push([r.primero.motivo, "tarde"]);
  if (a) salida.push(a.estado === "terminada" ? [a.encargado + " terminó", "va"] : ["Va " + a.encargado + ", " + paraCuando(a.para), paraCuando(a.para).startsWith("era") ? "tarde" : "va"]);
  if (r.volvio) salida.push(["Volvió: " + r.volvio.motivo.toLowerCase() + " (" + r.volvio.encargado + ")", "tarde"]);
  if (r.reabierto) salida.push(["Se reabrió: dicen que sigue igual", "tarde"]);
  if (r.vencido) salida.push([tarde === 1 ? "1 día fuera de plazo" : tarde + " días fuera de plazo", "tarde"]);
  else if (r.vence_en != null) salida.push([r.vence_en === 0 ? "Vence hoy" : r.vence_en === 1 ? "Vence mañana" : "Vence en " + r.vence_en + " días", "pronto"]);
  if (r.sin_tocar && !r.vencido) salida.push(["Nadie lo ha tocado", "pronto"]);
  if (r.prioridad === "alta" && !r.vencido && r.estado_atencion !== "resuelto" && r.estado_atencion !== "no_procede") salida.push(["Prioridad alta", "tarde"]);
  return salida;
}

// las fotos chicas se piden cuando la fila está por verse, no todas de golpe
const mirador = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((vistas) => vistas.forEach((v) => {
  if (!v.isIntersecting) return;
  mirador.unobserve(v.target);
  urlDeFoto(Number(v.target.dataset.foto)).then((u) => { const img = el("img", { src: u, alt: "" }); v.target.replaceChildren(img); }).catch(() => {});
}), { rootMargin: "300px" });
export function fotoChica(r, clase = "caso-foto") {
  const caja = el("span", { class: clase, "aria-hidden": "true" }, icono(r.categoria));
  if (r.foto_id && mirador && estado.perfil.permisos.includes("ver_fotos")) { caja.dataset.foto = r.foto_id; mirador.observe(caja); }
  return caja;
}

// ---------- la mesa ----------
export function crearMesa({ abrirCaso }) {
  const filtros = { texto: "", categoria: "", zona: "", prioridad: "", aviso: "", desde: "" };
  // sigueMapa: la lista muestra solo lo que se ve en el mapa. Al buscar o filtrar se suelta (se busca en toda la ciudad) y al quitarlo vuelve
  let grupo = "por_atender", orden = "espera", sigueMapa = true, quiereSeguir = true, hoja = "medio", varios = false, activa = false;
  let datos = { primero: [], datos: [], siguiente: null, total: 0, grupos: null }, elegido = null, pedido = 0, area = "", desplazado = 0, sucia = true, cargando = false;
  const marcados = new Map();
  const todos = () => [...datos.primero, ...datos.datos];
  const buscarFila = (id) => casos.querySelector('.caso[data-id="' + id + '"]');
  // lo que se desliza: la lista o, con el celular acostado, toda la columna
  const rueda = () => (getComputedStyle(casos).overflowY === "visible" ? lista : casos);
  // scrollIntoView también correría la hoja; aquí solo se mueve la lista, y hasta donde de verdad se ve
  function aLaVista(f, suave = false) {
    if (!f) return;
    const r = f.getBoundingClientRect(), donde = rueda(), c = donde.getBoundingClientRect(), fondo = Math.min(c.bottom, elemento.getBoundingClientRect().bottom) - (varios ? 86 : 0);
    const d = r.top < c.top ? r.top - c.top : r.bottom > fondo ? Math.min(r.top - c.top, r.bottom - fondo) : 0;
    if (Math.abs(d) > 1) donde.scrollBy({ top: d, behavior: suave ? "smooth" : "auto" });
  }

  // ---------- piezas de la lista ----------
  const pestanas = el("div", { class: "estados", role: "tablist", "aria-label": "Qué problemas ver" }, ...GRUPOS.map(([g, t]) =>
    el("button", { type: "button", role: "tab", "data-grupo": g, "aria-selected": String(g === grupo), onclick: () => elegirGrupo(g) }, el("b", { text: "–" }), el("span", { text: t }))));
  let esperaTexto = 0;
  const buscador = el("input", { type: "search", placeholder: "Calle, barrio o número", "aria-label": "Buscar por calle, barrio o número", enterkeyhint: "search", autocomplete: "off",
    oninput: () => { clearTimeout(esperaTexto); esperaTexto = setTimeout(() => ponerFiltros({ texto: buscador.value.trim() }), 350); }, onkeydown: (e) => { if (e.key === "Enter") buscador.blur(); } });
  const botonFiltrar = el("button", { type: "button", class: "boton boton-secundario", "aria-haspopup": "dialog", onclick: abrirFiltros }, icono("filtro"), el("span", { text: "Filtrar" }));
  const avisos = el("div", { class: "mesa-avisos", hidden: true });
  const selectorOrden = el("select", { "aria-label": "Ordenar", onchange: (e) => { orden = e.target.value; cargar(); } }, ...ORDENES.map(([v, t]) => el("option", { value: v, text: t })));
  const botonVarios = el("button", { type: "button", class: "boton-llano", onclick: () => verVarios(!varios) });
  const nota = el("p", { class: "mesa-nota", role: "status", hidden: true });
  const asa = el("button", { type: "button", class: "mesa-asa", "aria-label": "Subir o bajar la lista", onclick: () => ponerHoja(hoja === "lista" ? "medio" : hoja === "medio" ? "lista" : "medio") }, el("i"));
  const cabeza = el("div", { class: "mesa-cabeza" }, asa, pestanas, el("div", { class: "mesa-busca" }, el("label", {}, icono("buscar"), buscador), botonFiltrar), avisos,
    el("div", { class: "mesa-orden" }, el("label", { class: "orden" }, selectorOrden, icono("abajo")), botonVarios), nota);
  const casos = el("div", { class: "casos", tabindex: "0", "aria-label": "Problemas. Con las flechas pasas de uno a otro; con Enter lo abres" });
  const barraVarios = el("div", { class: "mesa-varios", hidden: true });
  const lista = el("section", { class: "mesa-lista", "aria-label": "Lista" }, cabeza, casos, barraVarios);

  // ---------- el mapa ----------
  const cuenta = el("span", { text: "Solo lo que se ve aquí" });
  const llave = el("input", { type: "checkbox", role: "switch", checked: true, onchange: () => { seguir(llave.checked); cargar(); } });
  const hayFiltro = () => Object.values(filtros).some((v) => v !== "");
  function seguir(si, recordar = true) { sigueMapa = llave.checked = si; if (recordar) quiereSeguir = si; }
  const interruptor = el("label", { class: "mesa-sigue solo-mesa-ancha" }, el("span", { class: "conmutador chico" }, llave, el("span")), cuenta);
  const botonHoja = el("button", { type: "button", class: "boton-mapa con-texto mesa-vista", onclick: () => ponerHoja(hoja === "mapa" ? "medio" : "mapa") });
  const mapa = crearMapaBase({
    titulo: "Mapa de problemas", modo: "atencion", colorPorTipo: true, leyenda: false, ampliar: false, nombres: NOMBRE_ATENCION, unidad: ["problema", "problemas"],
    contexto: () => ({ config: estado.config, zonas: estado.zonas }), nombreCategoria: (id) => nombreCategoria(estado.config, id),
    cabecera: el("div", { class: "mesa-arriba" }, interruptor, botonHoja),
    tapado: () => (esHoja.matches && hoja !== "mapa" ? tapadoPx : esHoja.matches ? 26 : 0),
    pedir: (bbox, zoom, porGesto) => {
      area = bbox;
      if (porGesto && esHoja.matches && !hayFiltro()) seguir(true);                   // en el celular no hay interruptor: mover el mapa es pedirlo
      if (sigueMapa && porGesto) cargar(true);
      return api("/incidencias/mapa?" + parametros({ bbox, zoom }));
    },
    ficha: (punto) => (esHoja.matches && hoja !== "mapa" ? null : fichaDe(punto)),
    alElegir: (punto) => {
      if (punto && esHoja.matches && hoja === "medio" && !buscarFila(punto.id)) { elegido = punto.id; setTimeout(() => { ponerHoja("mapa"); mapa.elegir(punto); }, 0); return; }      // sin fila a la vista: su tarjeta
      if (punto) marcar(punto.id, { desde: "mapa" }); else if (elegido !== null) { elegido = null; pintarElegido(); }
    },
  });
  const cajaMapa = el("div", { class: "mesa-mapa" }, mapa.elemento);
  const elemento = el("div", { class: "mesa", "data-hoja": hoja }, lista, cajaMapa);

  // ---------- la hoja del celular ----------
  let tapadoPx = 0;
  const alturas = () => { const h = elemento.clientHeight; return { lista: 0, medio: Math.round(h * .42), mapa: h - 32 }; };
  function acomodarHoja() {
    const suelta = !esHoja.matches, h = elemento.clientHeight, y = suelta ? 0 : alturas()[hoja];
    lista.style.transform = suelta ? "" : "translateY(" + y + "px)";
    casos.style.paddingBottom = suelta ? "" : y + 16 + "px";
    barraVarios.style.bottom = suelta ? "" : y + "px";
    tapadoPx = suelta ? 0 : h - (hoja === "lista" ? alturas().medio : y);           // con la lista entera el mapa sigue siendo el de antes, detrás
    mapa.elemento.firstElementChild.style.setProperty("--tapado", (suelta ? 0 : hoja === "lista" ? 0 : h - y) + "px");
    botonHoja.replaceChildren(icono(hoja === "mapa" ? "lista" : "mapa"), el("span", { text: hoja === "mapa" ? "Ver lista" : "Mapa grande" }));
    asa.setAttribute("aria-label", hoja === "lista" ? "Bajar la lista para ver el mapa" : "Subir la lista");
    asa.setAttribute("aria-expanded", String(hoja === "lista"));
  }
  function ponerHoja(cual, suave = true) {
    const antes = hoja;
    hoja = cual;
    elemento.dataset.hoja = cual;
    lista.classList.toggle("suave", suave);
    acomodarHoja();
    if (antes === cual) return;
    const r = elegido !== null ? todos().find((x) => x.id === elegido) : null;
    // en el mapa grande el elegido se ve con su tarjeta; en la lista, con sus botones en la fila
    if (cual === "mapa" || antes === "mapa") { if (r) mapa.elegir(r); else mapa.acomodar(); }
    else mapa.acomodar(r);
    pintarElegido();
    if (sigueMapa && cual !== "lista") mapa.recargar();
  }
  // arrastrar la cabecera de la lista. Vale despacio o rápido; si el dedo vuelve, la hoja vuelve
  let arrastre = null;
  cabeza.addEventListener("pointerdown", (e) => {
    if (!esHoja.matches || e.button > 0 || e.target.closest("input, select, .mesa-avisos")) return;
    arrastre = { id: e.pointerId, x: e.clientX, y: e.clientY, desde: alturas()[hoja], moviendo: false, muestras: [] };
  });
  window.addEventListener("pointermove", (e) => {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const dy = e.clientY - arrastre.y;
    if (!arrastre.moviendo) {
      if (Math.abs(dy) < 8) return;
      if (Math.abs(e.clientX - arrastre.x) > Math.abs(dy)) { arrastre = null; return; }
      arrastre.moviendo = true;
      lista.classList.remove("suave");
      try { cabeza.setPointerCapture(arrastre.id); } catch (err) { /* el dedo ya se levantó */ }
    }
    arrastre.ahora = Math.max(0, Math.min(alturas().mapa, arrastre.desde + dy));
    arrastre.muestras.push({ v: arrastre.ahora, t: performance.now() });
    if (arrastre.muestras.length > 10) arrastre.muestras.shift();
    lista.style.transform = "translateY(" + arrastre.ahora + "px)";
  });
  const soltar = (e) => {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const f = arrastre;
    arrastre = null;
    if (!f.moviendo) return;
    const evitar = (ev) => { ev.stopPropagation(); ev.preventDefault(); };          // soltar sobre un botón no lo pulsa
    window.addEventListener("click", evitar, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", evitar, { capture: true }), 60);
    const pasos = ["lista", "medio", "mapa"], alto = alturas(), v = velocidadFinal(f.muestras, performance.now()), i = pasos.indexOf(hoja), signo = f.ahora > f.desde ? 1 : -1;
    let destino = pasos.reduce((a, b) => (Math.abs(alto[b] - f.ahora) < Math.abs(alto[a] - f.ahora) ? b : a));
    if (destino === hoja && pasos[i + signo] && gestoCompleto(Math.abs(f.ahora - f.desde), v * signo, Math.min(90, Math.abs(alto[pasos[i + signo]] - f.desde) * .3))) destino = pasos[i + signo];
    if (e.type === "pointercancel") destino = hoja;
    ponerHoja(destino);
  };
  window.addEventListener("pointerup", soltar);
  window.addEventListener("pointercancel", soltar);
  new ResizeObserver(() => { if (activa) acomodarHoja(); }).observe(elemento);
  esHoja.addEventListener("change", () => { if (activa) { acomodarHoja(); mapa.soltar(); mapa.acomodar(); } });

  // ---------- pedir ----------
  function parametros(extra = {}) {
    const p = new URLSearchParams({ grupo });
    for (const [k, v] of Object.entries({ ...filtros, ...extra })) if (v !== "" && v != null) p.set(k, v);
    return p.toString();
  }
  // conservar: se queda lo que se ve hasta que llegue lo nuevo (y la lista no salta arriba)
  async function cargar(conservar = false) {
    const mio = ++pedido, arriba = rueda().scrollTop, hay = Math.min(200, Math.max(PAGINA, conservar === "mismo" ? datos.datos.length : 0));
    if (!conservar) { casos.replaceChildren(...[1, 2, 3, 4].map(() => el("div", { class: "esqueleto caso-esqueleto" }))); datos.siguiente = null; } else casos.classList.add("esperando");
    cargando = true;
    try {
      const r = await api("/incidencias?" + parametros({ orden, limite: hay, bbox: sigueMapa && area ? area : "" }));
      if (mio !== pedido) return;
      datos = r; reglas = r.reglas; sucia = false;
      pintarLista();
      pintarCabeza();
      rueda().scrollTop = conservar === "mismo" ? arriba : 0;
    } catch (e) {
      if (mio !== pedido) return;
      casos.replaceChildren(el("div", { class: "vacio-grande" }, icono("alerta"), el("strong", { text: e.estado ? "No se pudo cargar" : "Sin conexión" }), el("span", { text: e.estado ? e.message : "Revisa tu internet." }),
        el("button", { type: "button", class: "boton boton-secundario", text: "Volver a intentar", onclick: () => actualizar() })));
    } finally { if (mio === pedido) { cargando = false; casos.classList.remove("esperando"); } }
  }
  async function mas() {
    if (cargando || datos.siguiente == null) return;
    cargando = true;
    const mio = pedido, salto = datos.siguiente;
    try {
      const r = await api("/incidencias?" + parametros({ orden, limite: PAGINA, salto, bbox: sigueMapa && area ? area : "" }));
      if (mio !== pedido) return;
      const ya = new Set(todos().map((x) => x.id)), nuevos = r.datos.filter((x) => !ya.has(x.id));
      datos.datos.push(...nuevos); datos.siguiente = r.siguiente;
      const fin = casos.querySelector(".casos-fin");
      nuevos.forEach((x) => fin.before(fila(x)));
      pintarFin();
    } catch (e) { const fin = casos.querySelector(".casos-fin"); if (fin) { fin.hidden = false; fin.disabled = false; fin.textContent = "No llegó el resto. Toca para intentar otra vez"; } } finally { cargando = false; }
  }
  for (const x of [casos, lista]) x.addEventListener("scroll", () => { if (x === rueda() && x.scrollHeight - x.scrollTop - x.clientHeight < 500) mas(); }, { passive: true });
  elemento.addEventListener("scroll", () => { elemento.scrollTop = 0; });           // la hoja se mueve con su asa, no corriendo la caja

  function elegirGrupo(g) {
    if (g === grupo) return;
    grupo = g; elegido = null; filtros.aviso = "";
    marcados.clear(); verVarios(false);
    [...pestanas.children].forEach((b) => b.setAttribute("aria-selected", String(b.dataset.grupo === g)));
    selectorOrden.closest(".orden").hidden = g === "cerrados";
    mapa.soltar(); mapa.recargar(); cargar();
  }
  function ponerFiltros(cambios) {
    Object.assign(filtros, cambios);
    if (buscador.value.trim() !== filtros.texto) buscador.value = filtros.texto;
    seguir(hayFiltro() ? false : quiereSeguir, false);             // quien busca una calle la quiere encontrar esté donde esté
    mapa.soltar(); mapa.recargar(); cargar();
  }

  // ---------- pintar ----------
  function pintarCabeza() {
    for (const b of pestanas.children) b.firstChild.textContent = datos.grupos ? num(datos.grupos[b.dataset.grupo]) : "–";
    const enUso = ["categoria", "zona", "prioridad"].filter((k) => filtros[k] !== "").length;
    botonFiltrar.lastChild.textContent = enUso ? "Filtros (" + enUso + ")" : "Filtrar";
    botonFiltrar.classList.toggle("en-uso", enUso > 0);
    elemento.classList.toggle("con-filtro", hayFiltro());
    cuenta.textContent = "Solo lo que se ve aquí" + (sigueMapa ? " (" + num(datos.total) + ")" : "");
    const total = datos.grupos ? datos.grupos[grupo] : 0, menos = sigueMapa && datos.total < total;
    nota.hidden = !menos;
    if (menos) nota.replaceChildren(el("span", { text: num(datos.total) + " de " + num(total) + ", los que se ven en el mapa. " }), el("button", { type: "button", class: "boton-enlace", text: "Ver todos", onclick: () => { seguir(false); cargar(); } }));
    if (datos.avisos) pintarAvisos(datos.avisos);
    botonVarios.hidden = !reglas.cuadrillas || !["por_atender", "en_camino"].includes(grupo);
    botonVarios.replaceChildren(...(varios ? ["Cancelar"] : [icono("check"), "Elegir varios"]));
  }
  const TEXTO_AVISO = { vencidos: (n) => num(n) + " fuera de plazo", por_vencer: (n) => num(n) + (n === 1 ? " vence pronto" : " vencen pronto"), sin_tocar: (n) => num(n) + " sin tocar" };
  function pintarAvisos(listaAvisos) {
    const botones = listaAvisos.map((a) => {
      const junto = a.tipo === "juntos", puesto = junto ? filtros.desde !== "" && filtros.categoria === a.categoria && filtros.zona === String(a.zona_id) : filtros.aviso === a.tipo;
      return el("button", { type: "button", class: "aviso-chico " + a.tipo, "aria-pressed": String(puesto), onclick: () => {
        const limpio = { aviso: "", desde: "", categoria: "", zona: "" };
        ponerFiltros(puesto ? limpio : junto ? { ...limpio, categoria: a.categoria, zona: String(a.zona_id), desde: new Date(Date.now() - a.horas * 3600000).toISOString() } : { ...limpio, aviso: a.tipo });
      } }, junto ? icono("alerta") : null, junto ? num(a.n) + " de " + nombreCategoria(estado.config, a.categoria).toLowerCase() + " en " + a.zona + " en " + (a.horas === 1 ? "1 hora" : a.horas + " horas") : TEXTO_AVISO[a.tipo](a.n));
    });
    avisos.replaceChildren(...botones);
    avisos.hidden = !botones.length;
  }

  function fila(r) {
    const cerrado = grupo === "cerrados", dicho = r.descripcion || "";
    const dias = el("span", { class: "caso-dias" + (r.vencido ? " tarde" : "") }, el("b", { text: r.dias === 0 && !cerrado ? "Hoy" : String(r.dias) }), r.dias === 0 && !cerrado ? null : r.dias === 1 ? "día" : "días");
    if (r.dias === 0 && !cerrado) dias.classList.add("hoy");
    const cuerpo = el("button", { type: "button", class: "caso-cuerpo", tabindex: "-1", onclick: () => tocarFila(r) },
      varios ? el("span", { class: "caso-marca" }, icono("check")) : dias,
      el("span", { class: "caso-texto" }, el("strong", { text: titulo(r) }), dicho ? el("span", { class: "caso-dicho", text: dicho }) : null,
        el("small", { text: [nombreCategoria(estado.config, r.categoria), partirDireccion(r.direccion)[0] ? r.zona : "", vecinos(r)].filter(Boolean).join(", ") }),
        ...(cerrado ? [el("small", { class: "caso-aviso " + (r.estado_atencion === "resuelto" ? "bien" : ""), text: r.estado_atencion === "resuelto" ? "Resuelto" : "No procede" })]
          : avisosDe(r).slice(0, 2).map(([t, c]) => el("small", { class: "caso-aviso " + c, text: t })))),
      fotoChica(r));
    return el("div", { class: "caso" + (marcados.has(r.id) ? " marcado" : "") + (r.id === elegido ? " elegido" : ""), "data-id": r.id }, cuerpo);
  }
  function pintarLista() {
    const partes = [];
    if (datos.primero.length) {
      const quienes = [...new Set(datos.primero.map((x) => x.primero.por))];
      partes.push(el("div", { class: "casos-grupo" }, icono("bandera"), el("strong", { text: "Primero estos" }), el("span", { text: "los pidió " + quienes.join(" y ") })));
      for (const r of datos.primero) { partes.push(fila(r)); }
      if (datos.datos.length) partes.push(el("div", { class: "casos-grupo" }, el("strong", { text: "Los demás" })));
    }
    partes.push(...datos.datos.map(fila));
    if (!todos().length) {
      const conFiltro = hayFiltro(), fueraDelMapa = sigueMapa && datos.grupos && datos.grupos[grupo] > 0;
      const [dibujo, t, d] = conFiltro ? ["buscar", "Nada con esa búsqueda", ""] : fueraDelMapa ? ["mapa", "Nada en esta parte del mapa", "Hay " + num(datos.grupos[grupo]) + " en otras partes."] : VACIO[grupo];
      partes.push(el("div", { class: "vacio-grande" }, icono(dibujo), el("strong", { text: t }), d ? el("span", { text: d }) : null,
        conFiltro ? el("button", { type: "button", class: "boton boton-secundario", text: "Quitar los filtros", onclick: quitarFiltros })
          : fueraDelMapa ? el("button", { type: "button", class: "boton boton-secundario", text: "Ver todos", onclick: () => { seguir(false); cargar(); } }) : null));
    }
    partes.push(el("button", { type: "button", class: "casos-fin", onclick: mas, hidden: true }));
    casos.replaceChildren(...partes);
    pintarFin(); pintarElegido(); pintarVarios();
  }
  function pintarFin() {
    const fin = casos.querySelector(".casos-fin");
    if (!fin) return;
    fin.hidden = datos.siguiente == null; fin.textContent = "Ver más";
  }
  const quitarFiltros = () => ponerFiltros({ texto: "", categoria: "", zona: "", prioridad: "", aviso: "", desde: "" });

  // ---------- el problema elegido ----------
  function tocarFila(r) {
    if (varios) { alternar(r); return; }
    // con la lista entera no hay mapa a la vista: un toque lo abre. Si ya estaba elegido, también
    if ((esHoja.matches && hoja === "lista") || (elegido === r.id && !esHoja.matches)) { abrir(r.id); return; }
    marcar(r.id, { desde: "lista" });
  }
  function marcar(id, { desde }) {
    elegido = id;
    pintarElegido();
    const r = todos().find((x) => x.id === id);
    if (desde === "lista" && r) mapa.elegir(r);
    else aLaVista(buscarFila(id), true);
  }
  function pintarElegido() {
    casos.querySelectorAll(".caso.elegido").forEach((f) => { f.classList.remove("elegido"); const a = f.querySelector(".caso-acciones"); if (a) a.remove(); });
    if (elegido === null || varios) return;
    const f = buscarFila(elegido), r = todos().find((x) => x.id === elegido);
    if (!f || !r) return;
    f.classList.add("elegido");
    if (esHoja.matches && hoja === "medio") f.append(el("div", { class: "caso-acciones" }, ...botonesDe(r)));
  }
  // el paso que sigue y ver el detalle. En la fila (celular) y en la tarjeta del mapa
  function botonesDe(r) {
    const ver = (clase, texto) => el("button", { type: "button", class: "boton " + clase, text: texto, onclick: () => abrir(r.id) });
    if (grupo === "por_confirmar") return [ver("boton-primario", "Ver cómo quedó")];
    if (grupo === "cerrados") return [ver("boton-secundario", "Ver detalle")];
    const sigue = !reglas.cuadrillas ? (grupo === "por_atender" ? el("button", { type: "button", class: "boton boton-primario", text: "Empezar a atender", onclick: () => cambiar(r.id, { estado_atencion: "en_atencion" }, "Pasó a «En camino».") }) : null)
      : el("button", { type: "button", class: "boton " + (grupo === "por_atender" ? "boton-primario" : "boton-secundario"), text: grupo === "por_atender" ? "Asignar" : "Cambiar quién va", onclick: () => abrirAsignar({ ids: [r.id], actual: r.asignacion }) });
    return [sigue, ver(grupo === "por_atender" ? "boton-secundario" : "boton-primario", "Ver detalle")].filter(Boolean);
  }
  function fichaDe(punto) {
    const r = todos().find((x) => x.id === punto.id);
    const caja = el("div", { class: "ficha-caso" });
    const pintar = (x) => {
      const orden2 = todos(), i = orden2.findIndex((y) => y.id === x.id), ir = (paso) => { const y = orden2[i + paso]; if (y) marcar(y.id, { desde: "lista" }); };
      caja.replaceChildren(fotoChica(x, "ficha-foto"),
        el("div", { class: "ficha-dentro" },
          el("div", { class: "ficha-mov" }, el("span", { class: x.vencido ? "tarde" : "", text: grupo === "cerrados" ? NOMBRE_ATENCION[x.estado_atencion] : x.dias === 0 ? "Llegó hoy" : cuantos(x.dias, "día", "días") + " esperando" }),
            i >= 0 && orden2.length > 1 ? el("span", {}, el("button", { type: "button", "aria-label": "Anterior de la lista", disabled: i === 0, onclick: () => ir(-1) }, icono("atras")), el("button", { type: "button", "aria-label": "Siguiente de la lista", disabled: i === orden2.length - 1, onclick: () => ir(1) }, icono("siguiente"))) : null),
          el("h3", {}, titulo(x), " ", placa(x.id)), el("p", { text: x.descripcion || nombreCategoria(estado.config, x.categoria) + (x.zona ? ", " + x.zona : "") })),
        el("div", { class: "ficha-botones" }, ...botonesDe(x)));
    };
    if (r) pintar(r);
    else {                                   // está en el mapa pero todavía no en la lista
      caja.append(el("div", { class: "esqueleto" }));
      api("/reportes/" + punto.id).then((x) => pintar({ ...x, foto_id: x.fotos && x.fotos.length ? x.fotos[0].id : null })).catch((e) => { caja.replaceChildren(el("p", { class: "paso-ayuda", text: e.message })); });
    }
    return caja;
  }
  function abrir(id) { desplazado = rueda().scrollTop; abrirCaso(id); }

  // ---------- teclado (computador) ----------
  casos.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const lista2 = todos(), i = lista2.findIndex((x) => x.id === elegido);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const x = lista2[i < 0 ? 0 : Math.max(0, Math.min(lista2.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
      if (x) { marcar(x.id, { desde: "lista" }); aLaVista(buscarFila(x.id)); }
    } else if (e.key === "Enter" && i >= 0 && !e.target.closest(".caso-acciones")) { if (varios) alternar(lista2[i]); else abrir(elegido); } else if (e.key === " " && varios && i >= 0) alternar(lista2[i]);
    else return;
    e.preventDefault();
  });

  // ---------- elegir varios ----------
  function verVarios(si) {
    varios = si; marcados.clear();
    elemento.classList.toggle("varios", si);
    if (si) { elegido = null; mapa.soltar(); if (esHoja.matches) ponerHoja("lista"); }
    if (datos.grupos) { pintarLista(); pintarCabeza(); }
  }
  function alternar(r) {
    if (marcados.has(r.id)) marcados.delete(r.id);
    else if (marcados.size >= MAXIMO_JUNTOS) { aviso("Hasta " + MAXIMO_JUNTOS + " a la vez.", "info"); return; } else marcados.set(r.id, r);
    const f = buscarFila(r.id);
    f.classList.toggle("marcado", marcados.has(r.id));
    f.querySelector(".caso-cuerpo").setAttribute("aria-pressed", String(marcados.has(r.id)));
    pintarVarios();
  }
  function pintarVarios() {
    barraVarios.hidden = !varios;
    if (!varios) return;
    const n = marcados.size;
    barraVarios.replaceChildren(el("button", { type: "button", class: "boton boton-primario boton-ancho", disabled: !n, text: n ? "Asignar " + n + (n === 1 ? " lugar" : " lugares") : "Toca los que quieras asignar",
      onclick: () => abrirAsignar({ ids: [...marcados.keys()], vistas: [], actual: null, alListo: () => verVarios(false) }) }));
  }

  // ---------- filtros ----------
  function abrirFiltros() {
    const campo = (nombre, clave, opciones) => {
      const s = el("select", {}, ...opciones.map(([v, t]) => el("option", { value: v, text: t })));
      s.value = filtros[clave];
      return [clave, s, el("label", { class: "asignar-campo" }, el("span", { text: nombre }), s)];
    };
    const campos = [campo("Tipo de problema", "categoria", [["", "Todos"], ...estado.config.categorias.map((c) => [c.id, c.nombre])]),
      campo("Parroquia", "zona", [["", "Todas"], ...estado.zonas.map((z) => [String(z.id), z.nombre]), ["0", "Fuera de las parroquias"]]),
      campo("Prioridad", "prioridad", [["", "Todas"], ["alta", "Alta"], ["media", "Media"], ["baja", "Baja"]])];
    const ventana = el("dialog", { class: "hoja", "aria-label": "Filtrar" });
    ventana.append(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }), el("div", { class: "hoja-cabecera" }, el("h2", { text: "Filtrar" })),
      el("div", { class: "hoja-cuerpo" }, ...campos.map(([, , c]) => c), el("div", { class: "asignar-botones" },
        el("button", { type: "button", class: "boton boton-primario", text: "Ver", onclick: () => { ventana.close(); ponerFiltros({ desde: "", ...Object.fromEntries(campos.map(([k, s]) => [k, s.value])) }); } }),
        el("button", { type: "button", class: "boton boton-secundario", text: "Quitar los filtros", onclick: () => { ventana.close(); quitarFiltros(); } })))));
    ventana.addEventListener("close", () => ventana.remove(), { once: true });
    document.body.append(ventana);
    ventana.showModal();
  }

  // ---------- hacia afuera ----------
  function actualizar() { mapa.recargar(); return cargar(datos.grupos ? "mismo" : false); }
  oyentes.add(() => { if (activa) actualizar(); else sucia = true; });
  pintarCabeza();
  return {
    elemento, actualizar,
    mostrar() {
      activa = true;
      acomodarHoja();
      mapa.mostrar();
      if (sucia) actualizar();
      rueda().scrollTop = desplazado;
      const r = elegido !== null ? todos().find((x) => x.id === elegido) : null;
      if (r) { pintarElegido(); mapa.elegir(r); aLaVista(buscarFila(r.id)); }
    },
    ocultar() { if (activa) desplazado = rueda().scrollTop; activa = false; mapa.ocultar(); },
    // el orden de la lista, para pasar de un problema a otro desde el detalle
    lugarDe(id) { const t = todos(), i = t.findIndex((x) => x.id === id); return i < 0 ? null : { i, total: Math.max(t.length, datos.total), antes: t[i - 1] ? t[i - 1].id : null, despues: t[i + 1] ? t[i + 1].id : null }; },
    elegir(id) { elegido = id; },
    filtrar(cambios) { if (grupo !== "por_atender") elegirGrupo("por_atender"); ponerFiltros({ texto: "", categoria: "", zona: "", prioridad: "", aviso: "", desde: "", ...cambios }); },
    grupo: () => grupo,
    cerrar() { mapa.ocultar(); activa = false; },
  };
}
