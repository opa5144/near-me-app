const discovery = require('../services/eventDiscoveryService');
const { apiBaseUrl, getAuthContext, sendServiceError } = require('./controllerUtils');

function readAction(read) {
  return async (req, res) => {
    try {
      const result = await read(req);
      res.set('Cache-Control', 'private, no-store');
      res.vary('Authorization');
      return res.json(result);
    } catch (error) {
      if (sendServiceError(res, error)) return;
      console.error('Event discovery failed:', error.name);
      return res.status(500).json({ message: 'Unable to load events. Please try again.' });
    }
  };
}

// HTTP objects stop here. Discovery services receive only filters and verified IDs.
module.exports = {
  searchEvents: readAction(req => discovery.searchEvents(req.query, apiBaseUrl(req), req.userId)),
  selectedUpcomingEvents: readAction(req => discovery.selectedUpcomingEvents(getAuthContext(req), apiBaseUrl(req))),
  lookupEvents: readAction(req => discovery.lookupEvents(req.query, apiBaseUrl(req), req.userId)),
  surpriseEvents: readAction(req => discovery.surpriseEvents(apiBaseUrl(req), req.userId, req.query)),
};
