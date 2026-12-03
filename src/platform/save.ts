import { platform } from './index';
import { toast } from './notify';

/** Enregistre un export : téléchargement (web), boîte « Enregistrer sous » (ordinateur), dossier Documents (Android). */
export async function saveBlob(blob: Blob, name: string): Promise<void> {
  try {
    const r = await platform.saveExport(blob, name);
    if (!r || platform.kind === 'web') return;
    const actions = [
      ...(r.open ? [{ label: 'Ouvrir', run: r.open }] : []),
      ...(r.reveal ? [{ label: 'Afficher dans le dossier', run: r.reveal }] : []),
      ...(r.share ? [{ label: 'Partager', run: r.share }] : []),
    ];
    toast(`Exporté : ${r.label}`, { tone: 'ok', actions });
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Export impossible.', { tone: 'err' });
  }
}
