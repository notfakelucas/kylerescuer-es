const WAYMBESP_BASE = 'https://waymbesp.com/api';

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
    return res.status(200).json({ success: false, message: 'Número de móvil español inválido (6xx o 7xx, 9 dígitos).' });
  }

  const externalId = 'kyle-es-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);

  const body = {
    amount: amountNum,
    currency: 'EUR',
    external_id: externalId,
    description: 'Donación Kyle Rescuer',
    name: name || 'Donante',
    phone: cleanPhone,
    webhook_url: 'https://kylerescuerworld.vercel.app/api/webhook',
  };

  console.log('[checkout] Bizum tx, amount:', amountNum, 'phone:', cleanPhone.slice(0, 3) + '***', 'externalId:', externalId);

  try {
    const apiRes = await fetch(`${WAYMBESP_BASE}/cashin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-Client-Id': clientId,
        'X-Client-Secret': clientSecret,
      },
      body: JSON.stringify(body),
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

    const transactionId = data.id || data.transaction_id || data.transactionId || data.external_id || externalId;

    return res.status(200).json({
      success: true,
      transactionId,
      amount: amountNum,
    });
  } catch (err) {
    console.error('[checkout] fetch error:', err.message || err);
    return res.status(200).json({ success: false, message: 'Error de conexión con el procesador de pago.' });
  }
};
