const express = require('express');
const { requireAuth } = require('../middleware/requireAuth');
const { noStore } = require('../middleware/noStore');
const userController = require('../controllers/userController');

const router = express.Router();

router.get('/search', requireAuth, noStore, userController.search);
router.put('/profile', requireAuth, userController.updateProfile);
router.get('/:id/avatar', userController.getAvatar);
router.get('/me', requireAuth, userController.getCurrentUser);

module.exports = router;
