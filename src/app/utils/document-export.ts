import { Capacitor, registerPlugin } from '@capacitor/core';

const documents = registerPlugin<{
  save(options: { name: string; text: string }): Promise<{ saved: boolean }>;
}>('DocumentExport');

export async function exportDocument(
  name: string,
  text: string,
  labels?: { saved: string; cancelled: string; download: string },
) {
  if (Capacitor.getPlatform() === 'android') {
    const { saved } = await documents.save({name, text});
    return saved ? (labels?.saved ?? 'File salvato.') : (labels?.cancelled ?? 'Salvataggio annullato.');
  }

  const type = name.endsWith('.json') ? 'application/json' : 'application/x-chess-pgn';
  const url = URL.createObjectURL(new Blob([text], {type}));
  try {
    const anchor = document.createElement('a');
    anchor.download = name;
    anchor.href = url;
    anchor.click();
    return labels?.download ?? 'Download avviato. Verifica il file nei download.';
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
