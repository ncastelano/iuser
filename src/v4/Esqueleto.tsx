'use client'
// Esqueleto da home v4: bloco cinza com brilho branco que passa (classe v4-shimmer, em globals.css).
// Textos fixos da página não usam esqueleto; só o que vem do banco e as imagens.
import { useState, type CSSProperties } from 'react'

/** Bloco de esqueleto genérico (ex.: um cartão antes de carregar). */
export function Esqueleto({ className = '', style }: { className?: string; style?: CSSProperties }) {
    return <div className={`v4-shimmer rounded-xl ${className}`} style={style} aria-hidden />
}

/**
 * Imagem com esqueleto: enquanto a foto não chega, o fundo fica cinza com o brilho passando;
 * quando carrega, a foto aparece e o brilho some. `className` posiciona o bloco (ex.: absolute inset-0).
 */
export function ImagemV4({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
    const [pronta, setPronta] = useState(false)
    return (
        <span className={`${className} ${pronta ? '' : 'v4-shimmer'}`} style={{ display: 'block' }}>
            <img
                src={src}
                alt={alt}
                loading="lazy"
                onLoad={() => setPronta(true)}
                onError={() => setPronta(true)}
                className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
                style={{ opacity: pronta ? 1 : 0 }}
            />
        </span>
    )
}
