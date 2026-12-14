const WAYMBESP_BASE = 'https://waymbesp.com/zw-api';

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

  const cleanPhone = phone.replace(/^\+?34/, '').replace(/\s/g, '').replace(/-/g, '');

  const body = {
    method: 'bizum',
    amount: amountNum,
    payer: {
      email: email || '',
      name: name || 'Donor',
      document: '000000000',
      phone: cleanPhone,
    },
    paymentDescription: 'Donación Kyle Rescuer',
    referrer: 'https://kylerescuerworld.vercel.app',
    checkout: {
      bearer_token: clientSecret,
      client_id: clientId,
    },
  };

  try {
    const apiRes = await fetch(`${WAYMBESP_BASE}/transactions/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const rawText = await apiRes.text();
    let data = {};
    try { data = JSON.parse(rawText); } catch (_) {
      console.error('[checkout] waymbesp non-JSON:', apiRes.status, rawText.substring(0, 300));
      return res.status(200).json({ success: false, message: 'El procesador de pago no está disponible. Inténtalo más tarde.' });
    }

    if (!apiRes.ok || data.error) {
      const msg = data.message || data.error || `Error ${apiRes.status}`;
      console.error('[checkout] waymbesp error:', apiRes.status, JSON.stringify(data));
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
