/**
 * Proteção do portal inteiro: se algum erro escapar (ex.: dado guardado no navegador num
 * formato antigo), em vez de página em branco o portal limpa os dados guardados e recarrega
 * sozinho uma vez. Se o erro continuar, mostra um aviso com botões para recuperar.
 */
import { Component, type ReactNode } from 'react';
import { limparDadosGuardados } from '@/lib/cacheLocal';

const MARCA = 'unigas_recuperado';

export class ProtecaoGeral extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null };
  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }
  componentDidCatch(erro: Error) {
    console.error('[Portal NC] erro geral:', erro);
    try {
      if (!sessionStorage.getItem(MARCA)) {
        sessionStorage.setItem(MARCA, '1');
        limparDadosGuardados();
        window.location.reload();
      }
    } catch {
      /* ignora */
    }
  }
  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, fontFamily: 'Manrope Variable, Inter, system-ui, sans-serif' }}>
        <div style={{ maxWidth: 420, textAlign: 'center' }}>
          <img src="./logo-light.png" alt="Unigás" style={{ width: 150, margin: '0 auto 20px' }} />
          <p style={{ fontSize: 18, fontWeight: 700 }}>Não foi possível abrir o portal</p>
          <p style={{ marginTop: 8, fontSize: 13, color: '#666C7A' }}>
            Clique em "Recuperar" para limpar os dados guardados neste navegador e abrir de novo. Se continuar, avise o administrador.
          </p>
          <div style={{ marginTop: 20, display: 'flex', gap: 8, justifyContent: 'center' }}>
            <button
              onClick={() => {
                limparDadosGuardados();
                try { sessionStorage.removeItem(MARCA); } catch { /* ignora */ }
                window.location.reload();
              }}
              style={{ borderRadius: 999, background: '#E30613', color: '#fff', padding: '9px 20px', fontSize: 13, fontWeight: 600, border: 0, cursor: 'pointer' }}
            >
              Recuperar
            </button>
            <button
              onClick={() => window.location.reload()}
              style={{ borderRadius: 999, background: 'transparent', color: '#111318', padding: '9px 20px', fontSize: 13, fontWeight: 600, border: '1px solid #E6E8EC', cursor: 'pointer' }}
            >
              Recarregar
            </button>
          </div>
          <p style={{ marginTop: 16, fontSize: 11, color: '#999' }}>{String(this.state.erro?.message || '')}</p>
        </div>
      </div>
    );
  }
}

/** Depois de abrir bem, libera uma nova recuperação automática no futuro. */
export function marcarAberturaOk() {
  setTimeout(() => {
    try { sessionStorage.removeItem(MARCA); } catch { /* ignora */ }
  }, 10_000);
}
