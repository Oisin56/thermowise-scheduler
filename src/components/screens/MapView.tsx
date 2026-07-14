"use client";

import "mapbox-gl/dist/mapbox-gl.css";
import { useEffect, useRef } from "react";
import type { Crew, Job, Settings } from "@/lib/types";
import { ageBucket, townLabel, typeLabel, ageDays } from "@/lib/jobs";
import { fmtDate } from "@/lib/format";
import { updatePin } from "@/app/actions";
import { useJobPanel } from "@/components/job-panel/JobPanelProvider";

const AGE_COLOR = {
  green: "#3CB35C",
  orange: "#E8871E",
  red: "#D64545",
} as const;
const BLUE = "#2F6FE4";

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

function pinFill(job: Job): string {
  if (job.status === "confirmed") return BLUE;
  return AGE_COLOR[ageBucket(job)];
}

function markerElement(job: Job): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "mk";
  if (job.status === "scheduled" || job.status === "confirmed")
    el.classList.add("ring");

  const body = document.createElement("div");
  body.className = "body";
  body.style.background = pinFill(job);
  el.appendChild(body);

  if (job.priority_flag) {
    const star = document.createElement("div");
    star.className = "mstar";
    star.textContent = "★";
    el.appendChild(star);
  }
  return el;
}

function popupHtml(job: Job): string {
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
    );
  const lines = [
    `<b>${esc(townLabel(job))}</b>`,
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

  jobsRef.current = jobs;
  openJobRef.current = openJob;

  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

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

      map.on("load", () => renderMarkers(mapboxgl, map));
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, settings.base_lat, settings.base_lng]);

  // Re-render markers whenever jobs change.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      renderMarkers(mapboxgl, map);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);

  function renderMarkers(
    mapboxgl: typeof import("mapbox-gl").default,
    map: import("mapbox-gl").Map,
  ) {
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    for (const job of mappableJobs(jobsRef.current)) {
      const el = markerElement(job);
      const marker = new mapboxgl.Marker({ element: el, draggable: true })
        .setLngLat([job.lng as number, job.lat as number])
        .addTo(map);

      const popup = new mapboxgl.Popup({
        offset: 18,
        closeButton: false,
      }).setHTML(popupHtml(job));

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
      <div id="mapbox" ref={containerRef} />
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
        Tap a pin for the job. Drag a pin to correct where it sits.
      </p>
    </div>
  );
}
