const WAYMBESP_BASE = 'https://waymbesp.com/zw-api';

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const clientId = process.env.WAYMBESP_CLIENT_ID;
  const clientSecret = process.env.WAYMBESP_CLIENT_SECRET;
  const accountEmail = process.env.WAYMBESP_ACCOUNT_EMAIL;

  if (!clientId || !clientSecret || !accountEmail) {
    return res.status(500).json({ status: 'ERROR', message: 'Error de configuración del servidor.' });
  }

  const { id } = req.body || {};
  if (!id) return res.status(400).json({ status: 'ERROR', message: 'Falta el ID de transacción.' });

  try {
    const apiRes = await fetch(`${WAYMBESP_BASE}/transactions/info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        account_email: accountEmail,
        id,
      }),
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
