// Rollcage pre-screening checklist app. Vanilla JS, no build step, no server
// required — everything (including rules-data.js) loads via plain <script>
// tags so the app works from a double-clicked index.html.

(function () {
  "use strict";

  const STORAGE_KEY = "rollcage_inspections_v1";
  const RULES = window.RULES_DATA;
  // This file is shared by two apps: the Rollcage assessment tool
  // (rollcage.frogracing.us -- the defaults below) and Digital logbooks
  // (logbook.frogracing.us), which loads this same file with its own
  // window.APP_CONFIG (its config.js). Everything that differs between the
  // two apps is read from CFG rather than hard-coded.
  const CFG = Object.assign({
    appName: "Rollcage assessment tool",
    noun: "rollcage", // what one saved entry is called in the UI
    libraryName: "Rollcage library",
    // Logbook features: "Logbook information" as the first part (vehicle,
    // sanctioning body, logbook details, event entries) and a logbook PDF.
    logbook: false,
    // The Frog Safety score as a part of its own (the last one) instead of a
    // panel trailing every part.
    safetyScorePart: true,
    // false: no Frog Safety score at all (no part, panel or badge).
    safetyScore: true,
    // Sanctioning bodies offered, as RULES keys in display order; null = all
    // of them except documentation-only ones (see rules-data.js).
    orgs: null,
    swUrl: "sw.js",
    apiUrl: "api/analyze-cage", // the AI photo analysis endpoint (api/analyze-cage.js)
    tourSeenKey: "rollcage-app-tour-seen",
    // The last "What's new" popup seen, remembered per browser (WHATS_NEW).
    whatsNewKey: "rollcage-app-whats-new-seen",
    pdfTitle: "Rollcage Assessment Report",
    // Start with the editor (the 3D model and the checklist) hidden, and
    // the library closed: an app built on this one (the logbook app's
    // account panel) shows them through window.RollcageApp when a logbook
    // is opened.
    startHidden: false,
    // Hide a logbook's events until it's issued (vehicle.server set).
    eventsOnlyWhenIssued: false,
    // The header's "User manual": an app built on this one with a manual of
    // its own gives its address; null keeps the rollcage manual, which an app
    // with logbook features doesn't show.
    manualUrl: null,
    // The load test simulations (the last part): true = for everyone; null =
    // in review, shown only in a browser given the review link (?beta=part9
    // -- see LOAD_TEST_BETA); false = never.
    loadTestPart: true,
  }, window.APP_CONFIG || {});

  // ---- Whose library this is (the Rollcage tool, not Digital logbooks) ----
  // Each account signed in on this browser has its own rollcage library and load test library
  // (their localStorage keys + ":" + its user id); signed out, it's the browser's own (the keys as
  // they are). So signing out and in as someone else never shows the first person's rollcages, nor
  // cloud-syncs them into the other account. Photos stay in the one picture store (by their own ids).
  // Read from Supabase's stored session at start, then kept up to date by sync.js
  // (RollcageApp.setLibraryOwner). The first time an account is used on this browser, what was saved
  // here signed out can be moved into it -- asked first, as it may be someone else's.
  const OWNED_KEYS = ["rollcage_inspections_v1", "rollcage-app-custom-load-tests", "rollcage-app-load-test-simulations", "rollcage-app-load-test-sections"];
  let libraryOwner = null;
  const ownKey = (k) => (libraryOwner && OWNED_KEYS.includes(k) ? k + ":" + libraryOwner : k);
  function storedSignIn() {
    try {
      for (const k of Object.keys(localStorage)) {
        if (!/^sb-.*-auth-token$/.test(k)) continue;
        const v = JSON.parse(localStorage.getItem(k));
        const u = v && (v.user || (v.currentSession && v.currentSession.user));
        if (u && u.id) return { id: String(u.id), email: u.email || null };
      }
    } catch (e) { /* storage blocked */ }
    return null;
  }
  function readJson(k, def) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
  // The first time an account is used here: the browser's own library can move into it.
  function claimLibrary(id, email) {
    const flag = "rollcage-app-library-claimed:" + id;
    try { if (localStorage.getItem(flag)) return; } catch (e) { return; }
    const [lib, tests] = [readJson(OWNED_KEYS[0], {}), readJson(OWNED_KEYS[1], [])];
    const n = Object.keys(lib || {}).length, t = Array.isArray(tests) ? tests.length : 0;
    if (n || t) {
      const what = [n ? n + " saved rollcage" + (n === 1 ? "" : "s") : "", t ? t + " load test" + (t === 1 ? "" : "s") + " of your own" : ""].filter(Boolean).join(" and ");
      if (window.confirm("This browser has " + what + " saved while not signed in.\n\nMove " + (n + t === 1 ? "it" : "them") + " into " + (email || "this account") + "?\n\n"
        + "OK: " + (n + t === 1 ? "it becomes" : "they become") + " this account's (and cloud synced with a Pro plan).\nCancel: " + (n + t === 1 ? "it stays" : "they stay") + " on this browser for when no one is signed in.")) {
        OWNED_KEYS.forEach((k) => {
          const dev = localStorage.getItem(k);
          if (dev == null) return;
          const own = k + ":" + id, had = localStorage.getItem(own);
          let v = dev;
          if (had != null && k === OWNED_KEYS[0]) v = JSON.stringify(Object.assign({}, readJson(k, {}), readJson(own, {})));
          else if (had != null && k === OWNED_KEYS[1]) { const mine = readJson(own, []); v = JSON.stringify(mine.concat(readJson(k, []).filter((x) => !mine.some((y) => y.id === x.id)))); }
          else if (had != null) v = had;
          try { localStorage.setItem(own, v); localStorage.removeItem(k); } catch (e) { /* storage full: left where it was */ }
        });
      }
    }
    try {
      // (a new library for this account here: cloud sync compares everything afresh, so nothing
      // online counts as "deleted on this browser" -- sync.js's BASE_KEY and LT_BASE_KEY)
      localStorage.removeItem("rollcage_sync_base_v1:" + id);
      localStorage.removeItem("rollcage_sync_load_tests_base_v1:" + id);
      localStorage.setItem(flag, "1");
    } catch (e) { /* storage blocked */ }
  }
  if (!CFG.logbook) {
    const s = storedSignIn();
    if (s) { libraryOwner = s.id; claimLibrary(s.id, s.email); }
  }
  const NOUN = CFG.noun;
  const NOUN_CAP = NOUN.charAt(0).toUpperCase() + NOUN.slice(1);
  // Photo uploads are disabled everywhere for now, to be reintroduced later
  // where actually needed -- flip this back on rather than re-deriving the
  // removed rendering.
  const PHOTOS_ENABLED = false;

  const state = {
    sessionId: null,
    vehicle: { name: "", org: "none", logbookDate: "" },
    pathId: null,
    answers: {}, // elementId -> { value, note, photos: [{name, dataUrl}] }
    pictures: [], // { id, elements: [{elementId, value}], aiSuggestions: [{elementId, value, confidence, rationale}], hasScreenshot, view? (the camera angle of its "Selected parts" snapshot) } -- image bytes live in IndexedDB, see picture storage below
    homologationPhotos: [], // { id } -- FIA homologation paperwork photos (only relevant/shown when homologation_route === "homologated"); image bytes in the SAME IndexedDB store as pictures above, just a separate id list
    paperLogbookPhotos: [], // { id, sha256? } -- the logbook app's photos of the car's paper logbook pages (same store)
    vehiclePhotos: { front: null, rear: null }, // { id } | null per slot -- 3/4 front & rear vehicle photos on the Vehicle description panel; image bytes in the SAME IndexedDB store as pictures above
    events: [], // logbook app only: one entry per event the car entered -- see renderLogbookEvents
    expandedEvents: {}, // UI-only: event id -> true while that event's entry is open for editing
    damageSelectMode: null, // UI-only: { eventId, files: Set } while marking an event's damaged parts on the 3D model
    damageViewEventId: null, // UI-only: the event whose damaged parts the 3D model is currently showing
    pictureSelectMode: null, // UI-only: { pictureId, selected: Map<elmId, value|null> } while "Edit rollcage elements" is active -- see renderPictures/computeCageColors
    resultsExpanded: CFG.logbook, // UI-only: Part 6 panel collapsed by default -- except in the logbook app, where it's the main page
    vehicleExpanded: false, // UI-only: Vehicle description panel starts collapsed
    libraryOpen: false, // UI-only: the "Rollcage library" window (renderLibrary) is showing
    librarySelectedId: null, // UI-only: sessionId of the card selected in that window, if any
    mediaViewer: null, // UI-only: { image } or { video } (+ caption) while a photo/video is open full-size (renderMediaViewer)
    safetyScoreExpanded: false, // UI-only: Safety score panel starts collapsed (the sticky viewer's badge still shows the total, and clicking it expands this)
    picturesExpanded: true, // UI-only: Pictures panel (its own part now) starts open -- collapsiblePanelHeader toggle
    expandedIds: {}, // UI-only: elementId -> true once a completed question has been manually re-opened
    showModel: true, // UI-only: the session bar's "3D Model" toggle
    activeTab: CFG.logbook ? 6 : 8, // UI-only: which phase tab is shown -- the first part: 6 = LOGBOOK_PHASE in the logbook app, 8 = VEHICLE_PHASE (Part 1) here; see PHASE_ORDER
    justSaved: false, // UI-only: briefly true right after the Save button is clicked
    dirty: false, // UI-only: true once something has changed since the last explicit Save -- see markDirty/confirmDiscardIfDirty. Nothing auto-persists anymore; this is what gates switching/starting a rollcage with unsaved work.
    showGhostBars: true, // UI-only: whether bars not yet confirmed show dimmed for context, or are hidden entirely
    showDriver: true, // UI-only: whether the driver/codriver mannequins show, or are hidden to see the cage behind them
    aiAnalysis: { accepted: {} }, // UI-only, never persisted -- elementId -> "pictures" | "checklist", the side picked (not yet applied) in renderPictureComparePanel()
    pdfReportStatus: "idle", // UI-only: "idle" | "generating" -- see generatePdfReport()
  };

  function uid() {
    return "insp_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function loadAll() {
    try {
      return JSON.parse(localStorage.getItem(ownKey(STORAGE_KEY))) || {};
    } catch (e) {
      return {};
    }
  }

  // Tells cloud sync (sync.js) that the library changed: saved, renamed, deleted or imported.
  function libraryChanged() {
    try { window.dispatchEvent(new Event("rollcage-library-change")); } catch (e) { /* old browser */ }
  }

  function saveCurrent() {
    if (!state.sessionId) return;
    const all = loadAll();
    all[state.sessionId] = {
      sessionId: state.sessionId,
      vehicle: state.vehicle,
      pathId: state.pathId,
      answers: state.answers,
      pictures: state.pictures,
      homologationPhotos: state.homologationPhotos,
      paperLogbookPhotos: state.paperLogbookPhotos,
      vehiclePhotos: state.vehiclePhotos,
      events: state.events,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(ownKey(STORAGE_KEY), JSON.stringify(all));
    libraryChanged();
  }

  // Every edit marks the rollcage dirty instead of persisting immediately --
  // saveWithFlash (the Save button) is the only place that actually calls
  // saveCurrent() now. See confirmDiscardIfDirty for what happens when the
  // user tries to switch away from a dirty rollcage.
  function markDirty() {
    state.dirty = true;
  }
  // Reloading, closing the tab or leaving the page with unsaved changes asks
  // first (the browser's own "Leave site?" dialog -- its text can't be set).
  window.addEventListener("beforeunload", (e) => {
    if (!state.dirty) return;
    e.preventDefault();
    e.returnValue = "";
  });

  // Gates any action that would replace the current in-memory rollcage
  // (loading a different saved one, starting a new one) behind a single
  // Save / Discard / Cancel dialog when there's unsaved work (see
  // renderUnsavedDialog). proceedFn runs right away when nothing is dirty,
  // otherwise once the user picks Save or Discard; Cancel drops it.
  // Module-level rather than in `state`, since it holds a function.
  let pendingUnsavedProceed = null;
  function confirmDiscardIfDirty(proceedFn) {
    if (!state.dirty) { proceedFn(); return; }
    pendingUnsavedProceed = proceedFn;
    render();
  }
  function resolveUnsavedDialog(action) {
    const proceed = pendingUnsavedProceed;
    pendingUnsavedProceed = null;
    if (!proceed) return;
    if (action === "save") { saveWithFlash(); proceed(); }
    else if (action === "discard") proceed();
    else render();
  }

  // What belongs to the rollcage that was open, not to the next one: a
  // video walk-around in progress, opened cards and photos, AI picks -- and
  // the part shown goes back to the first one.
  function resetRollcageUi() {
    resetVideoWalkaround();
    videoOverviewEdit = null;
    pictureCardsOpen.clear();
    state.expandedIds = {};
    state.aiAnalysis = { accepted: {} };
    state.mediaViewer = null;
    // (From Part 9 -- another cage loaded to test: back to Part 9 with it.)
    state.activeTab = state.activeTab === LOAD_TEST_PHASE && LOAD_TEST_ON ? LOAD_TEST_PHASE : PHASE_ORDER[0];
  }

  function startNew() {
    resetRollcageUi();
    state.sessionId = uid();
    // Checked against the FIA's own Article 253 to start with, where it's offered.
    state.vehicle = { name: "", org: knownOrg("fia"), logbookDate: "" };
    state.pathId = "new_construction";
    state.answers = {};
    state.pictures = [];
    state.homologationPhotos = [];
    state.paperLogbookPhotos = [];
    state.vehiclePhotos = { front: null, rear: null };
    state.events = [];
    state.expandedEvents = {};
    state.damageSelectMode = null;
    state.damageViewEventId = null;
    state.pictureSelectMode = null;
    state.dirty = false;
    render();
  }

  function loadSession(id) {
    const all = loadAll();
    const s = all[id];
    if (!s) return;
    resetRollcageUi();
    state.sessionId = s.sessionId;
    state.vehicle = Object.assign({}, s.vehicle, { org: knownOrg(s.vehicle && s.vehicle.org) });
    // Older saves could have pathId: null (from the now-removed "Existing
    // logbook, no date entered yet" bootstrap state) -- fall back to the
    // only path this app checks against now rather than leaving it null.
    state.pathId = s.pathId || "new_construction";
    state.answers = s.answers || {};
    // A picture's `elements` array used to hold bare elementId strings
    // (before tags carried their own value) -- normalize any such leftover
    // entries from an earlier save rather than crashing on `.elementId`.
    state.pictures = (s.pictures || []).map((p) => ({
      ...p,
      elements: (p.elements || []).map((t) => (typeof t === "string" ? { elementId: t, value: null } : t)),
    }));
    state.homologationPhotos = s.homologationPhotos || [];
    state.paperLogbookPhotos = s.paperLogbookPhotos || [];
    state.vehiclePhotos = s.vehiclePhotos || { front: null, rear: null };
    state.events = s.events || [];
    state.expandedEvents = {};
    state.damageSelectMode = null;
    state.damageViewEventId = null;
    state.pictureSelectMode = null;
    normalizeUnavailableChoices();
    state.dirty = false;
    render();
  }

  // ---- Picture storage (IndexedDB) ------------------------------------
  // Up to 20 full photos per inspection won't fit in localStorage's ~5-10MB
  // quota alongside everything else in STORAGE_KEY, so picture bytes (the
  // original photo + the captured 3D-model selection screenshot) live in
  // IndexedDB instead -- same fix, same shape, as the sibling PassTech
  // project's garage.ts (one keyless store, single blob per key, writes
  // chained onto a promise queue so they land in call order). Only
  // lightweight metadata (id/tagged elements/AI suggestions) lives in
  // state.pictures / localStorage -- see saveCurrent/loadSession above.
  const PICTURE_DB_NAME = "rollcage-app";
  const PICTURE_DB_VERSION = 1;
  const PICTURE_STORE_NAME = "pictures";

  function picUid() {
    return "pic_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function openPictureDb() {
    return new Promise((resolve, reject) => {
      const req = window.indexedDB.open(PICTURE_DB_NAME, PICTURE_DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(PICTURE_STORE_NAME)) req.result.createObjectStore(PICTURE_STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  // Every picture DB operation (reads included) chains onto this single
  // queue, not just writes -- a get() issued right after a put() (e.g.
  // loadPictureImage firing immediately after a fresh upload) would
  // otherwise race the put's own async open+transaction and can read the
  // record before it exists, permanently caching "not found" since nothing
  // else ever retries. Queuing reads too guarantees every operation sees
  // the effect of everything called before it, in call order.
  let pictureDbQueue = Promise.resolve();
  function queuePictureDbOp(fn) {
    const outcome = pictureDbQueue.then(fn);
    pictureDbQueue = outcome.then(() => undefined, () => undefined);
    return outcome;
  }

  function getPictureRecord(id) {
    return queuePictureDbOp(() =>
      openPictureDb().then(
        (db) =>
          new Promise((resolve, reject) => {
            const tx = db.transaction(PICTURE_STORE_NAME, "readonly");
            const req = tx.objectStore(PICTURE_STORE_NAME).get(id);
            req.onsuccess = () => { resolve(req.result || null); db.close(); };
            req.onerror = () => { reject(req.error); db.close(); };
          })
      )
    );
  }

  function putPictureRecord(id, record) {
    return queuePictureDbOp(() =>
      openPictureDb().then(
        (db) =>
          new Promise((resolve, reject) => {
            const tx = db.transaction(PICTURE_STORE_NAME, "readwrite");
            tx.objectStore(PICTURE_STORE_NAME).put(record, id);
            tx.oncomplete = () => { resolve(); db.close(); };
            tx.onerror = () => { reject(tx.error); db.close(); };
          })
      )
    );
  }

  // Not itself queued -- getPictureRecord/putPictureRecord already are, and
  // each queued op only starts once the previous one's whole promise chain
  // (including this function's own two sequential ops) has settled, so the
  // get-then-put here can never interleave with some other operation.
  function patchPictureRecord(id, patch) {
    return getPictureRecord(id).then((rec) => putPictureRecord(id, Object.assign({}, rec, patch)));
  }

  function deletePictureRecord(id) {
    return queuePictureDbOp(() =>
      openPictureDb().then(
        (db) =>
          new Promise((resolve, reject) => {
            const tx = db.transaction(PICTURE_STORE_NAME, "readwrite");
            tx.objectStore(PICTURE_STORE_NAME).delete(id);
            tx.oncomplete = () => { resolve(); db.close(); };
            tx.onerror = () => { reject(tx.error); db.close(); };
          })
      )
    );
  }

  // UI-only caches, never persisted: pictureImageCache holds whatever
  // getPictureRecord() last resolved for a picture id (populated lazily as
  // cards render, see loadPictureImage in renderPictures); pictureUiState
  // holds each picture's own AI-analysis loading/error status;
  // pictureTriageState holds the "sorting..." flag for a photo uploaded via
  // the batch auto-sort input while its category classification is pending
  // (see triagePictureCategory).
  let pictureImageCache = {};
  let pictureUiState = {};
  // Picture cards whose (long) tagged-element list is expanded -- UI only.
  const pictureTagsOpen = new Set();
  // Picture cards opened from their photo (renderPictureCard) -- UI-only.
  const pictureCardsOpen = new Set();
  // Above this many tags a card's element list starts collapsed.
  const PICTURE_TAGS_COLLAPSE_AT = 3;
  let pictureTriageState = {};

  function getAnswer(id) {
    return derivedAnswer(id) || state.answers[id] || aliasedAnswer(id) || { value: "", note: "", photos: [], extra: {} };
  }
  function storedAnswer(id) {
    return state.answers[id] || aliasedAnswer(id) || { value: "", note: "", photos: [], extra: {} };
  }
  // An answer kept under the id an item used to have: a gusset's "Complete
  // weld" was gusset_dimensions' own column before it moved to its own
  // gusset_welds table (Part 5; the dimensions stayed with the other
  // measurements). Files, templates and logbooks saved before still say
  // gusset_dimensions__<row>__weld; answering the item again saves it
  // under its new id (setAnswer).
  function answerAlias(id) {
    const m = /^gusset_welds__(.+)__weld$/.exec(id);
    if (m) return "gusset_dimensions__" + m[1] + "__weld";
    // 253-9's gap between the bend bars, once its own card.
    const g = /^door_9_w__(left|right)__gap$/.exec(id);
    return g ? "door_9_2bar_gap__" + g[1] + "__gap" : null;
  }
  function aliasedAnswer(id) {
    const old = answerAlias(id);
    return old ? state.answers[old] || null : null;
  }
  // A grandfathered rule item the design checklist already answers (its
  // rules-data.js derive): that answer, with derivedFrom listing the design
  // items it was read from -- shown read-only (renderDerivedCard). null
  // when there's nothing to derive it from yet.
  function derivedAnswer(id) {
    const gf = state.vehicle && state.vehicle.logbookPath === "grandfathered" ? grandfatheredPath() : null;
    if (!gf) return null;
    const helpers = { mainHoopTopCornerSupported, allWeldsComplete, meetsCurrentRules, tubingMeetsCurrentRules, currentRulesPass, toInches };
    // A tubing sub-spec's pick ("<item>__tubing_<n>"): its item's deriveTubing.
    const sub = /^(.+)__tubing_(\d+)$/.exec(id);
    if (sub) {
      const owner = gf.elements.find((e) => e.id === sub[1]);
      const t = owner && owner.deriveTubing && owner.deriveTubing(storedAnswer, helpers, +sub[2]);
      return t && t.value != null ? { value: t.value, note: "", photos: [], extra: {}, derivedFrom: t.from || [] } : null;
    }
    const elm = gf.elements.find((e) => e.id === id);
    if (!elm || !elm.derive) return null;
    const d = elm.derive(storedAnswer, helpers);
    return d && d.value != null ? { value: d.value, note: "", photos: [], extra: {}, derivedFrom: d.from || [], derivedNote: d.note || "" } : null;
  }
  // Whether the design checklist says the cage is fully welded: every
  // "Complete weld" row answered, and every mounting foot welded. true
  // when all are yes / welded, false as soon as one is no / bolted, null
  // while some are still unanswered. { value, from } -- from: the items read.
  function allWeldsComplete(getAnswer) {
    const rules = RULES[state.vehicle.org];
    const path = rules && rules.paths.new_construction;
    if (!path) return null;
    const values = [], from = [];
    path.elements.forEach((elm) => {
      if (elm.evaluationType !== "table" || !elementVisible(elm)) return;
      const weld = (elm.columns || []).some((c) => c.key === "weld");
      const mount = elm.id === "mounting_feet_design";
      if (!weld && !mount) return;
      from.push(elm.id);
      resolveRows(elm).forEach((row) => {
        if ((row.notApplicableColumns || []).includes("weld")) return;
        if (weld) values.push(getAnswer(elm.id + "__" + row.id + "__weld").value);
        if (mount) {
          const t = getAnswer(elm.id + "__" + row.id + "__mount_type").value;
          values.push(t === "welded" ? "yes" : t === "bolted" ? "no" : "");
        }
      });
    });
    if (!values.length) return null;
    if (values.includes("no")) return { value: false, from };
    return values.every((v) => v === "yes") ? { value: true, from } : null;
  }
  // The body's current (new construction) rules, judged as such even while
  // its grandfathered path is the one picked (complianceJudged then only
  // judges the grandfathered items).
  let judgeCurrentRules = false;
  function withCurrentRules(fn) {
    const rules = RULES[state.vehicle.org];
    const path = rules && rules.paths.new_construction;
    if (!path) return null;
    const was = judgeCurrentRules;
    judgeCurrentRules = true;
    try { return fn(path); } finally { judgeCurrentRules = was; }
  }
  // Whether the cage meets the current rules: true once their verdict is
  // a pass, null otherwise.
  function meetsCurrentRules() {
    return withCurrentRules((path) => (computeResults(path).verdict.level === "pass"
      ? { value: true, from: [], note: "it meets the current " + (path.label || "new construction") + " rules" } : null));
  }
  // Whether the current rules' items picked by match(elm) are all green:
  // true when every one passes, false as soon as one fails, null while
  // some are unanswered. { value, from }.
  function currentRulesPass(match, getAnswer) {
    return withCurrentRules((path) => {
      const statuses = [], from = [];
      path.elements.filter((elm) => elementVisible(elm) && match(elm)).forEach((elm) => {
        const s = elementStatus(elm, getAnswer(elm.id));
        if (s !== "neutral") { statuses.push(s); from.push(elm.id); }
      });
      if (!statuses.length) return null;
      if (statuses.includes("fail")) return { value: false, from };
      return statuses.every((s) => s === "pass") ? { value: true, from } : null;
    });
  }
  // Whether the tubing entered meets the current tubing table (the new
  // construction tubing items, and any bar's own tubing sub-spec).
  function tubingMeetsCurrentRules(getAnswer) {
    return withCurrentRules((path) => {
      const statuses = [], from = [];
      path.elements.filter(elementVisible).forEach((elm) => {
        if (/^tubing3/.test(elm.evaluationType)) { statuses.push(elementStatus(elm, getAnswer(elm.id))); from.push(elm.id); }
        (elm.tubing || []).forEach((sub, idx) => { statuses.push(tubingStatus(sub, getAnswer(elm.id + "__tubing_" + idx))); if (!from.includes(elm.id)) from.push(elm.id); });
      });
      if (!statuses.length) return null;
      if (statuses.includes("fail")) return { value: false, from };
      return statuses.every((s) => s === "pass") ? { value: true, from } : null;
    });
  }
  // Some rule names/descriptions follow the current answers (see
  // rules-data.js's useAnswers).
  if (window.RULES_DATA && window.RULES_DATA.useAnswers) window.RULES_DATA.useAnswers(getAnswer);
  // ...and the class picked (CTTC: roll cage A or B).
  if (window.RULES_DATA && window.RULES_DATA.useVehicle) window.RULES_DATA.useVehicle(() => state.vehicle);

  function setAnswer(id, patch) {
    // 253-9's W (front lateral to main rollbar), entered with the bend
    // positions, is the bend gusset's W too: copied there while that one is
    // blank or still holds the previous copy.
    const wSide = /^door_9_w__(left|right)__w$/.exec(id);
    if (wSide) {
      const gid = "door_9_bend_gusset__door_bend_" + wSide[1] + "__w";
      const before = JSON.stringify(getAnswer(id).value || ""), there = getAnswer(gid).value;
      if (!there || !there.value || JSON.stringify(there) === before) state.answers[gid] = Object.assign({}, getAnswer(gid), { value: patch.value });
    }
    state.answers[id] = Object.assign({}, getAnswer(id), patch);
    door9FillThird(id);
    if (answerAlias(id)) delete state.answers[answerAlias(id)];
    // No backstays: the (now hidden) backstay diagonal question goes too,
    // so its tables and 3D bars don't linger from a stale answer.
    if (id === "backstays" && state.answers[id].value === "no") delete state.answers.backstay_diagonals;
    failingGussetCache = null;
    normalizeUnavailableChoices();
    markDirty();
    render();
  }

  // 253-9 with 1 bend per bar: W = the front distance + the rear one, so
  // with 2 of the 3 entered the third is filled in (marked extra.auto, and
  // kept up to date -- an entered value is never overwritten).
  function door9FillThird(changedId) {
    const m = /^door_9_(?:w__(left|right)__w|2bar_dims__(left|right)_(upper|lower)__(front|rear))$/.exec(changedId);
    if (!m) return;
    const side = m[1] || m[2];
    if (door9Bends(getAnswer("door_bars_" + side).value) !== "1") return;
    const wId = "door_9_w__" + side + "__w";
    const mm = (id) => { const v = getAnswer(id).value; return v && v.value !== "" && v.value != null ? toMM({ val: v.value, unit: v.unit || "mm" }) : null; };
    const auto = (id) => !!(getAnswer(id).extra || {}).auto;
    const fill = (id, value) => { state.answers[id] = Object.assign({}, getAnswer(id), { value: { value: String(Math.round(value)), unit: "mm" }, extra: Object.assign({}, getAnswer(id).extra || {}, { auto: true }) }); };
    // An entered value isn't automatic any more.
    if (state.answers[changedId] && state.answers[changedId].extra && state.answers[changedId].extra.auto) {
      state.answers[changedId] = Object.assign({}, state.answers[changedId], { extra: Object.assign({}, state.answers[changedId].extra, { auto: false }) });
    }
    (m[3] ? [m[3]] : ["upper", "lower"]).forEach((which) => {
      const fId = "door_9_2bar_dims__" + side + "_" + which + "__front", rId = "door_9_2bar_dims__" + side + "_" + which + "__rear";
      const w = mm(wId), f = mm(fId), r = mm(rId);
      const given = (id, v) => v != null && !auto(id);
      if (given(wId, w) && given(fId, f) && (r == null || auto(rId))) fill(rId, w - f);
      else if (given(wId, w) && given(rId, r) && (f == null || auto(fId))) fill(fId, w - r);
      else if (given(fId, f) && given(rId, r) && (w == null || auto(wId))) fill(wId, f + r);
    });
  }

  // Removes an answer entirely -- back to never answered, not an empty
  // answer (see the safety score's cellAnswered).
  function clearAnswer(id) {
    delete state.answers[id];
    if (answerAlias(id)) delete state.answers[answerAlias(id)];
    failingGussetCache = null;
    markDirty();
    render();
  }

  // A choice option can declare unavailableIf(getAnswer) -> reason|null
  // (e.g. 253-15's 2-bar build with no door bar crossing it). Such an
  // option is disabled in the form and skipped when cycling from the 3D
  // model; an answer that BECOMES unavailable because of a later change
  // elsewhere switches to the option's fallbackId (or clears).
  function optionUnavailableReason(opt) {
    return opt && typeof opt.unavailableIf === "function" ? opt.unavailableIf(getAnswer) : null;
  }
  // Answers a design settles by itself: 253-1/253-2/253-3 and a half
  // rollcage have their 2 backstays (only asked for "Other design").
  // 253-1/253-2/253-3 and a half rollcage have 2 backstays by definition:
  // "backstays" is then hidden but answered "yes".
  function backstaysImplied() {
    const layout = state && state.answers && state.answers.main_structure_layout && state.answers.main_structure_layout.value;
    return ["253-1", "253-2", "253-3", "halo", "half-rollcage"].includes(layout);
  }
  function impliedAnswer(elementId) { return elementId === "backstays" && backstaysImplied(); }
  function syncImpliedAnswers() {
    if (!state || !state.answers) return;
    if (backstaysImplied() && getAnswer("backstays").value !== "yes") {
      state.answers.backstays = Object.assign({}, getAnswer("backstays"), { value: "yes" });
    }
  }
  function normalizeUnavailableChoices() {
    syncImpliedAnswers();
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    if (!path) return;
    path.elements.forEach((elm) => {
      if (elm.evaluationType !== "choice" || !elm.options) return;
      const current = state.answers[elm.id] && state.answers[elm.id].value;
      const opt = current && elm.options.find((o) => o.id === current);
      if (opt && optionUnavailableReason(opt)) state.answers[elm.id] = Object.assign({}, getAnswer(elm.id), { value: opt.fallbackId || "" });
    });
  }

  // ---- Scoring -------------------------------------------------------

  function compareOk(v, compare) {
    if (!compare) return true;
    switch (compare.op) {
      case "lt": return v < compare.value;
      case "lte": return v <= compare.value;
      case "gt": return v > compare.value;
      case "gte": return v >= compare.value;
      case "between": return v >= compare.min && v <= compare.max;
      default: return true;
    }
  }

  // Status for one entry of elm.extraFields -- "numeric" (default) compares
  // against f.compare like the standalone numeric type; "boolean" is a
  // plain yes/no. Each field can carry its own `requirement` (e.g. a
  // "recommended" field merged onto an otherwise "required" card); falls
  // back to the parent element's requirement if not given.
  // Whether one elm.extraFields entry applies given the parent element's
  // own current answer.value (e.g. a "Sill bar" sub-field merged onto a
  // door-bar-design choice, only relevant for some of that choice's
  // options).
  // An element's diagram: a DIAGRAMS key, or a function of getAnswer giving
  // one or more keys (e.g. 253-9's bend gusset: the 1-bend and/or 2-bend
  // drawing, by what each side uses).
  function elementDiagramHtml(elm) {
    if (!elm.diagram || !window.DIAGRAMS) return "";
    const keys = [].concat(typeof elm.diagram === "function" ? elm.diagram(getAnswer) : elm.diagram);
    return keys.filter((k) => k && window.DIAGRAMS[k]).map((k) => window.DIAGRAMS[k]).join("");
  }
  function extraFieldApplies(f, parentValue) {
    if (!f.showIf) return true;
    if (f.showIf.equals !== undefined) return parentValue === f.showIf.equals;
    if (f.showIf.in) return f.showIf.in.includes(parentValue);
    return true;
  }

  function extraFieldStatus(f, raw, parentRequirement) {
    const requirement = f.requirement || parentRequirement;
    if (f.type === "choice") {
      if (raw === "" || raw == null) return requirement === "recommended" ? "neutral" : "warn";
      const opt = (f.options || []).find((o) => o.id === raw);
      return opt && opt.outcome === "fail" ? "fail" : "pass";
    }
    if (f.type === "boolean") {
      if (raw !== "yes" && raw !== "no") return requirement === "recommended" ? "neutral" : "warn";
      // A recommended part answered "no" is a full answer (the door bars'
      // sill bar: its safety risk shows with the design, and in Part 8).
      if (raw === "no") return requirement === "recommended" ? "pass" : "fail";
      return "pass";
    }
    if (raw === "" || raw == null) return requirement === "recommended" ? "neutral" : "warn";
    const v = parseFloat(raw);
    if (isNaN(v)) return "warn";
    return compareOk(v, f.compare) ? "pass" : requirement === "recommended" ? "warn" : "fail";
  }

  // Whether the checklist's own card/cell colors judge compliance with the
  // selected sanctioning body's rulebook. With no sanctioning body, or one
  // whose rules come from PassTech (checked in Part 6 instead), a rule
  // "fail" just reads as answered -- only safety problems (an unsafe design
  // with an explanation, a failing gusset) still show red.
  // On a full-checklist body's grandfathered path, only that path's own
  // questions (answered in Part 6) are judged -- the design checklist
  // isn't held to the new-construction rules. elm omitted: a design
  // checklist item (e.g. tubing).
  // The logbook app's existing logbook: already issued (on paper), so
  // there are no rules to check -- its paper pages and past events are
  // recorded instead. (A logbook saved before as "grandfathered" was one.)
  function isExistingLogbook() {
    return !!CFG.logbook && (state.vehicle.logbookPath === "existing" || state.vehicle.logbookPath === "grandfathered");
  }
  function complianceJudged(elm) {
    const rules = RULES[state.vehicle.org];
    if (!rules || rules.agnostic || isExistingLogbook()) return false;
    if (judgeCurrentRules) return true;
    const gf = grandfatheredPath();
    return gf ? !!elm && gf.elements.includes(elm) : true;
  }
  // The rules Part 6 checks against for a full-checklist body: its
  // grandfathered (existing logbook) path when picked there, otherwise
  // new construction.
  function grandfatheredPath() {
    const rules = RULES[state.vehicle.org];
    return rules && !rules.agnostic && !CFG.logbook && state.vehicle.logbookPath === "grandfathered" && rules.paths.grandfathered ? rules.paths.grandfathered : null;
  }
  function compliancePath(path) { return grandfatheredPath() || path; }
  // A body with dated editions (FIA 253): which text and year to judge by --
  // { edition, year, carYear, picked } -- or null for one without. The car's
  // year is Part 1's homologation year (or the year its technical passport
  // was first issued); "By the car's homologation year" (the default) picks
  // the edition from it, as the FIA text itself does. Without a year it
  // falls back to the 2020 text, judged at that edition's last year.
  // Where each sanctioning body's rulebook is (checked 2026-11-12): { label, url }. FIA 253 by
  // edition; a body whose current file moves every year links its rules page instead.
  const FIA_RULEBOOKS = {
    current: { label: "FIA Appendix J Article 253 (2026)", url: "https://api.fia.com/system/files/documents/253_2026_wmsc_2026.06.23_pj-mr.pdf" },
    "2020": { label: "FIA Appendix J 2020, Article 253-8", url: "https://www.fia.com/sites/default/files/253_2020_chap_8_wmsc_2020.10.09.pdf" },
    "2016": { label: "FIA Appendix J 2016, Article 253-8", url: "https://motorsport.ch/dokumente/dateien/Dateien-bis-2024/253_8_2016.pdf" },
    "1994": { label: "FIA Historic Database: period Appendix J (1994-2001)", url: "https://historicdb.fia.com/regulations/period-appendix-j" },
    "1990": { label: "FIA Historic Database: period Appendix J (1990-1993)", url: "https://historicdb.fia.com/regulations/period-appendix-j" },
  };
  const RULEBOOKS = {
    nasa: { label: "NASA Rally Sport rules (GRR Section 3, Appendix B)", url: "https://nasarallysport.com/main/rules" },
    ara: { label: "ARA rules and bulletins (Rally Technical Rules)", url: "https://www.americanrallyassociation.org/rulesandbulletins" },
    cars: { label: "CARS 2026 Rule Book (Technical Rules, Section 12)", url: "https://carsrally.ca/wp-content/uploads/2015/09/CARS-2026-02-En-Rule-Book.pdf" },
    ffsa: { label: "FFSA sporting regulations (Article 253)", url: "https://www.ffsa.org/reglements/sportif" },
    sccnh: { label: "2027 Climb to the Clouds Competition Classes & Safety Rules, Annex A: Roll cages", url: null },
    omae: { label: "OMAE Technical regulations of safety systems (J 253) 2026", url: "https://www.omae-epa.gr/images/documents/2026/" + encodeURIComponent("ΤΚ Ασφάλειας (J 253) 2026") + ".pdf" },
  };
  function rulebookLink(org) {
    const pt = RULES[org] && RULES[org].passTech;
    if (pt) {
      const rule = passTechRuleFor(pt), c = (rule && rule.citation) || {};
      const label = [c.title, c.version, c.section].filter(Boolean).join(", ");
      return label ? { label, url: c.url || null, note: rule.confidence && rule.confidence !== "high" ? " (" + rule.confidence + " confidence)" : "" } : null;
    }
    if (org === "fia") { const ctx = fiaRuleContext(); return FIA_RULEBOOKS[ctx ? ctx.edition : "current"] || FIA_RULEBOOKS.current; }
    return RULEBOOKS[org] || RULEBOOKS[String(org).split("-")[0]] || null;
  }
  function fiaRuleContext() {
    const rules = RULES[state.vehicle.org];
    if (!rules || (!rules.editions && !rules.datedRules)) return null;
    const n = parseInt(getAnswer("vehicle_homologation_year").value, 10);
    const carYear = n >= 1900 && n <= 2100 ? n : null;
    // The body's own choice of text (FFSA: by the technical passport year).
    if (rules.contextFor) return Object.assign({ carYear, picked: null, label: "", vehicle: state.vehicle }, rules.contextFor(carYear, state.vehicle));
    // One text with dates of its own (OMAE): without a year, the newest rules.
    if (!rules.editions) return { edition: "national", year: carYear != null ? carYear : 9999, carYear, picked: null, label: "", vehicle: state.vehicle, discipline: rules.discipline || "" };
    const picked = rules.editions.some((e) => e.id === state.vehicle.fiaEdition) ? state.vehicle.fiaEdition : "auto";
    // (A period text is only ever picked by hand.)
    const autoEditions = rules.editions.filter((e) => e.auto !== false);
    const edition = picked !== "auto" ? picked
      : carYear == null ? "2020" : (autoEditions.find((e) => carYear >= e.from) || autoEditions[autoEditions.length - 1]).id;
    const ed = rules.editions.find((e) => e.id === edition);
    // The edition the car's year alone gives (shown with "By the car's
    // homologation year").
    const byYear = carYear == null ? null : (autoEditions.find((e) => carYear >= e.from) || autoEditions[autoEditions.length - 1]);
    return { edition, year: carYear != null ? carYear : ed.lastYear, carYear, picked, label: ed.label, yearLabel: byYear ? byYear.label : null, vehicle: state.vehicle };
  }
  // An element's dated rule (rules-data.js byDate) for this answer:
  // { status, note } overriding the answer's own outcome, or null.
  // The Frog Safety score's safety limits are judged without them (a
  // period text not asking for something doesn't make it safe).
  let ignoreDateRules = false;
  function dateRuleResult(el, value) {
    if (ignoreDateRules || !el || !el.byDate || !value) return null;
    const ctx = fiaRuleContext();
    return ctx ? el.byDate(value, ctx, getAnswer) : null;
  }
  // Falls back to no sanctioning body for a saved/imported org this build
  // doesn't know (or none at all).
  function knownOrg(org) { return org && RULES[org] && orgOffered(org) ? org : "none"; }
  // Which sanctioning bodies this app offers (CFG.orgs), in its order.
  function orgOffered(key) { return CFG.orgs ? CFG.orgs.includes(key) : !RULES[key].docOnly; }
  function offeredOrgKeys() {
    return CFG.orgs ? CFG.orgs.filter((k) => RULES[k]) : Object.keys(RULES).filter(orgOffered);
  }

  function elementStatus(el, answer) {
    const status = elementStatusByRules(el, answer);
    if (status !== "fail" || complianceJudged(el)) return status;
    // A safety limit (a physical requirement like the backstay angle or the
    // cage staying within the suspension points) is red whatever the
    // rulebook -- see isSafetyLimit.
    if (isSafetyLimit(el) || failsSafetyLimit(el)) return "fail";
    return unsafeExplanationFor(el.id, null, answer && answer.value, el.id) ? "fail" : "pass";
  }
  function elementStatusByRules(el, answer) {
    // returns one of: pass, fail, warn (unsure/incomplete), neutral (not applicable / informational-only)
    if (el.requirement === "informational") {
      return "neutral";
    }
    if (el.extraFields) {
      const core = Object.assign({}, el);
      delete core.extraFields;
      let worst = elementStatus(core, answer);
      const extra = answer.extra || {};
      el.extraFields.forEach((f) => {
        if (!extraFieldApplies(f, answer.value)) return;
        const s = extraFieldStatus(f, extra[f.key], el.requirement);
        if (s === "fail") worst = "fail";
        else if (s === "warn" && worst !== "fail") worst = "warn";
        else if (s === "neutral" && worst === "pass") worst = "neutral";
      });
      return worst;
    }
    if (el.evaluationType === "choice") {
      // An element whose unanswered design is a real answer (backstay
      // diagonals with backstays: none) is judged as that answer.
      const ua = el.unansweredAs;
      const value = answer.value || (ua && getAnswer(ua.when.id).value === ua.when.equals ? ua.value : "");
      if (!value) return el.requirement === "recommended" ? "neutral" : "warn";
      const opt = el.options.find((o) => o.id === value);
      if (!opt) return "warn";
      // A dated rule (FIA 253's editions) can pass or fail it instead.
      const dated = dateRuleResult(el, value);
      if (dated && dated.status === "pass") return "pass";
      if (dated && dated.status === "warn") return "warn";
      if (dated && dated.status === "fail") return el.requirement === "recommended" ? "warn" : "fail";
      if (opt.outcome === "exempt") return "pass";
      if (opt.outcome === "fail") {
        // Same recommendedIf gate as a boolean (see below): a purely
        // optional bar's "None present" is a normal answer, not an advisory.
        if (el.recommendedIf && !el.recommendedIf(getAnswer)) return "neutral";
        return el.requirement === "recommended" ? "warn" : "fail";
      }
      return "pass";
    }
    if (el.evaluationType === "tubing3solo") {
      return tubing3Status(el, answer);
    }
    if (el.evaluationType === "plateSolo") {
      return plateSoloStatus(answer);
    }
    if (el.evaluationType === "gussetSolo") {
      return gussetSoloStatus(answer);
    }
    if (el.evaluationType === "numeric" && el.fields) {
      const values = answer.value || {};
      let worst = "pass";
      el.fields.forEach((f) => {
        const raw = values[f.key];
        let s;
        // (An optional field -- f.optional -- counts only once answered.)
        if ((raw === "" || raw == null) && f.optional) return;
        if (raw === "" || raw == null) s = el.requirement === "recommended" ? "neutral" : "warn";
        else {
          const v = parseFloat(raw);
          if (isNaN(v)) s = "warn";
          else s = compareOk(v, f.compare) ? "pass" : el.requirement === "recommended" ? "warn" : "fail";
        }
        if (s === "fail") worst = "fail";
        else if (s === "warn" && worst !== "fail") worst = "warn";
        else if (s === "neutral" && worst === "pass") worst = "neutral";
      });
      return worst;
    }
    if (el.evaluationType === "numeric") {
      if (answer.value === "" || answer.value == null) return el.requirement === "recommended" ? "neutral" : "warn";
      const v = parseFloat(answer.value);
      if (isNaN(v)) return "warn";
      if (!compareOk(v, el.compare)) return el.requirement === "recommended" ? "warn" : "fail";
      return "pass";
    }
    if (el.evaluationType === "table") {
      return tableElementStatus(el);
    }
    // boolean / attestation share yes/no/unsure
    if (answer.value === "yes") return "pass";
    // A dated rule (FIA's period texts) can pass a "no".
    const datedNo = answer.value === "no" ? dateRuleResult(el, "no") : null;
    if (datedNo && datedNo.status === "pass") return "pass";
    // A "recommended" boolean can declare recommendedIf(getAnswer) to gate
    // whether it's actually worth recommending right now (e.g.
    // anti_intrusion_present is only a real recommendation on a pre-2002
    // car; lower_main_hoop_bar_present never is) -- when it says no, "No"/
    // "unsure"/blank are all just normal answers here, not something to
    // flag in the Logbook's advisory list.
    if (el.recommendedIf && !el.recommendedIf(getAnswer)) return "neutral";
    if (answer.value === "no") return el.requirement === "recommended" ? "warn" : "fail";
    if (answer.value === "unsure") return "warn";
    return el.requirement === "recommended" ? "neutral" : "warn";
  }

  // ---- Tubing (material / diameter / thickness) -----------------------
  // Diameter/thickness are entered via a dropdown of common preset sizes
  // (mixed inch and mm, since FIA-homologated T45 cages are metric) plus an
  // "Other" option that reveals a free numeric entry + unit picker, for
  // anything bigger or smaller than the expected set. Everything is
  // compared in inches internally regardless of which unit was entered.
  const DIAMETER_PRESETS = [
    { val: 1.5, unit: "in" }, { val: 1.75, unit: "in" }, { val: 2.0, unit: "in" },
    { val: 38, unit: "mm" }, { val: 40, unit: "mm" }, { val: 45, unit: "mm" }, { val: 50, unit: "mm" },
  ];
  const THICKNESS_PRESETS = [
    { val: 0.065, unit: "in" }, { val: 0.083, unit: "in" }, { val: 0.095, unit: "in" }, { val: 0.12, unit: "in" },
    { val: 2.0, unit: "mm" }, { val: 2.5, unit: "mm" }, { val: 3.0, unit: "mm" },
  ];
  // Plates (mounting feet, gussets) also come in 1/8" and 3/16" stock.
  const PLATE_THICKNESS_PRESETS = THICKNESS_PRESETS.slice(0, 4).concat(
    [{ val: 0.125, unit: "in" }, { val: 0.188, unit: "in" }],
    THICKNESS_PRESETS.slice(4)
  );
  function dimLabel(d) { return d.val + (d.unit === "mm" ? "mm" : '"'); }
  function toInches(dim) {
    if (!dim || dim.val === "" || dim.val == null) return null;
    const v = parseFloat(dim.val);
    if (isNaN(v)) return null;
    return dim.unit === "mm" ? v / 25.4 : v;
  }
  function toMM(dim) {
    // Millimetres as entered (not through inches and back: 1mm would come
    // out a hair under 1, failing a "at least 1mm").
    if (dim && dim.unit === "mm" && dim.val !== "" && dim.val != null && !isNaN(parseFloat(dim.val))) return parseFloat(dim.val);
    const inches = toInches(dim);
    return inches === null ? null : inches * 25.4;
  }
  // "D" for a gusset_dimensions row -- the biggest of the tube(s) it
  // actually joins (see gussetRowTubeRowIds in rules-data.js, handed out
  // via the element's own tubeRowIdsForRow closure), resolved to its real
  // primary/secondary diameter as entered in Part 2. Returns null when the
  // relevant tube(s) haven't been classified/sized yet, so the hint just
  // stays hidden rather than showing a bogus 0.
  function gussetRowDiameterMM(rowId) {
    if (!state.pathId || !RULES[state.vehicle.org] || !RULES[state.vehicle.org].paths[state.pathId]) return null;
    const path = RULES[state.vehicle.org].paths[state.pathId];
    const elm = path.elements.find((e) => e.id === "gusset_dimensions");
    if (!elm || !elm.tubeRowIdsForRow) return null;
    let maxMM = null;
    elm.tubeRowIdsForRow(getAnswer, rowId).forEach((tr) => {
      const spec = getAnswer("tubing_bar_classification__" + tr + "__spec").value;
      const soloId = spec === "primary" ? "primary_tubing" : spec === "secondary" ? "secondary_tubing" : null;
      if (!soloId) return;
      const mm = toMM(getAnswer(soloId).value && getAnswer(soloId).value.diameter);
      if (mm !== null && (maxMM === null || mm > maxMM)) maxMM = mm;
    });
    return maxMM;
  }
  // D for a few of Part 3's tube rows (the biggest of their diameters), and
  // what's still missing to know it: { mm, missing } -- missing is the
  // first place to fill in (a Tube specifications row not classified yet,
  // or the primary/secondary tubing size not entered), else null.
  function tubeRowsD(tubeRowIds) {
    let mm = null, missing = null;
    tubeRowIds.forEach((tr) => {
      const spec = getAnswer("tubing_bar_classification__" + tr + "__spec").value;
      const soloId = spec === "primary" ? "primary_tubing" : spec === "secondary" ? "secondary_tubing" : null;
      if (!soloId) { if (!missing) missing = { elementId: "tubing_bar_classification", rowId: tr }; return; }
      const d = toMM(getAnswer(soloId).value && getAnswer(soloId).value.diameter);
      if (d === null) { if (!missing) missing = { elementId: soloId }; return; }
      if (mm === null || d > mm) mm = d;
    });
    return { mm, missing };
  }
  // The tube rows a Part 4 row's D comes from: a gusset's (gusset
  // dimensions), or the 2 bend bars of a side (253-9's gap). Null for a row
  // with no D.
  function rowDTubeRows(elm, row) {
    if (elm.id === "gusset_dimensions" && elm.tubeRowIdsForRow) return elm.tubeRowIdsForRow(getAnswer, row.id);
    if (elm.id === "door_9_w") return ["d9bent_" + row.id + "_upper", "d9bent_" + row.id + "_lower"];
    return null;
  }
  // Under a Part 4 row's name: its D (253-9's W and gap, which shows it nowhere
  // else), or -- D not known yet -- a warning that the row can't be checked
  // until the tube size is in Part 3, with a link there.
  function rowDNote(elm, row) {
    const tubeRows = rowDTubeRows(elm, row);
    if (!tubeRows || !tubeRows.length) return null;
    const d = tubeRowsD(tubeRows);
    if (d.mm === null) {
      return el("div", { class: "row-d-note row-d-missing" }, [
        "D (the biggest tube's diameter) isn't known yet: this can't be checked until the tube size is entered in Part 3. ",
        el("a", { href: "#", onclick: (e) => { e.preventDefault(); jumpToSafetyTarget(d.missing); } }, ["Go to Part 3"]),
      ]);
    }
    if (elm.id !== "door_9_w") return null;
    return el("div", { class: "row-d-note" }, ["D = " + d.mm.toFixed(1) + " mm (" + (d.mm / 25.4).toFixed(2) + "\")"]);
  }
  // Every diameter hint in a gusset_dimensions row (length's 2D/4D, corner
  // cutout's 1.5D, hole diameter's D) shares ONE unit -- the row's own
  // "length" cell's unit selector -- rather than each column tracking its
  // own, so switching mm/in there updates every hint in the row at once.
  function gussetRowLengthUnit(elm, row) {
    const lengthCol = elm.columns.find((c) => c.key === "length");
    if (!lengthCol) return "mm";
    const v = getAnswer(tableCellId(elm, row, lengthCol)).value;
    return (v && v.unit) || "mm";
  }
  // Shared by every showDiameterHint column (see rules-data.js) -- renders
  // "<multiple>D = <value> <unit>" for each of col.diameterMultiples,
  // joined with " / " (e.g. length's [2, 4] -> "2D = x / 4D = y"; corner
  // cutout's [1.5] -> "1.5D = x"). Returns null when D isn't known yet, so
  // callers can skip appending anything.
  function renderDiameterHint(elm, col, row) {
    if (!col.showDiameterHint || !row) return null;
    const dMM = gussetRowDiameterMM(row.id);
    if (dMM === null) return null;
    const unit = gussetRowLengthUnit(elm, row);
    const perUnit = unit === "in" ? 1 / 25.4 : 1;
    const fmt = (n) => (unit === "in" ? n.toFixed(2) : n.toFixed(1));
    const text = ((row.diameterMultiples && row.diameterMultiples[col.key]) || col.diameterMultiples || [1])
      .map((m) => (m === 1 ? "D" : m + "D") + " = " + fmt(m * dMM * perUnit) + " " + unit)
      .join(" / ");
    return el("div", { class: "cell-hint" }, [text]);
  }

  // Legacy single-dropdown tubing sub-item (still used by untouched
  // grandfathered paths).
  function tubingStatus(sub, answer) {
    if (sub.requirements) return tubing3Status(sub, answer);
    if (!answer.value) return "warn";
    const opt = sub.options.find((o) => o.id === answer.value);
    if (!opt) return "warn";
    return opt.outcome === "fail" ? "fail" : "pass";
  }

  // New 3-field tubing sub-item: material + diameter + thickness, checked
  // against whichever material's minimums were matched. Material "other"
  // (a spec we don't have a rule for) is left as "warn" for the inspector
  // to judge manually via the notes field, rather than auto-failing it.
  // A tubing card's size table: its edition's (FIA 1990-1993: the smaller
  // size throughout) or its own.
  function tubingRequirements(sub) {
    // A size table of the body's own by the car's weight (CTTC).
    if (sub.requirementsFor) return sub.requirementsFor(getAnswer);
    const ctx = fiaRuleContext();
    return (ctx && sub.requirementsByEdition && sub.requirementsByEdition[ctx.edition]) || sub.requirements || [];
  }
  function tubing3Status(sub, answer) {
    const v = answer.value;
    if (!v || !v.material) return "warn";
    // No rulebook to size against here -- just needs its size entered
    // (Part 6 checks it against a PassTech body's own weight table).
    if (!complianceJudged()) return toInches(v.diameter) != null && toInches(v.thickness) != null ? "pass" : "warn";
    if (v.material === "other") return "warn";
    const req = tubingRequirements(sub).find((r) => r.material === v.material);
    if (!req) return "warn";
    if (req.manualOnly) return "warn";
    const diamIn = toInches(v.diameter);
    const thickIn = toInches(v.thickness);
    if (diamIn == null || thickIn == null) return "warn";
    // A material can have more than one acceptable (diameter, thickness)
    // floor -- e.g. NASA's CDS/DOM allows EITHER 1.75x0.095 OR 2.00x0.083 --
    // so pass if the entered size clears any one combo.
    return req.combos.some((c) => diamIn >= c.minDiameterIn && thickIn >= c.minThicknessIn) ? "pass" : "fail";
  }

  // Why an answered tubing card is still left to verify: its material isn't
  // one the rulebook's size table covers (e.g. DOM against FIA's cold drawn
  // seamless), so the inspector decides. Null when that isn't the reason.
  function tubingVerifyReason(elm, answer) {
    if (!elm || elm.evaluationType !== "tubing3solo" || !complianceJudged(elm)) return null;
    const v = answer && answer.value;
    if (!v || !v.material) return null;
    if (v.material === "other") return "a material the rulebook's size table doesn't cover -- the inspector decides";
    const req = tubingRequirements(elm).find((r) => r.material === v.material);
    if (!req) return "a material the rulebook's size table doesn't cover -- the inspector decides";
    if (req.manualOnly) {
      const seamless = tubingRequirements(elm).find((r) => !r.manualOnly);
      return (seamless ? "the rulebook asks for " + seamless.label.charAt(0).toLowerCase() + seamless.label.slice(1) + "; " : "") + req.label + " is left to the inspector";
    }
    return null;
  }
  // Mounting foot plates: material (free text, no rule tied to it) +
  // thickness only (no diameter -- a flat plate, not a tube). FIA's rule is
  // a flat 3mm minimum regardless of material.
  const PLATE_MIN_THICKNESS_IN = 3 / 25.4;
  function plateSoloStatus(answer) {
    const v = answer.value;
    if (!v || !v.thickness) return "warn";
    const thickIn = toInches(v.thickness);
    if (thickIn == null) return "warn";
    return thickIn >= PLATE_MIN_THICKNESS_IN ? "pass" : "fail";
  }
  // Gusset material/thickness: pure capture like the rest of Part 2 -- no
  // minimum enforced here (unlike mounting feet's flat 3mm FIA rule), since
  // the actual per-junction minimum varies and is judged in Part 4 instead.
  function gussetSoloStatus(answer) {
    const v = answer.value;
    return v && v.material && dimHasValue(v.thickness) ? "pass" : "warn";
  }

  // ---- Table elements (named rows x columns, e.g. weld locations, gusset
  // specs, mounting feet) -- one shared answer id per cell:
  // elm.id + "__" + row.id + "__" + col.key.
  function tableCellId(elm, row, col) { return elm.id + "__" + row.id + "__" + col.key; }
  // elm.rows is normally a static array, but some tables (e.g. the tube
  // classification table's door-bar rows) need a different row set
  // depending on another answer -- those declare rows as a function taking
  // getAnswer instead, resolved fresh on every render/status computation.
  function resolveRows(elm) { return typeof elm.rows === "function" ? elm.rows(getAnswer) : elm.rows; }
  // A row can carry its own `compare` (e.g. installation_constraints' A/B/
  // C/R1/R2 each have a different threshold), taking priority over the
  // column's -- most "number"/"length" columns only ever set compare on
  // the column since every row shares the same threshold (e.g.
  // DISTANCE_COLUMNS' ≤100mm), but this lets a single shared row-table
  // definition mix rows with different (or no) thresholds instead of
  // needing a separate column/element per threshold.
  // {op: "lteFractionOfRow", fraction, ofRow} is the one relative case
  // (installation_constraints' "E (≤0.5 H)") -- reads another row's OWN
  // current value in the same table/column rather than a fixed number.
  // Returns true/false, or null when there's nothing to judge yet (the
  // dependency it needs isn't answered), which callers treat as "warn"
  // rather than guessing pass or fail.
  // Checks between a row's own length columns (253-9 bend bars' gusset):
  // {op: "lteFractionOfColumns", fraction, columns} -- at most that
  // fraction of the columns' sum (Lc <= 0.125 L, L = Lb + Lb');
  // {op: "sumGteFractionOfColumn", columns, fraction, column} -- the
  // columns' sum at least that fraction of another column (La + Lb + Lb'
  // >= 0.3 W). null while one of them isn't entered.
  // The one-piece 253-15's side gusset (rules-data.js a_pillar_side_gusset):
  // La >= D1 (door bar), Lb >= D2 (253-15); with S > 20mm also La + Lb >=
  // 2 D1 + 2 D2 -- each judged once the sizes it needs are entered (the
  // D's from Part 3's tube sizes), else "pass" like the other gusset lengths.
  function sideGusset253_15Status(elm, row, c) {
    const mmOf = (key) => {
      const a = getAnswer(elm.id + "__" + row.id + "__" + key).value;
      return a && a.value !== "" && a.value != null ? toMM({ val: a.value, unit: a.unit || "mm" }) : null;
    };
    const la = mmOf("la"), lb = mmOf("lb"), sGap = mmOf("s");
    const own = c.which === "a" ? la : lb;
    if (own === null) return "warn";
    const d1 = tubeRowsD(c.d1Rows).mm, d2 = tubeRowsD(c.d2Rows).mm;
    const dOwn = c.which === "a" ? d1 : d2;
    if (dOwn !== null && own < dOwn) return "fail";
    if (sGap !== null && sGap > 20 && la !== null && lb !== null && d1 !== null && d2 !== null && la + lb < 2 * d1 + 2 * d2) return "fail";
    return "pass";
  }
  function rowColumnsCompare(v, compare, elm, row) {
    const mmOf = (key) => {
      const a = getAnswer(elm.id + "__" + row.id + "__" + key).value;
      return a && a.value !== "" && a.value != null ? toMM({ val: a.value, unit: a.unit || "mm" }) : null;
    };
    const vals = compare.columns.map(mmOf);
    if (vals.some((x) => x === null)) return null;
    const sum = vals.reduce((a, b) => a + b, 0);
    if (compare.op === "lteFractionOfColumns") return v <= compare.fraction * sum;
    if (compare.op === "sumGteFractionOfColumn") {
      const other = mmOf(compare.column);
      return other === null ? null : sum >= compare.fraction * other;
    }
    return null;
  }
  function resolveCompare(v, compare, elm, col) {
    if (!compare) return true;
    if (compare.op === "lteFractionOfRow") {
      if (!elm) return null;
      const otherAnswer = getAnswer(tableCellId(elm, { id: compare.ofRow }, col));
      const otherV = otherAnswer.value;
      const otherMM = col.type === "length" ? toMM({ val: otherV && otherV.value, unit: (otherV && otherV.unit) || "mm" })
        : (otherV === "" || otherV == null ? null : parseFloat(otherV));
      if (otherMM === null || otherMM === undefined || isNaN(otherMM)) return null;
      return v <= compare.fraction * otherMM;
    }
    return compareOk(v, compare);
  }
  // Some tables (currently just gusset_design, see rules-data.js's
  // gussetRowGroups) declare rowGroups(getAnswer) -- position groups where
  // only ONE of a few valid combinations needs a real value, e.g. 253-7's
  // X-crossing gusset is satisfied by EITHER the left+right pair OR the
  // upper+lower pair, not all 4 positions. True whenever rowId belongs to
  // a group whose requirement is already met by some OTHER combo, meaning
  // this particular blank cell is a legitimate "None"/not-needed rather
  // than an unanswered required field.
  function rowGroupExcusesBlank(elm, rowId) {
    return elm.rowGroups(getAnswer).some((group) => {
      if (group.rows.indexOf(rowId) === -1) return false;
      const hasValue = (id) => !!getAnswer(tableCellId(elm, { id }, elm.columns[0])).value;
      return group.anyOf.some((combo) => combo.every(hasValue));
    });
  }
  // Why a known-bad design is bad, shown in red right where it was picked
  // (a table cell or a choice card) -- optionally with a photo and/or a
  // YouTube video (its id) of what happens, each opened in-app by its own
  // link. Each entry's match(elementId, rowId, value) says where it
  // applies (rowId is null for a plain choice element; value is "" for a
  // cell explicitly answered "None"). Add new entries here as more of them
  // get written; an explanation also marks that cell red -- or yellow for
  // an entry with level: "warn" (a safety risk rather than an unsafe design;
  // a function of the entry's own match arguments when it depends on them).
  // images: [[src, caption]...] open as a gallery ("see photos"); url links
  // to the Frog Racing rollcage page's own section on it ("learn more");
  // scoreRow(row) also shows the entry under that Part 8 safety score row.
  const UNSAFE_VIDEO_A_PILLAR_SUPPORT = "UhJjsQ1gcKw";
  const FROG_ROLLCAGE_PAGE = "https://www.frogracing.us/tech/rollcage";
  const frogSection = (anchor) => FROG_ROLLCAGE_PAGE + "#" + anchor;
  const unsafePics = (name, captions) => captions.map((c, i) => ["images/unsafe/" + name + "_" + (i + 1) + ".jpg", c]);
  const SINGLE_MAIN_DIAGONALS = ["diag-left", "diag-right", "diag-horizontal", "diag-lower-half", "diag-v-center", "none"];
  const SINGLE_ROOF_BARS = ["single-center", "single-front-left", "single-front-right", "none"];
  const scoreRowShown = (row) => row.tier !== "green";
  // The junction-distance tables (a safetyLimit column) and their limit.
  function junctionLimitMM(elementId) {
    const elm = currentPathElement(elementId);
    const col = elm && elm.columns && elm.columns.find((c) => c.safetyLimit);
    return col && col.compare ? col.compare.value : null;
  }
  function currentPathElement(elementId) {
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    return path ? path.elements.find((e) => e.id === elementId) || null : null;
  }
  const UNSAFE_EXPLANATIONS = [
    {
      match: (elementId, rowId, value) => elementId === "mounting_feet_design" && value === "single_plane" && FRONT_FOOT_ROWS.has(rowId),
      scoreRow: (row) => FRONT_FOOT_ROWS.has(row.id) && getAnswer("mounting_feet_design__" + row.id + "__design").value === "single_plane",
      text: "Unsafe: a single plane plate will go through the floor",
      images: [
        ["images/unsafe_253-50_crash.jpg", "A single plane plate (253-50) pushed through the floor in a rollover -- the cage tubes ended up sticking out of the car."],
        ["images/unsafe/mounting_6.jpg", "Rollover: the cage's single plane mounting plates (circled) punched through the floor."],
        ["images/unsafe/mounting_1.jpg", "What to use instead on the front and main rollbar feet: a plate over at least 2 planes (253-53/54/55), at least 120cm² at the front and 60cm² at the rear."],
        ["images/unsafe/mounting_2.jpg", "A mounting plate spread over the floor and the sill."],
        ["images/unsafe/mounting_3.jpg", "A mounting plate spread over the floor and the sill."],
        ["images/unsafe/mounting_4.jpg", "A front rollbar foot spread over several planes."],
        ["images/unsafe/mounting_5.jpg", "A front rollbar foot spread over several planes."],
      ],
      url: frogSection("h.yjar6bf3laqb"),
    },
    {
      match: (elementId, rowId, value) => elementId === "roof_bars" && value === "253-13",
      scoreRow: (row) => row.id === "roof_bars" && getAnswer("roof_bars").value === "253-13",
      text: "Unsafe: 253-13 leaves a front roof corner unsupported -- it can collapse onto the occupants",
      images: [["images/unsafe_253-13_crash.jpg", "A 253-13 roof bar layout after a rollover: the front roof corner with no diagonal support collapsed into the cockpit. Photo © Shane Parker."]]
        .concat(unsafePics("253-13", ["", "The unsupported front roof corner came down onto the occupant.", "The cockpit after the unsupported front roof corner collapsed.", "The car after a tree hit its unsupported front roof corner.", "The car after a tree hit its unsupported front roof corner."]).slice(1)),
      video: UNSAFE_VIDEO_A_PILLAR_SUPPORT,
      url: frogSection("h.pd2pban2i55v"),
    },
    {
      match: (elementId, rowId, value) => elementId === "main_hoop_diagonals" && SINGLE_MAIN_DIAGONALS.includes(value),
      // A single corner-to-corner diagonal rates fine on its own -- its
      // penalty is the driver side support row instead (once, not on both).
      scoreRow: (row) => SINGLE_MAIN_DIAGONALS.includes(getAnswer("main_hoop_diagonals").value) && (
        (row.id === "main_hoop_diagonals" && scoreRowShown(row))
        || (row.id === "main_rollbar_driver_support" && ["diag-left", "diag-right"].includes(getAnswer("main_hoop_diagonals").value))),
      text: "Unsafe: without an X (two diagonals) the main rollbar can fold sideways in a rollover",
      images: unsafePics("main_diagonal", [
        "A main rollbar without an X diagonal after a rollover.",
        "A main rollbar without an X diagonal after a rollover.",
        "A cage with no main rollbar diagonal at all.",
      ]),
      url: frogSection("h.7wg21ua6qvka"),
    },
    {
      match: (elementId, rowId, value) => elementId === "roof_bars" && SINGLE_ROOF_BARS.includes(value),
      scoreRow: (row) => row.id === "roof_bars" && scoreRowShown(row) && SINGLE_ROOF_BARS.includes(getAnswer("roof_bars").value),
      text: "Unsafe: a single roof bar (or none) lets the roof collapse onto the occupants",
      images: unsafePics("single_roof_bar", ["", "A WRC car with a single center roof bar after its rollover: the roof collapsed.", "A WRC car with a single center roof bar after its rollover: the roof collapsed.", "That car's cage: a single center roof bar.", "That car's cage: a single center roof bar.", "", "A cage with a single center roof bar (and other weaknesses)."])
        .filter((p) => p[1]),
      url: frogSection("h.y4fplsqoe6fj"),
    },
    {
      match: (elementId, rowId, value) => elementId === "roof_bars" && value === "253-14" && !!getAnswer("backstay_diagonals").value && getAnswer("backstay_diagonals").value !== "253-22",
      scoreRow: (row) => row.id === "roof_backstay_pairing" && getAnswer("roof_bars").value === "253-14",
      text: "Unsafe: a 253-14 roof bar needs the 253-22 backstay diagonals -- without them the load goes into the main rollbar and its laterals",
      images: unsafePics("253-14_no_253-22", [
        "253-22 is compulsory when a 253-14 roof reinforcement is used.",
        "Without the 253-22 rear bars, the forces go into the main rollbar, which pulls on the laterals toward the occupants.",
        "A 253-14 roof bar without 253-22 backstay diagonals.",
      ]),
      url: frogSection("h.76mft1nas0kt"),
    },
    {
      match: (elementId, rowId, value) => elementId === "backstay_diagonals" && value === "253-22" && !!getAnswer("roof_bars").value && getAnswer("roof_bars").value !== "253-14",
      scoreRow: (row) => row.id === "roof_backstay_pairing" && getAnswer("backstay_diagonals").value === "253-22" && getAnswer("roof_bars").value !== "253-13",
      text: "Unsafe: 253-22 backstay diagonals are meant to support a 253-14 roof bar -- they don't brace this roof bar layout",
      images: unsafePics("253-14_no_253-22", ["253-22 and 253-14 are designed to be used together."]),
      url: frogSection("h.76mft1nas0kt"),
    },
    {
      // A 253-13 roof bar with no backstay diagonals, or 253-22's (see
      // ROOF_253_13_BAD_BACKSTAYS).
      match: (elementId, rowId, value) => elementId === "backstay_diagonals" && getAnswer("roof_bars").value === "253-13" && ROOF_253_13_BAD_BACKSTAYS.has(value || "none"),
      scoreRow: (row) => row.id === "roof_backstay_pairing" && getAnswer("roof_bars").value === "253-13",
      text: "Unsafe: a 253-13 roof bar already leaves a front roof corner unsupported -- without backstay diagonals bracing the main rollbar (253-22 doesn't), nothing stops the roof and main rollbar folding over",
      url: frogSection("h.76mft1nas0kt"),
    },
    {
      // The door bar card's own sill bar toggle, answered No.
      match: (elementId) => (elementId === "door_bars_left" || elementId === "door_bars_right") && (getAnswer(elementId).extra || {}).sill_bar === "no",
      text: "Safety risk: without a sill bar, a side impact can push the bottom of the cage into the cockpit",
      images: unsafePics("sill_bar", ["A side impact on a car without a sill bar.", "A side impact on a car without a sill bar."]),
      video: "pAc6lOSio9g",
      url: frogSection("h.f6taodl3og5h"),
      level: "warn",
    },
    {
      match: (elementId, rowId, value) => elementId === "a_pillar_reinforcement" && value === "none",
      scoreRow: (row) => row.id === "a_pillar_missing",
      text: "Missing 253-15: the front rollbar can fold back in a frontal or rollover impact -- it's mandatory when dimension A exceeds 200mm",
      images: unsafePics("253-15", ["", "",
        "A front rollbar without 253-15 bent back in a crash.",
        "A front rollbar without 253-15 bent back in a crash.",
        "A front rollbar without 253-15 bent back in a crash.",
      ]).filter((p) => p[1]),
      url: frogSection("h.duf7fj1ues44"),
      level: () => (parseFloat(getAnswer("a_pillar_dimension_a").value) > 200 ? "fail" : "warn"),
    },
    {
      match: (elementId, rowId, value) => (elementId === "temple_bar_present" || elementId === "windshield_reinforcement_present") && value === "none",
      scoreRow: (row) => (row.id === "temple_bar_present" || row.id === "windshield_reinforcement_present") && getAnswer(row.id).value === "none",
      text: "Safety risk: without 253-31 reinforcements the top of the front rollbar and the windscreen bar are more vulnerable to a roof or pillar strike",
      images: unsafePics("253-31", ["253-31 temple bar and windscreen bar reinforcements."]),
      video: UNSAFE_VIDEO_A_PILLAR_SUPPORT,
      url: frogSection("h.fcgcctcggzxx"),
      level: "warn",
    },
    {
      // A junction-distance cell over its limit (100mm).
      match: (elementId, rowId, value) => {
        if (!rowId || !value || typeof value !== "object" || value.value === "" || value.value == null) return false;
        const limit = junctionLimitMM(elementId);
        const mm = limit == null ? null : toMM({ val: value.value, unit: value.unit || "mm" });
        return mm != null && !isNaN(mm) && Math.abs(mm) > limit; // (negative: off it the other way)
      },
      scoreRow: (row) => row.target && row.target.rowId && junctionLimitMM(row.target.elementId) != null && row.id === row.target.elementId + "__" + row.target.rowId,
      text: "Unsafe: a bar joining too far from its junction bends the tube it lands on instead of passing the load through the junction",
      images: unsafePics("junction", [
        "Crash test: the loads applied to the cage.",
        "Crash test: the cage after the impact.",
        "A tube junction after a crash.",
        "A tube junction after a crash.",
        "Bars meeting at their junctions.",
      ]),
      url: frogSection("h.kfm0e78d64bs"),
    },
    {
      match: (elementId, rowId, value) => elementId === "gusset_design" && value === "" && rowId === firstUngussetedDoorRow(rowId),
      scoreRow: (row) => /^door_gussets_(left|right)$/.test(row.id) && /^Missing/.test(row.valueText),
      text: "Unsafe: a 253-9 door bar crossing without gussets can tear apart at the weld",
      image: "images/unsafe_253-9_no_gusset.jpg",
      caption: "A 253-9 door bar X crossing with no gussets: the weld at the crossing tore apart and the bars separated.",
    },
    {
      match: (elementId, rowId, value) => elementId === "gusset_design" && (rowId === "a_pillar_left" || rowId === "a_pillar_right") && value === "",
      scoreRow: (row) => (row.id === "a_pillar_left" || row.id === "a_pillar_right") && scoreRowShown(row),
      text: "Safety risk: Without a lateral to A-pillar gusset the car is much more vulnerable to A-pillar strikes",
      video: UNSAFE_VIDEO_A_PILLAR_SUPPORT,
      level: "warn", // a risk to flag, not a known-unsafe design -- shown yellow, not red
    },
  ];
  // For a door side whose 253-9 crossing has no complete gusset pair
  // (front+rear or upper+lower), the first of its gusset rows explicitly
  // answered "None" -- where that side's explanation goes, once rather
  // than on every empty row. null for a non-door row or a gusseted side.
  function firstUngussetedDoorRow(rowId) {
    const m = /^door_(front|rear|upper|lower)_(left|right)$/.exec(rowId || "");
    if (!m) return null;
    const side = m[2];
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    const gussetElm = path && path.elements.find((e) => e.id === "gusset_design");
    if (!gussetElm) return null;
    const present = new Set(resolveRows(gussetElm).map((r) => r.id));
    const key = (pos) => "gusset_design__door_" + pos + "_" + side + "__design";
    const has = (pos) => present.has("door_" + pos + "_" + side) && !!getAnswer(key(pos)).value;
    if ((has("front") && has("rear")) || (has("upper") && has("lower"))) return null;
    const first = ["front", "rear", "upper", "lower"].find((pos) => present.has("door_" + pos + "_" + side)
      && !getAnswer(key(pos)).value && Object.prototype.hasOwnProperty.call(state.answers, key(pos)));
    return first ? "door_" + first + "_" + side : null;
  }
  // answerKey: the answer's own id -- an empty value only counts as an
  // explicit "None" when that answer entry exists (see cellAnswered).
  function unsafeExplanationFor(elementId, rowId, value, answerKey) {
    if (!value && !(answerKey && Object.prototype.hasOwnProperty.call(state.answers, answerKey))) return null;
    return UNSAFE_EXPLANATIONS.find((x) => x.match(elementId, rowId, value || "")) || null;
  }
  function unsafeLevel(x) { return typeof x.level === "function" ? x.level() : x.level; }
  // The explanation shown under a Part 8 safety score row, if any.
  function unsafeExplanationForScoreRow(row) {
    return UNSAFE_EXPLANATIONS.find((x) => x.scoreRow && x.scoreRow(row)) || null;
  }
  function renderUnsafeExplanation(x) {
    const images = x.images || (x.image ? [[x.image, x.caption]] : []);
    const learnMore = x.url ? { url: x.url, urlLabel: "Learn more on frogracing.us ↗" } : {};
    const open = (media) => (e) => { e.stopPropagation(); state.mediaViewer = Object.assign({ zoomed: false }, learnMore, media); render(); };
    const links = [];
    if (images.length) {
      const gallery = images.map(([image, caption]) => ({ image, caption: caption || x.text }));
      links.push(el("button", { type: "button", class: "unsafe-explanation-link", onclick: open({ gallery, index: 0 }) },
        [images.length === 1 ? "see photo" : "see " + images.length + " photos"]));
    }
    if (x.video) links.push(el("button", { type: "button", class: "unsafe-explanation-link", onclick: open({ video: x.video, caption: x.text }) }, ["watch video"]));
    if (x.url) links.push(el("a", { class: "unsafe-explanation-link", href: x.url, target: "_blank", rel: "noopener", onclick: (e) => e.stopPropagation() }, ["learn more ↗"]));
    const children = [x.text];
    links.forEach((l, i) => { children.push(i === 0 ? " — " : " · ", l); });
    return el("div", { class: "unsafe-explanation" + (unsafeLevel(x) === "warn" ? " unsafe-explanation-warn" : "") }, children);
  }

  // Gusset table rows covered by a NEGATIVE safety-score row (a missing
  // or mixed-design crossing, a missing mandatory gusset) -- shown red in
  // the gusset table rather than the orange "still to answer" state.
  // Recomputed at most once per answers change (setAnswer/render reset it).
  let failingGussetCache = null;
  function failingGussetRowIds() {
    if (failingGussetCache) return failingGussetCache;
    failingGussetCache = new Set(); // guards re-entry while computing
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    if (!path) return failingGussetCache;
    const result = new Set();
    computeSafetyScoreRows(path).rows.forEach((r) => {
      if (r.points < 0 && r.target && r.target.gussetRows) r.target.gussetRows.forEach((id) => result.add(id));
    });
    failingGussetCache = result;
    return result;
  }
  // A table with a failing safety-limit cell (a safetyLimit column, e.g.
  // junction distances, or any column of a safetyLimit table, e.g. the
  // installation constraints) -- red on the card too, whether or not a
  // rulebook is judged.
  // Every Part 3 measurement (installation constraints, angles, bends,
  // junction distances...) and every Part 4 weld/gusset check is a physical
  // safety limit: a violation shows red with or without a sanctioning body.
  // Elsewhere, only elements flagged safetyLimit in rules-data.js.
  // (A function, not a constant: the phase numbers are declared further down.)
  function inSafetyLimitPhase(elm) { const p = elementPhase(elm); return p === INSTALLATION_PHASE || p === WELDS_PHASE; }
  function isSafetyLimit(elm) {
    return !!elm && (!!elm.safetyLimit || inSafetyLimitPhase(elm));
  }
  function failsSafetyLimit(elm) {
    const limited = (col) => col.safetyLimit || isSafetyLimit(elm);
    if (elm.evaluationType !== "table" || !elm.columns || !elm.columns.some(limited)) return false;
    if (quickCheckActive(elm)) return false;
    return resolveRows(elm).some((row) => elm.columns.some((col) =>
      limited(col) && tableCellStatusByRules(col, getAnswer(tableCellId(elm, row, col)), row, elm) === "fail"));
  }
  function tableCellStatus(col, answer, row, elm) {
    const explained = elm && row ? unsafeExplanationFor(elm.id, row.id, answer && answer.value, tableCellId(elm, row, col)) : null;
    if (explained && unsafeLevel(explained) === "warn") return "warn";
    const status = tableCellStatusByRules(col, answer, row, elm);
    if (status !== "fail" || complianceJudged(elm)) return status;
    const safetyFail = col.safetyLimit || isSafetyLimit(elm) || elm && row && ((elm.id === "gusset_design" && failingGussetRowIds().has(row.id))
      || unsafeExplanationFor(elm.id, row.id, answer && answer.value, tableCellId(elm, row, col)));
    return safetyFail ? "fail" : "pass";
  }
  function tableCellStatusByRules(col, answer, row, elm) {
    // A row can mark specific columns as not applicable to it at all (e.g.
    // a single-plate gusset has no corner-cutout/hole-diameter concept) --
    // treated as satisfied rather than blank, so it never blocks the
    // card's own completion status.
    if (row && row.notApplicableColumns && row.notApplicableColumns.includes(col.key)) return "pass";
    // A rulebook's own check across rows, cell by cell (e.g. 253-9's 2 bend
    // bars bending at the same place, see door_9_2bar_dims).
    if (elm && elm.cellFail && row && elm.cellFail(getAnswer, row.id, col.key)) return "fail";
    if (col.type === "boolean" || col.type === "compliance") {
      if (answer.value === "yes") return "pass";
      // A row can mark specific columns "soft" -- a real, still-visible
      // yes/no answer, but "no" isn't a failure there (e.g. roof corner
      // gussets are only actually expected on cars with no/single-
      // diagonal roof bars; with a proper multi-bar roof, "No" just means
      // "not needed here", not a deficiency).
      if (answer.value === "no") return row && row.softColumns && row.softColumns.includes(col.key) ? "pass" : "fail";
      return "warn";
    }
    if (col.type === "number") {
      if (answer.value === "" || answer.value == null) return "warn";
      const v = parseFloat(answer.value);
      if (isNaN(v)) return "warn";
      const ok = resolveCompare(v, row && row.compare !== undefined ? row.compare : col.compare, elm, col);
      return ok === null ? "warn" : ok ? "pass" : "fail";
    }
    if (col.type === "tubing3") {
      return tubing3Status(col, answer);
    }
    if (col.type === "area" || col.type === "length") {
      // Just needs an entry -- Part 2 captures the size, Part 4 is where
      // it's actually judged against the FIA minimum for that location --
      // UNLESS this row/column carries its own compare (installation
      // constraints), in which case it's judged right here instead.
      const v = answer.value;
      const hasValue = v && v.value !== "" && v.value != null;
      if (!hasValue) return "warn";
      // A gusset length must fall between [min, max] x D, D being the
      // biggest tube joined (see gussetRowDiameterMM) -- only judged once D
      // is known from Part 2's tube sizes.
      const dRange = row && ((row.diameterRanges && row.diameterRanges[col.key]) || col.diameterRange);
      if (col.type === "length" && dRange) {
        const mm = toMM({ val: v.value, unit: v.unit || "mm" });
        const dMM = gussetRowDiameterMM(row.id);
        if (mm === null || dMM === null) return "pass";
        return mm >= dRange[0] * dMM && mm <= dRange[1] * dMM ? "pass" : "fail";
      }
      const compareSpec = row && row.compareFor && row.compareFor[col.key] ? row.compareFor[col.key] : row && row.compare !== undefined ? row.compare : col.compare;
      if (col.type === "length" && compareSpec && compareSpec.op === "sideGusset253_15") return sideGusset253_15Status(elm, row, compareSpec);
      if (col.type === "length" && compareSpec && /OfColumns?$/.test(compareSpec.op)) {
        const mm = toMM({ val: v.value, unit: v.unit || "mm" });
        const ok = mm === null ? null : rowColumnsCompare(mm, compareSpec, elm, row);
        return ok === null ? "warn" : ok ? "pass" : "fail";
      }
      if (col.type === "length" && compareSpec) {
        let mm = toMM({ val: v.value, unit: v.unit || "mm" });
        // A junction distance can be entered negative (off the junction the
        // other way, e.g. a 253-15 top behind the transverse member): judged by how far.
        if (mm !== null && col.key === "distance") mm = Math.abs(mm);
        const ok = mm === null ? null : resolveCompare(mm, compareSpec, elm, col);
        return ok === null ? "warn" : ok ? "pass" : "fail";
      }
      return "pass";
    }
    if (col.type === "radio") {
      // Most radio columns (corner cutout, hole diameter) just need SOME
      // option picked -- judged elsewhere against the tube's own diameter.
      // One with a real right/wrong answer (e.g. routing_of_lines' "between
      // bodyshell and cage" is a hard FIA violation) marks that specific
      // option with its own `outcome`, same convention a standalone
      // "choice" element's own options already use -- respected here if
      // present, otherwise falls back to "just needs an entry".
      if (!answer.value) {
        // An optional row (e.g. the B-pillar gusset) treats blank as a
        // deliberate "None" -- that option shares the blank id "", so the
        // two can't be told apart, and neither needs verifying here.
        if (row && row.optional) return "pass";
        if (elm && elm.id === "gusset_design" && failingGussetRowIds().has(row.id)) return "fail";
        if (row && elm && elm.rowGroups && rowGroupExcusesBlank(elm, row.id)) return "pass";
        return "warn";
      }
      if (elm && elm.id === "gusset_design" && failingGussetRowIds().has(row.id)) return "fail";
      // A rulebook's own check across rows (e.g. ARA's continuous door bar
      // at the primary spec, see araDoorPrimaryRowFail in rules-data.js).
      if (elm && elm.rowFail && row && elm.rowFail(getAnswer, row.id)) return "fail";
      const opt = (col.options || []).find((o) => o.id === answer.value);
      if (opt && opt.outcome) return opt.outcome === "fail" ? "fail" : "pass";
      return "pass";
    }
    // text/select: just needs an entry, no automatic pass/fail judgement --
    // unless it's a known-bad design with an explanation (see
    // UNSAFE_EXPLANATIONS).
    if (answer.value && row && elm && unsafeExplanationFor(elm.id, row.id, answer.value, tableCellId(elm, row, col))) return "fail";
    return answer.value ? "pass" : "warn";
  }
  // A distance-from-junction table can carry a "quick check" shortcut (see
  // renderTableElement) -- confirming every row is under the standard
  // 100mm threshold at a glance, without recording each junction's own
  // measurement. Answered "yes" there short-circuits the table to pass --
  // unless a row below has since been given a distance over the limit,
  // which overrides the blanket confirmation (and unticks it on screen).
  // Other tables can declare their own quick check (elm.quickCheck: label,
  // summary, report wording) -- e.g. mounting plate sizes; any row entered
  // as failing overrides it the same way.
  function distanceQuickCheckId(elm) { return elm.id + "__quick"; }
  function quickCheckDef(elm) {
    if (elm.quickCheck) return elm.quickCheck;
    if (!elm.distanceQuickCheck) return null;
    return {
      label: "All junctions below confirmed within 100mm (skip entering each one individually)",
      summary: "All confirmed within 100mm",
      report: "Confirmed within 100mm (quick-check)",
      fillZeroDistances: true,
    };
  }
  function quickCheckActive(elm) {
    if (!quickCheckDef(elm) || getAnswer(distanceQuickCheckId(elm)).value !== "yes") return false;
    return !resolveRows(elm).some((row) => elm.columns.some((col) =>
      (col.safetyLimit || !elm.distanceQuickCheck) && tableCellStatusByRules(col, getAnswer(tableCellId(elm, row, col)), row, elm) === "fail"));
  }
  function tableElementStatus(elm) {
    if (quickCheckActive(elm)) return "pass";
    let worst = "pass";
    // A table embedded in this card (embedIn) counts toward its color.
    const path = state.pathId && RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    (path ? path.elements : []).filter((e) => e.embedIn === elm.id && e.evaluationType === "table" && elementVisible(e)).forEach((e) => {
      const st = tableElementStatus(e);
      if (st === "fail") worst = "fail";
      else if (st === "warn" && worst !== "fail") worst = "warn";
    });
    resolveRows(elm).forEach((row) => {
      elm.columns.forEach((col) => {
        if (col.optional) return;
        const cellAnswer = getAnswer(tableCellId(elm, row, col));
        const s = tableCellStatus(col, cellAnswer, row, elm);
        if (s === "fail") worst = "fail";
        else if (s === "warn" && worst !== "fail") worst = "warn";
      });
    });
    return worst;
  }

  // Whether an element applies given the answers so far -- used to skip
  // alternate-design subsections that don't match what was picked upstream
  // (e.g. only show the 253-14/253-22 detail section if that roof-bar
  // design was actually selected), rather than showing every design's full
  // detail unconditionally and scoring the ones not chosen as "incomplete".
  // A showIf condition is either {id, equals} / {id, in: [...]} (checked
  // against that field's own answer), or {any: [cond, cond, ...]} for OR
  // logic across different fields (e.g. "this main rollbar sub-question
  // applies if EITHER the base structure was identified as 253-1/2/3, OR
  // the separate 'main rollbar present' question was answered yes").
  function showIfCondMet(c) {
    if (c.any) return c.any.some(showIfCondMet);
    // {id, extra, equals}: checks that element's answer.extra[extra] (a
    // sub-toggle like door_bars_left's "sill_bar") instead of its main
    // value -- e.g. the sill bar weld table only applies to a side that
    // actually has the sill-bar sub-toggle on, independent of which door
    // bar design that side is using.
    const v = c.extra ? (getAnswer(c.id).extra || {})[c.extra] : getAnswer(c.id).value;
    if (c.equals !== undefined) return v === c.equals;
    if (c.notEquals !== undefined) return v !== c.notEquals;
    if (c.in) return c.in.includes(v);
    return true;
  }
  function elementVisible(elm) {
    if (!elm.showIf) return true;
    const conds = Array.isArray(elm.showIf) ? elm.showIf : [elm.showIf];
    return conds.every(showIfCondMet);
  }

  function computeResults(path) {
    const routeAnswer = getAnswer("homologation_route");
    const visibleElements = path.elements.filter(elementVisible);
    const exempt = visibleElements.some(
      (el) => el.isRoutingQuestion && getAnswer(el.id).value &&
        el.options.find((o) => o.id === getAnswer(el.id).value && o.outcome === "exempt")
    );

    const rows = visibleElements.map((el) => {
      const answer = getAnswer(el.id);
      const dated = el.isRoutingQuestion ? dateRuleResult(el, answer.value) : null;
      const status = el.isRoutingQuestion ? (!answer.value ? "warn" : dated && dated.status === "fail" ? "fail" : "pass") : elementStatus(el, answer);
      return { el, answer, status };
    });

    let requiredTotal = 0;
    let requiredSatisfied = 0;
    const failures = [];
    const unresolved = [];
    const advisories = [];
    // The required items that pass (Part 7 lists them under the others).
    const satisfied = [];

    rows.forEach(({ el, status }) => {
      if (el.isRoutingQuestion) {
        // Only a dated rule fails it (a home-built cage under the current
        // FIA text); otherwise it's just a route.
        if (status === "fail") {
          const dated = dateRuleResult(el, getAnswer(el.id).value);
          requiredTotal++;
          failures.push(Object.assign({}, el, { hardFailMessage: dated ? dated.note : el.hardFailMessage }));
        }
        return;
      }
      const counts = el.requirement === "required" || el.requirement === "conditional" || el.requirement === "exception";
      if (counts) {
        requiredTotal++;
        if (status === "pass") { requiredSatisfied++; satisfied.push(el); }
        if (status === "fail") failures.push(el);
        if (status === "warn") unresolved.push(el);
      } else if (el.requirement === "recommended" && status === "warn") {
        advisories.push(el);
      }

      if (el.tubing && el.tubing.length) {
        el.tubing.forEach((sub, idx) => {
          const subId = el.id + "__tubing_" + idx;
          const subAnswer = getAnswer(subId);
          const subStatus = tubingStatus(sub, subAnswer);
          const pseudoEl = {
            name: el.name + " — " + sub.label,
            reference: sub.reference,
            hardFailMessage: "Tubing does not meet the minimum " + sub.classification + " spec.",
            // Not a real path.elements entry (tubing is a sub-spec of the
            // parent element, rendered inside the SAME card) -- points the
            // "Needs verification"/"Failing" links in renderResults back at
            // that parent's own section rather than nowhere.
            elementId: el.id,
          };
          requiredTotal++;
          if (subStatus === "pass") { requiredSatisfied++; satisfied.push(pseudoEl); }
          if (subStatus === "fail") failures.push(pseudoEl);
          if (subStatus === "warn") unresolved.push(pseudoEl);
        });
      }
    });

    // A path's own checks across answers (FIA 253 2016's minimum
    // configuration): { name, reference, status, message, jumpTo } each.
    const ctx = fiaRuleContext();
    (path.checks || []).forEach((check) => {
      const r = ctx ? check.run(getAnswer, ctx) : null;
      if (!r) return;
      const pseudoEl = { name: r.name, reference: r.reference, hardFailMessage: r.message, verifyNote: r.message, elementId: r.jumpTo || undefined };
      requiredTotal++;
      if (r.status === "pass") { requiredSatisfied++; satisfied.push(pseudoEl); }
      if (r.status === "fail") failures.push(pseudoEl);
      if (r.status === "warn") unresolved.push(pseudoEl);
    });

    let verdict;
    if (exempt) {
      verdict = { level: "warn", exempt: true, label: "HOMOLOGATED ROUTE — verify against FIA/ASN papers directly", detail: "This checklist does not apply to an exact-match homologated cage." };
    } else if (failures.length > 0) {
      verdict = { level: "fail", label: "NOT COMPLIANT — required element(s) missing or failing", detail: failures.length + " required item(s) failed." };
    } else if (unresolved.length > 0) {
      verdict = { level: "warn", label: "INCOMPLETE — needs verification before a call can be made", detail: unresolved.length + " required item(s) not yet answered, unsure or left to the inspector." };
    } else {
      verdict = { level: "pass", label: "MEETS REQUIREMENTS", detail: "All required items satisfied based on your answers." };
    }

    return {
      rows,
      requiredTotal,
      requiredSatisfied,
      failures,
      unresolved,
      advisories,
      satisfied,
      verdict,
      scorePct: requiredTotal ? Math.round((requiredSatisfied / requiredTotal) * 100) : 0,
    };
  }

  // ---- Rendering -------------------------------------------------------

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (attrs[k] === undefined || attrs[k] === null) return;
        if (k === "class") node.className = attrs[k];
        else if (k === "html") node.innerHTML = attrs[k];
        else if (k.startsWith("on")) node.addEventListener(k.slice(2), attrs[k]);
        else if (typeof attrs[k] === "boolean") {
          // Boolean HTML attributes (disabled, etc.) are presence-based --
          // setAttribute(k, false) would still add the attribute as the
          // string "false" and disable the element regardless.
          if (attrs[k]) node.setAttribute(k, "");
          else node.removeAttribute(k);
        } else node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach((c) => {
      if (c == null) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // Downscales an image file to at most maxDim on its longest side and
  // re-encodes as JPEG, returning the full data: URI -- used both to store
  // an uploaded picture (see renderPictures) and, stripped of its
  // "data:...base64," prefix, as the AI photo-analysis upload (see
  // analyzePictureElements). A phone photo straight off a camera can be
  // several MB, well past what's worth keeping in IndexedDB for 20 of
  // them -- but the maxDim callers pass (see renderPictures) still needs to
  // be high enough to keep fine detail the AI catalog actually asks about
  // (gusset plate count, a mid-span bend/weld joint vs. a clean corner),
  // since real-world testing showed those specific calls going wrong on an
  // over-compressed image. One image per analysis call stays well under a
  // serverless function's request-body size limit even at the higher end
  // of what's used here.
  function compressImageToDataUrl(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Failed to load " + file.name)); };
      img.src = url;
    });
  }

  // A saved rollcage's 3D snapshot lives in the picture store under this id
  // (captured on every Save -- see saveSessionThumbnail), not in
  // localStorage, since even a small JPEG per rollcage adds up there.
  function sessionThumbId(sessionId) { return "thumb_" + sessionId; }
  function saveSessionThumbnail(sessionId) {
    if (!window.CageView || !window.CageView.snapshot) return;
    // (In Part 9: the cage itself, not the load test drawn in its place -- a
    // simulation running redraws it, the library open or not -- then the test back.)
    const hadTest = loadTestShown;
    if (hadTest) { window.CageView.showStress(null); loadTestShown = false; applyCageModel(); }
    const shot = window.CageView.snapshot(360);
    if (hadTest) syncLoadTest();
    if (!shot) return;
    const id = sessionThumbId(sessionId);
    delete pictureImageCache[id];
    putPictureRecord(id, { photo: shot, screenshot: null });
  }

  let saveFlashTimeout = null;
  function saveWithFlash() {
    libraryCurrentShot = null;
    saveCurrent();
    saveSessionThumbnail(state.sessionId);
    state.dirty = false;
    state.justSaved = true;
    render();
    clearTimeout(saveFlashTimeout);
    saveFlashTimeout = setTimeout(() => { state.justSaved = false; render(); }, 1200);
  }

  // "Save as": saves the open rollcage (unsaved edits included) as a brand
  // new entry and switches to it, leaving the original exactly as it was
  // last saved. A name that still matches the original's saved name (or no
  // name at all) would make the two indistinguishable in the library, so
  // that case asks for a new one first (see renderSaveAsDialog); a name the
  // user already changed since the last save is taken as-is.
  function savedNameOfCurrent() {
    const saved = loadAll()[state.sessionId];
    return saved ? saved.vehicle.name || "" : null;
  }
  // (Always asks for the new one's name: a name already changed since the last save is offered as-is.)
  function startSaveAs() {
    const name = (state.vehicle.name || "").trim();
    const savedName = savedNameOfCurrent();
    const changed = name && (savedName === null || name !== savedName.trim());
    state.saveAsDialog = { name: changed ? name : name ? name + " (copy)" : "", error: "" };
    render();
  }
  // Rename: the open one (renameSessionId = state.sessionId) or a saved one, from the library.
  // Only the name changes: a saved one keeps everything else as last saved, and the open one's
  // other unsaved changes stay unsaved.
  function startRename(sessionId) {
    const s = sessionId === state.sessionId ? { vehicle: state.vehicle } : loadAll()[sessionId];
    if (!s) return;
    state.saveAsDialog = { rename: sessionId, name: (s.vehicle && s.vehicle.name) || "", error: "" };
    render();
  }
  function renameSession(sessionId, name) {
    const all = loadAll();
    if (all[sessionId]) {
      all[sessionId] = { ...all[sessionId], vehicle: { ...all[sessionId].vehicle, name }, updatedAt: new Date().toISOString() };
      localStorage.setItem(ownKey(STORAGE_KEY), JSON.stringify(all));
      libraryChanged();
    }
    if (sessionId === state.sessionId) state.vehicle = { ...state.vehicle, name };
    render();
  }
  function submitSaveAsDialog() {
    const name = ((state.saveAsDialog && state.saveAsDialog.name) || "").trim();
    if (state.saveAsDialog && state.saveAsDialog.rename) {
      if (!name) { state.saveAsDialog.error = "Enter a name."; render(); return; }
      const id = state.saveAsDialog.rename;
      state.saveAsDialog = null;
      renameSession(id, name);
      return;
    }
    const savedName = savedNameOfCurrent();
    if (!name) { state.saveAsDialog.error = "Enter a name for the new " + NOUN + "."; render(); return; }
    if (savedName !== null && name === savedName.trim()) { state.saveAsDialog.error = "Pick a name different from the original " + NOUN + "."; render(); return; }
    state.saveAsDialog = null;
    saveAsNewRollcage(name);
  }
  // Photos live in the picture store by id, and deleting a photo from a
  // rollcage deletes its record outright -- so the copy gets its own
  // duplicate of every record under fresh ids rather than sharing the
  // original's (removing a photo from one would otherwise break the other).
  function cloneStoredPicture(oldId) {
    const newId = picUid();
    if (pictureImageCache[oldId] && pictureImageCache[oldId].photo) pictureImageCache[newId] = pictureImageCache[oldId];
    getPictureRecord(oldId).then((record) => { if (record) putPictureRecord(newId, record); });
    return newId;
  }
  function saveAsNewRollcage(name) {
    state.sessionId = uid();
    // A copy isn't the online logbook the original may be linked to (the
    // logbook app's vehicle.server).
    const { server, ...vehicle } = state.vehicle;
    state.vehicle = { ...vehicle, name };
    state.pictures = state.pictures.map((p) => ({ ...p, id: cloneStoredPicture(p.id) }));
    state.homologationPhotos = state.homologationPhotos.map((p) => ({ ...p, id: cloneStoredPicture(p.id) }));
    state.paperLogbookPhotos = state.paperLogbookPhotos.map((p) => ({ ...p, id: cloneStoredPicture(p.id) }));
    const vp = state.vehiclePhotos || {};
    state.vehiclePhotos = {
      front: vp.front ? { ...vp.front, id: cloneStoredPicture(vp.front.id) } : null,
      rear: vp.rear ? { ...vp.rear, id: cloneStoredPicture(vp.rear.id) } : null,
    };
    state.events = state.events.map((ev) => ({
      ...ev,
      photos: (ev.photos || []).map((p) => ({ ...p, id: cloneStoredPicture(p.id) })),
      damage: ev.damage && {
        ...ev.damage,
        photos: (ev.damage.photos || []).map((p) => ({ ...p, id: cloneStoredPicture(p.id) })),
        modelShotId: ev.damage.modelShotId ? cloneStoredPicture(ev.damage.modelShotId) : null,
      },
    }));
    saveWithFlash();
  }

  // Rewrites every picture-store id a saved rollcage refers to (its
  // pictures, homologation and vehicle photos, and each event's damage
  // photos and 3D shot) through mapId -- used to list them for an export
  // and to move them to fresh ids on import. An id mapId returns null for
  // drops that reference.
  function mapSessionPictureIds(s, mapId) {
    const remap = (list) => (list || []).map((x) => ({ ...x, id: mapId(x.id) })).filter((x) => x.id);
    const vp = s.vehiclePhotos || {};
    const one = (x) => { const id = x && mapId(x.id); return id ? { ...x, id } : null; };
    return {
      pictures: remap(s.pictures),
      homologationPhotos: remap(s.homologationPhotos),
      paperLogbookPhotos: remap(s.paperLogbookPhotos),
      vehiclePhotos: { front: one(vp.front), rear: one(vp.rear) },
      events: (s.events || []).map((ev) => ({
        ...ev,
        photos: remap(ev.photos),
        damage: ev.damage && { ...ev.damage, photos: remap(ev.damage.photos), modelShotId: ev.damage.modelShotId ? mapId(ev.damage.modelShotId) : null },
      })),
    };
  }

  // Exports a rollcage as last SAVED (from the library), not whatever
  // unsaved edits the open one may have on top. Photos come along: each
  // picture-store record the rollcage refers to is embedded under its id
  // in "images", so the file is self-contained.
  function exportSavedSessionToFile(sessionId) {
    const s = loadAll()[sessionId];
    if (s) exportSessionToFile(s);
  }
  // The open rollcage as it is right now, unsaved changes included -- same
  // record shape saveCurrent() stores.
  function exportCurrentSessionToFile() {
    exportSessionToFile({
      sessionId: state.sessionId, vehicle: state.vehicle, pathId: state.pathId, answers: state.answers,
      pictures: state.pictures, homologationPhotos: state.homologationPhotos, paperLogbookPhotos: state.paperLogbookPhotos, vehiclePhotos: state.vehiclePhotos, events: state.events,
    });
  }
  // For an app built on this one to read the open rollcage (the logbook
  // app's account panel issues a logbook from it): a copy, unsaved changes
  // included, without photos.
  window.RollcageApp = {
    currentRollcage: () => JSON.parse(JSON.stringify({
      vehicle: state.vehicle, pathId: state.pathId, answers: state.answers, events: state.events,
      // The photos' entries (ids, tags...); their images: getPhoto(id).
      pictures: state.pictures, vehiclePhotos: state.vehiclePhotos, homologationPhotos: state.homologationPhotos,
      paperLogbookPhotos: state.paperLogbookPhotos,
    })),
    // A cage's 3D model in the library's default view ({ org, pathId, answers }
    // as a logbook record holds it): a JPEG data URL, or null (no 3D model
    // here). Drawn while the editor stays hidden.
    cageSnapshot: (cage) => new Promise((resolve) => {
      if (!window.CageView || !window.CageView.snapshot) return resolve(null);
      window.CageView.onReady(() => {
        try {
          resolve(withCageOnModel({ vehicle: Object.assign({}, state.vehicle, { org: knownOrg(cage.org) }), pathId: cage.pathId, answers: cage.answers },
            () => window.CageView.snapshot(720, { offscreen: true })));
        } catch (e) { resolve(null); }
      });
    }),
    // The editor (3D model + checklist), hidden at start with CFG.startHidden.
    workspaceShown: () => !document.body.classList.contains("workspace-hidden"),
    showWorkspace: () => { setWorkspaceShown(true); render(); },
    hideWorkspace: () => { state.libraryOpen = false; setWorkspaceShown(false); render(); },
    // (A frame later: the 3D view needs its size before the library draws
    // its cards' snapshots from it.)
    // opts.templatesOnly: only the templates, to start a new one from (no
    // saved or open ones).
    openLibrary: (opts) => {
      setWorkspaceShown(true);
      requestAnimationFrame(() => { state.libraryOpen = true; state.libraryTemplatesOnly = !!(opts && opts.templatesOnly); state.librarySelectedId = null; render(); });
    },
    // The library on this device, for syncing it with the online one. A
    // logbook's vehicle.server ({ id, digitalNumber, lastSeq, fingerprint,
    // syncedAt }) links it to its online copy.
    listLocal: () => JSON.parse(JSON.stringify(Object.values(loadAll()))),
    currentSessionId: () => state.sessionId,
    isDirty: () => state.dirty,
    // A button for the library, beside the open rollcage's export buttons (or
    // in its top row when nothing is open): getButton() returns { label,
    // title, onclick } at each render. (reviews.js: Design reviews.)
    addLibraryButton: (getButton) => { libraryExtraButtons.push(getButton); if (state.libraryOpen) render(); },
    // The sign-in token for the AI photo analysis (reviews.js): fn() returns it, or null.
    setAuthTokenProvider: (fn) => { authTokenFor = fn; },
    // The line under the library's title (sync.js: where it's saved): fn() returns its text, or
    // nothing for the default.
    setLibraryNote: (fn) => { libraryNote = fn; if (state.libraryOpen) render(); },
    refreshLibrary: () => { if (state.libraryOpen) render(); },
    // Creates or replaces a saved logbook (by sessionId); the open one is
    // reloaded when it has no unsaved changes.
    saveLocal: (record) => {
      const all = loadAll();
      all[record.sessionId] = Object.assign({}, record, { updatedAt: new Date().toISOString() });
      localStorage.setItem(ownKey(STORAGE_KEY), JSON.stringify(all));
      libraryChanged();
      if (record.sessionId === state.sessionId && !state.dirty) loadSession(record.sessionId);
      else render();
    },
    // part: then show that part of it (see showPart).
    openLocal: (sessionId, part) => confirmDiscardIfDirty(() => {
      state.libraryOpen = false; loadSession(sessionId); setWorkspaceShown(true); render();
      if (part) window.RollcageApp.showPart(part);
    }),
    // A blank logbook, open below (after the usual unsaved-changes check).
    newLogbook: () => confirmDiscardIfDirty(() => { state.libraryOpen = false; startNew(); setWorkspaceShown(true); render(); }),
    // Deletes a saved logbook and its photos -- the caller has confirmed.
    deleteLocal: (sessionId) => deleteSavedRollcage(sessionId, true),
    // Saves the open logbook on this device (the library's Save).
    save: () => saveWithFlash(),
    // Downloads the open logbook as a file, photos included (Export to file).
    exportFile: () => exportCurrentSessionToFile(),
    // A saved one (by sessionId) to a file, without opening it.
    exportLocal: (sessionId) => exportSavedSessionToFile(sessionId),
    // Picks an export file (from either app) and opens it; onOpen(sessionId,
    // notice) once it's in.
    importFile: (onOpen) => {
      const input = el("input", { type: "file", accept: "application/json", class: "visually-hidden" });
      input.addEventListener("change", () => { const f = input.files && input.files[0]; if (f) importSessionFromFile(f, { open: true, onOpen }); input.remove(); });
      document.body.appendChild(input);
      input.click();
    },
    // Shows a part of the open logbook: "rollcage" (its design), "events"
    // (its event log), or "logbook" (Part 1).
    showPart: (which) => {
      state.libraryOpen = false;
      setWorkspaceShown(true);
      state.activeTab = which === "rollcage" ? 1 : which === "events" && logShown() ? LOG_PHASE : LOGBOOK_PHASE;
      if (which !== "rollcage") state.resultsExpanded = true;
      render();
      const id = which === "events" ? "logbook-events" : which === "logbook" ? "compliance-panel" : "cageViewerContainer";
      requestAnimationFrame(() => scrollBelowViewerSettled(() => document.getElementById(id)));
    },
    setAnswer: (id, value) => setAnswer(id, { value }),
    jumpTo: (where) => {
      if (where === "logbook") window.RollcageApp.showPart("logbook");
      else if (/^field:/.test(where)) jumpToLogbookField(where.slice(6));
      else jumpToElementSection(where);
    },
    // What a logbook needs before it's issued: the logbook information
    // (Part 1) and every checklist part complete. [{ label, done, missing?,
    // where }] -- where: "logbook" or the first missing item's id (jumpTo).
    issueReadiness: () => {
      const v = (id) => { const a = getAnswer(id).value; return typeof a === "string" ? a.trim() : ""; };
      // The logbook information, field by field (logbookFieldProblem): a
      // group is done when none of its fields has a problem; "Go" goes to
      // the first that has.
      const group = (label, ids) => {
        const bad = ids.filter((id) => logbookFieldProblem(id));
        const problem = bad.length === 1 ? logbookFieldProblem(bad[0]) : "";
        return { label: label + (problem && problem !== "Required" ? " -- " + problem.toLowerCase() : ""), done: !bad.length, where: bad.length ? "field:" + bad[0] : null };
      };
      const items = [
        group("Sanctioning body", ["vehicle_org"]),
        group("Vehicle: manufacturer, model and year", ["vehicle_manufacturer", "vehicle_model", "vehicle_year"]),
        group("Owner's name", ["vehicle_owner_name"]),
        group("Owner's email", ["vehicle_owner_email"]),
      ];
      // An existing logbook was already issued: its paper pages (and its
      // original issue date) stand in for checking the cage against the rules.
      if (isExistingLogbook()) {
        items.push(group("Original issue date", ["vehicle_logbook_date"]));
        items.push(group("Photos of the paper logbook pages", ["paper_logbook_photos"]));
        return items;
      }
      const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
      if (path) {
        const { phases } = computeUsedPhases(path);
        [1, 2, INSTALLATION_PHASE, WELDS_PHASE, SEATS_PHASE].forEach((phase) => {
          const missing = (phases[phase] || []).filter((elm) => elm.evaluationType !== "text" && elm.evaluationType !== "longtext"
            && elm.requirement !== "informational" && !isElementComplete(elm));
          items.push({ label: PHASE_LABELS[phase], done: !missing.length, missing: missing.length, where: missing.length ? missing[0].id : null });
        });
      }
      return items;
    },
    // The open logbook's cage checklist elements, part by part -- what a
    // scrutineer can tick as verified in person: [{ id, name, part }].
    // Empty when the cage has no checklist (a paper logbook brought in).
    cageElements: () => {
      const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
      if (!path) return [];
      const { phases } = computeUsedPhases(path);
      const out = [];
      [1, 2, INSTALLATION_PHASE, WELDS_PHASE, SEATS_PHASE].forEach((phase) => (phases[phase] || []).forEach((elm) => {
        if (elm.evaluationType === "text" || elm.evaluationType === "longtext" || elm.requirement === "informational") return;
        out.push({ id: elm.id, name: elm.name, part: PHASE_TITLES[phase] });
      }));
      return out;
    },
    // An existing (already issued, paper) logbook rather than a new one.
    isExistingLogbook: () => isExistingLogbook(),
    // The session bar's library button (and its "Unsaved changes" tag) call
    // this instead of the library window, when set -- the logbook app's own
    // library.
    setLibraryHandler: (fn) => { libraryHandler = fn; },
    // A stored photo ({ photo, screenshot } data URLs), or null.
    getPhoto: (id) => getPictureRecord(id).catch(() => null),
    // Stores a photo ({ photo, screenshot? }) and returns its new id.
    putPhoto: (record) => { const id = picUid(); return putPictureRecord(id, record).then(() => id); },
    // A saved one's export file data (photos included), as Export to file
    // writes it -- or null.
    fileData: (sessionId) => { const s = loadAll()[sessionId]; return s ? sessionFileData(s) : Promise.resolve(null); },
    // Adds (or with opts.replace, replaces) a saved one from export file data
    // -- see importSessionData. Resolves with its sessionId.
    importData: (data, opts) => importSessionData(data, opts),
    // Cloud sync (sync.js): the saved ones ({ id, name, updatedAt }); one's
    // 3D snapshot ({ photo } or null) and storing one; deleting a saved one
    // without asking (not the open one while it has unsaved changes: false).
    syncList: () => Object.values(loadAll()).map((s) => ({ id: s.sessionId, name: (s.vehicle && s.vehicle.name) || "", updatedAt: s.updatedAt || "" })),
    getThumb: (sessionId) => getPictureRecord(sessionThumbId(sessionId)).catch(() => null),
    putThumb: (sessionId, record) => { delete pictureImageCache[sessionThumbId(sessionId)]; return putPictureRecord(sessionThumbId(sessionId), record).catch(() => {}); },
    // Whose library is shown (sync.js, on signing in and out): the account's user id, or null.
    libraryOwner: () => libraryOwner,
    setLibraryOwner: (id, email) => {
      if (CFG.logbook || (id || null) === libraryOwner) return;
      libraryOwner = id || null;
      if (id) claimLibrary(id, email);
      render();
    },
    loadTestsData: () => loadTestSyncData(),
    setLoadTestsData: (doc) => loadTestSyncApply(doc),
    syncDelete: (sessionId) => {
      if (sessionId === state.sessionId && state.dirty) return false;
      deleteSavedRollcage(sessionId, true);
      return true;
    },
    // Removes a stored photo (one put by a download that then failed).
    deletePhoto: (id) => Promise.resolve(deletePictureRecord(id)).catch(() => {}),
    // Links the open logbook to its online copy (after issuing or
    // uploading it) and saves it as it is. shaById: each photo's id -> its
    // SHA-256 once uploaded (kept on the picture as sha256).
    linkCurrent: (server, shaById) => {
      if (shaById) {
        state.pictures = state.pictures.map((p) => (shaById[p.id]
          ? Object.assign({}, p, { sha256: shaById[p.id] }, shaById[p.id + ":shot"] ? { screenshotSha256: shaById[p.id + ":shot"] } : {}) : p));
        const vp = state.vehiclePhotos || {};
        ["front", "rear"].forEach((slot) => { if (vp[slot] && shaById[vp[slot].id]) vp[slot] = Object.assign({}, vp[slot], { sha256: shaById[vp[slot].id] }); });
        state.paperLogbookPhotos = state.paperLogbookPhotos.map((p) => (shaById[p.id] ? Object.assign({}, p, { sha256: shaById[p.id] }) : p));
      }
      state.vehicle = Object.assign({}, state.vehicle, { server });
      saveCurrent();
      state.dirty = false;
      render();
    },
  };
  let libraryHandler = null;
  function openLibraryButton() {
    if (libraryHandler) libraryHandler();
    else { state.libraryOpen = true; state.libraryTemplatesOnly = false; state.librarySelectedId = null; render(); }
  }
  function setWorkspaceShown(on) {
    document.body.classList.toggle("workspace-hidden", !on);
    if (on && window.CageView && window.CageView.setVisible) window.CageView.setVisible(isWideLayout() || state.showModel !== false);
    // The 3D view was laid out hidden (0 x 0): fit it once it has a size.
    if (on && window.CageView && window.CageView.resize) requestAnimationFrame(() => window.CageView.resize());
    syncWideLayout();
  }
  // A wide screen: the 3D model moves to a right column of its own, with
  // Part 7 or 8 below it (renderSidePart) -- not while the editor is hidden.
  const WIDE_LAYOUT_QUERY = window.matchMedia ? window.matchMedia("(min-width: 1400px)") : null;
  function isWideLayout() { return document.body.classList.contains("wide-layout"); }
  function syncWideLayout() {
    const wide = !!(WIDE_LAYOUT_QUERY && WIDE_LAYOUT_QUERY.matches) && !document.body.classList.contains("workspace-hidden");
    if (wide === isWideLayout()) return;
    document.body.classList.toggle("wide-layout", wide);
    const body = document.getElementById("cageViewerBody");
    const home = document.getElementById(wide ? "sideViewerSlot" : "cage-viewer-panel");
    if (body && home) home.appendChild(body);
    if (window.CageView && window.CageView.setVisible) window.CageView.setVisible(wide || state.showModel !== false);
    if (window.CageView && window.CageView.resize) requestAnimationFrame(() => window.CageView.resize());
    if (state.sessionId) render();
  }
  if (WIDE_LAYOUT_QUERY) {
    if (WIDE_LAYOUT_QUERY.addEventListener) WIDE_LAYOUT_QUERY.addEventListener("change", syncWideLayout);
    else if (WIDE_LAYOUT_QUERY.addListener) WIDE_LAYOUT_QUERY.addListener(syncWideLayout);
  }
  // Which part shows below the model on a wide screen: Part 7 (compliance)
  // and/or Part 8 (Frog Safety score) -- not the logbook app's own page.
  function sidePartChoices() {
    const choices = [];
    if (!CFG.logbook) choices.push(LOGBOOK_PHASE);
    if (CFG.safetyScorePart) choices.push(SAFETY_PHASE);
    return choices;
  }
  const SIDE_PART_KEY = "rollcage-side-part";
  let sidePart = null;
  try { sidePart = Number(localStorage.getItem(SIDE_PART_KEY)) || null; } catch (e) { /* storage blocked */ }
  function renderSidePart(path) {
    const holder = document.getElementById("workspaceSidePart");
    if (!holder) return;
    holder.innerHTML = "";
    sidePartShown = null;
    const choices = sidePartChoices();
    // While tagging a picture (or marking damage), the column is the
    // picture and the model only.
    // (Part 9 with a cage kept for comparison: its view instead.)
    if (LOAD_TEST_ON && state.activeTab === LOAD_TEST_PHASE && loadTestComparesInSide() && loadTestState().mode === "all") { holder.dataset.part = "compare"; holder.appendChild(loadTestCompareBox()); return; }
    if (!isWideLayout() || !choices.length || state.pictureSelectMode || state.damageSelectMode) return;
    const picked = choices.includes(sidePart) ? sidePart : choices[choices.length - 1];
    // The part open on the left isn't repeated here: the other one shows instead.
    const shown = picked === state.activeTab && choices.length > 1 ? choices.find((p) => p !== picked) : picked;
    sidePartShown = shown === state.activeTab ? null : shown;
    if (!sidePartShown) return;
    // (Its own scroll: back where it was, unless it's another part now.)
    const keep = holder.dataset.part === String(shown) ? holder.scrollTop : 0;
    holder.dataset.part = String(shown);
    if (shown === SAFETY_PHASE) renderSafetyScore(holder, path, { asPart: true });
    else renderResults(holder, path, { side: true });
    holder.scrollTop = keep;
  }
  let sidePartShown = null;
  // The Compliance / Frog Safety score badges on the model: on a wide screen
  // they pick the part below it; otherwise they open that part.
  function showPartFromBadge(phase) {
    if (isWideLayout() && sidePartChoices().includes(phase)) {
      sidePart = phase;
      try { localStorage.setItem(SIDE_PART_KEY, String(phase)); } catch (e) { /* storage blocked */ }
      // (Already open on the left: it stays there, the other one below.)
      render();
      return true;
    }
    return false;
  }
  // Hidden from the start, before any script after this one looks.
  if (CFG.startHidden) document.body.classList.add("workspace-hidden");
  // Same file format in both apps (the rollcage app and Digital logbooks),
  // so an export from either imports into the other -- exportedFrom just
  // lets the importing app say where a file came from.
  async function sessionFileData(s) {
    const ids = new Set();
    const refs = mapSessionPictureIds(s, (id) => { if (id) ids.add(id); return id; });
    const images = {};
    for (const id of ids) {
      const record = await getPictureRecord(id).catch(() => null);
      if (record) images[id] = record;
    }
    const data = {
      exportedFrom: CFG.appName, sessionId: s.sessionId, vehicle: s.vehicle, pathId: s.pathId, answers: s.answers,
      pictures: refs.pictures, homologationPhotos: refs.homologationPhotos, vehiclePhotos: refs.vehiclePhotos,
      images,
    };
    if (refs.paperLogbookPhotos.length) data.paperLogbookPhotos = refs.paperLogbookPhotos;
    if (refs.events.length) data.events = refs.events;
    return data;
  }
  async function exportSessionToFile(s) {
    const data = await sessionFileData(s);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    // A logbook's file carries its digital number (FL-...), so it's easy to tell apart.
    const number = s.vehicle.server && s.vehicle.server.digitalNumber;
    a.download = [(s.vehicle.name || NOUN).trim(), number && !(s.vehicle.name || "").includes(number) ? number : ""].filter(Boolean).join(" ").replace(/[\/:*?"<>|]+/g, "-") + ".json";
    a.click();
    URL.revokeObjectURL(url);
  }

  // Adds the file to the saved list as a new, separate entry (a fresh
  // sessionId, so it never collides with an existing save that happens to
  // reuse an old id) -- the one currently open is left untouched, so
  // there's no unsaved work to put at risk here. Accepts exports from
  // either app (same format): a rollcage imported into the logbook app
  // becomes a logbook with no events yet. A sanctioning body this app
  // doesn't offer (e.g. a road-racing body, in the logbook app) falls back
  // to none -- the library then says so.
  // opts.open: open the imported one right away (the logbook app's Import a
  // file), after the usual unsaved-changes check.
  function importSessionFromFile(file, opts) {
    const reader = new FileReader();
    reader.onload = () => {
      let data;
      try {
        data = JSON.parse(reader.result);
      } catch (e) {
        alert("That file isn't a valid " + NOUN + " export (not JSON).");
        return;
      }
      importSessionData(data, opts).catch((e) => alert(e.message));
    };
    reader.readAsText(file);
  }
  // opts: open (open it once in), onOpen(sessionId, notice), replace (a saved
  // one's sessionId to replace -- its photos go too), vehicle (merged into
  // its vehicle: e.g. a design review's link). Resolves with its sessionId.
  // Cloud sync (sync.js): id (a new one keeps this sessionId), updatedAt
  // (kept as is), quiet (no library notice, nothing selected).
  function importSessionData(data, opts) {
    return new Promise((resolve, reject) => {
      if (!data || typeof data !== "object" || !data.vehicle || !data.answers) return reject(new Error("That file isn't a valid " + NOUN + " export."));
      const all = loadAll();
      const replaced = opts && opts.replace && all[opts.replace] ? all[opts.replace] : null;
      const sessionId = replaced ? replaced.sessionId : (opts && opts.id) || uid();
      const quiet = !!(opts && opts.quiet);
      const fromOrg = data.vehicle.org;
      const org = knownOrg(fromOrg);
      const name = data.vehicle.name || "Unnamed " + NOUN;
      const notes = [];
      if (data.exportedFrom && data.exportedFrom !== CFG.appName) notes.push("It came from the " + data.exportedFrom + ".");
      if (fromOrg && fromOrg !== "none" && org === "none") {
        notes.push("Its sanctioning body (" + (RULES[fromOrg] ? RULES[fromOrg].orgFullName : fromOrg) + ") isn't offered here, so none is set -- pick one in " + partName(LOGBOOK_PHASE) + ".");
      }
      // Embedded photos go into this browser's picture store under fresh
      // ids (so they never collide with, or get deleted along with, another
      // rollcage's). Older exports carry no images -- their photo
      // references are dropped rather than left pointing at nothing.
      const images = data.images && typeof data.images === "object" ? data.images : {};
      const newIds = {};
      const refs = mapSessionPictureIds(
        { pictures: data.pictures, homologationPhotos: data.homologationPhotos, paperLogbookPhotos: data.paperLogbookPhotos, vehiclePhotos: data.vehiclePhotos, events: Array.isArray(data.events) ? data.events : [] },
        (id) => {
          if (!id || !images[id] || !images[id].photo) return null;
          return newIds[id] || (newIds[id] = picUid());
        }
      );
      const photoCount = Object.keys(newIds).length;
      notes.push(photoCount ? photoCount + " photo" + (photoCount === 1 ? "" : "s") + " restored." : data.images ? "It has no photos." : "This file is from an older export without photos.");
      if (!quiet) {
        state.libraryNotice = "Imported \"" + name + "\". " + notes.join(" ");
        state.librarySelectedId = sessionId;
      }
      all[sessionId] = {
        sessionId,
        vehicle: Object.assign({}, data.vehicle, { org }, opts && opts.vehicle),
        pathId: data.pathId || "new_construction",
        answers: data.answers || {},
        pictures: refs.pictures,
        homologationPhotos: refs.homologationPhotos,
        paperLogbookPhotos: refs.paperLogbookPhotos,
        vehiclePhotos: refs.vehiclePhotos,
        events: refs.events,
        updatedAt: (opts && opts.updatedAt) || new Date().toISOString(),
      };
      Promise.all(Object.keys(newIds).map((oldId) => putPictureRecord(newIds[oldId], images[oldId]))).then(() => {
        try {
          localStorage.setItem(ownKey(STORAGE_KEY), JSON.stringify(all));
        } catch (e) {
          Object.values(newIds).forEach((id) => deletePictureRecord(id));
          return reject(new Error("Couldn't save the imported " + NOUN + " (browser storage is full)."));
        }
        // The replaced one's photos (the new copy has its own).
        if (replaced) mapSessionPictureIds(replaced, (id) => { if (id) deletePictureRecord(id); return id; });
        if (!quiet) libraryChanged();
        resolve(sessionId);
        if (opts && opts.open) {
          // (The replaced one, open with no unsaved changes: just reloaded.)
          const reopen = () => { state.libraryOpen = false; loadSession(sessionId); setWorkspaceShown(true); render(); if (opts.onOpen) opts.onOpen(sessionId, state.libraryNotice); };
          if (replaced && state.sessionId === sessionId && !state.dirty) reopen(); else confirmDiscardIfDirty(reopen);
        } else if (replaced && state.sessionId === sessionId && !state.dirty) loadSession(sessionId);
        else render();
      }, () => reject(new Error("Couldn't store the imported " + NOUN + "'s photos in this browser.")));
    });
  }

  // ---- PDF report --------------------------------------------------------
  // Assembles a plain data object (no DOM, no app.js internals) and hands it
  // to pdf_report.js's generate() -- see that file's own generate() doc
  // comment for the exact shape. Reuses the same data the live checklist
  // already computes (computeUsedPhases/computeResults/
  // computeSafetyScoreRows/resolvePictureTagTarget) rather than re-deriving
  // any of it, so the report can never drift from what's on screen.

  // vehicle_* answers with no evaluationType/options of their own (plain
  // textAnswerField/answerRadioField fields on the Vehicle description
  // panel, not path.elements entries -- see renderVehicleDescription) --
  // map is for the 2 radio fields, whose stored value is a raw id.
  const VEHICLE_INFO_FIELDS = [
    { label: "Manufacturer", id: "vehicle_manufacturer" },
    { label: "Model", id: "vehicle_model" },
    { label: "Year", id: "vehicle_year" },
    { label: "VIN", id: "vehicle_vin" },
    { label: "Car homologation year", id: "vehicle_homologation_year" },
    { label: "Vehicle weight", id: "vehicle_weight", isWeight: true },
    { label: "Drive configuration", id: "vehicle_drive_side", map: { lhd: "Left-hand drive", rhd: "Right-hand drive" } },
    { label: "Occupants", id: "vehicle_codriver", map: { no: "Driver only", yes: "Driver + Codriver" } },
    { label: "Certificate number", id: "vehicle_certificate_number", logbookOnly: true },
    { label: "Logbook number", id: "vehicle_logbook_number", logbookOnly: true },
  ];
  // The sanctioning body and logbook details belong to the logbook app's
  // report only -- a rollcage assessment has neither (a saved rollcage may
  // still carry them, e.g. one imported from a logbook).
  function buildReportVehicleLines() {
    const lines = [{ label: "Vehicle / entry name", value: state.vehicle.name || "(unnamed)" }];
    if (CFG.logbook) {
      lines.push({ label: "Sanctioning body", value: (RULES[state.vehicle.org] || {}).orgFullName || state.vehicle.org });
      if (state.vehicle.logbookDate) lines.push({ label: "Logbook issue date", value: state.vehicle.logbookDate });
    }
    VEHICLE_INFO_FIELDS.forEach(({ label, id, map, isWeight, logbookOnly }) => {
      if (logbookOnly && !CFG.logbook) return;
      const v = getAnswer(id).value;
      if (isWeight) {
        if (v && typeof v === "object" && v.value !== "" && v.value != null) lines.push({ label, value: v.value + " " + (v.unit || "kg") });
        return;
      }
      if (v) lines.push({ label, value: (map && map[v]) || v });
    });
    return lines;
  }

  // Resolves the 2 fixed vehicle-photo slots (see renderVehiclePhotoSlot)
  // into report-ready {label, dataUrl} pairs, skipping any empty slot --
  // rendered at the end of the cover/vehicle-description section.
  async function buildReportVehiclePhotos() {
    const slots = [["front", "3/4 Front"], ["rear", "3/4 Rear"]];
    const out = [];
    for (const [key, label] of slots) {
      const photo = state.vehiclePhotos[key];
      if (!photo) continue;
      const rec = await getPictureRecord(photo.id).catch(() => null);
      if (rec && rec.photo) out.push({ label, dataUrl: rec.photo });
    }
    return out;
  }

  // Generic per-cell value formatter for a table row, reusing the same
  // col.type/col.options conventions every table element already uses
  // (tableCellStatus, renderTableElement) -- a "boolean"/"radio"/"select"
  // cell resolves to its label, a length/area dim field ({val,unit}) joins
  // its two parts, anything else is used as-is.
  function reportCellValue(col, answer) {
    const v = answer.value;
    if (v === "" || v === undefined || v === null) return "";
    if (col.type === "boolean") return v === "yes" ? "Yes" : v === "no" ? "No" : String(v);
    if (col.type === "radio" || col.type === "select") {
      const opt = (col.options || []).find((o) => o.id === v);
      return opt ? opt.label : String(v);
    }
    // "length"/"area" cells store {value, unit} (renderTableCellInput) --
    // NOT {val, unit} (that shape is tubing3's own diameter/thickness sub-
    // fields, a different convention this same codebase also uses). Some
    // older saves still have a cell in that {val, unit} shape from before
    // "length"/"area" got their own convention -- fall back to `val` so
    // those don't render as "[object Object]" (the exact bug this whole
    // branch was added to fix in the first place) instead of quietly
    // handling only newly-entered answers.
    if (col.type === "length" || col.type === "area") {
      if (v == null) return "";
      const raw = v.value !== undefined && v.value !== "" ? v.value : v.val;
      if (raw === "" || raw == null) return "";
      const unitLabel = col.type === "area" ? (v.unit === "in2" ? "in²" : "cm²") : v.unit || "mm";
      return raw + " " + unitLabel;
    }
    return String(v);
  }
  function buildReportRow(elm) {
    const answer = getAnswer(elm.id);
    if (elm.evaluationType === "table") {
      if (quickCheckActive(elm)) {
        return { kind: "table", label: elm.name, subRows: [{ label: "All rows", value: quickCheckDef(elm).report }] };
      }
      const subRows = [];
      resolveRows(elm).forEach((row) => {
        elm.columns.forEach((col) => {
          if (col.optional) return;
          const cellAnswer = getAnswer(tableCellId(elm, row, col));
          const value = reportCellValue(col, cellAnswer);
          if (!value) return; // skip genuinely blank cells so the report stays readable
          subRows.push({ label: row.label + (elm.columns.length > 1 ? " — " + col.label : ""), value });
        });
      });
      return { kind: "table", label: elm.name, subRows };
    }
    return { kind: "element", label: elm.name, value: answer.value ? elementSummary(elm, answer) : "" };
  }
  function buildReportParts(path) {
    const { phases, usedPhases } = computeUsedPhases(path);
    return usedPhases
      // Only the checklist's own parts: Logbook (see buildReportLogbook),
      // Vehicle & pictures and the Frog Safety score have no element cards.
      .filter((p) => phases[p])
      .map((p) => {
        const byCategory = {};
        phases[p].forEach((elm) => { (byCategory[elm.category] = byCategory[elm.category] || []).push(elm); });
        const categories = Object.keys(byCategory).map((cat) => ({ name: cat, rows: byCategory[cat].map(buildReportRow) }));
        return { phaseLabel: PHASE_LABELS[p], categories };
      });
  }
  // The report's compliance page: none without a sanctioning body; a
  // PassTech body's rollover checks; or a full-checklist body's verdict.
  function buildReportLogbook(path) {
    const rules = RULES[state.vehicle.org];
    if (rules && rules.passTech) {
      const pt = rules.passTech;
      const { checks } = evaluatePassTechRollover(pt);
      const verdict = passTechVerdict(pt, checks);
      const checked = checks.filter((c) => c.status !== "manual");
      const line = (c) => c.label + " -- " + c.detail;
      return {
        verdictLabel: verdict.label,
        verdictDetail: "Checked against " + pt.bodyName + " " + pt.disciplineName + "'s rollover protection rule (imported from PassTech, reviewed " + pt.lastReviewed + ").",
        verdictLevel: verdict.level,
        countLabel: "Checked items met",
        requiredTotal: checked.length,
        requiredSatisfied: checked.filter((c) => c.status === "pass").length,
        failures: checks.filter((c) => c.status === "fail").map(line),
        unresolved: checks.filter((c) => c.status === "pending").map(line),
        advisories: checks.filter((c) => c.status === "manual").map(line),
        advisoriesLabel: "To check manually",
      };
    }
    if (!rules || rules.agnostic) return null; // incl. documentation-only bodies
    const results = computeResults(compliancePath(path));
    return {
      verdictLabel: results.verdict.label,
      verdictDetail: results.verdict.detail,
      verdictLevel: results.verdict.level,
      requiredTotal: results.requiredTotal,
      requiredSatisfied: results.requiredSatisfied,
      failures: results.failures.map((e) => e.name),
      unresolved: results.unresolved.map((e) => e.name),
      advisories: results.advisories.map((e) => e.name),
    };
  }
  function buildReportSafetyScore(path) {
    const { rows, totalPoints, ratedRows, violations, noLayout } = computeSafetyScoreRows(path);
    const missing = noLayout ? [] : scoreMissingInfo(path);
    return {
      provisional: missing.length > 0,
      missing: missing.map(({ phase, items }) => PHASE_LABELS[phase] + ": " + items.length + " item" + (items.length === 1 ? "" : "s") + " missing"),
      rows: rows.map((r) => ({ label: r.label, valueText: r.valueText, tier: r.tier, points: r.points })), totalPoints, ratedRows,
      warning: violations ? VIOLATION_WARNING + " (" + violations + " violation" + (violations === 1 ? "" : "s") + ")." : null,
    };
  }
  // Groups pictures by category (PICTURE_CATEGORIES, defined below) in that
  // same array's order, so the report's picture pages are organized the
  // same way as the on-screen Pictures section: overview, main rollbar,
  // backstay, roof, then doors. Empty categories are skipped entirely.
  async function buildReportPictures(path) {
    const byCategory = {};
    for (const pic of state.pictures) {
      const rec = await getPictureRecord(pic.id).catch(() => null);
      const tags = pic.elements.map((tag) => {
        const target = resolvePictureTagTarget(path, tag.elementId);
        if (!target) return tag.elementId;
        return tag.value ? target.name + ": " + elementSummary(target, { value: tag.value }) : target.name;
      });
      const categoryId = pictureCategoryFor(pic);
      (byCategory[categoryId] = byCategory[categoryId] || []).push({ photoDataUrl: rec && rec.photo, screenshotDataUrl: rec && rec.screenshot, tags });
    }
    return PICTURE_CATEGORIES
      .filter((cat) => byCategory[cat.id] && byCategory[cat.id].length)
      .map((cat) => ({ categoryLabel: cat.label, pictures: byCategory[cat.id] }));
  }

  // Repaint timing after setOrbit() turns out not to be reliably fast (or
  // even reliably rAF-driven -- observed taking noticeably longer than one
  // frame in some environments) -- rather than guess a fixed delay long
  // enough everywhere, poll toDataURL() itself until it actually differs
  // from the pre-move capture, proving a real repaint happened, with a
  // capped number of attempts (plain setTimeout, not requestAnimationFrame,
  // since rAF can be paused outright while the tab/pane isn't visible and
  // would hang this indefinitely).
  async function waitForCanvasRepaint(canvas, priorDataUrl) {
    for (let i = 0; i < 15; i++) {
      await new Promise((resolve) => setTimeout(resolve, 120));
      const current = canvas.toDataURL("image/png");
      if (current !== priorDataUrl) return current;
    }
    return canvas.toDataURL("image/png"); // gave up -- whatever's there is better than hanging forever
  }
  // 5 orbit presets spanning the model so every side of the cage shows up
  // somewhere in the report -- theta/phi straight from cage_view.js's own
  // orbit convention (see setOrbit's comment there: Z is up, phi=0 looks
  // straight down, phi=90deg is a level view). The two three-quarter labels
  // are deliberately generic ("View" + a rough position) rather than
  // claiming a specific "front"/"rear" -- this model's own front/rear
  // orientation isn't established anywhere in code, so guessing it here
  // risked mislabeling. Left/right, unlike front/rear, IS established --
  // confirmed by comparing "Left door bar ... 253-9.stl"/"Right door bar
  // ... 253-9.stl"'s own world-space bounding boxes (left sits at the
  // lower value on the axis that differs between them) against which
  // theta actually renders each one large and unoccluded -- theta=-90deg
  // shows the left door bar prominently, theta=+90deg the right one. A true
  // profile (phi=90deg, not the 3/4 views' 45deg) is what actually shows
  // the door/roof-bar junction gussets clearly on each side.
  const REPORT_ANGLES = [
    { label: "Three-quarter view A", theta: Math.PI / 4, phi: Math.PI / 4 },
    { label: "Three-quarter view B", theta: (3 * Math.PI) / 4, phi: Math.PI / 4 },
    { label: "Left side view", theta: -Math.PI / 2, phi: Math.PI / 2 },
    { label: "Right side view", theta: Math.PI / 2, phi: Math.PI / 2 },
    { label: "Top-down view", theta: Math.PI / 4, phi: 0.2 },
  ];
  // Captures a clean screenshot of the live 3D model at each REPORT_ANGLES
  // orbit -- ghost bars and the driver/co-driver hidden throughout, per the
  // user's request, using the same toggles the header's own "Hide ghost
  // bars"/"Hide driver" buttons already drive (state.showGhostBars/
  // showDriver), a white background (less ink than the app's own dark
  // theme when printed), and the SAME canvas.toDataURL() technique the
  // picture-tagging "Select element" screenshot capture already uses (see
  // finishPictureSelectMode). Restores the viewer to exactly how it was
  // (toggles + background + camera) once done, so generating a report
  // never leaves the live view in a different state than before.
  async function captureReportAngles() {
    if (!window.CageView) return [];
    const canvas = document.querySelector("#cageViewerContainer canvas");
    if (!canvas) return [];
    const prevGhost = state.showGhostBars;
    const prevDriver = state.showDriver;
    state.showGhostBars = false;
    state.showDriver = false;
    window.CageView.setBackground(0xffffff); // white -- less ink than the app's dark theme when the report is printed
    syncCageView();
    let lastDataUrl = await waitForCanvasRepaint(canvas, canvas.toDataURL("image/png"));
    const shots = [];
    for (const angle of REPORT_ANGLES) {
      window.CageView.setOrbit(angle.theta, angle.phi, 0);
      lastDataUrl = await waitForCanvasRepaint(canvas, lastDataUrl);
      shots.push({ label: angle.label, dataUrl: lastDataUrl });
    }
    state.showGhostBars = prevGhost;
    state.showDriver = prevDriver;
    window.CageView.resetBackground();
    syncCageView();
    window.CageView.resetView();
    return shots;
  }

  // Every field appendLogbookFields() captures for the actual logbook
  // paperwork (sanctioning body, homologation route, certificate #, owner/
  // builder/inspector contact info, logbook issue date/number, notes) --
  // most of these already show up individually in buildReportVehicleLines
  // (cover page), but the "Logbook application PDF" (generateLogbookApp
  // licationPdf) wants them all grouped in their own section too, since
  // that's the one meant to actually accompany a real logbook application.
  // Field order mirrors appendLogbookFields' own top-to-bottom form order.
  function buildReportLogbookApplicationDetails(path) {
    const orgRules = RULES[state.vehicle.org];
    const lines = [{ label: "Sanctioning body", value: orgRules.orgFullName }];
    const routeElm = path.elements.find((e) => e.id === "homologation_route");
    const routeAnswer = getAnswer("homologation_route");
    if (routeElm && routeAnswer.value) {
      const opt = (routeElm.options || []).find((o) => o.id === routeAnswer.value);
      lines.push({ label: routeElm.name, value: opt ? opt.label + (opt.note ? " -- " + opt.note : "") : routeAnswer.value });
    }
    const cert = getAnswer("vehicle_certificate_number").value;
    if (cert) lines.push({ label: "Certificate #, ASN", value: cert });
    LOGBOOK_OWNER_FIELDS.concat(LOGBOOK_BUILDER_FIELDS).concat(LOGBOOK_INSPECTOR_FIELDS).forEach(([label, id]) => {
      const v = getAnswer(id).value;
      if (v) lines.push({ label, value: v });
    });
    const inspectionNotes = getAnswer("vehicle_inspection_notes").value;
    if (inspectionNotes) lines.push({ label: "Inspection notes", value: inspectionNotes });
    if (state.vehicle.logbookDate) lines.push({ label: "Logbook issue date", value: state.vehicle.logbookDate });
    const logbookNumber = getAnswer("vehicle_logbook_number").value;
    if (logbookNumber) lines.push({ label: "Logbook number", value: logbookNumber });
    const notes = getAnswer("vehicle_description_notes").value;
    if (notes) lines.push({ label: "Notes", value: notes });
    return lines;
  }

  async function buildReportHomologationPhotos() {
    const out = [];
    for (const p of state.homologationPhotos) {
      const rec = await getPictureRecord(p.id).catch(() => null);
      if (rec && rec.photo) out.push(rec.photo);
    }
    return out;
  }

  // Shared by both PDF buttons -- everything the plain "PDF report" needs;
  // generateLogbookApplicationPdf() below adds its own extra section on top
  // rather than re-deriving any of this.
  async function buildPdfReportData() {
    const path = RULES[state.vehicle.org].paths[state.pathId];
    const angleImages = await captureReportAngles();
    const pictures = await buildReportPictures(path);
    const vehiclePhotos = await buildReportVehiclePhotos();
    return {
      generatedAt: new Date().toLocaleString(),
      buildNumber: window.BUILD_NUMBER || "",
      vehicleLines: buildReportVehicleLines(),
      vehiclePhotos,
      angleImages,
      parts: buildReportParts(path),
      logbook: buildReportLogbook(path),
      pictures,
      safetyScore: buildReportSafetyScore(path),
    };
  }

  async function runPdfGeneration(buildExtra) {
    if (!state.pathId || !RULES[state.vehicle.org] || !RULES[state.vehicle.org].paths[state.pathId]) return;
    if (!window.jspdf || !window.PdfReport) {
      alert("PDF report library failed to load -- check your connection and reload the page.");
      return;
    }
    state.pdfReportStatus = "generating";
    render();
    try {
      const data = await buildPdfReportData();
      await buildExtra(data);
      window.PdfReport.generate(data);
    } catch (e) {
      console.error("PDF report generation failed", e);
      alert("Report generation failed: " + e.message);
    } finally {
      state.pdfReportStatus = "idle";
      render();
    }
  }

  // The logbook app's report also carries the logbook paperwork, the
  // homologation papers (for a homologated cage) and every event entry.
  function generatePdfReport() {
    return runPdfGeneration(async (data) => {
      data.filename = (state.vehicle.name || NOUN) + "-report.pdf";
      data.title = CFG.pdfTitle;
      if (!CFG.logbook) return;
      const path = RULES[state.vehicle.org].paths[state.pathId];
      data.logbookApplicationDetails = buildReportLogbookApplicationDetails(path);
      if (getAnswer("homologation_route").value === "homologated") {
        data.homologationPhotos = await buildReportHomologationPhotos();
      }
      data.events = await buildReportEvents();
    });
  }

  // Rendered into the sticky 3D-viewer panel (above the Part dropdown)
  // rather than #app, so the rollcage name and its actions stay reachable
  // however far down the checklist the user has scrolled.
  function renderSessionBar(holder) {
    holder.innerHTML = "";
    const nameInput = el("input", {
      type: "text",
      class: "session-bar-name-input",
      placeholder: "Name this " + NOUN + "...",
      value: state.vehicle.name,
      oninput: (e) => {
        state.vehicle.name = e.target.value;
        markDirty();
      },
    });

    holder.appendChild(
      el("div", { class: "session-bar" }, [
        el("div", { class: "session-bar-group" }, [
          el("label", { for: "rollcageNameInput" }, [NOUN_CAP + " name: "]),
          Object.assign(nameInput, { id: "rollcageNameInput" }),
          // Saving happens in the library now -- this keeps unsaved work visible.
          // A shortcut to where Save is now: the library's "Currently editing".
          // (With an app's own library -- setLibraryHandler -- the tag saves it here.)
          state.dirty ? el("button", { type: "button", class: "session-bar-unsaved", title: libraryHandler ? "Save it on this device" : "Open the " + CFG.libraryName + " to save it", onclick: () => (libraryHandler ? saveWithFlash() : openLibraryButton()) }, [libraryHandler ? "Unsaved changes — Save" : "Unsaved changes"]) : null,
        ]),
        el("div", { class: "session-bar-group" }, [
          el("button", { class: "btn small secondary", title: "Save, Save as, PDF report and your saved " + NOUN + "s", onclick: openLibraryButton }, [CFG.libraryName]),
          // A toggle: filled while the model shows, outlined while hidden --
          // none on a wide screen, where the model always has its own column.
          isWideLayout() ? null : el("button", {
            class: "btn small" + (state.showModel ? "" : " secondary"), "aria-pressed": state.showModel ? "true" : "false",
            title: state.showModel ? "Hide the 3D model" : "Show the 3D model",
            onclick: () => { state.showModel = !state.showModel; if (window.CageView && window.CageView.setVisible) window.CageView.setVisible(state.showModel); render(); },
          }, ["3D Model"]),
        ]),
      ])
    );
  }

  // confirmed: the caller already asked (the logbook app's own warnings).
  function deleteSavedRollcage(sessionId, confirmed) {
    const s = loadAll()[sessionId];
    if (!s) return;
    const name = s.vehicle.name || "this unnamed " + NOUN;
    if (!confirmed && !confirm('Delete "' + name + '"? This removes it from your saved ' + NOUN + 's and can\'t be undone.')) return;
    const all = loadAll();
    delete all[sessionId];
    localStorage.setItem(ownKey(STORAGE_KEY), JSON.stringify(all));
    libraryChanged();
    deletePictureRecord(sessionThumbId(sessionId));
    // Its photos too (each saved rollcage has its own copies -- see
    // cloneStoredPicture; the open one is replaced by a blank one below).
    mapSessionPictureIds(s, (id) => { if (id) deletePictureRecord(id); return id; });
    state.librarySelectedId = null;
    // The open rollcage no longer exists as a save -- start a blank one
    // rather than leaving an orphan that a later Save would silently revive.
    if (sessionId === state.sessionId) startNew();
    else render();
  }

  // Both dialogs share #modalHolder; the unsaved-changes one is appended
  // last, so it sits on top when opened from inside the library.
  function renderModals(holder) {
    // Every render rebuilds the dialogs, which would reset a scrolled one
    // (e.g. the library, when a card is selected) back to its top -- each
    // overlay's scroll is kept, keyed by its dialog.
    const overlayKey = (o) => { const d = o.firstElementChild; return (d && (d.id || d.getAttribute("aria-label") || d.className)) || o.className; };
    const scrolled = {};
    [...holder.children].forEach((o) => { if (o.scrollTop) scrolled[overlayKey(o)] = o.scrollTop; });
    renderModalsInto(holder);
    [...holder.children].forEach((o) => { const top = scrolled[overlayKey(o)]; if (top) o.scrollTop = top; });
  }
  function renderModalsInto(holder) {
    holder.innerHTML = "";
    renderLibrary(holder);
    renderUnsavedDialog(holder);
    renderSaveAsDialog(holder);
    renderPrintDialog(holder);
    // Before the media viewer, so a photo opened from it shows on top.
    renderCoveragePictureDialog(holder);
    renderBatchAnalysisDialog(holder);
    renderMediaViewer(holder);
    renderVideoFrameViewer(holder);
    renderWhatsNew(holder);
    renderTour(holder);
  }

  // ---- "How it works" tours ---------------------------------------------
  // Same shape as PassTech's TutorialModal: a spotlight on one element at a
  // time with a short callout (step count, Next/Done, Exit the tutorial).
  // A step whose target isn't on the page right now (e.g. no photos yet)
  // points at its fallback instead, or is skipped if that's missing too.
  // A step's text may be a function -- evaluated when shown, for text that
  // names a Part (partName is defined further down this file).
  const TOUR_STEP_3D = { target: "cageViewerContainer", text: "The live 3D model shows the cage as you answer, in the view of the part you're on (design, tube size, constraints or welds). Click a bar to jump to its question; double-click it to cycle through its designs. Drag to rotate, scroll to zoom, shift+drag to pan. Reset, Ghost bars and Occupants sit on the model (filled = on); \"3D Model\" above hides it." };
  const TOUR_STEP_LAYOUT = { target: "section-main_structure_layout", onEnter: () => { state.activeTab = 1; }, text: () => "Start " + partName(1) + " with the base structure layout, then work down the design choices -- each answer lights up on the model." };
  const TOUR_STEP_SCORE = { target: "cageViewerSafetyScore", fallback: "cageViewerContainer", text: "Once a layout is picked, the Frog Safety score appears on the model. It rates the design against FIA Article 253's guidelines -- or, for a body whose rollover rules come from PassTech (road racing, drag, HPDE...), against that body's own -- click it for the details. Each row links to its question, and unsafe designs explain why, some with a photo or video." };
  const TOUR_STEP_PICTURES = { target: "pictures-panel", onEnter: () => { state.activeTab = PICTURES_PHASE; state.picturesExpanded = true; }, text: () => "Add photos of the cage in Pictures (" + partName(PICTURES_PHASE) + "): tag which designs each one shows on the 3D model, or let AI analysis (beta) suggest them. Pictures has its own \"How it works\" tour." };
  // Every tour starts in the library -- where a first-time user picks a
  // template to play with (see boot) -- then carries on over the open cage.
  // The tour's example cage: the full FIA Article 253 design template.
  const tourTemplate = () => (window.ROLLCAGE_TEMPLATES || []).find((t) => t.templateId === "rally-cage-double-v") || (window.ROLLCAGE_TEMPLATES || [])[0];
  const TOUR_LIBRARY_STEPS = [
    {
      target: "library-templates", fallback: "library-dialog",
      onEnter: () => { state.libraryOpen = true; state.libraryTemplatesOnly = false; state.librarySelectedId = null; state.libraryTab = "design"; },
      text: () => "Start here, in the " + CFG.libraryName + ": the design templates below are complete example cages -- open one to explore the tool right away. Your own saved " + NOUN + "s are in their own tab.",
    },
    {
      target: "library-selected", fallback: "library-dialog",
      onEnter: () => { state.libraryOpen = true; state.libraryTemplatesOnly = false; const t = tourTemplate(); state.librarySelectedId = t ? TEMPLATE_SELECTION_PREFIX + t.templateId : null; if (t) state.libraryTab = t.group || "design"; },
      text: "Select a card to see what you can do with it: start from a template, or load, export or delete one of your saved " + NOUN + "s.",
    },
    {
      target: "library-top-actions", fallback: "library-dialog",
      onEnter: () => { state.libraryOpen = true; state.libraryTemplatesOnly = false; },
      text: "Or start a blank " + NOUN + " from scratch, or import one from a file.",
    },
  ];
  // Leaving the library: on a first visit (nothing open yet), carry on over
  // the example cage so the rest of the tour has a real cage to show --
  // dropped again when the tour ends (tourDropSample), unless it was saved.
  function tourLeaveLibrary() {
    state.libraryOpen = false;
    const t = tourTemplate();
    if (t && !state.dirty && !getAnswer("main_structure_layout").value) { startFromTemplate(t); state.tourSample = state.sessionId; }
  }
  function tourDropSample() {
    const sample = state.tourSample;
    state.tourSample = null;
    if (sample && state.sessionId === sample && !loadAll()[sample]) startNew();
  }
  const ROLLCAGE_APP_TOUR = {
    intro: {
      title: "How the Rollcage assessment tool works",
      text: "Describe a roll cage once -- its design, tubing, installation and welds -- and the tool builds a live 3D model of it, rates its safety with the Frog Safety score, and can check it against the rules of the sanctioning body you race with. Here's a quick tour of the main features.",
    },
    onStart: () => { state.tourReturnTab = state.activeTab; state.activeTab = 1; },
    // Ends clean: the example cage gone, back in the library to pick one.
    onEnd: () => {
      tourDropSample();
      state.activeTab = state.tourReturnTab || 1;
      state.libraryOpen = true; state.libraryTemplatesOnly = false; state.librarySelectedId = null;
    },
    steps: TOUR_LIBRARY_STEPS.concat([
      { target: "sessionBarHolder", onEnter: tourLeaveLibrary, text: "Name your rollcage here. The Rollcage library (where you just were) is where you save it in this browser, make a copy (Save as), print a PDF report, and find your saved cages and the templates." },
      { target: "cageViewerPartDropdown", text: () => "The checklist is split into parts: the vehicle and its pictures, rollcage design (bars and gussets), tubing, installation constraints (angles, distances...), welds, seats and belts, sanctioning body compliance (" + partName(LOGBOOK_PHASE) + "), and the Frog Safety score (" + partName(SAFETY_PHASE) + "). Switch parts here -- it stays at hand while you scroll." },
      TOUR_STEP_3D,
      TOUR_STEP_LAYOUT,
      TOUR_STEP_SCORE,
      TOUR_STEP_PICTURES,
      {
        target: "compliance-panel",
        onEnter: () => { state.activeTab = LOGBOOK_PHASE; state.resultsExpanded = true; },
        text: () => partName(LOGBOOK_PHASE) + " checks the cage against a sanctioning body's rules. None is selected by default, so the checklist just records the design -- pick FIA, a rally body (new construction or grandfathered rules), or one of 42 other bodies' rollover protection rules (road racing, HPDE, autocross, drag racing...) to check compliance.",
      },
      {
        target: "headerHelpLinks",
        onEnter: () => { state.activeTab = 1; },
        text: "Take this tour again any time with How it works, or read the User manual for every part in detail. Want to see it in action? The YouTube logo plays the Rollcage assessment tool tutorial video. Tip: you can install this app on your phone -- Android (Chrome): menu ⋮ > Install app; iPhone (Safari): Share > Add to Home Screen.",
      },
    ]),
  };
  const LOGBOOK_APP_TOUR = {
    intro: {
      title: "How Digital logbooks work",
      text: "A digital logbook replaces a car's paper logbook: the car and its sanctioning body, the documented roll cage -- with a live 3D model -- and an entry for every event it enters, with its tech inspection result and any rollcage damage. Here's a quick tour of the main features.",
    },
    onStart: () => { state.tourReturnTab = state.activeTab; state.activeTab = LOGBOOK_PHASE; state.resultsExpanded = true; },
    onEnd: () => { tourDropSample(); if (!state.libraryOpen) state.activeTab = state.tourReturnTab || LOGBOOK_PHASE; },
    steps: TOUR_LIBRARY_STEPS.concat([
      { target: "sessionBarHolder", onEnter: tourLeaveLibrary, text: "Name the logbook here. The Logbook library (where you just were) is where you save it in this browser, make a copy (Save as), print the whole logbook as a PDF, and find your saved logbooks and the cage templates." },
      { target: "compliance-panel", onEnter: () => { state.activeTab = LOGBOOK_PHASE; state.resultsExpanded = true; }, text: () => partName(LOGBOOK_PHASE) + " is the logbook itself: the vehicle, its sanctioning body (and whether the cage meets its rules), and the logbook details -- owner, builder, inspector, logbook number." },
      { target: "logbook-events", fallback: "compliance-panel", text: "Add an entry for every event the car enters: event name and date, driver, the tech inspection result with any notes, and the scrutineer and chief scrutineer. If the car crashed, note it -- and for rollcage damage, add photos and mark the damaged parts on the 3D model." },
      { target: "cageViewerPartDropdown", text: () => "The other parts document the roll cage itself, " + partName(1) + " through " + partName(SEATS_PHASE) + ": design choices, tubing, installation, welds, seats and belts. Switch parts here -- it stays at hand while you scroll." },
      TOUR_STEP_3D,
      TOUR_STEP_LAYOUT,
      TOUR_STEP_SCORE,
      TOUR_STEP_PICTURES,
      {
        target: "headerHelpLinks",
        onEnter: () => { state.activeTab = LOGBOOK_PHASE; },
        text: "Take this tour again any time with How it works. Want to see it in action? The YouTube logo plays the Rollcage assessment tool tutorial video. Tip: you can install this app on your phone -- Android (Chrome): menu ⋮ > Install app; iPhone (Safari): Share > Add to Home Screen.",
      },
    ]),
  };
  const TOURS = {
    // First-visit tour of the main features (auto-started once, see boot;
    // "How it works" in the header reruns it).
    app: CFG.logbook ? LOGBOOK_APP_TOUR : ROLLCAGE_APP_TOUR,
    pictures: {
      onStart: () => { state.activeTab = PICTURES_PHASE; state.picturesExpanded = true; },
      steps: [
        { target: "pictures-panel", text: "Photos help document the cage -- they're saved with this " + NOUN + " and included in the PDF report. Nothing here changes the checklist by itself." },
        { target: "pictures-video", text: "Video walk-around (beta): record a slow walk-around of the car and its cage, and every clear frame is pulled out of it. Some are preselected, spread over the whole video. Mark the best outside shots as the 3/4 front and 3/4 rear vehicle pictures, discard the other outside frames and duplicates, and the rest are added as rollcage pictures to be sorted. A video shows how the bars connect and which side is which; close-up photos are still best for gussets, feet and welds." },
        { target: "pictures-vehicle", text: "Vehicle pictures: one 3/4 front and one 3/4 rear shot of the car itself -- from the walk-around, or uploaded here directly." },
        { target: "pictures-autosort", text: "Rollcage pictures: not sure where a photo belongs? Bulk upload with automatic AI sorting (beta) takes up to 20 photos at once. Each one waits here until a vision model places it in a category below; one it can't place stays here for you to move." },
        { target: "pictures-cat-overview", text: "Overview is for whole-cage or blueprint shots -- front 3/4, rear 3/4, side, a diagram. It holds more photos than the close-up categories, since those are genuinely different views." },
        { target: "pictures-cat-main_rollbar", text: "Each close-up category holds a few photos of one specific area, so AI analysis only has to consider the designs possible there -- a smaller, more accurate list than the whole cage." },
        { target: "tour-picture-move", fallback: "pictures-cat-overview", text: "Photo in the wrong spot? Use its \"Move to\" menu to put it in the right category." },
        { target: "tour-picture-edit", fallback: "pictures-cat-overview", text: "\"Edit rollcage elements\" lets you click parts of the 3D model to tag which design a photo shows. Clicking an area with more than one possible design cycles through its options, so you can pick the exact one before answering it in the checklist; double-click a door bar to add or remove a sill bar." },
        { target: "tour-picture-ai", fallback: "pictures-cat-overview", text: "\"AI analysis (beta)\" asks a vision model which designs a photo shows. It's far from reliable yet -- always check its suggestions." },
        { target: "pictures-compare", fallback: "pictures-panel", text: "Once photos are tagged (by hand or by AI analysis), \"Differences between pictures and current design\" lists where the pictures disagree with (or fill a gap in) the currently defined design -- pick which side to keep for each one." },
      ],
    },
  };
  // A tour with an intro opens on a centered slide first (step -1), like
  // PassTech's landing tour. A step's onEnter runs as it's reached (e.g. to
  // switch to the Part it points at); the tour's onEnd runs however it ends.
  function startTour(id) {
    const tour = TOURS[id];
    if (!tour) return;
    if (tour.onStart) tour.onStart();
    if (id === "app") { setWorkspaceShown(true); state.libraryOpen = true; state.libraryTemplatesOnly = false; state.librarySelectedId = null; }
    state.tour = { id, step: tour.intro ? -1 : 0 };
    if (!tour.intro && tour.steps[0].onEnter) tour.steps[0].onEnter();
    render();
  }
  function endTour() {
    const tour = state.tour && TOURS[state.tour.id];
    state.tour = null;
    if (tour && tour.onEnd) tour.onEnd();
    render();
  }
  function advanceTour() {
    const tour = TOURS[state.tour.id];
    if (state.tour.step >= tour.steps.length - 1) { endTour(); return; }
    state.tour.step++;
    const step = tour.steps[state.tour.step];
    if (step.onEnter) step.onEnter();
    render();
  }
  // Only a target that is actually showing counts (e.g. the safety score
  // badge exists but stays hidden until a layout is picked).
  function tourTargetFor(step) {
    const shown = (id) => { const e = id && document.getElementById(id); return e && e.getClientRects().length ? e : null; };
    return shown(step.target) || shown(step.fallback) || null;
  }
  function renderTour(holder) {
    if (!state.tour) return;
    const tour = TOURS[state.tour.id];
    const steps = tour.steps;
    const index = state.tour.step;
    const total = steps.length + (tour.intro ? 1 : 0);
    if (index === -1 && tour.intro) {
      const nextBtn = el("button", { class: "btn tour-next", onclick: advanceTour }, ["Next"]);
      const overlay = el("div", { class: "modal-overlay tour-intro-overlay" }, [
        el("div", { class: "tour-callout tour-intro", role: "dialog", "aria-modal": "true", "aria-labelledby": "tourIntroTitle" }, [
          el("div", { class: "tour-callout-head" }, [
            el("h2", { id: "tourIntroTitle" }, [tour.intro.title]),
            el("button", { class: "btn small secondary", onclick: endTour }, ["Exit the tutorial"]),
          ]),
          el("img", { class: "tour-intro-logo", src: "images/favicon-192.png", alt: "" }),
          el("p", {}, [tour.intro.text]),
          nextBtn,
        ]),
      ]);
      holder.appendChild(overlay);
      requestAnimationFrame(() => nextBtn.focus());
      return;
    }
    const step = steps[index];
    if (!step) { state.tour = null; return; }
    const isLast = index === steps.length - 1;
    const next = advanceTour;
    const blocker = el("div", { class: "tour-blocker" });
    const spotlight = el("div", { class: "tour-spotlight" });
    const callout = el("div", { class: "tour-callout", role: "dialog", "aria-modal": "true" }, [
      el("div", { class: "tour-callout-head" }, [
        el("span", { class: "tour-step-count" }, ["Step " + (index + 1 + (tour.intro ? 1 : 0)) + " of " + total]),
        el("button", { class: "btn small secondary", onclick: endTour }, ["Exit the tutorial"]),
      ]),
      el("p", {}, [typeof step.text === "function" ? step.text() : step.text]),
      el("button", { class: "btn tour-next", onclick: next }, [isLast ? "Done" : "Next"]),
    ]);
    holder.appendChild(blocker);
    holder.appendChild(spotlight);
    holder.appendChild(callout);
    // Positioned once the page has been laid out (render() just rebuilt it).
    requestAnimationFrame(() => {
      const target = tourTargetFor(step);
      if (!target) { next(); return; }
      const viewer = document.querySelector(".cage-viewer-row");
      if (target.closest(".app-header")) {
        window.scrollTo({ top: 0, behavior: "instant" });
      } else if (!(viewer && viewer.contains(target)) && !target.closest(".workspace-side-viewer")) {
        // (A target inside the sticky viewer is always on screen -- no scroll.)
        const stickyH = viewer ? viewer.getBoundingClientRect().height : 0;
        const r0 = target.getBoundingClientRect();
        const room = window.innerHeight - stickyH;
        const top = window.pageYOffset + r0.top - stickyH - Math.max(12, (room - Math.min(r0.height, room * 0.6)) / 2 - 90);
        window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
      }
      positionTour();
      callout.querySelector(".tour-next").focus();
    });
  }
  function positionTour() {
    if (!state.tour || state.tour.step < 0) return;
    const step = TOURS[state.tour.id].steps[state.tour.step];
    const target = step && tourTargetFor(step);
    const spotlight = document.querySelector(".tour-spotlight");
    const callout = document.querySelector(".tour-callout");
    if (!target || !spotlight || !callout) return;
    const r = target.getBoundingClientRect();
    const pad = 8;
    Object.assign(spotlight.style, { top: r.top - pad + "px", left: r.left - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
    const w = Math.min(340, window.innerWidth - 16);
    callout.style.width = w + "px";
    callout.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px";
    const visTop = Math.max(r.top, 0), visBottom = Math.min(r.bottom, window.innerHeight);
    const spaceBelow = window.innerHeight - visBottom, spaceAbove = visTop;
    const minSpace = 220;
    callout.style.top = callout.style.bottom = "";
    if (spaceBelow < minSpace && spaceAbove < minSpace) callout.style.bottom = "8px";
    else if (spaceBelow >= spaceAbove) callout.style.top = visBottom + pad + 12 + "px";
    else callout.style.bottom = window.innerHeight - visTop + pad + 12 + "px";
  }
  window.addEventListener("resize", positionTour);
  window.addEventListener("scroll", positionTour, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.tour) endTour(); });

  // Full-size photo / embedded YouTube player (e.g. an unsafe design's
  // example -- see renderUnsafeExplanation), so it can be seen without
  // leaving the app. Click outside it or press Escape to close.
  function renderMediaViewer(holder) {
    const v = state.mediaViewer;
    if (!v) return;
    const close = () => { state.mediaViewer = null; render(); };
    // A gallery (the rollcage pictures -- see openPictureGallery): the
    // current one's photo, with previous / next arrows (and the keyboard's
    // left / right arrows), wrapping around. An entry is either a rollcage
    // picture ({picId}) or a plain image file ({image}, e.g. an unsafe
    // design's examples -- see renderUnsafeExplanation).
    const gallery = v.gallery && v.gallery.length ? v.gallery : null;
    if (gallery) {
      const cur = gallery[v.index] || gallery[0];
      if (cur.picId) loadPictureImage(cur.picId);
      v.image = cur.image || (pictureImageCache[cur.picId] || {}).photo || "";
      v.caption = cur.caption + " (" + (v.index + 1) + " of " + gallery.length + ")";
    }
    const step = (d) => { v.index = (v.index + d + gallery.length) % gallery.length; v.zoomed = false; render(); };
    const closeBtn = el("button", { class: "btn small secondary image-viewer-close", onclick: close }, ["Close"]);
    const media = v.video
      ? el("div", { class: "video-viewer-frame" }, [
          el("iframe", {
            src: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(v.video) + "?autoplay=1&rel=0",
            title: v.caption, allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
            referrerpolicy: "strict-origin-when-cross-origin",
          }),
        ])
      : el("img", {
          src: v.image, alt: v.caption,
          title: v.zoomed ? "Click to fit to the screen" : "Click to zoom in to full size",
          // Toggles full resolution (scroll around it) vs fit-to-screen.
          onclick: (e) => { e.stopPropagation(); v.zoomed = !v.zoomed; render(); },
        });
    const actions = [closeBtn];
    if (v.url) actions.unshift(el("a", { class: "btn small secondary", href: v.url, target: "_blank", rel: "noopener" }, [v.urlLabel || "Learn more ↗"]));
    if (v.video) actions.unshift(el("a", { class: "btn small secondary", href: "https://youtu.be/" + encodeURIComponent(v.video), target: "_blank", rel: "noopener" }, ["Open on YouTube"]));
    const arrow = (d, label, text) => el("button", {
      type: "button", class: "image-viewer-arrow " + (d < 0 ? "prev" : "next"), title: label, "aria-label": label,
      onclick: (e) => { e.stopPropagation(); step(d); },
    }, [text]);
    const many = gallery && gallery.length > 1;
    const overlay = el("div", { class: "modal-overlay image-viewer" + (v.video ? " video-viewer" : "") + (v.zoomed ? " zoomed" : ""), role: "dialog", "aria-modal": "true", "aria-label": v.caption }, [
      many ? arrow(-1, "Previous picture", "‹") : null,
      el("figure", { class: "image-viewer-figure" }, [
        v.image || v.video ? media : el("div", { class: "image-viewer-loading" }, ["Loading..."]),
        el("figcaption", {}, [v.caption + (v.video ? "" : " · click the image to " + (v.zoomed ? "fit it to the screen" : "zoom in") + (many ? " · ← / → for the other pictures" : ""))]),
        el("div", { class: "toolbar" }, actions),
      ]),
      many ? arrow(1, "Next picture", "›") : null,
    ]);
    overlay.addEventListener("click", (e) => { if (e.target === overlay || !v.video) close(); });
    overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
      else if (many && e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
      else if (many && e.key === "ArrowRight") { e.preventDefault(); step(1); }
    });
    holder.appendChild(overlay);
    closeBtn.focus({ preventScroll: true }); // (a zoomed photo stays at its top-left)
  }

  // A photo in the full-screen viewer (renderMediaViewer), opened fitted to
  // the screen -- click it there to zoom to full resolution.
  function openImageViewer(src, caption) {
    if (!src) return;
    state.mediaViewer = { image: src, caption: caption || "Photo", zoomed: false };
    render();
  }
  // Every rollcage picture in the viewer, in Part 1's order (waiting to be
  // sorted first, then each category), opened at this one -- the arrows
  // step through the others.
  function openPictureGallery(picId) {
    const order = [UNSORTED_PICTURES].concat(PICTURE_CATEGORIES.map((c) => c.id));
    const pics = state.pictures.slice().sort((a, b) => order.indexOf(a.category || "overview") - order.indexOf(b.category || "overview"));
    if (!pics.length) return;
    const gallery = pics.map((p) => ({ picId: p.id, caption: (p.category === UNSORTED_PICTURES ? "Waiting to be sorted" : pictureCategoryDef(p.category).label) + " photo" }));
    const index = Math.max(0, pics.findIndex((p) => p.id === picId));
    state.mediaViewer = { gallery, index, zoomed: false };
    render();
  }

  // ---- 3D print: the cage as a .3mf (print_3mf.js) ------------------------
  // From the library: a saved rollcage's tubes (cage_view.js printParts, its design shown on the
  // model for a moment), scaled down -- the dialog says how big it prints, and downloads the file.
  // state.printDialog: { scale (1:scale), title, parts }.
  const PRINT_SCALES = [5, 8, 10, 12, 15, 20, 25];
  const PRINT_PLATE_MM = 256; // a Bambu X1 / P1 / A1 plate (an A1 mini's is 180)
  function printModelSize(parts) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    parts.forEach((p) => { for (let i = 0; i < p.positions.length; i += 3) for (let k = 0; k < 3; k++) { const v = p.positions[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; } });
    return [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  }
  // A part's name in the slicer: its model part's ("Main diagonal 1"), with its FIA 253 drawing --
  // from the name, else from the design picked for the checklist item it belongs to.
  function printPartName(file) {
    let name = file.replace(/\.(stl|virtual)$/i, "").replace(/_/g, " ").replace(/\s+/g, " ").replace(/\s*-\s*(253-\d+[a-z]?)$/i, " ($1)").trim();
    const elmId = CAGE_FILE_OWNER[file];
    const value = elmId && (getAnswer(elmId) || {}).value;
    const drawing = typeof value === "string" && (value.match(/^253-\d+[a-z]?/i) || [])[0];
    if (drawing && name.indexOf(drawing) < 0) name += " (" + drawing + ")";
    return name;
  }
  // current: the rollcage open (unsaved changes included), not a saved one.
  function openPrintDialog(cage, current) {
    const named = (list) => list.map((p) => Object.assign(p, { name: printPartName(p.file) }));
    // The tubes and, to add if asked, the occupants -- both taken now. (Named while its own answers
    // are in place: the drawing numbers are its choices.)
    const [parts, occupantParts] = window.CageView && window.CageView.printParts
      ? withCageOnModel(cage, () => [named(window.CageView.printParts()), named(window.CageView.printParts(true))], true)
      : [[], []];
    state.printDialog = { scale: 10, title: ((cage.vehicle && cage.vehicle.name) || "").trim() || "Rollcage", parts, occupantParts, occupants: false, current: !!current };
    render();
  }
  const printedParts = (dlg) => (dlg.occupants ? dlg.parts.concat(dlg.occupantParts) : dlg.parts);
  async function downloadPrintModel(scale) {
    const { title } = state.printDialog;
    const parts = printedParts(state.printDialog);
    if (!parts.length || !window.Print3MF) return;
    state.printDialog.busy = true;
    render();
    try {
      const blob = await window.Print3MF.build(parts, { title, scale: 1 / scale, application: CFG.appName });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = title.replace(/[\/:*?"<>|]+/g, "-") + " 1-" + scale + ".3mf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      state.printDialog = null;
    } catch (e) {
      state.printDialog.busy = false;
      state.printDialog.error = "Couldn't make the file: " + ((e && e.message) || e);
    }
    render();
  }
  function renderPrintDialog(holder) {
    const dlg = state.printDialog;
    if (!dlg) return;
    const cancel = () => { state.printDialog = null; render(); };
    const parts = printedParts(dlg);
    const size = parts.length ? printModelSize(parts).map((d) => d / dlg.scale) : null;
    const tooBig = size && Math.max(size[0], size[1]) > PRINT_PLATE_MM;
    const dialog = el("div", { class: "load-dialog confirm-dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "printDialogTitle" }, [
      el("h2", { id: "printDialogTitle" }, ["3D print " + dlg.title]),
    ].concat(dlg.parts.length
        ? [
            el("p", {}, ["A .3mf file for Bambu Studio (or PrusaSlicer, OrcaSlicer, Cura): its " + parts.length + " parts " + (dlg.current ? "as it is now" : "as last saved") + ", as one object -- each part its own, named, in its color. Ghost bars aren't included."]),
            dlg.occupantParts.length
              ? el("label", { class: "print-occupants" }, [
                  el("input", { type: "checkbox", checked: dlg.occupants, onchange: (e) => { dlg.occupants = e.target.checked; render(); } }),
                  " Include the occupants -- the driver" + (dlg.occupantParts.some((p) => /^Codriver/.test(p.file)) ? " and codriver" : "") + ", with their seats" +
                    (dlg.occupants ? " (they print inside the cage: they need supports, and can't be taken out after)" : ""),
                ])
              : null,
            el("label", { class: "print-scale" }, ["Scale ",
              el("select", { onchange: (e) => { dlg.scale = Number(e.target.value); render(); } },
                PRINT_SCALES.map((s) => el("option", { value: String(s), selected: s === dlg.scale }, ["1:" + s])))]),
            el("p", {}, ["About " + size.map((d) => Math.round(d)).join(" × ") + " mm (length × width × height); a 45 mm tube prints " + (45 / dlg.scale).toFixed(1) + " mm thick."]),
            tooBig ? el("p", { class: "save-as-error" }, ["Bigger than a " + PRINT_PLATE_MM + " mm plate: pick a smaller scale (or split it in the slicer)."]) : null,
            el("p", { class: "ai-status" }, ["The feet stand on the plate; the roof and door bars need supports."]),
          ]
        : [el("p", {}, ["This " + NOUN + " has no part in its design yet: answer its design questions first."])], [
      dlg.error ? el("div", { class: "save-as-error" }, [dlg.error]) : null,
      el("div", { class: "toolbar confirm-dialog-actions" }, [
        dlg.parts.length ? el("button", { class: "btn small", disabled: !!dlg.busy, onclick: () => downloadPrintModel(dlg.scale) }, [dlg.busy ? "Making the file…" : "Download .3mf"]) : null,
        el("button", { class: "btn small secondary", onclick: cancel }, ["Cancel"]),
      ]),
    ]));
    const overlay = el("div", { class: "modal-overlay" }, [dialog]);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) cancel(); });
    holder.appendChild(overlay);
  }

  function renderSaveAsDialog(holder) {
    const dlg = state.saveAsDialog;
    if (!dlg) return;
    const cancel = () => { state.saveAsDialog = null; render(); };
    const input = el("input", {
      type: "text",
      class: "save-as-name-input",
      value: dlg.name,
      "aria-label": dlg.rename ? NOUN.charAt(0).toUpperCase() + NOUN.slice(1) + " name" : "New " + NOUN + " name",
      oninput: (e) => { dlg.name = e.target.value; },
      onkeydown: (e) => {
        if (e.key === "Enter") submitSaveAsDialog();
        else if (e.key === "Escape") cancel();
      },
    });
    const dialog = el("div", { class: "load-dialog confirm-dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "saveAsDialogTitle" }, [
      el("h2", { id: "saveAsDialogTitle" }, [dlg.rename ? "Rename the " + NOUN : "Save as a new " + NOUN]),
      el("p", {}, [dlg.rename ? "Only its name changes." : "The original stays as it was last saved. Name the new " + NOUN + ":"]),
      input,
      dlg.error ? el("div", { class: "save-as-error" }, [dlg.error]) : null,
      el("div", { class: "toolbar confirm-dialog-actions" }, [
        el("button", { class: "btn small", onclick: submitSaveAsDialog }, [dlg.rename ? "Rename" : "Save"]),
        el("button", { class: "btn small secondary", onclick: cancel }, ["Cancel"]),
      ]),
    ]);
    const overlay = el("div", { class: "modal-overlay" }, [dialog]);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) cancel(); });
    holder.appendChild(overlay);
    input.focus();
    input.select();
  }

  // "What's new": shown once to someone coming back after an update (a
  // first visit gets the app tour instead, and this is marked seen then).
  // A new id shows it again; WHATS_NEW.render says what changed. Now: Part
  // 9, the load test simulations, out of review for everyone -- with its
  // video (renderWhatsNewLoadTest). (Before: the past month's features in a
  // video, renderWhatsNewVideo -- "2026-12-new-features-video", kZicteB9qNM.)
  const WHATS_NEW = { id: "2026-12-load-test-simulations", video: "n4uRzY8wpxw", render: (holder) => (LOAD_TEST_ON ? renderWhatsNewLoadTest(holder) : renderWhatsNewVideo(holder)) };
  function closeWhatsNew() { state.whatsNewOpen = false; render(); }
  function renderWhatsNew(holder) {
    if (!state.whatsNewOpen || state.tour) return;
    WHATS_NEW.render(holder);
  }
  function renderWhatsNewVideo(holder) {
    const closeBtn = el("button", { class: "btn small", onclick: closeWhatsNew }, ["Close"]);
    const dialog = el("div", { class: "load-dialog confirm-dialog whats-new-dialog whats-new-video", role: "dialog", "aria-modal": "true", "aria-labelledby": "whatsNewTitle" }, [
      el("div", { class: "whats-new-tag" }, ["What's new"]),
      el("h2", { id: "whatsNewTitle" }, ["New in this version"]),
      el("p", {}, ["A quick look at what's been added to the Rollcage assessment tool over the past month."]),
      el("div", { class: "whats-new-video-frame" }, [
        el("iframe", {
          src: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(WHATS_NEW.video) + "?rel=0",
          title: "What's new in the Rollcage assessment tool", allow: "encrypted-media; picture-in-picture; fullscreen", allowfullscreen: "",
          referrerpolicy: "strict-origin-when-cross-origin",
        }),
      ]),
      el("div", { class: "toolbar confirm-dialog-actions" }, [
        el("a", { class: "btn small secondary", href: "https://youtu.be/" + encodeURIComponent(WHATS_NEW.video), target: "_blank", rel: "noopener" }, ["Open on YouTube"]),
        closeBtn,
      ]),
    ]);
    const overlay = el("div", { class: "modal-overlay" }, [dialog]);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) closeWhatsNew(); });
    holder.appendChild(overlay);
    closeBtn.focus();
  }
  function renderWhatsNewLoadTest(holder) {
    const tryBtn = el("button", { class: "btn small", onclick: () => {
      state.whatsNewOpen = false; state.libraryOpen = false; state.activeTab = LOAD_TEST_PHASE; render(); window.scrollTo(0, 0);
    } }, ["Try it in " + partName(LOAD_TEST_PHASE)]);
    const manual = document.getElementById("userManualLink");
    const manualUrl = manual && manual.getAttribute("href");
    const dialog = el("div", { class: "load-dialog confirm-dialog whats-new-dialog whats-new-video", role: "dialog", "aria-modal": "true", "aria-labelledby": "whatsNewTitle" }, [
      el("div", { class: "whats-new-tag" }, ["What's new"]),
      el("h2", { id: "whatsNewTitle" }, ["Load test simulations"]),
      el("p", {}, ["The new " + partName(LOAD_TEST_PHASE) + " pushes on your cage as the 3D model draws it, like the FIA's load tests, and shows how far it gives way, where it bends and whether it breaks."]),
      el("div", { class: "whats-new-video-frame" }, [
        el("iframe", {
          src: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(WHATS_NEW.video) + "?rel=0",
          title: "Load test simulations in the Rollcage assessment tool", allow: "encrypted-media; picture-in-picture; fullscreen", allowfullscreen: "",
          referrerpolicy: "strict-origin-when-cross-origin",
        }),
      ]),
      el("ul", { class: "whats-new-list" }, [
        el("li", {}, [el("strong", {}, ["The tests"]), ": the FIA's and more -- main and front hoops, A-pillars, roof, side impact, dash bar, feet, WRC27 crash tests -- at the reference force or pushed to failure, replayed step by step with the force and the deflection."]),
        el("li", {}, [el("strong", {}, ["Compare two cages"]), ": keep the current cage, change it or pick one from the library, and watch both at the same force, step by step -- the one that gives way first framed in red."]),
        el("li", {}, [el("strong", {}, ["Your own tests"]), ": any tube, plate, angle, force and deflection limit, in a test library of your own; ", el("strong", {}, ["simulations"]), " to run sets of tests, a ", el("strong", {}, ["PDF test report"]), " and a video of any test."]),
      ]),
      el("div", { class: "toolbar confirm-dialog-actions" }, [
        tryBtn,
        el("a", { class: "btn small secondary", href: "https://youtu.be/" + encodeURIComponent(WHATS_NEW.video), target: "_blank", rel: "noopener" }, ["Open on YouTube"]),
        manualUrl ? el("a", { class: "btn small secondary", href: manualUrl + "#part-9-load-test-simulations", target: "_blank", rel: "noopener" }, ["Read about it"]) : null,
        el("button", { class: "btn small secondary", onclick: closeWhatsNew }, ["Close"]),
      ]),
    ]);
    const overlay = el("div", { class: "modal-overlay" }, [dialog]);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) closeWhatsNew(); });
    holder.appendChild(overlay);
    tryBtn.focus();
  }

  function renderUnsavedDialog(holder) {
    if (!pendingUnsavedProceed) return;
    const saveBtn = el("button", { class: "btn small", onclick: () => resolveUnsavedDialog("save") }, ["Save"]);
    const dialog = el("div", { class: "load-dialog confirm-dialog", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "unsavedDialogTitle" }, [
      el("h2", { id: "unsavedDialogTitle" }, ["Unsaved changes"]),
      el("p", {}, ['"' + (state.vehicle.name || "This " + NOUN) + '" has changes that haven\'t been saved. Save them before continuing?']),
      el("div", { class: "toolbar confirm-dialog-actions" }, [
        saveBtn,
        el("button", { class: "btn small secondary", onclick: () => resolveUnsavedDialog("discard") }, ["Discard"]),
        el("button", { class: "btn small secondary", onclick: () => resolveUnsavedDialog("cancel") }, ["Cancel"]),
      ]),
    ]);
    const overlay = el("div", { class: "modal-overlay" }, [dialog]);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) resolveUnsavedDialog("cancel"); });
    holder.appendChild(overlay);
    saveBtn.focus();
  }

  // Design templates (templates.js): starting from one opens it as a new,
  // unsaved rollcage under a fresh sessionId -- the template itself is never
  // written to, and Save adds the copy to the saved rollcages like any other.
  const TEMPLATE_SELECTION_PREFIX = "tpl:";
  function startFromTemplate(t) {
    startNew();
    // (One with no sanctioning body of its own starts on the FIA's, as a new rollcage does.)
    const org = t.vehicle.org && t.vehicle.org !== "none" ? t.vehicle.org : "fia";
    state.vehicle = Object.assign(JSON.parse(JSON.stringify(t.vehicle)), { org: knownOrg(org) });
    // The template's walk-around video stays with the rollcage (saved with
    // its vehicle) -- shown at the top of its Pictures (renderPictures).
    if (t.video) state.vehicle.video = Object.assign({}, t.video);
    state.pathId = t.pathId || "new_construction";
    state.answers = JSON.parse(JSON.stringify(t.answers));
    normalizeUnavailableChoices();
    state.dirty = true;
    render();
    loadTemplatePictures(t, state.sessionId);
  }
  // A template's pictures (templates.js `pictures`, `vehiclePhotos`): each
  // is fetched and stored like an uploaded photo -- rollcage pictures in
  // their category with their tags (and "Selected parts" snapshot) if the
  // template has any, vehicle photos in their 3/4 front/rear slot -- unless
  // another rollcage has been opened meanwhile.
  function loadTemplatePictures(t, sessionId) {
    const vehicleSlots = Object.keys(t.vehiclePhotos || {});
    if (!(t.pictures || []).length && !vehicleSlots.length) return;
    const toDataUrl = (blob) => new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
    const fetchImage = (src) => (src
      ? fetch(src).then((resp) => { if (!resp.ok) throw new Error(src); return resp.blob(); }).then(toDataUrl).catch(() => null)
      : Promise.resolve(null));
    const clone = (v) => JSON.parse(JSON.stringify(v || []));
    Promise.all([
      Promise.all((t.pictures || []).map((p) => Promise.all([fetchImage(p.src), fetchImage(p.screenshot)]).then(([photo, screenshot]) => ({ p, photo, screenshot })))),
      Promise.all(vehicleSlots.map((slot) => fetchImage(t.vehiclePhotos[slot]).then((photo) => ({ slot, photo })))),
    ]).then(([pictures, vehicle]) => {
      if (state.sessionId !== sessionId) return;
      // Each on the rollcage once it's stored (a photo the browser couldn't store is left out).
      const stored = (id, record) => putPictureRecord(id, record).then(() => { pictureImageCache[id] = record; return true; }, () => false);
      return Promise.all([
        Promise.all(pictures.filter((x) => x.photo).map(({ p, photo, screenshot }) => {
          const id = picUid();
          return stored(id, { photo, screenshot: screenshot || null, ...(screenshot && p.shotRev ? { shotRev: p.shotRev } : {}) })
            .then((ok) => (ok ? { id, elements: clone(p.elements), aiSuggestions: clone(p.aiSuggestions), hasScreenshot: !!screenshot, ...(p.view ? { view: { ...p.view } } : {}), category: p.category } : null));
        })),
        Promise.all(vehicle.filter((x) => x.photo).map(({ slot, photo }) => {
          const id = picUid();
          return stored(id, { photo, screenshot: null }).then((ok) => (ok ? { slot, id } : null));
        })),
      ]).then(([pics, slots]) => {
        if (state.sessionId !== sessionId) return;
        pics.filter(Boolean).forEach((x) => state.pictures.push(x));
        slots.filter(Boolean).forEach(({ slot, id }) => { state.vehiclePhotos = Object.assign({}, state.vehiclePhotos, { [slot]: { id } }); });
        const lost = pics.filter((x) => !x).length + slots.filter((x) => !x).length;
        if (lost) alert(lost + " of the template's photos couldn't be stored in this browser (is its storage full?).");
        render();
      });
    });
  }
  // Templates have no saved snapshot. Each one's is a pre-rendered image
  // (template-thumbs.js, made by tools/build-template-thumbs.mjs) while it
  // still matches the template; otherwise it's rendered once per page load
  // by briefly swapping its answers into state, applying them to the live 3D
  // model and taking the same snapshot Save does -- then restoring the open
  // rollcage's own state and model. Cached in memory.
  const templateThumbCache = {};
  // Bump when the 3D model's look changes (parts, colors, lighting): the
  // pre-rendered template thumbnails then count as stale until they're
  // rebuilt, and pictures' "Selected parts" snapshots are redrawn (see
  // refreshPartsShots).
  const MODEL_LOOK_REV = 7;
  // What a template's thumbnail was drawn from: a hash of its design.
  function templateThumbKey(t) {
    const s = MODEL_LOOK_REV + JSON.stringify([t.vehicle, t.pathId, t.answers]);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16);
  }
  function templateThumb(t) {
    if (templateThumbCache[t.templateId]) return templateThumbCache[t.templateId];
    const pre = (window.TEMPLATE_MODEL_THUMBS || {})[t.templateId];
    return pre && pre.key === templateThumbKey(t) ? pre.src : null;
  }
  // Shows another rollcage's design on the 3D model ({ vehicle, pathId, answers }), runs fn, then
  // puts the open one back -- for the library's snapshots and its 3D print.
  // occupants: with the driver (and codriver, if it has one) showing, whatever the Occupants toggle says.
  function withCageOnModel(cage, fn, occupants) {
    const saved = { vehicle: state.vehicle, pathId: state.pathId, answers: state.answers, pictureSelectMode: state.pictureSelectMode, activeTab: state.activeTab, showDriver: state.showDriver };
    try {
      if (occupants) state.showDriver = true;
      state.vehicle = cage.vehicle;
      state.pathId = cage.pathId || "new_construction";
      state.answers = cage.answers || {};
      state.pictureSelectMode = null;
      state.activeTab = 1;
      if (window.CageView.setHaloPillars) window.CageView.setHaloPillars(haloPillarPositions());
      const colors = computeCageColors();
      window.CageView.applyState(colors, false);
      if (window.CageView.setGaps) window.CageView.setGaps(xHalfBarGaps(colors), 5, X_HALF_COLORS);
      if (window.CageView.setHoles) window.CageView.setHoles(tacoGussetFiles());
      if (window.CageView.setGussets) window.CageView.setGussets(gussetShapes());
      if (window.CageView.setMainHoopLean) window.CageView.setMainHoopLean(parseFloat(getAnswer("main_hoop_lean_angle").value), mainHoopTwistDeg());
      if (window.CageView.setBackstayAngle) window.CageView.setBackstayAngle(parseFloat(getAnswer("backstay_angle").value));
      if (window.CageView.setFrontRollbarAngle) window.CageView.setFrontRollbarAngle(parseFloat((getAnswer("front_rollbar_angle").value || {}).angle), parseFloat((getAnswer("front_rollbar_angle").value || {}).upper_angle));
      if (window.CageView.setJunctionOffsets) window.CageView.setJunctionOffsets(junctionOffsets());
      if (window.CageView.setDoorBends) window.CageView.setDoorBends(doorBendShifts());
      return fn();
    } finally {
      Object.assign(state, saved);
      syncCageView();
    }
  }
  // The missing ones are drawn one at a time, each put straight into its
  // card (no full re-render), so the library stays responsive meanwhile.
  let templateThumbTimer = null;
  function ensureTemplateThumbs() {
    if (templateThumbTimer || !state.libraryOpen || !window.CageView || !window.CageView.snapshot) return;
    const t = (window.ROLLCAGE_TEMPLATES || []).find((x) => !templateThumb(x));
    if (!t) return;
    const shot = withCageOnModel(t, () => window.CageView.snapshot(360));
    // The model not loaded yet: try again shortly.
    if (!shot) { templateThumbTimer = setTimeout(() => { templateThumbTimer = null; ensureTemplateThumbs(); }, 300); return; }
    templateThumbCache[t.templateId] = shot;
    const ph = document.querySelector('[data-template-thumb="' + t.templateId + '"]');
    if (ph) ph.replaceWith(el("img", { class: "load-dialog-model", src: shot, alt: "3D model", "data-template-id": t.templateId, "data-thumb-key": templateThumbKey(t) }));
    templateThumbTimer = setTimeout(() => { templateThumbTimer = null; ensureTemplateThumbs(); }, 30);
  }

  // "Rollcage library" window: every saved rollcage as a card (its 3D
  // snapshot from its last Save, plus its 3/4 front photo if it has one).
  // Clicking a card selects it; Load / Export to file / Delete then act on
  // that selection. Also the home of "new" and "import from file".
  // The Frog Safety score of a saved rollcage or template (its own answers
  // swapped in briefly, same as ensureTemplateThumbs does for the model),
  // cached by key -- a saved one's key includes its save time, so a re-save
  // recomputes. null when there's nothing to rate yet.
  const libraryScoreCache = new Map();
  function libraryScoreFor(key, record) {
    if (libraryScoreCache.has(key)) return libraryScoreCache.get(key);
    const rules = RULES[knownOrg((record.vehicle || {}).org)] || RULES[state.vehicle.org];
    const path = rules && rules.paths[record.pathId || "new_construction"];
    let result = null;
    if (path) {
      const saved = { vehicle: state.vehicle, pathId: state.pathId, answers: state.answers };
      try {
        state.vehicle = Object.assign({}, record.vehicle || {}, { org: knownOrg((record.vehicle || {}).org) });
        state.pathId = record.pathId || "new_construction";
        state.answers = record.answers || {};
        failingGussetCache = null;
        const s = computeSafetyScoreRows(path);
        if (s.ratedRows) result = { total: s.totalPoints, violations: s.violations, body: s.bodyName };
      } catch (e) {
        result = null;
      } finally {
        state.vehicle = saved.vehicle; state.pathId = saved.pathId; state.answers = saved.answers;
        failingGussetCache = null;
      }
    }
    libraryScoreCache.set(key, result);
    return result;
  }
  // Just the number, top left of a library card -- coloured like the 3D
  // view's badge (red for any violation or a negative total).
  function libraryScoreBadge(score) {
    if (!score) return null;
    const tier = score.violations > 0 || score.total < 0 ? "tier-red" : score.total > 0 ? "tier-green" : "tier-orange";
    // Under it, the body it's measured against (FIA, NHRA, NASA...).
    return el("span", { class: "library-card-scores" }, [
      el("span", { class: "library-card-score " + tier, title: "Frog Safety score" }, [(score.total > 0 ? "+" : "") + score.total]),
      score.body ? el("span", { class: "library-card-score-body", title: "Scored against " + score.body + "'s rules" }, [score.body]) : null,
    ]);
  }

  // The library's tabs: their full names, or the short ones (.compact) when
  // the full ones would wrap onto a second line.
  function fitLibraryTabs() {
    const bar = document.querySelector(".library-tabs");
    if (!bar) return;
    bar.classList.remove("compact");
    const tabs = [...bar.children];
    if (tabs.some((t) => t.offsetTop !== tabs[0].offsetTop)) bar.classList.add("compact");
  }
  window.addEventListener("resize", () => fitLibraryTabs());
  const FIA_TUTORIAL_VIDEO = "i2VvQxYf9qM";
  function renderLibrary(holder) {
    if (!state.libraryOpen) return;
    const close = () => { state.libraryOpen = false; state.libraryNotice = null; state.libraryPick = null; libraryCurrentShot = null; render(); };
    // state.libraryPick (fn): the library as a picker -- each card offers
    // "Compare with this cage", which calls fn("saved:<id>" or
    // "template:<id>") (the load test's comparison).
    const pick = state.libraryPick;
    const pickAction = (value) => [el("button", { class: "btn small", onclick: () => { state.libraryOpen = false; state.libraryPick = null; libraryCurrentShot = null; pick(value); } }, ["Compare with this cage"])];
    const importInput = el("input", {
      type: "file",
      accept: "application/json",
      class: "visually-hidden",
      onchange: (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) importSessionFromFile(file);
        e.target.value = "";
      },
    });

    const allSessions = Object.values(loadAll()).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    // The search box (once there are more than a few): every word typed must
    // appear in the name, the car (make, model, year, VIN), the owner, or a
    // logbook number.
    const words = (state.librarySearch || "").toLowerCase().split(/\s+/).filter(Boolean);
    const sessionText = (s) => {
      const a = s.answers || {};
      const v = (id) => (a[id] && typeof a[id].value === "string" ? a[id].value : "");
      const server = (s.vehicle && s.vehicle.server) || {};
      return [s.vehicle && s.vehicle.name, v("vehicle_manufacturer"), v("vehicle_model"), v("vehicle_year"), v("vehicle_vin"),
        v("vehicle_owner_name"), v("vehicle_logbook_number"), server.digitalNumber].filter(Boolean).join(" ").toLowerCase();
    };
    const sessions = words.length ? allSessions.filter((s) => { const t = sessionText(s); return words.every((w) => t.includes(w)); }) : allSessions;
    const searchBox = allSessions.length > 3 ? el("input", {
      type: "text", class: "library-search", placeholder: "Search: name, car, VIN, owner, logbook number…", value: state.librarySearch || "",
      oninput: (e) => {
        state.librarySearch = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const box = document.querySelector(".library-search");
        if (box) { box.focus(); box.setSelectionRange(pos, pos); }
      },
    }) : null;
    // A library card: clicking it selects it, and only the selected card
    // shows its own actions, right on it -- so it's clear what they apply to.
    // dateLink ({ before, label, url }): a subtitle with a link in it -- a
    // link can't go inside the card's button, so it's laid over the
    // button's (space-keeping, invisible) subtitle line instead.
    const libraryCard = ({ selected, onSelect, images, name, date, dateLink, actions, score }) => {
      const dateText = dateLink ? dateLink.before + dateLink.label : date;
      const button = el("button", { type: "button", class: "load-dialog-card" + (selected ? " selected" : ""), "aria-pressed": selected ? "true" : "false", onclick: onSelect }, [
        el("div", { class: "load-dialog-images" }, [libraryScoreBadge(score)].concat(images)),
        el("div", { class: "load-dialog-name" }, [name]),
        el("div", { class: "load-dialog-date" + (dateLink ? " load-dialog-date-placeholder" : "") }, [dateText]),
      ]);
      return el("div", { class: "load-dialog-item" + (selected ? " selected" : ""), id: selected ? "library-selected" : null }, [
        dateLink
          ? el("div", { class: "load-dialog-card-wrap" }, [
              button,
              el("div", { class: "load-dialog-date load-dialog-date-link" }, [
                dateLink.before,
                el("a", { href: dateLink.url, target: "_blank", rel: "noopener" }, [dateLink.label]),
              ]),
            ])
          : button,
        selected ? el("div", { class: "library-card-actions" }, actions) : null,
      ]);
    };
    const openSelected = (fn) => () => confirmDiscardIfDirty(() => { state.libraryOpen = false; fn(); });
    const list = el("div", { class: "load-dialog-list" });
    if (!sessions.length) list.appendChild(el("div", { class: "ai-status" }, [allSessions.length ? "No saved " + NOUN + " matches." : "No saved " + NOUN + "s yet."]));
    sessions.forEach((s) => {
      const thumbId = sessionThumbId(s.sessionId);
      loadPictureImage(thumbId);
      const thumb = (pictureImageCache[thumbId] || {}).photo;
      const frontId = s.vehiclePhotos && s.vehiclePhotos.front && s.vehiclePhotos.front.id;
      if (frontId) loadPictureImage(frontId);
      const front = frontId && (pictureImageCache[frontId] || {}).photo;
      const isOpen = s.sessionId === state.sessionId;
      list.appendChild(libraryCard({
        selected: s.sessionId === state.librarySelectedId,
        onSelect: () => { state.librarySelectedId = s.sessionId; render(); },
        images: [
          thumb
            ? el("img", { class: "load-dialog-model", src: thumb, alt: "3D model" })
            : el("div", { class: "load-dialog-model load-dialog-placeholder" }, ["No 3D snapshot yet -- open and Save it to create one"]),
          front ? el("img", { class: "load-dialog-photo", src: front, alt: "3/4 front photo" }) : null,
        ],
        score: libraryScoreFor("saved:" + s.sessionId + ":" + s.updatedAt, s),
        // (In the picker, the open one too: as it was last saved -- to compare the
        // changes made since with it.)
        name: (s.vehicle.name || "Unnamed vehicle") + (isOpen ? (pick ? " (open, as last saved)" : " (open)") : ""),
        date: "Saved " + new Date(s.updatedAt).toLocaleString() + (s.vehicle.server ? " · online " + s.vehicle.server.digitalNumber : ""),
        actions: pick ? pickAction("saved:" + s.sessionId) : [
          el("button", { class: "btn small", onclick: openSelected(() => loadSession(s.sessionId)) }, ["Load"]),
          el("button", { class: "btn small secondary", onclick: () => startRename(s.sessionId) }, ["Rename"]),
          el("button", { class: "btn small secondary", disabled: state.pdfReportStatus === "generating", onclick: () => pdfReportForSaved(s.sessionId) }, [state.pdfReportStatus === "generating" ? "Generating…" : CFG.logbook ? "PDF report" : "Rollcage PDF report"]),
          el("button", { class: "btn small secondary", onclick: () => exportSavedSessionToFile(s.sessionId) }, ["Export to file"]),
          el("button", { class: "btn small secondary", title: "Download it as a 3D-printable model (.3mf, for Bambu Studio, PrusaSlicer, OrcaSlicer...)", onclick: () => openPrintDialog(s) }, [".3mf 3D print file"]),
          el("button", { class: "btn small secondary", onclick: () => deleteSavedRollcage(s.sessionId) }, ["Delete"]),
        ],
      }));
    });

    // Built-in design templates (templates.js) -- read-only, no photos, so
    // only a 3D snapshot (see templateThumb).
    // They're shown in 4 sections by their `group` (see tools/build-templates.js);
    // all of them start the same way.
    const templates = window.ROLLCAGE_TEMPLATES || [];
    const TEMPLATE_GROUPS = [
      { id: "design", label: "Designs", title: "Design templates", listId: "library-templates", cardLabel: () => "Design template" },
      { id: "cttc", label: "CTTC", title: "Climb to the Clouds", listId: "library-cttc", cardLabel: () => "Climb to the Clouds rulebook cage" },
      { id: "kit", label: "Kits", title: "Rollcage kits", listId: "library-kits", cardLabel: (t) => (t.source ? "Rollcage kit from " + t.source.label : "Rollcage kit") },
      { id: "sample", label: "Real cars", title: "Real world cage samples", listId: "library-samples", cardLabel: () => "Real world cage sample" },
    ];
    const groupLists = {};
    TEMPLATE_GROUPS.forEach((g) => { groupLists[g.id] = el("div", { class: "load-dialog-list", id: g.listId }); });
    const groupOf = (t) => TEMPLATE_GROUPS.find((g) => g.id === t.group) || TEMPLATE_GROUPS[0];
    templates.forEach((t) => {
      const selId = TEMPLATE_SELECTION_PREFIX + t.templateId;
      const thumb = templateThumb(t);
      groupLists[groupOf(t).id].appendChild(libraryCard({
        selected: state.librarySelectedId === selId,
        onSelect: () => { state.librarySelectedId = selId; render(); },
        images: [
          thumb
            ? el("img", { class: "load-dialog-model", src: thumb, alt: "3D model", "data-template-id": t.templateId, "data-thumb-key": templateThumbKey(t) })
            : el("div", { class: "load-dialog-model load-dialog-placeholder", "data-template-thumb": t.templateId }, ["Rendering 3D snapshot..."]),
          // The template's 3/4 front car photo, like a saved card -- or, for
          // a template based on a vendor's kit, a snapshot of its product page.
          // Small card-sized copies, loaded only as the card scrolls into view;
          // a template's full pictures are only fetched when starting from it.
          t.vehiclePhotos && t.vehiclePhotos.front
            ? el("img", { class: "load-dialog-photo", src: t.cardPhoto || t.vehiclePhotos.front, alt: "3/4 front photo", loading: "lazy" })
            : t.source && t.source.thumbnail ? el("img", { class: "load-dialog-photo", src: t.source.thumbnail, alt: t.source.label + " product page", loading: "lazy" }) : null,
        ],
        score: libraryScoreFor("template:" + t.templateId, t),
        name: t.vehicle.name,
        date: t.subtitle || groupOf(t).cardLabel(t),
        dateLink: t.subtitleLink,
        actions: pick ? pickAction("template:" + t.templateId) : [
          el("button", { class: "btn small", onclick: openSelected(() => startFromTemplate(t)) }, ["Load this template"]),
          t.source ? el("a", { class: "btn small secondary", href: t.source.url, target: "_blank", rel: "noopener" }, ["View product page ↗"]) : null,
          // A walk-around video of the cage, in the app's own video viewer.
          t.video ? el("button", { class: "btn small secondary", onclick: () => { state.mediaViewer = { video: t.video.id, caption: t.video.title }; render(); } }, ["Watch video ▶"]) : null,
        ],
      }));
    });
    setTimeout(ensureTemplateThumbs, 0);
    requestAnimationFrame(fitLibraryTabs);

    const templatesOnly = state.libraryTemplatesOnly && !pick;
    const dialog = el("div", { class: "load-dialog", id: "library-dialog", role: "dialog", "aria-modal": "true", "aria-label": templatesOnly ? "Cage templates" : CFG.libraryName }, [
      el("div", { class: "load-dialog-header" }, [
        el("h2", {}, [pick ? "Compare with a cage" : templatesOnly ? "Cage templates" : CFG.libraryName]),
        // How roll cages are designed and built: the FIA Article 253 tutorial
        // video, played in the app's player (or on YouTube with a modified click).
        el("div", { class: "load-dialog-header-actions" }, [
          ...(templatesOnly || pick ? [] : libraryExtraButtonEls(true)),
          el("a", {
            class: "header-video-link", href: "https://youtu.be/" + FIA_TUTORIAL_VIDEO, target: "_blank", rel: "noopener",
            title: "FIA Article 253 Rollcages Tutorial video", "aria-label": "FIA Article 253 Rollcages Tutorial video",
            onclick: (e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              state.mediaViewer = { video: FIA_TUTORIAL_VIDEO, caption: "FIA Article 253 Rollcages Tutorial" };
              render();
            },
          }, [el("img", { src: "images/frog-racing-video.jpg", alt: "" })]),
          // "Back to editing" when there's a rollcage open to go back to.
          el("button", { class: "btn small secondary", onclick: close }, [pick ? "Cancel" : !templatesOnly && editingSomething() ? "Back to editing" : "Close"]),
        ]),
      ]),
      el("div", { class: "element-desc" }, [pick ? "Pick a saved " + NOUN + " or a template: the same load test runs on it, drawn below this one's." : templatesOnly ? "Pick a cage to start the new " + NOUN + " from: a copy of it opens, ready to fill in." : (libraryNote && libraryNote()) || "Saved in this browser only."]),
      state.libraryNotice ? el("div", { class: "library-notice" }, [state.libraryNotice]) : null,
      templatesOnly || pick ? null : el("div", { class: "toolbar", id: "library-top-actions" }, [
        el("button", { class: "btn small secondary", onclick: () => confirmDiscardIfDirty(() => { state.libraryOpen = false; startNew(); }) }, ["Start a new " + NOUN]),
        el("button", { class: "btn small secondary", onclick: () => importInput.click() }, [CFG.logbook ? "Import a logbook or rollcage from file" : "Import a " + NOUN + " from file"]),
        importInput,
        // (Beside the open one's export buttons when there is one -- renderLibraryCurrent.)
        ...(editingSomething() ? [] : libraryExtraButtonEls()),
      ]),
      // The open one only counts once it's something: saved before, changed,
      // or started (a blank new one on a first visit isn't).
      // Each section has its own color (see .library-section-*) so they're
      // easy to tell apart.
      templatesOnly || pick ? null : editingSomething()
        ? el("div", { class: "library-section library-section-current" }, [el("h3", { class: "library-section-heading" }, ["Currently editing"]), renderLibraryCurrent()])
        : el("div", { class: "element-desc" }, ["Select a saved " + NOUN + " or template below to see what you can do with it."]),
      // The saved ones and the templates: one tab each (saved, design
      // templates, Climb to the Clouds, kits, real world samples) -- short
      // names only when the full ones don't fit on one line (fitLibraryTabs;
      // the full one as tooltip then) -- so each is a click away rather
      // than a long scroll. Opens on the saved ones when there are any.
      (() => {
        const tabs = (templatesOnly ? [] : [{ id: "saved", label: "Saved", title: "Saved " + NOUN + "s", count: words.length ? sessions.length + " of " + allSessions.length : String(allSessions.length) }])
          .concat(TEMPLATE_GROUPS.filter((g) => templates.some((t) => groupOf(t) === g)).map((g) => ({ id: g.id, label: g.label, title: g.title || g.label, count: String(templates.filter((t) => groupOf(t) === g).length) })));
        if (!tabs.length) return null;
        // (Nothing saved yet: the design templates -- a new user starts there.)
        const active = tabs.find((g) => g.id === state.libraryTab) || (!templatesOnly && allSessions.length ? tabs[0] : tabs.find((g) => g.id === "design") || tabs.find((g) => g.id !== "saved") || tabs[0]);
        return el("div", { class: "library-section " + (active.id === "saved" ? "library-section-saved" : "library-section-templates library-section-" + active.id) }, [
          el("div", { class: "library-tabs", role: "tablist", "aria-label": CFG.libraryName }, tabs.map((g) =>
            el("button", {
              class: "library-tab library-tab-" + g.id + (g === active ? " active" : ""), role: "tab", "aria-selected": g === active ? "true" : "false", title: g.title,
              onclick: () => { state.libraryTab = g.id; render(); },
            }, [el("span", { class: "library-tab-long" }, [g.title]), el("span", { class: "library-tab-short" }, [g.label]), el("span", { class: "library-tab-count" }, [g.count])]))),
          ...(active.id === "saved" ? [searchBox, list] : [groupLists[active.id]]),
        ]);
      })(),
    ]);
    const overlay = el("div", { class: "modal-overlay" }, [dialog]);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    holder.appendChild(overlay);
  }

  // A saved card's PDF report, as last saved: the report is built from the
  // open session, so the saved one is opened for it and the one being
  // edited is reopened afterwards (any unsaved changes get the usual
  // save/discard prompt first, as for Load).
  function pdfReportForSaved(sessionId) {
    confirmDiscardIfDirty(async () => {
      const back = state.sessionId !== sessionId && loadAll()[state.sessionId] ? state.sessionId : null;
      const tab = state.activeTab;
      loadSession(sessionId);
      try {
        await generatePdfReport();
      } finally {
        if (back) { loadSession(back); state.activeTab = tab; }
        libraryCurrentShot = null;
        render();
      }
    });
  }
  // The library's "Currently editing" section: the open rollcage/logbook (a live 3D
  // snapshot, taken once per library opening -- see libraryCurrentShot) and
  // the actions that apply to it, Save / Save as / PDF report.
  let libraryCurrentShot = null;
  const libraryExtraButtons = []; // see addLibraryButton
  let libraryNote = null; // see setLibraryNote
  // inHeader: the ones marked header (the account) go in the dialog's header, the rest with the actions.
  function libraryExtraButtonEls(inHeader) {
    return libraryExtraButtons.map((get) => get()).filter((b) => b && !b.header === !inHeader)
      .map((b) => el("button", { class: "btn small secondary", title: b.title || "", onclick: b.onclick }, [b.label]));
  }
  function editingSomething() {
    return !!loadAll()[state.sessionId] || state.dirty || !!getAnswer("main_structure_layout").value;
  }
  function renderLibraryCurrent() {
    if (!libraryCurrentShot && window.CageView && window.CageView.snapshot) {
      setTimeout(() => {
        if (!state.libraryOpen || libraryCurrentShot) return;
        // (Opened from Part 9: the cage itself, not its load test -- which
        // comes back when the library closes.)
        if (loadTestShown) { window.CageView.showStress(null); loadTestShown = false; applyCageModel(); }
        libraryCurrentShot = window.CageView.snapshot(360) || null;
        if (libraryCurrentShot) render();
      }, 0);
    }
    const saved = loadAll()[state.sessionId];
    const status = state.dirty ? (saved ? "Unsaved changes -- last saved " + new Date(saved.updatedAt).toLocaleString() : "Not saved yet")
      : saved ? "Saved " + new Date(saved.updatedAt).toLocaleString() : "Not saved yet";
    // Its 3/4 front photo beside the model, same as a saved card.
    const frontId = state.vehiclePhotos && state.vehiclePhotos.front && state.vehiclePhotos.front.id;
    if (frontId) loadPictureImage(frontId);
    const front = frontId && (pictureImageCache[frontId] || {}).photo;
    return el("div", { class: "library-current", id: "library-current" }, [
      el("div", { class: "library-current-card" }, [
        el("div", { class: "load-dialog-images" }, [
          // The open rollcage's live score (unsaved changes included).
          lastSafetyScoreSummary && lastSafetyScoreSummary.ratedRows
            ? libraryScoreBadge({ total: lastSafetyScoreSummary.totalPoints, violations: lastSafetyScoreSummary.violations, body: lastSafetyScoreSummary.bodyName }) : null,
          libraryCurrentShot
            ? el("img", { class: "load-dialog-model", src: libraryCurrentShot, alt: "3D model" })
            : el("div", { class: "load-dialog-model load-dialog-placeholder" }, ["Rendering 3D snapshot..."]),
          front ? el("img", { class: "load-dialog-photo", src: front, alt: "3/4 front photo" }) : null,
        ]),
        el("div", { class: "load-dialog-name" }, [state.vehicle.name || "Unnamed " + NOUN]),
        el("div", { class: "load-dialog-date" + (state.dirty ? " library-current-unsaved" : "") }, [status]),
      ]),
      // In 3 columns -- editing, the reports and print file, export and
      // reviews -- stacking on a narrow screen.
      el("div", { class: "library-current-actions" }, [
        el("div", { class: "library-actions-col" }, [
          el("button", { class: "btn small", onclick: () => { state.libraryOpen = false; state.libraryNotice = null; libraryCurrentShot = null; render(); } }, ["Back to editing"]),
          el("button", { class: "btn small" + (state.dirty ? "" : " secondary"), onclick: saveWithFlash }, [state.justSaved ? "Saved ✓" : "Save"]),
          el("button", { class: "btn small secondary", title: "Save as a new " + NOUN + ", leaving the original as it was last saved", onclick: startSaveAs }, ["Save as…"]),
          el("button", { class: "btn small secondary", title: "Change its name (nothing else)", onclick: () => startRename(state.sessionId) }, ["Rename…"]),
        ]),
        el("div", { class: "library-actions-col" }, [
          el("button", { class: "btn small secondary", disabled: state.pdfReportStatus === "generating" || !state.pathId, onclick: generatePdfReport },
            [state.pdfReportStatus === "generating" ? "Generating report…" : CFG.logbook ? "PDF report" : "Rollcage PDF report"]),
          LOAD_TEST_ON ? el("button", { class: "btn small secondary", disabled: loadTestReporting || !state.pathId,
            title: "Run every load test simulation at its reference load on this " + NOUN + " (" + partName(LOAD_TEST_PHASE) + ") and download the results as a PDF",
            onclick: startLoadTestReportFromLibrary }, [loadTestReporting ? "Generating report…" : "Simulation test PDF report"]) : null,
          el("button", { class: "btn small secondary", title: "Download it as a 3D-printable model (.3mf, for Bambu Studio, PrusaSlicer, OrcaSlicer...) -- with any unsaved changes",
            onclick: () => openPrintDialog({ vehicle: state.vehicle, pathId: state.pathId, answers: state.answers }, true) }, [".3mf 3D print file"]),
        ]),
        el("div", { class: "library-actions-col" }, [
          el("button", { class: "btn small secondary", title: "Includes any unsaved changes", onclick: exportCurrentSessionToFile }, ["Export to file"]),
          ...libraryExtraButtonEls(),
        ]),
      ]),
    ]);
  }

  // extraButtons (optional) sit just left of the Show/Hide toggle.
  function collapsiblePanelHeader(title, isExpanded, onToggle, extraButtons) {
    return el("div", { class: "results-header" }, [
      el("h2", {}, [title]),
      el("div", { class: "results-header-buttons" }, (extraButtons || []).concat([
        el("button", { class: "btn secondary", onclick: onToggle }, [isExpanded ? "Hide ▴" : "Show ▾"]),
      ])),
    ]);
  }

  // The logbook app: what a field a logbook can't be issued without is
  // missing ("Required") or gets wrong, or null -- for the field's red
  // outline and message (logbookField) and the issue checklist
  // (issueReadiness). Ids are answers, plus vehicle_org (the sanctioning
  // body), vehicle_logbook_date and paper_logbook_photos.
  // (The body's own logbook number is optional: it goes with that body's
  // endorsement, and PassTech has none -- the digital number is the logbook's.)
  const LOGBOOK_REQUIRED_FIELDS = ["vehicle_org", "vehicle_manufacturer", "vehicle_model", "vehicle_year", "vehicle_owner_name", "vehicle_owner_email"];
  function logbookFieldProblem(id) {
    if (!CFG.logbook || (state.vehicle && state.vehicle.server)) return null;
    const existing = isExistingLogbook();
    if (!LOGBOOK_REQUIRED_FIELDS.includes(id) && !(existing && (id === "vehicle_logbook_date" || id === "paper_logbook_photos"))) return null;
    if (id === "vehicle_org") return state.vehicle.org && state.vehicle.org !== "none" ? null : "Required";
    if (id === "vehicle_logbook_date") return state.vehicle.logbookDate ? null : "Required";
    if (id === "paper_logbook_photos") return state.paperLogbookPhotos.length ? null : "Add at least one page";
    const a = getAnswer(id).value;
    const v = typeof a === "string" ? a.trim() : "";
    if (!v) return "Required";
    if (id === "vehicle_owner_email" && !/^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(v)) return "Not a valid email address";
    return null;
  }
  // Marks a field wrapper with its id (for jumpToLogbookField) and, when
  // logbookFieldProblem finds one, a red outline and the problem under it.
  function logbookField(wrap, id) {
    wrap.dataset.field = id;
    const problem = logbookFieldProblem(id);
    if (problem) {
      wrap.classList.add("field-missing");
      wrap.appendChild(el("div", { class: "field-problem" }, [problem]));
    }
    return wrap;
  }
  // "Go" on the issue checklist: to that field of the logbook information,
  // flashed, with the cursor in it.
  function jumpToLogbookField(id) {
    state.libraryOpen = false;
    setWorkspaceShown(true);
    state.activeTab = LOGBOOK_PHASE;
    state.resultsExpanded = true;
    render();
    const find = () => document.querySelector('[data-field="' + id + '"]');
    requestAnimationFrame(() => {
      const target = find();
      if (!target) return;
      scrollBelowViewerSettled(find, { center: true });
      flashEl(target, "field-flash");
      const input = target.querySelector("input, select, textarea");
      if (input) input.focus({ preventScroll: true });
    });
  }
  function textAnswerField(label, id, placeholder, type) {
    const answer = getAnswer(id);
    return logbookField(el("div", { class: "field" }, [
      el("label", {}, [label]),
      el("input", {
        type: type || "text",
        value: answer.value || "",
        placeholder: placeholder || "",
        onchange: (e) => setAnswer(id, { value: e.target.value }),
      }),
    ]), id);
  }

  // A number + kg/lb unit select, same {value, unit} shape and cell-number/
  // length-unit-select styling the "length" table-column type already uses
  // (renderTableCellInput) -- not a table cell itself (vehicle_weight is a
  // standalone field, not part of path.elements), just the same pattern for
  // a free-choice-of-unit measurement.
  function weightAnswerField(label, id) {
    const answer = getAnswer(id);
    const v = answer.value && typeof answer.value === "object" ? answer.value : {};
    const unit = v.unit || "kg";
    const numInput = el("input", {
      type: "number", step: "any", class: "cell-number",
      value: v.value ?? "",
      onchange: (e) => setAnswer(id, { value: Object.assign({}, v, { value: e.target.value, unit }) }),
    });
    const unitSelect = el("select", {
      class: "length-unit-select",
      onchange: (e) => setAnswer(id, { value: Object.assign({}, v, { unit: e.target.value }) }),
    });
    [{ id: "kg", label: "kg" }, { id: "lb", label: "lb" }].forEach((u) => {
      const o = el("option", { value: u.id }, [u.label]);
      if (unit === u.id) o.selected = true;
      unitSelect.appendChild(o);
    });
    return el("div", { class: "field" }, [el("label", {}, [label]), el("div", { class: "cell-answer-row" }, [numInput, unitSelect])]);
  }

  // A small 2-3-option radio field wired to a checklist answer (getAnswer/
  // setAnswer), same access pattern as textAnswerField -- unlike
  // state.vehicle.* fields (name/org/logbookDate), which drive app routing
  // logic directly, this is for vehicle facts other parts of the app (e.g.
  // renderSafetyScore's driver-side callout) just read back.
  function answerRadioField(label, id, options) {
    const answer = getAnswer(id);
    return el("div", { class: "field" }, [
      el("label", {}, [label]),
      el(
        "div",
        { class: "radio-group" },
        options.map(([val, optLabel]) => radioOption(id, val, optLabel, answer.value === val, (v) => setAnswer(id, { value: v })))
      ),
    ]);
  }

  // The rollcage app's first part: the vehicle's own description, then its
  // pictures.
  function renderVehiclePart(root, path) {
    const vehiclePanel = el("div", { class: "panel", id: "vehicle-panel" }, [
      el("h2", {}, [PHASE_LABELS[VEHICLE_PHASE]]),
      el("h3", { class: "vehicle-part-heading" }, ["Vehicle description"]),
    ]);
    appendVehicleFields(vehiclePanel);
    root.appendChild(vehiclePanel);
    renderPictures(root, path);
  }
  // The vehicle's own fields -- the rollcage app's Vehicle description
  // panel, and the top of the logbook app's Logbook information.
  // (The name is edited in the name field always shown above the model.)
  function appendVehicleFields(vehiclePanel) {
    {
      vehiclePanel.appendChild(
        el("div", { class: "field-row" }, [
          textAnswerField("Manufacturer", "vehicle_manufacturer"),
          textAnswerField("Model", "vehicle_model"),
          textAnswerField("Year", "vehicle_year"),
        ])
      );
      vehiclePanel.appendChild(
        el("div", { class: "field-row" }, [
          textAnswerField("VIN", "vehicle_vin"),
          // Which FIA 253 text applies (Part 7): the car's FIA homologation
          // year -- or, not homologated with the FIA, the year its
          // technical passport (logbook) was first issued.
          el("div", { class: "field", id: "vehicle-homologation-year-field" }, [
            textAnswerField("Car homologation year", "vehicle_homologation_year", "e.g. 2004", "number"),
            el("div", { class: "field-hint" }, ["The year the car model was homologated (its FIA or national homologation form) -- not the cage. For a car never homologated, the year its technical passport (logbook) was first issued. Older cars are checked against older rules."]),
          ]),
        ])
      );
      vehiclePanel.appendChild(
        el("div", { class: "field-row", id: "vehicle-weight-field" }, [
          // Some sanctioning bodies' minimum tubing spec varies by vehicle
          // weight (passTechTier) -- Part 7 links here when it's missing.
          weightAnswerField("Vehicle weight", "vehicle_weight"),
        ])
      );
      vehiclePanel.appendChild(
        el("div", { class: "field-row", id: "vehicle-occupants-fields" }, [
          answerRadioField("Drive configuration", "vehicle_drive_side", [
            ["lhd", "Left-hand drive"],
            ["rhd", "Right-hand drive"],
          ]),
          // Which side actually needs the strongest protection depends on
          // whether the driver is ever alone in the car -- see
          // renderSafetyScore's "driver side" callout, which only applies
          // when running solo.
          answerRadioField("Occupants", "vehicle_codriver", [
            ["no", "Driver only"],
            ["yes", "Driver + Codriver"],
          ]),
        ])
      );
    }
  }

  // One of the 2 fixed vehicle-photo slots (3/4 front, 3/4 rear) -- the
  // "Vehicle pictures" section of Pictures (renderPictures), deliberately
  // simpler than its rollcage pictures: exactly one photo per named slot,
  // no tagging, no AI analysis (a video walk-around can fill them too --
  // see VIDEO_FRAME_ROLES). Reuses the same IndexedDB-backed picture
  // storage as renderPictures/renderHomologationPhotosField.
  function renderVehiclePhotoSlot(slotKey, label) {
    const photo = state.vehiclePhotos[slotKey];
    const wrap = el("div", { class: "field vehicle-photo-slot" });
    wrap.appendChild(el("label", {}, [label]));
    if (photo) {
      loadPictureImage(photo.id);
      const cached = pictureImageCache[photo.id] || {};
      wrap.appendChild(
        cached.photo
          ? el("img", { class: "vehicle-photo-thumb zoomable", src: cached.photo, alt: label, title: "Click to view full screen", onclick: () => openImageViewer(cached.photo, label) })
          : el("div", { class: "vehicle-photo-thumb picture-card-loading" }, [cached.missing ? "Photo missing" : "Loading..."])
      );
      wrap.appendChild(
        el(
          "button",
          {
            class: "btn small secondary",
            onclick: () => {
              if (!confirm("Delete this vehicle photo? This can't be undone.")) return;
              deletePictureRecord(photo.id);
              delete pictureImageCache[photo.id];
              state.vehiclePhotos[slotKey] = null;
              markDirty();
              render();
            },
          },
          ["Delete photo"]
        )
      );
    } else {
      wrap.appendChild(
        el("input", {
          type: "file",
          accept: "image/*",
          onchange: (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            compressImageToDataUrl(file, 2048, 0.85).then((dataUrl) => {
              const id = picUid();
              putPictureRecord(id, { photo: dataUrl, screenshot: null });
              state.vehiclePhotos[slotKey] = { id };
              markDirty();
              render();
            });
          },
        })
      );
    }
    return wrap;
  }

  // Logbook paperwork fields (sanctioning body, homologation route,
  // certificate #, owner/builder/inspector contact info, logbook issue
  // date/number, notes) -- appended into Part 6's results panel
  // (renderResults) below the verdict/score.
  const HOMOLOGATION_PHOTO_LIMIT = 15;
  // Photos of the actual FIA/ASN homologation paperwork -- only relevant
  // when homologation_route === "homologated" (see appendLogbookFields'
  // call site below). Deliberately simpler than the cage Pictures feature
  // (renderPictures) -- no element tagging, no AI analysis, just upload/
  // view/delete -- but reuses the exact same IndexedDB-backed storage
  // (putPictureRecord/getPictureRecord/deletePictureRecord, picUid,
  // compressImageToDataUrl, pictureImageCache/loadPictureImage) since a
  // photo is a photo regardless of which list its id lives in.
  function renderHomologationPhotosField() {
    return renderPhotoListField("homologationPhotos", "FIA homologation paperwork photos",
      "Upload up to " + HOMOLOGATION_PHOTO_LIMIT + " photos of the homologation papers -- included in the \"Logbook application PDF\" below.",
      HOMOLOGATION_PHOTO_LIMIT);
  }
  // The logbook app: photos of the car's paper logbook pages (an existing
  // logbook's, or the paper one issued alongside a new digital logbook).
  const PAPER_LOGBOOK_PHOTO_LIMIT = 40;
  function renderPaperLogbookField() {
    const wrap = el("div", {});
    const existing = isExistingLogbook();
    if (!existing) {
      const paper = getAnswer("vehicle_paper_logbook").value;
      wrap.appendChild(el("div", { class: "field" }, [
        el("label", {}, ["Was a paper logbook issued?"]),
        el("div", { class: "radio-group" }, [
          radioOption("paperLogbook", "yes", "Yes", paper === "yes", () => setAnswer("vehicle_paper_logbook", { value: "yes" })),
          radioOption("paperLogbook", "no", "No", paper === "no", () => setAnswer("vehicle_paper_logbook", { value: "no" })),
        ]),
      ]));
      if (paper !== "yes") return wrap;
    }
    wrap.appendChild(logbookField(renderPhotoListField("paperLogbookPhotos", "Paper logbook pages",
      (existing
        ? "Photos of every page of the existing logbook: its issue page and every event entry (required). "
        : "Photos of the paper logbook's pages (optional). ")
        + "Up to " + PAPER_LOGBOOK_PHOTO_LIMIT + " -- uploaded with the logbook, seen by the owner and scrutineers only.",
      PAPER_LOGBOOK_PHOTO_LIMIT), "paper_logbook_photos"));
    return wrap;
  }
  // A list of plain photos (no tags) kept in state[key] as { id }: upload,
  // view, delete.
  function renderPhotoListField(key, label, description, limit) {
    const wrap = el("div", { class: "field" });
    wrap.appendChild(el("label", {}, [label]));
    wrap.appendChild(el("div", { class: "element-desc" }, [description]));
    const remaining = limit - state[key].length;
    const fileInput = el("input", {
      type: "file",
      accept: "image/*",
      multiple: true,
      disabled: remaining <= 0,
      onchange: (e) => {
        const files = [...(e.target.files || [])].slice(0, remaining);
        if (!files.length) return;
        Promise.all(files.map((f) => compressImageToDataUrl(f, 2048, 0.85))).then((dataUrls) => {
          dataUrls.forEach((dataUrl) => {
            const id = picUid();
            state[key].push({ id });
            putPictureRecord(id, { photo: dataUrl, screenshot: null });
          });
          markDirty();
          render();
        });
      },
    });
    const fieldChildren = [fileInput];
    if (remaining <= 0) fieldChildren.push(el("div", { class: "ai-status" }, ["Photo limit reached (" + limit + ")."]));
    wrap.appendChild(el("div", { class: "field" }, fieldChildren));

    if (state[key].length) {
      const row = el("div", { class: "photo-row" });
      state[key].forEach((p) => {
        loadPictureImage(p.id);
        const cached = pictureImageCache[p.id] || {};
        row.appendChild(
          el("div", { class: "photo-thumb" }, [
            cached.photo ? el("img", { src: cached.photo, alt: "" }) : null,
            el("button", {
              type: "button",
              title: "Delete this photo",
              onclick: () => {
                if (!confirm("Delete this photo? This can't be undone.")) return;
                state[key] = state[key].filter((x) => x.id !== p.id);
                delete pictureImageCache[p.id];
                deletePictureRecord(p.id);
                markDirty();
                render();
              },
            }, ["x"]),
          ])
        );
      });
      wrap.appendChild(row);
    }
    return wrap;
  }

  // Contact-info field ids captured for the logbook application (owner/
  // builder/inspector) -- plain vehicle_* answers with no evaluationType of
  // their own, same convention as vehicle_certificate_number/
  // vehicle_logbook_number above (rendered directly here via textAnswerField,
  // not part of path.elements). Shared between appendLogbookFields (the
  // form) and buildReportLogbookApplicationDetails (the PDF section) so the
  // two can never drift out of sync on labels/ids.
  const LOGBOOK_OWNER_FIELDS = [
    ["Owner's Name", "vehicle_owner_name"], ["Owner's Address", "vehicle_owner_address"],
    ["Owner's Email", "vehicle_owner_email"], ["Owner's Phone", "vehicle_owner_phone"],
  ];
  const LOGBOOK_BUILDER_FIELDS = [
    ["Builder's Name", "vehicle_builder_name"], ["Builder's Address", "vehicle_builder_address"],
    ["Builder's Email", "vehicle_builder_email"], ["Builder's Phone", "vehicle_builder_phone"],
  ];
  const LOGBOOK_INSPECTOR_FIELDS = [
    ["Inspector Name", "vehicle_inspector_name"], ["Inspector license #", "vehicle_inspector_license"],
    ["Inspection date", "vehicle_inspection_date"], ["Inspection location", "vehicle_inspection_location"],
  ];

  // Its own field, at the top of Part 6 -- picking the sanctioning body is
  // the natural first step there, and it decides what the verdict below
  // it checks against. Grouped: no sanctioning body (the checklist then
  // judges no rulebook, only the safety score rates the design) and the
  // generic FIA Article 253 (the default) on their own, then by discipline:
  // in Rally, the bodies with a full FIA 253 checklist of their own, and in
  // every discipline the bodies whose rollover protection rule comes from
  // PassTech (sanctioning-bodies.js). A PassTech body with class-
  // specific rules also gets a class picker.
  function renderSanctioningBodyField() {
    const orgSelect = el("select", {
      onchange: (e) => {
        state.vehicle.org = e.target.value;
        state.vehicle.orgClass = "";
        // Answers are intentionally kept, not reset: element/option ids are
        // shared with the FIA 253 base across orgs, so existing answers
        // re-validate against the new org's rules automatically.
        if (!RULES[state.vehicle.org].paths[state.pathId]) {
          state.pathId = "new_construction";
        }
        setAnswer("vehicle_logbook_body", { value: e.target.value });
      },
    });
    const option = (orgKey) => {
      const opt = el("option", { value: orgKey }, [RULES[orgKey].orgFullName]);
      if (state.vehicle.org === orgKey) opt.selected = true;
      return opt;
    };
    const keys = offeredOrgKeys();
    // None and the generic FIA Article 253 on their own at the top.
    ["none", "fia"].filter((k) => keys.includes(k)).forEach((k) => orgSelect.appendChild(option(k)));
    const docOnly = keys.filter((k) => RULES[k].docOnly);
    if (docOnly.length) orgSelect.appendChild(el("optgroup", { label: "Documentation only -- no compliance check yet" }, docOnly.map(option)));
    // By discipline. The rally bodies with a full FIA 253 checklist of their
    // own lead the Rally group, ahead of its rollover-protection-rule ones
    // -- each option says which kind of check it gets.
    // A full checklist body goes in its own discipline's group (OMAE's
    // entries), else Rally.
    const fullChecklist = keys.filter((k) => !RULES[k].agnostic && k !== "fia" && !RULES[k].passTech);
    const byGroup = {};
    fullChecklist.forEach((k) => { const g = RULES[k].disciplineGroup || "Rally"; (byGroup[g] = byGroup[g] || []).push(k); });
    keys.filter((k) => RULES[k].passTech).forEach((k) => {
      const g = RULES[k].passTech.disciplineGroup;
      (byGroup[g] = byGroup[g] || []).push(k);
    });
    Object.keys(byGroup).sort().forEach((group) => {
      // A group with a full checklist body says, option by option, which
      // kind of check each gets.
      const mixed = byGroup[group].some((k) => !RULES[k].passTech);
      const label = mixed ? group : group + " -- rollover protection rules";
      orgSelect.appendChild(el("optgroup", { label }, byGroup[group].map((k) => {
        const opt = option(k);
        if (mixed) opt.textContent += RULES[k].passTech ? " -- rollover protection rules" : " -- full checklist";
        return opt;
      })));
    });
    const children = [logbookField(el("div", { class: "field" }, [el("label", {}, ["Sanctioning body"]), orgSelect]), "vehicle_org")];
    // A body with grandfathering rules: which ones apply depends on when
    // the logbook was (or will be) issued.
    const orgRules = RULES[state.vehicle.org];
    if (CFG.logbook && orgRules && !orgRules.agnostic) {
      // The logbook app: a new logbook is checked against the current
      // rules; an existing one was already issued -- nothing to check, its
      // paper pages and past events are recorded instead.
      const existing = isExistingLogbook();
      const pick = (v) => { state.vehicle.logbookPath = v; markDirty(); render(); };
      children.push(el("div", { class: "field" }, [
        el("label", {}, ["Logbook"]),
        el("div", { class: "radio-group" }, [
          radioOption("logbookPath", "new_construction", "New logbook -- a new construction, checked against the current rules", !existing, () => pick("new_construction")),
          radioOption("logbookPath", "existing", "Existing logbook -- already issued: upload its pages and past events, no rules to check", existing, () => pick("existing")),
        ]),
      ]));
    } else if (orgRules && !orgRules.agnostic && orgRules.paths.grandfathered) {
      const nc = orgRules.paths.new_construction, gf = orgRules.paths.grandfathered;
      const current = state.vehicle.logbookPath === "grandfathered" ? "grandfathered" : "new_construction";
      const when = (p) => (p.appliesWhen ? " -- " + p.appliesWhen.charAt(0).toLowerCase() + p.appliesWhen.slice(1) : "");
      const pick = (v) => { state.vehicle.logbookPath = v; markDirty(); render(); };
      children.push(el("div", { class: "field" }, [
        el("label", {}, ["Rules to check against"]),
        el("div", { class: "radio-group" }, [
          radioOption("logbookPath", "new_construction", nc.label + when(nc), current === "new_construction", () => pick("new_construction")),
          radioOption("logbookPath", "grandfathered", gf.label + when(gf), current === "grandfathered", () => pick("grandfathered")),
        ]),
      ]));
    }
    // FIA 253's editions: by the car's homologation year (the FIA text's own
    // rule), or one edition picked.
    if (orgRules && orgRules.editions && !CFG.logbook) {
      const ctx = fiaRuleContext();
      const select = el("select", { onchange: (e) => { state.vehicle.fiaEdition = e.target.value; markDirty(); render(); } });
      const auto = ctx.carYear != null ? "By the car's homologation year (" + ctx.carYear + ": " + ctx.yearLabel.replace(/ \(.*\)$/, "") + ")" : "By the car's homologation year";
      [["auto", auto]].concat(orgRules.editions.map((e) => [e.id, e.label])).forEach(([v, label]) => {
        const o = el("option", { value: v }, [label]);
        if (ctx.picked === v) o.selected = true;
        select.appendChild(o);
      });
      const yearLink = el("a", { href: "#", onclick: (e) => { e.preventDefault(); jumpToVehicleField("vehicle-homologation-year-field"); } }, ["car homologation year in Part 1"]);
      const hint = ctx.carYear == null
        ? el("div", { class: "field-hint field-hint-warn" }, ["No ", yearLink, " yet: the 2020 text is used. Enter it to check an older car against the rules of its time."])
        : ctx.picked === "auto" ? null
        : el("div", { class: "field-hint" }, ["Checked against the " + ctx.label.replace(/ \(.*\)$/, "") + ", whatever the car's year (" + ctx.carYear + ")."]);
      children.push(el("div", { class: "field" }, [el("label", {}, ["Rules to check against"]), select, hint]));
    }
    // A body's own questions about the car (OMAE: discipline, car category).
    if (orgRules && orgRules.vehicleQuestions) {
      orgRules.vehicleQuestions.forEach((q) => {
        if (q.type === "year") {
          children.push(el("div", { class: "field" }, [el("label", {}, [q.label]), el("input", {
            type: "number", value: state.vehicle[q.key] || "", placeholder: q.placeholder || "",
            onchange: (e) => { state.vehicle[q.key] = e.target.value; markDirty(); render(); },
          })]));
          return;
        }
        const select = el("select", { onchange: (e) => { state.vehicle[q.key] = e.target.value; markDirty(); render(); } });
        q.options.forEach((o) => {
          const opt = el("option", { value: o.id }, [o.label]);
          if ((state.vehicle[q.key] || "") === o.id) opt.selected = true;
          select.appendChild(opt);
        });
        children.push(el("div", { class: "field" }, [el("label", {}, [q.label]), select]));
      });
    }
    if (orgRules && orgRules.contextFor) {
      const ctx = fiaRuleContext();
      const yearLink = el("a", { href: "#", onclick: (e) => { e.preventDefault(); jumpToVehicleField("vehicle-homologation-year-field"); } }, ["car homologation year in Part 1"]);
      children.push(el("div", { class: "field-hint" }, [ctx.note]));
      if (ctx.edition === "2016" && ctx.carYear == null) children.push(el("div", { class: "field-hint field-hint-warn" }, ["No ", yearLink, " yet: the 2016 text's dates are read as a 2016 car."]));
    } else if (orgRules && orgRules.datedRules && !orgRules.editions) {
      const ctx = fiaRuleContext();
      const yearLink = el("a", { href: "#", onclick: (e) => { e.preventDefault(); jumpToVehicleField("vehicle-homologation-year-field"); } }, ["car homologation year in Part 1"]);
      children.push(ctx.carYear == null
        ? el("div", { class: "field-hint field-hint-warn" }, ["No ", yearLink, " yet: checked as a recent car. Older cars get relaxations (253-8 door bars, no roof or windscreen pillar bars, a single diagonal...)."])
        : el("div", { class: "field-hint" }, ["Checked for a car homologated in " + ctx.carYear + " (", yearLink, ")."]));
    }
    // The class picker: a PassTech body's classes with rules of their own
    // ("Any other class" for the rest), or a full checklist body's classes
    // (CTTC: which roll cage the class uses -- its first one by default).
    const pt = RULES[state.vehicle.org] && RULES[state.vehicle.org].passTech;
    const ownClasses = orgRules && !pt && orgRules.classes;
    if ((pt && pt.classes.length) || (ownClasses && ownClasses.length)) {
      const classSelect = el("select", { onchange: (e) => { state.vehicle.orgClass = e.target.value; markDirty(); render(); } });
      if (pt) classSelect.appendChild(el("option", { value: "" }, ["Any other class"]));
      const current = pt ? state.vehicle.orgClass : (ownClasses.some((c) => c.id === state.vehicle.orgClass) ? state.vehicle.orgClass : ownClasses[0].id);
      (pt ? pt.classes : ownClasses).forEach((c) => {
        const o = el("option", { value: c.id }, [c.label]);
        if (current === c.id) o.selected = true;
        classSelect.appendChild(o);
      });
      children.push(el("div", { class: "field" }, [el("label", {}, [ownClasses ? "Class (roll cage)" : "Class"]), classSelect]));
    }
    // The rulebook checked against, one click away, right under the body (and class) choices:
    // for FIA 253 the edition in use, for a PassTech body its rule's own citation.
    const book = orgRules && (!orgRules.agnostic || orgRules.passTech) ? rulebookLink(state.vehicle.org) : null;
    if (book) {
      children.push(el("div", { class: "field-hint rulebook-link" }, ["Rulebook: ",
        book.url ? el("a", { href: book.url, target: "_blank", rel: "noopener" }, [book.label + " ↗"]) : book.label, book.note || ""]));
    }
    return el("div", {}, children);
  }

  // ---- PassTech rollover protection check (Part 6) ---------------------
  // Checks what the checklist can actually tell about a PassTech body's
  // rollover protection rule -- full cage vs roll bar, tubing size for the
  // car's weight, welded foot plates -- and lists the rest (welded joints,
  // logbook, material) as manual checks (padding is left out). Each check:
  // { label, status: pass|fail|pending|manual, detail, target? }.
  function passTechRuleFor(pt) {
    const cls = state.vehicle.orgClass;
    return (cls && pt.classOverrides[cls]) || pt.rule;
  }
  function vehicleWeightLbs() {
    const v = getAnswer("vehicle_weight").value;
    const n = v && parseFloat(v.value);
    if (!n || isNaN(n)) return null;
    return v.unit === "lb" ? n : n * 2.20462;
  }
  function fmtTube(sz) { return sz.outerDiameterIn + '" x ' + sz.wallThicknessIn + '"' + (sz.material ? " (" + (sz.material === "chromoly" ? "4130 chromoly" : "mild steel") + ")" : ""); }
  // The PassTech body's tubing sizes for the car's weight: its spec's
  // lightest tier the car is still under (the last one past them all) --
  // null when it has none, or several and no weight to pick by.
  function passTechTier(pt) {
    const rule = passTechRuleFor(pt);
    const spec = rule && rule.rolloverProtectionTubingSpec;
    if (!spec || !spec.length) return null;
    const tiers = spec.slice().sort((a, b) => (a.underWeightLbs || Infinity) - (b.underWeightLbs || Infinity));
    const weight = vehicleWeightLbs();
    if (weight == null) return tiers.length === 1 ? tiers[0] : null;
    return tiers.find((t) => t.underWeightLbs == null || weight < t.underWeightLbs) || tiers[tiers.length - 1];
  }
  // A tier's sizes a tube of this material meets the rule with: a size for
  // 4130 chromoly (NHRA's thinner wall) only counts for chromoly; a mild
  // steel one, or one for no material, for any. As tubingMinimums' combos.
  function passTechSizes(tier, material) {
    return tier.minSizes.filter((sz) => sz.material !== "chromoly" || material === "chromoly_4130");
  }
  function passTechSizesFor(tier, material) {
    return passTechSizes(tier, material).map((sz) => ({ minDiameterIn: sz.outerDiameterIn, minThicknessIn: sz.wallThicknessIn }));
  }
  function tubeCheck(label, elementId, tier, weightLbs) {
    const v = getAnswer(elementId).value || {};
    const od = toInches(v.diameter), wall = toInches(v.thickness);
    // Only the sizes for its material (NHRA's chromoly wall isn't mild steel's).
    const sizes = v.material ? passTechSizes(tier, v.material) : tier.minSizes;
    const need = sizes.map(fmtTube).join(" or ");
    const where = weightLbs == null ? "" : " for " + Math.round(weightLbs) + " lbs";
    const target = { elementId };
    if (od == null || wall == null) return { label, status: "pending", detail: "Enter its size in " + partName(2) + " (needs " + need + where + ")", target };
    const ok = sizes.some((sz) => od >= sz.outerDiameterIn - 1e-6 && wall >= sz.wallThicknessIn - 1e-6);
    return { label, status: ok ? "pass" : "fail", detail: +od.toFixed(3) + '" x ' + +wall.toFixed(3) + '" -- needs at least ' + need + where, target };
  }
  function evaluatePassTechRollover(pt) {
    const rule = passTechRuleFor(pt);
    const checks = [];
    if (!rule) return { rule, checks };
    const layout = getAnswer("main_structure_layout").value;
    if (rule.rolloverProtectionRequiresFullCage) {
      const target = { elementId: "main_structure_layout" };
      checks.push(!layout
        ? { label: "Full roll cage", status: "pending", detail: "Choose a base structure layout in " + partName(1), target }
        : layout === "half-rollcage"
          ? { label: "Full roll cage", status: "fail", detail: "A roll bar / half rollcage isn't accepted -- a full cage is required", target }
          : { label: "Full roll cage", status: "pass", detail: "Full cage", target });
    }
    const spec = rule.rolloverProtectionTubingSpec;
    if (spec && spec.length) {
      const weight = vehicleWeightLbs();
      const tier = passTechTier(pt);
      if (!tier) {
        checks.push({ label: "Tubing size for the car's weight", status: "pending", detail: "Enter the vehicle weight (Vehicle description) to pick the required size",
          link: "vehicle weight", target: { vehicleField: "vehicle-weight-field" } });
      } else {
        checks.push(tubeCheck("Main structure tubing", "primary_tubing", tier, weight));
        const secondary = tubeCheck("Secondary tubing", "secondary_tubing", tier, weight);
        // These rulebooks mostly size the main hoop/structure; some allow
        // smaller secondary bars -- flag it for a manual look, not a fail.
        if (secondary.status === "fail") {
          secondary.status = "manual";
          secondary.detail += " (check whether smaller secondary bars are allowed)";
        }
        checks.push(secondary);
        if (tier.materialNote) checks.push({ label: "Tubing material", status: "manual", detail: tier.materialNote });
      }
    }
    if (rule.rolloverProtectionRequiresWeldedPlates) {
      const feetElm = RULES[state.vehicle.org].paths[state.pathId].elements.find((e) => e.id === "mounting_feet_design");
      const rows = feetElm ? resolveRows(feetElm) : [];
      const types = rows.map((r) => getAnswer("mounting_feet_design__" + r.id + "__mount_type").value);
      const target = { elementId: "mounting_feet_design" };
      checks.push(types.includes("bolted")
        ? { label: "Welded mounting plates", status: "fail", detail: "Bolted mounting feet aren't accepted", target }
        : types.length && types.every((t) => t === "welded")
          ? { label: "Welded mounting plates", status: "pass", detail: "All feet welded", target }
          : { label: "Welded mounting plates", status: "pending", detail: "Mark each mounting foot bolted or welded in " + partName(1), target });
    }
    if (rule.materialNote) checks.push({ label: "Material", status: "manual", detail: rule.materialNote });
    if (rule.rolloverProtectionRequiresWelded) checks.push({ label: "Welded construction", status: "manual", detail: "Cage joints must be welded (no bolt-together joints)" });
    // Roll cage padding isn't part of the cage's own assessment -- left out
    // of these checks (rolloverProtectionRequiresPadding is ignored).
    if (rule.rolloverProtectionRequiresLogbook) {
      const bodies = rule.rolloverProtectionAcceptedLogbookBodies;
      checks.push({ label: "Logbook", status: "manual", detail: "The cage must be logbooked" + (bodies && bodies.length ? " (accepted: " + bodies.join(", ") + ")" : "") });
    }
    return { rule, checks };
  }
  function passTechVerdict(pt, checks) {
    // An HPDE / autocross rule with nothing the checklist can tell (a roll
    // bar for convertibles, a recommendation...): its summary below says it.
    if (!checks.length) {
      const rule = passTechRuleFor(pt);
      return { level: "neutral", label: !rule || rule.requirement === "not_addressed"
        ? pt.bodyName + "'s rules don't address rollover protection"
        : "Nothing to check automatically -- read " + pt.bodyName + "'s rule below" };
    }
    const fails = checks.filter((c) => c.status === "fail").length;
    const pending = checks.filter((c) => c.status === "pending").length;
    if (fails) return { level: "fail", label: "Does not meet " + pt.bodyName + " rollover protection rules" };
    if (pending) return { level: "warn", label: "Incomplete -- " + pending + " item" + (pending > 1 ? "s" : "") + " still to answer" };
    return { level: "pass", label: "Meets the checked " + pt.bodyName + " rollover protection items" };
  }
  // A check's detail, its link phrase (c.link -- "vehicle weight") shown as
  // a link to the check's target.
  function checkDetail(c) {
    const at = c.link ? c.detail.indexOf(c.link) : -1;
    if (at < 0) return c.detail;
    return el("span", {}, [c.detail.slice(0, at), el("a", { href: "#", class: "passtech-check-link" }, [c.link]), c.detail.slice(at + c.link.length)]);
  }
  function renderPassTechCompliance(panel, pt) {
    const { rule, checks } = evaluatePassTechRollover(pt);
    const verdict = passTechVerdict(pt, checks);
    panel.appendChild(el("div", { class: "verdict " + verdict.level }, [verdict.label]));
    panel.appendChild(el("div", { class: "element-desc" }, [
      "Checked against " + pt.bodyName + " " + pt.disciplineName + "'s rollover protection rule (imported from PassTech, reviewed " + pt.lastReviewed + "). The checklist itself isn't judged against this rulebook -- only the items below; the rest of the rule is summarized after them.",
    ]));
    const icon = { pass: "✓", fail: "✗", pending: "…", manual: "?" };
    panel.appendChild(el("ul", { class: "issue-list passtech-checks" }, checks.map((c) => {
      const li = el("li", { class: "passtech-check passtech-" + c.status }, [
        el("span", { class: "passtech-check-icon" }, [icon[c.status]]), el("strong", {}, [c.label + ": "]), checkDetail(c),
      ]);
      if (c.target) {
        li.classList.add("clickable");
        li.title = "Go to this item";
        li.addEventListener("click", (e) => { e.preventDefault(); jumpToSafetyTarget(c.target); });
      }
      return li;
    })));
    if (!rule) return;
    const details = [];
    if (rule.condition) details.push(el("p", {}, [el("strong", {}, ["When it applies: "]), rule.condition]));
    if (rule.notes) details.push(el("p", {}, [el("strong", {}, ["Rule notes: "]), rule.notes]));
    // (Its source is the "Rulebook:" link under the body and class choices.)
    panel.appendChild(el("div", { class: "passtech-rule-details" }, details));
  }

  function appendLogbookFields(logbookPanel) {
    appendHomologationRouteField(logbookPanel);
    appendLogbookPaperworkFields(logbookPanel);
  }
  function appendHomologationRouteField(logbookPanel) {
    const orgRules = RULES[state.vehicle.org];

    // This app only checks new-construction compliance now -- grandfathering
    // and cross-sanctioning-body compliance are handled in PassTech instead,
    // so there's no path to pick here; state.pathId is always
    // "new_construction" (see startNew/loadSession).
    const path = orgRules.paths[state.pathId];
    const routeElm = path.elements.find((e) => e.id === "homologation_route");
    const routeAnswer = getAnswer("homologation_route");

    if (routeElm) {
      const routeField = el("div", { class: "field" });
      routeField.appendChild(el("label", {}, [routeElm.name]));
      if (routeElm.description) routeField.appendChild(el("div", { class: "element-desc" }, [routeElm.description]));
      const group = el("div", { class: "choice-radio-group" });
      routeElm.options.forEach((opt) => {
        const inputId = "homologation_route_" + opt.id;
        const radio = el("input", {
          type: "radio",
          name: "homologation_route",
          id: inputId,
          onchange: () => setAnswer("homologation_route", { value: opt.id }),
        });
        radio.checked = routeAnswer.value === opt.id;
        group.appendChild(
          el(
            "label",
            { class: "choice-option" + (routeAnswer.value === opt.id ? " selected" : ""), for: inputId },
            [radio, el("div", { class: "choice-label" }, [opt.label])]
          )
        );
      });
      routeField.appendChild(group);
      const chosenOpt = routeElm.options.find((o) => o.id === routeAnswer.value);
      if (chosenOpt && chosenOpt.note) {
        routeField.appendChild(el("div", { class: "visual-flag" }, [chosenOpt.note]));
      }
      const routeDated = dateRuleResult(routeElm, routeAnswer.value);
      if (routeDated) routeField.appendChild(dateRuleNote(routeDated));
      logbookPanel.appendChild(routeField);
    }
  }
  function appendLogbookPaperworkFields(logbookPanel) {
    const routeAnswer = getAnswer("homologation_route");
    // Only meaningful for a homologated cage (the FIA/ASN certificate # is
    // what ties it to its homologation papers) -- hidden rather than just
    // disabled once that's no longer the selected route, since the route
    // choice above is what decides whether it applies at all.
    if (routeAnswer.value === "homologated") {
      const certAnswer = getAnswer("vehicle_certificate_number");
      logbookPanel.appendChild(
        el("div", { class: "field" }, [
          el("label", {}, ["Certificate #, ASN"]),
          el("input", {
            type: "text",
            value: certAnswer.value || "",
            onchange: (e) => setAnswer("vehicle_certificate_number", { value: e.target.value }),
          }),
        ])
      );
      logbookPanel.appendChild(renderHomologationPhotosField());
    }

    logbookPanel.appendChild(el("div", { class: "category-heading" }, ["Owner information"]));
    for (let i = 0; i < LOGBOOK_OWNER_FIELDS.length; i += 2) {
      logbookPanel.appendChild(
        el("div", { class: "field-row" }, LOGBOOK_OWNER_FIELDS.slice(i, i + 2).map(([label, id]) => textAnswerField(label, id)))
      );
    }

    logbookPanel.appendChild(el("div", { class: "category-heading" }, ["Builder information"]));
    for (let i = 0; i < LOGBOOK_BUILDER_FIELDS.length; i += 2) {
      logbookPanel.appendChild(
        el("div", { class: "field-row" }, LOGBOOK_BUILDER_FIELDS.slice(i, i + 2).map(([label, id]) => textAnswerField(label, id)))
      );
    }

    logbookPanel.appendChild(el("div", { class: "category-heading" }, ["Inspector information"]));
    logbookPanel.appendChild(
      el("div", { class: "field-row" }, [
        textAnswerField(LOGBOOK_INSPECTOR_FIELDS[0][0], LOGBOOK_INSPECTOR_FIELDS[0][1]),
        textAnswerField(LOGBOOK_INSPECTOR_FIELDS[1][0], LOGBOOK_INSPECTOR_FIELDS[1][1]),
      ])
    );
    logbookPanel.appendChild(
      el("div", { class: "field-row" }, [
        textAnswerField(LOGBOOK_INSPECTOR_FIELDS[2][0], LOGBOOK_INSPECTOR_FIELDS[2][1], "", "date"),
        textAnswerField(LOGBOOK_INSPECTOR_FIELDS[3][0], LOGBOOK_INSPECTOR_FIELDS[3][1]),
      ])
    );
    const inspectionNotesAnswer = getAnswer("vehicle_inspection_notes");
    const inspectionNotesInput = el("textarea", {
      class: "note-input",
      placeholder: "Inspection notes...",
      onchange: (e) => setAnswer("vehicle_inspection_notes", { value: e.target.value }),
    });
    inspectionNotesInput.value = inspectionNotesAnswer.value || "";
    logbookPanel.appendChild(el("div", { class: "field" }, [el("label", {}, ["Inspection notes"]), inspectionNotesInput]));

    const dateField = logbookField(el("div", { class: "field" }, [
      el("label", {}, [isExistingLogbook() ? "Original issue date" : "Logbook issue date"]),
      el("input", {
        type: "date",
        value: state.vehicle.logbookDate || "",
        oninput: (e) => {
          state.vehicle.logbookDate = e.target.value;
          markDirty();
        },
      }),
    ]), "vehicle_logbook_date");
    const logbookNumberAnswer = getAnswer("vehicle_logbook_number");
    const logbookNumberField = logbookField(el("div", { class: "field" }, [
      el("label", {}, ["Logbook number"]),
      el("input", {
        type: "text",
        value: logbookNumberAnswer.value || "",
        onchange: (e) => setAnswer("vehicle_logbook_number", { value: e.target.value }),
      }),
    ]), "vehicle_logbook_number");
    logbookPanel.appendChild(el("div", { class: "field-row" }, [dateField, logbookNumberField]));
    if (CFG.logbook) logbookPanel.appendChild(renderPaperLogbookField());

    const notesAnswer = getAnswer("vehicle_description_notes");
    const notesInput = el("textarea", {
      class: "note-input",
      placeholder: "Notes for this vehicle (e.g. anything unusual about the identification info above)...",
      onchange: (e) => setAnswer("vehicle_description_notes", { value: e.target.value }),
    });
    notesInput.value = notesAnswer.value || "";
    logbookPanel.appendChild(el("div", { class: "field" }, [el("label", {}, ["Notes"]), notesInput]));
  }

  // ---- Logbook events (logbook app) --------------------------------------
  // One entry per event the car entered, like a paper logbook's event
  // pages: event, date, driver, the tech inspection result (with optional
  // notes), who inspected it (optional scrutineer, chief scrutineer) and
  // optional event notes -- e.g. a crash. Rollcage damage gets its own
  // photos and the damaged parts marked on the 3D model.
  // The log also holds what's done to the cage between events: a repair
  // or a cage update (an added bar, a changed design...) -- ev.kind
  // "repair" | "update" ("event", or none, for an event): what was done
  // (name), who did it (doneBy), notes, photos, the parts concerned marked
  // on the 3D model (ev.damage, as an event's damage) and the scrutineer
  // who checked it.
  // A new logbook being prepared has no log yet: it comes once it's issued
  // (the logbook app's CFG.eventsOnlyWhenIssued -- vehicle.server links an
  // issued one to its online copy). An existing one brings its past events
  // along, entered before it's issued.
  function logShown() { return !CFG.eventsOnlyWhenIssued || !!state.vehicle.server || isExistingLogbook(); }
  const LOG_KINDS = {
    event: { label: "Event", add: "Add an event" },
    repair: { label: "Repair", add: "Add a repair", what: "What was repaired", placeholder: "e.g. Replaced the left door bars", parts: "Repaired parts" },
    update: { label: "Cage update", add: "Add a cage update", what: "What changed", placeholder: "e.g. Added a 253-18 rear transversal bar", parts: "Parts added or changed" },
  };
  const logKind = (ev) => (LOG_KINDS[ev.kind] ? ev.kind : "event");
  function eventUid() { return "ev_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6); }
  function newLogbookEvent(kind) {
    const base = { id: eventUid(), kind: kind || "event", name: "", date: new Date().toISOString().slice(0, 10), notes: "", photos: [], damage: null };
    return kind && kind !== "event"
      ? Object.assign(base, { doneBy: "", scrutineerName: "", scrutineerLicense: "", damage: { present: true, photos: [], files: [], modelShotId: null } })
      : Object.assign(base, { driver: "", techResult: "", techNotes: "", scrutineerName: "", scrutineerLicense: "", chiefName: "", chiefLicense: "" });
  }
  function eventsInOrder() {
    // Newest first, like flipping to the last filled-in page.
    return state.events.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  }
  function eventTextField(ev, label, key, opts) {
    const o = opts || {};
    const input = el(o.multiline ? "textarea" : "input", Object.assign(
      { class: o.multiline ? "note-input" : "", placeholder: o.placeholder || "" },
      o.multiline ? {} : { type: o.type || "text", value: ev[key] || "" },
      { onchange: (e) => { ev[key] = e.target.value; markDirty(); if (o.rerender) render(); } }
    ));
    if (o.multiline) input.value = ev[key] || "";
    return el("div", { class: "field" }, [el("label", {}, [label]), input]);
  }
  function damagedPartLabel(file) {
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    const elmId = CAGE_FILE_OWNER[file];
    const elm = elmId && path && path.elements.find((e) => e.id === elmId);
    const part = file.replace(/\.(stl|virtual)$/i, "");
    return elm && elm.name !== part ? elm.name + " (" + part + ")" : part;
  }
  function renderLogPart(root) {
    const panel = el("div", { class: "panel" });
    panel.appendChild(el("h2", {}, [PHASE_LABELS[LOG_PHASE]]));
    panel.appendChild(el("div", { class: "element-desc" }, ["The car's log, newest first: each event it entered (with its tech inspection, photos and any rollcage damage), and each repair or update made to its cage."]));
    renderLogbookEvents(panel);
    root.appendChild(panel);
  }
  function renderLogbookEvents(panel) {
    panel.appendChild(el("div", { class: "category-heading logbook-events-heading", id: "logbook-events" }, [
      "Entries (" + state.events.length + ")",
    ]));
    panel.appendChild(el("div", { class: "toolbar" }, Object.keys(LOG_KINDS).map((kind, i) => el("button", {
      class: "btn small" + (i ? " secondary" : ""), disabled: !!state.damageSelectMode,
      onclick: () => {
        const ev = newLogbookEvent(kind);
        state.events.push(ev);
        state.expandedEvents[ev.id] = true;
        markDirty();
        render();
      },
    }, [LOG_KINDS[kind].add]))));
    if (!state.events.length) {
      panel.appendChild(el("div", { class: "element-desc" }, ["Nothing logged yet -- add each event the car enters, with its tech inspection result, and each repair or update made to the cage."]));
      return;
    }
    const list = el("div", { class: "logbook-event-list" });
    eventsInOrder().forEach((ev) => list.appendChild(renderLogbookEvent(ev)));
    panel.appendChild(list);
  }
  function renderLogbookEvent(ev) {
    if (logKind(ev) !== "event") return renderLogbookWork(ev);
    const open = !!state.expandedEvents[ev.id];
    const result = ev.techResult === "pass" ? "PASS" : ev.techResult === "fail" ? "FAIL" : "Not inspected";
    const card = el("div", { class: "logbook-event state-" + (ev.techResult === "pass" ? "pass" : ev.techResult === "fail" ? "fail" : "warn"), id: "event-" + ev.id });
    const summary = [ev.date || "No date", ev.name || "Unnamed event", ev.driver].filter(Boolean).join(" — ");
    card.appendChild(el("div", { class: "logbook-event-head", onclick: () => { state.expandedEvents[ev.id] = !open; render(); } }, [
      el("span", { class: "logbook-event-title" }, [summary]),
      ev.damage && ev.damage.present ? el("span", { class: "logbook-event-badge damage" }, ["Rollcage damage"]) : null,
      el("span", { class: "logbook-event-badge result-" + (ev.techResult || "none") }, [result]),
      el("span", { class: "logbook-event-toggle" }, [open ? "▴" : "▾"]),
    ]));
    if (!open) return card;

    const body = el("div", { class: "logbook-event-body" });
    body.appendChild(el("div", { class: "field-row" }, [
      eventTextField(ev, "Event name", "name", { placeholder: "e.g. NEFR 2026", rerender: true }),
      eventTextField(ev, "Event date", "date", { type: "date", rerender: true }),
    ]));
    body.appendChild(el("div", { class: "field-row" }, [eventTextField(ev, "Driver name", "driver", { rerender: true })]));
    body.appendChild(el("div", { class: "field" }, [
      el("label", {}, ["Tech inspection result"]),
      el("div", { class: "radio-group" }, [
        radioOption("tech_" + ev.id, "pass", "Pass", ev.techResult === "pass", (v) => { ev.techResult = v; markDirty(); render(); }),
        radioOption("tech_" + ev.id, "fail", "Fail", ev.techResult === "fail", (v) => { ev.techResult = v; markDirty(); render(); }),
      ]),
    ]));
    body.appendChild(eventTextField(ev, "Tech inspection notes (optional)", "techNotes", { multiline: true, placeholder: "e.g. OK to run" }));
    body.appendChild(el("div", { class: "field-row" }, [
      eventTextField(ev, "Scrutineer name (optional)", "scrutineerName"),
      eventTextField(ev, "Scrutineer license (optional)", "scrutineerLicense"),
    ]));
    body.appendChild(el("div", { class: "field-row" }, [
      eventTextField(ev, "Chief Scrutineer name", "chiefName"),
      eventTextField(ev, "Chief Scrutineer license", "chiefLicense", { placeholder: "e.g. A-23" }),
    ]));
    body.appendChild(eventTextField(ev, "Event notes (optional)", "notes", { multiline: true, placeholder: "e.g. rolled on stage 4, front of the car damaged" }));
    body.appendChild(renderEventPhotos(ev, "photos", "Photos (optional)", "Anything worth keeping from this event -- e.g. something seen at tech.", "Event photo"));
    body.appendChild(renderEventDamage(ev));
    body.appendChild(el("div", { class: "toolbar" }, [deleteLogEntryButton(ev, "event")]));
    card.appendChild(body);
    return card;
  }
  // An event's photos (owner[key]: [{ id }], same compressed-JPEG picture
  // store as everywhere else): add, view, delete.
  function renderEventPhotos(owner, key, label, description, what, caption) {
    const photos = owner[key] || (owner[key] = []);
    const photoInput = el("input", {
      type: "file", accept: "image/*", multiple: true, disabled: !!state.damageSelectMode,
      onchange: (e) => {
        const files = [...(e.target.files || [])];
        if (!files.length) return;
        Promise.all(files.map((f) => compressImageToDataUrl(f, 2048, 0.85))).then((urls) => {
          urls.forEach((dataUrl) => {
            const id = picUid();
            putPictureRecord(id, { photo: dataUrl, screenshot: null });
            pictureImageCache[id] = { photo: dataUrl };
            photos.push({ id });
          });
          markDirty();
          render();
        });
      },
    });
    const box = el("div", { class: "field" }, [el("label", {}, [label]), description ? el("div", { class: "element-desc" }, [description]) : null, photoInput]);
    if (photos.length) {
      const grid = el("div", { class: "damage-photo-grid" });
      photos.forEach((p) => {
        loadPictureImage(p.id);
        const cached = pictureImageCache[p.id] || {};
        grid.appendChild(el("div", { class: "photo-thumb" }, [
          cached.photo
            ? el("img", { src: cached.photo, alt: what, onclick: () => { state.mediaViewer = { image: cached.photo, caption: caption || owner.name || what }; render(); } })
            : el("div", { class: "picture-card-loading" }, ["…"]),
          el("button", {
            type: "button", title: "Delete photo",
            onclick: () => { if (!confirm("Delete this " + what.toLowerCase() + "? This can't be undone.")) return; owner[key] = photos.filter((x) => x !== p); deletePictureRecord(p.id); delete pictureImageCache[p.id]; markDirty(); render(); },
          }, ["×"]),
        ]));
      });
      box.appendChild(grid);
    }
    return box;
  }
  // A repair or cage update in the log (see LOG_KINDS).
  function renderLogbookWork(ev) {
    const kind = LOG_KINDS[logKind(ev)];
    const open = !!state.expandedEvents[ev.id];
    const checked = !!(ev.scrutineerName || ev.scrutineerLicense);
    const card = el("div", { class: "logbook-event logbook-work", id: "event-" + ev.id });
    card.appendChild(el("div", { class: "logbook-event-head", onclick: () => { state.expandedEvents[ev.id] = !open; render(); } }, [
      el("span", { class: "logbook-event-title" }, [[ev.date || "No date", ev.name || "Unnamed " + kind.label.toLowerCase(), ev.doneBy].filter(Boolean).join(" — ")]),
      el("span", { class: "logbook-event-badge work" }, [kind.label]),
      checked ? el("span", { class: "logbook-event-badge result-pass" }, ["Checked"]) : null,
      el("span", { class: "logbook-event-toggle" }, [open ? "▴" : "▾"]),
    ]));
    if (!open) return card;
    const body = el("div", { class: "logbook-event-body" });
    body.appendChild(el("div", { class: "field-row" }, [
      eventTextField(ev, kind.what, "name", { placeholder: kind.placeholder, rerender: true }),
      eventTextField(ev, "Date", "date", { type: "date", rerender: true }),
    ]));
    body.appendChild(el("div", { class: "field-row" }, [eventTextField(ev, "Done by (optional)", "doneBy", { placeholder: "e.g. the fabricator's name", rerender: true })]));
    body.appendChild(eventTextField(ev, "Notes (optional)", "notes", { multiline: true, placeholder: "e.g. tubes, welds, why it was done" }));
    if (logKind(ev) === "update") body.appendChild(el("div", { class: "element-desc" }, ["Update the cage's design and measurements in the other parts to match, so the logbook shows the cage as it is now."]));
    body.appendChild(renderEventPhotos(ev, "photos", "Photos (optional)", "", "Photo", (ev.name || kind.label)));
    if (!ev.damage) ev.damage = { present: true, photos: [], files: [], modelShotId: null };
    body.appendChild(renderMarkedParts(ev, kind.parts));
    body.appendChild(el("div", { class: "field-row" }, [
      eventTextField(ev, "Checked by scrutineer (optional)", "scrutineerName", { rerender: true }),
      eventTextField(ev, "Scrutineer license (optional)", "scrutineerLicense", { rerender: true }),
    ]));
    body.appendChild(el("div", { class: "toolbar" }, [deleteLogEntryButton(ev, kind.label.toLowerCase())]));
    card.appendChild(body);
    return card;
  }
  function deleteLogEntryButton(ev, what) {
    return el("button", {
      class: "btn small secondary", disabled: !!state.damageSelectMode,
      onclick: () => {
        if (!confirm("Delete the " + what + " \"" + (ev.name || "Unnamed " + what) + "\"? This can't be undone.")) return;
        const photoIds = (ev.photos || []).map((p) => p.id).concat(ev.damage ? (ev.damage.photos || []).map((p) => p.id).concat(ev.damage.modelShotId ? [ev.damage.modelShotId] : []) : []);
        photoIds.forEach((id) => { deletePictureRecord(id); delete pictureImageCache[id]; });
        state.events = state.events.filter((x) => x !== ev);
        if (state.damageViewEventId === ev.id) state.damageViewEventId = null;
        markDirty();
        render();
      },
    }, ["Delete " + what]);
  }
  // The parts an entry concerns (an event's damage, a repair's or update's
  // parts), marked on the 3D model and shown there on demand.
  function renderMarkedParts(ev, label) {
    const box = el("div", { class: "field" }, [el("label", {}, [label])]);
    const files = ev.damage.files || (ev.damage.files = []);
    const viewing = state.damageViewEventId === ev.id;
    box.appendChild(el("div", { class: "toolbar" }, [
      el("button", {
        class: "btn small", disabled: !!state.damageSelectMode || !!state.pictureSelectMode,
        onclick: () => { state.damageSelectMode = { eventId: ev.id, files: new Set(files) }; state.damageViewEventId = null; render(); },
      }, [files.length ? "Edit them on the 3D model" : "Mark them on the 3D model"]),
      files.length ? el("button", {
        class: "btn small secondary", disabled: !!state.damageSelectMode,
        onclick: () => { state.damageViewEventId = viewing ? null : ev.id; render(); },
      }, [viewing ? "Stop showing on the 3D model" : "Show on the 3D model"]) : null,
    ]));
    if (files.length) {
      box.appendChild(el("div", { class: "picture-elements" }, files.map((f) => el("span", { class: "picture-element-chip " + (logKind(ev) === "event" ? "damage-chip" : "work-chip") }, [damagedPartLabel(f)]))));
    }
    return box;
  }
  function renderEventDamage(ev) {
    const box = el("div", { class: "logbook-event-damage" });
    const present = !!(ev.damage && ev.damage.present);
    const toggle = el("input", {
      type: "checkbox", id: "damage_" + ev.id,
      onchange: (e) => {
        ev.damage = Object.assign({ photos: [], files: [], modelShotId: null }, ev.damage || {}, { present: e.target.checked });
        if (!e.target.checked && state.damageViewEventId === ev.id) state.damageViewEventId = null;
        markDirty();
        render();
      },
    });
    toggle.checked = present;
    box.appendChild(el("label", { class: "checkbox-label", for: "damage_" + ev.id }, [toggle, " The rollcage was damaged at this event"]));
    if (!present) return box;

    box.appendChild(renderEventPhotos(ev.damage, "photos", "Damage photos", "", "Damage photo", (ev.name || "Event") + " -- rollcage damage"));

    // Damaged parts, marked on the 3D model.
    box.appendChild(renderMarkedParts(ev, "Damaged parts"));
    return box;
  }
  function finishDamageSelectMode() {
    const mode = state.damageSelectMode;
    if (!mode) return;
    const ev = state.events.find((x) => x.id === mode.eventId);
    state.damageSelectMode = null;
    if (ev) {
      ev.damage = Object.assign({ photos: [], present: true }, ev.damage || {});
      ev.damage.files = [...mode.files];
      // A still of the marked model for the PDF report (same preserved
      // drawing buffer picture tagging uses for its own screenshots).
      const canvas = document.querySelector("#cageViewerContainer canvas");
      if (ev.damage.modelShotId) { deletePictureRecord(ev.damage.modelShotId); delete pictureImageCache[ev.damage.modelShotId]; }
      ev.damage.modelShotId = null;
      if (canvas && mode.files.size) {
        const id = picUid();
        putPictureRecord(id, { photo: canvas.toDataURL("image/jpeg", 0.85), screenshot: null });
        ev.damage.modelShotId = id;
      }
      state.damageViewEventId = mode.files.size ? ev.id : null;
      markDirty();
    }
    render();
  }
  function cancelDamageSelectMode() { state.damageSelectMode = null; render(); }
  async function buildReportEvents() {
    const out = [];
    for (const ev of eventsInOrder()) {
      if (logKind(ev) !== "event") {
        const kind = LOG_KINDS[logKind(ev)];
        const lines = [{ label: "Date", value: ev.date || "" }];
        if (ev.doneBy) lines.push({ label: "Done by", value: ev.doneBy });
        if (ev.notes) lines.push({ label: "Notes", value: ev.notes });
        if (ev.scrutineerName || ev.scrutineerLicense) lines.push({ label: "Checked by", value: [ev.scrutineerName, ev.scrutineerLicense && "lic. " + ev.scrutineerLicense].filter(Boolean).join(", ") });
        if (ev.damage && (ev.damage.files || []).length) lines.push({ label: kind.parts, value: ev.damage.files.map(damagedPartLabel).join(", ") });
        const entry = { title: kind.label + ": " + (ev.name || "Unnamed " + kind.label.toLowerCase()), result: "", lines, photos: [] };
        for (const p of ev.photos || []) {
          const rec = await getPictureRecord(p.id).catch(() => null);
          if (rec && rec.photo) entry.photos.push(rec.photo);
        }
        const shot = ev.damage && ev.damage.modelShotId ? await getPictureRecord(ev.damage.modelShotId).catch(() => null) : null;
        if (shot && shot.photo) entry.photos.unshift(shot.photo);
        out.push(entry);
        continue;
      }
      const lines = [
        { label: "Event date", value: ev.date || "" },
        { label: "Driver", value: ev.driver || "" },
        { label: "Tech inspection", value: ev.techResult === "pass" ? "Pass" : ev.techResult === "fail" ? "Fail" : "Not inspected" },
      ];
      if (ev.techNotes) lines.push({ label: "Tech notes", value: ev.techNotes });
      if (ev.scrutineerName || ev.scrutineerLicense) lines.push({ label: "Scrutineer", value: [ev.scrutineerName, ev.scrutineerLicense && "lic. " + ev.scrutineerLicense].filter(Boolean).join(", ") });
      if (ev.chiefName || ev.chiefLicense) lines.push({ label: "Chief Scrutineer", value: [ev.chiefName, ev.chiefLicense && "lic. " + ev.chiefLicense].filter(Boolean).join(", ") });
      if (ev.notes) lines.push({ label: "Event notes", value: ev.notes });
      const entry = { title: ev.name || "Unnamed event", result: ev.techResult || "", lines, photos: [] };
      for (const p of ev.photos || []) {
        const rec = await getPictureRecord(p.id).catch(() => null);
        if (rec && rec.photo) entry.photos.push(rec.photo);
      }
      if (ev.damage && ev.damage.present) {
        const photos = [];
        for (const p of ev.damage.photos || []) {
          const rec = await getPictureRecord(p.id).catch(() => null);
          if (rec && rec.photo) photos.push(rec.photo);
        }
        const shot = ev.damage.modelShotId ? await getPictureRecord(ev.damage.modelShotId).catch(() => null) : null;
        entry.damage = { parts: (ev.damage.files || []).map(damagedPartLabel), photos, modelShot: shot && shot.photo };
      }
      out.push(entry);
    }
    return out;
  }

  function radioOption(name, value, label, checked, onChange) {
    const input = el("input", {
      type: "radio",
      name,
      value,
      onchange: (e) => onChange(e.target.value),
    });
    input.checked = checked;
    return el("label", {}, [input, label]);
  }

  // Rendered inline in the Logbook panel instead (appendLogbookFields) --
  // not part of the per-category checklist body below.
  const RENDERED_IN_LOGBOOK_PANEL = ["homologation_route", "vehicle_description_notes"];

  // ---- Phase grouping ---------------------------------------------------
  // Mirrors how an inspector actually works through a physical car: first
  // settle which bars/design exist at all (these are also exactly the
  // choices that drive the live 3D model), then measure every tube's
  // material/diameter/thickness in one pass with the sizing tool, then
  // finish everything else -- angles, distances, welds, gussets -- one
  // element at a time. A given document section (e.g. "7. Optional bars")
  // can and does have elements in more than one phase; its category
  // heading then simply reappears in each phase it has content in.
  const PHASE_1_DESIGN_CHOICE_IDS = new Set([
    "main_structure_layout",
    "main_rollbar_present",
    "lateral_rollbars_other",
    "transverse_member_253_3",
    "transverse_members_253_1",
    "main_hoop_diagonals",
    "backstays",
    "backstay_diagonals",
    "roof_bars",
    "roof_corner_gussets",
    "door_bars_left",
    "door_bars_right",
    "a_pillar_reinforcement",
    "harness_bar_present",
    "rear_lateral_reinforcement_present",
    "rear_transversal_present",
    "rear_lower_x_present",
    "anti_intrusion_present",
    "dash_bar_present",
    "lower_main_hoop_bar_present",
    "temple_bar_present",
    "windshield_reinforcement_present",
    "front_pillar_reinforcement_present",
    "mounting_feet_design",
    "gusset_design",
  ]);
  // Old "Part 3" (Measurements, angles & welds) split into separate phases
  // -- it had grown into one long scroll mixing genuinely different
  // activities (checking clearances, checking welds, checking junction
  // distances). Named constants instead of bare numbers at every call site
  // since these are new/renumbered and every reference has to agree.
  // Junction distances are themselves a kind of installation constraint
  // (how close two bars land to each other once installed, same as the
  // dimension A/B/C/H/E/R1/R2 checks already here) -- they render at the
  // END of this same phase (see computeUsedPhases' own sort) rather than
  // getting their own Part number, and this phase's own 3D view is the
  // junction-distance coloring/click-jump behavior for that reason (see
  // applyPart3View's `mode`), not a distinct "Junctions" phase anymore.
  const INSTALLATION_PHASE = 3;
  const WELDS_PHASE = 4;
  const SEATS_PHASE = 5;
  const LOGBOOK_PHASE = 6;
  const SAFETY_PHASE = 7; // only with CFG.safetyScorePart
  // The rollcage app's first part: the vehicle description and its pictures
  // (the logbook app keeps the vehicle inside its Logbook information, and
  // puts Pictures there too -- see PICTURES_PHASE).
  const VEHICLE_PHASE = 8;
  const PICTURES_PHASE = CFG.logbook ? LOGBOOK_PHASE : VEHICLE_PHASE;
  // The logbook app's last part: its log (events, repairs, cage updates).
  const LOG_PHASE = 9;
  // The rollcage app's last part: load tests on the cage as drawn (stress.js).
  const LOAD_TEST_PHASE = 10;
  // In review (CFG.loadTestPart null): on in a browser opened once with the
  // review link, ?beta=part9 (remembered there; ?beta=off forgets it).
  const LOAD_TEST_BETA_KEY = "rollcage-app-beta-part9";
  const LOAD_TEST_BETA = (() => {
    const q = new URLSearchParams(location.search).get("beta");
    try {
      if (q === "part9") localStorage.setItem(LOAD_TEST_BETA_KEY, "1");
      else if (q === "off") localStorage.removeItem(LOAD_TEST_BETA_KEY);
      return localStorage.getItem(LOAD_TEST_BETA_KEY) === "1";
    } catch (e) { return q === "part9"; } // (storage blocked: the link itself)
  })();
  const LOAD_TEST_ON = !CFG.logbook && CFG.loadTestPart !== false && (CFG.loadTestPart === true || LOAD_TEST_BETA);
  const PHASE_TITLES = {
    [VEHICLE_PHASE]: "Vehicle & pictures",
    1: "Rollcage design (bars & gussets)",
    2: "Tubing sizes & materials",
    [INSTALLATION_PHASE]: "Installation constraints (angles, distances...)",
    [WELDS_PHASE]: "Welds",
    [SEATS_PHASE]: "Seats, belts & routing",
    [LOGBOOK_PHASE]: CFG.logbook ? "Logbook information and Pictures" : "Sanctioning body compliance",
    [SAFETY_PHASE]: "Frog Safety score",
    [LOG_PHASE]: "Log: events, repairs and updates",
    [LOAD_TEST_PHASE]: "Load test simulations",
  };
  // Display order (and so each part's number): the rollcage app opens on
  // the vehicle and its pictures, the logbook app on its Logbook
  // information (which holds the vehicle), ahead of the cage's own parts.
  const PHASE_ORDER = (CFG.logbook
    ? [LOGBOOK_PHASE, 1, 2, INSTALLATION_PHASE, WELDS_PHASE, SEATS_PHASE, LOG_PHASE]
    : [VEHICLE_PHASE, 1, 2, INSTALLATION_PHASE, WELDS_PHASE, SEATS_PHASE, LOGBOOK_PHASE]).concat(CFG.safetyScorePart ? [SAFETY_PHASE] : [], LOAD_TEST_ON ? [LOAD_TEST_PHASE] : []);
  function partName(phase) { return "Part " + (PHASE_ORDER.indexOf(phase) + 1); }
  const PHASE_LABELS = {};
  PHASE_ORDER.forEach((p) => { PHASE_LABELS[p] = partName(p) + " — " + PHASE_TITLES[p]; });
  // Padding and sections 9-11 of the source document (seat mounting, belt
  // anchoring, routing of lines) are a distinct later stage of the
  // inspection -- occupant safety equipment rather than the cage structure
  // itself -- so they get their own phase instead of piling into everything
  // else.
  const PHASE_4_CATEGORIES = new Set(["Seat mounting points", "Belt anchoring points", "Belt anchor distances and angles", "Routing of lines"]);
  function isTubingSizingTable(elm) {
    if (elm.evaluationType === "tubing3solo") return true;
    if (elm.evaluationType === "plateSolo") return true;
    if (elm.evaluationType === "gussetSolo") return true;
    if (elm.id === "tubing_bar_classification") return true;
    if (elm.id === "mounting_feet_size") return true;
    if (elm.evaluationType !== "table" || !elm.columns) return false;
    const hasTubing3 = elm.columns.some((c) => c.type === "tubing3");
    const isGusset = elm.columns.some((c) => c.key === "corner_cutout"); // a gusset-dimensions table (length/corner-cutout/hole), not a tubing size table
    return hasTubing3 && !isGusset;
  }
  function elementPhase(elm) {
    if (PHASE_1_DESIGN_CHOICE_IDS.has(elm.id)) return 1;
    if (isTubingSizingTable(elm)) return 2;
    if (PHASE_4_CATEGORIES.has(elm.category)) return SEATS_PHASE;
    // (gusset_dimensions -- a gusset's D/H/R/E -- is measured with the
    // other distances, at the end of Installation constraints; its weld is
    // gusset_welds, with the other welds.)
    if (elm.category === "Welds") return WELDS_PHASE;
    // Everything else that used to fall into the old catch-all Part 3 --
    // installation clearances, junction distances (sorted to the end of
    // this phase, see computeUsedPhases), plus angle/bend/straightness/
    // compliance checks that aren't a weld -- lands here.
    return INSTALLATION_PHASE;
  }

  // ---- AI photo analysis (Part 1 pre-fill) -------------------------------
  // Experimental: upload photos of an installed cage (or a blueprint) and
  // have a vision model suggest which Part 1 design choices match, via a
  // small Vercel serverless function (api/analyze-cage.js) that proxies to
  // Gemini -- the API key never reaches the browser. Suggestions are never
  // applied automatically; the user reviews and accepts each one.
  //
  // Only "choice"/"boolean" Part 1 elements are offered -- mounting-foot
  // design and roof corner gussets (roof_corner_gussets, mounting_feet_design)
  // are per-location tables, much harder to identify reliably from photos,
  // and out of scope for now ("select the bars", not these). gusset_design
  // is ALSO a per-location table, normally skipped for the same reason, but
  // its rows are pushed onto the catalog separately below instead --
  // these specific junction gussets (253-7/253-9/253-12/253-15/253-21)
  // conventionally use one particular shape by design convention, which is
  // worth asking about even when the gusset itself isn't clearly visible.
  const AI_SKIP_TABLE_IDS = new Set(["roof_corner_gussets", "mounting_feet_design", "gusset_design"]);
  // Never offered to the vision model, in any category -- these bars sit
  // low in the forward footwell/intrusion area, a spot a typical installed-
  // cage photo essentially never frames, so asking just produces guesses
  // rather than omissions.
  const AI_NEVER_IDS = new Set(["anti_intrusion_present"]);
  // The prefix/suffix a gusset row's synthetic catalog id (and picture tag
  // id) uses -- the exact same "gusset_design__<row>__design" shape the
  // real checklist answer already uses for that row (see rules-data.js's
  // gusset_design table), so setAnswer/getAnswer work on it unchanged.
  const GUSSET_TAG_PREFIX = "gusset_design__";
  const GUSSET_TAG_SUFFIX = "__design";
  // Picture categories -- lets the user tag which part of the cage a photo
  // shows before running AI analysis, so the catalog/prompt sent to the
  // vision model can be narrowed to just the bar(s) actually expected in
  // that shot instead of the full Part 1 list every time. "overview" keeps
  // the original full-catalog behavior (including gusset rows) for
  // whole-cage context shots -- matching the FIA/ARA logbook's own front
  // 3/4, rear 3/4, and side overview photos -- and is also the fallback
  // for anyone who doesn't categorize at all. The other categories are
  // deliberately narrow: welds and junction distances stay out of scope
  // (those need a borescope, not a photo) -- the mounting feet have their
  // own category, one photo per foot, tagged with its design -- and a
  // few elements (dash bar, windshield/temple reinforcement, transverse
  // members) are only reachable via "overview" since they're rarely
  // identifiable from a close-up angle but are fair game from a full
  // diagram/context shot.
  // Order here drives both the on-screen section order (renderPictures)
  // and the PDF report's picture pages (buildReportPictures/
  // renderPictures in pdf_report.js) -- front-to-back around the car:
  // whole-cage context, then main rollbar, backstay, roof, the doors, and
  // finally the mounting feet.
  const PICTURE_CATEGORIES = [
    // Overview gets a higher cap than the close-up categories -- it covers
    // several genuinely different whole-cage shots (front 3/4, rear 3/4,
    // side, a blueprint/diagram, ...), not just repeats of the same view.
    { id: "overview", label: "Overview / whole-cage", limit: 5 },
    {
      id: "main_rollbar",
      label: "Main rollbar (diagonal, harness bar)",
      elementIds: ["main_hoop_diagonals", "harness_bar_present", "lower_main_hoop_bar_present", "temple_bar_present"],
    },
    {
      id: "backstay_diagonals",
      label: "Backstay diagonals",
      elementIds: ["backstay_diagonals", "rear_transversal_present", "rear_lateral_reinforcement_present", "rear_lower_x_present"],
    },
    { id: "roof_bars", label: "Roof bars", elementIds: ["roof_bars", "windshield_reinforcement_present", "temple_bar_present"] },
    // Door bars are split left/right rather than one combined category --
    // the model has no reliable way to know which physical side a close-up
    // photo shows (no consistent left/right visual cue like a steering
    // wheel is guaranteed to be in frame or even meaningful, since LHD/RHD
    // varies), so the user states the side instead of the model guessing it.
    {
      id: "door_bars_left",
      label: "Door bars — Left",
      elementIds: ["door_bars_left", "a_pillar_reinforcement", "windshield_reinforcement_present", "front_pillar_reinforcement_present"],
      sillBar: "left",
    },
    {
      id: "door_bars_right",
      label: "Door bars — Right",
      elementIds: ["door_bars_right", "a_pillar_reinforcement", "windshield_reinforcement_present", "front_pillar_reinforcement_present"],
      sillBar: "right",
    },
    // Optional bars rarely sit in a close-up of one of the areas above (a
    // dash bar under the dashboard, a harness bar, 253-25 anti-intrusion
    // bars low in the doors...): their own category -- with gusset
    // close-ups, wherever they are (gussets: every junction's).
    {
      id: "optional_bars",
      label: "Optional bars and gussets (dash bar, harness bar...)",
      limit: 8,
      gussets: true,
      elementIds: ["dash_bar_present", "harness_bar_present", "lower_main_hoop_bar_present", "rear_transversal_present", "rear_lower_x_present",
        "rear_lateral_reinforcement_present", "anti_intrusion_present", "temple_bar_present", "windshield_reinforcement_present", "front_pillar_reinforcement_present"],
    },
    // One photo per mounting foot (6 at most), each tagged with that foot's
    // design -- its row in the mounting feet table (see FOOT_TAG_PREFIX).
    { id: "mounting_feet", label: "Mounting feet", limit: 6, elementIds: [], feet: true },
  ];
  // A mounting foot's picture tag: its row's answer key in the mounting
  // feet table, "mounting_feet_design__<row>__design" -- like a gusset's.
  const FOOT_TAG_PREFIX = "mounting_feet_design__";
  function footTagRow(elementId) {
    return elementId.indexOf(FOOT_TAG_PREFIX) === 0 && elementId.endsWith(GUSSET_TAG_SUFFIX)
      ? elementId.slice(FOOT_TAG_PREFIX.length, -GUSSET_TAG_SUFFIX.length) : null;
  }
  // The designs a foot row offers (a backstay foot has fewer).
  function footRowOptions(feetElm, row) {
    const options = (feetElm.columns.find((c) => c.key === "design") || {}).options || [];
    return row && row.restrictOptionIds ? options.filter((o) => row.restrictOptionIds.includes(o.id)) : options.filter((o) => !o.onlyIfRestricted);
  }
  // Which picture category a gusset junction belongs to -- the photo of
  // that area is where it shows (and where the vision model is asked
  // about it).
  function gussetRowCategory(rowId) {
    if (/^(main_hoop_diag_|b_pillar_)/.test(rowId)) return "main_rollbar";
    if (/^(backstay_diag_|rear_lower_x_)/.test(rowId)) return "backstay_diagonals";
    if (/^roof_/.test(rowId)) return "roof_bars";
    const side = /_left(_|$)/.test(rowId) ? "left" : /_right(_|$)/.test(rowId) ? "right" : null;
    if (side && /^(door_|a_pillar|windshield_)/.test(rowId)) return "door_bars_" + side;
    return null;
  }
  function pictureCategoryDef(categoryId) {
    return PICTURE_CATEGORIES.find((c) => c.id === categoryId) || PICTURE_CATEGORIES[0];
  }
  function buildAiElementCatalog(path, categoryId) {
    const categoryDef = pictureCategoryDef(categoryId);
    const isOverview = !categoryDef.elementIds;
    const idFilter = categoryDef.elementIds ? new Set(categoryDef.elementIds) : null;
    const flat = path.elements
      .filter((elm) => {
        if (AI_NEVER_IDS.has(elm.id)) return false;
        if (!PHASE_1_DESIGN_CHOICE_IDS.has(elm.id) || AI_SKIP_TABLE_IDS.has(elm.id) || !elementVisible(elm)) return false;
        return idFilter ? idFilter.has(elm.id) : true;
      })
      .map((elm) => {
        const entry = { id: elm.id, name: elm.name, description: elm.description || "" };
        if (elm.evaluationType === "boolean") entry.boolean = true;
        else if (elm.evaluationType === "choice" && elm.options) entry.options = elm.options.map((o) => ({ id: o.id, label: o.label }));
        return entry;
      })
      .filter((entry) => entry.boolean || (entry.options && entry.options.length));

    // Sill bar is a boolean extra on the door-bar element (see
    // rules-data.js's extraFields), not its own top-level element -- offer
    // it as its own synthetic catalog entry for each side whose door bars
    // are asked about (a door close-up's own side, both in an overview);
    // analyzePictureElements merges a suggestion for it back into that
    // side's door-bar tag as `.extra.sill_bar`, the same shape manual
    // tagging already uses.
    const sillSides = categoryDef.sillBar ? [categoryDef.sillBar] : ["left", "right"].filter((side) => flat.some((e) => e.id === "door_bars_" + side));
    sillSides.forEach((side) => {
      flat.push({
        id: "door_bars_" + side + "__sill_bar",
        name: (side === "left" ? "Left" : "Right") + " sill bar",
        description: "Optional extra bar running along the bottom of the door opening, roughly horizontal and low near the sill/rocker panel -- separate from the door bar design above it. In a diagram, it's the bottom edge of that side's door opening, between the front and main hoops' feet. Only applies alongside a 253-9, 253-10, or single-bar door design (253-11 and NASCAR-style designs already include a sill-like bar as part of their own shape, so don't answer this for those). Omit if this side's lower sill area isn't visible in any photo.",
        boolean: true,
      });
    });

    // Junction gussets: every one in "overview" (and the gusset close-ups'
    // category), and in a close-up
    // category the ones at its own junctions (see gussetRowCategory) --
    // a gusset is also evidence of the bar design around it (an X's
    // crossing, a 2-bar 253-15's split; see the prompt in analyze-cage.js).
    {
      const gussetElm = path.elements.find((e) => e.id === "gusset_design");
      if (gussetElm) {
        const options = gussetElm.columns[0].options;
        resolveRows(gussetElm).filter((row) => isOverview || categoryDef.gussets || gussetRowCategory(row.id) === categoryId).forEach((row) => {
          let description = "Gusset (bracing plate or wrap-around sleeve) at this specific tube junction.";
          if (row.restrictOptionIds && row.restrictOptionIds.length === 1) {
            description += ' This junction only ever uses a "' + row.restrictOptionIds[0] + '" gusset by design -- default to that if a gusset is visible there at all, unless the photo clearly shows otherwise.';
          } else if (/^(main_hoop_diag_|door_(front|rear|upper|lower)_|roof_|backstay_diag_)/.test(row.id)) {
            description += ' This type of junction (253-7/253-9/253-12/253-21) conventionally uses a taco (wrap-around sleeve) gusset -- default to "taco" if a gusset is visible there but its exact shape is unclear.';
          }
          description += ' Omit entirely if this specific junction isn\'t visible in any photo at all -- do not guess presence, only shape, when it is visible.';
          flat.push({
            id: GUSSET_TAG_PREFIX + row.id + GUSSET_TAG_SUFFIX,
            name: row.label,
            description,
            options: options.map((o) => ({ id: o.id, label: o.label })),
          });
        });
      }
    }
    // Mounting feet: in their own category, each foot's design.
    if (categoryDef.feet) {
      const feetElm = path.elements.find((e) => e.id === "mounting_feet_design");
      if (feetElm) {
        resolveRows(feetElm).forEach((row) => {
          flat.push({
            id: FOOT_TAG_PREFIX + row.id + GUSSET_TAG_SUFFIX,
            name: "Mounting foot -- " + row.label,
            description: "The plate where this cage leg meets the car's floor or sill. Work out which foot the photo shows (front/windscreen-pillar leg, main hoop leg, or backstay; left or right) from what's around it, and only answer for that foot -- omit every foot that isn't clearly in the photo. Designs: a single flat plate on one surface = single plane (253-50/51/52); a plate bent over two surfaces (e.g. the floor and the sill or a side wall) = double plane (253-53); a box-shaped plate wrapping several faces = multiplane box (253-54); a plate spanning the sill/rocker panel and the floor = multiplane rocker (253-55/56); a backstay plate following the floor's curve = flat or curved (253-57).",
            options: footRowOptions(feetElm, row).map((o) => ({ id: o.id, label: o.label })),
          });
        });
      }
    }
    return flat;
  }

  // Resolves a picture tag's elementId (a normal Part 1 element id, or a
  // synthetic gusset row id from buildAiElementCatalog above) to something
  // elementSummary() can read -- {name, evaluationType, options} -- shared
  // by the picture-card chip label and the "Differences between pictures and current design" panel
  // so both describe a tagged gusset row the same way as a tagged Part 1
  // element.
  // The checklist's own label for a gusset row the current design doesn't
  // create (e.g. 253-12's roof junction gussets while the roof is a single
  // bar): the gusset rows are re-derived with each design choice switched,
  // one at a time, to each of its options until one produces that row.
  const absentGussetLabelCache = new Map();
  function absentGussetRowLabel(path, gussetElm, rowId) {
    if (absentGussetLabelCache.has(rowId)) return absentGussetLabelCache.get(rowId);
    let label = null;
    if (typeof gussetElm.rows === "function") {
      for (const elm of path.elements) {
        if (label) break;
        const values = elm.evaluationType === "choice" ? (elm.options || []).map((o) => o.id) : elm.evaluationType === "boolean" ? ["yes"] : [];
        for (const v of values) {
          const probe = (id) => (id === elm.id ? Object.assign({}, getAnswer(id), { value: v, extra: { sill_bar: "yes" } }) : getAnswer(id));
          let rows = [];
          try { rows = gussetElm.rows(probe) || []; } catch (e) { rows = []; }
          const row = rows.find((r) => r.id === rowId);
          if (row) { label = row.label; break; }
        }
      }
    }
    if (!label) return "Gusset -- " + rowId.replace(/_/g, " ");
    absentGussetLabelCache.set(rowId, label);
    return label;
  }
  function resolvePictureTagTarget(path, elementId) {
    const footRow = footTagRow(elementId);
    if (footRow) {
      const feetElm = path.elements.find((e) => e.id === "mounting_feet_design");
      if (!feetElm) return null;
      const row = resolveRows(feetElm).find((r) => r.id === footRow);
      // (A front foot tagged on a half rollcage, which has none: still named.)
      const label = row ? row.label : footRow.replace(/_/g, " ");
      return { name: "Mounting foot — " + label.charAt(0).toLowerCase() + label.slice(1), evaluationType: "choice", options: footRowOptions(feetElm, row), unexpected: !row };
    }
    if (elementId.indexOf(GUSSET_TAG_PREFIX) === 0 && elementId.endsWith(GUSSET_TAG_SUFFIX)) {
      const gussetElm = path.elements.find((e) => e.id === "gusset_design");
      if (!gussetElm) return null;
      const rowId = elementId.slice(GUSSET_TAG_PREFIX.length, -GUSSET_TAG_SUFFIX.length);
      const row = resolveRows(gussetElm).find((r) => r.id === rowId);
      // A gusset tagged on a photo where the checklist's current designs
      // don't expect one (e.g. a 2-piece 253-15 gusset while 253-15 is
      // answered as 1 bar) still gets a readable name -- it may be exactly
      // the evidence that the design answer is wrong.
      const name = row ? row.label : absentGussetRowLabel(path, gussetElm, rowId);
      return { name, evaluationType: "choice", options: gussetElm.columns[0].options, unexpected: !row };
    }
    const elm = path.elements.find((e) => e.id === elementId);
    return elm ? { name: elm.name, evaluationType: elm.evaluationType, options: elm.options } : null;
  }

  // Thin wrapper around the Vercel function -- shared by analyzePictureElements
  // below (the only caller now that whole-checklist batch analysis is gone).
  // Throws on any failure (network, non-2xx, bad JSON) rather than returning
  // an error shape, so callers can use plain try/catch.
  // Signed in (reviews.js's account): the token goes along, so a Fabricator Pro or Club Pro
  // account gets the advanced model (api/analyze-cage.js checks the plan itself).
  let authTokenFor = null; // see setAuthTokenProvider
  async function callAnalyzeCageApi(images, elements) {
    const token = authTokenFor ? await Promise.resolve(authTokenFor()).catch(() => null) : null;
    const resp = await fetch(CFG.apiUrl, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}),
      body: JSON.stringify({ images, elements }),
    });
    let json = null;
    try { json = await resp.json(); } catch (e) { /* handled below via !resp.ok / missing json */ }
    if (!resp.ok) throw new Error((json && json.error) || ("HTTP " + resp.status));
    return (json && Array.isArray(json.suggestions)) ? json.suggestions : [];
  }

  // Runs AI analysis for a single picture: the model suggests which Part 1
  // design elements (and specific gusset-junction shapes) it can see, and a
  // value for each (same shape the old whole-checklist analysis produced)
  // -- a suggestion returned for a photo already means "visible in this
  // photo" (the prompt tells the model to omit anything it can't
  // determine), so this one call both tags the picture's elements and
  // feeds "Differences between pictures and current design" below. Each tag now carries that
  // specific value (elementId + value, not just a bare id) so the 3D
  // highlight and chip label can show exactly which option was identified,
  // not just the category -- e.g. "253-9", not just "Door bar design".
  // Newly suggested elements are merged into whatever was already tagged
  // (manually, or from an earlier AI run), updating the value for any
  // element re-suggested this run but leaving every other existing tag
  // untouched. `categoryId` (see PICTURE_CATEGORIES) narrows the catalog
  // sent to the model -- see buildAiElementCatalog.
  async function analyzePictureElements(pictureId, path, categoryId) {
    pictureUiState[pictureId] = { status: "loading", error: null };
    render();
    try {
      const rec = await getPictureRecord(pictureId);
      if (!rec || !rec.photo) throw new Error("Picture not found");
      const suggestions = await callAnalyzeCageApi(
        [{ mimeType: "image/jpeg", data: rec.photo.split(",")[1] }],
        buildAiElementCatalog(path, categoryId)
      );
      const pic = state.pictures.find((p) => p.id === pictureId);
      if (pic) {
        const byId = new Map(pic.elements.map((t) => [t.elementId, t]));
        // Sill-bar suggestions (see buildAiElementCatalog's synthetic
        // "door_bars_<side>__sill_bar" catalog entries) aren't their own
        // tag -- they merge into that side's door-bar tag as `.extra`,
        // the same shape manual double-click tagging already uses.
        // Handled in a second pass so it lands correctly whether or not
        // this same run also suggested that side's door bar design.
        const sillBarSuggestions = [];
        suggestions.forEach((s) => {
          if (/__sill_bar$/.test(s.elementId)) { sillBarSuggestions.push(s); return; }
          // "No" / "None present" isn't something a photo shows -- kept as a
          // suggestion (Differences between pictures and current design) but not tagged on the picture.
          if (s.value === "no" || s.value === "none") return;
          const prior = byId.get(s.elementId);
          // Keeps a prior manual extra (e.g. a sill-bar tag) when the AI
          // re-suggests the same element with a new value, so overwriting
          // wholesale doesn't silently drop it.
          byId.set(s.elementId, { elementId: s.elementId, value: s.value, extra: prior && prior.extra, confidence: s.confidence });
        });
        sillBarSuggestions.forEach((s) => {
          const parentId = s.elementId.replace(/__sill_bar$/, "");
          const prior = byId.get(parentId) || { elementId: parentId, value: undefined, extra: undefined };
          byId.set(parentId, Object.assign({}, prior, { extra: Object.assign({}, prior.extra, { sill_bar: s.value }) }));
        });
        pic.elements = [...byId.values()];
        pic.aiSuggestions = suggestions.filter((s) => !/__sill_bar$/.test(s.elementId));
        markDirty();
      }
      pictureUiState[pictureId] = { status: "done", error: null };
    } catch (e) {
      pictureUiState[pictureId] = { status: "error", error: e.message };
    }
    render();
  }

  // Classifies a freshly batch-uploaded photo into one of PICTURE_CATEGORIES,
  // via the same analyze-cage endpoint used for element analysis -- just
  // offered a single synthetic "which area does this show" choice instead
  // of a bar-design catalog, so no server-side change was needed. Runs
  // after the picture is already visible (defaulted to "overview") so the
  // UI never blocks on this; on failure, or an unrecognized answer, it's
  // simply left in that default category for the user to move manually,
  // same as any other misplaced photo.
  // Photos uploaded through "Automatic AI sorting" wait in their own
  // holding area (category UNSORTED_PICTURES, shown under that upload
  // field) until the model places them -- never parked in a real category
  // in the meantime. Sorted a few at a time rather than all 20 at once.
  // A photo the model can't place (no answer, or its category is already
  // full) stays in the holding area with a note, for "Move to" or a retry.
  const UNSORTED_PICTURES = "unsorted";
  const TRIAGE_CONCURRENCY = 3;
  let triageQueue = [];
  let triageActive = 0;
  function queuePictureTriage(pictureId) {
    pictureTriageState[pictureId] = { status: "queued" };
    triageQueue.push(pictureId);
    pumpTriageQueue();
  }
  function pumpTriageQueue() {
    while (triageActive < TRIAGE_CONCURRENCY && triageQueue.length) {
      const id = triageQueue.shift();
      if (!state.pictures.some((p) => p.id === id)) continue; // deleted while waiting
      triageActive++;
      triagePictureCategory(id).finally(() => { triageActive--; pumpTriageQueue(); });
    }
  }
  async function triagePictureCategory(pictureId) {
    pictureTriageState[pictureId] = { status: "sorting" };
    render();
    let note = "Couldn't be sorted automatically -- use \"Move to\", or try again.";
    try {
      const rec = await getPictureRecord(pictureId);
      if (!rec || !rec.photo) return;
      const catalog = [{
        id: "photo_category",
        name: "Which part of the cage does this photo show?",
        description: "\"overview\" = a wide shot showing most/all of the cage (front 3/4, rear 3/4, side, or a full blueprint/diagram), not a close-up of one bar. \"roof_bars\" = a close-up of the bar(s) across the roof/ceiling. \"door_bars_left\"/\"door_bars_right\" = a close-up of the diagonal/cross bars between the main hoop and the door sill on that side -- use whichever side is actually visible, pick either if you can't tell left from right. \"main_rollbar\" = a close-up of the rearmost/tallest hoop showing its diagonal cross-bracing. \"backstay_diagonals\" = a close-up from a rear-interior angle showing the two backstays and any bracing between them. \"optional_bars\" = a close-up of an optional bar not covered above: the dash bar under the dashboard, a harness bar, anti-intrusion bars low in a door, a 253-31 corner brace. \"mounting_feet\" = a close-up of where a cage leg meets the floor or sill: its mounting plate (foot). Pick the single best match for what this specific photo actually shows.",
        options: PICTURE_CATEGORIES.map((c) => ({ id: c.id, label: c.label })),
      }];
      const suggestions = await callAnalyzeCageApi(
        [{ mimeType: "image/jpeg", data: rec.photo.split(",")[1] }],
        catalog
      );
      const pic = state.pictures.find((p) => p.id === pictureId);
      const choice = suggestions.find((s) => s.elementId === "photo_category");
      const cat = choice && PICTURE_CATEGORIES.find((c) => c.id === choice.value);
      if (pic && cat) {
        if (picturesInCategory(cat.id).length < categoryPictureLimit(cat)) {
          pic.category = cat.id;
          markDirty();
          note = null;
        } else {
          note = "Looks like " + cat.label + ", but that category is full -- move or delete a photo there, then use \"Move to\".";
        }
      }
    } catch (e) {
      // Stays in the holding area -- see comment above.
    }
    if (note) pictureTriageState[pictureId] = { status: "unsorted", note };
    else delete pictureTriageState[pictureId];
    render();
  }

  // Lazily loads a picture's image bytes from IndexedDB into pictureImageCache
  // the first time its card renders, then re-renders once loaded -- same
  // "kick off async work, render() again on resolve" pattern used throughout
  // this file (e.g. analyzePictureElements above).
  // A photo's record isn't there (missing: true) -- or couldn't be read: asked again a little later
  // (a few times), rather than showing "Loading..." for good.
  const pictureReadTries = {};
  function loadPictureImage(id) {
    if (pictureImageCache[id]) return;
    pictureImageCache[id] = {};
    getPictureRecord(id)
      .then((rec) => { pictureImageCache[id] = rec || { missing: true }; render(); })
      .catch(() => {
        pictureReadTries[id] = (pictureReadTries[id] || 0) + 1;
        if (pictureReadTries[id] < 4) setTimeout(() => { delete pictureImageCache[id]; render(); }, 1500 * pictureReadTries[id]);
        else { pictureImageCache[id] = { missing: true }; render(); }
      });
  }

  const PICTURE_LIMIT = 20;

  // ---- Video walk-around -> frames (beta) -------------------------------
  // A walk-around video shows how the bars connect and which side is which,
  // but a vision model samples video sparsely and at low detail -- so its
  // frames are pulled out right here in the browser (the video itself never
  // leaves the device) and go through the same photo sorting/analysis as any
  // uploaded photo. Two phases:
  //  1. Scan: sample the video (~4/s) and keep, for each second, its
  //     sharpest sample -- if it's CLEAR: sharp compared with the footage
  //     around it (+-3 s), not black, not featureless. Judged locally, not
  //     against the whole video: in a real walk-around the bright outdoor
  //     shots score many times sharper than the cage interior (measured on
  //     a sample: ~12000 outside vs ~1000-4000 inside), so one global cut
  //     would throw away exactly the frames that matter. Near-identical
  //     neighbours (standing still) collapse to the sharper one.
  //  2. Review: the clear frames as a grid, with "Frames to take" of them
  //     preselected (the sharpest of each equal stretch of the video, so the
  //     preselection covers the whole walk-around). The user discards
  //     frames outside the car and duplicate shots of the same part; only
  //     then are the chosen frames saved at full resolution and sorted.
  const VIDEO_SAMPLES_PER_SECOND = 4;
  const VIDEO_MAX_SAMPLES = 480;
  const VIDEO_WINDOW_SECONDS = 1; // one candidate per second at most
  const VIDEO_LOCAL_SECONDS = 3; // "around it" for the clarity comparison
  const VIDEO_LOCAL_FRACTION = 0.4; // of the sharpest sample around it
  const VIDEO_MIN_SCORE = 150; // below that, a frame is essentially featureless
  const VIDEO_SCORE_WIDTH = 256;
  const VIDEO_THUMB_WIDTH = 320;
  const VIDEO_DUPLICATE_DIFF = 7; // mean abs difference (0-255) of tiny grayscale copies
  const VIDEO_MAX_CANDIDATES = 80;
  // How many frames to preselect for a video: one per 5 seconds -- 12 for a
  // one-minute walk-around -- at least 4 (and never more than the pictures
  // left; see preselectVideoFrames' callers).
  const videoFramesFor = (duration) => Math.max(4, Math.min(30, Math.round(duration / 5)));
  let videoExtraction = null; // UI-only: { status: "scanning"|"review"|"saving"|"done"|"error", progress, message }
  let videoReview = null; // UI-only: { file, url, video, duration, candidates: [{t, score, thumb, selected, full?}] } during phase 2
  // (frames sent from a phone -- photo-capture.js -- have no video: url and video null, each candidate's full frame set)
  let videoFrameViewer = null; // UI-only: { index, zoomed } while a frame is open full-size (renderVideoFrameViewer)
  let videoSeekQueue = Promise.resolve(); // full-size grabs and saving share one <video>, one seek at a time
  function videoFrameScore(ctx, w, h) {
    const data = ctx.getImageData(0, 0, w, h).data;
    const gray = new Float32Array(w * h);
    let sum = 0;
    for (let i = 0, j = 0; i < data.length; i += 4, j++) { gray[j] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]; sum += gray[j]; }
    const mean = sum / (w * h);
    let lapSum = 0, lapSq = 0, n = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const k = y * w + x;
        const lap = gray[k - w] + gray[k + w] + gray[k - 1] + gray[k + 1] - 4 * gray[k];
        lapSum += lap; lapSq += lap * lap; n++;
      }
    }
    const variance = lapSq / n - (lapSum / n) * (lapSum / n);
    // A black frame (lens covered, pitch-dark footwell) is useless however sharp its few edges are.
    return { score: variance, dark: mean < 20 };
  }
  // A 32-pixel-wide grayscale copy, for spotting near-identical neighbours.
  function videoFrameSignature(sourceCanvas) {
    const c = document.createElement("canvas");
    c.width = 32; c.height = Math.max(1, Math.round(32 * sourceCanvas.height / sourceCanvas.width));
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(sourceCanvas, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const sig = new Uint8Array(c.width * c.height);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) sig[j] = (d[i] + d[i + 1] + d[i + 2]) / 3;
    return sig;
  }
  function signatureDiff(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
    return sum / a.length;
  }
  function seekVideo(video, t) {
    return new Promise((resolve, reject) => {
      // (emptied: the video was unloaded -- releaseVideoReview -- mid-seek.)
      const off = () => { ["seeked", "error", "emptied"].forEach((ev, i) => video.removeEventListener(ev, i ? fail : done)); };
      const done = () => { off(); resolve(); };
      const fail = () => { off(); reject(new Error("seek failed")); };
      video.addEventListener("seeked", done);
      video.addEventListener("error", fail);
      video.addEventListener("emptied", fail);
      video.currentTime = t;
    });
  }
  function formatVideoTime(t) {
    const m = Math.floor(t / 60), sec = Math.floor(t % 60);
    return m + ":" + String(sec).padStart(2, "0");
  }
  // A candidate at full resolution (fit for zooming), grabbed from the
  // video on first view and kept on the candidate.
  function grabFullVideoFrame(c) {
    if (c.full || c.grabbing || !videoReview) return;
    const review = videoReview;
    c.grabbing = true;
    videoSeekQueue = videoSeekQueue.then(async () => {
      if (videoReview !== review) return;
      const video = review.video;
      const scale = Math.min(1, 2048 / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      await seekVideo(video, c.t);
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      c.full = canvas.toDataURL("image/jpeg", 0.85);
    }).catch(() => {}).then(() => { c.grabbing = false; if (videoFrameViewer) render(); });
  }
  function openVideoFrameViewer(index) { videoFrameViewer = { index, zoomed: false }; render(); }
  // A kept walk-around frame is a rollcage picture (sorted into the
  // categories) unless it's marked as one of the 2 vehicle photos -- at
  // most one frame per vehicle role.
  const VIDEO_FRAME_ROLES = [
    { id: "rollcage", label: "Rollcage" },
    { id: "front", label: "3/4 front" },
    { id: "rear", label: "3/4 rear" },
  ];
  function frameRole(c) { return c.role === "front" || c.role === "rear" ? c.role : "rollcage"; }
  function setFrameRole(cands, c, role) {
    if (role === "front" || role === "rear") cands.forEach((x) => { if (x !== c && x.role === role) x.role = null; });
    c.role = role === "rollcage" ? null : role;
    c.selected = true;
  }
  function frameRoleControl(cands, c, disabled) {
    return el("div", { class: "video-frame-role", role: "group", "aria-label": "Use this frame as" },
      VIDEO_FRAME_ROLES.map((r) => el("button", {
        type: "button", disabled,
        class: "video-frame-role-btn" + (frameRole(c) === r.id ? " active" : ""),
        onclick: () => { setFrameRole(cands, c, r.id); render(); },
      }, [r.label])));
  }
  function renderVideoFrameViewer(holder) {
    if (!videoFrameViewer || !videoReview) { videoFrameViewer = null; return; }
    const cands = videoReview.candidates;
    const i = Math.max(0, Math.min(cands.length - 1, videoFrameViewer.index));
    const c = cands[i];
    grabFullVideoFrame(c);
    const go = (d) => { videoFrameViewer = { index: Math.max(0, Math.min(cands.length - 1, i + d)), zoomed: false }; render(); };
    const toggle = () => { c.selected = !c.selected; render(); };
    const close = () => { videoFrameViewer = null; render(); };
    const selectedCount = cands.filter((x) => x.selected).length;
    const img = el("img", { src: c.full || c.thumb, alt: "Video frame " + formatVideoTime(c.t), onclick: () => { videoFrameViewer.zoomed = !videoFrameViewer.zoomed; render(); } });
    const keepBtn = el("button", { class: "btn small" + (c.selected ? " secondary" : ""), onclick: toggle }, [c.selected ? "Discard this frame" : "Keep this frame"]);
    const overlay = el("div", { class: "modal-overlay video-frame-viewer", role: "dialog", "aria-modal": "true", "aria-label": "Video frame " + formatVideoTime(c.t) }, [
      el("div", { class: "video-frame-viewer-box" }, [
        el("div", { class: "video-frame-viewer-head" }, [
          el("strong", {}, ["Frame " + (i + 1) + " of " + cands.length + " -- " + formatVideoTime(c.t)]),
          el("span", { class: "video-frame-viewer-state" + (c.selected ? " kept" : "") }, [c.selected ? "✓ Kept -- " + VIDEO_FRAME_ROLES.find((r) => r.id === frameRole(c)).label : "Discarded"]),
          el("span", { class: "picture-autosort-label" }, [selectedCount + " selected" + (c.full ? "" : " · loading full resolution…")]),
        ]),
        el("div", { class: "video-frame-viewer-image" + (videoFrameViewer.zoomed ? " zoomed" : ""), title: videoFrameViewer.zoomed ? "Click to fit" : "Click to zoom in" }, [img]),
        el("div", { class: "toolbar video-frame-viewer-actions" }, [
          el("button", { class: "btn small secondary", disabled: i === 0, onclick: () => go(-1) }, ["◀ Previous"]),
          keepBtn,
          c.selected ? frameRoleControl(cands, c, false) : null,
          el("button", { class: "btn small secondary", disabled: i === cands.length - 1, onclick: () => go(1) }, ["Next ▶"]),
          el("button", { class: "btn small secondary", onclick: close }, ["Close"]),
        ]),
        el("div", { class: "picture-autosort-label" }, ["Click the image to zoom in or out · ← → to move between frames · space to keep/discard · Esc to close"]),
      ]),
    ]);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    overlay.tabIndex = -1;
    overlay.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
      else if (e.key === " ") { e.preventDefault(); toggle(); }
      else if (e.key === "Escape") { e.preventDefault(); close(); }
    });
    holder.appendChild(overlay);
    requestAnimationFrame(() => overlay.focus());
    // Warm up the neighbours so stepping through feels instant.
    if (cands[i + 1]) grabFullVideoFrame(cands[i + 1]);
  }
  // Another rollcage opened (resetRollcageUi): the walk-around goes, and a
  // scan or save still running stops (each checks videoGeneration after
  // every wait) instead of finishing into the new rollcage.
  let videoGeneration = 0;
  function resetVideoWalkaround() {
    videoGeneration++;
    releaseVideoReview();
    videoExtraction = null;
    videoSeekQueue = Promise.resolve();
  }
  function releaseVideoReview() {
    videoFrameViewer = null;
    if (!videoReview) return;
    if (videoReview.url) URL.revokeObjectURL(videoReview.url);
    if (videoReview.video) { videoReview.video.removeAttribute("src"); videoReview.video.load(); }
    videoReview = null;
  }
  // The preselection: the sharpest clear frame of each of `wanted` equal
  // stretches of the video (a stretch with none gives its slot to the
  // sharpest frames left over).
  function preselectVideoFrames(candidates, duration, wanted) {
    candidates.forEach((c) => { c.selected = false; c.role = null; });
    const n = Math.min(wanted, candidates.length);
    const picked = new Set();
    for (let k = 0; k < n; k++) {
      const from = k * duration / n, to = (k + 1) * duration / n;
      const inStretch = candidates.filter((c) => c.t >= from && c.t < to && !picked.has(c));
      if (inStretch.length) picked.add(inStretch.reduce((x, y) => (y.score > x.score ? y : x)));
    }
    candidates.slice().sort((x, y) => y.score - x.score).forEach((c) => { if (picked.size < n) picked.add(c); });
    picked.forEach((c) => { c.selected = true; });
  }
  // Phase 1.
  async function scanVideoFrames(file) {
    releaseVideoReview();
    const gen = videoGeneration;
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    const setStatus = (status, progress, message) => { videoExtraction = { status, progress, message }; render(); };
    // Another rollcage was opened meanwhile: drop the scan.
    const stale = () => gen !== videoGeneration;
    try {
      await new Promise((resolve, reject) => {
        video.addEventListener("loadeddata", resolve, { once: true });
        video.addEventListener("error", () => reject(new Error("unreadable")), { once: true });
      });
      let duration = video.duration;
      // Some recordings (browser-made WebM) only learn their length once
      // played to the end -- seeking far past it makes the browser find it.
      if (!isFinite(duration) && video.videoWidth) {
        await seekVideo(video, 1e9).catch(() => {});
        duration = video.duration;
      }
      if (!isFinite(duration) || duration <= 0 || !video.videoWidth) throw new Error("unreadable");
      const count = Math.max(1, Math.min(VIDEO_MAX_SAMPLES, Math.ceil(duration * VIDEO_SAMPLES_PER_SECOND)));
      const sw = VIDEO_SCORE_WIDTH, sh = Math.max(1, Math.round(sw * video.videoHeight / video.videoWidth));
      const small = document.createElement("canvas");
      small.width = sw; small.height = sh;
      const sctx = small.getContext("2d", { willReadFrequently: true });
      const thumbCanvas = document.createElement("canvas");
      thumbCanvas.width = VIDEO_THUMB_WIDTH; thumbCanvas.height = Math.max(1, Math.round(VIDEO_THUMB_WIDTH * video.videoHeight / video.videoWidth));
      const tctx = thumbCanvas.getContext("2d");
      const samples = [];
      for (let i = 0; i < count; i++) {
        const t = Math.min(duration - 0.05, (i + 0.5) * duration / count);
        await seekVideo(video, t);
        if (stale()) throw new Error("stale");
        sctx.drawImage(video, 0, 0, sw, sh);
        const { score, dark } = videoFrameScore(sctx, sw, sh);
        const sample = { t, score, dark, sig: videoFrameSignature(small) };
        // Thumbnails only for frames that could make the cut.
        if (!dark) { tctx.drawImage(video, 0, 0, thumbCanvas.width, thumbCanvas.height); sample.thumb = thumbCanvas.toDataURL("image/jpeg", 0.75); }
        samples.push(sample);
        if (i % 4 === 0) setStatus("scanning", i / count, "Scanning the video for clear frames…");
      }
      // Each second's sharpest usable sample, kept if it's clear compared
      // with the footage around it.
      const usable = samples.filter((x) => !x.dark && x.thumb);
      const windows = new Map();
      usable.forEach((x) => {
        const w = Math.floor(x.t / VIDEO_WINDOW_SECONDS);
        if (!windows.has(w) || x.score > windows.get(w).score) windows.set(w, x);
      });
      let clear = [...windows.values()].sort((x, y) => x.t - y.t).filter((x) => {
        const around = usable.filter((y) => Math.abs(y.t - x.t) <= VIDEO_LOCAL_SECONDS);
        const localMax = Math.max(...around.map((y) => y.score));
        return x.score >= VIDEO_MIN_SCORE && x.score >= localMax * VIDEO_LOCAL_FRACTION;
      });
      // Near-identical neighbours: keep the sharper one.
      const kept = [];
      clear.forEach((x) => {
        const prev = kept[kept.length - 1];
        if (prev && signatureDiff(prev.sig, x.sig) < VIDEO_DUPLICATE_DIFF) { if (x.score > prev.score) kept[kept.length - 1] = x; }
        else kept.push(x);
      });
      clear = kept;
      if (clear.length > VIDEO_MAX_CANDIDATES) {
        const best = new Set(clear.slice().sort((x, y) => y.score - x.score).slice(0, VIDEO_MAX_CANDIDATES));
        clear = clear.filter((x) => best.has(x));
      }
      if (!clear.length) throw new Error("no clear frames");
      const candidates = clear.map((x) => ({ t: x.t, score: x.score, thumb: x.thumb, selected: false }));
      videoReview = { file, url, video, duration, candidates };
      const remaining = PICTURE_LIMIT - state.pictures.length;
      preselectVideoFrames(candidates, duration, Math.max(0, Math.min(videoFramesFor(duration), remaining)));
      setStatus("review", 1, candidates.length + " clear frame" + (candidates.length === 1 ? "" : "s") + " found in " + formatVideoTime(duration) + " of video.");
    } catch (e) {
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      video.load();
      if (e.message === "stale" || stale()) return;
      setStatus("error", 0, e.message === "unreadable"
        ? "This browser can't read that video. iPhone videos (HEVC) may need Safari, or Settings > Camera > Formats > Most Compatible."
        : e.message === "no clear frames" ? "No clear frames found in that video -- try a slower, steadier walk-around with more light."
        : "Couldn't take frames from that video (" + e.message + ").");
    }
  }
  // Phase 1, for a walk-around recorded on a phone (photo-capture.js's "Use my
  // phone"): the phone sent its clearest frames, about one per second, in order.
  async function loadPhoneFrames(frames, name) {
    releaseVideoReview();
    const gen = videoGeneration;
    const setStatus = (status, progress, message) => { videoExtraction = { status, progress, message }; render(); };
    try {
      const candidates = [];
      for (let i = 0; i < frames.length; i++) {
        const img = await new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = () => reject(new Error("unreadable frame")); im.src = frames[i]; });
        if (gen !== videoGeneration) return;
        const sw = VIDEO_SCORE_WIDTH, sh = Math.max(1, Math.round(sw * img.naturalHeight / img.naturalWidth));
        const small = document.createElement("canvas");
        small.width = sw; small.height = sh;
        const sctx = small.getContext("2d", { willReadFrequently: true });
        sctx.drawImage(img, 0, 0, sw, sh);
        const { score } = videoFrameScore(sctx, sw, sh);
        const thumb = document.createElement("canvas");
        thumb.width = VIDEO_THUMB_WIDTH; thumb.height = Math.max(1, Math.round(VIDEO_THUMB_WIDTH * img.naturalHeight / img.naturalWidth));
        thumb.getContext("2d").drawImage(img, 0, 0, thumb.width, thumb.height);
        candidates.push({ t: i, score, thumb: thumb.toDataURL("image/jpeg", 0.75), full: frames[i], selected: false });
        if (i % 4 === 0) setStatus("scanning", i / frames.length, "Reading the frames from the phone…");
      }
      if (!candidates.length) throw new Error("no frames");
      const duration = candidates.length;
      videoReview = { file: { name: name || "Phone walk-around" }, url: null, video: null, duration, candidates };
      const remaining = PICTURE_LIMIT - state.pictures.length;
      preselectVideoFrames(candidates, duration, Math.max(0, Math.min(videoFramesFor(duration), remaining)));
      setStatus("review", 1, candidates.length + " clear frame" + (candidates.length === 1 ? "" : "s") + " received from the phone.");
    } catch (e) {
      if (gen !== videoGeneration) return;
      setStatus("error", 0, "Couldn't read the frames from the phone (" + e.message + ").");
    }
  }
  // Phase 2 done: the chosen frames, at full photo resolution, into sorting.
  async function saveSelectedVideoFrames() {
    const review = videoReview;
    if (!review) return;
    const gen = videoGeneration;
    videoFrameViewer = null;
    await videoSeekQueue;
    if (gen !== videoGeneration) return;
    const vehiclePicks = review.candidates.filter((c) => c.selected && frameRole(c) !== "rollcage");
    const picks = review.candidates.filter((c) => c.selected && frameRole(c) === "rollcage").slice(0, Math.max(0, PICTURE_LIMIT - state.pictures.length));
    if (!picks.length && !vehiclePicks.length) return;
    const video = review.video;
    // A frame at full photo resolution: grabbed from the video, or (sent from a phone) already one.
    let full = null, fctx = null;
    if (video) {
      const scale = Math.min(1, 2048 / Math.max(video.videoWidth, video.videoHeight));
      full = document.createElement("canvas");
      full.width = Math.round(video.videoWidth * scale);
      full.height = Math.round(video.videoHeight * scale);
      fctx = full.getContext("2d");
    }
    async function frameDataUrl(c) {
      if (!video) return c.full;
      await seekVideo(video, c.t);
      fctx.drawImage(video, 0, 0, full.width, full.height);
      return full.toDataURL("image/jpeg", 0.85);
    }
    const ids = [];
    try {
      // Vehicle photos first: straight into their slot, replacing any photo
      // already there.
      for (const c of vehiclePicks) {
        const slot = frameRole(c);
        videoExtraction = { status: "saving", progress: 0, message: "Saving the 3/4 " + slot + " photo…" };
        render();
        const dataUrl = await frameDataUrl(c);
        if (gen !== videoGeneration) return; // another rollcage opened meanwhile
        const id = picUid();
        const old = state.vehiclePhotos[slot];
        if (old) { deletePictureRecord(old.id); delete pictureImageCache[old.id]; }
        putPictureRecord(id, { photo: dataUrl, screenshot: null });
        pictureImageCache[id] = { photo: dataUrl };
        state.vehiclePhotos[slot] = { id };
      }
      for (let i = 0; i < picks.length; i++) {
        videoExtraction = { status: "saving", progress: i / picks.length, message: "Saving frame " + (i + 1) + " of " + picks.length + "…" };
        render();
        const dataUrl = await frameDataUrl(picks[i]);
        if (gen !== videoGeneration) return;
        const id = picUid();
        putPictureRecord(id, { photo: dataUrl, screenshot: null });
        pictureImageCache[id] = { photo: dataUrl };
        state.pictures.push({ id, elements: [], aiSuggestions: [], hasScreenshot: false, category: UNSORTED_PICTURES, videoFrame: { name: review.file.name, t: picks[i].t } });
        ids.push(id);
      }
      const vehicleText = vehiclePicks.map((c) => "3/4 " + frameRole(c)).join(" and ");
      videoExtraction = { status: "done", progress: 1, message: [
        vehicleText ? "Vehicle photo" + (vehiclePicks.length === 1 ? "" : "s") + " set: " + vehicleText + "." : "",
        ids.length ? ids.length + " rollcage frame" + (ids.length === 1 ? "" : "s") + " added from the video -- they're being sorted below." : "",
      ].filter(Boolean).join(" ") };
    } catch (e) {
      if (gen !== videoGeneration) return;
      videoExtraction = { status: "error", progress: 0, message: "Couldn't save the frames (" + e.message + ")." };
    }
    releaseVideoReview();
    if (ids.length || vehiclePicks.length) markDirty();
    ids.forEach((id) => queuePictureTriage(id));
    render();
  }
  function renderVideoWalkaround(totalRemaining) {
    const status = videoExtraction && videoExtraction.status;
    const busy = status === "scanning" || status === "saving";
    const max = Math.max(0, totalRemaining);
    const children = [
      el("h3", { class: "picture-category-heading" }, ["Video walk-around"]),
      el("div", { class: "picture-autosort-label" }, [
        "Record a slow walk-around of the car and its cage (outside for the vehicle shots, then doors open, inside the cage). Every clear frame is pulled out of it for you to pick from: mark one 3/4 front and one 3/4 rear frame as the vehicle pictures, and the rest you keep become rollcage pictures, sorted into the categories below. The video itself stays on this device.",
      ]),
    ];
    if (!videoReview) {
      const input = el("input", {
        type: "file", accept: "video/*", disabled: busy || max <= 0 || !!state.pictureSelectMode,
        onchange: (e) => { const file = e.target.files && e.target.files[0]; e.target.value = ""; if (file) scanVideoFrames(file); },
        // A walk-around recorded on a phone (photo-capture.js): its clearest frames.
        "onphotocapture:frames": (e) => { if (e.detail && e.detail.frames && e.detail.frames.length) loadPhoneFrames(e.detail.frames, e.detail.name); },
      });
      // A little looping walk-around beside the file picker, in place of an icon.
      children.push(el("div", { class: "video-walkaround-row" }, [
        el("img", { class: "video-walkaround-anim", src: "images/walkaround.gif", alt: "", width: "96", height: "72" }),
        input,
      ]));
      if (max <= 0) children.push(el("div", { class: "ai-status" }, ["Picture limit reached (" + PICTURE_LIMIT + ") -- delete some photos to take frames from a video."]));
    } else {
      // Phase 2: review.
      const cands = videoReview.candidates;
      const kept = cands.filter((c) => c.selected);
      const selected = kept.length;
      const rollcageKept = kept.filter((c) => frameRole(c) === "rollcage").length;
      const vehicleKept = kept.filter((c) => frameRole(c) !== "rollcage").map((c) => "3/4 " + frameRole(c));
      const over = rollcageKept > max;
      children.push(el("div", { class: "video-review-head" }, [
        el("strong", {}, [selected + " of " + cands.length + " frames kept" + (vehicleKept.length ? " (" + vehicleKept.join(", ") + " + " + rollcageKept + " rollcage)" : "")]),
        el("span", { class: "picture-autosort-label" }, [" -- click a frame to keep or discard it, and pick what a kept frame is for under it (rollcage, or the 3/4 front / rear vehicle photo); 🔍 (or double-click) opens it full size, where you can zoom in and step through the frames. Discard the other outside shots and duplicate shots of the same part."]),
      ]));
      if (over) children.push(el("div", { class: "ai-status ai-error" }, ["Only " + max + " more rollcage picture" + (max === 1 ? "" : "s") + " fit (limit " + PICTURE_LIMIT + ") -- discard " + (rollcageKept - max) + " more."]));
      const grid = el("div", { class: "video-review-grid" });
      cands.forEach((c, index) => {
        grid.appendChild(el("div", { class: "video-review-cell" }, [
          el("button", {
            type: "button", class: "video-review-frame" + (c.selected ? " selected" : ""), disabled: busy,
            title: formatVideoTime(c.t) + (c.selected ? " -- selected, click to discard" : " -- click to keep"),
            onclick: () => { c.selected = !c.selected; render(); },
            ondblclick: () => openVideoFrameViewer(index),
          }, [
            el("img", { src: c.thumb, alt: "Video frame " + formatVideoTime(c.t) }),
            el("span", { class: "video-review-time" }, [formatVideoTime(c.t)]),
            c.selected ? el("span", { class: "video-review-check" }, ["✓"]) : null,
          ]),
          el("button", { type: "button", class: "video-review-zoom", title: "View full size", "aria-label": "View frame " + formatVideoTime(c.t) + " full size", disabled: busy, onclick: () => openVideoFrameViewer(index) }, ["🔍"]),
          c.selected ? frameRoleControl(cands, c, busy) : null,
        ]));
      });
      children.push(grid);
      children.push(el("div", { class: "toolbar" }, [
        el("button", { class: "btn small", disabled: busy || !selected || over, onclick: saveSelectedVideoFrames }, [
          (vehicleKept.length ? "Set " + vehicleKept.join(" + ") + (rollcageKept ? ", add " : "") : "Add ") + (rollcageKept ? rollcageKept + " rollcage frame" + (rollcageKept === 1 ? "" : "s") + " and sort (beta)" : ""),
        ]),
        el("button", { class: "btn small secondary", disabled: busy, onclick: () => { cands.forEach((c) => { c.selected = true; }); render(); } }, ["Select all"]),
        el("button", { class: "btn small secondary", disabled: busy, onclick: () => { cands.forEach((c) => { c.selected = false; }); render(); } }, ["Select none"]),
        el("button", { class: "btn small secondary", disabled: busy, onclick: () => { preselectVideoFrames(cands, videoReview.duration, Math.min(videoFramesFor(videoReview.duration), max)); render(); } }, ["Reset preselection"]),
        el("button", { class: "btn small secondary", disabled: busy, onclick: () => { releaseVideoReview(); videoExtraction = null; render(); } }, ["Cancel"]),
      ]));
    }
    if (videoExtraction && (status !== "review" || videoReview)) {
      children.push(el("div", { class: "ai-status" + (status === "error" ? " ai-error" : "") }, [videoExtraction.message]));
      if (busy) children.push(el("div", { class: "score-bar-outer" }, [el("div", { class: "score-bar-inner", style: "width:" + Math.round(videoExtraction.progress * 100) + "%" })]));
    }
    return el("div", { class: "picture-category-section picture-autosort-field", id: "pictures-video" }, children);
  }
  // Soft cap per category -- enforced on direct category uploads and on
  // the batch auto-sort uploader, but NOT when moving a picture in
  // manually via "Move to" (an explicit correction shouldn't be blocked by
  // it -- see renderPictureCard). Most categories use this default; a
  // category can override it with its own `limit` (see "overview" above).
  const PICTURE_CATEGORY_LIMIT = 3;
  function categoryPictureLimit(cat) {
    return cat.limit || PICTURE_CATEGORY_LIMIT;
  }

  function picturesInCategory(categoryId) {
    return state.pictures.filter((p) => (p.category || "overview") === categoryId);
  }
  // The category a picture is judged as (AI analysis catalog, report
  // grouping) -- a photo still waiting to be sorted counts as overview.
  function pictureCategoryFor(pic) {
    const c = pic.category || "overview";
    return c === UNSORTED_PICTURES ? "overview" : c;
  }

  // One picture card: photo, delete, a "Move to" control (any category
  // other than the one it's already in), tagged-element chips, and the
  // Edit/AI-analysis actions. Shared by every category section below.
  // A picture card is just its photo until clicked (pictureCardsOpen), with
  // the number of elements tagged in its corner -- hovering the number
  // shows the tagged parts on the 3D model. It's open while being edited,
  // during the tour, or while waiting to be sorted (it needs "Move to").
  function renderPictureCard(pic, path, tourAnchors) {
    loadPictureImage(pic.id);
    const cached = pictureImageCache[pic.id] || {};
    const editingThis = state.pictureSelectMode && state.pictureSelectMode.pictureId === pic.id;
    const expanded = editingThis || (tourAnchors && !!state.tour) || pic.category === UNSORTED_PICTURES || pictureCardsOpen.has(pic.id);
    const card = el("div", { class: "picture-card" + (expanded ? "" : " picture-card-collapsed") });
    if (tourAnchors) card.id = "tour-picture-card";
    if (pic.videoFrame) card.appendChild(el("div", { class: "picture-video-frame", title: pic.videoFrame.name }, ["Video frame " + formatVideoTime(pic.videoFrame.t)]));
    const tagged = editingThis ? [...state.pictureSelectMode.selected.keys()] : (pic.elements || []).map((t) => t.elementId);
    const tagNames = tagged.map((id) => { const target = resolvePictureTagTarget(path, id); return target ? target.name : id; });
    const count = el("span", {
      class: "picture-tag-count" + (tagged.length ? "" : " none"),
      title: tagged.length ? (pic.hasScreenshot && cached.screenshot ? "" : tagNames.join("\n")) : "No elements tagged yet",
    }, [
      String(tagged.length),
      // The tagged parts on the 3D model, shown while hovering the number.
      tagged.length && pic.hasScreenshot && cached.screenshot
        ? el("span", { class: "picture-tag-preview" }, [el("img", { src: cached.screenshot, alt: "Tagged parts" }), el("span", { class: "picture-tag-preview-names" }, [tagNames.join(" · ")])])
        : null,
    ]);
    const toggle = () => { if (pictureCardsOpen.has(pic.id)) pictureCardsOpen.delete(pic.id); else pictureCardsOpen.add(pic.id); render(); };
    card.appendChild(el("div", { class: "picture-card-photo-wrap" }, [
      cached.photo
        ? el("img", {
            class: "picture-card-photo zoomable", src: cached.photo, alt: "",
            title: expanded ? "Click to view full screen" : "Click for its tags and actions",
            onclick: () => (expanded ? openPictureGallery(pic.id) : toggle()),
          })
        : el("div", { class: "picture-card-photo picture-card-loading", title: cached.missing ? "This photo isn't stored on this device (it couldn't be saved, or was removed): delete it, or add it again" : "",
            onclick: cached.missing && !expanded ? toggle : null }, [cached.missing ? "Photo missing" : "Loading..."]),
      count,
    ]));
    if (!expanded) return card;
    if (pictureCardsOpen.has(pic.id) && !editingThis) {
      card.appendChild(el("button", { type: "button", class: "picture-card-collapse", title: "Show just the photo", onclick: toggle }, ["▴ Less"]));
    }
    card.appendChild(
      el(
        "button",
        {
          class: "btn small secondary picture-card-delete",
          disabled: !!state.pictureSelectMode,
          onclick: () => {
            if (!confirm("Delete this photo" + (pic.elements && pic.elements.length ? " and its " + pic.elements.length + " tagged element" + (pic.elements.length === 1 ? "" : "s") : "") + "? This can't be undone.")) return;
            state.pictures = state.pictures.filter((p) => p.id !== pic.id);
            delete pictureImageCache[pic.id];
            delete pictureUiState[pic.id];
            delete pictureTriageState[pic.id];
            deletePictureRecord(pic.id);
            markDirty();
            render();
          },
        },
        ["Delete photo"]
      )
    );

    const moveSelect = el("select", {
      id: tourAnchors ? "tour-picture-move" : undefined,
      class: "picture-category-select",
      disabled: !!state.pictureSelectMode,
      onchange: (e) => {
        if (!e.target.value) return;
        pic.category = e.target.value;
        markDirty();
        render();
      },
    });
    moveSelect.appendChild(el("option", { value: "" }, ["Move to…"]));
    PICTURE_CATEGORIES.filter((c) => c.id !== (pic.category || "overview")).forEach((c) => {
      moveSelect.appendChild(el("option", { value: c.id }, [c.label]));
    });
    card.appendChild(moveSelect);

    if (pic.category === UNSORTED_PICTURES) {
      const t = pictureTriageState[pic.id];
      if (t && (t.status === "sorting" || t.status === "queued")) {
        card.appendChild(el("div", { class: "ai-status ai-busy" + (t.status === "sorting" ? " ai-spinning" : "") }, [t.status === "sorting" ? "Sorting into a category…" : "Waiting to be sorted…"]));
      } else {
        card.appendChild(el("div", { class: "ai-status" }, [(t && t.note) || "Not sorted yet."]));
        card.appendChild(el("button", { class: "btn small secondary", disabled: !!state.pictureSelectMode, onclick: () => queuePictureTriage(pic.id) }, ["Sort again (beta)"]));
      }
    }

    // A tagged element shows its specific value (same granularity Part
    // 1's own answers show, via elementSummary) when one is known --
    // e.g. "Roof bar design: 253-12: ..." rather than just "Roof bar
    // design". A tag's value is known when the AI supplied it, or when
    // it was manually tagged while that element already had a
    // checklist answer -- see resolvePictureTagForFile. Falls back to
    // just the category/row name otherwise.
    // While this picture is being edited, the list follows the in-progress
    // selection (what the 3D model shows) rather than the last-saved tags.
    // Each tag's × removes that element from this picture -- from the
    // in-progress selection while editing, otherwise straight from its
    // saved tags (and the AI's suggestion for it from this photo).
    const chips = el("div", { class: "picture-elements" });
    const editing = state.pictureSelectMode && state.pictureSelectMode.pictureId === pic.id;
    const tags = editing
      ? [...state.pictureSelectMode.selected.entries()].map(([elementId, t]) => (
          { elementId, value: t.value, extra: t.extra, confidence: pictureTagConfidence(pic, elementId, t) }))
      : pic.elements;
    const removeTag = (elementId) => {
      if (editing) {
        state.pictureSelectMode.selected.delete(elementId);
      } else {
        pic.elements = pic.elements.filter((t) => t.elementId !== elementId);
        pic.aiSuggestions = (pic.aiSuggestions || []).filter((sg) => sg.elementId !== elementId);
        markDirty();
      }
      render();
    };
    // A long list (overview shots tag most of the cage) starts collapsed
    // behind a count -- always open while this picture is being edited.
    const collapsible = !editing && tags.length > PICTURE_TAGS_COLLAPSE_AT;
    const tagsOpen = !collapsible || pictureTagsOpen.has(pic.id);
    if (collapsible) {
      card.appendChild(el("button", {
        type: "button", class: "picture-elements-toggle", "aria-expanded": tagsOpen ? "true" : "false",
        onclick: () => { if (tagsOpen) pictureTagsOpen.delete(pic.id); else pictureTagsOpen.add(pic.id); render(); },
      }, [(tagsOpen ? "▾ " : "▸ ") + tags.length + " rollcage elements tagged"]));
    }
    if (tags.length) {
      if (tagsOpen) tags.forEach((tag) => {
        const target = resolvePictureTagTarget(path, tag.elementId);
        let label = target ? (tag.value ? target.name + ": " + elementSummary(target, { value: tag.value }) : target.name) : tag.elementId;
        if (tag.extra && tag.extra.sill_bar === "yes") label += " + sill bar";
        const canRemove = editing || !state.pictureSelectMode;
        // AI tags carry the model's own confidence -- a low one is worth a
        // second look (and is one click to remove).
        const conf = tag.confidence;
        chips.appendChild(el("span", { class: "picture-element-chip" + (conf ? " ai-" + conf : ""), title: conf ? "AI suggestion, " + conf + " confidence" : "" }, [
          // While editing, the color its bars have in the 3D model.
          editing ? el("span", { class: "picture-element-swatch", style: "background:" + pictureTagColor(conf), "aria-hidden": "true" }) : null,
          label,
          conf ? el("span", { class: "picture-element-confidence" }, ["AI · " + conf]) : null,
          canRemove ? el("button", { type: "button", class: "picture-element-remove", title: "Remove from this picture", "aria-label": "Remove " + label + " from this picture", onclick: () => removeTag(tag.elementId) }, ["×"]) : null,
        ]));
      });
    } else {
      chips.appendChild(el("span", { class: "picture-elements-empty" }, ["No elements tagged yet"]));
    }
    if (tagsOpen) card.appendChild(chips);
    // While editing: drop every AI tag at once (a picture whose AI results
    // aren't worth keeping), keeping those entered by hand.
    const aiTagCount = editing ? tags.filter((t) => t.confidence).length : 0;
    if (aiTagCount) {
      card.appendChild(el("button", {
        type: "button", class: "btn small secondary picture-remove-ai",
        onclick: () => {
          tags.forEach((t) => { if (t.confidence) state.pictureSelectMode.selected.delete(t.elementId); });
          render();
        },
      }, ["Remove all " + aiTagCount + " AI tag" + (aiTagCount === 1 ? "" : "s")]));
    }
    // 253-14 roof and 253-22 backstay V always come together -- a picture
    // tagged with one and a different design for the other is worth a look.
    const tagValue = (id) => { const t = tags.find((x) => x.elementId === id); return t && t.value; };
    const roofTag = tagValue("roof_bars"), backstayTag = tagValue("backstay_diagonals");
    if ((roofTag === "253-14" && backstayTag && backstayTag !== "253-22") || (backstayTag === "253-22" && roofTag && roofTag !== "253-14")) {
      card.appendChild(el("div", { class: "picture-pairing-note" }, [
        "A 253-14 roof always comes with a 253-22 backstay V -- check which one is right (the V is sometimes painted a different colour).",
      ]));
    }

    const ui = pictureUiState[pic.id] || { status: "idle" };
    card.appendChild(
      el("div", { class: "toolbar" }, [
        el(
          "button",
          {
            class: "btn small secondary",
            // Disabled for every card (not just the others) while any
            // picture is being edited -- the sticky viewer's Done/Cancel
            // is the only way in or out of that mode; re-clicking this
            // for the SAME picture would silently reset in-progress,
            // unsaved edits back to its last-saved tags.
            id: tourAnchors ? "tour-picture-edit" : undefined,
            disabled: !!state.pictureSelectMode,
            onclick: () => {
              state.pictureSelectMode = { pictureId: pic.id, selected: new Map(pic.elements.map((t) => [t.elementId, { value: t.value, extra: t.extra || {} }])) };
              render();
            },
          },
          ["Edit rollcage elements"]
        ),
        el(
          "button",
          {
            class: "btn small secondary",
            id: tourAnchors ? "tour-picture-ai" : undefined,
            disabled: ui.status === "loading" || !!state.pictureSelectMode,
            onclick: () => analyzePictureElements(pic.id, path, pictureCategoryFor(pic)),
          },
          [ui.status === "loading" ? el("span", { class: "ai-busy ai-spinning" }, ["Analyzing…"]) : "AI analysis (beta)"]
        ),
      ])
    );
    if (ui.status === "error") card.appendChild(el("div", { class: "ai-status ai-error" }, ["Analysis failed: " + ui.error]));

    if (pic.hasScreenshot && cached.screenshot) {
      card.appendChild(el("div", { class: "picture-screenshot-label" }, ["Selected parts:"]));
      card.appendChild(el("img", { class: "picture-card-screenshot", src: cached.screenshot, alt: "" }));
    }
    return card;
  }

  // The YouTube video id in a youtu.be / youtube.com (watch, shorts, embed,
  // live) link, or a bare 11-character id; null if there isn't one.
  function youTubeVideoId(text) {
    const s = String(text || "").trim();
    if (/^[\w-]{11}$/.test(s)) return s;
    let url;
    try { url = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s); } catch (e) { return null; }
    const host = url.hostname.replace(/^(www\.|m\.|music\.)/, "");
    let id = null;
    if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = url.searchParams.get("v") || (url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/) || [])[1];
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  }
  // A walk-around video of this cage (from its template, or a link the user
  // entered), saved with the vehicle -- watch it in the app's video viewer,
  // change it to the actual cage's own video, or remove it.
  let videoOverviewEdit = null; // UI only: { text, error } while editing
  function renderVideoOverview() {
    const video = state.vehicle && state.vehicle.video;
    const box = el("div", { class: "picture-video-overview" });
    const startEdit = () => { videoOverviewEdit = { text: "", error: null }; render(); };
    if (videoOverviewEdit) {
      const input = el("input", {
        type: "url", class: "picture-video-input", value: videoOverviewEdit.text, placeholder: "YouTube link, e.g. https://youtu.be/...",
        "aria-label": "YouTube video link",
        oninput: (e) => { videoOverviewEdit.text = e.target.value; },
        onkeydown: (e) => { if (e.key === "Enter") save(); else if (e.key === "Escape") { videoOverviewEdit = null; render(); } },
      });
      const save = () => {
        const id = youTubeVideoId(videoOverviewEdit.text);
        if (!id) { videoOverviewEdit.error = "That doesn't look like a YouTube video link."; render(); return; }
        state.vehicle.video = { id, title: "" };
        videoOverviewEdit = null;
        markDirty();
        render();
        // The video's own title, when YouTube shares it (best effort).
        fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://youtu.be/" + id))
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => { if (j && j.title && state.vehicle.video && state.vehicle.video.id === id) { state.vehicle.video.title = j.title; render(); } })
          .catch(() => {});
      };
      box.appendChild(el("span", {}, [video ? "New video overview:" : "Video overview:"]));
      box.appendChild(input);
      box.appendChild(el("button", { class: "btn small", onclick: save }, ["Save"]));
      box.appendChild(el("button", { class: "btn small secondary", onclick: () => { videoOverviewEdit = null; render(); } }, ["Cancel"]));
      if (videoOverviewEdit.error) box.appendChild(el("div", { class: "save-as-error picture-video-error" }, [videoOverviewEdit.error]));
      setTimeout(() => { if (document.activeElement !== input) input.focus(); }, 0);
      return box;
    }
    if (!video || !video.id) {
      box.classList.add("empty");
      box.appendChild(el("button", { class: "btn small secondary", disabled: !!state.pictureSelectMode, onclick: startEdit }, ["Add a video overview"]));
      box.appendChild(el("span", {}, ["Link a YouTube walk-around video of this cage."]));
      return box;
    }
    box.appendChild(el("button", { class: "btn small", onclick: () => { state.mediaViewer = { video: video.id, caption: video.title || "Video overview" }; render(); } }, ["Watch video ▶"]));
    box.appendChild(el("span", { class: "picture-video-title" }, ["Video overview of this cage" + (video.title ? ": " + video.title : "")]));
    box.appendChild(el("button", { class: "btn small secondary", disabled: !!state.pictureSelectMode, onclick: startEdit }, ["Change video"]));
    box.appendChild(el("button", { class: "btn small secondary", disabled: !!state.pictureSelectMode, onclick: () => { delete state.vehicle.video; markDirty(); render(); } }, ["Remove"]));
    return box;
  }

  function renderPictures(root, path) {
    const panel = el("div", { class: "panel pictures-panel", id: "pictures-panel" });
    const howItWorks = el("button", { class: "btn secondary", onclick: () => startTour("pictures") }, ["How it works"]);
    panel.appendChild(
      collapsiblePanelHeader("Pictures", state.picturesExpanded, () => {
        state.picturesExpanded = !state.picturesExpanded;
        render();
      }, [howItWorks])
    );
    if (!state.picturesExpanded) {
      root.appendChild(panel);
      return;
    }
    panel.appendChild(renderVideoOverview());
    // The first picture card rendered carries the tour's anchor ids.
    let tourCardPending = true;
    const card = (pic) => { const c = renderPictureCard(pic, path, tourCardPending); tourCardPending = false; return c; };

    const totalRemaining = PICTURE_LIMIT - state.pictures.length;
    const sortInput = el("input", {
      type: "file",
      accept: "image/*",
      multiple: true,
      disabled: totalRemaining <= 0 || !!state.pictureSelectMode,
      onchange: (e) => {
        const files = [...(e.target.files || [])].slice(0, totalRemaining);
        if (!files.length) return;
        Promise.all(files.map((f) => compressImageToDataUrl(f, 2048, 0.85))).then((dataUrls) => {
          const ids = [];
          dataUrls.forEach((dataUrl) => {
            const id = picUid();
            state.pictures.push({ id, elements: [], aiSuggestions: [], hasScreenshot: false, category: UNSORTED_PICTURES });
            putPictureRecord(id, { photo: dataUrl, screenshot: null });
            ids.push(id);
          });
          markDirty();
          ids.forEach((id) => queuePictureTriage(id));
          render();
        });
      },
    });
    const unsorted = picturesInCategory(UNSORTED_PICTURES);
    const sortSection = el("div", { class: "picture-category-section picture-autosort-field", id: "pictures-autosort" }, [
      el("h3", { class: "picture-category-heading" }, ["Bulk upload with automatic AI sorting" + (unsorted.length ? " (" + unsorted.length + " waiting)" : "")]),
      el("div", { class: "picture-autosort-label" }, ["Upload up to " + PICTURE_LIMIT + " photos at once -- each waits here until it's placed in a rollcage pictures category below."]),
      el("div", { class: "field" }, [sortInput].concat(totalRemaining <= 0 ? [el("div", { class: "ai-status" }, ["Picture limit reached (" + PICTURE_LIMIT + ")."])] : [])),
    ]);
    if (unsorted.length) {
      const grid = el("div", { class: "pictures-grid" });
      unsorted.forEach((pic) => grid.appendChild(card(pic)));
      sortSection.appendChild(grid);
    }
    // AI processing (beta): the walk-around (it feeds both sections below),
    // bulk upload with sorting, and AI analysis of many pictures at once.
    // On its own tint (the low-confidence AI color), with what it sends where.
    panel.appendChild(el("div", { class: "pictures-ai-box", id: "pictures-ai" }, [
      el("h3", { class: "pictures-group-heading", id: "pictures-ai-heading" }, ["AI processing (beta)"]),
      el("div", { class: "pictures-ai-disclaimer" }, ["These features send your pictures over the internet to Google's Gemini AI vision model to be analyzed. Don't use them if you want all your data to stay on this device."]),
      renderVideoWalkaround(totalRemaining),
      sortSection,
      renderBatchAnalysisSection(path),
    ]));
    panel.appendChild(el("h3", { class: "pictures-group-heading", id: "pictures-vehicle-heading" }, ["Vehicle pictures"]));
    panel.appendChild(el("div", { class: "picture-category-section", id: "pictures-vehicle" }, [
      el("div", { class: "picture-autosort-label" }, ["The car itself, for the " + NOUN + "'s card and the PDF report -- one 3/4 front and one 3/4 rear shot."]),
      el("div", { class: "field-row" }, [
        renderVehiclePhotoSlot("front", "3/4 Front photo"),
        renderVehiclePhotoSlot("rear", "3/4 Rear photo"),
      ]),
    ]));
    panel.appendChild(el("h3", { class: "pictures-group-heading", id: "pictures-rollcage-heading" }, ["Rollcage pictures"]));

    PICTURE_CATEGORIES.forEach((cat) => {
      const picsInCat = picturesInCategory(cat.id);
      const catLimit = categoryPictureLimit(cat);
      const section = el("div", { class: "picture-category-section", id: "pictures-cat-" + cat.id });
      section.appendChild(el("h3", { class: "picture-category-heading" }, [cat.label + " (" + picsInCat.length + "/" + catLimit + ")"]));

      const catRemaining = Math.min(catLimit - picsInCat.length, PICTURE_LIMIT - state.pictures.length);
      const catInput = el("input", {
        type: "file",
        accept: "image/*",
        multiple: true,
        disabled: catRemaining <= 0 || !!state.pictureSelectMode,
        onchange: (e) => {
          const files = [...(e.target.files || [])].slice(0, catRemaining);
          if (!files.length) return;
          Promise.all(files.map((f) => compressImageToDataUrl(f, 2048, 0.85))).then((dataUrls) => {
            dataUrls.forEach((dataUrl) => {
              const id = picUid();
              state.pictures.push({ id, elements: [], aiSuggestions: [], hasScreenshot: false, category: cat.id });
              putPictureRecord(id, { photo: dataUrl, screenshot: null });
            });
            markDirty();
            render();
          });
        },
      });
      const catFieldChildren = [catInput];
      if (catRemaining <= 0) catFieldChildren.push(el("div", { class: "ai-status" }, ["Category full -- delete or move a photo to add another."]));
      section.appendChild(el("div", { class: "field" }, catFieldChildren));

      if (picsInCat.length) {
        const grid = el("div", { class: "pictures-grid" });
        picsInCat.forEach((pic) => grid.appendChild(card(pic)));
        section.appendChild(grid);
      }
      panel.appendChild(section);
    });

    if (CFG.logbook || state.pictures.length) panel.appendChild(renderPictureCoverage(path));
    if (state.pictures.some((p) => (p.elements || []).length)) {
      panel.appendChild(renderPictureComparePanel(path));
    }

    root.appendChild(panel);
  }

  // Aggregates the latest AI suggestion for each element across every
  // picture -- when more than one picture suggests the same element, the
  // later picture (in upload order) wins, simplest deterministic rule.
  // Only suggestions for elements still tagged on that picture count -- an
  // element the user removed from the picture (a wrong detection) drops
  // out -- and a tag the user corrected while editing wins over the AI's
  // own value for it.
  function picturesSuggestions(pic) {
    const tags = new Map((pic.elements || []).map((t) => [t.elementId, t]));
    return (pic.aiSuggestions || [])
      .filter((s) => tags.has(s.elementId))
      .map((s) => {
        const tag = tags.get(s.elementId);
        return tag.value && tag.value !== s.value ? Object.assign({}, s, { value: tag.value }) : s;
      });
  }
  // Every element tagged on any picture -- the AI's suggestion for it when
  // there is one (confidence, rationale), else the manual tag itself.
  function aggregatePictureTags() {
    const byElement = new Map();
    state.pictures.forEach((pic) => {
      const sugg = new Map(picturesSuggestions(pic).map((s) => [s.elementId, s]));
      (pic.elements || []).forEach((t) => {
        const s = sugg.get(t.elementId) || { elementId: t.elementId, value: t.value || null };
        // The tag's extra fields (a door bar's sill bar) ride along.
        byElement.set(t.elementId, t.extra && Object.keys(t.extra).length ? Object.assign({}, s, { extra: t.extra }) : s);
      });
    });
    return [...byElement.values()];
  }

  // "Differences between pictures and current design": surfaces where the pictures' AI suggestions
  // disagree with (or fill a gap in) the checklist answered so far. Purely
  // a review step -- reuses state.aiAnalysis.accepted as the transient
  // checkbox state (same shape/behavior the old whole-checklist analysis
  // used, including the 3D-model preview highlight in computeCageColors),
  // sourced from the aggregated per-picture suggestions instead.
  // The logbook's picture coverage: every bar design and gusset this cage
  // has (per the checklist) and whether at least one rollcage picture is
  // tagged as showing it -- a logbook should document each of them.
  function pictureCoverageItems(path) {
    const tagged = new Set();
    state.pictures.forEach((p) => (p.elements || []).forEach((t) => tagged.add(t.elementId)));
    const items = [];
    path.elements.forEach((elm) => {
      if (!PHASE_1_DESIGN_CHOICE_IDS.has(elm.id) || AI_SKIP_TABLE_IDS.has(elm.id) || !elementVisible(elm) || !ITEM_PART_RULES[elm.id]) return;
      if (elm.evaluationType !== "choice" && elm.evaluationType !== "boolean") return;
      const v = getAnswer(elm.id).value;
      if (!v || v === "none" || v === "no") return; // not on this cage (or not answered yet)
      items.push({ id: elm.id, name: elm.name, covered: tagged.has(elm.id) });
    });
    const gussetElm = path.elements.find((e) => e.id === "gusset_design");
    if (gussetElm && elementVisible(gussetElm)) {
      resolveRows(gussetElm).forEach((row) => {
        const id = GUSSET_TAG_PREFIX + row.id + GUSSET_TAG_SUFFIX;
        if (!getAnswer(id).value) return; // no gusset there
        items.push({ id, name: row.label, covered: tagged.has(id) });
      });
    }
    // Every mounting foot the cage has, once its design is answered.
    const feetElm = path.elements.find((e) => e.id === "mounting_feet_design");
    if (feetElm && elementVisible(feetElm)) {
      resolveRows(feetElm).forEach((row) => {
        const id = FOOT_TAG_PREFIX + row.id + GUSSET_TAG_SUFFIX;
        const design = getAnswer(id).value;
        if (!design || design === "none") return;
        items.push({ id, name: "Mounting foot — " + row.label.toLowerCase(), covered: tagged.has(id) });
      });
    }
    return items;
  }
  // Clicking an element opens renderCoveragePictureDialog to pick the
  // pictures it can be seen in.
  function coverageChip(item, cls, text) {
    return el("button", {
      type: "button", class: "picture-coverage-chip " + cls, disabled: !!state.pictureSelectMode,
      title: "Pick the pictures showing this element",
      onclick: () => { state.coveragePictureDialog = { elementId: item.id, name: item.name }; render(); },
    }, [text]);
  }
  function renderPictureCoverage(path) {
    const items = pictureCoverageItems(path);
    const missing = items.filter((i) => !i.covered);
    if (!CFG.logbook) {
      // The rollcage tool: just what's still missing.
      return el("div", { class: "picture-coverage" + (missing.length ? " incomplete" : " complete"), id: "pictures-coverage" }, [
        el("h3", {}, ["Current design elements not documented in pictures"]),
        el("div", { class: "picture-autosort-label" }, [
          !items.length ? "Answer the design choices first -- this lists each bar design and gusset the cage has."
            : missing.length ? "Click an element to pick the rollcage pictures it can be seen in."
            : "Every bar design and gusset of the current design is shown in at least one rollcage picture.",
        ]),
        missing.length ? el("div", { class: "picture-coverage-chips" }, missing.map((i) => coverageChip(i, "missing", i.name))) : null,
      ]);
    }
    const section = el("div", { class: "picture-coverage" + (missing.length ? " incomplete" : " complete"), id: "pictures-coverage" }, [
      el("h3", {}, ["Picture coverage"]),
      el("div", { class: "picture-autosort-label" }, [
        items.length
          ? items.length - missing.length + " of " + items.length + " of this cage's bar designs and gussets are shown in at least one rollcage picture (tag a picture's elements, or let AI analysis do it)."
          : "Answer the design choices first -- coverage lists each bar design and gusset the cage has.",
      ]),
    ]);
    if (missing.length) {
      section.appendChild(el("div", { class: "picture-coverage-label" }, ["Not shown in any picture yet:"]));
      section.appendChild(el("div", { class: "picture-coverage-chips" }, missing.map((i) => coverageChip(i, "missing", i.name))));
    }
    const covered = items.filter((i) => i.covered);
    if (covered.length) {
      section.appendChild(el("div", { class: "picture-coverage-label" }, ["Shown:"]));
      section.appendChild(el("div", { class: "picture-coverage-chips" }, covered.map((i) => coverageChip(i, "covered", "✓ " + i.name))));
    }
    return section;
  }
  // "Currently defined design" kept over a picture's tag: every picture
  // tagged with this element now shows the checklist's own answer for it
  // (its AI suggestion then agrees too -- see picturesSuggestions), or loses
  // the tag if the checklist has no answer for it.
  // Every rollcage picture, to toggle whether it shows one element: a
  // picked picture gets the element tagged (with the current design's own
  // answer for it, as manual tagging does); unpicking removes the tag (and
  // the AI's suggestion for it from that photo).
  // "AI analysis (beta)" for many pictures: pick them in a window (those
  // with no element tagged yet picked to start with), then each is
  // analyzed in turn, as its own card's AI analysis does.
  let batchAnalysis = null; // { done, total } while a run is going
  function renderBatchAnalysisSection(path) {
    const untagged = state.pictures.filter((p) => !(p.elements || []).length).length;
    return el("div", { class: "picture-category-section", id: "pictures-ai-analysis" }, [
      el("h3", { class: "picture-category-heading" }, ["AI analysis"]),
      el("div", { class: "picture-autosort-label" }, ["Has a vision model suggest the rollcage elements each picture shows, for several pictures at once -- check its suggestions afterwards."]),
      el("div", { class: "toolbar" }, [
        el("button", {
          class: "btn small", disabled: !state.pictures.length || !!batchAnalysis || !!state.pictureSelectMode,
          onclick: () => { state.batchAnalysisDialog = { selected: new Set(state.pictures.filter((p) => !(p.elements || []).length).map((p) => p.id)), path }; render(); },
        }, [batchAnalysis ? el("span", { class: "ai-busy ai-spinning" }, ["Analyzing " + Math.min(batchAnalysis.done + 1, batchAnalysis.total) + " of " + batchAnalysis.total + "…"]) : "AI analysis (beta)"]),
        !batchAnalysis && state.pictures.length ? el("span", { class: "element-desc" }, [untagged ? untagged + " picture" + (untagged === 1 ? "" : "s") + " with no element tagged yet" : "Every picture has elements tagged"]) : null,
      ]),
    ]);
  }
  async function runBatchAnalysis(ids, path) {
    batchAnalysis = { done: 0, total: ids.length };
    render();
    for (const id of ids) {
      const pic = state.pictures.find((p) => p.id === id);
      if (pic) await analyzePictureElements(id, path, pictureCategoryFor(pic));
      batchAnalysis.done++;
      render();
    }
    batchAnalysis = null;
    render();
  }
  function renderBatchAnalysisDialog(holder) {
    const dlg = state.batchAnalysisDialog;
    if (!dlg) return;
    const close = () => { state.batchAnalysisDialog = null; render(); };
    const grid = el("div", { class: "coverage-picture-grid" });
    state.pictures.forEach((pic) => {
      loadPictureImage(pic.id);
      const cached = pictureImageCache[pic.id] || {};
      const on = dlg.selected.has(pic.id);
      const n = (pic.elements || []).length;
      grid.appendChild(el("div", { class: "coverage-picture-tile" }, [
        el("button", {
          type: "button", class: "coverage-picture" + (on ? " selected" : ""), "aria-pressed": on ? "true" : "false",
          onclick: () => { if (on) dlg.selected.delete(pic.id); else dlg.selected.add(pic.id); render(); },
        }, [
          cached.photo ? el("img", { src: cached.photo, alt: "" }) : el("div", { class: "coverage-picture-loading" }, [cached.missing ? "Photo missing" : "Loading..."]),
          el("span", { class: "coverage-picture-label" }, [(on ? "✓ " : "") + pictureCategoryDef(pic.category).label + " · " + (n ? n + " tagged" : "none tagged")]),
        ]),
        cached.photo ? el("button", {
          type: "button", class: "coverage-picture-zoom", title: "View full screen (click the photo there to zoom in)", "aria-label": "View this picture full screen",
          onclick: () => openPictureGallery(pic.id),
        }, ["🔍"]) : null,
      ]));
    });
    const count = dlg.selected.size;
    const dialog = el("div", { class: "load-dialog coverage-picture-dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "batchAnalysisDialogTitle" }, [
      el("h2", { id: "batchAnalysisDialogTitle" }, ["AI analysis (beta)"]),
      el("p", {}, ["Select the pictures to analyze (" + count + " selected). Those with no element tagged yet are selected to start with. The AI's suggestions are added to each picture's tagged elements."]),
      el("div", { class: "toolbar" }, [
        el("button", { class: "btn small secondary", onclick: () => { state.pictures.forEach((p) => dlg.selected.add(p.id)); render(); } }, ["Select all"]),
        el("button", { class: "btn small secondary", onclick: () => { dlg.selected.clear(); render(); } }, ["Select none"]),
      ]),
      grid,
      el("div", { class: "toolbar confirm-dialog-actions" }, [
        el("button", { class: "btn small secondary", onclick: close }, ["Cancel"]),
        el("button", {
          class: "btn small", disabled: !count,
          onclick: () => {
            const ids = state.pictures.map((p) => p.id).filter((id) => dlg.selected.has(id));
            state.batchAnalysisDialog = null;
            runBatchAnalysis(ids, dlg.path);
          },
        }, ["Analyze " + count + " picture" + (count === 1 ? "" : "s")]),
      ]),
    ]);
    const overlay = el("div", { class: "modal-overlay" }, [dialog]);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    holder.appendChild(overlay);
  }
  function renderCoveragePictureDialog(holder) {
    const dlg = state.coveragePictureDialog;
    if (!dlg) return;
    const close = () => { state.coveragePictureDialog = null; render(); };
    const toggle = (pic) => {
      const tags = pic.elements || [];
      if (tags.some((t) => t.elementId === dlg.elementId)) {
        pic.elements = tags.filter((t) => t.elementId !== dlg.elementId);
        pic.aiSuggestions = (pic.aiSuggestions || []).filter((sg) => sg.elementId !== dlg.elementId);
      } else {
        pic.elements = tags.concat([{ elementId: dlg.elementId, value: getAnswer(dlg.elementId).value || null, extra: {} }]);
      }
      markDirty();
      render();
    };
    const grid = el("div", { class: "coverage-picture-grid" });
    state.pictures.forEach((pic) => {
      loadPictureImage(pic.id);
      const cached = pictureImageCache[pic.id] || {};
      const on = (pic.elements || []).some((t) => t.elementId === dlg.elementId);
      // The tile toggles the tag; its magnifier opens the photo full screen
      // (zoomable) to check whether the element really is in it.
      grid.appendChild(el("div", { class: "coverage-picture-tile" }, [
        el("button", {
          type: "button", class: "coverage-picture" + (on ? " selected" : ""), "aria-pressed": on ? "true" : "false",
          onclick: () => toggle(pic),
        }, [
          cached.photo ? el("img", { src: cached.photo, alt: "" }) : el("div", { class: "coverage-picture-loading" }, [cached.missing ? "Photo missing" : "Loading..."]),
          el("span", { class: "coverage-picture-label" }, [(on ? "✓ " : "") + pictureCategoryDef(pic.category).label]),
        ]),
        cached.photo ? el("button", {
          type: "button", class: "coverage-picture-zoom", title: "View full screen (click the photo there to zoom in)", "aria-label": "View this picture full screen",
          onclick: () => openPictureGallery(pic.id),
        }, ["🔍"]) : null,
      ]));
    });
    const count = state.pictures.filter((p) => (p.elements || []).some((t) => t.elementId === dlg.elementId)).length;
    const dialog = el("div", { class: "load-dialog coverage-picture-dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "coveragePictureDialogTitle" }, [
      el("h2", { id: "coveragePictureDialogTitle" }, [dlg.name]),
      el("p", {}, ["Select the rollcage pictures where this element can be seen (" + count + " selected) -- each picture's element list updates as you go."]),
      state.pictures.length ? grid : el("p", {}, ["No rollcage pictures yet."]),
      el("div", { class: "toolbar confirm-dialog-actions" }, [el("button", { class: "btn small", onclick: close }, ["Done"])]),
    ]);
    const overlay = el("div", { class: "modal-overlay" }, [dialog]);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    holder.appendChild(overlay);
  }
  // A "None"/"No" answer (or an element not in the design at all) can't be
  // seen on a photo, so it removes the tag instead.
  function retagPicturesToChecklist(elementId, notInDesign) {
    let current = notInDesign ? null : getAnswer(elementId).value;
    if (current === "none" || current === "no") current = null;
    const extra = getAnswer(elementId).extra || {};
    state.pictures.forEach((pic) => {
      const tags = pic.elements || [];
      if (!tags.some((t) => t.elementId === elementId)) return;
      pic.elements = current
        ? tags.map((t) => (t.elementId === elementId ? Object.assign({}, t, { value: current, extra: Object.assign({}, t.extra, extra) }) : t))
        : tags.filter((t) => t.elementId !== elementId);
    });
    markDirty();
  }
  function renderPictureComparePanel(path) {
    const panel = el("div", { class: "picture-compare-panel", id: "pictures-compare" });
    panel.appendChild(el("h3", {}, ["Differences between pictures and current design"]));

    // Every element tagged on the pictures (AI or manual). One the current
    // design doesn't have at all -- a gusset row its bar designs don't
    // create, or an element hidden by another answer (e.g. a backstay
    // diagonal with no backstays) -- is applied only along with (after) the
    // design answer that brings it in, e.g. 253-7's gussets with 253-7.
    const notInDesignNow = (elementId, target) => {
      const elm = path.elements.find((e) => e.id === elementId);
      // (A hidden element answered by the base layout -- backstays with
      // 253-1/2/3 -- is part of the design.)
      return !!target.unexpected || (elm ? !elementVisible(elm) && !impliedAnswer(elementId) : false);
    };
    // A design's label with its sill bar (a door bar's extra field).
    const withSill = (label, extra) => label + ((extra || {}).sill_bar === "yes" ? " + sill bar" : (extra || {}).sill_bar === "no" ? ", no sill bar" : "");
    const evaluated = aggregatePictureTags()
      .map((s) => ({ s, target: resolvePictureTagTarget(path, s.elementId) }))
      .filter((r) => r.target)
      .map(({ s, target }) => {
        const notInDesign = notInDesignNow(s.elementId, target);
        let current = notInDesign ? null : getAnswer(s.elementId).value;
        const currentExtra = getAnswer(s.elementId).extra || {};
        const absent = notInDesign || !current || current === "none" || current === "no";
        // The tag's extra fields have to agree too (its sill bar).
        const extraMatches = Object.entries(s.extra || {}).every(([k, v]) => currentExtra[k] === v);
        return {
          s,
          target,
          notInDesign,
          absent, // keeping the current design removes the tag
          optLabel: s.value ? withSill(elementSummary(target, { value: s.value }), s.extra) : "Tagged (design not specified)",
          currentLabel: notInDesign ? "Not part of the current design" : current ? withSill(elementSummary(target, { value: current }), currentExtra) : null,
          blank: !current,
          // A manual tag with no specific design agrees with any answer
          // that has the element.
          matches: s.value ? current === s.value && extraMatches : !absent,
          canApply: !!s.value,
        };
      });
    const rows = evaluated.filter((r) => !r.matches);
    pictureDifferenceCount = rows.length;
    // Suggestions that already match the checklist are correctly left out
    // of the review list below -- nothing to accept -- but silently
    // dropping some while showing others (e.g. an Overview photo tagging 9
    // elements when 5 already match Part 1 answers) can look like the AI
    // simply missed those 5 instead of quietly agreeing with them.
    const matchedCount = evaluated.length - rows.length;

    if (!rows.length) {
      // Nothing to review: a green box, like a complete picture coverage.
      panel.classList.add("agrees");
      panel.appendChild(el("div", { class: "ai-status" }, ["Pictures agree with the current design so far -- nothing to review."]));
      return panel;
    }
    if (matchedCount) {
      panel.appendChild(el("div", { class: "ai-status" }, [matchedCount + " other item(s) already matched your answers -- not shown here."]));
    }

    // Each discrepancy: what the pictures show (left) vs the design defined
    // in the checklist (right) -- the current design picked until another
    // side is clicked; clicking the picked side again unpicks the row
    // ("none"), leaving it for later. Applying a left pick updates the
    // checklist (and so the 3D model); a right pick updates the pictures'
    // tags to match the checklist instead.
    const picked = state.aiAnalysis.accepted;
    const sideOf = (id) => picked[id] || "checklist";
    const pick = (id, side) => {
      if (sideOf(id) === side) picked[id] = "none";
      else if (side === "checklist") delete picked[id];
      else picked[id] = side;
      render();
    };
    const option = (r, side, heading, valueText, detail, disabled) => el("button", {
      type: "button", class: "compare-option" + (sideOf(r.s.elementId) === side ? " selected" : ""),
      "aria-pressed": sideOf(r.s.elementId) === side ? "true" : "false",
      disabled: !!disabled,
      onclick: () => pick(r.s.elementId, side),
    }, [
      el("div", { class: "compare-option-heading" }, [heading]),
      el("div", { class: "compare-option-value" }, [valueText]),
      // One line per detail (e.g. what keeping this side does, then the AI's reasoning).
      ...[].concat(detail || []).filter(Boolean).map((d) => el("div", { class: "compare-option-detail" }, [d])),
    ]);
    // A picked picture tag as the answer: its design and extra fields.
    const pictureAnswer = (s) => ({ value: s.value, extra: Object.assign({}, getAnswer(s.elementId).extra, s.extra) });
    const list = el("div", { class: "compare-list" });
    rows.forEach((r) => {
      list.appendChild(el("div", { class: "compare-row" }, [
        el("div", { class: "compare-row-name" }, [r.target.name]),
        el("div", { class: "compare-options" }, [
          option(r, "pictures", "Identified in the pictures", r.optLabel + (r.s.confidence ? " (" + r.s.confidence + " confidence)" : ""),
            !r.s.value ? "Edit the picture's elements to pick which design it shows."
              : r.notInDesign ? "Not part of the current design yet -- applied along with the design answer that brings it in (pick that one from the pictures too)."
              : ["Keeping this updates the design.", r.s.rationale], !r.canApply),
          option(r, "checklist", "Currently defined design", r.currentLabel || "Not answered yet",
            r.absent ?"Keeping this removes it from the pictures' tags." : "Keeping this overwrites the picture tag."),
        ]),
      ]));
    });
    const selectedCount = rows.filter((r) => sideOf(r.s.elementId) !== "none").length;
    panel.appendChild(
      el("div", { class: "toolbar" }, [
        el("button", { class: "btn secondary", onclick: () => { rows.forEach((r) => { if (r.canApply) picked[r.s.elementId] = "pictures"; }); render(); } }, ["Select all from pictures"]),
        el("button", { class: "btn secondary", onclick: () => { rows.forEach((r) => { delete picked[r.s.elementId]; }); render(); } }, ["Select all from current design"]),
        el("button", {
          class: "btn", disabled: !selectedCount,
          onclick: () => {
            // Design answers first, then what they bring in (a gusset row
            // only exists once its bar design does). A pick still not in
            // the design after that stays picked, and unpicked rows stay
            // unpicked, for later.
            const kept = {};
            rows.forEach((r) => {
              const side = sideOf(r.s.elementId);
              if (side === "none") kept[r.s.elementId] = "none";
              else if (side === "pictures" && r.canApply && !r.notInDesign) setAnswer(r.s.elementId, pictureAnswer(r.s));
              else if (side === "checklist") retagPicturesToChecklist(r.s.elementId, r.notInDesign);
            });
            rows.forEach((r) => {
              if (sideOf(r.s.elementId) !== "pictures" || !r.canApply || !r.notInDesign) return;
              const target = resolvePictureTagTarget(path, r.s.elementId);
              if (target && !notInDesignNow(r.s.elementId, target)) setAnswer(r.s.elementId, pictureAnswer(r.s));
              else kept[r.s.elementId] = "pictures";
            });
            state.aiAnalysis.accepted = kept;
            render();
          },
        }, ["Apply selected" + (selectedCount ? " (" + selectedCount + ")" : "")]),
      ])
    );
    panel.appendChild(list);
    return panel;
  }

  // Shared by renderChecklist (which parts have content to show) and the
  // Part dropdown in the sticky 3D viewer panel (which parts to offer) --
  // one computation, so the two can never disagree about what's available.
  function computeUsedPhases(path) {
    const visible = path.elements.filter(elementVisible).filter((elm) => !RENDERED_IN_LOGBOOK_PANEL.includes(elm.id));
    const phases = { 1: [], 2: [], [INSTALLATION_PHASE]: [], [WELDS_PHASE]: [], [SEATS_PHASE]: [] };
    visible.forEach((elm) => phases[elementPhase(elm)].push(elm));
    // Junction distances render at the END of Installation constraints,
    // after everything else in that same phase -- a stable sort so it only
    // moves that one category, leaving every other element's relative
    // order exactly as elementPhase/the source document already gave it.
    // Gusset dimensions come last, after them: the other measurements.
    const installRank = (e) => (e.id === "gusset_dimensions" || e.id === "door_9_bend_gusset" || e.id === "reinforcement_31_gussets" || e.id === "a_pillar_side_gusset" ? 2 : e.category === "Bar junction distances" ? 1 : 0);
    phases[INSTALLATION_PHASE].sort((a, b) => installRank(a) - installRank(b));
    const usedPhases = [1, 2, INSTALLATION_PHASE, WELDS_PHASE, SEATS_PHASE].filter((p) => phases[p].length);
    // Logbook isn't element-driven (renderResults reads path/answers
    // directly, gated on this phase in render()) so nothing ever populates
    // phases[LOGBOOK_PHASE] -- it's still always offered as a destination.
    usedPhases.push(LOGBOOK_PHASE);
    if (CFG.logbook && logShown()) usedPhases.push(LOG_PHASE);
    if (!CFG.logbook) usedPhases.push(VEHICLE_PHASE);
    if (CFG.safetyScorePart) usedPhases.push(SAFETY_PHASE);
    if (LOAD_TEST_ON) usedPhases.push(LOAD_TEST_PHASE);
    return { phases, usedPhases: PHASE_ORDER.filter((p) => usedPhases.includes(p)) };
  }
  // Safety score / Vehicle description always trail the checklist -- Logbook
  // used to as well, but now it's its own phase (LOGBOOK_PHASE), gated the
  // same way as every other part -- see render().
  function renderChecklist(root, path) {
    const panel = el("div", { class: "panel" });

    const { phases, usedPhases } = computeUsedPhases(path);
    const showTabs = usedPhases.length > 1;
    if (showTabs && !usedPhases.includes(state.activeTab)) state.activeTab = usedPhases[0];
    const shownPhases = showTabs ? [state.activeTab] : usedPhases;
    // The current Part's own name, not a generic static title -- so the
    // heading always agrees with the Part dropdown/View switch above it.
    panel.appendChild(el("h2", {}, [PHASE_LABELS[shownPhases[0]] || "Rollcage design"]));

    // Welds/Installation's own 3D view-mode switch lives in the sticky
    // viewer panel now (see syncPart3Controls) so it's reachable regardless
    // of scroll position -- this just keeps its own explanatory text here,
    // right at the top of the part it describes.
    if (state.activeTab === WELDS_PHASE) {
      panel.appendChild(
        el("div", { class: "element-desc" }, [
          "Double-click near a specific end/weld point of a highlighted bar (or a mounting foot) to cycle that point's own status: green = complete, red = incomplete, ghost = not yet checked. A bar with more than one weld point gets its own color, split along its own length in the same order as its table rows.",
        ])
      );
    } else if (state.activeTab === INSTALLATION_PHASE) {
      panel.appendChild(
        el("div", { class: "element-desc" }, [
          "Junction distances (at the end of this part): bars within 100mm of their junction show green, over 100mm red (and drawn off their junction, slid along the bar they meet), and not-yet-measured ghost. Door bars have no junction-distance data to show here.",
        ])
      );
    }

    shownPhases.forEach((p) => {
      if (!phases[p]) return; // Logbook -- rendered separately by renderResults, see render()
      const byCategory = {};
      phases[p].forEach((elm) => {
        byCategory[elm.category] = byCategory[elm.category] || [];
        byCategory[elm.category].push(elm);
      });
      Object.keys(byCategory).forEach((cat) => {
        // "Cage Design" is skipped here -- it would just repeat the "Rollcage
        // design" panel heading right above it.
        if (cat !== "Cage Design") panel.appendChild(el("div", { class: "category-heading" }, [cat]));
        byCategory[cat].forEach((elm) => {
          // A table shown inside another card (embedIn) isn't a card of its own.
          if (elm.embedIn && byCategory[cat].some((e) => e.id === elm.embedIn)) return;
          panel.appendChild(elm.evaluationType === "table" ? renderTableElement(elm) : renderElementCard(elm));
        });
      });
    });

    root.appendChild(panel);
  }

  // Whether elm has a definitive answer already -- used to auto-collapse a
  // completed question's card so answered items take up less room. Text/
  // longtext (identification fields, shared notes) are excluded: there's no
  // useful "collapsed" summary for those and they aren't the kind of
  // question this is for.
  // A dim field ({val, unit}) picking "Other" starts as {val:"", unit:"in"}
  // (see renderDimField) so its own custom-value input can appear -- that's
  // a truthy object but not actually filled in yet, so completeness checks
  // need this instead of just truthiness, or the card auto-collapses the
  // instant "Other" is picked, before there's anywhere left to type into.
  function dimHasValue(dim) { return !!dim && dim.val !== "" && dim.val !== undefined && dim.val !== null; }
  function isElementComplete(elm) {
    if (elm.evaluationType === "text" || elm.evaluationType === "longtext") return false;
    const answer = getAnswer(elm.id);
    if (elm.evaluationType === "numeric" && elm.fields) {
      const values = answer.value || {};
      return elm.fields.every((f) => f.optional || (values[f.key] !== undefined && values[f.key] !== ""));
    }
    // A table's own top-level answer is never set directly (only its
    // per-cell "elm.id__row.id__col.key" sub-answers are) -- so it's
    // complete once every cell has moved off "warn" (unanswered), or the
    // distance quick-check shortcut is on, same as tableElementStatus's own
    // pass/fail/warn logic.
    if (elm.evaluationType === "table") {
      if (quickCheckActive(elm)) return true;
      return resolveRows(elm).every((row) =>
        elm.columns.every((col) => {
          if (col.optional) return true;
          return tableCellStatus(col, getAnswer(tableCellId(elm, row, col)), row, elm) !== "warn";
        })
      );
    }
    if (elm.evaluationType === "tubing3solo") {
      const v = answer.value;
      return !!(v && v.material && dimHasValue(v.diameter) && dimHasValue(v.thickness));
    }
    if (elm.evaluationType === "plateSolo" || elm.evaluationType === "gussetSolo") {
      const v = answer.value;
      return !!(v && v.material && dimHasValue(v.thickness));
    }
    const hasValue = answer.value !== undefined && answer.value !== null && answer.value !== "";
    if (!hasValue) return false;
    // A merged-in extra field (e.g. door bar design's "Sill bar" toggle)
    // has to be answered too, not just the main choice -- otherwise the
    // card auto-collapses the moment a design is picked and the user has
    // to reopen it to reach the sill-bar question.
    if (elm.extraFields) {
      const extra = answer.extra || {};
      return elm.extraFields.every((f) => {
        if (!extraFieldApplies(f, answer.value)) return true;
        return extra[f.key] !== undefined && extra[f.key] !== null && extra[f.key] !== "";
      });
    }
    return true;
  }

  // Short one-line summary shown on a collapsed card in place of its full
  // question body.
  // A grandfathered rule item answered by the design checklist (see
  // derivedAnswer): its answer, and where it comes from -- each source a
  // link to its question, where it's changed.
  function renderDerivedCard(elm, answer, status) {
    const designPath = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    const sources = answer.derivedFrom
      .map((id) => designPath && designPath.elements.find((e) => e.id === id))
      .filter((src) => src && elementVisible(src));
    const expanded = !!state.expandedIds[elm.id];
    const card = el("div", { class: "element-card derived-card state-" + status + (expanded ? "" : " collapsed-card"), id: "section-" + elm.id });
    card.appendChild(el("div", { class: "element-head" + (expanded ? "" : " collapsed-head"), onclick: () => { state.expandedIds[elm.id] = !expanded; render(); } }, [
      el("span", { class: "element-name" }, [elm.name]),
      el("span", { class: "collapsed-summary" }, [elementSummary(elm, answer)]),
    ]));
    if (expanded) {
      card.appendChild(el("div", { class: "element-ref" }, [elm.reference]));
      card.appendChild(el("div", { class: "element-desc" }, [elm.description]));
    }
    if (sources.length) {
      const links = [];
      sources.forEach((src, i) => {
        if (i) links.push(" · ");
        links.push(el("button", { type: "button", class: "derived-source-link", title: "Go to this question to change it", onclick: (e) => { e.stopPropagation(); jumpToElementSection(src.id); } },
          [partName(elementPhase(src)) + ": " + src.name + " (" + elementSummary(src, getAnswer(src.id)) + ")"]));
      });
      card.appendChild(el("div", { class: "derived-source" }, ["From the rollcage design — "].concat(links)));
    } else if (answer.derivedNote) {
      card.appendChild(el("div", { class: "derived-source" }, ["From the rollcage design — " + answer.derivedNote]));
    }
    return card;
  }

  // The color a design question's bars have in Part 2's 3D model (its
  // ITEM_PART_RULES entry, with any of its designs), so its icons draw
  // their bars in that color and match the model at a glance. null: no
  // single color (e.g. the base structure's several bars).
  const elementBarColorCache = new Map();
  function elementBarColor(elm) {
    if (!elm) return null;
    if (elementBarColorCache.has(elm.id)) return elementBarColorCache.get(elm.id);
    let color = elm.id === "a_pillar_reinforcement" ? CAGE_COLOR.aPillar : null;
    const rule = ITEM_PART_RULES[elm.id];
    if (!color && rule) {
      const values = (elm.options || []).map((o) => o.id).concat(["yes", "both"]);
      for (const v of values) {
        let r = null;
        try { r = rule(v, { value: v, extra: { sill_bar: "yes" } }); } catch (e) { r = null; }
        if (r && typeof r.color === "string") { color = r.color; break; }
      }
    }
    elementBarColorCache.set(elm.id, color);
    return color;
  }
  // An icon's container, its bars (diagrams.js's highlight, drawn in
  // --accent) in the question's 3D color.
  const barColorStyle = (elm) => { const c = elementBarColor(elm); return c ? "--accent:" + c : undefined; };

  // ---- A door bar design with its sill bar, picked as one answer ----
  // The designs come twice -- "Designs with sill bar" (a sill bar added,
  // plus 253-11 and NASCAR, which have their own) and "Designs without
  // sill bar" (and the single bar) -- then "None present". Each group folds; the one holding
  // the answer starts open. A pick sets the design and the sill bar
  // (answer.extra.sill_bar) together, so the sill bar is never left
  // unanswered.
  // A choice box's radio (or checkbox) beside its picture, at the picture's
// mid height; the picture stays centered in the box (a spacer the radio's
// width on the other side). With no picture, just the radio.
function choiceMedia(input, diagramEl) {
  if (!diagramEl) return input;
  return el("div", { class: "choice-media" }, [input, diagramEl, el("span", { class: "choice-media-pad", "aria-hidden": "true" })]);
}

function sillChoiceField(elm) { return (elm.extraFields || []).find((f) => f.key === "sill_bar" && f.type === "boolean") || null; }
  const sillGroupsOpen = new Map(); // elm.id -> { with, without }
  function sillDiagramHtml(opt, withSill, side) {
    // The 3D model's picture of this side's design, with or without its
    // sill bar (tools/choice-images.mjs); the drawing otherwise.
    const pic = side && window.DIAGRAMS && window.DIAGRAMS["door-" + side + "-" + opt.id + (withSill ? "-sill" : "")];
    if (pic) return pic;
    const html = opt.diagram && window.DIAGRAMS && window.DIAGRAMS[opt.diagram];
    if (!html || !withSill) return html || null;
    // The sill bar drawn like the other bars, along the bottom of the door;
    // 253-10's triangle then reaches down to it.
    const sill = '<path d="M25,80 L115,80" style="stroke:var(--accent)" stroke-width="4" stroke-linecap="round" fill="none" class="diagram-highlight"/>';
    return html.replace('d="M30,35 L70,55 L110,35 Z"', 'd="M30,35 L70,80 L110,35 Z"').replace(/<\/svg>\s*$/, sill + "</svg>");
  }
  // A design's label with its sill bar: "+ sill bar" ahead of a closing
  // "(config N)", otherwise at the end.
  function withSillLabel(label) {
    const m = label.match(/^(.*) (\(config \d\))$/);
    return m ? m[1] + " + sill bar " + m[2] : label + " + sill bar";
  }
  function renderSillGroupedChoices(elm, answer, card) {
    const field = sillChoiceField(elm);
    const extra = answer.extra || {};
    const sillApplies = (opt) => extraFieldApplies(field, opt.id);
    const ownSill = (opt) => opt.id === "253-11" || opt.id === "nascar";
    // (A lone single bar is only offered without one, as drawn.)
    const withOpts = elm.options.filter((o) => (sillApplies(o) && o.id !== "single-bar") || ownSill(o));
    const withoutOpts = elm.options.filter((o) => sillApplies(o));
    const restOpts = elm.options.filter((o) => !sillApplies(o) && !ownSill(o));
    const selectedIn = (group, opt) => answer.value === opt.id && (group === "with" ? ownSill(opt) || extra.sill_bar === "yes" : group === "without" ? extra.sill_bar === "no" : true);
    const pick = (opt, group) => {
      const next = Object.assign({}, getAnswer(elm.id).extra || {});
      if (group === "with" && sillApplies(opt)) next.sill_bar = "yes";
      else if (group === "without") next.sill_bar = "no";
      else delete next.sill_bar;
      setAnswer(elm.id, { value: opt.id, extra: next });
    };
    const option = (opt, group) => {
      const inputId = elm.id + "_" + group + "_" + opt.id;
      const checked = selectedIn(group, opt);
      const radio = el("input", { type: "radio", name: elm.id, id: inputId, onchange: () => pick(opt, group) });
      radio.checked = checked;
      const unavailableReason = optionUnavailableReason(opt);
      if (unavailableReason) radio.disabled = true;
      const diagramHtml = sillDiagramHtml(opt, group === "with" && sillApplies(opt), elm.id.replace("door_bars_", ""));
      // Once a design is picked, every other one is grayed out.
      return el("label", Object.assign(
        { class: "choice-option" + (checked ? " selected" : selectedGroup || answer.value === "none" ? " dimmed" : "") + (unavailableReason ? " unavailable" : ""), for: inputId },
        unavailableReason ? { title: unavailableReason } : {}), [
        choiceMedia(radio, diagramHtml ? el("div", { class: "choice-diagram", style: barColorStyle(elm), html: diagramHtml }) : null),
        el("div", { class: "choice-label" }, [group === "with" && sillApplies(opt) ? withSillLabel(opt.label) : opt.label]),
        unavailableReason ? el("div", { class: "choice-unavailable-note" }, [unavailableReason]) : null,
      ]);
    };
    const selectedGroup = ["with", "without"].find((g) => (g === "with" ? withOpts : withoutOpts).some((o) => selectedIn(g, o)));
    // Nothing picked yet: both groups open, every design in view.
    const unanswered = !selectedGroup && (answer.value == null || answer.value === "");
    const open = sillGroupsOpen.get(elm.id) || { with: unanswered || selectedGroup === "with", without: unanswered || selectedGroup === "without" };
    [["with", "Designs with sill bar", withOpts], ["without", "Designs without sill bar", withoutOpts]].forEach(([g, title, opts]) => {
      const isOpen = !!open[g];
      const box = el("div", { class: "choice-fold choice-fold-" + g + (isOpen ? " open" : "") + (selectedGroup === g ? " has-answer" : selectedGroup || answer.value === "none" ? " dimmed" : "") });
      box.appendChild(el("button", {
        type: "button", class: "choice-fold-head", "aria-expanded": isOpen ? "true" : "false",
        onclick: (e) => { e.stopPropagation(); sillGroupsOpen.set(elm.id, Object.assign({}, open, { [g]: !isOpen })); render(); },
      }, [el("span", { class: "choice-fold-caret" }, [isOpen ? "▾" : "▸"]), title,
        selectedGroup === g && !isOpen ? el("span", { class: "choice-fold-picked" }, [" — " + (elm.options.find((o) => o.id === answer.value) || {}).label]) : null]));
      if (isOpen) box.appendChild(el("div", { class: "choice-radio-group" }, opts.map((o) => option(o, g))));
      card.appendChild(box);
    });
    if (restOpts.length) card.appendChild(el("div", { class: "choice-radio-group" }, restOpts.map((o) => option(o, "rest"))));
    const dated = dateRuleResult(elm, answer.value);
    if (dated) card.appendChild(dateRuleNote(dated));
  }
  // A dated rule's note on its card: why the answer passes (or fails) for
  // this car's homologation year / the FIA edition picked in Part 7.
  function dateRuleNote(dated) {
    return el("div", { class: "date-rule-note date-rule-" + dated.status }, [dated.note]);
  }

  function elementSummary(elm, answer) {
    if (elm.evaluationType === "choice") {
      const opt = (choiceOptions(elm) || []).find((o) => o.id === shownChoice(elm, answer.value));
      const sill = sillChoiceField(elm);
      const sillVal = (answer.extra || {}).sill_bar;
      if (opt && sill && extraFieldApplies(sill, opt.id) && (sillVal === "yes" || sillVal === "no")) return opt.label + (sillVal === "yes" ? " + sill bar" : ", no sill bar");
      return opt ? opt.label : String(answer.value);
    }
    if (elm.evaluationType === "boolean" || (elm.evaluationType === "attestation" && (answer.value === "yes" || answer.value === "no"))) {
      if (elm.yesNoLabels) return answer.value === "yes" ? elm.yesNoLabels[0] : elm.yesNoLabels[1];
      return answer.value === "yes" ? "Yes" : "No";
    }
    if (elm.evaluationType === "numeric" && elm.fields) {
      const values = answer.value || {};
      return elm.fields.filter((f) => !f.optional || (values[f.key] !== undefined && values[f.key] !== ""))
        .map((f) => f.label + ": " + values[f.key] + (f.unit ? " " + f.unit : "")).join(" · ");
    }
    if (elm.evaluationType === "numeric") {
      return answer.value + (elm.unit ? " " + elm.unit : "");
    }
    if (elm.evaluationType === "table") {
      if (quickCheckActive(elm)) return quickCheckDef(elm).summary;
      let pass = 0, total = 0;
      resolveRows(elm).forEach((row) => {
        elm.columns.forEach((col) => {
          if (col.optional) return;
          total++;
          if (tableCellStatus(col, getAnswer(tableCellId(elm, row, col)), row, elm) === "pass") pass++;
        });
      });
      return pass + "/" + total + " compliant";
    }
    if (elm.evaluationType === "tubing3solo") {
      const v = answer.value || {};
      const matLabel = tubeMaterialLabel(v.material);
      const dim = (d) => (d ? d.val + (d.unit === "mm" ? "mm" : '"') : "");
      return matLabel + ", " + dim(v.diameter) + " x " + dim(v.thickness);
    }
    if (elm.evaluationType === "plateSolo" || elm.evaluationType === "gussetSolo") {
      const v = answer.value || {};
      const dim = (d) => (d ? d.val + (d.unit === "mm" ? "mm" : '"') : "");
      return (v.material || "") + ", " + dim(v.thickness);
    }
    return String(answer.value);
  }

  // Tables shown inside this card, below its own question (their embedIn):
  // their answers and checks unchanged, under their own name. E.g. the 253-15
  // bar's straightness and bend angle in its dimension A card.
  function embeddedTables(elm) {
    const path = state.pathId && RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    return (path ? path.elements : []).filter((e) => e.embedIn === elm.id && e.evaluationType === "table" && elementVisible(e));
  }
  function renderElementCard(elm) {
    const answer = getAnswer(elm.id);
    const embeds = answer.derivedFrom ? [] : embeddedTables(elm);
    let status = elementStatus(elm, answer);
    // (The card's color and folding count its embedded tables too.)
    embeds.forEach((e) => {
      const st = tableElementStatus(e);
      if (st === "fail" || (st === "warn" && status !== "fail") || (st === "neutral" && status === "pass")) status = st;
    });
    if (answer.derivedFrom) return renderDerivedCard(elm, answer, status);
    const cardComplete = isElementComplete(elm) && embeds.every((e) => isElementComplete(e));
    const reqBadgeClass = { required: "req", recommended: "rec", conditional: "cond", exception: "exc", informational: "info" }[elm.requirement] || "info";
    // Parts 1-3 are pure capture now (geometry, then tubing sizes/materials,
    // then measurements/angles/welds) -- required/recommended is a
    // compliance judgment, made against all that captured data in Part 4
    // instead, so the badge doesn't belong on any of these cards.
    const showReqBadge = false;

    if (cardComplete && !state.expandedIds[elm.id]) {
      const card = el("div", { class: "element-card collapsed-card state-" + status, id: "section-" + elm.id });
      card.appendChild(
        el(
          "div",
          {
            class: "element-head collapsed-head",
            onclick: () => { state.expandedIds[elm.id] = true; render(); },
          },
          [
            el("span", { class: "element-name" }, [elm.name]),
            el("span", { class: "collapsed-summary" }, [[elementSummary(elm, answer)].concat(embeds.map((e) => elementSummary(e, getAnswer(e.id)))).join(" · ")]),
            showReqBadge ? el("span", { class: "badge " + reqBadgeClass }, [elm.requirement]) : null,
          ]
        )
      );
      return card;
    }

    const card = el("div", { class: "element-card state-" + status, id: "section-" + elm.id });

    const headChildren = [
      el("span", { class: "element-name" }, [elm.name]),
      showReqBadge ? el("span", { class: "badge " + reqBadgeClass }, [elm.requirement]) : null,
    ];
    if (cardComplete) {
      headChildren.push(
        el("button", { class: "btn small secondary collapse-btn", onclick: () => { state.expandedIds[elm.id] = false; render(); } }, ["Collapse"])
      );
    }
    card.appendChild(el("div", { class: "element-head" }, headChildren));
    card.appendChild(el("div", { class: "element-ref" }, [elm.reference]));
    if (elm.description) card.appendChild(el("div", { class: "element-desc" }, [elm.description]));
    renderElementCardBody(elm, answer, card);
    embeds.forEach((e) => {
      // Always unfolded: it has no card of its own to open.
      state.expandedIds[e.id] = true;
      const inner = renderTableElement(e).querySelector(".row-table-wrap");
      // (Its own section id: jumps to it from the 3D model or Part 4 land here.)
      card.appendChild(el("div", { class: "element-embedded", id: "section-" + e.id }, [
        el("div", { class: "element-embedded-name" }, [e.name]),
        e.reference ? el("div", { class: "element-ref" }, [e.reference]) : null,
        e.description ? el("div", { class: "element-desc" }, [e.description]) : null,
        inner,
      ]));
    });
    return card;
  }
  function renderElementCardBody(elm, answer, card) {
    const elmDiagramHtml = elementDiagramHtml(elm);
    if (elmDiagramHtml) card.appendChild(el("div", { class: "element-diagram", style: barColorStyle(elm), html: elmDiagramHtml }));

    if (elm.evaluationType === "choice" && sillChoiceField(elm)) {
      renderSillGroupedChoices(elm, answer, card);
      const unsafe = unsafeExplanationFor(elm.id, null, answer.value, elm.id);
      if (unsafe) card.appendChild(renderUnsafeExplanation(unsafe));
    } else if (elm.evaluationType === "choice") {
      // Options in rows (elm.optionRows, each option's .row), a row with a
      // label under its own heading; otherwise one grid.
      const rowGroups = new Map();
      const groupFor = (opt) => {
        const rowId = elm.optionRows ? opt.row || "" : "";
        if (!rowGroups.has(rowId)) {
          const row = (elm.optionRows || []).find((r) => r.id === rowId);
          if (row && row.label) card.appendChild(el("div", { class: "choice-row-head" }, [row.label]));
          const g = el("div", { class: "choice-radio-group" });
          card.appendChild(g);
          rowGroups.set(rowId, g);
        }
        return rowGroups.get(rowId);
      };
      const shown = shownChoice(elm, answer.value);
      choiceOptions(elm).forEach((opt) => {
        const group = groupFor(opt);
        const inputId = elm.id + "_" + opt.id;
        const radio = el("input", {
          type: "radio",
          name: elm.id,
          id: inputId,
          onchange: () => {
            // 253-1/253-2/253-3 (and a half rollcage) all structurally
            // guarantee a main rollbar and 2 backstays by definition --
            // pre-select those (still shown/editable) rather than hiding
            // them outright.
            if (elm.id === "main_structure_layout" && ["253-1", "253-2", "253-3", "halo", "half-rollcage", "wrc27"].includes(opt.id)) {
              setAnswer("main_rollbar_present", { value: "yes" });
              setAnswer("backstays", { value: "yes" });
              // Clear any stale "Lateral rollbars" answer from a previous
              // visit to the "Other design" branch -- otherwise a leftover
              // "none"/"253-1"/"253-3" here would keep wrongly hiding or
              // showing roof/door/dash bars (their showIf checks this
              // field's raw answer, which doesn't itself know the question
              // is no longer relevant).
              setAnswer("lateral_rollbars_other", { value: "" });
            }
            // A half rollcage has nothing in front of the main rollbar at
            // all -- every "front structure" design choice gets cleared,
            // since its own question is about to disappear (showIf) and
            // there'd otherwise be no way left to un-answer it, leaving a
            // bar stuck highlighted in the 3D model with nothing to click
            // to clear it.
            if (elm.id === "main_structure_layout" && opt.id === "half-rollcage") {
              [
                "roof_bars", "door_bars_left", "door_bars_right", "dash_bar_present",
                "a_pillar_reinforcement", "anti_intrusion_present", "temple_bar_present", "windshield_reinforcement_present", "front_pillar_reinforcement_present",
              ].forEach((id) => setAnswer(id, { value: "" }));
              ["front_left", "front_right", "rear_left", "rear_right"].forEach((row) => setAnswer("roof_corner_gussets__" + row + "__present", { value: "" }));
            }
            // 253-22 (V backstay diagonal) is mandatory with a 253-14 roof
            // bar -- pre-select it (still shown/editable) if the user
            // hasn't already chosen a roof bar design themselves.
            if (elm.id === "backstay_diagonals" && opt.id === "253-22" && !getAnswer("roof_bars").value) {
              setAnswer("roof_bars", { value: "253-14" });
            }
            // (The WRC27 choice: a 253-3 with the WRC27 cage's parts; any other layout, without them.)
            if (elm.id === "main_structure_layout") {
              setAnswer("wrc27_cage", { value: opt.id === "wrc27" ? "yes" : "" });
              if (opt.id === "wrc27") { setAnswer(elm.id, { value: "253-3" }); return; }
            }
            setAnswer(elm.id, { value: opt.id });
          },
        });
        radio.checked = shown === opt.id;
        const unavailableReason = optionUnavailableReason(opt);
        if (unavailableReason) radio.disabled = true;
        const diagramHtml = opt.diagram && window.DIAGRAMS && window.DIAGRAMS[opt.diagram] ? window.DIAGRAMS[opt.diagram] : null;
        const legend = opt.diagram && window.DIAGRAM_LEGENDS && window.DIAGRAM_LEGENDS[opt.diagram];
        const legendEl = legend
          ? el(
              "div",
              { class: "diagram-legend" },
              legend.map((item) => el("div", { style: "color:" + item.color }, [item.label]))
            )
          : null;
        const optionLabel = el(
          "label",
          Object.assign(
            { class: "choice-option" + (shown === opt.id ? " selected" : "") + (unavailableReason ? " unavailable" : ""), for: inputId },
            unavailableReason ? { title: unavailableReason } : {}
          ),
          [
            choiceMedia(radio, diagramHtml ? el("div", { class: "choice-diagram", style: barColorStyle(elm), html: diagramHtml }) : null),
            legendEl,
            el("div", { class: "choice-label" }, [opt.label]),
            opt.detail ? el("div", { class: "choice-detail" }, [opt.detail]) : null,
            unavailableReason ? el("div", { class: "choice-unavailable-note" }, [unavailableReason]) : null,
          ]
        );
        group.appendChild(optionLabel);
      });
      const chosenOpt = elm.options.find((o) => o.id === answer.value);
      const dated = dateRuleResult(elm, answer.value || (elm.unansweredAs && getAnswer(elm.unansweredAs.when.id).value === elm.unansweredAs.when.equals ? elm.unansweredAs.value : ""));
      if (chosenOpt && chosenOpt.note && !(dated && dated.status === "pass")) {
        card.appendChild(el("div", { class: "visual-flag" }, [chosenOpt.note]));
      }
      if (dated) card.appendChild(dateRuleNote(dated));
      const unsafe = unsafeExplanationFor(elm.id, null, answer.value, elm.id);
      if (unsafe) card.appendChild(renderUnsafeExplanation(unsafe));
    } else if (elm.evaluationType === "tubing3solo") {
      card.appendChild(renderTubing3Fields(elm, elm.id, answer));
      const why = tubingVerifyReason(elm, answer);
      if (why) card.appendChild(el("div", { class: "visual-flag" }, ["Left to verify: " + why + "."]));
    } else if (elm.evaluationType === "plateSolo" || elm.evaluationType === "gussetSolo") {
      card.appendChild(renderPlateSoloFields(elm.id, answer));
    } else if (elm.evaluationType === "numeric" && elm.fields) {
      const values = answer.value || {};
      // A grid, so each input sits right after its label while the inputs
      // of all the rows still line up in one column.
      const grid = el("div", { class: "numeric-fields" });
      card.appendChild(grid);
      elm.fields.forEach((f) => {
        const input = el("input", {
          type: "number",
          step: "any",
          class: "numeric-input",
          value: values[f.key] || "",
          onchange: (e) => {
            const next = Object.assign({}, getAnswer(elm.id).value || {}, { [f.key]: e.target.value });
            setAnswer(elm.id, { value: next });
          },
        });
        grid.appendChild(
          el("div", { class: "numeric-row" }, [
            el("span", { class: "numeric-field-label" }, [f.label]),
            input,
            el("span", { class: "unit-label" }, [f.unit || ""]),
          ])
        );
      });
    } else if (elm.evaluationType === "numeric") {
      const input = el("input", {
        type: "number",
        step: "any",
        class: "numeric-input",
        value: answer.value || "",
        onchange: (e) => setAnswer(elm.id, { value: e.target.value }),
      });
      card.appendChild(el("div", { class: "numeric-row" }, [input, el("span", { class: "unit-label" }, [elm.unit || ""])]));
      if (elm.warnCompare && elm.warnMessage && answer.value !== "" && answer.value !== undefined && compareOk(parseFloat(answer.value), elm.warnCompare)) {
        card.appendChild(el("div", { class: "numeric-warning" }, [elm.warnMessage]));
      }
    } else if (elm.evaluationType === "text") {
      const input = el("input", {
        type: "text",
        class: "text-input",
        value: answer.value || "",
        onchange: (e) => setAnswer(elm.id, { value: e.target.value }),
      });
      card.appendChild(input);
    } else if (elm.evaluationType === "longtext") {
      const input = el("textarea", {
        class: "note-input",
        placeholder: elm.placeholder || "Notes...",
        onchange: (e) => setAnswer(elm.id, { value: e.target.value }),
      });
      input.value = answer.value || "";
      card.appendChild(input);
    } else if (elm.yesNoPictures) {
      // A yes/no bar drawn like the choice cards: a picture button for
      // "yes" (the bar) and one for "no" ("None present", ghost bars only).
      const group = el("div", { class: "choice-radio-group" });
      [["yes", elm.yesNoPictures[0]], ["no", elm.yesNoPictures[1]]].forEach(([val, pic]) => {
        const inputId = elm.id + "_" + val;
        const radio = el("input", { type: "radio", name: elm.id, id: inputId, onchange: () => setAnswer(elm.id, { value: val }) });
        radio.checked = answer.value === val;
        const diagramHtml = pic.diagram && window.DIAGRAMS && window.DIAGRAMS[pic.diagram];
        group.appendChild(el("label", { class: "choice-option" + (answer.value === val ? " selected" : ""), for: inputId }, [
          choiceMedia(radio, diagramHtml ? el("div", { class: "choice-diagram", html: diagramHtml }) : null),
          el("div", { class: "choice-label" }, [pic.label]),
        ]));
      });
      card.appendChild(group);
    } else {
      // A plain fact/compliance question (e.g. "is the cage within the
      // suspension points?") reads oddly as "Yes / Present" -- yesNoLabels
      // lets a specific element override the default presence-style
      // wording with plain "Yes"/"No" (or any other 2-label pair).
      const opts = elm.yesNoLabels ? [["yes", elm.yesNoLabels[0]], ["no", elm.yesNoLabels[1]]] : [["yes", "Yes / Present"], ["no", "No / Absent"]];
      const row = el(
        "div",
        { class: "answer-row" },
        opts.map(([val, label]) =>
          el(
            "button",
            {
              class: "answer-btn " + (answer.value === val ? "active " + val : ""),
              onclick: () => setAnswer(elm.id, { value: val }),
            },
            [label]
          )
        )
      );
      card.appendChild(row);
      const dated = dateRuleResult(elm, answer.value);
      if (dated) card.appendChild(dateRuleNote(dated));
    }

    if (elm.extraFields) {
      const extra = answer.extra || {};
      elm.extraFields.forEach((f) => {
        if (!extraFieldApplies(f, answer.value)) return;
        // The door bars' sill bar is picked with the design itself.
        if (f === sillChoiceField(elm)) return;
        if (f.type === "choice") {
          const setVal = (val) => setAnswer(elm.id, { extra: Object.assign({}, getAnswer(elm.id).extra || {}, { [f.key]: val }) });
          // Options with pictures (253-31's "Built as"): tiles like the card's own options.
          if ((f.options || []).some((o) => o.diagram)) {
            card.appendChild(el("div", { class: "extra-field-row" }, [el("span", { class: "numeric-field-label" }, [f.label])]));
            card.appendChild(el("div", { class: "choice-radio-group" }, f.options.map((o) => {
              const radio = el("input", { type: "radio", name: elm.id + "__" + f.key, onchange: () => setVal(o.id) });
              radio.checked = extra[f.key] === o.id;
              const html = window.DIAGRAMS && window.DIAGRAMS[o.diagram];
              return el("label", { class: "choice-option" + (radio.checked ? " selected" : "") }, [
                choiceMedia(radio, html ? el("div", { class: "choice-diagram", html }) : null),
                el("div", { class: "choice-label" }, [o.label]),
              ]);
            })));
            return;
          }
          card.appendChild(
            el("div", { class: "extra-field-row" }, [
              el("span", { class: "numeric-field-label" }, [f.label]),
              el("div", { class: "answer-row" }, (f.options || []).map((o) =>
                el("button", { class: "answer-btn " + (extra[f.key] === o.id ? "active yes" : ""), onclick: () => setVal(o.id) }, [o.label]))),
            ])
          );
          return;
        }
        if (f.type === "boolean") {
          const setVal = (val) => {
            const next = Object.assign({}, getAnswer(elm.id).extra || {}, { [f.key]: val });
            setAnswer(elm.id, { extra: next });
          };
          // A diagram-carrying boolean renders as a single checkbox tile
          // matching the main choice options' look (icon + top-left
          // indicator) instead of a plain Yes/No pair -- checked toggles
          // straight between "yes"/"no" (there's no third "unanswered"
          // state once ticked, same as any other checkbox).
          if (f.diagram) {
            const checked = extra[f.key] === "yes";
            const diagramHtml = window.DIAGRAMS && window.DIAGRAMS[f.diagram];
            const checkbox = el("input", {
              type: "checkbox",
              onchange: (e) => setVal(e.target.checked ? "yes" : "no"),
            });
            checkbox.checked = checked;
            card.appendChild(
              el("div", { class: "choice-radio-group" }, [
                el("label", { class: "choice-option" + (checked ? " selected" : "") }, [
                  choiceMedia(checkbox, diagramHtml ? el("div", { class: "choice-diagram", html: diagramHtml }) : null),
                  el("div", { class: "choice-label" }, [f.label]),
                ]),
              ])
            );
            return;
          }
          card.appendChild(
            el("div", { class: "extra-field-row" }, [
              el("span", { class: "numeric-field-label" }, [f.label]),
              el("div", { class: "answer-row" }, [
                el("button", { class: "answer-btn " + (extra[f.key] === "yes" ? "active yes" : ""), onclick: () => setVal("yes") }, ["Yes"]),
                el("button", { class: "answer-btn " + (extra[f.key] === "no" ? "active no" : ""), onclick: () => setVal("no") }, ["No"]),
              ]),
            ])
          );
          return;
        }
        const input = el("input", {
          type: "number",
          step: "any",
          class: "numeric-input",
          value: extra[f.key] || "",
          onchange: (e) => {
            const next = Object.assign({}, getAnswer(elm.id).extra || {}, { [f.key]: e.target.value });
            setAnswer(elm.id, { extra: next });
          },
        });
        card.appendChild(
          el("div", { class: "numeric-row" }, [
            el("span", { class: "numeric-field-label" }, [f.label]),
            input,
            el("span", { class: "unit-label" }, [f.unit || ""]),
          ])
        );
      });
    }


    if (elm.tubing && elm.tubing.length) {
      const tubingWrap = el("div", { class: "tubing-block" });
      elm.tubing.forEach((sub, idx) => {
        const subId = elm.id + "__tubing_" + idx;
        const subAnswer = getAnswer(subId);
        const subStatus = tubingStatus(sub, subAnswer);
        const subField = el("div", { class: "tubing-field state-" + subStatus });
        subField.appendChild(
          el("div", { class: "tubing-label" }, [sub.label + " — " + sub.classification, el("span", { class: "element-ref" }, [" (" + sub.reference + ")"])])
        );
        subField.appendChild(sub.requirements ? renderTubing3Fields(sub, subId, subAnswer) : renderTubingLegacySelect(sub, subId, subAnswer));
        tubingWrap.appendChild(subField);
      });
      card.appendChild(tubingWrap);
    }

    // Notes -- skipped for pure identification fields (text) and the
    // shared section-level notes field itself (longtext), which don't
    // need their own separate per-field note. Also skipped for every Part 1
    // design-choice card: those are quick yes/no/which-design picks meant to
    // drive the live 3D model, not a place to record observations.
    if (
      elm.evaluationType !== "text" &&
      elm.evaluationType !== "longtext" &&
      !elm.noCapture &&
      !elm.hideNotes &&
      !PHASE_1_DESIGN_CHOICE_IDS.has(elm.id)
    ) {
      const noteInput = el("textarea", {
        class: "note-input",
        placeholder: "Notes (e.g. measured value, what you observed)...",
        oninput: (e) => {
          answer.note = e.target.value;
          state.answers[elm.id] = answer;
          // debounce save on blur instead of every keystroke render
        },
        onblur: () => setAnswer(elm.id, { note: answer.note }),
      });
      noteInput.value = answer.note || "";
      card.appendChild(noteInput);
    }

    // Photos -- not applicable to pure identification fields (vehicle
    // description: manufacturer, VIN, etc.) since there's nothing to
    // visually verify there. `sectionPhotos` is the one exception: a
    // shared section-level notes (longtext) field that also collects
    // photos on behalf of the whole section, instead of every element in
    // it carrying its own upload.
    if (PHOTOS_ENABLED && ((elm.evaluationType !== "text" && elm.evaluationType !== "longtext" && !elm.noCapture && !elm.hidePhotos) || elm.sectionPhotos)) {
      const photoRow = el(
        "div",
        { class: "photo-row" },
        (answer.photos || []).map((p, idx) =>
          el("div", { class: "photo-thumb" }, [
            el("img", { src: p.dataUrl, alt: p.name }),
            el(
              "button",
              {
                onclick: () => {
                  const photos = (answer.photos || []).slice();
                  photos.splice(idx, 1);
                  setAnswer(elm.id, { photos });
                },
              },
              ["x"]
            ),
          ])
        )
      );
      card.appendChild(photoRow);

      const fileInput = el("input", {
        type: "file",
        accept: "image/*",
        multiple: "multiple",
        onchange: async (e) => {
          const files = Array.from(e.target.files || []);
          const newPhotos = [];
          for (const f of files) {
            const dataUrl = await fileToDataUrl(f);
            newPhotos.push({ name: f.name, dataUrl });
          }
          setAnswer(elm.id, { photos: (answer.photos || []).concat(newPhotos) });
        },
      });
      card.appendChild(fileInput);
    }

    return card;
  }

  function renderTubingLegacySelect(sub, subId, subAnswer) {
    const select = el("select", { onchange: (e) => setAnswer(subId, { value: e.target.value }) });
    select.appendChild(el("option", { value: "" }, ["-- select tubing --"]));
    sub.options.forEach((opt) => {
      const o = el("option", { value: opt.id }, [opt.label]);
      if (subAnswer.value === opt.id) o.selected = true;
      select.appendChild(o);
    });
    return select;
  }

  function renderDimField(labelText, presets, current, onChange) {
    const isPreset = current && presets.some((p) => p.val === current.val && p.unit === current.unit);
    const isOther = !!current && !isPreset;
    const select = el("select", {
      onchange: (e) => {
        if (e.target.value === "other") { onChange({ val: "", unit: "in" }); return; }
        const [val, unit] = e.target.value.split("|");
        onChange({ val: parseFloat(val), unit });
      },
    });
    select.appendChild(el("option", { value: "" }, ["-- select --"]));
    presets.forEach((p) => {
      const key = p.val + "|" + p.unit;
      const o = el("option", { value: key }, [dimLabel(p)]);
      if (current && current.val === p.val && current.unit === p.unit) o.selected = true;
      select.appendChild(o);
    });
    const otherOpt = el("option", { value: "other" }, ["Other"]);
    if (isOther) otherOpt.selected = true;
    select.appendChild(otherOpt);

    const children = [el("label", {}, [labelText]), select];
    if (isOther) {
      const numInput = el("input", {
        type: "number", step: "any", class: "dim-other-value",
        value: current.val === "" || current.val == null ? "" : current.val,
        onchange: (e) => onChange({ val: e.target.value, unit: current.unit || "in" }),
      });
      const unitSelect = el("select", { onchange: (e) => onChange({ val: current.val, unit: e.target.value }) });
      ["in", "mm"].forEach((u) => {
        const o = el("option", { value: u }, [u]);
        if ((current.unit || "in") === u) o.selected = true;
        unitSelect.appendChild(o);
      });
      children.push(numInput, unitSelect);
    }
    return el("div", { class: "tubing3-field" }, children);
  }

  // Every tube material, whatever the sanctioning body: the cage is
  // described as built, and judged against the body's own materials
  // (its element's requirements -- one it doesn't list is left for the
  // inspector) in tubing3Status / Part 7.
  // (cds_dom, from when the two were one, is DOM.)
  const TUBE_MATERIALS = [
    ["cds_dom", "DOM"],
    ["cds", "Cold drawn seamless (CDS)"],
    ["erw", "Electric resistance welded (ERW)"],
    ["docol_r8", "Docol R8"],
    ["t45", "T45"],
    ["chromoly_4130", "4130 chromoly"],
    ["other", "Other"],
  ];
  const tubeMaterialLabel = (m) => (TUBE_MATERIALS.find(([id]) => id === m) || [m, m])[1];
  function renderTubing3Fields(sub, subId, subAnswer) {
    const v = subAnswer.value || {};
    const wrap = el("div", { class: "tubing3-fields" });

    const matSelect = el("select", {
      onchange: (e) => setAnswer(subId, { value: Object.assign({}, v, { material: e.target.value }) }),
    });
    matSelect.appendChild(el("option", { value: "" }, ["-- material --"]));
    TUBE_MATERIALS.forEach(([id, label]) => {
      const o = el("option", { value: id }, [label]);
      if (v.material === id) o.selected = true;
      matSelect.appendChild(o);
    });
    wrap.appendChild(el("div", { class: "tubing3-field" }, [el("label", {}, ["Material"]), matSelect]));

    wrap.appendChild(renderDimField("Diameter", DIAMETER_PRESETS, v.diameter, (dim) => setAnswer(subId, { value: Object.assign({}, v, { diameter: dim }) })));
    wrap.appendChild(renderDimField("Thickness", THICKNESS_PRESETS, v.thickness, (dim) => setAnswer(subId, { value: Object.assign({}, v, { thickness: dim }) })));

    return wrap;
  }

  // Mounting foot plates: material (free text -- no material-specific rule,
  // unlike tubes) + thickness only (reusing the same preset-dropdown +
  // "Other" mechanism as tube thickness, which already includes 3mm/0.12"
  // -- right at the FIA minimum for plates).
  function renderPlateSoloFields(subId, subAnswer) {
    const v = subAnswer.value || {};
    const wrap = el("div", { class: "tubing3-fields" });
    const matInput = el("input", {
      type: "text", value: v.material || "", placeholder: "e.g. Mild steel",
      onchange: (e) => setAnswer(subId, { value: Object.assign({}, v, { material: e.target.value }) }),
    });
    wrap.appendChild(el("div", { class: "tubing3-field" }, [el("label", {}, ["Material"]), matInput]));
    wrap.appendChild(renderDimField("Thickness", PLATE_THICKNESS_PRESETS, v.thickness, (dim) => setAnswer(subId, { value: Object.assign({}, v, { thickness: dim }) })));
    return wrap;
  }

  // ---- Table elements (named rows x columns) --------------------------
  function renderTableCellInput(col, cellId, cellAnswer, row, elm) {
    if (col.type === "boolean") {
      return el("div", { class: "cell-answer-row" }, [
        el("button", { class: "answer-btn small " + (cellAnswer.value === "yes" ? "active yes" : ""), onclick: () => setAnswer(cellId, { value: "yes" }) }, ["Yes"]),
        el("button", { class: "answer-btn small " + (cellAnswer.value === "no" ? "active no" : ""), onclick: () => setAnswer(cellId, { value: "no" }) }, ["No"]),
      ]);
    }
    // Same yes/no value convention as "boolean" (so tableCellStatus treats
    // "no" as an actual fail, not just a data-capture choice), but labeled
    // as a compliance judgment rather than a presence/absence fact.
    if (col.type === "compliance") {
      return el("div", { class: "cell-answer-row" }, [
        el("button", { class: "answer-btn small " + (cellAnswer.value === "yes" ? "active yes" : ""), onclick: () => setAnswer(cellId, { value: "yes" }) }, ["Compliant"]),
        el("button", { class: "answer-btn small " + (cellAnswer.value === "no" ? "active no" : ""), onclick: () => setAnswer(cellId, { value: "no" }) }, ["Not compliant"]),
      ]);
    }
    if (col.type === "number") {
      return el("input", { type: "number", step: "any", class: "cell-number", value: cellAnswer.value || "", onchange: (e) => setAnswer(cellId, { value: e.target.value }) });
    }
    if (col.type === "length") {
      const v = cellAnswer.value || {};
      const unit = v.unit || "mm";
      const numInput = el("input", {
        type: "number", step: "any", class: "cell-number small",
        value: v.value ?? "",
        onchange: (e) => setAnswer(cellId, { value: Object.assign({}, v, { value: e.target.value, unit }) }),
      });
      const unitSelect = el("select", {
        class: "length-unit-select",
        onchange: (e) => setAnswer(cellId, { value: Object.assign({}, v, { unit: e.target.value }) }),
      });
      [{ id: "mm", label: "mm" }, { id: "in", label: "in" }].forEach((u) => {
        const o = el("option", { value: u.id }, [u.label]);
        if (unit === u.id) o.selected = true;
        unitSelect.appendChild(o);
      });
      const children = [el("div", { class: "cell-answer-row" }, [numInput, unitSelect])];
      const hint = renderDiameterHint(elm, col, row);
      if (hint) children.push(hint);
      return el("div", {}, children);
    }
    if (col.type === "select") {
      // "--" takes the cell back to unanswered (no entry at all), which the
      // safety score treats differently from an explicit "None" answer.
      const select = el("select", { onchange: (e) => (e.target.value ? setAnswer(cellId, { value: e.target.value }) : clearAnswer(cellId)) });
      select.appendChild(el("option", { value: "" }, ["--"]));
      // Same per-row restrictOptionIds as the radio branch below (e.g. the
      // backstay feet can't be a 253-55/56 rocker plate).
      const options = row && row.restrictOptionIds && col.key === "design"
        ? (col.options || []).filter((o) => row.restrictOptionIds.includes(o.id))
        : (col.options || []).filter((o) => !o.onlyIfRestricted);
      options.forEach((opt) => {
        const o = el("option", { value: opt.id }, [opt.label]);
        if (cellAnswer.value === opt.id) o.selected = true;
        select.appendChild(o);
      });
      return select;
    }
    if (col.type === "tubing3") {
      return renderTubing3Fields(col, cellId, cellAnswer);
    }
    if (col.type === "area") {
      const v = cellAnswer.value || {};
      const mode = v.mode === "xy" ? "xy" : "direct";
      const unit = v.unit || "cm2";
      const unitSelect = el("select", {
        onchange: (e) => setAnswer(cellId, { value: Object.assign({}, v, { unit: e.target.value }) }),
      });
      [{ id: "cm2", label: "cm²" }, { id: "in2", label: "in²" }].forEach((u) => {
        const o = el("option", { value: u.id }, [u.label]);
        if (unit === u.id) o.selected = true;
        unitSelect.appendChild(o);
      });
      const modeToggle = el("div", { class: "cell-answer-row area-mode-toggle" }, [
        el("button", {
          class: "answer-btn small" + (mode === "direct" ? " active info" : ""),
          onclick: () => setAnswer(cellId, { value: Object.assign({}, v, { mode: "direct" }) }),
        }, ["Area"]),
        el("button", {
          class: "answer-btn small" + (mode === "xy" ? " active info" : ""),
          onclick: () => setAnswer(cellId, { value: Object.assign({}, v, { mode: "xy" }) }),
        }, ["X × Y"]),
      ]);
      if (mode === "xy") {
        // X/Y are in the same unit as the area itself (cm or in, matching
        // cm2/in2) -- area is recomputed and written into the same
        // `value`/`unit` fields the direct-entry mode uses, so everything
        // downstream (status, Part 4 compliance) reads area answers the
        // same way regardless of how the plate's size was captured.
        const lengthUnit = unit === "in2" ? "in" : "cm";
        function recompute(nx, ny) {
          const fx = parseFloat(nx), fy = parseFloat(ny);
          const area = nx !== "" && ny !== "" && !isNaN(fx) && !isNaN(fy) ? String(fx * fy) : "";
          setAnswer(cellId, { value: Object.assign({}, v, { x: nx, y: ny, value: area }) });
        }
        const xInput = el("input", {
          type: "number", step: "any", class: "cell-number small", placeholder: "X", value: v.x ?? "",
          onchange: (e) => recompute(e.target.value, v.y ?? ""),
        });
        const yInput = el("input", {
          type: "number", step: "any", class: "cell-number small", placeholder: "Y", value: v.y ?? "",
          onchange: (e) => recompute(v.x ?? "", e.target.value),
        });
        const area = parseFloat(v.value);
        const computed = el("span", { class: "area-computed" }, [
          !isNaN(area) && v.value !== "" ? "= " + area.toFixed(1) + " " + (unit === "in2" ? "in²" : "cm²") : "",
        ]);
        return el("div", { class: "cell-answer-row area-cell" }, [
          modeToggle,
          xInput, el("span", { class: "area-xy-sep" }, [lengthUnit + " ×"]), yInput, el("span", { class: "area-xy-sep" }, [lengthUnit]),
          unitSelect, computed,
        ]);
      }
      const numInput = el("input", {
        type: "number", step: "any", class: "cell-number", value: v.value ?? "",
        onchange: (e) => setAnswer(cellId, { value: Object.assign({}, v, { value: e.target.value }) }),
      });
      return el("div", { class: "cell-answer-row area-cell" }, [modeToggle, numInput, unitSelect]);
    }
    if (col.type === "radio") {
      // A row can restrict which of the column's options actually apply to
      // it (e.g. A-pillar/253-15 gussets can only ever be a taco, never a
      // single plate) via row.restrictOptionIds -- the "clear" option (id
      // "") is always kept regardless, so there's still a way to unanswer
      // the row. Scoped to the "design" column specifically -- these same
      // row objects are reused (via gussetJunctionRows) for the gusset_
      // dimensions table's corner_cutout/hole_diameter columns too, whose
      // option ids ("under"/"over"/"none") never match a design's own
      // ("taco"/"single_plate"), so applying this filter there left NO
      // options at all for every restricted row.
      const options = row && row.restrictOptionIds && col.key === "design"
        ? (col.options || []).filter((o) => o.id === "" || row.restrictOptionIds.includes(o.id))
        : (col.options || []).filter((o) => !o.onlyIfRestricted);
      const buttons = el(
        "div",
        { class: "cell-answer-row" },
        options.map((opt) => {
          const active = cellAnswer.value === opt.id;
          const color = RADIO_OPTION_COLOR[opt.id];
          return el(
            "button",
            {
              class: "answer-btn small" + (active && !color ? " active info" : ""),
              style: active && color ? "background:" + color + "22;border-color:" + color + ";color:" + color : "",
              onclick: () => setAnswer(cellId, { value: opt.id }),
            },
            [opt.label]
          );
        })
      );
      const hint = renderDiameterHint(elm, col, row);
      return hint ? el("div", {}, [buttons, hint]) : buttons;
    }
    return el("input", { type: "text", class: "cell-text", value: cellAnswer.value || "", onchange: (e) => setAnswer(cellId, { value: e.target.value }) });
  }

  function renderTableElement(elm) {
    const status = tableElementStatus(elm);
    const reqBadgeClass = { required: "req", recommended: "rec", conditional: "cond", exception: "exc", informational: "info" }[elm.requirement] || "info";
    // Same as renderElementCard -- Parts 1-3 are pure capture, no
    // compliance judgment shown there (that's Part 4's job).
    const showReqBadge = false;
    const complete = isElementComplete(elm);
    // elm.setAllShortcut ({ col, value, label }): one click answers that
    // column the same in every row (e.g. "All no") -- offered until it is.
    const shortcut = elm.setAllShortcut;
    const shortcutBtn = shortcut && !resolveRows(elm).every((row) => getAnswer(elm.id + "__" + row.id + "__" + shortcut.col).value === shortcut.value)
      ? el("button", { type: "button", class: "btn small secondary collapse-btn", onclick: (e) => {
          e.stopPropagation();
          resolveRows(elm).forEach((row) => { const id = elm.id + "__" + row.id + "__" + shortcut.col; state.answers[id] = Object.assign({}, getAnswer(id), { value: shortcut.value }); });
          failingGussetCache = null;
          markDirty();
          render();
        } }, [shortcut.label])
      : null;

    // (elm.collapsedByDefault: folded even while unanswered, until opened.)
    if ((complete || elm.collapsedByDefault) && !state.expandedIds[elm.id]) {
      const card = el("div", { class: "element-card collapsed-card state-" + status, id: "section-" + elm.id });
      card.appendChild(
        el(
          "div",
          {
            class: "element-head collapsed-head",
            onclick: () => { state.expandedIds[elm.id] = true; render(); },
          },
          [
            el("span", { class: "element-name" }, [elm.name]),
            el("span", { class: "collapsed-summary" }, [complete ? elementSummary(elm, getAnswer(elm.id)) : "Not answered"]),
            showReqBadge ? el("span", { class: "badge " + reqBadgeClass }, [elm.requirement]) : null,
            shortcutBtn,
          ]
        )
      );
      return card;
    }

    const card = el("div", { class: "element-card state-" + status, id: "section-" + elm.id });
    const headChildren = [
      el("span", { class: "element-name" }, [elm.name]),
      showReqBadge ? el("span", { class: "badge " + reqBadgeClass }, [elm.requirement]) : null,
      shortcutBtn,
    ];
    if (complete || elm.collapsedByDefault) {
      headChildren.push(
        el("button", { class: "btn small secondary collapse-btn", onclick: () => { state.expandedIds[elm.id] = false; render(); } }, ["Collapse"])
      );
    }
    card.appendChild(el("div", { class: "element-head" }, headChildren));
    card.appendChild(el("div", { class: "element-ref" }, [elm.reference]));
    if (elm.description) card.appendChild(el("div", { class: "element-desc" }, [elm.description]));
    const elmDiagramHtml = elementDiagramHtml(elm);
    if (elmDiagramHtml) card.appendChild(el("div", { class: "element-diagram", html: elmDiagramHtml }));

    let quickChecked = false;
    const quickDef = quickCheckDef(elm);
    if (quickDef) {
      const quickId = distanceQuickCheckId(elm);
      const quickAnswer = getAnswer(quickId);
      quickChecked = quickCheckActive(elm);
      card.appendChild(
        el("div", { class: "quick-check-row" }, [
          el("label", { class: "quick-check-label" }, [
            el("input", {
              type: "checkbox",
              checked: quickChecked,
              // Rather than a separate bypass flag the 3D-model coloring
              // would also need to know about, checking this writes 0mm
              // into every row's own distance field -- the SAME value the
              // live cage view already reads per row, so the model updates
              // for free with no special-casing. Confirms first if any row
              // already has its own entered value, so a real measurement
              // (possibly a fail, e.g. over 100mm) is never silently wiped.
              onchange: (e) => {
                const checked = e.target.checked;
                if (checked && quickDef.fillZeroDistances) {
                  const distCol = elm.columns.find((c) => c.type === "length");
                  const rows = resolveRows(elm);
                  if (distCol && rows.length) {
                    const hasExisting = rows.some((row) => {
                      const v = getAnswer(tableCellId(elm, row, distCol)).value;
                      return v && v.value !== "" && v.value !== undefined && v.value !== null;
                    });
                    if (hasExisting && !confirm("This will overwrite the junction distances already entered below with 0mm. Continue?")) {
                      e.target.checked = false;
                      return;
                    }
                    rows.forEach((row) => setAnswer(tableCellId(elm, row, distCol), { value: { value: "0", unit: "mm" } }));
                  }
                }
                setAnswer(quickId, { value: checked ? "yes" : "" });
              },
            }),
            quickDef.label,
          ]),
        ])
      );
    }

    const table = el("table", { class: "row-table" + (quickChecked ? " row-table-skipped" : "") });
    table.appendChild(
      el("thead", {}, [
        el("tr", {}, [el("th", {}, ["Location"])].concat(
          elm.columns.map((c) => {
            const children = [];
            if (c.diagram && window.DIAGRAMS && window.DIAGRAMS[c.diagram]) {
              children.push(el("div", { class: "col-header-diagram", html: window.DIAGRAMS[c.diagram] }));
            }
            children.push(el("span", { class: "col-header-label" }, [c.label]));
            return el("th", {}, children);
          })
        )),
      ])
    );
    const tbody = el("tbody");
    resolveRows(elm).forEach((row) => {
      const tr = el("tr", { id: "row-" + elm.id + "__" + row.id });
      const shots = rowLocationShots(elm.id, row.id, elm);
      if (shots) shots.setAttribute("data-label", row.label);
      const dNote = rowDNote(elm, row);
      const labelText = dNote ? el("span", {}, [row.label, dNote]) : el("span", {}, [row.label]);
      tr.appendChild(el("td", { class: "row-table-label" + (shots ? " row-table-label-shots" : "") }, shots ? [el("div", { class: "row-label-with-shots" }, [labelText, shots])] : [labelText]));
      elm.columns.forEach((col) => {
        if (row.notApplicableColumns && row.notApplicableColumns.includes(col.key)) {
          tr.appendChild(el("td", { class: "state-pass cell-not-applicable" }, ["N/A"]));
          return;
        }
        const cellId = tableCellId(elm, row, col);
        const cellAnswer = getAnswer(cellId);
        const cellStatus = tableCellStatus(col, cellAnswer, row, elm);
        const td = el("td", { class: "state-" + cellStatus });
        td.appendChild(renderTableCellInput(col, cellId, cellAnswer, row, elm));
        const unsafe = unsafeExplanationFor(elm.id, row.id, cellAnswer.value, cellId);
        if (unsafe) td.appendChild(renderUnsafeExplanation(unsafe));
        const ruleFail = (elm.rowFail && elm.rowFail(getAnswer, row.id)) || (elm.cellFail && elm.cellFail(getAnswer, row.id, col.key));
        if (ruleFail) td.appendChild(el("div", { class: "unsafe-explanation" }, [ruleFail]));
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    // A table embedded in this card (its embedIn): above this one's table,
    // its own answers and checks unchanged.
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    (path ? path.elements : []).filter((e) => e.embedIn === elm.id && elementVisible(e) && e.evaluationType === "table").forEach((e) => {
      // Always unfolded: it has no card of its own to open (a complete
      // table's card renders folded, without its table).
      state.expandedIds[e.id] = true;
      const inner = renderTableElement(e).querySelector(".row-table-wrap");
      if (inner) { inner.classList.add("row-table-embedded"); card.appendChild(inner); }
    });
    card.appendChild(el("div", { class: "row-table-wrap" }, [table]));
    return card;
  }

  // ---- Safety score -----------------------------------------------------
  // A separate, sanctioning-body-independent "how good is this design"
  // rating -- a work in progress, so only the elements/values rated below
  // appear in the list; everything else is intentionally left out rather
  // than guessed at. Points (green=5, orange=2, red=0) are a first step
  // toward an eventual aggregate score; some known-bad designs will get
  // their own negative-point entries later (via addRow's own points
  // override) rather than sharing the flat red=0 floor.
  const TIER_POINTS = { green: 5, orange: 2, red: 0 };
  // Some door-bar designs read differently depending on what the car's
  // actually built for -- there's no explicit discipline field in this
  // app, so per the user's own framing, solo (no codriver) stands in for
  // road racing/hillclimb, and driver+codriver stands in for rally.
  // (253-8 with a sill bar: 2 bars, like 253-11 -- side: its answer's sill bar.)
  const door8WithSill = (v, getAnswer, side) => v === "253-8" && !!side && (getAnswer("door_bars_" + side).extra || {}).sill_bar === "yes";
  function doorBarSafetyTier(v, getAnswer, side) {
    if (v === "253-9-intersection-1" || v === "253-9-intersection-2" || isDoor9Bent(v)) return "green";
    if (v === "nascar") {
      // NASCAR-style door bars are the right call for road racing, but not
      // really the rally choice -- same tier as 253-10/253-11 there.
      return getAnswer("vehicle_codriver").value === "yes" ? "orange" : "green";
    }
    if (v === "253-10" || v === "253-11" || door8WithSill(v, getAnswer, side)) return "orange";
    if (v === "253-8" || v === "single-bar" || v === "none") return "red";
    return null;
  }
  // Optional bars: any real design present is a bonus (green) no matter how
  // simple -- unlike a required element, a single-tube optional bar isn't a
  // compromise, it's just less bar than a fancier one would be. Absence
  // isn't a deficiency either (that's the normal baseline for something
  // optional), so it's left unrated rather than marked down for it.
  function optionalBarSafetyTier(v) {
    if (!v || v === "no" || v === "none") return null;
    return "green";
  }
  // Which top corner(s) of the main rollbar (car left/right) each diagonal
  // option actually reaches -- measured from the 3D model's own parts: the
  // 253-7 and 253-21 X's reach both, a single diagonal reaches one, and
  // the center V's (diag-v-center, 253-22) peak at the hoop's center, not
  // at a corner. A single roof diagonal lands on the main rollbar at the
  // corner OPPOSITE its own front foot ("front left" runs front-left to
  // rear-right).
  const MAIN_HOOP_DIAG_TOP_CORNERS = { "253-7-1": ["left", "right"], "253-7-2": ["left", "right"], "diag-left": ["left"], "diag-right": ["right"] };
  const BACKSTAY_DIAG_TOP_CORNERS = { "253-20": ["left"], "253-20-right": ["right"], "253-21-1": ["left", "right"], "253-21-2": ["left", "right"] };
  const SINGLE_ROOF_REAR_CORNER = { "single-front-left": "right", "single-front-right": "left" };
  // Whether a main rollbar diagonal or backstay diagonal braces that top
  // corner of the main rollbar: true/false, or null while either of those
  // two is still unanswered (support can't be ruled out yet).
  function mainHoopTopCornerSupported(side, getAnswer) {
    const mainHoop = getAnswer("main_hoop_diagonals").value;
    const backstay = getAnswer("backstay_diagonals").value;
    if ((MAIN_HOOP_DIAG_TOP_CORNERS[mainHoop] || []).includes(side) || (BACKSTAY_DIAG_TOP_CORNERS[backstay] || []).includes(side)) return true;
    return mainHoop && backstay ? false : null;
  }
  // A lone diagonal roof bar needs its main-rollbar corner braced by a
  // main rollbar or backstay diagonal, or that corner is left unsupported.
  function singleRoofCornerUnsupported(v, getAnswer) {
    const corner = SINGLE_ROOF_REAR_CORNER[v];
    return !!corner && mainHoopTopCornerSupported(corner, getAnswer) === false;
  }
  // Main rollbar "diagonals" that don't actually brace the hoop against
  // lateral collapse (a horizontal bar, 2 short lower bars, a center V) --
  // or no diagonal at all -- are a known-unsafe main hoop, worth far below
  // red's own 0-point floor. See SAFETY_UNSAFE_NOTES.
  const UNSAFE_MAIN_HOOP_DIAGONALS = new Set(["diag-horizontal", "diag-lower-half", "diag-v-center", "none"]);
  // Same idea for the roof: no front roof-corner support (253-13), a lone
  // center bar, or no roof bar at all.
  const UNSAFE_ROOF_BARS = new Set(["253-13", "single-center", "none"]);
  // A 253-13 roof bar's backstay diagonals that leave it worse still: none,
  // or 253-22 (made for 253-14) -- a violation on top of 253-13's own
  // penalty (see computeSafetyScoreRows' roof / backstay pairing).
  const ROOF_253_13_BAD_BACKSTAYS = new Set(["none", "253-22"]);
  // ...and the doors: one lone bar, or none at all.
  const UNSAFE_DOOR_BARS = new Set(["253-8", "single-bar", "none"]);
  function isSingleDiagonalRoof(v) { return v === "single-front-left" || v === "single-front-right"; }
  // Per-element known-unsafe answers: each returns the note to append to
  // that row's value text, or null if the answer isn't one of them. Any
  // non-null note scores the row at UNSAFE_POINTS instead of its tier's
  // usual TIER_POINTS value. A single diagonal roof bar is never
  // acceptable with a codriver (one occupant's side has no bar at all),
  // and solo only when its main-rollbar corner is braced.
  const UNSAFE_POINTS = -50;
  // Per foot -- see the mounting-feet rule in computeSafetyScoreRows.
  const UNSAFE_FOOT_POINTS = -25;
  // The main rollbar, roof and backstay bracing are worth more than the
  // standard TIER_POINTS: a full design (253-7, 253-12/253-14, 253-21/
  // 253-22) is green at 10, a single diagonal orange at 5.
  const DIAGONAL_TIER_POINTS = { green: 10, orange: 5, red: 0 };
  const ELEMENT_TIER_POINTS = {
    dash_bar_present: { red: -50 },
    main_hoop_diagonals: DIAGONAL_TIER_POINTS,
    roof_bars: DIAGONAL_TIER_POINTS,
    backstay_diagonals: DIAGONAL_TIER_POINTS,
  };
  const SAFETY_UNSAFE_NOTES = {
    main_hoop_diagonals: (v) => (UNSAFE_MAIN_HOOP_DIAGONALS.has(v) ? "unsafe main rollbar diagonal" : null),
    roof_bars: (v, getAnswer) => {
      if (UNSAFE_ROOF_BARS.has(v)) return "unsafe roof bar configuration";
      if (isSingleDiagonalRoof(v) && getAnswer("vehicle_codriver").value === "yes") return "unsafe roof bar configuration";
      if (singleRoofCornerUnsupported(v, getAnswer)) return "unsupported roof bar corner";
      return null;
    },
    door_bars_left: (v, getAnswer) => (UNSAFE_DOOR_BARS.has(v) && !door8WithSill(v, getAnswer, "left") ? "unsafe door bar configuration" : null),
    door_bars_right: (v, getAnswer) => (UNSAFE_DOOR_BARS.has(v) && !door8WithSill(v, getAnswer, "right") ? "unsafe door bar configuration" : null),
  };
  const SAFETY_TIER_RULES = {
    main_rollbar_present: (v) => (v === "yes" ? "green" : v === "no" ? "red" : null),
    // 253-7 (the X) is mandatory with a codriver -- no exceptions, so a
    // single diagonal always escalates straight to red there. Solo, it's
    // half credit (orange); whether the driver's side of the main rollbar
    // is actually braced is its own separate check (see
    // mainHoopTopCornerSupported's caller in computeSafetyScoreRows).
    main_hoop_diagonals: (v, getAnswer) => {
      if (UNSAFE_MAIN_HOOP_DIAGONALS.has(v)) return "red";
      const base = { "253-7-1": "green", "253-7-2": "green", "diag-left": "orange", "diag-right": "orange" }[v];
      if (base !== "orange") return base || null;
      return getAnswer("vehicle_codriver").value === "yes" ? "red" : "orange";
    },
    roof_bars: (v, getAnswer) => {
      if (UNSAFE_ROOF_BARS.has(v)) return "red";
      if (isSingleDiagonalRoof(v)) {
        if (getAnswer("vehicle_codriver").value === "yes") return "red";
        return singleRoofCornerUnsupported(v, getAnswer) ? "red" : "orange";
      }
      return { "253-12-1": "green", "253-12-2": "green", "253-14": "green" }[v] || null;
    },
    // 253-12 (X roof bar) paired with a single 253-20 backstay is its own
    // accepted-but-lesser-score exception -- explicitly allowed even with
    // a codriver, unlike every other single-diagonal case here.
    backstay_diagonals: (v, getAnswer) => {
      if (v === "253-20" || v === "253-20-right") {
        const roof = getAnswer("roof_bars").value;
        if (roof === "253-12-1" || roof === "253-12-2") return "orange";
        return getAnswer("vehicle_codriver").value === "yes" ? "red" : "orange";
      }
      // 253-22 bracing nothing (a 253-13 roof): no better than none.
      if (v === "253-22" && getAnswer("roof_bars").value === "253-13") return "red";
      return { "253-21-1": "green", "253-21-2": "green", "253-22": "green", "none": "red" }[v] || null;
    },
    door_bars_left: (v, getAnswer) => doorBarSafetyTier(v, getAnswer, "left"),
    door_bars_right: (v, getAnswer) => doorBarSafetyTier(v, getAnswer, "right"),
    harness_bar_present: optionalBarSafetyTier,
    rear_lateral_reinforcement_present: optionalBarSafetyTier,
    rear_transversal_present: optionalBarSafetyTier,
    rear_lower_x_present: optionalBarSafetyTier,
    anti_intrusion_present: optionalBarSafetyTier,
    // (None -- the cage tied to no dash bar at all: red, -50, ELEMENT_TIER_POINTS)
    dash_bar_present: (v) => (v === "none" ? "red" : optionalBarSafetyTier(v)),
    lower_main_hoop_bar_present: optionalBarSafetyTier,
    temple_bar_present: optionalBarSafetyTier,
    windshield_reinforcement_present: optionalBarSafetyTier,
    front_pillar_reinforcement_present: optionalBarSafetyTier,
  };

  // The body a cage's Frog Safety score is measured against: one whose rules
  // come from PassTech (drift, road racing, drag, HPDE...) by its own rules --
  // FIA's design guidance is shown but costs it no points; every other one
  // (no body, FIA, the rally bodies' full checklists) by FIA Article 253's.
  // Its passTech record, or null for FIA.
  function scoringBody(org) {
    const r = RULES[org];
    return r && r.passTech ? r.passTech : null;
  }
  // A sanctioning body's short name, for the score's badge and Part 8: FIA
  // (no body), NHRA, NASA, GRIDLIFE...
  const SHORT_BODY_NAMES = { "24 Hours of Lemons": "Lemons", "ChampCar Endurance Series": "ChampCar", "BMW CCA Club Racing": "BMW CCA", "PCA Club Racing": "PCA" };
  function orgShortName(org) {
    const r = RULES[org];
    if (!r || org === "none") return "FIA";
    const name = r.passTech ? r.passTech.bodyName : r.org;
    if (SHORT_BODY_NAMES[name]) return SHORT_BODY_NAMES[name];
    const lead = /^([A-Z][A-Z0-9]+) \(/.exec(name); // NHRA (National Hot Rod Association)
    if (lead) return lead[1];
    const paren = /\(([A-Z][A-Za-z0-9]+)/.exec(name); // Hooked on Driving (HOD)
    return paren ? paren[1] : name;
  }

  // Tubing beyond, or under, the minimum (see computeSafetyScoreRows).
  const TUBING_BONUS_ELEMENTS = [["primary_tubing", "Primary tubing"], ["secondary_tubing", "Secondary tubing"]];
  const TUBING_BONUS_DIAMETER_IN = 0.118; // 3mm
  const TUBING_BONUS_WALL_IN = 0.0197; // 0.5mm
  const TUBING_BONUS_POINTS = 5;
  const SECONDARY_UPSIZE_MAX = 10; // +1 per secondary-eligible bar at primary size, up to this
  // The minimum sizes a tube of this material is held to -- { combos, judged }
  // (judged: a tube under all of them is a violation):
  //  - a body whose rules come from PassTech: its rollover rule's tubing
  //    sizes for the car's weight (and the class picked), the ones for this
  //    material (see passTechSizesFor). They size the cage's main structure:
  //    secondary tubing gets the bonus against them, but isn't judged (some
  //    allow smaller secondary bars -- Part 6 lists that for a manual look).
  //    No sizes (or no weight to pick them by): nothing to measure against;
  //  - otherwise the body's own (its element's requirements; with no body,
  //    FIA's), else FIA Article 253's; a stronger steel with no size table of its own (4130,
  //    T45, Docol R8) is held to the carbon steel minimums.
  function tubingMinimums(elm, material) {
    const pt = RULES[state.vehicle.org] && RULES[state.vehicle.org].passTech;
    if (pt) {
      const tier = passTechTier(pt);
      return { combos: tier ? passTechSizesFor(tier, material) : [], judged: elm.id === "primary_tubing" };
    }
    const fia = (((RULES.fia || {}).paths || {}).new_construction || {}).elements || [];
    const fiaElm = fia.find((e) => e.id === elm.id) || {};
    const sized = (reqs) => (reqs || []).find((r) => r.material === material && r.combos && r.combos.length);
    // No body: FIA's own table, which also lists its metric sizes (38mm is
    // 1.496", just under the 1.5" the generic checklist lists).
    const own = state.vehicle.org === "none" ? fiaElm : elm;
    const req = sized(own.requirementsFor ? tubingRequirements(own) : own.requirements) || sized(fiaElm.requirements)
      || (fiaElm.requirements || []).find((r) => r.material === "cds" && r.combos);
    return { combos: req ? req.combos : [], judged: true };
  }

  // A main rollbar answered "Not compliant" for staying in one single plane
  // is drawn twisted in the 3D model: one leg leaning +10 degrees, the
  // other -10.
  function mainHoopTwistDeg() { return getAnswer("main_hoop_single_plane").value === "no" ? 10 : 0; }

  // Pure computation half of the safety score -- every rule/row below used
  // to build DOM directly via addRow(); now addRow() just pushes a plain
  // {id, label, tier, valueText, points} row instead, so this same walk
  // serves both renderSafetyScore() (below) and the PDF report, which needs
  // the exact same rows/total without rendering anything. Returns
  // driveSide/driverSide too so renderSafetyScore can reuse them for its
  // own intro text instead of recomputing.
  function computeSafetyScoreRows(path) {
    // Without a codriver, the driver is the only occupant, so whichever
    // side they actually sit on (derived from drive configuration -- LHD
    // sits left, RHD sits right) is the one side where a weak rating
    // actually matters for driver protection; with a codriver, both sides
    // protect someone, so no side gets singled out.
    const driveSide = getAnswer("vehicle_drive_side").value;
    const hasCodriver = getAnswer("vehicle_codriver").value;
    const driverSide = hasCodriver === "no" && driveSide ? (driveSide === "lhd" ? "left" : "right") : null;
    function sideOf(id) {
      if (id.endsWith("_left")) return "left";
      if (id.endsWith("_right")) return "right";
      return null;
    }
    function driverSideSuffix(id) {
      return driverSide && sideOf(id) === driverSide ? " (driver side)" : "";
    }
    // Nothing to score until the base structure layout is known -- every
    // "missing" row (feet, gussets) would otherwise count against a cage
    // that simply hasn't been described yet.
    if (!getAnswer("main_structure_layout").value) {
      return { rows: [], totalPoints: 0, ratedRows: 0, driveSide, driverSide, noLayout: true };
    }
    // Feet and gussets only count once answered, so a fresh cage doesn't
    // start deep in the negative. Picking "None" there stores an empty
    // value, same as an untouched cell -- but it does create the answer
    // entry, which is what tells the two apart.
    const cellAnswered = (key) => Object.prototype.hasOwnProperty.call(state.answers, key);

    const rows = [];
    let totalPoints = 0;
    let ratedRows = 0;
    const body = scoringBody(state.vehicle.org);
    const bodyName = orgShortName(state.vehicle.org);
    let violations = 0; // Part 3 limits broken (angles, compliance, junction distances) + known-unsafe designs
    // pointsOverride lets a known-bad design score below red's own flat 0
    // floor -- omitted, a row just uses its tier's own TIER_POINTS value.
    // target is where clicking the row jumps to (see jumpToSafetyTarget):
    // {elementId, rowId?} -- defaults to the element whose id is the row's
    // own id, which covers every per-element rule.
    // opts.violation: it counts as a violation (the red warning); a
    // known-unsafe design (UNSAFE_POINTS -- an unsafe roof bar
    // configuration, door bars, a missing mandatory gusset...) always does.
    // opts.construction: how the cage is built (welds, measurements, its
    // feet, its tubing against the body's sizes, the body's own
    // requirements) rather than FIA's design guidance -- scored whatever the
    // body. Scored by a PassTech body (scoringBody), FIA's design guidance
    // costs nothing: shown in orange, 0 points, not a violation.
    function addRow(id, label, tier, valueText, pointsOverride, target, opts = {}) {
      if (!tier) return; // unrated (unanswered, or no rule yet) -- omit rather than show a meaningless row
      let points = pointsOverride !== undefined ? pointsOverride : TIER_POINTS[tier];
      let violation = !!opts.violation || pointsOverride === UNSAFE_POINTS;
      if (body && points < 0 && !opts.construction) {
        valueText += " -- an FIA guideline, not required by " + bodyName;
        tier = "orange";
        points = 0;
        violation = false;
      }
      if (violation) violations += 1;
      totalPoints += points;
      ratedRows += 1;
      rows.push({ id, label: label + driverSideSuffix(id), tier, valueText, points, target: target || { elementId: id } });
    }

    Object.keys(SAFETY_TIER_RULES).forEach((elmId) => {
      const elm = path.elements.find((e) => e.id === elmId);
      if (!elm || !elementVisible(elm)) return;
      const answer = getAnswer(elmId);
      const tier = SAFETY_TIER_RULES[elmId](answer.value, getAnswer);
      const unsafeNote = SAFETY_UNSAFE_NOTES[elmId] ? SAFETY_UNSAFE_NOTES[elmId](answer.value, getAnswer) : null;
      let valueText = answer.value ? elementSummary(elm, answer) : "Not yet answered";
      if (unsafeNote) valueText += " -- " + unsafeNote;
      const tierPoints = ELEMENT_TIER_POINTS[elmId] && tier ? ELEMENT_TIER_POINTS[elmId][tier] : undefined;
      addRow(elmId, elm.name, tier, valueText, unsafeNote ? UNSAFE_POINTS : tierPoints);
    });

    // Solo, the driver's side of the main rollbar has to be braced at its
    // top by at least one main rollbar or backstay diagonal -- otherwise
    // that corner can fold in a rollover, right next to the driver's head.
    // Only rated once drive side and both diagonals are answered.
    const mainHoopDiagElm = path.elements.find((e) => e.id === "main_hoop_diagonals");
    if (driverSide && mainHoopDiagElm && elementVisible(mainHoopDiagElm) && mainHoopTopCornerSupported(driverSide, getAnswer) === false) {
      addRow("main_rollbar_driver_support", "Main rollbar support (driver side)", "red",
        "No main rollbar or backstay diagonal reaches the top of the main rollbar on the driver side -- unsafe rollbar support on driver side", UNSAFE_POINTS,
        { elementId: "main_hoop_diagonals" });
    }

    // No 253-15 windscreen pillar reinforcement: a violation (-100) once
    // dimension A is over 200mm (Drawing 253-15). Without that measurement
    // it's only a warning (no points) that the cage may be missing one.
    const aPillarElm = path.elements.find((e) => e.id === "a_pillar_reinforcement");
    if (aPillarElm && elementVisible(aPillarElm) && getAnswer("a_pillar_reinforcement").value === "none") {
      const dimElm = path.elements.find((e) => e.id === "a_pillar_dimension_a");
      const dimA = parseFloat(getAnswer("a_pillar_dimension_a").value);
      if (!isNaN(dimA) && dimA > 200) {
        addRow("a_pillar_missing", "Windscreen pillar reinforcement (253-15)", "red",
          "None present with dimension A at " + Math.round(dimA) + "mm (over 200mm) -- violation", -100, { elementId: "a_pillar_reinforcement" }, { violation: true });
      } else if (isNaN(dimA) && dimElm && elementVisible(dimElm)) {
        addRow("a_pillar_missing", "Windscreen pillar reinforcement (253-15)", "orange",
          "None present and dimension A not measured -- the cage may be missing a required 253-15 (required when A exceeds 200mm)", 0,
          { elementId: "a_pillar_dimension_a" });
      }
    }

    // An identified base structure (253-1/253-2/253-3) is worth its own
    // standalone bonus -- bigger than the standard green tier, since it's
    // the foundation everything else builds on. "Half rollcage"/"Other
    // design" aren't scored here; their own downstream consequences
    // (missing front bars, main_rollbar_present, etc.) already show up as
    // their own rows.
    const structureElm = path.elements.find((e) => e.id === "main_structure_layout");
    if (structureElm && elementVisible(structureElm)) {
      const structureAnswer = getAnswer("main_structure_layout");
      if (["253-1", "253-2", "253-3"].includes(structureAnswer.value)) {
        addRow("main_structure_layout", structureElm.name, "green", elementSummary(structureElm, structureAnswer), 20);
      }
      // A halo cage: banned -- its front pillars only welded onto the halo's
      // sides, no continuous front hoop to hold the roof up in a rollover.
      if (structureAnswer.value === "halo") {
        addRow("main_structure_layout", structureElm.name, "red", "Halo cage -- banned: the front pillars are only welded onto the halo's sides, with no continuous front hoop -- violation", -200, { elementId: "main_structure_layout" }, { violation: true });
      }
      // A roll bar / half rollcage, against FIA: what it doesn't have, scored
      // as a full cage missing it would be -- no front rollbar or laterals
      // (like a missing 253-15), no roof bar, no door bars. A body whose
      // rules accept a roll bar (an HPDE) doesn't count them.
      if (structureAnswer.value === "half-rollcage") {
        const target = { elementId: "main_structure_layout" };
        addRow("half_cage_front", "Front rollbar / laterals", "red", "None -- a roll bar leaves the front of the cabin unprotected in a rollover -- violation", -100, target, { violation: true });
        addRow("half_cage_roof", "Roof bars", "red", "None -- unsafe roof bar configuration", UNSAFE_POINTS, target);
        ["left", "right"].forEach((side) => addRow("half_cage_door_" + side, "Door bars (" + side + ")", "red", "None -- unsafe door bar configuration", UNSAFE_POINTS, target));
      }
    }
    // The body's own requirements: a full cage, welded mounting plates.
    const bodyRule = body && passTechRuleFor(body);
    if (bodyRule) {
      const req = { violation: true, construction: true };
      const layout = getAnswer("main_structure_layout").value;
      if (bodyRule.rolloverProtectionRequiresFullCage && layout === "half-rollcage") {
        addRow("body_full_cage", "Full roll cage (" + bodyName + ")", "red", bodyName + " requires a full roll cage -- a roll bar / half rollcage isn't accepted -- violation", -100, { elementId: "main_structure_layout" }, req);
      }
      const feetElm = path.elements.find((e) => e.id === "mounting_feet_design");
      if (bodyRule.rolloverProtectionRequiresWeldedPlates && feetElm) {
        const bolted = resolveRows(feetElm).filter((r) => getAnswer("mounting_feet_design__" + r.id + "__mount_type").value === "bolted");
        if (bolted.length) {
          addRow("body_welded_plates", "Welded mounting plates (" + bodyName + ")", "red", bodyName + " requires welded mounting plates -- " + bolted.length + " bolted -- violation", -100, { elementId: "mounting_feet_design" }, req);
        }
      }
    }

    // 253-14 (roof bar) and 253-22 (backstay diagonal, the V design) are a
    // matched pair per FIA 253 -- 253-12 pairs with 253-21 (X-config)
    // instead (see roof_bars/rear_diag_4_1_distances' own comments in
    // rules-data.js). Using 253-14 with any other backstay diagonal, or
    // 253-22 with any other roof bar, is a real design mismatch, not just
    // an individually weak choice -- only shown once BOTH sides are
    // actually answered, so picking 253-14 doesn't get flagged before
    // there's even been a chance to pick the matching backstay.
    const roofBarsElm = path.elements.find((e) => e.id === "roof_bars");
    const backstayElm = path.elements.find((e) => e.id === "backstay_diagonals");
    if (roofBarsElm && elementVisible(roofBarsElm) && backstayElm && elementVisible(backstayElm)) {
      const roofVal = getAnswer("roof_bars").value;
      // A 253-13 roof with its backstay diagonals still unanswered has none
      // on the model -- scored as none (a design built from pictures often
      // leaves out what isn't there).
      const backstayVal = getAnswer("backstay_diagonals").value || (roofVal === "253-13" ? "none" : "");
      if (roofVal && backstayVal) {
        const roofIs14 = roofVal === "253-14";
        const backstayIs22 = backstayVal === "253-22";
        // Penalty only -- a correct pairing is already credited through the
        // roof and backstay rows' own points, so it gets no row of its own.
        if (roofVal === "253-13" && ROOF_253_13_BAD_BACKSTAYS.has(backstayVal)) {
          addRow("roof_backstay_pairing", "253-13 roof bar / backstay diagonals", "red",
            (backstayIs22 ? "253-22 backstay diagonals don't brace a 253-13 roof" : "No backstay diagonals with a 253-13 roof") + " -- violation", -100,
            { elementId: "backstay_diagonals" }, { violation: true });
        } else if (roofIs14 !== backstayIs22) {
          addRow("roof_backstay_pairing", "253-14 roof bar / 253-22 backstay pairing", "red",
            roofIs14 ? "Unsafe design -- 253-14 requires 253-22" : "Unsafe design -- 253-22 requires 253-14", UNSAFE_POINTS,
            { elementId: roofIs14 ? "backstay_diagonals" : "roof_bars" });
        }
      }
    }

    // Required gussets at 253-7 (main rollbar diagonal), 253-12 (roof bar),
    // 253-9 (door bar), the lateral-to-A-pillar gusset, and 253-15's own
    // side/2-piece gussets -- reads
    // the real, already-captured per-junction gusset_design table (each
    // row's own label, so this can never drift from what that table
    // actually shows) rather than a separate generic yes/no question. A
    // missing structural gusset at one of these junctions is a real safety
    // gap, not a minor rough edge.
    const gussetDesignElm = path.elements.find((e) => e.id === "gusset_design");
    if (gussetDesignElm) {
      const gussetOptions = (gussetDesignElm.columns.find((c) => c.key === "design") || {}).options || [];
      const rows = resolveRows(gussetDesignElm);
      const rowsById = new Map(rows.map((r) => [r.id, r]));
      const hasGusset = (id) => !!getAnswer("gusset_design__" + id + "__design").value;
      const optionLabel = (id) => {
        const design = getAnswer("gusset_design__" + id + "__design").value;
        return (gussetOptions.find((o) => o.id === design) || {}).label || design;
      };
      // A gusset row's position tag, for naming the pair a score row found:
      // its label's text after the last " - ", minus any leading/trailing
      // "left"/"right" (the score row's own label already names the side),
      // so it reads "front/rear" or "upper front + lower rear" rather than
      // repeating the whole junction name.
      function tag(id) { return rowsById.get(id).label.split(" - ").pop().replace(/^(left|right) /, "").replace(/ (left|right)$/, ""); }
      // FIA's "minimum 2 gussets" at an X-crossing means 2 on OPPOSITE
      // corners of that same crossing -- left+right, or upper+lower
      // (front+rear for 253-12) -- not all 4.
      // X-crossing gussets (253-7 main rollbar diagonal, 253-12 roof bar,
      // 253-21 backstay diagonal, 253-9 door bar): a complete opposite pair
      // of taco gussets is +4, of single plates 0. Anything else is -10 --
      // no complete pair (one gusset, none), or a mix of designs anywhere
      // at that crossing (all its gussets must be the same design).
      // Every score row's target also lists the gusset table rows it covers
      // (gussetRows), so the table can show them red when it's negative --
      // see failingGussetRowIds.
      const DESIGN_PAIR_POINTS = { taco: 4, single_plate: 0, bad: -10 };
      function addTacoPairGusset(rowId, anchorId, label, pairs) {
        if (!rowsById.has(anchorId)) return;
        const validPairs = pairs.filter((pair) => pair.every((id) => rowsById.has(id)));
        const involved = [...new Set(validPairs.flat())];
        const target = { elementId: "gusset_design", rowId: anchorId, gussetRows: involved };
        const design = (id) => getAnswer("gusset_design__" + id + "__design").value;
        const designs = [...new Set(involved.map(design).filter(Boolean))];
        const complete = validPairs.find((pair) => pair.every((id) => hasGusset(id)));
        if (!involved.some((id) => cellAnswered("gusset_design__" + id + "__design"))) return;
        if (designs.length > 1) {
          addRow(rowId, label, "red", "Mixed gusset designs (" + designs.map((d) => optionLabel(involved.find((id) => design(id) === d))).join(" + ") + ") -- all must be taco or all single plate",
            DESIGN_PAIR_POINTS.bad, target);
        } else if (complete) {
          const d = designs[0];
          addRow(rowId, label, d === "taco" ? "green" : "orange", tag(complete[0]) + "/" + tag(complete[1]) + " (" + optionLabel(complete[0]) + ")",
            d in DESIGN_PAIR_POINTS ? DESIGN_PAIR_POINTS[d] : 0, target);
        } else {
          addRow(rowId, label, "red", "Missing (need " + validPairs.map(([a, b]) => tag(a) + "/" + tag(b)).join(" or ") + ")",
            DESIGN_PAIR_POINTS.bad, target);
        }
      }
      addTacoPairGusset("main_hoop_diag_gussets", "main_hoop_diag_left", "253-7: Main rollbar diagonal gusset", [["main_hoop_diag_left", "main_hoop_diag_right"], ["main_hoop_diag_upper", "main_hoop_diag_lower"]]);
      addTacoPairGusset("backstay_diag_gussets", "backstay_diag_left", "253-21: Backstay diagonal gusset", [["backstay_diag_left", "backstay_diag_right"], ["backstay_diag_upper", "backstay_diag_lower"]]);
      addTacoPairGusset("roof_gussets", "roof_left", "253-12: Roof bar junction gusset", [["roof_left", "roof_right"], ["roof_front", "roof_rear"]]);
      // 253-9, per side: the X crossing of the "1 continuous bar + 2 half
      // bars" builds takes front+rear OR upper+lower; the "2 bend bars"
      // build has no crossing and only offers front+rear.
      ["left", "right"].forEach((side) => {
        addTacoPairGusset("door_gussets_" + side, "door_front_" + side, "253-9: Door bar gusset (" + side + ")",
          [["door_front_" + side, "door_rear_" + side], ["door_upper_" + side, "door_lower_" + side]]);
        // The 2 bend bars: one gusset between them -- scored like a taco pair.
        const bend = "door_bend_" + side;
        if (rowsById.has(bend) && cellAnswered("gusset_design__" + bend + "__design")) {
          const target = { elementId: "gusset_design", rowId: bend, gussetRows: [bend] };
          if (hasGusset(bend)) addRow("door_gussets_" + side, "253-9: Door bar gusset (" + side + ")", "green", optionLabel(bend), DESIGN_PAIR_POINTS.taco, target);
          else addRow("door_gussets_" + side, "253-9: Door bar gusset (" + side + ")", "red", "Missing -- one gusset between the 2 bend bars", DESIGN_PAIR_POINTS.bad, target);
        }
      });
      // 253-15 2-piece build, per side: needs one gusset above the door bar
      // (front or rear) AND one below it -- 0 when both are there, -50 when
      // either is missing.
      ["left", "right"].forEach((side) => {
        const pre = "a_pillar_2pc_" + side + "_";
        if (!rowsById.has(pre + "upper_front")) return;
        const hasUpper = hasGusset(pre + "upper_front") || hasGusset(pre + "upper_rear");
        const hasLower = hasGusset(pre + "lower_front") || hasGusset(pre + "lower_rear");
        const label = "253-15: Windshield pillar 2-piece gusset (" + side + ")";
        const target = { elementId: "gusset_design", rowId: pre + "upper_front", gussetRows: ["upper_front", "upper_rear", "lower_front", "lower_rear"].map((k) => pre + k) };
        if (!target.gussetRows.some((id) => cellAnswered("gusset_design__" + id + "__design"))) return;
        if (hasUpper && hasLower) {
          const pick = (a, b) => (hasGusset(a) ? a : b);
          const up = pick(pre + "upper_front", pre + "upper_rear"), low = pick(pre + "lower_front", pre + "lower_rear");
          addRow("a_pillar_2pc_gussets_" + side, label, "green", tag(up) + " + " + tag(low) + " (" + optionLabel(up) + ")", 0, target);
        } else {
          const missing = !hasUpper && !hasLower ? "upper and lower" : !hasUpper ? "upper" : "lower";
          // -10, like the single-bar build's missing side gusset.
          addRow("a_pillar_2pc_gussets_" + side, label, "red", "Missing " + missing + " gusset -- needs one above and one below the door bar", -10, target);
        }
      });
      // 253-15 1-piece build's side gusset (only where a door bar crosses
      // it -- see gussetJunctionRows) and the lateral-to-A-pillar gusset are
      // each a single gusset with nothing to pair against.
      const REQUIRED_SINGLE_GUSSETS = [
        (id) => id === "a_pillar_left" || id === "a_pillar_right" || id.indexOf("a_pillar_side_") === 0,
      ];
      // A missing lateral-to-A-pillar gusset scores below red's own 0 floor;
      // the single-bar 253-15's side gusset is mandatory (-10 without, 0
      // with -- the same as a missing 253-7 / 253-21 crossing gusset).
      const MISSING_GUSSET_POINTS = { a_pillar_left: -5, a_pillar_right: -5, a_pillar_side_left: -10, a_pillar_side_right: -10 };
      const PRESENT_GUSSET_POINTS = { a_pillar_side_left: 0, a_pillar_side_right: 0 };
      const MISSING_GUSSET_NOTES = {
        a_pillar_side_left: "Missing -- side gusset mandatory even when bars don't intersect",
        a_pillar_side_right: "Missing -- side gusset mandatory even when bars don't intersect",
      };
      rows.forEach((row) => {
        if (!REQUIRED_SINGLE_GUSSETS.some((match) => match(row.id))) return;
        if (!cellAnswered("gusset_design__" + row.id + "__design")) return;
        const design = getAnswer("gusset_design__" + row.id + "__design").value;
        // A missing lateral-to-A-pillar gusset is a safety risk (orange), not a known-unsafe design.
        const missingTier = row.id === "a_pillar_left" || row.id === "a_pillar_right" ? "orange" : "red";
        addRow(row.id, row.label, design ? "green" : missingTier, design ? optionLabel(row.id) : MISSING_GUSSET_NOTES[row.id] || "Missing",
          design ? PRESENT_GUSSET_POINTS[row.id] : MISSING_GUSSET_POINTS[row.id],
          { elementId: "gusset_design", rowId: row.id, gussetRows: [row.id] });
      });
      // The B-pillar gusset is optional -- a small bonus when fitted, and no
      // row at all (0 points) without one, same as an absent optional bar.
      ["b_pillar_left", "b_pillar_right"].forEach((id) => {
        if (rowsById.has(id) && hasGusset(id)) addRow(id, rowsById.get(id).label, "green", optionLabel(id), 2, { elementId: "gusset_design", rowId: id });
      });
    }

    // Mounting feet: every foot the cage actually has (resolveRows -- a half
    // rollcage has no front pair) is rated once answered, and one answered
    // "None -- no mounting foot" is a red flag (-25), since a cage leg
    // without a proper foot is a real hazard. On the front and
    // main-hoop feet, a plain single-plane plate (253-50/51/52) is
    // known-unsafe: it spreads the load over too small an area and punches
    // through the floor. Any real backstay foot design is fine (+5).
    const feetElm = path.elements.find((e) => e.id === "mounting_feet_design");
    if (feetElm && elementVisible(feetElm)) {
      const feetOptions = (feetElm.columns.find((c) => c.key === "design") || {}).options || [];
      resolveRows(feetElm).forEach((footRow) => {
        let design = getAnswer("mounting_feet_design__" + footRow.id + "__design").value;
        // A value the row no longer offers (a rocker plate saved on a
        // backstay foot before that option was removed there) reads as
        // unanswered, same as the gusset table does for its own rows.
        if (design && footRow.restrictOptionIds && footRow.restrictOptionIds.indexOf(design) === -1) design = "";
        const label = "Mounting foot — " + footRow.label.toLowerCase();
        const target = { elementId: "mounting_feet_design", rowId: footRow.id };
        const isFront = FRONT_FOOT_ROWS.has(footRow.id);
        if (!design) return; // not answered yet
        if (design === "none") { addRow(footRow.id, label, "red", "Missing -- no mounting foot", UNSAFE_FOOT_POINTS, target, { construction: true }); return; }
        const optLabel = (feetOptions.find((o) => o.id === design) || {}).label || design;
        if (!isFront) { addRow(footRow.id, label, "green", optLabel, undefined, target); return; }
        if (design === "single_plane") {
          addRow(footRow.id, label, "red", optLabel + " -- unsafe single plane plate will go through the floor", UNSAFE_FOOT_POINTS, target);
        } else {
          addRow(footRow.id, label, "green", optLabel, undefined, target);
        }
      });
    }

    // A car built before 2002 gets 253-25 anti-intrusion bars recommended
    // -- best-effort: vehicle_year is free text (the car's own manufacture
    // year, not the logbook issue date used for grandfathering routing),
    // so this only fires when a real 4-digit year can actually be pulled
    // out of it, and only while anti-intrusion bars aren't already "yes".
    // A missing recommended item is worth 0 (a warning, not a credit).
    const yearMatch = /\b(19|20)\d{2}\b/.exec(getAnswer("vehicle_year").value || "");
    if (yearMatch && parseInt(yearMatch[0], 10) < 2002 && getAnswer("anti_intrusion_present").value !== "yes") {
      addRow("anti_intrusion_pre_2002", "253-25 anti-intrusion bars (pre-2002 car)", "orange", "Recommended for cars built before 2002 (built " + yearMatch[0] + ")", 0,
        { elementId: "anti_intrusion_present" });
    }

    // Driver+codriver cars need matching door-bar designs on both sides --
    // 253-15 is the only bar allowed to differ driver/codriver. Flagged
    // separately from each side's own individual tier since a mismatch is
    // its own distinct problem even when both sides are individually fine
    // choices on their own.
    if (getAnswer("vehicle_codriver").value === "yes") {
      const leftVal = getAnswer("door_bars_left").value;
      const rightVal = getAnswer("door_bars_right").value;
      if (leftVal && rightVal) {
        addRow(
          "door_bars_symmetry", "Door bar symmetry (left/right)", leftVal === rightVal ? "green" : "red",
          leftVal === rightVal ? "Matched" : "Mismatched -- left and right door bar design should be the same with a codriver",
          undefined, { elementId: "door_bars_left" }
        );
      }
    }
    // A sill bar is a real bonus wherever it's fitted, not a design
    // alternative of its own -- read straight from door_bars_left/right's
    // own sill_bar sub-toggle (an extraFields entry, not a separate
    // element) rather than a standalone scored field.
    ["left", "right"].forEach((side) => {
      const doorElm = path.elements.find((e) => e.id === "door_bars_" + side);
      if (!doorElm || !elementVisible(doorElm)) return;
      if (getAnswer("door_bars_" + side).extra.sill_bar === "yes") {
        addRow("sill_bar_" + side, "Sill bar (" + side + ")", "green", "Present", undefined, { elementId: "door_bars_" + side });
      }
    });

    // Tubing against the minimum (tubingMinimums): +5 for a diameter at
    // least 1/8" (3mm) larger, +5 for a wall at least 0.02" (0.5mm) thicker,
    // than a minimum size the tube meets -- primary and secondary each. The
    // margins keep a metric/imperial rounding (45mm vs 1.75") from counting
    // as bigger. A tube under every minimum is a violation (-100), like the
    // other minimums.
    TUBING_BONUS_ELEMENTS.forEach(([elmId, label]) => {
      const elm = path.elements.find((e) => e.id === elmId);
      if (!elm || !elementVisible(elm)) return;
      const v = getAnswer(elmId).value || {};
      const od = toInches(v.diameter), wall = toInches(v.thickness);
      if (od == null || wall == null || !v.material || v.material === "other") return;
      const { combos, judged } = tubingMinimums(elm, v.material);
      if (!combos.length) return;
      const size = (c) => +c.minDiameterIn.toFixed(3) + '" x ' + +c.minThicknessIn.toFixed(3) + '"';
      const tube = +od.toFixed(3) + '" x ' + +wall.toFixed(3) + '"';
      const met = combos.filter((c) => od >= c.minDiameterIn - 1e-6 && wall >= c.minThicknessIn - 1e-6);
      if (!met.length) {
        if (!judged) return;
        addRow(elmId + "__undersize", label + " under the minimum", "red",
          tube + " -- under the " + combos.map(size).join(" or ") + " minimum -- violation", -100, { elementId: elmId }, { violation: true, construction: true });
        return;
      }
      const bigger = met.find((c) => od - c.minDiameterIn >= TUBING_BONUS_DIAMETER_IN - 1e-6);
      const thicker = met.find((c) => wall - c.minThicknessIn >= TUBING_BONUS_WALL_IN - 1e-6);
      if (!bigger && !thicker) return;
      const parts = [bigger ? "larger diameter than the " + size(bigger) + " minimum" : null,
        thicker ? "thicker wall than the " + size(thicker) + " minimum" : null].filter(Boolean);
      addRow(elmId + "__oversize", label + " beyond the minimum", "green", tube + " -- " + parts.join(", "),
        (bigger ? TUBING_BONUS_POINTS : 0) + (thicker ? TUBING_BONUS_POINTS : 0), { elementId: elmId });
    });

    // Each bar's tubing (Part 2's Tube specifications table): a bar FIA
    // requires primary tubing for (the main rollbar; the lateral rollbars
    // and their rear transverse connection in a 253-2 layout) marked
    // secondary is a violation; a bar every rulebook lets use secondary
    // tubing (roof, door, harness, A-pillar bars...) whose tube meets the
    // primary minimum is +1, up to +10 in all. The bars rulebooks disagree
    // on (backstays, laterals, main rollbar diagonals -- most US bodies
    // want them primary, FIA doesn't) count either way.
    const classElm = path.elements.find((e) => e.id === "tubing_bar_classification");
    if (classElm && elementVisible(classElm)) {
      const fiaPrimary = new Set(getAnswer("main_structure_layout").value === "253-2" ? ["front_laterals_left", "front_laterals_right", "transverse_member"] : ["main_rollbar"]);
      const mainStructure = (id) => id === "main_rollbar" || id === "transverse_member" || /^(front_laterals|backstays|main_diagonal)/.test(id);
      const primaryElm = path.elements.find((e) => e.id === "primary_tubing");
      const meetsPrimary = (tube) => {
        const od = toInches(tube.diameter), wall = toInches(tube.thickness);
        if (od == null || wall == null || !tube.material || tube.material === "other" || !primaryElm) return false;
        return tubingMinimums(primaryElm, tube.material).combos.some((c) => od >= c.minDiameterIn - 1e-6 && wall >= c.minThicknessIn - 1e-6);
      };
      const upsized = [];
      resolveRows(classElm).forEach((row) => {
        const spec = getAnswer("tubing_bar_classification__" + row.id + "__spec").value;
        if (!spec) return;
        const target = { elementId: "tubing_bar_classification", rowId: row.id };
        if (fiaPrimary.has(row.id) && spec === "secondary") {
          addRow("tube_spec__" + row.id, row.label + " tubing", "red", "Secondary tubing -- FIA requires the primary spec for this bar -- violation", -100, target, { violation: true });
          return;
        }
        if (mainStructure(row.id)) return;
        const tube = getAnswer(spec === "primary" ? "primary_tubing" : "secondary_tubing").value;
        if (tube && meetsPrimary(tube)) upsized.push(row);
      });
      if (upsized.length) {
        addRow("secondary_bars_primary_size", "Secondary bars at primary size", "green",
          upsized.length + " bar" + (upsized.length === 1 ? "" : "s") + " that may use secondary tubing meet" + (upsized.length === 1 ? "s" : "") + " the primary minimum (+1 each, up to " + SECONDARY_UPSIZE_MAX + ")",
          Math.min(SECONDARY_UPSIZE_MAX, upsized.length), { elementId: "tubing_bar_classification", rowId: upsized[0].id });
      }
    }

    // A bar joining further than the 100mm limit from its junction loses
    // 5 points per cm over (1 per 2mm, at least 1) -- every junction-distance
    // table (a safetyLimit column), one row per end that's over.
    path.elements.forEach((elm) => {
      if (elm.evaluationType !== "table" || !elm.columns || !elementVisible(elm)) return;
      const col = elm.columns.find((c) => c.safetyLimit);
      if (!col || quickCheckActive(elm)) return;
      const limit = col.compare && col.compare.value;
      resolveRows(elm).forEach((row) => {
        const v = getAnswer(tableCellId(elm, row, col)).value;
        // (entered negative: off its junction the other way -- by how far)
        const entered = v && v.value !== "" && v.value != null ? toMM({ val: v.value, unit: v.unit || "mm" }) : null;
        const mm = entered === null ? null : Math.abs(entered);
        if (mm === null || isNaN(mm) || !(mm > limit)) return;
        const over = mm - limit;
        addRow(elm.id + "__" + row.id, row.label, "red",
          Math.round(mm) + "mm from its junction -- " + Math.round(over) + "mm over the " + limit + "mm limit",
          -Math.max(1, Math.round(over / 2)), { elementId: elm.id, rowId: row.id }, { violation: true, construction: true });
      });
    });

    // Every other Part 3 angle/compliance violation (backstay angle, bends,
    // installation constraints, 253-15 straightness...) and every Part 4
    // incomplete weld or gusset violation (dimension or weld) costs 100
    // points -- one per failing answer: each failing cell of a table, each
    // failing field of a multi-field measurement.
    const VIOLATION_POINTS = -100;
    const cellText = (col, v) => {
      if (v && typeof v === "object") return v.value + (v.unit || "");
      const opt = col && col.options && col.options.find((o) => o.id === v);
      if (opt) return opt.label;
      if (v === "no") return col && col.type === "compliance" ? "Not compliant" : "No";
      return String(v);
    };
    ignoreDateRules = true;
    try {
    path.elements.forEach((elm) => {
      if (!isSafetyLimit(elm) || !elementVisible(elm)) return; // Parts 3-4, plus any element flagged safetyLimit (e.g. routing of lines)
      // The construction route is a rules question (a homologated cage
      // required), not a safety one.
      if (elm.isRoutingQuestion) return;
      if (elm.columns && elm.columns.some((c) => c.safetyLimit)) return; // junction distances: scored per mm above
      const answer = getAnswer(elm.id);
      const flag = (id, label, valueText, target) => {
        addRow(id, label, "red", valueText + " -- violation", VIOLATION_POINTS, target, { violation: true, construction: true });
      };
      if (elm.evaluationType === "table") {
        const rowsOf = resolveRows(elm);
        rowsOf.forEach((row) => {
          elm.columns.forEach((col) => {
            const a = getAnswer(tableCellId(elm, row, col));
            if (tableCellStatusByRules(col, a, row, elm) !== "fail") return;
            const label = elm.name + " -- " + row.label + (elm.columns.length > 1 ? " (" + col.label + ")" : "");
            flag(elm.id + "__" + row.id + "__" + col.key, label, cellText(col, a.value), { elementId: elm.id, rowId: row.id });
          });
        });
        return;
      }
      if (elm.evaluationType === "numeric" && elm.fields) {
        const values = answer.value || {};
        elm.fields.forEach((f) => {
          const v = values[f.key];
          if (v === "" || v == null || isNaN(parseFloat(v)) || compareOk(parseFloat(v), f.compare)) return;
          flag(elm.id + "__" + f.key, elm.name + " -- " + f.label, v + (f.unit ? " " + f.unit : ""), { elementId: elm.id });
        });
        return;
      }
      if (elementStatusByRules(elm, answer) === "fail") {
        flag(elm.id + "__violation", elm.name, answer.value ? elementSummary(elm, answer) : "Not met", { elementId: elm.id });
      }
    });
    } finally { ignoreDateRules = false; }

    // Rows are built rule by rule above, not in page order -- list them in
    // the same order as the checklist itself: by the position of the
    // element each row links to, then (for a table like gussets or feet)
    // by its table row, keeping build order for ties (e.g. a synthetic
    // pairing row right after the element row it relates to).
    const elementIndex = new Map(path.elements.map((e, i) => [e.id, i]));
    const tableRowIndex = {};
    function rowIndexIn(elementId, rowId) {
      if (!tableRowIndex[elementId]) {
        const elm = path.elements.find((e) => e.id === elementId);
        tableRowIndex[elementId] = new Map(((elm && elm.rows && resolveRows(elm)) || []).map((r, i) => [r.id, i]));
      }
      const i = tableRowIndex[elementId].get(rowId);
      return i === undefined ? Infinity : i;
    }
    const pageKey = (row) => {
      const t = row.target || {};
      const ei = elementIndex.has(t.elementId) ? elementIndex.get(t.elementId) : Infinity;
      return [ei, t.rowId ? rowIndexIn(t.elementId, t.rowId) : -1];
    };
    const ordered = rows.map((row, i) => ({ row, i, key: pageKey(row) }))
      .sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.i - b.i)
      .map((x) => x.row);

    return { rows: ordered, totalPoints, ratedRows, violations, driveSide, driverSide, bodyName, byBody: !!body };
  }
  const VIOLATION_WARNING = "This cage has a design in violation of the minimum FIA recommended guidelines";
  function hasCodriverAnswer() { return getAnswer("vehicle_codriver").value; }
  // Unanswered items in the measured parts the score depends on (tubing,
  // installation) -- [{ phase, items: [elm...] }] for each part with any.
  // Free-text notes and informational items don't count. While any are
  // missing the score is only provisional.
  const SCORED_PHASES = [2, INSTALLATION_PHASE];
  function scoreMissingInfo(path) {
    const { phases } = computeUsedPhases(path);
    return SCORED_PHASES.map((phase) => ({
      phase,
      items: (phases[phase] || []).filter((elm) => elm.evaluationType !== "text" && elm.evaluationType !== "longtext"
        && elm.requirement !== "informational" && !isElementComplete(elm)),
    })).filter((p) => p.items.length);
  }
  // Opens wherever the vehicle's drive configuration / occupants fields
  // live (the Vehicle description panel, or the logbook app's Logbook
  // information) and scrolls to them.
  function jumpToVehicleOccupants() { jumpToVehicleField("vehicle-occupants-fields"); }
  // The same for one of its field rows (vehicle-weight-field...), its
  // input focused.
  function jumpToVehicleField(id) {
    state.activeTab = CFG.logbook ? LOGBOOK_PHASE : VEHICLE_PHASE;
    render();
    requestAnimationFrame(() => {
      const target = document.getElementById(id);
      if (!target) return;
      if (id === "vehicle-occupants-fields") { target.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
      scrollBelowViewer(target, { center: true });
      flashCard(target);
      const input = target.querySelector("input");
      if (input) input.focus({ preventScroll: true });
    });
  }

  // asPart: shown as its own part (CFG.safetyScorePart) -- always expanded,
  // titled with its part name. summaryOnly: just refresh the viewer badge's
  // total (that part isn't the one on screen).
  function renderSafetyScore(root, path, opts) {
    const asPart = !!(opts && opts.asPart);
    const panel = el("div", { class: "panel", id: "safety-score-panel" });
    const { rows, totalPoints, ratedRows, violations, driveSide, driverSide, noLayout, bodyName, byBody } = computeSafetyScoreRows(path);
    const missing = noLayout ? [] : scoreMissingInfo(path);
    const provisional = missing.length > 0;
    if (opts && opts.summaryOnly) { lastSafetyScoreSummary = { totalPoints, ratedRows, violations, provisional, bodyName }; return; }
    // Read by syncSafetyScoreBadge() to keep the sticky 3D-viewer badge in
    // sync -- module-level rather than threaded through a return value,
    // same convention CAGE_FILE_OWNER already uses for cross-cutting state
    // computed during a render pass. Set even while collapsed, since the
    // badge keeps showing the total either way.
    lastSafetyScoreSummary = { totalPoints, ratedRows, violations, provisional, bodyName };
    const title = (asPart ? PHASE_LABELS[SAFETY_PHASE] : "Frog Safety score") + (ratedRows ? ": " + (totalPoints > 0 ? "+" : "") + totalPoints : "") + (ratedRows && provisional ? " (Provisional)" : "");
    if (asPart) {
      panel.appendChild(el("h2", {}, [title]));
    } else {
      panel.appendChild(
        collapsiblePanelHeader(title, state.safetyScoreExpanded, () => {
          state.safetyScoreExpanded = !state.safetyScoreExpanded;
          render();
        })
      );
    }
    if (!asPart && !state.safetyScoreExpanded) {
      root.appendChild(panel);
      return;
    }
    if (noLayout) {
      panel.appendChild(el("div", { class: "safety-score-placeholder" }, ["Choose a base structure layout in " + partName(1) + " to see the Frog Safety score."]));
      root.appendChild(panel);
      return;
    }
    // What it's measured against (see scoringBody).
    panel.appendChild(el("div", { class: "safety-score-placeholder" }, [byBody
      ? "Scored against " + bodyName + "'s rules (" + partName(LOGBOOK_PHASE) + "): FIA's design guidelines show in orange but cost no points."
      : "Scored against FIA Article 253's design guidelines" + (bodyName !== "FIA" ? " and " + bodyName + "'s tubing sizes" : "") + "."]));
    // What the score is (and isn't).
    panel.appendChild(el("div", { class: "safety-score-disclaimer" }, [
      "Disclaimer: the Frog Safety score is only an informative score, based on the requirements of the selected ruleset. It isn't a tech inspection, a certification or a guarantee of safety: the sanctioning body's scrutineers have the final say."]));
    if (violations) {
      panel.appendChild(el("div", { class: "safety-score-violation" }, [
        (byBody ? "This cage has a violation of " + bodyName + "'s rules or of construction minimums" : VIOLATION_WARNING) + " (" + violations + " violation" + (violations === 1 ? "" : "s") + " below).",
      ]));
    }
    // The vehicle's drive configuration and occupants drive several ratings
    // (driver side, codriver requirements) -- shown here as a link back to
    // the fields, so they're easy to change.
    const driveText = { lhd: "Left-hand drive", rhd: "Right-hand drive" }[driveSide] || "Not set";
    const occupantsText = { no: "Driver only", yes: "Driver + Codriver" }[hasCodriverAnswer()] || "Not set";
    const changeTitle = "Change in " + partName(CFG.logbook ? LOGBOOK_PHASE : VEHICLE_PHASE);
    const vehicleLine = (text) => el("div", { class: "safety-score-placeholder" }, [
      el("button", { type: "button", class: "safety-score-vehicle-link", title: changeTitle, onclick: jumpToVehicleOccupants }, [text]),
    ]);
    panel.appendChild(vehicleLine("Drive configuration: " + driveText));
    panel.appendChild(vehicleLine("Occupants: " + occupantsText));
    if (driverSide) panel.appendChild(el("div", { class: "safety-score-placeholder" }, ["Driver side protection is based on the drive configuration"]));

    // What's still unanswered, per part -- each links to that part's first
    // missing item. The score stays provisional until this is empty.
    if (missing.length) {
      panel.appendChild(el("div", { class: "safety-score-missing" }, [
        el("div", { class: "safety-score-missing-title" }, ["Missing information"]),
        el("ul", {}, missing.map(({ phase, items }) => el("li", {}, [
          el("button", { type: "button", class: "safety-score-vehicle-link", title: "Go to the first missing item", onclick: () => jumpToElementSection(items[0].id) }, [
            PHASE_LABELS[phase] + ": " + items.length + " item" + (items.length === 1 ? "" : "s") + " missing",
          ]),
        ]))),
      ]));
    }

    const list = el("div", { class: "safety-tier-list" });
    rows.forEach((row) => {
      list.appendChild(
        el("button", { type: "button", class: "safety-tier-row tier-" + row.tier, title: "Go to this item", onclick: () => jumpToSafetyTarget(row.target) }, [
          el("span", { class: "safety-tier-dot" }),
          el("span", { class: "safety-tier-label" }, [row.label]),
          el("span", { class: "safety-tier-value" }, [row.valueText]),
          el("span", { class: "safety-tier-points" }, [(row.points > 0 ? "+" : "") + row.points + " pt" + (Math.abs(row.points) === 1 ? "" : "s")]),
        ])
      );
      // Why that design is risky (photos, video, the Frog Racing page) --
      // the same explanation as where it was picked.
      const explained = row.tier !== "green" ? unsafeExplanationForScoreRow(row) : null;
      if (explained) list.appendChild(el("div", { class: "safety-tier-explain" }, [renderUnsafeExplanation(explained)]));
    });

    panel.appendChild(list);
    if (ratedRows) {
      panel.appendChild(
        el("div", { class: "safety-score-total" }, [
          "Total: " + (totalPoints > 0 ? "+" : "") + totalPoints + " points across " + ratedRows + " rated item" + (ratedRows === 1 ? "" : "s"),
        ])
      );
    }
    root.appendChild(panel);
  }

  // An issue's rule reference in brackets -- nothing when it has none.
  function refSuffix(f) { return f.reference ? " (" + f.reference + ")" : ""; }
  // A "Failing"/"Needs verification"/"Advisory" row from renderResults --
  // clickable straight to that item's own section (jumpToElementSection)
  // when it resolves to a real one. f is either a real path.elements entry
  // (its own .id) or a tubing sub-spec's pseudoEl (elementId points at its
  // parent element instead -- see computeResults), so either works here.
  function issueListItem(f, text) {
    const elmId = f.id || f.elementId;
    if (!elmId) return el("li", {}, [text]);
    return el("li", { class: "issue-list-link", onclick: () => jumpToElementSection(elmId) }, [text]);
  }
  // What Part 6 checks against: a full-checklist sanctioning body's own
  // verdict (computeResults), a PassTech body's rollover rule, or nothing.
  function complianceSummary(path) {
    const rules = RULES[state.vehicle.org];
    if (isExistingLogbook() && rules && !rules.agnostic) {
      return { kind: "existing", verdict: { level: "neutral", label: "Existing logbook -- already issued, not checked against the rules" }, summary: state.paperLogbookPhotos.length + " paper page photo" + (state.paperLogbookPhotos.length === 1 ? "" : "s") };
    }
    if (rules && rules.passTech) {
      const { checks } = evaluatePassTechRollover(rules.passTech);
      const verdict = passTechVerdict(rules.passTech, checks);
      const checked = checks.filter((c) => c.status !== "manual");
      // An HPDE rule with nothing the checklist can tell: no 0 / 0.
      if (!checked.length) return { kind: "passtech", verdict, nothingChecked: true, summary: "nothing to check automatically" };
      return { kind: "passtech", verdict, summary: checked.filter((c) => c.status === "pass").length + " / " + checked.length + " checked items met" };
    }
    if (rules && rules.docOnly) {
      return { kind: "doc", verdict: { level: "neutral", label: rules.orgFullName + " -- documentation only" }, summary: "No automatic compliance check yet" };
    }
    if (!rules || rules.agnostic) {
      return { kind: "none", verdict: { level: "neutral", label: "No sanctioning body selected" }, summary: "Pick one to check the cage against its rules" };
    }
    const results = computeResults(compliancePath(path));
    return { kind: "rules", results, verdict: results.verdict,
      summary: results.requiredSatisfied + " / " + results.requiredTotal + " required items (" + results.scorePct + "%)" };
  }
  // side: in the right column of a wide screen (renderSidePart) -- always
  // expanded there.
  function renderResults(root, path, opts) {
    const side = !!(opts && opts.side);
    const compliance = complianceSummary(path);

    if (!state.resultsExpanded && !side) {
      const collapsed = el("div", { class: "panel results-panel results-panel-collapsed", id: "compliance-panel" }, [
        el("h2", {}, [PHASE_LABELS[LOGBOOK_PHASE]]),
        el("div", { class: "verdict compact " + compliance.verdict.level }, [compliance.verdict.label]),
        el("div", { class: "results-summary" }, [compliance.summary]),
        el(
          "button",
          { class: "btn secondary", onclick: () => { state.resultsExpanded = true; render(); } },
          ["Show details ▾"]
        ),
      ]);
      root.appendChild(collapsed);
      return;
    }

    const panel = el("div", { class: "panel results-panel", id: "compliance-panel" });

    panel.appendChild(
      el("div", { class: "results-header" }, [
        el("h2", {}, [PHASE_LABELS[LOGBOOK_PHASE]]),
        side ? null : el(
          "button",
          { class: "btn secondary", onclick: () => { state.resultsExpanded = false; render(); } },
          ["Hide details ▴"]
        ),
      ])
    );
    if (CFG.logbook) {
      // The logbook's own page: the vehicle first (what the Vehicle
      // description panel shows in the rollcage app), then its sanctioning
      // body and compliance, then the logbook paperwork and its events.
      panel.appendChild(el("div", { class: "category-heading" }, ["Vehicle"]));
      appendVehicleFields(panel);
      panel.appendChild(el("div", { class: "category-heading" }, ["Sanctioning body"]));
    }
    panel.appendChild(renderSanctioningBodyField());
    if (compliance.kind === "existing") {
      panel.appendChild(el("div", { class: "verdict neutral" }, [compliance.verdict.label]));
      panel.appendChild(el("div", { class: "element-desc" }, [
        "Its cage was accepted when the logbook was issued. Record the car and its cage as they are, add photos of the paper logbook's pages below, and its past events -- they're all uploaded with it when it's issued.",
      ]));
    } else if (compliance.kind === "doc") {
      panel.appendChild(el("div", { class: "verdict neutral" }, [compliance.verdict.label]));
      panel.appendChild(el("div", { class: "element-desc" }, [RULES[state.vehicle.org].docNote || ""]));
    } else if (compliance.kind === "none") {
      panel.appendChild(el("div", { class: "element-desc" }, [
        "No sanctioning body is selected, so the checklist isn't judged against any rulebook -- cards only show what's answered, and the Frog Safety score rates the design itself. Pick a sanctioning body above to check the cage against its rules.",
      ]));
    } else if (compliance.kind === "passtech") {
      renderPassTechCompliance(panel, RULES[state.vehicle.org].passTech);
    } else {
      const gf = grandfatheredPath();
      if (gf) {
        panel.appendChild(el("div", { class: "element-desc" }, [gf.note || ""]));
        panel.appendChild(el("div", { class: "category-heading" }, [gf.label + " requirements"]));
        gf.elements.filter(elementVisible).forEach((elm) => panel.appendChild(renderElementCard(elm)));
        // The verdict below reflects any answer just given above.
        compliance.results = computeResults(gf);
      }
      renderRulebookVerdict(panel, compliance.results);
      // Whether the cage is FIA/ASN homologated decides the verdict itself
      // (a homologated cage is exempt from the rest of the checklist).
      if (!CFG.logbook) appendHomologationRouteField(panel);
    }

    if (CFG.logbook) {
      panel.appendChild(el("div", { class: "category-heading" }, ["Logbook details"]));
      appendLogbookFields(panel);
      // Its log is a part of its own (LOG_PHASE).
      if (logShown()) panel.appendChild(el("div", { class: "element-desc" }, [
        "Events, repairs and cage updates are recorded in ",
        el("button", { type: "button", class: "derived-source-link", onclick: () => window.RollcageApp.showPart("events") }, [PHASE_LABELS[LOG_PHASE]]), ".",
      ]));
    }

    root.appendChild(panel);
  }

  // A full-checklist sanctioning body's verdict, score and issue lists.
  function renderRulebookVerdict(panel, results) {
    panel.appendChild(el("div", { class: "verdict " + results.verdict.level }, [results.verdict.label]));
    panel.appendChild(el("div", {}, [results.verdict.detail]));

    panel.appendChild(
      el("div", { class: "score-bar-outer" }, [
        el("div", { class: "score-bar-inner", style: "width:" + results.scorePct + "%" }),
      ])
    );
    panel.appendChild(el("div", {}, [results.requiredSatisfied + " / " + results.requiredTotal + " required items satisfied (" + results.scorePct + "%)"]));

    if (results.verdict.exempt) return;
    // The item lists, alike: each folds open with its count, its items in its color.
    const group = (cls, title, items, text) => {
      if (!items.length) return;
      panel.appendChild(el("details", { class: "result-group " + cls, open: "" }, [
        el("summary", {}, [title + " (" + items.length + ")"]),
        el("ul", { class: "issue-list" }, items.map((f) => issueListItem(f, text(f)))),
      ]));
    };
    group("result-fail", "Failing required items", results.failures, (f) => {
      // A dated rule's own reason (e.g. 253-8 for a car from 2007 on).
      const d = f.id && f.byDate ? dateRuleResult(f, getAnswer(f.id).value) : null;
      const msg = d && d.status === "fail" ? d.note : f.hardFailMessage || "";
      // (A note citing its own reference doesn't repeat it; no message, no dash.)
      return f.name + (f.reference && msg.indexOf(f.reference) !== -1 ? "" : refSuffix(f)) + (msg ? " — " + msg : "");
    });
    group("result-warn", "Needs verification", results.unresolved, (f) => {
      const dw = f.id && f.byDate ? dateRuleResult(f, getAnswer(f.id).value) : null;
      const why = (f.id && tubingVerifyReason(f, getAnswer(f.id))) || f.verifyNote || (dw && dw.status === "warn" ? dw.note : null);
      return f.name + refSuffix(f) + (why ? " — " + why : "");
    });
    group("result-advisory", "Advisory (recommended, not required)", results.advisories, (f) => f.name + refSuffix(f));
    group("result-pass", "Satisfied required items", results.satisfied, (f) => f.name + refSuffix(f));
  }

  // ---- Live 3D cage view wiring -------------------------------------------
  // Maps checklist answers to STL part files + category colors for
  // window.CageView (cage_view.js). Only items that correspond to real
  // geometry in the one modeled car light anything up; everything else
  // (tubing spec, weld quality, padding, gussets, ...) has no 3D part and is
  // simply left out of this table.
  const CAGE_COLOR = {
    main: "#e0483e", side: "#d4a017", member: "#3b6fd6", backstay: "#2f9e57", foot: "#9b3fd1",
    roofBar: "#ff7f0e", backstayDiag: "#17becf", mainDiag: "#e377c2", doorBar: "#bcbd22",
    aPillar: "#ffdd00", sill: "#8c564b", harnessBar: "#c9a227",
    rearLateral: "#4dd0e1", rearTransversal: "#ff5252", dashBar: "#7986cb", oemDashBar: "#9aa4b8", transverseBars: "#ffd54f",
    rearLowerX: "#b565d8", antiIntrusion: "#ff9e4a", templeBar: "#5ec9a3", windshieldReinforcement: "#ef6ba0", frontPillarBar: "#8fd14f",
    lowerMainHoopBar: "#8ecae6",
    // Bright, unmistakably-different-from-anything-else highlight -- used
    // both for a checked (not yet applied) AI suggestion and for a part
    // currently tagged in a picture's "Edit rollcage elements" mode. See
    // computeCageColors' two overlay blocks below.
    aiPreview: "#39ff14",
    // A picture's tags in "Edit rollcage elements": the ones entered by hand
    // in aiPreview's green, the AI's in magenta, paler the less confident
    // it was (see pictureTagColor).
    pictureAiHigh: "#d946ef", pictureAiMedium: "#eb9cf5", pictureAiLow: "#f8d9fc",
    damage: "#ff2d2d", // an event's damaged parts (logbook app)
    // Driver/Codriver mannequins -- seat shell and body render dim/ghosted
    // (not a compliance item themselves, and shouldn't visually compete
    // with actual cage tubes), while whatever they're holding (steering
    // wheel / book) gets a bright highlight so it reads as the thing that
    // has to swap sides for a right-hand-drive car.
    occupantGhost: "#555a60",
    occupantProp: "#39c463",
    // Taco and single-plate gussets reuse the same modeled geometry (per the
    // source model), distinguished only by color until a distinct
    // single-plate mesh exists -- deliberately a warm/cool complementary
    // pair (not 2 shades of the same hue) so they read apart at a glance.
    gussetTaco: "#f97316", gussetSinglePlate: "#2563eb",
    tubingPrimary: "#3b82f6", tubingSecondary: "#f59e0b", tubingUnclassified: "#9ca3af",
    // Part 3's Weld view / Bar junctions view (see applyPart3View()) --
    // green/red match the same pass/fail meaning as the checklist's own
    // Compliant/Not-compliant styling, not a structural category color.
    statusPass: "#2ecc71", statusFail: "#e74c3c",
  };
  // Ties the Tube classification table's Primary/Secondary buttons to the
  // exact same colors the Part 2 3D view paints those bars -- so the
  // checklist itself becomes the color legend, not just the section nav.
  const RADIO_OPTION_COLOR = {
    primary: CAGE_COLOR.tubingPrimary, secondary: CAGE_COLOR.tubingSecondary,
    taco: CAGE_COLOR.gussetTaco, single_plate: CAGE_COLOR.gussetSinglePlate,
  };
  const FEET_FILES = [
    "Foot front left.stl", "Foot front right.stl",
    "Foot main rollbar left.stl", "Foot main rollbar right.stl",
    "Foot rear left.stl", "Foot rear right.stl",
  ];
  // Mirrors cage_view.js's own FOOT_LOCATIONS/footCubeFile() -- each foot's
  // row in the "Mounting feet design" table (rules-data.js) drives which of
  // its two candidate meshes (the real flat-plate STL, or the procedural
  // cube standing in for 253-54 until real geometry exists) actually shows.
  const FOOT_LOCATIONS = [
    { row: "front_left", plateFile: "Foot front left.stl" },
    { row: "front_right", plateFile: "Foot front right.stl" },
    { row: "main_hoop_left", plateFile: "Foot main rollbar left.stl" },
    { row: "main_hoop_right", plateFile: "Foot main rollbar right.stl" },
    { row: "backstay_left", plateFile: "Foot rear left.stl" },
    { row: "backstay_right", plateFile: "Foot rear right.stl" },
  ];
  function footCubeFile(row) { return "Foot cube " + row + ".virtual"; }
  function doublePlaneFile(row) { return "Foot double-plane " + row + ".virtual"; }
  function rockerBaseFile(row) { return "Foot rocker base " + row + ".virtual"; }
  function rockerFoldFile(row) { return "Foot rocker fold " + row + ".virtual"; }
  // Mirrors cage_view.js's own GUSSET_LOCATIONS -- each row in the "Gusset
  // design" table (rules-data.js) drives whether its matching gusset mesh
  // shows at all (both Taco and Single plate reuse the same modeled
  // geometry for now, per the source model -- see gussetDesignColor()).
  const GUSSET_LOCATIONS = [
    { row: "main_hoop_diag_left", file: "253-7 gusset left.stl" },
    { row: "main_hoop_diag_right", file: "253-7 gusset right.stl" },
    { row: "main_hoop_diag_upper", file: "253-7 gusset upper.stl" },
    { row: "main_hoop_diag_lower", file: "253-7 gusset lower.stl" },
    { row: "roof_left", file: "Roof bars gusset left.stl" },
    { row: "roof_right", file: "Roof bars gusset right.stl" },
    { row: "roof_front", file: "Roof bars gusset front.stl" },
    { row: "roof_rear", file: "Roof bars gusset rear.stl" },
    { row: "backstay_diag_left", file: "Rear backstay gusset left.stl" },
    { row: "backstay_diag_right", file: "Rear backstay gusset right.stl" },
    { row: "backstay_diag_upper", file: "Rear backstay gusset upper.stl" },
    { row: "backstay_diag_lower", file: "Rear backstay gusset lower.stl" },
    // 253-19's rear lower X (drawn by cage_view.js, no STL of its own).
    ...["left", "right", "front", "rear"].map((pos) => ({ row: "rear_lower_x_" + pos, file: "253-19 gusset " + pos + ".stl" })),
    { row: "door_front_left", file: "Door bar gusset front left.stl" },
    { row: "door_front_right", file: "Door bar gusset front right.stl" },
    { row: "door_rear_left", file: "Door bar gusset rear left.stl" },
    { row: "door_rear_right", file: "Door bar gusset rear right.stl" },
    // 253-9's 2 bend bars: one gusset between them, its part depending on
    // the bends per bar and its edges (see gussetLocationActive).
    ...["left", "right"].flatMap((side) => ["1", "2"].flatMap((bends) => ["bend_straight", "bend_curved"].map((design) => ({
      row: "door_bend_" + side, bends, design,
      file: "Door bar gusset 253-9 " + (bends === "2" ? "2 bends" : "1 bend") + " " + (design === "bend_curved" ? "curved" : "straight") + " " + side + ".stl",
    })))),
    // Built by cage_view.js from the front plate (no STL of their own).
    { row: "door_upper_left", file: "Door bar gusset upper left.virtual" },
    { row: "door_upper_right", file: "Door bar gusset upper right.virtual" },
    { row: "door_lower_left", file: "Door bar gusset lower left.virtual" },
    { row: "door_lower_right", file: "Door bar gusset lower right.virtual" },
    { row: "a_pillar_left", file: "A-pillar gusset left.stl" },
    { row: "a_pillar_right", file: "A-pillar gusset right.stl" },
    { row: "b_pillar_left", file: "B-pillar gusset left.stl" },
    { row: "b_pillar_right", file: "B-pillar gusset right.stl" },
    { row: "a_pillar_side_left", file: "253-15 side gusset left.stl" },
    { row: "a_pillar_side_right", file: "253-15 side gusset right.stl" },
    { row: "a_pillar_2pc_left_upper_front", file: "253-15 gusset left upper front.stl" },
    { row: "a_pillar_2pc_left_upper_rear", file: "253-15 gusset left upper rear.stl" },
    { row: "a_pillar_2pc_left_lower_front", file: "253-15 gusset left lower front.stl" },
    { row: "a_pillar_2pc_left_lower_rear", file: "253-15 gusset left lower rear.stl" },
    { row: "a_pillar_2pc_right_upper_front", file: "253-15 gusset right upper front.stl" },
    { row: "a_pillar_2pc_right_upper_rear", file: "253-15 gusset right upper rear.stl" },
    { row: "a_pillar_2pc_right_lower_front", file: "253-15 gusset right lower front.stl" },
    { row: "a_pillar_2pc_right_lower_rear", file: "253-15 gusset right lower rear.stl" },
    // 253-15's optional top gusset (drawn by cage_view.js).
    { row: "a_pillar_top_left", file: "253-15 gusset top left.stl" },
    { row: "a_pillar_top_right", file: "253-15 gusset top right.stl" },
    // 253-14's optional gussets at each V bar's front end.
    ...["left", "right"].flatMap((side) => ["transverse", "lateral"].map((to) => ({ row: "roof_14_" + to + "_" + side, file: "253-14 gusset " + to + " " + side + ".stl" }))),
  ];
  // Roof corner gussets -- see roof_corner_gussets in rules-data.js. Kept
  // separate from GUSSET_LOCATIONS/gusset_design since these are independent
  // presence toggles, not rows in the shared required-gusset design table.
  const ROOF_CORNER_GUSSET_LOCATIONS = [
    { row: "front_left", file: "Roof corner gusset front left.stl" },
    { row: "front_right", file: "Roof corner gusset front right.stl" },
    { row: "rear_left", file: "Roof corner gusset rear left.stl" },
    { row: "rear_right", file: "Roof corner gusset rear right.stl" },
  ];
  // Reverse lookups for double-click (see handleCagePartDoubleClick) -- a
  // gusset file always belongs to exactly one row, so this is unambiguous
  // the same way the simple bar toggles are.
  const GUSSET_FILE_TO_ROW = new Map(GUSSET_LOCATIONS.map((l) => [l.file, l.row]));
  // A gusset location that's one of several parts for its row (the bend
  // bars' gusset): only the one matching the bends per bar and the edges
  // picked (straight while not picked yet) is the row's part.
  function gussetLocationActive(l) {
    if (!l.design) return true;
    const side = /left$/.test(l.row) ? "left" : "right";
    const bends = door9Bends(getAnswer("door_bars_" + side).value);
    const design = getAnswer("gusset_design__" + l.row + "__design").value || "bend_straight";
    return l.bends === bends && l.design === design;
  }
  const activeGussetLocations = () => GUSSET_LOCATIONS.filter(gussetLocationActive);
  // 253-9's 2 bend bars, per side: the upper and lower bar, bent once or twice.
  function door9BentFiles(side, bends) {
    const cap = side === "left" ? "Left" : "Right";
    const tag = (bends || door9Bends(getAnswer("door_bars_" + side).value)) === "2" ? "2 bends" : "1 bend";
    return [cap + " door bar upper 253-9 " + tag + ".stl", cap + " door bar lower 253-9 " + tag + ".stl"];
  }
  const ALL_DOOR_9BENT_FILES = ["left", "right"].flatMap((side) => door9BentFiles(side, "1").concat(door9BentFiles(side, "2")));
  // (how one's built: "taco", else a single plate)
  function roofCornerDesign(row) { return getAnswer("roof_corner_gussets__" + row + "__design").value === "taco" ? "taco" : "single_plate"; }
  const ROOF_CORNER_GUSSET_FILE_TO_ROW = new Map(ROOF_CORNER_GUSSET_LOCATIONS.map((l) => [l.file, l.row]));
  // Verified against each file's own geometry (top/bottom Y at Z=99.89/Z=0,
  // cross-checked against "Foot main rollbar left/right.stl": low Y = left,
  // high Y = right in this model): diagonal 1 runs top-right to
  // bottom-left, diagonal 2 runs top-left to bottom-right.
  const MAIN_DIAG_TOP_RIGHT_FILE = "Main diagonal  1-  253-7.stl";
  const MAIN_DIAG_TOP_LEFT_FILE = "Main diagonal  2-  253-7.stl";
  const MAIN_DIAG_FILES = [MAIN_DIAG_TOP_RIGHT_FILE, MAIN_DIAG_TOP_LEFT_FILE];
  const BACKSTAY_DIAG_FILES = ["Rear diagonal 1.stl", "Rear diagonal 2.stl"];
  const DOOR_BAR_FILES = [
    "Left door bar 1-  253-9.stl", "Left door bar 2-  253-9.stl",
    "Right door bar 1-  253-9.stl", "Right door bar 2-  253-9.stl",
  ];
  const NASCAR_VERTICAL_FILES = ["Nascar left 1.stl", "Nascar left 2.stl", "Nascar right 1.stl", "Nascar right 2.stl"];
  const APILLAR_FILES = ["253-15 Left.stl", "253-15 Right.stl"];
  // The 2-bar build of 253-15 (where it's split to meet the door bar) --
  // real tube geometry extracted from the same 3mf, swapped in for
  // APILLAR_FILES instead of overlaid alongside it.
  const APILLAR_2PIECE_FILES = ["253-15 left lower.stl", "253-15 left upper.stl", "253-15 right lower.stl", "253-15 right upper.stl"];
  const APILLAR_2PC_GUSSET_FILES = [
    "253-15 gusset left upper front.stl", "253-15 gusset left upper rear.stl",
    "253-15 gusset left lower front.stl", "253-15 gusset left lower rear.stl",
    "253-15 gusset right upper front.stl", "253-15 gusset right upper rear.stl",
    "253-15 gusset right lower front.stl", "253-15 gusset right lower rear.stl",
  ];
  const APILLAR_SIDE_GUSSET_FILES = ["253-15 side gusset left.stl", "253-15 side gusset right.stl"];
  // Which side a 253-15 part is on, and that side's build (rules-data.js:
  // one side can be 2 bars, the other 1 continuous bar).
  const aPillarFileSide = (file) => (/left/i.test(file) ? "left" : "right");
  const aPillarSideDesign = window.A_PILLAR_SIDE_DESIGN;
  const BACKSTAY_FILES = ["Left backstay.stl", "Right backstay.stl"];
  const ROOF_BAR_FILES = ["Roof bar 1.stl", "Roof bar 2.stl"];

  // Both 253-9 variants (intersection vs. bent bars) are the same X shape
  // in the modeled car -- they only differ in fabrication, not silhouette;
  // the 2 "intersection" variants (which physical tube is continuous) are
  // the same shape too. 253-11 reuses the sill bar plus whichever 253-9
  // diagonal leg lands at the bottom in the front on each side (verified
  // via geometry: "Left door bar 2" and "Right door bar 1" are the
  // bottom-front legs). The merged "Sill bar" sub-toggle
  // (answer.extra.sill_bar) adds the sill bar on top of whichever design is
  // chosen, except 253-11 which already includes it. "nascar" reuses
  // 253-10's top rail (the only part of 253-10 with a simple flat
  // horizontal shape) plus 2 new vertical bars and the sill bar, forming
  // the ladder-style NASCAR door bar grid -- always includes the sill bar,
  // unlike the other designs where it's optional. Left and right are
  // resolved independently since the design can now differ side to side.
  function doorBarSideRule(v, answer, side) {
    const cap = side === "left" ? "Left" : "Right";
    const sillFile = cap === "Left" ? "Sill bar Left.stl" : "Sill bar Right.stl";
    const bottomFrontLegFile = side === "left" ? "Left door bar 2-  253-9.stl" : "Right door bar 1-  253-9.stl";
    let files = [];
    if (isDoor9Bent(v)) {
      files = door9BentFiles(side);
    } else if (v === "253-9-intersection-1" || v === "253-9-intersection-2") {
      files = [cap + " door bar 1-  253-9.stl", cap + " door bar 2-  253-9.stl"];
    } else if (v === "253-10") {
      files = ["Door bar 253-10 upper " + side + ".stl", "Door bar 253-10 front " + side + ".stl", "Door bar 253-10 rear " + side + ".stl"];
    } else if (v === "253-11") {
      files = [sillFile, bottomFrontLegFile];
    } else if (v === "nascar") {
      files = ["Door bar 253-10 upper " + side + ".stl", "Nascar " + side + " 1.stl", "Nascar " + side + " 2.stl", sillFile];
    } else if (v === "253-8") {
      // One horizontal bar: 253-10's top rail on its own.
      files = ["Door bar 253-10 upper " + side + ".stl"];
    } else if (v === "single-bar") {
      // Captured for identification -- reuses the same bottom-front leg as
      // 253-11 but without the sill bar that design already includes.
      files = [bottomFrontLegFile];
    }
    const extra = (answer && answer.extra) || {};
    if (extra.sill_bar === "yes" && v !== "253-11" && v !== "nascar") files = files.concat([sillFile]);
    if (!files.length) return null;
    return { files, color: CAGE_COLOR.doorBar };
  }

  // "main_structure_layout" (253-1/253-2/253-3): per your note, all three
  // base structures are literally the same physical bars in this one
  // modeled car -- they're told apart only by which role each bar is
  // labeled/colored as, not by different geometry. 253-3 is the real,
  // verified mapping (this car IS a 253-3 layout); 253-1 and 253-2 reuse it
  // as a placeholder until we tune their coloring together.
  const BASE_STRUCTURE_MAPS = {
    "253-3": {
      "Main rollbar.stl": CAGE_COLOR.main,
      "Front left lateral.stl": CAGE_COLOR.side,
      "Front right lateral.stl": CAGE_COLOR.side,
      "Transverse member.stl": CAGE_COLOR.member,
      "Left backstay.stl": CAGE_COLOR.backstay,
      "Right backstay.stl": CAGE_COLOR.backstay,
    },
    "253-1": {
      // Front left/right lateral + transverse member together form the
      // "front rollbar" hoop (two pillars + top crossbar, same relationship
      // as the main rollbar's own legs+top) -- all gold, including the
      // transverse member, which is no longer a separate blue "member" here.
      // Each front lateral's OWN mesh already reaches all the way back to
      // the main rollbar at roof height (confirmed by its geometry: past
      // roughly x=145 its z stays pinned at ~104-110, a near-level run,
      // versus the pillar below that where z spans the full 0-100 height) --
      // that reach-back run is what stands in for 253-1's required "2
      // longitudinal members" (blue), not the separate Roof bar 1/2 parts
      // (253-12 reinforcement), which stay hidden here like every other
      // config.
      "Main rollbar.stl": CAGE_COLOR.main,
      "Front left lateral.stl": { axis: "x", min: 145, max: 999, inside: CAGE_COLOR.member, outside: CAGE_COLOR.side },
      "Front right lateral.stl": { axis: "x", min: 145, max: 999, inside: CAGE_COLOR.member, outside: CAGE_COLOR.side },
      "Transverse member.stl": CAGE_COLOR.side,
      "Left backstay.stl": CAGE_COLOR.backstay,
      "Right backstay.stl": CAGE_COLOR.backstay,
    },
    "253-2": {
      // No main rollbar in this layout -- two full lateral rollbars instead.
      // The physical "main rollbar" bar becomes (a) the rear leg of each
      // full lateral (still the lateral gold, below the bend) and (b) the
      // roof crossing between them, which reads the same as a transverse
      // member (blue, above the bend) -- so it's colored in two zones
      // rather than as a single "main rollbar" bar.
      "Main rollbar.stl": { axis: "y", min: 108, max: 204, inside: CAGE_COLOR.member, outside: CAGE_COLOR.side },
      "Front left lateral.stl": CAGE_COLOR.side,
      "Front right lateral.stl": CAGE_COLOR.side,
      "Transverse member.stl": CAGE_COLOR.member,
      "Left backstay.stl": CAGE_COLOR.backstay,
      "Right backstay.stl": CAGE_COLOR.backstay,
    },
    // A halo cage: the U over the roof -- one tube, a 90 deg bend at each
    // front corner and across the windshield (cage_view.js's "Halo
    // left/right.stl", its 2 halves) -- in one color, the front pillars
    // welded onto its sides behind the bends ("Halo pillar ...") in the
    // laterals'. The laterals and the transverse bar hidden then (computeCageColors).
    halo: {
      "Main rollbar.stl": CAGE_COLOR.main,
      "Halo left.stl": CAGE_COLOR.member, "Halo right.stl": CAGE_COLOR.member,
      "Halo pillar left.stl": CAGE_COLOR.side, "Halo pillar right.stl": CAGE_COLOR.side,
      "Left backstay.stl": CAGE_COLOR.backstay,
      "Right backstay.stl": CAGE_COLOR.backstay,
    },
  };
  function baseStructureColors(value) {
    if (!value || !BASE_STRUCTURE_MAPS[value]) return null;
    // Feet are NOT colored here anymore -- they stay ghosted until each
    // foot's own design is actually answered (see FOOT_LOCATIONS /
    // mountingFeetColors() below), rather than lighting up purple the
    // moment a base structure is picked, before anything about the feet
    // themselves has been captured.
    return Object.assign({}, BASE_STRUCTURE_MAPS[value]);
  }

  // Resolves an elementId + a SPECIFIC value (+ optional extra sub-fields,
  // e.g. door_bars_left/right's sill_bar toggle) to exactly the files that
  // design uses -- shared by the AI-suggestion preview overlay and the
  // picture "Edit rollcage elements" tagging overlay below, so both
  // highlight precisely one design, never every candidate/ghost alternate
  // sharing that element's category ownership. Mirrors the same per-value
  // resolution computeCageColors' main loop already uses to color each
  // element's REAL answer, just callable with an arbitrary value (and
  // extra) instead of only the current one.
  function filesForElementValue(elementId, value, extra) {
    if (!value) return [];
    const footRow = footTagRow(elementId);
    if (footRow) {
      // The same parts computeCageColors shows for that design.
      const loc = FOOT_LOCATIONS.find((l) => l.row === footRow);
      if (!loc || value === "none") return [];
      if (value === "multiplane_box") return [footCubeFile(footRow)];
      if (value === "double_plane") return [loc.plateFile, doublePlaneFile(footRow)];
      if (value === "multiplane_rocker") return [loc.plateFile, doublePlaneFile(footRow), rockerBaseFile(footRow), rockerFoldFile(footRow)];
      return [loc.plateFile];
    }
    if (elementId.indexOf(GUSSET_TAG_PREFIX) === 0 && elementId.endsWith(GUSSET_TAG_SUFFIX)) {
      const rowId = elementId.slice(GUSSET_TAG_PREFIX.length, -GUSSET_TAG_SUFFIX.length);
      const loc = activeGussetLocations().find((l) => l.row === rowId);
      return loc ? [loc.file] : [];
    }
    if (elementId === "main_structure_layout") {
      const map = baseStructureColors(value);
      return map ? Object.keys(map) : [];
    }
    if (elementId === "a_pillar_reinforcement") {
      return ["left", "right"].reduce((files, side) => {
        const design = aPillarSideDesign(value, side);
        const pick = design === "continuous" ? APILLAR_FILES : design === "two_bars" ? APILLAR_2PIECE_FILES : [];
        return files.concat(pick.filter((f) => aPillarFileSide(f) === side));
      }, []);
    }
    const rule = ITEM_PART_RULES[elementId];
    if (!rule) return [];
    const result = rule(value, { value, extra: extra || {} });
    return result ? result.files : [];
  }

  // A 253-31's left and right parts: its tubes, or its taco gussets
  // (cage_view.js draws those -- "tri" in gusset_data.js).
  const TACO_31 = { temple: ["253-31 temple gusset left.stl", "253-31 temple gusset right.stl"], windshield: ["253-31 windshield gusset left.stl", "253-31 windshield gusset right.stl"] };
  // Its build: the card's "Built as" (rules-data.js build31Field), a tube unless picked.
  const build31 = (id) => (getAnswer(id).extra || {}).build || "tube";
  const temple31Files = () => (build31("temple_bar_present") !== "tube" ? TACO_31.temple : ["253-31 temple bar left.stl", "253-31 temple bar right.stl"]);
  const windshield31Files = () => (build31("windshield_reinforcement_present") !== "tube" ? TACO_31.windshield : ["253-31 windshield left.stl", "253-31 windshield right.stl"]);
  // The 253-31 gussets drawn: { file, row (reinforcement_31_gussets), build }.
  function gussets31() {
    const out = [];
    [["temple_bar_present", "temple"], ["windshield_reinforcement_present", "windshield"]].forEach(([id, kind]) => {
      const build = build31(id), v = getAnswer(id).value;
      if (build === "tube") return;
      ["left", "right"].forEach((side) => {
        if (v === side || v === "both") out.push({ file: TACO_31[kind][side === "left" ? 0 : 1], row: kind + "_31_" + side, build });
      });
    });
    return out;
  }
  // The dash bar card (rules-data.js DASH_BAR_OPTIONS): { dash: "oem" | "253-29" | null, x: "1" | "2" | null }.
  function dashBarParts(v) {
    v = v || "";
    const dash = v === "yes" || v.indexOf("253-29-") === 0 ? "253-29" : v === "no" || v.indexOf("oem-") === 0 ? "oem" : null;
    const m = /transverse-(\d)$/.exec(v);
    return { dash, x: m ? m[1] : null };
  }
  // Drawn by cage_view.js ("bars" in gusset_data.js). The transverse X's
  // configuration 1: the bar from the left door bars is the continuous one.
  const OEM_DASH_BAR_FILE = "OEM dash bar.stl";
  const TRANSVERSE_BAR_FILES = ["Transverse bar left.stl", "Transverse bar right.stl"];
  const continuousTransverseFile = () => TRANSVERSE_BAR_FILES[dashBarParts(getAnswer("dash_bar_present").value).x === "2" ? 1 : 0];
  const otherTransverseFile = () => TRANSVERSE_BAR_FILES.find((f) => f !== continuousTransverseFile());
  // Shared by any left/right/both/none-style element (253-31 temple bar and
  // windshield reinforcement below) whose 2 files are simply "the left
  // part" and "the right part".
  function sideFilesRule(v, leftFile, rightFile, color) {
    const files = [];
    if (v === "left" || v === "both") files.push(leftFile);
    if (v === "right" || v === "both") files.push(rightFile);
    if (!files.length) return null;
    return { files, color };
  }

  // itemId -> function(answerValue) => { files, color } | null
  //
  // Roof bars, door bars, sill bar, and backstay (rear) diagonals are
  // disabled below while 253-1/253-2/253-3 base-structure coloring is still
  // being tuned -- Roof bar 1/2 in particular get reused as 253-1's
  // "longitudinal members", which would conflict with the roof-bars item
  // separately trying to color them as 253-12 reinforcement. Re-enable once
  // the base-structure mappings are finalized.
  const ITEM_PART_RULES = {
    // 253-1/253-2/253-3 and a half rollcage each color "Main rollbar.stl"
    // themselves (see BASE_STRUCTURE_MAPS) -- this only needs to act for a
    // genuinely unidentified "Other design", where main_rollbar_present is
    // the only thing establishing this bar exists at all. Otherwise the
    // stale "yes" pre-selected automatically when picking one of those 4
    // (main_rollbar_present is hidden there now, but its answer sticks
    // around) would overwrite -- e.g. -- 253-2's own blue/yellow split
    // with a flat red, since this runs right after main_structure_layout
    // in path.elements and main_structure_layout doesn't get the last word.
    main_rollbar_present: (v) => {
      if (v !== "yes") return null;
      // Only skip when main_structure_layout already has its OWN color for
      // "Main rollbar.stl" via BASE_STRUCTURE_MAPS (253-1/253-2/253-3) --
      // "half-rollcage" and "none" (Other design) have no entry there and
      // rely entirely on this rule to color the bar (half-rollcage's option
      // pre-sets this to "yes" specifically for that, see the choice-option
      // onchange handler). A plain "truthy and not none" check here used to
      // wrongly skip half-rollcage too, leaving its main rollbar uncolored.
      const structureVal = getAnswer("main_structure_layout").value;
      if (BASE_STRUCTURE_MAPS[structureVal]) return null;
      return { files: ["Main rollbar.stl"], color: CAGE_COLOR.main };
    },
    backstays: (v) => (v === "yes" ? { files: BACKSTAY_FILES, color: CAGE_COLOR.backstay } : null),
    backstays_gf: (v) => (v === "yes" ? { files: BACKSTAY_FILES, color: CAGE_COLOR.backstay } : null),

    mounting_feet_count: (v) => (v === "yes" ? { files: FEET_FILES, color: CAGE_COLOR.foot } : null),
    mounting_feet_gf: (v) => (v === "yes" ? { files: FEET_FILES, color: CAGE_COLOR.foot } : null),

    // 253-12 (either build variant -- see roofBarFileTubeRow) uses the
    // original generic roof-bar parts; 253-14 and 253-13 (captured for
    // identification even though it's a known-deficient design) each have
    // their own dedicated geometry (extracted from "all options
    // rollcage.3mf").
    roof_bars: (v) => {
      if (v === "253-12-1" || v === "253-12-2") return { files: ROOF_BAR_FILES, color: CAGE_COLOR.roofBar };
      if (v === "253-14") return { files: ["Roof bar 253-14 left.stl", "Roof bar 253-14 right.stl"], color: CAGE_COLOR.roofBar };
      if (v === "253-13") return { files: ["Roof bar 253-13 left.stl", "Roof bar 253-13 right.stl"], color: CAGE_COLOR.roofBar };
      if (v === "single-center") return { files: ["Roof bar single center.stl"], color: CAGE_COLOR.roofBar };
      // Reuse the individual 253-12 diagonal legs (verified via geometry:
      // "Roof bar 1" runs front-left to rear-right, "Roof bar 2" runs
      // front-right to rear-left) rather than modeling a new bar.
      if (v === "single-front-left") return { files: ["Roof bar 1.stl"], color: CAGE_COLOR.roofBar };
      if (v === "single-front-right") return { files: ["Roof bar 2.stl"], color: CAGE_COLOR.roofBar };
      // "rb-4" (NASA-specific addOptions entry, see rules-data.js) had no
      // mapping at all here -- with nothing to color/highlight, a picture
      // tagged with it couldn't be shown OR removed via the 3D model.
      // Reuses the single-center bar as a stand-in (no dedicated rb-4
      // geometry exists in the source model) -- an approximation for the
      // 3D preview only, the stored answer/tag itself still says "rb-4".
      if (v === "rb-4") return { files: ["Roof bar single center.stl"], color: CAGE_COLOR.roofBar };
      return null;
    },
    roof_bars_gf: () => null,
    roof_bar_or_windshield_gusset: () => null,

    // "Rear diagonal 1/2.stl" are each a full corner-to-corner diagonal on
    // their own (verified via geometry: 1 runs top-left to bottom-right, 2
    // runs top-right to bottom-left) -- 253-20 uses just one of them,
    // 253-21 (X) uses both together.
    backstay_diagonals: (v) => {
      if (v === "253-20") return { files: ["Rear diagonal 1.stl"], color: CAGE_COLOR.backstayDiag };
      if (v === "253-20-right") return { files: ["Rear diagonal 2.stl"], color: CAGE_COLOR.backstayDiag };
      if (v === "253-21-1" || v === "253-21-2") return { files: BACKSTAY_DIAG_FILES, color: CAGE_COLOR.backstayDiag };
      if (v === "253-22") return { files: ["Rear diagonal 253-22 left.stl", "Rear diagonal 253-22 right.stl"], color: CAGE_COLOR.backstayDiag };
      return null;
    },
    diagonal_members_gf: () => null,
    diagonals_minimum: () => null,

    // All six configurations now match real geometry in the modeled car --
    // "1 horizontal bar" is physically the same bar/position as the 253-26/27
    // harness bar, so it reuses that same part.
    main_hoop_diagonals: (v) => {
      if (v === "253-7-1" || v === "253-7-2") return { files: MAIN_DIAG_FILES, color: CAGE_COLOR.mainDiag };
      if (v === "diag-left") return { files: [MAIN_DIAG_TOP_LEFT_FILE], color: CAGE_COLOR.mainDiag };
      if (v === "diag-right") return { files: [MAIN_DIAG_TOP_RIGHT_FILE], color: CAGE_COLOR.mainDiag };
      if (v === "diag-horizontal") return { files: ["253-26,27 harness bar.stl"], color: CAGE_COLOR.mainDiag };
      if (v === "diag-lower-half") return { files: ["Main rollbar lower half left.stl", "Main rollbar lower half right.stl"], color: CAGE_COLOR.mainDiag };
      if (v === "diag-v-center") return { files: ["Main rollbar V left.stl", "Main rollbar V right.stl"], color: CAGE_COLOR.mainDiag };
      return null;
    },
    main_hoop_corner_diagonals: () => null,

    door_bars_left: (v, answer) => doorBarSideRule(v, answer, "left"),
    door_bars_right: (v, answer) => doorBarSideRule(v, answer, "right"),
    door_bars_present_gf: () => null,
    door_bars_present: () => null,

    // 2 mutually exclusive designs -- see rules-data.js.
    harness_bar_present: (v) => {
      if (v === "253-26-27") return { files: ["253-26,27 harness bar.stl"], color: CAGE_COLOR.harnessBar };
      if (v === "253-28-66") return { files: ["253-28,66 rear harness bar.stl"], color: CAGE_COLOR.harnessBar };
      return null;
    },
    lower_main_hoop_bar_present: (v) => (v === "yes" ? { files: ["253-30 lower main hoop bar.stl"], color: CAGE_COLOR.lowerMainHoopBar } : null),
    // "253-17 left/right.stl" (a single bar per side) no longer exist in the
    // source model -- replaced by dedicated upper/lower parts matching this
    // item's own upper/lower/both front-junction choice.
    rear_lateral_reinforcement_present: (v) => {
      let files = [];
      if (v === "upper" || v === "both") files = files.concat(["253-17 left upper.stl", "253-17 right upper.stl"]);
      if (v === "lower" || v === "both") files = files.concat(["253-17 left lower.stl", "253-17 right lower.stl"]);
      if (!files.length) return null;
      return { files, color: CAGE_COLOR.rearLateral };
    },
    rear_transversal_present: (v) => (v === "yes" ? { files: ["253-18.stl"], color: CAGE_COLOR.rearTransversal } : null),
    // The dash bar (OEM: a square tube, the car's own; or 253-29) and/or the transverse X.
    dash_bar_present: (v) => {
      const d = dashBarParts(v), files = [], colors = {};
      if (d.dash === "253-29") { files.push("Dash bar 253-29.stl"); colors["Dash bar 253-29.stl"] = CAGE_COLOR.dashBar; }
      if (d.dash === "oem") { files.push(OEM_DASH_BAR_FILE); colors[OEM_DASH_BAR_FILE] = CAGE_COLOR.oemDashBar; }
      if (d.x) TRANSVERSE_BAR_FILES.forEach((f) => { files.push(f); colors[f] = CAGE_COLOR.transverseBars; });
      return files.length ? { files, colors, color: CAGE_COLOR.dashBar } : null;
    },
    rear_lower_x_present: (v) => (v === "253-19-1" || v === "253-19-2" ? { files: ["253-19 left.stl", "253-19 right.stl"], color: CAGE_COLOR.rearLowerX } : null),
    anti_intrusion_present: (v) =>
      v === "yes"
        ? { files: ["253-25 upper left.stl", "253-25 upper right.stl", "253-25 lower left.stl", "253-25 lower right.stl"], color: CAGE_COLOR.antiIntrusion }
        : null,
    // Left/right/both/none (not a plain yes/no) -- see rules-data.js. Built
    // as a tube or as a gusset (taco or single plate, the card's "Built as"):
    // the gusset is drawn in the tube's place, in the same color.
    temple_bar_present: (v) => sideFilesRule(v, ...temple31Files(), CAGE_COLOR.templeBar),
    windshield_reinforcement_present: (v) => sideFilesRule(v, ...windshield31Files(), CAGE_COLOR.windshieldReinforcement),
    // 253-33 (drawn by cage_view.js: from each front lateral's bend to 253-15) -- only with a 253-15.
    front_pillar_reinforcement_present: (v) => (getAnswer("a_pillar_reinforcement").value === "none" ? null : sideFilesRule(v, "253-33 left.stl", "253-33 right.stl", CAGE_COLOR.frontPillarBar)),

    // a_pillar_reinforcement itself is handled separately, below the main
    // per-element loop -- continuous vs 2-bar are mutually exclusive
    // alternate geometries (like the gusset design swap), not an
    // independently-claimable part, and it needs to default to previewing
    // the continuous build before anything is answered.
    a_pillar_reinforcement_grandfathered: (v) => (v === "yes" ? { files: APILLAR_FILES, color: CAGE_COLOR.aPillar } : null),
    windscreen_support_each_side: (v) => (v === "yes" ? { files: APILLAR_FILES, color: CAGE_COLOR.aPillar } : null),

    sill_bar: () => null,
    sill_and_extra_door_bar: () => null,
    sill_bar_note: () => null,
  };

  // Ghost (unconfirmed) bars don't get a real owner from the pass in
  // computeCageColors() below -- nothing claims files for a value that
  // hasn't been picked yet, or for an option that isn't the one currently
  // picked. But a ghost bar should still be clickable to jump to whichever
  // section would eventually confirm it, so this probes an ITEM_PART_RULES
  // entry with every value it could ever take (every option for a
  // "choice" element, "yes" for a boolean one) and unions the files that
  // come back, regardless of what's actually answered right now.
  function possibleFilesForElement(elm, rule) {
    const files = new Set();
    const tryValue = (v, extra) => {
      const result = rule(v, { value: v, extra: extra || {} });
      if (result && result.files) result.files.forEach((f) => files.add(f));
    };
    if (elm.evaluationType === "choice" && elm.options) {
      elm.options.forEach((opt) => {
        tryValue(opt.id, {});
        tryValue(opt.id, { sill_bar: "yes" });
      });
    } else {
      tryValue("yes", {});
    }
    return [...files];
  }

  // a_pillar_reinforcement's alternate-geometry files (continuous tube vs
  // 2-bar tube+gussets vs side gusset) used to default here to fully hidden
  // -- now handled by the dedicated block below computeCageColors()'s main
  // loop instead, which defaults to previewing the continuous build ghosted
  // rather than hiding everything until answered.
  const HIDDEN_WHILE_TUNING_FILES = [];

  // Driver/codriver mannequin meshes -- shared with applyPart3View() below,
  // which needs to tell them apart from cage-structure bars so it can keep
  // showing them for context while still hiding untracked structure.
  const DRIVER_FILES = ["Driver.stl", "Driver wheel.stl"];
  const CODRIVER_FILES = ["Codriver.stl", "Codriver book.stl"];

  // Maps each STL file to the row id it represents in the "Tube
  // classification" table (tubing_bar_classification), for the Part 2
  // (Tubing sizes & materials) 3D view: every file present in the normal
  // colors map gets recolored by its row's primary/secondary answer instead
  // of its usual structural color, and every file with no row here (mounting
  // feet -- not a tube) or with no row answer yet is hidden/neutral. Rows are
  // split left/right wherever the underlying part naturally comes as a pair,
  // so the inspector has to check both sides rather than one answer silently
  // covering a bar it was never actually looked at. A file maps to exactly
  // one row regardless of which design variant produced it, since each STL
  // is one physical tube -- except the 2 harness bar files (resolved
  // dynamically in harnessBarTubeRow(), since "253-26,27 harness bar.stl"
  // is also reused by main_hoop_diagonals' "1 horizontal bar" option).
  const FILE_TO_TUBE_ROW = {
    "Main rollbar.stl": "main_rollbar",
    "Front left lateral.stl": "front_laterals_left", "Front right lateral.stl": "front_laterals_right",
    // (a halo cage's: its sides and front pillars, cut from the laterals)
    "Halo left.stl": "front_laterals_left", "Halo right.stl": "front_laterals_right",
    "Halo pillar left.stl": "front_laterals_left", "Halo pillar right.stl": "front_laterals_right",
    "Transverse member.stl": "transverse_member",
    "Left backstay.stl": "backstays_left", "Right backstay.stl": "backstays_right",
    // "Main diagonal 1" is the TOP-RIGHT-originating leg (used alone for the
    // "diag-right" single-diagonal option), "Main diagonal 2" TOP-LEFT (used
    // alone for "diag-left") -- see MAIN_DIAG_TOP_RIGHT/LEFT_FILE above.
    // "Main diagonal 1/2-253-7.stl" and "Rear diagonal 1/2.stl" are
    // deliberately NOT listed here -- 253-7-1/-2 and 253-21-1/-2 relabel
    // them as continuous/other, so they're resolved dynamically in
    // mainDiagFileTubeRow()/backstayDiagFileTubeRow() instead.
    "Main rollbar lower half left.stl": "main_diagonals_left", "Main rollbar lower half right.stl": "main_diagonals_right",
    "Main rollbar V left.stl": "main_diagonals_left", "Main rollbar V right.stl": "main_diagonals_right",
    "Rear diagonal 253-22 left.stl": "backstay_diagonals_left", "Rear diagonal 253-22 right.stl": "backstay_diagonals_right",
    // "Roof bar 1/2.stl", "Roof bar 253-1x left/right.stl", and "Roof bar
    // single center.stl" are deliberately NOT listed here -- roof_bars'
    // rows/mapping vary by which roof design is selected (253-12 splits
    // "Roof bar 2" into front/rear half-tubes), so they're resolved
    // dynamically in roofBarFileTubeRow() instead.
    // "Left/Right door bar 1/2-253-9.stl" and "Door bar 253-10 upper
    // left/right.stl" are deliberately NOT listed here -- they're shared
    // across 253-9-bent/253-9-intersection/253-11/nascar, each of which
    // classifies them under different rows, so they're resolved dynamically
    // in doorBarFileTubeRow() instead.
    "Door bar 253-10 front left.stl": "d10_left_front", "Door bar 253-10 front right.stl": "d10_right_front",
    "Door bar 253-10 rear left.stl": "d10_left_rear", "Door bar 253-10 rear right.stl": "d10_right_rear",
    "Sill bar Left.stl": "sill_bar_left", "Sill bar Right.stl": "sill_bar_right",
    "253-15 Left.stl": "a_pillar_left", "253-15 Right.stl": "a_pillar_right",
    "253-15 left lower.stl": "a_pillar_left", "253-15 left upper.stl": "a_pillar_left",
    "253-15 right lower.stl": "a_pillar_right", "253-15 right upper.stl": "a_pillar_right",
    "253-17 left upper.stl": "rear_lateral_left", "253-17 right upper.stl": "rear_lateral_right",
    "253-17 left lower.stl": "rear_lateral_left", "253-17 right lower.stl": "rear_lateral_right",
    "253-18.stl": "rear_transversal",
    // "253-19 left/right.stl" are deliberately NOT listed here -- 253-19-1/
    // -2 relabel them as continuous/other, resolved dynamically in
    // rearLowerXFileTubeRow() instead.
    "253-25 upper left.stl": "anti_intrusion_left_upper", "253-25 lower left.stl": "anti_intrusion_left_lower",
    "253-25 upper right.stl": "anti_intrusion_right_upper", "253-25 lower right.stl": "anti_intrusion_right_lower",
    "Dash bar 253-29.stl": "dash_bar",
    "253-30 lower main hoop bar.stl": "lower_main_hoop_bar",
    "253-31 temple bar left.stl": "temple_bar_left", "253-31 temple bar right.stl": "temple_bar_right",
    "253-33 left.stl": "front_pillar_reinforcement_left", "253-33 right.stl": "front_pillar_reinforcement_right",
    "253-31 windshield left.stl": "windshield_reinforcement_left", "253-31 windshield right.stl": "windshield_reinforcement_right",
  };
  function harnessBarTubeRow() {
    if (getAnswer("main_hoop_diagonals").value === "diag-horizontal") return "main_diagonals_left";
    const v = getAnswer("harness_bar_present").value;
    if (v && v !== "none") return "harness_bar";
    return null;
  }
  // Main rollbar diagonal (253-7), backstay diagonal (253-21), and rear
  // lower X (253-19) each have 2 already-separate, complete mesh files
  // forming their X -- unlike the door/roof bars, nothing here needs a
  // band-split, just knowing which file the "-1"/"-2" design pick made
  // continuous vs. the other (cut) one.
  function continuousMainDiagFile() {
    return getAnswer("main_hoop_diagonals").value === "253-7-2" ? MAIN_DIAG_TOP_LEFT_FILE : MAIN_DIAG_TOP_RIGHT_FILE;
  }
  function mainDiagFileTubeRow(file) {
    const v = getAnswer("main_hoop_diagonals").value;
    if (v === "253-7-1" || v === "253-7-2") return file === continuousMainDiagFile() ? "main_diagonal_continuous" : "main_diagonal_other";
    return file === MAIN_DIAG_TOP_RIGHT_FILE ? "main_diagonals_right" : "main_diagonals_left";
  }
  function continuousBackstayDiagFile() {
    return getAnswer("backstay_diagonals").value === "253-21-2" ? "Rear diagonal 2.stl" : "Rear diagonal 1.stl";
  }
  function otherBackstayDiagFile() {
    return continuousBackstayDiagFile() === "Rear diagonal 1.stl" ? "Rear diagonal 2.stl" : "Rear diagonal 1.stl";
  }
  function backstayDiagFileTubeRow(file) {
    const v = getAnswer("backstay_diagonals").value;
    if (v === "253-21-1" || v === "253-21-2") return file === continuousBackstayDiagFile() ? "backstay_diag_continuous" : "backstay_diag_other";
    return file === "Rear diagonal 1.stl" ? "backstay_diagonals_left" : "backstay_diagonals_right";
  }
  function continuousRearLowerXFile() {
    return getAnswer("rear_lower_x_present").value === "253-19-2" ? "253-19 right.stl" : "253-19 left.stl";
  }
  function rearLowerXFileTubeRow(file) {
    const v = getAnswer("rear_lower_x_present").value;
    if (v !== "253-19-1" && v !== "253-19-2") return null;
    return file === continuousRearLowerXFile() ? "rear_lower_x_continuous" : "rear_lower_x_other";
  }
  // "Left/Right door bar 1/2-253-9.stl" are the same 4 meshes across
  // 253-9-bent, 253-9-intersection, and 253-11 (see doorBarSideRule()
  // above), but the Tube classification table's door-bar rows are
  // different tube pieces for each of those designs (see
  // doorBarTubeRowsForSide() in rules-data.js) -- so which row a given mesh
  // belongs to depends on which
  // design is currently selected.
  // 253-9's 2 continuous (bend) bars: 1 bend per bar ("253-9-bent") or 2
  // ("253-9-bent-2").
  function isDoor9Bent(v) { return v === "253-9-bent" || v === "253-9-bent-2"; }
  function door9Bends(v) { return v === "253-9-bent-2" ? "2" : "1"; }
  function isDoor9Intersection(v) { return v === "253-9-intersection-1" || v === "253-9-intersection-2"; }
  // Which of the 2 physical tubes per side is actually fabricated as the
  // continuous leg (vs. cut into 2 half-tubes) isn't fixed by the FIA rule
  // and can differ car to car -- so it's its own design pick in Part 1 (see
  // DOOR_BAR_DESIGN_OPTIONS in rules-data.js), the same on both sides:
  // "config 1" is the tube from the bottom front (to the top rear) welded
  // continuous, "config 2" the other one. The mesh of that tube is "door
  // bar 2" on the left, "door bar 1" on the right (mirror images, see
  // doorTubeRunsFrontTopToBottomRear).
  function continuousDoorTubeFile(side) {
    const cap = side === "left" ? "Left" : "Right";
    const doorVal = getAnswer("door_bars_" + side).value;
    const bottomFront = side === "left" ? 2 : 1;
    const n = doorVal === "253-9-intersection-2" ? 3 - bottomFront : bottomFront;
    return cap + " door bar " + n + "-  253-9.stl";
  }
  function otherDoorTubeFile(side) {
    const cap = side === "left" ? "Left" : "Right";
    const continuous = continuousDoorTubeFile(side);
    return continuous === cap + " door bar 1-  253-9.stl" ? cap + " door bar 2-  253-9.stl" : cap + " door bar 1-  253-9.stl";
  }
  // Which of a side's 2 door-bar meshes actually spans the front_top-to-
  // bottom_rear diagonal (vs front_bottom-to-top_rear) is a fixed fact of
  // that mesh's own geometry, verified directly from real vertex
  // positions -- and it's mirrored between sides: "door bar 1" is that
  // diagonal on the left, "door bar 2" is it on the right. This is
  // independent of continuousDoorTubeFile()'s "-1"/"-2" choice (which
  // physical tube got welded continuous), not a restatement of it.
  function doorTubeRunsFrontTopToBottomRear(file, side) {
    const cap = side === "left" ? "Left" : "Right";
    const isBar1 = file === cap + " door bar 1-  253-9.stl";
    return side === "left" ? isBar1 : !isBar1;
  }
  function doorBarFileTubeRow(file) {
    const side = file.indexOf("Left") === 0 || file.indexOf("Nascar left") === 0 || file.indexOf("Door bar 253-10 upper left") === 0
      ? "left"
      : "right";
    const doorVal = getAnswer("door_bars_" + side).value;
    if (isDoor9Bent(doorVal)) {
      if (file === door9BentFiles(side)[0]) return "d9bent_" + side + "_upper";
      if (file === door9BentFiles(side)[1]) return "d9bent_" + side + "_lower";
    }
    if (doorVal === "253-9-intersection-1" || doorVal === "253-9-intersection-2") {
      // The continuous leg is NOT mapped here -- it's handled by
      // tubeRowSplitBand() below instead, which colors each half of that
      // single mesh separately rather than forcing one color over the
      // whole thing.
      if (file === continuousDoorTubeFile(side)) return "d9x_" + side + "_continuous";
    }
    if (doorVal === "253-10") {
      if (file === "Door bar 253-10 upper " + side + ".stl") return "d10_" + side + "_upper";
    }
    if (doorVal === "253-11") {
      if (file === (side === "left" ? "Left door bar 2-  253-9.stl" : "Right door bar 1-  253-9.stl")) return "d11_" + side;
    }
    if (doorVal === "253-8") {
      if (file === "Door bar 253-10 upper " + side + ".stl") return "d8_" + side;
    }
    if (doorVal === "nascar") {
      // Reuses 253-10's own top-rail parts (see doorBarSideRule() above) --
      // same meshes, different row identity while nascar is selected.
      if (file === "Door bar 253-10 upper " + side + ".stl") return "nascar_" + side + "_upper";
      if (file === "Nascar " + side + " 1.stl") return "nascar_" + side + "_vertical1";
      if (file === "Nascar " + side + " 2.stl") return "nascar_" + side + "_vertical2";
    }
    if (doorVal === "single-bar") {
      if (file === (side === "left" ? "Left door bar 2-  253-9.stl" : "Right door bar 1-  253-9.stl")) return "singlebar_" + side;
    }
    return null;
  }
  const ROOF_BAR_DYNAMIC_FILES = [
    "Roof bar 1.stl", "Roof bar 2.stl",
    "Roof bar 253-13 left.stl", "Roof bar 253-13 right.stl",
    "Roof bar 253-14 left.stl", "Roof bar 253-14 right.stl",
    "Roof bar single center.stl",
  ];
  // "Roof bar 1"/"2" together form ONE shared X spanning the whole roof
  // (corner-to-corner each, not two independent per-side X's like doors --
  // see the diagram note on roof_bars' rule above), so for 253-12 there are
  // only 2 real tube pieces total, fabricated the same "1 continuous + 2
  // half bars" way as 253-9: for "-1" (the default/verified build), "Roof
  // bar 1" is the continuous leg and "Roof bar 2" is NOT mapped here -- see
  // tubeRowSplitBand() below, which splits it into front/rear halves. "-2"
  // mirrors which leg is continuous, but "Roof bar 1" has no verified
  // front/rear split threshold of its own, so it's a single "r12_other" row
  // (not band-split) in that variant instead.
  function roofBarFileTubeRow(file) {
    const roofVal = getAnswer("roof_bars").value;
    if (roofVal === "253-12-1" && file === "Roof bar 1.stl") return "r12_continuous";
    if (roofVal === "253-12-2" && file === "Roof bar 2.stl") return "r12_continuous";
    if (roofVal === "253-12-2" && file === "Roof bar 1.stl") return "r12_other";
    if (roofVal === "253-13" || roofVal === "253-14") {
      if (file === "Roof bar 253-13 left.stl" || file === "Roof bar 253-14 left.stl") return "roof_bars_left";
      if (file === "Roof bar 253-13 right.stl" || file === "Roof bar 253-14 right.stl") return "roof_bars_right";
    }
    if (roofVal === "single-center" && file === "Roof bar single center.stl") return "roof_bars_center";
    if (roofVal === "single-front-left" && file === "Roof bar 1.stl") return "roof_bars_left";
    if (roofVal === "single-front-right" && file === "Roof bar 2.stl") return "roof_bars_right";
    return null;
  }
  // Files that are a single mesh fabricated as one piece, but conceptually
  // split into two independently-classified tube halves (the "1 continuous
  // + 2 half bars" convention) -- these get a band-split color instead of
  // one flat color, keyed by axis threshold measured directly off each
  // mesh's own geometry (the two halves meet roughly at its midpoint).
  function tubeRowSplitBand(file) {
    // Z thresholds were measured off "door bar 2"'s own geometry -- kept
    // as-is regardless of which physical tube ends up as the "other"
    // (half-tube) one, since both tubes in the crossing are similarly
    // sized/shaped.
    if (isDoor9Intersection(getAnswer("door_bars_left").value) && file === otherDoorTubeFile("left")) {
      return { axis: "z", min: 29.655, max: 999, insideRow: "d9x_left_upper_half", outsideRow: "d9x_left_lower_half" };
    }
    if (isDoor9Intersection(getAnswer("door_bars_right").value) && file === otherDoorTubeFile("right")) {
      return { axis: "z", min: 29.085, max: 999, insideRow: "d9x_right_upper_half", outsideRow: "d9x_right_lower_half" };
    }
    if (getAnswer("roof_bars").value === "253-12-1" && file === "Roof bar 2.stl") {
      return { axis: "x", min: 179.52, max: 999, insideRow: "r12_rear_half", outsideRow: "r12_front_half" };
    }
    return null;
  }
  const DOOR_BAR_DYNAMIC_FILES = DOOR_BAR_FILES.concat(
    ["Door bar 253-10 upper left.stl", "Door bar 253-10 upper right.stl"],
    NASCAR_VERTICAL_FILES,
    ALL_DOOR_9BENT_FILES
  );
  function fileTubeRow(file) {
    if (file === "253-26,27 harness bar.stl" || file === "253-28,66 rear harness bar.stl") return harnessBarTubeRow();
    if (file === MAIN_DIAG_TOP_RIGHT_FILE || file === MAIN_DIAG_TOP_LEFT_FILE) return mainDiagFileTubeRow(file);
    if (file === "Rear diagonal 1.stl" || file === "Rear diagonal 2.stl") return backstayDiagFileTubeRow(file);
    if (file === "253-19 left.stl" || file === "253-19 right.stl") return rearLowerXFileTubeRow(file);
    if (TRANSVERSE_BAR_FILES.includes(file)) return file === continuousTransverseFile() ? "transverse_x_continuous" : "transverse_x_other";
    if (DOOR_BAR_DYNAMIC_FILES.indexOf(file) !== -1) return doorBarFileTubeRow(file);
    if (ROOF_BAR_DYNAMIC_FILES.indexOf(file) !== -1) return roofBarFileTubeRow(file);
    // (the WRC27 cage's: its middle hoop a main rollbar; its roof bars 253-14's, by side)
    if (file === WRC27_HOOP_FILE) return "main_rollbar";
    const wrc = /^WRC27 .* (left|right)\.stl$/.exec(file);
    if (wrc) return roofBarFileTubeRow("Roof bar 253-14 " + wrc[1] + ".stl");
    return FILE_TO_TUBE_ROW[file] || null;
  }
  function specColor(row) {
    const spec = getAnswer("tubing_bar_classification__" + row + "__spec").value;
    return spec === "primary" ? CAGE_COLOR.tubingPrimary : spec === "secondary" ? CAGE_COLOR.tubingSecondary : CAGE_COLOR.tubingUnclassified;
  }
  // Mounting feet aren't tubes, so they don't get a primary/secondary spec
  // color -- instead they reflect whether that foot's own "Mounting plate
  // size" cell (this same Part 2 tab) has been filled in yet, reusing the
  // same "answered vs not" muted-gray convention specColor uses for
  // unclassified tubes.
  function footSizeColor(row) {
    const v = getAnswer("mounting_feet_size__" + row + "__size").value;
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    const elm = path && path.elements.find((e) => e.id === "mounting_feet_size");
    if (elm && quickCheckActive(elm)) return CAGE_COLOR.foot;
    return v && v.value !== "" && v.value != null ? CAGE_COLOR.foot : CAGE_COLOR.tubingUnclassified;
  }
  // Recolors an already-computed "presence" colors map for the Part 2 view:
  // every present file is reclassified as primary/secondary/unclassified by
  // row; a present mounting-foot part instead reflects its own plate-size
  // entry (see footSizeColor); anything else not present is fully hidden
  // instead of shown in its normal structural color.
  // forLoadTest (Part 9): the load test takes the cage from what's drawn --
  // its gussets stay (in the load test's own grey) and so does any other part
  // shown that has no tubing row (in a neutral grey); the occupants go.
  function applyTubingClassificationView(colors, forLoadTest) {
    const view = {};
    Object.keys(colors).forEach((file) => {
      if (colors[file] === "hidden") { view[file] = "hidden"; return; }
      if (forLoadTest && (DRIVER_FILES.includes(file) || CODRIVER_FILES.includes(file))) { view[file] = "hidden"; return; }
      if (forLoadTest && /gusset/i.test(file)) { view[file] = "#6f7b8b"; return; }
      const band = tubeRowSplitBand(file);
      if (band) {
        view[file] = { axis: band.axis, min: band.min, max: band.max, inside: specColor(band.insideRow), outside: specColor(band.outsideRow) };
        return;
      }
      const row = fileTubeRow(file);
      if (row) { view[file] = specColor(row); return; }
      const footRow = footRowForFile(file);
      if (footRow) { view[file] = footSizeColor(footRow); return; }
      view[file] = forLoadTest ? "#9aa4b8" : "hidden";
    });
    return view;
  }

  // ---- Part 3 Weld view / Bar junctions view ----------------------------
  // Highlights, in the live 3D model, whichever bars currently have a
  // weld-completion answer (Weld view) or a junction-distance answer (Bar
  // junctions view). Mounting feet, the main-rollbar diagonals, and the
  // backstays map 1:1 to their own table row. Everything else -- roof
  // bars/rear diagonal, windshield support bar, door bars -- has a table
  // whose rows are named by which corner/section of a shared tube each weld
  // belongs to; part3RowTargetsForFile() below resolves each such file to
  // its table + the row ids that apply to it, so this stays one shared
  // aggregation instead of a bespoke branch per bar.
  function weldCellColor(elementId, rowId) {
    const v = getAnswer(elementId + "__" + rowId + "__weld").value;
    if (v === "yes") return CAGE_COLOR.statusPass;
    if (v === "no") return CAGE_COLOR.statusFail;
    return null;
  }
  // v is a "length" column's {value, unit} answer now (mm or in) -- convert
  // to mm before comparing against the fixed 100mm threshold (100mm
  // itself is compliant).
  function distanceValueColor(v) {
    if (!v || v.value === "" || v.value === undefined || v.value === null) return null;
    const mm = toMM({ val: v.value, unit: v.unit || "mm" });
    if (mm === null) return null;
    // (Negative: off its junction the other way -- e.g. a 253-15 top behind
    // the transverse member -- judged by how far.)
    return Math.abs(mm) <= 100 ? CAGE_COLOR.statusPass : CAGE_COLOR.statusFail;
  }
  // Whether the chosen main rollbar diagonal design has this end (a
  // main_diagonal_distances row id) -- see rules-data.js's MAIN_DIAG_END_IDS.
  function mainDiagHasEnd(rowId) {
    const v = getAnswer("main_hoop_diagonals").value;
    if (v === "253-7-1" || v === "253-7-2") return true;
    if (v === "diag-right") return rowId === "foot_left" || rowId === "backstay_right";
    if (v === "diag-left") return rowId === "backstay_left" || rowId === "foot_right";
    return false;
  }
  // Which roof_4_1_distances ends the chosen roof bar design has (253-12's
  // X, or one single diagonal bar) -- mirrors that table's own rows.
  function roofBarEnds() {
    return {
      "253-12-1": ["front_roof_left", "front_roof_right", "rear_roof_left", "rear_roof_right"],
      "253-12-2": ["front_roof_left", "front_roof_right", "rear_roof_left", "rear_roof_right"],
      "single-front-left": ["front_roof_left", "rear_roof_right"],
      "single-front-right": ["front_roof_right", "rear_roof_left"],
    }[getAnswer("roof_bars").value] || [];
  }
  // Where a halo cage's front pillars meet the halo (CageView.setHaloPillars):
  // the distances entered, in mm from its front bend. Not measured: in the
  // bend with a 253-15 (whose top is right behind it), else as modeled. Null: not a halo cage.
  function haloPillarPositions() {
    if (getAnswer("main_structure_layout").value !== "halo") return null;
    const at = (side) => {
      const v = getAnswer("halo_pillar_distances__" + side + "__distance").value;
      const mm = v && v.value !== "" && v.value != null ? toMM({ val: v.value, unit: v.unit || "mm" }) : null;
      if (mm != null && !isNaN(mm)) return mm;
      const bar = getAnswer("a_pillar_reinforcement").value;
      return bar && bar !== "none" ? 0 : null;
    };
    return { left: at("left"), right: at("right") };
  }
  // Every bar end entered as over 100mm from its junction, for the 3D model
  // to draw that end visibly off the junction (CageView.setJunctionOffsets):
  // each end stays on the tube it's welded to and slides along it, away
  // from the junction -- a backstay's top inward along the main hoop's top,
  // a 253-7 diagonal's ends along the main hoop, a 253-20/21 diagonal's
  // ends along their backstay, a roof bar's ends inward along the
  // transverse member (front) or the main hoop's top (rear); 253-14/253-22
  // ends meeting at the hoop's top move apart along it; a 253-15 end slides
  // along its front pillar.
  function junctionOffsets() {
    const over = (elementId, rowId) => distanceValueColor(getAnswer(elementId + "__" + rowId + "__distance").value) === CAGE_COLOR.statusFail;
    // The distance entered (mm, signed): cage_view.js moves the end that far.
    const dist = (elementId, rowId) => {
      const v = getAnswer(elementId + "__" + rowId + "__distance").value;
      return v ? toMM({ val: v.value, unit: v.unit || "mm" }) : null;
    };
    const out = [];
    ["left", "right"].forEach((side) => {
      if (over("backstay_distance_upper_laterals", side)) out.push({ file: side === "left" ? "Left backstay.stl" : "Right backstay.stl", end: "top", move: "inward", mm: dist("backstay_distance_upper_laterals", side) });
    });
    // MAIN_DIAG_TOP_RIGHT_FILE runs from the right backstay junction to the
    // left foot, MAIN_DIAG_TOP_LEFT_FILE from the left one to the right foot.
    [["foot_left", MAIN_DIAG_TOP_RIGHT_FILE, "bottom"], ["backstay_right", MAIN_DIAG_TOP_RIGHT_FILE, "top"],
      ["backstay_left", MAIN_DIAG_TOP_LEFT_FILE, "top"], ["foot_right", MAIN_DIAG_TOP_LEFT_FILE, "bottom"]].forEach(([rowId, file, end]) => {
      if (mainDiagHasEnd(rowId) && over("main_diagonal_distances", rowId)) out.push({ file, end, move: "alongHoop", mm: dist("main_diagonal_distances", rowId) });
    });
    // 253-20/21 the same way: "Rear diagonal 1.stl" runs from the left
    // backstay's top to the right one's foot, "Rear diagonal 2.stl" from
    // the left foot to the right top. A 253-20 has just one of them.
    const backstayDiagVal = getAnswer("backstay_diagonals").value;
    const isX = backstayDiagVal === "253-21-1" || backstayDiagVal === "253-21-2";
    [["top_rear_diag_left", "Rear diagonal 1.stl", "top", "253-20"], ["bottom_rear_diag_right", "Rear diagonal 1.stl", "bottom", "253-20"],
      ["bottom_rear_diag_left", "Rear diagonal 2.stl", "bottom", "253-20-right"], ["top_rear_diag_right", "Rear diagonal 2.stl", "top", "253-20-right"]].forEach(([rowId, file, end, single]) => {
      if ((isX || backstayDiagVal === single) && over("rear_diag_4_1_distances", rowId)) out.push({ file, end, move: "alongBackstay", mm: dist("rear_diag_4_1_distances", rowId) });
    });
    // Roof bars (253-12 or a single diagonal): "Roof bar 1.stl" runs from
    // the front-left corner to the rear-right one, "Roof bar 2.stl" from
    // the rear-left to the front-right. A front end slides inward along the
    // transverse member, a rear end inward along the main hoop's top.
    const roofEnds = roofBarEnds();
    [["front_roof_left", "Roof bar 1.stl", "front"], ["rear_roof_right", "Roof bar 1.stl", "rear"],
      ["rear_roof_left", "Roof bar 2.stl", "rear"], ["front_roof_right", "Roof bar 2.stl", "front"]].forEach(([rowId, file, end]) => {
      if (roofEnds.includes(rowId) && over("roof_4_1_distances", rowId)) out.push({ file, end, move: "inward", frac: 1 / 6, mm: dist("roof_4_1_distances", rowId) });
    });
    // 253-15 (either the one-piece bar or its 2 half bars -- only the
    // chosen one is drawn): a top end off the transverse member slides by
    // the distance entered -- down the pillar, or (entered negative) back
    // along the roof, behind the transverse member; a bottom end off the
    // foot slides up the leg.
    ["left", "right"].forEach((side) => {
      const cap = side === "left" ? "Left" : "Right";
      const topMM = dist(WINDSHIELD_DIST_ID, "top_" + side), bottomMM = dist(WINDSHIELD_DIST_ID, "bottom_" + side);
      // (a halo cage: its top always on the halo's side, that far behind the
      // front bend -- the lateral's roof corner it's modeled to isn't there)
      if (getAnswer("main_structure_layout").value === "halo") ["253-15 " + cap + ".stl", "253-15 " + side + " upper.stl"].forEach((file) => out.push({ file, end: "top", move: "haloSide", side, mm: topMM || 0 }));
      else if (over(WINDSHIELD_DIST_ID, "top_" + side)) ["253-15 " + cap + ".stl", "253-15 " + side + " upper.stl"].forEach((file) => out.push({ file, end: "top", move: "alongPillar", side, mm: topMM }));
      if (over(WINDSHIELD_DIST_ID, "bottom_" + side)) ["253-15 " + cap + ".stl", "253-15 " + side + " lower.stl"].forEach((file) => out.push({ file, end: "bottom", move: "alongPillar", side, mm: bottomMM }));
    });
    // 253-14 (front corners back to a peak on the main hoop's top) and
    // 253-22 (backstays up to that same peak area).
    if (getAnswer("roof_bars").value === "253-14") {
      const has22 = backstayDiagVal === "253-22";
      const roof14 = (side) => "Roof bar 253-14 " + side + ".stl";
      const diag22 = (side) => "Rear diagonal 253-22 " + side + ".stl";
      ["left", "right"].forEach((side) => {
        // Front end off the transverse member: inward along it.
        if (over(ROOF_4_2_DIST_ID, "front_roof_" + side)) out.push({ file: roof14(side), end: "front", move: "inward", frac: 1 / 6, mm: dist(ROOF_4_2_DIST_ID, "front_roof_" + side) });
        // V junction (253-14's rear end vs 253-22's top end) too far
        // apart: the 253-22 end slides outward along the hoop's top.
        if (has22 && over(ROOF_4_2_DIST_ID, "top_rear_" + side)) out.push({ file: diag22(side), end: "top", move: "toward", toward: side, frac: 1 / 6, mm: dist(ROOF_4_2_DIST_ID, "top_rear_" + side) });
        // 253-22's lower end off the backstay: up along it.
        if (has22 && over(ROOF_4_2_DIST_ID, "bottom_rear_" + side)) out.push({ file: diag22(side), end: "bottom", move: "alongBackstay", mm: dist(ROOF_4_2_DIST_ID, "bottom_rear_" + side) });
        // Left and right halves too far apart: each moves toward its side,
        // half the distance each.
        const half = (rowId) => { const mm = dist(ROOF_4_2_DIST_ID, rowId); return mm == null ? null : mm / 2; };
        if (over(ROOF_4_2_DIST_ID, "roof_peak")) out.push({ file: roof14(side), end: "rear", move: "toward", toward: side, frac: 1 / 12, mm: half("roof_peak") });
        if (has22 && over(ROOF_4_2_DIST_ID, "rear_diag_peak")) out.push({ file: diag22(side), end: "top", move: "toward", toward: side, frac: 1 / 12, mm: half("rear_diag_peak") });
      });
    }
    return out;
  }
  // Diagonal 1 (top-right to bottom-left, MAIN_DIAG_TOP_RIGHT_FILE) meets
  // the LEFT foot and the RIGHT backstay; diagonal 2 (top-left to bottom-
  // right, MAIN_DIAG_TOP_LEFT_FILE) meets the RIGHT foot and the LEFT
  // backstay -- see part3RowTargetsForFile's distRowIds for these files,
  // and PILLAR_TUBE_JUNCTION_POINTS for the matching backstay side.
  // Folds several rows' weld/distance answers down to one worst-case color
  // for a single mesh: red if any row is failing, green only once every row
  // is confirmed passing, ghost (null) otherwise -- used any time one
  // physical tube's status is really the combination of several rows in a
  // checklist table rather than a 1:1 row.
  function aggregateColor(colorList) {
    if (colorList.indexOf(CAGE_COLOR.statusFail) !== -1) return CAGE_COLOR.statusFail;
    if (colorList.length && colorList.every(Boolean)) return CAGE_COLOR.statusPass;
    return null;
  }
  function weldRowsColor(elementId, rowIds) {
    return aggregateColor(rowIds.map((r) => weldCellColor(elementId, r)));
  }
  function distanceRowsColor(elementId, rowIds) {
    return aggregateColor(rowIds.map((r) => distanceValueColor(getAnswer(elementId + "__" + r + "__distance").value)));
  }
  const ROOF_4_1_WELD_ID = "roof_4_1_measurements_welds";
  const ROOF_4_1_DIST_ID = "roof_4_1_distances";
  const ROOF_4_2_WELD_ID = "roof_4_2_measurements_welds";
  const ROOF_4_2_DIST_ID = "roof_4_2_distances";
  const WINDSHIELD_WELD_ID = "windshield_welds";
  const WINDSHIELD_DIST_ID = "windshield_distances";
  function doorWeldElementId(doorVal) {
    if (isDoor9Intersection(doorVal)) return "door_9_intersection_welds";
    if (isDoor9Bent(doorVal)) return "door_9_2bar_welds";
    if (doorVal === "253-10") return "door_10_welds";
    if (doorVal === "253-11") return "door_11_welds";
    if (doorVal === "253-8") return "door_8_welds";
    return null;
  }
  function doorWeldRowIds(side, doorVal) {
    if (isDoor9Intersection(doorVal)) return ["front_top_" + side, "front_bottom_" + side, "center_front_" + side, "center_rear_" + side, "top_rear_" + side, "bottom_rear_" + side];
    if (isDoor9Bent(doorVal)) return ["front_top_" + side, "front_bottom_" + side, "top_rear_" + side, "bottom_rear_" + side];
    if (doorVal === "253-10") return ["front_top_" + side, "front_lower_" + side, "center_" + side, "rear_top_" + side, "rear_lower_" + side];
    if (doorVal === "253-11") return ["front_top_" + side, "front_lower_" + side, "rear_top_" + side, "rear_lower_" + side];
    if (doorVal === "253-8") return ["front_" + side, "rear_" + side];
    return [];
  }
  // Every physical mesh belonging to a door-bar side -- unlike the roof/
  // windshield tables, a door-bar table's rows aren't verified against
  // which exact tube each weld point sits on, so every mesh on that side
  // (continuous tube + split tube, or upper/front/rear for 253-10) shares
  // one worst-case aggregate of the whole side's rows instead.
  function doorSideFiles(side, doorVal) {
    if (isDoor9Intersection(doorVal)) return [continuousDoorTubeFile(side), otherDoorTubeFile(side)];
    if (isDoor9Bent(doorVal)) return door9BentFiles(side);
    if (doorVal === "253-10") return ["Door bar 253-10 upper " + side + ".stl", "Door bar 253-10 front " + side + ".stl", "Door bar 253-10 rear " + side + ".stl"];
    if (doorVal === "253-11") return [side === "left" ? "Left door bar 2-  253-9.stl" : "Right door bar 1-  253-9.stl"];
    if (doorVal === "253-8") return ["Door bar 253-10 upper " + side + ".stl"];
    return [];
  }
  // Resolves one mesh file to the table (weld + distance element id) and
  // row ids that apply to it, for every bar beyond mounting feet/main
  // diagonals/backstays (which stay handled directly in applyPart3View,
  // since they're already simple 1:1 mappings).
  function part3RowTargetsForFile(file) {
    const roofVal = getAnswer("roof_bars").value;
    // Every diagonal's own 2 far ends (at the foot / backstay junction) --
    // verified from real vertex positions: MAIN_DIAG_TOP_RIGHT_FILE spans
    // foot_left to backstay_right, MAIN_DIAG_TOP_LEFT_FILE spans
    // backstay_left to foot_right. Whichever leg ISN'T continuous also
    // gets the 2 crossing points (same positions as its own gusset row)
    // in the middle, low-to-high axis order.
    const mainDiagVal = getAnswer("main_hoop_diagonals").value;
    // A single diagonal is just one of the X's 2 bars, with only its 2 ends.
    if (mainDiagVal === "diag-right" && file === MAIN_DIAG_TOP_RIGHT_FILE) {
      return { rowIds: ["foot_left", "backstay_right"], weldElementId: "main_diagonal_welds", distElementId: "main_diagonal_distances", distRowIds: ["foot_left", "backstay_right"] };
    }
    if (mainDiagVal === "diag-left" && file === MAIN_DIAG_TOP_LEFT_FILE) {
      return { rowIds: ["backstay_left", "foot_right"], weldElementId: "main_diagonal_welds", distElementId: "main_diagonal_distances", distRowIds: ["backstay_left", "foot_right"] };
    }
    if (mainDiagVal === "253-7-1" || mainDiagVal === "253-7-2") {
      const continuous = continuousMainDiagFile();
      if (file === MAIN_DIAG_TOP_RIGHT_FILE) {
        // distRowIds is always just the 2 real ends -- main_diagonal_distances
        // has no concept of the cut leg's own crossing point (that's a weld-
        // only joint, not a distance-to-another-bar measurement).
        return file === continuous
          ? { rowIds: ["foot_left", "backstay_right"], weldElementId: "main_diagonal_welds", distElementId: "main_diagonal_distances", distRowIds: ["foot_left", "backstay_right"] }
          : { rowIds: ["foot_left", "top_left", "bottom_right", "backstay_right"], weldElementId: "main_diagonal_welds", distElementId: "main_diagonal_distances", distRowIds: ["foot_left", "backstay_right"] };
      }
      if (file === MAIN_DIAG_TOP_LEFT_FILE) {
        return file === continuous
          ? { rowIds: ["backstay_left", "foot_right"], weldElementId: "main_diagonal_welds", distElementId: "main_diagonal_distances", distRowIds: ["backstay_left", "foot_right"] }
          : { rowIds: ["backstay_left", "top_left", "bottom_right", "foot_right"], weldElementId: "main_diagonal_welds", distElementId: "main_diagonal_distances", distRowIds: ["backstay_left", "foot_right"] };
      }
    }
    // 253-19 left.stl spans top_left<->bottom_right, right.stl spans
    // bottom_left<->top_right (verified from real vertex positions, same
    // corner-naming convention as the door/roof/253-7 X-braced bars).
    // Whichever ISN'T the continuous leg (per the "-1"/"-2" choice) also
    // gets the 2 crossing points in the middle. 253-19 is an optional bar
    // with no junction-distance requirement of its own (per FIA 253), so
    // it's Welds-only -- no distElementId here.
    const rearLowerXVal = getAnswer("rear_lower_x_present").value;
    if (rearLowerXVal === "253-19-1" || rearLowerXVal === "253-19-2") {
      const leftContinuous = rearLowerXVal === "253-19-1";
      if (file === "253-19 left.stl") {
        return {
          rowIds: leftContinuous ? ["top_left", "bottom_right"] : ["top_left", "center_1", "center_2", "bottom_right"],
          weldElementId: "rear_lower_x_detail", distElementId: null,
        };
      }
      if (file === "253-19 right.stl") {
        return {
          rowIds: leftContinuous ? ["bottom_left", "center_1", "center_2", "top_right"] : ["bottom_left", "top_right"],
          weldElementId: "rear_lower_x_detail", distElementId: null,
        };
      }
    }
    // Rear diagonal 1/2.stl each own a corner-to-corner diagonal of their
    // own -- verified from real vertex positions (dominant axis is Y, left/
    // right): 1 runs top-left to bottom-right, 2 runs bottom-left to
    // top-right. Only whichever one ISN'T the continuous leg (matching
    // roof_bars' own "-1"/"-2" choice, which mirrors both the roof bars
    // and rear diagonals together) also gets the 2 crossing points, in
    // the middle, low-to-high Y order. distRowIds is always just the 2
    // real ends -- also verified from real vertex positions: e.g. "Rear
    // diagonal 1.stl"'s low-Y end (top_rear_diag_left) sits ~3mm from the
    // LEFT backstay's own top vertex, its high-Y end (bottom_rear_diag_
    // right) sits ~9mm from the RIGHT backstay's own bottom vertex -- the
    // cut leg's own crossing point has no distance-to-another-bar concept.
    const backstayDiagVal = getAnswer("backstay_diagonals").value;
    // Which rear diagonal rows apply follows the backstay diagonal design
    // itself (253-21's X, or a 253-20 single bar), not the roof bars.
    if (backstayDiagVal === "253-21-1" || backstayDiagVal === "253-21-2") {
      const diag1Continuous = continuousBackstayDiagFile() === "Rear diagonal 1.stl";
      if (file === "Rear diagonal 1.stl") {
        return diag1Continuous
          ? { rowIds: ["top_rear_diag_left", "bottom_rear_diag_right"], weldElementId: "rear_diag_4_1_welds", distElementId: "rear_diag_4_1_distances", distRowIds: ["top_rear_diag_left", "bottom_rear_diag_right"] }
          : { rowIds: ["top_rear_diag_left", "diag_crossing_top", "diag_crossing_bottom", "bottom_rear_diag_right"], weldElementId: "rear_diag_4_1_welds", distElementId: "rear_diag_4_1_distances", distRowIds: ["top_rear_diag_left", "bottom_rear_diag_right"] };
      }
      if (file === "Rear diagonal 2.stl") {
        return diag1Continuous
          ? { rowIds: ["bottom_rear_diag_left", "diag_crossing_bottom", "diag_crossing_top", "top_rear_diag_right"], weldElementId: "rear_diag_4_1_welds", distElementId: "rear_diag_4_1_distances", distRowIds: ["bottom_rear_diag_left", "top_rear_diag_right"] }
          : { rowIds: ["bottom_rear_diag_left", "top_rear_diag_right"], weldElementId: "rear_diag_4_1_welds", distElementId: "rear_diag_4_1_distances", distRowIds: ["bottom_rear_diag_left", "top_rear_diag_right"] };
      }
    } else if (backstayDiagVal === "253-20" || backstayDiagVal === "253-20-right") {
      // A single diagonal is never cut, and has just its own 2 ends.
      if (backstayDiagVal === "253-20" && file === "Rear diagonal 1.stl") return { rowIds: ["top_rear_diag_left", "bottom_rear_diag_right"], weldElementId: "rear_diag_4_1_welds", distElementId: "rear_diag_4_1_distances", distRowIds: ["top_rear_diag_left", "bottom_rear_diag_right"] };
      if (backstayDiagVal === "253-20-right" && file === "Rear diagonal 2.stl") return { rowIds: ["bottom_rear_diag_left", "top_rear_diag_right"], weldElementId: "rear_diag_4_1_welds", distElementId: "rear_diag_4_1_distances", distRowIds: ["bottom_rear_diag_left", "top_rear_diag_right"] };
    }
    // A single diagonal roof bar has just its own 2 ends (no crossing, and
    // no weld table of its own).
    if (roofVal === "single-front-left" && file === "Roof bar 1.stl") return { rowIds: [], weldElementId: null, distElementId: ROOF_4_1_DIST_ID, distRowIds: ["front_roof_left", "rear_roof_right"] };
    if (roofVal === "single-front-right" && file === "Roof bar 2.stl") return { rowIds: [], weldElementId: null, distElementId: ROOF_4_1_DIST_ID, distRowIds: ["rear_roof_left", "front_roof_right"] };
    if (roofVal === "253-12-1" || roofVal === "253-12-2") {
      // Roof bar 1/2.stl -- verified from real vertex positions (dominant
      // axis is also Y): 1 runs front-left to rear-right, 2 runs rear-left
      // to front-right. Same continuous/cut split as the rear diagonals
      // above (roof_bars' "-1" keeps Roof bar 1 continuous). distRowIds is
      // always just the 2 real junctions (front = transverse member,
      // verified ~1mm apart; rear = backstay, verified ~3mm apart) -- the
      // cut leg's own crossing point has no distance concept either.
      const roof1Continuous = roofVal === "253-12-1";
      if (file === "Roof bar 1.stl") {
        return roof1Continuous
          ? { rowIds: ["front_roof_left", "rear_roof_right"], weldElementId: ROOF_4_1_WELD_ID, distElementId: ROOF_4_1_DIST_ID, distRowIds: ["front_roof_left", "rear_roof_right"] }
          : { rowIds: ["front_roof_left", "roof_crossing_front", "roof_crossing_rear", "rear_roof_right"], weldElementId: ROOF_4_1_WELD_ID, distElementId: ROOF_4_1_DIST_ID, distRowIds: ["front_roof_left", "rear_roof_right"] };
      }
      if (file === "Roof bar 2.stl") {
        return roof1Continuous
          ? { rowIds: ["rear_roof_left", "roof_crossing_rear", "roof_crossing_front", "front_roof_right"], weldElementId: ROOF_4_1_WELD_ID, distElementId: ROOF_4_1_DIST_ID, distRowIds: ["rear_roof_left", "front_roof_right"] }
          : { rowIds: ["rear_roof_left", "front_roof_right"], weldElementId: ROOF_4_1_WELD_ID, distElementId: ROOF_4_1_DIST_ID, distRowIds: ["rear_roof_left", "front_roof_right"] };
      }
    }
    // 253-14/253-22's junction coloring/click target is handled separately,
    // in Junctions mode, by roof14JunctionGroups/rearDiag22JunctionGroups
    // (via GROUPED_JUNCTION_FILES) -- each bar's rear/upper end is now
    // shared by 2 independent measurements (the same-side V apex to its
    // partner bar, AND the new left/right peak distance), which the
    // single-table distElementId/distRowIds shape here can't represent.
    if (file === "Roof bar 253-14 left.stl") return { rowIds: ["front_roof_left", "center_roof_left"], weldElementId: ROOF_4_2_WELD_ID, distElementId: null };
    if (file === "Roof bar 253-14 right.stl") return { rowIds: ["front_roof_right", "center_roof_right"], weldElementId: ROOF_4_2_WELD_ID, distElementId: null };
    if (file === "Rear diagonal 253-22 left.stl") return { rowIds: ["top_rear_left", "bottom_rear_left"], weldElementId: ROOF_4_2_WELD_ID, distElementId: null };
    if (file === "Rear diagonal 253-22 right.stl") return { rowIds: ["top_rear_right", "bottom_rear_right"], weldElementId: ROOF_4_2_WELD_ID, distElementId: null };
    if (file === "Sill bar Left.stl") return { rowIds: ["front_left", "rear_left"], weldElementId: "sill_bar_welds", distElementId: null };
    if (file === "Sill bar Right.stl") return { rowIds: ["front_right", "rear_right"], weldElementId: "sill_bar_welds", distElementId: null };
    // Transverse member: straight bar, Y dominant, verified low-Y=left
    // (matches "Front left lateral.stl" sitting at the low-Y end). Its own
    // junction coloring/click target is handled separately, in Junctions
    // mode, by groupedJunctionSpec/transverseMemberJunctionGroups (see
    // GROUPED_JUNCTION_FILES) -- each end is shared by 253-15's own upper
    // corner AND whichever roof bar design is active's own front end,
    // which the single-table distElementId/distRowIds shape here can't
    // represent.
    if (file === "Transverse member.stl") return { rowIds: ["left", "right"], weldElementId: "transverse_member_welds", distElementId: null };
    // Dash bar spans left-to-right (Y dominant, verified) -- its own 2 ends.
    if (file === "Dash bar 253-29.stl") return { rowIds: ["left", "right"], weldElementId: "dash_bar_detail", distElementId: null };
    if (file === "Transverse bar left.stl") return { rowIds: file === continuousTransverseFile() ? ["left_door", "right_strut"] : ["left_door", "right_strut", "crossing"], weldElementId: "transverse_bars_detail", distElementId: null };
    if (file === "Transverse bar right.stl") return { rowIds: file === continuousTransverseFile() ? ["right_door", "left_strut"] : ["right_door", "left_strut", "crossing"], weldElementId: "transverse_bars_detail", distElementId: null };
    // 253-17: 2 weld points per tube (front, at the door bar; rear, at the
    // backstay -- X dominant, verified, consistent low-to-high order on
    // all 4 files, no left/right mirroring flip here).
    if (file === "253-17 left upper.stl") return { rowIds: ["upper_left_front", "upper_left_rear"], weldElementId: "rear_lateral_reinforcement_detail", distElementId: null };
    if (file === "253-17 right upper.stl") return { rowIds: ["upper_right_front", "upper_right_rear"], weldElementId: "rear_lateral_reinforcement_detail", distElementId: null };
    if (file === "253-17 left lower.stl") return { rowIds: ["lower_left_front", "lower_left_rear"], weldElementId: "rear_lateral_reinforcement_detail", distElementId: null };
    if (file === "253-17 right lower.stl") return { rowIds: ["lower_right_front", "lower_right_rear"], weldElementId: "rear_lateral_reinforcement_detail", distElementId: null };
    // Harness bar (253-26/27) and 253-18 both span left-to-right as a
    // single mesh (Y dominant, verified) -- fixed left/right ends, not
    // driver/codriver, since those don't move with LHD/RHD.
    if (file === "253-26,27 harness bar.stl") return { rowIds: ["left", "right"], weldElementId: "harness_bar_26_27_welds", distElementId: null };
    if (file === "253-18.stl") return { rowIds: ["left", "right"], weldElementId: "rear_transversal_detail", distElementId: null };
    // 253-31 temple bar: X dominant, low-X end is the top (verified,
    // consistent both sides). Windshield reinforcement: Y dominant, but
    // the two sides are NOT mirror-consistent (verified) -- left's low-Y
    // end is its bottom, right's low-Y end is its top.
    if (file === "253-31 temple gusset left.stl") return { rowIds: ["left_top", "left_bottom"], weldElementId: "temple_bar_detail", distElementId: null };
    if (file === "253-31 temple gusset right.stl") return { rowIds: ["right_top", "right_bottom"], weldElementId: "temple_bar_detail", distElementId: null };
    if (file === "253-31 windshield gusset left.stl") return { rowIds: ["left_bottom", "left_top"], weldElementId: "windshield_reinforcement_detail", distElementId: null };
    if (file === "253-31 windshield gusset right.stl") return { rowIds: ["right_top", "right_bottom"], weldElementId: "windshield_reinforcement_detail", distElementId: null };
    if (file === "253-31 temple bar left.stl") return { rowIds: ["left_top", "left_bottom"], weldElementId: "temple_bar_detail", distElementId: null };
    if (file === "253-31 temple bar right.stl") return { rowIds: ["right_top", "right_bottom"], weldElementId: "temple_bar_detail", distElementId: null };
    if (file === "253-31 windshield left.stl") return { rowIds: ["left_bottom", "left_top"], weldElementId: "windshield_reinforcement_detail", distElementId: null };
    if (file === "253-31 windshield right.stl") return { rowIds: ["right_top", "right_bottom"], weldElementId: "windshield_reinforcement_detail", distElementId: null };
    // 253-33: X dominant, its low-X end on the front lateral.
    if (file === "253-33 left.stl") return { rowIds: ["left_lateral", "left_253_15"], weldElementId: "front_pillar_reinforcement_detail", distElementId: null };
    if (file === "253-33 right.stl") return { rowIds: ["right_lateral", "right_253_15"], weldElementId: "front_pillar_reinforcement_detail", distElementId: null };
    // distRowIds is always just the 2 real junctions (top = transverse
    // member, bottom = front foot) -- windshield_distances has no concept
    // of the 1-piece/2-piece build's own center crossing point (that's a
    // weld-only joint, not a distance-to-another-bar measurement).
    // (Z dominant, verified: listed bottom to top, as the band split runs.)
    if (file === "253-15 Left.stl") return { rowIds: ["bottom_left", "center_lower_left", "center_top_left", "top_left"], weldElementId: WINDSHIELD_WELD_ID, distElementId: WINDSHIELD_DIST_ID, distRowIds: ["bottom_left", "top_left"] };
    if (file === "253-15 Right.stl") return { rowIds: ["bottom_right", "center_lower_right", "center_top_right", "top_right"], weldElementId: WINDSHIELD_WELD_ID, distElementId: WINDSHIELD_DIST_ID, distRowIds: ["bottom_right", "top_right"] };
    // Verified from real vertex positions (Z dominant, consistent both
    // sides): the upper piece's low-Z end is the crossing/center point
    // (where it meets the lower piece), not the topmost corner.
    if (file === "253-15 left upper.stl") return { rowIds: ["center_top_left", "top_left"], weldElementId: WINDSHIELD_WELD_ID, distElementId: WINDSHIELD_DIST_ID, distRowIds: ["top_left"] };
    if (file === "253-15 left lower.stl") return { rowIds: ["bottom_left", "center_lower_left"], weldElementId: WINDSHIELD_WELD_ID, distElementId: WINDSHIELD_DIST_ID, distRowIds: ["bottom_left"] };
    if (file === "253-15 right upper.stl") return { rowIds: ["center_top_right", "top_right"], weldElementId: WINDSHIELD_WELD_ID, distElementId: WINDSHIELD_DIST_ID, distRowIds: ["top_right"] };
    if (file === "253-15 right lower.stl") return { rowIds: ["bottom_right", "center_lower_right"], weldElementId: WINDSHIELD_WELD_ID, distElementId: WINDSHIELD_DIST_ID, distRowIds: ["bottom_right"] };
    for (const side of ["left", "right"]) {
      const doorVal = getAnswer("door_bars_" + side).value;
      const elementId = doorWeldElementId(doorVal);
      if (!elementId) continue;
      // Each door-bar file gets just the weld rows for its OWN end(s) --
      // door_9_intersection_welds' rows are named by which corner/junction
      // they're at, not by tube identity, but each row still belongs to
      // exactly one physical tube (or one HALF of the cut tube):
      // - The continuous leg runs corner-to-corner with no crossing joint
      //   of its own, so its 2 rows are just its own 2 far ends.
      // - The cut leg's 2 halves each have their own far corner PLUS their
      //   own gusset point where they weld to the continuous leg at the
      //   crossing -- weldSpec() below band-splits it into 4 using the
      //   mesh's own auto-detected axis, same as every other multi-point
      //   bar.
      if (isDoor9Intersection(doorVal)) {
        // continuousDoorTubeFile()/otherDoorTubeFile() only say WHICH FILE
        // was fabricated as the continuous leg (a real per-car fact, the
        // "-1"/"-2" choice) -- they say nothing about which pair of
        // corners that file's own mesh actually spans. The 2 meshes per
        // side are mirror images of each other, so that's NOT the same
        // physical file on both sides: verified directly from mesh vertex
        // positions, on the left "door bar 1" is the one whose diagonal
        // runs front_top-to-bottom_rear (and "door bar 2" runs
        // front_bottom-to-top_rear); on the right it's the other way
        // around. Rows must follow the file's REAL shape, not an assumed
        // one, or a click on one corner ends up cycling a different row
        // than the one that lights up.
        const runsFrontTopToBottomRear = doorTubeRunsFrontTopToBottomRear(file, side);
        if (file === continuousDoorTubeFile(side)) {
          return runsFrontTopToBottomRear
            ? { rowIds: ["front_top_" + side, "bottom_rear_" + side], weldElementId: elementId, distElementId: null }
            : { rowIds: ["front_bottom_" + side, "top_rear_" + side], weldElementId: elementId, distElementId: null };
        }
        if (file === otherDoorTubeFile(side)) {
          // Order runs low-to-high along the mesh's own AUTO-DETECTED axis
          // (front-to-rear, the same axis weldSpec/bandSplitOrAggregate
          // already picks for every other multi-point bar), not a
          // hardcoded one -- a click's own fraction is computed the same
          // way (see cage_view.js's meshAxisBounds), so this is what
          // guarantees the segment that lights up is always the one that
          // got clicked, on either mesh shape. center_front/center_rear
          // sit in the middle either way since "front"/"rear" is
          // inherently a front-to-rear position.
          return {
            rowIds: runsFrontTopToBottomRear
              ? ["front_top_" + side, "center_front_" + side, "center_rear_" + side, "bottom_rear_" + side]
              : ["front_bottom_" + side, "center_front_" + side, "center_rear_" + side, "top_rear_" + side],
            weldElementId: elementId, distElementId: null,
          };
        }
        continue;
      }
      if (isDoor9Bent(doorVal)) {
        if (file === door9BentFiles(side)[0]) return { rowIds: ["front_top_" + side, "top_rear_" + side], weldElementId: elementId, distElementId: null };
        if (file === door9BentFiles(side)[1]) return { rowIds: ["front_bottom_" + side, "bottom_rear_" + side], weldElementId: elementId, distElementId: null };
        continue;
      }
      if (doorVal === "253-10") {
        if (file === "Door bar 253-10 upper " + side + ".stl") return { rowIds: ["center_" + side], weldElementId: elementId, distElementId: null };
        if (file === "Door bar 253-10 front " + side + ".stl") return { rowIds: ["front_top_" + side, "front_lower_" + side], weldElementId: elementId, distElementId: null };
        if (file === "Door bar 253-10 rear " + side + ".stl") return { rowIds: ["rear_top_" + side, "rear_lower_" + side], weldElementId: elementId, distElementId: null };
        continue;
      }
      if (doorSideFiles(side, doorVal).indexOf(file) !== -1) return { rowIds: doorWeldRowIds(side, doorVal), weldElementId: elementId, distElementId: null };
    }
    return null;
  }
  // Every design-alternative bar file part3RowTargetsForFile() might need
  // to check, gathered once for applyPart3View() to iterate. Includes
  // files belonging to designs OTHER than the one actually picked too (not
  // just doorSideFiles()'s active-design subset) -- setIfActive() hides
  // whichever of these aren't part of the real, current `colors`, so a
  // phantom bar from an unselected design/side never lingers as a ghost.
  const ALL_DOOR_BAR_VALS = ["253-9-intersection-1", "253-9-intersection-2", "253-9-bent", "253-9-bent-2", "253-10", "253-11", "253-8", "nascar", "single-bar"];
  function part3CandidateFiles() {
    const files = ROOF_BAR_FILES.concat(BACKSTAY_DIAG_FILES, ALL_DOOR_9BENT_FILES, [
      "Roof bar 253-13 left.stl", "Roof bar 253-13 right.stl",
      "Roof bar 253-14 left.stl", "Roof bar 253-14 right.stl",
      "Roof bar single center.stl",
      "Rear diagonal 253-22 left.stl", "Rear diagonal 253-22 right.stl",
      MAIN_DIAG_TOP_RIGHT_FILE, MAIN_DIAG_TOP_LEFT_FILE,
      "253-19 left.stl", "253-19 right.stl",
      "Sill bar Left.stl", "Sill bar Right.stl",
      "Transverse member.stl", "Dash bar 253-29.stl", "Transverse bar left.stl", "Transverse bar right.stl",
      "253-17 left upper.stl", "253-17 right upper.stl", "253-17 left lower.stl", "253-17 right lower.stl",
      "253-26,27 harness bar.stl", "253-18.stl",
      "253-31 temple bar left.stl", "253-31 temple bar right.stl",
      "253-31 windshield left.stl", "253-31 windshield right.stl",
      "253-33 left.stl", "253-33 right.stl",
    ], TACO_31.temple, TACO_31.windshield, APILLAR_FILES, APILLAR_2PIECE_FILES);
    ["left", "right"].forEach((side) => {
      ALL_DOOR_BAR_VALS.forEach((v) => {
        const result = doorBarSideRule(v, {}, side);
        if (result) files.push.apply(files, result.files);
      });
    });
    return files;
  }
  // Matches cage_view.js's own GHOST_COLOR -- used as a band segment's
  // color when that segment has no weld/distance answer yet, since a
  // band-split spec (unlike a flat color) has no separate "ghost" state of
  // its own.
  const PART3_GHOST_HEX = "#555a60";
  // A bar with more than one weld/junction point gets its own color PER
  // POINT instead of one worst-case color for the whole mesh -- cage_view.js
  // divides that mesh's own axis range (getMeshAxisBounds, the SAME
  // geometry its double-click hit-testing already uses) into rowIds.length
  // equal segments, in the same low-to-high order as rowIds, so a click
  // near one end and the color that lights up there always agree. Falls
  // back to one aggregate color if there's only one row, or if the mesh
  // hasn't finished loading yet (getMeshAxisBounds not available) --
  // rather than guessing a split without real geometry to divide.
  function bandSplitOrAggregate(file, rowIds, cellColorFn, aggregateColorFn) {
    if (!rowIds.length) return null;
    if (rowIds.length === 1) return cellColorFn(rowIds[0]);
    const bounds = window.CageView && window.CageView.getMeshAxisBounds ? window.CageView.getMeshAxisBounds(file) : null;
    if (!bounds) return aggregateColorFn();
    return { axis: bounds.axis, min: bounds.min, max: bounds.max, colors: rowIds.map((r) => cellColorFn(r) || PART3_GHOST_HEX) };
  }
  function weldSpec(file, elementId, rowIds) {
    return bandSplitOrAggregate(file, rowIds, (r) => weldCellColor(elementId, r), () => weldRowsColor(elementId, rowIds));
  }
  // Like weldSpec, but for PILLAR_TUBE_POINTS' entries, where a bar's
  // several weld points can come from DIFFERENT tables (a lateral's own
  // base-to-foot weld and its separate top-to-main-rollbar weld) rather
  // than several rows of the same one.
  function pillarTubeSpec(file) {
    const points = PILLAR_TUBE_POINTS[file];
    if (!points) return null;
    return bandSplitOrAggregate(
      file, points,
      (p) => weldCellColor(p.elementId, p.rowId),
      () => aggregateColor(points.map((p) => weldCellColor(p.elementId, p.rowId)))
    );
  }
  // Junctions-mode equivalent of pillarTubeSpec, for PILLAR_TUBE_JUNCTION_POINTS.
  function pillarTubeJunctionSpec(file) {
    const points = resolveJunctionPoints(file);
    if (!points) return null;
    const colorFor = (p) => (p.ghost ? null : distanceValueColor(getAnswer(p.elementId + "__" + p.rowId + "__distance").value));
    return bandSplitOrAggregate(
      file, points, colorFor,
      // Ghost placeholders exist only to shape the band split -- they
      // carry no real answer, so they're excluded here rather than
      // permanently forcing the whole-mesh fallback color to gray.
      () => aggregateColor(points.filter((p) => !p.ghost).map(colorFor))
    );
  }
  function distanceSpec(file, elementId, rowIds) {
    return bandSplitOrAggregate(
      file, rowIds,
      (r) => distanceValueColor(getAnswer(elementId + "__" + r + "__distance").value),
      () => distanceRowsColor(elementId, rowIds)
    );
  }
  function applyPart3View(colors) {
    const mode = state.activeTab === WELDS_PHASE ? "weld" : state.activeTab === INSTALLATION_PHASE ? "junction" : null;
    if (mode !== "weld" && mode !== "junction") return colors;
    const view = {};
    // Part 3 only tracks welds/junctions for a specific set of bars (feet,
    // roof, backstays, A-pillar, main diagonal, door bars, rear lower X) --
    // everything else defaults HIDDEN here rather than falling through to
    // the generic ghost-bar treatment, since a structural bar Part 3 has no
    // weld data for isn't "not yet checked", it's just not part of this
    // view. Occupant mannequins are the one exception: they're context, not
    // cage structure, so they keep whatever computeCageColors already gave
    // them (including "hidden" if the driver toggle is off).
    // Use the model's FULL file list, not just Object.keys(colors) -- an
    // optional bar that's simply absent from this car (e.g. 253-25 when
    // anti_intrusion_present isn't "yes") never gets an entry in `colors`
    // at all (the rule just returns null), so limiting this default to
    // colors' own keys let files like that fall through as a phantom
    // ghost instead of hidden.
    const allFiles = window.CageView && window.CageView.getAllFiles ? window.CageView.getAllFiles() : Object.keys(colors);
    allFiles.forEach((file) => {
      if (DRIVER_FILES.indexOf(file) !== -1 || CODRIVER_FILES.indexOf(file) !== -1) { view[file] = colors[file]; return; }
      // Junctions mode shows the WHOLE cage as ghost context by default
      // (a distance-from-junction check reads oddly with only some bars
      // floating on screen), unlike Welds mode's narrower "hide anything
      // untracked here" default just below -- still hidden if the file
      // isn't even part of THIS car's current design (colors[file] itself
      // undefined/hidden), same check setIfActive uses for every other bar.
      view[file] = mode === "junction" && colors[file] !== undefined && colors[file] !== "hidden" ? undefined : "hidden";
    });
    // A file entirely absent from `colors` isn't part of THIS car at all --
    // e.g. a roof-bar/backstay-diagonal/windshield/door-bar file belonging
    // to a design alternative other than the one actually picked, or
    // "Main diagonal 2" when only "Main diagonal 1" is the active single-
    // diagonal leg. `colors` (built from each design choice's own current
    // value) is already the authority on what physically exists here, so
    // these get hidden outright rather than left as a phantom ghost bar --
    // "only the bars that exist in the cage should be displayed."
    function setIfActive(file, color) {
      if (colors[file] === undefined) { view[file] = "hidden"; return; }
      if (colors[file] === "hidden") return; // a different mesh variant is the active one right now
      // This file IS part of the car and IS weld/junction-tracked here, so
      // it always overrides the blanket "hidden" default above -- with its
      // real color once answered, or explicitly `undefined` (ghost, "not
      // yet checked") while it isn't, rather than staying hidden.
      view[file] = color || undefined;
    }
    if (mode === "weld") {
      FOOT_LOCATIONS.forEach(({ row, plateFile }) => {
        const color = weldCellColor("mounting_feet_table", row);
        [plateFile, footCubeFile(row), doublePlaneFile(row), rockerBaseFile(row), rockerFoldFile(row)].forEach((f) => setIfActive(f, color));
      });
      // The base-structure pillars themselves, not just their foot plates --
      // "mounting_feet_table" is the plate-to-CHASSIS weld; the pillar's own
      // tube-to-foot weld is a separate joint, tracked by its own
      // "mounting_feet_tube_welds" table (same 6 rows). Laterals and
      // backstays are already separate meshes per side; the main hoop is
      // one continuous mesh for both legs, so it gets the same low-to-high-Y
      // band split as the left/right foot meshes it's verified to align with
      // (low Y = left leg, matching "Foot main rollbar left.stl").
      // A lateral additionally carries its own top-end weld to the main
      // rollbar (lateral_main_hoop_welds) -- pillarTubeSpec band-splits
      // across PILLAR_TUBE_POINTS' entries regardless of which table(s)
      // they come from.
      Object.keys(PILLAR_TUBE_POINTS).forEach((file) => setIfActive(file, pillarTubeSpec(file)));
      // Gussets -- "Gusset welds" is keyed by the same row ids
      // GUSSET_LOCATIONS already maps to mesh files for the design table,
      // so no separate lookup table is needed here.
      activeGussetLocations().forEach(({ row, file }) => setIfActive(file, weldCellColor("gusset_welds", row)));
      // setIfActive is called for EVERY candidate file, even ones with no
      // weld target (color stays null then) -- it has to run regardless so
      // its own "not part of this car" hiding check always gets a chance,
      // not just for files that happen to have weld data tracked.
      part3CandidateFiles().forEach((file) => {
        const t = part3RowTargetsForFile(file);
        if (!t || !t.weldElementId) { setIfActive(file, null); return; }
        setIfActive(file, weldSpec(file, t.weldElementId, t.rowIds));
      });
    } else {
      // Laterals/backstays -- see PILLAR_TUBE_JUNCTION_POINTS. The main
      // rollbar's own 2 feet (253-7's "lower end" junction) light up from
      // main_diagonal_distances; the front feet (253-15's "to front foot"
      // junction) light up from windshield_distances. The 2 backstay feet
      // have no junction-distance concept of their own yet, so they stay
      // hidden rather than showing a phantom ghost.
      Object.keys(PILLAR_TUBE_JUNCTION_POINTS).forEach((file) => setIfActive(file, pillarTubeJunctionSpec(file)));
      FOOT_LOCATIONS.forEach(({ row, plateFile }) => {
        const color = row === "main_hoop_left" ? (mainDiagHasEnd("foot_left") ? distanceValueColor(getAnswer("main_diagonal_distances__foot_left__distance").value) : "hidden")
          : row === "main_hoop_right" ? (mainDiagHasEnd("foot_right") ? distanceValueColor(getAnswer("main_diagonal_distances__foot_right__distance").value) : "hidden")
          : row === "front_left" ? distanceValueColor(getAnswer("windshield_distances__bottom_left__distance").value)
          : row === "front_right" ? distanceValueColor(getAnswer("windshield_distances__bottom_right__distance").value)
          : "hidden";
        // Same "whichever design's mesh is actually active" fan-out as the
        // weld branch above -- a multiplane_box/double_plane/rocker foot's
        // real mesh isn't the flat plateFile at all, and setIfActive's own
        // "colors[file] === hidden" check already filters down to just the
        // one that's actually active for this foot's chosen design.
        [plateFile, footCubeFile(row), doublePlaneFile(row), rockerBaseFile(row), rockerFoldFile(row)].forEach((f) => setIfActive(f, color));
      });
      part3CandidateFiles().forEach((file) => {
        const t = part3RowTargetsForFile(file);
        setIfActive(file, t && t.distElementId ? distanceSpec(file, t.distElementId, t.distRowIds || t.rowIds) : null);
      });
      // Runs AFTER the generic loop above (which would otherwise set these
      // files to ghost, since part3RowTargetsForFile's own distElementId is
      // null for all of them now) so this combined-group coloring has the
      // final say.
      Object.keys(GROUPED_JUNCTION_FILES).forEach((file) => setIfActive(file, groupedJunctionSpec(file, GROUPED_JUNCTION_FILES[file]())));
      // Gussets: by their dimensions (red too short/long, green within).
      activeGussetLocations().forEach(({ row, file }) => setIfActive(file, gussetSizeColor(row)));
      // 253-31 gussets: by their dimensions too (red when one fails, green once all entered).
      gussets31().forEach(({ row, file }) => setIfActive(file, gussetSizeColor(row, "reinforcement_31_gussets")));
      // 253-9's bend bars: by their bend positions.
      ["left", "right"].forEach((side) => {
        if (!isDoor9Bent(getAnswer("door_bars_" + side).value)) return;
        const [upper, lower] = door9BentFiles(side);
        setIfActive(upper, door9BendColor(side, "upper"));
        setIfActive(lower, door9BendColor(side, "lower"));
      });
    }
    return view;
  }

  // Which design-choice element is currently responsible for a given file's
  // color -- rebuilt every computeCageColors() call alongside the colors
  // themselves, and used by handleCagePartClick() to jump the checklist to
  // the right section when a bar in the 3D model is clicked. Keyed the same
  // as `colors`; a file with no owner here (fully hidden, or never claimed
  // by any element) just doesn't jump anywhere when clicked.
  let CAGE_FILE_OWNER = {};
  // Set by renderSafetyScore() each render pass; read by syncSafetyScoreBadge()
  // to keep the sticky 3D-viewer badge in sync without recomputing the
  // whole safety score a second time. Null until a path is selected and
  // renderSafetyScore has actually run at least once.
  let lastSafetyScoreSummary = null;

  // A picture's tag in the "Edit rollcage elements" selection is still the
  // AI's (with its confidence) while it's what the AI tagged -- one the user
  // changed or added is a manual one (no confidence).
  function pictureTagConfidence(pic, elementId, tag) {
    const before = pic && (pic.elements || []).find((t) => t.elementId === elementId);
    if (!before || before.value !== tag.value) return undefined;
    const extra = tag.extra && Object.keys(tag.extra).length ? tag.extra : undefined;
    return JSON.stringify(before.extra || {}) === JSON.stringify(extra || {}) ? before.confidence : undefined;
  }
  function pictureTagColor(confidence) {
    if (confidence === "high") return CAGE_COLOR.pictureAiHigh;
    if (confidence === "medium") return CAGE_COLOR.pictureAiMedium;
    if (confidence === "low") return CAGE_COLOR.pictureAiLow;
    return CAGE_COLOR.aiPreview;
  }
  // The "Gusset design" table's current rows by id (null without one), and
  // a row's design as it stands now -- see computeCageColors' gusset section
  // for why a stored answer is checked against the row's current definition.
  function gussetDesignRows(path) {
    const elm = path.elements.find((e) => e.id === "gusset_design");
    return elm ? new Map(resolveRows(elm).map((r) => [r.id, r])) : null;
  }
  function gussetDesign(rowsById, row) {
    if (rowsById && !rowsById.has(row)) return null;
    const rowDef = rowsById && rowsById.get(row);
    const design = getAnswer("gusset_design__" + row + "__design").value;
    if (rowDef && rowDef.restrictOptionIds && design && rowDef.restrictOptionIds.indexOf(design) === -1) return null;
    return design || null;
  }
  // Taco gussets get a hole in the 3D model (as real ones have), so they
  // tell apart from single plates by shape too, not just color.
  function tacoGussetFiles() {
    const path = state.vehicle && RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    if (!path) return [];
    const rows = gussetDesignRows(path);
    return GUSSET_LOCATIONS.filter(({ row }) => gussetDesign(rows, row) === "taco").map(({ file }) => file)
      // 253-31 tacos too, unless their row says there's no hole.
      .concat(gussets31().filter(({ row, build }) => build === "taco" && getAnswer("reinforcement_31_gussets__" + row + "__hole_diameter").value !== "none").map(({ file }) => file))
      // (a taco roof corner gusset)
      .concat(ROOF_CORNER_GUSSET_LOCATIONS.filter(({ row }) => roofCornerDesign(row) === "taco").map(({ file }) => file));
  }
  const HALO_FILES = ["Halo left.stl", "Halo right.stl", "Halo pillar left.stl", "Halo pillar right.stl"];
  // The WRC27 cage (a template's own design, with no question of its own:
  // the answer "wrc27_cage"): a middle hoop leaning forward across the
  // roof, 253-14 cut in half bars on each side of it, and a V from it to
  // the windshield bar's middle -- drawn by cage_view.js (updateWrc27).
  const WRC27_HOOP_FILE = "WRC27 middle hoop.stl";
  const WRC27_ROOF_FILES = ["left", "right"].flatMap((s) => ["WRC27 253-14 front " + s + ".stl", "WRC27 253-14 rear " + s + ".stl", "WRC27 front V " + s + ".stl"]);
  // (and its own: the middle hoop's foot plates, and its gussets -- tacos)
  const WRC27_FOOT_FILES = ["Foot WRC27 middle hoop left.stl", "Foot WRC27 middle hoop right.stl"];
  // (the main hoop foot's other designs' parts, copied under the middle hoop: main hoop's -> its own)
  const WRC27_FOOT_EXTRAS = ["left", "right"].flatMap((side) => ["Foot cube ", "Foot double-plane ", "Foot rocker base ", "Foot rocker fold "]
    .map((k) => [k + "main_hoop_" + side + ".virtual", k + "wrc27_middle_hoop_" + side + ".virtual"]));
  const WRC27_GUSSET_FILES = ["left", "right"].flatMap((s) => ["lateral roof front", "lateral roof rear", "lateral side front", "lateral side rear", "crossing rear", "front V tip", "253-14 tip", "253-22 tip",
    "roof corner outer", "roof corner inner", "253-7 top across", "253-7 top leg"]
    .map((k) => "WRC27 gusset " + k + " " + s + ".stl"));
  function isWrc27Cage() { return getAnswer("wrc27_cage").value === "yes" && getAnswer("main_structure_layout").value === "253-3"; }
  // The Base structure layout card's own WRC27 choice, under Other design: a 253-3 (its answer)
  // with "wrc27_cage" -- not a layout of its own, so every rule about a 253-3 holds for it.
  const WRC27_LAYOUT_OPTION = { id: "wrc27", row: "other", label: "WRC27 style cage", diagram: "wrc27", outcome: "pass",
    detail: "A 253-3 with a vertical middle hoop on its own feet, crossing the roof between the front and main hoops: 253-14 cut in half where it crosses it, and a V from there to the windshield bar's middle. Modeled on the WRC27 cars' cages, to compare with in Part 9." };
  function choiceOptions(elm) {
    if (elm.id !== "main_structure_layout") return elm.options;
    const i = elm.options.findIndex((o) => o.id === "none");
    return elm.options.slice(0, i).concat([WRC27_LAYOUT_OPTION], elm.options.slice(i));
  }
  // (the layout picked, as the card shows it: the WRC27 choice for a 253-3 with "wrc27_cage")
  function shownChoice(elm, value) {
    if (elm.id === "main_structure_layout" && value === "253-3" && getAnswer("wrc27_cage").value === "yes") return "wrc27";
    return value;
  }
  function computeCageColors() {
    const colors = {};
    const owner = {};
    HIDDEN_WHILE_TUNING_FILES.forEach((f) => { colors[f] = "hidden"; });
    // 253-9 bend bars' parts not in use (the other bends count, the other
    // gusset edges, or not a bend bar design at all): never shown, not
    // even as ghosts -- they'd sit right over the X bars.
    ["left", "right"].forEach((side) => {
      const active = isDoor9Bent(getAnswer("door_bars_" + side).value) ? door9BentFiles(side) : [];
      ALL_DOOR_9BENT_FILES.filter((f) => (side === "left" ? /^Left/ : /^Right/).test(f) && active.indexOf(f) === -1).forEach((f) => { colors[f] = "hidden"; });
    });
    GUSSET_LOCATIONS.forEach((l) => {
      if (l.design && (!gussetLocationActive(l) || !isDoor9Bent(getAnswer("door_bars_" + (/left$/.test(l.row) ? "left" : "right")).value))) colors[l.file] = "hidden";
    });
    // A halo cage: its parts in place of the front laterals (they'd sit right
    // over each other); any other cage, the laterals.
    // (the halo's U runs across the windshield itself: no transverse bar)
    (getAnswer("main_structure_layout").value === "halo" ? ["Front left lateral.stl", "Front right lateral.stl", "Transverse member.stl"] : HALO_FILES).forEach((f) => { colors[f] = "hidden"; });
    // (the WRC27 cage's parts: only on it -- see below)
    [WRC27_HOOP_FILE].concat(WRC27_ROOF_FILES, WRC27_FOOT_FILES, WRC27_GUSSET_FILES, WRC27_FOOT_EXTRAS.map((x) => x[1])).forEach((f) => { colors[f] = "hidden"; });

    // Driver/Codriver mannequins -- not tied to any checklist answer, so
    // resolved independently of everything below. The driver is always
    // shown (unless the "Hide driver" toggle is off); the codriver only
    // shows when actually running with one -- see vehicle_codriver in
    // Vehicle description. The body (seated in its own seat) renders dim/ghosted (context,
    // not a compliance item); the held prop (steering wheel / book) gets a
    // bright highlight since it's the thing that has to swap sides for a
    // right-hand-drive car.
    if (!state.showDriver) {
      DRIVER_FILES.concat(CODRIVER_FILES).forEach((f) => { colors[f] = "hidden"; });
    } else {
      colors["Driver.stl"] = CAGE_COLOR.occupantGhost;
      colors["Driver wheel.stl"] = CAGE_COLOR.occupantProp;
      const hasCodriver = getAnswer("vehicle_codriver").value === "yes";
      colors["Codriver.stl"] = hasCodriver ? CAGE_COLOR.occupantGhost : "hidden";
      colors["Codriver book.stl"] = hasCodriver ? CAGE_COLOR.occupantProp : "hidden";
    }

    if (!state.pathId || !RULES[state.vehicle.org] || !RULES[state.vehicle.org].paths[state.pathId]) {
      CAGE_FILE_OWNER = owner;
      return colors;
    }
    const path = RULES[state.vehicle.org].paths[state.pathId];
    path.elements.forEach((elm) => {
      const answer = getAnswer(elm.id);
      const value = answer && answer.value;
      if (!value) return;
      const claim = (map) => Object.keys(map).forEach((f) => { owner[f] = elm.id; });

      if (elm.id === "main_structure_layout") {
        const map = baseStructureColors(value);
        if (map) { Object.assign(colors, map); claim(map); }
        return;
      }
      if (elm.id === "main_structure_present" || elm.id === "base_structure_present") {
        if (value === "yes") { const map = baseStructureColors("253-3"); Object.assign(colors, map); claim(map); }
        return;
      }
      // "Other design" (main_structure_layout === "none") builds its base
      // structure up from separate lateral/transverse answers instead of
      // the single 253-1/253-2/253-3 choice -- reusing the exact same
      // parts/band-split as the identified 253-1 structure once transverse
      // members are also confirmed present.
      if (elm.id === "lateral_rollbars_other") {
        if (value === "253-3") {
          // Full-length half rollbar, same as the identified 253-3 structure.
          colors["Front left lateral.stl"] = CAGE_COLOR.side;
          colors["Front right lateral.stl"] = CAGE_COLOR.side;
          claim({ "Front left lateral.stl": 1, "Front right lateral.stl": 1 });
        } else if (value === "253-1") {
          // Stops at the windshield top by itself -- the reach-back zone
          // above that (x>145) only becomes a real bar once transverse
          // members are added, so it's shown muted (not the same gold as
          // the confirmed pillar) until then, rather than looking
          // identical to 253-3's full-length bar.
          const transVal = getAnswer("transverse_members_253_1").value;
          const reachBackColor = transVal === "3-bars" || transVal === "halo" ? CAGE_COLOR.member : "#555a60";
          colors["Front left lateral.stl"] = { axis: "x", min: 145, max: 999, inside: reachBackColor, outside: CAGE_COLOR.side };
          colors["Front right lateral.stl"] = { axis: "x", min: 145, max: 999, inside: reachBackColor, outside: CAGE_COLOR.side };
          claim({ "Front left lateral.stl": 1, "Front right lateral.stl": 1 });
        }
        return;
      }
      if (elm.id === "transverse_member_253_3") {
        if (value === "yes") { colors["Transverse member.stl"] = CAGE_COLOR.member; owner["Transverse member.stl"] = elm.id; }
        return;
      }
      if (elm.id === "transverse_members_253_1") {
        if (value === "3-bars" || value === "halo") { colors["Transverse member.stl"] = CAGE_COLOR.member; owner["Transverse member.stl"] = elm.id; }
        return;
      }

      const rule = ITEM_PART_RULES[elm.id];
      if (!rule) return;
      const result = rule(value, answer);
      if (!result) return;
      result.files.forEach((f) => { colors[f] = (result.colors && result.colors[f]) || result.color; owner[f] = elm.id; });
    });
    // Mounting feet aren't gated by a single per-element value the main
    // loop above can see (their answers live per-cell under
    // "mounting_feet_design__<row>__design"), so each foot is resolved
    // separately here. Once a design is picked: "multiplane_box" (253-54)
    // swaps the flat plate for the placeholder cube; "double_plane" (253-53)
    // keeps the flat plate AND adds the rotated duplicate plate;
    // "multiplane_rocker" (253-55/56) is a second 253-53 step on top, so it
    // shows all four (real plate + fold + rocker base + rocker fold); every
    // other design just shows the flat plate alone -- unused parts stay
    // hidden either way. Before anything is answered, this previews 253-50
    // (the plain single-plane plate, the simplest/most common design)
    // ghosted -- hiding the other designs' extra geometry so only the one
    // real plate mesh ghosts, rather than every possible design's parts
    // (box/double-plane/rocker) all overlapping as ghosts at once.
    FOOT_LOCATIONS.forEach(({ row, plateFile }) => {
      const cubeFile = footCubeFile(row);
      const doubleFile = doublePlaneFile(row);
      const rockerBase = rockerBaseFile(row);
      const rockerFold = rockerFoldFile(row);
      const design = getAnswer("mounting_feet_design__" + row + "__design").value;
      if (!design || design === "none") {
        colors[cubeFile] = "hidden";
        colors[doubleFile] = "hidden";
        colors[rockerBase] = "hidden";
        colors[rockerFold] = "hidden";
        return;
      }
      if (design === "multiplane_box") {
        colors[plateFile] = "hidden";
        colors[doubleFile] = "hidden";
        colors[rockerBase] = "hidden";
        colors[rockerFold] = "hidden";
        colors[cubeFile] = CAGE_COLOR.foot;
        owner[cubeFile] = "mounting_feet_design";
      } else if (design === "double_plane" || design === "multiplane_rocker") {
        colors[cubeFile] = "hidden";
        colors[plateFile] = CAGE_COLOR.foot;
        colors[doubleFile] = CAGE_COLOR.foot;
        owner[plateFile] = "mounting_feet_design";
        owner[doubleFile] = "mounting_feet_design";
        if (design === "multiplane_rocker") {
          colors[rockerBase] = CAGE_COLOR.foot;
          colors[rockerFold] = CAGE_COLOR.foot;
          owner[rockerBase] = "mounting_feet_design";
          owner[rockerFold] = "mounting_feet_design";
        } else {
          colors[rockerBase] = "hidden";
          colors[rockerFold] = "hidden";
        }
      } else {
        colors[cubeFile] = "hidden";
        colors[doubleFile] = "hidden";
        colors[rockerBase] = "hidden";
        colors[rockerFold] = "hidden";
        colors[plateFile] = CAGE_COLOR.foot;
        owner[plateFile] = "mounting_feet_design";
      }
    });

    // A-pillar (253-15) tube: continuous vs 2-bar are mutually exclusive
    // alternate geometries (real tube + their own gusset sets), not
    // independently-claimable parts, so they're resolved here rather than
    // through ITEM_PART_RULES. Before anything is answered, this previews
    // the continuous (single-bar) build ghosted -- the common/simpler case
    // -- rather than hiding the whole area until a choice is made; once
    // answered, the chosen build's real geometry lights up and the other
    // build's tube + gussets are explicitly hidden (not just left to
    // default-ghost, which would otherwise clutter both builds together).
    // Each side on its own: it can be built differently (aPillarSideDesign).
    const aPillarValue = getAnswer("a_pillar_reinforcement").value;
    ["left", "right"].forEach((side) => {
      const mine = (files) => files.filter((f) => aPillarFileSide(f) === side);
      const design = aPillarSideDesign(aPillarValue, side);
      if (design === "none") {
        // No 253-15 at all: neither build, nor their gussets.
        mine(APILLAR_FILES.concat(APILLAR_2PIECE_FILES, APILLAR_SIDE_GUSSET_FILES, APILLAR_2PC_GUSSET_FILES)).forEach((f) => { colors[f] = "hidden"; });
      } else if ((design || "continuous") === "continuous") {
        mine(APILLAR_2PIECE_FILES.concat(APILLAR_2PC_GUSSET_FILES)).forEach((f) => { colors[f] = "hidden"; });
        if (design === "continuous") mine(APILLAR_FILES).forEach((f) => { colors[f] = CAGE_COLOR.aPillar; owner[f] = "a_pillar_reinforcement"; });
      } else {
        mine(APILLAR_FILES.concat(APILLAR_SIDE_GUSSET_FILES)).forEach((f) => { colors[f] = "hidden"; });
        mine(APILLAR_2PIECE_FILES).forEach((f) => { colors[f] = CAGE_COLOR.aPillar; owner[f] = "a_pillar_reinforcement"; });
      }
    });

    // Gusset design: "Gusset design" table (rules-data.js) drives whether
    // each gusset shows at all -- Taco and Single plate both use the same
    // modeled shape for now (see CAGE_COLOR comment), so the only thing the
    // design choice changes here is the color tint, not which file shows.
    //
    // gussetJunctionRows() is dynamic -- rows can disappear when an upstream
    // answer changes (e.g. switching roof_bars away from 253-12, or 253-15
    // from "2 bars" back to "1 continuous bar"). A row's allowed options can
    // also narrow (restrictOptionIds) after an answer was already stored
    // under a since-removed option (e.g. an A-pillar/253-15 gusset saved as
    // "single_plate" back when that was still offered, now taco-only). In
    // both cases the raw stored answer alone doesn't reflect reality
    // anymore, so every lookup here is checked against the row's current
    // definition -- a row that's gone, or a value no longer in its current
    // restrictOptionIds, reads as ghost/unanswered rather than keeping its
    // stale color forever.
    const gussetRowsById = gussetDesignRows(path);
    function gussetDesignColor(row) {
      const design = gussetDesign(gussetRowsById, row);
      if (design === "taco" || design === "bend_straight" || design === "bend_curved") return CAGE_COLOR.gussetTaco;
      if (design === "single_plate") return CAGE_COLOR.gussetSinglePlate;
      return null;
    }
    activeGussetLocations().forEach(({ row, file }) => {
      const color = gussetDesignColor(row);
      if (!color) return;
      colors[file] = color;
      owner[file] = "gusset_design";
    });

    // Roof corner gussets: independent presence toggles (not routed through
    // the shared "Gusset design" table above, since these are optional
    // supplementary plates rather than a required junction with a design
    // choice) -- see ROOF_CORNER_GUSSET_LOCATIONS.
    ROOF_CORNER_GUSSET_LOCATIONS.forEach(({ row, file }) => {
      if (getAnswer("roof_corner_gussets__" + row + "__present").value === "yes") {
        colors[file] = roofCornerDesign(row) === "taco" ? CAGE_COLOR.gussetTaco : CAGE_COLOR.gussetSinglePlate;
        owner[file] = "roof_corner_gussets";
      }
    });

    // Fallback ownership so ghost (unconfirmed) bars are clickable too --
    // see possibleFilesForElement()'s comment. Only fills in files nothing
    // above already claimed, so it never overrides a real, confirmed owner.
    function claimUnowned(files, elmId) { files.forEach((f) => { if (!owner[f]) owner[f] = elmId; }); }
    claimUnowned(["Front left lateral.stl", "Front right lateral.stl", "Main rollbar.stl"], "main_structure_layout");
    claimUnowned(["Transverse member.stl"], getAnswer("main_structure_layout").value === "253-1" ? "transverse_members_253_1" : "transverse_member_253_3");
    claimUnowned(APILLAR_FILES.concat(APILLAR_2PIECE_FILES), "a_pillar_reinforcement");
    // "253-26,27 harness bar.stl" is also reused by main_hoop_diagonals'
    // "1 horizontal bar" option (same physical tube) -- claimed explicitly
    // here, before the generic per-element loop below, so a ghost click on
    // it jumps to the harness bar's own section (its primary identity)
    // rather than main_hoop_diagonals, which would otherwise win the claim
    // purely because it happens to appear earlier in path.elements.
    claimUnowned(["253-26,27 harness bar.stl"], "harness_bar_present");
    FOOT_LOCATIONS.forEach(({ plateFile }) => claimUnowned([plateFile], "mounting_feet_design"));
    activeGussetLocations().forEach(({ row, file }) => {
      if (gussetRowsById && !gussetRowsById.has(row)) return; // not a currently real/visible row
      claimUnowned([file], "gusset_design");
    });
    ROOF_CORNER_GUSSET_LOCATIONS.forEach(({ file }) => claimUnowned([file], "roof_corner_gussets"));
    path.elements.forEach((elm) => {
      const rule = ITEM_PART_RULES[elm.id];
      if (!rule) return;
      claimUnowned(possibleFilesForElement(elm, rule), elm.id);
    });

    // AI photo-analysis suggestion preview: while a suggestion's checkbox is
    // checked (not yet applied -- see renderPictureComparePanel), highlight
    // the bar(s) it refers to so it's obvious which bar a suggestion means
    // before accepting it. Overrides whatever color that file would
    // otherwise have, since this is a transient preview, not a real answer.
    // Suppressed while a picture's own "Edit rollcage elements" mode is
    // active -- state.aiAnalysis.accepted is GLOBAL (shared across every
    // picture's aggregated suggestions, not scoped to whichever picture is
    // currently being tagged), so a box left checked from reviewing one
    // picture would otherwise keep highlighting that element's bars while
    // tagging a completely different picture, looking like its tags had
    // carried over even though pictureSelectMode.selected itself is empty.
    const acceptedIds = state.pictureSelectMode ? [] : Object.keys(state.aiAnalysis.accepted).filter((id) => state.aiAnalysis.accepted[id] === "pictures");
    if (acceptedIds.length) {
      const suggestionsById = new Map(aggregatePictureTags().filter((s) => s.value).map((s) => [s.elementId, s]));
      acceptedIds.forEach((elementId) => {
        const s = suggestionsById.get(elementId);
        if (!s) return;
        filesForElementValue(s.elementId, s.value).forEach((f) => { colors[f] = CAGE_COLOR.aiPreview; });
      });
    }

    // Picture "Edit rollcage elements" mode: highlight exactly the files for
    // each tagged element's OWN specific value (via filesForElementValue),
    // not every file sharing that element's category ownership -- the
    // `owner` map above deliberately claims every alternate/unchosen design
    // under the same elementId too (so ghost bars stay clickable before
    // anything is answered), so highlighting by owner alone would light up
    // every candidate roof/door bar design at once instead of just the one
    // actually tagged. A tag with no known value (an element tagged before
    // it had a checklist answer) highlights nothing -- there's no single
    // "correct" shape to show yet.
    // Marking (or viewing) an event's rollcage damage: only the damaged
    // parts show, in red, everything else ghosted -- same idea as picture
    // tagging below.
    // (Viewing: only while that entry still has parts marked -- an event
    // whose damage was unticked or emptied shows the cage as usual.)
    const viewed = state.damageViewEventId && state.events.find((x) => x.id === state.damageViewEventId);
    const viewedFiles = viewed && viewed.damage && viewed.damage.present && (viewed.damage.files || []).length ? new Set(viewed.damage.files) : null;
    const damageFiles = state.damageSelectMode ? state.damageSelectMode.files : viewedFiles;
    const markedEntry = state.damageSelectMode ? state.events.find((x) => x.id === state.damageSelectMode.eventId) : viewed;
    const markColor = markedEntry && logKind(markedEntry) !== "event" ? CAGE_COLOR.statusPass : CAGE_COLOR.damage;
    // Only the parts this cage has (those with a color now) show, dimmed;
    // every other possible part is hidden, and so are the occupants (each
    // mannequin is one mesh with its seat).
    if (damageFiles) {
      const all = window.CageView && window.CageView.getAllFiles ? window.CageView.getAllFiles() : Object.keys(colors);
      all.forEach((f) => {
        if (!colors[f] || colors[f] === "hidden" || DRIVER_FILES.indexOf(f) !== -1 || CODRIVER_FILES.indexOf(f) !== -1) colors[f] = "hidden";
        else delete colors[f];
      });
      damageFiles.forEach((f) => { colors[f] = markColor; });
    }
    // Only this picture's own tags show -- every other colored bar (the
    // checklist's answers) goes back to a ghost, so the model shows what's
    // visible in this photo, not the whole cage plus the tags on top.
    // "hidden" parts stay hidden (alternate/virtual geometry that isn't
    // part of any design shown), and the occupants keep their colors.
    if (state.pictureSelectMode) {
      Object.keys(colors).forEach((f) => {
        if (colors[f] === "hidden" || DRIVER_FILES.indexOf(f) !== -1 || CODRIVER_FILES.indexOf(f) !== -1) return;
        delete colors[f];
      });
      // Every gusset is clickable while tagging, even one the checklist's
      // current designs leave out -- a photo showing it is the evidence.
      GUSSET_FILE_TO_ROW.forEach((row, f) => { if (colors[f] === "hidden") delete colors[f]; });
      const editedPicture = state.pictures.find((p) => p.id === state.pictureSelectMode.pictureId);
      state.pictureSelectMode.selected.forEach((tag, elementId) => {
        // A tagged foot shows its tagged design's parts only (not the
        // answered design's), as each design is drawn with different parts.
        const footRow = footTagRow(elementId);
        const loc = footRow && FOOT_LOCATIONS.find((l) => l.row === footRow);
        if (loc) [loc.plateFile, footCubeFile(footRow), doublePlaneFile(footRow), rockerBaseFile(footRow), rockerFoldFile(footRow)].forEach((f) => { colors[f] = "hidden"; });
        const color = pictureTagColor(pictureTagConfidence(editedPicture, elementId, tag));
        filesForElementValue(elementId, tag.value, tag.extra).forEach((f) => { colors[f] = color; });
      });
    }

    // A half rollcage has nothing in front of the main rollbar at all --
    // hide every file that isn't part of the main rollbar/backstay
    // structure, so it's visually obvious those bars simply aren't an
    // option here rather than leaving them ghosted as if they were still a
    // design choice to make. What stays is derived from the questions still
    // SHOWN for a half cage (each visible element's every possible design,
    // via possibleFilesForElement) rather than a fixed list -- a fixed list
    // used to drop every optional bar (253-18/19, harness bars, 253-30...)
    // and the non-X main-hoop/backstay designs, even though those are all
    // still valid choices here. The front-structure questions hide
    // themselves via their own showIf, so their bars go with them.
    if (getAnswer("main_structure_layout").value === "half-rollcage") {
      const keepFiles = ["Main rollbar.stl"].concat(BACKSTAY_FILES);
      path.elements.forEach((elm) => {
        const rule = ITEM_PART_RULES[elm.id];
        if (!rule || !elementVisible(elm)) return;
        keepFiles.push(...possibleFilesForElement(elm, rule));
      });
      GUSSET_LOCATIONS.forEach(({ row, file }) => {
        if (/^(main_hoop_diag_|backstay_diag_|b_pillar_)/.test(row)) keepFiles.push(file);
      });
      ["main_hoop_left", "main_hoop_right", "backstay_left", "backstay_right"].forEach((row) => {
        const loc = FOOT_LOCATIONS.find((f) => f.row === row);
        if (loc) keepFiles.push(loc.plateFile);
        keepFiles.push(footCubeFile(row), doublePlaneFile(row), rockerBaseFile(row), rockerFoldFile(row));
      });
      const keep = new Set(keepFiles);
      const allFiles = window.CageView && window.CageView.getAllFiles ? window.CageView.getAllFiles() : Object.keys(colors);
      allFiles.forEach((file) => {
        if (DRIVER_FILES.indexOf(file) !== -1 || CODRIVER_FILES.indexOf(file) !== -1) return;
        if (!keep.has(file)) colors[file] = "hidden";
      });
    }
    // The WRC27 cage: its middle hoop, and 253-14 as its 4 half bars (in
    // place of the 2 whole ones) with the front V.
    if (isWrc27Cage()) {
      colors[WRC27_HOOP_FILE] = CAGE_COLOR.main;
      owner[WRC27_HOOP_FILE] = "main_structure_layout";
      // (its feet: the main hoop's design -- the plate as the main hoop's is drawn, and its other parts)
      WRC27_FOOT_FILES.forEach((f) => { colors[f] = colors["Foot main rollbar " + (/left/.test(f) ? "left" : "right") + ".stl"] || "hidden"; owner[f] = "mounting_feet_design"; });
      WRC27_FOOT_EXTRAS.forEach(([src, f]) => { colors[f] = colors[src] || "hidden"; owner[f] = "mounting_feet_design"; });
      // (253-22's tip gussets with a 253-22)
      // (those on 253-14 and its V with 253-14; 253-22's with a 253-22)
      const roof14 = getAnswer("roof_bars").value === "253-14";
      WRC27_GUSSET_FILES.filter((f) => /lateral/.test(f) || (/crossing|V tip|253-14 tip/.test(f) && roof14) || (/253-22/.test(f) && getAnswer("backstay_diagonals").value === "253-22")).forEach((f) => { colors[f] = CAGE_COLOR.gussetTaco; });
      ["left", "right"].forEach((side) => {
        // (253-7's top gussets, each side of the diagonal whose top end is on this side -- with that diagonal)
        const diag = side === "left" ? MAIN_DIAG_TOP_LEFT_FILE : MAIN_DIAG_TOP_RIGHT_FILE;
        if (colors[diag] && colors[diag] !== "hidden") ["253-7 top across", "253-7 top leg"].forEach((k) => { colors["WRC27 gusset " + k + " " + side + ".stl"] = CAGE_COLOR.gussetTaco; });
        // (the roof's front corner gusset as 2, each side of 253-14's front bar, in its design's color)
        const corner = "Roof corner gusset front " + side + ".stl";
        if (getAnswer("roof_bars").value === "253-14" && colors[corner] && colors[corner] !== "hidden") {
          ["roof corner outer", "roof corner inner"].forEach((k) => { colors["WRC27 gusset " + k + " " + side + ".stl"] = colors[corner]; });
          colors[corner] = "hidden";
        }
      });
      if (getAnswer("roof_bars").value === "253-14") {
        ["Roof bar 253-14 left.stl", "Roof bar 253-14 right.stl"].forEach((f) => { colors[f] = "hidden"; });
        WRC27_ROOF_FILES.forEach((f) => { colors[f] = CAGE_COLOR.roofBar; owner[f] = "roof_bars"; });
      }
    }

    CAGE_FILE_OWNER = owner;
    // (Part 9 too: its tests are drawn in tube sizes -- the model in the same primary/secondary colors)
    if (state.activeTab === 2 || state.activeTab === LOAD_TEST_PHASE) return applyTubingClassificationView(colors, state.activeTab === LOAD_TEST_PHASE);
    if (state.activeTab === WELDS_PHASE || state.activeTab === INSTALLATION_PHASE) return applyPart3View(colors);
    return colors;
  }

  // The live cage model panel is position:sticky at the top of the page
  // (see style.css) so it visually sits on top of whatever content scrolls
  // to y=0 -- plain scrollIntoView({block:"start"|"center"}) doesn't know
  // about that overlay and can land a target right underneath it. Scroll
  // manually instead, offset by the panel's current on-screen height (which
  // varies: collapsed via "Hide", or the row not existing on a path with no
  // 3D model).
  function scrollBelowViewer(target, opts) {
    const center = opts && opts.center;
    const panelEl = document.querySelector(".cage-viewer-row");
    const stickyHeight = panelEl ? panelEl.getBoundingClientRect().height : 0;
    const rect = target.getBoundingClientRect();
    const margin = 12;
    const top = center
      ? window.pageYOffset + rect.top - stickyHeight - Math.max(margin, (window.innerHeight - stickyHeight - rect.height) / 2)
      : window.pageYOffset + rect.top - stickyHeight - margin;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  // scrollBelowViewer for a page still filling in: a just-opened logbook's
  // photos load after it's drawn, each redrawing the page and pushing what
  // comes after them further down. So for a couple of seconds the target
  // (found again each time: a redraw replaces it) is put back in place
  // whenever it has moved -- until the person scrolls themselves.
  function scrollBelowViewerSettled(find, opts) {
    const first = find();
    if (!first) return;
    scrollBelowViewer(first, opts);
    let stopped = false;
    const stop = () => { stopped = true; };
    const events = ["wheel", "touchstart", "keydown", "mousedown"];
    events.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
    let lastTop = null, n = 0;
    const check = () => {
      const target = find();
      if (stopped || !target || ++n > 12) { events.forEach((e) => window.removeEventListener(e, stop)); return; }
      const top = window.pageYOffset + target.getBoundingClientRect().top;
      if (lastTop != null && Math.abs(top - lastTop) > 20) scrollBelowViewer(target, opts);
      lastTop = top;
      setTimeout(check, 250);
    };
    setTimeout(check, 250);
  }

  // Briefly outlines an element so a click lands somewhere obvious even
  // when it's not obvious from the scroll alone that anything changed.
  function flashEl(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth; // force reflow so re-clicking the same bar restarts the animation
    el.classList.add(cls);
  }
  function flashRow(rowEl) { flashEl(rowEl, "row-flash"); }
  function flashCard(cardEl) { flashEl(cardEl, "card-flash"); }

  // Jumps the checklist to a design-choice card: switches to Part 1 (every
  // clickable bar's owner lives there), expands it if it had been
  // auto-collapsed, scrolls it into view below the sticky model panel, and
  // flashes it the same way a clicked table row flashes.
  function jumpToSection(elmId) {
    state.activeTab = 1;
    state.expandedIds[elmId] = true;
    render();
    const target = document.getElementById("section-" + elmId);
    if (!target) return;
    scrollBelowViewer(target);
    flashCard(target);
  }
  // General-purpose version of jumpToSection for the Logbook/results panel's
  // "Failing"/"Needs verification"/"Advisory" lists -- those can point at an
  // element from ANY part (installation constraints, welds, seats/belts...),
  // not just Part 1's design choices, so unlike jumpToSection this looks up
  // the element's own real phase (elementPhase) rather than assuming Part 1.
  function jumpToElementSection(elmId) {
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    const elm = path && path.elements.find((e) => e.id === elmId);
    if (!elm) return;
    state.activeTab = elementPhase(elm);
    state.expandedIds[elmId] = true;
    render();
    const target = document.getElementById("section-" + elmId);
    if (!target) return;
    scrollBelowViewer(target);
    flashCard(target);
  }

  // A safety-score row's link (see computeSafetyScoreRows' addRow target):
  // an element's own section, or a specific row of a table element (a
  // gusset or mounting foot) -- switching to whichever Part that element
  // lives in first. Falls back to the element's card if the row isn't on
  // screen.
  function jumpToSafetyTarget(target) {
    if (!target) return;
    if (target.vehicleField) { jumpToVehicleField(target.vehicleField); return; }
    if (!target.rowId) { jumpToElementSection(target.elementId); return; }
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    const elm = path && path.elements.find((e) => e.id === target.elementId);
    if (!elm) return;
    state.activeTab = elementPhase(elm);
    state.expandedIds[target.elementId] = true;
    render();
    const rowEl = document.getElementById("row-" + target.elementId + "__" + target.rowId);
    const cardEl = document.getElementById("section-" + target.elementId);
    const dest = rowEl || cardEl;
    if (!dest) return;
    scrollBelowViewer(dest, { center: !!rowEl });
    if (rowEl) flashRow(rowEl);
    else flashCard(cardEl);
  }

  // Part 2's single shared "Tube classification" table has one row per bar
  // (see doorBarTubeRows()/roofBarTubeRows() and FILE_TO_TUBE_ROW), so
  // clicking a bar while already on Part 2 scrolls to and flashes that row
  // instead of switching to Part 1's design-choice card -- a band-split
  // file (see tubeRowSplitBand) covers 2 rows on one mesh, so both flash.
  // A table row's card may have been collapsed (once complete) -- its rows
  // aren't on the page then, so it's expanded (and re-rendered) first.
  function expandTableCard(elmId) {
    if (state.expandedIds[elmId] === true) return;
    state.expandedIds[elmId] = true;
    render();
  }
  function jumpToTubeRow(file) {
    const band = tubeRowSplitBand(file);
    const row = fileTubeRow(file);
    const rowIds = band ? [band.insideRow, band.outsideRow] : row ? [row] : [];
    if (!rowIds.length) return;
    expandTableCard("tubing_bar_classification");
    let first = null;
    rowIds.forEach((rowId) => {
      const rowEl = document.getElementById("row-tubing_bar_classification__" + rowId);
      if (!rowEl) return;
      if (!first) first = rowEl;
      flashRow(rowEl);
    });
    if (first) scrollBelowViewer(first, { center: true });
  }

  // "Mounting feet design" is a table (one row per foot), same situation as
  // Part 2's tube classification table -- so a clicked foot's plate/cube/
  // double-plane mesh flashes its own row instead of just expanding the
  // (already-always-expanded) table card the way jumpToSection would.
  function footRowForFile(file) {
    const loc = FOOT_LOCATIONS.find((l) => file === l.plateFile || file === footCubeFile(l.row) ||
      file === doublePlaneFile(l.row) || file === rockerBaseFile(l.row) || file === rockerFoldFile(l.row));
    return loc ? loc.row : null;
  }
  function jumpToFootRow(row) {
    state.activeTab = 1;
    state.expandedIds.mounting_feet_design = true;
    render();
    const rowEl = document.getElementById("row-mounting_feet_design__" + row);
    if (!rowEl) return;
    scrollBelowViewer(rowEl, { center: true });
    flashRow(rowEl);
  }
  // Same idea as jumpToFootRow, but for Part 2's own "Mounting plate size"
  // table -- stays on Part 2 (that table is already on screen) instead of
  // switching to Part 1's design table.
  function jumpToFootSizeRow(row) {
    expandTableCard("mounting_feet_size");
    const rowEl = document.getElementById("row-mounting_feet_size__" + row);
    if (!rowEl) return;
    scrollBelowViewer(rowEl, { center: true });
    flashRow(rowEl);
  }
  // Same idea as footRowForFile/jumpToFootRow, for the "Gusset design" table.
  function gussetRowForFile(file) {
    const loc = GUSSET_LOCATIONS.find((l) => file === l.file);
    return loc ? loc.row : null;
  }
  function jumpToGussetRow(row) {
    state.activeTab = 1;
    state.expandedIds.gusset_design = true;
    render();
    const rowEl = document.getElementById("row-gusset_design__" + row);
    if (!rowEl) return;
    scrollBelowViewer(rowEl, { center: true });
    flashRow(rowEl);
  }

  // Same idea as jumpToTubeRow, for Part 3's weld/junction-distance tables
  // -- a single click while already on Part 3 flashes the specific row(s)
  // that bar owns and stays put, instead of falling through to
  // jumpToSection's Part-1 switch. This matters even in weld VIEW: since
  // cage_view.js's own double-click detection is 2 single clicks within a
  // window (see pickPart's isDouble check), every double-click's first tap
  // fires this handler too -- without it, that first click used to jump
  // straight back to Part 1 before the second tap could ever land.
  // Returns true if it handled the click (so the caller skips its own
  // fallback), false if this file has no Part 3 row to jump to.
  // The base-structure pillar tubes -- see resolvePart3WeldTarget, which
  // shares this same map so a double-click/hover and a single-click jump
  // can never disagree about a pillar's own weld point(s).
  const PILLAR_TUBE_POINTS = {
    "Front left lateral.stl": [
      { elementId: "mounting_feet_tube_welds", rowId: "front_left" },
      { elementId: "lateral_main_hoop_welds", rowId: "lateral_left" },
    ],
    "Front right lateral.stl": [
      { elementId: "mounting_feet_tube_welds", rowId: "front_right" },
      { elementId: "lateral_main_hoop_welds", rowId: "lateral_right" },
    ],
    // Verified from real vertex positions: low-X end is near the main
    // rollbar (top junction), high-X end is near the backstay's own foot
    // (bottom) -- order must run low-to-high X to match.
    "Left backstay.stl": [
      { elementId: "backstay_main_hoop_welds", rowId: "backstay_left" },
      { elementId: "mounting_feet_tube_welds", rowId: "backstay_left" },
    ],
    "Right backstay.stl": [
      { elementId: "backstay_main_hoop_welds", rowId: "backstay_right" },
      { elementId: "mounting_feet_tube_welds", rowId: "backstay_right" },
    ],
    "Main rollbar.stl": [
      { elementId: "mounting_feet_tube_welds", rowId: "main_hoop_left" },
      { elementId: "mounting_feet_tube_welds", rowId: "main_hoop_right" },
    ],
  };
  // Junctions-mode equivalent of PILLAR_TUBE_POINTS above -- a bar's weld
  // points and its junction-DISTANCE points aren't necessarily the same
  // locations or count, so this is tracked separately rather than reusing
  // PILLAR_TUBE_POINTS. A backstay's own point list depends on which roof
  // bar / backstay diagonal designs are actually picked (up to 5: lateral,
  // 253-7, roof bar rear, backstay diagonal upper, backstay diagonal
  // lower/253-22 lower -- verified via real vertex positions that these
  // really do cluster into an upper group near the main rollbar and a
  // lower group near the foot, in backstayJunctionPoints() below), so its
  // entry is a function of the current answers instead of a fixed list --
  // resolveJunctionPoints() calls it with getAnswer the same way
  // resolveRows() already does for a table's own rows.
  function backstayJunctionPoints(side) {
    const points = [
      { elementId: "backstay_distance_upper_laterals", rowId: side },
    ];
    if (mainDiagHasEnd("backstay_" + side)) points.push({ elementId: "main_diagonal_distances", rowId: "backstay_" + side });
    const roofVal = getAnswer("roof_bars").value;
    if (roofBarEnds().includes("rear_roof_" + side)) {
      points.push({ elementId: "roof_4_1_distances", rowId: "rear_roof_" + side });
    }
    // "Rear diagonal 1.stl" (253-20, or one leg of 253-21) contributes an
    // upper point on the left, a lower point on the right; "Rear diagonal
    // 2.stl" (253-20-right, or the other 253-21 leg) is the mirror --
    // verified via real vertex positions, see rear_diag_4_1_distances'
    // own comment in rules-data.js.
    const backstayDiagVal = getAnswer("backstay_diagonals").value;
    if (backstayDiagVal === "253-20" || backstayDiagVal === "253-21-1" || backstayDiagVal === "253-21-2") {
      points.push({ elementId: "rear_diag_4_1_distances", rowId: side === "left" ? "top_rear_diag_left" : "bottom_rear_diag_right" });
    }
    if (backstayDiagVal === "253-20-right" || backstayDiagVal === "253-21-1" || backstayDiagVal === "253-21-2") {
      points.push({ elementId: "rear_diag_4_1_distances", rowId: side === "left" ? "bottom_rear_diag_left" : "top_rear_diag_right" });
    }
    if (roofVal === "253-14" && backstayDiagVal === "253-22") {
      points.push({ elementId: "roof_4_2_distances", rowId: side === "left" ? "bottom_rear_left" : "bottom_rear_right" });
    }
    return points;
  }
  // The transverse member's own 2 ends are each a shared junction: 253-15's
  // own upper corner (windshield_distances' top_left/top_right, always)
  // PLUS whichever roof bar design is active's own front end (roof_4_1_
  // distances or roof_4_2_distances' front_roof_left/right) -- two
  // genuinely independent measurements that happen to land at the same
  // physical spot, unlike a plain PILLAR_TUBE_JUNCTION_POINTS entry where
  // each point is its own separate band segment. Returns [leftGroup,
  // rightGroup] rather than a flat point list so callers can choose
  // whether to treat each end as one combined (worst-of) color/target or
  // list its members separately.
  function transverseMemberJunctionGroups() {
    const roofVal = getAnswer("roof_bars").value;
    const roofDistId = roofBarEnds().length ? ROOF_4_1_DIST_ID : roofVal === "253-14" ? ROOF_4_2_DIST_ID : null;
    const left = [{ elementId: WINDSHIELD_DIST_ID, rowId: "top_left" }];
    const right = [{ elementId: WINDSHIELD_DIST_ID, rowId: "top_right" }];
    const hasFront = (rowId) => roofDistId === ROOF_4_2_DIST_ID || roofBarEnds().includes(rowId);
    if (roofDistId && hasFront("front_roof_left")) left.push({ elementId: roofDistId, rowId: "front_roof_left" });
    if (roofDistId && hasFront("front_roof_right")) right.push({ elementId: roofDistId, rowId: "front_roof_right" });
    return [left, right];
  }
  // 253-14's own rear end is likewise now a group of 2 independent
  // measurements: the same-side "V apex" to 253-22 (top_rear_left/right,
  // unchanged) AND the left/right roof-peak distance (roof_peak, ONE
  // shared row for both sides, same "one row, multiple bars" idea as the
  // V apex itself) -- where left 253-14 meets right 253-14 at the roof's
  // own rear peak.
  function roof14JunctionGroups(side) {
    const front = [{ elementId: ROOF_4_2_DIST_ID, rowId: side === "left" ? "front_roof_left" : "front_roof_right" }];
    const rear = [
      { elementId: ROOF_4_2_DIST_ID, rowId: side === "left" ? "top_rear_left" : "top_rear_right" },
      { elementId: ROOF_4_2_DIST_ID, rowId: "roof_peak" },
    ];
    return [front, rear];
  }
  // Same idea for 253-22's own upper end: the same-side V apex to 253-14
  // (unchanged) AND the left/right rear-diagonal-peak distance
  // (rear_diag_peak) where left 253-22 meets right 253-22.
  function rearDiag22JunctionGroups(side) {
    const top = [
      { elementId: ROOF_4_2_DIST_ID, rowId: side === "left" ? "top_rear_left" : "top_rear_right" },
      { elementId: ROOF_4_2_DIST_ID, rowId: "rear_diag_peak" },
    ];
    const bottom = [{ elementId: ROOF_4_2_DIST_ID, rowId: side === "left" ? "bottom_rear_left" : "bottom_rear_right" }];
    return [top, bottom];
  }
  // Every file whose junction coloring/click-jump/hover needs the
  // "combine multiple independent measurements into one band segment"
  // treatment (groupedJunctionSpec below) rather than a flat point-per-
  // segment list -- each entry returns [group1, group2, ...] the same
  // shape transverseMemberJunctionGroups() does. A function per file (not
  // a fixed array) since which measurements apply depends on the current
  // roof_bars/backstay_diagonals/a_pillar_reinforcement answers.
  const GROUPED_JUNCTION_FILES = {
    "Transverse member.stl": transverseMemberJunctionGroups,
    "Roof bar 253-14 left.stl": () => roof14JunctionGroups("left"),
    "Roof bar 253-14 right.stl": () => roof14JunctionGroups("right"),
    "Rear diagonal 253-22 left.stl": () => rearDiag22JunctionGroups("left"),
    "Rear diagonal 253-22 right.stl": () => rearDiag22JunctionGroups("right"),
  };
  // Junctions-mode coloring for any GROUPED_JUNCTION_FILES entry -- each
  // segment's color is the WORST of however many measurements land there
  // (aggregateColor), since it's a real fail if EITHER measurement at
  // that spot is over 100mm, not just whichever was answered.
  function groupedJunctionSpec(file, groups) {
    const colorForGroup = (g) => aggregateColor(g.map((p) => distanceValueColor(getAnswer(p.elementId + "__" + p.rowId + "__distance").value)));
    return bandSplitOrAggregate(file, groups, colorForGroup, () => aggregateColor(groups.map(colorForGroup)));
  }
  // A lateral has only one real junction (its own top, to the backstay) --
  // a lone point would band-split to nothing and just color the WHOLE
  // mesh solid (see bandSplitOrAggregate), which reads as if the entire
  // lateral were the junction. A leading `{ ghost: true }` placeholder
  // gives it 2 segments instead, low-to-high axis order matching
  // PILLAR_TUBE_POINTS' own [foot, top] order for this same file, so only
  // the top half (near the actual junction) ever colors -- the bottom
  // half has no distance concept and always reads as ghost gray. Click/
  // hover resolution filters ghost points back out (see resolveJunctionPoints
  // callers below) so clicking anywhere on the bar still targets the one
  // real point, rather than doing nothing on the bottom half.
  const PILLAR_TUBE_JUNCTION_POINTS = {
    "Front left lateral.stl": [{ ghost: true }, { elementId: "backstay_distance_upper_laterals", rowId: "left" }],
    "Front right lateral.stl": [{ ghost: true }, { elementId: "backstay_distance_upper_laterals", rowId: "right" }],
    // (a halo cage's front pillars: where they meet the halo)
    "Halo pillar left.stl": [{ ghost: true }, { elementId: "halo_pillar_distances", rowId: "left" }],
    "Halo pillar right.stl": [{ ghost: true }, { elementId: "halo_pillar_distances", rowId: "right" }],
    "Left backstay.stl": () => backstayJunctionPoints("left"),
    "Right backstay.stl": () => backstayJunctionPoints("right"),
  };
  // A PILLAR_TUBE_JUNCTION_POINTS entry can be a static array or a function
  // (see backstayJunctionPoints) -- same "static or dynamic" convention
  // resolveRows() already uses for a table's own rows.
  function resolveJunctionPoints(file) {
    const entry = PILLAR_TUBE_JUNCTION_POINTS[file];
    if (!entry) return null;
    return typeof entry === "function" ? entry() : entry;
  }
  // Junctions-mode equivalent of FOOT_LOCATIONS' own row->design mapping --
  // which of the 6 named feet has a junction-distance concept at all, and
  // which table/row drives it (253-7's lower ends meet the main hoop's own
  // 2 feet; 253-15's lower ends meet the front feet). The 2 backstay feet
  // have no junction-distance concept yet.
  const FOOT_JUNCTION_TARGETS = {
    main_hoop_left: { elementId: "main_diagonal_distances", rowId: "foot_left" },
    main_hoop_right: { elementId: "main_diagonal_distances", rowId: "foot_right" },
    front_left: { elementId: "windshield_distances", rowId: "bottom_left" },
    front_right: { elementId: "windshield_distances", rowId: "bottom_right" },
  };
  // Expands every card involved BEFORE looking up its rows -- a card whose
  // element already has a definitive answer (every row set) auto-collapses
  // (see jumpToSection's own comment), which removes its row-* DOM nodes
  // entirely. Without this, a single click on a bar whose weld was already
  // answered silently found nothing to scroll to: it still returned true
  // (so the Part-1 fallback never ran), but nothing visibly happened.
  function expandThenFindRows(elementIds, lookups) {
    let changed = false;
    elementIds.forEach((id) => { if (!state.expandedIds[id]) { state.expandedIds[id] = true; changed = true; } });
    if (changed) render();
    let first = null;
    lookups.forEach((id) => {
      const rowEl = document.getElementById(id);
      if (!rowEl) return;
      if (!first) first = rowEl;
      flashRow(rowEl);
    });
    if (first) scrollBelowViewer(first, { center: true });
    return !!first;
  }
  // Returns true only when a row was actually found and jumped to -- e.g.
  // the transverse member is colored (and clickable) in the 3D model as
  // soon as its base structure implies it exists, but its OWN weld table
  // stays hidden until its separate Part 1 presence question is answered.
  // Returning false in that case just means the click does nothing --
  // handleCagePartClick no longer falls through to a Part-1 jump for
  // these 2 views, since a bar this can't resolve has no tooltip either
  // (same resolution hover uses via resolvePart3WeldTarget).
  function jumpToWeldRow(file) {
    // Junctions: its own lookups first -- mounting feet, PILLAR_TUBE_POINTS,
    // and gussets have no junction-distance concept (feet/gussets aren't
    // measured against another bar; PILLAR_TUBE_JUNCTION_POINTS covers
    // laterals/backstays instead), so falling into the weld-mode branches
    // below with the wrong table would always find nothing and (before this
    // fix) silently fall through to the Part-1 jump.
    if (state.activeTab === INSTALLATION_PHASE) {
      const junctionPoints = (resolveJunctionPoints(file) || []).filter((p) => !p.ghost);
      if (junctionPoints.length) {
        return expandThenFindRows(junctionPoints.map((p) => p.elementId), junctionPoints.map((p) => "row-" + p.elementId + "__" + p.rowId));
      }
      const footJunction = FOOT_JUNCTION_TARGETS[footRowForFile(file)];
      if (footJunction) {
        return expandThenFindRows([footJunction.elementId], ["row-" + footJunction.elementId + "__" + footJunction.rowId]);
      }
      if (GROUPED_JUNCTION_FILES[file]) {
        const flat = [].concat.apply([], GROUPED_JUNCTION_FILES[file]());
        return expandThenFindRows(flat.map((p) => p.elementId), flat.map((p) => "row-" + p.elementId + "__" + p.rowId));
      }
      const target = part3RowTargetsForFile(file);
      if (!target || !target.distElementId) return false;
      const rowIds = target.distRowIds || target.rowIds;
      return expandThenFindRows([target.distElementId], rowIds.map((rowId) => "row-" + target.distElementId + "__" + rowId));
    }
    const footRow = footRowForFile(file);
    if (footRow) {
      return expandThenFindRows(["mounting_feet_table"], ["row-mounting_feet_table__" + footRow]);
    }
    if (PILLAR_TUBE_POINTS[file]) {
      const points = PILLAR_TUBE_POINTS[file];
      return expandThenFindRows(points.map((p) => p.elementId), points.map((p) => "row-" + p.elementId + "__" + p.rowId));
    }
    const gussetRow = gussetRowForFile(file);
    if (gussetRow) {
      return expandThenFindRows(["gusset_welds"], ["row-gusset_welds__" + gussetRow]);
    }
    const target = part3RowTargetsForFile(file);
    if (!target || !target.weldElementId) return false;
    return expandThenFindRows([target.weldElementId], target.rowIds.map((rowId) => "row-" + target.weldElementId + "__" + rowId));
  }

  // Wired to CageView.onPartClick() -- lets clicking a bar in the live 3D
  // model act as the index into the checklist, instead of a separate table
  // of contents. While on Part 2, this stays on Part 2 and jumps within its
  // own tube classification table (or, for a mounting foot, its plate-size
  // row) rather than switching to Part 1. Same idea on Part 3 -- see
  // jumpToWeldRow. On the normal Part 1 Design view, a bar belonging to a
  // "choice"/"boolean" element (roof bars, door bars, main structure, ...)
  // instead cycles that element's own real answer through every option one
  // click at a time (see elementValueCycle) -- feet/gussets keep their own
  // dedicated per-row jump instead, handled first, below.
  // Double-clicking a bar in the 3D model toggles it on/off directly for
  // "unambiguous" parts (one ghost mesh maps to exactly one answer), or --
  // for parts shared across multiple design choices (door bars, A-pillar
  // continuous vs 2-bar, base structure, roof bars, main hoop/backstay
  // diagonals) -- fills in the single most common design (only if the
  // element is still unanswered, never overwriting an existing choice) and
  // jumps to that section the same way a single click does, so an
  // unusual/non-default design is still one click away to correct.
  //
  // toggleComponent implements the shared "does this side/half currently
  // apply" logic behind every left/right or upper/lower choice (temple bar,
  // windshield reinforcement, 253-17 rear lateral): given the element's
  // current value and the component just double-clicked, decide the new
  // value by adding or removing just that component.
  function toggleComponent(current, thisComp, otherComp, bothValue, noneValue) {
    const hasThis = current === thisComp || current === bothValue;
    const hasOther = current === otherComp || current === bothValue;
    if (hasThis) return hasOther ? otherComp : noneValue;
    return hasOther ? bothValue : thisComp;
  }

  const DOUBLE_CLICK_TOGGLE_MAP = {
    "253-18.stl": { elementId: "rear_transversal_present", kind: "boolean" },
    "253-25 upper left.stl": { elementId: "anti_intrusion_present", kind: "boolean" },
    "253-25 lower left.stl": { elementId: "anti_intrusion_present", kind: "boolean" },
    "253-25 upper right.stl": { elementId: "anti_intrusion_present", kind: "boolean" },
    "253-25 lower right.stl": { elementId: "anti_intrusion_present", kind: "boolean" },
    "253-30 lower main hoop bar.stl": { elementId: "lower_main_hoop_bar_present", kind: "boolean" },
    "253-31 temple bar left.stl": { elementId: "temple_bar_present", kind: "side", side: "left", other: "right" },
    "253-31 temple gusset left.stl": { elementId: "temple_bar_present", kind: "side", side: "left", other: "right" },
    "253-31 temple gusset right.stl": { elementId: "temple_bar_present", kind: "side", side: "right", other: "left" },
    "253-31 windshield gusset left.stl": { elementId: "windshield_reinforcement_present", kind: "side", side: "left", other: "right" },
    "253-31 windshield gusset right.stl": { elementId: "windshield_reinforcement_present", kind: "side", side: "right", other: "left" },
    "253-31 temple bar right.stl": { elementId: "temple_bar_present", kind: "side", side: "right", other: "left" },
    "253-31 windshield left.stl": { elementId: "windshield_reinforcement_present", kind: "side", side: "left", other: "right" },
    "253-31 windshield right.stl": { elementId: "windshield_reinforcement_present", kind: "side", side: "right", other: "left" },
    "253-33 left.stl": { elementId: "front_pillar_reinforcement_present", kind: "side", side: "left", other: "right" },
    "253-33 right.stl": { elementId: "front_pillar_reinforcement_present", kind: "side", side: "right", other: "left" },
    "253-26,27 harness bar.stl": { elementId: "harness_bar_present", kind: "exclusive", value: "253-26-27" },
    "253-28,66 rear harness bar.stl": { elementId: "harness_bar_present", kind: "exclusive", value: "253-28-66" },
    "253-17 left upper.stl": { elementId: "rear_lateral_reinforcement_present", kind: "side", side: "upper", other: "lower" },
    "253-17 right upper.stl": { elementId: "rear_lateral_reinforcement_present", kind: "side", side: "upper", other: "lower" },
    "253-17 left lower.stl": { elementId: "rear_lateral_reinforcement_present", kind: "side", side: "lower", other: "upper" },
    "253-17 right lower.stl": { elementId: "rear_lateral_reinforcement_present", kind: "side", side: "lower", other: "upper" },
  };


  // Mounting foot double-click cycles through plate designs (see
  // MOUNTING_FOOT_DESIGN_OPTIONS) rather than a single toggle, since there
  // are several real options per foot. Front/main-hoop feet sit upright on
  // the floor (single-plane 253-50/51/52 is their simplest, most common
  // design); the backstay feet meet the floor at the backstay's own lean
  // (hingeFace:"tilted" in FOOT_LOCATIONS), which is what 253-57's flat-or-
  // curved plate is specifically for -- 253-50 and 253-55/56 aren't really
  // applicable there, so the rear cycle skips them.
  const FRONT_FOOT_ROWS = new Set(["front_left", "front_right", "main_hoop_left", "main_hoop_right"]);
  const FRONT_FOOT_DESIGN_CYCLE = ["single_plane", "double_plane", "multiplane_box", "multiplane_rocker", ""];
  const REAR_FOOT_DESIGN_CYCLE = ["flat_curved", "double_plane", "multiplane_box", ""];

  const TUBE_SPEC_CYCLE = ["primary", "secondary", ""];

  // Picks which of a bar's several weld-point groups a click at this
  // position along the bar (0-1, from cage_view.js's axisFraction) meant --
  // groups are assumed to run in the same order as they appear along the
  // bar, low fraction to high. Each entry is itself a list of row ids
  // (currently always just one -- every bar's rows are independently
  // clickable). Falls back to the first/only group when there's nothing to
  // disambiguate (single click, or a foot with one weld).
  function nearestRowGroupByFraction(rowGroups, frac) {
    if (!rowGroups.length) return [];
    if (rowGroups.length === 1 || frac == null) return rowGroups[0];
    const idx = Math.min(rowGroups.length - 1, Math.max(0, Math.floor(frac * rowGroups.length)));
    return rowGroups[idx];
  }
  // "front_top_right" -> "Right front top"; a row id with no left/right
  // suffix (the 253-19 rows) is just spaced out and capitalized. Only a
  // fallback for when rowLabelFor() can't find a real table row (there
  // shouldn't normally be one) -- see its own comment.
  function humanizeRowLabel(rowId) {
    const m = rowId.match(/^(.+)_(left|right)$/);
    const words = (m ? m[1] : rowId).split("_").join(" ");
    if (!m) return words.charAt(0).toUpperCase() + words.slice(1);
    return (m[2] === "left" ? "Left " : "Right ") + words;
  }
  // The canonical row label, straight from the checklist table itself
  // (elementId's rows(), the exact same array the Part 1/2/3 table
  // renders from) -- so a hover tooltip or double-click's row name is
  // ALWAYS identical to what the table shows for that same row, never an
  // independently-worded approximation that can drift out of sync with it.
  function rowLabelFor(elementId, rowId) {
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    const elm = path && path.elements.find((e) => e.id === elementId);
    const row = elm && resolveRows(elm) && resolveRows(elm).find((r) => r.id === rowId);
    return row ? row.label : humanizeRowLabel(rowId);
  }
  // What a click at (file, frac) targets in Part 3's Weld view -- shared by
  // the double-click handler (which cycles the answer) and the hover
  // tooltip (which only names it), so a click and the tooltip shown just
  // before it can never disagree about which weld point is meant.
  // keySuffix is "__weld" (Welds view, boolean cells) or "__distance"
  // (Junctions view, length cells) -- everything else about resolving a
  // click/hover position to a row (or 2, for a shared multi-table pillar
  // tube) is identical between the 2 views, just pointed at different
  // tables/columns.
  function resolvePart3WeldTarget(file, frac) {
    if (state.activeTab === INSTALLATION_PHASE) {
      const junctionPoints = (resolveJunctionPoints(file) || []).filter((p) => !p.ghost);
      if (junctionPoints.length) {
        const group = nearestRowGroupByFraction(junctionPoints.map((p) => [p]), frac);
        return { label: group.map((p) => rowLabelFor(p.elementId, p.rowId)).join(" / "), keys: group.map((p) => p.elementId + "__" + p.rowId + "__distance") };
      }
      const footJunction = FOOT_JUNCTION_TARGETS[footRowForFile(file)];
      if (footJunction) {
        return { label: rowLabelFor(footJunction.elementId, footJunction.rowId), keys: [footJunction.elementId + "__" + footJunction.rowId + "__distance"] };
      }
      if (GROUPED_JUNCTION_FILES[file]) {
        const group = nearestRowGroupByFraction(GROUPED_JUNCTION_FILES[file](), frac);
        return { label: group.map((p) => rowLabelFor(p.elementId, p.rowId)).join(" / "), keys: group.map((p) => p.elementId + "__" + p.rowId + "__distance") };
      }
      const target = part3RowTargetsForFile(file);
      if (target && target.distElementId) {
        const rowIds = target.distRowIds || target.rowIds;
        const group = nearestRowGroupByFraction(rowIds.map((r) => [r]), frac);
        return { label: group.map((r) => rowLabelFor(target.distElementId, r)).join(" / "), keys: group.map((r) => target.distElementId + "__" + r + "__distance") };
      }
      return null;
    }
    const weldFootRow = footRowForFile(file);
    if (weldFootRow) {
      return { label: rowLabelFor("mounting_feet_table", weldFootRow), keys: ["mounting_feet_table__" + weldFootRow + "__weld"] };
    }
    // The pillar TUBES themselves -- a separate tube-to-foot weld from the
    // foot plate's own plate-to-chassis weld above (see
    // mounting_feet_tube_welds). A lateral has a SECOND weld point of its
    // own too: its top end, where it welds to the main rollbar (253-3) --
    // a different joint from its own base-to-foot weld, tracked by
    // lateral_main_hoop_welds. Laterals/backstays are one mesh per pillar;
    // the main hoop is one mesh for both legs, so a click picks whichever
    // point it landed nearest, same as any other multi-point bar.
    if (PILLAR_TUBE_POINTS[file]) {
      const points = PILLAR_TUBE_POINTS[file];
      const group = nearestRowGroupByFraction(points.map((p) => [p]), frac);
      return { label: group.map((p) => rowLabelFor(p.elementId, p.rowId)).join(" / "), keys: group.map((p) => p.elementId + "__" + p.rowId + "__weld") };
    }
    // Gussets: the "Gusset welds" table, whose rows already
    // mirror GUSSET_LOCATIONS 1:1, one mesh per row, so no band-split/
    // nearest-fraction logic is needed here -- just its own "weld" cell.
    const gussetRow = gussetRowForFile(file);
    if (gussetRow) {
      return { label: rowLabelFor("gusset_welds", gussetRow), keys: ["gusset_welds__" + gussetRow + "__weld"] };
    }
    // Every other weld-tracked bar: part3RowTargetsForFile already lists
    // that file's own weld points (2 for most crossing-cut bars, more for
    // windshield/roof/253-9's cut leg) -- pick whichever one the click
    // landed nearest, not the whole bar in lockstep. Each row is its own
    // independently colored segment, so it's its own independently
    // clickable zone too.
    const target = part3RowTargetsForFile(file);
    if (target && target.weldElementId && target.rowIds.length) {
      const group = nearestRowGroupByFraction(target.rowIds.map((r) => [r]), frac);
      return { label: group.map((r) => rowLabelFor(target.weldElementId, r)).join(" / "), keys: group.map((r) => target.weldElementId + "__" + r + "__weld") };
    }
    return null;
  }
  function handleCagePartDoubleClick(file, frac) {
    if (state.damageSelectMode) return; // single clicks toggle there
    // Picture "Edit rollcage elements" mode: double-click toggles a sill
    // bar on/off for whichever door bar design is CURRENTLY tagged there --
    // a sill bar is an extra sub-toggle on the door_bars_left/right answer
    // itself (extraFields, see rules-data.js), not a design of its own, so
    // it can't be reached by cycling through door_bars_left/right's own
    // option list. Only offered when the tagged design actually has that
    // sub-toggle (253-9 variants, 253-10, "single-bar" identification --
    // 253-11/nascar already include an equivalent bar; extraFieldApplies
    // reads the exact same showIf the checklist's own sill-bar field uses,
    // so this can never drift out of sync with it). No-op for anything
    // else, rather than falling through to the normal default-fill/cycle
    // behavior below, which would change a real checklist answer.
    if (state.pictureSelectMode) {
      const tag = resolvePictureTagForFile(file);
      if (!tag) return;
      const path = RULES[state.vehicle.org].paths[state.pathId];
      const elm = path.elements.find((e) => e.id === tag.elementId);
      const sillField = elm && elm.extraFields && elm.extraFields.find((f) => f.key === "sill_bar");
      if (!sillField) return;
      const selected = state.pictureSelectMode.selected;
      const current = selected.get(tag.elementId);
      if (!current || !current.value || !extraFieldApplies(sillField, current.value)) return;
      const hasSill = current.extra && current.extra.sill_bar === "yes";
      selected.set(tag.elementId, { value: current.value, extra: hasSill ? {} : { sill_bar: "yes" } });
      render();
      return;
    }
    // Part 2 (Tubing sizes & materials): double-click cycles that bar's own
    // primary/secondary tubing spec instead of anything Part-1-related --
    // matches how a single click already jumps to the tube-classification
    // row instead of the design-choice section while this tab is active.
    // A band-split file (one mesh, two classification rows -- see
    // tubeRowSplitBand) cycles both rows together, in lockstep.
    if (state.activeTab === 2) {
      const band = tubeRowSplitBand(file);
      const row = fileTubeRow(file);
      const rowIds = band ? [band.insideRow, band.outsideRow] : row ? [row] : [];
      if (!rowIds.length) return;
      const current = getAnswer("tubing_bar_classification__" + rowIds[0] + "__spec").value;
      const next = TUBE_SPEC_CYCLE[(TUBE_SPEC_CYCLE.indexOf(current) + 1) % TUBE_SPEC_CYCLE.length];
      rowIds.forEach((rowId) => setAnswer("tubing_bar_classification__" + rowId + "__spec", { value: next }));
      return;
    }
    // Welds part: double-click cycles that bar's own weld-completion
    // answer (yes -> no -> not-yet-checked) instead of anything else a
    // double-click would normally do -- scoped to the same bars
    // applyPart3View() knows how to color (see its own comment for why).
    // What exactly gets cycled is resolved by resolvePart3WeldTarget(),
    // shared with the hover tooltip below so the two can never disagree.
    if (state.activeTab === WELDS_PHASE) {
      const target = resolvePart3WeldTarget(file, frac);
      if (target) {
        const cycle = ["yes", "no", ""];
        const idx = cycle.indexOf(getAnswer(target.keys[0]).value);
        const next = cycle[(idx + 1) % cycle.length];
        target.keys.forEach((key) => setAnswer(key, { value: next }));
      }
      return;
    }
    // Junctions: nothing here to toggle/cycle (these are measurements, not
    // yes/no answers) -- falling through to the design-default-fill logic
    // below would wrongly jump to Part 1, since that logic is keyed off
    // Part-1 design-choice elements with no Junctions-mode equivalent.
    if (state.activeTab === INSTALLATION_PHASE) return;
    const footRow = footRowForFile(file);
    if (footRow) {
      const cycle = FRONT_FOOT_ROWS.has(footRow) ? FRONT_FOOT_DESIGN_CYCLE : REAR_FOOT_DESIGN_CYCLE;
      const key = "mounting_feet_design__" + footRow + "__design";
      const idx = cycle.indexOf(getAnswer(key).value);
      const next = cycle[(idx + 1) % cycle.length];
      if (next) setAnswer(key, { value: next }); else clearAnswer(key); // past the last design: back to unanswered
      return;
    }
    const gussetRow = GUSSET_FILE_TO_ROW.get(file);
    if (gussetRow) {
      const path = RULES[state.vehicle.org].paths[state.pathId];
      const gussetDesignElm = path.elements.find((e) => e.id === "gusset_design");
      const rowDef = gussetDesignElm && resolveRows(gussetDesignElm).find((r) => r.id === gussetRow);
      if (!rowDef) return; // not a currently valid/visible gusset row
      // Cycles none -> each design the row allows (taco, single plate; just
      // one where restrictOptionIds limits it) -> none.
      const key = "gusset_design__" + gussetRow + "__design";
      const cycle = [""].concat(gussetDesignElm.columns[0].options.map((o) => o.id)
        .filter((id) => id && (!rowDef.restrictOptionIds || rowDef.restrictOptionIds.includes(id))));
      const next = cycle[(cycle.indexOf(getAnswer(key).value || "") + 1) % cycle.length];
      setAnswer(key, { value: next });
      return;
    }
    const roofCornerRow = ROOF_CORNER_GUSSET_FILE_TO_ROW.get(file);
    if (roofCornerRow) {
      const key = "roof_corner_gussets__" + roofCornerRow + "__present";
      setAnswer(key, { value: getAnswer(key).value === "yes" ? "no" : "yes" });
      return;
    }

    const toggle = DOUBLE_CLICK_TOGGLE_MAP[file];
    if (toggle) {
      const current = getAnswer(toggle.elementId).value;
      let next;
      if (toggle.kind === "boolean") next = current === "yes" ? "no" : "yes";
      else if (toggle.kind === "side") next = toggleComponent(current, toggle.side, toggle.other, "both", "none");
      else if (toggle.kind === "exclusive") next = current === toggle.value ? "none" : toggle.value;
      if (next !== undefined) setAnswer(toggle.elementId, { value: next });
      return;
    }

    // Design view: double-click cycles the element's own real answer through
    // every option (same list/order as picture tagging's cycle, and the
    // same "start from whatever's already answered" first step), past the
    // last option back to unanswered -- lets a specific design be picked
    // straight from the model without opening the form at all. Anything
    // with no option list to cycle just jumps to its section instead.
    const elmId = CAGE_FILE_OWNER[file];
    if (!elmId) return;
    const path = RULES[state.vehicle.org].paths[state.pathId];
    const cycle = elementValueCycle(path, elmId);
    if (!cycle.length) { jumpToSection(elmId); return; }
    const current = getAnswer(elmId).value;
    // The base structure layout, once picked, only changes in its card: a
    // stray double-click on the main rollbar would turn a whole cage into
    // a roll bar.
    if (elmId === "main_structure_layout" && current) { jumpToSection(elmId); return; }
    const nextValue = cycle[(current ? cycle.indexOf(current) : -1) + 1];
    setAnswer(elmId, { value: nextValue === undefined ? "" : nextValue });
  }

  // Resolves a clicked file to the specific picture-tag id + its current
  // checklist value while in "Edit rollcage elements" mode -- a gusset file
  // resolves to its own specific junction row (e.g. "gusset_design__
  // main_hoop_diag_left__design"), same precision GUSSET_FILE_TO_ROW
  // already gives normal click-to-jump navigation on Part 2, rather than
  // the generic "gusset_design" category CAGE_FILE_OWNER alone would give.
  // The value is snapshotted from the CURRENT checklist answer at click
  // time -- filesForElementValue then highlights exactly that design, not
  // every candidate sharing the same category.
  function resolvePictureTagForFile(file) {
    const gussetRow = GUSSET_FILE_TO_ROW.get(file);
    const footRow = footRowForFile(file);
    const elmId = gussetRow ? GUSSET_TAG_PREFIX + gussetRow + GUSSET_TAG_SUFFIX
      : footRow ? FOOT_TAG_PREFIX + footRow + GUSSET_TAG_SUFFIX : CAGE_FILE_OWNER[file];
    if (!elmId) return null;
    return { elementId: elmId, value: getAnswer(elmId).value || null };
  }
  // Every real value clicking can cycle an element through, in click order
  // -- lets a specific design (e.g. which of the 8 roof_bars options) be
  // picked straight from the 3D model. Shared by the normal Part 1 click
  // handler below (cycles the real checklist answer) and picture "Edit
  // rollcage elements" mode (cycles a picture's tag) -- same list either
  // way, since it's just every option the element itself offers. Ghost bars
  // for an unanswered "choice"/"boolean" element all share the same
  // CAGE_FILE_OWNER category (there's no distinct mesh per candidate
  // option), so repeated clicks on that same area step through this list
  // instead of jumping straight to one value. Table categories with no
  // single value of their own (mounting feet, roof corner gussets) return
  // an empty list and keep their existing dedicated click/double-click
  // handling instead (see footRowForFile/gussetRowForFile).
  function elementValueCycle(path, elementId) {
    const footRow = footTagRow(elementId);
    if (footRow) return (FRONT_FOOT_ROWS.has(footRow) ? FRONT_FOOT_DESIGN_CYCLE : REAR_FOOT_DESIGN_CYCLE).filter(Boolean);
    if (elementId.indexOf(GUSSET_TAG_PREFIX) === 0 && elementId.endsWith(GUSSET_TAG_SUFFIX)) {
      const gussetElm = path.elements.find((e) => e.id === "gusset_design");
      return gussetElm ? gussetElm.columns[0].options.map((o) => o.id) : [];
    }
    const elm = path.elements.find((e) => e.id === elementId);
    if (!elm) return [];
    if (elm.evaluationType === "choice" && elm.options && elm.options.length) return elm.options.filter((o) => !optionUnavailableReason(o)).map((o) => o.id);
    if (elm.evaluationType === "boolean") return ["yes", "no"];
    return [];
  }
  function handleCagePartClick(file) {
    // Marking an event's damaged parts: a click toggles that part.
    if (state.damageSelectMode) {
      const files = state.damageSelectMode.files;
      if (files.has(file)) files.delete(file); else files.add(file);
      render();
      return;
    }
    // Picture "Edit rollcage elements" mode overrides every other click
    // behavior while active. selected's values are {value, extra} objects
    // (extra mirrors a real answer's own extra sub-fields, e.g. door bars'
    // sill_bar toggle -- see handleCagePartDoubleClick) -- a fresh cycle
    // step always starts that design's extra fields over, since a sub-field
    // from a different design may not even apply to the new one.
    if (state.pictureSelectMode) {
      const tag = resolvePictureTagForFile(file);
      if (!tag) return;
      const selected = state.pictureSelectMode.selected;
      const path = RULES[state.vehicle.org].paths[state.pathId];
      // A photo can only show a bar that's there -- "No" / "None present"
      // can't be seen, so they're left out: a yes/no bar just toggles
      // between tagged ("yes") and untagged.
      const cycle = elementValueCycle(path, tag.elementId).filter((v) => v !== "no" && v !== "none");
      if (!cycle.length) {
        // No option list to step through -- plain in/out toggle.
        if (selected.has(tag.elementId)) selected.delete(tag.elementId);
        else selected.set(tag.elementId, { value: tag.value, extra: {} });
        render();
        return;
      }
      if (!selected.has(tag.elementId)) {
        // First click: start from the checklist's own current answer if it
        // already has one for this element, otherwise the first option.
        selected.set(tag.elementId, { value: tag.value && cycle.includes(tag.value) ? tag.value : cycle[0], extra: {} });
      } else {
        const nextValue = cycle[cycle.indexOf(selected.get(tag.elementId).value) + 1];
        if (nextValue === undefined) selected.delete(tag.elementId); // past the last option -- clear the tag
        else selected.set(tag.elementId, { value: nextValue, extra: {} });
      }
      render();
      return;
    }
    if (state.activeTab === 2) {
      const footRow = footRowForFile(file);
      if (footRow) { jumpToFootSizeRow(footRow); return; }
      jumpToTubeRow(file);
      return;
    }
    // Welds/Installation: jumpToWeldRow is a complete resolver for these 2
    // views on its own (it covers feet/PILLAR_TUBE_POINTS/gussets too, not
    // just weld/junction tables) -- so a bar it can't resolve has no
    // tooltip either (see resolvePart3WeldTarget, the same resolution
    // hover uses) and a click on it should just do nothing, not fall
    // through to the Part-1-oriented lookups below. Those are for the
    // normal Design view, where every bar DOES have a Part-1 home.
    if (state.activeTab === WELDS_PHASE || state.activeTab === INSTALLATION_PHASE) {
      jumpToWeldRow(file);
      return;
    }
    const footRow = footRowForFile(file);
    if (footRow) {
      jumpToFootRow(footRow);
      return;
    }
    const gussetRow = gussetRowForFile(file);
    if (gussetRow) {
      jumpToGussetRow(gussetRow);
      return;
    }
    // Design view: a single click just jumps to the bar's own section, same
    // as every other part's single click -- changing the answer is the
    // double-click's job (see handleCagePartDoubleClick).
    const elmId = CAGE_FILE_OWNER[file];
    if (elmId) jumpToSection(elmId);
  }

  // The View switch lives in the STICKY 3D viewer panel (outside #app, so
  // render() never rebuilds it) rather than inside any one part's own
  // checklist -- that panel stays pinned while the checklist scrolls, so
  // it's reachable no matter how far down a long table the user has
  // scrolled. It doubles as quick navigation to the 4 parts the 3D model
  // has something to show for -- Design/Tube size/Junctions/Welds jump
  // straight to Parts 1/2/3/4 respectively (Seats/belts/routing and
  // Logbook have no 3D-relevant view of their own, so they're not among
  // these 4 options). Listed in Part-number order, not the order these
  // views were added historically.
  function syncPart3Controls() {
    const el3 = document.getElementById("cageViewerPart3Controls");
    // "Hide ghost bars" has nothing left to do on Welds/Junctions -- every
    // bar NOT part of this car's actual configuration is already hidden
    // outright (see applyPart3View/setIfActive), so a ghost there always
    // means "part of the cage, just not yet checked," which is exactly the
    // information these parts exist to show. Hiding it away would just
    // hide work still to do, so the toggle (and the forced showGhostBars
    // below) don't apply here.
    const onWeldOrJunction = state.activeTab === WELDS_PHASE || state.activeTab === INSTALLATION_PHASE;
    const ghostBtn = document.getElementById("cageViewerGhostToggle");
    if (ghostBtn) ghostBtn.style.display = onWeldOrJunction ? "none" : "";
    // (No separate view switch any more: the Part dropdown picks the
    // model's view -- design, tube size, constraints or welds.)
    if (el3) el3.innerHTML = "";
    syncViewerToggles();
  }
  // ---- Load tests (stress.js): Part 9 ----
  // Loads pushed on the cage as the 3D model draws it -- the FIA's
  // homologation static load tests, the same tests elsewhere on the cage, a
  // side impact on the door bars and impacts on each foot. While this part
  // is open, the model shows the cage deflected (at true scale), its tubes
  // colored by stress; the part has the numbers. state.loadTest: { group
  // ("main" | "front" | "side_impact" | "foot"), load ("vertical" | "corner"
  // | "side"), side, foot, from, weightKg (typed here, else the vehicle
  // weight's), scale, animate, kept: { key, deflection, maxUtil } }.
  // FIA's minimum sizes, for a tube whose size isn't entered yet (Part 2).
  const LOAD_TEST_DEFAULT_SIZE = { primary: { D: 45, t: 2.5 }, secondary: { D: 38, t: 2.5 } };
  const LOAD_TEST_MAIN_STRUCTURE = /^(Main rollbar|Front (left|right) lateral|Halo |(Left|Right) backstay|Transverse member|WRC27 middle hoop)/;
  const LOAD_TEST_FILES = {
    mainHoop: (file) => /^Main rollbar/.test(file),
    frontHoop: (file) => /^Front (left|right) lateral|^Halo (pillar )?(left|right)/.test(file),
    doorBar: (file) => /door bar|^Nascar/i.test(file),
    // (the dash bar, its X, or the OEM one)
    dashBar: (file) => /dash bar|^Transverse bar/i.test(file),
  };
  const LOAD_TEST_FEET = [
    ["front_left", "Front left"], ["front_right", "Front right"],
    ["main_hoop_left", "Main hoop left"], ["main_hoop_right", "Main hoop right"],
    ["backstay_left", "Rear left"], ["backstay_right", "Rear right"],
  ];
  // ---- Custom load tests and the test library ----
  // A custom test: a plate pushed on a point picked on a tube, from a
  // direction of the user's own -- kept in this browser for every cage
  // (LOAD_TEST_CUSTOM_KEY: [{ id, name, custom }]), and the library's
  // selection, which tests run and go in the report (LOAD_TEST_SELECTION_KEY:
  // { [test id]: false } for the ones not selected -- every test selected by default).
  // custom: { file, fileLabel, point (mm, the model's axes), az, el (where the
  // push comes from: az 0 the front, 90 the left, -90 the right, 180 the rear;
  // el 90 the top, -90 the bottom), plate, plateW, plateH (mm), center
  // ("middle": the plate slid across to the cage's middle; else on the point
  // picked), forceMode "weight" (factor x w) or "daN" (daN) }.
  const LOAD_TEST_CUSTOM_KEY = "rollcage-app-custom-load-tests";
  const LOAD_TEST_SELECTION_KEY = "rollcage-app-load-test-selection";
  const LOAD_TEST_PLATES = [["small", "Small", 100, 100], ["medium", "Medium", 250, 250], ["fia", "FIA", 450, 250], ["custom", "Custom size", null, null]];
  // (presets: [id, label, rx, ry] -- see loadTestCustomAngles)
  const LOAD_TEST_FROMS = [["top", "The top", 0, 0], ["bottom", "The bottom", 180, 0], ["front", "The front", 0, -90], ["rear", "The rear", 0, 90], ["left", "The left", 90, 0], ["right", "The right", -90, 0]];
  function loadTestStored(key, def) {
    try { const v = JSON.parse(localStorage.getItem(ownKey(key))); return v == null ? def : v; } catch (e) { return def; }
  }
  function loadTestStore(key, v) {
    try { localStorage.setItem(ownKey(key), JSON.stringify(v)); } catch (e) { /* storage full or blocked */ }
    // (the test library, the simulations or the sections changed: cloud sync, sync.js, takes it from there)
    if (LOAD_TEST_SYNCED_KEYS.includes(key) && !loadTestSyncApplying) window.dispatchEvent(new Event("rollcage-load-tests-change"));
  }
  // Cloud sync (sync.js, Fabricator Pro and Club Pro): the user's tests, simulations and sections
  // as one document, and putting one back (a merge made by sync.js). The active simulation stays this device's.
  const LOAD_TEST_SYNCED_KEYS = ["rollcage-app-custom-load-tests", "rollcage-app-load-test-simulations", "rollcage-app-load-test-sections"];
  let loadTestSyncApplying = false;
  function loadTestSyncData() {
    const sims = loadTestStored(LOAD_TEST_SIMS_KEY, null);
    const sections = loadTestStored(LOAD_TEST_SECTIONS_KEY, []);
    return { tests: loadTestCustomTests(), sims: sims && Array.isArray(sims.list) ? sims.list : [],
      sections: Array.isArray(sections) ? sections.filter((x) => typeof x === "string" && x) : [] };
  }
  function loadTestSyncApply(doc) {
    loadTestSyncApplying = true;
    try {
      loadTestStore(LOAD_TEST_CUSTOM_KEY, doc.tests || []);
      loadTestStore(LOAD_TEST_SECTIONS_KEY, doc.sections || []);
      if (doc.sims && doc.sims.length) {
        const was = loadTestStored(LOAD_TEST_SIMS_KEY, null) || {};
        const active = doc.sims.some((x) => x.id === was.active) ? was.active : doc.sims[0].id;
        loadTestStore(LOAD_TEST_SIMS_KEY, { active, allAdded: true, list: doc.sims });
      }
    } finally { loadTestSyncApplying = false; }
    render();
  }
  function loadTestCustomTests() { const l = loadTestStored(LOAD_TEST_CUSTOM_KEY, []); return Array.isArray(l) ? l : []; }
  function loadTestDefaultCustom() {
    return { file: null, fileLabel: "", point: null, rx: 0, ry: 0, rz: 0, plate: "fia", plateW: 450, plateH: 250, forceMode: "weight", factor: 3.5, daN: 5000 };
  }
  function loadTestCustomDims(c) {
    const p = LOAD_TEST_PLATES.find(([id]) => id === c.plate);
    return p && p[2] ? [p[2], p[3]] : [c.plateW > 0 ? c.plateW : 450, c.plateH > 0 ? c.plateH : 250];
  }
  // A plate across the cage (center "middle"): its size, made wide enough to
  // reach the point picked -- and so its mirror image on the other side --
  // from the cage's middle: a custom size, shown as it is. (The plate's side
  // across the car: its width, or its length if it's turned 45° or more.)
  // A patch for lt.custom, or null (no point picked, or already that wide).
  function loadTestAcrossPatch(c) {
    if (!c || !c.point || !window.CageView || !window.CageView.stressGeometry) return null;
    const geo = window.CageView.stressGeometry();
    const feet = geo && geo.feet || [];
    if (!feet.length) return null;
    const ym = feet.reduce((t, f) => t + (f.min[1] + f.max[1]) / 2, 0) / feet.length;
    const need = Math.ceil((2 * Math.abs(c.point[1] - ym) + 150) / 10) * 10;
    const [w, h] = loadTestCustomDims(c);
    const rz = Math.abs(+c.rz || 0) % 180;
    const turned = rz > 45 && rz < 135; // (its length across the car, not its width)
    if ((turned ? w : h) >= need) return null;
    return turned ? { plate: "custom", plateW: need, plateH: h } : { plate: "custom", plateW: w, plateH: need };
  }
  // The push's angles, degrees: a push straight down (from the top) turned rx
  // about the car's long axis (X: 90 tilts it to push toward the right -- from
  // the left; -90 from the right), then ry about the axis across it (Y: 90 from
  // the rear, -90 from the front); rz turns the plate around the push (Z: 0, its
  // long side along the tube). A test saved before (az around the car, el up)
  // has its own angles worked out from those.
  function loadTestCustomAngles(c) {
    if (c.rx != null || c.ry != null) return { rx: +c.rx || 0, ry: +c.ry || 0, rz: +c.rz || 0 };
    const r = Math.PI / 180, az = (c.az || 0) * r, el = (c.el == null ? 90 : c.el) * r;
    const d = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), -Math.sin(el)];
    const rx = Math.asin(Math.max(-1, Math.min(1, d[1]))), cx = Math.cos(rx);
    const ry = cx > 1e-6 ? Math.atan2(-d[0], -d[2]) : 0;
    return { rx: Math.round(rx / r), ry: Math.round(ry / r), rz: 0 };
  }
  // The push's direction (model axes: x to the rear, y to the right, z up).
  function loadTestCustomDir(c) {
    const r = Math.PI / 180, { rx, ry } = loadTestCustomAngles(c), a = rx * r, b = ry * r;
    return [-Math.cos(a) * Math.sin(b), Math.sin(a), -Math.cos(a) * Math.cos(b)].map((x) => Math.round(x * 1e4) / 1e4 || 0);
  }
  // stress.js's spec for a custom test (or a spec, normalized: to compare two).
  function loadTestCustomSpec(c) {
    const [w, h] = loadTestCustomDims(c);
    const s = { kind: "custom", id: c.id || null, file: c.file || null, fileLabel: c.fileLabel || "", point: c.point || null,
      ...loadTestCustomAngles(c), dir: loadTestCustomDir(c), plate: c.plate || "fia", plateW: w, plateH: h, forceMode: c.forceMode === "daN" ? "daN" : "weight" };
    // (only when it's across the cage: a test saved before keeps its key)
    if (c.center === "middle") s.center = "middle";
    if (s.forceMode === "daN") s.daN = c.daN > 0 ? c.daN : 5000; else s.factor = c.factor > 0 ? c.factor : 3.5;
    // (its own deflection limit, mm: only when set -- else the 50 mm reference, and a test saved before keeps its key)
    if (c.limit > 0) s.limit = c.limit;
    return s;
  }
  // The preset it is exactly, if any (straight up or down: whatever its angle around).
  function loadTestCustomPreset(c) {
    const d = loadTestCustomDir(c);
    return LOAD_TEST_FROMS.find(([, , rx, ry]) => { const p = loadTestCustomDir({ rx, ry }); return Math.hypot(p[0] - d[0], p[1] - d[1], p[2] - d[2]) < 1e-3; });
  }
  // Where it comes from, in words: a preset's name, else its angles.
  function loadTestCustomFromText(c) {
    const p = loadTestCustomPreset(c);
    const { rx, ry, rz } = loadTestCustomAngles(c);
    return (p ? "from " + p[1].toLowerCase() : "at X " + rx + "°, Y " + ry + "° from straight down") + (rz ? ", the plate turned " + rz + "°" : "");
  }
  // A test's id in the library (and its selection): a custom test's own, else its spec.
  function loadTestTestId(spec) {
    if (spec.kind === "custom") return "custom:" + spec.id;
    const s = Object.assign({}, spec);
    delete s.force; delete s.toFailure;
    return JSON.stringify(s);
  }
  // (A test not picked either way yet: selected -- except the WRC27 crash
  // scenarios, added later, which wait to be selected.)
  const loadTestOffByDefault = (id) => /"kind":"wrc_/.test(id);
  // ---- Simulations: named sets of the library's tests, run together ----
  // (LOAD_TEST_SIMS_KEY: { active: id, list: [{ id, name, tests: [test ids] }] }) --
  // the first time, made from the tests selected before (LOAD_TEST_SELECTION_KEY),
  // with the FIA's own tests and the WRC27 crash scenarios as 2 more -- and
  // "All tests" ({ all: true }: every test in the library as it is when it
  // runs, the user's own included), added once to a list made before it (allAdded).
  const LOAD_TEST_SIMS_KEY = "rollcage-app-load-test-simulations";
  const loadTestNewId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function loadTestSeedSims() {
    const all = loadTestLibraryTests(null);
    const old = loadTestStored(LOAD_TEST_SELECTION_KEY, {});
    const was = (id) => { const v = old[id]; return v === undefined ? !loadTestOffByDefault(id) : v !== false; };
    const fia = (t) => !t.custom && !!((window.CageStress && window.CageStress.TESTS[t.spec.kind]) || {}).fia;
    const mine = { id: loadTestNewId("sim_"), name: "My simulation", tests: all.filter((t) => was(t.id)).map((t) => t.id) };
    return { active: mine.id, allAdded: true, list: [loadTestAllSim(), mine,
      { id: loadTestNewId("sim_"), name: "FIA tests", tests: all.filter(fia).map((t) => t.id) },
      { id: loadTestNewId("sim_"), name: "WRC27 crash scenarios", tests: all.filter((t) => /^wrc_/.test(t.spec.kind)).map((t) => t.id) }] };
  }
  function loadTestAllSim(taken) { return { id: loadTestNewId("sim_"), name: loadTestFreeName("All tests", taken || []), all: true }; }
  // A simulation's tests: "All tests"' every test in the library now.
  function loadTestSimTests(sim) { return !sim ? [] : sim.all ? loadTestLibraryTests(null).map((t) => t.id) : sim.tests || []; }
  function loadTestSims() {
    let d = loadTestStored(LOAD_TEST_SIMS_KEY, null);
    if (!d || !Array.isArray(d.list) || !d.list.length) { d = loadTestSeedSims(); loadTestStore(LOAD_TEST_SIMS_KEY, d); }
    // (a list made before "All tests": it's added, once -- deleted, it stays deleted)
    if (!d.allAdded) { d.list.unshift(loadTestAllSim(d.list.map((x) => x.name))); d.allAdded = true; loadTestStore(LOAD_TEST_SIMS_KEY, d); }
    if (!d.list.some((x) => x.id === d.active)) d.active = d.list[0].id;
    return d;
  }
  function loadTestSaveSims(d) { loadTestStore(LOAD_TEST_SIMS_KEY, d); }
  function loadTestActiveSim() { const d = loadTestSims(); return d.list.find((x) => x.id === d.active); }
  // (a name not taken yet: "Rally tests", else "Rally tests (2)"...)
  function loadTestFreeName(name, taken) {
    if (!taken.includes(name)) return name;
    let n = 2;
    while (taken.includes(name + " (" + n + ")")) n++;
    return name + " (" + n + ")";
  }
  // The active simulation's tests: the ones run, and in the report.
  function loadTestIsSelected(id) { return loadTestSimTests(loadTestActiveSim()).includes(id); }
  function loadTestSetSelected(ids, on) {
    const d = loadTestSims(), sim = d.list.find((x) => x.id === d.active);
    // ("All tests" with tests unticked: a set of its own from then on, as listed now)
    const set = new Set(loadTestSimTests(sim)), wasAll = !!sim.all;
    ids.forEach((id) => (on ? set.add(id) : set.delete(id)));
    if (wasAll && loadTestLibraryTests(null).every((t) => set.has(t.id))) { delete sim.tests; }
    else { sim.tests = [...set]; delete sim.all; }
    loadTestSaveSims(d);
  }
  // ---- The test library's own sections, for the user's tests ----
  // (LOAD_TEST_SECTIONS_KEY: their names, in order; each custom test has its
  // section's name -- none: LOAD_TEST_DEFAULT_SECTION.)
  const LOAD_TEST_SECTIONS_KEY = "rollcage-app-load-test-sections";
  const LOAD_TEST_DEFAULT_SECTION = "My tests";
  function loadTestSections() {
    const stored = loadTestStored(LOAD_TEST_SECTIONS_KEY, []);
    const list = Array.isArray(stored) ? stored.filter((x) => typeof x === "string" && x) : [];
    loadTestCustomTests().forEach((t) => { const sec = t.section || LOAD_TEST_DEFAULT_SECTION; if (!list.includes(sec)) list.push(sec); });
    if (!list.length) list.push(LOAD_TEST_DEFAULT_SECTION);
    return list;
  }
  function loadTestSaveSections(list) { loadTestStore(LOAD_TEST_SECTIONS_KEY, list); }
  // Where Part 9 is: the test library, the simulations, or the results (and
  // what it opens on: the results when there are some for this cage, else the simulations).
  function loadTestViewNow() {
    if (loadTestAllBusy) return "results";
    const v = state.loadTestView;
    if (v === "library" || v === "simulation" || v === "results") return v;
    return loadTestAllUsable() ? "results" : "simulation";
  }
  function loadTestNotResults() { return loadTestViewNow() !== "results"; }
  function loadTestSetView(v) { state.loadTestView = v; state.loadTestAllFocus = false; }
  // Saves the custom test being edited (as a new one, or over the one it came from).
  function loadTestSaveCustom(name, asNew) {
    const lt = state.loadTest, c = lt.custom;
    if (!c || !c.point) return;
    const list = loadTestCustomTests();
    const keep = Object.assign({}, c);
    delete keep.id;
    const section = lt.customSection || LOAD_TEST_DEFAULT_SECTION;
    const existing = !asNew && c.id ? list.find((t) => t.id === c.id) : null;
    if (existing) { existing.name = name; existing.custom = keep; existing.section = section; }
    else { c.id = loadTestNewId("ct_"); list.push({ id: c.id, name, section, custom: keep }); }
    loadTestStore(LOAD_TEST_CUSTOM_KEY, list);
    if (!loadTestSections().includes(section)) loadTestSaveSections(loadTestSections().concat([section]));
    lt.customName = name;
    // (back to the test library, its section open -- a simulation picks it from there)
    Object.assign(lt, { mode: "all", forceRatio: 1, toFailure: false });
    loadTestSetView("library");
    state.loadTestLibOpen = state.loadTestLibOpen || {};
    state.loadTestLibOpen[section] = true;
    if (state.loadTestPicking) loadTestStopPick();
    render();
  }
  // (and out of every simulation)
  function loadTestDropFromSims(testIds) {
    const d = loadTestSims();
    d.list.forEach((sim) => { sim.tests = (sim.tests || []).filter((id) => !testIds.includes(id)); });
    loadTestSaveSims(d);
  }
  function loadTestDeleteCustom(id) {
    const list = loadTestCustomTests().filter((t) => t.id !== id);
    loadTestStore(LOAD_TEST_CUSTOM_KEY, list);
    loadTestDropFromSims(["custom:" + id]);
    const lt = state.loadTest;
    if (lt && lt.custom && lt.custom.id === id) delete lt.custom.id;
    render();
  }
  // A section of the test library: added, renamed, or deleted with its tests.
  function loadTestNewSection() {
    const name = (window.prompt("Name of the new section (e.g. Road racing tests, Rally tests):", "") || "").trim().slice(0, 80);
    if (!name) return;
    const secs = loadTestSections();
    if (secs.includes(name)) { window.alert("There's already a section named \"" + name + "\"."); return; }
    loadTestSaveSections(secs.concat([name]));
    state.loadTestLibOpen = state.loadTestLibOpen || {};
    state.loadTestLibOpen[name] = true;
    render();
  }
  function loadTestRenameSection(old) {
    const name = (window.prompt("New name for the section \"" + old + "\":", old) || "").trim().slice(0, 80);
    if (!name || name === old) return;
    const secs = loadTestSections();
    if (secs.includes(name)) { window.alert("There's already a section named \"" + name + "\"."); return; }
    loadTestSaveSections(secs.map((x) => (x === old ? name : x)));
    loadTestStore(LOAD_TEST_CUSTOM_KEY, loadTestCustomTests().map((t) => ((t.section || LOAD_TEST_DEFAULT_SECTION) === old ? Object.assign(t, { section: name }) : t)));
    render();
  }
  function loadTestDeleteSection(name) {
    const tests = loadTestCustomTests().filter((t) => (t.section || LOAD_TEST_DEFAULT_SECTION) === name);
    if (!window.confirm("Delete the section \"" + name + "\"" + (tests.length ? " and its " + tests.length + " test" + (tests.length === 1 ? "" : "s") : "") + "? This can't be undone.")) return;
    loadTestStore(LOAD_TEST_CUSTOM_KEY, loadTestCustomTests().filter((t) => !tests.includes(t) && (t.section || LOAD_TEST_DEFAULT_SECTION) !== name));
    loadTestDropFromSims(tests.map((t) => "custom:" + t.id));
    loadTestSaveSections(loadTestSections().filter((x) => x !== name));
    render();
  }
  function loadTestMoveCustom(id, section) {
    loadTestStore(LOAD_TEST_CUSTOM_KEY, loadTestCustomTests().map((t) => (t.id === id ? Object.assign(t, { section }) : t)));
    render();
  }
  // A file download (JSON).
  function loadTestDownloadJson(data, name) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (name || "Load tests").replace(/[\\/:*?"<>|]+/g, "-").trim() + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  // Custom tests to a file, to share them -- a section, or one test:
  // { section, tests: [{ name, custom }] } (the point is on the 3D model, the
  // same for every cage). Brought in by loadTestImportCustom.
  const LOAD_TEST_CUSTOM_FORMAT = "rollcage-app-custom-load-tests";
  function loadTestExportCustom(list, name, section) {
    loadTestDownloadJson({ format: LOAD_TEST_CUSTOM_FORMAT, version: 2, section: section || null,
      tests: list.map((t) => ({ name: t.name || "Custom test", custom: t.custom })) }, name);
  }
  // Custom tests from someone else (as loadTestExportCustom writes them, in a
  // section -- or a simulation's): added to this browser's test library, in
  // their section (or `section`), merged with one of that name. Each one
  // already here (same name, same test) kept, not doubled -- a name taken
  // numbered. Returns { added, skipped, ids: { [old test id or index]: its id here } }.
  function loadTestAddCustoms(tests, section) {
    const list = loadTestCustomTests();
    const same = (a, b) => JSON.stringify(loadTestCustomSpec(Object.assign({}, a, { id: null }))) === JSON.stringify(loadTestCustomSpec(Object.assign({}, b, { id: null })));
    const valid = (t) => t && t.custom && Array.isArray(t.custom.point) && t.custom.point.length === 3 && t.custom.point.every((x) => Number.isFinite(x));
    let added = 0, skipped = 0;
    const ids = {};
    (tests || []).forEach((t, i) => {
      if (!valid(t)) return;
      const custom = Object.assign({}, t.custom);
      delete custom.id;
      const sec = String(section || t.section || LOAD_TEST_DEFAULT_SECTION).slice(0, 80);
      let name = String(t.name || "Custom test").slice(0, 120);
      const here = list.find((x) => x.name === name && same(x.custom, custom));
      if (here) { skipped++; ids[t.id || i] = here.id; return; }
      name = loadTestFreeName(name, list.map((x) => x.name));
      const id = loadTestNewId("ct_");
      list.push({ id, name, section: sec, custom });
      ids[t.id || i] = id;
      added++;
    });
    loadTestStore(LOAD_TEST_CUSTOM_KEY, list);
    const secs = loadTestSections();
    list.forEach((t) => { const sec = t.section || LOAD_TEST_DEFAULT_SECTION; if (!secs.includes(sec)) secs.push(sec); });
    loadTestSaveSections(secs);
    return { added, skipped, ids };
  }
  function loadTestImportCustom(file) {
    const reader = new FileReader();
    reader.onload = () => {
      let data = null;
      try { data = JSON.parse(reader.result); } catch (e) { data = null; }
      const tests = Array.isArray(data) ? data : data && Array.isArray(data.tests) ? data.tests : null;
      const section = (data && !Array.isArray(data) && typeof data.section === "string" && data.section.trim()) || null;
      const r = loadTestAddCustoms(tests, section);
      if (!r.added && !r.skipped) { window.alert("No custom load tests in this file."); return; }
      state.loadTestLibOpen = state.loadTestLibOpen || {};
      state.loadTestLibOpen[section || LOAD_TEST_DEFAULT_SECTION] = true;
      render();
      window.alert(r.added + " test" + (r.added === 1 ? "" : "s") + " imported" + (section ? " into \"" + section + "\"" : "") + (r.skipped ? ", " + r.skipped + " already here" : "") + ".");
    };
    reader.readAsText(file);
  }
  // A simulation to a file: its name, its tests (their ids), and the custom
  // ones among them in full -- imported elsewhere, they come with it.
  const LOAD_TEST_SIM_FORMAT = "rollcage-app-load-test-simulation";
  function loadTestExportSim(sim) {
    const customs = loadTestCustomTests().filter((t) => loadTestSimTests(sim).includes("custom:" + t.id));
    loadTestDownloadJson({ format: LOAD_TEST_SIM_FORMAT, version: 1, name: sim.name, tests: loadTestSimTests(sim),
      customTests: customs.map((t) => ({ id: t.id, name: t.name, section: t.section || LOAD_TEST_DEFAULT_SECTION, custom: t.custom })) }, sim.name + " (simulation)");
  }
  function loadTestImportSim(file) {
    const reader = new FileReader();
    reader.onload = () => {
      let data = null;
      try { data = JSON.parse(reader.result); } catch (e) { data = null; }
      if (!data || !Array.isArray(data.tests)) { window.alert("No simulation in this file."); return; }
      const r = loadTestAddCustoms(data.customTests || []);
      const tests = data.tests.filter((id) => typeof id === "string").map((id) => (/^custom:/.test(id) ? (r.ids[id.slice(7)] ? "custom:" + r.ids[id.slice(7)] : null) : id)).filter(Boolean);
      const d = loadTestSims();
      const sim = { id: loadTestNewId("sim_"), name: loadTestFreeName(String(data.name || "Imported simulation").slice(0, 80), d.list.map((x) => x.name)), tests };
      d.list.push(sim);
      d.active = sim.id;
      loadTestSaveSims(d);
      render();
      window.alert("Simulation \"" + sim.name + "\" imported: " + tests.length + " test" + (tests.length === 1 ? "" : "s") + (r.added ? ", " + r.added + " of them new in your test library" : "") + ".");
    };
    reader.readAsText(file);
  }
  // Picking the point: the next click on the 3D model, on a tube.
  function loadTestStartPick() {
    if (!window.CageView || !window.CageView.onSurfaceClick) return;
    state.loadTestPicking = true;
    const view = document.getElementById("cageViewerContainer");
    if (view) view.classList.add("load-test-picking");
    // (the cage drawn as it is, not pushed in: where a click lands is where the tube is)
    if (window.CageView.stressControl) window.CageView.stressControl("seek", 0);
    window.CageView.onSurfaceClick((hit) => {
      if (!hit) return; // (a click beside the cage: still picking)
      const lt = loadTestState();
      lt.custom = Object.assign({}, lt.custom || loadTestDefaultCustom(), {
        file: hit.file, fileLabel: loadTestBarLabel(hit.file), point: hit.point.map((x) => Math.round(x * 10) / 10) });
      // (across the cage: wide enough for the point picked now)
      if (lt.custom.center === "middle") Object.assign(lt.custom, loadTestAcrossPatch(lt.custom));
      loadTestStopPick();
      render();
    });
    render();
  }
  function loadTestStopPick() {
    state.loadTestPicking = false;
    const view = document.getElementById("cageViewerContainer");
    if (view) view.classList.remove("load-test-picking");
    if (window.CageView && window.CageView.onSurfaceClick) window.CageView.onSurfaceClick(null);
  }
  const LOAD_TEST_SCALES = [1, 5, 10, 20, 50, 100, 200, 500];
  let loadTestRun = null; // { key, spec, result, curves, assumed, cage: { geo, sections, pillarGusset } }
  let loadTestPreviewKey = null; // (the test being set up, as last drawn: see syncLoadTest)
  let loadTestPreviewError = null; // (what that preview found wrong, if anything: shown above the model)
  let loadTestShown = false;
  let loadTestBusy = false;
  // The cage kept for comparison: its geometry as the model drew it then
  // (tubes, feet, gussets), its tube sizes and A-pillar gussets -- the same
  // load is run on it, drawn in a second view (below the model on a wide
  // screen, in this part otherwise). Not saved: it lasts the visit.
  let loadTestKept = null; // { geo, sections, pillarGusset, labels, name, at }
  // Tubing to test with instead of a cage's own, for this visit only (Part 3
  // and the saved cage untouched): { current: { groupKey: { material, D, t } },
  // kept: {...} } -- groupKey a tubing as loadTestTubeGroups keys it (the
  // cage's own size), each of its tubes then tested with the other one.
  const loadTestOverrides = { current: {}, kept: {} };
  let loadTestTubeEdit = null; // { which, key }: the tubing row being edited
  const loadTestGroupKey = (sec) => sec.material + "|" + sec.D.toFixed(2) + "|" + sec.t.toFixed(2);
  function loadTestApplyOverrides(sections, which) {
    const ov = loadTestOverrides[which];
    if (!sections || !Object.keys(ov).length) return sections;
    const out = {};
    Object.entries(sections).forEach(([file, sec]) => { const o = ov[loadTestGroupKey(sec)]; out[file] = o ? Object.assign({}, sec, o) : sec; });
    return out;
  }
  // The kept cage as it's tested: its own tubing, or what's picked to test it with.
  function loadTestKeptCage() {
    if (!loadTestKept) return null;
    return Object.assign({}, loadTestKept, { sections: loadTestApplyOverrides(loadTestKept.baseSections || loadTestKept.sections, "kept") });
  }
  // (what the kept cage's results were run on: it, and its test tubing)
  function loadTestKeptStamp() { return loadTestKept ? loadTestKept.at + JSON.stringify(loadTestOverrides.kept) : null; }
  // A cage kept for comparison: its own tubing (not the current cage's test tubing), none picked for it yet.
  function loadTestKeep(cage, name) {
    const base = cage.baseSections || cage.sections;
    loadTestOverrides.kept = {};
    return Object.assign({ name, at: Date.now() }, cage, { sections: base, baseSections: base });
  }
  let loadTestKeptRun = null; // { key, result, curves }
  let loadTestCompareEl = null;
  let loadTestSpeed = 1;
  function loadTestState() {
    if (!state.loadTest || !state.loadTest.group) {
      const vw = getAnswer("vehicle_weight").value;
      // (opening on the test library)
      state.loadTest = { mode: "all", group: "main", load: "vertical", side: getAnswer("vehicle_drive_side").value === "rhd" ? "right" : "left",
        foot: "front_left", from: "front", scale: "auto", animate: true, weightUnit: vw && vw.unit === "lb" ? "lb" : "kg" };
    }
    // (The main hoop's side load is under Side impact.)
    const lt = state.loadTest;
    if (lt.group === "main" && lt.load === "side") { lt.group = "side_impact"; lt.impact = "main"; lt.load = "vertical"; }
    // (The dash bar's impacts: their own section now.)
    if (lt.group === "side_impact" && lt.impact === "dash") { lt.group = "dash"; lt.impact = "door"; }
    return lt;
  }
  // The load case for stress.js's runTest.
  function loadTestSpec(lt) {
    // (toFailure: pushed until it gives way, whatever the force.)
    return Object.assign(loadTestSpecBase(lt), lt.toFailure ? { force: 1, toFailure: true } : { force: lt.forceRatio || 1 });
  }
  // A cage with a bar to its strut towers (a 253-25, or the transverse dash
  // bars): the strut tower impacts (from what's drawn, or the cage tested).
  function loadTestHasStrut(cage) {
    const geo = cage ? cage.geo : window.CageView && window.CageView.stressGeometry && window.CageView.stressGeometry();
    return !!geo && geo.tubes.some((t) => /^253-25|^Transverse bar/i.test(t.file));
  }
  function loadTestSpecBase(lt) {
    if (lt.group === "custom") return loadTestCustomSpec(lt.custom || (lt.custom = loadTestDefaultCustom()));
    if (lt.group === "strut") return { kind: "strut", side: lt.side, from: lt.strutFrom || "front" };
    if (lt.group === "main" || lt.group === "front") {
      // (A top corner: the FIA's angled plate, or the same plate straight down, or in from the side.)
      // (along the car: from the front on the front hoop, from the rear on the main hoop -- not the other way)
      const along = lt.group === "front" ? "front" : "rear";
      const push = lt.load === "corner" ? ({ down: "_down", side: "_side", [along]: "_" + along }[lt.cornerPush] || "")
        : lt.load === "center" ? ({ [along]: "_" + along }[lt.centerPush] || "") : "";
      return { kind: lt.group + "_" + lt.load + push, side: lt.side };
    }
    if (lt.group === "side_impact") {
      if (lt.impact === "main") return { kind: "main_side", side: lt.side };
      if (lt.impact === "tree") return { kind: "tree", side: lt.side };
      if (lt.impact === "lateral") return { kind: "lateral_side", side: lt.side };
      if (lt.impact === "pillar_mid") return { kind: "lateral_side", side: lt.side, at: "middle" };
      return { kind: "side_impact", side: lt.side };
    }
    if (lt.group === "dash") return { kind: "dash", side: lt.side, from: lt.dashFrom || "side" };
    if (lt.group === "a_pillar") return Object.assign({ kind: "a_pillar", side: lt.side }, lt.pillarAt && lt.pillarAt !== "middle" ? { at: lt.pillarAt } : {});
    if (lt.group === "roof") return { kind: "roof", side: "left", at: ["front", "rear"].includes(lt.roofAt) ? lt.roofAt : "middle" };
    if (lt.group === "wrc") return { kind: lt.wrcKind, side: lt.side || "left" };
    const from = lt.from === "bottom" ? "bottom" : /^main_hoop/.test(lt.foot) ? "side" : lt.from;
    return { kind: "foot", foot: lt.foot, from };
  }
  function loadTestKey(spec) { return JSON.stringify(spec); }
  function loadTestWeightKg() {
    if (state.loadTest && state.loadTest.weightKg) return state.loadTest.weightKg;
    const lbs = vehicleWeightLbs();
    return lbs ? Math.round(lbs / 2.20462) : null;
  }
  // A tube's size and material: its row's primary/secondary tubing as
  // entered in Part 3 (the bigger one for a tube split in two rows); FIA's
  // minimums for what isn't entered yet (noted in `assumed`).
  function loadTestSection(file, assumed) {
    const band = tubeRowSplitBand(file);
    const rows = band ? [band.insideRow, band.outsideRow] : [fileTubeRow(file)].filter(Boolean);
    let specs = rows.map((row) => getAnswer("tubing_bar_classification__" + row + "__spec").value).filter((s) => s === "primary" || s === "secondary");
    if (!specs.length) {
      specs = [LOAD_TEST_MAIN_STRUCTURE.test(file) ? "primary" : "secondary"];
      assumed.unclassified = true;
    }
    const spec = specs.includes("primary") ? "primary" : "secondary";
    const v = getAnswer(spec + "_tubing").value || {};
    const D = toMM(v.diameter), t = toMM(v.thickness);
    if (D == null || t == null) assumed[spec] = true;
    return {
      D: D != null ? D : LOAD_TEST_DEFAULT_SIZE[spec].D,
      t: t != null ? t : LOAD_TEST_DEFAULT_SIZE[spec].t,
      material: v.material && window.CageStress.MATERIALS[v.material] ? v.material : "cds",
    };
  }
  function loadTestBarLabel(file) {
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    const row = fileTubeRow(file);
    const elm = path && path.elements.find((e) => e.id === "tubing_bar_classification");
    const r = elm && row && resolveRows(elm).find((x) => x.id === row);
    return r ? r.label : file.replace(/\.stl$/i, "");
  }
  // Each tube's name (as above), for the 3D views' tooltips -- taken with
  // the cage's own design on, so a kept cage keeps its own names.
  function loadTestLabels(geo) {
    const labels = {};
    geo.tubes.forEach((p) => {
      const name = loadTestBarLabel(p.file);
      // (A tube with no tubing row of its own, named by its mesh file -- a
      // door bar half, "Door bar 253-9 ... half": its design's name. A file
      // with a plain name, "Main rollbar", keeps it.)
      const raw = name === p.file.replace(/\.stl$/i, "") && /\d|half/i.test(name);
      const design = raw && designChoiceHoverLabel(p.file);
      // (Without the hover's own hint: "(change it in its card)", "(double-click to cycle options)".)
      labels[p.file] = design ? design.replace(/\s*\((change it|double-click)[^)]*\)\s*$/, "") : name;
    });
    return labels;
  }
  // The drawn deflection's scale: true scale -- what's shown is how far it
  // really moves (no exaggeration), for both views.
  function loadTestScale() { return 1; }
  // ---- Tube colors by tubing: each material and size a color of its own ----
  // (Not the load palette's greens to reds and purple.) The same spec, the
  // same color in both views: assigned over both cages' specs, biggest first.
  // The current cage's tubing first, largest first: its primary tubing
  // green, its secondary white; then blues and greys (the kept cage's other
  // sizes). (The load colors take over only past 40% of what a tube takes.)
  const LOAD_TEST_TUBE_PALETTE = ["#22c55e", "#e5e7eb", "#3b82f6", "#06b6d4", "#6366f1", "#94a3b8", "#14b8a6", "#1e40af", "#a16207"];
  // A cage's tubes grouped by material and size: [{ key, s: { D, t, material }, files }].
  function loadTestTubeGroups(cage) {
    const groups = new Map();
    Object.entries((cage && cage.sections) || {}).forEach(([file, s]) => {
      const key = s.material + "|" + s.D.toFixed(2) + "|" + s.t.toFixed(2);
      if (!groups.has(key)) groups.set(key, { key, s, files: [] });
      groups.get(key).files.push(file);
    });
    return [...groups.values()].sort((a, b) => b.s.D - a.s.D || b.s.t - a.s.t || String(a.s.material).localeCompare(String(b.s.material)));
  }
  // (cage: the one being drawn, when not run yet -- a test being set up)
  function loadTestTubeColors(cage) {
    const all = [];
    // (each cage's groups come largest first: the current cage's, then the kept one's others)
    [(loadTestRun && loadTestRun.cage) || cage, loadTestKeptCage()].forEach((c) => loadTestTubeGroups(c).forEach((g) => { if (!all.some((x) => x.key === g.key)) all.push(g); }));
    return new Map(all.map((g, i) => [g.key, LOAD_TEST_TUBE_PALETTE[i % LOAD_TEST_TUBE_PALETTE.length]]));
  }
  // A size as 1.75" (44.5 mm) x 0.095" (2.4 mm), with its material.
  function loadTestSpecLabel(s) {
    const fmt = (mmv) => (mmv / 25.4).toFixed(3).replace(/0+$/, "").replace(/\.$/, "") + "\" (" + (Math.round(mmv * 10 + 1e-6) / 10) + " mm)";
    return ((window.CageStress.MATERIALS[s.material] || {}).label || s.material) + " " + fmt(s.D) + " × " + fmt(s.t);
  }
  // { file: [r, g, b] } for a cage, in tubing colors (the load colors over them where loaded).
  function loadTestFileColors(cage) {
    if (!cage) return null;
    const colors = loadTestTubeColors(cage), out = {};
    loadTestTubeGroups(cage).forEach((g) => {
      const hex = colors.get(g.key) || "#9ca3af";
      const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      g.files.forEach((f) => { out[f] = rgb; });
    });
    return out;
  }
  // A cage's gussets as the 3D view draws them (cage_view.js stressGeometry).
  function loadTestGussetMeshes(cage) { return (cage && cage.geo && cage.geo.gussetMeshes) || []; }
  // A cage's tubing as the legend lists it ("current" or "kept"): each spec
  // tested in its color, how many bars, and its gussets -- for the video.
  function loadTestTubingLines(which) {
    const c0 = which === "kept" ? loadTestKept : loadTestRun && loadTestRun.cage;
    const c = c0 && Object.assign({}, c0, { sections: c0.baseSections || c0.sections });
    if (!c || !c.sections) return [];
    const colors = loadTestTubeColors();
    const lines = loadTestTubeGroups(c).map((g) => {
      const n = new Set(g.files.map((f) => (c.labels && c.labels[f]) || loadTestBarLabel(f))).size;
      const ov = loadTestOverrides[which][g.key], tested = ov ? Object.assign({}, g.s, ov) : g.s;
      return { color: colors.get(loadTestGroupKey(tested)) || "#9ca3af", text: loadTestSpecLabel(tested) + (ov ? " (test only)" : "") + " -- " + n + " bar" + (n > 1 ? "s" : "") };
    });
    const gs = loadTestGussetMeshes(c).length;
    lines.push({ color: "#6f7b8b", text: gs ? "Gussets -- " + gs : "No gussets" });
    return lines;
  }
  // The legend above the load palette: each cage's tubing specs and their colors.
  function loadTestTubingLegend() {
    const colors = loadTestTubeColors();
    // (each cage's own tubing -- Part 3's, or the kept cage's -- with what it's tested with instead, if anything)
    const own = (c) => c && Object.assign({}, c, { sections: c.baseSections || c.sections });
    const cages = [[loadTestCageName(), own(loadTestRun && loadTestRun.cage), "current"]].concat(loadTestKept ? [[loadTestKeptName(), own(loadTestKept), "kept"]] : []);
    const redraw = () => { const tub = document.getElementById("loadTestTubing"); if (tub) tub.replaceChildren(loadTestTubingLegend()); };
    // (another tubing picked: the results out of date, nothing run -- see loadTestAllStale -- till Run them again)
    const setOverride = (which, key, spec) => { if (spec) loadTestOverrides[which][key] = spec; else delete loadTestOverrides[which][key]; loadTestTubeEdit = null; render(); };
    const inches = (mmv) => (mmv / 25.4).toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
    return el("div", { class: "load-test-tubing" }, [
      el("div", { class: "load-test-tubing-head" }, [
        el("span", { class: "load-test-row-label" }, ["Tubing"]),
        el("span", { class: "load-test-muted" }, ["Each tube in its tubing's color; where it's loaded past 40% of what it takes before bending for good, in the load colors below. Test with… tries another material or size here, for these tests only."]),
      ]),
      ...cages.filter(([, c]) => c && c.sections).map(([name, c, which]) => el("div", { class: "load-test-tubing-cage" }, [
        cages.length > 1 ? el("div", { class: "load-test-tubing-name" }, [name]) : null,
        ...loadTestTubeGroups(c).map((g) => {
          const names = [...new Set(g.files.map((f) => (c.labels && c.labels[f]) || loadTestBarLabel(f)))].sort();
          const ov = loadTestOverrides[which][g.key];
          const tested = ov ? Object.assign({}, g.s, ov) : g.s;
          const editing = loadTestTubeEdit && loadTestTubeEdit.which === which && loadTestTubeEdit.key === g.key;
          const row = el("div", { class: "load-test-tubing-item" + (ov ? " overridden" : ""), title: names.join(", ") }, [
            el("span", { class: "load-test-tubing-swatch", style: "background:" + (colors.get(loadTestGroupKey(tested)) || "#9ca3af") }),
            ov ? el("span", {}, [el("s", {}, [loadTestSpecLabel(g.s)]), " → ", el("strong", {}, [loadTestSpecLabel(tested)]), " (test only) -- " + names.length + " bar" + (names.length > 1 ? "s" : "")])
              : el("span", {}, [loadTestSpecLabel(g.s) + " -- " + names.length + " bar" + (names.length > 1 ? "s" : "")]),
            editing ? null : el("button", { class: "btn small secondary load-test-tubing-try", onclick: () => { loadTestTubeEdit = { which, key: g.key }; redraw(); } }, [ov ? "Change" : "Test with…"]),
            ov && !editing ? el("button", { class: "btn small secondary load-test-tubing-try", title: "Back to this cage's own tubing", onclick: () => setOverride(which, g.key, null) }, ["Reset"]) : null,
          ]);
          if (!editing) return row;
          // The other tubing: a material, an outside diameter and a wall, in inches.
          const mat = el("select", { "aria-label": "Material" }, Object.entries(window.CageStress.MATERIALS).filter(([id]) => id !== "other").map(([id, m]) =>
            el("option", { value: id, selected: id === tested.material }, [m.label])));
          const dIn = el("input", { type: "number", step: "0.001", min: "0.5", max: "3", value: inches(tested.D), "aria-label": "Outside diameter, in inches" });
          const tIn = el("input", { type: "number", step: "0.001", min: "0.03", max: "0.3", value: inches(tested.t), "aria-label": "Wall thickness, in inches" });
          const apply = () => {
            const D = parseFloat(dIn.value) * 25.4, t = parseFloat(tIn.value) * 25.4;
            if (!(D > 5 && t > 0.3 && t < D / 2)) { dIn.focus(); return; }
            const spec = { material: mat.value, D, t };
            // (the cage's own tubing picked again: no override)
            setOverride(which, g.key, loadTestGroupKey(spec) === g.key ? null : spec);
          };
          return el("div", {}, [row, el("div", { class: "load-test-tubing-edit" }, [
            el("span", { class: "load-test-muted" }, ["Test with:"]), mat,
            el("label", {}, [dIn, "\" diameter"]), el("label", {}, ["× ", tIn, "\" wall"]),
            el("button", { class: "btn small", onclick: apply }, ["Test"]),
            el("button", { class: "btn small secondary", onclick: () => { loadTestTubeEdit = null; redraw(); } }, ["Cancel"]),
          ])]);
        }),
        // Its gussets, in grey on the model.
        (() => {
          const gs = loadTestGussetMeshes(c);
          return el("div", { class: "load-test-tubing-item", title: gs.map((g) => g.file.replace(/\.stl$/i, "")).join(", ") }, [
            el("span", { class: "load-test-tubing-swatch", style: "background:#6f7b8b" }),
            el("span", {}, [gs.length ? "Gussets -- " + gs.length : "No gussets"]),
          ]);
        })(),
      ])),
    ]);
  }
  // Both views drawn (again) with this factor (the slider while it moves).
  // The test library's list to select from is what Part 9 shows.
  function loadTestLibraryShown() {
    const lt = state.loadTest;
    return !!lt && lt.mode === "all" && !loadTestAllBusy && (!loadTestAllUsable() || loadTestNotResults());
  }
  // A test on the model and its result boxes: setting up one (Add a new test),
  // or in the test library, one picked from results run for this cage.
  function loadTestShowsOne() {
    const lt = state.loadTest;
    return !lt || lt.mode !== "all" || (!loadTestAllBusy && !loadTestNotResults() && !!state.loadTestAllFocus && loadTestAllUsable());
  }
  // Selecting the tests: the one under the pointer (or just ticked, on a touch
  // screen) shown on the model -- its plate where it pushes and which way, as
  // Add a new test shows it: nothing solved (stress.js's preview), each kept
  // for the cage as it is. { spec, name } or null.
  let loadTestHover = null, loadTestHoverTimer = 0;
  const loadTestHoverCache = new Map();
  function loadTestHoverSet(t) {
    clearTimeout(loadTestHoverTimer);
    // (a moment's pause: sweeping the pointer down the list draws only where it stops)
    loadTestHoverTimer = setTimeout(() => {
      loadTestHover = t ? { spec: t.spec, name: t.where + " -- " + t.load + (t.label ? ", " + t.label : "") } : null;
      if (loadTestHover) loadTestPreviewHover();
      else { loadTestClearView(); syncLoadTestViewer(true, ""); }
      loadTestSyncCompareCaption();
    }, t ? 120 : 200);
  }
  function loadTestPreviewHover() {
    const h = loadTestHover;
    if (!h || !window.CageView || state.activeTab !== LOAD_TEST_PHASE) return;
    const geo = window.CageView.stressGeometry();
    if (!geo) return;
    const assumed = {}, baseSections = {};
    geo.tubes.forEach((p) => { baseSections[p.file] = loadTestSection(p.file, assumed); });
    const sections = loadTestApplyOverrides(baseSections, "current");
    const pillarGusset = { left: geo.gussets.includes("A-pillar gusset left.stl"), right: geo.gussets.includes("A-pillar gusset right.stl") };
    const weightKg = loadTestWeightKg() || 1200;
    const key = [loadTestKey(h.spec), weightKg, loadTestGeoKey(geo), JSON.stringify(sections), JSON.stringify(geo.gussets)].join("|");
    let out = loadTestHoverCache.get(key);
    if (!out) {
      out = window.CageStress.compute({ tubes: geo.tubes, feet: geo.feet, sections, spec: h.spec,
        opts: { weightKg, pillarGusset, gussets: geo.gussetBoxes || [], preview: true } });
      if (loadTestHoverCache.size > 80) loadTestHoverCache.clear();
      loadTestHoverCache.set(key, out);
    }
    const r = out.result || {};
    window.CageView.showStress({ curves: out.curves || [], frames: null, stamp: r.stamp || null, fixed: r.fixed || [], marks: [], scale: 1,
      limit: r.stamp ? r.limit : 0, fia: r.fia, fileColors: loadTestFileColors({ sections }), gussets: geo.gussetMeshes || [],
      gussetOffsets: r.gussetOffsets, gussetTris: r.gussetTris });
    loadTestShown = true;
    syncLoadTestViewer(true, r.stamp ? h.name + ": where it pushes." : h.name + ": " + (r.error || "not on this cage."));
    // (and the cage kept for comparison: the same plate, where it pushes on that one)
    const kept = loadTestKeptCage();
    if (kept && kept.geo && loadTestCompareEl && loadTestCompareEl.isConnected && window.CageView.showCompare) {
      const kkey = [loadTestKey(h.spec), weightKg, "kept", loadTestKeptStamp()].join("|");
      let kout = loadTestHoverCache.get(kkey);
      if (!kout) {
        kout = window.CageStress.compute({ tubes: kept.geo.tubes, feet: kept.geo.feet, sections: kept.sections, spec: h.spec,
          opts: { weightKg, pillarGusset: kept.pillarGusset || { left: false, right: false }, gussets: kept.geo.gussetBoxes || [], preview: true } });
        if (loadTestHoverCache.size > 80) loadTestHoverCache.clear();
        loadTestHoverCache.set(kkey, kout);
      }
      const kr = kout.result || {};
      window.CageView.showCompare(loadTestCompareEl, kout.curves && kout.curves.length ? { curves: kout.curves, frames: null, stamp: kr.stamp || null, fixed: kr.fixed || [], marks: [], scale: 1,
        limit: kr.stamp ? kr.limit : 0, fia: kr.fia, fileColors: loadTestFileColors(kept), gussets: loadTestGussetMeshes(loadTestKept),
        gussetOffsets: kr.gussetOffsets, gussetTris: kr.gussetTris } : loadTestKeptRestSpec());
    }
  }
  // The kept cage as the load test takes it, nothing pushed: its view's spec
  // (no test on the model yet, or none run on it) -- or null.
  function loadTestKeptRestSpec() {
    const cage = loadTestKeptCage();
    if (!cage || !cage.geo || !window.CageStress || !loadTestCompareEl || !loadTestCompareEl.isConnected) return null;
    const key = loadTestKeptStamp();
    if (!loadTestKept.rest || loadTestKept.rest.key !== key) {
      try {
        const frame = window.CageStress.buildFrame(cage.geo.tubes, cage.geo.feet, (file) => cage.sections[file] || {});
        if (!frame.elems.length) return null;
        const curves = window.CageStress.elementCurves(frame, { u: frame.nodes.map(() => [0, 0, 0]) }, 4);
        loadTestKept.rest = { key, curves, fixed: frame.fixed.map((n) => frame.nodes[n]) };
      } catch (e) { return null; }
    }
    const rest = loadTestKept.rest;
    return { curves: rest.curves, frames: null, fixed: rest.fixed, marks: [], scale: 1, fileColors: loadTestFileColors(cage), gussets: loadTestGussetMeshes(loadTestKept) };
  }
  // The current cage as the load test takes it, nothing pushed: in its tubing
  // colors, as the kept cage and the results show it (not the checklist's
  // colors) -- or null before it's been taken (no test run on it yet).
  let loadTestCurrentRest = null; // { key, curves, fixed }
  function loadTestCurrentRestSpec() {
    const cage = loadTestRun && loadTestRun.cage;
    if (!cage || !cage.geo || !window.CageStress) return null;
    const key = loadTestGeoKey(cage.geo) + "|" + JSON.stringify(cage.sections);
    if (!loadTestCurrentRest || loadTestCurrentRest.key !== key) {
      try {
        const frame = window.CageStress.buildFrame(cage.geo.tubes, cage.geo.feet, (file) => cage.sections[file] || {});
        if (!frame.elems.length) return null;
        const curves = window.CageStress.elementCurves(frame, { u: frame.nodes.map(() => [0, 0, 0]) }, 4);
        loadTestCurrentRest = { key, curves, fixed: frame.fixed.map((n) => frame.nodes[n]) };
      } catch (e) { return null; }
    }
    const rest = loadTestCurrentRest;
    return { curves: rest.curves, frames: null, fixed: rest.fixed, marks: [], scale: 1, fileColors: loadTestFileColors(cage), gussets: loadTestGussetMeshes(cage) };
  }
  // No test on the model: the cage as it is, and the kept cage as it is.
  function loadTestClearView() {
    const rest = state.activeTab === LOAD_TEST_PHASE ? loadTestCurrentRestSpec() : null;
    if (rest) { window.CageView.showStress(rest); loadTestShown = true; }
    else if (loadTestShown) { window.CageView.showStress(null); applyCageModel(); loadTestShown = false; }
    if (window.CageView.showCompare) window.CageView.showCompare(loadTestCompareEl, loadTestKeptRestSpec());
  }
  function loadTestDraw(scaleSetting) {
    const lt = state.loadTest;
    const r = loadTestRun && loadTestRun.result;
    const factor = loadTestScale(r && !r.error ? r : null, scaleSetting);
    if (r && !r.error) {
      window.CageView.showStress({ curves: loadTestRun.curves, frames: loadTestRun.curves.frames, peak: r.peak, stamp: r.stamp, fixed: r.fixed, marks: r.marks, scale: factor, limit: r.limit, fia: r.fia, fileColors: loadTestFileColors(loadTestRun.cage), gussets: loadTestGussetMeshes(loadTestRun.cage), gussetOffsets: r.gussetOffsets, gussetTris: r.gussetTris });
    }
    const kr = loadTestKeptRun && loadTestKeptRun.result;
    window.CageView.showCompare(loadTestCompareEl, loadTestKept && kr && !kr.error && loadTestCompareEl && loadTestCompareEl.isConnected
      ? { curves: loadTestKeptRun.curves, frames: loadTestKeptRun.curves.frames, peak: kr.peak, stamp: kr.stamp, fixed: kr.fixed, marks: kr.marks, scale: factor, limit: kr.limit, fia: kr.fia, fileColors: loadTestFileColors(loadTestKeptCage()), gussets: loadTestGussetMeshes(loadTestKept), gussetOffsets: kr.gussetOffsets, gussetTris: kr.gussetTris } : loadTestKeptRestSpec());
    return factor;
  }
  function loadTestGeoKey(geo) {
    let h = 0;
    geo.tubes.forEach((p) => {
      const a = p.positions, step = Math.max(1, Math.floor(a.length / 53));
      h = (h * 31 + a.length) | 0;
      for (let i = 0; i < a.length; i += step) h = (h * 31 + Math.round(a[i])) | 0;
    });
    return h;
  }
  // A load test, run in a Web Worker (stress.js again) so the page stays
  // responsive while a cage folds -- a few seconds for a full cage. A new
  // request while one runs replaces it (that worker is stopped); without
  // workers, run here. Resolves to { result, curves } (curves.frames: the steps).
  let loadTestWorker = null, loadTestJobs = 0;
  // The step of the push the 3D view shows (null: no steps), for loadTestTubeLoad.
  let loadTestShownStep = null;
  // A tube's load in the test shown, for its hover label: how close it comes
  // to bending for good (stress over yield) at the step shown, and its peak
  // over the whole push. (Tubes are only colored past 40% -- this shows the
  // rest.) A tube's curves are its runs between joints; the most loaded wins.
  function loadTestTubeLoad(file) {
    const curves = loadTestRun && loadTestRun.result && !loadTestRun.result.error && loadTestRun.curves;
    if (!curves) return null;
    const frames = curves.frames;
    const k = frames && loadTestShownStep != null && frames[loadTestShownStep] ? loadTestShownStep : null;
    let now = 0, peak = 0, found = false;
    curves.forEach((c, i) => {
      if (c.file !== file) return;
      found = true;
      peak = Math.max(peak, ...c.util);
      if (frames) frames.forEach((f) => { peak = Math.max(peak, ...f.util[i]); });
      now = Math.max(now, ...(k != null ? frames[k].util[i] : c.util));
    });
    if (!found) return null;
    // (2: broken -- see stress.js's utilOf; 1: bent for good)
    const short = (u) => (u >= 2 ? "broken" : u >= 1 ? "bent for good" : Math.round(u * 100) + "%");
    const now_ = short(now), peak_ = short(peak);
    return (/%$/.test(now_) ? now_ + " of what bends it for good" : now_) + (peak_ !== now_ ? " (peak: " + peak_ + ")" : "");
  }
  function loadTestCompute(cage, spec, weightKg) {
    const noCage = { result: { error: "There's no cage to test yet: pick its design in " + partName(1) + "." }, curves: [] };
    if (!cage.geo.tubes.length) return Promise.resolve(noCage);
    const job = { tubes: cage.geo.tubes, feet: cage.geo.feet, sections: cage.sections, spec, opts: { weightKg, pillarGusset: cage.pillarGusset, gussets: cage.geo.gussetBoxes || [] } };
    const done = (out) => {
      if (out.error) return { result: { error: "The load test couldn't be computed: " + out.error }, curves: [] };
      if (out.result && out.result.error === "no cage") return noCage;
      const curves = out.curves || [];
      if (out.frames) curves.frames = out.frames;
      return { result: out.result, curves };
    };
    if (typeof Worker === "undefined") return Promise.resolve(done(window.CageStress.compute(job)));
    return new Promise((resolve) => {
      if (loadTestWorker && loadTestWorker.busy) { loadTestWorker.terminate(); loadTestWorker = null; }
      if (!loadTestWorker) {
        const src = (document.querySelector('script[src^="stress.js"]') || {}).src || "stress.js";
        try { loadTestWorker = new Worker(src); } catch (e) { resolve(done(window.CageStress.compute(job))); return; }
      }
      const w = loadTestWorker, id = ++loadTestJobs;
      w.busy = true;
      w.onmessage = (ev) => { if (ev.data.id !== id) return; w.busy = false; resolve(done(ev.data)); };
      w.onerror = () => { w.busy = false; loadTestWorker = null; resolve(done(window.CageStress.compute(job))); };
      w.postMessage(Object.assign({ id }, job));
    });
  }
  let loadTestRequest = null; // (the newest request's key: an older one's result arriving late is dropped)
  // Runs (or re-shows) the load test for the model as applyState last drew
  // it -- and for the kept cage -- while Part 9 is open; puts the model back otherwise.
  // On the model while Part 9 is open: its numbers on it (as the kept cage's
  // view has), and no Ghost bars / Occupants (nothing for them to do there).
  // Each 3D view's numbers at the step it shows (cage_view.js onStressStep --
  // both views at the same force till one gives way): the force, in green once
  // past the test's reference (FIA) force; how far the plate has pushed in,
  // in red once past its limit; and from the step it gives way, the most it
  // held. Also on the exported video.
  const loadTestStepTexts = { main: null, compare: null }; // { parts: [{ text, cls }] } or null
  function loadTestStepInfo(view, fr, past, F, held) {
    if (!fr) return null;
    const run = view === "main" ? loadTestRun : loadTestKeptRun;
    const r = run && run.result && !run.result.error ? run.result : null;
    // (the force at this step: past the most a cage holds, what it still takes as it folds)
    const R = F != null ? F : Math.abs(fr.R);
    const parts = [
      { text: loadTestDaN(R), cls: r && r.force > 0 && R > r.force * (1 + 1e-6) ? "ok" : "" },
      { text: " · ", cls: "" },
      // (held: past its last computed step, given way -- the fold not followed further: at least that far)
      { text: fr.s.toFixed(1) + (held ? "+" : "") + " mm", cls: r && r.limit > 0 && fr.s > r.limit ? "over" : "" },
    ];
    const gave = !!(past && r && (r.toFailure ? !loadTestHeldToEnd(r) : r.collapsed));
    if (gave) parts.push({ text: " · ", cls: "" }, { text: "gave way at " + loadTestDaN(r.peak), cls: "over" });
    return { parts, gave };
  }
  // Each view's force-deflection graph, as the animation goes: { pts: [{ F, s,
  // past }], k (the step shown), FMax, sMax (the 2 views' common scales),
  // limit, force, color } or null. Drawn on its view and in the video.
  const loadTestGraphs = { main: null, compare: null };
  // The graph in a box (x, y, w, h -- canvas px; u: the size of its text and lines).
  function loadTestDrawGraph(ctx, x, y, w, h, g, u) {
    if (!g || !g.pts || g.pts.length < 2) return;
    ctx.save();
    ctx.fillStyle = "rgba(20,23,28,0.82)";
    ctx.fillRect(x, y, w, h);
    const padL = 34 * u, padR = 10 * u, padT = 12 * u, padB = 22 * u;
    const X0 = x + padL, X1 = x + w - padR, Y0 = y + h - padB, Y1 = y + padT;
    const FMax = Math.max(1, g.FMax, g.force > 0 && g.force < 1.5 * g.FMax ? g.force : 0) * 1.05;
    const sMax = Math.max(1, g.sMax, g.limit > 0 && g.limit < 2 * g.sMax ? g.limit : 0) * 1.08;
    const px = (F) => X0 + (F / FMax) * (X1 - X0), py = (sv) => Y0 - (sv / sMax) * (Y0 - Y1);
    // (the axes, and their ends' values: force across, push up)
    ctx.strokeStyle = "#6b7480"; ctx.lineWidth = 1 * u;
    ctx.beginPath(); ctx.moveTo(X0, Y1); ctx.lineTo(X0, Y0); ctx.lineTo(X1, Y0); ctx.stroke();
    ctx.fillStyle = "#9aa4b2"; ctx.font = Math.round(10 * u) + "px system-ui, sans-serif";
    ctx.textBaseline = "top"; ctx.textAlign = "right";
    ctx.fillText(loadTestDaN(FMax / 1.05), X1, Y0 + 5 * u);
    ctx.textAlign = "left"; ctx.fillText("0", X0 - 4 * u, Y0 + 5 * u);
    ctx.textBaseline = "middle"; ctx.textAlign = "right";
    // (its value, then "mm" under it: 3 digits and the unit didn't fit beside the axis)
    ctx.fillText(String(Math.round(sMax / 1.08)), X0 - 4 * u, Y1 + 2 * u);
    ctx.fillText("mm", X0 - 4 * u, Y1 + 14 * u);
    // (the limit, dashed red; the reference force, dashed green)
    ctx.setLineDash([4 * u, 3 * u]);
    if (g.limit > 0 && g.limit <= sMax) { ctx.strokeStyle = "#e5484d"; ctx.beginPath(); ctx.moveTo(X0, py(g.limit)); ctx.lineTo(X1, py(g.limit)); ctx.stroke(); }
    if (g.force > 0 && g.force <= FMax) { ctx.strokeStyle = "#46a758"; ctx.beginPath(); ctx.moveTo(px(g.force), Y0); ctx.lineTo(px(g.force), Y1); ctx.stroke(); }
    ctx.setLineDash([]);
    // (the curve so far: in the cage's color, red from the step it gives way)
    const k = Math.max(0, Math.min(g.pts.length - 1, g.k));
    ctx.lineWidth = 2 * u; ctx.lineJoin = "round";
    for (let i = 1; i <= k; i++) {
      const a = g.pts[i - 1], b = g.pts[i];
      ctx.strokeStyle = b.past && g.gave ? "#ff6b63" : g.color;
      ctx.beginPath(); ctx.moveTo(px(a.F), py(a.s)); ctx.lineTo(px(b.F), py(b.s)); ctx.stroke();
    }
    const c = g.pts[k];
    ctx.fillStyle = c.past && g.gave ? "#ff6b63" : g.color;
    ctx.beginPath(); ctx.arc(px(c.F), py(c.s), 3.5 * u, 0, 2 * Math.PI); ctx.fill();
    ctx.restore();
  }
  function syncLoadTestStep(view, fr, past, F, held, ser) {
    const info = loadTestStepInfo(view, fr, past, F, held);
    loadTestStepTexts[view] = info;
    // (its graph, drawn on its view)
    const run = view === "main" ? loadTestRun : loadTestKeptRun;
    const r = run && run.result && !run.result.error ? run.result : null;
    const css = getComputedStyle(document.documentElement);
    loadTestGraphs[view] = info && ser && ser[view] ? { pts: ser[view], k: ser.k, FMax: ser.FMax, sMax: ser.sMax, limit: r ? r.limit : 0, force: r ? r.force : 0, gave: !!(r && (r.toFailure ? !loadTestHeldToEnd(r) : r.collapsed)),
      color: (css.getPropertyValue(view === "main" ? "--cage-current" : "--cage-kept") || "").trim() || (view === "main" ? "#2563eb" : "#db2777") } : null;
    {
      const host = view === "main" ? document.getElementById("cageViewerContainer") : loadTestCompareEl;
      let cv = host && host.querySelector(":scope > .load-test-graph");
      if (!cv && host && loadTestGraphs[view]) { cv = el("canvas", { class: "load-test-graph" }); host.appendChild(cv); }
      const on = !!loadTestGraphs[view] && (view !== "main" || !!document.querySelector("#cageViewerContainer .cage-viewer-badges.load-test-on"));
      if (cv) {
        cv.hidden = !on;
        if (on) {
          const dpr = window.devicePixelRatio || 1, cw = cv.clientWidth || 220, ch = cv.clientHeight || 140;
          if (cv.width !== Math.round(cw * dpr)) cv.width = Math.round(cw * dpr);
          if (cv.height !== Math.round(ch * dpr)) cv.height = Math.round(ch * dpr);
          const gx = cv.getContext("2d");
          gx.clearRect(0, 0, cv.width, cv.height);
          loadTestDrawGraph(gx, 0, 0, cv.width, cv.height, loadTestGraphs[view], dpr);
        }
      }
    }
    // (From the step it gives way: its view framed in red, flashing a moment -- style.css .load-test-failed.)
    const box = view === "main" ? document.getElementById("cageViewerContainer") : loadTestCompareEl;
    if (box) box.classList.toggle("load-test-failed", !!(info && info.gave) && (view !== "main" || !!document.querySelector("#cageViewerContainer .cage-viewer-badges.load-test-on")));
    let node;
    if (view === "main") {
      const badges = document.querySelector("#cageViewerContainer .cage-viewer-badges");
      node = document.getElementById("cageViewerLoadTestStep");
      if (!node && badges && info) {
        node = document.createElement("div");
        node.id = "cageViewerLoadTestStep";
        node.className = "cage-viewer-load-info cage-viewer-load-step";
        badges.appendChild(node);
      }
      if (node && badges && !badges.classList.contains("load-test-on")) { node.hidden = true; return; }
    } else {
      if (!loadTestCompareEl) return;
      node = loadTestCompareEl.querySelector(".load-test-step-badge");
      if (!node && info) { node = el("div", { class: "load-test-step-badge" }); loadTestCompareEl.appendChild(node); }
    }
    if (!node) return;
    node.innerHTML = "";
    if (info) info.parts.forEach((p) => node.appendChild(el("span", p.cls ? { class: "load-test-step-" + p.cls } : {}, [p.text])));
    node.hidden = !info;
    // (its graph just under them, on the left: clear of the cage in the middle)
    const host = view === "main" ? document.getElementById("cageViewerContainer") : loadTestCompareEl;
    const cv = host && host.querySelector(":scope > .load-test-graph");
    const above = view === "main" ? host && host.querySelector(".cage-viewer-badges") : node;
    if (cv && above && !cv.hidden) cv.style.top = Math.round(above.getBoundingClientRect().bottom - host.getBoundingClientRect().top + 6) + "px";
  }
  if (window.CageView && window.CageView.onStressStep) window.CageView.onStressStep(syncLoadTestStep);
  function syncLoadTestViewer(on, text, over) {
    ["cageViewerGhostToggle", "cageViewerDriverToggle"].forEach((id) => {
      const b = document.getElementById(id);
      if (b && on) b.style.display = "none";
      else if (b && id === "cageViewerDriverToggle") b.style.display = "";
      // (Ghost bars: syncPart3Controls decides, before this.)
    });
    // The cage's name in place of the Frog Safety score and compliance
    // badges (style.css hides them under .load-test-on).
    const badges = document.querySelector("#cageViewerContainer .cage-viewer-badges");
    if (badges) badges.classList.toggle("load-test-on", !!on);
    // (Comparing: the current cage's color on its view, as on its results.)
    const viewer = document.getElementById("cageViewerContainer");
    if (viewer) viewer.classList.toggle("load-test-current", !!on && !!loadTestKept);
    // (and, on a wide screen, half the window's height, so the kept cage's
    // view fits under it -- style.css body.load-test-comparing)
    const comparing = !!on && !!loadTestKept;
    if (document.body.classList.contains("load-test-comparing") !== comparing) {
      document.body.classList.toggle("load-test-comparing", comparing);
      if (window.CageView && window.CageView.resize) window.CageView.resize();
    }
    let nameBadge = document.getElementById("cageViewerLoadTestName");
    if (!nameBadge && badges && on) {
      nameBadge = document.createElement("span");
      nameBadge.id = "cageViewerLoadTestName";
      nameBadge.className = "cage-viewer-safety-score cage-viewer-load-name";
      badges.insertBefore(nameBadge, badges.firstChild);
    }
    if (nameBadge) {
      nameBadge.textContent = "Current cage: " + loadTestCageName();
      nameBadge.hidden = !on;
    }
    let info = document.getElementById("cageViewerLoadTestInfo");
    if (!info) {
      if (!badges || !on) return;
      info = document.createElement("div");
      info.id = "cageViewerLoadTestInfo";
      badges.appendChild(info);
    }
    // (text undefined: as it was -- the buttons only)
    if (text !== undefined) {
      info.className = "cage-viewer-load-info" + (over ? " over" : "");
      info.textContent = text || "";
    }
    info.hidden = !on || !info.textContent;
    const step = document.getElementById("cageViewerLoadTestStep");
    if (step) step.hidden = !on || !loadTestStepTexts.main;
  }
  function syncLoadTest() {
    // (The report drawing its own tests on the model: left alone meanwhile.)
    if (loadTestReporting) return;
    if (!LOAD_TEST_ON || state.activeTab !== LOAD_TEST_PHASE || !window.CageStress || !window.CageView || !window.CageView.stressGeometry) {
      if (state.loadTestPicking) loadTestStopPick();
      syncLoadTestViewer(false);
      if (loadTestShown) { window.CageView.showStress(null); loadTestShown = false; }
      if (window.CageView && window.CageView.showCompare) window.CageView.showCompare(null, null);
      return;
    }
    const lt = loadTestState();
    // Setting up a new test (Add a new test): no simulation -- they run in the
    // test library only. The cage drawn as in the rest of the part (its tubing
    // colors, its gussets), as it is, with the plate where it'll push and the
    // way it'll push (a preview from stress.js: nothing solved).
    if (lt.mode !== "all") {
      // (what the preview found wrong, if anything: no tube under the plate, say)
      const setupText = (err) => "Setting up a new test: " + (err || "the plate and where it pushes. It runs in the test library.");
      syncLoadTestViewer(true, setupText(loadTestPreviewError));
      if (window.CageView.showCompare) window.CageView.showCompare(null, null);
      const spec = loadTestSpec(lt), weightKg = loadTestWeightKg() || 1200;
      window.CageView.onReady(() => setTimeout(() => {
        if (state.activeTab !== LOAD_TEST_PHASE || state.loadTest.mode === "all") return;
        const geo = window.CageView.stressGeometry();
        if (!geo) return;
        const assumed = {}, baseSections = {};
        geo.tubes.forEach((p) => { baseSections[p.file] = loadTestSection(p.file, assumed); });
        const sections = loadTestApplyOverrides(baseSections, "current");
        const pillarGusset = { left: geo.gussets.includes("A-pillar gusset left.stl"), right: geo.gussets.includes("A-pillar gusset right.stl") };
        const key = [loadTestKey(spec), weightKg, loadTestGeoKey(geo), JSON.stringify(sections), JSON.stringify(geo.gussets)].join("|");
        if (loadTestPreviewKey === key && loadTestShown) return;
        loadTestPreviewKey = key;
        const out = window.CageStress.compute({ tubes: geo.tubes, feet: geo.feet, sections, spec,
          opts: { weightKg, pillarGusset, gussets: geo.gussetBoxes || [], preview: true } });
        const r = out.result || {};
        window.CageView.showStress({ curves: out.curves || [], frames: null, stamp: r.stamp || null, fixed: r.fixed || [], marks: [], scale: 1,
          limit: r.stamp ? r.limit : 0, fia: r.fia, fileColors: loadTestFileColors({ sections }), gussets: geo.gussetMeshes || [],
          gussetOffsets: r.gussetOffsets, gussetTris: r.gussetTris });
        loadTestShown = true;
        if ((r.error || null) !== loadTestPreviewError) { loadTestPreviewError = r.error || null; syncLoadTestViewer(true, setupText(loadTestPreviewError)); }
      }, 0));
      return;
    }
    loadTestPreviewKey = null;
    // (Landing on the part: its test shown at the end of the push, paused.)
    const landing = !loadTestShown;
    syncLoadTestViewer(true);
    const spec = loadTestSpec(lt);
    const weightKg = loadTestWeightKg() || 1200;
    // (After this render's applyState: what's lit is what's tested.)
    window.CageView.onReady(() => setTimeout(() => {
      if (state.activeTab !== LOAD_TEST_PHASE) return;
      const geo = window.CageView.stressGeometry();
      if (!geo) return;
      const assumed = {};
      const baseSections = {};
      geo.tubes.forEach((p) => { baseSections[p.file] = loadTestSection(p.file, assumed); });
      // (tested with any tubing picked instead, in the tubing legend)
      const sections = loadTestApplyOverrides(baseSections, "current");
      const pillarGusset = { left: geo.gussets.includes("A-pillar gusset left.stl"), right: geo.gussets.includes("A-pillar gusset right.stl") };
      const key = [loadTestKey(spec), weightKg, loadTestGeoKey(geo), JSON.stringify(sections), JSON.stringify(pillarGusset), JSON.stringify(geo.gussets)].join("|");
      loadTestCurrentCageKey = key.split("|").slice(1).join("|");
      // (the cage itself, without what's only tested with it: the car weight, the tubing picked in the legend)
      loadTestCurrentDesignKey = [loadTestGeoKey(geo), JSON.stringify(baseSections), JSON.stringify(pillarGusset), JSON.stringify(geo.gussets)].join("|");
      // (the list drawn before these keys were known: drawn again once, with its out of date note or without)
      if (lt.mode === "all" && !loadTestAllBusy && !loadTestNotResults() && loadTestAllUsable() && loadTestAllStale() !== loadTestStaleDrawn) { loadTestStaleDrawn = loadTestAllStale(); setTimeout(render, 0); return; }
      const keptKey = loadTestKept ? [loadTestKey(spec), weightKg, loadTestKeptStamp()].join("|") : null;
      const shown = () => {
        const r = loadTestRun.result;
        // (The test library with no test picked from its results -- or running
        // them: no test on the model, only the cage, "Computing…" while they run.)
        if (!loadTestShowsOne()) { if (loadTestHover && loadTestLibraryShown()) loadTestPreviewHover(); else { loadTestHover = null; loadTestClearView(); } }
        else {
          loadTestDraw();
          // (An error leaves the plain model: applyState again.)
          if (r.error && loadTestShown) { window.CageView.showStress(null); applyCageModel(); }
          loadTestShown = !r.error;
          if (landing && window.CageView.stressControl) window.CageView.stressControl("seek", 1);
        }
        fillLoadTestResults();
        // (The library's results shown, for a cage they weren't run on -- a new
        // one loaded, or its design changed: the selected tests run again, for
        // this one. Not for the car weight or a tubing picked to test with: those
        // only leave the results out of date, till Run them again -- several
        // can be changed first. Not before they've been run at all: the user selects them first.
        // Nor for a cage kept for comparison, or cleared: only the current cage
        // changing runs them; for the other, the user presses Run.)
        if (lt.mode === "all" && loadTestAll && loadTestAll.key !== loadTestCurrentCageKey && loadTestAll.designKey !== loadTestCurrentDesignKey && !loadTestNotResults() && !loadTestAllFresh() && !loadTestAllBusy && !loadTestReporting && loadTestRun && loadTestRun.cage && !r.error) {
          loadTestAll = null;
          setTimeout(runAllLoadTests, 0);
        }
      };
      const fresh = loadTestRun && loadTestRun.key === key && (!loadTestKept || (loadTestKeptRun && loadTestKeptRun.key === keptKey));
      if (fresh) { shown(); return; }
      // (The results out of date -- the car weight or a tubing changed: the test picked
      // keeps its result as run, nothing runs till Run them again.)
      if (lt.mode === "all" && loadTestAllStale() && loadTestRun && loadTestRun.result) {
        // (the cage as it's to be tested now -- its tubing picked, its legend -- for Run them again)
        loadTestRun = Object.assign({}, loadTestRun, { cage: { geo, sections, baseSections, pillarGusset, labels: loadTestLabels(geo) } });
        // (its old result not drawn: the cage as it is, both cages, till it runs again)
        loadTestClearView();
        fillLoadTestResults();
        return;
      }
      loadTestBusy = true;
      fillLoadTestResults();
      const request = key + "#" + keptKey;
      if (loadTestRequest === request) return; // (already on it)
      loadTestRequest = request;
      // (the cage's first run since the page loaded -- landing on the part after
      // a reload: the test library drew before there was a cage to run, its Run
      // button off, so it's drawn again once there is one)
      const firstCage = !(loadTestRun && loadTestRun.cage);
      // (the results just run with other settings -- the car weight, a tubing -- not yet
      // usable till this cage's run matches them: the list drawn again once it does)
      const listWaiting = state.loadTest.mode === "all" && !!loadTestAll && !loadTestAllUsable();
      (async () => {
        if (!loadTestRun || loadTestRun.key !== key) {
          const cage = { geo, sections, baseSections, pillarGusset, labels: loadTestLabels(geo) };
          const out = await loadTestCompute(cage, spec, weightKg);
          if (loadTestRequest !== request) return;
          loadTestRun = Object.assign({ key, spec: loadTestKey(spec), assumed, cage }, out);
        }
        if (loadTestKept && (!loadTestKeptRun || loadTestKeptRun.key !== keptKey)) {
          const out = await loadTestCompute(loadTestKeptCage(), spec, weightKg);
          if (loadTestRequest !== request) return;
          loadTestKeptRun = Object.assign({ key: keptKey }, out);
        }
        loadTestBusy = false;
        loadTestRequest = null;
        if (state.activeTab === LOAD_TEST_PHASE) {
          shown();
          if ((firstCage || (listWaiting && loadTestAllUsable())) && loadTestRun && loadTestRun.cage && state.loadTest.mode === "all") render();
        }
      })();
    }, 0));
  }
  // The FIA's own static load tests: their article in its homologation
  // regulations for safety cages, linked (a span, or null for another test).
  var FIA_SAFETY_CAGE_REGS_URL = "https://www.motorsport.co.za/wp-content/uploads/2026/06/Art-1.10_2026-FIA-Homologation-Regulations-For-Safety-Cages_27.03.2026.pdf";
  var LOAD_TEST_FIA_ARTICLE = { main_vertical: "2.2.1", front_corner: "2.2.2", main_side: "2.2.3" };
  function loadTestArticleLink(kind, before) {
    const art = LOAD_TEST_FIA_ARTICLE[kind];
    if (!art) return null;
    return el("span", { class: "load-test-fia-art" }, [before || "", el("a", { href: FIA_SAFETY_CAGE_REGS_URL, target: "_blank", rel: "noopener",
      title: "FIA 2026 Homologation Regulations for Safety Cages, Art. " + art, onclick: (e) => e.stopPropagation() }, ["FIA Art. " + art])]);
  }
  function loadTestDescription(spec, w) {
    const side = spec.side === "right" ? "right" : "left";
    const foot = (LOAD_TEST_FEET.find(([id]) => id === spec.foot) || [null, ""])[1].toLowerCase();
    const along = /^front/.test(spec.foot || "") ? "from the front" : "from the rear";
    switch (spec.kind) {
      case "main_vertical": return "7.5 × " + w + " daN pushed straight down across the whole top of the main hoop by a rigid plate as wide as the hoop: the FIA's main rollbar test.";
      case "main_corner": return "3.5 × " + w + " daN on the main hoop's top " + side + " corner, through a 450 × 250 mm plate tilted 5° to the rear and 25° outward: the FIA's front rollbar test, on the main hoop.";
      case "main_side": return "3.5 × " + w + " daN pushed in on the main hoop's " + side + " upright, 550 mm above its foot, by a 450 × 250 mm plate: the FIA's side load test.";
      case "wrc_side_cog": return "3.5 × " + w + " daN pushed in on the " + side + " side by a 10\" (254 mm) pole, upright, where the door bars cross -- the door bars first, then whatever it reaches further in, up to the roof rail. Modeled on the FIA's side impact at the centre of gravity (a pole at 45 km/h) for the WRC27 cars.";
      case "wrc_side_main": return "3.5 × " + w + " daN pushed in on the " + side + " side by a 10\" (254 mm) pole, upright, at the main hoop's upright, from its foot to the roof rail. Modeled on the FIA's side impact at the main rollbar (a pole at 45 km/h) for the WRC27 cars.";
      case "wrc_roof_main": return "3.5 × " + w + " daN on the main hoop's top " + side + " corner, pushed down and in at 45° by a 450 × 250 mm plate (its long side along the car), as the roof lands in a rollover. Modeled on the FIA's roof impact at the main rollbar for the WRC27 cars.";
      case "wrc_roof_front": return "3.5 × " + w + " daN on the front hoop's top " + side + " corner, above the A-pillar in front of the crew, pushed down and in at 45° by a 450 × 250 mm plate (its long side along the car), as the roof lands in a rollover. Modeled on the FIA's roof impact at the lateral rollbar for the WRC27 cars.";
      case "wrc_frontal": return "3.5 × " + w + " daN pushing the strut towers, where a 253-25 or the transverse bars reach them, toward the rear together, as the front of the car is crushed in -- with no bar to the towers, both front feet; every foot that isn't pushed fixed. Modeled on the FIA's frontal impact for the WRC27 cars.";
      case "wrc_rear": return "3.5 × " + w + " daN pushing both backstay feet toward the front together, as the rear of the car is pushed in; the front and main hoop feet fixed. Modeled on the FIA's rear impact for the WRC27 cars.";
      case "front_vertical": return "7.5 × " + w + " daN pushed straight down across the whole top of the front hoop by a rigid plate as wide as the hoop: the FIA's main rollbar test, on the front hoop.";
      case "front_corner": return "3.5 × " + w + " daN on the front hoop's top " + side + " corner, through a 450 × 250 mm plate tilted 5° forward and 25° outward: the FIA's front rollbar test.";
      case "main_corner_down": return "3.5 × " + w + " daN pushed straight down on the main hoop's top " + side + " corner by a flat 450 × 250 mm plate, its long side along the car.";
      case "main_corner_side": return "3.5 × " + w + " daN pushed in from the side on the main hoop's top " + side + " corner by an upright 450 × 250 mm plate, its long side along the car.";
      case "front_corner_down": return "3.5 × " + w + " daN pushed straight down on the front hoop's top " + side + " corner by a flat 450 × 250 mm plate, its long side along the car.";
      case "front_corner_side": return "3.5 × " + w + " daN pushed in from the side on the front hoop's top " + side + " corner by an upright 450 × 250 mm plate, its long side along the car.";
      case "main_corner_front": return "3.5 × " + w + " daN pushed toward the rear on the main hoop's top " + side + " corner by an upright 450 × 250 mm plate, from the front.";
      case "main_corner_rear": return "3.5 × " + w + " daN pushed toward the front on the main hoop's top " + side + " corner by an upright 450 × 250 mm plate, from the rear.";
      case "front_corner_front": return "3.5 × " + w + " daN pushed toward the rear on the front hoop's top " + side + " corner by an upright 450 × 250 mm plate, from the front.";
      case "front_corner_rear": return "3.5 × " + w + " daN pushed toward the front on the front hoop's top " + side + " corner by an upright 450 × 250 mm plate, from the rear.";
      case "main_center_front": return "3.5 × " + w + " daN pushed toward the rear on the middle of the main hoop's top by an upright 250 × 250 mm plate, from the front.";
      case "main_center_rear": return "3.5 × " + w + " daN pushed toward the front on the middle of the main hoop's top by an upright 250 × 250 mm plate, from the rear.";
      case "front_center_front": return "3.5 × " + w + " daN pushed toward the rear on the middle of the front hoop's top by an upright 250 × 250 mm plate, from the front.";
      case "front_center_rear": return "3.5 × " + w + " daN pushed toward the front on the middle of the front hoop's top by an upright 250 × 250 mm plate, from the rear.";
      case "main_center": return "3.5 × " + w + " daN pushed straight down on the middle of the main hoop's top by a 250 × 250 mm plate.";
      case "front_center": return "3.5 × " + w + " daN pushed straight down on the middle of the front hoop's top by a 250 × 250 mm plate.";
      case "roof": return "3.5 × " + w + " daN pushed straight down on the roof, across both roof rails, by a 200 mm plate as wide as the cage, " +
        ({ front: "a fifth of the way back from the front hoop's top corners", rear: "a fifth of the way forward from the main hoop's" }[spec.at] || "halfway between the front hoop's top corners and the main hoop's") + ".";
      case "a_pillar": return "3.5 × " + w + " daN striking the " + (spec.at === "top" ? "top" : spec.at === "bottom" ? "bottom" : "middle") + " of the " + side + " A-pillar (the front hoop's windshield lateral) from the front" + (spec.at ? ", a 150 mm plate a few cm from its " + spec.at + " end." : ".");
      case "dash": return "3.5 × " + w + " daN striking the " + side + " end of the dash bar, where it meets the front hoop's leg, " + (spec.from === "front" ? "from the front" : spec.from === "45" ? "at 45°, from the front and the side" : "from the side") + ".";
      case "front_side": return "3.5 × " + w + " daN pushed in on the front hoop's " + side + " pillar, 550 mm above its foot: the FIA's side load test, on the front hoop.";
      case "tree": return "3.5 × " + w + " daN pushed in on the " + side + " side by a tree: an upright bar from the sill bar up to the roof's side rail, where the door bars cross: it strikes the door bars first, then whatever it reaches further in -- the roof rail if the side gives way.";
      case "lateral_side": return spec.at === "middle"
        ? "3.5 × " + w + " daN pushed in on the " + side + " A-pillar (the front hoop's windshield lateral) from the side, halfway down it, by a 250 × 250 mm plate."
        : "3.5 × " + w + " daN pushed in on the " + side + " upper lateral -- the roof's side rail, between the front hoop's top corner and the main hoop's -- from the side, at its middle, by a 250 × 250 mm plate.";
      case "side_impact": return "3.5 × " + w + " daN pushed in on the " + side + " door bars by a vertical bar where they cross, from the sill bar to the top door bar.";
      case "strut": return "3.5 × " + w + " daN pushing the " + side + " strut tower, where the 253-25 or the transverse dash bars reach it, " + ({ side: "in from the side", top: "down from the top", bottom: "up from the bottom" }[spec.from] || "from the front") + ", the cage's feet and the other strut tower fixed.";
      case "custom": return (spec.daN > 0 ? spec.daN.toLocaleString("en-US") + " daN" : spec.factor + " × " + w + " daN") + " pushed on the " + (spec.fileLabel || "tube picked") +
        (spec.center === "middle" ? " level with the point picked, " : " at the point picked, ") + loadTestCustomFromText(spec) + ", by a " + spec.plateW + " × " + spec.plateH + " mm plate" +
        (spec.rz ? "" : " (" + spec.plateW + " mm along the tube)") + (spec.center === "middle" ? ", centered across the cage" : "") + ": a custom test.";
      case "foot": return "3.5 × " + w + " daN pushing the " + foot + " foot " + (spec.from === "bottom" ? "up from the bottom" : "in " + (spec.from === "side" ? "from the side" : spec.from === "45" ? "at 45°, " + along + " and the side" : along)) + ", the other feet fixed.";
      default: return "";
    }
  }
  // The kept cage's view (with its numbers and Clear): below the model on a
  // wide screen (renderSidePart), else at the end of this part.
  // Always there in Part 9: with no cage to compare with yet (or once
  // cleared), the two ways to pick one.
  function loadTestCompareBox() {
    if (!loadTestKept) {
      return el("div", { class: "panel load-test-compare load-test-compare-empty" }, [
        el("div", { class: "load-test-compare-head" }, [el("strong", {}, ["Compare with another cage"])]),
        el("p", { class: "load-test-muted" }, ["Keep the current cage, change its design in " + partName(1) + " and come back, or pick a cage from the " + CFG.libraryName.toLowerCase() + ": both are tested under the same load, side by side."]),
        el("div", { class: "load-test-compare-actions" }, [
          el("button", { class: "btn small secondary", title: "Keep this cage as it is now, change the design (" + partName(1) + ") and come back: both are drawn, under the same load",
            onclick: () => {
              if (!loadTestRun || !loadTestRun.cage) return;
              loadTestKept = loadTestKeep(loadTestRun.cage, (state.vehicle.name || "").trim());
              loadTestKeptRun = null;
              render();
            } }, ["Keep the current cage for comparison"]),
          loadTestLibraryPicker(),
        ]),
      ]);
    }
    if (!loadTestCompareEl) {
      loadTestCompareEl = document.createElement("div");
      loadTestCompareEl.className = "load-test-compare-view";
    }
    return el("div", { class: "panel load-test-compare cage-kept" }, [
      el("div", { class: "load-test-compare-head" }, [
        el("strong", {}, ["Comparing with"]),
        el("span", { class: "load-test-muted" }, [(loadTestKept.name ? loadTestKept.name + ", " : "") + "kept " + new Date(loadTestKept.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })]),
        el("button", { class: "btn small secondary", onclick: () => { loadTestKept = null; loadTestKeptRun = null; render(); } }, ["Clear"]),
      ]),
      // (its text as it was till fillLoadTestResults sets it: the view below
      // doesn't jump up and back on each redraw, e.g. at each test of a run)
      el("div", { id: "loadTestKeptInfo", class: "load-test-kept-info" }, [loadTestKeptInfoText]),
      loadTestCompareEl,
      el("p", { id: "loadTestCompareCaption", class: "load-test-muted" }, [loadTestCompareCaption()]),
    ]);
  }
  // Under the kept cage's view: the test it shows -- its name, force (or pushed
  // to failure) and the car weight -- or the one pointed at in the library, or none.
  let loadTestKeptInfoText = ""; // (as fillLoadTestResults last set it)
  function setLoadTestKeptInfo(text) {
    loadTestKeptInfoText = text;
    const info = document.getElementById("loadTestKeptInfo");
    if (info) info.textContent = text;
  }
  function loadTestCompareCaption() {
    const lt = state.loadTest;
    if (!lt) return "";
    if (loadTestHover && loadTestLibraryShown()) return loadTestHover.name + ": where it pushes, on this cage too.";
    if (!loadTestShowsOne()) return "No test picked: the cage as it is. Click a test to see it on both cages, under the same load.";
    const spec = loadTestSpec(lt);
    const t = loadTestLibraryTests(loadTestRun && loadTestRun.cage).find((x) => sameLoadTest(x.spec, spec));
    const name = t ? t.where + " -- " + t.load + (t.label ? ", " + t.label : "") : "Custom test" + (lt.customName ? " -- " + lt.customName : "");
    const test = window.CageStress && window.CageStress.TESTS[spec.kind];
    const kg = loadTestWeightKg(), w = Math.round((kg || 1200) + 150);
    const def = test ? (spec.kind === "custom" ? (spec.daN > 0 ? spec.daN : spec.factor * w) : test.factor * w) : 0;
    const force = lt.toFailure ? "pushed to failure" : Math.round(def * (lt.forceRatio || 1)).toLocaleString("en-US") + " daN";
    const unit = lt.weightUnit === "lb" ? "lb" : "kg";
    const weight = kg ? Math.round(unit === "lb" ? kg * 2.20462 : kg).toLocaleString("en-US") + " " + unit : "1200 kg (assumed)";
    return name + ": " + force + ", car weight " + weight + " -- the same as the cage above.";
  }
  function loadTestSyncCompareCaption() {
    const p = document.getElementById("loadTestCompareCaption");
    if (p) p.textContent = loadTestCompareCaption();
  }
  // Pushed to failure: the most it held, against the test's own force; and
  // whether it was still holding more when the push stopped at 200 mm.
  function loadTestTimesTest(r) {
    const x = r.peak / (r.force || 1);
    return (x >= 1.995 ? x.toFixed(1) + " times" : Math.round(x * 100) + "% of") + " the " + (r.fia ? "FIA test force" : "reference load") + ", " + loadTestDaN(r.force);
  }
  function loadTestHeldToEnd(r) { return !!r.toFailure && r.drawnMove >= 195 && r.peakMove >= r.drawnMove - 10; }

  // The two cages' names when comparing: the open one's and the kept one's.
  function loadTestCageName() { return (state.vehicle.name || "").trim() || "This " + NOUN; }
  // (The same cage kept before a design change: told apart as the kept one.)
  function loadTestKeptName() {
    const n = loadTestKept && loadTestKept.name;
    return !n ? "Kept " + NOUN : n === loadTestCageName() ? n + " (kept)" : n;
  }
  // A force (N) in daN, rounded: 10,125 daN.
  function loadTestDaN(n) { return (Math.round(n / 100) * 10).toLocaleString("en-US") + " daN"; }
  // ---- The load test report (PDF): every test, at its reference load ----
  // Each "Where" a section, each load a subsection; each test its results
  // (as its result box shows them) and a picture of the cage at the end of
  // the push, seen from the side the load comes from.
  let loadTestReporting = false;
  // The library's tests that are selected: the ones run and in the report.
  function loadTestReportTests(cage) {
    return loadTestLibraryTests(cage).filter((t) => loadTestIsSelected(t.id));
  }
  // Every test in the library: the built-in ones, then the custom ones (each its own load).
  function loadTestLibraryTests(cage) {
    const tests = loadTestBuiltinTests(cage);
    // (the user's tests: in their own sections, in order)
    const secs = loadTestSections();
    loadTestCustomTests().slice().sort((a, b) => secs.indexOf(a.section || LOAD_TEST_DEFAULT_SECTION) - secs.indexOf(b.section || LOAD_TEST_DEFAULT_SECTION)).forEach((ct) => tests.push({ where: ct.section || LOAD_TEST_DEFAULT_SECTION, userSection: true, load: ct.name || "Custom test", label: "", custom: ct,
      spec: Object.assign({ force: 1 }, loadTestCustomSpec(Object.assign({}, ct.custom, { id: ct.id }))) }));
    tests.forEach((t) => { t.id = loadTestTestId(t.spec); });
    return tests;
  }
  function loadTestBuiltinTests(cage) {
    const tests = [];
    const sides = [["left", "Left"], ["right", "Right"]];
    const add = (where, load, label, spec) => tests.push({ where, load, label, spec: Object.assign({ force: 1 }, spec) });
    // (each top corner: the angled plate, then straight down, then from the side)
    // (along the car: from the front on the front hoop, from the rear on the main hoop)
    const alongOf = (g) => (g === "front" ? ["_front", "from the front"] : ["_rear", "from the rear"]);
    const corner = (where, g, angle) => sides.forEach(([s, S]) => [["", angle], ["_down", "vertical"], ["_side", "from the side"], alongOf(g)].forEach(([k, K]) =>
      add(where, "Top corner", S + ", " + K, { kind: g + "_corner" + k, side: s })));
    // (the center: straight down, then along the car)
    const center = (where, g) => [["", "vertical"], alongOf(g)].forEach(([k, K]) =>
      add(where, "Center", K.charAt(0).toUpperCase() + K.slice(1), { kind: g + "_center" + k, side: "left" }));
    add("Main hoop", "Across", "", { kind: "main_vertical", side: "left" });
    center("Main hoop", "main");
    corner("Main hoop", "main", "angled");
    add("Front hoop", "Across", "", { kind: "front_vertical", side: "left" });
    center("Front hoop", "front");
    corner("Front hoop", "front", "FIA angle");
    sides.forEach(([s, S]) => add("Front hoop", "Side", S, { kind: "front_side", side: s }));
    // (its top, its middle -- the first one, its spec without "at" -- and its bottom)
    [["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"]].forEach(([at, A]) =>
      sides.forEach(([s, S]) => add("A-pillar strike", A, S, Object.assign({ kind: "a_pillar", side: s }, at === "middle" ? {} : { at }))));
    // (straight down across both roof rails, near the front hoop, halfway and near the main hoop)
    [["front", "Front"], ["middle", "Middle"], ["rear", "Rear"]].forEach(([at, A]) => add("Roof", A, "vertical", { kind: "roof", side: "left", at }));
    sides.forEach(([s, S]) => add("Side impact", "Main hoop", S, { kind: "main_side", side: s }));
    sides.forEach(([s, S]) => add("Side impact", "Door bars", S, { kind: "side_impact", side: s }));
    sides.forEach(([s, S]) => add("Side impact", "Upper lateral", S, { kind: "lateral_side", side: s }));
    sides.forEach(([s, S]) => add("Side impact", "Mid A-pillar", S, { kind: "lateral_side", side: s, at: "middle" }));
    sides.forEach(([s, S]) => add("Side impact", "Tree", S, { kind: "tree", side: s }));
    // (the dash bar's own section: each end, from the side, at 45° and from the front)
    sides.forEach(([s, S]) => [["side", "from the side"], ["45", "at 45°"], ["front", "from the front"]].forEach(([f, F]) =>
      add("Dash bar", S, F, { kind: "dash", side: s, from: f })));
    if (loadTestHasStrut(cage)) sides.forEach(([s, S]) => [["front", "from the front"], ["side", "from the side"], ["top", "from the top"], ["bottom", "from the bottom"]].forEach(([f, F]) =>
      add("Strut towers", S, F, { kind: "strut", side: s, from: f })));
    LOAD_TEST_FEET.forEach(([foot, name]) => {
      const froms = /^front/.test(foot) ? [["front", "from the front"], ["45", "at 45°"], ["side", "from the side"]]
        : /^backstay/.test(foot) ? [["front", "from the rear"], ["45", "at 45°"], ["side", "from the side"]] : [["side", "from the side"]];
      froms.push(["bottom", "from the bottom"]);
      froms.forEach(([f, F]) => add("Feet", name, F, { kind: "foot", foot, from: f }));
    });
    // Modeled on the FIA's dynamic crash tests for the WRC27 cars (see stress.js TESTS).
    const wrc = "WRC27 crash scenarios";
    sides.forEach(([s, S]) => add(wrc, "Side impact, pole at the centre of gravity", S, { kind: "wrc_side_cog", side: s }));
    sides.forEach(([s, S]) => add(wrc, "Side impact, pole at the main rollbar", S, { kind: "wrc_side_main", side: s }));
    sides.forEach(([s, S]) => add(wrc, "Roof impact at the main rollbar", S, { kind: "wrc_roof_main", side: s }));
    sides.forEach(([s, S]) => add(wrc, "Roof impact at the lateral rollbar", S, { kind: "wrc_roof_front", side: s }));
    add(wrc, "Frontal impact", "", { kind: "wrc_frontal", side: "left" });
    add(wrc, "Rear impact", "", { kind: "wrc_rear", side: "left" });
    return tests;
  }
  // Where to look from for a test's picture (model axes: x to the rear, y
  // to the right, z up): from the side the load comes from, above it and a
  // little off to one side; a push straight down, from a 3/4 view above.
  function loadTestReportView(spec, r) {
    const d = r.dir || [0, 0, -1];
    if (Math.abs(d[2]) > 0.8) return /^front/.test(spec.kind) ? [-1, -0.8, 1.1] : [1, -0.8, 1.1];
    const tilt = Math.abs(d[0]) < 0.5 ? [-0.45, 0, 0] : [0, -0.45, 0];
    return [-d[0] + tilt[0], -d[1] + tilt[1], -d[2] + 0.55];
  }
  // The tests run in a worker of their own (the part's own one stays free),
  // one after the other.
  // runner: loadTestRunner()'s (or null: on this thread).
  function loadTestReportCompute(runner, cage, spec, weightKg) {
    const job = { tubes: cage.geo.tubes, feet: cage.geo.feet, sections: cage.sections, spec, opts: { weightKg, pillarGusset: cage.pillarGusset, gussets: cage.geo.gussetBoxes || [] } };
    const done = (out) => {
      if (out.error) return { result: { error: "The load test couldn't be computed: " + out.error }, curves: [] };
      if (out.result && out.result.error === "no cage") return { result: { error: "There's no cage to test." }, curves: [] };
      const curves = out.curves || [];
      if (out.frames) curves.frames = out.frames;
      return { result: out.result, curves };
    };
    if (!runner || !runner.worker) return Promise.resolve(done(window.CageStress.compute(job)));
    return runner.compute(job, done);
  }
  // A worker for a run of tests, one after the other. A test that takes longer
  // than LOAD_TEST_TIMEOUT_MS, or that crashes the worker, gets an error of its
  // own and the next one goes on in a new worker; cancel() stops the one
  // running (its result: { cancelled }).
  const LOAD_TEST_TIMEOUT_MS = 60000;
  function loadTestRunner() {
    const src = (document.querySelector('script[src^="stress.js"]') || {}).src || "stress.js";
    const runner = { worker: null, stop: null };
    const start = () => { try { runner.worker = typeof Worker !== "undefined" ? new Worker(src) : null; } catch (e) { runner.worker = null; } };
    start();
    runner.compute = (job, done) => new Promise((resolve) => {
      const worker = runner.worker;
      let timer = null;
      const finish = (out, restart) => {
        clearTimeout(timer);
        runner.stop = null;
        worker.onmessage = worker.onerror = null;
        if (restart) { worker.terminate(); start(); }
        resolve(out);
      };
      timer = setTimeout(() => finish({ result: { error: "The simulation took more than " + Math.round(LOAD_TEST_TIMEOUT_MS / 1000) + " seconds and was stopped." }, curves: [] }, true), LOAD_TEST_TIMEOUT_MS);
      runner.stop = () => finish({ result: { error: "Stopped." }, curves: [], cancelled: true }, true);
      worker.onmessage = (ev) => finish(done(ev.data), false);
      worker.onerror = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); finish({ result: { error: "The load test couldn't be computed: the simulation failed." }, curves: [] }, true); };
      worker.postMessage(Object.assign({ id: 1 }, job));
    });
    runner.cancel = () => { runner.cancelled = true; if (runner.stop) runner.stop(); };
    runner.terminate = () => { if (runner.worker) runner.worker.terminate(); runner.worker = null; };
    return runner;
  }
  // ---- Run all simulations: every test at its reference load, kept ----
  // loadTestAll: { key (the cage and car weight they were run on -- the
  // part's run key after its test), tests (loadTestReportTests, each with
  // its r and curves) }. Shown by "Where" in collapsible sections; a test
  // clicked is drawn on the model (and its result box filled) from what was
  // kept, without running it again. The report uses them too while fresh.
  let loadTestAll = null;
  let loadTestAllBusy = null; // { i, n } while running
  // Section numbers, as the report's (start: the first section's).
  function loadTestNumber(tests, start) {
    let wi = start - 1, li = 0, ti = 0, pw = null, pl = null;
    tests.forEach((t) => {
      if (t.where !== pw) { wi++; li = 0; pw = t.where; pl = null; }
      if (t.load !== pl) { li++; ti = 0; pl = t.load; }
      if (t.label) ti++;
      t.whereNum = String(wi);
      t.loadNum = wi + "." + li;
      t.num = t.label ? t.loadNum + "." + ti : t.loadNum;
    });
    return tests;
  }
  const loadTestCageKey = (run) => (run && run.key ? run.key.split("|").slice(1).join("|") : null);
  // (The cage on the model now, as syncLoadTest last took it -- not the
  // last run's, which may still be the cage before a new one was loaded.)
  let loadTestCurrentCageKey = null;
  function loadTestAllFresh() { return !!loadTestAll && !!loadTestCurrentCageKey && loadTestCurrentCageKey === loadTestAll.key && !!loadTestRun && loadTestCageKey(loadTestRun) === loadTestAll.key; }
  // (The cage as designed, as syncLoadTest last took it -- see loadTestCurrentCageKey.)
  let loadTestCurrentDesignKey = null;
  let loadTestStaleDrawn = false; // (whether the results list was last drawn out of date)
  // Results for this cage, out of date: the car weight or a tubing picked to test
  // with changed since -- still shown, to change more before running them again.
  function loadTestAllStale() {
    if (!loadTestAll || !loadTestCurrentCageKey || !loadTestCurrentDesignKey || loadTestAll.designKey !== loadTestCurrentDesignKey) return false;
    // (the kept cage's tubing changed too: its results run with the same kept cage, not with what it's tested with now)
    const keptChanged = !!loadTestKept && !!loadTestAll.keptAt && loadTestAllKept() && loadTestAll.keptAt !== loadTestKeptStamp();
    return loadTestAll.key !== loadTestCurrentCageKey || keptChanged;
  }
  function loadTestAllUsable() { return loadTestAllFresh() || loadTestAllStale(); }
  // (A cage kept for comparison since, or another one: the current cage's results
  // still stand; the kept cage's -- if any, for the one before -- don't
  // (loadTestAllKept), till the tests are run again.)
  // (The kept cage's results, when they were run with it -- and it's still kept.)
  // (the same kept cage: its tubing changed since leaves them out of date -- loadTestAllStale -- not gone)
  function loadTestAllKept() { return !!loadTestKept && !!loadTestAll && !!loadTestAll.keptAt && String(loadTestAll.keptAt).startsWith(String(loadTestKept.at)); }
  // The part's choices (state.loadTest) for a test's spec.
  function loadTestChoicesFor(spec) {
    const k = spec.kind;
    if (k === "custom") {
      const custom = Object.assign({}, spec);
      ["kind", "dir", "force", "toFailure"].forEach((x) => delete custom[x]);
      if (!custom.id) delete custom.id;
      return { group: "custom", custom };
    }
    if (/^(main|front)_corner(_down|_side|_front|_rear)?$/.test(k)) return { group: k.split("_")[0], load: "corner", cornerPush: k.split("_")[2] || "angle", side: spec.side };
    if (/^(main|front)_center(_front|_rear)?$/.test(k)) return { group: k.split("_")[0], load: "center", centerPush: k.split("_")[2] || "down", side: spec.side };
    if (/^(main|front)_(vertical|center|side)$/.test(k) && k !== "main_side") { const [g, l] = k.split("_"); return { group: g, load: l, side: spec.side }; }
    if (k === "a_pillar") return { group: "a_pillar", side: spec.side, pillarAt: spec.at || "middle" };
    if (k === "roof") return { group: "roof", side: "left", roofAt: spec.at || "middle" };
    if (/^wrc_/.test(k)) return { group: "wrc", wrcKind: k, side: spec.side };
    if (k === "strut") return { group: "strut", side: spec.side, strutFrom: spec.from };
    if (k === "main_side") return { group: "side_impact", impact: "main", side: spec.side };
    if (k === "side_impact") return { group: "side_impact", impact: "door", side: spec.side };
    if (k === "tree") return { group: "side_impact", impact: "tree", side: spec.side };
    if (k === "dash") return { group: "dash", side: spec.side, dashFrom: spec.from };
    if (k === "lateral_side") return { group: "side_impact", impact: spec.at === "middle" ? "pillar_mid" : "lateral", side: spec.side };
    return { group: "foot", foot: spec.foot, from: spec.from };
  }
  const sameLoadTest = (a, b) => (a.kind === "custom" || b.kind === "custom"
    ? a.kind === b.kind && JSON.stringify(loadTestCustomSpec(a)) === JSON.stringify(loadTestCustomSpec(b))
    : a.kind === b.kind && (a.side || "") === (b.side || "") && (a.foot || "") === (b.foot || "") && (a.from || "") === (b.from || "") && (a.at || "") === (b.at || ""));
  async function runAllLoadTests() {
    const run = loadTestRun;
    if (!run || !run.cage || loadTestAllBusy || loadTestReporting) return;
    const cage = run.cage, weightKg = loadTestWeightKg() || 1200, key = loadTestCurrentCageKey || loadTestCageKey(run), designKey = loadTestCurrentDesignKey;
    // (A cage kept for comparison: each test run on it too, right after.)
    const kept = loadTestKeptCage();
    const tests = loadTestReportTests(cage);
    if (!tests.length) return;
    loadTestSetView("results");
    // (the test shown before: off the model while they run, and none picked once they're done)
    state.loadTestAllFocus = false;
    clearTimeout(loadTestHoverTimer);
    loadTestHover = null;
    loadTestNumber(tests, 1);
    // (Stop: runner.cancel() -- the test running stopped, none run after it, and
    // the results before kept as they were.)
    const runner = loadTestRunner();
    const simName = (loadTestActiveSim() || {}).name || "";
    loadTestAllBusy = { i: 0, n: tests.length, tests, kept: !!kept, runner, simName };
    render();
    try {
      for (let i = 0; i < tests.length && !runner.cancelled; i++) {
        loadTestAllBusy.i = i;
        // (the list redrawn: the tests done so far, this one in red)
        render();
        const out = await loadTestReportCompute(runner, cage, tests[i].spec, weightKg);
        if (runner.cancelled) break;
        tests[i].r = out.result;
        tests[i].curves = out.curves;
        if (kept) {
          const ko = await loadTestReportCompute(runner, kept, tests[i].spec, weightKg);
          if (runner.cancelled) break;
          tests[i].kr = ko.result;
          tests[i].kcurves = ko.curves;
        }
      }
      if (!runner.cancelled) loadTestAll = { key, designKey, tests, keptAt: kept ? loadTestKeptStamp() : null, simName };
    } finally {
      runner.terminate();
      loadTestAllBusy = null;
      render();
    }
  }
  // A test from the list on the model: the part's choices set to it, and its
  // kept result standing as the part's run (so nothing runs again).
  function loadTestShowFromAll(t) {
    if (!loadTestAllUsable()) return;
    const lt = state.loadTest;
    // (The test shown, clicked again: all the tests listed again.)
    if (state.loadTestAllFocus && sameLoadTest(loadTestSpecBase(lt), t.spec)) { state.loadTestAllFocus = false; render(); return; }
    // (Another: only it listed, so its result is in view just below.)
    state.loadTestAllFocus = true;
    Object.assign(lt, loadTestChoicesFor(t.spec), { forceRatio: 1, toFailure: false });
    if (t.custom) lt.customName = t.custom.name;
    const spec = loadTestSpec(lt);
    loadTestRun = Object.assign({}, loadTestRun, { key: loadTestKey(spec) + "|" + loadTestAll.key, spec: loadTestKey(spec), result: t.r, curves: t.curves });
    // (and the kept cage's, as syncLoadTest keys it)
    if (loadTestAllKept() && t.kr) loadTestKeptRun = { key: [loadTestKey(spec), loadTestWeightKg() || 1200, loadTestKeptStamp()].join("|"), result: t.kr, curves: t.kcurves };
    render();
    // (its push played from the start)
    setTimeout(loadTestReplay, 50);
  }
  // ---- A test's push, to a video file ----
  // The main view as it's turned (and the cage kept for comparison beside
  // it, as compared), played from the start at the speed picked, each named
  // in its color, the test and its step under them. MP4 where the browser
  // records it, else WebM. Pressed again while recording: stops there, and
  // what's recorded is saved.
  let loadTestRecording = null; // { stop() } while recording
  function loadTestShownName() {
    const cur = loadTestSpecBase(state.loadTest);
    const t = loadTestLibraryTests(loadTestRun && loadTestRun.cage).find((x) => sameLoadTest(cur, x.spec));
    return t ? t.where + " -- " + t.load + (t.label ? ", " + t.label : "") : (state.loadTest.customName || "Load test");
  }
  // A small video camera, in the button's own color (Export video).
  function loadTestVideoIcon() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "load-test-video-icon");
    [["rect", { x: "2", y: "6", width: "13", height: "12", rx: "2" }], ["path", { d: "M15 10.5 21 7v10l-6-3.5z" }]].forEach(([tag, attrs]) => {
      const n = document.createElementNS(ns, tag);
      Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
      svg.appendChild(n);
    });
    return svg;
  }
  // The video's end card: the test's results as Part 9 shows them under the
  // list -- each cage's result box (and, comparing, which does better) --
  // drawn on the canvas from those boxes, in their colors. (x, y, w): where;
  // f: the font size (px). Returns the height used; dry: measured only.
  function loadTestDrawResultBox(ctx, box, x, y, w, f, dry) {
    const pad = f * 0.7, inner = w - 2 * pad;
    const colorOf = (e, d) => { const c = e ? getComputedStyle(e).color : ""; return c || d; };
    const fontOf = (size, weight) => (weight || "400") + " " + Math.round(size) + "px system-ui, sans-serif";
    // (text wrapped to the width, from an x offset on the first line; returns the last line's end)
    const wrap = (text, x0, y0, size, weight, color, first) => {
      ctx.font = fontOf(size, weight);
      const words = text.split(/\s+/).filter(Boolean);
      let line = "", cx = x0 + (first || 0), cy = y0, lh = size * 1.3;
      const flush = (last) => { if (!dry && line) { ctx.fillStyle = color; ctx.fillText(line, cx, cy + lh / 2); } if (!last) { cy += lh; cx = x0; } line = ""; };
      words.forEach((wd) => {
        const t = line ? line + " " + wd : wd;
        if (ctx.measureText(t).width > inner - (cx - x0) && line) { flush(false); line = wd; } else line = t;
      });
      const endX = cx + ctx.measureText(line).width;
      flush(true);
      return { y: cy + lh, endX, lineY: cy };
    };
    let cy = y + pad;
    const x0 = x + pad;
    ctx.textBaseline = "middle";
    [...box.children].forEach((c) => {
      if (c.classList.contains("load-test-cage-name")) {
        cy = wrap(c.textContent, x0, cy, f * 1.05, "600", colorOf(c, "#e7eaee")).y + f * 0.15;
      } else if (c.classList.contains("load-test-big")) {
        const spans = [...c.children];
        const big = spans[0], rest = spans.slice(1).map((e) => e.textContent).join("");
        const r1 = wrap(big ? big.textContent : c.textContent, x0, cy, f * 1.6, "700", colorOf(big || c, "#e7eaee"));
        cy = rest ? wrap(rest, x0, r1.lineY + (f * 1.6 - f) * 0.65, f, "400", colorOf(c, "#e7eaee"), r1.endX - x0 + f * 0.3).y : r1.y;
        cy = Math.max(cy, r1.y);
      } else if (c.classList.contains("load-test-meter")) {
        const fill = c.firstElementChild, pct = fill ? parseFloat(fill.style.width) || 0 : 0, h = f * 0.45;
        cy += f * 0.3;
        if (!dry) {
          ctx.fillStyle = getComputedStyle(c).backgroundColor || "#2b313b";
          ctx.fillRect(x0, cy, inner, h);
          ctx.fillStyle = fill ? getComputedStyle(fill).backgroundColor : "#22c55e";
          ctx.fillRect(x0, cy, inner * Math.min(100, pct) / 100, h);
        }
        cy += h;
      } else if (c.classList.contains("load-test-meter-labels")) {
        const [a, b] = [...c.children];
        ctx.font = fontOf(f * 0.75);
        if (!dry) {
          ctx.fillStyle = colorOf(c, "#9aa4b2");
          if (a) ctx.fillText(a.textContent, x0, cy + f * 0.5);
          if (b) { const t = b.textContent; ctx.fillText(t, x0 + inner - ctx.measureText(t).width, cy + f * 0.5); }
        }
        cy += f * 1.0;
      } else {
        // (a line of it: a mark's dot first, in its color)
        const dot = c.querySelector(".load-test-dot");
        let off = 0;
        if (dot) {
          if (!dry) { ctx.fillStyle = getComputedStyle(dot).backgroundColor; ctx.beginPath(); ctx.arc(x0 + f * 0.4, cy + f * 0.65, f * 0.35, 0, Math.PI * 2); ctx.fill(); }
          off = f * 1.1;
        }
        cy = wrap(c.textContent.trim(), x0, cy + f * 0.25, f, "400", colorOf(c, "#e7eaee"), off).y;
      }
    });
    const h = cy - y + pad;
    if (!dry) {
      const bc = getComputedStyle(box).borderTopColor;
      ctx.strokeStyle = bc || "#3a414c";
      ctx.lineWidth = Math.max(2, f * 0.1);
      ctx.strokeRect(x, y, w, h);
    }
    return h;
  }
  // The end card over the views' last frame: each cage's box over its view
  // (comparing: the verdict across the bottom), the text sized to fit.
  function loadTestDrawEndCard(ctx, cols, H) {
    const all = [...document.querySelectorAll("#loadTestResults .load-test-result-box")];
    const verdict = all.find((b) => b.classList.contains("load-test-verdict"));
    const boxes = all.filter((b) => b !== verdict).slice(0, cols.length);
    if (!boxes.length) return;
    ctx.fillStyle = "rgba(20,23,28,0.86)";
    ctx.fillRect(0, 0, cols.reduce((m, c) => Math.max(m, c.x + c.w), 0), H);
    const W = cols.reduce((m, c) => Math.max(m, c.x + c.w), 0);
    const margin = H * 0.04;
    // (the biggest font, from 1/22 of the height down, that fits everything)
    let f = H / 22, layout = null;
    for (let i = 0; i < 12; i++) {
      const hs = boxes.map((b, j) => loadTestDrawResultBox(ctx, b, cols[j].x + margin, margin, cols[j].w - 2 * margin, f, true));
      const vh = verdict ? loadTestDrawResultBox(ctx, verdict, margin, 0, W - 2 * margin, f, true) : 0;
      const top = Math.max(...hs);
      if (margin + top + (verdict ? margin * 0.6 + vh : 0) + margin <= H || f < 9) { layout = { top, vh }; break; }
      f *= 0.88;
    }
    if (!layout) layout = { top: 0, vh: 0 };
    boxes.forEach((b, j) => loadTestDrawResultBox(ctx, b, cols[j].x + margin, margin, cols[j].w - 2 * margin, f, false));
    if (verdict) loadTestDrawResultBox(ctx, verdict, margin, margin + layout.top + margin * 0.6, W - 2 * margin, f, false);
  }
  async function recordLoadTestVideo() {
    const CV = window.CageView;
    if (loadTestRecording) { loadTestRecording.stop(); return; }
    if (!CV || !CV.stressCanvases || !CV.stressState().shown) return;
    const mime = typeof MediaRecorder !== "undefined" && ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    const out = document.createElement("canvas");
    if (!mime || !out.captureStream) { window.alert("This browser can't record a video of the 3D view. Try a recent Chrome, Edge, Firefox or Safari."); return; }
    const ctl = (cmd, v) => CV.stressControl(cmd, v);
    const pre = CV.stressCanvases();
    const comparing = !!(pre.compare && loadTestKept);
    // (the views drawn 1080 px high while it records, whatever their size on
    // screen -- less if side by side they'd be over 2560 px wide)
    const aspectOf = (c) => (c.clientWidth || c.width) / Math.max(1, c.clientHeight || c.height);
    const sumAspect = aspectOf(pre.main) + (comparing ? aspectOf(pre.compare) : 0);
    const want = Math.max(360, Math.min(1080, Math.floor(2560 / Math.max(0.1, sumAspect))));
    if (CV.stressRecordSize) CV.stressRecordSize(want);
    const cv0 = CV.stressCanvases();
    const curName = (state.vehicle.name || "").trim() || "Current cage", keptName = comparing ? (loadTestKept.name || "Kept cage") : "";
    const testName = loadTestShownName();
    // Size: each view `want` px high at most, side by side, a caption band under them; even sizes (H.264).
    const H = Math.min(want, cv0.main.height);
    // (the kept cage's view is its full view's lower part -- its top cut off
    // under the main view's text: drawn at that part's place in a column of
    // the full view's size, its cage at the same scale as the current one's)
    const wOf = (c, cut) => Math.round((c.width / c.height) * H * (1 - (cut || 0)));
    const W = wOf(cv0.main) + (comparing ? wOf(cv0.compare, cv0.compareCut) : 0);
    // (the text sized for the frame: by its height, or its width when wide)
    const k = Math.max(H / 720, W / 1920), band = Math.round(64 * k);
    out.width = W + (W % 2); out.height = H + band + ((H + band) % 2);
    const ctx = out.getContext("2d");
    const logo = document.querySelector(".cage-viewer-watermark");
    const css = getComputedStyle(document.documentElement);
    const colorOf = (v, d) => (css.getPropertyValue(v) || "").trim() || d;
    const curColor = colorOf("--cage-current", "#2563eb"), keptColor = colorOf("--cage-kept", "#db2777");
    let endCard = false;
    // (each cage's tubing, as when it starts)
    const tubing = { main: loadTestTubingLines("current"), compare: comparing ? loadTestTubingLines("kept") : [] };
    const draw = () => {
      const cv = CV.stressCanvases();
      ctx.fillStyle = "#14171c";
      ctx.fillRect(0, 0, out.width, out.height);
      const views = [[cv.main, curName, curColor, "main"]].concat(comparing && cv.compare ? [[cv.compare, keptName, keptColor, "compare"]] : []);
      let x = 0;
      const cols = [];
      views.forEach(([c, name, color, view]) => {
        const cut = view === "compare" ? cv.compareCut || 0 : 0;
        const w = wOf(c, cut);
        cols.push({ x, w });
        if (c.width && c.height) ctx.drawImage(c, x, H * cut, w, H * (1 - cut));
        // (given way: framed in red, as on screen)
        const gaveV = !endCard && loadTestStepTexts[view] && loadTestStepTexts[view].gave;
        if (gaveV) {
          ctx.fillStyle = "rgba(229,72,77,0.14)";
          ctx.fillRect(x, 0, w, H);
          ctx.strokeStyle = "#e5484d";
          ctx.lineWidth = 6 * k;
          ctx.strokeRect(x + 3 * k, 3 * k, w - 6 * k, H - 6 * k);
        }
        if (comparing) {
          ctx.font = "600 " + Math.round(22 * k) + "px system-ui, sans-serif";
          const tw = ctx.measureText(name).width;
          ctx.fillStyle = "rgba(20,23,28,0.75)";
          ctx.fillRect(x + 12 * k, 12 * k, tw + 24 * k, 36 * k);
          ctx.fillStyle = color;
          ctx.fillRect(x + 12 * k, 12 * k, 5 * k, 36 * k);
          ctx.fillStyle = "#e7eaee";
          ctx.textBaseline = "middle";
          ctx.fillText(name, x + 26 * k, 30 * k);
        }
        // (the step's numbers on each view, as on screen: under its name)
        const si = !endCard && loadTestStepTexts[view];
        if (si) {
          ctx.font = "600 " + Math.round(19 * k) + "px system-ui, sans-serif";
          const y = (comparing ? 56 : 12) * k, tw = si.parts.reduce((t, p) => t + ctx.measureText(p.text).width, 0);
          ctx.fillStyle = "rgba(20,23,28,0.75)";
          ctx.fillRect(x + 12 * k, y, tw + 20 * k, 32 * k);
          ctx.textBaseline = "middle";
          let tx = x + 22 * k;
          si.parts.forEach((p) => {
            ctx.fillStyle = p.cls === "over" ? "#ff8b83" : p.cls === "ok" ? "#6fdc8c" : "#e7eaee";
            ctx.fillText(p.text, tx, y + 16 * k);
            tx += ctx.measureText(p.text).width;
          });
        }
        // (its force-deflection graph, as on screen)
        // (top left, under its numbers: clear of the cage, in the middle)
        // (at most 30% of its view's width, so a wide short view's cage stays clear)
        if (!endCard && loadTestGraphs[view]) { const gw = Math.min(270 * k, 0.3 * w), gh = gw * 0.63; loadTestDrawGraph(ctx, x + 12 * k, (comparing ? 96 : 52) * k, gw, gh, loadTestGraphs[view], 1.25 * k * (gw / (270 * k))); }
        // (its tubing, as the legend lists it: at the bottom of its view)
        const tl = !endCard && tubing[view];
        if (tl && tl.length) {
          ctx.font = Math.round(15 * k) + "px system-ui, sans-serif";
          const lh = 22 * k, bw = Math.max(...tl.map((l) => ctx.measureText(l.text).width)) + 44 * k, bh = tl.length * lh + 12 * k, by = H - bh - 12 * k;
          ctx.fillStyle = "rgba(20,23,28,0.75)";
          ctx.fillRect(x + 12 * k, by, bw, bh);
          ctx.textBaseline = "middle";
          tl.forEach((l, i) => {
            const ly = by + 6 * k + i * lh + lh / 2;
            ctx.fillStyle = l.color;
            ctx.fillRect(x + 22 * k, ly - 6 * k, 12 * k, 12 * k);
            ctx.fillStyle = "#e7eaee";
            ctx.fillText(l.text, x + 42 * k, ly);
          });
        }
        x += w;
      });
      // (at the end: the results, over the last frame)
      if (endCard) loadTestDrawEndCard(ctx, cols, H);
      if (logo && logo.complete && logo.naturalWidth) {
        ctx.globalAlpha = 0.8;
        ctx.drawImage(logo, out.width - 60 * k, 10 * k, 50 * k, 50 * k);
        ctx.globalAlpha = 1;
      }
      // The caption: the rollcage and the test, then the step.
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#e7eaee";
      ctx.font = "600 " + Math.round(22 * k) + "px system-ui, sans-serif";
      ctx.fillText(comparing ? testName : curName + " -- " + testName, 16 * k, H + band * 0.32);
      ctx.fillStyle = "#9aa4b2";
      ctx.font = Math.round(19 * k) + "px system-ui, sans-serif";
      const step = (document.getElementById("loadTestStepLabel") || {}).textContent || "";
      ctx.fillText(step + "   ·   Frog Racing rollcage assessment tool, for illustration only", 16 * k, H + band * 0.72);
    };
    // Frame by frame: each one set (the step it shows), drawn once the 3D
    // views have, then handed to the recorder -- a step is never skipped,
    // however busy the page (played in real time, a busy moment froze the
    // video and the animation jumped on meanwhile).
    const stream = out.captureStream(0), track = stream.getVideoTracks()[0];
    const nextPaint = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const frame = async () => { await nextPaint(); draw(); if (track.requestFrame) track.requestFrame(); };
    draw();
    const chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8000000 });
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((res) => { rec.onstop = res; });
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    let stopNow = false;
    loadTestRecording = { stop: () => { stopNow = true; } };
    render();
    // (the page out of reach while it records: a click there would redraw it, or change the test)
    const status = el("span", {}, ["Recording the video…"]);
    const veil = el("div", { class: "modal-overlay load-test-recording-veil" }, [el("div", { class: "load-dialog confirm-dialog" }, [
      el("p", {}, [status]),
      el("div", { class: "toolbar confirm-dialog-actions" }, [el("button", { class: "btn small", onclick: () => { stopNow = true; } }, ["Stop and save"])]),
    ])]);
    document.body.appendChild(veil);
    // (held: the same frame again, ~30 a second, for ms)
    const hold = async (ms) => { const t0 = performance.now(); while (!stopNow && performance.now() - t0 < ms) await frame(); };
    try {
      ctl("seek", 0);
      rec.start(250);
      await hold(700);
      // The push, at the speed picked (about 4 s at 1x), every step in it at least once.
      const n = Math.max(2, CV.stressState().n || 2);
      const F = Math.max(n, Math.round((4000 / (loadTestSpeed || 1)) / (1000 / 30)));
      for (let f = 0; f < F && !stopNow && CV.stressState().shown; f++) {
        ctl("seek", f / (F - 1));
        status.textContent = "Recording the video… " + Math.round(((f + 1) / F) * 100) + "%";
        await frame();
      }
      // (held a moment at the end, then the results, a few seconds -- longer comparing: more to read)
      status.textContent = "Recording the video… Generating test result screen";
      await hold(1500);
      if (!stopNow) { endCard = true; await hold(comparing ? 7000 : 5000); }
    } finally {
      // (the file put together: a while for a long one -- not stuck)
      status.textContent = "Saving the video file… this can take a little while.";
      veil.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      if (rec.state !== "inactive") rec.stop();
      await stopped;
      veil.remove();
      if (CV.stressRecordSize) CV.stressRecordSize(null);
      loadTestRecording = null;
      render();
    }
    const blob = new Blob(chunks, { type: mime.split(";")[0] });
    if (!blob.size) return;
    const ext = /mp4/.test(mime) ? "mp4" : "webm";
    const safe = (x) => x.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = safe(curName + (comparing ? " vs " + keptName : "") + " - " + testName) + "." + ext;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  function loadTestReplay() {
    if (!window.CageView || !window.CageView.stressControl) return;
    window.CageView.stressControl("seek", 0);
    window.CageView.stressControl("play");
  }
  // The library's tests by section ("Where" -- the built-in ones -- then the
  // user's own sections, even empty), numbered. [{ where, num, user, tests }]
  function loadTestGroups(tests) {
    loadTestNumber(tests, 1);
    const groups = [];
    tests.filter((t) => !t.userSection).forEach((t) => { let g = groups.find((x) => x.where === t.where); if (!g) { g = { where: t.where, num: t.whereNum, user: false, tests: [] }; groups.push(g); } g.tests.push(t); });
    // (the user's sections, in their own order -- empty ones too -- numbered after the built-in ones)
    loadTestSections().forEach((sec) => groups.push({ where: sec, user: true, tests: tests.filter((t) => t.userSection && t.where === sec) }));
    groups.forEach((g, i) => {
      g.num = String(i + 1);
      g.tests.forEach((t, k) => { if (t.userSection) { t.whereNum = g.num; t.num = g.num + "." + (k + 1); } });
    });
    return groups;
  }
  const loadTestTestName = (t) => t.where + " -- " + t.load + (t.label ? ", " + t.label : "");
  // The test library: every test, by section -- the built-in ones as they
  // are, the user's own in sections of their own (added, renamed, deleted,
  // shared as a file). One pointed at: where it pushes, on the model. New
  // tests are added here; simulations pick from it.
  function loadTestTestLibrary() {
    const cage = loadTestRun && loadTestRun.cage;
    const groups = loadTestGroups(loadTestLibraryTests(cage));
    const secs = loadTestSections();
    state.loadTestLibOpen = state.loadTestLibOpen || {};
    const lt = state.loadTest;
    const importIn = el("input", { type: "file", accept: "application/json,.json", class: "visually-hidden",
      onchange: (e) => { const f = e.target.files && e.target.files[0]; if (f) loadTestImportCustom(f); e.target.value = ""; } });
    const addTest = (section) => {
      const c = Object.assign({}, lt.custom || loadTestDefaultCustom());
      delete c.id;
      Object.assign(lt, { mode: "one", group: "custom", custom: c, customName: "", customSection: section || lt.customSection || secs[0] });
      render();
    };
    const stop = (fn) => (e) => { e.preventDefault(); e.stopPropagation(); fn(); };
    return el("div", { class: "load-test-all load-test-library" }, [
      el("p", { class: "load-test-muted" }, ["Every test, by section. The built-in ones are as the tool has them; add your own in sections of your own, and share a section as a file. A simulation picks the tests it runs from here."]),
      el("div", { class: "load-test-library-bar" }, [
        el("button", { class: "btn small load-test-go", onclick: () => addTest() }, ["Add a new test"]),
        el("button", { class: "btn small secondary", onclick: loadTestNewSection }, ["New section…"]),
        el("button", { class: "btn small secondary", title: "Add a section of tests from a file someone exported", onclick: () => importIn.click() }, ["Import a section…"]),
        importIn,
      ]),
      ...groups.map((g) => el("details", { class: "load-test-all-group" + (g.user ? " load-test-user-section" : ""), open: state.loadTestLibOpen[g.where] === true || (g.user && state.loadTestLibOpen[g.where] !== false),
        ontoggle: (e) => { state.loadTestLibOpen[g.where] = e.target.open; } }, [
        el("summary", {}, [el("strong", {}, [g.num + ". " + g.where]), " ", el("span", { class: "load-test-muted" }, [g.tests.length + " test" + (g.tests.length === 1 ? "" : "s")]),
          g.user ? el("span", { class: "load-test-library-actions" }, [
            el("button", { class: "btn small secondary", title: "Add a new test to this section", onclick: stop(() => addTest(g.where)) }, ["Add a test"]),
            el("button", { class: "btn small secondary", onclick: stop(() => loadTestRenameSection(g.where)) }, ["Rename"]),
            g.tests.length ? el("button", { class: "btn small secondary", title: "Save this section's tests to a file, to share them", onclick: stop(() => loadTestExportCustom(g.tests.map((t) => t.custom), g.where, g.where)) }, ["Export"]) : null,
            el("button", { class: "btn small secondary", title: "Delete this section and its tests", onclick: stop(() => loadTestDeleteSection(g.where)) }, ["Delete"]),
          ]) : null]),
        g.user && !g.tests.length ? el("p", { class: "load-test-muted load-test-library-empty" }, ["No tests yet: Add a test, or import someone's section."]) : null,
        ...g.tests.map((t) => el("div", { class: "load-test-library-item no-check",
          // (pointed at: where it pushes, on the model)
          onmouseenter: () => loadTestHoverSet(t), onmouseleave: () => loadTestHoverSet(null) }, [
          el("span", { class: "load-test-all-num" }, [t.num]),
          el("span", { class: "load-test-all-name" }, [t.load + (t.label ? " -- " + t.label : ""), loadTestArticleLink(t.spec.kind, " ")]),
          t.custom ? el("span", { class: "load-test-library-actions" }, [
            secs.length > 1 ? el("select", { "aria-label": "Move to another section", title: "Move it to another section",
              onchange: (e) => loadTestMoveCustom(t.custom.id, e.target.value) }, secs.map((x) => el("option", { value: x, selected: x === g.where }, [x]))) : null,
            el("button", { class: "btn small secondary", title: "Open it to change it",
              onclick: () => { Object.assign(lt, { mode: "one", group: "custom", custom: Object.assign({}, t.custom.custom, { id: t.custom.id }), customName: t.custom.name, customSection: g.where }); render(); } }, ["Edit"]),
            el("button", { class: "btn small secondary", title: "Save this test to a file, to share it", onclick: () => loadTestExportCustom([t.custom], t.load, g.where) }, ["Export"]),
            el("button", { class: "btn small secondary", title: "Delete this test",
              onclick: () => { if (window.confirm("Delete the test \"" + t.load + "\"? This can't be undone.")) loadTestDeleteCustom(t.custom.id); } }, ["Delete"]),
          ]) : null,
        ])),
      ])),
    ]);
  }
  // A simulation: its tests picked from the library (a checkbox each), saved
  // under its name -- several kept, one active; ▶ runs it, the results then shown.
  function loadTestSimulationView() {
    const cage = loadTestRun && loadTestRun.cage;
    const tests = loadTestLibraryTests(cage);
    const groups = loadTestGroups(tests);
    const d = loadTestSims(), sim = d.list.find((x) => x.id === d.active);
    const selected = tests.filter((t) => loadTestIsSelected(t.id)).length;
    // (its tests only, till Edit the tests: then every test in the library, a checkbox each)
    const editing = !!state.loadTestSimEdit;
    state.loadTestSimOpen = state.loadTestSimOpen || {};
    const pick = (ids, on) => { loadTestSetSelected(ids, on); render(); };
    const save = () => { loadTestSaveSims(d); render(); };
    const importIn = el("input", { type: "file", accept: "application/json,.json", class: "visually-hidden",
      onchange: (e) => { const f = e.target.files && e.target.files[0]; if (f) loadTestImportSim(f); e.target.value = ""; } });
    const ask = (q, def) => (window.prompt(q, def) || "").trim().slice(0, 80);
    return el("div", { class: "load-test-all load-test-library load-test-sim" }, [
      el("div", { class: "load-test-sim-head" }, [
        el("span", { class: "load-test-row-label" }, ["Simulation"]),
        el("select", { "aria-label": "Simulation", onchange: (e) => { d.active = e.target.value; state.loadTestSimEdit = false; save(); } },
          d.list.map((x) => el("option", { value: x.id, selected: x.id === d.active }, [x.name + " (" + loadTestSimTests(x).length + ")"]))),
        el("button", { class: "btn small secondary", title: "A new simulation, its tests to pick", onclick: () => { const name = ask("Name of the new simulation:", ""); if (!name) return; const x = { id: loadTestNewId("sim_"), name: loadTestFreeName(name, d.list.map((y) => y.name)), tests: [] }; d.list.push(x); d.active = x.id; state.loadTestSimEdit = true; save(); } }, ["New…"]),
        el("button", { class: "btn small secondary", onclick: () => { const name = ask("New name for this simulation:", sim.name); if (name && name !== sim.name) { sim.name = loadTestFreeName(name, d.list.filter((y) => y !== sim).map((y) => y.name)); save(); } } }, ["Rename…"]),
        el("button", { class: "btn small secondary", title: "A copy of it, to change", onclick: () => { const x = { id: loadTestNewId("sim_"), name: loadTestFreeName(sim.name + " (copy)", d.list.map((y) => y.name)), tests: loadTestSimTests(sim).slice() }; d.list.push(x); d.active = x.id; save(); } }, ["Duplicate"]),
        el("button", { class: "btn small secondary", title: "Save it to a file -- with its own tests -- to share it", onclick: () => loadTestExportSim(sim) }, ["Export"]),
        el("button", { class: "btn small secondary", title: "Add a simulation from a file someone exported", onclick: () => importIn.click() }, ["Import…"]),
        d.list.length > 1 ? el("button", { class: "btn small secondary", onclick: () => { if (!window.confirm("Delete the simulation \"" + sim.name + "\"? Its tests stay in the test library.")) return; d.list = d.list.filter((y) => y !== sim); d.active = d.list[0].id; save(); } }, ["Delete"]) : null,
        importIn,
      ]),
      el("div", { class: "load-test-library-bar" }, [
        el("button", { class: "btn load-test-go load-test-play", disabled: !cage || !selected, title: cage ? "Run its tests on this cage, at their reference load" : "", onclick: runAllLoadTests }, ["▶ Run the simulation (" + selected + " test" + (selected === 1 ? "" : "s") + ")"]),
        editing ? el("button", { class: "btn small", title: "Back to its tests only", onclick: () => { state.loadTestSimEdit = false; render(); } }, ["Done"])
          : el("button", { class: "btn small secondary", title: "Pick its tests from the whole test library", onclick: () => { state.loadTestSimEdit = true; render(); } }, ["Edit the tests"]),
        editing ? el("button", { class: "btn small secondary", onclick: () => pick(tests.map((t) => t.id), true) }, ["Select all"]) : null,
        // (none selected: every section folded too)
        editing ? el("button", { class: "btn small secondary", onclick: () => { state.loadTestSimOpen = Object.fromEntries(groups.map((g) => [g.where, false])); pick(tests.map((t) => t.id), false); } }, ["Select none"]) : null,
      ]),
      el("p", { class: "load-test-muted" }, [editing
        ? "Tick the tests it runs, from the whole test library. Simulations are kept in this browser, for every " + NOUN + "; the same tests go in the test report (PDF)."
        : selected ? "The tests it runs -- Edit the tests to change them." : "No tests in it yet: Edit the tests to pick them from the test library."]),
      // (Not editing: its own tests only, each section with some -- read only, pointed at to see where it pushes.)
      ...(editing ? [] : groups.filter((g) => g.tests.some((t) => loadTestIsSelected(t.id))).map((g) => {
        const mine = g.tests.filter((t) => loadTestIsSelected(t.id));
        return el("details", { class: "load-test-all-group" + (g.user ? " load-test-user-section" : ""), open: state.loadTestSimOpen[g.where] !== false,
          ontoggle: (e) => { state.loadTestSimOpen[g.where] = e.target.open; } }, [
          el("summary", {}, [el("strong", {}, [g.num + ". " + g.where]), " ", el("span", { class: "load-test-muted" }, [mine.length + " test" + (mine.length === 1 ? "" : "s")])]),
          ...mine.map((t) => el("div", { class: "load-test-library-item no-check", onmouseenter: () => loadTestHoverSet(t), onmouseleave: () => loadTestHoverSet(null) }, [
            el("span", { class: "load-test-all-num" }, [t.num]),
            el("span", { class: "load-test-all-name" }, [t.load + (t.label ? " -- " + t.label : ""), loadTestArticleLink(t.spec.kind, " ")]),
          ])),
        ]);
      })),
      ...(!editing ? [] : groups.map((g) => {
        const on = g.tests.filter((t) => loadTestIsSelected(t.id)).length;
        const all = g.tests.length && on === g.tests.length;
        const groupBox = el("input", { type: "checkbox", checked: all, disabled: !g.tests.length, "aria-label": "Select all the " + g.where + " tests",
          onclick: (e) => e.stopPropagation(), onchange: (e) => pick(g.tests.map((t) => t.id), e.target.checked) });
        groupBox.indeterminate = on > 0 && !all;
        return el("details", { class: "load-test-all-group" + (g.user ? " load-test-user-section" : ""), open: state.loadTestSimOpen[g.where] === true || (on > 0 && state.loadTestSimOpen[g.where] !== false),
          ontoggle: (e) => { state.loadTestSimOpen[g.where] = e.target.open; } }, [
          el("summary", {}, [groupBox, " ", el("strong", {}, [g.num + ". " + g.where]), " ", el("span", { class: "load-test-muted" }, [on + " of " + g.tests.length + " selected"])]),
          g.user && !g.tests.length ? el("p", { class: "load-test-muted load-test-library-empty" }, ["No tests in this section: add them in the test library."]) : null,
          ...g.tests.map((t) => el("label", { class: "load-test-library-item",
            onmouseenter: () => loadTestHoverSet(t), onmouseleave: () => loadTestHoverSet(null) }, [
            el("input", { type: "checkbox", checked: loadTestIsSelected(t.id),
              onchange: (e) => { if (e.target.checked) { clearTimeout(loadTestHoverTimer); loadTestHover = { spec: t.spec, name: loadTestTestName(t) }; } pick([t.id], e.target.checked); } }),
            el("span", { class: "load-test-all-num" }, [t.num]),
            el("span", { class: "load-test-all-name" }, [t.load + (t.label ? " -- " + t.label : ""), loadTestArticleLink(t.spec.kind, " ")]),
          ])),
        ]);
      })),
    ]);
  }
  // Results: none yet for this cage (or out of date with its design).
  function loadTestNoResults() {
    return el("div", { class: "load-test-all" }, [
      el("p", { class: "load-test-muted" }, [loadTestAll ? "The design has changed since the last simulation was run: run it again for this cage." : "No results yet for this cage: pick a simulation and run it."]),
      el("div", { class: "load-test-library-bar" }, [
        el("button", { class: "btn small load-test-go", onclick: () => { loadTestSetView("simulation"); render(); } }, ["Go to the simulations"]),
      ]),
    ]);
  }
  // The PDF report of the active simulation's tests (under Results).
  function loadTestReportButton() {
    const b = el("button", { class: "btn small secondary", title: "Run the simulation's tests at their reference load on this cage (and the one kept for comparison, side by side) and download the results, with a picture of each, as a PDF",
      onclick: () => generateLoadTestReport() }, ["Generate test report (PDF)"]);
    if (loadTestReporting) { b.disabled = true; b.textContent = "Generating the report…"; }
    return b;
  }
  function loadTestAllPanel() {
    const busy = loadTestAllBusy;
    const view = loadTestViewNow();
    if (view === "library") return loadTestTestLibrary();
    if (view === "simulation") return loadTestSimulationView();
    if (!busy && !loadTestAllUsable()) return loadTestNoResults();
    const cur = loadTestSpecBase(state.loadTest);
    const tests = busy ? busy.tests : loadTestAll.tests;
    const groups = [];
    tests.forEach((t) => { let g = groups.find((x) => x.where === t.where); if (!g) { g = { where: t.where, num: t.whereNum, tests: [] }; groups.push(g); } g.tests.push(t); });
    state.loadTestAllOpen = state.loadTestAllOpen || {};
    const failedR = (r) => !!r && !r.error && (r.collapsed || r.deflection > r.limit);
    const failed = (t) => failedR(t.r);
    // Two cages (one kept for comparison, run with them): each test's result for both, in the cages' colors.
    const two = busy ? busy.kept : loadTestAllKept();
    const curName = (state.vehicle.name || "").trim() || "Current cage", keptName = two ? (loadTestKept.name || "Kept cage") : "";
    // A test picked: it alone listed (its section's title with it), the others hidden till it's clicked again.
    // (While they run: only the test running, under its section's title -- the
    // list, to click on, once they're all done.)
    const focus = busy ? busy.tests[busy.i] : state.loadTestAllFocus ? tests.find((t) => sameLoadTest(cur, t.spec)) : null;
    // (the settings changed since they ran: their results hidden)
    const staleAll = !busy && loadTestAllStale();
    return el("div", { class: "load-test-all" }, [
      el("p", { class: "load-test-sim-name" }, ["Simulation: ", el("strong", {}, [(busy ? busy.simName : loadTestAll.simName) || "Tests"])]),
      busy ? el("p", { class: "load-test-all-running" }, ["Running test " + (busy.i + 1) + " of " + busy.n + (two ? ", on both cages" : "") + "…"])
        : el("p", { class: "load-test-muted" }, [focus ? "Click the test again to list all the tests." : "Click a test to see it on the model and its full result below."]),
      !busy && !two && loadTestKept ? el("p", { class: "load-test-muted" }, ["These results are for the current cage only: run them again to test the cage kept for comparison too."]) : null,
      // (Out of date -- the car weight or a tubing changed: still shown, the test picked too, to change
      // more first; nothing runs till Run them again.)
      (loadTestStaleDrawn = !busy && loadTestAllStale()) ? el("div", { class: "load-test-stale" }, [
        el("span", {}, ["The car weight or the tubing tested with has changed: the results are hidden until the tests run again with it. Change anything else you want first."]),
        el("button", { class: "btn small load-test-go", onclick: runAllLoadTests }, ["Run them again"]),
      ]) : null,
      !busy && !focus ? el("div", { class: "load-test-library-bar" }, [
        el("button", { class: "btn small load-test-go", onclick: runAllLoadTests }, ["Run them again"]),
        el("button", { class: "btn small secondary", onclick: () => { loadTestSetView("simulation"); render(); } }, ["Change the simulation"]),
        loadTestReportButton(),
      ]) : null,
      busy ? el("div", { class: "load-test-all-progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(busy.n), "aria-valuenow": String(busy.i) }, [
        el("span", { style: "width:" + ((busy.i / Math.max(1, busy.n)) * 100).toFixed(1) + "%" }),
      ]) : null,
      busy ? el("p", { class: "load-test-muted" }, ["The results are listed here once all the tests are done. A test taking more than " + Math.round(LOAD_TEST_TIMEOUT_MS / 1000) + " seconds is stopped, and the next one goes on."]) : null,
      busy ? el("div", { class: "load-test-library-bar" }, [
        el("button", { class: "btn small secondary", disabled: !!busy.runner.cancelled, onclick: () => { busy.runner.cancel(); render(); } }, [busy.runner.cancelled ? "Stopping…" : "Stop"]),
      ]) : null,
      two ? el("div", { class: "load-test-all-legend" }, [
        el("span", { class: "load-test-all-cage cage-current" }, [curName]),
        el("span", { class: "load-test-all-cage cage-kept" }, [keptName]),
      ]) : null,
      ...groups.filter((g) => !focus || g.tests.includes(focus)).map((g) => {
        // (its pass / fail count on its title: seen collapsed too)
        // (passing tests with a tube damaged -- bent for good or worse -- counted apart, in amber)
        const done = g.tests.filter((t) => t.r && !t.r.error), fail = done.filter(failed).length, hurt = done.filter((t) => loadTestDamage(t.r)).length, pass = done.length - fail - hurt;
        const kdone = two ? g.tests.filter((t) => t.kr && !t.kr.error) : [], kfail = kdone.filter((t) => failedR(t.kr)).length, khurt = kdone.filter((t) => loadTestDamage(t.kr)).length, kpass = kdone.length - kfail - khurt;
        // (out of date -- the settings changed since: no counts, no results, till they run again)
        const counts = (p, h, f, cls) => staleAll ? el("span", { class: "load-test-all-counts load-test-muted" + (cls ? " " + cls : "") }, ["not run with these settings"]) : el("span", { class: "load-test-all-counts" + (cls ? " " + cls : "") }, [
          el("span", { class: "load-test-all-count ok" }, [p + " pass"]), el("span", { class: "load-test-muted" }, [" / "]),
          h ? el("span", { class: "load-test-all-count warn", title: "Within the deflection limit, but a tube bends for good (or breaks, or buckles)" }, [h + " damaged"]) : null,
          h ? el("span", { class: "load-test-muted" }, [" / "]) : null,
          el("span", { class: "load-test-all-count" + (f ? " over" : "") }, [f + " fail"])]);
        const det = el("details", { class: "load-test-all-group", open: !!focus || state.loadTestAllOpen[g.where] !== false,
          ontoggle: (e) => { state.loadTestAllOpen[g.where] = e.target.open; } }, [
          el("summary", {}, [el("strong", {}, [g.num + ". " + g.where]), " ",
            counts(pass, hurt, fail, two ? "cage-current" : ""),
            two ? counts(kpass, khurt, kfail, "cage-kept") : null,
            done.length < g.tests.length ? el("span", { class: "load-test-muted" }, [" (" + (g.tests.length - done.length) + " to run)"]) : null]),
          ...g.tests.filter((t) => !focus || t === focus).map((t, k) => {
            const running = busy && busy.tests[busy.i] === t;
            const name = el("span", { class: "load-test-all-name" }, [t.load + (t.label ? " -- " + t.label : ""), loadTestArticleLink(t.spec.kind, " ")]);
            if (!t.r || (two && !t.kr)) return el("div", { class: "load-test-all-item" + (running ? " running" : " pending") + (two ? " two" : "") }, [
              el("span", { class: "load-test-all-num" }, [t.num]), name,
              el("span", { class: "load-test-all-head" }, [running ? "Running…" : ""]), el("span", {}),
            ]);
            const headOf = (r) => (staleAll ? "--" : r.error ? r.error : r.collapsed ? "Holds at most " + loadTestDaN(r.peak) : r.deflection.toFixed(1) + " mm");
            const statusOf = (r) => { if (staleAll) return el("span", { class: "load-test-all-status load-test-muted" }, ["Run them again to see its results"]); const st = loadTestReportStatus(r); return el("span", { class: "load-test-all-status " + st.kind }, [st.text]); };
            const on = !busy && sameLoadTest(cur, t.spec);
            // (the one shown: the previous and next tests run, to step through the results without the list)
            const ran = tests.filter((x) => x.r && (!two || x.kr)), at = ran.indexOf(t);
            const step = (d, label, title) => {
              const to = ran[at + d];
              return el("span", { class: "btn small secondary load-test-all-replay" + (to ? "" : " disabled"), role: "button", "aria-disabled": to ? "false" : "true",
                title: to ? title + ": " + to.num + " " + to.load + (to.label ? " -- " + to.label : "") : "No " + title.toLowerCase(),
                onclick: (e) => { e.stopPropagation(); if (to) loadTestShowFromAll(to); } }, [label]);
            };
            const replay = on && at !== -1 ? el("span", { class: "load-test-all-nav" }, [
              step(-1, "◀ Prev", "Previous test"), el("span", { class: "load-test-muted" }, [" " + (at + 1) + "/" + ran.length + " "]), step(1, "Next ▶", "Next test")]) : null;
            if (two) {
              // One line per cage, under the test's name.
              const line = (r, cls) => el("span", { class: "load-test-all-line " + cls }, [el("span", { class: "load-test-all-head" }, [headOf(r)]), statusOf(r)]);
              return el(busy ? "div" : "button", { class: "load-test-all-item two" + (on ? " on" : ""), onclick: busy ? null : () => loadTestShowFromAll(t) }, [
                el("span", { class: "load-test-all-num" }, [t.num]), name,
                el("span", { class: "load-test-all-both" }, [line(t.r, "cage-current"), line(t.kr, "cage-kept")]),
                el("span", { class: "load-test-all-status" }, [replay]),
              ]);
            }
            const st = statusOf(t.r);
            if (replay) st.appendChild(replay);
            return el(busy ? "div" : "button", { class: "load-test-all-item" + (on ? " on" : ""), onclick: busy ? null : () => loadTestShowFromAll(t) }, [
              el("span", { class: "load-test-all-num" }, [t.num]), name,
              el("span", { class: "load-test-all-head" }, [headOf(t.r)]),
              st,
            ]);
          }),
        ]);
        return det;
      }),
    ]);
  }
  // From the library: Part 9 opened (the tests draw on its 3D view), and
  // once its own test has run on this cage, its report started.
  function startLoadTestReportFromLibrary() {
    state.libraryOpen = false;
    state.libraryNotice = null;
    libraryCurrentShot = null;
    state.activeTab = LOAD_TEST_PHASE;
    loadTestRun = null;
    render();
    window.scrollTo({ top: 0 });
    let tries = 0;
    const go = () => {
      const btn = document.querySelector(".load-test-report-row button");
      if (btn && loadTestRun && loadTestRun.cage && !loadTestBusy) { generateLoadTestReport({ returnToLibrary: true }); return; }
      if (++tries < 120 && state.activeTab === LOAD_TEST_PHASE) setTimeout(go, 250);
    };
    setTimeout(go, 250);
  }
  // While it runs, the page behind an overlay -- its progress and Cancel --
  // so nothing else can be clicked (a click would redraw the part under it).
  // text null: the overlay gone.
  let loadTestReportCancel = false;
  let loadTestReportRunner = null; // (its tests' worker: Cancel stops the one running)
  function loadTestReportOverlay(text) {
    let o = document.getElementById("loadTestReportOverlay");
    if (text == null) { if (o) o.remove(); return; }
    if (!o) {
      o = el("div", { id: "loadTestReportOverlay", class: "load-test-report-overlay", role: "dialog", "aria-modal": "true", "aria-label": "Generating the simulation test report" }, [
        el("div", { class: "panel load-test-report-box" }, [
          el("strong", {}, ["Generating the simulation test report"]),
          el("p", { id: "loadTestReportProgress", class: "load-test-muted" }),
          el("button", { class: "btn small secondary", onclick: (e) => { loadTestReportCancel = true; if (loadTestReportRunner) loadTestReportRunner.cancel(); e.target.disabled = true; e.target.textContent = "Cancelling…"; } }, ["Cancel"]),
        ]),
      ]);
      document.body.appendChild(o);
    }
    o.querySelector("#loadTestReportProgress").textContent = text;
  }
  // opts.returnToLibrary: started from the library -- back to it once done.
  async function generateLoadTestReport(opts) {
    const run = loadTestRun;
    if (loadTestReporting || !run || !run.cage || !window.jspdf || !window.CageView.stressSnapshot) return;
    if (!loadTestReportTests(run.cage).length) { window.alert("No test is selected in the test library: select the ones to put in the report."); return; }
    loadTestReporting = true;
    loadTestReportCancel = false;
    loadTestReportOverlay("Starting…");
    const cage = run.cage, weightKg = loadTestWeightKg() || 1200, w = Math.round(weightKg + 150);
    const tests = loadTestReportTests(cage);
    // (A cage kept for comparison: each test on it too, both in the report side by side.)
    const keptCage = loadTestKeptCage(), keptStamp = loadTestKeptStamp();
    const runner = loadTestReportRunner = loadTestRunner();
    // (A moment for the page to update -- a timer, not an animation frame:
    // a tab in the background gets none. The pictures draw their own frame.)
    const frame = () => new Promise((res) => setTimeout(res, 30));
    // (a cage at the end of its push; from: a test's two cages seen from the same side)
    const picture = async (c, out, from) => {
      const r = out.result;
      if (r.error) return null;
      window.CageView.showStress({ curves: out.curves, frames: out.curves.frames, peak: r.peak, stamp: r.stamp, fixed: r.fixed, marks: r.marks, scale: 1, limit: r.limit, fia: r.fia, fileColors: loadTestFileColors(c), gussets: loadTestGussetMeshes(c), gussetOffsets: r.gussetOffsets, gussetTris: r.gussetTris });
      await frame();
      return window.CageView.stressSnapshot({ from, focus: r.stamp && r.stamp.center, maxWidth: 900 });
    };
    try {
      for (let i = 0; i < tests.length && !loadTestReportCancel; i++) {
        loadTestReportOverlay("Running test " + (i + 1) + " of " + tests.length + (keptCage ? ", on both cages" : "") + ": " + tests[i].where + " -- " + tests[i].load + (tests[i].label ? ", " + tests[i].label : "") + "…");
        const t = tests[i];
        // (The simulations run already, on this cage and weight: their results.)
        const kept = loadTestAllFresh() ? loadTestAll.tests.find((x) => x.r && sameLoadTest(x.spec, t.spec)) : null;
        const out = kept ? { result: kept.r, curves: kept.curves } : await loadTestReportCompute(runner, cage, t.spec, weightKg);
        if (loadTestReportCancel) break;
        t.r = out.result;
        if (keptCage) {
          const ko = kept && kept.kr && loadTestAll.keptAt === keptStamp ? { result: kept.kr, curves: kept.kcurves } : await loadTestReportCompute(runner, keptCage, t.spec, weightKg);
          if (loadTestReportCancel) break;
          t.kr = ko.result;
          t.kimg = await picture(keptCage, ko, loadTestReportView(t.spec, t.r.error ? t.kr : t.r));
        }
        t.img = await picture(cage, out, loadTestReportView(t.spec, t.r));
      }
      if (!loadTestReportCancel) {
        loadTestReportOverlay("Writing the report…");
        await frame();
        buildLoadTestReportPdf(tests, cage, weightKg, w, keptCage);
      }
    } catch (e) {
      console.error("Load test report:", e);
      window.alert("The load test report couldn't be written: " + (e && e.message || e));
    } finally {
      runner.terminate();
      loadTestReportRunner = null;
      loadTestReporting = false;
      loadTestReportOverlay(null);
      // (The part's own test back on the model -- or the library, if it was started there.)
      if (opts && opts.returnToLibrary) state.libraryOpen = true;
      render();
      if (window.CageView.stressControl) window.CageView.stressControl("play");
    }
  }
  // A test's results as its result box words them: [{ text, kind }] -- kind
  // "big" (the headline), "over" (beyond the limit, giving way), "marks"
  // (tubes that break, buckle, bend), or "" -- and its deflection meter.
  function loadTestReportLines(r, labels) {
    const box = loadTestResultBox("", r, labels);
    const lines = [];
    [...box.children].forEach((c) => {
      if (c.classList.contains("load-test-cage-name") || c.classList.contains("load-test-meter") || c.classList.contains("load-test-meter-labels")) return;
      const text = c.textContent.trim();
      if (!text) return;
      lines.push({ text, kind: c.classList.contains("load-test-big") ? "big" : c.classList.contains("load-test-over") ? "over" : c.classList.contains("load-test-break") ? "break" : c.classList.contains("load-test-yield") ? "yield" : "" });
    });
    return lines;
  }
  // A test within its deflection limit, but not unscathed: the worst that
  // happens to a tube (breaks, buckles, bends for good, stretches for good),
  // or null when every tube springs back.
  function loadTestDamage(r) {
    if (!r || r.error || r.collapsed || r.deflection > r.limit) return null;
    if ((r.ruptures || []).length) return "breaks";
    if ((r.buckled || []).length) return "buckles";
    if ((r.hinges || []).length) return "bends for good";
    if ((r.stretched || []).length) return "stretches for good";
    return null;
  }
  // kind: "muted", "over" (fails), "warn" (within the limit, a tube damaged), "ok".
  function loadTestReportStatus(r) {
    if (r.error) return { text: "Not computed", color: [120, 120, 120], kind: "muted" };
    if (r.collapsed) return { text: "Gives way (holds " + Math.round(r.reached * 100) + "%)", color: [200, 40, 40], kind: "over" };
    if (r.deflection > r.limit) return { text: "Beyond the " + r.limit + " mm " + (r.fia ? "limit" : "reference"), color: [200, 40, 40], kind: "over" };
    const within = "Within the " + r.limit + " mm " + (r.fia ? "limit" : "reference");
    const dmg = loadTestDamage(r);
    if (dmg) return { text: within + ", but a tube " + dmg, color: [190, 120, 0], kind: "warn" };
    return { text: within, color: [30, 140, 60], kind: "ok" };
  }
  // A test's result in the report's summary table: what gives, in a few words.
  function loadTestReportOutcome(r) {
    if (r.error) return r.error;
    const n = (list, one, many) => ((list || []).length ? list.length + " " + (list.length > 1 ? many : one) : null);
    const damage = [n(r.ruptures, "tube breaks", "tubes break"), n(r.buckled, "buckles", "buckle"), n(r.hinges, "bends for good", "bend for good"), n(r.stretched, "stretches for good", "stretch for good")].filter(Boolean).join(", ")
      .replace(/^(\d+) (?!tube)/, (m, k) => k + (k === "1" ? " tube " : " tubes "));
    const head = r.collapsed ? "Gives way: holds at most " + loadTestDaN(r.peak) + ", " + Math.round(r.reached * 100) + "% of the load" : r.deflection > r.limit ? "Holds, beyond the " + (r.fia ? "limit" : "reference") : "Holds";
    return head + (damage ? ". " + damage.charAt(0).toUpperCase() + damage.slice(1) + "." : r.collapsed ? "." : ", every tube elastic.");
  }
  // keptCage: the cage compared with (each test's kr and kimg), or null.
  function buildLoadTestReportPdf(tests, cage, weightKg, w, keptCage) {
    const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
    const PW = 210, PH = 297, M = 15, CW = PW - 2 * M;
    let y = M;
    const name = loadTestCageName();
    // The cages in the report, each in its color when there are two.
    const cages = [{ name, cage, color: [37, 99, 235], r: (t) => t.r, img: (t) => t.img }];
    if (keptCage) cages.push({ name: loadTestKeptName(), cage: keptCage, color: [219, 39, 119], r: (t) => t.kr, img: (t) => t.kimg });
    const two = cages.length > 1;
    const ascii = (s) => String(s).replace(/[‐-―]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, "...").replace(/≥/g, ">=").replace(/≤/g, "<=");
    const text = (s, x, size, opts) => {
      const o = opts || {};
      doc.setFont("helvetica", o.bold ? "bold" : o.italic ? "italic" : "normal");
      doc.setFontSize(size);
      doc.setTextColor(...(o.color || [20, 20, 20]));
      const lines = doc.splitTextToSize(ascii(s), o.width || CW - (x - M));
      const lh = size * 0.42;
      lines.forEach((l) => { if (y + lh > PH - M) { doc.addPage(); y = M; } doc.text(l, x, y + lh * 0.8); y += lh; });
      y += o.after != null ? o.after : 1;
    };
    const room = (h) => { if (y + h > PH - M) { doc.addPage(); y = M; } };
    const lbs = Math.round(weightKg * 2.20462);
    // Cover: the cage, the car's weight, how it's tested, then every test at a glance.
    text("Load test simulation report", M, 20, { bold: true, after: 2 });
    if (two) {
      text("Comparing two cages", M, 14, { bold: true, after: 1 });
      cages.forEach((c) => text(c.name, M, 12, { bold: true, color: c.color, after: 0.8 }));
      y += 0.5;
    } else text(name, M, 14, { bold: true, after: 1 });
    text("Car weight " + Math.round(weightKg) + " kg (" + lbs + " lb). Reference loads: a multiple of w = car weight in kg + 150 kg = " + w + " daN. Generated " + new Date().toLocaleString() + ".", M, 9.5, { color: [80, 80, 80], after: 3 });
    text("Disclaimer: these load tests are for illustration only. They're a simplified model of the cage as drawn, to compare designs -- not real simulations or load tests. They don't certify a cage, and they don't predict how it behaves in a crash.", M, 8.5, { italic: true, color: [90, 90, 90], after: 2 });
    text("Every test is run at its reference load: the FIA's test force for an FIA test, else a load sized the same way (FIA limit 50 mm under load; the others are judged against a reference of 50 or 100 mm). Each picture shows the cage at the end of the push: each tube in its tubing's color (see Tubing), and where it's loaded past 40% of what it takes before bending for good, from green to red (bends for good) and purple (broken or buckled); the plate in blue and the deflection limit as a dashed amber outline.", M, 8.5, { color: [60, 60, 60], after: 4 });
    // Section numbers: 1 the summary, 2 the tubing, then a section per
    // "Where" (3, 4...), a subsection per load (3.1...), and one per side or
    // direction where a load has several (3.3.1...).
    let wi = 2, li = 0, ti = 0, pw = null, pl = null;
    tests.forEach((t) => {
      if (t.where !== pw) { wi++; li = 0; pw = t.where; pl = null; }
      if (t.load !== pl) { li++; ti = 0; pl = t.load; }
      if (t.label) ti++;
      t.whereNum = String(wi);
      t.loadNum = wi + "." + li;
      t.num = t.label ? t.loadNum + "." + ti : t.loadNum;
    });
    // Every test at a glance: its deflection and what fails, for each cage.
    text("1. Summary", M, 13, { bold: true, after: 1.5 });
    cages.forEach((c) => {
      const kinds = tests.map((t) => loadTestReportStatus(c.r(t)).kind), count = (k) => kinds.filter((x) => x === k).length;
      const warn = count("warn"), ok = count("ok") + warn, out = count("muted");
      text((two ? c.name + ": " : "") + ok + " of " + tests.length + " tests within the deflection limit" + (warn ? " (" + warn + " with a tube damaged)" : "") + ", " + count("over") + " failed" + (out ? ", " + out + " not computed" : "") + ".", M, 9, { bold: two, color: two ? c.color : [40, 40, 40], after: 0.6 });
    });
    y += 1.5;
    const cols = two ? [12, 42, 14] : [14, 62, 18]; // (number, test, limit)
    const defW = two ? 17 : 22, resW = (CW - cols[0] - cols[1] - cols[2]) / cages.length - defW;
    const colX = [M, M + cols[0], M + cols[0] + cols[1]];
    const cageX = (i) => M + cols[0] + cols[1] + cols[2] + i * (defW + resW);
    const rowFont = (size, bold, color) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(...color); };
    const tableHead = () => {
      if (two) {
        rowFont(8.5, true, [255, 255, 255]);
        const names = cages.map((c) => doc.splitTextToSize(ascii(c.name), defW + resW - 3).slice(0, 2));
        const h = 2.2 + 3.5 * Math.max(...names.map((n) => n.length));
        cages.forEach((c, i) => { doc.setFillColor(...c.color); doc.rect(cageX(i) + 0.3, y, defW + resW - 0.6, h, "F"); doc.text(names[i], cageX(i) + 1.5, y + 3.7); });
        y += h;
      }
      doc.setFillColor(228, 232, 238);
      doc.rect(M, y, CW, 5.2, "F");
      rowFont(8, true, [40, 40, 40]);
      ["#", "Test", "Limit"].forEach((h, i) => doc.text(h, colX[i] + 1, y + 3.6));
      cages.forEach((c, i) => { doc.text("Deflection", cageX(i) + 1, y + 3.6); doc.text("Result", cageX(i) + defW + 1, y + 3.6); });
      y += 5.2;
    };
    const tableRoom = (h) => { if (y + h > PH - M) { doc.addPage(); y = M; tableHead(); } };
    room(30);
    tableHead();
    let lastWhere = null;
    tests.forEach((t) => {
      rowFont(8, false, [20, 20, 20]);
      const what = doc.splitTextToSize(ascii(t.load + (t.label ? " -- " + t.label : "")), cols[1] - 2);
      const results = cages.map((c) => doc.splitTextToSize(ascii(loadTestReportOutcome(c.r(t))), resW - 2));
      const h = 3.3 * Math.max(what.length, ...results.map((l) => l.length)) + 1.8;
      if (t.where !== lastWhere) {
        tableRoom(5 + h);
        doc.setFillColor(244, 246, 249);
        doc.rect(M, y, CW, 5, "F");
        rowFont(8.5, true, [20, 20, 20]);
        doc.text(ascii(t.whereNum + ". " + t.where), M + 1, y + 3.5);
        y += 5;
        lastWhere = t.where;
      } else tableRoom(h);
      rowFont(8, false, [20, 20, 20]);
      doc.text(t.num, colX[0] + 1, y + 3.4);
      doc.text(what, colX[1] + 1, y + 3.4);
      const any = cages.map((c) => c.r(t)).find((r) => !r.error);
      if (any) doc.text(any.limit + " mm", colX[2] + 1, y + 3.4);
      cages.forEach((c, i) => {
        const r = c.r(t);
        rowFont(8, true, loadTestReportStatus(r).color);
        doc.text(r.error ? "-" : r.deflection.toFixed(1) + " mm", cageX(i) + 1, y + 3.4);
        doc.setFont("helvetica", "normal");
        doc.text(results[i], cageX(i) + defW + 1, y + 3.4);
      });
      y += h;
      doc.setDrawColor(222, 226, 232);
      doc.setLineWidth(0.15);
      doc.line(M, y, M + CW, y);
    });
    y += 1.5;
    text("Green: within the deflection limit. Amber: within it, but a tube breaks, buckles, or bends or stretches for good. Red: beyond it, or the cage gives way -- its deflection is then the one at the most it held.", M, 7.5, { italic: true, color: [90, 90, 90], after: 1 });
    // The tubing tested: the primary and secondary sizes (Part 3), then which
    // bars are at each size, as the model's tubes are sized for the tests.
    y += 5;
    room(30);
    text("2. Tubing", M, 13, { bold: true, after: 1.5 });
    if (two) text(name, M, 10.5, { bold: true, color: cages[0].color, after: 0.8 });
    const matLabel = (id) => (TUBE_MATERIALS.find(([m]) => m === id) || [id, id ? String(id) : "material not entered"])[1];
    // (inches first, then mm -- 1.75" is 44.45 mm: rounded half up, 44.5)
    const fmt = (mmv) => (mmv / 25.4).toFixed(3).replace(/0+$/, "").replace(/\.$/, "") + "\" (" + (Math.round(mmv * 10 + 1e-6) / 10) + " mm)";
    ["primary", "secondary"].forEach((spec) => {
      const v = getAnswer(spec + "_tubing").value || {};
      const D = toMM(v.diameter), th = toMM(v.thickness);
      const size = D != null && th != null ? fmt(D) + " x " + fmt(th) : "not entered -- taken as the FIA minimum, " + (spec === "primary" ? "45 x 2.5 mm" : "38 x 2.5 mm");
      text((spec === "primary" ? "Primary" : "Secondary") + " tubing: " + matLabel(v.material) + ", " + size, M + 3, 9, { after: 0.8 });
    });
    // (each with its color in the pictures)
    const tubeColors = loadTestTubeColors();
    const tubing = (c) => loadTestTubeGroups(c).forEach((g) => {
      const mat = (window.CageStress.MATERIALS[g.s.material] || {}).label || g.s.material;
      const bars = g.files.map((file) => (c.labels && c.labels[file]) || loadTestBarLabel(file));
      const hex = tubeColors.get(g.key) || "#9ca3af";
      room(5);
      doc.setFillColor(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
      doc.setDrawColor(150, 150, 150);
      doc.rect(M + 3, y + 1, 7, 2.4, "FD");
      text(mat + " " + fmt(g.s.D) + " x " + fmt(g.s.t) + ": " + [...new Set(bars)].sort().join(", ") + ".", M + 12, 8, { color: [70, 70, 70], after: 0.8 });
    });
    tubing(cage);
    const a = (loadTestRun && loadTestRun.assumed) || {};
    if (a.unclassified) text("Tubes not classified in Part 2 count as primary for the main hoop, front hoop / laterals and backstays, secondary for the rest.", M + 3, 8, { italic: true, color: [90, 90, 90], after: 0.8 });
    if (two) {
      y += 1.5;
      room(12);
      text(cages[1].name, M, 10.5, { bold: true, color: cages[1].color, after: 0.8 });
      tubing(keptCage);
    }
    // The tests, a section per "Where", a subsection per load.
    lastWhere = null;
    let lastLoad = null;
    // Two cages: a test's pictures side by side, each one's results under its own.
    const GAP = 6, colW = (CW - GAP) / 2;
    const cageColumn = (c, t, x, y0, size, draw) => {
      const r = c.r(t), img = c.img(t);
      let cy = y0;
      const put = (s, sz, color, bold, after) => {
        doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(sz); doc.setTextColor(...color);
        doc.splitTextToSize(ascii(s), colW).forEach((l) => { if (draw) doc.text(l, x, cy + sz * 0.336); cy += sz * 0.42; });
        cy += after;
      };
      // (the names on one line each, so the pictures line up)
      doc.setFont("helvetica", "bold"); doc.setFontSize(10);
      const nm = doc.splitTextToSize(ascii(c.name), colW);
      put(nm.length > 1 ? nm[0].slice(0, -3) + "..." : nm[0], 10, c.color, true, 1);
      const boxH = 60;
      if (img) {
        try {
          const p = doc.getImageProperties(img), k = Math.min(colW / p.width, boxH / p.height);
          if (draw) doc.addImage(img, "JPEG", x + (colW - p.width * k) / 2, cy + (boxH - p.height * k) / 2, p.width * k, p.height * k);
        } catch (e) { /* no picture */ }
      }
      if (!r.error) cy += boxH + 2.5;
      if (r.error) { put(r.error, size, [200, 40, 40], false, 1); return cy - y0; }
      loadTestReportLines(r, c.cage.labels).forEach((l) => {
        if (l.kind !== "big") { put(l.text, size, l.kind === "over" || l.kind === "break" ? [200, 40, 40] : l.kind === "yield" ? [170, 110, 0] : [40, 40, 40], false, 1); return; }
        put(l.text, size + 1.5, r.collapsed ? [200, 40, 40] : [20, 20, 20], true, 1.2);
        const pct = r.collapsed ? 1 : Math.min(1, r.deflection / r.limit), over = r.collapsed || r.deflection > r.limit;
        if (draw) {
          doc.setFillColor(225, 228, 232); doc.rect(x, cy, colW, 2.4, "F");
          doc.setFillColor(...(over ? [230, 110, 100] : [110, 200, 140])); doc.rect(x, cy, Math.max(0.5, colW * pct), 2.4, "F");
          doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(110, 110, 110);
          doc.text("0", x, cy + 5.6);
          doc.text((r.fia ? "FIA limit " : "Reference ") + r.limit + " mm", x + colW, cy + 5.6, { align: "right" });
        }
        cy += 7.6;
      });
      return cy - y0;
    };
    const compared = (t) => {
      // (kept whole on a page: smaller words if the lists of tubes are that long)
      let size = 8.5;
      const height = () => Math.max(...cages.map((c, i) => cageColumn(c, t, M + i * (colW + GAP), 0, size, false)));
      const desc = () => { doc.setFont("helvetica", "normal"); doc.setFontSize(8); return doc.splitTextToSize(ascii(loadTestDescription(t.spec, w)), CW).length * 8 * 0.42 + 2; };
      const newWhere = t.where !== lastWhere;
      const head = desc() + (t.label ? 5.5 : 0) + (newWhere ? 16 : t.load !== lastLoad ? 8 : 0);
      while (size > 5 && head + height() > PH - 2 * M) size -= 0.5;
      if (newWhere) { doc.addPage(); y = M; text(t.whereNum + ". " + t.where, M, 16, { bold: true, after: 2 }); lastWhere = t.where; lastLoad = null; }
      else room(head + height());
      if (t.load !== lastLoad) { text(t.loadNum + " " + t.load, M, 12.5, { bold: true, after: 1.5 }); lastLoad = t.load; }
      if (t.label) text(t.num + " " + t.label, M, 10.5, { bold: true, after: 1 });
      text(loadTestDescription(t.spec, w), M, 8, { color: [90, 90, 90], after: 2 });
      y += Math.max(...cages.map((c, i) => cageColumn(c, t, M + i * (colW + GAP), y, size, true))) + 6;
    };
    tests.forEach((t) => {
      if (two) { compared(t); return; }
      const r = t.r;
      // (a block: the picture on the left, fitted in 80 x 70 mm, the results beside it)
      let imgW = 0, imgH = 0;
      if (t.img) {
        try {
          const p = doc.getImageProperties(t.img);
          const k = Math.min(80 / p.width, 70 / p.height);
          imgW = p.width * k; imgH = p.height * k;
        } catch (e) { imgW = imgH = 0; }
      }
      const blockH = Math.max(imgH, 45) + 12;
      if (t.where !== lastWhere) { doc.addPage(); y = M; text(t.whereNum + ". " + t.where, M, 16, { bold: true, after: 2 }); lastWhere = t.where; lastLoad = null; }
      // (a subsection title kept with its first test)
      if (t.load !== lastLoad) { room(blockH + 9); text(t.loadNum + " " + t.load, M, 12.5, { bold: true, after: 1.5 }); lastLoad = t.load; }
      room(blockH);
      const top = y;
      if (t.label) text(t.num + " " + t.label, M, 10.5, { bold: true, after: 1 });
      const descTop = y;
      if (t.img && imgH) { try { doc.addImage(t.img, "JPEG", M, descTop, imgW, imgH); } catch (e) { /* no picture */ } }
      const x = M + (imgH ? 85 : 0), width = PW - M - x;
      text(loadTestDescription(t.spec, w), x, 8, { width, color: [90, 90, 90], after: 2 });
      if (r.error) text(r.error, x, 9.5, { width, color: [200, 40, 40] });
      else {
        loadTestReportLines(r, cage.labels).forEach((l) => {
          if (l.kind === "big") {
            text(l.text, x, 11, { width, bold: true, color: r.collapsed ? [200, 40, 40] : [20, 20, 20], after: 1.5 });
            // The deflection against the limit, as the result box's meter.
            const pct = r.collapsed ? 1 : Math.min(1, r.deflection / r.limit), over = r.collapsed || r.deflection > r.limit;
            doc.setFillColor(225, 228, 232); doc.rect(x, y, width, 2.4, "F");
            doc.setFillColor(...(over ? [230, 110, 100] : [110, 200, 140])); doc.rect(x, y, Math.max(0.5, width * pct), 2.4, "F");
            y += 3.4;
            doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(110, 110, 110);
            doc.text("0", x, y + 2.4);
            doc.text((r.fia ? "FIA limit " : "Reference ") + r.limit + " mm", x + width, y + 2.4, { align: "right" });
            y += 4.5;
          } else text(l.text, x, 9, { width, color: l.kind === "over" || l.kind === "break" ? [200, 40, 40] : l.kind === "yield" ? [170, 110, 0] : [40, 40, 40], after: 1.2 });
        });
      }
      y = Math.max(y, descTop + imgH) + 6;
      if (y < top) y = top;
    });
    doc.save((two ? name + " vs " + cages[1].name : name || NOUN).replace(/[\\/:*?"<>|]+/g, "-") + " - load test report.pdf");
  }
  // Or compare with a cage from the library: a saved rollcage or a
  // template, without opening it -- its design put on the 3D model just
  // long enough to take its geometry, tube sizes and A-pillar gussets
  // (loadTestCaptureCage), then this one's put back.
  function loadTestLibraryPicker() {
    return el("button", { class: "btn small secondary load-test-library-pick", title: "Pick a saved " + NOUN + " or a template in the " + CFG.libraryName.toLowerCase(),
      onclick: () => { state.libraryPick = loadTestKeepFromLibrary; state.libraryTemplatesOnly = false; state.librarySelectedId = null; state.libraryOpen = true; render(); } },
      ["Compare with a cage from the " + CFG.libraryName.toLowerCase() + "…"]);
  }
  function loadTestKeepFromLibrary(value) {
    let rec = null;
    if (value.startsWith("saved:")) rec = loadAll()[value.slice(6)];
    else {
      const t = (window.ROLLCAGE_TEMPLATES || []).find((x) => "template:" + x.templateId === value);
      if (t) rec = { vehicle: t.vehicle, pathId: t.pathId || "new_construction", answers: t.answers };
    }
    if (!rec) return;
    const cage = loadTestCaptureCage(rec);
    if (!cage) return;
    loadTestKept = loadTestKeep(cage, (rec.vehicle && rec.vehicle.name) || "");
    loadTestKeptRun = null;
    render();
  }
  // A cage's geometry, tube sizes and A-pillar gussets as the load test
  // takes them -- from its record (vehicle, pathId, answers), put on the 3D
  // model for a moment; the open one's then put back.
  function loadTestCaptureCage(rec) {
    if (!window.CageView || !window.CageView.stressGeometry) return null;
    const keep = { vehicle: state.vehicle, pathId: state.pathId, answers: state.answers };
    try {
      const org = rec.vehicle && rec.vehicle.org && rec.vehicle.org !== "none" ? rec.vehicle.org : "fia";
      state.vehicle = Object.assign(JSON.parse(JSON.stringify(rec.vehicle || {})), { org: knownOrg(org) });
      state.pathId = rec.pathId || "new_construction";
      if (!RULES[state.vehicle.org] || !RULES[state.vehicle.org].paths[state.pathId]) state.pathId = Object.keys(RULES[state.vehicle.org].paths)[0];
      state.answers = JSON.parse(JSON.stringify(rec.answers || {}));
      normalizeUnavailableChoices();
      syncImpliedAnswers();
      applyCageModel();
      const geo = window.CageView.stressGeometry();
      if (!geo) return null;
      const assumed = {}, sections = {};
      geo.tubes.forEach((p) => { sections[p.file] = loadTestSection(p.file, assumed); });
      const pillarGusset = { left: geo.gussets.includes("A-pillar gusset left.stl"), right: geo.gussets.includes("A-pillar gusset right.stl") };
      return { geo, sections, pillarGusset, labels: loadTestLabels(geo) };
    } catch (e) {
      return null;
    } finally {
      state.vehicle = keep.vehicle; state.pathId = keep.pathId; state.answers = keep.answers;
      applyCageModel();
    }
  }
  // The comparison view: below the model on a wide screen, in Part 9's place
  // for the other parts (always, so its buttons are there to pick a cage).
  function loadTestComparesInSide() { return isWideLayout(); }
  // A custom test's choices (Run 1 simulation, Where: Custom): the point, the
  // plate, where the push comes from (a preset, then fine-tuned), the force,
  // and saving it to the test library (this browser, every cage).
  function loadTestCustomRows(lt, rows) {
    const c = lt.custom || (lt.custom = loadTestDefaultCustom());
    const setC = (patch) => { lt.custom = Object.assign({}, lt.custom, patch); render(); };
    const btn = (label, onclick, on, title) => el("button", { class: "btn small" + (on ? "" : " secondary"), onclick, title: title || null }, [label]);
    const saved = loadTestCustomTests();
    if (saved.length) {
      rows.push(["Saved tests", el("select", { "aria-label": "A saved custom test",
        onchange: (e) => {
          const t = saved.find((x) => x.id === e.target.value);
          if (state.loadTestPicking) loadTestStopPick();
          lt.custom = t ? Object.assign({}, t.custom, { id: t.id }) : loadTestDefaultCustom();
          lt.customName = t ? t.name : "";
          render();
        } }, [el("option", { value: "" }, ["A new custom test"])].concat(saved.map((t) => el("option", { value: t.id, selected: c.id === t.id }, [t.name || "Custom test"]))))]);
    }
    rows.push(["Point", el("div", { class: "load-test-controls" }, state.loadTestPicking
      ? [el("span", { class: "load-test-pick-hint" }, ["Click the tube to push on, on the 3D model…"]), btn("Cancel", () => { loadTestStopPick(); render(); })]
      : [el("span", { class: c.point ? "" : "load-test-muted" }, [c.point ? "On the " + (c.fileLabel || loadTestBarLabel(c.file)) : "Not picked yet"]),
        btn(c.point ? "Pick another point" : "Pick it on the 3D model", loadTestStartPick, !c.point, "Then click the tube to push on, where to push it")])]);
    const [w, h] = loadTestCustomDims(c);
    rows.push(["Plate", el("div", { class: "load-test-controls" }, [
      el("div", { class: "load-test-seg" }, LOAD_TEST_PLATES.map(([id, label, pw, ph]) =>
        btn(pw ? label + " " + pw + " × " + ph + " mm" : label, () => setC({ plate: id }), (c.plate || "fia") === id))),
      (c.plate === "custom") ? el("span", { class: "load-test-controls" }, [
        el("input", { type: "number", min: "20", max: "2000", step: "10", value: String(w), class: "load-test-num", "aria-label": "Plate length along the tube, mm", onchange: (e) => setC({ plateW: Math.max(20, parseFloat(e.target.value) || 450) }) }),
        " × ",
        el("input", { type: "number", min: "20", max: "2000", step: "10", value: String(h), class: "load-test-num", "aria-label": "Plate width, mm", onchange: (e) => setC({ plateH: Math.max(20, parseFloat(e.target.value) || 250) }) }),
        el("span", { class: "load-test-muted" }, [" mm (along the tube × across)"]),
      ]) : null,
    ])]);
    // (where the plate sits: on the point, or slid across to the cage's middle -- over both sides at once)
    const mid = c.center === "middle";
    rows.push(["Centered", el("div", { class: "load-test-controls" }, [
      el("div", { class: "load-test-seg" }, [
        btn("On the point picked", () => setC({ center: null }), !mid),
        btn("Across the cage", () => setC(Object.assign({ center: "middle" }, loadTestAcrossPatch(Object.assign({}, c, { center: "middle" })))), mid, "The plate slid across the car to the cage's middle, level with the point picked: across the roof, it pushes on both sides at once"),
      ]),
      mid ? el("span", { class: "load-test-muted" }, ["Made wide enough to reach the tube picked and its mirror image on the other side: a custom size, which you can change."]) : null,
    ])]);
    const preset = loadTestCustomPreset(c);
    // (the angles: from a push straight down -- presets, then each angle by slider, number or -/+)
    const ang = loadTestCustomAngles(c);
    const setAng = (o) => setC(Object.assign({}, ang, o, { az: undefined, el: undefined }));
    rows.push(["Presets", el("div", { class: "load-test-seg" }, LOAD_TEST_FROMS.map(([id, label, rx, ry]) => btn(label, () => setAng({ rx, ry }), preset && preset[0] === id)))]);
    const wrap180 = (v) => ((((Math.round(v) % 360) + 540) % 360) - 180);
    const angle = (key, label, hint) => {
      const v = ang[key];
      const set = (x) => setAng({ [key]: wrap180(x) === -180 ? 180 : wrap180(x) });
      const num = el("input", { type: "number", min: "-180", max: "180", step: "1", value: String(v), class: "load-test-num load-test-angle-num", "aria-label": label + ", degrees",
        onchange: (e) => { const x = parseFloat(e.target.value); if (Number.isFinite(x)) set(x); } });
      const slider = el("input", { type: "range", min: "-180", max: "180", step: "5", value: String(v), "aria-label": label + " (" + hint + ")", title: hint,
        oninput: (e) => { num.value = e.target.value; }, onchange: (e) => set(parseFloat(e.target.value)) });
      return el("div", { class: "load-test-angle-row" }, [
        el("span", { class: "load-test-angle-name", title: hint }, [label]),
        el("button", { class: "btn small secondary", title: "-5°", onclick: () => set(v - 5) }, ["−"]), num, el("span", {}, ["°"]),
        el("button", { class: "btn small secondary", title: "+5°", onclick: () => set(v + 5) }, ["+"]),
        slider, el("span", { class: "load-test-muted load-test-angle-hint" }, [hint]),
      ]);
    };
    rows.push(["Angles", el("div", { class: "load-test-angles" }, [
      el("div", { class: "load-test-muted" }, ["From a push straight down: X and Y tilt it, Z turns the plate around it."]),
      angle("rx", "X", "tilts it across the car: 90° from the left, -90° from the right"),
      angle("ry", "Y", "tilts it along the car: 90° from the rear, -90° from the front"),
      angle("rz", "Z", "turns the plate around the push: 0° its long side along the tube"),
    ])]);
    const daN = c.forceMode === "daN";
    rows.push(["Force set as", el("div", { class: "load-test-controls" }, [
      el("div", { class: "load-test-seg" }, [btn("A multiple of the car weight", () => setC({ forceMode: "weight" }), !daN), btn("A fixed force", () => setC({ forceMode: "daN" }), daN)]),
      daN
        ? el("span", {}, [el("input", { type: "number", min: "10", max: "100000", step: "100", value: String(c.daN > 0 ? c.daN : 5000), class: "load-test-num", "aria-label": "Force, daN", onchange: (e) => setC({ daN: Math.max(10, parseFloat(e.target.value) || 5000) }) }), " daN"])
        : el("span", {}, [el("input", { type: "number", min: "0.1", max: "20", step: "0.1", value: String(c.factor > 0 ? c.factor : 3.5), class: "load-test-num", "aria-label": "Multiple of w", onchange: (e) => setC({ factor: Math.max(0.1, parseFloat(e.target.value) || 3.5) }) }), " × w"]),
    ])]);
    // Its deflection limit: how far the plate may push in under the force (50 mm by default, the FIA's for most of its tests).
    const defLimit = (window.CageStress && window.CageStress.TESTS.custom.limit) || 50;
    rows.push(["Limit", el("div", { class: "load-test-controls" }, [
      el("span", {}, [el("input", { type: "number", min: "1", max: "200", step: "5", value: String(c.limit > 0 ? c.limit : defLimit), class: "load-test-num", "aria-label": "Deflection limit, mm",
        onchange: (e) => { const v = Math.round(parseFloat(e.target.value)); setC({ limit: v > 0 && v !== defLimit ? Math.min(200, v) : 0 }); } }), " mm"]),
      el("span", { class: "load-test-muted" }, ["how far it may push in under the force (" + defLimit + " mm by default)"]),
    ])]);
    const nameIn = el("input", { type: "text", class: "load-test-name", placeholder: "Custom test " + (saved.length + 1), value: lt.customName || "", "aria-label": "Test name",
      oninput: (e) => { lt.customName = e.target.value; } });
    const nameOf = () => (nameIn.value || "").trim() || "Custom test " + (saved.length + (c.id ? 0 : 1));
    const isSaved = c.id && saved.some((t) => t.id === c.id);
    // Its name and the button adding it to the library: a box of their own, at
    // the end (renderLoadTestPart moves it there, after the car weight).
    // (its section of the test library: picked here, the last one used by default)
    const secs = loadTestSections();
    if (!lt.customSection || !secs.includes(lt.customSection)) lt.customSection = (isSaved && (saved.find((t) => t.id === c.id) || {}).section) || secs[0];
    const secSel = el("select", { "aria-label": "Section of the test library", onchange: (e) => { lt.customSection = e.target.value; } },
      secs.map((x) => el("option", { value: x, selected: x === lt.customSection }, [x])));
    rows.push([null, el("div", { class: "load-test-add-box" }, [
      el("span", { class: "load-test-row-label" }, ["Test name"]), nameIn,
      el("span", { class: "load-test-muted" }, ["in"]), secSel,
      el("button", { class: "btn small load-test-go", disabled: !c.point, title: c.point ? "Kept in this browser's test library, for every cage" : "Pick a point first",
        onclick: () => loadTestSaveCustom(nameOf(), false) }, [isSaved ? "Save changes" : "Add to the test library"]),
      isSaved ? el("button", { class: "btn small secondary", onclick: () => loadTestSaveCustom(nameOf(), true) }, ["Add as a new test"]) : null,
    ])]);
  }
  function renderLoadTestPart(root) {
    const lt = loadTestState();
    const set = (patch) => { Object.assign(state.loadTest, patch); render(); };
    const seg = (options, value, key) => el("div", { class: "load-test-seg" }, options.map(([id, label]) =>
      el("button", { class: "btn small" + (value === id ? "" : " secondary"), onclick: () => set({ [key]: id }) }, [label])));
    const panel = el("div", { class: "panel load-test-part" });
    panel.appendChild(el("h2", {}, [PHASE_LABELS[LOAD_TEST_PHASE]]));
    panel.appendChild(el("p", { class: "safety-score-disclaimer load-test-disclaimer" }, ["Disclaimer: these load tests are for illustration only. They're a simplified model of the cage as drawn, to compare designs -- not real simulations or load tests. They don't certify a cage, and they don't predict how it behaves in a crash."]));
    const all = lt.mode === "all";
    const view = all ? loadTestViewNow() : "library";
    // (where the tests come from: in the test library only)
    if (all && view === "library") panel.appendChild(el("p", { class: "load-test-muted load-test-fia-ref" }, ["The FIA's own static load tests are defined in the ",
      el("a", { href: FIA_SAFETY_CAGE_REGS_URL, target: "_blank", rel: "noopener" }, ["FIA 2026 Homologation Regulations for Safety Cages (27.03.2026)"]),
      ", Art. 2.2: the main rollbar (Art. 2.2.1), front rollbar (Art. 2.2.2) and side load (Art. 2.2.3) tests. The WRC27 crash scenarios are modeled on the FIA's dynamic crash tests for the next World Rally cars."]));
    // 3 views, as tabs: the test library (its tests, by section -- a new one
    // set up from there), the simulations (sets of them, each run with ▶), and
    // the results of the last one run (and its PDF report).
    const tab = (id, label) => el("button", { class: "btn small load-test-tab" + (view === id ? "" : " secondary"), "aria-pressed": view === id ? "true" : "false", disabled: !!loadTestAllBusy,
      onclick: () => {
        Object.assign(lt, { mode: "all", forceRatio: 1, toFailure: false });
        loadTestSetView(id);
        clearTimeout(loadTestHoverTimer);
        loadTestHover = null;
        if (state.loadTestPicking) loadTestStopPick();
        render();
      } }, [label]);
    panel.appendChild(el("div", { class: "load-test-report-row load-test-tabs" }, [tab("library", "Test library"), tab("simulation", "Simulations"), tab("results", "Results")]));
    const intro = !all
      ? "Set up a test: pick a point on a tube of the 3D model, the plate, where the load comes from and the force, then save it to a section of the test library -- simulations pick their tests from there."
      : view === "results" ? "Each test at its reference load. FIA test forces are based on the weight of the car."
      : view === "simulation" ? "A simulation is a set of tests from the test library to run together in a batch."
      : null;
    if (intro) panel.appendChild(el("p", { class: "load-test-intro" }, [intro]));
    // (a new test is a custom one: the standard loads are all in the library already)
    if (!all) lt.group = "custom";
    const rows = [];
    // (Strut towers: only with a bar reaching them)
    const hasStrut = loadTestHasStrut(loadTestRun && loadTestRun.cage && loadTestCageKey(loadTestRun) === loadTestCurrentCageKey ? loadTestRun.cage : null);
    if (lt.group === "strut" && !hasStrut) lt.group = "main";
    if (all) rows.push(["Where", seg([["main", "Main hoop"], ["front", "Front hoop"], ["a_pillar", "A-pillar strike"], ["roof", "Roof"], ["side_impact", "Side impact"], ["dash", "Dash bar"]].concat(hasStrut ? [["strut", "Strut towers"]] : [], [["foot", "Feet"], ["custom", "Custom"]]), lt.group, "group")]);
    if (lt.group !== "custom" && state.loadTestPicking) loadTestStopPick();
    if (lt.group === "custom") {
      loadTestCustomRows(lt, rows);
    } else if (lt.group === "main" || lt.group === "front") {
      rows.push(["Load", seg([["vertical", "Across"], ["center", "Center"], ["corner", "Top corner"]].concat(lt.group === "front" ? [["side", "Side"]] : []), lt.load, "load")]);
      if (lt.load === "corner" || lt.load === "side") rows.push(["Side", seg([["left", "Left"], ["right", "Right"]], lt.side, "side")]);
      // (along the car: from the front on the front hoop, from the rear on the main hoop)
      const along = lt.group === "front" ? ["front", "From the front"] : ["rear", "From the rear"];
      const cornerPush = ["angle", "down", "side", along[0]].includes(lt.cornerPush) ? lt.cornerPush : "angle";
      const centerPush = ["down", along[0]].includes(lt.centerPush) ? lt.centerPush : "down";
      if (lt.load === "corner") rows.push(["Push", seg([["angle", lt.group === "front" ? "FIA angle" : "Angled"], ["down", "Vertical"], ["side", "From the side"], along], cornerPush, "cornerPush")]);
      if (lt.load === "center") rows.push(["Push", seg([["down", "Vertical"], along], centerPush, "centerPush")]);
    } else if (lt.group === "side_impact") {
      rows.push(["On", seg([["main", "Main hoop"], ["door", "Door bars"], ["lateral", "Upper lateral"], ["pillar_mid", "Mid A-pillar"], ["tree", "Tree"]], lt.impact || "door", "impact")]);
      rows.push(["Side", seg([["left", "Left"], ["right", "Right"]], lt.side, "side")]);
    } else if (lt.group === "dash") {
      rows.push(["Side", seg([["left", "Left"], ["right", "Right"]], lt.side, "side")]);
      rows.push(["From", seg([["side", "The side"], ["45", "45°"], ["front", "The front"]], lt.dashFrom || "side", "dashFrom")]);
    } else if (lt.group === "a_pillar") {
      rows.push(["On", seg([["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"]], lt.pillarAt || "middle", "pillarAt")]);
      rows.push(["Side", seg([["left", "Left"], ["right", "Right"]], lt.side, "side")]);
    } else if (lt.group === "roof") {
      rows.push(["On", seg([["front", "Front"], ["middle", "Middle"], ["rear", "Rear"]], lt.roofAt || "middle", "roofAt")]);
    } else if (lt.group === "strut") {
      rows.push(["Side", seg([["left", "Left"], ["right", "Right"]], lt.side, "side")]);
      rows.push(["From", seg([["front", "The front"], ["side", "The side"], ["top", "The top"], ["bottom", "The bottom"]], lt.strutFrom || "front", "strutFrom")]);
    } else {
      rows.push(["Foot", seg(LOAD_TEST_FEET, lt.foot, "foot")]);
      if (/^front/.test(lt.foot)) rows.push(["From", seg([["front", "The front"], ["45", "45°"], ["side", "The side"], ["bottom", "The bottom"]], lt.from, "from")]);
      else if (/^backstay/.test(lt.foot)) rows.push(["From", seg([["rear", "The rear"], ["45", "45°"], ["side", "The side"], ["bottom", "The bottom"]], lt.from === "front" ? "rear" : lt.from, "from")]);
      else rows.push(["From", seg([["side", "The side"], ["bottom", "The bottom"]], lt.from === "bottom" ? "bottom" : "side", "from")]);
    }
    // (A rear foot's "from the rear" is spec.from "front"/"rear": both mean along the car.)
    if (lt.group === "foot" && /^backstay/.test(lt.foot) && lt.from === "rear") lt.from = "front";
    const spec = loadTestSpec(lt);
    const test0 = window.CageStress && window.CageStress.TESTS[spec.kind];
    // (a custom test's own deflection limit, if it sets one)
    const test = test0 && spec.limit > 0 ? Object.assign({}, test0, { limit: spec.limit }) : test0;
    const weightEntered = loadTestWeightKg();
    const w = Math.round((weightEntered || 1200) + 150);
    // The force: a slider in daN, 0 to twice the test's own load, marked at
    // that load (kept as a share of it, so it carries over to another load).
    if (test) {
      // (a custom test: its own force -- a multiple of w, or fixed)
      const def = Math.round(spec.kind === "custom" ? (spec.daN > 0 ? spec.daN : spec.factor * w) : test.factor * w);
      const max = Math.ceil((def * 2) / 100) * 100;
      const step = Math.max(10, Math.round(def / 200 / 10) * 10);
      const cur = Math.round(def * (lt.forceRatio || 1));
      const fmt = (v) => v.toLocaleString("en-US") + " daN";
      const forceLabel = el("span", { class: "load-test-scale-label" });
      // The test's own load: the FIA's test force, or (not an FIA test) the
      // reference load it's sized like.
      const showForce = (v) => {
        forceLabel.textContent = lt.toFailure ? "Until it gives way"
          : fmt(v) + (Math.abs(v - def) < step / 2 ? (test.fia ? " (FIA test force)" : " (reference load)") : " (" + Math.round((v / def) * 100) + "%)");
      };
      showForce(cur);
      const ticks = el("datalist", { id: "loadTestForceTicks" }, [el("option", { value: String(def) })]);
      rows.push(["Force", el("div", { class: "load-test-force" }, [
        el("div", { class: "load-test-force-slider" }, [
          el("input", { type: "range", min: "0", max: String(max), step: String(step), value: String(cur), list: "loadTestForceTicks",
            "aria-label": "Force, in daN", disabled: !!lt.toFailure,
            oninput: (e) => showForce(parseFloat(e.target.value)),
            onchange: (e) => {
              const v = parseFloat(e.target.value);
              set({ forceRatio: Math.abs(v - def) < step / 2 ? 1 : Math.max(0.001, v / def) });
            } }),
          ticks,
          // The test's own load, marked under the slider.
          el("span", { class: "load-test-force-mark", style: "left:" + ((def / max) * 100).toFixed(2) + "%", title: (test.fia ? "The FIA's test force: " : "This test's reference load: ") + fmt(def) }, [test.fia ? "FIA" : "reference"]),
        ]),
        forceLabel,
        !lt.toFailure && Math.abs(cur - def) >= step / 2 ? el("button", { class: "btn small secondary", onclick: () => set({ forceRatio: 1 }) }, ["Back to " + fmt(def)]) : null,
        // Or pushed on until the cage gives way, however far past that.
        el("button", { class: "btn small" + (lt.toFailure ? "" : " secondary"), "aria-pressed": lt.toFailure ? "true" : "false",
          title: lt.toFailure ? "Back to the force on the slider" : "Push on until the cage gives way or reaches 200 mm of deflection, whatever force it takes",
          onclick: () => set({ toFailure: !lt.toFailure }) }, [lt.toFailure ? "Pushing to failure" : "Push to failure"]),
      ])]);
      // What the test is, right under its force.
      rows.push([null, el("p", { class: "load-test-what" }, [(lt.toFailure ? "Pushed until the cage gives way or reaches 200 mm of deflection, on the same place: " : "") + loadTestDescription(spec, w) + " (w = car weight in kg + 150 kg.) " +
        (test.fia ? "FIA limit: " + test.limit + " mm under load, and no breakage." : "Not an FIA test: " + test.limit + " mm, the FIA's limit for its own tests, as a reference."),
        loadTestArticleLink(spec.kind, " "),
        test.wrc ? " The FIA's crash tests are dynamic -- the car moving into a pole or an impactor, judged on intrusion and energy absorbed: this is a static push on the same place, to compare designs." : ""])]);
    }
    // Car weight, in kg or lb (the force follows it).
    const unit = lt.weightUnit === "lb" ? "lb" : "kg";
    const shownWeight = (kg) => (kg ? String(Math.round(unit === "lb" ? kg * 2.20462 : kg)) : "");
    const weightInput = el("input", { type: "number", id: "loadTestWeight", min: "100", max: "12000", step: "10", value: shownWeight(weightEntered), placeholder: unit === "lb" ? "2650" : "1200",
      "aria-label": "Car weight", onchange: (e) => { const v = parseFloat(e.target.value); set({ weightKg: v > 0 ? (unit === "lb" ? v / 2.20462 : v) : null }); } });
    rows.push(["Car weight", el("div", { class: "load-test-controls" }, [weightInput,
      el("select", { "aria-label": "Weight unit", onchange: (e) => set({ weightUnit: e.target.value }) }, [["kg", "kg"], ["lb", "lb"]].map(([v, l]) => el("option", { value: v, selected: unit === v }, [l]))),
      weightEntered ? null : el("span", { class: "load-test-muted" }, [" not entered: " + (unit === "lb" ? "2650 lb" : "1200 kg") + " assumed"])])]);
    // The animation: the push replayed step by step -- play/pause, a step at a
    // time back or forward, to either end, scrub, speed (cage_view.js stressControl).
    const ctl = (cmd, v) => window.CageView && window.CageView.stressControl && window.CageView.stressControl(cmd, v);
    const playBtn = el("button", { class: "btn small", id: "loadTestPlay", title: "Play / pause", onclick: () => ctl(playBtn.dataset.playing === "1" ? "pause" : "play") }, ["⏸"]);
    const scrub = el("input", { type: "range", min: "0", max: "1000", step: "1", value: "1000", id: "loadTestScrub", "aria-label": "Step",
      oninput: (e) => ctl("seek", parseInt(e.target.value, 10) / 1000) });
    const stepLabel = el("span", { class: "load-test-scale-label load-test-step-label", id: "loadTestStepLabel" });
    rows.push(["Steps", el("div", { class: "load-test-anim" }, [
      el("button", { class: "btn small secondary", title: "To the start", onclick: () => ctl("seek", 0) }, ["⏮"]),
      el("button", { class: "btn small secondary", title: "A step back", onclick: () => ctl("step", -1) }, ["◀"]),
      playBtn,
      el("button", { class: "btn small secondary", title: "A step forward", onclick: () => ctl("step", 1) }, ["▶"]),
      el("button", { class: "btn small secondary", title: "To the end", onclick: () => ctl("seek", 1) }, ["⏭"]),
      scrub,
      el("select", { title: "Speed", onchange: (e) => ctl("speed", parseFloat(e.target.value)) }, [0.25, 0.5, 1, 2, 4].map((x) =>
        el("option", { value: String(x), selected: x === loadTestSpeed }, [x + "×"]))),
      stepLabel,
      el("button", { class: "btn small secondary load-test-video", title: loadTestRecording ? "Stop recording and save the video" : "Save this test's push, from the start, as a video file (the view as you've turned it" + (loadTestKept ? ", both cages" : "") + ")",
        onclick: () => recordLoadTestVideo() }, loadTestRecording ? ["⏺ Recording… stop"] : [loadTestVideoIcon(), "Export video"]),
    ])]);
    let lastS = null, lastR = null;
    ctl("listen", (st) => {
      loadTestShownStep = st.n > 1 ? st.k : null;
      if (st.s != null) { lastS = st.s; lastR = st.R; }
      loadTestSpeed = st.speed;
      playBtn.dataset.playing = st.playing ? "1" : "0";
      playBtn.textContent = st.playing ? "⏸" : "▶ Play";
      if (document.activeElement !== scrub && st.n > 1) scrub.value = String(Math.round((st.k / (st.n - 1)) * 1000));
      stepLabel.textContent = st.n > 1 ? "Step " + (st.k + 1) + "/" + st.n + (lastS != null ? ": " + lastS.toFixed(1) + " mm, " + loadTestDaN(lastR) : "") : "";
    });
    // Running them all: in place of the choices, the results; then the car
    // weight, the steps of the test shown and its description.
    if (all) {
      // (the steps and the description of the test shown only once there are results to show one from --
      // and its force: another force, or pushed to failure, runs that test again, the others as they were)
      // (none of it until a test is picked from the list: its force, description, the car weight, its steps)
      const showOne = loadTestShowsOne();
      // (not the new test's name and Save buttons: those are Add a new test's)
      const keep = showOne ? rows.filter(([label, ctl2]) => label === "Car weight" || label === "Force" || label === "Steps" || (label === null && !(ctl2 && ctl2.classList && ctl2.classList.contains("load-test-add-box")))) : [];
      rows.length = 0;
      rows.push([null, loadTestAllPanel()], ...keep);
    }
    // (Setting up a new test: nothing runs -- no force slider, push to failure or steps.)
    if (!all) {
      const keep = rows.filter(([label]) => label !== "Force" && label !== "Steps");
      // (the test's name and Add to the test library last, set apart from the settings)
      const isAdd = ([label, ctl2]) => label == null && ctl2 && ctl2.classList && ctl2.classList.contains("load-test-add-box");
      rows.length = 0;
      rows.push(...keep.filter((r) => !isAdd(r)), ...keep.filter(isAdd));
    }
    // (A row with no label: a line across, the test's description.)
    rows.forEach(([label, ctl2]) => panel.appendChild(label == null ? ctl2 : el("div", { class: "load-test-row" }, [el("span", { class: "load-test-row-label" }, [label]), ctl2])));
    // (Setting up a new test: no results, so none of what goes with them -- nor, running them all, until one is picked.)
    const shownIf = all && loadTestShowsOne() ? "" : "display:none";
    panel.appendChild(el("div", { id: "loadTestResults", class: "load-test-result", style: shownIf }));
    // The tube colors: by load (the palette below) or by tubing (filled in with the results).
    panel.appendChild(el("div", { id: "loadTestTubing", style: shownIf }));
    panel.appendChild(el("div", { class: "load-test-legend", style: shownIf }, [
      el("span", { class: "load-test-legend-bar" }),
      // (where cage_view.js's utilColor puts them, on a 0-150% scale)
      el("div", { class: "load-test-legend-labels" }, [["0", 0], ["50%", 33.3], ["75%", 50], ["bends for good", 66.7], ["broken", 100]].map(([t, x]) =>
        el("span", { style: "left:" + x + "%" }, [t]))),
    ]));
    panel.appendChild(el("div", { class: "load-test-marks", style: shownIf }, [["yield", "Stretches"], ["hinge", "Bends for good"], ["rupture", "Breaks"], ["buckle", "Buckles"]].map(([k, t]) =>
      el("span", {}, [el("span", { class: "load-test-dot " + k }), t]))));
    panel.appendChild(el("p", { id: "loadTestNotes", class: "load-test-notes", style: shownIf }));
    root.appendChild(panel);
    if (!loadTestComparesInSide() && all) root.appendChild(loadTestCompareBox());
    fillLoadTestResults();
  }
  function fillLoadTestResults() {
    const box = document.getElementById("loadTestResults");
    if (!box) return;
    // (The settings changed since the results ran: none shown till they run again.)
    if (state.loadTest && state.loadTest.mode === "all" && !loadTestAllBusy && loadTestAllStale()) {
      box.innerHTML = "";
      box.appendChild(el("p", { class: "load-test-muted" }, ["The car weight or the tubing tested with has changed since this test ran: run the tests again to see its results."]));
      syncLoadTestViewer(true, "Settings changed: run the tests again to see the results.");
      setLoadTestKeptInfo("");
      // (the tubing legend still there: more of it can be changed before running them again)
      const tub = document.getElementById("loadTestTubing");
      if (tub) { tub.innerHTML = ""; if (loadTestRun && loadTestRun.cage) tub.appendChild(loadTestTubingLegend()); }
      return;
    }
    // (Running them all, or none run yet: no old result standing below the list.)
    // (Nor before a test is picked from the results: the model shows none.)
    if (!loadTestShowsOne()) {
      box.innerHTML = "";
      const text = loadTestAllBusy ? "Computing…" : loadTestAllUsable() && !loadTestNotResults() ? "Click a test in the list to see it here." : "";
      // (selecting them: the one pointed at keeps its words on the model)
      if (!(loadTestHover && loadTestLibraryShown())) syncLoadTestViewer(true, text);
      setLoadTestKeptInfo(text);
      return;
    }
    const lt = state.loadTest;
    const key = loadTestKey(loadTestSpec(lt));
    const run = loadTestRun && loadTestRun.spec === key ? loadTestRun : null;
    const r = run && run.result;
    const kr = loadTestKept && loadTestKeptRun && loadTestKeptRun.key.split("|")[0] === key ? loadTestKeptRun.result : null;
    // (Comparing: each in its color, as its 3D view's border.)
    const kids = [loadTestResultBox(loadTestCageName(), loadTestBusy ? null : r, run && run.cage && run.cage.labels, loadTestKept ? "cage-current" : "")];
    if (loadTestKept) {
      kids.push(loadTestResultBox(loadTestKeptName(), kr, loadTestKept.labels, "cage-kept"));
      if (r && !r.error && !loadTestBusy && kr && !kr.error) kids.push(loadTestVerdictBox(r, kr, run, loadTestKeptRun));
    }
    box.innerHTML = "";
    kids.forEach((k) => k && box.appendChild(k));
    // (no summary over the model: its numbers step by step instead, syncLoadTestStep -- the results below, the bars' hover)
    syncLoadTestViewer(true, loadTestBusy || !r ? "Computing…" : r.error ? r.error : "");
    // (Its name is in the box's header: "Comparing with <name>".)
    setLoadTestKeptInfo(!kr ? "Computing…" : kr.error ? kr.error : "");
    fillLoadTestNotes(run);
    const tub = document.getElementById("loadTestTubing");
    if (tub) { tub.innerHTML = ""; if (run && run.cage) tub.appendChild(loadTestTubingLegend()); }
  }
  // One cage's results, in a box of its own under its name -- the same for
  // the current cage and the one it's compared with. r null: still computing.
  function loadTestResultBox(name, r, labels, cls) {
    const kids = [el("div", { class: "load-test-cage-name" }, [name])];
    if (!r) {
      kids.push(el("p", { class: "load-test-busy" }, ["Computing…"]));
    } else if (r.error) {
      kids.push(el("p", { class: "load-test-error" }, [r.error]));
    } else {
      const pct = Math.min(100, (r.deflection / r.limit) * 100);
      // (Pushed to failure: its deflection at the most it held, against the limit.)
      const within = r.deflection <= r.limit && (!r.collapsed || r.toFailure);
      // (A kept cage's bars by its own names.)
      const label = (f) => (labels && labels[f]) || loadTestBarLabel(f);
      const list = (files) => files.map(label).join(", ");
      kids.push(
        r.toFailure
          ? el("div", { class: "load-test-big" }, [
            el("span", { class: "load-test-value" }, [(loadTestHeldToEnd(r) ? "Still holds " : "Gives way at ") + loadTestDaN(r.peak)]),
            el("span", {}, [" (" + loadTestTimesTest(r) + "), at " + r.deflection.toFixed(1) + " mm" + (loadTestHeldToEnd(r) ? ": it doesn't give way within 200 mm" : "")]),
          ])
          : r.collapsed
          ? el("div", { class: "load-test-big" }, [
            el("span", { class: "load-test-value over" }, ["Holds at most " + loadTestDaN(r.peak)]),
            el("span", {}, [" (" + Math.round(r.reached * 100) + "% of the " + loadTestDaN(r.force) + " load), at " + r.deflection.toFixed(1) + " mm; shown pushed in " + Math.round(r.drawnMove) + " mm"]),
          ])
          : el("div", { class: "load-test-big" }, [
            el("span", { class: "load-test-value" }, [r.deflection.toFixed(1) + " mm"]),
            el("span", {}, [" deflection under " + loadTestDaN(r.force)]),
          ]),
        el("div", { class: "load-test-meter" }, [el("div", { class: "load-test-meter-fill" + (within ? "" : " over"), style: "width:" + (r.collapsed && !r.toFailure ? 100 : pct).toFixed(1) + "%" })]),
        el("div", { class: "load-test-meter-labels" }, [el("span", {}, ["0"]), el("span", {}, [(r.fia ? "FIA limit " : "Reference ") + r.limit + " mm"])]),
        // (Pushed to failure, stopped short of 200 mm: past that the cage
        // folds without carrying load -- a mechanism -- and can't be pushed on.)
        r.toFailure ? (!loadTestHeldToEnd(r) && r.drawnMove < 195
          ? el("p", { class: "load-test-muted" }, ["The push stops at " + r.drawnMove.toFixed(1) + " mm, once the cage has given way: past its peak, " + (r.unstable ? "it buckles sideways as a whole and " : "") + "the force it takes falls off."]) : null)
          : r.collapsed
          ? el("p", { class: "load-test-over" }, [(r.unstable
            ? "The cage can't carry this load: it gives way sideways, buckling as a whole -- a hoop with no diagonal (or nothing else bracing it) folds over"
            : "The cage can't carry this load: pushed further, it folds rather than holding more") + (r.fia ? ", so it wouldn't pass this FIA test." : ".")])
          : within ? null : el("p", { class: "load-test-over" }, [r.fia ? "Beyond the FIA's " + r.limit + " mm: this cage wouldn't pass this test." : "Beyond the " + r.limit + " mm reference."]),
        r.ruptures.length ? el("p", { class: "load-test-break load-test-mark-rupture" }, [el("span", { class: "load-test-dot rupture" }), "Breaks" + (r.ruptureWelds ? " (" + r.ruptureWelds + " at a weld)" : "") + ": " + list(r.ruptures) + "."]) : null,
        r.buckled.length ? el("p", { class: "load-test-break load-test-mark-buckle" }, [el("span", { class: "load-test-dot buckle" }), "Buckles: " + list(r.buckled) + "."]) : null,
        r.hinges.length ? el("p", { class: "load-test-yield load-test-mark-hinge" }, [el("span", { class: "load-test-dot hinge" }), "Bends for good: " + list(r.hinges) + "."]) : null,
        r.stretched.length ? el("p", { class: "load-test-yield load-test-mark-yield" }, [el("span", { class: "load-test-dot yield" }), "Stretches for good: " + list(r.stretched) + "."]) : null,
        r.marks.length ? null : el("p", {}, ["Every tube stays elastic: the cage springs back. Most loaded: " + Math.round(r.maxUtil * 100) + "% of what " + (r.worstFile ? label(r.worstFile) : "a tube") + " takes before it bends for good."]));
    }
    return el("div", { class: "load-test-result-box" + (cls ? " " + cls : "") }, kids);
  }
  // Which of the two does better under this load, and by how much: a cage
  // that carries the load beats one that gives way (then the one holding
  // more), then fewer broken tubes, then less deflection, then fewer tubes
  // bent for good.
  function loadTestVerdictBox(r, kr, run, keptRun) {
    const a = loadTestCageName(), b = loadTestKeptName();
    const lines = [];
    let better = 0; // 1: the current cage, -1: the kept one
    if (r.collapsed || kr.collapsed) {
      if (r.collapsed && kr.collapsed) {
        // (By the most each held -- its share of the load stops at 100%, and
        // pushed to failure both pass it. Within 1%: the same.)
        better = Math.abs(r.peak - kr.peak) <= 0.01 * Math.max(r.peak, kr.peak) ? 0 : Math.sign(r.peak - kr.peak);
        lines.push(better ? (better > 0 ? a : b) + " holds more before it gives way: " + loadTestDaN(Math.max(r.peak, kr.peak)) + " against " + loadTestDaN(Math.min(r.peak, kr.peak)) + "." : "Both give way at the same load.");
      } else {
        better = r.collapsed ? -1 : 1;
        lines.push((better > 0 ? a : b) + " carries the load; " + (better > 0 ? b : a) + " gives way.");
      }
    }
    if (!better && r.ruptures.length !== kr.ruptures.length) {
      better = r.ruptures.length < kr.ruptures.length ? 1 : -1;
      lines.push((better > 0 ? a : b) + " has fewer broken tubes (" + Math.min(r.ruptures.length, kr.ruptures.length) + " against " + Math.max(r.ruptures.length, kr.ruptures.length) + ").");
    }
    if (!r.collapsed && !kr.collapsed) {
      const diff = r.deflection - kr.deflection;
      if (Math.abs(diff) < 0.05) lines.push("Both deflect " + r.deflection.toFixed(1) + " mm.");
      else {
        const less = diff < 0 ? 1 : -1;
        const lo = Math.min(r.deflection, kr.deflection), hi = Math.max(r.deflection, kr.deflection);
        lines.push((less > 0 ? a : b) + " deflects " + Math.round(((hi - lo) / hi) * 100) + "% less than " + (less > 0 ? b : a) + ": " + lo.toFixed(1) + " mm against " + hi.toFixed(1) + " mm.");
        if (!better) better = less;
      }
      const ra = r.deflection <= r.limit, rb = kr.deflection <= kr.limit;
      lines.push(ra && rb ? "Both stay within the " + (r.fia ? "FIA limit" : "reference") + " of " + r.limit + " mm." : !ra && !rb ? "Neither stays within the " + (r.fia ? "FIA limit" : "reference") + " of " + r.limit + " mm."
        : (ra ? a : b) + " stays within the " + (r.fia ? "FIA limit" : "reference") + " of " + r.limit + " mm; " + (ra ? b : a) + " doesn't.");
    }
    const bentA = r.hinges.length, bentB = kr.hinges.length;
    if (bentA !== bentB) {
      lines.push("Tubes bending for good: " + bentA + " for " + a + ", " + bentB + " for " + b + ".");
      if (!better) better = bentA < bentB ? 1 : -1;
    }
    const why = loadTestWhy(r, kr, run, keptRun, a, b);
    return el("div", { class: "load-test-result-box load-test-verdict" }, [
      el("div", { class: "load-test-cage-name" }, [better ? "Better under this load: " + (better > 0 ? a : b) : "Same result under this load"]),
      ...lines.map((t) => el("p", {}, [t])),
      why.length ? el("div", { class: "load-test-why" }, [el("strong", {}, ["Why"]), ...why.map((t) => el("p", {}, [t]))]) : null,
    ]);
  }
  // Why the two differ: what's different about them (tubing, gussets, the
  // tubes that bend), and -- when both bend for good well below the load --
  // why a small difference in strength shows as a big one in deflection:
  // past that point the force rises only slowly as the cage deflects (read
  // off each one's push, step by step).
  function loadTestWhy(r, kr, run, keptRun, a, b) {
    const out = [];
    const ca = run && run.cage, cb = loadTestKeptCage();
    // (their tubing, as the legend lists it)
    // (the sizes and materials themselves -- not how many bars each has: a design with more bars has more)
    const specs = (c) => loadTestTubeGroups(c).map((g) => loadTestSpecLabel(g.s)).join(", ");
    if (ca && cb && specs(ca) !== specs(cb)) out.push("Their tubing differs -- " + a + ": " + specs(ca) + "; " + b + ": " + specs(cb) + ".");
    if ((r.gussets || 0) !== (kr.gussets || 0)) out.push("Gusseted joints: " + (r.gussets || 0) + " for " + a + ", " + (kr.gussets || 0) + " for " + b + " (a gusset makes its joint, and the tubes beside it, stronger).");
    const bs = (x) => (x.boosted || []).join(" and ") || "none";
    if (bs(r) !== bs(kr)) out.push("A-pillar tube gusseted to the car's own A-pillar: " + bs(r) + " for " + a + ", " + bs(kr) + " for " + b + ".");
    const lab = (x, c) => new Set((x.hinges || []).map((f) => (c && c.labels && c.labels[f]) || loadTestBarLabel(f)));
    const ha = lab(r, ca), hb = lab(kr, cb);
    const onlyA = [...ha].filter((x) => !hb.has(x)), onlyB = [...hb].filter((x) => !ha.has(x));
    if (onlyA.length) out.push("Bends for good only in " + a + ": " + onlyA.join(", ") + ".");
    if (onlyB.length) out.push("Bends for good only in " + b + ": " + onlyB.join(", ") + ".");
    // The push, step by step: where it first deforms for good, how fast the force rises at the end.
    const fa = run && run.curves && run.curves.frames, fb = keptRun && keptRun.curves && keptRun.curves.frames;
    if (!r.collapsed && !kr.collapsed && fa && fb && fa.length > 2 && fb.length > 2) {
      const info = (f) => {
        const first = f.find((x) => x.marks > 0), last = f[f.length - 1], prev = f[Math.max(0, f.length - 4)];
        return { first: first ? first.R : null, slope: (last.R - prev.R) / Math.max(1e-6, last.s - prev.s) };
      };
      const Rat = (f, s) => { for (let i = 1; i < f.length; i++) if (f[i].s >= s) { const p = f[i - 1], q = f[i]; return p.R + (q.R - p.R) * ((s - p.s) / Math.max(1e-6, q.s - p.s)); } return f[f.length - 1].R; };
      const ia = info(fa), ib = info(fb);
      const diff = Math.abs(r.deflection - kr.deflection) / Math.max(r.deflection, kr.deflection);
      if (diff >= 0.08 && ia.first != null && ib.first != null && ia.first < 0.7 * r.force && ib.first < 0.7 * kr.force) {
        const lo = r.deflection < kr.deflection;
        const worse = lo ? fb : fa, sLo = lo ? r.deflection : kr.deflection, worseName = lo ? b : a, betterName = lo ? a : b;
        const held = Rat(worse, sLo), gap = r.force - held;
        out.push("Both start to bend for good well below this load: " + a + " from about " + loadTestDaN(ia.first) + ", " + b + " from about " + loadTestDaN(ib.first) + ". " +
          "Past that, the force rises only slowly as they deflect -- about " + Math.round(ia.slope / 10) + " daN per mm for " + a + " and " + Math.round(ib.slope / 10) + " for " + b + " here -- " +
          "so a small difference in strength makes a big difference in deflection" +
          (gap > 0 ? ": at " + sLo.toFixed(1) + " mm, " + worseName + " holds about " + loadTestDaN(held) + ", " + Math.round((gap / r.force) * 100) + "% less than " + betterName + "." : "."));
      }
    }
    return out;
  }
  function fillLoadTestNotes(run) {
    const notesEl = document.getElementById("loadTestNotes");
    if (notesEl) {
      const a = run && run.assumed;
      const notes = [];
      if (a && (a.primary || a.secondary)) notes.push("Tube sizes not entered in " + partName(2) + " are taken as the FIA minimums (" +
        [a.primary ? "primary 45 × 2.5 mm" : null, a.secondary ? "secondary 38 × 2.5 mm" : null].filter(Boolean).join(", ") + ").");
      if (a && a.unclassified) notes.push("Tubes not classified yet count as primary for the main hoop, front hoop/laterals and backstays, secondary for the rest.");
      if (run && run.result && run.result.boosted && run.result.boosted.length) notes.push("The " + run.result.boosted.join(" and ") + " A-pillar tube" + (run.result.boosted.length > 1 ? "s are" : " is") +
        " gusseted to the car's own A-pillar: counted as tube + car pillar, about 2.5 times as stiff and strong as the tube alone (an estimate: a car's A-pillar is a closed sheet-steel box about as strong as the tube or more).");
      if (run && run.result && run.result.gussets) notes.push(run.result.gussets + " gusseted joint" + (run.result.gussets > 1 ? "s" : "") + " (the gussets in " + partName(2) + "): there, the joint is as strong as the tube, and the tubes beside it twice as stiff and strong along the gusset, so they bend past its end.");
      notes.push("How it works: the tubes as drawn, welded where they meet and fixed at the feet. The plate is pushed in step by step and the force it takes read off, the cage's shape following as it goes: a tube end that reaches its plastic moment bends for good there (a hinge), a hinge that turns too far breaks (sooner at a weld), a tube in compression can buckle. When the cage can't reach the test's force, it's pushed on (to 200 mm) to show how it folds. Tube ductility, weld strength and strain hardening are estimates; the 3D model shows the cage's layout, not its exact dimensions; plates are ideal.");
      notesEl.textContent = notes.join(" ");
    }
  }

  // Ghost bars / Occupants: filled while on, outlined while off.
  function syncViewerToggles() {
    [["cageViewerGhostToggle", state.showGhostBars], ["cageViewerDriverToggle", state.showDriver]].forEach(([id, on]) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.className = "btn small" + (on ? "" : " secondary");
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  // Names whichever weld point a double-click at this position would
  // target, so the several points on one bar can be told apart before
  // clicking -- reuses resolvePart3WeldTarget(), the exact same resolution
  // the click itself uses, so the tooltip is never wrong about what a
  // click would do.
  // Part 1 (Design) hover -- names which design-choice element a bar
  // belongs to, and its current answer, via the SAME CAGE_FILE_OWNER map
  // handleCagePartClick's own CAGE_FILE_OWNER lookup already uses, so hover
  // and click can never point at different elements for the same bar.
  // Handy for the single-diagonal side-matching rules the safety score
  // now checks (main hoop / roof / backstay) -- seeing each bar's own
  // name and current pick right on the model makes it easy to confirm
  // which physical side you're actually looking at before answering. Also
  // names the click-to-cycle behavior itself for anything with a real
  // option list, since a click here now changes the answer, not just jumps.
  function designChoiceHoverLabel(file) {
    const elmId = CAGE_FILE_OWNER[file];
    if (!elmId) return null;
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    const elm = path && path.elements.find((e) => e.id === elmId);
    if (!elm) return null;
    // Gussets are all owned by one shared table element, whose own name
    // ("Gusset design") says nothing about which gusset this is -- name the
    // specific table row instead, plus its current design if picked.
    const tableRowId = elmId === "gusset_design" ? gussetRowForFile(file)
      : elmId === "roof_corner_gussets" ? ROOF_CORNER_GUSSET_FILE_TO_ROW.get(file) : null;
    if (tableRowId) {
      const row = resolveRows(elm).find((r) => r.id === tableRowId);
      if (row) {
        const col = elm.columns[0];
        const v = getAnswer(tableCellId(elm, row, col)).value;
        const opt = (col.options || []).find((o) => o.id === v);
        const valueLabel = opt ? opt.label : v === "yes" ? "Present" : v === "no" ? "Not present" : "";
        // roof_corner_gussets' own row labels are just the position.
        const name = elmId === "roof_corner_gussets" ? "Roof corner gusset - " + row.label.toLowerCase() : row.label;
        return name + (v && valueLabel ? " — " + valueLabel : "");
      }
    }
    const answer = getAnswer(elmId);
    const base = elm.name + (answer.value ? " — " + elementSummary(elm, answer) : "");
    // A picked base structure layout doesn't cycle (see handleCagePartDoubleClick).
    if (elmId === "main_structure_layout" && answer.value) return base + " (change it in its card)";
    return elementValueCycle(path, elmId).length ? base + " (double-click to cycle options)" : base;
  }
  // Picture "Edit rollcage elements" mode's own hover label -- names the
  // element/gusset row a bar belongs to AND, crucially, which specific
  // option the cycle (see elementValueCycle) currently has it set to, since
  // several candidate designs share the same ghost geometry until one is
  // actually picked and the 3D shape alone isn't always enough to tell them
  // apart while stepping through.
  function pictureTagHoverLabel(file) {
    const tag = resolvePictureTagForFile(file);
    if (!tag) return null;
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    const target = path && resolvePictureTagTarget(path, tag.elementId);
    if (!target) return null;
    const selected = state.pictureSelectMode.selected;
    const current = selected.get(tag.elementId);
    if (!current || !current.value) return target.name + " — click to tag (cycles through options)";
    const elm = path.elements.find((e) => e.id === tag.elementId);
    const sillField = elm && elm.extraFields && elm.extraFields.find((f) => f.key === "sill_bar");
    const sillEligible = sillField && extraFieldApplies(sillField, current.value);
    const sillOn = current.extra && current.extra.sill_bar === "yes";
    let label = target.name + " — " + elementSummary(target, { value: current.value });
    if (sillOn) label += " + sill bar (double-click to remove)";
    else if (sillEligible) label += " (double-click to add a sill bar)";
    return label;
  }
  // Tubing hover: names the tube classification row(s) -- or mounting
  // plate size row -- a click on this bar jumps to (same resolution as
  // jumpToTubeRow / footRowForFile), with its current spec.
  function tubingHoverLabel(file) {
    const path = RULES[state.vehicle.org] && RULES[state.vehicle.org].paths[state.pathId];
    if (!path) return null;
    const rowLabel = (elmId, rowId) => {
      const elm = path.elements.find((e) => e.id === elmId);
      const row = elm && resolveRows(elm).find((r) => r.id === rowId);
      return row ? row.label : null;
    };
    const footRow = footRowForFile(file);
    if (footRow) {
      const name = rowLabel("mounting_feet_size", footRow);
      return name ? "Mounting plate -- " + name : null;
    }
    const band = tubeRowSplitBand(file);
    const rowIds = band ? [band.insideRow, band.outsideRow] : [fileTubeRow(file)].filter(Boolean);
    const parts = rowIds.map((rowId) => {
      const name = rowLabel("tubing_bar_classification", rowId);
      if (!name) return null;
      const spec = getAnswer("tubing_bar_classification__" + rowId + "__spec").value;
      return name + (spec === "primary" ? " — Primary" : spec === "secondary" ? " — Secondary" : " — not classified yet");
    }).filter(Boolean);
    return parts.length ? parts.join(" / ") : null;
  }
  // view "compare": the load test's second view (the kept cage).
  function handleCagePartHover(file, frac, clientX, clientY, view) {
    if (view === "compare") {
      if (!loadTestCompareEl) return;
      let tip = loadTestCompareEl.querySelector(".cage-viewer-tooltip");
      if (!tip) { tip = el("div", { class: "cage-viewer-tooltip", hidden: true }); loadTestCompareEl.appendChild(tip); }
      const label = file && loadTestKept ? (loadTestKept.labels || {})[file] || file.replace(/\.stl$/i, "") : null;
      if (!label) { tip.hidden = true; return; }
      const rect = loadTestCompareEl.getBoundingClientRect();
      tip.textContent = label;
      tip.style.left = (clientX - rect.left) + "px";
      tip.style.top = (clientY - rect.top) + "px";
      tip.hidden = false;
      return;
    }
    const tooltip = document.getElementById("cageViewerTooltip");
    if (!tooltip) return;
    let label = null;
    if (file && state.activeTab === LOAD_TEST_PHASE) {
      label = (loadTestRun && loadTestRun.cage && loadTestRun.cage.labels && loadTestRun.cage.labels[file]) || loadTestBarLabel(file);
      const load = label && loadTestTubeLoad(file);
      if (load) label += " -- " + load;
    } else if (file && state.damageSelectMode) {
      label = damagedPartLabel(file) + (state.damageSelectMode.files.has(file) ? " -- damaged (click to unmark)" : " -- click to mark as damaged");
    } else if (file && state.pictureSelectMode) {
      label = pictureTagHoverLabel(file);
    } else if (file && (state.activeTab === WELDS_PHASE || state.activeTab === INSTALLATION_PHASE)) {
      const target = resolvePart3WeldTarget(file, frac);
      label = target ? target.label : null;
    } else if (file && state.activeTab === 1) {
      label = designChoiceHoverLabel(file);
    } else if (file && state.activeTab === 2) {
      label = tubingHoverLabel(file);
    }
    if (!label) { tooltip.hidden = true; return; }
    const container = document.getElementById("cageViewerContainer");
    const rect = container.getBoundingClientRect();
    tooltip.textContent = label;
    tooltip.style.left = (clientX - rect.left) + "px";
    tooltip.style.top = (clientY - rect.top) + "px";
    tooltip.hidden = false;
  }
  // Top-level Part switcher -- lives above the 3D model in the sticky
  // viewer panel (outside #app, so it survives render()'s teardown)
  // instead of inside the scrolling checklist, so it's reachable no matter
  // how far down the page the user has scrolled. A dropdown rather than
  // the radio-group the View switch below uses -- this list can grow (it's
  // already 7 entries) where View is a fixed, small set.
  function syncPartDropdown() {
    const holder = document.getElementById("cageViewerPartDropdown");
    if (!holder) return;
    holder.innerHTML = "";
    if (!state.pathId || !RULES[state.vehicle.org] || !RULES[state.vehicle.org].paths[state.pathId]) return;
    const path = RULES[state.vehicle.org].paths[state.pathId];
    const { usedPhases } = computeUsedPhases(path);
    if (usedPhases.length <= 1) return;
    const select = el("select", {
      class: "part-switch-select",
      onchange: (e) => { state.activeTab = Number(e.target.value); render(); },
    });
    usedPhases.forEach((p) => {
      const opt = el("option", { value: String(p) }, [PHASE_LABELS[p]]);
      if (state.activeTab === p) opt.selected = true;
      select.appendChild(opt);
    });
    holder.appendChild(select);
  }
  // Total safety score as an always-visible badge over the 3D model,
  // top-left (opposite the watermark) -- reads lastSafetyScoreSummary
  // (set by renderSafetyScore, which always runs before this in render())
  // rather than recomputing the score. Clicking it scrolls straight to
  // the full breakdown, the same scroll-and-flash jumpToSection's own
  // design-choice clicks already use, since the Safety score panel
  // itself always trails whichever Part is currently shown.
  function syncSafetyScoreBadge() {
    syncComplianceBadge();
    syncPictureDifferencesBadge();
    const btn = document.getElementById("cageViewerSafetyScore");
    if (!btn) return;
    // Same top-left badge slot, repurposed while tagging a picture's
    // elements -- the safety score is about the checklist's answers, not
    // about a specific photo, so showing it here during picture tagging
    // would be misleading; a plain non-interactive label instead.
    if (state.damageSelectMode) {
      btn.hidden = false;
      const markEntry = state.events.find((x) => x.id === state.damageSelectMode.eventId);
      btn.textContent = markEntry && logKind(markEntry) !== "event" ? LOG_KINDS[logKind(markEntry)].parts + " selection" : "Damaged parts selection";
      btn.className = "cage-viewer-safety-score";
      btn.onclick = null;
      return;
    }
    if (state.pictureSelectMode) {
      btn.hidden = false;
      btn.textContent = "Picture elements selection";
      btn.className = "cage-viewer-safety-score";
      btn.onclick = null;
      return;
    }
    if (!state.pathId || !lastSafetyScoreSummary || !lastSafetyScoreSummary.ratedRows) {
      btn.hidden = true;
      return;
    }
    const totalPoints = lastSafetyScoreSummary.totalPoints;
    btn.hidden = false;
    btn.textContent = "Frog Safety score: " + (totalPoints > 0 ? "+" : "") + totalPoints + (lastSafetyScoreSummary.provisional ? " (Provisional)" : "");
    // Any Part 3 violation turns the badge red, whatever the total.
    const violated = lastSafetyScoreSummary.violations > 0;
    btn.className = "cage-viewer-safety-score " + (violated || totalPoints < 0 ? "tier-red" : totalPoints > 0 ? "tier-green" : "tier-orange") + (sidePartShown === SAFETY_PHASE ? " badge-current" : "");
    btn.title = violated ? VIOLATION_WARNING : "";
    btn.onclick = () => {
      if (showPartFromBadge(SAFETY_PHASE)) return;
      if (CFG.safetyScorePart) {
        state.activeTab = SAFETY_PHASE;
        render();
      } else if (!state.safetyScoreExpanded) {
        state.safetyScoreExpanded = true;
        render();
      }
      const target = document.getElementById("safety-score-panel");
      if (!target) return;
      scrollBelowViewer(target);
      flashCard(target);
    };
  }
  // "Update from pictures" on the model while the pictures part's "Differences between
  // pictures and current design" lists anything (counted as it renders) --
  // a shortcut to that list, gone once every difference is resolved.
  let pictureDifferenceCount = 0;
  function syncPictureDifferencesBadge() {
    const btn = document.getElementById("cageViewerPictureDifferences");
    if (!btn) return;
    btn.hidden = !pictureDifferenceCount || !!state.pictureSelectMode || !!state.damageSelectMode;
    if (btn.hidden) return;
    btn.textContent = "Update from pictures (" + pictureDifferenceCount + ")";
    btn.title = pictureDifferenceCount + " difference(s) between the pictures and the current design -- review them";
    btn.onclick = () => {
      const target = document.getElementById("pictures-compare");
      if (!target) return;
      scrollBelowViewer(target);
      flashCard(target);
    };
  }
  // Part 7 at a glance, beside the Frog Safety score: the sanctioning body's
  // verdict and the share of its required items met (complianceSummary,
  // taken in render()). Clicking it shows Part 7.
  let lastComplianceSummary = null;
  function syncComplianceBadge() {
    const btn = document.getElementById("cageViewerCompliance");
    if (!btn) return;
    const c = lastComplianceSummary;
    if (!state.pathId || !c || state.pictureSelectMode || state.damageSelectMode) { btn.hidden = true; return; }
    const rules = RULES[state.vehicle.org];
    const name = rules && !rules.agnostic ? rules.org : "";
    btn.hidden = false;
    btn.textContent = c.kind === "rules" ? name + " compliance: " + c.results.scorePct + "%"
      : c.nothingChecked ? "Compliance: nothing to check"
      : c.kind === "passtech" ? (name ? name + " compliance: " : "Compliance: ") + c.summary.replace(/ checked items met$/, "")
      : c.kind === "none" ? "No sanctioning body"
      : name + " compliance";
    btn.title = c.verdict.label + (c.kind === "none" ? "" : " -- " + c.summary);
    const tier = { pass: "tier-green", warn: "tier-orange", fail: "tier-red" }[c.verdict.level] || "";
    btn.className = "cage-viewer-safety-score " + tier + (sidePartShown === LOGBOOK_PHASE ? " badge-current" : "");
    btn.onclick = () => {
      if (showPartFromBadge(LOGBOOK_PHASE)) return;
      state.activeTab = LOGBOOK_PHASE;
      state.resultsExpanded = true;
      render();
      window.scrollTo({ top: 0 });
    };
  }
  // Swaps the sticky viewer header between its normal buttons and the
  // "Selecting parts..." banner while a picture's "Edit rollcage elements"
  // mode is active, and suppresses every other way to navigate the viewer
  // (Part dropdown, View switch) so the 3D model and Done/Cancel are the
  // only interactive things left -- same idea as syncSafetyScoreBadge, a
  // plain DOM toggle since this header lives outside #app and survives
  // render()'s teardown. Also shows the picture being tagged above the
  // model, loaded from the same pictureImageCache the picture card itself
  // reads from.
  function syncPictureModeUi() {
    const buttons = document.getElementById("cageViewerHeaderButtons");
    const banner = document.getElementById("cageViewerPictureModeBanner");
    const header = document.getElementById("cageViewerHeader");
    const partDropdown = document.getElementById("cageViewerPartDropdown");
    const part3Controls = document.getElementById("cageViewerPart3Controls");
    const thumb = document.getElementById("cageViewerPictureModeThumb");
    if (!buttons || !banner) return;
    const mode = state.pictureSelectMode;
    const active = !!mode || !!state.damageSelectMode;
    buttons.hidden = active;
    banner.hidden = !active;
    document.body.classList.toggle("picture-selecting", active);
    if (header) header.hidden = !active;
    const bannerText = banner.querySelector("span");
    if (bannerText) {
      const markEntry = state.damageSelectMode && state.events.find((x) => x.id === state.damageSelectMode.eventId);
      bannerText.textContent = state.damageSelectMode
        ? (markEntry && logKind(markEntry) !== "event"
          ? "Marking the " + LOG_KINDS[logKind(markEntry)].parts.toLowerCase() + " -- click each bar, gusset or foot."
          : "Marking damaged parts -- click each damaged bar, gusset or foot.")
        : "Selecting parts for this picture — click a bar to tag it (or cycle its design options).";
    }
    if (partDropdown) partDropdown.hidden = active;
    if (part3Controls) part3Controls.hidden = active;
    if (thumb) {
      const cached = mode && pictureImageCache[mode.pictureId]; // (no picture while marking damage)
      if (cached && cached.photo) {
        thumb.src = cached.photo;
        thumb.hidden = false;
      } else {
        thumb.hidden = true;
      }
    }
    // The first rollcage picture (a sorted one, else any), bottom right of
    // the model -- click to view it full screen without going back to Part 1.
    // Hidden while tagging a picture or marking damage (their own UI is up).
    const first = document.getElementById("cageViewerFirstPicture");
    if (first) {
      const pic = state.pictures.find((p) => p.category !== UNSORTED_PICTURES) || state.pictures[0];
      if (pic) loadPictureImage(pic.id);
      const photo = pic && (pictureImageCache[pic.id] || {}).photo;
      first.hidden = active || !photo;
      if (photo) {
        const img = first.querySelector("img");
        if (img.getAttribute("src") !== photo) img.setAttribute("src", photo);
        first.onclick = () => openPictureGallery(pic.id);
      }
    }
  }
  // Captures a screenshot of the current 3D-model selection highlight (see
  // computeCageColors' pictureSelectMode overlay) and saves it alongside
  // the picture's newly tagged elements. The canvas is reached via the DOM
  // rather than a CageView export -- cage_view.js creates its renderer with
  // preserveDrawingBuffer:true specifically so toDataURL() works here.
  function finishPictureSelectMode() {
    const mode = state.pictureSelectMode;
    if (!mode) return;
    // Just the tagged parts -- no ghost bars, no occupants -- at the angle
    // the model was turned to (a picture with no tags gets no snapshot).
    const screenshot = mode.selected.size && window.CageView && window.CageView.snapshot
      ? window.CageView.snapshot(640, { keepAngle: true }) : null;
    // The angle too, so the snapshot can be redrawn the same way once the
    // model's look changes (see refreshPartsShots).
    const angle = screenshot && window.CageView.getAngle ? window.CageView.getAngle() : null;
    const pic = state.pictures.find((p) => p.id === mode.pictureId);
    state.pictureSelectMode = null;
    if (pic) {
      // An AI tag left untouched keeps its AI confidence -- only a tag
      // the user actually changed (or added) becomes a manual one.
      pic.elements = [...mode.selected.entries()].map(([elementId, tag]) => {
        const extra = tag.extra && Object.keys(tag.extra).length ? tag.extra : undefined;
        return { elementId, value: tag.value, extra, confidence: pictureTagConfidence(pic, elementId, tag) };
      });
      pic.hasScreenshot = !!screenshot;
      if (angle) pic.view = { theta: +angle.theta.toFixed(4), phi: +angle.phi.toFixed(4), roll: +angle.roll.toFixed(4) };
      else delete pic.view;
      markDirty();
      if (screenshot) {
        patchPictureRecord(pic.id, { screenshot, shotRev: MODEL_LOOK_REV }).then(() => {
          pictureImageCache[pic.id] = Object.assign({}, pictureImageCache[pic.id], { screenshot, shotRev: MODEL_LOOK_REV });
          render();
        });
      }
    }
    render();
  }
  function cancelPictureSelectMode() {
    state.pictureSelectMode = null;
    render();
  }
  // The 3D model's drawn gussets (cage_view.js setGussets): which door bar
  // each side's 253-15 meets -- the 2-piece bar splits there and its
  // gussets sit there -- and each gusset's length as entered in Part 4.
  function doorGussetVariant(side) {
    const v = getAnswer("door_bars_" + side).value;
    if (v === "253-10" || v === "253-8" || v === "nascar") return "upper";
    if (isDoor9Bent(v)) return door9Bends(v) === "2" ? "bent2" : "bent1";
    return "x";
  }
  // A gusset length cell as the model takes it: relative to the row's D
  // once Part 3's tube sizes give it ({ ratio }), else as entered ({ mm }).
  function gussetModelSize(elementId, rowId, colKey) {
    const v = getAnswer(elementId + "__" + rowId + "__" + colKey).value;
    if (!v || v.value === "" || v.value == null) return undefined;
    const mm = toMM({ val: v.value, unit: v.unit || "mm" });
    if (mm === null || mm <= 0) return undefined;
    const d = gussetRowDiameterMM(rowId);
    return d ? { ratio: mm / d } : { mm };
  }
  function gussetShapes() {
    const sizes = {}, designs = {};
    const path = currentPathElement("gusset_design") && RULES[state.vehicle.org].paths[state.pathId];
    const designRows = path ? gussetDesignRows(path) : null;
    activeGussetLocations().forEach(({ row, file }) => {
      const design = designRows ? gussetDesign(designRows, row) : null;
      if (design) designs[file] = design;
      if (row.indexOf("door_bend_") === 0) {
        sizes[file] = { lb: gussetModelSize("door_9_bend_gusset", row, "lb"), lb2: gussetModelSize("door_9_bend_gusset", row, "lb2"), lc: gussetModelSize("door_9_bend_gusset", row, "lc") };
        return;
      }
      if (row.indexOf("a_pillar_side_") === 0) {
        const lb = gussetModelSize("a_pillar_side_gusset", row, "lb");
        if (lb) sizes[file] = lb.ratio ? { ratio: lb.ratio / 2 } : { mm: lb.mm / 2 };
        return;
      }
      const size = gussetModelSize("gusset_dimensions", row, "length");
      if (size) sizes[file] = size;
    });
    // Roof corner gussets: a taco, or a single plate (cage_view.js thins the CAD part).
    ROOF_CORNER_GUSSET_LOCATIONS.forEach(({ row, file }) => { designs[file] = roofCornerDesign(row); });
    // 253-31 gussets: their build, and each leg as entered.
    gussets31().forEach(({ file, row, build }) => {
      designs[file] = build;
      const a = gussetModelSize("reinforcement_31_gussets", row, "leg_a"), b = gussetModelSize("reinforcement_31_gussets", row, "leg_b");
      if (a || b) sizes[file] = { a, b };
    });
    return { doorVariant: { left: doorGussetVariant("left"), right: doorGussetVariant("right") }, sizes, designs };
  }
  // A gusset's color in Part 4: red when any of its dimensions fails, green
  // once its lengths are all entered and within limits -- judged against D,
  // so not before Part 3's tube sizes give it (else ghost).
  function gussetSizeColor(row, elementId) {
    const elm = currentPathElement(elementId || (row.indexOf("door_bend_") === 0 ? "door_9_bend_gusset" : row.indexOf("a_pillar_side_") === 0 ? "a_pillar_side_gusset" : "gusset_dimensions"));
    const r = elm && resolveRows(elm).find((x) => x.id === row);
    if (!r) return null;
    const status = (col) => tableCellStatusByRules(col, getAnswer(tableCellId(elm, r, col)), r, elm);
    if (elm.columns.some((col) => status(col) === "fail")) return CAGE_COLOR.statusFail;
    // (A 253-31 gusset's legs aren't judged against D.)
    if (!elementId && gussetRowDiameterMM(row) === null) return null;
    return elm.columns.filter((col) => col.type === "length").every((col) => status(col) === "pass") ? CAGE_COLOR.statusPass : null;
  }
  // An X's half bars (1 continuous tube + 2 half bars: 253-7, 253-21,
  // 253-12, 253-9, 253-19), each drawn in its own color, as in the option
  // pictures, ending flush inside the continuous tube -- while both tubes show
  // their design color (not Part 3's weld statuses, a picture's tags...).
  // { halfBarFile: { cross: continuousFile, halfGap: "flush" } } for CageView.setGaps.
  const X_HALF_COLORS = ["#ffffff", "#22c55e"];
  function xHalfBarGaps(colors) {
    const map = {};
    // Part 3 (tube specifications): every X's half bars stop short of its
    // continuous bar, a clear gap, so each tube reads as its own piece.
    const tubing = state.activeTab === 2 && !state.pictureSelectMode && !state.damageSelectMode && !state.damageViewEventId;
    const add = (cut, cross, color) => {
      if (tubing) { if (colors[cut] && colors[cut] !== "hidden" && colors[cross] && colors[cross] !== "hidden") map[cut] = { cross, halfGap: "clear", plain: true }; return; }
      if (colors[cut] === color && colors[cross] === color) map[cut] = { cross, halfGap: "flush" };
    };
    const main = getAnswer("main_hoop_diagonals").value;
    if (main === "253-7-1" || main === "253-7-2") {
      const c = continuousMainDiagFile();
      add(MAIN_DIAG_FILES.find((f) => f !== c), c, CAGE_COLOR.mainDiag);
    }
    const back = getAnswer("backstay_diagonals").value;
    if (back === "253-21-1" || back === "253-21-2") add(otherBackstayDiagFile(), continuousBackstayDiagFile(), CAGE_COLOR.backstayDiag);
    const roof = getAnswer("roof_bars").value;
    if (roof === "253-12-1") add("Roof bar 2.stl", "Roof bar 1.stl", CAGE_COLOR.roofBar);
    if (roof === "253-12-2") add("Roof bar 1.stl", "Roof bar 2.stl", CAGE_COLOR.roofBar);
    ["left", "right"].forEach((side) => {
      if (isDoor9Intersection(getAnswer("door_bars_" + side).value)) add(otherDoorTubeFile(side), continuousDoorTubeFile(side), CAGE_COLOR.doorBar);
    });
    if (dashBarParts(getAnswer("dash_bar_present").value).x) add(otherTransverseFile(), continuousTransverseFile(), CAGE_COLOR.transverseBars);
    const x19 = getAnswer("rear_lower_x_present").value;
    if (x19 === "253-19-1") add("253-19 right.stl", "253-19 left.stl", CAGE_COLOR.rearLowerX);
    if (x19 === "253-19-2") add("253-19 left.stl", "253-19 right.stl", CAGE_COLOR.rearLowerX);
    return map;
  }
  // 253-9's bend bars with their bends where Part 4's "253-9 bend positions"
  // puts them (cm, for CageView.setDoorBends): each bar by its own row, the
  // side's bend gusset following its upper bar. Empty when nothing's entered.
  function door9W(side) {
    const v = getAnswer("door_9_w__" + side + "__w").value;
    return v && v.value !== "" && v.value != null ? toMM({ val: v.value, unit: v.unit || "mm" }) : null;
  }
  function door9BendMM(side, which, col) {
    const v = getAnswer("door_9_2bar_dims__" + side + "_" + which + "__" + col).value;
    return v && v.value !== "" && v.value != null ? toMM({ val: v.value, unit: v.unit || "mm" }) : null;
  }
  // A side's outward bend (degrees, from Part 4's "253-9 outward bend"), or null.
  function door9OutDeg(side, stretch) {
    const v = getAnswer("door_9_outward__" + side + "_" + stretch + "__angle").value;
    const n = parseFloat(v && typeof v === "object" ? v.value : v);
    return isFinite(n) && n > 0 ? Math.min(45, n) : null;
  }
  function doorBendShifts() {
    const out = {};
    ["left", "right"].forEach((side) => {
      const doorVal = getAnswer("door_bars_" + side).value;
      // The X bent outward at its crossing: both its bars (the half bars are
      // drawn as one, cut at the crossing).
      if (isDoor9Intersection(doorVal)) {
        const deg = door9OutDeg(side, "front");
        const cap = side === "left" ? "Left" : "Right";
        const pair = [cap + " door bar 1-  253-9.stl", cap + " door bar 2-  253-9.stl"];
        if (deg != null) pair.forEach((f) => { out[f] = { xPair: pair, xOutDeg: deg }; });
        return;
      }
      if (!isDoor9Bent(doorVal)) return;
      const bends = door9Bends(doorVal) === "2" ? 2 : 1;
      const [upper, lower] = door9BentFiles(side);
      [["upper", upper], ["lower", lower]].forEach(([which, file]) => {
        const front = door9BendMM(side, which, "front"), rear = door9BendMM(side, which, "rear");
        // (bent outward at the bends: the front stretch's angle, and with 2 bends the rear one's)
        const outF = door9OutDeg(side, "front"), outR = bends === 2 ? door9OutDeg(side, "rear") : null;
        if (front == null && rear == null && outF == null && outR == null) return;
        // As a share of W when it's entered (the model's car isn't this
        // one's size), else as entered (cm).
        const w = door9W(side);
        out[file] = Object.assign(w ? { frontFrac: front == null ? null : front / w, rearFrac: rear == null ? null : rear / w, bends }
          : { front: front == null ? null : front / 10, rear: rear == null ? null : rear / 10, bends }, { outFrontDeg: outF, outRearDeg: outR });
        if (which === "upper") {
          GUSSET_LOCATIONS.filter((l) => l.row === "door_bend_" + side).forEach((l) => { out[l.file] = Object.assign({ from: upper }, out[file]); });
        }
      });
    });
    return out;
  }
  // A 253-9 bend bar's color in Part 4: red when one of its bend positions
  // fails, its bends aren't where the other bar's are, or the 2 bars are
  // more than D apart; green once all of that is entered and passes; ghost
  // until then.
  function door9BendColor(side, which) {
    const front = door9BendMM(side, which, "front"), rear = door9BendMM(side, which, "rear");
    if ((front != null && front < 300) || (rear != null && rear < 200)) return CAGE_COLOR.statusFail;
    // The 2 bars bending at different places, or too far apart.
    const other = which === "upper" ? "lower" : "upper";
    const differs = (col) => {
      const a = door9BendMM(side, which, col), b = door9BendMM(side, other, col);
      return a != null && b != null && Math.abs(a - b) > 10;
    };
    if (differs("front") || differs("rear")) return CAGE_COLOR.statusFail;
    const gap = getAnswer("door_9_w__" + side + "__gap").value;
    if (gap === "over") return CAGE_COLOR.statusFail;
    return front != null && rear != null && gap === "under" ? CAGE_COLOR.statusPass : null;
  }
  // Draws the open rollcage on the 3D model: colors, visible parts, and the
  // entered angles and junction distances.
  function applyCageModel() {
    if (window.CageView.setHaloPillars) window.CageView.setHaloPillars(haloPillarPositions());
    const colors = computeCageColors();
    // (no ghost bars in Part 9: only the cage as tested)
    window.CageView.applyState(colors, state.activeTab === LOAD_TEST_PHASE ? false : (state.activeTab === WELDS_PHASE || state.activeTab === INSTALLATION_PHASE || state.pictureSelectMode || state.damageSelectMode || state.damageViewEventId) ? true : state.showGhostBars);
    if (window.CageView.setGaps) window.CageView.setGaps(xHalfBarGaps(colors), 5, X_HALF_COLORS);
    if (window.CageView.setHoles) window.CageView.setHoles(tacoGussetFiles());
    // The drawn gussets' junctions and sizes, then the main hoop / backstays
    // tilted to the entered angles (the deformation works on each part's
    // final shape).
    if (window.CageView.setGussets) window.CageView.setGussets(gussetShapes());
    if (window.CageView.setMainHoopLean) window.CageView.setMainHoopLean(parseFloat(getAnswer("main_hoop_lean_angle").value), mainHoopTwistDeg());
    if (window.CageView.setBackstayAngle) window.CageView.setBackstayAngle(parseFloat(getAnswer("backstay_angle").value));
    if (window.CageView.setFrontRollbarAngle) window.CageView.setFrontRollbarAngle(parseFloat((getAnswer("front_rollbar_angle").value || {}).angle), parseFloat((getAnswer("front_rollbar_angle").value || {}).upper_angle));
    if (window.CageView.setJunctionOffsets) window.CageView.setJunctionOffsets(junctionOffsets());
    if (window.CageView.setDoorBends) window.CageView.setDoorBends(doorBendShifts());
    // The gusset location pictures follow the model's shape: drawn again
    // once it changes (the parts showing, the gussets, angles, junctions).
    const shotsKey = JSON.stringify([Object.keys(colors).filter((f) => colors[f] !== "hidden").sort(), state.showGhostBars, gussetShapes(),
      getAnswer("main_hoop_lean_angle").value, getAnswer("backstay_angle").value, getAnswer("front_rollbar_angle").value, junctionOffsets(), haloPillarPositions(), doorBendShifts()]);
    if (shotsKey !== gussetShotsKey) {
      gussetShotsKey = shotsKey;
      gussetShotCache.clear();
      document.querySelectorAll(".gusset-loc-shots").forEach((e) => e.setAttribute("data-pending", "1"));
      scheduleGussetShots();
    }
  }
  // Gusset tables: each location's 2 small pictures of the 3D model
  // (the area around the gusset, circled, and a close-up -- see
  // CageView.focusShots), drawn one at a time after a render, cached by
  // gusset part until the model's shape changes.
  // The gusset tables showing them: design (Part 2), dimensions (Part 4),
  // welds (Part 5).
  const GUSSET_SHOT_TABLES = new Set(["gusset_design", "gusset_dimensions", "door_9_bend_gusset", "a_pillar_side_gusset", "gusset_welds"]);
  // Part 4's bar junction distances: the bar end each row measures and the
  // bars it's measured from, for its picture ({ file, end, refs } -- see
  // CageView.focusShots), or null.
  function junctionRowPoint(elementId, rowId) {
    const side = /left$/.test(rowId) ? "left" : /right$/.test(rowId) ? "right" : null;
    const cap = side === "left" ? "Left" : "Right";
    const backstay = (s) => (s === "left" ? "Left" : "Right") + " backstay.stl";
    // (a halo cage has its halo in place of the transverse member and laterals)
    const halo = getAnswer("main_structure_layout").value === "halo";
    const pt = (file, end, refs, view) => ({ file, end, refs: halo && side ? refs.map((f) => (f === "Transverse member.stl" ? "Halo " + side + ".stl" : f)) : refs, view });
    if (elementId === "backstay_distance_upper_laterals") {
      const s = rowId === "left" ? "left" : "right";
      return pt(backstay(s), "top", [halo ? "Halo " + s + ".stl" : "Front " + s + " lateral.stl"]);
    }
    if (elementId === "halo_pillar_distances") return pt("Halo pillar " + rowId + ".stl", "top", ["Halo " + rowId + ".stl"]);
    // 253-7's top ends seen from behind (its plane, the main rollbar's,
    // facing the camera), a little from their side and above.
    if (elementId === "main_diagonal_distances") {
      return { foot_left: pt(MAIN_DIAG_TOP_RIGHT_FILE, "bottom", ["Foot main rollbar left.stl"]), backstay_right: pt(MAIN_DIAG_TOP_RIGHT_FILE, "top", [backstay("right")], [1, 0.35, 0.45]),
        backstay_left: pt(MAIN_DIAG_TOP_LEFT_FILE, "top", [backstay("left")], [1, -0.35, 0.45]), foot_right: pt(MAIN_DIAG_TOP_LEFT_FILE, "bottom", ["Foot main rollbar right.stl"]) }[rowId] || null;
    }
    if (elementId === ROOF_4_1_DIST_ID) {
      return { front_roof_left: pt("Roof bar 1.stl", "front", ["Transverse member.stl"]), rear_roof_right: pt("Roof bar 1.stl", "rear", [backstay("right")]),
        rear_roof_left: pt("Roof bar 2.stl", "rear", [backstay("left")]), front_roof_right: pt("Roof bar 2.stl", "front", ["Transverse member.stl"]) }[rowId] || null;
    }
    if (elementId === "rear_diag_4_1_distances") {
      return { top_rear_diag_left: pt("Rear diagonal 1.stl", "top", [backstay("left")]), bottom_rear_diag_right: pt("Rear diagonal 1.stl", "bottom", [backstay("right")]),
        bottom_rear_diag_left: pt("Rear diagonal 2.stl", "bottom", [backstay("left")]), top_rear_diag_right: pt("Rear diagonal 2.stl", "top", [backstay("right")]) }[rowId] || null;
    }
    if (elementId === ROOF_4_2_DIST_ID) {
      const has22 = getAnswer("backstay_diagonals").value === "253-22";
      const roof14 = (s) => "Roof bar 253-14 " + s + ".stl", diag22 = (s) => "Rear diagonal 253-22 " + s + ".stl";
      if (rowId === "roof_peak") return pt(roof14("left"), "rear", [roof14("right")]);
      if (rowId === "rear_diag_peak") return pt(diag22("left"), "top", [diag22("right")]);
      if (!side) return null;
      if (/^front_roof_/.test(rowId)) return pt(roof14(side), "front", ["Transverse member.stl"]);
      if (/^top_rear_/.test(rowId)) return has22 ? pt(diag22(side), "top", [roof14(side)]) : pt(roof14(side), "rear", ["Main rollbar.stl"]);
      if (/^bottom_rear_/.test(rowId)) return pt(diag22(side), "bottom", [backstay(side)]);
      return null;
    }
    if (elementId === WINDSHIELD_DIST_ID && side) {
      const two = aPillarSideDesign(getAnswer("a_pillar_reinforcement").value, side) === "two_bars";
      if (/^top_/.test(rowId)) return pt(two ? "253-15 " + side + " upper.stl" : "253-15 " + cap + ".stl", "top", ["Transverse member.stl"]);
      if (/^bottom_/.test(rowId)) return pt(two ? "253-15 " + side + " lower.stl" : "253-15 " + cap + ".stl", "bottom", ["Foot front " + side + ".stl"]);
    }
    return null;
  }
  // Part 5's welds: the point of a weld table's row, for its picture (see
  // CageView.focusShots: the bar welded green, what it's welded to red).
  // The main structure's welds by their bar and end; the door bars' by
  // their row's name (front / rear, top / bottom, the crossing); every
  // other bar's by its weld rows' order along it (part3RowTargetsForFile).
  const DOOR_WELD_TABLES = new Set(["door_9_intersection_welds", "door_9_2bar_welds", "door_10_welds", "door_11_welds", "door_8_welds"]);
  function weldRowPoint(elementId, rowId) {
    const sideOf = (id) => (/left$/.test(id) ? "left" : /right$/.test(id) ? "right" : null);
    const capOf = (side) => (side === "left" ? "Left" : "Right");
    if (elementId === "mounting_feet_tube_welds") {
      return {
        front_left: { file: "Front left lateral.stl", end: "bottom" }, front_right: { file: "Front right lateral.stl", end: "bottom" },
        main_hoop_left: { file: "Main rollbar.stl", end: [0, -0.3, -1] }, main_hoop_right: { file: "Main rollbar.stl", end: [0, 0.3, -1] },
        backstay_left: { file: "Left backstay.stl", end: "bottom" }, backstay_right: { file: "Right backstay.stl", end: "bottom" },
      }[rowId] || null;
    }
    if (elementId === "lateral_main_hoop_welds") return { file: "Front " + sideOf(rowId) + " lateral.stl", end: "rear" };
    if (elementId === "backstay_main_hoop_welds") return { file: capOf(sideOf(rowId)) + " backstay.stl", end: "top" };
    if (elementId === "transverse_member_welds") return { file: "Transverse member.stl", end: rowId === "left" ? "left" : "right" };
    if (elementId === "mounting_feet_table") {
      const loc = FOOT_LOCATIONS.find((l) => l.row === rowId);
      const files = loc ? [loc.plateFile, footCubeFile(rowId), doublePlaneFile(rowId), rockerBaseFile(rowId), rockerFoldFile(rowId)] : null;
      // Every plate of the foot green (a multiplane foot's too).
      return loc ? { files, end: "bottom", same: files } : null;
    }
    if (DOOR_WELD_TABLES.has(elementId)) {
      const side = sideOf(rowId);
      if (!side) return null;
      const doorVal = getAnswer("door_bars_" + side).value;
      const name = rowId.slice(0, -side.length - 1);
      // The X's crossing: the cut tube's front or rear half bar welded to
      // the continuous tube.
      if (isDoor9Intersection(doorVal) && /^center/.test(name)) return { file: otherDoorTubeFile(side), crossWith: continuousDoorTubeFile(side), half: /rear/.test(name) ? [1, 0, 0] : [-1, 0, 0] };
      let files = doorSideFiles(side, doorVal);
      if (doorVal === "253-11") files = files.concat(["Sill bar " + capOf(side) + ".stl"]);
      if (doorVal === "253-10" && name === "center") return { files: ["Door bar 253-10 front " + side + ".stl", "Door bar 253-10 rear " + side + ".stl"], end: "bottom" };
      const end = { front_top: [-1, 0, 1], front_bottom: [-1, 0, -1], front_lower: [-1, 0, -1], top_rear: [1, 0, 1], rear_top: [1, 0, 1], bottom_rear: [1, 0, -1], rear_lower: [1, 0, -1], front: "front", rear: "rear" }[name];
      return end ? { files, end } : null;
    }
    // 253-15: by name (its rows run bottom to top, not along the bar's
    // longest extent), welded to the door bar it meets in between.
    if (elementId === WINDSHIELD_WELD_ID) {
      const side = sideOf(rowId);
      if (!side) return null;
      const name = rowId.slice(0, -side.length - 1);
      const two = aPillarSideDesign(getAnswer("a_pillar_reinforcement").value, side) === "two_bars";
      const one = "253-15 " + capOf(side) + ".stl", upper = "253-15 " + side + " upper.stl", lower = "253-15 " + side + " lower.stl";
      const doorFiles = doorSideFiles(side, getAnswer("door_bars_" + side).value);
      if (name === "top") return { file: two ? upper : one, end: "top" };
      if (name === "bottom") return { file: two ? lower : one, end: "bottom" };
      // A 2-piece 253-15: the half bar's end at the door bar, welded to it.
      if (two) return name === "center_top" ? { file: upper, end: "bottom", nearestOf: doorFiles } : name === "center_lower" ? { file: lower, end: "top", nearestOf: doorFiles } : null;
      return name === "center_top" ? { file: one, k: 2, n: 4, crossAmong: doorFiles, whole: true } : name === "center_lower" ? { file: one, k: 1, n: 4, crossAmong: doorFiles, whole: true } : null;
    }
    const hit = weldRowIndex().get(elementId + "|" + rowId);
    return hit || null;
  }
  // Every other weld row's bar and order along it.
  function weldRowIndex() {
    const out = new Map();
    const targets = part3CandidateFiles().map((file) => ({ file, t: part3RowTargetsForFile(file) }))
      .filter(({ t }) => t && t.weldElementId && !DOOR_WELD_TABLES.has(t.weldElementId));
    targets.forEach(({ file, t }) => {
      // A crossing weld is with another bar of the same table.
      const crossAmong = targets.filter((o) => o.file !== file && o.t.weldElementId === t.weldElementId).map((o) => o.file);
      t.rowIds.forEach((r, k) => {
        const key = t.weldElementId + "|" + r;
        if (!out.has(key)) out.set(key, { file, k, n: t.rowIds.length, crossAmong });
      });
    });
    return out;
  }
  const JUNCTION_SHOT_TABLES = new Set(["backstay_distance_upper_laterals", "main_diagonal_distances", "roof_4_1_distances", "rear_diag_4_1_distances", "roof_4_2_distances", "windshield_distances", "halo_pillar_distances"]);
  // The structure shown as ghost bars around a gusset: 253-3 and its feet.
  const GUSSET_SHOT_BASE = ["Main rollbar.stl", "Front left lateral.stl", "Front right lateral.stl", "Transverse member.stl", "Left backstay.stl", "Right backstay.stl",
    "Foot front left.stl", "Foot front right.stl", "Foot main rollbar left.stl", "Foot main rollbar right.stl", "Foot rear left.stl", "Foot rear right.stl"];
  let gussetShotsKey = null;
  const gussetShotCache = new Map();
  const gussetShotTargets = new Map();
  let gussetShotTimer = null;
  // A table row's 2 pictures: a gusset's (by its row), or a junction's
  // (by its table and row).
  function rowLocationShots(elementId, rowId, elm) {
    if (GUSSET_SHOT_TABLES.has(elementId)) {
      const loc = activeGussetLocations().find((l) => l.row === rowId);
      return loc ? locationShots(loc.file, loc.file) : null;
    }
    if (elm && elm.category === "Welds" && elm.evaluationType === "table") {
      const pt = weldRowPoint(elementId, rowId);
      return pt ? locationShots("weld:" + JSON.stringify(pt), pt) : null;
    }
    if (elementId === "tubing_bar_classification") {
      const t = tubeRowTarget(rowId);
      return t ? locationShots("tube:" + JSON.stringify(t), t) : null;
    }
    if (JUNCTION_SHOT_TABLES.has(elementId)) {
      const pt = junctionRowPoint(elementId, rowId);
      // Keyed by the bars measured from too: the same bar end can be
      // measured from different bars (253-22's top: from 253-14, from the
      // other 253-22).
      return pt ? locationShots([pt.file, pt.end].concat(pt.refs || []).join("|"), pt) : null;
    }
    return null;
  }
  // The design's colors (Part 2's), worked out once per render -- forgotten
  // as soon as this task ends.
  let designColorsMemo = null;
  function designColorsNow() {
    if (designColorsMemo) return designColorsMemo;
    const tab = state.activeTab;
    state.activeTab = 1;
    try { designColorsMemo = computeCageColors(); } finally { state.activeTab = tab; }
    setTimeout(() => { designColorsMemo = null; }, 0);
    return designColorsMemo;
  }
  // A tube specification row's bar(s) on the model: { tube: files } -- or,
  // for a half of a cut bar with a row of its own (tubeRowSplitBand), that
  // half: { tube: [file], half: { cross, axis, sign } }. Null for none.
  function tubeRowTarget(rowId) {
    const colors = designColorsNow();
    const files = [];
    let half = null;
    Object.keys(colors).forEach((file) => {
      if (!colors[file] || colors[file] === "hidden") return;
      const band = tubeRowSplitBand(file);
      if (band) {
        if (band.insideRow !== rowId && band.outsideRow !== rowId) return;
        const cross = /^Roof bar/.test(file) ? "Roof bar 1.stl"
          : continuousDoorTubeFile(band.insideRow.indexOf("_left_") !== -1 ? "left" : "right");
        half = { tube: [file], half: { cross, axis: band.axis, sign: band.insideRow === rowId ? 1 : -1 } };
        return;
      }
      if (fileTubeRow(file) === rowId) files.push(file);
    });
    if (half) return half;
    return files.length ? { tube: files.sort() } : null;
  }
  function locationShots(key, target) {
    if (!window.CageView || !window.CageView.focusShots) return null;
    const box = el("div", { class: "gusset-loc-shots", "data-gusset-file": key });
    gussetShotTargets.set(key, target);
    const shots = gussetShotCache.get(key);
    if (shots) fillGussetShots(box, shots);
    else {
      box.setAttribute("data-pending", "1");
      box.appendChild(el("span", { class: "gusset-loc-shot" }));
      if (typeof target === "string") box.appendChild(el("span", { class: "gusset-loc-shot" }));
      scheduleGussetShots();
    }
    return box;
  }
  // A location's pictures (CageView.focusShots), the bars in their design
  // colors (Part 2's) whichever part is open: { overview, zoom }, or null
  // before the model has loaded.
  function locationShotsAt(target, width, height) {
    const tab = state.activeTab;
    state.activeTab = 1;
    let colors;
    try { colors = computeCageColors(); } finally { state.activeTab = tab; }
    return window.CageView.focusShots(target, { width, height, base: getAnswer("main_structure_layout").value === "halo" ? GUSSET_SHOT_BASE.filter((f) => !/lateral|^Transverse/.test(f)).concat(HALO_FILES) : GUSSET_SHOT_BASE, colors, color: CAGE_COLOR.gussetSinglePlate });
  }
  // A click on a small location picture: the same pictures drawn big, in
  // the picture viewer (the one clicked first).
  function openLocationShots(key, which, label) {
    const shots = locationShotsAt(gussetShotTargets.get(key) || key, 480, 360);
    if (!shots) return;
    const gallery = shots.overview
      ? [{ image: shots.overview, caption: label + " -- where it is in the rollcage" }, { image: shots.zoom, caption: label + " -- close-up" }]
      : shots.tube ? [{ image: shots.zoom, caption: label + " -- green: this tube" }]
      : [{ image: shots.zoom, caption: label + " -- green: the bar to measure or weld; red: the bar it's measured from or welded to" }];
    state.mediaViewer = { zoomed: false, gallery, index: Math.min(which, gallery.length - 1) };
    render();
  }
  function fillGussetShots(box, shots) {
    box.removeAttribute("data-pending");
    const key = box.getAttribute("data-gusset-file");
    const label = box.getAttribute("data-label") || "";
    const img = (src, which, alt, title) => el("img", { class: "gusset-loc-shot", src, alt, title: title + " (click to enlarge)",
      onclick: (e) => { e.stopPropagation(); openLocationShots(key, which, label); } });
    box.replaceChildren(...(shots.overview
      ? [img(shots.overview, 0, "Gusset location in the rollcage", "Where it is in the rollcage"), img(shots.zoom, 1, "Gusset close-up", "Close-up")]
      : shots.tube ? [img(shots.zoom, 0, "Tube location", "Green: this tube")]
      : [img(shots.zoom, 0, "Junction to measure", "Green: the bar to measure or weld; red: the bar it's measured from or welded to")]));
  }
  function scheduleGussetShots() {
    if (gussetShotTimer) return;
    gussetShotTimer = setTimeout(() => {
      gussetShotTimer = null;
      const box = document.querySelector(".gusset-loc-shots[data-pending]");
      if (!box) return;
      const file = box.getAttribute("data-gusset-file");
      const target = gussetShotTargets.get(file) || file;
      let shots = gussetShotCache.get(file);
      if (!shots) {
        shots = locationShotsAt(target, 120, 90);
        // The model not loaded yet: try again shortly.
        if (!shots) { gussetShotTimer = setTimeout(() => { gussetShotTimer = null; scheduleGussetShots(); }, 500); return; }
        gussetShotCache.set(file, shots);
      }
      document.querySelectorAll('.gusset-loc-shots[data-pending][data-gusset-file="' + CSS.escape(file) + '"]').forEach((b) => fillGussetShots(b, shots));
      scheduleGussetShots();
    }, 30);
  }
  // A picture's "Selected parts" snapshot drawn before the model's look last
  // changed (MODEL_LOOK_REV) is redrawn at the angle it was taken at, with
  // the same parts selected -- one at a time after a render, each put
  // straight into the page and its stored record (which a saved rollcage
  // shares, so it isn't an unsaved change). One without a saved angle
  // (tagged before angles were kept) stays as it is.
  let partsShotTimer = null;
  function refreshPartsShots() {
    if (partsShotTimer || state.pictureSelectMode || state.damageSelectMode || !window.CageView || !window.CageView.getAngle) return;
    const pic = state.pictures.find((p) => p.hasScreenshot && p.view && (p.elements || []).length && pictureImageCache[p.id]
      && pictureImageCache[p.id].screenshot && (pictureImageCache[p.id].shotRev || 0) < MODEL_LOOK_REV);
    if (!pic) return;
    const before = state.pictureSelectMode;
    let shot;
    try {
      state.pictureSelectMode = { pictureId: pic.id, selected: new Map(pic.elements.map((t) => [t.elementId, { value: t.value, extra: t.extra || {} }])) };
      applyCageModel();
      shot = window.CageView.snapshot(640, { angle: pic.view });
    } finally {
      state.pictureSelectMode = before;
      applyCageModel();
    }
    if (!shot) return; // the model isn't ready -- tried again on a later render
    const old = pictureImageCache[pic.id].screenshot;
    pictureImageCache[pic.id] = Object.assign({}, pictureImageCache[pic.id], { screenshot: shot, shotRev: MODEL_LOOK_REV });
    patchPictureRecord(pic.id, { screenshot: shot, shotRev: MODEL_LOOK_REV }).catch(() => {});
    document.querySelectorAll("img").forEach((img) => { if (img.src === old) img.src = shot; });
    partsShotTimer = setTimeout(() => { partsShotTimer = null; refreshPartsShots(); }, 30);
  }

  function syncCageView() {
    syncPartDropdown();
    syncPart3Controls();
    syncSafetyScoreBadge();
    syncPictureModeUi();
    if (window.CageView) {
      // (Before applyCageModel: leaving the load test lets applyState show the model again.)
      syncLoadTest();
      applyCageModel();
      window.CageView.onPartClick(handleCagePartClick);
      window.CageView.onPartDoubleClick(handleCagePartDoubleClick);
      window.CageView.onPartHover(handleCagePartHover);
      // The answers (and so the tooltip's label) may have just changed.
      if (window.CageView.refreshHover) window.CageView.refreshHover();
      window.CageView.setDriverMirrored(getAnswer("vehicle_drive_side").value === "rhd");
    }
  }

  function render() {
    failingGussetCache = null;
    // (The footer: in Part 9, where to report a problem instead of the rules' sources.)
    const footRules = document.getElementById("footerRules"), footLoad = document.getElementById("footerLoadTest");
    if (footRules && footLoad) { const lt = state.activeTab === LOAD_TEST_PHASE; footRules.hidden = lt; footLoad.hidden = !lt; }
    pictureDifferenceCount = 0; // (set again if Part 1's differences panel renders)
    // The library's "Currently editing" snapshot is taken once per opening: whatever closed
    // the library (Start a new rollcage, opening a saved one...), the next opening takes a new one.
    if (!state.libraryOpen) libraryCurrentShot = null;
    // (An empty Saved tab picked last time isn't where the library opens next: the design templates are.)
    if (!state.libraryOpen && state.libraryTab === "saved" && !Object.keys(loadAll()).length) state.libraryTab = null;
    // This rebuilds the whole tree from scratch (root.innerHTML = "" below)
    // rather than diffing, which loses the focused element AND the page's
    // scroll position -- e.g. typing into a Part 6 contact field commits on
    // blur (setAnswer), which re-renders and otherwise jumps the page back
    // to the top of the section, forcing a re-scroll for every single
    // field. Restoring scrollY after the rebuild fixes that regardless of
    // which interaction triggered the render; an explicit jump (see
    // scrollBelowViewer's callers) still wins since it runs its own
    // window.scrollTo after this function returns.
    syncImpliedAnswers();
    const scrollY = window.scrollY;
    // Same for the results panel's own scroll (it scrolls inside a capped
    // height -- the logbook's owner fields live there).
    const resultsPanel = document.getElementById("compliance-panel");
    const resultsScroll = resultsPanel ? resultsPanel.scrollTop : 0;
    const root = document.getElementById("app");
    root.innerHTML = "";

    renderSessionBar(document.getElementById("sessionBarHolder"));
    renderModals(document.getElementById("modalHolder"));

    const path = RULES[state.vehicle.org].paths[state.pathId];
    // Logbook (verdict for the selected sanctioning body, merged with its
    // paperwork fields) is its own part -- renderChecklist has no element
    // cards of its own to show for it (nothing populates phases[LOGBOOK_
    // PHASE]), so renderResults' own panel stands in for it entirely
    // instead of sitting below an empty "Part 6" panel plus its own
    // separate "Logbook" heading. Safety score always trails everything
    // else, regardless of part.
    if (state.activeTab === VEHICLE_PHASE && !CFG.logbook) {
      renderVehiclePart(root, path);
    } else if (state.activeTab === LOGBOOK_PHASE) {
      renderResults(root, path);
      // (The logbook app's vehicle lives in Logbook information -- so do its pictures.)
      if (CFG.logbook) renderPictures(root, path);
    } else if (state.activeTab === LOG_PHASE && CFG.logbook && logShown()) {
      renderLogPart(root);
    } else if (state.activeTab === SAFETY_PHASE && CFG.safetyScorePart && CFG.safetyScore) {
      renderSafetyScore(root, path, { asPart: true });
    } else if (state.activeTab === LOAD_TEST_PHASE && LOAD_TEST_ON) {
      renderLoadTestPart(root);
    } else {
      renderChecklist(root, path);
    }
    // Trails every part -- unless it's a part of its own (then the badge
    // still needs its total).
    if (!CFG.safetyScore) lastSafetyScoreSummary = null;
    else if (!CFG.safetyScorePart) renderSafetyScore(root, path);
    else if (state.activeTab !== SAFETY_PHASE) renderSafetyScore(root, path, { summaryOnly: true });
    renderSidePart(path);
    lastComplianceSummary = complianceSummary(path);
    syncCageView();
    setTimeout(refreshPartsShots, 0);
    const newResultsPanel = document.getElementById("compliance-panel");
    if (newResultsPanel && resultsScroll) newResultsPanel.scrollTop = resultsScroll;
    window.scrollTo(0, scrollY);
  }

  // ---- Boot -------------------------------------------------------

  const APP_TOUR_SEEN_KEY = CFG.tourSeenKey;

  function boot() {
    const buildEl = document.getElementById("buildNumber");
    if (buildEl && window.BUILD_NUMBER) buildEl.textContent = "Build " + window.BUILD_NUMBER;
    // The header's tutorial link plays in the in-app player (it's a plain
    // YouTube link otherwise, e.g. opened in a new tab via middle-click).
    // Installable app / offline support (see sw.js) -- a progressive
    // enhancement, silently skipped where unsupported (e.g. file://).
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register(CFG.swUrl).then((reg) => {
        reg.update().catch(() => {});
        window.addEventListener("online", () => reg.update().catch(() => {}));
      }).catch(() => {});
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    }
    const tourLink = document.getElementById("appTourLink");
    if (tourLink) tourLink.addEventListener("click", (e) => { e.preventDefault(); startTour("app"); });
    // The user manual covers the rollcage app only: an app with logbook features shows its own (CFG.manualUrl), or none.
    const manual = document.getElementById("userManualLink");
    if (manual && CFG.manualUrl) manual.setAttribute("href", CFG.manualUrl);
    else if (manual && CFG.logbook) manual.remove();
    // First visit: show the app tour once (remembered per browser).
    let tourSeen = true;
    try { tourSeen = localStorage.getItem(APP_TOUR_SEEN_KEY) === "1"; localStorage.setItem(APP_TOUR_SEEN_KEY, "1"); } catch (e) { /* storage blocked -- skip */ }
    // (Not over a start screen that keeps the editor hidden -- CFG.startHidden.)
    if (!tourSeen && !CFG.startHidden) setTimeout(() => { if (!state.tour) startTour("app"); }, 800);
    // Coming back after an update: what's new, once (a first visit had the tour: nothing new to it).
    // (The rollcage app's own features: not on the logbook sites.)
    let whatsNewSeen = true;
    if (!CFG.logbook) try { whatsNewSeen = localStorage.getItem(CFG.whatsNewKey) === WHATS_NEW.id; localStorage.setItem(CFG.whatsNewKey, WHATS_NEW.id); } catch (e) { /* storage blocked -- skip */ }
    if (tourSeen && !whatsNewSeen && !CFG.startHidden) setTimeout(() => { if (!state.tour) { state.whatsNewOpen = true; render(); } }, 800);
    if (CFG.startHidden) setWorkspaceShown(false);
    syncWideLayout();
    const tutorialLink = document.getElementById("tutorialVideoLink");
    if (tutorialLink) {
      tutorialLink.addEventListener("click", (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        state.mediaViewer = { video: "_5h4sA7bqh4", caption: "Rollcage assessment tool tutorial video" };
        render();
      });
    }
    const all = loadAll();
    const ids = Object.keys(all);
    if (ids.length) {
      const latest = Object.values(all).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
      loadSession(latest.sessionId);
    } else {
      // Nothing saved yet (a first visit): open on the library, where the
      // templates give a complete cage to start playing with -- unless the
      // app starts on its own screen (CFG.startHidden).
      state.libraryOpen = !CFG.startHidden;
      state.librarySelectedId = null;
      startNew();
    }
    const ghostBtn = document.getElementById("cageViewerGhostToggle");
    if (ghostBtn) {
      ghostBtn.addEventListener("click", () => {
        state.showGhostBars = !state.showGhostBars;
        syncViewerToggles();
        syncCageView();
      });
    }
    // Snapshot: the 3D view as it is now, downloaded as a PNG named after the rollcage.
    // In the load test, comparing two cages: a choice of the top view (this
    // cage), the bottom one (the cage compared with) or both, one above the other.
    const snapshotBtn = document.getElementById("cageViewerSnapshot");
    if (snapshotBtn) {
      const fileName = (s) => s.trim().replace(/[\/:*?"<>|]+/g, "-");
      const download = (canvas, name) => {
        if (!canvas) return;
        const a = document.createElement("a");
        a.href = canvas.toDataURL("image/png");
        a.download = fileName(name) + ".png";
        a.click();
      };
      // A cage's name on its view, in its color, with a border of that color.
      const labelled = (canvas, name, color) => {
        const k = 2, pad = 6 * k, font = 15 * k;
        const out = document.createElement("canvas");
        out.width = canvas.width; out.height = canvas.height;
        const ctx = out.getContext("2d");
        ctx.drawImage(canvas, 0, 0);
        ctx.strokeStyle = color; ctx.lineWidth = 3 * k;
        ctx.strokeRect(1.5 * k, 1.5 * k, out.width - 3 * k, out.height - 3 * k);
        ctx.font = "600 " + font + "px system-ui, sans-serif";
        const w = ctx.measureText(name).width;
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(pad, pad, w + 2 * pad, font + pad);
        ctx.fillStyle = color; ctx.textBaseline = "top";
        ctx.fillText(name, 2 * pad, pad * 1.5);
        return out;
      };
      const both = (top, bottom) => {
        const h2 = Math.round(bottom.height * (top.width / bottom.width));
        const out = document.createElement("canvas");
        out.width = top.width; out.height = top.height + h2;
        const ctx = out.getContext("2d");
        ctx.drawImage(top, 0, 0);
        ctx.drawImage(bottom, 0, top.height, top.width, h2);
        return out;
      };
      const closeMenu = () => { const m = document.getElementById("snapshotMenu"); if (m) m.remove(); document.removeEventListener("mousedown", outside, true); };
      const outside = (e) => { const m = document.getElementById("snapshotMenu"); if (m && !m.contains(e.target) && e.target !== snapshotBtn) closeMenu(); };
      snapshotBtn.addEventListener("click", () => {
        const CV = window.CageView;
        if (!CV || !CV.viewCanvas) return;
        const base = (state.vehicle.name || "").trim() || NOUN_CAP;
        const comparing = state.activeTab === LOAD_TEST_PHASE && loadTestKept && CV.compareCanvas && CV.compareCanvas();
        if (!comparing) { download(CV.viewCanvas(), base + " 3D view"); return; }
        if (document.getElementById("snapshotMenu")) { closeMenu(); return; }
        const css = getComputedStyle(document.documentElement);
        const curColor = css.getPropertyValue("--cage-current").trim() || "#2563eb", keptColor = css.getPropertyValue("--cage-kept").trim() || "#db2777";
        const keptName = (loadTestKept.name || "").trim() || "Kept cage";
        const top = () => labelled(CV.viewCanvas(), base, curColor), bottom = () => labelled(CV.compareCanvas(), keptName, keptColor);
        const item = (label, fn) => el("button", { class: "btn small secondary", onclick: () => { closeMenu(); fn(); } }, [label]);
        const menu = el("div", { id: "snapshotMenu", class: "snapshot-menu", role: "menu" }, [
          item("Top: " + base, () => download(top(), base + " load test")),
          item("Bottom: " + keptName, () => download(bottom(), keptName + " load test")),
          item("Both", () => download(both(top(), bottom()), base + " vs " + keptName + " load test")),
        ]);
        snapshotBtn.parentNode.appendChild(menu);
        const b = snapshotBtn.getBoundingClientRect(), p = snapshotBtn.parentNode.getBoundingClientRect();
        menu.style.left = (b.left - p.left) + "px";
        menu.style.bottom = (p.bottom - b.top + 4) + "px";
        document.addEventListener("mousedown", outside, true);
      });
    }
    const driverBtn = document.getElementById("cageViewerDriverToggle");
    if (driverBtn) {
      driverBtn.addEventListener("click", () => {
        state.showDriver = !state.showDriver;
        syncViewerToggles();
        syncCageView();
      });
    }
    // The viewer banner's Done/Cancel serve both picture tagging and
    // marking an event's damaged parts.
    // While tagging a picture's elements, its photo above the model opens
    // full screen too, to check details against the model.
    const pmThumb = document.getElementById("cageViewerPictureModeThumb");
    if (pmThumb) {
      pmThumb.title = "Click to view full screen";
      pmThumb.addEventListener("click", () => openImageViewer(pmThumb.src, "Picture being tagged"));
    }
    const pmDone = document.getElementById("cageViewerPictureModeDone");
    if (pmDone) pmDone.addEventListener("click", () => (state.damageSelectMode ? finishDamageSelectMode() : finishPictureSelectMode()));
    // While tagging (or marking damage), a click anywhere but the model, the
    // picture, the banner's buttons or a tag's × flashes Done -- the way out.
    document.addEventListener("click", (e) => {
      if (!pmDone || (!state.pictureSelectMode && !state.damageSelectMode)) return;
      if (e.target.closest("#cageViewerContainer, #cageViewerPictureModeThumb, #cageViewerPictureModeBanner button, .picture-element-remove, .image-viewer")) return;
      pmDone.classList.remove("flash");
      void pmDone.offsetWidth; // restart the animation
      pmDone.classList.add("flash");
    });
    const pmCancel = document.getElementById("cageViewerPictureModeCancel");
    if (pmCancel) pmCancel.addEventListener("click", () => (state.damageSelectMode ? cancelDamageSelectMode() : cancelPictureSelectMode()));
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (pendingUnsavedProceed) resolveUnsavedDialog("cancel");
      else if (state.libraryOpen) { state.libraryOpen = false; render(); }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
