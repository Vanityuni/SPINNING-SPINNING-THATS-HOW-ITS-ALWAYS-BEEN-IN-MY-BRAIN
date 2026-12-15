import './util.js';
import './personality-system.js';
import './memory-sys.js';
import './persistence-system.js';
import './progression-system.js';
import './character-manager.js';
import './character-ai.js';
import './combat-system.js';

export interface CSBNamespace {
  U: any;
  defaultSettings: any;
  Persistence: any;
  Personality: any;
  Memory: any;
  Progression: any;
  Characters: any;
  CharacterAI: any;
  Arena: any;
}

export const CSB: CSBNamespace = (globalThis as any).CSB;
export default CSB;
