'use client'
// Bolinha de estado "em andamento" da v4: quando algo está sendo executado (buscando motorista, contratado...),
// o ponto pulsa com um anel que se expande. Regra: todo estado em andamento usa este componente.
// Respeita "reduzir movimento" (o anel some e o ponto fica parado).
export function PontoVivoV4({ cor, tamanho = 10 }: { cor: string; tamanho?: number }) {
    return (
        <span className="relative inline-flex flex-shrink-0 items-center justify-center" style={{ width: tamanho, height: tamanho }} aria-hidden>
            <span className="absolute inset-0 rounded-full v4-pulso-anel" style={{ background: cor }} />
            <span className="relative block rounded-full" style={{ width: tamanho, height: tamanho, background: cor }} />
        </span>
    )
}
