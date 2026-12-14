const WAYMBESP_BASE = 'https://waymbesp.com/zw-api';

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const clientId = process.env.WAYMBESP_CLIENT_ID;
  const clientSecret = process.env.WAYMBESP_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return res.status(500).json({ status: 'ERROR', message: 'Server configuration error.' });
  }

  const { id } = req.body || {};
  if (!id) return res.status(400).json({ status: 'ERROR', message: 'Missing transaction id.' });

  try {
    const apiRes = await fetch(`${WAYMBESP_BASE}/transactions/info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        checkout: { bearer_token: clientSecret, client_id: clientId },
      }),
    });

    const rawText = await apiRes.text();
    let data = {};
    try { data = JSON.parse(rawText); } catch (_) {
      console.error('[status] non-JSON response:', apiRes.status, rawText.substring(0, 200));
      return res.status(200).json({ status: 'PENDING' });
    }

    // Map waymbesp status to our status codes
    const st = (data.status || '').toUpperCase();
    if (st === 'COMPLETED' || st === 'PAID' || st === 'SUCCESS') {
      return res.status(200).json({ status: 'COMPLETED' });
    }
    if (st === 'DECLINED' || st === 'FAILED' || st === 'CANCELLED' || st === 'REJECTED') {
      return res.status(200).json({ status: 'DECLINED' });
    }

    return res.status(200).json({ status: 'PENDING', raw: st || undefined });
  } catch (err) {
    console.error('[status] error:', err.message || err);
    return res.status(200).json({ status: 'PENDING' });
  }
};
