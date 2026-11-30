/**
 * Lançar no Obrasoft: fila do que os responsáveis fizeram no portal e ainda precisa ser
 * registrado no Obrasoft (envio para verificação, pedido de prorrogação, evidência avulsa).
 * Cada cartão traz arquivos para baixar, texto pronto para colar e datas — o admin lança e marca.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, CheckCheck, ClipboardCopy, Download, ExternalLink, FileArchive, Paperclip, RotateCcw, Send, X } from 'lucide-react';
import { api, mensagemErro } from '@/lib/api';
import { cn, fmtData, fmtDataHora } from '@/lib/utils';
import { useTitulo } from '@/hooks/queries';
import { useToast } from '@/components/Toast';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, Textarea } from '@/components/ui';
import { LumaAvatar } from '@/components/Assistente';

export interface ItemLancamento {
  id: string;
  nc_id: number;
  tipo: 'verificacao' | 'prorrogacao' | 'evidencia';
  acao: string;
  titulo: string;
  area: string;
  etapa: string;
  prazo: string | null;
  criado_em: string;
  autor: string;
  data_execucao: string | null;
  prazo_de: string;
  prazo_para: string;
  justificativa: string;
  arquivos: { id: string; nome: string }[];
  texto: string;
  status: 'pendente' | 'lancado' | 'descartado';
  lancado_em: string | null;
  lancado_por: string;
}

export function useLancamentos(ativo = true, incluirLancados = false, naTela = false) {
  return useQuery({
    queryKey: ['lancamentos', incluirLancados],
    queryFn: () => api<{ itens: ItemLancamento[]; pendentes: number }>('lancamentos.listar', { incluirLancados }),
    enabled: ativo,
    staleTime: 2 * 60_000,
    // ao abrir a tela, sempre busca de novo (os envios chegam de outros computadores)
    refetchOnMount: naTela ? 'always' : true,
    refetchInterval: 10 * 60_000,
  });
}

const TOM: Record<ItemLancamento['tipo'], { badge: 'info' | 'warning' | 'neutral'; ponto: string }> = {
  verificacao: { badge: 'info', ponto: 'bg-info' },
  prorrogacao: { badge: 'warning', ponto: 'bg-warning' },
  evidencia: { badge: 'neutral', ponto: 'bg-muted' },
};

const extensao = (nome: string) => (nome.match(/\.[a-z0-9]{1,5}$/i)?.[0] ?? '').toLowerCase();
/** Nome organizado para o arquivo baixado: NC88563_verificacao_1.jpg */
const nomeArquivo = (it: ItemLancamento, i: number, original: string) => `NC${it.nc_id}_${it.tipo}_${i + 1}${extensao(original)}`;

async function buscarArquivo(id: string) {
  const r = await api<{ nome: string; mimeType: string; base64: string }>('baixarAnexo', { id });
  return r;
}

function base64ParaBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function salvarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

/** Baixa os arquivos de um ou vários itens num .zip (uma pasta por NC quando são várias). */
async function baixarZip(itens: ItemLancamento[], progresso?: (feitos: number, total: number) => void) {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const total = itens.reduce((t, i) => t + i.arquivos.length, 0);
  let feitos = 0;
  for (const it of itens) {
    const pasta = itens.length > 1 ? zip.folder(`NC${it.nc_id}`)! : zip;
    for (let i = 0; i < it.arquivos.length; i++) {
      const r = await buscarArquivo(it.arquivos[i].id);
      pasta.file(nomeArquivo(it, i, r.nome || it.arquivos[i].nome), base64ParaBytes(r.base64));
      progresso?.(++feitos, total);
    }
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  salvarBlob(blob, itens.length === 1 ? `NC${itens[0].nc_id}_${itens[0].tipo}.zip` : `Lancamentos_Obrasoft_${new Date().toISOString().slice(0, 10)}.zip`);
}

function BotaoCopiar({ valor, rotulo, className }: { valor: string; rotulo: string; className?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(valor).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        }).catch(() => {});
      }}
      className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium text-muted transition-colors hover:bg-elevated hover:text-fg', ok && 'text-success', className)}
      aria-label={`Copiar ${rotulo}`}
      title={`Copiar ${rotulo}`}
    >
      {ok ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />} {ok ? 'Copiado' : 'Copiar'}
    </button>
  );
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  if (!valor) return null;
  return (
    <div className="flex items-center gap-2 rounded-xl bg-elevated/70 px-3 py-1.5">
      <span className="text-[11.5px] text-muted">{rotulo}</span>
      <span className="tabular text-[13px] font-semibold">{valor}</span>
      <BotaoCopiar valor={valor} rotulo={rotulo} className="-mr-1" />
    </div>
  );
}

function Cartao({ it, selecionado, alternar, marcar, indice }: {
  it: ItemLancamento; selecionado: boolean; alternar: () => void; marcar: (ids: string[], status: ItemLancamento['status']) => void; indice: number;
}) {
  const toast = useToast();
  const [texto, setTexto] = useState(it.texto);
  const [baixando, setBaixando] = useState<string | null>(null);
  const pendente = it.status === 'pendente';
  const tom = TOM[it.tipo] ?? TOM.evidencia;

  async function baixarTudo() {
    setBaixando('Preparando…');
    try {
      await baixarZip([it], (f, t) => setBaixando(`${f}/${t}`));
    } catch (e) {
      toast({ tipo: 'erro', titulo: 'Não foi possível baixar', descricao: mensagemErro(e) });
    } finally {
      setBaixando(null);
    }
  }
  async function baixarUm(i: number) {
    try {
      const r = await buscarArquivo(it.arquivos[i].id);
      salvarBlob(new Blob([base64ParaBytes(r.base64)], { type: r.mimeType }), nomeArquivo(it, i, r.nome || it.arquivos[i].nome));
    } catch (e) {
      toast({ tipo: 'erro', titulo: 'Não foi possível baixar', descricao: mensagemErro(e) });
    }
  }

  return (
    <motion.div layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40, transition: { duration: 0.25 } }} transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1], delay: Math.min(indice, 8) * 0.04 }}>
      <Card className={cn('overflow-hidden transition-shadow', selecionado && 'ring-2 ring-brand/40', !pendente && 'opacity-75')}>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          {pendente && (
            <input type="checkbox" checked={selecionado} onChange={alternar} className="h-4 w-4 cursor-pointer accent-[#E30613]" aria-label={`Selecionar NC ${it.nc_id}`} />
          )}
          <span className={cn('h-2 w-2 rounded-full', tom.ponto)} />
          <span className="tabular text-[16px] font-bold">NC {it.nc_id}</span>
          <BotaoCopiar valor={String(it.nc_id)} rotulo="número da NC" />
          <Badge tom={tom.badge}>{it.acao}</Badge>
          {it.area && <span className="text-[12px] text-muted">{it.area}</span>}
          <span className="ml-auto text-[12px] text-muted">
            {it.autor} · {fmtDataHora(it.criado_em)}
          </span>
        </div>
        <div className="grid gap-5 p-5 lg:grid-cols-[1fr_1.15fr]">
          <div className="min-w-0 space-y-3">
            <p className="text-[14px] font-medium leading-snug">{it.titulo}</p>
            <div className="flex flex-wrap gap-2">
              {it.tipo === 'verificacao' && <Dado rotulo="Data da execução" valor={it.data_execucao ? fmtData(it.data_execucao) : ''} />}
              {it.tipo === 'prorrogacao' && (
                <>
                  <Dado rotulo="Prazo atual" valor={it.prazo_de} />
                  <Dado rotulo="Novo prazo" valor={it.prazo_para} />
                </>
              )}
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[12px] font-semibold text-muted">
                  <Paperclip className="mr-1 inline h-3.5 w-3.5" />
                  {it.arquivos.length ? `${it.arquivos.length} arquivo(s)` : 'Sem arquivos'}
                </span>
                {it.arquivos.length > 1 && (
                  <Button size="sm" variant="secondary" onClick={baixarTudo} loading={!!baixando}>
                    <FileArchive className="h-4 w-4" /> {baixando ?? 'Baixar todos (.zip)'}
                  </Button>
                )}
              </div>
              <ul className="space-y-1">
                {it.arquivos.map((a, i) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => baixarUm(i)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[12.5px] hover:bg-elevated">
                      <Download className="h-3.5 w-3.5 text-muted" />
                      <span className="truncate font-medium">{nomeArquivo(it, i, a.nome)}</span>
                      <span className="truncate text-muted">({a.nome})</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[12px] font-semibold text-muted">Texto para as observações do Obrasoft</span>
              <BotaoCopiar valor={texto} rotulo="texto" />
            </div>
            <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} className="min-h-[110px] text-[13px]" aria-label={`Texto de observação da NC ${it.nc_id}`} />
            {it.tipo === 'prorrogacao' && it.justificativa && <p className="mt-1.5 text-[11.5px] text-muted">Motivo informado pelo responsável: {it.justificativa}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-elevated/40 px-5 py-3">
          <Link to={`/ncs/${it.nc_id}`} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-muted hover:text-fg">
            <ExternalLink className="h-3.5 w-3.5" /> Abrir NC no portal
          </Link>
          <div className="ml-auto flex items-center gap-2">
            {pendente ? (
              <>
                <Button size="sm" variant="ghost" onClick={() => marcar([it.id], 'descartado')} title="Não precisa lançar (ex.: já foi lançado de outro jeito)">
                  <X className="h-4 w-4" /> Descartar
                </Button>
                <Button size="sm" variant="brand" onClick={() => marcar([it.id], 'lancado')}>
                  <CheckCheck className="h-4 w-4" /> Lançado no Obrasoft
                </Button>
              </>
            ) : (
              <>
                <span className="text-[12px] text-muted">
                  {it.status === 'lancado' ? 'Lançado' : 'Descartado'} por {it.lancado_por || '—'} em {it.lancado_em ? fmtDataHora(it.lancado_em) : '—'}
                </span>
                <Button size="sm" variant="ghost" onClick={() => marcar([it.id], 'pendente')}>
                  <RotateCcw className="h-4 w-4" /> Desfazer
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

export default function Lancamentos() {
  useTitulo('Lançar no Obrasoft');
  const toast = useToast();
  const qc = useQueryClient();
  const [verLancados, setVerLancados] = useState(false);
  const q = useLancamentos(true, verLancados, true);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [baixando, setBaixando] = useState<string | null>(null);
  const itens = useMemo(() => q.data?.itens ?? [], [q.data]);
  const pendentes = itens.filter((i) => i.status === 'pendente');
  const contagem = (t: ItemLancamento['tipo']) => pendentes.filter((i) => i.tipo === t).length;

  const m = useMutation({
    mutationFn: ({ ids, status }: { ids: string[]; status: ItemLancamento['status'] }) => api<{ atualizados: number }>('lancamentos.marcar', { ids, status }),
    onSuccess: (r, v) => {
      setSel((s) => new Set([...s].filter((x) => !v.ids.includes(x))));
      qc.invalidateQueries({ queryKey: ['lancamentos'] });
      toast({
        tipo: 'sucesso',
        titulo: v.status === 'lancado' ? `${r.atualizados} marcado(s) como lançado(s)` : v.status === 'descartado' ? 'Item descartado' : 'Voltou para a fila',
      });
    },
    onError: (e) => toast({ tipo: 'erro', titulo: 'Não foi possível atualizar', descricao: mensagemErro(e) }),
  });

  const marcar = (ids: string[], status: ItemLancamento['status']) => m.mutate({ ids, status });
  const alternar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selecionados = pendentes.filter((i) => sel.has(i.id));

  async function baixarSelecionados() {
    setBaixando('Preparando…');
    try {
      await baixarZip(selecionados, (f, t) => setBaixando(`${f}/${t}`));
    } catch (e) {
      toast({ tipo: 'erro', titulo: 'Não foi possível baixar', descricao: mensagemErro(e) });
    } finally {
      setBaixando(null);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Administração"
        title="Lançar no Obrasoft"
        subtitle="O que os responsáveis enviaram pelo portal e ainda precisa ser registrado no Obrasoft. Baixe os arquivos, copie o texto, lance e marque como lançado."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {([['verificacao', 'Enviar para verificação'], ['prorrogacao', 'Prorrogações de prazo'], ['evidencia', 'Evidências avulsas']] as const).map(([t, rot], i) => (
          <motion.div key={t} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}>
            <Card className="flex items-center gap-3 p-4">
              <span className={cn('h-2.5 w-2.5 rounded-full', TOM[t].ponto)} />
              <span className="flex-1 text-[13px] text-muted">{rot}</span>
              <span className="tabular text-[22px] font-bold">{q.data ? contagem(t) : '–'}</span>
            </Card>
          </motion.div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {pendentes.length > 0 && (
          <label className="mr-2 inline-flex cursor-pointer items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#E30613]"
              checked={selecionados.length > 0 && selecionados.length === pendentes.length}
              onChange={(e) => setSel(e.target.checked ? new Set(pendentes.map((i) => i.id)) : new Set())}
            />
            Selecionar todos
          </label>
        )}
        <AnimatePresence>
          {selecionados.length > 0 && (
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={baixarSelecionados} loading={!!baixando}>
                <FileArchive className="h-4 w-4" /> {baixando ?? `Baixar arquivos de ${selecionados.length} (.zip)`}
              </Button>
              <Button size="sm" variant="brand" onClick={() => marcar(selecionados.map((i) => i.id), 'lancado')} loading={m.isPending}>
                <CheckCheck className="h-4 w-4" /> Marcar {selecionados.length} como lançado(s)
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
        <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-[13px] text-muted">
          <input type="checkbox" className="h-4 w-4" checked={verLancados} onChange={(e) => setVerLancados(e.target.checked)} />
          Mostrar lançados nos últimos 30 dias
        </label>
      </div>

      {q.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      ) : q.isError ? (
        <Card>
          <ErrorState mensagem={mensagemErro(q.error)} onRetry={() => q.refetch()} />
        </Card>
      ) : !itens.length ? (
        <Card>
          <EmptyState
            icon={<LumaAvatar className="h-10 w-10" />}
            title="Nada para lançar no Obrasoft"
            description="Quando um responsável enviar uma NC para verificação, pedir prorrogação ou anexar evidência, ela aparece aqui com tudo pronto."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <AnimatePresence initial={false}>
            {itens.map((it, i) => (
              <Cartao key={it.id} it={it} indice={i} selecionado={sel.has(it.id)} alternar={() => alternar(it.id)} marcar={marcar} />
            ))}
          </AnimatePresence>
        </div>
      )}

      <p className="mt-6 flex items-center gap-2 text-[12px] text-muted">
        <Send className="h-3.5 w-3.5" /> O texto de cada tipo pode ser ajustado em Configurações › Textos para o Obrasoft.
      </p>
    </div>
  );
}
