import type { GeneratorModule } from '../lib/types.ts';
import { groundGenerators } from './ground.ts';
import { buildingGenerators } from './buildings.ts';
import { propGenerators } from './props.ts';
import { foxGenerators } from './fox.ts';
import { henGenerators } from './hen.ts';
import { farmerGenerators } from './farmer.ts';
import { fxGenerators } from './fx.ts';

/** Scenery (T10), characters, shadows and effects (T11). UI (T12) adds its module here. */
export const modules: GeneratorModule[] = [
  { generators: groundGenerators },
  { generators: buildingGenerators },
  { generators: propGenerators },
  { generators: foxGenerators },
  { generators: henGenerators },
  { generators: farmerGenerators },
  { generators: fxGenerators },
];
