// Sculpts a body off the main thread: physique in, skinned mesh buffers out (transferred, not copied).
import { landmarks, Physique } from "../body";
import { buildBodyData } from "./mesh";

self.onmessage = (ev: MessageEvent<{ id: number; physique: Physique; cell?: number }>) => {
  const { id, physique, cell } = ev.data;
  const L = landmarks(physique);
  const data = buildBodyData(L, physique, cell ?? 0.0075, (f) => (self as unknown as Worker).postMessage({ id, progress: f }));
  const transfer = [data.positions.buffer, data.normals.buffer, data.indices.buffer, data.skinIndex.buffer, data.skinWeight.buffer, data.color.buffer, data.muscle.buffer, data.tissue.buffer, data.zone.buffer];
  (self as unknown as Worker).postMessage({ id, data }, transfer as ArrayBuffer[]);
};
