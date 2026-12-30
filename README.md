# Briga em JG (v4)

## Jogar sem internet entre aparelhos (contra o computador ou treino)
Abra o `index.html` no Chrome do celular, deitado. O motor 3D vem da internet, então precisa de conexão.

## Jogar online com amigos
O online precisa do `server.js` rodando. Ele entrega o jogo, guarda as salas e calcula a luta.

### No computador (mesma rede Wi‑Fi)
1. Instale o Node.js 18 ou mais novo.
2. Nesta pasta: `npm install` e depois `npm start`.
3. No computador, abra `http://localhost:3000`. Nos celulares, `http://IP-DO-COMPUTADOR:3000`.

### Pela internet (cada um na sua casa)
Publique esta pasta em um serviço que rode Node com WebSocket (ex.: Render, Railway).
- Comando de instalação: `npm install`
- Comando de início: `npm start`
A porta é lida da variável `PORT`. Abra o endereço https que o serviço der; o botão "Jogar online" aparece no menu.
As salas ficam na memória: se o servidor reiniciar, elas somem.

## Vozes
Em Configurações, carregue gravações com nomes como `calande_intro_1.mp3`.
Nomes: calande, rejane, davi, gemas, gemas2, nathan, brodi, poki.
Momentos: intro, selecao, fraco, forte, especial, combo, dor, queda, levantar, provocacao, filho, vitoria, derrota.
Sem gravação, o jogo usa a voz sintetizada do navegador.

## v7
Arena 3D circular, câmera em 3ª pessoa, TRAVA e CORRER. Teclado: W/S frente e trás, Q/E gira a câmera, Shift corre, Tab trava, Espaço pula.
