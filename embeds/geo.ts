/**
 * Geography for the map widget, dependency-free for the embed script. The world is a dot grid of
 * land (Natural Earth 110m, 3 degrees a cell, 78N to 56S, starting at 168W so the Pacific is not
 * cut), generated once from world-atlas; a country is placed at its centroid.
 */

export const GRID = { step: 3, latTop: 78, lonLeft: -168, cols: 120, rows: 45 } as const;

/** Each row as hex, 4 cells a digit, most significant first; a set bit is land. */
const LAND_ROWS: readonly string[] = [
  "000192fc7fff800000020038000000",
  "00018bec07ff800000201fff410000",
  "3c003cbf83fe0000c0037ffffff800",
  "7ffffffae3f80007fcff7ffffffff8",
  "3ffffffbc1c0600effffffffffffe0",
  "7fffff8300c0003dfffffffffff5c0",
  "083fff83a000022cfffffffffe0400",
  "000fffe3f0000209fffffffff80c00",
  "0007fffbf80005ffffffffffff0800",
  "0001ffffc00001ffffffffffff0000",
  "0001ffffc00001ffd7bffffffd0000",
  "0001ffff800005df877ffffff90000",
  "0001fffe000007073fbfffff600000",
  "0001fffe000007097fbfffffa20000",
  "0000fffc000003e00fffffff0c0000",
  "00007ff8000007f98fffffff900000",
  "00001f0800000fffef7fffff800000",
  "00000f0000001fffff8fffff000000",
  "0000060400001ffff7f1fdfc000000",
  "0000072080001ffff3e0f1e8000000",
  "000001e000003ffffbc0e1f0800000",
  "0000003000003fffff006070000000",
  "00000011d0001fffff806010000000",
  "00000003f0000fffff800000400000",
  "00000003fe00043fff000083000000",
  "00000003fe00001ffe00006e000000",
  "00000007ff80001ffc000026880000",
  "00000007ffe0000ff8000020070000",
  "00000007fff0000ff800000c038000",
  "00000003fff0000ff8000000000000",
  "00000001ffe0000ffc800000190000",
  "00000000ffe0000ff98000007d8000",
  "000000007fe0000ff1000000ff8000",
  "000000007fc00007f3000003ffc000",
  "00000000ff000007e0000003ffe000",
  "00000000ff000007e0000003ffe000",
  "00000000fe000003c0000001ffe000",
  "00000000fc0000020000000103c000",
  "00000001f80000000000000001c020",
  "00000001e000000000000000000020",
  "00000000c000000000000000000040",
  "00000001c000000000000000000080",
  "000000018000000000000000000000",
  "000000018000000000000000000000",
  "000000000000000000000000000000",
];

/** The land cells as [col, row] pairs. */
export function landCells(): readonly (readonly [number, number])[] {
  const cells: [number, number][] = [];
  LAND_ROWS.forEach((hex, row) => {
    for (let index = 0; index < hex.length; index += 1) {
      const nibble = Number.parseInt(hex[index]!, 16);
      for (let bit = 0; bit < 4; bit += 1) {
        const col = index * 4 + bit;
        if (col < GRID.cols && nibble & (8 >> bit)) cells.push([col, row]);
      }
    }
  });
  return cells;
}

/** A longitude and latitude as fractional grid coordinates. */
export function toGrid(lon: number, lat: number): readonly [number, number] {
  let x = lon - GRID.lonLeft;
  if (x < 0) x += 360;
  return [x / GRID.step, (GRID.latTop - lat) / GRID.step];
}

/** Approximate centroids, [lon, lat], of the countries a Taiwanese site most often sees. */
export const COUNTRY_CENTROIDS: Readonly<Record<string, readonly [number, number]>> = {
  TW: [121, 23.7], HK: [114.2, 22.3], MO: [113.5, 22.2], CN: [104, 35], JP: [138, 37], KR: [127.8, 36.5], SG: [103.8, 1.35], MY: [102, 4.2],
  TH: [101, 15], VN: [106, 16], PH: [122, 12.5], ID: [117, -2.5], IN: [79, 22], AU: [134, -25], NZ: [172, -41], US: [-98, 39],
  CA: [-106, 56], MX: [-102, 23.6], BR: [-52, -10], AR: [-64, -34], GB: [-2, 54], IE: [-8, 53.4], FR: [2.4, 46.6], DE: [10.4, 51.2],
  NL: [5.3, 52.1], BE: [4.5, 50.6], ES: [-3.7, 40.4], PT: [-8, 39.5], IT: [12.6, 42.8], CH: [8.2, 46.8], AT: [14.5, 47.5], SE: [15, 62],
  NO: [9, 61], FI: [26, 64], DK: [10, 56], PL: [19, 52], CZ: [15.5, 49.8], RU: [100, 60], TR: [35, 39], AE: [54, 24], SA: [45, 24],
  IL: [35, 31.5], EG: [30, 26.8], ZA: [24, -29], NG: [8, 9.5], KE: [38, 0.5], PK: [70, 30], BD: [90, 24], MN: [103, 46.8], KH: [105, 12.5],
  MM: [96, 21], LA: [102.5, 19.8], NP: [84, 28.4], LK: [80.7, 7.8], UA: [32, 49], GR: [22, 39], HU: [19.5, 47.2], RO: [25, 46],
};

/** Taiwan's cities as ClickHouse names them, with their Chinese name and [lon, lat]. */
export const TAIWAN_CITIES: Readonly<Record<string, { readonly zh: string; readonly zhHans: string; readonly at: readonly [number, number] }>> = {
  Taipei: { zh: "台北", zhHans: "台北", at: [121.56, 25.04] },
  "New Taipei": { zh: "新北", zhHans: "新北", at: [121.46, 25.01] },
  Keelung: { zh: "基隆", zhHans: "基隆", at: [121.74, 25.13] },
  Taoyuan: { zh: "桃園", zhHans: "桃园", at: [121.3, 24.99] },
  Hsinchu: { zh: "新竹", zhHans: "新竹", at: [120.97, 24.8] },
  Zhubei: { zh: "竹北", zhHans: "竹北", at: [121.0, 24.84] },
  Miaoli: { zh: "苗栗", zhHans: "苗栗", at: [120.82, 24.56] },
  Taichung: { zh: "台中", zhHans: "台中", at: [120.68, 24.15] },
  Changhua: { zh: "彰化", zhHans: "彰化", at: [120.54, 24.08] },
  Nantou: { zh: "南投", zhHans: "南投", at: [120.68, 23.91] },
  Douliu: { zh: "斗六", zhHans: "斗六", at: [120.54, 23.71] },
  Chiayi: { zh: "嘉義", zhHans: "嘉义", at: [120.45, 23.48] },
  Tainan: { zh: "台南", zhHans: "台南", at: [120.2, 22.99] },
  Kaohsiung: { zh: "高雄", zhHans: "高雄", at: [120.31, 22.63] },
  Pingtung: { zh: "屏東", zhHans: "屏东", at: [120.49, 22.67] },
  Yilan: { zh: "宜蘭", zhHans: "宜兰", at: [121.75, 24.75] },
  Hualien: { zh: "花蓮", zhHans: "花莲", at: [121.6, 23.98] },
  Taitung: { zh: "台東", zhHans: "台东", at: [121.15, 22.76] },
  Magong: { zh: "澎湖", zhHans: "澎湖", at: [119.58, 23.57] },
};

/** Taiwan's outline in a 100x160 box, north up, for the Taiwan-only map. */
export const TAIWAN_PATH =
  "M73 1 L82 8 L93 14 L88 22 L86 33 L80 50 L77 62 L70 84 L62 104 L56 120 L49 140 L43 158 L38 148 L33 138 L25 132 L18 126 L12 116 L9 106 L11 96 L13 87 L18 70 L22 56 L30 47 L40 33 L47 22 L54 11 L62 7 L67 6 Z";

/** A point in Taiwan, [lon, lat], in TAIWAN_PATH's 100x160 box. */
export function toTaiwanBox(lon: number, lat: number): readonly [number, number] {
  return [(lon - 120) * 43 + 7, (25.3 - lat) * 47];
}
