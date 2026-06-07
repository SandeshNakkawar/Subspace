// config.js
"use strict";

// dotenv must be loaded in main.js BEFORE this module is required.
// Required env vars use lazy getters so that `node main.js --help`
// works without a .env file — the error is thrown only when a stage
// actually tries to read the value.
const required = (key) => {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required environment variable: ${key}`);
  return val;
};

module.exports = {
  // ── API Keys (lazy — validated at first use) ───────────────────────────────
  get APOLLO_API_KEY()    { return required("APOLLO_API_KEY"); },
  get PROSPEO_API_KEY()   { return required("PROSPEO_API_KEY"); },
  get BREVO_API_KEY()     { return required("BREVO_API_KEY"); },

  // ── Sender identity (must match a verified domain in Brevo) ───────────────
  get SENDER_NAME()  { return process.env.SENDER_NAME  || "Your Name"; },
  get SENDER_EMAIL() { return required("SENDER_EMAIL"); },

  // ── Pipeline limits (eager — safe to read from env at startup) ────────────
  APOLLO_MAX_COMPANIES:   parseInt(process.env.APOLLO_MAX_COMPANIES   || "25", 10),
  PROSPEO_MAX_PER_DOMAIN: parseInt(process.env.PROSPEO_MAX_PER_DOMAIN || "5",  10),
};
