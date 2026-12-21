'use strict';

const { sendJson } = require('./auth/_utils');

module.exports = async (req, res) => {
  return sendJson(res, 200, {
    ok: true,
    max_bytes: 0,
    max_mb: 0,
    videos: []
  });
};
