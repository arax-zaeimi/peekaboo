// The baby-screen scenes. Each lists the age stages it suits; a parent can pick any of
// them, and the screen changes scene by itself every few minutes.
import type { StageId } from '../../shared/protocol.js';
import type { Scene } from './draw.js';
import { CLASSIC } from './scenes/classic.js';
import { COLOUR } from './scenes/colour.js';
import { CONTRAST } from './scenes/contrast.js';
import { LEARN } from './scenes/learn.js';
import { TOYS } from './scenes/toys.js';

export type { Scene, SceneApi } from './draw.js';

const scenes: Scene[] = [...CLASSIC, ...CONTRAST, ...COLOUR, ...TOYS, ...LEARN];

export function scenesFor(stageId: StageId): Scene[] {
  return scenes.filter((s) => s.stages.includes(stageId));
}

export function sceneById(id: string): Scene | undefined {
  return scenes.find((s) => s.id === id);
}

export const ALL_SCENES = scenes.map(({ id, name, stages }) => ({ id, name, stages }));
