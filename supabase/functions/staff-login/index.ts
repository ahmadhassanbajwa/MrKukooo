import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const invalidCredentials = { error: "Invalid username or password." };

const jsonResponse = (body: Record<string, string>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  let body: { username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid sign-in request." }, 400);
  }

  const username = typeof body?.username === "string"
    ? body.username.trim().toLowerCase()
    : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username) || password.length === 0) {
    return jsonResponse(invalidCredentials, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error(
      "Staff username sign-in is missing Supabase server configuration.",
    );
    return jsonResponse({ error: "Username sign-in is not configured." }, 500);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const authClient = createClient(supabaseUrl, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  try {
    const { data: staff, error: lookupError } = await adminClient
      .from("users")
      .select("email")
      .eq("username", username)
      .maybeSingle();

    if (lookupError) {
      console.error("Staff username lookup failed:", lookupError.message);
      return jsonResponse({
        error: "Username sign-in is temporarily unavailable.",
      }, 503);
    }

    if (!staff?.email) {
      return jsonResponse(invalidCredentials, 401);
    }

    const { data, error: authError } = await authClient.auth.signInWithPassword(
      {
        email: staff.email,
        password,
      },
    );

    if (authError || !data.session) {
      return jsonResponse(invalidCredentials, 401);
    }

    return jsonResponse({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch (error) {
    console.error(
      "Staff username sign-in failed:",
      error instanceof Error ? error.message : "Unknown server error",
    );
    return jsonResponse({
      error: "Username sign-in is temporarily unavailable.",
    }, 503);
  }
});
