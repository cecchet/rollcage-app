// Cloud sync -- the Rollcage assessment tool only. With a Pro plan (Pro user, Fabricator Pro, Club
// Pro), the rollcage library on this device is kept the same as the account's online copy, so it's
// the same on every device the account signs in on. Each saved rollcage goes online as the file
// Export to file writes (photos included, plus its 3D snapshot), one file each.
// Server: logbook-app's supabase/migrations/20261217000000_cloud_sync.sql (sync_items, the
// 'cloud-sync' bucket). Signing in is reviews.js's (app.account): the same PassTech Pro account.
//
// How two copies are matched up: each saved rollcage has its updatedAt (set on Save, rename,
// import). This device remembers, per account, the updatedAt each one had when the two copies
// last agreed (the base). Then, for each rollcage:
//   - on both sides: the newer one wins (copied over the other);
//   - only here: uploaded -- unless it was deleted online since (then deleted here, if unchanged
//     here since);
//   - only online: downloaded -- unless it was deleted here since (then deleted online, if
//     unchanged online since).
// Without a Pro plan (a plan that ended), it only downloads: what was synced stays readable.
//
// With Fabricator Pro or Club Pro, the load test library goes along too (kind "load_tests", one
// file): the user's own tests, simulations and the library's sections. Each device remembers the
// copy both last agreed on (LT_BASE_KEY); a merge takes, per test, simulation or section, the side
// that changed it since (changed on both: this device's), so adding a test on one device and a
// simulation on another keeps both.
(function () {
  if ((window.APP_CONFIG || {}).logbook) return;
  const app = window.RollcageApp;
  if (!app || !app.account || !app.syncList) return;
  const BUCKET = "cloud-sync";
  const KIND = "rollcage";
  const BASE_KEY = "rollcage_sync_base_v1:";
  const ON_KEY = "rollcage_sync_on_v1";
  const LT_KIND = "load_tests";
  const LT_ID = "library";
  const LT_BASE_KEY = "rollcage_sync_load_tests_base_v1:";
  const LT_PLANS = ["fabricator_pro", "organization"];

  const PLAN_NAME = { free: "Free", pro_user: "Pro user", fabricator_pro: "Fabricator Pro", organization: "Club Pro" };
  const canSyncLoadTests = () => !!(ui.status && ui.status.canSync && LT_PLANS.includes(ui.status.plan));
  const planName = () => (ui.status ? PLAN_NAME[ui.status.plan] || ui.status.plan : "…");
  const ui = { open: false, running: false, again: false, status: null, last: null, error: null, result: null,
    signIn: { email: "", password: "", busy: false } };
  let sb = null;
  let timer = null;

  // ---- DOM helpers (as in reviews.js) ----
  function h(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else if (k === "value") node.value = v;
      else node.setAttribute(k, v === true ? "" : v);
    });
    (children || []).flat(4).forEach((c) => { if (c != null && c !== false) node.append(c.nodeType ? c : String(c)); });
    return node;
  }
  const desc = (...c) => h("p", { class: "reviews-desc" }, c);
  const btn = (label, onclick, cls, disabled) => h("button", { type: "button", class: "btn " + (cls || ""), disabled: !!disabled, onclick }, [label]);
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  const mb = (bytes) => (bytes / 1048576 < 10 ? (bytes / 1048576).toFixed(1) : Math.round(bytes / 1048576)) + " MB";
  const when = (d) => (d ? new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");
  const ms = (t) => (t ? Date.parse(t) || 0 : 0);

  // ---- Server ----
  const session = () => app.account.session();
  const userId = () => (session() && session().user && session().user.id) || null;
  async function client() {
    if (sb) return sb;
    sb = await app.account.client();
    sb.auth.onAuthStateChange((event, sess) => {
      // (each account's own library on this browser: see app.js, setLibraryOwner)
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "INITIAL_SESSION") ownLibrary(sess);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") { ui.status = null; ui.result = null; ui.error = null; if (event === "SIGNED_IN") { setTimeout(refreshStatus, 0); soon(500); } }
      render(); refreshButton();
    });
    return sb;
  }
  // The library shown is the signed-in account's (or the browser's own, signed out).
  function ownLibrary(sess) {
    if (app.setLibraryOwner) app.setLibraryOwner(sess && sess.user ? sess.user.id : null, sess && sess.user ? sess.user.email : null);
  }
  const filePath = (id) => userId() + "/" + KIND + "/" + id + ".json";
  function baseOf() {
    try { return JSON.parse(localStorage.getItem(BASE_KEY + userId())) || {}; } catch (e) { return {}; }
  }
  function saveBase(base) {
    try { localStorage.setItem(BASE_KEY + userId(), JSON.stringify(base)); } catch (e) { /* storage full: it just compares more next time */ }
  }
  async function loadStatus(c) {
    const { data, error } = await c.rpc("my_sync_status");
    if (error) throw new Error(/my_sync_status/.test(error.message) ? "Cloud sync isn't set up on the server yet." : error.message);
    ui.status = data;
    return data;
  }

  // The plan, for the header and the library (also when sync is off on this device).
  async function refreshStatus() {
    try {
      const c = await client();
      if (session()) await loadStatus(c);
    } catch (e) { /* shown when the dialog opens */ }
    render(); refreshButton();
  }

  async function upload(c, item) {
    const data = await app.fileData(item.id);
    if (!data) return false;
    const thumb = await app.getThumb(item.id);
    if (thumb && thumb.photo) data.thumbnail = { photo: thumb.photo };
    const text = JSON.stringify(data);
    const up = await c.storage.from(BUCKET).upload(filePath(item.id), new Blob([text], { type: "application/json" }), { upsert: true, contentType: "application/json" });
    if (up.error) throw new Error("Couldn't upload \"" + (item.name || "a rollcage") + "\": " + up.error.message);
    const { error } = await c.from("sync_items").upsert({ owner: userId(), kind: KIND, item_id: item.id, name: (item.name || "").slice(0, 200),
      updated_at: item.updatedAt, deleted: false, size: text.length }, { onConflict: "owner,kind,item_id" });
    if (error) throw new Error(/row-level security/i.test(error.message) ? "Your account is full, or its plan no longer includes cloud sync." : error.message);
    return true;
  }
  async function download(c, row, exists) {
    const { data: blob, error } = await c.storage.from(BUCKET).download(filePath(row.item_id));
    if (error) throw new Error("Couldn't download \"" + (row.name || "a rollcage") + "\": " + error.message);
    const data = JSON.parse(await blob.text());
    const thumb = data.thumbnail; delete data.thumbnail;
    await app.importData(data, exists ? { replace: row.item_id, updatedAt: row.updated_at, quiet: true } : { id: row.item_id, updatedAt: row.updated_at, quiet: true });
    if (thumb && thumb.photo) await app.putThumb(row.item_id, { photo: thumb.photo, screenshot: null });
  }
  async function removeOnline(c, id) {
    const { error } = await c.from("sync_items").upsert({ owner: userId(), kind: KIND, item_id: id, updated_at: new Date().toISOString(), deleted: true, size: 0 },
      { onConflict: "owner,kind,item_id" });
    if (error) throw new Error(error.message);
    await c.storage.from(BUCKET).remove([filePath(id)]);
  }

  // ---- The load test library (Fabricator Pro, Club Pro) ----
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function ltBase() {
    try { return JSON.parse(localStorage.getItem(LT_BASE_KEY + userId())) || null; } catch (e) { return null; }
  }
  function saveLtBase(b) {
    try { localStorage.setItem(LT_BASE_KEY + userId(), JSON.stringify(b)); } catch (e) { /* storage full: it merges with less to go on */ }
  }
  const emptyLt = () => ({ tests: [], sims: [], sections: [] });
  // One list, merged: entries by key; each from the side that changed it since the base (both: mine).
  // Order: theirs, then mine that are new.
  function mergeList(base, mine, theirs, key) {
    const B = new Map((base || []).map((x) => [key(x), x])), M = new Map(mine.map((x) => [key(x), x])), T = new Map(theirs.map((x) => [key(x), x]));
    const pick = (k) => {
      const b = B.get(k), m = M.get(k), t = T.get(k);
      if (same(m, t)) return m;
      if (same(m, b)) return t; // (changed or deleted there)
      if (same(t, b)) return m; // (changed or deleted here)
      return m !== undefined ? m : t; // (both: this device's; deleted here, changed there: kept)
    };
    const keys = [...T.keys(), ...[...M.keys()].filter((k) => !T.has(k))];
    return keys.map(pick).filter((x) => x !== undefined);
  }
  // First sync on a device (no base): tests and simulations that are the same as online but with
  // their own ids (the same file imported on both; the simulations every device starts with) count once.
  function dedupeFirst(mine, theirs) {
    const ids = {};
    const tests = mine.tests.filter((t) => {
      const twin = theirs.tests.find((r) => r.id !== t.id && r.name === t.name && same(r.custom, t.custom));
      if (twin) { ids["custom:" + t.id] = "custom:" + twin.id; return false; }
      return true;
    });
    const fix = (sim) => (sim.tests ? Object.assign({}, sim, { tests: sim.tests.map((id) => ids[id] || id) }) : sim);
    const sims = mine.sims.map(fix).filter((s) => !theirs.sims.some((r) => r.id !== s.id && r.name === s.name && !!r.all === !!s.all && same(r.tests || null, s.tests || null)));
    return { tests, sims, sections: mine.sections };
  }
  async function syncLoadTests(c, write, row) {
    const mine = app.loadTestsData();
    const base = ltBase();
    let theirs = null;
    if (row && !row.deleted) {
      if (base && ms(base.at) === ms(row.updated_at)) theirs = base.doc;
      else {
        const { data: blob, error } = await c.storage.from(BUCKET).download(userId() + "/" + LT_KIND + "/" + LT_ID + ".json");
        if (error) throw new Error("Couldn't download your load test library: " + error.message);
        theirs = Object.assign(emptyLt(), JSON.parse(await blob.text()));
      }
    }
    if (!theirs) {
      // (nothing online yet: this device's goes up, if there's anything)
      if (!write || (!mine.tests.length && !mine.sections.length && !mine.sims.length)) return null;
      await uploadLt(c, mine, row);
      return "up";
    }
    const local = base ? mine : dedupeFirst(mine, theirs);
    const b = base ? base.doc : emptyLt();
    const merged = {
      tests: mergeList(b.tests, local.tests, theirs.tests, (t) => t.id),
      sims: mergeList(b.sims, local.sims, theirs.sims, (x) => x.id),
      sections: mergeList(b.sections, local.sections, theirs.sections, (x) => x),
    };
    let result = null;
    if (!same(merged, mine)) { app.setLoadTestsData(merged); result = "down"; }
    if (!same(merged, theirs)) {
      if (write) { await uploadLt(c, merged, row); result = result ? "both" : "up"; }
      else saveLtBase({ at: row.updated_at, doc: theirs }); // (read only: what's changed here stays a change of this device's)
    } else saveLtBase({ at: row.updated_at, doc: merged });
    return result;
  }
  async function uploadLt(c, doc, row) {
    // (always later than the copy it replaces: the time is how devices tell copies apart)
    const text = JSON.stringify(doc), at = new Date(Math.max(Date.now(), ms(row && row.updated_at) + 1)).toISOString();
    const up = await c.storage.from(BUCKET).upload(userId() + "/" + LT_KIND + "/" + LT_ID + ".json", new Blob([text], { type: "application/json" }), { upsert: true, contentType: "application/json" });
    if (up.error) throw new Error("Couldn't upload your load test library: " + up.error.message);
    const { error } = await c.from("sync_items").upsert({ owner: userId(), kind: LT_KIND, item_id: LT_ID, name: "Load test library",
      updated_at: at, deleted: false, size: text.length }, { onConflict: "owner,kind,item_id" });
    if (error) throw new Error(/row-level security/i.test(error.message) ? "Your account is full, or its plan no longer includes syncing the load test library." : error.message);
    saveLtBase({ at, doc });
  }

  // One pass: see the top of this file.
  async function syncOnce() {
    const c = await client();
    if (!session()) return null;
    // (never sync another account's library, left on this browser, into this one)
    ownLibrary(session());
    if (app.libraryOwner && app.libraryOwner() !== userId()) return null;
    const status = await loadStatus(c);
    const write = !!status.canSync;
    const { data: all, error } = await c.from("sync_items").select("kind,item_id,name,updated_at,deleted").in("kind", [KIND, LT_KIND]);
    if (error) throw new Error(error.message);
    const rows = all.filter((r) => r.kind === KIND);
    const remote = new Map(rows.map((r) => [r.item_id, r]));
    const local = new Map(app.syncList().map((s) => [s.id, s]));
    const base = baseOf();
    const done = { up: 0, down: 0, deletedHere: 0, deletedOnline: 0, kept: 0 };
    const ids = new Set([...remote.keys(), ...local.keys(), ...Object.keys(base)]);
    for (const id of ids) {
      const L = local.get(id), R = remote.get(id), B = base[id];
      if (L && R && !R.deleted) {
        if (ms(L.updatedAt) > ms(R.updated_at)) { if (write && await upload(c, L)) { done.up++; base[id] = L.updatedAt; } }
        else if (ms(R.updated_at) > ms(L.updatedAt)) { await download(c, R, true); done.down++; base[id] = R.updated_at; }
        else base[id] = L.updatedAt;
      } else if (L && R && R.deleted) {
        if (B && ms(L.updatedAt) <= ms(B)) { if (app.syncDelete(id)) { done.deletedHere++; delete base[id]; } else done.kept++; }
        else if (write && await upload(c, L)) { done.up++; base[id] = L.updatedAt; }
      } else if (L) {
        if (write && await upload(c, L)) { done.up++; base[id] = L.updatedAt; }
      } else if (R && !R.deleted) {
        if (B && ms(R.updated_at) <= ms(B)) { if (write) { await removeOnline(c, id); done.deletedOnline++; delete base[id]; } }
        else { await download(c, R, false); done.down++; base[id] = R.updated_at; }
      } else delete base[id];
      saveBase(base);
    }
    // The load test library: with Fabricator Pro or Club Pro (else only downloaded, if it was synced before).
    const ltRow = all.find((r) => r.kind === LT_KIND && r.item_id === LT_ID);
    if (app.loadTestsData && (ltRow || canSyncLoadTests())) done.loadTests = await syncLoadTests(c, write && canSyncLoadTests(), ltRow);
    if (done.up || done.deletedOnline || done.loadTests === "up" || done.loadTests === "both") await loadStatus(c).catch(() => {});
    return done;
  }
  // Runs a pass now (or right after the one running).
  async function run() {
    if (ui.running) { ui.again = true; return; }
    if (!navigator.onLine || !session()) return;
    ui.running = true; ui.error = null; render(); refreshButton();
    try {
      const done = await syncOnce();
      if (done) { ui.last = new Date().toISOString(); ui.result = done; }
    } catch (e) { ui.error = (e && e.message) || String(e); }
    ui.running = false; render(); refreshButton();
    if (app.refreshLibrary) app.refreshLibrary();
    if (ui.again) { ui.again = false; soon(1000); }
  }
  function soon(delay) {
    clearTimeout(timer);
    timer = setTimeout(() => { if (enabled()) run(); }, delay);
  }
  // On unless turned off on this device.
  function enabled() {
    try { return localStorage.getItem(ON_KEY) !== "0"; } catch (e) { return true; }
  }
  function setEnabled(on) {
    try { localStorage.setItem(ON_KEY, on ? "1" : "0"); } catch (e) { /* storage blocked */ }
    if (on) soon(0);
    render(); refreshButton();
  }

  // ---- Sign-in (the same account as Design reviews) ----
  async function signIn() {
    const f = ui.signIn, email = f.email.trim();
    if (!email.includes("@") || !f.password) { ui.error = "Enter your email and your password."; return render(); }
    f.busy = true; ui.error = null; render();
    try {
      const c = await client();
      const { error } = await c.auth.signInWithPassword({ email, password: f.password });
      if (error) throw new Error(/invalid login/i.test(error.message) ? "Wrong email or password. No password yet? Set one on PassTech Pro (Forgot your password?)."
        : /not confirmed/i.test(error.message) ? "Confirm your email address first, with the code we emailed you. Lost it? Sign in on PassTech Pro to get it sent again." : error.message);
      f.password = "";
    } catch (e) { ui.error = e.message; }
    f.busy = false; render();
  }
  function renderSignIn() {
    const f = ui.signIn, site = app.account.site;
    const link = (q, text) => h("a", { href: site + "/" + q, target: "_blank", rel: "noopener" }, [text]);
    return [
      desc("Sign in with your PassTech Pro account to keep your rollcage library the same on every device. Cloud sync comes with Pro user ($9.99 a year), Fabricator Pro and Club Pro."),
      h("label", { class: "reviews-field" }, [h("span", {}, ["Email"]), h("input", { type: "text", value: f.email, inputmode: "email", autocomplete: "email", placeholder: "you@example.com", oninput: (e) => { f.email = e.target.value; } })]),
      h("label", { class: "reviews-field" }, [h("span", {}, ["Password"]), h("input", { type: "password", value: f.password, autocomplete: "current-password",
        oninput: (e) => { f.password = e.target.value; }, onkeydown: (e) => { if (e.key === "Enter") signIn(); } })]),
      h("div", { class: "reviews-actions" }, [btn(f.busy ? "Signing in…" : "Sign in", signIn, "", f.busy)]),
      desc("No account yet? ", link("?signup", "Create one on PassTech Pro"), " (see the plans). Forgot your password? ", link("?reset", "Set a new one"), "."),
    ];
  }

  // ---- The dialog ----
  let overlay = null;
  function close() { ui.open = false; render(); }
  function openDialog() {
    ui.open = true; render();
    client().then(() => { render(); if (session() && !ui.running) run(); }, (e) => { ui.error = e.message; render(); });
  }
  function summary(r) {
    const parts = [];
    if (r.up) parts.push(plural(r.up, "rollcage") + " uploaded");
    if (r.down) parts.push(plural(r.down, "rollcage") + " downloaded");
    if (r.deletedHere) parts.push(plural(r.deletedHere, "rollcage") + " deleted here (deleted on another device)");
    if (r.deletedOnline) parts.push(plural(r.deletedOnline, "rollcage") + " deleted online (deleted here)");
    if (r.loadTests) parts.push("load test library " + (r.loadTests === "up" ? "uploaded" : r.loadTests === "down" ? "updated here" : "merged"));
    if (r.kept) parts.push(plural(r.kept, "rollcage") + " deleted on another device but open here with unsaved changes: kept");
    return parts.length ? parts.join("; ") + "." : "Everything was already in sync.";
  }
  function renderBody() {
    if (!sb) return [desc("Loading…")];
    if (!session()) return renderSignIn();
    const st = ui.status;
    const out = [
      h("div", { class: "reviews-signed" }, ["Signed in as ", h("strong", {}, [app.account.me()]), " · plan: ", h("strong", {}, [planName()]), " ",
        h("button", { type: "button", class: "btn small secondary", onclick: () => sb.auth.signOut() }, ["Sign out"])]),
      desc(h("a", { href: app.account.site + "/", target: "_blank", rel: "noopener" }, [st && st.canSync ? "Your account on PassTech Pro" : "Plans and your account on PassTech Pro"]),
        " -- the same account works in PassTech, PassTech Pro and Digital logbooks."),
      h("h3", { class: "reviews-sub" }, ["Cloud sync"]),
    ];
    if (st && !st.canSync) {
      out.push(desc("Your plan doesn't include cloud sync, so this device's rollcages stay here. Cloud sync comes with Pro user ($9.99 a year), Fabricator Pro and Club Pro: ",
        h("a", { href: app.account.site + "/", target: "_blank", rel: "noopener" }, ["see My account on PassTech Pro"]), "."));
      if (st.count) out.push(desc("What was synced before (" + plural(st.count, "item") + ") is still downloaded to this device."));
    } else if (st) {
      out.push(desc("Your rollcage library is kept the same on every device you sign in on: saving, renaming or deleting a rollcage here does the same everywhere, photos included. A rollcage changed on two devices keeps the newest change."));
      out.push(desc(canSyncLoadTests()
        ? "Your load test library goes along too: your own tests, simulations and the library's sections."
        : "With Fabricator Pro or Club Pro, your load test library (your own tests and simulations) is synced too."));
      out.push(desc("Online: " + plural(st.count, "item") + ", " + mb(st.bytes) + " of " + mb(st.quotaBytes) + "."));
    }
    out.push(h("p", { class: "reviews-desc" }, [
      ui.running ? "Syncing…" : !enabled() ? "Cloud sync is off on this device." : ui.last ? "Last synced " + when(ui.last) + ". " + (ui.result ? summary(ui.result) : "") : !navigator.onLine ? "Offline: it syncs once you're back online." : "",
    ]));
    out.push(h("div", { class: "reviews-actions" }, [
      enabled() ? btn(ui.running ? "Syncing…" : "Sync now", () => run(), "", ui.running || !navigator.onLine) : null,
      btn(enabled() ? "Turn off on this device" : "Turn on on this device", () => setEnabled(!enabled()), "secondary"),
    ]));
    return out;
  }
  function render() {
    if (!ui.open) { if (overlay) { overlay.remove(); overlay = null; } return; }
    const dialog = h("div", { class: "load-dialog reviews-dialog", role: "dialog", "aria-modal": "true", "aria-label": "Your account" }, [
      h("div", { class: "load-dialog-header" }, [h("h2", {}, [session() ? "Your account" : "Sign in"]), h("button", { type: "button", class: "btn small secondary", onclick: close }, ["Close"])]),
      ui.error ? h("p", { class: "reviews-message fail", onclick: () => { ui.error = null; render(); } }, [ui.error]) : null,
      renderBody(),
    ]);
    const fresh = h("div", { class: "modal-overlay", onclick: (e) => { if (e.target === e.currentTarget) close(); } }, [dialog]);
    if (overlay) overlay.replaceWith(fresh); else document.body.appendChild(fresh);
    overlay = fresh;
  }
  // The account, in the header (beside How it works) and in the library: "Sign in", or who's
  // signed in, their plan and how cloud sync is doing.
  const syncing = () => !!(ui.status && ui.status.canSync && enabled());
  function accountLabel() {
    if (!session()) return "Sign in";
    const tail = ui.running ? " (syncing…)" : ui.error ? " (sync problem)" : syncing() ? " · synced ✓" : "";
    return "👤 " + app.account.me() + " · " + planName() + tail;
  }
  let headerButton = null;
  function refreshButton() {
    if (app.refreshLibrary) app.refreshLibrary();
    // ("Provided for free" and the TireRack link: for Free and signed out only)
    const aff = document.querySelector(".footer-affiliate");
    if (aff) aff.hidden = !!(session() && ui.status && ui.status.plan && ui.status.plan !== "free");
    const holder = document.getElementById("headerHelpLinks");
    if (!holder) return;
    if (!headerButton) {
      headerButton = h("button", { type: "button", class: "btn small secondary header-account", onclick: openDialog }, []);
      holder.insertBefore(headerButton, holder.firstChild);
    }
    headerButton.textContent = accountLabel();
    headerButton.title = session() ? "Signed in as " + app.account.me() + " (" + planName() + "): your account and cloud sync" : "Sign in with your PassTech Pro account (cloud sync with a Pro plan)";
  }
  if (app.addLibraryButton) app.addLibraryButton(() => ({
    label: session() ? accountLabel() : "Sign in (cloud sync)",
    title: "Your account, and cloud sync: your rollcage library the same on every device (Pro plans)",
    onclick: openDialog,
    header: true, // in the library's header, top right
  }));
  if (app.setLibraryNote) app.setLibraryNote(() => (session() && syncing() ? "Saved in this browser, and synced to " + app.account.me() + "'s account." : ""));
  refreshButton();

  // When: on start (already signed in), a while after each change, back online, back to the tab.
  window.addEventListener("rollcage-library-change", () => soon(4000));
  window.addEventListener("rollcage-load-tests-change", () => { if (canSyncLoadTests()) soon(4000); });
  window.addEventListener("online", () => soon(1000));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && session() && (!ui.last || Date.now() - ms(ui.last) > 60000)) soon(500);
  });
  // Signed in or out with Design reviews' dialog.
  window.addEventListener("frog-account-change", () => { setTimeout(() => { ownLibrary(session()); refreshStatus(); }, 0); });
  try {
    if (Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k))) client().then(() => { refreshStatus(); soon(1500); }, () => {});
  } catch (e) { /* no storage */ }
})();
