import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Campo com menu suspenso pesquisável. Mostra a lista de nomes filtrada pelo que se digita
 * (sem diferenciar acentos, em qualquer parte do nome). Se o nome não estiver na lista,
 * o texto digitado continua valendo.
 */
export function BuscaNome({
  value,
  onChange,
  opcoes,
  carregando,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  opcoes: string[];
  carregando?: boolean;
  placeholder?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);

  const exato = opcoes.some((o) => norm(o) === norm(value));
  const filtradas = useMemo(() => {
    const termos = norm(value).split(/\s+/).filter(Boolean);
    if (!termos.length || exato) return opcoes;
    return opcoes.filter((o) => {
      const n = norm(o);
      return termos.every((t) => n.includes(t));
    });
  }, [opcoes, value, exato]);

  useEffect(() => setAtivo(0), [value]);
  useEffect(() => {
    const el = listaRef.current?.children[ativo] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [ativo]);

  const escolher = (n: string) => {
    onChange(n);
    setAberto(false);
  };

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input
        ref={inputRef}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={aberto}
        aria-autocomplete="list"
        onFocus={() => setAberto(true)}
        onBlur={() => setAberto(false)}
        onChange={(e) => {
          onChange(e.target.value);
          setAberto(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setAberto(true);
            setAtivo((a) => Math.min(a + 1, filtradas.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setAtivo((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && aberto && filtradas[ativo]) {
            e.preventDefault();
            escolher(filtradas[ativo]);
          } else if (e.key === 'Escape' && aberto) {
            e.stopPropagation();
            setAberto(false);
          }
        }}
        className="w-full rounded-xl border border-[var(--vg-line)] bg-[var(--vg-raised)] h-10 pl-9 pr-16 text-sm shadow-[inset_0_1px_0_var(--vg-gloss)] text-fg placeholder:text-muted/70 transition-colors focus:border-brand/60 focus:outline-none focus:ring-2 focus:ring-brand/30"
      />
      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
        {value && (
          <button
            type="button"
            aria-label="Limpar"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
            className="rounded-lg p-1 text-muted hover:bg-fg/5 hover:text-fg"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          aria-label="Abrir lista"
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setAberto((a) => !a);
            inputRef.current?.focus();
          }}
          className="rounded-lg p-1 text-muted hover:bg-fg/5 hover:text-fg"
        >
          <ChevronDown className={cn('h-4 w-4 transition', aberto && 'rotate-180')} />
        </button>
      </div>
      {aberto && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-line bg-card shadow-pop backdrop-blur-xl">
          {carregando ? (
            <p className="px-3 py-3 text-[13px] text-muted">Carregando nomes…</p>
          ) : filtradas.length === 0 ? (
            <p className="px-3 py-3 text-[13px] text-muted">
              {value ? <>Ninguém na lista com “{value}”. O texto digitado será salvo assim.</> : 'Lista vazia.'}
            </p>
          ) : (
            <ul ref={listaRef} role="listbox" className="max-h-60 overflow-y-auto py-1">
              {filtradas.map((n, i) => {
                const sel = norm(n) === norm(value);
                return (
                  <li
                    key={n}
                    role="option"
                    aria-selected={sel}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setAtivo(i)}
                    onClick={() => escolher(n)}
                    className={cn(
                      'flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-[13.5px]',
                      i === ativo && 'bg-brand/[0.07]',
                      sel && 'font-semibold text-brand',
                    )}
                  >
                    <span className="truncate">{n}</span>
                    {sel && <Check className="h-4 w-4 shrink-0" />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
