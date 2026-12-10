'use client'
// Aba "Eventos" do /saldo: multiplicadores que fazem os pontos valer mais (Outdoor).
// Ainda sem resgate de verdade: os botões ficam desligados até as tarefas dos eventos e o banco estarem prontos.
import { useTheme } from '@/app/contexts/theme'

const TIPOS = [
    { id: 'lojas', label: 'Lojas' },
    { id: 'perfis', label: 'Perfis' },
    { id: 'servicos', label: 'Serviços' },
    { id: 'motoristas', label: 'Motoristas' },
]
const DURACOES = ['4 horas', '8 horas', '12 horas', '24 horas', '1 semana', '1 mês']
const MULTIPLICADORES = [2, 3, 4, 5, 6, 7, 8, 9, 10]

export default function EventosMultiplicadores() {
    const { colors } = useTheme()
    return (
        <div className="flex flex-col gap-4">
            <section className="rounded-3xl p-5 flex flex-col gap-2" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                <h3 className="font-black text-[15px]" style={{ color: colors.textPrimary }}>Seus multiplicadores</h3>
                <p className="text-[13px]" style={{ color: colors.textSecondary }}>Você ainda não tem multiplicadores resgatados. Quando resgatar um, ele fica aqui e pode ser ativado por até 1 mês.</p>
            </section>

            <section className="rounded-3xl p-5 flex flex-col gap-3" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                <div>
                    <h3 className="font-black text-[15px]" style={{ color: colors.textPrimary }}>Multiplicadores para resgatar</h3>
                    <p className="text-[12px]" style={{ color: colors.textSecondary }}>Escolha o tipo, o tempo e quantas vezes ele multiplica os seus pontos (de 2x a 10x).</p>
                </div>
                {TIPOS.map((t) => (
                    <div key={t.id} className="rounded-2xl p-4 flex flex-col gap-3" style={{ background: colors.background, border: `1px solid ${colors.border}` }}>
                        <div className="flex items-center justify-between gap-2">
                            <span className="font-black text-[14px]" style={{ color: colors.textPrimary }}>Multiplicador de {t.label.toLowerCase()}</span>
                            <span className="text-[11px] font-black px-2.5 py-1 rounded-full" style={{ background: `${colors.border}60`, color: colors.textSecondary }}>Em breve</span>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <span className="text-[11px] font-black uppercase" style={{ color: colors.textSecondary }}>Tempo</span>
                            <div className="flex flex-wrap gap-1.5">
                                {DURACOES.map((d) => (
                                    <span key={d} className="text-[12px] font-black px-3 py-1.5 rounded-full" style={{ border: `1px solid ${colors.border}`, color: colors.textPrimary }}>{d}</span>
                                ))}
                            </div>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <span className="text-[11px] font-black uppercase" style={{ color: colors.textSecondary }}>Multiplica</span>
                            <div className="flex flex-wrap gap-1.5">
                                {MULTIPLICADORES.map((x) => (
                                    <span key={x} className="text-[12px] font-black px-3 py-1.5 rounded-full" style={{ border: `1px solid ${colors.border}`, color: colors.textPrimary }}>{x}x</span>
                                ))}
                            </div>
                        </div>
                        <button type="button" disabled className="h-10 rounded-full text-[13px] font-black opacity-50 cursor-not-allowed" style={{ background: colors.border, color: colors.textSecondary }}>
                            Resgatar (em breve)
                        </button>
                    </div>
                ))}
            </section>
        </div>
    )
}
