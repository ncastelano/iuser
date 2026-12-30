// src/lib/rideChatQuickReplies.ts
//
// Respostas rápidas do motorista no chat da corrida (RideChat) — usadas tanto
// em /aceitar-corridas quanto no dialog de chat aberto direto da homepage
// (Canal do Motorista), pra não duplicar a lista nos dois lugares.
// as do passageiro (pedir motorista)
export const PASSENGER_CHAT_QUICK_REPLIES = ['Já estou descendo', 'Estou na portaria', 'Só um minuto, por favor', 'Onde você está?', 'Pode levar o troco?']

export const DRIVER_CHAT_QUICK_REPLIES = [
    'Obrigado por aceitar a corrida, estou a caminho',
    'Já estou chegando',
    'Cheguei no local',
    'Só um minuto, por favor',
    'Não encontrei o endereço, pode me ajudar?',
]
