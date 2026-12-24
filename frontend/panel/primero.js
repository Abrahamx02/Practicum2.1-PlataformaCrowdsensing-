// «Poner primero»: el visualizador elige hasta diez casos y le salen arriba al operador en su Bandeja, con su nombre y el motivo.
// Salen solos cuando alguien los atiende.
import { partirDireccion } from "../js/seguimiento.js";
import { api, enviarJson, estado } from "./datos.js";
import { aviso, conCarga, el, icono, nombreCategoria } from "./ui.js";

const MOTIVOS = [["peligroso", "Es peligroso"], ["vecinos", "Muchos vecinos lo piden"], ["plazo", "Ya se pasó del plazo"]];
export const puedePedir = () => estado.perfil && estado.perfil.permisos.includes("pedir_primero");
const lugar = (x) => partirDireccion(x.direccion)[0] || (x.zona ? "Parroquia " + x.zona : "Sin dirección");

// alCambiar(): quien lo muestra se vuelve a pintar
export function botonPrimero(r, alCambiar) {
  if (!puedePedir() || r.estado_calidad === "descartar" || r.principal_id) return null;
  if (r.pedido) {
    return el("div", { class: "alerta primero-puesto" }, icono("bandera"), el("div", {}, el("p", { text: "Va primero en la Bandeja: " + r.pedido.texto.toLowerCase() + ". Lo pidió " + r.pedido.por + "." }),
      el("button", { type: "button", class: "boton-enlace", text: "Quitarlo", onclick: () => quitar(r.id).then(alCambiar) })));
  }
  if (r.estado_atencion !== "nuevo") return null;
  return el("button", { type: "button", class: "boton boton-secundario", onclick: () => abrirPedido(r, alCambiar) }, icono("bandera"), "Poner primero en la Bandeja");
}
async function quitar(id) {
  try { await api("/primero/" + id, { method: "DELETE" }); aviso("Ya no va primero."); } catch (e) { aviso(e.message, "error"); }
}
function abrirPedido(r, alCambiar) {
  let motivo = null;
  const ventana = el("dialog", { class: "dialogo", "aria-label": "Poner primero en la Bandeja" });
  const poner = el("button", { type: "button", class: "boton boton-primario", text: "Poner primero", disabled: true, onclick: () => conCarga(poner, async () => {
    try { await enviarJson("/primero/" + r.id, "PUT", { motivo }); ventana.close(); aviso("Listo, le sale arriba al operador."); alCambiar(); } catch (e) { aviso(e.message, "error"); }
  }) });
  const motivos = el("div", { class: "motivos", role: "radiogroup", "aria-label": "Por qué" }, ...MOTIVOS.map(([v, t]) => el("button", { type: "button", role: "radio", "aria-checked": "false", text: t, onclick: (e) => {
    motivo = v; poner.disabled = false; [...motivos.children].forEach((b) => b.setAttribute("aria-checked", String(b === e.currentTarget)));
  } })));
  ventana.append(el("div", { class: "dialogo-caja ancho" }, el("h2", { text: "Poner primero en la Bandeja" }), el("p", { class: "paso-ayuda", text: lugar(r) + ". El operador lo verá arriba, con tu nombre. Sale solo cuando alguien lo atiende." }),
    el("div", { class: "asignar-campo" }, el("span", { text: "¿Por qué este?" }), motivos), el("div", { class: "acciones" }, el("button", { type: "button", class: "boton boton-secundario", text: "Cancelar", onclick: () => ventana.close() }), poner)));
  ventana.addEventListener("close", () => ventana.remove(), { once: true });
  document.body.append(ventana);
  ventana.showModal();
}

// la lista de los que ya van primero, para revisarla o quitar alguno
export function botonDePrimeros(abrir) {
  if (!puedePedir()) return null;
  const numero = el("span", { text: "Van primero" });
  const boton = el("button", { type: "button", class: "boton boton-secundario", "aria-haspopup": "dialog", onclick: () => verPrimeros() }, icono("bandera"), numero);
  const contar = (d) => { numero.textContent = d.datos.length ? "Van primero: " + d.datos.length : "Van primero"; };
  api("/primero").then(contar).catch(() => {});
  async function verPrimeros() {
    let d;
    try { d = await api("/primero"); } catch (e) { aviso(e.message, "error"); return; }
    const cuerpo = el("div", { class: "hoja-cuerpo" }), ventana = el("dialog", { class: "hoja", "aria-label": "Los que van primero" });
    const pintar = () => {
      contar(d);
      cuerpo.replaceChildren(el("p", { class: "paso-ayuda", text: d.datos.length ? d.datos.length + " de " + d.maximo + ". Salen solos cuando alguien los atiende." : "Abre un reporte y toca «Poner primero en la Bandeja». Caben " + d.maximo + "." }),
        el("div", { class: "lista" }, ...d.datos.map((x) => el("div", { class: "fila-reporte fila-primero" }, el("span", { class: "ico-cat c-" + x.categoria }, icono(x.categoria)),
          el("button", { type: "button", class: "fila-texto", onclick: () => { ventana.close(); abrir(x.id); } }, el("strong", { text: lugar(x) }), el("small", { text: nombreCategoria(estado.config, x.categoria) + ". " + x.texto + ", " + x.por })),
          el("button", { type: "button", class: "boton-icono", "aria-label": "Quitar " + lugar(x), title: "Quitar", onclick: async () => { try { d = await api("/primero/" + x.id, { method: "DELETE" }); pintar(); } catch (e) { aviso(e.message, "error"); } } }, icono("cerrar"))))));
    };
    pintar();
    ventana.append(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }), el("div", { class: "hoja-cabecera" }, el("h2", { text: "Van primero" })), cuerpo));
    ventana.addEventListener("close", () => ventana.remove(), { once: true });
    document.body.append(ventana);
    ventana.showModal();
  }
  return boton;
}
