import type { Prisma, ShipmentItem, ShipmentStatus } from "@prisma/client";

type StockItem = Pick<ShipmentItem, "model" | "serialNumber" | "variant" | "isSchwenkbock" | "quantity">;

// Every edit/status change/delete locks the shipment first. Two requests cannot
// both observe the same old status and deduct the order twice.
export const lockShipment = async (tx: Prisma.TransactionClient, id: number) => {
  await tx.$queryRaw`SELECT "id" FROM "Shipment" WHERE "id" = ${id} FOR UPDATE`;
};

export const reconcileShipmentInventory = async (
  tx: Prisma.TransactionClient,
  previous: { inventoryDeducted: boolean; items: StockItem[] },
  nextItems: StockItem[],
  nextStatus: ShipmentStatus
) => {
  const inventoryDeducted = nextStatus !== "RESERVED";
  const deltas = new Map<string, { item: StockItem; delta: number }>();
  const add = (item: StockItem, delta: number) => {
    const key = `${item.model}:${item.serialNumber}:${item.variant}:${item.isSchwenkbock}`;
    const existing = deltas.get(key);
    deltas.set(key, { item, delta: (existing?.delta ?? 0) + delta });
  };
  if (previous.inventoryDeducted) previous.items.forEach(item => add(item, item.quantity));
  if (inventoryDeducted) nextItems.forEach(item => add(item, -item.quantity));

  // Stable lock ordering also avoids deadlocks when different orders share stock.
  for (const [, { item, delta }] of [...deltas].sort(([a], [b]) => a.localeCompare(b))) {
    if (!delta) continue;
    const { model, serialNumber, variant, isSchwenkbock } = item;
    const key = { model, serialNumber, variant, isSchwenkbock };
    if (delta < 0) {
      // Check and decrement in one statement, including competing orders.
      const changed = await tx.inventoryItem.updateMany({
        where: { ...key, quantity: { gte: -delta } },
        data: { quantity: { increment: delta } },
      });
      if (changed.count !== 1) throw new Error("INSUFFICIENT_STOCK");
    } else {
      await tx.inventoryItem.upsert({
        where: { model_serialNumber_variant_isSchwenkbock: key },
        update: { quantity: { increment: delta } },
        create: { ...key, quantity: delta },
      });
    }
  }
  return inventoryDeducted;
};
