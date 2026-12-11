const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("typescript");
const exp = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("lib/order-photo.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: exp, Map });
const clean = value => JSON.parse(JSON.stringify(value));
assert.deepEqual(clean(exp.parseOrderNumbers("FL 260 Typ Nr. 1203-778, Baujahr 2026")), [{ serialNumber: "1203", buildNumber: "778" }]);
assert.deepEqual(clean(exp.parseOrderNumbers("Typ Nr. 2716 – 671\n2404/900")), [{ serialNumber: "2716", buildNumber: "671" }, { serialNumber: "2404", buildNumber: "900" }]);
assert.deepEqual(clean(exp.parseOrderNumbers("2026-12-03 LS2026-120146 07141 / 5074845 12000-15")), []);
assert.deepEqual(clean(exp.parseOrderNumbers("1203-778 1203-778")), [{ serialNumber: "1203", buildNumber: "778" }]);
assert.equal(exp.matchesOrderNumber({ serialNumber: 1203, buildNumber: "778" }, { serialNumber: "1203", buildNumber: "778" }), true);
assert.equal(exp.matchesOrderNumber({ serialNumber: 1203, buildNumber: "1203-778" }, { serialNumber: "1203", buildNumber: "778" }), true);
assert.equal(exp.matchesOrderNumber({ serialNumber: 2716, buildNumber: "778" }, { serialNumber: "1203", buildNumber: "778" }), false);
console.log("PASS: printed Typ Nr, spaces/dashes, multiple plows, duplicate numbers, dates/phones/invoice IDs excluded, exact stock type and Bau-Nr matching");
