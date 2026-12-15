const { encodeMetaContext, getClientIp } = require('./_meta');
const WAYMBESP_BASE = 'https://waymbesp.com/zw-api';

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Método no permitido' });

  const clientId = process.env.WAYMBESP_CLIENT_ID;
  const clientSecret = process.env.WAYMBESP_CLIENT_SECRET;
  const accountEmail = process.env.WAYMBESP_ACCOUNT_EMAIL;

  if (!clientId || !clientSecret || !accountEmail) {
    console.error('[checkout] Missing WAYMBESP credentials');
    return res.status(500).json({ success: false, message: 'Error de configuración del servidor.' });
  }

  const { amount, name, phone, _meta } = req.body || {};

  if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {
    return res.status(400).json({ success: false, message: 'Importe no válido.' });
  }

  const amountNum = parseFloat(parseFloat(amount).toFixed(2));

  // No phone → signal frontend to show Bizum phone input form
  if (!phone || phone.replace(/\D/g, '').length < 9) {
    return res.status(200).json({ success: true, needsPhone: true, amount: amountNum });
  }

  const cleanPhone = phone.replace(/^\+?34/, '').replace(/[\s-]/g, '');

  // Validate Spanish mobile: 9 digits starting with 6 or 7
  if (!/^[67]\d{8}$/.test(cleanPhone)) {
    return res.status(200).json({ success: false, message: 'Número de móvil español inválido (6xx o 7xx, 9 dígitos).' });
  }

  const bizumPhone = '+34' + cleanPhone;

  const metaIn = (_meta && typeof _meta === 'object') ? _meta : {};
  const metaToken = encodeMetaContext({
    ph: bizumPhone,
    em: metaIn.em,
    fn: metaIn.fn,
    ln: metaIn.ln,
    name: metaIn.name || name,
    ct: metaIn.ct,
    st: metaIn.st,
    zp: metaIn.zp,
    country: metaIn.country || 'es',
    ext: metaIn.ext,
    fbp: metaIn.fbp,
    fbc: metaIn.fbc,
    ip: getClientIp(req),
    ua: req.headers['user-agent'],
    url: metaIn.url || req.headers.referer,
    amt: amountNum,
    utms: metaIn.utms && typeof metaIn.utms === 'object' ? metaIn.utms : undefined,
  });
  const callbackUrl = metaToken
    ? `https://kylerescuerworld.vercel.app/api/webhook?m=${encodeURIComponent(metaToken)}`
    : 'https://kylerescuerworld.vercel.app/api/webhook';

  console.log('[checkout] Bizum tx, amount:', amountNum, 'phone:', bizumPhone.slice(0, 5) + '***');

  try {
    const apiRes = await fetch(`${WAYMBESP_BASE}/transactions/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        account_email: accountEmail,
        method: 'bizum',
        amount: amountNum,
        payer: {
          name: name || metaIn.name || 'Donante',
          email: metaIn.em || '',
          document: '00000000T',
          phone: bizumPhone,
        },
        callbackUrl,
      }),
    });

    const rawText = await apiRes.text();
    let data = {};
    try { data = JSON.parse(rawText); } catch (_) {
      console.error('[checkout] non-JSON from waymbesp:', apiRes.status, rawText.substring(0, 300));
      return res.status(200).json({ success: false, message: 'El procesador de pago no está disponible.' });
    }

    console.log('[checkout] waymbesp response:', apiRes.status, JSON.stringify(data).substring(0, 300));

    if (!apiRes.ok || data.error || data.ok === false) {
      const msg = data.message || data.error || `Error ${apiRes.status}`;
      return res.status(200).json({ success: false, message: msg });
    }

    const transactionId = data.id || data.transaction_id || data.transactionId;
    if (!transactionId) {
      console.error('[checkout] no transaction id in response:', JSON.stringify(data));
      return res.status(200).json({ success: false, message: 'No se recibió ID de transacción.' });
    }

    return res.status(200).json({ success: true, transactionId, amount: amountNum });
  } catch (err) {
    console.error('[checkout] fetch error:', err.message || err);
    return res.status(200).json({ success: false, message: 'Error de conexión con el procesador de pago.' });
  }
};
