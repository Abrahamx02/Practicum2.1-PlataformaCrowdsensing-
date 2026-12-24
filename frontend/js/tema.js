// Modo claro / oscuro. Se carga primero (sin "module") para que la pagina no parpadee.
// Opciones: "auto" (sigue al celular), "claro" u "oscuro". Se recuerda en este navegador.
(function () {
  var raiz = document.documentElement, clave = "mcs.tema";
  var sistema = window.matchMedia("(prefers-color-scheme: dark)");
  function guardado() { try { return localStorage.getItem(clave) || "auto"; } catch (e) { return "auto"; } }
  function aplicar() {
    var modo = guardado();
    var final = modo === "auto" ? (sistema.matches ? "oscuro" : "claro") : modo;
    raiz.dataset.tema = final;
    raiz.dataset.modo = modo;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && !meta.hasAttribute("data-fijo")) meta.setAttribute("content", final === "oscuro" ? "#12171b" : "#eceff1");
    document.dispatchEvent(new CustomEvent("mcs-tema"));
  }
  // Efectos visuales: completos o sencillos. En automatico se mira lo que el navegador ya dice del equipo (memoria, nucleos, ahorro
  // de datos) y si antes se puso lento aqui mismo (nivel.js). Nada sale del equipo. Sencillos = sin animaciones ni sombras (estilo.css)
  // data-calma: sin movimiento. Muchos Windows y celulares tienen apagadas las animaciones del sistema; en automatico se respeta, pero
  // si alguien elige «Completos» se le hace caso.
  var DIAS = 86400000, quietud = window.matchMedia("(prefers-reduced-motion: reduce)");
  function efectos() { try { return localStorage.getItem("mcs.efectos") || "auto"; } catch (e) { return "auto"; } }
  function convieneSencillo() {
    try {
      var memoria = navigator.deviceMemory, nucleos = navigator.hardwareConcurrency, red = navigator.connection;
      if ((memoria && memoria <= 2) || (nucleos && nucleos <= 2) || (red && red.saveData)) return true;
      return Date.now() - Number(localStorage.getItem("mcs.lento") || 0) < 14 * DIAS;
    } catch (e) { return false; }
  }
  function aplicarEfectos() {
    var cual = efectos(), sencillo = cual === "sencillos" || (cual === "auto" && convieneSencillo());
    if (sencillo) raiz.dataset.ligero = ""; else delete raiz.dataset.ligero;
    if (sencillo || (cual === "auto" && quietud.matches)) raiz.dataset.calma = ""; else delete raiz.dataset.calma;
    document.dispatchEvent(new CustomEvent("mcs-efectos"));
  }
  function letra() { try { return localStorage.getItem("mcs.letra") === "grande" ? "grande" : "normal"; } catch (e) { return "normal"; } }
  function aplicarLetra() { if (letra() === "grande") raiz.dataset.letra = "grande"; else delete raiz.dataset.letra; }
  window.MCS_TEMA = { efectos: efectos, sistemaQuieto: function () { return quietud.matches; }, fijarEfectos: function (cual) { try { localStorage.setItem("mcs.efectos", cual); if (cual !== "sencillos") localStorage.removeItem("mcs.lento"); } catch (e) { /* sin permiso */ } aplicarEfectos(); },
    fueLento: function () { try { localStorage.setItem("mcs.lento", String(Date.now())); } catch (e) { /* sin permiso */ } aplicarEfectos(); }, letra: letra, fijarLetra: function (cual) { try { localStorage.setItem("mcs.letra", cual); } catch (e) { /* sin permiso */ } aplicarLetra(); }, modo: guardado, fijar: function (modo) { try { localStorage.setItem(clave, modo); } catch (e) { /* sin permiso */ } aplicar(); } };
  sistema.addEventListener("change", function () { if (guardado() === "auto") aplicar(); });
  if (quietud.addEventListener) quietud.addEventListener("change", aplicarEfectos);
  aplicar();
  aplicarLetra();
  aplicarEfectos();
})();
