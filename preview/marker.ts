import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** What a finished seed leaves beside the database, for the health route. */
export interface SeedMarker {
  readonly revision: string;
  readonly scenarios: readonly string[];
  readonly seededAt: string;
}

export async function writeSeedMarker(path: string, marker: SeedMarker): Promise<void> {
  await writeMarker(path, marker);
}

/** Undefined while no seed has finished in this data directory. */
export async function readSeedMarker(path: string): Promise<SeedMarker | undefined> {
  return readMarker<SeedMarker>(path);
}

async function writeMarker(path: string, marker: object): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(marker, null, 2)}\n`);
}

async function readMarker<Marker>(path: string): Promise<Marker | undefined> {
  const text = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  return text === undefined ? undefined : (JSON.parse(text) as Marker);
}

/** What the preview's cron leaves after its first round of the pipeline's every-minute jobs (scripts/preview/cron.ts). */
export interface JobsMarker {
  readonly revision: string;
  readonly ranAt: string;
  /** The jobs of the first round that threw, with their errors; the health route reports them. */
  readonly failed: readonly { readonly job: string; readonly error: string }[];
}

export async function writeJobsMarker(path: string, marker: JobsMarker): Promise<void> {
  await writeMarker(path, marker);
}

export async function readJobsMarker(path: string): Promise<JobsMarker | undefined> {
  return readMarker<JobsMarker>(path);
}
