"use client";

import { useState } from "react";
import { MoreHorizontal, Pencil, Pin, PinOff, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { groupConversations, type CopilotConversation } from "@/lib/copilot";

type Props = {
  conversations: CopilotConversation[] | null;
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onTogglePin: (c: CopilotConversation) => void;
  onDelete: (id: string) => void;
};

export function ConversationList({ conversations, activeId, onSelect, onNew, onRename, onTogglePin, onDelete }: Props) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [toDelete, setToDelete] = useState<CopilotConversation | null>(null);

  const filtered = (conversations ?? []).filter((c) =>
    query.trim() ? c.title.toLowerCase().includes(query.trim().toLowerCase()) : true
  );
  const groups = groupConversations(filtered);

  function commitRename(id: string) {
    const title = draft.trim();
    if (title) onRename(id, title);
    setEditing(null);
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <Button onClick={onNew} className="w-full justify-start">
        <Plus className="mr-2 h-4 w-4" />
        Nova conversa
      </Button>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar conversas"
          className="pl-8"
          aria-label="Buscar conversas"
        />
      </div>

      <nav className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1" aria-label="Conversas salvas">
        {conversations === null ? (
          <p className="px-2 text-sm text-muted-foreground">Carregando…</p>
        ) : groups.length === 0 ? (
          <p className="px-2 text-sm text-muted-foreground">
            {query ? "Nenhuma conversa com esse título." : "Suas conversas aparecem aqui."}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.label}>
              <p className="mb-1 px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((c) => (
                  <li key={c.id} className="group relative">
                    {editing === c.id ? (
                      <Input
                        autoFocus
                        value={draft}
                        maxLength={120}
                        onChange={(e) => setDraft(e.target.value)}
                        onBlur={() => commitRename(c.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename(c.id);
                          if (e.key === "Escape") setEditing(null);
                        }}
                        aria-label="Novo título"
                        className="h-9"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelect(c.id)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md py-2 pl-2 pr-9 text-left text-sm transition-colors",
                          c.id === activeId ? "bg-muted font-medium" : "hover:bg-muted/60"
                        )}
                        aria-current={c.id === activeId ? "page" : undefined}
                      >
                        {c.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                        <span className="truncate">{c.title}</span>
                      </button>
                    )}
                    {editing !== c.id && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted-foreground opacity-100 hover:bg-background md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100 md:data-[state=open]:opacity-100"
                            aria-label={`Ações da conversa ${c.title}`}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() => {
                              setDraft(c.title);
                              setEditing(c.id);
                            }}
                          >
                            <Pencil className="mr-2 h-4 w-4" /> Renomear
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onTogglePin(c)}>
                            {c.pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
                            {c.pinned ? "Desafixar" : "Fixar"}
                          </DropdownMenuItem>
                          <DropdownMenuItem className="text-destructive" onSelect={() => setToDelete(c)}>
                            <Trash2 className="mr-2 h-4 w-4" /> Apagar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </nav>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar conversa?</AlertDialogTitle>
            <AlertDialogDescription>
              “{toDelete?.title}” some da sua lista. Isso não muda nada no estoque nem nos relatórios.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (toDelete) onDelete(toDelete.id);
                setToDelete(null);
              }}
            >
              Apagar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
