// Regenerates app/templates.js (the Rollcage library's built-in design
// templates) from the rollcage exports in ../design-samples. Every answer's
// photo is stripped, the logbook date cleared and no sanctioning body set.
// A template based on a vendor's kit can list rollcage pictures (served from
// images/templates/<id>/, used with the vendor's permission) -- they're
// loaded into the new rollcage's Pictures when starting from it.
// Run from anywhere:  node app/tools/build-templates.js
// then rebuild the library thumbnails (see tools/template-thumbs.mjs).
const fs = require("fs");
const path = require("path");

const SAMPLES_DIR = path.join(__dirname, "..", "..", "design-samples");
const OUT_FILE = path.join(__dirname, "..", "templates.js");

// Rollcage pictures for a template: [file in images/templates/<id>/, picture
// category, optional tagged elements ([elementId, value, extra?] -- extra
// e.g. { sill_bar: "yes" } on a door bar)].
const pics = (id, list) => list.map(([file, category, tags]) => ({
  src: "images/templates/" + id + "/" + file, category,
  ...(tags ? { elements: tags.map(([elementId, value, extra]) => ({ elementId, value, extra: extra || {} })) } : {}),
}));

// A kit's mounting plates, as tags (one per foot, its design): the kits'
// 253-53 double plane plates, and 253-57 flat plates at the backstays.
// rollbar: no front feet.
const FEET = (rollbar) => (rollbar ? [] : [["front_left", "double_plane"], ["front_right", "double_plane"]]).concat([
  ["main_hoop_left", "double_plane"], ["main_hoop_right", "double_plane"], ["backstay_left", "flat_curved"], ["backstay_right", "flat_curved"],
]).map(([row, design]) => ["mounting_feet_design__" + row + "__design", design]);

// 9hio's YouTube walk-around videos (the cards' "Watch video" button opens
// them in the app's video viewer).
const NINE_HIO_VIDEOS = {
  "mustang-road-racing-9hio": { id: "vvbtOjYRLQ4", title: "Mustang Road Racing rollcage" },
  "bmw-road-racing-9hio": { id: "GrPJzszg77I", title: "BMW road racing rollcage build" },
  "brz-rally-9hio": { id: "GOxmtc2pqGA", title: "BRZ rally rollcage" },
  "subaru-sti-hillclimb-9hio": { id: "v3eeSjGU51k", title: "Hillclimb Subaru STi rollcage" },
};

// A template's sanctioning body (`org`, and `orgClass` for a body with
// classes), for the ones built to a body's rules -- the Frog Safety score
// measures their tubing against that body's sizes rather than FIA's. The
// others have none (scored against FIA; started on FIA, as a new cage is).
// NHRA's 8.50 cage: its 7.50-9.99 sec class. The road racing kits: NASA Road
// Racing; the roll bar: GRIDLIFE's HPDE (the best known HPDE).
const NHRA_850 = { org: "nhra-sportsman-et", orgClass: "et-750-999" };

// Listed in library order, grouped into the library's sections by `group`:
// "design" (Design templates), "cttc" (Climb to the Clouds -- its rulebook's example cages), "kit" (Rollcage kits -- based on a vendor's
// kit: the card links to its product page, with a snapshot of that page as
// thumbnail) and "sample" (Race car samples -- real cars' exports). All of
// them behave as templates. `name` overrides the export's own vehicle name.
// `withPictures`: the export's own rollcage pictures (with their tags) and
// vehicle photos are extracted to images/templates/<id>/ and loaded when
// starting from it.
const NO_CAR = ["vehicle_manufacturer", "vehicle_model", "vehicle_year", "vehicle_builder", "vehicle_weight"];
// The CTTC cages: scored against SCCNH's Climb to the Clouds rules, for a
// 3000 lb car (their weight kept).
const CTTC = { group: "cttc", org: "sccnh-climb-to-the-clouds", ownTubeSpecs: true, dropAnswers: ["vehicle_manufacturer", "vehicle_model", "vehicle_year", "vehicle_builder"] };
const TEMPLATES = [
  // A generic design: Rally cage 1.json without its optional bars (see
  // build-cttc-samples.js) -- the sample car's own vehicle details (an Audi
  // RS4) are left out; its measurements stay.
  { group: "design", id: "rally-cage-double-v", file: "Rally cage 1.json", name: "FIA Article 253 App J cage", dropAnswers: NO_CAR },
  // The WRC27 cage: the FIA Article 253 cage above with 253-9's 2 bend bars
  // (2 bends each), a vertical middle hoop on feet of its own, its top
  // crossing 253-14's V at its middle (253-14 cut in half bars there), a V
  // from it to the windshield bar's middle, gussets where it meets the
  // laterals and 253-14 and at the V's tips, the 4 roof corner gussets, and
  // 253-30 and 253-33; the main hoop leaning 10 degrees back. The middle hoop, the
  // front V and their gussets have no question of their own -- "wrc27_cage"
  // (see isWrc27Cage in app.js).
  { group: "design", id: "wrc27", file: "Rally cage 1.json", name: "WRC27 style cage", dropAnswers: NO_CAR,
    subtitle: "The FIA Article 253 cage with a middle hoop across the roof, a front roof V and 253-9's 2 bend bars -- to compare with it in Part 9",
    setAnswers: {
      wrc27_cage: "yes",
      main_hoop_lean_angle: "-10",
      door_bars_left: { value: "253-9-bent-2", extra: { sill_bar: "yes" } },
      door_bars_right: { value: "253-9-bent-2", extra: { sill_bar: "yes" } },
      gusset_design__door_bend_left__design: "bend_straight",
      gusset_design__door_bend_right__design: "bend_straight",
      lower_main_hoop_bar_present: "yes",
      roof_corner_gussets__front_left__present: "yes",
      roof_corner_gussets__front_right__present: "yes",
      roof_corner_gussets__rear_left__present: "yes",
      roof_corner_gussets__rear_right__present: "yes",
      ...Object.fromEntries(["front_left", "front_right", "rear_left", "rear_right"].map((c) => ["roof_corner_gussets__" + c + "__design", "taco"])),
      gusset_design__a_pillar_top_left__design: "taco",
      gusset_design__a_pillar_top_right__design: "taco",
      front_pillar_reinforcement_present: "both",
      // (253-29 and the transverse X to the strut towers' 253-25)
      dash_bar_present: "253-29-transverse-1",
      tubing_bar_classification__transverse_x_continuous__spec: "secondary",
      tubing_bar_classification__transverse_x_other__spec: "secondary",
      ...Object.fromEntries(["left_door", "right_door", "left_strut", "right_strut", "crossing"].map((r) => ["transverse_bars_detail__" + r + "__weld", "yes"])),
      // (every gusset a taco -- the lateral-to-A-pillar gusset, single plate only, aside)
      gusset_design__roof_front__design: "taco",
      gusset_design__roof_rear__design: "taco",
    } },
  { group: "design", id: "road-racing-basic", file: "Road racing basic cage.json" },
  // The Datsun 240Z kit's cage (below) as a generic design: without the
  // kit's pictures or link, or the car's own details.
  { group: "design", id: "nhra-drag-racing", file: "CageKits Datsun 240Z NHRA.json", name: "NHRA Drag racing cage", ...NHRA_850, dropAnswers: NO_CAR },
  { group: "design", id: "half-rollcage", file: "Rollbar _ half rollcage.json", org: "gridlife-hpde" },
  // Everything one should not do (see build-kit-samples.js) -- shows every
  // warning the app gives, for the lowest Frog Safety score.
  { group: "design", id: "worst-cage", file: "Worst cage.json", name: "Worst cage", subtitle: "Everything you should not do in a rollcage" },
  // The Climb to the Clouds rulebook's example cages (Annex A: roll cage A,
  // A.2.1, and roll cage B, A.3.1), and roll cage A as the full FIA cage
  // with its optional bars -- see build-cttc-samples.js. In DOM
  // tubing 1.75" x .095" primary and 1.5" x .095" secondary, with primary
  // and secondary bars as A.1.7.1 sets them.
  { ...CTTC, id: "cttc-roll-cage-a1", orgClass: "A", file: "CTTC Roll cage A1.json", subtitle: "Roll cage A, example 1: 253-14 + 253-22, 253-9 X door bars with sill bars" },
  { ...CTTC, id: "cttc-roll-cage-a2", orgClass: "A", file: "CTTC Roll cage A2.json", subtitle: "Roll cage A, example 2: 253-12 + 253-21, 253-9 X door bars without sill bars" },
  { ...CTTC, id: "cttc-roll-cage-b1", orgClass: "B", file: "CTTC Roll cage B1.json", subtitle: "Roll cage B, example 1: 253-7 X, 253-12 roof X, 253-8 door bars" },
  { ...CTTC, id: "cttc-roll-cage-b2", orgClass: "B", file: "CTTC Roll cage B2.json", subtitle: "Roll cage B, example 2: single diagonals, 2 roof gussets, 253-8 door bars" },
  { ...CTTC, id: "cttc-roll-cage-b3", orgClass: "B", file: "CTTC Roll cage B3.json", subtitle: "Roll cage B, example 3: right-hand drive, 4 roof corner gussets, 253-9 X door bars" },
  // (last: the drift cage -- roll cage A with every optional bar)
  { ...CTTC, id: "cttc-roll-cage-a-optional", orgClass: "A", file: "CTTC Roll cage A optional bars.json", subtitle: "Roll cage A as the full FIA cage, with harness, 253-17, 253-18, 253-25, dash, temple and windscreen bars" },
  {
    group: "kit", id: "subaru-gc-broken-motorsports", file: "Broken Motorsports Subaru GC.json",
    source: { label: "Broken Motorsports", url: "https://bleedingtarmac.com/products/broken-motorsports-subaru-gc-roll-cage-kit", thumbnail: "images/templates/subaru-gc-broken-motorsports.jpg" },
    // Only the kit's diagrams (3D line drawing, general arrangement sheet,
    // 4-view drawing), each tagged with the bars -- their sheet notes the
    // gussets aren't drawn.
    pictures: pics("subaru-gc-broken-motorsports", ["1.jpg", "2.jpg", "3.jpg"].map((file) => [file, "overview", [
      ["main_hoop_diagonals", "253-7-2"], ["backstays", "yes"], ["backstay_diagonals", "253-21-1"], ["roof_bars", "253-12-1"],
      ["door_bars_left", "253-9-intersection-1", { sill_bar: "yes" }], ["door_bars_right", "253-9-intersection-1", { sill_bar: "yes" }],
      ["harness_bar_present", "253-26-27"], ["dash_bar_present", "yes"], ["temple_bar_present", "both"],
      ["a_pillar_reinforcement", "two_bars"],
      ...FEET(),
    ]])),
  },
  {
    group: "kit", id: "subaru-gd-broken-motorsports", file: "Broken Motorsports Subaru GD.json",
    source: { label: "Broken Motorsports", url: "https://bleedingtarmac.com/products/subaru-gd-roll-cage-kit", thumbnail: "images/templates/subaru-gd-broken-motorsports.jpg" },
    // The GC's kit for the GD sedan: the same diagrams, with a GD.
    pictures: pics("subaru-gd-broken-motorsports", ["1.jpg", "2.jpg", "3.jpg"].map((file) => [file, "overview", [
      ["main_hoop_diagonals", "253-7-2"], ["backstays", "yes"], ["backstay_diagonals", "253-21-1"], ["roof_bars", "253-12-1"],
      ["door_bars_left", "253-9-intersection-1", { sill_bar: "yes" }], ["door_bars_right", "253-9-intersection-1", { sill_bar: "yes" }],
      ["harness_bar_present", "253-26-27"], ["dash_bar_present", "yes"], ["temple_bar_present", "both"],
      ["a_pillar_reinforcement", "two_bars"],
      ...FEET(),
    ]])),
  },
  // The VAB's diagram (1.jpg) matches its installation photos; the
  // Fiesta's doesn't, so it only gets the photos.
  {
    group: "kit", id: "subaru-vab-custom-cages", file: "Custom Cages Subaru VAB.json",
    source: { label: "Custom Cages", url: "https://customcages.co.uk/products/subaru-impreza-vab-international-multipoint-t45-roll-cage-kit-fia-certificated", thumbnail: "images/templates/subaru-vab-custom-cages.jpg" },
    pictures: pics("subaru-vab-custom-cages", [
      // The diagram: every element of the cage.
      ["1.jpg", "overview", [
        ["main_hoop_diagonals", "253-7-2"], ["backstays", "yes"], ["backstay_diagonals", "253-22"], ["roof_bars", "253-14"],
        ["door_bars_left", "253-9-bent"], ["gusset_design__door_bend_left__design", "bend_straight"], ["door_bars_right", "253-9-bent"], ["gusset_design__door_bend_right__design", "bend_straight"],
        ["harness_bar_present", "253-26-27"], ["rear_lateral_reinforcement_present", "lower"], ["dash_bar_present", "yes"],
        ["temple_bar_present", "both"], ["windshield_reinforcement_present", "both"],
        ["gusset_design__main_hoop_diag_upper__design", "taco"], ["gusset_design__main_hoop_diag_lower__design", "taco"],
        ["gusset_design__a_pillar_left__design", "single_plate"], ["gusset_design__a_pillar_right__design", "single_plate"],
        ["a_pillar_reinforcement", "continuous"],
        ["gusset_design__a_pillar_side_left__design", "taco"], ["gusset_design__a_pillar_side_right__design", "taco"],
        ...FEET(),
      ]],
      ["4.jpg", "overview"], ["5.jpg", "overview"], ["6.jpg", "overview"], ["7.jpg", "overview"],
      ["8.jpg", "roof_bars"],
      ["3.jpg", "door_bars_left"],
      ["2.jpg", "door_bars_right"], ["9.jpg", "door_bars_right"],
    ]),
  },
  {
    group: "kit", id: "ford-fiesta-mk6-custom-cages", file: "Custom Cages Ford Fiesta Mk6.json",
    source: { label: "Custom Cages", url: "https://customcages.co.uk/products/ford-fiesta-mk-6-junior-international-multipoint-cds-roll-cage-kit-fia-msuk-certificated", thumbnail: "images/templates/ford-fiesta-mk6-custom-cages.jpg" },
    // Each installation photo tagged with the elements it shows.
    pictures: pics("ford-fiesta-mk6-custom-cages", [
      // A-pillar / windscreen close-up.
      ["6.jpg", "overview", [
        ["a_pillar_reinforcement", "continuous"], ["windshield_reinforcement_present", "both"],
        ["gusset_design__a_pillar_side_left__design", "taco"], ["gusset_design__a_pillar_side_right__design", "taco"],
        ["gusset_design__a_pillar_left__design", "single_plate"], ["gusset_design__a_pillar_right__design", "single_plate"],
      ]],
      // Through the hatch: main hoop and the rear of the cage.
      ["4.jpg", "main_rollbar", [
        ["main_hoop_diagonals", "253-7-2"], ["harness_bar_present", "253-26-27"],
        ["gusset_design__main_hoop_diag_upper__design", "taco"], ["gusset_design__main_hoop_diag_lower__design", "taco"],
        ["backstays", "yes"], ["backstay_diagonals", "253-22"],
        ["rear_lateral_reinforcement_present", "both"], ["rear_transversal_present", "yes"],
      ]],
      // Looking back at the main hoop.
      ["7.jpg", "main_rollbar", [
        ["main_hoop_diagonals", "253-7-2"], ["harness_bar_present", "253-26-27"],
        ["gusset_design__main_hoop_diag_upper__design", "taco"], ["gusset_design__main_hoop_diag_lower__design", "taco"],
      ]],
      // Roof.
      ["8.jpg", "roof_bars", [["roof_bars", "253-14"], ["main_hoop_diagonals", "253-7-2"]]],
      // Left side, with the front end.
      ["3.jpg", "door_bars_left", [
        ["door_bars_left", "253-9-bent"], ["gusset_design__door_bend_left__design", "bend_straight"],
        ["a_pillar_reinforcement", "continuous"], ["windshield_reinforcement_present", "both"], ["dash_bar_present", "yes"],
      ]],
      ["5.jpg", "door_bars_left", [
        ["door_bars_left", "253-9-bent"], ["gusset_design__door_bend_left__design", "bend_straight"],
        ["main_hoop_diagonals", "253-7-2"],
      ]],
      // Right door.
      ["2.jpg", "door_bars_right", [
        ["door_bars_right", "253-9-bent"], ["gusset_design__door_bend_right__design", "bend_straight"],
        ["main_hoop_diagonals", "253-7-2"],
      ]],
    ]),
  },
  {
    group: "kit", id: "mazda-mx5-cagekits", file: "CageKits Mazda MX-5 Miata.json", org: "nasa-road-racing",
    source: { label: "CageKits", url: "https://cagekits.org/product/mx-5-miata-road-race-roll-cage-kit/", thumbnail: "images/templates/mazda-mx5-cagekits.jpg" },
    // CageKits' renders (used with permission).
    pictures: pics("mazda-mx5-cagekits", [
      ["1.jpg", "overview"], ["2.jpg", "overview"], ["3.jpg", "overview"],
      // Cage-only render: every element of the cage.
      ["4.jpg", "overview", [
        ["main_hoop_diagonals", "diag-left"], ["backstays", "yes"], ["backstay_diagonals", "253-21-1"],
        ["roof_bars", "single-front-left"],
        ["door_bars_left", "253-9-bent"], ["door_bars_right", "253-9-bent"],
        ["harness_bar_present", "253-26-27"], ["dash_bar_present", "yes"],
        ["temple_bar_present", "both"], ["windshield_reinforcement_present", "both"],
        ...FEET(),
      ]],
      ["5.jpg", "roof_bars"],
    ]),
  },
  {
    group: "kit", id: "datsun-240z-cagekits", file: "CageKits Datsun 240Z NHRA.json", ...NHRA_850,
    source: { label: "CageKits", url: "https://cagekits.org/product/240z-nhra-8-5-chromoly-roll-cage-kit/", thumbnail: "images/templates/datsun-240z-cagekits.jpg" },
    pictures: pics("datsun-240z-cagekits", [
      ["1.jpg", "overview"], ["3.jpg", "overview"],
      // Cage-only render: every element of the cage.
      ["4.jpg", "overview", [
        ["main_hoop_diagonals", "diag-lower-half"], ["backstays", "yes"],
        ["door_bars_left", "253-11"], ["door_bars_right", "253-11"],
        ["harness_bar_present", "253-26-27"], ["dash_bar_present", "yes"],
        ...FEET(),
      ]],
      ["5.jpg", "roof_bars"],
    ]),
  },
  {
    group: "kit", id: "bmw-e92-cagekits", file: "CageKits BMW E92 roll bar.json", subtitle: "Rollbar kit from CageKits", org: "nasa-road-racing",
    source: { label: "CageKits", url: "https://cagekits.org/product/e92-bolt-in-roll-bar-kit/", thumbnail: "images/templates/bmw-e92-cagekits.jpg" },
    pictures: pics("bmw-e92-cagekits", [
      ["1.jpg", "overview"], ["2.jpg", "overview"], ["3.jpg", "overview"],
      // Roll bar-only render: every element of the roll bar.
      ["4.jpg", "overview", [
        ["main_hoop_diagonals", "253-7-1"], ["backstays", "yes"], ["backstay_diagonals", "253-21-1"],
        ["harness_bar_present", "253-26-27"],
        ...FEET(true),
      ]],
      ["5.jpg", "roof_bars"],
    ]),
  },
  // A bad cage: a 253-13 roof bar with no backstay diagonals. Its picture
  // is the vendor's product photo, from the export. Every bar is the one
  // primary size (its own tube specs, not the usual split).
  {
    group: "kit", id: "autopower-rally-cage-scca", file: "AutoPower Rally Cage SCCA ProRally.json", withPictures: true, ownTubeSpecs: true,
    source: { label: "AutoPower", url: "https://autopowerindustries.com/products/rally-cage-kit/", thumbnail: "images/templates/autopower-rally-cage-scca.jpg" },
  },
  // The Porsche replaces the former "Road racing" template. Rally cage 2.json
  // (double X) is no longer listed; it's still the base the kit samples
  // were derived from.
  { group: "sample", id: "porsche-gt3-cup", file: "Porsche GT3 Cup Car.json", withPictures: true },
  // `subtitle` replaces the card's default line (here, "Real world cage sample").
  {
    group: "sample", id: "audi-rs4-rally", file: "RS4 Rally car.json", withPictures: true, ownTubeSpecs: true,
    subtitleLink: { before: "Rollcage by ", label: "CAS Competition", url: "https://www.facebook.com/cas.competition/" },
    video: { id: "Hq8RB9Z1WEc", title: "Project Froooog" },
  },
  // 9hio cages: frames from 9hio's walk-around videos as pictures (and the
  // 3/4 front shot as the vehicle photo); the card links to 9hio.
  ...[
    // Each frame tagged with the elements it shows.
    ["brz-rally-9hio", "9hio Subaru BRZ rally.json", [
      // Left door: both door bars, the 253-15, the dash bar.
      ["1.jpg", "door_bars_left", [["door_bars_left", "253-9-bent"], ["gusset_design__door_bend_left__design", "bend_straight"], ["door_bars_right", "253-9-bent"], ["gusset_design__door_bend_right__design", "bend_straight"], ["a_pillar_reinforcement", "continuous"], ["dash_bar_present", "yes"]]],
      // Behind the seats: main hoop X, harness bar, backstays.
      ["2.jpg", "main_rollbar", [["main_hoop_diagonals", "253-7-2"], ["harness_bar_present", "253-26-27"], ["backstays", "yes"]]],
      // From the trunk: main hoop X, 253-14 roof, backstays and their 253-22 V.
      ["3.jpg", "backstay_diagonals", [["main_hoop_diagonals", "253-7-2"], ["roof_bars", "253-14"], ["backstays", "yes"], ["backstay_diagonals", "253-22"], ["harness_bar_present", "253-26-27"]]],
      // From the rear seat forward: main hoop X with its gussets, harness bar, dash bar.
      ["4.jpg", "overview", [["main_hoop_diagonals", "253-7-2"], ["gusset_design__main_hoop_diag_upper__design", "taco"], ["gusset_design__main_hoop_diag_lower__design", "taco"],
        ["harness_bar_present", "253-26-27"], ["dash_bar_present", "yes"]]],
      // Right side: right door bars, main hoop X, 253-15.
      ["5.jpg", "door_bars_right", [["door_bars_right", "253-9-bent"], ["gusset_design__door_bend_right__design", "bend_straight"], ["main_hoop_diagonals", "253-7-2"], ["a_pillar_reinforcement", "continuous"]]],
      // Looking up at the 253-14 roof, the 253-22 backstay V and the main hoop X.
      ["6.jpg", "roof_bars", [["roof_bars", "253-14"], ["backstay_diagonals", "253-22"], ["main_hoop_diagonals", "253-7-2"]]]]],
    ["subaru-sti-hillclimb-9hio", "9hio Subaru STI hillclimb.json", [
      // Driver's area: dash bar, 2-piece 253-15, left door bars.
      ["1.jpg", "overview", [["dash_bar_present", "yes"], ["a_pillar_reinforcement", "two_bars"], ["door_bars_left", "253-9-bent", { sill_bar: "yes" }], ["gusset_design__door_bend_left__design", "bend_straight"]]],
      // Left door: door bars, 2-piece 253-15 with its upper front gusset, dash bar.
      ["2.jpg", "door_bars_left", [["door_bars_left", "253-9-bent", { sill_bar: "yes" }], ["gusset_design__door_bend_left__design", "bend_straight"], ["a_pillar_reinforcement", "two_bars"],
        ["gusset_design__a_pillar_2pc_left_upper_front__design", "taco"], ["dash_bar_present", "yes"]]],
      // From the rear: the 253-14 roof, the 253-22 backstay V and the main hoop X.
      ["3.jpg", "main_rollbar", [["roof_bars", "253-14"], ["backstays", "yes"], ["backstay_diagonals", "253-22"], ["main_hoop_diagonals", "253-7-2"]]],
      // Right side: door bars, main hoop X, harness bar, 253-17 lower bar.
      ["4.jpg", "door_bars_right", [["door_bars_right", "253-9-bent", { sill_bar: "yes" }], ["gusset_design__door_bend_right__design", "bend_straight"], ["main_hoop_diagonals", "253-7-2"],
        ["harness_bar_present", "253-26-27"], ["rear_lateral_reinforcement_present", "lower"]]]]],
    ["bmw-road-racing-9hio", "9hio BMW road racing.json", [
      // Left door: both door bars (with sill bars), 2-piece 253-15, 253-31 windshield plates.
      ["1.jpg", "door_bars_left", [["door_bars_left", "253-9-bent", { sill_bar: "yes" }], ["gusset_design__door_bend_left__design", "bend_straight"], ["door_bars_right", "253-9-bent", { sill_bar: "yes" }], ["gusset_design__door_bend_right__design", "bend_straight"],
        ["a_pillar_reinforcement", "two_bars"], ["windshield_reinforcement_present", "both"]]],
      // Through the rear door: the right door bars.
      ["2.jpg", "overview", [["door_bars_right", "253-9-bent", { sill_bar: "yes" }], ["gusset_design__door_bend_right__design", "bend_straight"]]],
      // Through the rear window: backstays and the 253-21 X, harness bar.
      ["3.jpg", "backstay_diagonals", [["backstays", "yes"], ["backstay_diagonals", "253-21-1"], ["harness_bar_present", "253-26-27"]]],
      // Rear of the cabin: backstays, 253-21 X, 253-17 lower bar.
      ["4.jpg", "overview", [["backstays", "yes"], ["backstay_diagonals", "253-21-1"], ["rear_lateral_reinforcement_present", "lower"]]],
      // Across the cabin: the 253-31 temple bars and windshield reinforcements.
      ["5.jpg", "overview", [["temple_bar_present", "both"], ["windshield_reinforcement_present", "both"]]]]],
    // 9hio's own photos (not video frames).
    ["honda-fit-rally-9hio", "9hio Honda Fit rally.json", [
      ["1.jpg", "door_bars_left", [["door_bars_left", "253-9-bent"], ["gusset_design__door_bend_left__design", "bend_straight"], ["main_hoop_diagonals", "253-7-2"], ["backstays", "yes"],
        ["rear_lateral_reinforcement_present", "upper"]]],
      ["2.jpg", "door_bars_left", [["door_bars_left", "253-9-bent"], ["gusset_design__door_bend_left__design", "bend_straight"], ["a_pillar_reinforcement", "two_bars"], ["dash_bar_present", "yes"],
        ["anti_intrusion_present", "yes"]]],
      ["3.jpg", "door_bars_right", [["door_bars_right", "253-9-bent"], ["gusset_design__door_bend_right__design", "bend_straight"], ["a_pillar_reinforcement", "two_bars"],
        ["gusset_design__a_pillar_2pc_right_upper_front__design", "taco"], ["gusset_design__a_pillar_2pc_right_lower_rear__design", "taco"],
        ["dash_bar_present", "yes"], ["anti_intrusion_present", "yes"]]],
      ["4.jpg", "overview", [["main_hoop_diagonals", "253-7-2"], ["harness_bar_present", "253-26-27"], ["dash_bar_present", "yes"],
        ["rear_lateral_reinforcement_present", "upper"]]],
      ["5.jpg", "backstay_diagonals", [["main_hoop_diagonals", "253-7-2"], ["harness_bar_present", "253-26-27"], ["backstays", "yes"],
        ["backstay_diagonals", "253-22"], ["rear_transversal_present", "yes"]]],
      ["6.jpg", "roof_bars", [["roof_bars", "253-14"], ["main_hoop_diagonals", "253-7-2"], ["harness_bar_present", "253-26-27"]]],
      ["7.jpg", "overview", [["a_pillar_reinforcement", "two_bars"], ["windshield_reinforcement_present", "both"], ["temple_bar_present", "both"]]],
      ["8.jpg", "main_rollbar", [["main_hoop_diagonals", "253-7-2"]]],
      ["9.jpg", "overview"],
    ]],
    // The user's own frame grabs from the video.
    ["mustang-road-racing-9hio", "9hio Ford Mustang road racing.json", [
      ["1.jpg", "door_bars_left", [["door_bars_left", "253-9-bent"], ["gusset_design__door_bend_left__design", "bend_straight"], ["a_pillar_reinforcement", "continuous"]]],
      ["2.jpg", "main_rollbar", [["main_hoop_diagonals", "diag-left"], ["harness_bar_present", "253-26-27"]]],
      ["3.jpg", "door_bars_right", [["door_bars_right", "253-9-bent"], ["gusset_design__door_bend_right__design", "bend_straight"], ["a_pillar_reinforcement", "continuous"]]],
      ["4.jpg", "backstay_diagonals", [["backstays", "yes"], ["backstay_diagonals", "253-21-1"], ["main_hoop_diagonals", "diag-left"], ["harness_bar_present", "253-26-27"]]],
      // The video's first frame: 3/4 front of the car (also its vehicle photo).
      ["5.jpg", "overview", [["door_bars_left", "253-9-bent"], ["gusset_design__door_bend_left__design", "bend_straight"], ["a_pillar_reinforcement", "continuous"], ["windshield_reinforcement_present", "both"]]],
    ]],
  ].map(([id, file, list]) => ({
    group: "sample", id, file,
    ...(NINE_HIO_VIDEOS[id] ? { video: NINE_HIO_VIDEOS[id] } : {}),
    subtitleLink: { before: "Rollcage by ", label: "9hio", url: "https://9hio.com/" },
    pictures: pics(id, list),
    vehiclePhotos: { front: "images/templates/" + id + "/vehicle-front.jpg" },
  })),
];

// Writes an export's data-URL image to images/templates/<id>/<name>.<ext>
// and returns its src (relative to the app).
function writeImage(id, name, dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,(.*)$/.exec(dataUrl || "");
  if (!m) return null;
  const dir = path.join(__dirname, "..", "images", "templates", id);
  fs.mkdirSync(dir, { recursive: true });
  const file = name + "." + (m[1] === "jpeg" ? "jpg" : m[1]);
  fs.writeFileSync(path.join(dir, file), Buffer.from(m[2], "base64"));
  return "images/templates/" + id + "/" + file;
}
// An export's rollcage pictures (photo, tags, "Selected parts" snapshot and its angle)
// and 3/4 front/rear vehicle photos, as template pictures.
function exportPictures(t, d) {
  const images = d.images || {};
  const pictures = (d.pictures || []).map((p, i) => {
    const rec = images[p.id] || {};
    const src = writeImage(t.id, String(i + 1), rec.photo);
    if (!src) return null;
    const screenshot = p.hasScreenshot ? writeImage(t.id, (i + 1) + "-parts", rec.screenshot) : null;
    return {
      src, category: p.category || "overview",
      elements: p.elements || [], aiSuggestions: p.aiSuggestions || [],
      // The angle it was taken at and the model's look it shows (app.js's
      // MODEL_LOOK_REV) -- an outdated one is redrawn in the app.
      ...(screenshot ? { screenshot, ...(p.view ? { view: p.view } : {}), ...(rec.shotRev ? { shotRev: rec.shotRev } : {}) } : {}),
    };
  }).filter(Boolean);
  const vehiclePhotos = {};
  ["front", "rear"].forEach((slot) => {
    const ref = d.vehiclePhotos && d.vehiclePhotos[slot];
    const src = ref && writeImage(t.id, "vehicle-" + slot, (images[ref.id] || {}).photo);
    if (src) vehiclePhotos[slot] = src;
  });
  return { pictures, vehiclePhotos };
}
// Part 2's Tube specifications (each bar primary or secondary tubing): only
// the RS4 (ownTubeSpecs) has its real ones -- the kit and design samples
// were derived from its export and would otherwise carry its answers. The
// others get the usual kit convention instead: the main rollbar, laterals,
// transverse member and backstays primary, every other bar secondary (a kit
// using one tube size everywhere still has every bar at primary size -- the
// Frog Safety score reads the tubes' sizes, not just these labels).
const TUBE_SPEC = /^tubing_bar_classification__(.+)__spec$/;
const conventionalSpec = (row) => (row === "main_rollbar" || row === "transverse_member" || /^(front_laterals|backstays)_/.test(row) ? "primary" : "secondary");
// Every bar row any sample answers, so each template has them all (rows a
// design doesn't show are simply unused).
const TUBE_ROWS = [...new Set(TEMPLATES.flatMap((t) => Object.keys(JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, t.file), "utf8")).answers || {})
  .map((k) => (TUBE_SPEC.exec(k) || [])[1]).filter(Boolean)))].sort();

// Every gusset a template has (a taco or single plate in Part 2) gets the
// sizes its sample left out, as compliant: its length 2.5 D of the primary
// tube (within 2D-4D of the tubes it joins), no corner cutout or hole,
// welded all round. (253-9's bend bar gusset is sized by its own sample.)
const answer = (value) => ({ value, note: "", photos: [], extra: {} });
function fillGussetSizes(answers) {
  const has = (k) => answers[k] && answers[k].value != null && answers[k].value !== "" && !(typeof answers[k].value === "object" && !answers[k].value.value);
  const tube = answers.primary_tubing && answers.primary_tubing.value && answers.primary_tubing.value.diameter;
  const dMM = tube && +tube.val ? +tube.val * (tube.unit === "in" ? 25.4 : 1) : 45;
  const length = String(Math.round((2.5 * dMM) / 5) * 5);
  Object.keys(answers).forEach((k) => {
    const m = /^gusset_design__(.+)__design$/.exec(k);
    if (!m || m[1].indexOf("door_bend_") === 0 || !["taco", "single_plate"].includes(answers[k].value)) return;
    const dim = (col) => "gusset_dimensions__" + m[1] + "__" + col;
    if (!has(dim("length"))) answers[dim("length")] = answer({ value: length, unit: "mm" });
    if (!has(dim("corner_cutout"))) answers[dim("corner_cutout")] = answer("none");
    if (!has(dim("hole_diameter"))) answers[dim("hole_diameter")] = answer("none");
    if (!has(dim("weld")) && !has("gusset_welds__" + m[1] + "__weld")) answers["gusset_welds__" + m[1] + "__weld"] = answer("yes");
  });
}

// A door bar design that can take a sill bar always says whether it has
// one (the app asks both together): a sample that left it out has none,
// as its 3D model shows.
const SILL_DESIGNS = ["253-9-intersection-1", "253-9-intersection-2", "253-9-bent", "253-9-bent-2", "253-10", "253-8", "single-bar"];
function fillSillBars(answers) {
  ["door_bars_left", "door_bars_right"].forEach((k) => {
    const a = answers[k];
    if (!a || !SILL_DESIGNS.includes(a.value)) return;
    const extra = a.extra || {};
    if (extra.sill_bar !== "yes" && extra.sill_bar !== "no") a.extra = { ...extra, sill_bar: "no" };
  });
}

// Identifies one real car or person (VIN, owner / builder / inspector
// contacts, inspection and logbook details) -- never part of a template.
const DROPPED_ANSWERS = /^vehicle_(vin|owner_|builder_|inspector_|inspection_|logbook_|description_notes)/;

const out = TEMPLATES.map((t) => {
  const d = JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, t.file), "utf8"));
  if (t.withPictures) {
    const fromExport = exportPictures(t, d);
    t.pictures = fromExport.pictures;
    if (Object.keys(fromExport.vehiclePhotos).length) t.vehiclePhotos = fromExport.vehiclePhotos;
  }
  // The library card shows a small copy of the front photo (made once,
  // 320px wide, as <id>/vehicle-front-card.jpg) rather than the full one.
  const cardPhoto = "images/templates/" + t.id + "/vehicle-front-card.jpg";
  if (t.vehiclePhotos && t.vehiclePhotos.front && fs.existsSync(path.join(__dirname, "..", cardPhoto))) t.cardPhoto = cardPhoto;
  (t.pictures || []).forEach((p) => {
    if (!fs.existsSync(path.join(__dirname, "..", p.src))) throw new Error("Missing template picture " + p.src);
  });
  const answers = {};
  Object.entries(d.answers || {}).forEach(([k, v]) => { if (!DROPPED_ANSWERS.test(k) && !(t.dropAnswers || []).includes(k)) answers[k] = { ...v, photos: [] }; });
  // (`setAnswers`: answers of the template's own -- a value, or { value, extra })
  Object.entries(t.setAnswers || {}).forEach(([k, v]) => {
    const o = v && typeof v === "object" ? v : { value: v };
    answers[k] = { value: o.value, note: "", photos: [], extra: o.extra || (answers[k] && answers[k].extra) || {} };
  });
  if (!t.ownTubeSpecs) {
    TUBE_ROWS.forEach((row) => {
      const k = "tubing_bar_classification__" + row + "__spec";
      answers[k] = { value: conventionalSpec(row), note: "", photos: [], extra: (answers[k] && answers[k].extra) || {} };
    });
  }
  fillGussetSizes(answers);
  fillSillBars(answers);
  return {
    templateId: t.id,
    group: t.group || "design",
    // No sanctioning body unless the template names one (see NHRA_850).
    vehicle: { ...d.vehicle, name: t.name || d.vehicle.name, org: t.org || "none", ...(t.orgClass ? { orgClass: t.orgClass } : {}), logbookDate: "" },
    pathId: d.pathId || "new_construction",
    answers,
    ...(t.source ? { source: t.source } : {}),
    ...(t.pictures ? { pictures: t.pictures } : {}),
    ...(t.vehiclePhotos ? { vehiclePhotos: t.vehiclePhotos } : {}),
    ...(t.subtitle ? { subtitle: t.subtitle } : {}),
    ...(t.subtitleLink ? { subtitleLink: t.subtitleLink } : {}),
    ...(t.video ? { video: t.video } : {}),
    ...(t.cardPhoto ? { cardPhoto: t.cardPhoto } : {}),
  };
});

const header = `// Built-in design templates listed in the Rollcage library (see
// renderLibrary) -- GENERATED by tools/build-templates.js from the
// design-samples/*.json exports, with every answer's photo stripped (no
// vehicle photos or homologation paperwork). A vendor-kit template may list
// rollcage pictures, loaded when starting from it. Starting from one opens
// an unsaved copy under a fresh sessionId; the template itself is never
// modified. Don't edit by hand -- re-run the script instead.
`;
fs.writeFileSync(OUT_FILE, header + "window.ROLLCAGE_TEMPLATES = " + JSON.stringify(out) + ";\n");
console.log("Wrote " + out.length + " templates: " + out.map((t) => t.vehicle.name + (t.pictures ? " (" + t.pictures.length + " pictures)" : "")).join(", "));
