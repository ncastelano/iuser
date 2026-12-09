// components/credit/creditMissions.ts — o que cada missão de crédito é (texto, destino e grupo) e a escolha diária.
// O VALOR e a existência de cada missão vêm sempre do banco (get_credit_program). Aqui só se descreve o COMO e o destino.
// Usado pela lista de missões (/comissoes) e pelas missões diárias do painel do perfil.

export type Info = { group: 'convidar' | 'loja' | 'cadastro'; how: string; href: string; cta: string; unit: string; titulo?: string; missions?: { text: string; href: string }[] }

// Texto e destino de cada regra. O valor e a existência vêm do banco; uma regra nova sem linha aqui não aparece.
export const INFO: Record<string, Info> = {
    cliente_trazido: { group: 'convidar', titulo: 'Venda um plano', how: '', href: '#meu-link', cta: 'Pegar meu link', unit: 'por cliente' },
    pessoa_indicada: {
        group: 'convidar', how: 'Quando a pessoa que você convidou completa o cadastro, faz a 1ª compra ou corrida e cumpre 2 destas missões:', href: '#meu-link', cta: 'Mandar convite', unit: 'por pessoa',
        missions: [
            { text: 'Completar o perfil (descrição)', href: '/painel-perfil' },
            { text: 'Seguir 3 perfis ou lojas', href: '/social' },
            { text: 'Avaliar uma compra ou serviço', href: '/atividade?aba=pedidos' },
            { text: 'Publicar um Flash', href: '/flash?novo=1' },
        ],
    },
    motorista_indicado: { group: 'convidar', how: 'Quando a pessoa que você convidou conclui uma corrida com o veículo cadastrado (selfie, foto do carro e Pix).', href: '/painel-motorista?aba=veiculo', cta: 'Cadastrar veículo', unit: 'por motorista' },
    servico_indicado: { group: 'convidar', how: 'Quando a pessoa que você convidou recebe a primeira contratação paga de um serviço dela.', href: '/meus-servicos', cta: 'Publicar serviço', unit: 'por pessoa' },
    loja_indicada: { group: 'convidar', how: 'Quando o dono que você convidou completa o cadastro da loja e faz a primeira venda.', href: '#meu-link', cta: 'Mandar convite', unit: 'por loja' },
    cadastro_loja: { group: 'loja', how: 'Quando a loja tem todas as etapas do cadastro feitas: logo, descrição, horário, produto, Pix e entrega.', href: '/criar-loja', cta: 'Completar cadastro', unit: 'uma vez' },
    loja_primeira_venda: { group: 'loja', how: 'Na primeira venda que a loja faz pelo iUser.', href: '/criar-loja', cta: 'Vender na minha loja', unit: 'uma vez' },
    marco_vendas_10: { group: 'loja', how: 'Ao chegar a 10 pedidos pagos na loja.', href: '/criar-loja', cta: 'Vender na minha loja', unit: 'marco' },
    marco_vendas_50: { group: 'loja', how: 'Ao chegar a 50 pedidos pagos na loja.', href: '/criar-loja', cta: 'Vender na minha loja', unit: 'marco' },
    marco_vendas_100: { group: 'loja', how: 'Ao chegar a 100 pedidos pagos na loja.', href: '/criar-loja', cta: 'Vender na minha loja', unit: 'marco' },
    cadastro_motorista: { group: 'cadastro', how: 'Quando o cadastro de motorista está completo: selfie, foto do carro e chave Pix.', href: '/painel-motorista?aba=veiculo', cta: 'Cadastrar veículo', unit: 'uma vez' },
}

// Cada grupo é uma seção separada (não se mistura com os outros). A ordem é esta.
export type Grupo = Info['group']
export const GRUPOS: Grupo[] = ['convidar', 'loja', 'cadastro']
export const GROUP_TITLE: Record<Grupo, string> = {
    convidar: 'Convidando pessoas',
    loja: 'Sua loja',
    cadastro: 'Seu cadastro',
}
export const GROUP_TEXT: Record<Grupo, string> = {
    convidar: 'Quem você traz e que assina um plano ou faz uma compra',
    loja: 'Cadastro, primeira venda e marcos de vendas da sua loja',
    cadastro: 'Seu cadastro de motorista com o veículo pronto',
}


// ---- Missões diárias (painel do perfil) ----
// Os dois planos (Pré e Pós) aparecem sempre. Mais 3 missões sorteadas entre as demais do banco.
// O sorteio é por DIA (mesmo resultado para a mesma pessoa em qualquer aparelho) e a ordem da lista também muda por dia.
export const PLANOS_DIARIOS = ['pre', 'pos'] as const

function gerador(semente: number): () => number {
    let a = (semente * 2654435761) >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

function embaralhar<T>(lista: T[], r: () => number): T[] {
    const copia = [...lista]
    for (let i = copia.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [copia[i], copia[j]] = [copia[j], copia[i]]
    }
    return copia
}

// Quantas missões rotativas aparecem no cartão, além dos 2 planos. 6 + 2 = 8 (4 linhas de 2, sem espaço vazio).
export const MISSOES_ROTATIVAS = 6

// Entrega os códigos do dia: 'pre', 'pos' e MISSOES_ROTATIVAS códigos de regra, em ordem embaralhada.
// codes = códigos de regra disponíveis no banco (cliente_trazido fica de fora: já é o card de planos).
// As rotativas trocam todo dia: o sorteio pega um conjunto diferente de todas as missões da página de Comissões.
export function missoesDiarias(codes: string[], dia: number, quantas = MISSOES_ROTATIVAS): string[] {
    const elegiveis = codes.filter((c) => INFO[c] && c !== 'cliente_trazido')
    const sorteadas = embaralhar(elegiveis, gerador(dia * 97 + 11)).slice(0, quantas)
    return embaralhar<string>([...PLANOS_DIARIOS, ...sorteadas], gerador(dia * 131 + 7))
}
