// src/lib/vehicleMarkerIcon.ts
//
// SVG do veículo (carro/moto/bicicleta) usado no marcador "Você" do mapa da
// corrida — os mesmos traços do ícone do Lucide (Car/Motorbike/Bike), só que
// como string crua, porque o marcador do Mapbox GL é um elemento DOM criado
// fora da árvore do React.
import type { VehicleKind } from '@/lib/rideVehicle'

const PATHS: Record<VehicleKind, string> = {
    carro: `
        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
        <circle cx="7" cy="17" r="2" />
        <path d="M9 17h6" />
        <circle cx="17" cy="17" r="2" />
    `,
    moto: `
        <path d="m18 14-1-3" />
        <path d="m3 9 6 2a2 2 0 0 1 2-2h2a2 2 0 0 1 1.99 1.81" />
        <path d="M8 17h3a1 1 0 0 0 1-1 6 6 0 0 1 6-6 1 1 0 0 0 1-1v-.75A5 5 0 0 0 17 5" />
        <circle cx="19" cy="17" r="3" />
        <circle cx="5" cy="17" r="3" />
    `,
    // bicicleta: o desenho do ícone enviado (rodas, quadro, selim e guidão)
    bicicleta: `
        <circle cx="5.5" cy="16.5" r="4.5" />
        <circle cx="18.5" cy="16.5" r="4.5" />
        <path d="M7.5 6.5H12" />
        <path d="M5.5 16.5 L10.5 7 H16.5 L18.5 16.5" />
        <path d="M10.5 7 L12 16.5 H5.5" />
        <path d="M16.5 7 L18 4.5 H20.5" />
    `,
}

// Ícone 3D (sem fundo, sem círculo) para carro, moto e bicicleta, já com a transformação de rumo.
export function iconeImagemHtml(kind: VehicleKind, size: number, transform?: string | null): string {
    const src = kind === 'carro' ? '/icones/carro-3d.png' : kind === 'moto' ? '/icones/moto-3d.png' : '/icones/bicicleta-3d.png'
    return `<img src="${src}" alt="" style="display:block;width:${size}px;height:${size}px;object-fit:contain;pointer-events:none;transition:transform .6s ease;${transform ? `transform:${transform};` : ''}" />`
}

// Só o traço do veículo (sem o círculo), pra usar de ícone dentro de outros marcadores.
export function vehicleGlyphSvg(kind: VehicleKind, color: string, size = 26): string {
    // a bicicleta é a imagem 3D (sem fundo) em vez do traço
    if (kind === 'bicicleta') return `<img src="/icones/bicicleta-3d.png" alt="" width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px;object-fit:contain;pointer-events:none;" />`
    if (kind === 'carro') return `<img src="/icones/carro-3d.png" alt="" width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px;object-fit:contain;pointer-events:none;" />`
    if (kind === 'moto') return `<img src="/icones/moto-3d.png" alt="" width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px;object-fit:contain;pointer-events:none;" />`
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PATHS[kind]}</svg>`
}

// Marcador redondo colorido com o ícone do veículo dentro, mais um rótulo
// opcional acima (ex: "Você") — igual ao padrão dos outros marcadores do mapa.
export function vehicleMarkerHtml(kind: VehicleKind, color: string, label?: string): string {
    return `
        <div style="display:flex;flex-direction:column;align-items:center;">
            ${label ? `<div style="background:${color};color:#fff;font-size:11px;font-weight:700;padding:2px 8px;border-radius:9999px;margin-bottom:4px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${label}</div>` : ''}
            <div style="width:30px;height:30px;border-radius:50%;background:${color};border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    ${PATHS[kind]}
                </svg>
            </div>
        </div>
    `
}
