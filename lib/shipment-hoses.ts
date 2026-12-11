export type HosePart = { id: number; name: string; category?: string | null };
export type DraftHose = { partId: number; name: string; quantity: number };

const fold = (value: string) => value.toLowerCase()
  .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
  .normalize("NFD").replace(/\p{Diacritic}/gu, "");

export const isHosePart = (part: HosePart) => {
  const category = fold(part.category ?? "").trim();
  return ["weze", "schlaeuche", "schlauche"].includes(category) ||
    /schlau|schluch|szlauf|\bwez|\bwaz\b/.test(fold(part.name));
};

export const getDefaultShipmentHoses = (parts: HosePart[]): DraftHose[] => {
  const hoses = parts.filter(isHosePart);
  return [2000, 2500].flatMap(length => {
    const candidates = hoses.filter(part => new RegExp(`(^|[^0-9])${length}(?![0-9])`).test(part.name));
    const exact = candidates.filter(part => fold(part.name).trim() === `schlauchleitung ${length} mm`);
    const choices = exact.length ? exact : candidates;
    // Never guess a stock item when several products have the same length.
    return choices.length === 1 ? [{ partId: choices[0].id, name: choices[0].name, quantity: 2 }] : [];
  });
};

// Fetch the hose catalogue independently from the search for additional parts.
// Walk all pages so defaults are not limited to the first 200 stock items.
export const loadShipmentHoses = async (fetcher: typeof fetch = fetch): Promise<HosePart[]> => {
  const parts: HosePart[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const response = await fetcher(`/api/parts?per=200&page=${page}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Unable to load hoses");
    const data = await response.json();
    parts.push(...(data.items ?? []));
    totalPages = data.totalPages ?? 1;
    page++;
  } while (page <= totalPages);
  return parts.filter(isHosePart);
};
