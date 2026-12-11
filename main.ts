// When the Mountain Calls — the hand-in program.
//
// Node 22, standard library only. The entry is the game in this
// repository: game/ (plain static files that open in a desktop browser
// with no network request) and screenshots/ (real renders of the game,
// the first by name the cover). This program copies both folders into
// the output directory and writes /output/dossier.json there, using the
// vendored make.fun game library to build the dossier the judge reads.
//
// How to run it (the grader runs it the same way, twice, and both runs
// must write the same bytes):
//   node main.ts                               -> writes /output
//   MAKEFUN_OUTPUT_DIR=out node main.ts        -> writes out/ instead
//
// Serve the game locally with `node serve.ts`, then open
// http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// The folder this file lives in, and where the hand-in goes. The grader
// hands us a writable /output; locally MAKEFUN_OUTPUT_DIR stands in for it.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this competition: only text_max_bytes shapes the
// dossier's bytes. The rest are the entry the scorer would refuse anyway
// (too many screenshots, one too large, too many files or bytes under
// game/, or a path under game/ that is too long), so refusing here with a
// readable message beats a silent failure there.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function main(): void {
  mkdirSync(outputDir, { recursive: true });

  // The game, whole: every static file, no build step, no filtering.
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });

  // The screenshots, when the folder is there at all.
  const shots = join(repoRoot, 'screenshots');
  if (existsSync(shots)) {
    cpSync(shots, join(outputDir, 'screenshots'), { recursive: true });
  }

  try {
    writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, caps));
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // buildDossier stops at the first thing it refuses; list everything
    // that is wrong so the fix is visible in one local run.
    console.error(reportRefusals(outputDir, err));
    process.exitCode = 1;
  }
}

// ---------------------------------------------------------------------------
// Refusal reporting (local runs only — the grader keeps a run's output).
// ---------------------------------------------------------------------------

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function formatCount(n: number): string {
  return n.toLocaleString('en-US');
}

interface TreeTotals {
  entries: number;
  bytes: number;
  indexHtmlBytes: number | null;
  indexHtmlIsDir: boolean;
  problems: string[];
}

// Walk one tree (game/ or screenshots/) and collect what the dossier
// builder would refuse about it, instead of stopping at the first one.
function walkTree(rootDir: string, label: string, limits: { maxEntries: number; maxBytes: number; maxPathBytes: number }): TreeTotals {
  const totals: TreeTotals = { entries: 0, bytes: 0, indexHtmlBytes: null, indexHtmlIsDir: false, problems: [] };
  const overlong: string[] = [];
  const perTopLevel = new Map<string, number>();

  const visit = (dir: string, rel: string): void => {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      totals.problems.push(`${label}: ${rel === '' ? `${label}/` : `${label}/${rel}/`} cannot be read`);
      return;
    }
    for (const name of names) {
      const relPath = rel === '' ? name : `${rel}/${name}`;
      if (Buffer.byteLength(relPath) > limits.maxPathBytes) {
        overlong.push(`${label}/${relPath} is a path of ${formatCount(Buffer.byteLength(relPath))} bytes (max ${formatCount(limits.maxPathBytes)})`);
      }
      totals.entries++;
      const top = relPath.split('/')[0]!;
      perTopLevel.set(top, (perTopLevel.get(top) ?? 0) + 1);
      const full = join(dir, name);
      let st;
      try {
        st = statSync(full);
      } catch {
        totals.problems.push(`${label}: ${label}/${relPath} cannot be read`);
        continue;
      }
      if (st.isDirectory()) {
        if (relPath === 'index.html') totals.indexHtmlIsDir = true;
        visit(full, relPath);
      } else if (st.isFile()) {
        totals.bytes += st.size;
        if (relPath === 'index.html') totals.indexHtmlBytes = st.size;
      } else {
        totals.problems.push(`${label}: ${label}/${relPath} is a symbolic link or special file (${label}/ holds plain files and directories only)`);
      }
    }
  };

  visit(rootDir, '');
  totals.problems.push(...overlong.slice(0, 5));
  if (overlong.length > 5) {
    totals.problems.push(`${label}: ... and ${formatCount(overlong.length - 5)} more paths over ${formatCount(limits.maxPathBytes)} bytes`);
  }
  if (totals.entries > limits.maxEntries) {
    const biggest = [...perTopLevel.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([top, count]) => `${label}/${top}/ (${formatCount(count)})`);
    totals.problems.push(
      `${label}: has ${formatCount(totals.entries)} files and directories (max ${formatCount(limits.maxEntries)})` +
        (biggest.length > 0 ? `; the most in ${biggest.join(', ')}` : ''),
    );
  }
  if (totals.bytes > limits.maxBytes) {
    totals.problems.push(`${label}: files come to ${formatCount(totals.bytes)} bytes (max ${formatCount(limits.maxBytes)})`);
  }
  return totals;
}

function checkGameTree(dir: string): string[] {
  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
    return ['game/: is missing or not a directory (it is a directory of static files, its index.html at its root)'];
  }
  const totals = walkTree(gameDir, 'game', {
    maxEntries: caps.game_max_files ?? Infinity,
    maxBytes: caps.game_max_bytes ?? Infinity,
    maxPathBytes: caps.game_path_max_bytes ?? 1000,
  });
  const problems = [...totals.problems];
  if (totals.indexHtmlIsDir) {
    problems.push('game/index.html is a directory, not the page');
  } else if (totals.indexHtmlBytes === null) {
    problems.push('game/index.html is missing (the page a browser opens, at game/\'s root)');
  } else if (totals.indexHtmlBytes > 1024 * 1024) {
    problems.push(`game/index.html is ${formatCount(totals.indexHtmlBytes)} bytes (max ${formatCount(1024 * 1024)})`);
  }
  return problems;
}

function checkScreenshots(dir: string): string[] {
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir) || !statSync(shotsDir).isDirectory()) {
    return ['screenshots/: is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)'];
  }
  const problems: string[] = [];
  let names: string[];
  try {
    names = readdirSync(shotsDir)
      .filter((name) => !name.startsWith('.') && statSync(join(shotsDir, name)).isFile())
      .sort();
  } catch {
    return ['screenshots/: cannot be read'];
  }
  const maxShots = caps.screenshots?.max ?? 4;
  const maxShotBytes = caps.screenshots?.max_bytes ?? 262144;
  if (names.length === 0) problems.push('screenshots/: holds no image (the first by name is the cover)');
  if (names.length > maxShots) {
    problems.push(`screenshots/: has ${formatCount(names.length)} files (max ${formatCount(maxShots)}): ${names.join(', ')}`);
  }
  for (const name of names) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      problems.push(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const size = statSync(path).size;
    if (size > maxShotBytes) {
      problems.push(`screenshots/${name} is ${formatCount(size)} bytes (max ${formatCount(maxShotBytes)})`);
    }
    const head = readFileSync(path).subarray(0, 8);
    const isPng = head.equals(PNG_MAGIC);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) {
      problems.push(`screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
    }
  }
  return problems;
}

// Everything buildDossier would refuse about the copied output, one line
// each, followed by buildDossier's own words for the first refusal.
function reportRefusals(dir: string, err: Error): string {
  let problems: string[] = [];
  try {
    problems = [...checkGameTree(dir), ...checkScreenshots(dir)];
  } catch {
    // A file that went away mid-walk: buildDossier's own words below
    // still name what it refused.
  }
  if (problems.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${problems.length === 1 ? '1 reason' : `${problems.length} reasons`}):`,
    ...problems.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}

main();
