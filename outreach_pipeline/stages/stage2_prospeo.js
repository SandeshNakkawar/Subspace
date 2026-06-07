// stages/stage2_prospeo.js
"use strict";

const https   = require("https");
const config  = require("../config");
const log     = require("../utils/logger");
const { Contact } = require("../models/contact");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Prospeo Search and Enrich API
 *
 * For each Company, discovers up to config.PROSPEO_MAX_PER_DOMAIN
 * decision-makers (VP+, C-Level, Director, Head). Returns a flat array of
 * Contact objects enriched with name, title, seniority, LinkedIn URL, email and verification status.
 *
 * @param {import('../models/company').Company[]} companies
 * @returns {Promise<Contact[]>}
 */
async function findDecisionMakers(companies, mock) {
  if (mock) {
    log.info(`[Stage 2] [MOCK] Finding decision-makers for ${companies.length} companies via Prospeo`);
    const allContacts = [];

    for (const company of companies) {
      log.info(`[Stage 2] [MOCK] ${company.domain}: finding and enriching decision-makers`);
      
      let people = [];
      const domainLower = company.domain.toLowerCase();
      
      if (domainLower.includes("adyen")) {
        people = [
          { firstName: "Pieter", lastName: "van der Does", title: "Co-Founder & Co-CEO", seniority: "c_level" },
          { firstName: "Mariëtte", lastName: "Swart", title: "Chief Legal and Compliance Officer", seniority: "c_level" }
        ];
      } else if (domainLower.includes("paypal")) {
        people = [
          { firstName: "Alex", lastName: "Chriss", title: "President & CEO", seniority: "c_level" },
          { firstName: "Michelle", lastName: "Gill", title: "EVP, General Manager", seniority: "vp" }
        ];
      } else if (domainLower.includes("checkout")) {
        people = [
          { firstName: "Guillaume", lastName: "Pousaz", title: "Founder & CEO", seniority: "c_level" },
          { firstName: "Celine", lastName: "Dufour", title: "VP of Engineering", seniority: "vp" }
        ];
      } else if (domainLower.includes("keka")) {
        people = [
          { firstName: "Vijay", lastName: "Yalamanchili", title: "Founder & CEO", seniority: "c_level" },
          { firstName: "Sashi", lastName: "Kumar", title: "Head of Marketing", seniority: "director" }
        ];
      } else if (domainLower.includes("zoho")) {
        people = [
          { firstName: "Sridhar", lastName: "Vembu", title: "Founder & CEO", seniority: "c_level" },
          { firstName: "Radha", lastName: "Vembu", title: "Product Manager", seniority: "director" }
        ];
      } else if (domainLower.includes("greythr") || domainLower.includes("greytip")) {
        people = [
          { firstName: "Girish", lastName: "Rowjee", title: "Co-Founder & CEO", seniority: "c_level" },
          { firstName: "Sayeed", lastName: "Anjum", title: "Co-Founder & CTO", seniority: "c_level" }
        ];
      } else if (domainLower.includes("darwinbox")) {
        people = [
          { firstName: "Chaitanya", lastName: "Peddi", title: "Co-Founder & Product Head", seniority: "c_level" },
          { firstName: "Jayant", lastName: "Paleti", title: "Co-Founder", seniority: "c_level" }
        ];
      } else {
        people = [
          { firstName: "Sarah", lastName: "Conner", title: "VP of Operations", seniority: "vp" },
          { firstName: "John", lastName: "Smith", title: "Founder & CEO", seniority: "c_level" }
        ];
      }

      const chosenPeople = people.slice(0, config.PROSPEO_MAX_PER_DOMAIN);

      for (const p of chosenPeople) {
        const email = `${p.firstName.toLowerCase().replace(/\s+/g, "")}@${company.domain}`;
        log.info(`[Stage 2] [MOCK] Enriching contact: ${p.firstName} ${p.lastName} (${p.title})`);
        
        allContacts.push(new Contact({
          firstName: p.firstName,
          lastName: p.lastName,
          fullName: `${p.firstName} ${p.lastName}`,
          title: p.title,
          seniority: p.seniority,
          companyDomain: company.domain,
          companyName: company.name || company.domain.split(".")[0].toUpperCase(),
          linkedinUrl: `https://www.linkedin.com/in/mock-${p.firstName.toLowerCase()}-${p.lastName.toLowerCase()}`,
          workEmail: email,
          emailVerified: true,
          emailStatus: "verified"
        }));
      }
    }

    log.info(`[Stage 2] [MOCK] Total contacts discovered & enriched: ${allContacts.length}`);
    return allContacts;
  }

  log.info(`[Stage 2] Finding decision-makers for ${companies.length} companies via Prospeo`);

  const allContacts = [];

  for (const company of companies) {
    try {
      const contacts = await _searchDomain(company);
      log.info(
        `[Stage 2] ${company.domain}: found ${contacts.length} enriched contact(s)`
      );
      allContacts.push(...contacts);
    } catch (err) {
      log.error(`[Stage 2] ${company.domain}: ${err.message}`);
    }
  }

  log.info(`[Stage 2] Total contacts discovered & enriched: ${allContacts.length}`);
  return allContacts;
}

// ── Internal helpers ──────────────────────────────────────────────────────────

/**
 * Calls Prospeo's /search-person and /enrich-person endpoints for a single company.
 * Filters to senior roles only and caps at PROSPEO_MAX_PER_DOMAIN.
 *
 * @param {import('../models/company').Company} company
 * @returns {Promise<Contact[]>}
 */
async function _searchDomain(company) {
  const body = JSON.stringify({
    filters: {
      company: {
        websites: {
          include: [company.domain]
        }
      },
      person_seniority: {
        include: ["Founder/Owner", "Partner", "Vice President", "Director", "Head"]
      }
    },
    limit: config.PROSPEO_MAX_PER_DOMAIN,
  });

  const raw = await _postWithRetry("/search-person", body);
  const results = raw?.results ?? [];

  if (!Array.isArray(results) || results.length === 0) {
    return [];
  }

  const contacts = [];

  for (let i = 0; i < results.slice(0, config.PROSPEO_MAX_PER_DOMAIN).length; i++) {
    const item = results[i];
    const p = item.person;
    if (!p) continue;

    const firstName = p.first_name ?? "";
    const lastName  = p.last_name  ?? "";
    const fullName  = p.full_name  ?? `${firstName} ${lastName}`.trim();

    // Rate limiting helper: wait 3000ms before each enrichment call to stay within the Prospeo free plan limit (20 req/min)
    if (i > 0) {
      await sleep(3000);
    }

    log.info(`[Stage 2] Enriching contact: ${fullName} (${p.current_job_title || "No Title"})`);

    let workEmail = null;
    let emailStatus = null;
    let emailVerified = false;

    try {
      const enrichBody = JSON.stringify({
        data: p.linkedin_url 
          ? { linkedin_url: p.linkedin_url }
          : { first_name: firstName, last_name: lastName, company_website: company.domain }
      });
      const enriched = await _postWithRetry("/enrich-person", enrichBody);
      const emailObj = enriched?.person?.email;
      
      if (emailObj) {
        workEmail = emailObj.email || null;
        emailStatus = emailObj.status || null;
        emailVerified = emailStatus === "VERIFIED" || emailStatus === "verified" || emailStatus === "valid";
      }
    } catch (err) {
      log.warn(`[Stage 2] Could not enrich contact ${fullName}: ${err.message}`);
    }

    contacts.push(new Contact({
      firstName,
      lastName,
      fullName,
      title:         p.current_job_title ?? "",
      seniority:     item.job_history?.[0]?.seniority ?? "",
      companyDomain: company.domain,
      companyName:   company.name ?? "",
      linkedinUrl:   p.linkedin_url ?? null,
      workEmail,
      emailVerified,
      emailStatus,
    }));
  }

  return contacts;
}

function _post(path, body) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: "api.prospeo.io",
      port:     443,
      path,
      method:   "POST",
      headers: {
        "Content-Type":   "application/json",
        "X-KEY":          config.PROSPEO_API_KEY,
        "Content-Length": Buffer.byteLength(body),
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
            reject(
              new Error(`Prospeo: invalid JSON — ${data.slice(0, 200)}`)
            );
          }
        } else {
          const err = new Error(
            `Prospeo: HTTP ${res.statusCode} — ${data.slice(0, 300)}`
          );
          err.statusCode = res.statusCode;
          err.headers = res.headers;
          reject(err);
        }
      });
    });

    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

async function _postWithRetry(path, body, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await _post(path, body);
    } catch (err) {
      if (err.statusCode === 429 && attempt < retries) {
        const retryAfterHeader = err.headers?.["retry-after"];
        const resetSecondsHeader = err.headers?.["x-minute-reset-seconds"];
        const waitSec = retryAfterHeader 
          ? parseInt(retryAfterHeader, 10) 
          : (resetSecondsHeader ? parseInt(resetSecondsHeader, 10) : 5);
        log.warn(`[Stage 2] Prospeo rate limited (429). Waiting ${waitSec}s before retry (attempt ${attempt}/${retries})...`);
        await sleep(waitSec * 1000);
        continue;
      }
      throw err;
    }
  }
}

module.exports = { findDecisionMakers };
