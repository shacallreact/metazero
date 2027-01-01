# MetaZero — Limpador de Metadados (100% no navegador)

Inspirado no NO Exif, mas com **corte de vídeo** incluído para remover marcas d'água em faixas fixas.
Nenhum arquivo é enviado a servidor: leitura, limpeza, corte e ZIP acontecem no seu navegador.

## Recursos

- **Imagens** (JPEG, PNG, WebP, GIF): remoção no nível do contêiner, sem reencode — pixels intactos.
  - JPEG: descarta todos os segmentos APP1–APP15 (EXIF, XMP, IPTC, ICC, MPF, thumbnails) e comentários.
  - PNG: descarta `tEXt`, `zTXt`, `iTXt`, `eXIf`, `tIME`, `iCCP`.
  - WebP: descarta chunks `EXIF`, `XMP `, `ICCP`.
  - GIF: descarta comentários e blocos de aplicação.
  - HEIC/HEIF: convertido para JPEG via `heic2any` (metadados somem na conversão).
  - TIFF/BMP/AVIF/outros: recodificados via Canvas (metadados zerados).
- **PDF**: zera título/autor/assunto/palavras-chave/criador/produtor/datas, remove o dicionário `/Info`
  do trailer, remove o fluxo XMP (`/Type /Metadata`) e anotações.
- **Vídeos** (MP4, MOV, M4V, WebM, MKV, AVI, OGV, 3GP): remux com `ffmpeg.wasm` usando
  `-map_metadata -1 -map_chapters -1 -fflags +bitexact`, removendo `udta`/`meta`/`uuid`/`XMP` do contêiner
  (com ajuste de `stco`/`co64` para o arquivo continuar válido e com `faststart`).
- **Corte de vídeo**: escolha início/fim no modal “Cortar” (sliders + pré-visualização). Padrão = stream copy
  (rápido, sem perda, corte no keyframe). Modo “Corte preciso” = reencode H.264/AAC para corte exato no frame.
- **Remover marca d’água**: para vídeos com o letreiro **“RunningHub AI”** no topo esquerdo, use o atalho
  `RunningHub AI` — está no botão rápido de cada vídeo (marca a região e já limpa em um clique) e também no modal
  “Marca d’água”. No modal, arraste uma ou mais regiões sobre qualquer logo/texto (ou use os atalhos de canto). Para
  textos e letreiros, o navegador amostra alguns quadros, detecta os traços por contraste local (abertura/fechamento
  morfológico + mediana temporal) e monta uma máscara PNG; o `ffmpeg.wasm` aplica `removelogo` só nos traços,
  reconstruindo o fundo sem aquele borrão retangular do `delogo` — funciona bem em “RunningHub AI”, legendas e
  letreiros fixos. Se a região não parecer texto (logo sólido) ou o filtro falhar, cai automaticamente para
  `delogo` e depois para blur via `boxblur` + `overlay`. Reencode H.264 `-preset superfast` (CRF 21; CRF 18 com
  melhorias; CRF 22 em reencode sem marca d’água) — ~2× mais rápido que o preset anterior — e já sai sem metadados;
  combina com corte no mesmo passe.
- **Limpeza profunda com ExifTool 13.71** (servidor local): com o pacote `exiftool-13.71_64/` na raiz (ou
  `npm run setup:exiftool`), todo arquivo limpo no navegador é enviado para a API local (porta 8787) e recebe
  `exiftool -all=` — remove tags que a limpeza em bytes deixa passar. Vale para fotos, PDFs, vídeos e downloads;
  se o servidor não estiver rodando, a limpeza do navegador continua funcionando sozinha.
- **Nome estilo câmera de celular**: os arquivos saem como `IMG_AAAAMMDD_HHMMSS.jpg`, `VID_AAAAMMDD_HHMMSS.mp4`,
  `AUD_...m4a` ou `DOC_...pdf` (em vez de `<nome-original>-limpo.ext`), em lote, no ZIP e nos downloads de redes.
- **Melhorar (anti-IA)**: no modal “Melhorar” (vídeos), presets (Natural 1,5×, Anti-IA médio/forte, Só upscale 2×)
  e sliders de upscale Lanczos (1×/1,5×/2×), nitidez (`unsharp`), redução de plástico (`hqdn3d`), grão temporal
  (`noise`), contraste/saturação (`eq`) e calor de cor (`colorbalance`). Reencode H.264 CRF 18; combina com
  corte, recorte e marca d’água no mesmo passe. A prévia usa CSS + SVG noise para aproximar o resultado.
- **Lote + ZIP**: selecione vários arquivos, limpe tudo de uma vez (Ctrl/Cmd+Enter), baixe individualmente
  ou tudo em um ZIP.
- **Inspeção**: veja EXIF/GPS/XMP/IPTC/PDF/átomos do MP4 antes de limpar e compare com o resultado depois.
- **Baixar de redes** (aba separada): cole um link do **YouTube, TikTok, Pinterest, Instagram, RedGifs**, X/Twitter, Facebook
  ou qualquer site suportado pelo `yt-dlp`. Lista vídeos (qualidade até 4K quando o `ffmpeg` está disponível),
  áudio M4A, fotos e carrosséis; baixe item por item ou “Baixar todos”.
  - **Já sai limpo**: antes de entregar, o servidor remove metadados de cada arquivo — EXIF/XMP/GPS em
    JPEG/PNG/WebP/GIF, `udta`/`meta`/`uuid`/XMP + datas de criação/modificação (zeradas em `mvhd`/`tkhd`/`mdhd`)
    nos contêineres MP4/M4A/MOV, com correção de `stco`/`co64`, e ainda roda `exiftool -all=` quando disponível.
    Os nomes saem no padrão de câmera (`VID_/IMG_/AUD_AAAAMMDD_HHMMSS.ext`).
  - Roda numa API local (Express na porta 8787) com `yt-dlp` e `ffmpeg`; links de download são tokens HMAC
    assinados que expiram em 30 min.

## Rodar

Requer Node 18+.

```bash
npm install      # roda o postinstall e copia o core do ffmpeg para public/ffmpeg
npm run setup:ytdlp   # baixa o binário do yt-dlp para bin/ (uma vez)
npm run setup:exiftool # normaliza/baixa o ExifTool 13.71_64 para uso na API local (opcional)
npm run dev      # http://localhost:5173 + API em http://localhost:8787
npm run build    # gera dist/ (com dist/ffmpeg)
npm run preview
```

`npm run dev` sobe o site (Vite 5173) e a API de download (Express 8787) juntos; o Vite faz proxy de `/api`
para a API. A limpeza de metadados funciona sem a API; com a API no ar, a limpeza profunda do ExifTool entra
sozinha no fim de cada arquivo processado.

### ExifTool (limpeza profunda)

- O servidor procura o executável em `EXIFTOOL_PATH`, nas pastas `exiftool-*` da raiz (`exiftool-13.71_64/...`),
  em `bin/exiftool-*` e no `PATH`. Se só existir `exiftool(-k).exe`, ele copia para `exiftool.exe` (o `-k` faz o
  binário pausar no fim e travar o servidor).
- `GET /api/health` informa `exiftool` (versão) quando disponível.
- `POST /api/exiftool?name=VID_....mp4` recebe o arquivo já limpo no corpo (`application/octet-stream`), roda
  `exiftool -all= -overwrite_original` e devolve o arquivo sem tags. Limite de 2 GB por arquivo.
- Também é aplicado automaticamente nos downloads do yt-dlp e nos proxies de imagem do servidor.

### Downloader de redes

- `npm run setup:ytdlp` baixa o `yt-dlp` (Windows: `bin/yt-dlp.exe`; Linux/macOS: `bin/yt-dlp`). Use
  `npm run setup:ytdlp:force` para forçar atualização.
- O `ffmpeg` do sistema é detectado no `PATH` (usado para juntar áudio+vídeo em qualidade máxima e extrair áudio).
  Sem ele, o downloader usa a melhor faixa progressiva disponível.
- **RedGifs**: cole o link `redgifs.com/watch/...` ou `/ifr/...` na aba “Baixar de redes”; o `yt-dlp` pega o
  MP4 direto (HD até 1080p ou SD) e o servidor entrega já sem metadados.
- **Instagram / conteúdo com login**: exporte cookies do navegador para `cookies.txt` e defina a variável
  `YTDLP_COOKIES` com o caminho antes de rodar `npm run dev` (Windows: `set YTDLP_COOKIES=C:\caminho\cookies.txt`).
- Endpoints: `GET /api/health`, `POST /api/resolve` (`{ "url": "..." }`), `GET /api/dl?t=<token>`.
  Pins do Pinterest e posts do Instagram têm fallback de leitura direta da página (imagem/carrossel).

O `postinstall` (`scripts/copy-ffmpeg.mjs`) copia `@ffmpeg/core/dist/esm/ffmpeg-core.js` e
`ffmpeg-core.wasm` (~30 MB) para `public/ffmpeg/`. Se você apagar `public/ffmpeg`, rode
`node scripts/copy-ffmpeg.mjs` de novo.

> Observação: o worker do `@ffmpeg/ffmpeg` roda como module worker e faz `import()` dinâmico, por isso
> usamos o build **ESM** do core. O build UMD não expõe `default` e falha com `failed to import ffmpeg-core.js`.

## Limitações conhecidas

- A remoção de marca d’água em texto depende de contraste local: textos muito opacos/coloridos sobre fundo
  agitado podem cair no `delogo`. Se o texto encostar na borda do vídeo, marque uma região com uma folga ao redor.
- Vídeos longos/4K podem estourar a memória do navegador (o ffmpeg.wasm carrega o arquivo em MEMFS).
- O corte padrão (stream copy) encaixa no keyframe mais próximo; use “Corte preciso” se precisar exatidão.
- Em MKV/AVI a saída é remuxada para MP4 (faixas incompatíveis podem ser descartadas).
- HEIC depende do suporte do `heic2any` (funciona em Chrome/Edge/Firefox modernos).
- Metadados dentro do fluxo de vídeo (SEI do H.264, ex.: string do encoder x264) não são removidos por
  remux; só os do contêiner. “Corte preciso” reencoda e gera novo fluxo.

## Estrutura

```
src/
  App.tsx                 orquestra fila, lote, ZIP, modais, toasts e aba limpar/baixar
  components/
    DropZone.tsx          arrastar/soltar + input
    FileRow.tsx           cartão de cada arquivo
    MetaModal.tsx         visualizador de metadados (antes/depois)
    TrimModal.tsx         corte de vídeo com timeline, sliders e preview
    WatermarkModal.tsx    seleção de regiões de marca d'água no vídeo (removelogo/delogo/blur) + atalho RunningHub AI
    EnhanceModal.tsx      upscale + nitidez + grão + cor ("anti-IA")
    Downloader.tsx        UI de baixar de redes (link, plataformas, resultados, progresso)
    Sections.tsx          como funciona, o que removemos, dicas, FAQ, rodapé
    Icons.tsx             ícones SVG
  lib/
    strip.ts              limpeza de JPEG/PNG/WebP/GIF/MP4 em nível de bytes
    pdf.ts                limpeza de PDF via pdf-lib
    ffmpeg.ts             wrapper do ffmpeg.wasm (limpeza, corte, delogo/removelogo/blur)
    watermarkMask.ts      detecta traços de texto/letreiro e gera a máscara PNG do removelogo
    watermarkPresets.ts   regiões prontas (letreiro RunningHub AI no topo esquerdo)
    naming.ts             nomes estilo câmera de celular (IMG_/VID_/AUD_/DOC_AAAAMMDD_HHMMSS)
    exiftool.ts           cliente da limpeza profunda via API local (opcional)
    meta.ts               leitura de metadados para exibição
    pipeline.ts           decide o caminho de limpeza por tipo de arquivo
    enhance.ts            presets e helpers do "melhorar (anti-IA)"
    downloader.ts         cliente da API de download (health, resolve, fetch com progresso)
    bytes.ts              utilitários (concat, u32, formatBytes, download)
    types.ts              tipos compartilhados
server/
  index.mjs               API Express: health, resolve, dl (tokens HMAC, auto-clean, proxy), exiftool
  ytdlp.mjs               wrapper do yt-dlp (resolve, merge via ffmpeg, grab para temporário)
  scrape.mjs              fallback de leitura direta da página (fotos/carrossel)
  strip.mjs               limpeza de metadados no servidor (mesma lógica do cliente)
  exiftool.mjs            wrapper do ExifTool (localiza binário, versão, -all=)
  naming.mjs              nomes estilo câmera de celular no servidor
  sign.mjs                assinatura/verificação HMAC de tokens de download
scripts/
  copy-ffmpeg.mjs         copia o core ESM do ffmpeg para public/ffmpeg
  setup-ytdlp.mjs         baixa/atualiza o executável do yt-dlp para bin/
  setup-exiftool.mjs      normaliza/baixa o ExifTool 13.71_64 (64-bit) para bin/ ou usa o da raiz
```
