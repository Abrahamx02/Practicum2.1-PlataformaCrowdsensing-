// Cualquier mapa a pantalla completa: se mueve entero (con lo que ya tiene dibujado) a una ventana que ocupa toda la pantalla y,
// al cerrar, vuelve a su lugar. Como es una <dialog>, se cierra igual que las demás: su botón, Esc o la flecha «atrás».
import { el, icono } from "./interfaz.js";

// opciones: { titulo, ayuda, boton: { texto, alPulsar }, alCambiar(grande) }      devuelve la función que la cierra
export function ampliarMapa(elemento, { titulo = "Mapa", ayuda = "", boton = null, alCambiar } = {}) {
  const lugar = document.createComment("mapa");
  elemento.replaceWith(lugar);
  const ventana = el("dialog", { class: "mapa-grande", "aria-label": titulo, "data-fija": "" },
    el("div", { class: "mapa-grande-barra" },
      el("button", { type: "button", class: "boton-icono", "aria-label": "Cerrar el mapa grande", onclick: () => ventana.close() }, icono("atras")),
      el("div", {}, el("strong", { text: titulo }), ayuda ? el("small", { text: ayuda }) : null)),
    el("div", { class: "mapa-grande-cuerpo" }, elemento),
    boton ? el("div", { class: "mapa-grande-pie" }, el("button", { type: "button", class: "boton boton-primario boton-ancho", text: boton.texto, onclick: () => { ventana.close(); if (boton.alPulsar) boton.alPulsar(); } })) : null);
  elemento.classList.add("ampliado");
  ventana.addEventListener("close", () => {
    elemento.classList.remove("ampliado");
    if (lugar.isConnected) lugar.replaceWith(elemento);          // si la pantalla de abajo ya no existe, el mapa se va con ella
    ventana.remove();
    if (alCambiar) alCambiar(false);
  }, { once: true });
  document.body.append(ventana);
  ventana.showModal();
  if (alCambiar) alCambiar(true);
  return () => ventana.close();
}
