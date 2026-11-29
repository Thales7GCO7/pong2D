# Pong 2D Multiplayer

Um jogo Pong clássico multiplayer projetado para ser jogado em rede local através do navegador. O projeto utiliza a arquitetura de **Servidor Autoritário**, onde a física e o game loop rodam no backend, garantindo sincronização persistente entre os clientes.

## Tecnologias Utilizadas

- **Backend:** Node.js, Express
- **Comunicação em Tempo Real:** Socket.IO (WebSockets)
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (Canvas API)

## Como Instalar e Executar

1. Certifique-se de ter o [Node.js](https://nodejs.org/) instalado.
2. Clone o repositório ou extraia os arquivos do projeto.
3. Abra o terminal na pasta do projeto e instale as dependências:
   ```bash
   npm install
   ```

## Iniciar o Servidor

1. Execute no terminal: `node server.js`. Uma mensagem no terminal irá informar que o servidor estará executando no mesmo computador, acesse: `http://localhost:3000`.

## Como Acessar de Outro Dispositivo (Rede Local)

1. Testar em múltiplos dispositivos (ex: computador e celular), ambos jogadores precisam estar na mesma rede Wi-Fi.
2. Descubra o IP local do computador que está rodando o servidor:
   - **2.1.** Windows: Abra o CMD e digite `ipconfig` (procure por Endereço IPv4).
   - **2.2.** Linux/Mac: Abra o terminal e digite `ip a` ou `ifconfig`.
3. No outro dispositivo, abra o navegador e acesse: `http://SEU_IP_LOCAL:3000` (`http://192.168.15.83:3000`)
4. Digite o mesmo nome de sala nos dois dispositivos para iniciar a partida.

## Evidências de Execução e Testes em Rede Local

- **Console do Servidor (`Log_Terminal.png`):**
  ![Console do servidor](photos/Log_Terminal.png)
- **Lobby Inicial (`Screen_Lobby.png`):**
  ![Lobby Inicial](photos/Screen_Lobby.png)
- **Lobby com Sala1 (0/2 jogadores) (`Screen_Lobby_Sala1_0_Players.png`):**
  ![Lobby Sala1 0/2](photos/Screen_Lobby_Sala1_0_Players.png)
- **Lobby com Sala1 (1/2 jogador) (`Screen_Lobby_Sala1_1_Players.png`):**
  ![Lobby Sala1 1/2](photos/Screen_Lobby_Sala1_1_Players.png)
- **Partida no Celular Android como Jogador 1 (`Screen_Phone_Game_Player_1_Sala1_2.png`):**
  ![Celular Android Jogador 1](photos/Screen_Phone_Game_Player_1_Sala1_2.png)
- **Celular Android Aguardando Oponente (`Screen_Phone_Game_Player_1_Sala1_3.png`):**
  ![Celular Android Aguardando Oponente](photos/Screen_Phone_Game_Player_1_Sala1_3.png)
- **Desconexão do Jogador 2 Vista no Celular Android (`Screen_Phone_Game_Player_1_Sala1_1.png`):**
  ![Desconexão do Jogador 2 no Celular](photos/Screen_Phone_Game_Player_1_Sala1_1.png)
- **Notificação de Desconexão do Jogador 2 no Celular Android (`Screen_Phone_Game_Player_1_Sala1_4.png`):**
  ![Notificação de Desconexão no Celular](photos/Screen_Phone_Game_Player_1_Sala1_4.png)
- **Visão da Partida e Desconexão do Jogador 1 (`Screen_Game_Player_1.png`):**
  ![Visão da Partida e Desconexão](photos/Screen_Game_Player_1.png)
- **Terceiro Cliente Conectado como Espectador (`Screen_Game_Viewer.png`):**
  ![Cliente Espectador](photos/Screen_Game_Viewer.png)

## Desenvolvedor

Thales Giunta de Castro Oliveira