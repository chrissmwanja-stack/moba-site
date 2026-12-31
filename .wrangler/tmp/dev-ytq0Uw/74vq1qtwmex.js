var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// .wrangler/tmp/pages-QZitvr/functionsWorker-0.8066494593553082.mjs
var __defProp2 = Object.defineProperty;
var __name2 = /* @__PURE__ */ __name((target, value) => __defProp2(target, "name", { value, configurable: true }), "__name");
var MAX_SUBJECT = 200;
var MAX_MESSAGE = 5e3;
var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
var esc = /* @__PURE__ */ __name2((text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"), "esc");
var firstName = /* @__PURE__ */ __name2((name) => String(name || "").trim().split(/\s+/)[0] || "", "firstName");
function replyProblems({ to, subject, message }) {
  const out = [];
  const address = String(to || "").trim();
  const s = String(subject || "");
  const m = String(message || "").trim();
  if (!address || address.length > 254 || !EMAIL.test(address)) out.push("This record has no valid email address to reply to.");
  if (!s.trim()) out.push("Write a subject.");
  else if (s.length > MAX_SUBJECT) out.push(`The subject is too long (most ${MAX_SUBJECT} characters).`);
  else if (/[\r\n]/.test(s)) out.push("The subject must be on one line.");
  if (!m) out.push("Write your message.");
  else if (m.length > MAX_MESSAGE) out.push(`The message is too long (most ${MAX_MESSAGE} characters).`);
  return out;
}
__name(replyProblems, "replyProblems");
__name2(replyProblems, "replyProblems");
function buildReplyEmail({ subject, message, name, replyTo = "info@mwirian.org", siteName = "Mwiri Old Boys Association" }) {
  const hello = firstName(name) ? `Hello ${firstName(name)},` : "Hello,";
  const body = String(message || "").trim().replace(/\r\n/g, "\n");
  const text = [hello, "", body, "", siteName, replyTo].join("\n");
  const paragraphs = body.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a"><p style="margin:0 0 14px">${esc(hello)}</p>${paragraphs}<p style="margin:18px 0 0;color:#555">${esc(siteName)}<br>${esc(replyTo)}</p></div>`;
  return { subject: String(subject || "").trim(), text, html };
}
__name(buildReplyEmail, "buildReplyEmail");
__name2(buildReplyEmail, "buildReplyEmail");
var ALLOWED_ORIGINS = ["https://www.mwirian.org", "https://mwirian.org"];
var MAX_BODY = 2e4;
var json = /* @__PURE__ */ __name2((body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
}), "json");
function originAllowed(origin) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return ALLOWED_ORIGINS.includes(origin) || u.hostname.endsWith(".pages.dev") || u.hostname === "localhost";
  } catch {
    return false;
  }
}
__name(originAllowed, "originAllowed");
__name2(originAllowed, "originAllowed");
async function onRequestPost({ request, env }) {
  if (!originAllowed(request.headers.get("Origin"))) return json({ ok: false, error: "Request not allowed." }, 403);
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return json({ ok: false, error: "Sign in as an administrator first." }, 401);
  let payload;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ ok: false, error: "That message is too large." }, 413);
    payload = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "The message could not be read. Please try again." }, 400);
  }
  const problems = replyProblems(payload || {});
  if (problems.length) return json({ ok: false, error: problems[0] }, 400);
  const base = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || "";
  if (!env.RESEND_API_KEY || !base || !key) {
    return json({ ok: false, unavailable: true, error: "Sending email from the website is not set up yet." }, 503);
  }
  const headers = { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const rpc = /* @__PURE__ */ __name2((name, body) => fetch(`${base}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(8e3) }), "rpc");
  let logId;
  try {
    const res = await rpc("moba_start_admin_email", {
      p_to: String(payload.to).trim(),
      p_subject: String(payload.subject).trim(),
      p_table: payload.table ? String(payload.table) : null,
      p_record: payload.recordId ? String(payload.recordId) : null
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) return json({ ok: false, error: "Only signed-in administrators can send replies." }, 403);
      return json({ ok: false, error: err.message || "The reply could not be recorded, so it was not sent." }, 400);
    }
    logId = await res.json();
  } catch {
    return json({ ok: false, error: "Could not reach the database, so the reply was not sent." }, 502);
  }
  const replyTo = env.ORDER_REPLY_TO || "info@mwirian.org";
  const copyTo = env.ORDER_NOTIFY_TO || "info@mwirian.org";
  const mail = buildReplyEmail({ subject: payload.subject, message: payload.message, name: payload.name, replyTo });
  let sent = false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.REPLY_FROM || "Mwiri Old Boys Association <info@mwirian.org>", to: [String(payload.to).trim()], bcc: [copyTo], reply_to: replyTo, ...mail }),
      signal: AbortSignal.timeout(8e3)
    });
    sent = res.ok;
  } catch {
    sent = false;
  }
  try {
    await rpc("moba_finish_admin_email", { p_id: logId, p_status: sent ? "sent" : "failed" });
  } catch {
  }
  return sent ? json({ ok: true }) : json({ ok: false, error: "The email service did not accept the message. Nothing was sent." }, 502);
}
__name(onRequestPost, "onRequestPost");
__name2(onRequestPost, "onRequestPost");
var onRequest = /* @__PURE__ */ __name2(() => json({ ok: false, error: "Use POST." }, 405), "onRequest");
var esc2 = /* @__PURE__ */ __name2((text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"), "esc");
var ugx = /* @__PURE__ */ __name2((n) => "UGX " + Number(n || 0).toLocaleString("en-UG"), "ugx");
var firstName2 = /* @__PURE__ */ __name2((name) => String(name || "").trim().split(/\s+/)[0] || "there", "firstName");
var hasPreorder = /* @__PURE__ */ __name2((order) => order.items.some((i) => i.preorder), "hasPreorder");
var paidNow = /* @__PURE__ */ __name2((order) => order.payment_option === "merchant_code", "paidNow");
function itemLines(order) {
  return order.items.map((i) => `${i.qty} x ${i.name} (${ugx(i.price)} each) = ${ugx(i.qty * i.price)}`);
}
__name(itemLines, "itemLines");
__name2(itemLines, "itemLines");
function buildCustomerEmail(order, customer, { replyTo = "info@mwirian.org", siteName = "Mwiri Old Boys Association" } = {}) {
  const subject = `We have received your order ${order.ref}`;
  const paymentText = paidNow(order) ? `You told us you have paid ${ugx(order.total_ugx)} through ${customer.payment_method || "mobile money"} (reference ${customer.payment_reference}). We will check the payment against the MOBA merchant account before confirming your order.` : `You pay ${ugx(order.total_ugx)} when your order is delivered.`;
  const next = [
    `We will call you on ${customer.phone} to confirm delivery to: ${customer.address}.`,
    "The total above is for the items only. We will quote the delivery fee when we call you, and you pay it on delivery.",
    ...hasPreorder(order) ? ["Your order includes pre-order items, so we will give you the delivery date once they arrive."] : []
  ];
  const text = [
    `Hello ${firstName2(customer.name)},`,
    "",
    `Thank you. We have received your order. Your reference is ${order.ref}. Please keep it and quote it if you contact us.`,
    "",
    ...itemLines(order),
    `Total: ${ugx(order.total_ugx)}`,
    "",
    paymentText,
    ...next,
    "",
    `If anything is wrong, reply to this email or write to ${replyTo}.`,
    "",
    siteName
  ].join("\n");
  const rows = order.items.map((i) => `<tr><td style="padding:6px 0">${esc2(i.qty)} &times; ${esc2(i.name)}</td><td style="padding:6px 0;text-align:right;white-space:nowrap">${esc2(ugx(i.qty * i.price))}</td></tr>`).join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#1c2430;max-width:560px;margin:0 auto;line-height:1.5">
<h2 style="color:#0b2a5b;margin:0 0 8px">We have received your order</h2>
<p>Hello ${esc2(firstName2(customer.name))},</p>
<p>Thank you. Your order reference is <strong style="font-size:18px">${esc2(order.ref)}</strong>. Please keep it and quote it if you contact us.</p>
<table style="width:100%;border-collapse:collapse;border-top:1px solid #d9dee6;border-bottom:1px solid #d9dee6">${rows}
<tr><td style="padding:8px 0;font-weight:bold;border-top:1px solid #d9dee6">Total</td><td style="padding:8px 0;text-align:right;font-weight:bold;border-top:1px solid #d9dee6">${esc2(ugx(order.total_ugx))}</td></tr></table>
<p>${esc2(paymentText)}</p>
${next.map((n) => `<p>${esc2(n)}</p>`).join("")}
<p>If anything is wrong, reply to this email or write to <a href="mailto:${esc2(replyTo)}">${esc2(replyTo)}</a>.</p>
<p style="color:#5b6573">${esc2(siteName)}</p></div>`;
  return { subject, text, html };
}
__name(buildCustomerEmail, "buildCustomerEmail");
__name2(buildCustomerEmail, "buildCustomerEmail");
function buildAdminEmail(order, customer) {
  const subject = `New MOBA store order ${order.ref}`;
  const lines = [
    `Order ${order.ref}`,
    "",
    ...itemLines(order),
    paidNow(order) ? `Total: ${ugx(order.total_ugx)} (PAID NOW BY MERCHANT CODE: verify before confirming)` : `Total: ${ugx(order.total_ugx)} (PAY ON DELIVERY)`,
    "Delivery fee: NOT included. Quote it when you call the customer; it is paid on delivery.",
    ...paidNow(order) ? [
      `Payment method: ${customer.payment_method}`,
      `Payment reference / transaction ID: ${customer.payment_reference}`,
      `Payer phone: ${customer.payment_phone || "-"}`
    ] : [],
    ...hasPreorder(order) ? ["Contains PRE-ORDER items: confirm the delivery date with the customer."] : [],
    "",
    `Name: ${customer.name}`,
    `Phone: ${customer.phone}`,
    `Email: ${customer.email}`,
    `Cohort: ${customer.cohort || "-"}`,
    `Delivery address: ${customer.address}`,
    `Notes: ${customer.notes || "-"}`,
    "",
    "Prices and stock were checked by the website database. Open Admin > Store orders to confirm the order."
  ];
  const text = lines.join("\n");
  return { subject, text, html: `<pre style="font-family:Consolas,monospace;font-size:14px;white-space:pre-wrap">${esc2(text)}</pre>` };
}
__name(buildAdminEmail, "buildAdminEmail");
__name2(buildAdminEmail, "buildAdminEmail");
var ALLOWED_ORIGINS2 = ["https://www.mwirian.org", "https://mwirian.org"];
var MAX_BODY2 = 2e4;
var SEND_TIMEOUT_MS = 4e3;
var json2 = /* @__PURE__ */ __name2((body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
}), "json");
function originAllowed2(origin) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return ALLOWED_ORIGINS2.includes(origin) || u.hostname.endsWith(".pages.dev") || u.hostname === "localhost";
  } catch {
    return false;
  }
}
__name(originAllowed2, "originAllowed2");
__name2(originAllowed2, "originAllowed");
async function send(env, message) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS)
  });
  return res.ok;
}
__name(send, "send");
__name2(send, "send");
async function onRequestPost2({ request, env }) {
  if (!originAllowed2(request.headers.get("Origin"))) return json2({ ok: false, error: "Request not allowed." }, 403);
  let payload;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY2) return json2({ ok: false, error: "Your order is too large." }, 413);
    payload = JSON.parse(raw);
  } catch {
    return json2({ ok: false, error: "Your order could not be read. Please try again." }, 400);
  }
  const base = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || "";
  if (!base || !key) return json2({ ok: false, unavailable: true }, 503);
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  let result;
  try {
    const res = await fetch(`${base}/rest/v1/rpc/place_store_order`, { method: "POST", headers, body: JSON.stringify({ p: payload }), signal: AbortSignal.timeout(8e3) });
    if (!res.ok) return json2({ ok: false, unavailable: true }, 503);
    result = await res.json();
  } catch {
    return json2({ ok: false, unavailable: true }, 503);
  }
  if (!result?.ok) return json2({ ok: false, error: result?.error || "We could not place your order. Please try again." });
  let emailed = false;
  let adminNotified = false;
  if (env.RESEND_API_KEY) {
    const from = env.ORDER_FROM || "MOBA Store <info@mwirian.org>";
    const replyTo = env.ORDER_REPLY_TO || "info@mwirian.org";
    const notifyTo = env.ORDER_NOTIFY_TO || "info@mwirian.org";
    const customer = {
      name: payload.name,
      phone: payload.phone,
      email: payload.email,
      cohort: payload.cohort,
      address: payload.address,
      notes: payload.notes,
      payment_method: payload.payment_method,
      payment_reference: payload.payment_reference,
      payment_phone: payload.payment_phone
    };
    const forCustomer = buildCustomerEmail(result, customer, { replyTo });
    const forAdmin = buildAdminEmail(result, customer);
    const [c, a] = await Promise.allSettled([
      send(env, { from, to: [String(payload.email).trim()], reply_to: replyTo, ...forCustomer }),
      send(env, { from, to: [notifyTo], reply_to: String(payload.email).trim(), ...forAdmin })
    ]);
    emailed = c.status === "fulfilled" && c.value === true;
    adminNotified = a.status === "fulfilled" && a.value === true;
  }
  return json2({ ok: true, ref: result.ref, total_ugx: result.total_ugx, items: result.items, emailed, adminNotified });
}
__name(onRequestPost2, "onRequestPost2");
__name2(onRequestPost2, "onRequestPost");
var onRequest2 = /* @__PURE__ */ __name2(() => json2({ ok: false, error: "Use POST." }, 405), "onRequest");
var ASSOCIATION = {
  name: "Mwiri Old Boys Association",
  short: "MOBA",
  address: "P.O. Box 900775, Jinja, Uganda",
  email: "info@mwirian.org",
  website: "www.mwirian.org"
};
var KIND_LABELS = {
  store_order: "Store order",
  membership: "Membership subscription",
  funeral_cover: "Funeral cover"
};
var kindLabel = /* @__PURE__ */ __name2((kind) => KIND_LABELS[kind] || "Payment", "kindLabel");
var EMAIL2 = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
var esc3 = /* @__PURE__ */ __name2((text) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"), "esc");
var ugx2 = /* @__PURE__ */ __name2((n) => "UGX " + Number(n || 0).toLocaleString("en-UG"), "ugx");
var firstName3 = /* @__PURE__ */ __name2((name) => String(name || "").trim().split(/\s+/)[0] || "", "firstName");
var receiptDate = /* @__PURE__ */ __name2((iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kampala" }), "receiptDate");
function receiptView(receipt) {
  const r = receipt || {};
  const lines = (Array.isArray(r.line_items) ? r.line_items : []).map((l) => {
    const qty = Math.max(1, Math.round(Number(l?.qty) || 1));
    const unit = Math.round(Number(l?.unit_ugx) || 0);
    return { label: String(l?.label || "Item"), qty, unit, total: qty * unit };
  });
  return {
    no: r.receipt_no || "",
    kind: kindLabel(r.kind),
    date: r.issued_at ? receiptDate(r.issued_at) : "",
    payer: { name: r.payer_name || "", email: r.payer_email || "", phone: r.payer_phone || "" },
    reference: r.reference || "",
    description: r.description || "",
    lines,
    total: Number(r.amount_ugx) || 0,
    method: r.payment_method || "",
    paymentRef: r.payment_ref || "",
    voided: Boolean(r.voided_at),
    voidReason: r.void_reason || ""
  };
}
__name(receiptView, "receiptView");
__name2(receiptView, "receiptView");
function receiptEmailProblems(receipt) {
  const out = [];
  const to = String(receipt?.payer_email || "").trim();
  if (!to || to.length > 254 || !EMAIL2.test(to)) out.push("This receipt has no valid email address, so it cannot be emailed.");
  if (receipt?.voided_at) out.push("This receipt has been voided, so it cannot be emailed.");
  return out;
}
__name(receiptEmailProblems, "receiptEmailProblems");
__name2(receiptEmailProblems, "receiptEmailProblems");
var receiptEmailSubject = /* @__PURE__ */ __name2((receipt) => `Your MOBA receipt ${receipt?.receipt_no || ""}`.trim(), "receiptEmailSubject");
function buildReceiptEmail(receipt, { replyTo = ASSOCIATION.email, siteName = ASSOCIATION.name } = {}) {
  const v = receiptView(receipt);
  const hello = firstName3(v.payer.name) ? `Hello ${firstName3(v.payer.name)},` : "Hello,";
  const intro = "Thank you. This is your receipt for the payment MOBA has confirmed.";
  const link = receipt.member_id && receipt.id ? `https://${ASSOCIATION.website}/receipt/${receipt.id}` : "";
  const paid = [
    v.method && `Paid by: ${v.method}`,
    v.paymentRef && `Payment reference: ${v.paymentRef}`
  ].filter(Boolean);
  const text = [
    hello,
    "",
    intro,
    "",
    `${ASSOCIATION.name} (${ASSOCIATION.short})`,
    `Receipt no: ${v.no}`,
    `Date: ${v.date}`,
    `Received from: ${v.payer.name}`,
    v.reference ? `Reference: ${v.reference}` : false,
    "",
    ...v.lines.map((l) => `${l.qty} x ${l.label} (${ugx2(l.unit)} each) = ${ugx2(l.total)}`),
    `Total received: ${ugx2(v.total)}`,
    ...paid,
    "",
    "Received with thanks.",
    "This receipt was issued electronically and is valid without a signature.",
    link ? `You can also sign in to view or print it online: ${link}` : false,
    "",
    `Questions? Reply to this email or write to ${replyTo}.`,
    "",
    siteName,
    ASSOCIATION.address,
    ASSOCIATION.website
  ].filter((x) => x !== false && x !== void 0 && x !== null).join("\n");
  const cell = "padding:8px 10px;border-bottom:1px solid #e5e5e5;font-size:14px";
  const rows = v.lines.map((l) => `<tr><td style="${cell}">${esc3(l.label)}</td><td style="${cell};text-align:center">${l.qty}</td><td style="${cell};text-align:right">${esc3(ugx2(l.unit))}</td><td style="${cell};text-align:right">${esc3(ugx2(l.total))}</td></tr>`).join("");
  const meta2 = /* @__PURE__ */ __name2((label, value) => value ? `<tr><td style="padding:3px 12px 3px 0;color:#666;font-size:13px">${esc3(label)}</td><td style="padding:3px 0;font-size:14px">${esc3(value)}</td></tr>` : "", "meta");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a;max-width:560px"><p style="margin:0 0 14px">${esc3(hello)}</p><p style="margin:0 0 18px">${esc3(intro)}</p><div style="border:1px solid #0a2a5e;border-radius:6px;overflow:hidden"><div style="background:#0a2a5e;color:#fff;padding:14px 16px"><div style="font-size:18px;font-weight:bold">${esc3(ASSOCIATION.name)}</div><div style="font-size:12px;opacity:.85">${esc3(ASSOCIATION.address)}</div></div><div style="padding:14px 16px"><div style="font-size:12px;letter-spacing:.12em;color:#87630a;font-weight:bold">OFFICIAL RECEIPT</div><table style="margin:8px 0 12px;border-collapse:collapse">${meta2("Receipt no", v.no)}${meta2("Date", v.date)}${meta2("Received from", v.payer.name)}${meta2("Reference", v.reference)}</table><table style="width:100%;border-collapse:collapse"><thead><tr><th style="${cell};text-align:left;font-size:12px;color:#666">Item</th><th style="${cell};font-size:12px;color:#666">Qty</th><th style="${cell};text-align:right;font-size:12px;color:#666">Price</th><th style="${cell};text-align:right;font-size:12px;color:#666">Amount</th></tr></thead><tbody>${rows}</tbody></table><p style="margin:12px 0 4px;text-align:right;font-size:17px;font-weight:bold;color:#0a2a5e">Total received: ${esc3(ugx2(v.total))}</p><table style="border-collapse:collapse">${meta2("Paid by", v.method)}${meta2("Payment reference", v.paymentRef)}</table><p style="margin:14px 0 0;font-style:italic">Received with thanks.</p></div></div><p style="margin:14px 0 0;color:#555;font-size:12px">This receipt was issued electronically and is valid without a signature.</p>` + (link ? `<p style="margin:14px 0 0;color:#555;font-size:13px">You can also <a href="${esc3(link)}">sign in to view or print this receipt online</a>.</p>` : "") + `<p style="margin:14px 0 0;color:#555">Questions? Reply to this email or write to ${esc3(replyTo)}.</p><p style="margin:14px 0 0;color:#555">${esc3(siteName)}<br>${esc3(ASSOCIATION.address)}<br>${esc3(ASSOCIATION.website)}</p></div>`;
  return { subject: receiptEmailSubject(receipt), text, html };
}
__name(buildReceiptEmail, "buildReceiptEmail");
__name2(buildReceiptEmail, "buildReceiptEmail");
var ALLOWED_ORIGINS3 = ["https://www.mwirian.org", "https://mwirian.org"];
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var json3 = /* @__PURE__ */ __name2((body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
}), "json");
function originAllowed3(origin) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return ALLOWED_ORIGINS3.includes(origin) || u.hostname.endsWith(".pages.dev") || u.hostname === "localhost";
  } catch {
    return false;
  }
}
__name(originAllowed3, "originAllowed3");
__name2(originAllowed3, "originAllowed");
async function onRequestPost3({ request, env }) {
  if (!originAllowed3(request.headers.get("Origin"))) return json3({ ok: false, error: "Request not allowed." }, 403);
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return json3({ ok: false, error: "Sign in as an administrator first." }, 401);
  let payload;
  try {
    const raw = await request.text();
    if (raw.length > 2e3) return json3({ ok: false, error: "That request is too large." }, 413);
    payload = JSON.parse(raw);
  } catch {
    return json3({ ok: false, error: "The request could not be read. Please try again." }, 400);
  }
  const receiptId = String(payload?.receiptId || "");
  if (!UUID.test(receiptId)) return json3({ ok: false, error: "That receipt could not be found." }, 400);
  const base = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || "";
  if (!env.RESEND_API_KEY || !base || !key) {
    return json3({ ok: false, unavailable: true, error: "Sending email from the website is not set up yet." }, 503);
  }
  const headers = { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" };
  let receipt;
  try {
    const res = await fetch(`${base}/rest/v1/receipts?id=eq.${receiptId}&select=*&limit=1`, { headers, signal: AbortSignal.timeout(8e3) });
    if (res.status === 401 || res.status === 403) return json3({ ok: false, error: "Only signed-in administrators can email receipts." }, 403);
    if (!res.ok) return json3({ ok: false, error: "The receipt could not be read, so it was not sent." }, 400);
    const rows = await res.json();
    receipt = Array.isArray(rows) ? rows[0] : null;
  } catch {
    return json3({ ok: false, error: "Could not reach the database, so the receipt was not sent." }, 502);
  }
  if (!receipt) return json3({ ok: false, error: "Receipt not found, or you are not an administrator." }, 404);
  const problems = receiptEmailProblems(receipt);
  if (problems.length) return json3({ ok: false, error: problems[0] }, 400);
  const replyTo = env.ORDER_REPLY_TO || "info@mwirian.org";
  const copyTo = env.ORDER_NOTIFY_TO || "info@mwirian.org";
  const mail = buildReceiptEmail(receipt, { replyTo });
  let sent = false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.REPLY_FROM || "Mwiri Old Boys Association <info@mwirian.org>", to: [String(receipt.payer_email).trim()], bcc: [copyTo], reply_to: replyTo, ...mail }),
      signal: AbortSignal.timeout(8e3)
    });
    sent = res.ok;
  } catch {
    sent = false;
  }
  try {
    await fetch(`${base}/rest/v1/rpc/moba_finish_receipt_email`, {
      method: "POST",
      headers,
      body: JSON.stringify({ p_id: receiptId, p_status: sent ? "sent" : "failed" }),
      signal: AbortSignal.timeout(8e3)
    });
  } catch {
  }
  return sent ? json3({ ok: true }) : json3({ ok: false, error: "The email service did not accept the receipt. Nothing was sent." }, 502);
}
__name(onRequestPost3, "onRequestPost3");
__name2(onRequestPost3, "onRequestPost");
var onRequest3 = /* @__PURE__ */ __name2(() => json3({ ok: false, error: "Use POST." }, 405), "onRequest");
var site = {
  name: "MOBA",
  fullName: "Mwiri Old Boys Association",
  school: "Mwiri",
  motto: "Kulwa Katonda N\u2019Eggwanga Lyaffe.",
  tagline: "Once a Mwirian, always a Mwirian.",
  founded: 1911,
  schoolYears: 6,
  // classes from S1 to S6; join in S1 in 2001, finish S6 in 2006
  website: "www.mwirian.org",
  // Social media pages shown in the footer. Fill in the links you have; icons with no link are hidden.
  social: { linkedin: null, facebook: null, instagram: null, x: null },
  // TODO
  email: "info@mwirian.org",
  // TODO
  address: "P.O. Box 319, Jinja, Uganda",
  phone: null,
  // TODO: add the association phone number (hidden on the site while null)
  // Ways to give, shown on the Donate page. Each: { label: 'Bank transfer', lines: ['Account name: ...', 'Account no: ...'] }.
  // Leave empty until the executive confirms the official accounts; the page then explains that we will send details after a pledge.
  donate: [],
  // TODO: add the association's bank and mobile money details
  orderEmail: "info@mwirian.org"
  // where store orders are emailed (same inbox as general enquiries)
};
var stats = [
  { label: "Years of brotherhood", value: (/* @__PURE__ */ new Date()).getFullYear() - site.founded },
  { label: "Projects delivered", value: "10+" },
  // TODO
  { label: "Members worldwide", value: "1,500+" }
  // TODO
];
var timeline = [
  { year: 1911, title: "The beginning", text: "The school was founded in January 1911 by Basoga princes who had studied at Kings College Budo, together with the Church Missionary Society, a group of Anglican missionaries. It first opened in Kamuli as Balangira High School, on land given by Prince Yosiya Nadiope." },
  { year: 1920, title: "A permanent site", text: "Rev. A. Harry Brewer becomes headmaster and campaigns for a permanent home away from the original, unsuitable site." },
  { year: 1930, title: "Clearing the Hill", text: "Charles Girling led 400 men to clear Mwiri Hill. The school operated from King\u2019s College Budo from 1930 to 1933 while the hill buildings went up." },
  { year: 1933, title: "Home on the Hill", text: "The school moves permanently to Mwiri Hill." },
  { year: 1939, title: "A milestone", text: "Ezekiel Tenywa Wako, the first Kyabazinga of a united Busoga, enthroned in 1939, helped the school get its current location." },
  { year: 1940, title: "The Main Hall", text: "The Main Hall opens." },
  { year: 1943, title: "The Golden Age begins", text: "Rev. H. G. \u201CJack\u201D Coates begins 22 years as headmaster, remembered as Mwiri\u2019s Golden Age." },
  { year: 1959, title: "Hannington House", text: "Hannington House is opened by Bishop Hannington\u2019s daughter." },
  { year: 1962, title: "A national motto", text: "Mwiri\u2019s motto was adopted as Uganda\u2019s national motto in 1962, when the country became independent." },
  { year: 1964, title: "A Level arrives", text: "A Level education is introduced." },
  { year: 1965, title: "First African headmaster", text: "Dan N. Okungu becomes the first African headmaster." },
  { year: 1980, title: "Coates House", text: "Coates House is built." },
  { year: 2011, title: "A milestone", text: "Centennial celebrations were held at the school in September." },
  { year: 2018, title: "A milestone", text: "Mwiri won the Boys\u2019 Schools\u2019 Cricket week title for a record 17th time. This was also the 107th anniversary." },
  { year: 2025, title: "A record 20th title", text: "Mwiri win a record 20th Schools Cricket Week title, unbeaten." },
  { year: 2026, title: "Representing Uganda", text: "Mwiri represent Uganda at the FEASSA Games in Morogoro, Tanzania. The new MOBA Executive adopts \u201CReclaiming Our Greatness\u201D." },
  { year: 2026, title: "Going digital", text: "The association launches its online home." }
];
var history = {
  intro: "From its beginnings as a school for the sons of Busoga chiefs to its place among Uganda\u2019s distinguished institutions, Busoga College Mwiri has shaped generations of leaders, professionals and citizens.",
  chapters: [
    {
      label: "Chapter one \xB7 1911 to 1930",
      title: "The birth of a great institution",
      paragraphs: [
        "The story of Busoga College Mwiri begins in 1911. Founded through the efforts of Basoga princes and chiefs working with the Church Missionary Society, the school first opened in Kamuli as Balangira High School, primarily for the sons of Busoga chiefs. Prince Yosiya Nadiope provided the land.",
        "The early school emphasised discipline and self-reliance, and pupils grew cotton, coffee and rubber to help support the school. In time, admission broadened beyond the families of chiefs.",
        "Under the second headmaster, Reverend A. Harry Brewer (1920 to 1930), plans grew to leave the original, unsuitable site for a permanent home. His advocacy prepared the way for Mwiri Hill."
      ],
      images: [
        { src: "/gallery/archive-thatched-buildings-640.webp", alt: "Pupils outside the early thatched school buildings", caption: "Pupils outside the early thatched school buildings." },
        { src: "/gallery/archive-football-team-restored-640.webp", alt: "The Busoga High School football team", caption: "The Busoga High School football team, from the era when the school carried that name." }
      ]
    },
    {
      label: "Chapter two \xB7 1930 to 1933",
      title: "The move to Mwiri Hill",
      paragraphs: [
        "In 1930, Charles Girling supervised a workforce of some 400 men clearing the forested hill for the new campus. While the buildings went up, the school was housed at King\u2019s College Budo.",
        "In 1933 the school moved permanently to the Hill. The name comes from Muyili, or Muyiri, the local name for the hill. Today the site, in Jinja District near Kakira, covers around 300 acres overlooking the Busoga countryside. Balangira High School became Busoga High School, and then Busoga College Mwiri."
      ]
    },
    {
      label: "Chapter three \xB7 1943 to 1965",
      title: "The Golden Age",
      paragraphs: [
        "The years under Reverend H. G. \u201CJack\u201D Coates, headmaster from 1943 to 1965, are remembered as Mwiri\u2019s Golden Age. The school earned a reputation for academic excellence, discipline, sport and character, and Coates\u2019s 22 years left an enduring legacy.",
        "The Main Hall had opened in 1940, Hannington House opened in 1959 and A Level arrived in 1964. Apollo Milton Obote, a pupil from 1942 to 1948, went on to become Uganda\u2019s first Prime Minister and President. In 1965 Dan N. Okungu became the first African headmaster, and Old Boys came to call Mwiri simply \u201CThe School\u201D."
      ],
      images: [
        { src: "/gallery/archive-wako-1965-640.webp", alt: "Wako House in 1965 with its trophies beneath the school motto", caption: "Wako House, 1965, at the end of the Golden Age, with its haul of trophies beneath the school motto." },
        { src: "/gallery/archive-hannington-1981-640.webp", alt: "Hannington House at the Main Hall in 1981", caption: "Hannington House at the Main Hall, 1981." }
      ]
    }
  ],
  // Only headmasters whose dates are confirmed. TODO: complete the list with the school archive.
  headmastersTitle: "Headmasters through the years",
  headmasters: [
    { name: "Rev. W. B. Gill", note: "First headmaster, 1911 to 1912" },
    { name: "Rev. W. S. R. Russell", note: "Jan 1913 to July 1913" },
    { name: "Rev. C. J. Burden", note: "Jul 1913 to June 1914" },
    { name: "Rev. F. S. Rogers", note: "June 1914 to Oct 1918" },
    { name: "Rev. Allen Wilson", note: "Nov 1918 to Dec 1919" },
    { name: "Rev. A. Harry Brewer", note: "Jan 1920 to Dec 1930" },
    { name: "Rev. K. V. Ball", note: "Jan 1931 to Dec 1931" },
    { name: "Rev. J. S. Butlin,Acting", note: "Jan 1932 to Apr 1933" },
    { name: "Mr. W. W. E. Giles", note: "Jan 1933 to Aug 1935" },
    { name: "Mr. T. W. Harrison", note: "Aug 1935 to Apr 1938" },
    { name: "C. H. Ronald Walker,Acting", note: "Apr 1938 to Dec 1938" },
    { name: "C. H. Ronald Walker", note: "Jan 1939 to Dec 1942" },
    { name: "Rev. F. G. \u201CJack\u201D Coates", note: "Jan 1943 to June 1965" },
    { name: "Dan N. Okungu", note: "From June 1965 to Dec 1967, first African headmaster" },
    { name: "Mr.Y. Y. Okot", note: "Jan 1968 to Feb 1971" },
    { name: "Mr. J. B. Taylor,Acting", note: "Feb 1971 to Dec 1971" },
    { name: "Mr. P. O. Eraku", note: "1972 to 1974" },
    { name: "Mr. E. Y. Fegayo", note: "1974 to 1975" },
    { name: "Keith Mutengu", note: "From 1976 to 1979" },
    { name: "Mr. Waibi, Acting", note: "1979 to 1980" },
    { name: "D. P.Kintu", note: "From 1980 to 1981" },
    { name: "Pithy Ndiko", note: "1981 to 1985" },
    { name: "Mr. G. W. Kayondo", note: "1986 to 1994" },
    { name: "Mr. B. F. Kagawa", note: "1994 to 1995" },
    { name: "Mr. C. W. Kaziba, Acting", note: "1997 to 1998" },
    { name: "G. W. Semivule", note: "From 1998 to 2000" },
    { name: "Mr. D. H. Mulongo, Acting", note: "Jan 2000 to Dec 2000" },
    { name: "Mr. D. P. Kintu ", note: "From 2001 to 2004" },
    { name: "Mr. John Mukubira", note: "From 2005 to 2010" },
    { name: "Mr. George Lule Wamala", note: "2011 to 2014" },
    { name: "Mr. Wilson Charles kaziba", note: "2014 to 2016" },
    { name: "Mr. Micheal Kisaame", note: "From 2017 to 2019" },
    { name: "Mr. Arthur Mbalule", note: "From 2019 to 2024" },
    { name: "Mr. Peter Sibukule", note: "From 2024 to Current" }
  ],
  //headmastersNote: 'The full list of headmasters is being compiled with the school archive.',
  housesIntro: "Named for founders, traditional leaders, missionaries and educators, the houses keep alive the memory of the people who shaped the school. House life has built belonging, discipline, leadership and friendships that last a lifetime.",
  // TODO: confirm each description with the school archive.
  houses: [
    { name: "Brewer", text: "For Rev. A. Harry Brewer, second headmaster (1920 to 1930), who championed the move from Kamuli to Mwiri Hill but died before it was completed." },
    { name: "Coates", text: "For Rev. H. G. \u201CJack\u201D Coates, headmaster from 1943 to 1965, whose tenure is remembered as the Golden Age. Built in 1980." },
    { name: "Hannington", text: "For Bishop James Hannington, an early Anglican bishop killed in Busoga in 1885. Opened by his daughter in 1959." },
    { name: "Nabikamba", text: "For Nabikamba, one of the founding Busoga chiefs." },
    { name: "Nadiope", text: "For Prince Yosiya Nadiope, who gave the original land in Kamuli for Balangira High School in 1911." },
    { name: "Presidents", text: "In honour of the presidents of the Busoga Lukiiko, the council of chiefs, recognising traditional leadership\u2019s part in building the school." },
    { name: "Wako", text: "For Ezekiel Tenywa Wako, the first Kyabazinga of a united Busoga, who helped the school secure its present site." },
    { name: "Willis", text: "For the Rt Rev. John Jamieson Willis, Bishop of Uganda from 1912 to 1934, who helped raise funds for the school." },
    { name: "Wilson", text: "For Rev. C. T. Wilson, one of the first Anglican missionaries to Uganda, who arrived in 1877." }
  ],
  traditions: {
    title: "The spirit of Mwiri",
    paragraphs: [
      "Mwiri\u2019s traditions include the distinctive all-white O Level uniform, the long-running Mpala Magazine, the school songs, prefectural leadership and the roll call known as \u201CWampa\u201D. New Senior One boys were also paired with Senior Three boys for guidance and protection.",
      "These shared experiences create an identity that lasts long after the final term. To be a Mwirian is to belong to a community shaped by service, loyalty and a common history."
    ]
  },
  sport: {
    title: "Sporting excellence",
    stat: "20",
    statLabel: "Schools Cricket Week titles, a record",
    paragraphs: [
      "Sport has long sat alongside learning at Mwiri, from cricket, football and rugby to basketball, athletics and volleyball. In 2025 Mwiri won a record twentieth Schools Cricket Week title without losing a match, with captain Gerald Olipa named leading batsman on 298 runs.",
      "In 2026 the school represented Uganda at the FEASSA Games in Morogoro, Tanzania."
    ],
    image: { src: "/gallery/archive-cricket-team-640.webp", alt: "Mwiri cricketers in whites with their master", caption: "Mwiri cricketers in whites with their master." }
  },
  renewal: {
    title: "Old Boys and the work of renewal",
    paragraphs: [
      "Old Boys have helped sustain the school through fundraising, renovation, sport, mentorship and mobilising alumni at home and abroad, with involvement in school affairs recorded as far back as the late 1960s.",
      "They have supported dormitory improvements, asbestos removal, sanitation works, painting, sports facilities and equipment. Friends of Mwiri UK have also given over many years, and the annual Homecoming keeps the generations connected."
    ]
  },
  sources: "Busoga College Mwiri: History of the School; Mwiri National Contribution; Friends of Mwiri UK (mwiri.sc.ug). Daily Monitor and NBS Sport coverage of the school and its cricket; Uganda Cricket: FEASSA Games 2026."
};
var about = {
  // Short version, shown on the Home page.
  summary: "The Mwiri Old Boys Association (MOBA) brings together everyone who has passed through Busoga College Mwiri. We keep the brotherhood alive, support the school that shaped us, and look after one another across cohorts, branches and borders.",
  // TODO: confirm wording
  // Longer version, shown on the About page. One string per paragraph.
  story: [
    "The Mwiri Old Boys Association (MOBA) brings together generations of Old Boys of Busoga College Mwiri. Our connection to Mwiri does not end when we leave the Hill. It continues through the relationships we build, the heritage we share and the responsibility we carry for one another and our school.",
    "Across cohorts, professions and geographies, MOBA provides a platform to stay connected, share knowledge and opportunities, support fellow Mwirians and contribute to the continued development of Busoga College Mwiri."
  ],
  purpose: "To connect generations of Mwirian brothers and harness the strength of our collective community to advance Mwiri and one another.",
  vision: "A strong and connected Mwirian community, united across generations and committed to the enduring success of Mwiri and each other.",
  mission: "To build an engaged and valuable alumni network that connects Mwirian brothers, creates opportunities to support one another, preserves our shared heritage and mobilises our collective strength in service of Busoga College Mwiri.",
  promise: "Wherever life takes you, you remain connected to Mwiri and to a brotherhood that can make a difference.",
  // Priorities for the 2026–2028 executive. `link` is optional and points to a page on this site.
  priorities: [
    { title: "Academic Excellence & Future Readiness", text: "Support learning, mentorship and opportunities that prepare students for life beyond Mwiri." },
    { title: "Build the Mwiri We Want", text: "Mobilise support for infrastructure, facilities and the long-term development of the school.", link: "/projects", linkLabel: "See our projects" },
    { title: "Competing to Win", text: "Support sports and co-curricular activities that develop talent, teamwork and school pride." },
    { title: "Stronger, Self-Sustaining MOBA", text: "Strengthen membership, participation and the resources needed to serve our community.", link: "/membership", linkLabel: "Become a member" },
    { title: "Get Mwiri Seen", text: "Share our stories, celebrate achievements and raise the visibility of Mwiri and its Old Boys.", link: "/news", linkLabel: "Read the latest news" },
    { title: "Strong Institutions & Accountable Leadership", text: "Strengthen governance, transparency and continuity beyond any one Executive term." }
  ],
  // The school motto, which became Uganda's national motto in 1962.
  motto: {
    lusoga: "Kulwa Katonda n\u2019Eggwanga Lyaffe",
    english: "For God and Our Country",
    note: "Chosen for the school by the Chiefs of Busoga, and adopted in 1962 as Uganda\u2019s national motto, \u201CFor God and My Country\u201D."
  },
  // Pillars (shown as "What we stand for"): a title, a short tagline and one line each.
  values: [
    { title: "Brotherhood", tagline: "Who we are.", text: "The lifelong bond between Mwirian brothers, transcending cohorts, generations, professions and geography." },
    { title: "Heritage", tagline: "What binds us.", text: "Our shared history, traditions, experiences and connection to Busoga College Mwiri." },
    { title: "Service", tagline: "How we contribute.", text: "Giving our time, knowledge, expertise, influence and resources in service of one another and Mwiri." },
    { title: "Progress", tagline: "What we seek to create.", text: "Using our collective strength to create opportunity, strengthen MOBA and contribute to the continued advancement of Mwiri." }
  ],
  // Committees and their mandates. Set `chair` to a name once announced; until then no chair line is shown.
  committees: [
    { name: "Academic Affairs Committee", text: "Supports academic excellence and future readiness at Busoga College Mwiri. Working with the school, the committee identifies learning needs and mobilises Old Boys\u2019 expertise and resources for mentorship, career guidance, learning support and teacher development.", chair: null },
    { name: "PR & Communications Committee", text: "Keeps members informed and strengthens the visibility of MOBA and Mwiri through newsletters, digital platforms, media engagement and storytelling. The committee also safeguards our brand through consistent communication templates and preserves our history through an organised archive.", chair: null },
    { name: "Legal Affairs Committee", text: "Provides legal guidance to protect MOBA\u2019s interests and strengthen its governance. Its work includes reviewing the constitution, policies, contracts and agreements, supporting statutory compliance and advising on legal matters affecting the association.", chair: null },
    { name: "Endowment & Benevolent Fund Committee", text: "Develops sustainable arrangements for long-term investment and member welfare. The committee reviews the existing Endowment Fund and recommends a structured, accountable approach for the future, while establishing a functioning Benevolent Fund with clear contribution, eligibility and support guidelines.", chair: null },
    { name: "Infrastructure Projects Committee", text: "Coordinates the planning and delivery of approved construction, refurbishment and facility improvement projects. Its mandate includes assessing needs, developing project scopes and budgets, mobilising technical expertise and monitoring delivery, quality and progress.", chair: null },
    { name: "Finance Committee", text: "Promotes sound financial management, accountability and the responsible use of MOBA\u2019s resources. The committee coordinates budgeting, financial reporting and expenditure oversight, maintains clear financial records and supports compliance with the association\u2019s financial management and procurement policy.", chair: null },
    { name: "Land Committee", text: "Protects MOBA\u2019s land interests and guides the development and utilisation of its property, with particular attention to the clubhouse. The committee supports tenure documentation, boundary protection and development planning, assists the school in addressing encroachment and explores suitable land investments for future needs.", chair: null },
    { name: "Cohort Engagement Committee", text: "Strengthens connections between MOBA and its cohorts, bringing together older and younger generations of Mwirians. The committee encourages participation, identifies expertise and opportunities within cohorts and engages members in the diaspora so that location and generation do not limit involvement.", chair: null },
    { name: "Sports & Co-curricular Activities Committee", text: "Supports participation, talent development and competitive achievement in sports and co-curricular activities. Working with the school and Old Boys, the committee mobilises expertise, equipment and other support for activities including cricket, rugby, football, basketball, debate, public speaking, music, dance, drama and quiz.", chair: null },
    { name: "Membership Committee", text: "Builds an active and engaged MOBA membership through recruitment, registration and retention. The committee maintains accurate member records, promotes subscriptions, communicates membership benefits and helps members access opportunities to participate in and contribute to the association.", chair: null }
  ],
  // Governance. Put the constitution PDF in /public (for example /moba-constitution.pdf) and set constitutionUrl.
  governance: {
    text: "MOBA is run by an elected executive committee and answers to its members at the Annual General Meeting.",
    // TODO: confirm election cycle and term
    constitutionUrl: null,
    constitutionLabel: "Read the MOBA constitution"
  }
};
var projects = [
  { year: 2025, title: "Gate Project", summary: "The Iconic Gate", status: "Completed" },
  { year: 2022, title: "Mess Reroofing", summary: "Reroofing of the main mess building", status: "Completed" },
  { year: 2024, title: "Chapel Renovation", summary: "Renovation of the chapel", status: "Completed" },
  { year: 2025, title: "Dispensary Renovation", summary: "Renovation of the dispensary by Solida Cohort", status: "Completed" },
  { year: 2025, title: "Teacher Houses", summary: "Renovation of the teacher houses", status: "Completed" },
  {
    year: 2026,
    title: "Basketball Reconstruction",
    summary: "Basketball court reconstruction",
    status: "Ongoing",
    progress: null,
    goal: null,
    raised: null
  },
  // TODO: progress is 0-100, goal and raised are in UGX
  {
    year: 2026,
    title: "Mwiri Development Master Plan",
    summary: "Priority infrastructure that gives future Mwirians a better place to learn.",
    status: "Ongoing",
    progress: null,
    goal: null,
    raised: null
  },
  // TODO: confirm scope, goal and raised
  { year: 2026, title: "MOBA Mentorship Series", summary: "Old Boys giving students mentorship, internships and career guidance. Learn, connect, grow.", status: "Ongoing" }
  // TODO: confirm launch
];
var photos = [
  // AGM 2026 — photos supplied by the association (watermarked 'Mpala Clicks' where shown).
  { id: 206, src: "/gallery/agm-2026-6.webp", thumb: "/gallery/agm-2026-6-640.webp", category: "AGM & meetings", caption: "AGM 2026 \u2014 smiles from the audience", alt: "A smiling member with arms crossed enjoying the AGM", year: 2026, source: "Mpala Clicks", focus: "50% 25%", featured: true },
  { id: 201, src: "/gallery/agm-2026-1.webp", thumb: "/gallery/agm-2026-1-640.webp", category: "AGM & meetings", caption: "AGM 2026 \u2014 members gathered in the hall", alt: "Old Boys in MOBA polo shirts seated in a hall during the AGM", year: 2026, source: "Mpala Clicks", focus: "50% 40%", featured: true },
  { id: 203, src: "/gallery/agm-2026-3.webp", thumb: "/gallery/agm-2026-3-640.webp", category: "AGM & meetings", caption: "AGM 2026 \u2014 following the proceedings", alt: "A senior member in a blue Mwirian polo listening during the AGM", year: 2026, source: "Mpala Clicks", focus: "50% 25%" },
  { id: 204, src: "/gallery/agm-2026-4.webp", thumb: "/gallery/agm-2026-4-640.webp", category: "AGM & meetings", caption: "AGM 2026 \u2014 Old Boys and students together", alt: "Old Boys sitting among students in the audience at the AGM", year: 2026, source: "Mpala Clicks", focus: "50% 35%", featured: true },
  { id: 205, src: "/gallery/agm-2026-5.webp", thumb: "/gallery/agm-2026-5-640.webp", category: "AGM & meetings", caption: "AGM 2026 \u2014 members in attendance", alt: "A member in a Mwirian polo seated at a yellow table in the school hall", year: 2026, source: "Mpala Clicks", focus: "50% 25%" },
  { id: 202, src: "/gallery/agm-2026-2.webp", thumb: "/gallery/agm-2026-2-640.webp", category: "AGM & meetings", caption: "AGM 2026 \u2014 at the high table", alt: "A member in a navy Mwirian polo seated at the high table with a microphone", year: 2026, source: "MOBA", focus: "50% 30%" },
  {
    id: 1,
    src: "/gallery/gate-2025.webp",
    category: "Projects & campus",
    caption: "Busoga College Mwiri\u2019s new main gate \u2014 Photo: Donald Kiirya / New Vision",
    year: 2025,
    source: "New Vision",
    sourceUrl: "https://www.newvision.co.ug/category/education/busoga-college-mwiri-celebrates-114-years-com-NV_221954_082026"
  },
  {
    id: 3,
    src: "/gallery/dedication-2025.webp",
    category: "Projects & campus",
    caption: "Old Boys and clergy at the dedication of the new gate \u2014 Photo: New Vision",
    year: 2025,
    source: "New Vision",
    sourceUrl: "https://www.newvision.co.ug/category/education/busoga-college-mwiri-celebrates-114-years-com-NV_221954_082026"
  },
  {
    id: 4,
    src: "/gallery/refurb-2024.webp",
    category: "Projects & campus",
    caption: "Staff and students during the refurbishment handover \u2014 Photo: Uganda Baati",
    year: 2024,
    source: "Uganda Baati",
    sourceUrl: "https://ugandabaati.com/uganda-baati-supports-busoga-college-mwiri-in-sight-to-refurbish-the-school/"
  },
  {
    id: 5,
    src: "/images/gallery/mwiri-library.jpg",
    category: "Projects & campus",
    caption: "Muljibhai Madhvani Library, Busoga College Mwiri",
    year: 2026,
    source: "MOBA"
  },
  {
    id: 6,
    src: "/images/gallery/moba-alumni-gathering.jpg",
    category: "Projects & campus",
    caption: "MOBA members gathered at Busoga College Mwiri",
    year: 2026,
    source: "MOBA"
  },
  // Reunion at Mwiri, 19 Sept 2026 — 60 curated photos from the association album.
  ...Array.from({ length: 60 }, (_, i) => {
    const n = String(i + 1).padStart(2, "0");
    return {
      id: 100 + i,
      src: `/gallery/2026-reunion/${n}.webp`,
      thumb: `/gallery/2026-reunion/thumbs/${n}.webp`,
      category: "Reunions",
      caption: "Reunion at Mwiri \u2014 19 Sept 2026",
      year: 2026,
      source: "MOBA"
    };
  }),
  // From the archive. Old photographs; add the year, who is pictured and a photo credit as members identify them.
  { id: 301, src: "/gallery/archive-team-1947.webp", thumb: "/gallery/archive-team-1947-640.webp", category: "From the archive", caption: "A Mwiri team with its trophy and masters, about 1947", alt: "Boys in white seated and standing on the steps of a building with two masters, about 1947", year: 1947, focus: "50% 40%" },
  { id: 302, src: "/gallery/archive-wako-1965.webp", thumb: "/gallery/archive-wako-1965-640.webp", category: "From the archive", caption: "Wako House with its trophies, 1965, at the end of the Golden Age", alt: "Members and masters of Wako House posed on the steps with trophies and the school motto above the door", year: 1965, focus: "50% 40%" },
  { id: 303, src: "/gallery/archive-hannington-1981.webp", thumb: "/gallery/archive-hannington-1981-640.webp", category: "From the archive", caption: "Hannington House at the Main Hall, 1981 \u2014 Headmaster Mr Pithy Ndiko is among those pictured", alt: "A large group of Hannington House members on the steps of the Main Hall", year: 1981, focus: "50% 35%" },
  { id: 304, src: "/gallery/archive-cricket-1990s.webp", thumb: "/gallery/archive-cricket-1990s-640.webp", category: "From the archive", caption: "A Mwiri cricket XI in the 1990s", alt: "A Mwiri cricket team in whites, standing and kneeling on the field", focus: "50% 35%" },
  // TODO: add year (date stamp on the photo looks like 96)
  { id: 305, src: "/gallery/archive-cricket-team.webp", thumb: "/gallery/archive-cricket-team-640.webp", category: "From the archive", caption: "A Mwiri cricket team in whites with their master", alt: "Cricketers in whites on the steps of a building beside their master, who holds a bat", focus: "50% 30%" },
  // TODO: add year
  { id: 306, src: "/gallery/archive-football-team-restored.webp", thumb: "/gallery/archive-football-team-restored-640.webp", category: "From the archive", caption: "The Busoga High School football team, from the era when the school carried that name", alt: "A football team seated on wide steps holding a ball, with a caption reading Busoga High School Football Team", focus: "50% 40%" },
  // TODO: add year
  { id: 307, src: "/gallery/archive-thatched-buildings.webp", thumb: "/gallery/archive-thatched-buildings-640.webp", category: "From the archive", caption: "Pupils outside the early thatched school buildings", alt: "Long thatched school buildings with pupils gathered in the distance under a large tree", focus: "50% 50%" }
  // TODO: add year and location
];
var products = [
  { id: "book-lamp-on-a-hill", name: "A Lamp on a Hill", variant: "A centenary history of Busoga College Mwiri, 1911\u20132011, by Rev. Canon Dr. Tom Tuma", category: "Books", price: 5e4, delivery: "physical", image: "/store/book-lamp-on-a-hill.webp" },
  // TODO: confirm price
  { id: "blazer-navy", name: "MOBA Blazer", variant: "Navy with gold buttons and crest pocket", category: "Blazers", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/blazer-navy.webp", preview: true },
  // TODO: confirm price
  { id: "tie-navy", name: "MOBA Old Boys Tie", variant: "Navy with gold stripes and leopard crests", category: "Ties & pins", price: 5e4, delivery: "physical", image: "/store/tie-navy.webp", preview: true },
  { id: "cufflinks-formal", name: "Crest Cufflinks", variant: "Gold-edged enamel leopard shield", category: "Ties & pins", price: 5e4, delivery: "physical", image: "/store/cufflinks-formal.webp", preview: true },
  // TODO: confirm price
  { id: "pin-shield", name: "Lapel Pin", variant: "Enamel leopard shield", category: "Ties & pins", price: 1e4, delivery: "physical", image: "/store/pin-shield.webp", preview: true },
  { id: "tee-white", name: "Heritage Tee", variant: "White with navy and gold trim", category: "T-shirts", price: 8e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/tee-white.webp", preview: true },
  { id: "tee-navy", name: "Heritage Tee", variant: "Signature navy, tone-on-tone leopard", category: "T-shirts", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/tee-navy.webp", preview: true },
  { id: "tee-sash", name: "Stripe Tee", variant: "White and navy with gold sash", category: "T-shirts", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/tee-sash.webp", preview: true },
  { id: "cap-crest-white", name: "Crest Baseball Cap", variant: "Classic white", category: "Caps", price: 7e4, delivery: "physical", image: "/store/cap-crest-white.webp", preview: true },
  { id: "cap-crest-navy", name: "Crest Baseball Cap", variant: "Signature navy", category: "Caps", price: 7e4, delivery: "physical", image: "/store/cap-crest-navy.webp", preview: true },
  { id: "cap-crest-twotone", name: "Crest Baseball Cap", variant: "White and navy two-tone", category: "Caps", price: 5e4, delivery: "physical", image: "/store/cap-crest-twotone.webp", preview: true },
  { id: "trucker-crest-white", name: "Crest Trucker Cap", variant: "White front, navy mesh", category: "Caps", price: 5e4, delivery: "physical", image: "/store/trucker-crest-white.webp", preview: true },
  { id: "trucker-crest-navy", name: "Crest Trucker Cap", variant: "All navy", category: "Caps", price: 5e4, delivery: "physical", image: "/store/trucker-crest-navy.webp", preview: true },
  { id: "trucker-crest-gold", name: "Crest Trucker Cap", variant: "Navy and gold mesh", category: "Caps", price: 5e4, delivery: "physical", image: "/store/trucker-crest-gold.webp", preview: true },
  { id: "trucker-mwiri-white", name: "Mwiri Est. 1911 Trucker", variant: "White and navy", category: "Caps", price: 5e4, delivery: "physical", image: "/store/trucker-mwiri-white.webp", preview: true },
  { id: "trucker-mwiri-navy", name: "Mwiri Est. 1911 Trucker", variant: "Signature navy", category: "Caps", price: 5e4, delivery: "physical", image: "/store/trucker-mwiri-navy.webp", preview: true },
  { id: "trucker-mwiri-gold", name: "Mwiri Est. 1911 Trucker", variant: "White, navy and gold", category: "Caps", price: 5e4, delivery: "physical", image: "/store/trucker-mwiri-gold.webp", preview: true },
  { id: "cap-mwiri-white", name: "Mwiri Est. 1911 Baseball Cap", variant: "Classic white", category: "Caps", price: 5e4, delivery: "physical", image: "/store/cap-mwiri-white.webp", preview: true },
  { id: "cap-mwiri-navy", name: "Mwiri Est. 1911 Baseball Cap", variant: "Signature navy", category: "Caps", price: 5e4, delivery: "physical", image: "/store/cap-mwiri-navy.webp", preview: true },
  { id: "cap-mwiri-khaki", name: "Mwiri Est. 1911 Baseball Cap", variant: "Khaki", category: "Caps", price: 5e4, delivery: "physical", image: "/store/cap-mwiri-khaki.webp", preview: true },
  { id: "bucket-navy", name: "Crest Bucket Hat", variant: "Classic navy", category: "Bucket hats", price: 5e4, delivery: "physical", image: "/store/bucket-navy.webp", preview: true },
  { id: "bucket-white", name: "Crest Bucket Hat", variant: "White", category: "Bucket hats", price: 5e4, delivery: "physical", image: "/store/bucket-white.webp", preview: true },
  { id: "bucket-twotone", name: "Crest Bucket Hat", variant: "Navy with gold brim", category: "Bucket hats", price: 5e4, delivery: "physical", image: "/store/bucket-twotone.webp", preview: true },
  { id: "hoodie-white", name: "Crest Hoodie", variant: "Classic white", category: "Hoodies & gilets", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/hoodie-white.webp", preview: true },
  { id: "hoodie-navy", name: "Mwiri Est. 1911 Hoodie", variant: "Signature navy", category: "Hoodies & gilets", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/hoodie-navy.webp", preview: true },
  { id: "hoodie-twotone", name: "Crest Hoodie", variant: "Navy with white sleeves", category: "Hoodies & gilets", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/hoodie-twotone.webp", preview: true },
  { id: "gilet-navy", name: "Crest Gilet", variant: "Signature navy", category: "Hoodies & gilets", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/gilet-navy.webp", preview: true },
  { id: "gilet-white", name: "Crest Gilet", variant: "Classic white", category: "Hoodies & gilets", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/gilet-white.webp", preview: true },
  { id: "gilet-mwiri", name: "Mwiri Est. 1911 Gilet", variant: "Navy with gold lining", category: "Hoodies & gilets", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/gilet-mwiri.webp", preview: true },
  { id: "gilet-twotone", name: "Crest Gilet", variant: "Navy, white and gold", category: "Hoodies & gilets", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/gilet-twotone.webp", preview: true },
  { id: "vest-navy", name: "Running Vest", variant: "Classic navy", category: "Running vests", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/vest-navy.webp", preview: true },
  { id: "vest-white", name: "Running Vest", variant: "Classic white", category: "Running vests", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/vest-white.webp", preview: true },
  { id: "vest-navy-modern", name: "Running Vest", variant: "Modern navy, gold piping", category: "Running vests", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/vest-navy-modern.webp", preview: true },
  { id: "vest-white-sporty", name: "Running Vest", variant: "Sporty white, navy panels", category: "Running vests", price: 5e4, delivery: "physical", sizes: "S, M, L, XL, XXL", image: "/store/vest-white-sporty.webp", preview: true },
  { id: "bag-gym", name: "Crest Gym Bag", variant: "Navy with gold zips", category: "Bags", price: 5e4, delivery: "physical", image: "/store/bag-gym.webp", preview: true },
  { id: "bag-backpack", name: "Crest Backpack", variant: "Navy with gold zips", category: "Bags", price: 5e4, delivery: "physical", image: "/store/bag-backpack.webp", preview: true },
  { id: "bag-string", name: "Crest String Bag", variant: "Navy", category: "Bags", price: 5e4, delivery: "physical", image: "/store/bag-string.webp", preview: true },
  { id: "mug-white", name: "Crest Mug", variant: "Classic white", category: "Mugs & bottles", price: 5e4, delivery: "physical", image: "/store/mug-white.webp", preview: true },
  { id: "mug-navy", name: "Mwiri Est. 1911 Mug", variant: "Signature navy", category: "Mugs & bottles", price: 5e4, delivery: "physical", image: "/store/mug-navy.webp", preview: true },
  { id: "mug-twotone", name: "Crest Mug", variant: "White and navy two-tone", category: "Mugs & bottles", price: 5e4, delivery: "physical", image: "/store/mug-twotone.webp", preview: true },
  { id: "mug-lid", name: "Premium Lid Mug", variant: "Navy with bamboo lid", category: "Mugs & bottles", price: 5e4, delivery: "physical", image: "/store/mug-lid.webp", preview: true },
  { id: "thermos-navy", name: "Mwiri Est. 1911 Thermos", variant: "Signature navy", category: "Mugs & bottles", price: 5e4, delivery: "physical", image: "/store/thermos-navy.webp", preview: true },
  { id: "thermos-white", name: "Mwiri Est. 1911 Thermos", variant: "Classic white", category: "Mugs & bottles", price: 5e4, delivery: "physical", image: "/store/thermos-white.webp", preview: true },
  { id: "thermos-minimal", name: "Crest Thermos", variant: "Minimalist navy", category: "Mugs & bottles", price: 5e4, delivery: "physical", image: "/store/thermos-minimal.webp", preview: true },
  { id: "bottle-sport", name: "Mwiri Est. 1911 Water Bottle", variant: "Navy sport cap", category: "Mugs & bottles", price: 5e4, delivery: "physical", image: "/store/bottle-sport.webp", preview: true },
  { id: "bottle-twotone", name: "Crest Water Bottle", variant: "White and navy two-tone", category: "Mugs & bottles", price: 5e4, delivery: "physical", image: "/store/bottle-twotone.webp", preview: true },
  { id: "bottle-clear", name: "Mwiri Est. 1911 Water Bottle", variant: "Clear", category: "Mugs & bottles", price: 5e4, delivery: "physical", image: "/store/bottle-clear.webp", preview: true }
];
var tiers = [
  { id: "annual", name: "Annual Member", price: 5e4, period: "year", perks: ["Membership register listing", "Event invitations", "Digital membership card", "Voting rights at MOBA general meetings"] },
  { id: "life", name: "Life Member", price: 101e4, period: "one-off", perks: ["Lifetime membership", "Name on the Life Members roll", "MOBA tie and pin", "Voting rights at MOBA general meetings"] }
];
var news = [
  { date: "2026-12-05", category: "Meeting", title: "Annual General Meeting", place: "Venue TBC", excerpt: "Replace with details of the meeting." },
  { date: "2026-11-14", category: "Reunion", title: "Old Boys Reunion", place: "Venue TBC", excerpt: "Replace with details of the reunion." },
  // Keeps its original web address (slug) so links already shared still work.
  {
    date: "2026-09-19",
    slug: "2026-09-19-reunion-and-book-launch-at-mwiri",
    category: "Reunion",
    title: "Mwirians return to the Hill for the 115 Years Homecoming, Legacy Edition",
    place: "Busoga College Mwiri",
    excerpt: "Old Boys from across the generations came back to the Hill on Saturday 19 September 2026 for the MOBA Annual General Meeting and the Mwiri 115 Years Homecoming, Legacy Edition. The theme was \u201CReshaping Our Infrastructure for Generations\u201D.",
    body: [
      "The day brought together several former MOBA Presidents, including Robert Kisubi, Dr Daniel R. Ruhweza and Edward Gibson Nangono. They were joined by Dr Herbert Kyeyemwa, Dr Tom Tuma, Rev Grace Tino (Deputy Head Teacher) and Steven Kazungu, Chairman of the Busoga College Mwiri Parents Teachers Association (BUCOMPTA).",
      "There were speeches, the launch of \u201CA Lamp on a Hill\u201D, choir performances and a shared meal.",
      "The AGM also marked a change of leadership. The new MOBA Executive for 2026 to 2028 took office under President Sam Hooper, succeeding Daniel Mushabe. Fellow alumni associations sent their congratulations, among them the Gayaza Old Girls Association and the Trinity College Nabbingo Old Girls Association, which also paid tribute to the outgoing President.",
      "Kulwa Katonda N\u2019Eggwanga Lyaffe.",
      "Source: MOBA Facebook group."
    ],
    image: "/gallery/2026-reunion/34.webp",
    link: { label: "Browse the reunion photos", to: "/gallery" }
  },
  { date: "2026-08-10", category: "News", title: "MOBA launches its new website", place: "", excerpt: "The association now has an online home for news, history and memorabilia." },
  {
    date: "2026-08-01",
    /* month only */
    category: "News",
    title: "MOBA UK President Alex Menya MBE donates cricket kit",
    place: "Busoga College Mwiri",
    excerpt: "Alex Menya MBE, formerly of Brewer House, has donated two full kitbags of cricket equipment to Busoga College Mwiri.",
    body: [
      "Alex was elected President of the MOBA UK Chapter in September 2025. He\u2019s a serving officer in the British Army and a sports administrator, and he excelled at both cricket and volleyball during his time at Mwiri. The school thanked him for his long-running support for sport on the Hill.",
      "Source: MOBA Facebook group."
    ],
    image: "/news/alex-menya-2026.webp",
    imageAlt: "Alex Menya MBE in British Army mess dress",
    link: { label: "See the original post", to: "https://www.facebook.com/groups/139537572771937/posts/28164461116519540/" }
  },
  {
    date: "2026-07-25",
    category: "News",
    title: "Film stars headline the MOBA Mentorship Series 2026",
    place: "Busoga College Mwiri",
    excerpt: "MOBA\u2019s mentorship programme brought the creative industry to the Hill on 25 July 2026.",
    body: [
      "Award-winning actor, producer and director Mathew Nabwiso and actress, producer and scriptwriter Eleanor Nabwiso spoke to students alongside MOBA Vice President Joel Isabirye and Deputy Headmaster Emmanuel Iputo. The session encouraged students to find their talents, chase their ambitions and take the opportunities opening up in film and the arts.",
      "Source: MOBA Facebook group."
    ],
    link: { label: "See the original post", to: "https://www.facebook.com/groups/139537572771937/posts/27913540114944976/" }
  },
  {
    date: "2025-11-01",
    category: "Project",
    title: "Old Boys deliver Mwiri\u2019s new main gate at the 114th Homecoming",
    place: "Busoga College Mwiri",
    excerpt: "Mwiri has a new front door. At the Grand Mwiri 114 Homecoming on 1 November 2025, the Mwiri Old Boys Association unveiled the school\u2019s new main gate, a multi-million-shilling project paid for entirely by Old Boys, families and cohorts.",
    body: [
      "The fundraiser ran for more than a year under the banner \u201CGuardians of Mwiri\u2019s Legacy\u201D. Donors of UGX 1 million or more joined the \u201C1 Million Elite Club\u201D, whose names will be engraved on the gate. By late October 2025, MOBA reported UGX 117,270,000 received, with more pledged. Whole cohorts pitched in alongside individuals, including Solida (Class 1995 to 2000), Salvo and Shadow.",
      "Chief guest Commissioner Joseph Kiwanuka Mukibi, in charge of Urban Roads at the Ministry of Works and Transport, praised the gate as \u201Cwonderful\u201D. He committed the Ministry to a third phase of road works on campus. That phase began in January 2026: 2 km of internal roads running from the Upper School staff quarters past Brewer, Coates, Wako, Wilson and Willis Houses up to Nadiope House.",
      "Head teacher Peter Sibukule thanked MOBA and said the school now wants to focus on academics. Retiring Bishop Paul Samson Naimanhye of Busoga Diocese said MOBA\u2019s efforts had \u201Cresurrected\u201D the school.",
      "Source: MOBA Facebook group."
    ],
    image: "/news/iconic-gate-2025.webp",
    imageAlt: "Mwiri\u2019s new Iconic Gate lit up at night",
    link: { label: "See the original post", to: "https://www.facebook.com/groups/139537572771937/posts/25220720627560285/" }
  },
  {
    date: "2025-08-01",
    category: "Cohort",
    series: "Cohort spotlight",
    title: "Class of 1985 to 1991 gives 140 chairs to the Mwiri Chapel",
    place: "Busoga College Mwiri",
    excerpt: "The 1985 to 1991 cohort has given 140 chairs to the Mwiri Chapel.",
    body: [
      "Cohort head David Kasozi Kibuuka led the delivery and handed the chairs to Headmaster Peter Sibukule, with MOBA Publicity Secretary Rodney Mugisha present. It\u2019s one of a growing number of cohort-led gifts to the Hill, and a reminder that one class pulling together can change a building that every student uses.",
      "Source: MOBA Facebook group."
    ],
    image: "/news/chapel-chairs-2025.webp",
    imageAlt: "Cohort members with the new chapel chairs",
    link: { label: "See the original post", to: "https://www.facebook.com/groups/139537572771937/posts/24320279647604392/" }
  },
  {
    date: "2025-07-01",
    /* month only */
    category: "News",
    title: "Hannington House wins Sports Day for the second year running",
    place: "Busoga College Mwiri",
    excerpt: "Hannington House are Mwiri Sports Day champions for the second year in a row.",
    body: [
      "The trophy was presented by former MOBA President and Board Chairman Robert Kisubi, PTA Chairman Steven Wakasenza and MOBA Vice President Joel Isabirye. The outgoing Sports Prefect, Cyprian Bamwoze, is also from Hannington and is the third generation of the Bishop Cyprian Bamwoze family. Known as the House of Bishops, Hannington is named after Bishop James Hannington and has produced two bishops of its own: Cyprian Bamwoze and Misaeri Kauma.",
      "Source: MOBA Facebook group."
    ],
    link: { label: "See the original post", to: "https://www.facebook.com/groups/139537572771937/posts/24161740893458269/" }
  },
  {
    date: "2025-04-11",
    category: "Cohort",
    series: "Cohort spotlight",
    title: "Solida delivers for the 2025 AGM",
    place: "Busoga College Mwiri",
    excerpt: "On the eve of the MOBA Annual General Meeting on 12 April 2025, Samuel Mbabazi Hooper and Solida, the Class of 1995 to 2000, met their pledge and delivered 1,000 bottles to the Hill for the day.",
    body: [
      "Solida also gave UGX 5 million to the Iconic Gate fund, one of the largest cohort contributions.",
      "Source: MOBA Facebook group."
    ],
    image: "/news/solida-agm-2025.webp",
    imageAlt: "A MOBA bottle with the Solida 95 label",
    link: { label: "See the original post", to: "https://www.facebook.com/groups/139537572771937/posts/9713013288757603/" }
  },
  {
    date: "2024-07-01",
    /* month only */
    category: "Project",
    title: "Uganda Baati backs asbestos removal at Mwiri",
    place: "Busoga College Mwiri",
    excerpt: "MOBA President Daniel Mushabe and MOBA Environmentalist Michael Bageya met Ian Rumanyika, Head of External and Corporate Affairs at Uganda Baati, to follow up on removing asbestos roofing at Mwiri.",
    body: [
      "Uganda Baati has supported the school by removing asbestos sheets from the teachers\u2019 houses. MOBA\u2019s aim is to clear all asbestos from the Hill.",
      "Source: MOBA Facebook group."
    ],
    link: { label: "See the original post", to: "https://www.facebook.com/groups/139537572771937/posts/8016743975051218/" }
  }
];
var archives = [
  // { year: 2019, category: 'Minutes', title: 'Annual General Meeting minutes', summary: 'Minutes of the 2019 AGM.', file: '/archives/agm-2019-minutes.pdf', size: '1.2 MB' },
];
var prominentMwirians = [
  // Portraits are publicly sourced. Please confirm reuse permission before launch.
  // `cohort` is only set where the start year is known; add it (and cohortName / houses) as members confirm.
  { name: "Apollo Milton Obote", field: "Public service & politics", knownFor: "Uganda\u2019s first Prime Minister and later President", cohort: "1942", photo: "/mwirians/obote.webp", deceased: true },
  { name: "Ruhakana Rugunda", field: "Public service & politics", knownFor: "Former Prime Minister of Uganda", photo: "/mwirians/rugunda.webp" },
  { name: "William Gabula Nadiope IV", field: "Faith & community", knownFor: "Kyabazinga of Busoga", photo: "/mwirians/nadiope.webp" },
  // TODO: confirm field (cultural leadership)
  { name: "Samwiri Wako Wambuzi", field: "Law & justice", knownFor: "Three-time Chief Justice of Uganda", photo: "/mwirians/wambuzi.webp" },
  { name: "Fred Egonda-Ntende", field: "Law & justice", knownFor: "Chief Justice of Seychelles (2009\u20132014) and Justice of Uganda\u2019s Court of Appeal", photo: "/mwirians/ntende.webp" },
  { name: "George Kanyeihamba", field: "Law & justice", knownFor: "Justice of the Supreme Court of Uganda and former Attorney General", photo: "/mwirians/kanyeihamba.webp", deceased: true },
  { name: "Francis Joash Ayume", field: "Public service & politics", knownFor: "Speaker of Uganda\u2019s 6th Parliament (1998\u20132001) and Attorney General", photo: "/mwirians/ayume.webp", deceased: true },
  { name: "Dr. Yefusa Okullo Epak", field: "Public service & politics", knownFor: "Former Member of Parliament and Government Chief Planner", photo: "/mwirians/epak.webp" },
  // TODO: confirm role and spelling of the surname
  { name: "Barnabas Nawangwe", field: "Education & academia", knownFor: "Professor and academic", photo: "/mwirians/nawangwe.webp" },
  // TODO: confirm the role line
  { name: "Andrew Mwenda", field: "Arts & media", knownFor: "Journalist", photo: "/mwirians/mwenda.webp" },
  { name: "Daniel Kalinaki", field: "Arts & media", knownFor: "Journalist", photo: "/mwirians/kalinaki.webp" }
];
var cohorts = [
  { year: 1988, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1989, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1990, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1991, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1992, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1993, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1994, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1995, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1996, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1997, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1998, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 1999, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2e3, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2001, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2002, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2003, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2004, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2005, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2006, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2007, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2008, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2009, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2010, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2011, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2012, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2013, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2014, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2015, contact: "Cohort coordinator", email: null, whatsapp: null },
  { year: 2016, contact: "Cohort coordinator", email: null, whatsapp: null }
];
var leadersTerm = "2026\u20132028";
var leaders = [
  {
    name: "Sam Hooper",
    role: "President",
    cohort: "1995",
    cohortName: "Solida",
    houses: ["Hannington", "Wilson"],
    photo: "/leaders/sam-hooper.webp",
    bio: [
      "Sam is a seasoned marketer with extensive experience leading marketing teams in the fast-moving consumer goods (FMCG) sector. He brings expertise in strategy, brand building and team leadership to his role as MOBA President.",
      "For over a decade, Sam has supported Mwiri through donations, community initiatives and school development projects. His contributions include chairing the Homecoming organising committee, spearheading the school dispensary refurbishment and, most recently, chairing the basketball court reconstruction initiative. As President, he is focused on strengthening the brotherhood and mobilising collective support to reclaim Mwiri\u2019s greatness."
    ]
  },
  {
    name: "Collins Hinamundi",
    role: "Vice President",
    cohort: "2004",
    cohortName: "Blue Dollar",
    houses: ["Hannington"],
    photo: "/leaders/collins-hinamundi.webp",
    focus: "50% 50%",
    bio: [
      "Collins Hinamundi is a seasoned Product Marketing professional with over 14 years of experience across telecommunications and media. He specialises in product strategy, market development and brand growth. He is passionate about sustainability, long-term value creation and building systems that deliver lasting impact beyond immediate gains.",
      "As Vice President of MOBA, Collins brings a strategic, forward-looking perspective focused on strengthening alumni engagement, mobilising collective resources and championing sustainable solutions that secure Mwiri\u2019s future. He believes in building institutions that can thrive for generations through shared ownership, strategic investment and a strong sense of brotherhood."
    ]
  },
  {
    name: "Arthur Abaliwano",
    role: "Secretary General",
    cohort: "2003",
    cohortName: "Kombora",
    houses: ["Waako"],
    photo: "/leaders/arthur-abaliwano.webp",
    bio: [
      "Arthur Abaliwano is a lawyer with over 10 years of professional experience and a proud son of Mwiri. His contribution to the Mwiri community reflects a passion for bringing people together, strengthening connections and turning shared aspirations into meaningful action.",
      "As the founding Chairman of the Mwiri League, Arthur has championed a platform that brings Mwirians together through sport, fellowship and a shared commitment to their alma mater. He has also spearheaded initiatives in support of Mwiri, including the Mwiri Insurance Scheme and the Mwiri Oval Construction Project, demonstrating his commitment to both the welfare of the brotherhood and the development of the school.",
      "As Secretary General, Arthur\u2019s focus is on harnessing the full potential of the brotherhood: growing MOBA\u2019s membership, encouraging active participation and strengthening the connections that unite Mwirians across generations."
    ]
  },
  {
    name: "Francis Obbo",
    role: "Assistant Secretary General",
    cohort: "2004",
    cohortName: "Blue Dollar",
    houses: ["Nadiope"],
    photo: "/leaders/francis-obbo.webp",
    bio: [
      "Francis Obbo is an accomplished legal professional and a dedicated alumnus who currently serves as the Assistant Secretary of the Old Boys Association. With over 10 years of experience as a practicing lawyer, he brings a wealth of legal expertise, organizational governance, and strategic leadership to the association.",
      "He leverages his exceptional mobilization skills to actively engage, inspire, and rally members across all graduating cohorts, bridging the gap between older and younger generations.",
      "Together with his boss the Hon, Secretary they are driving the modernization of the association by spearheading the creation and maintenance of a fully digitized members register, ensuring seamless communication and networking."
    ]
  },
  {
    name: "Samson Kakoma",
    role: "Treasurer",
    cohort: "2002",
    cohortName: "Atletico Muniga",
    houses: ["Presidents"],
    photo: "/leaders/samson-kakoma.webp",
    bio: [
      "Kakoma Kakos Samson is a businessman with a strong commitment to alumni leadership, sports development and community building. He has actively contributed to Mwiri through alumni mobilisation, the Mwiri League, the basketball court reconstruction initiative, the Mwiri Gate Project and the Mwiri Funeral Insurance Plan.",
      "Having served as Assistant Treasurer during the 2024\u20132026 term, Kakos brings experience in financial management and resource mobilisation to his current role. As Treasurer, he is committed to transparency, accountability and building a financially sustainable MOBA that unites Old Boys and advances Mwiri\u2019s development."
    ]
  },
  {
    name: "Davis Lado",
    role: "Assistant Treasurer",
    cohort: "2005",
    cohortName: "Lukambwe",
    houses: ["Waako"],
    photo: "/leaders/davis-lado.webp",
    bio: [
      "Davis Lado is a Professional Accountant with over 10 years of professional experience and a proud son of Mwiri.",
      "His contribution to the Mwiri community reflects a passion for bringing people together, strengthening connections, and turning shared aspirations into meaningful action.",
      "As Assistant Hon. Treasurer of MOBA, Davis brings valuable accounting expertise and financial management experience to support sound financial decision-making and the successful implementation of the Association\u2019s strategic initiatives. He is committed to promoting financial transparency, accountability, prudent resource management, and timely financial reporting to ensure members remain informed and confident in how the Association\u2019s resources are managed.",
      "In addition to his treasury responsibilities, Davis serves on the MOBA Academic Committee, contributing to initiatives that promote academic excellence and support the continued growth and development of the Mwiri community.",
      "Through these roles, Davis is committed to strengthening MOBA\u2019s financial stewardship, advancing its strategic objectives, and preserving the values and legacy of Mwiri for current and future generations."
    ]
  },
  {
    name: "Henry Mugisha Rodney",
    role: "Publicity Secretary",
    cohort: "1988",
    cohortName: "Ruga Ruga",
    houses: ["Coates"],
    photo: "/leaders/rodney-mugisha.webp",
    bio: [
      "Henry Mugisha Rodney is a banker and insurer by profession, and a risk adviser, digital strategist and brand influencer. He has played an active role in the Mwiri community and MOBA for many years.",
      "In 2011, Rodney served as Chief Mobiliser for the Old Boys\u2019 Mwiri 100 celebrations. He later chaired Mwiri Cricket Club during its time in the national league from 2011 to 2016. As team manager, he helped Busoga College Mwiri win ten National Cricket Week trophies. The Uganda Cricket Association named him Manager of the Year in 2014 and runner-up in 2015.",
      "Rodney has served as MOBA Publicity Secretary since 2014. He has also worked with the executive and the Mwiri brotherhood on a range of initiatives, including school projects launched in 2015, the sold-out 2017 Mwiri Endowment Fund Dinner, and the introduction of Mwirian-branded merchandise. In 2017, he and MOBA President Dr Patrick Ibembe invited the Kyabazinga of Busoga to attend a Mwiri homecoming as Chief Guest.",
      "His contributions have included helping secure recognition for Paramount Chief Yosia Nadiope, who established the school, and mobilising support for the Mess Roofing Drive, the MOBA Life Membership campaign and the Mwiri Gate Project in 2024."
    ]
  },
  {
    name: "Chris Mwanja",
    role: "Executive Member",
    cohort: "2001",
    cohortName: "Buliti",
    houses: ["Hannington"],
    photo: "/leaders/chris-mwanja.webp",
    bio: [
      "Chris Mwanja is an Electronics and Communication Engineer and web developer, and a proud Mwirian from Hannington House. He brings the discipline and attention to detail of his engineering profession to his service within MOBA.",
      "Chris served as Chairman of the Mwiri League for the 2024\u20132025 term, where he helped coordinate alumni sporting activities and strengthen engagement across cohorts. He also sits on the Mwiri Basketball Reconstruction Committee, where he has been directly involved in driving the revival of competitive basketball at the school.",
      "As an Executive Committee member, Chris is committed to serving Mwiri with the same dedication he has shown to date."
    ]
  },
  {
    name: "Arthur Kyagaba",
    role: "Executive Member",
    cohort: "2003",
    cohortName: "Kombora",
    houses: ["Hannington"],
    photo: "/leaders/arthur-kyagaba.webp",
    bio: [
      "Arthur is a Procurement Professional and a Businessman - Luba Modern Market which offer low-cost commercial space for low-income earners and LMM Media which offers digital visual advertising services to businesses.",
      "His passion for MOBA and Mwiri reflects in being a founding Vice Chairman of Mwiri League; Chairman Electoral Commission Mwiri League; Founding member of the MOBA Academic Committee since 2023; Member of Mwiri Cricket Committee; Member of Mwiri Cricket Oval Development Project and an advocate of change in the academic space of Mwiri since 2020",
      "As a Committee member; his desire is self sustainability of MOBA and Mwiri League, Transparency in service delivery and Support academic improvement strategies"
    ]
  },
  {
    name: "Joshua Bizimungu",
    role: "Executive Member",
    cohort: "2011",
    cohortName: "Shadow",
    houses: ["Willis"],
    photo: "/leaders/joshua-bizimungu.webp",
    bio: [
      "Joshua Bizimungu is a Management Analyst in Uganda\u2019s Ministry of Public Service. He brings experience in leadership, public administration, organisational management and alumni mobilisation.",
      "Joshua served as President of the MOBA Makerere Chapter and MOBA Special Envoy for Asia, Joshua chaired the 2024 MOBA Homecoming Organizing Committee, which attracted thousands of attendees. A former School Volleyball Captain and Entertainment Prefect, he has also coached Mwiri\u2019s volleyball team and continues to champion alumni engagement, sports development and the Mwiri spirit. As Chief Whip, he is committed to strengthening campus mobilization and active participation in MOBA."
    ]
  },
  {
    name: "Allan Senyonga",
    role: "Executive Member",
    cohort: "1995",
    cohortName: "Solida",
    houses: ["Wilson"],
    photo: "/leaders/allan-senyonga.webp",
    focus: "50% 50%",
    bio: [
      "Allan is seasoned media and communications practitioner with a wealth of experience from around the East African region. He has been an active member on various MOBA platforms as a mobilizer and advisor on various aspects aimed at bringing old boys together and improving on their welfare and networking capacities.",
      "Through his passion for MOBA and Mwiri, Allan was one of the founder members of the Solida Investment Club and has remained a key mobiliser, administrator and treasurer at the cohort level for various projects and initiatives undertaken by his classmates. ",
      "As a Committee member he is determined to support the current MOBA leadership to achieve its goals while enhancing the spirit of brotherhood nurtured at the great school, Mwiri."
    ]
  },
  {
    name: "Godfrey Mazige",
    role: "Executive Member",
    cohort: "2017",
    cohortName: "Wampa",
    houses: ["Wilson"],
    photo: "/leaders/godfrey-mazige.webp",
    bio: [
      "Mazige Godfrey is a finalist at Makerere University Business School pursuing a Bachelor\u2019s degree in Marketing. He serves on the Executive Committee of the Mwiri Old Boys Association (MOBA) and has interests in leadership, marketing, networking and community development. He is passionate about strengthening alumni relationships and encouraging youth participation.",
      "He advocates for unity, inclusivity, mentorship and active participation within MOBA. He is committed to connecting recent and older alumni and supporting initiatives that contribute to Mwiri\u2019s continued development."
    ]
  }
];
var pastLeaders = [
  { group: "Presidents", name: "Rev. Canon John Maynard Mwavu Waibale", role: "President", period: "1930 to 1950", note: "The first black Archdeacon of Busoga. MOBA\u2019s longest-serving leader.", photo: "/leaders/rev-waibale.webp" },
  { group: "Presidents", name: "Edward Gibson Nangono", role: "President", period: "Term to be confirmed", photo: "/leaders/edward-gibson-nangono.webp" },
  { group: "Presidents", name: "Robert Kisubi", role: "President", period: "Term to be confirmed", note: "Later Chairman of the Board of Governors.", photo: "/leaders/robert-kisubi.webp" },
  { group: "Presidents", name: "Tony Otoa", role: "President", period: "Until April 2018", photo: "/leaders/tony-otoa.webp" },
  { group: "Presidents", name: "Dr Patrick Ibembe", role: "President", period: "From April 2018", house: "Brewer", note: "\u201CA school is as great as its alumni.\u201D", photo: "/leaders/patrick-ibembe.webp" },
  { group: "Presidents", name: "Dr Daniel R. Ruhweza", role: "President", period: "Until April 2024", photo: "/leaders/daniel-ruhweza.webp" },
  { group: "Presidents", name: "Dan Mushabe", role: "President", period: "April 2024 to September 2026", note: "Elected at the April 2024 AGM. Led the Iconic Gate project.", photo: "/leaders/dan-mushabe.webp" },
  { group: "Patrons", name: "Dr Apollo Milton Obote", role: "Patron", house: "Willis", photo: "/mwirians/obote.webp" },
  { group: "Patrons", name: "Rt Hon Dr Ruhakana Rugunda", role: "Patron", house: "Brewer", photo: "/mwirians/rugunda.webp" },
  { group: "Chapters", name: "David Martyn Kirunda", role: "MOBA UK, first President", house: "Brewer", photo: "/leaders/david-martyn-kirunda.webp" },
  { group: "Chapters", name: "Joshua Bizimungu", role: "MOBA Makerere chapter", period: "2019", house: "Willis", photo: "/leaders/joshua-bizimungu.webp" }
];
var lifeMembers = [
  "Boniface Egwoku",
  "Daniel Mushabe",
  "Dr Daniel Obua",
  "Daudi Kakire",
  "Dennis Raymond Musumba",
  "Dr David Nsiyona",
  "Dr Herbert Kyeyamwa",
  "Dr Otim Daniel",
  "Dr Daniel R. Ruhweza",
  "Rt Hon Dr Ruhakana Rugunda",
  "Edward Mishambi",
  "Solomon Ishagara",
  "Eng. James Moses Omara",
  "CPA Frederick Kibbedi",
  "Justice Fred Egonda Ntende",
  "Gabula Charles",
  "Gibson Edward Nangono",
  "Godfrey Lule",
  "Arch Tom Kajumba",
  "Guy Lutaaya Kimbowa",
  "Dr Ibrahim Okumu",
  "Eng. Isaac Menya",
  "Jackson Ssempala",
  "John Kakungulu Walugembe",
  "Joshua Kakaire Kibedi",
  "Joshua Wako Nabeta",
  "Kirunda Kakaire",
  "Hon Martin Wandera",
  "Royal Emmanuel Baguma",
  "Tonny Bamuteeze",
  "Eng. Dr Jimmy Muwuluke Zikusooka",
  "Mzee William Kyeyamwa",
  "Owek. Robert Waggwa Nsibirwa",
  "Paul Henry Muzaale",
  "Peter Kazindu Wafula",
  "Peter Ssenteza",
  "Prof. Yoswa Mbulalina",
  "Prof. Barnabas Nawangwe",
  "Robert Kisubi James",
  "Richard Ruganda",
  "Moses Mulongo",
  "Titus Nsubuga",
  "Gordon Kamese Wamara",
  "CPA George Egaddu",
  "Prof. Sam Tulya-Muhika",
  "Abbey Mawerere",
  "Eng. Andrew Festus Kagoda",
  "Rodney Twagarukaho",
  "George William Barugahare",
  "Samuel Mbabazi Hooper",
  "Dr Lubega David",
  "Eng Maurice Robert Kairania",
  "Eng Tom Kisubi",
  "Humphrey Wakibi",
  "Rev. Dr Abel Wankuma Kibbedi",
  "Dennis Enap Adim",
  "Benon Moses Kigenyi",
  "Moses Moya Ngati",
  "Solomon Musenze",
  "Ronnie Alinda",
  "Ivan Colline Mugisha",
  "Moses Dhatemwa",
  "Capt Aziz Sentamu"
];
var items = /* @__PURE__ */ __name2((st, kind) => st.rows.filter((r) => r.kind === kind && r.data).map((r) => ({ ...r.data, _id: r.id })), "items");
function build(st) {
  const managed = /* @__PURE__ */ __name2((kind) => Boolean(st && st.managed.includes(kind)), "managed");
  const list = /* @__PURE__ */ __name2((kind, fallback) => managed(kind) ? items(st, kind) : fallback, "list");
  const settings = managed("setting") ? st.rows.find((r) => r.kind === "setting" && r.key === "site")?.data || {} : {};
  const site2 = { ...site, ...settings, social: { ...site.social, ...settings.social || {} } };
  if (!Array.isArray(site2.donate)) site2.donate = site.donate;
  const aboutRow = st?.rows?.find((r) => r.kind === "about" && r.key === "about");
  const about2 = managed("about") ? aboutRow?.data || about : about;
  const fallbackLifeMembers = lifeMembers.map((name) => ({ name }));
  return {
    site: site2,
    stats: about2.stats || stats,
    leadersTerm: settings.leadersTerm || leadersTerm,
    news: list("news", news),
    photos: managed("photo") ? items(st, "photo").map((p) => ({ ...p, id: p._id })) : photos,
    projects: list("project", projects),
    leaders: list("leader", leaders),
    pastLeaders: list("past_leader", pastLeaders),
    prominentMwirians: list("mwirian", prominentMwirians),
    archives: list("archive", archives),
    timeline: list("timeline", timeline),
    history: { ...history, headmasters: list("headmaster", history.headmasters) },
    about: about2,
    products: list("product", products),
    tiers: list("membership_plan", tiers),
    lifeMembers: list("life_member", fallbackLifeMembers),
    cohorts: list("cohort", cohorts)
  };
}
__name(build, "build");
__name2(build, "build");
var projectSpotlights = [
  {
    id: "basketball-court",
    projectTitle: "Basketball Reconstruction",
    title: "The new Mwiri basketball court",
    eyebrow: "Project spotlight",
    tag: "Artist's impressions",
    description: "Concept views of a full-size court in Mwiri colours, with backboards and floodlighting. Final scope, timing and funding details will be added when confirmed.",
    supportProject: "Basketball Reconstruction",
    images: [
      { src: "/projects/court-perspective.webp", alt: "Artist's impression of the full Mwiri basketball court", caption: "Full-court perspective", concept: true },
      { src: "/projects/court-aerial.webp", alt: "Aerial artist's impression of the basketball court layout", caption: "The court from above", concept: true },
      { src: "/projects/court-sideline.webp", alt: "Artist's impression looking along the basketball court sideline", caption: "View from the sideline", concept: true },
      { src: "/projects/court-baseline.webp", alt: "Artist's impression from behind the basketball court baseline", caption: "From behind the baseline", concept: true },
      { src: "/projects/court-key.webp", alt: "Artist's impression of a basketball hoop and painted key", caption: "The key and backboard", concept: true }
    ]
  },
  {
    id: "cricket-oval",
    projectTitle: "Cricket Oval and Pavilion",
    title: "A cricket oval for Mwiri",
    eyebrow: "Project spotlight",
    tag: "Concept design",
    description: "Concept renderings and a site plan for a proposed cricket oval and pavilion at Mwiri. The images show the design direction; confirmed scope and milestones will be added when available.",
    images: [
      { src: "/projects/oval-aerial-pavilion.webp", alt: "Artist's impression of the cricket oval with pavilion", caption: "Oval and pavilion from above", concept: true },
      { src: "/projects/oval-aerial-ground.webp", alt: "Aerial artist's impression of the cricket oval", caption: "The ground from above", concept: true },
      { src: "/projects/oval-pavilion-front.webp", alt: "Artist's impression of the pavilion from the field", caption: "Pavilion from the field", concept: true },
      { src: "/projects/oval-pavilion-side.webp", alt: "Artist's impression of the pavilion entrance", caption: "Pavilion entrance", concept: true },
      { src: "/projects/oval-site-plan.webp", alt: "Site plan drawing for the proposed cricket oval", caption: "Proposed site layout plan", concept: true, badge: "Proposed site plan" }
    ]
  },
  {
    id: "clubhouse",
    projectTitle: "MOBA Clubhouse Redevelopment",
    title: "The MOBA clubhouse and grounds",
    eyebrow: "Project spotlight",
    tag: "Site and building",
    description: "A look at the clubhouse building and surrounding grounds. Further redevelopment details can be added as plans are confirmed.",
    images: [
      { src: "/projects/club-clubhouse-building.webp", alt: "The MOBA clubhouse building in navy and gold", caption: "The clubhouse building", concept: false },
      { src: "/projects/club-clubhouse-aerial.webp", alt: "Aerial view of the clubhouse grounds with the site boundary marked", caption: "Clubhouse grounds from above", concept: false },
      { src: "/projects/club-clubhouse-sign.webp", alt: "Sign identifying the building as MOBA property", caption: "MOBA property sign", concept: false }
    ]
  },
  {
    id: "mentorship",
    projectTitle: "MOBA Mentorship Series",
    title: "MOBA Mentorship Series",
    eyebrow: "Project spotlight",
    tag: "Mentorship and career guidance",
    description: "MOBA brings Old Boys and students together for mentorship, career guidance and skills conversations. The posters shown are historical programme material, not current event announcements; the 25 July 2026 date has passed.",
    images: [
      { src: "/projects/ment-panel.webp", alt: "MOBA mentors and guests seated together at a school event", caption: "Mentors and guests", concept: false },
      { src: "/projects/ment-poster-2024.webp", alt: "Poster for a MOBA mentorship talk dated August 2024", caption: "Archive poster \xB7 8 August 2024", concept: false, fit: "contain" },
      { src: "/projects/ment-poster-2026.webp", alt: "Poster for a MOBA Mentorship Series event dated July 2026", caption: "Archive poster \xB7 25 July 2026 (past event)", concept: false, fit: "contain" }
    ]
  }
];
var normalize = /* @__PURE__ */ __name2((value) => String(value || "").trim().toLowerCase(), "normalize");
var projectSpotlightSlug = /* @__PURE__ */ __name2((value) => normalize(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), "projectSpotlightSlug");
function projectClaimsSpotlight(project, spotlight) {
  return project.spotlightId === spotlight.id || normalize(project.title) === normalize(spotlight.projectTitle);
}
__name(projectClaimsSpotlight, "projectClaimsSpotlight");
__name2(projectClaimsSpotlight, "projectClaimsSpotlight");
function builtInSpotlightForProject(project) {
  return projectSpotlights.find((spotlight) => projectClaimsSpotlight(project, spotlight));
}
__name(builtInSpotlightForProject, "builtInSpotlightForProject");
__name2(builtInSpotlightForProject, "builtInSpotlightForProject");
function spotlightForProject(project) {
  const builtIn = builtInSpotlightForProject(project);
  const hasCustomGallery = Array.isArray(project.spotlightImages);
  if (hasCustomGallery && project.spotlightImages.length === 0) return null;
  if (!builtIn && !hasCustomGallery) return null;
  const images = hasCustomGallery ? project.spotlightImages : builtIn.images;
  const id = project.spotlightId || builtIn?.id || projectSpotlightSlug(project.title);
  if (!id || !images.length) return null;
  return {
    ...builtIn || {},
    id,
    projectTitle: project.title || builtIn?.projectTitle,
    title: builtIn?.title || project.title,
    eyebrow: builtIn?.eyebrow || "Project spotlight",
    tag: builtIn?.tag || project.status || "",
    description: builtIn?.description || project.summary || "",
    supportProject: builtIn?.supportProject || project.title,
    images
  };
}
__name(spotlightForProject, "spotlightForProject");
__name2(spotlightForProject, "spotlightForProject");
function findProjectSpotlight(slug, projects2 = []) {
  for (const project of projects2) {
    const builtIn = builtInSpotlightForProject(project);
    const spotlight = spotlightForProject(project);
    if (project.spotlightId === slug || builtIn?.id === slug || spotlight?.id === slug) return spotlight;
  }
  return projectSpotlights.find((spotlight) => spotlight.id === slug) || null;
}
__name(findProjectSpotlight, "findProjectSpotlight");
__name2(findProjectSpotlight, "findProjectSpotlight");
var slugify = /* @__PURE__ */ __name2((s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), "slugify");
var newsSlug = /* @__PURE__ */ __name2((n) => n.slug || `${n.date}-${slugify(n.title)}`, "newsSlug");
var archiveYear = /* @__PURE__ */ __name2((a) => {
  if (a?.year === "" || a?.year == null) return null;
  const n = Number(a.year);
  return Number.isFinite(n) ? n : null;
}, "archiveYear");
var archiveStory = /* @__PURE__ */ __name2((a) => {
  const raw = Array.isArray(a?.story) ? a.story : typeof a?.story === "string" ? a.story.split(/\n{2,}/) : [];
  return raw.map((p) => String(p).trim()).filter(Boolean);
}, "archiveStory");
var slugText = /* @__PURE__ */ __name2((s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), "slugText");
function withSlugs(list) {
  const base = list.map((a) => {
    const year = archiveYear(a);
    return slugText(`${a.title || ""} ${year ?? ""}`) || "record";
  });
  const seen = {};
  base.forEach((b) => {
    seen[b] = (seen[b] || 0) + 1;
  });
  const used = {};
  return list.map((a, i) => {
    const b = base[i];
    if (seen[b] === 1) return { ...a, slug: b };
    used[b] = (used[b] || 0) + 1;
    const suffix = a._id ? String(a._id).replace(/[^a-z0-9]/gi, "").slice(0, 6).toLowerCase() : String(used[b]);
    return { ...a, slug: `${b}-${suffix || used[b]}` };
  });
}
__name(withSlugs, "withSlugs");
__name2(withSlugs, "withSlugs");
var findArchive = /* @__PURE__ */ __name2((list, slug) => withSlugs(list).find((a) => a.slug === slug) || null, "findArchive");
var meta = {
  "/": { title: `${site.name} | ${site.fullName}` },
  "/about": { title: "About MOBA", description: `Who we are, what we stand for and who leads the ${site.fullName}.` },
  "/history": { title: "Our History", description: `The milestones that made ${site.name} what it is today.` },
  "/leadership": { title: "Leadership", description: "The executive committee serving MOBA." },
  "/projects": { title: "Projects", description: "What the Mwiri Old Boys Association has built and supported over the years." },
  "/news": { title: "News & Events", description: "Reunions, meetings and news from the MOBA family." },
  "/gallery": { title: "Photo Gallery", description: "Moments from MOBA reunions, projects and events." },
  "/store": { title: "Store", description: "MOBA memorabilia: ties, blazers, caps and more. Order online, pay on delivery." },
  "/cart": { title: "Your Cart" },
  "/membership": { title: "Membership", description: "Join the Mwiri Old Boys Association as an annual or life member." },
  "/funeral-cover": { title: "MOBA Group Last Expense Insurance", description: "Group Last Expense Insurance for MOBA members and eligible family members, in partnership with Kenbright and Prudential." },
  "/contact": { title: "Contact Us", description: "Write to the Mwiri Old Boys Association." },
  "/cohorts": { title: "Branches & Cohorts", description: "Find your MOBA branch or your year group." },
  "/support": { title: "Support MOBA", description: "Donate, shop for memorabilia or join the association." },
  "/donate": { title: "Donate", description: "Give to MOBA projects and help build the Mwiri we want." },
  "/archives": { title: "Archives", description: "MOBA reports, minutes, newsletters and records from across the years." },
  "/prominent-mwirians": { title: "Meet your fellow Mwirians", description: "Old Boys whose service and achievements have made Mwiri proud." },
  "/update-details": { title: "Update Your Details", description: "Keep your contact details current on the MOBA register." },
  "/privacy": { title: "Privacy" },
  "/member": { title: "Your Membership" },
  "/member/profile": { title: "My Member Profile" },
  "/member/login": { title: "Member Login", description: "Sign in or create your MOBA member account." },
  "/member/reset": { title: "Reset Password" }
};
var defaultDescription = "The home of the Mwiri Old Boys Association: our history, our projects and our community since 1911.";
function metaFor(pathname, news2, projects2, archives2) {
  const path = pathname.replace(/\/$/, "") || "/";
  if (path.startsWith("/projects/")) {
    const item = findProjectSpotlight(path.slice("/projects/".length), projects2);
    return item && { title: item.title, description: item.description?.slice(0, 160), image: item.images?.[0]?.src, type: "article" };
  }
  if (path.startsWith("/news/")) {
    const item = news2.find((n) => newsSlug(n) === path.slice("/news/".length));
    return item && { title: item.title, description: item.excerpt?.slice(0, 160), image: item.image, type: "article" };
  }
  if (path.startsWith("/archives/")) {
    const item = findArchive(archives2, path.slice("/archives/".length));
    return item && { title: item.title, description: (item.summary || archiveStory(item)[0] || "").slice(0, 160), image: item.cover, type: "article" };
  }
  if (path.startsWith("/receipt/")) return { title: "Receipt" };
  return meta[path];
}
__name(metaFor, "metaFor");
__name2(metaFor, "metaFor");
var titleFor = /* @__PURE__ */ __name2((pathname, m) => !m ? `Page not found | ${site.name}` : pathname === "/" ? m.title : `${m.title} | ${site.name}`, "titleFor");
var staffPaths = ["/admin", "/admin/login", "/admin/content", "/admin/activity", "/admin/stock"];
var isDetailPath = /* @__PURE__ */ __name2((path) => /^\/(projects|news|archives)\/[^/]+$/.test(path), "isDetailPath");
var isKnownPath = /* @__PURE__ */ __name2((pathname) => {
  const path = pathname.replace(/\/$/, "") || "/";
  return path in meta || staffPaths.includes(path) || isDetailPath(path) || /^\/receipt\/[0-9a-f-]{36}$/i.test(path);
}, "isKnownPath");
var ORIGIN = "https://www.mwirian.org";
var DEFAULT_IMAGE = `${ORIGIN}/og-image.jpg`;
var CACHE_KEY = "https://moba-content.internal/site-content-v1";
var CACHE_SECONDS = 300;
var FETCH_TIMEOUT_MS = 2500;
var escape = /* @__PURE__ */ __name2((text) => String(text ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), "escape");
async function loadState(env, waitUntil) {
  const base = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || "";
  if (!base || !key) return null;
  const cache = caches.default;
  const cached = await cache.match(CACHE_KEY);
  if (cached) return cached.json();
  try {
    const headers = { apikey: key, "Content-Type": "application/json" };
    if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
    const res = await fetch(`${base}/rest/v1/rpc/site_content_public`, {
      method: "POST",
      headers,
      body: "{}",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !Array.isArray(data.rows) || !Array.isArray(data.managed)) return null;
    waitUntil(cache.put(CACHE_KEY, new Response(JSON.stringify(data), { headers: { "Cache-Control": `max-age=${CACHE_SECONDS}` } })));
    return data;
  } catch {
    return null;
  }
}
__name(loadState, "loadState");
__name2(loadState, "loadState");
var isDetailPath2 = /* @__PURE__ */ __name2((path) => /^\/(news|projects|archives)\/[^/]+$/.test(path), "isDetailPath");
async function onRequest4({ request, env, next, waitUntil }) {
  if (request.method !== "GET" && request.method !== "HEAD") return next();
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";
  if (path.includes(".")) return next();
  const response = await next();
  if (!(response.headers.get("content-type") || "").includes("text/html")) return response;
  if (!isKnownPath(path)) {
    const page = new HTMLRewriter().on("head", { element: /* @__PURE__ */ __name2((el) => el.append('<meta name="robots" content="noindex">', { html: true }), "element") }).transform(response);
    return new Response(page.body, { status: 404, statusText: "Not Found", headers: page.headers });
  }
  let m;
  try {
    if (isDetailPath2(path)) {
      const content = build(await loadState(env, waitUntil));
      m = metaFor(path, content.news, content.projects, content.archives);
    } else {
      m = metaFor(path, [], [], []);
    }
  } catch {
    m = void 0;
  }
  if (!m) return response;
  const title = titleFor(path, m);
  const description = m.description || defaultDescription;
  const canonical = `${ORIGIN}${path === "/" ? "/" : path}`;
  let image = DEFAULT_IMAGE;
  if (m.image) {
    try {
      image = new URL(m.image, url.origin).href;
    } catch {
    }
  }
  const customImage = image !== DEFAULT_IMAGE;
  const set = /* @__PURE__ */ __name2((value) => ({ element: /* @__PURE__ */ __name2((el) => el.setAttribute("content", value), "element") }), "set");
  return new HTMLRewriter().on("title", { element: /* @__PURE__ */ __name2((el) => el.setInnerContent(title), "element") }).on('meta[name="description"]', set(description)).on('meta[property="og:title"]', set(title)).on('meta[property="og:description"]', set(description)).on('meta[property="og:url"]', set(canonical)).on('meta[property="og:type"]', set(m.type || "website")).on('meta[property="og:image"]', set(image)).on('meta[property="og:image:width"]', { element: /* @__PURE__ */ __name2((el) => {
    if (customImage) el.remove();
  }, "element") }).on('meta[property="og:image:height"]', { element: /* @__PURE__ */ __name2((el) => {
    if (customImage) el.remove();
  }, "element") }).on('meta[property="og:image:alt"]', { element: /* @__PURE__ */ __name2((el) => {
    if (customImage) el.setAttribute("content", title);
  }, "element") }).on("head", {
    element: /* @__PURE__ */ __name2((el) => el.append(
      `<link rel="canonical" href="${escape(canonical)}"><meta name="twitter:title" content="${escape(title)}"><meta name="twitter:description" content="${escape(description)}"><meta name="twitter:image" content="${escape(image)}">`,
      { html: true }
    ), "element")
  }).transform(response);
}
__name(onRequest4, "onRequest4");
__name2(onRequest4, "onRequest");
var routes = [
  {
    routePath: "/api/admin-reply",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost]
  },
  {
    routePath: "/api/order",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost2]
  },
  {
    routePath: "/api/send-receipt",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost3]
  },
  {
    routePath: "/api/admin-reply",
    mountPath: "/api",
    method: "",
    middlewares: [],
    modules: [onRequest]
  },
  {
    routePath: "/api/order",
    mountPath: "/api",
    method: "",
    middlewares: [],
    modules: [onRequest2]
  },
  {
    routePath: "/api/send-receipt",
    mountPath: "/api",
    method: "",
    middlewares: [],
    modules: [onRequest3]
  },
  {
    routePath: "/",
    mountPath: "/",
    method: "",
    middlewares: [onRequest4],
    modules: []
  }
];
function lexer(str) {
  var tokens = [];
  var i = 0;
  while (i < str.length) {
    var char = str[i];
    if (char === "*" || char === "+" || char === "?") {
      tokens.push({ type: "MODIFIER", index: i, value: str[i++] });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", index: i++, value: str[i++] });
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", index: i, value: str[i++] });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", index: i, value: str[i++] });
      continue;
    }
    if (char === ":") {
      var name = "";
      var j = i + 1;
      while (j < str.length) {
        var code = str.charCodeAt(j);
        if (
          // `0-9`
          code >= 48 && code <= 57 || // `A-Z`
          code >= 65 && code <= 90 || // `a-z`
          code >= 97 && code <= 122 || // `_`
          code === 95
        ) {
          name += str[j++];
          continue;
        }
        break;
      }
      if (!name)
        throw new TypeError("Missing parameter name at ".concat(i));
      tokens.push({ type: "NAME", index: i, value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      var count = 1;
      var pattern = "";
      var j = i + 1;
      if (str[j] === "?") {
        throw new TypeError('Pattern cannot start with "?" at '.concat(j));
      }
      while (j < str.length) {
        if (str[j] === "\\") {
          pattern += str[j++] + str[j++];
          continue;
        }
        if (str[j] === ")") {
          count--;
          if (count === 0) {
            j++;
            break;
          }
        } else if (str[j] === "(") {
          count++;
          if (str[j + 1] !== "?") {
            throw new TypeError("Capturing groups are not allowed at ".concat(j));
          }
        }
        pattern += str[j++];
      }
      if (count)
        throw new TypeError("Unbalanced pattern at ".concat(i));
      if (!pattern)
        throw new TypeError("Missing pattern at ".concat(i));
      tokens.push({ type: "PATTERN", index: i, value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", index: i, value: str[i++] });
  }
  tokens.push({ type: "END", index: i, value: "" });
  return tokens;
}
__name(lexer, "lexer");
__name2(lexer, "lexer");
function parse(str, options) {
  if (options === void 0) {
    options = {};
  }
  var tokens = lexer(str);
  var _a = options.prefixes, prefixes = _a === void 0 ? "./" : _a, _b = options.delimiter, delimiter = _b === void 0 ? "/#?" : _b;
  var result = [];
  var key = 0;
  var i = 0;
  var path = "";
  var tryConsume = /* @__PURE__ */ __name2(function(type) {
    if (i < tokens.length && tokens[i].type === type)
      return tokens[i++].value;
  }, "tryConsume");
  var mustConsume = /* @__PURE__ */ __name2(function(type) {
    var value2 = tryConsume(type);
    if (value2 !== void 0)
      return value2;
    var _a2 = tokens[i], nextType = _a2.type, index = _a2.index;
    throw new TypeError("Unexpected ".concat(nextType, " at ").concat(index, ", expected ").concat(type));
  }, "mustConsume");
  var consumeText = /* @__PURE__ */ __name2(function() {
    var result2 = "";
    var value2;
    while (value2 = tryConsume("CHAR") || tryConsume("ESCAPED_CHAR")) {
      result2 += value2;
    }
    return result2;
  }, "consumeText");
  var isSafe = /* @__PURE__ */ __name2(function(value2) {
    for (var _i = 0, delimiter_1 = delimiter; _i < delimiter_1.length; _i++) {
      var char2 = delimiter_1[_i];
      if (value2.indexOf(char2) > -1)
        return true;
    }
    return false;
  }, "isSafe");
  var safePattern = /* @__PURE__ */ __name2(function(prefix2) {
    var prev = result[result.length - 1];
    var prevText = prefix2 || (prev && typeof prev === "string" ? prev : "");
    if (prev && !prevText) {
      throw new TypeError('Must have text between two parameters, missing text after "'.concat(prev.name, '"'));
    }
    if (!prevText || isSafe(prevText))
      return "[^".concat(escapeString(delimiter), "]+?");
    return "(?:(?!".concat(escapeString(prevText), ")[^").concat(escapeString(delimiter), "])+?");
  }, "safePattern");
  while (i < tokens.length) {
    var char = tryConsume("CHAR");
    var name = tryConsume("NAME");
    var pattern = tryConsume("PATTERN");
    if (name || pattern) {
      var prefix = char || "";
      if (prefixes.indexOf(prefix) === -1) {
        path += prefix;
        prefix = "";
      }
      if (path) {
        result.push(path);
        path = "";
      }
      result.push({
        name: name || key++,
        prefix,
        suffix: "",
        pattern: pattern || safePattern(prefix),
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    var value = char || tryConsume("ESCAPED_CHAR");
    if (value) {
      path += value;
      continue;
    }
    if (path) {
      result.push(path);
      path = "";
    }
    var open = tryConsume("OPEN");
    if (open) {
      var prefix = consumeText();
      var name_1 = tryConsume("NAME") || "";
      var pattern_1 = tryConsume("PATTERN") || "";
      var suffix = consumeText();
      mustConsume("CLOSE");
      result.push({
        name: name_1 || (pattern_1 ? key++ : ""),
        pattern: name_1 && !pattern_1 ? safePattern(prefix) : pattern_1,
        prefix,
        suffix,
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    mustConsume("END");
  }
  return result;
}
__name(parse, "parse");
__name2(parse, "parse");
function match(str, options) {
  var keys = [];
  var re = pathToRegexp(str, keys, options);
  return regexpToFunction(re, keys, options);
}
__name(match, "match");
__name2(match, "match");
function regexpToFunction(re, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.decode, decode = _a === void 0 ? function(x) {
    return x;
  } : _a;
  return function(pathname) {
    var m = re.exec(pathname);
    if (!m)
      return false;
    var path = m[0], index = m.index;
    var params = /* @__PURE__ */ Object.create(null);
    var _loop_1 = /* @__PURE__ */ __name2(function(i2) {
      if (m[i2] === void 0)
        return "continue";
      var key = keys[i2 - 1];
      if (key.modifier === "*" || key.modifier === "+") {
        params[key.name] = m[i2].split(key.prefix + key.suffix).map(function(value) {
          return decode(value, key);
        });
      } else {
        params[key.name] = decode(m[i2], key);
      }
    }, "_loop_1");
    for (var i = 1; i < m.length; i++) {
      _loop_1(i);
    }
    return { path, index, params };
  };
}
__name(regexpToFunction, "regexpToFunction");
__name2(regexpToFunction, "regexpToFunction");
function escapeString(str) {
  return str.replace(/([.+*?=^!:${}()[\]|/\\])/g, "\\$1");
}
__name(escapeString, "escapeString");
__name2(escapeString, "escapeString");
function flags(options) {
  return options && options.sensitive ? "" : "i";
}
__name(flags, "flags");
__name2(flags, "flags");
function regexpToRegexp(path, keys) {
  if (!keys)
    return path;
  var groupsRegex = /\((?:\?<(.*?)>)?(?!\?)/g;
  var index = 0;
  var execResult = groupsRegex.exec(path.source);
  while (execResult) {
    keys.push({
      // Use parenthesized substring match if available, index otherwise
      name: execResult[1] || index++,
      prefix: "",
      suffix: "",
      modifier: "",
      pattern: ""
    });
    execResult = groupsRegex.exec(path.source);
  }
  return path;
}
__name(regexpToRegexp, "regexpToRegexp");
__name2(regexpToRegexp, "regexpToRegexp");
function arrayToRegexp(paths, keys, options) {
  var parts = paths.map(function(path) {
    return pathToRegexp(path, keys, options).source;
  });
  return new RegExp("(?:".concat(parts.join("|"), ")"), flags(options));
}
__name(arrayToRegexp, "arrayToRegexp");
__name2(arrayToRegexp, "arrayToRegexp");
function stringToRegexp(path, keys, options) {
  return tokensToRegexp(parse(path, options), keys, options);
}
__name(stringToRegexp, "stringToRegexp");
__name2(stringToRegexp, "stringToRegexp");
function tokensToRegexp(tokens, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.strict, strict = _a === void 0 ? false : _a, _b = options.start, start = _b === void 0 ? true : _b, _c = options.end, end = _c === void 0 ? true : _c, _d = options.encode, encode = _d === void 0 ? function(x) {
    return x;
  } : _d, _e = options.delimiter, delimiter = _e === void 0 ? "/#?" : _e, _f = options.endsWith, endsWith = _f === void 0 ? "" : _f;
  var endsWithRe = "[".concat(escapeString(endsWith), "]|$");
  var delimiterRe = "[".concat(escapeString(delimiter), "]");
  var route = start ? "^" : "";
  for (var _i = 0, tokens_1 = tokens; _i < tokens_1.length; _i++) {
    var token = tokens_1[_i];
    if (typeof token === "string") {
      route += escapeString(encode(token));
    } else {
      var prefix = escapeString(encode(token.prefix));
      var suffix = escapeString(encode(token.suffix));
      if (token.pattern) {
        if (keys)
          keys.push(token);
        if (prefix || suffix) {
          if (token.modifier === "+" || token.modifier === "*") {
            var mod = token.modifier === "*" ? "?" : "";
            route += "(?:".concat(prefix, "((?:").concat(token.pattern, ")(?:").concat(suffix).concat(prefix, "(?:").concat(token.pattern, "))*)").concat(suffix, ")").concat(mod);
          } else {
            route += "(?:".concat(prefix, "(").concat(token.pattern, ")").concat(suffix, ")").concat(token.modifier);
          }
        } else {
          if (token.modifier === "+" || token.modifier === "*") {
            throw new TypeError('Can not repeat "'.concat(token.name, '" without a prefix and suffix'));
          }
          route += "(".concat(token.pattern, ")").concat(token.modifier);
        }
      } else {
        route += "(?:".concat(prefix).concat(suffix, ")").concat(token.modifier);
      }
    }
  }
  if (end) {
    if (!strict)
      route += "".concat(delimiterRe, "?");
    route += !options.endsWith ? "$" : "(?=".concat(endsWithRe, ")");
  } else {
    var endToken = tokens[tokens.length - 1];
    var isEndDelimited = typeof endToken === "string" ? delimiterRe.indexOf(endToken[endToken.length - 1]) > -1 : endToken === void 0;
    if (!strict) {
      route += "(?:".concat(delimiterRe, "(?=").concat(endsWithRe, "))?");
    }
    if (!isEndDelimited) {
      route += "(?=".concat(delimiterRe, "|").concat(endsWithRe, ")");
    }
  }
  return new RegExp(route, flags(options));
}
__name(tokensToRegexp, "tokensToRegexp");
__name2(tokensToRegexp, "tokensToRegexp");
function pathToRegexp(path, keys, options) {
  if (path instanceof RegExp)
    return regexpToRegexp(path, keys);
  if (Array.isArray(path))
    return arrayToRegexp(path, keys, options);
  return stringToRegexp(path, keys, options);
}
__name(pathToRegexp, "pathToRegexp");
__name2(pathToRegexp, "pathToRegexp");
var escapeRegex = /[.+?^${}()|[\]\\]/g;
function* executeRequest(request) {
  const requestPath = new URL(request.url).pathname;
  for (const route of [...routes].reverse()) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult) {
      for (const handler of route.middlewares.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: mountMatchResult.path
        };
      }
    }
  }
  for (const route of routes) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: true
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult && route.modules.length) {
      for (const handler of route.modules.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: matchResult.path
        };
      }
      break;
    }
  }
}
__name(executeRequest, "executeRequest");
__name2(executeRequest, "executeRequest");
var pages_template_worker_default = {
  async fetch(originalRequest, env, workerContext) {
    let request = originalRequest;
    const handlerIterator = executeRequest(request);
    let data = {};
    let isFailOpen = false;
    const next = /* @__PURE__ */ __name2(async (input, init) => {
      if (input !== void 0) {
        let url = input;
        if (typeof input === "string") {
          url = new URL(input, request.url).toString();
        }
        request = new Request(url, init);
      }
      const result = handlerIterator.next();
      if (result.done === false) {
        const { handler, params, path } = result.value;
        const context = {
          request: new Request(request.clone()),
          functionPath: path,
          next,
          params,
          get data() {
            return data;
          },
          set data(value) {
            if (typeof value !== "object" || value === null) {
              throw new Error("context.data must be an object");
            }
            data = value;
          },
          env,
          waitUntil: workerContext.waitUntil.bind(workerContext),
          passThroughOnException: /* @__PURE__ */ __name2(() => {
            isFailOpen = true;
          }, "passThroughOnException")
        };
        const response = await handler(context);
        if (!(response instanceof Response)) {
          throw new Error("Your Pages function should return a Response");
        }
        return cloneResponse(response);
      } else if ("ASSETS") {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      } else {
        const response = await fetch(request);
        return cloneResponse(response);
      }
    }, "next");
    try {
      return await next();
    } catch (error) {
      if (isFailOpen) {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      }
      throw error;
    }
  }
};
var cloneResponse = /* @__PURE__ */ __name2((response) => (
  // https://fetch.spec.whatwg.org/#null-body-status
  new Response(
    [101, 204, 205, 304].includes(response.status) ? null : response.body,
    response
  )
), "cloneResponse");
var drainBody = /* @__PURE__ */ __name2(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
__name2(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name2(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    return Response.json(error, {
      status: 500,
      headers: { "MF-Experimental-Error-Stack": "true" }
    });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = pages_template_worker_default;
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
__name2(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
__name2(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");
__name2(__facade_invoke__, "__facade_invoke__");
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  static {
    __name(this, "___Facade_ScheduledController__");
  }
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  static {
    __name2(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name2(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name2(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
__name2(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name2((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name2((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
__name2(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;

// ../../../opt/npm-cache/_npx/a0592654bef13561/node_modules/wrangler/templates/pages-dev-util.ts
function isRoutingRuleMatch(pathname, routingRule) {
  if (!pathname) {
    throw new Error("Pathname is undefined.");
  }
  if (!routingRule) {
    throw new Error("Routing rule is undefined.");
  }
  const ruleRegExp = transformRoutingRuleToRegExp(routingRule);
  return pathname.match(ruleRegExp) !== null;
}
__name(isRoutingRuleMatch, "isRoutingRuleMatch");
function transformRoutingRuleToRegExp(rule) {
  let transformedRule;
  if (rule === "/" || rule === "/*") {
    transformedRule = rule;
  } else if (rule.endsWith("/*")) {
    transformedRule = `${rule.substring(0, rule.length - 2)}(/*)?`;
  } else if (rule.endsWith("/")) {
    transformedRule = `${rule.substring(0, rule.length - 1)}(/)?`;
  } else if (rule.endsWith("*")) {
    transformedRule = rule;
  } else {
    transformedRule = `${rule}(/)?`;
  }
  transformedRule = `^${transformedRule.replaceAll(/\./g, "\\.").replaceAll(/\*/g, ".*")}$`;
  return new RegExp(transformedRule);
}
__name(transformRoutingRuleToRegExp, "transformRoutingRuleToRegExp");

// .wrangler/tmp/pages-QZitvr/74vq1qtwmex.js
var define_ROUTES_default = {
  version: 1,
  include: ["/*"],
  exclude: [
    "/assets/*",
    "/newsletters/*",
    "/*.webp",
    "/*.jpg",
    "/*.jpeg",
    "/*.png",
    "/*.svg",
    "/*.ico",
    "/*.gif",
    "/*.pdf",
    "/*.xml",
    "/*.txt",
    "/*.json",
    "/*.js",
    "/*.mjs",
    "/*.css",
    "/*.woff",
    "/*.woff2"
  ]
};
var routes2 = define_ROUTES_default;
var pages_dev_pipeline_default = {
  fetch(request, env, context) {
    const { pathname } = new URL(request.url);
    for (const exclude of routes2.exclude) {
      if (isRoutingRuleMatch(pathname, exclude)) {
        return env.ASSETS.fetch(request);
      }
    }
    for (const include of routes2.include) {
      if (isRoutingRuleMatch(pathname, include)) {
        const workerAsHandler = middleware_loader_entry_default;
        if (workerAsHandler.fetch === void 0) {
          throw new TypeError("Entry point missing `fetch` handler");
        }
        return workerAsHandler.fetch(request, env, context);
      }
    }
    return env.ASSETS.fetch(request);
  }
};

// ../../../opt/npm-cache/_npx/a0592654bef13561/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody2 = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default2 = drainBody2;

// ../../../opt/npm-cache/_npx/a0592654bef13561/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError2(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError2(e.cause)
  };
}
__name(reduceError2, "reduceError");
var jsonError2 = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError2(e);
    return Response.json(error, {
      status: 500,
      headers: { "MF-Experimental-Error-Stack": "true" }
    });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default2 = jsonError2;

// .wrangler/tmp/bundle-Cb83Ex/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__2 = [
  middleware_ensure_req_body_drained_default2,
  middleware_miniflare3_json_error_default2
];
var middleware_insertion_facade_default2 = pages_dev_pipeline_default;

// ../../../opt/npm-cache/_npx/a0592654bef13561/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__2 = [];
function __facade_register__2(...args) {
  __facade_middleware__2.push(...args.flat());
}
__name(__facade_register__2, "__facade_register__");
function __facade_invokeChain__2(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__2(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__2, "__facade_invokeChain__");
function __facade_invoke__2(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__2(request, env, ctx, dispatch, [
    ...__facade_middleware__2,
    finalMiddleware
  ]);
}
__name(__facade_invoke__2, "__facade_invoke__");

// .wrangler/tmp/bundle-Cb83Ex/middleware-loader.entry.ts
var __Facade_ScheduledController__2 = class ___Facade_ScheduledController__2 {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__2)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler2(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__2 === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__2.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__2) {
    __facade_register__2(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__2(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__2(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler2, "wrapExportedHandler");
function wrapWorkerEntrypoint2(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__2 === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__2.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__2) {
    __facade_register__2(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__2(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__2(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint2, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY2;
if (typeof middleware_insertion_facade_default2 === "object") {
  WRAPPED_ENTRY2 = wrapExportedHandler2(middleware_insertion_facade_default2);
} else if (typeof middleware_insertion_facade_default2 === "function") {
  WRAPPED_ENTRY2 = wrapWorkerEntrypoint2(middleware_insertion_facade_default2);
}
var middleware_loader_entry_default2 = WRAPPED_ENTRY2;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__2 as __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default2 as default
};
//# sourceMappingURL=74vq1qtwmex.js.map
