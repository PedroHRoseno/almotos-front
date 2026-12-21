"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, CheckCircle2, Gift, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CurrencyInput } from "@/components/ui/currency-input";
import { FilterChip } from "@/components/ui/filter-chip";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { todayLocalIso } from "@/lib/documents";
import { formatBRL, formatStoredPhone } from "@/lib/masks";
import type { IpvaCommitment, IpvaCommitmentStatus, IpvaSummary } from "@/types";
import { ipvaDebts } from "@/lib/ipva";

const FILTERS: { value: IpvaCommitmentStatus; label: string }[] = [
  { value: "PENDING", label: "A pagar" },
  { value: "PAID", label: "Pagos" },
  { value: "CANCELLED", label: "Cancelados" },
];

function dateBR(iso?: string | null) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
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

function dueBadge(row: IpvaCommitment) {
  if (row.status !== "PENDING") return null;
  if (row.daysToDue == null) return <Badge variant="outline">Sem vencimento</Badge>;
  if (row.daysToDue < 0) return <Badge variant="destructive">Vencido há {-row.daysToDue} d</Badge>;
  if (row.daysToDue <= 15) return <Badge variant="warning">Vence em {row.daysToDue} d</Badge>;
  return <Badge variant="outline">Vence em {row.daysToDue} d</Badge>;
}

/** Compromissos de IPVA da campanha "a AL Motos paga seu IPVA". */
export default function IpvaPage() {
  const [filter, setFilter] = useState<IpvaCommitmentStatus>("PENDING");
  const [rows, setRows] = useState<IpvaCommitment[] | null>(null);
  const [summary, setSummary] = useState<IpvaSummary | null>(null);
  const [paying, setPaying] = useState<IpvaCommitment | null>(null);
  const [amount, setAmount] = useState<number | undefined>(undefined);
  const [paidOn, setPaidOn] = useState(todayLocalIso());
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setRows(null);
    api.ipva
      .listar(filter)
      .then(setRows)
      .catch((err) => {
        toast.error(errorMessage(err, "Não foi possível carregar os compromissos."));
        setRows([]);
      });
    api.ipva.resumo().then(setSummary).catch(() => setSummary(null));
  }, [filter]);

  useEffect(load, [load]);

  const saveDueDate = async (row: IpvaCommitment, value: string) => {
    try {
      await api.ipva.atualizar(row.id, { dueDate: value || null });
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível salvar o vencimento."));
    }
  };

  const openPay = (row: IpvaCommitment) => {
    setPaying(row);
    setAmount(row.estimatedAmount);
    setPaidOn(todayLocalIso());
  };

  const confirmPay = async () => {
    if (!paying || !amount) return;
    setSaving(true);
    try {
      await api.ipva.pagar(paying.id, { amount, paidOn });
      toast.success("IPVA marcado como pago e lançado no caixa.");
      setPaying(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível registrar o pagamento."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Gift className="h-6 w-6" />
          IPVA a pagar
        </h1>
        <p className="text-sm text-muted-foreground">
          O IPVA (e o licenciamento, quando prometido) que a loja vai pagar nas vendas da campanha. Cada venda entra aqui com o valor estimado; ao pagar,
          o valor real vira custo da moto e sai no fluxo de caixa.
        </p>
      </div>

      {summary && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>A pagar</CardDescription>
              <CardTitle className="text-2xl">{summary.pending}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Valor estimado</CardDescription>
              <CardTitle className="text-2xl">{formatBRL(summary.pendingAmount)}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Vencem em 15 dias</CardDescription>
              <CardTitle className="text-2xl text-amber-600">{summary.dueSoon}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Vencidos</CardDescription>
              <CardTitle className={`text-2xl ${summary.overdue ? "text-red-600" : ""}`}>{summary.overdue}</CardTitle>
            </CardHeader>
          </Card>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <FilterChip key={f.value} active={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </FilterChip>
        ))}
      </div>

      <Card>
        <CardContent className="pt-6">
          {rows === null ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {filter === "PENDING"
                ? "Nenhum IPVA a pagar. As vendas de motos em campanha de IPVA aparecem aqui sozinhas."
                : "Nada por aqui."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Moto</TableHead>
                    <TableHead>Comprador</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead>Vencimento</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <Link
                          href={`/motos/${encodeURIComponent(row.licensePlate || row.vehicleId)}`}
                          className="font-medium hover:underline"
                        >
                          {row.vehicleLabel}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {ipvaDebts(row.ipvaYear, row.includesLicensing)}
                          {row.saleId ? ` · venda #${row.saleId}` : row.exchangeId ? ` · troca #${row.exchangeId}` : ""}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p>{row.buyerName ?? "—"}</p>
                        {row.buyerPhone && (
                          <p className="text-xs text-muted-foreground">{formatStoredPhone(row.buyerPhone)}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {row.status === "PAID" ? (
                          <>
                            <p className="font-semibold">{formatBRL(row.paidAmount ?? 0)}</p>
                            <p className="text-xs text-muted-foreground">estimado {formatBRL(row.estimatedAmount)}</p>
                          </>
                        ) : (
                          <p className="font-semibold">{formatBRL(row.estimatedAmount)}</p>
                        )}
                      </TableCell>
                      <TableCell>
                        {row.status === "PENDING" ? (
                          <div className="flex flex-col gap-1">
                            <Input
                              type="date"
                              className="h-8 w-40"
                              defaultValue={row.dueDate ?? ""}
                              onBlur={(e) => e.target.value !== (row.dueDate ?? "") && saveDueDate(row, e.target.value)}
                            />
                            {dueBadge(row)}
                          </div>
                        ) : row.status === "PAID" ? (
                          <span className="text-sm">
                            Pago em {dateBR(row.paidAt)}
                            {row.paidBy ? ` por ${row.paidBy}` : ""}
                          </span>
                        ) : (
                          <span className="text-sm text-muted-foreground">Venda cancelada</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {row.status === "PENDING" && (
                          <Button size="sm" onClick={() => openPay(row)}>
                            <CheckCircle2 className="mr-2 h-4 w-4" />
                            Marcar como pago
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <CalendarClock className="h-4 w-4" />
        O vencimento do IPVA em PE depende do final da placa: confira o calendário da Sefaz-PE e anote a data de cada
        moto.
      </p>

      <Dialog open={paying !== null} onOpenChange={(open) => !open && setPaying(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pagar {ipvaDebts(paying?.ipvaYear, paying?.includesLicensing)}</DialogTitle>
            <DialogDescription>
              {paying?.vehicleLabel}. Informe o valor real {paying?.includesLicensing ? "do IPVA somado ao licenciamento" : "da guia"}: ele substitui o estimado no custo da moto e sai no
              fluxo de caixa como &quot;Custo de moto&quot;.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="ipva-amount">Valor pago</Label>
              <CurrencyInput id="ipva-amount" value={amount} onValueChange={setAmount} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ipva-date">Data do pagamento</Label>
              <Input id="ipva-date" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPaying(null)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={confirmPay} disabled={!amount || saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar pagamento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
