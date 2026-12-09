// Original schematic icons for rollcage configuration options.
// These are simplified illustrative pictograms authored from scratch for
// this app -- NOT extracted or traced from the FIA or NASA source PDFs,
// both of which explicitly prohibit reproduction of their diagrams.
// They exist purely to help a user recognize which configuration they're
// looking at; the checklist text descriptions remain the authoritative
// requirement, not these icons.

(function () {
  "use strict";

  const CTX = 'stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" class="diagram-context"';
  const HI = 'stroke="var(--accent)" stroke-width="4" fill="none" stroke-linecap="round" class="diagram-highlight"';
  const wrap = (inner) =>
    '<svg viewBox="0 0 140 100" xmlns="http://www.w3.org/2000/svg" class="diagram-icon">' + inner + "</svg>";

  // Reusable base hoop context pieces (front 3/4 pictogram: two side hoops + roof)
  const mainHoop = `<path d="M30,90 L30,35 Q30,15 50,15 L90,15 Q110,15 110,35 L110,90" ${CTX}/>`;
  const backstaysCtx = `<path d="M30,35 L15,90" ${CTX}/><path d="M110,35 L125,90" ${CTX}/>`;
  const frontHoop = `<path d="M20,90 L20,45 Q20,20 45,18 L60,15" ${CTX}/>`;
  const lateralRearPillar = `<path d="M110,35 L110,90" ${CTX}/>`;

  const D = {}; // diagram registry, key -> svg string
  window.DIAGRAM_LEGENDS = window.DIAGRAM_LEGENDS || {};

  // 253-1/253-2/253-3/half-rollcage (base structure layout) used to have no
  // static icon here at all -- the persistent live 3D cage viewer
  // (cage_view.js, mounted in index.html) already shows the real, verified
  // model colored per config, which had replaced earlier hand-authored
  // isometric pictograms. Real screenshots of that same live viewer (see
  // wrapImg below, registered right after it's defined) were added back so
  // each option's own card previews its shape before clicking it, rather
  // than requiring a click-and-watch-the-live-model round trip per option.

  D["mrc-4"] = wrap(
    `<ellipse cx="70" cy="18" rx="40" ry="8" ${HI}/>` +
    `<path d="M30,90 L30,35" ${CTX}/><path d="M110,90 L110,35" ${CTX}/>` +
    `<path d="M20,90 L35,40" ${HI}/><path d="M120,90 L105,40" ${HI}/>` +
    backstaysCtx
  );

  // ---- Roof bars (plan view: wide/rear edge on top, narrow/front edge on
  // the bottom -- looking down at the roof from above) ----
  const roofLabels = '<text x="70" y="12" text-anchor="middle" font-size="9" fill="currentColor" opacity="0.65">REAR</text>' +
    '<text x="70" y="68" text-anchor="middle" font-size="9" fill="currentColor" opacity="0.65">FRONT</text>';
  const roofTrap = `<path d="M25,20 L115,20 L95,55 L45,55 Z" ${CTX}/>` + roofLabels;
  D["253-12"] = wrap(roofTrap + `<path d="M25,20 L95,55 M115,20 L45,55" ${HI}/>`);
  // 253-12's 2 fabrication variants, same visual convention as the door
  // bars' 253-9-intersection-1/-2 icons above: the continuous diagonal
  // draws as one unbroken line, the other diagonal (cut into front/rear
  // half bars at the crossing) gets a small gap right at the center to
  // show it's actually 2 pieces. Front-left corner (45,55) to rear-right
  // corner (115,20) is "Roof bar 1"; front-right (95,55) to rear-left
  // (25,20) is "Roof bar 2" -- matching the live 3D model's own verified
  // geometry (see roofBarFileTubeRow() in app.js).
  D["253-12-1"] = wrap(roofTrap + `<path d="M45,55 L115,20" ${HI}/><path d="M95,55 L78,46 M63,39 L25,20" ${HI}/>`);
  D["253-12-2"] = wrap(roofTrap + `<path d="M95,55 L25,20" ${HI}/><path d="M45,55 L63,46 M77,39 L115,20" ${HI}/>`);
  // 253-13 ("no front roof corner support"): apex at front center, one bar
  // to each rear corner -- so neither front corner gets its own individual
  // brace, only this shared front-center point. Verified against the real
  // modeled geometry's own endpoints (253-13 left/right both have their
  // shared-center-Y end at the front and their corner end at the rear) --
  // these two were previously swapped here.
  D["253-13"] = wrap(roofTrap + `<path d="M25,20 L70,55 L115,20" ${HI}/>`);
  // 253-14 is the front-to-back mirror of 253-13: apex at rear center, one
  // bar to each front corner (so it DOES brace both front corners
  // individually, unlike 253-13).
  D["253-14"] = wrap(roofTrap + `<path d="M45,55 L70,20 L95,55" ${HI}/>`);
  D["rb-4"] = wrap(roofTrap + `<path d="M25,20 L95,55" ${HI}/>` + `<path d="M100,22 L112,22 L112,32 Z" ${HI}/><path d="M40,53 L52,53 L40,43 Z" ${HI}/>`);
  // Simpler/older single-bar roof configurations -- captured for
  // identification, not compliant with FIA 253-12/253-14 for new
  // construction. The two "single bar front left/right" options reuse the
  // exact same corner-to-corner diagonal legs as 253-12 (one leg each,
  // not a new shape), matching how the live 3D model reuses "Roof bar
  // 1/2.stl" individually for them.
  D["roof-single-center"] = wrap(roofTrap + `<path d="M70,20 L70,55" ${HI}/>`);
  D["roof-single-front-left"] = wrap(roofTrap + `<path d="M115,20 L45,55" ${HI}/>`);
  D["roof-single-front-right"] = wrap(roofTrap + `<path d="M25,20 L95,55" ${HI}/>`);

  // ---- Backstay diagonals (rear view) ----
  const backstayLabel = '<text x="70" y="10" text-anchor="middle" font-size="9" fill="currentColor" opacity="0.65">BACKSTAY (rear view)</text>';
  const backstaysRear = `<path d="M40,15 L20,90" ${CTX}/><path d="M100,15 L120,90" ${CTX}/>` + backstayLabel;
  D["253-20"] = wrap(backstaysRear + `<path d="M40,15 L120,90" ${HI}/>`);
  D["253-20-right"] = wrap(backstaysRear + `<path d="M100,15 L20,90" ${HI}/>`);
  D["253-21"] = wrap(backstaysRear + `<path d="M40,15 L120,90 M100,15 L20,90" ${HI}/>`);
  // 253-21's 2 fabrication variants, same convention as 253-9/253-12's own
  // continuous-vs-cut icons: the continuous diagonal draws as one unbroken
  // line, the other gets a small gap at the crossing. "Rear diagonal 1"
  // (top-left to bottom-right) is "-1"'s continuous leg; "Rear diagonal 2"
  // (top-right to bottom-left) is "-2"'s.
  D["253-21-1"] = wrap(backstaysRear + `<path d="M40,15 L120,90" ${HI}/><path d="M100,15 L72,41 M48,64 L20,90" ${HI}/>`);
  D["253-21-2"] = wrap(backstaysRear + `<path d="M100,15 L20,90" ${HI}/><path d="M40,15 L68,41 M92,64 L120,90" ${HI}/>`);
  // 253-22 is a V (apex at top center, legs down to both bottom corners) --
  // NOT a single diagonal.
  D["253-22"] = wrap(backstaysRear + `<path d="M20,90 L70,15 L120,90" ${HI}/>`);

  // ---- Main hoop diagonal (front view of main hoop) ----
  const hoopLabel = '<text x="70" y="8" text-anchor="middle" font-size="9" fill="currentColor" opacity="0.65">MAIN ROLLBAR (front view)</text>';
  const hoopFront = `<path d="M30,90 L30,20 Q30,10 45,10 L95,10 Q110,10 110,20 L110,90" ${CTX}/>` + hoopLabel;
  D["253-5"] = wrap(hoopFront + `<path d="M30,90 L70,45 L110,90" ${HI}/><path d="M45,60 L95,60" ${HI}/>`);
  D["253-6"] = wrap(hoopFront + `<path d="M30,90 L70,60 L110,90" ${HI}/><path d="M45,70 L95,70" ${HI}/>`);
  D["253-7"] = wrap(hoopFront + `<path d="M30,90 L110,20 M110,90 L30,20" ${HI}/>`);
  // 253-7's 2 fabrication variants, same convention as 253-9/253-12/253-21's
  // own continuous-vs-cut icons: the continuous diagonal draws as one
  // unbroken line, the other gets a small gap at the crossing. "Main
  // diagonal 1" (bottom-left to top-right) is "-1"'s continuous leg; "Main
  // diagonal 2" (bottom-right to top-left) is "-2"'s.
  D["253-7-1"] = wrap(hoopFront + `<path d="M30,90 L110,20" ${HI}/><path d="M110,90 L82,66 M58,45 L30,20" ${HI}/>`);
  D["253-7-2"] = wrap(hoopFront + `<path d="M110,90 L30,20" ${HI}/><path d="M30,90 L58,66 M82,45 L110,20" ${HI}/>`);
  // Non-253-7 main-hoop-diagonal configurations -- captured for grandfathering
  // review / other disciplines, not compliant with FIA 253-7 new-construction.
  D["diag-left"] = wrap(hoopFront + `<path d="M30,20 L110,90" ${HI}/>`);
  D["diag-right"] = wrap(hoopFront + `<path d="M110,20 L30,90" ${HI}/>`);
  D["diag-horizontal"] = wrap(hoopFront + `<path d="M30,55 L110,55" ${HI}/>`);
  D["diag-lower-half"] = wrap(hoopFront + `<path d="M30,55 L70,90 M110,55 L70,90" ${HI}/>`);
  D["diag-v-center"] = wrap(hoopFront + `<path d="M30,90 L70,20 L110,90" ${HI}/>`);

  // ---- Rear lower X (253-19, rear view of the lower rear structure) ----
  const rearLowerLabel = '<text x="70" y="14" text-anchor="middle" font-size="9" fill="currentColor" opacity="0.65">REAR LOWER X (rear view)</text>';
  const rearLowerCtx = `<rect x="25" y="20" width="90" height="60" rx="4" ${CTX}/>` + rearLowerLabel;
  // Same continuous-vs-cut convention as 253-7/253-9/253-12/253-21: the
  // continuous diagonal draws unbroken, the other gets a small gap at the
  // crossing. "253-19 left" (top-left to bottom-right) is "-1"'s continuous
  // leg; "253-19 right" (top-right to bottom-left) is "-2"'s.
  D["253-19-1"] = wrap(rearLowerCtx + `<path d="M25,20 L115,80" ${HI}/><path d="M115,20 L84,41 M57,59 L25,80" ${HI}/>`);
  D["253-19-2"] = wrap(rearLowerCtx + `<path d="M115,20 L25,80" ${HI}/><path d="M25,20 L57,41 M84,59 L115,80" ${HI}/>`);

  // ---- Door bars (side view of door opening) ----
  const doorOpening = `<rect x="25" y="15" width="90" height="70" rx="6" ${CTX}/>`;
  // 253-9's two fabrication variants get visually distinct icons: the
  // intersection design is a full corner-to-corner X, but the continuous
  // bar's crossing partner has a small gap right at the center -- showing
  // that it's actually 2 half-bars, not one piece, unlike the fully
  // unbroken continuous bar it's crossing. The bent design is 2 curved bars
  // (bent along their own length, not straight) -- like 2 half-moons facing
  // each other, meeting at a single point at center: one arcing between the
  // two top corners dipping down to the meeting point, the other arcing
  // between the two bottom corners rising up to that same point.
  D["253-9-intersection"] = wrap(doorOpening + `<path d="M30,20 L110,80" ${HI}/><path d="M30,80 L62,54 M78,46 L110,20" ${HI}/>`);
  // Same X, continuous/half-bar roles swapped -- which physical tube is
  // fabricated as the continuous one isn't fixed by the rule, so both are
  // offered as separate design picks (see DOOR_BAR_DESIGN_OPTIONS).
  D["253-9-intersection-2"] = wrap(doorOpening + `<path d="M30,80 L110,20" ${HI}/><path d="M30,20 L62,46 M78,54 L110,80" ${HI}/>`);
  // (The 2 bend bars come close at mid-door but never cross.)
  D["253-9"] = wrap(doorOpening + `<path d="M30,25 Q70,67 110,25" ${HI}/><path d="M30,75 Q70,33 110,75" ${HI}/>`);
  // 253-9's 2 bend bars, by bends per bar: 1 bend (a V each, the bars
  // coming closest at mid-door) or 2 bends (a flat stretch between the 2
  // bends, the bars running parallel there) -- never crossing.
  D["253-9-bent-1"] = wrap(doorOpening +
    `<path d="M27,28 L62,44 Q70,48 78,44 L113,28" ${HI}/><path d="M27,72 L62,56 Q70,52 78,56 L113,72" ${HI}/>`);
  D["253-9-bent-2"] = wrap(doorOpening +
    `<path d="M27,28 L46,42 Q50,45 55,45 L85,45 Q90,45 94,42 L113,28" ${HI}/><path d="M27,72 L46,58 Q50,55 55,55 L85,55 Q90,55 94,58 L113,72" ${HI}/>`);
  D["253-10"] = wrap(doorOpening + `<path d="M30,35 L70,55 L110,35 Z" ${HI}/>`);
  // 253-11 (double bars) is the single diagonal bar plus the sill bar
  // (the horizontal bottom line) -- 2 bars total, not 2 parallel diagonals.
  D["253-11"] = wrap(doorOpening + `<path d="M25,70 L115,70" ${HI}/><path d="M30,25 L115,70" ${HI}/>`);
  // NASCAR: parallel top/bottom rails (253-10's top rail + the sill bar)
  // with 2 vertical bars between them, matching the real part count.
  D["stock-car"] = wrap(doorOpening + `<path d="M30,30 L110,30 M30,70 L110,70" ${HI}/><path d="M57,30 L57,70 M83,30 L83,70" ${HI}/>`);
  // 253-8: one horizontal bar across the door opening.
  D["253-8"] = wrap(doorOpening + `<path d="M25,45 L115,45" ${HI}/>`);
  // A single bar, captured for identification -- top-left to bottom-right.
  D["single-bar"] = wrap(doorOpening + `<path d="M30,20 L110,80" ${HI}/>`);
  // Sill bar sub-toggle icon -- same door-opening context, just the
  // horizontal bottom bar (253-11's own sill line, minus its diagonal).
  D["sill-bar-toggle"] = wrap(doorOpening + `<path d="M25,70 L115,70" ${HI}/>`);

  // ---- Rear lateral reinforcement (253-17) -- side view, same door
  // opening context as the door bar diagrams above. The rear end attaches
  // low, near the backstay; the front end (what actually varies between
  // options) reaches either the upper door bar point, the lower one, or
  // both.
  D["253-17-upper"] = wrap(doorOpening + `<path d="M110,78 L30,20" ${HI}/>`);
  D["253-17-lower"] = wrap(doorOpening + `<path d="M110,78 L30,72" ${HI}/>`);
  D["253-17-both"] = wrap(doorOpening + `<path d="M110,78 L30,20 M110,78 L30,72" ${HI}/>`);
  D["253-17-none"] = wrap(doorOpening);

  // A user-supplied reference photo, sized the same way as the hand-drawn
  // SVGs above (see the ".element-diagram img"/".choice-diagram img" rules
  // in style.css).
  // Bumped by tools/choice-images.mjs each time it redraws the pictures, so
  // browsers fetch the new ones instead of their cached copies.
  const IMG_V = 20;
  const wrapImg = (src) => `<img src="images/${src}?v=${IMG_V}" alt="" class="diagram-icon diagram-icon-photo">`;

  // ---- Base structure layout (253-1/253-2/253-3/half rollcage) -- real
  // screenshots of this same live 3D viewer, one per option, cropped/
  // resized to a consistent size so the option grid reads as a matched set.
  D["253-1"] = wrapImg("base_structure_253-1.png");
  D["253-2"] = wrapImg("base_structure_253-2.png");
  D["253-3"] = wrapImg("base_structure_253-3.png");
  D["half-rollcage"] = wrapImg("base_structure_half_rollcage.png");
  D["halo"] = wrapImg("base_structure_halo.png");
  D["wrc27"] = wrapImg("base_structure_wrc27.png");
  // The 4 roof corner gussets on a 253-3 (as ghost bars), drawn from the 3D
  // model by tools/roof-corner-gussets-image.mjs.
  D["roof-corner-gussets"] = wrapImg("roof_corner_gussets.png");
  // ---- 253-15 and the optional bars: snapshots of the 3D model, one per
  // choice (a 253-3 base as ghost bars, the choice's bars in their 3D
  // color), drawn by tools/choice-images.mjs ----
  ["continuous", "two_bars", "mixed_left_two", "mixed_right_two", "none"].forEach((o) => { D["253-15-" + o] = wrapImg("253-15_" + o + ".png"); });
  ["253-26-27", "253-28-66", "none"].forEach((o) => { D["harness_bar-" + o] = wrapImg("harness_bar_" + o + ".png"); });
  ["upper", "lower", "both", "none"].forEach((o) => { D["253-17-3d-" + o] = wrapImg("253-17_" + o + ".png"); });
  ["left", "right", "both", "none"].forEach((o) => {
    D["253-31-temple-" + o] = wrapImg("253-31-temple_" + o + ".png");
    D["253-31-windshield-" + o] = wrapImg("253-31-windshield_" + o + ".png");
  });
  // The dash bar card: OEM / 253-29 dash bar and/or the transverse X (rules-data.js DASH_BAR_OPTIONS).
  ["no", "yes", "none", "transverse-1", "transverse-2", "oem-transverse-1", "oem-transverse-2", "253-29-transverse-1", "253-29-transverse-2"]
    .forEach((o) => { D["dash-" + o] = wrapImg("dash_" + o + ".png"); });
  // 253-31 built as a tube, a taco gusset (bent sheet metal) or a single plate.
  ["tube", "taco", "single_plate"].forEach((o) => {
    D["253-31-temple-form-" + o] = wrapImg("253-31-temple-form_" + o + ".png");
    D["253-31-windshield-form-" + o] = wrapImg("253-31-windshield-form_" + o + ".png");
  });
  // The structural designs (main rollbar and backstay diagonals, roof bars,
  // 253-19, door bars per side, with/without a sill bar): an X's half bars
  // drawn stopping short at its continuous tube.
  const pics = (prefix, file, ids) => ids.forEach((id) => { D[prefix + id] = wrapImg(file + id + ".png"); });
  pics("main-diag-3d-", "main-diag_", ["253-7-1", "253-7-2", "diag-left", "diag-right", "diag-horizontal", "diag-lower-half", "diag-v-center", "none"]);
  pics("backstay-diag-3d-", "backstay-diag_", ["253-20", "253-20-right", "253-21-1", "253-21-2", "253-22", "none"]);
  pics("roof-3d-", "roof_", ["253-12-1", "253-12-2", "253-13", "253-14", "single-center", "single-front-left", "single-front-right", "none"]);
  pics("253-19-3d-", "253-19_", ["253-19-1", "253-19-2", "none"]);
  ["left", "right"].forEach((side) => pics("door-" + side + "-", "door-" + side + "_", [
    "253-9-intersection-1", "253-9-intersection-2", "253-9-bent", "253-9-bent-2", "253-10",
    "253-9-intersection-1-sill", "253-9-intersection-2-sill", "253-9-bent-sill", "253-9-bent-2-sill", "253-10-sill",
    "253-8", "253-8-sill", "253-11", "nascar", "single-bar", "none",
  ]));
  ["253-18", "253-25", "253-29", "253-30"].forEach((n) => { D[n + "-3d"] = wrapImg(n + "_yes.png"); D[n + "-3d-none"] = wrapImg(n + "_no.png"); });

  // ---- A-pillar reinforcement (253-15) ----
  D["253-15"] = wrapImg("253-15.jpg");
  // 253-33: the 3D model, each option (tools/choice-images.mjs).
  ["left", "right", "both", "none"].forEach((o) => { D["253-33-" + o] = wrapImg("253-33_" + o + ".png"); });

  // ---- Sill bar ----
  D["sillbar"] = wrap(
    `<path d="M25,25 L25,80 M115,25 L115,80" ${CTX}/>` +
    `<path d="M20,80 L120,80" ${HI}/>`
  );

  // ---- Windshield-bar gusset (grandfathered conditional item) ----
  D["gusset"] = wrap(
    `<path d="M30,85 L30,20 L110,20 L110,85" ${CTX}/>` +
    `<path d="M45,20 L45,35 L60,20 Z" ${HI}/><path d="M95,20 L95,35 L80,20 Z" ${HI}/>`
  );

  // ---- Gusset dimensions (D/E/R/H callouts, Part 3) -- user-supplied
  // original artwork (their own redrawing, not sourced from the FIA PDF).
  D["gusset-dims"] = wrapImg("gusset_dimensions.png");

  // ---- 253-9's 2 bend bars: Zone A (bends >= 300mm from the front
  // lateral, >= 200mm from the main rollbar; bars at most D apart), and the
  // one-piece gusset's Lb/Lb'/La/Lc/W -- user-supplied drawings, shown
  // wider than the usual icon (.diagram-wide).
  const wide = (src) => '<div class="diagram-wide">' + wrapImg(src) + "</div>";
  D["253-9-bend-positions"] = wide("253-9_bend_positions.png");
  D["253-9-bend-gusset-1"] = wide("253-9_bend_gusset_1_bend.png");
  D["253-9-bend-gusset-2"] = wide("253-9_bend_gusset_2_bends.png");
  // (the outward bend at the bends, seen from above -- drawn for the app)
  D["253-9-outward-angle"] = wide("253-9_outward_angle.png");

  // ---- 253-15 in one piece passing beside the upper door bar (they don't
  // intersect): the 2 tubes cross (about square to each other) S apart, in
  // 2 planes, and the sheet-metal gusset is a box joining them -- its face
  // on the door bar La long, the one on 253-15 Lb long. Original schematic:
  // 253-15 behind, the door bar in front, the box between them.
  {
    const P = (x, y) => ({ x, y });
    const add = (a, b, k = 1) => P(a.x + b.x * k, a.y + b.y * k);
    const unit = (x, y) => { const l = Math.hypot(x, y); return P(x / l, y / l); };
    const f = (a) => a.x.toFixed(1) + "," + a.y.toFixed(1);
    const d1 = unit(1, -0.42), d2 = unit(0.45, 1); // door bar, 253-15 (on screen)
    const C1 = P(165, 132), depth = P(-38, -44), C2 = add(C1, depth); // their crossing, 253-15's S behind
    const tube = (c, d, len) => `<line x1="${add(c, d, -len).x}" y1="${add(c, d, -len).y}" x2="${add(c, d, len).x}" y2="${add(c, d, len).y}" stroke="currentColor" stroke-opacity="0.45" stroke-width="18" stroke-linecap="round"/>`;
    const dim = (a, b) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#e53935" stroke-width="1.6" marker-start="url(#a15)" marker-end="url(#a15)"/>`;
    const guide = (a, b) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#e53935" stroke-width="1" stroke-dasharray="3 2"/>`;
    const txt = (a, t) => `<text x="${a.x}" y="${a.y}" fill="#e53935" font-size="14" font-weight="700" font-family="sans-serif" text-anchor="middle">${t}</text>`;
    const la = 34, lb = 28, w = 8;
    // The box: its face on the door bar (La along it), its face on 253-15
    // (Lb along it), and the 4 sides between them.
    const near = [[la, w], [la, -w], [-la, -w], [-la, w]].map(([a, b]) => add(add(C1, d1, a), d2, b));
    const far = [[w, lb], [w, -lb], [-w, -lb], [-w, lb]].map(([a, b]) => add(add(C2, d1, a), d2, b));
    const face = (pts, op) => `<polygon points="${pts.map(f).join(" ")}" fill="var(--accent)" fill-opacity="${op}" stroke="var(--accent)" stroke-width="1.5" stroke-linejoin="round"/>`;
    const sides = [0, 1, 2, 3].map((k) => face([near[k], near[(k + 1) % 4], far[(k + 1) % 4], far[k]], 0.35)).join("");
    // Dimension lines, off to the side of each face.
    const n1 = unit(0.42, 1), n2 = unit(-1, 0.45);
    const laA = add(add(C1, d1, -la), n1, 26), laB = add(add(C1, d1, la), n1, 26);
    const lbA = add(add(C2, d2, -lb), n2, 30), lbB = add(add(C2, d2, lb), n2, 30);
    const sA = add(C1, d1, 90), sB = add(sA, depth);
    D["253-15-side-gusset"] = '<div class="diagram-wide"><svg viewBox="0 -12 320 230" xmlns="http://www.w3.org/2000/svg" class="diagram-icon">' +
      '<defs><marker id="a15" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#e53935"/></marker></defs>' +
      tube(C2, d2, 100) + sides + face(far, 0.5) + tube(C1, d1, 135) + face(near, 0.55) +
      guide(add(C1, d1, -la), laA) + guide(add(C1, d1, la), laB) + dim(laA, laB) + txt(add(add(C1, n1, 46), d1, 0), "La") +
      guide(add(C2, d2, -lb), lbA) + guide(add(C2, d2, lb), lbB) + dim(lbA, lbB) + txt(add(C2, n2, 46), "Lb") +
      guide(C2, add(C2, d1, 90)) + dim(sA, sB) + txt(add(add(sA, depth, 0.5), P(14, 6)), "S") +
      `<text x="${add(C1, d1, 135).x - 66}" y="${add(C1, d1, 135).y + 42}" fill="currentColor" font-size="11" font-family="sans-serif">door bar (D1)</text>` +
      `<text x="${add(C2, d2, -100).x + 14}" y="${add(C2, d2, -100).y + 10}" fill="currentColor" font-size="11" font-family="sans-serif">253-15 (D2)</text>` +
      "</svg></div>";
  }

  // ---- Main hoop leaning angle (+/-10 degrees from vertical) ----
  D["lean-angle"] = wrapImg("main_hoop_angle.jpg");

  // ---- Main hoop tube axis within one single (flat) plane ----
  D["single-plane"] = wrapImg("main_hoop_single_plane.png");

  // ---- Main hoop bend count (1 max) ----
  D["main-hoop-bend"] = wrapImg("main_hoop_bend.jpg");

  // ---- Front rollbar angle (-10/0 degree cone on both front pillars) ----
  // (In blue on the near leg: the optional upper part's angle, from the vertical.)
  D["front-rollbar-angle"] = wrapImg("front_rollbar_angle_upper.png");

  // ---- 253-15 junction distances: along the bend to the windshield
  // transverse at the top, up from the foot plate at the bottom (user-
  // supplied illustration) ----
  D["253-15-junctions"] = wrapImg("253-15_junction_distances.png");

  // ---- Front mounting feet forward of foremost rollbar (foot-plate +
  // reference-line marker on both front feet) ----
  D["front-feet-forward"] = wrapImg("front_feet_forward.png");

  // ---- Backstay angle (>30 degrees from vertical) ----
  D["backstay-angle"] = wrapImg("backstay_angle.jpg");

  // ---- Bend radius / stretch compliance (cold-bend, 90% stretch, 3x radius) ----
  // Cheat-sheet table worked out for the same diameter presets offered
  // everywhere else tubing is picked (app.js DIAMETER_PRESETS) -- min
  // radius = 3x diameter, max stretch = 90% of diameter.
  const BEND_RADIUS_CHEAT_SHEET_ROWS = [
    ["1.5\"", "4.5\"", "1.35\""],
    ["1.75\"", "5.25\"", "1.575\""],
    ["2\"", "6\"", "1.8\""],
    ["38mm", "114mm", "34.2mm"],
    ["40mm", "120mm", "36mm"],
    ["45mm", "135mm", "40.5mm"],
    ["50mm", "150mm", "45mm"],
  ];
  D["bend-radius"] =
    wrapImg("bend_radius_compliance.png") +
    '<table class="diagram-cheat-sheet"><thead><tr><th>Tube OD</th><th>Min radius (3x)</th><th>Max stretch (90%)</th></tr></thead><tbody>' +
    BEND_RADIUS_CHEAT_SHEET_ROWS.map((r) => "<tr><td>" + r.join("</td><td>") + "</td></tr>").join("") +
    "</tbody></table>";

  // ---- Cage contained between front and rear suspension mounting points ----
  D["suspension-containment"] = wrapImg("suspension_containment.png");

  // ---- Installation constraints: A/B/C/H/E (253-49) and R1/R2 windshield
  // projection (253-48) -- 2 separate images (split from one combined
  // reference photo) laid out side by side via CSS when there's room,
  // stacked otherwise (see .diagram-pair in style.css).
  D["installation-constraints"] =
    '<div class="diagram-pair">' +
    '<div>' + wrapImg("installation_constraints_253-48.png") + "</div>" +
    '<div>' + wrapImg("installation_constraints_253-49.png") + "</div>" +
    "</div>";

  // ---- 253-15 windscreen pillar reinforcement dimension A ----
  D["253-15-dimension-a"] = wrapImg("253-15_dimension_a.png");

  // ---- 253-15 straightness (in side view) and bend angle (< 20 degrees) --
  // one per column, shown small in that column's own table header (see
  // renderTableElement's col.diagram handling) rather than as one big
  // block above the whole table.
  D["253-15-straight"] = wrapImg("253-15_straight_side_view.png");
  D["253-15-bend-angle-only"] = wrapImg("253-15_bend_angle.png");

  // ---- Belt anchor distances and angles (Part 5) ----
  D["253-61c"] = wrapImg("253-61c.png");
  D["253-61d"] = wrapImg("253-61d.png");
  D["belt-six-point-spacing-angle"] = wrapImg("belt_six_point_spacing_angle.png");
  D["lap-belt-angle"] = wrapImg("lap_belt_angle.png");

  window.DIAGRAMS = D;
})();
