// utils/logger.js
"use strict";

/**
 * Lightweight timestamped console logger.
 * Set DEBUG=true in .env to enable verbose debug output.
 */

function _ts() {
  return new Date().toTimeString().slice(0, 8); // "HH:MM:SS"
}

const log = {
  info:  (msg) => console.log(`[${_ts()}] INFO  ${msg}`),
  warn:  (msg) => console.warn(`[${_ts()}] WARN  ${msg}`),
  error: (msg) => console.error(`[${_ts()}] ERROR ${msg}`),
  debug: (msg) => {
    if (process.env.DEBUG === "true") console.log(`[${_ts()}] DEBUG ${msg}`);
  },
};

module.exports = log;
