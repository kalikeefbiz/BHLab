import type { Group, Material, Object3D } from "three";

export type MechanicalPart = "drill" | "turA" | "turB" | "silo" | "pump";
export type Module = MechanicalPart | "steam" | "pool" | "bore";
export type Level = "ext" | "tur" | "pur" | "pool";
export interface Signals {
  /** Effective ratios to nominal level I ratings. Already include staffing, wear, heat and overdrive. */
  ext?: number;
  turA?: number;
  turB?: number;
  fuel?: number;
  pur?: number;
  pump?: number;
  /** Tank fractions and ambient heat, from zero to one. */
  reserve?: number;
  coolant?: number;
  aquifer?: number;
  heat?: number;
  overdrive?: boolean;
  filters?: boolean;
  broken?: Partial<Record<MechanicalPart, boolean>>;
  /** Percent condition, zero to 100. */
  cond?: Partial<Record<MechanicalPart, number>>;
  lv?: Partial<Record<Level, number>>;
}
export interface Settlement {
  S: {
    hw: {
      staff: Record<"ext" | "tur" | "pur", number>;
      aq: number;
      raw: number;
      coolant: number;
      overdrive: boolean;
      cond: Signals["cond"];
      broken: Signals["broken"];
      lv: Signals["lv"];
    };
    res: { water: number; wood: number };
  };
  C: { waterCap: number };
  hwRates?: { ext?: number; pur?: number; pump?: number };
  turOut?: { turA?: number; turB?: number };
  hwLoad?: number;
  h?: number;
  noFilters?: boolean;
  aqLevel?: () => number;
}
export interface Heartwell {
  root: Group;
  parts: Partial<Record<Module, Group>>;
  rig: {
    water?: Group;
    turA?: Group;
    turB?: Group;
    auger?: Group;
    shaft?: Group;
    table?: Group;
    chuck?: Group;
    pistons?: Object3D[];
  };
  materials: Record<string, Material>;
  update: (elapsedSeconds: number, input?: Signals) => void;
  dispose: () => void;
}
export function createHeartwell(options?: {
  part?: "all" | Module;
  quality?: 0 | 1 | 2;
  canvas?: (width: number, height: number) => HTMLCanvasElement | OffscreenCanvas | undefined;
  bake?: boolean;
  includeBore?: boolean;
}): Heartwell;
export function fromSettlement(
  sim: Settlement,
  definitions?: Record<"ext" | "pur" | "tur", { base: number }>,
  metered?: Partial<Record<"ext" | "pur" | "pump", number>>,
): Signals;
export const finishes: Record<string, [color: number, metalness: number, roughness: number, wear: number]>;
