import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import DeckGL from '@deck.gl/react';
import { GeoJsonLayer, TextLayer } from '@deck.gl/layers';
import { WebMercatorViewport, type MapViewState } from '@deck.gl/core';
import { CollisionFilterExtension } from '@deck.gl/extensions';
import { Map as MaplibreMap } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { AppData } from '../data/model';
import { NO_DATA, OUT_OF_SCOPE, classify, hexToRgb, type RGB } from '../lib/colors';

const BASEMAP = 'https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json';
export type Bounds = [[number, number], [number, number]];

export const CANARIAS_BOUNDS: Bounds = [[-18.17, 27.62], [-13.33, 29.42]];
export const INITIAL_VIEW: MapViewState = { longitude: -15.75, latitude: 28.5, zoom: 7, pitch: 0, bearing: 0 };

function bboxOf(geom: GeoJSON.Geometry, b: number[]) {
  const walk = (c: any) => {
    if (typeof c[0] === 'number') {
      b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]);
      b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]);
    } else c.forEach(walk);
  };
  const g = geom as any;
  if (g.type === 'GeometryCollection') g.geometries.forEach((x: GeoJSON.Geometry) => bboxOf(x, b));
  else if (g.coordinates?.length) walk(g.coordinates);
  return b;
}

export function islandBounds(data: AppData) {
  const out = new Map<string, Bounds>();
  const acc = new Map<string, number[]>();
  for (const m of data.municipios) {
    if (!acc.has(m.isla)) acc.set(m.isla, [Infinity, Infinity, -Infinity, -Infinity]);
    bboxOf(m.geometry, acc.get(m.isla)!);
  }
  for (const [k, b] of acc) out.set(k, [[b[0], b[1]], [b[2], b[3]]]);
  return out;
}
export function muniBounds(data: AppData, cod: string): Bounds | null {
  const m = data.muniByCod.get(cod);
  if (!m) return null;
  const b = bboxOf(m.geometry, [Infinity, Infinity, -Infinity, -Infinity]);
  return [[b[0], b[1]], [b[2], b[3]]];
}

export interface FitRequest { bounds: Bounds; seq: number; maxZoom?: number }

interface Props {
  data: AppData;
  viewState: MapViewState;
  onViewStateChange: (v: MapViewState) => void;
  fit?: FitRequest;
  /** cod_ine -> value; missing = no data */
  values: Map<string, number>;
  ramp: string[];
  breaks: number[];
  /** municipalities to draw in colour; others greyed out */
  inScope: (cod: string) => boolean;
  selected: string;
  onSelect: (cod: string) => void;
  tooltip: (cod: string) => ReactNode;
  idSuffix?: string;
  /** drawn above the municipalities, below the labels */
  extraLayers?: any[];
  /** fill opacity 0-255 for the choropleth (lower when points sit on top) */
  fillAlpha?: number;
  children?: ReactNode;
}

const ISLAND_LABEL_ZOOM = 8.7;

export default function MunicipiosMap(p: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number; cod: string } | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  // Fit to requested bounds once the container has a settled size (re-fit if it resizes right after)
  const lastFit = useRef<{ seq: number; t: number }>({ seq: -1, t: 0 });
  useEffect(() => {
    if (!p.fit || !size || size.w < 50) return;
    const isNew = lastFit.current.seq !== p.fit.seq;
    const recent = Date.now() - lastFit.current.t < 1000;
    if (!isNew && !recent) return;
    const fit = p.fit;
    const timer = setTimeout(() => {
      if (isNew) lastFit.current = { seq: fit.seq, t: Date.now() };
      const vp = new WebMercatorViewport({ width: size.w, height: size.h });
      const pad = Math.min(48, size.w / 10, size.h / 10);
      // leave room on the right for the legend (bottom-right) and on top for the map controls
      const padding = { top: pad + 30, bottom: pad, left: pad, right: size.w > 700 ? Math.min(200, size.w * 0.22) : pad };
      const { longitude, latitude, zoom } = vp.fitBounds(fit.bounds, { padding });
      p.onViewStateChange({ ...p.viewState, longitude, latitude, zoom: Math.min(zoom, fit.maxZoom ?? 12), transitionDuration: 500 } as MapViewState);
    }, 60);
    return () => clearTimeout(timer);
  }, [p.fit, size]); // eslint-disable-line react-hooks/exhaustive-deps

  const features = useMemo(
    () => p.data.municipios.map((m) => ({ type: 'Feature' as const, geometry: m.geometry, properties: { cod: m.cod_ine, isla: m.isla } })),
    [p.data],
  );
  const islandLabels = useMemo(() => {
    const b = islandBounds(p.data);
    // island names sit on the sea, just below each island, so they never fight the colours
    return [...b].map(([isla, [[w, s], [e]]]) => ({
      text: isla,
      position: isla === 'Lanzarote' ? [w - 0.04, 29.05] : [(w + e) / 2, s - 0.03],
      anchor: isla === 'Lanzarote' ? 'end' : 'middle',
      baseline: isla === 'Lanzarote' ? 'center' : 'top',
    }));
  }, [p.data]);

  const rampRgb = useMemo(() => p.ramp.map(hexToRgb), [p.ramp]);
  const colorFor = (cod: string): RGB => {
    if (!p.inScope(cod)) return OUT_OF_SCOPE;
    const v = p.values.get(cod);
    if (v == null || !isFinite(v)) return NO_DATA;
    const c = rampRgb[classify(v, p.breaks)];
    return p.fillAlpha != null ? ([...c, p.fillAlpha] as any) : c;
  };
  const showMuniLabels = p.viewState.zoom >= ISLAND_LABEL_ZOOM;
  const sfx = p.idSuffix ?? '';

  const layers = [
    new GeoJsonLayer({
      id: `munis${sfx}`,
      data: features,
      pickable: true,
      stroked: true,
      filled: true,
      getFillColor: (f: any) => colorFor(f.properties.cod),
      getLineColor: [255, 255, 255, 230],
      lineWidthUnits: 'pixels',
      getLineWidth: 0.8,
      autoHighlight: true,
      highlightColor: [11, 42, 74, 50],
      updateTriggers: { getFillColor: [p.values, p.breaks, p.ramp, p.inScope, p.fillAlpha] },
      transitions: { getFillColor: 350 },
    }),
    new GeoJsonLayer({
      id: `selected${sfx}`,
      data: features.filter((f) => f.properties.cod === p.selected),
      stroked: true,
      filled: false,
      getLineColor: [241, 194, 50, 255],
      lineWidthUnits: 'pixels',
      getLineWidth: 3.5,
    }),
    ...(p.extraLayers ?? []),
    showMuniLabels
      ? new TextLayer({
          id: `muni-labels${sfx}`,
          data: p.data.municipios.map((m) => ({ text: m.municipio, position: [m.lon, m.lat], sel: m.cod_ine === p.selected })),
          getText: (d: any) => d.text,
          getPosition: (d: any) => d.position,
          getSize: 11.5,
          getColor: [33, 42, 56, 235],
          fontFamily: 'Inter, system-ui, sans-serif',
          fontWeight: 500,
          outlineWidth: 4,
          outlineColor: [255, 255, 255, 220],
          fontSettings: { sdf: true },
          characterSet: 'auto',
          extensions: [new CollisionFilterExtension()],
          getCollisionPriority: (d: any) => (d.sel ? 1000 : 0),
          collisionTestProps: { sizeScale: 1.6 },
          updateTriggers: { getCollisionPriority: [p.selected] },
        } as any)
      : new TextLayer({
          id: `island-labels${sfx}`,
          data: islandLabels,
          getText: (d: any) => d.text,
          getPosition: (d: any) => d.position,
          getSize: 13,
          getColor: [11, 42, 74, 220],
          fontFamily: 'Inter, system-ui, sans-serif',
          fontWeight: 600,
          outlineWidth: 4,
          outlineColor: [233, 238, 242, 255],
          fontSettings: { sdf: true },
          characterSet: 'auto',
          getTextAnchor: (d: any) => d.anchor,
          getAlignmentBaseline: (d: any) => d.baseline,
        } as any),
  ];

  return (
    <div ref={ref} className="map-wrap">
      <DeckGL
        viewState={p.viewState}
        onViewStateChange={({ viewState }) => p.onViewStateChange(viewState as MapViewState)}
        controller={{ dragRotate: false, touchRotate: false }}
        layers={layers}
        getCursor={({ isHovering }) => (isHovering ? 'pointer' : 'grab')}
        onHover={(info) => setHover((info.object as any)?.properties?.cod ? { x: info.x, y: info.y, cod: (info.object as any).properties.cod } : null)}
        onClick={(info) => (info.object as any)?.properties?.cod && p.onSelect((info.object as any).properties.cod)}
      >
        <MaplibreMap mapStyle={BASEMAP} />
      </DeckGL>
      {hover && (
        <div className="map-tooltip" style={{ left: Math.min(hover.x + 14, (size?.w ?? 9999) - 270), ...(size && hover.y > size.h / 2 ? { bottom: size.h - hover.y + 14 } : { top: hover.y + 14 }) }}>
          {p.tooltip(hover.cod)}
        </div>
      )}
      {p.children}
    </div>
  );
}
