/** Configurações › E-mails: cota do dia, conta que envia, teste na hora e últimas falhas. */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, RefreshCw } from 'lucide-react';
import { api, mensagemErro } from '@/lib/api';
import { fmtDataHora } from '@/lib/utils';
import { Aviso, Button, Card, CardHeader, Skeleton } from '@/components/ui';

interface Diagnostico {
  cota: number;
  conta: string;
  appUrl: string;
  falhas: { data: string; para: string; assunto: string; erro: string }[];
}

export function DiagnosticoEmail({ className }: { className?: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['email.diagnostico'], queryFn: () => api<Diagnostico>('email.diagnostico'), staleTime: 30_000 });
  const [teste, setTeste] = useState<{ tom: 'success' | 'danger'; t: string } | null>(null);
  const [testando, setTestando] = useState(false);

  async function testar() {
    setTestando(true);
    setTeste(null);
    try {
      const r = await api<{ ok: boolean; para: string; erro?: string; cota: number }>('email.testar');
      setTeste(
        r.ok
          ? { tom: 'success', t: `O Google aceitou o envio para ${r.para}. Se não chegar em alguns minutos, procure no Spam/Lixo eletrônico — aí o bloqueio é do lado de quem recebe.` }
          : { tom: 'danger', t: `O Google recusou o envio: ${r.erro}` },
      );
    } catch (e) {
      setTeste({ tom: 'danger', t: mensagemErro(e) });
    } finally {
      setTestando(false);
      qc.invalidateQueries({ queryKey: ['email.diagnostico'] });
    }
  }

  const d = q.data;
  return (
    <Card className={className}>
      <CardHeader
        title="E-mails"
        description="Situação do envio de e-mails do portal (convites, senhas, avisos e relatórios)."
        action={
          <Button size="sm" variant="ghost" onClick={() => q.refetch()} aria-label="Atualizar">
            <RefreshCw className="h-4 w-4" />
          </Button>
        }
      />
      <div className="space-y-4 p-5 pt-4">
        {q.isLoading ? (
          <Skeleton className="h-20" />
        ) : q.isError ? (
          <Aviso tom="danger">{mensagemErro(q.error)}</Aviso>
        ) : d ? (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-elevated/70 px-4 py-3">
                <p className="text-[12px] text-muted">E-mails que ainda podem sair hoje</p>
                <p className={`tabular text-[22px] font-bold ${d.cota < 1 ? 'text-danger' : d.cota < 15 ? 'text-warning' : ''}`}>{d.cota}</p>
              </div>
              <div className="rounded-xl bg-elevated/70 px-4 py-3 sm:col-span-2">
                <p className="text-[12px] text-muted">Conta que envia</p>
                <p className="truncate text-[14px] font-semibold">{d.conta || '—'}</p>
                <p className="truncate text-[12px] text-muted">Links dos e-mails: {d.appUrl || 'endereço do site não configurado'}</p>
              </div>
            </div>
            {d.cota < 1 && (
              <Aviso tom="danger">
                A cota diária de e-mails do Google acabou. Nenhum e-mail sai até ela ser renovada (em até 24 horas). Contas Gmail gratuitas podem enviar para cerca de 100 destinatários por dia; contas Google Workspace, bem mais.
              </Aviso>
            )}
            {!d.appUrl && <Aviso tom="warning">Preencha o “Endereço do site” acima: sem ele, convites e “Esqueci minha senha” não são enviados.</Aviso>}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={testar} loading={testando}>
                <Mail className="h-4 w-4" /> Enviar e-mail de teste para mim
              </Button>
            </div>
            {teste && <Aviso tom={teste.tom}>{teste.t}</Aviso>}
            <div>
              <p className="mb-1.5 text-[12px] font-semibold text-muted">Últimas falhas de envio</p>
              {d.falhas.length ? (
                <ul className="divide-y divide-line/60 rounded-xl border border-line">
                  {d.falhas.map((f, i) => (
                    <li key={i} className="px-3 py-2 text-[12.5px]">
                      <span className="text-muted">{fmtDataHora(f.data)}</span> · <b>{f.para}</b> · {f.assunto}
                      <p className="text-danger">{f.erro}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-muted">Nenhuma falha registrada.</p>
              )}
            </div>
          </>
        ) : null}
      </div>
    </Card>
  );
}
