const { sendMetaCapiEvent, decodeMetaContext } = require('./_meta');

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

    let mToken = req.query && req.query.m;
    if (!mToken && req.url && req.url.includes('?')) {
      try {
        mToken = new URL(req.url, 'https://kylerescuerworld.vercel.app').searchParams.get('m');
      } catch (_) {}
    }
    const ctx = decodeMetaContext(mToken);

    console.log('[webhook] waymbesp event:', status || 'unknown', txId || 'no-id', 'hasCtx:', Object.keys(ctx).length > 0);

    if (PAID_STATUSES.has(status) && txId) {
      const amountNum = Number(data.amount ?? data.value ?? raw.amount ?? ctx.amt ?? 0);
      const payer = data.payer || data.customer || raw.payer || raw.customer || {};
      const capiRes = await sendMetaCapiEvent({
        eventName: 'Purchase',
        eventId: 'purchase_' + txId,
        eventSourceUrl: ctx.url || 'https://kylerescuerworld.vercel.app',
        userData: {
          ph: payer.phone || data.phone || raw.phone || ctx.ph,
          em: payer.email || data.email || raw.email || ctx.em,
          fn: ctx.fn,
          ln: ctx.ln,
          name: (payer.name && payer.name !== 'Donante' ? payer.name : '') || data.name || raw.name || ctx.name,
          ct: ctx.ct,
          st: ctx.st,
          zp: ctx.zp,
          country: ctx.country || 'es',
          external_id: ctx.ext,
          fbp: ctx.fbp,
          fbc: ctx.fbc,
          client_ip_address: ctx.ip,
          client_user_agent: ctx.ua,
        },
        customData: {
          value: Number.isFinite(amountNum) && amountNum > 0 ? amountNum : undefined,
          currency: String(data.currency || raw.currency || 'EUR').toUpperCase(),
          content_name: 'donacion_kyle',
          content_category: 'bizum',
          content_type: 'donation',
          num_items: 1,
          order_id: txId,
          ...(ctx.utms && typeof ctx.utms === 'object' ? ctx.utms : {}),
        },
      });
      console.log('[webhook] meta-capi Purchase:', txId, 'fbc:', Boolean(ctx.fbc), 'fbp:', Boolean(ctx.fbp), JSON.stringify(capiRes));
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[webhook] error:', err);
    return res.status(200).json({ received: true });
  }
};
