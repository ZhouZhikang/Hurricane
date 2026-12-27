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
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      console.warn(`[hurricane] Invalid data file, backing up: ${error.message}`);
    }
    const migrated = migrateState(parsed);
    if (migrated && migrated === parsed) return migrated;
    // A failed backup or migration write must never reset the working file.
    fs.copyFileSync(DATA_FILE, `${DATA_FILE}.backup-${Date.now()}`, fs.constants.COPYFILE_EXCL);
    if (migrated) {
      saveState(migrated);
      return migrated;
    }
  }
  const fresh = createInitialState();
  saveState(fresh);
  return fresh;
}
