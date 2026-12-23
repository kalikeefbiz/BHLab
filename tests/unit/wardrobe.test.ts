import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS module
import { ITEMS, OUTFITS, SLOTS } from "../../wardrobe/items.js";

type Item = { slot: string; file?: string; make?: string; own?: string[] };
const items = Object.entries(ITEMS as Record<string, Item>);
const joints = Object.keys(JSON.parse(readFileSync("character/3/rig.json", "utf8")));

describe("wardrobe", () => {
  it("lists only real slots and known pieces", () => {
    for (const [id, item] of items) {
      expect(SLOTS, id).toContain(item.slot);
      expect([item.file, item.make, item.own].filter(Boolean).length === 1, `${id} has one of a file, a maker or own meshes`).toBe(true);
    }
    for (const [who, ids] of Object.entries(OUTFITS as Record<string, string[]>)) {
      for (const id of ids) expect(ITEMS, `${who} wears ${id}`).toHaveProperty(id);
      const slots = ids.map((id) => (ITEMS as Record<string, Item>)[id]!.slot);
      expect(new Set(slots).size, `${who} has one piece per slot`).toBe(slots.length);
    }
  });

  it.each(items.filter(([, i]) => i.file).map(([id, i]) => [id, `wardrobe/${i.file}`]))("%s is on Astra's skeleton and light enough", (_id, path) => {
    expect(existsSync(path)).toBe(true);
    expect(statSync(path).size).toBeLessThan(2_500_000);
    const b = readFileSync(path);
    const gltf = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
    expect(gltf.skins[0].joints.map((i: number) => gltf.nodes[i].name)).toEqual(joints);
  });
});
