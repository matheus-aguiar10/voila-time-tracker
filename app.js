// Voila Marketing Time Tracker - hosted web app.
// Same backend contract as the v4 Chrome extension (Apps Script web app + app token).
// Storage: localStorage instead of chrome.storage.local.

const CONFIG = {
  url: "https://script.google.com/macros/s/AKfycbxsC5ZxFOQovNYwxY2HpAwl5yRvOLsw0y4Nw8HKDIueDK2pq-bpvTjrDiRT2ZAyCKqK/exec",
  token: "QOK4OylM0oBHNBjyilKzcT1P8r5ra2ti"
};

const KEYS = {
  session: "voila_session_token",
  email: "voila_user_email",
  name: "voila_user_name",
  lastLoginEmail: "voila_last_login_email",
  lastClient: "voila_last_client",
  lastTask: "voila_last_task"
};

const $ = (id) => document.getElementById(id);

function lsGet(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
function lsSet(k, v) { try { localStorage.setItem(k, v == null ? "" : String(v)); } catch (e) {} }
function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

function getSession() {
  return { sessionToken: lsGet(KEYS.session), email: lsGet(KEYS.email), name: lsGet(KEYS.name) };
}
function saveSession(res) {
  lsSet(KEYS.session, res.sessionToken);
  lsSet(KEYS.email, res.email || "");
  lsSet(KEYS.name, res.name || "");
}
function clearSession() {
  lsDel(KEYS.session); lsDel(KEYS.email); lsDel(KEYS.name);
}

// Calls the Apps Script web app. text/plain avoids a CORS preflight, which Apps Script does not answer.
async function api(payload, opts) {
  const body = { ...payload, token: CONFIG.token };
  if (!opts || !opts.noSession) body.sessionToken = getSession().sessionToken;
  const res = await fetch(CONFIG.url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body),
    redirect: "follow"
  });
  if (!res.ok) throw new Error("http_" + res.status);
  const text = await res.text();
  try { return JSON.parse(text); } catch (e) { throw new Error("bad_response"); }
}

// ---------------- English error messages ----------------

const ERROR_TEXT_EN = {
  unauthorized: "Your session expired or your access was deactivated. Please sign in again.",
  account_inactive: "Your account is inactive. Please contact your manager.",
  not_authorized: "This email is not authorized. Ask your manager to add it to the Employees tab in the spreadsheet.",
  wrong_password: "Incorrect password.",
  locked: "Too many wrong attempts. Please try again in a few minutes.",
  rate_limited: "Too many requests. Please wait a moment and try again.",
  too_many_requests: "Too many requests. Please wait a moment and try again.",
  password_too_short: "Your password must be at least 6 characters.",
  weak_password: "Your password must be at least 6 characters.",
  already_has_password: "This email already has a password. Please sign in with your password.",
  password_exists: "This email already has a password. Please sign in with your password.",
  needs_password: "You haven't created your password yet. Please create one to sign in.",
  invalid_email: "Enter a valid email.",
  missing_client: "Choose a customer.",
  server_error: "Something went wrong on the server. Please try again.",
  bad_request: "The request was invalid. Please try again.",
  unknown_action: "Something went wrong. Please try again."
};

function errorText(res, fallback) {
  const code = res && res.error ? String(res.error) : "";
  const raw = String((res && (res.message || res.lockedMessage)) || "");
  if (code === "wrong_password") {
    const m = /(\d+)/.exec(raw);
    if (m) { const n = Number(m[1]); return "Incorrect password. " + n + (n === 1 ? " attempt" : " attempts") + " left."; }
    return ERROR_TEXT_EN.wrong_password;
  }
  if (code === "locked") {
    const m = /(\d+)/.exec(raw);
    if (m) { const n = Number(m[1]); return "Too many wrong attempts. Try again in " + n + (n === 1 ? " minute." : " minutes."); }
    return ERROR_TEXT_EN.locked;
  }
  if (code && Object.prototype.hasOwnProperty.call(ERROR_TEXT_EN, code)) return ERROR_TEXT_EN[code];
  return fallback || "Something went wrong. Please try again.";
}

function connErrorText(e) {
  const m = String((e && e.message) || "");
  if (m.indexOf("http_") === 0) {
    const code = m.slice(5);
    if (code === "429") return ERROR_TEXT_EN.rate_limited;
    return "The server returned an error (HTTP " + code + "). Please try again.";
  }
  if (m === "bad_response") return "The server sent an unexpected response. Please try again.";
  return "Couldn't reach the spreadsheet. Check your internet connection.";
}

// ---------------- Formatting ----------------

function fmtHours(h) { return (Number(h) || 0).toFixed(2) + " h"; }

function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = String(Math.floor(s / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return hh + ":" + mm + ":" + ss;
}

const DAYS = {
  mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun",
  seg: "Mon", ter: "Tue", qua: "Wed", qui: "Thu", sex: "Fri", sab: "Sat", dom: "Sun"
};
function dayLabel(day) {
  const k = String(day || "").replace(/\./g, "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().slice(0, 3);
  return DAYS[k] || "";
}

function fmtTime(hm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || "").trim());
  if (!m) return String(hm || "");
  let h = Number(m[1]);
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12;
  if (h === 0) h = 12;
  return h + ":" + m[2] + " " + ap;
}

function shortDate(ymd) {
  const [y, m, d] = String(ymd || "").split("-");
  return m && d ? Number(m) + "/" + Number(d) : String(ymd || "");
}

// ---------------- State ----------------

let me = { email: "", name: "", sessionToken: "" };
let state = { running: false, startedAt: null, statusAt: null, statusPerf: 0 };
let lastStatus = null;
let loginEmail = "";
let busy = false;

function showMsg(el, text, kind) {
  $(el).textContent = text || "";
  $(el).className = "msg" + (kind ? " " + kind : "");
}

function showView(name) {
  ["login", "main"].forEach((v) => { $(v).hidden = v !== name; });
  $("logout").hidden = !(me.sessionToken && name === "main");
}

function fillClients(list, selected) {
  const sel = $("client");
  const cur = selected || sel.value;
  sel.innerHTML = "";
  (list && list.length ? list : ["Meeting", "Other"]).forEach((c) => {
    const o = document.createElement("option");
    o.value = c; o.textContent = c;
    sel.appendChild(o);
  });
  if (cur && [...sel.options].some((o) => o.value === cur)) sel.value = cur;
}

// ---------------- Login ----------------

function loginStep(step) {
  ["loginEmailStep", "loginPasswordStep", "loginCreateStep", "loginNotAllowed"].forEach((id) => { $(id).hidden = id !== step; });
}

function showLogin(message, kind) {
  me = { email: "", name: "", sessionToken: "" };
  historyData = null; selectedPeriodId = "";
  switchTab("tracker");
  showView("login");
  $("who").textContent = "";
  loginStep("loginEmailStep");
  const saved = lsGet(KEYS.lastLoginEmail);
  if (!$("loginEmail").value && saved) $("loginEmail").value = saved;
  $("loginPassword").value = ""; $("newPassword").value = ""; $("newPassword2").value = "";
  showMsg("loginMsg", message || "", kind || (message ? "warn" : ""));
  document.title = "Voila Time Tracker";
  setTimeout(() => { try { $("loginEmail").focus({ preventScroll: true }); } catch (e) {} }, 50);
}

// True if the response ends the session (caller stops).
function handleSessionError(res) {
  if (!res || res.ok !== false) return false;
  if (res.error === "unauthorized" || res.error === "account_inactive") {
    clearSession();
    showLogin(errorText(res), "warn");
    return true;
  }
  return false;
}

async function signedIn(res) {
  saveSession(res);
  me = { email: res.email || loginEmail, name: res.name || "", sessionToken: res.sessionToken };
  lsSet(KEYS.lastLoginEmail, me.email);
  showView("main");
  $("who").textContent = me.name || me.email;
  $("who").title = me.email;
  fillClients(null);
  showMsg("msg", "");
  switchTab("tracker");
  await refresh();
}

async function submitEmail(ev) {
  ev.preventDefault();
  const email = $("loginEmail").value.trim().toLowerCase();
  if (!email || email.indexOf("@") < 1) { showMsg("loginMsg", "Enter a valid email.", "warn"); return; }
  $("loginContinue").disabled = true;
  showMsg("loginMsg", "Checking…");
  try {
    const res = await api({ action: "auth_check", email }, { noSession: true });
    if (!res.ok) { showMsg("loginMsg", errorText(res, "Couldn't check your email."), "error"); return; }
    loginEmail = email;
    if (res.status === "not_authorized") { loginStep("loginNotAllowed"); showMsg("loginMsg", ""); return; }
    if (res.status === "needs_password") {
      $("loginAsCreate").textContent = email;
      loginStep("loginCreateStep");
      showMsg("loginMsg", res.locked ? errorText({ error: "locked", message: res.lockedMessage }) : "", "warn");
      setTimeout(() => $("newPassword").focus(), 50);
      return;
    }
    $("loginAsPassword").textContent = res.name ? res.name + " · " + email : email;
    loginStep("loginPasswordStep");
    showMsg("loginMsg", res.locked ? errorText({ error: "locked", message: res.lockedMessage }) : "", "warn");
    setTimeout(() => $("loginPassword").focus(), 50);
  } catch (e) {
    showMsg("loginMsg", connErrorText(e), "error");
  } finally {
    $("loginContinue").disabled = false;
  }
}

async function submitPassword(ev) {
  ev.preventDefault();
  const password = $("loginPassword").value;
  if (!password) { showMsg("loginMsg", "Enter your password.", "warn"); return; }
  $("loginSubmit").disabled = true;
  showMsg("loginMsg", "Signing in…");
  try {
    const res = await api({ action: "login", email: loginEmail, password }, { noSession: true });
    if (!res.ok) {
      if (res.error === "needs_password") { loginStep("loginCreateStep"); $("loginAsCreate").textContent = loginEmail; }
      if (res.error === "not_authorized" || res.error === "account_inactive") { loginStep("loginNotAllowed"); }
      showMsg("loginMsg", errorText(res, "Couldn't sign in."), "error");
      return;
    }
    $("loginPassword").value = "";
    showMsg("loginMsg", "");
    await signedIn(res);
  } catch (e) {
    showMsg("loginMsg", connErrorText(e), "error");
  } finally {
    $("loginSubmit").disabled = false;
  }
}

async function submitCreate(ev) {
  ev.preventDefault();
  const p1 = $("newPassword").value, p2 = $("newPassword2").value;
  if (p1.length < 6) { showMsg("loginMsg", "Your password must be at least 6 characters.", "warn"); return; }
  if (p1 !== p2) { showMsg("loginMsg", "The passwords don't match.", "warn"); return; }
  $("createSubmit").disabled = true;
  showMsg("loginMsg", "Saving…");
  try {
    const res = await api({ action: "set_password", email: loginEmail, password: p1 }, { noSession: true });
    if (!res.ok) {
      if (res.error === "password_exists" || res.error === "already_has_password") { loginStep("loginPasswordStep"); $("loginAsPassword").textContent = loginEmail; }
      if (res.error === "not_authorized" || res.error === "account_inactive") { loginStep("loginNotAllowed"); }
      showMsg("loginMsg", errorText(res, "Couldn't create your password."), "error");
      return;
    }
    $("newPassword").value = ""; $("newPassword2").value = "";
    showMsg("loginMsg", "");
    await signedIn(res);
  } catch (e) {
    showMsg("loginMsg", connErrorText(e), "error");
  } finally {
    $("createSubmit").disabled = false;
  }
}

function changeEmail() {
  loginStep("loginEmailStep");
  showMsg("loginMsg", "");
  $("loginPassword").value = ""; $("newPassword").value = ""; $("newPassword2").value = "";
  setTimeout(() => $("loginEmail").focus(), 50);
}

async function logout() {
  const token = me.sessionToken;
  $("logout").disabled = true;
  try { if (token) await api({ action: "logout", sessionToken: token }, { noSession: true }); } catch (e) {}
  $("logout").disabled = false;
  clearSession();
  $("loginEmail").value = lsGet(KEYS.lastLoginEmail);
  showLogin("");
}

// ---------------- Tracker ----------------

function render(st) {
  lastStatus = st;
  state.running = !!st.running;
  state.startedAt = st.startedAt ? new Date(st.startedAt).getTime() : null;
  state.statusAt = st.serverTime ? new Date(st.serverTime).getTime() : Date.now();
  state.statusPerf = performance.now();

  $("who").textContent = st.name ? st.name : (st.email || me.email);
  $("who").title = me.email;
  $("today").textContent = fmtHours(st.todayHours);
  $("week").textContent = fmtHours(st.weekHours);

  const btn = $("toggle");
  if (state.running) {
    $("status").textContent = "Clocked in";
    $("status").className = "status on";
    btn.textContent = "Clock Out";
    btn.className = "toggle stop";
    $("clientField").hidden = true;
    $("taskField").hidden = true;
    $("current").hidden = false;
    $("current").textContent = (st.client || "") + (st.task ? " – " + st.task : "");
    document.title = "● Clocked in · Voila Time Tracker";
    if (st.openTooLong) showMsg("msg", "You've been clocked in for a long time. Did you forget to clock out?", "warn");
  } else {
    $("status").textContent = "Not clocked in";
    $("status").className = "status";
    btn.textContent = "Clock In";
    btn.className = "toggle start";
    $("clientField").hidden = false;
    $("taskField").hidden = false;
    $("current").hidden = true;
    document.title = "Voila Time Tracker";
  }
  tick();
}

function tick() {
  if (state.running && state.startedAt) {
    const now = state.statusAt + (performance.now() - state.statusPerf);
    $("timer").textContent = fmtClock(now - state.startedAt);
    $("timer").classList.add("on");
  } else {
    $("timer").textContent = "00:00:00";
    $("timer").classList.remove("on");
  }
}

async function refresh(opts) {
  const silent = opts && opts.silent;
  if (!silent) $("refresh").disabled = true;
  try {
    const st = await api({ action: "status" });
    if (handleSessionError(st)) return;
    if (!st.ok) { showMsg("msg", errorText(st), "error"); return; }
    fillClients(st.clients, st.running ? st.client : lsGet(KEYS.lastClient));
    if (!$("task").value) $("task").value = lsGet(KEYS.lastTask);
    render(st);
    if (!silent && $("msg").className.indexOf("error") >= 0) showMsg("msg", "");
    await loadEntries();
  } catch (e) {
    showMsg("msg", connErrorText(e), "error");
  } finally {
    $("refresh").disabled = false;
  }
}

async function loadEntries() {
  try {
    const res = await api({ action: "list" });
    if (handleSessionError(res)) return;
    if (!res.ok) { showMsg("entriesMsg", errorText(res, "Couldn't load your entries."), "error"); return; }
    renderEntries(res);
  } catch (e) {
    showMsg("entriesMsg", connErrorText(e), "error");
  }
}

function renderEntries(res) {
  const body = $("entriesBody");
  body.innerHTML = "";
  $("weekRange").textContent = "This week: " + shortDate(res.weekStart) + " – " + shortDate(res.weekEnd);
  const list = (res.sessions || []).slice().reverse();
  if (!list.length) { showMsg("entriesMsg", "No entries this week yet."); return; }
  showMsg("entriesMsg", "");
  list.forEach((x) => {
    const tr = document.createElement("tr");
    if (x.running) tr.className = "running";
    const cells = [
      (dayLabel(x.day) ? dayLabel(x.day) + " " : "") + shortDate(x.date),
      (x.client || "") + (x.task ? " / " + x.task : "") + (x.manual ? " (manual)" : ""),
      fmtTime(x.start),
      x.running ? "now" : fmtTime(x.end),
      Number(x.hours).toFixed(2)
    ];
    cells.forEach((c, i) => {
      const td = document.createElement("td");
      td.textContent = c;
      if (i === 1) td.className = "wrap";
      if (i === 4) td.className = "num";
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}

async function toggle() {
  if (busy) return;
  busy = true;
  const btn = $("toggle");
  btn.disabled = true;
  showMsg("msg", state.running ? "Clocking out…" : "Clocking in…");
  try {
    let payload;
    if (state.running) {
      payload = { action: "stop" };
    } else {
      const client = $("client").value;
      const task = $("task").value.trim();
      if (!client) { showMsg("msg", "Choose a customer first.", "warn"); return; }
      lsSet(KEYS.lastClient, client);
      lsSet(KEYS.lastTask, task);
      payload = { action: "start", client, task };
    }
    const wasRunning = state.running;
    const st = await api(payload);
    if (handleSessionError(st)) return;
    if (!st.ok) { showMsg("msg", errorText(st, "Something went wrong. Please try again."), "error"); return; }
    render(st);
    showMsg("msg", wasRunning ? "Clocked out." : "Clocked in.", "ok");
    await loadEntries();
  } catch (e) {
    showMsg("msg", connErrorText(e), "error");
  } finally {
    busy = false;
    btn.disabled = false;
  }
}

// ---------------- Tabs: Tracker | History & Pay ----------------

let activeTab = "tracker";
let historyData = null;
let selectedPeriodId = "";

function switchTab(tab) {
  activeTab = tab === "history" ? "history" : "tracker";
  const hist = activeTab === "history";
  $("trackerView").hidden = hist;
  $("historyView").hidden = !hist;
  [["tabBtnTracker", !hist], ["tabBtnHistory", hist]].forEach(([id, on]) => {
    $(id).className = "tab" + (on ? " active" : "");
    $(id).setAttribute("aria-selected", on ? "true" : "false");
  });
  if (hist) loadHistory();
}

// ---------------- History & Pay ----------------

function fmtMoney(x, currency) {
  const n = Number(x) || 0;
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD" }).format(n); }
  catch (e) { return "$" + n.toFixed(2); }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function periodLabel(p) {
  if (p.label) return p.label;
  const a = String(p.startDate || "").split("-"), b = String(p.endDate || "").split("-");
  if (a.length < 3 || b.length < 3) return String(p.startDate || "") + " – " + String(p.endDate || "");
  const left = MONTHS[Number(a[1]) - 1] + " " + Number(a[2]) + (a[0] !== b[0] ? ", " + a[0] : "");
  return left + " – " + MONTHS[Number(b[1]) - 1] + " " + Number(b[2]) + ", " + b[0];
}
function entryDate(ymd) {
  const p = String(ymd || "").split("-");
  return p.length === 3 ? MONTHS[Number(p[1]) - 1] + " " + Number(p[2]) : String(ymd || "");
}

// Accepts the new History & Pay fields and falls back to the older history fields
// (start/end/hours/amount/rate/sessions) if the backend has not been updated yet.
function normalizeHistory(res) {
  const rate = res.hourlyRate != null ? Number(res.hourlyRate) : null;
  const periods = (res.periods || []).map((p) => {
    const startDate = p.startDate || p.start || "";
    const endDate = p.endDate || p.end || "";
    const totalHours = Number(p.totalHours != null ? p.totalHours : p.hours) || 0;
    const pRate = p.hourlyRate != null ? Number(p.hourlyRate) : (p.rate != null ? Number(p.rate) : rate);
    const totalPay = Number(p.totalPay != null ? p.totalPay : p.amount) || 0;
    const src = p.entries || (p.sessions || []).map((x) => ({
      date: x.date, clockIn: x.start, clockOut: x.end, durationHours: x.hours,
      customer: x.client, task: x.task, running: x.running, manual: x.manual, paid: x.paid, check: x.check,
      pay: (!x.running && !x.check) ? Math.round((Number(x.hours) || 0) * (pRate || 0) * 100) / 100 : 0
    }));
    const entries = src.map((e) => ({
      date: e.date, clockIn: e.clockIn || "", clockOut: e.clockOut || "",
      durationHours: Number(e.durationHours) || 0, customer: e.customer || "", task: e.task || "",
      pay: Number(e.pay) || 0, running: !!e.running, manual: !!e.manual, paid: !!e.paid, check: !!e.check
    })).sort((a, b) => (b.date + b.clockIn).localeCompare(a.date + a.clockIn));
    return {
      id: p.id || startDate, startDate, endDate, label: periodLabel({ label: p.label, startDate, endDate }),
      totalHours, hourlyRate: pRate, totalPay, entryCount: p.entryCount != null ? p.entryCount : entries.length,
      paid: !!p.paid, paidDate: p.paidDate || "", current: !!p.current || (!!res.currentPeriodId && p.id === res.currentPeriodId),
      entries
    };
  }).sort((a, b) => b.startDate.localeCompare(a.startDate));
  let currentId = res.currentPeriodId || (res.currentPeriod && res.currentPeriod.id) || "";
  if (!currentId) { const c = periods.find((p) => p.current); currentId = c ? c.id : (periods[0] ? periods[0].id : ""); }
  return { periods, currentId, hourlyRate: rate, currency: res.currency || "USD", periodType: res.periodType || "Semi-monthly (1st–15th and 16th–end of month)" };
}

async function loadHistory() {
  if (!historyData) showMsg("historyMsg", "Loading…");
  $("historyRefresh").disabled = true;
  try {
    const res = await api({ action: "history" });
    if (handleSessionError(res)) return;
    if (!res.ok) { showMsg("historyMsg", errorText(res, "Couldn't load your history."), "error"); return; }
    historyData = normalizeHistory(res);
    if (!historyData.periods.some((p) => p.id === selectedPeriodId)) selectedPeriodId = historyData.currentId;
    renderHistory();
    showMsg("historyMsg", "");
  } catch (e) {
    showMsg("historyMsg", connErrorText(e), "error");
  } finally {
    $("historyRefresh").disabled = false;
  }
}

function renderHistory() {
  const h = historyData;
  if (!h) return;
  const sel = $("periodSelect");
  sel.innerHTML = "";
  h.periods.forEach((p) => {
    const o = document.createElement("option");
    o.value = p.id;
    o.textContent = p.label + (p.id === h.currentId ? " (current)" : "");
    sel.appendChild(o);
  });
  const p = h.periods.find((x) => x.id === selectedPeriodId) || h.periods[0];
  if (!p) { showMsg("historyMsg", "No pay periods yet."); return; }
  sel.value = p.id;
  $("periodType").textContent = "Pay periods: " + h.periodType;

  $("sumRange").textContent = p.label + (p.id === h.currentId ? " (current)" : "");
  $("sumHours").textContent = fmtHours(p.totalHours);
  $("sumRate").textContent = p.hourlyRate != null ? fmtMoney(p.hourlyRate, h.currency) + "/h" : "–";
  $("sumPay").textContent = fmtMoney(p.totalPay, h.currency);
  $("sumStatus").textContent = p.paid ? "Paid" + (p.paidDate ? " on " + entryDate(p.paidDate) + ", " + p.paidDate.slice(0, 4) : "") : (p.id === h.currentId ? "In progress" : "Pending payment");

  const body = $("shiftsBody");
  body.innerHTML = "";
  if (!p.entries.length) showMsg("shiftsMsg", "No shifts in this pay period.");
  else showMsg("shiftsMsg", "");
  p.entries.forEach((e) => {
    const tr = document.createElement("tr");
    if (e.running) tr.className = "running";
    const note = (e.running ? " (running)" : "") + (e.manual ? " (manual)" : "") + (e.check ? " (check)" : "");
    const cells = [
      [entryDate(e.date), ""],
      [fmtTime(e.clockIn) + " – " + (e.running ? "now" : fmtTime(e.clockOut)), ""],
      [(e.customer || "") + (e.task ? " / " + e.task : "") + note, "wrap"],
      [e.durationHours.toFixed(2), "num"],
      [e.running ? "–" : fmtMoney(e.pay, h.currency), "num"]
    ];
    cells.forEach(([text, cls]) => {
      const td = document.createElement("td");
      td.textContent = text;
      if (cls) td.className = cls;
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });

  const list = $("periodList");
  list.innerHTML = "";
  h.periods.forEach((x) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "period-item" + (x.id === p.id ? " selected" : "");
    const left = document.createElement("span");
    left.className = "period-item-label";
    left.textContent = x.label + (x.id === h.currentId ? " (current)" : "");
    const right = document.createElement("span");
    right.className = "period-item-nums";
    right.textContent = fmtHours(x.totalHours) + " · " + fmtMoney(x.totalPay, h.currency);
    const badge = document.createElement("span");
    badge.className = "badge " + (x.paid ? "paid" : "pending");
    badge.textContent = x.paid ? "Paid" : (x.id === h.currentId ? "Current" : "Pending");
    b.appendChild(left); b.appendChild(right); b.appendChild(badge);
    b.addEventListener("click", () => { selectedPeriodId = x.id; renderHistory(); });
    list.appendChild(b);
  });
}
// ---------------- Boot ----------------

document.addEventListener("DOMContentLoaded", async () => {
  $("toggle").addEventListener("click", toggle);
  $("refresh").addEventListener("click", () => refresh());
  $("client").addEventListener("change", () => lsSet(KEYS.lastClient, $("client").value));
  $("task").addEventListener("change", () => lsSet(KEYS.lastTask, $("task").value.trim()));
  $("logout").addEventListener("click", logout);
  $("tabBtnTracker").addEventListener("click", () => switchTab("tracker"));
  $("tabBtnHistory").addEventListener("click", () => switchTab("history"));
  $("historyRefresh").addEventListener("click", () => loadHistory());
  $("periodSelect").addEventListener("change", () => { selectedPeriodId = $("periodSelect").value; renderHistory(); });
  $("loginEmailStep").addEventListener("submit", submitEmail);
  $("loginPasswordStep").addEventListener("submit", submitPassword);
  $("loginCreateStep").addEventListener("submit", submitCreate);
  ["changeEmail1", "changeEmail2", "changeEmail3"].forEach((id) => $(id).addEventListener("click", changeEmail));
  setInterval(tick, 1000);

  // Re-sync when the tab comes back to the foreground (phones suspend timers).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && me.sessionToken && !$("main").hidden) {
      refresh({ silent: true });
      if (activeTab === "history") loadHistory();
    }
  });

  const sess = getSession();
  if (!sess.sessionToken) return showLogin("");
  me = { email: sess.email, name: sess.name, sessionToken: sess.sessionToken };
  showView("main");
  $("who").textContent = me.name || me.email;
  $("who").title = me.email;
  fillClients(null);
  await refresh();
});
