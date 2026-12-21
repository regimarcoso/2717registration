
const enc = new TextEncoder();

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });

const hex = b =>
  [...new Uint8Array(b)]
    .map(x => x.toString(16).padStart(2, "0"))
    .join("");

const unhex = s =>
  new Uint8Array((s.match(/.{2}/g) || []).map(x => parseInt(x, 16)));

async function pbkdf(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]
  );

  return hex(await crypto.subtle.deriveBits({
    name: "PBKDF2",
    salt,
    iterations: 310000,
    hash: "SHA-256"
  }, key, 256));
}

async function hmac(value, secret) {
  const k = await crypto.subtle.importKey(
    "raw", enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false, ["sign"]
  );

  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(value)));
}

async function sessionToken(username, secret) {
  const payload = btoa(JSON.stringify({
    u: username,
    e: Date.now() + 8 * 60 * 60 * 1000
  }));

  return payload + "." + await hmac(payload, secret);
}

async function auth(req, env) {
  const c = req.headers.get("Cookie") || "";
  const m = c.match(/2717_admin=([^;]+)/);

  if (!m || !env.SESSION_SECRET) return null;

  const [p, s] = m[1].split(".");
  if (!p || !s || await hmac(p, env.SESSION_SECRET) !== s) return null;

  try {
    const v = JSON.parse(atob(p));
    if (v.e < Date.now() || v.u !== "admin") return null;
    return v;
  } catch {
    return null;
  }
}

async function body(req) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

function clean(value, max = 200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}


async function sendEmail(env, { to, subject, html, replyTo }) {
  if (!env.RESEND_API_KEY || !env.FROM_EMAIL) {
    console.error("2717 email configuration missing:", {
      hasApiKey: !!env.RESEND_API_KEY,
      hasFromEmail: !!env.FROM_EMAIL
    });
    return {
      ok: false,
      error: "Email settings are incomplete."
    };
  }

  try {
    console.log("2717 attempting email delivery:", {
      to,
      from: env.FROM_EMAIL,
      subject
    });

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: env.FROM_EMAIL,
        to: [to],
        subject,
        html,
        ...(replyTo ? { reply_to: replyTo } : {})
      })
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error("2717 Resend rejected email:", {
        status: response.status,
        result
      });
      return {
        ok: false,
        error: result.message || "Email provider rejected the message."
      };
    }

    console.log("2717 email accepted by Resend:", {
      id: result.id
    });

    return {
      ok: true,
      id: result.id || null
    };

  } catch (error) {
    console.error("2717 email request failed:", error.message);
    return {
      ok: false,
      error: "Email service unavailable."
    };
  }
}


async function registerMember(request, env) {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  const origin = request.headers.get("Origin");
  const requestUrl = new URL(request.url);

  if (origin) {
    try {
      if (new URL(origin).host !== requestUrl.host) {
        return json({ error: "Invalid request origin." }, 403);
      }
    } catch {
      return json({ error: "Invalid request origin." }, 403);
    }
  }

  const raw = await request.text();
  if (raw.length > 20000) {
    return json({ error: "Your submission is too large." }, 413);
  }

  let b;
  try {
    b = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid form submission." }, 400);
  }

  // Honeypot field: genuine users should leave this empty.
  if (clean(b.website, 200)) {
    return json({ ok: true, message: "Registration received." });
  }

  const firstName = clean(b.firstName, 80);
  const lastName = clean(b.lastName, 80);
  const dob = clean(b.dateOfBirth, 10);
  const mobile = clean(b.mobile, 30);
  const email = clean(b.email, 254).toLowerCase();
  const address = clean(b.address, 180);
  const suburb = clean(b.suburb, 100);
  const city = clean(b.city, 100);
  const postcode = clean(b.postcode, 4);
  const country = clean(b.country, 60) || "New Zealand";
  const membership = clean(b.membership, 160);

  if (
    !firstName || !lastName || !dob || !mobile || !email ||
    !address || !suburb || !city || !postcode || !membership
  ) {
    return json({ error: "Please complete all required fields." }, 400);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "Please enter a valid email address." }, 400);
  }

  if (!/^(?:\+64|0)2[0-9][0-9\s-]{6,12}$/.test(mobile)) {
    return json({ error: "Please enter a valid New Zealand mobile number." }, 400);
  }

  if (!/^\d{4}$/.test(postcode)) {
    return json({ error: "Please enter a valid 4-digit NZ postcode." }, 400);
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) ||
      Number.isNaN(Date.parse(dob)) ||
      new Date(dob).toISOString().slice(0, 10) !== dob ||
      dob > new Date().toISOString().slice(0, 10)) {
    return json({ error: "Please enter a valid date of birth." }, 400);
  }

  // Save first. Email failures must not erase a registration.
  const inserted = await env.DB.prepare(`
    INSERT INTO registrations (
      first_name, last_name, date_of_birth, mobile, email,
      address, suburb, city, postcode, country, membership,
      email_status, admin_email_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'pending')
  `).bind(
    firstName, lastName, dob, mobile, email,
    address, suburb, city, postcode, country, membership
  ).run();

  const registrationId = inserted.meta?.last_row_id;

  const signupUrl = env.INFLUX_SIGNUP_URL ||
    "https://2717-testing.influx.online/concessions";

  const memberHtml = `
    <div style="font-family:Arial,sans-serif;color:#222;line-height:1.6;max-width:600px">
      <h2 style="color:#111">Welcome to 2717</h2>
      <p>Kia ora ${escapeHtml(firstName)},</p>
      <p>Thank you for submitting your membership details. We've received your registration enquiry.</p>
      <p><strong>Your selected membership:</strong><br>${escapeHtml(membership)}</p>
      <p>To continue with your membership setup, use the InfluxApp link below:</p>
      <p><a href="${escapeHtml(signupUrl)}"
        style="display:inline-block;padding:13px 20px;background:#111;color:#fff;text-decoration:none">
        Continue to InfluxApp
      </a></p>
      <p>If you need help, simply reply to this email.</p>
      <p>2717 Gym<br>Faith · Strength · Purpose</p>
    </div>
  `;

  const adminHtml = `
    <div style="font-family:Arial,sans-serif;color:#222;line-height:1.6">
      <h2>New 2717 membership registration</h2>
      <p><strong>Registration ID:</strong> ${escapeHtml(registrationId ?? "Saved")}</p>
      <p><strong>Name:</strong> ${escapeHtml(firstName)} ${escapeHtml(lastName)}</p>
      <p><strong>Email:</strong> ${escapeHtml(email)}</p>
      <p><strong>Mobile:</strong> ${escapeHtml(mobile)}</p>
      <p><strong>Membership:</strong> ${escapeHtml(membership)}</p>
      <p>Sign in to the 2717 admin dashboard to review registration details.</p>
    </div>
  `;

  const memberResult = await sendEmail(env, {
    to: email,
    subject: "Your 2717 registration details",
    html: memberHtml,
    replyTo: env.ADMIN_EMAIL || undefined
  });

  const adminResult = env.ADMIN_EMAIL
    ? await sendEmail(env, {
        to: env.ADMIN_EMAIL,
        subject: "New 2717 membership registration",
        html: adminHtml,
        replyTo: email
      })
    : { ok: false, error: "Admin email is not configured." };

  await env.DB.prepare(`
    UPDATE registrations
    SET email_status = ?, admin_email_status = ?
    WHERE id = ?
  `).bind(
    memberResult.ok ? "sent" : "failed",
    adminResult.ok ? "sent" : "failed",
    registrationId
  ).run();

  
return json({
  ok: true,
  saved: true,
  memberEmailSent: memberResult.ok,
  adminEmailSent: adminResult.ok,

  // Temporary diagnostics
  emailDiagnostics: {
    member: memberResult.error || null,
    admin: adminResult.error || null
  },

  message: memberResult.ok
    ? "Your details have been saved. Please check your email for the InfluxApp signup link."
    : "Your details have been saved, but the confirmation email could not be sent yet. The 2717 team can follow up."
});
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, "");

  if (!env.DB) {
    return json({ error: "Database is not configured. Follow SETUP-CLOUDFLARE.txt." }, 503);
  }

  // Public membership registration
  if (path === "register") {
    return registerMember(request, env);
  }

  // Admin login
  if (path === "auth/login" && request.method === "POST") {
    if (!env.SESSION_SECRET) {
      return json({ error: "Admin security is not configured. Set SESSION_SECRET in Cloudflare Pages." }, 503);
    }

    const b = await body(request);
    if (!b || typeof b.username !== "string" || typeof b.password !== "string") {
      return json({ error: "Enter your username and password." }, 400);
    }

    const row = await env.DB.prepare(
      "SELECT * FROM admins WHERE username=?"
    ).bind(b.username).first();

    if (!row) return json({ error: "Invalid username or password." }, 401);

    const h = await pbkdf(b.password, unhex(row.password_salt));
    if (h !== row.password_hash) {
      return json({ error: "Invalid username or password." }, 401);
    }

    const token = await sessionToken(row.username, env.SESSION_SECRET);

    return new Response(JSON.stringify({
      ok: true,
      mustChangePassword: !!row.must_change_password
    }), {
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
        "set-cookie": `2717_admin=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=28800`
      }
    });
  }

  if (path === "auth/logout" && request.method === "POST") {
    return new Response(JSON.stringify({ ok: true }), {
      headers: {
        "content-type": "application/json",
        "set-cookie": "2717_admin=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0"
      }
    });
  }

  if (path === "auth/me" && request.method === "GET") {
    const a = await auth(request, env);
    if (!a) return json({ authenticated: false }, 401);

    const row = await env.DB.prepare(
      "SELECT must_change_password FROM admins WHERE username=?"
    ).bind(a.u).first();

    return json({
      authenticated: true,
      mustChangePassword: !!row?.must_change_password
    });
  }

  return json({ error: "Not found" }, 404);
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, "");

  if (!env.DB) {
    return json({ error: "Database is not configured. Follow SETUP-CLOUDFLARE.txt." }, 503);
  }

  // Public membership registration
  if (path === "register") {
    return registerMember(request, env);
  }

  // Admin login
  if (path === "auth/login" && request.method === "POST") {
    if (!env.SESSION_SECRET) {
      return json({ error: "Admin security is not configured. Set SESSION_SECRET in Cloudflare Pages." }, 503);
    }

    const b = await body(request);
    if (!b || typeof b.username !== "string" || typeof b.password !== "string") {
      return json({ error: "Enter your username and password." }, 400);
    }

    const row = await env.DB.prepare(
      "SELECT * FROM admins WHERE username=?"
    ).bind(b.username).first();

    if (!row) return json({ error: "Invalid username or password." }, 401);

    const h = await pbkdf(b.password, unhex(row.password_salt));
    if (h !== row.password_hash) {
      return json({ error: "Invalid username or password." }, 401);
    }

    const token = await sessionToken(row.username, env.SESSION_SECRET);

    return new Response(JSON.stringify({
      ok: true,
      mustChangePassword: !!row.must_change_password
    }), {
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
        "set-cookie": `2717_admin=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=28800`
      }
    });
  }

  if (path === "auth/logout" && request.method === "POST") {
    return new Response(JSON.stringify({ ok: true }), {
      headers: {
        "content-type": "application/json",
        "set-cookie": "2717_admin=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0"
      }
    });
  }

  if (path === "auth/me" && request.method === "GET") {
    const a = await auth(request, env);
    if (!a) return json({ authenticated: false }, 401);

    const row = await env.DB.prepare(
      "SELECT must_change_password FROM admins WHERE username=?"
    ).bind(a.u).first();

    return json({
      authenticated: true,
      mustChangePassword: !!row?.must_change_password
    });
  }

  if (path === "auth/password" && request.method === "POST") {
    const a = await auth(request, env);
    if (!a) return json({ error: "Please sign in." }, 401);

    const b = await body(request);
    if (!b || typeof b.password !== "string" || b.password.length < 12) {
      return json({ error: "Use a password with at least 12 characters." }, 400);
    }

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await pbkdf(b.password, salt);

    await env.DB.prepare(`
      UPDATE admins
      SET password_salt=?, password_hash=?, must_change_password=0
      WHERE username=?
    `).bind(hex(salt), hash, a.u).run();

    return json({ ok: true });
  }

  if (path === "content" && request.method === "GET") {
    const rows = await env.DB.prepare(`
      SELECT id, category, title, data, enabled, sort_order
      FROM content_items
      WHERE enabled=1
      ORDER BY category, sort_order
    `).all();

    return json({
      items: (rows.results || []).map(r => ({
        ...r,
        ...JSON.parse(r.data)
      }))
    });
  }

  if (path === "admin/content" &&
      (request.method === "GET" || request.method === "PUT")) {
    const a = await auth(request, env);
    if (!a) return json({ error: "Admin sign-in required." }, 401);

    const me = await env.DB.prepare(
      "SELECT must_change_password FROM admins WHERE username=?"
    ).bind(a.u).first();

    if (me?.must_change_password) {
      return json({ error: "Change the temporary password before managing site content." }, 403);
    }

    if (request.method === "GET") {
      const rows = await env.DB.prepare(`
        SELECT id, category, title, data, enabled, sort_order
        FROM content_items
        ORDER BY category, sort_order
      `).all();

      return json({
        items: (rows.results || []).map(r => ({
          ...r,
          ...JSON.parse(r.data)
        }))
      });
    }

    const b = await body(request);
    if (!b || !Array.isArray(b.items) || b.items.length > 100) {
      return json({ error: "Invalid content update." }, 400);
    }

    const stmts = [];

    for (const it of b.items) {
      if (
        !["membership", "class", "profile"].includes(it.category) ||
        typeof it.id !== "string" ||
        typeof it.title !== "string" ||
        !it.title.trim()
      ) {
        return json({ error: "Each item needs a valid category, ID and title." }, 400);
      }

      const data = {
        description: String(it.description || "").slice(0, 5000),
        ...(it.price !== undefined ? {
          price: Number(it.price),
          unit: String(it.unit || " / week").slice(0, 30),
          tier: String(it.tier || "").slice(0, 100)
        } : {}),
        ...(it.image !== undefined ? {
          image: String(it.image).slice(0, 1500000)
        } : {}),
        ...(it.role !== undefined ? {
          role: String(it.role).slice(0, 120)
        } : {})
      };

      if (data.image && data.image.startsWith("data:") && data.image.length > 1400000) {
        return json({ error: "Please use an image under 1 MB." }, 400);
      }

      stmts.push(env.DB.prepare(`
        INSERT INTO content_items
          (id, category, title, data, enabled, sort_order, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(id) DO UPDATE SET
          category=excluded.category,
          title=excluded.title,
          data=excluded.data,
          enabled=excluded.enabled,
          sort_order=excluded.sort_order,
          updated_at=CURRENT_TIMESTAMP
      `).bind(
        it.id,
        it.category,
        it.title,
        JSON.stringify(data),
        it.enabled ? 1 : 0,
        Number(it.sort_order) || 0
      ));
    }

    await env.DB.batch(stmts);
    return json({ ok: true });
  }

  // Private registration records for the admin dashboard
  if (path === "admin/registrations" && request.method === "GET") {
    const a = await auth(request, env);
    if (!a) return json({ error: "Admin sign-in required." }, 401);

    const me = await env.DB.prepare(
      "SELECT must_change_password FROM admins WHERE username=?"
    ).bind(a.u).first();

    if (me?.must_change_password) {
      return json({ error: "Change the temporary password before viewing registrations." }, 403);
    }

    const rows = await env.DB.prepare(`
      SELECT id, first_name, last_name, date_of_birth, mobile, email,
        address, suburb, city, postcode, country, membership,
        email_status, admin_email_status, created_at
      FROM registrations
      ORDER BY created_at DESC
      LIMIT 500
    `).all();

    return json({ registrations: rows.results || [] });
  }

  return json({ error: "Not found." }, 404);
}
