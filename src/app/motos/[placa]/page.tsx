"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2, DollarSign, Calendar, User, Loader2, Pencil, FileText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { buildDocumentHref } from "@/lib/documents";
import { formatDocumentOrDash, formatBRL } from "@/lib/masks";
import { plateLabel, vehicleKey } from "@/lib/vehicle-ref";
import { isFinanceRole } from "@/lib/roles";
import { useAuth } from "@/contexts/AuthContext";
import type { Vehicle, VehicleHistory } from "@/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DockedForm } from "@/components/layout/form-dock";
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
import { FormVenda } from "@/components/forms/form-venda";
import { FormTroca } from "@/components/forms/form-troca";
import { isVehicleAvailable } from "@/lib/vehicle-status";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { VehiclePhotoPipeline } from "@/components/vehicle/vehicle-photo-pipeline";
import { FormVeiculo } from "@/components/forms/form-veiculo";
import { VehicleFiscalCard } from "@/components/fiscal/vehicle-fiscal-card";
import { VehiclePromotionCard } from "@/components/vehicle/vehicle-promotion-card";
import { CurrencyInput } from "@/components/ui/currency-input";

function formatCurrency(value: number): string {
  return formatBRL(value);
}

function formatDate(dateString: string): string {
  try {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date);
  } catch {
    return dateString;
  }
}


export default function VeiculoDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const isFinance = isFinanceRole(user?.role);
  const placa = params.placa as string;
  
  const [history, setHistory] = useState<VehicleHistory | null>(null);
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [costModalOpen, setCostModalOpen] = useState(false);
  const [newCost, setNewCost] = useState<{
    cost: number | undefined;
    description: string;
    costDate: string;
  }>({ cost: undefined, description: "", costDate: "" });
  const [addingCost, setAddingCost] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [savingGallery, setSavingGallery] = useState(false);
  const [galleryBlocking, setGalleryBlocking] = useState(false);
  const [togglingPublished, setTogglingPublished] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [sellOpen, setSellOpen] = useState(false);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [cancelPurchaseOpen, setCancelPurchaseOpen] = useState(false);
  const [acting, setActing] = useState(false);

  const fetchPage = useCallback(() => {
    setLoading(true);
    setError(null);
    const request = isFinance
      ? api.vehicles.buscarPorPlaca(placa).then((data) => {
          setVehicle(data);
          setHistory(null);
        })
      : api.vehicles.historico(placa).then((data) => {
          setHistory(data);
          setVehicle(data.vehicle);
        });
    request
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Erro ao carregar o veículo");
      })
      .finally(() => setLoading(false));
  }, [placa, isFinance]);

  useEffect(() => {
    if (placa) {
      fetchPage();
    }
  }, [placa, fetchPage]);

  useEffect(() => {
    if (!vehicle) return;
    const list = vehicle.imageUrlList || [];
    setImages(list);
    setDescriptionDraft(vehicle.description ?? "");
  }, [vehicle]);

  const handleTogglePublished = async () => {
    if (!vehicle) return;
    const v = vehicle;
    const isAvailable = isVehicleAvailable(v);
    const next = !v.published;
    if (next && !isAvailable) {
      toast.error("Só é possível publicar veículos disponíveis (em estoque).");
      return;
    }
    setTogglingPublished(true);
    try {
      await api.vehicles.atualizarCatalogo(placa, { published: next });
      toast.success(next ? "Veículo publicado com sucesso!" : "Removido do catálogo.");
      fetchPage();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao atualizar publicação");
    } finally {
      setTogglingPublished(false);
    }
  };

  const handleSaveGallery = async () => {
    setSavingGallery(true);
    try {
      await api.vehicles.atualizarCatalogo(placa, {
        imageUrlList: images,
        description: descriptionDraft.trim() || null,
      });
      toast.success("Vitrine atualizada com sucesso!");
      fetchPage();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar galeria");
    } finally {
      setSavingGallery(false);
    }
  };

  const handleAddCost = async () => {
    if (!newCost.cost || !newCost.description) {
      toast.error("Preencha todos os campos obrigatórios");
      return;
    }

    setAddingCost(true);
    try {
      await api.vehicles.custos.criar(placa, {
        cost: newCost.cost,
        description: newCost.description,
        costDate: newCost.costDate || undefined,
      });
      toast.success("Custo adicionado com sucesso!");
      setCostModalOpen(false);
      setNewCost({ cost: undefined, description: "", costDate: "" });
      fetchPage();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao adicionar custo"
      );
    } finally {
      setAddingCost(false);
    }
  };

  const handleDeleteCost = async (id: number) => {
    try {
      await api.vehicles.custos.deletar(placa, id);
      toast.success("Custo removido com sucesso!");
      fetchPage();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erro ao remover custo"
      );
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !vehicle) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => router.push("/motos")}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Voltar
        </Button>
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-sm text-muted-foreground">
              {error || "Veículo não encontrado"}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isThirdParty = (vehicle.ownershipKind ?? "OWN") === "THIRD_PARTY";
  const activeSales = history?.sales.filter((s) => s.status === "ACTIVE") ?? [];
  const latestActiveSale = [...activeSales].sort((a, b) => String(b.saleDate).localeCompare(String(a.saleDate)))[0];
  const openVehicleDocument = () => {
    const consignment = !latestActiveSale && vehicle.acquisitionOrigin === "CONSIGNMENT";
    const reference = consignment ? vehicle.agreedPayout : vehicle.suggestedPrice;
    router.push(
      buildDocumentHref({
        vehicleId: vehicleKey(vehicle),
        contactId: latestActiveSale?.partnerId || vehicle.ownerId,
        type: consignment ? "consignacao" : "contrato",
        amount: latestActiveSale?.salePrice ?? (reference != null && reference > 0 ? reference : undefined),
        date: latestActiveSale?.saleDate,
      })
    );
  };
  const activePurchases = history?.purchases.filter((p) => p.status === "ACTIVE") ?? [];
  const totalPurchasePrice = activePurchases.reduce((sum, p) => sum + p.purchasePrice, 0);
  const totalSalePrice = activeSales.reduce((sum, s) => sum + s.salePrice, 0);
  const totalCosts = history?.totalCosts ?? 0;
  const promoCostBasis = isFinance
    ? null
    : (isThirdParty ? vehicle.agreedPayout ?? 0 : vehicle.baseCost ?? 0) + totalCosts;
  const derivedProfit = totalSalePrice - (totalPurchasePrice + totalCosts);
  const recordedProfit = activeSales.reduce((sum, s) => sum + (s.storeProfit ?? 0), 0);
  const recordedPayout = activeSales.reduce((sum, s) => sum + (s.payoutAmount ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" onClick={() => router.push("/motos")}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Voltar
          </Button>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-muted">
              {(vehicle.brand ?? "").replace(/_/g, " ")}
            </p>
            <h1 className="font-display text-2xl md:text-3xl font-extrabold tracking-tight text-ink">
              {vehicle.modelName}
            </h1>
            <p className="text-sm md:text-base text-ink-muted tabular-nums">
              Placa: {plateLabel(vehicle.licensePlate, vehicle.internalCode)}
              {isFinance
                ? null
                : isThirdParty
                  ? ` · De terceiro (${vehicle.ownerName || vehicle.ownerDocument || "contato"})`
                  : " · Estoque próprio"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={openVehicleDocument}>
            <FileText className="mr-2 h-4 w-4" />
            Gerar Documento
          </Button>
          {!isFinance && (
          <>
          <Button variant="outline" onClick={() => setEditing((value) => !value)}>
            <Pencil className="mr-2 h-4 w-4" />
            {editing ? "Cancelar edição" : "Editar Informações"}
          </Button>
          {isVehicleAvailable(vehicle) && (
            <>
              <Button onClick={() => setSellOpen(true)}>Vender Veículo</Button>
              <Button variant="outline" onClick={() => setTradeOpen(true)}>
                Realizar Troca
              </Button>
              {vehicle.acquisitionOrigin === "CONSIGNMENT" && (
                <Button variant="outline" onClick={() => setReturnOpen(true)}>
                  Devolver ao Proprietário
                </Button>
              )}
              {vehicle.acquisitionOrigin === "PURCHASE" && (
                <Button variant="outline" onClick={() => setCancelPurchaseOpen(true)}>
                  Cancelar/Estornar Compra
                </Button>
              )}
            </>
          )}
          </>
          )}
        </div>
      </div>

      <FormVeiculo
        mode="edit"
        vehicle={vehicle}
        currentPlate={placa}
        includePhotos={false}
        includeCatalogFields={false}
        readOnly={isFinance || !editing}
        hideFinancial={isFinance}
        onSuccessWithPlate={(nextRef) => {
          setEditing(false);
          if (nextRef && nextRef !== placa) {
            router.replace(`/motos/${encodeURIComponent(nextRef)}`);
          } else {
            fetchPage();
          }
        }}
      />

      {isFinance ? (
      <Card>
        <CardHeader>
          <CardTitle>Fotos</CardTitle>
          <CardDescription>Imagens da moto para a simulação de financiamento.</CardDescription>
        </CardHeader>
        <CardContent>
          {images.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem fotos cadastradas.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {images.map((url) => (
                <img
                  key={url}
                  src={url}
                  alt={`${vehicle.brand} ${vehicle.modelName}`}
                  className="aspect-[4/3] w-full rounded-xl object-cover"
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      ) : (
      <Card>
        <CardHeader>
          <CardTitle>Vitrine Pública</CardTitle>
          <CardDescription>
            Controle a publicação e as fotos do catálogo público.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Publicado no Catálogo</p>
              <p className="text-xs text-muted-foreground">
                {isVehicleAvailable(vehicle)
                  ? "Disponível para publicação."
                  : "Veículo vendido/inativo não deve ficar público."}
              </p>
            </div>
            <button
              type="button"
              onClick={handleTogglePublished}
              disabled={togglingPublished}
              className={`relative h-6 w-11 rounded-full border transition-colors disabled:opacity-60 ${
                vehicle.published
                  ? "bg-emerald-500 border-emerald-600"
                  : "bg-zinc-300 border-zinc-400 dark:bg-zinc-700 dark:border-zinc-600"
              }`}
              aria-pressed={!!vehicle.published}
              title={vehicle.published ? "Publicado" : "Não publicado"}
            >
              <span
                className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  vehicle.published ? "translate-x-[18px]" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="vitrine-description">Descrição da vitrine</Label>
            <textarea
              id="vitrine-description"
              rows={3}
              value={descriptionDraft}
              onChange={(e) => setDescriptionDraft(e.target.value)}
              placeholder="Texto público do catálogo"
              className="flex w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus-visible:border-brand focus-visible:outline-none"
            />
          </div>

          <div className="space-y-3">
            <Label>Fotos do catálogo (S3)</Label>
            <VehiclePhotoPipeline
              committedImageUrls={images}
              onCommittedImageUrlsChange={setImages}
              onBlockingChange={setGalleryBlocking}
            />
            <p className="text-xs text-muted-foreground">
              Recorte 4:3 no editor antes de enviar. Arraste para ordenar (a primeira é a capa) e salve a vitrine.
            </p>
            <Button
              type="button"
              onClick={handleSaveGallery}
              disabled={savingGallery || galleryBlocking}
            >
              {savingGallery ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Salvando…
                </>
              ) : (
                "Salvar vitrine"
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
      )}

      {(isVehicleAvailable(vehicle) || vehicle.promotion) && (
        <VehiclePromotionCard
          vehicle={vehicle}
          vehicleRef={vehicle.id || placa}
          costBasis={promoCostBasis}
          readOnly={isFinance}
          onChanged={fetchPage}
        />
      )}

      {!isFinance && history && (
      <>
      {/* Resumo Financeiro */}
      <Card>
        <CardHeader>
          <CardTitle>Resumo Financeiro</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {isThirdParty ? (
              <>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Volume das vendas</p>
                  <p className="text-xl font-bold text-green-600">{formatCurrency(totalSalePrice)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Repasse gravado</p>
                  <p className="text-xl font-bold">{formatCurrency(recordedPayout)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Custos adicionais</p>
                  <p className="text-xl font-bold text-brand">{formatCurrency(totalCosts)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Lucro da loja (digitado)</p>
                  <p className={`text-xl font-bold ${recordedProfit >= 0 ? "text-green-600" : "text-red-600"}`}>
                    {formatCurrency(recordedProfit)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Valor informado na venda, sem fórmula automática
                  </p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Compras (Ativas)</p>
                  <p className="text-xl font-bold">{formatCurrency(totalPurchasePrice)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Custos Adicionais</p>
                  <p className="text-xl font-bold text-brand">{formatCurrency(totalCosts)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Vendas (Ativas)</p>
                  <p className="text-xl font-bold text-green-600">{formatCurrency(totalSalePrice)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Lucro Líquido</p>
                  <p className={`text-xl font-bold ${derivedProfit >= 0 ? "text-green-600" : "text-red-600"}`}>
                    {formatCurrency(derivedProfit)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Venda - (Compra + Custos)
                  </p>
                </div>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Custos Adicionais */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Custos Adicionais</CardTitle>
            <CardDescription>
              Manutenção, documentação e outros gastos relacionados ao veículo
            </CardDescription>
          </div>
          <Button onClick={() => setCostModalOpen(true)} size="sm">
            <Plus className="mr-2 h-4 w-4" />
            Adicionar Custo
          </Button>
        </CardHeader>
        <CardContent>
          {history.costs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              Nenhum custo adicional registrado
            </p>
          ) : (
            <div className="space-y-2">
              {history.costs.map((cost) => (
                <div
                  key={cost.id}
                  className="flex items-center justify-between p-3 border rounded-lg"
                >
                  <div className="flex-1">
                    <p className="font-medium">{cost.description}</p>
                    <p className="text-sm text-muted-foreground">
                      {formatDate(cost.costDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <p className="font-bold">{formatCurrency(cost.cost)}</p>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteCost(cost.id)}
                      className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {!isFinanceRole(user?.role) && <VehicleFiscalCard vehicle={vehicle} />}

      {/* Histórico de Transações */}
      <Card>
        <CardHeader>
          <CardTitle>Histórico de Transações</CardTitle>
          <CardDescription>Timeline completa de compras, vendas e trocas</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {/* Compras */}
            {history.purchases.length > 0 && (
              <div>
                <h3 className="text-lg font-semibold mb-3">Compras</h3>
                <div className="space-y-2">
                  {history.purchases.map((purchase) => (
                    <div
                      key={purchase.id}
                      className="flex items-start gap-4 p-3 border rounded-lg"
                    >
                      <Calendar className="h-5 w-5 text-muted-foreground mt-0.5" />
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-medium">
                            Compra: {formatCurrency(purchase.purchasePrice)}
                          </p>
                          <Badge variant={purchase.status === "ACTIVE" ? "default" : "secondary"}>
                            {purchase.status === "ACTIVE" ? "Ativa" : "Cancelada"}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {formatDate(purchase.purchaseDate.toString())} • {purchase.partnerName} ({formatDocumentOrDash(purchase.partnerDocument)})
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Vendas */}
            {history.sales.length > 0 && (
              <div>
                <h3 className="text-lg font-semibold mb-3">Vendas</h3>
                <div className="space-y-2">
                  {history.sales.map((sale) => (
                    <div
                      key={sale.id}
                      className="flex items-start gap-4 p-3 border rounded-lg"
                    >
                      <DollarSign className="h-5 w-5 text-green-600 mt-0.5" />
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-green-600">
                            Venda: {formatCurrency(sale.salePrice)}
                          </p>
                          <Badge variant={sale.status === "ACTIVE" ? "default" : "secondary"}>
                            {sale.status === "ACTIVE" ? "Ativa" : "Cancelada"}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {formatDate(sale.saleDate.toString())} • {sale.partnerName} ({formatDocumentOrDash(sale.partnerDocument)})
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="shrink-0"
                        onClick={() =>
                          router.push(
                            buildDocumentHref({
                              vehicleId: vehicleKey(vehicle),
                              contactId: sale.partnerId,
                              type: "contrato",
                              amount: sale.salePrice,
                              date: sale.saleDate,
                            })
                          )
                        }
                      >
                        <FileText className="mr-2 h-4 w-4" />
                        Gerar Documento
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Trocas */}
            {history.exchanges.length > 0 && (
              <div>
                <h3 className="text-lg font-semibold mb-3">Trocas</h3>
                <div className="space-y-2">
                  {history.exchanges.map((exchange) => (
                    <div
                      key={exchange.id}
                      className="flex items-start gap-4 p-3 border rounded-lg"
                    >
                      <User className="h-5 w-5 text-blue-600 mt-0.5" />
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className={`font-medium ${exchange.diferencaValor >= 0 ? "text-green-600" : "text-red-600"}`}>
                            Diferença: {exchange.diferencaValor >= 0 ? "+" : ""}{formatCurrency(exchange.diferencaValor)}
                          </p>
                          <Badge variant={exchange.status === "ACTIVE" ? "default" : "secondary"}>
                            {exchange.status === "ACTIVE" ? "Ativa" : "Cancelada"}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {formatDate(exchange.exchangeDate.toString())} • {exchange.partnerName} ({formatDocumentOrDash(exchange.partnerDocument)})
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {exchange.isIncomingVehicle ? "Veículo de entrada" : "Veículo de saída"}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {history.purchases.length === 0 && history.sales.length === 0 && history.exchanges.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">
                Nenhuma transação registrada para este veículo
              </p>
            )}
          </div>
        </CardContent>
      </Card>
      </>
      )}

      {/* Modal de Adicionar Custo */}
      <Dialog open={!isFinance && costModalOpen} onOpenChange={setCostModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar Custo Adicional</DialogTitle>
            <DialogDescription>
              Registre um custo relacionado a este veículo (manutenção, documentação, etc.)
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="cost">Valor (R$)</Label>
              <CurrencyInput
                id="cost"
                placeholder="R$ 0,00"
                value={newCost.cost}
                onValueChange={(cost) => setNewCost({ ...newCost, cost })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Descrição</Label>
              <Input
                id="description"
                placeholder="Ex: Troca de óleo, IPVA, etc."
                value={newCost.description}
                onChange={(e) => setNewCost({ ...newCost, description: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="costDate">Data (opcional)</Label>
              <Input
                id="costDate"
                type="date"
                value={newCost.costDate}
                onChange={(e) => setNewCost({ ...newCost, costDate: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCostModalOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleAddCost} disabled={addingCost}>
                {addingCost ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Adicionando...
                  </>
                ) : (
                  "Adicionar"
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <DockedForm
        id={`sale:${vehicle.licensePlate || vehicle.id}`}
        open={!isFinance && sellOpen}
        onOpenChange={setSellOpen}
        title={`Vender ${vehicle.licensePlate || vehicle.modelName}`}
      >
        <FormVenda
          insideModal
          defaultPlate={vehicle.licensePlate || vehicle.id || ""}
          onSuccess={() => {
            setSellOpen(false);
            fetchPage();
          }}
        />
      </DockedForm>

      <DockedForm
        id={`trade:${vehicle.licensePlate || vehicle.id}`}
        open={!isFinance && tradeOpen}
        onOpenChange={setTradeOpen}
        title={`Troca · ${vehicle.licensePlate || vehicle.modelName}`}
        description={"Esta moto já entra como a que sai da loja."}
      >
        <FormTroca
          insideModal
          defaultSaidaPlate={vehicle.licensePlate || vehicle.id || ""}
          onSuccess={() => {
            setTradeOpen(false);
            fetchPage();
          }}
        />
      </DockedForm>

      <AlertDialog open={returnOpen} onOpenChange={setReturnOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Devolver ao proprietário?</AlertDialogTitle>
            <AlertDialogDescription>
              A moto sai do estoque (INACTIVE) e some do catálogo. Nenhum repasse ou venda será gerado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={acting}
              onClick={async () => {
                setActing(true);
                try {
                  await api.vehicles.devolverConsignado(placa);
                  toast.success("Consignado devolvido ao proprietário.");
                  setReturnOpen(false);
                  fetchPage();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Não foi possível devolver.");
                } finally {
                  setActing(false);
                }
              }}
            >
              Confirmar devolução
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={cancelPurchaseOpen} onOpenChange={setCancelPurchaseOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Estornar a compra?</AlertDialogTitle>
            <AlertDialogDescription>
              A saída de caixa da compra some dos totais e o veículo fica INACTIVE.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={acting}
              onClick={async () => {
                setActing(true);
                try {
                  await api.vehicles.estornarCompra(placa);
                  toast.success("Compra estornada.");
                  setCancelPurchaseOpen(false);
                  fetchPage();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Não foi possível estornar.");
                } finally {
                  setActing(false);
                }
              }}
            >
              Confirmar estorno
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
