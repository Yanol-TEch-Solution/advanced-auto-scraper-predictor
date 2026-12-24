"use client";

import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactGlobe, { type GlobeMethods } from "react-globe.gl";
import { SERIES, tip } from "@/components/charts/style";
import { COUNTRIES } from "@/lib/countries";
import { fmtUsd } from "@/lib/format";
import type { CountryFlow } from "@/lib/types";

const ADDIS_ABABA = { lat: 9.0, lng: 38.75 };
/** Tube width in degrees. Even the smallest route stays wide enough to point at. */
const MIN_STROKE = 1.1;
const MAX_STROKE = 3.4;
/** How many of the largest countries have their name on the globe. */
const LABELLED = 12;
/** Milliseconds a pulse needs from the country to Ethiopia. */
const PULSE_MS = 12_000;

interface Arc {
  flow: CountryFlow;
  /** Each route is a still tube that never disappears, with a slow pulse moving over it. */
  isPulse: boolean;
  startLat: number;
  startLng: number;
  stroke: number;
}

/** A context can be created and still be lost at once, when the graphics driver has no resources left. */
function canUseWebGl(): boolean {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return false;
  const isUsable = !gl.isContextLost();
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return isUsable;
}

function NoWebGl() {
  return (
    <p className="p-6 text-sm text-white">
      This browser cannot draw 3D graphics right now. The list and the table view show the same figures.
    </p>
  );
}

/** Keeps the rest of the page working when three.js fails to start. */
class GlobeBoundary extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  render() {
    return this.state.hasFailed ? <NoWebGl /> : this.props.children;
  }
}

function countryLabel(item: object): HTMLElement {
  const element = document.createElement("div");
  const text = document.createElement("div");
  text.textContent = (item as Arc).flow.countryName;
  text.style.cssText =
    "transform:translateY(-18px);color:#fff;font-size:14px;font-weight:800;white-space:nowrap;text-shadow:0 0 4px #000,0 1px 2px #000";
  element.style.pointerEvents = "none"; // the route below it takes the click
  element.append(text);
  return element;
}

/** Spreads the pulses out, so they do not all arrive together. */
const pulseOffset = (code: string) => ((code.charCodeAt(0) * 7 + code.charCodeAt(1) * 13) % 10) / 10;

/** Fills its parent. Loaded only in the browser (see GlobeExplorer): WebGL does not exist on the server. */
export default function Globe({
  flows,
  selected,
  hovered,
  isMoving,
  offsetX,
  onSelect,
  onHover,
}: {
  flows: CountryFlow[];
  selected: string | null;
  hovered: string | null;
  isMoving: boolean;
  /** Moves the globe sideways, away from the list that lies over it. */
  offsetX: number;
  onSelect: (countryCode: string | null) => void;
  onHover: (countryCode: string | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [isReady, setIsReady] = useState(false);
  const [isPointerOver, setIsPointerOver] = useState(false);
  const [hasWebGl] = useState(canUseWebGl);
  const rendererRef = useRef<ReturnType<GlobeMethods["renderer"]> | null>(null);
  const active = hovered ?? selected;

  // The library frees its geometry but not the WebGL context, and browsers allow only a few of those.
  useEffect(
    () => () => {
      rendererRef.current?.forceContextLoss();
      rendererRef.current = null;
    },
    []
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([{ contentRect }]) =>
      setSize({ width: contentRect.width, height: contentRect.height })
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const arcs = useMemo<Arc[]>(() => {
    const largest = Math.max(1, ...flows.map((flow) => flow.amountUsd));
    return flows
      .filter((flow) => COUNTRIES[flow.countryCode] && flow.countryCode !== "ET")
      .flatMap((flow) => {
        const [, startLat, startLng] = COUNTRIES[flow.countryCode];
        const stroke = MIN_STROKE + (MAX_STROKE - MIN_STROKE) * Math.sqrt(flow.amountUsd / largest);
        return [
          { flow, isPulse: false, startLat, startLng, stroke },
          { flow, isPulse: true, startLat, startLng, stroke: stroke * 1.12 },
        ];
      });
  }, [flows]);
  const origins = useMemo(() => arcs.filter((arc) => !arc.isPulse), [arcs]);
  const labelled = useMemo(() => origins.slice(0, LABELLED), [origins]);

  // The globe turns slowly. It stands still under the pointer, so a route does not move away from a click.
  useEffect(() => {
    const controls = globeRef.current?.controls();
    if (!isReady || !controls) return;
    controls.autoRotate = isMoving && !active && !isPointerOver;
    controls.autoRotateSpeed = 0.2;
  }, [active, isMoving, isPointerOver, isReady]);

  useEffect(() => {
    const country = selected && COUNTRIES[selected];
    if (!isReady || !country) return;
    const [, lat, lng] = country;
    // Between the country and Ethiopia, the short way round
    const gap = ((lng - ADDIS_ABABA.lng + 540) % 360) - 180;
    globeRef.current?.pointOfView(
      { lat: (lat + ADDIS_ABABA.lat) / 2, lng: ADDIS_ABABA.lng + gap / 2, altitude: 1.5 + Math.abs(gap) / 180 },
      1400
    );
  }, [isReady, selected]);

  const onReady = () => {
    const globe = globeRef.current;
    if (!globe) return;
    rendererRef.current = globe.renderer();
    globe.pointOfView({ ...ADDIS_ABABA, lat: 18, altitude: 1.75 });
    const controls = globe.controls();
    controls.minDistance = 130;
    controls.maxDistance = 500;
    setIsReady(true);
  };

  const arcColor = (item: object) => {
    const { flow, isPulse } = item as Arc;
    if (active === flow.countryCode) return isPulse ? "#ffffff" : "#ffc928";
    // Only a click dims the other routes: repainting all of them for every pointer move is slow.
    if (selected) return isPulse ? "rgba(255,255,255,0.05)" : "rgba(244,114,48,0.14)";
    return isPulse ? "#ffffff" : "rgba(244,114,48,0.75)";
  };
  const label = (item: object) => {
    const { countryName, amountUsd, brokerAmountUsd } = (item as Arc).flow;
    return `<div style="background:#fff;color:#191919;padding:10px 14px;border-radius:8px;font-size:15px;font-weight:700">${tip(
      `${countryName} → Ethiopia`,
      [
        ["Value", fmtUsd(amountUsd)],
        ["Through brokers", fmtUsd(brokerAmountUsd)],
      ]
    )}<div style="margin-top:6px;font-size:13px">Click for details</div></div>`;
  };
  const hover = (item: object | null) => onHover(item ? (item as Arc).flow.countryCode : null);
  const select = (item: object) => onSelect((item as Arc).flow.countryCode);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label="Globe with supply routes from manufacturer countries to Ethiopia"
      className="absolute inset-0"
      onPointerEnter={() => setIsPointerOver(true)}
      onPointerLeave={() => setIsPointerOver(false)}
    >
      {!hasWebGl ? (
        <NoWebGl />
      ) : (
        size.width > 0 &&
        size.height > 0 && (
          <GlobeBoundary>
            <ReactGlobe
              ref={globeRef}
              width={size.width}
              height={size.height}
              globeOffset={[size.width > 1000 ? offsetX : 0, 0]}
              backgroundColor="rgba(0,0,0,0)"
              globeImageUrl="/textures/earth-day.jpg"
              atmosphereColor="#9dc8f7"
              onGlobeReady={onReady}
              onGlobeClick={() => onSelect(null)}
              arcsData={arcs}
              arcEndLat={ADDIS_ABABA.lat}
              arcEndLng={ADDIS_ABABA.lng}
              arcColor={arcColor}
              arcStroke={(item: object) => {
                const { flow, stroke } = item as Arc;
                return flow.countryCode === active ? Math.max(1.8, stroke * 1.25) : stroke;
              }}
              arcAltitudeAutoScale={0.42}
              arcCircularResolution={8}
              arcDashLength={(item: object) => ((item as Arc).isPulse ? 0.12 : 1)}
              arcDashGap={(item: object) => ((item as Arc).isPulse ? 0.88 : 0)}
              arcDashInitialGap={(item: object) =>
                (item as Arc).isPulse ? pulseOffset((item as Arc).flow.countryCode) : 0
              }
              arcDashAnimateTime={(item: object) => ((item as Arc).isPulse && isMoving ? PULSE_MS : 0)}
              arcsTransitionDuration={0}
              arcLabel={label}
              onArcHover={hover}
              onArcClick={select}
              pointsData={origins}
              pointLat="startLat"
              pointLng="startLng"
              pointColor={(item: object) => ((item as Arc).flow.countryCode === active ? "#ffc928" : "#ffffff")}
              pointAltitude={0.004}
              pointRadius={0.9}
              pointsTransitionDuration={0}
              pointLabel={label}
              onPointHover={hover}
              onPointClick={select}
              htmlElementsData={labelled}
              htmlLat="startLat"
              htmlLng="startLng"
              htmlAltitude={0.01}
              htmlElement={countryLabel}
              ringsData={isMoving ? [ADDIS_ABABA] : []}
              ringColor={() => SERIES[1]}
              ringMaxRadius={5}
              ringPropagationSpeed={0.8}
              ringRepeatPeriod={3200}
            />
          </GlobeBoundary>
        )
      )}
    </div>
  );
}
