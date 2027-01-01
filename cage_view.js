// Persistent live 3D cage viewer, shared across the whole checklist.
//
// Loads the same 30 verified/corrected STL parts used by cage_assembly.html
// once, on page load, into a container that survives app.js's render()
// (which wipes and rebuilds #app on every state change -- a Three.js canvas
// living inside that would reload all 30 STL files on every keystroke).
//
// Every part starts as a dim "ghost" (so the car's shape reads as context)
// and lights up in its category color once the corresponding checklist
// item confirms it's present. app.js drives this by calling
// window.CageView.applyState({ filename: colorHex, ... }) after each
// render() -- any file present as a key gets that color at full opacity;
// every other file reverts to the ghost material.
(function () {
  "use strict";

  // Unlike the .js/.css files (cache-busted via ?v=N in index.html), these
  // STL parts are fetched by a fixed filename with no query string of their
  // own -- so overwriting a part's bytes on disk (a re-extraction, a resize)
  // is invisible to any browser or CDN that already cached the old ones
  // under that same URL. Bump this whenever any file in cage_parts/ changes,
  // even if PARTS itself doesn't.
  const CAGE_PARTS_VERSION = 10;
  const DEFAULT_BACKGROUND = 0x1b1e22;

  const PARTS = [
    "Main rollbar.stl", "Front left lateral.stl", "Front right lateral.stl", "Transverse member.stl",
    "Left backstay.stl", "Right backstay.stl",
    "Main diagonal  1-  253-7.stl", "Main diagonal  2-  253-7.stl",
    "Rear diagonal 1.stl", "Rear diagonal 2.stl",
    "Roof bar 1.stl", "Roof bar 2.stl",
    "Left door bar 1-  253-9.stl", "Left door bar 2-  253-9.stl",
    "Right door bar 1-  253-9.stl", "Right door bar 2-  253-9.stl",
    "253-15 Left.stl", "253-15 Right.stl",
    // (The 2-bar build of 253-15 is drawn here -- see GENERATED_FILES.)
    "253-18.stl", "Dash bar 253-29.stl",
    "Sill bar Left.stl", "Sill bar Right.stl",
    "Foot front left.stl", "Foot front right.stl",
    "Foot main rollbar left.stl", "Foot main rollbar right.stl",
    "Foot rear left.stl", "Foot rear right.stl",
    // Extracted from "all options rollcage.3mf" (2026-09-08) -- vertices
    // already baked into this model's world coordinates (see the matching
    // extraction note below), so none of these need a Z_FIXUPS entry.
    "Main rollbar lower half left.stl", "Main rollbar lower half right.stl",
    "Main rollbar V left.stl", "Main rollbar V right.stl",
    "Roof bar 253-14 left.stl", "Roof bar 253-14 right.stl",
    "Roof bar 253-13 left.stl", "Roof bar 253-13 right.stl",
    "Rear diagonal 253-22 left.stl", "Rear diagonal 253-22 right.stl",
    "Roof bar single center.stl",
    // Extracted from "all options rollcage.3mf" (2026-09-08, second update) --
    // same MASTER_OFFSET pipeline as the batch above, so likewise no
    // Z_FIXUPS entry needed. "253-17 left/right.stl" (a single bar per side)
    // no longer exist in the source model -- replaced by these upper/lower
    // pairs, matching the door-bar's own upper/lower front-junction choice.
    "Door bar 253-10 upper left.stl", "Door bar 253-10 upper right.stl",
    "Door bar 253-10 front left.stl", "Door bar 253-10 front right.stl",
    "Door bar 253-10 rear left.stl", "Door bar 253-10 rear right.stl",
    "253-17 left upper.stl", "253-17 right upper.stl",
    "253-17 left lower.stl", "253-17 right lower.stl",
    // Extracted from "all options rollcage.3mf" (2026-09-08, third update) --
    // same MASTER_OFFSET pipeline, no Z_FIXUPS entry needed.
    "253-19 left.stl", "253-19 right.stl",
    "253-25 upper left.stl", "253-25 upper right.stl",
    "253-25 lower left.stl", "253-25 lower right.stl",
    "253-31 temple bar left.stl", "253-31 temple bar right.stl",
    "253-31 windshield left.stl", "253-31 windshield right.stl",
    "Nascar left 1.stl", "Nascar left 2.stl",
    "Nascar right 1.stl", "Nascar right 2.stl",
    // The junction gussets (253-7, roof bars, 253-21, 253-9's X and bend
    // bars, 253-15) are drawn here, not loaded -- see GENERATED_FILES.
    // 253-9's 2 bend bars, 1 or 2 bends per bar (tools/build-door-bends.mjs).
    ...["Left", "Right"].flatMap((cap) => ["1 bend", "2 bends"].flatMap((b) => [cap + " door bar upper 253-9 " + b + ".stl", cap + " door bar lower 253-9 " + b + ".stl"])),
    // Re-extracted from an updated "all options rollcage.3mf" (2026-09-10 v2)
    // with the A-pillar gussets repositioned correctly by the user directly
    // in CAD -- same MASTER_OFFSET pipeline as the rest, no Z_FIXUPS entry.
    "A-pillar gusset left.stl", "A-pillar gusset right.stl",
    // Re-extracted from an updated "all options rollcage.3mf" (2026-09-14)
    // with these 4 new corner-brace gussets -- same MASTER_OFFSET pipeline (freshly
    // recalibrated against this revision's own unchanged reference parts),
    // no Z_FIXUPS entry. The 3mf's own part names had 2 left/right
    // mislabelings in this batch (a "side gusset" and one of two identically-
    // named "upper front" duplicates); sides here were verified by Y-sign
    // against the already-correct "253-15 Left/Right.stl", not trusted from
    // the source labels.
    "Roof corner gusset front left.stl", "Roof corner gusset front right.stl",
    "Roof corner gusset rear left.stl", "Roof corner gusset rear right.stl",
    // Re-extracted from an updated "all options rollcage.3mf" (2026-09-14,
    // second update) -- same MASTER_OFFSET pipeline, no Z_FIXUPS entry. The
    // old single "Harness bar.stl" was moved (a few mm) and renamed
    // "253-26,27 harness bar.stl"; "253-28,66 rear harness bar.stl" is a
    // new, more rearward-mounted alternative design (mutually exclusive with
    // 253-26/27 -- see harness_bar_present in rules-data.js). "253-30 lower
    // main hoop bar.stl" is a new independent optional bar.
    "253-26,27 harness bar.stl", "253-28,66 rear harness bar.stl",
    "253-30 lower main hoop bar.stl",
    // Extracted (2026-09-24) from "rollcage full options.3mf"'s 3rd plate
    // (its "Assembly" object -- the first 2 plates predate these parts).
    // Same MASTER_OFFSET pipeline, recalibrated against 7 unchanged parts on
    // that plate (253-7/door-bar/roof-corner gussets, both harness bars):
    // a pure translation, consistent to within 0.002mm. Left/right verified
    // by Y-sign against "Front left/right lateral.stl". No Z_FIXUPS entry.
    "B-pillar gusset left.stl", "B-pillar gusset right.stl",
    // Occupant mannequins (2026-09-16) -- Driver (holding the steering
    // wheel) and Codriver (holding a book). Each is split into 3 separately
    // colorable meshes (seat shell+cushions, mannequin body, held prop --
    // the seats since dropped, see below)
    // rather than one merged mesh, so the seat/body can render dim/ghosted
    // while the steering wheel / book stays highlighted. Extracted
    // differently from everything else here: Driver/Codriver are their own
    // top-level 3mf build items (not nested inside the Rollcage assembly),
    // each with its own <item> transform, so MASTER_OFFSET (which has
    // actually been standing in for the Rollcage object's OWN <item>
    // transform this whole time, never applied explicitly elsewhere)
    // doesn't apply on its own here -- see the extraction note in the
    // session history for the residual-offset fix. Modeled for a
    // left-hand-drive car (driver on the left); see setDriverMirrored()
    // for the right-hand-drive case.
    // "Driver.stl"/"Driver wheel.stl"/"Codriver.stl"/"Codriver book.stl"
    // re-extracted (2026-09-16, second update) from "rollcage full
    // options.3mf"'s 2nd plate -- frog mannequins holding a floating
    // steering wheel / book, replacing the original human figures. That
    // frogs come with their own seats, so the old human figures' seats
    // ("Driver seat.stl"/"Codriver seat.stl") are gone. Extracted with a freshly recalibrated MASTER_OFFSET (a
    // new 3mf save) and a residual against the 2nd plate's own Rollcage
    // COPY (build item id 67, a pure-translation duplicate of id 50 used
    // to lay out the 2 plates side by side) rather than id 50 itself, so
    // the frogs land in the same world frame as everything else.
    "Driver.stl", "Driver wheel.stl",
    "Codriver.stl", "Codriver book.stl",
  ];
  // Re-extracted from an updated "all options rollcage.3mf" (2026-09-15) --
  // the 253-15 2-piece tube ("253-15 left/right upper/lower.stl") and its 8
  // 2pc gussets plus 2 side gussets weren't actually intersecting the door
  // bar/each other correctly; the user fixed the positions directly in CAD.
  // Same MASTER_OFFSET pipeline (freshly recalibrated), no Z_FIXUPS entry,
  // no new filenames (all already in the PARTS list above) -- just updated
  // bytes, hence the CAGE_PARTS_VERSION bump. Same 2 recurring left/right
  // mislabelings as the 2026-09-14 batch (one "side gusset" and the
  // duplicate-named "upper front" gusset) -- resolved the same way, by
  // Y-sign against "253-15 Left/Right.stl", not the source labels.
  // "253-15 gusset right upper rear.stl" got one more small (~1mm) touch-up
  // in a same-day follow-up 3mf save -- re-extracted the same way, another
  // CAGE_PARTS_VERSION bump.

  // Same verified Z-fixups as cage_assembly.html (derived from
  // "253-3 rollcage.3mf" -- see that file's comment for how these were measured).
  const Z_FIXUPS = {
    "Transverse member.stl": 104.91, "Left backstay.stl": 55.62, "Right backstay.stl": 55.10,
    "Main diagonal  1-  253-7.stl": 9.06, "Main diagonal  2-  253-7.stl": 9.06,
    "Rear diagonal 1.stl": 57.91, "Rear diagonal 2.stl": 58.60,
    "Roof bar 1.stl": 105.45, "Roof bar 2.stl": 105.45,
    "Left door bar 1-  253-9.stl": 7.84, "Left door bar 2-  253-9.stl": 8.17,
    "Right door bar 1-  253-9.stl": 8.17, "Right door bar 2-  253-9.stl": 7.84,
    "253-15 Left.stl": 3.61, "253-15 Right.stl": 4.38,
    "253-18.stl": 57.41, "Dash bar 253-29.stl": 55.88,
    "Sill bar Left.stl": 4.91, "Sill bar Right.stl": 4.91,
    "Foot front left.stl": -1.61, "Foot front right.stl": -2.61,
    "Foot main rollbar left.stl": -1.61, "Foot main rollbar right.stl": -2.61,
    "Foot rear left.stl": 49.54, "Foot rear right.stl": 49.54,
  };

  const GHOST_COLOR = 0x555a60;
  const GHOST_OPACITY = 0.35;

  // Mounting feet: 253-54 (multiplane box) has no modeled geometry of its
  // own yet, so each location also gets a small procedural cube (matching
  // the real plate file's own footprint/position) that app.js can light up
  // instead of the flat plate when that design is chosen for that foot --
  // see createFootCubes() and the "virtualFile" keys below, which aren't
  // real files under cage_parts/ at all.
  // hingeFace says which Z face of the plate mesh's own bounding box the
  // 253-53 double-plane should fold from -- "top" for the front/main-hoop
  // feet, whose mesh is a genuinely thin flat plate (their top face reads
  // as the plate's own upper surface). The backstay feet's mesh is not a
  // thin plate at all: it's a tapered bracket, wide flat mounting face at
  // the bottom narrowing to a neck at the top where the tube lands -- so
  // "top" there is the narrow neck, nowhere near the actual plate edge,
  // and the fold must anchor at "bottom" (the wide face) instead.
  const FOOT_LOCATIONS = [
    { row: "front_left", plateFile: "Foot front left.stl", hingeFace: "top" },
    { row: "front_right", plateFile: "Foot front right.stl", hingeFace: "top" },
    { row: "main_hoop_left", plateFile: "Foot main rollbar left.stl", hingeFace: "top" },
    { row: "main_hoop_right", plateFile: "Foot main rollbar right.stl", hingeFace: "top" },
    // The backstay feet's plate isn't flat/horizontal like the others -- it's
    // tilted to sit perpendicular to the backstay tube's own lean, so its
    // fold geometry is derived from the plate's own tilt (see
    // plateTiltInPlane) rather than a world-axis-aligned bounding box.
    { row: "backstay_left", plateFile: "Foot rear left.stl", hingeFace: "tilted", tubeFile: "Left backstay.stl" },
    { row: "backstay_right", plateFile: "Foot rear right.stl", hingeFace: "tilted", tubeFile: "Right backstay.stl" },
  ];
  function footCubeFile(row) { return "Foot cube " + row + ".virtual"; }
  // Parts drawn here rather than loaded (see createGeneratedParts): every
  // junction gusset joining 2 tubes, the 2-bar build of 253-15 and 253-9's
  // bend bars' one-piece gusset -- from gusset_data.js (tools/build-
  // gussets.mjs: where each sits, worked out from the tubes it joins), so
  // each can be drawn at the size entered and against whichever door bar is
  // there (see setGussets).
  const GUSSET_DATA = window.CAGE_GUSSET_DATA || { plates: {}, pieces: {}, side: {}, bend: {}, scaled: {} };
  const PIECE_FILES = Object.keys(GUSSET_DATA.pieces).flatMap((side) => ["253-15 " + side + " lower.stl", "253-15 " + side + " upper.stl"]);
  const bendGussetFile = (side, bends, curved) => "Door bar gusset 253-9 " + (bends === "2" ? "2 bends" : "1 bend") + " " + (curved ? "curved" : "straight") + " " + side + ".stl";
  const BEND_GUSSET_FILES = Object.keys(GUSSET_DATA.bend).flatMap((side) => ["1", "2"].flatMap((b) => [bendGussetFile(side, b, false), bendGussetFile(side, b, true)]));
  // 253-31 built as a taco gusset (bent sheet metal) instead of a tube
  // ("tri", see tools/build-gussets.mjs): the corner triangle it closes.
  const TRI_FILES = Object.keys(GUSSET_DATA.tri || {});
  // Drawn bars ("bars"): the dash's transverse X and the OEM (square) dash bar.
  const BAR_FILES = Object.keys(GUSSET_DATA.bars || {});
  const GENERATED_FILES = Object.keys(GUSSET_DATA.plates).concat(Object.keys(GUSSET_DATA.side), PIECE_FILES, BEND_GUSSET_FILES, TRI_FILES, BAR_FILES);
  // The WRC27 cage's own parts (drawn here, see updateWrc27): a middle hoop
  // -- the main rollbar's shape leaning WRC27_LEAN degrees forward, its top
  // crossing the middle of 253-14's V -- 253-14 cut in half bars on each side
  // of it, and a V from where they cross it to the windshield bar's middle.
  const WRC27_HOOP = "WRC27 middle hoop.stl";
  const WRC27_LEAN = 0; // (degrees forward, measured on the hoop's own legs: vertical)
  const wrc27Bar = (kind, side) => "WRC27 " + kind + " " + side + ".stl";
  const WRC27_BARS = ["left", "right"].flatMap((s) => [wrc27Bar("253-14 front", s), wrc27Bar("253-14 rear", s), wrc27Bar("front V", s)]);
  // (its own feet: the main rollbar's plates, moved under its legs)
  const wrc27Foot = (side) => "Foot WRC27 middle hoop " + side + ".stl";
  // (and the main hoop foot's other designs' parts -- 253-53's second plane, 253-54's box,
  // 253-55/56's step -- copied under it too: see footExtraFiles)
  const WRC27_FOOT_ROW = (side) => "wrc27_middle_hoop_" + side;
  // Its gussets (tacos), each side: where the middle hoop meets the
  // lateral (2 in the roof's plane, 2 in the side's), where it crosses
  // 253-14 (1, behind it), and at the V tips, outside each bar: the front V's on the
  // windshield bar, 253-14's on the main hoop's front and 253-22's on its back;
  // the roof's front corner gusset as 2, one each side of 253-14's front bar
  // (in place of the one across the corner), and 253-7's top, one each side
  // of the diagonal (toward the hoop's top, and down its leg).
  const WRC27_GUSSETS = ["left", "right"].flatMap((s) => ["lateral roof front", "lateral roof rear", "lateral side front", "lateral side rear", "crossing rear", "front V tip", "253-14 tip", "253-22 tip",
    "roof corner outer", "roof corner inner", "253-7 top across", "253-7 top leg"]
    .map((k) => "WRC27 gusset " + k + " " + s + ".stl"));
  const WRC27_FOOT_EXTRAS = ["left", "right"].flatMap((side) => [footCubeFile, doublePlaneFile, rockerBaseFile, rockerFoldFile].map((f) => [f("main_hoop_" + side), f(WRC27_FOOT_ROW(side))]));
  const WRC27_FILES = new Set([WRC27_HOOP].concat(WRC27_BARS, [wrc27Foot("left"), wrc27Foot("right")], WRC27_GUSSETS, WRC27_FOOT_EXTRAS.map((x) => x[1])));
  // 253-33 (drawn here too, see update253_33): each side's short bar from
  // the front lateral's bend across to 253-15.
  const BAR_33_FILES = ["253-33 left.stl", "253-33 right.stl"];
  // 253-15's optional top gusset: in the narrow angle between 253-15 and the
  // front lateral's windscreen pillar, where they meet at the top.
  const TOP_15_GUSSETS = ["253-15 gusset top left.stl", "253-15 gusset top right.stl"];
  // (placed from the cage as drawn, after the angles: left out of their deformation)
  const DERIVED_FILES = new Set([...WRC27_FILES, ...BAR_33_FILES, ...TOP_15_GUSSETS]);
  // (the drawn gussets' designs and sizes, as setGussets last had them)
  let gussetSpec = { sizes: {}, designs: {} };
  // 253-53 (double plane plate) similarly has no modeled geometry of its
  // own -- it reuses the real base plate PLUS a duplicate of that same
  // plate, rotated 90 degrees about Y so it stands as a second plane
  // (vertical, for the front feet) folded out toward the exterior side of
  // the car, forming an L-bracket with the original flat plate.
  function doublePlaneFile(row) { return "Foot double-plane " + row + ".virtual"; }
  // 253-55/56 (multiplane rocker plate) is a second 253-53 (double-plane)
  // step, duplicated and shifted up (to sit at the top of the first fold)
  // and out (by the plate's own width, along the same exterior axis the
  // fold itself offsets along) -- so the duplicated base plate lands as the
  // horizontal "tread" between the two folds' vertical "risers", forming a
  // staircase profile.
  function rockerBaseFile(row) { return "Foot rocker base " + row + ".virtual"; }
  function rockerFoldFile(row) { return "Foot rocker fold " + row + ".virtual"; }

  let scene, camera, renderer, wrap;
  let target, radius, theta, phi, roll;
  const meshes = {}; // filename -> THREE.Mesh
  const ghostFiles = new Set(); // files applyState() last drew as dim ghosts (see snapshot())
  const litFiles = new Set(); // files applyState() last drew in color (see stressGeometry())
  let loadedCount = 0;
  let onReadyCbs = [];
  let ready = false;
  let partClickCb = null;
  // (While set, a click picks a point on a tube instead -- see pickSurface.)
  let surfaceClickCb = null, pickSurface = null;
  function onSurfaceClick(cb) { surfaceClickCb = cb; }
  let partDoubleClickCb = null;
  let partHoverCb = null;
  // Re-runs the hover hit-test at the cursor's last position -- set up in
  // init() (it needs the renderer/raycaster). See refreshHover().
  let rehover = null;
  let attachOrbit = null; // set by init: (canvas) => that canvas also turns the camera

  function colorToRGB(color) {
    const c = new THREE.Color(color);
    return [c.r, c.g, c.b];
  }

  function parseBinarySTL(buf) {
    const dv = new DataView(buf);
    const triCount = dv.getUint32(80, true);
    const positions = new Float32Array(triCount * 9);
    let offset = 84;
    for (let i = 0; i < triCount; i++) {
      offset += 12;
      for (let j = 0; j < 9; j++) { positions[i * 9 + j] = dv.getFloat32(offset, true); offset += 4; }
      offset += 2;
    }
    return positions;
  }

  // Z is "up" in this model's own coordinates (Z = real-world height, per
  // the STL data -- see the Z_FIXUPS comment above), not the three.js
  // default of Y. So phi orbits around Z here (phi=0 looks straight down
  // from above, phi=90deg is a level side view), giving a proper top-down
  // isometric-style default with the feet planted at the bottom of the
  // screen, instead of the cage appearing to lie on its side.
  function updateCamera() {
    camera.position.set(
      target.x + radius * Math.sin(phi) * Math.cos(theta),
      target.y + radius * Math.sin(phi) * Math.sin(theta),
      target.z + radius * Math.cos(phi)
    );
    const viewDir = target.clone().sub(camera.position).normalize();
    camera.up.copy(new THREE.Vector3(0, 0, 1).applyAxisAngle(viewDir, roll));
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
  }

  function fitCamera() {
    const box = new THREE.Box3();
    let any = false;
    Object.values(meshes).forEach((m) => { m.updateMatrixWorld(true); box.expandByObject(m); any = true; });
    if (!any || box.isEmpty()) return;
    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    target.copy(sphere.center);
    radius = sphere.radius * 2.3;
    updateCamera();
  }

  function init(container) {
    if (scene) return; // idempotent
    wrap = container;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(DEFAULT_BACKGROUND);
    camera = new THREE.PerspectiveCamera(45, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 100000);
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.95));
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.5);
    dirLight.position.set(1, 1, 1);
    scene.add(dirLight);

    target = new THREE.Vector3(190, 155, 55);
    radius = 500; theta = Math.PI / 4; phi = Math.PI / 4; roll = 0;
    updateCamera();

    let dragging = false, lastX = 0, lastY = 0, dragButton = 0;
    let downX = 0, downY = 0, moved = false;
    // Single vs double click/tap disambiguation, shared by mouse and touch
    // below -- a native dblclick event would fire ALONGSIDE two separate
    // click cycles (double-firing the single-click jump-to-section action
    // too), so this is done by hand instead: a click is held back for
    // CLICK_WINDOW_MS in case a second one lands nearby in time, in which
    // case it's treated as a double and the pending single is cancelled.
    const CLICK_WINDOW_MS = 350;
    let pendingClickTimer = null;
    let lastClickTime = 0, lastClickX = 0, lastClickY = 0;
    function registerClick(clientX, clientY) {
      // (Picking a point -- a custom load test's: every click goes there, at once.)
      if (surfaceClickCb) { surfaceClickCb(pickSurface(clientX, clientY)); return; }
      const now = performance.now();
      const isDouble = now - lastClickTime < CLICK_WINDOW_MS && Math.abs(clientX - lastClickX) < 12 && Math.abs(clientY - lastClickY) < 12;
      lastClickTime = isDouble ? 0 : now; // consumed so a 3rd rapid click doesn't chain into another "double"
      lastClickX = clientX;
      lastClickY = clientY;
      if (isDouble) {
        if (pendingClickTimer) { clearTimeout(pendingClickTimer); pendingClickTimer = null; }
        pickPart({ clientX, clientY }, true);
      } else {
        pendingClickTimer = setTimeout(() => {
          pendingClickTimer = null;
          pickPart({ clientX, clientY }, false);
        }, CLICK_WINDOW_MS);
      }
    }
    function startMouse(e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY; dragButton = e.button;
      downX = e.clientX; downY = e.clientY; moved = false;
    }
    renderer.domElement.addEventListener("mousedown", startMouse);
    window.addEventListener("mouseup", (e) => {
      dragging = false;
      // A plain left click that didn't drag (rotate/pan) selects whichever
      // part is under the cursor -- see registerClick for what single vs
      // double actually does.
      if (!moved && dragButton === 0 && e.target === renderer.domElement) registerClick(e.clientX, e.clientY);
    });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      if (Math.abs(e.clientX - downX) > 4 || Math.abs(e.clientY - downY) > 4) moved = true;
      lastX = e.clientX; lastY = e.clientY;
      if (dragButton === 2 || e.shiftKey) {
        const panSpeed = radius * 0.0015;
        const camDir = new THREE.Vector3(); camera.getWorldDirection(camDir);
        const up = camera.up.clone();
        const rightVec = new THREE.Vector3().crossVectors(camDir, up).normalize();
        target.addScaledVector(rightVec, -dx * panSpeed);
        target.addScaledVector(up, dy * panSpeed);
      } else {
        theta -= dx * 0.005;
        phi -= dy * 0.005; // unclamped: a full 360 deg vertical orbit, matching the unclamped horizontal orbit
      }
      updateCamera();
    });
    // Touch equivalents of the mouse handlers above, for phones/tablets --
    // none of the mouse listeners fire for touch input at all, so without
    // this the canvas was completely inert on a touchscreen. Follows the
    // common mobile 3D-viewer convention rather than adding mode-switch
    // buttons: one finger drags to rotate (like a plain left-drag), two
    // fingers pinch to zoom and drag to pan together (combining wheel-zoom
    // and shift-drag-pan into a single gesture, since a phone has no
    // separate shift/right-click input), and a one-finger tap that didn't
    // drag selects a part (like a plain left-click).
    let touchMode = null; // "rotate" | "pan-zoom" | null
    let tLastX = 0, tLastY = 0, tDownX = 0, tDownY = 0, tMoved = false, tPinchDist = 0;
    function touchDist(t0, t1) { return Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY); }
    function touchMid(t0, t1) { return { x: (t0.clientX + t1.clientX) / 2, y: (t0.clientY + t1.clientY) / 2 }; }
    // other: a touch on another canvas (the load test's comparison view),
    // which turns this camera but never selects a part.
    function startTouch(e, other) {
      if (e.touches.length === 1) {
        touchMode = "rotate";
        tLastX = tDownX = e.touches[0].clientX;
        tLastY = tDownY = e.touches[0].clientY;
        tMoved = !!other;
      } else if (e.touches.length >= 2) {
        touchMode = "pan-zoom";
        tPinchDist = touchDist(e.touches[0], e.touches[1]);
        const mid = touchMid(e.touches[0], e.touches[1]);
        tLastX = mid.x; tLastY = mid.y;
        tMoved = true; // a 2-finger gesture never counts as a tap-to-select
      }
      e.preventDefault();
    }
    renderer.domElement.addEventListener("touchstart", (e) => startTouch(e, false), { passive: false });
    window.addEventListener("touchmove", (e) => {
      if (!touchMode) return;
      if (touchMode === "rotate" && e.touches.length === 1) {
        const t = e.touches[0];
        const dx = t.clientX - tLastX, dy = t.clientY - tLastY;
        if (Math.abs(t.clientX - tDownX) > 4 || Math.abs(t.clientY - tDownY) > 4) tMoved = true;
        tLastX = t.clientX; tLastY = t.clientY;
        theta -= dx * 0.005;
        phi -= dy * 0.005;
        updateCamera();
      } else if (touchMode === "pan-zoom" && e.touches.length >= 2) {
        const dist = touchDist(e.touches[0], e.touches[1]);
        const mid = touchMid(e.touches[0], e.touches[1]);
        if (tPinchDist > 0) radius = Math.max(10, Math.min(5000, radius * (tPinchDist / dist)));
        const dx = mid.x - tLastX, dy = mid.y - tLastY;
        const panSpeed = radius * 0.0015;
        const camDir = new THREE.Vector3(); camera.getWorldDirection(camDir);
        const up = camera.up.clone();
        const rightVec = new THREE.Vector3().crossVectors(camDir, up).normalize();
        target.addScaledVector(rightVec, -dx * panSpeed);
        target.addScaledVector(up, dy * panSpeed);
        tPinchDist = dist; tLastX = mid.x; tLastY = mid.y;
        updateCamera();
      }
      e.preventDefault();
    }, { passive: false });
    window.addEventListener("touchend", (e) => {
      if (touchMode === "rotate" && !tMoved && e.changedTouches.length === 1) {
        const t = e.changedTouches[0];
        registerClick(t.clientX, t.clientY);
      }
      if (e.touches.length === 0) {
        touchMode = null;
      } else if (e.touches.length === 1) {
        // Lifting one finger of a 2-finger pan/zoom -- restart as a plain
        // 1-finger rotate from here, but don't let this final finger's
        // eventual lift-off count as a fresh tap (the gesture as a whole
        // already moved the camera).
        touchMode = "rotate";
        tLastX = tDownX = e.touches[0].clientX;
        tLastY = tDownY = e.touches[0].clientY;
        tMoved = true;
      }
    });

    const raycaster = new THREE.Raycaster();
    // Where along a bar a click landed, as a 0-1 fraction of meshAxisBounds'
    // own range. app.js uses this to tell which end/weld-point of a multi-
    // point bar a double-click meant, rather than just knowing which file
    // was clicked.
    function axisFraction(mesh, point) {
      const b = meshAxisBounds(mesh);
      const span = b.max - b.min;
      return span > 1e-6 ? (point[b.axis] - b.min) / span : 0.5;
    }
    // Shared by click/double-click and hover below -- finds whichever
    // visible mesh (if any) is under clientX/clientY and how far along its
    // own axis the hit landed.
    // forHover: also the load test's drawing (its bars named, not clicked).
    function raycastPart(clientX, clientY, forHover) {
      const rect = renderer.domElement.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(mouse, camera);
      if (stressGroup) return forHover && stressPick ? stressPick(raycaster) : null;
      const visibleMeshes = Object.values(meshes).filter((m) => m.visible);
      const hits = raycaster.intersectObjects(visibleMeshes);
      if (!hits.length) return null;
      const hitMesh = hits[0].object;
      const file = Object.keys(meshes).find((f) => meshes[f] === hitMesh);
      return file ? { file, frac: axisFraction(hitMesh, hits[0].point) } : null;
    }
    // The exact point under the cursor on a tube of the cage as drawn (lit,
    // even while the load test's own drawing hides it): { file, point } in
    // mm, the same axes as stressGeometry -- or null.
    pickSurface = (clientX, clientY) => {
      const rect = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), camera);
      const tubes = [...litFiles].filter((f) => meshes[f] && !/gusset|^Foot |\.virtual$|^(Driver|Codriver)/i.test(f)).map((f) => meshes[f]);
      const hit = raycaster.intersectObjects(tubes)[0];
      if (!hit) return null;
      const file = Object.keys(meshes).find((f) => meshes[f] === hit.object);
      return file ? { file, point: [hit.point.x * 10, hit.point.y * 10, hit.point.z * 10] } : null;
    };
    function pickPart(e, isDouble) {
      const cb = isDouble ? partDoubleClickCb : partClickCb;
      if (!cb) return;
      const hit = raycastPart(e.clientX, e.clientY);
      if (hit) cb(hit.file, hit.frac);
    }
    // Hover: lets app.js show a tooltip naming the exact weld/junction
    // point a click would land on, so a bar's several points can be told
    // apart before committing to a double-click. Only fires when not
    // dragging (rotate/pan) and the cursor is actually over the canvas --
    // reuses the identical hit-test click uses, so the tooltip and a
    // subsequent click always agree.
    let lastPointer = null; // the cursor's last position over the canvas
    renderer.domElement.addEventListener("mousemove", (e) => {
      lastPointer = { x: e.clientX, y: e.clientY };
      if (dragging || !partHoverCb) return;
      const hit = raycastPart(e.clientX, e.clientY, true);
      partHoverCb(hit ? hit.file : null, hit ? hit.frac : null, e.clientX, e.clientY);
    });
    renderer.domElement.addEventListener("mouseleave", () => {
      lastPointer = null;
      if (partHoverCb) partHoverCb(null, null, 0, 0);
    });
    rehover = () => {
      if (!lastPointer || dragging || !partHoverCb) return;
      const hit = raycastPart(lastPointer.x, lastPointer.y, true);
      partHoverCb(hit ? hit.file : null, hit ? hit.frac : null, lastPointer.x, lastPointer.y);
    };
    renderer.domElement.addEventListener("contextmenu", (e) => e.preventDefault());
    function onWheel(e) {
      radius = Math.max(10, Math.min(5000, radius * (e.deltaY > 0 ? 1.1 : 0.9)));
      updateCamera();
      e.preventDefault();
    }
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
    // The same rotate / pan / zoom from another canvas showing this camera's
    // view (the load test's comparison view): moving either moves both.
    // pick(raycaster, the view's camera): its bar under the cursor, named by
    // the hover callback with view "compare".
    attachOrbit = (el, pick) => {
      el.addEventListener("mousedown", startMouse);
      if (pick) {
        el.addEventListener("mousemove", (e) => {
          if (dragging || !partHoverCb) return;
          const rect = el.getBoundingClientRect();
          raycaster.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), pick.camera());
          const hit = pick.at(raycaster);
          partHoverCb(hit ? hit.file : null, hit ? hit.frac : null, e.clientX, e.clientY, "compare");
        });
        el.addEventListener("mouseleave", () => { if (partHoverCb) partHoverCb(null, null, 0, 0, "compare"); });
      }
      el.addEventListener("touchstart", (e) => startTouch(e, true), { passive: false });
      el.addEventListener("wheel", onWheel, { passive: false });
      el.addEventListener("contextmenu", (e) => e.preventDefault());
    };

    window.addEventListener("resize", resize);

    PARTS.forEach((file) => {
      fetch("cage_parts/" + encodeURIComponent(file) + "?v=" + CAGE_PARTS_VERSION).then((r) => {
        if (!r.ok) throw new Error(r.status + " for " + file);
        return r.arrayBuffer();
      }).then((buf) => {
        let positions = parseBinarySTL(buf);
        // The front rollbar's angles reshape the laterals (frontLegShift) --
        // cut their long triangles into short slices up the height so the
        // rounded bends follow.
        if (/^Front (left|right) lateral/.test(file)) {
          let lo = Infinity, hi = -Infinity;
          for (let i = 2; i < positions.length; i += 3) { lo = Math.min(lo, positions[i]); hi = Math.max(hi, positions[i]); }
          if (hi - lo > 10) positions = subdivideAlongAxis(positions, 2, Math.ceil((hi - lo) / 2));
        }
        // (253-9's X bars, straight end to end, can be bent outward at their
        // crossing -- doorProfile: the same, along the car.)
        if (/^(Left|Right) door bar [12]-  253-9\.stl$/.test(file)) {
          let lo = Infinity, hi = -Infinity;
          for (let i = 0; i < positions.length; i += 3) { lo = Math.min(lo, positions[i]); hi = Math.max(hi, positions[i]); }
          if (hi - lo > 10) positions = subdivideAlongAxis(positions, 0, Math.ceil((hi - lo) / 2));
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        const ghostColors = new Float32Array(positions.length);
        const [gr, gg, gb] = colorToRGB(GHOST_COLOR);
        for (let i = 0; i < ghostColors.length; i += 3) { ghostColors[i] = gr; ghostColors[i + 1] = gg; ghostColors[i + 2] = gb; }
        geometry.setAttribute("color", new THREE.BufferAttribute(ghostColors, 3));
        geometry.computeVertexNormals();
        const material = new THREE.MeshStandardMaterial({
          color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide,
          transparent: true, opacity: GHOST_OPACITY,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.userData.rawPositions = positions;
        mesh.userData.basePositions = positions; // undeformed current variant (see applyMainHoopLean)
        mesh.userData.geometryVariant = null;
        const dz = Z_FIXUPS[file] || 0;
        if (dz) mesh.position.z = dz;
        scene.add(mesh);
        meshes[file] = mesh;
      }).catch((e) => {
        console.error("CageView: failed to load", file, e);
      }).finally(() => {
        loadedCount++;
        if (loadedCount === PARTS.length) {
          createFootExtras();
          createGeneratedParts();
          createHaloParts();
          createWrc27Parts();
          ready = true;
          fitCamera();
          onReadyCbs.forEach((cb) => cb());
          onReadyCbs = [];
        }
      });
    });

    // The gussets and 253-15 pieces drawn rather than loaded (see
    // GENERATED_FILES), at their default size and the X door bar's
    // junction until setGussets says otherwise.
    function createGeneratedParts() {
      GENERATED_FILES.forEach((file) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(generatedPositions(file, {}), 3));
        geometry.computeVertexNormals();
        addProceduralPart(file, geometry, new THREE.Vector3());
        meshes[file].userData.genKey = "{}";
      });
    }

    // The WRC27 cage's parts (see WRC27_FILES): the middle hoop as many
    // vertices as the main rollbar, each bar a straight tube -- placed by
    // updateWrc27, from the cage as drawn.
    function createWrc27Parts() {
      const main = meshes["Main rollbar.stl"];
      if (!main) return;
      const hoop = new THREE.BufferGeometry();
      hoop.setAttribute("position", new THREE.BufferAttribute(new Float32Array(main.geometry.attributes.position.array.length), 3));
      if (main.geometry.index) hoop.setIndex(main.geometry.index.clone());
      addProceduralPart(WRC27_HOOP, hoop, new THREE.Vector3());
      WRC27_BARS.forEach((file) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(tubePositions(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0), 2.5), 3));
        addProceduralPart(file, g, new THREE.Vector3());
      });
      ["left", "right"].forEach((side) => {
        const plate = meshes["Foot main rollbar " + side + ".stl"];
        if (!plate) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(plate.geometry.attributes.position.array.length), 3));
        if (plate.geometry.index) g.setIndex(plate.geometry.index.clone());
        addProceduralPart(wrc27Foot(side), g, new THREE.Vector3());
      });
      WRC27_FOOT_EXTRAS.forEach(([src, file]) => {
        const m = meshes[src];
        if (m) addProceduralPart(file, m.geometry.clone(), m.position, m.quaternion);
      });
      const tri = [new THREE.Vector3(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)];
      WRC27_GUSSETS.forEach((file) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(prismPositions(tri, new THREE.Vector3(0, 0, 1), 1), 3));
        addProceduralPart(file, g, new THREE.Vector3());
      });
      updateWrc27();
      BAR_33_FILES.forEach((file) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(tubePositions(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0), 2), 3));
        addProceduralPart(file, g, new THREE.Vector3());
      });
      TOP_15_GUSSETS.forEach((file) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(prismPositions([new THREE.Vector3(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)], new THREE.Vector3(0, 0, 1), 1), 3));
        addProceduralPart(file, g, new THREE.Vector3());
      });
      update253_33();
    }

    // A halo cage's parts, from the front laterals: the halo -- one U over
    // the roof, from the main rollbar along each lateral's roof run, a 90 deg
    // bend at each front corner (HALO_BEND_R) and across the windshield, its
    // middle where the windshield transverse bar's is (HALO_CUT_X) -- drawn
    // in 2 halves meeting in line at the car's middle ("Halo left/right");
    // and the front pillars ("Halo pillar ..."): each lateral's foot and
    // upright, a bend (HALO_BEND_R, as the halo's) where the lateral's own
    // lower bend is, then straight up to the halo's side, welded onto it
    // just behind its bend (HALO_PILLAR_GAP) -- the bends on the outside of
    // the pillars, unlike a 253-3's laterals running on into the roof -- or
    // where setHaloPillars says along the halo (haloCurves). Each
    // lateral clipped at a plane across it, so the cuts are clean; app.js
    // shows them only for a halo cage, in place of the laterals and the
    // transverse bar. (cm, as the meshes)
    let HALO_CUT_X = 144;
    const HALO_BEND_R = 12;
    function createHaloParts() {
      const tm = meshes["Transverse member.stl"];
      if (tm) {
        const tp = tm.userData.basePositions;
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < tp.length; i += 3) { lo = Math.min(lo, tp[i] + tm.position.x); hi = Math.max(hi, tp[i] + tm.position.x); }
        if (isFinite(lo)) HALO_CUT_X = (lo + hi) / 2;
      }
      const src = { left: meshes["Front left lateral.stl"], right: meshes["Front right lateral.stl"] };
      if (!src.left || !src.right) return;
      // A lateral's cross-section at X (world): its centre and radius, from
      // where its triangles' edges cross the plane (its long straight runs
      // have vertices only at their ends). (low: z at most this -- where the
      // plane cuts the tube twice, the lower one)
      const section = (m, X, zmax = Infinity) => {
        const pos = m.userData.rawPositions, o = m.position, XC = X - o.x, pts = [];
        for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) {
          const a = i + 3 * k, b = i + 3 * ((k + 1) % 3);
          if ((pos[a] - XC) * (pos[b] - XC) >= 0 || pos[a] === pos[b]) continue;
          const f = (XC - pos[a]) / (pos[b] - pos[a]);
          const p = new THREE.Vector3(X, pos[a + 1] + f * (pos[b + 1] - pos[a + 1]) + o.y, pos[a + 2] + f * (pos[b + 2] - pos[a + 2]) + o.z);
          if (p.z <= zmax) pts.push(p);
        }
        if (pts.length < 6) return null;
        const c = pts.reduce((t, p) => t.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
        return { c, r: pts.reduce((t, p) => t + p.distanceTo(c), 0) / pts.length };
      };
      const XF = HALO_CUT_X, XS = XF + HALO_BEND_R;
      const S = { left: section(src.left, XS), right: section(src.right, XS) };
      if (!S.left || !S.right) return;
      const r = Math.min(S.left.r, S.right.r), ym = (S.left.c.y + S.right.c.y) / 2;
      ["left", "right"].forEach((side) => {
        const m = src[side], pos = m.userData.rawPositions, o = m.position;
        const sg = S[side].c.y < ym ? 1 : -1; // (inward, across the car)
        // (the triangles where f <= 0, cut where f = 0 -- f linear: a plane)
        const clipBy = (f) => {
          const out = [];
          const inside = (v) => f(v) <= 0;
          for (let i = 0; i < pos.length; i += 9) {
            const tri = [[pos[i], pos[i + 1], pos[i + 2]], [pos[i + 3], pos[i + 4], pos[i + 5]], [pos[i + 6], pos[i + 7], pos[i + 8]]];
            const poly = [];
            for (let k = 0; k < 3; k++) {
              const a = tri[k], b = tri[(k + 1) % 3];
              const ia = inside(a), ib = inside(b);
              if (ia) poly.push(a);
              if (ia !== ib) { const fa = f(a), t = fa / (fa - f(b)); poly.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]); }
            }
            for (let k = 1; k + 1 < poly.length; k++) out.push(...poly[0], ...poly[k], ...poly[k + 1]);
          }
          return out;
        };
        // (keepRear: behind the plane at X; else ahead of it)
        const clipAt = (X, keepRear) => clipBy((v) => (keepRear ? X - o.x - v[0] : v[0] - (X - o.x)));
        const local = (pts) => pts.map((p) => p.clone().sub(o));
        // (Its triangles facing out or in, as the lateral's -- a mirrored
        // STL's face the other way: Part 9 finds a tube's axis by moving its
        // surface in by its radius, one way for the whole mesh.)
        const facing = (arr, axisAt) => {
          let t = 0;
          for (let i = 0; i + 8 < arr.length; i += 9 * 37) {
            const a = new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]), b = new THREE.Vector3(arr[i + 3], arr[i + 4], arr[i + 5]), c = new THREE.Vector3(arr[i + 6], arr[i + 7], arr[i + 8]);
            const n = b.clone().sub(a).cross(c.clone().sub(a)), g = a.clone().add(b).add(c).multiplyScalar(1 / 3);
            const ax = axisAt(g);
            if (ax) t += Math.sign(n.dot(g.clone().sub(ax)));
          }
          return t >= 0 ? 1 : -1;
        };
        // (the lateral's roof run, behind XS: its axis at a point is its section there)
        const roofAxis = (g) => { const sc = section(m, g.x + o.x); return sc ? sc.c.clone().sub(o) : null; };
        const want = facing(Array.from(clipAt(XS + 10, true)).slice(0, 9 * 37 * 40), roofAxis);
        const matched = (arr, axisAt) => {
          if (facing(arr, axisAt) === want) return arr;
          const out = arr.slice();
          for (let i = 0; i + 8 < out.length; i += 9) for (let k = 0; k < 3; k++) { const t = out[i + 3 + k]; out[i + 3 + k] = out[i + 6 + k]; out[i + 6 + k] = t; }
          return out;
        };
        // (a swept path's axis near a point: its nearest path point)
        const nearestOn = (pts) => (g) => pts.reduce((b, p) => (p.distanceTo(g) < b.distanceTo(g) ? p : b), pts[0]);
        // The halo's half: its side (the lateral's roof run behind XS), the
        // bend, and on across the windshield to the car's middle.
        const s0 = S[side].c, cc = new THREE.Vector3(XS, s0.y + sg * HALO_BEND_R, s0.z);
        const path = [];
        for (let k = 0; k <= 12; k++) {
          const t = (k / 12) * Math.PI / 2;
          path.push(new THREE.Vector3(cc.x - HALO_BEND_R * Math.sin(t), cc.y - sg * HALO_BEND_R * Math.cos(t), s0.z));
        }
        const c1 = path[path.length - 1], mid = new THREE.Vector3(c1.x, ym, s0.z);
        const uPath = local(path.concat(straightPoints(c1, mid, 3).slice(1)));
        const halo = clipAt(XS, true).concat(matched(Array.from(sweepPositions(uPath, r, false, true)), nearestOn(uPath)));
        // The pillar: the lateral's foot and upright, then a bend where the
        // lateral's lower bend is (the corner C where its upright's line and
        // its windscreen run's line meet), and straight up to the halo -- one straight run from the bend, no kink. (local coordinates)
        let zmin = Infinity, xmin = Infinity;
        for (let i = 0; i < pos.length; i += 3) { zmin = Math.min(zmin, pos[i + 2]); xmin = Math.min(xmin, pos[i]); }
        const sectionZ = (Z) => {
          const pts = [];
          for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) {
            const a = i + 3 * k, b = i + 3 * ((k + 1) % 3);
            if ((pos[a + 2] - Z) * (pos[b + 2] - Z) >= 0) continue;
            const f = (Z - pos[a + 2]) / (pos[b + 2] - pos[a + 2]);
            pts.push(new THREE.Vector3(pos[a] + f * (pos[b] - pos[a]), pos[a + 1] + f * (pos[b + 1] - pos[a + 1]), Z));
          }
          return pts.length < 6 ? null : pts.reduce((t, p) => t.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
        };
        const u0 = sectionZ(zmin + 8), u1 = sectionZ(zmin + 30);
        const w0 = section(m, xmin + o.x + 16), w1 = section(m, xmin + o.x + 40);
        // (the windscreen run's line, up it: what the A-pillar gusset is modeled on)
        if (w0 && w1) lateralPillarLine[side] = { p: w0.c.clone(), up: w1.c.clone().sub(w0.c).normalize() };
        // The halo's axis on this side (world), by the distance along it from
        // the middle of its front bend: + across the windshield (to the car's
        // middle), - back along its side (to the main rollbar).
        const HB = (HALO_BEND_R * Math.PI) / 4; // (half the bend's length)
        const curve = [];
        let s = -HB;
        const sidePts = [];
        for (let X = XS + 4; ; X += 4) { const c = section(m, X); if (!c) break; sidePts.push(c.c); }
        sidePts.forEach((p, i) => { s -= p.distanceTo(i ? sidePts[i - 1] : path[0]); curve.unshift({ s, p }); });
        path.concat([mid]).forEach((p, i, l) => { if (i) s += p.distanceTo(l[i - 1]); else s = -HB; curve.push({ s, p: p.clone() }); });
        haloCurves[side] = { pts: curve, bendEnd: -HB };
        // (at: the distance along the halo, cm, as haloCurves counts it)
        const buildPillar = (at) => {
          const jP = haloPointAt(side, at);
          if (!(u0 && u1 && w0 && w1 && jP)) return [];
          const t1 = u1.clone().sub(u0).normalize(), p2 = w0.c.clone().sub(o), t2 = w1.c.clone().sub(o).sub(p2).normalize();
          // (the point on the upright's line nearest the windscreen run's)
          const wv = u0.clone().sub(p2), b = t1.dot(t2), den = 1 - b * b;
          const C = u0.clone().addScaledVector(t1, den > 1e-6 ? (b * wv.dot(t2) - wv.dot(t1)) / den : 0);
          const J = jP.sub(o), d2 = J.clone().sub(C).normalize();
          const th = t1.angleTo(d2), T = HALO_BEND_R * Math.tan(th / 2);
          const A = C.clone().addScaledVector(t1, -T), axis = new THREE.Vector3().crossVectors(t1, d2).normalize();
          const nrm = d2.clone().addScaledVector(t1, -d2.dot(t1)).normalize(), cen = A.clone().addScaledVector(nrm, HALO_BEND_R);
          const arc = [];
          for (let k = 0; k <= 12; k++) arc.push(cen.clone().add(A.clone().sub(cen).applyAxisAngle(axis, (th * k) / 12)));
          const legPath = arc.concat(straightPoints(arc[arc.length - 1], J, 3).slice(1));
          haloPillarLine[side] = { top: J.clone().add(o), down: d2.clone().negate() };
          return clipBy((v) => (v[0] - A.x) * t1.x + (v[1] - A.y) * t1.y + (v[2] - A.z) * t1.z)
            .concat(matched(Array.from(sweepPositions(legPath, r, false, true)), nearestOn(legPath)));
        };
        haloPillarBuild[side] = (at) => new Float32Array(buildPillar(at == null ? -HB - HALO_PILLAR_GAP : at));
        const pillar = haloPillarBuild[side](null);
        [["Halo " + side + ".stl", halo], ["Halo pillar " + side + ".stl", pillar]].forEach(([name, arr]) => {
          const positions = new Float32Array(arr);
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
          geometry.computeVertexNormals();
          addProceduralPart(name, geometry, o);
          meshes[name].userData.rawPositions = positions;
          meshes[name].userData.geometryVariant = null;
        });
      });
    }
    // Points from a to b, every `step` (cm) or less, both ends included.
    function straightPoints(a, b, step) {
      const n = Math.max(1, Math.ceil(a.distanceTo(b) / step));
      return Array.from({ length: n + 1 }, (_, k) => a.clone().lerp(b, k / n));
    }
    // A round tube r around a path of points (its rings square to the path,
    // turning with it), closed at its start and end as asked.
    function sweepPositions(pts, r, capStart, capEnd) {
      const SEG = 24, n = pts.length;
      const tang = pts.map((p, i) => pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize());
      let n1 = new THREE.Vector3().crossVectors(tang[0], Math.abs(tang[0].z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)).normalize();
      const rings = pts.map((p, i) => {
        if (i > 0) n1 = n1.clone().sub(tang[i].clone().multiplyScalar(n1.dot(tang[i]))).normalize();
        const n2 = new THREE.Vector3().crossVectors(tang[i], n1);
        return Array.from({ length: SEG }, (_, k) => { const a = (2 * Math.PI * k) / SEG; return p.clone().addScaledVector(n1, r * Math.cos(a)).addScaledVector(n2, r * Math.sin(a)); });
      });
      const out = [];
      const push = (...ps) => ps.forEach((q) => out.push(q.x, q.y, q.z));
      for (let i = 0; i + 1 < n; i++) for (let k = 0; k < SEG; k++) {
        const l = (k + 1) % SEG;
        push(rings[i][k], rings[i + 1][k], rings[i][l]);
        push(rings[i][l], rings[i + 1][k], rings[i + 1][l]);
      }
      for (let k = 0; k < SEG; k++) {
        const l = (k + 1) % SEG;
        if (capStart) push(pts[0], rings[0][l], rings[0][k]);
        if (capEnd) push(pts[n - 1], rings[n - 1][k], rings[n - 1][l]);
      }
      return new Float32Array(out);
    }

    // Ghost-colors a freshly built geometry (ghost is the correct default
    // for a brand new part -- untouched until applyState says otherwise)
    // and wraps it in a mesh with the same material settings as every
    // fetched STL part, added to the scene and registered under fileKey.
    function addProceduralPart(fileKey, geometry, position, quaternion) {
      const [gr, gg, gb] = colorToRGB(GHOST_COLOR);
      const posCount = geometry.attributes.position.count;
      const colorArr = new Float32Array(posCount * 3);
      for (let i = 0; i < posCount; i++) { colorArr[i * 3] = gr; colorArr[i * 3 + 1] = gg; colorArr[i * 3 + 2] = gb; }
      geometry.setAttribute("color", new THREE.BufferAttribute(colorArr, 3));
      const material = new THREE.MeshStandardMaterial({
        color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide,
        transparent: true, opacity: GHOST_OPACITY,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.basePositions = geometry.attributes.position.array.slice();
      mesh.position.copy(position);
      if (quaternion) mesh.quaternion.copy(quaternion);
      scene.add(mesh);
      meshes[fileKey] = mesh;
    }

    // Some mounting-foot plates (the backstay feet) aren't flat/horizontal
    // like the front and main-hoop plates -- they're tilted to sit
    // perpendicular to their own tube's lean. Reading the fold geometry off
    // a world-axis-aligned bounding box (as the front/main-hoop feet do)
    // breaks down there: the plate's real thickness axis is a mix of world
    // X and Z, not pure Z, so bb.min/max.z lands on a corner rather than a
    // face. This recovers the plate's own tilted in-plane "length" axis and
    // thickness/normal axis directly from its vertices (PCA within the X-Z
    // "side profile" plane -- every foot plate here is only tilted about Y,
    // never skewed sideways, so Y stays a clean, untouched exterior axis
    // throughout), oriented so the normal axis points toward `towardDir`
    // (the attached tube's own centroid) -- the side the fold should
    // continue onto, mirroring how the front feet fold from their top face
    // (the side the tube comes from) rather than their underside.
    function plateTiltInPlane(geometry, towardDir) {
      const pos = geometry.attributes.position;
      const n = pos.count;
      let mx = 0, mz = 0;
      for (let i = 0; i < n; i++) { mx += pos.getX(i); mz += pos.getZ(i); }
      mx /= n; mz /= n;
      let cxx = 0, cxz = 0, czz = 0;
      for (let i = 0; i < n; i++) {
        const dx = pos.getX(i) - mx, dz = pos.getZ(i) - mz;
        cxx += dx * dx; cxz += dx * dz; czz += dz * dz;
      }
      cxx /= n; cxz /= n; czz /= n;
      const trace = cxx + czz, det = cxx * czz - cxz * cxz;
      const disc = Math.sqrt(Math.max(0, (trace * trace) / 4 - det));
      const lambdaLen = trace / 2 + disc; // larger eigenvalue -> the plate's long in-plane axis
      let vx = cxz, vz = lambdaLen - cxx;
      if (Math.hypot(vx, vz) < 1e-9) { vx = 1; vz = 0; } // already axis-aligned (cxz ~ 0)
      const vlen = Math.hypot(vx, vz);
      let lenAxis = new THREE.Vector3(vx / vlen, 0, vz / vlen);

      // Rotation (about world Y only, since both lenAxis and world X have
      // zero Y-component) that carries local +X onto lenAxis -- so a box
      // built with its length along local X ends up with that length along
      // the plate's own tilted axis, and local Z lands on whichever in-plane
      // direction is perpendicular to it (the thickness/normal axis).
      let quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), lenAxis);
      let normalAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
      if (normalAxis.dot(towardDir) < 0) {
        // Shortest-arc rotation picked the other of the two valid X->lenAxis
        // solutions (lenAxis and -lenAxis are the same physical axis) --
        // flip to the one whose resulting normal actually faces the tube.
        lenAxis.negate();
        quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), lenAxis);
        normalAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
      }

      let lenMin = Infinity, lenMax = -Infinity, nrmMin = Infinity, nrmMax = -Infinity;
      for (let i = 0; i < n; i++) {
        const dx = pos.getX(i) - mx, dz = pos.getZ(i) - mz;
        const pl = dx * lenAxis.x + dz * lenAxis.z;
        const pn = dx * normalAxis.x + dz * normalAxis.z;
        if (pl < lenMin) lenMin = pl; if (pl > lenMax) lenMax = pl;
        if (pn < nrmMin) nrmMin = pn; if (pn > nrmMax) nrmMax = pn;
      }
      return {
        quat, normalAxis,
        centerX: mx, centerZ: mz,
        lenSize: lenMax - lenMin,
        thickness: nrmMax - nrmMin,
        normalFaceOffset: nrmMax, // distance from center to the tube-facing face, along normalAxis
      };
    }

    // 253-55/56: a second 253-53 step, duplicated from the base plate and
    // its fold, both shifted by the same (up along normalAxisVec, out along
    // extAxisVec) offset -- up so the new tread sits on top of the first
    // fold, and out so its inner edge lines up with that fold's inner face
    // (the fold stands on the tread at its outer edge). The duplicated base
    // plate (same geometry/orientation as the real one, just translated)
    // becomes the horizontal tread linking the two folds' vertical risers.
    function addRockerStep(row, plateGeometry, plateBasePosition, foldGeometry, foldPosition, foldQuat, normalAxisVec, extAxisVec, up, out) {
      const stepOffset = new THREE.Vector3()
        .addScaledVector(normalAxisVec, up)
        .addScaledVector(extAxisVec, out);
      addProceduralPart(
        rockerBaseFile(row), plateGeometry.clone(),
        plateBasePosition.clone().add(stepOffset)
      );
      addProceduralPart(
        rockerFoldFile(row), foldGeometry.clone(),
        foldPosition.clone().add(stepOffset), foldQuat
      );
    }

    // Builds the two placeholder parts each foot location needs beyond its
    // real flat plate mesh:
    // - a small box sized/positioned to match the plate (253-54, until real
    //   modeled geometry for the multiplane box exists), and
    // - a thin second plate standing perpendicular to the first, hinged
    //   along its outer (exterior-facing) edge (253-53's "double plane"
    //   design). Built as its own thin box rather than a rotated clone of
    //   the real plate mesh -- some locations' plate mesh (e.g. the
    //   backstay feet) is already a chunky 3D bracket, not a thin flat
    //   plate, and cloning+rotating that whole shape produced a bulky lump
    //   instead of a clean second plane. A fresh thin box sized from the
    //   original's own footprint looks right everywhere.
    // Both start ghosted and hidden like every other part; app.js's
    // applyState color map picks one (or the plain plate) per foot once
    // that foot's design is actually answered.
    function createFootExtras() {
      FOOT_LOCATIONS.forEach(({ row, plateFile, hingeFace, tubeFile }) => {
        const plateMesh = meshes[plateFile];
        if (!plateMesh) return;
        plateMesh.geometry.computeBoundingBox();
        const bb = plateMesh.geometry.boundingBox;
        const size = new THREE.Vector3(); bb.getSize(size);
        const center = new THREE.Vector3(); bb.getCenter(center);
        const dz = Z_FIXUPS[plateFile] || 0;
        const isLeft = row.indexOf("left") !== -1;

        const cubeGeometry = new THREE.BoxGeometry(Math.max(size.x, 6), Math.max(size.y, 6), Math.max(size.z, 6));
        addProceduralPart(footCubeFile(row), cubeGeometry, new THREE.Vector3(center.x, center.y, center.z + dz));

        if (hingeFace === "tilted") {
          // Plate isn't flat/horizontal -- derive the fold from its own
          // tilted axes (see plateTiltInPlane) instead of a world-axis bbox.
          const tubeMesh = meshes[tubeFile];
          const towardDir = new THREE.Vector3(1, 0, 0); // fallback, overwritten below when the tube mesh is available
          if (tubeMesh) {
            tubeMesh.geometry.computeBoundingBox();
            const tbb = tubeMesh.geometry.boundingBox;
            const tubeCenter = new THREE.Vector3(); tbb.getCenter(tubeCenter);
            tubeCenter.z += Z_FIXUPS[tubeFile] || 0;
            const plateWorldCenter = new THREE.Vector3(center.x, center.y, center.z + dz);
            towardDir.subVectors(tubeCenter, plateWorldCenter);
          }
          const t = plateTiltInPlane(plateMesh.geometry, towardDir);
          const thickness = Math.min(t.thickness, 2) || 2;
          const standHeight = size.y;
          const doubleGeometry = new THREE.BoxGeometry(t.lenSize, thickness, standHeight);
          const doubleCenterLen = new THREE.Vector3(
            t.centerX + t.normalAxis.x * (t.normalFaceOffset + standHeight / 2),
            0,
            t.centerZ + t.normalAxis.z * (t.normalFaceOffset + standHeight / 2)
          );
          const hingeY = isLeft ? bb.min.y : bb.max.y;
          const doublePosition = new THREE.Vector3(
            doubleCenterLen.x,
            hingeY - (isLeft ? -1 : 1) * thickness / 2,
            doubleCenterLen.z + dz
          );
          addProceduralPart(doublePlaneFile(row), doubleGeometry, doublePosition, t.quat);
          addRockerStep(
            row, plateMesh.geometry, new THREE.Vector3(0, 0, dz),
            doubleGeometry, doublePosition, t.quat,
            t.normalAxis, new THREE.Vector3(0, isLeft ? -1 : 1, 0), t.thickness + standHeight, standHeight - thickness
          );
          return;
        }

        // The hinge line runs along X (the plate's own length), fixed at
        // the exterior Y edge (min Y for left-side feet, since lower Y is
        // further from centerline there; max Y for right-side feet) and at
        // whichever Z face (see hingeFace, set per location above) is the
        // plate's own flat mounting surface -- a real folded bracket
        // creases where that flat material continues into the new plane,
        // not partway inside its own thickness. The new plate is thin (its
        // own material gauge, capped at 2 units) standing on that edge, its
        // outer face flush with the plate's, as tall as the original plate's
        // own inward extent (size.y) -- so it reads as "that same plate,
        // folded 90 degrees at its outer edge" regardless of how chunky the
        // real base mesh actually is.
        const hingeY = isLeft ? bb.min.y : bb.max.y;
        const hingeZ = hingeFace === "bottom" ? bb.min.z : bb.max.z;
        const thickness = Math.min(size.y, size.z, 2) || 2;
        const standHeight = size.y;
        const doubleGeometry = new THREE.BoxGeometry(size.x, thickness, standHeight);
        const doublePosition = new THREE.Vector3(
          center.x,
          hingeY - (isLeft ? -1 : 1) * thickness / 2,
          hingeZ + standHeight / 2 + dz
        );
        addProceduralPart(doublePlaneFile(row), doubleGeometry, doublePosition);
        addRockerStep(
          row, plateMesh.geometry, new THREE.Vector3(0, 0, dz),
          doubleGeometry, doublePosition, null,
          new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, isLeft ? -1 : 1, 0), hingeZ - bb.min.z + standHeight, standHeight - thickness
        );
      });
    }

    function animate() {
      requestAnimationFrame(animate);
      const now = performance.now();
      stressAnim.tick(now);
      if (stressUpdate) stressUpdate(now);
      renderer.render(scene, camera);
      renderCompare(now);
    }
    animate();
  }

  function onReady(cb) {
    if (ready) cb(); else onReadyCbs.push(cb);
  }

  // A raw STL tube is typically just 2 end rings joined by long triangles
  // running its full length -- fine for a 2-way split (every vertex is
  // already at one extreme or the other, so each lands on the correct side
  // of a midpoint threshold), but a 3+-way split needs REAL vertices in the
  // middle to color, which a plain per-vertex recolor can't create: a long
  // triangle with both its real vertices colored green interpolates as
  // solid green across its whole span, even if the middle "segment" should
  // read red. subdivideAlongAxis() slices every triangle into per-segment
  // pieces (Sutherland-Hodgman clipping against evenly spaced cut planes
  // along one axis, then fan-triangulating each piece) so there's real
  // geometry at every segment boundary to color correctly.
  function clipPolygon(poly, axisIdx, boundary, keepBelow) {
    if (poly.length < 3) return [];
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const curr = poly[i];
      const prev = poly[(i - 1 + poly.length) % poly.length];
      const currIn = keepBelow ? curr[axisIdx] <= boundary : curr[axisIdx] >= boundary;
      const prevIn = keepBelow ? prev[axisIdx] <= boundary : prev[axisIdx] >= boundary;
      if (currIn !== prevIn) {
        const denom = curr[axisIdx] - prev[axisIdx];
        const t = denom !== 0 ? (boundary - prev[axisIdx]) / denom : 0;
        out.push([
          prev[0] + t * (curr[0] - prev[0]),
          prev[1] + t * (curr[1] - prev[1]),
          prev[2] + t * (curr[2] - prev[2]),
        ]);
      }
      if (currIn) out.push(curr);
    }
    return out;
  }
  function subdivideAlongAxis(rawPositions, axisIdx, numSlices) {
    let lo = Infinity, hi = -Infinity;
    for (let i = axisIdx; i < rawPositions.length; i += 3) {
      if (rawPositions[i] < lo) lo = rawPositions[i];
      if (rawPositions[i] > hi) hi = rawPositions[i];
    }
    const span = hi - lo || 1;
    const boundaries = [];
    for (let s = 1; s < numSlices; s++) boundaries.push(lo + (span * s) / numSlices);
    const outPositions = [];
    const triCount = rawPositions.length / 9;
    for (let t = 0; t < triCount; t++) {
      const base = t * 9;
      let remaining = [
        [rawPositions[base], rawPositions[base + 1], rawPositions[base + 2]],
        [rawPositions[base + 3], rawPositions[base + 4], rawPositions[base + 5]],
        [rawPositions[base + 6], rawPositions[base + 7], rawPositions[base + 8]],
      ];
      const pieces = [];
      for (let b = 0; b < boundaries.length && remaining.length >= 3; b++) {
        const below = clipPolygon(remaining, axisIdx, boundaries[b], true);
        if (below.length >= 3) pieces.push(below);
        remaining = clipPolygon(remaining, axisIdx, boundaries[b], false);
      }
      if (remaining.length >= 3) pieces.push(remaining);
      pieces.forEach((poly) => {
        for (let i = 1; i < poly.length - 1; i++) {
          outPositions.push(poly[0][0], poly[0][1], poly[0][2]);
          outPositions.push(poly[i][0], poly[i][1], poly[i][2]);
          outPositions.push(poly[i + 1][0], poly[i + 1][1], poly[i + 1][2]);
        }
      });
    }
    return new Float32Array(outPositions);
  }
  // Swaps a mesh's geometry between its pristine loaded form and a
  // subdivided one, only rebuilding when the axis/slice count actually
  // changes (subdivision always starts fresh from the pristine positions,
  // so repeated calls never compound). rawPositions is cached once, at
  // load time, in loadMeshFile() below.
  function ensureGeometryVariant(mesh, variantKey, axisIdx, numSlices) {
    // Procedural parts (mounting-foot cubes/folds -- see addProceduralPart)
    // never carry a multi-point weld spec, so they never need subdividing;
    // guard rather than assume every mesh went through the STL-loading path.
    if (!mesh.userData.rawPositions) return;
    if ((mesh.userData.geometryVariant || null) === variantKey) return;
    mesh.userData.geometryVariant = variantKey;
    const positions = variantKey ? subdivideAlongAxis(mesh.userData.rawPositions, axisIdx, numSlices) : mesh.userData.rawPositions;
    mesh.userData.basePositions = positions;
    mesh.userData.leanKey = null; // fresh undeformed geometry -- the next lean pass redoes it
    mesh.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    mesh.geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(positions.length), 3));
    // computeVertexNormals() REUSES an existing "normal" attribute in place
    // rather than resizing it -- deleting it first forces a fresh one
    // sized to match the new position count, instead of silently keeping
    // the old (wrong-length) buffer and rendering garbage/black past its end.
    mesh.geometry.deleteAttribute("normal");
    mesh.geometry.computeVertexNormals();
  }

  // fileColorMap: { "Left backstay.stl": "#2f9e57", ... } for a flat color,
  // the string "hidden" to fully hide a part, or a band split for a single
  // part colored in two zones along one axis:
  // { "Main rollbar.stl": { axis: "y", min: 108, max: 204, inside: "#3b6fd6", outside: "#d4a017" } }
  // "inside" applies where that world-space coordinate falls within
  // [min, max], "outside" everywhere else. (Used for 253-2, where the main
  // rollbar's straight top run between roughly y=108..204 reads as a
  // transverse member (blue) but the curved bend + legs on both sides --
  // which stay gold no matter how high they reach -- read as the rear legs
  // of the two full lateral rollbars. A pure height/Z threshold doesn't
  // work here: the bend's own local peak gets almost as high as the flat
  // top, so it has to be split by width/Y position instead.)
  // Any part not present as a key is fully hidden, same as an explicit
  // "hidden" -- unless showGhostBars is true (the default -- see the
  // "Hide ghost bars" button), in which case it instead shows dim/ghosted
  // for context. Toggling that button lets a user declutter down to just
  // the confirmed bars when the ghost context gets in the way of the ones
  // that are actually part of the cage.
  function applyState(fileColorMap, showGhostBars) {
    onReady(() => {
      Object.keys(meshes).forEach((file) => {
        const mesh = meshes[file];
        const spec = fileColorMap[file];
        const dz = Z_FIXUPS[file] || 0;

        if (spec && spec !== "hidden") litFiles.add(file); else litFiles.delete(file);
        if (spec === "hidden" || (!spec && !showGhostBars)) {
          // Fully remove it from rendering, rather than opacity 0 -- a
          // transparent-but-present mesh still writes to the depth buffer
          // by default, which was punching holes in whatever colored bars
          // sat behind it from some viewing angles.
          mesh.visible = false;
          return;
        }
        mesh.visible = true;

        // A 3+-way split needs real geometry at each segment boundary (see
        // subdivideAlongAxis's own comment); anything else uses the
        // mesh's original, pristine geometry.
        const needsSubdivide = spec && typeof spec === "object" && Array.isArray(spec.colors) && spec.colors.length > 2;
        const axisIdx = needsSubdivide ? (spec.axis === "x" ? 0 : spec.axis === "y" ? 1 : 2) : 0;
        const numSlices = needsSubdivide ? spec.colors.length * 3 : 0;
        ensureGeometryVariant(mesh, needsSubdivide ? spec.axis + ":" + numSlices : null, axisIdx, numSlices);

        // A band-split mesh (multiple weld points on one bar) can sit
        // almost exactly coincident with ANOTHER split mesh it crosses
        // (e.g. a 253-9-intersection leg's own real crossing partner --
        // both are band-split, the tubes' surfaces genuinely overlap by a
        // real amount at some viewing angles, not just a z-fighting
        // artifact). Every split mesh skips depth testing and draws in
        // segCount order, so ties between two overlapping split meshes go
        // to whichever has MORE points to show (a 4-point cut leg over its
        // 2-point continuous partner) rather than whichever happened to
        // draw last. Reset for a plain single-color mesh so this doesn't
        // leak into unrelated depth ordering.
        const segCount = spec && typeof spec === "object" ? (Array.isArray(spec.colors) ? spec.colors.length : ("inside" in spec ? 2 : 0)) : 0;
        mesh.material.depthTest = segCount === 0;
        mesh.renderOrder = segCount;

        // (Bands are placed by the bar as modeled -- its undeformed positions,
        // as meshAxisBounds reads it -- so they don't depend on how it's drawn now.)
        const drawn = mesh.geometry.attributes.position;
        const base = mesh.userData.basePositions;
        const posAttr = base && base.length === drawn.array.length ? new THREE.BufferAttribute(base, 3) : drawn;
        const colorAttr = mesh.geometry.attributes.color;
        const arr = colorAttr.array;
        const n = posAttr.count;

        if (spec) ghostFiles.delete(file);
        else ghostFiles.add(file);
        if (!spec) {
          const [r, g, b] = colorToRGB(GHOST_COLOR);
          for (let i = 0; i < n; i++) { arr[i * 3] = r; arr[i * 3 + 1] = g; arr[i * 3 + 2] = b; }
          mesh.material.opacity = GHOST_OPACITY;
        } else if (typeof spec === "string") {
          const [r, g, b] = colorToRGB(spec);
          for (let i = 0; i < n; i++) { arr[i * 3] = r; arr[i * 3 + 1] = g; arr[i * 3 + 2] = b; }
          mesh.material.opacity = 1;
        } else if (Array.isArray(spec.colors)) {
          // N-way split: spec.min..spec.max (that mesh's own axis range --
          // see getMeshAxisBounds) divided into spec.colors.length EQUAL
          // segments, so each of a bar's several weld/junction points gets
          // its own color instead of one worst-case color for the whole
          // mesh. Segments run low-to-high along the axis in the SAME order
          // as spec.colors, matching how app.js orders each row's color to
          // agree with cage_view.js's own axisFraction() (used for
          // double-click hit-testing) -- what you click is what lights up.
          const segColors = spec.colors.map((c) => colorToRGB(c));
          const axisIdx = spec.axis === "x" ? 0 : spec.axis === "y" ? 1 : 2;
          const axisOffset = axisIdx === 2 ? dz : 0;
          const span = (spec.max - spec.min) || 1;
          for (let i = 0; i < n; i++) {
            const v = (axisIdx === 0 ? posAttr.getX(i) : axisIdx === 1 ? posAttr.getY(i) : posAttr.getZ(i)) + axisOffset;
            let idx = Math.floor(((v - spec.min) / span) * segColors.length);
            if (idx < 0) idx = 0;
            if (idx > segColors.length - 1) idx = segColors.length - 1;
            const c = segColors[idx];
            arr[i * 3] = c[0]; arr[i * 3 + 1] = c[1]; arr[i * 3 + 2] = c[2];
          }
          mesh.material.opacity = 1;
        } else {
          const inside = colorToRGB(spec.inside);
          const outside = colorToRGB(spec.outside);
          const axisIdx = spec.axis === "x" ? 0 : spec.axis === "y" ? 1 : 2;
          const axisOffset = axisIdx === 2 ? dz : 0; // only Z carries a part offset in this model
          for (let i = 0; i < n; i++) {
            const v = (axisIdx === 0 ? posAttr.getX(i) : axisIdx === 1 ? posAttr.getY(i) : posAttr.getZ(i)) + axisOffset;
            const c = v >= spec.min && v <= spec.max ? inside : outside;
            arr[i * 3] = c[0]; arr[i * 3 + 1] = c[1]; arr[i * 3 + 2] = c[2];
          }
          mesh.material.opacity = 1;
        }
        colorAttr.needsUpdate = true;
      });
      // (The load test's view stands in for the model while it's shown.)
      if (stressGroup) Object.keys(meshes).forEach((f) => { meshes[f].visible = false; });
    });
  }

  // Driver/Codriver were modeled for a left-hand-drive car -- for a
  // right-hand-drive one, both mannequins (seat, body, and whichever prop
  // they're holding) need to swap sides. Rather than shipping a second,
  // mirrored pair of STL files, this mirrors them at render time: setting
  // position.y = 2*CENTER and scale.y = -1 reflects every world-space
  // vertex around y=CENTER (world_y = position.y + scale.y*local_y =
  // 2*CENTER - local_y), landing the Driver mesh exactly on the Codriver
  // seat and vice versa. CENTER is the midpoint of the two seats' own
  // extracted Y-centers, not the car's overall centerline, so the swap is
  // exact even if the two seats aren't perfectly symmetric about the car.
  const DRIVER_MIRROR_CENTER_Y = 156.25;
  const DRIVER_MIRROR_FILES = ["Driver.stl", "Driver wheel.stl", "Codriver.stl", "Codriver book.stl"];
  // The frog mannequins' legs are posed slightly asymmetrically in the
  // source model (independent of our mirroring -- each body's own raw mesh
  // reaches a bit further on one lateral side than the other): the
  // codriver frog's leg lands ~4.7mm outside the sill bar on its outward
  // side, the driver frog by a much smaller ~0.6mm on its own outward side.
  // A small constant world-space nudge along the car's lateral (Y) axis,
  // added to each body's position, pulls it back inside -- and because
  // it's additive in world space rather than baked into the mesh, it stays
  // correct (still pulling inward, not outward) after mirroring for a
  // right-hand-drive car, unlike a fix baked into the STL vertices would.
  const BODY_Y_NUDGE = { "Driver.stl": 4, "Codriver.stl": -6 };
  let occupantsMirrored = false;
  function setDriverMirrored(mirrored) {
    onReady(() => {
      occupantsMirrored = !!mirrored;
      placeOccupants();
    });
  }
  // The occupants in their seats, placed against the cage as drawn: raised
  // OCCUPANT_LIFT off the floor (the seat's mounts and brackets), reclined
  // about the seat's bottom rear by as much as the main rollbar is drawn
  // leaning back past its model (the seat back stays parallel to it), then
  // moved along the car so the seat back is SEAT_BACK_GAP from the main
  // rollbar's front at its closest. The held prop (wheel, book) moves along
  // the car with it, not reclined, its middle at the dash bar's height.
  const OCCUPANT_LIFT = 8, SEAT_BACK_GAP = 9; // (cm)
  const OCCUPANTS = [{ body: "Driver.stl", prop: "Driver wheel.stl" }, { body: "Codriver.stl", prop: "Codriver book.stl" }];
  function placeOccupants() {
    const hoop = meshes["Main rollbar.stl"];
    // (reclined by how much further back than modeled the hoop's drawn: the seat as modeled is parallel to it)
    const la = leanAnchors, modeledDeg = la && la.modeledLeanTan ? Math.atan(la.modeledLeanTan) * 180 / Math.PI : 0;
    const theta = Math.max(0, -(leanDeg == null ? modeledDeg : leanDeg) + modeledDeg) * Math.PI / 180, c = Math.cos(theta), sn = Math.sin(theta);
    // The main rollbar as drawn: its points, world.
    let hoopPts = [];
    if (hoop) {
      hoop.updateMatrix();
      const hp = hoop.geometry.attributes.position.array;
      for (let i = 0; i < hp.length; i += 3) hoopPts.push(new THREE.Vector3(hp[i], hp[i + 1], hp[i + 2]).applyMatrix4(hoop.matrix));
    }
    OCCUPANTS.forEach(({ body, prop }) => {
      const mb = meshes[body];
      if (!mb) return;
      const mirror = occupantsMirrored;
      const yOf = (file, y) => (mirror ? DRIVER_MIRROR_CENTER_Y * 2 - (BODY_Y_NUDGE[file] || 0) - y : y + (BODY_Y_NUDGE[file] || 0));
      // Its points as modeled (in place, mirrored for a right-hand drive).
      const raw = mb.userData.rawPositions || mb.geometry.attributes.position.array;
      let px = -Infinity, pz = Infinity, yMin = Infinity, yMax = -Infinity;
      for (let i = 0; i < raw.length; i += 3) { px = Math.max(px, raw[i]); pz = Math.min(pz, raw[i + 2]); }
      // (the pivot: the seat's bottom rear)
      let pivotX = -Infinity;
      for (let i = 0; i < raw.length; i += 3) if (raw[i + 2] < pz + 10) pivotX = Math.max(pivotX, raw[i]);
      const turn = (x, z) => [pivotX + (x - pivotX) * c + (z - pz) * sn, pz + OCCUPANT_LIFT - (x - pivotX) * sn + (z - pz) * c];
      // How far back it can go: the seat back to the hoop's front, at each height, on its side.
      let gap = Infinity;
      const pts = [];
      for (let i = 0; i < raw.length; i += 3) {
        const [x, z] = turn(raw[i], raw[i + 2]), y = yOf(body, raw[i + 1]);
        pts.push([x, y, z]);
        yMin = Math.min(yMin, y); yMax = Math.max(yMax, y);
      }
      if (hoopPts.length) {
        // (the hoop's front, by 4 cm of height, across the seat's width)
        const front = new Map();
        hoopPts.forEach((q) => {
          if (q.y < yMin - 10 || q.y > yMax + 10) return;
          const k = Math.round(q.z / 4);
          front.set(k, Math.min(front.has(k) ? front.get(k) : Infinity, q.x));
        });
        pts.forEach(([x, , z]) => { const f = front.get(Math.round(z / 4)); if (f != null) gap = Math.min(gap, f - x); });
      }
      const dx = isFinite(gap) ? gap - SEAT_BACK_GAP : 0;
      // The body: R(theta) about the pivot, then lifted and moved back.
      mb.rotation.set(0, theta, 0);
      mb.scale.y = mirror ? -1 : 1;
      mb.position.set(pivotX + dx - (pivotX * c + pz * sn), mirror ? DRIVER_MIRROR_CENTER_Y * 2 - (BODY_Y_NUDGE[body] || 0) : (BODY_Y_NUDGE[body] || 0),
        pz + OCCUPANT_LIFT - (-pivotX * sn + pz * c));
      const mp = meshes[prop];
      if (mp) {
        // (up to the dash bar: its middle at the bar's -- as drawn)
        let lift = OCCUPANT_LIFT;
        const dash = meshes["Dash bar 253-29.stl"], pr = mp.userData.rawPositions || mp.geometry.attributes.position.array;
        if (dash) {
          dash.updateMatrix();
          const dp = dash.geometry.attributes.position.array, v = new THREE.Vector3();
          let lo = Infinity, hi = -Infinity, plo = Infinity, phi = -Infinity;
          for (let i = 0; i < dp.length; i += 3) { v.set(dp[i], dp[i + 1], dp[i + 2]).applyMatrix4(dash.matrix); lo = Math.min(lo, v.z); hi = Math.max(hi, v.z); }
          for (let i = 2; i < pr.length; i += 3) { plo = Math.min(plo, pr[i]); phi = Math.max(phi, pr[i]); }
          if (isFinite(lo) && isFinite(plo)) lift = (lo + hi) / 2 - (plo + phi) / 2;
        }
        mp.rotation.set(0, 0, 0);
        mp.scale.y = mirror ? -1 : 1;
        mp.position.set(dx, mirror ? DRIVER_MIRROR_CENTER_Y * 2 - (BODY_Y_NUDGE[prop] || 0) : (BODY_Y_NUDGE[prop] || 0), lift);
      }
    });
  }

  function resetView() {
    theta = Math.PI / 4; phi = Math.PI / 4; roll = 0;
    fitCamera();
  }
  // Lets app.js (the PDF report's multi-angle capture) point the camera at
  // an arbitrary preset orbit position from outside this module -- same
  // theta/phi/roll this file already drives drag-to-rotate with (see the
  // Z-is-up comment on updateCamera above for what each one means), just
  // settable directly instead of only via mouse/touch drag. fitCamera()
  // re-centers on the current mesh bounds the same way resetView() does, so
  // this still frames the whole model correctly regardless of what's
  // currently shown/hidden.
  function setOrbit(thetaRad, phiRad, rollRad) {
    theta = thetaRad; phi = phiRad; roll = rollRad || 0;
    fitCamera();
  }

  function onPartClick(cb) { partClickCb = cb; }
  function onPartDoubleClick(cb) { partDoubleClickCb = cb; }
  function onPartHover(cb) { partHoverCb = cb; }
  // After the model changes under a still cursor (e.g. a click swapped a
  // bar's design), the tooltip would otherwise keep describing what used to
  // be there until the mouse moves -- this re-checks what's under it now.
  function refreshHover() { if (rehover) rehover(); }
  // Every mesh file the model actually has, loaded or not -- lets app.js
  // default EVERY part to hidden in Part 3 (not just ones some rule
  // happened to touch), so an optional bar that's simply absent from this
  // car can't fall through as a phantom ghost just because nothing ever
  // wrote an entry for it into the color map. Mounting feet's 4 procedural
  // "virtual" meshes per location (cube/double-plane/rocker base/rocker
  // fold -- see footCubeFile() etc.) aren't in PARTS at all (they're built
  // at runtime, not loaded from cage_parts/), so without adding them here
  // too, app.js's own "default everything hidden" pass in Part 3 never
  // reaches them -- setIfActive then short-circuits on their raw "hidden"
  // color (a different design is the active one) without ever writing a
  // view entry, leaving them at their just-created default: visible and
  // ghosted. That's why every non-selected foot design used to ghost at
  // once in Part 3 instead of only the one actually picked.
  function getAllFiles() {
    const virtual = [];
    FOOT_LOCATIONS.forEach(({ row }) => {
      virtual.push(footCubeFile(row), doublePlaneFile(row), rockerBaseFile(row), rockerFoldFile(row));
    });
    return PARTS.slice().concat(virtual, GENERATED_FILES, [...DERIVED_FILES]);
  }

  // A mesh's own bounding box, reduced to whichever single axis (x/y/z) has
  // the largest span -- the closest a plain axis-aligned box can get to
  // "that tube's running length" without per-file hand-measurement. Shared
  // by axisFraction() (double-click hit-testing, inside init() above) and
  // getMeshAxisBounds() (app.js's N-way color-split spec, below), so a
  // click and the colors it's choosing between always agree on which
  // direction "along the bar" means.
  // Read off the bar as modeled (its undeformed positions), not as drawn: a
  // junction offset or an angle reshapes the drawn bar -- a huge distance typed
  // by mistake could turn its longest axis sideways -- and the colors split
  // along it (applyState) are laid on the undeformed positions too.
  function meshAxisBounds(mesh) {
    const base = mesh.userData.basePositions;
    if (base && base.length) {
      mesh.updateMatrixWorld(true);
      const v = new THREE.Vector3(), lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
      for (let i = 0; i < base.length; i += 3) {
        v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrixWorld);
        lo.min(v); hi.max(v);
      }
      const size = hi.clone().sub(lo);
      const axis = size.x >= size.y && size.x >= size.z ? "x" : size.y >= size.z ? "y" : "z";
      return { axis, min: lo[axis], max: hi[axis] };
    }
    const box = new THREE.Box3().setFromObject(mesh);
    const size = new THREE.Vector3();
    box.getSize(size);
    const axis = size.x >= size.y && size.x >= size.z ? "x" : size.y >= size.z ? "y" : "z";
    return { axis, min: box.min[axis], max: box.max[axis] };
  }
  // Lets app.js build a same-axis N-way color-split spec (see applyState's
  // "colors" array handling) for a given file without duplicating the
  // bounding-box math here -- returns null for an unknown/not-yet-loaded
  // file rather than throwing, since app.js may call this before meshes
  // finish loading.
  // Applies an extra world-space transform (a three.js column-major 4x4
  // array) on top of a mesh's modeled placement -- e.g. a gusset that sits
  // at a different junction, at a different angle, depending on which
  // design it's paired with. Files not in the map go back to their modeled
  // placement, so each call fully describes the current transforms.
  function setMeshTransforms(transforms) {
    onReady(() => {
      Object.keys(meshes).forEach((file) => {
        const mesh = meshes[file];
        const t = transforms && transforms[file];
        if (!t) {
          if (!mesh.matrixAutoUpdate) mesh.matrixAutoUpdate = true;
          return;
        }
        mesh.updateMatrix(); // its own position/rotation/scale placement
        mesh.matrix.premultiply(new THREE.Matrix4().fromArray(t));
        mesh.matrixAutoUpdate = false;
        mesh.matrixWorldNeedsUpdate = true;
      });
    });
  }
  // Main hoop leaning angle (degrees from vertical; positive = its top
  // leans toward the front of the car, negative = toward the rear, as in
  // the checklist's own -10/+10 diagram). The modeled hoop leans about 5
  // degrees back (modeledLeanTan: the angle drawn is the angle entered), and
  // tilting it alone would pull it off every bar welded to it -- so instead
  // the whole cage is deformed by one smooth world-space field: every
  // point is pushed fore/aft by tan(angle) x its height above the hoop's
  // feet, scaled by a weight that is 1 in the main hoop's own plane (the
  // hoop, its diagonals, harness bar, gussets...) and falls linearly to 0
  // at the front rollbar's top (the transverse member) going forward and at
  // the rear feet going back. Roof bars, door bars, laterals and backstays
  // therefore stretch to stay attached at both ends, while the front hoop,
  // the pillars and every mounting foot stay where they are. The mannequins
  // and seats aren't part of the cage and are left alone.
  //
  // Backstay angle (degrees from vertical) works the same way, on the rear
  // half only: the backstays' lower ends -- the rear feet, and whatever
  // braces the backstays (253-18, rear diagonals...) -- slide fore/aft so
  // each backstay, from its (possibly leaning) top at the main hoop down to
  // its foot, makes the entered angle. The shift grows linearly from 0 at
  // the hoop to its full value at the feet, so the backstays stay straight
  // and still meet the hoop, and the braces between them follow along.
  //
  // Front rollbar angle (degrees rearward: the lower, near-vertical part of
  // each front pillar leaning back as it rises) pivots that lower part
  // about its bend -- where it starts following the windscreen pillar --
  // so the front feet move forward (or back) and everything below the bend
  // that hangs off the front legs (door bars, sill bars, 253-15's lower
  // run, the dash bar...) follows, fading to no shift at the main hoop.
  const LEAN_EXEMPT = new Set(DRIVER_MIRROR_FILES);
  // Bars welded along the backstays -- when a backstay's top is drawn off
  // its junction, their ends on it move with it.
  const FOLLOWS_BACKSTAY = /^(Rear diagonal|253-18|253-19|Rear backstay gusset)/;
  let leanDeg = null; // null = as modeled
  // A main rollbar not in one single plane: its two legs lean opposite
  // ways (this many degrees, the left one's top forward), the twist fading
  // to none at the middle of its top -- every bar on it follows, as with
  // the lean.
  let twistDeg = 0;
  let backstayDeg = null; // null = as modeled
  let frontDeg = null;    // null = as modeled
  let frontUpperDeg = null; // the front legs' upper part (see frontLegShift); null = as modeled
  // Bar ends entered as off their junction (over 100mm), drawn visibly
  // off it: [{ file, end: "top"|"bottom"|"front"|"rear", move, frac? }]
  // (front/rear pick the end by fore/aft position, for a near-level bar
  // like a roof bar). Each end stays on the tube it's welded to and slides
  // along it, away from the junction:
  // - "inward": toward the car's centerline by `frac` (default a third) of
  //   the main hoop's top width (a backstay top missing the hoop's corner,
  //   a roof bar end off the transverse member or hoop corner);
  // - "toward": toward the car's `toward` side ("left"/"right") by `frac`
  //   of the hoop's top width -- for ends meeting near the middle of the
  //   hoop's top (253-14/253-22), where "inward" has no clear direction;
  // - "alongHoop": along the main hoop's own centerline -- bends included
  //   -- toward the middle of its top, by a sixth of the hoop's top width
  //   for a top end, an eighth of its height for a foot end (a 253-7
  //   diagonal landing too far from its corner, or too high up the leg);
  // - "alongBackstay": along that side's backstay, by a sixth of its length
  //   -- down from its top, or up from its foot (a 253-20/21 diagonal);
  // - "alongPillar": along that `side`'s front pillar (the lateral's leg
  //   and windscreen pillar) -- a top end halfway down the windscreen
  //   pillar, a foot end up the leg by an eighth of the main hoop's height
  //   (a 253-15 bar).
  // The shift fades linearly to nothing at the bar's other end, so the bar
  // stays straight. With the distance entered (o.mm, in mm), the end moves
  // exactly that far instead of the set amounts above (negative: the same
  // distance; a 253-15 top then goes back along the roof).
  let junctionOffsets = [];
  // A halo cage's halo, by side (world, as modeled; see createHaloParts):
  // its axis' points by the distance s (cm) along it from the middle of its
  // front bend (+ across the windshield, - back along the side), and where
  // the bend ends and the side starts (bendEnd). A "haloSide" junction
  // offset puts 253-15's top on the side, o.mm behind there.
  const haloCurves = {};
  const HALO_PILLAR_GAP = 8; // (cm: a pillar as modeled, behind the bend's end)
  // Each side's front pillar's positions, its top at a distance along the
  // halo (null: as modeled) -- and what they're drawn at now.
  const haloPillarBuild = {}, haloPillarAt = { left: null, right: null };
  // (its straight run as drawn: its top on the halo, and the way down it)
  const haloPillarLine = {};
  // A regular cage's pillar (the front lateral's windscreen run): a point of
  // its axis and the way up it (world).
  const lateralPillarLine = {};
  // On a halo cage, the A-pillar gusset (a CAD plate modeled on the regular
  // pillar) moved onto the halo's: from its weld's middle to the same height
  // on the halo's pillar, turned as the pillar is. Returns p -> p (world),
  // or null: as modeled.
  function haloPillarGussetMove(file, anchor) {
    const side = / left[ .]/.test(file) ? "left" : "right", from = lateralPillarLine[side], to = haloPillarLine[side];
    if (!/^A-pillar gusset /.test(file) || !halo31[side] || !from || !to) return null;
    const q = from.p.clone().addScaledVector(from.up, gv(anchor).sub(from.p).dot(from.up));
    const up = to.down.clone().negate();
    const q2 = to.top.clone().addScaledVector(up, (q.z - to.top.z) / up.z);
    const turn = new THREE.Quaternion().setFromUnitVectors(from.up, up);
    return (p) => p.sub(q).applyQuaternion(turn).add(q2);
  }
  // 253-31's windshield reinforcement on a halo cage, by side: the corner
  // triangle ({ C, A, B, r }, as GUSSET_DATA.tri) it closes there -- C where
  // the pillar meets the halo, A down the pillar and B on the halo's
  // windshield part, as far from C as on a 253-3 (B past the bend) -- or
  // null: not a halo cage, as modeled. (sizeB: its leg along the halo.)
  const halo31 = { left: null, right: null };
  const HALO_31_R = 1.5; // (the tube's radius, cm)
  const HALO_31_B_PAST = 2; // (cm past the bend's end, at least)
  function halo31Tri(side, sizeB) {
    const t = GUSSET_DATA.tri && GUSSET_DATA.tri["253-31 windshield gusset " + side + ".stl"], line = haloPillarLine[side], h = haloCurves[side];
    if (!t || !line || !h) return null;
    const sC = haloPillarAt[side] == null ? h.bendEnd - HALO_PILLAR_GAP : haloPillarAt[side] / 10;
    const a = gv(t.A).distanceTo(gv(t.C)), b = gv(t.B).distanceTo(gv(t.C));
    const sB = sizeB != null ? sC + sizeB : Math.max(sC + b, -h.bendEnd + HALO_31_B_PAST);
    const at = (p) => p.toArray();
    return { C: at(line.top), A: at(line.top.clone().addScaledVector(line.down, a)), B: at(haloPointAt(side, sB)), r: t.r };
  }
  function haloPointAt(side, s) {
    const c = haloCurves[side] && haloCurves[side].pts;
    if (!c || c.length < 2) return null;
    if (s <= c[0].s) return c[0].p.clone();
    for (let i = 1; i < c.length; i++) if (c[i].s >= s) return c[i - 1].p.clone().lerp(c[i].p, (s - c[i - 1].s) / Math.max(1e-6, c[i].s - c[i - 1].s));
    return c[c.length - 1].p.clone();
  }
  // 253-9's bend bars drawn with their bends where they were measured (see
  // setDoorBends): file -> { front, rear (cm, from the bar's front / rear
  // end to its front / rear bend, null = as modeled), bends: 1 or 2, from:
  // the bar whose bends to follow (a bend gusset follows its upper bar) }.
  let doorBends = {};
  // The door bar at each side's 253-15 junction, as setGussets last had it
  // ("x", "upper", "bent1", "bent2": which GUSSET_DATA points apply).
  let gussetVariant = {};
  const bendKnotCache = new Map();
  // A bend bar's ends and bends along the car (world x, front = low x), read
  // off its undeformed centerline: { xf, xr, bends: [x, ...], at(x) -> the
  // centerline point there }.
  function bendKnots(file, nBends) {
    const mesh = meshes[file];
    const base = mesh && mesh.userData.basePositions;
    if (!base) return null;
    const ck = file + "|" + nBends + "|" + base.length;
    if (bendKnotCache.has(ck)) return bendKnotCache.get(ck);
    mesh.updateMatrix();
    const v = new THREE.Vector3();
    let xf = Infinity, xr = -Infinity;
    const pts = [];
    for (let i = 0; i < base.length; i += 3) {
      v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrix);
      pts.push([v.x, v.y, v.z]);
      xf = Math.min(xf, v.x); xr = Math.max(xr, v.x);
    }
    // The centerline (mean y and z) every 2cm along the car.
    const step = 2, n = Math.max(2, Math.ceil((xr - xf) / step));
    const sy = new Array(n + 1).fill(0), sz = new Array(n + 1).fill(0), cnt = new Array(n + 1).fill(0);
    pts.forEach(([x, y, z]) => { const k = Math.round((x - xf) / step); sy[k] += y; sz[k] += z; cnt[k]++; });
    const line = [];
    for (let k = 0; k <= n; k++) if (cnt[k]) line.push([xf + k * step, sy[k] / cnt[k], sz[k] / cnt[k]]);
    if (line.length < 3) return null;
    const at = (x) => {
      if (x <= line[0][0]) return new THREE.Vector3(x, line[0][1], line[0][2]);
      for (let k = 0; k < line.length - 1; k++) {
        if (x <= line[k + 1][0]) {
          const t = (x - line[k][0]) / Math.max(1e-6, line[k + 1][0] - line[k][0]);
          return new THREE.Vector3(x, line[k][1] + t * (line[k + 1][1] - line[k][1]), line[k][2] + t * (line[k + 1][2] - line[k][2]));
        }
      }
      const l = line[line.length - 1];
      return new THREE.Vector3(x, l[1], l[2]);
    };
    const z0 = line[0][2], z1 = line[line.length - 1][2];
    // How far each slice sits off the straight line between the 2 ends.
    const off = line.map(([x, , z]) => [x, z - (z0 + ((z1 - z0) * (x - xf)) / Math.max(1, xr - xf))]);
    const far = off.reduce((b, c) => (Math.abs(c[1]) > Math.abs(b[1]) ? c : b));
    let bends;
    if (nBends === 2) {
      // The flat stretch between the 2 bends: within 1cm of the farthest.
      const flat = off.filter(([, d]) => Math.abs(d - far[1]) < 1);
      bends = [Math.min(...flat.map((f) => f[0])), Math.max(...flat.map((f) => f[0]))];
    } else bends = [far[0]];
    // The ends a little in from the tips (the centerline's own ends are
    // pulled by the cut ends' slant).
    const out = { xf, xr, bends, at, a: at(xf + 4), c: at(xr - 4) };
    bendKnotCache.set(ck, out);
    return out;
  }
  // The bend move for a point (world): each straight stretch of the bar
  // (end to bend, bend to bend, bend to end) redrawn between its ends'
  // new places -- a point keeps its place across the tube (its offset off
  // the centerline), so the tube stays round and the stretches stay joined
  // at the bends. The bar's ends stay put; each bend moves along the car to
  // its measured place, keeping its height.
  function bendRemap(spec, knots, centerY) {
    const { xf, xr, bends, at } = knots;
    const { to, outs, sign } = bendPlan(spec, knots, centerY);
    const xs = [xf].concat(bends, [xr]);
    const knotsFrom = [knots.a].concat(bends.map((x) => at(x)), [knots.c]);
    const knotsTo = knotsFrom.map((p, i) => (i === 0 || i === knotsFrom.length - 1 ? p.clone() : new THREE.Vector3(to[i - 1], p.y + sign * outs[i - 1], p.z)));
    return (v) => {
      let i = 0;
      while (i < xs.length - 2 && v.x > xs[i + 1]) i++;
      const a = knotsFrom[i], b = knotsFrom[i + 1];
      const t = (v.x - a.x) / Math.max(1e-6, b.x - a.x);
      const p = a.clone().lerp(b, t);
      const q = knotsTo[i].clone().lerp(knotsTo[i + 1], t);
      v.add(q.sub(p));
    };
  }
  // Where a bend bar's bends go (along the car, `to`) and how far each is
  // bent outward toward the door (`outs`, cm; `sign`: which way along y
  // that is).
  function bendPlan(spec, knots, centerY) {
    const { xf, xr, bends } = knots;
    const to = bends.slice();
    // spec.frontFrac / rearFrac: the same as a share of the bar's length
    // along the car (of W), else spec.front / rear in cm.
    const len = xr - xf;
    const front = spec.frontFrac != null ? spec.frontFrac * len : spec.front;
    const rear = spec.rearFrac != null ? spec.rearFrac * len : spec.rear;
    if (bends.length === 1) {
      if (front != null) to[0] = xf + front;
      else if (rear != null) to[0] = xr - rear;
    } else {
      if (front != null) to[0] = xf + front;
      if (rear != null) to[1] = xr - rear;
    }
    for (let i = 0; i < to.length; i++) to[i] = Math.max(xf + 6, Math.min(xr - 6, to[i]));
    if (to.length === 2 && to[1] < to[0] + 1) to[1] = Math.min(xr - 5, to[0] + 1);
    // Bent outward at the bends (spec.outFrontDeg / outRearDeg, seen from
    // above): each bend that far toward the door, as the front stretch's
    // angle puts the front bend and the rear one's the rear bend (one angle
    // given with 2 bends: the stretch between them parallel to the car).
    const tan = (deg) => (deg ? Math.tan((deg * Math.PI) / 180) : null);
    const tf = tan(spec.outFrontDeg), tr = tan(spec.outRearDeg);
    const outF = tf != null ? (to[0] - xf) * tf : null, outR = tr != null ? (xr - to[to.length - 1]) * tr : null;
    const outs = to.length === 1 ? [outF || 0] : [outF != null ? outF : outR || 0, outR != null ? outR : outF || 0];
    const sign = centerY == null || knots.a.y >= centerY ? 1 : -1;
    return { to, outs, sign };
  }
  // A side's door bars bent outward, as their sideways move along the car:
  // { xs, ys } (world x, world y move), 0 at the bars' ends -- for the bend
  // bars (bendPlan), or the X (spec.xPair: its 2 straight bars, bent at
  // their crossing by spec.xOutDeg, the front stretch's angle). Null when
  // nothing's bent outward.
  function doorProfile(file, spec, centerY) {
    if (spec.xPair) {
      if (!spec.xOutDeg) return null;
      const k = spec.xPair.map((f) => bendKnots(f, 1));
      if (k.some((x) => !x)) return null;
      // (where the 2 bars cross, seen from the side: the same height)
      const zAt = (kn, x) => kn.a.z + ((kn.c.z - kn.a.z) * (x - kn.a.x)) / Math.max(1e-6, kn.c.x - kn.a.x);
      const xf = Math.min(k[0].xf, k[1].xf), xr = Math.max(k[0].xr, k[1].xr);
      const s0 = (k[0].c.z - k[0].a.z) / Math.max(1e-6, k[0].c.x - k[0].a.x), s1 = (k[1].c.z - k[1].a.z) / Math.max(1e-6, k[1].c.x - k[1].a.x);
      let xc = Math.abs(s0 - s1) > 1e-4 ? k[0].a.x + (zAt(k[1], k[0].a.x) - k[0].a.z) / (s0 - s1) : (xf + xr) / 2;
      xc = Math.max(xf + 6, Math.min(xr - 6, xc));
      const sign = centerY == null || k[0].a.y >= centerY ? 1 : -1;
      return { xs: [xf, xc, xr], ys: [0, sign * (xc - xf) * Math.tan((spec.xOutDeg * Math.PI) / 180), 0] };
    }
    if (!spec.outFrontDeg && !spec.outRearDeg) return null;
    const knots = bendKnots(spec.from || file, spec.bends);
    if (!knots) return null;
    const { to, outs, sign } = bendPlan(spec, knots, centerY);
    return { xs: [knots.xf].concat(to, [knots.xr]), ys: [0].concat(outs.map((o) => sign * o), [0]) };
  }
  // A part welded to a side's door bars, moved out with them (prof: that
  // side's doorProfile): its sideways move at a world point, or null for a
  // part that isn't one. 253-15's lower / upper piece: by the door bar's move
  // at its end there (its top / bottom), down to none at its other end; its
  // one-piece build's side gusset: from none at the 253-15 to the door bar's
  // move at the door bar; the gussets at the 253-15 junction and at the X:
  // the door bar's move under them.
  function doorFollower(file, prof, mesh, side) {
    const piece = /^253-15 (left|right) (lower|upper)\.stl$/.exec(file);
    if (piece) {
      const base = mesh.userData.basePositions, v = new THREE.Vector3();
      let zLo = Infinity, zHi = -Infinity;
      for (let i = 0; i < base.length; i += 3) { v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrix); zLo = Math.min(zLo, v.z); zHi = Math.max(zHi, v.z); }
      const atTop = piece[2] === "lower";
      let sx = 0, n = 0;
      for (let i = 0; i < base.length; i += 3) {
        v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrix);
        if (atTop ? v.z > zHi - 2 : v.z < zLo + 2) { sx += v.x; n++; }
      }
      if (!n || zHi - zLo < 1) return null;
      const dJ = profileAt(prof, sx / n);
      return (q) => dJ * Math.max(0, Math.min(1, atTop ? (q.z - zLo) / (zHi - zLo) : (zHi - q.z) / (zHi - zLo)));
    }
    if (/^253-15 side gusset (left|right)\.stl$/.test(file)) {
      const all = GUSSET_DATA.side[file], d = all && (all[gussetVariant[side]] || all.x);
      if (!d) return null;
      const P = new THREE.Vector3(...d.P15), ab = new THREE.Vector3(...d.PD).sub(P);
      return (q) => profileAt(prof, q.x) * Math.max(0, Math.min(1, q.clone().sub(P).dot(ab) / Math.max(1e-6, ab.lengthSq())));
    }
    if (/^253-15 gusset (left|right) /.test(file) || /^Door bar gusset (front|rear|upper|lower) (left|right)\./.test(file)) return (q) => profileAt(prof, q.x);
    return null;
  }
  // A bar's two end centers (world, undeformed): the mean of its vertices
  // within 2 units of its lowest / highest point. { lo, hi } (null each
  // when there's no such mesh).
  function barEnds(mesh) {
    const base = mesh && mesh.userData.basePositions;
    if (!base || !base.length) return { lo: null, hi: null };
    if (mesh.matrixAutoUpdate) mesh.updateMatrix();
    const v = new THREE.Vector3(), lo = new THREE.Vector3(), hi = new THREE.Vector3();
    let zLo = Infinity, zHi = -Infinity, nl = 0, nh = 0;
    for (let i = 0; i < base.length; i += 3) { v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrix); zLo = Math.min(zLo, v.z); zHi = Math.max(zHi, v.z); }
    for (let i = 0; i < base.length; i += 3) {
      v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrix);
      if (v.z < zLo + 2) { lo.add(v); nl++; }
      if (v.z > zHi - 2) { hi.add(v); nh++; }
    }
    return { lo: nl ? lo.multiplyScalar(1 / nl) : null, hi: nh ? hi.multiplyScalar(1 / nh) : null };
  }
  function profileAt(pr, x) {
    const { xs, ys } = pr;
    if (x <= xs[0] || x >= xs[xs.length - 1]) return 0;
    let i = 0;
    while (i < xs.length - 2 && x > xs[i + 1]) i++;
    return ys[i] + ((ys[i + 1] - ys[i]) * (x - xs[i])) / Math.max(1e-6, xs[i + 1] - xs[i]);
  }

  // How far (model units, cm) an offset moves its end: the distance entered,
  // or `fallback` without one.
  function offsetDist(o, fallback) { return o.mm != null && isFinite(o.mm) ? Math.abs(o.mm) / 10 : fallback; }
  let leanAnchors = null;
  function computeLeanAnchors() {
    const box = (file) => {
      const mesh = meshes[file];
      const pos = mesh && mesh.userData.basePositions;
      if (!pos) return null;
      const b = { minX: Infinity, maxX: -Infinity, minZ: Infinity };
      for (let i = 0; i < pos.length; i += 3) {
        if (pos[i] < b.minX) b.minX = pos[i];
        if (pos[i] > b.maxX) b.maxX = pos[i];
        if (pos[i + 2] + mesh.position.z < b.minZ) b.minZ = pos[i + 2] + mesh.position.z;
      }
      b.midX = (b.minX + b.maxX) / 2;
      return b;
    };
    const hoop = box("Main rollbar.stl"), front = box("Transverse member.stl");
    const rearL = box("Foot rear left.stl"), rearR = box("Foot rear right.stl");
    if (!hoop || !front || !rearL || !rearR) return null;
    const dir = front.midX > hoop.midX ? 1 : -1; // world X sign pointing toward the front
    const a = {
      dir, z0: hoop.minZ,
      bandFront: dir > 0 ? hoop.maxX : hoop.minX, bandRear: dir > 0 ? hoop.minX : hoop.maxX,
      frontX: front.midX, rearX: (rearL.midX + rearR.midX) / 2,
    };
    // Each backstay's two ends: the mean X of its vertices near its highest
    // and lowest points (the tube's end faces), averaged over both sides.
    const ends = ["Left backstay.stl", "Right backstay.stl"].map((file) => {
      const mesh = meshes[file];
      const pos = mesh && mesh.userData.basePositions;
      if (!pos) return null;
      const dz = mesh.position.z;
      let zMax = -Infinity, zMin = Infinity;
      for (let i = 2; i < pos.length; i += 3) { zMax = Math.max(zMax, pos[i] + dz); zMin = Math.min(zMin, pos[i] + dz); }
      let tx = 0, tn = 0, bx = 0, bn = 0;
      for (let i = 0; i < pos.length; i += 3) {
        const z = pos[i + 2] + dz;
        if (z > zMax - 3) { tx += pos[i]; tn++; }
        if (z < zMin + 3) { bx += pos[i]; bn++; }
      }
      return { topX: tx / tn, topZ: zMax, footX: bx / bn, footZ: zMin };
    }).filter(Boolean);
    if (ends.length) {
      const avg = (k) => ends.reduce((sum, e) => sum + e[k], 0) / ends.length;
      a.stayTopZ = avg("topZ");
      a.stayFootZ = avg("footZ");
      a.stayTopRear = (a.bandRear - avg("topX")) * dir;  // rearward distance behind the hoop's rear face
      a.stayFootRear = (a.bandRear - avg("footX")) * dir;
      a.stayHeight = Math.max(1, a.stayTopZ - a.stayFootZ);
      a.modeledBackstayDeg = (Math.atan2(a.stayFootRear - a.stayTopRear, a.stayHeight) * 180) / Math.PI;
    }
    // The main hoop's straight top: its Y extent near its highest point.
    {
      const mesh = meshes["Main rollbar.stl"];
      const pos = mesh.userData.basePositions;
      let zMax = -Infinity;
      for (let i = 2; i < pos.length; i += 3) zMax = Math.max(zMax, pos[i]);
      let yMin = Infinity, yMax = -Infinity;
      for (let i = 0; i < pos.length; i += 3) if (pos[i + 2] > zMax - 5) { yMin = Math.min(yMin, pos[i + 1]); yMax = Math.max(yMax, pos[i + 1]); }
      a.hoopTopWidth = yMax - yMin;
      a.centerY = (yMin + yMax) / 2;
      a.hoopHeight = zMax + mesh.position.z - a.z0;
      // Its front face low and high (below the bend into its top) -- a
      // leaning hoop's foremost point is at one end only.
      const frontAt = (z0, z1) => {
        let f = -Infinity;
        for (let i = 0; i < pos.length; i += 3) { const z = pos[i + 2] + mesh.position.z; if (z >= z0 && z < z1) f = Math.max(f, pos[i] * dir); }
        return isFinite(f) ? f * dir : null;
      };
      const zTop = zMax + mesh.position.z;
      a.hoopFrontLo = { z: a.z0 + 5, x: frontAt(a.z0, a.z0 + 10) };
      a.hoopFrontHi = { z: zTop - 20, x: frontAt(zTop - 25, zTop - 15) };
      // The hoop's centerline, as the mean of its vertices in 2-degree
      // sectors around a point near its middle (0 = straight up, negative
      // = the lower-Y side) -- inner and outer surface average out to the
      // tube's center -- with cumulative arc length s, left foot to right.
      const cy = a.centerY, cz = a.z0 + a.hoopHeight * 0.45;
      const bins = new Map();
      for (let i = 0; i < pos.length; i += 3) {
        const y = pos[i + 1], z = pos[i + 2] + mesh.position.z;
        const key = Math.round((Math.atan2(y - cy, z - cz) * 180) / Math.PI / 2);
        const b = bins.get(key) || { x: 0, y: 0, z: 0, n: 0 };
        b.x += pos[i]; b.y += y; b.z += z; b.n++;
        bins.set(key, b);
      }
      let s = 0, prev = null;
      a.hoopCurve = [...bins.keys()].sort((p, q) => p - q).map((key) => {
        const b = bins.get(key);
        const pt = { phi: key * 2, p: new THREE.Vector3(b.x / b.n, b.y / b.n, b.z / b.n) };
        if (prev) s += pt.p.distanceTo(prev);
        prev = pt.p;
        pt.s = s;
        return pt;
      });
      a.hoopCenterS = a.hoopCurve.reduce((best, c) => (Math.abs(c.phi) < Math.abs(best.phi) ? c : best)).s;
      a.hoopCy = cy; a.hoopCz = cz;
    }
    // Each front lateral's leg + windscreen pillar as a centerline, bottom
    // to top: the mean of its vertices in 2-unit height slices, below the
    // roof run (which starts at the transverse member's height). s = arc
    // length from the foot.
    {
      const tm = meshes["Transverse member.stl"];
      let tz = Infinity;
      if (tm) { const tp = tm.userData.basePositions; for (let i = 2; i < tp.length; i += 3) tz = Math.min(tz, tp[i] + tm.position.z); }
      a.pillarCurves = {};
      [["left", "Front left lateral.stl"], ["right", "Front right lateral.stl"]].forEach(([side, file]) => {
        const mesh = meshes[file];
        const pos = mesh && mesh.userData.basePositions;
        if (!pos || !isFinite(tz)) return;
        const bins = new Map();
        for (let i = 0; i < pos.length; i += 3) {
          const z = pos[i + 2] + mesh.position.z;
          if (z >= tz - 2) continue;
          const key = Math.floor(z / 2);
          const b = bins.get(key) || { x: 0, y: 0, z: 0, n: 0 };
          b.x += pos[i]; b.y += pos[i + 1]; b.z += z; b.n++;
          bins.set(key, b);
        }
        let s = 0, prev = null;
        a.pillarCurves[side] = [...bins.keys()].sort((p, q) => p - q).map((key) => {
          const b = bins.get(key);
          const p = new THREE.Vector3(b.x / b.n, b.y / b.n, b.z / b.n);
          if (prev) s += p.distanceTo(prev);
          prev = p;
          return { p, s };
        });
        // Its roof run (from the transverse member's height up), front to
        // rear: the mean of its vertices in 2-unit fore/aft slices. s = arc
        // length from the front.
        const roofBins = new Map();
        for (let i = 0; i < pos.length; i += 3) {
          const z = pos[i + 2] + mesh.position.z;
          if (z < tz - 2) continue;
          const key = Math.floor((pos[i] * a.dir) / 2);
          const b = roofBins.get(key) || { x: 0, y: 0, z: 0, n: 0 };
          b.x += pos[i]; b.y += pos[i + 1]; b.z += z; b.n++;
          roofBins.set(key, b);
        }
        s = 0; prev = null;
        a.roofCurves = a.roofCurves || {};
        a.roofCurves[side] = [...roofBins.keys()].sort((p, q) => q - p).map((key) => {
          const b = roofBins.get(key);
          const p = new THREE.Vector3(b.x / b.n, b.y / b.n, b.z / b.n);
          if (prev) s += p.distanceTo(prev);
          prev = p;
          return { p, s };
        });
      });
    }
    // Which way along Y the car's left side is (from the left backstay).
    {
      const m = meshes["Left backstay.stl"], p = m && m.userData.basePositions;
      let sy = 0;
      if (p) for (let i = 1; i < p.length; i += 3) sy += p[i];
      a.leftSignY = p && sy / (p.length / 3) < a.centerY ? -1 : 1;
    }
    // Each backstay as a straight line, top to foot (world coordinates).
    a.stayLines = ["Left backstay.stl", "Right backstay.stl"].map((file) => {
      const mesh = meshes[file];
      const pos = mesh && mesh.userData.basePositions;
      if (!pos) return null;
      const dz = mesh.position.z;
      let zMax = -Infinity, zMin = Infinity;
      for (let i = 2; i < pos.length; i += 3) { zMax = Math.max(zMax, pos[i] + dz); zMin = Math.min(zMin, pos[i] + dz); }
      const top = new THREE.Vector3(), foot = new THREE.Vector3();
      let tn = 0, fn = 0;
      for (let i = 0; i < pos.length; i += 3) {
        const p = new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2] + dz);
        if (p.z > zMax - 3) { top.add(p); tn++; }
        if (p.z < zMin + 3) { foot.add(p); fn++; }
      }
      return tn && fn ? { file, top: top.multiplyScalar(1 / tn), foot: foot.multiplyScalar(1 / fn) } : null;
    }).filter(Boolean);
    // Each front leg's lower part: its mean X at the floor, and the height
    // (its bend) where its centerline starts running back along the pillar.
    const legs = ["Front left lateral.stl", "Front right lateral.stl"].map((file) => {
      const mesh = meshes[file];
      const pos = mesh && mesh.userData.basePositions;
      if (!pos) return null;
      const dz = mesh.position.z;
      let zMin = Infinity;
      for (let i = 2; i < pos.length; i += 3) zMin = Math.min(zMin, pos[i] + dz);
      const sliceX = (z0, z1) => {
        let sx = 0, n = 0;
        for (let i = 0; i < pos.length; i += 3) { const z = pos[i + 2] + dz; if (z >= z0 && z < z1) { sx += pos[i]; n++; } }
        return n ? sx / n : null;
      };
      const footX = sliceX(zMin, zMin + 10);
      let fLo = Infinity, fHi = -Infinity; // the tube's radius, across it at the foot
      for (let i = 0; i < pos.length; i += 3) { const z = pos[i + 2] + dz; if (z >= zMin + 2 && z < zMin + 10) { fLo = Math.min(fLo, pos[i]); fHi = Math.max(fHi, pos[i]); } }
      let bendZ = null;
      for (let z = zMin + 10; z < zMin + 200; z += 2) {
        const x = sliceX(z, z + 2);
        if (x != null && Math.abs(x - footX) > 2) { bendZ = z; break; }
      }
      if (bendZ == null || footX == null) return null;
      // The upper part, along the windscreen pillar up to the roof: its
      // slope read between 20% and 60% of the way from the bend to the top
      // (clear of the bend and of the curve into the roof).
      let zMax = -Infinity;
      for (let i = 2; i < pos.length; i += 3) zMax = Math.max(zMax, pos[i] + dz);
      const zLo = bendZ + 0.2 * (zMax - bendZ), zHi = bendZ + 0.6 * (zMax - bendZ);
      const xLo = sliceX(zLo, zLo + 4), xHi = sliceX(zHi, zHi + 4);
      if (xLo == null || xHi == null || zHi - zLo < 10) return { footX, footZ: zMin, footR: fHi > fLo ? (fHi - fLo) / 2 : 2, bendZ, bendX: sliceX(bendZ - 6, bendZ - 2) };
      const upTan = ((xLo - xHi) * dir) / (zHi - zLo);
      // The fixed point: the top of the straight part, where the leg leaves
      // that line to curve into the roof.
      // (Up the line from the slope's upper reading until a slice's center
      // strays off it by more than a centimeter or so.)
      let pz = zHi;
      for (let z = zHi + 2; z < zMax - 4; z += 2) {
        const x = sliceX(z, z + 4);
        if (x == null || Math.abs((x - xHi) * dir + upTan * (z - zHi)) > 1.5) break;
        pz = z;
      }
      const upper = { upHiZ: pz + 2, upHiX: xHi - dir * upTan * (pz + 2 - zHi), upTan };
      return Object.assign({ footX, footZ: zMin, footR: fHi > fLo ? (fHi - fLo) / 2 : 2, bendZ, bendX: sliceX(bendZ - 6, bendZ - 2) }, upper);
    }).filter(Boolean);
    if (legs.length) {
      const avg = (k) => legs.reduce((sum, e) => sum + e[k], 0) / legs.length;
      a.legFootZ = avg("footZ");
      a.legBendZ = avg("bendZ");
      a.legRadius = avg("footR");
      a.legAhead = Math.max(1, (avg("footX") - a.bandFront) * dir); // how far ahead of the hoop the front legs stand
      // As modeled: how far the bend sits behind the foot, over the leg's height.
      a.modeledFrontTan = ((avg("footX") - avg("bendX")) * dir) / Math.max(1, a.legBendZ - a.legFootZ);
      if (legs.every((e) => e.upTan != null)) {
        a.modeledUpperTan = avg("upTan");
        a.upHiZ = avg("upHiZ");
        a.upHiAhead = (avg("upHiX") - a.bandFront) * dir;
      }
    }
    // Where the door bars cross (253-9's X), ahead of the hoop: the middle
    // of their run along the car -- the furthest back the windscreen
    // pillar's top can go. (Without them: halfway from the legs to the hoop.)
    {
      const mids = Object.keys(meshes).filter((f) => /^(Left|Right) door bar [12]-  253-9\.stl$/.test(f)).map((f) => {
        const b = box(f);
        return b ? (b.midX - a.bandFront) * dir : null;
      }).filter((m) => m != null);
      a.doorXAhead = mids.length ? mids.reduce((s, m) => s + m, 0) / mids.length : a.legAhead != null ? a.legAhead / 2 : null;
    }
    // The main rollbar's own lean as modeled (it isn't quite vertical: about
    // 5 degrees back), as a tangent the way an entered angle is (> 0: its top
    // forward) -- fitted on its legs' straight run, seen from the side -- so
    // the angle entered is the angle drawn.
    {
      const mesh = meshes["Main rollbar.stl"], pos = mesh && mesh.userData.basePositions;
      a.modeledLeanTan = 0;
      if (pos && a.centerY != null && a.hoopTopWidth) {
        let zTop = -Infinity;
        for (let i = 2; i < pos.length; i += 3) zTop = Math.max(zTop, pos[i] + mesh.position.z);
        let n = 0, mx = 0, mz = 0;
        const legs = [];
        for (let i = 0; i < pos.length; i += 3) {
          const x = pos[i] + mesh.position.x, y = pos[i + 1] + mesh.position.y, z = pos[i + 2] + mesh.position.z;
          if (Math.abs(y - a.centerY) > 0.4 * a.hoopTopWidth && z > a.z0 + 15 && z < a.z0 + 0.75 * (zTop - a.z0)) { legs.push([x, z]); mx += x; mz += z; n++; }
        }
        if (n > 10) {
          mx /= n; mz /= n;
          let sxz = 0, szz = 0;
          legs.forEach(([x, z]) => { sxz += (x - mx) * (z - mz); szz += (z - mz) ** 2; });
          if (szz) a.modeledLeanTan = (sxz / szz) * dir;
        }
      }
    }
    return a;
  }
  // The front laterals in three parts: the leg, upright from the foot to the
  // bend; the windscreen pillar, from the bend up to the roof corner (with
  // the transverse member); and the roof run back to the main hoop. Both
  // angles pivot about the bend, which stays put: the lower one swings the
  // foot (frontK: tan(new) - tan(modeled)), the upper one the pillar
  // (upperK), whose top slides along the roof at the same height -- the
  // pillar gets longer or shorter, the roof run shorter or longer behind it,
  // the leg and the roof run themselves unchanged (up to the door bars' X;
  // past it the roof comes down instead: frontUpperPlan, roofDrop). Returns a point's fore/aft
  // shift (ahead of the hoop positive), faded to 0 toward the main hoop
  // against where the lateral stands at that height, so bars from the
  // laterals to the hoop stretch rather than move.
  function frontLegShift(a, frontK, upperK) {
    const bz = a.legBendZ, fz = a.legFootZ, r = a.legRadius || 2.5;
    const hZ = a.upHiZ != null ? a.upHiZ : null;
    const s1 = -frontK, s2 = hZ != null ? -upperK : 0;
    // (Rounded where the slope changes, as a tube is bent -- a parabola over
    // a few tube widths either side -- not a sharp corner.)
    const h1 = Math.max(0, Math.min(4 * r, 0.45 * (bz - fz), hZ != null ? 0.45 * (hZ - bz) : Infinity));
    const h2 = hZ != null ? Math.max(0, Math.min(4 * r, 0.45 * (hZ - bz))) : 0;
    const g = (d, h) => (h <= 0 ? Math.max(0, d) : d <= -h ? 0 : d >= h ? d : ((d + h) * (d + h)) / (4 * h));
    const D = (z) => s1 * (z - bz) + (s2 - s1) * g(z - bz, h1) - (hZ != null ? s2 * g(z - hZ, h2) : 0);
    // Where the lateral stands (ahead of the hoop) at a height, as modeled.
    const tf0 = a.modeledFrontTan, tu0 = a.modeledUpperTan || 0;
    const bA = a.legAhead - tf0 * (bz - fz);
    const M = (z) => (z < bz ? bA - tf0 * (z - bz) : bA - tu0 * (Math.min(z, hZ != null ? hZ : z) - bz));
    // (Ahead of the main hoop's front face at that height -- a leaning hoop's
    // isn't at the same place top and bottom.)
    return (x, z) => {
      const off = hoopFrontOffset(a, z);
      const ahead = (x - a.bandFront) * a.dir - off;
      if (ahead <= 0) return 0;
      return D(z) * Math.min(1, ahead / Math.max(1, M(z) - off - r));
    };
  }
  // How far the main hoop's front face at a height sits ahead of its
  // foremost point (0 or negative).
  function hoopFrontOffset(a, z) {
    const lo = a.hoopFrontLo, hi = a.hoopFrontHi;
    if (!lo || !hi || lo.x == null || hi.x == null || hi.z - lo.z < 1) return 0;
    const t = Math.max(0, Math.min(1, (z - lo.z) / (hi.z - lo.z)));
    return (lo.x + (hi.x - lo.x) * t - a.bandFront) * a.dir;
  }
  // The upper angle (degrees) as the pillar takes it: its top can't go back
  // past the door bars' X (a.doorXAhead) -- a pillar laid back further only
  // gets there lower, so the roof (and the main hoop's top, the backstays'
  // tops, everything up there) comes down to it: a low-roofed car. Returns
  // { upperK (as frontLegShift takes it, before the roof comes down), s (the
  // share of the bend-to-roof height left: 1 = the roof where modeled) }.
  function frontUpperPlan(a, deg) {
    if (deg == null || a.modeledUpperTan == null || a.upHiZ == null) return { upperK: 0, s: 1 };
    const tu = Math.tan((deg * Math.PI) / 180);
    const rise = a.upHiZ - a.legBendZ;
    const bendAhead = a.legAhead - a.modeledFrontTan * (a.legBendZ - a.legFootZ);
    const runMax = Math.max(1, bendAhead - (a.doorXAhead != null ? a.doorXAhead : bendAhead / 2));
    const s = tu * rise > runMax ? Math.max(0.25, runMax / (tu * rise)) : 1;
    return { upperK: tu * s - a.modeledUpperTan, s };
  }
  // The roof coming down (frontUpperPlan's s < 1): a point's vertical move at
  // a height -- none up to the front legs' bend, the bend-to-roof height
  // squeezed to s of itself, everything above it down by the height lost
  // (rounded at both ends, as frontLegShift's bends are).
  function roofDrop(a, s) {
    const bz = a.legBendZ, hZ = a.upHiZ, r = a.legRadius || 2.5;
    const h1 = Math.max(0, Math.min(4 * r, 0.45 * (bz - a.legFootZ), 0.45 * (hZ - bz)));
    const h2 = Math.max(0, Math.min(4 * r, 0.45 * (hZ - bz)));
    const g = (d, h) => (h <= 0 ? Math.max(0, d) : d <= -h ? 0 : d >= h ? d : ((d + h) * (d + h)) / (4 * h));
    return (z) => -(1 - s) * (g(z - bz, h1) - g(z - hZ, h2));
  }
  // A tube remapped so it stays round where the side-plane move `map`
  // ((x, z) of a world point -> its [dx, dz]) tilts or squeezes it: each
  // vertex goes with the nearest point of its centerline `line` (world
  // points), its offset from that point turned (in the side plane) as the
  // centerline turns there. Returns the vertex's [dx, dz].
  function tubeFollow(line, map, v) {
    let best = null;
    for (let i = 1; i < line.length; i++) {
      const p0 = line[i - 1], p1 = line[i];
      const ex = p1.x - p0.x, ey = p1.y - p0.y, ez = p1.z - p0.z;
      const L2 = ex * ex + ey * ey + ez * ez;
      if (L2 < 1e-9) continue;
      const t = Math.max(0, Math.min(1, ((v.x - p0.x) * ex + (v.y - p0.y) * ey + (v.z - p0.z) * ez) / L2));
      const px = p0.x + ex * t, py = p0.y + ey * t, pz = p0.z + ez * t;
      const d2 = (v.x - px) ** 2 + (v.y - py) ** 2 + (v.z - pz) ** 2;
      if (!best || d2 < best.d2) best = { d2, px, py, pz, ex, ez, L: Math.sqrt(L2) };
    }
    if (!best) return map(v.x, v.z);
    const { px, pz, ex, ez, L } = best;
    const e = 1, ux = ex / L, uz = ez / L;
    const [d0x, d0z] = map(px, pz);
    // (the centerline's direction there, before and after)
    const [fx, fz] = map(px + ux * e, pz + uz * e), [bx, bz] = map(px - ux * e, pz - uz * e);
    const th = Math.atan2(uz + (fz - bz) / (2 * e), ux + (fx - bx) / (2 * e)) - Math.atan2(uz, ux);
    const ox = v.x - px, oz = v.z - pz, c = Math.cos(th), s = Math.sin(th);
    return [px + d0x + ox * c - oz * s - v.x, pz + d0z + ox * s + oz * c - v.z];
  }
  // How far (rearward, world units) the backstay feet must move so the
  // backstays make backstayDeg from vertical, given the main hoop lean k
  // (which carries the backstays' tops forward or back).
  function backstayFootShift(a, k) {
    if (backstayDeg == null || a.stayHeight == null) return 0;
    const topRear = a.stayTopRear - k * (a.stayTopZ - a.z0);
    return topRear + a.stayHeight * Math.tan((backstayDeg * Math.PI) / 180) - a.stayFootRear;
  }
  // 0 in the main hoop's plane and at the backstays' tops, 1 at their feet
  // (and below/behind them) -- linear along each backstay.
  function backstayWeight(a, x, z) {
    const r = (a.bandRear - x) * a.dir;
    if (r <= 0 || a.stayHeight == null) return 0;
    const byDepth = r / Math.max(1, a.stayFootRear);
    const byHeight = (a.stayTopZ - z) / a.stayHeight;
    return Math.max(0, Math.min(1, byDepth, byHeight));
  }
  function leanWeight(a, x) {
    const f = (x - a.bandFront) * a.dir; // > 0: forward of the hoop's plane
    const r = (a.bandRear - x) * a.dir;  // > 0: behind it
    if (f > 0) return Math.max(0, 1 - f / Math.max(1, Math.abs(a.frontX - a.bandFront)));
    if (r > 0) return Math.max(0, 1 - r / Math.max(1, Math.abs(a.bandRear - a.rearX)));
    return 1;
  }
  // How far (a vector) a bar end at world point `here` moves for an
  // "alongHoop"/"alongBackstay" junction offset -- the difference between
  // where its host tube's centerline is next to it now, and where that
  // centerline is after sliding the given distance along it. Both points
  // are taken on the host tube as DEFORMED (`deform`: the angle fields --
  // hoop lean, backstay/front rollbar angles), so the end follows the tube
  // where it's actually drawn, not where it was modeled.
  function junctionSlide(a, o, here, deform) {
    if (o.move === "alongHoop" && a.hoopCurve && a.hoopCurve.length > 1) {
      const c = a.hoopCurve;
      const phi = (Math.atan2(here.y - a.hoopCy, here.z - a.hoopCz) * 180) / Math.PI;
      const near = c.reduce((best, pt) => (Math.abs(pt.phi - phi) < Math.abs(best.phi - phi) ? pt : best));
      const d = offsetDist(o, o.end === "top" ? a.hoopTopWidth / 6 : a.hoopHeight / 8);
      // Toward the middle of the top, never past it.
      const target = near.s < a.hoopCenterS ? Math.min(a.hoopCenterS, near.s + d) : Math.max(a.hoopCenterS, near.s - d);
      const at = (s) => {
        for (let i = 1; i < c.length; i++) {
          if (c[i].s >= s) {
            const f = (s - c[i - 1].s) / Math.max(1e-6, c[i].s - c[i - 1].s);
            return c[i - 1].p.clone().lerp(c[i].p, f);
          }
        }
        return c[c.length - 1].p.clone();
      };
      return deform(at(target)).sub(deform(near.p));
    }
    if (o.move === "haloSide") {
      const h = haloCurves[o.side], at = h && haloPointAt(o.side, h.bendEnd - Math.abs(o.mm || 0) / 10);
      if (at) at.z -= 1; // (its cut end stays inside the halo's tube)
      return at ? deform(at.clone()).sub(deform(here.clone())) : null;
    }
    if (o.move === "alongPillar" && a.pillarCurves && a.pillarCurves[o.side] && a.pillarCurves[o.side].length > 1) {
      const c = a.pillarCurves[o.side];
      const near = c.reduce((best, pt) => (pt.p.distanceTo(here) < best.p.distanceTo(here) ? pt : best));
      const d = offsetDist(o, a.hoopHeight / 8);
      const at = (curve, s) => {
        for (let i = 1; i < curve.length; i++) {
          if (curve[i].s >= s) return curve[i - 1].p.clone().lerp(curve[i].p, (s - curve[i - 1].s) / Math.max(1e-6, curve[i].s - curve[i - 1].s));
        }
        return curve[curve.length - 1].p.clone();
      };
      // A top end entered negative (o.mm, in mm) sits behind the transverse
      // member: that far back along the roof run of the lateral.
      const roof = a.roofCurves && a.roofCurves[o.side];
      if (o.end === "top" && o.mm != null && o.mm < 0 && roof && roof.length > 1) {
        const from = roof.reduce((best, pt) => (pt.p.distanceTo(here) < best.p.distanceTo(here) ? pt : best));
        return deform(at(roof, Math.min(roof[roof.length - 1].s, from.s - o.mm / 10))).sub(deform(from.p));
      }
      // A top end drops down the windscreen pillar by the distance entered
      // (o.mm), never past the bend where the pillar stops following the
      // windscreen (without a distance: halfway there); a bottom end rises a
      // set distance up the leg.
      const bend = a.legBendZ != null ? c.reduce((best, pt) => (Math.abs(pt.p.z - a.legBendZ) < Math.abs(best.p.z - a.legBendZ) ? pt : best)) : null;
      const floor = bend && bend.s < near.s ? bend.s : 0;
      const target = o.end === "top"
        ? (o.mm != null ? Math.max(floor, near.s - Math.abs(o.mm) / 10) : bend && bend.s < near.s ? (near.s + bend.s) / 2 : Math.max(0, near.s - d))
        : Math.min(c[c.length - 1].s, near.s + d);
      return deform(at(c, target)).sub(deform(near.p));
    }
    if (o.move === "alongBackstay" && a.stayLines && a.stayLines.length) {
      // The backstay on this end's side of the car.
      const line = a.stayLines.reduce((best, l) => (Math.abs(l.top.y - here.y) < Math.abs(best.top.y - here.y) ? l : best));
      // The backstay's own top may itself be drawn off its junction
      // (pulled inward) -- follow the backstay as drawn.
      const top = line.top.clone();
      if (junctionOffsets.some((j) => j.file === line.file && j.move === "inward")) {
        const j = junctionOffsets.find((x) => x.file === line.file && x.move === "inward");
        top.y += (a.centerY - top.y >= 0 ? 1 : -1) * offsetDist(j, a.hoopTopWidth * (j.frac || 1 / 3));
      }
      // Where this end meets the backstay (as a fraction foot -> top), then
      // the same backstay as drawn, the distance entered (or a sixth of its
      // length) further from the junction: the end lands exactly on it,
      // moved backstay or not.
      const ab = line.top.clone().sub(line.foot);
      const tHere = Math.max(0, Math.min(1, here.clone().sub(line.foot).dot(ab) / ab.lengthSq()));
      const onHost = line.foot.clone().addScaledVector(ab, tHere);
      const step = offsetDist(o, ab.length() / 6) / Math.max(1e-6, ab.length());
      const tTarget = Math.max(0, Math.min(1, tHere + (o.end === "top" ? -1 : 1) * step));
      const footD = deform(line.foot), topD = deform(top);
      return footD.lerp(topD, tTarget).sub(deform(onHost));
    }
    return null;
  }
  // Re-derives each mesh's deformed positions from its undeformed ones, only
  // where the angle, the mesh's placement (setMeshTransforms) or its
  // geometry variant (applyState's subdivisions) changed since last time.
  function applyMainHoopLean() {
    if (!leanAnchors) leanAnchors = computeLeanAnchors();
    const a = leanAnchors;
    if (!a) return;
    // (the entered angle, from the hoop as modeled; none entered: as modeled)
    const k = leanDeg == null ? 0 : Math.tan((leanDeg * Math.PI) / 180) - (a.modeledLeanTan || 0);
    const kt = Math.tan((twistDeg * Math.PI) / 180);
    // -1..1 across the hoop's width, +1 on the car's left side.
    const sideOf = (q) => Math.max(-1, Math.min(1, ((q.y - a.centerY) / Math.max(1, a.hoopTopWidth / 2)) * a.leftSignY));
    const shift = backstayFootShift(a, k);
    const frontK = frontDeg == null || a.modeledFrontTan == null ? 0 : Math.tan((frontDeg * Math.PI) / 180) - a.modeledFrontTan;
    const plan = frontUpperPlan(a, frontUpperDeg);
    const upperK = plan.upperK;
    // (the roof come down: a pillar laid back to the door bars' X -- see frontUpperPlan)
    const zDrop = plan.s < 1 ? roofDrop(a, plan.s) : null;
    // Both pivot about the bend (see frontLegShift).
    const legField = (frontK || upperK) && a.legBendZ != null ? frontLegShift(a, frontK, upperK) : null;
    const v = new THREE.Vector3();
    const inv = new THREE.Matrix4();
    // The angle fields' fore/aft shift at an undeformed world point, and
    // that point deformed (a copy).
    const fieldDx = (q) => a.dir * (k + (kt ? kt * sideOf(q) : 0)) * (q.z - a.z0) * leanWeight(a, q.x)
      + (shift ? -a.dir * shift * backstayWeight(a, q.x, q.z) : 0)
      + (legField ? a.dir * legField(q.x, q.z) : 0);
    const deform = (q) => { const c = q.clone(); c.x += fieldDx(q); if (zDrop) c.z += zDrop(q.z); return c; };
    // Backstays whose top is drawn pulled inward (off their junction), and
    // how far each one has moved at a given point along it -- bars welded
    // along a backstay (FOLLOWS_BACKSTAY) carry their ends with it.
    const hostMoves = (a.stayLines || []).map((line) => {
      const j = junctionOffsets.find((x) => x.file === line.file && x.move === "inward");
      return j ? { line, sign: a.centerY - line.top.y >= 0 ? 1 : -1, amt: offsetDist(j, a.hoopTopWidth * (j.frac || 1 / 3)) } : null;
    }).filter(Boolean);
    const hostKey = hostMoves.map((h) => h.line.file + ":" + h.amt.toFixed(2)).join(",");
    const hostShiftAt = (q) => {
      for (const h of hostMoves) {
        const ab = h.line.top.clone().sub(h.line.foot);
        const t = Math.max(0, Math.min(1, q.clone().sub(h.line.foot).dot(ab) / ab.lengthSq()));
        if (q.distanceTo(h.line.foot.clone().addScaledVector(ab, t)) < 8) return h.sign * h.amt * t;
      }
      return 0;
    };
    // Each side's door bars bent outward (doorProfile): what's welded to them
    // along the way -- the X's bars, 253-15's 2 pieces where they meet the
    // door bar, the gussets there and at the X -- moves out with them.
    const doorOut = {};
    Object.keys(doorBends).forEach((f) => {
      const m = /^(Left|Right) door bar/.exec(f);
      if (!m || doorOut[m[1].toLowerCase()]) return;
      const pr = doorProfile(f, doorBends[f], a.centerY);
      if (pr) doorOut[m[1].toLowerCase()] = pr;
    });
    Object.keys(meshes).forEach((file) => {
      if (LEAN_EXEMPT.has(file) || DERIVED_FILES.has(file)) return;
      const mesh = meshes[file];
      const base = mesh.userData.basePositions;
      if (!base) return;
      if (mesh.matrixAutoUpdate) mesh.updateMatrix();
      const offs = a.hoopTopWidth ? junctionOffsets.filter((o) => o.file === file) : [];
      const follows = hostMoves.length && FOLLOWS_BACKSTAY.test(file);
      const bend = doorBends[file];
      const sideM = /(^|\s)(left|right)[ .]/i.exec(file);
      const prof = sideM ? doorOut[sideM[2].toLowerCase()] : null;
      const bendKnot = bend && !bend.xPair ? bendKnots(bend.from || file, bend.bends) : null;
      const remapX = bend && bend.xPair ? (prof ? (q) => { q.y += profileAt(prof, q.x); } : null)
        : bend && bendKnot ? bendRemap(bend, bendKnot, a.centerY) : null;
      const doorDy = prof && !bend ? doorFollower(file, prof, mesh, sideM[2].toLowerCase()) : null;
      const key = k === 0 && kt === 0 && shift === 0 && frontK === 0 && upperK === 0 && !zDrop && !offs.length && !follows && !remapX && !doorDy ? "0" : k.toFixed(6) + "|" + kt.toFixed(6) + "|" + shift.toFixed(3) + "|" + frontK.toFixed(6) + "|" + upperK.toFixed(6) + "|" + plan.s.toFixed(4) + "|" + JSON.stringify(offs) + "|" + (follows ? hostKey : "") + "|" + (remapX ? JSON.stringify(bend) : "") + "|" + (doorDy || (bend && bend.xPair) ? JSON.stringify(prof) : "") + "|" + mesh.matrix.elements.map((e) => e.toFixed(3)).join(",");
      if ((mesh.userData.leanKey || "0") === key) return;
      mesh.userData.leanKey = key;
      const geometry = mesh.geometry;
      if (key === "0") {
        geometry.setAttribute("position", new THREE.BufferAttribute(base, 3));
      } else {
        let attr = geometry.attributes.position;
        if (attr.array === base || attr.array.length !== base.length) {
          attr = new THREE.BufferAttribute(new Float32Array(base.length), 3);
          geometry.setAttribute("position", attr);
        }
        const out = attr.array;
        inv.copy(mesh.matrix).invert();
        // This bar's own extent along the axis its ends are picked by
        // (height for top/bottom, fore-aft toward the front for front/rear)
        // and each end's side of the car (read off the undeformed bar).
        const along = (o, p) => (o.end === "front" || o.end === "rear" ? p.x * a.dir : p.z);
        const hiEnd = (o) => o.end === "top" || o.end === "front";
        let barMin = { z: Infinity, f: Infinity }, barMax = { z: -Infinity, f: -Infinity };
        const ends = [];
        if (offs.length) {
          for (let i = 0; i < base.length; i += 3) {
            v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrix);
            barMin.z = Math.min(barMin.z, v.z); barMax.z = Math.max(barMax.z, v.z);
            barMin.f = Math.min(barMin.f, v.x * a.dir); barMax.f = Math.max(barMax.f, v.x * a.dir);
          }
          offs.forEach((o) => {
            const key = o.end === "front" || o.end === "rear" ? "f" : "z";
            const lo = barMin[key], hi = barMax[key];
            // Centers of this end and of the bar's other end.
            const here = new THREE.Vector3(), there = new THREE.Vector3();
            let n = 0, m = 0;
            for (let i = 0; i < base.length; i += 3) {
              v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrix);
              const q = along(o, v);
              const atHi = q > hi - 3, atLo = q < lo + 3;
              if (hiEnd(o) ? atHi : atLo) { here.add(v); n++; }
              if (hiEnd(o) ? atLo : atHi) { there.add(v); m++; }
            }
            if (n) here.multiplyScalar(1 / n);
            if (m) there.multiplyScalar(1 / m);
            ends.push({
              o, lo, span: Math.max(1, hi - lo),
              inwardSign: a.centerY - (n ? here.y : a.centerY) >= 0 ? 1 : -1,
              slide: n ? junctionSlide(a, o, here, deform) : null,
            });
          });
        }
        // A bar welded along a moved backstay: how far each of its ends moves
        // with the backstay there. Its ends: along its longest extent -- its
        // lowest / highest for a diagonal, its left / right for one across
        // (253-18), whose two ends are at the same height.
        let follow = null;
        if (follows) {
          const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
          for (let i = 0; i < base.length; i += 3) {
            v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrix);
            [v.x, v.y, v.z].forEach((c, j) => { mn[j] = Math.min(mn[j], c); mx[j] = Math.max(mx[j], c); });
          }
          const ext = mx.map((m, j) => m - mn[j]);
          const ax = ext[2] >= ext[0] && ext[2] >= ext[1] ? 2 : ext[1] >= ext[0] ? 1 : 0;
          const comp = (q) => (ax === 0 ? q.x : ax === 1 ? q.y : q.z);
          const aLo = mn[ax], aHi = mx[ax];
          const lo = new THREE.Vector3(), hi = new THREE.Vector3();
          let nl = 0, nh = 0;
          for (let i = 0; i < base.length; i += 3) {
            v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrix);
            const c = comp(v);
            if (c < aLo + 3) { lo.add(v); nl++; }
            if (c > aHi - 3) { hi.add(v); nh++; }
          }
          // (a diagonal's end slid along its backstay itself -- a junction offset -- isn't moved again)
          const slides = (end) => ax === 2 && offs.some((o) => o.end === end && o.move === "alongBackstay");
          const sLo = nl && !slides("bottom") ? hostShiftAt(lo.multiplyScalar(1 / nl)) : 0;
          const sHi = nh && !slides("top") ? hostShiftAt(hi.multiplyScalar(1 / nh)) : 0;
          if (sLo || sHi) follow = { comp, lo: aLo, span: Math.max(1, aHi - aLo), sLo, sHi };
        }
        // A straight bar running up a front leg (253-15, from its foot to the
        // roof corner): its ends move with the leg and it stays straight
        // between them, rather than taking the leg's bend. A 2-bar build is
        // still one straight line, seen from the side, from the lower half's
        // foot to the upper half's top: both halves, and the gussets where they
        // meet the door bar, follow that line (the junction slides along the
        // door bar).
        let legStraight = null;
        const half = /^253-15 (left|right) (lower|upper)\.stl$/.exec(file) || /^253-15 gusset (left|right) /.exec(file);
        if ((legField || zDrop) && (half || /^253-15 (Left|Right)\.stl$/.test(file))) {
          const ends = half ? { lo: barEnds(meshes["253-15 " + half[1] + " lower.stl"]).lo, hi: barEnds(meshes["253-15 " + half[1] + " upper.stl"]).hi } : barEnds(mesh);
          const lo = ends.lo, hi = ends.hi;
          if (lo && hi && hi.z - lo.z > 5) {
            // (as a two-point centerline whose ends shift as the leg does there)
            const dLo = legField ? a.dir * legField(lo.x, lo.z) : 0, dHi = legField ? a.dir * legField(hi.x, hi.z) : 0;
            const zLoD = zDrop ? zDrop(lo.z) : 0, zHiD = zDrop ? zDrop(hi.z) : 0;
            // (a half kept round along its own axis -- the 2 turn, seen from above)
            const plate = /^253-15 gusset /.test(file), own = half && !plate ? barEnds(mesh) : null;
            legStraight = { plate, line: own ? [own.lo, own.hi] : [lo, hi], map: (x, z) => { const t = Math.max(0, Math.min(1, (z - lo.z) / (hi.z - lo.z))); return [dLo + (dHi - dLo) * t, zLoD + (zHiD - zLoD) * t]; } };
          }
        }
        // The lateral itself keeps its round section where the angles tilt it (or the roof comes down):
        // it follows its own centerline (leg + pillar, then the roof run).
        const lat = (legField || zDrop) && /^Front (left|right) lateral/.exec(file);
        // (smoothed: each point the mean of it and its two neighbors either side)
        const latRaw = lat && a.pillarCurves && a.pillarCurves[lat[1]]
          ? a.pillarCurves[lat[1]].concat((a.roofCurves && a.roofCurves[lat[1]]) || []).map((c) => c.p) : null;
        const latLine = latRaw && latRaw.map((p, i) => {
          const near = latRaw.slice(Math.max(0, i - 2), i + 3);
          return near.reduce((s, q) => s.add(q), new THREE.Vector3()).multiplyScalar(1 / near.length);
        });
        const latDx = (x, z) => (legField ? a.dir * legField(x, z) : 0);
        const latMap = (x, z) => [latDx(x, z), zDrop ? zDrop(z) : 0];
        for (let i = 0; i < base.length; i += 3) {
          v.set(base[i], base[i + 1], base[i + 2]).applyMatrix4(mesh.matrix);
          // Both weights are read off the undeformed point.
          let dAngles = fieldDx(v), dz = zDrop ? zDrop(v.z) : 0;
          if (legStraight || latLine) {
            const [fx, fz] = legStraight ? (legStraight.plate ? legStraight.map(v.x, v.z) : tubeFollow(legStraight.line, legStraight.map, v)) : tubeFollow(latLine, latMap, v);
            dAngles += fx - latDx(v.x, v.z);
            dz = fz;
          }
          const dyDoor = doorDy ? doorDy(v) : 0;
          if (remapX) remapX(v);
          v.y += dyDoor;
          if (follow) {
            const t = Math.max(0, Math.min(1, (follow.comp(v) - follow.lo) / follow.span));
            v.y += follow.sLo + (follow.sHi - follow.sLo) * t;
          }
          ends.forEach(({ o, lo, span, inwardSign, slide }) => {
            const f = (along(o, v) - lo) / span; // 0 at the low end, 1 at the high one
            const t = Math.max(0, Math.min(1, hiEnd(o) ? f : 1 - f));
            if (o.move === "inward") v.y += inwardSign * offsetDist(o, a.hoopTopWidth * (o.frac || 1 / 3)) * t;
            else if (o.move === "toward") v.y += (o.toward === "left" ? a.leftSignY : -a.leftSignY) * offsetDist(o, a.hoopTopWidth * (o.frac || 1 / 6)) * t;
            else if (slide) v.addScaledVector(slide, t);
          });
          v.x += dAngles;
          v.z += dz;
          v.applyMatrix4(inv);
          out[i] = v.x; out[i + 1] = v.y; out[i + 2] = v.z;
        }
        attr.needsUpdate = true;
      }
      geometry.deleteAttribute("normal");
      geometry.computeVertexNormals();
      geometry.boundingBox = null;
      geometry.boundingSphere = null;
    });
    updateWrc27();
    update253_33();
    placeOccupants();
  }
  // 253-33 (BAR_33_FILES), on the cage as drawn: on each side, from the
  // front lateral's bend (where its leg starts following the windscreen
  // pillar -- 253-15 is furthest from it there) straight across to the
  // nearest point of 253-15's line (its foot to its top: either build).
  function update253_33() {
    if (!leanAnchors) leanAnchors = computeLeanAnchors();
    const a = leanAnchors;
    if (!a) return;
    const pointsOf = (mesh) => {
      mesh.updateMatrix();
      const p = mesh.geometry.attributes.position.array, out = [];
      for (let i = 0; i < p.length; i += 3) out.push(new THREE.Vector3(p[i], p[i + 1], p[i + 2]).applyMatrix4(mesh.matrix));
      return out;
    };
    const mean = (pts) => pts.reduce((t, q) => t.add(q), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, pts.length));
    // A bar's 2 end faces' middles (its lowest and highest points).
    const zEnds = (mesh) => {
      const pts = pointsOf(mesh);
      let lo = Infinity, hi = -Infinity;
      pts.forEach((q) => { lo = Math.min(lo, q.z); hi = Math.max(hi, q.z); });
      return { lo: mean(pts.filter((q) => q.z < lo + 2)), hi: mean(pts.filter((q) => q.z > hi - 2)) };
    };
    // A tube's axis at height z: the middle of its points around it.
    const axisAt = (pts, z) => {
      for (const tol of [2, 4, 8]) {
        const ring = pts.filter((q) => Math.abs(q.z - z) < tol);
        if (ring.length) return mean(ring);
      }
      return null;
    };
    const set = (mesh, positions, key) => {
      if (mesh.userData.barKey === key) return;
      mesh.userData.barKey = key;
      mesh.geometry.attributes.position.array.set(positions);
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.userData.basePositions = positions;
      mesh.geometry.deleteAttribute("normal");
      mesh.geometry.computeVertexNormals();
      mesh.geometry.boundingBox = null;
      mesh.geometry.boundingSphere = null;
    };
    ["left", "right"].forEach((side) => {
      const lat = meshes["Front " + side + " lateral.stl"];
      const cap = side === "left" ? "Left" : "Right";
      const two = litFiles.has("253-15 " + side + " upper.stl") && meshes["253-15 " + side + " lower.stl"];
      const one = meshes["253-15 " + cap + ".stl"];
      if (!lat || !(two || one)) return;
      // 253-15 as drawn: its foot, (2 bars) where they meet, its top.
      const line = two ? [zEnds(meshes["253-15 " + side + " lower.stl"]).lo, zEnds(meshes["253-15 " + side + " lower.stl"]).hi, zEnds(meshes["253-15 " + side + " upper.stl"]).hi]
        : [zEnds(one).lo, zEnds(one).hi];
      // (a halo cage: its front pillar, in place of the hidden lateral)
      const pillar = litFiles.has("Halo pillar " + side + ".stl") && meshes["Halo pillar " + side + ".stl"];
      const latPts = pointsOf(pillar || lat);
      // 253-33: from the front lateral at its bend (253-15 furthest from it
      // there) straight to 253-15, square to it -- to the nearest point of
      // 253-15 as drawn (either build).
      const bar = meshes["253-33 " + side + ".stl"];
      const B = bar && a.legBendZ != null && axisAt(latPts, a.legBendZ);
      if (B) {
        let Q = null;
        for (let i = 1; i < line.length; i++) {
          const p = line[i - 1], d = line[i].clone().sub(p);
          const t = Math.max(0, Math.min(1, B.clone().sub(p).dot(d) / (d.lengthSq() || 1)));
          const c = p.clone().addScaledVector(d, t);
          if (!Q || c.distanceTo(B) < Q.distanceTo(B)) Q = c;
        }
        if (Q) set(bar, tubePositions(B, Q, 2), B.toArray().concat(Q.toArray()).map((x) => x.toFixed(2)).join(","));
      }
      // The top gusset: from 253-15's top, along it and along the pillar.
      const g = meshes["253-15 gusset top " + side + ".stl"];
      const T = line[line.length - 1], below = line[line.length - 2];
      const L = axisAt(latPts, T.z - 20);
      if (g && L) {
        const file = "253-15 gusset top " + side + ".stl";
        const d = { P: T.toArray(), u: below.clone().sub(T).normalize().toArray(), v: L.clone().sub(T).normalize().toArray(), r: 2 };
        // (a halo cage's pillar joining the halo well ahead of 253-15: they
        // don't meet, so the plate fills the angle under the halo between
        // 253-15 and the halo's side, up to the pillar or the front bend)
        const j15 = pillar && junctionOffsets.find((o) => o.move === "haloSide" && o.side === side);
        if (j15 && haloCurves[side]) {
          const s15 = haloCurves[side].bendEnd - Math.abs(j15.mm || 0) / 10, sP = Math.min(0, (haloPillarAt[side] || 0) / 10);
          if (sP - s15 > 5) {
            const ahead = haloPointAt(side, sP).sub(haloPointAt(side, s15));
            d.vMax = ahead.length();
            d.v = ahead.normalize().toArray();
          }
        }
        set(g, platePositions(d, gussetSpec.sizes[file], gussetSpec.designs[file]), JSON.stringify([d, gussetSpec.sizes[file], gussetSpec.designs[file]]));
      }
    });
  }
  // The WRC27 cage's parts (WRC27_FILES), placed on the cage as drawn (the
  // angles entered applied): 253-14's 2 bars, from the front corners to
  // the middle of the main rollbar's top, each cut at its middle -- where
  // the middle hoop's top crosses it -- and the V from there to the
  // windshield bar's middle. The middle hoop is the main rollbar's shape
  // (as modeled) leaning WRC27_LEAN degrees forward, moved along the car so
  // its top is at those crossings.
  function updateWrc27() {
    const hoop = meshes[WRC27_HOOP], main = meshes["Main rollbar.stl"], T = meshes["Transverse member.stl"];
    const L = meshes["Roof bar 253-14 left.stl"], R = meshes["Roof bar 253-14 right.stl"];
    if (!hoop || !main || !T || !L || !R) return;
    if (!leanAnchors) leanAnchors = computeLeanAnchors();
    const a = leanAnchors;
    if (!a) return;
    // A mesh's points as drawn (world).
    const pointsOf = (mesh) => {
      mesh.updateMatrix();
      const p = mesh.geometry.attributes.position.array, out = [];
      for (let i = 0; i < p.length; i += 3) out.push(new THREE.Vector3(p[i], p[i + 1], p[i + 2]).applyMatrix4(mesh.matrix));
      return out;
    };
    const mean = (pts) => pts.reduce((s, q) => s.add(q), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, pts.length));
    // A roof bar's ends: its points near its frontmost and rearmost.
    const xEnds = (mesh) => {
      const pts = pointsOf(mesh);
      let lo = Infinity, hi = -Infinity;
      pts.forEach((q) => { lo = Math.min(lo, q.x); hi = Math.max(hi, q.x); });
      return { lo: mean(pts.filter((q) => q.x < lo + 2)), hi: mean(pts.filter((q) => q.x > hi - 2)) };
    };
    const eL = xEnds(L), eR = xEnds(R);
    // (front: the end toward the windshield)
    const fr = (e) => (a.dir < 0 ? { front: e.lo, rear: e.hi } : { front: e.hi, rear: e.lo });
    const l = fr(eL), r = fr(eR);
    const rear = l.rear.clone().add(r.rear).multiplyScalar(0.5);
    const JL = l.front.clone().lerp(rear, 0.5), JR = r.front.clone().lerp(rear, 0.5);
    const W = mean(pointsOf(T));
    const key = [l.front, r.front, rear, W].map((q) => q.toArray().map((x) => x.toFixed(2)).join(",")).join("|");
    if (hoop.userData.wrcKey === key) return;
    hoop.userData.wrcKey = key;
    const set = (mesh, positions) => {
      mesh.geometry.attributes.position.array.set(positions);
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.userData.basePositions = positions;
      mesh.geometry.deleteAttribute("normal");
      mesh.geometry.computeVertexNormals();
      mesh.geometry.boundingBox = null;
      mesh.geometry.boundingSphere = null;
    };
    // The middle hoop: the main rollbar as modeled, leaned forward, its top's
    // middle moved to the crossings' (along the car).
    main.updateMatrix();
    const base = main.userData.rawPositions || main.userData.basePositions;
    const pts = [];
    for (let i = 0; i < base.length; i += 3) pts.push(new THREE.Vector3(base[i], base[i + 1], base[i + 2]).applyMatrix4(main.matrix));
    let zTop = -Infinity;
    pts.forEach((q) => { zTop = Math.max(zTop, q.z); });
    // (its legs' own slope as modeled -- not quite vertical -- fitted on
    // their straight run, so the middle hoop leans truly WRC27_LEAN degrees)
    const legs = pts.filter((q) => Math.abs(q.y - a.centerY) > 0.4 * a.hoopTopWidth && q.z > a.z0 + 15 && q.z < a.z0 + 0.75 * (zTop - a.z0));
    const mz = mean(legs).z, mx = mean(legs).x;
    let sxz = 0, szz = 0;
    legs.forEach((q) => { sxz += (q.x - mx) * (q.z - mz); szz += (q.z - mz) ** 2; });
    const s0 = szz ? sxz / szz : 0;
    const k = a.dir * Math.tan((WRC27_LEAN * Math.PI) / 180) - s0;
    const lean = (q) => k * (q.z - a.z0);
    const top = pts.filter((q) => q.z > zTop - 6 && Math.abs(q.y - a.centerY) < 6);
    const topX = mean(top.map((q) => new THREE.Vector3(q.x + lean(q), q.y, q.z))).x;
    const dx = (JL.x + JR.x) / 2 - topX;
    const out = new Float32Array(base.length);
    pts.forEach((q, i) => { out[i * 3] = q.x + lean(q) + dx; out[i * 3 + 1] = q.y; out[i * 3 + 2] = q.z; });
    set(hoop, out);
    const bar = (file, p, q) => meshes[file] && set(meshes[file], tubePositions(p, q, 2.5));
    bar(wrc27Bar("253-14 front", "left"), l.front, JL);
    bar(wrc27Bar("253-14 rear", "left"), JL, rear);
    bar(wrc27Bar("253-14 front", "right"), r.front, JR);
    bar(wrc27Bar("253-14 rear", "right"), JR, rear);
    bar(wrc27Bar("front V", "left"), JL, W);
    bar(wrc27Bar("front V", "right"), JR, W);
    // Each side: the middle hoop's legs (as now drawn), its foot plate under
    // them, and its gussets.
    const hoopPts = [];
    for (let i = 0; i < out.length; i += 3) hoopPts.push(new THREE.Vector3(out[i], out[i + 1], out[i + 2]));
    const xH = (JL.x + JR.x) / 2;
    const unit = (p, q) => q.clone().sub(p).normalize();
    const gusset = (file, P, u, v) => meshes[file] && set(meshes[file], platePositions({ P: P.toArray(), u: u.toArray(), v: v.toArray(), r: 2.5 }, null, "taco"));
    ["left", "right"].forEach((side) => {
      const onSide = (q) => (q.y - a.centerY) * a.leftSignY * (side === "left" ? 1 : -1) > 0;
      const inward = new THREE.Vector3(0, side === "left" ? -a.leftSignY : a.leftSignY, 0);
      // The foot plate: the main rollbar's, moved along the car under the leg.
      const plate = meshes["Foot main rollbar " + side + ".stl"], foot = meshes[wrc27Foot(side)];
      const legFoot = mean(hoopPts.filter((q) => onSide(q) && q.z < a.z0 + 4));
      if (plate && foot) {
        const pp = pointsOf(plate), shift = legFoot.x - mean(pp).x;
        const fp = new Float32Array(pp.length * 3);
        pp.forEach((q, i) => { fp[i * 3] = q.x + shift; fp[i * 3 + 1] = q.y; fp[i * 3 + 2] = q.z; });
        set(foot, fp);
        // (its other designs' parts, moved along the car as much)
        WRC27_FOOT_EXTRAS.filter(([src]) => src.endsWith("main_hoop_" + side + ".virtual")).forEach(([src, file]) => {
          const m = meshes[src], c = meshes[file];
          if (!m || !c) return;
          c.position.copy(m.position);
          c.position.x += shift;
          c.quaternion.copy(m.quaternion);
        });
      }
      // Where it meets the lateral: the lateral's roof run (its points near
      // its top, from end to end) where the middle hoop's top is.
      const lat = meshes["Front " + side + " lateral.stl"];
      if (lat) {
        const lp = pointsOf(lat);
        let zMax = -Infinity;
        lp.forEach((q) => { zMax = Math.max(zMax, q.z); });
        const run = lp.filter((q) => q.z > zMax - 5);
        let lo = Infinity, hi = -Infinity;
        run.forEach((q) => { lo = Math.min(lo, q.x); hi = Math.max(hi, q.x); });
        const A = mean(run.filter((q) => q.x < lo + 3)), B = mean(run.filter((q) => q.x > hi - 3));
        const P = A.clone().lerp(B, (xH - A.x) / ((B.x - A.x) || 1));
        const fwd = (a.dir < 0 ? unit(B, A) : unit(A, B));
        const legPt = mean(hoopPts.filter((q) => onSide(q) && Math.abs(q.z - (P.z - 25)) < 2));
        const down = unit(P, legPt);
        gusset("WRC27 gusset lateral roof front " + side + ".stl", P, fwd, inward);
        gusset("WRC27 gusset lateral roof rear " + side + ".stl", P, fwd.clone().negate(), inward);
        gusset("WRC27 gusset lateral side front " + side + ".stl", P, fwd, down);
        gusset("WRC27 gusset lateral side rear " + side + ".stl", P, fwd.clone().negate(), down);
      }
      // Where it crosses 253-14: behind it, inside 253-14 (in front, the lateral's own gusset is there).
      const J = side === "left" ? JL : JR;
      gusset("WRC27 gusset crossing rear " + side + ".stl", J, inward, unit(J, rear));
      // The V tips, outside each bar: between it and the tube it ends on
      // (the windshield bar, the main hoop's top -- both across the car).
      const outward = inward.clone().negate();
      gusset("WRC27 gusset front V tip " + side + ".stl", W, outward, unit(W, J));
      gusset("WRC27 gusset 253-14 tip " + side + ".stl", rear, outward, unit(rear, J));
      // (253-22's, behind the hoop: from its top down along it)
      const d22 = meshes["Rear diagonal 253-22 " + side + ".stl"];
      if (d22) {
        const pts = pointsOf(d22);
        let lo = Infinity, hi = -Infinity;
        pts.forEach((q) => { lo = Math.min(lo, q.z); hi = Math.max(hi, q.z); });
        const top = mean(pts.filter((q) => q.z > hi - 2)), bottom = mean(pts.filter((q) => q.z < lo + 2));
        gusset("WRC27 gusset 253-22 tip " + side + ".stl", top, outward, unit(top, bottom));
      }
      // The roof's front corner, each side of 253-14's front bar: between it
      // and the lateral's roof run, and between it and the windshield bar.
      const C = side === "left" ? l.front : r.front;
      const back = new THREE.Vector3(-a.dir, 0, 0);
      gusset("WRC27 gusset roof corner outer " + side + ".stl", C, back, unit(C, J));
      gusset("WRC27 gusset roof corner inner " + side + ".stl", C, unit(C, J), inward);
      // 253-7's top on this side of the main hoop (the diagonal whose top
      // end is here): between it and the hoop's top, and it and the leg.
      ["Main diagonal  1-  253-7.stl", "Main diagonal  2-  253-7.stl"].forEach((f) => {
        const dm = meshes[f];
        if (!dm) return;
        const dp = pointsOf(dm);
        let zl = Infinity, zh = -Infinity;
        dp.forEach((q) => { zl = Math.min(zl, q.z); zh = Math.max(zh, q.z); });
        const T = mean(dp.filter((q) => q.z > zh - 2)), Bt = mean(dp.filter((q) => q.z < zl + 2));
        if (!onSide(T)) return;
        // (the hoop's leg below it: the main rollbar's points on this side, below
        // the top's bend and above the foot -- a point along the leg)
        const mp = pointsOf(main).filter((q) => onSide(q) && q.z < T.z - 15 && q.z > a.z0 + 3);
        if (!mp.length) return;
        const legPt = mean(mp);
        gusset("WRC27 gusset 253-7 top across " + side + ".stl", T, inward, unit(T, Bt));
        gusset("WRC27 gusset 253-7 top leg " + side + ".stl", T, unit(T, Bt), unit(T, legPt));
      });
    });
  }
  // Called by app.js after every applyState/setMeshTransforms (it depends
  // on both); a missing/non-numeric answer means a vertical hoop. Capped
  // well past the 10-degree limit so a typo can't fold the cage over.
  // twist: see twistDeg (0 or omitted = a single plane hoop).
  function setMainHoopLean(degrees, twist) {
    const d = Number(degrees);
    onReady(() => {
      leanDeg = Number.isFinite(d) ? Math.max(-25, Math.min(25, d)) : null;
      twistDeg = Number(twist) || 0;
      applyMainHoopLean();
    });
  }
  // Degrees from vertical; null/non-numeric = as modeled. Clamped to a
  // physically sensible range (a near-vertical or near-flat backstay would
  // shoot the feet off the car).
  function setBackstayAngle(degrees) {
    const d = degrees === "" || degrees == null ? NaN : Number(degrees);
    onReady(() => {
      backstayDeg = Number.isFinite(d) ? Math.max(5, Math.min(70, d)) : null;
      applyMainHoopLean();
    });
  }
  // Degrees rearward; null/non-numeric = as modeled. Clamped to a
  // sensible range around the 0-10 limit. upper: the upper part's angle
  // (along the windscreen pillar) from the vertical, the same way; clamped
  // short of flat so a typo can't fold the leg into the roof.
  function setFrontRollbarAngle(degrees, upper) {
    const d = degrees === "" || degrees == null ? NaN : Number(degrees);
    const u = upper === "" || upper == null ? NaN : Number(upper);
    onReady(() => {
      frontDeg = Number.isFinite(d) ? Math.max(-15, Math.min(30, d)) : null;
      frontUpperDeg = Number.isFinite(u) ? Math.max(0, Math.min(75, u)) : null;
      applyMainHoopLean();
    });
  }
  // See doorBends above.
  function setDoorBends(map) {
    onReady(() => {
      doorBends = map || {};
      applyMainHoopLean();
    });
  }
  // Where a halo cage's front pillars meet the halo: { left, right }, in mm
  // along it from the middle of its front bend (+ across the windshield,
  // - back along its side; null: as modeled) -- or null: not a halo cage.
  // Before applyState, which colors the pillars' new shape (and that of
  // 253-31's windshield tubes, moved onto them: see halo31).
  function setHaloPillars(at) {
    onReady(() => {
      ["left", "right"].forEach((side) => {
        const mm = at && at[side] != null && !isNaN(at[side]) ? at[side] : null;
        const mesh = meshes["Halo pillar " + side + ".stl"];
        const reshape = (m, positions) => {
          m.userData.rawPositions = positions;
          m.userData.geometryVariant = "old"; // (rebuilt from the new shape)
          ensureGeometryVariant(m, null);
          m.geometry.boundingBox = null;
          m.geometry.boundingSphere = null;
        };
        if (mesh && haloPillarBuild[side] && haloPillarAt[side] !== mm) {
          haloPillarAt[side] = mm;
          reshape(mesh, haloPillarBuild[side](mm == null ? null : mm / 10));
        }
        halo31[side] = at ? halo31Tri(side) : null;
        const tube = meshes["253-31 windshield " + side + ".stl"], key = JSON.stringify(halo31[side]);
        if (!tube || (tube.userData.halo31Key || "null") === key) return;
        tube.userData.halo31Key = key;
        if (!tube.userData.modeled) tube.userData.modeled = tube.userData.rawPositions;
        const t = halo31[side], o = tube.position;
        reshape(tube, t ? tubePositions(gv(t.A).sub(o), gv(t.B).sub(o), HALO_31_R) : tube.userData.modeled);
      });
    });
  }
  // See junctionOffsets above.
  function setJunctionOffsets(list) {
    onReady(() => {
      junctionOffsets = Array.isArray(list) ? list : [];
      applyMainHoopLean();
    });
  }
  // The backstays' angle in the model as drawn (before any deformation).
  function getModeledBackstayAngle() {
    if (!leanAnchors) leanAnchors = computeLeanAnchors();
    return leanAnchors ? leanAnchors.modeledBackstayDeg : null;
  }
  // Shows/hides the model (the session bar's "3D Model" toggle in app.js),
  // resizing the renderer on the way back in.
  // Fits the renderer to its container -- on a window resize, and when the
  // page shows a viewer that was laid out hidden (0 x 0).
  function resize() {
    const container = document.getElementById("cageViewerContainer");
    if (!container || !container.clientWidth || !camera || !renderer) return;
    camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  }
  function setVisible(show) {
    const container = document.getElementById("cageViewerContainer");
    if (!container) return;
    const wasHidden = container.style.display === "none";
    container.style.display = show ? "" : "none";
    if (show && wasHidden && camera && renderer) {
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    }
  }
  // A tube's radius: its vertices' average distance from its axis.
  function tubeRadius(mesh, axis) {
    const pos = mesh.geometry.attributes.position;
    const v = new THREE.Vector3();
    let sum = 0;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(axis.c);
      sum += v.clone().sub(axis.d.clone().multiplyScalar(v.dot(axis.d))).length();
    }
    return pos.count ? sum / pos.count : 0;
  }
  // A bar's own axis in world space: its vertices' centroid and main
  // direction (power iteration on their covariance).
  function barAxis(mesh) {
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.attributes.position;
    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) c.add(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
    c.divideScalar(pos.count || 1);
    const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(c);
      const a = [v.x, v.y, v.z];
      for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) m[r * 3 + k] += a[r] * a[k];
    }
    let d = [1, 1, 1];
    for (let it = 0; it < 50; it++) {
      const nd = [0, 1, 2].map((r) => m[r * 3] * d[0] + m[r * 3 + 1] * d[1] + m[r * 3 + 2] * d[2]);
      const len = Math.hypot(nd[0], nd[1], nd[2]) || 1;
      d = nd.map((x) => x / len);
    }
    return { c, d: new THREE.Vector3(d[0], d[1], d[2]) };
  }
  // Cuts a gap into each bar of the map ({ halfBarFile: continuousBarFile,
  // or { cross: continuousBarFile, halfGap } }) where its axis passes
  // closest to the other bar's: an X's half bars drawn stopping short at
  // its continuous bar (the live model after each applyState, and the option
  // pictures, tools/choice-images.mjs). halfGap: half the gap's length, in
  // model units (cm); 0 for none (the halves only colored), "flush" to end
  // them inside the continuous tube, "clear" for a gap of 3cm either side of
  // it. halfColors: [color, color] -- each half bar of a cut
  // bar drawn in its own color (not for a spec with plain: true, which keeps
  // the bar's own colors and only cuts the gap). An empty map takes every gap away.
  const gapFiles = new Set();
  function setGaps(map, halfGap, halfColors) {
    onReady(() => applyGaps(map, halfGap, halfColors));
  }
  function applyGaps(map, halfGap, halfColors) {
    gapFiles.forEach((file) => {
      const m = meshes[file];
      if (!m) return;
      (m.userData.gapHalves || []).forEach((h) => { m.remove(h); h.material.dispose(); });
      m.userData.gapHalves = null;
      m.material.clippingPlanes = null;
      m.material.colorWrite = true;
      m.material.depthWrite = true;
      m.material.needsUpdate = true;
    });
    gapFiles.clear();
    Object.keys(map || {}).forEach((file) => {
      const spec = typeof map[file] === "string" ? { cross: map[file] } : map[file];
      const cut = meshes[file], cross = meshes[spec.cross];
      if (!cut || !cross || !cut.visible) return;
      const a = barAxis(cut), b = barAxis(cross);
      // halfGap "flush": the half bars end inside the continuous tube
      // instead of running through it and out its far side -- cut back
      // over part of the length its axis spends within that tube (its
      // radius over the sine of the crossing angle).
      const sin = Math.sqrt(Math.max(0, 1 - Math.pow(a.d.dot(b.d), 2)));
      const g = spec.halfGap != null ? spec.halfGap : halfGap != null ? halfGap : 5;
      // "clear": a gap of 3cm either side of the continuous tube.
      const w = g === "flush" ? (0.6 * tubeRadius(cross, b)) / Math.max(sin, 0.15) : g === "clear" ? tubeRadius(cross, b) / Math.max(sin, 0.15) + 3 : g;
      // The point on the cut bar's axis closest to the crossing bar's axis.
      const r = a.c.clone().sub(b.c);
      const dd = a.d.dot(b.d), e = a.d.dot(r), f = b.d.dot(r);
      const den = 1 - dd * dd;
      const t = den > 1e-6 ? (dd * f - e) / den : 0;
      const p = a.c.clone().addScaledVector(a.d, t);
      const n = a.d.clone().normalize();
      const k = n.dot(p);
      // The 2 half bars: one below k - w, one above k + w along the bar's
      // axis (a clipping plane drops what's on its negative side).
      const keepBelow = new THREE.Plane(n.clone().negate(), k - w);
      const keepAbove = new THREE.Plane(n.clone(), -(k + w));
      if (halfColors && !spec.plain) {
        // Each half drawn by its own copy of the bar (same geometry, so any
        // bend/lean of it follows), in its own color; the bar itself stays
        // for clicks and hovers, but draws nothing. Its geometry is left
        // untouched: the gussets on it are fitted to that geometry.
        cut.material.colorWrite = false;
        cut.material.depthWrite = false;
        cut.material.needsUpdate = true;
        cut.userData.gapHalves = [keepBelow, keepAbove].map((plane, i) => {
          const half = new THREE.Mesh(cut.geometry, new THREE.MeshStandardMaterial({
            color: halfColors[i], roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide, clippingPlanes: [plane],
          }));
          half.raycast = () => {};
          cut.add(half);
          return half;
        });
      } else if (w > 0) {
        // No colors: the gap only, cut into the bar itself.
        cut.material.clippingPlanes = [new THREE.Plane(n.clone(), -(k + w)), new THREE.Plane(n.clone().negate(), k - w)];
        cut.material.clipIntersection = true;
        cut.material.needsUpdate = true;
      }
      gapFiles.add(file);
    });
    if (renderer) renderer.localClippingEnabled = gapFiles.size > 0;
  }
  // 2 small pictures locating one part (a gusset's row in the Gusset design
  // table): { overview, zoom } PNG data URLs -- the area around the part
  // (circled) and a close-up of it, showing only opts.base as ghost bars
  // (e.g. the 253-3 structure), the bars the part touches in their own
  // colors and the part itself in opts.color. Both seen from the side of
  // the cage the part is on, a little from above. Rendered off screen and
  // restored within the same call, so the live view never changes. opts:
  // width, height (CSS px, drawn at 2x), color, base (files), colors (file
  // -> color for the bars it touches). Null before
  // the model has loaded or for an unknown part.
  // The target: a part's file (a gusset: both pictures, the part in
  // opts.color and the bars it touches in their colors), or a point on a bar
  // (a junction or a weld: its close-up only -- overview null -- the bar
  // green (opts.measuredColor), the bars it's measured from / welded to red
  // (opts.refColor: target.refs, else the parts touching the point), the
  // rest ghost). The point:
  //   { file, end }      the bar's farthest point that way: "top", "bottom",
  //                      "front", "rear", "left", "right" (front is -x, left
  //                      -y, up +z) or a direction [x, y, z];
  //   { files, end }     the same over several bars (the one holding it is
  //                      the bar shown green);
  //   { file, crossWith } where the bar passes closest to another one (that
  //                      one red);
  //   { file, k, n }     row k of the n weld points along the bar (low to
  //                      high along its longest extent): the ends for the
  //                      first and last, the nearest crossing with another
  //                      bar for the ones between (among target.crossAmong
  //                      first; that bar red; only this bar's half on the
  //                      row's side green, unless target.whole);
  //   target.half: [x, y, z] -- of a crossing, the half bar to show green.
  // target.view: a direction to look from ([x, y, z], toward the camera).
  const FOCUS_DIRS = { top: [0, 0, 1], bottom: [0, 0, -1], front: [-1, 0, 0], rear: [1, 0, 0], left: [0, -1, 0], right: [0, 1, 0] };
  // The farthest vertex of these meshes along a direction: { mesh, point }.
  function farthestPoint(list, end) {
    const d = Array.isArray(end) ? end : FOCUS_DIRS[end] || FOCUS_DIRS.top;
    const v = new THREE.Vector3();
    let best = -Infinity, out = null;
    list.forEach((m) => {
      if (!m) return;
      m.updateMatrixWorld(true);
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const k = d[0] * v.x + d[1] * v.y + d[2] * v.z;
        if (k > best) { best = k; out = { mesh: m, point: v.clone() }; }
      }
    });
    return out;
  }
  // The point on bar a's axis closest to bar b's axis, and how far apart.
  function axisCrossing(ma, mb) {
    const a = barAxis(ma), b = barAxis(mb);
    const r = a.c.clone().sub(b.c);
    const dd = a.d.dot(b.d), e = a.d.dot(r), f = b.d.dot(r);
    const den = 1 - dd * dd;
    if (den < 1e-6) return null;
    const t = (dd * f - e) / den, u = (f - dd * e) / den;
    const pa = a.c.clone().addScaledVector(a.d, t), pb = b.c.clone().addScaledVector(b.d, u);
    return { point: pa, gap: pa.distanceTo(pb) };
  }
  // How far a mesh's surface passes from a point.
  function meshDistance(m, p) {
    m.updateMatrixWorld(true);
    const pos = m.geometry.attributes.position, idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    const tri = new THREE.Triangle(), q = new THREE.Vector3();
    const at = (k, v) => v.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(m.matrixWorld);
    let best = Infinity;
    for (let k = 0; k + 2 < n; k += 3) {
      at(k, tri.a); at(k + 1, tri.b); at(k + 2, tri.c);
      best = Math.min(best, tri.closestPointToPoint(p, q).distanceTo(p));
    }
    return best;
  }
  // A target's bar and point (see focusShots), or null.
  function focusPoint(target, isBar) {
    if (target.files) {
      // Only the ones showing, when any is (a foot's active design).
      const all = target.files.map((f) => meshes[f]).filter(Boolean);
      const shown = all.filter((m) => m.visible);
      const r = farthestPoint(shown.length ? shown : all, target.end);
      return r ? { mesh: r.mesh, point: r.point } : null;
    }
    const m = meshes[target.file];
    if (!m) return null;
    m.updateMatrixWorld(true);
    if (target.crossWith) {
      const o = meshes[target.crossWith];
      const c = o && axisCrossing(m, o);
      return c ? { mesh: m, point: c.point, crossFile: target.crossWith, half: target.half || null } : null;
    }
    if (target.n != null) {
      const b = meshAxisBounds(m);
      const ax = b.axis;
      if (target.k <= 0) return { mesh: m, point: farthestPoint([m], ax === "x" ? [-1, 0, 0] : ax === "y" ? [0, -1, 0] : [0, 0, -1]).point };
      if (target.k >= target.n - 1) return { mesh: m, point: farthestPoint([m], ax === "x" ? [1, 0, 0] : ax === "y" ? [0, 1, 0] : [0, 0, 1]).point };
      // A point between: the crossing with another bar nearest this row's
      // share of the bar.
      const want = b.min + ((target.k + 0.5) / target.n) * (b.max - b.min);
      // target.crossAmong: the bars to look at first (the other bars of
      // the same weld table: 253-7's crossing is with the other 253-7
      // diagonal, not a harness bar across it), then any.
      const search = (files) => {
        let best = null;
        files.forEach((f) => {
          const o = meshes[f];
          if (!o || o === m || !o.visible || !isBar(f)) return;
          const c = axisCrossing(m, o);
          if (!c || c.gap > 8) return;
          const at = c.point[ax];
          if (at < b.min + 0.08 * (b.max - b.min) || at > b.max - 0.08 * (b.max - b.min)) return;
          if (!best || Math.abs(at - want) < Math.abs(best.point[ax] - want)) best = Object.assign({ file: f }, c);
        });
        return best;
      };
      const best = (target.crossAmong && search(target.crossAmong)) || search(Object.keys(meshes));
      if (best) {
        // The half bar this row welds: on its side of the crossing.
        const unit = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[ax];
        const sign = want < best.point[ax] ? -1 : 1;
        return { mesh: m, point: best.point, crossFile: best.file, half: target.whole ? null : unit.map((u) => u * sign) };
      }
      const a = barAxis(m);
      return { mesh: m, point: a.c.clone().addScaledVector(a.d, (want - a.c[ax]) / (a.d[ax] || 1)) };
    }
    return { mesh: m, point: farthestPoint([m], target.end).point };
  }
  // A tube's picture (Part 3's tube specifications): target.tube, its
  // files, green (opts.measuredColor), the rest of the design ghost bars,
  // from whichever of a few directions shows the most of it, the whole tube
  // in view. target.half: only part of a cut bar -- { cross: the bar it's
  // cut at, axis: "x"|"y"|"z", sign: 1|-1 } keeps the half on that side of
  // the crossing (the other half ghost). { overview: null, zoom }.
  function tubeShots(target, opts) {
    const W = (opts && opts.width) || 120, H = (opts && opts.height) || 90;
    const files = target.tube.filter((f) => meshes[f]);
    if (!files.length) return null;
    const designed = (f) => {
      const c = opts && opts.colors ? opts.colors[f] : null;
      return opts && opts.colors ? typeof c === "string" && c !== "hidden" : meshes[f].visible && !ghostFiles.has(f);
    };
    const size = renderer.getSize(new THREE.Vector2());
    const ratio = renderer.getPixelRatio();
    const savedAspect = camera.aspect;
    const prevLocal = renderer.localClippingEnabled;
    const ghost = new THREE.MeshStandardMaterial({ color: 0x8a9099, roughness: 0.8, metalness: 0, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
    const green = new THREE.MeshStandardMaterial({ color: (opts && opts.measuredColor) || "#22c55e", roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide });
    const hiddenBar = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const saved = [];
    const tubeBox = new THREE.Box3(), cageBox = new THREE.Box3();
    Object.keys(meshes).forEach((f) => {
      const m = meshes[f];
      saved.push([m, m.visible, m.material]);
      (m.userData.gapHalves || []).forEach((h) => { saved.push([h, h.visible, h.material]); h.visible = false; });
      const bar = designed(f) && !/gusset|^(Driver|Codriver)/i.test(f);
      if (files.includes(f)) { m.visible = true; m.material = green; }
      else if (bar) { m.visible = true; m.material = ghost; }
      else m.visible = false;
      if (m.visible) {
        m.updateMatrixWorld(true);
        cageBox.expandByObject(m);
        if (files.includes(f) && !target.half) tubeBox.expandByObject(m);
      }
    });
    // A half: 2 clipped copies of the bar, its half green, the other ghost.
    const copies = [];
    if (target.half && meshes[target.half.cross]) {
      const m = meshes[files[0]];
      const a = barAxis(m), b = barAxis(meshes[target.half.cross]);
      const r = a.c.clone().sub(b.c);
      const dd = a.d.dot(b.d), e = a.d.dot(r), f = b.d.dot(r);
      const den = 1 - dd * dd;
      const p = a.c.clone().addScaledVector(a.d, den > 1e-6 ? (dd * f - e) / den : 0);
      const n = new THREE.Vector3(target.half.axis === "x" ? 1 : 0, target.half.axis === "y" ? 1 : 0, target.half.axis === "z" ? 1 : 0).multiplyScalar(target.half.sign || 1);
      const keep = new THREE.Plane(n.clone(), -n.dot(p));
      [[green, keep], [ghost, keep.clone().negate()]].forEach(([mat, plane]) => {
        const c = new THREE.Mesh(m.geometry, mat.clone());
        c.material.clippingPlanes = [plane];
        c.raycast = () => {};
        m.add(c);
        copies.push(c);
      });
      m.material = hiddenBar;
      renderer.localClippingEnabled = true;
      // The half's own extent: the bar's box cut at the crossing.
      const bb = new THREE.Box3().setFromObject(m);
      const ax = target.half.axis;
      if ((target.half.sign || 1) > 0) bb.min[ax] = Math.max(bb.min[ax], p[ax]); else bb.max[ax] = Math.min(bb.max[ax], p[ax]);
      tubeBox.union(bb);
    }
    const g = tubeBox.getCenter(new THREE.Vector3());
    const tSize = Math.max(tubeBox.getSize(new THREE.Vector3()).length(), 20);
    const center = cageBox.getCenter(new THREE.Vector3());
    renderer.setPixelRatio(2);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const fit = Math.sin(Math.min(vFov, 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect)) / 2);
    const dist = (tSize * 0.62) / fit;
    const look = (d) => {
      camera.position.copy(g).addScaledVector(d, dist);
      camera.up.set(0, 0, 1);
      camera.lookAt(g);
      camera.updateMatrixWorld(true);
      renderer.render(scene, camera);
    };
    // Out from the cage's middle toward the tube (or its side, for a tube
    // through the middle), turned either way, from above, and from the
    // front / rear / sides -- whichever shows the most green.
    const out = g.clone().sub(center);
    out.z = 0;
    if (out.lengthSq() < 4) out.set(0, 1, 0);
    out.normalize();
    const turn = (v, deg) => v.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), (deg * Math.PI) / 180);
    const cands = [out.clone().setZ(0.5), turn(out, 50).setZ(0.5), turn(out, -50).setZ(0.5), new THREE.Vector3(0.25, 0.25, 1),
      new THREE.Vector3(1, 0, 0.4), new THREE.Vector3(-1, 0, 0.4), new THREE.Vector3(0, 1, 0.4), new THREE.Vector3(0, -1, 0.4)];
    const probe = document.createElement("canvas");
    probe.width = 60; probe.height = 45;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    let best = null;
    cands.forEach((cnd) => {
      const d = cnd.clone().normalize();
      look(d);
      pctx.drawImage(renderer.domElement, 0, 0, 60, 45);
      const px = pctx.getImageData(0, 0, 60, 45).data;
      let n = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i + 1] > px[i] + 40 && px[i + 1] > px[i + 2] + 30) n++;
      // A little preference for the first (out from the middle) direction.
      const score = n * (best ? 1 : 1.1);
      if (!best || score > best.score) best = { score, d };
    });
    look(best.d);
    const zoom = renderer.domElement.toDataURL("image/png");
    copies.forEach((c) => { c.parent.remove(c); c.material.dispose(); });
    renderer.localClippingEnabled = prevLocal;
    saved.forEach(([m, visible, material]) => { m.visible = visible; m.material = material; });
    ghost.dispose(); green.dispose(); hiddenBar.dispose();
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.x, size.y, false);
    camera.aspect = savedAspect;
    camera.updateProjectionMatrix();
    updateCamera();
    renderer.render(scene, camera);
    return { overview: null, zoom, tube: true };
  }
  function focusShots(target, opts) {
    if (!ready || !renderer) return null;
    if (target && target.tube) return tubeShots(target, opts);
    const junction = typeof target !== "string";
    const W = (opts && opts.width) || 120, H = (opts && opts.height) || 90, color = (opts && opts.color) || "#ff3b30";
    const base = new Set((opts && opts.base) || []);
    // A bar of the design: one opts.colors gives a color (the design's,
    // whatever the live view shows), else one showing in its own color.
    const designedFile = (f) => {
      const m = meshes[f];
      const c = opts && opts.colors ? opts.colors[f] : null;
      return opts && opts.colors ? typeof c === "string" && c !== "hidden" : m.visible && !ghostFiles.has(f);
    };
    const isBar = (f) => designedFile(f) && !/gusset|^Foot|^(Driver|Codriver)/i.test(f);
    let tgt, g, gSize;
    let givenRefs = junction && target.refs ? new Set(target.refs) : null;
    let half = null;
    if (junction) {
      const fp = focusPoint(target, isBar);
      if (!fp) return null;
      // A crossing weld: welded to the bar it crosses, only.
      if (!givenRefs && fp.crossFile) givenRefs = new Set([fp.crossFile]);
      // target.nearestOf: welded to whichever of these bars passes closest
      // (a 253-15 half bar to the door bar it meets), only.
      if (target.nearestOf) {
        let best = null;
        target.nearestOf.forEach((f) => {
          const o = meshes[f];
          if (!o || !o.visible) return;
          const d = meshDistance(o, fp.point);
          if (!best || d < best.d) best = { f, d };
        });
        if (best) givenRefs = new Set([best.f]);
      }
      half = fp.half || null;
      tgt = fp.mesh;
      g = fp.point;
      gSize = 18;
    } else {
      tgt = meshes[target];
      if (!tgt) return null;
      tgt.updateMatrixWorld(true);
      const gBox = new THREE.Box3().setFromObject(tgt);
      g = gBox.getCenter(new THREE.Vector3());
      gSize = gBox.getSize(new THREE.Vector3()).length();
    }
    const size = renderer.getSize(new THREE.Vector2());
    const ratio = renderer.getPixelRatio();
    const savedAspect = camera.aspect;
    const ghost = new THREE.MeshStandardMaterial({ color: 0x8a9099, roughness: 0.8, metalness: 0, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
    const hi = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide });

    const measured = new THREE.MeshStandardMaterial({ color: (opts && opts.measuredColor) || "#22c55e", roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide });
    const against = new THREE.MeshStandardMaterial({ color: (opts && opts.refColor) || "#ef4444", roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide });
    // A bar touches the part when its surface passes within about half the
    // part's size of the part's center (its triangles, not its points: an
    // STL tube has points only at its 2 ends).
    const reach = junction ? 5 : gSize * 0.5 + 2;
    const near = new THREE.Box3().setFromCenterAndSize(g, new THREE.Vector3(1, 1, 1).multiplyScalar(2 * reach));
    const touches = (m) => {
      m.updateMatrixWorld(true);
      if (!near.intersectsBox(new THREE.Box3().setFromObject(m))) return false;
      const pos = m.geometry.attributes.position, idx = m.geometry.index;
      const n = idx ? idx.count : pos.count;
      const tri = new THREE.Triangle(), q = new THREE.Vector3();
      const at = (k, v) => v.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(m.matrixWorld);
      for (let k = 0; k + 2 < n; k += 3) {
        at(k, tri.a); at(k + 1, tri.b); at(k + 2, tri.c);
        if (tri.closestPointToPoint(g, q).distanceTo(g) < reach) return true;
      }
      return false;
    };
    const saved = [];
    const own = {};
    const refBars = [];
    const box = new THREE.Box3();
    Object.keys(meshes).forEach((f) => {
      const m = meshes[f];
      saved.push([m, m.visible, m.material]);
      const halves = m.userData.gapHalves || [];
      halves.forEach((h) => saved.push([h, h.visible, h.material]));
      // A bar of the design: one opts.colors gives a color (the design's,
      // whatever the live view shows), else one showing in its own color.
      const c = opts && opts.colors ? opts.colors[f] : null;
      const designed = designedFile(f);
      const bar = designed && !/gusset|^Foot|^(Driver|Codriver)/i.test(f);
      if (junction) {
        // A junction or a weld: the bar green, the bars it's measured from
        // / welded to red, the rest of the cage (and opts.base) ghost bars.
        halves.forEach((h) => { h.visible = false; });
        const ref = givenRefs ? givenRefs.has(f) : designed && !/gusset|^(Driver|Codriver)/i.test(f) && touches(m);
        // target.same: other parts of the same piece (a multiplane foot's
        // other plates), green with it.
        if (m === tgt || (junction && target.same && target.same.includes(f) && m.visible)) { m.visible = true; m.material = measured; }
        else if (ref) { m.visible = true; m.material = against; if (bar) refBars.push(m); }
        else if (bar || base.has(f)) { m.visible = true; m.material = ghost; }
        else m.visible = false;
      }
      else if (m === tgt) { m.visible = true; m.material = hi; }
      else if (bar && touches(m)) {
        m.visible = true;
        if (c) {
          if (!own[c]) own[c] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide });
          m.material = own[c];
          halves.forEach((h) => { h.visible = false; });
        }
      }
      else if (base.has(f) && m.visible) { m.material = ghost; halves.forEach((h) => { h.visible = false; }); }
      else if (base.has(f)) { m.visible = true; m.material = ghost; }
      else m.visible = false;
      if (m.visible) { m.updateMatrixWorld(true); box.expandByObject(m); }
    });
    // A crossing weld on a cut bar: only the half bar it welds green, the
    // other half a ghost (2 clipped copies of the bar, removed below).
    const halfCopies = [];
    const hiddenBar = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const prevLocal = renderer.localClippingEnabled;
    if (half) {
      const ax = barAxis(tgt).d.clone();
      if (ax.dot(new THREE.Vector3(half[0], half[1], half[2])) < 0) ax.negate();
      const keep = new THREE.Plane(ax.clone(), -ax.dot(g));
      const other = keep.clone().negate();
      [[measured, keep], [ghost, other]].forEach(([mat, plane]) => {
        const copy = new THREE.Mesh(tgt.geometry, mat.clone());
        copy.material.clippingPlanes = [plane];
        copy.raycast = () => {};
        tgt.add(copy);
        halfCopies.push(copy);
      });
      tgt.material = hiddenBar;
      renderer.localClippingEnabled = true;
    }
    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    // From the cage's middle out toward the part, raised a little.
    // target.view: a direction of its own to look from ([x, y, z], toward
    // the camera), else from the cage's middle out toward the part.
    const view = junction && target.view;
    // A junction or a weld: looking square at the plane of the green bar
    // and the red bar most across it, from outside the cage and a little
    // above (else from the cage's middle out toward the point).
    let plane = null;
    if (junction && !view) {
      const ta = barAxis(tgt);
      refBars.forEach((m) => {
        const n = ta.d.clone().cross(barAxis(m).d);
        if (n.length() > 0.35 && (!plane || n.length() > plane.length())) plane = n;
      });
      if (plane) {
        plane.normalize();
        if (plane.dot(g.clone().sub(sphere.center)) < 0) plane.negate();
        plane.z += 0.25;
      }
    }
    const dir = view ? new THREE.Vector3(view[0], view[1], view[2]) : plane || g.clone().sub(sphere.center);
    if (!view && !plane) {
      dir.z = 0;
      if (dir.lengthSq() < 1) dir.set(1, 1, 0);
      dir.normalize();
      dir.z = 0.6;
    }
    dir.normalize();
    renderer.setPixelRatio(2);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const fit = Math.sin(Math.min(vFov, 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect)) / 2);
    const shot = (r, ring) => {
      camera.position.copy(g).addScaledVector(dir, r / fit);
      camera.up.set(0, 0, 1);
      camera.lookAt(g);
      camera.updateMatrixWorld(true);
      renderer.render(scene, camera);
      if (!ring) return renderer.domElement.toDataURL("image/png");
      const c = document.createElement("canvas");
      c.width = renderer.domElement.width;
      c.height = renderer.domElement.height;
      const ctx = c.getContext("2d");
      ctx.drawImage(renderer.domElement, 0, 0);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c.width / 2, c.height / 2, c.height * 0.16, 0, Math.PI * 2);
      ctx.stroke();
      return c.toDataURL("image/png");
    };
    // A junction or a weld seen from whichever of a few directions shows the
    // most of its green bar (and some of the red ones): both sides of their
    // plane, out from the cage's middle, that turned 60 degrees either way,
    // and from above.
    if (junction && !view) {
      const out = g.clone().sub(sphere.center);
      out.z = 0;
      if (out.lengthSq() < 1) out.set(1, 1, 0);
      out.normalize();
      const turn = (v, deg) => v.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), (deg * Math.PI) / 180);
      const cands = [out.clone().setZ(0.6), turn(out, 60).setZ(0.6), turn(out, -60).setZ(0.6), new THREE.Vector3(out.x * 0.3, out.y * 0.3, 1)];
      if (plane) cands.unshift(plane.clone(), plane.clone().setX(-plane.x).setY(-plane.y));
      const probe = document.createElement("canvas");
      probe.width = 60; probe.height = 45;
      const pctx = probe.getContext("2d", { willReadFrequently: true });
      let best = null;
      cands.forEach((cnd) => {
        dir.copy(cnd).normalize();
        camera.position.copy(g).addScaledVector(dir, 30 / fit);
        camera.up.set(0, 0, 1);
        camera.lookAt(g);
        camera.updateMatrixWorld(true);
        renderer.render(scene, camera);
        pctx.drawImage(renderer.domElement, 0, 0, 60, 45);
        const px = pctx.getImageData(0, 0, 60, 45).data;
        let green = 0, red = 0;
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i], gr = px[i + 1], b = px[i + 2];
          if (gr > r + 40 && gr > b + 30) green++;
          else if (r > gr + 60 && r > b + 60) red++;
        }
        const score = green + 0.3 * Math.min(red, green * 2);
        if (!best || score > best.score) best = { score, d: dir.clone() };
      });
      dir.copy(best.d);
    }
    // A junction or a weld: its close-up only.
    const overview = junction ? null : shot(Math.max(gSize * 2.4, 45), true);
    const zoom = shot(junction ? 30 : Math.max(gSize * 0.9, 14), false);
    halfCopies.forEach((c) => { tgt.remove(c); c.material.dispose(); });
    hiddenBar.dispose();
    if (half) renderer.localClippingEnabled = prevLocal;
    saved.forEach(([m, visible, material]) => { m.visible = visible; m.material = material; });
    ghost.dispose();
    hi.dispose();
    measured.dispose();
    against.dispose();
    Object.values(own).forEach((mat) => mat.dispose());
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.x, size.y, false);
    camera.aspect = savedAspect;
    camera.updateProjectionMatrix();
    updateCamera();
    renderer.render(scene, camera);
    return { overview, zoom };
  }
  function getMeshAxisBounds(file) {
    const mesh = meshes[file];
    return mesh ? meshAxisBounds(mesh) : null;
  }
  // Overrides the scene background -- used by the PDF report to capture
  // white-background screenshots (less ink when printed) without touching
  // the live viewer's own dark theme; resetBackground() restores it. Takes
  // effect on the next animation frame via the existing render loop, no
  // explicit render() call needed.
  function setBackground(color) {
    if (scene) scene.background = new THREE.Color(color);
  }
  function resetBackground() {
    if (scene) scene.background = new THREE.Color(DEFAULT_BACKGROUND);
  }
  // A still of the model for the saved-rollcages list: the default 3/4
  // view with ghost bars and the occupants hidden. Rendered synchronously
  // and restored within the same call, so the live view (camera, visible
  // parts) never visibly changes. Returns a JPEG data URL at most maxWidth
  // wide, or null before the model has loaded.
  function snapshot(maxWidth, opts) {
    if (!ready || !renderer) return null;
    // Not laid out yet (the viewer hidden, or just shown): no picture to take
    // -- callers try again on a later render. opts.offscreen: draw it anyway,
    // at a fixed size, the viewer staying hidden (e.g. a logbook's public view).
    let restoreSize = null;
    if ((!renderer.domElement.width || !renderer.domElement.height) && opts && opts.offscreen) {
      const size = renderer.getSize(new THREE.Vector2());
      restoreSize = { w: size.x, h: size.y, aspect: camera.aspect };
      renderer.setSize(960, 640, false);
      camera.aspect = 960 / 640;
      camera.updateProjectionMatrix();
    }
    if (!renderer.domElement.width || !renderer.domElement.height) return null;
    const saved = { theta, phi, roll, radius, target: target.clone() };
    const hiddenForShot = [];
    Object.keys(meshes).forEach((file) => {
      const m = meshes[file];
      if (m.visible && (ghostFiles.has(file) || /^(Driver|Codriver)/.test(file))) {
        m.visible = false;
        hiddenForShot.push(m);
      }
    });
    // opts.keepAngle: keep the current camera angle (e.g. a picture's
    // tagged parts, viewed the way the user turned the model to match the
    // photo) -- only reframed around what's showing. opts.angle: that
    // angle as getAngle() gave it (a picture's snapshot redrawn later).
    if (opts && opts.angle) { theta = opts.angle.theta; phi = opts.angle.phi; roll = opts.angle.roll || 0; }
    else if (!(opts && opts.keepAngle)) { theta = Math.PI / 4; phi = Math.PI / 4; roll = 0; }
    // Frame just the bars actually showing (fitCamera frames every mesh,
    // hidden alternates and occupants included), far enough back that
    // their bounding sphere fits the narrower of the 2 fields of view --
    // the whole cage is in shot, never cropped.
    const box = new THREE.Box3();
    Object.values(meshes).forEach((m) => { if (m.visible) { m.updateMatrixWorld(true); box.expandByObject(m); } });
    if (box.isEmpty()) fitCamera();
    else {
      const sphere = new THREE.Sphere();
      box.getBoundingSphere(sphere);
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
      target.copy(sphere.center);
      radius = (sphere.radius / Math.sin(Math.min(vFov, hFov) / 2)) * 1.02;
    }
    updateCamera();
    renderer.render(scene, camera);
    const src = renderer.domElement;
    // Trim the empty background around the cage (the viewer canvas is much
    // wider than tall), keeping a small margin, so the thumbnail is all cage.
    const full = document.createElement("canvas");
    full.width = src.width;
    full.height = src.height;
    const fctx = full.getContext("2d");
    fctx.drawImage(src, 0, 0);
    let crop = { x: 0, y: 0, w: full.width, h: full.height };
    try {
      const px = fctx.getImageData(0, 0, full.width, full.height).data;
      const bg = [px[0], px[1], px[2]];
      let minX = full.width, minY = full.height, maxX = -1, maxY = -1;
      for (let y = 0; y < full.height; y++) {
        for (let x = 0; x < full.width; x++) {
          const i = (y * full.width + x) * 4;
          if (Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) > 24) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX >= minX && maxY >= minY) {
        const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.05);
        const x0 = Math.max(0, minX - pad), y0 = Math.max(0, minY - pad);
        crop = { x: x0, y: y0, w: Math.min(full.width, maxX + pad + 1) - x0, h: Math.min(full.height, maxY + pad + 1) - y0 };
      }
    } catch (e) { /* keep the uncropped frame */ }
    const scale = Math.min(1, maxWidth / Math.max(1, crop.w, crop.h));
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(crop.w * scale));
    out.height = Math.max(1, Math.round(crop.h * scale));
    out.getContext("2d").drawImage(full, crop.x, crop.y, crop.w, crop.h, 0, 0, out.width, out.height);
    hiddenForShot.forEach((m) => { m.visible = true; });
    theta = saved.theta; phi = saved.phi; roll = saved.roll; radius = saved.radius;
    target.copy(saved.target);
    updateCamera();
    if (restoreSize) {
      renderer.setSize(restoreSize.w, restoreSize.h, false);
      camera.aspect = restoreSize.aspect;
      camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);
    return out.toDataURL("image/jpeg", 0.85);
  }
  // The view exactly as it is on screen (camera, parts showing), at twice
  // the screen's resolution, with the Frog Racing logo in its corner like
  // the viewer's watermark -- a PNG data URL, or null before the model has
  // loaded or while it has no size.
  function viewImage() {
    const out = viewCanvas();
    return out ? out.toDataURL("image/png") : null;
  }
  // The same, as a canvas (null before the model has drawn).
  function viewCanvas() {
    if (!ready || !renderer || !renderer.domElement.width || !renderer.domElement.height) return null;
    const ratio = renderer.getPixelRatio();
    const k = 2;
    renderer.setPixelRatio(k);
    renderer.render(scene, camera);
    const src = renderer.domElement;
    const out = document.createElement("canvas");
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext("2d");
    ctx.drawImage(src, 0, 0);
    const logo = document.querySelector(".cage-viewer-watermark");
    if (logo && logo.complete && logo.naturalWidth) {
      ctx.globalAlpha = 0.8;
      ctx.drawImage(logo, out.width - (8 + 44) * k, 8 * k, 44 * k, 44 * k);
      ctx.globalAlpha = 1;
    }
    renderer.setPixelRatio(ratio);
    renderer.render(scene, camera);
    return out;
  }
  // The load test's second view (the cage kept for comparison) as a canvas,
  // at twice its pixels like viewCanvas -- null when it isn't showing.
  function compareCanvas() {
    if (!compare || !compare.w || !compare.h) return null;
    const r = compare.renderer, ratio = r.getPixelRatio(), k = 2;
    r.setPixelRatio(k);
    r.setSize(compare.w, compare.h, false);
    syncCompareCamera(compare.w, compare.h);
    r.render(compare.scene, compare.camera);
    const out = document.createElement("canvas");
    out.width = r.domElement.width;
    out.height = r.domElement.height;
    out.getContext("2d").drawImage(r.domElement, 0, 0);
    r.setPixelRatio(ratio);
    r.setSize(compare.w, compare.h, false);
    r.render(compare.scene, compare.camera);
    return out;
  }
  // The cage to 3D-print (print_3mf.js): every part showing in its own color -- not the ghost
  // bars, not the occupants -- as it's placed right now (leans, angles, junction offsets), in
  // world coordinates converted to mm (the model's own unit is the cm), Z up.
  // [{ name, color: "#rrggbb", positions: Float32Array of triangles }]
  // occupants: the driver/codriver mannequins, their seats and props instead (those showing).
  function printParts(occupants) {
    if (!ready) return [];
    const out = [];
    const v = new THREE.Vector3();
    const hex = (x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0");
    Object.keys(meshes).forEach((file) => {
      const m = meshes[file];
      if (!m.visible || ghostFiles.has(file) || /^(Driver|Codriver)/.test(file) !== !!occupants) return;
      m.updateMatrixWorld(true);
      const pos = m.geometry.attributes.position;
      const col = m.geometry.attributes.color;
      const idx = m.geometry.index;
      const count = idx ? idx.count : pos.count;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld);
        positions[i * 3] = v.x * 10; positions[i * 3 + 1] = v.y * 10; positions[i * 3 + 2] = v.z * 10;
      }
      const color = col ? "#" + hex(col.getX(0)) + hex(col.getY(0)) + hex(col.getZ(0)) : "#888888";
      out.push({ file, name: file.replace(/\.stl$/i, ""), color, positions });
    });
    return out;
  }

  // ---- Drawn parts (GENERATED_FILES) ----
  // Each drawn part's geometry from gusset_data.js and its current
  // parameters (see setGussets): p.variant -- the door bar at a 253-15
  // junction ("x", "upper", "bent1", "bent2"); p.size -- a gusset's length
  // E as { ratio } (E/D, D the tubes' diameter) or { mm }, unknown = 3D;
  // for 253-9's bend gusset, p.lb / p.lb2 / p.lc the same way.
  const gv = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  function sizeUnits(size, d, fallback) {
    if (size && size.ratio != null && isFinite(size.ratio) && size.ratio > 0) return Math.min(size.ratio, 12) * d;
    if (size && size.mm != null && isFinite(size.mm) && size.mm > 0) return Math.min(size.mm, 1200) / 10;
    return fallback;
  }
  // A triangle (3 Vector3s) extruded T thick along n: 8 triangles.
  function prismPositions(tri, n, T) {
    const h = n.clone().multiplyScalar(T / 2);
    const t = tri.map((p) => p.clone().add(h)), b = tri.map((p) => p.clone().sub(h));
    const out = [];
    const push = (...ps) => ps.forEach((p) => out.push(p.x, p.y, p.z));
    push(t[0], t[1], t[2]);
    push(b[0], b[2], b[1]);
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      push(t[i], b[i], t[j]);
      push(t[j], b[i], b[j]);
    }
    return new Float32Array(out);
  }
  // A junction gusset: a plate in the 2 tubes' plane, from the inner corner
  // between them (2020 FIA 253 drawing 253-34), each leg E along its tube.
  // A taco wraps the tubes: as thick as they are, its faces flush with
  // theirs and its edges on their axes; a single plate is a thin plate
  // whose edges run a little inside each tube, as welded. (d.vMax: how long
  // its leg along v can be, at most.)
  const isSinglePlate = (design) => design === "single_plate";
  function platePositions(d, size, design) {
    const P = gv(d.P), u = gv(d.u).normalize(), v = gv(d.v).normalize(), r = d.r;
    const theta = Math.max(0.2, u.angleTo(v));
    const bis = u.clone().add(v).normalize();
    const o = isSinglePlate(design) ? 0.6 * r : 0;
    const corner = P.clone().addScaledVector(bis, o / Math.sin(theta / 2));
    const E = sizeUnits(size, 2 * r, 6 * r);
    const L = (r - o) / Math.tan(theta / 2) + E;
    const n = new THREE.Vector3().crossVectors(u, v).normalize();
    return prismPositions([corner, corner.clone().addScaledVector(u, L), corner.clone().addScaledVector(v, d.vMax ? Math.min(d.vMax, L) : L)], n, isSinglePlate(design) ? 0.4 * r : 2 * r);
  }
  // A continuous 253-15's side gusset: bridges the bar and the door bar
  // passing beside it -- its long edge along 253-15, E each way from the
  // point nearest the door bar, its tip inside the door bar.
  function sidePositions(d, size, design) {
    const P15 = gv(d.P15), PD = gv(d.PD), d15 = gv(d.d15).normalize();
    const across = P15.clone().sub(PD);
    const E = sizeUnits(size, 2 * d.r, 6 * d.r);
    const tip = PD.clone().addScaledVector(across.clone().normalize(), 0.5 * d.rD);
    const n = new THREE.Vector3().crossVectors(d15, across).normalize();
    return prismPositions([tip, P15.clone().addScaledVector(d15, -E), P15.clone().addScaledVector(d15, E)], n, isSinglePlate(design) ? 0.4 * d.r : 2 * d.r);
  }
  // A straight tube from a to b (24 sides, 30 rings so a band of color
  // along it has vertices to follow), closed at both ends.
  function tubePositions(a, b, r) {
    const S = 24, N = 30, t = b.clone().sub(a).normalize();
    const n1 = new THREE.Vector3().crossVectors(t, Math.abs(t.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)).normalize();
    const n2 = new THREE.Vector3().crossVectors(t, n1);
    const ring = (k) => {
      const c = a.clone().lerp(b, k / N);
      return Array.from({ length: S }, (_, i) => { const ang = (2 * Math.PI * i) / S; return c.clone().addScaledVector(n1, r * Math.cos(ang)).addScaledVector(n2, r * Math.sin(ang)); });
    };
    const rings = Array.from({ length: N + 1 }, (_, k) => ring(k));
    const out = [];
    const push = (...ps) => ps.forEach((p) => out.push(p.x, p.y, p.z));
    for (let k = 0; k < N; k++) for (let i = 0; i < S; i++) {
      const j = (i + 1) % S;
      push(rings[k][i], rings[k + 1][i], rings[k][j]);
      push(rings[k][j], rings[k + 1][i], rings[k + 1][j]);
    }
    for (let i = 0; i < S; i++) {
      const j = (i + 1) % S;
      push(a, rings[0][j], rings[0][i]);
      push(b, rings[N][i], rings[N][j]);
    }
    return new Float32Array(out);
  }
  // A straight square tube from a to b, w wide (its sides square to the
  // world's up where it can), closed at both ends.
  function squareTubePositions(a, b, w) {
    const t = b.clone().sub(a).normalize();
    const up = Math.abs(t.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const n1 = new THREE.Vector3().crossVectors(t, up).normalize().multiplyScalar(w / 2);
    const n2 = new THREE.Vector3().crossVectors(t, n1).normalize().multiplyScalar(w / 2);
    const corner = (p, i) => p.clone().addScaledVector(n1, i === 0 || i === 3 ? 1 : -1).addScaledVector(n2, i < 2 ? 1 : -1);
    const A = [0, 1, 2, 3].map((i) => corner(a, i)), B = [0, 1, 2, 3].map((i) => corner(b, i));
    const out = [];
    const push = (...ps) => ps.forEach((p) => out.push(p.x, p.y, p.z));
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      push(A[i], B[i], A[j]);
      push(A[j], B[i], B[j]);
    }
    push(A[0], A[2], A[1]); push(A[0], A[3], A[2]);
    push(B[0], B[1], B[2]); push(B[0], B[2], B[3]);
    return new Float32Array(out);
  }
  // 253-9's bend bars' one-piece gusset: as wide as the tubes, filling the
  // space between the 2 bars from Lb ahead of the (front) bend to Lb'
  // behind the (rear) one; curved: each end cut in by Lc at its middle.
  function bendGussetPositions(sd, bends, curved, p) {
    const bd = sd[bends], xs = bd.bends, D = 5;
    const dflt = (bends === "2" ? 3.5 : 5) * D;
    const lb = sizeUnits(p.lb, D, dflt), lb2 = sizeUnits(p.lb2, D, dflt);
    const lc = curved ? Math.min(sizeUnits(p.lc, D, bends === "2" ? 6 : 5), 0.45 * (lb + lb2 + xs[xs.length - 1] - xs[0])) : 0;
    const x0 = xs[0] - lb, x1 = xs[xs.length - 1] + lb2;
    const atX = (line, x) => {
      for (let i = 1; i < line.length; i++) {
        if (line[i][0] >= x || i === line.length - 1) {
          const a = gv(line[i - 1]), b = gv(line[i]);
          return a.lerp(b, Math.max(0, Math.min(1, (x - a.x) / ((b.x - a.x) || 1))));
        }
      }
      return gv(line[line.length - 1]);
    };
    const NU = 40, NV = 10, half = gv(sd.normal).normalize().multiplyScalar(D / 2);
    const P = (u, v) => {
      const cut = lc * Math.sin(Math.PI * v), xl = x0 + cut, xr = x1 - cut, x = xl + (xr - xl) * u;
      return atX(bd.lower, x).lerp(atX(bd.upper, x), v);
    };
    const grid = Array.from({ length: NU + 1 }, (_, i) => Array.from({ length: NV + 1 }, (_, j) => P(i / NU, j / NV)));
    const out = [];
    const push = (...ps) => ps.forEach((q) => out.push(q.x, q.y, q.z));
    [1, -1].forEach((sgn) => {
      const off = half.clone().multiplyScalar(sgn);
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
        const a = grid[i][j].clone().add(off), b = grid[i + 1][j].clone().add(off), c = grid[i][j + 1].clone().add(off), d = grid[i + 1][j + 1].clone().add(off);
        if (sgn > 0) { push(a, b, c); push(b, d, c); } else { push(a, c, b); push(b, c, d); }
      }
    });
    const edge = (pts) => {
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k].clone().add(half), b = pts[k + 1].clone().add(half), c = pts[k].clone().sub(half), d = pts[k + 1].clone().sub(half);
        push(a, c, b); push(b, c, d);
      }
    };
    edge(grid.map((col) => col[0]));
    edge(grid.map((col) => col[NV]));
    edge(grid[0]);
    edge(grid[NU]);
    return new Float32Array(out);
  }
  // 253-15's 2-bar build is one straight line seen from the side (it may
  // only bend where that holds -- here it doesn't bend at all): the point
  // where its halves meet the door bar (J), as modeled a little off the line
  // from the lower half's foot (F) to the upper half's top (T), put back on
  // it -- the same height and the same place across the car, along the car
  // where the line passes (seen from above the halves still turn: allowed).
  // The gussets there (P = J, u along their half) too.
  function pieceOnLine(d) {
    const x = d.F[0] + ((d.T[0] - d.F[0]) * (d.J[2] - d.F[2])) / (d.T[2] - d.F[2]);
    return Object.assign({}, d, { J: [x, d.J[1], d.J[2]] });
  }
  function pieceGussetOnLine(file, g) {
    const m = /^253-15 gusset (left|right) /.exec(file), all = m && GUSSET_DATA.pieces[m[1]];
    const d = all && (Object.keys(all).find((k) => all[k].J.every((c, i) => Math.abs(c - g.P[i]) < 0.01)));
    if (!d) return g;
    // (u along its own half, from the junction: up to T or down to F)
    const s = pieceOnLine(all[d]), J = gv(s.J);
    const up = gv(s.T).sub(J).normalize(), down = gv(s.F).sub(J).normalize();
    const u = gv(g.u).dot(up) >= gv(g.u).dot(down) ? up : down;
    return Object.assign({}, g, { P: s.J, u: [u.x, u.y, u.z] });
  }
  function generatedPositions(file, p) {
    const variant = p.variant || "x";
    if (GUSSET_DATA.plates[file]) return platePositions(pieceGussetOnLine(file, GUSSET_DATA.plates[file][variant] || GUSSET_DATA.plates[file].x), p.size, p.design);
    if (GUSSET_DATA.side[file]) return sidePositions(GUSSET_DATA.side[file][variant] || GUSSET_DATA.side[file].x, p.size, p.design);
    // A 253-31 taco: the corner triangle, as thick as the tubes (its faces
    // flush with theirs, like the other tacos).
    if (GUSSET_DATA.bars && GUSSET_DATA.bars[file]) {
      const t = GUSSET_DATA.bars[file];
      return t.square ? squareTubePositions(gv(t.a), gv(t.b), t.square) : tubePositions(gv(t.a), gv(t.b), t.r);
    }
    // Its legs as entered (p.size { a, b }, else where the tube's ends would
    // be); a single plate is thin, its edges a little inside each tube.
    if (GUSSET_DATA.tri && GUSSET_DATA.tri[file]) {
      const t = p.tri || GUSSET_DATA.tri[file], C = gv(t.C);
      const leg = (P, size) => { const d = gv(P).sub(C), L = d.length(); return C.clone().addScaledVector(d.normalize(), sizeUnits(size, 2 * t.r, L)); };
      const A = leg(t.A, p.size && p.size.a), B = leg(t.B, p.size && p.size.b);
      const n = new THREE.Vector3().crossVectors(A.clone().sub(C), B.clone().sub(C)).normalize();
      if (!isSinglePlate(p.design)) return prismPositions([C, A, B], n, 2 * t.r);
      const bis = A.clone().sub(C).normalize().add(B.clone().sub(C).normalize()).normalize();
      const o = 0.6 * t.r, theta = Math.max(0.2, A.clone().sub(C).angleTo(B.clone().sub(C)));
      const shift = bis.multiplyScalar(o / Math.sin(theta / 2));
      return prismPositions([C.clone().add(shift), A.clone().add(shift), B.clone().add(shift)], n, 0.4 * t.r);
    }
    const piece = file.match(/^253-15 (left|right) (lower|upper)\.stl$/);
    if (piece) {
      const d = pieceOnLine(GUSSET_DATA.pieces[piece[1]][variant] || GUSSET_DATA.pieces[piece[1]].x);
      return piece[2] === "lower" ? tubePositions(gv(d.F), gv(d.J), d.r) : tubePositions(gv(d.J), gv(d.T), d.r);
    }
    const bend = file.match(/^Door bar gusset 253-9 (1 bend|2 bends) (straight|curved) (left|right)\.stl$/);
    if (bend) return bendGussetPositions(GUSSET_DATA.bend[bend[3]], bend[1] === "2 bends" ? "2" : "1", bend[2] === "curved", p);
    return new Float32Array(0);
  }
  // The drawn parts' parameters, from app.js on every redraw:
  //   doorVariant: { left, right } -- the door bar at each side's 253-15
  //     junction ("x", "upper", "bent1", "bent2");
  //   designs: { file: "taco" | "single_plate" } -- how thick it's drawn;
  //   sizes: { file: { ratio } | { mm } } -- a gusset's length E (see
  //     platePositions); for 253-9's bend gusset { lb, lb2, lc } of those;
  //     for the A/B-pillar gussets (CAD parts), { ratio } scales them about
  //     the middle of their weld along the tube, 3D being as modeled.
  // A part is only rebuilt when its parameters changed.
  function setGussets(spec) {
    onReady(() => {
      const sizes = (spec && spec.sizes) || {}, variants = (spec && spec.doorVariant) || {}, designs = (spec && spec.designs) || {};
      gussetVariant = variants;
      gussetSpec = { sizes, designs };
      let changed = false;
      const replace = (mesh, positions) => {
        mesh.userData.basePositions = positions;
        mesh.geometry.setAttribute("position", new THREE.BufferAttribute(positions.slice(), 3));
        mesh.geometry.deleteAttribute("normal");
        mesh.geometry.computeVertexNormals();
        mesh.geometry.boundingBox = null;
        mesh.geometry.boundingSphere = null;
        mesh.userData.leanKey = null;
        mesh.userData.holeKey = null;
        changed = true;
      };
      GENERATED_FILES.forEach((file) => {
        const mesh = meshes[file];
        if (!mesh) return;
        const side = / left[ .]/.test(file) || /^253-15 left /.test(file) ? "left" : "right";
        const s = sizes[file] || {};
        const p = s.lb || s.lb2 || s.lc ? Object.assign({ variant: variants[side] }, s) : { variant: variants[side], size: sizes[file], design: designs[file] };
        // (a halo cage's 253-31 windshield gusset: in its own corner, a leg
        // entered along the halo measured along it)
        if (/^253-31 windshield gusset /.test(file) && halo31[side]) {
          const tr = halo31[side], bLen = p.size && p.size.b ? sizeUnits(p.size.b, 2 * tr.r, gv(tr.B).distanceTo(gv(tr.C))) : null;
          p.tri = bLen == null ? tr : halo31Tri(side, bLen);
          if (bLen != null) p.size = { a: p.size.a };
        }
        const key = JSON.stringify(p);
        if (mesh.userData.genKey === key) return;
        const positions = generatedPositions(file, p);
        if (positions.length !== mesh.geometry.attributes.position.array.length) return;
        mesh.userData.genKey = key;
        replace(mesh, positions);
      });
      // The roof corner gussets (CAD plates, about a tube thick -- a taco):
      // a single plate is drawn thin, about the plate's middle.
      ["front left", "front right", "rear left", "rear right"].map((c) => "Roof corner gusset " + c + ".stl").forEach((file) => {
        const mesh = meshes[file];
        if (!mesh || !mesh.userData.rawPositions) return;
        const key = designs[file] === "taco" ? "taco" : "single_plate";
        if ((mesh.userData.cornerKey || "taco") === key) return;
        mesh.userData.cornerKey = key;
        const raw = mesh.userData.rawPositions, dz = mesh.position.z;
        const p = (i) => new THREE.Vector3(raw[i], raw[i + 1], raw[i + 2] + dz);
        // (its faces' normal: the biggest triangle's -- a face)
        let n = null, best = 0;
        for (let i = 0; i < raw.length; i += 9) {
          const c = new THREE.Vector3().crossVectors(p(i + 3).sub(p(i)), p(i + 6).sub(p(i)));
          if (c.length() > best) { best = c.length(); n = c.normalize(); }
        }
        if (!n) return;
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < raw.length; i += 3) { const d = p(i).dot(n); lo = Math.min(lo, d); hi = Math.max(hi, d); }
        const mid = (lo + hi) / 2, f = key === "taco" ? 1 : Math.min(1, 0.9 / Math.max(0.01, hi - lo));
        const out = new Float32Array(raw.length);
        for (let i = 0; i < raw.length; i += 3) {
          const q = p(i), d = q.dot(n);
          q.addScaledVector(n, (mid + (d - mid) * f) - d);
          out[i] = q.x; out[i + 1] = q.y; out[i + 2] = q.z - dz;
        }
        replace(mesh, out);
      });
      Object.keys(GUSSET_DATA.scaled).forEach((file) => {
        const mesh = meshes[file];
        if (!mesh || !mesh.userData.rawPositions || mesh.userData.geometryVariant) return;
        const ratio = sizes[file] && sizes[file].ratio;
        const f = ratio != null && isFinite(ratio) && ratio > 0 ? Math.max(0.2, Math.min(ratio, 12)) / 3 : 1;
        const move = haloPillarGussetMove(file, GUSSET_DATA.scaled[file].anchor);
        const key = f.toFixed(4) + (move ? JSON.stringify(haloPillarLine[/ left[ .]/.test(file) ? "left" : "right"]) : "");
        if ((mesh.userData.scaleKey || "1.0000") === key) return;
        mesh.userData.scaleKey = key;
        const raw = mesh.userData.rawPositions, a = GUSSET_DATA.scaled[file].anchor, dz = mesh.position.z;
        const out = new Float32Array(raw.length);
        for (let i = 0; i < raw.length; i += 3) {
          out[i] = a[0] + (raw[i] - a[0]) * f;
          out[i + 1] = a[1] + (raw[i + 1] - a[1]) * f;
          out[i + 2] = a[2] - dz + (raw[i + 2] + dz - a[2]) * f;
          if (!move) continue;
          const v = move(new THREE.Vector3(out[i], out[i + 1], out[i + 2] + dz));
          out[i] = v.x; out[i + 1] = v.y; out[i + 2] = v.z - dz;
        }
        replace(mesh, out);
      });
      if (changed) applyMainHoopLean();
    });
  }

  // A round hole through the middle of each listed plate (taco gussets --
  // see tacoGussetFiles in app.js), cut in the fragment shader rather than
  // the geometry: the plates are bare extruded triangles, and the main hoop
  // lean / junction offsets reshape them after the fact, so the hole is
  // re-placed from the mesh's current vertices whenever they change (see
  // placeHole). Every other mesh keeps a radius of 0 -- no hole, as do the
  // A/B-pillar gussets, whose STLs come with a row of holes of their own.
  const HOLE_RADIUS = 0.5; // of the plate's inscribed circle
  const HOLE_MAX_VERTICES = 36; // a plain plate: an extruded triangle (or quad)
  let holeFiles = new Set();
  function setHoles(files) {
    onReady(() => {
      holeFiles = new Set(files);
      Object.keys(meshes).forEach((file) => {
        const mesh = meshes[file];
        const hole = mesh.material.userData.hole;
        if (!holeFiles.has(file)) { if (hole) hole.r.value = 0; return; }
        if (!hole) installHole(mesh, file);
        mesh.userData.holeKey = null;
      });
    });
  }
  function installHole(mesh, file) {
    const hole = { c: { value: new THREE.Vector3() }, n: { value: new THREE.Vector3(0, 0, 1) }, r: { value: 0 } };
    mesh.material.userData.hole = hole;
    mesh.material.onBeforeCompile = (shader) => {
      shader.uniforms.holeC = hole.c;
      shader.uniforms.holeN = hole.n;
      shader.uniforms.holeR = hole.r;
      shader.vertexShader = "varying vec3 vHolePos;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvHolePos = transformed;");
      shader.fragmentShader = "uniform vec3 holeC;\nuniform vec3 holeN;\nuniform float holeR;\nvarying vec3 vHolePos;\n" + shader.fragmentShader.replace("#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\nif (holeR > 0.0) { vec3 hd = vHolePos - holeC; if (length(hd - dot(hd, holeN) * holeN) < holeR) discard; }");
    };
    mesh.material.needsUpdate = true;
    mesh.onBeforeRender = () => {
      const pos = mesh.geometry.attributes.position;
      const key = mesh.geometry.uuid + ":" + pos.version;
      if (!holeFiles.has(file) || mesh.userData.holeKey === key) return;
      mesh.userData.holeKey = key;
      if (pos.count <= HOLE_MAX_VERTICES) placeHole(pos, hole);
      else hole.r.value = 0;
    };
  }
  // The plate's plane is its vertices' least-spread direction (PCA); the
  // hole goes at the point of that plane farthest inside the plate's
  // outline (its convex hull there), sized from that clearance.
  function placeHole(pos, hole) {
    const vs = [];
    const c = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)); vs.push(v); c.add(v); }
    c.multiplyScalar(1 / vs.length);
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    vs.forEach((v) => {
      const d = [v.x - c.x, v.y - c.y, v.z - c.z];
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b];
    });
    // Power iteration on (trace*I - C) converges on C's smallest axis.
    const tr = C[0][0] + C[1][1] + C[2][2];
    let n = new THREE.Vector3(0.3, 0.5, 0.8);
    for (let k = 0; k < 100; k++) {
      n = new THREE.Vector3(
        tr * n.x - (C[0][0] * n.x + C[0][1] * n.y + C[0][2] * n.z),
        tr * n.y - (C[1][0] * n.x + C[1][1] * n.y + C[1][2] * n.z),
        tr * n.z - (C[2][0] * n.x + C[2][1] * n.y + C[2][2] * n.z)).normalize();
    }
    const u = new THREE.Vector3(1, 0, 0);
    if (Math.abs(n.x) > 0.9) u.set(0, 1, 0);
    u.sub(n.clone().multiplyScalar(u.dot(n))).normalize();
    const w = new THREE.Vector3().crossVectors(n, u);
    const pts = vs.map((v) => { const d = v.clone().sub(c); return [d.dot(u), d.dot(w)]; });
    // Convex hull (monotone chain), counter-clockwise.
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = (list) => {
      const h = [];
      list.forEach((p) => { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); });
      h.pop();
      return h;
    };
    const hull = half(pts).concat(half(pts.slice().reverse()));
    if (hull.length < 3) { hole.r.value = 0; return; }
    // Distance inside the hull (negative outside).
    const inside = (x, y) => {
      let m = Infinity;
      for (let i = 0; i < hull.length; i++) {
        const a = hull[i], b = hull[(i + 1) % hull.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        m = Math.min(m, ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / len);
      }
      return m;
    };
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    hull.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    let best = [0, 0], bestD = -Infinity, sx = (x1 - x0) / 20, sy = (y1 - y0) / 20;
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (let round = 0; round < 4; round++) {
      for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
        const x = cx + i * sx, y = cy + j * sy, d = inside(x, y);
        if (d > bestD) { bestD = d; best = [x, y]; }
      }
      [cx, cy] = best; sx /= 5; sy /= 5;
    }
    hole.c.value.copy(c).add(u.multiplyScalar(best[0])).add(w.multiplyScalar(best[1]));
    hole.n.value.copy(n);
    hole.r.value = Math.max(0, bestD) * HOLE_RADIUS;
  }

  // The camera's current angle (radians), for snapshot's opts.angle.
  function getAngle() { return { theta, phi, roll }; }

  // ---- Load test view (stress.js) ----
  // What the load test works from, in mm: the lit tubes' triangles (as
  // printParts, without gussets, plates or occupants) and the mounting
  // plates' boxes (drawn or not: the cage is fixed at its feet).
  function stressGeometry() {
    if (!ready) return null;
    // (Lit as applyState last drew them -- not mesh.visible, which the load test's own view turns off.)
    const tubes = [];
    const v = new THREE.Vector3();
    Object.keys(meshes).forEach((file) => {
      if (!litFiles.has(file) || /gusset|^Foot |\.virtual$|^(Driver|Codriver)/i.test(file)) return;
      const m = meshes[file];
      m.updateMatrixWorld(true);
      const pos = m.geometry.attributes.position, idx = m.geometry.index;
      const count = idx ? idx.count : pos.count;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld);
        positions[i * 3] = v.x * 10; positions[i * 3 + 1] = v.y * 10; positions[i * 3 + 2] = v.z * 10;
      }
      tubes.push({ file, positions });
    });
    const feet = FOOT_LOCATIONS.filter((l) => meshes[l.plateFile]).map((l) => {
      const m = meshes[l.plateFile];
      m.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(m);
      return { row: l.row, min: [bb.min.x * 10, bb.min.y * 10, bb.min.z * 10], max: [bb.max.x * 10, bb.max.y * 10, bb.max.z * 10] };
    });
    // (The lit gussets by name: one to the car's A-pillar makes that tube stronger.)
    const gussets = [...litFiles].filter((f) => /gusset/i.test(f));
    // ...and where each sits (its box, mm): a gusset stiffens the joint it's welded into.
    const gussetBoxes = gussets.filter((f) => meshes[f]).map((f) => {
      const m = meshes[f];
      m.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(m);
      return { file: f, min: [bb.min.x * 10, bb.min.y * 10, bb.min.z * 10], max: [bb.max.x * 10, bb.max.y * 10, bb.max.z * 10] };
    });
    // ...and their shapes (triangles, mm), to draw them in the load test's view.
    const gussetMeshes = gussets.filter((f) => meshes[f]).map((f) => {
      const m = meshes[f];
      m.updateMatrixWorld(true);
      const pos = m.geometry.attributes.position, idx = m.geometry.index;
      const count = idx ? idx.count : pos.count;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld);
        positions[i * 3] = v.x * 10; positions[i * 3 + 1] = v.y * 10; positions[i * 3 + 2] = v.z * 10;
      }
      return { file: f, positions };
    });
    return { tubes, feet, gussets, gussetBoxes, gussetMeshes };
  }
  // The cage as the load test leaves it, in place of the model: each beam
  // element a tube colored by its stress (green to red at yield, purple
  // past it), its deflection exaggerated by `scale` and, when animated,
  // eased in and out like the load going on and off; the undeformed cage
  // as thin lines, the stamp, the load's direction and the fixed feet.
  // spec: { curves: [{ base, disp, util, r }] (mm), stamp: { center, dir,
  // a, b, halfA, halfB, move }, fixed: [[x,y,z]...], scale, animate } -- or null to go back.
  let stressGroup = null, stressUpdate = null, stressPick = null;
  function utilColor(u) {
    const stops = [[0, [0.18, 0.72, 0.35]], [0.5, [0.55, 0.8, 0.25]], [0.75, [0.98, 0.8, 0.2]], [1, [0.95, 0.3, 0.2]], [1.5, [0.7, 0.25, 0.85]]];
    if (u >= 1.5) return stops[4][1];
    for (let i = 1; i < stops.length; i++) {
      if (u <= stops[i][0]) {
        const [u0, c0] = stops[i - 1], [u1, c1] = stops[i], t = (u - u0) / (u1 - u0);
        return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
      }
    }
    return stops[0][1];
  }
  // The load test's drawing of a cage (spec as showStress): { group, update(now) }.
  // (Both views animate on one clock, so the kept cage moves with the current one.)
  const stressClock = performance.now();
  function buildStress(spec) {
      const group = new THREE.Group();
      const RAD = 10;
      const curves = spec.curves;
      // One mesh for every element's tube: (points along it) rings of RAD vertices.
      let vCount = 0, iCount = 0;
      curves.forEach((c) => { vCount += c.base.length * RAD; iCount += (c.base.length - 1) * RAD * 6; });
      const pos = new Float32Array(vCount * 3), col = new Float32Array(vCount * 3);
      const index = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
      let vi = 0, ii = 0;
      curves.forEach((c) => {
        const start = vi;
        c.base.forEach((_, k) => {
          const rgb = utilColor(c.util[k]);
          for (let j = 0; j < RAD; j++) { col[vi * 3] = rgb[0]; col[vi * 3 + 1] = rgb[1]; col[vi * 3 + 2] = rgb[2]; vi++; }
        });
        for (let k = 0; k < c.base.length - 1; k++) for (let j = 0; j < RAD; j++) {
          const a = start + k * RAD + j, b = start + k * RAD + (j + 1) % RAD, c2 = a + RAD, d = b + RAD;
          index[ii++] = a; index[ii++] = c2; index[ii++] = b;
          index[ii++] = b; index[ii++] = c2; index[ii++] = d;
        }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geo.setIndex(new THREE.BufferAttribute(index, 1));
      const tubeMesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      group.add(tubeMesh);
      // Which tube a triangle belongs to (and where along it), for the bar
      // name tooltip: pick(raycaster) -> { file, frac } or null.
      const faceCurve = new Int32Array(iCount / 3), faceAlong = new Float32Array(iCount / 3);
      let fi = 0;
      curves.forEach((c, ci) => { const n = c.base.length; for (let k = 0; k < n - 1; k++) for (let j = 0; j < RAD * 2; j++) { faceCurve[fi] = ci; faceAlong[fi++] = (k + 0.5) / (n - 1); } });
      const pick = (raycaster) => {
        const hit = raycaster.intersectObject(tubeMesh)[0];
        if (!hit || hit.faceIndex == null) return null;
        const c = curves[faceCurve[hit.faceIndex]];
        return c && c.file ? { file: c.file, frac: faceAlong[hit.faceIndex] } : null;
      };

      // The undeformed cage, as thin lines.
      const linePts = [];
      curves.forEach((c) => { for (let k = 0; k < c.base.length - 1; k++) linePts.push(...c.base[k].map((x) => x / 10), ...c.base[k + 1].map((x) => x / 10)); });
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(linePts), 3));
      group.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x9aa3ad, transparent: true, opacity: 0.55 })));

      // The gussets (spec.gussets: { file, positions } in mm), in grey: each
      // moves with the nearest point of the cage (where it's welded).
      const GUSSET_COLOR = 0x6f7b8b;
      // (a junction gusset rebuilt on the load test's tubes, spec.gussetTris
      // { file: [J, A, B] } mm: a plate 6 mm thick, each corner moving with
      // the tube point nearest it)
      const nearestPoint = (q) => {
        let best = null, bd = Infinity;
        curves.forEach((c, ci) => c.base.forEach((b, k) => { const d = (b[0] - q[0]) ** 2 + (b[1] - q[1]) ** 2 + (b[2] - q[2]) ** 2; if (d < bd) { bd = d; best = [ci, k]; } }));
        return best;
      };
      const triGussets = [];
      Object.entries(spec.gussetTris || {}).forEach(([file, tri]) => {
        const [J, A, B] = tri.map((q) => new THREE.Vector3(q[0], q[1], q[2]));
        const nrmv = new THREE.Vector3().crossVectors(A.clone().sub(J), B.clone().sub(J)).normalize().multiplyScalar(3);
        const corners = [J, A, B];
        const top = corners.map((q) => q.clone().add(nrmv)), bot = corners.map((q) => q.clone().sub(nrmv));
        // (both faces and the 3 edges, as triangles; each vertex: which corner it belongs to)
        const faces = [[top[0], top[1], top[2]], [bot[0], bot[2], bot[1]]];
        [[0, 1], [1, 2], [2, 0]].forEach(([i, j]) => { faces.push([top[i], bot[i], bot[j]], [top[i], bot[j], top[j]]); });
        const owner = (q) => corners.reduce((bi, c, i) => (q.distanceTo(c) < q.distanceTo(corners[bi]) ? i : bi), 0);
        const verts = faces.flat();
        const base = new Float32Array(verts.length * 3), who = verts.map(owner);
        verts.forEach((q, i) => { base[i * 3] = q.x / 10; base[i * 3 + 1] = q.y / 10; base[i * 3 + 2] = q.z / 10; });
        const gg = new THREE.BufferGeometry();
        gg.setAttribute("position", new THREE.BufferAttribute(base.slice(), 3));
        gg.computeVertexNormals();
        const mesh = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ color: GUSSET_COLOR, side: THREE.DoubleSide }));
        mesh.userData = { file, base, who, at: corners.map((q) => nearestPoint([q.x, q.y, q.z])) };
        group.add(mesh);
        triGussets.push(mesh);
      });
      const gussetMeshes = (spec.gussets || []).filter((g) => !(spec.gussetTris && spec.gussetTris[g.file])).map((g) => {
        const gg = new THREE.BufferGeometry();
        const p = new Float32Array(g.positions.length);
        let cx = 0, cy = 0, cz = 0;
        const n = g.positions.length / 3;
        // (moved with its tubes as the load test has them: spec.gussetOffsets, mm)
        const off = (spec.gussetOffsets && spec.gussetOffsets[g.file]) || [0, 0, 0];
        for (let i = 0; i < g.positions.length; i += 3) {
          const x = g.positions[i] + off[0], y = g.positions[i + 1] + off[1], z = g.positions[i + 2] + off[2];
          p[i] = x / 10; p[i + 1] = y / 10; p[i + 2] = z / 10;
          cx += x; cy += y; cz += z;
        }
        cx /= n || 1; cy /= n || 1; cz /= n || 1;
        gg.setAttribute("position", new THREE.BufferAttribute(p, 3));
        gg.computeVertexNormals();
        const mesh = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ color: GUSSET_COLOR, side: THREE.DoubleSide }));
        // (each corner moving with the tube point nearest it -- a gusset across
        // 2 tubes, or along a bent one, stays on them -- among the tube points
        // within reach of the gusset; a big mesh (holes of its own): the nearest
        // point to its middle, the whole of it moving with it)
        const near = [];
        curves.forEach((c, ci) => c.base.forEach((b, k) => { const d = (b[0] - cx) ** 2 + (b[1] - cy) ** 2 + (b[2] - cz) ** 2; if (d < 600 * 600) near.push([ci, k, b]); }));
        const closest = (x, y, z) => {
          let best = null, bd = Infinity;
          (near.length ? near : curves.flatMap((c, ci) => c.base.map((b, k) => [ci, k, b]))).forEach(([ci, k, b]) => { const d = (b[0] - x) ** 2 + (b[1] - y) ** 2 + (b[2] - z) ** 2; if (d < bd) { bd = d; best = [ci, k]; } });
          return best;
        };
        const perVertex = n <= 64;
        mesh.userData = { at: closest(cx, cy, cz), base: perVertex ? p.slice() : null,
          who: perVertex ? Array.from({ length: n }, (_, i) => closest(p[i * 3] * 10, p[i * 3 + 1] * 10, p[i * 3 + 2] * 10)) : null };
        // (a taco gusset's hole, as the model draws it -- see setHoles)
        if (holeFiles.has(g.file)) installHole(mesh, g.file);
        group.add(mesh);
        return mesh;
      });

      // The fixed feet.
      (spec.fixed || []).forEach((p) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 2), new THREE.MeshLambertMaterial({ color: 0x3a3f46 }));
        m.position.set(p[0] / 10, p[1] / 10, p[2] / 10 - 3);
        group.add(m);
      });

      // The stamp (a plate 40 mm thick) and an arrow along the load.
      let stampMesh = null, arrow = null;
      const st = spec.stamp;
      if (st) {
        const dir = new THREE.Vector3(...st.dir).normalize();
        const a = new THREE.Vector3(...st.a).normalize(), b = new THREE.Vector3(...st.b).normalize();
        stampMesh = new THREE.Mesh(new THREE.BoxGeometry(st.halfA * 2 / 10, st.halfB * 2 / 10, 4),
          new THREE.MeshLambertMaterial({ color: 0x8fb8ff, transparent: true, opacity: 0.45, depthWrite: false }));
        stampMesh.matrixAutoUpdate = false;
        const basis = new THREE.Matrix4().makeBasis(a, b, dir.clone().negate());
        stampMesh.userData = { basis, center: new THREE.Vector3(...st.center).multiplyScalar(0.1), dir };
        group.add(stampMesh);
        arrow = new THREE.ArrowHelper(dir, new THREE.Vector3(), 30, 0x8fb8ff, 8, 5);
        group.add(arrow);
        // The test's deflection limit (spec.limit, mm): where the plate's face
        // would be once pushed that far -- a dashed outline a little bigger
        // than the plate, seen through the tubes, with its distance. The
        // plate's face reaching it is the limit reached; past it, beyond.
        if (spec.limit > 0) {
          const face = new THREE.Vector3(...st.center).multiplyScalar(0.1).addScaledVector(dir, (20 + spec.limit) / 10);
          const ha = (st.halfA * 1.15) / 10, hb = (st.halfB * 1.15 + 15) / 10;
          const corner = (x, y) => face.clone().addScaledVector(a, x).addScaledVector(b, y);
          const ring = new THREE.BufferGeometry().setFromPoints([corner(-ha, -hb), corner(ha, -hb), corner(ha, hb), corner(-ha, hb), corner(-ha, -hb)]);
          const line = new THREE.Line(ring, new THREE.LineDashedMaterial({ color: 0xf59e0b, dashSize: 2, gapSize: 1.2, depthTest: false, transparent: true, opacity: 0.95 }));
          line.computeLineDistances();
          line.renderOrder = 6;
          group.add(line);
          // (and a faint fill, the outline alone being a pixel wide)
          const fill = new THREE.Mesh(new THREE.PlaneGeometry(ha * 2, hb * 2),
            new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
          fill.matrixAutoUpdate = false;
          fill.matrix.makeBasis(a, b, dir).setPosition(face);
          group.add(fill);
          // Its label, beside the outline's corner.
          const cv = document.createElement("canvas");
          cv.width = 256; cv.height = 64;
          const g2 = cv.getContext("2d");
          g2.fillStyle = "rgba(20,22,26,0.8)";
          g2.fillRect(0, 8, 256, 48);
          g2.fillStyle = "#f59e0b";
          g2.font = "bold 30px system-ui, sans-serif";
          g2.textBaseline = "middle";
          g2.fillText((spec.fia ? "FIA limit " : "Limit ") + spec.limit + " mm", 10, 33);
          const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true }));
          label.scale.set(32, 8, 1);
          label.position.copy(corner(ha, hb)).addScaledVector(a, 17);
          label.renderOrder = 7;
          group.add(label);
        }
      }

      // Past yield, where it happened: a plastic hinge (orange), a break (red,
      // bigger), a buckled tube (purple), a tube stretching (yellow).
      const MARK = { hinge: [0xf59e0b, 3.2], rupture: [0xef4444, 4.6], buckle: [0xa855f7, 4.2], yield: [0xfacc15, 2.6] };
      const markMeshes = (spec.marks || []).map((m) => {
        const [color, r] = MARK[m.kind] || MARK.hinge;
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12),
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: m.kind === "rupture" ? 0.9 : 0.75, depthTest: false }));
        mesh.renderOrder = 5;
        mesh.userData = m;
        group.add(mesh);
        return mesh;
      });
      const posAttr = geo.attributes.position, colAttr = geo.attributes.color;
      const pcur = [], tan = new THREE.Vector3(), nrm = new THREE.Vector3(), bin = new THREE.Vector3(), ref = new THREE.Vector3();
      // A recorded step's colors (or the final ones).
      function colorize(fr) {
        let v = 0;
        curves.forEach((c, ci) => {
          const ut = fr ? fr.util[ci] : c.util;
          // (spec.fileColors: each tube in its tubing's color, turning to the
          // load colors only where it's loaded -- from 40% of what it takes
          // before bending for good, fully from 75%)
          const own = spec.fileColors && spec.fileColors[c.file];
          for (let k = 0; k < c.base.length; k++) {
            const u = utilColor(ut[k]);
            const w = own ? Math.max(0, Math.min(1, (ut[k] - 0.4) / 0.35)) : 1;
            const rgb = own ? [own[0] + (u[0] - own[0]) * w, own[1] + (u[1] - own[1]) * w, own[2] + (u[2] - own[2]) * w] : u;
            for (let j = 0; j < RAD; j++) { colAttr.array[v * 3] = rgb[0]; colAttr.array[v * 3 + 1] = rgb[1]; colAttr.array[v * 3 + 2] = rgb[2]; v++; }
          }
        });
        colAttr.needsUpdate = true;
      }
      // A tube's end meeting another tube's end, in line (a bent tube drawn as
      // straight runs): both end rings in one plane, square to the mean of
      // their 2 directions (a miter) -- square to its own, each leaves a
      // wedge-shaped gap on the outside of the bend, a notch.
      // miter[ci] = [at its start, at its end]: { oi, ok } -- the other curve and its end there.
      const near = (a, b) => Math.abs(a[0] - b[0]) < 6 && Math.abs(a[1] - b[1]) < 6 && Math.abs(a[2] - b[2]) < 6;
      const miter = curves.map((c, ci) => [0, c.base.length - 1].map((k) => {
        for (let oi = 0; oi < curves.length; oi++) {
          if (oi === ci || Math.abs(curves[oi].r - c.r) > 1 || curves[oi].base.length < 2) continue;
          const ob = curves[oi].base, ok = near(ob[0], c.base[k]) ? 0 : near(ob[ob.length - 1], c.base[k]) ? ob.length - 1 : -1;
          if (ok >= 0) return { oi, ok };
        }
        return null;
      }));
      const tmp = new THREE.Vector3();
      // A curve's point k where it is now (deflection times s).
      const at = (ci, k, s, fr) => { const c = curves[ci], d = (fr ? fr.disp[ci] : c.disp)[k]; return [(c.base[k][0] + s * d[0]) / 10, (c.base[k][1] + s * d[1]) / 10, (c.base[k][2] + s * d[2]) / 10]; };
      // The tubes where they are (at a recorded step, or the final state), deflection times s.
      function place(s, fr) {
        let v = 0;
        curves.forEach((c, ci) => {
          const n = c.base.length, r = c.r / 10, dp = fr ? fr.disp[ci] : c.disp;
          for (let k = 0; k < n; k++) pcur[k] = [(c.base[k][0] + s * dp[k][0]) / 10, (c.base[k][1] + s * dp[k][1]) / 10, (c.base[k][2] + s * dp[k][2]) / 10];
          for (let k = 0; k < n; k++) {
            const p0 = pcur[Math.max(0, k - 1)], p1 = pcur[Math.min(n - 1, k + 1)];
            tan.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
            // (an end in line with another tube's end: square to their mean direction --
            // the same plane, and the same ring, as that tube's end there)
            const m = k === 0 ? miter[ci][0] : k === n - 1 ? miter[ci][1] : null;
            if (m) {
              const on = curves[m.oi].base.length, q0 = at(m.oi, m.ok, s, fr), q1 = at(m.oi, m.ok === 0 ? 1 : on - 2, s, fr);
              // (the other tube's direction away from the joint, turned to run the same way as this one)
              tmp.set(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]).normalize();
              if (k === 0) tmp.negate();
              // (each tube keeps its own direction -- flipped, its ring would twist against the
              // one before it; the 2 end rings lie on the same circle either way)
              tan.add(tmp).normalize();
            }
            // (Each ring turned as little as possible from the one before --
            // its normal carried along the tube: a fixed reference axis, swapped
            // where the tube runs near it, turns a ring by 90 degrees at once
            // and twists the tube there, a notch.)
            const carried = k > 0 ? nrm.clone().addScaledVector(tan, -nrm.dot(tan)) : null;
            if (carried && carried.lengthSq() > 1e-6) nrm.copy(carried).normalize();
            else {
              ref.set(0, 0, 1);
              if (Math.abs(tan.z) > 0.9) ref.set(1, 0, 0);
              nrm.crossVectors(ref, tan).normalize();
            }
            bin.crossVectors(tan, nrm);
            const cx = pcur[k][0], cy = pcur[k][1], cz = pcur[k][2];
            for (let j = 0; j < RAD; j++) {
              const ang = (j / RAD) * Math.PI * 2, ca = Math.cos(ang) * r, sa = Math.sin(ang) * r;
              posAttr.setXYZ(v++, cx + nrm.x * ca + bin.x * sa, cy + nrm.y * ca + bin.y * sa, cz + nrm.z * ca + bin.z * sa);
            }
          }
        });
        markMeshes.forEach((mm, i) => {
          const m = mm.userData;
          let d = m.disp;
          if (fr && fr.u && m.node != null) {
            const at = (n) => [fr.u[3 * n], fr.u[3 * n + 1], fr.u[3 * n + 2]];
            d = m.n2 != null ? at(m.node).map((x, c) => (x + at(m.n2)[c]) / 2) : at(m.node);
          }
          mm.visible = !fr || i < fr.marks;
          mm.position.set((m.base[0] + s * d[0]) / 10, (m.base[1] + s * d[1]) / 10, (m.base[2] + s * d[2]) / 10);
        });
        triGussets.forEach((gm) => {
          const { base, who, at } = gm.userData, pa = gm.geometry.attributes.position;
          const ds = at.map((a) => (a ? (fr ? fr.disp[a[0]] : curves[a[0]].disp)[a[1]] : [0, 0, 0]));
          for (let i = 0; i < who.length; i++) { const d = ds[who[i]]; pa.setXYZ(i, base[i * 3] + (s * d[0]) / 10, base[i * 3 + 1] + (s * d[1]) / 10, base[i * 3 + 2] + (s * d[2]) / 10); }
          pa.needsUpdate = true;
          gm.geometry.computeVertexNormals();
        });
        gussetMeshes.forEach((gm) => {
          const { at, base, who } = gm.userData;
          const dispAt = (a) => (fr ? fr.disp[a[0]] : curves[a[0]].disp)[a[1]];
          if (base && who) {
            const pa = gm.geometry.attributes.position;
            for (let i = 0; i < who.length; i++) { const d = who[i] ? dispAt(who[i]) : [0, 0, 0]; pa.setXYZ(i, base[i * 3] + (s * d[0]) / 10, base[i * 3 + 1] + (s * d[1]) / 10, base[i * 3 + 2] + (s * d[2]) / 10); }
            pa.needsUpdate = true;
            gm.geometry.computeVertexNormals();
            return;
          }
          if (!at) return;
          const d = dispAt(at);
          gm.position.set((s * d[0]) / 10, (s * d[1]) / 10, (s * d[2]) / 10);
        });
        posAttr.needsUpdate = true;
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
        if (stampMesh) {
          const ud = stampMesh.userData;
          const c = ud.center.clone().addScaledVector(ud.dir, ((fr ? fr.s : st.move) * s) / 10);
          stampMesh.matrix.copy(ud.basis).setPosition(c);
          arrow.position.copy(c).addScaledVector(ud.dir, -32);
        }
      }
      const scale = spec.scale || 1;
      const frames = spec.frames && spec.frames.length ? spec.frames : null;
      let update = null;
      if (frames) {
        // The recorded steps, as the shared animation (stressAnim) says: on
        // the timeline both views share (stressTimeline), at the same force.
        const view = spec.main ? "main" : "compare";
        let lastK = null;
        update = () => {
          const tl = stressTimeline && stressTimeline[0] && stressTimeline[0][view] ? stressTimeline : null;
          const n = tl ? tl.length : frames.length;
          const k = Math.round(stressAnim.t * (n - 1));
          const key = k + ":" + stressTimelineV;
          if (key === lastK) return;
          lastK = key;
          const ref = tl ? tl[k][view] : { a: Math.min(k, frames.length - 1), b: Math.min(k, frames.length - 1), f: 0, past: false };
          const fr = blendFrames(frames, ref);
          colorize(fr);
          place(scale, fr);
          const F = stepForce(stressViews[view], fr, !!ref.past);
          if (spec.main) stressAnim.notify(k, n, Object.assign({}, fr, { R: F }));
          if (stressStepHook) stressStepHook(view, fr, !!ref.past, F, !!ref.held, Object.assign({ k }, stressSeries()));
        };
        update();
      } else {
        // (no recorded steps -- a test being set up: still in its tubing colors)
        colorize(null);
        place(scale);
        if (stressStepHook) stressStepHook(spec.main ? "main" : "compare", null, false);
      }
      return { group, update, pick };
  }
  // The load test's animation, shared by both views: how far along the
  // recorded steps (t, 0 to 1), playing or not, how fast. Plays through in
  // about 4 s at speed 1, holds the end a moment, then starts over.
  // app.js told of the step each view shows (view "main" or "compare", the
  // step's frame -- its push s, mm --, whether it's past the most it held,
  // and the force pushing, N), to write its numbers on it -- frame null: none shown.
  let stressStepHook = null;
  // The two views' steps, side by side at the same force. Each view's
  // recorded steps (frames) and the most it held (peak, N: its own steps'
  // most if not given). The timeline: a step for each force either view
  // reaches on the way up, to the stronger one's most -- each view drawn
  // there, between its own 2 steps -- then the steps after each one's most
  // (giving way), the weaker one's from where the force passes its most.
  // Each step: { main, compare }: { a, b, f (its 2 frames and how far
  // between), past (past its most) }. One view: its own steps.
  const stressViews = { main: null, compare: null };
  let stressTimeline = null, stressTimelineV = 0;
  function stressPeakIndex(v) {
    const fr = v.frames;
    let kMax = 0;
    fr.forEach((f, i) => { if (Math.abs(f.R) > Math.abs(fr[kMax].R)) kMax = i; });
    // (the solver's peak: a last step that didn't converge can read a touch over it)
    if (v.peak > 0) { const k = fr.findIndex((f) => Math.abs(f.R) >= v.peak * (1 - 1e-6)); if (k >= 0) return k; }
    return kMax;
  }
  function buildStressTimeline() {
    stressTimelineV++;
    const vs = ["main", "compare"].filter((n) => stressViews[n]);
    stressTimeline = null;
    if (!vs.length) return;
    const info = {};
    vs.forEach((n) => {
      const fr = stressViews[n].frames, kp = stressPeakIndex(stressViews[n]);
      const lev = [];
      let m = 0;
      for (let k = 0; k <= kp; k++) { m = Math.max(m, Math.abs(fr[k].R)); lev.push(m); }
      info[n] = { kp, lev, peak: lev[kp], n: fr.length, post: fr.length - 1 - kp };
    });
    if (vs.length === 1) {
      const v = vs[0];
      let m = 0;
      stressTimeline = stressViews[v].frames.map((fr, k) => { m = Math.max(m, Math.abs(fr.R)); return { F: m, [v]: { a: k, b: k, f: 0, past: k >= info[v].kp } }; });
      return;
    }
    const top = Math.max(info.main.peak, info.compare.peak);
    const L = [];
    vs.flatMap((v) => info[v].lev).sort((a, b) => a - b).forEach((x) => { if (!L.length || x - L[L.length - 1] > top * 1e-4) L.push(x); });
    vs.forEach((v) => { const i = info[v]; i.over = L.filter((x) => x > i.peak * (1 + 1e-4)).length; });
    const T = Math.max(0, ...vs.map((v) => info[v].post - info[v].over));
    // (past its most: its own steps after it, one a step -- as fast as it
    // gave way, not spread over the steps the other one still climbs --
    // then held at its last: the fold isn't followed further)
    const postRef = (v, q) => {
      const i = info[v], k = i.kp + Math.min(q + 1, i.post);
      // (held: past its last step -- it's gone in at least that far)
      return { a: k, b: k, f: 0, past: true, held: q + 1 > i.post };
    };
    const riseRef = (v, x) => {
      const i = info[v];
      let b = i.lev.findIndex((y) => y >= x * (1 - 1e-6));
      if (b < 0) b = i.kp;
      const a = Math.max(0, b - 1), da = i.lev[b] - i.lev[a];
      const f = b === a ? 0 : da > 0 ? Math.max(0, Math.min(1, (x - i.lev[a]) / da)) : 1;
      return { a, b, f, past: b === i.kp && f >= 1 - 1e-9 };
    };
    stressTimeline = [];
    const done = { main: 0, compare: 0 };
    L.forEach((x) => {
      const st = { F: x };
      vs.forEach((v) => { st[v] = x > info[v].peak * (1 + 1e-4) ? postRef(v, done[v]++) : riseRef(v, x); });
      stressTimeline.push(st);
    });
    for (let j = 0; j < T; j++) {
      const st = { F: top };
      vs.forEach((v) => { st[v] = postRef(v, done[v]++); });
      stressTimeline.push(st);
    }
  }
  // Each view's force and push at every step of the timeline (its graph):
  // { main: [{ F, s, past }], compare: [...], FMax, sMax } -- the scales shared,
  // so the 2 graphs read alike.
  let seriesCache = null;
  function stressSeries() {
    if (seriesCache && seriesCache.v === stressTimelineV) return seriesCache.out;
    const out = { FMax: 0, sMax: 0 };
    ["main", "compare"].forEach((view) => {
      const sv = stressViews[view];
      if (!sv) return;
      const tl = stressTimeline && stressTimeline[0] && stressTimeline[0][view] ? stressTimeline : null;
      out[view] = tl ? tl.map((st) => {
        const ref = st[view], A = sv.frames[ref.a], B = sv.frames[ref.b];
        return { F: stepForce(sv, { R: A.R + (B.R - A.R) * ref.f }, !!ref.past), s: A.s + (B.s - A.s) * ref.f, past: !!ref.past };
      }) : sv.frames.map((f) => ({ F: Math.abs(f.R), s: f.s, past: false }));
      out[view].forEach((p) => { out.FMax = Math.max(out.FMax, p.F); out.sMax = Math.max(out.sMax, p.s); });
    });
    seriesCache = { v: stressTimelineV, out };
    return out;
  }
  function setStressView(view, spec) {
    stressViews[view] = spec && spec.frames && spec.frames.length ? { frames: spec.frames, peak: spec.peak || 0 } : null;
    buildStressTimeline();
  }
  // The force on a cage at the step drawn (N), as the solver has it: up to the
  // most it holds, then what it still takes as it folds -- falling off, each
  // cage its own. (Past its most, never over it: a last step that didn't
  // converge can read a touch more.)
  function stepForce(v, fr, past) {
    const R = Math.abs(fr.R);
    return past && v && v.peak > 0 ? Math.min(R, v.peak) : R;
  }
  // A step between 2 recorded ones (ref: a, b, f): its shape, colors and push.
  function blendFrames(frames, ref) {
    const A = frames[ref.a], B = frames[ref.b], f = ref.f;
    if (ref.a === ref.b || f <= 1e-6) return A;
    if (f >= 1 - 1e-6) return B;
    const mix = (x, y) => x + (y - x) * f;
    const u = new Float32Array(A.u.length);
    for (let i = 0; i < u.length; i++) u[i] = mix(A.u[i], B.u[i]);
    const disp = A.disp.map((d, ci) => d.map((p, j) => { const q = B.disp[ci][j]; return [mix(p[0], q[0]), mix(p[1], q[1]), mix(p[2], q[2])]; }));
    // (broken -- 2 -- on one side: the nearer one's, not a color between)
    const util = A.util.map((ut, ci) => Array.from(ut, (x, j) => { const y = B.util[ci][j]; return x >= 1.5 || y >= 1.5 ? (f < 0.5 ? x : y) : mix(x, y); }));
    return { s: mix(A.s, B.s), R: mix(A.R, B.R), marks: f < 0.5 ? A.marks : B.marks, u, disp, util };
  }
  function onStressStep(cb) { stressStepHook = cb; }
  const stressAnim = {
    t: 1, playing: true, speed: 1, last: 0, held: 0, n: 0, listeners: [],
    tick(now) {
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
      this.last = now;
      if (!this.playing || !stressUpdate) return;
      if (this.t >= 1) {
        this.held += dt;
        if (this.held > 1) { this.t = 0; this.held = 0; }
        return;
      }
      this.t = Math.min(1, this.t + (dt * this.speed) / 4);
    },
    notify(k, n, f) {
      this.n = n;
      this.listeners.forEach((cb) => cb({ k, n, s: f.s, R: f.R, playing: this.playing, speed: this.speed }));
    },
  };
  // For app.js's controls.
  function stressControl(cmd, value) {
    const a = stressAnim, n = Math.max(2, a.n);
    if (cmd === "play") { a.playing = true; if (a.t >= 1) { a.t = 0; a.held = 0; } }
    else if (cmd === "pause") a.playing = false;
    else if (cmd === "step") { a.playing = false; a.t = Math.max(0, Math.min(1, (Math.round(a.t * (n - 1)) + value) / (n - 1))); }
    else if (cmd === "seek") { a.playing = false; a.t = Math.max(0, Math.min(1, value)); }
    else if (cmd === "speed") a.speed = value;
    else if (cmd === "listen") { a.listeners = [value]; }
    // (Redraw now, and tell the controls.)
    if (stressUpdate) stressUpdate(performance.now());
    if (compare && compare.update) compare.update(performance.now());
    a.listeners.forEach((cb) => cb({ k: Math.round(a.t * (n - 1)), n: a.n, playing: a.playing, speed: a.speed }));
  }
  // For recording a test's push to a video (app.js): the views' canvases (the
  // kept cage's while it's shown) and where the animation is.
  function stressCanvases() {
    // (compareCut: the share of the kept cage's full view cut off its top -- see renderCompare)
    return { main: renderer ? renderer.domElement : null, compare: compare && compare.w && compare.h ? compare.renderer.domElement : null,
      compareCut: compare && compare.fullH ? (compare.cut || 0) / compare.fullH : 0 };
  }
  // While recording: the views drawn at more pixels (their height at least
  // `height`), so a small view still makes a sharp video; null: as they were.
  let recordRatios = null;
  function stressRecordSize(height) {
    const rs = [renderer].concat(compare ? [compare.renderer] : []);
    if (height) {
      if (!recordRatios) recordRatios = rs.map((r) => [r, r.getPixelRatio()]);
      rs.forEach((r) => {
        const h = r.domElement.clientHeight || 1;
        r.setPixelRatio(Math.min(4, Math.max(r.getPixelRatio(), height / h)));
      });
    } else if (recordRatios) {
      recordRatios.forEach(([r, k]) => r.setPixelRatio(k));
      recordRatios = null;
    }
  }
  function stressState() { return { t: stressAnim.t, playing: stressAnim.playing, n: stressAnim.n, shown: !!stressGroup }; }
  function disposeGroup(g) { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  function showStress(spec) {
    onReady(() => {
      if (stressGroup) {
        scene.remove(stressGroup);
        disposeGroup(stressGroup);
        stressGroup = null;
        stressUpdate = null;
        stressPick = null;
      }
      setStressView("main", spec);
      if (!spec) { if (stressStepHook) stressStepHook("main", null, false); return; } // (app.js redraws the model with applyState)
      Object.keys(meshes).forEach((f) => { meshes[f].visible = false; });
      const built = buildStress(Object.assign({}, spec, { main: true }));
      stressGroup = built.group;
      stressUpdate = built.update;
      stressPick = built.pick;
      scene.add(stressGroup);
    });
  }
  // A picture of the load test shown (showStress), at its last step, for a
  // report: seen from opts.from (a direction, model axes: x to the rear, y
  // to the right, z up), framed on the cage and drawn toward opts.focus (mm:
  // where the load is applied). A JPEG data URL (maxWidth px wide at most),
  // or null. The view is put back as it was.
  function stressSnapshot(opts) {
    if (!ready || !renderer || !stressGroup) return null;
    const src = renderer.domElement;
    if (!src.width || !src.height) return null;
    const saved = { theta, phi, roll, radius, target: target.clone() };
    // (Drawn bigger than the view -- 1400 x 1000 -- for a sharp picture.)
    const size = renderer.getSize(new THREE.Vector2()), aspect0 = camera.aspect;
    renderer.setSize(1400, 1000, false);
    camera.aspect = 1.4;
    camera.updateProjectionMatrix();
    stressAnim.playing = false;
    stressAnim.t = 1;
    if (stressUpdate) stressUpdate(performance.now());
    const v = new THREE.Vector3(...(opts.from || [1, -1, 1])).normalize();
    theta = Math.atan2(v.y, v.x);
    phi = Math.acos(Math.max(-1, Math.min(1, v.z)));
    roll = 0;
    stressGroup.updateMatrixWorld(true);
    const sphere = new THREE.Sphere();
    new THREE.Box3().setFromObject(stressGroup).getBoundingSphere(sphere);
    const focus = opts.focus ? new THREE.Vector3(...opts.focus).multiplyScalar(0.1) : sphere.center;
    target.copy(sphere.center).lerp(focus, 0.45);
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    radius = (sphere.radius / Math.sin(Math.min(vFov, hFov) / 2)) * (opts.zoom || 0.95);
    updateCamera();
    renderer.render(scene, camera);
    // Cropped to the cage (the background trimmed, a small margin kept), as snapshot().
    const full = document.createElement("canvas");
    full.width = src.width; full.height = src.height;
    const fctx = full.getContext("2d");
    fctx.drawImage(src, 0, 0);
    let crop = { x: 0, y: 0, w: full.width, h: full.height };
    try {
      const px = fctx.getImageData(0, 0, full.width, full.height).data;
      const bg = [px[0], px[1], px[2]];
      let minX = full.width, minY = full.height, maxX = -1, maxY = -1;
      for (let y = 0; y < full.height; y += 2) for (let x = 0; x < full.width; x += 2) {
        const i = (y * full.width + x) * 4;
        if (Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) > 30) {
          if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
      if (maxX >= minX && maxY >= minY) {
        // (a margin of 1.5%: just clear of the tubes)
        const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.015);
        const x0 = Math.max(0, minX - pad), y0 = Math.max(0, minY - pad);
        crop = { x: x0, y: y0, w: Math.min(full.width, maxX + pad + 2) - x0, h: Math.min(full.height, maxY + pad + 2) - y0 };
      }
    } catch (e) { /* the whole frame */ }
    const scale = Math.min(1, (opts.maxWidth || 900) / crop.w);
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(crop.w * scale));
    out.height = Math.max(1, Math.round(crop.h * scale));
    out.getContext("2d").drawImage(full, crop.x, crop.y, crop.w, crop.h, 0, 0, out.width, out.height);
    renderer.setSize(size.x, size.y, false);
    camera.aspect = aspect0;
    camera.updateProjectionMatrix();
    theta = saved.theta; phi = saved.phi; roll = saved.roll; radius = saved.radius;
    target.copy(saved.target);
    updateCamera();
    renderer.render(scene, camera);
    return out.toDataURL("image/jpeg", 0.85);
  }
  // A second view of a load test -- the cage kept for comparison -- in its
  // own canvas (container), seen through the main view's camera: it turns,
  // zooms and animates with the main model. spec null: gone.
  let compare = null; // { container, renderer, scene, camera, group, update }
  function showCompare(container, spec) {
    onReady(() => {
      if (compare && (!spec || compare.container !== container)) {
        if (compare.group) { compare.scene.remove(compare.group); disposeGroup(compare.group); }
        compare.renderer.dispose();
        if (compare.renderer.domElement.parentNode) compare.renderer.domElement.parentNode.removeChild(compare.renderer.domElement);
        compare = null;
      }
      setStressView("compare", spec && container ? spec : null);
      if (!spec || !container) { if (stressStepHook) stressStepHook("compare", null, false); return; }
      if (!compare) {
        const sc = new THREE.Scene();
        sc.background = scene.background.clone();
        sc.add(new THREE.AmbientLight(0xffffff, 0.95));
        const dl = new THREE.DirectionalLight(0xffffff, 0.5);
        dl.position.set(1, 1, 1);
        sc.add(dl);
        const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
        container.appendChild(r.domElement);
        if (attachOrbit) attachOrbit(r.domElement, { camera: () => { syncCompareCamera(r.domElement.clientWidth || 1, r.domElement.clientHeight || 1); return compare.camera; }, at: (rc) => (compare && compare.pick ? compare.pick(rc) : null) });
        compare = { container, renderer: r, scene: sc, camera: new THREE.PerspectiveCamera(45, 1, 0.1, 100000), group: null, update: null, w: 0, h: 0 };
      }
      if (compare.group) { compare.scene.remove(compare.group); disposeGroup(compare.group); }
      const built = buildStress(spec);
      compare.group = built.group;
      compare.update = built.update;
      compare.pick = built.pick;
      compare.scene.add(compare.group);
    });
  }
  // The kept cage's view through the main view's camera (w x h: its size).
  function syncCompareCamera(w, h) {
    compare.camera.position.copy(camera.position);
    compare.camera.quaternion.copy(camera.quaternion);
    compare.camera.up.copy(camera.up);
    compare.camera.fov = camera.fov;
    // The full view's lower part (see renderCompare's cut).
    const cut = compare.cut || 0, full = cut ? h + cut : h;
    compare.camera.aspect = w / full;
    if (cut) compare.camera.setViewOffset(w, full, 0, cut, w, h);
    else compare.camera.clearViewOffset();
    compare.camera.updateProjectionMatrix();
    compare.camera.updateMatrixWorld();
  }
  function renderCompare(now) {
    if (!compare) return;
    // (The main view's proportions: through the same camera, the kept cage
    // then shows at the same size -- a shorter view would show it smaller.)
    // Its text sits above it, not over it as on the main view: the top of
    // the view the main view's badges and text cover is cut off (cut, its
    // share of the full view's fullH), so the cage starts as close below.
    const mw = renderer.domElement.clientWidth, mh = renderer.domElement.clientHeight;
    if (mw && mh) {
      const cw = compare.container.clientWidth;
      const want = Math.round(Math.max(200, Math.min(900, (cw * mh) / mw)));
      const badges = renderer.domElement.parentElement && renderer.domElement.parentElement.querySelector(".cage-viewer-badges");
      const covered = badges ? badges.getBoundingClientRect().bottom - renderer.domElement.getBoundingClientRect().top : 0;
      compare.fullH = want;
      compare.cut = Math.round(Math.max(0, Math.min(mh / 3, covered)) * (want / mh));
      const shown = want - compare.cut;
      if (Math.abs(compare.container.clientHeight - shown) > 2) compare.container.style.height = shown + "px";
    }
    const w = compare.container.clientWidth, h = compare.container.clientHeight;
    if (!w || !h) return;
    if (w !== compare.w || h !== compare.h) { compare.renderer.setSize(w, h); compare.w = w; compare.h = h; }
    syncCompareCamera(w, h);
    if (compare.update) compare.update(now);
    compare.renderer.render(compare.scene, compare.camera);
  }
  window.CageView = { setHaloPillars, getAngle, setGussets, setHoles, setVisible, resize, init, applyState, refreshHover, setMeshTransforms, resetView, setOrbit, onReady, onPartClick, onPartDoubleClick, onPartHover, onSurfaceClick, setDriverMirrored, getMeshAxisBounds, getAllFiles, setGaps, focusShots, setDoorBends, setMainHoopLean, setBackstayAngle, setFrontRollbarAngle, setJunctionOffsets, getModeledBackstayAngle, setBackground, resetBackground, snapshot, viewImage, viewCanvas, compareCanvas, printParts, stressGeometry, showStress, showCompare, stressControl, stressSnapshot, stressCanvases, stressState, stressRecordSize, onStressStep };

  function boot() {
    const container = document.getElementById("cageViewerContainer");
    if (!container) return;
    init(container);
    const resetBtn = document.getElementById("cageViewerReset");
    if (resetBtn) resetBtn.addEventListener("click", resetView);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
