import dns from "dns";
try { dns.setDefaultResultOrder("ipv4first"); } catch (e) { }
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Razorpay from "razorpay";
import crypto from "crypto";
import nodemailer from "nodemailer";
import cron from "node-cron";
import path from "path";
import fs from "fs";
import multer from "multer";
import { fileURLToPath, pathToFileURL } from "url";
import { db } from "./mongo-db.js";
import { normalizeProduct, flattenProductsForStorefront, slugify } from "./variant-helper.js";
import { enrichProductsWithRealTimeBadges } from "./badge-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
// Load .env from the project root explicitly. This avoids login failures when
// the server is started from a different working directory.
dotenv.config({ path: path.join(ROOT, ".env") });
const PORT = Number(process.env.PORT || 5173);
const isProd = process.env.NODE_ENV === "production";

import os from "os";

const uploadsDir = process.env.VERCEL
  ? path.join(os.tmpdir(), "uploads")
  : path.join(__dirname, "uploads");

try {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
} catch (e) {
  // Read-only filesystem in serverless environments
}

const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "image";
    cb(null, `${base}-${Date.now()}${ext}`);
  },
});

const uploadImageFile = multer({
  storage: uploadStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!allowed.includes(file.mimetype)) return cb(new Error("Only JPG, JPEG, PNG and WEBP images are allowed."));
    cb(null, true);
  },
});
const uploadVideoFile = multer({
  storage: uploadStorage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(file.mimetype)) {
      return cb(new Error("Upload an MP4, WEBM or MOV video."));
    }
    cb(null, true);
  },
});

const uploadArtworkFile = multer({
  storage: uploadStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
      "image/svg+xml",
      "application/pdf",
    ];
    if (!allowed.includes(file.mimetype)) {
      return cb(new Error("Supported formats: PNG, JPG, JPEG, SVG, PDF (Max 50MB)."));
    }
    cb(null, true);
  },
});

// On serverless cold starts, load only what each route needs; locally pre-warm catalog + settings.
if (!process.env.VERCEL) {
  db.read(["products", "settings"]).catch(e => {
    console.warn("[MongoDB] Initial read deferred:", e.message);
  });
}
if (!db.data) db.data = { users: [], products: [], orders: [], carts: [], wishlists: [], coupons: [], settings: {} };
if (!Array.isArray(db.data.pendingOtps)) db.data.pendingOtps = [];
if (!Array.isArray(db.data.passwordResetOtps)) db.data.passwordResetOtps = [];
if (!Array.isArray(db.data.coupons)) db.data.coupons = [];
if (!Array.isArray(db.data.walletTopups)) db.data.walletTopups = [];

if (!Array.isArray(db.data.products)) db.data.products = [];
if (db.data.settings && !db.data.settings.shippingFreeAbove && db.data.settings.shippingFreeAbove !== 0) {
  db.data.settings = { ...db.data.settings, shippingFreeAbove: 0, shippingCharge: 0 };
}

const app = express();
app.set("trust proxy", 1);
app.use("/uploads", express.static(uploadsDir));
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  contentSecurityPolicy: false
}));
app.use(compression());
app.use(cors({ origin: true, credentials: true }));

function publicUser(u) {
  if (!u) return null;
  const { passwordHash, ...safe } = u;
  return safe;
}

function findUserById(id, email = null) {
  const str = id ? String(id).trim() : null;
  const em = email ? String(email).trim().toLowerCase() : null;
  if (!str && !em) return null;
  return (db.data?.users || []).find(u =>
    (str && (String(u.id) === str || String(u._id) === str)) ||
    (em && String(u.email || "").trim().toLowerCase() === em)
  ) || null;
}

function signUser(user) {
  const userId = user.id || user._id;
  return jwt.sign(
    { id: userId, _id: userId, email: user.email, role: user.role || "customer" },
    process.env.JWT_SECRET || "dev-secret",
    { expiresIn: "7d" }
  );
}

function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "").trim();
  if (!token) return res.status(401).json({ message: "Please login to continue." });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || "dev-secret");
    if (!req.user.id && req.user._id) req.user.id = req.user._id;
    next();
  } catch {
    return res.status(401).json({ message: "Please login to continue." });
  }
}

function adminAuth(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || "dev-secret");
    if (payload.role !== "admin") throw new Error();
    req.user = payload;
    next();
  } catch {
    return res.status(401).json({ message: "Admin authentication required." });
  }
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 3000 : 20000,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    if (!isProd) return true;
    const ip = req.ip || req.connection?.remoteAddress || "";
    return ip === "127.0.0.1" || ip === "::1" || ip.endsWith("127.0.0.1");
  },
  message: { message: "Too many requests. Please wait a moment and try again." }
});
app.use("/api/", apiLimiter);

function totals(items) {
  const subtotal = items.reduce((s, i) => s + Number(i.price) * Number(i.qty), 0);
  const shipping = 0;
  return { subtotal, shipping, total: subtotal + shipping };
}

async function sendEmail(to, subject, html) {
  if (!to) return { skipped: true };

  const fromAddress = process.env.MAIL_FROM || process.env.SMTP_USER || "ENYTM Apparels <onboarding@resend.dev>";

  // 1. Prefer HTTPS Email APIs (Render/Vercel-friendly; never blocked by outbound SMTP port restrictions)
  if (process.env.RESEND_API_KEY) {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: fromAddress, to: [to], subject, html }),
    });
    const resData = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(resData?.message || `Resend email failed (${resp.status}).`);
    }
    return { sent: true, provider: "resend" };
  }

  if (process.env.BREVO_API_KEY) {
    let brevoKey = String(process.env.BREVO_API_KEY).trim();
    if (!brevoKey.startsWith("xkeysib-")) {
      try {
        const decoded = JSON.parse(Buffer.from(brevoKey, "base64").toString("utf8"));
        if (decoded?.api_key) brevoKey = String(decoded.api_key).trim();
      } catch { }
    }
    const senderEmail = (process.env.MAIL_FROM || process.env.SMTP_USER || "").replace(/^.*<([^>]+)>.*$/, "$1").trim();
    if (!senderEmail) {
      throw new Error("Set MAIL_FROM to your verified Brevo sender email address.");
    }
    const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": brevoKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: "ENYTM APPARELS", email: senderEmail },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
    });
    const resData = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(resData?.message || `Brevo email failed (${resp.status}).`);
    }
    return { sent: true, provider: "brevo" };
  }

  const allowDevFallback = String(process.env.OTP_DEV_MODE) === "true" && !process.env.RENDER && process.env.NODE_ENV !== "production";

  // 2. Fallback to SMTP (with timeouts + automatic port 587 STARTTLS retry if 465 is blocked)
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    if (allowDevFallback) {
      console.log(`[ENYTM DEV EMAIL] To: ${to} | Subject: ${subject} | ${html.replace(/<[^>]*>/g, " ")}`);
      return { dev: true };
    }
    if (String(process.env.OTP_DEV_MODE) === "true") {
      throw new Error("OTP_DEV_MODE is enabled on hosted server, so no real email was sent. Set BREVO_API_KEY or RESEND_API_KEY + MAIL_FROM and disable OTP_DEV_MODE.");
    }
    return { skipped: true };
  }

  const primaryPort = Number(process.env.SMTP_PORT || 465);
  const primarySecure = process.env.SMTP_SECURE !== undefined
    ? String(process.env.SMTP_SECURE) === "true" && primaryPort !== 587
    : primaryPort === 465;

  const trySmtp = async (port, secure) => {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    await transporter.sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to,
      subject,
      html,
    });
  };

  try {
    await trySmtp(primaryPort, primarySecure);
    return { sent: true, provider: "smtp" };
  } catch (err) {
    const code = err?.code || "";
    const isNetworkBlock = code === "ETIMEDOUT" || code === "ECONNREFUSED" || code === "ESOCKET" || /timeout|greeting/i.test(err?.message || "");
    if (primaryPort === 465 && isNetworkBlock) {
      try {
        await trySmtp(587, false);
        return { sent: true, provider: "smtp-587" };
      } catch (fallbackErr) {
        if (allowDevFallback) {
          console.warn(`[ENYTM DEV EMAIL FALLBACK] SMTP failed (${fallbackErr.message}); continuing in dev mode.`);
          return { dev: true };
        }
        throw new Error(
          `SMTP blocked or unreachable on host (${fallbackErr.message}). Configure BREVO_API_KEY or RESEND_API_KEY + MAIL_FROM in environment variables.`
        );
      }
    }
    if (allowDevFallback) {
      console.warn(`[ENYTM DEV EMAIL FALLBACK] SMTP failed (${err.message}); continuing in dev mode.`);
      return { dev: true };
    }
    throw err;
  }
}

function normalizeIndianPhone(value) {
  const raw = String(value || "").trim().replace(/[\s()-]/g, "");
  if (/^\d{10}$/.test(raw)) return `+91${raw}`;
  if (/^91\d{10}$/.test(raw)) return `+${raw}`;
  if (/^\+91\d{10}$/.test(raw)) return raw;
  return null;
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || "").trim().toLowerCase());
}

function otpHash(code) {
  return crypto.createHash("sha256").update(String(code)).digest("hex");
}

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

async function startTwilioSmsVerification(phone) {
  // Development mode: skip Twilio completely.
  // This prevents invalid or outdated Twilio credentials from
  // breaking local registration tests.
  if (String(process.env.OTP_DEV_MODE) === "true") {
    return { dev: true };
  }

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;

  if (!sid || !token || !serviceSid) {
    throw new Error(
      "Mobile OTP is not configured. Add Twilio Verify credentials to .env."
    );
  }

  const auth = Buffer.from(`${sid}:${token}`).toString("base64");

  const body = new URLSearchParams({
    To: phone,
    Channel: "sms",
  });

  const response = await fetch(
    `https://verify.twilio.com/v2/Services/${serviceSid}/Verifications`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data?.message || "Could not send mobile OTP."
    );
  }

  return data;
}

async function checkTwilioSmsVerification(phone, code) {
  // Development mode: accept only the configured local test code.
  // This does not verify ownership of the phone number.
  if (String(process.env.OTP_DEV_MODE) === "true") {
    return (
      String(code) ===
      String(process.env.DEV_PHONE_OTP || "123456")
    );
  }

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;

  if (!sid || !token || !serviceSid) {
    throw new Error("Mobile OTP is not configured.");
  }

  const auth = Buffer.from(`${sid}:${token}`).toString("base64");

  const body = new URLSearchParams({
    To: phone,
    Code: code,
  });

  const response = await fetch(
    `https://verify.twilio.com/v2/Services/${serviceSid}/VerificationCheck`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data?.message || "Could not verify mobile OTP."
    );
  }

  return data.status === "approved";
}

function formatWhatsAppPhone(phone) {
  const indian = normalizeIndianPhone(phone);
  if (indian) return indian.replace(/\D/g, "");
  return String(phone || "").replace(/\D/g, "");
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendWhatsApp(phone, body) {
  const to = formatWhatsAppPhone(phone);
  if (!process.env.WHATSAPP_ACCESS_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID || !to) return { skipped: true };
  const version = process.env.WHATSAPP_API_VERSION || "v23.0";
  const url = `https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { preview_url: false, body }
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || "WhatsApp API error");
  return data;
}

async function sendWhatsAppTemplate(phone, templateName, languageCode, parameters = []) {
  const to = formatWhatsAppPhone(phone);
  if (!process.env.WHATSAPP_ACCESS_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID || !to || !templateName) return { skipped: true };
  const version = process.env.WHATSAPP_API_VERSION || "v23.0";
  const url = `https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const components = parameters.length ? [{ type: "body", parameters: parameters.map(text => ({ type: "text", text: String(text) })) }] : [];
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: templateName, language: { code: languageCode || process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en_US" }, ...(components.length ? { components } : {}) } })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || "WhatsApp template API error");
  return data;
}

function isLocalOrigin(url) {
  return !url || /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(\/|$)/i.test(String(url).trim());
}

function getRequestOrigin(req) {
  if (!req) return "";
  const origin = String(req.headers?.origin || "").trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(origin)) return origin;
  const referer = String(req.headers?.referer || "").trim();
  if (/^https?:\/\//i.test(referer)) {
    try { return new URL(referer).origin; } catch { }
  }
  const forwardedHost = String(req.headers?.["x-forwarded-host"] || req.get?.("host") || "").split(",")[0].trim();
  if (forwardedHost) {
    const proto = String(req.headers?.["x-forwarded-proto"] || (isLocalOrigin(`http://${forwardedHost}`) ? "http" : "https")).split(",")[0].trim();
    return `${proto}://${forwardedHost}`;
  }
  return "";
}

function resolveAppUrl(req = null) {
  const reqOrigin = getRequestOrigin(req);
  if (reqOrigin && !isLocalOrigin(reqOrigin)) return reqOrigin;

  const envAppUrl = String(process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (envAppUrl && !isLocalOrigin(envAppUrl)) return envAppUrl;

  const vercelProd = String(process.env.VERCEL_PROJECT_PRODUCTION_URL || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (vercelProd) return `https://${vercelProd}`;

  const vercelUrl = String(process.env.VERCEL_URL || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (vercelUrl) return `https://${vercelUrl}`;

  if (reqOrigin) return reqOrigin;
  if (envAppUrl) return envAppUrl;
  return "https://enytm.co.in";
}

function createOrderTrackToken(orderId) {
  return crypto
    .createHmac("sha256", process.env.JWT_SECRET || "dev-secret")
    .update(`track:${String(orderId)}`)
    .digest("hex")
    .slice(0, 32);
}

function verifyOrderTrackToken(orderId, token) {
  const expected = createOrderTrackToken(orderId);
  const actual = String(token || "").trim();
  if (actual.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
  } catch {
    return false;
  }
}

function renderEnytmEmail({
  preheader = "",
  badge = "ENYTM APPARELS",
  title = "",
  subtitle = "",
  bodyHtml = "",
  ctaLabel = "",
  ctaUrl = "",
  footerNote = "Thank you for choosing ENYTM APPARELS.",
  appUrl = "",
}) {
  const resolvedAppUrl = (appUrl || resolveAppUrl()).replace(/\/+$/, "");
  const displayDomain = resolvedAppUrl.replace(/^https?:\/\//i, "");
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="color-scheme" content="dark light" />
  <title>${escapeHtml(title || "ENYTM APPARELS")}</title>
</head>
<body style="margin:0;padding:0;background-color:#070707;color:#f5f2ed;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  ${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>` : ""}
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#070707;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#11100f;border:1px solid #2b2620;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="height:3px;background:linear-gradient(90deg,#8c7355 0%,#e6c69c 50%,#8c7355 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px 28px 20px;border-bottom:1px solid #24201b;text-align:center;background-color:#131210;">
              <div style="font-size:11px;letter-spacing:0.32em;color:#e6c69c;font-weight:800;margin-bottom:10px;text-transform:uppercase;">ENYTM APPARELS</div>
              <div style="display:inline-block;padding:4px 12px;border-radius:999px;background-color:#1d1a16;border:1px solid #352d22;font-size:10px;letter-spacing:0.18em;color:#d8be9b;font-weight:700;text-transform:uppercase;margin-bottom:14px;">
                ${escapeHtml(badge)}
              </div>
              ${title ? `<h1 style="margin:0 0 8px;font-size:22px;line-height:1.3;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">${escapeHtml(title)}</h1>` : ""}
              ${subtitle ? `<p style="margin:0;font-size:13.5px;line-height:1.55;color:#b8b1a6;">${subtitle}</p>` : ""}
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px 26px;">
              ${bodyHtml}
              ${ctaLabel && ctaUrl ? `
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:22px;">
                <tr>
                  <td align="center">
                    <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background-color:#e6c69c;color:#0a0a0a;text-decoration:none;font-weight:800;font-size:12px;letter-spacing:0.16em;text-transform:uppercase;padding:13px 28px;border-radius:999px;">
                      ${escapeHtml(ctaLabel)}
                    </a>
                  </td>
                </tr>
              </table>` : ""}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 22px;background-color:#0d0c0b;border-top:1px solid #221e19;text-align:center;">
              <p style="margin:0 0 8px;font-size:11.5px;line-height:1.55;color:#8e877d;">
                ${escapeHtml(footerNote)}
              </p>
              <p style="margin:0;font-size:10.5px;letter-spacing:0.14em;color:#6c665e;text-transform:uppercase;">
                &copy; ${year} ENYTM APPARELS &middot; <a href="${escapeHtml(resolvedAppUrl)}" style="color:#b99f7c;text-decoration:none;">${escapeHtml(displayDomain)}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildOtpEmailHtml({ badge, title, greetingName, introText, code, expiryMinutes = 10, ignoreNote }) {
  const safeName = greetingName ? escapeHtml(greetingName) : "there";
  const bodyHtml = `
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#d6cfc4;">
      Hi <strong style="color:#ffffff;">${safeName}</strong>, ${escapeHtml(introText)}
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;background-color:#181613;border:1px solid #3c3326;border-radius:12px;">
      <tr>
        <td align="center" style="padding:24px 16px 20px;">
          <div style="font-size:10px;letter-spacing:0.22em;color:#a9a296;font-weight:700;text-transform:uppercase;margin-bottom:10px;">
            ONE-TIME VERIFICATION CODE
          </div>
          <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;line-height:1.2;font-weight:800;letter-spacing:10px;color:#f5e2c4;padding-left:10px;">
            ${escapeHtml(code)}
          </div>
          <div style="display:inline-block;margin-top:14px;padding:4px 12px;border-radius:999px;background-color:#231f19;border:1px solid #362e23;font-size:11px;color:#d8be9b;font-weight:600;">
            Valid for ${expiryMinutes} minutes
          </div>
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#141311;border:1px solid #26221d;border-radius:8px;">
      <tr>
        <td style="padding:12px 14px;font-size:12px;line-height:1.55;color:#9d968b;">
          <strong style="color:#d8be9b;">Security Tip:</strong> Never share this code with anyone. ENYTM support will never ask for your verification code.
        </td>
      </tr>
    </table>`;

  return renderEnytmEmail({
    preheader: `${code} is your ENYTM APPARELS verification code (expires in ${expiryMinutes} minutes).`,
    badge,
    title,
    subtitle: "Quiet Luxury Streetwear &middot; Account Security",
    bodyHtml,
    footerNote: ignoreNote || "If you did not request this, you can safely ignore this email.",
  });
}

function normalizeMediaUrl(url) {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  const gDriveMatch = trimmed.match(/drive\.(?:google|usercontent\.google)\.com\/(?:file\/d\/([a-zA-Z0-9_-]+)|open\?id=([a-zA-Z0-9_-]+)|(?:uc|download)\?(?:.*&)?id=([a-zA-Z0-9_-]+))/i);
  if (gDriveMatch) {
    const fileId = gDriveMatch[1] || gDriveMatch[2] || gDriveMatch[3];
    if (fileId) return `https://lh3.googleusercontent.com/d/${fileId}`;
  }
  if (trimmed.includes("dropbox.com") && trimmed.includes("dl=0")) {
    return trimmed.replace("dl=0", "raw=1");
  }
  return trimmed;
}

function resolveOrderItemImage(item, product = null, variant = null) {
  const candidates = [
    variant?.primaryImage,
    variant?.image,
    Array.isArray(variant?.images) ? variant.images[0] : "",
    item?.image,
    product?.image,
    Array.isArray(product?.images) ? product.images[0] : "",
  ];
  for (const candidate of candidates) {
    const normalized = normalizeMediaUrl(candidate);
    if (normalized) return normalized;
  }
  return "";
}

function enrichOrderImages(order) {
  if (!order || !Array.isArray(order.items)) return order;
  const products = Array.isArray(db.data?.products) ? db.data.products : [];
  let changed = false;
  const enrichedItems = order.items.map((item) => {
    const product = products.find((p) => Number(p.id) === Number(item.productId || item.id));
    const variants = Array.isArray(product?.colorVariants) ? product.colorVariants : [];
    const variant = variants.find((v) =>
      (item.variantId && String(v.id) === String(item.variantId)) ||
      (item.variantSku && String(v.sku) === String(item.variantSku)) ||
      (item.colorName && String(v.colorName || "").toLowerCase() === String(item.colorName).toLowerCase())
    ) || null;
    const resolved = resolveOrderItemImage(item, product, variant);
    const resolvedCategory = item.category || product?.category || "";
    const resolvedHsn = String(item.hsnCode || product?.hsnCode || "").trim();
    const needsImg = Boolean(resolved && resolved !== item.image);
    const needsCat = Boolean(resolvedCategory && resolvedCategory !== item.category);
    const needsHsn = Boolean(resolvedHsn && resolvedHsn !== String(item.hsnCode || "").trim());
    if (needsImg || needsCat || needsHsn) {
      changed = true;
      return {
        ...item,
        ...(needsImg ? { image: resolved } : {}),
        ...(needsCat ? { category: resolvedCategory } : {}),
        ...(needsHsn ? { hsnCode: resolvedHsn } : {})
      };
    }
    return item;
  });
  return changed ? { ...order, items: enrichedItems } : order;
}

function buildOrderNotificationContent(order, type, recipientName, appUrlOverride = "") {
  const isPlaced = type === "placed";
  const orderRef = order.receipt || order.id;
  const appUrl = (appUrlOverride || resolveAppUrl()).replace(/\/+$/, "");
  const trackToken = createOrderTrackToken(order.id);
  const trackUrl = `${appUrl}/order/${order.id}?t=${trackToken}`;
  const items = Array.isArray(order.items) ? order.items : [];
  const customer = order.customer || {};
  const subtotal = Number(order.subtotal || 0);
  const promoDiscount = Number(order.buy2Discount || 0);
  const couponDiscountVal = order.couponDiscount !== undefined && order.couponDiscount !== null
    ? (Number(order.couponDiscount) || 0)
    : (order.couponCode && !promoDiscount ? (Number(order.discount) || 0) : 0);
  const prepaidDiscount = Number(order.fullPaymentDiscount || 0);
  const total = Number(order.total || 0);
  const advancePaid = Number(order.advancePaid || 0);
  const balanceRemaining = Math.max(0, total - advancePaid - Number(order.balancePaid || 0));
  const isCOD = order.paymentMethod === "cod";
  const isLegacyAdvanceCOD = isCOD && (order.paymentPlan === "cod_advance" || order.paymentPlan === "partial" || advancePaid > 0);
  const codFee = Number(order.codFee || 0);
  const orderDate = new Date(order.createdAt || Date.now()).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const orderStatusLabel = isPlaced
    ? "Confirmed"
    : String(order.status || "Delivered").replaceAll("_", " ");

  const subject = isPlaced ? `ENYTM Order Confirmed — ${orderRef}` : `ENYTM Order Delivered — ${orderRef}`;
  const heading = isPlaced ? "Your ENYTM order is confirmed." : "Your ENYTM order has been delivered.";

  const itemRowsHtml = items.map(item => {
    const unitPrice = Number(item.price || 0);
    const qty = Number(item.qty || 1);
    const lineTotal = unitPrice * qty;
    const metaParts = [
      item.colorName ? `Color: ${escapeHtml(item.colorName)}` : null,
      `Size: ${escapeHtml(item.size || "Standard")}`,
      `Qty: ${qty} × ₹${unitPrice.toLocaleString("en-IN")}`,
      item.variantSku ? `SKU: ${escapeHtml(item.variantSku)}` : null,
    ].filter(Boolean).join(" &middot; ");
    return `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #262421;color:#f5f2ed;font-size:13px;">
          <b>${escapeHtml(item.name || "Item")}</b><br/>
          <span style="color:#a9a296;font-size:11px;">${metaParts}</span>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #262421;color:#e6c69c;font-size:13px;font-weight:700;text-align:right;white-space:nowrap;">
          ₹${lineTotal.toLocaleString("en-IN")}
        </td>
      </tr>`;
  }).join("");

  const paymentSummaryText = isLegacyAdvanceCOD
    ? `Partial Payment — 30% Advance Paid: ₹${advancePaid.toLocaleString("en-IN")} | Remaining 70% Due Before Dispatch: ₹${balanceRemaining.toLocaleString("en-IN")}`
    : isCOD
      ? `Cash on Delivery (COD${codFee > 0 ? ` · incl. ₹${codFee} COD fee` : ""}) — Payable on Delivery: ₹${total.toLocaleString("en-IN")}`
      : `Paid Online: ₹${(advancePaid || total).toLocaleString("en-IN")} (100% Settled)`;

  const addressLine = [
    customer.address,
    [customer.city, customer.state].filter(Boolean).join(", "),
    customer.pincode ? `PIN ${customer.pincode}` : ""
  ].filter(Boolean).join(" · ");

  const bodyHtml = `
    <div style="background:#191714;border:1px solid #2f2a23;border-radius:10px;padding:14px 16px;margin-bottom:18px;">
      <table role="presentation" style="width:100%;border-collapse:collapse;font-size:12px;color:#cfc9bf;">
        <tr>
          <td style="padding:2px 0;">
            <div style="font-size:10px;color:#a9a296;letter-spacing:0.14em;">ORDER ID</div>
            <div style="font-size:15px;font-weight:800;color:#e6c69c;margin-top:3px;">${escapeHtml(orderRef)}</div>
          </td>
          <td style="padding:2px 0;text-align:right;">
            <div style="font-size:10px;color:#a9a296;letter-spacing:0.14em;">STATUS</div>
            <div style="display:inline-block;margin-top:3px;padding:3px 10px;border-radius:999px;background:#132419;border:1px solid #23472f;font-size:11px;font-weight:700;color:#86efac;text-transform:uppercase;letter-spacing:0.08em;">${escapeHtml(orderStatusLabel)}</div>
          </td>
        </tr>
        <tr>
          <td colspan="2" style="padding-top:10px;border-top:1px solid #26221c;font-size:11.5px;color:#a9a296;">
            Placed on: <span style="color:#eae5dc;">${escapeHtml(orderDate)} IST</span>${order.paymentId ? ` &middot; Payment ID: <span style="color:#eae5dc;">${escapeHtml(order.paymentId)}</span>` : ""}
          </td>
        </tr>
      </table>
    </div>
    ${items.length ? `
    <table role="presentation" style="width:100%;border-collapse:collapse;margin-bottom:16px;">
      <thead>
        <tr>
          <th style="text-align:left;padding:6px 8px;border-bottom:1px solid #35302a;color:#a9a296;font-size:10.5px;letter-spacing:0.12em;">ITEM DETAILS</th>
          <th style="text-align:right;padding:6px 8px;border-bottom:1px solid #35302a;color:#a9a296;font-size:10.5px;letter-spacing:0.12em;">AMOUNT</th>
        </tr>
      </thead>
      <tbody>${itemRowsHtml}</tbody>
    </table>` : ""}
    <table role="presentation" style="width:100%;border-collapse:collapse;font-size:13px;color:#cfc9bf;margin-bottom:18px;">
      <tr><td style="padding:4px 0;">Subtotal</td><td style="text-align:right;padding:4px 0;">₹${subtotal.toLocaleString("en-IN")}</td></tr>
      ${promoDiscount > 0 ? `<tr><td style="padding:4px 0;">Volume Discount</td><td style="text-align:right;padding:4px 0;color:#86efac;">−₹${promoDiscount.toLocaleString("en-IN")}</td></tr>` : ""}
      ${couponDiscountVal > 0 ? `<tr><td style="padding:4px 0;">Coupon (${escapeHtml(order.couponCode || "")})</td><td style="text-align:right;padding:4px 0;color:#86efac;">−₹${couponDiscountVal.toLocaleString("en-IN")}</td></tr>` : ""}
      ${prepaidDiscount > 0 ? `<tr><td style="padding:4px 0;">Online Payment (5% Off)</td><td style="text-align:right;padding:4px 0;color:#86efac;">−₹${prepaidDiscount.toLocaleString("en-IN")}</td></tr>` : ""}
      ${codFee > 0 ? `<tr><td style="padding:4px 0;">COD Handling Fee</td><td style="text-align:right;padding:4px 0;color:#e6c69c;">+₹${codFee.toLocaleString("en-IN")}</td></tr>` : ""}
      <tr><td style="padding:4px 0;">Shipping</td><td style="text-align:right;padding:4px 0;color:#86efac;">FREE</td></tr>
      <tr><td style="padding:10px 0 4px;border-top:1px solid #2b2722;font-size:15px;font-weight:800;color:#fff;">Total</td><td style="text-align:right;padding:10px 0 4px;border-top:1px solid #2b2722;font-size:15px;font-weight:800;color:#e6c69c;">₹${total.toLocaleString("en-IN")}</td></tr>
    </table>
    <div style="background:#171512;border:1px solid #292520;border-radius:8px;padding:12px 14px;font-size:12px;line-height:1.5;color:#d6cfc4;margin-bottom:12px;">
      <div style="font-size:10px;letter-spacing:0.14em;color:#d8be9b;font-weight:700;margin-bottom:4px;">PAYMENT DETAILS</div>
      ${escapeHtml(paymentSummaryText)}
    </div>
    ${customer.name || addressLine ? `
    <div style="background:#171512;border:1px solid #292520;border-radius:8px;padding:12px 14px;font-size:12.5px;line-height:1.55;color:#cfc9bf;">
      <div style="font-size:10px;letter-spacing:0.14em;color:#d8be9b;font-weight:700;margin-bottom:4px;">DELIVERY DETAILS</div>
      <b style="color:#fff;">${escapeHtml(customer.name || recipientName)}</b><br/>
      ${addressLine ? `${escapeHtml(addressLine)}<br/>` : ""}
      ${customer.phone ? `Phone: ${escapeHtml(customer.phone)}` : ""}${customer.phone && customer.email ? " &middot; " : ""}${customer.email ? `Email: ${escapeHtml(customer.email)}` : ""}
    </div>` : ""}`;

  const html = renderEnytmEmail({
    preheader: `${isPlaced ? "Order confirmed" : "Order delivered"} (${orderRef}) — Total ₹${total.toLocaleString("en-IN")}.`,
    badge: isPlaced ? "ORDER CONFIRMED" : "ORDER DELIVERED",
    title: heading,
    subtitle: `Hi ${escapeHtml(recipientName)}, thank you for shopping with ENYTM APPARELS.`,
    bodyHtml,
    ctaLabel: "TRACK & VIEW ORDER",
    ctaUrl: trackUrl,
    footerNote: isPlaced
      ? "We are preparing your garments with care. You can track live updates anytime from the button above."
      : "We hope you love wearing ENYTM. Need help with anything? Visit your order page.",
    appUrl,
  });

  const itemsTextLines = items.map(item => {
    const lineTotal = Number(item.price || 0) * Number(item.qty || 1);
    return `• ${item.name} (Size: ${item.size || "Standard"}, Qty: ${Number(item.qty || 1)}) — ₹${lineTotal.toLocaleString("en-IN")}`;
  }).join("\n");

  const itemsBrief = items.length
    ? items.map(i => `${i.name} (${i.size || "Std"}×${i.qty || 1})`).join(", ").slice(0, 120)
    : "ENYTM Apparel";

  const whatsappText = isPlaced
    ? [
      `Hi ${recipientName}, your *ENYTM APPARELS* order is confirmed! 🖤`,
      ``,
      `*Order ID:* ${orderRef}`,
      itemsTextLines ? `\n*Order Items:*\n${itemsTextLines}` : "",
      ``,
      `*Total:* ₹${total.toLocaleString("en-IN")} (Free Shipping)`,
      `*Payment:* ${paymentSummaryText}`,
      addressLine ? `\n*Deliver To:*\n${customer.name || recipientName}\n${addressLine}${customer.phone ? `\nPhone: ${customer.phone}` : ""}` : "",
      `\n*Track Order:* ${trackUrl}`
    ].filter(Boolean).join("\n")
    : `Hi ${recipientName}, your ENYTM APPARELS order *${orderRef}* has been delivered! Thank you for shopping with us.\nView order: ${trackUrl}`;

  return { subject, html, whatsappText, itemsBrief, orderRef, total };
}

function getAdminNotificationEmails() {
  const raw = process.env.ADMIN_NOTIFICATION_EMAIL || process.env.ADMIN_ORDER_EMAIL || process.env.ADMIN_EMAIL || db.data?.settings?.supportEmail || "";
  const list = String(raw)
    .split(/[,;\s]+/)
    .map(e => e.trim().toLowerCase())
    .filter(e => validEmail(e));
  return Array.from(new Set(list));
}

async function notifyOrder(order, type, req = null) {
  let user = findUserById(order.userId, order.customer?.email);
  if (!user && (order.userId || order.customer?.email)) {
    try {
      await db.read(["users"]);
      user = findUserById(order.userId, order.customer?.email);
    } catch { }
  }
  order.notifications = order.notifications || {};
  const isPlaced = type === "placed";
  const recipientEmail = order.customer?.email || user?.email;
  const recipientPhone = order.customer?.phone || user?.phone;
  const recipientName = order.customer?.name || user?.name || "Customer";
  const appUrl = resolveAppUrl(req);
  const canSendEmail = Boolean(recipientEmail) && !order.notifications[`${type}EmailAt`] && (!user || user.emailOptIn !== false);
  const canSendWhatsApp = Boolean(recipientPhone) && Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) && (!user || user.whatsappOptIn !== false);

  const { subject, html, whatsappText, itemsBrief, orderRef, total } = buildOrderNotificationContent(order, type, recipientName, appUrl);

  // Run Customer Email, Admin New-Order Email, and WhatsApp in parallel for minimal checkout latency
  const emailPromise = canSendEmail
    ? sendEmail(recipientEmail, subject, html)
      .then(emailRes => { if (emailRes && !emailRes.skipped) order.notifications[`${type}EmailAt`] = Date.now(); })
      .catch(e => { console.error(`[ENYTM EMAIL ${type}]`, e.message); })
    : Promise.resolve();

  const adminEmails = isPlaced ? getAdminNotificationEmails() : [];
  const adminEmailPromise = (isPlaced && adminEmails.length && !order.notifications.placedAdminEmailAt)
    ? (async () => {
      const isCOD = order.paymentMethod === "cod";
      const customer = order.customer || {};
      const items = Array.isArray(order.items) ? order.items : [];
      const addressLine = [
        customer.address,
        [customer.city, customer.state].filter(Boolean).join(", "),
        customer.pincode ? `PIN ${customer.pincode}` : ""
      ].filter(Boolean).join(" · ");
      const itemLines = items.map(item => {
        const unitPrice = Number(item.price || 0);
        const qty = Number(item.qty || 1);
        return `<tr>
            <td style="padding:8px;border-bottom:1px solid #262421;color:#f5f2ed;font-size:12.5px;">
              <b>${escapeHtml(item.name || "Item")}</b><br/>
              <span style="color:#a9a296;font-size:11px;">${item.colorName ? `${escapeHtml(item.colorName)} · ` : ""}Size: ${escapeHtml(item.size || "Std")} · Qty: ${qty}</span>
            </td>
            <td style="padding:8px;border-bottom:1px solid #262421;color:#e6c69c;font-size:12.5px;font-weight:700;text-align:right;white-space:nowrap;">₹${(unitPrice * qty).toLocaleString("en-IN")}</td>
          </tr>`;
      }).join("");
      const adminBodyHtml = `
          <div style="background:#181613;border:1px solid #352e24;border-radius:10px;padding:14px 16px;margin-bottom:14px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:13px;">
              <tr><td style="padding:3px 0;color:#a9a296;">Order Reference</td><td style="padding:3px 0;text-align:right;font-weight:800;color:#e6c69c;">${escapeHtml(orderRef)}</td></tr>
              <tr><td style="padding:5px 0 0;color:#a9a296;">Payment Method</td><td style="padding:5px 0 0;text-align:right;color:#f5f2ed;font-weight:700;">${isCOD ? "Cash on Delivery (COD)" : "Paid Online (Razorpay)"}</td></tr>
              <tr><td style="padding:5px 0 0;color:#a9a296;">Order Total</td><td style="padding:5px 0 0;text-align:right;color:#4ade80;font-weight:800;">₹${total.toLocaleString("en-IN")}</td></tr>
              ${order.paymentId ? `<tr><td style="padding:5px 0 0;color:#a9a296;">Payment ID</td><td style="padding:5px 0 0;text-align:right;color:#f5f2ed;font-family:monospace;">${escapeHtml(order.paymentId)}</td></tr>` : ""}
            </table>
          </div>
          <div style="background:#151412;border:1px solid #292520;border-radius:10px;padding:12px 14px;margin-bottom:14px;font-size:12.5px;line-height:1.6;color:#d6cfc4;">
            <div style="font-size:10px;letter-spacing:0.14em;color:#d8be9b;font-weight:700;margin-bottom:4px;">CUSTOMER DETAILS</div>
            <b style="color:#fff;">${escapeHtml(customer.name || recipientName)}</b><br/>
            ${customer.phone ? `Phone: ${escapeHtml(customer.phone)}<br/>` : ""}
            ${recipientEmail ? `Email: ${escapeHtml(recipientEmail)}<br/>` : ""}
            ${addressLine ? `Address: ${escapeHtml(addressLine)}` : ""}
          </div>
          ${itemLines ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin-bottom:8px;"><tbody>${itemLines}</tbody></table>` : ""}`;
      const adminHtml = renderEnytmEmail({
        preheader: `New ${isCOD ? "COD" : "Paid"} order ${orderRef} — ₹${total.toLocaleString("en-IN")} from ${recipientName}.`,
        badge: "NEW ORDER · ADMIN ALERT",
        title: `New Order Received: ${orderRef}`,
        subtitle: `${escapeHtml(recipientName)} · ₹${total.toLocaleString("en-IN")} (${isCOD ? "COD" : "Online"})`,
        bodyHtml: adminBodyHtml,
        ctaLabel: "OPEN ADMIN PANEL",
        ctaUrl: `${appUrl.replace(/\/+$/, "")}/admin`,
        footerNote: "Automated store order alert from ENYTM APPARELS.",
        appUrl,
      });
      const adminSubject = `[NEW ORDER] ENYTM ${orderRef} — ₹${total.toLocaleString("en-IN")} (${isCOD ? "COD" : "PREPAID"})`;
      const results = await Promise.allSettled(adminEmails.map(to => sendEmail(to, adminSubject, adminHtml)));
      if (results.some(r => r.status === "fulfilled" && r.value?.sent)) {
        order.notifications.placedAdminEmailAt = Date.now();
      }
    })().catch(e => { console.error("[ENYTM ADMIN EMAIL placed]", e.message); })
    : Promise.resolve();

  const waPromise = (canSendWhatsApp && !order.notifications[`${type}WhatsAppAt`])
    ? (async () => {
      const templateName = isPlaced ? process.env.WHATSAPP_ORDER_PLACED_TEMPLATE : process.env.WHATSAPP_ORDER_DELIVERED_TEMPLATE;
      const params = isPlaced
        ? [recipientName, orderRef, `₹${total.toLocaleString("en-IN")} (${itemsBrief})`]
        : [recipientName, orderRef];
      let waRes = null;
      if (templateName) {
        try {
          waRes = await sendWhatsAppTemplate(recipientPhone, templateName, process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en_US", params);
        } catch (tplErr) {
          console.error(`[ENYTM WHATSAPP TEMPLATE ${type}]`, tplErr.message);
          waRes = await sendWhatsApp(recipientPhone, whatsappText);
        }
      } else {
        waRes = await sendWhatsApp(recipientPhone, whatsappText);
      }
      if (waRes && !waRes.skipped) {
        order.notifications[`${type}WhatsAppAt`] = Date.now();
      }
    })().catch(e => { console.error(`[ENYTM WHATSAPP ${type}]`, e.message); })
    : Promise.resolve();

  await Promise.allSettled([emailPromise, adminEmailPromise, waPromise]);
  order.updatedAt = Date.now();
  await db.saveDoc("orders", order);
}
async function notifyOrderStatus(order, req = null) {
  const user = db.data.users.find(u => String(u.id) === String(order.userId));
  if (!user && !order?.customer?.email) return;
  const recipientName = user?.name || order?.customer?.name || "Customer";
  const recipientEmail = user?.email || order?.customer?.email || "";
  const recipientPhone = user?.phone || order?.customer?.phone || "";
  const labels = { payment_pending: "Payment pending", confirmed: "Order confirmed", processing: "Processing", packed: "Packed", shipped: "Shipped", out_for_delivery: "Out for delivery", delivered: "Delivered", cancelled: "Cancelled" };
  const label = labels[order.status] || String(order.status || "").replace(/_/g, " ");
  const tracking = order.tracking || {};
  const appUrl = resolveAppUrl(req);
  const trackToken = createOrderTrackToken(order.id);
  const total = Number(order.total || 0);
  const advancePaid = Number(order.advancePaid || 0);
  const balancePaid = Number(order.balancePaid || 0);
  const balanceRemaining = Math.max(0, total - advancePaid - balancePaid);
  const isPackedBalanceDue =
    String(order.status || "").toLowerCase() === "packed" &&
    String(order.paymentStatus || "").toLowerCase() !== "paid" &&
    advancePaid > 0 &&
    balanceRemaining > 0;
  const websiteOrderUrl = `${appUrl}/order/${order.id}?t=${trackToken}`;
  const payBalanceUrl = `${websiteOrderUrl}&payBalance=1`;
  const orderUrl = isPackedBalanceDue ? payBalanceUrl : (tracking.trackingUrl || websiteOrderUrl);
  const orderRef = order.receipt || order.id;
  const statusBodyHtml = isPackedBalanceDue ? `
    <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#d6cfc4;">
      Hi <strong style="color:#ffffff;">${escapeHtml(recipientName)}</strong>, great news — your ENYTM APPARELS order has been <strong style="color:#e6c69c;">PACKED</strong> and is ready for dispatch!
    </p>
    <p style="margin:0 0 16px;font-size:13.5px;line-height:1.65;color:#cfc8bc;">
      Since you placed this order with <strong>30% Advance</strong>, please complete your remaining payment of <strong style="color:#e6c69c;">₹${balanceRemaining.toLocaleString("en-IN")}</strong> on our website so we can ship your order right away.
    </p>
    <div style="background:#181613;border:1px solid #443828;border-radius:10px;padding:16px 18px;margin-bottom:14px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:13px;">
        <tr>
          <td style="padding:4px 0;color:#a9a296;">Order Reference</td>
          <td style="padding:4px 0;text-align:right;font-weight:800;color:#e6c69c;">${escapeHtml(orderRef)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0 0;color:#a9a296;">Current Status</td>
          <td style="padding:6px 0 0;text-align:right;">
            <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#221e17;border:1px solid #443828;color:#e6c69c;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">
              PACKED
            </span>
          </td>
        </tr>
        <tr>
          <td style="padding:6px 0 0;color:#a9a296;">Order Total</td>
          <td style="padding:6px 0 0;text-align:right;color:#f5f2ed;">₹${total.toLocaleString("en-IN")}</td>
        </tr>
        <tr>
          <td style="padding:6px 0 0;color:#a9a296;">Advance Paid Online (30%)</td>
          <td style="padding:6px 0 0;text-align:right;color:#4ade80;font-weight:700;">₹${advancePaid.toLocaleString("en-IN")}</td>
        </tr>
        <tr>
          <td style="padding:8px 0 0;color:#e6c69c;font-weight:700;">Remaining Balance Due (70%)</td>
          <td style="padding:8px 0 0;text-align:right;color:#e6c69c;font-size:15px;font-weight:800;">₹${balanceRemaining.toLocaleString("en-IN")}</td>
        </tr>
      </table>
    </div>
    <p style="margin:8px 0 0;font-size:12px;line-height:1.6;color:#a9a296;">
      Payment Link on ENYTM Website:<br />
      <a href="${escapeHtml(payBalanceUrl)}" style="color:#e6c69c;word-break:break-all;">${escapeHtml(payBalanceUrl)}</a>
    </p>` : `
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#d6cfc4;">
      Hi <strong style="color:#ffffff;">${escapeHtml(recipientName)}</strong>, there is a new update on your order.
    </p>
    <div style="background:#181613;border:1px solid #352e24;border-radius:10px;padding:16px 18px;margin-bottom:14px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:13px;">
        <tr>
          <td style="padding:4px 0;color:#a9a296;">Order Reference</td>
          <td style="padding:4px 0;text-align:right;font-weight:800;color:#e6c69c;">${escapeHtml(orderRef)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0 0;color:#a9a296;">Current Status</td>
          <td style="padding:6px 0 0;text-align:right;">
            <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#221e17;border:1px solid #443828;color:#e6c69c;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">
              ${escapeHtml(label)}
            </span>
          </td>
        </tr>
        ${tracking.courier ? `<tr><td style="padding:8px 0 0;color:#a9a296;">Courier Partner</td><td style="padding:8px 0 0;text-align:right;color:#f5f2ed;font-weight:600;">${escapeHtml(tracking.courier)}</td></tr>` : ""}
        ${tracking.trackingNumber ? `<tr><td style="padding:6px 0 0;color:#a9a296;">Tracking / AWB</td><td style="padding:6px 0 0;text-align:right;color:#f5f2ed;font-family:monospace;font-weight:700;">${escapeHtml(tracking.trackingNumber)}</td></tr>` : ""}
      </table>
    </div>`;
  const html = renderEnytmEmail({
    preheader: isPackedBalanceDue
      ? `Order ${orderRef} is packed! Complete your remaining payment of ₹${balanceRemaining.toLocaleString("en-IN")} on our website.`
      : `Order ${orderRef} is now: ${label}.`,
    badge: isPackedBalanceDue ? "PACKED · PAYMENT REQUIRED" : "ORDER UPDATE",
    title: isPackedBalanceDue ? "Order Packed — Complete Remaining Payment" : `Status: ${label}`,
    subtitle: `Order ${escapeHtml(orderRef)}`,
    bodyHtml: statusBodyHtml,
    ctaLabel: isPackedBalanceDue
      ? `PAY REMAINING BALANCE (₹${balanceRemaining.toLocaleString("en-IN")})`
      : (tracking.trackingUrl ? "TRACK SHIPMENT" : "VIEW ORDER DETAILS"),
    ctaUrl: orderUrl,
    footerNote: isPackedBalanceDue
      ? "Once payment is completed on enytm.co.in, your order status and payment details update immediately and dispatch begins."
      : "Thank you for shopping with ENYTM APPARELS.",
    appUrl,
  });
  const emailSubject = isPackedBalanceDue
    ? `ENYTM Order Packed — Pay Remaining ₹${balanceRemaining.toLocaleString("en-IN")} (${orderRef})`
    : `ENYTM order update — ${orderRef}: ${label}`;
  if ((!user || user.emailOptIn !== false) && recipientEmail) {
    try { await sendEmail(recipientEmail, emailSubject, html); } catch (e) { console.error("[ENYTM STATUS EMAIL]", e.message); }
  }
  // Transactional WhatsApp messages require approved templates outside the customer-service window.
  if ((!user || user.whatsappOptIn !== false) && recipientPhone && process.env.WHATSAPP_ORDER_STATUS_TEMPLATE) {
    try { await sendWhatsAppTemplate(recipientPhone, process.env.WHATSAPP_ORDER_STATUS_TEMPLATE, process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en_US", [recipientName, orderRef, label, tracking.trackingNumber || "Not available"]); } catch (e) { console.error("[ENYTM STATUS WHATSAPP]", e.message); }
  }
}


function deductStock(items) {
  for (const item of items || []) {
    const pId = Number(item.productId || item.id);
    const product = db.data.products.find(p => p.id === pId);
    if (!product) continue;
    const qty = Number(item.qty || 0);
    product.stock = Math.max(0, Number(product.stock || 0) - qty);

    if (Array.isArray(product.colorVariants) && product.colorVariants.length > 0) {
      const v = product.colorVariants.find(v => v.id === item.variantId || v.slug === item.variantSlug) || product.colorVariants[0];
      if (v) {
        if (v.sizeStock && item.size && typeof v.sizeStock[item.size] !== "undefined") {
          v.sizeStock[item.size] = Math.max(0, Number(v.sizeStock[item.size] || 0) - qty);
        }
        v.stock = Object.entries(v.sizeStock || {}).reduce((sum, [s, q]) => v.sizeEnabled?.[s] !== false ? sum + Number(q || 0) : sum, 0);
      }
      product.stock = product.colorVariants.reduce((sum, cv) => cv.isActive !== false ? sum + Number(cv.stock || 0) : sum, 0);
    } else if (product.sizeStock && item.size && typeof product.sizeStock[item.size] !== "undefined") {
      product.sizeStock[item.size] = Math.max(0, Number(product.sizeStock[item.size] || 0) - qty);
    }

    // Async persist to MongoDB
    (async () => {
      try {
        const col = (await db.connect()).collection("products");
        await col.updateOne({ id: pId }, { $set: { stock: product.stock, sizeStock: product.sizeStock, colorVariants: product.colorVariants } });
        delete db.cacheTimestamps["products"];
      } catch (e) {
        console.error("[MongoDB] Stock deduction persist error:", e.message);
      }
    })();
  }
}

function restoreStock(items) {
  for (const item of items || []) {
    const pId = Number(item.productId || item.id);
    const product = db.data.products.find(p => p.id === pId);
    if (!product) continue;
    const qty = Number(item.qty || 0);
    product.stock = Number(product.stock || 0) + qty;

    if (Array.isArray(product.colorVariants) && product.colorVariants.length > 0) {
      const v = product.colorVariants.find(v => v.id === item.variantId || v.slug === item.variantSlug) || product.colorVariants[0];
      if (v) {
        if (v.sizeStock && item.size && typeof v.sizeStock[item.size] !== "undefined") {
          v.sizeStock[item.size] = Number(v.sizeStock[item.size] || 0) + qty;
        }
        v.stock = Object.entries(v.sizeStock || {}).reduce((sum, [s, q]) => v.sizeEnabled?.[s] !== false ? sum + Number(q || 0) : sum, 0);
      }
      product.stock = product.colorVariants.reduce((sum, cv) => cv.isActive !== false ? sum + Number(cv.stock || 0) : sum, 0);
    } else if (product.sizeStock && item.size && typeof product.sizeStock[item.size] !== "undefined") {
      product.sizeStock[item.size] = Number(product.sizeStock[item.size] || 0) + qty;
    }

    // Async persist to MongoDB
    (async () => {
      try {
        const col = (await db.connect()).collection("products");
        await col.updateOne({ id: pId }, { $set: { stock: product.stock, sizeStock: product.sizeStock, colorVariants: product.colorVariants } });
        delete db.cacheTimestamps["products"];
      } catch (e) {
        console.error("[MongoDB] Stock restore persist error:", e.message);
      }
    })();
  }
}

// Razorpay webhook must receive the raw body.
app.post("/api/webhooks/razorpay", express.raw({ type: "application/json" }), async (req, res) => {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const expected = crypto.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET || "").update(req.body).digest("hex");
    if (!signature || signature !== expected) return res.status(400).send("Invalid signature");
    const event = JSON.parse(req.body.toString("utf8"));
    const eventName = String(event?.event || "");
    const payment = event.payload?.payment?.entity;
    const rpOrderEntity = event.payload?.order?.entity;
    const targetRpOrderId = payment?.order_id || rpOrderEntity?.id;
    if (targetRpOrderId && ["payment.captured", "payment.authorized", "order.paid"].includes(eventName)) {
      try { await db.read(["orders", "users", "products", "coupons", "carts"], true); } catch { }
      const order = (db.data.orders || []).find(o =>
        o.razorpayOrderId === targetRpOrderId ||
        o.razorpayOrderIds?.advance === targetRpOrderId ||
        o.razorpayOrderIds?.balance === targetRpOrderId ||
        o.razorpayOrderIds?.full === targetRpOrderId
      );
      if (order) {
        const payId = payment?.id || `webhook_${targetRpOrderId}`;
        const stage = order.razorpayOrderIds?.balance === targetRpOrderId
          ? "balance"
          : (order.paymentPlan === "full" ? "full" : "advance");
        if (payment?.status === "authorized" && payment?.amount && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
          try {
            const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
            await razorpay.payments.capture(payment.id, payment.amount, payment.currency || "INR");
          } catch { }
        }
        await finalizeVerifiedOrderPayment(order, {
          razorpay_payment_id: payId,
          stage,
          authUserId: order.userId,
          req
        });
      }
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(400).send("Webhook error");
  }
});

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

let legacyBadgesCleared = false;
async function clearLegacyProductBadgesOnce() {
  if (legacyBadgesCleared) return;
  legacyBadgesCleared = true;
  try {
    const mongoDb = await db.connect();
    await mongoDb.collection("products").updateMany(
      {},
      { $unset: { badge: "", "colorVariants.$[].badgeOverride": "" } }
    );
  } catch (e) {
    legacyBadgesCleared = false;
  }
}

function stripProductStaticBadges(prod) {
  if (!prod) return prod;
  const cleaned = { ...prod };
  delete cleaned.badge;
  delete cleaned.liveBadge;
  delete cleaned.liveStats;
  if (Array.isArray(cleaned.colorVariants)) {
    cleaned.colorVariants = cleaned.colorVariants.map(v => {
      if (!v) return v;
      const cv = { ...v };
      delete cv.badgeOverride;
      delete cv.liveBadge;
      delete cv.liveStats;
      return cv;
    });
  }
  return cleaned;
}

async function getLiveEnrichedProducts(forceFresh = false) {
  await clearLegacyProductBadgesOnce();
  try {
    await db.read(["products", "orders", "reviews", "wishlists", "carts"], forceFresh);
  } catch (e) {
    console.error("[MongoDB] Live catalog read error:", e.message);
  }
  const rawProducts = db.data.products || [];
  const normalized = rawProducts.map(p => normalizeProduct(p));
  return enrichProductsWithRealTimeBadges({
    products: normalized,
    orders: db.data.orders || [],
    reviews: db.data.reviews || [],
    wishlists: db.data.wishlists || [],
    carts: db.data.carts || []
  });
}

app.get("/api/products", async (req, res) => {
  const enriched = await getLiveEnrichedProducts(false);
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  // If client explicitly requests flattened variant cards for storefront catalog
  if (req.query.flatten === "true") {
    return res.json(flattenProductsForStorefront(enriched));
  }

  // If raw parent products requested
  res.json(enriched);
});

app.get("/api/products/catalog", async (req, res) => {
  const enriched = await getLiveEnrichedProducts(false);
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.json(flattenProductsForStorefront(enriched));
});

app.get("/api/products/:idOrSlug", async (req, res) => {
  const enriched = await getLiveEnrichedProducts(false);
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const param = String(req.params.idOrSlug).trim().toLowerCase();
  const product = enriched.find(p =>
    String(p.id) === param ||
    String(p._id) === param ||
    (p.slug && String(p.slug).toLowerCase() === param) ||
    slugify(p.name) === param
  );
  if (!product) return res.status(404).json({ message: "Product not found" });
  res.json(product);
});

app.get("/api/products/:idOrSlug/variants/:variantSlug", async (req, res) => {
  const enriched = await getLiveEnrichedProducts(false);
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const param = String(req.params.idOrSlug).trim().toLowerCase();
  const varParam = String(req.params.variantSlug).trim().toLowerCase();
  const product = enriched.find(p =>
    String(p.id) === param ||
    String(p._id) === param ||
    (p.slug && String(p.slug).toLowerCase() === param) ||
    slugify(p.name) === param
  );
  if (!product) return res.status(404).json({ message: "Product not found" });
  const variant = (product.colorVariants || []).find(v =>
    String(v.id).toLowerCase() === varParam ||
    String(v.slug).toLowerCase() === varParam
  );
  res.json({ product, selectedVariant: variant || product.colorVariants[0] });
});
app.get("/api/settings", async (req, res) => {
  try {
    await db.read("settings");
  } catch (e) {
    console.error("[MongoDB] Settings read error:", e.message);
  }
  res.setHeader("Cache-Control", "public, max-age=10, s-maxage=60, stale-while-revalidate=300");
  res.json(db.data.settings || {});
});


app.post("/api/auth/register/send-otp", async (req, res) => {
  try { await db.read(["users", "pendingOtps"], true); } catch (e) { }
  if (!Array.isArray(db.data.users)) db.data.users = [];
  if (!Array.isArray(db.data.pendingOtps)) db.data.pendingOtps = [];
  const { name, email, phone, password } = req.body;
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const normalizedPhone = normalizeIndianPhone(phone);

  if (!name || !normalizedEmail || !password) {
    return res.status(400).json({
      message: "Name, email and password are required."
    });
  }

  if (!validEmail(normalizedEmail)) {
    return res.status(400).json({
      message: "Please enter a valid email address."
    });
  }

  if (!normalizedPhone) {
    return res.status(400).json({
      message: "Please enter a valid 10-digit Indian mobile number."
    });
  }

  if (String(password).length < 6) {
    return res.status(400).json({
      message: "Password must be at least 6 characters."
    });
  }

  if (db.data.users.some(
    u => String(u.email).trim().toLowerCase() === normalizedEmail
  )) {
    return res.status(409).json({
      message: "This email is already registered. Please login instead."
    });
  }

  if (db.data.users.some(
    u => normalizeIndianPhone(u.phone) === normalizedPhone
  )) {
    return res.status(409).json({
      message: "This mobile number is already registered. Please login instead."
    });
  }

  const now = Date.now();
  const recent = db.data.pendingOtps.find(
    x => x.email === normalizedEmail && now - x.createdAt < 60000
  );

  if (recent) {
    return res.status(429).json({
      message: "OTP was just sent. Please wait 60 seconds before requesting another."
    });
  }

  const emailOtp = generateOtp();
  const challengeId = crypto.randomUUID();

  const challenge = {
    id: challengeId,
    name: String(name).trim(),
    email: normalizedEmail,
    phone: normalizedPhone,
    password,
    emailOtpHash: otpHash(emailOtp),
    attempts: 0,
    createdAt: now,
    expiresAt: now + 10 * 60 * 1000
  };

  try {
    const emailResult = await sendEmail(
      normalizedEmail,
      "Your ENYTM verification code",
      buildOtpEmailHtml({
        badge: "EMAIL VERIFICATION",
        title: "Verify your email address",
        greetingName: challenge.name,
        introText: "welcome to ENYTM APPARELS. Enter the 6-digit code below to verify your email and complete your account setup:",
        code: emailOtp,
        expiryMinutes: 10,
        ignoreNote: "If you did not create an ENYTM APPARELS account, you can safely ignore this email.",
      })
    );

    if (emailResult.skipped && process.env.OTP_DEV_MODE !== "true") {
      throw new Error("Email OTP is not configured. Check SMTP credentials in .env.");
    }

    db.data.pendingOtps = db.data.pendingOtps.filter(
      x => x.email !== normalizedEmail
    );
    db.data.pendingOtps.push(challenge);
    await db.write(["pendingOtps"]);

    if (process.env.OTP_DEV_MODE === "true") {
      console.log(`[ENYTM DEV OTP] ${normalizedEmail}: ${emailOtp}`);
    }

    return res.json({
      challengeId,
      message: `Email verification code sent to ${normalizedEmail}.`
    });
  } catch (error) {
    console.error("[ENYTM EMAIL OTP]", error.message);
    return res.status(503).json({
      message: error.message || "Could not send email verification code."
    });
  }
});

app.post("/api/auth/register/verify-otp", async (req, res) => {
  try { await db.read(["users", "pendingOtps"], true); } catch (e) { }
  if (!Array.isArray(db.data.users)) db.data.users = [];
  if (!Array.isArray(db.data.pendingOtps)) db.data.pendingOtps = [];
  const {
    challengeId,
    emailOtp,
    whatsappOptIn = true,
    emailOptIn = true
  } = req.body;

  const challenge = db.data.pendingOtps.find(
    x => x.id === challengeId
  );

  if (!challenge) {
    return res.status(400).json({
      message: "Verification session expired. Please request a new email OTP."
    });
  }

  if (Date.now() > challenge.expiresAt) {
    db.data.pendingOtps = db.data.pendingOtps.filter(
      x => x.id !== challengeId
    );
    await db.write(["pendingOtps"]);

    return res.status(400).json({
      message: "Email OTP expired. Please request a new one."
    });
  }

  if (challenge.attempts >= 5) {
    return res.status(429).json({
      message: "Too many incorrect attempts. Please request a new email OTP."
    });
  }

  if (otpHash(String(emailOtp || "")) !== challenge.emailOtpHash) {
    challenge.attempts += 1;
    await db.write(["pendingOtps"]);

    return res.status(400).json({
      message: "Incorrect email OTP. Please check the code and try again."
    });
  }

  if (db.data.users.some(
    u => String(u.email).trim().toLowerCase() === challenge.email
  )) {
    db.data.pendingOtps = db.data.pendingOtps.filter(
      x => x.id !== challengeId
    );
    await db.write(["pendingOtps"]);

    return res.status(409).json({
      message: "This email is already registered. Please login instead."
    });
  }

  if (db.data.users.some(
    u => normalizeIndianPhone(u.phone) === challenge.phone
  )) {
    db.data.pendingOtps = db.data.pendingOtps.filter(
      x => x.id !== challengeId
    );
    await db.write(["pendingOtps"]);

    return res.status(409).json({
      message: "This mobile number is already registered. Please login instead."
    });
  }

  const user = {
    id: crypto.randomUUID(),
    name: challenge.name,
    email: challenge.email,
    phone: challenge.phone,
    passwordHash: await bcrypt.hash(challenge.password, 12),
    whatsappOptIn: Boolean(whatsappOptIn),
    emailOptIn: Boolean(emailOptIn),
    emailVerified: true,
    phoneVerified: false,
    role: "customer",
    createdAt: Date.now(),
    lastLoginAt: Date.now()
  };

  db.data.users.push(user);
  db.data.pendingOtps = db.data.pendingOtps.filter(
    x => x.id !== challengeId
  );
  await db.write(["users", "pendingOtps"]);

  return res.json({
    token: signUser(user),
    user: publicUser(user),
    message: "Account created and email verified successfully."
  });
});


app.post("/api/auth/register/verify-otp", async (req, res) => {
  const { challengeId, emailOtp, phoneOtp, whatsappOptIn = true, emailOptIn = true } = req.body;
  const challenge = db.data.pendingOtps.find(x => x.id === challengeId);
  if (!challenge) return res.status(400).json({ message: "Verification session expired. Please request new OTPs." });
  if (Date.now() > challenge.expiresAt) return res.status(400).json({ message: "OTP expired. Please request new OTPs." });
  if (challenge.attempts >= 5) return res.status(429).json({ message: "Too many incorrect attempts. Please request new OTPs." });

  const emailOk = otpHash(String(emailOtp || "")) === challenge.emailOtpHash;
  let phoneOk = false;
  try {
    phoneOk = await checkTwilioSmsVerification(challenge.phone, String(phoneOtp || ""));
  } catch (e) {
    return res.status(503).json({ message: e.message || "Could not verify mobile OTP." });
  }

  if (!emailOk || !phoneOk) {
    challenge.attempts += 1;
    await db.write();
    return res.status(400).json({ message: "Incorrect email or mobile OTP. Please check both codes." });
  }

  if (db.data.users.some(u => String(u.email).toLowerCase() === challenge.email)) {
    db.data.pendingOtps = db.data.pendingOtps.filter(x => x.id !== challengeId);
    await db.write();
    return res.status(409).json({ message: "This email is already registered. Please login instead." });
  }
  if (db.data.users.some(u => normalizeIndianPhone(u.phone) === challenge.phone)) {
    db.data.pendingOtps = db.data.pendingOtps.filter(x => x.id !== challengeId);
    await db.write();
    return res.status(409).json({ message: "This mobile number is already registered. Please login instead." });
  }

  const user = {
    id: crypto.randomUUID(),
    name: challenge.name,
    email: challenge.email,
    phone: challenge.phone,
    passwordHash: await bcrypt.hash(challenge.password, 12),
    whatsappOptIn: Boolean(whatsappOptIn),
    emailOptIn: Boolean(emailOptIn),
    emailVerified: true,
    phoneVerified: true,
    role: "customer",
    createdAt: Date.now(),
    lastLoginAt: Date.now()
  };
  db.data.users.push(user);
  db.data.pendingOtps = db.data.pendingOtps.filter(x => x.id !== challengeId);
  await db.write();
  res.json({ token: signUser(user), user: publicUser(user), message: "Account created and both email and mobile numbers verified." });
});


app.post("/api/auth/password-reset/send-otp", async (req, res) => {
  try { await db.read(["users", "passwordResetOtps"], true); } catch (e) { }
  if (!Array.isArray(db.data.users)) db.data.users = [];
  const email = String(req.body.email || "").trim().toLowerCase();
  if (!validEmail(email)) return res.status(400).json({ message: "Please enter a valid email address." });
  const user = db.data.users.find(u => String(u.email).toLowerCase() === email);
  // Avoid revealing whether an account exists. In development mode, the OTP is logged locally.
  if (!user) return res.json({ message: "If that email is registered, a reset code has been sent." });
  db.data.passwordResetOtps ||= [];
  const now = Date.now();
  const recent = db.data.passwordResetOtps.find(x => x.email === email && now - x.createdAt < 60000);
  if (recent) return res.status(429).json({ message: "A reset code was just requested. Please wait 60 seconds." });
  const code = generateOtp();
  const challengeId = crypto.randomUUID();
  try {
    const result = await sendEmail(
      email,
      "Reset your ENYTM password",
      buildOtpEmailHtml({
        badge: "PASSWORD RESET",
        title: "Reset your password",
        greetingName: user.name || "there",
        introText: "we received a request to reset the password for your ENYTM APPARELS account. Use the verification code below to proceed:",
        code,
        expiryMinutes: 10,
        ignoreNote: "If you did not request a password reset, you can safely ignore this email — your password will remain unchanged.",
      })
    );
    if (result.skipped && String(process.env.OTP_DEV_MODE) !== "true") throw new Error("Password reset email is not configured.");
    db.data.passwordResetOtps = db.data.passwordResetOtps.filter(x => x.email !== email);
    db.data.passwordResetOtps.push({ id: challengeId, email, codeHash: otpHash(code), attempts: 0, createdAt: now, expiresAt: now + 10 * 60 * 1000 });
    await db.write(["passwordResetOtps"]);
    if (String(process.env.OTP_DEV_MODE) === "true") console.log(`[ENYTM DEV PASSWORD RESET] ${email}: ${code}`);
    return res.json({ challengeId, message: "If that email is registered, a reset code has been sent." });
  } catch (e) {
    return res.status(503).json({ message: e.message || "Could not send reset code." });
  }
});

app.post("/api/auth/password-reset/confirm", async (req, res) => {
  try { await db.read(["users", "passwordResetOtps"], true); } catch (e) { }
  if (!Array.isArray(db.data.users)) db.data.users = [];
  const { challengeId, otp, password } = req.body;
  if (String(password || "").length < 8) return res.status(400).json({ message: "Your new password must be at least 8 characters." });
  db.data.passwordResetOtps ||= [];
  const challenge = db.data.passwordResetOtps.find(x => x.id === challengeId);
  if (!challenge || Date.now() > challenge.expiresAt) return res.status(400).json({ message: "Reset code expired. Please request another code." });
  if (challenge.attempts >= 5) return res.status(429).json({ message: "Too many attempts. Request a new reset code." });
  if (otpHash(String(otp || "")) !== challenge.codeHash) {
    challenge.attempts += 1; await db.write(["passwordResetOtps"]);
    return res.status(400).json({ message: "Incorrect reset code." });
  }
  const user = db.data.users.find(u => String(u.email).toLowerCase() === challenge.email);
  if (!user) return res.status(400).json({ message: "Could not reset password. Please request a new code." });
  user.passwordHash = await bcrypt.hash(String(password), 12);
  db.data.passwordResetOtps = db.data.passwordResetOtps.filter(x => x.id !== challengeId);
  await db.write(["users", "passwordResetOtps"]);
  return res.json({ message: "Password updated successfully." });
});

app.post("/api/auth/login", async (req, res) => {
  try { await db.read("users"); } catch (e) { }
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");
  const configuredAdminEmail = String(process.env.ADMIN_EMAIL || "admin@enytm.co.in").trim().toLowerCase();
  const configuredAdminPassword = String(process.env.ADMIN_PASSWORD || "");

  if (email === configuredAdminEmail && configuredAdminPassword && password === configuredAdminPassword) {
    const adminToken = jwt.sign({ email: configuredAdminEmail, role: "admin" }, process.env.JWT_SECRET || "dev-secret", { expiresIn: "12h" });
    return res.json({
      token: adminToken,
      adminToken,
      isAdmin: true,
      user: { id: "admin", name: "ENYTM Admin", email: configuredAdminEmail, role: "admin" }
    });
  }

  const user = db.data.users.find(u => u.email === email);
  if (!user || !(await bcrypt.compare(password || "", user.passwordHash))) return res.status(401).json({ message: "Invalid email or password." });
  user.lastLoginAt = Date.now();
  await db.write();
  res.json({ token: signUser(user), user: publicUser(user) });
});

app.post("/api/auth/google", async (req, res) => {
  try {
    try { await db.read("users"); } catch (e) { }
    const { credential, email: directEmail, name: directName, picture: directPicture, googleId: directGoogleId } = req.body || {};
    let email = directEmail;
    let name = directName;
    let picture = directPicture;
    let googleId = directGoogleId || "";

    // If credential JWT from Google GSI is passed, decode payload
    if (credential && typeof credential === "string") {
      try {
        const parts = credential.split(".");
        if (parts.length === 3) {
          const payload = JSON.parse(Buffer.from(parts[1], "base64").toString("utf8"));
          if (payload && payload.email) {
            email = payload.email;
            name = payload.name || name || payload.given_name || email.split("@")[0];
            picture = payload.picture || picture;
            googleId = payload.sub || googleId;
          }
        }
      } catch (e) {
        console.warn("[Google Auth] Error decoding credential JWT:", e.message);
      }
    }

    email = String(email || "").trim().toLowerCase();
    if (!email || !validEmail(email)) {
      return res.status(400).json({ message: "A valid email is required to continue with Google." });
    }

    db.data.users ||= [];
    let user = db.data.users.find(u => String(u.email || "").toLowerCase() === email);

    if (user) {
      if (googleId && !user.googleId) user.googleId = googleId;
      if (picture && !user.avatar) user.avatar = picture;
      user.lastLoginAt = Date.now();
    } else {
      user = {
        id: crypto.randomUUID(),
        name: name || email.split("@")[0],
        email,
        phone: "",
        googleId: googleId || crypto.randomUUID(),
        avatar: picture || "",
        passwordHash: "",
        role: "customer",
        whatsappOptIn: true,
        emailOptIn: true,
        emailVerified: true,
        phoneVerified: false,
        createdAt: Date.now(),
        lastLoginAt: Date.now()
      };
      db.data.users.push(user);
    }

    await db.write(["users"]);
    res.json({
      token: signUser(user),
      user: publicUser(user),
      message: "Successfully signed in with Google."
    });
  } catch (err) {
    console.error("[Google Auth Error]:", err);
    res.status(500).json({ message: "Google sign-in failed. Please try again." });
  }
});

app.get("/api/auth/me", auth, async (req, res) => {
  try { await db.read(["users"], true); } catch (e) { }
  const user = findUserById(req.user.id, req.user.email);
  if (!user) return res.status(401).json({ message: "User not found or session expired." });
  res.json(publicUser(user));
});

function normalizeAddressLabel(rawLabel) {
  const cleaned = String(rawLabel || "").trim().toLowerCase();
  if (cleaned === "work" || cleaned === "office") return "Work";
  if (cleaned === "other") return "Other";
  return "Home";
}

function upsertUserSavedAddress(user, rawAddr, { makeDefault = false } = {}) {
  if (!user || !rawAddr) return null;
  user.addresses ||= [];
  const label = normalizeAddressLabel(rawAddr.label);
  const name = String(rawAddr.name || user.name || "").trim();
  const phone = String(rawAddr.phone || user.phone || "").replace(/\D/g, "").slice(-10);
  const address = String(rawAddr.address || "").trim();
  const city = String(rawAddr.city || "").trim();
  const state = String(rawAddr.state || "").trim();
  const pincode = String(rawAddr.pincode || "").replace(/\D/g, "").slice(0, 6);
  if (!address || pincode.length !== 6) return null;

  const existing = user.addresses.find(a =>
    String(a.address || "").trim().toLowerCase() === address.toLowerCase() &&
    String(a.pincode || "").trim() === pincode &&
    normalizeAddressLabel(a.label) === label
  );

  if (existing) {
    existing.label = label;
    existing.name = name || existing.name;
    existing.phone = phone || existing.phone;
    existing.city = city || existing.city;
    existing.state = state || existing.state;
    if (makeDefault) {
      user.addresses.forEach(a => { a.isDefault = a.id === existing.id; });
      user.defaultAddressId = existing.id;
    }
    return existing;
  }

  const isDefault = Boolean(makeDefault) || user.addresses.length === 0;
  const newAddr = {
    id: crypto.randomUUID(),
    label,
    name,
    phone,
    address,
    city,
    state,
    pincode,
    isDefault
  };
  if (isDefault) {
    user.addresses.forEach(a => { a.isDefault = false; });
    user.defaultAddressId = newAddr.id;
  }
  user.addresses.push(newAddr);
  if (!user.defaultAddressId) user.defaultAddressId = newAddr.id;
  return newAddr;
}

app.put("/api/auth/profile", auth, async (req, res) => {
  try { await db.read("users"); } catch (e) { }
  const user = findUserById(req.user.id, req.user.email);
  if (!user) return res.status(404).json({ message: "User not found." });
  const { name, phone, whatsappOptIn, emailOptIn, address } = req.body;
  if (name !== undefined) user.name = name;
  if (phone !== undefined) user.phone = phone;
  if (whatsappOptIn !== undefined) user.whatsappOptIn = Boolean(whatsappOptIn);
  if (emailOptIn !== undefined) user.emailOptIn = Boolean(emailOptIn);
  if (address !== undefined) user.address = address;
  await db.saveDoc("users", user);
  res.json(publicUser(user));
});

app.get("/api/auth/addresses", auth, async (req, res) => {
  try { await db.read(["users"], true); } catch (e) { }
  const user = findUserById(req.user.id, req.user.email);
  if (!user) return res.status(401).json({ message: "User not found." });
  user.addresses ||= [];
  if (!user.addresses.length && user.address) {
    user.addresses.push({
      id: "legacy-address",
      label: normalizeAddressLabel(user.address.label),
      name: user.address.name || user.name || "",
      phone: user.address.phone || user.phone || "",
      address: user.address.address || "",
      city: user.address.city || "",
      state: user.address.state || "",
      pincode: user.address.pincode || "",
      isDefault: true
    });
    user.defaultAddressId = "legacy-address";
  }
  res.json({ addresses: user.addresses, defaultAddressId: user.defaultAddressId || (user.addresses[0]?.id || null) });
});

app.post("/api/auth/addresses", auth, async (req, res) => {
  try { await db.read("users", true); } catch (e) { }
  const user = findUserById(req.user.id, req.user.email);
  if (!user) return res.status(404).json({ message: "User not found." });
  const saved = upsertUserSavedAddress(user, req.body || {}, { makeDefault: Boolean(req.body?.isDefault) });
  if (!saved) {
    return res.status(400).json({ message: "Please provide street address and valid 6-digit pincode." });
  }
  await db.saveDoc("users", user);
  res.json({ addresses: user.addresses, defaultAddressId: user.defaultAddressId, address: saved });
});

app.put("/api/auth/addresses/:id", auth, async (req, res) => {
  try { await db.read("users"); } catch (e) { }
  const user = findUserById(req.user.id, req.user.email);
  if (!user) return res.status(404).json({ message: "User not found." });
  user.addresses ||= [];
  const addr = user.addresses.find(a => a.id === req.params.id);
  if (!addr) return res.status(404).json({ message: "Address not found." });
  Object.assign(addr, {
    label: req.body.label ?? addr.label,
    name: req.body.name ?? addr.name,
    phone: req.body.phone ?? addr.phone,
    address: req.body.address ?? addr.address,
    city: req.body.city ?? addr.city,
    state: req.body.state ?? addr.state,
    pincode: req.body.pincode ?? addr.pincode,
    isDefault: req.body.isDefault !== undefined ? Boolean(req.body.isDefault) : addr.isDefault
  });
  if (addr.isDefault) {
    user.addresses.forEach(a => { if (a.id !== addr.id) a.isDefault = false; });
    user.defaultAddressId = addr.id;
  }
  await db.saveDoc("users", user);
  res.json({ addresses: user.addresses, defaultAddressId: user.defaultAddressId });
});

app.post("/api/auth/addresses/:id/default", auth, async (req, res) => {
  try { await db.read("users"); } catch (e) { }
  const user = findUserById(req.user.id, req.user.email);
  if (!user) return res.status(404).json({ message: "User not found." });
  user.addresses ||= [];
  const exists = user.addresses.some(a => a.id === req.params.id);
  if (!exists) return res.status(404).json({ message: "Address not found." });
  user.defaultAddressId = req.params.id;
  user.addresses.forEach(a => a.isDefault = a.id === req.params.id);
  await db.saveDoc("users", user);
  res.json({ addresses: user.addresses, defaultAddressId: user.defaultAddressId });
});

app.delete("/api/auth/addresses/:id", auth, async (req, res) => {
  try { await db.read("users"); } catch (e) { }
  const user = findUserById(req.user.id, req.user.email);
  if (!user) return res.status(404).json({ message: "User not found." });
  user.addresses = (user.addresses || []).filter(a => a.id !== req.params.id);
  if (user.defaultAddressId === req.params.id) {
    user.defaultAddressId = user.addresses[0]?.id || null;
    if (user.addresses[0]) user.addresses[0].isDefault = true;
  }
  await db.saveDoc("users", user);
  res.json({ addresses: user.addresses, defaultAddressId: user.defaultAddressId });
});

app.get("/api/cart", auth, async (req, res) => {
  try {
    try { await db.read(["carts"]); } catch (e) { }
    const list = Array.isArray(db.data?.carts) ? db.data.carts : [];
    const record = list.find(c => c && String(c.userId) === String(req.user?.id));
    res.json({ items: Array.isArray(record?.items) ? record.items : [] });
  } catch (err) {
    console.error("[Cart GET Error]:", err);
    res.json({ items: [] });
  }
});

app.post("/api/cart/sync", auth, async (req, res) => {
  try {
    try { await db.read("carts"); } catch (e) { }
    if (!Array.isArray(db.data.carts)) db.data.carts = [];
    const userId = String(req.user?.id || req.user?._id);
    const existing = db.data.carts.find(c => c && String(c.userId) === userId);
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    const record = { userId, items, updatedAt: Date.now(), remindedAt: existing?.remindedAt || null };
    if (existing) Object.assign(existing, record); else db.data.carts.push(record);
    await db.saveDoc("carts", existing || record);
    res.json({ ok: true, items });
  } catch (err) {
    console.error("[Cart Sync Error]:", err);
    res.json({ ok: false });
  }
});

app.delete("/api/cart/:key", auth, async (req, res) => {
  try {
    try { await db.read("carts"); } catch (e) { }
    if (!Array.isArray(db.data.carts)) db.data.carts = [];
    const userId = String(req.user?.id || req.user?._id);
    const existing = db.data.carts.find(c => c && String(c.userId) === userId);
    const keyToDelete = req.params.key;
    if (existing && Array.isArray(existing.items)) {
      existing.items = existing.items.filter(i => i && i.key !== keyToDelete);
      existing.updatedAt = Date.now();
      await db.saveDoc("carts", existing);
      return res.json({ ok: true, items: existing.items });
    }
    res.json({ ok: true, items: [] });
  } catch (err) {
    console.error("[Cart DELETE Error]:", err);
    res.status(500).json({ ok: false });
  }
});

app.get("/api/wishlist", auth, async (req, res) => {
  try {
    try { await db.read(["wishlists"]); } catch (e) { }
    const list = Array.isArray(db.data?.wishlists) ? db.data.wishlists : [];
    const record = list.find(c => c && String(c.userId) === String(req.user?.id));
    res.json({ items: Array.isArray(record?.items) ? record.items : [] });
  } catch (err) {
    console.error("[Wishlist GET Error]:", err);
    res.json({ items: [] });
  }
});

app.post("/api/wishlist/sync", auth, async (req, res) => {
  try {
    try { await db.read("wishlists"); } catch (e) { }
    if (!Array.isArray(db.data.wishlists)) db.data.wishlists = [];
    const existing = db.data.wishlists.find(c => c && String(c.userId) === String(req.user?.id));
    const record = { userId: req.user.id, items: Array.isArray(req.body.items) ? req.body.items : [], updatedAt: Date.now(), remindedAt: existing?.remindedAt || null };
    if (existing) Object.assign(existing, record); else db.data.wishlists.push(record);
    await db.saveDoc("wishlists", existing || record);
    res.json({ ok: true });
  } catch (err) {
    console.error("[Wishlist Sync Error]:", err);
    res.json({ ok: false });
  }
});


// Indian PIN lookup with short-lived in-memory cache to avoid hammering postal services.
const postalLookupCache = new Map();
async function postalJson(url) {
  const cached = postalLookupCache.get(url);
  if (cached && cached.until > Date.now()) return cached.data;
  const response = await fetch(url, { headers: { "Accept": "application/json", "User-Agent": "ENYTM-App/1.0" } });
  if (!response.ok) throw new Error(response.status === 429 ? "Postal lookup is busy. Wait a few seconds and retry." : `Postal service returned ${response.status}.`);
  const data = await response.json();
  postalLookupCache.set(url, { data, until: Date.now() + 6 * 60 * 60 * 1000 });
  return data;
}
app.get("/api/pincode/:pin", async (req, res) => {
  const pin = String(req.params.pin || "");
  if (!/^\d{6}$/.test(pin)) return res.status(400).json({ valid: false, message: "Enter a valid 6-digit PIN code." });
  try {
    let records = [];
    try {
      const data = await postalJson(`https://api.postalpincode.in/pincode/${pin}`);
      if (Array.isArray(data) && data[0]?.Status === "Success") records = data[0].PostOffice || [];
    } catch (e) { /* fallback postal provider handles transient 429/5xx responses */ }
    if (!records.length) {
      const z = await postalJson(`https://api.zippopotam.us/IN/${pin}`);
      records = (z.places || []).map(p => ({ Name: p["place name"], District: p["place name"], State: p.state, StateName: p.state }));
    }
    const p = records[0];
    if (!p) return res.status(404).json({ valid: false, message: "PIN code not found. Check the number or enter your city and state manually." });
    return res.json({ valid: true, pincode: pin, city: p.District || p.Block || p.Name || "", district: p.District || p.Block || "", state: p.State || p.StateName || "", postOffice: p.Name || p["place name"] || "" });
  } catch (e) { return res.status(503).json({ valid: false, message: "PIN lookup is temporarily unavailable. Please retry or enter city/state manually." }); }
});
app.get("/api/pincode/city/:city", async (req, res) => {
  const city = String(req.params.city || "").trim().replace(/\s+/g, " ");
  if (city.length < 2 || city.length > 80) return res.status(400).json({ pincodes: [], message: "Enter a valid city name." });
  try {
    let offices = [];
    try {
      const data = await postalJson(`https://api.postalpincode.in/postoffice/${encodeURIComponent(city)}`);
      offices = Array.isArray(data) && data[0]?.Status === "Success" ? (data[0].PostOffice || []) : [];
    } catch (e) { /* Try the secondary geocoder when India Post is rate limited. */ }
    if (!offices.length) {
      try {
        const geo = await postalJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=10&city=${encodeURIComponent(city)}&country=India`);
        const seen = new Set();
        for (const item of (Array.isArray(geo) ? geo : [])) {
          const a = item.address || {}, raw = a.postcode || "";
          for (const pin of String(raw).split(/[;,\s]+/).map(x => x.trim()).filter(x => /^\d{6}$/.test(x))) {
            if (!seen.has(pin)) { seen.add(pin); offices.push({ Pincode: pin, Name: a.suburb || a.neighbourhood || a.city_district || city, District: a.state_district || a.county || a.city || city, State: a.state || "" }); }
          }
        }
      } catch (e) { /* final response below explains manual fallback */ }
    }
    const map = new Map();
    for (const p of offices) {
      if (!p.Pincode) continue;
      const key = String(p.Pincode);
      if (!map.has(key)) map.set(key, { pincode: key, postOffice: p.Name || "", district: p.District || p.Block || "", state: p.State || "" });
    }
    return res.json({ pincodes: [...map.values()].slice(0, 100) });
  } catch (e) {
    return res.status(503).json({ pincodes: [], message: "City PIN lookup is temporarily unavailable. Please retry or enter the PIN manually." });
  }
});

app.post("/api/checkout/order", auth, async (req, res) => {
  const hasCoupon = Boolean(String(req.body?.couponCode || "").trim());
  try { await db.read(["products", "coupons", "users", "orders"], hasCoupon); } catch (e) { }
  const items = req.body.items || [];
  const rawAddr = req.body.shippingAddress || {};
  const shippingAddress = {
    ...rawAddr,
    label: normalizeAddressLabel(req.body?.addressLabel || rawAddr.label),
    name: String(rawAddr.name || "").trim(),
    phone: String(rawAddr.phone || "").replace(/\D/g, "").slice(-10),
    address: String(rawAddr.address || "").trim(),
    city: String(rawAddr.city || "").trim(),
    state: String(rawAddr.state || "").trim(),
    pincode: String(rawAddr.pincode || "").replace(/\D/g, "")
  };
  if (!items.length) return res.status(400).json({ message: "Your cart is empty." });
  if (shippingAddress.name.length < 2) {
    return res.status(400).json({ message: "Full name is required." });
  }
  if (shippingAddress.phone.length !== 10) {
    return res.status(400).json({ message: "A valid 10-digit phone number is required." });
  }
  if (!shippingAddress.address) {
    return res.status(400).json({ message: "Delivery address is required." });
  }
  if (shippingAddress.city.length < 2) {
    return res.status(400).json({ message: "City is required." });
  }
  if (!/^\d{6}$/.test(shippingAddress.pincode)) {
    return res.status(400).json({ message: "A valid 6-digit pincode is required." });
  }

  const safeItems = [];
  for (const i of items) {
    const pId = Number(i.id || i.productId);
    const product = db.data.products.find(p => p.id === pId);
    const qty = Number(i.qty);
    if (!product) continue;
    if (!Number.isInteger(qty) || qty < 1) return res.status(400).json({ message: `Invalid quantity for ${product.name}.` });

    let targetVariant = null;
    let availableStock = Number(product.stock || 0);

    if (Array.isArray(product.colorVariants) && product.colorVariants.length > 0) {
      targetVariant = product.colorVariants.find(v => v.id === i.variantId || v.slug === i.variantSlug) || product.colorVariants[0];
      if (targetVariant) {
        const itemSize = i.size;
        const hasSizeStock = targetVariant.sizeStock && typeof targetVariant.sizeStock[itemSize] !== "undefined";
        availableStock = hasSizeStock ? Number(targetVariant.sizeStock[itemSize] || 0) : Number(targetVariant.stock || 0);
      }
    } else {
      const itemSize = i.size;
      const hasSizeStock = product.sizeStock && typeof product.sizeStock[itemSize] !== "undefined";
      availableStock = hasSizeStock ? Number(product.sizeStock[itemSize] || 0) : availableStock;
    }

    const colorDesc = targetVariant ? ` (${targetVariant.colorName})` : "";
    const sizeDesc = i.size ? ` [Size ${i.size}]` : "";

    if (availableStock <= 0) return res.status(409).json({ message: `${product.name}${colorDesc}${sizeDesc} is out of stock.` });
    if (qty > availableStock) return res.status(409).json({ message: `${product.name}${colorDesc}${sizeDesc} has only ${availableStock} item${availableStock === 1 ? "" : "s"} left.` });

    const effectivePrice = targetVariant?.priceOverride ? Number(targetVariant.priceOverride) : Number(product.price);
    const itemImg = resolveOrderItemImage(i, product, targetVariant);

    safeItems.push({
      productId: product.id,
      variantId: targetVariant?.id || null,
      variantSlug: targetVariant?.slug || null,
      variantSku: targetVariant?.sku || null,
      name: targetVariant?.titleOverride || (targetVariant ? `${product.name} — ${targetVariant.colorName}` : product.name),
      baseName: product.name,
      category: product.category || "",
      hsnCode: String(product.hsnCode || "").trim() || null,
      colorName: targetVariant?.colorName || null,
      colorHex: targetVariant?.colorHex || null,
      price: effectivePrice,
      qty,
      size: i.size,
      image: itemImg
    });
  }

  const amount = totals(safeItems);
  if (!amount.total) return res.status(400).json({ message: "Invalid order amount." });
  let appliedCoupon = null;
  let couponDiscountVal = 0;
  const couponCode = String(req.body?.couponCode || "").trim().toUpperCase().replace(/\s+/g, "");
  if (couponCode) {
    appliedCoupon = (db.data.coupons || []).find(c => String(c.code || "").trim().toUpperCase().replace(/\s+/g, "") === couponCode);
    const couponItems = safeItems.map(i => {
      const product = db.data.products.find(p => p.id === i.productId);
      return { ...i, category: product?.category || "" };
    });
    const couponError = getCouponError(appliedCoupon, amount.subtotal, couponItems, req.user.id);
    if (couponError) return res.status(400).json({ message: couponError });
    couponDiscountVal = couponDiscount(appliedCoupon, amount.subtotal, couponItems);
    if (!couponDiscountVal) return res.status(400).json({ message: "This coupon does not apply to the current order." });
  }

  const totalSafeQty = safeItems.reduce((s, i) => s + (Number(i.qty) || 0), 0);
  const qtyDiscountPct = totalSafeQty >= 3 ? 0.15 : (totalSafeQty >= 2 ? 0.10 : 0);
  const buy2Discount = qtyDiscountPct > 0 ? Math.round(amount.subtotal * qtyDiscountPct) : 0;
  const discount = buy2Discount + couponDiscountVal;
  const baseOrderTotal = Math.max(0, amount.total - discount);
  if (baseOrderTotal <= 0) return res.status(400).json({ message: "This coupon makes the order total zero. Please contact ENYTM for this promotion." });

  const paymentMethod = req.body?.paymentMethod === "cod" || req.body?.paymentPlan === "cod" ? "cod" : "online";
  const isOnline = paymentMethod === "online";
  const COD_FEE = 99;
  let fullPaymentDiscount = 0;
  let codFee = 0;
  let orderTotal = baseOrderTotal;
  let advanceAmount = 0;
  let balanceAmount = 0;
  let chargeAmount = 0;
  let paymentStage = isOnline ? "full" : "cod";
  let paymentPlan = isOnline ? "full" : "cod";

  const customerUser = findUserById(req.user.id, req.user.email);
  let userAddressSaved = false;
  if (customerUser && req.body?.saveAddress !== false) {
    const savedAddr = upsertUserSavedAddress(customerUser, shippingAddress);
    if (savedAddr) userAddressSaved = true;
  }

  if (isOnline) {
    // Online payment: Full payment with extra 5% off! Zero COD fee.
    fullPaymentDiscount = Math.round(baseOrderTotal * 0.05);
    orderTotal = Math.max(0, baseOrderTotal - fullPaymentDiscount);
    advanceAmount = orderTotal;
    balanceAmount = 0;
    chargeAmount = orderTotal;

    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      return res.status(503).json({ message: "Razorpay is not configured. Add Razorpay test/live keys to .env." });
    }

    const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
    const receipt = `ENYTM-${Date.now()}`;
    const rpOrder = await razorpay.orders.create({
      amount: Math.round(chargeAmount * 100),
      currency: "INR",
      receipt,
      notes: { customerId: req.user.id, brand: "ENYTM APPARELS", paymentStage, paymentMethod, paymentPlan }
    });

    const order = {
      id: crypto.randomUUID(), receipt, userId: req.user.id, items: safeItems,
      customer: { ...shippingAddress, email: shippingAddress?.email || customerUser?.email || req.user?.email },
      subtotal: amount.subtotal, shipping: amount.shipping, discount, couponCode: appliedCoupon?.code || null, couponId: appliedCoupon?.id || null,
      couponDiscount: couponDiscountVal,
      buy2Discount: buy2Discount || 0,
      fullPaymentDiscount,
      codFee: 0,
      paymentMethod: "online",
      paymentPlan: "full",
      total: orderTotal, advanceAmount, advancePaid: 0, balanceAmount: 0, balancePaid: 0,
      paymentStage, paymentStatus: "created", paymentId: null,
      razorpayOrderId: rpOrder.id, razorpayOrderIds: { [paymentStage]: rpOrder.id }, paymentIds: [],
      status: "payment_pending", stockDeducted: false, createdAt: Date.now(), updatedAt: Date.now()
    };
    db.data.orders.push(order);
    await Promise.all([
      db.saveDoc("orders", order),
      ...(userAddressSaved ? [db.saveDoc("users", customerUser)] : [])
    ]);
    return res.json({
      orderId: order.id,
      razorpayOrderId: rpOrder.id,
      amount: Math.round(chargeAmount * 100),
      currency: "INR",
      keyId: process.env.RAZORPAY_KEY_ID,
      paymentMethod,
      paymentPlan,
      chargeAmount,
      advanceAmount,
      codFee: 0,
      balanceAmount: 0,
      total: order.total,
      discount: order.discount,
      buy2Discount: order.buy2Discount,
      couponDiscount: order.couponDiscount,
      fullPaymentDiscount,
      couponCode: order.couponCode,
      savedAddresses: customerUser?.addresses || []
    });
  }

  // Cash on Delivery (COD): Full order amount + ₹99 COD charge, payable at delivery (no online advance)
  codFee = COD_FEE;
  orderTotal = baseOrderTotal + codFee;
  advanceAmount = 0;
  balanceAmount = orderTotal;
  const receipt = `ENYTM-${Date.now()}`;
  const order = {
    id: crypto.randomUUID(), receipt, userId: req.user.id, items: safeItems,
    customer: { ...shippingAddress, email: shippingAddress?.email || customerUser?.email || req.user?.email },
    subtotal: amount.subtotal, shipping: amount.shipping, discount, couponCode: appliedCoupon?.code || null, couponId: appliedCoupon?.id || null,
    couponDiscount: couponDiscountVal,
    buy2Discount: buy2Discount || 0,
    fullPaymentDiscount: 0,
    codFee,
    paymentMethod: "cod",
    paymentPlan: "cod",
    total: orderTotal, advanceAmount: 0, advancePaid: 0, balanceAmount, balancePaid: 0,
    paymentStage: "cod", paymentStatus: "cod", paymentId: null,
    razorpayOrderId: null, razorpayOrderIds: {}, paymentIds: [],
    status: "confirmed", stockDeducted: false, couponUsageCounted: false,
    createdAt: Date.now(), updatedAt: Date.now()
  };

  if (order.couponId) {
    const coupon = (db.data.coupons || []).find(c => c.id === order.couponId);
    if (coupon) {
      coupon.usageCount = Number(coupon.usageCount || 0) + 1;
      coupon.userUsage ||= {};
      coupon.userUsage[req.user.id] = Number(coupon.userUsage[req.user.id] || 0) + 1;
    }
    order.couponUsageCounted = true;
  }

  const touchedProducts = [];
  for (const item of order.items || []) {
    const product = db.data.products.find(p => p.id === item.productId);
    if (product) {
      product.stock = Math.max(0, Number(product.stock || 0) - Number(item.qty));
      touchedProducts.push(product);
    }
  }
  deductStock(order.items);
  order.stockDeducted = true;

  const cart = (db.data.carts || []).find(c => String(c.userId) === String(req.user.id));
  if (cart) { cart.items = []; cart.updatedAt = Date.now(); }

  db.data.orders.push(order);
  const touchedCoupon = order.couponUsageCounted && order.couponId
    ? (db.data.coupons || []).find(c => c.id === order.couponId)
    : null;
  await Promise.all([
    db.saveDoc("orders", order),
    ...(userAddressSaved ? [db.saveDoc("users", customerUser)] : []),
    ...(cart ? [db.saveDoc("carts", cart)] : []),
    ...touchedProducts.map(p => db.saveDoc("products", p)),
    ...(touchedCoupon ? [db.saveDoc("coupons", touchedCoupon)] : [])
  ]);

  if (process.env.VERCEL) {
    await Promise.race([notifyOrder(order, "placed", req).catch(e => console.error("[COD NOTIFY ERROR]", e.message)), new Promise(r => setTimeout(r, 5000))]);
  } else {
    void notifyOrder(order, "placed", req).catch(e => console.error("[COD NOTIFY ERROR]", e.message));
  }

  return res.json({
    ok: true,
    codConfirmed: true,
    orderId: order.id,
    order,
    paymentMethod: "cod",
    paymentPlan: "cod",
    codFee,
    chargeAmount: 0,
    advanceAmount: 0,
    balanceAmount: order.balanceAmount,
    total: order.total,
    discount: order.discount,
    buy2Discount: order.buy2Discount,
    couponDiscount: order.couponDiscount,
    fullPaymentDiscount: 0,
    couponCode: order.couponCode,
    savedAddresses: customerUser?.addresses || []
  });
});

function getAuthUserIdFromRequest(req) {
  const bearerToken = (req.headers.authorization || "").replace("Bearer ", "").trim();
  if (!bearerToken) return null;
  try {
    const payload = jwt.verify(bearerToken, process.env.JWT_SECRET || "dev-secret");
    return payload.id || payload._id || null;
  } catch {
    return null;
  }
}

function resolveSafeCallbackOrigin(rawOrigin, req) {
  const candidate = String(rawOrigin || "").trim().replace(/\/+$/, "");
  if (candidate) {
    try {
      const u = new URL(candidate);
      const host = u.hostname.toLowerCase();
      if (
        (u.protocol === "https:" && (host === "enytm.co.in" || host.endsWith(".enytm.co.in") || host.endsWith(".vercel.app"))) ||
        (u.protocol === "http:" && (host === "localhost" || host === "127.0.0.1"))
      ) {
        return u.origin;
      }
    } catch { }
  }
  return resolveAppUrl(req);
}

async function finalizeVerifiedOrderPayment(order, { razorpay_payment_id, stage, authUserId = null, req = null }) {
  if ((order.paymentIds || []).some(p => p.id === razorpay_payment_id)) {
    return order;
  }
  const amountPaid = stage === "balance"
    ? Number(order.balanceAmount || Math.max(0, Number(order.total || 0) - Number(order.advancePaid || 0) - Number(order.balancePaid || 0)))
    : (stage === "full" ? Number(order.total) : Number(order.advanceAmount || order.total));

  if (stage === "balance" || stage === "full") {
    if (stage === "full") {
      order.advancePaid = amountPaid;
      order.balancePaid = 0;
      order.balanceAmount = 0;
      order.paymentMethod = "online";
      order.status = "confirmed";
    } else {
      order.balancePaid = Number(order.balancePaid || 0) + amountPaid;
      order.balanceAmount = Math.max(0, Number(order.total || 0) - Number(order.advancePaid || 0) - Number(order.balancePaid || 0));
      order.balancePaidAt = Date.now();
      if (!order.status || order.status === "payment_pending") {
        order.status = "confirmed";
      }
    }
    order.paymentStatus = "paid";
    const ownerId = order.userId || authUserId;
    if (order.couponId && !order.couponUsageCounted) {
      const coupon = (db.data.coupons || []).find(c => c.id === order.couponId);
      if (coupon) {
        coupon.usageCount = Number(coupon.usageCount || 0) + 1;
        coupon.userUsage ||= {};
        if (ownerId) coupon.userUsage[ownerId] = Number(coupon.userUsage[ownerId] || 0) + 1;
      }
      order.couponUsageCounted = true;
    }
    if (!order.stockDeducted) {
      for (const item of order.items || []) {
        const product = db.data.products.find(p => p.id === item.productId);
        if (product) product.stock = Math.max(0, Number(product.stock || 0) - Number(item.qty));
      }
      deductStock(order.items);
      order.stockDeducted = true;
      if (ownerId) {
        const cart = (db.data.carts || []).find(c => String(c.userId) === String(ownerId));
        if (cart) { cart.items = []; cart.updatedAt = Date.now(); }
      }
    }
  } else {
    order.advancePaid = amountPaid;
    order.paymentStatus = "partially_paid";
    order.paymentMethod = "cod";
    order.status = "confirmed";
    if (order.couponId && !order.couponUsageCounted) {
      const coupon = (db.data.coupons || []).find(c => c.id === order.couponId);
      if (coupon) {
        coupon.usageCount = Number(coupon.usageCount || 0) + 1;
        coupon.userUsage ||= {};
        if (order.userId) coupon.userUsage[order.userId] = Number(coupon.userUsage[order.userId] || 0) + 1;
      }
      order.couponUsageCounted = true;
    }
    if (!order.stockDeducted) {
      for (const item of order.items || []) {
        const product = db.data.products.find(p => p.id === item.productId);
        if (product) product.stock = Math.max(0, Number(product.stock || 0) - Number(item.qty));
      }
      deductStock(order.items);
      order.stockDeducted = true;
      if (order.userId) {
        const cart = (db.data.carts || []).find(c => String(c.userId) === String(order.userId));
        if (cart) { cart.items = []; cart.updatedAt = Date.now(); }
      }
    }
  }

  const ownerUser = (db.data.users || []).find(u => String(u.id) === String(order.userId));
  if (order.customer && !order.customer.email && ownerUser?.email) {
    order.customer.email = ownerUser.email;
  }
  order.paymentId = razorpay_payment_id;
  order.paymentIds ||= [];
  order.paymentIds.push({ id: razorpay_payment_id, stage, amount: amountPaid, capturedAt: Date.now() });
  order.updatedAt = Date.now();

  await Promise.all([
    db.saveDoc("orders", order),
    ...(order.stockDeducted ? [db.write(["products", "carts"])] : []),
    ...(order.couponUsageCounted && order.couponId ? [db.write("coupons")] : [])
  ]);

  const sendNotifications = async () => {
    if (stage === "advance" || stage === "full") {
      try {
        await notifyOrder(order, "placed", req);
      } catch (e) {
        console.error("[notifyOrder error]", e);
      }
    } else if (stage === "balance") {
      try {
        const appUrl = resolveAppUrl(req);
        const tok = createOrderTrackToken(order.id);
        const orderLink = `${appUrl}/order/${order.id}?t=${tok}`;
        const orderRef = order.receipt || order.id;
        const recipientEmail = ownerUser?.email || order.customer?.email;
        const recipientName = ownerUser?.name || order.customer?.name || "Customer";
        if (recipientEmail && (!ownerUser || ownerUser.emailOptIn !== false)) {
          const paidHtml = renderEnytmEmail({
            preheader: `Remaining balance ₹${amountPaid.toLocaleString("en-IN")} received for order ${orderRef}.`,
            badge: "PAYMENT COMPLETE",
            title: "Remaining Payment Received",
            subtitle: `Order ${escapeHtml(orderRef)} · 100% Settled`,
            bodyHtml: `
              <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#d6cfc4;">
                Hi <strong style="color:#ffffff;">${escapeHtml(recipientName)}</strong>, thank you! We have received your remaining payment of <strong style="color:#4ade80;">₹${amountPaid.toLocaleString("en-IN")}</strong> on our website.
              </p>
              <div style="background:#181613;border:1px solid #2e402f;border-radius:10px;padding:16px 18px;margin-bottom:14px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:13px;">
                  <tr><td style="padding:4px 0;color:#a9a296;">Order Reference</td><td style="padding:4px 0;text-align:right;font-weight:800;color:#e6c69c;">${escapeHtml(orderRef)}</td></tr>
                  <tr><td style="padding:6px 0 0;color:#a9a296;">Order Total</td><td style="padding:6px 0 0;text-align:right;color:#f5f2ed;">₹${Number(order.total || 0).toLocaleString("en-IN")}</td></tr>
                  <tr><td style="padding:6px 0 0;color:#a9a296;">Advance Paid</td><td style="padding:6px 0 0;text-align:right;color:#4ade80;">₹${Number(order.advancePaid || 0).toLocaleString("en-IN")}</td></tr>
                  <tr><td style="padding:6px 0 0;color:#a9a296;">Balance Paid Now</td><td style="padding:6px 0 0;text-align:right;color:#4ade80;font-weight:700;">₹${amountPaid.toLocaleString("en-IN")}</td></tr>
                  <tr><td style="padding:8px 0 0;color:#a9a296;">Balance Remaining</td><td style="padding:8px 0 0;text-align:right;color:#4ade80;font-weight:800;">₹0 (Fully Paid)</td></tr>
                </table>
              </div>`,
            ctaLabel: "VIEW ORDER ON WEBSITE",
            ctaUrl: orderLink,
            footerNote: "Your packed order will now proceed for dispatch.",
            appUrl,
          });
          await sendEmail(recipientEmail, `ENYTM Payment Complete — Order ${orderRef} Ready for Dispatch`, paidHtml);
        }
      } catch (e) {
        console.error("[notifyBalancePaid error]", e.message);
      }
    }
  };

  if (process.env.VERCEL) {
    await Promise.race([sendNotifications(), new Promise(r => setTimeout(r, 5000))]);
  } else {
    void sendNotifications();
  }
  return order;
}

async function reconcileSingleOrderWithRazorpay(order, req = null) {
  if (!order || !process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return false;
  const st = String(order.status || "").toLowerCase();
  const ps = String(order.paymentStatus || "").toLowerCase();
  if (st === "cancelled" || ps === "paid") return false;
  const candidateStages = [];
  if (order.razorpayOrderIds?.balance && Number(order.balancePaid || 0) <= 0) {
    candidateStages.push(["balance", order.razorpayOrderIds.balance]);
  }
  const initialRpId = order.razorpayOrderIds?.full || order.razorpayOrderIds?.advance || order.razorpayOrderId;
  if (initialRpId && (ps !== "partially_paid" && Number(order.advancePaid || 0) <= 0)) {
    const initialStage = order.paymentPlan === "full" ? "full" : "advance";
    candidateStages.push([initialStage, initialRpId]);
  }
  if (!candidateStages.length) return false;

  const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  for (const [stage, rpOrderId] of candidateStages) {
    try {
      const paymentsResp = await razorpay.orders.fetchPayments(rpOrderId);
      const okPay = (paymentsResp?.items || []).find(p => p.status === "captured" || p.status === "authorized");
      if (okPay?.id) {
        if (okPay.status === "authorized" && okPay.amount) {
          try { await razorpay.payments.capture(okPay.id, okPay.amount, okPay.currency || "INR"); } catch { }
        }
        await finalizeVerifiedOrderPayment(order, {
          razorpay_payment_id: okPay.id,
          stage,
          authUserId: order.userId,
          req
        });
        return true;
      }
    } catch { }
  }
  return false;
}

async function reconcileRecentPendingRazorpayOrders(req = null, candidateList = null, maxCheck = 6) {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return;
  const cutoff = Date.now() - 72 * 60 * 60 * 1000;
  const source = Array.isArray(candidateList) ? candidateList : (db.data.orders || []);
  const pending = source
    .filter(o => {
      if (!o || Number(o.createdAt || 0) < cutoff) return false;
      const st = String(o.status || "").toLowerCase();
      const ps = String(o.paymentStatus || "").toLowerCase();
      if (st === "cancelled" || ps === "paid") return false;
      const hasInitialRp = Boolean(o.razorpayOrderId || o.razorpayOrderIds?.full || o.razorpayOrderIds?.advance);
      const hasBalRp = Boolean(o.razorpayOrderIds?.balance && Number(o.balancePaid || 0) <= 0);
      return hasBalRp || (hasInitialRp && (st === "payment_pending" || st === "failed" || ps === "created" || ps === "failed"));
    })
    .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0))
    .slice(0, maxCheck);
  if (!pending.length) return;
  await Promise.race([
    Promise.allSettled(pending.map(o => reconcileSingleOrderWithRazorpay(o, req))),
    new Promise(r => setTimeout(r, 2500))
  ]);
}

app.post("/api/checkout/verify", async (req, res) => {
  try { await db.read(["orders", "users", "products", "coupons", "carts"], true); } catch { }
  const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature, trackToken } = req.body || {};
  const authUserId = getAuthUserIdFromRequest(req);
  const tToken = String(trackToken || req.query?.t || "").trim();
  const hasTrackAuth = tToken && orderId ? verifyOrderTrackToken(orderId, tToken) : false;
  if (!authUserId && !hasTrackAuth) {
    return res.status(401).json({ message: "Please login to continue." });
  }
  const order = (db.data.orders || []).find(o => {
    if (String(o.id) !== String(orderId)) return false;
    if (hasTrackAuth && verifyOrderTrackToken(o.id, tToken)) return true;
    return Boolean(authUserId) && String(o.userId) === String(authUserId);
  });
  if (!order) return res.status(404).json({ message: "Order not found." });
  const stage = order.razorpayOrderIds?.balance === razorpay_order_id ? "balance" : (order.paymentPlan === "full" ? "full" : "advance");
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "").update(`${razorpay_order_id}|${razorpay_payment_id}`).digest("hex");
  const expectedOrderId = order.razorpayOrderIds?.[stage] || order.razorpayOrderId;
  if (expected !== razorpay_signature || expectedOrderId !== razorpay_order_id) return res.status(400).json({ message: "Payment verification failed." });

  await finalizeVerifiedOrderPayment(order, { razorpay_payment_id, stage, authUserId, req });
  res.json({ ok: true, order });
});

// Razorpay redirect / iOS UPI callback endpoint (handles form-urlencoded POST or GET redirect)
app.all("/api/checkout/callback", async (req, res) => {
  const baseReturnOrigin = resolveSafeCallbackOrigin(req.query?.returnOrigin, req);
  const stageHint = String(req.query?.stage || "").toLowerCase();
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const rpPaymentId = String(body.razorpay_payment_id || req.query?.razorpay_payment_id || "").trim();
  const rpOrderId = String(body.razorpay_order_id || req.query?.razorpay_order_id || "").trim();
  const rpSignature = String(body.razorpay_signature || req.query?.razorpay_signature || "").trim();
  const orderIdParam = String(req.query?.orderId || body.orderId || "").trim();
  const errorDesc = String(body["error[description]"] || body.error?.description || req.query?.error_description || "").trim();

  try { await db.read(["orders", "users", "products", "coupons", "carts"], true); } catch { }
  const order = (db.data.orders || []).find(o =>
    (orderIdParam && String(o.id) === orderIdParam) ||
    (rpOrderId && (o.razorpayOrderId === rpOrderId || o.razorpayOrderIds?.full === rpOrderId || o.razorpayOrderIds?.balance === rpOrderId))
  );

  if (!order) {
    return res.redirect(302, `${baseReturnOrigin}/checkout?paymentError=${encodeURIComponent(errorDesc || "Order could not be found after payment.")}`);
  }

  const stage = (stageHint === "balance" || order.razorpayOrderIds?.balance === rpOrderId) ? "balance" : (order.paymentPlan === "full" ? "full" : "advance");
  const trackToken = createOrderTrackToken(order.id);
  const successRedirect = stage === "balance"
    ? `${baseReturnOrigin}/order/${order.id}?t=${encodeURIComponent(trackToken)}&paid=1`
    : `${baseReturnOrigin}/order-success/${order.id}?t=${encodeURIComponent(trackToken)}&clearCart=1`;

  if (order.paymentStatus === "paid" || (stage !== "balance" && order.status === "confirmed")) {
    return res.redirect(302, successRedirect);
  }

  let verifiedPaymentId = "";
  if (rpPaymentId && rpOrderId && rpSignature) {
    const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "").update(`${rpOrderId}|${rpPaymentId}`).digest("hex");
    if (expected === rpSignature) {
      verifiedPaymentId = rpPaymentId;
    }
  }

  // Fallback: verify directly with Razorpay API when signature is omitted on mobile/iOS redirect
  if (!verifiedPaymentId && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    try {
      const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
      const targetRpOrderId = rpOrderId || order.razorpayOrderIds?.[stage] || order.razorpayOrderId;
      if (targetRpOrderId) {
        const paymentsResp = await razorpay.orders.fetchPayments(targetRpOrderId);
        const okPay = (paymentsResp?.items || []).find(p => p.status === "captured" || p.status === "authorized");
        if (okPay?.id) {
          if (okPay.status === "authorized" && okPay.amount) {
            try { await razorpay.payments.capture(okPay.id, okPay.amount, okPay.currency || "INR"); } catch { }
          }
          verifiedPaymentId = okPay.id;
        }
      }
    } catch { }
  }

  if (verifiedPaymentId) {
    await finalizeVerifiedOrderPayment(order, { razorpay_payment_id: verifiedPaymentId, stage, authUserId: order.userId, req });
    return res.redirect(302, successRedirect);
  }

  if (stage !== "balance" && order.status === "payment_pending") {
    order.status = "failed";
    order.paymentStatus = "failed";
    order.failureReason = errorDesc || "Payment cancelled or not completed";
    order.updatedAt = Date.now();
    await db.saveDoc("orders", order);
    return res.redirect(302, `${baseReturnOrigin}/checkout?paymentError=${encodeURIComponent(order.failureReason)}`);
  }

  return res.redirect(302, `${baseReturnOrigin}/order/${order.id}?t=${encodeURIComponent(trackToken)}`);
});

// Direct reconciliation endpoint for iOS Safari / UPI App Switch recovery when returning to browser tab
app.post("/api/checkout/reconcile", async (req, res) => {
  const { orderId, trackToken } = req.body || {};
  if (!orderId) return res.status(400).json({ message: "orderId is required" });
  const authUserId = getAuthUserIdFromRequest(req);
  const tToken = String(trackToken || req.query?.t || "").trim();
  const hasTrackAuth = tToken ? verifyOrderTrackToken(orderId, tToken) : false;
  if (!authUserId && !hasTrackAuth) {
    return res.status(401).json({ message: "Please login to continue." });
  }

  try { await db.read(["orders", "users", "products", "coupons", "carts"], true); } catch { }
  const order = (db.data.orders || []).find(o => {
    if (String(o.id) !== String(orderId) && String(o.receipt || "") !== String(orderId)) return false;
    if (hasTrackAuth && verifyOrderTrackToken(o.id, tToken)) return true;
    return Boolean(authUserId) && String(o.userId) === String(authUserId);
  });
  if (!order) return res.status(404).json({ message: "Order not found." });

  if (order.paymentStatus === "paid" || (order.status === "confirmed" && (order.paymentMethod === "cod" || Number(order.advancePaid || 0) > 0))) {
    return res.json({ ok: true, paid: true, order });
  }

  const stage = order.paymentStage === "balance" ? "balance" : (order.paymentPlan === "full" ? "full" : "advance");
  const targetRpOrderId = order.razorpayOrderIds?.[stage] || order.razorpayOrderId;
  if (targetRpOrderId && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    try {
      const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
      const paymentsResp = await razorpay.orders.fetchPayments(targetRpOrderId);
      const okPay = (paymentsResp?.items || []).find(p => p.status === "captured" || p.status === "authorized");
      if (okPay?.id) {
        if (okPay.status === "authorized" && okPay.amount) {
          try { await razorpay.payments.capture(okPay.id, okPay.amount, okPay.currency || "INR"); } catch { }
        }
        await finalizeVerifiedOrderPayment(order, { razorpay_payment_id: okPay.id, stage, authUserId: authUserId || order.userId, req });
        return res.json({ ok: true, paid: true, order });
      }
    } catch (e) {
      console.warn("[Checkout reconcile Razorpay fetch]", e?.error?.description || e?.message);
    }
  }

  return res.json({ ok: true, paid: false, status: order.status });
});

app.post("/api/checkout/cancel-pending", auth, async (req, res) => {
  const { orderId, reason } = req.body || {};
  if (!orderId) return res.status(400).json({ message: "orderId is required" });
  try { await db.read("orders", true); } catch (e) { }
  const order = (db.data.orders || []).find(o => (o.id === orderId || o.razorpayOrderId === orderId) && o.userId === req.user.id);
  if (!order) return res.status(404).json({ message: "Order not found." });
  // If order was already paid, do not mark as failed
  if (order.status === "confirmed" || order.paymentStatus === "paid" || (order.advancePaid && order.advancePaid > 0)) {
    return res.json({ ok: true, status: order.status });
  }
  order.status = "failed";
  order.paymentStatus = "failed";
  order.failureReason = reason || "Payment cancelled or failed";
  order.updatedAt = Date.now();
  await db.write("orders");
  res.json({ ok: true, status: "failed" });
});

app.post("/api/orders/:id/balance/order", async (req, res) => {
  const trackToken = String(req.query?.t || req.body?.trackToken || "").trim();
  const authUserId = getAuthUserIdFromRequest(req);
  const hasTrackAuth = trackToken ? verifyOrderTrackToken(req.params.id, trackToken) : false;
  if (!authUserId && !hasTrackAuth) {
    return res.status(401).json({ message: "Please login to continue." });
  }
  try { await db.read("orders", true); } catch (e) { }
  const order = (db.data.orders || []).find(o => {
    if (String(o.id) !== String(req.params.id)) return false;
    if (hasTrackAuth && verifyOrderTrackToken(o.id, trackToken)) return true;
    return Boolean(authUserId) && String(o.userId) === String(authUserId);
  });
  if (!order) return res.status(404).json({ message: "Order not found." });
  if (order.status === "cancelled") return res.status(409).json({ message: "This order is cancelled." });
  const balanceAmount = Math.max(0, Number(order.total || 0) - Number(order.advancePaid || 0) - Number(order.balancePaid || 0));
  if (order.paymentStatus === "paid" || balanceAmount <= 0) return res.status(409).json({ message: "The order is already fully paid." });
  if (Number(order.advancePaid || 0) <= 0) return res.status(409).json({ message: "Pay the advance first." });
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return res.status(503).json({ message: "Razorpay is not configured." });
  const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  const rpOrder = await razorpay.orders.create({ amount: Math.round(balanceAmount * 100), currency: "INR", receipt: `${order.receipt}-BAL-${Date.now()}`, notes: { customerId: order.userId || authUserId, orderId: order.id, paymentStage: "balance", brand: "ENYTM APPARELS" } });
  order.razorpayOrderIds ||= {};
  order.razorpayOrderIds.balance = rpOrder.id;
  order.balanceAmount = balanceAmount;
  order.paymentStage = "balance";
  order.updatedAt = Date.now();
  await db.saveDoc("orders", order);
  res.json({ orderId: order.id, razorpayOrderId: rpOrder.id, amount: Math.round(balanceAmount * 100), currency: "INR", keyId: process.env.RAZORPAY_KEY_ID, balanceAmount });
});

app.get("/api/orders/my", auth, async (req, res) => {
  try { await db.read(["orders", "products"], true); } catch (e) { }
  const myCandidateOrders = (db.data.orders || []).filter(o => o.userId === req.user.id);
  await reconcileRecentPendingRazorpayOrders(req, myCandidateOrders, 3);
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  // Include placed orders and failed checkout attempts (exclude only temporary in-flight payment_pending drafts with 0 advance)
  const userOrders = (db.data.orders || [])
    .filter(o => o.userId === req.user.id)
    .filter(o => {
      if (o.status === "payment_pending" && (!o.advancePaid || Number(o.advancePaid) <= 0)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(enrichOrderImages);
  res.json(userOrders);
});
// GET SINGLE CUSTOMER ORDER (supports logged-in owner OR signed email tracking token ?t=...)
app.get("/api/orders/:id", async (req, res) => {
  const trackToken = String(req.query?.t || "").trim();
  let authUserId = null;

  const bearerToken = (req.headers.authorization || "").replace("Bearer ", "").trim();
  if (bearerToken) {
    try {
      const payload = jwt.verify(bearerToken, process.env.JWT_SECRET || "dev-secret");
      authUserId = payload.id || payload._id || null;
    } catch { }
  }

  const hasValidTrackToken = trackToken ? verifyOrderTrackToken(req.params.id, trackToken) : false;
  if (!authUserId && !hasValidTrackToken) {
    return res.status(401).json({ message: "Please login to continue." });
  }

  try { await db.read(["orders", "products"], true); } catch (e) { }
  const order = (db.data.orders || []).find(o => {
    const idMatches = String(o.id) === String(req.params.id) || String(o.receipt || "") === String(req.params.id);
    if (!idMatches) return false;
    if (hasValidTrackToken && verifyOrderTrackToken(o.id, trackToken)) return true;
    return Boolean(authUserId) && String(o.userId) === String(authUserId);
  });

  if (!order) {
    return res.status(404).json({
      message: "Order not found."
    });
  }

  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.json(enrichOrderImages(order));
});


// Customer wallet. Credits are added only after Razorpay signature verification.
app.get("/api/wallet", auth, async (req, res) => {
  try { await db.read("users", true); } catch (e) { }
  const user = db.data.users.find(u => String(u.id) === String(req.user.id));
  if (!user) return res.status(404).json({ message: "User not found." });
  res.json({ balance: Number(user.walletBalance || 0), transactions: Array.isArray(user.walletTransactions) ? user.walletTransactions.slice().reverse() : [] });
});
app.post("/api/wallet/topup/order", auth, async (req, res) => {
  try { await db.read(["walletTopups", "users"], true); } catch (e) { }
  const amount = Number(req.body?.amount);
  if (!Number.isInteger(amount) || amount < 100 || amount > 50000) return res.status(400).json({ message: "Wallet top-up must be between ₹100 and ₹50,000." });
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return res.status(503).json({ message: "Razorpay is not configured." });
  try {
    const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
    const topupId = crypto.randomUUID();
    const rp = await razorpay.orders.create({ amount: amount * 100, currency: "INR", receipt: `WALLET-${Date.now()}`, notes: { userId: req.user.id, topupId, brand: "ENYTM APPARELS" } });
    const topupRecord = { id: topupId, userId: req.user.id, amount, razorpayOrderId: rp.id, status: "created", createdAt: Date.now() };
    db.data.walletTopups.push(topupRecord);
    await db.saveDoc("walletTopups", topupRecord);
    res.json({ topupId, razorpayOrderId: rp.id, amount: amount * 100, currency: "INR", keyId: process.env.RAZORPAY_KEY_ID });
  } catch (e) { res.status(502).json({ message: e.message || "Could not create wallet top-up." }); }
});
app.post("/api/wallet/topup/verify", auth, async (req, res) => {
  try { await db.read(["walletTopups", "users"], true); } catch (e) { }
  const { topupId, razorpay_payment_id, razorpay_order_id, razorpay_signature } = req.body || {};
  const topup = (db.data.walletTopups || []).find(t => t.id === topupId && String(t.userId) === String(req.user.id));
  if (!topup) return res.status(404).json({ message: "Wallet top-up not found." });
  if (topup.status === "paid") return res.json({ ok: true, balance: Number(db.data.users.find(u => u.id === req.user.id)?.walletBalance || 0) });
  if (razorpay_order_id !== topup.razorpayOrderId || !razorpay_payment_id || !razorpay_signature) return res.status(400).json({ message: "Payment verification details are incomplete." });
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "").update(`${razorpay_order_id}|${razorpay_payment_id}`).digest("hex");
  if (expected.length !== String(razorpay_signature).length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(razorpay_signature)))) return res.status(400).json({ message: "Payment signature verification failed." });
  try {
    const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
    const payment = await razorpay.payments.fetch(razorpay_payment_id);
    if (payment.status !== "captured" || Number(payment.amount) !== Number(topup.amount) * 100) return res.status(409).json({ message: "Payment is not captured yet. Please refresh shortly." });
    const user = db.data.users.find(u => String(u.id) === String(req.user.id));
    if (!user) return res.status(404).json({ message: "User not found." });
    user.walletBalance = Number(user.walletBalance || 0) + Number(topup.amount);
    user.walletTransactions ||= [];
    user.walletTransactions.push({ id: crypto.randomUUID(), type: "credit", amount: Number(topup.amount), description: "Wallet top-up", createdAt: Date.now(), paymentId: razorpay_payment_id });
    topup.status = "paid"; topup.paymentId = razorpay_payment_id; topup.paidAt = Date.now();
    await Promise.all([db.saveDoc("users", user), db.saveDoc("walletTopups", topup)]);
    res.json({ ok: true, balance: user.walletBalance });
  } catch (e) { res.status(502).json({ message: "Could not verify payment with Razorpay. Please contact support if money was deducted." }); }
});

async function notifyOrderCancelled(order, req = null) {
  try {
    const user = (db.data.users || []).find(u => String(u.id) === String(order.userId));
    const recipientEmail = user?.email || order?.customer?.email || "";
    if (!recipientEmail || (user && user.emailOptIn === false)) return;
    const recipientName = user?.name || order?.customer?.name || "Customer";
    const appUrl = resolveAppUrl(req);
    const trackToken = createOrderTrackToken(order.id);
    const orderUrl = `${appUrl}/order/${order.id}?t=${trackToken}`;
    const orderRef = order.receipt || order.id;
    const refundAmt = Number(order.refundedAmount || order.walletRefundAmount || 0) || (Number(order.advancePaid || 0) + Number(order.balancePaid || 0));
    const destLabel = order.refundDestination === "wallet" ? "ENYTM Wallet (Credited Instantly)" : "Original Payment Method (5–7 business days)";
    const statusLabel = String(order.refundStatus || "pending").replace(/_/g, " ").toUpperCase();
    const bodyHtml = `
      <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#d6cfc4;">
        Hi <strong style="color:#ffffff;">${escapeHtml(recipientName)}</strong>, your order <strong style="color:#e6c69c;">${escapeHtml(orderRef)}</strong> has been cancelled as requested.
      </p>
      <div style="background:#181613;border:1px solid #352e24;border-radius:10px;padding:16px 18px;margin-bottom:14px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:13px;">
          <tr><td style="padding:4px 0;color:#a9a296;">Order Reference</td><td style="padding:4px 0;text-align:right;font-weight:800;color:#e6c69c;">${escapeHtml(orderRef)}</td></tr>
          <tr><td style="padding:6px 0 0;color:#a9a296;">Order Status</td><td style="padding:6px 0 0;text-align:right;color:#f87171;font-weight:700;">CANCELLED</td></tr>
          ${refundAmt > 0 ? `
            <tr><td style="padding:6px 0 0;color:#a9a296;">Refund Amount</td><td style="padding:6px 0 0;text-align:right;color:#4ade80;font-weight:800;">₹${refundAmt.toLocaleString("en-IN")}</td></tr>
            <tr><td style="padding:6px 0 0;color:#a9a296;">Refund Destination</td><td style="padding:6px 0 0;text-align:right;color:#f5f2ed;">${escapeHtml(destLabel)}</td></tr>
            <tr><td style="padding:6px 0 0;color:#a9a296;">Refund Status</td><td style="padding:6px 0 0;text-align:right;color:#e6c69c;font-weight:700;">${escapeHtml(statusLabel)}</td></tr>
            ${order.refundIds?.length ? `<tr><td style="padding:6px 0 0;color:#a9a296;">Gateway Refund ID</td><td style="padding:6px 0 0;text-align:right;color:#f5f2ed;font-family:monospace;">${escapeHtml(order.refundIds.join(", "))}</td></tr>` : ""}
          ` : ""}
        </table>
      </div>`;
    const html = renderEnytmEmail({
      preheader: refundAmt > 0 ? `Order ${orderRef} cancelled. Refund of ₹${refundAmt.toLocaleString("en-IN")} (${statusLabel}).` : `Order ${orderRef} has been cancelled.`,
      badge: "ORDER CANCELLED",
      title: refundAmt > 0 ? "Order Cancelled & Refund Processed" : "Order Cancelled",
      subtitle: `Order ${escapeHtml(orderRef)}`,
      bodyHtml,
      ctaLabel: order.refundDestination === "wallet" ? "VIEW ENYTM WALLET" : "VIEW ORDER DETAILS",
      ctaUrl: order.refundDestination === "wallet" ? `${appUrl}/wallet` : orderUrl,
      footerNote: "If you need help with your refund, contact support@enytm.co.in with your Order Reference.",
      appUrl,
    });
    await sendEmail(recipientEmail, `ENYTM Order Cancelled — ${orderRef}`, html);
  } catch (e) {
    console.error("[ENYTM CANCEL EMAIL]", e.message);
  }
}

function getCapturedOrderPayments(order) {
  const fromList = (Array.isArray(order?.paymentIds) ? order.paymentIds : [])
    .filter(p => p && p.id && Number(p.amount) > 0)
    .map(p => ({ id: String(p.id), amount: Number(p.amount) }));
  if (fromList.length) return fromList;
  const fallbackPaid = Number(order?.advancePaid || 0) + Number(order?.balancePaid || 0) ||
    (String(order?.paymentStatus || "").toLowerCase() === "paid" ? Number(order?.total || 0) : 0);
  if (order?.paymentId && fallbackPaid > 0) {
    return [{ id: String(order.paymentId), amount: fallbackPaid }];
  }
  return [];
}

async function processOrderRefund(order, user, refundTo = "original") {
  const destination = String(refundTo || "original").toLowerCase() === "wallet" ? "wallet" : "original";
  const capturedPayments = getCapturedOrderPayments(order);
  const recordedPaid = Number(order?.advancePaid || 0) + Number(order?.balancePaid || 0) ||
    (String(order?.paymentStatus || "").toLowerCase() === "paid" ? Number(order?.total || 0) : 0);
  const refundable = capturedPayments.length
    ? capturedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
    : recordedPaid;

  if (refundable <= 0) {
    order.refundStatus = "not_required";
    order.refundedAmount = 0;
    return order;
  }

  if (destination === "wallet") {
    order.refundDestination = "wallet";
    // Prevent double-crediting the wallet on repeated calls
    if (order.refundStatus === "wallet_credited") {
      return order;
    }
    if (user) {
      user.walletBalance = Number(user.walletBalance || 0) + refundable;
      user.walletTransactions ||= [];
      const alreadyTx = user.walletTransactions.some(t => String(t.orderId) === String(order.id) && t.type === "credit");
      if (!alreadyTx) {
        user.walletTransactions.push({
          id: crypto.randomUUID(),
          type: "credit",
          amount: refundable,
          description: `Refund for ${order.receipt || order.id}`,
          createdAt: Date.now(),
          orderId: order.id
        });
      }
      order.refundStatus = "wallet_credited";
      order.walletRefundAmount = refundable;
      order.refundedAmount = refundable;
      order.refundCompletedAt = Date.now();
      order.refundError = "";
    } else {
      order.refundStatus = "pending_manual_refund";
      order.refundError = "Customer account not found for wallet credit.";
    }
    return order;
  }

  order.refundDestination = "original";
  order.refundedAmount = refundable;
  if (!capturedPayments.length) {
    order.refundStatus = "pending_manual_refund";
    order.refundError = "No gateway payment ID recorded on this order; process manual refund.";
    return order;
  }
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    order.refundStatus = "pending_manual_refund";
    order.refundError = "Razorpay API keys are not configured on the server.";
    return order;
  }

  try {
    const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
    const refundIds = Array.isArray(order.refundIds) ? [...order.refundIds] : [];
    let allProcessed = true;
    for (const payment of capturedPayments) {
      const targetPaise = Math.round(Number(payment.amount) * 100);
      let payInfo = null;
      try { payInfo = await razorpay.payments.fetch(payment.id); } catch { }
      const alreadyRefundedPaise = Number(payInfo?.amount_refunded || 0);
      const remainingPaise = Math.max(0, targetPaise - alreadyRefundedPaise);
      if (remainingPaise === 0 && alreadyRefundedPaise > 0) {
        try {
          const existingRefs = await razorpay.payments.fetchMultipleRefund(payment.id);
          for (const rf of existingRefs?.items || []) {
            if (rf.id && !refundIds.includes(rf.id)) refundIds.push(rf.id);
            if (rf.status && rf.status !== "processed") allProcessed = false;
          }
        } catch { }
        continue;
      }
      const refund = await razorpay.payments.refund(payment.id, {
        amount: remainingPaise || targetPaise,
        speed: "normal",
        notes: {
          orderId: String(order.id),
          receipt: String(order.receipt || order.id),
          reason: String(order.cancellationReason || "Customer requested cancellation").slice(0, 120)
        }
      });
      if (refund?.id && !refundIds.includes(refund.id)) refundIds.push(refund.id);
      if (refund?.status !== "processed") allProcessed = false;
    }
    order.refundIds = refundIds;
    order.refundRequestedAt ||= Date.now();
    order.refundError = "";
    order.refundStatus = allProcessed ? "completed" : "initiated";
    if (allProcessed) order.refundCompletedAt = Date.now();
  } catch (e) {
    order.refundStatus = "pending_manual_refund";
    order.refundError = e?.error?.description || e?.message || "Gateway refund request failed.";
  }
  return order;
}

// CUSTOMER ORDER CANCELLATION
app.post("/api/orders/:id/cancel", auth, async (req, res) => {
  try { await db.read(["orders", "users", "products"]); } catch (e) { }
  const order = (db.data.orders || []).find(o => (String(o.id) === String(req.params.id) || String(o.receipt || "") === String(req.params.id)) && String(o.userId) === String(req.user.id));
  if (!order) return res.status(404).json({ message: "Order not found." });
  const blocked = ["packed", "shipped", "out_for_delivery", "delivered", "cancelled"];
  if (blocked.includes(String(order.status || "").trim().toLowerCase())) {
    const st = String(order.status || "").trim().toLowerCase();
    return res.status(409).json({ message: st === "cancelled" ? "This order is already cancelled." : "This order has already been packed and can no longer be cancelled." });
  }

  order.status = "cancelled";
  order.cancelledAt = Date.now();
  order.updatedAt = Date.now();
  if (req.body?.reason) {
    order.cancellationReason = String(req.body.reason).trim().slice(0, 300);
  }

  // Restore stock only once.
  if (order.stockDeducted && !order.stockRestored) {
    for (const item of (order.items || [])) {
      const product = db.data.products.find(p => p.id === Number(item.productId));
      if (product) product.stock = Number(product.stock || 0) + Number(item.qty || 0);
    }
    restoreStock(order.items);
    order.stockRestored = true;
  }

  const user = (db.data.users || []).find(u => String(u.id) === String(req.user.id));
  const refundTo = String(req.body?.refundTo || "original").toLowerCase();
  await processOrderRefund(order, user, refundTo);

  await db.write(["orders", "users", "products"]);
  await notifyOrderCancelled(order, req);
  res.json(order);
});

// CUSTOMER SIZE CHANGE — size cannot be changed once an order has been placed.
app.post("/api/orders/:id/change-size", auth, async (req, res) => {
  return res.status(403).json({ message: "Size cannot be changed after an order has been placed." });
});

// ============================================================
// PRODUCT RATINGS & REVIEWS ENDPOINTS (Real Customer Reviews Only)
// ============================================================

const REVIEW_AUTO_VERIFY_MS = 24 * 60 * 60 * 1000;

function isReviewVerifiedEffective(review) {
  if (!review) return false;
  if (review.isVerified) return true;
  const createdTs = new Date(review.createdAt || 0).getTime();
  return Number.isFinite(createdTs) && createdTs > 0 && (Date.now() - createdTs >= REVIEW_AUTO_VERIFY_MS);
}

function computeReviewStats(reviewsList) {
  const totalCount = reviewsList.length;
  if (totalCount === 0) {
    return {
      averageRating: 0,
      totalCount: 0,
      verifiedCount: 0,
      breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
    };
  }
  let sum = 0;
  let verified = 0;
  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of reviewsList) {
    const star = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 5)));
    breakdown[star] = (breakdown[star] || 0) + 1;
    sum += star;
    if (isReviewVerifiedEffective(r)) verified++;
  }
  const averageRating = Number((sum / totalCount).toFixed(1));
  return { averageRating, totalCount, verifiedCount: verified, breakdown };
}

// 1. Get Reviews for a Product (Real Reviews Only)
app.get("/api/products/:id/reviews", async (req, res) => {
  try { await db.read("reviews"); } catch (e) { }
  const productId = String(req.params.id);

  let promoted = false;
  const realReviews = (db.data.reviews || [])
    .filter(r => String(r.productId) === productId)
    .map(r => {
      if (!r.isVerified && isReviewVerifiedEffective(r)) {
        r.isVerified = true;
        r.verifiedAt ||= new Date().toISOString();
        promoted = true;
      }
      return { ...r, isVerified: isReviewVerifiedEffective(r) };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (promoted) {
    try { await db.write(["reviews"]); } catch (e) { }
  }

  const stats = computeReviewStats(realReviews);
  res.json({
    productId,
    reviews: realReviews,
    stats
  });
});

// 2. Submit a Review (Direct Review with Login Required, or via Delivered Order)
app.post("/api/reviews", auth, async (req, res) => {
  try {
    await db.read(["orders", "reviews", "products"]);
  } catch (e) { }

  const { productId, orderId, rating, title, comment, userName } = req.body || {};
  if (!productId) return res.status(400).json({ message: "Product ID is required." });

  const numRating = Math.min(5, Math.max(1, parseInt(rating, 10) || 5));
  const cleanTitle = String(title || "").trim();
  const cleanComment = String(comment || "").trim();

  let verifiedOrder = null;
  let isVerified = false;

  if (orderId) {
    verifiedOrder = (db.data.orders || []).find(
      o => (String(o.id) === String(orderId) || String(o.receipt) === String(orderId)) &&
        String(o.userId) === String(req.user.id)
    );
    if (verifiedOrder && (verifiedOrder.status === "delivered" || String(verifiedOrder.status).toLowerCase().includes("deliver"))) {
      isVerified = true;
    }
  } else {
    // Check if logged-in user previously ordered and received this piece
    const customerDeliveredOrder = (db.data.orders || []).find(
      o => String(o.userId) === String(req.user.id) &&
        (o.status === "delivered" || String(o.status).toLowerCase().includes("deliver")) &&
        (o.items || []).some(i => String(i.productId) === String(productId) || String(i.id) === String(productId))
    );
    if (customerDeliveredOrder) {
      verifiedOrder = customerDeliveredOrder;
      isVerified = true;
    }
  }

  const catalogProduct = (db.data.products || []).find(p => String(p.id) === String(productId));
  const productName = catalogProduct?.name || verifiedOrder?.items?.[0]?.name || "ENYTM Oversized T-Shirt";

  if (!Array.isArray(db.data.reviews)) db.data.reviews = [];

  const existingIdx = db.data.reviews.findIndex(
    r => String(r.userId) === String(req.user.id) &&
      String(r.productId) === String(productId)
  );

  const displayName = String(userName || req.user.name || verifiedOrder?.customer?.name || "ENYTM Member").trim();

  let savedReview;
  if (existingIdx >= 0) {
    db.data.reviews[existingIdx] = {
      ...db.data.reviews[existingIdx],
      rating: numRating,
      title: cleanTitle,
      comment: cleanComment,
      userName: displayName,
      isVerified: isVerified || db.data.reviews[existingIdx].isVerified || false,
      orderId: verifiedOrder?.id || db.data.reviews[existingIdx].orderId || null,
      orderReceipt: verifiedOrder?.receipt || db.data.reviews[existingIdx].orderReceipt || null,
      updatedAt: new Date().toISOString()
    };
    savedReview = db.data.reviews[existingIdx];
  } else {
    savedReview = {
      id: "rev_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      productId: String(productId),
      productName,
      userId: String(req.user.id),
      userName: displayName,
      orderId: verifiedOrder?.id || null,
      orderReceipt: verifiedOrder?.receipt || null,
      rating: numRating,
      title: cleanTitle,
      comment: cleanComment,
      isVerified,
      helpfulCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    db.data.reviews.unshift(savedReview);
  }

  await db.write(["reviews"]);
  res.json({ success: true, message: "Thank you! Your review has been published.", review: savedReview });
});

// 3. Get User's Own Reviews
app.get("/api/reviews/my", auth, async (req, res) => {
  try { await db.read("reviews"); } catch (e) { }
  let promoted = false;
  const myReviews = (db.data.reviews || [])
    .filter(r => String(r.userId) === String(req.user.id))
    .map(r => {
      if (!r.isVerified && isReviewVerifiedEffective(r)) {
        r.isVerified = true;
        r.verifiedAt ||= new Date().toISOString();
        promoted = true;
      }
      return { ...r, isVerified: isReviewVerifiedEffective(r) };
    });
  if (promoted) {
    try { await db.write(["reviews"]); } catch (e) { }
  }
  res.json(myReviews);
});

// 4. Mark Review Helpful
app.post("/api/reviews/:id/helpful", async (req, res) => {
  try { await db.read("reviews"); } catch (e) { }
  const reviewId = String(req.params.id);
  const review = (db.data.reviews || []).find(r => String(r.id) === reviewId);
  if (review) {
    review.helpfulCount = (Number(review.helpfulCount) || 0) + 1;
    await db.write(["reviews"]);
    return res.json({ success: true, helpfulCount: review.helpfulCount });
  }
  res.json({ success: true, helpfulCount: 1 });
});

app.post("/api/admin/login", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");
  const configuredEmail = String(process.env.ADMIN_EMAIL || "admin@enytm.co.in").trim().toLowerCase();
  const configuredPassword = String(process.env.ADMIN_PASSWORD || "change-me");
  if (!email || !password) return res.status(400).json({ message: "Enter both admin email and password." });
  if (email !== configuredEmail || password !== configuredPassword) {
    return res.status(401).json({ message: "Invalid admin credentials. Check ADMIN_EMAIL and ADMIN_PASSWORD in the project .env, then restart the server." });
  }
  const token = jwt.sign({ email: configuredEmail, role: "admin" }, process.env.JWT_SECRET || "dev-secret", { expiresIn: "12h" });
  res.json({ token });
});

// ============================================================
// CUSTOM DESIGN STUDIO ENDPOINTS
// ============================================================

// 1. Artwork Upload (Max 50MB, PNG/JPG/SVG/PDF)
app.post("/api/custom-designs/upload", (req, res) => {
  uploadArtworkFile.single("artwork")(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message || "Artwork upload failed." });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No artwork file selected." });
    }
    res.json({
      success: true,
      url: `/uploads/${req.file.filename}`,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: (req.file.size / (1024 * 1024)).toFixed(2) + " MB",
      mimetype: req.file.mimetype,
    });
  });
});

// 2. Pre-Designed Artwork Library
app.get("/api/custom-designs/templates", (req, res) => {
  const templates = [
    { id: "tmpl-nature-01", category: "Nature", title: "Alpine Sunrise", image: "/customize/mountain-artwork-pure.png" },
    { id: "tmpl-street-01", category: "Streetwear", title: "Midnight Club", text: "MIDNIGHT 98", style: "streetwear" },
    { id: "tmpl-typo-01", category: "Typography", title: "More Than A Moment", text: "MORE THAN A MOMENT.", style: "sans" },
    { id: "tmpl-minimal-01", category: "Minimalist", title: "Geometric Compass", text: "ENYTM EST. 2024", style: "display" },
    { id: "tmpl-vintage-01", category: "Vintage", title: "Heritage Archive", text: "AUTHENTIC STREETWEAR", style: "serif" },
  ];
  res.json({ success: true, templates });
});

// 3. Save Custom Design & Store All 4 Angle Mockup Images
app.post("/api/custom-designs", async (req, res) => {
  try {
    const {
      color = "Off White",
      fabric = "240 GSM French Terry",
      sizes = ["L"],
      quantity = 1,
      placement = "front-center",
      printSize = "A3",
      customText = null,
      uploadedDesign = null,
      mockupImages = null,
      frontCanvas = null,
      backCanvas = null,
      customerNotes = "",
      customer = null,
      pricing = null,
    } = req.body || {};

    const customId = `ENYTM-CUSTOM-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;

    // Save all 4 angle mockup images (Front, Back, Left, Right) persistently in DB + local uploads fallback
    const mockupUrls = {};
    const mockupData = {};
    const candidateMockups = mockupImages || {
      front: frontCanvas,
      back: backCanvas,
    };

    if (candidateMockups && typeof candidateMockups === "object") {
      const publicUploadsDir = path.join(ROOT, "public", "uploads");
      for (const side of ["front", "back", "left", "right"]) {
        const dataUrl = candidateMockups[side];
        if (dataUrl && typeof dataUrl === "string" && dataUrl.startsWith("data:image")) {
          const base64Data = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
          if (base64Data) {
            mockupData[side] = base64Data;
            mockupUrls[side] = `/api/custom-designs/${customId}/mockup/${side}.jpg`;
            try {
              const filename = `mockup-${customId}-${side}.jpg`;
              const filePath = path.join(uploadsDir, filename);
              fs.writeFileSync(filePath, Buffer.from(base64Data, "base64"));

              if (fs.existsSync(publicUploadsDir) && publicUploadsDir !== uploadsDir) {
                fs.writeFileSync(path.join(publicUploadsDir, filename), Buffer.from(base64Data, "base64"));
              }
            } catch (writeErr) {
              // Serverless environments may have read-only disk outside /tmp; DB storage handles persistence
            }
          }
        }
      }
    }

    const basePricePerTee = 499;
    const qty = Math.max(1, Number(quantity) || 1);
    const calculatedTotal = pricing?.orderTotal || pricing?.total || (basePricePerTee * qty);

    const newDesign = {
      id: customId,
      customId,
      userId: req.user?.id || "guest",
      color,
      fabric,
      sizes: Array.isArray(sizes) ? sizes : [sizes],
      quantity: qty,
      placement,
      printSize,
      customText,
      uploadedDesign,
      mockupUrls,
      mockupData,
      frontImage: mockupUrls.front || null,
      backImage: mockupUrls.back || null,
      leftImage: mockupUrls.left || null,
      rightImage: mockupUrls.right || null,
      frontCanvas: mockupUrls.front || null,
      backCanvas: mockupUrls.back || null,
      customerNotes,
      customer: customer && typeof customer === "object"
        ? {
          name: String(customer.name || "").trim(),
          email: String(customer.email || "").trim().toLowerCase(),
          phone: String(customer.phone || "").replace(/\D/g, "").slice(-10),
        }
        : null,
      pricing: pricing || {
        basePricePerTee,
        total: calculatedTotal,
        currency: "INR",
      },
      totalPrice: calculatedTotal,
      status: "Confirmed on WhatsApp",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    try {
      const col = (await db.connect()).collection("customDesigns");
      await col.insertOne(newDesign);
      delete db.cacheTimestamps["customDesigns"];
    } catch (e) {
      db.data.customDesigns ||= [];
      db.data.customDesigns.push(newDesign);
    }

    const adminEmails = newDesign.customer ? getAdminNotificationEmails() : [];
    if (adminEmails.length) {
      const appUrl = resolveAppUrl(req).replace(/\/+$/, "");
      const cust = newDesign.customer || {};
      const adminHtml = renderEnytmEmail({
        preheader: `New Custom Design ${customId} from ${cust.name || "Customer"} — ₹${calculatedTotal.toLocaleString("en-IN")}.`,
        badge: "NEW CUSTOM DESIGN · ADMIN ALERT",
        title: `New Custom Design: ${customId}`,
        subtitle: `${escapeHtml(cust.name || "Studio Customer")} · ₹${calculatedTotal.toLocaleString("en-IN")}`,
        bodyHtml: `
          <p style="margin:0 0 12px;font-size:13.5px;color:#d6cfc4;">
            <b style="color:#fff;">Customer:</b> ${escapeHtml(cust.name || "Studio Customer")}<br/>
            ${cust.phone ? `<b style="color:#fff;">Phone:</b> ${escapeHtml(cust.phone)}<br/>` : ""}
            ${cust.email ? `<b style="color:#fff;">Email:</b> ${escapeHtml(cust.email)}` : ""}
          </p>
          ${buildCustomDesignEmailSpecsHtml(newDesign, appUrl, true)}`,
        ctaLabel: "OPEN ADMIN CUSTOM DESIGNS",
        ctaUrl: `${appUrl}/admin`,
        footerNote: "Automated Custom Studio alert from ENYTM APPARELS.",
        appUrl,
      });
      const adminSubject = `[NEW CUSTOM DESIGN] ${customId} — ₹${calculatedTotal.toLocaleString("en-IN")}`;
      const mailTask = Promise.allSettled(adminEmails.map(to => sendEmail(to, adminSubject, adminHtml))).catch(() => { });
      if (process.env.VERCEL) {
        await Promise.race([mailTask, new Promise(r => setTimeout(r, 1200))]);
      } else {
        void mailTask;
      }
    }

    const { mockupData: _omitMockupData, ...publicDesign } = newDesign;
    res.json({
      success: true,
      customId,
      mockupUrls,
      total: calculatedTotal,
      design: publicDesign,
    });
  } catch (err) {
    console.error("[CUSTOM DESIGN ERROR]", err);
    res.status(500).json({ success: false, message: "Could not save custom design." });
  }
});

async function serveCustomDesignMockup(req, res, customId, rawSide) {
  const side = String(rawSide || "").replace(/\.jpe?g$/i, "").toLowerCase();
  if (!["front", "back", "left", "right"].includes(side)) {
    return res.status(404).send("Not found");
  }

  try {
    let design = null;
    try {
      const col = (await db.connect()).collection("customDesigns");
      design = await col.findOne(
        { $or: [{ customId }, { id: customId }] },
        { projection: { mockupData: 1 } }
      );
    } catch {
      // Fallback to in-memory store
    }
    if (!design) {
      design = (db.data.customDesigns || []).find(d => d.customId === customId || d.id === customId);
    }

    const base64Data = design?.mockupData?.[side];
    if (base64Data) {
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.send(Buffer.from(base64Data, "base64"));
    }

    const filename = `mockup-${customId}-${side}.jpg`;
    const candidates = [
      path.join(uploadsDir, filename),
      path.join(ROOT, "public", "uploads", filename)
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        return res.sendFile(filePath);
      }
    }
  } catch (err) {
    console.error("[MOCKUP SERVE ERROR]", err.message);
  }
  return res.status(404).send("Mockup image not found.");
}

// Serve persistent custom design mockup images from DB/disk
app.get("/api/custom-designs/:id/mockup/:side", (req, res) => {
  return serveCustomDesignMockup(req, res, req.params.id, req.params.side);
});

// Fallback for legacy /uploads/mockup-<id>-<side>.jpg links
app.get("/uploads/:filename", (req, res) => {
  const m = String(req.params.filename || "").match(/^mockup-(.+)-(front|back|left|right)\.jpe?g$/i);
  if (m) {
    return serveCustomDesignMockup(req, res, m[1], m[2]);
  }
  const filePath = path.join(uploadsDir, path.basename(req.params.filename || ""));
  if (fs.existsSync(filePath)) return res.sendFile(filePath);
  return res.status(404).send("File not found.");
});

// 4. Fetch Custom Design By ID
app.get("/api/custom-designs/:id", async (req, res) => {
  try {
    const col = (await db.connect()).collection("customDesigns");
    const design = await col.findOne(
      { $or: [{ customId: req.params.id }, { id: req.params.id }] },
      { projection: { mockupData: 0 } }
    );
    if (!design) {
      const inMem = (db.data.customDesigns || []).find(d => d.customId === req.params.id || d.id === req.params.id);
      if (!inMem) return res.status(404).json({ success: false, message: "Design not found." });
      const { mockupData: _omit, ...safeMem } = inMem;
      return res.json({ success: true, design: safeMem });
    }
    res.json({ success: true, design });
  } catch (err) {
    res.status(500).json({ success: false, message: "Could not fetch custom design." });
  }
});

async function findCustomDesignRecord(id) {
  const targetId = String(id || "").trim();
  if (!targetId) return null;
  try {
    const col = (await db.connect()).collection("customDesigns");
    const doc = await col.findOne(
      { $or: [{ customId: targetId }, { id: targetId }] },
      { projection: { mockupData: 0 } }
    );
    if (doc) return doc;
  } catch {
    // Fallback to in-memory store
  }
  const inMem = (db.data.customDesigns || []).find(d => d.customId === targetId || d.id === targetId);
  if (!inMem) return null;
  const { mockupData: _omit, ...safeMem } = inMem;
  return safeMem;
}

async function updateCustomDesignRecord(id, patch) {
  const targetId = String(id || "").trim();
  const cleanPatch = { ...patch, updatedAt: Date.now() };
  try {
    const col = (await db.connect()).collection("customDesigns");
    await col.updateOne(
      { $or: [{ customId: targetId }, { id: targetId }] },
      { $set: cleanPatch }
    );
    delete db.cacheTimestamps["customDesigns"];
  } catch {
    // Fallback to in-memory store
  }
  const memIdx = (db.data.customDesigns || []).findIndex(d => d.customId === targetId || d.id === targetId);
  if (memIdx >= 0) {
    db.data.customDesigns[memIdx] = { ...db.data.customDesigns[memIdx], ...cleanPatch };
  }
  return findCustomDesignRecord(targetId);
}

function buildCustomDesignEmailSpecsHtml(design, appUrl, includeMockups = true) {
  const idVal = design.customId || design.id;
  const sizesStr = Array.isArray(design.sizes) && design.sizes.length ? design.sizes.join(", ") : (design.size || "L");
  const total = Number(design.pricing?.orderTotal ?? design.totalPrice ?? 0);
  const tracking = design.tracking || {};
  const toAbs = u => (!u ? "" : /^https?:\/\//i.test(u) ? u : `${appUrl}${u}`);
  const mockupLinks = includeMockups && design.mockupUrls
    ? [
      ["Front View", toAbs(design.mockupUrls.front)],
      ["Back View", toAbs(design.mockupUrls.back)],
      ["Left Sleeve", toAbs(design.mockupUrls.left)],
      ["Right Sleeve", toAbs(design.mockupUrls.right)]
    ].filter(([, url]) => Boolean(url))
    : [];

  return `
    <div style="background:#181613;border:1px solid #352e24;border-radius:10px;padding:16px 18px;margin:16px 0 14px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:13px;">
        <tr>
          <td style="padding:4px 0;color:#a9a296;">Custom Design ID</td>
          <td style="padding:4px 0;text-align:right;font-weight:800;color:#e6c69c;font-family:monospace;">${escapeHtml(idVal)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0 0;color:#a9a296;">Current Status</td>
          <td style="padding:6px 0 0;text-align:right;">
            <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#221e17;border:1px solid #443828;color:#e6c69c;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;">
              ${escapeHtml(design.status || "Pending Review")}
            </span>
          </td>
        </tr>
        <tr>
          <td style="padding:6px 0 0;color:#a9a296;">Garment &amp; Size</td>
          <td style="padding:6px 0 0;text-align:right;color:#f5f2ed;">${escapeHtml(design.color || "Off White")} &middot; ${escapeHtml(sizesStr)} (Qty: ${Number(design.quantity || 1)})</td>
        </tr>
        <tr>
          <td style="padding:6px 0 0;color:#a9a296;">Print Placement</td>
          <td style="padding:6px 0 0;text-align:right;color:#f5f2ed;text-transform:uppercase;">${escapeHtml(design.placement || "Front Center")}</td>
        </tr>
        ${design.customText ? `<tr><td style="padding:6px 0 0;color:#a9a296;">Custom Typography</td><td style="padding:6px 0 0;text-align:right;color:#f5f2ed;">"${escapeHtml(design.customText)}"</td></tr>` : ""}
        <tr>
          <td style="padding:8px 0 0;color:#e6c69c;font-weight:700;">Estimated / Order Total</td>
          <td style="padding:8px 0 0;text-align:right;color:#e6c69c;font-size:15px;font-weight:800;">₹${total.toLocaleString("en-IN")}</td>
        </tr>
        ${tracking.courier ? `<tr><td style="padding:8px 0 0;color:#a9a296;">Courier Partner</td><td style="padding:8px 0 0;text-align:right;color:#f5f2ed;font-weight:600;">${escapeHtml(tracking.courier)}</td></tr>` : ""}
        ${tracking.trackingNumber ? `<tr><td style="padding:6px 0 0;color:#a9a296;">Tracking / AWB</td><td style="padding:6px 0 0;text-align:right;color:#f5f2ed;font-family:monospace;font-weight:700;">${escapeHtml(tracking.trackingNumber)}</td></tr>` : ""}
      </table>
    </div>
    ${mockupLinks.length ? `
    <div style="background:#141311;border:1px solid #29241e;border-radius:10px;padding:12px 16px;margin-bottom:10px;">
      <div style="font-size:10px;letter-spacing:0.16em;color:#a9a296;font-weight:700;text-transform:uppercase;margin-bottom:8px;">DESIGN MOCKUP PREVIEWS</div>
      <div style="font-size:12.5px;line-height:1.7;">
        ${mockupLinks.map(([label, url]) => `<a href="${escapeHtml(url)}" style="color:#e6c69c;text-decoration:underline;margin-right:14px;">${escapeHtml(label)}</a>`).join("")}
      </div>
    </div>` : ""}`;
}

// 5. Admin: List All Custom Designs
app.get("/api/admin/custom-designs", adminAuth, async (req, res) => {
  try {
    const col = (await db.connect()).collection("customDesigns");
    const designs = await col.find({}, { projection: { mockupData: 0 } }).sort({ createdAt: -1 }).toArray();
    res.json({ success: true, designs });
  } catch (err) {
    const fallback = (db.data.customDesigns || [])
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(({ mockupData: _omit, ...rest }) => rest);
    res.json({ success: true, designs: fallback });
  }
});

// 6. Admin: Update Custom Design Status, Notes, Tracking & Payment
app.patch("/api/admin/custom-designs/:id/status", adminAuth, async (req, res) => {
  try {
    const existing = await findCustomDesignRecord(req.params.id);
    if (!existing) return res.status(404).json({ success: false, message: "Custom design not found." });

    const { status, adminNotes, tracking, paymentStatus, totalPrice, notifyCustomer } = req.body || {};
    const patch = {};
    if (status !== undefined && String(status).trim()) patch.status = String(status).trim();
    if (adminNotes !== undefined) patch.adminNotes = String(adminNotes || "").trim();
    if (paymentStatus !== undefined && String(paymentStatus).trim()) patch.paymentStatus = String(paymentStatus).trim();
    if (totalPrice !== undefined && totalPrice !== "" && Number.isFinite(Number(totalPrice)) && Number(totalPrice) >= 0) {
      const nextTotal = Math.round(Number(totalPrice));
      patch.totalPrice = nextTotal;
      patch.pricing = { ...(existing.pricing || {}), orderTotal: nextTotal, total: nextTotal };
      if (!existing.requestedPaymentAmount) patch.requestedPaymentAmount = nextTotal;
    }
    if (tracking && typeof tracking === "object") {
      patch.tracking = {
        ...(existing.tracking || {}),
        courier: String(tracking.courier || "").trim(),
        trackingNumber: String(tracking.trackingNumber || "").trim(),
        trackingUrl: String(tracking.trackingUrl || "").trim(),
      };
    }

    const prevPay = String(existing.paymentStatus || "pending").toLowerCase();
    const nextPay = String(patch.paymentStatus || prevPay).toLowerCase();
    const paymentJustConfirmed = nextPay !== prevPay && (nextPay === "paid" || nextPay === "advance_paid");
    if (paymentJustConfirmed && !existing.paidAt) {
      patch.paidAt = Date.now();
    }

    const updated = await updateCustomDesignRecord(req.params.id, patch);
    let emailSent = false;
    let emailError = "";

    let recipientEmail = String(updated?.customer?.email || updated?.paymentLinkSentTo || "").trim().toLowerCase();
    if (!validEmail(recipientEmail) && updated?.userId && updated.userId !== "guest") {
      try {
        await db.read("users");
        const owner = (db.data.users || []).find(u => String(u.id) === String(updated.userId));
        if (validEmail(owner?.email)) recipientEmail = String(owner.email).trim().toLowerCase();
      } catch { }
    }

    if ((notifyCustomer || paymentJustConfirmed) && validEmail(recipientEmail)) {
      try {
        const appUrl = resolveAppUrl(req).replace(/\/+$/, "");
        const idVal = updated.customId || updated.id;
        const recipientName = updated.customer?.name || "there";
        const statusLabel = updated.status || "Updated";
        const payLabel = nextPay === "paid" ? "Fully Paid" : (nextPay === "advance_paid" ? "Advance Paid" : "");
        const totalAmt = Number(updated.pricing?.orderTotal ?? updated.totalPrice ?? 0);
        const bodyHtml = `
          <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#d6cfc4;">
            Hi <strong style="color:#ffffff;">${escapeHtml(recipientName)}</strong>, ${paymentJustConfirmed
            ? `we have confirmed your <strong style="color:#4ade80;">${escapeHtml(payLabel)}</strong> payment${totalAmt > 0 ? ` (₹${totalAmt.toLocaleString("en-IN")})` : ""} for your custom design studio order.`
            : "there is an update on your custom design studio order."
          }
          </p>
          ${buildCustomDesignEmailSpecsHtml(updated, appUrl, true)}`;
        const html = renderEnytmEmail({
          preheader: paymentJustConfirmed
            ? `Payment Confirmed (${payLabel}) for Custom Design ${idVal}.`
            : `Custom Design ${idVal} status updated to ${statusLabel}.`,
          badge: paymentJustConfirmed ? "CUSTOM PAYMENT CONFIRMED" : "CUSTOM STUDIO UPDATE",
          title: paymentJustConfirmed ? `Payment Confirmed · ${payLabel}` : `Status: ${statusLabel}`,
          subtitle: `Custom Design ${escapeHtml(idVal)}`,
          bodyHtml,
          ctaLabel: updated.tracking?.trackingUrl ? "TRACK SHIPMENT" : "VISIT ENYTM STUDIO",
          ctaUrl: updated.tracking?.trackingUrl || `${appUrl}/customize`,
          footerNote: "Reply to this email or message us on WhatsApp if you need any modifications.",
          appUrl,
        });
        const mailSubject = paymentJustConfirmed
          ? `ENYTM Payment Confirmed — Custom Design ${idVal} (${payLabel})`
          : `ENYTM Custom Design Update — ${idVal}: ${statusLabel}`;
        await sendEmail(recipientEmail, mailSubject, html);
        emailSent = true;
      } catch (mailErr) {
        emailError = mailErr.message || "Email failed";
      }
    }

    res.json({
      success: true,
      design: updated,
      emailSent,
      paymentConfirmedEmail: paymentJustConfirmed && emailSent,
      emailError: emailError || undefined,
      message: `Updated ${updated?.customId || req.params.id}`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Could not update custom design." });
  }
});

// 7. Admin: Send Custom Email for Custom Design Order
app.post("/api/admin/custom-designs/:id/email", adminAuth, async (req, res) => {
  try {
    const design = await findCustomDesignRecord(req.params.id);
    if (!design) return res.status(404).json({ success: false, message: "Custom design not found." });

    const recipientEmail = String(req.body?.to || design.customer?.email || "").trim().toLowerCase();
    if (!validEmail(recipientEmail)) {
      return res.status(400).json({ success: false, message: "Enter a valid customer email address." });
    }

    const idVal = design.customId || design.id;
    const customerName = design.customer?.name || "there";
    const subject = String(req.body?.subject || `ENYTM Custom Design Update — ${idVal}`).trim();
    const messageText = String(req.body?.message || "").trim();
    const includeMockups = req.body?.includeMockups !== false;
    if (!messageText) {
      return res.status(400).json({ success: false, message: "Please write an email message to send." });
    }

    const appUrl = resolveAppUrl(req).replace(/\/+$/, "");
    const safeParagraphs = escapeHtml(messageText).replace(/\r?\n/g, "<br />");
    const bodyHtml = `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#d6cfc4;">
        Hi <strong style="color:#ffffff;">${escapeHtml(customerName)}</strong>,
      </p>
      <div style="margin:0 0 16px;font-size:13.5px;line-height:1.7;color:#e5dfd6;background:#151412;border:1px solid #2c261e;border-radius:10px;padding:14px 16px;">
        ${safeParagraphs}
      </div>
      ${buildCustomDesignEmailSpecsHtml(design, appUrl, includeMockups)}`;

    const html = renderEnytmEmail({
      preheader: `${subject} — ENYTM APPARELS`,
      badge: "CUSTOM STUDIO",
      title: subject,
      subtitle: `Custom Design ${escapeHtml(idVal)}`,
      bodyHtml,
      ctaLabel: design.tracking?.trackingUrl ? "TRACK SHIPMENT" : "OPEN ENYTM STUDIO",
      ctaUrl: design.tracking?.trackingUrl || `${appUrl}/customize`,
      footerNote: "Questions about your custom piece? Reply to this email or contact ENYTM Studio on WhatsApp.",
      appUrl,
    });

    await sendEmail(recipientEmail, subject, html);

    const logEntry = {
      to: recipientEmail,
      subject,
      sentAt: Date.now(),
    };
    const nextLogs = [logEntry, ...(Array.isArray(design.emailLogs) ? design.emailLogs : [])].slice(0, 20);
    const updated = await updateCustomDesignRecord(req.params.id, {
      lastEmailSentAt: logEntry.sentAt,
      lastEmailSubject: subject,
      emailLogs: nextLogs,
    });

    res.json({
      success: true,
      sentTo: recipientEmail,
      subject,
      design: updated,
      message: `Email sent to ${recipientEmail}`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Could not send email." });
  }
});

// 8. Admin: Send Custom Design Payment Link via Email (with confirmed amount)
app.post("/api/admin/custom-designs/:id/payment-link", adminAuth, async (req, res) => {
  try {
    const design = await findCustomDesignRecord(req.params.id);
    if (!design) return res.status(404).json({ success: false, message: "Custom design not found." });

    const recipientEmail = String(req.body?.to || design.customer?.email || "").trim().toLowerCase();
    if (!validEmail(recipientEmail)) {
      return res.status(400).json({ success: false, message: "Enter a valid customer email address." });
    }

    const amount = Math.round(Number(req.body?.amount));
    if (!Number.isFinite(amount) || amount < 1) {
      return res.status(400).json({ success: false, message: "Enter a valid confirmed payment amount (minimum ₹1)." });
    }

    const note = String(req.body?.note || "").trim();
    const idVal = design.customId || design.id;
    const customerName = design.customer?.name || "there";
    const appUrl = resolveAppUrl(req).replace(/\/+$/, "");
    const payToken = createOrderTrackToken(idVal);
    const paymentUrl = `${appUrl}/custom-pay/${encodeURIComponent(idVal)}?t=${encodeURIComponent(payToken)}`;

    const subject = `Payment Link (₹${amount.toLocaleString("en-IN")}) — ENYTM Custom Design ${idVal}`;
    const bodyHtml = `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#d6cfc4;">
        Hi <strong style="color:#ffffff;">${escapeHtml(customerName)}</strong>, your custom piece design (<strong style="color:#e6c69c;">${escapeHtml(idVal)}</strong>) is ready for payment confirmation.
      </p>
      <div style="background:#181613;border:1px solid #443828;border-radius:10px;padding:16px 18px;margin-bottom:16px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:13px;">
          <tr>
            <td style="padding:4px 0;color:#a9a296;">Payable Amount</td>
            <td style="padding:4px 0;text-align:right;font-size:20px;font-weight:900;color:#4ade80;">₹${amount.toLocaleString("en-IN")}</td>
          </tr>
          ${note ? `<tr><td style="padding:6px 0 0;color:#a9a296;">Payment Note</td><td style="padding:6px 0 0;text-align:right;color:#f5f2ed;">${escapeHtml(note)}</td></tr>` : ""}
        </table>
      </div>
      <p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:#b8b0a4;">
        Click the button below to complete your secure payment online via UPI, Card, or NetBanking on ENYTM APPARELS.
      </p>
      ${buildCustomDesignEmailSpecsHtml(design, appUrl, true)}`;

    const html = renderEnytmEmail({
      preheader: `Complete payment of ₹${amount.toLocaleString("en-IN")} for ENYTM Custom Design ${idVal}.`,
      badge: "CUSTOM PAYMENT LINK",
      title: `Pay ₹${amount.toLocaleString("en-IN")} Online`,
      subtitle: `Custom Design ${escapeHtml(idVal)}`,
      bodyHtml,
      ctaLabel: `PAY ₹${amount.toLocaleString("en-IN")} NOW`,
      ctaUrl: paymentUrl,
      footerNote: "Once paid, your order is automatically confirmed and queued for production.",
      appUrl,
    });

    await sendEmail(recipientEmail, subject, html);

    const logEntry = {
      to: recipientEmail,
      subject,
      amount,
      note,
      paymentUrl,
      sentAt: Date.now(),
    };
    const nextEmailLogs = [{ to: recipientEmail, subject, sentAt: logEntry.sentAt }, ...(Array.isArray(design.emailLogs) ? design.emailLogs : [])].slice(0, 20);
    const nextPayLogs = [logEntry, ...(Array.isArray(design.paymentLinkLogs) ? design.paymentLinkLogs : [])].slice(0, 20);

    const updated = await updateCustomDesignRecord(req.params.id, {
      requestedPaymentAmount: amount,
      requestedPaymentNote: note,
      paymentLinkUrl: paymentUrl,
      paymentLinkSentAt: logEntry.sentAt,
      paymentLinkSentTo: recipientEmail,
      lastEmailSentAt: logEntry.sentAt,
      lastEmailSubject: subject,
      emailLogs: nextEmailLogs,
      paymentLinkLogs: nextPayLogs,
    });

    res.json({
      success: true,
      sentTo: recipientEmail,
      amount,
      paymentUrl,
      design: updated,
      message: `Payment link for ₹${amount.toLocaleString("en-IN")} sent to ${recipientEmail}`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Could not send payment link." });
  }
});

async function finalizeCustomDesignPayment(design, paymentId, req = null) {
  if (!design) return null;
  const idVal = design.customId || design.id;
  const totalEst = Number(design.pricing?.orderTotal ?? design.totalPrice ?? 0);
  const payable = Number(design.requestedPaymentAmount || totalEst || 0);
  const prevPaid = Number(design.amountPaid || 0);
  const nextPaid = prevPaid + payable;
  const isFullPaid = totalEst > 0 ? nextPaid >= totalEst : true;
  const nextPayStatus = isFullPaid ? "paid" : "advance_paid";
  const nextStatus = (!design.status || design.status === "Pending Review")
    ? "Confirmed on WhatsApp"
    : design.status;

  const updated = await updateCustomDesignRecord(idVal, {
    paymentStatus: nextPayStatus,
    amountPaid: nextPaid,
    paymentId,
    paidAt: Date.now(),
    status: nextStatus,
  });

  const appUrl = resolveAppUrl(req).replace(/\/+$/, "");
  let customerEmail = String(design.paymentLinkSentTo || design.customer?.email || "").trim().toLowerCase();
  if (!validEmail(customerEmail) && design.userId && design.userId !== "guest") {
    try {
      await db.read("users");
      const owner = (db.data.users || []).find(u => String(u.id) === String(design.userId));
      if (validEmail(owner?.email)) customerEmail = String(owner.email).trim().toLowerCase();
    } catch { }
  }
  if (validEmail(customerEmail)) {
    try {
      const paidHtml = renderEnytmEmail({
        preheader: `Payment of ₹${payable.toLocaleString("en-IN")} received for Custom Design ${idVal}.`,
        badge: "PAYMENT RECEIVED",
        title: "Custom Order Payment Confirmed",
        subtitle: `Custom Design ${escapeHtml(idVal)}`,
        bodyHtml: `
          <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#d6cfc4;">
            Hi <strong style="color:#ffffff;">${escapeHtml(design.customer?.name || "Customer")}</strong>, thank you! We have received your payment of <strong style="color:#4ade80;">₹${payable.toLocaleString("en-IN")}</strong> for your custom t-shirt.
          </p>
          ${buildCustomDesignEmailSpecsHtml(updated || design, appUrl, true)}`,
        ctaLabel: "OPEN ENYTM STUDIO",
        ctaUrl: `${appUrl}/customize`,
        footerNote: "Our studio team will now proceed with your custom order.",
        appUrl,
      });
      await sendEmail(customerEmail, `ENYTM Payment Confirmed — Custom Design ${idVal}`, paidHtml);
    } catch (err) {
      console.error("[Custom Payment Customer Mail Error]", err?.message);
    }
  }
  const adminEmails = getAdminNotificationEmails();
  if (adminEmails.length) {
    try {
      const adminHtml = renderEnytmEmail({
        preheader: `Payment of ₹${payable.toLocaleString("en-IN")} received for Custom Design ${idVal}.`,
        badge: "CUSTOM PAYMENT · ADMIN ALERT",
        title: `₹${payable.toLocaleString("en-IN")} Paid — ${idVal}`,
        subtitle: `${escapeHtml(design.customer?.name || "Customer")} · Payment ID ${escapeHtml(paymentId || "")}`,
        bodyHtml: buildCustomDesignEmailSpecsHtml(updated || design, appUrl, true),
        ctaLabel: "OPEN ADMIN CUSTOM DESIGNS",
        ctaUrl: `${appUrl}/admin`,
        footerNote: "Automated Custom Studio payment notification.",
        appUrl,
      });
      await Promise.allSettled(
        adminEmails.map(to => sendEmail(to, `[CUSTOM PAYMENT] ${idVal} — ₹${payable.toLocaleString("en-IN")}`, adminHtml))
      );
    } catch { }
  }
  return updated;
}

// 9. Public: Fetch Custom Design details for Payment Link page
app.get("/api/custom-designs/:id/pay-info", async (req, res) => {
  const design = await findCustomDesignRecord(req.params.id);
  if (!design) return res.status(404).json({ message: "Custom design not found." });
  const idVal = design.customId || design.id;
  const tok = String(req.query?.t || "").trim();
  if (!tok || !verifyOrderTrackToken(idVal, tok)) {
    return res.status(403).json({ message: "Invalid or expired payment link." });
  }
  const totalEst = Number(design.pricing?.orderTotal ?? design.totalPrice ?? 0);
  const payableAmount = Number(design.requestedPaymentAmount || totalEst || 0);
  res.json({
    customId: idVal,
    status: design.status || "Pending Review",
    paymentStatus: design.paymentStatus || "pending",
    payableAmount,
    amountPaid: Number(design.amountPaid || 0),
    totalEstimated: totalEst,
    note: design.requestedPaymentNote || "",
    customerName: design.customer?.name || "",
    color: design.color || "Off White",
    fabric: design.fabric || "240 GSM French Terry",
    sizes: Array.isArray(design.sizes) && design.sizes.length ? design.sizes.join(", ") : (design.size || "L"),
    quantity: Number(design.quantity || 1),
    placement: design.placement || "front-center",
    customText: design.customText || "",
    mockupUrls: design.mockupUrls || {},
    paymentId: design.paymentId || null,
    paidAt: design.paidAt || null,
  });
});

// 10. Public: Create Razorpay Order for Custom Design Payment Link
app.post("/api/custom-designs/:id/pay/order", async (req, res) => {
  const design = await findCustomDesignRecord(req.params.id);
  if (!design) return res.status(404).json({ message: "Custom design not found." });
  const idVal = design.customId || design.id;
  const tok = String(req.body?.trackToken || req.query?.t || "").trim();
  if (!tok || !verifyOrderTrackToken(idVal, tok)) {
    return res.status(403).json({ message: "Invalid or expired payment link." });
  }
  if (String(design.paymentStatus || "").toLowerCase() === "paid") {
    return res.status(409).json({ message: "This custom order payment is already completed." });
  }
  const payableAmount = Math.round(Number(design.requestedPaymentAmount || design.pricing?.orderTotal || design.totalPrice || 0));
  if (!Number.isFinite(payableAmount) || payableAmount < 1) {
    return res.status(400).json({ message: "Invalid payable amount for this custom order." });
  }
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    return res.status(503).json({ message: "Razorpay is not configured." });
  }
  const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  const rpOrder = await razorpay.orders.create({
    amount: Math.round(payableAmount * 100),
    currency: "INR",
    receipt: `${idVal}-PAY-${Date.now()}`.slice(0, 40),
    notes: { customId: idVal, brand: "ENYTM APPARELS", type: "custom_design" }
  });
  await updateCustomDesignRecord(idVal, { razorpayOrderId: rpOrder.id });
  res.json({
    customId: idVal,
    razorpayOrderId: rpOrder.id,
    amount: Math.round(payableAmount * 100),
    currency: "INR",
    keyId: process.env.RAZORPAY_KEY_ID,
    payableAmount
  });
});

// 11. Public: Verify Razorpay Payment for Custom Design Payment Link
app.post("/api/custom-designs/:id/pay/verify", async (req, res) => {
  const design = await findCustomDesignRecord(req.params.id);
  if (!design) return res.status(404).json({ message: "Custom design not found." });
  const idVal = design.customId || design.id;
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, trackToken } = req.body || {};
  const tok = String(trackToken || req.query?.t || "").trim();
  if (!tok || !verifyOrderTrackToken(idVal, tok)) {
    return res.status(403).json({ message: "Invalid or expired payment link." });
  }
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");
  if (expected !== razorpay_signature || design.razorpayOrderId !== razorpay_order_id) {
    return res.status(400).json({ message: "Payment verification failed." });
  }
  const updated = await finalizeCustomDesignPayment(design, razorpay_payment_id, req);
  res.json({ ok: true, design: updated });
});

// 12. Public: iOS / UPI Redirect Callback for Custom Design Payment Link
app.all("/api/custom-designs/:id/pay/callback", async (req, res) => {
  const baseReturnOrigin = resolveSafeCallbackOrigin(req.query?.returnOrigin, req);
  const design = await findCustomDesignRecord(req.params.id);
  if (!design) {
    return res.redirect(302, `${baseReturnOrigin}/customize`);
  }
  const idVal = design.customId || design.id;
  const tok = String(req.query?.t || createOrderTrackToken(idVal)).trim();
  const returnUrl = `${baseReturnOrigin}/custom-pay/${encodeURIComponent(idVal)}?t=${encodeURIComponent(tok)}`;
  if (String(design.paymentStatus || "").toLowerCase() === "paid") {
    return res.redirect(302, `${returnUrl}&paid=1`);
  }
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const rpPaymentId = String(body.razorpay_payment_id || req.query?.razorpay_payment_id || "").trim();
  const rpOrderId = String(body.razorpay_order_id || req.query?.razorpay_order_id || "").trim();
  const rpSignature = String(body.razorpay_signature || req.query?.razorpay_signature || "").trim();
  let verifiedPaymentId = "";
  if (rpPaymentId && rpOrderId && rpSignature) {
    const expected = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
      .update(`${rpOrderId}|${rpPaymentId}`)
      .digest("hex");
    if (expected === rpSignature) verifiedPaymentId = rpPaymentId;
  }
  if (!verifiedPaymentId && design.razorpayOrderId && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
    try {
      const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
      const paymentsResp = await razorpay.orders.fetchPayments(design.razorpayOrderId);
      const okPay = (paymentsResp?.items || []).find(p => p.status === "captured" || p.status === "authorized");
      if (okPay?.id) {
        if (okPay.status === "authorized" && okPay.amount) {
          try { await razorpay.payments.capture(okPay.id, okPay.amount, okPay.currency || "INR"); } catch { }
        }
        verifiedPaymentId = okPay.id;
      }
    } catch { }
  }
  if (verifiedPaymentId) {
    await finalizeCustomDesignPayment(design, verifiedPaymentId, req);
    return res.redirect(302, `${returnUrl}&paid=1`);
  }
  return res.redirect(302, returnUrl);
});

const getOrderPaidAmount = o => {
  const recorded = Number(o?.advancePaid || 0) + Number(o?.balancePaid || 0);
  if (recorded > 0) return recorded;
  return String(o?.paymentStatus || "").toLowerCase() === "paid" ? Number(o?.total || 0) : 0;
};

app.get("/api/admin/dashboard", adminAuth, async (req, res) => {
  try {
    await db.read(["orders", "users", "products"], true);
    await reconcileRecentPendingRazorpayOrders(req, db.data.orders, 6);
  } catch (e) { }
  const allOrders = db.data.orders || [];
  const statusOf = o => String(o?.status || "").toLowerCase();
  const payOf = o => String(o?.paymentStatus || "").toLowerCase();
  const cancelledList = allOrders.filter(o => statusOf(o) === "cancelled");
  const activeOrders = allOrders.filter(o => !["cancelled", "failed"].includes(statusOf(o)) && payOf(o) !== "failed");
  const placedActiveOrders = activeOrders.filter(o => getOrderPaidAmount(o) > 0 || statusOf(o) !== "payment_pending");
  const paidAmountCollected = placedActiveOrders.reduce((s, o) => s + getOrderPaidAmount(o), 0);
  const grossOrderValue = placedActiveOrders.reduce((s, o) => s + Number(o?.total || 0), 0);
  const balanceDue = placedActiveOrders.reduce((s, o) => s + Math.max(0, Number(o?.total || 0) - getOrderPaidAmount(o)), 0);
  const refundedAmount = cancelledList.reduce((s, o) => {
    const ref = Number(o?.walletRefundAmount || 0) || getOrderPaidAmount(o);
    return s + Math.max(0, ref);
  }, 0);
  const istOffset = 330 * 60 * 1000;
  const nowIst = new Date(Date.now() + istOffset);
  const todayStart = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate()) - istOffset;
  const todayOrdersList = placedActiveOrders.filter(o => Number(o?.createdAt || 0) >= todayStart);
  const todayRevenue = todayOrdersList.reduce((s, o) => s + getOrderPaidAmount(o), 0);
  const dailyRevenue = [];
  for (let d = 6; d >= 0; d -= 1) {
    const dayStart = todayStart - d * 24 * 60 * 60 * 1000;
    const dayEnd = dayStart + 24 * 60 * 60 * 1000;
    const istDate = new Date(dayStart + istOffset);
    const label = istDate.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" });
    const dayOrders = placedActiveOrders.filter(o => {
      const ts = Number(o?.createdAt || 0);
      return ts >= dayStart && ts < dayEnd;
    });
    dailyRevenue.push({
      label,
      paid: dayOrders.reduce((s, o) => s + getOrderPaidAmount(o), 0),
      orders: dayOrders.length
    });
  }
  const productSalesMap = new Map();
  placedActiveOrders.forEach(o => {
    (Array.isArray(o.items) ? o.items : []).forEach(it => {
      const key = String(it.name || it.productId || "Product").trim();
      const prev = productSalesMap.get(key) || { name: key, units: 0, value: 0 };
      const qty = Math.max(1, Number(it.qty || 1));
      prev.units += qty;
      prev.value += Number(it.price || 0) * qty;
      productSalesMap.set(key, prev);
    });
  });
  const topProducts = Array.from(productSalesMap.values())
    .sort((a, b) => b.value - a.value || b.units - a.units)
    .slice(0, 5);
  const statusCounts = allOrders.reduce((acc, o) => {
    const st = statusOf(o) || "unknown";
    acc[st] = (acc[st] || 0) + 1;
    return acc;
  }, {});
  const lowStockCount = (db.data.products || []).filter(p => {
    const prod = normalizeProduct(p);
    if (Array.isArray(prod.variants) && prod.variants.length) {
      return prod.variants.some(v => v.isActive !== false && Number(v.stock ?? 0) <= 5);
    }
    return Number(prod.stock ?? 0) <= 5;
  }).length;
  const customers = db.data.users.filter(u => u.role !== "admin").length;
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.json({
    revenue: paidAmountCollected,
    paidAmountCollected,
    grossOrderValue,
    balanceDue,
    refundedAmount,
    todayRevenue,
    todayOrders: todayOrdersList.length,
    dailyRevenue,
    topProducts,
    orders: allOrders.length,
    activeOrders: placedActiveOrders.length,
    paidOrders: placedActiveOrders.filter(o => payOf(o) === "paid" || getOrderPaidAmount(o) >= Number(o?.total || 0)).length,
    partialOrders: placedActiveOrders.filter(o => {
      const paid = getOrderPaidAmount(o);
      return paid > 0 && paid < Number(o?.total || 0);
    }).length,
    cancelledOrders: cancelledList.length,
    customers,
    products: (db.data.products || []).length,
    lowStockCount,
    pendingPayments: placedActiveOrders.filter(o => getOrderPaidAmount(o) < Number(o?.total || 0)).length,
    statusCounts
  });
});
app.get("/api/admin/orders", adminAuth, async (req, res) => {
  try {
    await db.read(["orders", "products", "users"], true);
    await reconcileRecentPendingRazorpayOrders(req, db.data.orders, 6);
  } catch (e) { }
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.json(db.data.orders.sort((a, b) => b.createdAt - a.createdAt).map(enrichOrderImages));
});
app.get("/api/admin/customers", adminAuth, async (req, res) => {
  try { await db.read("users", true); } catch (e) { }
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.json(db.data.users.filter(u => u.role !== "admin").map(publicUser).sort((a, b) => b.createdAt - a.createdAt));
});
app.get("/api/admin/products", adminAuth, async (req, res) => {
  const enriched = await getLiveEnrichedProducts(true);
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.json(enriched);
});

app.post("/api/admin/upload-image", adminAuth, (req, res) => {
  uploadImageFile.single("image")(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        message: err.message || "Image upload failed.",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        message: "No image selected.",
      });
    }

    res.json({
      success: true,
      url: `/uploads/${req.file.filename}`,
      filename: req.file.filename,
    });
  });
});
app.post("/api/admin/upload-video", adminAuth, (req, res) => {
  uploadVideoFile.single("video")(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message || "Video upload failed." });
    if (!req.file) return res.status(400).json({ message: "No video selected." });
    res.json({ success: true, url: `/uploads/${req.file.filename}`, filename: req.file.filename });
  });
});
app.post("/api/admin/products", adminAuth, async (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) return res.status(400).json({ message: "Product name is required." });
  const col = (await db.connect()).collection("products");
  const duplicate = await col.findOne({ name: { $regex: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") } });
  if (duplicate) {
    return res.status(409).json({ message: `A product with the name "${name}" already exists. Product names must be unique.` });
  }

  // Normalize product and variants (stripping any static/manual badges)
  const newProduct = stripProductStaticBadges(normalizeProduct({
    ...req.body,
    id: Date.now(),
    name,
    slug: req.body?.slug || slugify(name),
    price: Number(req.body.price),
    oldPrice: Number(req.body.oldPrice || 0),
    sizes: req.body.sizes || ["S", "M", "L", "XL", "XXL"],
    createdAt: Date.now(),
    updatedAt: Date.now()
  }));

  // Validation per spec #10
  if (!newProduct.colorVariants || newProduct.colorVariants.length === 0) {
    return res.status(400).json({ message: "At least one color variant is required." });
  }

  await col.insertOne(newProduct);
  delete db.cacheTimestamps["products"];
  if (Array.isArray(db.data.products)) db.data.products.push(newProduct);
  const [enrichedNew] = enrichProductsWithRealTimeBadges({
    products: [normalizeProduct(newProduct)],
    orders: db.data.orders || [],
    reviews: db.data.reviews || [],
    wishlists: db.data.wishlists || [],
    carts: db.data.carts || []
  });
  res.json(enrichedNew || newProduct);
});
app.put("/api/admin/products/:id", adminAuth, async (req, res) => {
  const rawId = req.params.id;
  const numId = Number(rawId);
  const targetId = !isNaN(numId) ? numId : rawId;
  const col = (await db.connect()).collection("products");
  const filter = !isNaN(numId)
    ? { $or: [{ id: numId }, { id: rawId }, { _id: rawId }] }
    : { $or: [{ id: rawId }, { _id: rawId }] };
  const existing = await col.findOne(filter);
  if (!existing) return res.status(404).json({ message: "Product not found" });
  const name = typeof req.body?.name !== "undefined" ? String(req.body.name || "").trim() : existing.name;
  if (!name) return res.status(400).json({ message: "Product name is required." });
  const duplicate = await col.findOne({
    $and: [
      { $nor: [{ id: targetId }, { id: rawId }, { _id: rawId }] },
      { name: { $regex: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") } }
    ]
  });
  if (duplicate) {
    return res.status(409).json({ message: `A product with the name "${name}" already exists. Product names must be unique.` });
  }
  const { _id, ...cleanUpdate } = req.body;
  const updated = stripProductStaticBadges(normalizeProduct({
    ...existing,
    ...cleanUpdate,
    id: existing.id || targetId,
    name,
    slug: cleanUpdate.slug || existing.slug || slugify(name),
    updatedAt: Date.now()
  }));

  delete updated._id;
  await col.replaceOne(filter, updated);
  delete db.cacheTimestamps["products"];
  if (Array.isArray(db.data.products)) {
    const idx = db.data.products.findIndex(x => String(x.id) === String(rawId) || String(x._id) === String(rawId));
    if (idx >= 0) db.data.products[idx] = updated;
  }
  const enrichedAll = await getLiveEnrichedProducts(false);
  const enrichedUpdated = enrichedAll.find(x => String(x.id) === String(updated.id));
  res.json(enrichedUpdated || updated);
});
app.delete("/api/admin/products/:id", adminAuth, async (req, res) => {
  const rawId = req.params.id;
  const numId = Number(rawId);
  const col = (await db.connect()).collection("products");
  const filter = !isNaN(numId)
    ? { $or: [{ id: numId }, { id: rawId }, { _id: rawId }] }
    : { $or: [{ id: rawId }, { _id: rawId }] };
  await col.deleteOne(filter);
  db.data.products = (db.data.products || []).filter(x => String(x.id) !== String(rawId) && String(x._id) !== String(rawId));
  delete db.cacheTimestamps["products"];
  res.json({ ok: true });
});
function couponMatchesCategory(couponCategories = [], itemCategory = "") {
  const itemCat = String(itemCategory || "").trim().toLowerCase();
  if (!itemCat) return false;
  return couponCategories.some(c => {
    const target = String(c || "").trim().toLowerCase();
    return target && (target === itemCat || itemCat.includes(target) || target.includes(itemCat));
  });
}

function couponMatchesProduct(couponProductIds = [], item = {}) {
  const itemIds = [item.parentId, item.productId, item.id]
    .filter(v => v !== undefined && v !== null && v !== "")
    .map(v => String(v));
  return couponProductIds.some(pid => itemIds.includes(String(pid)));
}

function couponDiscount(coupon, subtotal, items) {
  const hasPidFilter = Array.isArray(coupon.productIds) && coupon.productIds.length > 0;
  const hasCatFilter = Array.isArray(coupon.categories) && coupon.categories.length > 0;
  const eligible = !hasPidFilter && !hasCatFilter
    ? subtotal
    : items.filter(i => (!hasPidFilter || couponMatchesProduct(coupon.productIds, i)) &&
      (!hasCatFilter || couponMatchesCategory(coupon.categories, i.category)))
      .reduce((sum, i) => sum + Number(i.price || 0) * Number(i.qty || 0), 0);
  if (eligible <= 0) return 0;
  let discount = coupon.discountType === "fixed"
    ? Number(coupon.discountValue || 0)
    : eligible * Number(coupon.discountValue || 0) / 100;
  if (coupon.discountType !== "fixed" && Number(coupon.maxDiscount || 0) > 0) discount = Math.min(discount, Number(coupon.maxDiscount));
  return Math.max(0, Math.min(Math.round(discount), eligible));
}
function getCouponError(coupon, subtotal, items, userId) {
  if (!coupon) return "Invalid coupon code.";
  if (coupon.active === false) return "This coupon is no longer active.";
  const now = Date.now();
  if (coupon.startsAt && now < new Date(coupon.startsAt).getTime()) return "This coupon is not available yet.";
  if (coupon.expiresAt && now > new Date(coupon.expiresAt).getTime()) return "This coupon has expired.";
  if (subtotal < Number(coupon.minOrderValue || 0)) return `Minimum order value for this coupon is ₹${Number(coupon.minOrderValue || 0).toLocaleString("en-IN")}.`;
  if (Number(coupon.usageLimit || 0) > 0 && Number(coupon.usageCount || 0) >= Number(coupon.usageLimit)) return "This coupon has reached its usage limit.";
  if (userId) {
    const userUses = Number(coupon.userUsage?.[String(userId)] ?? coupon.userUsage?.[userId] ?? 0);
    if (Number(coupon.perCustomerLimit || 0) > 0 && userUses >= Number(coupon.perCustomerLimit)) return "You have reached the usage limit for this coupon.";
  }
  if (coupon.productIds?.length && !items.some(i => couponMatchesProduct(coupon.productIds, i))) return "This coupon does not apply to these products.";
  if (coupon.categories?.length && !items.some(i => couponMatchesCategory(coupon.categories, i.category))) return "This coupon does not apply to these categories.";
  return "";
}
app.post("/api/coupons/validate", async (req, res) => {
  try { await db.read(["coupons", "products"], true); } catch (e) { }
  const authUserId = getAuthUserIdFromRequest(req);
  const code = String(req.body?.code || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!code) return res.status(400).json({ message: "Please enter a coupon code." });
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ message: "Your bag is empty." });

  const normalizedItems = items.map(i => {
    const rawPid = i.parentId ?? i.productId ?? i.id;
    const product = (db.data.products || []).find(p => String(p.id) === String(rawPid));
    const unitPrice = Number(i.price) > 0 ? Number(i.price) : Number(product?.price || 0);
    return {
      ...i,
      productId: product?.id ?? rawPid,
      parentId: product?.id ?? i.parentId ?? rawPid,
      price: unitPrice,
      qty: Math.max(1, Number(i.qty || 1)),
      category: product?.category || i.category || ""
    };
  });
  const subtotal = normalizedItems.reduce((sum, i) => sum + Number(i.price || 0) * Number(i.qty || 0), 0);
  const coupon = (db.data.coupons || []).find(c => String(c.code || "").trim().toUpperCase().replace(/\s+/g, "") === code);
  const error = getCouponError(coupon, subtotal, normalizedItems, authUserId);
  if (error) return res.status(400).json({ message: error });
  const discount = couponDiscount(coupon, subtotal, normalizedItems);
  if (!discount) return res.status(400).json({ message: "This coupon does not apply to the current order." });
  res.json({ code: coupon.code, discount, discountType: coupon.discountType, discountValue: coupon.discountValue, message: "Coupon applied successfully." });
});
app.get("/api/admin/coupons", adminAuth, async (req, res) => {
  try { await db.read("coupons", true); } catch (e) { }
  res.json(db.data.coupons || []);
});
app.post("/api/admin/coupons", adminAuth, async (req, res) => {
  try { await db.read("coupons", true); } catch (e) { }
  const code = String(req.body?.code || "").trim().toUpperCase().replace(/\s+/g, "");
  const discountType = req.body?.discountType === "fixed" ? "fixed" : "percentage";
  const discountValue = Number(req.body?.discountValue);
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return res.status(400).json({ message: "Coupon code must be 3–30 letters, numbers, hyphens or underscores." });
  if ((db.data.coupons || []).some(c => String(c.code || "").trim().toUpperCase() === code && String(c.id) !== String(req.body.id || ""))) return res.status(409).json({ message: "That coupon code already exists." });
  if (!Number.isFinite(discountValue) || discountValue <= 0 || (discountType === "percentage" && discountValue > 100)) return res.status(400).json({ message: "Enter a valid discount value." });
  const rawPerCust = req.body?.perCustomerLimit;
  const perCustomerLimit = (rawPerCust === "" || rawPerCust === undefined || rawPerCust === null)
    ? 1
    : Math.max(0, Number(rawPerCust) || 0);
  const coupon = {
    id: req.body.id || crypto.randomUUID(), code, title: String(req.body.title || "").trim(),
    discountType, discountValue, maxDiscount: Math.max(0, Number(req.body.maxDiscount || 0)),
    minOrderValue: Math.max(0, Number(req.body.minOrderValue || 0)), usageLimit: Math.max(0, Number(req.body.usageLimit || 0)),
    perCustomerLimit,
    startsAt: req.body.startsAt || "", expiresAt: req.body.expiresAt || "",
    categories: Array.isArray(req.body.categories) ? req.body.categories : [],
    productIds: Array.isArray(req.body.productIds) ? req.body.productIds.map(Number).filter(n => !isNaN(n)) : [],
    active: req.body.active !== false, usageCount: Number(req.body.usageCount || 0), userUsage: req.body.userUsage || {},
    createdAt: req.body.createdAt || Date.now(),
    updatedAt: Date.now()
  };
  if (!Array.isArray(db.data.coupons)) db.data.coupons = [];
  const index = db.data.coupons.findIndex(c => String(c.id) === String(coupon.id));
  const saved = index >= 0 ? { ...db.data.coupons[index], ...coupon } : coupon;
  if (index >= 0) db.data.coupons[index] = saved;
  else db.data.coupons.push(saved);
  await db.saveDoc("coupons", saved);
  delete db.cacheTimestamps["coupons"];
  res.json(saved);
});
app.delete("/api/admin/coupons/:id", adminAuth, async (req, res) => {
  try { await db.read("coupons", true); } catch (e) { }
  const targetId = String(req.params.id || "");
  db.data.coupons = (db.data.coupons || []).filter(c => String(c.id) !== targetId);
  try {
    const col = (await db.connect()).collection("coupons");
    await col.deleteOne({ $or: [{ id: targetId }, { _id: targetId }] });
  } catch (e) { }
  delete db.cacheTimestamps["coupons"];
  res.json({ ok: true });
});
app.get("/api/admin/settings", adminAuth, async (req, res) => {
  try { await db.read("settings"); } catch (e) { }
  res.json(db.data.settings);
});
app.put("/api/admin/settings", adminAuth, async (req, res) => {
  try { await db.read("settings"); } catch (e) { }
  db.data.settings = { ...db.data.settings, ...req.body };
  await db.write("settings");
  res.json(db.data.settings);
});
app.get("/api/admin/integrations", adminAuth, (req, res) => res.json({
  email: Boolean(
    process.env.BREVO_API_KEY ||
    process.env.RESEND_API_KEY ||
    (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
  ),
  whatsapp: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
  whatsappTemplates: Boolean(process.env.WHATSAPP_ORDER_PLACED_TEMPLATE && process.env.WHATSAPP_ORDER_DELIVERED_TEMPLATE)
}));

function resolveIndianGstFiscalYear(ts) {
  const d = new Date(Number(ts || Date.now()));
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${endShort}`;
}

function assignSequentialInvoiceNumber(order, allOrders = []) {
  if (order?.invoiceNumber && String(order.invoiceNumber).trim()) {
    return String(order.invoiceNumber).trim();
  }
  const fy = resolveIndianGstFiscalYear(order?.createdAt || Date.now());
  const prefix = `ENYTM/${fy}/`;
  let maxSeq = 0;
  for (const o of allOrders) {
    const inv = String(o?.invoiceNumber || "").trim();
    if (inv.startsWith(prefix)) {
      const n = parseInt(inv.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

app.post("/api/admin/orders/:id/invoice", adminAuth, async (req, res) => {
  try { await db.read(["orders", "products"], true); } catch (e) { }
  const rawId = String(req.params.id || "");
  const order = (db.data.orders || []).find(o => String(o.id) === rawId || String(o.receipt || "") === rawId);
  if (!order) return res.status(404).json({ message: "Order not found." });

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const nextInvoiceNumber = body.invoiceNumber !== undefined && String(body.invoiceNumber).trim()
    ? String(body.invoiceNumber).trim()
    : assignSequentialInvoiceNumber(order, db.data.orders || []);

  const prevMeta = order.invoiceMeta && typeof order.invoiceMeta === "object" ? order.invoiceMeta : {};
  const nextInvoiceDate = body.invoiceDate !== undefined
    ? String(body.invoiceDate || "").trim()
    : (order.invoiceDate || new Date(order.createdAt || Date.now()).toISOString().slice(0, 10));

  order.invoiceNumber = nextInvoiceNumber;
  order.invoiceDate = nextInvoiceDate;
  order.invoiceGeneratedAt = order.invoiceGeneratedAt || Date.now();
  let nextItemHsnOverrides = prevMeta.itemHsnOverrides;
  if (body.itemHsnOverrides !== undefined) {
    const cleanOverrides = {};
    if (body.itemHsnOverrides && typeof body.itemHsnOverrides === "object" && !Array.isArray(body.itemHsnOverrides)) {
      for (const [k, v] of Object.entries(body.itemHsnOverrides)) {
        const cleanVal = String(v || "").trim();
        if (cleanVal) cleanOverrides[String(k)] = cleanVal;
      }
    }
    nextItemHsnOverrides = cleanOverrides;
  }
  order.invoiceMeta = {
    ...prevMeta,
    ...(body.customerGstin !== undefined ? { customerGstin: String(body.customerGstin || "").trim().toUpperCase() } : {}),
    ...(body.gstRateMode !== undefined ? { gstRateMode: String(body.gstRateMode || "auto") } : {}),
    ...(body.hsnOverride !== undefined ? { hsnOverride: String(body.hsnOverride || "").trim() } : {}),
    ...(body.itemHsnOverrides !== undefined ? { itemHsnOverrides: nextItemHsnOverrides } : {}),
    ...(body.supplyTypeOverride !== undefined ? { supplyTypeOverride: String(body.supplyTypeOverride || "auto") } : {}),
    ...(body.reverseCharge !== undefined ? { reverseCharge: body.reverseCharge === true || body.reverseCharge === "YES" ? "YES" : "NO" } : {}),
    ...(body.deliveryAddressOverride !== undefined ? { deliveryAddressOverride: String(body.deliveryAddressOverride || "").trim() } : {}),
    ...(body.placeOfSupplyOverride !== undefined ? { placeOfSupplyOverride: String(body.placeOfSupplyOverride || "").trim() } : {})
  };
  order.updatedAt = Date.now();

  await db.saveDoc("orders", order);
  res.json({ order: enrichOrderImages(order) });
});

app.put("/api/admin/orders/:id/status", adminAuth, async (req, res) => {
  try { await db.read(["orders", "users"], true); } catch (e) { }
  const order = db.data.orders.find(o => String(o.id) === String(req.params.id));
  if (!order) return res.status(404).json({ message: "Order not found." });
  const allowed = ["payment_pending", "confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered"];
  const status = String(req.body?.status || order.status || "");
  if (!allowed.includes(status)) return res.status(400).json({ message: "Invalid order status." });
  if (["shipped", "out_for_delivery", "delivered"].includes(status)) {
    const balanceDue = Number(order.balanceAmount ?? (Number(order.total || 0) - Number(order.advancePaid || 0)));
    const isCod = order.paymentMethod === "cod";
    const fullyPaid = order.paymentStatus === "paid" || isCod || (Number(order.advancePaid || 0) > 0 && Number(order.balancePaid || 0) >= balanceDue);
    if (!fullyPaid) return res.status(400).json({ message: "Collect the full order balance before dispatching this pre-order." });
    const launchDate = new Date("2026-11-08T00:00:00+05:30").getTime();
    if (Date.now() < launchDate) return res.status(400).json({ message: "ENYTM pre-orders can only be dispatched from 8 November 2026." });
  }
  const previousStatus = order.status;
  order.status = status;
  if (status === "delivered" && order.paymentMethod === "cod") {
    order.paymentStatus = "paid";
    order.balancePaid = Number(order.balanceAmount ?? Math.max(0, Number(order.total || 0) - Number(order.advancePaid || 0)));
    order.balanceAmount = 0;
  }
  if (req.body?.tracking && typeof req.body.tracking === "object") {
    order.tracking = {
      ...(order.tracking || {}),
      courier: String(req.body.tracking.courier || "").trim(),
      trackingNumber: String(req.body.tracking.trackingNumber || "").trim(),
      trackingUrl: String(req.body.tracking.trackingUrl || "").trim(),
    };
  }
  order.updatedAt = Date.now();
  await db.write("orders");
  if (previousStatus !== status) {
    try { await notifyOrderStatus(order, req); } catch (e) { console.error("[ENYTM STATUS NOTIFICATION]", e.message); }
  }
  if (status === "delivered" && previousStatus !== "delivered") await notifyOrder(order, "delivered", req);
  res.json(order);
});

app.put("/api/admin/orders/:id/payment", adminAuth, async (req, res) => {
  try { await db.read(["orders", "users", "products", "coupons", "carts"], true); } catch (e) { }
  const order = db.data.orders.find(o => String(o.id) === String(req.params.id));
  if (!order) return res.status(404).json({ message: "Order not found." });
  const action = String(req.body?.action || "");
  if (action === "reconcile_payment") {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      return res.status(503).json({ message: "Razorpay keys are not configured on the server." });
    }
    const updated = await reconcileSingleOrderWithRazorpay(order, req);
    if (!updated) {
      return res.status(409).json({ message: "No captured or authorized Razorpay payment found yet for this order." });
    }
    return res.json(order);
  }
  if (action === "mark_balance_paid") {
    const total = Number(order.total || 0);
    const advance = Number(order.advancePaid || 0);
    order.balancePaid = Math.max(Number(order.balancePaid || 0), Math.max(0, total - advance));
    order.balanceAmount = 0;
    order.paymentStatus = "paid";
    order.balancePaidAt = Date.now();
    order.updatedAt = Date.now();
    await db.write("orders");
    return res.json(order);
  }
  if (action === "update_refund") {
    const allowedRefund = ["completed", "initiated", "wallet_credited", "pending_manual_refund", "failed"];
    const nextRefund = String(req.body?.refundStatus || "");
    if (!allowedRefund.includes(nextRefund)) return res.status(400).json({ message: "Invalid refund status." });
    order.refundStatus = nextRefund;
    if (req.body?.refundNote !== undefined) order.refundError = String(req.body.refundNote || "").trim();
    order.updatedAt = Date.now();
    await db.write("orders");
    return res.json(order);
  }
  if (action === "update_notes") {
    order.adminNotes = String(req.body?.notes || "").trim();
    order.updatedAt = Date.now();
    await db.write("orders");
    return res.json(order);
  }
  if (action === "cancel_order") {
    const reason = String(req.body?.reason || "Cancelled by admin").trim();
    order.status = "cancelled";
    order.cancelledAt = order.cancelledAt || Date.now();
    order.cancellationReason = reason;
    if (!order.refundStatus) {
      const paid = getOrderPaidAmount(order);
      order.refundStatus = paid > 0 ? "pending_manual_refund" : "completed";
    }
    order.updatedAt = Date.now();
    await db.write("orders");
    return res.json(order);
  }
  if (action === "send_balance_email") {
    await db.read("users");
    const balanceDue = Math.max(0, Number(order.total || 0) - getOrderPaidAmount(order));
    if (balanceDue <= 0) return res.status(400).json({ message: "This order has no remaining balance." });
    const prevStatus = order.status;
    if (order.status !== "packed") {
      // Temporarily render packed balance email format even if admin resends link manually
      order.status = "packed";
    }
    await notifyOrderStatus(order, req);
    order.status = prevStatus;
    return res.json({ ok: true, order });
  }
  if (action === "retry_razorpay_refund" || action === "refund_to_wallet") {
    await db.read("users");
    const user = (db.data.users || []).find(u => String(u.id) === String(order.userId));
    await processOrderRefund(order, user, action === "refund_to_wallet" ? "wallet" : "original");
    order.updatedAt = Date.now();
    await db.write(["orders", "users"]);
    await notifyOrderCancelled(order, req);
    return res.json(order);
  }
  if (action === "sync_refund") {
    if (!Array.isArray(order.refundIds) || !order.refundIds.length) {
      return res.status(400).json({ message: "No gateway refund IDs recorded on this order yet." });
    }
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      return res.status(503).json({ message: "Razorpay keys are not configured." });
    }
    try {
      const razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
      let allProcessed = true;
      let anyFailed = false;
      for (const rfId of order.refundIds) {
        const rf = await razorpay.refunds.fetch(rfId);
        if (rf?.status === "failed") anyFailed = true;
        if (rf?.status !== "processed") allProcessed = false;
      }
      if (anyFailed) order.refundStatus = "failed";
      else if (allProcessed) {
        order.refundStatus = "completed";
        order.refundCompletedAt = order.refundCompletedAt || Date.now();
      } else {
        order.refundStatus = "initiated";
      }
      order.updatedAt = Date.now();
      await db.write("orders");
      return res.json(order);
    } catch (e) {
      return res.status(502).json({ message: e?.error?.description || e?.message || "Could not sync refund status from Razorpay." });
    }
  }
  return res.status(400).json({ message: "Invalid payment action." });
});

app.post("/api/admin/test-email", adminAuth, async (req, res) => {
  try {
    const html = renderEnytmEmail({
      preheader: "ENYTM APPARELS email system test succeeded.",
      badge: "SYSTEM CHECK",
      title: "Email Delivery Active",
      subtitle: "Your ENYTM APPARELS transactional email system is connected and ready.",
      bodyHtml: `<p style="margin:0;font-size:13.5px;line-height:1.6;color:#d6cfc4;">All verification codes, order confirmations, and shipment updates will be delivered in this luxury brand format.</p>`,
      ctaLabel: "VISIT ENYTM STORE",
      ctaUrl: resolveAppUrl(req),
      appUrl: resolveAppUrl(req),
    });
    await sendEmail(req.body.to, "ENYTM Test Email", html);
    res.json({ ok: true });
  }
  catch (e) { res.status(500).json({ message: e.message }); }
});
app.post("/api/admin/test-whatsapp", adminAuth, async (req, res) => {
  try { await sendWhatsApp(req.body.phone, "ENYTM APPARELS: WhatsApp notification integration is connected."); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ message: e.message }); }
});

async function runReminderJob() {
  if (String(process.env.ENABLE_REMINDER_JOB) !== "true") return;
  const cutoff = Date.now() - 48 * 60 * 60 * 1000;
  for (const cart of db.data.carts) {
    if (!cart.items?.length || cart.updatedAt > cutoff || cart.remindedAt > cart.updatedAt) continue;
    const user = db.data.users.find(u => u.id === cart.userId);
    if (!user) continue;
    const storeUrl = (process.env.APP_URL || "https://enytm.co.in").replace(/\/+$/, "");
    const text = `Hey ${user.name}, your ENYTM APPARELS selection is still waiting for you. Complete your order at ${storeUrl}.`;
    const cartHtml = renderEnytmEmail({
      preheader: "Your curated ENYTM pieces are still waiting in your bag.",
      badge: "IN YOUR BAG",
      title: "Your ENYTM selection is waiting",
      subtitle: `Hi ${escapeHtml(user.name || "there")}, complete your look before sizes run out.`,
      bodyHtml: `<p style="margin:0;font-size:14px;line-height:1.6;color:#d6cfc4;">You left items in your ENYTM APPARELS bag. Return anytime to finish your order with complimentary shipping across India.</p>`,
      ctaLabel: "RETURN TO YOUR BAG",
      ctaUrl: storeUrl,
    });
    if (user.emailOptIn !== false) await sendEmail(user.email, "Your ENYTM selection is waiting", cartHtml).catch(() => { });
    if (user.whatsappOptIn !== false) await sendWhatsApp(user.phone, text).catch(() => { });
    cart.remindedAt = Date.now();
  }
  for (const list of db.data.wishlists) {
    if (!list.items?.length || list.updatedAt > cutoff || list.remindedAt > list.updatedAt) continue;
    const user = db.data.users.find(u => u.id === list.userId);
    if (!user) continue;
    const storeUrl = (process.env.APP_URL || "https://enytm.co.in").replace(/\/+$/, "");
    const text = `You saved something from ENYTM APPARELS. Your wishlist is still waiting at ${storeUrl}.`;
    const wishHtml = renderEnytmEmail({
      preheader: "Your saved ENYTM APPARELS pieces are ready whenever you are.",
      badge: "SAVED WISHLIST",
      title: "Your wishlist is still waiting",
      subtitle: `Hi ${escapeHtml(user.name || "there")}, revisit the pieces you loved.`,
      bodyHtml: `<p style="margin:0;font-size:14px;line-height:1.6;color:#d6cfc4;">Your saved ENYTM APPARELS favorites are waiting for you. Tap below to inspect sizing, customize, or check out.</p>`,
      ctaLabel: "VIEW WISHLIST",
      ctaUrl: storeUrl,
    });
    if (user.emailOptIn !== false) await sendEmail(user.email, "Your ENYTM wishlist is waiting", wishHtml).catch(() => { });
    if (user.whatsappOptIn !== false) await sendWhatsApp(user.phone, text).catch(() => { });
    list.remindedAt = Date.now();
  }
  await db.write();
}
if (!process.env.VERCEL) {
  cron.schedule("0 * * * *", runReminderJob);
}

const isMain = Boolean(process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url);

if (isMain && !process.env.VERCEL) {
  if (isProd) {
    app.use(express.static(path.join(ROOT, "dist")));
    app.get("*", (req, res) => res.sendFile(path.join(ROOT, "dist", "index.html")));
  }
  app.listen(PORT, () => console.log(`ENYTM server running on http://localhost:${PORT}`));
}

export default app;
