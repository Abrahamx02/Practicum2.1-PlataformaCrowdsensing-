// Pagina /mapa/: el mapa publico de transparencia, sin cuenta y sin instalar nada (se puede compartir el enlace).
import { obtenerConfiguracion } from "./api.js";
import { $, el, icono } from "./interfaz.js";
import { iniciarNavegacion } from "./navegacion.js";
import { crearTransparencia } from "./transparencia.js";

async function iniciar() {
  const main = $("contenido");
  let config;
  try { config = await obtenerConfiguracion(); } catch (e) {
    main.replaceChildren(el("div", { class: "tarjeta" }, el("div", { class: "alerta error" }, icono("alerta"), el("p", { text: "No se pudo conectar con el servidor. Intenta de nuevo en un momento." }))));
    return;
  }
  if (!config.mapa_publico || !config.mapa_publico.activo) {
    main.replaceChildren(el("div", { class: "tarjeta" }, el("h1", { class: "paso-titulo", text: "Mapa no disponible" }), el("p", { class: "paso-ayuda", text: "El mapa público está apagado por ahora." })));
    return;
  }
  const vista = crearTransparencia(config);
  main.replaceChildren(vista.elemento);
  vista.mostrar();
  iniciarNavegacion({ vista: "mapa" }, (e) => e);        // la flecha «atrás» cierra el detalle abierto, no la página
}
iniciar();
