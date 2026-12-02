// main.ts — the hand-in program for the best-racing-game bounty.
//
// It assembles the entry in three steps:
//   1. Locate the repository (the folder this file sits in) and the
//      hand-in folder (MAKEFUN_OUTPUT_DIR, falling back to /output).
//   2. Copy the playable game (game/) and its screenshots (screenshots/)
//      into the hand-in folder, clearing any older copy first so a
//      stale file can never survive into the entry.
//   3. Build the dossier for that folder with the kit's library and
//      write it beside the copied files as dossier.json.
//
// Node 22 only, standard library only, no build step: `node main.ts`.

import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDossier } from './vendor/makefun-game.ts';

// The caps the bounty scores the entry against (competition.yaml):
// the dossier text at most 160 KiB; at most 4 screenshots, each at most
// 256 KiB; game/ at most 993 entries and 48 MiB in all; no game path
// over 1000 UTF-8 bytes. Passing them to buildDossier makes this program
// fail exactly where the scorer would refuse the entry.
const DOSSIER_LIMITS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
} as const;

// The two folders of the repository that make up the entry.
const HANDED_IN = ['game', 'screenshots'] as const;

/** The folder this file lives in: the repository root. */
function repositoryRoot(): string {
  return dirname(fileURLToPath(import.meta.url));
}

/** The folder the entry is written to. */
function handInRoot(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  return resolve(fromEnv !== undefined && fromEnv !== '' ? fromEnv : '/output');
}

/**
 * Copy one folder tree onto another, file by file. The destination is
 * created when missing; a symbolic link or other special file is refused
 * rather than followed, since the entry may only hold plain files.
 */
function copyTree(from: string, to: string): { files: number; bytes: number } {
  mkdirSync(to, { recursive: true });
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) {
      const inner = copyTree(source, target);
      files += inner.files;
      bytes += inner.bytes;
    } else if (entry.isFile()) {
      copyFileSync(source, target);
      files += 1;
      bytes += statSync(source).size;
    } else {
      throw new Error(`cannot hand in ${source}: only plain files and directories, no links`);
    }
  }
  return { files, bytes };
}

/** Remove a previous copy of a handed-in folder, when one is there. */
function clearOldCopy(root: string, name: string): void {
  rmSync(join(root, name), { recursive: true, force: true });
}

function main(): void {
  const repo = repositoryRoot();
  const out = handInRoot();
  mkdirSync(out, { recursive: true });

  for (const name of HANDED_IN) {
    const source = join(repo, name);
    clearOldCopy(out, name);
    const copied = copyTree(source, join(out, name));
    console.log(`${name}/: ${copied.files} files, ${copied.bytes} bytes -> ${join(out, name)}`);
  }

  // The dossier is built from the hand-in folder itself, after the copy,
  // so it describes exactly what is handed in.
  const dossier = buildDossier(out, DOSSIER_LIMITS);
  const dossierPath = join(out, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  console.log(`dossier.json: ${dossier.byteLength} bytes -> ${dossierPath}`);
}

main();
