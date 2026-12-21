import React from 'react';

export function Steps() {
  return (
    <section className="block" id="how">
      <div className="wrap">
        <div className="section-head">
          <h2>Como funciona</h2>
          <p>Quatro etapas simples. Tudo acontece dentro do seu navegador — nenhum byte sai do seu dispositivo.</p>
        </div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          <div className="card step">
            <span className="num">1</span>
            <h4>Solte ou selecione arquivos</h4>
            <p>Arraste e solte imagens, PDFs ou vídeos — ou clique para navegar. Suporta vários arquivos de uma vez.</p>
          </div>
          <div className="card step">
            <span className="num">2</span>
            <h4>Inspecione os metadados</h4>
            <p>Clique em “Metadados” para ver EXIF, GPS, câmera, datas, XMP, IPTC e informações do container.</p>
          </div>
          <div className="card step">
            <span className="num">3</span>
            <h4>Limpe ou corte com um clique</h4>
            <p>Selecione os arquivos e clique em “Limpar selecionados”. Em vídeos, use “Cortar” para remover trechos indesejados.</p>
          </div>
          <div className="card step">
            <span className="num">4</span>
            <h4>Baixe os arquivos limpos</h4>
            <p>Baixe individualmente ou tudo de uma vez em um arquivo ZIP gerado na hora.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

const REMOVE_COLS = [
  {
    title: 'Imagens (JPEG, PNG, WebP, HEIC, TIFF)',
    items: [
      'Coordenadas GPS e altitude',
      'Marca e modelo da câmera',
      'Informações da lente',
      'Data e hora da captura',
      'Configurações de exposição (ISO, abertura)',
      'Autor e direitos autorais',
      'Software utilizado',
      'Miniaturas incorporadas',
      'Blocos IPTC / XMP',
      'Perfis de cores ICC',
    ],
  },
  {
    title: 'Documentos PDF',
    items: [
      'Título do documento',
      'Nome do autor',
      'Assunto e palavras-chave',
      'Software de criação',
      'Software de produção',
      'Datas de criação e modificação',
      'Blocos de metadados XMP',
      'Propriedades do documento incorporadas',
      'Anotações e links rastreadores',
    ],
  },
  {
    title: 'Vídeos (MP4, MOV, AVI, MKV, WebM)',
    items: [
      'Tags de localização GPS',
      'Carimbos de data/hora de gravação',
      'Informações do modelo da câmera',
      'Átomos de dados do usuário (udta)',
      'Pacotes XMP incorporados',
      'Metadados de aplicativos',
      'Datas de criação/modificação',
      'Informações do software de codificação',
      'Corte de trechos do vídeo (marca d’água)',
      'Remoção de marca d’água fixa no vídeo (delogo)',
    ],
  },
];

export function WhatWeRemove() {
  return (
    <section className="block" id="remove">
      <div className="wrap">
        <div className="section-head">
          <h2>Quais metadados removemos</h2>
          <p>Qualquer tipo de localização oculta, autor e metadado técnico que possa comprometer a sua privacidade.</p>
        </div>
        <div className="grid">
          {REMOVE_COLS.map((col) => (
            <div className="card" key={col.title}>
              <h4>{col.title}</h4>
              <ul>
                {col.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const TIPS = [
  {
    t: 'Antes de postar fotos online',
    d: 'Sempre remova o EXIF antes de compartilhar fotos em redes sociais ou sites públicos. Sua localização exata pode estar incorporada na imagem.',
  },
  {
    t: 'Antes de enviar PDFs',
    d: 'Arquivos PDF costumam conter seu nome, empresa e o software utilizado. Limpe antes de enviar candidaturas, contratos ou documentos legais.',
  },
  {
    t: 'Fotos de anúncios imobiliários',
    d: 'Fotos de imóveis tiradas no celular quase sempre carregam coordenadas GPS. Remova antes de anunciar para não revelar o endereço exato.',
  },
  {
    t: 'Denúncias e jornalismo',
    d: 'Ao compartilhar evidências confidenciais, limpe os metadados antes. Um único campo EXIF pode revelar identidade ou localização.',
  },
];

export function PrivacyTips() {
  return (
    <section className="block">
      <div className="wrap">
        <div className="section-head">
          <h2>Dicas de privacidade</h2>
          <p>Boas práticas para proteger sua privacidade digital no dia a dia.</p>
        </div>
        <div className="grid">
          {TIPS.map((tip) => (
            <div className="card" key={tip.t}>
              <h4>{tip.t}</h4>
              <p>{tip.d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const FAQ = [
  {
    q: 'O que são metadados EXIF e por que devo removê-los?',
    a: 'EXIF é um bloco de dados gravado pela câmera dentro do arquivo. Ele pode incluir coordenadas GPS, modelo do aparelho, número de série da lente, data/hora e até miniaturas. Remover evita expor onde e com qual aparelho a foto foi tirada.',
  },
  {
    q: 'A ferramenta é realmente gratuita?',
    a: 'Sim. Não há conta, limite de arquivos, marca d’água ou plano pago. Todo o processamento roda no seu próprio navegador.',
  },
  {
    q: 'Meus arquivos são enviados para algum servidor?',
    a: 'Não. O site não tem backend de upload. A leitura, a limpeza e o ZIP acontecem localmente usando APIs do navegador (Canvas, File API, WebAssembly). Você pode até desconectar a internet depois que a página carregar.',
  },
  {
    q: 'Quais formatos são suportados?',
    a: 'Imagens JPEG, PNG, WebP, GIF, HEIC/HEIF, TIFF, BMP e AVIF (formatos não nativos são recodificados via Canvas). PDFs em geral. Vídeos MP4, MOV, M4V, WebM, MKV, AVI, OGV e 3GP.',
  },
  {
    q: 'A remoção afeta a qualidade da imagem ou do vídeo?',
    a: 'Em JPEG, PNG, WebP e GIF a limpeza é feita no container, sem reencode — os pixels ficam intactos. HEIC/TIFF/BMP são convertidos para JPEG/PNG. Em vídeo, o padrão é remux (stream copy) sem perda; o corte cai no keyframe mais próximo, e existe o modo preciso com reencode.',
  },
  {
    q: 'Posso processar vários arquivos de uma vez?',
    a: 'Sim. Selecione vários arquivos, use “Selecionar todos” e clique em “Limpar selecionados”. O download em lote gera um ZIP na hora.',
  },
  {
    q: 'Como funciona o corte de vídeo para remover marca d’água?',
    a: 'Abra “Cortar” no arquivo de vídeo, ajuste o início e o fim do trecho que deve permanecer e aplique. O trecho descartado some do arquivo final — útil quando a marca d’água fica em uma faixa fixa (topo, rodapé ou primeiros/últimos segundos).',
  },
  {
    q: 'Tem como apagar uma marca d’água fixa no canto do vídeo?',
    a: 'Sim. Clique em “Marca d’água” no arquivo de vídeo e arraste um retângulo sobre o logo (ou use os atalhos de canto). O ffmpeg.wasm aplica o filtro delogo, que reconstrói a área usando os pixels ao redor — funciona melhor sobre paredes, céu e fundos lisos. Pode marcar várias regiões, combinar com o corte, e o vídeo resultante já sai sem metadados. Esse recurso faz reencode H.264 (CRF 20).',
  },
  {
    q: 'Dá para melhorar a imagem do vídeo e tirar a “cara de IA”?',
    a: 'Sim. Clique em “Melhorar (anti-IA)” no arquivo de vídeo. Há presets (Natural 1,5×, Anti-IA médio/forte, Só upscale 2×) e sliders de upscale Lanczos (1×, 1,5×, 2×), nitidez (unsharp), redução do aspecto plástico (hqdn3d), grão temporal (noise), contraste, saturação e calor de cor (colorbalance). A prévia aproxima contraste, cor e grão; o encode final roda no ffmpeg.wasm em H.264 CRF 18 e combina com corte, recorte e remoção de marca d’água no mesmo passe. Super-resolução por IA (tipo Real-ESRGAN) não roda no navegador — aqui é upscale Lanczos + realce de textura.',
  },
  {
    q: 'Como funciona o downloader de YouTube, TikTok, Pinterest e Instagram?',
    a: 'A aba “Baixar vídeo / foto de redes” conversa com uma API local (server/index.mjs) que usa o yt-dlp para achar o vídeo, a foto ou cada item de um carrossel, e o ffmpeg para juntar áudio+vídeo ou extrair áudio. O arquivo é baixado no seu próprio computador e já sai sem metadados. Rode npm run setup:ytdlp uma vez e depois npm run dev.',
  },
  {
    q: 'Os arquivos baixados pelo downloader já vêm sem metadados?',
    a: 'Sim. Antes de entregar, o servidor passa imagens por remoção de EXIF/XMP/GPS (JPEG, PNG, WebP, GIF), limpa o contêiner dos vídeos (remove udta, meta, uuid, XMP e zera as datas de criação/modificação em mvhd/tkhd/mdhd) e converte o que precisa. Você pode conferir depois jogando o arquivo na aba de limpeza.',
  },
  {
    q: 'Preciso de cookies para Instagram ou vídeos com login?',
    a: 'Posts públicos costumam funcionar sem nada. Se a plataforma pedir login/verificação, exporte os cookies do seu navegador para um arquivo cookies.txt e defina a variável YTDLP_COOKIES com o caminho antes de rodar npm run dev.',
  },
  {
    q: 'Funciona em celular e tablet?',
    a: 'A limpeza de metadados sim, em navegadores modernos (Chrome, Edge, Firefox, Safari). Vídeos mais longos usam mais memória — em celulares, prefira arquivos menores. O downloader de redes usa o servidor local rodando no mesmo computador.',
  },
];

export function Faq() {
  return (
    <section className="block" id="faq">
      <div className="wrap">
        <div className="section-head">
          <h2>Perguntas frequentes</h2>
          <p>Tudo o que você precisa saber sobre EXIF, privacidade de metadados e como a ferramenta funciona.</p>
        </div>
        <div className="faq">
          {FAQ.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="row" style={{ marginBottom: 14 }}>
          <div className="brand">
            <span className="brand-mark">MZ</span>
            <span>
              MetaZero
              <small>limpeza local de metadados</small>
            </span>
          </div>
          <div className="links">
            <a href="#how">Como funciona</a>
            <a href="#remove">O que removemos</a>
            <a href="#faq">FAQ</a>
          </div>
        </div>
        <p style={{ maxWidth: 680, margin: 0 }}>
          Ferramenta gratuita de remoção de EXIF e metadados — todo o processamento é feito localmente no seu
          navegador. Seus arquivos nunca são enviados a nenhum servidor.
        </p>
        <p style={{ margin: '12px 0 0' }}>
          © {new Date().getFullYear()} MetaZero · Feito para rodar offline depois do primeiro carregamento.
        </p>
      </div>
    </footer>
  );
}
