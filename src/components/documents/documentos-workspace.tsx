"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  BookOpenCheck,
  FileSignature,
  FileText,
  HandCoins,
  Handshake,
  Loader2,
  ReceiptText,
  ScrollText,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/ui/currency-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { api } from "@/lib/api";
import {
  DOCUMENT_KINDS,
  formatLongDate,
  parseDocumentAmount,
  readDocumentKind,
  STORE,
  todayLocalIso,
  valorPorExtenso,
  type DocumentKind,
} from "@/lib/documents";
import {
  describePayments,
  emptyPayment,
  paymentMethodFromFiscalCode,
  type DocumentPayment,
} from "@/lib/document-payments";
import { formatBRL, formatDocument, formatStoredPhone, partnerSelectLabel } from "@/lib/masks";
import { addMonthsIso, formatShortDate, MAX_INSTALLMENTS, previewInstallments } from "@/lib/receivables";
import { cn } from "@/lib/utils";
import { vehicleColorName } from "@/lib/vehicle-color";
import { plateLabel, vehicleKey } from "@/lib/vehicle-ref";
import type { Address, PartnerDetail, PartnerSummary, ReceivableAccount, Vehicle } from "@/types";
import { PaymentsField } from "./payments-field";
import type { DocumentDraft, DocumentInstallmentView } from "./types";

const DocumentPreview = dynamic(
  () => import("@/components/documents/document-preview").then((mod) => mod.DocumentPreview),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[720px] items-center justify-center rounded-xl border border-line">
        <Loader2 className="h-6 w-6 animate-spin text-ink-muted" />
      </div>
    ),
  }
);

const KIND_HINT: Record<DocumentKind, string> = {
  contrato: "O contato entra como comprador. A loja entra como vendedora.",
  recibo: "O contato entra como pagador. A loja assina o recibo.",
  consignacao: "O contato entra como consignante. A loja recebe o veículo sem ficar dona dele.",
  promissoria: "O contato entra como emitente (devedor). Ideal para dívida de pagamento único.",
  carne: "Uma lâmina por parcela, até 4 por folha: canhoto da loja à esquerda, recibo do cliente à direita.",
};

const AMOUNT_LABEL: Record<DocumentKind, string> = {
  contrato: "Valor da venda",
  recibo: "Valor recebido",
  consignacao: "Valor de referência",
  promissoria: "Valor da promissória",
  carne: "Valor total do carnê",
};

const KIND_CARDS: { value: DocumentKind; icon: typeof FileText; caption: string }[] = [
  { value: "contrato", icon: FileSignature, caption: "Venda de moto" },
  { value: "recibo", icon: ReceiptText, caption: "Pagamento ou sinal" },
  { value: "consignacao", icon: Handshake, caption: "Moto de terceiro" },
  { value: "promissoria", icon: ScrollText, caption: "Dívida em 1 pagamento" },
  { value: "carne", icon: BookOpenCheck, caption: "Dívida parcelada" },
];

const DEBT_KINDS: readonly DocumentKind[] = ["promissoria", "carne"];

export function DocumentosWorkspace() {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const amountSource = useRef<"user" | "query" | "auto" | "empty">(
    parseDocumentAmount(searchParams.get("amount")) != null ? "query" : "empty"
  );
  const previousPlate = useRef<string | null>(null);

  const [kind, setKind] = useState<DocumentKind>(() => readDocumentKind(searchParams.get("type")));
  const [vehicleId, setVehicleId] = useState(() => searchParams.get("vehicleId") ?? "");
  const [contactId, setContactId] = useState(() => searchParams.get("contactId") ?? "");
  const [amount, setAmount] = useState<number | undefined>(() => parseDocumentAmount(searchParams.get("amount")));
  const [payments, setPayments] = useState<DocumentPayment[]>(() => [
    emptyPayment(1, paymentMethodFromFiscalCode(searchParams.get("payment"))),
  ]);
  const [date, setDate] = useState(() => {
    const param = searchParams.get("date");
    return param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : todayLocalIso();
  });
  const [dueDate, setDueDate] = useState(() => addMonthsIso(todayLocalIso(), 1));
  const [installmentsText, setInstallmentsText] = useState("3");
  const [reference, setReference] = useState("");
  const [receivableId, setReceivableId] = useState(() => searchParams.get("receivableId") ?? "");
  const [receivable, setReceivable] = useState<ReceivableAccount | null>(null);
  const [receivableError, setReceivableError] = useState<string | null>(null);
  /** null = cor da ficha; texto = corrigida à mão só neste PDF. */
  const [colorOverride, setColorOverride] = useState<string | null>(null);
  const [chassis, setChassis] = useState("");
  const [renavam, setRenavam] = useState("");

  const [vehicleQuery, setVehicleQuery] = useState("");
  const [contactQuery, setContactQuery] = useState("");
  const [vehicleOptions, setVehicleOptions] = useState<Vehicle[]>([]);
  const [contactOptions, setContactOptions] = useState<PartnerSummary[]>([]);
  const [vehiclesLoading, setVehiclesLoading] = useState(false);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  // O que a loja prometeu pagar nesta moto (compromisso já aberto ou campanha ativa).
  const [ipva, setIpva] = useState<{ ipvaYear: number; includesLicensing?: boolean } | null>(null);
  const [contact, setContact] = useState<PartnerDetail | null>(null);
  const [vehicleError, setVehicleError] = useState<string | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(query);
    const nextVehicle = params.get("vehicleId");
    const nextContact = params.get("contactId");
    const nextType = params.get("type");
    const nextDate = params.get("date");
    const nextAmount = parseDocumentAmount(params.get("amount"));
    const nextReceivable = params.get("receivableId");
    if (nextReceivable) setReceivableId(nextReceivable);
    if (nextVehicle) setVehicleId(nextVehicle);
    if (nextContact) setContactId(nextContact);
    if (nextType) setKind(readDocumentKind(nextType));
    if (nextDate && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)) setDate(nextDate);
    const nextPayment = paymentMethodFromFiscalCode(params.get("payment"));
    if (nextPayment) setPayments([emptyPayment(1, nextPayment)]);
    if (nextAmount != null) {
      setAmount(nextAmount);
      amountSource.current = "query";
    }
  }, [query]);

  // Conta a receber (/receber → "Carnê / Promissória"): cliente, moto, valor e parcelas vêm dela.
  useEffect(() => {
    const id = receivableId.trim();
    if (!id) {
      setReceivable(null);
      setReceivableError(null);
      return;
    }
    let cancelled = false;
    setReceivableError(null);
    api.receivables
      .buscar(id)
      .then((account) => {
        if (cancelled) return;
        setReceivable(account);
        setContactId(account.partner.id);
        setVehicleId(account.vehicle ? vehicleKey(account.vehicle) : "");
        setReference(account.description);
        const pending = account.installments.filter((item) => item.status === "PENDING");
        setAmount(account.remainingAmount > 0 ? account.remainingAmount : account.totalAmount);
        amountSource.current = "query";
        setDueDate(pending[0]?.dueDate ?? account.installments[0]?.dueDate ?? addMonthsIso(todayLocalIso(), 1));
        setInstallmentsText(String(account.installmentsCount));
      })
      .catch((error) => {
        if (!cancelled) {
          setReceivable(null);
          setReceivableError(error instanceof Error ? error.message : "Conta a receber não encontrada.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [receivableId]);

  useEffect(() => {
    if (previousPlate.current == null) {
      previousPlate.current = vehicleId;
      return;
    }
    if (previousPlate.current !== vehicleId) {
      previousPlate.current = vehicleId;
      setColorOverride(null);
      setChassis("");
      setRenavam("");
    }
  }, [vehicleId]);

  // Chassi e RENAVAM salvos na ficha da moto preenchem o documento (dá para editar aqui).
  useEffect(() => {
    if (vehicle?.chassis) setChassis((current) => current || vehicle.chassis || "");
    if (vehicle?.renavam) setRenavam((current) => current || vehicle.renavam || "");
  }, [vehicle?.chassis, vehicle?.renavam]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setVehiclesLoading(true);
      api.vehicles
        .listar(0, 20, { search: vehicleQuery.trim() || undefined })
        .then((response) => {
          if (!cancelled) setVehicleOptions(response.content || []);
        })
        .catch(() => {
          if (!cancelled) setVehicleOptions([]);
        })
        .finally(() => {
          if (!cancelled) setVehiclesLoading(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [vehicleQuery]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setContactsLoading(true);
      api.customers
        .listar(0, 20, contactQuery.trim() || undefined)
        .then((response) => {
          if (!cancelled) setContactOptions(response.content || []);
        })
        .catch(() => {
          if (!cancelled) setContactOptions([]);
        })
        .finally(() => {
          if (!cancelled) setContactsLoading(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [contactQuery]);

  useEffect(() => {
    const plate = vehicleId.trim();
    if (!plate) {
      setVehicle(null);
      setVehicleError(null);
      return;
    }
    let cancelled = false;
    setVehicleError(null);
    api.vehicles
      .buscarPorPlaca(plate)
      .then((data) => {
        if (!cancelled) setVehicle(data);
      })
      .catch((error) => {
        if (!cancelled) {
          setVehicle(null);
          setVehicleError(error instanceof Error ? error.message : "Moto não encontrada.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId]);

  useEffect(() => {
    if (!vehicle) {
      setIpva(null);
      return;
    }
    const promo = vehicle.promotion;
    const fromCampaign =
      promo?.kind === "IPVA_INCLUDED" && promo.status === "ACTIVE" && (promo.ipvaAmount ?? 0) > 0
        && promo.ipvaYear
        ? { ipvaYear: promo.ipvaYear, includesLicensing: promo.includesLicensing }
        : null;
    let cancelled = false;
    api.ipva
      .porVenda({ vehicleId: vehicle.id })
      .then((row) => {
        if (!cancelled) setIpva(row ?? fromCampaign);
      })
      .catch(() => {
        if (!cancelled) setIpva(fromCampaign);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicle]);

  useEffect(() => {
    const id = contactId.trim();
    if (!id) {
      setContact(null);
      setContactError(null);
      return;
    }
    let cancelled = false;
    setContactError(null);
    api.customers
      .buscarPorId(id)
      .then((data) => {
        if (!cancelled) setContact(data);
      })
      .catch((error) => {
        if (!cancelled) {
          setContact(null);
          setContactError(error instanceof Error ? error.message : "Contato não encontrado.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [contactId]);

  useEffect(() => {
    if (amountSource.current === "user" || amountSource.current === "query") return;
    // Promissória e carnê cobram uma dívida: o preço sugerido da moto não serve de valor.
    if (DEBT_KINDS.includes(kind)) return;
    if (vehicle?.suggestedPrice != null && vehicle.suggestedPrice > 0) {
      setAmount(vehicle.suggestedPrice);
      amountSource.current = "auto";
      return;
    }
    if (amountSource.current === "auto") {
      setAmount(undefined);
      amountSource.current = "empty";
    }
  }, [vehicle, kind]);

  const vehicleSelectOptions = useMemo(() => {
    const options = vehicleOptions.map((item) => ({
      value: vehicleKey(item),
      label: `${item.brand.replace(/_/g, " ")} ${item.modelName} (${item.modelYear}) - ${plateLabel(item.licensePlate, item.internalCode)}`,
      searchText: `${item.brand} ${item.modelName} ${item.licensePlate ?? ""} ${item.color}`,
    }));
    if (vehicle && !options.some((option) => option.value === vehicleKey(vehicle))) {
      options.unshift({
        value: vehicleKey(vehicle),
        label: `${vehicle.brand.replace(/_/g, " ")} ${vehicle.modelName} (${vehicle.modelYear}) - ${plateLabel(vehicle.licensePlate, vehicle.internalCode)}`,
        searchText: `${vehicle.brand} ${vehicle.modelName} ${vehicle.licensePlate ?? ""} ${vehicle.color}`,
      });
    }
    return options;
  }, [vehicle, vehicleOptions]);

  const contactSelectOptions = useMemo(() => {
    const options = contactOptions.map((item) => ({
      value: item.id,
      label: partnerSelectLabel(item.name, item.document, item.city),
      searchText: `${item.name} ${item.document || ""} ${item.phoneNumber1 || ""} ${item.city || ""}`,
    }));
    if (contact && !options.some((option) => option.value === contact.id)) {
      options.unshift({
        value: contact.id,
        label: partnerSelectLabel(contact.name, contact.document, contact.address?.city),
        searchText: `${contact.name} ${contact.document || ""} ${contact.phoneNumber1 || ""}`,
      });
    }
    return options;
  }, [contact, contactOptions]);

  const color = colorOverride ?? vehicleColorName(vehicle?.color);
  const draft = useMemo(
    () =>
      buildDraft({
        kind,
        vehicle,
        vehicleId,
        contact,
        amount,
        payments,
        date,
        color,
        chassis,
        renavam,
        reference,
        dueDate,
        installmentsCount: Number.parseInt(installmentsText, 10) || 0,
        receivable,
      }),
    [
      kind,
      vehicle,
      vehicleId,
      contact,
      amount,
      payments,
      date,
      color,
      chassis,
      renavam,
      reference,
      dueDate,
      installmentsText,
      receivable,
    ]
  );
  const isDebt = DEBT_KINDS.includes(kind);
  const lockedByReceivable = Boolean(receivable) && isDebt;
  const fullDraft = useMemo(
    () => ({ ...draft, ipvaYear: ipva?.ipvaYear ?? null, ipvaIncludesLicensing: !!ipva?.includesLicensing }),
    [draft, ipva]
  );
  const previewDraft = useDebouncedValue(fullDraft, 350);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink md:text-3xl">Documentos</h1>
        <p className="text-sm text-muted-foreground md:text-base">
          {STORE.legalName} · CNPJ {STORE.cnpj} · {STORE.cityLine}. O PDF é gerado neste navegador.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5" role="radiogroup" aria-label="Tipo de documento">
        {KIND_CARDS.map((card) => {
          const option = DOCUMENT_KINDS.find((item) => item.value === card.value);
          const active = kind === card.value;
          const Icon = card.icon;
          return (
            <button
              key={card.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setKind(card.value)}
              className={cn(
                "flex min-w-0 items-start gap-3 rounded-2xl border p-3 text-left transition-colors",
                active
                  ? "border-brand/50 bg-brand/10 text-ink"
                  : "border-line bg-surface/40 text-ink-muted hover:border-ink-subtle hover:text-ink"
              )}
            >
              <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", active && "text-brand")} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-tight">{option?.label}</span>
                <span className="block text-xs text-ink-muted">{card.caption}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Dados do documento
            </CardTitle>
            <CardDescription>{KIND_HINT[kind]}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {receivableError ? <p className="text-xs text-destructive">{receivableError}</p> : null}
            {receivable ? (
              <div className="flex items-start gap-3 rounded-xl border border-brand/30 bg-brand/5 p-3 text-sm">
                <HandCoins className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-ink">{receivable.description}</div>
                  <div className="text-xs text-ink-muted">
                    {receivable.partner.name} · {receivable.installmentsCount}{" "}
                    {receivable.installmentsCount === 1 ? "parcela" : "parcelas"} · falta{" "}
                    {formatBRL(receivable.remainingAmount)}
                  </div>
                  <Link href="/receber" className="text-xs text-brand hover:underline">
                    Abrir Contas a Receber
                  </Link>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label="Desvincular conta a receber"
                  onClick={() => {
                    setReceivableId("");
                    amountSource.current = "user";
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : null}

            <div className="space-y-2">
              <Label>Moto</Label>
              <SearchableSelect
                options={vehicleSelectOptions}
                value={vehicleId || undefined}
                onValueChange={(value) => {
                  const next = value ?? "";
                  setVehicleId(next);
                  const found = vehicleOptions.find((item) => item.licensePlate === next) ?? null;
                  setVehicle(found);
                }}
                onSearchChange={setVehicleQuery}
                placeholder={
                  vehiclesLoading && !vehicle
                    ? "Buscando motos..."
                    : vehicleId && !vehicle && !vehicleError
                      ? `Carregando ${vehicleId}...`
                      : "Buscar moto por placa ou modelo"
                }
                emptyMessage={vehiclesLoading ? "Buscando..." : "Nenhuma moto encontrada"}
                allowClear
              />
              {vehicleError ? <p className="text-xs text-destructive">{vehicleError}</p> : null}
              {vehicle ? (
                <p className="text-xs text-muted-foreground">
                  {vehicle.brand.replace(/_/g, " ")} {vehicle.modelName} · {formatVehicleYear(vehicle)} · {vehicleColorName(vehicle.color) || "cor não informada"} ·{" "}
                  {plateLabel(vehicle.licensePlate, vehicle.internalCode)}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">Selecione uma moto para levar placa, ano, modelo e cor ao PDF.</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Contato</Label>
              <SearchableSelect
                options={contactSelectOptions}
                value={contactId || undefined}
                onValueChange={(value) => setContactId(value ?? "")}
                onSearchChange={setContactQuery}
                placeholder={
                  contactsLoading && !contact
                    ? "Buscando contatos..."
                    : contactId && !contact && !contactError
                      ? "Carregando contato..."
                      : "Buscar contato por nome ou documento"
                }
                emptyMessage={contactsLoading ? "Buscando..." : "Nenhum contato encontrado"}
                allowClear
              />
              {contactError ? <p className="text-xs text-destructive">{contactError}</p> : null}
              {contact ? (
                <p className="text-xs text-muted-foreground">
                  {contact.name}
                  {contact.document ? ` · ${formatDocument(contact.document)}` : ""}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="document-amount">{AMOUNT_LABEL[kind]}</Label>
                <CurrencyInput
                  id="document-amount"
                  disabled={lockedByReceivable && kind === "carne"}
                  value={amount}
                  onValueChange={(value) => {
                    amountSource.current = "user";
                    setAmount(value);
                  }}
                  placeholder="R$ 0,00"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="document-date">{isDebt ? "Data de emissão" : "Data"}</Label>
                <Input id="document-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
              </div>
            </div>

            {isDebt ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="document-due">{kind === "carne" ? "1º vencimento" : "Vencimento"}</Label>
                    <Input
                      id="document-due"
                      type="date"
                      value={dueDate}
                      disabled={lockedByReceivable && kind === "carne"}
                      onChange={(event) => setDueDate(event.target.value)}
                    />
                  </div>
                  {kind === "carne" ? (
                    <div className="space-y-2">
                      <Label htmlFor="document-installments">Parcelas</Label>
                      <Input
                        id="document-installments"
                        type="number"
                        min={1}
                        max={MAX_INSTALLMENTS}
                        inputMode="numeric"
                        value={installmentsText}
                        disabled={lockedByReceivable}
                        onChange={(event) => setInstallmentsText(event.target.value.replace(/\D/g, "").slice(0, 3))}
                      />
                    </div>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="document-reference">Referência da dívida</Label>
                  <Input
                    id="document-reference"
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    placeholder="Ex.: Restante venda Bros 160"
                  />
                </div>
                {lockedByReceivable && kind === "carne" ? (
                  <p className="text-xs text-muted-foreground">
                    Valores e vencimentos vêm da conta a receber. Para mudar, desvincule a conta.
                  </p>
                ) : null}
              </>
            ) : null}

            {/* Promissória e carnê não imprimem forma de pagamento. */}
            {isDebt ? null : (
              <PaymentsField
                payments={payments}
                onChange={setPayments}
                total={kind === "consignacao" ? undefined : amount}
              />
            )}

            <div className="space-y-2">
              <Label htmlFor="document-color">Cor</Label>
              <Input
                id="document-color"
                value={color}
                onChange={(event) => setColorOverride(event.target.value)}
                placeholder="Ex.: Vermelha"
                autoComplete="off"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="document-chassis">Chassi</Label>
                <Input
                  id="document-chassis"
                  value={chassis}
                  onChange={(event) => setChassis(event.target.value.toUpperCase())}
                  placeholder="Se houver"
                  autoComplete="off"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="document-renavam">RENAVAM</Label>
                <Input
                  id="document-renavam"
                  value={renavam}
                  onChange={(event) => setRenavam(event.target.value.replace(/\D/g, "").slice(0, 11))}
                  placeholder="Se houver"
                  inputMode="numeric"
                  autoComplete="off"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Vêm da ficha da moto quando estão cadastrados. Confira a cor com o documento da moto: o nome é o mais próximo
              da cor escolhida no cadastro. Mudar aqui vale só para este PDF.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pré-visualização</CardTitle>
            <CardDescription>O PDF acompanha o formulário. Baixe ou imprima quando o texto estiver certo.</CardDescription>
          </CardHeader>
          <CardContent>
            <DocumentPreview draft={previewDraft} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function buildDraft(input: {
  kind: DocumentKind;
  vehicle: Vehicle | null;
  vehicleId: string;
  contact: PartnerDetail | null;
  amount: number | undefined;
  payments: DocumentPayment[];
  date: string;
  color: string;
  chassis: string;
  renavam: string;
  reference: string;
  dueDate: string;
  installmentsCount: number;
  receivable: ReceivableAccount | null;
}): DocumentDraft {
  const dateIso = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayLocalIso();
  const payment = describePayments(input.payments) || "não informada";
  return {
    kind: input.kind,
    dateIso,
    dateLabel: formatLongDate(dateIso),
    amountLabel: input.amount != null ? formatBRL(input.amount) : "não informado",
    amountWords: input.amount != null ? valorPorExtenso(input.amount) : "",
    paymentMethod: payment,
    reference: input.reference,
    installments: buildInstallments(input),
    party: {
      name: input.contact?.name?.trim() || "contato não selecionado",
      document: input.contact?.document ? `CPF/CNPJ ${formatDocument(input.contact.document)}` : "CPF/CNPJ não informado",
      phone: formatPartyPhone(input.contact),
      address: formatPartyAddress(input.contact?.address),
    },
    vehicle: input.vehicle
      ? {
          licensePlate: plateLabel(input.vehicle.licensePlate, input.vehicle.internalCode),
          brandModel: `${input.vehicle.brand.replace(/_/g, " ")} ${input.vehicle.modelName}`.trim(),
          year: formatVehicleYear(input.vehicle),
          color: input.color.trim() || "não informada",
          kilometers: `${new Intl.NumberFormat("pt-BR").format(input.vehicle.kilometersDriven)} km`,
          chassis: input.chassis.trim(),
          renavam: input.renavam.trim(),
        }
      : {
          licensePlate: input.vehicleId.trim() || "não informada",
          brandModel: "não informado",
          year: "não informado",
          color: input.color.trim() || "não informada",
          kilometers: "não informada",
          chassis: input.chassis.trim(),
          renavam: input.renavam.trim(),
        },
  };
}

function installmentView(label: string, amount: number, dueIso: string): DocumentInstallmentView {
  return {
    label,
    dueDateLabel: formatShortDate(dueIso),
    dueDateLong: formatLongDate(dueIso),
    amountLabel: formatBRL(amount),
    amountWords: valorPorExtenso(amount),
  };
}

/** Parcelas impressas. Com conta a receber, são as dela; sem, divide o total como o backend faria. */
function buildInstallments(input: {
  kind: DocumentKind;
  amount: number | undefined;
  dueDate: string;
  installmentsCount: number;
  receivable: ReceivableAccount | null;
}): DocumentInstallmentView[] {
  if (input.kind === "promissoria") {
    if (input.amount == null || !/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) return [];
    const label = input.receivable?.installmentsCount === 1 ? "1/1" : "Única";
    return [installmentView(label, input.amount, input.dueDate)];
  }
  if (input.kind !== "carne") return [];
  if (input.receivable) {
    const total = input.receivable.installmentsCount;
    return input.receivable.installments
      .filter((item) => item.status !== "CANCELLED")
      .map((item) => installmentView(`${item.installmentNumber}/${total}`, item.amount, item.dueDate));
  }
  const count = Math.min(Math.max(input.installmentsCount, 1), MAX_INSTALLMENTS);
  return previewInstallments(input.amount, count, input.dueDate).map((item) =>
    installmentView(`${item.number}/${count}`, item.amount, item.dueDate)
  );
}

function formatVehicleYear(vehicle: Vehicle): string {
  if (vehicle.manufactureYear && vehicle.modelYear && vehicle.manufactureYear !== vehicle.modelYear) {
    return `${vehicle.manufactureYear}/${vehicle.modelYear}`;
  }
  return String(vehicle.modelYear || vehicle.manufactureYear || "não informado");
}

function formatPartyPhone(contact: PartnerDetail | null): string {
  if (!contact) return "telefone não informado";
  const phones = [contact.phoneNumber1, contact.phoneNumber2]
    .map((phone) => formatStoredPhone(phone))
    .filter((phone) => phone !== "—");
  return phones.length ? phones.join(" / ") : "telefone não informado";
}

function formatPartyAddress(address?: Address): string {
  if (!address) return "endereço não informado";
  const street = [address.streetName, address.number].filter((part) => part?.trim()).join(", ");
  const city = [address.city, address.state].filter((part) => part?.trim()).join("/");
  const zip = address.zipCode?.trim() ? `CEP ${address.zipCode.trim()}` : "";
  const text = [street, city, zip].filter(Boolean).join(" - ");
  return text || "endereço não informado";
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
