/*
 * Fahrtkosten-Rechner für stuttgart.stadtmobil.de
 * Blendet eine Leiste mit einer Kostenschätzung ein. Die Preise werden aus
 * den Tariftabellen der Seite gelesen (auf der Tarifseite direkt aus dem DOM,
 * auf allen anderen Seiten von /privatkunden/preise-tarife/ nachgeladen).
 */
(function initContentScript() {
  'use strict';

  const ext = globalThis.browser || globalThis.chrome;
  const parser = globalThis.SMCalcParser;
  const calc = globalThis.SMCalcCalculator;
  const styles = globalThis.SMC_STYLES;

  if (!ext || !parser || !calc) return;
  if (document.getElementById('smc-root') || globalThis.__smcInitialized) return;
  globalThis.__smcInitialized = true;

  const PRICE_PAGE_URL = 'https://stuttgart.stadtmobil.de/privatkunden/preise-tarife/';
  const PRICE_PAGE_LABEL = 'stuttgart.stadtmobil.de/privatkunden/preise-tarife';
  const CACHE_KEY = 'smcTariffCacheV1';
  const PREFS_KEY = 'smcPrefsV1';
  const UI_KEY = 'smcUiV1';
  const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
  const FETCH_TIMEOUT_MS = 20000;

  const moneyFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
  const numberFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
  const dateTimeFormat = new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const state = {
    data: null,
    entry: null,
    freshness: 'loading',
    refreshing: false,
    loadError: null,
    loadErrorDetail: '',
    staleNote: '',
    prefs: { tariffId: null, classCode: null, lastStationClass: null },
    tariffId: null,
    classCode: null,
    collapsed: false,
    result: null,
  };

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function toDateTimeLocalValue(date) {
    return (
      date.getFullYear() +
      '-' +
      pad2(date.getMonth() + 1) +
      '-' +
      pad2(date.getDate()) +
      'T' +
      pad2(date.getHours()) +
      ':' +
      pad2(date.getMinutes())
    );
  }

  function roundedNow(stepMinutes) {
    const now = new Date();
    now.setSeconds(0, 0);
    const step = stepMinutes * 60000;
    return new Date(Math.ceil(now.getTime() / step) * step);
  }

  function formatCurrency(value) {
    return moneyFormat.format(Number.isFinite(value) ? value : 0);
  }

  function formatNumber(value) {
    return numberFormat.format(Number.isFinite(value) ? value : 0);
  }

  function formatTimestamp(ms) {
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return 'unbekannt';
    return dateTimeFormat.format(date) + ' Uhr';
  }

  function parseLocaleNumber(rawValue) {
    let text = String(rawValue == null ? '' : rawValue).trim().replace(/\s+/g, '');
    if (!text) return NaN;
    if (!/^-?[\d.,]+$/.test(text)) return NaN;
    if (text.includes(',') && text.includes('.')) {
      text = text.replace(/\./g, '').replace(',', '.');
    } else if (text.includes(',')) {
      if ((text.match(/,/g) || []).length > 1) return NaN;
      text = text.replace(',', '.');
    }
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) return NaN;
    const value = Number(text);
    return Number.isFinite(value) ? value : NaN;
  }

  function makeElement(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function isPrivatePricePage() {
    return /^\/privatkunden\/preise-tarife\/?$/.test(location.pathname);
  }

  // ---------------------------------------------------------------------------
  // Shadow DOM & Grundgerüst
  // ---------------------------------------------------------------------------

  const ICON_REFRESH =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.35 6.25"/><path d="M20 4v7h-7"/></svg>';
  const ICON_CHEVRON_DOWN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  const ICON_CHEVRON_UP =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';

  const TEMPLATE = `
    <div class="smc-shell">
      <section class="smc-panel" id="smc-panel" role="region" aria-label="Fahrtkostenrechner für stadtmobil Stuttgart">
        <div class="smc-inner">
          <header class="smc-head">
            <div class="smc-brand">
              <span class="smc-logo" aria-hidden="true">€</span>
              <span class="smc-brand-text">
                <span class="smc-title">Fahrtkosten-Rechner</span>
                <span class="smc-subtitle">stadtmobil Stuttgart</span>
              </span>
            </div>
            <div class="smc-head-right">
              <div class="smc-status" id="smc-status" data-tone="loading" role="status" aria-live="polite">
                <span class="smc-dot" aria-hidden="true"></span>
                <span class="smc-status-text" id="smc-status-text">Preise werden geladen …</span>
              </div>
              <button type="button" class="smc-icon-btn" id="smc-refresh" title="Preise von stuttgart.stadtmobil.de neu laden" aria-label="Preise aktualisieren">
                ${ICON_REFRESH}
              </button>
              <button type="button" class="smc-icon-btn" id="smc-collapse" title="Leiste einklappen" aria-label="Leiste einklappen" aria-expanded="true" aria-controls="smc-panel">
                ${ICON_CHEVRON_DOWN}
              </button>
            </div>
          </header>

          <div class="smc-body">
            <div class="smc-controls" role="group" aria-label="Eingaben zur Fahrtkostenschätzung">
              <div class="smc-field smc-field--tariff">
                <label class="smc-label" for="smc-tariff">Tarif</label>
                <select class="smc-select" id="smc-tariff" disabled></select>
              </div>
              <div class="smc-field smc-field--class">
                <label class="smc-label" for="smc-class">Fahrzeugklasse</label>
                <select class="smc-select" id="smc-class" disabled></select>
              </div>
              <div class="smc-field smc-field--duration">
                <label class="smc-label" for="smc-duration">Dauer</label>
                <div class="smc-group">
                  <input class="smc-input" id="smc-duration" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="2">
                  <select class="smc-select" id="smc-duration-unit" aria-label="Einheit der Dauer">
                    <option value="hours">Std.</option>
                    <option value="minutes">Min.</option>
                  </select>
                </div>
              </div>
              <div class="smc-field smc-field--distance">
                <label class="smc-label" for="smc-distance">Entfernung</label>
                <div class="smc-input-suffix">
                  <input class="smc-input" id="smc-distance" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="20">
                  <span class="smc-suffix" aria-hidden="true">km</span>
                </div>
              </div>
              <div class="smc-field smc-field--start" id="smc-start-field" hidden>
                <div class="smc-label-row">
                  <label class="smc-label" for="smc-start">Fahrtbeginn</label>
                  <button type="button" class="smc-now-btn" id="smc-now" title="Auf die nächste halbe Stunde zurücksetzen">jetzt</button>
                </div>
                <input class="smc-input" id="smc-start" type="datetime-local" step="1800">
              </div>
            </div>

            <div class="smc-result" id="smc-result" aria-live="polite">
              <div class="smc-result-top">
                <span class="smc-result-label">Voraussichtliche Fahrtkosten</span>
                <strong class="smc-total" id="smc-total">–</strong>
              </div>
              <div class="smc-breakdown" id="smc-breakdown">
                <div class="smc-message">Tarifdaten werden geladen …</div>
              </div>
              <div class="smc-warnings" id="smc-warnings" hidden></div>
              <button type="button" class="smc-retry" id="smc-retry" hidden>Erneut versuchen</button>
            </div>
          </div>

          <footer class="smc-foot">
            <div class="smc-source" id="smc-source">Preise werden von stuttgart.stadtmobil.de geladen …</div>
            <div class="smc-validity" id="smc-validity" hidden></div>
          </footer>
        </div>
      </section>

      <button type="button" class="smc-pill" id="smc-pill" hidden aria-label="Fahrtkostenrechner öffnen" title="Fahrtkostenrechner öffnen">
        <span class="smc-logo" aria-hidden="true">€</span>
        <span class="smc-pill-label">Fahrtkosten</span>
        <strong class="smc-pill-total" id="smc-pill-total">–</strong>
        ${ICON_CHEVRON_UP}
      </button>
    </div>
  `;

  const host = document.createElement('div');
  host.id = 'smc-root';

  const shadow = host.attachShadow({ mode: 'open' });
  let stylesAttached = false;
  try {
    if (typeof CSSStyleSheet === 'function' && 'adoptedStyleSheets' in shadow) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(styles || '');
      shadow.adoptedStyleSheets = [sheet];
      stylesAttached = true;
    }
  } catch (err) {
    stylesAttached = false;
  }
  if (!stylesAttached) {
    const styleEl = document.createElement('style');
    styleEl.textContent = styles || '';
    shadow.appendChild(styleEl);
  }

  const shell = document.createElement('div');
  shell.className = 'smc-shell';
  const templateDoc = new DOMParser().parseFromString('<body>' + TEMPLATE + '</body>', 'text/html');
  while (templateDoc.body.firstChild) {
    shell.appendChild(document.adoptNode(templateDoc.body.firstChild));
  }
  shadow.appendChild(shell);

  (document.body || document.documentElement).appendChild(host);

  // Falls die Seite (z. B. durch ein Framework) Teile des DOM neu aufbaut.
  if (typeof MutationObserver !== 'undefined') {
    const keepAttached = new MutationObserver(function reattach() {
      if (!host.isConnected) {
        (document.body || document.documentElement).appendChild(host);
      }
    });
    keepAttached.observe(document.documentElement, { childList: true });
  }

  // Tastendrücke in der Leiste nicht an die Seite weiterreichen.
  ['keydown', 'keyup', 'keypress'].forEach(function stopKey(type) {
    host.addEventListener(type, function block(event) {
      event.stopPropagation();
    });
  });

  const $ = function byId(id) {
    return shadow.getElementById(id);
  };

  const els = {
    panel: $('smc-panel'),
    status: $('smc-status'),
    statusText: $('smc-status-text'),
    refresh: $('smc-refresh'),
    collapse: $('smc-collapse'),
    tariff: $('smc-tariff'),
    classSelect: $('smc-class'),
    duration: $('smc-duration'),
    durationUnit: $('smc-duration-unit'),
    distance: $('smc-distance'),
    startField: $('smc-start-field'),
    start: $('smc-start'),
    now: $('smc-now'),
    result: $('smc-result'),
    total: $('smc-total'),
    breakdown: $('smc-breakdown'),
    warnings: $('smc-warnings'),
    retry: $('smc-retry'),
    source: $('smc-source'),
    validity: $('smc-validity'),
    pill: $('smc-pill'),
    pillTotal: $('smc-pill-total'),
  };

  els.start.value = toDateTimeLocalValue(roundedNow(30));

  // ---------------------------------------------------------------------------
  // Speicher
  // ---------------------------------------------------------------------------

  async function readStorage() {
    try {
      const stored = await ext.storage.local.get([CACHE_KEY, PREFS_KEY, UI_KEY]);
      return stored || {};
    } catch (err) {
      console.warn('[Fahrtkostenrechner] Speicher konnte nicht gelesen werden.', err);
      return {};
    }
  }

  async function saveCache(entry) {
    try {
      await ext.storage.local.set({ [CACHE_KEY]: entry });
    } catch (err) {
      console.warn('[Fahrtkostenrechner] Zwischenspeicher konnte nicht geschrieben werden.', err);
    }
  }

  async function persistPrefs() {
    try {
      await ext.storage.local.set({ [PREFS_KEY]: state.prefs });
    } catch (err) {
      console.warn('[Fahrtkostenrechner] Auswahl konnte nicht gespeichert werden.', err);
    }
  }

  async function persistUi() {
    try {
      await ext.storage.local.set({ [UI_KEY]: { collapsed: state.collapsed === true } });
    } catch (err) {
      console.warn('[Fahrtkostenrechner] Ansicht konnte nicht gespeichert werden.', err);
    }
  }

  function normalizeCacheEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const data = entry.data;
    if (!data || data.version !== parser.DATA_VERSION || !Array.isArray(data.tariffs) || !data.tariffs.length) {
      return null;
    }
    if (!Number.isFinite(entry.fetchedAt)) return null;
    return {
      data: data,
      fetchedAt: entry.fetchedAt,
      sourceUrl: typeof entry.sourceUrl === 'string' ? entry.sourceUrl : PRICE_PAGE_URL,
      origin: entry.origin === 'page' ? 'page' : 'fetch',
    };
  }

  function isCacheFresh(entry) {
    const age = Date.now() - entry.fetchedAt;
    return age <= CACHE_TTL_MS && age >= -5 * 60 * 1000;
  }

  // ---------------------------------------------------------------------------
  // Daten von der Seite holen
  // ---------------------------------------------------------------------------

  function tryParseCurrentPage() {
    if (!isPrivatePricePage()) return null;
    try {
      return parser.parseTariffDocument(document, {
        sourceUrl: PRICE_PAGE_URL,
        baseUrl: location.href,
      });
    } catch (err) {
      console.debug('[Fahrtkostenrechner] Tarifseite konnte nicht direkt gelesen werden.', err);
      return null;
    }
  }

  async function fetchLiveEntry() {
    const controller = new AbortController();
    const timer = setTimeout(function abortSlowRequest() {
      controller.abort();
    }, FETCH_TIMEOUT_MS);

    try {
      const url = new URL('/privatkunden/preise-tarife/?smc_refresh=' + Date.now(), location.origin).href;
      const response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'follow',
        signal: controller.signal,
        headers: { Accept: 'text/html,application/xhtml+xml' },
      });
      if (!response.ok) {
        throw new Error('HTTP ' + response.status);
      }
      const html = await response.text();
      const data = parser.parseTariffHtml(html, { sourceUrl: PRICE_PAGE_URL });
      return {
        data: data,
        fetchedAt: Date.now(),
        sourceUrl: PRICE_PAGE_URL,
        origin: 'fetch',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------------------------------------------------------------------------
  // Auswahl-Logik (Tarif / Fahrzeugklasse)
  // ---------------------------------------------------------------------------

  function findTariff(tariffId) {
    if (!state.data) return null;
    return state.data.tariffs.find(function byId(t) { return t.id === tariffId; }) || null;
  }

  function orderedClassCodes(tariff) {
    const codes = Array.isArray(tariff.classes) ? tariff.classes.slice() : Object.keys(tariff.rates || {});
    const station = codes.filter(function notShorty(code) { return code !== 'S'; });
    const shorty = codes.filter(function onlyShorty(code) { return code === 'S'; });
    return station.concat(shorty);
  }

  function classLabel(code) {
    if (state.data && state.data.classes && state.data.classes[code]) {
      return state.data.classes[code].label || code;
    }
    return code;
  }

  function resolveSelection() {
    if (!state.data || !state.data.tariffs.length) return;
    const prefs = state.prefs || {};

    let tariff = findTariff(prefs.tariffId);
    if (!tariff) tariff = findTariff('classic') || state.data.tariffs[0];

    const classes = orderedClassCodes(tariff);
    let classCode = null;

    if (prefs.classCode && classes.includes(prefs.classCode)) {
      classCode = prefs.classCode;
    }
    if (!classCode) {
      const candidates = [prefs.lastStationClass, prefs.classCode];
      for (let i = 0; i < candidates.length; i += 1) {
        const candidate = candidates[i];
        if (candidate && candidate !== 'S' && classes.includes(candidate)) {
          classCode = candidate;
          break;
        }
      }
    }
    if (!classCode) {
      classCode = classes.find(function notShorty(code) { return code !== 'S'; }) || classes[0];
    }

    state.tariffId = tariff.id;
    state.classCode = classCode;
    state.prefs = {
      tariffId: tariff.id,
      classCode: classCode,
      lastStationClass:
        classCode !== 'S'
          ? classCode
          : prefs.lastStationClass || (classes.includes('A') ? 'A' : null),
    };
  }

  function populateTariffSelect() {
    const select = els.tariff;
    select.replaceChildren();
    state.data.tariffs.forEach(function addOption(tariff) {
      const option = document.createElement('option');
      option.value = tariff.id;
      option.textContent = tariff.name;
      select.appendChild(option);
    });
    select.value = state.tariffId;
    const selectedTariff = findTariff(state.tariffId);
    select.title = selectedTariff ? selectedTariff.name : '';
  }

  function populateClassSelect() {
    const tariff = findTariff(state.tariffId);
    const select = els.classSelect;
    select.replaceChildren();
    if (!tariff) return;
    orderedClassCodes(tariff).forEach(function addOption(code) {
      const option = document.createElement('option');
      option.value = code;
      option.textContent = classLabel(code);
      option.title = classLabel(code);
      select.appendChild(option);
    });
    select.value = state.classCode;
    select.title = classLabel(state.classCode);
  }

  function setControlsReady(ready) {
    els.tariff.disabled = !ready;
    els.classSelect.disabled = !ready;
    els.panel.setAttribute('aria-busy', ready ? 'false' : 'true');
  }

  // ---------------------------------------------------------------------------
  // Darstellung
  // ---------------------------------------------------------------------------

  function setFieldInvalid(input, invalid) {
    if (invalid) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  function clearInvalidFields() {
    setFieldInvalid(els.duration, false);
    setFieldInvalid(els.distance, false);
    setFieldInvalid(els.start, false);
  }

  function renderStatus() {
    let tone = 'ok';
    let text = '';
    let title = '';

    switch (state.freshness) {
      case 'page':
        tone = 'ok';
        text = 'Live von dieser Seite';
        break;
      case 'fetch':
        tone = 'ok';
        text = 'Preise live geladen';
        break;
      case 'cache':
        tone = 'cache';
        text = 'Zwischengespeichert';
        break;
      case 'refreshing':
        tone = 'loading';
        text = 'Preise werden aktualisiert …';
        break;
      case 'stale':
        tone = 'error';
        text = 'Aktualisierung fehlgeschlagen – letzter Stand';
        break;
      case 'error':
        tone = 'error';
        text = 'Preise konnten nicht geladen werden';
        break;
      case 'loading':
      default:
        tone = 'loading';
        text = 'Preise werden geladen …';
        break;
    }

    if (state.entry) title = 'Stand: ' + formatTimestamp(state.entry.fetchedAt);
    if (state.freshness === 'stale' && state.loadErrorDetail) title = state.loadErrorDetail;
    if (state.freshness === 'error' && state.loadErrorDetail) title = state.loadErrorDetail;

    els.status.dataset.tone = tone;
    els.statusText.textContent = text;
    els.status.title = title;
  }

  function appendSourceLink(container) {
    const link = document.createElement('a');
    link.href = PRICE_PAGE_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = PRICE_PAGE_LABEL;
    link.title = 'Tarifseite in neuem Tab öffnen';
    container.appendChild(link);
  }

  function renderSource() {
    const source = els.source;
    source.replaceChildren();
    source.appendChild(document.createTextNode('Quelle: '));
    appendSourceLink(source);

    if (state.entry) {
      source.appendChild(
        document.createTextNode(' · Stand: ' + formatTimestamp(state.entry.fetchedAt))
      );
      if (state.staleNote) {
        source.appendChild(document.createTextNode(' · '));
        const note = makeElement('span', 'smc-stale-note', state.staleNote);
        note.title = state.loadErrorDetail || state.staleNote;
        source.appendChild(note);
      }
    } else if (state.freshness === 'error') {
      source.appendChild(document.createTextNode(' · nicht erreichbar'));
    } else {
      source.appendChild(document.createTextNode(' · wird geladen …'));
    }

    const validity = els.validity;
    validity.replaceChildren();
    const summary = state.data ? calc.formatValiditySummary(state.data.validity) : '';
    if (!summary) {
      validity.hidden = true;
      validity.removeAttribute('title');
      return;
    }

    validity.hidden = false;
    validity.title = (state.data.validity && state.data.validity.note) || summary;
    const icon = makeElement('i', 'smc-validity-icon', 'i');
    icon.setAttribute('aria-hidden', 'true');
    validity.appendChild(icon);

    const docUrl = state.data.validity && state.data.validity.documentUrl;
    if (typeof docUrl === 'string' && /^https?:\/\//i.test(docUrl)) {
      const link = document.createElement('a');
      link.href = docUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = summary;
      link.title = validity.title;
      validity.appendChild(link);
    } else {
      validity.appendChild(makeElement('span', '', summary));
    }
  }

  function syncRefreshButton() {
    els.refresh.disabled = state.refreshing;
    els.refresh.classList.toggle('is-spinning', state.refreshing);
  }

  function applyCollapsed(collapsed, options) {
    const opts = options || {};
    state.collapsed = collapsed === true;
    host.dataset.collapsed = state.collapsed ? 'true' : 'false';
    els.panel.hidden = state.collapsed;
    els.pill.hidden = !state.collapsed;
    els.collapse.setAttribute('aria-expanded', state.collapsed ? 'false' : 'true');

    if (opts.focus) {
      if (state.collapsed) els.pill.focus();
      else els.collapse.focus();
    }
    if (opts.persist) persistUi();
  }

  function formatKmDetail(km) {
    if (!km || !km.distanceKm) return '0 km';
    const breakdown = km.breakdown || [];
    if (!breakdown.length) return formatNumber(km.distanceKm) + ' km';
    return breakdown
      .map(function partText(part) {
        return formatNumber(part.km) + ' km × ' + formatCurrency(part.rate);
      })
      .join(' + ');
  }

  function appendBreakdownRow(label, detail, value) {
    const row = makeElement('div', 'smc-row');
    row.appendChild(makeElement('span', 'smc-row-label', label));
    row.appendChild(makeElement('span', 'smc-row-detail', detail));
    row.appendChild(makeElement('span', 'smc-row-value', value));
    els.breakdown.appendChild(row);
  }

  function renderMessage(title, text) {
    const wrapper = makeElement('div', 'smc-message');
    if (title) wrapper.appendChild(makeElement('strong', '', title));
    if (text) wrapper.appendChild(document.createTextNode(text));
    els.breakdown.replaceChildren(wrapper);
  }

  function renderWarnings(warnings) {
    els.warnings.replaceChildren();
    if (!warnings || !warnings.length) {
      els.warnings.hidden = true;
      return;
    }
    warnings.forEach(function addWarning(warning) {
      const row = makeElement('div', 'smc-warning');
      const icon = makeElement('span', 'smc-warning-icon', '!');
      icon.setAttribute('aria-hidden', 'true');
      row.appendChild(icon);
      row.appendChild(makeElement('span', '', warning.message));
      els.warnings.appendChild(row);
    });
    els.warnings.hidden = false;
  }

  function renderResult(result) {
    els.result.classList.remove('is-error');
    els.total.textContent = formatCurrency(result.total);
    els.pillTotal.textContent = formatCurrency(result.total);

    els.breakdown.replaceChildren();
    appendBreakdownRow('Zeit', result.time.label || '–', formatCurrency(result.timeCost));
    appendBreakdownRow('Kilometer', formatKmDetail(result.km), formatCurrency(result.kmCost));
    if (result.fee > 0) {
      appendBreakdownRow('Buchungsgebühr', 'pro Buchung', formatCurrency(result.fee));
    }

    renderWarnings(result.warnings);
    els.retry.hidden = true;
  }

  function renderInputError(message) {
    state.result = null;
    els.result.classList.add('is-error');
    els.total.textContent = '–';
    els.pillTotal.textContent = '–';
    renderMessage('', message);
    renderWarnings([]);
    els.retry.hidden = true;
  }

  function renderNoDataState() {
    els.result.classList.toggle('is-error', true);
    els.total.textContent = '–';
    els.pillTotal.textContent = '–';
    renderWarnings([]);

    if (state.freshness === 'error' && state.loadError) {
      renderMessage('Preise konnten nicht geladen werden', state.loadError);
      els.retry.hidden = false;
    } else {
      renderMessage('Tarifdaten werden geladen …', 'Die aktuellen Preise werden von stuttgart.stadtmobil.de geladen.');
      els.retry.hidden = true;
    }
  }

  function parseDurationInput() {
    const raw = els.duration.value.trim();
    const value = parseLocaleNumber(raw);
    if (!raw || !Number.isFinite(value) || value <= 0) {
      return { ok: false, error: 'Bitte eine Dauer größer als 0 eingeben.' };
    }
    const minutes = els.durationUnit.value === 'minutes' ? value : value * 60;
    if (minutes > calc.MAX_DURATION_MINUTES + 1e-6) {
      return { ok: false, error: 'Die Dauer darf höchstens 365 Tage (8.760 Stunden) betragen.' };
    }
    return { ok: true, minutes: minutes };
  }

  function parseDistanceInput() {
    const raw = els.distance.value.trim();
    const value = parseLocaleNumber(raw);
    if (!raw || !Number.isFinite(value) || value < 0) {
      return { ok: false, error: 'Bitte eine Entfernung von 0 km oder mehr eingeben.' };
    }
    if (value > calc.MAX_DISTANCE_KM + 1e-6) {
      return { ok: false, error: 'Die Entfernung darf höchstens 100.000 km betragen.' };
    }
    return { ok: true, km: value };
  }

  function updateResult() {
    clearInvalidFields();

    if (!state.data) {
      state.result = null;
      els.startField.hidden = true;
      renderNoDataState();
      return;
    }

    const tariff = findTariff(state.tariffId);
    const rate = tariff && tariff.rates[state.classCode];
    if (!rate) {
      renderInputError('Bitte Tarif und Fahrzeugklasse wählen.');
      return;
    }

    const needsStart = calc.requiresStart(rate);
    els.startField.hidden = !needsStart;
    if (needsStart && !els.start.value) {
      els.start.value = toDateTimeLocalValue(roundedNow(30));
    }

    const duration = parseDurationInput();
    if (!duration.ok) {
      setFieldInvalid(els.duration, true);
      renderInputError(duration.error);
      return;
    }

    const distance = parseDistanceInput();
    if (!distance.ok) {
      setFieldInvalid(els.distance, true);
      renderInputError(distance.error);
      return;
    }

    let startDate = new Date();
    if (needsStart) {
      startDate = new Date(els.start.value);
      if (Number.isNaN(startDate.getTime())) {
        setFieldInvalid(els.start, true);
        renderInputError('Bitte einen gültigen Fahrtbeginn wählen.');
        return;
      }
    }

    try {
      const result = calc.calculateTrip({
        data: state.data,
        tariffId: state.tariffId,
        classCode: state.classCode,
        durationMinutes: duration.minutes,
        distanceKm: distance.km,
        startDate: startDate,
      });
      state.result = result;
      renderResult(result);
    } catch (err) {
      renderInputError((err && err.message) || 'Die Kosten konnten nicht berechnet werden.');
    }
  }

  // ---------------------------------------------------------------------------
  // Tarifdaten anwenden / aktualisieren
  // ---------------------------------------------------------------------------

  function applyEntry(entry, meta) {
    const options = meta || {};
    state.entry = entry;
    state.data = entry.data;
    state.loadError = null;
    state.loadErrorDetail = '';
    state.staleNote = '';
    state.freshness = options.freshness || 'fetch';

    resolveSelection();
    populateTariffSelect();
    populateClassSelect();
    setControlsReady(true);
    persistPrefs();

    renderStatus();
    renderSource();
    updateResult();
  }

  async function refreshTariffs() {
    if (state.refreshing) return;
    state.refreshing = true;
    state.freshness = state.data ? 'refreshing' : 'loading';
    if (!state.data) {
      state.loadError = null;
      state.loadErrorDetail = '';
      state.staleNote = '';
      renderSource();
      updateResult();
    }
    renderStatus();
    syncRefreshButton();

    try {
      const entry = await fetchLiveEntry();
      await saveCache(entry);
      state.refreshing = false;
      applyEntry(entry, { freshness: 'fetch' });
    } catch (err) {
      state.refreshing = false;
      const detail =
        err && err.name === 'AbortError'
          ? 'Zeitüberschreitung beim Laden der Tarifseite.'
          : (err && err.message) || 'Unbekannter Fehler';

      if (state.data) {
        state.freshness = 'stale';
        state.staleNote = 'Aktualisierung fehlgeschlagen.';
        state.loadErrorDetail = detail;
        renderStatus();
        renderSource();
        updateResult();
      } else {
        state.freshness = 'error';
        state.loadError =
          'Die Preise konnten nicht von stuttgart.stadtmobil.de geladen werden. Bitte prüfe deine Verbindung und versuche es erneut.';
        state.loadErrorDetail = detail;
        state.staleNote = '';
        renderStatus();
        renderSource();
        updateResult();
      }
    } finally {
      state.refreshing = false;
      syncRefreshButton();
    }
  }

  // ---------------------------------------------------------------------------
  // Ereignisse
  // ---------------------------------------------------------------------------

  els.tariff.addEventListener('change', function onTariffChange() {
    const tariff = findTariff(els.tariff.value);
    if (!tariff) return;
    const classes = orderedClassCodes(tariff);
    let classCode = state.classCode;
    if (!classes.includes(classCode)) {
      const fallback = [state.prefs.lastStationClass, state.classCode].find(function usable(code) {
        return code && code !== 'S' && classes.includes(code);
      });
      classCode = fallback || classes.find(function notShorty(code) { return code !== 'S'; }) || classes[0];
    }
    state.tariffId = tariff.id;
    state.classCode = classCode;
    state.prefs.tariffId = tariff.id;
    state.prefs.classCode = classCode;
    if (classCode !== 'S') state.prefs.lastStationClass = classCode;
    els.tariff.title = tariff.name;

    populateClassSelect();
    persistPrefs();
    updateResult();
  });

  els.classSelect.addEventListener('change', function onClassChange() {
    state.classCode = els.classSelect.value;
    state.prefs.tariffId = state.tariffId;
    state.prefs.classCode = state.classCode;
    if (state.classCode !== 'S') state.prefs.lastStationClass = state.classCode;
    els.classSelect.title = classLabel(state.classCode);
    persistPrefs();
    updateResult();
  });

  els.duration.addEventListener('input', updateResult);
  els.durationUnit.addEventListener('change', updateResult);
  els.distance.addEventListener('input', updateResult);
  els.start.addEventListener('input', updateResult);
  els.start.addEventListener('change', updateResult);

  els.now.addEventListener('click', function resetStart() {
    els.start.value = toDateTimeLocalValue(roundedNow(30));
    els.start.focus();
    updateResult();
  });

  els.refresh.addEventListener('click', function onRefreshClick() {
    refreshTariffs();
  });

  els.retry.addEventListener('click', function onRetryClick() {
    refreshTariffs();
  });

  els.collapse.addEventListener('click', function onCollapseClick() {
    applyCollapsed(true, { focus: true, persist: true });
  });

  els.pill.addEventListener('click', function onExpandClick() {
    applyCollapsed(false, { focus: true, persist: true });
  });

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------

  async function init() {
    syncRefreshButton();
    applyCollapsed(false, { focus: false, persist: false });
    renderStatus();
    renderSource();
    renderNoDataState();

    const stored = await readStorage();

    const rawPrefs = stored[PREFS_KEY];
    if (rawPrefs && typeof rawPrefs === 'object') {
      state.prefs = {
        tariffId: typeof rawPrefs.tariffId === 'string' ? rawPrefs.tariffId : null,
        classCode: typeof rawPrefs.classCode === 'string' ? rawPrefs.classCode : null,
        lastStationClass:
          typeof rawPrefs.lastStationClass === 'string' ? rawPrefs.lastStationClass : null,
      };
    }

    const ui = stored[UI_KEY];
    if (ui && typeof ui === 'object' && ui.collapsed === true) {
      applyCollapsed(true, { focus: false, persist: false });
    }

    // Auf der Tarifseite direkt das aktuelle DOM auslesen ("Live von dieser Seite").
    const liveData = tryParseCurrentPage();
    if (liveData) {
      const entry = {
        data: liveData,
        fetchedAt: Date.now(),
        sourceUrl: PRICE_PAGE_URL,
        origin: 'page',
      };
      saveCache(entry);
      applyEntry(entry, { freshness: 'page' });
      return;
    }

    const cached = normalizeCacheEntry(stored[CACHE_KEY]);
    if (cached) {
      applyEntry(cached, { freshness: 'cache' });
      if (!isCacheFresh(cached)) {
        // Veralteten Zwischenspeicher sofort anzeigen und im Hintergrund aktualisieren.
        refreshTariffs();
      }
      return;
    }

    await refreshTariffs();
  }

  init().catch(function onFatal(err) {
    console.error('[Fahrtkostenrechner] Unerwarteter Fehler.', err);
    state.freshness = 'error';
    state.entry = null;
    state.data = null;
    state.loadError = 'Beim Laden der Tarifdaten ist ein unerwarteter Fehler aufgetreten.';
    state.loadErrorDetail = (err && err.message) || '';
    setControlsReady(false);
    renderStatus();
    renderSource();
    renderNoDataState();
  });
})();
