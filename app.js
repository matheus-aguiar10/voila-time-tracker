// Voila Marketing Time Tracker - hosted web app.
// Same backend contract as the Apps Script web app.
// Storage: localStorage.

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

const MIN_PASSWORD = 10;
const MAX_PASSWORD = 128;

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
  invalid_credentials: "Invalid email or password.",
  not_authorized: "Invalid email or password.",
  wrong_password: "Invalid email or password.",
  locked: "Too many wrong attempts. Please try again in a few minutes.",
  rate_limited: "Too many requests. Please wait a moment and try again.",
  too_many_requests: "Too many requests. Please wait a moment and try again.",
  password_too_short: "Your password must be at least 10 characters.",
  weak_password: "Your password must be at least 10 characters.",
  password_too_long: "Your password must be at most 128 characters.",
  invite_code_required: "Enter the invite code provided by your manager.",
  invalid_invite_code: "Invalid or expired invite code. Ask your manager for a new one.",
  already_has_password: "Invalid or expired invite code. Ask your manager for a new one.",
  password_exists: "Invalid or expired invite code. Ask your manager for a new one.",
  needs_password: "First time here? Use the 'Set password' link below with your manager's invite code.",
  invalid_email: "Enter a valid email.",
  missing_client: "Choose a customer.",
  invalid_customer: "Choose an active customer from the list.",
  invalid_date: "Enter a valid date.",
  invalid_time: "Enter valid start and end times.",
  end_before_start: "End time must be after start time.",
  future_date: "You can't log hours for a future date.",
  future_time: "End time can't be in the future.",
  too_long: "That shift is longer than the allowed maximum.",
  period_paid: "This pay period is already marked as paid and can't be changed.",
  not_found: "We couldn't find that shift. Refresh and try again.",
  server_error: "Something went wrong on the server. Please try again.",
  bad_request: "The request was invalid. Please try again.",
  unknown_action: "This action requires the latest spreadsheet update. Please ask your manager."
};

function errorText(res, fallback) {
  const code = res && res.error ? String(res.error) : "";
  const raw = String((res && (res.message || res.lockedMessage)) || "");
  if (code === "locked") {
    const m = /(\d+)/.exec(raw);
    if (m) { const n = Number(m[1]); return "Too many wrong attempts. Try again in " + n + (n === 1 ? " minute." : " minutes."); }
    return ERROR_TEXT_EN.locked;
  }
  if (code === "too_long" && res && res.maxHours) {
    return "A single shift can't be longer than " + res.maxHours + " hours.";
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

function todayYmd() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

function nowHm() {
  const d = new Date();
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

// ---------------- State ----------------

let me = { email: "", name: "", sessionToken: "" };
let state = { running: false, startedAt: null, statusAt: null, statusPerf: 0 };
let lastStatus = null;
let activeClients = [];
let busy = false;

function showMsg(el, text, kind) {
  $(el).textContent = text || "";
  $(el).className = "msg" + (kind ? " " + kind : "");
}

function showView(name) {
  ["login", "main"].forEach((v) => { $(v).hidden = v !== name; });
  $("logout").hidden = !(me.sessionToken && name === "main");
}

function populateSelect(sel, list, selected, extraOption) {
  const cur = selected || sel.value;
  sel.innerHTML = "";
  const items = (list && list.length ? list.slice() : ["Meeting", "Other"]);
  if (extraOption && items.indexOf(extraOption) < 0) items.unshift(extraOption);
  items.forEach((c) => {
    const o = document.createElement("option");
    o.value = c; o.textContent = c;
    sel.appendChild(o);
  });
  if (cur && [...sel.options].some((o) => o.value === cur)) sel.value = cur;
}

function fillClients(list, selected) {
  if (list && list.length) activeClients = list.slice();
  populateSelect($("client"), activeClients, selected);
}

// ---------------- Login ----------------

function setLoginMode(mode) {
  const isCreate = mode === "create";
  $("loginSignInForm").hidden = isCreate;
  $("loginCreateForm").hidden = !isCreate;
  $("loginTitle").textContent = isCreate ? "Set your password" : "Sign in";
  showMsg("loginMsg", "");
  if (isCreate) {
    if (!$("createEmail").value && $("loginEmail").value) $("createEmail").value = $("loginEmail").value;
    setTimeout(() => { try { ($("createEmail").value ? $("inviteCode") : $("createEmail")).focus({ preventScroll: true }); } catch (e) {} }, 50);
  } else {
    if (!$("loginEmail").value && $("createEmail").value) $("loginEmail").value = $("createEmail").value;
    setTimeout(() => { try { ($("loginEmail").value ? $("loginPassword") : $("loginEmail")).focus({ preventScroll: true }); } catch (e) {} }, 50);
  }
}

function showLogin(message, kind) {
  me = { email: "", name: "", sessionToken: "" };
  historyData = null; selectedPeriodId = "";
  closeEntryModal();
  switchTab("tracker");
  showView("login");
  $("who").textContent = "";
  setLoginMode("signin");
  const saved = lsGet(KEYS.lastLoginEmail);
  if (!$("loginEmail").value && saved) $("loginEmail").value = saved;
  $("loginPassword").value = ""; $("inviteCode").value = ""; $("newPassword").value = ""; $("newPassword2").value = "";
  showMsg("loginMsg", message || "", kind || (message ? "warn" : ""));
  document.title = "Voila Time Tracker";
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

async function signedIn(res, fallbackEmail) {
  saveSession(res);
  me = { email: res.email || fallbackEmail || "", name: res.name || "", sessionToken: res.sessionToken };
  lsSet(KEYS.lastLoginEmail, me.email);
  showView("main");
  $("who").textContent = me.name || me.email;
  $("who").title = me.email;
  fillClients(null);
  showMsg("msg", "");
  switchTab("tracker");
  await refresh();
}

async function submitSignIn(ev) {
  ev.preventDefault();
  const email = $("loginEmail").value.trim().toLowerCase();
  const password = $("loginPassword").value;
  if (!email || email.indexOf("@") < 1) { showMsg("loginMsg", "Enter a valid email.", "warn"); return; }
  if (!password) { showMsg("loginMsg", "Enter your password.", "warn"); return; }
  $("loginSubmit").disabled = true;
  showMsg("loginMsg", "Signing in…");
  try {
    const res = await api({ action: "login", email, password }, { noSession: true });
    if (!res.ok) {
      showMsg("loginMsg", errorText(res, "Couldn't sign in."), "error");
      return;
    }
    $("loginPassword").value = "";
    showMsg("loginMsg", "");
    await signedIn(res, email);
  } catch (e) {
    showMsg("loginMsg", connErrorText(e), "error");
  } finally {
    $("loginSubmit").disabled = false;
  }
}

async function submitCreate(ev) {
  ev.preventDefault();
  const email = $("createEmail").value.trim().toLowerCase();
  const inviteCode = $("inviteCode").value.trim();
  const p1 = $("newPassword").value, p2 = $("newPassword2").value;
  if (!email || email.indexOf("@") < 1) { showMsg("loginMsg", "Enter a valid email.", "warn"); return; }
  if (!inviteCode) { showMsg("loginMsg", "Enter the invite code from your manager.", "warn"); return; }
  if (p1.length < MIN_PASSWORD) { showMsg("loginMsg", "Your password must be at least " + MIN_PASSWORD + " characters.", "warn"); return; }
  if (p1.length > MAX_PASSWORD) { showMsg("loginMsg", "Your password must be at most " + MAX_PASSWORD + " characters.", "warn"); return; }
  if (p1 !== p2) { showMsg("loginMsg", "The passwords don't match.", "warn"); return; }
  $("createSubmit").disabled = true;
  showMsg("loginMsg", "Saving…");
  try {
    const res = await api({ action: "set_password", email, password: p1, inviteCode }, { noSession: true });
    if (!res.ok) {
      showMsg("loginMsg", errorText(res, "Couldn't set your password."), "error");
      return;
    }
    $("inviteCode").value = ""; $("newPassword").value = ""; $("newPassword2").value = "";
    showMsg("loginMsg", "");
    await signedIn(res, email);
  } catch (e) {
    showMsg("loginMsg", connErrorText(e), "error");
  } finally {
    $("createSubmit").disabled = false;
  }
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
    if (st.openTooLong) showMsg("msg", "You've been clocked in for a long time. Use Edit on the shift below to fix the end time.", "warn");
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

function entryTags(x) {
  return (x.running ? " (running)" : "") + (x.manual ? " (manual)" : "") + (x.edited ? " (edited)" : "") + (x.check ? " (check)" : "");
}

function makeEditButton(entry) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "edit-btn";
  btn.textContent = "Edit";
  btn.setAttribute("aria-label", "Edit this entry");
  btn.title = "Edit this entry";
  btn.addEventListener("click", () => openEditModal(entry));
  return btn;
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
      (x.client || "") + (x.task ? " / " + x.task : "") + entryTags(x),
      fmtTime(x.start),
      x.running ? "now" : fmtTime(x.end),
      Number(x.hours).toFixed(2)
    ];
    const cls = ["c-date", "wrap c-main", "c-start", "c-end", "num c-hours"];
    cells.forEach((c, i) => {
      const td = document.createElement("td");
      td.textContent = c;
      td.className = cls[i];
      td.setAttribute("data-label", ["Date", "Customer / task", "Start", "End", "Hours"][i]);
      tr.appendChild(td);
    });
    const actTd = document.createElement("td");
    actTd.className = "act";
    if (x.row && x.editable !== false && !x.paid) {
      actTd.appendChild(makeEditButton({
        row: x.row, date: x.date, start: x.start, end: x.end,
        client: x.client, task: x.task, running: !!x.running
      }));
    }
    tr.appendChild(actTd);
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

// ---------------- Add / Edit Hours Modal ----------------

let modalMode = "add"; // "add" | "edit"
let editRow = null;
let pendingOverlapConfirm = false;

function resetModalOverlap() {
  pendingOverlapConfirm = false;
  $("entryOverlapBox").hidden = true;
  $("entryOverlapText").textContent = "";
  $("entrySaveBtn").textContent = modalMode === "edit" ? "Save changes" : "Save hours";
}

function openAddModal() {
  modalMode = "add";
  editRow = null;
  $("entryModalTitle").textContent = "Add hours";
  $("entryModalHint").textContent = "Log hours you worked when you forgot to clock in or out.";
  $("entryModalHint").hidden = false;
  const today = todayYmd();
  $("entryDate").max = today;
  $("entryDate").value = today;
  $("entryStart").value = "09:00";
  $("entryEnd").value = "12:00";
  populateSelect($("entryClient"), activeClients, lsGet(KEYS.lastClient));
  $("entryTask").value = "";
  resetModalOverlap();
  showMsg("entryMsg", "");
  $("entryModal").hidden = false;
  setTimeout(() => { try { $("entryDate").focus(); } catch (e) {} }, 30);
}

function openEditModal(entry) {
  modalMode = "edit";
  editRow = entry.row;
  $("entryModalTitle").textContent = entry.running ? "Edit & close running shift" : "Edit shift";
  if (entry.running) {
    $("entryModalHint").textContent = "This shift is still running. Set the end time to close and save it.";
    $("entryModalHint").hidden = false;
  } else {
    $("entryModalHint").textContent = "Edited shifts are marked as edited for payroll.";
    $("entryModalHint").hidden = false;
  }
  const today = todayYmd();
  $("entryDate").max = today;
  $("entryDate").value = entry.date || today;
  $("entryStart").value = entry.start || "";
  $("entryEnd").value = entry.running ? nowHm() : (entry.end || "");
  populateSelect($("entryClient"), activeClients, entry.client, entry.client);
  $("entryTask").value = entry.task || "";
  resetModalOverlap();
  showMsg("entryMsg", "");
  $("entryModal").hidden = false;
  setTimeout(() => { try { (entry.running ? $("entryEnd") : $("entryStart")).focus(); } catch (e) {} }, 30);
}

function closeEntryModal() {
  $("entryModal").hidden = true;
  editRow = null;
  resetModalOverlap();
  showMsg("entryMsg", "");
}

async function submitEntryForm(ev) {
  ev.preventDefault();
  const date = $("entryDate").value.trim();
  const start = $("entryStart").value.trim();
  const end = $("entryEnd").value.trim();
  const client = $("entryClient").value;
  const task = $("entryTask").value.trim();

  if (!date) { showMsg("entryMsg", "Choose a date.", "warn"); return; }
  if (!start || !end) { showMsg("entryMsg", "Enter both start and end times.", "warn"); return; }
  if (end <= start) { showMsg("entryMsg", "End time must be after start time.", "warn"); return; }
  if (!client) { showMsg("entryMsg", "Choose a customer.", "warn"); return; }

  const payload = modalMode === "edit"
    ? { action: "edit", row: editRow, date, start, end, client, task, confirmOverlap: pendingOverlapConfirm }
    : { action: "manual", date, start, end, client, task, confirmOverlap: pendingOverlapConfirm };

  $("entrySaveBtn").disabled = true;
  showMsg("entryMsg", "Saving…");
  try {
    const res = await api(payload);
    if (handleSessionError(res)) { closeEntryModal(); return; }
    if (!res.ok) {
      if (res.error === "overlap") {
        pendingOverlapConfirm = true;
        const first = (res.overlaps && res.overlaps[0]) || null;
        const desc = first
          ? (shortDate(first.date) + " " + fmtTime(first.start) + "–" + (first.end ? fmtTime(first.end) : "now") + " (" + first.client + ")")
          : "another shift";
        $("entryOverlapText").textContent = "This overlaps with " + desc + ". Click 'Save anyway' to keep both.";
        $("entryOverlapBox").hidden = false;
        $("entrySaveBtn").textContent = "Save anyway";
        showMsg("entryMsg", "");
        return;
      }
      showMsg("entryMsg", errorText(res, "Couldn't save hours."), "error");
      return;
    }
    lsSet(KEYS.lastClient, client);
    const wasEdit = modalMode === "edit";
    closeEntryModal();
    render(res);
    showMsg("msg", wasEdit ? "Shift updated." : "Manual hours added.", "ok");
    await loadEntries();
    if (activeTab === "history" || historyData) await loadHistory();
  } catch (e) {
    showMsg("entryMsg", connErrorText(e), "error");
  } finally {
    $("entrySaveBtn").disabled = false;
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

// Accepts the History & Pay fields and falls back to older history fields
function normalizeHistory(res) {
  const rate = res.hourlyRate != null ? Number(res.hourlyRate) : null;
  const periods = (res.periods || []).map((p) => {
    const startDate = p.startDate || p.start || "";
    const endDate = p.endDate || p.end || "";
    const totalHours = Number(p.totalHours != null ? p.totalHours : p.hours) || 0;
    const pRate = p.hourlyRate != null ? Number(p.hourlyRate) : (p.rate != null ? Number(p.rate) : rate);
    const totalPay = Number(p.totalPay != null ? p.totalPay : p.amount) || 0;
    const src = p.entries || (p.sessions || []).map((x) => ({
      row: x.row || null,
      date: x.date, clockIn: x.start, clockOut: x.end, durationHours: x.hours,
      customer: x.client, task: x.task, running: x.running, manual: x.manual, edited: x.edited,
      paid: x.paid, editable: x.editable, check: x.check,
      pay: (!x.running && !x.check) ? Math.round((Number(x.hours) || 0) * (pRate || 0) * 100) / 100 : 0
    }));
    const entries = src.map((e) => ({
      row: e.row || null,
      date: e.date, clockIn: e.clockIn || "", clockOut: e.clockOut || "",
      durationHours: Number(e.durationHours) || 0, customer: e.customer || "", task: e.task || "",
      pay: Number(e.pay) || 0, running: !!e.running, manual: !!e.manual, edited: !!e.edited,
      paid: !!e.paid, editable: e.editable !== false && !e.paid, check: !!e.check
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
    const cells = [
      [entryDate(e.date), ""],
      [fmtTime(e.clockIn) + " – " + (e.running ? "now" : fmtTime(e.clockOut)), ""],
      [(e.customer || "") + (e.task ? " / " + e.task : "") + entryTags(e), "wrap"],
      [e.durationHours.toFixed(2), "num"],
      [e.running ? "–" : fmtMoney(e.pay, h.currency), "num"]
    ];
    const shiftCls = ["c-date", "c-range", "wrap c-main", "num c-hours", "num c-pay"];
    cells.forEach(([text], i) => {
      const td = document.createElement("td");
      td.textContent = text;
      td.className = shiftCls[i];
      td.setAttribute("data-label", ["Date", "In – Out", "Customer / task", "Hours", "Pay"][i]);
      tr.appendChild(td);
    });
    const actTd = document.createElement("td");
    actTd.className = "act";
    if (e.row && e.editable && !e.paid && !p.paid) {
      actTd.appendChild(makeEditButton({
        row: e.row, date: e.date, start: e.clockIn, end: e.clockOut,
        client: e.customer, task: e.task, running: !!e.running
      }));
    }
    tr.appendChild(actTd);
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
  $("addHoursBtn").addEventListener("click", openAddModal);
  $("historyAddHoursBtn").addEventListener("click", openAddModal);
  $("refresh").addEventListener("click", () => refresh());
  $("client").addEventListener("change", () => lsSet(KEYS.lastClient, $("client").value));
  $("task").addEventListener("change", () => lsSet(KEYS.lastTask, $("task").value.trim()));
  $("logout").addEventListener("click", logout);
  $("tabBtnTracker").addEventListener("click", () => switchTab("tracker"));
  $("tabBtnHistory").addEventListener("click", () => switchTab("history"));
  $("historyRefresh").addEventListener("click", () => loadHistory());
  $("periodSelect").addEventListener("change", () => { selectedPeriodId = $("periodSelect").value; renderHistory(); });
  $("loginSignInForm").addEventListener("submit", submitSignIn);
  $("loginCreateForm").addEventListener("submit", submitCreate);
  $("showSetPassword").addEventListener("click", () => setLoginMode("create"));
  $("backToSignIn").addEventListener("click", () => setLoginMode("signin"));

  $("entryForm").addEventListener("submit", submitEntryForm);
  $("entryModalClose").addEventListener("click", closeEntryModal);
  $("entryCancelBtn").addEventListener("click", closeEntryModal);
  $("entryModal").addEventListener("click", (ev) => { if (ev.target === $("entryModal")) closeEntryModal(); });
  ["entryDate", "entryStart", "entryEnd"].forEach((id) => $(id).addEventListener("input", resetModalOverlap));
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !$("entryModal").hidden) closeEntryModal(); });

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
