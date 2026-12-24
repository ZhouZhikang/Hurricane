import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInitialState, migrateState } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE =
  process.env.HURRICANE_DATA_FILE || path.join(__dirname, '..', 'data', 'company.json');

export function getDataFile() {
  return DATA_FILE;
}

export function saveState(state) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tempFile = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tempFile, DATA_FILE);
}

export function loadState() {
  if (fs.existsSync(DATA_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      const migrated = migrateState(parsed);
      if (migrated) {
        if (migrated !== parsed) saveState(migrated);
        return migrated;
      }
      // Unknown schema: keep the old file as a backup and start clean.
      fs.renameSync(DATA_FILE, `${DATA_FILE}.backup-${Date.now()}`);
    } catch (error) {
      console.warn(`[hurricane] Could not read data file, reseeding: ${error.message}`);
      try {
        fs.renameSync(DATA_FILE, `${DATA_FILE}.backup-${Date.now()}`);
      } catch {
        // ignore backup failure
      }
    }
  }
  const fresh = createInitialState();
  saveState(fresh);
  return fresh;
}
