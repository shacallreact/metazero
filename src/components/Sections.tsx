import React from 'react';
import { IconCheck } from './Icons';

export function Steps() {
  const steps = [
    {
      t: 'Solte ou selecione arquivos',
      d: 'Arraste fotos, PDFs ou vídeos — ou clique para navegar. Pode mandar vários de uma vez.',
    },
    {
      t: 'Inspecione os metadados',
      d: '“Metadados” mostra EXIF, GPS, câmera, datas, XMP e o container antes de limpar.',
    },
    {
      t: 'Limpe com um clique',
      d: 'Em vídeos, o atalho “RunningHub AI” já marca o letreiro e limpa. Ou use corte, marca d’água e melhorias.',
    },
    {
      t: 'Baixe os arquivos prontos',
      d: 'Um a um ou tudo em ZIP. Os nomes saem como câmera de celular: IMG_/VID_AAAAMMDD_HHMMSS.',
    },
  ];
  return (
    <section className="block" id="how">
      <div className="wrap">
        <div className="section-head">
          <span className="eyebrow">Como funciona</span>
          <h2>Quatro passos, nenhum upload</h2>
          <p>Todo o processamento acontece dentro do seu navegador — nenhum byte do arquivo sai do seu computador.</p>
        </div>
        <div className="grid steps-grid">
          {steps.map((s, i) => (
            <div className="card step" key={s.t}>
              <span className="num">{i + 1}</span>
              <h4>{s.t}</h4>
              <p>{s.d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const REMOVE_COLS = [
  {
    title: 'Imagens',
    hint: 'JPEG · PNG · WebP · HEIC · TIFF',
    items: [
      'Coordenadas GPS e altitude',
      'Marca e modelo da câmera',
      'Informações da lente',
      'Data e hora da captura',
      'Exposição (ISO, abertura, obturador)',
      'Autor e direitos autorais',
      'Software utilizado',
      'Miniaturas incorporadas',
      'Blocos IPTC / XMP',
      'Perfis de cores ICC',
    ],
  },
  {
    title: 'Documentos PDF',
    hint: 'PDF · metadados Info + XMP',
    items: [
      'Título do documento',
      'Nome do autor',
      'Assunto e palavras-chave',
      'Software de criação',
      'Software de produção',
      'Datas de criação e modificação',
      'Blocos de metadados XMP',
      'Propriedades do documento',
      'Anotações e links rastreadores',
    ],
  },
  {
    title: 'Vídeos',
    hint: 'MP4 · MOV · MKV · AVI · WebM',
    items: [
      'Tags de localização GPS',
      'Carimbos de data/hora de gravação',
      'Informações do modelo da câmera',
      'Átomos de dados do usuário (udta)',
      'Pacotes XMP incorporados',
      'Metadados de aplicativos',
      'Datas de criação/modificação',
      'Software de codificação',
      'Marca d’água fixa (texto por máscara)',
      'Prompt de IA em comentários (ex.: AIGC)',
    ],
  },
];

export function WhatWeRemove() {
  return (
    <section className="block" id="remove">
      <div className="wrap">
        <div className="section-head">
          <span className="eyebrow">O que sai do arquivo</span>
          <h2>Quais metadados removemos</h2>
          <p>Localização oculta, autor, histórico e tags técnicas — incluindo o que a limpeza em bytes deixa passar, via ExifTool.</p>
        </div>
        <div className="grid cols-3">
          {REMOVE_COLS.map((col) => (
            <div className="card remove-card" key={col.title}>
              <div className="remove-head">
                <h4>{col.title}</h4>
                <span className="remove-hint">{col.hint}</span>
              </div>
              <ul>
                {col.items.map((it) => (
                  <li key={it}>
                    <IconCheck size={12} /> {it}
                  </li>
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
          <span className="eyebrow">Boas práticas</span>
          <h2>Dicas de privacidade</h2>
          <p>Pequenos hábitos que evitam vazar mais do que você pretende.</p>
        </div>
        <div className="grid">
          {TIPS.map((tip) => (
            <div className="card tip-card" key={tip.t}>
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
    a: 'Não há upload para a internet. A limpeza, o corte, a marca d’água e o ZIP acontecem no navegador (Canvas, File API, WebAssembly). Opcionalmente, a API local do próprio computador (server/index.mjs) recebe o arquivo já limpo só para passar o ExifTool e devolve na hora — nada sai da sua máquina.',
  },
  {
    q: 'Quais formatos são suportados?',
    a: 'Imagens JPEG, PNG, WebP, GIF, HEIC/HEIF, TIFF, BMP e AVIF (formatos não nativos são recodificados via Canvas). PDFs em geral. Vídeos MP4, MOV, M4V, WebM, MKV, AVI, OGV e 3GP.',
  },
  {
    q: 'A remoção afeta a qualidade da imagem ou do vídeo?',
    a: 'Em JPEG, PNG, WebP e GIF a limpeza é feita no container, sem reencode — os pixels ficam intactos. HEIC/TIFF/BMP são convertidos para JPEG/PNG. Em vídeo, o padrão é remux (stream copy) sem perda; corte e marca d’água fazem reencode H.264.',
  },
  {
    q: 'Como funciona o atalho para o RunningHub AI?',
    a: 'Vídeos gerados no RunningHub trazem o texto “RunningHub AI” no canto superior esquerdo. No arquivo de vídeo, clique em “RunningHub AI”: o MetaZero marca essa região, amostra alguns quadros, detecta os traços do texto por contraste local e gera uma máscara que o ffmpeg usa no filtro removelogo — reconstruindo só as letras, sem aquele borrão retangular. É possível ajustar a região em “Marca d’água” ou marcar outras marcas d’água (texto ou logo) na mão.',
  },
  {
    q: 'Tem como apagar outra marca d’água fixa no canto do vídeo?',
    a: 'Sim. Em “Marca d’água”, arraste um ou mais retângulos sobre o logo/texto ou use os atalhos de canto. Para textos e letreiros, o navegador gera a máscara automática e o ffmpeg.wasm aplica removelogo; se a região não parecer texto ou o filtro falhar, ele cai para delogo e depois para blur. Pode combinar com corte, recorte e melhorias no mesmo passe.',
  },
  {
    q: 'Por que o vídeo já sai com nome IMG_ ou VID_?',
    a: 'Os arquivos limpos saem no padrão de câmera de celular: IMG_AAAAMMDD_HHMMSS para fotos, VID_ para vídeos, AUD_ para áudios e DOC_ para PDFs. Se dois arquivos caem no mesmo segundo, o próximo avança 1 s — os nomes nunca colidem, nem no ZIP.',
  },
  {
    q: 'O que o ExifTool adiciona à limpeza?',
    a: 'A limpeza em bytes remove EXIF/XMP/GPS e tags de contêiner rapidamente no navegador. Quando a API local está no ar com ExifTool 13.71, o arquivo limpo passa por exiftool -all=, que apaga também tags graváveis em formatos e fluxos que a limpeza em bytes não alcança. Se o servidor local não estiver rodando, o site continua funcionando só com a limpeza do navegador.',
  },
  {
    q: 'Dá para melhorar a imagem do vídeo e tirar a “cara de IA”?',
    a: 'Sim. Clique em “Melhorar” no arquivo de vídeo. Há presets (Natural 1,5×, Anti-IA médio/forte, Só upscale 2×) e sliders de upscale Lanczos, nitidez (unsharp), redução do aspecto plástico (hqdn3d), grão temporal (noise), contraste, saturação e calor de cor. A prévia aproxima contraste, cor e grão; o encode final roda no ffmpeg.wasm e combina com corte, recorte e marca d’água no mesmo passe.',
  },
  {
    q: 'Dá para baixar vídeo do RedGifs?',
    a: 'Sim. Cole o link redgifs.com/watch/… (ou /ifr/…) na aba “Baixar de redes”. O yt-dlp extrai o MP4 em HD (até 1080p) ou SD, e o servidor entrega o arquivo já sem metadados, com nome no padrão VID_AAAAMMDD_HHMMSS.',
  },
  {
    q: 'Como funciona o downloader de YouTube, TikTok, Pinterest, Instagram e RedGifs?',
    a: 'A aba “Baixar de redes” conversa com uma API local (server/index.mjs) que usa o yt-dlp para achar o vídeo, a foto ou cada item de um carrossel, e o ffmpeg para juntar áudio+vídeo ou extrair áudio. O arquivo é baixado no seu próprio computador e já sai sem metadados, com nome de câmera. Rode npm run setup:ytdlp uma vez e depois npm run dev.',
  },
  {
    q: 'Os arquivos baixados pelo downloader já vêm sem metadados?',
    a: 'Sim. Antes de entregar, o servidor passa imagens por remoção de EXIF/XMP/GPS (JPEG, PNG, WebP, GIF), limpa o contêiner dos vídeos (remove udta, meta, uuid, XMP e zera as datas de criação/modificação em mvhd/tkhd/mdhd) e ainda roda exiftool -all= quando disponível. Você pode conferir depois jogando o arquivo na aba de limpeza.',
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
          <span className="eyebrow">Perguntas frequentes</span>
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
        <div className="row footer-top">
          <div className="brand">
            <span className="brand-mark">MZ</span>
            <span className="brand-text">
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
        <p className="footer-note">
          Ferramenta gratuita de remoção de EXIF e metadados — todo o processamento é feito localmente no seu
          navegador. Seus arquivos nunca são enviados a nenhum servidor.
        </p>
        <p className="footer-copy">© {new Date().getFullYear()} MetaZero · feito para rodar offline depois do primeiro carregamento.</p>
      </div>
    </footer>
  );
}
