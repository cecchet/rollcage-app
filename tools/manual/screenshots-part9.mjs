// The user manual's Part 9 (load test simulations) screenshots, on a wide
// screen so the 3D views show beside the part, with the CTTC roll cage B1
// template (and B2 to compare with), the app served at http://localhost:5003:
//   node driver.mjs screenshots-part9.mjs 1800 1000
const wait = (ms) => `await new Promise(r => setTimeout(r, ${ms}));`;
const click = (re, scope = "document") => `{ const b = [...${scope}.querySelectorAll('button, a.btn')].find(b => ${re}.test(b.textContent.trim()) && b.offsetParent); if (!b) throw new Error('no button ' + ${JSON.stringify(String(re))}); b.click(); }`;
const pickPart = (n) => `
  const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => /^Part 1/.test(o.text)));
  sel.value = [...sel.options].find(o => o.text.startsWith('Part ${n} ')).value; sel.dispatchEvent(new Event('change', { bubbles: true }));
  ${wait(1500)} window.scrollTo(0, 0); ${wait(300)}`;
// A CTTC template loaded from the library (discarding unsaved changes).
const loadTemplate = (name) => `
  if (!document.getElementById('library-dialog')) ${click("/^Rollcage library$/")} ${wait(1200)}
  document.querySelector('.library-tab-cttc').click(); ${wait(500)}
  [...document.querySelectorAll('#library-dialog .load-dialog-card')].find(c => c.textContent.includes(${JSON.stringify(name)} + 'Roll')).click(); ${wait(500)}
  ${click("/^Load this template$/")} ${wait(1000)}
  { const d = [...document.querySelectorAll('.confirm-dialog button')].find(b => b.textContent.trim() === 'Discard'); if (d) d.click(); } ${wait(3000)}`;
const seg = (label) => `{ const b = [...document.querySelectorAll('.load-test-seg button')].find(b => b.textContent === ${JSON.stringify(label)}); if (!b) throw new Error('no ${label}'); b.click(); } ${wait(400)}`;

// A view of Part 9: Test library, Simulations or Results.
const view = (name) => `${click("/^" + name + "$/")} ${wait(800)}`;
// A section of the test library opened (its title clicked).
const openSection = (title) => `{ const h = [...document.querySelectorAll('main summary, main button, main [role=button]')].find(e => e.textContent.trim().startsWith(${JSON.stringify(title)})); if (h) h.click(); } ${wait(400)}`;
// The FIA's own tests picked in Simulations.
const pickFia = `${view("Simulations")}
  { const s = document.querySelector('select[aria-label="Simulation"]'); const o = [...s.options].find(o => /^FIA tests/.test(o.text)); if (!o) throw new Error('no FIA tests simulation'); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } ${wait(800)}`;
// Until the simulation's tests are all run (Run them again shows).
const untilRun = `${wait(1500)}
  for (let i = 0; i < 360 && ![...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Run them again'); i++) await new Promise(r => setTimeout(r, 500));
  ${wait(1000)}`;
// A test in the results, clicked (shown alone), its push at step `at` (0 to 1).
const showTest = (name, at = 1) => `{ const b = [...document.querySelectorAll('main button.load-test-all-item')].find(b => b.textContent.includes(${JSON.stringify(name)})); if (!b) throw new Error('no test ' + ${JSON.stringify(name)}); b.click(); } ${wait(2500)}
  window.CageView.stressControl('seek', ${at}); ${wait(800)} window.scrollTo(0, 0); ${wait(300)}`;

export default async function (a) {
  await a.go("http://localhost:5003/");
  // (A service worker from an earlier run would serve old files: gone, and the page loaded again.)
  await a.eval(`const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : []; await Promise.all(regs.map((r) => r.unregister()));
    const keys = window.caches ? await caches.keys() : []; await Promise.all(keys.map((k) => caches.delete(k))); return 0;`);
  await a.go("http://localhost:5003/?fresh=" + Date.now());
  // (the first visit's tour: closed once it's up, and the library it leaves open)
  await a.eval(`for (let i = 0; i < 40; i++) { const exit = [...document.querySelectorAll('button')].find(b => /Exit the tutorial/.test(b.textContent)); if (exit) { exit.click(); break; } ${wait(250)} } ${wait(1500)}
    for (let i = 0; i < 40 && ![...document.querySelectorAll('button')].some(b => /^Rollcage library$/.test(b.textContent.trim()) && b.offsetParent) && !document.getElementById('library-dialog'); i++) ${wait(250)}`);
  // B2 first: the test library, the simulations, its tests run, kept for comparison; then B1.
  await a.eval(loadTemplate("CTTC roll cage B2"));
  await a.eval(pickPart(9));
  await a.eval(`${view("Test library")} ${openSection("4. Roof")} window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("55-part9-library");
  await a.eval(`${pickFia} window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("56-part9-simulations");
  await a.eval(`${click("/^▶ Run the simulation/")} ${untilRun}`);
  await a.eval(`${click("/^Keep the current cage for comparison$/")} ${wait(1000)}`);
  await a.eval(loadTemplate("CTTC roll cage B1"));
  await a.eval(pickPart(9));
  // (its tests run for it once it's loaded -- or run here)
  // (already running by itself -- Stop shows -- it's waited for)
  await a.eval(`${wait(1500)} const has = (t) => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === t);
    if (!has('Run them again') && !has('Stop')) { ${pickFia} ${click("/^▶ Run the simulation/")} } ${untilRun}`);
  // All the tests run (both cages), then one picked: the front hoop's top corner, compared, half way and at the end.
  await a.eval(`window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("53-part9-all");
  await a.eval(showTest("Top corner -- Left, FIA angle", 1));
  await a.shot("51-part9-compare");
  // The results further down: the two result boxes and the summary.
  await a.eval(`document.getElementById('loadTestResults').scrollIntoView({ block: 'start' }); ${wait(500)}`);
  await a.shot("52-part9-results");
  // The same test, nothing kept.
  await a.eval(`${click("/^Clear$/")} ${wait(1500)} window.CageView.stressControl('seek', 1); ${wait(800)} window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("50-part9");
  // Another one picked: the FIA's side load on the main hoop.
  await a.eval(`${showTest("Top corner -- Left, FIA angle")} ${showTest("Main hoop -- Left")}`);
  await a.shot("54-part9-all-picked");
  // Add a new test: the setup, before a point is picked.
  await a.eval(`${view("Test library")} ${click("/^Add a new test$/")} ${wait(1500)} window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("57-part9-new-test");
}
