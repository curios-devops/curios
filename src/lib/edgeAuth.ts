// Edge functions tell signed-in people from guests by this bearer: the session JWT when someone is signed in,
// the public anon key otherwise. Sending the anon key for everyone put every signed-in person into their
// network's shared guest quota.
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';

export async function edgeBearerToken(): Promise<string> {
  try {
    // Loaded lazily: the client throws at import when Supabase env is missing (tests, scripts).
    const { supabase } = await import('./supabase');
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || anonKey;
  } catch {
    return anonKey;
  }
}
