// El aviso de privacidad, en un solo lugar: lo usan la bienvenida y Ayuda. El responsable, el contacto, el plazo y dónde están los
// servidores salen de la configuración del servidor. Si se cambia lo que dice, hay que subir consentimiento.version (configuracion.json).
import { el } from "./interfaz.js";

export function avisoDePrivacidad(c = {}) {
  const meses = c.meses, tiempo = c.meses === undefined ? "" : meses ? "Se guardan hasta " + (meses === 1 ? "1 mes" : meses + " meses") + " y luego se borran. " : "Se guardan mientras la plataforma esté en uso. ";
  return [
    ["Quién responde por los datos", (c.responsable || "El equipo que administra esta plataforma") + "." + (c.contacto ? " Contacto: " + c.contacto + "." : "")],
    ["Para qué se usan", "Para que el personal autorizado del Municipio ubique y atienda cada problema, y para estadísticas de la ciudad."],
    ["Qué se guarda", "Tipo de problema, lo que escribas, hasta 5 fotos si las agregas, ubicación y su precisión, la calle aproximada, fecha y hora, tipo de celular, velocidad, si moviste el pin, cuánto tardaste en reportar y un código al azar. " +
      "Para frenar reportes falsos, también una marca de tu conexión a internet, que no dice cuál es y se borra a los " + (c.huella_dias || 30) + " días."],
    ["Qué no se guarda", "Tu nombre, correo, teléfono ni cédula. La ubicación se toma solo mientras haces un reporte, nunca con la app cerrada. No hay publicidad: una cookie técnica recuerda tu código en este navegador."],
    ["Quién lo ve", "El personal del Municipio que atiende el problema y el equipo que cuida la plataforma, cada uno con su cuenta. Nadie ve tu código. Quien administra puede descargar un respaldo completo, y cada descarga queda registrada."],
    ["Qué se publica", "En el mapa de la ciudad salen el tipo de problema, el lugar aproximado, el día y cómo va. Nunca tus fotos, lo que escribiste, la hora ni el punto exacto."],
    ["Dónde y cuánto tiempo", tiempo + (c.servidores ? "Los servidores están en: " + c.servidores + ". " : "") + "La conexión siempre va cifrada."],
    ["Tus derechos", "Participar es voluntario. En «Mis reportes» ves lo que enviaste, y en Ayuda puedes borrar todo cuando quieras, sin dar explicaciones. Si crees que se usaron mal tus datos, puedes reclamar ante la Superintendencia de Protección de Datos Personales."],
    ["Cuida a los demás", "No fotografíes caras ni placas: esas fotos se quitan. Pueden reportar personas de 18 años o más."],
  ];
}

export const listaDelAviso = (c) => el("dl", { class: "aviso-lista" }, ...avisoDePrivacidad(c).flatMap(([t, d]) => [el("dt", { text: t }), el("dd", { text: d })]));
