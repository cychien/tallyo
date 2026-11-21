import type { Avatar, Style } from "@dicebear/core/lite";
import { useEffect, useState } from "react";

/**
 * Visitors' faces: DiceBear's Clay style (CC0), drawn in the browser from the visitor's id so one
 * visitor keeps one face everywhere. The renderer and the style load once, lazily, in their own
 * chunk; each face renders once and is kept as a data URI, so a list costs no request per avatar.
 */
interface Renderer {
  readonly style: Style;
  readonly Avatar: typeof Avatar;
}

let renderer: Renderer | undefined;
let loading: Promise<Renderer> | undefined;
const faces = new Map<string, string>();
const MAX_FACES = 2000;

function load(): Promise<Renderer> {
  loading ??= Promise.all([import("@dicebear/core/lite"), import("@dicebear/styles/clay.json")]).then(([core, definition]) => {
    renderer = { style: new core.Style(definition.default as ConstructorParameters<typeof core.Style>[0]), Avatar: core.Avatar };
    return renderer;
  });
  return loading;
}

function faceOf({ style, Avatar }: Renderer, seed: string): string {
  let face = faces.get(seed);
  if (face === undefined) {
    if (faces.size >= MAX_FACES) faces.delete(faces.keys().next().value!);
    face = new Avatar(style, { seed, animation: false }).toDataUri();
    faces.set(seed, face);
  }
  return face;
}

/** The visitor's face as a data URI; undefined until the style has loaded. */
export function useClayAvatar(seed: string): string | undefined {
  const [loaded, setLoaded] = useState(renderer);
  useEffect(() => {
    if (loaded) return;
    let live = true;
    void load().then((next) => {
      if (live) setLoaded(next);
    });
    return () => {
      live = false;
    };
  }, [loaded]);
  return loaded ? faceOf(loaded, seed) : undefined;
}
