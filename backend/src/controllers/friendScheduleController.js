const friendScheduleService = require('../services/friendScheduleService');
const { getAuthContext, apiBaseUrl, sendServiceError } = require('./controllerUtils');

function sendError(res, error, fallback) {
  if (error.copyProgress?.addedEventIds?.length) {
    console.error('Friend schedule copy interrupted:', error.name);
    return res.status(500).json({
      message: 'Some events were added before copying stopped. Refresh your attending events and try again.',
      ...error.copyProgress,
    });
  }
  if (sendServiceError(res, error)) return;
  console.error('Friend schedule request failed:', error.name);
  return res.status(500).json({ message: fallback });
}

async function getSchedule(req, res) {
  res.set('Cache-Control', 'no-store');
  try {
    return res.json(await friendScheduleService.getFriendSchedule(
      getAuthContext(req), req.params.friendId, req.query, apiBaseUrl(req)));
  } catch (error) { return sendError(res, error, 'Unable to load this friend\'s schedule.'); }
}

async function copySchedule(req, res) {
  res.set('Cache-Control', 'no-store');
  try {
    return res.json(await friendScheduleService.copyFriendSchedule(getAuthContext(req), req.params.friendId, req.body));
  } catch (error) { return sendError(res, error, 'Unable to copy this friend\'s schedule.'); }
}

module.exports = { getSchedule, copySchedule };
