// Administrador: cuentas, zonas, participantes (retiro), sistema (servidor, seguridad, mapa, API, auditoria) y datos
// (importar, recalcular, datos antiguos y respaldo). A proposito no tiene tablero ni mapa de datos.
import { api, bajar, enviarJson, estado, recargarZonas } from "./datos.js";
import { crearMapa } from "./mapa.js";
import { $, NOMBRE_ROL, aviso, bytes, conCarga, confirmar, el, encabezado, fechaLarga, hace, icono, num, tarjeta, selectorArchivo } from "./ui.js";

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
export async function pintarCuentas() {
  const raiz = $("vista-cuentas");
  const lista = el("div", { class: "lista" });
  const usuario = el("input", { type: "text", placeholder: "usuario (ej. maria.perez)", autocomplete: "off", "aria-label": "Usuario", pattern: "[A-Za-z0-9._-]{3,40}", required: true });
  const nombre = el("input", { type: "text", placeholder: "Nombre (opcional)", autocomplete: "off", "aria-label": "Nombre" });
  const rol = el("select", { "aria-label": "Rol" }, ...Object.entries(NOMBRE_ROL).map(([k, t]) => el("option", { value: k, text: t })));
  const crear = el("button", { type: "submit", class: "boton boton-primario" }, icono("mas"), "Crear cuenta");
  const formulario = el("form", { class: "form-cuenta", onsubmit: (e) => { e.preventDefault(); conCarga(crear, async () => {
    try {
      const r = await enviarJson("/usuarios", "POST", { usuario: usuario.value.trim(), nombre: nombre.value.trim(), rol: rol.value });
      usuario.value = ""; nombre.value = "";
      mostrarClaveTemporal(r.cuenta.usuario, r.clave_temporal);
      dibujar();
    } catch (err) { aviso(err.message, "error"); }
  }); } }, usuario, nombre, rol, crear);
  raiz.replaceChildren(encabezado("Cuentas del equipo"),
    el("div", { class: "rejilla" },
      tarjeta("Crear una cuenta", el("p", { class: "sub-titulo", text: "Cada persona entra con su propia cuenta. El servidor inventa una clave temporal que se muestra una sola vez; al entrar, la persona elige la suya (12 caracteres o más)." }), formulario,
        el("ul", { class: "consejos" },
          el("li", { text: "Visualizador de datos: tablero, mapa, calidad y descargas. Solo mira." }),
          el("li", { text: "Operador municipal: bandeja de incidencias, cambia su estado y prioridad, decide la calidad y quita fotos con caras o placas." }),
          el("li", { text: "Administrador: cuentas, zonas, participantes, sistema y datos. No ve el tablero ni el mapa de datos." }))),
      tarjeta("Cuentas", lista)));
  async function dibujar() {
    esqueleto(lista);
    try {
      const cuentas = await api("/usuarios");
      lista.replaceChildren(...cuentas.map((c) => {
        const yo = c.usuario === estado.perfil.usuario;
        const cambiarRol = el("select", { "aria-label": "Rol de " + c.usuario, disabled: yo, onchange: async (e) => {
          try { await enviarJson("/usuarios/" + c.id, "PATCH", { rol: e.target.value }); aviso("Rol cambiado. Sus sesiones abiertas se cerraron."); dibujar(); }
          catch (err) { aviso(err.message, "error"); dibujar(); }
        } }, ...Object.entries(NOMBRE_ROL).map(([k, t]) => el("option", { value: k, text: t })));
        cambiarRol.value = c.rol;
        const bloqueada = c.bloqueado_hasta && new Date(c.bloqueado_hasta) > new Date();
        return el("div", { class: "fila-cuenta-equipo" + (c.activo ? "" : " inactiva") },
          el("span", { class: "ico-cat c-otro" }, icono(c.rol === "administrador" ? "escudo" : c.rol === "operador" ? "bandeja" : "tablero")),
          el("span", { class: "fila-texto" }, el("strong", { text: c.usuario + (c.nombre ? " · " + c.nombre : "") + (yo ? " (tú)" : "") }),
            el("small", { text: (c.activo ? "" : "Desactivada · ") + (bloqueada ? "Bloqueada por intentos · " : "") + (c.debe_cambiar_clave ? "Con clave temporal · " : "") +
              (c.ultimo_acceso ? "entró " + hace(c.ultimo_acceso) : "nunca entró") })),
          cambiarRol,
          el("div", { class: "acciones-cuenta" },
            el("button", { type: "button", class: "boton boton-texto boton-chico", text: "Nueva clave", disabled: yo, onclick: async () => {
              if (!await confirmar({ titulo: "¿Nueva clave temporal para " + c.usuario + "?", texto: "Su clave actual deja de servir y se cierran sus sesiones.", boton: "Generar" })) return;
              try { const r = await api("/usuarios/" + c.id + "/restablecer", { method: "POST" }); mostrarClaveTemporal(c.usuario, r.clave_temporal); dibujar(); } catch (err) { aviso(err.message, "error"); }
            } }),
            el("button", { type: "button", class: "boton boton-texto boton-chico", text: c.activo ? "Desactivar" : "Activar", disabled: yo, onclick: async () => {
              try { await enviarJson("/usuarios/" + c.id, "PATCH", { activo: !c.activo }); aviso(c.activo ? "Cuenta desactivada." : "Cuenta activada."); dibujar(); } catch (err) { aviso(err.message, "error"); }
            } }),
            el("button", { type: "button", class: "boton boton-texto boton-chico texto-peligro", text: "Borrar", disabled: yo, onclick: async () => {
              if (!await confirmar({ titulo: "¿Borrar la cuenta " + c.usuario + "?", texto: "Lo que hizo queda en la auditoría y el historial como «cuenta borrada».", boton: "Borrar", peligro: true })) return;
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
  if (!mapaZonas) mapaZonas = crearMapa({ datos: false });
  const lista = el("div", { class: "lista" });
  const archivo = el("input", { type: "file", accept: ".geojson,.json,application/geo+json,application/json", "aria-label": "Archivo GeoJSON de zonas" });
  const subir = el("button", { type: "button", class: "boton boton-primario", onclick: () => conCarga(subir, async () => {
    if (!archivo.files[0]) { aviso("Elige primero un archivo GeoJSON.", "error"); return; }
    try {
      const r = await api("/zonas/importar", { method: "POST", headers: { "Content-Type": "application/json" }, body: await archivo.files[0].text() }, 120000);
      aviso(r.zonas + " zonas guardadas; " + num(r.reportes_reasignados) + " reportes reasignados." + (r.errores.length ? " " + r.errores.length + " con errores." : ""), r.errores.length ? "error" : "ok");
      await recargarZonas(); pintarZonas();
    } catch (e) { aviso(e.message, "error"); }
  }) }, icono("subir"), "Subir zonas");
  raiz.replaceChildren(encabezado("Zonas", el("span", { class: "cuenta", text: estado.zonas.length + " zonas" })),
    el("div", { class: "rejilla" },
      tarjeta(null, mapaZonas.elemento),
      el("div", { class: "rejilla dos" },
        tarjeta("Subir zonas (GeoJSON)", el("p", { class: "sub-titulo", text: "Un archivo FeatureCollection con polígonos y una propiedad «nombre» por zona (barrio, parroquia o sector). Se pueden dibujar en geojson.io o exportar desde QGIS. Si una zona ya existe con ese nombre, se reemplaza. Cada reporte queda en la zona más pequeña que lo contiene." }),
          el("div", { class: "archivo-fila" }, selectorArchivo(archivo, "Elegir GeoJSON"), subir)),
        tarjeta("Zonas actuales", lista))));
  requestAnimationFrame(() => mapaZonas.mostrar());
  lista.replaceChildren(...estado.zonas.map((z) => el("div", { class: "fila-reporte", style: "cursor:default" },
    el("span", { class: "ico-cat c-otro" }, icono("zona")),
    el("span", { class: "fila-texto" }, el("strong", { text: z.nombre }), el("small", { text: z.km2.toString().replace(".", ",") + " km² · " + num(z.reportes) + " reportes" })),
    el("button", { type: "button", class: "boton boton-texto boton-chico", text: "Renombrar", onclick: async () => {
      const nuevo = window.prompt("Nuevo nombre para «" + z.nombre + "»", z.nombre);
      if (!nuevo || nuevo.trim() === z.nombre) return;
      try { await enviarJson("/zonas/" + z.id, "PUT", { nombre: nuevo.trim(), geometria: z.geometria }); await recargarZonas(); pintarZonas(); } catch (e) { aviso(e.message, "error"); }
    } }),
    el("button", { type: "button", class: "boton boton-texto boton-chico texto-peligro", text: "Borrar", onclick: async () => {
      if (!await confirmar({ titulo: "¿Borrar la zona «" + z.nombre + "»?", texto: "Sus reportes pasan a la zona que les quede (o a «fuera de las zonas»). Los reportes no se borran.", boton: "Borrar zona", peligro: true })) return;
      try { await api("/zonas/" + z.id, { method: "DELETE" }); await recargarZonas(); pintarZonas(); } catch (e) { aviso(e.message, "error"); }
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
        el("small", { text: p.reportes + (p.reportes === 1 ? " reporte" : " reportes") + (p.respondio_encuesta ? " · respondió la encuesta" : "") + (p.ultimo_reporte ? " · último " + hace(p.ultimo_reporte) : "") + (p.protegido ? "" : " · sin llave (código antiguo)") })),
      el("button", { type: "button", class: "boton boton-peligro boton-chico", text: "Retirar", onclick: async () => {
        if (!await confirmar({ titulo: "¿Retirar a " + p.codigo + "?", texto: "Se borran sus " + p.reportes + " reportes, sus fotos y su encuesta. No se puede deshacer; queda en la auditoría.", boton: "Retirar y borrar", peligro: true })) return;
        try { const r = await api("/participantes/" + encodeURIComponent(p.codigo), { method: "DELETE" }); aviso("Retirado: " + r.reportes_borrados + " reportes borrados."); cargar(); } catch (e) { aviso(e.message, "error"); }
      } }))) : [el("div", { class: "vacio-grande" }, icono("gente"), el("strong", { text: todos.length ? "Ningún código coincide" : "Todavía no hay participantes" }))]));
  };
  async function cargar() { esqueleto(lista); try { todos = await api("/participantes"); dibujar(); } catch (e) { error(lista, e); } }
  raiz.replaceChildren(encabezado("Participantes"),
    tarjeta(null, el("p", { class: "sub-titulo", text: "Para atender a quien pide retirarse por correo o en persona y no puede hacerlo desde su celular. Pídele su código (está en la app, pestaña Ayuda). Aquí no se ve el contenido de sus reportes." }),
      el("label", { class: "buscador" }, icono("buscar"), el("input", { type: "search", placeholder: "Buscar un código (p-…)", oninput: (e) => { buscado = e.target.value; dibujar(); } })), lista));
  cargar();
}

// ---------- sistema ----------
const ACCIONES = { ingreso: "Entró", ingreso_fallido: "Intento de entrada fallido", cambio_de_clave: "Cambió su contraseña", crear_cuenta: "Creó una cuenta", cambiar_cuenta: "Cambió una cuenta",
  restablecer_clave: "Generó una clave temporal", borrar_cuenta: "Borró una cuenta", crear_zona: "Creó una zona", cambiar_zona: "Cambió una zona", borrar_zona: "Borró una zona",
  importar_zonas: "Subió zonas", importar: "Importó reportes (CSV)", recalcular_calidad: "Recalculó la calidad", decidir_calidad: "Decidió la calidad de un reporte",
  atender_incidencia: "Cambió el estado de una incidencia", quitar_foto: "Quitó una foto", retirar_participante: "Retiró a un participante", retiro_voluntario: "Un participante se retiró solo",
  exportar: "Descargó datos", archivar: "Archivó datos antiguos", purgar: "Borró datos antiguos", respaldo: "Descargó un respaldo" };
let seccion = "servidor";

export function pintarSistema() {
  const raiz = $("vista-sistema");
  const cuerpo = el("div", { class: "rejilla" });
  const secciones = [["servidor", "Servidor"], ["seguridad", "Seguridad"], ["auditoria", "Auditoría"], ["api", "API"]];
  raiz.replaceChildren(encabezado("Sistema"),
    el("div", { class: "segmentos separado", role: "group", "aria-label": "Sección" }, ...secciones.map(([clave, texto]) =>
      el("button", { type: "button", "aria-pressed": String(seccion === clave), text: texto, onclick: () => { seccion = clave; pintarSistema(); } }))), cuerpo);
  ({ servidor, seguridad, auditoria, api: documentacion })[seccion](cuerpo);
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
        const linea = (nombre, r, falta) => el("tr", {}, el("td", { text: nombre }), el("td", { text: r ? (r.ok ? "Funciona" : "Falla") + " · " + r.detalle + " · " + r.ms + " ms" : falta }));
        salidaMapa.replaceChildren(el("table", { class: "tabla-simple" }, el("tbody", {}, linea("Google Maps (principal)", d.google, "Sin llave: falta GOOGLE_MAPS_API_KEY"),
          el("tr", {}, el("td", { text: "Google este mes" }), el("td", { text: num(d.google_uso_mes || 0) + " de " + num(d.google_tope_mes || 0) + " mosaicos (al llegar al tope pasa solo a CARTO)" })),
          el("tr", {}, el("td", { text: "Se usa ahora" }), el("td", { text: { google: "Google Maps", carto: "CARTO", osm: "OpenStreetMap" }[d.proveedor] || d.proveedor })),
          linea("CARTO (respaldo)", d.carto, "Sin llave: falta CARTO_API_KEY"), linea("OpenStreetMap (último respaldo)", d.osm, "Apagado"),
          el("tr", {}, el("td", { text: "Mosaicos en memoria" }), el("td", { text: num(d.mosaicos_en_memoria) + " (" + bytes(d.bytes_en_memoria) + ")" })))));
      } catch (e) { aviso(e.message, "error"); }
    }) }, icono("refrescar"), "Probar el mapa ahora");
    caja.replaceChildren(el("div", { class: "rejilla dos" },
      tarjeta("Estado del servidor", el("table", { class: "tabla-simple" }, el("tbody", {}, fila("Versión", "v" + s.version), fila("Etapa", (s.etapa === "despliegue" ? "Despliegue en la ciudad" : "Piloto") + (s.etapa_detalle ? " · " + s.etapa_detalle : "")),
        fila("Base de datos", "PostgreSQL " + s.postgresql + " con PostGIS " + s.postgis), fila("Migraciones aplicadas", String(s.migraciones)),
        fila("Entorno", s.entorno + " · Python " + s.python), fila("Caché y límites", s.cache === "Redis" ? "Redis (compartido entre servidores)" : "Memoria de este servidor"),
        fila("Fotos guardadas en", s.almacen_fotos), fila("Hora del servidor", fechaLarga(s.hora_servidor)),
        fila("Reportes / fotos / encuestas", num(s.reportes) + " / " + num(s.fotos) + " / " + num(s.encuestas)), fila("Cuentas / zonas", s.cuentas + " / " + s.zonas)))),
      tarjeta("Espacio de la base de datos", el("p", { class: "sub-titulo", text: bytes(c.usado_bytes) + " de " + bytes(c.limite_bytes) + " (" + c.porcentaje + " %)" }),
        el("div", { class: "barra-meta" }, barra),
        el("table", { class: "tabla-simple" }, el("tbody", {}, fila("Tabla de reportes", bytes(c.bytes_reportes)), fila("Fotos dentro de la base", bytes(c.bytes_fotos_en_base)),
          fila("Fotos en almacén externo", bytes(c.bytes_fotos_externas)), fila("Caben aproximadamente", num(c.reportes_restantes_estimados) + " reportes más"),
          fila("Reporte más antiguo", c.reporte_mas_antiguo ? fechaLarga(c.reporte_mas_antiguo) : "—"))),
        el("p", { class: "paso-ayuda nota", text: c.nota })),
      tarjeta("Mapa de fondo", el("p", { class: "sub-titulo", text: "El servidor trae los mosaicos de Google Maps con la llave guardada en sus variables (el navegador no la ve), hasta un tope por mes. Si Google falla o llega al tope, usa CARTO, y si CARTO falla, usa OpenStreetMap." }), probar, salidaMapa)));
  } catch (e) { error(caja, e); }
}

async function seguridad(caja) {
  esqueleto(caja);
  try {
    const r = await api("/seguridad");
    caja.replaceChildren(tarjeta("Revisión de seguridad en vivo", el("p", { class: "sub-titulo", text: r.alertas ? r.alertas + " cosa(s) por arreglar" : r.avisos ? "Todo bien; hay " + r.avisos + " aviso(s) para tener en cuenta." : "Todo en orden." }),
      el("div", { class: "lista-chequeo" }, ...r.puntos.map((p) => el("div", { class: "chequeo " + p.nivel }, el("span", { class: "marca-chequeo" }, icono(p.nivel === "ok" ? "check" : "alerta")),
        el("div", {}, el("strong", { text: p.nombre }), el("small", { text: p.detalle })))))));
  } catch (e) { error(caja, e); }
}

async function auditoria(caja) {
  esqueleto(caja);
  try {
    const filas = await api("/auditoria");
    caja.replaceChildren(tarjeta("Quién hizo qué", el("p", { class: "sub-titulo", text: "Las últimas " + filas.length + " acciones. Las IP y los códigos de participante se guardan como huella (se comparan, no se leen). Se borran solas según la política de retención (Datos)." }),
      filas.length ? el("div", { class: "contenedor-tabla" }, el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, ...["Cuándo", "Quién", "Qué", "Detalle"].map((t) => el("th", { text: t })))),
        el("tbody", {}, ...filas.map((f) => el("tr", {}, el("td", { text: fechaLarga(f.cuando) }), el("td", { text: f.usuario || f.rol }), el("td", { text: ACCIONES[f.accion] || f.accion }), el("td", { text: f.detalle || "" })))))) : el("p", { class: "vacio", text: "Todavía no hay acciones." })));
  } catch (e) { error(caja, e); }
}

async function documentacion(caja) {
  esqueleto(caja);
  try {
    const spec = await api("/especificacion");
    const rutas = [];
    for (const [ruta, metodos] of Object.entries(spec.paths)) for (const [metodo, d] of Object.entries(metodos)) rutas.push([metodo.toUpperCase(), ruta, (d.tags || []).join(", ")]);
    caja.replaceChildren(tarjeta("Servicios de la API (v" + spec.info.version + ")", el("p", { class: "sub-titulo", text: rutas.length + " servicios. La documentación pública (/docs) está apagada; esta es la especificación OpenAPI completa." }),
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
    try { const r = await api("/calidad/recalcular", { method: "POST" }, 300000); aviso("Listo: se recalcularon " + num(r.calculados) + " reportes."); } catch (e) { aviso(e.message, "error"); }
  }) }, icono("refrescar"), "Recalcular la calidad");
  const respaldo = el("button", { type: "button", class: "boton boton-primario", onclick: () => conCarga(respaldo, async () => {
    try { const sha = await bajar("/respaldo.zip", "respaldo.zip"); aviso("Respaldo descargado. Huella: " + (sha || "").slice(0, 12) + "…"); } catch (e) { aviso(e.message, "error"); }
  }) }, icono("descargar"), "Descargar respaldo completo");
  const retencion = el("div");
  raiz.replaceChildren(encabezado("Datos"),
    el("div", { class: "rejilla" },
      el("div", { class: "rejilla dos" },
        tarjeta("Respaldo", el("p", { class: "sub-titulo", text: "Reportes (con seudónimo), todas las fotos, diccionario y manifiesto con la huella de cada archivo. Guárdalo fuera de la plataforma (unidad institucional cifrada). Si la base de datos está en un servicio en la nube, ese servicio guarda además sus propios respaldos; en la instalación propia del Municipio se hace un respaldo diario automático." }), respaldo),
        tarjeta("Recalcular la calidad", el("p", { class: "sub-titulo", text: "Vuelve a evaluar todos los reportes con las reglas actuales de configuracion.json. Respeta las decisiones tomadas a mano." }), recalcular)),
      tarjeta("Importar reportes (CSV)", el("p", { class: "sub-titulo", text: "Para cargar un CSV con las columnas del contrato de datos (por ejemplo, datos recogidos en papel). Cada fila se valida como si viniera del celular." }),
        el("div", { class: "archivo-fila" }, selectorArchivo(archivo, "Elegir CSV"), subir), resultado),
      tarjeta("Datos antiguos (retención)", retencion)));
  pintarRetencion(retencion);
}

async function pintarRetencion(caja) {
  esqueleto(caja);
  let r;
  try { r = await api("/retencion"); } catch (e) { error(caja, e); return; }
  const hace30 = new Date(Date.now() - 31 * 864e5).toISOString().slice(0, 10);
  const fecha = el("input", { type: "date", max: hace30, value: new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10), "aria-label": "Archivar reportes anteriores a" });
  const archivar = el("button", { type: "button", class: "boton boton-secundario", onclick: () => conCarga(archivar, async () => {
    try {
      const sha = await bajar("/retencion/archivo", "archivo.zip", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ antes_de: new Date(fecha.value + "T00:00:00").toISOString() }) });
      aviso("Archivo descargado (huella " + (sha || "").slice(0, 12) + "…). Guárdalo antes de borrar.");
      pintarRetencion(caja);
    } catch (e) { aviso(e.message, "error"); }
  }) }, icono("archivo"), "1. Descargar archivo");
  const filas = r.archivos.map((a) => el("tr", {}, el("td", { text: fechaLarga(a.creado_en) }), el("td", { text: "antes del " + fechaLarga(a.antes_de) }),
    el("td", { text: num(a.reportes) + " reportes · " + num(a.fotos) + " fotos" }), el("td", {}, el("code", { text: a.sha256.slice(0, 12) + "…" })),
    el("td", {}, a.purgado_en ? el("span", { class: "etiqueta-chica", text: "borrado " + hace(a.purgado_en) } )
      : el("button", { type: "button", class: "boton boton-peligro boton-chico", text: "2. Borrar de la base", onclick: async () => {
        if (!await confirmar({ titulo: "¿Borrar " + num(a.reportes) + " reportes antiguos?", texto: "Se borran de la base los reportes (y sus fotos) anteriores a esa fecha. Solo hazlo si ya guardaste el archivo descargado en un lugar seguro. No se puede deshacer.", boton: "Borrar", peligro: true })) return;
        try { const x = await enviarJson("/retencion/purgar", "POST", { antes_de: a.antes_de, archivo_id: a.id, confirmacion: "BORRAR" }); aviso(num(x.reportes_borrados) + " reportes borrados."); pintarRetencion(caja); }
        catch (e) { aviso(e.message, "error"); }
      } }))));
  caja.replaceChildren(
    el("p", { class: "sub-titulo", text: "Para que la base no se llene con los años: primero se descarga un archivo (ZIP con reportes y fotos, con su huella), y solo después se pueden borrar esos datos de la base. Política actual: fotos " + r.politica.fotos_meses + " meses; auditoría " + r.politica.auditoria_meses + " meses (se borra sola). " + (r.reporte_mas_antiguo ? "Reporte más antiguo: " + fechaLarga(r.reporte_mas_antiguo) + "." : "") }),
    el("div", { class: "archivo-fila" }, el("span", { text: "Reportes anteriores a" }), fecha, archivar),
    filas.length ? el("div", { class: "contenedor-tabla" }, el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, ...["Creado", "Cubre", "Contenido", "Huella", ""].map((t) => el("th", { text: t })))), el("tbody", {}, ...filas)))
      : el("p", { class: "vacio", text: "Todavía no se ha archivado nada." }));
}
