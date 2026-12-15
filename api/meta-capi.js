const { sendMetaCapiEvent } = require('./_meta');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const {
      event_name,
      event_id,
      event_time,
      event_source_url,
      user_data,
      custom_data,
      test_event_code,
    } = body;

    if (!event_name) {
      return res.status(400).json({ ok: false, error: 'event_name is required' });
    }

    const result = await sendMetaCapiEvent({
      eventName: event_name,
      eventId: event_id,
      eventTime: event_time,
      eventSourceUrl: event_source_url || req.headers.referer || 'https://kylerescuerworld.vercel.app',
      userData: user_data || {},
      customData: custom_data || {},
      testEventCode: test_event_code,
      req,
    });

    return res.status(200).json(result);
  } catch (err) {
    console.error('[api/meta-capi] Error:', err.message);
    return res.status(200).json({ ok: false, error: err.message });
  }
};
