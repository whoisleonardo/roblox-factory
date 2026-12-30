# Roblox TikTok Factory (100% local)

Você manda uma história no Telegram e recebe um vídeo vertical animado: bonecos 3D estilo massinha (cabeção, olhos grandes), cenários, efeitos, narração, legenda e música. Tudo roda no seu PC.

**Telegram -> n8n -> roteiro (Gemma 4 no Ollama) -> voz (Kokoro) -> animação 3D (Three.js) -> legenda (Whisper) -> FFmpeg -> Telegram**

> Este README substitui o passo a passo do PDF, que foi escrito para o n8n 1.x.

## Antes de começar

- **Windows:** Docker Desktop com WSL2 e driver NVIDIA atualizado.
- **Linux:** Docker, Docker Compose e NVIDIA Container Toolkit.

## Como rodar

1. **Bot:** crie um bot no `@BotFather` e cole o token no `.env` (arquivo oculto na raiz da pasta). Se você clonou o repositório, crie o arquivo antes com `cp .env.example .env`.

2. **Música:** já vem pronta (`trilha-original.mp3`, instrumental original gerada por código). Para usar outra, troque o `.mp3` em `shared/assets/music/`; se houver mais de um, o worker sorteia.

3. **Subir os containers:**
   ```bash
   docker compose up -d --build
   docker logs -f ollama-init
   ```
   Espere o download do modelo terminar (cerca de 7,2 GB, só na primeira vez).

4. **Workflow:**
   - Abra `http://localhost:5678` e crie sua conta local.
   - Crie um workflow, abra o menu do canto superior direito, escolha **Import from File** e selecione `n8n-workflow.json`.
   - Abra o nó **Enviar no Telegram** e crie a credencial com o token do bot.
   - Clique em **Publish** (era o botão "Active" no n8n 1.x).

5. **Estúdio:** abra `http://localhost:8000/estudio` no Chrome ou Edge e deixe a aba aberta. É ela que desenha os vídeos com a placa de vídeo, em Full HD.

6. **Testar:** envie `/start` ao bot e depois a história.

No Windows, das próximas vezes basta dar dois cliques em `iniciar.bat`: ele abre o Docker, sobe o projeto e abre o estúdio.

## O estúdio

| Estúdio | Quem desenha | Resultado |
|---|---|---|
| Aberto | Placa de vídeo | Full HD com suavização, relevo, reflexos, brilho e até 12 figurantes por cena |
| Fechado | Processador | Full HD mais simples, até 6 figurantes, bem mais lento |

Dá para abrir ou fechar no meio de um vídeo: a cena em andamento volta para a fila e o outro assume. A página mostra qual placa está em uso e avisa se o navegador estiver no vídeo integrado.

## O que mandar

A história pode ir em mensagem ou em arquivo **.pdf**, **.md** ou **.txt** (até 20 MB). O Telegram corta mensagens acima de 4.096 caracteres em várias, e cada uma viraria um vídeo, então texto longo vai melhor em arquivo.

| Tamanho do texto | O que acontece |
|---|---|
| Menos de 60 palavras | É tratado como ideia: o modelo inventa a história |
| 60 a 230 palavras | É ampliado com detalhes para passar de 1 minuto, sem mudar os acontecimentos |
| 230 a cerca de 1.000 palavras | É seguido trecho por trecho, na mesma ordem, em um vídeo ou em partes |
| Mais que isso | É condensado nos acontecimentos principais para caber no número máximo de partes |

O limite é de 40 mil palavras por arquivo. PDF escaneado (foto da página) não funciona, porque não tem texto.

### Idioma

Ao receber a história, o bot pergunta com dois botões: **Português** ou **English**. A escolha vale para o roteiro, a voz e a legenda daquele vídeo, e o texto pode estar em qualquer um dos dois.

Para pular a pergunta, escreva o idioma sozinho na primeira linha (`pt` ou `en`) ou na legenda do arquivo.

### Aparência dos personagens

Coloque uma seção **Personagens** antes da história. Ela não é narrada, só define o visual:

```markdown
# Personagens
- Nina Vale: mulher baixinha, cabelo castanho em trança com pontas prateadas, olhos verdes, pele clara, jaqueta de couro preta, sardas
- Capitão Dario: homem alto, careca, barba grisalha, pele negra, uniforme azul-marinho com detalhes dourados
- Umbra: dragão preto enorme de olhos dourados

# História
Nina Vale cresceu entre livros...
```

Também funciona em inglês. O que dá para descrever:

- **Cabelo:** cor, cor das pontas, e curto, longo, cacheado, espetado, trança, coque, rabo de cavalo ou careca
- **Corpo:** cor dos olhos, tom de pele, altura (alto ou baixo), criança ou adulto
- **Roupa:** até duas cores, cor dos detalhes, e uniforme, armadura, vestido, túnica, jaqueta, terno ou roupa casual
- **Acessórios:** óculos, coroa, barba, bigode, cicatriz, capa (com cor), capuz, chapéu, tapa-olho, colar, faixa, sardas, chifres e orelhas pontudas
- **Dragões e animais:** cor, olhos e tamanho

O que não estiver na lista é ignorado. Quem não for descrito ganha um visual escolhido pelo modelo.

Antes de animar, o bot mostra a duração, o visual de cada personagem e o roteiro completo.

### Partes

Cada vídeo tem de 1 a 2 minutos. Se a história passar disso, ela sai em partes:

- O corte cai de preferência no fim de um trecho, onde a história para em um gancho.
- Cada parte termina chamando a próxima e mostra "PARTE 1 DE 3" no começo.
- As partes chegam no Telegram uma a uma, assim que ficam prontas.

O padrão é no máximo 3 partes, cerca de 5 minutos no total. Para contar histórias mais longas com mais detalhes, aumente o `MAX_PARTS`.

### Qualidade no Telegram

O Telegram só aceita até 50 MB de um bot, então vai uma cópia em Full HD mais comprimida. **Para postar, use sempre o original em `shared/output/`.**

## Como o roteiro é escrito

1. O modelo lista os personagens e quem é quem.
2. Escreve a história em texto corrido, parte por parte, ligando causa e consequência.
3. Um avaliador reprova texto com cara de lista (frases começando sempre por nome, frases curtas demais, clichês) e pede outra versão, até duas vezes.
4. Outra passagem compara com o seu texto e corrige o que tiver sido inventado.
5. Só então a narrativa é dividida em cenas, e o modelo escolhe lugar, ação, câmera e figurantes de cada uma.

## Ajustes no `.env`

| Opção | Para que serve |
|---|---|
| `TTS_VOICE_PT` e `TTS_VOICE_EN` | Outras vozes do Kokoro para cada idioma |
| `OLLAMA_MODEL` | Modelo que escreve o roteiro |
| `MAX_PARTS` | Máximo de partes por história (padrão 3, até 10) |
| `ANIM_WIDTH` e `ANIM_WORKERS` | Só com o estúdio fechado: largura do vídeo e cenas ao mesmo tempo no processador |

Depois de mudar, rode `docker compose up -d`.

## O que a animação sabe fazer

Personagens humanos, dragões, monstros e animais; 17 cenários com objetos, clima e luz próprios; figurantes que conversam, trabalham, torcem, fogem, lutam ou marcham; 16 ações, 9 emoções, 9 efeitos e 12 objetos.

As listas ficam no começo de `worker/roteiro.py`, o vocabulário de aparência em `worker/aparencia.py` e os desenhos em `worker/animator/`.

## Quem pode usar o bot

A primeira pessoa que envia `/start` vira a dona, e o bot ignora as outras. Por isso, envie `/start` logo depois de subir.

- Para liberar mais pessoas, preencha `TELEGRAM_ALLOWED_USER_IDS` no `.env` com todos os IDs, incluindo o seu, e rode `docker compose up -d`.
- O ID de quem foi ignorado aparece em `docker logs video-worker`.
- Para trocar de dono, apague `shared/bot_owner.txt`.

## Trocar o modelo

Mude `OLLAMA_MODEL` no `.env` e rode `docker compose up -d`. O workflow usa o mesmo valor.

## Se algo der errado

O bot avisa no Telegram quando um passo falha. Para ver detalhes:

| Problema | Onde olhar |
|---|---|
| Bot não responde, ou erro no roteiro, na voz, na animação ou na legenda | `docker logs -f video-worker` |
| O modelo travou ou parou de responder | `docker restart ollama` e mande o mesmo texto de novo. O roteiro continua de onde parou (vale por 3 dias) |
| Roteiro muito lento | O modelo não coube na placa. Feche jogos, ou use `OLLAMA_MODEL=gemma4:e4b-it-qat` no `.env` |
| Erro no envio | Aba **Executions** no n8n |
| Conferir se o Ollama usa a GPU (durante a criação do roteiro) | `docker exec ollama ollama ps` |

Os vídeos também ficam em `shared/output/`. As portas só abrem neste computador (`127.0.0.1`).

## Licenças de terceiros

Three.js (MIT) e fonte Nunito (SIL OFL), com os textos em `worker/animator/vendor/` e `worker/fonts/`.
