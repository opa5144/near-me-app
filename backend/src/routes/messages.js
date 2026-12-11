const express = require('express');
const { requireAuth } = require('../middleware/requireAuth');
const { noStore } = require('../middleware/noStore');
const messages = require('../controllers/messageController');

const router = express.Router();
router.use(requireAuth, noStore);
router.get('/', messages.list);
router.get('/:userId', messages.conversation);
router.post('/:userId', messages.send);
router.patch('/:userId/read', messages.read);
module.exports = router;
