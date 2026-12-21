"use client";

import { CurrencyInput } from "@/components/ui/currency-input";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Gift, Loader2, Megaphone, Pencil, Plus, Square } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { formatBRL } from "@/lib/masks";
import type { Campaign, CampaignDetail, CampaignInput, CampaignKind, CampaignTheme, EnrollResult } from "@/types";
import { ipvaDebts } from "@/lib/ipva";

const STATUS: Record<Campaign["status"], { label: string; variant: "success" | "warning" | "outline" }> = {
  ACTIVE: { label: "Ativa", variant: "success" },
  SCHEDULED: { label: "Agendada", variant: "warning" },
  ENDED: { label: "Encerrada", variant: "outline" },
};

const THEMES: { value: CampaignTheme; label: string }[] = [
  { value: "NATAL", label: "Natal (vermelho com neve e branco)" },
  { value: "BLACK_NOVEMBER", label: "Black November (preto e dourado)" },
  { value: "DEFAULT", label: "Padrão (vermelho da marca)" },
  { value: "IPVA_PAGO", label: "IPVA pago (escuro, sem Natal)" },
];

const KINDS: { value: CampaignKind; label: string }[] = [
  { value: "DISCOUNT", label: "Desconto (preço promocional digitado)" },
  { value: "IPVA_INCLUDED", label: "A AL Motos paga o IPVA (e o licenciamento)" },
];

/**
 * Licenciamento 2027 estimado: R$ 138,98 (2025) corrigido pelo IPCA de 12 meses até novembro
 * (4,46% e 4,82%), a regra da Lei 7.550/1977. O Detran-PE publica o valor oficial em janeiro.
 */
const LICENSING_FEE_2027 = 152.18;

const LICENSING_DEFAULTS: Partial<CampaignInput> = {
  label: "IPVA e licenciamento 2027 pagos",
  licensingFee: LICENSING_FEE_2027,
  legalNote:
    "A AL Motos paga o IPVA e o licenciamento 2027 das motos compradas no período da campanha. Não inclui multas, seguro obrigatório e transferência.",
};

const IPVA_DEFAULTS: Partial<CampaignInput> = {
  theme: "NATAL",
  ipvaRate: 0.02,
  ipvaYear: 2027,
  ...LICENSING_DEFAULTS,
};

function dayMonth(iso: string) {
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}`;
}

function errorMessage(err: unknown, fallback: string) {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string; detail?: string };
    return parsed.error || parsed.detail || err.message;
  } catch {
    return err.message || fallback;
  }
}

const EMPTY: CampaignInput = {
  name: "",
  label: "Saldão",
  theme: "BLACK_NOVEMBER",
  kind: "DISCOUNT",
  startsOn: "",
  endsOn: "",
};

export default function CampanhasPage() {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CampaignInput>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [ending, setEnding] = useState<Campaign | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollResult, setEnrollResult] = useState<EnrollResult | null>(null);

  const load = useCallback(() => {
    api.campaigns
      .listar()
      .then((rows) => {
        setCampaigns(rows);
        setSelected((current) => current ?? rows.find((c) => c.status === "ACTIVE")?.id ?? rows[0]?.id ?? null);
      })
      .catch((err) => {
        toast.error(errorMessage(err, "Não foi possível carregar as campanhas."));
        setCampaigns([]);
      });
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    api.campaigns
      .detalhe(selected)
      .then(setDetail)
      .catch((err) => toast.error(errorMessage(err, "Não foi possível carregar a campanha.")))
      .finally(() => setLoadingDetail(false));
  }, [selected, campaigns]);

  const openNew = () => {
    setEditingId(null);
    setDraft(EMPTY);
    setDialogOpen(true);
  };

  const openEdit = (c: Campaign) => {
    setEditingId(c.id);
    setDraft({
      name: c.name,
      label: c.label,
      theme: c.theme,
      kind: c.kind ?? "DISCOUNT",
      ipvaRate: c.ipvaRate ?? null,
      ipvaYear: c.ipvaYear ?? null,
      ipvaExemptMaxCc: c.ipvaExemptMaxCc ?? null,
      licensingFee: c.licensingFee ?? null,
      legalNote: c.legalNote ?? null,
      startsOn: c.startsOn,
      endsOn: c.endsOn,
    });
    setDialogOpen(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const saved = editingId
        ? await api.campaigns.atualizar(editingId, draft)
        : await api.campaigns.criar(draft);
      toast.success(editingId ? "Campanha atualizada." : "Campanha criada.");
      setDialogOpen(false);
      setSelected(saved.id);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível salvar a campanha."));
    } finally {
      setSaving(false);
    }
  };

  const confirmEnd = async () => {
    if (!ending) return;
    try {
      await api.campaigns.encerrar(ending.id);
      toast.success("Campanha encerrada. O catálogo volta aos preços normais.");
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível encerrar."));
    } finally {
      setEnding(null);
    }
  };

  const enroll = async (id: string) => {
    setEnrolling(true);
    try {
      const result = await api.campaigns.incluirPublicadas(id);
      setEnrollResult(result);
      toast.success(
        `${result.enrolled} ${result.enrolled === 1 ? "moto entrou" : "motos entraram"}, ${result.updated} ${
          result.updated === 1 ? "atualizada" : "atualizadas"
        }.`,
      );
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível incluir as motos."));
    } finally {
      setEnrolling(false);
    }
  };

  const isIpva = draft.kind === "IPVA_INCLUDED";
  const valid =
    draft.name.trim() &&
    draft.label.trim() &&
    draft.startsOn &&
    draft.endsOn &&
    draft.endsOn >= draft.startsOn &&
    (!isIpva || (draft.ipvaRate && draft.ipvaRate > 0 && draft.ipvaYear));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Megaphone className="h-6 w-6" />
            Campanhas
          </h1>
          <p className="text-sm text-muted-foreground">
            Saldões e promoções com prazo. As motos da campanha aparecem primeiro no catálogo, com selo e preço
            promocional, e voltam ao preço normal sozinhas no fim.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="mr-2 h-4 w-4" />
          Nova campanha
        </Button>
      </div>

      {campaigns === null ? (
        <Loader2 className="h-6 w-6 animate-spin" />
      ) : campaigns.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Nenhuma campanha ainda. Crie uma e depois coloque as motos pela ficha de cada uma (seção Promoção).
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {campaigns.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelected(c.id)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                selected === c.id ? "border-brand bg-surface" : "border-line hover:bg-surface"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{c.name}</p>
                <Badge variant={STATUS[c.status].variant}>{STATUS[c.status].label}</Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Selo &quot;{c.label}&quot; · {dayMonth(c.startsOn)} a {dayMonth(c.endsOn)} · {c.vehicleCount}{" "}
                {c.vehicleCount === 1 ? "moto" : "motos"}
              </p>
              <p className="text-xs text-muted-foreground">
                {c.kind === "IPVA_INCLUDED" ? `A AL Motos paga ${ipvaDebts(c.ipvaYear, !!c.licensingFee)} · ` : ""}
                {THEMES.find((t) => t.value === c.theme)?.label ?? c.theme}
              </p>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
            <div>
              <CardTitle>{detail?.campaign.name ?? "Campanha"}</CardTitle>
              <CardDescription>
                Margens e piso são internos: nunca aparecem no catálogo nem para a IA.
              </CardDescription>
            </div>
            {detail && detail.campaign.status !== "ENDED" && (
              <div className="flex flex-wrap gap-2">
                {detail.campaign.kind === "IPVA_INCLUDED" && (
                  <Button size="sm" onClick={() => enroll(detail.campaign.id)} disabled={enrolling}>
                    {enrolling ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Gift className="mr-2 h-4 w-4" />}
                    Incluir todas as motos publicadas
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => openEdit(detail.campaign)}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Editar
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEnding(detail.campaign)}>
                  <Square className="mr-2 h-4 w-4" />
                  Encerrar agora
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {detail?.campaign.kind === "IPVA_INCLUDED" && (
              <div className="rounded-lg border border-line bg-surface p-3 text-sm">
                <p>
                  O catálogo mostra o preço normal <strong>+ {ipvaDebts(detail.campaign.ipvaYear, !!detail.campaign.licensingFee)}</strong> (FIPE ×{" "}
                  {((detail.campaign.ipvaRate ?? 0) * 100).toLocaleString("pt-BR")}%
                  {detail.campaign.licensingFee ? ` + ${formatBRL(detail.campaign.licensingFee)} de licenciamento` : ""},
                  arredondado para cima de R$ 10 em R$ 10; elétrica não paga IPVA). Cada venda abre um compromisso em{" "}
                  <Link href="/ipva" className="underline">
                    IPVA a pagar
                  </Link>
                  .
                </p>
                <p className="mt-1 text-muted-foreground">
                  Moto publicada depois entra sozinha. Motos em outra campanha no mesmo período (ex.: Natal com desconto)
                  ficam de fora: quando ela acabar, clique de novo em &quot;Incluir todas&quot;.
                </p>
                {enrollResult && enrollResult.skipped.length > 0 && (
                  <div className="mt-2">
                    <p className="font-medium">Ficaram de fora no último clique:</p>
                    <ul className="list-disc pl-5 text-muted-foreground">
                      {enrollResult.skipped.map((item) => (
                        <li key={item.vehicleId}>
                          {item.label}: {item.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {loadingDetail || !detail ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Motos na campanha</p>
                    <p className="text-xl font-bold">{detail.summary.vehicles}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Vendidas no período</p>
                    <p className="text-xl font-bold text-green-600">{detail.summary.sold}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Lucro das vendidas</p>
                    <p className="text-xl font-bold">{formatBRL(detail.summary.profit)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Se todas venderem</p>
                    <p className="text-xl font-bold">{formatBRL(detail.summary.marginIfAllSold)}</p>
                  </div>
                </div>

                {detail.items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nenhuma moto ainda. Abra a ficha da moto em <Link href="/motos" className="underline">Veículos</Link> e
                    use a seção Promoção.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Moto</TableHead>
                          <TableHead>Na vitrine</TableHead>
                          {detail.campaign.kind === "IPVA_INCLUDED" && (
                            <TableHead className="text-right">{detail.campaign.licensingFee ? "IPVA + licenc." : "IPVA"}</TableHead>
                          )}
                          <TableHead className="text-right">Custo</TableHead>
                          <TableHead className="text-right">Margem</TableHead>
                          <TableHead className="text-right">Piso</TableHead>
                          <TableHead>Situação</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detail.items.map((item) => (
                          <TableRow key={item.vehicleId}>
                            <TableCell>
                              <Link href={`/motos/${encodeURIComponent(item.licensePlate || item.vehicleId)}`} className="font-medium hover:underline">
                                {item.brand} {item.modelName} {item.modelYear}
                              </Link>
                              <p className="text-xs text-muted-foreground">
                                {item.licensePlate || "sem placa"}
                                {item.ownershipKind === "THIRD_PARTY" && " · consignada"}
                                {!item.published && " · fora do catálogo"}
                              </p>
                            </TableCell>
                            <TableCell>
                              {item.referencePrice != null && (
                                <span className="text-xs text-muted-foreground line-through">
                                  {formatBRL(item.referencePrice)}{" "}
                                </span>
                              )}
                              <span className="font-semibold">{formatBRL(item.promoPrice)}</span>
                              {item.referenceSource === "DECLARED" && (
                                <p className="text-xs text-muted-foreground">&quot;de&quot; declarado</p>
                              )}
                            </TableCell>
                            {detail.campaign.kind === "IPVA_INCLUDED" && (
                              <TableCell className="text-right">
                                {item.ipvaAmount ? formatBRL(item.ipvaAmount) : "isenta"}
                              </TableCell>
                            )}
                            <TableCell className="text-right">{formatBRL(item.costBasis)}</TableCell>
                            <TableCell className={`text-right font-medium ${item.marginAtPromo >= 0 ? "text-green-600" : "text-red-600"}`}>
                              {formatBRL(item.marginAtPromo)}
                            </TableCell>
                            <TableCell className="text-right">
                              {item.floorPrice != null ? formatBRL(item.floorPrice) : "—"}
                              {item.belowFloor && <p className="text-xs text-amber-600">abaixo do piso</p>}
                            </TableCell>
                            <TableCell>
                              {item.sold ? (
                                <Badge variant="success">
                                  Vendida {item.saleDate ? dayMonth(item.saleDate) : ""}
                                  {item.salePrice != null ? ` · ${formatBRL(item.salePrice)}` : ""}
                                </Badge>
                              ) : item.status === "AVAILABLE" ? (
                                <Badge variant="outline">Disponível</Badge>
                              ) : (
                                <Badge variant="warning">Saiu do estoque</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Editar campanha" : "Nova campanha"}</DialogTitle>
            <DialogDescription>
              As datas são dias da loja. O último dia vale até 23h59; depois disso o catálogo volta ao normal sozinho.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Tipo</Label>
              <Select
                value={draft.kind}
                onValueChange={(v) => {
                  const kind = v as CampaignKind;
                  setDraft(kind === "IPVA_INCLUDED" && draft.kind !== kind ? { ...draft, ...IPVA_DEFAULTS, kind } : { ...draft, kind });
                }}
                disabled={editingId !== null && (detail?.summary.vehicles ?? 0) > 0}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KINDS.map((k) => (
                    <SelectItem key={k.value} value={k.value}>
                      {k.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="c-name">Nome</Label>
              <Input
                id="c-name"
                placeholder="Saldão de Novembro"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="c-label">Texto do selo</Label>
                <Input
                  id="c-label"
                  maxLength={40}
                  value={draft.label}
                  onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Visual do catálogo</Label>
                <Select value={draft.theme} onValueChange={(v) => setDraft({ ...draft, theme: v as CampaignTheme })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {THEMES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {isIpva && (
              <div className="space-y-4 rounded-lg border border-line p-3">
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="c-rate">Alíquota (%)</Label>
                    <Input
                      id="c-rate"
                      type="number"
                      step="0.1"
                      min="0"
                      value={draft.ipvaRate != null ? String(Math.round(draft.ipvaRate * 1000) / 10) : ""}
                      onChange={(e) =>
                        setDraft({ ...draft, ipvaRate: e.target.value ? Number(e.target.value) / 100 : null })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="c-year">Ano do IPVA</Label>
                    <Input
                      id="c-year"
                      type="number"
                      value={draft.ipvaYear ?? ""}
                      onChange={(e) => setDraft({ ...draft, ipvaYear: e.target.value ? Number(e.target.value) : null })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="c-cc">Isenta até (cc)</Label>
                    <Input
                      id="c-cc"
                      type="number"
                      placeholder="vazio = todas"
                      value={draft.ipvaExemptMaxCc ?? ""}
                      onChange={(e) =>
                        setDraft({ ...draft, ipvaExemptMaxCc: e.target.value ? Number(e.target.value) : null })
                      }
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Em PE, moto a partir de 50cc paga 2%. Se sair a isenção das motos pequenas, preencha &quot;Isenta
                  até&quot;: essas motos deixam de somar IPVA no preço.
                </p>
                <div className="space-y-2">
                  <Label htmlFor="c-licensing">Licenciamento (R$)</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <CurrencyInput
                      id="c-licensing"
                      className="max-w-40"
                      value={draft.licensingFee ?? null}
                      onValueChange={(value) => setDraft({ ...draft, licensingFee: value || null })}
                    />
                    {!draft.licensingFee && draft.ipvaYear === 2027 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setDraft({ ...draft, ...LICENSING_DEFAULTS })}
                      >
                        Incluir licenciamento 2027
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Vazio = a loja paga só o IPVA. Para 2027 a estimativa é {formatBRL(LICENSING_FEE_2027)}; confira quando o
                    Detran-PE publicar a tabela. Mudar aqui refaz os preços; vendas já feitas ficam com o que foi prometido.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="c-note">Letra pequena no catálogo</Label>
                  <Input
                    id="c-note"
                    maxLength={400}
                    value={draft.legalNote ?? ""}
                    onChange={(e) => setDraft({ ...draft, legalNote: e.target.value })}
                  />
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="c-start">Primeiro dia</Label>
                <Input
                  id="c-start"
                  type="date"
                  value={draft.startsOn}
                  onChange={(e) => setDraft({ ...draft, startsOn: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="c-end">Último dia</Label>
                <Input
                  id="c-end"
                  type="date"
                  value={draft.endsOn}
                  onChange={(e) => setDraft({ ...draft, endsOn: e.target.value })}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={save} disabled={!valid || saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={ending !== null} onOpenChange={(open) => !open && setEnding(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Encerrar {ending?.name} agora?</AlertDialogTitle>
            <AlertDialogDescription>
              O catálogo e a IA voltam a mostrar o preço normal de todas as motos da campanha. As promoções ficam no
              histórico, mas a campanha não pode ser reaberta.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmEnd}>Encerrar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
