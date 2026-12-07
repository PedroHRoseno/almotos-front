/** Chave da ficha: placa quando existe, senão o id (moto sem placa). */
export function vehicleKey(vehicle: {
  id?: string | null;
  licensePlate?: string | null;
}): string {
  const plate = vehicle.licensePlate?.trim();
  return plate || vehicle.id || "";
}

/** Placa; sem placa, o código interno (SP-0001). */
export function plateLabel(plate?: string | null, internalCode?: string | null): string {
  const text = plate?.trim();
  return text || internalCode?.trim() || "Sem placa";
}

/** Rótulo de identificação de uma moto: placa ou código interno. */
export function vehicleIdLabel(vehicle: {
  licensePlate?: string | null;
  internalCode?: string | null;
}): string {
  return plateLabel(vehicle.licensePlate, vehicle.internalCode);
}
