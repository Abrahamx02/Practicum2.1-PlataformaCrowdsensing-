// Lo que el operador puede hacer con un problema, igual desde la lista, el mapa o el detalle. Todo cambio se puede deshacer durante
// diez segundos con un botón; después, desde el detalle.
import { enviarJson } from "./datos.js";
import { aviso } from "./ui.js";

// alCambiar(ids): quien muestre esos problemas los vuelve a pedir
export const oyentes = new Set();
const avisar = (ids) => oyentes.forEach((f) => f(ids));

export async function deshacer(ids) {
  try {
    await enviarJson("/incidencias/deshacer", "POST", { reportes: ids });
    aviso(ids.length === 1 ? "Listo, quedó como estaba." : "Listo, quedaron como estaban.");
  } catch (e) { aviso(e.message, "error"); }
  avisar(ids);
}
export function listo(texto, ids) {
  avisar(ids);
  aviso(texto, "ok", { texto: "Deshacer", hacer: () => deshacer(ids) });
}

// cambia el estado, la prioridad o deja una nota. Devuelve el problema como quedó, o null si no se pudo (ya se avisó por qué)
export async function cambiar(id, cuerpo, texto) {
  try {
    const r = await enviarJson("/incidencias/" + id, "PATCH", cuerpo);
    listo(texto, [id]);
    return r;
  } catch (e) {
    aviso(e.estado ? e.message : "Sin conexión: no se guardó. Inténtalo otra vez.", "error");
    if (e.estado === 409 || e.estado === 404) avisar([id]);
    return null;
  }
}

export const DIA_MS = 86400000;
const local = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
// días que se ofrecen al asignar: hoy, mañana y el fin de la semana de trabajo (el viernes que viene si hoy ya es jueves o viernes)
export function diasParaIr(hoy = new Date()) {
  const mas = (n) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + n), d = hoy.getDay();
  const viernes = d >= 1 && d <= 3 ? 5 - d : ((5 - d + 7) % 7) + (d === 4 || d === 5 ? 7 : 0);
  const nombre = mas(viernes).toLocaleDateString("es-EC", { weekday: "long", day: "numeric" });
  return [[local(mas(0)), "Hoy"], [local(mas(1)), "Mañana"], [local(mas(viernes)), nombre[0].toUpperCase() + nombre.slice(1).replace(",", "")]];
}
// «2026-12-24» → «hoy», «mañana», «el viernes 26» o «desde ayer» si ya pasó
export function paraCuando(fecha, hoy = new Date()) {
  const [a, m, d] = fecha.split("-").map(Number), dia = new Date(a, m - 1, d), n = Math.round((dia - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / DIA_MS);
  if (n === 0) return "para hoy";
  if (n === 1) return "para mañana";
  if (n === -1) return "era para ayer";
  const texto = dia.toLocaleDateString("es-EC", { weekday: "long", day: "numeric" }).replace(",", "");
  return n > 0 ? "para el " + texto : "era para el " + texto;
}
