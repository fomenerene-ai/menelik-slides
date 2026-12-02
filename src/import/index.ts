// Point d'entrée des imports de fichiers (sans IA) : choisit l'analyseur selon l'extension.
import { imageFileToDataUrl } from '../ui/media';
import type { Doc } from './doc';
import type { ImageOpts } from './pptx';

export const IMPORT_ACCEPT = '.pptx,.docx,.pdf,.md,.markdown,.txt,.json';
export const IMPORT_LABEL = 'PowerPoint, Word, PDF, Markdown, texte ou sauvegarde JSON';

export type ImportKind = 'pptx' | 'docx' | 'pdf' | 'md' | 'txt' | 'json';

export function kindOf(name: string): ImportKind | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'markdown') return 'md';
  return (['pptx', 'docx', 'pdf', 'md', 'txt', 'json'] as const).find((k) => k === ext) ?? null;
}

// Images embarquées : réduites à 1600 px au plus pour garder des présentations légères.
const shrink: ImageOpts = {
  image: async (bytes, mime) => {
    const raw = () => {
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return `data:${mime};base64,${btoa(s)}`;
    };
    if (bytes.length < 250_000 || mime === 'image/svg+xml' || mime === 'image/gif') return raw();
    try {
      return await imageFileToDataUrl(new File([bytes as BlobPart], 'image', { type: mime }), 1600);
    } catch {
      return raw();
    }
  },
};

const base = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

/** Lit un fichier importé (hors JSON) en document intermédiaire. */
export async function readFile(file: File, onProgress?: (done: number, total: number) => void): Promise<Doc> {
  const kind = kindOf(file.name);
  let doc: Doc;
  switch (kind) {
    case 'pptx':
      doc = await (await import('./pptx')).parsePptx(await file.arrayBuffer(), shrink);
      break;
    case 'docx':
      doc = await (await import('./docx')).parseDocx(await file.arrayBuffer(), shrink);
      break;
    case 'pdf':
      doc = await (await import('./pdf')).parsePdf(await file.arrayBuffer(), onProgress);
      break;
    case 'md':
      doc = (await import('./markdown')).parseMarkdown(await file.text(), base(file.name));
      break;
    case 'txt':
      doc = (await import('./markdown')).parsePlainText(await file.text(), base(file.name));
      break;
    default:
      throw new Error(`Format non pris en charge. Formats acceptés : ${IMPORT_LABEL}.`);
  }
  if (!doc.title) doc.title = base(file.name);
  return doc;
}
