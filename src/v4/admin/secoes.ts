// Lista das seções do Administrador da v4 (cards em lista vertical). Cada uma abre a própria página.
import { Activity, Award, BarChart3, BookLock, CalendarClock, Car, CircleDashed, CreditCard, Flag, Gavel, Gift, Handshake, MessageCircle, PiggyBank, ShieldCheck, Trophy, Truck, UploadCloud, Wallet, Send, type LucideIcon } from 'lucide-react'

export type SecaoAdmin = 'atividade' | 'status' | 'pagamentos' | 'concedidos' | 'financeiro' | 'planos' | 'tarifas' | 'entregas' | 'brinde' | 'creditos' | 'forum' | 'avisos' | 'bordas' | 'graduacao' | 'pontuacao' | 'hierarquia' | 'whatsapp' | 'saques' | 'disputas' | 'denuncias' | 'conquistas' | 'uploads' | 'manual'

export const SECOES_ADMIN: { id: SecaoAdmin; rotulo: string; sub: string; icone: LucideIcon }[] = [
    { id: 'atividade', rotulo: 'Atividade', sub: 'Quem está no iUser agora e por onde passou', icone: Activity },
    { id: 'status', rotulo: 'iUser status', sub: 'Ranking de pontos e extrato de cada pessoa', icone: BarChart3 },
    { id: 'pagamentos', rotulo: 'Pagamentos', sub: 'Assinaturas, cobranças e planos pagos', icone: Wallet },
    { id: 'concedidos', rotulo: 'Concedidos', sub: 'Planos e acessos dados pelo administrador', icone: Handshake },
    { id: 'financeiro', rotulo: 'Financeiro', sub: 'Receitas, despesas e serviços pagos', icone: PiggyBank },
    { id: 'planos', rotulo: 'Planos', sub: 'Planos, preços e códigos', icone: CalendarClock },
    { id: 'tarifas', rotulo: 'Tarifas', sub: 'Tarifa iUser por veículo e pisos de corrida', icone: Car },
    { id: 'entregas', rotulo: 'Entregas', sub: 'Frete, raio, reajuste e regras da entrega', icone: Truck },
    { id: 'brinde', rotulo: 'Brinde', sub: 'Brinde de dias do Pré-pago', icone: Gift },
    { id: 'creditos', rotulo: 'Créditos', sub: 'Campanhas de crédito do iUser e cartões', icone: CreditCard },
    { id: 'forum', rotulo: 'Fórum', sub: 'Novidades, ideias e comentários', icone: MessageCircle },
    { id: 'avisos', rotulo: 'Buzina', sub: 'Campanhas e avisos para as pessoas', icone: Send },
    { id: 'bordas', rotulo: 'Bordas', sub: 'Molduras da foto e como se conquistam', icone: CircleDashed },
    { id: 'graduacao', rotulo: 'Graduação', sub: 'Níveis de rede e comissão', icone: Award },
    { id: 'pontuacao', rotulo: 'Pontuação', sub: 'Pesos, tarefas e Outdoor', icone: Trophy },
    { id: 'hierarquia', rotulo: 'Hierarquia', sub: 'Quem tem autoridade administrativa', icone: ShieldCheck },
    { id: 'whatsapp', rotulo: 'WhatsApp Bot', sub: 'Números e conexão do bot das lojas', icone: MessageCircle },
    { id: 'saques', rotulo: 'Saques', sub: 'Pedidos de saque por Pix', icone: Send },
    { id: 'disputas', rotulo: 'Disputas', sub: 'Entregas contestadas pelos clientes', icone: Gavel },
    { id: 'denuncias', rotulo: 'Denúncias', sub: 'Conteúdo denunciado e ocultado', icone: Flag },
    { id: 'conquistas', rotulo: 'Conquistas', sub: 'Trilhas, patentes, medalhas e temporadas', icone: Award },
    { id: 'uploads', rotulo: 'Uploads', sub: 'Espaço, limites, bloqueios e limpeza', icone: UploadCloud },
    { id: 'manual', rotulo: 'Manual', sub: 'Manual de regras do iUser (cofre)', icone: BookLock },
]
