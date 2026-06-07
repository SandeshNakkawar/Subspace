// models/contact.js
"use strict";

/**
 * Represents a decision-maker contact, progressively enriched across Stages 2–4.
 * Safe to JSON-roundtrip: new Contact(JSON.parse(item)) works on any serialized record.
 *
 * Stage 2 (Prospeo)   → populates name, title, seniority, linkedinUrl, workEmail, emailVerified, emailStatus
 * Stage 3 (Filter)    → filters contacts that have verified emails
 * Stage 4 (Brevo)     → populates emailSent, brevoMessageId, sendError
 */
class Contact {
  constructor(data = {}) {
    // ── Set by Stage 2 (Prospeo) ─────────────────────────────────────────────
    this.firstName     = data.firstName     || "";
    this.lastName      = data.lastName      || "";
    this.fullName      = data.fullName      || "";
    this.title         = data.title         || "";   // "VP of Sales"
    this.seniority     = data.seniority     || "";   // "vp" | "c_level" | "director"
    this.companyDomain = data.companyDomain || "";   // "adyen.com"
    this.companyName   = data.companyName   || "";   // "Adyen"
    this.linkedinUrl   = data.linkedinUrl   || null;

    // ── Set by Stage 2 (Prospeo) ─────────────────────────────────────────────
    this.workEmail     = data.workEmail     || null;  // "pieter@adyen.com"
    this.emailVerified = data.emailVerified || false;
    this.emailStatus   = data.emailStatus   || null;  // "valid" | "risky" | "invalid"

    // ── Set by Stage 4 (Brevo) ───────────────────────────────────────────────
    this.emailSent      = data.emailSent      || false;
    this.brevoMessageId = data.brevoMessageId || null;
    this.sendError      = data.sendError      || null;
  }
}

module.exports = { Contact };
