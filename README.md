# Roblox TikTok Factory (100% local)

Você manda uma história no Telegram e recebe um vídeo vertical animado: bonecos 3D em bloco, cenários, efeitos, narração, legenda e música. Tudo roda no seu PC.

**Telegram -> n8n -> roteiro (Ollama) -> voz (Kokoro) -> animação 3D (Three.js) -> legenda (Whisper) -> FFmpeg -> Telegram**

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
   Espere o download do modelo terminar (cerca de 4,7 GB, só na primeira vez).

4. **Workflow:**
   - Abra `http://localhost:5678` e crie sua conta local.
   - Crie um workflow, abra o menu do canto superior direito, escolha **Import from File** e selecione `n8n-workflow.json`.
   - Abra o nó **Enviar no Telegram** e crie a credencial com o token do bot.
   - Clique em **Publish** (era o botão "Active" no n8n 1.x).

5. **Testar:** envie `/start` ao bot e depois a história.

## O que mandar

A história pode ir em mensagem ou em arquivo **.pdf**, **.md** ou **.txt** (até 20 MB). O Telegram corta mensagens acima de 4.096 caracteres em várias, e cada uma viraria um vídeo, então texto longo vai melhor em arquivo.

| Tamanho do texto | O que acontece |
|---|---|
| Menos de 60 palavras | É tratado como ideia: o modelo inventa a história |
| 60 a 230 palavras | É ampliado com detalhes para passar de 1 minuto, sem mudar os acontecimentos |
| 230 a cerca de 900 palavras | É seguido trecho por trecho, na mesma ordem |
| Mais que isso | É condensado nos acontecimentos principais, até o limite de 5 minutos |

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

### Vídeos longos

A animação é a parte demorada, e o bot avisa quanto falta. O Telegram só aceita até 50 MB de um bot: acima disso, chega uma cópia menor, e o vídeo em Full HD fica em `shared/output/`.

## Ajustes no `.env`

| Opção | Para que serve |
|---|---|
| `TTS_VOICE_PT` e `TTS_VOICE_EN` | Outras vozes do Kokoro para cada idioma |
| `ANIM_WIDTH` | `540` rápido, `720` padrão, `1080` mais nítido e lento |
| `ANIM_WORKERS` | Cenas animadas ao mesmo tempo |

Depois de mudar, rode `docker compose up -d`.

## O que a animação sabe fazer

Personagens humanos, dragões, monstros e animais; 13 cenários, 16 ações, 9 emoções, 9 efeitos e 12 objetos. As listas ficam no começo de `worker/roteiro.py`, o vocabulário de aparência em `worker/aparencia.py` e os desenhos em `worker/animator/`.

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
| Erro no envio | Aba **Executions** no n8n |
| Conferir se o Ollama usa a GPU (durante a criação do roteiro) | `docker exec ollama ollama ps` |

Os vídeos também ficam em `shared/output/`. As portas só abrem neste computador (`127.0.0.1`).

## Licenças de terceiros

Three.js (MIT) e fonte Montserrat (SIL OFL), com os textos em `worker/animator/vendor/` e `worker/fonts/`.
