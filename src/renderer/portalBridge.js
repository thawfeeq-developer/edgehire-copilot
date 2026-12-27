/**
 * Executes DOM extraction, React/ARIA-safe field pre-fill (inputs, selects, radios, comboboxes),
 * and automatic Submit/confirmation detection inside a portal <webview>.
 */
window.PortalBridge = {
  async _runAllFrames(webview, code) {
    if (!webview) throw new Error('No active portal tab.');
    if (window.copilotAPI?.evalFrames && typeof webview.getWebContentsId === 'function') {
      try {
        const res = await window.copilotAPI.evalFrames(webview.getWebContentsId(), code);
        if (Array.isArray(res) && res.length) return res;
      } catch {}
    }
    const single = await webview.executeJavaScript(code);
    return [{ frameId: 0, frameUrl: '', isMain: true, result: single }];
  },

  async extractPage(webview) {
    if (!webview) throw new Error('No active portal tab.');
    const frames = await this._runAllFrames(webview, `(() => {
      const title = document.title || '';
      const url = location.href || '';
      const isGmail = location.hostname.toLowerCase().includes('mail.google.com');
      const isVisEl = (el) => {
        if (!el || !el.getBoundingClientRect) return false;
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return r.width > 120 && r.height > 60 && st.display !== 'none' && st.visibility !== 'hidden';
      };
      const modalRoot = [...document.querySelectorAll('[role="dialog"], [aria-modal="true"], .modal.is-open, .modal.open, .jobs-easy-apply-modal, [class*="job-modal"], [id*="jobModal"], [id*="viewJob"], [id*="view_job"], [data-testid*="job-detail"]')]
        .filter((el) => isVisEl(el) && (el.innerText || '').trim().length >= 120)
        .sort((a, b) => {
          const jdRe = /job\\s+description|about\\s+the\\s+(?:job|role)|responsibilities|requirements|qualifications/i;
          const aScore = (jdRe.test(a.innerText || '') ? 10000 : 0) + (a.innerText || '').trim().length;
          const bScore = (jdRe.test(b.innerText || '') ? 10000 : 0) + (b.innerText || '').trim().length;
          return bScore - aScore;
        })[0] || null;
      const detailSelectors = '.jobs-search__job-details, .jobs-details__main-content, .scaffold-layout__detail, [class*="job-details"], [data-view-name*="job-detail"], .jobsearch-ViewJobLayout, #jobsearch-ViewjobPaneWrapper, .jd-container, [data-testid="job-details"], #application_form, #grnhse_app, [class*="job-description"], [id*="jobDescription"], [id*="job_description"]';
      const detailCandidate = [...document.querySelectorAll(detailSelectors)]
        .find((el) => isVisEl(el) && (el.innerText || '').trim().length >= 100) ||
        [...document.querySelectorAll('form[action*="apply"], #application_form form, main form')]
          .find((el) => isVisEl(el) && (el.innerText || '').trim().length >= 120) ||
        null;
      const detailRoot = modalRoot || detailCandidate ||
        (() => {
          const aboutHeading = [...document.querySelectorAll('h1, h2, h3, p, span, strong')].find((n) => isVisEl(n) && /^(about\\s+the\\s+job|job\\s+description|about\\s+the\\s+role|role\\s+overview|what\\s+you(?:'ll|\\s+will)\\s+do)$/i.test((n.innerText || '').trim()));
          let cur = aboutHeading;
          while (cur && cur !== document.body && cur.parentElement && cur.parentElement !== document.body) {
            const len = (cur.innerText || '').trim().length;
            if (len >= 220 && len <= 16000 && cur.querySelector?.('h1, h2')) return cur;
            cur = cur.parentElement;
          }
          const wrap = aboutHeading?.closest?.('[role="dialog"], [aria-modal="true"], [class*="modal"], .card, section, article, main, [role="main"]');
          return (wrap && (wrap.innerText || '').trim().length >= 100) ? wrap : null;
        })();
      const specific = isGmail
        ? document.querySelector('[role="main"] .a3s, [role="main"] [data-message-id], [role="main"]')
        : detailRoot;
      const main = specific || document.querySelector('main, [role="main"]') || document.body;
      const subjectEl = isGmail ? document.querySelector('h2[data-thread-perm-id], [role="main"] h2') : null;
      const gmailHeader = subjectEl ? ('Subject: ' + subjectEl.innerText.trim() + '\\n') : '';
      const pageHeadRaw = (!isGmail && !specific && document.body) ? String(document.body.innerText || '').slice(0, 1400) : '';
      let mainTxt = main ? (main.innerText || '') : (document.body?.innerText || '');
      if (mainTxt.trim().length < 80 && document.body?.innerText) {
        mainTxt = document.body.innerText;
      }
      const combinedTxt = (pageHeadRaw && main !== document.body && !mainTxt.includes(pageHeadRaw.slice(0, 120)))
        ? (pageHeadRaw + '\\n\\n' + mainTxt)
        : mainTxt;
      const text = (gmailHeader + combinedTxt).replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 7500);
      const hasPassword = document.querySelectorAll('input[type="password"]').length > 0;
      const isSearchUrl = /linkedin\\.com\\/jobs\\/?$|linkedin\\.com\\/jobs\\/search|linkedin\\.com\\/search\\/|indeed\\.com\\/jobs|bayt\\.com\\/en\\/.*\\/jobs|naukrigulf\\.com\\/.*jobs-in-|naukrigulf\\.com\\/?$/i.test(url);
      const hasApplyModal = Boolean(document.querySelector('.jobs-easy-apply-modal, .ashby-application-form-container, #ia-container, [data-testid="ia-container"], #application_form, form[action*="apply"]'));
      const searchScope = specific || document;
      const activeCompanyEl = searchScope.querySelector('.job-details-jobs-unified-top-card__company-name, .jobs-unified-top-card__company-name, [data-testid="inlineHeader-companyName"], [class*="top-card"] [class*="company-name"], .info-org, .jb-company, [class*="company-name"], [data-automation-id*="company"]') ||
        [...searchScope.querySelectorAll('a[href*="/company/"], a[href*="/companies/"]')].find((a) => {
          const t = (a.innerText || '').trim();
          return t.length >= 2 && t.length <= 70 && !/linkedin|bayt|followers|employees|alumni/i.test(t);
        }) ||
        [...document.querySelectorAll('a[href*="/company/"]')].find((a) => {
          if (a.closest('[class*="search-results"], [class*="jobs-list"]')) return false;
          const r = a.getBoundingClientRect();
          const t = (a.innerText || '').trim();
          return r.left > 260 && t.length >= 2 && t.length <= 70 && !/linkedin|followers|employees|alumni/i.test(t);
        });
      const activeRoleEl = searchScope.querySelector('.job-details-jobs-unified-top-card__job-title, .jobs-unified-top-card__job-title, [data-testid="jobsearch-JobInfoHeader-title"], .jd-header-title, .app-title, h1, h2');
      const activeCompany = (activeCompanyEl?.innerText || '').split('\\n')[0].trim().slice(0, 80);
      const rawActiveRole = (activeRoleEl?.innerText || '').split('\\n')[0].trim().slice(0, 120);
      const badRoleRe = /^(\\d+\\s+notifications?|thank\\s+you\\s+for\\s+applying\\.?|application\\s+(?:submitted|received)|careers\\s+at\\b|jobs\\s+at\\b|linkedin|sign\\s+in|messaging)$/i;
      const activeRole = badRoleRe.test(rawActiveRole) ? '' : rawActiveRole;
      const hirerLinks = [...document.querySelectorAll('.hirer-card__hirer-information a[href*="/in/"], .jobs-poster__name a[href*="/in/"], [data-view-name*="hirer"] a[href*="/in/"], .job-details-jobs-unified-top-card__container a[href*="/in/"]')];
      const hiringTeam = [];
      const seenHirers = new Set();
      for (const a of hirerLinks.slice(0, 4)) {
        const profUrl = (a.href || '').split('?')[0];
        if (!profUrl || seenHirers.has(profUrl)) continue;
        seenHirers.add(profUrl);
        const wrap = a.closest('.hirer-card__hirer-information, [class*="hirer-card"], li, div') || a.parentElement;
        const lines = (wrap?.innerText || a.innerText || '').split('\\n').map((s) => s.trim()).filter(Boolean);
        const name = (lines[0] || a.innerText || '').replace(/\\s*•.*$/, '').trim().slice(0, 60);
        const roleTxt = (lines[1] || 'Job Poster / Hiring Team').slice(0, 80);
        if (name && name.length >= 2) hiringTeam.push({ name, role: roleTxt, profileUrl: profUrl });
      }
      const mailtoEmails = [...document.querySelectorAll('a[href^="mailto:"]')].map((a) => (a.getAttribute('href') || '').replace(/^mailto:/i, '').split('?')[0].trim()).filter(Boolean);
      const queryAllDeep = (sel, root = document, out = []) => {
        if (!root || !root.querySelectorAll) return out;
        try { for (const node of root.querySelectorAll(sel)) out.push(node); } catch {}
        try {
          for (const host of root.querySelectorAll('*')) {
            if (host.shadowRoot) queryAllDeep(sel, host.shadowRoot, out);
          }
        } catch {}
        return out;
      };
      const isLinkedIn = location.hostname.toLowerCase().includes('linkedin.com');
      let linkedInChat = null;
      if (isLinkedIn) {
        const candidates = queryAllDeep('div.msg-form__contenteditable, [contenteditable="true"], [role="textbox"], textarea').filter((el) => {
          const r = el.getBoundingClientRect();
          if (r.width < 100 || r.height < 22) return false;
          if (el.closest('header, nav, .search-global-typeahead')) return false;
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden') return false;
          const attrs = ((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('aria-placeholder') || '') + ' ' + (el.getAttribute('data-placeholder') || '') + ' ' + (el.getAttribute('placeholder') || '') + ' ' + (el.className || '')).toLowerCase();
          const wrap = el.closest('.msg-form, .msg-overlay-conversation-bubble, .msg-convo-wrapper, .msg-thread, [role="dialog"], form, section, aside')
            || el.parentElement?.parentElement?.parentElement?.parentElement
            || el.parentElement?.parentElement;
          const wrapTxt = (wrap?.innerText || '').toLowerCase();
          return /msg-form__contenteditable|write a message|type a message/i.test(attrs) ||
            (Boolean(el.closest('.msg-overlay-conversation-bubble, .msg-convo-wrapper, .msg-form, .msg-thread')) && !/search/i.test(attrs)) ||
            ((wrapTxt.includes('write a message') || (wrapTxt.includes('new message') && wrapTxt.includes('send'))) && wrapTxt.length < 3200);
        });
        const activeBox = candidates[candidates.length - 1] || null;
        if (activeBox) {
          const rootScope = activeBox.closest('.msg-overlay-conversation-bubble, .msg-convo-wrapper, .msg-thread, [role="dialog"], section')
            || (activeBox.getRootNode && activeBox.getRootNode() !== document ? activeBox.getRootNode() : null)
            || document;
          const qScope = (sel) => {
            try { return rootScope.querySelector(sel); } catch { return null; }
          };
          const pillEl = qScope('.msg-connections-typeahead__added-recipients .artdeco-pill__text, .artdeco-pill__text, [data-test-pill]');
          const cardProfileEl = qScope('.msg-s-profile-card a[href*="/in/"], .msg-s-profile-card h2, .msg-s-profile-card strong');
          const nameEl = qScope('.msg-entity-lockup__entity-title, .msg-overlay-bubble-header__title a[href*="/in/"], .msg-overlay-bubble-header__title');
          const headEl = qScope('.msg-s-profile-card__headline, .msg-entity-lockup__entity-subtitle, .artdeco-entity-lockup__subtitle');
          const rawBubbleTxt = (rootScope.innerText || rootScope.host?.innerText || activeBox.parentElement?.parentElement?.innerText || '');
          const bubbleTxtLines = rawBubbleTxt.split('\\n').map((s) => s.trim()).filter(Boolean);
          const badNameRe = /^(new message|write a message|minimize|maximize|close|gif|send|open|messaging|compose|remove|attach|add people|add a recipient|focused|other|search)$/i;
          const cleanName = (s) => String(s || '')
            .replace(/\\s*[·•]\\s*(?:1st|2nd|3rd).*$/i, '')
            .replace(/\\.\\.\\.+$/, '')
            .replace(/\\s*\\([^)]*\\)\\s*$/, '')
            .replace(/\\n/g, ' ')
            .trim();
          let recipientName = cleanName(cardProfileEl?.innerText || nameEl?.innerText || pillEl?.innerText || '');
          if (!recipientName || badNameRe.test(recipientName) || /\\bminimize\\b|\\bmaximize\\b|\\bclose\\b/i.test(recipientName)) {
            recipientName = '';
          }
          if ((!recipientName || recipientName.endsWith('…')) && /^\\/in\\//.test(location.pathname)) {
            const pageH1 = cleanName(document.querySelector('h1')?.innerText || '');
            if (pageH1 && !badNameRe.test(pageH1)) recipientName = pageH1;
          }
          if (!recipientName) {
            const lineHit = bubbleTxtLines.find((l) => {
              const c = cleanName(l);
              return c.length >= 3 && c.length <= 65 && !badNameRe.test(c) && !/\\b(minimize|maximize|close|write a message|new message|remove)\\b/i.test(c) && !/\\d+(?:st|nd|rd|th)$/i.test(c);
            });
            if (lineHit) recipientName = cleanName(lineHit);
          }
          let recipientHeadline = (headEl?.innerText || '').replace(/\\n/g, ' ').trim();
          if (!recipientHeadline && bubbleTxtLines.length >= 2) {
            const nameIdx = bubbleTxtLines.findIndex((l) => recipientName && l.includes(recipientName.slice(0, 8)));
            if (nameIdx >= 0 && bubbleTxtLines[nameIdx + 1] && !/write a message/i.test(bubbleTxtLines[nameIdx + 1])) {
              recipientHeadline = bubbleTxtLines[nameIdx + 1];
            }
          }
          if (!recipientHeadline && /^\\/in\\//.test(location.pathname)) {
            recipientHeadline = (document.querySelector('.text-body-medium.break-words, [data-generated-suggestion-target] ~ .text-body-medium')?.innerText || '').trim();
          }
          linkedInChat = {
            recipientName: recipientName.slice(0, 80),
            recipientHeadline: recipientHeadline.slice(0, 160),
            threadPreview: bubbleTxtLines.slice(0, 12).join(' | ').slice(0, 500)
          };
        }
      }
      const isConfirmationScreen = /\\/(?:confirmation|thank[-_]?you|thanks|submitted|success|applied|complete)\\b/i.test(url) ||
        (/application\\s+success|thank(?:s|\\s+you)\\s+for\\s+(?:applying|your\\s+application)|your\\s+application\\s+(?:was|has\\s+been)\\s+(?:sent|submitted|received)|we(?:'ll|\\s+will)\\s+review\\s+your\\s+application/i.test(text) && !isSearchUrl);
      const hasForm = !isGmail && !hasPassword && !isConfirmationScreen && (!isSearchUrl || hasApplyModal) && queryAllDeep('form textarea, form input:not([type="hidden"]):not([type="search"]), input[type="email"], input[type="text"], [data-edgehire-idx], .ashby-application-form-container, .jobs-easy-apply-modal, #application_form').length >= 2;
      return { title, url, text, hasForm, isGmail, hasLinkedInChat: Boolean(linkedInChat), linkedInChat, isSearchUrl, isConfirmationScreen, activeCompany, activeRole, hiringTeam, pageEmails: mailtoEmails.slice(0, 4) };
    })()`).catch(() => []);
    const main = (frames.find((f) => f.isMain) || frames[0])?.result || { title: '', url: '', text: '', hasForm: false, isGmail: false, isSearchUrl: false, isConfirmationScreen: false, activeCompany: '', activeRole: '', hiringTeam: [], pageEmails: [] };
    const subWithForm = frames.find((f) => !f.isMain && (f.result?.hasForm || /greenhouse|lever|ashby|workday|smartrecruiters/i.test(f.frameUrl || '')));
    const subWithJd = frames.find((f) => !f.isMain && f.result?.text && f.result.text.length >= 220 && /job\\s+description|responsibilities|requirements|qualifications|about\\s+the\\s+(?:role|job)/i.test(f.result.text));
    const subConfirmed = frames.find((f) => !f.isMain && f.result?.isConfirmationScreen);
    if (subWithForm?.result) {
      main.hasForm = main.hasForm || subWithForm.result.hasForm;
      if (subWithForm.result.text && (!main.text || main.text.length < 300 || !/first name|resume/i.test(main.text))) {
        main.text = ((main.text || '') + '\\n' + subWithForm.result.text).trim().slice(0, 7500);
      }
      if (!main.activeRole && subWithForm.result.activeRole) main.activeRole = subWithForm.result.activeRole;
      if (subWithForm.result.pageEmails?.length) {
        main.pageEmails = [...new Set([...(main.pageEmails || []), ...subWithForm.result.pageEmails])].slice(0, 4);
      }
    }
    if (subWithJd?.result && (!main.text || main.text.length < 220)) {
      main.text = subWithJd.result.text.trim().slice(0, 7500);
      if (!main.activeRole && subWithJd.result.activeRole) main.activeRole = subWithJd.result.activeRole;
      if (!main.activeCompany && subWithJd.result.activeCompany) main.activeCompany = subWithJd.result.activeCompany;
    }
    if (subConfirmed) main.isConfirmationScreen = true;
    const subWithChat = frames.find((f) => !f.isMain && f.result?.hasLinkedInChat);
    if (subWithChat?.result) {
      main.hasLinkedInChat = true;
      main.linkedInChat = subWithChat.result.linkedInChat || main.linkedInChat;
    }
    return main;
  },

  async scanQuestions(webview) {
    if (!webview) throw new Error('No active portal tab.');
    const frames = await this._runAllFrames(webview, `(() => {
      const selector = 'textarea, select, input[type="text"], input[type="number"], input[type="email"], input[type="tel"], input[type="url"], input[type="date"], input[type="month"], input:not([type]), input[type="checkbox"], fieldset, [role="radiogroup"], [role="combobox"], button[aria-haspopup="listbox"], button[data-automation-id*="select"], [data-automation-id="selectWidget"], [contenteditable="true"], [role="textbox"]';
      const queryAllDeep = (sel, root = document, out = []) => {
        if (!root || !root.querySelectorAll) return out;
        try { for (const node of root.querySelectorAll(sel)) out.push(node); } catch {}
        try {
          for (const host of root.querySelectorAll('*')) {
            if (host.shadowRoot) queryAllDeep(sel, host.shadowRoot, out);
          }
        } catch {}
        return out;
      };
      const nodes = queryAllDeep(selector);
      window.__edgehireFieldRefs = {};
      const results = [];
      const seen = new Set();
      const capturedGroups = [];
      let idx = 0;

      function findSectionTitle(el) {
        let cur = el.parentElement || el.getRootNode()?.host;
        while (cur && cur !== document.body) {
          const heading = cur.querySelector?.('h1, h2, h3, h4, .section-title');
          if (heading && heading.innerText.trim().length > 2 && heading.innerText.trim().length < 50) {
            return heading.innerText.trim();
          }
          cur = cur.parentElement || cur.getRootNode()?.host;
        }
        return '';
      }

      for (const el of nodes) {
        if (seen.has(el)) continue;
        seen.add(el);

        if (el.tagName === 'FIELDSET' || el.getAttribute('role') === 'radiogroup') {
          if (capturedGroups.some((g) => g.contains(el) || el.contains(g))) continue;
          const radios = [...el.querySelectorAll('input[type="radio"]')];
          const pillBtns = [...el.querySelectorAll('[role="radio"], button')].filter((b) => {
            const txt = (b.innerText || b.getAttribute('aria-label') || '').trim();
            return txt.length >= 1 && txt.length <= 50;
          });
          if (radios.length > 0 || pillBtns.length >= 2) {
            capturedGroups.push(el);
            const labelledById = el.getAttribute('aria-labelledby');
            const labelledEl = labelledById ? document.getElementById(labelledById) : null;
            const outerEntry = el.closest('[class*="fieldEntry"], [class*="form-field"], [class*="question"], .form-group') || el.parentElement;
            const outerLbl = outerEntry?.querySelector('label, [class*="question-title"], [class*="label"], legend, p');
            const legend = labelledEl?.innerText?.trim() ||
              el.getAttribute('aria-label')?.trim() ||
              el.querySelector('legend, label, span, p')?.innerText?.trim() ||
              (outerLbl && !el.contains(outerLbl) ? outerLbl.innerText.trim() : '') ||
              'Choice';
            const opts = radios.length > 0
              ? radios.map((r) => ({
                  value: r.value,
                  text: (r.closest('label')?.innerText || document.querySelector('label[for="' + CSS.escape(r.id) + '"]')?.innerText || r.value).trim()
                }))
              : pillBtns.map((b) => ({
                  value: (b.innerText || b.getAttribute('aria-label') || '').trim(),
                  text: (b.innerText || b.getAttribute('aria-label') || '').trim()
                }));
            const currentRadio = radios.find((r) => r.checked)?.value ||
              pillBtns.find((b) => b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-pressed') === 'true')?.innerText?.trim() || '';
            el.dataset.edgehireIdx = String(idx);
            if (window.__edgehireFieldRefs) window.__edgehireFieldRefs[idx] = el;
            results.push({
              index: idx,
              tag: 'fieldset',
              type: 'radio',
              name: radios[0]?.name || '',
              placeholder: '',
              section: findSectionTitle(el),
              label: legend.replace(/\\s+/g, ' ').replace(/\\*+$/, '').trim().slice(0, 420),
              required: Boolean(el.querySelector('[required]') || el.getAttribute('aria-required') === 'true' || /\\*/.test(legend)),
              maxLength: 0,
              maxWords: 0,
              options: opts,
              currentValue: currentRadio
            });
            idx++;
          }
          continue;
        }

        const rect = el.getBoundingClientRect();
        if (rect.width < 12 || rect.height < 12) continue;

        const isRichText = Boolean(
          (el.isContentEditable || el.getAttribute('contenteditable') === 'true' || el.getAttribute('role') === 'textbox') &&
          el.tagName !== 'TEXTAREA' &&
          el.tagName !== 'INPUT'
        );
        if (isRichText) {
          if (el.tagName === 'BODY' || rect.height < 28 || el.closest('[role="toolbar"], .ql-toolbar')) continue;
          if (el.parentElement?.closest('[contenteditable="true"], [role="textbox"]')) continue;
        }

        const isAriaCombo = !isRichText && (el.getAttribute('role') === 'combobox' || el.getAttribute('aria-haspopup') === 'listbox' || /select/i.test(el.getAttribute('data-automation-id') || '')) && el.tagName !== 'SELECT';
        const type = isRichText ? 'richtext' : (isAriaCombo ? 'combobox' : (el.getAttribute('type') || 'text').toLowerCase());
        const name = el.getAttribute('name') || el.id || el.getAttribute('data-automation-id') || '';
        const placeholder = el.getAttribute('placeholder') || el.getAttribute('data-placeholder') || '';
        const ariaLbl = el.getAttribute('aria-label') || '';
        const inSearchChrome = Boolean(el.closest('header, nav, [role="search"], .jobs-search-box, .yosegi-InlineWhatWhere, #jobsearch, [class*="search-bar"]'));
        if (inSearchChrome || /search|filter|keyword|query|text-input-what|text-input-where|job\\s*title,\\s*keywords|city,\\s*state/i.test(name + ' ' + placeholder + ' ' + ariaLbl)) {
          if (type !== 'checkbox') continue;
        }

        let label = '';
        const rootNode = el.getRootNode ? el.getRootNode() : document;
        const shadowHost = rootNode && rootNode.host ? rootNode.host : null;
        if (el.id) {
          const lbl = (rootNode.querySelector ? rootNode.querySelector('label[for="' + CSS.escape(el.id) + '"]') : null) ||
            document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
          if (lbl) label = lbl.innerText.trim();
        }
        if (!label && el.getAttribute('aria-labelledby')) {
          const ids = el.getAttribute('aria-labelledby').split(/\\s+/).filter(Boolean);
          const parts = ids.map((idRef) => document.getElementById(idRef)?.innerText?.trim()).filter(Boolean);
          if (parts.length) label = parts.join(' ');
        }
        if (!label) label = el.getAttribute('aria-label') || '';
        if (!label && shadowHost) {
          label = shadowHost.getAttribute('label') || shadowHost.getAttribute('aria-label') || shadowHost.getAttribute('data-label') || '';
          if (!label) {
            const hostLbl = shadowHost.querySelector?.('label, [slot="label"], .label, span') || rootNode.querySelector?.('label, [class*="label"], span');
            if (hostLbl && !hostLbl.contains(el)) label = (hostLbl.innerText || '').trim();
          }
          if (!label && shadowHost.parentElement) {
            const wrapLbl = shadowHost.closest?.('[class*="field"], [class*="form-item"], div')?.querySelector?.('label, [class*="label"]');
            if (wrapLbl && !wrapLbl.contains(shadowHost)) label = (wrapLbl.innerText || '').trim();
          }
        }
        if (!label) {
          const group = el.closest?.('[data-automation-id*="formField"], .fb-dash-form-element, .ia-Questions-item, .form-group, [class*="form-item"], [class*="field"], [class*="question"], fieldset');
          const cand = group?.querySelector('label, [data-automation-id*="formLabel"], [data-automation-id*="label"], legend, [class*="label"], [class*="question"]');
          if (cand && cand !== el && !cand.contains(el) && !cand.contains(group)) {
            label = cand.innerText.trim();
          }
        }
        if (!label && isRichText) {
          let probe = el.closest?.('.ql-container, .ProseMirror-wrapper, [class*="editor"]') || el;
          for (let depth = 0; depth < 5 && probe && !label; depth++) {
            let sib = probe.previousElementSibling;
            while (sib) {
              const t = (sib.innerText || '').replace(/\\s+/g, ' ').trim();
              if (t && t.length >= 6 && t.length <= 240 && !/^(question|normal|bold|italic)$/i.test(t) && !sib.classList?.contains('ql-toolbar')) {
                label = t.replace(/^question\\s+/i, '').trim();
                break;
              }
              sib = sib.previousElementSibling;
            }
            probe = probe.parentElement;
          }
        }
        if (!label && placeholder) label = placeholder;

        if (/start\\s*&\\s*end|start\\s*and\\s*end/i.test(label)) {
          const group = el.closest('[class*="form-item"], [class*="field"], div')?.parentElement || el.parentElement;
          const siblingInputs = group ? [...group.querySelectorAll('input')] : [];
          const pos = siblingInputs.indexOf(el);
          label = pos === 0 ? 'Start date' : (pos === 1 ? 'End date' : label);
        }

        const section = findSectionTitle(el);
        const cleanLabel = (label || placeholder || name || (isRichText ? 'Open-Ended Response ' + (idx + 1) : 'Field ' + (idx + 1))).replace(/\\s+/g, ' ').replace(/\\*+$/, '').trim().slice(0, 420);
        const options = el.tagName === 'SELECT' ? [...el.options].map((o) => ({ value: o.value, text: o.text.trim() })) : [];

        const attrMax = (el.maxLength && el.maxLength > 0 && el.maxLength < 100000) ? Number(el.maxLength) : 0;
        const wrapBox = el.closest?.('[data-automation-id*="formField"], .fb-dash-form-element, .ia-Questions-item, .form-group, [class*="form-item"], [class*="field"], [class*="question"]') || el.parentElement;
        const hintTxt = cleanLabel + ' ' + placeholder + ' ' + (wrapBox ? String(wrapBox.innerText || '').slice(0, 500) : '');
        const charM = hintTxt.match(/(?:max(?:imum)?|up\\s+to|limit(?:ed)?\\s+to|at\\s+most|no\\s+more\\s+than)\\s*[:\\-]?\\s*(\\d{2,5})\\s*(?:chars?|characters?)/i) ||
          hintTxt.match(/(\\d{2,5})\\s*(?:chars?|characters?)\\s*(?:max(?:imum)?|limit|allowed|remaining)/i) ||
          hintTxt.match(/\\b\\d+\\s*\\/\\s*(\\d{2,5})\\b/);
        const wordM = hintTxt.match(/(?:max(?:imum)?|up\\s+to|limit(?:ed)?\\s+to|at\\s+most|no\\s+more\\s+than)\\s*[:\\-]?\\s*(\\d{2,4})\\s*words?/i) ||
          hintTxt.match(/(\\d{2,4})\\s*words?\\s*(?:max(?:imum)?|limit|allowed)/i);
        const maxLength = attrMax || (charM ? Number(charM[1]) : 0);
        const maxWords = wordM ? Number(wordM[1]) : 0;

        const rawRichCurrent = isRichText ? (el.classList?.contains('ql-blank') ? '' : (el.innerText || '').trim()) : '';
        const cleanRichCurrent = placeholder && rawRichCurrent === placeholder.trim() ? '' : rawRichCurrent;

        el.dataset.edgehireIdx = String(idx);
        if (window.__edgehireFieldRefs) window.__edgehireFieldRefs[idx] = el;
        results.push({
          index: idx,
          tag: isRichText ? 'textarea' : (isAriaCombo ? 'combobox' : el.tagName.toLowerCase()),
          type,
          name,
          placeholder,
          section,
          label: cleanLabel,
          required: Boolean(el.required || el.getAttribute('aria-required') === 'true' || /\\*/.test(label || '')),
          maxLength,
          maxWords,
          options,
          currentValue: isRichText
            ? cleanRichCurrent.slice(0, 120)
            : (type === 'checkbox' ? Boolean(el.checked) : (el.value || el.innerText || '').trim().slice(0, 120))
        });
        idx++;
        if (results.length >= 45) break;
      }
      return results;
    })()`).catch(() => []);
    const all = [];
    for (const f of frames) {
      const arr = Array.isArray(f.result) ? f.result : [];
      for (const q of arr) {
        all.push({
          ...q,
          frameId: f.frameId,
          frameUrl: f.frameUrl || '',
          frameIndex: q.index,
          index: all.length
        });
        if (all.length >= 50) break;
      }
      if (all.length >= 50) break;
    }
    return all;
  },

  async fillReviewedAnswers(webview, answerList) {
    if (!webview) throw new Error('No active portal tab.');
    const payload = JSON.stringify(answerList || []);
    const frames = await this._runAllFrames(webview, `(async (items) => {
      let filled = 0;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const curHref = location.href.split('#')[0];

      const findDeepByIdx = (idxVal, root = document) => {
        if (window.__edgehireFieldRefs && window.__edgehireFieldRefs[idxVal]) return window.__edgehireFieldRefs[idxVal];
        const hit = root.querySelector?.('[data-edgehire-idx="' + idxVal + '"]');
        if (hit) return hit;
        for (const host of (root.querySelectorAll?.('*') || [])) {
          if (host.shadowRoot) {
            const inner = findDeepByIdx(idxVal, host.shadowRoot);
            if (inner) return inner;
          }
        }
        return null;
      };

      for (const item of items) {
        if (item.frameUrl && curHref !== String(item.frameUrl).split('#')[0]) continue;
        const targetIdx = item.frameIndex !== undefined ? item.frameIndex : item.fieldIndex;
        const el = findDeepByIdx(targetIdx);
        if (!el) continue;

        if (item.highlightOnly) {
          el.style.outline = '2px solid #f59e0b';
          continue;
        }
        if (item.answer === undefined || item.answer === null || item.answer === '') continue;

        // Custom ARIA combobox / Workday / React dropdown handler
        if ((el.getAttribute('role') === 'combobox' || el.getAttribute('aria-haspopup') === 'listbox' || /select/i.test(el.getAttribute('data-automation-id') || '')) && el.tagName !== 'SELECT') {
          try {
            el.click();
            if (el.tagName === 'INPUT') {
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
              if (setter) setter.call(el, String(item.answer));
              el.dispatchEvent(new Event('input', { bubbles: true }));
            }
            await wait(220);
            const target = String(item.answer).toLowerCase();
            const opts = [...document.querySelectorAll('[role="option"], [role="listbox"] li, [data-automation-id*="promptOption"], [data-automation-id*="menuItem"]')];
            const match = opts.find((o) => o.innerText.trim().toLowerCase() === target)
              || opts.find((o) => o.innerText.trim().toLowerCase().includes(target));
            if (match) {
              match.click();
              el.style.outline = '2px solid #10b981';
              filled++;
            } else if (el.getAttribute('aria-expanded') === 'true') {
              el.click();
            }
          } catch {}
          continue;
        }

        if (el.tagName === 'FIELDSET' || el.getAttribute('role') === 'radiogroup') {
          const target = String(item.answer).trim().toLowerCase();
          const radios = [...el.querySelectorAll('input[type="radio"]')];
          const pillBtns = [...el.querySelectorAll('[role="radio"], button, label')].filter((b) => (b.innerText || '').trim().length >= 1 && (b.innerText || '').trim().length <= 50);
          const textOf = (r) => (r.closest('label')?.innerText || (r.id ? document.querySelector('label[for="' + CSS.escape(r.id) + '"]')?.innerText : '') || r.value || '').trim().toLowerCase();
          const matchRadio = radios.find((r) => textOf(r) === target || r.value.toLowerCase() === target) ||
            radios.find((r) => textOf(r).includes(target) || r.value.toLowerCase().includes(target));
          if (matchRadio) {
            const wrapLbl = matchRadio.closest('label') || (matchRadio.id ? document.querySelector('label[for="' + CSS.escape(matchRadio.id) + '"]') : null);
            if (wrapLbl) wrapLbl.click();
            matchRadio.click();
            matchRadio.dispatchEvent(new Event('change', { bubbles: true }));
            el.style.outline = '2px solid #10b981';
            filled++;
          } else {
            const matchBtn = pillBtns.find((b) => (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase() === target) ||
              pillBtns.find((b) => (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase().includes(target));
            if (matchBtn) {
              matchBtn.click();
              matchBtn.dispatchEvent(new Event('change', { bubbles: true }));
              matchBtn.style.outline = '2px solid #10b981';
              el.style.outline = '2px solid #10b981';
              filled++;
            }
          }
          continue;
        }

        if (el.tagName === 'SELECT') {
          const target = String(item.answer).toLowerCase();
          const match = [...el.options].find((o) => o.text.toLowerCase().includes(target) || o.value.toLowerCase().includes(target));
          if (match) {
            el.value = match.value;
            el.dispatchEvent(new Event('change', { bubbles: true }));
            el.style.outline = '2px solid #10b981';
            filled++;
          }
          continue;
        }

        if (el.isContentEditable || el.getAttribute('contenteditable') === 'true' || (el.getAttribute('role') === 'textbox' && el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT')) {
          el.focus();
          el.classList?.remove('ql-blank');
          el.innerText = String(item.answer);
          try {
            el.dispatchEvent(new InputEvent('input', { bubbles: true, data: String(item.answer), inputType: 'insertText' }));
          } catch {
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.dispatchEvent(new Event('blur', { bubbles: true }));
          el.style.outline = '2px solid #10b981';
          filled++;
          continue;
        }

        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        el.focus();
        try {
          el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
          if (el._valueTracker && typeof el._valueTracker.setValue === 'function') {
            el._valueTracker.setValue('');
          }
        } catch {}
        if (nativeSetter) {
          nativeSetter.call(el, String(item.answer));
        } else {
          el.value = String(item.answer);
        }
        try {
          el.dispatchEvent(new InputEvent('input', { bubbles: true, data: String(item.answer), inputType: 'insertText' }));
        } catch {
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        el.dispatchEvent(new Event('change', { bubbles: true }));
        try {
          el.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
          el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        } catch {
          el.dispatchEvent(new Event('blur', { bubbles: true }));
        }
        el.style.outline = '2px solid #10b981';
        filled++;
      }
      return filled;
    })(${payload})`).catch(() => []);
    return frames.reduce((acc, f) => acc + (Number(f.result) || 0), 0);
  },

  async highlightNextOrSubmit(webview) {
    if (!webview) return false;
    const frames = await this._runAllFrames(webview, `(() => {
      const btns = [];
      const walk = (r = document) => {
        try { for (const b of r.querySelectorAll('button, input[type="submit"]')) btns.push(b); } catch {}
        try { for (const h of r.querySelectorAll('*')) { if (h.shadowRoot) walk(h.shadowRoot); } } catch {}
      };
      walk();
      const target = btns.find((b) => /\\b(submit|next|continue|review|apply)\\b/i.test((b.innerText || b.value || '').trim()));
      if (!target) return false;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.style.boxShadow = '0 0 0 3px #f59e0b, 0 0 18px rgba(245,158,11,0.7)';
      return true;
    })()`).catch(() => []);
    return frames.some((f) => Boolean(f.result));
  },

  async installSubmitWatcher(webview) {
    if (!webview) return;
    return this._runAllFrames(webview, `(() => {
      if (window.__edgehireSubmitWatcher) return true;
      window.__edgehireSubmitWatcher = true;

      const emit = (reason) => {
        const href = location.href || '';
        const isAuthOrProfile = /\\/(?:auth|login|signin|signup|register|create-an-account|profile|settings|account|verify|otp|mnjuser|mnj\\/userProfile|my-activity|candidate\\/signup)/i.test(href) || Boolean(document.querySelector('input[type="password"]'));
        if (isAuthOrProfile) return;
        const isSearchList = /linkedin\\.com\\/jobs\\/?$|linkedin\\.com\\/jobs\\/search|linkedin\\.com\\/search\\/|indeed\\.com\\/jobs|bayt\\.com\\/en\\/.*\\/jobs|naukrigulf\\.com\\/.*jobs-in-|naukrigulf\\.com\\/?$/i.test(href);
        const modal = document.querySelector('.jobs-easy-apply-modal, [role="dialog"]');
        if (reason === 'confirmation-screen' && isSearchList && !modal) return;
        if (reason === 'form-submit' && isSearchList && !modal) return;
        const key = (() => {
          try {
            const u = new URL(href);
            const idKeys = ['jk', 'vjk', 'currentjobid', 'gh_jid', 'jobid'];
            const kept = [...u.searchParams.entries()].filter(([k, v]) => idKeys.includes(k.toLowerCase()) && v).map(([k, v]) => k.toLowerCase() + '=' + v);
            return u.origin + u.pathname + (kept.length ? '?' + kept.sort().join('&') : '');
          } catch { return href.split('?')[0]; }
        })();
        if (window.__edgehireLastSubmitKey === key) return;
        window.__edgehireLastSubmitKey = key;
        const compEl = document.querySelector('.job-details-jobs-unified-top-card__company-name, .jobs-unified-top-card__company-name, [data-testid="inlineHeader-companyName"], .info-org, .jb-company');
        const roleEl = document.querySelector('.job-details-jobs-unified-top-card__job-title, .jobs-unified-top-card__job-title, [data-testid="jobsearch-JobInfoHeader-title"], h1');
        const hirerEl = document.querySelector('.hirer-card__hirer-information a[href*="/in/"], .jobs-poster__name a[href*="/in/"]');
        const hiringTeam = hirerEl ? [{ name: (hirerEl.innerText || '').trim().slice(0, 60), role: 'Job Poster', profileUrl: (hirerEl.href || '').split('?')[0] }] : [];
        console.log('__EDGEHIRE_SUBMITTED__' + JSON.stringify({
          url: href,
          title: document.title || '',
          company: (compEl?.innerText || '').split('\\n')[0].trim().slice(0, 80),
          role: (roleEl?.innerText || '').split('\\n')[0].trim().slice(0, 120),
          hiringTeam,
          reason
        }));
      };

      document.addEventListener('submit', (e) => {
        const f = e.target;
        if (f && f.closest && f.closest('header, nav, [role="search"], .jobs-search-box, .yosegi-InlineWhatWhere')) return;
        emit('form-submit');
      }, true);
      document.addEventListener('click', (e) => {
        const btn = e.target?.closest?.('button, input[type="submit"], [role="button"]');
        if (!btn) return;
        const txt = (btn.innerText || btn.value || btn.getAttribute('aria-label') || '').trim();
        if (/\\b(submit\\s*application|submit|send\\s*application|complete\\s*application)\\b/i.test(txt)) {
          setTimeout(() => emit('submit-click'), 900);
        }
      }, true);

      const checkConfirmed = () => {
        const href = location.href || '';
        const modal = document.querySelector('.jobs-easy-apply-modal, [role="dialog"]');
        const isSearchList = /linkedin\\.com\\/jobs\\/?$|linkedin\\.com\\/jobs\\/search|indeed\\.com\\/jobs|bayt\\.com\\/en\\/.*\\/jobs|naukrigulf\\.com\\/.*jobs-in-/i.test(href);
        if (isSearchList && !modal) return;
        const bodyTxt = ((modal?.innerText || '') + '\\n' + (document.body?.innerText || '')).slice(0, 3500);
        // Ignore historical status text ("Application submitted 41 minutes ago") shown inside job cards
        if (/application\\s+submitted\\s+\\d+\\s+(?:min|minute|hour|hr|day|week|month)/i.test(bodyTxt)) return;
        if (/application\\s+success|your\\s+application\\s+(?:was|has\\s+been)\\s+sent|application\\s+(?:has\\s+been\\s+|was\\s+)?(?:submitted|received|sent)\\b(?!\\s+\\d)|thank(?:s|\\s+you)\\s+for\\s+(?:applying|your\\s+application)|successfully\\s+applied|we(?:'ve|\\s+have)\\s+received\\s+your\\s+application|we(?:'ll|\\s+will)\\s+review\\s+your\\s+application/i.test(bodyTxt) ||
            /\\/(?:confirmation|thank[-_]?you|thanks|submitted|success|applied|complete)\\b/i.test(href)) {
          emit('confirmation-screen');
        }
      };
      setTimeout(checkConfirmed, 350);
      setInterval(checkConfirmed, 1800);

      let stepTimer = null;
      let confirmTimer = null;
      let lastStepSig = '';
      window.__ehLastStepEmitAt = window.__ehLastStepEmitAt || 0;
      const checkModalStep = () => {
        if (document.querySelector('input[type="password"]')) return;
        const modal = document.querySelector('.jobs-easy-apply-modal, [role="dialog"]');
        if (!modal) return;
        const fields = [...modal.querySelectorAll('textarea, select, input:not([type="hidden"]):not([type="search"]):not([type="submit"]):not([type="button"]), [role="combobox"]')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const hint = (el.placeholder || el.getAttribute('aria-label') || '').toLowerCase();
            return r.width > 12 && r.height > 12 && !el.dataset.edgehireIdx && !/link|portfolio|github|optional/i.test(hint);
          });
        if (fields.length >= 2) {
          const head = (modal.querySelector('h2, h3, legend')?.innerText || '').trim().slice(0, 40);
          const sig = head + '|' + (fields[0].name || fields[0].id || fields[0].getAttribute('aria-label') || '');
          const now = Date.now();
          if (sig && sig !== lastStepSig && (now - window.__ehLastStepEmitAt) > 5000) {
            lastStepSig = sig;
            window.__ehLastStepEmitAt = now;
            console.log('__EDGEHIRE_STEP_CHANGED__' + JSON.stringify({ signature: sig, count: fields.length }));
          }
        }
      };
      const obs = new MutationObserver(() => {
        clearTimeout(stepTimer);
        stepTimer = setTimeout(checkModalStep, 950);
        clearTimeout(confirmTimer);
        confirmTimer = setTimeout(checkConfirmed, 650);
      });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });
      return true;
    })()`).catch(() => []);
  },

  async scrollResultsList(webview) {
    if (!webview) return false;
    return webview.executeJavaScript(`(async () => {
      const listNodes = [...document.querySelectorAll('li[data-occludable-job-id], [data-chameleon-result-urn], [data-view-name="job-card"], [data-job-id], .scaffold-layout__list > ul > li, .jobs-search-results-list li, article.srp-tuple, .srp-tuple, .ng-job-tuple, li[data-js-job], li.has-pointer-d, .job_seen_beacon')];
      for (const idx of [3, 7, 11, 15, 0]) {
        if (listNodes[idx]) {
          try { listNodes[idx].scrollIntoView({ behavior: 'instant', block: 'center' }); } catch {}
          await new Promise((r) => setTimeout(r, 180));
        }
      }
      const dismissBtn = document.querySelector('button[aria-label*="dismiss" i], button[aria-label*="hide" i]');
      const logoImg = [...document.querySelectorAll('img')].find((im) => im.getBoundingClientRect().left < window.innerWidth * 0.5 && im.getBoundingClientRect().height >= 28 && im.getBoundingClientRect().height <= 64);
      const anchor = listNodes[0] || dismissBtn || logoImg || document.querySelector('a[href*="/jobs/view/"], a[href*="currentJobId="], .srp-tuple, li[data-js-job]');
      const scrollContainers = [];
      let p = anchor;
      while (p && p !== document.body) {
        if (p.scrollHeight > p.clientHeight + 30) scrollContainers.push(p);
        p = p.parentElement;
      }
      const box = document.querySelector('.jobs-search-results-list, .scaffold-layout__list > div, .scaffold-layout__list, [class*="jobs-search-results"], .srp-container, #results_inner_card');
      const targets = [...new Set([...scrollContainers, box, window].filter(Boolean))];
      for (const y of [450, 1000, 1600, 0]) {
        for (const t of targets) {
          try { t.scrollTo({ top: y, behavior: 'instant' }); } catch {}
        }
        await new Promise((r) => setTimeout(r, 140));
      }
      return true;
    })()`).catch(() => false);
  },

  async scanSearchList(webview) {
    if (!webview) throw new Error('No active portal tab.');
    return webview.executeJavaScript(`(() => {
      const host = location.hostname.toLowerCase();
      const portal = host.includes('linkedin') ? 'LinkedIn'
        : host.includes('naukrigulf') ? 'Naukrigulf'
        : host.includes('indeed') ? 'Indeed UAE'
        : host.includes('bayt') ? 'Bayt'
        : host.includes('naukri') ? 'Naukri'
        : host;

      const bodyText = (document.body?.innerText || '').slice(0, 1500).toLowerCase();
      let blockedReason = null;
      if (/verify you are human|security verification|captcha|unusual traffic|just a moment\\.\\.\\./i.test(bodyText) && document.querySelectorAll('a[href]').length < 25) {
        blockedReason = 'captcha_check';
      } else if (/join linkedin|sign in to view|forgot password|sign in or register/i.test(bodyText) && !document.querySelector('.global-nav__me-photo, .jobs-search-results__list-item, [data-job-id], button[aria-label*="dismiss" i]')) {
        blockedReason = 'login_required';
      }
      const pageNotFound = /oops,?\\s*we couldn'?t find that page|page not found|404 error/i.test(bodyText);

      function detectPageNum() {
        const href = location.href || '';
        const liStart = href.match(/[?&]start=(\\d+)/i)?.[1];
        if (liStart) {
          const perPage = host.includes('indeed') ? 10 : 25;
          return Math.floor(parseInt(liStart, 10) / perPage) + 1;
        }
        const qPage = href.match(/[?&]page=(\\d+)/i)?.[1];
        if (qPage) return parseInt(qPage, 10) || 1;
        const ngPage = href.match(/-jobs(?:-in-[^\\/?#]+)?-(\\d+)(?:[\\/?#]|$)/i)?.[1];
        if (ngPage) return parseInt(ngPage, 10) || 1;
        const activeBtn = document.querySelector('.artdeco-pagination__indicator--active button, .artdeco-pagination__indicator--active span, [aria-current="page"], .pagination .active, .pagination .is-active');
        const activeTxt = (activeBtn?.innerText || '').trim().match(/^(\\d+)$/)?.[1];
        return activeTxt ? (parseInt(activeTxt, 10) || 1) : 1;
      }
      const pageNum = detectPageNum();

      function findLeftRailJobNodes() {
        const directSelectors = [
          '[componentkey*="job-card-component"]',
          'li[data-occludable-job-id]',
          '[data-chameleon-result-urn]',
          '[data-entity-urn*="jobPosting"]',
          '[data-view-name="job-card-search-result"]',
          '[data-view-name*="job-card"]',
          '.job-card-job-posting-card-wrapper',
          '.jobs-search-results__list-item',
          '.scaffold-layout__list-item',
          '.job-card-container',
          'li[data-js-job]',
          'li.has-pointer-d',
          'li[data-js-job-id]',
          'article.srp-tuple',
          '.srp-tuple',
          '.ng-job-tuple',
          '.ng-box-tuple',
          '.jobTuple',
          '.job_seen_beacon',
          '#mosaic-provider-jobcards li > div',
          '[data-testid="slider_item"]',
          '[data-job-id]',
          '[data-jk]',
          '.opening',
          '.ashby-job-posting-brief-list > a'
        ];
        let bestNodes = [];
        for (const sel of directSelectors) {
          const found = [...document.querySelectorAll(sel)].filter((n) => {
            const t = (n.innerText || '').trim();
            if (t.length < 18 || t.length > 900) return false;
            if (host.includes('linkedin') && /top applicant|your profile and resume|about the job|show match details/i.test(t)) return false;
            return true;
          });
          if (found.length > bestNodes.length) {
            bestNodes = found;
            if (bestNodes.length >= 12) return bestNodes;
          }
        }
        if (host.includes('naukrigulf') && bestNodes.length < 3) {
          const jidLinks = [...document.querySelectorAll('a[href*="-jid-"]')].filter((a) => !a.closest('header, nav'));
          const ngCards = new Set();
          for (const a of jidLinks) {
            let cur = a;
            for (let step = 0; step < 5 && cur && cur !== document.body; step++) {
              const r = cur.getBoundingClientRect();
              const t = (cur.innerText || '').trim();
              if (r.height >= 58 && r.height <= 320 && r.width >= 260 && t.length >= 20 && t.length <= 900) {
                ngCards.add(cur);
                break;
              }
              cur = cur.parentElement;
            }
          }
          if (ngCards.size > bestNodes.length) bestNodes = [...ngCards];
        }
        if (!host.includes('linkedin') || bestNodes.length >= 10) return bestNodes;

        // LinkedIn 2026 /jobs/search-results/ recovery: collect EACH card directly via (job) aria-labels, Dismiss buttons & job links
        const triggers = [...document.querySelectorAll('[aria-label*="(job)" i], button[aria-label*="dismiss" i], button[aria-label*="hide" i], a[href*="/jobs/view/"], a[href*="currentJobId="]')].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.left < window.innerWidth * 0.56;
        });
        const cardSet = new Set();
        const individualCards = [];
        for (const trig of triggers) {
          let cur = trig;
          let picked = null;
          for (let step = 0; step < 6 && cur && cur !== document.body; step++) {
            const rect = cur.getBoundingClientRect();
            const txt = (cur.innerText || '').trim();
            if (rect.height >= 64 && rect.height <= 275 && rect.width >= 190 && rect.width <= 620 && txt.length >= 18 && txt.length <= 900 && !/get job alerts|show all/i.test(txt)) {
              picked = cur;
              if (cur.tagName === 'LI' || cur.parentElement?.children.length >= 4) break;
            }
            cur = cur.parentElement;
          }
          if (picked && !cardSet.has(picked)) {
            const hasAncestor = [...cardSet].some((existing) => existing.contains(picked) || picked.contains(existing));
            if (!hasAncestor) {
              cardSet.add(picked);
              individualCards.push(picked);
            }
          }
        }
        if (individualCards.length > bestNodes.length) bestNodes = individualCards;
        if (bestNodes.length >= 6) return bestNodes;

        // Sibling & geometric fallback for any virtualized left-pane list
        for (const anch of triggers.slice(0, 8)) {
          let cur = anch.parentElement;
          for (let step = 0; step < 6 && cur && cur !== document.body; step++) {
            const rect = cur.getBoundingClientRect();
            const parent = cur.parentElement;
            if (parent && rect.height >= 62 && rect.height <= 280 && rect.width >= 190 && rect.width <= 620) {
              const siblings = [...parent.children].filter((c) => {
                const cr = c.getBoundingClientRect();
                const ct = (c.innerText || '').trim();
                return cr.height >= 55 && cr.height <= 290 && ct.length >= 18 && ct.length <= 900 && !/get job alerts/i.test(ct);
              });
              if (siblings.length > bestNodes.length) bestNodes = siblings;
            }
            cur = parent;
          }
        }

        const containers = [...document.querySelectorAll('ul, [role="list"], div')].filter((c) => {
          const r = c.getBoundingClientRect();
          return c.children.length >= 4 && r.left < window.innerWidth * 0.45 && r.width >= 200 && r.width <= 620 && r.height >= 260;
        });
        for (const c of containers) {
          const cardKids = [...c.children].filter((k) => {
            const kr = k.getBoundingClientRect();
            const kt = (k.innerText || '').trim();
            return kr.height >= 58 && kr.height <= 280 && kt.length >= 20 && kt.length <= 800 && /\\b(dubai|uae|abu dhabi|sharjah|remote|hybrid|on-site|ago|easy apply|engineer|developer|architect|specialist)\\b/i.test(kt) && !/get job alerts/i.test(kt);
          });
          if (cardKids.length > bestNodes.length) bestNodes = cardKids;
        }
        return bestNodes;
      }

      const nodes = findLeftRailJobNodes();
      const items = [];
      const seen = new Set();
      const NOISE_LINE_RE = /^(\\d+\\s*new|edgehire\\s+(?:\\d+%|skip)|with verification|promoted|viewed|saved|applied|easy apply|be an early applicant|actively reviewing applicants|\\d+\\s*school alumni work here|.*alumni works? here|dismiss|top choice|show match details|\\d+[hdw])$/i;

      if (nodes.length >= 1) {
        for (const el of nodes.slice(0, 35)) {
          const fullCardText = (el.innerText || '').replace(/\\s+/g, ' ').trim();
          const rawLines = [];
          for (const rawLine of (el.innerText || '').split('\\n')) {
            const s = rawLine.replace(/^selected,\\s*/i, '').trim();
            if (s.length <= 1 || NOISE_LINE_RE.test(s)) continue;
            if (rawLines.length === 0 || rawLines[rawLines.length - 1].toLowerCase() !== s.toLowerCase()) {
              rawLines.push(s);
            }
          }
          const text = rawLines.join(' ').replace(/\\s+/g, ' ').trim();
          if (text.length < 10) continue;

          const linkEl = el.tagName === 'A'
            ? el
            : (el.querySelector('a.job-card-list__title, a.job-card-list__title--link, a.job-card-container__link, a.info-title, a[data-js-aid*="jobTitle"], .jb-title a, a.jcs-JobTitle, a[data-jk], a[href*="-jid-"], a[href*="/jobs/view/"], a[href*="currentJobId="], a[href*="/rc/clk"], a[href*="viewjob"], a[href*="job-listings"], a[href*="/en/uae/jobs/"], h2 a, h3 a, a[href]') || null);
          let url = linkEl?.href || '';
          const indeedJk = el.getAttribute('data-jk') || linkEl?.getAttribute('data-jk') || el.querySelector('[data-jk]')?.getAttribute('data-jk') || (url.match(/[?&]jk=([a-z0-9]+)/i)?.[1] || '');
          if (host.includes('indeed') && indeedJk) {
            url = 'https://ae.indeed.com/viewjob?jk=' + indeedJk;
          }
          const urn = el.getAttribute('data-chameleon-result-urn') || el.getAttribute('data-entity-urn') || '';
          const urnId = urn.match(/(\\d{6,})/)?.[1] || '';
          const compKey = el.getAttribute('componentkey') || el.closest('[componentkey*="job-card-component"]')?.getAttribute('componentkey') || el.querySelector('[componentkey*="job-card-component"]')?.getAttribute('componentkey') || '';
          const compId = compKey.match(/job-card-component-ref-(\\d{6,})/)?.[1] || compKey.match(/(\\d{6,})/)?.[1] || '';
          const liJobId = el.getAttribute('data-job-id') || el.getAttribute('data-occludable-job-id') || el.querySelector('[data-job-id]')?.getAttribute('data-job-id') || compId || urnId || (url.match(/(?:currentJobId=|jobs\\/view\\/)(\\d+)/)?.[1] || '');
          if (host.includes('linkedin') && liJobId && !/\\/jobs\\/view\\//i.test(url)) {
            url = 'https://www.linkedin.com/jobs/view/' + liJobId + '/';
          }
          if (host.includes('bayt') && (!url || /\\/jobs\\/[^/]+-jobs\\/?$/i.test(url))) {
            const baytJobId = el.getAttribute('data-job-id') || el.getAttribute('data-js-job');
            const jobAnchor = el.querySelector('a[href*="-\\d+"]');
            if (jobAnchor?.href) url = jobAnchor.href;
            else if (baytJobId && /^\\d+$/.test(baytJobId)) url = 'https://www.bayt.com/en/uae/jobs/-' + baytJobId + '/';
          }

          const titleEl = el.querySelector('.job-card-container__link strong, .job-card-list__title--link, .job-card-list__title, .artdeco-entity-lockup__title, .info-title, a[data-js-aid*="jobTitle"], .jb-title a, .jobTitle, h2 a, h3 a, h2, h3, .title, strong');
          const cleanLabel = (raw) => String(raw || '')
            .split('\\n')[0]
            .replace(/&amp;/gi, '&')
            .replace(/^selected,\\s*/i, '')
            .replace(/^\\d+\\s*(?=[A-Z])/, '')
            .replace(/\\b\\d+\\s*New\\b/gi, '')
            .replace(/\\bwith verification\\b/gi, '')
            .replace(/\\b(?:Easy Apply|Be an early applicant|Verified)\\b/gi, '')
            .replace(/\\s*\\(\\s*job\\s*\\)/gi, '')
            .replace(/\\s{2,}/g, ' ')
            .trim();
          let title = cleanLabel(titleEl?.innerText || linkEl?.getAttribute('aria-label') || linkEl?.innerText || rawLines[0] || '');
          if (!title || title.length < 4 || NOISE_LINE_RE.test(title) || /^\\d+\\s*(?:years?|yrs?)$/i.test(title) || /^[0-9]+[A-Z]{2,5},/.test(title)) {
            const altLine = rawLines.find((l) => l.length >= 5 && !NOISE_LINE_RE.test(l) && !/^\\d+\\s*(years?|yrs?|new)/i.test(l) && !/^(dubai|uae|abu dhabi)/i.test(l));
            title = cleanLabel(altLine || rawLines[0] || text.slice(0, 90));
          }

          const compEl = el.querySelector('.artdeco-entity-lockup__subtitle span, .artdeco-entity-lockup__subtitle, .job-card-container__primary-description, .info-org, a.org, .org, .comp-name, .comp-txt, .companyName, .subTitle, [data-automation-id="job-company"], .jb-company, .t-default b, b.u-block, [data-testid="company-name"], [class*="org-name"]');
          let company = cleanLabel(compEl?.innerText || '');
          const titleLow = title.toLowerCase();
          if ((!company || /^employer$/i.test(company) || /^confidential/i.test(company) || company.toLowerCase() === titleLow || titleLow.includes(company.toLowerCase())) && rawLines.length >= 2) {
            const candidateCo = rawLines.find((l) => {
              const lc = cleanLabel(l).toLowerCase();
              return lc.length >= 2 && lc.length <= 55 &&
                lc !== titleLow && !titleLow.includes(lc) && !lc.includes(titleLow) &&
                !/(dubai|abu dhabi|sharjah|uae|years?|yrs?|ago|today|yesterday|salary|aed|usd|apply|easy apply|full-?time|part-?time|remote|on-?site|hybrid|alumni|applicants?)/i.test(lc);
            });
            if (candidateCo) company = cleanLabel(candidateCo);
          }
          if (company && title && (company.toLowerCase() === titleLow || titleLow.includes(company.toLowerCase()))) company = '';
          if (host.includes('linkedin') && !url && title) {
            url = 'https://www.linkedin.com/jobs/search-results/?keywords=' + encodeURIComponent((title + ' ' + company).trim()) + '&location=Dubai';
          }

          const locEl = el.querySelector('.artdeco-entity-lockup__caption, .job-card-container__metadata-wrapper, .info-loc, .loc, .jb-loc, .companyLocation, [data-automation-id="job-location"], [data-testid="text-location"]');
          let location = (locEl?.innerText || '').split('\\n')[0].trim();
          if (host.includes('bayt')) {
            const uaeLine = rawLines.find((l) => /\\b(dubai|abu\\s*dhabi|sharjah|ajman|uae|emirates|remote)\\b/i.test(l));
            location = uaeLine || (location && /\\b(dubai|abu\\s*dhabi|sharjah|uae|remote)\\b/i.test(location) ? location : 'Dubai, UAE');
          } else if (host.includes('ae.indeed') || host.includes('naukrigulf')) {
            const cleanExistingLoc = location && !/years?/i.test(location) && /\\b(dubai|abu\\s*dhabi|sharjah|ajman|uae|emirates|remote)\\b/i.test(location);
            if (!cleanExistingLoc) {
              const uaeLine = rawLines.find((l) => /\\b(dubai|abu\\s*dhabi|sharjah|ajman|uae|emirates|remote)\\b/i.test(l) && !/years?/i.test(l));
              const foreignLoc = /\\b(india|bengaluru|bangalore|mumbai|delhi|london|uk|usa|united states|canada|germany|riyadh|qatar|doha|kuwait)\\b/i.test(location || '');
              if (uaeLine) location = uaeLine;
              else if (!location || !foreignLoc) location = (location && /\\bremote\\b/i.test(location)) ? location : 'Dubai, UAE';
            }
          } else if (!location) {
            const locLine = rawLines.find((l) => /\\b(dubai|abu\\s*dhabi|sharjah|uae|remote|middle\\s*east|riyadh)\\b/i.test(l));
            if (locLine) location = locLine;
          }

          const expEl = el.querySelector('.info-exp, .exp, [class*="exp"]');
          const expSource = ((expEl?.innerText || '') + ' ' + text).trim();
          const expMatch = expSource.match(/(\\b\\d{1,2}\\s*(?:[-–to]+\\s*\\d{1,2}|\\+)\\s*(?:yrs?|years?)\\b)/i);
          const salEl = el.querySelector('.info-sal, .sal, .salary-snippet, [class*="salary"]');
          const salSource = ((salEl?.innerText || '') + ' ' + text).trim();
          const salMatch = salSource.match(/((?:AED|USD|\\$)\\s?[\\d,]+(?:\\s*[-–to]+\\s*(?:AED|USD|\\$)?\\s?[\\d,kK]+)?(?:\\s*\\/\\s*(?:mo|month|yr|year))?)/i);

          const timeEl = el.querySelector('time, .date, .jb-date, .info-date, [data-automation-id="job-active-date"], [class*="posted"], [class*="time"]');
          const freshSource = ((timeEl?.innerText || '') + ' ' + fullCardText).trim();
          const freshMatch = freshSource.match(/(\\b\\d+\\+?\\s*(?:minute|min|hour|hr|day|week|month)s?\\s*ago\\b|\\b\\d+[hdw]\\b|\\bjust\\s+(?:now|posted)\\b|\\btoday\\b|\\byesterday\\b|\\breposted\\b)/i);
          const appMatches = fullCardText.match(/(\\beasy\\s+apply\\b|\\bbe\\s+an\\s+early\\s+applicant\\b|\\b(?:over\\s+|under\\s+|fewer\\s+than\\s+)?\\d+\\+?\\s*applicants?\\b)/gi) || [];
          const appMatch = appMatches.length ? [...new Set(appMatches.map((s) => s.trim()))].join(' · ') : '';

          const key = (url || (title + '::' + company)).toLowerCase().slice(0, 140);
          if (seen.has(key)) continue;
          seen.add(key);

          items.push({
            portal,
            pageNum,
            title: title.slice(0, 140),
            company: company.slice(0, 80),
            location: location.slice(0, 80),
            url,
            freshnessHint: freshMatch ? freshMatch[1] : '',
            experienceHint: expMatch ? expMatch[1] : '',
            salaryHint: salMatch ? salMatch[1] : '',
            applicantHint: appMatch,
            snippet: text.slice(0, 420)
          });
        }
      }

      if (items.length < 5) {
        const links = [...document.querySelectorAll('a[href]')].filter((a) =>
          !a.closest('header, nav, .recent-search') &&
          !a.classList.contains('chip') &&
          /(jobs\\/view|currentJobId=|jobPosting|job-listings|\\/en\\/uae\\/jobs\\/.*-\\d+|naukrigulf\\.com\\/.*-jid-|greenhouse\\.io|ashbyhq\\.com|lever\\.co|\\?jk=|viewjob)/i.test(a.href) &&
          ((a.innerText || '').trim().length > 4 || (a.getAttribute('aria-label') || '').trim().length > 4)
        );
        for (const a of links.slice(0, 30)) {
          let url = a.href;
          const liId = url.match(/(?:currentJobId=|jobs\\/view\\/)(\\d+)/)?.[1];
          if (host.includes('linkedin') && liId) url = 'https://www.linkedin.com/jobs/view/' + liId + '/';
          const key = url.toLowerCase().slice(0, 120);
          if (seen.has(key)) continue;
          seen.add(key);
          const cardEl = a.closest('li, div[data-job-id], div[data-chameleon-result-urn], article, tr, div') || a;
          const rawLines = (cardEl?.innerText || a.innerText || a.getAttribute('aria-label') || '').split('\\n').map((s) => s.trim()).filter((s) => s.length > 1 && !/^\\d+\\s*New$/i.test(s) && !/^with verification$/i.test(s));
          const parentText = rawLines.join(' ').replace(/\\s+/g, ' ').trim();
          const freshMatch = parentText.match(/(\\b\\d+\\+?\\s*(?:minute|min|hour|hr|day|week|month)s?\\s*ago\\b|\\b\\d+[hdw]\\b|\\bjust\\s+(?:now|posted)\\b|\\btoday\\b|\\byesterday\\b)/i);
          const cleanTitle = cleanLabel(a.innerText || a.getAttribute('aria-label') || rawLines[0] || '');
          if (!cleanTitle || cleanTitle.length < 4 || /^view\\s+resume|show\\s+all|practice/i.test(cleanTitle)) continue;
          const cleanLow = cleanTitle.toLowerCase();
          const locLine = rawLines.find((l) => /\\b(dubai|abu\\s*dhabi|sharjah|uae|remote|middle\\s*east)\\b/i.test(l));
          items.push({
            portal,
            pageNum,
            title: cleanTitle.slice(0, 140),
            company: rawLines.find((l) => {
              const lc = cleanLabel(l).toLowerCase();
              return lc.length >= 2 && lc.length <= 55 && lc !== cleanLow && !cleanLow.includes(lc) && !/(dubai|abu dhabi|uae|years?|ago|today|easy apply|alumni|applicants?)/i.test(lc);
            }) || '',
            location: host.includes('bayt') ? (locLine || 'Dubai, UAE') : (locLine || ''),
            url,
            freshnessHint: freshMatch ? freshMatch[1] : '',
            applicantHint: /easy\\s*apply/i.test(parentText) ? 'Easy Apply' : '',
            snippet: parentText.slice(0, 320)
          });
        }
      }

      return { portal, url: location.href, pageNum, rawNodeCount: nodes.length, blockedReason, pageNotFound, items };
    })()`);
  },

  async scanLinkedInHiringPosts(webview) {
    if (!webview) throw new Error('No active LinkedIn tab.');
    return webview.executeJavaScript(`(() => {
      const bodyText = (document.body?.innerText || '').slice(0, 1500).toLowerCase();
      let blockedReason = null;
      if (/verify you are human|security verification|captcha|unusual traffic/i.test(bodyText) && document.querySelectorAll('a[href]').length < 25) {
        blockedReason = 'captcha_check';
      } else if (/join linkedin|sign in to view|forgot password/i.test(bodyText) && !document.querySelector('.global-nav__me-photo, [data-urn*="activity"], .feed-shared-update-v2')) {
        blockedReason = 'login_required';
      }

      const seen = new Set();
      let nodes = [...document.querySelectorAll('[data-urn*="activity"], [data-urn*="ugcPost"], [data-view-name*="feed"], [data-chameleon-result-urn*="activity"], .feed-shared-update-v2, .occludable-update, li.reusable-search__result-container, div.reusable-search__result-container, [componentkey*="feed"], [componentkey*="Feed"]')].filter((n) => {
        const t = (n.innerText || '').trim();
        return t.length >= 50 && t.length <= 6500;
      });

      if (nodes.length < 3) {
        const anchors = [...document.querySelectorAll('a[href*="/feed/update/"], a[href*="/posts/"], a[href*="/in/"]')].filter((a) => !a.closest('header, nav, aside'));
        const picked = new Set();
        for (const a of anchors) {
          let cur = a.parentElement;
          for (let step = 0; step < 8 && cur && cur !== document.body; step++) {
            const r = cur.getBoundingClientRect();
            const txt = (cur.innerText || '').trim();
            if (r.height >= 120 && r.height <= 1400 && r.width >= 320 && txt.length >= 80 && txt.length <= 5500) {
              const hasOverlap = [...picked].some((p) => p.contains(cur) || cur.contains(p));
              if (!hasOverlap) {
                picked.add(cur);
              }
              break;
            }
            cur = cur.parentElement;
          }
        }
        if (picked.size > nodes.length) nodes = [...picked];
      }

      const HIRING_INTENT_RE = /\\b(we(?:'re|\\s+are)\\s+hiring|currently\\s+hiring|hiring\\s+(?:for|a|an|now|immediately)|looking\\s+for\\s+(?:a|an)?|urgent\\s+(?:hiring|opening|requirement)|open\\s+(?:role|position|vacancy)|job\\s+opening|send\\s+(?:your\\s+)?(?:cv|resume)|share\\s+(?:your\\s+)?(?:cv|resume)|drop\\s+(?:your\\s+)?(?:cv|resume)|dm\\s+(?:me|us)\\s+(?:with|your|if)|apply\\s+(?:via|now|here|below))\\b/i;
      const SEEKER_RE = /\\b(i\\s+am\\s+looking\\s+for\\s+(?:a\\s+)?(?:job|role|opportunity)|i'm\\s+looking\\s+for\\s+(?:a\\s+)?(?:job|role|opportunity)|open\\s+to\\s+work|#opentowork|seeking\\s+(?:new\\s+)?(?:role|opportunities|employment)|recently\\s+laid\\s+off|please\\s+help\\s+me\\s+find)\\b/i;
      const ROLE_EXTRACT_RE = /\\b(forward[\\s-]*deployed\\s+engineer|ai\\s+solutions\\s+(?:engineer|architect)|solutions\\s+(?:engineer|architect)|applied\\s+ai\\s+engineer|ai\\s*\\/?\\s*ml\\s+engineer|genai\\s+engineer|ai\\s+engineer|full[\\s-]*stack\\s+(?:software\\s+)?(?:engineer|developer)|software\\s+(?:development\\s+)?(?:engineer|developer)|backend\\s+(?:engineer|developer)|frontend\\s+(?:engineer|developer)|node\\.?js\\s+(?:engineer|developer)|react\\s+(?:engineer|developer)|python\\s+(?:engineer|developer)|implementation\\s+engineer|integration\\s+engineer|technical\\s+consultant|platform\\s+engineer)\\b/i;

      const items = [];
      for (const el of nodes.slice(0, 45)) {
        const rawText = (el.innerText || '').trim();
        if (rawText.length < 55) continue;
        const cleanLines = rawText
          .split('\\n')
          .map((s) => s.trim())
          .filter((s) => s && !/^(like|comment|repost|send|follow|\\+?follow|connect|message|report|save|reactions?|\\d+\\s+comments?|\\d+\\s+reposts?|view profile|see more|…more)$/i.test(s));
        const joined = cleanLines.join(' ').replace(/\\s+/g, ' ').trim();
        if (!HIRING_INTENT_RE.test(joined)) continue;
        if (SEEKER_RE.test(joined) && !/\\b(we(?:'re|\\s+are)\\s+hiring|our\\s+team\\s+is\\s+hiring)\\b/i.test(joined)) continue;

        const urn = el.getAttribute('data-urn') || el.getAttribute('data-chameleon-result-urn') || '';
        const postAnchor = el.querySelector('a[href*="/feed/update/"], a[href*="/posts/"]');
        let postUrl = postAnchor ? postAnchor.href.split('?')[0] : '';
        if (!postUrl && urn && urn.includes('activity:')) {
          postUrl = 'https://www.linkedin.com/feed/update/' + urn + '/';
        }

        const profileAnchor = [...el.querySelectorAll('a[href*="/in/"], a[href*="/company/"]')].find((a) => !a.closest('.comments-comments-list'));
        const posterUrl = profileAnchor ? profileAnchor.href.split('?')[0] : '';
        let posterName = '';
        const actorNameEl = el.querySelector('.update-components-actor__name span[aria-hidden="true"], .update-components-actor__title span[aria-hidden="true"], .feed-shared-actor__name');
        if (actorNameEl) posterName = (actorNameEl.innerText || '').trim().split('\\n')[0];
        if (!posterName && profileAnchor) posterName = (profileAnchor.innerText || '').trim().split('\\n')[0];
        if (!posterName && cleanLines[0] && cleanLines[0].length <= 55) posterName = cleanLines[0];
        posterName = (posterName || 'LinkedIn Poster').replace(/\\s*•.*$/, '').slice(0, 65);

        const roleMatch = joined.match(ROLE_EXTRACT_RE);
        const roleLabel = roleMatch ? roleMatch[1].replace(/\\s+/g, ' ').trim() : 'Tech / AI Hiring Post';
        const emails = [...new Set(joined.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/g) || [])].slice(0, 3);
        const freshMatch = joined.match(/\\b(\\d+\\s*(?:m|h|d|w|mo)|just\\s+now|today|\\d+\\+?\\s*(?:minute|hour|day|week)s?\\s*ago)\\b/i);
        const locMatch = joined.match(/\\b(dubai|abu\\s*dhabi|sharjah|ajman|ras\\s*al\\s*khaimah|fujairah|al\\s*ain|uae|united\\s*arab\\s*emirates|remote)\\b/i);

        const dedupeKey = (postUrl || (posterName + '::' + joined.slice(0, 90))).toLowerCase();
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        items.push({
          portal: 'LinkedIn Post',
          isHiringPost: true,
          posterName,
          posterUrl,
          mentionedEmails: emails,
          title: roleLabel + ' (Hiring Post)',
          company: posterName,
          location: locMatch ? locMatch[1] : 'UAE',
          url: postUrl || posterUrl || location.href,
          freshnessHint: freshMatch ? freshMatch[1] : 'Recent',
          snippet: joined.slice(0, 520),
          description: joined.slice(0, 2400)
        });
      }

      return { portal: 'LinkedIn Post', url: location.href, pageNum: 1, rawNodeCount: nodes.length, blockedReason, items };
    })()`);
  },

  async getDomDiagnostic(webview) {
    if (!webview) throw new Error('No active portal tab.');
    const scanRes = await this.scanSearchList(webview).catch((e) => ({ error: e.message }));
    const domMeta = await webview.executeJavaScript(`(() => {
      const selectors = [
        '[componentkey*="job-card-component"]', 'li[data-occludable-job-id]', '[data-chameleon-result-urn]',
        'button[aria-label*="dismiss" i]', 'a[href*="/jobs/view/"]', 'a[href*="currentJobId="]',
        'article.srp-tuple', '.srp-tuple', '.ng-job-tuple', '.ng-box-tuple', '.jobTuple',
        'a[href*="-jid-"]', 'a[href*="-jobs-"]', 'li[data-js-job]', 'li.has-pointer-d', '.job_seen_beacon', '[data-jk]'
      ];
      const counts = {};
      for (const s of selectors) {
        try { counts[s] = document.querySelectorAll(s).length; } catch { counts[s] = -1; }
      }
      const dismissBtns = [...document.querySelectorAll('button[aria-label*="dismiss" i]')].filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.left < window.innerWidth * 0.6;
      });
      const leftAnchor = dismissBtns[0] || [...document.querySelectorAll('article.srp-tuple, .srp-tuple, .ng-job-tuple, .ng-box-tuple, .jobTuple, li[data-js-job], .job_seen_beacon, a[href*="-jid-"], a[href*="-jobs-"], [data-jk], [aria-label*="(job)" i], a[href*="currentJobId="], a[href*="/jobs/view/"]')]
        .find((el) => !el.closest('header, nav') && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().left < window.innerWidth * 0.85);
      const chain = [];
      let cur = leftAnchor;
      let sampleBox = leftAnchor;
      for (let i = 0; i < 6 && cur && cur !== document.body; i++) {
        const r = cur.getBoundingClientRect();
        chain.push({
          step: i,
          tag: cur.tagName,
          aria: cur.getAttribute('aria-label') || '',
          w: Math.round(r.width),
          h: Math.round(r.height),
          left: Math.round(r.left),
          children: cur.children.length,
          textLen: (cur.innerText || '').trim().length
        });
        if (r.height >= 64 && r.height <= 260 && r.width >= 200 && r.width <= 650) {
          sampleBox = cur;
        }
        cur = cur.parentElement;
      }
      const sampleHtml = sampleBox ? sampleBox.outerHTML.replace(/\\s+/g, ' ').slice(0, 1200) : 'none';
      const sampleText = sampleBox ? (sampleBox.innerText || '').trim().slice(0, 400) : '';
      return {
        url: location.href,
        viewport: { w: window.innerWidth, h: window.innerHeight },
        counts,
        dismissVisibleCount: dismissBtns.length,
        chain,
        sampleText,
        sampleHtml
      };
    })()`).catch((e) => ({ error: e.message }));
    return {
      diagnosticAt: new Date().toISOString(),
      scanResult: {
        portal: scanRes?.portal,
        blockedReason: scanRes?.blockedReason,
        pageNotFound: scanRes?.pageNotFound,
        itemCount: scanRes?.items?.length || 0,
        firstFive: (scanRes?.items || []).slice(0, 5)
      },
      domMeta
    };
  },

  async annotatePortalJobCards(webview, scoredJobs = []) {
    if (!webview || !Array.isArray(scoredJobs)) return 0;
    const payload = JSON.stringify(scoredJobs.map((j) => ({
      title: String(j.title || '').toLowerCase().trim(),
      company: String(j.company || '').toLowerCase().trim(),
      url: String(j.applyUrl || j.jobUrl || j.url || '').toLowerCase(),
      score: Number(j.probabilityScore ?? j.score ?? 0),
      eligible: j.eligible !== false
    })));
    return webview.executeJavaScript(`((jobs) => {
      document.querySelectorAll('.eh-inline-pill').forEach((n) => n.remove());
      const host = location.hostname.toLowerCase();
      const selectors = '[componentkey*="job-card-component"], li[data-occludable-job-id], [data-chameleon-result-urn], [data-entity-urn*="jobPosting"], [data-view-name="job-card"], .job-card-container, article.srp-tuple, .srp-tuple, .ng-job-tuple, li[data-js-job], li.has-pointer-d, .job_seen_beacon, [data-job-id]';
      let nodes = [...document.querySelectorAll(selectors)].filter((n) => {
        const t = (n.innerText || '').trim();
        return t.length >= 18 && t.length <= 900 && !/your profile and resume|about the job/i.test(t);
      });
      if (host.includes('linkedin') && nodes.length < 5) {
        const triggers = [...document.querySelectorAll('[aria-label*="(job)" i], button[aria-label*="dismiss" i], button[aria-label*="hide" i], a[href*="/jobs/view/"], a[href*="currentJobId="]')].filter((el) => el.getBoundingClientRect().left < window.innerWidth * 0.56);
        const cardSet = new Set();
        const recovered = [];
        for (const trig of triggers) {
          let cur = trig;
          let picked = null;
          for (let step = 0; step < 6 && cur && cur !== document.body; step++) {
            const r = cur.getBoundingClientRect();
            const txt = (cur.innerText || '').trim();
            if (r.height >= 64 && r.height <= 275 && r.width >= 190 && r.width <= 620 && txt.length >= 18 && !/get job alerts|show all/i.test(txt)) {
              picked = cur;
              if (cur.tagName === 'LI' || cur.parentElement?.children.length >= 4) break;
            }
            cur = cur.parentElement;
          }
          if (picked && !cardSet.has(picked)) {
            cardSet.add(picked);
            recovered.push(picked);
          }
        }
        if (recovered.length > nodes.length) nodes = recovered;
      }
      let marked = 0;

      for (const el of nodes.slice(0, 40)) {
        const text = (el.innerText || '').replace(/\\s+/g, ' ').toLowerCase();
        const link = el.querySelector('a[href]');
        const href = (link?.href || '').toLowerCase();
        const indeedJk = (el.getAttribute('data-jk') || link?.getAttribute('data-jk') || href.match(/[?&]jk=([a-z0-9]+)/i)?.[1] || '').toLowerCase();
        const urn = el.getAttribute('data-chameleon-result-urn') || el.getAttribute('data-entity-urn') || '';
        const compKey = el.getAttribute('componentkey') || '';
        const compId = compKey.match(/job-card-component-ref-(\\d{6,})/)?.[1] || compKey.match(/(\\d{6,})/)?.[1] || '';
        const liId = el.getAttribute('data-job-id') || el.getAttribute('data-occludable-job-id') || compId || (urn.match(/(\\d{6,})/)?.[1] || '');

        const jidMatch = href.match(/-jid-(\\d+)/)?.[1] || '';
        const match = jobs.find((j) => {
          if (indeedJk && j.url && j.url.includes('jk=' + indeedJk)) return true;
          if (liId && j.url && j.url.includes(liId)) return true;
          if (jidMatch && j.url && j.url.includes(jidMatch)) return true;
          if (href && j.url && href.split('#')[0] === j.url.split('#')[0]) return true;
          return j.title.length >= 6 && text.includes(j.title);
        });
        if (!match) continue;

        const badge = document.createElement('span');
        badge.className = 'eh-inline-pill';
        const isTop = match.eligible && match.score >= 78;
        const isOk = match.eligible && match.score >= 58;
        badge.textContent = match.eligible ? ('EdgeHire ' + match.score + '%') : ('EdgeHire Skip');
        badge.style.cssText = [
          'display:inline-flex', 'align-items:center', 'margin:4px 0 2px', 'padding:2px 8px',
          'border-radius:4px', 'font-size:11px', 'font-weight:700', 'font-family:Inter,Segoe UI,sans-serif',
          'letter-spacing:0.01em', 'z-index:9',
          isTop ? 'background:#064e3b;color:#34d399;border:1px solid #10b981;'
            : (isOk ? 'background:#1e3a8a;color:#93c5fd;border:1px solid #3b82f6;'
              : 'background:#374151;color:#d1d5db;border:1px solid #6b7280;')
        ].join(';');
        if (isTop) el.style.borderLeft = '3px solid #10b981';
        else if (isOk) el.style.borderLeft = '3px solid #3b82f6';
        el.prepend(badge);
        marked++;
      }
      return marked;
    })(${payload})`).catch(() => 0);
  },

  async sortPortalByDate(webview) {
    if (!webview) return false;
    return webview.executeJavaScript(`(() => {
      const host = location.hostname.toLowerCase();
      if (host.includes('naukrigulf')) {
        if (window.__ehNgDateSortedUrl === location.href) return false;
        const btns = [...document.querySelectorAll('a, button, label, span, div')];
        const dateBtn = btns.find((el) => {
          const t = (el.innerText || '').trim();
          const wrap = el.closest('[class*="sort"], aside, .refine-sec, .srp-left, form, ul');
          return /^date$/i.test(t) && wrap && !el.closest('header, nav');
        });
        if (dateBtn && !dateBtn.className.includes('active') && !dateBtn.className.includes('selected')) {
          window.__ehNgDateSortedUrl = location.href;
          dateBtn.click();
          return true;
        }
      }
      return false;
    })()`).catch(() => false);
  },

  async executeLiveDomCommand(webview, cmd = {}) {
    if (!webview) throw new Error('No active portal tab.');
    const spec = JSON.stringify({
      action: String(cmd.action || 'click').toLowerCase(),
      target: String(cmd.target || '').trim(),
      value: String(cmd.value || '').trim(),
      direction: String(cmd.direction || 'down').toLowerCase(),
      confirmed: Boolean(cmd.confirmed)
    });
    return webview.executeJavaScript(`((cmd) => {
      function isVisible(el) {
        if (!el) return false;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
        const r = el.getBoundingClientRect();
        return r.width > 4 && r.height > 4;
      }

      function matchScore(candidateText, query) {
        const hay = String(candidateText || '').replace(/\\s+/g, ' ').trim().toLowerCase();
        const needle = String(query || '').replace(/\\s+/g, ' ').trim().toLowerCase();
        if (!hay || !needle) return 0;
        if (hay === needle) return 100;
        if (hay.startsWith(needle)) return 75;
        if (hay.includes(needle)) return 55;
        const words = needle.split(/\\s+/).filter((w) => w.length > 1);
        if (!words.length) return 0;
        let hits = 0;
        for (const w of words) { if (hay.includes(w)) hits++; }
        return hits > 0 ? Math.round((hits / words.length) * 45) : 0;
      }

      if (cmd.action === 'scroll') {
        const dy = cmd.direction === 'up' ? -Math.round(window.innerHeight * 0.72)
          : cmd.direction === 'down' ? Math.round(window.innerHeight * 0.72)
          : cmd.direction === 'top' ? -99999 : 99999;
        const before = window.scrollY;
        window.scrollBy({ top: dy, behavior: 'smooth' });
        const inner = document.querySelector('.scaffold-layout__detail, .jobs-search-results-list, [role="main"], main');
        if (inner && Math.abs(window.scrollY - before) < 5) {
          inner.scrollBy({ top: dy, behavior: 'smooth' });
        }
        return { ok: true, action: 'scroll', matchedLabel: cmd.direction };
      }

      if (cmd.action === 'check' || cmd.action === 'uncheck') {
        const desired = cmd.action === 'check';
        const boxes = [...document.querySelectorAll('input[type="checkbox"], [role="checkbox"], input[type="radio"]')].filter(isVisible);
        let best = null;
        let bestScore = -1;
        for (const el of boxes) {
          const lbl = el.id ? document.querySelector('label[for="' + CSS.escape(el.id) + '"]')?.innerText : '';
          const wrap = el.closest('label, .form-group, [class*="field"], div')?.innerText || '';
          const txt = lbl || el.getAttribute('aria-label') || wrap;
          const sc = cmd.target ? matchScore(txt, cmd.target) : 10;
          if (sc > bestScore) { bestScore = sc; best = { el, label: txt.replace(/\\s+/g, ' ').trim().slice(0, 80) }; }
        }
        if (!best || (cmd.target && bestScore < 15)) {
          return { ok: false, reason: 'No matching checkbox/radio found for "' + cmd.target + '".' };
        }
        const el = best.el;
        const isChecked = el.tagName === 'INPUT' ? Boolean(el.checked) : el.getAttribute('aria-checked') === 'true';
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (isChecked !== desired) el.click();
        el.style.outline = '2px solid #10b981';
        return { ok: true, action: cmd.action, matchedLabel: best.label || 'checkbox' };
      }

      if (cmd.action === 'type') {
        const fields = [...document.querySelectorAll('textarea, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]), [contenteditable="true"]')].filter(isVisible);
        let best = null;
        let bestScore = 0;
        for (const el of fields) {
          const lbl = el.id ? document.querySelector('label[for="' + CSS.escape(el.id) + '"]')?.innerText : '';
          const txt = lbl || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || '';
          const sc = matchScore(txt, cmd.target);
          if (sc > bestScore) { bestScore = sc; best = { el, label: txt.trim().slice(0, 60) }; }
        }
        if (!best || bestScore < 15) return { ok: false, reason: 'No input found matching "' + cmd.target + '".' };
        const el = best.el;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
        if (el.isContentEditable) {
          el.innerText = cmd.value;
        } else {
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const desc = Object.getOwnPropertyDescriptor(proto, 'value');
          if (desc?.set) desc.set.call(el, cmd.value);
          else el.value = cmd.value;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.style.outline = '2px solid #10b981';
        return { ok: true, action: 'type', matchedLabel: best.label };
      }

      if (cmd.action === 'search') {
        const query = cmd.value || cmd.target;
        const boxes = [...document.querySelectorAll('input[type="search"], input[placeholder*="search" i], input[aria-label*="search" i], input[placeholder*="job" i], input[placeholder*="keyword" i], input[name*="search" i], input[name="q"]')].filter(isVisible);
        if (!boxes.length) return { ok: false, reason: 'No search box visible on this page.' };
        const box = boxes[0];
        box.scrollIntoView({ behavior: 'smooth', block: 'center' });
        box.focus();
        const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
        if (desc?.set) desc.set.call(box, query);
        else box.value = query;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        box.dispatchEvent(new Event('change', { bubbles: true }));
        box.style.outline = '2px solid #10b981';
        box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        box.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        const frm = box.closest('form');
        const subBtn = frm?.querySelector('button[type="submit"], input[type="submit"], button[aria-label*="search" i]');
        if (subBtn) subBtn.click();
        else if (frm) frm.requestSubmit ? frm.requestSubmit() : frm.submit();
        return { ok: true, action: 'search', matchedLabel: query };
      }

      // Default: click button / link / tab
      const candidates = [...document.querySelectorAll('button, [role="button"], a[href], input[type="submit"], input[type="button"], [role="menuitem"], summary')].filter(isVisible);
      let best = null;
      let bestScore = 0;
      for (const el of candidates) {
        const label = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || el.value || '').replace(/\\s+/g, ' ').trim();
        if (!label) continue;
        const sc = matchScore(label, cmd.target);
        if (sc > bestScore) { bestScore = sc; best = { el, label: label.slice(0, 80) }; }
      }
      if (!best || bestScore < 18) {
        return { ok: false, reason: 'No visible button or link matched "' + cmd.target + '".' };
      }
      if (/\\b(submit application|submit|send application)\\b/i.test(best.label) && !cmd.confirmed) {
        best.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        best.el.style.boxShadow = '0 0 0 3px #f59e0b';
        return { ok: false, needsConfirm: true, matchedLabel: best.label };
      }
      best.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      best.el.style.outline = '2px solid #10b981';
      best.el.click();
      return { ok: true, action: 'click', matchedLabel: best.label };
    })(${spec})`);
  },

  async fillGmailCompose(webview, { to = '', subject = '', body = '' } = {}) {
    if (!webview || typeof webview.executeJavaScript !== 'function') return { ok: false, filled: [] };
    const spec = JSON.stringify({ to, subject, body });
    return webview.executeJavaScript(`((data) => {
      const isVisible = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return r.width > 12 && r.height > 12 && st.visibility !== 'hidden' && st.display !== 'none';
      };
      const filled = [];
      const setNativeVal = (el, val) => {
        if (!el || !val) return false;
        el.focus();
        if (el.isContentEditable) {
          el.innerText = val;
        } else {
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const desc = Object.getOwnPropertyDescriptor(proto, 'value');
          if (desc && desc.set) desc.set.call(el, val);
          else el.value = val;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      };

      const subjEl = [...document.querySelectorAll('[role="dialog"] input[name="subjectbox"], input[name="subjectbox"]')].find(isVisible);
      if (subjEl && data.subject && !String(subjEl.value || '').trim()) {
        if (setNativeVal(subjEl, data.subject)) filled.push('subject');
      }

      const bodyEl = [...document.querySelectorAll('[role="dialog"] [aria-label="Message Body"], [role="textbox"][g_editable="true"]')].find(isVisible);
      if (bodyEl && data.body && String(bodyEl.innerText || '').trim().length < 8) {
        if (setNativeVal(bodyEl, data.body)) filled.push('body');
      }

      const toHasChip = [...document.querySelectorAll('[role="dialog"] [data-hovercard-id], [role="dialog"] span[email]')].some(isVisible);
      if (data.to && !toHasChip) {
        const toInput = [...document.querySelectorAll('[role="dialog"] input[aria-label*="To" i], [role="dialog"] input[peoplekit-id], textarea[name="to"]')].find(isVisible);
        if (toInput && !String(toInput.value || '').trim()) {
          if (setNativeVal(toInput, data.to)) {
            toInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            filled.push('to');
          }
        }
      }
      return { ok: filled.length > 0, filled };
    })(${spec})`);
  },

  async hasNextPage(webview) {
    if (!webview || typeof webview.executeJavaScript !== 'function') {
      return { hasNext: false, currentPage: null, lastPage: null, reason: 'No active portal tab' };
    }
    return webview.executeJavaScript(`(() => {
      const host = location.hostname.toLowerCase();
      const isEnabledNext = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        if (r.width < 4 || r.height < 4 || st.visibility === 'hidden' || st.display === 'none') return false;
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
        if (el.closest('.disabled, [aria-disabled="true"], .artdeco-pagination__button--next.artdeco-button--disabled')) return false;
        const cls = String(el.className || '').toLowerCase();
        if (/\\bdisabled\\b/.test(cls)) return false;
        return true;
      };
      const isAnyMatch = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return r.width > 4 && r.height > 4 && st.visibility !== 'hidden' && st.display !== 'none';
      };

      const selectors = host.includes('linkedin')
        ? [
            'button[aria-label="View next page"]',
            'button.jobs-search-pagination__button--next',
            'button[aria-label*="Next" i]',
            '.artdeco-pagination__button--next'
          ]
        : host.includes('indeed')
          ? [
              'a[data-testid="pagination-page-next"]',
              'a[aria-label="Next Page"]',
              'nav[role="navigation"] a[aria-label*="Next" i]'
            ]
          : host.includes('bayt')
            ? [
                'li.pagination-next a',
                '.pagination .next a',
                'a[rel="next"]',
                'a[aria-label*="Next" i]'
              ]
            : [
                'a[rel="next"]',
                'button.next',
                'a.next',
                'a[aria-label*="Next" i]',
                '.pagination li.active + li a'
              ];

      // Read visible page numbers to detect current & last page accurately
      let currentPage = null;
      let lastPage = null;
      const curEl = document.querySelector(
        '.jobs-search-pagination__indicator-button--active, .artdeco-pagination__indicator--number.active button, .pagination li.active, [aria-current="page"], [aria-current="true"]'
      );
      if (curEl) {
        const m = (curEl.textContent || '').trim().match(/^(\\d{1,3})$/);
        if (m) currentPage = Number(m[1]);
      }
      const pageBtns = [...document.querySelectorAll(
        '.jobs-search-pagination__indicator-button, .artdeco-pagination__indicator--number button, .pagination li a, .pagination li button, nav[aria-label*="pagination" i] a, nav[aria-label*="pagination" i] button'
      )];
      const nums = [];
      for (const b of pageBtns) {
        if (!isAnyMatch(b)) continue;
        const m = (b.textContent || '').trim().match(/^(\\d{1,3})$/);
        if (m) nums.push(Number(m[1]));
      }
      if (nums.length) lastPage = Math.max(...nums);

      // URL fallback for LinkedIn/Indeed start param
      if (!currentPage && (host.includes('linkedin') || host.includes('indeed'))) {
        try {
          const u = new URL(location.href);
          const s = Number(u.searchParams.get('start') || 0);
          const step = host.includes('linkedin') ? 25 : 10;
          currentPage = Math.floor(s / step) + 1;
        } catch {}
      }

      let foundAnyBtn = false;
      for (const sel of selectors) {
        const matches = [...document.querySelectorAll(sel)].filter(isAnyMatch);
        if (matches.length) {
          foundAnyBtn = true;
          const enabled = matches.find(isEnabledNext);
          if (enabled) {
            return { hasNext: true, currentPage, lastPage, method: sel };
          }
        }
      }
      if (currentPage && lastPage && currentPage < lastPage) {
        return { hasNext: true, currentPage, lastPage, method: 'page_numbers' };
      }
      if (foundAnyBtn) {
        return { hasNext: false, currentPage, lastPage, reason: 'Next button is disabled (last page)' };
      }
      if (currentPage && lastPage && currentPage >= lastPage) {
        return { hasNext: false, currentPage, lastPage, reason: 'Reached final page number' };
      }
      // Single-page results or no pagination controls found
      return { hasNext: false, currentPage: currentPage || 1, lastPage: lastPage || 1, reason: 'No next page control visible (last page)' };
    })()`);
  },

  async clickNextPortalPage(webview) {
    if (!webview || typeof webview.executeJavaScript !== 'function') return { ok: false, reason: 'No active portal tab' };
    return webview.executeJavaScript(`(() => {
      const host = location.hostname.toLowerCase();
      const isVisEnabled = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        if (r.width <= 6 || r.height <= 6 || st.visibility === 'hidden' || st.display === 'none') return false;
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
        if (el.closest('.disabled, [aria-disabled="true"], .artdeco-button--disabled')) return false;
        if (/\\bdisabled\\b/i.test(String(el.className || ''))) return false;
        return true;
      };
      const isVisAny = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return r.width > 6 && r.height > 6 && st.visibility !== 'hidden' && st.display !== 'none';
      };
      const selectors = host.includes('linkedin')
        ? [
            'button[aria-label="View next page"]',
            'button.jobs-search-pagination__button--next',
            'button[aria-label*="Next" i]',
            '.artdeco-pagination__button--next'
          ]
        : host.includes('indeed')
          ? [
              'a[data-testid="pagination-page-next"]',
              'a[aria-label="Next Page"]',
              'nav[role="navigation"] a[aria-label*="Next" i]'
            ]
          : host.includes('bayt')
            ? [
                'li.pagination-next a',
                '.pagination .next a',
                'a[rel="next"]',
                'a[aria-label*="Next" i]'
              ]
            : [
                'a[rel="next"]',
                'button.next',
                'a.next',
                'a[aria-label*="Next" i]',
                '.pagination li.active + li a'
              ];
      let sawDisabledNext = false;
      for (const sel of selectors) {
        const all = [...document.querySelectorAll(sel)].filter(isVisAny);
        if (all.length) {
          const btn = all.find(isVisEnabled);
          if (btn) {
            btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
            btn.click();
            return { ok: true, method: sel };
          }
          sawDisabledNext = true;
        }
      }
      if (sawDisabledNext) {
        return { ok: false, isLastPage: true, reason: 'Already on the last page!' };
      }
      return { ok: false, isLastPage: true, reason: 'No next page button found (last page reached)' };
    })()`);
  },

  async scanGmailReplies(webview, companies = []) {
    if (!webview || typeof webview.executeJavaScript !== 'function') return { ok: false, reason: 'No Gmail tab', matches: [] };
    const payload = JSON.stringify((companies || []).slice(0, 120));
    return webview.executeJavaScript(`((appList) => {
      if (/accounts\\.google\\.com/i.test(location.hostname)) {
        return { ok: false, authRequired: true, reason: 'Gmail login required', matches: [] };
      }
      if (!/mail\\.google\\.com/i.test(location.hostname)) {
        return { ok: false, reason: 'Open Gmail inbox tab first', matches: [] };
      }
      const rows = [...document.querySelectorAll('tr.zA, [role="row"]')].slice(0, 50);
      const matches = [];
      const cleanWord = (s) => String(s || '').toLowerCase().replace(/\\b(llc|inc|ltd|group|dmcc|technologies|tech)\\b/gi, '').replace(/[^a-z0-9]+/g, ' ').trim();
      for (const r of rows) {
        const rawText = (r.innerText && r.innerText.trim().length > 5) ? r.innerText : (r.textContent || '');
        const text = rawText.replace(/\\s+/g, ' ').trim();
        if (text.length < 8) continue;
        const low = text.toLowerCase();
        const isInterview = /\\b(interview|assessment|coding\\s+challenge|hackerrank|testgorilla|codility|schedule\\s+(?:a|your)\\s+call|shortlisted|calendly)\\b/i.test(low);
        const isRejected = /\\b(unfortunately|not\\s+moving\\s+forward|other\\s+candidates|regret\\s+to\\s+inform|position\\s+has\\s+been\\s+filled)\\b/i.test(low);
        const isReplySignal = isInterview || isRejected || /\\b(application|candidate|recruiting|talent\\s+acquisition|hiring)\\b/i.test(low);
        if (!isReplySignal) continue;
        for (const app of appList) {
          const coClean = cleanWord(app.company);
          if (!coClean || coClean.length < 3) continue;
          if (/^(employer|company|target role|linkedin|indeed|bayt|naukrigulf)$/i.test(coClean)) continue;
          if (low.includes(coClean)) {
            matches.push({
              appId: app.id,
              company: app.company,
              signal: isInterview ? 'Interview' : (isRejected ? 'Rejected' : 'Replied'),
              snippet: text.slice(0, 180)
            });
            break;
          }
        }
      }
      return { ok: true, scannedRows: rows.length, matches };
    })(${payload})`).catch((err) => ({ ok: false, reason: err.message, matches: [] }));
  },

  async fillLinkedInMessage(webview, messageText = '') {
    if (!webview) return { ok: false, reason: 'No active webview' };
    const clean = JSON.stringify(String(messageText || '').trim());
    const frames = await this._runAllFrames(webview, `((msg) => {
      const queryAllDeep = (sel, root = document, out = []) => {
        if (!root || !root.querySelectorAll) return out;
        try { for (const node of root.querySelectorAll(sel)) out.push(node); } catch {}
        try {
          for (const host of root.querySelectorAll('*')) {
            if (host.shadowRoot) queryAllDeep(sel, host.shadowRoot, out);
          }
        } catch {}
        return out;
      };
      const boxes = queryAllDeep('div.msg-form__contenteditable, [contenteditable="true"], [role="textbox"], textarea').filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 100 || r.height < 22) return false;
        if (el.closest('header, nav, .search-global-typeahead')) return false;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') return false;
        const attrs = ((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('aria-placeholder') || '') + ' ' + (el.getAttribute('data-placeholder') || '') + ' ' + (el.getAttribute('placeholder') || '') + ' ' + (el.className || '')).toLowerCase();
        const wrap = el.closest('.msg-form, .msg-overlay-conversation-bubble, .msg-convo-wrapper, .msg-thread, [role="dialog"], form, section, aside')
          || el.parentElement?.parentElement?.parentElement?.parentElement
          || el.parentElement?.parentElement;
        const wrapTxt = (wrap?.innerText || '').toLowerCase();
        return /msg-form__contenteditable|write a message|type a message/i.test(attrs) ||
          (Boolean(el.closest('.msg-overlay-conversation-bubble, .msg-convo-wrapper, .msg-form, .msg-thread')) && !/search/i.test(attrs)) ||
          ((wrapTxt.includes('write a message') || (wrapTxt.includes('new message') && wrapTxt.includes('send'))) && wrapTxt.length < 3200);
      });
      const box = boxes[boxes.length - 1];
      if (!box) return { ok: false, reason: 'No open LinkedIn message box found on screen.' };
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      box.focus();
      if (box.tagName === 'TEXTAREA') {
        const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
        if (desc?.set) desc.set.call(box, msg);
        else box.value = msg;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        box.dispatchEvent(new Event('change', { bubbles: true }));
        box.style.outline = '2px solid #10b981';
        return { ok: true, length: box.value.length };
      }
      let inserted = false;
      try {
        document.execCommand('selectAll', false, null);
        inserted = document.execCommand('insertText', false, msg);
      } catch {}
      if (!inserted || !(box.innerText || '').trim()) {
        box.innerHTML = '';
        msg.split(/\\n/).forEach((line) => {
          const p = document.createElement('p');
          p.textContent = line || '\\u00a0';
          box.appendChild(p);
        });
        box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: msg }));
      } else {
        box.dispatchEvent(new Event('input', { bubbles: true }));
      }
      box.dispatchEvent(new Event('change', { bubbles: true }));
      box.style.outline = '2px solid #10b981';
      return { ok: true, length: (box.innerText || '').trim().length };
    })(${clean})`).catch((err) => [{ result: { ok: false, reason: err.message } }]);
    const okFrame = (frames || []).find((f) => f.result?.ok);
    return okFrame?.result || { ok: false, reason: 'No open LinkedIn message box found on screen.' };
  },

  async getSelectorHealth(webview) {
    if (!webview || typeof webview.executeJavaScript !== 'function') {
      return { ok: false, reason: 'No active portal webview', checks: [] };
    }
    return webview.executeJavaScript(`(() => {
      const host = location.hostname.toLowerCase();
      const count = (sel) => { try { return document.querySelectorAll(sel).length; } catch { return 0; } };
      const groups = host.includes('linkedin')
        ? [
            { name: 'Job Cards', selectors: ['li[data-occludable-job-id]', '.job-card-container', '.jobs-search-results__list-item'] },
            { name: 'Pagination Next', selectors: ['button[aria-label="View next page"]', 'button.jobs-search-pagination__button--next', '.artdeco-pagination__button--next'] },
            { name: 'JD Container', selectors: ['.jobs-description__content', '#job-details', '.jobs-box__html-content'] },
            { name: 'Message Box', selectors: ['.msg-form__contenteditable', 'div[role="textbox"][contenteditable="true"]'] }
          ]
        : host.includes('indeed')
          ? [
              { name: 'Job Cards', selectors: ['.job_seen_beacon', '[data-jk]', '.tapItem'] },
              { name: 'Pagination Next', selectors: ['a[data-testid="pagination-page-next"]', 'a[aria-label="Next Page"]'] },
              { name: 'JD Container', selectors: ['#jobDescriptionText', '.jobsearch-JobComponent-description'] }
            ]
          : host.includes('bayt')
            ? [
                { name: 'Job Cards', selectors: ['li[data-js-job]', '.has-pointer-d', 'article'] },
                { name: 'Pagination Next', selectors: ['li.pagination-next a', '.pagination .next a', 'a[rel="next"]'] },
                { name: 'JD Container', selectors: ['#job_description', '.card-content'] }
              ]
            : [
                { name: 'Job Cards', selectors: ['article.srp-tuple', '.srp-tuple', '[data-job-id]', 'a[href*="job"]'] },
                { name: 'Pagination Next', selectors: ['a[rel="next"]', 'a.next', 'button.next'] },
                { name: 'Form Inputs', selectors: ['input:not([type="hidden"])', 'textarea', 'select'] }
              ];
      const checks = groups.map((g) => {
        const matched = g.selectors.map((s) => ({ selector: s, count: count(s) })).filter((x) => x.count > 0);
        return { name: g.name, ok: matched.length > 0, matched };
      });
      return { ok: checks.some((c) => c.ok), host, url: location.href, checks };
    })()`).catch((err) => ({ ok: false, reason: err.message, checks: [] }));
  }
};
