export type OrderNumber = { serialNumber: string; buildNumber: string };

export const parseOrderNumbers = (text: string): OrderNumber[] => {
  // Dates, telephone numbers and LS document IDs must never become plow numbers.
  const normalized = text.replace(/[–—−]/g, "-");
  const found = new Map<string, OrderNumber>();
  const pattern = /(?:^|[^a-z0-9])(\d{4})\s*[-/]\s*(\d{1,6})(?!\d)/gi;
  for (const match of normalized.matchAll(pattern)) {
    const serialNumber = match[1];
    const buildNumber = match[2];
    if (/^\s*[-/.]\s*\d/.test(normalized.slice((match.index ?? 0) + match[0].length))) continue;
    if (Number(buildNumber) === 0) continue;
    found.set(`${serialNumber}-${buildNumber}`, { serialNumber, buildNumber });
  }
  return [...found.values()];
};

export const matchesOrderNumber = (
  item: { serialNumber: number; buildNumber: string }, number: OrderNumber
) => {
  if (String(item.serialNumber) !== number.serialNumber) return false;
  const build = item.buildNumber.trim().replace(/\s/g, "");
  return build === number.buildNumber || build === `${number.serialNumber}-${number.buildNumber}`;
};
