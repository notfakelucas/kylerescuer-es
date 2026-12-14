module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method === 'GET') {
    return res.status(200).json({ status: 'active', gateway: 'waymbesp' });
  }

  try {
    const event = req.body;
    console.log('[webhook] waymbesp event:', event?.type || event?.status || event?.id);
    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[webhook] error:', err);
    return res.status(200).json({ received: true });
  }
};
