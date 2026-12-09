import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const vapidPublicKey = "BDWLCIv7_fXVqXO17_-ZVjNDU8aT4uPt12cjGQOuJOKwTenM26Dh1nHMa4whfY6xSL85v3glB_NmDGxJbOfpESM";
const vapidSubject = "mailto:Axel.bohrer21@gmail.com";
const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

const ALLOWED_ORIGINS = new Set([
  "https://coach-in-test-2.vercel.app",
  "https://coach-in-test-2-coaching-axel1.vercel.app",
  "https://coach-in-test-2-git-main-coaching-axel1.vercel.app",
]);

function corsHeadersForOrigin(origin: string | null) {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function jsonResponse(body: unknown, init: ResponseInit = {}, req?: Request) {
  const headers = new Headers(init.headers);
  for (const [key, value] of Object.entries(corsHeadersForOrigin(req?.headers.get("Origin") || null))) headers.set(key, value);
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify(body), { ...init, headers });
}

const allowedTables = new Set(["coach_notifications", "player_notifications"]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function configurePush() {
  const { data: privateKey, error } = await supabase.rpc("get_coach_in_vapid_secret");
  if (error || !privateKey) throw new Error("Push signing key is not configured");
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, privateKey);
}

async function sendTestPush(req: Request) {
  const respond = (body: unknown, init: ResponseInit = {}) => jsonResponse(body, init, req);
  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return respond({ error: "Authentication required" }, { status: 401 });
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) return respond({ error: "Invalid session" }, { status: 401 });

  const { data: subscriptions, error } = await supabase
    .from("push_subscriptions")
    .select("id, subscription")
    .eq("user_id", authData.user.id);
  if (error) return respond({ error: error.message }, { status: 500 });
  if (!subscriptions?.length) {
    return respond({ ok: true, delivered: 0, subscriptions: 0, status: "no_subscriptions" });
  }

  try {
    await configurePush();
  } catch (error) {
    return respond({ error: String((error as Error)?.message || error) }, { status: 503 });
  }

  let delivered = 0;
  const failures: string[] = [];
  const message = JSON.stringify({
    title: "Test Coach In",
    body: "Les notifications push fonctionnent sur cet appareil.",
    url: "/?open=notifications",
    tag: "coach-in-test-" + crypto.randomUUID()
  });

  await Promise.all(subscriptions.map(async (row: any) => {
    try {
      await webpush.sendNotification(row.subscription, message, { TTL: 300 });
      delivered++;
    } catch (error: any) {
      if (error?.statusCode === 404 || error?.statusCode === 410) {
        await supabase.from("push_subscriptions").delete().eq("id", row.id);
      } else {
        failures.push(String(error?.message || error));
      }
    }
  }));

  return respond({
    ok: failures.length === 0,
    delivered,
    subscriptions: subscriptions.length,
    status: failures.length ? (delivered ? "partial" : "failed") : (delivered ? "sent" : "no_subscriptions"),
    errors: failures.length ? failures : undefined
  });
}

Deno.serve(async (req: Request) => {
  const respond = (body: unknown, init: ResponseInit = {}) => jsonResponse(body, init, req);
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeadersForOrigin(req.headers.get("Origin")) });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeadersForOrigin(req.headers.get("Origin")) });

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return respond({ error: "Invalid JSON" }, { status: 400 });
  }

  // The settings-page test is authenticated with the current user's JWT.
  // It can only send to that user's own registered devices.
  if (payload?.test === true) return await sendTestPush(req);

  const internalSecret = req.headers.get("x-coach-internal-secret") || "";
  if (!internalSecret) return respond({ error: "Unauthorized" }, { status: 401 });
  const { data: authorized, error: authorizationError } = await supabase.rpc(
    "verify_push_webhook_secret",
    { p_candidate: internalSecret },
  );
  if (authorizationError || authorized !== true) {
    console.error("Coach In push webhook authentication failed", authorizationError?.message || "invalid secret");
    return respond({ error: "Unauthorized" }, { status: 401 });
  }

  const table = payload?.table;
  const notificationId = typeof payload?.notificationId === "string" ? payload.notificationId : payload?.record?.id;
  if (!allowedTables.has(table) || typeof notificationId !== "string" || !uuidPattern.test(notificationId)) {
    return respond({ error: "Invalid notification event" }, { status: 400 });
  }

  // Never trust the recipient, message, or destination supplied by the HTTP caller.
  // Resolve all of them from the persisted notification using the server-side client.
  const { data: delivery, error: deliveryError } = await supabase
    .from("push_delivery_log")
    .select("notification_id, notification_table, status")
    .eq("notification_id", notificationId)
    .maybeSingle();

  if (deliveryError) return respond({ error: deliveryError.message }, { status: 500 });
  if (!delivery || delivery.notification_table !== table || delivery.status !== "queued") {
    return respond({ ok: true, skipped: "notification is not queued for this table" });
  }

  const selectedFields = table === "coach_notifications"
    ? "id, coach_id, title, body, target_path"
    : "id, player_id, title, body, target_path";
  const { data: notification, error: notificationError } = await supabase
    .from(table)
    .select(selectedFields)
    .eq("id", notificationId)
    .maybeSingle();

  if (notificationError) return respond({ error: notificationError.message }, { status: 500 });
  if (!notification) {
    await supabase.from("push_delivery_log")
      .update({ status: "failed", last_error: "Notification row not found", updated_at: new Date().toISOString() })
      .eq("notification_id", notificationId)
      .eq("notification_table", table)
      .eq("status", "queued");
    return respond({ error: "Notification not found" }, { status: 404 });
  }

  const recipientId = table === "coach_notifications"
    ? (notification as any).coach_id
    : (notification as any).player_id;
  if (typeof recipientId !== "string" || !recipientId) {
    return respond({ error: "Persisted notification has no recipient" }, { status: 400 });
  }

  try {
    await configurePush();
  } catch (error) {
    return respond({ error: String((error as Error)?.message || error) }, { status: 503 });
  }

  // Atomic claim: only one invocation can process this notification at a time.
  const { data: claim, error: claimError } = await supabase
    .from("push_delivery_log")
    .update({ status: "sending", updated_at: new Date().toISOString() })
    .eq("notification_id", notificationId)
    .eq("notification_table", table)
    .eq("status", "queued")
    .select("notification_id")
    .maybeSingle();

  if (claimError) return respond({ error: claimError.message }, { status: 500 });
  if (!claim) return respond({ ok: true, skipped: "already processed" });

  const { data: subscriptions, error: subError } = await supabase
    .from("push_subscriptions")
    .select("id, subscription")
    .eq("user_id", recipientId);

  if (subError) {
    await supabase.from("push_delivery_log").update({
      status: "failed",
      last_error: subError.message,
      updated_at: new Date().toISOString()
    }).eq("notification_id", notificationId).eq("notification_table", table);
    return respond({ error: subError.message }, { status: 500 });
  }

  if (!subscriptions?.length) {
    await supabase.from("push_delivery_log").update({
      status: "no_subscriptions",
      delivered_count: 0,
      last_error: null,
      updated_at: new Date().toISOString()
    }).eq("notification_id", notificationId).eq("notification_table", table);
    return respond({ ok: true, delivered: 0, subscriptions: 0, status: "no_subscriptions" });
  }

  const { data: receipts, error: receiptError } = await supabase
    .from("push_delivery_receipts")
    .select("subscription_id,status,attempt_count")
    .eq("notification_table", table)
    .eq("notification_id", notificationId);

  if (receiptError) {
    await supabase.from("push_delivery_log").update({
      status: "failed",
      last_error: receiptError.message,
      updated_at: new Date().toISOString()
    }).eq("notification_id", notificationId).eq("notification_table", table);
    return respond({ error: receiptError.message }, { status: 500 });
  }

  const receiptBySubscription = new Map((receipts || []).map((row: any) => [row.subscription_id, row]));
  const target = ["bookings", "notifications", "messages", "planning", "club", "reports", "sessions"]
    .includes((notification as any).target_path)
    ? (notification as any).target_path
    : "notifications";
  const message = JSON.stringify({
    title: (notification as any).title || "Coach In",
    body: (notification as any).body || "Tu as une nouvelle notification.",
    url: "/?open=" + target,
    tag: notificationId
  });

  let delivered = 0;
  const failures: string[] = [];
  await Promise.all(subscriptions.map(async (row: any) => {
    const previous: any = receiptBySubscription.get(row.id);
    if (previous?.status === "sent") {
      delivered++;
      return;
    }

    try {
      await webpush.sendNotification(row.subscription, message, { TTL: 86400 });
      const { error: saveError } = await supabase.from("push_delivery_receipts").upsert({
        notification_table: table,
        notification_id: notificationId,
        subscription_id: row.id,
        status: "sent",
        attempt_count: Number(previous?.attempt_count || 0) + 1,
        last_error: null,
        sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }, { onConflict: "notification_table,notification_id,subscription_id" });
      delivered++;
      if (saveError) failures.push("Push sent but receipt could not be saved: " + saveError.message);
    } catch (error: any) {
      const expired = error?.statusCode === 404 || error?.statusCode === 410;
      const messageText = String(error?.message || error);
      if (expired) await supabase.from("push_subscriptions").delete().eq("id", row.id);
      const { error: saveError } = await supabase.from("push_delivery_receipts").upsert({
        notification_table: table,
        notification_id: notificationId,
        subscription_id: row.id,
        status: expired ? "expired" : "failed",
        attempt_count: Number(previous?.attempt_count || 0) + 1,
        last_error: messageText.slice(0, 1000),
        sent_at: null,
        updated_at: new Date().toISOString()
      }, { onConflict: "notification_table,notification_id,subscription_id" });
      if (saveError) failures.push("Receipt could not be saved: " + saveError.message);
      if (!expired) failures.push(messageText);
    }
  }));

  const finalStatus = failures.length
    ? (delivered ? "partial" : "failed")
    : (delivered ? "sent" : "no_subscriptions");

  const { error: finalError } = await supabase.from("push_delivery_log").update({
    status: finalStatus,
    delivered_count: delivered,
    last_error: failures.length ? failures.join("; ").slice(0, 1500) : null,
    updated_at: new Date().toISOString()
  }).eq("notification_id", notificationId).eq("notification_table", table);

  if (finalError) return respond({ error: finalError.message, delivered }, { status: 500 });
  return respond({ ok: true, delivered, subscriptions: subscriptions.length, status: finalStatus });
});
