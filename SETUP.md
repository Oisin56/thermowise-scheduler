# ThermoWise Scheduler — Setup Guide

This guide is written for a **non-developer**. Follow it top to bottom and the
app will be live. It takes about 30–40 minutes. You'll need a computer, a web
browser, and a debit/credit card for the free service sign-ups (they won't
charge you at these volumes, but some ask for a card).

You'll set up four things and then deploy:

1. Supabase (the database + login)
2. A login user (your email + password)
3. A Mapbox token (the map)
4. An Anthropic key (the AI that reads emails)
5. Deploy to Vercel (puts it on the internet)

Keep a plain text file open to paste each key into as you go. You'll need them
all at the end.

---

## 0. Get the code onto your computer (one-time)

If a developer already handed you this folder, skip to step 1. Otherwise, in the
project folder run these two commands in a Terminal:

```bash
npm install
npm run dev
```

Then open <http://localhost:3000>. Until you add your keys you'll see friendly
"add your keys" notices — that's expected. Press `Ctrl + C` in the Terminal to
stop it when you're done testing.

---

## 1. Create the Supabase project (EU region)

Supabase is the free database and login system.

1. Go to <https://supabase.com> and click **Start your project** → sign in with
   GitHub or email.
2. Click **New project**.
3. Fill in:
   - **Name:** `thermowise-scheduler`
   - **Database Password:** click **Generate a password**, then copy it and
     paste it into your notes file (label it "DB password" — you rarely need it,
     but keep it safe).
   - **Region:** choose an **EU** region — **West EU (Ireland)** is ideal.
4. Click **Create new project** and wait ~2 minutes while it sets up.

### Copy your Supabase keys

1. In the left sidebar click the **gear icon (Project Settings)** → **API**.
2. Copy these three values into your notes file:
   - **Project URL** → this is `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public** key → this is `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role** key (click "Reveal") → this is `SUPABASE_SERVICE_ROLE_KEY`
     ⚠️ Treat the service_role key like a master password — never share it.

---

## 2. Run the database migration (SQL Editor)

This creates the tables the app needs.

1. In the Supabase sidebar, click **SQL Editor**.
2. Click **New query**.
3. On your computer, open the file `supabase/migrations/001_init.sql` from this
   project, select **all** of its text, and copy it.
4. Paste it into the SQL Editor box.
5. Click **Run** (bottom right). You should see **Success. No rows returned**.
6. Now run the next migration the same way: **New query**, open
   `supabase/migrations/002_multihouse.sql`, copy all of it, paste, **Run**.
   (Always run any new `supabase/migrations/*.sql` files in number order.)

That's it — the tables, a default settings row, and "Crew 1" now exist.

> **Already set up from before?** Just run the new file
> `supabase/migrations/002_multihouse.sql` (step 6) — it adds the multi-house
> columns without disturbing your existing data.

> If you ever need to change the database structure, don't edit it by hand in
> the dashboard — a developer adds a new file in `supabase/migrations/` instead.

---

## 3. Create your login user

The app has a single login (no public sign-up).

1. In the Supabase sidebar, click **Authentication** → **Users**.
2. Click **Add user** → **Create new user**.
3. Enter the **email** and a strong **password** you want to log in with.
4. Tick **Auto Confirm User** (so you don't need to click a confirmation email).
5. Click **Create user**.

Those are the email and password you'll type on the app's login screen.

---

## 4. Get a Mapbox token (the map)

1. Go to <https://account.mapbox.com/auth/signup/> and create a free account.
2. After signing in you land on your account page. Find the **Default public
   token** (starts with `pk.`).
3. Copy it into your notes file → this is `NEXT_PUBLIC_MAPBOX_TOKEN`.

That single token powers both the map and the address-to-pin geocoding.

---

## 5. Get an Anthropic API key (the AI email reader)

1. Go to <https://console.anthropic.com> and sign up / log in.
2. Add a small amount of credit under **Billing** (a few euro lasts a long time
   at this usage).
3. Go to **API Keys** → **Create Key**, give it a name like `thermowise`.
4. Copy the key (starts with `sk-ant-`) into your notes file → this is
   `ANTHROPIC_API_KEY`.
   ⚠️ You can only see it once — copy it now.

---

## 6. Try it locally (optional but recommended)

1. In the project folder, make a copy of `.env.example` and name the copy
   `.env.local`.
2. Open `.env.local` and paste each value in after the `=` sign (no spaces, no
   quotes). Leave `POSTMARK_WEBHOOK_SECRET` blank for now.
3. Save the file, then run `npm run dev` and open <http://localhost:3000>.
4. Log in with the email/password from step 3. You should see the app.
5. Go to **Inbox**, click **"EnergyFirst job"** under "Try a sample", then
   **Extract job** → a draft appears on the right → **Approve job**. It should
   now show on **Jobs** and, once geocoded, on the **Map**.

---

## 7. Deploy to Vercel (put it online)

Vercel hosts the app for free.

1. Push this project to a **GitHub** repository (ask a developer if unsure, or
   use GitHub Desktop). Do **not** commit your `.env.local` — it's already
   ignored.
2. Go to <https://vercel.com> and sign in with GitHub.
3. Click **Add New… → Project**, find your repo, click **Import**.
4. Check that **Framework Preset** shows **Next.js** (it should auto-detect; the
   included `vercel.json` also forces it). Leave **Root Directory** as the repo
   root and don't touch the Build/Output settings — Next.js handles those.
5. Before clicking Deploy, expand **Environment Variables** and add each of
   these (name on the left, your value on the right):

   | Name | Value |
   |------|-------|
   | `NEXT_PUBLIC_SUPABASE_URL` | your Supabase Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | your Supabase anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | your Supabase service_role key | -
   | `ANTHROPIC_API_KEY` | your Anthropic key |
   | `NEXT_PUBLIC_MAPBOX_TOKEN` | your Mapbox token |

   (You can leave `POSTMARK_WEBHOOK_SECRET` out until a later stage.)

6. Click **Deploy** and wait ~2 minutes.
7. Click the link Vercel gives you (e.g. `thermowise-scheduler.vercel.app`) and
   log in. You're live

> If you change an environment variable later, go to the Vercel project →
> **Settings → Environment Variables**, edit it, then **Redeploy**.

---

## Troubleshooting

- **"Add your keys" notice won't go away** → a key is missing or misspelled in
  `.env.local` (locally) or in Vercel's Environment Variables (online). Names
  must match exactly. After changing them, restart `npm run dev` locally or
  redeploy on Vercel.
- **Can't log in** → make sure you created the user in Supabase (step 3) and
  ticked "Auto Confirm User".
- **Map is blank** → check `NEXT_PUBLIC_MAPBOX_TOKEN` is set and starts with
  `pk.`.
- **"The AI key isn't set"** in the Inbox → add `ANTHROPIC_API_KEY`. You can
  still add jobs by hand with the "Add job by hand" form in the meantime.
- **A job approved but has no map pin** → the address couldn't be found
  automatically. Open the job, and once it's on the map you can drag its pin to
  the right spot (the correction is saved).
- **Vercel error: "No Output Directory named 'public' found"** → Vercel isn't
  using the Next.js preset. In the Vercel project go to **Settings → Build &
  Deployment → Framework Settings**, set **Framework Preset** to **Next.js**,
  make sure the **Output Directory** override is turned OFF (Next.js uses
  `.next` automatically), then **Redeploy**. The included `vercel.json` should
  make this automatic, so also confirm your latest code (with `vercel.json`) was
  pushed to GitHub.
