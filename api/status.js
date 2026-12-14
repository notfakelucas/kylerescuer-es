const WAYMBESP_BASE = 'https://waymbesp.com/api';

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
    const apiRes = await fetch(`${WAYMBESP_BASE}/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-Client-Id': clientId,
        'X-Client-Secret': clientSecret,
      },
      body: JSON.stringify({ id }),
    });

    const rawText = await apiRes.text();
    console.log('[status] waymbesp response:', apiRes.status, rawText.substring(0, 300));
    let data = {};
    try { data = JSON.parse(rawText); } catch (_) {
      return res.status(200).json({ status: 'PENDING' });
    }

    const st = (data.status || data.state || '').toUpperCase();
    if (st === 'COMPLETED' || st === 'PAID' || st === 'SUCCESS' || st === 'ACCEPTED') {
      return res.status(200).json({ status: 'COMPLETED' });
    }
    if (st === 'DECLINED' || st === 'FAILED' || st === 'CANCELLED' || st === 'REJECTED' || st === 'ERROR') {
      return res.status(200).json({ status: 'DECLINED' });
    }

    return res.status(200).json({ status: 'PENDING' });
  } catch (err) {
    console.error('[status] error:', err.message || err);
    return res.status(200).json({ status: 'PENDING' });
  }
};
