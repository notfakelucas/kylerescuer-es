const { sendMetaCapiEvent } = require('./_meta');

const PAID_STATUSES = new Set(['COMPLETED', 'PAID', 'SUCCESS', 'ACCEPTED', 'APPROVED']);

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method === 'GET') {
    return res.status(200).json({ status: 'active', gateway: 'waymbesp' });
  }

  try {
    const raw = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const data = raw.data && typeof raw.data === 'object' ? raw.data : raw;
    const status = String(data.status || raw.status || raw.type || '').toUpperCase();
    const txId = String(
      data.transactionId || data.transaction_id || data.id || raw.transactionId || raw.id || ''
    ).trim();

    console.log('[webhook] waymbesp event:', status || 'unknown', txId || 'no-id');

    if (PAID_STATUSES.has(status) && txId) {
      const amountNum = Number(data.amount ?? data.value ?? raw.amount ?? 0);
      const payer = data.payer || data.customer || raw.payer || raw.customer || {};
      await sendMetaCapiEvent({
        eventName: 'Purchase',
        eventId: 'purchase_' + txId,
        eventSourceUrl: 'https://kylerescuerworld.vercel.app',
        userData: {
          ph: payer.phone || data.phone || raw.phone,
          em: payer.email || data.email || raw.email,
          name: payer.name || data.name || raw.name,
          country: 'es',
        },
        customData: {
          value: Number.isFinite(amountNum) && amountNum > 0 ? amountNum : undefined,
          currency: String(data.currency || raw.currency || 'EUR').toUpperCase(),
          content_name: 'donacion_kyle',
          content_category: 'bizum',
          content_type: 'donation',
          num_items: 1,
          order_id: txId,
        },
        req,
      });
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[webhook] error:', err);
    return res.status(200).json({ received: true });
  }
};
