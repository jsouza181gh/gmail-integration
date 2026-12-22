# Relevantes por urgência, saudação com contexto e "como te chamar" — design

Aprovado por João em 2026-12-22. Visual: arquivo Figma "Crivo", página "Mudanças": desktop `93:27749`, celular `95:33811`, estados `94:29413`, Conta `94:29462`, onboarding `94:31119`.

## Por quê

Relevante = importante que ainda não vi, ou prazo que está para vencer ou venceu há pouco. O que já vi, já fiz ou passou há muito tempo não é relevante. Hoje a lista mostra tudo para sempre, e a saudação não cita nada de real nem o nome.

## Lista

Três blocos; bloco vazio some. Sem filtros, sem textos explicativos, sem "prazos próximos" no resumo do topo.

| Bloco | Entra | Sai |
|---|---|---|
| **Prazos próximos** | vence em até 3 dias, ou venceu há até 7 | **Feito**, ou mais de 7 dias vencido. Abrir não tira |
| **Ainda não vistos** | relevante, sem prazo, não aberto | aberto no Crivo, lido no Gmail, ou **Já vi** |
| **Mais para frente** | prazo além de 3 dias; recolhido, mostra só o próximo | **Feito** |

- **Lembrar depois** (todos os itens): some e volta no dia escolhido. Opções: Amanhã de manhã, Segunda-feira, Um dia antes do prazo, Escolher data.
- Toda ação mostra aviso com **Desfazer** por 5 s.
- "Hoje" é o dia em Brasília.

## Saudação

- Na hora: "Bom dia, João!" (período + nome), sem IA. Sem nome: "Bom dia!".
- A IA recebe os e-mails dos blocos (remetente, assunto, prazo), não só contagens, e escreve uma ou duas frases sem repetir a saudação.
- Enquanto ela pensa, nada extra aparece. Resposta chega inteira e o texto entra digitado, com o pipe laranja; terminou, o pipe some. Não depende de streaming.
- IA falhou ou inventou número: frase pronta com os mesmos dados, mesma animação.
- Desktop: data no canto superior direito. Celular: sem data.

## Topo do celular

Barra única arredondada (52 px): símbolo C à esquerda, lupa à direita. A lupa abre a Caixa com o cursor na busca. Saudação em uma linha, 32 px, peso leve, 18 px abaixo da barra.

## Nome

- Conta: cartão "Como te chamar", campo + Salvar.
- Onboarding: etapa "Seu nome" logo após o Gmail ("Como devo te chamar?" + Continuar), preenchida com o nome da conta Google. Total vai de 5 para 6 etapas.
- Quem já usa não refaz o onboarding: vale o nome do Gmail até trocar em Conta. Campo vazio volta para o nome do Gmail.

## Decisões minhas (não vieram do João)

- "Ainda não vistos" só considera e-mails recebidos nos últimos 30 dias.
- Na estreia, e-mails recebidos há mais de 7 dias contam como vistos; sem isso, o bloco nasceria lotado.
- Item adiado volta mesmo fora das janelas acima (o pedido explícito vale mais); depois segue a regra dos 7 dias a partir da data do lembrete.
- Bloco com mais de 10 itens pagina, como as outras listas.
- E-mail marcado como lido no Gmail por ação do próprio agente também conta como visto.
- Abrir no Crivo não marca como lido no Gmail.
- Nome com até 40 caracteres.

## Fora do escopo

Marcar no Gmail o que foi Feito; notificação do lembrete; detectar pagamento sozinho.
