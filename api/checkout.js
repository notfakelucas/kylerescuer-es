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
    return res.status(500).json({ success: false, message: 'Server configuration error.' });
  }

  const { amount, name, email, phone, monthly = false } = req.body || {};

  if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid donation amount.' });
  }

  const externalId = `kyle-es-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const origin = req.headers['origin'] ||
    (req.headers['referer'] ? new URL(req.headers['referer']).origin : 'https://donate.kylerescuer.org');

  const body = {
    amount: parseFloat(parseFloat(amount).toFixed(2)),
    currency: 'MXN',
    external_id: externalId,
    description: monthly ? 'Kyle Rescuer - Monthly Donation' : 'Kyle Rescuer Donation',
    name: name || 'Donor',
    webhook_url: `${origin}/api/webhook`,
  };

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
      console.error('[checkout] waymbesp non-JSON response:', apiRes.status, rawText.substring(0, 500));
      return res.status(200).json({ success: false, message: 'El procesador de pago no está disponible en este momento. Por favor, inténtalo más tarde.' });
    }

    if (!apiRes.ok || data.ok === false || data.success === false) {
      const msg = data.message || data.error || data.error_code || `API error ${apiRes.status}`;
      console.error('[checkout] waymbesp error:', apiRes.status, JSON.stringify(data));
      return res.status(200).json({ success: false, message: msg });
    }

    return res.status(200).json({
      success: true,
      clabe: data.clabe,
      reference: data.reference || data.request_number,
      bank_name: data.bank_name || 'STP',
      beneficiary: data.beneficiary || 'Kyle Rescuer',
      amount: data.amount || parseFloat(amount),
      transactionId: data.transaction_id,
    });
  } catch (err) {
    console.error('[checkout] fetch error:', err.message || err);
    const msg = err.message && err.message.includes('fetch') ? 'No se pudo conectar con el procesador de pago.' : (err.message || 'Error de conexión.');
    return res.status(200).json({ success: false, message: msg });
  }
};
