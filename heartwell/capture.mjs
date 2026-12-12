// Reproduce the inspection trace from an unmodified Almond Valley checkout.
// npm run heartwell:capture -- /path/to/Almond-Valley/src
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import { fromSettlement } from "./machine.js";

if (!process.argv[2]) throw Error("Pass the Almond Valley src directory");
const source = (file) => import(pathToFileURL(resolve(process.argv[2], file)).href);
const { Sim } = await source("sim.js");
const { HW } = await source("data.js");
// Count additions and withdrawals after the original method applies the storage limit.
class Metered extends Sim {
  add(key, value) {
    const delta = super.add(key, value);
    if (key === "water") {
      if (delta > 0) this.filtered += delta;
      else this.issued -= delta;
    }
    return delta;
  }
}
const sim = new Metered();
const { S } = sim;
// Commissioning scenario. Use a fresh settlement at the start of Double Noon with a
// partly discharged loop, then advance one day. Deliberately inject the west bearing fault.
S.time = 20 * 24 + 6;
S.lastDay = 20;
S.hw.coolant = 43;
let story = "";
const tape = [];
for (let i = 0; i < 96; i++) {
  switch (i) {
    case 0:
      story = "Morning shift";
      break;
    case 16:
      sim.setOverdrive(true);
      story = "Overdrive engaged";
      break;
    case 32:
      S.hw.cond.turA = 19;
      S.hw.broken.turA = true;
      story = "West turbine tripped";
      break;
    case 48:
      if (!sim.patch(null, "turA") || S.hw.broken.turA) throw Error("Maintenance test failed");
      story = "West turbine repaired";
      break;
    case 64:
      sim.setOverdrive(false);
      sim.hwSetSlots("ext", 0);
      story = "Extraction crew off shift";
      break;
    case 80:
      sim.hwSetSlots("ext", 4);
      story = "Extraction crew returns";
      break;
  }
  sim.filtered = sim.issued = 0;
  sim.advance(0.25);
  const { hw: h, res } = S;
  const input = fromSettlement(sim, HW, { pur: sim.filtered * 96, pump: sim.issued * 96 });
  if (i === 32 && !(input.turA === 0 && input.turB > 0)) throw Error("Independent output test failed");
  tape.push([
    story,
    Math.round(S.time * 60) % 1440,
    sim.T,
    h.aq,
    sim.recharge,
    res.wood,
    h.staff.ext + h.staff.pur + h.staff.tur,
    input.ext,
    input.pur,
    input.turA,
    input.turB,
    input.pump,
    input.fuel,
    input.reserve,
    input.coolant,
    input.heat,
    h.cond.drill,
    h.cond.silo,
    h.cond.turA,
    h.cond.turB,
    h.cond.pump,
    !!h.broken.turA,
    h.overdrive,
  ]);
}
const compact = tape.map((row) =>
  JSON.stringify(row.map((x) => (typeof x === "number" ? Math.round(x * 1000) / 1000 : x))),
);
writeFileSync("heartwell/shift.json", "[\n" + compact.join(",\n") + "\n]\n");
