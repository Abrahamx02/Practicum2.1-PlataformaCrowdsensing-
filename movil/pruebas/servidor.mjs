// El servidor de prueba de abrir.mjs: ofrece la version 99 y avisa de cada cosa que la app le pide.
import { createServer } from "node:http";
import { parentPort, workerData } from "node:worker_threads";

const { puerto, paquete, huella, minimo } = workerData, zip = Buffer.from(paquete);
createServer((pide, da) => {
  const ruta = pide.url.split("?")[0];
  parentPort.postMessage(ruta);
  da.setHeader("Access-Control-Allow-Origin", pide.headers.origin || "*");
  da.setHeader("Access-Control-Allow-Headers", pide.headers["access-control-request-headers"] || "*");
  da.setHeader("Access-Control-Allow-Private-Network", "true");
  if (ruta === "/api/v1/app/version") {
    da.setHeader("Content-Type", "application/json");
    da.end(JSON.stringify({ version: "99.0.0", instalador_minimo: minimo, instalador: "", paquete: "http://127.0.0.1:" + puerto + "/paquete.zip", huella }));
  } else if (ruta === "/paquete.zip") {
    da.setHeader("Content-Type", "application/zip");
    da.setHeader("Content-Length", zip.length);
    da.end(zip);
  } else {
    da.statusCode = pide.method === "OPTIONS" || ruta === "/estrenada" ? 204 : 404;
    da.end();
  }
}).listen(puerto, "0.0.0.0");
