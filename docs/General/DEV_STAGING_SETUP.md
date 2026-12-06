# Development & Staging Environment Setup

This guide explains how to run **CuriosAI** locally and how to set up an isolated **Staging** environment without touching production data or credentials.

## 1. Local Development (Isolated)

1. Copy templates if not already present:
   - Frontend: everything goes in the single root `.env` (git-ignored; there is no template file)
   - Edge Functions: `cp supabase/functions/.env.example supabase/functions/.env`
2. Start local Supabase (requires Docker):
   ```bash
   npm run dev:supabase
   ```
   Copy the local `API URL` (`http://127.0.0.1:54321`), `anon key`, and `service_role key` into `.env` and `supabase/functions/.env`.
3. Serve Edge Functions locally with isolated secrets:
   ```bash
   supabase functions serve --env-file supabase/functions/.env
   ```
4. Start Vite frontend (never mutates env files):
   ```bash
   npm run dev:vite
   ```
5. Validate env formatting without editing files:
   ```bash
   npm run env:check
   ```

> **Cost safety**: Keep `VITE_ENABLE_WAVESPEED_EDGE_CALLS=false`, `VERTEX_AI=OFF`, and `LTX_RUNPOD=OFF` in local/test environments. Automated tests (`npm test`) must never hit paid AI APIs.

## 2. Setting Up a Staging Environment (Manual Checklist)

Do **not** create or modify external cloud resources from automated agent sessions. To provision staging manually:

1. **Supabase Staging Project**:
   - Create a separate Supabase project (e.g. `curios-staging`).
   - Apply schema migrations via `supabase link --project-ref <staging-ref> && supabase db push`.
   - Set staging-only Edge Function secrets (`supabase secrets set ...`), keeping `ALLOWED_ORIGINS` scoped to your staging preview URL, Stripe **test** keys (`sk_test_...`, `whsec_...`), and `VERTEX_AI=OFF` / `LTX_RUNPOD=OFF` unless explicitly testing video pipelines.
2. **Netlify Staging / Branch Previews**:
   - Configure a `staging` branch or Deploy Previews in Netlify with staging-only `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_STRIPE_PUBLISHABLE_KEY=pk_test_...`.
   - Never add private API keys (`OPENAI_API_KEY`, `BRAVE_API_KEY`, `TAVILY_API_KEY`, `RAPIDAPI_KEY`, `APIFY_API_KEY`, `PEXELS_API_KEY`, `GOOGLE_AI_API_KEY`) as `VITE_*` variables in Netlify.
3. **Cloudflare / GCP (Optional Video Recorder)**:
   - Use a separate non-production GCP project or service account for staging tests; keep service account JSON files outside the Git repository.
