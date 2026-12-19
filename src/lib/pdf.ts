// Limpeza de PDF: zera o dicionario Info, remove o fluxo XMP e regrava o arquivo.
import { PDFDocument, PDFName, PDFDict, PDFRawStream, PDFStream, PDFArray } from 'pdf-lib';

export async function cleanPdf(file: File): Promise<Blob> {
  const src = await file.arrayBuffer();
  const doc = await PDFDocument.load(src, { updateMetadata: false, ignoreEncryption: true });
  const ctx = doc.context;

  // 1. Remove qualquer stream de metadados XMP (/Type /Metadata)
  const refs = ctx.enumerateIndirectObjects();
  for (const [ref, obj] of refs) {
    try {
      if (obj instanceof PDFRawStream || obj instanceof PDFStream) {
        const dict = obj.dict as PDFDict;
        const type = dict.get(PDFName.of('Type'));
        if (type && type.toString() === '/Metadata') {
          ctx.delete(ref);
        }
      }
    } catch {
      /* ignora objetos exoticos */
    }
  }

  // 2. Remove referencias ao XMP no catalogo e em paginas
  const removeKey = (dict: PDFDict | undefined, key: string) => {
    if (!dict) return;
    try {
      dict.delete(PDFName.of(key));
    } catch {
      /* noop */
    }
  };
  removeKey(doc.catalog, 'Metadata');
  removeKey(doc.catalog, 'PieceInfo');
  removeKey(doc.catalog, 'MarkInfo');
  removeKey(doc.catalog, 'StructTreeRoot');

  for (const page of doc.getPages()) {
    removeKey(page.node, 'PieceInfo');
    removeKey(page.node, 'Metadata');
    removeKey(page.node, 'Annots');
  }

  // 3. Zera o dicionario de informacoes
  doc.setTitle('');
  doc.setAuthor('');
  doc.setSubject('');
  doc.setKeywords([]);
  doc.setCreator('');
  doc.setProducer('');
  const now = new Date(0);
  doc.setCreationDate(now);
  doc.setModificationDate(now);

  // 4. Remove chaves residuais do Info
  const infoRef = (doc as any).docInfo;
  if (infoRef) {
    for (const key of ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate', 'Trapped', 'GTS_PDFXVersion']) {
      try {
        infoRef.delete(PDFName.of(key));
      } catch {
        /* noop */
      }
    }
  }

  // 5. Remove o proprio dicionario /Info do trailer (nao sobra nem chave vazia)
  const trailerInfo = (ctx as any).trailerInfo;
  if (trailerInfo && trailerInfo.Info) {
    try {
      ctx.delete(trailerInfo.Info);
    } catch {
      /* noop */
    }
    trailerInfo.Info = undefined;
  }

  // 5. Regrava sem object streams para eliminar sobras de dicionario
  const out = await doc.save({
    useObjectStreams: false,
    addDefaultPage: false,
    updateFieldAppearances: false,
  });
  return new Blob([out as unknown as BlobPart], { type: 'application/pdf' });
}

/** Remove um array de anotacoes (links, comentarios) que carregam URLs/autor. */
export function dropAnnotations(doc: PDFDocument) {
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (annots) page.node.delete(PDFName.of('Annots'));
  }
}
