"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DOCUMENT_PAYMENT_METHODS,
  emptyPayment,
  paymentConfig,
  paymentsTotalCents,
  type DocumentPayment,
  type DocumentPaymentMethod,
} from "@/lib/document-payments";
import { formatBRL, parseBRLInput } from "@/lib/masks";

/** Texto livre (aceita centavos, ao contrário do CurrencyInput); formata ao sair do campo. */
function MoneyText({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  return (
    <Input
      id={id}
      inputMode="decimal"
      autoComplete="off"
      className="tabular-nums"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onBlur={() => onChange(formatBRL(parseBRLInput(value)))}
      placeholder="R$ 0,00"
    />
  );
}

/** Formas de pagamento do documento: uma ou mais (ex.: entrada no Pix + financiamento). */
export function PaymentsField({
  payments,
  onChange,
  total,
}: {
  payments: DocumentPayment[];
  onChange: (payments: DocumentPayment[]) => void;
  /** Valor do documento, para avisar quando a soma não bate. */
  total?: number;
}) {
  const update = (id: number, patch: Partial<DocumentPayment>) =>
    onChange(payments.map((payment) => (payment.id === id ? { ...payment, ...patch } : payment)));

  const sumCents = paymentsTotalCents(payments);
  const diffCents = sumCents != null && total != null ? Math.round(total * 100) - sumCents : 0;

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium leading-none">Formas de pagamento</legend>
      {payments.map((payment, index) => {
        const config = paymentConfig(payment.method);
        const fieldId = (name: string) => `document-payment-${payment.id}-${name}`;
        return (
          <div key={payment.id} className="space-y-3 rounded-xl border border-line p-3">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Select
                  value={payment.method}
                  onValueChange={(value) =>
                    // O detalhe muda de sentido (banco, moto, administradora): não passa de uma forma para outra.
                    update(payment.id, { method: value as DocumentPaymentMethod, detail: "" })
                  }
                >
                  <SelectTrigger aria-label={`Forma de pagamento ${index + 1}`}>
                    <SelectValue placeholder="Escolha a forma" />
                  </SelectTrigger>
                  <SelectContent>
                    {DOCUMENT_PAYMENT_METHODS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {payments.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover forma de pagamento ${index + 1}`}
                  onClick={() => onChange(payments.filter((item) => item.id !== payment.id))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              ) : null}
            </div>

            {config ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {config.detail ? (
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor={fieldId("detail")}>{config.detail.label}</Label>
                    <Input
                      id={fieldId("detail")}
                      value={payment.detail}
                      onChange={(event) => update(payment.id, { detail: event.target.value })}
                      placeholder={config.detail.placeholder}
                    />
                  </div>
                ) : null}
                <div className="space-y-2">
                  <Label htmlFor={fieldId("amount")}>
                    {config.value === "financiamento" ? "Valor financiado" : "Valor"}
                  </Label>
                  <MoneyText
                    id={fieldId("amount")}
                    value={payment.amount}
                    onChange={(amount) => update(payment.id, { amount })}
                  />
                </div>
                {config.installments ? (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor={fieldId("installments")}>Parcelas</Label>
                      <Input
                        id={fieldId("installments")}
                        inputMode="numeric"
                        autoComplete="off"
                        value={payment.installments}
                        onChange={(event) =>
                          update(payment.id, { installments: event.target.value.replace(/\D/g, "").slice(0, 3) })
                        }
                        placeholder="Ex.: 48"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={fieldId("installment-amount")}>Valor da parcela</Label>
                      <MoneyText
                        id={fieldId("installment-amount")}
                        value={payment.installmentAmount}
                        onChange={(installmentAmount) => update(payment.id, { installmentAmount })}
                      />
                    </div>
                  </>
                ) : null}
                {config.firstDue ? (
                  <div className="space-y-2">
                    <Label htmlFor={fieldId("first-due")}>1º vencimento</Label>
                    <Input
                      id={fieldId("first-due")}
                      type="date"
                      value={payment.firstDue}
                      onChange={(event) => update(payment.id, { firstDue: event.target.value })}
                    />
                  </div>
                ) : null}
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor={fieldId("note")}>Observação</Label>
                  <Input
                    id={fieldId("note")}
                    value={payment.note}
                    onChange={(event) => update(payment.id, { note: event.target.value })}
                    placeholder="Opcional. Ex.: entrada paga na assinatura"
                  />
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...payments, emptyPayment(Math.max(...payments.map((item) => item.id)) + 1)])}
      >
        <Plus className="h-4 w-4" />
        Adicionar forma
      </Button>
      {sumCents != null && diffCents !== 0 ? (
        <p className="text-xs text-destructive" role="status">
          As formas somam {formatBRL(sumCents / 100)}: {diffCents > 0 ? "faltam" : "sobram"}{" "}
          {formatBRL(Math.abs(diffCents) / 100)} em relação ao valor do documento.
        </p>
      ) : null}
    </fieldset>
  );
}
