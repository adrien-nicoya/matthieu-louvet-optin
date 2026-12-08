// Reçoit le formulaire et le relaie au webhook Make (URL jamais exposée côté navigateur).
const WEBHOOK = process.env.MAKE_WEBHOOK_URL || 'https://hook.eu1.make.com/h21ft50tj9i8641xdb4yoid696p7vp4k';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });

  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const prenom = String(b.prenom || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const tel = String(b.tel || '').trim();
  if (!prenom || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !tel) {
    return res.status(400).json({ ok: false, error: 'invalid' });
  }

  const payload = {
    ...b,
    prenom, email, tel,
    submitted_at: new Date().toISOString(),
    ip: (req.headers['x-forwarded-for'] || '').split(',')[0].trim(),
    user_agent: req.headers['user-agent'] || '',
    referer: req.headers['referer'] || '',
    country: req.headers['x-vercel-ip-country'] || '',
  };

  // Événement serveur PostHog (non bloqué par les adblockers) : relie l'email à l'ad Meta (utm_content = ad.id).
  const ph = capturePostHog(payload).catch(e => console.error('PostHog', e));

  try {
    const r = await fetch(WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!r.ok) throw new Error('Make ' + r.status);
    await ph;
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    await ph;
    return res.status(502).json({ ok: false });
  }
}

// ---------- PostHog (capture côté serveur) ----------
const PH_HOST = process.env.POSTHOG_HOST || 'https://eu.i.posthog.com';
const PH_KEY = process.env.POSTHOG_PROJECT_KEY || 'phc_BxUGtgfbp9335KbqKZAKiRe35gsaDbY5vyymyMz8fENZ';

// 06 12 34 56 78 / 0033… / +33 6… → +33612345678 (numéros FR ; les autres sont gardés tels quels, chiffres seuls)
function normPhone(t) {
  let d = String(t || '').replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (/^0\d{9}$/.test(d)) d = '+33' + d.slice(1);
  if (/^\d{11,15}$/.test(d)) d = '+' + d;
  return d;
}

async function capturePostHog(p) {
  const utm = {};
  for (const [k, v] of Object.entries(p)) {
    const kl = k.toLowerCase();
    if (v && (kl.startsWith('utm_') || kl === 'fbclid')) utm[kl] = String(v);
  }
  const phone = normPhone(p.tel);
  const ad_id = /^\d{10,}$/.test(utm.utm_content || '') ? utm.utm_content : null; // {{ad.id}} Meta = numérique
  const initial = {};
  for (const [k, v] of Object.entries(utm)) initial['initial_' + k] = v;
  const body = {
    api_key: PH_KEY,
    event: 'optin_serveur',
    distinct_id: p.email,
    timestamp: p.submitted_at,
    properties: {
      ...utm,
      ad_id,
      email: p.email,
      phone,
      variant: p.variant || null,
      page_url: p.page_url || null,
      client: 'sinvestir',
      $set: { email: p.email, phone, prenom: p.prenom, last_ad_id: ad_id },
      $set_once: { ...initial, initial_ad_id: ad_id, first_optin_at: p.submitted_at },
    },
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const r = await fetch(PH_HOST + '/i/v0/e/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
  } finally {
    clearTimeout(timer);
  }
}
