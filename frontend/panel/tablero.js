// Visualizador · Resumen. Ordenado por las preguntas de quien decide: cómo vamos, qué falta, dónde, cuándo. Cada fila y cada
// parroquia se toca para ver solo eso (con los mismos filtros de arriba).
import { ESTADOS, barraPartida, barras, filasPorEstado, mapaDeParroquias, mejorMomento, nombreBloque, porBloques, porcentaje, semanaPorHoras, serieDeDias, tarjetaGrafico, tendencia } from "./graficos.js";
import { api, cambiarFiltros, estado, filtros, nombreZona, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { contar } from "../js/nivel.js";
import { $, cuantos, duracionLegible, el, encabezado, icono, nombreCategoria, num, tarjeta } from "./ui.js";

let yaContadas = false;
const SIN_FECHA = { todo: 1, "": 1 };
const diaLocal = (d) => new Date(d.getTime() - 5 * 36e5).toISOString().slice(0, 10);          // hora de Loja (UTC-5)
const minuscula = (t) => t[0].toLowerCase() + t.slice(1);

// «+12 % que en los 30 días anteriores»: solo si hay con qué comparar
export function cambio(ahora, antes) {
  if (antes == null) return "";
  if (!antes) return ahora ? "antes no hubo ninguno" : "";
  const p = Math.round(100 * (ahora - antes) / antes);
  return p === 0 ? "igual que el periodo anterior" : (p > 0 ? "+" : "−") + Math.abs(p) + " % que el periodo anterior";
}

// Lo más importante, en frases: sale de las mismas cifras de abajo
export function enPocasPalabras(s, nombreDe, zonaDe) {
  const frases = [], tipos = s.atencion_por_categoria || [], zonas = (s.atencion_por_zona || []).filter((z) => z.clave !== null), total = tipos.reduce((a, t) => a + t.total, 0);
  if (!total) return frases;
  if (tipos.length > 1) {
    const donde = zonas.length > 1 ? ". La parroquia con más problemas es " + zonaDe(zonas[0].clave) + " (" + num(zonas[0].total) + ")" : "";
    frases.push(["reportes", "Lo que más se reporta es " + minuscula(nombreDe(tipos[0].clave)) + ": " + num(tipos[0].total) + " de " + num(total) + " problemas (" + porcentaje(tipos[0].total, total) + ")" + donde + "."]);
  }
  const atrasados = tipos.reduce((a, t) => a + t.atrasados, 0);
  if (atrasados) {
    const peor = [...tipos].sort((a, b) => b.atrasados - a.atrasados)[0];
    frases.push(["alerta", cuantos(atrasados, "problema abierto ya pasó", "problemas abiertos ya pasaron") + " su plazo" + (tipos.length > 1 && atrasados > 1 ? "; " + num(peor.atrasados) + " son de " + minuscula(nombreDe(peor.clave)) : "") + "."]);
  } else frases.push(["check", "Ningún problema abierto se ha pasado de su plazo."]);
  const momento = mejorMomento(porBloques(s.por_dia_y_hora));
  if (momento && s.reportes >= 20) frases.push(["reloj", "Se reporta más los " + minuscula(momento.dia).replace(/(sábado|domingo)$/, "$1s") + ", de " + nombreBloque(momento.bloque) + "."]);
  return frases;
}

function cifra(titulo, valor, nota, { dibujo = "", tono = "", alTocar = null, medidor = null } = {}) {
  const barra = medidor ? el("div", { class: "cifra-medidor" }, el("i"), el("b", { title: "Meta: " + medidor.meta + " %" })) : null;
  if (barra) { barra.firstChild.style.width = Math.min(100, medidor.valor) + "%"; barra.lastChild.style.left = medidor.meta + "%"; }
  const cuanto = el("strong", { text: valor });
  if (!yaContadas) contar(cuanto, valor);                 // suben una vez, al entrar; al filtrar cambian de golpe
  return el(alTocar ? "button" : "div", { class: "cifra-clave " + tono, ...(alTocar ? { type: "button", onclick: alTocar } : {}) }, el("span", {}, dibujo ? icono(dibujo) : null, titulo), cuanto, barra, el("small", { text: nota }));
}

export async function pintarTablero() {
  const raiz = $("vista-tablero");
  const cuerpo = el("div", { class: "rejilla tablero" }, el("div", { class: "esqueleto" }), el("div", { class: "esqueleto" }));
  const previo = raiz.querySelector(".tablero"), cabeza = [encabezado("Resumen"), barraDeFiltros(["zona", "categoria", "periodo", "hora"])];
  if (previo) { previo.classList.add("actualizando"); raiz.replaceChildren(...cabeza, previo); } else raiz.replaceChildren(...cabeza, cuerpo);
  const poner = (nodo) => { if (raiz.querySelector(".tablero")) raiz.querySelector(".tablero").replaceWith(nodo); };
  let s;
  const pedido = pintarTablero.pedido = (pintarTablero.pedido || 0) + 1;
  try { s = await api("/estadisticas?" + parametros({}, { texto: false, atencion: false }).toString()); }
  catch (e) { if (pedido === pintarTablero.pedido) poner(el("div", { class: "rejilla tablero" }, el("div", { class: "alerta error" }, icono("alerta"), el("p", { text: e.message })))); return; }
  if (pedido !== pintarTablero.pedido) return;               // se cambió el filtro mientras tanto

  const a = s.atencion, meta = s.metas, tipo = (id) => nombreCategoria(estado.config, id);
  const abiertos = a.problemas - a.resueltos - a.no_procede, porAtender = Math.max(0, a.problemas - a.no_procede), avance = porAtender ? Math.round(100 * a.resueltos / porAtender) : 0;
  const filtrar = (cambios) => () => cambiarFiltros(cambios);
  const deTipo = s.atencion_por_categoria.map((f) => ({ ...f, nombre: tipo(f.clave), plazo: meta.plazos[f.clave], icono: f.clave, clase: "c-" + f.clave, alTocar: filtrar({ categoria: filtros.categoria === f.clave ? "" : f.clave }) }));
  const deZona = s.atencion_por_zona.map((f) => ({ ...f, nombre: f.clave === null ? "Fuera de las parroquias" : nombreZona(f.clave), alTocar: filtrar({ zona: filtros.zona === String(f.clave || 0) ? "" : String(f.clave || 0) }) }));
  const tablaDe = (titulo, filas) => ({ columnas: [titulo, "Total", ...ESTADOS.map(([, t]) => t), "Fuera de plazo"], filas: filas.map((f) => [f.nombre, f.total, ...ESTADOS.map(([k]) => f[k]), f.atrasados]) });
  const edad = s.edad_abiertos, edades = [["q2", "Menos de 3 días", edad.hasta_3], ["q3", "De 3 a 6 días", edad.hasta_7], ["q4", "De 1 a 4 semanas", edad.hasta_30], ["q5", "Más de un mes", edad.mas_de_30]];
  const desde = SIN_FECHA[filtros.periodo] || filtros.periodo === "rango" ? null : filtros.periodo === "hoy" ? diaLocal(new Date()) : diaLocal(new Date(Date.now() - Number(filtros.periodo) * 864e5));
  const serie = serieDeDias(s.por_dia, s.resueltos_por_dia, desde, desde ? diaLocal(new Date()) : null);
  const semana = porBloques(s.por_dia_y_hora), momento = mejorMomento(semana), frases = enPocasPalabras(s, tipo, nombreZona);
  const calidad = s.por_estado || {}, canales = { web: "Navegador", pwa: "Instalada desde el navegador", app: "App de Android o iPhone", sin_dato: "Sin dato (versiones anteriores)" };

  poner(!s.reportes ? el("div", { class: "rejilla tablero" }, el("div", { class: "tarjeta vacio-grande" }, icono("tablero"), el("strong", { text: "No hay reportes con estos filtros" }), el("span", { text: "Prueba con otro periodo o quita algún filtro." }))) : el("div", { class: "rejilla tablero" }, ...[
    el("div", { class: "cifras-clave" },
      cifra("Abiertos", num(abiertos), "de " + cuantos(a.problemas, "problema", "problemas"), { dibujo: "bandeja" }),
      cifra("Fuera de plazo", num(a.atrasados), "según el plazo de cada tipo", { dibujo: "alerta", tono: a.atrasados ? "tono-alerta" : "tono-bien" }),
      cifra("Resueltos", avance + " %", "la meta es " + meta.porcentaje_resueltos + " %", { dibujo: "check", tono: avance >= meta.porcentaje_resueltos ? "tono-bien" : "", medidor: { valor: avance, meta: meta.porcentaje_resueltos } }),
      cifra("Tiempo hasta resolver", s.horas_hasta_resolver != null ? duracionLegible(s.horas_hasta_resolver) : "—", a.resueltos ? num(a.en_plazo) + " de " + num(a.resueltos) + " dentro del plazo" : "todavía no se resuelve ninguno", { dibujo: "reloj" })),
    frases.length ? el("section", { class: "tarjeta en-palabras" }, el("h2", { text: "En pocas palabras" }), el("ul", {}, ...frases.map(([d, t]) => el("li", {}, icono(d), el("span", { text: t }))))) : null,
    el("div", { class: "rejilla dos" },
      tarjetaGrafico("Qué se reporta y cómo va", { nota: "Problemas por tipo. Toca uno para ver solo ese.", cuerpo: filasPorEstado(deTipo), tabla: tablaDe("Tipo", deTipo) }),
      el("div", { class: "rejilla" },
        tarjetaGrafico("Hace cuánto esperan los abiertos", { nota: cuantos(abiertos, "problema recibido o en camino", "problemas recibidos o en camino") + ".", cuerpo: barraPartida(edades, "Antigüedad de los problemas abiertos"), tabla: { columnas: ["Hace", "Problemas"], filas: edades.map(([, t, n]) => [t, n]) } }),
        tarjetaGrafico("Cómo va por parroquia", { nota: "Toca una para ver solo esa.", cuerpo: filasPorEstado(deZona), tabla: tablaDe("Parroquia", deZona) }))),
    tarjetaGrafico("Lo que llega y lo que se resuelve", { nota: serie.some((p) => p.desde !== p.hasta) ? "Por semana. Si la línea verde va por debajo, el trabajo se acumula." : "Por día. Si la línea verde va por debajo, el trabajo se acumula.", cuerpo: tendencia(serie),
      tabla: { columnas: ["Desde", "Hasta", "Recibidos", "Resueltos"], filas: serie.map((p) => [p.desde, p.hasta, p.recibidos, p.resueltos]) } }),
    el("div", { class: "rejilla dos" },
      tarjetaGrafico("Dónde se concentran", { nota: "Problemas en cada parroquia, sin contar los repetidos.", cuerpo: mapaDeParroquias(estado.zonas, Object.fromEntries(s.atencion_por_zona.map((f) => [f.clave, f.total])), { elegida: filtros.zona, alTocar: (z) => cambiarFiltros({ zona: filtros.zona === String(z.id) ? "" : String(z.id) }) }) }),
      el("div", { class: "rejilla" },
        tarjetaGrafico("Cuándo se reporta", { nota: momento ? "El momento con más reportes: " + minuscula(momento.dia) + " de " + nombreBloque(momento.bloque) + "." : "", cuerpo: semanaPorHoras(semana),
          tabla: { columnas: ["Día", ...Array.from({ length: 12 }, (_, b) => nombreBloque(b))], filas: ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"].map((d, i) => [d, ...semana[i]]) } }),
        tarjetaGrafico("Desde dónde reportan", { cuerpo: barras(Object.entries(s.por_canal || {}).map(([k, n]) => [canales[k] || k, n]), { total: s.reportes }) }))),
    tarjeta("Participación", el("dl", { class: "datos-cortos" }, ...[
        ["Reportes", num(s.reportes), cambio(s.reportes, s.anterior && s.anterior.reportes)], ["Personas que reportaron", num(s.participantes), ""],
        ["Reportes que confirman otro", num(s.agrupados), s.agrupados ? "se suman al mismo problema" : ""], ["Con foto", porcentaje(s.con_foto, s.reportes), num(s.fotos) + (s.fotos === 1 ? " foto" : " fotos")],
        ["Tiempo para reportar", s.duracion_mediana_s != null ? Math.round(s.duracion_mediana_s) + " s" : "—", "la mitad tarda menos que esto"]].map(([t, v, n]) => el("div", {}, el("dt", { text: t }), el("dd", {}, el("strong", { text: v }), n ? el("small", { text: n }) : null))))),
    tarjetaGrafico("Calidad de los reportes", { nota: "El detalle está en la pestaña Calidad.", cuerpo: barraPartida([["k-aceptar", "Aceptados", calidad.aceptar || 0], ["k-revisar", "Por revisar", calidad.revisar || 0], ["k-descartar", "Descartados", calidad.descartar || 0]], "Calidad de los reportes") })].filter(Boolean)));
  yaContadas = true;
}
