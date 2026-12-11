const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("typescript");
const exp = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("lib/shipment-hoses.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: exp, console });
const normalize = data => JSON.parse(JSON.stringify(data));
const standard = [
  { id: 21, name: "Schlauchleitung 2000 mm", category: "weze" },
  { id: 22, name: "Schlauchleitung 2500 mm", category: "weze" },
];
const expected = standard.map(p => ({ partId: p.id, name: p.name, quantity: 1 }));
assert.deepEqual(normalize(exp.getDefaultShipmentHoses(standard)), expected);
assert.deepEqual(normalize(exp.getDefaultShipmentHoses([...standard,
  { id: 30, name: "Bolt 2000", category: "sruby" },
  { id: 31, name: "Schlauchleitung 12000 mm" },
  { id: 32, name: "Schlauchleitung 25000 mm" },
  { id: 33, name: "Schlauch 2000 mm Spezial" },
])), expected);
assert.deepEqual(normalize(exp.getDefaultShipmentHoses([
  { id: 1, name: "Wąż hydrauliczny 2000 mm" },
  { id: 2, name: "Szlauf 2500" },
])).map(h => h.partId), [1, 2]);
assert.deepEqual(normalize(exp.getDefaultShipmentHoses([])), []);
assert.deepEqual(normalize(exp.getDefaultShipmentHoses([
  { id: 1, name: "Hydraulikschlauch 2000 mm A" },
  { id: 2, name: "Hydraulikschlauch 2000 mm B" },
])), []);
(async () => {
  const calls = [];
  const hoses = await exp.loadShipmentHoses(async url => {
    calls.push(url);
    return { ok: true, json: async () => ({ totalPages: 2, items: url.endsWith("page=1")
      ? [{ id: 1, name: "Bolt", category: "sruby" }] : standard }) };
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(normalize(exp.getDefaultShipmentHoses(hoses)), expected);
  assert.ok(calls.every(url => !url.includes("q=")));
  await assert.rejects(() => exp.loadShipmentHoses(async () => ({ ok: false })));
  console.log("PASS: default 2000/2500 hoses, stock IDs, PL/DE names, missing/ambiguous lengths, all catalogue pages, independent search and load errors");
})().catch(error => { console.error(error); process.exitCode = 1; });
