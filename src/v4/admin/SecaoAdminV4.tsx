'use client'
// Abre a seção do Administrador da v4 pelo nome. Cada seção é um componente próprio da v4 (src/v4/admin/secoes/).
import type { ComponentType } from 'react'
import type { SecaoAdmin } from './secoes'
import { Esqueleto } from '../Esqueleto'
import AtividadeV4 from './secoes/AtividadeV4'
import StatusIuserV4 from './secoes/StatusIuserV4'
import PagamentosV4 from './secoes/PagamentosV4'
import ConcedidosV4 from './secoes/ConcedidosV4'
import FinanceiroV4 from './secoes/FinanceiroV4'
import SaquesV4 from './secoes/SaquesV4'
import PlanosV4 from './secoes/PlanosV4'
import TarifasV4 from './secoes/TarifasV4'
import EntregasV4 from './secoes/EntregasV4'
import BrindeV4 from './secoes/BrindeV4'
import CreditosV4 from './secoes/CreditosV4'
import BuzinaV4 from './secoes/BuzinaV4'
import ForumV4 from './secoes/ForumV4'
import BordasV4 from './secoes/BordasV4'
import DisputasV4 from './secoes/DisputasV4'
import DenunciasV4 from './secoes/DenunciasV4'
import WhatsAppBotV4 from './secoes/WhatsAppBotV4'
import PontuacaoV4 from './secoes/PontuacaoV4'
import HierarquiaV4 from './secoes/HierarquiaV4'
import GraduacaoV4 from './secoes/GraduacaoV4'
import ConquistasV4 from './secoes/ConquistasV4'
import UploadsV4 from './secoes/UploadsV4'
import ManualV4 from './secoes/ManualV4'

const REGISTRO: Partial<Record<SecaoAdmin, ComponentType>> = {
    atividade: AtividadeV4,
    status: StatusIuserV4,
    pagamentos: PagamentosV4,
    concedidos: ConcedidosV4,
    financeiro: FinanceiroV4,
    saques: SaquesV4,
    planos: PlanosV4,
    tarifas: TarifasV4,
    entregas: EntregasV4,
    brinde: BrindeV4,
    creditos: CreditosV4,
    avisos: BuzinaV4,
    forum: ForumV4,
    bordas: BordasV4,
    disputas: DisputasV4,
    denuncias: DenunciasV4,
    whatsapp: WhatsAppBotV4,
    pontuacao: PontuacaoV4,
    hierarquia: HierarquiaV4,
    graduacao: GraduacaoV4,
    conquistas: ConquistasV4,
    uploads: UploadsV4,
    manual: ManualV4,
}

export default function SecaoAdminV4({ secao }: { secao: SecaoAdmin }) {
    const Componente = REGISTRO[secao]
    if (!Componente) return <Esqueleto className="h-40 w-full rounded-3xl" />
    return <Componente />
}
