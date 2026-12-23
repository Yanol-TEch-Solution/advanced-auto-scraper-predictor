"use client";

import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactGlobe, { type GlobeMethods } from "react-globe.gl";
import { SERIES, tip } from "@/components/charts/style";
import { COUNTRIES } from "@/lib/countries";
import { fmtUsd } from "@/lib/format";
import type { CountryFlow } from "@/lib/types";

const ADDIS_ABABA = { lat: 9.0, lng: 38.75 };
const MAX_ARCS = 40;

interface Arc extends CountryFlow {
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
      This browser cannot draw 3D graphics right now. The table view shows the same figures.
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

/** Loaded only in the browser (see SupplyGlobe): WebGL does not exist on the server. */
export default function Globe({ flows, height }: { flows: CountryFlow[]; height: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const [width, setWidth] = useState(0);
  const [isReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [hasWebGl] = useState(canUseWebGl);
  const rendererRef = useRef<ReturnType<GlobeMethods["renderer"]> | null>(null);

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
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const arcs = useMemo<Arc[]>(() => {
    const largest = Math.max(1, ...flows.map((flow) => flow.amountUsd));
    return flows
      .filter((flow) => COUNTRIES[flow.countryCode] && flow.countryCode !== "ET")
      .slice(0, MAX_ARCS)
      .map((flow) => {
        const [, startLat, startLng] = COUNTRIES[flow.countryCode];
        return { ...flow, startLat, startLng, stroke: 0.2 + 1.3 * Math.sqrt(flow.amountUsd / largest) };
      });
  }, [flows]);

  const onReady = () => {
    const globe = globeRef.current;
    if (!globe) return;
    rendererRef.current = globe.renderer();
    globe.pointOfView({ ...ADDIS_ABABA, altitude: 2.1 });
    const controls = globe.controls();
    controls.autoRotate = !isReduced;
    controls.autoRotateSpeed = 0.6;
    controls.enableZoom = false; // the wheel keeps scrolling the page
  };

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label="Globe with supply arcs from manufacturer countries to Ethiopia"
      style={{ height }}
      className="overflow-hidden rounded-lg bg-[#0b1220]"
    >
      {!hasWebGl ? (
        <NoWebGl />
      ) : (
        width > 0 && (
          <GlobeBoundary>
            <ReactGlobe
              ref={globeRef}
              width={width}
              height={height}
              backgroundColor="rgba(0,0,0,0)"
              globeImageUrl="/textures/earth-day.jpg"
              atmosphereColor="#9dc8f7"
              onGlobeReady={onReady}
              arcsData={arcs}
              arcEndLat={ADDIS_ABABA.lat}
              arcEndLng={ADDIS_ABABA.lng}
              arcColor={() => ["rgba(255,255,255,0.85)", SERIES[1]]}
              arcStroke="stroke"
              arcAltitudeAutoScale={0.45}
              arcDashLength={isReduced ? 1 : 0.45}
              arcDashGap={isReduced ? 0 : 0.15}
              arcDashAnimateTime={isReduced ? 0 : 2600}
              arcLabel={(arc) => {
                const { countryName, amountUsd, brokerAmountUsd } = arc as Arc;
                return `<div style="background:#fff;color:#191919;padding:8px 10px;border-radius:6px;font-size:12px">${tip(
                  `${countryName} → Ethiopia`,
                  [
                    ["Value", fmtUsd(amountUsd)],
                    ["Through brokers", fmtUsd(brokerAmountUsd)],
                  ]
                )}</div>`;
              }}
              pointsData={[ADDIS_ABABA]}
              pointColor={() => SERIES[1]}
              pointAltitude={0.01}
              pointRadius={0.7}
              pointLabel={() => ""}
            />
          </GlobeBoundary>
        )
      )}
    </div>
  );
}
