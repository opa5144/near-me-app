const mongoose = require('mongoose');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const NotificationJob = require('../models/NotificationJob');
const User = require('../models/User');
const Friendship = require('../models/Friendship');
const { avatarUrlsForUsers } = require('./accountReadService');
const { withActiveAccountWrite } = require('./activeAccountWrite');
const { ServiceError } = require('./serviceError');
const { enqueueMessageNotification } = require('./notifications/messageService');

const validId = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
const conversationKey = (first, second) => [String(first).toLowerCase(), String(second).toLowerCase()].sort().join(':');
const objectBody = value => value && typeof value === 'object' && !Array.isArray(value);
const summaryFields = '_id firstName lastName username deletedAt';

function messageDto(row) {
  return { id: String(row._id), from: String(row.from), to: String(row.to),
    message: row.message, createdAt: row.createdAt, readAt: row.readAt ?? null };
}

function userDto(user, avatar) {
  const active = user && !user.deletedAt;
  return { id: String(user._id), name: active ? [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username : 'Unavailable account',
    username: active ? user.username : '', ...(active && avatar ? { avatar } : {}) };
}

async function requireActiveReader(auth) {
  if (!(await User.exists({ _id: auth.userId, deletedAt: null }))) throw new ServiceError(401, 'Please log in again.');
}

function validatePeer(auth, peerId) {
  if (!validId(peerId)) throw new ServiceError(400, 'Choose a valid person to message.');
  if (String(auth.userId).toLowerCase() === peerId.toLowerCase()) throw new ServiceError(400, 'Choose someone other than yourself.');
}

function pagination(query, cursorName) {
  if (!objectBody(query) || Object.keys(query).some(key => !['limit', cursorName].includes(key)) ||
      (query.limit !== undefined && (typeof query.limit !== 'string' || !/^(?:[1-9]|[1-9]\d|100)$/.test(query.limit))) ||
      (query[cursorName] !== undefined && !validId(query[cursorName]))) {
    throw new ServiceError(400, 'Use a valid message cursor and a limit from 1 to 100.');
  }
  return { limit: query.limit === undefined ? 30 : Number(query.limit),
    cursor: query[cursorName] ? new mongoose.Types.ObjectId(query[cursorName]) : null };
}

async function blocked(first, second, session) {
  const query = Friendship.exists({ status: 'blocked', $or: [
    { requester: first, recipient: second }, { requester: second, recipient: first },
  ] });
  if (session) query.session(session);
  return Boolean(await query);
}

async function listConversations(auth, query = {}, baseUrl) {
  const { limit, cursor } = pagination(query, 'cursor');
  await requireActiveReader(auth);
  const current = new mongoose.Types.ObjectId(auth.userId);
  // Group only this user's messages. Cursor filtering follows grouping so an
  // older page never brings back an already-shown conversation's older message.
  const rows = await Message.aggregate([
    { $match: { $or: [{ from: current }, { to: current }] } },
    { $sort: { _id: -1 } },
    { $group: { _id: { $cond: [{ $eq: ['$from', current] }, '$to', '$from'] },
      lastMessage: { $first: '$$ROOT' }, unreadCount: { $sum: { $cond: [
        { $and: [{ $eq: ['$to', current] }, { $eq: ['$readAt', null] }] }, 1, 0,
      ] } } } },
    ...(cursor ? [{ $match: { 'lastMessage._id': { $lt: cursor } } }] : []),
    { $sort: { 'lastMessage._id': -1 } }, { $limit: limit + 1 },
  ]);
  const page = rows.slice(0, limit);
  const users = await User.find({ _id: { $in: page.map(row => row._id) } }).select(summaryFields).lean();
  const byId = new Map(users.map(user => [String(user._id), user]));
  const avatars = await avatarUrlsForUsers(users.filter(user => !user.deletedAt).map(user => user._id), baseUrl);
  return { conversations: page.map(row => {
    const user = byId.get(String(row._id)) || { _id: row._id, deletedAt: new Date() };
    return { user: userDto(user, avatars.get(String(row._id))), lastMessage: messageDto(row.lastMessage), unreadCount: row.unreadCount };
  }), nextCursor: rows.length > limit ? String(page[page.length - 1].lastMessage._id) : null };
}

async function getConversation(auth, peerId, query = {}, baseUrl) {
  validatePeer(auth, peerId);
  const after = objectBody(query) && query.after !== undefined;
  const { limit, cursor } = pagination(query, after ? 'after' : 'before');
  await requireActiveReader(auth);
  const key = conversationKey(auth.userId, peerId);
  const recipient = await User.findById(peerId).select(summaryFields).lean();
  const existing = await Message.exists({ conversationKey: key });
  if ((!recipient || recipient.deletedAt) && !existing) throw new ServiceError(404, 'This account is unavailable.');
  if (cursor && !(await Message.exists({ _id: cursor, conversationKey: key }))) throw new ServiceError(400, 'The message cursor is invalid for this conversation.');
  const rows = await Message.find({ conversationKey: key, ...(cursor ? { _id: { [after ? '$gt' : '$lt']: cursor } } : {}) })
    .sort({ _id: after ? 1 : -1 }).limit(limit + 1).lean();
  const page = rows.slice(0, limit);
  const active = recipient && !recipient.deletedAt;
  const avatars = await avatarUrlsForUsers(active ? [peerId] : [], baseUrl);
  return { recipient: userDto(recipient || { _id: peerId, deletedAt: new Date() }, avatars.get(String(recipient?._id || peerId))),
    messages: (after ? page : page.slice().reverse()).map(messageDto), hasMore: rows.length > limit,
    nextCursor: rows.length > limit ? String(page[page.length - 1]._id) : null,
    canSend: Boolean(active) && !(await blocked(auth.userId, peerId)) };
}

function validateMessage(body) {
  if (!objectBody(body) || Object.keys(body).some(key => !['message', 'clientMessageId'].includes(key)) ||
      typeof body.message !== 'string' || !body.message.trim() || body.message.length > 2000 ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(body.message)) {
    throw new ServiceError(400, 'Enter a message between 1 and 2,000 characters.', { errors: { message: 'Enter a message between 1 and 2,000 characters.' } });
  }
  if (typeof body.clientMessageId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(body.clientMessageId)) {
    throw new ServiceError(400, 'Submit a valid message request identifier.');
  }
  return body.message.trim();
}

async function sendMessage(auth, peerId, body) {
  validatePeer(auth, peerId);
  const text = validateMessage(body);
  await Promise.all([Message.init(), NotificationJob.init()]);
  return withActiveAccountWrite(auth, [peerId], async session => {
    if (await blocked(auth.userId, peerId, session)) throw new ServiceError(403, 'Messaging is unavailable for this account.');
    const existing = await Message.findOne({ from: auth.userId, clientMessageId: body.clientMessageId }).session(session).lean();
    if (existing) {
      if (String(existing.to).toLowerCase() !== peerId.toLowerCase() || existing.message !== text) {
        throw new ServiceError(409, 'This message request was already used. Please send a new message.');
      }
      return { message: messageDto(existing) };
    }
    // The account fence serializes sends across devices, so this persisted
    // per-sender limit cannot be bypassed by concurrent requests or restarts.
    const now = new Date();
    const recent = await Message.countDocuments({ from: auth.userId, createdAt: { $gte: new Date(now.getTime() - 60_000) } }).session(session);
    if (recent >= 60) throw new ServiceError(429, 'Please wait a minute before sending more messages.', { retryAfterSeconds: 60 });
    const [saved] = await Message.create([{ from: auth.userId, to: peerId,
      conversationKey: conversationKey(auth.userId, peerId), message: text, clientMessageId: body.clientMessageId,
    }], { session });
    await enqueueMessageNotification(saved, session);
    return { message: messageDto(saved) };
  });
}

async function markConversationRead(auth, peerId, body) {
  validatePeer(auth, peerId);
  if (!objectBody(body) || Object.keys(body).length !== 1 || !validId(body.throughMessageId)) {
    throw new ServiceError(400, 'Choose the last displayed message to mark this conversation read.');
  }
  await requireActiveReader(auth);
  const key = conversationKey(auth.userId, peerId);
  // Closed accounts and their related records remain read-only. Existing
  // history is viewable, but reading it never mutates the closed user's data.
  if (!(await User.exists({ _id: peerId, deletedAt: null }))) return { success: true, updatedCount: 0 };
  await Promise.all([Message.init(), Notification.init()]);
  return withActiveAccountWrite(auth, [peerId], async session => {
    const last = await Message.findOne({ _id: body.throughMessageId, conversationKey: key }).session(session).lean();
    if (!last) throw new ServiceError(400, 'The displayed message does not belong to this conversation.');
    const filter = { conversationKey: key, from: peerId, to: auth.userId, readAt: null, _id: { $lte: last._id } };
    const readAt = new Date();
    const result = await Message.updateMany(filter, { $set: { readAt } }, { session });
    await Notification.updateMany({ userId: auth.userId, type: 'MESSAGE_RECEIVED', actorId: peerId,
      'data.messageId': { $lte: String(last._id) }, isRead: { $ne: true } }, { $set: { isRead: true, readAt } }, { session });
    return { success: true, updatedCount: result.modifiedCount };
  });
}

module.exports = { listConversations, getConversation, sendMessage, markConversationRead };
