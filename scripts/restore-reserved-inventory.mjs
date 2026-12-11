import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

try {
  const pending = await prisma.shipment.findMany({
    where: { status: "RESERVED", inventoryDeducted: true },
    select: { id: true }, orderBy: { id: "asc" },
  });
  console.log(`${apply ? "Applying" : "DRY RUN"}: ${pending.length} legacy reservations to restore.`);
  let restored = 0;
  if (apply) for (const { id } of pending) {
    const changed = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Shipment" WHERE "id" = ${id} FOR UPDATE`;
      const shipment = await tx.shipment.findUnique({ where: { id }, include: { items: true } });
      if (!shipment || shipment.status !== "RESERVED" || !shipment.inventoryDeducted) return false;
      const totals = new Map();
      for (const item of shipment.items) {
        const key = `${item.model}:${item.serialNumber}:${item.variant}:${item.isSchwenkbock}`;
        const previous = totals.get(key);
        totals.set(key, { item, quantity: (previous?.quantity ?? 0) + item.quantity });
      }
      for (const [, { item, quantity }] of [...totals].sort(([a], [b]) => a.localeCompare(b))) {
        const { model, serialNumber, variant, isSchwenkbock } = item;
        const key = { model, serialNumber, variant, isSchwenkbock };
        await tx.inventoryItem.upsert({
          where: { model_serialNumber_variant_isSchwenkbock: key },
          update: { quantity: { increment: quantity } },
          create: { ...key, quantity },
        });
      }
      await tx.shipment.update({ where: { id }, data: { inventoryDeducted: false } });
      await tx.activityLog.create({ data: {
        type: "shipment.inventory.restore", entityType: "Shipment", entityId: String(id),
        summary: `Restored plow stock for legacy RESERVED shipment ${id}`,
        meta: { shipmentId: id, restoredQuantity: shipment.items.reduce((sum, item) => sum + item.quantity, 0) },
      } });
      return true;
    }, { maxWait: 10000, timeout: 20000 });
    if (changed) restored++;
  }
  if (apply) console.log(`Restored ${restored} reservations. Re-running is safe.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
