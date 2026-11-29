const { rooms } = require('./roomManager');

function attachPollingRoutes(app) {
  let pollingRequestsCount = 0;

  app.get('/api/polling/state', (req, res) => {
    pollingRequestsCount++;
    const roomId = String(req.query.roomId || '').trim();
    const room = rooms[roomId];

    if (!room) {
      return res.json({
        found: false,
        requestsCount: pollingRequestsCount,
        serverTime: Date.now()
      });
    }

    return res.json({
      found: true,
      roomId,
      requestsCount: pollingRequestsCount,
      serverTime: Date.now(),
      state: room.state
    });
  });
}

module.exports = { attachPollingRoutes };