const User = require('../models/User');
const EventSelection = require('../models/EventSelection');
const { findEvents, findEventById, withEventSnapshot } = require('../models/eventStore');
const { areAcceptedFriends } = require('./friendshipAccess');
const { withActiveAccountWrite } = require('./activeAccountWrite');
const { writeEventSelection } = require('./eventSelectionService');
const { eventItems } = require('./eventService');
const { ServiceError } = require('./serviceError');

function identity(auth, friendId) {
  const userId = String(auth?.userId || '').toLowerCase();
  if (!/^[a-f0-9]{24}$/.test(userId)) throw new ServiceError(401, 'Please log in again.');
  if (typeof friendId !== 'string' || !/^[a-f0-9]{24}$/i.test(friendId)) {
    throw new ServiceError(400, 'Choose a valid friend.');
  }
  const targetId = friendId.toLowerCase();
  if (targetId === userId) throw new ServiceError(400, 'Choose a friend to copy a schedule.');
  return { userId, friendId: targetId };
}

function calendarDate(value, required = false) {
  if (value === undefined && !required) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) {
    throw new ServiceError(400, 'Choose a valid calendar date.', { errors: { date: 'Choose a valid date.' } });
  }
  const instant = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(instant.getTime()) || instant.toISOString().slice(0, 10) !== value) {
    throw new ServiceError(400, 'Choose a valid calendar date.', { errors: { date: 'Choose a valid date.' } });
  }
  return value;
}

function dateInput(input, required = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => key !== 'date')) {
    throw new ServiceError(400, 'Submit only the selected calendar date.');
  }
  return calendarDate(input.date, required);
}

// Group by the venue's start day, matching toEventItem's displayed date. UTC
// slicing would put some evening events on a different calendar day.
function eventDay(event) {
  const start = new Date(event.startsAt || NaN);
  if (!Number.isFinite(start.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      year: 'numeric', month: '2-digit', day: '2-digit', timeZone: event.timeZone || 'UTC',
    }).formatToParts(start);
    const part = type => parts.find(value => value.type === type)?.value || '';
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch { return null; }
}

async function requireScheduleAccess(userId, friendId, session) {
  if (!(await User.exists({ _id: userId, deletedAt: null }).session(session ?? null))) {
    throw new ServiceError(401, 'Please log in again.');
  }
  if (!(await User.exists({ _id: friendId, deletedAt: null }).session(session ?? null))) {
    throw new ServiceError(404, 'This account is unavailable.');
  }
  if (!(await areAcceptedFriends(userId, friendId, { session }))) {
    throw new ServiceError(403, 'Only friends can view or copy this schedule.');
  }
}

function available(event, now) {
  const start = new Date(event?.startsAt || NaN).getTime();
  const end = new Date(event?.endsAt || NaN).getTime();
  return Boolean(event && event.storage === 'current' && event.hostId &&
    !['cancelled', 'archived', 'draft'].includes(event.status) &&
    Number.isFinite(start) && Number.isFinite(end) && start < end && end > now.getTime());
}

// Read the friend's actual registrations rather than the mobile discovery page.
// Snapshot reads cannot miss events while the lifecycle worker relocates them.
async function scheduleRows(userId, friendId, session) {
  await requireScheduleAccess(userId, friendId, session);
  const selections = await EventSelection.find({ userId: friendId, attending: true })
    .select('eventId').session(session).lean();
  if (!selections.length) return [];
  const now = new Date();
  const events = await findEvents({
    _id: { $in: selections.map(selection => selection.eventId) },
    status: { $nin: ['cancelled', 'archived', 'draft'] },
    startsAt: { $type: 'date' }, endsAt: { $type: 'date', $gt: now },
    $expr: { $lt: ['$startsAt', '$endsAt'] },
  }, { session, populate: {
    path: 'hostId', select: 'firstName lastName username', match: { deletedAt: null }, options: { session },
  } });
  return events.filter(event => available(event, now) && eventDay(event))
    .sort((left, right) => new Date(left.startsAt) - new Date(right.startsAt) || String(left._id).localeCompare(String(right._id)));
}

async function getFriendSchedule(auth, friendId, input, baseUrl) {
  const ids = identity(auth, friendId);
  const requestedDate = dateInput(input ?? {});
  return withEventSnapshot(undefined, async session => {
    const rows = await scheduleRows(ids.userId, ids.friendId, session);
    const dates = [...new Set(rows.map(eventDay))].sort();
    const date = requestedDate || dates[0] || null;
    const chosen = date ? rows.filter(event => eventDay(event) === date) : [];
    return { dates, date, events: await eventItems(chosen, baseUrl, session, ids.userId) };
  });
}

async function copyFriendSchedule(auth, friendId, input) {
  const ids = identity(auth, friendId);
  const date = dateInput(input, true);
  const candidates = await withEventSnapshot(undefined, async session =>
    (await scheduleRows(ids.userId, ids.friendId, session)).filter(event => eventDay(event) === date));
  const result = { addedEventIds: [], skipped: [] };
  if (!candidates.length) return result;
  await EventSelection.init();

  // Each registration commits independently, so one closing event cannot prevent
  // the rest of the day from being copied. The normal writer owns tickets and
  // notification facts; no check-in, rating, or friend's interest is transferred.
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const eventId = String(candidate._id);
    const hostId = String(candidate.hostId._id ?? candidate.hostId);
    try {
      const reason = await withActiveAccountWrite(auth, [ids.friendId, hostId], async session => {
        await requireScheduleAccess(ids.userId, ids.friendId, session);
        const friendChoice = await EventSelection.findOne({ userId: ids.friendId, eventId, attending: true }).session(session).lean();
        if (!friendChoice) return 'no_longer_attending';
        const ownChoice = await EventSelection.findOne({ userId: ids.userId, eventId }).session(session).lean();
        if (ownChoice?.attending) return 'already_attending';
        const event = await findEventById(eventId, { session });
        const now = new Date();
        if (!available(event, now) || eventDay(event) !== date || String(event.hostId) !== hostId) return 'unavailable';
        const closesAt = new Date(event.registrationClosesAt || event.endsAt).getTime();
        if (!Number.isFinite(closesAt) || closesAt <= now.getTime()) return 'registration_closed';
        await writeEventSelection(ids.userId, event, { attending: true }, session, { now });
        return null;
      });
      if (reason) result.skipped.push({ eventId, reason });
      else result.addedEventIds.push(eventId);
    } catch (error) {
      let accessError = null;
      if (error instanceof ServiceError && [401, 403, 404].includes(error.status)) {
        // A closed host is an unavailable event. Loss of friendship/account access
        // stops the operation, rather than exposing or registering any more events.
        try { await requireScheduleAccess(ids.userId, ids.friendId); }
        catch (reason) { accessError = reason; }
        if (error.status === 401) accessError = error;
        if (accessError) {
          if (!result.addedEventIds.length) throw accessError;
          result.skipped.push(...candidates.slice(index).map(event => ({ eventId: String(event._id), reason: 'unavailable' })));
          return result;
        }
        result.skipped.push({ eventId, reason: 'unavailable' });
      } else if (error instanceof ServiceError && error.status === 409) {
        result.skipped.push({ eventId, reason: 'unavailable' });
      } else {
        // Preserve truthful progress if a later unexpected failure occurs after
        // earlier registrations committed. Controllers expose only these IDs.
        error.copyProgress = result;
        throw error;
      }
    }
  }
  return result;
}

module.exports = { getFriendSchedule, copyFriendSchedule };
