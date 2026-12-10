import { createClient } from "npm:@supabase/supabase-js@2.95.3";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const respond = (body: object, status = 200) => Response.json(body, { status, headers });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid = { message: "Planşetin bağlantısı etibarsızdır." };
const options = { auth: { persistSession: false, autoRefreshToken: false } };

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return respond({ message: "Yalnız POST dəstəklənir." }, 405);

  const input = await request.json().catch(() => null);
  const device = input?.device;
  const deviceSecret = input?.device_secret;
  const employees = input?.employees;
  if (typeof device !== "string" || !uuid.test(device) ||
      typeof deviceSecret !== "string" || !/^[0-9a-f]{64}$/.test(deviceSecret) ||
      !Array.isArray(employees) || employees.length < 1 || employees.length > 10 ||
      !employees.every(id => typeof id === "string" && uuid.test(id))) {
    return respond(invalid, 400);
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const publicKey = (Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY"))!;
  try {
    const tablet = createClient(url, publicKey, options);
    // Use the same anonymous RPC and device verification as the name picker.
    const { data: roster, error: rosterError } = await tablet.rpc("kiosk_roster", {
      device, device_secret: deviceSecret,
    });
    if (rosterError || !Array.isArray(roster)) return respond(invalid, 401);
    const allowed = new Set(roster.map(worker => worker.member_id));
    const ids = [...new Set(employees)].filter(id => allowed.has(id));
    if (!ids.length) return respond({ avatars: {} });

    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options);
    const { data: members, error: memberError } = await admin.from("members")
      .select("id,avatar_path").in("id", ids)
      .eq("active", true).is("archived_at", null).not("avatar_path", "is", null);
    if (memberError) {
      console.warn("kiosk-avatars member query", memberError.code);
      return respond({ message: "Profil şəkilləri yüklənmədi." }, 503);
    }
    const bucket = admin.storage.from("vo-avatars");
    const avatars: Record<string, string> = {};
    await Promise.all(members.map(async member => {
      try {
        const { data: image, error } = await bucket.download(member.avatar_path);
        if (error || !image || image.size < 3 || image.size > 100000) {
          console.warn("kiosk-avatars download", error?.name ?? "invalid_image_size");
          return;
        }
        const bytes = new Uint8Array(await image.arrayBuffer());
        if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) return;
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 8192) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
        }
        avatars[member.id] = btoa(binary);
      } catch {
        console.warn("kiosk-avatars image read failed");
      }
    }));
    return respond({ avatars });
  } catch (error) {
    console.warn("kiosk-avatars request failed", error instanceof Error ? error.name : "unknown");
    return respond({ message: "Profil şəkilləri yüklənmədi." }, 503);
  }
});
