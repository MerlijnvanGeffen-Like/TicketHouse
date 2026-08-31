"use client";

import { useEffect } from "react";
import L from "leaflet";
import { MapContainer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

/** Eindhoven centrum */
const EINDHOVEN: [number, number] = [51.4416, 5.4697];

const OSM_TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

function rgbToHsl(
  r: number,
  g: number,
  b: number,
): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn:
      h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
      break;
    case gn:
      h = ((bn - rn) / d + 2) / 6;
      break;
    default:
      h = ((rn - gn) / d + 4) / 6;
      break;
  }
  return { h: h * 360, s, l };
}

/** Baked-in refs (N270, A2), shields, icons, and label halos in OSM tiles. */
function isMapLabelPixel(r: number, g: number, b: number): boolean {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  const { h, s, l } = rgbToHsl(r, g, b);

  if (lum < 125) return true;
  if (lum < 195 && chroma < 36) return true;
  if (lum > 192 && chroma < 38) return true;
  if (chroma < 28 && lum >= 182 && lum <= 202) return true;

  if (s > 0.28 && l > 0.38 && l < 0.72) {
    if (h >= 88 && h <= 145) return true;
    if (h >= 198 && h <= 238) return true;
    if (h >= 42 && h <= 68) return true;
  }

  return false;
}

function dilateMask(mask: Uint8Array, width: number, height: number, radius: number) {
  const out = new Uint8Array(mask);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      if (!mask[idx]) continue;
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          out[ny * width + nx] = 1;
        }
      }
    }
  }
  return out;
}

/** Replace detected label pixels with nearby map colors. */
function inpaintLabels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  mask: Uint8Array,
) {
  const filled = new Uint8Array(width * height);
  for (let i = 0; i < filled.length; i += 1) {
    if (!mask[i]) filled[i] = 1;
  }

  for (let pass = 0; pass < 20; pass += 1) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = y * width + x;
        if (filled[idx]) continue;

        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;

        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const nidx = ny * width + nx;
            if (!filled[nidx]) continue;
            const ni = nidx * 4;
            r += data[ni]!;
            g += data[ni + 1]!;
            b += data[ni + 2]!;
            count += 1;
          }
        }

        if (count === 0) continue;

        const i = idx * 4;
        data[i] = Math.round(r / count);
        data[i + 1] = Math.round(g / count);
        data[i + 2] = Math.round(b / count);
        filled[idx] = 1;
      }
    }
  }
}

function boostContrast(t: number, amount: number): number {
  return Math.min(1, Math.max(0, (t - 0.5) * amount + 0.5));
}

function paperNoise(x: number, y: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return (n - Math.floor(n)) * 2 - 1;
}

/** Cool gray paper map — matches site background. */
function toPaperMap(data: Uint8ClampedArray, width: number, height: number) {
  const paperR = 230;
  const paperG = 231;
  const paperB = 233;
  const inkR = 92;
  const inkG = 94;
  const inkB = 98;
  const shadowR = 58;
  const shadowG = 60;
  const shadowB = 64;
  const contrast = 1.12;
  const inkFloor = 0.05;
  const inkCeil = 0.78;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const boosted = boostContrast(lum, contrast);
      const inkAmount = inkFloor + (1 - boosted) * (inkCeil - inkFloor);
      const shadowMix = Math.max(0, (inkAmount - 0.42) / 0.4);
      const toneR = inkR + (shadowR - inkR) * shadowMix;
      const toneG = inkG + (shadowG - inkG) * shadowMix;
      const toneB = inkB + (shadowB - inkB) * shadowMix;
      const noise = paperNoise(x, y) * 5;

      data[i] = Math.min(
        255,
        Math.max(0, Math.round(paperR * (1 - inkAmount) + toneR * inkAmount + noise)),
      );
      data[i + 1] = Math.min(
        255,
        Math.max(0, Math.round(paperG * (1 - inkAmount) + toneG * inkAmount + noise * 0.9)),
      );
      data[i + 2] = Math.min(
        255,
        Math.max(0, Math.round(paperB * (1 - inkAmount) + toneB * inkAmount + noise * 0.75)),
      );
    }
  }
}

function stripLabelsFromTile(data: Uint8ClampedArray, width: number, height: number) {
  const labeled = new Uint8Array(width * height);

  for (let i = 0; i < data.length; i += 4) {
    const idx = i / 4;
    if (isMapLabelPixel(data[i]!, data[i + 1]!, data[i + 2]!)) {
      labeled[idx] = 1;
    }
  }

  const mask = dilateMask(labeled, width, height, 2);
  inpaintLabels(data, width, height, mask);
  toPaperMap(data, width, height);
}

type LabelFreeTileLayer = L.TileLayer;

const LabelFreeTileLayerClass = L.TileLayer.extend({
  options: {
    crossOrigin: true,
  },

  createTile(this: LabelFreeTileLayer, coords: L.Coords, done: L.DoneCallback) {
    const size = this.getTileSize();
    const canvas = document.createElement("canvas");
    canvas.width = size.x;
    canvas.height = size.y;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    if (!ctx) {
      done(new Error("Canvas unsupported"), canvas);
      return canvas;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        ctx.drawImage(img, 0, 0, size.x, size.y);
        const imageData = ctx.getImageData(0, 0, size.x, size.y);
        stripLabelsFromTile(imageData.data, size.x, size.y);
        ctx.putImageData(imageData, 0, 0);
        done(undefined, canvas);
      } catch (err) {
        done(err instanceof Error ? err : new Error("Tile processing failed"), canvas);
      }
    };
    img.onerror = () => {
      done(new Error("Tile load failed"), canvas);
    };
    img.src = this.getTileUrl(coords);
    return canvas;
  },
});

function DisableMapInteraction() {
  const map = useMap();

  useEffect(() => {
    map.dragging.disable();
    map.touchZoom.disable();
    map.doubleClickZoom.disable();
    map.scrollWheelZoom.disable();
    map.boxZoom.disable();
    map.keyboard.disable();

    const container = map.getContainer();
    const blockGesture = (event: Event) => {
      event.preventDefault();
    };

    container.addEventListener("touchmove", blockGesture, { passive: false });
    container.addEventListener("wheel", blockGesture, { passive: false });

    return () => {
      container.removeEventListener("touchmove", blockGesture);
      container.removeEventListener("wheel", blockGesture);
    };
  }, [map]);

  return null;
}

function InvalidateSize() {
  const map = useMap();
  useEffect(() => {
    const id = window.setTimeout(() => map.invalidateSize(), 80);
    const onResize = () => map.invalidateSize();
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("resize", onResize);
    };
  }, [map]);
  return null;
}

function LabelFreeTiles() {
  const map = useMap();

  useEffect(() => {
    const LayerCtor = LabelFreeTileLayerClass as unknown as new (
      tileUrl: string,
      options?: L.TileLayerOptions,
    ) => LabelFreeTileLayer;
    const layer = new LayerCtor(OSM_TILES, {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 16,
      minZoom: 12,
    });
    map.addLayer(layer);
    return () => {
      map.removeLayer(layer);
    };
  }, [map]);

  return null;
}

/** Eindhoven map backdrop — gray paper print, labels stripped. */
export function EindhovenMap() {
  return (
    <div className="eindhoven-map__frame">
      <MapContainer
        center={EINDHOVEN}
        zoom={13}
        minZoom={12}
        maxZoom={16}
        zoomControl={false}
        attributionControl={false}
        dragging={false}
        doubleClickZoom={false}
        scrollWheelZoom={false}
        boxZoom={false}
        keyboard={false}
        touchZoom={false}
        className="h-full w-full"
      >
        <DisableMapInteraction />
        <InvalidateSize />
        <LabelFreeTiles />
      </MapContainer>
    </div>
  );
}
