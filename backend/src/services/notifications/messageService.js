const { enqueueJob } = require('./triggerService');
const { notificationKey } = require('./keys');

// Message and notification intent commit together. No provider/network work is
// performed inside the retryable message transaction.
async function enqueueMessageNotification(message, session) {
  return enqueueJob(session, { key: notificationKey('message', message._id), kind: 'notification', type: 'MESSAGE_RECEIVED',
    userId: message.to, actorId: message.from, dueAt: message.createdAt,
    payload: { messageId: String(message._id), occurredAt: message.createdAt.toISOString() } });
}

module.exports = { enqueueMessageNotification };
