import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** What a finished seed leaves beside the database, for the health route. */
export interface SeedMarker {
  readonly revision: string;
  readonly scenarios: readonly string[];
  readonly seededAt: string;
}

export async function writeSeedMarker(path: string, marker: SeedMarker): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(marker, null, 2)}\n`);
}

/** Undefined while no seed has finished in this data directory. */
export async function readSeedMarker(path: string): Promise<SeedMarker | undefined> {
  const text = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  return text === undefined ? undefined : (JSON.parse(text) as SeedMarker);
}
