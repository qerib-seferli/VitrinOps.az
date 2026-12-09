import { createClient } from "npm:@supabase/supabase-js@2.95.3";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const respond = (body: object, status: number) => Response.json(body, { status, headers });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid = { message: "Hesab və ya şifrə uyğun gəlmir." };
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return respond({ message: "Metod dəstəklənmir." }, 405);
  const input = await request.json().catch(() => null);
  if (!input || typeof input.device !== "string" || !uuid.test(input.device)
      || typeof input.employee !== "string" || !uuid.test(input.employee)
      || typeof input.device_secret !== "string" || !/^[a-f0-9]{64}$/.test(input.device_secret)
      || typeof input.password !== "string" || input.password.length < 1 || input.password.length > 1024) {
    return respond(invalid, 400);
  }
  const { device, device_secret, employee, password } = input;
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, clientOptions);
  const target = () => admin.rpc("kiosk_login_target", { device, device_secret, employee }).maybeSingle();
  const { data: member, error } = await target();
  if (error || !member?.email) return respond(invalid, 401);
  const faceStatus = () => admin.rpc("kiosk_face_status", { device, device_secret, employee });
  const status = await faceStatus();
  if (status.error || !status.data || status.data.enabled) return respond(invalid, 401);
  const auth = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, clientOptions);
  const { data, error: loginError } = await auth.auth.signInWithPassword({ email: member.email, password });
  if (loginError || !data.session || data.user?.id !== member.user_id) {
    return respond(invalid, loginError?.status === 429 ? 429 : 401);
  }
  const current = await target();
  const currentStatus = await faceStatus();
  if (current.error || current.data?.user_id !== member.user_id || currentStatus.error ||
      !currentStatus.data || currentStatus.data.enabled) {
    await auth.auth.signOut({ scope: "local" });
    return respond(invalid, 401);
  }
  return respond({ access_token: data.session.access_token, refresh_token: data.session.refresh_token }, 200);
});
