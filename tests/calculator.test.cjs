'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const parser = require('../extension/shared/parser.js');
const calc = require('../extension/shared/calculator.js');

const FIXTURES = path.join(__dirname, 'fixtures');
const SOURCE_URL = 'https://stuttgart.stadtmobil.de/privatkunden/preise-tarife/';

function loadData(fixture) {
  const html = fs.readFileSync(path.join(FIXTURES, fixture), 'utf8');
  const dom = new JSDOM(html, { url: SOURCE_URL });
  return parser.parseTariffDocument(dom.window.document, { sourceUrl: SOURCE_URL });
}

const data2026 = loadData('preise-privat-2026.html');
const data2027 = loadData('preise-privat-2027-synthetic.html');

// Lokale Zeitpunkte, damit die Tests unabhängig von der Zeitzone der Maschine sind.
function localDate(year, month, day, hour, minute) {
  return new Date(year, month - 1, day, hour, minute || 0, 0, 0);
}

function trip(data, tariffId, classCode, durationMinutes, distanceKm, startDate) {
  return calc.calculateTrip({
    data,
    tariffId,
    classCode,
    durationMinutes,
    distanceKm,
    startDate,
  });
}

test('Classic A: 2 Stunden tagsüber, 15 km', () => {
  const result = trip(data2026, 'classic', 'A', 120, 15, localDate(2026, 12, 21, 12, 0));
  assert.equal(result.timeCost, 3.8);
  assert.equal(result.kmCost, 4.35);
  assert.equal(result.fee, 0);
  assert.equal(result.total, 8.15);
  assert.equal(result.time.label, '2 Std.');
  assert.equal(result.warnings.length, 0);
});

test('Classic A: Nachtstunden 0-7 Uhr sind kostenlos, Wechsel um 7 Uhr wird berücksichtigt', () => {
  const night = trip(data2026, 'classic', 'A', 120, 15, localDate(2026, 12, 21, 23, 0));
  assert.equal(night.timeCost, 1.9); // 23-24 Uhr: 1,90 €, 0-1 Uhr: 0,00 €
  assert.equal(night.total, 6.25);

  const acrossMorning = trip(data2026, 'classic', 'A', 60, 0, localDate(2026, 12, 21, 6, 30));
  // 06:30-07:00 = 0,00 €, 07:00-07:30 = 0,95 €
  assert.equal(acrossMorning.timeCost, 0.95);
});

test('Mindestbuchungszeit 1 Stunde und angefangene halbe Stunden', () => {
  const shortTrip = trip(data2026, 'classic', 'A', 20, 0, localDate(2026, 12, 21, 12, 0));
  assert.equal(shortTrip.timeCost, 1.9);

  const halfHourOver = trip(data2026, 'classic', 'B', 91, 0, localDate(2026, 12, 21, 12, 0));
  // 91 Minuten -> 2 Stunden (4 halbe Stunden) zu je 1,20 €
  assert.equal(halfHourOver.timeCost, 4.8);

  const exactHalfHour = trip(data2026, 'classic', 'B', 90, 0, localDate(2026, 12, 21, 12, 0));
  assert.equal(exactHalfHour.timeCost, 3.6);
});

test('Classic B: 26 Stunden -> Bestpreis aus 24-Std.-Tarif und 2 Stunden', () => {
  const result = trip(data2026, 'classic', 'B', 26 * 60, 20, localDate(2026, 12, 21, 12, 0));
  assert.equal(result.timeCost, 30.8); // 26,00 € + 2 × 2,40 €
  assert.equal(result.kmCost, 6.4);
  assert.equal(result.total, 37.2);
  assert.match(result.time.label, /1 × 24 Std\./);
  assert.match(result.time.label, /2 Std\./);
});

test('Basic A: 24-Std.- und Wochentarif schlagen den Stundentarif', () => {
  const day = trip(data2026, 'basic', 'A', 23 * 60, 0, localDate(2026, 12, 21, 12, 0));
  assert.equal(day.timeCost, 27);
  assert.equal(day.time.label, '1 × 24 Std.');

  const sixDays = trip(data2026, 'basic', 'A', 6 * 24 * 60, 0, localDate(2026, 12, 21, 12, 0));
  assert.equal(sixDays.timeCost, 145);
  assert.equal(sixDays.time.label, '1 Woche');

  const eightDays = trip(data2026, 'basic', 'A', 8 * 24 * 60, 0, localDate(2026, 12, 21, 12, 0));
  assert.equal(eightDays.timeCost, 172); // 1 Woche (145 €) + 1 × 24 Std. (27 €)
  assert.match(eightDays.time.label, /1 Woche/);
  assert.match(eightDays.time.label, /1 × 24 Std\./);
});

test('Basic A: 8 Tage können nicht mit einer einzigen Woche abgerechnet werden', () => {
  const result = trip(data2026, 'basic', 'A', 8 * 24 * 60, 0, localDate(2026, 12, 21, 12, 0));
  // 7 Tage = 1 Woche; der 8. Tag kostet zusätzlich 27 € (nicht erneut 145 €).
  assert.ok(result.timeCost >= 145 + 26, `Unerwartet günstig: ${result.timeCost}`);
});

test('Kilometerstaffel: 100, 101, 700, 701 und 750 km', () => {
  const at100 = trip(data2026, 'basic', 'B', 60, 100, localDate(2026, 12, 21, 12, 0));
  assert.equal(at100.kmCost, 37);

  const at101 = trip(data2026, 'basic', 'B', 60, 101, localDate(2026, 12, 21, 12, 0));
  assert.equal(at101.kmCost, 37.31);

  const at700 = trip(data2026, 'basic', 'B', 60, 700, localDate(2026, 12, 21, 12, 0));
  // 100 × 0,37 + 600 × 0,31 = 37 + 186
  assert.equal(at700.kmCost, 223);

  const at701 = trip(data2026, 'basic', 'B', 60, 701, localDate(2026, 12, 21, 12, 0));
  assert.equal(at701.kmCost, 223.26);

  const at750 = trip(data2026, 'basic', 'B', 60, 750, localDate(2026, 12, 21, 12, 0));
  assert.equal(at750.kmCost, 236);
  assert.equal(at750.km.breakdown.length, 3);
  assert.equal(at750.km.breakdown[0].km, 100);
  assert.equal(at750.km.breakdown[1].km, 600);
  assert.equal(at750.km.breakdown[2].km, 50);
});

test('Easy A: Flatrate-km und 24-Std.-Tarif', () => {
  const result = trip(data2026, 'easy', 'A', 24 * 60, 40, localDate(2026, 12, 21, 12, 0));
  assert.equal(result.timeCost, 40);
  assert.equal(result.kmCost, 20);
  assert.equal(result.total, 60);

  const overDay = trip(data2026, 'easy', 'A', 25 * 60, 0, localDate(2026, 12, 21, 12, 0));
  assert.equal(overDay.timeCost, 43);
  assert.match(overDay.time.label, /1 × 24 Std\./);
  assert.match(overDay.time.label, /1 Std\./);
});

test('Business B: Zeitfenster unter der Woche, am Wochenende und um 16 Uhr', () => {
  // Montag, 21.12.2026, 09:00-12:00 Uhr
  const weekday = trip(data2026, 'business', 'B', 180, 20, localDate(2026, 12, 21, 9, 0));
  assert.equal(weekday.timeCost, 4.5); // 3 × 1,50 €
  assert.equal(weekday.kmCost, 5.4);
  assert.equal(weekday.total, 9.9);
  assert.equal(weekday.requiresStart, true);

  // Samstag, 19.12.2026, 09:00-12:00 Uhr
  const weekend = trip(data2026, 'business', 'B', 180, 20, localDate(2026, 12, 19, 9, 0));
  assert.equal(weekend.timeCost, 6.3); // 3 × 2,10 €
  assert.equal(weekend.total, 11.7);

  // Montag, 15:00-17:00 Uhr: 15:00-16:00 = 1,50 €/h, 16:00-17:00 = 2,10 €/h
  const boundary = trip(data2026, 'business', 'B', 120, 0, localDate(2026, 12, 21, 15, 0));
  assert.equal(boundary.timeCost, 3.6);

  // Montag, 06:00-08:00 Uhr: 0-7 Uhr = 0,00 €, 7-8 Uhr = 1,50 €
  const morning = trip(data2026, 'business', 'B', 120, 0, localDate(2026, 12, 21, 6, 0));
  assert.equal(morning.timeCost, 1.5);
});

test('Shorty-Tarif: 10-Minuten-Takt, Stundentarif und Buchungsgebühr', () => {
  const thirtyMin = trip(data2026, 'shorty', 'S', 30, 10, localDate(2026, 12, 21, 12, 0));
  assert.equal(thirtyMin.timeCost, 3); // 3 × 1,00 €
  assert.equal(thirtyMin.kmCost, 7);
  assert.equal(thirtyMin.fee, 1);
  assert.equal(thirtyMin.total, 11);
  assert.equal(thirtyMin.time.label, '30 Min. (10-Min.-Takt)');
  assert.equal(thirtyMin.requiresStart, false);

  const seventyMin = trip(data2026, 'shorty', 'S', 70, 0, localDate(2026, 12, 21, 12, 0));
  assert.equal(seventyMin.timeCost, 7); // 10-Minuten-Takt (7 €) < 2 Stunden (10 €)
  assert.equal(seventyMin.fee, 1);
  assert.equal(seventyMin.total, 8);

  const threeHours = trip(data2026, 'shorty', 'S', 180, 0, localDate(2026, 12, 21, 12, 0));
  assert.equal(threeHours.timeCost, 15); // 3 × 5,00 € < 18 × 1,00 €
  assert.equal(threeHours.time.label, '3 Std.');
  assert.equal(threeHours.total, 16);
});

test('shorty in Classic: 70 Minuten und 2 Stunden', () => {
  const seventy = trip(data2026, 'classic', 'S', 70, 5, localDate(2026, 12, 21, 12, 0));
  assert.equal(seventy.timeCost, 3.5); // 7 × 0,50 € < 2 × 2,40 €
  assert.equal(seventy.kmCost, 1.6);
  assert.equal(seventy.fee, 1);
  assert.equal(seventy.total, 6.1);
  assert.equal(seventy.time.label, '1 Std. 10 Min. (10-Min.-Takt)');

  const twoHours = trip(data2026, 'classic', 'S', 120, 5, localDate(2026, 12, 21, 12, 0));
  assert.equal(twoHours.timeCost, 4.8);
  assert.equal(twoHours.total, 7.4);
});

test('shorty über 24 Stunden erzeugt einen Hinweis', () => {
  const result = trip(data2026, 'shorty', 'S', 25 * 60, 0, localDate(2026, 12, 21, 12, 0));
  assert.ok(result.warnings.some((w) => w.code === 'shorty-max-duration'));
  assert.equal(result.timeCost, 25 * 5);
});

test('Gültigkeitshinweis: Fahrten nach dem 31.12.2026 lösen eine Warnung aus', () => {
  const before = trip(data2026, 'classic', 'A', 120, 20, localDate(2026, 12, 31, 12, 0));
  assert.ok(!before.warnings.some((w) => w.code === 'validity'));

  const crossing = trip(data2026, 'classic', 'A', 120, 20, localDate(2026, 12, 31, 23, 0));
  const warning = crossing.warnings.find((w) => w.code === 'validity');
  assert.ok(warning);
  assert.match(warning.message, /31\.12\.2026/);
  assert.match(warning.message, /01\.01\.2027/);
});

test('Tarifstruktur 2027: Classic A mit 301-km-Staffel', () => {
  const result = trip(data2027, 'classic', 'A', 120, 150, localDate(2027, 1, 4, 12, 0));
  assert.equal(result.timeCost, 4.4); // 2 × 2,20 €
  assert.equal(result.kmCost, 48.5); // 100 × 0,33 € + 50 × 0,31 €
  assert.equal(result.total, 52.9);
  assert.equal(result.warnings.length, 0);

  const long = trip(data2027, 'classic', 'A', 60, 450, localDate(2027, 1, 4, 12, 0));
  // 100 × 0,33 + 200 × 0,31 + 150 × 0,28 = 33 + 62 + 42
  assert.equal(long.kmCost, 137);
});

test('Tarifstruktur 2027: shorty mit 24-Std.-/Wochentarif und Zeitfenstern', () => {
  const threeHours = trip(data2027, 'shorty', 'S', 180, 10, localDate(2027, 1, 4, 12, 0));
  assert.equal(threeHours.timeCost, 7.2); // 3 × 2,40 € < 18 × 0,50 €
  assert.equal(threeHours.kmCost, 3.7);
  assert.equal(threeHours.fee, 0);
  assert.equal(threeHours.total, 10.9);

  const long = trip(data2027, 'shorty', 'S', 23 * 60, 10, localDate(2027, 1, 4, 12, 0));
  assert.equal(long.timeCost, 31); // 24-Std.-Tarif 31 € < 23 × 2,40 €
  assert.equal(long.total, 34.7);
  assert.equal(long.time.label, '1 × 24 Std.');

  const morning = trip(data2027, 'shorty', 'S', 120, 0, localDate(2027, 1, 4, 6, 0));
  assert.equal(morning.timeCost, 3.1); // 1 × 0,70 € + 1 × 2,40 € < 12 × 0,50 €
  assert.equal(morning.time.label, '2 Std.');
  assert.equal(morning.requiresStart, true);
});

test('Tarifstruktur 2027: Easy, Basic und Business', () => {
  const easy = trip(data2027, 'easy', 'A', 180, 10, localDate(2027, 1, 4, 12, 0));
  assert.equal(easy.timeCost, 10.5);
  assert.equal(easy.kmCost, 5.8);
  assert.equal(easy.total, 16.3);
  assert.equal(easy.requiresStart, false);

  const basicEightDays = trip(data2027, 'basic', 'B', 8 * 24 * 60, 0, localDate(2027, 1, 4, 12, 0));
  assert.equal(basicEightDays.timeCost, 230); // 1 Woche (195 €) + 1 × 24 Std. (35 €)
  assert.match(basicEightDays.time.label, /1 Woche/);
  assert.match(basicEightDays.time.label, /1 × 24 Std\./);

  const business = trip(data2027, 'business', 'B', 180, 150, localDate(2027, 1, 4, 9, 0));
  assert.equal(business.timeCost, 5.7);
  assert.equal(business.kmCost, 48.5);
  assert.equal(business.total, 54.2);
});

test('requiresStart erkennt zeitabhängige Tarife', () => {
  const classicA = data2026.tariffs.find((t) => t.id === 'classic').rates.A;
  const easyA = data2026.tariffs.find((t) => t.id === 'easy').rates.A;
  const shorty2026 = data2026.tariffs.find((t) => t.id === 'shorty').rates.S;
  const shorty2027 = data2027.tariffs.find((t) => t.id === 'shorty').rates.S;
  const easyA2027 = data2027.tariffs.find((t) => t.id === 'easy').rates.A;

  assert.equal(calc.requiresStart(classicA), true);
  assert.equal(calc.requiresStart(easyA), false);
  assert.equal(calc.requiresStart(shorty2026), false);
  assert.equal(calc.requiresStart(shorty2027), true);
  assert.equal(calc.requiresStart(easyA2027), false);
});

test('ungültige Eingaben und unbekannte Tarife werfen Fehler', () => {
  assert.throws(
    () => trip(data2026, 'classic', 'A', 0, 10, localDate(2026, 12, 21, 12, 0)),
    /Dauer größer als 0/
  );
  assert.throws(
    () => trip(data2026, 'classic', 'A', 60, -1, localDate(2026, 12, 21, 12, 0)),
    /Entfernung/
  );
  assert.throws(
    () => trip(data2026, 'classic', 'A', 365 * 24 * 60 + 1, 10, localDate(2026, 12, 21, 12, 0)),
    /365 Tage/
  );
  assert.throws(
    () => trip(data2026, 'unbekannt', 'A', 60, 10, localDate(2026, 12, 21, 12, 0)),
    /Tarif/
  );
  assert.throws(
    () => trip(data2026, 'shorty', 'A', 60, 10, localDate(2026, 12, 21, 12, 0)),
    /Fahrzeugklasse/
  );
});

test('formatValiditySummary fasst Gültigkeit zusammen', () => {
  assert.equal(
    calc.formatValiditySummary(data2026.validity),
    'Tarifordnung laut Seite: gültig bis 31.12.2026 · neue Tarifordnung ab 01.01.2027'
  );
  assert.equal(calc.formatValiditySummary(data2027.validity), 'Tarifordnung laut Seite: gültig ab 01.01.2027');
  assert.equal(calc.formatValiditySummary(null), '');
});
