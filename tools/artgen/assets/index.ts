import type { GeneratorModule } from '../lib/types.ts';
import { groundGenerators } from './ground.ts';
import { buildingGenerators } from './buildings.ts';
import { propGenerators } from './props.ts';

/** Scenery (T10). Characters (T11) and UI (T12) add their modules here. */
export const modules: GeneratorModule[] = [
  { generators: groundGenerators },
  { generators: buildingGenerators },
  { generators: propGenerators },
];
