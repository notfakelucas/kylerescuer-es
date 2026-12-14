const WAYMBESP_BASE = 'https://waymbesp.com/zw-api';

// Cache checkout config to avoid loading on every request
let _checkoutCache = null;
let _checkoutCacheTime = 0;

async function getCheckoutConfig(username) {
  const now = Date.now();
  if (_checkoutCache && now - _checkoutCacheTime < 300000) return _checkoutCache;

  const res = await fetch(`${WAYMBESP_BASE}/info`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ params: 'checkout', username }),
  });

  if (!res.ok) {
    console.error('[checkout] /info failed:', res.status);
    return null;
  }

  const data = await res.json();
  if (!data || data.error) return null;

  _checkoutCache = data;
  _checkoutCacheTime = now;
  console.log('[checkout] loaded config for', username, '— bearer_token:', data.bearer_token ? 'present' : 'missing');
  return data;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });

  const clientId = process.env.WAYMBESP_CLIENT_ID;
  const clientSecret = process.env.WAYMBESP_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    console.error('[checkout] Missing WAYMBESP credentials');
    return res.status(500).json({ success: false, message: 'Error de configuración del servidor.' });
  }

  const { amount, name, email, phone } = req.body || {};

  if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {
    return res.status(400).json({ success: false, message: 'Monto inválido.' });
  }

  const amountNum = parseFloat(parseFloat(amount).toFixed(2));

  // No phone → signal frontend to show Bizum phone input form
  if (!phone || phone.replace(/\D/g, '').length < 9) {
    return res.status(200).json({ success: true, needsPhone: true, amount: amountNum });
  }

  const cleanPhone = phone.replace(/^\+?34/, '').replace(/[\s-]/g, '');

  // Validate Spanish mobile: 9 digits starting with 6 or 7
  if (!/^[67]\d{8}$/.test(cleanPhone)) {
    return res.status(200).json({ success: false, message: 'Introduce un número de móvil español válido (6xx o 7xx, 9 dígitos).' });
  }

  // Load full checkout config from waymbesp (public endpoint, required for transactions/create)
  // Username is the waymbesp account username (env var WAYMBESP_USERNAME, default: "lklarp")
  const username = process.env.WAYMBESP_USERNAME || clientId.split('_')[0] || 'lklarp';
  const checkoutConfig = await getCheckoutConfig(username);

  // If we couldn't load checkout config, fall back to minimal checkout object
  const checkoutObj = checkoutConfig || { bearer_token: clientSecret, client_id: clientId };

  const body = {
    method: 'bizum',
    amount: amountNum,
    username,
    payer: {
      email: email || '',
      name: name || 'Cliente',
      document: '00000000T',
      phone: cleanPhone,
    },
    paymentDescription: 'Donación Kyle Rescuer',
    referrer: 'https://kylerescuerworld.vercel.app',
    checkout: checkoutObj,
  };

  console.log('[checkout] creating Bizum tx, amount:', amountNum, 'phone:', cleanPhone.slice(0,3)+'***', 'checkout_keys:', Object.keys(checkoutObj).join(','));

  try {
    const apiRes = await fetch(`${WAYMBESP_BASE}/transactions/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(checkoutObj.bearer_token ? { 'Authorization': `Bearer ${checkoutObj.bearer_token}` } : {}),
      },
      body: JSON.stringify(body),
    });

    const rawText = await apiRes.text();
    let data = {};
    try { data = JSON.parse(rawText); } catch (_) {
      console.error('[checkout] waymbesp non-JSON:', apiRes.status, rawText.substring(0, 300));
      return res.status(200).json({ success: false, message: 'El procesador de pago no está disponible. Inténtalo más tarde.' });
    }

    console.log('[checkout] waymbesp response:', apiRes.status, JSON.stringify(data).substring(0, 200));

    if (!apiRes.ok || data.error) {
      const msg = data.message || data.error || `Error ${apiRes.status}`;
      return res.status(200).json({ success: false, message: msg });
    }

    return res.status(200).json({
      success: true,
      transactionId: data.id || data.transaction_id || data.transactionId,
      amount: amountNum,
    });
  } catch (err) {
    console.error('[checkout] fetch error:', err.message || err);
    return res.status(200).json({ success: false, message: 'Error de conexión con el procesador de pago.' });
  }
};
