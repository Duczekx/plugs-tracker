-- Existing shipments were deducted at creation, regardless of status.
-- Keep a compatible default for old application instances during deployment;
-- the new POST handler explicitly creates reservations with false.
ALTER TABLE "Shipment" ADD COLUMN "inventoryDeducted" BOOLEAN NOT NULL DEFAULT true;
