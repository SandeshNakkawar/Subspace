// models/company.js
"use strict";

/**
 * Represents a company discovered in Stage 1 (Ocean.io lookalike search).
 * Safe to JSON-roundtrip: new Company(JSON.parse(item)) works on any serialized record.
 */
class Company {
  constructor(data = {}) {
    this.domain        = data.domain        || "";   // "adyen.com"          [REQUIRED]
    this.name          = data.name          || null; // "Adyen"
    this.industry      = data.industry      || null; // "Financial Services"
    this.employeeCount = data.employeeCount || null; // 3500
    this.country       = data.country       || null; // "Netherlands"
    this.sourceDomain  = data.sourceDomain  || "";   // Seed domain that produced this
  }
}

module.exports = { Company };
