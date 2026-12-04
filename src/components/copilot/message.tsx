"use client";

import { useState } from "react";
import type { Message } from "ai";
import { Check, Copy, Loader2, ScanSearch, ThumbsDown, ThumbsUp, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TOOL_LABELS, type CopilotToolCall } from "@/lib/copilot";
import { Markdown } from "./markdown";
import { ASSISTANT_NAME, YukiAvatar } from "./yuki-avatar";

export type MessageMeta = {
  serverId?: string | null;
  toolCalls?: CopilotToolCall[] | null;
  feedback?: number | null;
};

type Props = {
  message: Message;
  meta?: MessageMeta;
  isLast: boolean;
  busy: boolean;
  onConfirmPlate: (plate: string) => void;
  onFeedback: (serverId: string, value: 1 | -1) => void;
};

type PlateRequest = { placa: string; custo: string; saldo?: string };

function plateRequest(message: Message, meta?: MessageMeta): PlateRequest | null {
  for (const inv of message.toolInvocations ?? []) {
    if (inv.toolName !== "consultarPlaca" || inv.state !== "result") continue;
    const r = inv.result as { precisaConfirmacao?: boolean; placa?: string; custo?: string; saldo?: string };
    if (r?.precisaConfirmacao && r.placa) return { placa: r.placa, custo: r.custo ?? "R$ 0,10", saldo: r.saldo };
  }
  const saved = meta?.toolCalls?.find((t) => t.name === "consultarPlaca" && t.summary === "aguardando confirmação");
  const placa = saved?.args?.placa;
  return typeof placa === "string" ? { placa, custo: "R$ 0,10" } : null;
}

function ToolChips({ message, meta }: { message: Message; meta?: MessageMeta }) {
  const saved = meta?.toolCalls ?? null;
  const live = message.toolInvocations ?? [];
  if (!saved?.length && !live.length) return null;
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {saved?.length
        ? saved.map((t, i) => (
            <span
              key={`${t.name}-${i}`}
              title={t.ms != null ? `${t.summary ?? ""} · ${t.ms} ms` : (t.summary ?? undefined)}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
                t.ok === false ? "border-destructive/40 text-destructive" : "text-muted-foreground"
              )}
            >
              <Wrench className="h-3 w-3" />
              {TOOL_LABELS[t.name] ?? t.name}
              {t.summary ? <span className="opacity-70">· {t.summary}</span> : null}
            </span>
          ))
        : live.map((inv) => (
            <span
              key={inv.toolCallId}
              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground"
            >
              {inv.state === "result" ? <Check className="h-3 w-3" /> : <Loader2 className="h-3 w-3 animate-spin" />}
              {TOOL_LABELS[inv.toolName] ?? inv.toolName}
            </span>
          ))}
    </div>
  );
}

export function ChatMessage({ message, meta, isLast, busy, onConfirmPlate, onFeedback }: Props) {
  const [copied, setCopied] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [vote, setVote] = useState<number | null>(meta?.feedback ?? null);

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground">
          {message.content}
        </div>
      </div>
    );
  }

  const plate = isLast && !busy && !dismissed ? plateRequest(message, meta) : null;
  const serverId = meta?.serverId ?? null;
  const thinking = busy && isLast && !message.content && !(message.toolInvocations?.length);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* sem permissão de área de transferência */
    }
  }

  return (
    <div className="flex gap-3">
      <YukiAvatar className="mt-0.5 h-9 w-9" />
      <div className="min-w-0 flex-1">
        <p className="mb-1 text-xs font-semibold text-foreground">{ASSISTANT_NAME}</p>
        <ToolChips message={message} meta={meta} />
        {thinking ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Yuki está analisando…
          </p>
        ) : (
          message.content && <Markdown text={message.content} />
        )}

        {plate && (
          <div className="mt-3 rounded-lg border bg-muted/40 p-3 text-sm">
            <p className="flex items-center gap-2 font-medium">
              <ScanSearch className="h-4 w-4" /> Consultar a placa {plate.placa}?
            </p>
            <p className="mt-1 text-muted-foreground">
              A consulta é paga: {plate.custo}
              {plate.saldo ? ` · saldo ${plate.saldo}` : ""}.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => onConfirmPlate(plate.placa)}>
                Consultar ({plate.custo})
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setDismissed(true)}>
                Agora não
              </Button>
            </div>
          </div>
        )}

        {!busy || !isLast ? (
          message.content ? (
            <div className="mt-2 flex items-center gap-1 text-muted-foreground">
              <button
                type="button"
                onClick={copy}
                className="rounded p-1.5 hover:bg-muted"
                aria-label="Copiar resposta"
                title="Copiar"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              {serverId && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setVote(1);
                      onFeedback(serverId, 1);
                    }}
                    className={cn("rounded p-1.5 hover:bg-muted", vote === 1 && "text-foreground")}
                    aria-label="Resposta útil"
                    aria-pressed={vote === 1}
                    title="Útil"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVote(-1);
                      onFeedback(serverId, -1);
                    }}
                    className={cn("rounded p-1.5 hover:bg-muted", vote === -1 && "text-foreground")}
                    aria-label="Resposta não útil"
                    aria-pressed={vote === -1}
                    title="Não útil"
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          ) : null
        ) : null}
      </div>
    </div>
  );
}
