// Lee las palabras de una captura: asi la prueba sabe si el iPhone simulado muestra la app o una pantalla en blanco.
import Foundation
import Vision

let pedido = VNRecognizeTextRequest()
pedido.recognitionLanguages = ["es-ES"]
try VNImageRequestHandler(url: URL(fileURLWithPath: CommandLine.arguments[1])).perform([pedido])
print((pedido.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " | "))
