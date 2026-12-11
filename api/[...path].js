'use strict';
// Vercel routes /api/* requests to this serverless function.
// Express reads Vercel's original URL and handles the existing /api routes.
const app = require('../server/server.js');
module.exports = app;
