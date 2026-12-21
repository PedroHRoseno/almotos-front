/** O que a loja prometeu pagar na campanha: só o IPVA ou IPVA + licenciamento. */
export function ipvaDebts(year: number | null | undefined, includesLicensing?: boolean | null) {
  return `${includesLicensing ? "IPVA e licenciamento" : "IPVA"} ${year ?? ""}`.trim();
}

/** Texto do compromisso no recibo e no contrato (sem o sujeito da frase). */
export function ipvaPromise(year: number, includesLicensing?: boolean | null) {
  return includesLicensing
    ? `se compromete a pagar o IPVA e a taxa de licenciamento anual de ${year} deste veículo, incluída a taxa de bombeiros do veículo se for cobrada, até o vencimento, conforme a campanha "A AL Motos paga seu IPVA e licenciamento ${year}". Não estão incluídos multas, seguro obrigatório, transferência e outros encargos.`
    : `se compromete a pagar o IPVA ${year} deste veículo até o vencimento, conforme a campanha "A AL Motos paga seu IPVA ${year}".`;
}
