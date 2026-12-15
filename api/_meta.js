const crypto = require('crypto');

const DEFAULT_PIXEL_ID = '1503360251760730';
const META_GRAPH_VERSION = 'v21.0';

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normEmail(value) {
  const clean = String(value || '').trim().toLowerCase();
  return clean.includes('@') && !PLACEHOLDER_EMAIL.test(clean) ? clean : '';
}

// The checkout fills in placeholders for anonymous donors. Hashing those and
// sending them to Meta makes every anonymous donor look like the same person.
const PLACEHOLDER_EMAIL = /^doadoranonimo\d*@gmail\.com$/;
const PLACEHOLDER_NAMES = new Set(['anónimo', 'anonimo', 'anônimo', 'donante', 'donante anónimo', 'donante anonimo']);

// Meta requires the fbc creation time in milliseconds; the browser fallback
// builds it in seconds, which Meta reads as a click from 1970.
function normFbc(value) {
  return String(value || '').trim().replace(/^(fb\.\d+\.)(\d{10})(\.)/, '$1$2000$3');
}

function normPhone(value) {
  let digits = String(value || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 9 && /^[6789]/.test(digits)) {
    digits = '34' + digits;
  }
  return digits.length >= 7 ? digits : '';
}

function normZip(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '');
}

function normCountry(value) {
  const clean = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  return clean.length === 2 ? clean : '';
}

function splitName(fullName, firstName, lastName) {
  const real = (v) => {
    const clean = normText(v);
    return PLACEHOLDER_NAMES.has(clean) ? '' : clean;
  };
  let fn = real(firstName);
  let ln = real(lastName);
  const full = real(fullName);
  if ((!fn || !ln) && full) {
    const parts = full.split(' ').filter(Boolean);
    if (!fn && parts.length > 0) fn = parts[0];
    if (!ln && parts.length > 1) ln = parts.slice(1).join(' ');
  }
  return { fn, ln };
}

function getClientIp(req, fallbackIp) {
  if (req && req.headers) {
    const xff = req.headers['x-forwarded-for'] || req.headers['x-real-ip'];
    if (xff) {
      const first = String(xff).split(',')[0].trim();
      if (first) return first;
    }
    if (req.socket && req.socket.remoteAddress) {
      return String(req.socket.remoteAddress);
    }
  }
  return fallbackIp || undefined;
}

function buildUserData(input = {}, req) {
  const out = {};

  const email = normEmail(input.em || input.email);
  if (email) out.em = [sha256(email)];

  const phone = normPhone(input.ph || input.phone);
  if (phone) out.ph = [sha256(phone)];

  const { fn, ln } = splitName(input.name, input.fn || input.first_name, input.ln || input.last_name);
  if (fn) out.fn = [sha256(fn)];
  if (ln) out.ln = [sha256(ln)];

  const city = normText(input.ct || input.city);
  if (city) out.ct = [sha256(city)];

  const state = normText(input.st || input.state || input.region);
  if (state) out.st = [sha256(state)];

  const zip = normZip(input.zp || input.zip || input.postal_code);
  if (zip) out.zp = [sha256(zip)];

  const country = normCountry(input.country || input.country_code) || (phone && phone.startsWith('34') ? 'es' : '');
  if (country) out.country = [sha256(country)];

  const extId = String(input.external_id || input.lead_id || '').trim();
  if (extId) out.external_id = [sha256(extId)];

  if (input.fbp) out.fbp = String(input.fbp).trim();
  const fbc = normFbc(input.fbc);
  if (fbc) out.fbc = fbc;

  const ip = getClientIp(req, input.client_ip_address);
  if (ip) out.client_ip_address = ip;

  const ua = (req && req.headers && req.headers['user-agent']) || input.client_user_agent || input.user_agent;
  if (ua) out.client_user_agent = String(ua);

  return out;
}

function sanitizeCustomData(customData = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(customData || {})) {
    if (v === undefined || v === null || v === '') continue;
    clean[k] = v;
  }
  if (clean.value !== undefined) {
    const num = Number(clean.value);
    if (Number.isFinite(num)) {
      clean.value = Number(num.toFixed(2));
    } else {
      delete clean.value;
    }
  }
  if (clean.currency) {
    clean.currency = String(clean.currency).toUpperCase().slice(0, 3);
  }
  return clean;
}

async function sendMetaCapiEvent({
  eventName,
  eventId,
  eventTime,
  eventSourceUrl,
  actionSource = 'website',
  userData = {},
  customData = {},
  testEventCode,
  req,
}) {
  const pixelId = process.env.META_PIXEL_ID || DEFAULT_PIXEL_ID;
  const token = process.env.META_CAPI_TOKEN;

  if (!token) {
    console.warn('[meta-capi] META_CAPI_TOKEN not configured; skipping', eventName);
    return { ok: false, skipped: true, reason: 'missing_token' };
  }

  if (!eventName) {
    return { ok: false, skipped: true, reason: 'missing_event_name' };
  }

  const ts = Number(eventTime);
  const resolvedTime = Number.isFinite(ts) && ts > 0 ? Math.floor(ts) : Math.floor(Date.now() / 1000);

  const eventPayload = {
    event_name: String(eventName),
    event_time: resolvedTime,
    action_source: actionSource,
    user_data: buildUserData(userData, req),
  };

  if (eventId) eventPayload.event_id = String(eventId);
  if (eventSourceUrl) eventPayload.event_source_url = String(eventSourceUrl);

  const cleanCustom = sanitizeCustomData(customData);
  if (Object.keys(cleanCustom).length > 0) {
    eventPayload.custom_data = cleanCustom;
  }

  const body = { data: [eventPayload] };
  const resolvedTestCode = testEventCode || process.env.META_TEST_EVENT_CODE;
  if (resolvedTestCode) {
    body.test_event_code = String(resolvedTestCode);
  }

  const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(token)}`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error('[meta-capi] Graph API error:', response.status, JSON.stringify(result));
    }
    return { ok: response.ok, status: response.status, result };
  } catch (err) {
    console.error('[meta-capi] Network error:', err.message);
    return { ok: false, error: err.message };
  }
}

function encodeMetaContext(ctx = {}) {
  try {
    const clean = {};
    for (const [k, v] of Object.entries(ctx)) {
      if (v !== undefined && v !== null && v !== '') clean[k] = v;
    }
    if (clean.ua) clean.ua = String(clean.ua).slice(0, 220);
    if (clean.url) clean.url = String(clean.url).slice(0, 300);
    return Buffer.from(JSON.stringify(clean), 'utf8').toString('base64url');
  } catch {
    return '';
  }
}

function decodeMetaContext(token) {
  try {
    if (!token) return {};
    const json = Buffer.from(String(token), 'base64url').toString('utf8');
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

module.exports = {
  DEFAULT_PIXEL_ID,
  sendMetaCapiEvent,
  buildUserData,
  normPhone,
  getClientIp,
  encodeMetaContext,
  decodeMetaContext,
};
