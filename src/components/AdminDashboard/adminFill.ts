// Preenchimento de botões e destaques do Administrador. Na v4 (/homepage/administrador) o AdminDashboard marca as cores com
// `v4Solid`, e o destaque vira laranja sólido; na v3 continua o degradê de sempre.
export const ADMIN_GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

export function fillOf(c: object): string {
    return (c as { v4Solid?: boolean }).v4Solid ? '#f97316' : ADMIN_GRADIENT
}
