// The user manual's Part 9 (load test simulations) screenshots, on a wide
// screen so the 3D views show beside the part, with the CTTC roll cage B1
// template (and B2 to compare with), Part 9 shown (?beta=part9), the app served at http://localhost:5003:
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

// The test library: none selected, then the FIA's own tests and the door bars' side impact (left).
const pickTests = `
  ${click("/^Select none$/")} ${wait(300)} ${click("/^FIA tests only$/")} ${wait(300)}
  { const l = [...document.querySelectorAll('.load-test-library-item')].find(l => l.querySelector('.load-test-all-name').textContent.trim() === 'Door bars -- Left');
    if (!l.querySelector('input').checked) l.querySelector('input').click(); } ${wait(300)}`;
// Until the selected tests are all run (Run them again shows).
const untilRun = `${wait(1500)}
  for (let i = 0; i < 360 && ![...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Run them again'); i++) await new Promise(r => setTimeout(r, 500));
  ${wait(1000)}`;
// A test in the results, clicked (shown alone), its push at the end.
const showTest = (name) => `{ const b = [...document.querySelectorAll('main button')].find(b => b.textContent.includes(${JSON.stringify(name)})); if (!b) throw new Error('no test ' + ${JSON.stringify(name)}); b.click(); } ${wait(2500)}
  window.CageView.stressControl('seek', 1); ${wait(800)} window.scrollTo(0, 0); ${wait(300)}`;

export default async function (a) {
  await a.go("http://localhost:5003/");
  // (A service worker from an earlier run would serve old files: gone, and the page loaded again.)
  await a.eval(`const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : []; await Promise.all(regs.map((r) => r.unregister()));
    const keys = window.caches ? await caches.keys() : []; await Promise.all(keys.map((k) => caches.delete(k))); return 0;`);
  await a.go("http://localhost:5003/?beta=part9&fresh=" + Date.now());
  await a.eval(`${wait(3000)} const exit = [...document.querySelectorAll('button')].find(b => /Exit the tutorial/.test(b.textContent)); if (exit) exit.click(); ${wait(500)}`);
  // B2 first, its tests run, kept for comparison; then B1 (its tests run when it's loaded).
  await a.eval(loadTemplate("CTTC roll cage B2"));
  await a.eval(pickPart(9));
  await a.eval(`${pickTests} ${click("/^Run the [0-9]+ selected tests$/")} ${untilRun}`);
  await a.eval(`${click("/^Keep the current cage for comparison$/")} ${wait(1000)}`);
  await a.eval(loadTemplate("CTTC roll cage B1"));
  await a.eval(pickPart(9));
  await a.eval(untilRun);
  // All the tests run (both cages), then one picked: the door bars' side impact, compared.
  await a.eval(`window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("53-part9-all");
  await a.eval(showTest("Door bars -- Left"));
  await a.shot("51-part9-compare");
  // The results further down: the two result boxes and the summary.
  await a.eval(`document.getElementById('loadTestResults').scrollIntoView({ block: 'start' }); ${wait(500)}`);
  await a.shot("52-part9-results");
  // The same test, nothing kept.
  await a.eval(`${click("/^Clear$/")} ${wait(1500)} window.CageView.stressControl('seek', 1); ${wait(800)} window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("50-part9");
  // Another one picked: the FIA's side load on the main hoop.
  await a.eval(`${showTest("Door bars -- Left")} ${showTest("Main hoop -- Left")}`);
  await a.shot("54-part9-all-picked");
}
