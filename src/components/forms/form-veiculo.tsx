"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  normalizeChassis,
  normalizeRenavam,
  veiculoSchema,
  type VeiculoFormData,
} from "@/lib/validations/schemas";
import { formatLicensePlate } from "@/lib/masks";
import { api } from "@/lib/api";
import { ContactPicker } from "@/components/forms/contact-picker";
import { CreatableCombobox } from "@/components/ui/creatable-combobox";
import type {
  AcquisitionOrigin,
  FipeConsultaResponse,
  Vehicle,
} from "@/types";
import { MOTO_BRANDS, PINNED_MOTO_BRANDS } from "@/types";
import { vehicleKey } from "@/lib/vehicle-ref";
import { cn } from "@/lib/utils";
import { VehiclePhotoPipeline } from "@/components/vehicle/vehicle-photo-pipeline";
import { CurrencyInput } from "@/components/ui/currency-input";
import { KilometersInput } from "@/components/ui/kilometers-input";
import { FipeModelAutocomplete } from "@/components/forms/fipe-model-autocomplete";
import { FipeConsultaCard } from "@/components/forms/fipe-consulta-card";
import { TagInput } from "@/components/forms/tag-input";
import { FIELD_HINTS } from "@/lib/field-hints";
import { compareFipe, formatFipePercent } from "@/lib/fipe-compare";
import { formatBRL } from "@/lib/masks";
import { toast } from "sonner";
import { PlateLookupButton } from "@/components/plates/plate-lookup-button";
import { Checkbox } from "@/components/ui/checkbox";
import { PLATE_FIELD_LABELS, plateToVehicleValues } from "@/lib/plate-prefill";
import type { FipeModel, PlateLookupResponse } from "@/types";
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

const tradeInDefaults: Partial<VeiculoFormData> = { ownershipKind: "OWN", baseCost: 0 };

const emptyDefaults: Partial<VeiculoFormData> = {
  licensePlate: "",
  brand: "HONDA",
  modelName: "",
  manufactureYear: new Date().getFullYear(),
  modelYear: new Date().getFullYear(),
  color: "#000000",
  kilometersDriven: 0,
  inStock: true,
  published: false,
  description: "",
  codigoFipe: null,
  suggestedPrice: undefined,
  internalTags: [],
  publicTags: [],
  ownershipKind: "OWN",
  ownerId: "",
  baseCost: undefined,
  agreedPayout: undefined,
  chassis: null,
  renavam: null,
  engineCc: null,
  fuelType: null,
};

/** Mesma tabela do backend (services/fiscal/nfe_payload.py). */
function ncmPorCilindrada(cc?: number | null, fuel?: string | null): string {
  if (fuel === "ELETRICO") return "8711.60.00";
  if (!cc || cc <= 0) return "8711.20.10";
  if (cc <= 50) return "8711.10.00";
  if (cc <= 250) return "8711.20.10";
  if (cc <= 500) return "8711.30.00";
  if (cc <= 800) return "8711.40.00";
  return "8711.50.00";
}

function valuesFromVehicle(vehicle: Vehicle): VeiculoFormData {
  return {
    licensePlate: formatLicensePlate(vehicle.licensePlate || ""),
    brand: vehicle.brand,
    modelName: vehicle.modelName,
    manufactureYear: vehicle.manufactureYear,
    modelYear: vehicle.modelYear,
    color: vehicle.color,
    kilometersDriven: vehicle.kilometersDriven,
    inStock: vehicle.inStock,
    published: Boolean(vehicle.published),
    description: vehicle.description ?? "",
    codigoFipe: vehicle.codigoFipe ?? null,
    suggestedPrice: vehicle.suggestedPrice ?? undefined,
    internalTags: (vehicle.internalTags ?? []).map((tag) => tag.name),
    publicTags: (vehicle.publicTags ?? []).map((tag) => tag.name),
    ownershipKind: vehicle.ownershipKind ?? "OWN",
    baseCost: vehicle.baseCost ?? undefined,
    agreedPayout: vehicle.agreedPayout ?? undefined,
    ownerId: vehicle.ownerId ?? "",
    chassis: vehicle.chassis ?? null,
    renavam: vehicle.renavam ?? null,
    engineCc: vehicle.engineCc ?? null,
    fuelType: vehicle.fuelType ?? null,
  };
}

function resolveAcquisitionOrigin(
  ownershipKind: string | undefined,
  vehicle: Vehicle | undefined
): AcquisitionOrigin {
  if (ownershipKind === "THIRD_PARTY") return "CONSIGNMENT";
  if (vehicle?.acquisitionOrigin && vehicle.acquisitionOrigin !== "CONSIGNMENT") {
    return vehicle.acquisitionOrigin;
  }
  return "STOCK_ADJUSTMENT";
}

function apiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  const raw = error.message.trim();
  try {
    const parsed = JSON.parse(raw) as { error?: unknown; detail?: unknown };
    if (typeof parsed.error === "string" && parsed.error) return parsed.error;
    if (typeof parsed.detail === "string" && parsed.detail) return parsed.detail;
  } catch {
    /* texto puro */
  }
  return raw || fallback;
}

export interface FormVeiculoProps {
  mode?: "create" | "edit";
  /** Snapshot do GET/listagem; obrigatório em `edit`. */
  vehicle?: Vehicle;
  /** Placa usada no path do PUT. Default: `vehicle.licensePlate`. */
  currentPlate?: string;
  /** Na página de detalhe, a galeria fica no PATCH /catalog — não reabrir o pipeline aqui. */
  includePhotos?: boolean;
  /** Publicação e descrição ficam no card Vitrine da ficha. */
  includeCatalogFields?: boolean;
  onSuccess?: () => void;
  /** Chamado com a placa resultante (nova, se alterada). */
  onSuccessWithPlate?: (licensePlate: string) => void;
  insideModal?: boolean;
  readOnly?: boolean;
  /** Oculta custo, repasse, lucro e tags internas (perfil FINANCE). */
  hideFinancial?: boolean;
  /** Pré-preenchimento no cadastro (ex.: vindo da Consulta FIPE). */
  initialValues?: Partial<VeiculoFormData>;
  /** `codigoModelo` FIPE do modelo pré-preenchido: já consulta o valor. */
  initialCodigoModelo?: string | null;
  /** Moto que o cliente entrega numa troca: sem custo base nem propriedade (a troca define). */
  tradeIn?: boolean;
}

function fipeBadgeHint(vehicle: Vehicle | null | undefined, consultedNow: boolean): string {
  if (consultedNow) return "FIPE consultada agora: ao salvar, a data da FIPE é atualizada.";
  const when = vehicle?.fipeUpdatedAt
    ? new Date(vehicle.fipeUpdatedAt.endsWith("Z") ? vehicle.fipeUpdatedAt : `${vehicle.fipeUpdatedAt}Z`).toLocaleDateString("pt-BR")
    : null;
  switch (vehicle?.fipeBadgeStatus) {
    case "VISIBLE":
      return `O selo aparece no catálogo (FIPE conferida em ${when}).`;
    case "HIDDEN":
      return "O selo está escondido nesta moto.";
    case "STALE":
      return when
        ? `FIPE conferida em ${when}, há mais de 35 dias: o selo não aparece até ser conferida de novo.`
        : "FIPE sem data de conferência: o selo não aparece até ser conferida de novo.";
    case "NOT_BELOW":
      return "O preço não está ao menos 3% abaixo da FIPE, então o selo não aparece.";
    default:
      return "O selo aparece quando o preço fica ao menos 3% abaixo de uma FIPE conferida nos últimos 35 dias.";
  }
}

export function FormVeiculo({
  mode = "create",
  vehicle,
  currentPlate,
  includePhotos = false,
  includeCatalogFields = true,
  onSuccess,
  onSuccessWithPlate,
  insideModal,
  readOnly = false,
  hideFinancial = false,
  initialValues,
  tradeIn = false,
  initialCodigoModelo = null,
}: FormVeiculoProps = {}) {
  const isEdit = mode === "edit";
  const showPhotos = includePhotos;
  const showCatalogFields = includeCatalogFields;
  const showFinancial = !hideFinancial;
  const plateForPath = currentPlate ?? (vehicle ? vehicleKey(vehicle) : "");

  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vehicleImageUrls, setVehicleImageUrls] = useState<string[]>(
    vehicle?.imageUrlList ?? []
  );
  const [photosBlockingSave, setPhotosBlockingSave] = useState(false);
  const [codigoModelo, setCodigoModelo] = useState<string | null>(
    vehicle ? null : initialCodigoModelo
  );
  const [fipeConsulta, setFipeConsulta] = useState<FipeConsultaResponse | null>(null);
  const [fipeLoading, setFipeLoading] = useState(false);
  /** Selo "abaixo da FIPE" na vitrine: esconder nesta moto / FIPE conferida agora. */
  const [fipeBadgeHidden, setFipeBadgeHidden] = useState<boolean>(Boolean(vehicle?.fipeBadgeHidden));
  const [fipeCheckedNow, setFipeCheckedNow] = useState(false);
  /** Candidatos FIPE vindos da placa quando não deu para escolher sozinho. */
  const [plateFipeCandidates, setPlateFipeCandidates] = useState<FipeModel[]>([]);
  /** Edição: confirmação antes de sobrescrever com os dados da placa. */
  const [pendingPlate, setPendingPlate] = useState<PlateLookupResponse | null>(null);

  const form = useForm<VeiculoFormData>({
    resolver: zodResolver(veiculoSchema),
    defaultValues: vehicle
      ? valuesFromVehicle(vehicle)
      : { ...emptyDefaults, ...(tradeIn ? tradeInDefaults : {}), ...initialValues },
  });

  const loadedKeyRef = useRef<string | null>(vehicle ? vehicleKey(vehicle) : null);

  useEffect(() => {
    if (!isEdit || !vehicle) return;
    const nextKey = vehicleKey(vehicle);
    if (loadedKeyRef.current === nextKey) return;
    loadedKeyRef.current = nextKey;
    form.reset(valuesFromVehicle(vehicle));
    setVehicleImageUrls(vehicle.imageUrlList ?? []);
    setFipeBadgeHidden(Boolean(vehicle.fipeBadgeHidden));
    setFipeCheckedNow(false);
  }, [form, isEdit, vehicle]);

  const watchedPlate = form.watch("licensePlate");
  // Moto sem placa (trilha, competição, elétrica, 0 km): o código interno faz o papel da placa.
  const [noPlate, setNoPlate] = useState<boolean>(isEdit && !!vehicle && !vehicle.licensePlate?.trim());
  const watchedInStock = form.watch("inStock");
  const watchedOwnership = form.watch("ownershipKind");
  const watchedFuel = form.watch("fuelType");
  const watchedEngineCc = form.watch("engineCc");
  const ncmSugerido = ncmPorCilindrada(watchedEngineCc, watchedFuel);

  const watchedBrand = form.watch("brand");
  const watchedModelYear = form.watch("modelYear");
  const watchedSuggestedPrice = form.watch("suggestedPrice");
  const fipeIdentityChanged = Boolean(
    vehicle &&
      (watchedBrand !== vehicle.brand || Number(watchedModelYear) !== vehicle.modelYear)
  );
  const liveFipeValue =
    fipeConsulta?.available && fipeConsulta.valor != null
      ? fipeConsulta.valor
      : codigoModelo && !fipeLoading
        ? null
        : fipeIdentityChanged && !fipeLoading
          ? null
          : (vehicle?.fipeValue ?? null);
  const fipeHint = compareFipe(watchedSuggestedPrice, liveFipeValue);
  const plateChanged = useMemo(() => {
    if (!isEdit) return false;
    const current = vehicle?.licensePlate?.trim()
      ? formatLicensePlate(vehicle.licensePlate || "")
      : "";
    const next = (watchedPlate || "").trim() ? formatLicensePlate(watchedPlate || "") : "";
    return current !== next;
  }, [isEdit, vehicle?.licensePlate, watchedPlate]);

  useEffect(() => {
    if (!watchedBrand || !codigoModelo || !watchedModelYear) {
      setFipeConsulta(null);
      return;
    }
    let cancelled = false;
    setFipeLoading(true);
    api.fipe
      .consulta(watchedBrand, codigoModelo, watchedModelYear)
      .then((res) => {
        if (!cancelled) setFipeConsulta(res);
      })
      .catch(() => {
        if (!cancelled) setFipeConsulta({ available: false });
      })
      .finally(() => {
        if (!cancelled) setFipeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [watchedBrand, codigoModelo, watchedModelYear]);

  const selectFipeModel = (item: FipeModel) => {
    const brand = form.getValues("brand");
    form.setValue("modelName", item.nome, { shouldDirty: true, shouldValidate: true });
    setCodigoModelo(item.codigoModelo);
    setPlateFipeCandidates([]);
    const year = form.getValues("modelYear");
    if (!brand) return;
    api.fipe
      .codigo(brand, item.codigoModelo, Number.isFinite(year) ? year : undefined)
      .then((res) => form.setValue("codigoFipe", res.available ? res.codigoFipe ?? null : null))
      .catch(() => form.setValue("codigoFipe", null));
  };

  const plateDiff = (res: PlateLookupResponse) => {
    const next = plateToVehicleValues(res);
    return (Object.keys(PLATE_FIELD_LABELS) as Array<keyof VeiculoFormData>)
      .filter((key) => next[key] !== undefined && String(next[key]) !== String(form.getValues(key) ?? ""))
      .map((key) => ({ key, label: PLATE_FIELD_LABELS[key] as string, from: form.getValues(key), to: next[key] }));
  };

  const applyPlateResult = (res: PlateLookupResponse, withUndo: boolean) => {
    const next = plateToVehicleValues(res);
    const keys = Object.keys(next) as Array<keyof VeiculoFormData>;
    const snapshot = Object.fromEntries(keys.map((key) => [key, form.getValues(key)]));
    const previousCodigo = { codigoModelo, codigoFipe: form.getValues("codigoFipe") };
    keys.forEach((key) => {
      if (key === "licensePlate" && !form.getValues("licensePlate")) return;
      form.setValue(key, next[key] as never, { shouldDirty: true, shouldValidate: true });
    });
    form.setValue("codigoFipe", null);
    setCodigoModelo(null);
    setFipeConsulta(null);
    const auto = res.fipe?.autoSelect;
    if (auto) {
      selectFipeModel(auto);
    } else {
      setPlateFipeCandidates(res.fipe?.candidates ?? []);
    }
    if (withUndo) {
      toast("Formulário preenchido pela placa.", {
        action: {
          label: "Desfazer",
          onClick: () => {
            keys.forEach((key) => form.setValue(key, snapshot[key] as never, { shouldDirty: true }));
            setCodigoModelo(previousCodigo.codigoModelo);
            form.setValue("codigoFipe", previousCodigo.codigoFipe ?? null);
            setPlateFipeCandidates([]);
          },
        },
      });
    }
  };

  const handlePlateResult = (res: PlateLookupResponse) => {
    if (res.outcome !== "FOUND" || !res.vehicle) return;
    if (isEdit) {
      if (plateDiff(res).length === 0) {
        toast.success("Os dados da placa já batem com o cadastro.");
        return;
      }
      setPendingPlate(res);
      return;
    }
    applyPlateResult(res, true);
  };

  const onSubmit = async (data: VeiculoFormData) => {
    setSuccess(null);
    setError(null);
    const plateFormatted = !noPlate && data.licensePlate?.trim()
      ? formatLicensePlate(data.licensePlate)
      : "";
    if (!noPlate && !plateFormatted) {
      form.setError("licensePlate", {
        type: "manual",
        message: "Informe a placa ou marque “Moto sem placa”.",
      });
      return;
    }
    const imageUrlList = showPhotos
      ? vehicleImageUrls
      : vehicle?.imageUrlList ?? [];
    const body = {
      licensePlate: plateFormatted || null,
      brand: data.brand.trim(),
      modelName: data.modelName.trim(),
      codigoFipe: data.codigoFipe?.trim() || null,
      manufactureYear: data.manufactureYear,
      modelYear: data.modelYear,
      color: data.color.trim().toLowerCase(),
      kilometersDriven: data.kilometersDriven,
      suggestedPrice: data.suggestedPrice ?? null,
      fipeValue: liveFipeValue,
      inStock: data.inStock,
      published: showCatalogFields ? data.published : Boolean(vehicle?.published),
      description: showCatalogFields
        ? data.description?.trim() || null
        : vehicle?.description ?? null,
      imageUrlList,
      internalTags: data.internalTags ?? [],
      publicTags: data.publicTags ?? [],
      ownershipKind: data.ownershipKind ?? "OWN",
      ownerId: data.ownershipKind === "THIRD_PARTY" ? data.ownerId || null : null,
      acquisitionOrigin: tradeIn ? "TRADE_IN" : resolveAcquisitionOrigin(data.ownershipKind, vehicle),
      baseCost: data.ownershipKind === "THIRD_PARTY" ? data.agreedPayout ?? 0 : data.baseCost ?? 0,
      agreedPayout: data.ownershipKind === "THIRD_PARTY" ? data.agreedPayout ?? 0 : null,
      chassis: data.chassis ? normalizeChassis(data.chassis) : null,
      renavam: data.renavam ? normalizeRenavam(data.renavam) : null,
      engineCc: data.engineCc ?? null,
      fuelType: data.fuelType ?? null,
      ncmCode: vehicle?.ncmCode ?? null,
      fipeBadgeHidden,
      fipeRefreshed: Boolean(fipeConsulta?.available && fipeConsulta.valor != null) || fipeCheckedNow,
    };

    try {
      let ref = plateFormatted;
      if (isEdit) {
        if (!plateForPath) {
          setError("Não foi possível identificar o veículo. Recarregue a página.");
          return;
        }
        await api.vehicles.atualizar(plateForPath, body);
        ref = plateFormatted || vehicle?.id || plateForPath;
        setSuccess("Veículo atualizado com sucesso.");
      } else {
        const created = await api.vehicles.criar(body);
        ref = plateFormatted || created.id || "";
        setSuccess("Veículo cadastrado com sucesso.");
        form.reset(tradeIn ? { ...emptyDefaults, ...tradeInDefaults } : emptyDefaults);
        setVehicleImageUrls([]);
      }
      onSuccessWithPlate?.(ref);
      onSuccess?.();
    } catch (e) {
      setError(
        apiErrorMessage(
          e,
          isEdit ? "Erro ao atualizar veículo." : "Erro ao cadastrar veículo."
        )
      );
    }
  };

  const formContent = (
        <form onSubmit={readOnly ? (e) => e.preventDefault() : form.handleSubmit(onSubmit)} className="@container min-w-0 space-y-6">
      <fieldset disabled={readOnly} className="min-w-0 space-y-6 border-0 p-0">
      {success && (
        <div className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300">
          {success}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {plateChanged && (
        <p className="rounded-xl border border-line bg-surface p-3 text-sm text-ink-muted">
          A identidade do veículo não muda: compras, vendas e trocas continuam
          vinculadas. Só a placa cadastral é corrigida.
        </p>
      )}

      <div className="grid min-w-0 gap-6 @lg:grid-cols-2">
        <FormField
          name="licensePlate"
          label="Placa"
          error={noPlate ? undefined : form.formState.errors.licensePlate}
        >
          <label className="mb-2 flex items-center gap-2 text-sm text-ink">
            <Checkbox
              id="noPlate"
              checked={noPlate}
              onCheckedChange={(value) => {
                const checked = value === true;
                setNoPlate(checked);
                if (checked) {
                  form.setValue("licensePlate", "");
                  form.clearErrors("licensePlate");
                }
              }}
            />
            Moto sem placa
            <span className="text-xs text-ink-muted">(trilha, competição, elétrica, 0 km)</span>
          </label>
          {noPlate ? (
            <div className="rounded-xl border border-line bg-surface p-3 text-sm">
              <p className="text-ink-muted">Identificação no lugar da placa</p>
              <p className="font-mono text-base font-semibold text-ink">
                {vehicle?.internalCode || "Gerada ao salvar (SP-0001…)"}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Use esse código para achar a moto nas vendas e trocas. Se tiver, preencha também o chassi.
              </p>
            </div>
          ) : (
            <>
              <Controller
                control={form.control}
                name="licensePlate"
                render={({ field }) => (
                  <Input
                    id="licensePlate"
                    placeholder="Ex.: ABC-1B23"
                    value={field.value ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value;
                      field.onChange(raw.trim() ? formatLicensePlate(raw) : "");
                    }}
                    onBlur={field.onBlur}
                    maxLength={8}
                    className={cn(form.formState.errors.licensePlate && "border-destructive")}
                  />
                )}
              />
              {!readOnly && (
                <PlateLookupButton className="mt-2" plate={watchedPlate} onResult={handlePlateResult} />
              )}
            </>
          )}
        </FormField>

        <FormField name="brand" label="Marca" required error={form.formState.errors.brand}>
          <Controller
            control={form.control}
            name="brand"
            render={({ field }) => (
              <CreatableCombobox
                id="brand"
                value={field.value}
                error={!!form.formState.errors.brand}
                placeholder="Selecione ou digite a marca"
                searchPlaceholder="Buscar ou adicionar marca"
                pinned={[...PINNED_MOTO_BRANDS]}
                options={MOTO_BRANDS.map((brand) => ({
                  value: brand,
                  label: brand.replace(/_/g, " "),
                }))}
                onValueChange={(next) => {
                  field.onChange(next);
                  form.setValue("codigoFipe", null);
                  setCodigoModelo(null);
                  setFipeConsulta(null);
                }}
              />
            )}
          />
        </FormField>

        <FormField name="modelName" label="Modelo" required error={form.formState.errors.modelName}>
          {plateFipeCandidates.length > 0 && (
            <div className="mb-2 space-y-1.5 rounded-xl border border-brand/30 bg-brand/5 p-2">
              <p className="text-xs text-ink-muted">Escolha o modelo FIPE que corresponde à placa:</p>
              <div className="flex flex-wrap gap-1.5">
                {plateFipeCandidates.map((item) => (
                  <button
                    key={item.codigoModelo}
                    type="button"
                    onClick={() => selectFipeModel(item)}
                    className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-brand/60"
                  >
                    {item.nome}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPlateFipeCandidates([])}
                  className="px-1 text-xs text-ink-subtle underline-offset-2 hover:underline"
                >
                  manter nome da placa
                </button>
              </div>
            </div>
          )}
          <Controller
            control={form.control}
            name="modelName"
            render={({ field }) => (
              <FipeModelAutocomplete
                id="modelName"
                brand={form.watch("brand")}
                year={form.watch("modelYear")}
                value={field.value}
                codigoFipe={form.watch("codigoFipe")}
                error={!!form.formState.errors.modelName}
                onModelChange={(modelName, codigoFipe, nextCodigoModelo) => {
                  field.onChange(modelName);
                  form.setValue("codigoFipe", codigoFipe);
                  if (nextCodigoModelo !== undefined) {
                    setCodigoModelo(nextCodigoModelo);
                  }
                }}
              />
            )}
          />
        </FormField>

        <FormField
          name="manufactureYear"
          label="Ano de fabricação"
          required
          error={form.formState.errors.manufactureYear}
        >
          <Input
            id="manufactureYear"
            type="number"
            placeholder="Ex.: 1998"
            {...form.register("manufactureYear", { valueAsNumber: true })}
            className={cn(form.formState.errors.manufactureYear && "border-destructive")}
          />
        </FormField>

        <FormField
          name="modelYear"
          label="Ano do modelo"
          required
          error={form.formState.errors.modelYear}
        >
          <Input
            id="modelYear"
            type="number"
            placeholder="Ex.: 1998"
            {...form.register("modelYear", { valueAsNumber: true })}
            className={cn(form.formState.errors.modelYear && "border-destructive")}
          />
        </FormField>

        <FormField name="color" label="Cor" required error={form.formState.errors.color}>
          <Controller
            control={form.control}
            name="color"
            render={({ field }) => (
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  id="color"
                  value={field.value}
                  onChange={(e) => field.onChange(e.target.value)}
                  className="h-11 w-14 cursor-pointer rounded-xl border border-line bg-transparent p-1"
                  title="Selecionar cor"
                />
                <Input
                  value={field.value}
                  onChange={(e) => field.onChange(e.target.value)}
                  placeholder="#000000"
                  className={cn("font-mono uppercase", form.formState.errors.color && "border-destructive")}
                  maxLength={7}
                />
              </div>
            )}
          />
        </FormField>

        <FormField
          name="kilometersDriven"
          label="Quilometragem (km)"
          required
          error={form.formState.errors.kilometersDriven}
        >
          <Controller
            control={form.control}
            name="kilometersDriven"
            render={({ field }) => (
              <KilometersInput
                id="kilometersDriven"
                placeholder="Ex.: 25.000"
                value={field.value}
                onValueChange={(next) => field.onChange(next ?? 0)}
                onBlur={field.onBlur}
                error={!!form.formState.errors.kilometersDriven}
              />
            )}
          />
        </FormField>

        <div className="space-y-3 rounded-xl border border-line p-4 @lg:col-span-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">Identificação fiscal</h3>
            <p className="text-xs text-ink-muted">
              Opcional para cadastrar; a NF-e exige chassi e RENAVAM. Os PDFs de Documentos usam daqui.
            </p>
          </div>
          <div className="grid min-w-0 gap-4 @lg:grid-cols-2">
            <FormField name="chassis" label="Chassi" error={form.formState.errors.chassis}>
              <Input
                id="chassis"
                autoComplete="off"
                maxLength={20}
                placeholder="17 caracteres (sem I, O ou Q)"
                className="font-mono uppercase"
                {...form.register("chassis", {
                  setValueAs: (value: string) => normalizeChassis(value) || null,
                })}
              />
            </FormField>
            <FormField name="renavam" label="RENAVAM" error={form.formState.errors.renavam}>
              <Input
                id="renavam"
                inputMode="numeric"
                autoComplete="off"
                maxLength={11}
                placeholder="11 dígitos"
                className="font-mono"
                {...form.register("renavam", {
                  setValueAs: (value: string) => (value ? normalizeRenavam(value) : null),
                })}
              />
            </FormField>
            <FormField name="engineCc" label="Cilindrada (cc)" error={form.formState.errors.engineCc}>
              <Input
                id="engineCc"
                type="number"
                inputMode="numeric"
                min={1}
                placeholder="Ex.: 160"
                {...form.register("engineCc", {
                  setValueAs: (value: string) => (value === "" || value == null ? null : Number(value)),
                })}
              />
            </FormField>
            <FormField name="fuelType" label="Combustível" error={form.formState.errors.fuelType}>
              <Controller
                control={form.control}
                name="fuelType"
                render={({ field }) => (
                  <Select
                    value={field.value ?? "__NONE__"}
                    onValueChange={(value) => field.onChange(value === "__NONE__" ? null : value)}
                  >
                    <SelectTrigger id="fuelType">
                      <SelectValue placeholder="Não informado" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__NONE__">Não informado</SelectItem>
                      <SelectItem value="GASOLINA">Gasolina</SelectItem>
                      <SelectItem value="FLEX">Flex</SelectItem>
                      <SelectItem value="ETANOL">Etanol</SelectItem>
                      <SelectItem value="ELETRICO">Elétrico</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
          </div>
          <p className="text-xs text-ink-muted">
            NCM da nota: <strong className="text-ink">{ncmSugerido}</strong>{" "}
            {watchedFuel === "ELETRICO" ? "(elétrica)" : "(calculado pela cilindrada)"}
          </p>
        </div>

        <FormField name="inStock" label="Em estoque" error={form.formState.errors.inStock}>
          <Controller
            control={form.control}
            name="inStock"
            render={({ field }) => (
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  id="inStock"
                  checked={field.value}
                  onChange={(e) => field.onChange(e.target.checked)}
                  className="h-4 w-4 rounded border-line"
                />
                <span className="text-sm text-ink">Sim, veículo disponível em estoque</span>
              </label>
            )}
          />
          {isEdit && watchedInStock === false && (
            <p className="text-xs text-ink-subtle">
              Fora de estoque o SoR marca como vendido e remove a publicação no catálogo.
            </p>
          )}
        </FormField>

        {tradeIn && (
          <p className="rounded-xl border border-line bg-surface p-3 text-sm text-ink-muted @lg:col-span-2">
            Moto que o cliente entrega na troca. O custo dela é a avaliação que você informar na troca.
          </p>
        )}

        {showFinancial && !tradeIn && (
        <FormField name="ownershipKind" label="Propriedade" error={form.formState.errors.ownershipKind}>
          <Controller
            control={form.control}
            name="ownershipKind"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(value) => {
                  field.onChange(value);
                  if (value === "OWN") form.setValue("ownerId", "");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Tipo de estoque" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="OWN">Estoque próprio</SelectItem>
                  <SelectItem value="THIRD_PARTY">De terceiro</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
        )}

        {showFinancial && !tradeIn && watchedOwnership === "OWN" && (
          <FormField
            name="baseCost"
            label="Custo base"
            required
            error={form.formState.errors.baseCost}
            hint={FIELD_HINTS.baseCost}
          >
            <Controller
              control={form.control}
              name="baseCost"
              render={({ field }) => (
                <CurrencyInput
                  id="baseCost"
                  placeholder="R$ 0,00"
                  value={field.value}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                  error={!!form.formState.errors.baseCost}
                  disabled={readOnly}
                />
              )}
            />
          </FormField>
        )}

        {showFinancial && watchedOwnership === "THIRD_PARTY" && (
          <FormField
            name="ownerId"
            label="Dono / consignante"
            required
            error={form.formState.errors.ownerId}
          >
            <Controller
              control={form.control}
              name="ownerId"
              render={({ field }) => (
                <ContactPicker
                  value={field.value || ""}
                  onValueChange={(id) => field.onChange(id)}
                  placeholder="Buscar contato dono..."
                  error={!!form.formState.errors.ownerId}
                />
              )}
            />
          </FormField>
        )}

        {showFinancial && watchedOwnership === "THIRD_PARTY" && (
          <FormField
            name="agreedPayout"
            label="Valor de repasse combinado"
            required
            error={form.formState.errors.agreedPayout}
            hint={FIELD_HINTS.payoutAmount}
          >
            <Controller
              control={form.control}
              name="agreedPayout"
              render={({ field }) => (
                <CurrencyInput
                  id="agreedPayout"
                  placeholder="R$ 0,00"
                  value={field.value}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                  error={!!form.formState.errors.agreedPayout}
                  disabled={readOnly}
                />
              )}
            />
          </FormField>
        )}

        <FormField
          name="suggestedPrice"
          label="Preço sugerido (tabela da loja)"
          error={form.formState.errors.suggestedPrice}
          className="@lg:col-span-2"
        >
          <div className="flex flex-col gap-2 @md:flex-row @md:items-center">
            <div className="min-w-[12rem] @md:max-w-xs @md:flex-1">
            <Controller
              control={form.control}
              name="suggestedPrice"
              render={({ field }) => (
                <CurrencyInput
                  id="suggestedPrice"
                  placeholder="R$ 0,00"
                  value={field.value}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                  error={!!form.formState.errors.suggestedPrice}
                />
              )}
            />
            </div>
            {fipeHint?.tone === "below" && (
              <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm font-medium text-emerald-700 dark:text-emerald-300">
                🔥 {formatFipePercent(fipeHint.percentage)}% abaixo da FIPE (Economia de{" "}
                {formatBRL(fipeHint.savings)})
              </p>
            )}
            {fipeHint?.tone === "aligned" && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-800 dark:text-amber-200">
                Preço alinhado com a Tabela FIPE
              </p>
            )}
            {fipeHint?.tone === "above" && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-700 dark:text-red-300">
                Atenção: {formatFipePercent(fipeHint.percentage)}% acima da Tabela FIPE
              </p>
            )}
          </div>
          <p className="text-xs text-ink-subtle">
            Valor público do catálogo. A IA de atendimento usa este número — não inventa preço.
          </p>
        </FormField>

        {(fipeLoading || fipeConsulta) && (
          <div className="@lg:col-span-2">
            <FipeConsultaCard
              data={fipeConsulta}
              loading={fipeLoading}
              onUseSuggestedPrice={(valor) =>
                form.setValue("suggestedPrice", valor, { shouldDirty: true })
              }
            />
          </div>
        )}

        {liveFipeValue != null && (
          <div className="@lg:col-span-2 space-y-2 rounded-xl border border-line bg-surface px-4 py-3">
            <p className="text-sm font-medium text-ink">Selo &quot;abaixo da FIPE&quot; no catálogo</p>
            <p className="text-xs text-ink-subtle">{fipeBadgeHint(vehicle, fipeConsulta?.available === true)}</p>
            <label className="flex items-center gap-2 text-sm text-ink-muted">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-brand,#eb0b0b)]"
                checked={fipeBadgeHidden}
                onChange={(e) => setFipeBadgeHidden(e.target.checked)}
              />
              Não mostrar o selo nesta moto
            </label>
            {isEdit && !(fipeConsulta?.available && fipeConsulta.valor != null) && (
              <label className="flex items-center gap-2 text-sm text-ink-muted">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--color-brand,#eb0b0b)]"
                  checked={fipeCheckedNow}
                  onChange={(e) => setFipeCheckedNow(e.target.checked)}
                />
                Conferi este valor na Tabela FIPE deste mês
              </label>
            )}
          </div>
        )}

        {showFinancial && (
        <FormField
          name="internalTags"
          label="Tags internas"
          error={form.formState.errors.internalTags}
          className="@lg:col-span-2"
        >
          <Controller
            control={form.control}
            name="internalTags"
            render={({ field }) => (
              <TagInput
                id="internalTags"
                visibility="INTERNAL"
                value={field.value ?? []}
                onChange={field.onChange}
                placeholder="Ex.: Consignado, Aguardando peça"
              />
            )}
          />
          <p className="text-xs text-ink-subtle">Só o painel admin vê estas tags.</p>
        </FormField>
        )}

        <FormField
          name="publicTags"
          label="Tags públicas"
          error={form.formState.errors.publicTags}
          className="@lg:col-span-2"
        >
          <Controller
            control={form.control}
            name="publicTags"
            render={({ field }) => (
              <TagInput
                id="publicTags"
                visibility="PUBLIC"
                value={field.value ?? []}
                onChange={field.onChange}
                placeholder="Ex.: Único dono, Placa Mercosul"
              />
            )}
          />
          <p className="text-xs text-ink-subtle">
            Aparecem no catálogo e na API pública para a IA.
          </p>
        </FormField>

        {showCatalogFields && (
        <FormField
          name="description"
          label="Descrição (opcional)"
          error={form.formState.errors.description}
          className="@lg:col-span-2"
        >
          <textarea
            id="description"
            rows={3}
            placeholder="Observações internas ou texto da vitrine"
            {...form.register("description")}
            className={cn(
              "flex w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus-visible:border-brand focus-visible:outline-none",
              form.formState.errors.description && "border-destructive"
            )}
          />
        </FormField>
        )}

        {showPhotos && (
          <div className="@lg:col-span-2 space-y-2">
            <p className="text-sm font-medium leading-none text-ink-muted">Fotos do catálogo</p>
            <p className="text-xs text-ink-subtle">
              Recorte 4:3 no editor antes de enviar. Arraste para ordenar; a primeira é a capa.
            </p>
            <VehiclePhotoPipeline
              committedImageUrls={vehicleImageUrls}
              onCommittedImageUrlsChange={setVehicleImageUrls}
              onBlockingChange={setPhotosBlockingSave}
              disabled={form.formState.isSubmitting}
            />
          </div>
        )}

        {showCatalogFields && (
        <FormField
          name="published"
          label="Publicar no Catálogo Público"
          error={form.formState.errors.published}
          className="@lg:col-span-2"
        >
          <Controller
            control={form.control}
            name="published"
            render={({ field }) => (
              <label className="flex items-center justify-between rounded-xl border border-line px-3 py-2">
                <span className="text-sm text-ink">Publicar no Catálogo Público</span>
                <button
                  type="button"
                  onClick={() => field.onChange(!field.value)}
                  className={cn(
                    "relative h-6 w-11 rounded-full transition-colors",
                    field.value ? "bg-emerald-500" : "bg-muted"
                  )}
                  aria-pressed={field.value}
                >
                  <span
                    className={cn(
                      "absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform",
                      field.value ? "translate-x-5" : "translate-x-0.5"
                    )}
                  />
                </button>
              </label>
            )}
          />
        </FormField>
        )}
      </div>
      </fieldset>

      <div className="flex flex-wrap justify-end gap-3">
        {readOnly ? null : !isEdit && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              form.reset(tradeIn ? { ...emptyDefaults, ...tradeInDefaults } : emptyDefaults);
              setVehicleImageUrls([]);
            }}
          >
            Limpar
          </Button>
        )}
        {readOnly ? null : (
        <Button type="submit" disabled={form.formState.isSubmitting || photosBlockingSave}>
          {form.formState.isSubmitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {isEdit ? "Salvando…" : "Cadastrando…"}
            </>
          ) : isEdit ? (
            "Salvar alterações"
          ) : (
            "Cadastrar veículo"
          )}
        </Button>
        )}
      </div>
      <AlertDialog open={pendingPlate != null} onOpenChange={(open) => !open && setPendingPlate(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Aplicar os dados da placa?</AlertDialogTitle>
            <AlertDialogDescription>
              Estes campos do cadastro vão mudar. Os demais ficam como estão.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="space-y-1 text-sm">
            {pendingPlate &&
              plateDiff(pendingPlate).map((item) => (
                <li key={item.key} className="flex flex-wrap gap-x-2">
                  <span className="text-ink-subtle">{item.label}:</span>
                  <span className="text-ink-muted line-through">{String(item.from ?? "—")}</span>
                  <span className="font-medium text-ink">→ {String(item.to ?? "—")}</span>
                </li>
              ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter cadastro</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingPlate) applyPlateResult(pendingPlate, false);
                setPendingPlate(null);
              }}
            >
              Aplicar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );

  if (insideModal) return formContent;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {hideFinancial ? "Ficha comercial" : isEdit ? "Editar veículo" : "Cadastrar veículo"}
        </CardTitle>
        <CardDescription>
          {hideFinancial
            ? "Dados para simulação de financiamento. Custos e lucro não aparecem neste perfil."
            : isEdit
            ? "Atualize os dados estruturais, inclusive a placa."
            : "Preencha os dados do veículo para adicionar ao estoque."}
        </CardDescription>
      </CardHeader>
      <CardContent>{formContent}</CardContent>
    </Card>
  );
}
