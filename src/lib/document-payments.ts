import { formatBRL, parseBRLInput } from "@/lib/masks";
import { formatShortDate } from "@/lib/receivables";

export type DocumentPaymentMethod =
  | "pix"
  | "dinheiro"
  | "financiamento"
  | "credito"
  | "debito"
  | "transferencia"
  | "deposito"
  | "boleto"
  | "cheque"
  | "loja"
  | "consorcio"
  | "troca"
  | "outro";

interface PaymentMethodConfig {
  value: DocumentPaymentMethod;
  label: string;
  /** Aceita nº de parcelas e valor da parcela. */
  installments?: boolean;
  /** Aceita data do primeiro vencimento. */
  firstDue?: boolean;
  /** Campo próprio da forma (banco, moto da troca...). */
  detail?: { label: string; placeholder: string };
}

export const DOCUMENT_PAYMENT_METHODS: PaymentMethodConfig[] = [
  { value: "pix", label: "Pix" },
  { value: "dinheiro", label: "Dinheiro" },
  {
    value: "financiamento",
    label: "Financiamento bancário",
    installments: true,
    firstDue: true,
    detail: { label: "Banco ou financeira", placeholder: "Ex.: Banco BV" },
  },
  { value: "credito", label: "Cartão de crédito", installments: true },
  { value: "debito", label: "Cartão de débito" },
  { value: "transferencia", label: "Transferência bancária" },
  { value: "deposito", label: "Depósito bancário" },
  { value: "boleto", label: "Boleto bancário", installments: true, firstDue: true },
  {
    value: "cheque",
    label: "Cheque",
    installments: true,
    firstDue: true,
    detail: { label: "Banco e número", placeholder: "Ex.: Banco do Brasil, nº 000123" },
  },
  { value: "loja", label: "Crediário da loja", installments: true, firstDue: true },
  {
    value: "consorcio",
    label: "Carta de crédito de consórcio",
    detail: { label: "Administradora", placeholder: "Ex.: Consórcio Honda" },
  },
  {
    value: "troca",
    label: "Veículo na troca",
    detail: { label: "Veículo recebido", placeholder: "Ex.: Honda Biz 125 2019, placa ABC1D23" },
  },
  {
    value: "outro",
    label: "Outra forma",
    detail: { label: "Qual forma", placeholder: "Descreva a forma de pagamento" },
  },
];

/** Uma linha do formulário. Valores ficam em texto para aceitar centavos na digitação. */
export interface DocumentPayment {
  id: number;
  method: DocumentPaymentMethod | "";
  amount: string;
  installments: string;
  installmentAmount: string;
  firstDue: string;
  detail: string;
  note: string;
}

export function emptyPayment(id: number, method: DocumentPaymentMethod | "" = ""): DocumentPayment {
  return { id, method, amount: "", installments: "", installmentAmount: "", firstDue: "", detail: "", note: "" };
}

/** Código tPag da venda (lib/fiscal.ts) → forma do documento. "99" (Outros) não diz nada ao contrato. */
const METHOD_BY_FISCAL_CODE: Record<string, DocumentPaymentMethod> = {
  "01": "dinheiro",
  "02": "cheque",
  "03": "credito",
  "04": "debito",
  "05": "loja",
  "15": "boleto",
  "16": "deposito",
  "17": "pix",
  "18": "transferencia",
};

export function paymentMethodFromFiscalCode(code?: string | null): DocumentPaymentMethod | "" {
  return (code && METHOD_BY_FISCAL_CODE[code]) || "";
}

export function paymentConfig(method: DocumentPaymentMethod | ""): PaymentMethodConfig | undefined {
  return DOCUMENT_PAYMENT_METHODS.find((item) => item.value === method);
}

/** Texto de uma forma no PDF. Só entra o que foi preenchido e o que a forma aceita; nada é calculado. */
function describePayment(payment: DocumentPayment): string {
  const config = paymentConfig(payment.method);
  if (!config) return "";
  const detail = config.detail ? payment.detail.trim() : "";
  let name = config.label;
  if (detail) name = config.value === "outro" ? detail : `${config.label} - ${detail}`;

  const parts: string[] = [];
  const amount = parseBRLInput(payment.amount);
  if (amount) parts.push(`valor de ${formatBRL(amount)}`);
  if (config.installments) {
    const count = Number.parseInt(payment.installments, 10) || 0;
    const each = parseBRLInput(payment.installmentAmount);
    const eachText = each ? ` de ${formatBRL(each)}` : "";
    if (count > 0) parts.push(`em ${count} ${count === 1 ? "parcela" : "parcelas"}${eachText}`);
    else if (each) parts.push(`parcelas${eachText}`);
  }
  if (config.firstDue && payment.firstDue) parts.push(`primeiro vencimento em ${formatShortDate(payment.firstDue)}`);
  const note = payment.note.trim().replace(/[.;\s]+$/, "");
  if (note) parts.push(note);
  return [name, ...parts].join(", ");
}

/** Todas as formas numa frase, sem ponto final (os textos do PDF já pontuam). */
export function describePayments(payments: DocumentPayment[]): string {
  return payments.map(describePayment).filter(Boolean).join("; ");
}

/** Soma dos valores em centavos; null quando alguma forma escolhida está sem valor. */
export function paymentsTotalCents(payments: DocumentPayment[]): number | null {
  const chosen = payments.filter((payment) => payment.method);
  if (chosen.length === 0) return null;
  let total = 0;
  for (const payment of chosen) {
    const amount = parseBRLInput(payment.amount);
    if (!amount) return null;
    total += Math.round(amount * 100);
  }
  return total;
}
