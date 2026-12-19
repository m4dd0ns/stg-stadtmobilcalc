/*
 * Liest die Tarif- und Preistabellen der stadtmobil-Stuttgart-Seite
 * ("/privatkunden/preise-tarife/") und wandelt sie in ein einheitliches
 * Datenmodell um. Keine Preise sind hier fest hinterlegt – alle Beträge
 * stammen aus dem übergebenen HTML/Dokument.
 */
(function initParser(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.SMCalcParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createParser() {
  'use strict';

  const DATA_VERSION = 1;

  const DEFAULT_CLASS_NAMES = {
    S: 'shorty',
    A: 'Mini',
    B: 'Kleinwagen',
    C: 'Kombi',
    D: 'Exklusiv',
    F: 'Kleinbus, Transporter',
  };
  const DEFAULT_CLASS_ORDER = ['S', 'A', 'B', 'C', 'D', 'F'];

  function cleanText(value) {
    return String(value == null ? '' : value)
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeHeader(value) {
    return cleanText(value)
      .toLowerCase()
      .replace(/[*†‡]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseDecimalString(raw) {
    let s = String(raw).replace(/\s/g, '');
    if (s.includes(',') && s.includes('.')) {
      // Annahme: Punkt = Tausender, Komma = Dezimaltrenner (deutsches Format)
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(',', '.');
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function parseMoney(text) {
    const s = cleanText(text);
    if (!s || /^[-–—]+$/.test(s)) return null;
    const compact = s.replace(/\s/g, '');
    const match = compact.match(/-?\d[\d.,]*/);
    if (!match) return null;
    return parseDecimalString(match[0]);
  }

  function slugify(value) {
    return cleanText(value)
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function isoFromGermanDate(day, month, year) {
    const d = Number(day);
    const m = Number(month);
    const y = Number(year);
    if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
    const date = new Date(Date.UTC(y, m - 1, d));
    if (
      date.getUTCFullYear() !== y ||
      date.getUTCMonth() !== m - 1 ||
      date.getUTCDate() !== d
    ) {
      return null;
    }
    return (
      String(y).padStart(4, '0') +
      '-' +
      String(m).padStart(2, '0') +
      '-' +
      String(d).padStart(2, '0')
    );
  }

  /** Liest Tabellenzeilen inkl. Auflösung von Spaltenüberspannungen (colspan). */
  function extractRows(table) {
    const trs = Array.from(table.querySelectorAll('tr'));
    return trs.map(function mapRow(tr) {
      const cells = Array.from(tr.children).filter(function isCell(el) {
        const tag = el.tagName ? el.tagName.toLowerCase() : '';
        return tag === 'td' || tag === 'th';
      });
      const out = [];
      cells.forEach(function addCell(cell) {
        const spanAttr = cell.getAttribute('colspan');
        const span = Math.max(1, parseInt(spanAttr || '1', 10) || 1);
        out.push(cleanText(cell.textContent));
        for (let i = 1; i < span; i += 1) out.push('');
      });
      return out;
    });
  }

  /**
   * Ordnet eine Spaltenüberschrift einer Preisart zu.
   * Unterstützt die Tabellen von 2026 sowie die ab 2027 gültige Struktur
   * (u. a. shorty mit 24-Std./Wochenpreis und km-Staffel ab 301 km).
   */
  function classifyColumn(text) {
    const h = normalizeHeader(text);
    if (!h) return null;

    if (/buchungsgeb/.test(h)) {
      return { kind: 'fee' };
    }

    if (/(?:^|\b)10\s*[- ]?\s*min/.test(h)) {
      return { kind: 'tenMin' };
    }

    if (/(?:^|\b)24\s*(?:std\.?|stunden?)(?:\b|$)/.test(h)) {
      return { kind: 'day' };
    }

    if (/\bwoche(?:n)?\b/.test(h)) {
      return { kind: 'week' };
    }

    if (/(?:pro\s*km|kilometer|\bkm\b)/.test(h)) {
      const upTo = h.match(/bis\s*(?:zu\s*)?(\d+)/);
      const abFrom = h.match(/ab\s*(?:dem\s*)?(\d+)/);
      return {
        kind: 'km',
        upTo: upTo ? parseInt(upTo[1], 10) : null,
        abFrom: abFrom ? parseInt(abFrom[1], 10) : null,
      };
    }

    if (/(?:pro\s*stunde|pro\s*std\.?|\bstunde\b|\bstd\.?\b)/.test(h)) {
      let days = 'all';
      if (/mo\.?\s*[-–]\s*fr\.?/.test(h)) days = 'weekday';
      else if (/sa\.?\s*[-–]\s*so\.?/.test(h)) days = 'weekend';

      const hours = h.match(/(\d{1,2})\s*[-–]\s*(\d{1,2})\s*(?:uhr|h\b)/);
      const start = hours ? parseInt(hours[1], 10) : 0;
      const end = hours ? parseInt(hours[2], 10) : 24;
      return { kind: 'hourly', days: days, start: start, end: end };
    }

    return null;
  }

  function analyzeRateTable(rows) {
    const limit = Math.min(rows.length, 5);
    for (let r = 0; r < limit; r += 1) {
      const row = rows[r];
      if (!row || row.length < 3) continue;
      if (!/(?:fahrzeug|klasse|tarif)/.test(normalizeHeader(row[0]))) continue;

      const cols = row.map(function classify(cell, index) {
        if (index === 0) return null;
        return classifyColumn(cell);
      });
      const specs = cols.filter(Boolean);
      const hasKm = specs.some(function isKm(s) { return s.kind === 'km'; });
      const hasTime = specs.some(function isTime(s) {
        return s.kind === 'hourly' || s.kind === 'day' || s.kind === 'week' || s.kind === 'tenMin';
      });
      if (hasKm && hasTime) {
        return { headerIndex: r, cols: cols };
      }
    }
    return null;
  }

  function buildKmTiers(specs) {
    const valid = specs
      .filter(function hasRate(s) { return s.rate != null; })
      .sort(function byCol(a, b) { return a.col - b.col; });
    if (!valid.length) return null;

    const allFlat = valid.every(function isFlat(s) {
      return s.upTo == null && s.abFrom == null;
    });
    if (allFlat) {
      return [{ fromKm: 0, toKm: null, rate: valid[0].rate }];
    }

    const tiers = valid.map(function toTier(s) {
      return {
        fromKm: s.abFrom != null ? Math.max(0, s.abFrom - 1) : null,
        toKm: s.upTo != null ? s.upTo : null,
        rate: s.rate,
      };
    });

    let previousUpper = 0;
    tiers.forEach(function fillLower(tier) {
      if (tier.fromKm == null) tier.fromKm = previousUpper;
      if (tier.toKm != null) previousUpper = Math.max(previousUpper, tier.toKm);
    });

    tiers.forEach(function fillUpper(tier, index) {
      if (tier.toKm != null) return;
      for (let i = index + 1; i < tiers.length; i += 1) {
        if (tiers[i].fromKm != null && tiers[i].fromKm > tier.fromKm) {
          tier.toKm = tiers[i].fromKm;
          return;
        }
      }
    });

    tiers.sort(function byLower(a, b) {
      return a.fromKm - b.fromKm;
    });
    return tiers;
  }

  function parseRateRows(rows, analyzed) {
    const rates = [];
    const cols = analyzed.cols;

    for (let r = analyzed.headerIndex + 1; r < rows.length; r += 1) {
      const row = rows[r];
      if (!row || row.length < 2) continue;
      const first = cleanText(row[0]);
      if (!first) continue;

      const codeMatch = first.match(/^([A-Z])(?:\s|$)/);
      if (!codeMatch) continue;
      const code = codeMatch[1];

      const rate = {
        code: code,
        rowLabel: first,
        isShorty: code === 'S' || /shorty/i.test(first),
        tenMin: null,
        hourly: [],
        day: null,
        week: null,
        km: null,
        bookingFee: 0,
      };
      const kmSpecs = [];
      let foundValue = false;

      cols.forEach(function readColumn(spec, colIndex) {
        if (!spec) return;
        const value = parseMoney(row[colIndex]);
        if (value == null) return;
        foundValue = true;

        switch (spec.kind) {
          case 'fee':
            rate.bookingFee = value;
            break;
          case 'tenMin':
            rate.tenMin = value;
            break;
          case 'day':
            rate.day = value;
            break;
          case 'week':
            rate.week = value;
            break;
          case 'hourly':
            rate.hourly.push({
              days: spec.days,
              start: spec.start,
              end: spec.end,
              rate: value,
            });
            break;
          case 'km':
            kmSpecs.push({
              col: colIndex,
              upTo: spec.upTo,
              abFrom: spec.abFrom,
              rate: value,
            });
            break;
          default:
            break;
        }
      });

      if (!foundValue) continue;

      rate.km = buildKmTiers(kmSpecs);
      const hasTimePrice =
        rate.hourly.length > 0 ||
        rate.day != null ||
        rate.week != null ||
        rate.tenMin != null;
      if (!rate.km || !hasTimePrice) continue;

      rate.hourly.sort(function sortBands(a, b) {
        const order = { all: 0, weekday: 1, weekend: 2 };
        if (order[a.days] !== order[b.days]) return order[a.days] - order[b.days];
        return a.start - b.start;
      });

      rates.push(rate);
    }

    return rates;
  }

  function parseLegendTable(rows) {
    const found = {};
    rows.forEach(function readRow(row) {
      if (!row || row.length < 2) return;
      for (let i = 0; i < row.length - 1; i += 1) {
        const code = cleanText(row[i]);
        if (!/^[A-Z]{1,2}$/.test(code)) continue;
        const name = cleanText(row[i + 1]);
        if (!name || /^\d/.test(name) || /^[A-Z]{1,2}$/.test(name)) continue;
        if (!found[code]) found[code] = name;
        break;
      }
    });
    return found;
  }

  function deriveTariffName(h1, h2, h3) {
    const headings = [h1, h2, h3].filter(Boolean);
    for (let i = 0; i < headings.length; i += 1) {
      const match = headings[i].match(/^Tarif\s+(.+)$/i);
      if (match) return cleanText(match[1]);
    }
    for (let i = 0; i < headings.length; i += 1) {
      const match = headings[i].match(/^Fahrtkosten\s+(?:Tarif\s+|für\s+)?(.+)$/i);
      if (match && !/^tarif$/i.test(match[1])) return cleanText(match[1]);
    }
    return cleanText(h2 || h1 || 'Tarif');
  }

  function extractValidity(doc, root, baseUrl) {
    const validity = {
      note: null,
      validFrom: null,
      validUntil: null,
      nextValidFrom: null,
      documentUrl: null,
    };

    if (!root || !root.querySelectorAll) return validity;

    const paragraphs = Array.from(root.querySelectorAll('p, li'));
    let bestText = null;
    let bestEl = null;

    for (let i = 0; i < paragraphs.length; i += 1) {
      const text = cleanText(paragraphs[i].textContent);
      if (!/tarifordnung/i.test(text) || !/gültig/i.test(text)) continue;
      if (!/\d{1,2}\.\d{1,2}\.\d{4}/.test(text)) continue;
      if (!bestText || text.length > bestText.length) {
        bestText = text;
        bestEl = paragraphs[i];
      }
    }

    if (bestText) {
      validity.note = bestText;

      const range = bestText.match(
        /gültig\s+vom\s+(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s+bis\s+(?:zum\s+|einschließlich\s+)?(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/i
      );
      if (range) {
        validity.validFrom = isoFromGermanDate(range[1], range[2], range[3]);
        validity.validUntil = isoFromGermanDate(range[4], range[5], range[6]);
      }

      const until = bestText.match(
        /gültig\s+bis\s+(?:zum\s+|einschließlich\s+)?(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/i
      );
      if (until) validity.validUntil = isoFromGermanDate(until[1], until[2], until[3]);

      const from = bestText.match(/gültig\s+ab\s+(?:dem\s+)?(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/i);
      if (from) validity.validFrom = isoFromGermanDate(from[1], from[2], from[3]);

      // "Neue Tarifordnung ... ab ... gültig" kündigt eine Folgeordnung an.
      const announced =
        bestText.match(
          /neue[nr]?\s+[^.]{0,100}?ab\s+(?:dem\s+)?(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s+gültig/i
        ) ||
        bestText.match(
          /neue[nr]?\s+[^.]{0,100}?gültig\s+ab\s+(?:dem\s+)?(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/i
        );
      if (announced) {
        validity.nextValidFrom = isoFromGermanDate(announced[1], announced[2], announced[3]);
      } else if (validity.validUntil) {
        // Falls die Seite "gültig bis X ... ab Y gültig" ohne das Wort "neue" formuliert.
        const later = bestText.match(/ab\s+(?:dem\s+)?(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s+gültig/i);
        if (later) {
          const candidate = isoFromGermanDate(later[1], later[2], later[3]);
          if (candidate && candidate > validity.validUntil) validity.nextValidFrom = candidate;
        }
      }
      if (validity.nextValidFrom && validity.nextValidFrom === validity.validUntil) {
        validity.nextValidFrom = null;
      }
    }

    const links = Array.from(root.querySelectorAll('a[href]'));
    const tariffLink = links.find(function findTariffLink(a) {
      const href = a.getAttribute('href') || '';
      return /tarifordnung/i.test(href) || /tarifordnung/i.test(cleanText(a.textContent));
    });
    if (tariffLink) {
      try {
        const parsedUrl = new URL(tariffLink.getAttribute('href'), baseUrl);
        if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
          validity.documentUrl = parsedUrl.href;
        }
      } catch (err) {
        validity.documentUrl = null;
      }
    }

    return validity;
  }

  function resolveBaseUrl(doc, options) {
    if (options && options.baseUrl) return options.baseUrl;
    if (options && options.sourceUrl) return options.sourceUrl;
    if (doc && doc.baseURI && /^https?:/i.test(doc.baseURI)) return doc.baseURI;
    const canonical = doc && doc.querySelector ? doc.querySelector('link[rel="canonical"]') : null;
    if (canonical && canonical.href) return canonical.href;
    return 'https://stuttgart.stadtmobil.de/privatkunden/preise-tarife/';
  }

  /**
   * Parst ein Dokument (oder ein Dokumentfragment) der Tarifseite.
   * @param {Document} doc
   * @param {{sourceUrl?: string, baseUrl?: string}} [options]
   */
  function parseTariffDocument(doc, options) {
    if (!doc || typeof doc.querySelectorAll !== 'function') {
      throw new Error('Kein gültiges Dokument zum Auslesen der Tarife übergeben.');
    }

    const root = doc.querySelector('#stadtmobil__content') || doc.body || doc.documentElement;
    if (!root) throw new Error('Der Seiteninhalt konnte nicht gelesen werden.');

    const baseUrl = resolveBaseUrl(doc, options);
    const elements = Array.from(root.querySelectorAll('h1, h2, h3, table'));
    const legend = {};
    const tariffMap = new Map();
    const tariffOrder = [];

    let currentH1 = '';
    let currentH2 = '';
    let currentH3 = '';

    elements.forEach(function visit(el) {
      const tag = el.tagName ? el.tagName.toLowerCase() : '';

      if (tag === 'h1') {
        currentH1 = cleanText(el.textContent);
        currentH2 = '';
        currentH3 = '';
        return;
      }
      if (tag === 'h2') {
        currentH2 = cleanText(el.textContent);
        currentH3 = '';
        return;
      }
      if (tag === 'h3') {
        currentH3 = cleanText(el.textContent);
        return;
      }
      if (tag !== 'table') return;

      const rows = extractRows(el);

      // Legende "Unsere Fahrzeugklassen" (S, A, B, C, D, F) einlesen.
      if (/fahrzeugklassen/i.test(currentH1 + ' ' + currentH2 + ' ' + currentH3)) {
        const foundLegend = parseLegendTable(rows);
        Object.keys(foundLegend).forEach(function addLegend(code) {
          if (!legend[code]) legend[code] = foundLegend[code];
        });
        return;
      }

      const analyzed = analyzeRateTable(rows);
      if (!analyzed) return;

      const rates = parseRateRows(rows, analyzed);
      if (!rates.length) return;

      const tariffName = deriveTariffName(currentH1, currentH2, currentH3);
      const tariffId = slugify(tariffName) || 'tarif';
      let tariff = tariffMap.get(tariffId);
      if (!tariff) {
        tariff = {
          id: tariffId,
          name: tariffName,
          classes: [],
          rates: {},
        };
        tariffMap.set(tariffId, tariff);
        tariffOrder.push(tariffId);
      }

      rates.forEach(function addRate(rate) {
        if (!tariff.rates[rate.code]) tariff.classes.push(rate.code);
        tariff.rates[rate.code] = rate;
      });
    });

    const tariffs = tariffOrder
      .map(function getTariff(id) { return tariffMap.get(id); })
      .filter(function hasTariffs(t) { return t && Object.keys(t.rates).length > 0; });

    if (!tariffs.length) {
      throw new Error('Auf der Seite wurden keine Tarifdaten gefunden.');
    }

    // Klassenreihenfolge anhand der Seite festlegen (bekannte Klassen zuerst).
    const allCodes = [];
    tariffs.forEach(function collect(t) {
      t.classes.forEach(function add(code) {
        if (!allCodes.includes(code)) allCodes.push(code);
      });
    });

    Object.keys(legend).forEach(function addLegendCode(code) {
      if (!allCodes.includes(code) && DEFAULT_CLASS_NAMES[code]) allCodes.push(code);
    });

    function classRank(code) {
      const idx = DEFAULT_CLASS_ORDER.indexOf(code);
      if (idx >= 0) return idx;
      const legendCodes = Object.keys(legend);
      const lIdx = legendCodes.indexOf(code);
      if (lIdx >= 0) return 100 + lIdx;
      return 1000;
    }

    allCodes.sort(function byClassOrder(a, b) {
      return classRank(a) - classRank(b) || a.localeCompare(b);
    });

    tariffs.forEach(function sortClassList(t) {
      t.classes.sort(function byClassOrder(a, b) {
        return classRank(a) - classRank(b) || a.localeCompare(b);
      });
    });

    const classes = {};
    allCodes.forEach(function buildClass(code) {
      const name =
        legend[code] ||
        DEFAULT_CLASS_NAMES[code] ||
        (function fallbackName() {
          for (let i = 0; i < tariffs.length; i += 1) {
            const rate = tariffs[i].rates[code];
            if (rate && rate.rowLabel) {
              const rest = cleanText(rate.rowLabel.replace(/^[A-Z]\s*/, ''));
              if (rest) return rest;
            }
          }
          return '';
        })();
      classes[code] = {
        code: code,
        name: name,
        label: name ? code + ' · ' + name : code,
      };
    });

    // Nicht benötigte Legendeneinträge entfernen, damit nur echte Klassen im Modell stehen.
    Object.keys(classes).forEach(function prune(code) {
      if (!allCodes.includes(code)) delete classes[code];
    });

    return {
      version: DATA_VERSION,
      sourceUrl: (options && options.sourceUrl) || baseUrl,
      pageTitle: cleanText(doc.title || ''),
      validity: extractValidity(doc, root, baseUrl),
      tariffs: tariffs,
      classes: classes,
      classOrder: allCodes.slice(),
      parsedAt: Date.now(),
    };
  }

  function parseTariffHtml(html, options) {
    if (typeof DOMParser === 'undefined') {
      throw new Error('DOMParser ist in dieser Umgebung nicht verfügbar.');
    }
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    return parseTariffDocument(doc, options);
  }

  return {
    DATA_VERSION: DATA_VERSION,
    parseTariffDocument: parseTariffDocument,
    parseTariffHtml: parseTariffHtml,
    // Für Tests / Wiederverwendung
    _internals: {
      cleanText: cleanText,
      parseMoney: parseMoney,
      classifyColumn: classifyColumn,
      buildKmTiers: buildKmTiers,
      extractValidity: extractValidity,
      slugify: slugify,
    },
  };
});
