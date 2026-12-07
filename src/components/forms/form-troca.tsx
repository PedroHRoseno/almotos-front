"use client";

import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { SearchableSelectOption } from "@/components/ui/searchable-select";
import { DockedForm } from "@/components/layout/form-dock";
import { FormField } from "@/components/ui/form-field";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { trocaSchema, type TrocaFormData } from "@/lib/validations/schemas";
import { plateLabel, vehicleKey } from "@/lib/vehicle-ref";
import { api, API_MAX_PAGE_SIZE } from "@/lib/api";
import { FormVeiculo } from "@/components/forms/form-veiculo";
import { toast } from "sonner";
import { formatBRL } from "@/lib/masks";
import { ContactPicker } from "@/components/forms/contact-picker";
import type { Vehicle } from "@/types";
import { useState, useEffect, useMemo, useRef, useCallback, useId } from "react";
import { FormParceiro } from "@/components/forms/form-parceiro";
import { PaymentMethodSelect } from "@/components/fiscal/payment-method-select";
import { FIELD_HINTS } from "@/lib/field-hints";
import { isVehicleAvailable } from "@/lib/vehicle-status";

const defaultValues: Partial<TrocaFormData> = {
  veiculoEntradaLicensePlate: "",
  veiculoSaidaLicensePlate: "",
  salePriceLoja: undefined,
  tradeInEvaluation: undefined,
  customerId: "",
  paymentMethod: "",
  consigned: false,
  payoutId: "",
  payoutAmount: undefined,
  incomingDestination: "STORE",
};

export interface FormTrocaProps {
  onSuccess?: () => void;
  insideModal?: boolean;
  defaultSaidaPlate?: string;
  /** Moto de entrada recém-cadastrada (ex.: vinda da Consulta Placa). */
  defaultEntradaPlate?: string;
}

export function FormTroca({ onSuccess, insideModal, defaultSaidaPlate, defaultEntradaPlate }: FormTrocaProps = {}) {
  const dockUid = useId();
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [veiculos, setVeiculos] = useState<Vehicle[]>([]);
  const [loadingVeiculos, setLoadingVeiculos] = useState(true);
  const [modalParceiroOpen, setModalParceiroOpen] = useState(false);
  const [modalVeiculoOpen, setModalVeiculoOpen] = useState(false);
  // Moto de entrada: busca no servidor (o estoque passa de uma página).
  const [entradaSearch, setEntradaSearch] = useState("");
  const [entradaDebounced, setEntradaDebounced] = useState("");
  const [entradaVeiculos, setEntradaVeiculos] = useState<Vehicle[]>([]);
  const [entradaLoading, setEntradaLoading] = useState(false);
  const [entradaCriada, setEntradaCriada] = useState<Vehicle | null>(null);

  const form = useForm<TrocaFormData>({
    resolver: zodResolver(trocaSchema),
    defaultValues,
  });

  useEffect(() => {
    setLoadingVeiculos(true);
    // Buscar todos os veículos para entrada (pode ser qualquer um)
    api.vehicles
      .listarDisponiveis(0, API_MAX_PAGE_SIZE)
      .then((response) => setVeiculos(response.content || []))
      .catch(() => setVeiculos([]))
      .finally(() => setLoadingVeiculos(false));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setEntradaDebounced(entradaSearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [entradaSearch]);

  useEffect(() => {
    let cancelled = false;
    setEntradaLoading(true);
    api.vehicles
      .listar(0, API_MAX_PAGE_SIZE, { search: entradaDebounced || undefined })
      .then((response) => {
        if (!cancelled) setEntradaVeiculos(response.content || []);
      })
      .catch(() => {
        if (!cancelled) setEntradaVeiculos([]);
      })
      .finally(() => {
        if (!cancelled) setEntradaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entradaDebounced]);

  const handleEntradaCriada = useCallback(
    (ref: string) => {
      setModalVeiculoOpen(false);
      if (!ref) return;
      api.vehicles
        .buscarPorPlaca(ref)
        .then((created) => {
          setEntradaCriada(created);
          form.setValue("veiculoEntradaLicensePlate", vehicleKey(created), { shouldValidate: true });
          toast.success(
            `${created.modelName} (${plateLabel(created.licensePlate, created.internalCode)}) cadastrada e selecionada como moto de entrada.`
          );
        })
        .catch(() => {
          form.setValue("veiculoEntradaLicensePlate", ref, { shouldValidate: true });
        });
    },
    [form]
  );

  const entradaPlaca = form.watch("veiculoEntradaLicensePlate");
  const saidaPlaca = form.watch("veiculoSaidaLicensePlate");
  const salePriceLoja = form.watch("salePriceLoja") ?? 0;
  const tradeInEvaluation = form.watch("tradeInEvaluation") ?? 0;
  const cashDifference = salePriceLoja - tradeInEvaluation;
  const disponiveis = useMemo(
    () => veiculos.filter((v) => isVehicleAvailable(v)),
    [veiculos]
  );
  const prefilledSaidaPlate = useRef<string>("");
  const saidaVehicle = useMemo(
    () => disponiveis.find((v) => vehicleKey(v) === saidaPlaca),
    [disponiveis, saidaPlaca]
  );
  const isConsigned = (saidaVehicle?.ownershipKind ?? "OWN") === "THIRD_PARTY";
  const agreedPayout = saidaVehicle?.agreedPayout ?? 0;
  const payoutAmount = form.watch("payoutAmount") ?? 0;
  const incomingDestination = form.watch("incomingDestination") ?? "STORE";
  const [profitShare, setProfitShare] = useState<number>(0);
  const tradeMargin = salePriceLoja - agreedPayout;
  const storeProfit = salePriceLoja - payoutAmount;
  const payoutCash =
    incomingDestination === "OWNER" ? Math.max(payoutAmount - tradeInEvaluation, 0) : payoutAmount;

  useEffect(() => {
    form.setValue("consigned", isConsigned);
    if (isConsigned && saidaVehicle) {
      form.setValue("payoutId", saidaVehicle.ownerId || "");
      form.setValue("payoutAmount", saidaVehicle.agreedPayout ?? 0);
      form.setValue("incomingDestination", "STORE");
      setProfitShare(0);
    } else {
      form.setValue("payoutId", "");
      form.setValue("payoutAmount", undefined);
      form.setValue("incomingDestination", "STORE");
    }
  }, [form, isConsigned, saidaVehicle]);

  const applyProfitShare = (percent: number) => {
    setProfitShare(percent);
    const share = Math.max(tradeMargin, 0) * (percent / 100);
    form.setValue("payoutAmount", Math.round((agreedPayout + share) * 100) / 100, {
      shouldValidate: true,
    });
  };

  useEffect(() => {
    if (defaultSaidaPlate) {
      form.setValue("veiculoSaidaLicensePlate", defaultSaidaPlate);
    }
  }, [defaultSaidaPlate, form]);

  useEffect(() => {
    if (defaultEntradaPlate) {
      form.setValue("veiculoEntradaLicensePlate", defaultEntradaPlate);
    }
  }, [defaultEntradaPlate, form]);

  useEffect(() => {
    if (!saidaPlaca) {
      prefilledSaidaPlate.current = "";
      return;
    }
    if (prefilledSaidaPlate.current === saidaPlaca) return;
    const saida = disponiveis.find((v) => vehicleKey(v) === saidaPlaca);
    if (!saida) return;
    if (saida.suggestedPrice != null) {
      form.setValue("salePriceLoja", saida.suggestedPrice);
    }
    prefilledSaidaPlate.current = saidaPlaca;
  }, [disponiveis, form, saidaPlaca]);

  // Opções de entrada: busca no servidor + a moto recém-cadastrada.
  const veiculoEntradaOptions: SearchableSelectOption[] = useMemo(
    () =>
      [
        ...(entradaCriada && !entradaVeiculos.some((v) => v.id === entradaCriada.id) ? [entradaCriada] : []),
        ...entradaVeiculos,
      ]
        .filter((v) => vehicleKey(v) !== saidaPlaca)
        .map((v) => ({
        value: vehicleKey(v),
        label: `${v.brand} ${v.modelName} (${v.modelYear}) – ${plateLabel(v.licensePlate, v.internalCode)}`,
        searchText: `${v.brand} ${v.modelName} ${v.modelYear} ${v.licensePlate ?? ""} ${v.internalCode ?? ""} ${v.chassis ?? ""} ${v.color}`,
      })),
    [entradaCriada, entradaVeiculos, saidaPlaca]
  );

  // Preparar opções de veículos para saída (apenas disponíveis, excluindo o de entrada)
  const veiculoSaidaOptions: SearchableSelectOption[] = useMemo(
    () =>
      disponiveis
        .filter((v) => vehicleKey(v) !== entradaPlaca)
        .map((v) => ({
          value: vehicleKey(v),
          label: `${v.brand} ${v.modelName} (${v.modelYear}) – ${plateLabel(v.licensePlate, v.internalCode)}`,
          searchText: `${v.brand} ${v.modelName} ${v.modelYear} ${v.licensePlate ?? ""} ${v.internalCode ?? ""} ${v.chassis ?? ""} ${v.color}`,
        })),
    [disponiveis, entradaPlaca]
  );

  const handleParceiroCriado = (id: string) => {
    setModalParceiroOpen(false);
    form.setValue("customerId", id, { shouldValidate: true });
  };

  const onSubmit = async (data: TrocaFormData) => {
    setSuccess(null);
    setError(null);
    try {
      const payload = {
        veiculoEntradaLicensePlate: data.veiculoEntradaLicensePlate,
        veiculoSaidaLicensePlate: data.veiculoSaidaLicensePlate,
        salePriceLoja: data.salePriceLoja,
        tradeInEvaluation: data.tradeInEvaluation,
        customerId: data.customerId.trim(),
        paymentMethod: data.paymentMethod || null,
        ...(data.consigned && data.payoutId
          ? {
              payoutPartner: { id: data.payoutId },
              payoutAmount: data.payoutAmount ?? 0,
              incomingDestination: data.incomingDestination ?? "STORE",
            }
          : {}),
      };

      await api.exchanges.realizar(payload);
      setSuccess("Troca realizada com sucesso.");
      if (!insideModal) {
        form.reset(defaultValues);
      }
      onSuccess?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao realizar troca.");
    }
  };

  const renderVeiculoLabel = (v: Vehicle) =>
    `${v.brand} ${v.modelName} (${v.modelYear}) – ${plateLabel(v.licensePlate, v.internalCode)}`;

  const formContent = (
    <form onSubmit={form.handleSubmit(onSubmit)} className="@container min-w-0 space-y-6">
          {success && (
            <div className="rounded-md bg-green-50 dark:bg-green-950/30 p-3 text-sm text-green-800 dark:text-green-200">
              {success}
            </div>
          )}
          {error && (
            <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <div className="grid min-w-0 gap-6 @lg:grid-cols-2">
            <div className="@lg:col-span-2">
              <FormField
                name="customerId"
                label="Cliente"
                required
                error={form.formState.errors.customerId}
              >
                <div className="flex min-w-0 gap-2">
                  <div className="min-w-0 flex-1">
                    <Controller
                      control={form.control}
                      name="customerId"
                      render={({ field }) => (
                        <ContactPicker
                          value={field.value}
                          onValueChange={(id) => field.onChange(id)}
                          placeholder="Buscar cliente..."
                          error={!!form.formState.errors.customerId}
                        />
                      )}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => setModalParceiroOpen(true)}
                    title="Cadastrar novo contato"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Quem entrega a moto e leva a da loja. Cadastre um novo contato pelo botão +.
                </p>
              </FormField>
            </div>
            <FormField
              name="veiculoEntradaLicensePlate"
              label="Veículo de entrada"
              required
              error={form.formState.errors.veiculoEntradaLicensePlate}
            >
              <div className="flex min-w-0 gap-2">
                <div className="min-w-0 flex-1">
                  <Controller
                    control={form.control}
                    name="veiculoEntradaLicensePlate"
                    render={({ field }) => (
                      <SearchableSelect
                        options={veiculoEntradaOptions}
                        value={field.value}
                        onValueChange={field.onChange}
                        onSearchChange={setEntradaSearch}
                        filterLocally={false}
                        loading={entradaLoading}
                        placeholder="Buscar placa, código ou modelo..."
                        emptyMessage="Nenhuma moto encontrada. Cadastre pelo botão +."
                        error={!!form.formState.errors.veiculoEntradaLicensePlate}
                        allowClear
                      />
                    )}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setModalVeiculoOpen(true)}
                  title="Cadastrar a moto do cliente"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Moto que o cliente entrega. Se ainda não está no sistema, cadastre pelo botão +.
              </p>
            </FormField>

            <FormField
              name="veiculoSaidaLicensePlate"
              label="Veículo de saída"
              required
              error={form.formState.errors.veiculoSaidaLicensePlate}
            >
              <Controller
                control={form.control}
                name="veiculoSaidaLicensePlate"
                render={({ field }) => (
                  <SearchableSelect
                    options={veiculoSaidaOptions}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={loadingVeiculos ? "Carregando…" : "Buscar veículo de saída..."}
                    disabled={loadingVeiculos}
                    emptyMessage="Nenhum veículo disponível encontrado"
                    error={!!form.formState.errors.veiculoSaidaLicensePlate}
                    allowClear
                  />
                )}
              />
            </FormField>

            <FormField
              name="salePriceLoja"
              label="Preço da moto da loja"
              required
              error={form.formState.errors.salePriceLoja}
              hint={FIELD_HINTS.salePrice}
            >
              <Controller
                control={form.control}
                name="salePriceLoja"
                render={({ field }) => (
                  <CurrencyInput
                    id="salePriceLoja"
                    placeholder="R$ 0,00"
                    value={field.value}
                    onValueChange={field.onChange}
                    onBlur={field.onBlur}
                    error={!!form.formState.errors.salePriceLoja}
                  />
                )}
              />
            </FormField>

            <FormField
              name="tradeInEvaluation"
              label="Avaliação da moto do cliente"
              required
              error={form.formState.errors.tradeInEvaluation}
              hint={FIELD_HINTS.tradeInEvaluation}
            >
              <Controller
                control={form.control}
                name="tradeInEvaluation"
                render={({ field }) => (
                  <CurrencyInput
                    id="tradeInEvaluation"
                    placeholder="R$ 0,00"
                    value={field.value}
                    onValueChange={field.onChange}
                    onBlur={field.onBlur}
                    error={!!form.formState.errors.tradeInEvaluation}
                  />
                )}
              />
            </FormField>

            {cashDifference > 0 && (
              <FormField
                name="paymentMethod"
                label="Como o cliente pagou a diferença"
                error={form.formState.errors.paymentMethod}
              >
                <Controller
                  control={form.control}
                  name="paymentMethod"
                  render={({ field }) => (
                    <PaymentMethodSelect id="paymentMethod" value={field.value} onChange={field.onChange} />
                  )}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Só a nota fiscal usa. Se ficar em branco, é pedida na hora de emitir.
                </p>
              </FormField>
            )}
          </div>

          {isConsigned && (
            <div className="space-y-4 rounded-xl border border-line bg-surface p-4">
              <div>
                <p className="font-medium text-ink">Moto consignada</p>
                <p className="text-sm text-ink-muted">
                  {saidaVehicle?.ownerName ? `Dono: ${saidaVehicle.ownerName}. ` : ""}
                  Repasse combinado: {formatBRL(agreedPayout)}. Margem da troca:{" "}
                  {formatBRL(tradeMargin)}.
                </p>
              </div>
              <div className="grid min-w-0 gap-4 @lg:grid-cols-2">
                <FormField
                  name="payoutId"
                  label="Quem recebe o repasse"
                  required
                  error={form.formState.errors.payoutId}
                >
                  <Controller
                    control={form.control}
                    name="payoutId"
                    render={({ field }) => (
                      <ContactPicker
                        value={field.value || ""}
                        onValueChange={(id) => field.onChange(id)}
                        placeholder="Dono ou corretor..."
                        error={!!form.formState.errors.payoutId}
                      />
                    )}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">Padrão: dono da moto.</p>
                </FormField>
                <FormField
                  name="payoutAmount"
                  label="Repasse total ao dono"
                  required
                  error={form.formState.errors.payoutAmount}
                >
                  <Controller
                    control={form.control}
                    name="payoutAmount"
                    render={({ field }) => (
                      <CurrencyInput
                        id="payoutAmount"
                        placeholder="R$ 0,00"
                        value={field.value ?? undefined}
                        onValueChange={(value) => {
                          setProfitShare(-1);
                          field.onChange(value);
                        }}
                        onBlur={field.onBlur}
                        error={!!form.formState.errors.payoutAmount}
                      />
                    )}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-muted-foreground">Dividir o lucro com o dono:</span>
                    {[0, 50, 100].map((percent) => (
                      <Button
                        key={percent}
                        type="button"
                        size="sm"
                        variant={profitShare === percent ? "default" : "outline"}
                        onClick={() => applyProfitShare(percent)}
                        disabled={tradeMargin <= 0 && percent > 0}
                      >
                        {percent === 0 ? "Só o combinado" : `${percent}%`}
                      </Button>
                    ))}
                  </div>
                </FormField>
                <FormField name="incomingDestination" label="A moto que entra fica com">
                  <Controller
                    control={form.control}
                    name="incomingDestination"
                    render={({ field }) => (
                      <div className="flex flex-wrap gap-2" role="radiogroup">
                        {(
                          [
                            ["STORE", "A loja"],
                            ["OWNER", saidaVehicle?.ownerName ? `${saidaVehicle.ownerName} (consignada)` : "O dono (consignada)"],
                          ] as const
                        ).map(([value, label]) => (
                          <Button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={field.value === value}
                            variant={field.value === value ? "default" : "outline"}
                            onClick={() => field.onChange(value)}
                          >
                            {label}
                          </Button>
                        ))}
                      </div>
                    )}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    {incomingDestination === "OWNER"
                      ? "Entra consignada no nome do dono, valendo a avaliação. Abate do repasse."
                      : "Entra como moto da loja, com custo igual à avaliação."}
                  </p>
                </FormField>
              </div>
              <div className="grid gap-2 text-sm @lg:grid-cols-2">
                <div className="rounded-lg border border-line p-3">
                  <p className="text-ink-muted">Lucro da loja</p>
                  <p className="text-lg font-semibold text-ink">{formatBRL(storeProfit)}</p>
                </div>
                <div className="rounded-lg border border-line p-3">
                  <p className="text-ink-muted">Repasse em dinheiro ao dono</p>
                  <p className="text-lg font-semibold text-ink">{formatBRL(payoutCash)}</p>
                  {incomingDestination === "OWNER" && (
                    <p className="text-xs text-ink-muted">
                      {formatBRL(payoutAmount)} − moto que entra {formatBRL(tradeInEvaluation)}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          <div
            className={`rounded-xl border p-3 text-sm ${
              cashDifference > 0
                ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
                : cashDifference < 0
                  ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
                  : "border-line bg-surface text-ink"
            }`}
          >
            <p className="font-medium" title={FIELD_HINTS.cashDifference}>Diferença de caixa</p>
            <p>
              {cashDifference > 0
                ? `A loja recebe ${formatBRL(cashDifference)} do cliente.`
                : cashDifference < 0
                  ? `A loja devolve ${formatBRL(Math.abs(cashDifference))} ao cliente.`
                  : "Troca sem movimentação de caixa."}
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => form.reset(defaultValues)}>
              Limpar
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting || loadingVeiculos}>
              {form.formState.isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Realizando…
                </>
              ) : (
                "Realizar troca"
              )}
            </Button>
          </div>
        </form>
  );

  return (
    <>
      {!insideModal && (
        <Card>
          <CardHeader>
            <CardTitle>Realizar troca</CardTitle>
            <CardDescription>
              Registre a troca: veículo que o cliente entrega, veículo que compra e valor da diferença.
            </CardDescription>
          </CardHeader>
          <CardContent>{formContent}</CardContent>
        </Card>
      )}

      {insideModal && formContent}

      <DockedForm
        id={`vehicle:trade-in:${dockUid}`}
        open={modalVeiculoOpen}
        onOpenChange={setModalVeiculoOpen}
        title="Moto do cliente"
        description="Cadastre a moto que entra na troca. O custo dela é a avaliação da troca. Fotos ficam na ficha depois."
        closeOnUnmount
      >
        <FormVeiculo
          insideModal
          tradeIn
          includePhotos={false}
          includeCatalogFields={false}
          onSuccessWithPlate={handleEntradaCriada}
        />
      </DockedForm>

      <DockedForm
        id={`contact:new:${dockUid}`}
        open={modalParceiroOpen}
        onOpenChange={setModalParceiroOpen}
        title="Novo contato"
        description="Cadastre o cliente desta troca. Depois do cadastro, ele será selecionado automaticamente."
        closeOnUnmount
      >
        <FormParceiro
          insideModal
          onSuccessWithId={(id) => {
            handleParceiroCriado(id);
          }}
        />
      </DockedForm>
    </>
  );
}
