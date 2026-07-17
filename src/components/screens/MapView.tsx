"use client";

import "mapbox-gl/dist/mapbox-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Crew, Job, Settings } from "@/lib/types";
import { ageBucket, townLabel, typeLabel, ageDays } from "@/lib/jobs";
import { fmtDate } from "@/lib/format";
import { fetchDayRoute } from "@/lib/directions";
import { updatePin } from "@/app/actions";
import { useJobPanel } from "@/components/job-panel/JobPanelProvider";

const AGE_COLOR = {
  green: "#3CB35C",
  orange: "#E8871E",
  red: "#D64545",
} as const;
const BLUE = "#2F6FE4";
const ROUTE_COLOR = "#174f25"; // brand-dark green

const ROUTE_SOURCE = "day-route";
const ROUTE_LAYER = "day-route-line";

// Jobs that belong on the map: approved / scheduled / confirmed (with coords).
function mappableJobs(jobs: Job[]): Job[] {
  return jobs.filter(
    (j) =>
      j.lat != null &&
      j.lng != null &&
      (j.status === "approved" ||
        j.status === "scheduled" ||
        j.status === "confirmed"),
  );
}

/** Jobs scheduled/confirmed on a given day, in visit order, with coords. */
function orderedDayJobs(jobs: Job[], day: string): Job[] {
  return jobs
    .filter(
      (j) =>
        j.lat != null &&
        j.lng != null &&
        j.scheduled_date === day &&
        (j.status === "scheduled" || j.status === "confirmed"),
    )
    .sort((a, b) => {
      const sa = a.scheduled_slot ?? Number.MAX_SAFE_INTEGER;
      const sb = b.scheduled_slot ?? Number.MAX_SAFE_INTEGER;
      if (sa !== sb) return sa - sb;
      return (
        new Date(a.received_at).getTime() - new Date(b.received_at).getTime()
      );
    });
}

function pinFill(job: Job): string {
  if (job.status === "confirmed") return BLUE;
  return AGE_COLOR[ageBucket(job)];
}

function markerElement(job: Job, order: number | null, dim: boolean): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "mk";
  if (job.status === "scheduled" || job.status === "confirmed")
    el.classList.add("ring");
  if (dim) el.classList.add("dim");

  const body = document.createElement("div");
  body.className = "body";
  body.style.background = pinFill(job);
  el.appendChild(body);

  if (order != null) {
    const num = document.createElement("div");
    num.className = "num";
    num.textContent = String(order);
    el.appendChild(num);
  }

  if (job.priority_flag) {
    const star = document.createElement("div");
    star.className = "mstar";
    star.textContent = "★";
    el.appendChild(star);
  }
  return el;
}

function popupHtml(job: Job, order: number | null): string {
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
    );
  const lines = [
    `<b>${order != null ? `Stop ${order} · ` : ""}${esc(townLabel(job))}</b>`,
    `${esc(typeLabel(job.job_type))}${job.area_sqm != null ? ` · ${job.area_sqm} m²` : ""}`,
    `${esc(job.contractor ?? "—")} · ${esc(job.job_ref ?? "—")}`,
    `Waiting ${ageDays(job)} days`,
  ];
  if (job.job_type === "new_build") lines.push(`<i>New build</i>`);
  if (job.scheduled_date)
    lines.push(
      `${job.status === "confirmed" ? "Confirmed" : "Scheduled"}: ${fmtDate(job.scheduled_date)}`,
    );
  return `<div style="font-size:12.5px;line-height:1.5">${lines.join("<br>")}</div>`;
}

export function MapView({
  jobs,
  settings,
}: {
  jobs: Job[];
  settings: Settings;
  crews: Crew[];
}) {
  const { openJob } = useJobPanel();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("mapbox-gl").Map | null>(null);
  const markersRef = useRef<import("mapbox-gl").Marker[]>([]);
  const jobsRef = useRef<Job[]>(jobs);
  const openJobRef = useRef(openJob);

  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [routeInfo, setRouteInfo] = useState<{
    stops: number;
    distanceKm: number;
    durationMin: number;
  } | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const selectedDayRef = useRef<string | null>(selectedDay);

  jobsRef.current = jobs;
  openJobRef.current = openJob;
  selectedDayRef.current = selectedDay;

  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

  // Distinct scheduled/confirmed days that have at least one mappable job.
  const scheduledDays = useMemo(() => {
    const counts = new Map<string, number>();
    for (const j of jobs) {
      if (
        j.lat != null &&
        j.lng != null &&
        j.scheduled_date &&
        (j.status === "scheduled" || j.status === "confirmed")
      ) {
        counts.set(j.scheduled_date, (counts.get(j.scheduled_date) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([day, count]) => ({ day, count }))
      .sort((a, b) => a.day.localeCompare(b.day));
  }, [jobs]);

  // A selected day that no longer exists (e.g. after rescheduling) resets.
  useEffect(() => {
    if (selectedDay && !scheduledDays.some((d) => d.day === selectedDay)) {
      setSelectedDay(null);
    }
  }, [scheduledDays, selectedDay]);

  // Init the map once.
  useEffect(() => {
    if (!token || !containerRef.current || mapRef.current) return;
    let cancelled = false;

    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      if (cancelled || !containerRef.current) return;
      mapboxgl.accessToken = token;
      const map = new mapboxgl.Map({
        container: containerRef.current,
        style: "mapbox://styles/mapbox/streets-v12",
        center: [settings.base_lng, settings.base_lat],
        zoom: 7.2,
      });
      map.addControl(new mapboxgl.NavigationControl(), "top-right");
      mapRef.current = map;

      // Base pin at Birr.
      const baseEl = document.createElement("div");
      baseEl.className = "mk base";
      const baseBody = document.createElement("div");
      baseBody.className = "body";
      baseEl.appendChild(baseBody);
      new mapboxgl.Marker({ element: baseEl })
        .setLngLat([settings.base_lng, settings.base_lat])
        .setPopup(new mapboxgl.Popup({ offset: 16 }).setHTML("<b>BASE · BIRR</b>"))
        .addTo(map);

      map.on("load", () => {
        renderMarkers(mapboxgl, map);
        updateRoute(mapboxgl, map);
      });
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, settings.base_lat, settings.base_lng]);

  // Re-render markers whenever jobs or the selected day change.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      renderMarkers(mapboxgl, map);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs, selectedDay]);

  // Draw / clear the day route whenever jobs or the selected day change.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      updateRoute(mapboxgl, map);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs, selectedDay]);

  function renderMarkers(
    mapboxgl: typeof import("mapbox-gl").default,
    map: import("mapbox-gl").Map,
  ) {
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const day = selectedDayRef.current;
    const dayOrder = new Map<string, number>();
    if (day) {
      orderedDayJobs(jobsRef.current, day).forEach((j, i) =>
        dayOrder.set(j.id, i + 1),
      );
    }

    for (const job of mappableJobs(jobsRef.current)) {
      const order = dayOrder.get(job.id) ?? null;
      const dim = day != null && order == null;
      const el = markerElement(job, order, dim);
      const marker = new mapboxgl.Marker({ element: el, draggable: true })
        .setLngLat([job.lng as number, job.lat as number])
        .addTo(map);

      const popup = new mapboxgl.Popup({
        offset: 18,
        closeButton: false,
      }).setHTML(popupHtml(job, order));

      el.addEventListener("mouseenter", () => {
        popup.setLngLat([job.lng as number, job.lat as number]).addTo(map);
      });
      el.addEventListener("mouseleave", () => popup.remove());
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        popup.remove();
        openJobRef.current(job.id);
      });

      // Drag to correct the geocode.
      marker.on("dragend", () => {
        const { lng, lat } = marker.getLngLat();
        updatePin(job.id, lat, lng).catch(() => {});
      });

      markersRef.current.push(marker);
    }
  }

  function clearRoute(map: import("mapbox-gl").Map) {
    if (map.getLayer(ROUTE_LAYER)) map.removeLayer(ROUTE_LAYER);
    if (map.getSource(ROUTE_SOURCE)) map.removeSource(ROUTE_SOURCE);
  }

  async function updateRoute(
    mapboxgl: typeof import("mapbox-gl").default,
    map: import("mapbox-gl").Map,
  ) {
    if (!map.isStyleLoaded()) {
      map.once("load", () => updateRoute(mapboxgl, map));
      return;
    }

    const day = selectedDayRef.current;
    setRouteError(null);

    if (!day) {
      clearRoute(map);
      setRouteInfo(null);
      return;
    }

    const stops = orderedDayJobs(jobsRef.current, day);
    if (stops.length === 0) {
      clearRoute(map);
      setRouteInfo(null);
      return;
    }

    const base = { lng: settings.base_lng, lat: settings.base_lat };
    const waypoints = [
      base,
      ...stops.map((j) => ({ lng: j.lng as number, lat: j.lat as number })),
      base,
    ];

    const route = await fetchDayRoute(token, waypoints);
    // The day may have changed while we were fetching.
    if (selectedDayRef.current !== day) return;

    if (!route) {
      clearRoute(map);
      setRouteInfo(null);
      setRouteError("Couldn't load the driving route (showing stops only).");
      return;
    }

    const data = {
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "LineString" as const,
        coordinates: route.coordinates,
      },
    };

    const existing = map.getSource(ROUTE_SOURCE) as
      | import("mapbox-gl").GeoJSONSource
      | undefined;
    if (existing) {
      existing.setData(data);
    } else {
      map.addSource(ROUTE_SOURCE, { type: "geojson", data });
      map.addLayer({
        id: ROUTE_LAYER,
        type: "line",
        source: ROUTE_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ROUTE_COLOR,
          "line-width": 4,
          "line-opacity": 0.8,
        },
      });
    }

    setRouteInfo({
      stops: stops.length,
      distanceKm: route.distanceKm,
      durationMin: route.durationMin,
    });

    // Frame the whole route.
    const bounds = new mapboxgl.LngLatBounds();
    route.coordinates.forEach((c) => bounds.extend(c));
    map.fitBounds(bounds, { padding: 70, maxZoom: 12, duration: 700 });
  }

  if (!token) {
    return (
      <div className="map-wrap">
        <div className="empty">
          Add your <code>NEXT_PUBLIC_MAPBOX_TOKEN</code> to show the map. See{" "}
          <code>SETUP.md</code>.
        </div>
      </div>
    );
  }

  return (
    <div className="map-wrap">
      {scheduledDays.length > 0 && (
        <div className="day-bar">
          <span className="day-bar-label">Day route</span>
          <button
            className={`day-pill${selectedDay === null ? " active" : ""}`}
            onClick={() => setSelectedDay(null)}
          >
            All pins
          </button>
          {scheduledDays.map(({ day, count }) => (
            <button
              key={day}
              className={`day-pill${selectedDay === day ? " active" : ""}`}
              onClick={() => setSelectedDay(day)}
            >
              {fmtDate(day)} <span className="day-count">{count}</span>
            </button>
          ))}
        </div>
      )}

      <div id="mapbox" ref={containerRef} />

      {selectedDay && routeInfo && (
        <div className="route-summary">
          <b>{fmtDate(selectedDay)}</b> · {routeInfo.stops} stop
          {routeInfo.stops === 1 ? "" : "s"} · {routeInfo.durationMin} min
          driving · {routeInfo.distanceKm} km · round trip from Birr
        </div>
      )}
      {selectedDay && routeError && (
        <div className="route-summary warn">{routeError}</div>
      )}

      <div className="legend">
        <span className="item">
          <span className="sw" style={{ background: AGE_COLOR.green }} />&lt; 2
          wks
        </span>
        <span className="item">
          <span className="sw" style={{ background: AGE_COLOR.orange }} />2–6 wks
        </span>
        <span className="item">
          <span className="sw" style={{ background: AGE_COLOR.red }} />6 wks +
        </span>
        <span className="item">
          <span className="rg" /> scheduled
        </span>
        <span className="item">
          <span className="sw" style={{ background: BLUE }} /> confirmed
        </span>
        <span className="item">★ priority</span>
      </div>
      <p className="sub" style={{ marginTop: 8 }}>
        Tap a pin for the job. Drag a pin to correct where it sits. Pick a day
        above to draw that day&apos;s driving route.
      </p>
    </div>
  );
}
