// src/modules/forum/guide.ts — o GUIA "Como funciona o iUser" da aba do Fórum (/forum?aba=guia).
// Só texto (sem React). Cada tópico tem um resumo, os passos e as regras que valem, e um atalho para a página do app.
// ATENÇÃO: os números (planos, taxas, mínimos) são os que estão no banco HOJE. Mudou uma regra no app → atualize aqui também
// (e nos Termos, /termos). Quem confere: scripts/test-forum.mjs (cada tópico tem título, passos e um link interno).

export interface GuideTopic {
    id: string
    icon: 'sparkles' | 'user' | 'bag' | 'store' | 'wrench' | 'car' | 'bike' | 'wallet' | 'crown' | 'play' | 'users' | 'radar' | 'gift' | 'trophy' | 'home' | 'shield' | 'scale' | 'help'
    color: string
    title: string
    summary: string
    steps?: string[]
    rules?: string[]
    link?: { label: string; path: string }
    link2?: { label: string; path: string }
}

export interface GuideGroup { title: string; topics: GuideTopic[] }

export const GUIDE: GuideGroup[] = [
    {
        title: 'Comece por aqui',
        topics: [
            {
                id: 'o-que-e', icon: 'sparkles', color: '#f97316', title: 'O que é o iUser',
                summary: 'O iUser é um aplicativo que junta, em um lugar só, o comércio, os serviços e a mobilidade do seu bairro: você compra em lojas, contrata profissionais, pede motorista ou entrega, vende o que faz e ainda conversa com quem está por perto. A diferença: quem vende não paga comissão sobre a venda e recebe o dinheiro direto do cliente, na hora.',
                rules: [
                    'O iUser não fica com o dinheiro dos pedidos: o cliente paga direto a quem vende (Pix, dinheiro ou cartão).',
                    'Quem vende paga só o plano do iUser (mensal ou por uso), nunca uma porcentagem da venda.',
                    'Funciona no navegador (iuser.com.br) e no Android. No celular dá para instalar o app na tela inicial: o aviso "Instale o app do iUser" aparece na visita; toque em "Já instalei" para ele não voltar.',
                ],
                link: { label: 'Abrir a página inicial', path: '/' },
            },
            {
                id: 'conta', icon: 'user', color: '#3b82f6', title: 'Sua conta e os modos de uso',
                summary: 'Com uma conta só você usa o iUser de jeitos diferentes. Cada jeito é um MODO: Pessoa (comprar, contratar, pedir corrida, conversar), Loja (vender e atender pedidos) e Motorista (fazer corridas e entregas). Você troca de modo no último botão da barra de baixo, que mostra o nome do modo em uso (o seu primeiro nome, a loja ou o veículo). A barra fica na cor do modo: azul para Pessoa, laranja para Loja e verde para Motorista.',
                steps: [
                    'Crie a conta com seu nome, e-mail e CPF, e aceite os Termos de Uso.',
                    'Seu perfil mostra o que você faz: com veículo aparece "Chamar", com a agenda ligada aparece a agenda com os dias e horários livres, e com serviços publicados aparecem os seus serviços (com o valor ou "a combinar"). Ponha uma capa tocando em "Pôr capa", no alto do seu perfil.',
                    'Defina o seu local no menu de modos (toque no botão de modo da barra): cada modo tem o seu. O da pessoa mostra o que tem perto de você; cada loja tem o endereço dela, que você troca em Editar loja, em Dados da loja.',
                    'Toque no último botão da barra (o seu nome, a loja ou o veículo) para trocar de modo ou abrir o painel do modo em que você está.',
                ],
                rules: [
                    'Seus dados pessoais (CPF, telefone, endereço completo) não aparecem para os outros. No seu perfil público aparece só o bairro, se você deixar.',
                    'Você só aparece no Radar se escolher "Visível no Radar".',
                    'Pausar a conta (no seu painel, seção Conta) faz tudo sumir para os outros: perfil, lojas, produtos, serviços, publicações, flashes, comentários, avaliações, seguidores e localização, inclusive por link. Você continua logado e pode despausar quando quiser. Pausada, a conta não envia arquivos.',
                    'Se o iUser desativou a sua conta, você não consegue despausar sozinho: fale com o suporte.',
                ],
                link: { label: 'Abrir meu painel', path: '/painel-perfil' },
            },
            {
                id: 'barra', icon: 'help', color: '#64748b', title: 'Como navegar no app',
                summary: 'A barra de baixo leva ao que importa: Explorar (a página inicial, com a busca), Itens (o Carrinho e tudo o que você já tem, com o histórico dos pedidos), Conversas e Eu (seus modos). No modo Loja e no modo Motorista a barra muda e mostra as ferramentas de trabalho.',
                steps: [
                    'Explorar: procure lojas, serviços, pessoas e produtos, ou use os atalhos "Preciso de" e "Quero ganhar".',
                    'Itens: tem duas partes. Carrinho, com o que você vai comprar, e Itens, com tudo o que já é seu, nas abas Tudo, Histórico, Produtos, Serviços e Digitais. No Histórico dá para repetir um pedido inteiro e marcar pedidos favoritos (estrela), que ficam no alto para pedir com um toque.',
                    'Conversas: fale com lojas, profissionais e motoristas sem passar seu telefone. No botão + ao lado da mensagem dá para escolher foto, vídeo (até 1 minuto) ou áudio gravado pelo microfone: a mídia fica em um cartão acima da caixa, com a legenda que você quiser, e só é enviada quando você toca em enviar. sua localização ao vivo (15 minutos, 1 hora ou até desligar) e, com o botão "Ver uma vez" ligado, foto, vídeo ou áudio que só abre uma vez. Toque e segure uma mensagem para responder (a resposta cita a mensagem), reagir com 👍 ❤️ 😂 😮 😢 🙏, editar (até 15 minutos depois de enviar), apagar para você ou apagar para todos (até 48 horas). Você vê ✓ quando a mensagem foi enviada e ✓✓ azul quando a outra pessoa leu, e "digitando…" aparece no topo. O ícone de lupa busca dentro da conversa.',
                    'O sininho ao lado da barra mostra os avisos. Ao lado dele, a faixa mostra em tempo real o que está acontecendo com a sua corrida ou o seu pedido, na cor do status; tocar leva ao lugar certo. Na tela de pedir motorista a corrida não se repete na faixa.',
                ],
            },
        ],
    },
    {
        title: 'Para quem compra e contrata',
        topics: [
            {
                id: 'comprar', icon: 'bag', color: '#22c55e', title: 'Comprar numa loja',
                summary: 'Entre na loja, abra o cardápio ou catálogo, coloque os itens na sacola e finalize. Você escolhe receber em casa ou retirar na loja, e como vai pagar.',
                steps: [
                    'Abra a loja (pela busca, pela home ou pelo QR da mesa) e toque em Comprar ou no catálogo.',
                    'Toque no "+" do produto, escolha os adicionais e deixe uma observação se quiser.',
                    'No carrinho, escolha entrega ou retirada, a forma de pagamento e, se tiver, o código de desconto.',
                    'Confirme. A loja aceita o pedido como está ou manda uma mensagem (por exemplo: acabou um item). Enquanto ela não aceita, você decide: pode tirar itens, mudar a quantidade ou tocar em "Está bom assim".',
                    'Depois que a loja aceita aparece o Pix: o QR é o DA LOJA e o dinheiro vai direto para ela. Toque em "Já paguei" e, se quiser, anexe o comprovante do seu banco e diga em nome de quem foi o Pix.',
                    'Acompanhe as etapas na faixa da barra: aguardando a loja, preparando, pronto, a caminho.',
                    'Na entrega, passe ao entregador o código de 4 dígitos que aparece no seu pedido. Depois, avalie a compra.',
                ],
                rules: [
                    'Os preços, o frete e o total são calculados pelo iUser, não dá para alterar no app.',
                    'Produto precisa de valor: ao criar, o preço é obrigatório, a não ser que você marque Gratuito. Produto sem valor não vai para o carrinho; quem vê tem o botão Entrar em contato.',
                    'Enquanto a loja não aceitou, você pode mudar ou cancelar o pedido. O Pix só aparece depois do aceite: ninguém paga um valor que ainda pode mudar.',
                    'Pedido pago por Pix só fica pronto depois que a loja confirma que recebeu.',
                    'Loja fechada não recebe pedido de entrega.',
                    'Não recebeu? Em até 24 horas você pode contestar a entrega no próprio pedido; o iUser analisa as provas.',
                ],
                link: { label: 'Ver lojas', path: '/lojas' },
            },
            {
                id: 'entregas-cliente', icon: 'bike', color: '#8b5cf6', title: 'Como a entrega funciona',
                summary: 'Nas lojas com o Entregador do iUser, um motorista da cidade aceita levar o seu pedido ANTES de a loja começar a preparar. Assim o pedido nunca fica pronto esperando alguém.',
                steps: [
                    'Ao confirmar, o iUser procura um entregador perto da loja.',
                    'Quando um entregador aceita, a loja recebe o pedido e começa a preparar.',
                    'Você vê quem vem, a etapa e quanto falta, e pode trocar mensagens rápidas com ele.',
                    'Se ninguém aceitar em alguns minutos, você pode trocar para retirar na loja ou cancelar.',
                ],
                rules: [
                    'O frete vai inteiro para o entregador.',
                    'O entregador só conclui a entrega com o seu código ou, se você não atender, com uma foto.',
                ],
            },
            {
                id: 'servicos', icon: 'wrench', color: '#0ea5e9', title: 'Contratar um serviço',
                summary: 'Precisa de eletricista, diarista, cabeleireiro, professor? Dá para agendar com quem já oferece o serviço ou publicar o que você precisa e receber profissionais interessados.',
                steps: [
                    'Para agendar: abra o serviço ou o perfil do profissional, escolha o dia e o horário livre e confirme.',
                    'Se a loja pedir uma entrada, pague por Pix na chave dela e toque em "Já paguei". O horário fica reservado.',
                    'Para pedir: em "Contratar serviço", diga o que precisa e onde. Profissionais se inscrevem e você escolhe um.',
                    'Depois do serviço feito, vocês dois se avaliam.',
                ],
                rules: [
                    'Ninguém fica com dois compromissos no mesmo horário: o app mostra os horários em que você já está ocupado.',
                    'Seu endereço exato só aparece para o profissional que você escolheu.',
                ],
                link: { label: 'Ver quem oferece serviço', path: '/servicos-disponiveis' },
            },
            {
                id: 'corridas', icon: 'car', color: '#f97316', title: 'Pedir motorista',
                summary: 'Peça uma corrida de carro, moto ou bicicleta. Você vê os veículos por perto com o valor fechado de cada um e escolhe.',
                steps: [
                    'Em "Pedir motorista", diga para onde vai e de onde sai. Dá para buscar o endereço, usar a sua localização ou marcar no mapa.',
                    'Escolha o veículo e a forma de pagamento e toque em "Ver carros e preços".',
                    'Cada carro mostra o valor da corrida, a nota e em quanto tempo chega. Toque no que preferir e confirme: o motorista tem 1 minuto para aceitar.',
                    'Se ele não puder ou não responder, escolha outro carro ou aumente o valor para os motoristas por perto verem.',
                    'Acompanhe a corrida no próprio cartão de status, que muda sozinho conforme o motorista avança. O botão "Abrir o mapa" leva ao mapa com o trajeto. Converse com ele pelo botão de chat ("Falar com motorista") e compartilhe a corrida pelo botão de compartilhar, lado a lado. Precisa que ele espere? Peça uma espera pelo app.',
                    'No fim, pague direto ao motorista e avalie.',
                ],
                rules: [
                    'Nenhuma corrida sai por menos de R$ 8 nem por menos de R$ 40 por hora de trabalho do motorista.',
                    'A espera custa R$ 3,00 (cobre 3 minutos) e depois R$ 0,60 por minuto, paga junto com a corrida.',
                    'Ninguém aceitou? Escolha outro carro, aumente o valor ou deixe subir sozinho: R$ 2 a cada 30 segundos, até o limite que você escolher.',
                    'A lista mostra os motoristas com veículo cadastrado na região: primeiro quem está com o app aberto. Os outros recebem a chamada por um aviso no celular e podem demorar ou não responder.',
                    'Depois que o motorista aceita, o valor fica fechado para o trajeto. Só aumenta se você pedir uma espera ou parada durante a corrida.',
                    'O nome e a placa do motorista só aparecem depois que ele aceita.',
                    'Com a corrida em andamento, um botão colorido flutuante fica à vista em todas as telas: arraste para o canto que preferir e toque para voltar à corrida. A cor muda com a etapa (rosa = motorista aceito).',
                ],
                link: { label: 'Pedir motorista', path: '/pedir-motorista' },
            },
        ],
    },
    {
        title: 'Para quem vende e trabalha',
        topics: [
            {
                id: 'loja', icon: 'store', color: '#f97316', title: 'Ter uma loja no iUser',
                summary: 'Qualquer pessoa pode abrir uma loja: restaurante, mercadinho, salão, artista, editora. A loja tem catálogo, pedidos, agenda, painel do dia e divulgação.',
                steps: [
                    'Toque em "Criar minha loja", dê o nome, escolha o modelo (produtos, atendimento, os dois, ou loja de criador) e a categoria.',
                    'Em Editar loja, preencha: logo, descrição, horários, chave Pix, como entrega, e "Quem vende" (nome e CPF/CNPJ, pedido pela lei).',
                    'Cadastre produtos e serviços. Ao tocar em "Vender produto", o iUser pergunta em qual loja ele vai (ou se é uma loja nova). Dá para montar combos com desconto em Promoções.',
                    'No Painel, acompanhe os pedidos: aceitar, preparar, pronto. Confirme os Pix que chegarem.',
                    'Imprima o QR do cardápio para as mesas e o balcão em "QR na mesa".',
                    'Em "Quem visitou" no Painel você vê quem passou pela loja, os produtos e os flashes, de onde chegou cada visita (flash, catálogo, link direto, busca, radar, social) e quem colocou produto na sacola.',
                ],
                rules: [
                    'Cada pessoa pode ter até 3 lojas sem pagar. A partir da 4ª, cada loja custa R$ 50.',
                    'Loja privada: em Editar loja → Quem pode ver a loja. Ela some das listas e da busca; quem abre o link só pode pedir para ser cliente, e você aceita ou recusa. Quem já comprou ou agendou é aprovado sozinho.',
                    'O cliente paga direto a você; o iUser não segura nem repassa o dinheiro dos pedidos.',
                    'Quem vende remédio, bebida alcoólica, gás ou tabaco precisa declarar que tem as licenças.',
                    'Missões diárias e o cadastro completo dão pontos que sobem a loja no Outdoor e mudam a moldura do logo.',
                ],
                link: { label: 'Criar minha loja', path: '/criar-loja' },
            },
            {
                id: 'motorista', icon: 'car', color: '#16a34a', title: 'Ser motorista ou entregador',
                summary: 'Com carro, moto ou bicicleta você faz corridas e entregas das lojas, escolhe quais aceitar e define a sua tarifa.',
                steps: [
                    'No Canal do Motorista, aba Meu cadastro: cadastre o veículo, a selfie, a sua chave Pix (obrigatória: é por ela que você recebe) e a tarifa, e aceite a declaração do motorista.',
                    'A aba Painel mostra se você está online, o que está acontecendo agora e os seus ganhos; a aba Corridas e entregas mostra tudo o que está aberto para você.',
                    'Fique online. As corridas e entregas perto de você aparecem com o valor e quanto rendem por hora.',
                    'Nas corridas, mande até 3 valores; nas entregas, aceite pelo frete mostrado.',
                    'Cada pedido tem a sua cor: laranja = passageiro, verde = entrega de loja, azul = objeto, roxo = animal. Antes de você ser escolhido aparece só "Passageiro" (com a nota) ou o nome da loja; o nome de quem pediu aparece depois.',
                    'Na entrega: vá à loja, pegue o pedido com o código da loja, leve ao cliente e confirme com o código dele.',
                    'Veja quanto ganhou hoje, na semana e no mês na própria página de Entregas (seção Seus ganhos).',
                    'Divulgue: no alto do Painel do Canal do Motorista, "Compartilhar" manda o link da página do seu veículo (iuser.com.br/<seu @>-<modelo do carro>), por onde as pessoas chamam você. Ela é diferente do seu perfil pessoal.',
                ],
                rules: [
                    'Você precisa da CNH com atividade remunerada (EAR) e dos documentos do veículo.',
                    'Entregador novo começa só com pedidos pagos por Pix; o dinheiro vivo e a maquininha são liberados com o tempo e boas avaliações.',
                    'O dinheiro recebido na porta é da loja: você fica com o frete e repassa o resto. Repasse atrasado trava novas entregas.',
                    'Desistir de muitas entregas aceitas pausa as suas entregas por 24 horas.',
                    'Chamando um motorista pelo link dele você pode pôr até 2 paradas entre a partida e a chegada. Com a corrida em andamento, toque em "Solicitar parada": o motorista aprova e o tempo parado é somado. A corrida é paga só no fim.',
                    'Uma corrida por vez: com uma corrida em andamento você não aceita outra. Entregas de loja podem ser juntadas, mas não durante uma corrida de passageiro.',
                    'Pedido esquecido some da lista: corrida com mais de 3 horas e entrega com mais de 90 minutos (a agendada vale até a hora marcada).',
                ],
                link: { label: 'Abrir o Canal do Motorista', path: '/canal-do-motorista' },
            },
            {
                id: 'servico-oferecer', icon: 'wrench', color: '#0ea5e9', title: 'Oferecer serviços',
                summary: 'Profissionais publicam os serviços no perfil ou na loja, ligam a agenda e recebem pedidos de quem precisa.',
                steps: [
                    'Em "Publicar serviço", descreva o que faz e onde atende.',
                    'Ligue a agenda e defina os horários. Na loja, dá para pedir uma entrada por Pix.',
                    'Em "Fazer serviços", veja o que as pessoas estão pedindo e se inscreva.',
                    'Aceite ou recuse os agendamentos, marque "Serviço feito" e avalie o cliente.',
                ],
                link: { label: 'Publicar serviço', path: '/meus-servicos' },
            },
            {
                id: 'planos', icon: 'wallet', color: '#eab308', title: 'Planos: quanto o iUser cobra',
                summary: 'O iUser não cobra comissão sobre as vendas. Quem vende ou trabalha escolhe um dos dois planos.',
                rules: [
                    'Pré-pago: R$ 100 por mês, sem nenhuma taxa por venda, pedido ou corrida.',
                    'Pós-pago: sem mensalidade. Cada corrida, venda, pedido, serviço aceito, agendamento ou ativação de agenda soma R$ 0,50 na sua conta. Cadastrar produto, publicar e publicar serviço não tem custo.',
                    'Ao chegar a R$ 100 na conta, você paga por Pix e o Pós-pago renova automaticamente. Enquanto não pagar, as vendas ficam pausadas.',
                    'Quem assina o Pré-pago com dívida de até R$ 60 no Pós-pago não paga essa dívida. Acima de R$ 60, é preciso pagar por Pix antes de assinar.',
                    'No Pós-pago, se a conta passar de R$ 100 sem pagar, as ferramentas de venda pausam até quitar.',
                    'Comprar, contratar e pedir corrida como cliente não tem custo do iUser.',
                ],
                link: { label: 'Ver os planos', path: '/planos' },
            },
        ],
    },
    {
        title: 'Conteúdo, comunidade e vantagens',
        topics: [
            {
                id: 'digital', icon: 'play', color: '#8b5cf6', title: 'Cursos, músicas, livros e programas',
                summary: 'Lojas vendem (ou dão de graça) conteúdo digital: cursos em vídeo, aulas, músicas e álbuns, audiolivros, podcasts, e-books e programas para baixar.',
                steps: [
                    'Encontre em "Conteúdos digitais" na home ou na aba Digitais da loja. Muitos têm prévia.',
                    'Pague o pedido; a loja libera o acesso. Os grátis você pega com um toque.',
                    'Assista, ouça ou leia em Itens → Digitais. A música continua tocando enquanto você usa o app.',
                    'Gostou do artista? Assine o clube dele ou mande um apoio.',
                ],
                rules: ['Quem publica declara que é dono da obra ou tem licença. Cópia de conteúdo alheio é retirada do ar.'],
                link: { label: 'Ver conteúdos digitais', path: '/digitais' },
            },
            {
                id: 'social', icon: 'users', color: '#ec4899', title: 'Social, Flash e Comunidades',
                summary: 'O iUser também é para conhecer gente do seu bairro: publique flashes (fotos, vídeos e textos curtos), siga perfis, entre em comunidades e converse.',
                steps: [
                    'Em Social, veja os flashes, as publicações e as pessoas em destaque.',
                    'Toque no "+" do Flash e a câmera abre na hora: toque para tirar foto, segure para gravar vídeo (até 1 minuto), escolha da galeria ou poste só texto ("Aa"). Na própria câmera dá para pôr uma menção, uma música (de um produto digital de música ou álbum) ou o local (só a rua e o bairro). Antes de postar dá para pôr mais figurinhas (lojas, produtos, horário, texto) e escrever a legenda.',
                    'No alto do Flash, escolha o filtro: Para você, Seguindo, Me seguem, Perto de mim, Novos por aqui, Em alta, Serviços, Lojas ou Publicações. Cada seção do Social tem "No Flash", que já abre filtrado.',
                    'Em cada flash dá para Contratar quem oferece serviço, Ver loja, Chamar o motorista e "Enviar" para alguém numa conversa.',
                    'As publicações de pessoas e de lojas são flashes: tocar numa publicação abre o flash dela, com curtidas e comentários no mesmo lugar (em Social, no perfil e na loja).',
                    'O Flash passa por todo o iUser, um por vez: quem acabou de entrar, lojas criadas, produtos adicionados, agendas abertas, publicações, promoções, novidades das lojas e pessoas que você segue, conteúdos digitais e o que está perto de você. Não repete a mesma pessoa, loja ou publicação até ter visto tudo; depois recomeça.',
                    'Em cada pessoa do Flash dá para Conversar: escolha "O que falam de mim" (o recado aparece no perfil dela) ou "Conversa privada" (só se ela deixou o chat aberto). Em "Vistos recentemente" (relógio no alto) você vê o que já passou por você.',
                    'Quando sai um flash novo, você recebe um aviso no celular. Para desligar, abra "Vistos recentemente" e desligue "Avisar quando sair um flash novo". Cada pessoa posta no máximo um aviso por hora.',
                    'O Flash também conta a história do iUser: quando alguém entra (botão "Contar que entrei" no seu perfil), uma loja abre, um produto ou serviço vai ao ar, uma publicação ou um veículo é cadastrado, uma venda ou um serviço é feito. A cada 5 flashes aparece uma história.',
                    'Agendamento numa loja só vira história se a loja deixar os agendamentos públicos. Agendamento com uma pessoa: ela decide se mostra, tira do público ou decide depois. Quem publicou a história pode esconder de todos ou apagar.',
                    'Entre numa comunidade para conversar sobre um assunto ou um lugar.',
                    'Ganhe pontos ao convidar, publicar e receber seguidores: os perfis com mais pontos aparecem no Outdoor iUser.',
                    'Pontos só valem por atividade real: se uma compra é estornada, uma avaliação ou publicação é apagada (ou ocultada pela moderação) ou você deixa de seguir alguém, os pontos daquilo saem.',
                    'Em Convidados → Pontuação você vê "Suas trilhas": Comunidade, Comerciante, Motorista, Prestador e Recrutador. Cada coisa que você faz sobe a trilha certa (vender sobe Comerciante, concluir corridas e entregas sobe Motorista, concluir serviços sobe Prestador).',
                    'Cada trilha tem patentes: Bronze, Prata, Ouro, Platina e Diamante, conforme o XP dela. Na trilha Recrutador a patente é a sua graduação, que sobe pelo XP do Recrutador (200 XP por indicado ativo que faz uma atividade real).',
                    'Conquistas aparecem no seu perfil: medalhas (primeira compra, primeira venda, primeira corrida...), títulos e placas. Você escolhe qual título mostrar. As conquistas são permanentes.',
                    'Ranking da temporada: em Convidados → Pontuação você vê o top 10 de cada trilha e a sua posição. A temporada dura 30 dias e o ranking começa de novo; o XP, as patentes e as conquistas continuam os mesmos.',
                    'Recompensas: em Convidados → Pontuação você vê o seu crédito promocional e o que pode resgatar. O crédito é só para usar no iUser; não é dinheiro e não sai. Brindes físicos são entregues pela equipe.',
                    'Cada Outdoor mostra os 20 primeiros; "Ver mais" abre a lista com todos. Em "Como pontua" dá para comprar pacotes de pontos, que somam e nunca vencem.',
                ],
                link: { label: 'Abrir o Social', path: '/social' },
            },
            {
                id: 'radar', icon: 'radar', color: '#14b8a6', title: 'Radar: ver o que tem perto',
                summary: 'O Radar mostra no mapa as lojas, serviços, produtos, pessoas, imóveis e motoristas ao seu redor.',
                rules: ['As posições de pessoas e motoristas são aproximadas (nunca o endereço exato).',
                        'Se você está longe de tudo e nada aparece perto, o Radar se afasta sozinho até mostrar você e o que há na sua região.',
                        'A borda da sua foto no Radar diz se você aparece para os outros: verde = visível, vermelho = não. Para mudar, toque na sua foto.',
                        'A lista do alto mostra a colocação de cada um pelo filtro escolhido (Outdoor, mais vistos, mais vendidos...).',
                        'Estou aqui: se você deixou o navegador usar a localização e chega perto de uma loja do iUser, o app pergunta se você está lá. Dizendo sim, você aparece na página da loja por 3 horas (só nome e foto; a sua posição não é guardada). Para sair antes, toque em "Saí daqui" na página da loja.'],
                link: { label: 'Abrir o Radar', path: '/radar' },
            },
            {
                id: 'imoveis', icon: 'home', color: '#16a34a', title: 'Imóveis para alugar',
                summary: 'Anuncie ou encontre casas, apartamentos, quartos, salas e chácaras, para alugar por mês ou por temporada, e marque a visita pelo app.',
                rules: ['O endereço completo só aparece para quem tem visita confirmada. O iUser não recebe nem repassa o aluguel.'],
                link: { label: 'Buscar imóvel', path: '/imoveis' },
            },
            {
                id: 'convidados', icon: 'gift', color: '#7c3aed', title: 'Convidar e ganhar',
                summary: 'Convide pessoas com o seu link. Quando elas pagam um plano, você ganha uma comissão, que cresce com a sua graduação (Bronze, Prata, Ouro, Diamante...).',
                steps: [
                    'Abra "Indicar e ganhar" e compartilhe o seu link (ou mostre o QR).',
                    'Acompanhe sua rede, o saldo e peça o saque por Pix.',
                    'Ganhou um cartão de desconto do iUser? Escaneie o QR dele: o desconto já fica guardado para o seu pedido.',
                ],
                rules: [
                    'Os pontos do convite contam quando a pessoa convidada faz a 1ª compra paga, corrida ou serviço concluído com outra pessoa (não com você).',
                    'Convite de conta criada no mesmo aparelho que o seu não conta pontos.',
                    'Cada aparelho pode criar uma conta no iUser. Se já existe uma conta criada no aparelho, entre nela.',
                    'Os ganhos por indicação têm limite por dia e por mês, por pessoa. Os valores aparecem no card "Ganhe indicando" em Comissões. O limite protege a plataforma contra golpes.',
                ],
                link: { label: 'Abrir Saldo iUser', path: '/saldo' },
            },
            {
                id: 'missoes', icon: 'trophy', color: '#f97316', title: 'Missões e XP por trilha',
                summary: 'Missões são desafios que dão XP na sua trilha (Comunidade, Comerciante, Motorista, Prestador ou Recrutador). Você as cumpre usando o iUser normalmente.',
                steps: [
                    'Abra "Minhas missões" em Minha pontuação (ou entre em /missoes).',
                    'Veja o progresso de cada missão e quando ela reinicia (uma vez, diária, semanal ou mensal).',
                    'Cumpriu? O XP entra na sua trilha e a missão fica marcada como concluída.',
                ],
                rules: [
                    'Missões que se repetem somam no máximo 300 XP por trilha por dia.',
                    'Uma missão concluída continua concluída, mesmo se a compra ou a corrida for estornada.',
                    'Cumprir uma missão não muda os seus pontos da pessoa, só o XP da trilha.',
                ],
                link: { label: 'Abrir Missões', path: '/missoes' },
            },
        ],
    },
    {
        title: 'Regras, segurança e termos',
        topics: [
            {
                id: 'regras', icon: 'scale', color: '#ef4444', title: 'Regras de convivência',
                summary: 'O iUser é de todo mundo. Estas regras valem em perfis, lojas, flashes, comentários, comunidades e conversas.',
                rules: [
                    'Proibido: assédio, ameaça, discurso de ódio, conteúdo sexual explícito, golpe, spam e informação falsa.',
                    'Proibido divulgar dados pessoais de outras pessoas e manipular avaliações, votos, pontos ou visitas.',
                    'Venda só o que é legal e que você pode vender; produtos controlados exigem licença.',
                    'Combine e pague sempre pelo que está no app: assim você tem o registro se algo der errado.',
                    'Quem quebra as regras pode ter o conteúdo ocultado e a conta suspensa ou encerrada.',
                ],
            },
            {
                id: 'seguranca', icon: 'shield', color: '#0ea5e9', title: 'Segurança e denúncias',
                summary: 'Viu algo errado? Toque em "Denunciar". Conteúdo denunciado por várias pessoas é ocultado até a análise do iUser; lojas e perfis são analisados pela equipe.',
                rules: [
                    'O iUser nunca pede sua senha por mensagem.',
                    'Pague o pedido só na chave Pix que aparece no app (a da própria loja).',
                    'Na entrega, só passe o código de 4 dígitos quando receber o pedido.',
                    'Encontrou uma falha de segurança? Avise pelo e-mail que está nos Termos.',
                ],
            },
            {
                id: 'termos', icon: 'scale', color: '#64748b', title: 'Termos de Uso e Privacidade',
                summary: 'Os textos completos explicam quem é responsável por cada coisa, os seus direitos (inclusive de consumidor) e como cuidamos dos seus dados, conforme a LGPD.',
                rules: [
                    'Termos de Uso: o que é o iUser, quem pode usar, pagamentos, planos, responsabilidades e regras.',
                    'Política de Privacidade: o que coletamos, para quê, com quem compartilhamos e como pedir a exclusão dos seus dados.',
                ],
                link: { label: 'Termos de Uso', path: '/termos' },
                link2: { label: 'Política de Privacidade', path: '/privacidade' },
            },
        ],
    },
]

export const GUIDE_TOPICS: GuideTopic[] = GUIDE.flatMap((g) => g.topics)
