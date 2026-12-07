"use client";

import {
  BarChart3,
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Lock,
  ScanSearch,
  Tag,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ASSISTANT_NAME, YukiAvatar } from "./yuki-avatar";

const CAPABILITIES = [
  { icon: TrendingUp, label: "Prioridade de venda" },
  { icon: Clock, label: "Motos paradas" },
  { icon: Tag, label: "Espaço para desconto" },
  { icon: Calculator, label: "Preço FIPE e histórico" },
  { icon: ScanSearch, label: "Consulta de placa" },
  { icon: BarChart3, label: "Resumo financeiro" },
  { icon: BookOpen, label: "Dúvidas do sistema" },
  { icon: FileText, label: "Documentação e dúvidas gerais" },
];

/**
 * Cabeçalho da aba: apresenta o Consultor Yuki e o que ele faz.
 * Recolhido, vira uma linha com foto, nome e resumo; o botão alterna.
 */
export function YukiIntro({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  return (
    <header className="shrink-0 rounded-2xl border bg-card px-4 py-3 md:px-5">
      <div className="flex items-center gap-3">
        <YukiAvatar className={cn("transition-all", expanded ? "h-14 w-14" : "h-9 w-9")} />
        <div className="min-w-0 flex-1">
          <h1 className={cn("font-semibold", expanded ? "text-xl" : "text-base")}>{ASSISTANT_NAME}</h1>
          <p className={cn("text-sm text-muted-foreground", !expanded && "truncate")}>
            {expanded
              ? "Assistente de IA da AL Motos. Responde com os números da loja (estoque, vendas, custos, FIPE e placas) e a fonte de cada um, explica como usar o sistema e tira dúvidas gerais, como documentação de moto, anúncios e atendimento."
              : "Assistente de IA da loja · números, dúvidas do sistema e gerais"}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted"
        >
          {expanded ? "Recolher" : "O que ele faz"}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-3 md:pl-[4.25rem]">
          <ul className="flex flex-wrap gap-1.5">
            {CAPABILITIES.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-xs text-muted-foreground"
              >
                <Icon className="h-3.5 w-3.5 text-brand" />
                {label}
              </li>
            ))}
          </ul>
          <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
            <Lock className="mt-0.5 h-3 w-3 shrink-0" />
            Só consulta: não muda preço, promoção nem cadastro, e não mostra CPF, telefone ou endereço. A consulta de
            placa de fora da loja custa R$ 0,10 e só roda depois que você confirma.
          </p>
        </div>
      )}
    </header>
  );
}
