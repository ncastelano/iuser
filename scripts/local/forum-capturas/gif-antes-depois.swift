// scripts/local/forum-capturas/gif-antes-depois.swift — monta um GIF animado a partir de imagens (sem ffmpeg: usa o ImageIO do Mac).
// Uso: swiftc -O gif-antes-depois.swift -o gif-antes-depois
//      ./gif-antes-depois <saida.gif> <atraso_em_segundos> <quadro1.jpg> <quadro2.jpg> [...]
// O forum-capturas.mjs chama com [antes, depois] e o GIF alterna os dois (a "animação" do que mudou).
import Foundation
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count >= 5, let atraso = Double(args[2]) else {
    FileHandle.standardError.write("uso: gif-antes-depois <saida.gif> <atraso> <quadro> <quadro> [...]\n".data(using: .utf8)!)
    exit(2)
}
let saida = URL(fileURLWithPath: args[1])
let quadros = args[3...]

guard let destino = CGImageDestinationCreateWithURL(saida as CFURL, UTType.gif.identifier as CFString, quadros.count, nil) else {
    FileHandle.standardError.write("não consegui criar o GIF\n".data(using: .utf8)!)
    exit(1)
}
// o GIF repete para sempre (loop infinito)
CGImageDestinationSetProperties(destino, [kCGImagePropertyGIFDictionary as String: [kCGImagePropertyGIFLoopCount as String: 0]] as CFDictionary)

for caminho in quadros {
    guard let fonte = CGImageSourceCreateWithURL(URL(fileURLWithPath: caminho) as CFURL, nil),
          let imagem = CGImageSourceCreateImageAtIndex(fonte, 0, nil) else {
        FileHandle.standardError.write("quadro inválido: \(caminho)\n".data(using: .utf8)!)
        exit(1)
    }
    CGImageDestinationAddImage(destino, imagem, [kCGImagePropertyGIFDictionary as String: [kCGImagePropertyGIFDelayTime as String: atraso]] as CFDictionary)
}
guard CGImageDestinationFinalize(destino) else {
    FileHandle.standardError.write("falhou ao gravar o GIF\n".data(using: .utf8)!)
    exit(1)
}
print(saida.path)
