'use client'
// Logo de loja da v4. Se a loja tem logo, mostra a logo; se não tem, mostra a FACHADA do iUser com o nome da loja
// escrito nela (o desenho é um só, o nome vem do banco na hora). Pessoa tem avatar obrigatório: não usa este componente.
import LojaIlustracaoV4 from './LojaIlustracaoV4'

export default function LogoLojaV4({ src, nome, className = '', style }: {
    src?: string | null
    nome?: string | null
    className?: string
    style?: React.CSSProperties
}) {
    if (src) return <img src={src} alt="" className={`${className} object-cover`} style={style} />
    return (
        <span className={`block overflow-hidden ${className}`} style={style} aria-label={nome || 'Loja'}>
            <LojaIlustracaoV4 nome={nome || ''} />
        </span>
    )
}
