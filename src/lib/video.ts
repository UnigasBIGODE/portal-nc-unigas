import { api, arquivoParaBase64 } from './api';

/** Vídeos vão em partes direto para o Drive; demais arquivos seguem o envio normal (até 10 MB). */
export const MAX_VIDEO = 200 * 1024 * 1024;

const EXT_VIDEO = /\.(mp4|mov|m4v|webm|3gp|3g2|avi|mkv|mpe?g|wmv)$/i;
export const ehVideo = (f: { type?: string; name?: string }) => /^video\//i.test(f.type || '') || EXT_VIDEO.test(f.name || '');

const mimeVideo = (f: File) => (/^video\//i.test(f.type) ? f.type : /\.mov$/i.test(f.name) ? 'video/quicktime' : /\.webm$/i.test(f.name) ? 'video/webm' : 'video/mp4');

export interface AnexoEnviado {
  id: string;
  nome_arquivo: string;
}

async function comRetentativa<T>(fn: () => Promise<T>, tentativas = 3): Promise<T> {
  let ultimo: unknown;
  for (let i = 0; i < tentativas; i++) {
    try {
      return await fn();
    } catch (e) {
      ultimo = e;
      // erro de validação/permissão não melhora tentando de novo
      const cod = (e as { code?: string })?.code;
      if (cod && !['INTERNO', 'REDE', 'TEMPO', 'RESPOSTA', 'OCUPADO'].includes(cod)) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw ultimo;
}

/**
 * Envia um vídeo em partes de 8 MB. `onProgresso` recebe de 0 a 1.
 * avulso = true quando vem do botão "Anexar" (entra sozinho na fila do Obrasoft como evidência).
 */
export async function enviarVideo(
  ncId: number,
  arquivo: File,
  opcoes: { tipo?: 'fechamento' | 'prorrogacao'; avulso?: boolean; onProgresso?: (p: number) => void } = {},
): Promise<AnexoEnviado> {
  if (arquivo.size > MAX_VIDEO) throw new Error(`${arquivo.name} passa de 200 MB.`);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('Vídeos precisam de internet para enviar. Tente quando o sinal voltar.');
  const ini = await api<{ upload_id: string; tamanho_parte: number }>('video.iniciar', {
    nc_id: ncId,
    nome: arquivo.name,
    mimeType: mimeVideo(arquivo),
    tamanho: arquivo.size,
    tipo: opcoes.tipo,
    avulso: !!opcoes.avulso,
  });
  let pos = 0;
  opcoes.onProgresso?.(0);
  for (;;) {
    const parte = arquivo.slice(pos, pos + ini.tamanho_parte);
    const base64 = await arquivoParaBase64(parte);
    const inicio = pos;
    const r = await comRetentativa(() =>
      api<{ concluido: boolean; recebido: number; anexo?: AnexoEnviado }>('video.parte', { upload_id: ini.upload_id, inicio, base64 }),
    );
    opcoes.onProgresso?.(Math.min(1, r.recebido / arquivo.size));
    if (r.concluido && r.anexo) return r.anexo;
    if (r.recebido <= pos) throw new Error('O envio do vídeo não avançou. Tente de novo.');
    pos = r.recebido;
  }
}

function base64ParaBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Baixa um anexo inteiro; arquivos grandes (vídeos) vêm em partes. */
export async function baixarAnexoBytes(id: string, onProgresso?: (p: number) => void): Promise<{ nome: string; mimeType: string; bytes: Uint8Array<ArrayBuffer> }> {
  const r = await api<{ nome: string; mimeType: string; base64?: string; partes?: boolean; tamanho?: number; tamanho_parte?: number }>('baixarAnexo', { id });
  if (!r.partes) return { nome: r.nome, mimeType: r.mimeType, bytes: base64ParaBytes(r.base64 || '') };
  const total = r.tamanho || 0;
  const passo = r.tamanho_parte || 8 * 1024 * 1024;
  const saida = new Uint8Array(total);
  for (let i = 0; i < total; i += passo) {
    const inicio = i;
    const p = await comRetentativa(() => api<{ base64: string }>('anexo.parte', { id, inicio }));
    const b = base64ParaBytes(p.base64);
    saida.set(b.subarray(0, Math.max(0, total - inicio)), inicio);
    onProgresso?.(Math.min(1, (inicio + b.length) / total));
  }
  return { nome: r.nome, mimeType: r.mimeType, bytes: saida };
}

export function salvarBytes(bytes: Uint8Array<ArrayBuffer>, nome: string, mime: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
