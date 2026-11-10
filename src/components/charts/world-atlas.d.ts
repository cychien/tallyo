declare module "world-atlas/countries-110m.json" {
  const topology: Parameters<typeof import("topojson-client").feature>[0];
  export default topology;
}
