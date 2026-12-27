(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AutofillEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  /**
   * Formats YYYY-MM into MM/YYYY if placeholder uses slash format, otherwise returns YYYY-MM.
   */
  function formatDateForField(ym, placeholder = '') {
    if (!ym) return '';
    const [year, month] = ym.split('-');
    if (!year) return ym;
    if (/mm\s*\/\s*yyyy/i.test(placeholder)) return `${month || '01'}/${year}`;
    if (/yyyy\s*\/\s*mm/i.test(placeholder)) return `${year}/${month || '01'}`;
    if (/^\d{4}$/.test(placeholder.trim())) return year;
    return month ? `${year}-${month}` : year;
  }

  function lookupFormMemory(field, formMemory, hostUrl = '') {
    if (!formMemory || typeof formMemory !== 'object') return null;
    const cleanLbl = String(field.label || '').toLowerCase().replace(/\s+/g, ' ').replace(/\*+$/, '').trim();
    if (!cleanLbl) return null;
    let rootHost = '';
    try {
      const h = new URL(String(hostUrl || field.frameUrl || '')).hostname.toLowerCase();
      const parts = h.split('.').filter(Boolean);
      rootHost = parts.length >= 2 ? parts.slice(-2).join('.') : h;
    } catch {}
    const hit = (rootHost && formMemory[`${rootHost}::${cleanLbl}`]) || formMemory[`global::${cleanLbl}`];
    if (hit && hit.answer) return { value: hit.answer, source: 'formMemory' };
    return null;
  }

  /**
   * Matches a scanned form field deterministically against candidate profile JSON (0ms latency).
   * Returns { value, source } or { skip: true, reason } or null when custom AI drafting is needed.
   */
  function matchProfileField(field, profile, state = null, formMemory = null) {
    const label = String(field.label || '').toLowerCase();
    const section = String(field.section || '').toLowerCase();
    const placeholder = String(field.placeholder || '').toLowerCase();
    const combined = `${label} ${placeholder} ${field.name || ''}`.toLowerCase();
    const isNum = field.type === 'number';

    const exp = (profile.experience && profile.experience[0]) || {};
    const edu = (profile.education && profile.education[0]) || {};
    const prefs = profile.preferences || {};
    const links = profile.links || {};
    const usedLinks = state?.usedLinks || new Set();

    // 1. Never auto-check legal consent / privacy / terms checkboxes without human click
    if (field.type === 'checkbox' && /(privacy|policy|terms|agree|consent|acknowledge)/i.test(combined)) {
      return { skip: true, reason: 'Requires manual review' };
    }

    // 1B. Never fill Latin/English text into Arabic script name fields
    if (/\b(arabic|عربي)\b/i.test(combined) && /\b(name|given|family|first|last|surname)\b/i.test(combined)) {
      return { skip: true, reason: 'Arabic script name field (optional unless Arabic saved)' };
    }

    // 1C. Recall user's verified Cross-Site Form Memory for this ATS domain + field label
    const memHit = lookupFormMemory(field, formMemory, state?.hostUrl || '');
    if (memHit) return memHit;

    // 2. Social & portfolio URLs MUST match before Work/Education date or generic rules
    if (/\blinkedin\b/i.test(combined)) {
      usedLinks.add('linkedin');
      return { value: links.linkedin || '', source: 'profile.links.linkedin' };
    }
    if (/\b(github|portfolio|personal site|website|links?\b)\b/i.test(combined)) {
      if (/\bgithub\b/i.test(combined) && !usedLinks.has('github') && links.github) {
        usedLinks.add('github');
        return { value: links.github, source: 'profile.links.github' };
      }
      if (/\b(ai|llm|rag|agent|ml|architecture)\b/i.test(combined) && !usedLinks.has('portfolio') && links.portfolio) {
        usedLinks.add('portfolio');
        return { value: links.portfolio, source: 'profile.links.portfolio' };
      }
      if (!usedLinks.has('portfolio') && links.portfolio) {
        usedLinks.add('portfolio');
        return { value: links.portfolio, source: 'profile.links.portfolio' };
      }
      if (!usedLinks.has('github') && links.github) {
        usedLinks.add('github');
        return { value: links.github, source: 'profile.links.github' };
      }
      return { skip: true, reason: 'All portfolio/GitHub links already filled' };
    }

    // 3. Contact & Identity (explicit non-company / non-school identifiers)
    if (/\b(first\s*name|given\s*name)\b/i.test(combined)) return { value: profile.firstName || '', source: 'profile.firstName' };
    if (/\b(last\s*name|family\s*name|surname)\b/i.test(combined)) return { value: profile.lastName || '', source: 'profile.lastName' };
    if (/^full\s*name$|^name$/i.test(label.trim())) return { value: profile.name || '', source: 'profile.name' };
    if (/\be-?mail\b/i.test(combined)) return { value: profile.email || '', source: 'profile.email' };
    if (/\b(country\s*(?:phone|dial|calling)?\s*code|dial(?:ing)?\s*code|phone\s*code|area\s*code|isd\s*code)\b/i.test(combined)) {
      const code = String(profile.phoneCountryCode || (String(profile.phone || '').match(/^\+\d{1,4}/)?.[0]) || '+971').trim();
      return { value: isNum ? code.replace(/\D/g, '') : code, source: 'profile.phoneCountryCode' };
    }
    if (/\b(phone|mobile|cell|telephone|whatsapp)\b/i.test(combined)) {
      const wantsLocalOnly = /\b(local|without\s+code|number\s+only|subscriber)\b/i.test(combined);
      const localNum = String(profile.phoneLocal || '').trim();
      const rawPhone = String(wantsLocalOnly && localNum ? localNum : (profile.phone || (profile.phoneCountryCode && localNum ? `${profile.phoneCountryCode} ${localNum}` : localNum)));
      return { value: isNum ? rawPhone.replace(/\D/g, '') : rawPhone, source: 'profile.phone' };
    }
    if (/\b(nationality|citizenship|citizen\s+of)\b/i.test(combined) && profile.nationality) {
      return { value: String(profile.nationality), source: 'profile.nationality' };
    }
    if (/\b(date\s*of\s*birth|birth\s*date|\bdob\b)\b/i.test(combined) && profile.dateOfBirth) {
      return { value: String(profile.dateOfBirth), source: 'profile.dateOfBirth' };
    }
    if (/\bgender\b/i.test(combined) && profile.gender) {
      return { value: String(profile.gender), source: 'profile.gender' };
    }
    if (/\b(street|address\s*line\s*1|mailing\s*address|home\s*address|current\s*address|residential\s*address|physical\s*address|^address$)\b/i.test(label.trim()) || /\b(address\s*line\s*1|street\s*address|residential\s*address)\b/i.test(combined)) {
      if (profile.address) return { value: String(profile.address), source: 'profile.address' };
    }
    if (/\b(address\s*line\s*2|apartment|apt\b|suite|flat\s*(?:no|number)?|unit\s*(?:no|number)?)\b/i.test(combined) && profile.addressLine2) {
      return { value: String(profile.addressLine2), source: 'profile.addressLine2' };
    }
    if (/\b(postal\s*code|zip\s*(?:code)?|post\s*code|pincode|pin\s*code)\b/i.test(combined) && profile.postalCode) {
      return { value: String(profile.postalCode), source: 'profile.postalCode' };
    }
    if (/\b(state|emirate|province)\b/i.test(combined) && (profile.state || profile.city)) {
      return { value: String(profile.state || profile.city || 'Dubai'), source: 'profile.state' };
    }

    // 4. Strict date matchers (avoid false hits on words like "to" inside "Link to your profile")
    const isStartDate = /\b(start\s*date|from\s*date|start\s*month|start\s*year)\b|^(start|from)$/i.test(label.trim());
    const isEndDate = /\b(end\s*date|to\s*date|end\s*month|end\s*year|graduat\w*\s*date)\b|^(end|to|until)$/i.test(label.trim());

    // 5. Education section & fields
    const inEdu = /\b(education|academic)\b/i.test(section) || /\b(school|university|college|institute|faculty|major|degree|gpa|graduation)\b/i.test(combined);
    if (inEdu) {
      if (/\b(school|university|college|institution)\b/i.test(combined)) {
        return { value: edu.school || '', source: 'profile.education.school' };
      }
      if (/\b(faculty|major|field of study|specialization|branch|discipline|department)\b/i.test(combined)) {
        return { value: edu.faculty || '', source: 'profile.education.faculty' };
      }
      if (/\bdegree\b/i.test(combined)) {
        return { value: edu.degree || '', source: 'profile.education.degree' };
      }
      if (isStartDate) {
        return { value: formatDateForField(edu.startDate, placeholder), source: 'profile.education.startDate' };
      }
      if (isEndDate) {
        return { value: formatDateForField(edu.endDate, placeholder), source: 'profile.education.endDate' };
      }
    }

    // 6. Work experience section & fields (never treat "Show us your work" as Work Experience)
    const inWork = (/\b(work\s*experience|employment|career\s*history|experience)\b/i.test(section) && !/show us your work/i.test(section)) ||
      /\b(company(\s*name)?|employer|job\s*title|position|responsibilities)\b/i.test(combined) ||
      /^title$|^description$/i.test(label.trim());
    if (inWork && !/\b(school|university|college)\b/i.test(combined)) {
      if (/\b(company(\s*name)?|employer|organization)\b/i.test(combined)) {
        return { value: exp.company || '', source: 'profile.experience.company' };
      }
      if (/^title$|\b(job\s*title|role|position|designation)\b/i.test(label.trim())) {
        return { value: exp.role || '', source: 'profile.experience.role' };
      }
      if (isStartDate) {
        return { value: formatDateForField(exp.startDate, placeholder), source: 'profile.experience.startDate' };
      }
      if (isEndDate) {
        return { value: formatDateForField(exp.endDate, placeholder), source: 'profile.experience.endDate' };
      }
      if (/\b(description|responsibilit|summary of role|duties|achievements)\b/i.test(combined)) {
        return { value: exp.summary || (exp.highlights || []).slice(0, 3).join(' '), source: 'profile.experience.summary' };
      }
    }

    // 6B. Referral / "How did you hear about us" / "If you answered ..., please specify here" fields
    if (/\b(if\s+you\s+answered|please\s+specify\s+(?:here|below|details)|how\s+did\s+you\s+(?:hear|find|learn|come\s+across)|where\s+did\s+you\s+(?:hear|find|learn|see)|referral\s+source|referred\s+(?:by|you)|referrer|employee\s+referral)\b/i.test(combined)) {
      if (field.tag === 'select' || field.tag === 'combobox' || field.type === 'radio') {
        const opts = Array.isArray(field.options) ? field.options : [];
        const liOpt = opts.find((o) => /linkedin/i.test(String(o.text || o.value || '')));
        if (liOpt) return { value: liOpt.text || liOpt.value, source: 'referral.option' };
        const jbOpt = opts.find((o) => /job\s*board|career|website|online|other/i.test(String(o.text || o.value || '')));
        if (jbOpt) return { value: jbOpt.text || jbOpt.value, source: 'referral.option' };
      }
      if (/\b(referrer'?s?\s+name|employee\s+(?:name|email|id)|who\s+referred)\b/i.test(combined) && !/other|event/i.test(combined)) {
        return { value: 'N/A', source: 'referral.na' };
      }
      return { value: 'LinkedIn', source: 'referral.linkedin' };
    }

    // 7. Location & Screening
    const hasYesNoOpts = Array.isArray(field.options) && field.options.some((o) => /^yes$/i.test(String(o.text || o.value || '').trim()));
    if (/\b(based\s+in\s+(?:dubai|uae|abu\s*dhabi|emirates)|currently\s+(?:based|located|living)\s+in|able\s+to\s+relocate|willing\s+to\s+relocate|open\s+to\s+relocat(?:ing|ion)|commute|relocat(?:e|ion))\b/i.test(combined)) {
      if (field.tag === 'select' || field.tag === 'combobox' || field.type === 'radio' || hasYesNoOpts) {
        return { value: 'Yes', source: 'profile.location.yes' };
      }
      return { value: `Yes — currently based in ${profile.city || profile.location || 'Dubai, UAE'} (immediate joiner).`, source: 'profile.location' };
    }
    if (/\b(country|region)\b/i.test(combined)) return { value: profile.country || 'United Arab Emirates', source: 'profile.country' };
    if (/\b(city|location)\b/i.test(combined)) return { value: profile.city || profile.location || 'Dubai, UAE', source: 'profile.city' };
    if (/\b(years of experience|how many years|total experience)\b/i.test(combined)) {
      return { value: String(prefs.yearsOfExperience || '3'), source: 'profile.preferences.yearsOfExperience' };
    }
    if (/\b(notice period|how soon|availability to join|immediately available|start\s+immediately)\b/i.test(combined)) {
      if (field.type === 'radio' || hasYesNoOpts) return { value: 'Yes', source: 'profile.preferences.noticePeriod' };
      if (field.tag === 'select' || field.tag === 'combobox') return { value: 'Immediate', source: 'profile.preferences.noticePeriod' };
      return { value: isNum ? '0' : (prefs.noticePeriod || 'Immediate (0 days)'), source: 'profile.preferences.noticePeriod' };
    }
    if (/\b(current.*salary|present.*salary|last\s+drawn\s+salary)\b/i.test(combined)) {
      const annual = /annual|year|ctc/i.test(combined);
      const curMo = prefs.currentSalaryMonthly || '';
      const curYr = prefs.currentSalaryAnnual || (curMo ? String(Number(curMo) * 12) : '');
      if (curMo || curYr) return { value: String(annual ? (curYr || curMo) : (curMo || curYr)), source: 'profile.preferences.currentSalary' };
    }
    if (/\b(expected.*salary|desired.*salary|compensation)\b/i.test(combined)) {
      const annual = /annual|year|ctc/i.test(combined);
      return { value: String(annual ? (prefs.expectedSalaryAnnual || '168000') : (prefs.expectedSalaryMonthly || '14000')), source: 'profile.preferences.salary' };
    }
    if (/\b(driving\s+licen[cs]e|driver'?s?\s+licen[cs]e|uae\s+licen[cs]e)\b/i.test(combined) && prefs.drivingLicense) {
      const dl = String(prefs.drivingLicense);
      if (field.tag === 'select' || field.tag === 'combobox' || field.type === 'radio' || hasYesNoOpts) {
        return { value: /^yes|valid|uae/i.test(dl) ? 'Yes' : 'No', source: 'profile.preferences.drivingLicense' };
      }
      return { value: dl, source: 'profile.preferences.drivingLicense' };
    }
    if (/\b(languages?\s*(?:known|spoken)?|english\s+proficiency)\b/i.test(combined) && (prefs.languages || prefs.englishLevel)) {
      return { value: String(prefs.languages || prefs.englishLevel), source: 'profile.preferences.languages' };
    }
    if (/\b(require sponsorship|need.*visa sponsorship|need sponsorship)\b/i.test(combined)) {
      return { value: 'No', source: 'profile.preferences.visaStatus' };
    }
    if (/\b(authorized|eligible to work|visa status|work permit|residing in|valid\s+uae\s+visa|right\s+to\s+work)\b/i.test(combined)) {
      if (field.tag === 'select' || field.tag === 'combobox' || field.type === 'radio' || hasYesNoOpts) return { value: 'Yes', source: 'profile.preferences.visaStatus' };
      return { value: prefs.visaStatus || 'UAE Residence Visa (Authorized)', source: 'profile.preferences.visaStatus' };
    }

    return null;
  }

  return {
    formatDateForField,
    matchProfileField
  };
}));
