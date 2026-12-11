const User = require('../models/User');
const UserAvatar = require('../models/UserAvatar');
const UserProfile = require('../models/UserProfile');
const Friendship = require('../models/Friendship');
const { withActiveAccountWrite } = require('./activeAccountWrite');
const { readUserProfile, avatarUrlsForUsers } = require('./accountReadService');
const { ServiceError } = require('./serviceError');

async function updateUserProfile(auth, input, publicApiBaseUrl) {
  const { avatarBase64, imageMimeType, firstName, lastName } = input;
  const identity = {};
  if (firstName !== undefined) identity.firstName = firstName.trim();
  if (lastName !== undefined) identity.lastName = lastName.trim();
  const avatar = avatarBase64 ? {
    avatarData: Buffer.from(avatarBase64, 'base64'),
    avatarMimeType: imageMimeType || 'image/jpeg',
  } : null;

  // Identity stays on User; avatar bytes belong only to UserAvatar. The shared
  // account fence makes both changes atomic with session changes and closure.
  return withActiveAccountWrite(auth, [], async session => {
    if (Object.keys(identity).length) {
      const updated = await User.updateOne({ _id: auth.userId, deletedAt: null },
        { $set: identity }, { runValidators: true, session });
      if (!updated.matchedCount) throw new ServiceError(404, 'User not found.');
    }
    if (avatar) {
      await UserAvatar.findOneAndUpdate({ userId: auth.userId }, {
        $set: avatar,
        $setOnInsert: { userId: auth.userId },
      }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true, session });
    }
    const user = await readUserProfile(auth.userId, publicApiBaseUrl, { session });
    if (!user) throw new ServiceError(404, 'User not found.');
    return user;
  });
}

async function fetchUserAvatar(userId) {
  const active = await User.exists({ _id: userId, deletedAt: null });
  if (!active) throw new ServiceError(404, 'Avatar not found.');
  const avatar = await UserAvatar.findOne({ userId }).select('+avatarData +avatarMimeType');
  if (!avatar || !avatar.avatarData || !avatar.avatarMimeType) {
    throw new ServiceError(404, 'Avatar not found.');
  }
  return { data: avatar.avatarData, mimeType: avatar.avatarMimeType };
}

async function fetchCurrentUser(userId, publicApiBaseUrl) {
  const user = await readUserProfile(userId, publicApiBaseUrl);
  if (!user) throw new ServiceError(404, 'User not found.');
  return user;
}

async function searchPublicUsers(auth, query = {}, publicApiBaseUrl) {
  if (!query || typeof query !== 'object' || Array.isArray(query) ||
      Object.keys(query).some(key => !['q', 'cursor', 'limit'].includes(key)) || typeof query.q !== 'string') {
    throw new ServiceError(400, 'Enter a name or username to search.');
  }
  const text = query.q.trim().replace(/^@/, '').replace(/\s+/g, ' ');
  if (text.length < 2 || text.length > 80) throw new ServiceError(400, 'Search using 2 to 80 characters.');
  if (query.limit !== undefined && (typeof query.limit !== 'string' || !/^(?:[1-9]|[12]\d|30)$/.test(query.limit))) {
    throw new ServiceError(400, 'Search limit must be from 1 to 30.');
  }
  if (query.cursor !== undefined && (typeof query.cursor !== 'string' || !/^[a-f0-9]{24}$/i.test(query.cursor))) {
    throw new ServiceError(400, 'The user search cursor is invalid.');
  }
  if (!(await User.exists({ _id: auth.userId, deletedAt: null }))) throw new ServiceError(401, 'Please log in again.');
  // Treat the search as literal text: regex characters cannot change the query
  // shape or introduce an expensive nested expression supplied by a caller.
  const literal = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matching = new RegExp(literal, 'i');
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  const blocks = await Friendship.find({ status: 'blocked', $or: [
    { requester: auth.userId }, { recipient: auth.userId },
  ] }).select('requester recipient').lean();
  const hiddenIds = blocks.map(row => String(row.requester) === String(auth.userId) ? row.recipient : row.requester);
  const rows = await User.find({ deletedAt: null,
    _id: { $ne: auth.userId, ...(hiddenIds.length ? { $nin: hiddenIds } : {}), ...(query.cursor ? { $gt: query.cursor } : {}) },
    $or: [{ username: matching }, { firstName: matching }, { lastName: matching },
      { $expr: { $regexMatch: { input: { $concat: [{ $ifNull: ['$firstName', ''] }, ' ', { $ifNull: ['$lastName', ''] }] },
        regex: literal, options: 'i' } } }],
  }).select('_id firstName lastName username').sort({ _id: 1 }).limit(limit + 1).lean();
  const page = rows.slice(0, limit);
  const [avatars, profiles] = await Promise.all([
    avatarUrlsForUsers(page.map(user => user._id), publicApiBaseUrl),
    UserProfile.find({ userId: { $in: page.map(user => user._id) } }).select('userId bio').lean(),
  ]);
  const bios = new Map(profiles.map(profile => [String(profile.userId), profile.bio]));
  return { users: page.map(user => ({ id: String(user._id),
    name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username,
    username: user.username, ...(avatars.has(String(user._id)) ? { avatar: avatars.get(String(user._id)) } : {}),
    ...(typeof bios.get(String(user._id)) === 'string' ? { bio: bios.get(String(user._id)) } : {}),
  })), nextCursor: rows.length > limit ? String(page[page.length - 1]._id) : null };
}

module.exports = { updateUserProfile, fetchUserAvatar, fetchCurrentUser, searchPublicUsers };
