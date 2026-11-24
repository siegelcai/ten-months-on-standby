/**
 * Shared, build-time configuration — the same for every user, so nobody has to paste keys on their device.
 * Values come from `.env` (committed; both are public by design) and can be overridden in `.env.local`.
 * The AeroDataBox key is NOT here: it is a secret, held by the `flight-lookup` Supabase Edge Function.
 */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
export const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
export const cloudConfigured = () => !!SUPABASE_URL && !!SUPABASE_PUBLISHABLE_KEY;
