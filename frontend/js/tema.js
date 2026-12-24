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
    if (meta) meta.setAttribute("content", final === "oscuro" ? "#12171b" : "#eceff1");
    document.dispatchEvent(new CustomEvent("mcs-tema"));
  }
  // modo liviano en celulares con poca memoria o pocos nucleos: sin animaciones ni sombras (ver estilo.css)
  try {
    var memoria = navigator.deviceMemory, nucleos = navigator.hardwareConcurrency;
    if ((memoria && memoria <= 2) || (nucleos && nucleos <= 2)) raiz.dataset.ligero = "";
  } catch (e) { /* navegador viejo */ }
  function letra() { try { return localStorage.getItem("mcs.letra") === "grande" ? "grande" : "normal"; } catch (e) { return "normal"; } }
  function aplicarLetra() { if (letra() === "grande") raiz.dataset.letra = "grande"; else delete raiz.dataset.letra; }
  window.MCS_TEMA = { letra: letra, fijarLetra: function (cual) { try { localStorage.setItem("mcs.letra", cual); } catch (e) { /* sin permiso */ } aplicarLetra(); }, modo: guardado, fijar: function (modo) { try { localStorage.setItem(clave, modo); } catch (e) { /* sin permiso */ } aplicar(); } };
  sistema.addEventListener("change", function () { if (guardado() === "auto") aplicar(); });
  aplicar();
  aplicarLetra();
})();
