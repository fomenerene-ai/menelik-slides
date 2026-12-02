// Import d'une page web : Claude la lit avec son outil web_fetch (côté serveur Anthropic, avec ta clé)
// et la restitue en Markdown fidèle, analysé ensuite comme un fichier .md.
import type { BetaContentBlock, BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type { Settings } from '../core/settings';
import { AiError, client, explain } from '../ai/generate';
import { parseMarkdown } from './markdown';
import type { Doc } from './doc';

export function normalizeUrl(input: string): URL {
  const s = input.trim();
  let u: URL;
  try {
    u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    throw new AiError('Adresse invalide.');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new AiError('Seules les adresses web (https) sont acceptées.');
  return u;
}

const PROMPT = (url: string) => `Récupère la page ${url} avec l’outil web_fetch, puis restitue son contenu principal fidèlement en Markdown :
- titre principal en « # », intertitres en « ## » et « ### » ;
- paragraphes, listes, tableaux et citations tels quels, dans la langue d’origine ;
- images importantes (pas les logos ni icônes) en ![description](adresse absolue) ;
- ignore menus, publicités, bandeaux de cookies, pieds de page et commentaires.
Ne résume pas, ne commente pas, n’ajoute rien. Réponds uniquement par le Markdown.`;

/** Texte final d'une réponse ; signale une page inaccessible. */
export function fetchedText(content: BetaContentBlock[]): string {
  for (const b of content) {
    if (b.type === 'web_fetch_tool_result' && 'type' in b.content && b.content.type === 'web_fetch_tool_result_error') {
      const code = b.content.error_code;
      throw new AiError(
        code === 'url_not_accessible' || code === 'unavailable'
          ? 'Page inaccessible (privée, protégée ou hors ligne).'
          : code === 'unsupported_content_type'
            ? 'Ce type de contenu n’est pas pris en charge. Télécharge le fichier et importe-le.'
            : `Lecture de la page impossible (${code}).`,
      );
    }
  }
  return content
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join('')
    .replace(/^```(?:markdown|md)?\n([\s\S]*?)\n```\s*$/m, '$1')
    .trim();
}

export async function importUrl(settings: Settings, input: string, signal?: AbortSignal): Promise<Doc> {
  const url = normalizeUrl(input);
  try {
    const messages: BetaMessageParam[] = [{ role: 'user', content: PROMPT(url.href) }];
    let text = '';
    // pause_turn : le serveur a interrompu un tour long, on le relance tel quel.
    for (let round = 0; round < 4; round++) {
      const stream = client(settings).beta.messages.stream(
        {
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          model: settings.model,
          max_tokens: 32000,
          output_config: { effort: 'low' },
          tools: [{ type: 'web_fetch_20260209', name: 'web_fetch', max_uses: 3, allowed_domains: [url.hostname], max_content_tokens: 60000 }],
          messages,
        },
        { signal },
      );
      const msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') throw new AiError('Le modèle a refusé de lire cette page.');
      text += fetchedText(msg.content);
      if (msg.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: msg.content });
    }
    if (!text) throw new AiError('La page n’a rien renvoyé de lisible.');
    const doc = parseMarkdown(text, url.hostname.replace(/^www\./, ''));
    doc.warnings.push(`Source : ${url.href}`);
    return doc;
  } catch (e) {
    throw explain(e);
  }
}
