const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const Event = require('../models/Event');
const EventSelection = require('../models/EventSelection');
const User = require('../models/User');
const { EVENT_CATEGORIES } = require('../constants/eventCategories');
const { withEventSnapshot } = require('../models/eventStore');
const { eventItems } = require('./eventService');
const { ServiceError } = require('./serviceError');

const DEFAULT_LIMIT = 12;
const MAX_LOOKUP_IDS = 100;
const CURSOR_VERSION = 1;
const idPattern = /^[a-f0-9]{24}$/i;

function inputError(message, field) {
  return new ServiceError(400, message, field ? { errors: { [field]: message } } : {});
}

function scalar(value, field) {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw inputError('Submit one value for ' + field + '.', field);
  return value.trim();
}

function objectId(value, required = false) {
  if (value == null && !required) return null;
  const id = String(value);
  if (!idPattern.test(id)) throw new ServiceError(401, 'Please log in again.');
  return new mongoose.Types.ObjectId(id);
}

function parseSearch(input = {}, viewerId) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['q', 'categories', 'hideMine', 'maxPrice', 'limit', 'cursor'].includes(key))) {
    throw inputError('Submit supported event search filters.');
  }
  const q = scalar(input.q, 'q');
  if (q.length > 200) throw inputError('Use 200 characters or fewer to search.', 'q');
  const categoryText = scalar(input.categories, 'categories');
  if (categoryText.length > 200) throw inputError('Choose supported event categories.', 'categories');
  const categories = categoryText ? [...new Set(categoryText.split(',').map(category => category.trim()))].sort() : [];
  if (categories.some(category => !EVENT_CATEGORIES.includes(category))) {
    throw inputError('Choose supported event categories.', 'categories');
  }
  const hideText = scalar(input.hideMine, 'hideMine');
  if (hideText && !['true', 'false'].includes(hideText)) throw inputError('Choose whether to hide your events.', 'hideMine');
  const viewer = objectId(viewerId);
  const hideMine = hideText === 'true';
  if (hideMine && !viewer) throw new ServiceError(401, 'Sign in to hide your own events.');
  const priceText = scalar(input.maxPrice, 'maxPrice');
  let maxPrice = null;
  if (priceText) {
    const amount = Number(priceText);
    if (priceText.length > 20 || !/^\d+(?:\.\d{1,2})?$/.test(priceText) ||
        !Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))) {
      throw inputError('Enter a maximum price of zero or more with up to two decimal places.', 'maxPrice');
    }
    maxPrice = amount;
  }
  const limitText = scalar(input.limit, 'limit');
  const limit = limitText ? Number(limitText) : DEFAULT_LIMIT;
  if (limitText && !/^\d{2}$/.test(limitText) || !Number.isInteger(limit) || limit < 10 || limit > 15) {
    throw inputError('Choose between 10 and 15 events per page.', 'limit');
  }
  const cursor = scalar(input.cursor, 'cursor');
  // A cursor belongs to the same filters, account and page size. It is a position,
  // never an authorization credential; all ordinary visibility checks run again.
  const fingerprint = createHash('sha256').update(JSON.stringify({
    q, categories, hideMine, maxPrice, limit, viewerId: viewer ? String(viewer) : null,
  })).digest('base64url');
  return { q, categories, hideMine, maxPrice, limit, viewer, fingerprint,
    cursor: cursor ? decodeCursor(cursor, fingerprint) : null };
}

function decodeCursor(value, fingerprint) {
  if (value.length > 600 || !/^[A-Za-z0-9_-]+$/.test(value)) throw inputError('This search page is invalid. Start a new search.', 'cursor');
  try {
    const decoded = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    const date = new Date(decoded.createdAt);
    if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded) ||
        Object.keys(decoded).length !== 5 || decoded.version !== CURSOR_VERSION ||
        !['next', 'previous'].includes(decoded.direction) || decoded.fingerprint !== fingerprint ||
        typeof decoded.id !== 'string' || !idPattern.test(decoded.id) ||
        typeof decoded.createdAt !== 'string' || !Number.isFinite(date.getTime()) || date.toISOString() !== decoded.createdAt) {
      throw new Error('Invalid cursor.');
    }
    return { direction: decoded.direction, createdAt: date, id: new mongoose.Types.ObjectId(decoded.id) };
  } catch {
    throw inputError('This search page is invalid or its filters changed. Start a new search.', 'cursor');
  }
}

function encodeCursor(anchor, direction, fingerprint) {
  return Buffer.from(JSON.stringify({ version: CURSOR_VERSION, direction, fingerprint,
    createdAt: anchor.createdAt.toISOString(), id: String(anchor.id) })).toString('base64url');
}

function availableFilter(now) {
  return {
    status: { $nin: ['cancelled', 'archived', 'draft'] },
    startsAt: { $type: 'date' }, endsAt: { $type: 'date', $gt: now },
    $expr: { $lt: ['$startsAt', '$endsAt'] },
  };
}

function categoryNames() {
  // Match the existing DTO: a nonempty canonical array wins over the old singleton.
  const array = { $cond: [{ $isArray: '$categories' }, '$categories', []] };
  return { $map: {
    input: { $cond: [{ $gt: [{ $size: array }, 0] }, array,
      { $cond: [{ $eq: [{ $type: '$category' }, 'string'] }, ['$category'], []] }] },
    as: 'categoryName', in: { $trim: { input: { $convert: { input: '$$categoryName', to: 'string', onError: '', onNull: '' } } } },
  } };
}

function searchFilter(filters, now) {
  const conditions = [availableFilter(now)];
  if (filters.hideMine) conditions.push({ hostId: { $ne: filters.viewer } });
  if (filters.maxPrice !== null) conditions.push({ price: { $type: 'number', $gte: 0, $lte: filters.maxPrice } });
  if (filters.categories.length) conditions.push({ $expr: {
    $gt: [{ $size: { $setIntersection: [categoryNames(), filters.categories] } }, 0],
  } });
  if (filters.q) {
    const escaped = filters.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const text = ['title', 'description', 'place', 'address'].flatMap(field => [
      { $convert: { input: '$' + field, to: 'string', onError: '', onNull: '' } }, ' ',
    ]);
    text.push({ $reduce: { input: categoryNames(), initialValue: '', in: { $concat: ['$$value', ' ', '$$this'] } } });
    conditions.push({ $expr: { $regexMatch: { input: { $concat: text }, regex: escaped, options: 'i' } } });
  }
  return { $and: conditions };
}

function positionFilter(anchor, direction) {
  const comparison = direction === 'previous' ? '$gt' : '$lt';
  return { $or: [
    { _pageCreatedAt: { [comparison]: anchor.createdAt } },
    { _pageCreatedAt: anchor.createdAt, _id: { [comparison]: anchor.id } },
  ] };
}

function hostStages() {
  return [
    { $lookup: {
      from: User.collection.name, localField: 'hostId', foreignField: '_id',
      pipeline: [{ $match: { deletedAt: null } }, { $project: { _id: 1, username: 1, firstName: 1, lastName: 1 } }],
      as: '_discoveryHost',
    } },
    { $unwind: '$_discoveryHost' },
    { $set: { hostId: '$_discoveryHost' } },
    { $unset: '_discoveryHost' },
  ];
}

function pageStages(match, anchor, direction, limit) {
  return [
    { $match: match },
    // Older records without a createdAt retain a deterministic position instead
    // of disappearing. The unique ID breaks ties between equal timestamps.
    { $set: { _pageCreatedAt: { $cond: [{ $eq: [{ $type: '$createdAt' }, 'date'] }, '$createdAt', new Date(0)] } } },
    ...(anchor ? [{ $match: positionFilter(anchor, direction) }] : []),
    { $sort: { _pageCreatedAt: direction === 'previous' ? 1 : -1, _id: direction === 'previous' ? 1 : -1 } },
    ...hostStages(),
    { $limit: limit },
  ];
}

async function hasResult(match, anchor, direction, session) {
  const rows = await Event.aggregate([...pageStages(match, anchor, direction, 1), { $project: { _id: 1 } }]).session(session);
  return rows.length > 0;
}

async function searchEvents(input, baseUrl, viewerId) {
  const filters = parseSearch(input, viewerId);
  const match = searchFilter(filters, new Date());
  return withEventSnapshot(undefined, async session => {
    const direction = filters.cursor?.direction || 'next';
    const rows = await Event.aggregate(pageStages(match, filters.cursor, direction, filters.limit)).session(session);
    if (direction === 'previous') rows.reverse();
    const first = rows[0] ? { id: rows[0]._id, createdAt: rows[0]._pageCreatedAt } : filters.cursor;
    const last = rows.length ? { id: rows[rows.length - 1]._id, createdAt: rows[rows.length - 1]._pageCreatedAt } : filters.cursor;
    // Existence checks read one position each; other result pages are never
    // downloaded or retained merely to render Next and Previous controls.
    const hasPrevious = Boolean(first && await hasResult(match, first, 'previous', session));
    const hasNext = Boolean(last && await hasResult(match, last, 'next', session));
    return {
      events: await eventItems(rows, baseUrl, session, filters.viewer),
      pagination: {
        limit: filters.limit, hasPrevious, hasNext,
        previousCursor: hasPrevious ? encodeCursor(first, 'previous', filters.fingerprint) : null,
        nextCursor: hasNext ? encodeCursor(last, 'next', filters.fingerprint) : null,
      },
    };
  });
}

async function selectedUpcomingEvents(auth, baseUrl) {
  const userId = objectId(auth?.userId, true);
  return withEventSnapshot(undefined, async session => {
    const selections = await EventSelection.find({ userId, $or: [{ interested: true }, { attending: true }] })
      .select('eventId').session(session).lean();
    const ids = [...new Set(selections.map(selection => String(selection.eventId)))].map(id => new mongoose.Types.ObjectId(id));
    if (!ids.length) return { events: [] };
    const rows = await Event.aggregate([
      { $match: { $and: [availableFilter(new Date()), { _id: { $in: ids } }] } },
      { $sort: { startsAt: 1, _id: 1 } }, ...hostStages(),
    ]).session(session);
    return { events: await eventItems(rows, baseUrl, session, userId) };
  });
}

async function lookupEvents(input = {}, baseUrl, viewerId) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => key !== 'ids')) {
    throw inputError('Provide event IDs to look up.');
  }
  const text = scalar(input.ids, 'ids');
  if (!text || text.length > MAX_LOOKUP_IDS * 25) throw inputError('Look up one to 100 event IDs at a time.', 'ids');
  const ids = [...new Set(text.split(',').map(id => id.trim().toLowerCase()))];
  if (ids.length > MAX_LOOKUP_IDS || ids.some(id => !idPattern.test(id))) throw inputError('Look up one to 100 valid event IDs at a time.', 'ids');
  const viewer = objectId(viewerId);
  return withEventSnapshot(undefined, async session => {
    const rows = await Event.aggregate([
      { $match: { $and: [availableFilter(new Date()), { _id: { $in: ids.map(id => new mongoose.Types.ObjectId(id)) } }] } },
      ...hostStages(), { $limit: MAX_LOOKUP_IDS },
    ]).session(session);
    const items = await eventItems(rows, baseUrl, session, viewer);
    const byId = new Map(items.map(event => [event.id, event]));
    return { events: ids.flatMap(id => byId.has(id) ? [byId.get(id)] : []) };
  });
}

async function surpriseEvents(baseUrl, viewerId, input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['categories', 'maxPrice', 'limit', 'date'].includes(key))) {
    throw inputError('Submit supported surprise event filters.');
  }
  const { date: requestedDate, ...searchInput } = input;
  const day = scalar(requestedDate, 'date');
  if (requestedDate !== undefined) {
    const parsed = new Date(day + 'T00:00:00.000Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000-') ||
        !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
      throw inputError('Choose a valid date in YYYY-MM-DD format.', 'date');
    }
  }
  // Date is specific to this endpoint. Ordinary Search retains its existing
  // supported filters and cursor fingerprint rather than accepting hidden days.
  const filters = parseSearch(searchInput, viewerId);
  // Older callers still receive five events. Planners can request a bounded
  // 10–15 candidate pool, with preferences and per-event budget applied before
  // sampling rather than filtering an unrelated random sample on the device.
  const size = scalar(input.limit, 'limit') ? filters.limit : 5;
  const now = new Date();
  const match = searchFilter(filters, now);
  if (day) {
    // Match the event's displayed start day in its venue timezone. UTC slicing
    // would put late-evening events on the wrong calendar day. The fallback
    // matches the shared serializer for older records without a timezone.
    match.$and.push({ $expr: { $eq: [{ $dateToString: {
      date: { $convert: { input: '$startsAt', to: 'date', onError: null, onNull: null } },
      format: '%Y-%m-%d', onNull: '',
      timezone: { $cond: [{ $eq: [{ $ifNull: ['$timeZone', ''] }, ''] }, 'UTC', '$timeZone'] },
    } }, day] } });
    // A generated single-day outing should contain events the user can still
    // register for. Keep signal-only legacy callers' previous behavior intact.
    match.$and.push({ $expr: { $gt: [{ $convert: {
      input: { $ifNull: ['$registrationClosesAt', '$endsAt'] },
      to: 'date', onError: null, onNull: null,
    } }, now] } });
  }
  return withEventSnapshot(undefined, async session => {
    const rows = await Event.aggregate([
      { $match: match }, ...hostStages(), { $sample: { size } },
    ]).session(session);
    return { events: await eventItems(rows, baseUrl, session, filters.viewer) };
  });
}

module.exports = { searchEvents, selectedUpcomingEvents, lookupEvents, surpriseEvents };
