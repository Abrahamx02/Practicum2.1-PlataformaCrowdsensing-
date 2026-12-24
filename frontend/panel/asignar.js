// «¿Quién va?»: elegir una cuadrilla (la sugerida sale primero) o escribir el nombre de alguien sin cuenta, para qué día y con qué
// indicación. Sirve para un problema o para varios a la vez.
import { api, enviarJson } from "./datos.js";
import { diasParaIr, listo, paraCuando } from "./acciones.js";
import { $, aviso, conCarga, confirmar, el, icono } from "./ui.js";

const metros = (m) => (m < 120 ? "ya va a pasar por aquí" : m < 1000 ? "ya va a estar a " + Math.round(m / 50) * 50 + " m" : "");
let ultimo = { para: 0 };                 // lo último que se eligió, para no repetirlo en cada asignación

// ids: los problemas. actual: su asignación viva, si la tiene (se está cambiando). alListo(), alCancelar()
export function formularioAsignar({ ids, actual = null, alListo, alCancelar }) {
  const dias = diasParaIr();
  let para = dias[ultimo.para] ? ultimo.para : 0, elegido = null, nombre = "", maximo = 8, pedido = 0;
  const lista = el("div", { class: "quien-lista", role: "radiogroup", "aria-label": "Quién va" }, el("div", { class: "esqueleto" }), el("div", { class: "esqueleto" }));
  const titulo = el("h2", { text: actual ? "¿Quién va ahora?" : ids.length > 1 ? "¿Quién va a estos " + ids.length + " lugares?" : "¿Quién va?" });
  const aviso1 = el("p", { class: "quien-aviso", role: "status", hidden: true });
  const indicacion = el("input", { type: "text", maxlength: "280", autocomplete: "off", enterkeyhint: "done", placeholder: "Ej.: lleven mezcla en frío", value: actual ? actual.indicacion : "" });
  const enviar = el("button", { type: "submit", class: "boton boton-primario", text: "Enviar", disabled: true });
  const cuando = el("div", { class: "segmentos segmentos-ancho", role: "group", "aria-label": "Para cuándo" }, ...dias.map(([, t], i) =>
    el("button", { type: "button", "aria-pressed": String(i === para), text: t, onclick: () => { para = i; [...cuando.children].forEach((b, k) => b.setAttribute("aria-pressed", String(k === i))); cargar(); } })));
  const forma = el("form", { class: "asignar", onsubmit: (e) => { e.preventDefault(); if (!enviar.disabled) conCarga(enviar, guardar).then(revisar); } }, titulo, lista,
    el("div", { class: "asignar-campo" }, el("span", { text: "¿Para cuándo?" }), cuando),
    el("label", { class: "asignar-campo" }, el("span", {}, "Indicación ", el("small", { text: "(opcional)" })), indicacion), aviso1,
    el("div", { class: "asignar-botones" }, enviar, el("button", { type: "button", class: "boton boton-secundario", text: "Cancelar", onclick: alCancelar })));

  const campoNombre = el("input", { type: "text", class: "quien-otra", maxlength: "80", autocomplete: "off", placeholder: "Nombre de quien va", "aria-label": "Nombre de quien va", oninput: () => { nombre = campoNombre.value.trim(); revisar(); } });
  const sugeridos = el("datalist", { id: "nombres-sin-cuenta" });
  campoNombre.setAttribute("list", "nombres-sin-cuenta");

  function revisar() {
    const otra = elegido === "otra";
    enviar.disabled = otra ? !nombre : !elegido;
    enviar.textContent = otra ? (nombre ? "Asignar a " + nombre : "Asignar") : elegido ? "Enviar a " + elegido.nombre : "Enviar";
    const pasa = elegido && !otra && elegido.ese_dia + ids.length > maximo;
    aviso1.hidden = !pasa;
    if (pasa) aviso1.textContent = elegido.nombre + " quedaría con " + (elegido.ese_dia + ids.length) + " lugares ese día. El máximo sugerido es " + maximo + ".";
  }
  function opcion(c) {
    const otra = c === "otra";
    const detalle = otra ? "Escribe el nombre y queda anotado" : (c.ese_dia ? c.ese_dia + (c.ese_dia === 1 ? " lugar " : " lugares ") : "Libre ") + (para > 1 ? "el " : "") + dias[para][1].toLowerCase();
    const radio = el("input", { type: "radio", name: "quien-va", onchange: () => { elegido = c; revisar(); if (otra) { campoNombre.hidden = false; campoNombre.focus(); } else campoNombre.hidden = true; } });
    return el("label", { class: "quien" }, radio, el("i"), el("span", {}, el("strong", { text: otra ? "Otra persona, sin cuenta" : c.nombre + (c.area ? ", " + c.area : "") }),
      el("small", {}, detalle, !otra && c.cerca_m != null && metros(c.cerca_m) ? el("em", { text: ", " + metros(c.cerca_m) }) : null)), c.sugerida ? el("b", { text: "Sugerida" }) : null);
  }
  async function cargar() {
    const mio = ++pedido, antes = elegido;
    let r;
    try { r = await api("/cuadrillas/sugeridas?reportes=" + ids.join(",") + "&para=" + dias[para][0]); }
    catch (e) { if (mio === pedido && !lista.querySelector("input")) lista.replaceChildren(el("div", { class: "alerta error" }, icono("alerta"), el("div", {}, el("p", { text: e.message }), el("button", { type: "button", class: "boton-enlace", text: "Volver a intentar", onclick: cargar })))); return; }
    if (mio !== pedido) return;
    maximo = r.maximo;
    sugeridos.replaceChildren(...r.sin_cuenta.map((n) => el("option", { value: n })));
    const opciones = [...r.cuadrillas, "otra"], filas = opciones.map(opcion);
    lista.replaceChildren(...filas, campoNombre, sugeridos);
    if (!r.cuadrillas.length) lista.prepend(el("p", { class: "paso-ayuda", text: "Todavía no hay cuadrillas con cuenta: escribe quién va. El administrador las crea en Cuentas." }));
    // queda elegida la de antes; si no, la que ya lo tenía, la sugerida, o la única que hay
    const previa = antes === "otra" ? "otra" : r.cuadrillas.find((c) => antes && c.id === antes.id) || (antes ? null : r.cuadrillas.find((c) => actual && c.id === actual.cuadrilla_id) || r.cuadrillas.find((c) => c.sugerida) || (r.cuadrillas.length === 1 ? r.cuadrillas[0] : r.cuadrillas.length ? null : "otra"));
    elegido = previa || null;
    campoNombre.hidden = elegido !== "otra";
    if (elegido) filas[opciones.indexOf(elegido)].querySelector("input").checked = true;
    revisar();
  }

  async function guardar(vistas = actual ? [actual.id] : []) {
    const quien = elegido === "otra" ? { encargado: nombre } : { cuadrilla_id: elegido.id };
    let r;
    try { r = await enviarJson("/asignaciones", "POST", { reportes: ids, para: dias[para][0], indicacion: indicacion.value.trim(), vistas, ...quien }); }
    catch (e) { aviso(e.estado ? e.message : "Sin conexión: no se asignó. Inténtalo otra vez.", "error"); if (e.estado === 409) cargar(); return; }
    ultimo = { para };
    // otra persona lo asignó mientras tanto: se dice quién y se decide
    if (r.ya_asignados.length) {
      const uno = r.ya_asignados[0], varios = r.ya_asignados.length > 1;
      const cambiarlo = await confirmar({ titulo: varios ? r.ya_asignados.length + " lugares ya tenían a alguien" : "Ya va " + uno.encargado,
        texto: (varios ? "Otra persona los asignó mientras elegías. " : (uno.por ? uno.por + " lo asignó " : "Se asignó ") + "mientras elegías, " + paraCuando(uno.para) + ". ") + (varios ? "¿Los pasamos a " : "¿Lo pasamos a ") + r.encargado + "?",
        boton: "Pasar a " + r.encargado, cancelar: "Dejarlo así" });
      if (cambiarlo) { await guardar([...vistas, ...r.ya_asignados.map((x) => x.asignacion)]); return; }
    }
    if (r.asignados.length) listo((r.asignados.length === 1 ? "Va " : r.asignados.length + " lugares para ") + r.encargado + ", " + paraCuando(dias[para][0]) + ".", r.asignados);
    else aviso(r.cerrados.length ? "Ya estaba cerrado: no hizo falta asignarlo." : "Se quedó como estaba.", "info");
    if (r.cerrados.length && r.asignados.length) aviso(r.cerrados.length === 1 ? "Uno ya estaba cerrado y no se asignó." : r.cerrados.length + " ya estaban cerrados y no se asignaron.", "info");
    alListo(r);
  }
  cargar();
  return forma;
}

// en una ventana: desde abajo en el celular, al centro en el computador
export function abrirAsignar(opciones) {
  let hecho = null;
  const ventana = el("dialog", { class: "hoja hoja-asignar", "aria-label": "Asignar" });
  ventana.append(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }), el("div", { class: "hoja-cuerpo" },
    formularioAsignar({ ...opciones, alListo: (r) => { hecho = r; ventana.close(); }, alCancelar: () => ventana.close() }))));
  ventana.addEventListener("close", () => { ventana.remove(); if (hecho && opciones.alListo) opciones.alListo(hecho); }, { once: true });
  ($("hoja").parentElement || document.body).append(ventana);
  ventana.showModal();
}
