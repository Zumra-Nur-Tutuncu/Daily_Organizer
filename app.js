const STORAGE_KEY = "pastel_todo_profiles_v1";
const ACTIVE_PROFILE_KEY = "pastel_todo_active_profile_v1";

const DEFAULT_SECTIONS = [
  { id: "school", name: "School", color: "blue" },
  { id: "family", name: "Family", color: "mint" },
  { id: "work", name: "Work", color: "pink" },
  { id: "project", name: "Project", color: "yellow" },
];

/** @typedef {{id: string, name: string, color: "blue"|"pink"|"mint"|"yellow"}} Section */
/** @typedef {{id: string, sectionId: string, title: string, notes: string, due: string|null, startTime: string|null, endTime: string|null, done: boolean, createdAt: number, color?: "blue"|"pink"|"mint"|"yellow"|null}} Todo */
/** @typedef {{ floatingPartIds: string[], floatingPartFilters: Record<string, string> }} UiState */
/** @typedef {{userName: string, sections: Section[], todos: Todo[], activeSectionId: string|null, ui: UiState}} AppState */

function defaultUi() {
  return {
    floatingPartIds: [],
    floatingPartFilters: {},
  };
}

function createDefaultState(userName = "") {
  return {
    userName,
    sections: DEFAULT_SECTIONS.map((section) => ({ ...section })),
    todos: [],
    activeSectionId: DEFAULT_SECTIONS[0]?.id ?? null,
    ui: defaultUi(),
  };
}

function normalizeProfileName(name) {
  return name.trim().toLocaleLowerCase("en-US");
}

function migrateState(candidate, fallbackName = "") {
  const safeSections = Array.isArray(candidate?.sections) && candidate.sections.length
    ? candidate.sections
    : DEFAULT_SECTIONS;
  const active = candidate?.activeSectionId ?? safeSections[0]?.id ?? null;
  const migratedTodos = (Array.isArray(candidate?.todos) ? candidate.todos : []).map((t) => {
    const tc = t.color;
    const color =
      tc === "blue" || tc === "pink" || tc === "mint" || tc === "yellow" ? tc : undefined;
    return {
      ...t,
      startTime: typeof t.startTime === "string" ? t.startTime : typeof t.time === "string" ? t.time : null,
      endTime: typeof t.endTime === "string" ? t.endTime : null,
      notes: typeof t.notes === "string" ? t.notes : "",
      due: typeof t.due === "string" ? t.due : null,
      done: Boolean(t.done),
      createdAt: typeof t.createdAt === "number" ? t.createdAt : Date.now(),
      ...(color ? { color } : {}),
    };
  });

  const fp = candidate?.ui?.floatingPartIds;
  const floatingPartIds = Array.isArray(fp) ? fp.filter((x) => typeof x === "string") : [];
  const ff = candidate?.ui?.floatingPartFilters;
  const floatingPartFilters =
    ff && typeof ff === "object"
      ? Object.fromEntries(Object.entries(ff).filter(([k, v]) => typeof k === "string" && typeof v === "string"))
      : {};

  return {
    userName: typeof candidate?.userName === "string" && candidate.userName.trim() ? candidate.userName.trim() : fallbackName,
    sections: safeSections.map((section) => ({ ...section })),
    todos: migratedTodos,
    activeSectionId: safeSections.some((s) => s.id === active) ? active : safeSections[0]?.id ?? null,
    ui: {
      floatingPartIds,
      floatingPartFilters,
    },
  };
}

function loadProfiles() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);

    // Migrate old single-profile shape into the new per-name store.
    if ("sections" in parsed || "todos" in parsed || "userName" in parsed) {
      const migrated = migrateState(parsed, parsed?.userName ?? "");
      const key = normalizeProfileName(migrated.userName || "default");
      const profiles = { [key]: migrated };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
      if (migrated.userName) {
        localStorage.setItem(ACTIVE_PROFILE_KEY, key);
      }
      return profiles;
    }

    /** @type {Record<string, AppState>} */
    const result = {};
    for (const [key, value] of Object.entries(parsed)) {
      result[key] = migrateState(value, value?.userName ?? "");
    }
    return result;
  } catch {
    return {};
  }
}

function saveProfiles(profiles) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
}

function loadProfile(name) {
  const trimmed = name.trim();
  if (!trimmed) return createDefaultState("");
  const profiles = loadProfiles();
  const key = normalizeProfileName(trimmed);
  return profiles[key] ? migrateState(profiles[key], trimmed) : createDefaultState(trimmed);
}

/** @param {AppState} nextState */
function saveState(nextState) {
  const trimmed = nextState.userName.trim();
  if (!trimmed) return;
  const profiles = loadProfiles();
  const key = normalizeProfileName(trimmed);
  profiles[key] = migrateState(nextState, trimmed);
  saveProfiles(profiles);
}

function uid() {
  return Math.random().toString(16).slice(2) + "-" + Date.now().toString(16);
}

/** @param {Date} d */
function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function timeToMinutes(value) {
  if (!value || typeof value !== "string" || !value.includes(":")) return null;
  const [h, m] = value.split(":");
  const hh = Number(h);
  const mm = Number(m);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  return hh * 60 + mm;
}

/** @param {string} iso */
function formatShortDate(iso) {
  try {
    const d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString("en-US", { month: "short", day: "2-digit" });
  } catch {
    return iso;
  }
}

/** @param {"blue"|"pink"|"mint"|"yellow"} c */
function swashColor(c) {
  if (c === "pink") return "rgba(255, 212, 232, .95)";
  if (c === "mint") return "rgba(217, 247, 233, .95)";
  if (c === "yellow") return "rgba(255, 240, 194, .95)";
  return "rgba(199, 231, 255, .95)";
}

const CAL_PALETTE = /** @type {const} */ (["blue", "pink", "mint", "yellow"]);

function sectionColorById(sectionId) {
  return state.sections.find((s) => s.id === sectionId)?.color ?? "blue";
}

/** @param {Todo} t */
function getTodoColorKey(t) {
  const c = t.color;
  if (c && CAL_PALETTE.includes(c)) return c;
  return sectionColorById(t.sectionId);
}

/**
 * Longest clock span wins (minutes). No start/end = all-day → 0 (tie-break: first added).
 * Start without end uses a 30 min slot.
 * @param {Todo} t
 */
function todoDurationMinutesForCalendar(t) {
  const st = timeToMinutes(t.startTime);
  const en = timeToMinutes(t.endTime);
  if (st !== null && en !== null && en > st) return en - st;
  if (st !== null && en === null) return 30;
  if (st === null && en !== null) return 30;
  return 0;
}

/** @param {string} iso */
function dominantTodoForDay(iso) {
  const list = state.todos.filter((t) => t.due === iso);
  if (!list.length) return null;
  /** @type {Todo | null} */
  let best = null;
  let bestDur = -1;
  /** @type {number} */
  let bestCreated = Infinity;
  for (const t of list) {
    const dur = todoDurationMinutesForCalendar(t);
    const ct = t.createdAt;
    if (dur > bestDur || (dur === bestDur && ct < bestCreated)) {
      best = t;
      bestDur = dur;
      bestCreated = ct;
    }
  }
  return best;
}

/** @param {"blue"|"pink"|"mint"|"yellow"} c */
function calendarDayTintStyle(c) {
  if (c === "pink")
    return "linear-gradient(155deg, rgba(255, 212, 232, .5), rgba(255, 255, 255, .88))";
  if (c === "mint")
    return "linear-gradient(155deg, rgba(217, 247, 233, .52), rgba(255, 255, 255, .88))";
  if (c === "yellow")
    return "linear-gradient(155deg, rgba(255, 240, 194, .52), rgba(255, 255, 255, .88))";
  return "linear-gradient(155deg, rgba(199, 231, 255, .5), rgba(255, 255, 255, .88))";
}

const els = {
  root: document.getElementById("appRoot"),
  welcomeScreen: document.getElementById("welcomeScreen"),
  mainScreen: document.getElementById("mainScreen"),
  welcomeName: document.getElementById("welcomeName"),
  nameInput: document.getElementById("nameInput"),
  clearNameBtn: document.getElementById("clearNameBtn"),
  startBtn: document.getElementById("startBtn"),
  nameWarning: document.getElementById("nameWarning"),
  registeredProfiles: document.getElementById("registeredProfiles"),

  helloPill: document.getElementById("helloPill"),
  logoutBtn: document.getElementById("logoutBtn"),
  deleteUserBtn: document.getElementById("deleteUserBtn"),
  floatingPartsDock: document.getElementById("floatingPartsDock"),

  sectionsGrid: document.getElementById("sectionsGrid"),
  addSectionBtn: document.getElementById("addSectionBtn"),

  calendar: document.getElementById("calendar"),
  monthLabel: document.getElementById("monthLabel"),
  prevMonthBtn: document.getElementById("prevMonthBtn"),
  nextMonthBtn: document.getElementById("nextMonthBtn"),
  calendarHint: document.getElementById("calendarHint"),

  toast: document.getElementById("toast"),

  modal: document.getElementById("modal"),
  modalBackdrop: document.getElementById("modalBackdrop"),
  modalTitle: document.getElementById("modalTitle"),
  modalBody: document.getElementById("modalBody"),
  modalFoot: document.getElementById("modalFoot"),
  closeModalBtn: document.getElementById("closeModalBtn"),
};

function loadActiveSessionState() {
  const activeKey = localStorage.getItem(ACTIVE_PROFILE_KEY);
  if (!activeKey) return createDefaultState("");
  const profiles = loadProfiles();
  return profiles[activeKey] ? migrateState(profiles[activeKey], profiles[activeKey].userName ?? "") : createDefaultState("");
}

/** @type {AppState} */
let state = loadActiveSessionState();

let calMonth = new Date();
calMonth.setDate(1);

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  window.clearTimeout(showToast._t);
  showToast._t = window.setTimeout(() => (els.toast.hidden = true), 2200);
}
showToast._t = 0;

function openModal(title, bodyNode, footNode, opts = {}) {
  els.modalTitle.textContent = title;
  els.modalBody.innerHTML = "";
  els.modalBody.appendChild(bodyNode);
  els.modalFoot.innerHTML = "";
  els.modalFoot.appendChild(footNode);
  if (opts.variant === "day") {
    document.querySelector(".modal__card")?.classList.add("modal__card--day");
    els.modalBody.classList.add("modal__body--day");
  }
  els.modal.hidden = false;
}

function closeModal() {
  els.modal.hidden = true;
  els.modalBody.innerHTML = "";
  els.modalFoot.innerHTML = "";
  document.querySelector(".modal__card")?.classList.remove("modal__card--day");
  els.modalBody.classList.remove("modal__body--day");
}

function setWelcomeNamePreview(name) {
  const v = name?.trim() ? name.trim() : "";
  els.welcomeName.textContent = v ? v : "friend";
  els.clearNameBtn.hidden = !v;
}

function listRegisteredDisplayNames() {
  const profiles = loadProfiles();
  const names = new Set();
  for (const p of Object.values(profiles)) {
    const migrated = migrateState(p, p?.userName ?? "");
    const n = typeof migrated.userName === "string" ? migrated.userName.trim() : "";
    if (n) names.add(n);
  }
  return [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

function renderRegisteredProfiles() {
  const box = els.registeredProfiles;
  if (!box) return;
  box.innerHTML = "";
  const names = listRegisteredDisplayNames();
  if (!names.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const label = document.createElement("div");
  label.className = "registered-profiles__label";
  label.textContent = "Saved on this device";
  const list = document.createElement("div");
  list.className = "registered-profiles__list";
  for (const name of names) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "registered-profiles__chip";
    btn.textContent = name;
    btn.title = `Use “${name}”`;
    btn.addEventListener("click", () => {
      els.nameInput.value = name;
      setWelcomeNamePreview(name);
      hideNameWarning();
      els.nameInput.focus();
    });
    list.appendChild(btn);
  }
  box.appendChild(label);
  box.appendChild(list);
}

function hideNameWarning() {
  els.nameWarning.hidden = true;
  els.nameWarning.textContent = "";
  els.nameInput.classList.remove("is-warn");
}

function showNameWarning() {
  els.nameWarning.textContent = "We can’t move yet — I need your name first.";
  els.nameWarning.hidden = false;
  els.nameInput.classList.add("is-warn");
  els.nameInput.classList.remove("is-shake");
  // restart animation
  void els.nameInput.offsetWidth;
  els.nameInput.classList.add("is-shake");
  window.setTimeout(() => els.nameInput.classList.remove("is-shake"), 300);
}

function ensureAppScreen() {
  els.welcomeScreen.hidden = true;
  els.mainScreen.hidden = false;
}

function startTransitionToApp() {
  document.body.classList.add("is-transitioning");
  window.setTimeout(() => {
    ensureAppScreen();
    document.body.classList.remove("is-transitioning");
    renderAll();
  }, 200);
}

function setUserName(name) {
  const trimmed = name.trim();
  state = loadProfile(trimmed);
  state.userName = trimmed;
  calMonth = new Date();
  calMonth.setDate(1);
  closeModal();
  saveState(state);
  localStorage.setItem(ACTIVE_PROFILE_KEY, normalizeProfileName(trimmed));
  els.helloPill.textContent = state.userName ? `Hello, ${state.userName}` : "Hello";
  els.calendarHint.textContent =
    "Tap a day for details. Day color = longest timed task that day (tie → first added). No tasks = plain.";
}

function logoutToWelcome() {
  localStorage.removeItem(ACTIVE_PROFILE_KEY);
  calMonth = new Date();
  calMonth.setDate(1);
  closeModal();
  els.mainScreen.hidden = true;
  els.welcomeScreen.hidden = false;
  els.nameInput.value = "";
  setWelcomeNamePreview("");
  hideNameWarning();
  renderRegisteredProfiles();
  showToast("See you soon.");
}

function performDeleteCurrentUser() {
  const trimmed = state.userName.trim();
  if (!trimmed) {
    logoutToWelcome();
    return;
  }
  const key = normalizeProfileName(trimmed);
  const profiles = loadProfiles();
  if (profiles[key]) {
    delete profiles[key];
    saveProfiles(profiles);
  }
  localStorage.removeItem(ACTIVE_PROFILE_KEY);
  state = createDefaultState("");
  calMonth = new Date();
  calMonth.setDate(1);
  closeModal();
  els.mainScreen.hidden = true;
  els.welcomeScreen.hidden = false;
  els.nameInput.value = "";
  setWelcomeNamePreview("");
  hideNameWarning();
  renderRegisteredProfiles();
  showToast("This profile was removed from this device.");
}

function openDeleteUserConfirmModal() {
  const body = document.createElement("div");
  body.style.display = "flex";
  body.style.flexDirection = "column";
  body.style.gap = "12px";
  const p = document.createElement("p");
  p.style.margin = "0";
  p.style.lineHeight = "1.45";
  p.style.fontWeight = "650";
  p.textContent = "Are you really saying goodbye?";
  body.appendChild(p);

  const foot = document.createElement("div");
  foot.style.display = "flex";
  foot.style.flexWrap = "wrap";
  foot.style.gap = "10px";
  foot.style.justifyContent = "flex-end";

  const stay = document.createElement("button");
  stay.className = "btn";
  stay.type = "button";
  stay.textContent = "No, I'm still here";
  stay.addEventListener("click", closeModal);

  const bye = document.createElement("button");
  bye.className = "btn btn--delete-confirm";
  bye.type = "button";
  bye.textContent = "Goodbye";
  bye.addEventListener("click", () => {
    performDeleteCurrentUser();
  });

  foot.appendChild(stay);
  foot.appendChild(bye);
  openModal("Delete this user", body, foot);
}

function setActiveSection(id) {
  state.activeSectionId = id;
  saveState(state);
  renderSections();
  renderTodos();
  renderCalendar();
}

function sectionTodos(sectionId) {
  return state.todos.filter((t) => t.sectionId === sectionId);
}

function applyFilterMode(todos, mode) {
  const todayIso = toISODate(new Date());
  if (mode === "open") return todos.filter((t) => !t.done);
  if (mode === "done") return todos.filter((t) => t.done);
  if (mode === "today") return todos.filter((t) => t.due === todayIso);
  if (typeof mode === "string" && mode.startsWith("day:")) {
    const iso = mode.slice("day:".length);
    return todos.filter((t) => t.due === iso);
  }
  return todos;
}

function openFloatingPart(sectionId) {
  if (!state.sections.some((s) => s.id === sectionId)) return;
  const ids = state.ui.floatingPartIds;
  if (ids.includes(sectionId)) {
    showToast("This part is already open in a panel.");
    return;
  }
  state.activeSectionId = sectionId;
  state.ui.floatingPartIds = [...ids, sectionId];
  if (!state.ui.floatingPartFilters[sectionId]) state.ui.floatingPartFilters[sectionId] = "all";
  saveState(state);
  renderFloatingPartPanels();
  renderSections();
}

function closeFloatingPart(sectionId) {
  state.ui.floatingPartIds = state.ui.floatingPartIds.filter((id) => id !== sectionId);
  delete state.ui.floatingPartFilters[sectionId];
  saveState(state);
  renderFloatingPartPanels();
  renderSections();
}

function renderFloatingPartPanels() {
  const dock = els.floatingPartsDock;
  if (!dock || !state.ui) return;
  dock.innerHTML = "";
  const valid = state.ui.floatingPartIds.filter((id) => state.sections.some((s) => s.id === id));
  if (valid.length !== state.ui.floatingPartIds.length) {
    state.ui.floatingPartIds = valid;
    saveState(state);
  }

  for (const sid of state.ui.floatingPartIds) {
    const sec = state.sections.find((s) => s.id === sid);
    if (!sec) continue;
    const mode = state.ui.floatingPartFilters[sid] || "all";

    const card = document.createElement("div");
    card.className = "floating-part-card";
    card.dataset.floatSection = sid;

    const head = document.createElement("div");
    head.className = "floating-part-card__head";

    const title = document.createElement("div");
    title.className = "floating-part-card__title";
    title.textContent = sec.name;

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "iconbtn";
    addBtn.title = "Add a task";
    addBtn.setAttribute("aria-label", "Add a task");
    addBtn.innerHTML = "<span aria-hidden='true'>+</span>";
    addBtn.addEventListener("click", () => todoModal({ sectionId: sid }));

    const minBtn = document.createElement("button");
    minBtn.type = "button";
    minBtn.className = "floating-part-min";
    minBtn.title = "Close this panel";
    minBtn.setAttribute("aria-label", "Close panel");
    minBtn.addEventListener("click", () => closeFloatingPart(sid));

    const headMid = document.createElement("div");
    headMid.style.flex = "1";
    head.appendChild(title);
    head.appendChild(headMid);
    head.appendChild(addBtn);
    head.appendChild(minBtn);

    const filters = document.createElement("div");
    filters.className = "filters";
    const modes = [
      { k: "all", l: "All" },
      { k: "open", l: "Open" },
      { k: "done", l: "Done" },
      { k: "today", l: "Today" },
    ];
    for (const { k, l } of modes) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip" + (mode === k ? " chip--active" : "");
      chip.textContent = l;
      chip.addEventListener("click", () => {
        state.ui.floatingPartFilters[sid] = k;
        saveState(state);
        renderFloatingPartPanels();
      });
      filters.appendChild(chip);
    }

    const ul = document.createElement("ul");
    ul.className = "list";

    const todos = applyFilterMode(sectionTodos(sid), mode)
      .slice()
      .sort((a, b) => {
        const ad = a.due ?? "9999-12-31";
        const bd = b.due ?? "9999-12-31";
        if (ad !== bd) return ad.localeCompare(bd);
        return a.createdAt - b.createdAt;
      });

    for (const t of todos) {
      const li = document.createElement("li");
      li.className = "item";

      const check = document.createElement("button");
      check.type = "button";
      check.className = "check";
      check.dataset.done = String(t.done);
      check.setAttribute("aria-label", t.done ? "Done" : "Mark done");
      check.textContent = t.done ? "✓" : "";
      check.addEventListener("click", () => {
        t.done = !t.done;
        saveState(state);
        renderFloatingPartPanels();
        renderTodos();
        renderSections();
        renderCalendar();
      });

      const main = document.createElement("div");
      main.className = "item__main";
      const tEl = document.createElement("div");
      tEl.className = "item__title";
      tEl.textContent = t.title;
      const meta = document.createElement("div");
      meta.className = "item__meta";
      const due = document.createElement("span");
      due.className = "muted";
      const range = t.startTime ? `${t.startTime}${t.endTime ? ` - ${t.endTime}` : ""}` : "";
      const timePart = range ? ` • ${range}` : "";
      due.textContent = t.due ? `📅 ${formatShortDate(t.due)}${timePart}` : "No date";
      meta.appendChild(due);
      if (t.notes) {
        const notes = document.createElement("span");
        notes.className = "muted";
        notes.textContent = `✎ ${t.notes}`;
        meta.appendChild(notes);
      }
      main.appendChild(tEl);
      main.appendChild(meta);

      const right = document.createElement("div");
      right.className = "item__right";
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "pencil";
      editBtn.setAttribute("aria-label", "Edit task");
      editBtn.title = "Edit date, time, part";
      editBtn.textContent = "✎";
      editBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        todoModal({ todoId: t.id });
      });
      const trash = document.createElement("button");
      trash.type = "button";
      trash.className = "trash";
      trash.setAttribute("aria-label", "Delete");
      trash.textContent = "🗑";
      trash.addEventListener("click", () => {
        state.todos = state.todos.filter((x) => x.id !== t.id);
        saveState(state);
        renderFloatingPartPanels();
        renderTodos();
        renderSections();
        renderCalendar();
        showToast("Deleted.");
      });
      right.appendChild(editBtn);
      right.appendChild(trash);

      li.appendChild(check);
      li.appendChild(main);
      li.appendChild(right);
      ul.appendChild(li);
    }

    const empty = document.createElement("div");
    empty.className = "empty";
    empty.hidden = todos.length > 0;
    empty.textContent = "Nothing here yet. Hit “+” to add a task.";

    card.appendChild(head);
    card.appendChild(filters);
    card.appendChild(ul);
    card.appendChild(empty);
    dock.appendChild(card);
  }
}

/** @param {HTMLElement} el @param {string} sectionId */
function wireSectionPanelOpen(el, sectionId) {
  el.dataset.sectionId = sectionId;
  el.addEventListener("dblclick", (e) => {
    if (e.target.closest(".section__remove")) return;
    e.preventDefault();
    openFloatingPart(sectionId);
  });
}

function removeSection(sectionId) {
  if (state.sections.length <= 1) {
    showToast("Keep at least one part.");
    return;
  }
  const partName = state.sections.find((s) => s.id === sectionId)?.name ?? "this part";
  const ok = window.confirm(
    `If you delete "${partName}", every task inside it will be removed. Do you still want to say goodbye to them?`
  );
  if (!ok) return;
  state.sections = state.sections.filter((s) => s.id !== sectionId);
  state.todos = state.todos.filter((t) => t.sectionId !== sectionId);
  state.ui.floatingPartIds = state.ui.floatingPartIds.filter((id) => id !== sectionId);
  delete state.ui.floatingPartFilters[sectionId];
  if (state.activeSectionId === sectionId) {
    state.activeSectionId = state.sections[0]?.id ?? null;
  }
  saveState(state);
  renderAll();
  showToast("Removed.");
}

function renderSections() {
  const active = state.activeSectionId;
  els.sectionsGrid.innerHTML = "";

  for (const s of state.sections) {
    const todos = sectionTodos(s.id);
    const openCount = todos.filter((t) => !t.done).length;

    const btn = document.createElement("div");
    const floatOpen = (state.ui?.floatingPartIds ?? []).includes(s.id);
    btn.className =
      "section" +
      (s.id === active ? " section--active" : "") +
      (floatOpen ? " section--floating-open" : "");
    btn.setAttribute("role", "button");
    btn.tabIndex = 0;
    btn.setAttribute("aria-pressed", s.id === active ? "true" : "false");
    btn.addEventListener("click", (e) => {
      if (e.target.closest(".section__remove")) return;
      setActiveSection(s.id);
    });
    btn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (e.target.closest(".section__remove")) return;
        openFloatingPart(s.id);
      }
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "section__remove";
    remove.textContent = "×";
    remove.title = "Remove";
    remove.setAttribute("aria-label", `Remove ${s.name}`);
    remove.addEventListener("click", (e) => {
      e.stopPropagation();
      removeSection(s.id);
    });

    const name = document.createElement("div");
    name.className = "section__name";
    name.textContent = s.name;

    const meta = document.createElement("div");
    meta.className = "section__meta";
    meta.textContent = `${openCount} open • ${todos.length} total`;

    const sw = document.createElement("div");
    sw.className = "section__swash";
    sw.style.background = swashColor(s.color);

    btn.appendChild(remove);
    btn.appendChild(name);
    btn.appendChild(meta);
    btn.appendChild(sw);
    wireSectionPanelOpen(btn, s.id);
    els.sectionsGrid.appendChild(btn);
  }
}

function renderTodos() {
  renderFloatingPartPanels();
}

function monthLabel(d) {
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

/** @param {string} iso */
function openDayView(iso) {
  const d = new Date(iso + "T00:00:00");
  const title = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "2-digit" });

  const body = document.createElement("div");
  body.className = "form";

  const allDay = document.createElement("div");
  allDay.style.display = "flex";
  allDay.style.flexDirection = "column";
  allDay.style.gap = "8px";

  const allDayHead = document.createElement("div");
  allDayHead.style.display = "flex";
  allDayHead.style.justifyContent = "space-between";
  allDayHead.style.alignItems = "center";

  const allDayTitle = document.createElement("div");
  allDayTitle.style.fontWeight = "900";
  allDayTitle.textContent = "All-day";

  const addAllDay = document.createElement("button");
  addAllDay.type = "button";
  addAllDay.className = "btn btn--primary";
  addAllDay.textContent = "+ Add";
  addAllDay.addEventListener("click", () => {
    closeModal();
    todoModal({ due: iso, startTime: null, endTime: null, sectionId: state.activeSectionId });
  });

  allDayHead.appendChild(allDayTitle);
  allDayHead.appendChild(addAllDay);
  allDay.appendChild(allDayHead);

  const allDayList = document.createElement("div");
  allDayList.style.display = "flex";
  allDayList.style.flexDirection = "column";
  allDayList.style.gap = "8px";

  const tasks = state.todos.filter((t) => t.due === iso);
  const allDayTasks = tasks.filter((t) => !t.startTime);
  if (!allDayTasks.length) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.textContent = "No all-day tasks.";
    allDayList.appendChild(empty);
  } else {
    for (const t of allDayTasks) {
      const row = document.createElement("div");
      row.className = "item";

      const check = document.createElement("button");
      check.type = "button";
      check.className = "check";
      check.dataset.done = String(t.done);
      check.setAttribute("aria-label", t.done ? "Done" : "Mark done");
      check.textContent = t.done ? "✓" : "";
      check.addEventListener("click", () => {
        t.done = !t.done;
        saveState(state);
        closeModal();
        openDayView(iso);
        renderSections();
        renderTodos();
        renderCalendar();
      });

      const main = document.createElement("div");
      main.className = "item__main";
      const title = document.createElement("div");
      title.className = "item__title";
      title.textContent = t.title;
      const meta = document.createElement("div");
      meta.className = "item__meta";
      meta.textContent = t.notes ? `✎ ${t.notes}` : "";
      main.appendChild(title);
      main.appendChild(meta);

      const right = document.createElement("div");
      right.className = "item__right";
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "pencil";
      editBtn.setAttribute("aria-label", "Edit task");
      editBtn.title = "Edit date & time";
      editBtn.textContent = "✎";
      editBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeModal();
        todoModal({ todoId: t.id, returnToDayIso: iso });
      });
      const trash = document.createElement("button");
      trash.type = "button";
      trash.className = "trash";
      trash.setAttribute("aria-label", "Delete");
      trash.textContent = "🗑";
      trash.addEventListener("click", () => {
        state.todos = state.todos.filter((x) => x.id !== t.id);
        saveState(state);
        closeModal();
        openDayView(iso);
        renderSections();
        renderTodos();
        renderCalendar();
        showToast("Deleted.");
      });
      right.appendChild(editBtn);
      right.appendChild(trash);

      row.appendChild(check);
      row.appendChild(main);
      row.appendChild(right);
      allDayList.appendChild(row);
    }
  }

  allDay.appendChild(allDayList);
  body.appendChild(allDay);

  const timeline = document.createElement("div");
  timeline.style.marginTop = "10px";
  timeline.style.display = "flex";
  timeline.style.flexDirection = "column";
  timeline.style.gap = "8px";

  const tlTitle = document.createElement("div");
  tlTitle.style.fontWeight = "900";
  tlTitle.textContent = "By hour";
  timeline.appendChild(tlTitle);

  const slotMinutes = 30;
  for (let minutes = 0; minutes < 24 * 60; minutes += slotMinutes) {
    const hour = Math.floor(minutes / 60);
    const minute = minutes % 60;
    const labelText = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    const slot = document.createElement("div");
    slot.style.display = "grid";
    slot.style.gridTemplateColumns = "64px 1fr auto";
    slot.style.gap = "10px";
    slot.style.alignItems = "start";
    slot.style.padding = "10px 10px";
    slot.style.borderRadius = "16px";
    slot.style.border = "1px solid rgba(70, 84, 120, .12)";
    slot.style.background = "rgba(255,255,255,.66)";

    const label = document.createElement("div");
    label.style.fontWeight = "900";
    label.style.color = "rgba(92, 100, 118, .92)";
    label.textContent = labelText;

    const itemsWrap = document.createElement("div");
    itemsWrap.style.display = "flex";
    itemsWrap.style.flexWrap = "wrap";
    itemsWrap.style.gap = "8px";
    itemsWrap.style.alignItems = "center";

    const slotTasks = tasks
      .filter((t) => {
        const slotStart = minutes;
        const start = timeToMinutes(t.startTime);
        const end = timeToMinutes(t.endTime);
        if (start === null) return false;
        if (end === null || end <= start) return slotStart === start;
        return slotStart >= start && slotStart < end;
      })
      .slice()
      .sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""));

    if (!slotTasks.length) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "—";
      itemsWrap.appendChild(empty);
    } else {
      for (const t of slotTasks) {
        const chip = document.createElement("div");
        chip.className = "time-chip" + (t.done ? " time-chip--done" : "");
        chip.title = `${t.title}${t.startTime ? ` (${t.startTime}${t.endTime ? ` - ${t.endTime}` : ""})` : ""}`;

        const chipTitle = document.createElement("div");
        chipTitle.className = "time-chip__title";
        chipTitle.textContent = t.title;

        const chipMeta = document.createElement("div");
        chipMeta.className = "time-chip__meta";
        chipMeta.textContent = t.startTime ? `${t.startTime}${t.endTime ? ` - ${t.endTime}` : ""}` : "";

        const chipActions = document.createElement("div");
        chipActions.className = "time-chip__actions";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "time-chip__btn";
        editBtn.textContent = "✎";
        editBtn.title = "Edit";
        editBtn.addEventListener("click", () => {
          closeModal();
          todoModal({ todoId: t.id, returnToDayIso: iso });
        });

        const doneBtn = document.createElement("button");
        doneBtn.type = "button";
        doneBtn.className = "time-chip__btn";
        doneBtn.textContent = t.done ? "↺" : "✓";
        doneBtn.title = t.done ? "Mark as open" : "Mark as done";
        doneBtn.addEventListener("click", () => {
          t.done = !t.done;
          saveState(state);
          closeModal();
          openDayView(iso);
          renderSections();
          renderTodos();
          renderCalendar();
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "time-chip__btn";
        delBtn.textContent = "×";
        delBtn.title = "Delete";
        delBtn.addEventListener("click", () => {
          state.todos = state.todos.filter((x) => x.id !== t.id);
          saveState(state);
          closeModal();
          openDayView(iso);
          renderSections();
          renderTodos();
          renderCalendar();
          showToast("Deleted.");
        });

        chipActions.appendChild(editBtn);
        chipActions.appendChild(doneBtn);
        chipActions.appendChild(delBtn);
        chip.appendChild(chipTitle);
        chip.appendChild(chipMeta);
        chip.appendChild(chipActions);
        itemsWrap.appendChild(chip);
      }
    }

    const add = document.createElement("button");
    add.type = "button";
    add.className = "btn";
    add.textContent = "+";
    add.title = "Add at this hour";
    add.addEventListener("click", () => {
      closeModal();
      const start = labelText;
      const endDate = new Date(0, 0, 0, hour, minute + slotMinutes);
      const end = `${String(endDate.getHours()).padStart(2, "0")}:${String(endDate.getMinutes()).padStart(2, "0")}`;
      todoModal({ due: iso, startTime: start, endTime: end, sectionId: state.activeSectionId });
    });

    slot.appendChild(label);
    slot.appendChild(itemsWrap);
    slot.appendChild(add);
    timeline.appendChild(slot);
  }

  body.appendChild(timeline);

  const foot = document.createElement("div");
  foot.style.display = "flex";
  foot.style.gap = "10px";
  foot.style.justifyContent = "flex-end";

  const close = document.createElement("button");
  close.className = "btn";
  close.type = "button";
  close.textContent = "Close";
  close.addEventListener("click", closeModal);

  foot.appendChild(close);

  openModal(title, body, foot, { variant: "day" });
}

function renderCalendar() {
  const y = calMonth.getFullYear();
  const m = calMonth.getMonth();
  els.monthLabel.textContent = monthLabel(calMonth);

  const firstDay = new Date(y, m, 1);
  const startDow = (firstDay.getDay() + 6) % 7; // Monday=0
  const daysInMonth = new Date(y, m + 1, 0).getDate();

  const prevMonthDays = new Date(y, m, 0).getDate();
  const totalCells = 7 * 6; // fixed grid

  els.calendar.innerHTML = "";
  const dows = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  for (const w of dows) {
    const h = document.createElement("div");
    h.className = "dow";
    h.textContent = w;
    els.calendar.appendChild(h);
  }

  const todayIso = toISODate(new Date());

  for (let i = 0; i < totalCells; i++) {
    const cell = document.createElement("div");
    cell.className = "day";

    const dayIndex = i - startDow + 1;
    let inMonth = true;
    let dayNum = dayIndex;
    let dateObj = new Date(y, m, dayNum);
    if (dayIndex <= 0) {
      inMonth = false;
      dayNum = prevMonthDays + dayIndex;
      dateObj = new Date(y, m - 1, dayNum);
    } else if (dayIndex > daysInMonth) {
      inMonth = false;
      dayNum = dayIndex - daysInMonth;
      dateObj = new Date(y, m + 1, dayNum);
    }

    const iso = toISODate(dateObj);
    if (!inMonth) cell.classList.add("day--muted");
    if (iso === todayIso) cell.classList.add("day--today");

    const domTodo = dominantTodoForDay(iso);
    if (domTodo) {
      cell.style.background = calendarDayTintStyle(getTodoColorKey(domTodo));
    }

    const n = document.createElement("div");
    n.className = "day__n";
    n.textContent = String(dayNum);
    cell.appendChild(n);

    const dots = document.createElement("div");
    dots.className = "dotbar";

    const dueTodos = state.todos.filter((t) => t.due === iso);
    const open = dueTodos.filter((t) => !t.done).length;
    const done = dueTodos.filter((t) => t.done).length;
    if (open) {
      const d = document.createElement("span");
      d.className = "dot";
      dots.appendChild(d);
    }
    if (done) {
      const d = document.createElement("span");
      d.className = "dot dot--mint";
      dots.appendChild(d);
    }
    if (dueTodos.length >= 3) {
      const d = document.createElement("span");
      d.className = "dot dot--pink";
      dots.appendChild(d);
    }

    if (dots.childNodes.length) cell.appendChild(dots);

    if (inMonth) {
      cell.addEventListener("click", () => {
        openDayView(iso);
      });
    }

    els.calendar.appendChild(cell);
  }
}

function renderAll() {
  els.helloPill.textContent = state.userName ? `Hello, ${state.userName}` : "Hello";
  renderSections();
  renderTodos();
  renderCalendar();
}

function sectionModal() {
  const body = document.createElement("div");
  body.className = "form";

  const nameWrap = document.createElement("label");
  nameWrap.className = "field";
  const nameLab = document.createElement("span");
  nameLab.className = "field__label";
  nameLab.textContent = "Part name";
  const name = document.createElement("input");
  name.className = "field__input";
  name.placeholder = "e.g. Fitness";
  name.maxLength = 18;
  nameWrap.appendChild(nameLab);
  nameWrap.appendChild(name);

  const colorWrap = document.createElement("label");
  colorWrap.className = "field";
  const colorLab = document.createElement("span");
  colorLab.className = "field__label";
  colorLab.textContent = "Color";
  const color = document.createElement("select");
  color.className = "selectlike";
  for (const opt of [
    { v: "blue", t: "Blue (pastel)" },
    { v: "pink", t: "Pink (pastel)" },
    { v: "mint", t: "Mint (pastel)" },
    { v: "yellow", t: "Yellow (pastel)" },
  ]) {
    const o = document.createElement("option");
    o.value = opt.v;
    o.textContent = opt.t;
    color.appendChild(o);
  }
  colorWrap.appendChild(colorLab);
  colorWrap.appendChild(color);

  const row = document.createElement("div");
  row.className = "row2";
  row.appendChild(nameWrap);
  row.appendChild(colorWrap);
  body.appendChild(row);

  const foot = document.createElement("div");
  foot.style.display = "flex";
  foot.style.gap = "10px";
  foot.style.justifyContent = "flex-end";

  const cancel = document.createElement("button");
  cancel.className = "btn";
  cancel.type = "button";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", closeModal);

  const ok = document.createElement("button");
  ok.className = "btn btn--primary";
  ok.type = "button";
  ok.textContent = "Add";
  ok.addEventListener("click", () => {
    const n = name.value.trim();
    const c = /** @type {any} */ (color.value);
    if (!n) return showToast("Part name can’t be empty.");
    const id = n.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9\-ığüşöçİĞÜŞÖÇ]/gi, "");
    const finalId = state.sections.some((s) => s.id === id) ? uid() : id;
    state.sections.push({ id: finalId, name: n, color: c });
    if (!state.activeSectionId) state.activeSectionId = finalId;
    saveState(state);
    closeModal();
    renderSections();
    showToast("Added.");
  });

  foot.appendChild(cancel);
  foot.appendChild(ok);
  openModal("Add a part", body, foot);
  window.setTimeout(() => name.focus(), 0);
}

/** @param {{due?: string|null, startTime?: string|null, endTime?: string|null, sectionId?: string, todoId?: string, returnToDayIso?: string|null}=} prefill */
function todoModal(prefill = {}) {
  /** @type {Todo | null} */
  let editing = null;
  if (prefill.todoId) {
    editing = state.todos.find((x) => x.id === prefill.todoId) ?? null;
    if (!editing) return showToast("Task not found.");
  }

  const initialSectionId = editing?.sectionId ?? prefill.sectionId ?? state.activeSectionId;
  if (!initialSectionId) return showToast("Pick a part first.");

  const body = document.createElement("div");
  body.className = "form";

  const partWrap = document.createElement("label");
  partWrap.className = "field";
  const partLab = document.createElement("span");
  partLab.className = "field__label";
  partLab.textContent = "Part";
  const partSel = document.createElement("select");
  partSel.className = "field__input selectlike";
  for (const s of state.sections) {
    const o = document.createElement("option");
    o.value = s.id;
    o.textContent = s.name;
    if (s.id === initialSectionId) o.selected = true;
    partSel.appendChild(o);
  }
  partWrap.appendChild(partLab);
  partWrap.appendChild(partSel);

  const colorWrap = document.createElement("label");
  colorWrap.className = "field";
  const colorLab = document.createElement("span");
  colorLab.className = "field__label";
  colorLab.textContent = "Color (calendar day)";
  const colorSel = document.createElement("select");
  colorSel.className = "field__input selectlike";
  const initColor =
    editing?.color && CAL_PALETTE.includes(editing.color) ? editing.color : sectionColorById(initialSectionId);
  for (const { v, t } of [
    { v: "blue", t: "Blue" },
    { v: "pink", t: "Pink" },
    { v: "mint", t: "Mint" },
    { v: "yellow", t: "Yellow" },
  ]) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = t;
    if (v === initColor) o.selected = true;
    colorSel.appendChild(o);
  }
  colorWrap.appendChild(colorLab);
  colorWrap.appendChild(colorSel);
  partSel.addEventListener("change", () => {
    colorSel.value = sectionColorById(partSel.value);
  });

  const titleWrap = document.createElement("label");
  titleWrap.className = "field";
  const titleLab = document.createElement("span");
  titleLab.className = "field__label";
  titleLab.textContent = "Task";
  const title = document.createElement("input");
  title.className = "field__input";
  title.placeholder = "e.g. Math homework";
  title.maxLength = 60;
  title.value = editing?.title ?? "";
  titleWrap.appendChild(titleLab);
  titleWrap.appendChild(title);

  const notesWrap = document.createElement("label");
  notesWrap.className = "field";
  const notesLab = document.createElement("span");
  notesLab.className = "field__label";
  notesLab.textContent = "Note (optional)";
  const notes = document.createElement("input");
  notes.className = "field__input";
  notes.placeholder = "e.g. Chapter 2";
  notes.maxLength = 60;
  notes.value = editing?.notes ?? "";
  notesWrap.appendChild(notesLab);
  notesWrap.appendChild(notes);

  const dueWrap = document.createElement("label");
  dueWrap.className = "field";
  const dueLab = document.createElement("span");
  dueLab.className = "field__label";
  dueLab.textContent = "Date (optional)";
  const due = document.createElement("input");
  due.className = "field__input";
  due.type = "date";
  due.value = editing ? (editing.due ?? "") : (prefill.due ?? "");
  dueWrap.appendChild(dueLab);
  dueWrap.appendChild(due);

  const timeWrap = document.createElement("label");
  timeWrap.className = "field";
  const timeLab = document.createElement("span");
  timeLab.className = "field__label";
  timeLab.textContent = "Start time (optional)";
  const startTime = document.createElement("input");
  startTime.className = "field__input";
  startTime.type = "time";
  startTime.value = editing ? (editing.startTime ?? "") : (prefill.startTime ?? "");
  timeWrap.appendChild(timeLab);
  timeWrap.appendChild(startTime);

  const endWrap = document.createElement("label");
  endWrap.className = "field";
  const endLab = document.createElement("span");
  endLab.className = "field__label";
  endLab.textContent = "End time (optional)";
  const endTime = document.createElement("input");
  endTime.className = "field__input";
  endTime.type = "time";
  endTime.value = editing ? (editing.endTime ?? "") : (prefill.endTime ?? "");
  endWrap.appendChild(endLab);
  endWrap.appendChild(endTime);

  const row = document.createElement("div");
  row.className = "row2";
  row.appendChild(notesWrap);
  row.appendChild(dueWrap);

  const rowB = document.createElement("div");
  rowB.className = "row2";
  rowB.appendChild(timeWrap);
  rowB.appendChild(endWrap);

  body.appendChild(partWrap);
  body.appendChild(colorWrap);
  body.appendChild(titleWrap);
  body.appendChild(row);
  body.appendChild(rowB);

  const foot = document.createElement("div");
  foot.style.display = "flex";
  foot.style.gap = "10px";
  foot.style.justifyContent = "flex-end";

  const cancel = document.createElement("button");
  cancel.className = "btn";
  cancel.type = "button";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", closeModal);

  const ok = document.createElement("button");
  ok.className = "btn btn--primary";
  ok.type = "button";
  ok.textContent = editing ? "Save" : "Add";
  ok.addEventListener("click", () => {
    const tVal = title.value.trim();
    if (!tVal) return showToast("Task can’t be empty.");
    if (startTime.value && endTime.value && endTime.value <= startTime.value) {
      return showToast("End time should be after start time.");
    }
    const sid = partSel.value;
    if (!state.sections.some((s) => s.id === sid)) return;

    const colorVal = /** @type {"blue"|"pink"|"mint"|"yellow"} */ (colorSel.value);
    const dueVal = due.value ? due.value : null;
    const stVal = startTime.value ? startTime.value : null;
    const enVal = endTime.value ? endTime.value : null;

    if (editing) {
      editing.title = tVal;
      editing.notes = notes.value.trim();
      editing.due = dueVal;
      editing.startTime = stVal;
      editing.endTime = enVal;
      editing.sectionId = sid;
      editing.color = colorVal;
    } else {
      state.todos.push({
        id: uid(),
        sectionId: sid,
        title: tVal,
        notes: notes.value.trim(),
        due: dueVal,
        startTime: stVal,
        endTime: enVal,
        done: false,
        createdAt: Date.now(),
        color: colorVal,
      });
    }

    saveState(state);
    closeModal();
    if (prefill.returnToDayIso) {
      openDayView(dueVal || prefill.returnToDayIso);
    }
    renderTodos();
    renderSections();
    renderCalendar();
    showToast(editing ? "Saved." : "Added.");
  });

  foot.appendChild(cancel);
  foot.appendChild(ok);
  openModal(editing ? "Edit task" : "Add a task", body, foot);
  window.setTimeout(() => title.focus(), 0);
}

// Wire up events
els.nameInput.addEventListener("input", (e) => {
  setWelcomeNamePreview(e.target.value);
  hideNameWarning();
});

els.nameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") els.startBtn.click();
});

els.clearNameBtn.addEventListener("click", () => {
  els.nameInput.value = "";
  setWelcomeNamePreview("");
  hideNameWarning();
  els.nameInput.focus();
});

els.startBtn.addEventListener("click", () => {
  const name = els.nameInput.value.trim();
  if (!name) {
    showNameWarning();
    return;
  }
  setUserName(name);
  startTransitionToApp();
});

els.logoutBtn.addEventListener("click", () => logoutToWelcome());

els.deleteUserBtn.addEventListener("click", () => openDeleteUserConfirmModal());

els.addSectionBtn.addEventListener("click", () => sectionModal());

els.prevMonthBtn.addEventListener("click", () => {
  calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1);
  renderCalendar();
});
els.nextMonthBtn.addEventListener("click", () => {
  calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1);
  renderCalendar();
});

els.modalBackdrop.addEventListener("click", closeModal);
els.closeModalBtn.addEventListener("click", closeModal);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.modal.hidden) closeModal();
});

// Boot
setWelcomeNamePreview(state.userName);
els.nameInput.value = state.userName ?? "";
els.helloPill.textContent = state.userName ? `Hello, ${state.userName}` : "Hello";
renderRegisteredProfiles();

if (state.userName) {
  // If already used before, jump to app (no transition on refresh)
  ensureAppScreen();
  renderAll();
}

