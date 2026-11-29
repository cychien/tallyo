import { geoNaturalEarth1, geoPath } from "d3-geo";
import { type ReactNode, useEffect, useState } from "react";
import { feature } from "topojson-client";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { ATLAS_ALPHA2, ATLAS_NAMED_ALPHA2 } from "./atlas-codes.js";
import { useHoverTip } from "./hover-tip.js";
import { heatColor } from "./small-charts.js";

const m = messages({ "zh-TW": { failed: "地圖載入失敗", loading: "載入地圖…" }, "zh-CN": { failed: "地图加载失败", loading: "正在加载地图…" }, en: { failed: "Couldn't load the map", loading: "Loading map…" } });

interface Country {
  readonly code: string | null;
  readonly path: string;
  readonly centroid: readonly [number, number];
}

interface Atlas {
  readonly width: number;
  readonly height: number;
  readonly countries: readonly Country[];
}

const WIDTH = 640;
const MAX_HEIGHT = 250;
let atlas: Promise<Atlas> | undefined;

function loadAtlas(): Promise<Atlas> {
  atlas ??= import("world-atlas/countries-110m.json").then(({ default: topology }) => {
    const collection = feature(topology, topology.objects["countries"] as Parameters<typeof feature>[1]);
    if (collection.type !== "FeatureCollection") throw new Error("world-atlas countries is not a collection");
    const land = { ...collection, features: collection.features.filter((country) => country.properties?.["name"] !== "Antarctica") };
    const projection = geoNaturalEarth1().fitWidth(WIDTH, land);
    const path = geoPath(projection);
    const [[, top], [, bottom]] = path.bounds(land);
    projection.translate([projection.translate()[0], projection.translate()[1] - top]);
    return {
      width: WIDTH,
      height: Math.ceil(bottom - top),
      countries: land.features.map((country) => {
        const id = country.id === undefined ? undefined : String(country.id);
        const name = String(country.properties?.["name"] ?? "");
        return {
          code: (id ? ATLAS_ALPHA2[id] : ATLAS_NAMED_ALPHA2[name]) ?? null,
          path: path(country) ?? "",
          centroid: path.centroid(country),
        };
      }),
    };
  });
  return atlas;
}

function useAtlas(): Atlas | "error" | undefined {
  const [state, setState] = useState<Atlas | "error" | undefined>();
  useEffect(() => {
    let live = true;
    loadAtlas().then(
      (loaded) => live && setState(loaded),
      () => live && setState("error"),
    );
    return () => {
      live = false;
    };
  }, []);
  return state;
}

/**
 * A world choropleth: countries shaded in the heat palette by value, keyed by ISO 3166-1 alpha-2
 * code. `marker` pins a label on one country (the top one). The atlas loads on first use.
 */
export function WorldMap({
  values,
  marker,
  onSelect,
  renderTip,
  label,
  className,
}: {
  readonly values: ReadonlyMap<string, number>;
  readonly marker?: { readonly code: string; readonly label: string } | undefined;
  readonly onSelect?: ((code: string) => void) | undefined;
  readonly renderTip?: ((code: string, value: number) => ReactNode) | undefined;
  readonly label: string;
  readonly className?: string | undefined;
}) {
  const loaded = useAtlas();
  const { show, hide, tip } = useHoverTip();
  if (loaded === undefined || loaded === "error") {
    return <div className={cx("grid h-[200px] w-full place-items-center text-12 text-faint", className)}>{loaded === "error" ? m("failed") : m("loading")}</div>;
  }
  const max = Math.max(0, ...values.values());
  const pinned = marker ? loaded.countries.find((country) => country.code === marker.code) : undefined;
  const flip = pinned !== undefined && pinned.centroid[0] > loaded.width * 0.8;
  return (
    <div className={className}>
      <div className="@container relative mx-auto w-full" style={{ maxWidth: (MAX_HEIGHT * loaded.width) / loaded.height }}>
        {/* A whole-pixel height: a fractional one shifts everything below it off the pixel grid. */}
        <svg
          viewBox={`0 0 ${loaded.width} ${loaded.height}`}
          role="img"
          aria-label={label}
          className="block w-full"
          style={{ height: `round(down, ${loaded.height / loaded.width} * 100cqw, 1px)` }}
        >
          {loaded.countries.map((country, index) => {
            const value = country.code ? values.get(country.code) : undefined;
            const active = value !== undefined && value > 0;
            return (
              <path
                key={country.code ?? `unknown-${index}`}
                d={country.path}
                // Square root, so countries far below the leader still read as visited.
                fill={active ? heatColor(Math.sqrt(value / max)) : "#f1efea"}
                stroke="#ffffff"
                strokeWidth={0.5}
                vectorEffect="non-scaling-stroke"
                className={active ? cx("transition-[fill] duration-100 hover:stroke-ink hover:[stroke-width:0.8]", onSelect && "cursor-pointer") : undefined}
                onMouseMove={active && renderTip ? (event) => show(event, renderTip(country.code!, value)) : undefined}
                onMouseLeave={active && renderTip ? hide : undefined}
                onClick={
                  active && onSelect
                    ? () => {
                        hide();
                        onSelect(country.code!);
                      }
                    : undefined
                }
              />
            );
          })}
        </svg>
        {pinned && marker ? (
          <span
            aria-hidden
            className="pointer-events-none absolute size-0"
            style={{ left: `${(pinned.centroid[0] / loaded.width) * 100}%`, top: `${(pinned.centroid[1] / loaded.height) * 100}%` }}
          >
            <i className="absolute -top-[11px] -left-[11px] size-[22px] rounded-full bg-brand/15" />
            <i className="absolute -top-[4.5px] -left-[4.5px] size-[9px] rounded-full bg-brand shadow-[0_0_0_1.5px_#ffffff]" />
            <b
              className={cx(
                "absolute -top-[17px] text-12 font-medium whitespace-nowrap text-ink [text-shadow:0_0_2px_#fff,0_0_2px_#fff,0_0_3px_#fff,0_0_4px_#fff]",
                flip ? "right-[9px]" : "left-[9px]",
              )}
            >
              {marker.label}
            </b>
          </span>
        ) : null}
      </div>
      {tip}
    </div>
  );
}
