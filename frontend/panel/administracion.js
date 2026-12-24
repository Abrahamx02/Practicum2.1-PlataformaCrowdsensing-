// Administrador: cuentas, zonas, participantes (retiro), sistema (servidor, seguridad, mapa, API, auditoria) y datos
// (importar, recalcular, datos antiguos y respaldo). A proposito no tiene tablero ni mapa de datos.
import { api, bajar, enviarJson, estado, recargarZonas } from "./datos.js";
import { crearMapa } from "./mapa.js";
import { $, NOMBRE_ROL, aviso, bytes, conCarga, confirmar, cuantos, el, encabezado, fechaCorta, fechaLarga, hace, icono, minutosLegibles, num, pedirClave, porciento, preguntar, tarjeta, selectorArchivo } from "./ui.js";

const error = (caja, e) => caja.replaceChildren(el("div", { class: "alerta error" }, icono("alerta"), el("p", { text: e.message })));
const esqueleto = (caja) => caja.replaceChildren(el("div", { class: "esqueleto" }), el("div", { class: "esqueleto" }));

// muestra una clave temporal UNA vez, con boton para copiarla
function mostrarClaveTemporal(usuario, clave) {
  const dialogo = $("dialogo");
  dialogo.replaceChildren(el("div", { class: "dialogo-caja" },
    el("h2", { text: "Clave temporal de " + usuario }),
    el("p", { class: "paso-ayuda", text: "Entrégasela en persona o por un canal privado. Se muestra solo esta vez: el servidor no la guarda. Al entrar, la persona tendrá que poner una suya." }),
    el("code", { class: "clave-temporal", text: clave }),
    el("div", { class: "acciones" },
      el("button", { type: "button", class: "boton boton-secundario", onclick: async () => { try { await navigator.clipboard.writeText(clave); aviso("Copiada."); } catch (e) { aviso("Cópiala a mano.", "error"); } } }, icono("copiar"), "Copiar"),
      el("button", { type: "button", class: "boton boton-primario", text: "Listo", onclick: () => dialogo.close() }))));
  dialogo.showModal();
}

// ---------- cuentas ----------
// Qué hace cada rol, dicho para quien lo va a asignar
const ROLES = {
  operador: ["bandeja", "Recibe los problemas en la Bandeja, decide quién va a cada lugar, confirma cómo quedó y cierra el caso."],
  cuadrilla: ["gente", "Va a los lugares que le asignen: ve su ruta en el celular, toma la foto y avisa si terminó. No ve la Bandeja ni nada de quien reportó."],
  visualizador: ["tablero", "Mira los datos: resumen, mapa y calidad. Revisa los reportes dudosos y puede pedir que un caso vaya primero."],
  administrador: ["escudo", "Cuida la plataforma: cuentas, parroquias, participantes, ajustes y respaldos. No ve los reportes en el panel; solo salen en el respaldo, que pide su clave y queda en la auditoría."],
};
const iconoDeRol = (rol) => (ROLES[rol] || ["usuarios"])[0];
// las áreas son las de «quién lo atiende» de cada tipo (Ajustes): con eso se sugiere la cuadrilla que le toca
function selectorDeArea(valor = "", alCambiar = () => {}) {
  const areas = [...new Set([...(estado.config.categorias || []).map((c) => c.atiende).filter(Boolean), valor].filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const s = el("select", { "aria-label": "Área", onchange: () => alCambiar(s.value) }, el("option", { value: "", text: "De todo" }), ...areas.map((a) => el("option", { value: a, text: a })));
  s.value = valor;
  return s;
}

function crearCuenta(alTerminar) {
  const usuario = el("input", { type: "text", id: "cuenta-usuario", placeholder: "maria.perez", autocomplete: "off", "aria-label": "Usuario", pattern: "[A-Za-z0-9._\\-]{3,40}", maxlength: "40", autocapitalize: "none", spellcheck: "false",
    title: "De 3 a 40 letras sin tildes, números, punto, guion o guion bajo, sin espacios", required: true });
  const nombre = el("input", { type: "text", id: "cuenta-nombre", placeholder: "María Pérez", autocomplete: "off", "aria-label": "Nombre" });
  const roles = el("fieldset", { class: "roles" }, el("legend", { text: "Qué va a hacer" }), ...Object.entries(ROLES).map(([clave, [dibujo, texto]], i) =>
    el("label", { class: "rol" }, el("input", { type: "radio", name: "rol-nuevo", value: clave, checked: i === 0 }), el("span", { class: "rol-caja" }, icono(dibujo), el("strong", { text: NOMBRE_ROL[clave] }), el("small", { text: texto })))));
  const area = selectorDeArea(), campoArea = el("label", { class: "form-cuenta-area", hidden: true }, el("span", {}, "Área ", el("small", { text: "para sugerirla cuando le toque" })), area);
  roles.addEventListener("change", () => { const c = roles.querySelector("input:checked").value === "cuadrilla"; campoArea.hidden = !c; nombre.placeholder = c ? "Cuadrilla 2" : "María Pérez"; usuario.placeholder = c ? "cuadrilla2" : "maria.perez"; });
  const fallo = el("div", { class: "alerta error", role: "alert", hidden: true }, icono("alerta"), el("p"));
  const crear = el("button", { type: "submit", class: "boton boton-primario", text: "Crear cuenta" });
  const formulario = el("form", { class: "form-cuenta", onsubmit: (e) => { e.preventDefault(); fallo.hidden = true; conCarga(crear, async () => {
    try {
      const r = await enviarJson("/usuarios", "POST", { usuario: usuario.value.trim(), nombre: nombre.value.trim(), rol: roles.querySelector("input:checked").value, area: area.value });
      ventana.close();
      mostrarClaveTemporal(r.cuenta.usuario, r.clave_temporal);
      alTerminar();
    } catch (err) { fallo.hidden = false; fallo.lastChild.textContent = err.message; }
  }); } },
  el("div", { class: "form-cuenta-campos" }, el("label", { for: "cuenta-usuario" }, el("span", { text: "Usuario" }), usuario), el("label", { for: "cuenta-nombre" }, el("span", {}, "Nombre ", el("small", { text: "(opcional)" })), nombre)), roles, campoArea, fallo,
  el("div", { class: "form-cuenta-pie" }, el("p", { class: "paso-ayuda", text: "Al crearla verás una clave temporal una sola vez. La persona pone la suya al entrar." }), crear));
  const ventana = el("dialog", { class: "dialogo dialogo-cuenta", "aria-label": "Crear una cuenta" }, el("div", { class: "dialogo-caja" }, el("h2", { text: "Crear una cuenta" }), formulario));
  ventana.addEventListener("close", () => ventana.remove(), { once: true });
  document.body.append(ventana);
  ventana.showModal();
}

const devueltos = (r) => (r.lugares_devueltos ? " " + cuantos(r.lugares_devueltos, "lugar volvió", "lugares volvieron") + " a la Bandeja." : "");

export async function pintarCuentas() {
  const raiz = $("vista-cuentas"), lista = el("div", { class: "lista lista-cuentas" });
  raiz.replaceChildren(encabezado("Cuentas", el("button", { type: "button", class: "boton boton-primario", onclick: () => crearCuenta(dibujar) }, icono("mas"), "Crear cuenta")),
    lista, el("p", { class: "paso-ayuda nota", text: "Cada persona entra con su propia cuenta: así la auditoría dice quién hizo qué." }));
  async function dibujar() {
    esqueleto(lista);
    try {
      const cuentas = await api("/usuarios");
      lista.replaceChildren(...cuentas.map((c) => {
        const yo = c.usuario === estado.perfil.usuario;
        const cambiarRol = el("select", { "aria-label": "Rol de " + c.usuario, disabled: yo, onchange: async (e) => {
          if (c.rol === "cuadrilla" && !await confirmar({ titulo: "¿Quitarle el rol de cuadrilla a " + (c.nombre || c.usuario) + "?", texto: "Los lugares que tenga pendientes vuelven a la Bandeja.", boton: "Cambiar rol" })) { e.target.value = c.rol; return; }
          try { const r = await enviarJson("/usuarios/" + c.id, "PATCH", { rol: cambiarRol.value }); aviso("Rol cambiado. Sus sesiones abiertas se cerraron." + devueltos(r)); dibujar(); }
          catch (err) { aviso(err.message, "error"); dibujar(); }
        } }, ...Object.entries(NOMBRE_ROL).map(([k, t]) => el("option", { value: k, text: t })));
        cambiarRol.value = c.rol;
        return el("div", { class: "fila-cuenta-equipo" + (c.activo ? "" : " inactiva") },
          el("span", { class: "ico-cat c-otro" }, icono(iconoDeRol(c.rol))),
          el("span", { class: "fila-texto" }, el("strong", { text: c.usuario + (c.nombre ? ", " + c.nombre : "") + (yo ? " (tú)" : "") }),
            el("small", { text: (c.activo ? "" : "Desactivada, ") + (c.conexiones_frenadas ? "Alguien falló la clave varias veces, " : "") + (c.debe_cambiar_clave ? "Con clave temporal, " : "") +
              (c.ultimo_acceso ? "entró " + hace(c.ultimo_acceso) : "nunca entró") })),
          el("span", { class: "cuenta-rol" }, cambiarRol, c.rol === "cuadrilla" ? selectorDeArea(c.area || "", async (area) => { try { await enviarJson("/usuarios/" + c.id, "PATCH", { area }); aviso("Área cambiada."); } catch (err) { aviso(err.message, "error"); dibujar(); } }) : null),
          el("div", { class: "acciones-cuenta" },
            el("button", { type: "button", class: "boton boton-texto boton-chico", text: "Nueva clave", disabled: yo, onclick: async () => {
              if (!await confirmar({ titulo: "¿Nueva clave temporal para " + c.usuario + "?", texto: "Su clave actual deja de servir y se cierran sus sesiones.", boton: "Generar" })) return;
              try { const r = await api("/usuarios/" + c.id + "/restablecer", { method: "POST" }); mostrarClaveTemporal(c.usuario, r.clave_temporal); dibujar(); } catch (err) { aviso(err.message, "error"); }
            } }),
            el("button", { type: "button", class: "boton boton-texto boton-chico", text: c.activo ? "Desactivar" : "Activar", disabled: yo, onclick: async () => {
              if (c.activo && !await confirmar({ titulo: "¿Desactivar la cuenta " + c.usuario + "?", texto: "No podrá entrar hasta que la actives otra vez." + (c.rol === "cuadrilla" ? " Los lugares que tenga pendientes vuelven a la Bandeja." : ""), boton: "Desactivar" })) return;
              try { const r = await enviarJson("/usuarios/" + c.id, "PATCH", { activo: !c.activo }); aviso((c.activo ? "Cuenta desactivada." : "Cuenta activada.") + devueltos(r)); dibujar(); } catch (err) { aviso(err.message, "error"); }
            } }),
            el("button", { type: "button", class: "boton boton-texto boton-chico texto-peligro", text: "Borrar", disabled: yo, onclick: async () => {
              if (!await confirmar({ titulo: "¿Borrar la cuenta " + c.usuario + "?", texto: "Lo que hizo queda en la auditoría y el historial como «cuenta borrada»." + (c.rol === "cuadrilla" ? " Los lugares que tenga pendientes vuelven a la Bandeja." : ""), boton: "Borrar", peligro: true })) return;
              try { await api("/usuarios/" + c.id, { method: "DELETE" }); aviso("Cuenta borrada."); dibujar(); } catch (err) { aviso(err.message, "error"); }
            } })));
      }));
    } catch (e) { error(lista, e); }
  }
  dibujar();
}

// ---------- zonas ----------
let mapaZonas = null;
export async function pintarZonas() {
  const raiz = $("vista-zonas");
  if (!mapaZonas) mapaZonas = crearMapa({ datos: false, ubicarme: false });
  const lista = el("div", { class: "lista" });
  const archivo = el("input", { type: "file", accept: ".geojson,.json,application/geo+json,application/json", "aria-label": "Archivo GeoJSON de zonas" });
  const subir = el("button", { type: "button", class: "boton boton-primario", onclick: () => conCarga(subir, async () => {
    if (!archivo.files[0]) { aviso("Elige primero un archivo GeoJSON.", "error"); return; }
    try {
      const r = await api("/zonas/importar", { method: "POST", headers: { "Content-Type": "application/json" }, body: await archivo.files[0].text() }, 120000);
      aviso(cuantos(r.zonas, "zona guardada", "zonas guardadas") + "; " + cuantos(r.reportes_reasignados, "reporte revisado", "reportes revisados") + "." + (r.errores.length ? " " + r.errores.length + " con errores." : ""), r.errores.length ? "error" : "ok");
      await recargarZonas(); pintarZonas();
    } catch (e) { aviso(e.message, "error"); }
  }) }, icono("subir"), "Subir zonas");
  raiz.replaceChildren(encabezado("Zonas", el("span", { class: "cuenta", text: cuantos(estado.zonas.length, "zona", "zonas") })),
    el("div", { class: "rejilla" },
      tarjeta(null, mapaZonas.elemento),
      el("div", { class: "rejilla dos" },
        tarjeta("Subir zonas (GeoJSON)", el("p", { class: "sub-titulo", text: "Un archivo FeatureCollection con polígonos y una propiedad «nombre» por zona (barrio, parroquia o sector). Se pueden dibujar en geojson.io o exportar desde QGIS. Si una zona ya existe con ese nombre, se reemplaza. Cada reporte queda en la zona más pequeña que lo contiene. Las zonas son también el área que atiende el Municipio: fuera de ellas (con 300 m de tolerancia) la app avisa que no se podrá atender." }),
          el("div", { class: "archivo-fila" }, selectorArchivo(archivo, "Elegir GeoJSON"), subir)),
        tarjeta("Zonas actuales", lista))));
  requestAnimationFrame(() => mapaZonas.mostrar());
  lista.replaceChildren(...estado.zonas.map((z) => el("div", { class: "fila-reporte fila-zona", style: "cursor:default" },
    el("span", { class: "fila-texto" }, el("strong", { text: z.nombre }), el("small", { text: num(z.reportes) + (z.reportes === 1 ? " reporte, " : " reportes, ") + z.km2.toString().replace(".", ",") + " km²" })),
    el("button", { type: "button", class: "boton boton-texto boton-chico", text: "Renombrar", onclick: async () => {
      const nuevo = await preguntar({ titulo: "Nuevo nombre para «" + z.nombre + "»", valor: z.nombre });
      if (!nuevo || nuevo === z.nombre) return;
      try { await enviarJson("/zonas/" + z.id, "PUT", { nombre: nuevo, geometria: z.geometria }); await recargarZonas(); pintarZonas(); } catch (e) { aviso(e.message, "error"); }
    } }),
    el("button", { type: "button", class: "boton boton-texto boton-chico texto-peligro", text: "Borrar", onclick: async () => {
      const texto = z.reportes ? "Tiene " + cuantos(z.reportes, "reporte", "reportes") + ": no se borran, pero quedan sin parroquia si ninguna otra zona los cubre. Los reportes nuevos de ese lugar quedarán fuera del área que atiende el Municipio."
        : "Los reportes nuevos de ese lugar quedarán fuera del área que atiende el Municipio, salvo que otra zona lo cubra.";
      if (!await confirmar({ titulo: "¿Borrar la zona «" + z.nombre + "»?", texto, boton: "Borrar zona", peligro: true })) return;
      try { await api("/zonas/" + z.id + "?confirmar=true", { method: "DELETE" }); await recargarZonas(); pintarZonas(); } catch (e) { aviso(e.message, "error"); }
    } }))));
}

// ---------- participantes ----------
export async function pintarParticipantes() {
  const raiz = $("vista-participantes");
  const lista = el("div", { class: "lista" });
  let todos = [], buscado = "";
  const dibujar = () => {
    const filas = todos.filter((p) => p.codigo.toLowerCase().includes(buscado.toLowerCase())).slice(0, 200);
    lista.replaceChildren(...(filas.length ? filas.map((p) => el("div", { class: "fila-reporte", style: "cursor:default" },
      el("span", { class: "ico-cat c-otro" }, icono("gente")),
      el("span", { class: "fila-texto" }, el("strong", {}, el("code", { text: p.codigo })),
        el("small", { text: p.reportes + (p.reportes === 1 ? " reporte" : " reportes") + (p.respondio_encuesta ? ", respondió la encuesta" : "") + (p.ultimo_reporte ? ", último " + hace(p.ultimo_reporte) : "") + (p.protegido ? "" : ", sin llave (código antiguo)") })),
      el("button", { type: "button", class: "boton boton-peligro boton-chico", text: "Retirar", onclick: async () => {
        if (!await confirmar({ titulo: "¿Retirar a " + p.codigo + "?", texto: "Se borran sus reportes (" + p.reportes + "), sus fotos y su encuesta. No se puede deshacer; queda en la auditoría.", boton: "Retirar y borrar", peligro: true })) return;
        try { const r = await api("/participantes/" + encodeURIComponent(p.codigo), { method: "DELETE" }); aviso("Retirado: " + cuantos(r.reportes_borrados, "reporte borrado", "reportes borrados") + "."); cargar(); } catch (e) { aviso(e.message, "error"); }
      } }))) : [el("div", { class: "vacio-grande" }, icono("gente"), el("strong", { text: todos.length ? "Ningún código coincide" : "Todavía no hay participantes" }))]));
  };
  async function cargar() { esqueleto(lista); try { todos = await api("/participantes"); dibujar(); } catch (e) { error(lista, e); } }
  raiz.replaceChildren(encabezado("Participantes"),
    tarjeta(null, el("p", { class: "sub-titulo", text: "Para atender a quien pide retirarse por correo o en persona y no puede hacerlo desde su celular. Pídele su código (está en la app, pestaña Ayuda). Aquí no se ve el contenido de sus reportes." }),
      el("label", { class: "buscador separado" }, icono("buscar"), el("input", { type: "search", placeholder: "Buscar un código (p-…)", oninput: (e) => { buscado = e.target.value; dibujar(); } })), lista));
  cargar();
}

// ---------- sistema ----------
const ACCIONES = { ingreso: "Entró", ingreso_fallido: "Intento de entrada fallido", cambio_de_clave: "Cambió su contraseña", crear_cuenta: "Creó una cuenta", cambiar_cuenta: "Cambió una cuenta",
  restablecer_clave: "Generó una clave temporal", borrar_cuenta: "Borró una cuenta", crear_zona: "Creó una zona", cambiar_zona: "Cambió una zona", borrar_zona: "Borró una zona",
  importar_zonas: "Subió zonas", importar: "Importó reportes (CSV)", recalcular_calidad: "Recalculó la calidad", decidir_calidad: "Decidió la calidad de un reporte",
  atender_incidencia: "Cambió el estado de una incidencia", quitar_foto: "Quitó una foto", retirar_participante: "Retiró a un participante", retiro_voluntario: "Un participante se retiró solo",
  exportar: "Descargó datos", archivar: "Archivó datos antiguos", purgar: "Borró datos antiguos", respaldo: "Descargó un respaldo",
  ajustes_cambiados: "Cambió ajustes", ajustes_restablecidos: "Restableció ajustes", completar_direcciones: "Completó direcciones",
  asignar: "Asignó lugares", falta_algo: "Devolvió un trabajo a la cuadrilla", trabajo_terminado: "Marcó un lugar como terminado", no_se_pudo: "Marcó que no se pudo", deshacer: "Deshizo un cambio",
  poner_primero: "Puso un caso primero", quitar_primero: "Quitó un caso de los primeros", opinar_arreglo: "Un participante dijo cómo quedó" };
let seccion = "ajustes";

export function pintarSistema() {
  const raiz = $("vista-sistema");
  const cuerpo = el("div", { class: "rejilla" });
  const secciones = [["ajustes", "Ajustes"], ["seguridad", "Seguridad"], ["auditoria", "Auditoría"], ["servidor", "Servidor"]];      // lo que más se usa, primero
  raiz.replaceChildren(encabezado("Sistema"),
    el("div", { class: "segmentos segmentos-secciones separado", role: "group", "aria-label": "Sección" }, ...secciones.map(([clave, texto]) =>
      el("button", { type: "button", "aria-pressed": String(seccion === clave), text: texto, onclick: async () => {
        if (clave === seccion) return;
        if (sinGuardar() && !(await confirmar({ titulo: "Hay cambios sin guardar", texto: "Si cambias de sección, los ajustes que moviste se pierden.", boton: "Salir sin guardar", peligro: true }))) return;
        seccion = clave; pintarSistema();
      } }))), cuerpo);
  ({ servidor, ajustes: ajustesSistema, seguridad, auditoria })[seccion](cuerpo);
}

// ---------- ajustes: los umbrales que el administrador mueve sin tocar configuracion.json ----------
let pendientes = {};
const gruposAbiertos = new Set(["Plazo para cada tipo"]);
const sinGuardar = () => Object.keys(pendientes).length > 0;
const NOMBRE_OPCION = { recordar: "Recordar", exigir: "Exigir", descartar: "Descartar", revisar: "Revisar", voyager: "Voyager (con color)", positron: "Positron (gris)", pedir: "Pedir", operador: "El operador", cuadrilla: "La cuadrilla" };
const TODO_EL_TIEMPO = "Todo el tiempo";
const UNA = { días: "día", lugares: "lugar", casos: "caso", personas: "persona", vecinos: "vecino", descartes: "descarte", reportes: "reporte", avisos: "aviso", horas: "hora", fotos: "foto", meses: "mes", puntos: "punto", intentos: "intento", consultas: "consulta", caracteres: "carácter" };
const legible = (a, v) => typeof v === "boolean" ? (v ? "Sí" : "No") : v === 0 && (a.cero || a.tipo === "opcion") ? (a.cero || TODO_EL_TIEMPO)
  : typeof v === "number" ? (a.unidad === "min" ? minutosLegibles(v) : v.toLocaleString("es-EC") + (a.unidad ? " " + a.unidad : "")) : a.tipo === "texto" ? (v ? "«" + v + "»" : "vacío") : (NOMBRE_OPCION[v] || v);
window.addEventListener("beforeunload", (e) => { if (sinGuardar()) e.preventDefault(); });

async function ajustesSistema(caja) {
  esqueleto(caja);
  let lista;
  try { lista = await api("/ajustes"); } catch (e) { error(caja, e); return; }
  pendientes = {};
  const invalidos = new Set();
  const barra = el("div", { class: "barra-guardar", hidden: true, role: "region", "aria-label": "Cambios sin guardar" });
  const valorDe = (a) => (a.clave in pendientes ? pendientes[a.clave] : a.valor);
  const filasPesos = [];
  const sumaPesos = el("p", { class: "suma-pesos" });

  function anotar(a, valor, valido = true) {
    if (valido) invalidos.delete(a.clave); else invalidos.add(a.clave);
    if (valido && valor === a.valor) delete pendientes[a.clave]; else if (valido) pendientes[a.clave] = valor;
    if (a.grupo === "Peso de cada dimensión") revisarPesos();
    if (a.clave.startsWith("plazos.")) medirEfecto();
    pintarBarra();
  }
  // lo que pasaría con los plazos que se están moviendo, antes de guardar
  const efecto = el("p", { class: "efecto", role: "status" }, icono("info"), el("span"));
  let relojEfecto = 0, pedidoEfecto = 0;
  function medirEfecto() {
    clearTimeout(relojEfecto);
    relojEfecto = setTimeout(async () => {
      const mio = ++pedidoEfecto, cambios = Object.fromEntries(Object.entries(pendientes).filter(([k]) => k.startsWith("plazos.")));
      try {
        const r = await enviarJson("/ajustes/efecto", "POST", cambios);
        if (mio !== pedidoEfecto) return;
        const cambia = Object.keys(cambios).length > 0;
        efecto.lastChild.replaceChildren(cambia ? "Con estos plazos, hoy habría " : "Con estos plazos, hoy hay ", el("strong", { text: num(r.con_cambios) + " fuera de plazo" }), cambia ? ". Ahora hay " + num(r.ahora) + "." : ".");
        efecto.hidden = false;
      } catch (e) { efecto.hidden = true; }
    }, 250);
  }
  let pesosBien = true;
  function revisarPesos() {
    const total = filasPesos.reduce((s, a) => s + Number(valorDe(a)), 0);
    const bien = pesosBien = Math.abs(total - 1) < 0.001;
    sumaPesos.className = "suma-pesos " + (bien ? "ok" : "mal");
    sumaPesos.textContent = (bien ? "Suman 1, como debe ser." : "Ahora suman " + total.toLocaleString("es-EC", { maximumFractionDigits: 3 }) + ". Tienen que sumar 1 para poder guardar.");
  }
  function pintarBarra() {
    const n = Object.keys(pendientes).length;
    barra.hidden = n === 0 && invalidos.size === 0;
    const guardar = el("button", { type: "button", class: "boton boton-primario boton-chico", text: "Guardar cambios", disabled: invalidos.size > 0 || !pesosBien || n === 0, onclick: () => conCarga(guardar, async () => {
      if (!(await confirmarCambios())) return;
      try {
        lista = await enviarJson("/ajustes", "PUT", pendientes);
        aviso(n === 1 ? "Ajuste guardado. Ya se está aplicando." : "Ajustes guardados. Ya se están aplicando.", "ok");
        pendientes = {}; dibujar();
      } catch (e) { aviso(e.message, "error"); }
    }) });
    barra.replaceChildren(el("p", { text: invalidos.size ? "Revisa los valores marcados en rojo." : !pesosBien ? "Los pesos tienen que sumar 1." : n === 1 ? "1 cambio sin guardar" : n + " cambios sin guardar" }),
      el("div", { class: "barra-guardar-acciones" },
        el("button", { type: "button", class: "boton boton-texto boton-chico", text: "Descartar", onclick: () => { pendientes = {}; invalidos.clear(); dibujar(); } }), guardar));
  }

  // antes de guardar se ve qué cambia, de qué valor a cuál y si algo pide cuidado: así nadie mueve un umbral sin querer
  function confirmarCambios() {
    const cambios = Object.entries(pendientes).map(([clave, v]) => { const a = lista.find((x) => x.clave === clave); return { a, v }; });
    const cuidados = [...new Set(cambios.map(({ a }) => a.cuidado).filter(Boolean))];
    const dialogo = $("dialogo");
    return new Promise((resolver) => {
      dialogo.returnValue = "";
      dialogo.replaceChildren(el("div", { class: "dialogo-caja" }, el("h2", { text: cambios.length === 1 ? "¿Guardar este cambio?" : "¿Guardar estos " + cambios.length + " cambios?" }),
        el("ul", { class: "lista-cambios" }, ...cambios.map(({ a, v }) => el("li", {}, el("strong", { text: a.nombre }), el("span", { text: legible(a, a.valor) + " → " + legible(a, v) })))),
        ...cuidados.map((t) => el("div", { class: "alerta aviso" }, icono("alerta"), el("p", { text: t }))),
        el("p", { class: "paso-ayuda nota", text: "Vale para lo que llegue desde ahora; ningún reporte se borra. Queda en la auditoría y siempre puedes volver al valor por defecto." }),
        el("div", { class: "acciones" }, el("button", { type: "button", class: "boton boton-secundario", text: "Cancelar", onclick: () => dialogo.close("no") }),
          el("button", { type: "button", class: "boton boton-primario", text: "Guardar", onclick: () => dialogo.close("si") }))));
      dialogo.addEventListener("close", () => resolver(dialogo.returnValue === "si"), { once: true });
      dialogo.showModal();
    });
  }

  async function restablecer(claves, boton) {
    await conCarga(boton, async () => {
      try {
        lista = await enviarJson("/ajustes/restablecer", "POST", { claves });
        claves.forEach((c) => delete pendientes[c]);
        aviso(claves.length === 1 ? "Volvió a su valor por defecto." : "Todo volvió a los valores por defecto.", "ok");
        dibujar();
      } catch (e) { aviso(e.message, "error"); }
    });
  }

  // − 3 días +: un toque mueve uno; dejarlo apretado corre más rápido. El número también se escribe.
  function conPasos(a, entrada) {
    const rango = a.maximo - a.minimo, paso = rango > 2000 ? 60 : rango > 400 ? 10 : 1;
    let reloj = 0;
    const mover = (n) => {
      if (entrada.disabled) return;
      const v = Number(entrada.value) || a.minimo, base = paso === 1 ? v + n : (n > 0 ? Math.floor(v / paso) * paso + paso : Math.ceil(v / paso) * paso - paso);
      entrada.value = Math.max(a.minimo, Math.min(a.maximo, base));
      entrada.dispatchEvent(new Event("input"));
    };
    const boton = (n, dibujo, texto) => el("button", { type: "button", class: "paso-n", "aria-label": texto + ": " + a.nombre, onclick: (e) => { if (e.detail === 0 || !e.currentTarget.dataset.corrio) mover(n); delete e.currentTarget.dataset.corrio; },
      onpointerdown: (e) => { const b = e.currentTarget; if (e.button > 0) return; delete b.dataset.corrio; clearTimeout(reloj); const correr = (espera) => { reloj = setTimeout(() => { b.dataset.corrio = "1"; mover(n); correr(70); }, espera); }; correr(450); },
      onpointerup: () => clearTimeout(reloj), onpointerleave: () => clearTimeout(reloj), onpointercancel: () => clearTimeout(reloj), oncontextmenu: (e) => e.preventDefault() }, icono(dibujo));
    const unidad = el("span", { class: "unidad" }), decir = () => { unidad.textContent = a.unidad === "min" ? "min" : Number(entrada.value) === 1 ? UNA[a.unidad] || a.unidad : a.unidad; entrada.style.width = Math.max(2, String(entrada.value).length) + ".6ch"; };
    entrada.addEventListener("input", decir);
    decir();
    return el("span", { class: "campo-pasos" }, boton(-1, "menos", "Bajar"), el("label", { class: "campo-valor" }, entrada, unidad), boton(1, "mas", "Subir"));
  }

  function control(a) {
    const nombre = "ajuste-" + a.clave.replace(/\./g, "-");
    if (a.tipo === "si_no") {
      const entrada = el("input", { type: "checkbox", role: "switch", id: nombre, onchange: () => anotar(a, entrada.checked) });
      entrada.checked = valorDe(a);
      return el("label", { class: "conmutador", for: nombre }, entrada, el("span", { "aria-hidden": "true" }), el("b", { class: "solo-lectores", text: a.nombre }));
    }
    if (a.tipo === "opcion") {
      const grupo = el("div", { class: "segmentos", role: "group", "aria-label": a.nombre });
      const pintar = () => grupo.replaceChildren(...a.opciones.map((o) => el("button", { type: "button", "aria-pressed": String(valorDe(a) === o), text: legible(a, o),
        onclick: () => { anotar(a, o); pintar(); } })));
      pintar();
      return grupo;
    }
    if (a.tipo === "texto") {
      const cuenta = el("small", { class: "unidad" });
      const entrada = el(a.largo > 80 ? "textarea" : "input", { id: nombre, type: a.largo > 80 ? null : "text", rows: a.largo > 80 ? "2" : null, maxlength: a.largo, class: "campo-texto-ajuste", autocomplete: "off" });
      entrada.value = valorDe(a);
      const contar = () => { cuenta.textContent = entrada.value.length + " de " + a.largo; };
      entrada.addEventListener("input", () => { contar(); anotar(a, entrada.value.replace(/\s+/g, " ").trim()); });
      contar();
      return el("span", { class: "campo-texto" }, entrada, cuenta);
    }
    const entrada = el("input", { type: "number", id: nombre, inputmode: a.tipo === "entero" ? "numeric" : "decimal", min: a.minimo, max: a.maximo, step: a.tipo === "entero" ? 1 : 0.01, value: a.cero && valorDe(a) === 0 ? "" : valorDe(a) });
    entrada.addEventListener("input", () => {
      const v = Number(entrada.value.replace(",", "."));
      const valido = entrada.value !== "" && Number.isFinite(v) && v >= a.minimo && v <= a.maximo && (a.tipo !== "entero" || Number.isInteger(v));
      entrada.classList.toggle("campo-error", !valido);
      entrada.setAttribute("aria-invalid", String(!valido));
      anotar(a, valido ? v : a.valor, valido);
    });
    const campo = a.tipo === "entero" ? conPasos(a, entrada) : el("span", { class: "campo-numero" }, entrada, a.unidad ? el("span", { class: "unidad", text: a.unidad }) : null);
    if (!a.cero) return campo;
    // «Siempre», «Todos»… en lugar de un número: una casilla lo dice con palabras (en la base se guarda como 0)
    const siempre = el("input", { type: "checkbox", onchange: () => {
      const numero = a.valor || a.por_defecto || a.minimo;
      entrada.disabled = siempre.checked; campo.classList.toggle("apagado", siempre.checked);
      entrada.classList.remove("campo-error"); entrada.setAttribute("aria-invalid", "false");
      entrada.value = siempre.checked ? "" : numero;
      anotar(a, siempre.checked ? 0 : numero);
    } });
    siempre.checked = entrada.disabled = valorDe(a) === 0; campo.classList.toggle("apagado", siempre.checked);
    return el("span", { class: "campo-con-siempre" }, campo, el("label", { class: "casilla" }, siempre, a.cero));
  }

  function fila(a) {
    const etiqueta = el(a.tipo === "opcion" ? "span" : "label", { class: "ajuste-nombre", for: a.tipo === "opcion" ? null : "ajuste-" + a.clave.replace(/\./g, "-"), text: a.nombre });
    const pie = el("p", { class: "ajuste-pie" },
      a.ayuda ? el("span", { text: a.ayuda + " " }) : null,
      el("span", { class: "rango", text: a.tipo === "entero" || a.tipo === "decimal" ? "Entre " + a.minimo.toLocaleString("es-EC") + " y " + a.maximo.toLocaleString("es-EC") + (a.cero ? ", o «" + a.cero + "»" : "") + ". " : "" }));
    const marca = a.cambiado ? el("p", { class: "ajuste-cambiado" }, el("span", { text: "Cambiado. Por defecto: " + legible(a, a.por_defecto) + "." }),
      (() => { const b = el("button", { type: "button", class: "boton-enlace", text: "Volver al valor por defecto", onclick: () => restablecer([a.clave], b) }); return b; })()) : null;
    const tipo = a.clave.startsWith("plazos.") ? a.clave.slice(7) : "";
    return el("div", { class: "ajuste" + (a.cambiado ? " es-cambiado" : "") + (tipo ? " con-dibujo" : "") }, tipo ? icono(tipo) : null, el("div", { class: "ajuste-texto" }, etiqueta, pie, marca), el("div", { class: "ajuste-control" }, control(a)));
  }

  function dibujar() {
    invalidos.clear(); filasPesos.length = 0;
    const grupos = [];
    for (const a of lista) {
      let g = grupos.find((x) => x.nombre === a.grupo);
      if (!g) { g = { nombre: a.grupo, items: [] }; grupos.push(g); }
      g.items.push(a);
      if (a.grupo === "Peso de cada dimensión") filasPesos.push(a);
    }
    const cambiados = lista.filter((a) => a.cambiado);
    const todo = el("button", { type: "button", class: "boton boton-secundario boton-chico", text: "Volver todo a los valores por defecto", onclick: async () => {
      if (await confirmar({ titulo: "Volver todo a los valores por defecto", texto: (cambiados.length === 1 ? "El ajuste cambiado vuelve" : "Los " + cambiados.length + " ajustes cambiados vuelven") + " al valor con que se instaló la plataforma, incluidos los textos del Municipio. Queda en la auditoría.", boton: "Volver todo", peligro: true })) restablecer(cambiados.map((a) => a.clave), todo);
    } });
    caja.replaceChildren(
      el("section", { class: "tarjeta ajustes" },
        el("div", { class: "ajustes-cabecera" }, el("div", {}, el("h2", { text: "Ajustes de la plataforma" }),
          el("p", { class: "sub-titulo", text: cambiados.length ? (cambiados.length === 1 ? "1 ajuste cambiado" : cambiados.length + " ajustes cambiados") + ". Lo que cambies se aplica al guardar, sin reiniciar." : "Todo está en sus valores por defecto. Lo que cambies se aplica al guardar, sin reiniciar." }))),
        ...grupos.map((g) => {
          const n = g.items.filter((a) => a.cambiado).length;
          const d = el("details", { class: "grupo-ajustes", open: gruposAbiertos.has(g.nombre) || null, ontoggle: () => (d.open ? gruposAbiertos.add(g.nombre) : gruposAbiertos.delete(g.nombre)) },
            el("summary", {}, el("span", { text: g.nombre }), el("small", { text: cuantos(g.items.length, "ajuste", "ajustes") + (n ? ", " + n + " cambiado" + (n > 1 ? "s" : "") : "") })),
            g.nombre === "Peso de cada dimensión" ? sumaPesos : null,
            ...g.items.map(fila), g.items.some((a) => a.clave.startsWith("plazos.")) ? efecto : null);
          return d;
        }),
        cambiados.length ? el("div", { class: "centrado ajustes-volver" }, todo) : null),
      barra);
    revisarPesos(); pintarBarra(); medirEfecto();
  }
  dibujar();
}

async function servidor(caja) {
  esqueleto(caja);
  try {
    const [s, c] = await Promise.all([api("/servidor"), api("/capacidad")]);
    const fila = (n, v) => el("tr", {}, el("td", { text: n }), el("td", {}, v));
    const barra = el("i"); requestAnimationFrame(() => { barra.style.width = Math.max(1, c.porcentaje) + "%"; });
    const salidaMapa = el("div");
    const probar = el("button", { type: "button", class: "boton boton-secundario", onclick: () => conCarga(probar, async () => {
      try {
        const d = await api("/mapa-estado", {}, 30000);
        const linea = (nombre, r, falta) => el("tr", {}, el("td", { text: nombre }), el("td", { text: r ? (r.ok ? "Funciona" : "Falla") + ", " + r.detalle + ", " + r.ms + " ms" : falta }));
        salidaMapa.replaceChildren(el("table", { class: "tabla-simple" }, el("tbody", {}, el("tr", {}, el("td", { text: "Se usa ahora" }), el("td", { text: { carto: "CARTO", osm: "OpenStreetMap", liso: "Fondo liso (ninguna fuente responde)" }[d.proveedor] || d.proveedor })),
          linea("1. CARTO", d.carto, "Sin llave: falta CARTO_API_KEY (gratis, ver la guía del mapa)"),
          linea("2. OpenStreetMap", d.osm, "Apagado (MAPA_RESPALDO_OSM=0)"),
          el("tr", {}, el("td", { text: "Mosaicos en memoria" }), el("td", { text: num(d.mosaicos_en_memoria) + " (" + bytes(d.bytes_en_memoria) + ")" })))));
      } catch (e) { aviso(e.message, "error"); }
    }) }, icono("refrescar"), "Probar el mapa ahora");
    caja.replaceChildren(el("div", { class: "rejilla dos" },
      tarjeta("Estado del servidor", el("table", { class: "tabla-simple" }, el("tbody", {}, fila("Versión", "v" + s.version), fila("Área atendida", s.area), fila("Rutas («Cómo llegar»)", s.rutas), fila("Clima en la entrada", s.clima),
        fila("Base de datos", "PostgreSQL " + s.postgresql + " con PostGIS " + s.postgis), fila("Migraciones aplicadas", String(s.migraciones)),
        fila("Entorno", s.entorno + ", Python " + s.python), fila("Caché y límites", s.cache === "Redis" ? "Redis (compartido entre servidores)" : "Memoria de este servidor"),
        fila("Fotos guardadas en", s.almacen_fotos), fila("Hora del servidor", fechaLarga(s.hora_servidor)),
        fila("Reportes / fotos / encuestas", num(s.reportes) + " / " + num(s.fotos) + " / " + num(s.encuestas)), fila("Cuentas / zonas", s.cuentas + " / " + s.zonas)))),
      tarjeta("Espacio de la base de datos", el("p", { class: "sub-titulo", text: bytes(c.usado_bytes) + " de " + bytes(c.limite_bytes) + " (" + porciento(c.porcentaje) + ")" }),
        el("div", { class: "barra-meta" }, barra),
        el("table", { class: "tabla-simple" }, el("tbody", {}, fila("Tabla de reportes", bytes(c.bytes_reportes)), fila("Fotos dentro de la base", bytes(c.bytes_fotos_en_base)),
          fila("Fotos en almacén externo", bytes(c.bytes_fotos_externas)), fila("Caben aproximadamente", num(c.reportes_restantes_estimados) + " reportes más"),
          fila("Reporte más antiguo", c.reporte_mas_antiguo ? fechaLarga(c.reporte_mas_antiguo) : "—"))),
        el("p", { class: "paso-ayuda nota", text: c.nota })),
      tarjeta("Mapa de fondo", el("p", { class: "sub-titulo", text: "El servidor trae el mapa de CARTO con una llave gratuita guardada en sus variables (el navegador no la ve). Si CARTO falla, usa OpenStreetMap; después lo último guardado, y si nada responde, un fondo liso con los puntos encima." }), probar, salidaMapa),
      apiParaOtros()));
  } catch (e) { error(caja, e); }
}

async function seguridad(caja) {
  esqueleto(caja);
  try {
    const r = await api("/seguridad");
    caja.replaceChildren(tarjeta("Revisión de seguridad en vivo", el("p", { class: "sub-titulo", text: r.alertas ? cuantos(r.alertas, "cosa por arreglar.", "cosas por arreglar.") : r.avisos ? "Todo bien; hay " + cuantos(r.avisos, "aviso", "avisos") + " para tener en cuenta." : "Todo en orden." }),
      el("div", { class: "lista-chequeo" }, ...r.puntos.map((p) => el("div", { class: "chequeo nivel-" + p.nivel }, el("span", { class: "marca-chequeo" }, icono(p.nivel === "ok" ? "check" : "alerta")),
        el("div", {}, el("strong", { text: p.nombre }), el("small", { text: p.detalle })))))));
  } catch (e) { error(caja, e); }
}

async function auditoria(caja) {
  esqueleto(caja);
  try {
    const filas = await api("/auditoria");
    caja.replaceChildren(tarjeta("Quién hizo qué", el("p", { class: "sub-titulo", text: (filas.length === 1 ? "La última acción." : "Las últimas " + filas.length + " acciones.") + " Las IP y los códigos de participante se guardan como huella (se comparan, no se leen). Se borran solas según la política de retención (Datos)." }),
      filas.length ? el("div", { class: "contenedor-tabla" }, el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, ...["Cuándo", "Quién", "Qué", "Detalle"].map((t) => el("th", { text: t })))),
        el("tbody", {}, ...filas.map((f) => el("tr", {}, el("td", { text: fechaLarga(f.cuando) }), el("td", { text: f.usuario || f.rol }), el("td", { text: ACCIONES[f.accion] || f.accion }), el("td", { text: f.detalle || "" })))))) : el("p", { class: "vacio", text: "Todavía no hay acciones." })));
  } catch (e) { error(caja, e); }
}

// La referencia técnica solo le sirve a quien conecta otro sistema: queda en Servidor, y se abre cuando hace falta
function apiParaOtros() {
  const caja = el("div"), ver = el("button", { type: "button", class: "boton boton-secundario", text: "Ver los servicios", onclick: () => { ver.hidden = true; documentacion(caja); } });
  return tarjeta("Conectar otro sistema", el("p", { class: "sub-titulo", text: "Los servicios (API) con los que otra aplicación del Municipio puede leer o enviar datos, con su especificación para descargar." }), ver, caja);
}

async function documentacion(caja) {
  esqueleto(caja);
  try {
    const spec = await api("/especificacion");
    const rutas = [];
    for (const [ruta, metodos] of Object.entries(spec.paths)) for (const [metodo, d] of Object.entries(metodos)) rutas.push([metodo.toUpperCase(), ruta, (d.tags || []).join(", ")]);
    caja.replaceChildren(el("div", {}, el("p", { class: "paso-ayuda", text: rutas.length + " servicios, versión " + spec.info.version + ". La documentación pública (/docs) está apagada." }),
      el("button", { type: "button", class: "boton boton-secundario", onclick: () => {
        const enlace = document.createElement("a");
        enlace.href = URL.createObjectURL(new Blob([JSON.stringify(spec, null, 2)], { type: "application/json" }));
        enlace.download = "openapi_mcs_loja.json"; enlace.click(); URL.revokeObjectURL(enlace.href);
      } }, icono("descargar"), "Descargar especificación (OpenAPI)"),
      ...rutas.map(([m, r, t]) => el("div", { class: "api-ruta" }, el("span", { class: "metodo m-" + m, text: m }), el("div", {}, el("code", { text: r }), el("small", { text: t }))))));
  } catch (e) { error(caja, e); }
}

// ---------- datos: importar, recalcular, datos antiguos y respaldo ----------
export async function pintarDatos() {
  const raiz = $("vista-datos");
  const archivo = el("input", { type: "file", accept: ".csv,text/csv", "aria-label": "Archivo CSV" }), resultado = el("div");
  const subir = el("button", { type: "button", class: "boton boton-primario", onclick: () => conCarga(subir, async () => {
    if (!archivo.files[0]) { aviso("Primero elige un archivo CSV.", "error"); return; }
    try {
      const r = await api("/importar", { method: "POST", headers: { "Content-Type": "text/csv" }, body: await archivo.files[0].text() }, 180000);
      resultado.replaceChildren(el("div", { class: "alerta " + (r.rechazados ? "aviso" : "ok") }, icono(r.rechazados ? "alerta" : "check"),
        el("p", { text: "Se importaron " + r.importados + (r.ya_existian ? "; " + r.ya_existian + " ya estaban" : "") + (r.rechazados ? "; " + r.rechazados + " no pasaron la validación." : ".") })),
        ...(r.errores || []).slice(0, 8).map((x) => el("p", { class: "paso-ayuda nota", text: "Fila " + x.fila + ": " + x.motivo })));
    } catch (e) { aviso(e.message, "error"); }
  }) }, icono("subir"), "Importar");
  const recalcular = el("button", { type: "button", class: "boton boton-secundario", onclick: () => conCarga(recalcular, async () => {
    try { const r = await api("/calidad/recalcular", { method: "POST" }, 300000); aviso("Listo: se volvió a calcular " + cuantos(r.calculados, "reporte", "reportes") + "."); } catch (e) { aviso(e.message, "error"); }
  }) }, icono("refrescar"), "Recalcular la calidad");
  const respaldo = el("button", { type: "button", class: "boton boton-primario", onclick: () => conCarga(respaldo, async () => {
    const clave = await pedirClave({ titulo: "Descargar todos los datos", texto: "El archivo trae cada reporte con su ubicación y sus fotos. Queda anotado en la auditoría quién lo descargó.", boton: "Descargar" });
    if (!clave) return;
    try { const sha = await bajar("/respaldo.zip", "respaldo.zip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clave }) }); aviso("Respaldo descargado. Huella: " + (sha || "").slice(0, 12) + "…"); } catch (e) { aviso(e.message, "error"); }
  }) }, icono("descargar"), "Descargar respaldo completo");
  const retencion = el("div");
  const direcciones = el("div");
  raiz.replaceChildren(encabezado("Datos"),
    el("div", { class: "rejilla" },
      el("div", { class: "rejilla dos" },
        tarjeta("Respaldo", el("p", { class: "sub-titulo", text: "Reportes (con seudónimo), todas las fotos, diccionario y manifiesto con la huella de cada archivo. Guárdalo fuera de la plataforma (unidad institucional cifrada). Si la base de datos está en un servicio en la nube, ese servicio guarda además sus propios respaldos; en la instalación propia del Municipio se hace un respaldo diario automático." }), respaldo),
        tarjeta("Recalcular la calidad", el("p", { class: "sub-titulo", text: "Vuelve a evaluar todos los reportes con las reglas actuales (Sistema, Ajustes, y Calidad). Respeta las decisiones tomadas a mano." }), recalcular)),
      tarjeta("Direcciones de los reportes", direcciones),
      tarjeta("Importar reportes (CSV)", el("p", { class: "sub-titulo", text: "Para cargar un CSV con las columnas del contrato de datos (por ejemplo, datos recogidos en papel). Cada fila se valida como si viniera del celular." }),
        el("div", { class: "archivo-fila" }, selectorArchivo(archivo, "Elegir CSV"), subir), resultado),
      tarjeta("Datos antiguos (retención)", retencion)));
  pintarRetencion(retencion);
  pintarDirecciones(direcciones);
}

// Cada reporte nuevo recibe su calle y barrio solo. Esto completa los anteriores o los que llegaron cuando OpenStreetMap
// no respondia. Va de a uno por segundo (regla de Nominatim), por eso dice cuanto tardara.
async function pintarDirecciones(caja) {
  let r;
  try { r = await api("/sistema/direcciones"); } catch (e) { caja.replaceChildren(el("p", { class: "sub-titulo", text: e.message })); return; }
  const explicacion = el("p", { class: "sub-titulo", text: "Cada reporte guarda la calle y el barrio más cercanos, tomados de OpenStreetMap, para que el personal lo ubique sin leer coordenadas." +
    (r.sin_calle_conocida ? " " + num(r.sin_calle_conocida) + (r.sin_calle_conocida === 1 ? " reporte está" : " reportes están") + " en lugares sin calle registrada." : "") });
  if (!r.activo) { caja.replaceChildren(explicacion, el("p", { class: "paso-ayuda nota", text: "Está apagado en este servidor (DIRECCIONES=0)." })); return; }
  if (!r.pendientes) { caja.replaceChildren(explicacion, el("div", { class: "alerta ok" }, icono("check"), el("p", { text: "Todos los reportes tienen su dirección." }))); return; }
  const boton = el("button", { type: "button", class: "boton boton-secundario", onclick: () => conCarga(boton, async () => {
    try {
      const x = await api("/sistema/direcciones/completar", { method: "POST" });
      aviso("Buscando " + num(Math.min(x.pendientes, 300)) + " direcciones; tarda unos " + Math.max(1, Math.ceil(x.minutos_aprox)) + " min. Puedes seguir trabajando.");
    } catch (e) { aviso(e.message, "error"); }
  }) }, icono("pin"), r.en_curso ? "Buscando…" : "Completar direcciones");
  if (r.en_curso) boton.disabled = true;
  caja.replaceChildren(explicacion, el("p", { text: num(r.pendientes) + (r.pendientes === 1 ? " reporte todavía no tiene dirección." : " reportes todavía no tienen dirección.") }), boton);
}

const plazo = (meses) => (meses ? cuantos(meses, "mes", "meses") : "siempre");
async function pintarRetencion(caja) {
  esqueleto(caja);
  let r;
  try { r = await api("/retencion"); } catch (e) { error(caja, e); return; }
  const hace30 = new Date(Date.now() - 31 * 864e5).toISOString().slice(0, 10);
  const fecha = el("input", { type: "date", max: hace30, value: new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10), });
  const archivar = el("button", { type: "button", class: "boton boton-secundario", onclick: () => conCarga(archivar, async () => {
    const clave = await pedirClave({ titulo: "Descargar los datos antiguos", texto: "El archivo trae cada reporte con su ubicación y sus fotos. Queda anotado en la auditoría quién lo descargó.", boton: "Descargar" });
    if (!clave) return;
    try {
      const sha = await bajar("/retencion/archivo", "archivo.zip", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ antes_de: new Date(fecha.value + "T00:00:00").toISOString(), clave }) });
      aviso("Archivo descargado (huella " + (sha || "").slice(0, 12) + "…). Guárdalo antes de borrar.");
      pintarRetencion(caja);
    } catch (e) { aviso(e.message, "error"); }
  }) }, icono("archivo"), "1. Descargar archivo");
  const filas = r.archivos.map((a) => el("tr", {}, el("td", { text: fechaLarga(a.creado_en) }), el("td", { text: "antes del " + fechaCorta(a.antes_de) }),
    el("td", { text: cuantos(a.reportes, "reporte", "reportes") + ", " + cuantos(a.fotos, "foto", "fotos") }), el("td", {}, el("code", { text: a.sha256.slice(0, 12) + "…" })),
    el("td", {}, a.purgado_en ? el("span", { class: "etiqueta-chica", text: "borrado " + hace(a.purgado_en) } )
      : el("button", { type: "button", class: "boton boton-peligro boton-chico", text: "2. Borrar de la base", onclick: async () => {
        if (!await confirmar({ titulo: "¿Borrar " + cuantos(a.reportes, "reporte antiguo", "reportes antiguos") + "?", texto: "Se borran de la base los reportes (y sus fotos) anteriores a esa fecha. Solo hazlo si ya guardaste el archivo descargado en un lugar seguro. No se puede deshacer.", boton: "Borrar", peligro: true })) return;
        try { const x = await enviarJson("/retencion/purgar", "POST", { antes_de: a.antes_de, archivo_id: a.id, confirmacion: "BORRAR" }); aviso(cuantos(x.reportes_borrados, "reporte borrado", "reportes borrados") + "."); pintarRetencion(caja); }
        catch (e) { aviso(e.message, "error"); }
      } }))));
  caja.replaceChildren(
    el("p", { class: "sub-titulo", text: "Para que la base no se llene con los años: primero se descarga un archivo (ZIP con reportes y fotos, con su huella), y solo después se pueden borrar esos datos de la base. Política actual: fotos y reportes, " + plazo(r.politica.fotos_meses) + "; auditoría, " + plazo(r.politica.auditoria_meses) + (r.politica.auditoria_meses ? " (lo más antiguo se borra solo)" : "") + ". " + (r.reporte_mas_antiguo ? "Reporte más antiguo: " + fechaCorta(r.reporte_mas_antiguo) + "." : "") }),
    el("div", { class: "archivo-fila abajo" }, el("label", { class: "filtro" }, el("span", { text: "Reportes anteriores a" }), fecha), archivar),
    filas.length ? el("div", { class: "contenedor-tabla" }, el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, ...["Creado", "Cubre", "Contenido", "Huella", ""].map((t) => el("th", { text: t })))), el("tbody", {}, ...filas)))
      : el("p", { class: "vacio", text: "Todavía no se ha archivado nada." }));
}
