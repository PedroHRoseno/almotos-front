/** Cores de referência (nome do CRLV). Mesma tabela da NF-e no backend: services/fiscal/documents.py. */
const REFERENCE_COLORS: [name: string, rgb: [number, number, number]][] = [
  ["Preta", [17, 17, 17]],
  ["Branca", [245, 245, 245]],
  ["Prata", [170, 170, 175]],
  ["Cinza", [100, 105, 110]],
  ["Vermelha", [200, 30, 45]],
  ["Vinho", [110, 20, 35]],
  ["Laranja", [240, 120, 20]],
  ["Amarela", [245, 190, 20]],
  ["Verde", [30, 140, 60]],
  ["Azul", [30, 80, 200]],
  ["Marrom", [110, 70, 40]],
  ["Bege", [215, 195, 160]],
  ["Rosa", [230, 110, 170]],
  ["Roxa", [110, 50, 160]],
];

/** O cadastro guarda a cor em hex; devolve o nome da cor de referência mais próxima. Nome já escrito fica como está. */
export function vehicleColorName(color?: string | null): string {
  const text = color?.trim() ?? "";
  const match = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(text);
  if (!match) return text.startsWith("#") ? "" : text;
  const hex = match[1].length === 3 ? match[1].replace(/./g, "$&$&") : match[1];
  const rgb = [0, 2, 4].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
  let best = "";
  let bestDistance = Infinity;
  for (const [name, reference] of REFERENCE_COLORS) {
    const distance = reference.reduce((sum, channel, index) => sum + (channel - rgb[index]) ** 2, 0);
    if (distance < bestDistance) {
      best = name;
      bestDistance = distance;
    }
  }
  return best;
}
