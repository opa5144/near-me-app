const { reuseEventDraft } = require('../services/eventDraftService');
const { getAuthContext, apiBaseUrl, sendServiceError } = require('./controllerUtils');

// HTTP handling stays here; ownership, copying and transactions belong to the service.
async function reuseDraft(req, res) {
  res.set('Cache-Control', 'private, no-store');
  res.vary('Authorization');
  try {
    const event = await reuseEventDraft(getAuthContext(req), req.params.id, req.body, apiBaseUrl(req));
    return res.status(201).json({ event });
  } catch (error) {
    if (sendServiceError(res, error)) return;
    console.error('Event reuse failed:', error.name);
    return res.status(500).json({ message: 'Unable to create a draft copy. Please try again.' });
  }
}

module.exports = { reuseDraft };
