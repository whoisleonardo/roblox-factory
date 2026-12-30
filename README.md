# Roblox TikTok Factory (100% local)

Pipeline em Docker: **Telegram -> n8n -> Ollama (Qwen 2.5 7B) -> Kokoro TTS -> Faster-Whisper -> FFmpeg -> Telegram**.

> Este README substitui o passo a passo do PDF, que foi escrito para o n8n 1.x.

## Antes de começar

- **Windows:** Docker Desktop com WSL2 e driver NVIDIA atualizado.
- **Linux:** Docker, Docker Compose e NVIDIA Container Toolkit.

## Como rodar

1. **Bot:** crie um bot no `@BotFather` e cole o token no `.env` (arquivo oculto na raiz da pasta). Se você clonou o repositório, crie o arquivo antes com `cp .env.example .env`.

2. **Clipes e música:**
   - Vídeos de Roblox em `shared/assets/clips/`. Aceita `.mp4`, `.mov`, `.mkv` e `.webm`.
     - Com tema: na subpasta certa (`escola`, `igreja`, `danca`, `briga`).
     - Sem tema: soltos em `clips/`. Entram no sorteio de qualquer cena.
   - A música já vem pronta: `trilha-original.mp3`, instrumental original gerada por código. Para usar outra, coloque o `.mp3` em `shared/assets/music/`; se houver mais de uma, o worker sorteia (um arquivo chamado `snowfall.mp3` tem prioridade).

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

5. **Testar:** envie `/start` ao bot e depois a ideia da história.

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
| Bot não responde, ou erro na voz, legenda ou montagem | `docker logs -f video-worker` |
| Erro no roteiro ou no envio | Aba **Executions** no n8n |
| Conferir se o Ollama usa a GPU (durante a criação do roteiro) | `docker exec ollama ollama ps` |

Os vídeos também ficam em `shared/output/`. As portas só abrem neste computador (`127.0.0.1`).
