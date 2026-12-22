// La flecha «atrás» y las cuentas de la ruta y del área, sin navegador: un historial de mentira que se comporta como el real.
import test from "node:test";
import assert from "node:assert/strict";

const oyentes = [];
const pila = [{ state: null }];
let pos = 0;
globalThis.history = {
  get state() { return pila[pos].state; },
  pushState(state) { pila.length = pos + 1; pila.push({ state }); pos++; },
  replaceState(state) { pila[pos] = { state }; },
  go(n) { const i = pos + n; if (i < 0 || i >= pila.length) return; setTimeout(() => { pos = i; oyentes.forEach((f) => f({ state: pila[pos].state })); }, 0); },
  back() { this.go(-1); },
};
globalThis.window = { addEventListener: (tipo, f) => { if (tipo === "popstate") oyentes.push(f); } };
const nav = await import("../frontend/js/navegacion.js");
delete globalThis.window;                        // las demás piezas se prueban como en Node
const { ayudaPermisoUbicacion, dentroDelArea, textoDeMinutos } = await import("../frontend/js/utilidades.js");
const espera = () => new Promise((r) => setTimeout(r, 15));

function ventana() { return { abierta: true, close() { this.abierta = false; nav.ventanaCerrada(this); } }; }

function empezar(inicial, aplicar) {
  pila.length = 1; pos = 0;
  const vistas = [];
  nav.iniciarNavegacion(inicial, (e) => { vistas.push(e.vista + (e.paso || "")); return aplicar ? aplicar(e) : e; });
  return vistas;
}

test("atras vuelve pantalla por pantalla y no repite la que ya se ve", async () => {
  const vistas = empezar({ vista: "bandeja" });
  nav.anotar({ vista: "mapa" }); await espera();
  nav.anotar({ vista: "mapa" }); await espera();
  nav.anotar({ vista: "informe" }); await espera();
  assert.equal(pila.length, 3);
  history.back(); await espera(); history.back(); await espera();
  assert.deepEqual(vistas, ["mapa", "bandeja"]);
});

test("atras cierra la ventana abierta y deja la pantalla", async () => {
  const vistas = empezar({ vista: "mis" }), hoja = ventana();
  nav.ventanaAbierta(hoja); await espera();
  history.back(); await espera();
  assert.equal(hoja.abierta, false); assert.equal(pos, 0); assert.deepEqual(vistas, []);
});

test("cerrar la ventana con su boton no deja una entrada de mas", async () => {
  empezar({ vista: "bandeja" });
  nav.anotar({ vista: "mapa" }); await espera();
  const hoja = ventana();
  nav.ventanaAbierta(hoja); hoja.close(); await espera();
  assert.equal(pos, 1); assert.equal(history.state.ventanas, 0);
});

test("cerrar una ventana para ir a otra pantalla ocupa su lugar", async () => {
  const vistas = empezar({ vista: "bandeja" }), hoja = ventana();
  nav.ventanaAbierta(hoja); await espera();
  hoja.close(); nav.anotar({ vista: "mapa" }); await espera();
  assert.equal(pila.length, 2);
  history.back(); await espera();
  assert.deepEqual(vistas, ["bandeja"]);
});

test("un reporte ya enviado no vuelve a «Revisa y envía»", async () => {
  // con el formulario vacío, cualquier paso se muestra como el primero
  empezar({ vista: "reportar", paso: 1 }, () => ({ vista: "reportar", paso: 1 }));
  nav.anotar({ vista: "reportar", paso: 2 }); await espera();
  nav.anotar({ vista: "reportar", paso: 3 }); await espera();
  nav.reemplazar({ vista: "reportar", listo: true });
  history.back(); await espera();
  assert.equal(history.state.estado.paso, 1);
  history.back(); await espera(); await espera();
  assert.equal(pos, 0);
});

test("al cerrar la sesion, atras ya no muestra nada", async () => {
  const vistas = empezar({ vista: "bandeja" });
  nav.anotar({ vista: "mapa" }); await espera();
  nav.terminarNavegacion("/panel/");
  history.back(); await espera();
  assert.deepEqual(vistas, []);
});

test("el area se revisa con el contorno, y sin el con el rectangulo", () => {
  const zona = { lat_min: -4.06, lat_max: -3.93, lon_min: -79.26, lon_max: -79.175 };
  const cuadro = [[-79.22, -4.0], [-79.2, -4.0], [-79.2, -3.98], [-79.22, -3.98], [-79.22, -4.0]];
  const hueco = [[-79.212, -3.992], [-79.208, -3.992], [-79.208, -3.988], [-79.212, -3.988], [-79.212, -3.992]];
  const config = { zona, area: { contorno: [cuadro, hueco] } };
  assert.equal(dentroDelArea(-3.985, -79.205, config), true);
  assert.equal(dentroDelArea(-3.99, -79.21, config), false);
  assert.equal(dentroDelArea(-3.95, -79.23, config), false);
  assert.equal(dentroDelArea(-3.95, -79.23, { zona, area: { contorno: null } }), true);
  assert.equal(dentroDelArea(-3.95, -79.23, { zona }), true);              // configuración guardada de una versión anterior
});

test("cada sistema recibe sus propias instrucciones para el permiso", () => {
  assert.match(ayudaPermisoUbicacion("android", "app"), /Aplicaciones/);
  assert.match(ayudaPermisoUbicacion("ios", "app"), /Ajustes del iPhone/);
  assert.match(ayudaPermisoUbicacion("ios", "web"), /Safari/);
  assert.match(ayudaPermisoUbicacion("android", "web"), /izquierda de la dirección/);
});

test("los tiempos se leen en la unidad que toca", () => {
  assert.deepEqual([0, 15, 60, 180, 1440, 10080].map(textoDeMinutos),
    ["en total", "en los últimos 15 minutos", "en la última hora", "en las últimas 3 horas", "en el último día", "en los últimos 7 días"]);
});
