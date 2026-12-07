import { createClient } from "npm:@supabase/supabase-js@2.95.3";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (message: string, status: number) => Response.json({ message }, { status, headers });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return reply("Metod dəstəklənmir", 405);
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply("Daxil olun", 401);
  const url = Deno.env.get("SUPABASE_URL")!;
  const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: current } = await caller.auth.getUser(authorization.slice(7));
  if (!current.user) return reply("Sessiya etibarsızdır", 401);
  const body = await request.json().catch(() => null);
  if (body?.operation === "reset_password" || body?.operation === "change_email") {
    const { data: target, error: accessError } = await caller.rpc("managed_auth_account", { member: body.member });
    if (accessError || !target) return reply("Bu hesabı dəyişmək icazəniz yoxdur", 403);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    if (body.operation === "reset_password") {
      if (typeof body.password !== "string" || body.password.length < 12 || new TextEncoder().encode(body.password).length > 72)
        return reply("Müvəqqəti şifrə ən azı 12 simvol olmalıdır", 400);
      const { error } = await admin.auth.admin.updateUserById(target, {
        password: body.password, app_metadata: { vo_password_reset: crypto.randomUUID() },
      });
      return error ? reply("Şifrə dəyişdirilmədi", 422) : reply("Müvəqqəti şifrə təyin edildi", 200);
    }
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      return reply("Düzgün e-poçt ünvanı daxil edin", 400);
    const { error } = await admin.auth.admin.updateUserById(target, { email, email_confirm: true });
    if (error) {
      console.error("Authentication email update failed", error.code);
      return reply("E-poçt dəyişdirilmədi. Ünvanı yoxlayın.", 422);
    }
    const verified = await admin.auth.admin.getUserById(target);
    if (verified.error || verified.data.user?.email?.toLowerCase() !== email)
      return reply("Auth-da yeni e-poçt təsdiqlənmədi. Yenidən yoxlayın.", 502);
    return reply("E-poçt Supabase Auth-da dəyişdirildi", 200);
  }
  if (!body || typeof body.email !== "string" || typeof body.full_name !== "string"
      || !body.full_name.trim() || body.full_name.trim().length > 120 || typeof body.password !== "string"
      || body.password.length < 12 || body.password.length > 72) return reply("Hesab məlumatlarını yoxlayın", 400);

  const { data: allowed, error: scopeError } = await caller.rpc("can_provision", {
    c: body.company_id, b: body.branch_id || null, role_name: body.access_role,
  });
  if (scopeError || !allowed) return reply("Bu hesabı yaratmaq icazəniz yoxdur", 403);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.createUser({
    email: body.email.trim(), password: body.password, email_confirm: true,
  });
  if (error || !data.user) return reply("Hesab açılmadı. E-poçt ünvanını yoxlayın.", 409);
  const { error: insertError } = await admin.from("members").insert({
    user_id: data.user.id, company_id: body.company_id, branch_id: body.branch_id || null,
    department_id: body.department_id || null, active: true, access_role: body.access_role, full_name: body.full_name.trim(),
    job_title: typeof body.job_title === "string" ? body.job_title.slice(0, 120) : "",
  });
  if (insertError) {
    const rollback = await admin.auth.admin.deleteUser(data.user.id);
    if (rollback.error) console.error("Account rollback failed", data.user.id, rollback.error);
    return reply("Hesab filiala bağlanmadı", 422);
  }
  return reply("Hesab yaradıldı", 201);
});
