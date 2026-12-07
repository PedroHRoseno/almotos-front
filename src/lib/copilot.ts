/** Copiloto (ADR-006): tipos e utilitários do chat interno de IA. */

export type CopilotToolCall = {
  name: string;
  args?: Record<string, unknown>;
  summary?: string | null;
  ok?: boolean;
  ms?: number | null;
};

export type CopilotConversation = {
  id: string;
  title: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string;
};

export type CopilotMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCalls?: CopilotToolCall[] | null;
  model?: string | null;
  feedback?: number | null;
  createdAt: string;
};

export type CopilotConversationDetail = CopilotConversation & { messages: CopilotMessage[] };

/** Dado extra que o almotos-ai manda no fim de cada resposta (writeData). */
export type CopilotSavedData = {
  type: "saved";
  conversationId: string;
  assistantMessageId: string | null;
  title: string | null;
  tools: CopilotToolCall[];
};

export const TOOL_LABELS: Record<string, string> = {
  analisarEstoque: "Estoque",
  historicoVendas: "Histórico de vendas",
  consultarFipe: "FIPE",
  buscarMotoDaLoja: "Cadastro da loja",
  resumoFinanceiro: "Financeiro",
  consultarPlaca: "Placa (paga)",
};

export const SUGGESTED_QUESTIONS = [
  "Quais motos devem ser prioridade de venda?",
  "Quais motos têm mais espaço para desconto em relação à FIPE?",
  "Motos paradas há mais de 60 dias",
  "Quanto lucramos este mês comparado ao mês passado?",
  "Qual o preço de uma Fan 160 2020?",
  "Como registro a venda de uma moto consignada?",
  "Que documentos preciso para transferir uma moto?",
];

/**
 * Flag de liberação: "true" = ADMIN e USER; "admin" = só ADMIN (1ª semana);
 * vazio/"false" = escondido. FINANCE nunca vê.
 */
export function isCopilotEnabledFor(role?: string | null): boolean {
  const flag = (process.env.NEXT_PUBLIC_COPILOT_ENABLED ?? "").trim().toLowerCase();
  if (!role || role === "FINANCE") return false;
  if (flag === "true") return role === "ADMIN" || role === "USER";
  if (flag === "admin") return role === "ADMIN";
  return false;
}

/** Erro do BFF/almotos-ai vem como JSON {"error": "..."}; mostra só a frase. */
export function friendlyChatError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    /* não é JSON */
  }
  return raw && raw.length < 200 ? raw : "Não consegui responder agora. Tente de novo.";
}

type Group = { label: string; items: CopilotConversation[] };

/** Fixadas, Hoje, Últimos 7 dias, Mais antigas (pela última mensagem, horário local). */
export function groupConversations(list: CopilotConversation[], now = new Date()): Group[] {
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const weekAgo = startToday - 6 * 86_400_000;
  const groups: Group[] = [
    { label: "Fixadas", items: [] },
    { label: "Hoje", items: [] },
    { label: "Últimos 7 dias", items: [] },
    { label: "Mais antigas", items: [] },
  ];
  for (const c of list) {
    // O backend devolve UTC sem fuso.
    const at = Date.parse(c.lastMessageAt.endsWith("Z") ? c.lastMessageAt : `${c.lastMessageAt}Z`);
    if (c.pinned) groups[0].items.push(c);
    else if (at >= startToday) groups[1].items.push(c);
    else if (at >= weekAgo) groups[2].items.push(c);
    else groups[3].items.push(c);
  }
  return groups.filter((g) => g.items.length > 0);
}
