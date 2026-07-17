import { supabaseConfigured, missingSupabaseKeys } from "@/lib/env";
import { getCrews, getPlannerRules, getSettings } from "@/lib/data";
import { MissingKeysNotice } from "@/components/MissingKeysNotice";
import { addCrew, updateSettings } from "@/app/actions";
import { SaveButton } from "@/components/SaveButton";
import { PlannerRules } from "@/components/settings/PlannerRules";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  if (!supabaseConfigured()) {
    return (
      <>
        <h2>Settings</h2>
        <MissingKeysNotice missing={missingSupabaseKeys()} />
      </>
    );
  }

  const [settings, crews, plannerRules] = await Promise.all([
    getSettings(),
    getCrews(),
    getPlannerRules(),
  ]);
  const activeCrews = crews.filter((c) => c.active);

  return (
    <>
      <h2>Settings</h2>
      <p className="sub">
        These rates drive the automatic hour estimates. They&apos;re
        placeholders — tune them to your real figures.
      </p>

      <div className="card" style={{ marginBottom: 18 }}>
        <form action={updateSettings}>
          <div className="section-title">Rates &amp; capacity</div>

          <label className="field" htmlFor="day_capacity_hours">
            Working hours per day
          </label>
          <input
            id="day_capacity_hours"
            name="day_capacity_hours"
            type="number"
            step="any"
            defaultValue={settings.day_capacity_hours}
          />

          <label className="field" htmlFor="rate_attic_sqm_per_hr">
            Attic — m² per hour
          </label>
          <input
            id="rate_attic_sqm_per_hr"
            name="rate_attic_sqm_per_hr"
            type="number"
            step="any"
            defaultValue={settings.rate_attic_sqm_per_hr}
          />

          <label className="field" htmlFor="rate_walls_sqm_per_hr">
            Walls — m² per hour
          </label>
          <input
            id="rate_walls_sqm_per_hr"
            name="rate_walls_sqm_per_hr"
            type="number"
            step="any"
            defaultValue={settings.rate_walls_sqm_per_hr}
          />

          <label className="field" htmlFor="setup_mins_attic">
            Attic — setup minutes
          </label>
          <input
            id="setup_mins_attic"
            name="setup_mins_attic"
            type="number"
            defaultValue={settings.setup_mins_attic}
          />

          <label className="field" htmlFor="setup_mins_walls">
            Walls — setup minutes
          </label>
          <input
            id="setup_mins_walls"
            name="setup_mins_walls"
            type="number"
            defaultValue={settings.setup_mins_walls}
          />

          <div className="section-title">Base location (Birr by default)</div>
          <label className="field" htmlFor="base_lat">
            Base latitude
          </label>
          <input
            id="base_lat"
            name="base_lat"
            type="number"
            step="any"
            defaultValue={settings.base_lat}
          />
          <label className="field" htmlFor="base_lng">
            Base longitude
          </label>
          <input
            id="base_lng"
            name="base_lng"
            type="number"
            step="any"
            defaultValue={settings.base_lng}
          />

          <div style={{ marginTop: 16 }}>
            <SaveButton label="Save settings" />
          </div>
        </form>
      </div>

      <PlannerRules rules={plannerRules} />

      <div className="card">
        <div className="section-title">Crews</div>
        <p className="sub" style={{ marginBottom: 10 }}>
          v1 runs with a single crew. Adding a second active crew unlocks the
          multi-crew planning UI.
        </p>
        <ul style={{ margin: "0 0 14px 18px" }}>
          {activeCrews.map((c) => (
            <li key={c.id}>
              {c.name}
              {c.can_pump_walls ? " · can pump walls" : " · attic only"}
            </li>
          ))}
        </ul>

        <form action={addCrew}>
          <label className="field" htmlFor="crew_name">
            Add a crew
          </label>
          <input id="crew_name" name="name" placeholder="Crew 2" />
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginTop: 10,
              fontSize: 14,
            }}
          >
            <input
              type="checkbox"
              name="can_pump_walls"
              defaultChecked
              style={{ width: "auto" }}
            />
            Can pump cavity walls
          </label>
          <div style={{ marginTop: 12 }}>
            <SaveButton label="Add crew" />
          </div>
        </form>
      </div>
    </>
  );
}
