"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useChat, type Message } from "ai/react";
import { toast } from "sonner";
import { ASSISTANT_NAME, YukiAvatar } from "@/components/copilot/yuki-avatar";
import {
  ArrowUp,
  Loader2,
  MessagesSquare,
  Sparkles,
  Square,
} from "lucide-react";
import { YukiIntro } from "@/components/copilot/yuki-intro";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ConversationList } from "@/components/copilot/conversation-list";
import { ChatMessage, type MessageMeta } from "@/components/copilot/message";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { getValidStoredToken } from "@/lib/auth-token";
import {
  SUGGESTED_QUESTIONS,
  friendlyChatError,
  isCopilotEnabledFor,
  type CopilotConversation,
  type CopilotSavedData,
} from "@/lib/copilot";

const INTRO_KEY = "copiloto.intro";

function setUrlConversation(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("c", id);
  else url.searchParams.delete("c");
  window.history.replaceState(null, "", url.toString());
}

function CopilotPage() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const [conversations, setConversations] = useState<
    CopilotConversation[] | null
  >(null);
  const [convId, setConvId] = useState<string | null>(null);
  const [loadingConv, setLoadingConv] = useState(false);
  const [meta, setMeta] = useState<Record<string, MessageMeta>>({});
  const [listOpen, setListOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(true);
  useEffect(() => {
    if (localStorage.getItem(INTRO_KEY) === "hidden") setIntroOpen(false);
  }, []);
  const toggleIntro = (open: boolean) => {
    setIntroOpen(open);
    localStorage.setItem(INTRO_KEY, open ? "shown" : "hidden");
  };
  const [input, setInput] = useState("");
  const convIdRef = useRef<string | null>(null);
  const processedData = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const token = getValidStoredToken();

  const chat = useChat({
    api: "/api/copiloto/chat",
    id: "copiloto",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    experimental_prepareRequestBody: ({ messages, requestBody }) => {
      const body = (requestBody ?? {}) as {
        conversationId?: string;
        confirmedPlate?: string;
      };
      const lastUser = [...messages].reverse().find((m) => m.role === "user");
      return {
        conversationId: body.conversationId ?? convIdRef.current,
        text: lastUser?.content ?? "",
        confirmedPlate: body.confirmedPlate ?? null,
      };
    },
    onError: (err) => toast.error(friendlyChatError(err)),
  });
  const busy = chat.status === "submitted" || chat.status === "streaming";

  const loadList = useCallback(async () => {
    try {
      setConversations(await api.copilot.listar());
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Falha ao carregar conversas",
      );
      setConversations([]);
    }
  }, []);

  const openConversation = useCallback(
    async (id: string | null) => {
      chat.stop();
      convIdRef.current = id;
      setConvId(id);
      setUrlConversation(id);
      setListOpen(false);
      processedData.current = 0;
      chat.setData(undefined);
      if (!id) {
        chat.setMessages([]);
        setMeta({});
        inputRef.current?.focus();
        return;
      }
      setLoadingConv(true);
      try {
        const detail = await api.copilot.obter(id);
        const msgs: Message[] = detail.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: new Date(m.createdAt),
        }));
        const nextMeta: Record<string, MessageMeta> = {};
        for (const m of detail.messages) {
          if (m.role === "assistant")
            nextMeta[m.id] = {
              serverId: m.id,
              toolCalls: m.toolCalls,
              feedback: m.feedback,
            };
        }
        chat.setMessages(msgs);
        setMeta(nextMeta);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Conversa não encontrada",
        );
        convIdRef.current = null;
        setConvId(null);
        setUrlConversation(null);
        chat.setMessages([]);
      } finally {
        setLoadingConv(false);
      }
    },
    // chat.* são estáveis o bastante; incluir chat recriaria a função a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Primeira carga: lista + conversa do link (?c=).
  useEffect(() => {
    void loadList();
    const fromUrl = searchParams.get("c");
    if (fromUrl) void openConversation(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fim de cada resposta: o almotos-ai manda {type:"saved"} com o id gravado, o título e as tools.
  useEffect(() => {
    const items = (chat.data ?? []) as unknown[];
    if (items.length <= processedData.current) return;
    const fresh = items.slice(processedData.current);
    processedData.current = items.length;
    const saved = fresh
      .reverse()
      .find(
        (d): d is CopilotSavedData =>
          !!d &&
          typeof d === "object" &&
          (d as CopilotSavedData).type === "saved",
      );
    if (!saved) return;
    const lastAssistant = [...chat.messages]
      .reverse()
      .find((m) => m.role === "assistant");
    if (lastAssistant) {
      setMeta((prev) => ({
        ...prev,
        [lastAssistant.id]: {
          serverId: saved.assistantMessageId,
          toolCalls: saved.tools,
        },
      }));
    }
    setConversations((prev) => {
      if (!prev) return prev;
      const now = new Date().toISOString();
      const updated = prev.map((c) =>
        c.id === saved.conversationId
          ? { ...c, title: saved.title ?? c.title, lastMessageAt: now }
          : c,
      );
      return [...updated].sort((a, b) =>
        a.pinned !== b.pinned
          ? a.pinned
            ? -1
            : 1
          : b.lastMessageAt.localeCompare(a.lastMessageAt),
      );
    });
  }, [chat.data, chat.messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.messages, chat.status]);

  async function send(text: string, confirmedPlate?: string) {
    const content = text.trim();
    if (!content || busy) return;
    let id = convIdRef.current;
    if (!id) {
      try {
        const created = await api.copilot.criar();
        id = created.id;
        convIdRef.current = id;
        setConvId(id);
        setUrlConversation(id);
        // Fixadas continuam no topo; a nova entra logo abaixo delas.
        setConversations((prev) => {
          const all = prev ?? [];
          return [
            ...all.filter((c) => c.pinned),
            created,
            ...all.filter((c) => !c.pinned),
          ];
        });
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Falha ao criar a conversa",
        );
        return;
      }
    }
    setInput("");
    await chat.append(
      { role: "user", content },
      { body: { conversationId: id, confirmedPlate } },
    );
  }

  async function rename(id: string, title: string) {
    try {
      const updated = await api.copilot.atualizar(id, { title });
      setConversations(
        (prev) => prev?.map((c) => (c.id === id ? updated : c)) ?? prev,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao renomear");
    }
  }

  async function togglePin(c: CopilotConversation) {
    try {
      await api.copilot.atualizar(c.id, { pinned: !c.pinned });
      await loadList();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao fixar");
    }
  }

  async function remove(id: string) {
    try {
      await api.copilot.apagar(id);
      setConversations((prev) => prev?.filter((c) => c.id !== id) ?? prev);
      if (convIdRef.current === id) void openConversation(null);
      toast.success("Conversa apagada");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao apagar");
    }
  }

  async function feedback(serverId: string, value: 1 | -1) {
    try {
      await api.copilot.feedback(serverId, value);
      toast.success(
        value === 1
          ? "Obrigado pelo retorno"
          : "Anotado. Isso ajuda o Yuki a melhorar.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao registrar");
    }
  }

  if (user && !isCopilotEnabledFor(user.role)) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <Sparkles className="mx-auto h-8 w-8 text-muted-foreground" />
        <h1 className="mt-3 text-xl font-semibold">
          Consultor Yuki indisponível
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          O Consultor Yuki ainda não foi liberado para o seu perfil.
        </p>
      </div>
    );
  }

  const list = (
    <ConversationList
      conversations={conversations}
      activeId={convId}
      onSelect={(id) => void openConversation(id)}
      onNew={() => void openConversation(null)}
      onRename={(id, title) => void rename(id, title)}
      onTogglePin={(c) => void togglePin(c)}
      onDelete={(id) => void remove(id)}
    />
  );
  const lastId = chat.messages[chat.messages.length - 1]?.id;
  const empty = chat.messages.length === 0 && !loadingConv;

  return (
    <div className="flex h-[calc(100dvh-6rem)] min-h-[560px] flex-col gap-4 md:h-[calc(100dvh-3rem)] lg:h-[calc(100dvh-4rem)]">
      <YukiIntro
        expanded={introOpen}
        onToggle={() => toggleIntro(!introOpen)}
      />
      <div className="flex min-h-0 flex-1 gap-6">
        <aside className="hidden w-64 shrink-0 lg:block">{list}</aside>

        <Sheet open={listOpen} onOpenChange={setListOpen}>
          <SheetContent side="left" className="w-[85vw] max-w-sm">
            <SheetHeader>
              <SheetTitle>Conversas</SheetTitle>
              <SheetDescription className="sr-only">
                Suas conversas salvas com o Consultor Yuki
              </SheetDescription>
            </SheetHeader>
            {list}
          </SheetContent>
        </Sheet>

        <section className="flex min-w-0 flex-1 flex-col rounded-2xl border bg-card">
          <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="lg:hidden"
                onClick={() => setListOpen(true)}
                aria-label="Abrir conversas"
              >
                <MessagesSquare className="h-5 w-5" />
              </Button>
              <h2 className="truncate text-base font-semibold">
                {conversations?.find((c) => c.id === convId)?.title ??
                  "Nova conversa"}
              </h2>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6">
            {loadingConv ? (
              <div className="flex h-full items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : empty ? (
              <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center">
                <YukiAvatar className="h-20 w-20" />
                <p className="mt-3 text-sm font-medium text-muted-foreground">
                  {ASSISTANT_NAME}
                </p>
                <h2 className="mt-1 text-xl font-semibold">
                  Olá! O que você quer saber da loja?
                </h2>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  Estoque, margem, FIPE, placa e financeiro, com os números do
                  sistema. Ele não muda preço nem cadastro.
                </p>
                <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void send(q)}
                      className="rounded-xl border px-4 py-3 text-left text-sm transition-colors hover:bg-muted/60"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-6">
                {chat.messages.map((m) => (
                  <ChatMessage
                    key={m.id}
                    message={m}
                    meta={meta[m.id]}
                    isLast={m.id === lastId}
                    busy={busy}
                    onConfirmPlate={(plate) =>
                      void send(
                        `Pode consultar a placa ${plate} (confirmado, R$ 0,10).`,
                        plate,
                      )
                    }
                    onFeedback={(id, value) => void feedback(id, value)}
                  />
                ))}
                {chat.status === "submitted" &&
                  chat.messages[chat.messages.length - 1]?.role === "user" && (
                    <p className="flex items-center gap-2 pl-10 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" /> Pensando…
                    </p>
                  )}
                {chat.error && !busy && (
                  <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                    {friendlyChatError(chat.error)}
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          <form
            className="border-t p-3 md:p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border bg-background px-3 py-2 focus-within:ring-2 focus-within:ring-ring">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
                rows={1}
                maxLength={4000}
                placeholder="Pergunte sobre estoque, preços, FIPE, placa ou financeiro…"
                aria-label="Pergunta para o Consultor Yuki"
                className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
              />
              {busy ? (
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  onClick={() => chat.stop()}
                  aria-label="Parar"
                >
                  <Square className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="icon"
                  disabled={!input.trim()}
                  aria-label="Enviar"
                >
                  <ArrowUp className="h-4 w-4" />
                </Button>
              )}
            </div>
            <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-muted-foreground">
              O Yuki pode errar. Confira os números na ficha da moto antes de
              decidir.
            </p>
          </form>
        </section>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <CopilotPage />
    </Suspense>
  );
}
