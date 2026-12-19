/*
 * Styles für den Fahrtkosten-Rechner. Werden in den Shadow DOM eingebunden,
 * damit das CSS der Seite die Leiste nicht beeinflusst (und umgekehrt).
 */
globalThis.SMC_STYLES = String.raw`
:host {
  all: initial;
  --smc-red: #e3051b;
  --smc-red-dark: #b90416;
  --smc-ink: #17181a;
  --smc-muted: #61666e;
  --smc-line: #d8dbe0;
  --smc-soft: #f5f6f8;
  --smc-warn-bg: #fff5df;
  --smc-warn-line: #f0d399;
  --smc-warn-ink: #734700;
  --smc-error: #b42318;
  --smc-ok: #23824a;
  --smc-cache: #b26a00;
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2147483646;
  display: block;
  pointer-events: none;
  font-family: "Noto Sans", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, Arial, sans-serif;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--smc-ink);
  text-align: left;
  direction: ltr;
  -webkit-font-smoothing: antialiased;
  color-scheme: light;
}

:host *,
:host *::before,
:host *::after {
  box-sizing: border-box;
}

:host [hidden] {
  display: none !important;
}

.smc-shell {
  width: 100%;
  pointer-events: none;
}

.smc-panel {
  width: 100%;
  max-height: 88vh;
  overflow-y: auto;
  background: #ffffff;
  border-top: 3px solid var(--smc-red);
  box-shadow: 0 -10px 32px rgba(10, 14, 22, 0.2);
  pointer-events: auto;
  color: var(--smc-ink);
}

.smc-inner {
  width: 100%;
  max-width: 1400px;
  margin: 0 auto;
  padding: 0 24px;
}

/* ---------- Kopfzeile ---------- */

.smc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 40px;
  padding: 6px 0 5px;
  border-bottom: 1px solid #eef0f2;
}

.smc-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.smc-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--smc-red);
  color: #ffffff;
  font-size: 18px;
  font-weight: 800;
  line-height: 1;
  box-shadow: inset 0 -2px 0 rgba(0, 0, 0, 0.14);
  letter-spacing: -0.02em;
}

.smc-brand-text {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 9px;
  min-width: 0;
}

.smc-title {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: var(--smc-ink);
  white-space: nowrap;
}

.smc-subtitle {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--smc-muted);
  white-space: nowrap;
}

.smc-head-right {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.smc-status {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  margin-right: 2px;
  font-size: 12px;
  font-weight: 500;
  color: var(--smc-muted);
}

.smc-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--smc-ok);
}

.smc-status[data-tone="cache"] .smc-dot {
  background: var(--smc-cache);
}

.smc-status[data-tone="loading"] .smc-dot {
  background: var(--smc-cache);
  animation: smc-pulse 1s ease-in-out infinite;
}

.smc-status[data-tone="error"] {
  color: var(--smc-error);
}

.smc-status[data-tone="error"] .smc-dot {
  background: var(--smc-error);
}

.smc-status-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 380px;
}

@keyframes smc-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.35; transform: scale(0.85); }
}

@keyframes smc-spin {
  to { transform: rotate(360deg); }
}

.smc-icon-btn {
  appearance: none;
  -webkit-appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  margin: 0;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: #4c5158;
  font: inherit;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.smc-icon-btn:hover {
  background: #f1f2f4;
  color: var(--smc-ink);
}

.smc-icon-btn:active {
  background: #e8eaed;
}

.smc-icon-btn:focus-visible {
  outline: 2px solid var(--smc-red);
  outline-offset: 1px;
}

.smc-icon-btn:disabled {
  cursor: default;
  opacity: 0.5;
}

.smc-icon-btn svg {
  display: block;
  width: 17px;
  height: 17px;
}

.smc-icon-btn.is-spinning svg {
  animation: smc-spin 0.9s linear infinite;
}

/* ---------- Eingaben und Ergebnis ---------- */

.smc-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(280px, 345px);
  gap: 18px;
  align-items: stretch;
  padding: 11px 0 10px;
}

.smc-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px 12px;
  min-width: 0;
}

.smc-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  margin: 0;
}

.smc-field--tariff {
  flex: 1 1 136px;
  max-width: 190px;
}

.smc-field--class {
  flex: 1.45 1 190px;
  max-width: 260px;
}

.smc-field--duration {
  flex: 0 1 156px;
  width: 156px;
}

.smc-field--distance {
  flex: 0 1 124px;
  width: 124px;
}

.smc-field--start {
  flex: 0 1 198px;
  width: 198px;
}

.smc-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}

.smc-label {
  display: block;
  margin: 0;
  padding: 0 1px;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.065em;
  text-transform: uppercase;
  color: #555b63;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.smc-now-btn {
  appearance: none;
  -webkit-appearance: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--smc-red-dark);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.02em;
  text-transform: none;
  text-decoration: underline;
  text-decoration-style: dotted;
  text-underline-offset: 2px;
  cursor: pointer;
}

.smc-now-btn:hover {
  color: var(--smc-red);
}

.smc-now-btn:focus-visible {
  outline: 2px solid var(--smc-red);
  outline-offset: 2px;
  border-radius: 2px;
}

.smc-select,
.smc-input {
  display: block;
  width: 100%;
  height: 38px;
  margin: 0;
  padding: 0 10px;
  border: 1px solid var(--smc-line);
  border-radius: 8px;
  background-color: #ffffff;
  color: var(--smc-ink);
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.2;
  box-shadow: 0 1px 1px rgba(16, 24, 40, 0.03);
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;
}

.smc-select {
  appearance: none;
  -webkit-appearance: none;
  padding-right: 30px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5 6 6.5l5-5' fill='none' stroke='%23666c74' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 10px center;
  background-size: 11px 7px;
  text-overflow: ellipsis;
  cursor: pointer;
}

.smc-input {
  appearance: none;
  -webkit-appearance: none;
  -moz-appearance: textfield;
}

.smc-input::-webkit-outer-spin-button,
.smc-input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.smc-select:hover,
.smc-input:hover {
  border-color: #b9bec5;
}

.smc-select:focus,
.smc-input:focus {
  outline: none;
  border-color: var(--smc-red);
  box-shadow: 0 0 0 3px rgba(227, 5, 27, 0.14);
}

.smc-select:disabled,
.smc-input:disabled {
  background-color: #f3f4f6;
  color: #8b9098;
  cursor: not-allowed;
}

.smc-input[aria-invalid="true"] {
  border-color: var(--smc-error);
  box-shadow: 0 0 0 3px rgba(180, 35, 24, 0.12);
}

.smc-group {
  display: flex;
  align-items: stretch;
  width: 100%;
  min-width: 0;
}

.smc-group .smc-input {
  flex: 1 1 auto;
  min-width: 0;
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
  border-right: 0;
  padding-right: 4px;
}

.smc-group .smc-select {
  flex: 0 0 76px;
  width: 76px;
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
  padding-left: 9px;
  padding-right: 23px;
  background-position: right 7px center;
  font-size: 13px;
}

.smc-group .smc-input:focus,
.smc-group .smc-select:focus {
  position: relative;
  z-index: 1;
}

.smc-input-suffix {
  position: relative;
  width: 100%;
}

.smc-input-suffix .smc-input {
  padding-right: 34px;
}

.smc-suffix {
  position: absolute;
  top: 50%;
  right: 11px;
  transform: translateY(-50%);
  color: #6b7078;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  pointer-events: none;
}

.smc-input[type="datetime-local"] {
  font-size: 12.5px;
  padding-right: 6px;
  padding-left: 9px;
}

/* ---------- Ergebnisbox ---------- */

.smc-result {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  padding: 9px 14px 10px;
  border: 1px solid #e3e5e9;
  border-left: 4px solid var(--smc-red);
  border-radius: 12px;
  background: linear-gradient(180deg, #fbfbfc 0%, #f4f5f7 100%);
}

.smc-result.is-error {
  border-left-color: #9aa0a8;
}

.smc-result-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.smc-result-label {
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: 0.065em;
  text-transform: uppercase;
  color: #575d65;
}

.smc-total {
  flex: 0 0 auto;
  font-size: 27px;
  font-weight: 800;
  line-height: 1.05;
  letter-spacing: -0.025em;
  color: var(--smc-red);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.smc-result.is-error .smc-total {
  color: #8a9098;
}

.smc-breakdown {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed #d7dae0;
  font-size: 11.5px;
  line-height: 1.35;
  color: #454a51;
}

.smc-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: baseline;
  column-gap: 7px;
  min-width: 0;
}

.smc-row-label {
  font-weight: 700;
  color: #33383f;
  white-space: nowrap;
}

.smc-row-detail {
  min-width: 0;
  color: #656b73;
  overflow-wrap: anywhere;
}

.smc-row-value {
  font-weight: 600;
  color: #2f343a;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.smc-message {
  color: #525860;
  font-size: 12px;
  line-height: 1.4;
}

.smc-message strong {
  display: block;
  margin-bottom: 1px;
  color: #30353b;
  font-weight: 700;
}

.smc-warnings {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 7px;
}

.smc-warning {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 5px 7px;
  border: 1px solid var(--smc-warn-line);
  border-radius: 7px;
  background: var(--smc-warn-bg);
  color: var(--smc-warn-ink);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.35;
}

.smc-warning-icon {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  margin-top: 1px;
  border-radius: 50%;
  background: #c17a00;
  color: #ffffff;
  font-size: 10px;
  font-weight: 800;
  line-height: 1;
}

.smc-retry {
  appearance: none;
  -webkit-appearance: none;
  align-self: flex-start;
  margin: 7px 0 0;
  padding: 6px 11px;
  border: 1px solid var(--smc-red);
  border-radius: 7px;
  background: #ffffff;
  color: var(--smc-red-dark);
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.2;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.smc-retry:hover {
  background: var(--smc-red);
  color: #ffffff;
}

.smc-retry:focus-visible {
  outline: 2px solid var(--smc-red);
  outline-offset: 2px;
}

/* ---------- Fußzeile ---------- */

.smc-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 3px 18px;
  padding: 5px 0 7px;
  border-top: 1px solid #eef0f2;
  color: #6a7078;
  font-size: 10.5px;
  line-height: 1.35;
}

.smc-source,
.smc-validity {
  min-width: 0;
  overflow-wrap: anywhere;
}

.smc-source a,
.smc-validity a {
  color: #525860;
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: #b8bdc4;
  text-underline-offset: 2px;
}

.smc-source a:hover,
.smc-validity a:hover {
  color: var(--smc-red-dark);
  text-decoration-color: currentColor;
}

.smc-source a:focus-visible,
.smc-validity a:focus-visible {
  outline: 2px solid var(--smc-red);
  outline-offset: 2px;
  border-radius: 2px;
}

.smc-validity {
  display: flex;
  align-items: center;
  gap: 5px;
  color: #565c64;
  font-weight: 500;
}

.smc-validity-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  border: 1px solid #aeb4bc;
  border-radius: 50%;
  color: #6a7078;
  font-size: 9.5px;
  font-weight: 800;
  font-style: normal;
  line-height: 1;
}

.smc-stale-note {
  color: var(--smc-error);
  font-weight: 600;
}

/* ---------- Eingeklappte Leiste ---------- */

.smc-pill {
  appearance: none;
  -webkit-appearance: none;
  position: fixed;
  right: 18px;
  bottom: 18px;
  display: none;
  align-items: center;
  gap: 8px;
  height: 46px;
  margin: 0;
  padding: 0 11px 0 8px;
  border: 1px solid #e1e4e8;
  border-top: 3px solid var(--smc-red);
  border-radius: 14px;
  background: #ffffff;
  color: var(--smc-ink);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  box-shadow: 0 10px 28px rgba(10, 14, 22, 0.22);
  cursor: pointer;
  pointer-events: auto;
}

.smc-pill:hover {
  background: #fafafa;
}

.smc-pill:focus-visible {
  outline: 2px solid var(--smc-red);
  outline-offset: 2px;
}

.smc-pill .smc-logo {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  font-size: 17px;
}

.smc-pill-label {
  color: #4c5159;
  white-space: nowrap;
}

.smc-pill-total {
  color: var(--smc-red);
  font-size: 15px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.smc-pill svg {
  display: block;
  width: 14px;
  height: 14px;
  color: #6a7078;
}

:host([data-collapsed="true"]) .smc-panel {
  display: none;
}

:host([data-collapsed="true"]) .smc-pill {
  display: inline-flex;
}

/* ---------- Mittlere Breiten ---------- */

@media (max-width: 1120px) {
  .smc-body {
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }

  .smc-controls {
    gap: 9px 12px;
  }

  .smc-field--tariff {
    flex: 1 1 140px;
    max-width: none;
  }

  .smc-field--class {
    flex: 1.6 1 210px;
    max-width: none;
  }

  .smc-field--duration {
    flex: 0 0 150px;
    width: 150px;
  }

  .smc-field--distance {
    flex: 0 0 124px;
    width: 124px;
  }

  .smc-field--start {
    flex: 1 1 190px;
    width: auto;
    max-width: 230px;
  }

  .smc-result {
    display: grid;
    grid-template-columns: minmax(190px, auto) minmax(0, 1fr);
    align-items: center;
    column-gap: 16px;
    padding: 8px 13px;
  }

  .smc-result-top {
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
  }

  .smc-total {
    font-size: 25px;
  }

  .smc-breakdown {
    margin-top: 0;
    padding-top: 0;
    padding-left: 15px;
    border-top: 0;
    border-left: 1px dashed #d7dae0;
  }

  .smc-warnings,
  .smc-retry {
    grid-column: 1 / -1;
  }
}

/* ---------- Mobile / schmale Fenster ---------- */

@media (max-width: 760px) {
  .smc-panel {
    max-height: 86vh;
    border-radius: 14px 14px 0 0;
  }

  .smc-inner {
    padding: 0 14px;
  }

  .smc-head {
    min-height: 38px;
    gap: 8px;
    padding: 5px 0 4px;
  }

  .smc-brand {
    gap: 8px;
  }

  .smc-logo {
    width: 25px;
    height: 25px;
    border-radius: 7px;
    font-size: 16px;
  }

  .smc-title {
    font-size: 13px;
  }

  .smc-subtitle {
    display: none;
  }

  .smc-status {
    font-size: 11px;
    gap: 5px;
  }

  .smc-status-text {
    max-width: 130px;
  }

  .smc-head-right {
    gap: 2px;
  }

  .smc-icon-btn {
    width: 28px;
    height: 28px;
  }

  .smc-body {
    display: flex;
    flex-direction: column;
    gap: 9px;
    padding: 9px 0 8px;
  }

  .smc-controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 8px;
    width: 100%;
  }

  .smc-field--tariff,
  .smc-field--class,
  .smc-field--duration,
  .smc-field--distance,
  .smc-field--start {
    flex: none;
    width: auto;
    max-width: none;
  }

  .smc-field--start {
    grid-column: 1 / -1;
  }

  .smc-select,
  .smc-input {
    height: 40px;
    font-size: 14px;
  }

  .smc-input[type="datetime-local"] {
    font-size: 13px;
  }

  .smc-result {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0;
    padding: 9px 11px 10px;
  }

  .smc-result-top {
    flex-direction: row;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
  }

  .smc-total {
    font-size: 26px;
  }

  .smc-breakdown {
    margin-top: 6px;
    padding-top: 6px;
    padding-left: 0;
    border-top: 1px dashed #d7dae0;
    border-left: 0;
    font-size: 12px;
  }

  .smc-warnings {
    margin-top: 7px;
  }

  .smc-foot {
    gap: 2px 10px;
    padding: 5px 0 calc(7px + env(safe-area-inset-bottom, 0px));
    font-size: 10px;
  }

  .smc-validity {
    width: 100%;
    align-items: flex-start;
  }

  .smc-validity-icon {
    margin-top: 1px;
  }

  .smc-pill {
    right: 12px;
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  }
}

@media (max-width: 380px) {
  .smc-status-text {
    max-width: 92px;
  }

  .smc-pill-label {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .smc-dot,
  .smc-icon-btn svg {
    animation: none !important;
  }

  .smc-select,
  .smc-input,
  .smc-icon-btn,
  .smc-retry {
    transition: none;
  }
}

@media print {
  :host {
    display: none !important;
  }
}
`;
