// Read-only adapter to Almond Valley Sim. No simulation timers, mutations, stock debits or repairs.
// Nominal divisors correspond to HW.ext.base, HW.pur.base, HW.tur.base and _heartwell pumpCap.
export function fromSettlement(sim, definitions, metered = {}) {
  const { S, C, hwRates: r = {}, turOut: t = {} } = sim;
  const { hw: h, res } = S;
  const extBase = definitions?.ext.base ?? 250,
    purBase = definitions?.pur.base ?? 240,
    turBase = definitions?.tur.base ?? 11;
  const ext = h.aq > 0 && h.staff.ext > 0 ? ((r.ext ?? 0) * (sim.hwLoad ?? 1)) / extBase : 0;
  // A dry sump can still be filtering every drop that enters it during this tick.
  // Without measured rates, use a conservative inflow bound instead of showing full capacity.
  const feed = h.raw > 0 ? Infinity : ext * extBase * (h.coolant < 119.99 ? 0.5 : 1);
  const pur = res.water < C.waterCap && h.staff.pur > 0 ? Math.min(feed, r.pur ?? 0) / purBase : 0;
  const pump = res.water > 0 ? (r.pump ?? 0) / 520 : 0;
  const fuel = h.staff.tur > 0 && res.wood > 0 ? (h.overdrive ? 1.4 : 1) : 0;
  return {
    ext: metered.ext != null ? metered.ext / extBase : ext,
    pur: metered.pur != null ? metered.pur / purBase : pur,
    pump: metered.pump != null ? metered.pump / 520 : pump,
    fuel,
    turA: (t.turA ?? 0) / turBase,
    turB: (t.turB ?? 0) / turBase,
    reserve: res.water / Math.max(1, C.waterCap),
    coolant: h.coolant / 120,
    aquifer: sim.aqLevel?.() ?? h.aq / (25000 * (1 + 0.35 * ((h.lv?.ext ?? 1) - 1))),
    heat: sim.h ?? 0,
    overdrive: h.overdrive,
    filters: !sim.noFilters,
    lv: { ...h.lv },
    cond: { ...h.cond },
    broken: { ...h.broken },
  };
}
function clamp(x, max = 1) {
  return Number.isFinite(x) ? Math.max(0, Math.min(max, x)) : 0;
}
export function normalize(s) {
  const broken = s.broken ?? {};
  return {
    drill: broken.drill || s.aquifer <= 0 ? 0 : clamp(s.ext ?? 1, 4),
    turA: broken.turA ? 0 : clamp(s.turA ?? 1, 4),
    turB: broken.turB ? 0 : clamp(s.turB ?? 1, 4),
    silo: broken.silo ? 0 : clamp(s.pur ?? 1, 4),
    pump: clamp(s.pump ?? 1, broken.pump ? 0.25 : 4),
    steam: clamp(s.fuel ?? 1, 2),
    coolant: clamp(s.coolant ?? 0.92),
    reserve: clamp(s.reserve ?? 0.93),
    heat: clamp(s.heat ?? 0.24),
    aquifer: clamp(s.aquifer ?? 0.78),
    broken,
    cond: s.cond ?? {},
    overdrive: s.overdrive ?? false,
    filters: s.filters ?? true,
    lv: s.lv ?? {},
  };
}
export function operate(scene, seconds, s) {
  const state = normalize(s);
  const dt = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const { materials, rig, upgrades, clock } = scene;
  clock.value += dt;
  for (let [key, m] of Object.entries(scene.alloys)) {
    let id = key.replace("Runner", "");
    m.userData.energy.value = state[id];
    m.userData.corrosion.value = clamp((65 - (state.cond[id] ?? 100)) / 65);
  }
  for (let [key, m] of Object.entries(materials)) {
    if (m.userData.drive) {
      m.userData.drive.value = state[key];
      m.userData.travel.value += dt * state[key];
    }
  }
  for (let id of ["drill", "turA", "turB", "pump", "silo"]) {
    let fault = state.broken[id],
      warn = state.cond[id] < 45 || (id === "silo" && !state.filters);
    let color = materials[id + "Status"].color;
    if (fault) color.setRGB(5 + 0.92 * Math.sin(clock.value * 5), 0.014, 0.003);
    else if (warn) color.setRGB(3.8, 0.38, 0.014);
    else if (!state[id]) color.setRGB(0.085, 0.057, 0.036);
    else color.setRGB(0.025, 1.47, 1.95);
  }
  if (rig.auger) rig.auger.rotation.y += dt * state.drill * 2.2;
  if (rig.chuck) rig.chuck.rotation.y -= dt * state.drill * 0.82;
  if (rig.shaft) rig.shaft.rotation.y -= dt * state.drill * 2.2;
  for (let { obj, part, level } of upgrades) obj.visible = (state.lv[part] ?? 1) >= level;
  for (let run of scene.motion) run(dt, state, clock.value);
}
