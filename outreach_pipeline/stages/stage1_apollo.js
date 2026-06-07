// stages/stage1_apollo.js
"use strict";

const https  = require("https");
const config = require("../config");
const log    = require("../utils/logger");
const { Company } = require("../models/company");

/**
 * Discovers companies similar to `seedDomain` using the Apollo.io API.
 *
 * Two-step approach (Apollo has no single "lookalike" endpoint):
 *   1. Enrich the seed domain  →  POST /v1/organizations/enrich
 *      Extract industry, keywords, and employee-count range.
 *   2. Search for similar orgs →  POST /v1/mixed_companies/search
 *      Filter by those attributes, capped at config.APOLLO_MAX_COMPANIES.
 *
 * Docs: https://developers.apollo.io/
 *
 * @param {string} seedDomain  e.g. "stripe.com"
 * @param {number} [limit]     Override APOLLO_MAX_COMPANIES for testing
 * @returns {Promise<Company[]>}
 */
async function findLookalikeCompanies(seedDomain, limit, mock) {
  const maxResults = limit ?? config.APOLLO_MAX_COMPANIES;

  if (mock) {
    log.info(`[Stage 1] [MOCK] Apollo.io — simulating lookalike company discovery for "${seedDomain}"`);
    const domainLower = seedDomain.toLowerCase();
    let mockList = [];
    if (domainLower.includes("stripe")) {
      mockList = [
        { domain: "adyen.com", name: "Adyen", industry: "Financial Services", employeeCount: 3500, country: "Netherlands" },
        { domain: "paypal.com", name: "PayPal", industry: "Financial Services", employeeCount: 29900, country: "United States" },
        { domain: "checkout.com", name: "Checkout.com", industry: "Financial Services", employeeCount: 2000, country: "United Kingdom" },
      ];
    } else if (domainLower.includes("darwinbox")) {
      mockList = [
        { domain: "keka.com", name: "Keka HR", industry: "Human Resources", employeeCount: 500, country: "India" },
        { domain: "zoho.com", name: "Zoho", industry: "Computer Software", employeeCount: 15000, country: "India" },
        { domain: "greythr.com", name: "greytHR", industry: "Computer Software", employeeCount: 800, country: "India" },
      ];
    } else {
      const prefix = seedDomain.split(".")[0];
      mockList = [
        { domain: `get${prefix}.com`, name: `${prefix.toUpperCase()} Solutions`, industry: "Software", employeeCount: 120, country: "United States" },
        { domain: `${prefix}flow.io`, name: `${prefix.toUpperCase()} Flow`, industry: "SaaS", employeeCount: 45, country: "Canada" },
        { domain: `${prefix}hub.com`, name: `${prefix.toUpperCase()} Hub`, industry: "Information Technology", employeeCount: 310, country: "United Kingdom" },
      ];
    }

    const companies = mockList.slice(0, maxResults).map(item => new Company({
      domain: item.domain,
      name: item.name,
      industry: item.industry,
      employeeCount: item.employeeCount,
      country: item.country,
      sourceDomain: seedDomain,
    }));

    log.info(`[Stage 1] [MOCK] Found ${companies.length} lookalike companies`);
    return companies;
  }

  log.info(`[Stage 1] Apollo.io — enriching seed domain "${seedDomain}"`);

  // ── Step 1: Enrich the seed company ─────────────────────────────────────────
  let seedOrg;
  try {
    const enriched = await _post("/v1/organizations/enrich", {
      domain: seedDomain,
    });
    seedOrg = enriched.organization ?? enriched;
  } catch (err) {
    log.warn(`[Stage 1] Enrichment failed (${err.message}); falling back to keyword-only search`);
    seedOrg = {};
  }

  const industry = seedOrg.industry ?? null;
  const keywords = seedOrg.keywords ?? seedOrg.organization_keyword_tags ?? [];
  const empCount  = seedOrg.estimated_num_employees ?? null;

  log.info(
    `[Stage 1] Seed profile — industry: "${industry ?? "unknown"}", ` +
    `employees: ~${empCount ?? "?"}, keywords: [${keywords.slice(0, 5).join(", ")}]`
  );

  // ── Step 2: Search for similar companies ────────────────────────────────────
  log.info(`[Stage 1] Apollo.io — searching for lookalike companies (max ${maxResults})`);

  let items = [];
  try {
    const searchBody = {
      per_page: Math.min(maxResults, 100), // Apollo caps per_page at 100
      page:     1,
    };

    if (industry)          searchBody.organization_industries       = [industry];
    if (keywords.length)   searchBody.q_organization_keyword_tags   = keywords.slice(0, 10);
    if (empCount) {
      // Build a rough ±50 % employee-count band
      searchBody.organization_num_employees_ranges = [
        `${Math.floor(empCount * 0.5)},${Math.ceil(empCount * 1.5)}`,
      ];
    }

    const raw = await _post("/v1/mixed_companies/search", searchBody);
    items = raw.organizations ?? raw.companies ?? raw.results ?? [];
  } catch (err) {
    log.warn(`[Stage 1] Search failed (${err.message}). Falling back to seed domain "${seedDomain}" as the only company.`);
    return [
      new Company({
        domain: seedDomain,
        name: seedDomain.split(".")[0].toUpperCase(),
        industry: industry,
        employeeCount: empCount,
        sourceDomain: seedDomain,
      }),
    ];
  }

  if (!Array.isArray(items) || items.length === 0) {
    log.warn(`[Stage 1] Apollo.io returned no lookalike companies for "${seedDomain}"`);
    return [];
  }

  const companies = items
    .filter((c) => c.primary_domain ?? c.domain)   // must have a domain
    .slice(0, maxResults)
    .map((c) => {
      const domain = c.primary_domain ?? c.domain;
      return new Company({
        domain,
        name:          c.name                ?? null,
        industry:      c.industry            ?? null,
        employeeCount: c.estimated_num_employees ?? c.num_employees ?? null,
        country:       c.country             ?? c.hq_country ?? null,
        sourceDomain:  seedDomain,
      });
    });

  log.info(`[Stage 1] Found ${companies.length} lookalike companies via Apollo.io`);
  return companies;
}

// ── Internal HTTP helper ──────────────────────────────────────────────────────

function _post(path, body) {
  const bodyStr = JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const options = {
      hostname: "api.apollo.io",
      port:     443,
      path,
      method:   "POST",
      headers: {
        "Content-Type":   "application/json",
        "x-api-key":      config.APOLLO_API_KEY,
        "Content-Length": Buffer.byteLength(bodyStr),
      },
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            resolve(JSON.parse(data));
          } catch {
            reject(new Error(`Apollo.io: invalid JSON — ${data.slice(0, 200)}`));
          }
        } else {
          reject(
            new Error(
              `Apollo.io: HTTP ${res.statusCode} — ${data.slice(0, 300)}`
            )
          );
        }
      });
    });

    req.on("error", reject);
    req.write(bodyStr);
    req.end();
  });
}

module.exports = { findLookalikeCompanies };
