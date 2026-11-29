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

export default async function (a) {
  await a.go("http://localhost:5003/");
  // (A service worker from an earlier run would serve old files: gone, and the page loaded again.)
  await a.eval(`const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : []; await Promise.all(regs.map((r) => r.unregister()));
    const keys = window.caches ? await caches.keys() : []; await Promise.all(keys.map((k) => caches.delete(k))); return 0;`);
  await a.go("http://localhost:5003/?fresh=" + Date.now());
  await a.eval(`${wait(3000)} const exit = [...document.querySelectorAll('button')].find(b => /Exit the tutorial/.test(b.textContent)); if (exit) exit.click(); ${wait(500)}`);
  // B2 first, kept for comparison later; then B1.
  await a.eval(loadTemplate("CTTC roll cage B2"));
  await a.eval(pickPart(9));
  await a.eval(`${click("/^Run 1 simulation$/")} ${wait(400)} ${seg("Side impact")} ${seg("Door bars")} ${seg("Left")} ${wait(8000)}`);
  await a.eval(`${click("/^Keep the current cage for comparison$/")} ${wait(1000)}`);
  await a.eval(loadTemplate("CTTC roll cage B1"));
  await a.eval(pickPart(9));
  await a.eval(`${wait(9000)} window.CageView.stressControl('seek', 1); ${wait(800)} window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("51-part9-compare");
  // The results further down: the two result boxes and the summary.
  await a.eval(`document.getElementById('loadTestResults').scrollIntoView({ block: 'start' }); ${wait(500)}`);
  await a.shot("52-part9-results");
  // One simulation, nothing kept.
  await a.eval(`${click("/^Clear$/")} ${wait(800)} window.CageView.stressControl('seek', 1); ${wait(600)} window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("50-part9");
  // All the simulations: run, then one picked.
  await a.eval(`${click("/^Run all simulations$/")} ${wait(1500)}
    for (let i = 0; i < 240 && document.querySelector('.load-test-all-running'); i++) await new Promise(r => setTimeout(r, 500));
    ${wait(800)} window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("53-part9-all");
  await a.eval(`[...document.querySelectorAll('.load-test-all-item')].find(b => /Door bars -- Left/.test(b.textContent)).click(); ${wait(1500)}
    window.CageView.stressControl('seek', 1); ${wait(800)} window.scrollTo(0, 0); ${wait(300)}`);
  await a.shot("54-part9-all-picked");
}
