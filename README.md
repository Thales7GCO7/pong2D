**Pong 2D Multiplayer**

Um jogo Pong clássico multiplayer projetado para ser jogado em rede local através do navegador. O projeto utiliza a arquitetura de Servidor Autoritário, onde a física e o game loop rodam no backend, garantindo sincronização persistente entre os clientes.

**Tecnologias Utilizadas**

- Backend: Node.js, Express
- Comunicação em Tempo Real: Socket.IO (WebSockets)
- Frontend: HTML5, CSS3, Vanilla JavaScript (Canvas API)

**Como Instalar e Executar**

1. Certifique-se de ter o [Node.js](https://nodejs.org/) instalado.
2. Clone o repositório ou extraia os arquivos do projeto.
3. Abra o terminal na pasta do projeto e instale as dependências:
   ```bash
   npm install

**Iniciar o Servidor:**

1. Execute no terminal: node server.js. Uma mensagem no terminal irá informar que o servidor estará executando no mesmo computador, acesse: http://localhost:3000.


**Como Acessar de Outro Dispositivo (Rede Local):**

1. Testar em múltiplos dispositivos (ex: computador e celular), ambos jogadores precisam estar na mesma rede Wi-Fi.

2. Descubra o IP local do computador que está rodando o servidor:

2.1. Windows: Abra o CMD e digite ipconfig (procure por Endereço IPv4).

2.2. Linux/Mac: Abra o terminal e digite ip a ou ifconfig.

3. No outro dispositivo, abra o navegador e acesse: http://SEU_IP_LOCAL:3000 (Ex: http://192.168.1.15:3000)

4. Digite o mesmo nome de sala nos dois dispositivos para iniciar a partida.

**Desenvolvedor:**

Thales Giunta de Castro Oliveira