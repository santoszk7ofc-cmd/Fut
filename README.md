# FUTEBOL 2D ONLINE — atualização

Jogo de futebol 2D para navegador, com salas online, partidas contra BOT e controles para celular/computador.

## Arquivos
- `server.js` — servidor, salas, física da bola, BOT, painel e interface do jogo.
- `package.json` — dependências e comando de inicialização.
- `render.yaml` — configuração de publicação no Render.
- `README.md` — este guia.

## Rodar localmente
1. Instale Node.js 18 ou superior.
2. Abra um terminal nesta pasta.
3. Execute `npm install`.
4. Execute `npm start`.
5. Abra `http://localhost:3000`.

## Publicar no Render
1. Envie estes quatro arquivos para o mesmo repositório GitHub já conectado ao Render.
2. Substitua o conteúdo antigo pelos arquivos desta versão, mantendo os mesmos nomes.
3. O Render detectará o commit e iniciará um novo deploy.
4. Aguarde o status `Live` e abra o endereço do jogo.

Também é possível usar **New + → Blueprint** com este `render.yaml` ao criar o serviço pela primeira vez. Para atualizar um serviço existente, não crie outro serviço: atualize os arquivos no repositório já conectado.

## Controles
- Celular: arraste o analógico virtual e toque em `CHUTAR` quando estiver perto da bola.
- Computador: WASD ou setas para andar; espaço para chutar.

## Painel secreto
O pequeno ponto no canto inferior direito aparece dentro da partida. O painel só autentica o criador da sala.

- Usuário padrão: `jose`
- Senha padrão: `67`

Para alterar as credenciais no Render, crie as variáveis de ambiente `ADMIN_NAME` e `ADMIN_PASSWORD` no serviço.

O painel contém 14 ferramentas de brincadeira: gol azul, gol vermelho, turbo, chute potente, bola lenta, bola gigante, congelar jogadores, ímã da bola, chamar BOT, trocar times, centralizar bola, acelerar ritmo, limpar efeitos e reiniciar placar.

## Observações
- Salas e partidas ficam em memória; reiniciar o servidor encerra as salas atuais.
- O projeto é um protótipo para diversão, não um serviço competitivo com persistência ou proteção anti-trapaça avançada.
