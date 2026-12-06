const express = require('express');
const { requireAuth } = require('../middleware/requireAuth');
const friendController = require('../controllers/friendController');
const friendScheduleController = require('../controllers/friendScheduleController');

const router = express.Router();
router.use(requireAuth);

router.get('/', friendController.getNetwork);
router.post('/request', friendController.sendRequest);
router.get('/request/:requestId', friendController.getRequest);
router.patch('/request/:requestId', friendController.respondToRequest);
router.get('/:friendId/schedule', friendScheduleController.getSchedule);
router.post('/:friendId/schedule/copy', friendScheduleController.copySchedule);

module.exports = router;
