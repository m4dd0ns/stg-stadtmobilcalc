/*
 * Berechnet die voraussichtlichen Fahrtkosten aus dem vom Parser gelieferten
 * Tarifmodell. Die Zeitkosten werden als Best-Case-Abrechnung ermittelt:
 * günstigste Kombination aus Stunden-, 24-Std.-, Wochen- (und bei shortys
 * 10-Minuten-) Tarif. Preise werden nicht fest hinterlegt.
 */
(function initCalculator(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.SMCalcCalculator = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createCalculator() {
  'use strict';

  const EPSILON = 1e-9;
  const SLOT_MINUTES = 30;
  const SHORTY_SLOT_MINUTES = 10;
  const MAX_DURATION_MINUTES = 365 * 24 * 60;
  const MAX_DISTANCE_KM = 100000;

  function round2(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  function ceilSafe(value) {
    return Math.ceil(value - EPSILON);
  }

  function formatGermanDate(iso) {
    if (!iso) return '';
    const parts = String(iso).split('-');
    if (parts.length !== 3) return iso;
    return parts[2] + '.' + parts[1] + '.' + parts[0];
  }

  function localDateFromIso(iso, endOfDay) {
    if (!iso) return null;
    const parts = String(iso).split('-').map(Number);
    if (parts.length !== 3 || parts.some(function notNumber(n) { return !Number.isFinite(n); })) {
      return null;
    }
    if (endOfDay) return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
    return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
  }

  function dayMatches(scope, day) {
    if (scope === 'weekday') return day >= 1 && day <= 5;
    if (scope === 'weekend') return day === 0 || day === 6;
    return true;
  }

  /** Liefert true, wenn der Stundenpreis vom Wochentag oder der Uhrzeit abhängt. */
  function requiresStart(rate) {
    if (!rate || !Array.isArray(rate.hourly) || rate.hourly.length === 0) return false;
    if (rate.hourly.length > 1) return true;
    const band = rate.hourly[0];
    return !(band.days === 'all' && band.start <= 0 && band.end >= 24);
  }

  function hourlyRateAt(rate, date) {
    const bands = Array.isArray(rate.hourly) ? rate.hourly : [];
    if (!bands.length) return null;
    const day = date.getDay();
    const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

    let fallback = null;
    for (let i = 0; i < bands.length; i += 1) {
      const band = bands[i];
      const matchesDay = dayMatches(band.days, day);
      if (!matchesDay) continue;
      if (!fallback) fallback = band;
      if (hour >= band.start - EPSILON && hour < band.end - EPSILON) {
        return band.rate;
      }
    }
    if (fallback) return fallback.rate;
    return bands[0].rate;
  }

  function calculateKm(distanceKm, rate) {
    const tiers = Array.isArray(rate.km) ? rate.km : [];
    let cost = 0;
    const breakdown = [];

    tiers.forEach(function addTier(tier) {
      const from = tier.fromKm != null ? tier.fromKm : 0;
      const to = tier.toKm != null ? tier.toKm : Infinity;
      if (distanceKm <= from || to <= from) return;
      const km = Math.min(distanceKm, to) - from;
      if (km <= 0) return;
      const partCost = km * tier.rate;
      cost += partCost;
      breakdown.push({
        fromKm: from,
        toKm: tier.toKm != null ? tier.toKm : null,
        km: km,
        rate: tier.rate,
        cost: partCost,
      });
    });

    return { cost: cost, breakdown: breakdown };
  }

  function formatHoursFromMinutes(minutes) {
    const total = Math.round(minutes);
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    if (mins === 0) return hours + ' Std.';
    if (hours === 0) return mins + ' Min.';
    const decimal = total / 60;
    if (total % 30 === 0) {
      return String(decimal).replace('.', ',') + ' Std.';
    }
    return hours + ' Std. ' + mins + ' Min.';
  }

  function formatBlockDuration(minutes) {
    const total = Math.round(minutes);
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    if (hours && mins) return hours + ' Std. ' + mins + ' Min.';
    if (hours) return hours + ' Std.';
    return mins + ' Min.';
  }

  function buildTimeLabel(parts) {
    return parts
      .map(function partLabel(part) {
        if (part.type === 'week') {
          return part.count === 1 ? '1 Woche' : part.count + ' Wochen';
        }
        if (part.type === 'day') {
          return part.count + ' × 24 Std.';
        }
        if (part.type === 'tenMin') {
          return formatBlockDuration(part.minutes) + ' (10-Min.-Takt)';
        }
        return formatHoursFromMinutes(part.minutes);
      })
      .join(' + ');
  }

  function mergeSequentialParts(rawParts) {
    const merged = [];
    rawParts.forEach(function merge(part) {
      const last = merged[merged.length - 1];
      if (last && last.type === part.type) {
        if (part.type === 'day' || part.type === 'week') {
          last.count += part.count || 1;
        } else {
          last.minutes += part.minutes || 0;
        }
        last.cost += part.cost;
      } else {
        merged.push({
          type: part.type,
          minutes: part.minutes || 0,
          count: part.count || 1,
          cost: part.cost,
        });
      }
    });

    return merged.map(function normalize(part) {
      return {
        type: part.type,
        minutes: part.type === 'day' || part.type === 'week' ? 0 : part.minutes,
        count: part.type === 'day' || part.type === 'week' ? part.count : 1,
        cost: round2(part.cost),
      };
    });
  }

  function reconstructParts(slots, previous, choice) {
    const rawParts = [];
    let k = slots;
    let guard = slots + 5;
    while (k > 0 && guard > 0) {
      const selected = choice[k];
      if (!selected) break;
      rawParts.push(selected);
      k = previous[k];
      guard -= 1;
    }
    rawParts.reverse();
    return rawParts;
  }

  function relax(best, previous, choice, from, to, cost, action) {
    if (to <= from) return;
    const candidate = best[from] + cost;
    if (candidate < best[to] - 1e-7) {
      best[to] = candidate;
      previous[to] = from;
      choice[to] = action;
    }
  }

  /** Stationsbasierte Fahrzeuge: 30-Minuten-Raster, mind. 1 Stunde. */
  function solveStationTime(rate, durationMinutes, startDate) {
    const effectiveMinutes = Math.max(60, durationMinutes);
    const slots = ceilSafe(effectiveMinutes / SLOT_MINUTES);
    const best = new Array(slots + 1).fill(Infinity);
    const previous = new Array(slots + 1).fill(-1);
    const choice = new Array(slots + 1).fill(null);
    best[0] = 0;

    const hasHourly = Array.isArray(rate.hourly) && rate.hourly.length > 0;

    for (let k = 0; k < slots; k += 1) {
      if (!Number.isFinite(best[k])) continue;

      if (hasHourly) {
        const slotStart = new Date(startDate.getTime() + k * SLOT_MINUTES * 60000);
        const hRate = hourlyRateAt(rate, slotStart);
        if (hRate != null) {
          relax(best, previous, choice, k, k + 1, hRate / 2, {
            type: 'hourly',
            minutes: SLOT_MINUTES,
            cost: hRate / 2,
          });
        }
      }

      if (rate.day != null) {
        relax(best, previous, choice, k, Math.min(slots, k + 48), rate.day, {
          type: 'day',
          minutes: 24 * 60,
          count: 1,
          cost: rate.day,
        });
      }

      if (rate.week != null) {
        relax(best, previous, choice, k, Math.min(slots, k + 336), rate.week, {
          type: 'week',
          minutes: 7 * 24 * 60,
          count: 1,
          cost: rate.week,
        });
      }
    }

    if (!Number.isFinite(best[slots])) {
      throw new Error('Für diese Dauer konnte kein Zeitpreis berechnet werden.');
    }

    return mergeSequentialParts(reconstructParts(slots, previous, choice));
  }

  /**
   * shorty ohne 24-Std./Wochenpreis (Tarifstruktur 2026):
   * Bestabrechnung zwischen 10-Minuten-Takt und Stundentarif.
   */
  function solveShortyPure(rate, durationMinutes, startDate) {
    const options = [];

    if (rate.tenMin != null) {
      const blocks = Math.max(1, ceilSafe(durationMinutes / 10));
      options.push({
        basis: 'tenMin',
        cost: blocks * rate.tenMin,
        parts: [{ type: 'tenMin', minutes: blocks * 10, cost: blocks * rate.tenMin }],
      });
    }

    if (Array.isArray(rate.hourly) && rate.hourly.length > 0) {
      const blocks = Math.max(1, ceilSafe(durationMinutes / 60));
      let cost = 0;
      for (let i = 0; i < blocks; i += 1) {
        const hRate = hourlyRateAt(rate, new Date(startDate.getTime() + i * 60 * 60000));
        cost += hRate != null ? hRate : 0;
      }
      options.push({
        basis: 'hourly',
        cost: cost,
        parts: [{ type: 'hourly', minutes: blocks * 60, cost: cost }],
      });
    }

    if (!options.length) {
      throw new Error('Für shortys ist kein Zeitpreis hinterlegt.');
    }

    options.sort(function byCost(a, b) {
      if (Math.abs(a.cost - b.cost) > 1e-7) return a.cost - b.cost;
      return a.basis === 'tenMin' ? -1 : 1;
    });

    return { parts: mergeSequentialParts(options[0].parts), basis: options[0].basis };
  }

  /**
   * shorty mit 24-Std./Wochenpreis (Tarifstruktur ab 2027):
   * 10-Minuten-Raster, Bestabrechnung inkl. Stunden-, 24-Std.- und Wochentarif.
   */
  function solveShortySlots(rate, durationMinutes, startDate) {
    const slots = Math.max(1, ceilSafe(durationMinutes / SHORTY_SLOT_MINUTES));
    const best = new Array(slots + 1).fill(Infinity);
    const previous = new Array(slots + 1).fill(-1);
    const choice = new Array(slots + 1).fill(null);
    best[0] = 0;

    const hasHourly = Array.isArray(rate.hourly) && rate.hourly.length > 0;

    for (let k = 0; k < slots; k += 1) {
      if (!Number.isFinite(best[k])) continue;

      if (rate.tenMin != null) {
        relax(best, previous, choice, k, k + 1, rate.tenMin, {
          type: 'tenMin',
          minutes: SHORTY_SLOT_MINUTES,
          cost: rate.tenMin,
        });
      }

      if (hasHourly) {
        const blockStart = new Date(startDate.getTime() + k * SHORTY_SLOT_MINUTES * 60000);
        const hRate = hourlyRateAt(rate, blockStart);
        if (hRate != null) {
          relax(best, previous, choice, k, Math.min(slots, k + 6), hRate, {
            type: 'hourly',
            minutes: 60,
            cost: hRate,
          });
        }
      }

      if (rate.day != null) {
        relax(best, previous, choice, k, Math.min(slots, k + 144), rate.day, {
          type: 'day',
          minutes: 24 * 60,
          count: 1,
          cost: rate.day,
        });
      }

      if (rate.week != null) {
        relax(best, previous, choice, k, Math.min(slots, k + 1008), rate.week, {
          type: 'week',
          minutes: 7 * 24 * 60,
          count: 1,
          cost: rate.week,
        });
      }
    }

    if (!Number.isFinite(best[slots])) {
      throw new Error('Für diese Dauer konnte kein Zeitpreis berechnet werden.');
    }

    return { parts: mergeSequentialParts(reconstructParts(slots, previous, choice)), basis: 'bestCase' };
  }

  function solveTime(rate, durationMinutes, startDate) {
    if (rate.isShorty || rate.code === 'S') {
      if (rate.day != null || rate.week != null) {
        return solveShortySlots(rate, durationMinutes, startDate);
      }
      return solveShortyPure(rate, durationMinutes, startDate);
    }
    return { parts: solveStationTime(rate, durationMinutes, startDate), basis: 'bestCase' };
  }

  function validityWarning(validity, startDate, endDate) {
    if (!validity) return null;
    const until = localDateFromIso(validity.validUntil, true);
    const next = localDateFromIso(validity.nextValidFrom, false);

    const beyondValidUntil = until && endDate.getTime() > until.getTime();
    const afterNextStart = next && !until && startDate.getTime() >= next.getTime();

    if (!beyondValidUntil && !afterNextStart) return null;

    let message = 'Die Preise auf der Seite gelten laut Tarifordnung';
    if (validity.validUntil) {
      message += ' bis zum ' + formatGermanDate(validity.validUntil);
    }
    message += '.';
    if (validity.nextValidFrom) {
      message += ' Ab dem ' + formatGermanDate(validity.nextValidFrom) + ' gilt eine neue Tarifordnung.';
    }
    message += ' Für diese Fahrt können die tatsächlichen Kosten abweichen.';
    return {
      code: 'validity',
      message: message,
    };
  }

  function formatValiditySummary(validity) {
    if (!validity) return '';
    const parts = [];
    if (validity.validFrom && validity.validUntil) {
      parts.push(
        'gültig vom ' +
          formatGermanDate(validity.validFrom) +
          ' bis ' +
          formatGermanDate(validity.validUntil)
      );
    } else if (validity.validFrom) {
      parts.push('gültig ab ' + formatGermanDate(validity.validFrom));
    } else if (validity.validUntil) {
      parts.push('gültig bis ' + formatGermanDate(validity.validUntil));
    }
    if (validity.nextValidFrom) parts.push('neue Tarifordnung ab ' + formatGermanDate(validity.nextValidFrom));
    if (parts.length) return 'Tarifordnung laut Seite: ' + parts.join(' · ');
    if (validity.note) return validity.note;
    return '';
  }

  /**
   * @param {object} input
   * @param {object} input.data Geparste Tarifdaten
   * @param {string} input.tariffId
   * @param {string} input.classCode
   * @param {number} input.durationMinutes
   * @param {number} input.distanceKm
   * @param {Date|string|number} [input.startDate]
   */
  function calculateTrip(input) {
    const data = input && input.data;
    if (!data || !Array.isArray(data.tariffs)) {
      throw new Error('Es sind keine Tarifdaten vorhanden.');
    }

    const tariff = data.tariffs.find(function byId(t) { return t.id === input.tariffId; });
    if (!tariff) throw new Error('Der gewählte Tarif wurde nicht gefunden.');
    const rate = tariff.rates[input.classCode];
    if (!rate) throw new Error('Die gewählte Fahrzeugklasse ist in diesem Tarif nicht verfügbar.');

    const durationMinutes = Number(input.durationMinutes);
    const distanceKm = Number(input.distanceKm);
    if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
      throw new Error('Bitte eine Dauer größer als 0 eingeben.');
    }
    if (durationMinutes > MAX_DURATION_MINUTES + EPSILON) {
      throw new Error('Die Dauer darf höchstens 365 Tage betragen.');
    }
    if (!Number.isFinite(distanceKm) || distanceKm < 0) {
      throw new Error('Bitte eine Entfernung von 0 km oder mehr eingeben.');
    }
    if (distanceKm > MAX_DISTANCE_KM + EPSILON) {
      throw new Error('Die Entfernung darf höchstens 100.000 km betragen.');
    }

    let startDate = input.startDate instanceof Date ? new Date(input.startDate.getTime()) : new Date(input.startDate || Date.now());
    if (Number.isNaN(startDate.getTime())) startDate = new Date();

    const needsStart = requiresStart(rate);
    const timeSolution = solveTime(rate, durationMinutes, startDate);
    const timeCost = round2(timeSolution.parts.reduce(function sum(acc, part) { return acc + part.cost; }, 0));
    const kmSolution = calculateKm(distanceKm, rate);
    const kmCost = round2(kmSolution.cost);
    const fee = round2(rate.bookingFee || 0);
    const total = round2(timeCost + kmCost + fee);

    const warnings = [];
    if ((rate.isShorty || rate.code === 'S') && rate.day == null && rate.week == null && durationMinutes > 24 * 60 + EPSILON) {
      warnings.push({
        code: 'shorty-max-duration',
        message:
          'shortys können laut Tarifbedingungen maximal 24 Stunden genutzt werden. Die Berechnung liegt darüber und ist nur eine rechnerische Schätzung.',
      });
    }

    const endDate = new Date(startDate.getTime() + durationMinutes * 60000);
    const vWarning = validityWarning(data.validity, startDate, endDate);
    if (vWarning) warnings.push(vWarning);

    return {
      ok: true,
      total: total,
      timeCost: timeCost,
      kmCost: kmCost,
      fee: fee,
      time: {
        cost: timeCost,
        parts: timeSolution.parts,
        label: buildTimeLabel(timeSolution.parts),
        basis: timeSolution.basis,
        needsStart: needsStart,
      },
      km: {
        cost: kmCost,
        distanceKm: distanceKm,
        breakdown: kmSolution.breakdown,
      },
      requiresStart: needsStart,
      start: startDate.toISOString(),
      end: endDate.toISOString(),
      durationMinutes: durationMinutes,
      distanceKm: distanceKm,
      tariffId: tariff.id,
      tariffName: tariff.name,
      classCode: rate.code,
      className: (data.classes && data.classes[rate.code] && data.classes[rate.code].name) || '',
      warnings: warnings,
    };
  }

  return {
    calculateTrip: calculateTrip,
    requiresStart: requiresStart,
    hourlyRateAt: hourlyRateAt,
    calculateKm: calculateKm,
    formatValiditySummary: formatValiditySummary,
    validityWarning: validityWarning,
    formatGermanDate: formatGermanDate,
    formatHoursFromMinutes: formatHoursFromMinutes,
    MAX_DURATION_MINUTES: MAX_DURATION_MINUTES,
    MAX_DISTANCE_KM: MAX_DISTANCE_KM,
  };
});
