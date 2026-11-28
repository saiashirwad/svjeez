export type { GeoData, LonLat, ReadOptions } from "./data.ts";

export type { Outline } from "./sphere.ts";

export { project, type Box, type Dot, type GeoMap, type MapOptions, type Region } from "./map.ts";

export {
  GlobeShape,
  globe,
  type Canvas,
  type Dated,
  type Globe,
  type GlobeOptions,
  type GlobeRegion,
  type GlobeShapeProps,
  type RideOptions,
  type Rider,
  type Riding,
  type Turn,
  type Turning,
  type PlaceOptions,
} from "./globe.tsx";

export { night, sun } from "./sun.ts";

export type { Feature, FeatureCollection, Geometry as GeoGeometry } from "geojson";

export {
  geoAlbersUsa,
  geoAzimuthalEqualArea,
  geoConicEqualArea,
  geoEqualEarth,
  geoEquirectangular,
  geoMercator,
  geoNaturalEarth1,
  geoOrthographic,
  type GeoProjection,
} from "d3-geo";

export type { Topology } from "topojson-specification";
