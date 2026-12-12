import tape from "./shift.json";
// Manual test fixture. These are target readings for the model, not a second settlement simulation.
const units = {
  drill: "Extraction",
  turA: "West turbine",
  turB: "East turbine",
  silo: "Purification",
  pump: "Distribution",
};
const loads = {
  ext: "Extraction",
  aquifer: "Aquifer",
  turA: "West turbine",
  turB: "East turbine",
  fuel: "Boiler fuel",
  pur: "Purification",
  pump: "Distribution",
  coolant: "Coolant",
  reserve: "Reserve",
  heat: "Heat",
};
const tiers = { ext: "Extraction", pur: "Purification", tur: "Turbines", pool: "Storage" };
const initial = () => ({
  mode: "normal",
  ext: 100,
  aquifer: 78,
  turA: 100,
  turB: 100,
  fuel: 100,
  pur: 100,
  pump: 100,
  coolant: 93,
  reserve: 93,
  heat: 24,
  broken: {},
  cond: { drill: 100, turA: 100, turB: 100, silo: 100, pump: 100 },
  lv: { ext: 1, pur: 1, tur: 1, pool: 1 },
});
export function previewSignals(model) {
  const { mode, cond, broken, lv } = model;
  const rpm = mode === "idle" ? 0 : mode === "boost" ? 1.35 : 1;
  const rate = (id, key = id) => (broken[id] ? 0 : model[key] * 0.01 * rpm * (0.4 + 0.006 * cond[id]));
  const drive = model.fuel > 0 ? 1 : 0.3;
  const cooling = model.coolant > 1 ? 1 : 0.55;
  return {
    broken,
    cond,
    lv,
    overdrive: mode === "boost",
    aquifer: model.aquifer * 0.01,
    ext: model.aquifer === 0 ? 0 : rate("drill", "ext"),
    pur: rate("silo", "pur"),
    pump: broken.pump ? 0.25 * Math.min(rpm, 1) : rate("pump"),
    turA: rate("turA") * drive * cooling,
    turB: rate("turB") * drive * cooling,
    fuel: mode === "idle" ? 0 : model.fuel * 0.01 * (mode === "boost" ? 1.4 : 1),
    coolant: model.coolant * 0.01,
    reserve: model.reserve * 0.01,
    heat: model.heat * 0.01,
  };
}
export function operatePanel(changed) {
  const el = (id) => document.getElementById(id);
  let model = initial(),
    frame = 0,
    replaying = false;
  const entries = Object.entries;
  const slider = (name, label) => `<input type="range" aria-label="${label}" id="${name}" min="0" max="100">`;
  el("loads").innerHTML = entries(loads)
    .map(
      ([id, label]) =>
        `<label>${label}${slider("load-" + id, label)}<output id="out-${id}" for="load-${id}"></output></label>`,
    )
    .join("");
  el("faults").innerHTML = entries(units)
    .map(
      ([id, label]) =>
        `<div class="row">${label}${slider("wear-" + id, label + " condition")}<button id="trip-${id}"></button></div>`,
    )
    .join("");
  el("levels").innerHTML = entries(tiers)
    .map(
      ([id, label]) =>
        `<div class="row">${label}<div class="segments">${["I", "II", "III"].map((name, i) => `<button aria-label="${label} level ${i + 1}" data-level="${id}" value="${i + 1}">${name}</button>`).join("")}</div></div>`,
    )
    .join("");
  function update() {
    for (let id in loads) {
      let input = el("load-" + id);
      input.value = model[id];
      el("out-" + id).textContent = model[id] + "%";
    }
    for (let id in units) {
      let input = el("wear-" + id);
      input.value = model.cond[id];
      input.setAttribute("aria-valuetext", input.value + "%");
      let btn = el("trip-" + id);
      btn.textContent = model.broken[id] ? "Repair" : "Trip";
      btn.title = btn.textContent + " " + units[id].toLowerCase();
      btn.setAttribute("aria-pressed", Boolean(model.broken[id]));
    }
    for (let b of document.querySelectorAll("button[data-level]"))
      b.setAttribute("aria-pressed", Number(b.value) === model.lv[b.dataset.level]);
    for (let b of document.querySelectorAll("button[data-mode]"))
      b.setAttribute("aria-pressed", b.dataset.mode === model.mode);
    if (!replaying) display(previewSignals(model));
  }
  function display(signal) {
    const percent = (n) => Math.round(n * 100) + "%";
    el("lift").textContent = percent(signal.ext);
    el("west").textContent = percent(signal.turA);
    el("east").textContent = percent(signal.turB);
    el("tank").textContent = percent(signal.reserve);
    let fault = Object.values(signal.broken).some(Boolean);
    let warn =
      Object.values(signal.cond).some((c) => c < 45) ||
      signal.coolant < 0.02 ||
      !signal.fuel ||
      !signal.aquifer;
    let status = fault
      ? "Fault"
      : model.mode === "idle"
        ? "Stopped"
        : warn
          ? "Warning"
          : signal.overdrive
            ? "Overdrive"
            : "Nominal";
    el("running").textContent = replaying
      ? "Replay · " + (fault ? "Fault" : signal.overdrive ? "Boost" : "Run")
      : status;
    document.documentElement.style.setProperty(
      "--signal",
      fault ? "#ff9065" : warn || signal.overdrive ? "#ffc15a" : "#68edea",
    );
    changed(signal);
  }
  for (let id in loads)
    el("load-" + id).oninput = (e) => {
      model[id] = Number(e.target.value);
      update();
    };
  for (let id in units) {
    el("wear-" + id).oninput = (e) => {
      model.cond[id] = Number(e.target.value);
      update();
    };
    el("trip-" + id).onclick = () => {
      model.broken[id] = !model.broken[id];
      if (!model.broken[id]) model.cond[id] = 100;
      update();
    };
  }
  el("repair").onclick = () => {
    model.broken = {};
    model.cond = initial().cond;
    update();
  };
  el("restore").onclick = () => {
    model = initial();
    frame = 0;
    document.querySelector("[data-panel=drive]").click();
    update();
  };
  const fields = [
    "Ambient",
    "Crew",
    "Aquifer",
    "Recharge / day",
    "Timber",
    "Coolant",
    "Purified / day",
    "Issued / day",
  ];
  el("readings").innerHTML = fields.map((label) => "<div><dt>" + label + "</dt><dd></dd></div>").join("");
  const readings = el("readings").querySelectorAll("dd");
  function showFrame() {
    let i = Math.floor(frame);
    const [
      story,
      minutes,
      temp,
      aq,
      recharge,
      wood,
      crew,
      ext,
      pur,
      turA,
      turB,
      pump,
      fuel,
      reserve,
      coolant,
      heat,
      d,
      s,
      a,
      b,
      p,
      down,
      overdrive,
    ] = tape[i];
    el("timeline").value = i;
    el("story").textContent = story;
    el("traceTime").textContent = [Math.floor(minutes / 60), minutes % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
    const values = [
      temp.toFixed(1) + " °C",
      crew,
      Math.round(aq).toLocaleString("en"),
      recharge,
      wood.toFixed(1),
      Math.round(coolant * 100) + "%",
      Math.round(pur * 240),
      Math.round(pump * 520),
    ];
    readings.forEach((out, j) => {
      out.textContent = values[j];
    });
    display({
      ext,
      pur,
      turA,
      turB,
      pump,
      fuel,
      reserve,
      coolant,
      aquifer: aq / 25000,
      heat,
      cond: { drill: d, silo: s, turA: a, turB: b, pump: p },
      broken: { turA: down },
      overdrive,
    });
  }
  el("timeline").oninput = (e) => {
    frame = Number(e.target.value);
    showFrame();
  };
  for (let b of document.querySelectorAll("button[data-mode]"))
    b.onclick = () => {
      model.mode = b.dataset.mode;
      update();
    };
  for (let b of document.querySelectorAll("button[data-level]"))
    b.onclick = () => {
      model.lv[b.dataset.level] = Number(b.value);
      update();
    };
  for (let tab of document.querySelectorAll("[data-panel]")) {
    tab.onclick = () => {
      replaying = tab.dataset.panel === "replay";
      el("sourceLabel").textContent = replaying ? "Recorded signals" : "Local test signals";
      if (replaying) showFrame();
      else update();
      el("console").scrollTop = 0;
      for (let other of document.querySelectorAll("[data-panel]")) {
        other.setAttribute("aria-pressed", other === tab);
        el(other.dataset.panel).hidden = other !== tab;
      }
    };
  }
  update();
  return (dt) => {
    if (!replaying) return;
    const last = Math.floor(frame);
    frame = (frame + dt * 2) % tape.length;
    if (Math.floor(frame) !== last) showFrame();
  };
}
