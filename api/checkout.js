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
    currency: 'USD',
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

    const data = await apiRes.json();

    if (!apiRes.ok || data.ok === false) {
      const msg = data.message || data.error_code || 'Failed to process payment.';
      console.error('[checkout] waymbesp error:', apiRes.status, JSON.stringify(data));
      return res.status(200).json({ success: false, message: msg });
    }

    const clabe = data.clabe || '';
    const reference = data.reference || data.request_number || '';
    const bankName = data.bank_name || 'STP';
    const beneficiary = data.beneficiary || 'Kyle Rescuer';
    const finalAmount = data.amount || parseFloat(amount);

    const params = new URLSearchParams({
      clabe,
      reference,
      bank: bankName,
      beneficiary,
      amount: String(finalAmount),
    });
    const redirectUrl = `${origin}/thank-you/?${params.toString()}`;

    return res.status(200).json({
      success: true,
      url: redirectUrl,
      redirectUrl,
      clabe,
      reference,
      bank_name: bankName,
      beneficiary,
      amount: finalAmount,
      transactionId: data.transaction_id,
    });
  } catch (err) {
    console.error('[checkout] fetch error:', err);
    return res.status(500).json({ success: false, message: 'Communication error with payment processor.' });
  }
};
