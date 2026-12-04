-- Durable hourly limits for the paid edge functions (fetch-openai, elevenlabs-tts, generate-movie-video).
-- Each isolate used to count in its own memory, so a cold start or a second isolate reset the count.
-- One row per (bucket, actor, fixed window); only the service role can touch it.

create table if not exists public.edge_rate_limits (
  bucket text not null,
  actor text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, actor, window_start)
);

alter table public.edge_rate_limits enable row level security;
-- No policies: anon and authenticated get nothing; the service role bypasses RLS.
revoke all on table public.edge_rate_limits from anon, authenticated;

create index if not exists edge_rate_limits_window_idx on public.edge_rate_limits (window_start);

-- Counts one hit and says whether it fits. A single upsert, so concurrent isolates cannot both take the last slot.
create or replace function public.consume_edge_rate_limit(
  p_bucket text,
  p_actor text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, remaining integer, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start timestamptz;
  v_hits integer;
begin
  if p_window_seconds is null or p_window_seconds < 1 or p_limit is null then
    raise exception 'invalid rate limit arguments';
  end if;

  v_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.edge_rate_limits as l (bucket, actor, window_start, hits)
  values (p_bucket, p_actor, v_start, 1)
  on conflict (bucket, actor, window_start) do update set hits = l.hits + 1
  returning l.hits into v_hits;

  -- Old windows are useless; sweep them now and then instead of on every call.
  if random() < 0.01 then
    delete from public.edge_rate_limits where window_start < now() - interval '2 days';
  end if;

  return query select
    v_hits <= p_limit,
    greatest(p_limit - v_hits, 0),
    greatest(1, ceil(extract(epoch from (v_start + make_interval(secs => p_window_seconds) - now())))::integer);
end;
$$;

revoke all on function public.consume_edge_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_edge_rate_limit(text, text, integer, integer) to service_role;
