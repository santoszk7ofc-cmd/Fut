# Futebol 2D Online

Jogo simples de futebol 2D para navegador, com salas por código, dois jogadores, modo contra BOT e painel de brincadeira para o administrador da sala.

## Arquivos
- `server.js`: servidor e jogo completo (interface incluída no mesmo arquivo).
- `package.json`: dependências e comando de inicialização.
- `render.yaml`: configuração de deploy no Render.

## Rodar no computador
1. Instale Node.js 18 ou superior.
2. Abra um terminal nesta pasta.
3. Execute `npm install`.
4. Execute `npm start`.
5. Abra `http://localhost:3000`.

## Publicar no Render
1. Envie os três arquivos e este README para um repositório GitHub.
2. No Render, escolha **New + → Blueprint** e conecte o repositório.
3. Confirme a criação do serviço. O `render.yaml` já define instalação e inicialização.
4. Quando o deploy terminar, abra a URL gerada pelo Render.

Se preferir criar como **Web Service**, use Build Command `npm install` e Start Command `npm start`.

## Painel secreto
Toque no pontinho quase invisível no canto inferior direito. Acesso inicial: usuário `jose`, senha `67`. O painel só autentica o criador da sala e oferece ações de brincadeira visíveis para os participantes.

Para trocar as credenciais no Render, crie as variáveis de ambiente `ADMIN_NAME` e `ADMIN_PASSWORD`. Não use a senha de demonstração em um projeto público.

## Observações
- O jogo é um protótipo: as salas e partidas ficam na memória do servidor e podem ser apagadas quando o serviço reiniciar.
- O plano gratuito do Render pode suspender o serviço quando fica sem uso; a primeira abertura depois disso pode demorar.
- O modo BOT funciona na mesma sala e não exige outro jogador.
