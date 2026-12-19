'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const parser = require('../extension/shared/parser.js');

const FIXTURES = path.join(__dirname, 'fixtures');
const SOURCE_URL = 'https://stuttgart.stadtmobil.de/privatkunden/preise-tarife/';

function readFixture(name) {
  return fs.readFileSync(path.join(FIXTURES, name), 'utf8');
}

function parseHtml(html) {
  const dom = new JSDOM(html, { url: SOURCE_URL });
  return {
    dom,
    data: parser.parseTariffDocument(dom.window.document, { sourceUrl: SOURCE_URL }),
  };
}

test('parst die private Tarifseite 2026 vollständig', () => {
  const { data } = parseHtml(readFixture('preise-privat-2026.html'));

  assert.deepEqual(
    data.tariffs.map((t) => t.id),
    ['shorty', 'classic', 'basic', 'easy', 'business']
  );
  assert.deepEqual(
    data.tariffs.map((t) => t.name),
    ['Shorty', 'Classic', 'Basic', 'Easy', 'Business']
  );

  assert.equal(data.classes.S.label, 'S · shorty');
  assert.equal(data.classes.B.label, 'B · Klein-, Kastenwagen, Elektro');
  assert.equal(data.classes.F.label, 'F · Kleinbus, Transporter');

  const shorty = data.tariffs.find((t) => t.id === 'shorty');
  assert.deepEqual(shorty.classes, ['S']);
  const shortyS = shorty.rates.S;
  assert.equal(shortyS.isShorty, true);
  assert.equal(shortyS.tenMin, 1);
  assert.equal(shortyS.hourly.length, 1);
  assert.equal(shortyS.hourly[0].rate, 5);
  assert.equal(shortyS.day, null);
  assert.equal(shortyS.week, null);
  assert.deepEqual(shortyS.km, [{ fromKm: 0, toKm: null, rate: 0.7 }]);
  assert.equal(shortyS.bookingFee, 1);

  const classicA = data.tariffs.find((t) => t.id === 'classic').rates.A;
  assert.equal(classicA.hourly[0].rate, 0);
  assert.equal(classicA.hourly[1].rate, 1.9);
  assert.equal(classicA.day, 22);
  assert.equal(classicA.week, 130);
  assert.deepEqual(classicA.km, [
    { fromKm: 0, toKm: 100, rate: 0.29 },
    { fromKm: 100, toKm: 700, rate: 0.27 },
    { fromKm: 700, toKm: null, rate: 0.27 },
  ]);

  const classicS = data.tariffs.find((t) => t.id === 'classic').rates.S;
  assert.equal(classicS.tenMin, 0.5);
  assert.equal(classicS.hourly[0].rate, 2.4);
  assert.equal(classicS.bookingFee, 1);

  const basicB = data.tariffs.find((t) => t.id === 'basic').rates.B;
  assert.deepEqual(basicB.km, [
    { fromKm: 0, toKm: 100, rate: 0.37 },
    { fromKm: 100, toKm: 700, rate: 0.31 },
    { fromKm: 700, toKm: null, rate: 0.26 },
  ]);

  const easy = data.tariffs.find((t) => t.id === 'easy');
  assert.equal(easy.rates.A.day, 40);
  assert.equal(easy.rates.A.week, null);
  assert.deepEqual(easy.rates.A.km, [{ fromKm: 0, toKm: null, rate: 0.5 }]);
  assert.equal(easy.rates.S.tenMin, 0.8);
  assert.equal(easy.rates.S.hourly[0].rate, 4);

  const businessB = data.tariffs.find((t) => t.id === 'business').rates.B;
  assert.equal(businessB.day, 24);
  assert.equal(businessB.week, 145);
  assert.deepEqual(
    businessB.hourly.map((b) => [b.days, b.start, b.end, b.rate]),
    [
      ['all', 0, 7, 0],
      ['all', 16, 24, 2.1],
      ['weekday', 7, 16, 1.5],
      ['weekend', 7, 16, 2.1],
    ]
  );

  assert.equal(data.validity.validUntil, '2026-12-31');
  assert.equal(data.validity.nextValidFrom, '2027-01-01');
  assert.equal(data.validity.documentUrl, 'https://stuttgart.stadtmobil.de/media/user_upload/downloads_privatkunden/stuttgart/Tarifordnung_05_2026.pdf');
});

test('parst die zukünftige Tarifstruktur 2027 inkl. shorty-Staffel und 301-km-Grenze', () => {
  const { data } = parseHtml(readFixture('preise-privat-2027-synthetic.html'));

  assert.deepEqual(
    data.tariffs.map((t) => t.id),
    ['shorty', 'classic', 'basic', 'easy', 'business']
  );

  const shortyS = data.tariffs.find((t) => t.id === 'shorty').rates.S;
  assert.equal(shortyS.tenMin, 0.5);
  assert.deepEqual(
    shortyS.hourly.map((b) => [b.start, b.end, b.rate]),
    [
      [0, 7, 0.7],
      [7, 24, 2.4],
    ]
  );
  assert.equal(shortyS.day, 31);
  assert.equal(shortyS.week, 170);
  assert.deepEqual(shortyS.km, [
    { fromKm: 0, toKm: 100, rate: 0.37 },
    { fromKm: 100, toKm: 300, rate: 0.35 },
    { fromKm: 300, toKm: null, rate: 0.32 },
  ]);
  assert.equal(shortyS.bookingFee, 0);

  const classic = data.tariffs.find((t) => t.id === 'classic');
  assert.deepEqual(classic.classes, ['S', 'A', 'B', 'C', 'D', 'F']);
  assert.equal(classic.rates.A.day, 26);
  assert.equal(classic.rates.A.week, 155);
  assert.equal(classic.rates.S.tenMin, 0.45);
  assert.deepEqual(classic.rates.S.km, [
    { fromKm: 0, toKm: 100, rate: 0.33 },
    { fromKm: 100, toKm: 300, rate: 0.31 },
    { fromKm: 300, toKm: null, rate: 0.28 },
  ]);

  const easy = data.tariffs.find((t) => t.id === 'easy');
  assert.equal(easy.rates.A.week, 235);
  assert.deepEqual(easy.rates.A.km, [{ fromKm: 0, toKm: null, rate: 0.58 }]);
  assert.equal(easy.rates.S.week, 170);

  const businessB = data.tariffs.find((t) => t.id === 'business').rates.B;
  assert.equal(businessB.day, 27);
  assert.equal(businessB.week, 165);
  assert.deepEqual(
    businessB.hourly.map((b) => [b.days, b.start, b.end, b.rate]),
    [
      ['all', 0, 7, 0.4],
      ['all', 16, 24, 2.4],
      ['weekday', 7, 16, 1.9],
      ['weekend', 7, 16, 2.4],
    ]
  );
  assert.deepEqual(businessB.km, [
    { fromKm: 0, toKm: 100, rate: 0.33 },
    { fromKm: 100, toKm: 300, rate: 0.31 },
    { fromKm: 300, toKm: null, rate: 0.28 },
  ]);

  // "gültig ab 01.01.2027" ist die aktuelle Gültigkeit, keine angekündigte Folgeordnung.
  assert.equal(data.validity.validFrom, '2027-01-01');
  assert.equal(data.validity.validUntil, null);
  assert.equal(data.validity.nextValidFrom, null);
});

test('parst Tabellen auch aus HTML-Strings (DOMParser)', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const previous = global.DOMParser;
  global.DOMParser = dom.window.DOMParser;
  try {
    const data = parser.parseTariffHtml(readFixture('preise-privat-2026.html'), {
      sourceUrl: SOURCE_URL,
    });
    assert.equal(data.tariffs.length, 5);
    assert.equal(data.tariffs[0].id, 'shorty');
  } finally {
    if (previous === undefined) delete global.DOMParser;
    else global.DOMParser = previous;
  }
});

test('wirft einen verständlichen Fehler, wenn keine Tarifdaten vorhanden sind', () => {
  const dom = new JSDOM('<!doctype html><html><body><h1>Nichts hier</h1></body></html>');
  assert.throws(
    () => parser.parseTariffDocument(dom.window.document),
    /keine Tarifdaten gefunden/i
  );
});

test('erkennt Spaltenüberschriften robust (Varianten mit h, Sternchen, Zeitfenstern)', () => {
  const c = parser._internals.classifyColumn;
  assert.deepEqual(c('pro 10 Minuten'), { kind: 'tenMin' });
  assert.deepEqual(c('24 Std. Beginn beliebig'), { kind: 'day' });
  assert.deepEqual(c('Woche Beginn beliebig'), { kind: 'week' });
  assert.deepEqual(c('Buchungsgebühr pro Buchung'), { kind: 'fee' });
  assert.deepEqual(c('pro km* bis 100 km'), { kind: 'km', upTo: 100, abFrom: null });
  assert.deepEqual(c('pro km ab 301. km**'), { kind: 'km', upTo: null, abFrom: 301 });
  assert.deepEqual(c('pro Stunde 0-7 Uhr'), {
    kind: 'hourly',
    days: 'all',
    start: 0,
    end: 7,
  });
  assert.deepEqual(c('pro Std. Mo.-Fr. 7-16 Uhr'), {
    kind: 'hourly',
    days: 'weekday',
    start: 7,
    end: 16,
  });
  assert.deepEqual(c('pro Stunde Sa.-So. 7-16 Uhr'), {
    kind: 'hourly',
    days: 'weekend',
    start: 7,
    end: 16,
  });
  assert.deepEqual(c('pro Std. Mo.-So. 16-24 h'), {
    kind: 'hourly',
    days: 'all',
    start: 16,
    end: 24,
  });
  assert.equal(c('Fahrzeug- tarifklasse'), null);
});

test('parst abweichende Spaltenreihenfolge und colspan in Kopfzeilen', () => {
  const html = `<!doctype html><html><body><div id="stadtmobil__content">
    <h1>Tarif Test</h1>
    <h2>Fahrtkosten Tarif Test</h2>
    <table>
      <tr><th>Fahrzeugtarifklasse</th><th colspan="2">Zeit</th><th>Kilometer</th><th>Gebühr</th></tr>
      <tr><th>Klasse</th><th>pro km</th><th>pro Stunde</th><th>24 Std.</th><th>Buchungsgebühr pro Buchung</th></tr>
      <tr><td>A</td><td>0,25 €</td><td>2,00 €</td><td>20,00 €</td><td>1,50 €</td></tr>
    </table>
  </div></body></html>`;
  const { data } = parseHtml(html);
  const rate = data.tariffs[0].rates.A;
  assert.equal(rate.day, 20);
  assert.equal(rate.hourly[0].rate, 2);
  assert.equal(rate.bookingFee, 1.5);
  assert.deepEqual(rate.km, [{ fromKm: 0, toKm: null, rate: 0.25 }]);
});
