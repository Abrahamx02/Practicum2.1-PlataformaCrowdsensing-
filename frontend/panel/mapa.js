// El mapa del panel: el mapa base compartido (js/mapa-base.js) con los datos del equipo.
import { crearMapaBase } from "../js/mapa-base.js";
import { api, estado, parametros } from "./datos.js";
import { NOMBRE_ATENCION, NOMBRE_ESTADO, nombreCategoria } from "./ui.js";

// opciones: { modo: "calidad" | "atencion", datos: true, alAbrir(id), alCambiarCuenta(texto) }
export function crearMapa(opciones = {}) {
  const modo = opciones.modo || "calidad";
  return crearMapaBase({
    ...opciones,
    contexto: () => ({ config: estado.config, zonas: estado.zonas }),
    // el operador ve un punto por problema (las confirmaciones van dentro); el visualizador ve todos los reportes
    pedir: (bbox, zoom) => api("/mapa-datos?" + parametros({ bbox, zoom, ...(modo === "atencion" ? { principales: "true", sin_descartados: "true" } : {}) }).toString()),
    nombres: modo === "atencion" ? NOMBRE_ATENCION : NOMBRE_ESTADO,
    nombreCategoria: (id) => nombreCategoria(estado.config, id),
    colorPorTipo: true,
  });
}
