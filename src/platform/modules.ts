// The BH Lab laboratories. One entry per technology discipline; the studio bar, the home page and the
// showcase read this list, so a new lab is registered here once and appears everywhere.
//
// Status: "active" labs are built and usable; "planned" labs are architectural direction only (no
// implementation, no route). Changing a lab to "active" is a scoped assignment, not a registry edit.
import type { Discipline } from "../providers/manifest";

export interface LabModule {
  id: Discipline;
  name: string;
  /** What the lab develops and validates (one line). */
  scope: string;
  status: "active" | "planned";
  /** Route under the site root (active labs only). */
  path?: string;
  /** Existing Black House work the lab will absorb or build on. */
  precedent?: string;
  icon: string;
}

export const MODULES: LabModule[] = [
  {
    id: "character", name: "Character Lab", status: "active", path: "character/", icon: "character",
    scope: "Anatomy, rigging, skinning, deformation, clothing and animation.",
    precedent: "Hood Hero's Character Validation Lab: its eleven-test production gate is this lab's suite.",
  },
  {
    id: "vehicle", name: "Vehicle Lab", status: "active", path: "vehicle/", icon: "vehicle",
    scope: "Modular vehicles, mechanical components and physical behaviour.",
    precedent: "HellMaw's modular tank showcase (assembled model, animated tracks, orbit camera).",
  },
  {
    id: "world", name: "World Lab", status: "planned", icon: "world",
    scope: "Environments, lighting, weather and environmental rendering.",
  },
  {
    id: "simulation", name: "Simulation Lab", status: "planned", icon: "simulation",
    scope: "Autonomous agents, population behaviour and world simulation.",
  },
  {
    id: "performance", name: "Performance Lab", status: "planned", icon: "performance",
    scope: "Rendering efficiency, optimisation and device benchmarking.",
  },
  {
    id: "experimental", name: "Experimental Lab", status: "active", path: "experimental/", icon: "experimental",
    scope: "Emerging technologies, modular engineering systems and research prototypes.",
  },
];

export const moduleById = (id: string) => MODULES.find((m) => m.id === id);
