// stages/stage3_eazyreach.js
"use strict";

const log = require("../utils/logger");

/**
 * Stage 3: Email Verification / Pass-through
 *
 * Eazyreach is dropped. Prospeo handles email finding and verification in Stage 2.
 * This stage filters contacts that have a valid workEmail, de-duplicates them,
 * and prints a summary.
 *
 * @param {import('../models/contact').Contact[]} contacts
 * @returns {Promise<import('../models/contact').Contact[]>}  verified and unique contacts only
 */
async function verifyEmails(contacts) {
  const valid = contacts.filter((c) => c.workEmail && c.emailVerified);
  const withoutEmail = contacts.filter((c) => !c.workEmail);

  if (withoutEmail.length > 0) {
    log.warn(
      `[Stage 3] Skipping ${withoutEmail.length} contact(s) without valid emails.`
    );
  }

  // De-duplication by email address
  const seenEmails = new Set();
  const verified = [];

  for (const contact of valid) {
    const emailKey = contact.workEmail.toLowerCase().trim();
    if (!seenEmails.has(emailKey)) {
      seenEmails.add(emailKey);
      verified.push(contact);
    } else {
      log.warn(`[Stage 3] Dropping duplicate contact email: ${contact.workEmail}`);
    }
  }

  log.info(`[Stage 3] Prospeo emails processed. Found ${verified.length} verified unique email(s) ready for outreach.`);

  return verified;
}

module.exports = { verifyEmails };
