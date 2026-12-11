const messageService = require('../services/messageService');
const { getAuthContext, apiBaseUrl, sendServiceError } = require('./controllerUtils');

function failure(res, error) {
  if (sendServiceError(res, error)) return;
  console.error('Message request failed:', error.name);
  return res.status(500).json({ message: 'Unable to complete this message request. Please try again.' });
}

async function list(req, res) {
  try { return res.json(await messageService.listConversations(getAuthContext(req), req.query, apiBaseUrl(req))); }
  catch (error) { return failure(res, error); }
}

async function conversation(req, res) {
  try { return res.json(await messageService.getConversation(getAuthContext(req), req.params.userId, req.query, apiBaseUrl(req))); }
  catch (error) { return failure(res, error); }
}

async function send(req, res) {
  try { return res.status(201).json(await messageService.sendMessage(getAuthContext(req), req.params.userId, req.body)); }
  catch (error) { return failure(res, error); }
}

async function read(req, res) {
  try { return res.json(await messageService.markConversationRead(getAuthContext(req), req.params.userId, req.body)); }
  catch (error) { return failure(res, error); }
}

module.exports = { list, conversation, send, read };
