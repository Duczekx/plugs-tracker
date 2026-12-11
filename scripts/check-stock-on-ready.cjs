const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const { NextRequest, NextResponse } = require("next/server");

let state;
let queue = Promise.resolve();
let locks = 0;
const key = item => `${item.model}:${item.serialNumber}:${item.variant}:${item.isSchwenkbock}`;
const baseItem = { model: "FL_540", serialNumber: 2716, variant: "ZINC", isSchwenkbock: false,
  quantity: 1, buildNumber: "744", buildDate: "2026-12-11", valveType: "NONE", bucketHolder: false,
  hoses: [{ partId: 2, quantity: 2 }] };
const payload = (quantity = 1, extra = {}) => ({ companyName: "Test", firstName: "Jan", lastName: "Test",
  street: "Testowa 1", postalCode: "00-001", city: "Warszawa", country: "PL",
  items: [{ ...baseItem, quantity }], extras: [], ...extra });
function reset(stock = 5) {
  state = { inventory: { [key(baseItem)]: stock }, shipments: {}, nextId: 1,
    parts: { 1: { id: 1, name: "Bolt", stock: 100 }, 2: { id: 2, name: "Hose", stock: 100 } },
    movements: [], activities: [], missingBom: false };
}
const tx = {
  $queryRaw: async () => { locks++; },
  inventoryItem: {
    updateMany: async ({ where, data }) => {
      const k = key(where);
      if (!(k in state.inventory) || state.inventory[k] < where.quantity.gte) return { count: 0 };
      state.inventory[k] += data.quantity.increment;
      return { count: 1 };
    },
    upsert: async ({ where, create, update }) => {
      const k = key(where.model_serialNumber_variant_isSchwenkbock);
      if (k in state.inventory) state.inventory[k] += update.quantity.increment;
      else state.inventory[k] = create.quantity;
    },
  },
  shipment: {
    create: async ({ data }) => {
      const id = state.nextId++;
      const s = { ...data, id, items: data.items.create, extras: data.extras.create };
      state.shipments[id] = structuredClone(s);
      return structuredClone(s);
    },
    findUnique: async ({ where }) => structuredClone(state.shipments[where.id] ?? null),
    update: async ({ where, data }) => {
      const s = state.shipments[where.id];
      const { items, extras, ...fields } = data;
      Object.assign(s, fields);
      if (items) s.items = items.create;
      if (extras) s.extras = extras.create;
      return structuredClone(s);
    },
    delete: async ({ where }) => { delete state.shipments[where.id]; },
  },
  bom: { findMany: async () => state.missingBom ? [] : [
    { modelName: "FL 540", bomType: "STANDARD", items: [{ partId: 1, qtyPerPlow: 3 }] },
  ] },
  part: {
    findMany: async ({ where }) => Object.values(state.parts).filter(p => !where.id || where.id.in.includes(p.id)).filter(p => !where.stock || p.stock <= where.stock.lte),
    findUnique: async ({ where }) => state.parts[where.id],
    update: async ({ where, data }) => { state.parts[where.id].stock += data.stock.increment; return { ...state.parts[where.id] }; },
  },
  partMovement: {
    findMany: async ({ where }) => state.movements.filter(m => m.shipmentId === where.shipmentId && where.reason.in.includes(m.reason)),
    create: async ({ data }) => { state.movements.push({ ...data }); },
  },
  activityLog: { create: async ({ data }) => { state.activities.push(data); } },
};
const prisma = { $transaction: fn => {
  const task = queue.then(async () => {
    const snapshot = structuredClone(state);
    try { return await fn(tx); } catch (e) { state = snapshot; throw e; }
  });
  queue = task.catch(() => {});
  return task;
} };
function load(file, dependencies = {}) {
  const out = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, { exports: out, Error, Map, Set, console: { ...console, error: () => {} },
    require: name => dependencies[name] ?? require(name) });
  return out;
}
const ledger = load("lib/parts-ledger.ts");
const inventory = load("lib/shipment-inventory.ts");
const common = {
  "next/server": { NextResponse }, "@/lib/db": { prisma }, "@/lib/parts-ledger": ledger,
  "@/lib/shipment-inventory": inventory, "@/lib/access": { blockIfReadOnly: () => null },
  "@/lib/role-auth": { requireRole: async () => null }, "@/lib/push": { sendPushToRolesByKey: async () => {} },
  "@/lib/i18n": { labels: { pl: {}, de: {} } },
};
const createRoute = load("app/api/shipments/route.ts", common);
const itemRoute = load("app/api/shipments/[id]/route.ts", common);
const request = (method, body) => new NextRequest("https://example.test/api/shipments", { method, ...(body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}) });
const create = body => createRoute.POST(request("POST", body));
const patch = (id, body) => itemRoute.PATCH(request("PATCH", body), { params: Promise.resolve({ id: String(id) }) });
const remove = id => itemRoute.DELETE(request("DELETE"), { params: Promise.resolve({ id: String(id) }) });
const stock = () => state.inventory[key(baseItem)];
const snapshotStock = () => JSON.stringify([state.inventory, state.parts]);

(async () => {
  // Reservation creation/edit/deletion must work even when no plows are available.
  reset(0);
  assert.equal((await create(payload())).status, 201);
  assert.equal(state.shipments[1].inventoryDeducted, false);
  assert.equal((await patch(1, payload(2))).status, 200);
  assert.equal(stock(), 0);
  assert.equal(state.parts[1].stock, 100);
  assert.equal(state.parts[2].stock, 100);
  assert.equal((await patch(1, { status: "READY" })).status, 409);
  assert.equal(state.shipments[1].status, "RESERVED");
  assert.equal(state.movements.length, 0);
  assert.equal((await remove(1)).status, 200);
  assert.equal(stock(), 0);

  reset();
  await create(payload());
  await patch(1, { status: "READY" });
  assert.equal(stock(), 4);
  assert.equal(state.parts[1].stock, 97);
  assert.equal(state.parts[2].stock, 98); // Hoses are deducted at READY too.
  assert.equal(state.shipments[1].inventoryDeducted, true);
  const readyStock = snapshotStock();
  state.missingBom = true; // Later BOM edits/removal must not affect READY -> SENT.
  await Promise.all([patch(1, { status: "READY" }), patch(1, { status: "READY" })]);
  assert.equal(snapshotStock(), readyStock);
  await patch(1, { status: "SENT" });
  assert.equal(snapshotStock(), readyStock);
  await patch(1, { status: "RESERVED" });
  assert.equal(stock(), 5);
  assert.equal(state.parts[1].stock, 100);
  assert.equal(state.parts[2].stock, 100);
  state.missingBom = false;
  await patch(1, { status: "READY" });
  assert.equal(snapshotStock(), readyStock);
  await patch(1, payload(2, { extras: [{ partId: 2, name: "Hose", quantity: 4 }] }));
  assert.equal(stock(), 3);
  assert.equal(state.parts[1].stock, 94);
  assert.equal(state.parts[2].stock, 96);
  const beforeFailedEdit = snapshotStock();
  assert.equal((await patch(1, payload(99))).status, 409);
  assert.equal(snapshotStock(), beforeFailedEdit);
  assert.equal(state.shipments[1].items[0].quantity, 2);
  await remove(1);
  assert.equal(stock(), 5);
  assert.equal(state.parts[1].stock, 100);
  assert.equal(state.parts[2].stock, 100);

  reset(); await create(payload()); state.missingBom = true;
  assert.equal((await patch(1, { status: "READY" })).status, 409);
  assert.equal(stock(), 5); // Inventory deduction rolls back with a BOM error.
  assert.equal(state.shipments[1].status, "RESERVED");
  state.missingBom = false;
  assert.equal((await patch(1, { status: "SENT" })).status, 409);

  // Two different orders competing for the last plow: only one can become READY.
  reset(1); await create(payload()); await create(payload());
  const results = await Promise.all([patch(1, { status: "READY" }), patch(2, { status: "READY" })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(stock(), 0);

  // Legacy RESERVED orders already consumed plows; never deduct those twice.
  reset(4); await create(payload()); state.shipments[1].inventoryDeducted = true;
  await patch(1, { status: "READY" }); assert.equal(stock(), 4);
  await patch(1, { status: "RESERVED" }); assert.equal(stock(), 5);
  await remove(1); assert.equal(stock(), 5);

  // Orders with only additional parts follow the same deferred rules.
  reset(0);
  await create(payload(1, { items: [], extras: [{ name: "Hose", partId: 2, quantity: 3 }] }));
  assert.equal(state.parts[2].stock, 100);
  await patch(1, { status: "READY" }); assert.equal(state.parts[2].stock, 97);
  await remove(1); assert.equal(state.parts[2].stock, 100);
  assert.equal(stock(), 0);

  // The automatically selected pair is stored on the order, then deducted at READY.
  reset();
  state.parts[2].name = "Schlauchleitung 2000 mm";
  state.parts[3] = { id: 3, name: "Schlauchleitung 2500 mm", stock: 100 };
  const { getDefaultShipmentHoses } = load("lib/shipment-hoses.ts");
  const defaultHoses = getDefaultShipmentHoses([
    { ...state.parts[2], category: "weze" }, { ...state.parts[3], category: "weze" },
  ]);
  await create(payload(1, { items: [{ ...baseItem, hoses: defaultHoses }] }));
  assert.equal(state.parts[2].stock, 100);
  assert.equal(state.parts[3].stock, 100);
  assert.equal(state.shipments[1].extras.length, 2);
  await patch(1, { status: "READY" });
  assert.equal(state.parts[2].stock, 98);
  assert.equal(state.parts[3].stock, 98);
  await patch(1, { status: "RESERVED" });
  assert.equal(state.parts[2].stock, 100);
  assert.equal(state.parts[3].stock, 100);

  // Run the real rollout script with a fake database: dry run and repeat safety.
  reset(4); await create(payload()); state.shipments[1].inventoryDeducted = true;
  prisma.shipment = { findMany: async () => Object.values(state.shipments)
    .filter(s => s.status === "RESERVED" && s.inventoryDeducted).map(s => ({ id: s.id })) };
  prisma.$disconnect = async () => {};
  const rolloutSource = fs.readFileSync("scripts/restore-reserved-inventory.mjs", "utf8")
    .replace('import { PrismaClient } from "@prisma/client";', "");
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const runRollout = async apply => {
    const processMock = { argv: apply ? ["--apply"] : [], exitCode: 0 };
    await new AsyncFunction("PrismaClient", "process", "console", rolloutSource)(
      function () { return prisma; }, processMock, { log: () => {}, error: console.error });
    assert.equal(processMock.exitCode, 0);
  };
  await runRollout(false); assert.equal(stock(), 4);
  await runRollout(true); assert.equal(stock(), 5);
  assert.equal(state.shipments[1].inventoryDeducted, false);
  await runRollout(true); assert.equal(stock(), 5);
  await patch(1, { status: "READY" }); assert.equal(stock(), 4);
  await runRollout(true); assert.equal(stock(), 4); // Do not restore READY orders.
  assert.ok(locks > 0);
  console.log("PASS: reservations, READY/SENT, repeated requests, edits, deletion, rollback, shortages, BOM errors, hoses, competing orders and legacy deductions");
})().catch(error => { console.error(error); process.exitCode = 1; });
