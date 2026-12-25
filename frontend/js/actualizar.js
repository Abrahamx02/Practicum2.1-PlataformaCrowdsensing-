// La app instalada (Android y iPhone) se pone al día sola: baja los archivos nuevos en silencio y los estrena la próxima vez que se
// abre. Nunca en medio de un reporte, nunca con un aviso encima de lo que se está haciendo. El complemento nativo comprueba la huella
// del paquete y, si una versión no arranca, vuelve a la anterior. En el navegador no hace falta: ahí siempre se carga la última.
import { el, aviso } from "./interfaz.js";
import { BASE } from "./api.js";
import { VERSION_APP, guardarJson, leerJson } from "./utilidades.js";

const LISTA = "mcs.version-lista", MALA = "mcs.version-mala", MIRADO = "mcs.version-mirada", OFRECIDO = "mcs.instalador-ofrecido";
const CADA_MS = 6 * 3600000, AUSENTE_MS = 20 * 60000;

/** ¿La versión `a` es más nueva que la `b`? Compara 6.10.0 con 6.9.0 como números. */
export function masNueva(a, b) {
  const partes = (v) => String(v || "").split(".").map((n) => parseInt(n, 10) || 0), x = partes(a), y = partes(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** Qué hacer con lo que dice el servidor: "nada", "bajar" o "instalar" (la app instalada es muy vieja para recibir archivos). */
export function quePedir(servidor, { actual, instalada, mala }) {
  if (!servidor || !masNueva(servidor.version, actual)) return "nada";
  if (masNueva(servidor.instalador_minimo, instalada)) return "instalar";
  return servidor.paquete && servidor.huella && servidor.version !== mala ? "bajar" : "nada";
}

const nativa = () => { const c = window.Capacitor; return c && c.isNativePlatform && c.isNativePlatform() ? c : null; };
const llama = (complemento, metodo, datos = {}) => window.Capacitor.nativePromise(complemento, metodo, datos);

let ocupado = () => false, instalador = "", trabajando = null, estrenando = false, insistio = false, oyentes = [];
const estado = { texto: "", boton: null };
const cuenta = (texto, boton = null) => { estado.texto = texto; estado.boton = boton; oyentes = oyentes.filter((f) => f() !== false); };

async function estrenar() {
  const lista = leerJson(LISTA, null);
  if (!lista || estrenando) return false;
  estrenando = true;
  guardarJson(LISTA, null);
  guardarJson(MALA, lista.version);             // si no llega a arrancar, al volver a la anterior ya se sabe cuál no sirve
  try { await llama("CapacitorUpdater", "set", { id: lista.id }); return true; } catch { estrenando = false; return false; }
}

/** Lo primero al abrir la app. Devuelve true si se va a recargar con la versión nueva. */
export async function alAbrir() {
  if (!nativa()) return false;
  const lista = leerJson(LISTA, null);
  if (lista && masNueva(lista.version, VERSION_APP)) return estrenar();
  if (lista) guardarJson(LISTA, null);
  return false;
}

async function mirar(aMano = false) {
  if (!nativa() || trabajando) return trabajando;
  if (!aMano && (Date.now() - leerJson(MIRADO, 0) < CADA_MS || navigator.onLine === false)) return null;
  trabajando = (async () => {
    if (aMano) cuenta("Buscando…");
    try {
      const control = new AbortController(), corta = setTimeout(() => control.abort(), aMano ? 60000 : 20000);
      const r = await fetch(BASE + "/app/version", { signal: control.signal, cache: "no-store" });
      clearTimeout(corta);
      if (!r.ok) throw new Error(String(r.status));
      const servidor = await r.json(), { version: instalada } = await llama("App", "getInfo");
      guardarJson(MIRADO, Date.now());
      if (aMano) guardarJson(MALA, null);
      const accion = quePedir(servidor, { actual: VERSION_APP, instalada, mala: leerJson(MALA, "") });
      if (accion === "bajar") {
        const lista = leerJson(LISTA, null);
        if (!lista || lista.version !== servidor.version) {
          if (aMano) cuenta("Descargando la versión " + servidor.version + "…");
          const { id } = await llama("CapacitorUpdater", "download", { url: servidor.paquete, version: servidor.version, checksum: servidor.huella });
          guardarJson(LISTA, { id, version: servidor.version });
        }
        cuenta("La versión " + servidor.version + " está lista. Se pondrá sola la próxima vez que abras la app.", { texto: "Ponerla ahora", hacer: ahora });
      } else if (accion === "instalar") {
        instalador = window.Capacitor.getPlatform() === "android" && /^https:\/\//.test(servidor.instalador || "") ? servidor.instalador : "";
        cuenta(instalador ? "La versión " + servidor.version + " se instala con un archivo nuevo." : "Hay una versión nueva. Pide a quien instaló la app que la actualice.", instalador ? { texto: "Descargar", enlace: instalador } : null);
        // una sola vez por versión, y no encima de un reporte
        if (!aMano && !ocupado() && leerJson(OFRECIDO, "") !== servidor.version) { guardarJson(OFRECIDO, servidor.version); aviso("Hay una versión nueva de Urbánica. Está en Ayuda, abajo.", "info"); }
      } else cuenta("Tienes la última versión.");
    } catch {
      // un servidor dormido tarda hasta un minuto en contestar: se insiste una vez, cuando ya despertó
      if (!aMano && !insistio) { insistio = true; setTimeout(mirar, 60000); }
      if (aMano) cuenta("No se pudo revisar. Prueba cuando tengas internet.", { texto: "Volver a intentar", hacer: () => mirar(true) });
    }
  })();
  try { await trabajando; } finally { trabajando = null; }
  return null;
}
function ahora() {
  if (ocupado()) { aviso("Termina o cancela el reporte que estás haciendo y vuelve a intentarlo.", "info"); return; }
  cuenta("Un momento…");
  estrenar().then((si) => { if (!si) cuenta("No se pudo poner. Se intentará de nuevo.", { texto: "Volver a intentar", hacer: () => mirar(true) }); });
}

/** Se llama cuando la app ya se ve y funciona. `enUso()` dice si hay algo a medias que no se debe interrumpir. */
export function iniciarActualizaciones(enUso) {
  const c = nativa();
  if (!c) return;
  ocupado = enUso;
  llama("CapacitorUpdater", "notifyAppReady").catch(() => { /* una app anterior a la 6.9 no trae el complemento */ });
  if (leerJson(MALA, "") === VERSION_APP) { guardarJson(MALA, null); aviso("Urbánica se actualizó."); }
  setTimeout(mirar, 8000);
  let seFue = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { seFue = Date.now(); return; }
    // volvió después de un buen rato y no tenía nada a medias: es como abrirla de nuevo
    if (seFue && Date.now() - seFue > AUSENTE_MS && leerJson(LISTA, null) && !ocupado()) estrenar();
    else mirar();
  });
}

/** Fila de Ayuda: qué versión hay y un botón para buscar otra. */
export function filaDeVersion() {
  const texto = el("p", { class: "paso-ayuda nota", role: "status" }), accion = el("span", {});
  const pintar = () => {
    if (texto.isConnected === false && accion.dataset.puesta) return false;
    const b = estado.boton || (nativa() && !trabajando ? { texto: "Buscar una nueva", hacer: () => mirar(true) } : null);
    texto.textContent = "Versión " + VERSION_APP + ". " + estado.texto;
    accion.replaceChildren(...(b ? [b.enlace ? el("a", { class: "boton boton-secundario", href: b.enlace, target: "_blank", rel: "noopener", text: b.texto }) : el("button", { type: "button", class: "boton boton-secundario", text: b.texto, onclick: b.hacer })] : []));
    return true;
  };
  oyentes.push(pintar);
  pintar();
  requestAnimationFrame(() => { accion.dataset.puesta = "1"; });
  return el("div", { class: "fila-version" }, texto, accion);
}
