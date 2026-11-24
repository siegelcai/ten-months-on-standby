// Supabase Edge Function: proxies AeroDataBox so the RapidAPI key stays server-side and is shared by all users.
// Deploy:  supabase functions deploy flight-lookup --no-verify-jwt
// Secret:  supabase secrets set RAPIDAPI_KEY=<your X-RapidAPI-Key>
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const key = Deno.env.get('RAPIDAPI_KEY');
  if (!key) return new Response('RAPIDAPI_KEY secret is not set', { status: 500, headers: cors });

  const q = new URL(req.url).searchParams;
  const number = (q.get('number') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const date = q.get('date') ?? '';
  if (!number || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return new Response('Expected ?number=AC856&date=YYYY-MM-DD', { status: 400, headers: cors });

  const upstream = await fetch(
    `https://aerodatabox.p.rapidapi.com/flights/number/${number}/${date}?withAircraftImage=false&withLocation=false&dateLocalRole=Departure`,
    { headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com' } },
  );
  return new Response(upstream.status === 204 ? null : await upstream.text(), {
    status: upstream.status,
    headers: { ...cors, 'Content-Type': upstream.headers.get('Content-Type') ?? 'application/json' },
  });
});
