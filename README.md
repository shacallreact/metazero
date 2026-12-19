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
- **Lote + ZIP**: selecione vários arquivos, limpe tudo de uma vez (Ctrl/Cmd+Enter), baixe individualmente
  ou tudo em um ZIP.
- **Inspeção**: veja EXIF/GPS/XMP/IPTC/PDF/átomos do MP4 antes de limpar e compare com o resultado depois.

## Rodar

Requer Node 18+.

```bash
npm install      # roda o postinstall e copia o core do ffmpeg para public/ffmpeg
npm run dev      # http://localhost:5173
npm run build    # gera dist/ (com dist/ffmpeg)
npm run preview
```

O `postinstall` (`scripts/copy-ffmpeg.mjs`) copia `@ffmpeg/core/dist/esm/ffmpeg-core.js` e
`ffmpeg-core.wasm` (~30 MB) para `public/ffmpeg/`. Se você apagar `public/ffmpeg`, rode
`node scripts/copy-ffmpeg.mjs` de novo.

> Observação: o worker do `@ffmpeg/ffmpeg` roda como module worker e faz `import()` dinâmico, por isso
> usamos o build **ESM** do core. O build UMD não expõe `default` e falha com `failed to import ffmpeg-core.js`.

## Limitações conhecidas

- Vídeos longos/4K podem estourar a memória do navegador (o ffmpeg.wasm carrega o arquivo em MEMFS).
- O corte padrão (stream copy) encaixa no keyframe mais próximo; use “Corte preciso” se precisar exatidão.
- Em MKV/AVI a saída é remuxada para MP4 (faixas incompatíveis podem ser descartadas).
- HEIC depende do suporte do `heic2any` (funciona em Chrome/Edge/Firefox modernos).
- Metadados dentro do fluxo de vídeo (SEI do H.264, ex.: string do encoder x264) não são removidos por
  remux; só os do contêiner. “Corte preciso” reencoda e gera novo fluxo.

## Estrutura

```
src/
  App.tsx                 orquestra fila, lote, ZIP, modais e toasts
  components/
    DropZone.tsx          arrastar/soltar + input
    FileRow.tsx           cartão de cada arquivo
    MetaModal.tsx         visualizador de metadados (antes/depois)
    TrimModal.tsx         corte de vídeo com timeline, sliders e preview
    Sections.tsx          como funciona, o que removemos, dicas, FAQ, rodapé
    Icons.tsx             ícones SVG
  lib/
    strip.ts              limpeza de JPEG/PNG/WebP/GIF/MP4 em nível de bytes
    pdf.ts                limpeza de PDF via pdf-lib
    ffmpeg.ts             wrapper do ffmpeg.wasm (carrega uma vez, processa, libera)
    meta.ts               leitura de metadados para exibição
    pipeline.ts           decide o caminho de limpeza por tipo de arquivo
    bytes.ts              utilitários (concat, u32, formatBytes, download)
    types.ts              tipos compartilhados
```
