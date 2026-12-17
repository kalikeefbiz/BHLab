// Public barrel for the Somatic physically simulated human character engine.
// Import from here for headless simulation, motor control, physique-driven anatomy,
// procedural SDF skinning, or Three.js runtime integration.

export { V3, Q, Noise1, Rng, clamp, lerp, smooth, approach, wrapAngle } from "./math";
export {
  DEFAULT_PHYSIQUE,
  SEGMENTS,
  Skeleton,
  landmarks,
  type Physique,
  type Seg,
  type Landmarks,
  type JointSpec,
} from "./body";
export {
  World,
  Body,
  StaticBox,
  Joint,
  Attachment,
  type Sphere,
} from "./physics/xpbd";
export {
  MotorController,
  distOutside,
  hull2,
  type Intent,
  type Mode,
  type Telemetry,
} from "./motor/controller";
export {
  frameFrom,
  segmentRotation,
  twoBone,
  type TwoBoneResult,
} from "./motor/ik";
export { SomaticCharacter } from "./character";
export { MUSCLES, anatomy, type Muscle } from "./skin/anatomy";
export {
  Field,
  capsule,
  ellipsoid,
  primDist,
  polygonise,
  ownership,
  type PrimKind,
  type Prim,
  type Polygon,
} from "./skin/sdf";
export {
  ZONE,
  PALETTE,
  buildBodyData,
  skinMaterial,
  bodyGeometry,
  makeBones,
  type BodyMeshData,
  type Palette,
  type SkinUniforms,
} from "./skin/mesh";
