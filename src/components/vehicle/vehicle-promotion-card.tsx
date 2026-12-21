"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Tag } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { formatBRL } from "@/lib/masks";
import type { Campaign, Vehicle } from "@/types";
import { ipvaDebts } from "@/lib/ipva";

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Ativa",
  SCHEDULED: "Agendada",
  ENDED: "Encerrada",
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

type Props = {
  vehicle: Vehicle;
  /** Referência da URL (placa ou id). */
  vehicleRef: string;
  /** Custo de compra/repasse + custos adicionais. Só para mostrar a margem; nada é calculado para o cliente. */
  costBasis: number | null;
  readOnly?: boolean;
  onChanged: () => void;
};

/**
 * Coloca a moto numa campanha com o preço que a pessoa digitar.
 * O "de R$ X" é liberado pelo histórico (30+ dias) ou declarado com confirmação.
 */
export function VehiclePromotionCard({ vehicle, vehicleRef, costBasis, readOnly, onChanged }: Props) {
  const promotion = vehicle.promotion ?? null;
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [campaignId, setCampaignId] = useState<string>("");
  const [promoPrice, setPromoPrice] = useState<number | undefined>(undefined);
  const [floorPrice, setFloorPrice] = useState<number | undefined>(undefined);
  const [declared, setDeclared] = useState<number | undefined>(undefined);
  const [confirmDeclared, setConfirmDeclared] = useState(false);
  const [saving, setSaving] = useState(false);

  const regular = vehicle.suggestedPrice ?? null;
  const since = vehicle.priceSince ?? null;

  useEffect(() => {
    if (readOnly) return;
    api.campaigns
      .listar()
      .then((rows) => setCampaigns(rows.filter((c) => c.status !== "ENDED")))
      .catch(() => setCampaigns([]));
  }, [readOnly]);

  const startEdit = () => {
    setCampaignId(promotion?.campaignId ?? campaigns?.[0]?.id ?? "");
    setPromoPrice(promotion?.promoPrice);
    setFloorPrice(promotion?.floorPrice ?? undefined);
    setDeclared(promotion?.referenceSource === "DECLARED" ? promotion.referencePrice ?? undefined : undefined);
    setConfirmDeclared(promotion?.referenceSource === "DECLARED");
    setEditing(true);
  };

  const selectedCampaign = campaigns?.find((c) => c.id === campaignId);
  const ipvaMode = selectedCampaign?.kind === "IPVA_INCLUDED";
  const isIpvaPromotion = promotion?.kind === "IPVA_INCLUDED";

  const margin = useMemo(
    () => (promoPrice != null && costBasis != null ? promoPrice - costBasis : null),
    [promoPrice, costBasis]
  );
  const invalidPrice = !ipvaMode && promoPrice != null && regular != null && promoPrice >= regular;
  const belowFloor = promoPrice != null && floorPrice != null && promoPrice < floorPrice;

  const save = async () => {
    if (!campaignId || (!ipvaMode && promoPrice == null)) return;
    setSaving(true);
    try {
      await api.campaigns.definirPromocao(vehicleRef, {
        campaignId,
        promoPrice: ipvaMode ? null : promoPrice,
        floorPrice: floorPrice ?? null,
        declaredReferencePrice: since?.eligibleForReference ? null : declared ?? null,
        confirmReference: since?.eligibleForReference ? false : confirmDeclared,
      });
      toast.success("Promoção salva.");
      setEditing(false);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível salvar a promoção."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!promotion) return;
    setSaving(true);
    try {
      await api.campaigns.removerPromocao(vehicleRef, promotion.campaignId);
      toast.success("Moto tirada da campanha.");
      setEditing(false);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível tirar da campanha."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Tag className="h-5 w-5" />
            Promoção
          </CardTitle>
          <CardDescription>
            Preço de campanha que aparece no catálogo e para a IA. O preço normal continua guardado e volta sozinho no fim
            da campanha.
          </CardDescription>
        </div>
        {!readOnly && !editing && (
          <Button size="sm" variant={promotion ? "outline" : "default"} onClick={startEdit} disabled={campaigns === null}>
            {promotion ? "Alterar" : "Colocar em campanha"}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {!editing && promotion && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div>
              <p className="text-sm text-muted-foreground">Campanha</p>
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                {promotion.campaignName}
                <Badge variant={promotion.status === "ACTIVE" ? "success" : "warning"}>
                  {STATUS_LABEL[promotion.status]}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {dayMonth(promotion.startsOn)} a {dayMonth(promotion.endsOn)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Na vitrine</p>
              {isIpvaPromotion ? (
                <>
                  <p className="font-semibold">{formatBRL(promotion.promoPrice)}</p>
                  <p className="text-xs text-muted-foreground">
                    Tabela {formatBRL(promotion.regularPrice)} + {ipvaDebts(promotion.ipvaYear, promotion.includesLicensing)}{" "}
                    {promotion.ipvaAmount ? formatBRL(promotion.ipvaAmount) : "isenta (R$ 0)"}. Recalcula sozinho se o
                    preço ou a FIPE mudarem.
                  </p>
                </>
              ) : (
              <>
              <p className="font-semibold">
                {promotion.referencePrice != null ? (
                  <>
                    de <span className="line-through">{formatBRL(promotion.referencePrice)}</span> por{" "}
                  </>
                ) : (
                  <>Preço {promotion.label}: </>
                )}
                {formatBRL(promotion.promoPrice)}
              </p>
              <p className="text-xs text-muted-foreground">
                {promotion.referenceSource === "HISTORY" && "\"De\" comprovado pelo histórico de preço."}
                {promotion.referenceSource === "DECLARED" &&
                  `"De" declarado${promotion.createdBy ? ` por ${promotion.createdBy}` : ""}.`}
                {!promotion.referenceSource && "Sem \"de/por\": o preço anterior não tem 30 dias comprovados."}
              </p>
              </>
              )}
            </div>
            {promotion.floorPrice != null && (
              <div>
                <p className="text-sm text-muted-foreground">Piso do balcão (interno)</p>
                <p className="font-semibold">{formatBRL(promotion.floorPrice)}</p>
              </div>
            )}
            {costBasis != null && (
              <div>
                <p className="text-sm text-muted-foreground">
                  Margem no preço da campanha{isIpvaPromotion ? " (já sem IPVA e taxas)" : ""}
                </p>
                {(() => {
                  const value = promotion.promoPrice - costBasis - (isIpvaPromotion ? promotion.ipvaAmount ?? 0 : 0);
                  return (
                    <p className={`font-semibold ${value >= 0 ? "text-green-600" : "text-red-600"}`}>{formatBRL(value)}</p>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {!editing && !promotion && (
          <p className="text-sm text-muted-foreground">
            Fora de campanha.{" "}
            {campaigns && campaigns.length === 0 && !readOnly && (
              <>
                Crie uma em <Link href="/campanhas" className="underline">Campanhas</Link>.
              </>
            )}
          </p>
        )}

        {editing && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label>Campanha</Label>
                <Select value={campaignId} onValueChange={setCampaignId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Escolha a campanha" />
                  </SelectTrigger>
                  <SelectContent>
                    {(campaigns ?? []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} ({dayMonth(c.startsOn)} a {dayMonth(c.endsOn)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {ipvaMode ? (
                <div className="space-y-2 md:col-span-2">
                  <Label>Preço da campanha</Label>
                  <p className="text-sm">
                    Calculado pelo sistema: preço normal {regular != null ? formatBRL(regular) : "—"} +{" "}
                    {ipvaDebts(selectedCampaign?.ipvaYear, !!selectedCampaign?.licensingFee)} (FIPE ×{" "}
                    {((selectedCampaign?.ipvaRate ?? 0) * 100).toLocaleString("pt-BR")}%
                    {selectedCampaign?.licensingFee ? ` + ${formatBRL(selectedCampaign.licensingFee)}` : ""}).
                  </p>
                </div>
              ) : (
              <div className="space-y-2">
                <Label htmlFor="promoPrice">Preço da campanha</Label>
                <CurrencyInput id="promoPrice" value={promoPrice} onValueChange={setPromoPrice} error={invalidPrice} />
                <p className="text-xs text-muted-foreground">
                  Preço normal: {regular != null ? formatBRL(regular) : "sem preço cadastrado"}
                  {margin != null && ` · margem ${formatBRL(margin)}`}
                </p>
                {invalidPrice && <p className="text-xs text-red-600">Precisa ser menor que o preço normal.</p>}
              </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="floorPrice">Piso do balcão (opcional, interno)</Label>
                <CurrencyInput id="floorPrice" value={floorPrice} onValueChange={setFloorPrice} />
                {belowFloor && (
                  <p className="text-xs text-amber-600">O preço da campanha está abaixo do piso.</p>
                )}
              </div>
            </div>

            {!ipvaMode && (
            <div className="rounded-lg border border-line p-3 text-sm">
              {since?.eligibleForReference ? (
                <p>
                  ✅ O preço {regular != null && formatBRL(regular)} está valendo há {since.days} dias: o catálogo mostra
                  &quot;de {regular != null && formatBRL(regular)} por …&quot;.
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="text-muted-foreground">
                    O histórico não comprova 30 dias do preço atual
                    {since?.days != null ? ` (está valendo há ${since.days} dias)` : ""}. Sem isso, o catálogo mostra só
                    &quot;Preço {campaigns?.find((c) => c.id === campaignId)?.label ?? "da campanha"}&quot;.
                  </p>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:items-end">
                    <div className="space-y-2">
                      <Label htmlFor="declared">Usar &quot;de R$&quot; mesmo assim (opcional)</Label>
                      <CurrencyInput id="declared" value={declared} onValueChange={setDeclared} />
                    </div>
                    {declared != null && (
                      <label className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4"
                          checked={confirmDeclared}
                          onChange={(e) => setConfirmDeclared(e.target.checked)}
                        />
                        Confirmo que a moto ficou anunciada por {formatBRL(declared)} por 30 dias ou mais (fica registrado
                        no meu usuário).
                      </label>
                    )}
                  </div>
                </div>
              )}
            </div>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              {promotion && (
                <Button variant="outline" onClick={remove} disabled={saving}>
                  Tirar da campanha
                </Button>
              )}
              <Button variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
                Cancelar
              </Button>
              <Button
                onClick={save}
                disabled={
                  saving ||
                  !campaignId ||
                  (!ipvaMode && promoPrice == null) ||
                  invalidPrice ||
                  (!ipvaMode && declared != null && !confirmDeclared)
                }
              >
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar promoção
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
