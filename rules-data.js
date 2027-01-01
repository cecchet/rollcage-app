// Rollcage compliance rules data.
// Loaded as a plain <script> (not fetch) so the app works from a plain
// file:// double-click with no local server required.
//
// Architecture: the "New Construction" path for every sanctioning body
// (NASA, ARA, CARS/CRC) follows the structure and field-for-field layout of
// the user's own "Logbook Inspection Report" reference document (FIA
// 2020/2025 Appendix J Article 253, (c) Emmanuel Cecchet / Frog Racing),
// which itself organizes the shared FIA 253 Chapter 8 base document into 13
// sections covering every tube, weld, gusset, mounting foot, seat mount,
// and belt anchor -- sanctioning-body-agnostic. FIA_253_DOCUMENT_BASE below
// defines that structure ONCE (sections 1-6, where org rules vary in
// tubing/mounting/padding specifics), FIA_253_COMMON_TAIL defines the
// remainder (sections 7-13, which the source document does not vary by
// org), and each org is expressed as a small set of patches on top of the
// base (per patchElements/insertElements below) rather than three
// separately maintained copies. Grandfathered paths are NOT derived from
// this base -- they're each org's own distinct, already-working
// presence/absence checklist for existing logbooks, out of scope for this
// document (which is new-construction only), and stay fully org-specific
// further down in this file (untouched by this section).
//
// Sources actually read for this data:
//  - NASA Rally Sport GRR Section 3 (v16.0), sections 3.7 and 3.8
//  - NASA Rally Sport GRR Appendix B (grandfathering requirements, current
//    text + the 2014 attachment it includes for reference)
//  - American Rally Association Rally Technical Rules, 2026 Edition
//    (through Bulletin 2026-8), section 2.2.2 (Roll Over Protection) and
//    2.2.3 (Protective Padding)
//  - 2020 FIA Appendix J Article 253 Chapter 8 (WMSC 09.10.2020) -- NRS GRR
//    3.7.2, ARA RTR 2.2.2(c)(2), and CARS NRR 12.3.2.3 all require new
//    construction to comply with this document directly
//  - "Logbook Inspection Report" (Emmanuel Cecchet / Frog Racing, 2026),
//    the structural template for sections 1-13 below, including the exact
//    dimensional figures quoted in sections 7-13 (installation
//    constraints, seat mounts, belts, routing, towing eye, tube bending)
//
// Diagrams referenced by `diagram` keys are original schematic icons drawn
// for this app (see diagrams.js) -- not extracted from the source PDFs,
// which both explicitly prohibit reproduction of their content.

(function () {
  "use strict";

  // ---- Tubing requirement tables (org-specific; FIA's base document
  // leaves acceptable materials/sizing to each ASN/sanctioning body) ----
  // Each entry is a material a 3-field tubing control (material + diameter
  // + thickness, see app.js's renderTubing3Fields/tubing3Status) will
  // accept, with one or more (diameter, thickness) floors -- some material
  // specs allow either of two combos (e.g. NASA's CDS/DOM: 1.75x0.095 OR
  // 2.00x0.083). A `manualOnly: true` entry (e.g. T45, most common on
  // FIA-homologated cages) is listed for identification but has no combos
  // here we're confident enough in to auto-pass/fail -- it's always left
  // for the inspector to judge manually via notes, same as "Other". An
  // "Other" material is also always offered by the renderer on top of
  // whatever's listed here, for anything bigger or smaller than the
  // expected set -- entering numbers under "Other" still gets checked
  // numerically if it can be matched to a listed material, but is
  // otherwise left for the inspector to judge manually via notes, not
  // auto-failed.

  // NASA -- per NRS GRR 3.7.3 acceptable-materials table.
  const TUBING_REF = "NRS GRR 3.7.3 acceptable-materials table";
  const NASA_PRIMARY_REQ = [
    { material: "cds_dom", label: "DOM", combos: [{ minDiameterIn: 1.75, minThicknessIn: 0.095 }, { minDiameterIn: 2.0, minThicknessIn: 0.083 }] },
    { material: "cds", label: "Cold drawn seamless (CDS)", combos: [{ minDiameterIn: 1.75, minThicknessIn: 0.095 }, { minDiameterIn: 2.0, minThicknessIn: 0.083 }] },
    { material: "docol_r8", label: "Docol R8 (CHS)", combos: [{ minDiameterIn: 1.75, minThicknessIn: 0.083 }] },
    { material: "t45", label: "T45", manualOnly: true },
    { material: "chromoly_4130", label: "4130 chromoly", manualOnly: true },
  ];
  const NASA_SECONDARY_REQ = [
    { material: "cds_dom", label: "DOM", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.095 }, { minDiameterIn: 1.6, minThicknessIn: 0.083 }] },
    { material: "cds", label: "Cold drawn seamless (CDS)", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.095 }, { minDiameterIn: 1.6, minThicknessIn: 0.083 }] },
    { material: "docol_r8", label: "Docol R8 (CHS)", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.083 }] },
    { material: "t45", label: "T45", manualOnly: true },
    { material: "chromoly_4130", label: "4130 chromoly", manualOnly: true },
  ];

  // ARA -- per ARA RTR 2.2.2(c)(2)(c)/(d). Unlike NASA, ARA's Docol R8
  // allowance has an extra middle tier for diagonal/reinforcement members
  // (253-7, additional door bars, 253-12/13/14, 253-15) distinct from both
  // the primary-element spec and the generic "all other parts" spec.
  const ARA_REF = "ARA RTR 2.2.2(c)(2)(c)/(d)";
  const ARA_PRIMARY_REQ = [
    { material: "cds_dom", label: "DOM", combos: [{ minDiameterIn: 1.75, minThicknessIn: 0.095 }, { minDiameterIn: 2.0, minThicknessIn: 0.083 }] },
    { material: "cds", label: "Cold drawn seamless (CDS)", combos: [{ minDiameterIn: 1.75, minThicknessIn: 0.095 }, { minDiameterIn: 2.0, minThicknessIn: 0.083 }] },
    { material: "docol_r8", label: "Docol R8", combos: [{ minDiameterIn: 1.75, minThicknessIn: 0.083 }] },
    { material: "t45", label: "T45", manualOnly: true },
    { material: "chromoly_4130", label: "4130 chromoly", manualOnly: true },
  ];
  const ARA_SECONDARY_STD_REQ = [
    { material: "cds_dom", label: "DOM", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.095 }, { minDiameterIn: 1.6, minThicknessIn: 0.083 }] },
    { material: "cds", label: "Cold drawn seamless (CDS)", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.095 }, { minDiameterIn: 1.6, minThicknessIn: 0.083 }] },
    { material: "docol_r8", label: "Docol R8 (\"all other parts\" spec)", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.065 }] },
    { material: "t45", label: "T45", manualOnly: true },
    { material: "chromoly_4130", label: "4130 chromoly", manualOnly: true },
  ];
  const ARA_SECONDARY_REINF_REQ = [
    { material: "cds_dom", label: "DOM", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.095 }, { minDiameterIn: 1.6, minThicknessIn: 0.083 }] },
    { material: "cds", label: "Cold drawn seamless (CDS)", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.095 }, { minDiameterIn: 1.6, minThicknessIn: 0.083 }] },
    { material: "docol_r8", label: "Docol R8 (diagonal/reinforcement spec)", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.083 }] },
    { material: "t45", label: "T45", manualOnly: true },
    { material: "chromoly_4130", label: "4130 chromoly", manualOnly: true },
  ];
  // Used by ARA's grandfathered path only (untouched further down).
  const ARA_ADDON_TUBING = [
    { id: "1.5x0.095_min", label: "1.5\" x 0.095\" (minimum stated for added elements)", outcome: "pass" },
    { id: "smaller_or_unknown", label: "Smaller than minimum, or material/size not confirmed", outcome: "fail" },
  ];

  // CARS/CRC -- per CARS NRR 12.3.2.4 (CDS is the FIA-253 base spec; DOM is
  // CARS's stated alternate -- unlike ARA/NASA, the CARS text sourced here
  // does not mention a Docol R8 alternate, so none is offered).
  const CARS_REF = "CARS NRR 12.3.2.4";
  const CARS_PRIMARY_REQ = [
    { material: "cds_dom", label: "DOM", combos: [{ minDiameterIn: 1.75, minThicknessIn: 0.095 }, { minDiameterIn: 2.0, minThicknessIn: 0.083 }] },
    { material: "cds", label: "Cold drawn seamless (CDS)", combos: [{ minDiameterIn: 1.75, minThicknessIn: 0.095 }, { minDiameterIn: 2.0, minThicknessIn: 0.083 }] },
    { material: "t45", label: "T45", manualOnly: true },
    { material: "chromoly_4130", label: "4130 chromoly", manualOnly: true },
  ];
  const CARS_SECONDARY_REQ = [
    { material: "cds_dom", label: "DOM", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.095 }, { minDiameterIn: 1.6, minThicknessIn: 0.083 }] },
    { material: "cds", label: "Cold drawn seamless (CDS)", combos: [{ minDiameterIn: 1.5, minThicknessIn: 0.095 }, { minDiameterIn: 1.6, minThicknessIn: 0.083 }] },
    { material: "t45", label: "T45", manualOnly: true },
    { material: "chromoly_4130", label: "4130 chromoly", manualOnly: true },
  ];
  // 2000-2008 grandfathered era table (Appendix 29.1.13), used by CARS's
  // grandfathered path only (untouched further down, kept in its original
  // single-dropdown shape since that path isn't part of this rebuild).
  const CARS_GF_PRIMARY_TUBING = [
    { id: "1.75x0.095_or_1.98x0.08", label: "1.75\" x 0.095\" or 1.98\" x 0.08\" CDS/DOM (FIA-sanctioned event spec)", outcome: "pass" },
    { id: "flat_1.75x0.12", label: "1.75\" x 0.12\" CDS/DOM used throughout the cage (non-FIA-sanctioned event flat spec)", outcome: "pass" },
    { id: "smaller_or_unknown", label: "Smaller than minimum, or material/size not confirmed", outcome: "fail" },
  ];
  const CARS_GF_SECONDARY_TUBING = [
    { id: "1.5x0.095_or_1.58x0.08", label: "1.5\" x 0.095\" or 1.58\" x 0.08\" CDS/DOM (FIA-sanctioned event spec)", outcome: "pass" },
    { id: "flat_1.75x0.12", label: "1.75\" x 0.12\" CDS/DOM used throughout the cage (non-FIA-sanctioned event flat spec)", outcome: "pass" },
    { id: "smaller_or_unknown", label: "Smaller than minimum, or material/size not confirmed", outcome: "fail" },
  ];

  // ---- Shared column sets for table elements ---------------------------
  const WELD_COLUMNS = [{ key: "weld", label: "Complete weld", type: "boolean" }];
  const DISTANCE_COLUMNS = [
    // safetyLimit: a bar off its junction is unsafe whatever the rulebook,
    // so a failing distance shows red even with no sanctioning body set.
    { key: "distance", label: "Distance from junction (≤100mm/3.94in)", type: "length", compare: { op: "lte", value: 100 }, safetyLimit: true },
  ];
  // A car's manufacture year (vehicle_year, free text -- not the logbook
  // issue date used for grandfathering routing) parsed as best-effort
  // digits. Shared by anti_intrusion_present's recommendedIf below and
  // app.js's computeSafetyScoreRows (its own pre-2002 anti-intrusion-bar
  // recommendation row) -- duplicated as a function rather than shared
  // state since rules-data.js has no access to app.js's own getAnswer.
  function vehicleManufactureYear(getAnswer) {
    const m = /\b(19|20)\d{2}\b/.exec(getAnswer("vehicle_year").value || "");
    return m ? parseInt(m[0], 10) : null;
  }

  // ---- Merge helpers -------------------------------------------------
  // Applies a per-org patch object to the shared FIA base element list.
  // A patch may set/override any plain field, patch individual options by
  // id (optionOverrides), append new options (addOptions), patch table
  // columns by key (columnOverrides), or fully replace the tubing
  // sub-fields (tubing is always org-specific, never shared).
  // "Part N" as the app numbers it -- same order as app.js's PHASE_ORDER:
  // both apps open with a part ahead of the cage's own (the rollcage app's
  // Vehicle & pictures, the logbook app's Logbook information), so the
  // cage's parts are numbered one up; the logbook app's Logbook information
  // (internal phase 6) is its Part 1.
  const LOGBOOK_APP = !!(window.APP_CONFIG && window.APP_CONFIG.logbook);
  // The app's own getAnswer, handed over at startup (RULES_DATA.useAnswers)
  // -- lets an element's name/description follow the design picked (e.g.
  // "253-7" only for the X, not a single diagonal) via a getter, so every
  // place that reads elm.name/elm.description gets the right wording.
  let answerSource = () => ({ value: "" });
  // And its vehicle (RULES_DATA.useVehicle): the class picked (orgClass)
  // decides which of a body's rules apply (CTTC: roll cage A or B).
  let vehicleSource = () => ({});
  const answerOf = (id) => answerSource(id) || { value: "" };
  function isMainHoopX() { return /^253-7-/.test(answerOf("main_hoop_diagonals").value); }
  function isRoof12() { return /^253-12-/.test(answerOf("roof_bars").value); }
  function PART(n) { return "Part " + (LOGBOOK_APP && n === 6 ? 1 : n + 1); }

  function patchElements(base, patches) {
    return base.map((el) => {
      const p = patches[el.id];
      if (!p) return el;
      const out = Object.assign({}, el, p);
      if (p.optionOverrides) {
        out.options = el.options.map((o) => (p.optionOverrides[o.id] ? Object.assign({}, o, p.optionOverrides[o.id]) : o));
        delete out.optionOverrides;
      }
      if (p.addOptions) {
        out.options = out.options.concat(p.addOptions);
        delete out.addOptions;
      }
      if (p.columnOverrides) {
        out.columns = el.columns.map((c) => (p.columnOverrides[c.key] ? Object.assign({}, c, p.columnOverrides[c.key]) : c));
        delete out.columnOverrides;
      }
      return out;
    });
  }

  // Inserts org-specific elements that have no FIA-base counterpart right
  // after a named base element, preserving the base's category grouping.
  function insertElements(list, insertions) {
    const out = list.slice();
    insertions.forEach(({ after, element }) => {
      const idx = out.findIndex((e) => e.id === after);
      out.splice(idx + 1, 0, element);
    });
    return out;
  }

  // =====================================================================
  // Section 1. Vehicle description -- pure identification fields, not
  // scored (requirement: "informational" -> elementStatus returns
  // "neutral" immediately).
  // =====================================================================
  const SECTION_1_VEHICLE = [
    {
      id: "vehicle_description_notes",
      name: "Notes",
      category: "Logbook",
      requirement: "informational",
      reference: "",
      description: "",
      placeholder: "Notes for this vehicle (e.g. anything unusual about the identification info above)...",
      evaluationType: "longtext",
      visuallyVerifiable: false,
      hardFail: false,
    },
  ];

  // =====================================================================
  // Section 2. Base structure
  // =====================================================================

  // -- Cage Design --
  const SECTION_2_1_ANGLES = [
    // -- 1. Installation constraints -- shown first: whether the cage even
    // fits within the car's physical envelope (suspension points, cockpit
    // encroachment, windshield projection) is a precondition for
    // everything else in Part 3, not just another measurement among them.
    {
      id: "cage_within_suspension_points",
      safetyLimit: true, // red when violated, with or without a sanctioning body
      name: "Cage within suspension mounting points",
      category: "Installation constraints",
      hideNotes: true,
      requirement: "required",
      reference: "",
      description: "",
      evaluationType: "boolean",
      strictYesNo: true,
      yesNoLabels: ["Yes", "No"],
      visuallyVerifiable: true,
      diagram: "suspension-containment",
      hardFail: true,
    },
    {
      id: "installation_constraints",
      safetyLimit: true, // red when violated, with or without a sanctioning body
      name: "Installation constraints",
      category: "Installation constraints",
      requirement: "required",
      reference: "",
      description: "Dimensional limits controlling cockpit encroachment and windshield projection. A/B/C/H/E measured per Drawing 253-49; R1/R2 measured per Drawing 253-48.",
      diagram: "installation-constraints",
      evaluationType: "table",
      rows: [
        { id: "a", label: "A (≥300mm/11.8in)", compare: { op: "gte", value: 300 } },
        { id: "b", label: "B (≤250mm/9.85in)", compare: { op: "lte", value: 250 } },
        { id: "c", label: "C (≤300mm/11.8in)", compare: { op: "lte", value: 300 } },
        { id: "h", label: "H (door opening height)" },
        { id: "e", label: "E (≤0.5 H)", compare: { op: "lteFractionOfRow", fraction: 0.5, ofRow: "h" } },
        { id: "r1", label: "R1 (top projection through windshield ≤100mm)", compare: { op: "lte", value: 100 } },
        { id: "r2", label: "R2 (side projection through windshield ≤70mm)", compare: { op: "lte", value: 70 } },
      ],
      columns: [{ key: "value", label: "Value", type: "length" }],
      // One tick instead of measuring every dimension (see quickCheckDef).
      quickCheck: {
        label: "All dimensional limits below confirmed compliant (skip entering each dimension)",
        summary: "All dimensional limits confirmed compliant",
        report: "Confirmed compliant to all dimensional limits (quick-check)",
      },
      visuallyVerifiable: false,
      hardFail: true,
    },
    {
      id: "a_pillar_dimension_a",
      name: "253-15 Windscreen pillar reinforcement dimension A",
      category: "Installation constraints",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1.4",
      // ARA's stricter rule is only shown under ARA (see its patch below).
      description: "Requires 253-15 windscreen pillar reinforcement if dimension A exceeds 200mm.",
      diagram: "253-15-dimension-a",
      evaluationType: "numeric",
      unit: "mm",
      compare: { op: "gte", value: 0 },
      warnCompare: { op: "gt", value: 200 },
      warnMessage: "253-15 bar required",
      visuallyVerifiable: false,
      hardFail: false,
    },
    {
      id: "windshield_measurements",
      safetyLimit: true, // red when violated, with or without a sanctioning body
      name: "253-15 windscreen pillar reinforcement straightness and bend angle",
      category: "Installation constraints",
      requirement: "required",
      reference: "",
      // # sections (1 vs 2 piece) is already captured by a_pillar_reinforcement
      // in Part 1 -- not repeated here.
      description: "",
      // Shown in the dimension A card, below it (embedIn): both about the 253-15 bar.
      embedIn: "a_pillar_dimension_a",
      evaluationType: "table",
      rows: [{ id: "driver", label: "Driver" }, { id: "codriver", label: "Codriver" }],
      columns: [
        { key: "straight", label: "Straight in side view", type: "boolean", diagram: "253-15-straight" },
        { key: "bend_angle", label: "Bend angle (<20 degrees)", type: "number", compare: { op: "lt", value: 20 }, diagram: "253-15-bend-angle-only" },
      ],
      visuallyVerifiable: true,
      hardFail: true,
    },
    {
      id: "main_structure_layout",
      name: "Base structure layout",
      category: "Base structure layout",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.1",
      description: "",
      evaluationType: "choice",
      noCapture: true,
      // Shown in rows: the 3 FIA base layouts, then the half rollcage, then
      // any other design -- each option with its own description. All but
      // "Other design" include 2 backstays (asked only for "Other design").
      // A half rollcage has nothing in front, so everything that would
      // attach to a front structure (roof bars, door bars, 253-15, 253-25,
      // 253-31, roof corner gussets) is hidden rather than offered.
      optionRows: [{ id: "fia", label: "FIA base layouts" }, { id: "half", label: "Rollbar" }, { id: "other", label: "Other design" }],
      options: [
        { id: "253-1", row: "fia", label: "253-1: Main rollbar + front rollbar", detail: "Main rollbar + front rollbar + 2 longitudinal members + 2 backstays + 6 mounting feet", diagram: "253-1", outcome: "pass" },
        { id: "253-2", row: "fia", label: "253-2: Two lateral rollbars", detail: "2 full lateral rollbars + 2 transverse members + 2 backstays + 6 mounting feet", diagram: "253-2", outcome: "pass" },
        { id: "253-3", row: "fia", label: "253-3: Main rollbar + two lateral half rollbars", detail: "Main rollbar + 2 lateral half rollbars + 1 transverse member + 2 backstays + 6 mounting feet (the most common)", diagram: "253-3", outcome: "pass" },
        { id: "half-rollcage", row: "half", label: "Half rollcage / Rollbar only", detail: "Main rollbar + 2 backstays, nothing in front: no roof, door or windscreen pillar bars", diagram: "half-rollcage", outcome: "fail" },
        // A halo cage: the roof a U -- the windshield transverse bar and the 2
        // roof rails bent in one -- welded to the main rollbar at the rear,
        // with the 2 front pillars welded under its front corners. Banned:
        // modeled so such cages can be assessed (a large negative score).
        { id: "halo", row: "other", label: "Halo cage", detail: "Main rollbar + a halo (one tube bent in a U over the roof: the 2 roof rails, welded to the main rollbar at the rear, and a 90° bend at each front corner into the windshield bar) on 2 front pillars welded onto its sides behind the bends + 2 backstays + 6 mounting feet. A banned design.", diagram: "halo", note: "Halo cages are banned: the front pillars are only welded onto the halo's sides, so the front of the cage has no continuous hoop.", outcome: "fail" },
        { id: "none", row: "other", label: "Custom design", outcome: "fail" },
      ],
      tubing: null,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "No recognized base structure layout present.",
    },
    {
      id: "main_hoop_lean_angle",
      safetyLimit: true, // red when violated, with or without a sanctioning body
      name: "Main hoop leaning angle",
      category: "Main rollbar",
      hideNotes: true,
      requirement: "required",
      reference: "",
      description: "The design of the main rollbar has to be as straight as possible but it can lean up to 10 degrees of the vertical in any direction. Enter a positive angle if its top leans toward the front of the car, negative if toward the rear -- the 3D model tilts to match.",
      diagram: "lean-angle",
      evaluationType: "numeric",
      unit: "degrees",
      // Signed (see description), so the limit applies both ways.
      compare: { op: "between", min: -10, max: 10 },
      visuallyVerifiable: false,
      hardFail: true,
      hardFailMessage: "Main hoop leans more than 10 degrees from vertical.",
    },
    {
      id: "main_hoop_single_plane",
      name: "Main rollbar tube axis within one single plane",
      category: "Main rollbar",
      hideNotes: true,
      requirement: "required",
      reference: "",
      description: "",
      diagram: "single-plane",
      evaluationType: "boolean",
      strictYesNo: true,
      yesNoLabels: ["Compliant", "Not compliant"],
      visuallyVerifiable: true,
      hardFail: true,
    },
    {
      id: "main_hoop_bend_count",
      name: "Number of bends in the vertical part of the main rollbar",
      category: "Main rollbar",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.1",
      description: "The near-vertical part of the main rollbar (or the rear pillar of the lateral rollbar) must be as close as possible to the inner side panels of the bodyshell and must have no more than one bend.",
      evaluationType: "numeric",
      unit: "bends (max 1)",
      compare: { op: "lte", value: 1 },
      diagram: "main-hoop-bend",
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "More than one bend in the vertical part of the main rollbar.",
    },
    {
      id: "bend_radius_compliance",
      name: "Compliance of bend radius and stretch",
      category: "Cage Design",
      hideNotes: true,
      requirement: "required",
      reference: "See section 13. Tube bending cheat sheet",
      description: "Cage tubing can only be bent using a cold process. The diameter of the thinner part of the bend must be at least 90% of the tubing size, and the bend radius must be at least 3x the tube diameter. Shown per bar that's actually permitted to have a bend (see each bar's own bend-count/angle question above/below).",
      evaluationType: "table",
      diagram: "bend-radius",
      // No front rollbar or A-pillar bars on a half rollcage, and no
      // A-pillar bars without a 253-15.
      rows: (getAnswer) => [
        { id: "main_rollbar", label: "Main rollbar" },
        { id: "front_rollbar", label: "Front rollbar" },
        { id: "a_pillar_left", label: "A-pillar (253-15) — left" },
        { id: "a_pillar_right", label: "A-pillar (253-15) — right" },
      ].filter((r) => r.id === "main_rollbar" || (!isHalfRollcage(getAnswer)
        && !(r.id.indexOf("a_pillar_") === 0 && getAnswer("a_pillar_reinforcement").value === "none"))),
      columns: [{ key: "compliant", label: "Bend radius/stretch", type: "compliance" }],
      visuallyVerifiable: false,
      hardFail: true,
    },
    {
      id: "main_rollbar_present",
      name: "Main rollbar present",
      category: "Base structure layout",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.1",
      description: "",
      // 253-1/253-2/253-3 and a half rollcage all guarantee a main rollbar
      // by definition (each pre-selects "yes" here automatically -- see
      // the main_structure_layout choice handler), so this only needs
      // asking at all for a genuinely unidentified "Other design".
      showIf: { id: "main_structure_layout", equals: "none" },
      evaluationType: "boolean",
      strictYesNo: true,
      tubing: null,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "No main rollbar present.",
    },
    {
      id: "main_hoop_diagonals",
      name: "Main rollbar diagonal configuration",
      category: "Base structure layout",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1.1(a)",
      description: "New rally construction requires two diagonal members on the main rollbar in an X per Drawing 253-7 (members must be straight; removable joints allowed). Other configurations are captured here for identification -- e.g. a single diagonal may be permitted for road racing, and older configurations may be eligible for grandfathering.",
      // Only relevant when there's actually a main rollbar to put a
      // diagonal on: either the base structure was identified as one of
      // 253-1/253-2/253-3 (which always include one), or -- for an
      // unidentified/other structure -- "Main rollbar present" was
      // answered yes.
      showIf: { any: [
        { id: "main_rollbar_present", equals: "yes" },
        { id: "main_structure_layout", in: ["253-1", "253-2", "253-3", "halo"] },
      ] },
      evaluationType: "choice",
      // Like 253-9/253-12, which physical leg of the X is fabricated
      // continuous vs. cut into 2 half-bars meeting at the crossing isn't
      // fixed by the rule, so it's offered as 2 mirror-image options.
      // "-1" keeps "Main diagonal 1" (the top-right-originating leg)
      // continuous; "-2" mirrors it.
      options: [
        { id: "253-7-1", label: "253-7: X-configuration 1", diagram: "main-diag-3d-253-7-1", outcome: "pass" },
        { id: "253-7-2", label: "253-7: X-configuration 2", diagram: "main-diag-3d-253-7-2", outcome: "pass" },
        { id: "diag-left", label: "1 diagonal, top on left side", diagram: "main-diag-3d-diag-left", note: "A single diagonal does not satisfy FIA 253-7 for new rally construction. May be permitted for road racing, or eligible for grandfathering -- confirm with the applicable sanctioning body.", outcome: "fail" },
        { id: "diag-right", label: "1 diagonal, top on right side", diagram: "main-diag-3d-diag-right", note: "A single diagonal does not satisfy FIA 253-7 for new rally construction. May be permitted for road racing, or eligible for grandfathering -- confirm with the applicable sanctioning body.", outcome: "fail" },
        { id: "diag-horizontal", label: "1 horizontal bar", diagram: "main-diag-3d-diag-horizontal", note: "An older configuration -- does not satisfy FIA 253-7 for new rally construction. Flag for grandfathering review.", outcome: "fail" },
        { id: "diag-lower-half", label: "V-brace", diagram: "main-diag-3d-diag-lower-half", note: "An older configuration -- does not satisfy FIA 253-7 for new rally construction. Flag for grandfathering review.", outcome: "fail" },
        { id: "diag-v-center", label: "V bar in the center", diagram: "main-diag-3d-diag-v-center", note: "An older configuration -- does not satisfy FIA 253-7 for new rally construction. Flag for grandfathering review.", outcome: "fail" },
        { id: "none", label: "None present", diagram: "main-diag-3d-none", outcome: "fail" },
      ],
      tubing: null,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "253-7 X-diagonal missing on the main rollbar.",
    },
    {
      id: "lateral_rollbars_other",
      name: "Lateral rollbars",
      category: "Base structure layout",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.1",
      // "None (half rollcage)" used to live here as a 3rd option -- promoted
      // to its own first-class main_structure_layout choice ("Half rollcage
      // / Rollbar only") instead, so this question is only ever reached for
      // an "Other design" that DOES have some kind of lateral rollbars, and
      // only needs to say which style they follow.
      description: "",
      showIf: { id: "main_structure_layout", equals: "none" },
      evaluationType: "choice",
      options: [
        { id: "253-1", label: "253-1 style: laterals stop at the top of the windshield (no windshield transverse bar at the top)", outcome: "pass" },
        { id: "253-3", label: "253-3 style: laterals go all the way to the main rollbar", outcome: "pass" },
      ],
      tubing: null,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "No lateral rollbars present.",
    },
    {
      id: "transverse_member_253_3",
      name: "Transverse member",
      category: "Base structure layout",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.1",
      description: "Same transverse member as a 253-3 structure.",
      showIf: { id: "lateral_rollbars_other", equals: "253-3" },
      evaluationType: "boolean",
      strictYesNo: true,
      tubing: null,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "No transverse member present.",
    },
    {
      id: "transverse_members_253_1",
      name: "Transverse members",
      category: "Base structure layout",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.1",
      description: "",
      showIf: { id: "lateral_rollbars_other", equals: "253-1" },
      evaluationType: "choice",
      options: [
        { id: "3-bars", label: "3 bars (the 2 transverses of 253-1 + the transverse of 253-3)", outcome: "pass" },
        // NASA Rally Sport GRR Appendix B (grandfathering requirements) §2.1.
        { id: "halo", label: "Halo hoop aka MRC-4", outcome: "pass" },
      ],
      tubing: null,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "No transverse members present.",
    },
    {
      id: "transverse_member_welds",
      name: "253-3 transverse member welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "",
      showIf: { any: [
        { id: "main_structure_layout", in: ["253-1", "253-2", "253-3", "halo"] },
        { id: "transverse_member_253_3", equals: "yes" },
        { id: "transverse_members_253_1", in: ["3-bars", "halo"] },
      ] },
      evaluationType: "table",
      rows: [
        { id: "left", label: "253-3 transverse member -- left" },
        { id: "right", label: "253-3 transverse member -- right" },
      ],
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "backstays",
      name: "Backstays present",
      category: "Base structure layout",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.1",
      description: "Two backstays attached at roof level near the top outer bends of the main/lateral rollbar, running rearward, straight, and as close as possible to the inner side panels.",
      // 253-1/253-2/253-3 and a half rollcage all include 2 backstays by
      // definition -- "yes" for them (see syncImpliedAnswers in app.js), so
      // it's only asked for "Other design".
      showIf: { id: "main_structure_layout", equals: "none" },
      evaluationType: "boolean",
      tubing: null,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "Backstays missing.",
    },
    {
      id: "backstay_diagonals",
      name: "Backstay diagonal design",
      category: "Base structure layout",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1.1(b) and 8.3.2.2.1",
      description: "253-20 is the compulsory baseline. 253-21 (X-config) pairs with a 253-12 roof bar; 253-22 pairs with a 253-14 roof bar.",
      // No backstays, no backstay diagonal (its answer is cleared then --
      // see setAnswer).
      showIf: { id: "backstays", notEquals: "no" },
      evaluationType: "choice",
      // With backstays, none picked is none on the model: judged as "None
      // present" (see elementStatusByRules), not left to verify.
      unansweredAs: { value: "none", when: { id: "backstays", equals: "yes" } },
      // Like 253-7/253-9/253-12, which physical leg of the X is fabricated
      // continuous vs. cut into 2 half-bars isn't fixed by the rule, so
      // 253-21 is offered as 2 mirror-image options. "-1" keeps "Rear
      // diagonal 1" continuous; "-2" mirrors it.
      options: [
        { id: "253-20", label: "253-20: Single diagonal, top left", diagram: "backstay-diag-3d-253-20", outcome: "pass" },
        { id: "253-20-right", label: "253-20: Single diagonal, top right", diagram: "backstay-diag-3d-253-20-right", outcome: "pass" },
        { id: "253-21-1", label: "253-21: X-configuration 1", diagram: "backstay-diag-3d-253-21-1", outcome: "pass" },
        { id: "253-21-2", label: "253-21: X-configuration 2", diagram: "backstay-diag-3d-253-21-2", outcome: "pass" },
        { id: "253-22", label: "253-22: V (mandatory with roof bar 253-14)", diagram: "backstay-diag-3d-253-22", outcome: "pass" },
        { id: "none", label: "None present", diagram: "backstay-diag-3d-none", outcome: "fail" },
      ],
      tubing: null,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "No backstay diagonal present, or 253-14/253-22 pairing rule violated.",
    },
    {
      id: "backstay_angle",
      safetyLimit: true, // red when violated, with or without a sanctioning body
      name: "Backstay angle",
      category: "Backstay",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.1",
      description: "At least 30 degrees from vertical. The 3D model's backstays swing to the angle entered.",
      evaluationType: "numeric",
      unit: "degrees from vertical",
      compare: { op: "gte", value: 30 },
      diagram: "backstay-angle",
      visuallyVerifiable: false,
      hardFail: true,
      hardFailMessage: "Backstay angle from vertical is under 30 degrees.",
    },
    {
      id: "front_rollbar_angle",
      safetyLimit: true, // red when violated, with or without a sanctioning body
      name: "Front rollbar angle",
      category: "Front rollbar",
      hideNotes: true,
      requirement: "required",
      reference: "",
      description: "The lower part of the front pillar must be near-vertical, with no bends below where it ceases to follow the windscreen pillar, and a maximum angle of 10 degrees to the vertical towards the rear. Optionally, the upper part's angle (along the windscreen pillar), also from the vertical: no rule limits it. The 3D model's front laterals take the angles entered: the upright leg and the roof keep their shape and the pillar between them gets longer or shorter. A pillar laid back so far its top would pass the door bars' X stops there, lower -- the roof and the main rollbar come down to it, as on a low-roofed car.",
      evaluationType: "numeric",
      fields: [
        { key: "bend_count", label: "Number of bends below where it ceases to follow the windscreen pillar", unit: "bends", compare: { op: "lte", value: 0 } },
        { key: "angle", label: "Angle", unit: "degrees rearward", compare: { op: "between", min: 0, max: 10 } },
        // For the 3D model only (the bend in the front lateral); no rule on it.
        { key: "upper_angle", label: "Upper part angle, along the windscreen pillar (optional)", unit: "degrees rearward from vertical", optional: true },
      ],
      diagram: "front-rollbar-angle",
      visuallyVerifiable: false,
      hardFail: true,
    },
    {
      id: "front_feet_forward_of_rollbar",
      name: "Front mounting feet forward of foremost rollbar",
      category: "Front rollbar",
      hideNotes: true,
      requirement: "required",
      reference: "",
      description: "At the front mounting foot, the tube must not be rearward of the foremost point of the rollbar (excluding anti-intrusion bars).",
      evaluationType: "boolean",
      strictYesNo: true,
      yesNoLabels: ["Yes", "No"],
      diagram: "front-feet-forward",
      visuallyVerifiable: true,
      hardFail: true,
    },
  ];

  // -- 2.2. Mounting feet --
  // A half rollcage (main rollbar + backstays only) has no front structure
  // at all -- no front rollbar/laterals, transverse member, windscreen
  // pillar or front feet -- so nothing about them is asked.
  function isHalfRollcage(getAnswer) { return getAnswer("main_structure_layout").value === "half-rollcage"; }
  const NOT_HALF_ROLLCAGE = { id: "main_structure_layout", notEquals: "half-rollcage" };
  // Which feet a cage has: a half rollcage has none at the front.
  function withoutFrontFeet(rows) {
    return (getAnswer) => (isHalfRollcage(getAnswer) ? rows.filter((r) => !/^front_/.test(r.id)) : rows);
  }
  const MOUNTING_FEET_ROWS = [
    { id: "front_left", label: "Front left foot" },
    { id: "front_right", label: "Front right foot" },
    { id: "main_hoop_left", label: "Main hoop left foot" },
    { id: "main_hoop_right", label: "Main hoop right foot" },
    { id: "backstay_left", label: "Backstay left foot" },
    { id: "backstay_right", label: "Backstay right foot" },
  ];
  const SECTION_2_2_FEET = [
    {
      id: "mounting_feet_table",
      name: "Mounting feet welds",
      category: "Welds",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.6",
      description: "Minimum one mounting point per front-rollbar pillar, per lateral/half-lateral-rollbar pillar, per main-rollbar pillar, and per backstay (six total for the common 253-3 layout). Location is given from the driver's perspective (left is driver side in a LHD car). Design, bolted/welded, and plate size are captured in " + PART(1) + "/" + PART(2) + ".",
      evaluationType: "table",
      rows: withoutFrontFeet(MOUNTING_FEET_ROWS),
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "Fewer than the minimum mounting points, or feet not adequately reinforced.",
    },
    {
      id: "mounting_feet_tube_welds",
      name: "Tube-to-foot welds",
      category: "Welds",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.6",
      description: "The weld joining each pillar's own tube to its mounting foot plate -- a separate joint from the plate-to-chassis weld tracked above.",
      evaluationType: "table",
      rows: withoutFrontFeet(MOUNTING_FEET_ROWS),
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "A pillar not welded to its own mounting foot.",
    },
    {
      id: "lateral_main_hoop_welds",
      name: "Lateral-to-main-rollbar welds",
      category: "Welds",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.6",
      description: "The weld joining each lateral/half-rollbar's own top end to the main rollbar (253-3 layout) -- a separate joint from the lateral's base-to-foot weld tracked above.",
      evaluationType: "table",
      rows: [
        { id: "lateral_left", label: "Left lateral to main rollbar" },
        { id: "lateral_right", label: "Right lateral to main rollbar" },
      ],
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "A lateral not welded to the main rollbar.",
    },
    {
      id: "backstay_main_hoop_welds",
      name: "Backstay-to-main-rollbar welds",
      category: "Welds",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.6",
      description: "The weld joining each backstay's own top end to the main rollbar -- a separate joint from the backstay's base-to-foot weld tracked above.",
      evaluationType: "table",
      rows: [
        { id: "backstay_left", label: "Left backstay to main rollbar" },
        { id: "backstay_right", label: "Right backstay to main rollbar" },
      ],
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "A backstay not welded to the main rollbar.",
    },
  ];

  // -- 2.3. Tubing --
  // Door bar rows for the Tube classification table below vary by which
  // 253-9/10/11 design is currently selected -- each design is fabricated
  // from a different number/shape of tube pieces per side, and each piece
  // needs its own material/diameter/thickness verified independently (e.g.
  // 253-9's "2 bend bars" is 2 whole tubes per side, but "1 continuous + 2
  // half bars" is 3 pieces per side -- a continuous tube plus two half
  // tubes welded to it at the intersection). ids are prefixed per design so
  // switching designs never lets a stale answer from a different design's
  // tube silently carry over onto a same-named row.
  function doorBarTubeRowsForSide(doorVal, side) {
    const cap = side === "left" ? "Left" : "Right";
    if (isDoor9Bent(doorVal)) {
      return [
        { id: "d9bent_" + side + "_upper", label: "253-9: Door bar -- " + cap + " upper (bend bar)" },
        { id: "d9bent_" + side + "_lower", label: "253-9: Door bar -- " + cap + " lower (bend bar)" },
      ];
    }
    if (isDoor9Intersection(doorVal)) {
      return [
        { id: "d9x_" + side + "_continuous", label: "253-9: Door bar -- " + cap + " continuous bar" },
        { id: "d9x_" + side + "_upper_half", label: "253-9: Door bar -- " + cap + " upper half bar" },
        { id: "d9x_" + side + "_lower_half", label: "253-9: Door bar -- " + cap + " lower half bar" },
      ];
    }
    if (doorVal === "253-10") {
      return [
        { id: "d10_" + side + "_upper", label: "253-10: Door bar -- " + cap + " upper (top rail)" },
        { id: "d10_" + side + "_front", label: "253-10: Door bar -- " + cap + " front (V leg)" },
        { id: "d10_" + side + "_rear", label: "253-10: Door bar -- " + cap + " rear (V leg)" },
      ];
    }
    if (doorVal === "253-11") {
      return [{ id: "d11_" + side, label: "253-11: Door bar -- " + cap }];
    }
    if (doorVal === "253-8") {
      return [{ id: "d8_" + side, label: "253-8: Door bar -- " + cap }];
    }
    if (doorVal === "nascar") {
      // Reuses 253-10's top rail (1 tube per side) plus 2 new vertical bars
      // per side -- sill bar is tracked separately (its own row below), as
      // it is for every other design.
      return [
        { id: "nascar_" + side + "_upper", label: "Door bar -- " + cap + " upper (top rail)" },
        { id: "nascar_" + side + "_vertical1", label: "Door bar -- " + cap + " vertical 1" },
        { id: "nascar_" + side + "_vertical2", label: "Door bar -- " + cap + " vertical 2" },
      ];
    }
    if (doorVal === "single-bar") {
      return [{ id: "singlebar_" + side, label: "Door bar -- " + cap }];
    }
    return []; // "none" or unanswered -- nothing to classify yet
  }

  // Main rollbar diagonal (253-7) and backstay diagonal (253-21) rows: same
  // "1 continuous + 1 cut-in-2-half-bars" fabrication ambiguity as
  // 253-9/253-12, but here BOTH legs of the X are already their own
  // separate, complete meshes in the 3D model (nothing to band-split) -- so
  // this is purely a row-label change once the design says which leg is
  // continuous. The legacy/grandfathering configs (a single diagonal, an
  // older non-X layout) have no such ambiguity, so they keep the original
  // generic left/right rows.
  function mainDiagonalTubeRows(value) {
    if (value === "none") return []; // no diagonal -- nothing to classify
    if (value === "253-7-1" || value === "253-7-2") {
      return [
        { id: "main_diagonal_continuous", label: "253-7: Main rollbar diagonal -- Continuous" },
        { id: "main_diagonal_other", label: "253-7: Main rollbar diagonal -- Other (2 half bars, same spec)" },
      ];
    }
    // A single tube: one row, keeping the row id of the mesh it uses (see
    // mainDiagFileTubeRow / harnessBarTubeRow in app.js) so a spec entered
    // before stays put. Not 253-7, which is only the X.
    if (value === "diag-left") return [{ id: "main_diagonals_left", label: "Main rollbar diagonal (top on left side)" }];
    if (value === "diag-right") return [{ id: "main_diagonals_right", label: "Main rollbar diagonal (top on right side)" }];
    if (value === "diag-horizontal") return [{ id: "main_diagonals_left", label: "Main rollbar horizontal bar" }];
    if (value === "diag-lower-half") return [
      { id: "main_diagonals_left", label: "Main rollbar V-brace -- Left" },
      { id: "main_diagonals_right", label: "Main rollbar V-brace -- Right" },
    ];
    if (value === "diag-v-center") return [
      { id: "main_diagonals_left", label: "Main rollbar center V -- Left" },
      { id: "main_diagonals_right", label: "Main rollbar center V -- Right" },
    ];
    return [
      { id: "main_diagonals_left", label: "253-7: Main rollbar diagonal -- Left" },
      { id: "main_diagonals_right", label: "253-7: Main rollbar diagonal -- Right" },
    ];
  }
  function backstayDiagonalTubeRows(value) {
    if (value === "253-21-1" || value === "253-21-2") {
      return [
        { id: "backstay_diag_continuous", label: "253-21: Backstay diagonal -- Continuous" },
        { id: "backstay_diag_other", label: "253-21: Backstay diagonal -- Other (2 half bars, same spec)" },
      ];
    }
    // 253-20 is a single diagonal: its one tube keeps the row id of the
    // mesh it uses ("Rear diagonal 1" = left, "2" = right), so a tube spec
    // entered before stays put.
    if (value === "253-20") return [{ id: "backstay_diagonals_left", label: "253-20: Backstay diagonal" }];
    if (value === "253-20-right") return [{ id: "backstay_diagonals_right", label: "253-20: Backstay diagonal" }];
    if (value === "none") return [];
    return [
      { id: "backstay_diagonals_left", label: "Backstay diagonal -- Left" },
      { id: "backstay_diagonals_right", label: "Backstay diagonal -- Right" },
    ];
  }
  function rearLowerXTubeRows(value) {
    if (value === "253-19-1" || value === "253-19-2") {
      return [
        { id: "rear_lower_x_continuous", label: "253-19: Rear lower X -- Continuous" },
        { id: "rear_lower_x_other", label: "253-19: Rear lower X -- Other (2 half bars, same spec)" },
      ];
    }
    return []; // "none" or unanswered -- nothing to classify yet
  }

  // Roof bar rows vary the same way, but 253-12 is ONE shared X spanning the
  // whole roof (its two diagonal legs each run corner-to-corner, not two
  // independent per-side X's the way doors have) -- so there are only 2
  // physical tube pieces total, fabricated the same "1 continuous + 2 half
  // bars" way as 253-9: 1 continuous leg + the other leg cut into front/rear
  // half-tubes at the crossing point. 253-13/253-14 and the single-bar
  // designs keep the existing left/right/center split -- no fabrication
  // ambiguity has been raised for those.
  function roofBarTubeRows(roofVal) {
    if (roofVal === "253-12-1") {
      return [
        { id: "r12_continuous", label: "253-12: Roof bar -- Continuous bar" },
        { id: "r12_front_half", label: "253-12: Roof bar -- Front half bar" },
        { id: "r12_rear_half", label: "253-12: Roof bar -- Rear half bar" },
      ];
    }
    // "-2" (mirror build) doesn't have a verified front/rear split
    // threshold for "Roof bar 1" the way "-1" does for "Roof bar 2" (see
    // tubeRowSplitBand) -- so its own half-tube is one combined row for
    // now instead of guessing an unmeasured geometry threshold.
    if (roofVal === "253-12-2") {
      return [
        { id: "r12_continuous", label: "253-12: Roof bar -- Continuous bar" },
        { id: "r12_other", label: "253-12: Roof bar -- Other diagonal (front+rear half, unsplit)" },
      ];
    }
    if (roofVal === "253-13" || roofVal === "253-14") {
      return [
        { id: "roof_bars_left", label: roofVal + ": Roof bar -- Left" },
        { id: "roof_bars_right", label: roofVal + ": Roof bar -- Right" },
      ];
    }
    if (roofVal === "single-center") {
      return [{ id: "roof_bars_center", label: "Roof bar -- Center" }];
    }
    if (roofVal === "single-front-left") {
      return [{ id: "roof_bars_left", label: "Roof bar -- Left" }];
    }
    if (roofVal === "single-front-right") {
      return [{ id: "roof_bars_right", label: "Roof bar -- Right" }];
    }
    return []; // "none" or unanswered -- nothing to classify yet
  }

  // Front mounting feet only exist where there's actual front structure to
  // plant them on -- a half rollcage has nothing in front of the main
  // rollbar at all, so it's 4 feet instead of the usual 6. Any identified
  // structure (253-1/2/3) or an "Other design" (which always has SOME
  // lateral rollbars, by definition -- half rollcage is its own separate
  // main_structure_layout option now) still gets the front pair.
  function mountingFeetDesignRows(getAnswer) {
    const rows = [];
    if (getAnswer("main_structure_layout").value !== "half-rollcage") {
      rows.push({ id: "front_left", label: "Front left" }, { id: "front_right", label: "Front right" });
    }
    // A 253-55/56 multiplane rocker plate isn't an option at the rear
    // backstay feet.
    const backstayFootOptions = ["single_plane", "double_plane", "multiplane_box", "flat_curved", "none"];
    rows.push(
      { id: "main_hoop_left", label: "Main hoop left" },
      { id: "main_hoop_right", label: "Main hoop right" },
      { id: "backstay_left", label: "Backstay left", restrictOptionIds: backstayFootOptions },
      { id: "backstay_right", label: "Backstay right", restrictOptionIds: backstayFootOptions }
    );
    return rows;
  }
  const MOUNTING_FOOT_DESIGN_OPTIONS = [
    { id: "single_plane", label: "253-50/51/52: Single plane plate" },
    { id: "double_plane", label: "253-53: Double plane plate" },
    { id: "multiplane_box", label: "253-54: Multiplane box" },
    { id: "multiplane_rocker", label: "253-55/56: Multiplane rocker plate" },
    { id: "flat_curved", label: "253-57: Flat or curved plate" },
    // An explicit answer that the leg has no foot plate (a red flag in the
    // safety score), as opposed to "--", which just leaves the row unanswered.
    { id: "none", label: "None -- no mounting foot" },
  ];

  // The bend options are 253-9's 2 bend bars' one-piece gusset only
  // (onlyIfRestricted: offered just on a row that lists them).
  const GUSSET_DESIGN_OPTIONS = [
    { id: "", label: "None" },
    { id: "taco", label: "Taco" },
    { id: "single_plate", label: "Single plate" },
    { id: "bend_straight", label: "One piece, straight edges", onlyIfRestricted: true },
    { id: "bend_curved", label: "One piece, curved edges", onlyIfRestricted: true },
  ];

  // Gusset junctions -- only the ones that actually exist given what was
  // picked upstream (e.g. no door-bar gussets on a car with no door bars).
  // Only the 253-7 X designs have a diagonal crossing to gusset -- a single
  // diagonal, horizontal bar, V-brace or center V has no 253-7 junction.
  function hasMainHoopX(getAnswer) {
    const v = getAnswer("main_hoop_diagonals").value;
    return v === "253-7-1" || v === "253-7-2";
  }
  // Sides whose door bar never crosses the 253-15 windscreen pillar bar --
  // 253-11, a single bar, or no door bar at all. Such a side can only take
  // the 1-piece 253-15 build, and has no 253-15 side gusset.
  const DOOR_BARS_WITHOUT_A_PILLAR_JUNCTION = ["253-11", "single-bar", "none"];
  function aPillarNoJunctionSides(getAnswer) {
    return ["left", "right"].filter((s) => DOOR_BARS_WITHOUT_A_PILLAR_JUNCTION.indexOf(getAnswer("door_bars_" + s).value) !== -1);
  }
  // 253-15 can be built differently on each side: one side as 2 bars, the
  // other as 1 continuous bar. A side's own build from a_pillar_reinforcement's
  // answer: "continuous", "two_bars", "none", or "" (unanswered).
  const A_PILLAR_MIXED = {
    mixed_left_two: { left: "two_bars", right: "continuous" },
    mixed_right_two: { left: "continuous", right: "two_bars" },
  };
  function aPillarSideDesign(value, side) { return A_PILLAR_MIXED[value] ? A_PILLAR_MIXED[value][side] : value || ""; }
  window.A_PILLAR_SIDE_DESIGN = aPillarSideDesign;
  function gussetJunctionRows(getAnswer) {
    const rows = [];
    // 253-7's X-crossing has 4 possible gusset positions (left/right/
    // upper/lower) -- most cars only gusset one opposite pair, but some use
    // all 4, so all 4 are offered as independent rows rather than assuming
    // which pair applies.
    if (hasMainHoopX(getAnswer)) {
      rows.push(
        { id: "main_hoop_diag_left", label: "253-7: Main rollbar diagonal gusset - left" },
        { id: "main_hoop_diag_right", label: "253-7: Main rollbar diagonal gusset - right" },
        { id: "main_hoop_diag_upper", label: "253-7: Main rollbar diagonal gusset - upper" },
        { id: "main_hoop_diag_lower", label: "253-7: Main rollbar diagonal gusset - lower" }
      );
    }
    // Only the 253-21 X-configuration backstay diagonal needs its own
    // gusset (at the diagonal brace's own crossing/junction, not the
    // backstay tubes themselves) -- the 253-20 (single diagonal) and
    // 253-22 (V) designs don't. Same 4-position pattern as 253-7.
    if (getAnswer("backstay_diagonals").value === "253-21-1" || getAnswer("backstay_diagonals").value === "253-21-2") {
      rows.push(
        { id: "backstay_diag_left", label: "253-21: Backstay diagonal - left" },
        { id: "backstay_diag_right", label: "253-21: Backstay diagonal - right" },
        { id: "backstay_diag_upper", label: "253-21: Backstay diagonal - upper" },
        { id: "backstay_diag_lower", label: "253-21: Backstay diagonal - lower" }
      );
    }
    // Same 4-position pattern as 253-7, just left/right/front/rear instead
    // of left/right/upper/lower. Only the 253-12 roof bar design needs this
    // gusset -- 253-14, 253-13, and the single-bar variants don't.
    if (getAnswer("roof_bars").value === "253-12-1" || getAnswer("roof_bars").value === "253-12-2") {
      rows.push(
        { id: "roof_left", label: "253-12: Roof bar junction gusset - left" },
        { id: "roof_right", label: "253-12: Roof bar junction gusset - right" },
        { id: "roof_front", label: "253-12: Roof bar junction gusset - front" },
        { id: "roof_rear", label: "253-12: Roof bar junction gusset - rear" }
      );
    }
    // Only the 253-9 (X-bar) designs need this gusset -- 253-10, 253-11,
    // NASCAR, and the single-bar variant don't. Left and right are gated
    // independently since the design can now differ side to side.
    function isDoor9(v) { return v === "253-9-intersection-1" || v === "253-9-intersection-2" || isDoor9Bent(v); }
    // The X crossing of a 253-9 "1 continuous bar + 2 half bars" door bar
    // can instead be gusseted in its upper and lower angles (same
    // opposite-pair choice as 253-7's crossing -- see gussetRowGroups).
    // The "2 bend bars" build has no crossing, so only front/rear there.
    function doorXUpperLowerRows(side) {
      return [
        { id: "door_upper_" + side, label: "253-9: Door bar junction gusset - upper " + side },
        { id: "door_lower_" + side, label: "253-9: Door bar junction gusset - lower " + side },
      ];
    }
    // Front and rear door-bar junctions are gusseted separately (2 per
    // side) -- even for a 253-9 "2 bend bars" design, which might really
    // only need one combined gusset in practice; captured as 2 separate
    // rows for now regardless, since that design-specific exception needs
    // its own rule to be worked out later.
    // The 2 bend bars instead take ONE gusset welded between them around
    // the bend(s), with straight or curved (cut-out) ends.
    ["left", "right"].forEach((side) => {
      const v = getAnswer("door_bars_" + side).value;
      if (isDoor9Bent(v)) {
        rows.push({ id: "door_bend_" + side, label: "253-9: Door bar gusset between the 2 bend bars - " + side, restrictOptionIds: ["bend_straight", "bend_curved"] });
        return;
      }
      if (!isDoor9(v)) return;
      rows.push(
        { id: "door_front_" + side, label: "253-9: Door bar junction gusset - front " + side },
        { id: "door_rear_" + side, label: "253-9: Door bar junction gusset - rear " + side }
      );
      if (isDoor9Intersection(v)) rows.push(...doorXUpperLowerRows(side));
    });
    // Lateral-to-A-pillar gusset -- bracing the front lateral to the body's
    // A-pillar, one per side. Independent of 253-15 (the windscreen pillar
    // reinforcement bar), so it only needs a front lateral to exist -- i.e.
    // any layout except a half rollcage. Always a single plate.
    const layout = getAnswer("main_structure_layout").value;
    if (layout && layout !== "half-rollcage") {
      rows.push(
        { id: "a_pillar_left", label: "Lateral to A-pillar gusset - left", restrictOptionIds: ["single_plate"] },
        { id: "a_pillar_right", label: "Lateral to A-pillar gusset - right", restrictOptionIds: ["single_plate"] }
      );
    }
    // B-pillar gusset -- bracing the main rollbar's side leg to the B-pillar,
    // one per side. Optional (not an FIA-required junction), so "None" is a
    // legitimate final answer here rather than a blank still to verify.
    // Same main-rollbar-exists gate as main_hoop_diagonals' own showIf.
    if (getAnswer("main_rollbar_present").value === "yes" || ["253-1", "253-2", "253-3", "halo"].indexOf(layout) !== -1) {
      rows.push(
        { id: "b_pillar_left", label: "B-pillar gusset - left", optional: true },
        { id: "b_pillar_right", label: "B-pillar gusset - right", optional: true }
      );
    }
    const aPillarValue = getAnswer("a_pillar_reinforcement").value;
    // The 2 side gussets only apply to a side built as a single continuous
    // bar of 253-15 -- a 2-bar side (split to meet the door bar) gets its own
    // 4-gusset set instead (below). Always a taco. None on a side whose door
    // bar doesn't cross the pillar bar (253-11, single bar, no door bar) --
    // there's no junction there to gusset.
    const noJunction = aPillarNoJunctionSides(getAnswer);
    ["left", "right"].forEach((side) => {
      if (aPillarSideDesign(aPillarValue, side) === "continuous" && noJunction.indexOf(side) === -1) {
        rows.push({ id: "a_pillar_side_" + side, label: "253-15: Windshield pillar reinforcement side gusset - " + side, restrictOptionIds: ["taco"] });
      }
    });
    // A 2-bar side of 253-15 -- 4 gussets (upper/lower x front/rear) at the
    // junctions where the split bar meets the door bar. Always a taco.
    ["left", "right"].forEach((side) => {
      if (aPillarSideDesign(aPillarValue, side) !== "two_bars") return;
      ["upper_front", "upper_rear", "lower_front", "lower_rear"].forEach((pos) => {
        rows.push({ id: "a_pillar_2pc_" + side + "_" + pos, label: "253-15: Windshield pillar reinforcement 2-piece gusset - " + side + " " + pos.replace("_", " "), restrictOptionIds: ["taco"] });
      });
    });
    // 253-15's top gusset: optional (on some homologated cages), in the
    // narrow angle between 253-15 and the front lateral where they meet at
    // the top -- "None" is a final answer, with no penalty.
    ["left", "right"].forEach((side) => {
      if (aPillarSideDesign(aPillarValue, side) === "none" || !aPillarValue || aPillarValue === "none") return;
      rows.push({ id: "a_pillar_top_" + side, label: "253-15: Windshield pillar reinforcement to lateral gusset (top) - " + side, optional: true });
    });
    // 253-14's V bars: optional gussets at each bar's front end, one to the
    // windscreen transverse member and one to the lateral -- "None" is a
    // final answer, with no penalty.
    if (getAnswer("roof_bars").value === "253-14") {
      ["left", "right"].forEach((side) => rows.push(
        { id: "roof_14_transverse_" + side, label: "253-14: Roof bar to windscreen transverse member gusset - " + side, optional: true },
        { id: "roof_14_lateral_" + side, label: "253-14: Roof bar to lateral gusset - " + side, optional: true }
      ));
    }
    const rearLowerXVal = getAnswer("rear_lower_x_present").value;
    if (rearLowerXVal === "253-19-1" || rearLowerXVal === "253-19-2") {
      // 4 positions at the crossing -- a left/right or a front/rear pair --
      // all optional: "None" is a final answer, with no penalty.
      ["left", "right", "front", "rear"].forEach((pos) => rows.push({ id: "rear_lower_x_" + pos, label: "253-19: Rear lower X junction - " + pos, optional: true }));
    }
    return rows;
  }

  // Some of the position groups above only need ONE of a few valid
  // combinations gusseted, not every position -- e.g. 253-7's X-crossing is
  // satisfied by EITHER the left+right pair OR the upper+lower pair
  // (opposite corners of the X, not any 2 of the 4), and 253-15's 2-piece
  // build needs at least one upper gusset (front OR rear) AND at least one
  // lower gusset (front OR rear) per side. GUSSET_DESIGN_OPTIONS' "None" is
  // the same id ("") as an unanswered cell (see gusset_dimensions' rows()
  // comment above), so a flat "every row must have a real value" check
  // can't tell a deliberate, valid "None" here apart from "not looked at
  // yet" -- this lets the OTHER rows in a satisfied group stay blank
  // without showing as needing verification, whichever of the two that
  // blank actually means. Read by tableCellStatus's radio-column check in
  // app.js; each group's `rows` lists every position it covers, `anyOf`
  // lists the valid fully-filled combinations that satisfy it.
  function gussetRowGroups(getAnswer) {
    const groups = [];
    function xGroup(prefix, secondPairSuffixes) {
      const a = prefix + "_left", b = prefix + "_right", c = prefix + secondPairSuffixes[0], d = prefix + secondPairSuffixes[1];
      groups.push({ rows: [a, b, c, d], anyOf: [[a, b], [c, d]] });
    }
    if (hasMainHoopX(getAnswer)) xGroup("main_hoop_diag", ["_upper", "_lower"]);
    ["left", "right"].forEach((side) => {
      if (!isDoor9Intersection(getAnswer("door_bars_" + side).value)) return;
      const f = "door_front_" + side, r = "door_rear_" + side, u = "door_upper_" + side, l = "door_lower_" + side;
      groups.push({ rows: [f, r, u, l], anyOf: [[f, r], [u, l]] });
    });
    if (getAnswer("backstay_diagonals").value === "253-21-1" || getAnswer("backstay_diagonals").value === "253-21-2") xGroup("backstay_diag", ["_upper", "_lower"]);
    if (getAnswer("roof_bars").value === "253-12-1" || getAnswer("roof_bars").value === "253-12-2") xGroup("roof", ["_front", "_rear"]);
    if (getAnswer("rear_lower_x_present").value === "253-19-1" || getAnswer("rear_lower_x_present").value === "253-19-2") xGroup("rear_lower_x", ["_front", "_rear"]);
    {
      ["left", "right"].forEach((side) => {
        if (aPillarSideDesign(getAnswer("a_pillar_reinforcement").value, side) !== "two_bars") return;
        const upperFront = "a_pillar_2pc_" + side + "_upper_front", upperRear = "a_pillar_2pc_" + side + "_upper_rear";
        const lowerFront = "a_pillar_2pc_" + side + "_lower_front", lowerRear = "a_pillar_2pc_" + side + "_lower_rear";
        groups.push({ rows: [upperFront, upperRear], anyOf: [[upperFront], [upperRear]] });
        groups.push({ rows: [lowerFront, lowerRear], anyOf: [[lowerFront], [lowerRear]] });
      });
    }
    return groups;
  }

  // 253-15's own taco gussets (the side gusset on a continuous build, and
  // all 8 of the 2-piece build's) have no corner-cutout/hole feature at
  // all, unlike the bigger structural taco gussets elsewhere (253-7/
  // 253-12/253-9 crossings) -- used by gusset_dimensions' own rows() to
  // mark those 2 columns not applicable for these specific locations.
  const GUSSETS_WITHOUT_CORNER_HOLE = new Set([
    "a_pillar_side_left", "a_pillar_side_right",
    "a_pillar_2pc_left_upper_front", "a_pillar_2pc_left_upper_rear", "a_pillar_2pc_left_lower_front", "a_pillar_2pc_left_lower_rear",
    "a_pillar_2pc_right_upper_front", "a_pillar_2pc_right_upper_rear", "a_pillar_2pc_right_lower_front", "a_pillar_2pc_right_lower_rear",
    "a_pillar_top_left", "a_pillar_top_right",
  ]);

  // Maps a gusset_dimensions row to the tubing_bar_classification row id(s)
  // of the tube(s) it actually joins -- reuses the exact same design-
  // branching functions tubing_bar_classification's own rows are built
  // from, so this can never point at a row id that design doesn't
  // currently have. Lets app.js look up each junction's real, user-entered
  // tube diameter(s) (via primary_tubing/secondary_tubing) instead of
  // guessing a "primary vs secondary" family from the row id alone -- e.g.
  // the 253-21 backstay diagonal and 253-19 rear lower X aren't fixed to
  // either family, they're independently classified per car.
  function gussetRowTubeRowIds(gussetRowId, getAnswer) {
    if (gussetRowId.indexOf("main_hoop_diag_") === 0) {
      return mainDiagonalTubeRows(getAnswer("main_hoop_diagonals").value).map((r) => r.id);
    }
    if (gussetRowId.indexOf("backstay_diag_") === 0) {
      return backstayDiagonalTubeRows(getAnswer("backstay_diagonals").value).map((r) => r.id);
    }
    if (gussetRowId.indexOf("roof_") === 0) {
      return roofBarTubeRows(getAnswer("roof_bars").value).map((r) => r.id);
    }
    if (/^door_(front|rear|upper|lower|bend)_left$/.test(gussetRowId)) {
      return doorBarTubeRowsForSide(getAnswer("door_bars_left").value, "left").map((r) => r.id);
    }
    if (/^door_(front|rear|upper|lower|bend)_right$/.test(gussetRowId)) {
      return doorBarTubeRowsForSide(getAnswer("door_bars_right").value, "right").map((r) => r.id);
    }
    // Lateral-to-A-pillar gusset -- ties the front lateral to the body, no
    // second tube (independent of the 253-15 bar).
    if (gussetRowId === "a_pillar_left") return ["front_laterals_left"];
    if (gussetRowId === "a_pillar_right") return ["front_laterals_right"];
    // B-pillar gusset -- ties the main rollbar to the body, no second tube.
    if (gussetRowId === "b_pillar_left" || gussetRowId === "b_pillar_right") return ["main_rollbar"];
    // 253-15's own side/2-piece gussets -- the A-pillar reinforcement tube
    // meeting that side's door bar.
    if (gussetRowId === "a_pillar_side_left" || gussetRowId.indexOf("a_pillar_2pc_left") === 0) {
      return ["a_pillar_left"].concat(doorBarTubeRowsForSide(getAnswer("door_bars_left").value, "left").map((r) => r.id));
    }
    if (gussetRowId === "a_pillar_side_right" || gussetRowId.indexOf("a_pillar_2pc_right") === 0) {
      return ["a_pillar_right"].concat(doorBarTubeRowsForSide(getAnswer("door_bars_right").value, "right").map((r) => r.id));
    }
    // 253-15's top gusset: 253-15 and the front lateral.
    if (gussetRowId === "a_pillar_top_left") return ["a_pillar_left", "front_laterals_left"];
    if (gussetRowId === "a_pillar_top_right") return ["a_pillar_right", "front_laterals_right"];
    if (gussetRowId.indexOf("rear_lower_x_") === 0) {
      return rearLowerXTubeRows(getAnswer("rear_lower_x_present").value).map((r) => r.id);
    }
    return [];
  }

  // 253-31's build (temple bar / windshield reinforcement): an extraFields
  // choice on its card -- unanswered reads as a tube (as before).
  function build31Field(kind) {
    const opt = (id, label) => ({ id, label, diagram: "253-31-" + kind + "-form-" + id, outcome: "pass" });
    return { key: "build", label: "Built as", type: "choice", requirement: "recommended", showIf: { in: ["left", "right", "both"] },
      options: [opt("tube", "Tube"), opt("taco", "Taco gusset (bent sheet metal)"), opt("single_plate", "Single plate")] };
  }
  const build31 = (getAnswer, id) => (getAnswer(id).extra || {}).build || "tube";
  // The 253-31 gussets present (built as a taco or a single plate), one row each.
  function reinforcement31GussetRows(getAnswer) {
    const rows = [];
    [["temple_bar_present", "temple", "Temple"], ["windshield_reinforcement_present", "windshield", "Windshield"]].forEach(([id, kind, name]) => {
      const build = build31(getAnswer, id);
      if (build === "tube") return;
      sideRows(getAnswer(id).value).forEach((s) => rows.push(Object.assign(
        { id: kind + "_31_" + s.id, label: "253-31: " + name + " " + (build === "taco" ? "taco gusset" : "single plate") + " -- " + s.label },
        build === "single_plate" ? { notApplicableColumns: ["hole_diameter"] } : {})));
    });
    return rows;
  }

  // The dash bar card (dash_bar_present): the dash bar -- the car's OEM one
  // ("no", as answered before this card had more options) or a 253-29
  // ("yes") -- and/or the transverse X ahead of it, from the top of each
  // side's front door bars to the front of the other side's 253-25 (the
  // upper strut tower attachment point), configuration 1 or 2: which of its
  // 2 bars is continuous (1: the one from the left door bars).
  const DASH_BAR_OPTIONS = (() => {
    const x = (n) => "transverse-" + n;
    const opt = (id, row, label, outcome) => ({ id, row, label, diagram: "dash-" + id, outcome: outcome || "pass" });
    return [
      opt("no", "dash", "OEM dash bar"),
      opt("yes", "dash", "253-29: Dash bar"),
      // (the cage not tied to any dash bar: a Frog Safety score penalty)
      opt("none", "dash", "None: the cage isn't tied to a dash bar", "fail"),
      opt(x(1), "x", "Transverse X, configuration 1"),
      opt(x(2), "x", "Transverse X, configuration 2"),
      opt("oem-" + x(1), "oem-x", "OEM dash bar + transverse X, configuration 1"),
      opt("oem-" + x(2), "oem-x", "OEM dash bar + transverse X, configuration 2"),
      opt("253-29-" + x(1), "29-x", "253-29 + transverse X, configuration 1"),
      opt("253-29-" + x(2), "29-x", "253-29 + transverse X, configuration 2"),
    ];
  })();
  // A dash bar answer's parts: { dash: "oem" | "253-29" | null, x: "1" | "2" | null }.
  function dashBarParts(v) {
    v = v || "";
    const dash = v === "yes" || v.indexOf("253-29-") === 0 ? "253-29" : v === "no" || v.indexOf("oem-") === 0 ? "oem" : null;
    const m = /transverse-(\d)$/.exec(v);
    return { dash, x: m ? m[1] : null };
  }
  const DASH_253_29 = DASH_BAR_OPTIONS.map((o) => o.id).filter((id) => dashBarParts(id).dash === "253-29");
  const DASH_X = DASH_BAR_OPTIONS.map((o) => o.id).filter((id) => dashBarParts(id).x);

  const SECTION_2_3_TUBING = [
    {
      id: "primary_tubing",
      name: "Primary tubing",
      category: "Tubing",
      requirement: "required",
      reference: TUBING_REF,
      description: "Material / diameter / thickness used for the main structure -- main rollbar, laterals, transverse member(s), backstays, and main rollbar diagonals (253-7). Usually 1.75\".",
      evaluationType: "tubing3solo",
      requirements: NASA_PRIMARY_REQ,
      visuallyVerifiable: false,
      hardFail: true,
      hideNotes: true,
      hideVisualFlag: true,
    },
    {
      id: "secondary_tubing",
      name: "Secondary tubing",
      category: "Tubing",
      requirement: "required",
      reference: TUBING_REF,
      description: "Material / diameter / thickness used for the optional/secondary bars -- roof bars, door bars, sill bar, A-pillar reinforcement, harness bar, rear reinforcements, dash bar. Usually 1.50\".",
      evaluationType: "tubing3solo",
      requirements: NASA_SECONDARY_REQ,
      visuallyVerifiable: false,
      hardFail: true,
      hideNotes: true,
      hideVisualFlag: true,
    },
    {
      id: "tubing_bar_classification",
      name: "Tube specifications",
      category: "Tubing",
      requirement: "required",
      reference: "",
      description: "For each bar visible in the 3D model, indicate whether it uses the primary or secondary tubing spec above. Left/right are listed separately so both bars get checked, not just one per pair. Door bar rows also split into each individual tube or half-tube piece for whichever design is currently selected.",
      evaluationType: "table",
      // A function instead of a plain array: the door-bar rows depend on
      // which 253-9/10/11 design is currently selected (see
      // doorBarTubeRows() above) -- app.js's resolveRows() calls this with
      // its own getAnswer whenever it needs the current row list.
      // Every optional bar below is gated on the SAME Part 1 "present"
      // answer (and, for temple bar / windshield reinforcement, the same
      // left/right/both side choice via sideRows()) that its own weld
      // table already uses -- a bar marked "not present"/"none" in Part 1
      // shouldn't still ask for a tube spec here.
      rows: (getAnswer) => {
        const half = isHalfRollcage(getAnswer);
        const rows = [
          { id: "main_rollbar", label: "Main rollbar" },
          ...(half ? [] : [
            { id: "front_laterals_left", label: "Front / lateral rollbar -- Left" },
            { id: "front_laterals_right", label: "Front / lateral rollbar -- Right" },
            { id: "transverse_member", label: "Transverse member(s)" },
          ]),
          { id: "backstays_left", label: "Backstay -- Left" },
          { id: "backstays_right", label: "Backstay -- Right" },
          ...backstayDiagonalTubeRows(getAnswer("backstay_diagonals").value),
          ...mainDiagonalTubeRows(getAnswer("main_hoop_diagonals").value),
          ...roofBarTubeRows(getAnswer("roof_bars").value),
          ...doorBarTubeRowsForSide(getAnswer("door_bars_left").value, "left"),
          ...doorBarTubeRowsForSide(getAnswer("door_bars_right").value, "right"),
        ];
        if (getAnswer("door_bars_left").extra.sill_bar === "yes") rows.push({ id: "sill_bar_left", label: "Sill bar -- Left" });
        if (getAnswer("door_bars_right").extra.sill_bar === "yes") rows.push({ id: "sill_bar_right", label: "Sill bar -- Right" });
        if (!half && getAnswer("a_pillar_reinforcement").value !== "none") {
          rows.push(
            { id: "a_pillar_left", label: "253-15: A-pillar reinforcement -- Left" },
            { id: "a_pillar_right", label: "253-15: A-pillar reinforcement -- Right" }
          );
        }
        const harnessVal = getAnswer("harness_bar_present").value;
        if (harnessVal === "253-26-27" || harnessVal === "253-28-66") {
          rows.push({ id: "harness_bar", label: "253-26/27, 253-28/66: Harness bar" });
        }
        if (["upper", "lower", "both"].includes(getAnswer("rear_lateral_reinforcement_present").value)) {
          rows.push({ id: "rear_lateral_left", label: "253-17: Rear lateral reinforcement -- Left" }, { id: "rear_lateral_right", label: "253-17: Rear lateral reinforcement -- Right" });
        }
        if (getAnswer("rear_transversal_present").value === "yes") {
          rows.push({ id: "rear_transversal", label: "253-18: Rear transversal reinforcement" });
        }
        rows.push(...rearLowerXTubeRows(getAnswer("rear_lower_x_present").value));
        if (getAnswer("anti_intrusion_present").value === "yes") {
          rows.push(
            { id: "anti_intrusion_left_upper", label: "253-25: Anti-intrusion -- Left upper" },
            { id: "anti_intrusion_left_lower", label: "253-25: Anti-intrusion -- Left lower" },
            { id: "anti_intrusion_right_upper", label: "253-25: Anti-intrusion -- Right upper" },
            { id: "anti_intrusion_right_lower", label: "253-25: Anti-intrusion -- Right lower" }
          );
        }
        const dash = dashBarParts(getAnswer("dash_bar_present").value);
        if (dash.dash === "253-29") rows.push({ id: "dash_bar", label: "253-29: Dash bar" });
        // (The OEM dash bar is the car's own: no cage tube to classify.)
        if (dash.x) {
          rows.push({ id: "transverse_x_continuous", label: "Transverse bars: continuous bar" }, { id: "transverse_x_other", label: "Transverse bars: 2 half bars" });
        }
        if (getAnswer("lower_main_hoop_bar_present").value === "yes") {
          rows.push({ id: "lower_main_hoop_bar", label: "253-30: Lower main hoop bar" });
        }
        const sidePicked = (id) => ["left", "right", "both"].includes(getAnswer(id).value);
        // (A 253-31 built as a taco gusset has no tube to classify.)
        if (sidePicked("temple_bar_present") && build31(getAnswer, "temple_bar_present") === "tube") {
          sideRows(getAnswer("temple_bar_present").value).forEach((s) => rows.push({ id: "temple_bar_" + s.id, label: "253-31: Temple bar -- " + s.label }));
        }
        if (sidePicked("windshield_reinforcement_present") && build31(getAnswer, "windshield_reinforcement_present") === "tube") {
          sideRows(getAnswer("windshield_reinforcement_present").value).forEach((s) => rows.push({ id: "windshield_reinforcement_" + s.id, label: "253-31: Windshield reinforcement -- " + s.label }));
        }
        if (sidePicked("front_pillar_reinforcement_present") && getAnswer("a_pillar_reinforcement").value !== "none") {
          sideRows(getAnswer("front_pillar_reinforcement_present").value).forEach((s) => rows.push({ id: "front_pillar_reinforcement_" + s.id, label: "253-33: Front pillar reinforcement -- " + s.label }));
        }
        return rows;
      },
      columns: [
        { key: "spec", label: "Tubing spec", type: "radio", options: [{ id: "primary", label: "Primary" }, { id: "secondary", label: "Secondary" }] },
      ],
      visuallyVerifiable: false,
      hardFail: false,
    },
  ];

  // -- Mounting feet (sizing) -- design/bolted-or-welded live in Part 1
  // (mounting_feet_design); this is just the physical measurements, same
  // capture-only spirit as the rest of Part 2.
  const SECTION_2_4_MOUNTING_FEET = [
    {
      id: "mounting_feet_material",
      name: "Mounting feet material and thickness",
      category: "Mounting feet",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.6",
      description: "Assumes all mounting feet use the same plate material and thickness. FIA minimum thickness is 3mm/0.118\".",
      evaluationType: "plateSolo",
      visuallyVerifiable: false,
      hardFail: true,
    },
    {
      id: "mounting_feet_size",
      name: "Mounting plate size",
      category: "Mounting feet",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.6",
      description: "Minimum 120cm²/18.6in² per front or main-hoop foot, 60cm²/9.3in² per backstay foot.",
      evaluationType: "table",
      rows: (getAnswer) => mountingFeetDesignRows(getAnswer),
      columns: [{ key: "size", label: "Plate size", type: "area" }],
      // One tick instead of measuring every plate (see quickCheckDef).
      quickCheck: {
        label: "All mounting plates compliant to minimum requirements (skip entering each plate size)",
        summary: "All plates confirmed compliant",
        report: "Confirmed compliant to minimum requirements (quick-check)",
      },
      visuallyVerifiable: false,
      hardFail: true,
    },
  ];

  const SECTION_2_BASE_STRUCTURE = [].concat(SECTION_2_1_ANGLES, SECTION_2_2_FEET, SECTION_2_3_TUBING, SECTION_2_4_MOUNTING_FEET, [
    {
      id: "main_structure_construction",
      name: "Main structure construction quality",
      category: "Cage Design",
      hideNotes: true,
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.1",
      description: "Rollbars formed in one piece without joints, smooth and even (no ripples/cracks), cold-bent.",
      evaluationType: "boolean",
      yesNoLabels: ["Compliant", "Not compliant"],
      visuallyVerifiable: true,
      hardFail: false,
    },
  ]);

  // =====================================================================
  // Section 3. Main rollbar diagonals (253-7)
  // =====================================================================
  // Which ends a main rollbar diagonal design actually has: both legs of
  // the 253-7 X, or just the one bar of a single diagonal ("top on right"
  // runs from the right backstay junction down to the left foot). The
  // other designs (horizontal bar, V-braces) have no diagonal ends at all.
  const MAIN_DIAG_ROWS = {
    foot_left: "foot left", foot_right: "foot right", backstay_left: "backstay left", backstay_right: "backstay right",
  };
  const MAIN_DIAG_END_IDS = {
    "253-7-1": ["foot_left", "foot_right", "backstay_left", "backstay_right"],
    "253-7-2": ["foot_left", "foot_right", "backstay_left", "backstay_right"],
    "diag-right": ["foot_left", "backstay_right"],
    "diag-left": ["backstay_left", "foot_right"],
  };
  const MAIN_DIAG_WITH_ENDS = Object.keys(MAIN_DIAG_END_IDS);
  // "253-7" only names the X -- a single diagonal is just "Main diagonal".
  function mainDiagEndRows(getAnswer) {
    const v = getAnswer("main_hoop_diagonals").value;
    const prefix = /^253-7-/.test(v) ? "253-7 main diagonal -- " : "Main diagonal -- ";
    return (MAIN_DIAG_END_IDS[v] || []).map((id) => ({ id, label: prefix + MAIN_DIAG_ROWS[id] }));
  }
  const SECTION_3_MAIN_DIAGONALS = [
    {
      id: "backstay_distance_upper_laterals",
      name: "Backstay-to-lateral junction distances",
      category: "Bar junction distances",
      hideNotes: true,
      requirement: "required",
      reference: "",
      description: "Rear backstays must attach within 100mm of the upper laterals.",
      evaluationType: "table",
      rows: [
        { id: "left", label: "Left backstay -- to left lateral" },
        { id: "right", label: "Right backstay -- to right lateral" },
      ],
      columns: DISTANCE_COLUMNS,
      distanceQuickCheck: true,
      visuallyVerifiable: true,
      hardFail: true,
    },
    // A halo cage's front pillars, moved along the halo (cage_view.js's setHaloPillars).
    {
      id: "halo_pillar_distances",
      name: "Halo front pillar junction distances",
      category: "Bar junction distances",
      hideNotes: true,
      requirement: "required",
      reference: "",
      description: "Where each front pillar joins the halo, measured along the halo from the middle of its front bend: 0 = in the bend, a positive distance = along the windshield part of the halo, a negative distance = back along its side.",
      showIf: { id: "main_structure_layout", equals: "halo" },
      evaluationType: "table",
      rows: [
        { id: "left", label: "Left front pillar -- to the halo's bend (+ windshield, - side)" },
        { id: "right", label: "Right front pillar -- to the halo's bend (+ windshield, - side)" },
      ],
      columns: DISTANCE_COLUMNS,
      distanceQuickCheck: true,
      visuallyVerifiable: true,
      hardFail: true,
    },
    {
      id: "main_diagonal_distances",
      get name() { return (isMainHoopX() ? "253-7 main" : "Main") + " rollbar diagonal junction distances"; },
      category: "Bar junction distances",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1.1(a)",
      get description() {
        return isMainHoopX()
          ? "Lower ends must join the main rollbar within 100mm of the mounting feet; upper ends must be within 100mm of the backstay junctions."
          : "The lower end must join the main rollbar within 100mm of the mounting foot; the upper end must be within 100mm of the backstay junction.";
      },
      showIf: { id: "main_hoop_diagonals", in: MAIN_DIAG_WITH_ENDS },
      evaluationType: "table",
      rows: mainDiagEndRows,
      columns: DISTANCE_COLUMNS,
      distanceQuickCheck: true,
      visuallyVerifiable: true,
      hardFail: true,
      get hardFailMessage() { return (isMainHoopX() ? "253-7 diagonal" : "Main rollbar diagonal") + " end(s) more than 100mm from the mounting foot or backstay junction."; },
    },
    // Both diagonal legs' own far ends (at the mounting feet / backstay
    // junctions) plus the non-continuous leg's own 2 halves at the crossing
    // (same 2 positions as the gusset table above, since the gusset
    // reinforces that same joint) -- 6 weld points total, same "corners +
    // center" shape as the other X-braced bars (253-9/12/19/21).
    {
      id: "main_diagonal_welds",
      get name() { return (isMainHoopX() ? "253-7 main" : "Main") + " rollbar diagonal welds"; },
      category: "Welds",
      requirement: "required",
      reference: "",
      get description() {
        return isMainHoopX()
          ? "The 4 far ends (at the mounting feet and backstay junctions) plus, where the diagonals aren't both one continuous piece, the 2 crossing points of whichever leg is cut into half-bars."
          : "The diagonal's 2 ends (at the mounting foot and the backstay junction).";
      },
      showIf: { id: "main_hoop_diagonals", in: MAIN_DIAG_WITH_ENDS },
      evaluationType: "table",
      // A single diagonal has just its 2 ends -- no crossing to weld.
      rows: (getAnswer) => mainDiagEndRows(getAnswer).concat(/^253-7-/.test(getAnswer("main_hoop_diagonals").value) ? [
        { id: "top_left", label: "253-7 main diagonal -- crossing top/left" }, { id: "bottom_right", label: "253-7 main diagonal -- crossing bottom/right" },
      ] : []),
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
    },
  ];

  // =====================================================================
  // Section 4. Roof bars and rear diagonals
  // =====================================================================
  const ROOF_BAR_DESIGN_CHOICE = {
    id: "roof_bars",
    name: "Roof bar design",
    category: "Other structural elements",
    requirement: "required",
    reference: "2020 FIA 253 Ch.8.3.2.1.3",
    description: "Constructions with a 253-13 design (no front roof corner support) should be strongly discouraged -- known to be deficient. Pick 253-12 or 253-14.",
    // Doesn't apply to a half rollcage with no front structure to tie the
    // roof bars into.
    showIf: { id: "main_structure_layout", notEquals: "half-rollcage" },
    evaluationType: "choice",
    options: [
      // Like 253-9's door bars, 253-12's own X is fabricated as 1
      // continuous diagonal + the other diagonal cut into front/rear half
      // bars meeting it at the crossing -- not fixed by the FIA rule, so
      // (same reasoning as 253-9-intersection-1/-2) offered as 2 mirror-
      // image options rather than assumed. "-1" is the continuous-leg-on-
      // the-front-left-to-rear-right-diagonal build (front-left/rear-right
      // corners); "-2" is the mirror (front-right/rear-left continuous).
      { id: "253-12-1", label: "253-12: X-configuration 1", diagram: "roof-3d-253-12-1", outcome: "pass" },
      { id: "253-12-2", label: "253-12: X-configuration 2", diagram: "roof-3d-253-12-2", outcome: "pass" },
      { id: "253-13", label: "253-13", diagram: "roof-3d-253-13", note: "No front roof corner support -- known to be deficient and does not satisfy FIA 253 for new construction. Captured for identification; legality/safety to be assessed separately.", outcome: "fail" },
      { id: "253-14", label: "253-14", diagram: "roof-3d-253-14", outcome: "pass" },
      { id: "single-center", label: "Single bar center", diagram: "roof-3d-single-center", note: "A single center roof bar does not satisfy FIA 253-12/253-14 for new construction. Captured for identification; legality/safety to be assessed separately.", outcome: "fail" },
      { id: "single-front-left", label: "Single bar front left", diagram: "roof-3d-single-front-left", note: "A single roof bar to one front corner does not satisfy FIA 253-12/253-14 for new construction. Captured for identification; legality/safety to be assessed separately.", outcome: "fail" },
      { id: "single-front-right", label: "Single bar front right", diagram: "roof-3d-single-front-right", note: "A single roof bar to one front corner does not satisfy FIA 253-12/253-14 for new construction. Captured for identification; legality/safety to be assessed separately.", outcome: "fail" },
      { id: "none", label: "None present", diagram: "roof-3d-none", outcome: "fail" },
    ],
    tubing: null,
    visuallyVerifiable: true,
    hardFail: true,
    hardFailMessage: "No roof reinforcement present.",
  };
  // 253-12 (roof bars) and 253-21 (rear diagonals) are 2 separate physical
  // bars sharing one design choice (roof_bars' "-1"/"-2"), each in its own
  // table. Only whichever one ISN'T the continuous leg is actually cut into
  // 2 half-bars meeting at the crossing -- those 2 crossing points are
  // named by where they sit (front/rear for the roof bars, top/bottom for
  // the rear diagonals) rather than an arbitrary "1"/"2", since which
  // physical mesh is cut (and so which position each row id lands at)
  // flips with the "-1"/"-2" choice.
  const ROOF_253_12_WELD_ROWS = [
    { id: "front_roof_left", label: "253-12 roof bar -- front left" }, { id: "rear_roof_left", label: "253-12 roof bar -- rear left" },
    { id: "front_roof_right", label: "253-12 roof bar -- front right" }, { id: "rear_roof_right", label: "253-12 roof bar -- rear right" },
    { id: "roof_crossing_front", label: "253-12 roof bar -- crossing front" }, { id: "roof_crossing_rear", label: "253-12 roof bar -- crossing rear" },
  ];
  const REAR_DIAG_253_21_WELD_ROWS = [
    { id: "top_rear_diag_left", label: "253-20/21 rear diagonal -- top left" }, { id: "bottom_rear_diag_left", label: "253-20/21 rear diagonal -- bottom left" },
    { id: "top_rear_diag_right", label: "253-20/21 rear diagonal -- top right" }, { id: "bottom_rear_diag_right", label: "253-20/21 rear diagonal -- bottom right" },
    { id: "diag_crossing_top", label: "253-21 rear diagonal -- crossing top" }, { id: "diag_crossing_bottom", label: "253-21 rear diagonal -- crossing bottom" },
  ];
  // Which ends each backstay diagonal design has: 253-20 "top left" is one
  // bar from the left backstay's top to the right backstay's foot (Rear
  // diagonal 1), "top right" the mirror (Rear diagonal 2); only the 253-21
  // X has all 4 ends (plus its crossing, for welds).
  const BACKSTAY_DIAG_END_IDS = {
    "253-20": ["top_rear_diag_left", "bottom_rear_diag_right"],
    "253-20-right": ["bottom_rear_diag_left", "top_rear_diag_right"],
    "253-21-1": ["top_rear_diag_left", "bottom_rear_diag_left", "top_rear_diag_right", "bottom_rear_diag_right"],
    "253-21-2": ["top_rear_diag_left", "bottom_rear_diag_left", "top_rear_diag_right", "bottom_rear_diag_right"],
  };
  const BACKSTAY_DIAG_WITH_ENDS = Object.keys(BACKSTAY_DIAG_END_IDS);
  function backstayDiagRowsFrom(allRows, withCrossing) {
    return (getAnswer) => {
      const v = getAnswer("backstay_diagonals").value;
      const ids = (BACKSTAY_DIAG_END_IDS[v] || []).concat(withCrossing && /^253-21-/.test(v) ? ["diag_crossing_top", "diag_crossing_bottom"] : []);
      return allRows.filter((r) => ids.includes(r.id));
    };
  }
  // 253-20/253-21's own junction distances -- "the respective backstay"'s
  // upper end (near the main rollbar) for the diagonal's own top corner,
  // its lower end (near the foot) for the bottom corner. Verified from real
  // vertex positions: e.g. "Rear diagonal 1.stl"'s low-Y end (top_rear_
  // diag_left) sits ~3mm from the left backstay's own top vertex; its
  // high-Y end (bottom_rear_diag_right) sits ~9mm from the right backstay's
  // own bottom vertex -- same for "Rear diagonal 2.stl" mirrored. Shown
  // for 253-20 (either side) and 253-21 (both) -- not 253-22, which has
  // its own separate table below (it measures against 253-14, not just the
  // backstay).
  const BACKSTAY_DIAGONAL_JUNCTION_ROWS = [
    { id: "top_rear_diag_left", label: "253-20/21 backstay diagonal -- upper left (to left backstay)" },
    { id: "bottom_rear_diag_left", label: "253-20/21 backstay diagonal -- lower left (to left backstay)" },
    { id: "top_rear_diag_right", label: "253-20/21 backstay diagonal -- upper right (to right backstay)" },
    { id: "bottom_rear_diag_right", label: "253-20/21 backstay diagonal -- lower right (to right backstay)" },
  ];
  const ROOF_4_2_WELD_ROWS = [
    { id: "front_roof_left", label: "253-14 roof bar -- front left" }, { id: "front_roof_right", label: "253-14 roof bar -- front right" },
    { id: "center_roof_left", label: "253-14 roof bar -- center left" }, { id: "center_roof_right", label: "253-14 roof bar -- center right" },
    { id: "top_rear_left", label: "253-22 rear diagonal -- top left" }, { id: "top_rear_right", label: "253-22 rear diagonal -- top right" },
    { id: "bottom_rear_left", label: "253-22 rear diagonal -- bottom left" }, { id: "bottom_rear_right", label: "253-22 rear diagonal -- bottom right" },
  ];
  // Junction distances for the 253-14/253-22 pair -- structurally different
  // from the weld rows above: front (253-14's own front end, to the
  // transverse member), the same-side "V apex" (253-14's own REAR end and
  // 253-22's own UPPER end -- verified from real vertex positions to sit
  // ~3mm apart, essentially the same physical point, so ONE row drives
  // both bars' color the same way the backstay/lateral junction does),
  // bottom (253-22's own lower end, to the backstay), AND the 2 across-
  // the-car peaks these bars form with their OWN mirror half: where left
  // 253-14 meets right 253-14 at the roof's own rear peak, and separately
  // where left 253-22 meets right 253-22 at the backstay diagonals' own
  // upper peak -- 2 more real junctions, each its own single shared row
  // (not per-side) since left and right meet at exactly one point. No row
  // for a "center"/internal crossing -- there isn't one on either bar here.
  const ROOF_4_2_JUNCTION_ROWS = [
    { id: "front_roof_left", label: "253-14 roof bar -- front left (to transverse member)" },
    { id: "front_roof_right", label: "253-14 roof bar -- front right (to transverse member)" },
    { id: "top_rear_left", label: "253-14/253-22 -- left V junction" },
    { id: "top_rear_right", label: "253-14/253-22 -- right V junction" },
    { id: "roof_peak", label: "253-14 roof bar -- rear left/right (distance between bars)" },
    { id: "rear_diag_peak", label: "253-22 rear diagonal -- top left/right (distance between bars)" },
    { id: "bottom_rear_left", label: "253-22 rear diagonal -- lower left (to backstay)" },
    { id: "bottom_rear_right", label: "253-22 rear diagonal -- lower right (to backstay)" },
  ];
  const SECTION_4_1 = [
    Object.assign({}, ROOF_BAR_DESIGN_CHOICE),
    // Optional corner-brace gussets, independent of which roof bar design is
    // picked above -- historically used on cars with no roof bars or a
    // single diagonal roof bar in place of full triangulation, gusseted in
    // the corner(s) opposite the bar. Always offered (not gated on roof_bars)
    // since a corner could in principle be gusseted alongside a full
    // 253-12/253-14 design too. Some grandfathering rules require the
    // opposite-corner gusset for a single-diagonal-bar roof to be accepted,
    // which would make this pass/fail under that specific rule -- captured
    // here for identification only for now, since evaluating that requires
    // knowing which grandfathered logbook rule is actually in effect (not
    // modeled per-org yet).
    {
      id: "roof_corner_gussets",
      name: "Roof corner gussets",
      category: "Other structural elements",
      requirement: "recommended",
      reference: "",
      description: "Optional corner-brace gussets, historically used on cars with no roof bars or a single diagonal roof bar in place of full triangulation. Some grandfathering rules require the gusset in the corner opposite a single diagonal roof bar for that design to be accepted.",
      // Doesn't apply to a half rollcage -- these gussets brace roof-corner
      // junctions that don't exist without front structure.
      showIf: { id: "main_structure_layout", notEquals: "half-rollcage" },
      diagram: "roof-corner-gussets",
      evaluationType: "table",
      // Rarely fitted: folded until opened, with a one-click "All no".
      collapsedByDefault: true,
      setAllShortcut: { col: "present", value: "no", label: "All no" },
      // Per this element's own description, these are only really expected
      // on a deficient roof (no roof bars, or a single diagonal one) --
      // "No" only counts against the car when the roof itself is one of
      // those, via softColumns; with a proper multi-bar roof (253-12/
      // 253-14), "No" is a normal, unpenalized answer.
      rows: (getAnswer) => {
        const roofVal = getAnswer("roof_bars").value;
        const deficientRoof = roofVal === "none" || roofVal === "single-center" || roofVal === "single-front-left" || roofVal === "single-front-right";
        return [
          { id: "front_left", label: "Front left" },
          { id: "front_right", label: "Front right" },
          { id: "rear_left", label: "Rear left" },
          { id: "rear_right", label: "Rear right" },
        ].map((r) => (deficientRoof ? r : Object.assign({}, r, { softColumns: ["present"] })));
      },
      // (and how each is built: a single plate, or a taco -- optional, a single plate when not said)
      columns: [{ key: "present", label: "Present", type: "boolean" },
        { key: "design", label: "Design", type: "radio", optional: true, options: [{ id: "single_plate", label: "Single plate" }, { id: "taco", label: "Taco" }] }],
      visuallyVerifiable: true,
      hardFail: false,
    },
    {
      id: "roof_4_1_distances",
      // "253-12" only names the X -- a single diagonal is just a roof bar.
      get name() { return isRoof12() ? "253-12 roof bar junction distances" : "Roof bar junction distances"; },
      category: "Bar junction distances",
      requirement: "required",
      reference: "",
      description: "Front ends measure to the transverse member; rear ends measure to the backstay.",
      // 253-12's X has all 4 ends; a single diagonal roof bar just its own
      // 2 (front left runs from the front-left corner to the rear-right).
      showIf: { id: "roof_bars", in: ["253-12-1", "253-12-2", "single-front-left", "single-front-right"] },
      evaluationType: "table",
      rows: (getAnswer) => {
        const ends = {
          "253-12-1": ["front_roof_left", "front_roof_right", "rear_roof_left", "rear_roof_right"],
          "253-12-2": ["front_roof_left", "front_roof_right", "rear_roof_left", "rear_roof_right"],
          "single-front-left": ["front_roof_left", "rear_roof_right"],
          "single-front-right": ["front_roof_right", "rear_roof_left"],
        }[getAnswer("roof_bars").value] || [];
        return [
          { id: "front_roof_left", label: "Roof bar -- front left (to transverse member)" },
          { id: "front_roof_right", label: "Roof bar -- front right (to transverse member)" },
          { id: "rear_roof_left", label: "Roof bar -- rear left (to backstay)" },
          { id: "rear_roof_right", label: "Roof bar -- rear right (to backstay)" },
        ].filter((r) => ends.includes(r.id));
      },
      columns: DISTANCE_COLUMNS,
      distanceQuickCheck: true,
      visuallyVerifiable: true,
      hardFail: true,
    },
    {
      id: "roof_4_1_measurements_welds",
      name: "253-12 roof bar welds",
      category: "Welds",
      requirement: "required",
      reference: "",
      description: "",
      showIf: { id: "roof_bars", in: ["253-12-1", "253-12-2"] },
      evaluationType: "table",
      rows: ROOF_253_12_WELD_ROWS,
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
    },
    {
      id: "rear_diag_4_1_distances",
      name: "253-20/21 backstay diagonal junction distances",
      category: "Bar junction distances",
      requirement: "required",
      reference: "",
      description: "Each end measures to the respective backstay's own upper or lower end.",
      // Only the ends the chosen backstay diagonal design actually has --
      // a 253-20 single diagonal has 2, the 253-21 X all 4.
      showIf: { id: "backstay_diagonals", in: BACKSTAY_DIAG_WITH_ENDS },
      evaluationType: "table",
      rows: backstayDiagRowsFrom(BACKSTAY_DIAGONAL_JUNCTION_ROWS, false),
      columns: DISTANCE_COLUMNS,
      distanceQuickCheck: true,
      visuallyVerifiable: true,
      hardFail: true,
    },
    {
      id: "rear_diag_4_1_welds",
      name: "253-20/21 rear diagonal welds",
      category: "Welds",
      requirement: "required",
      reference: "",
      description: "",
      showIf: { id: "backstay_diagonals", in: BACKSTAY_DIAG_WITH_ENDS },
      evaluationType: "table",
      rows: backstayDiagRowsFrom(REAR_DIAG_253_21_WELD_ROWS, true),
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
    },
    {
      id: "roof_4_2_distances",
      name: "253-14/253-22 roof bar & rear diagonal junction distances",
      category: "Bar junction distances",
      requirement: "required",
      reference: "",
      description: "253-14's front ends measure to the transverse member; the \"V\" where 253-14 and 253-22 meet (without joining) is a single shared measurement per side; 253-22's lower ends measure to the backstay; and each bar's own left/right halves have their own distance between bars where they meet across the car.",
      showIf: { id: "roof_bars", equals: "253-14" },
      evaluationType: "table",
      rows: ROOF_4_2_JUNCTION_ROWS,
      columns: DISTANCE_COLUMNS,
      distanceQuickCheck: true,
      visuallyVerifiable: true,
      hardFail: true,
    },
    {
      id: "roof_4_2_measurements_welds",
      name: "253-14/253-22 roof bar & rear diagonal welds",
      category: "Welds",
      requirement: "required",
      reference: "",
      description: "",
      showIf: { id: "roof_bars", equals: "253-14" },
      evaluationType: "table",
      rows: ROOF_4_2_WELD_ROWS,
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
    },
  ];

  // =====================================================================
  // Section 5. Door bars
  // =====================================================================
  // Left and right are independent choices -- a road-racing car isn't
  // guaranteed a symmetric design the way an oval-track car usually is, and
  // since we don't know if the car is LHD or RHD, sides are labeled
  // "Left"/"Right" rather than "driver"/"codriver" throughout this section.
  //
  // 253-9's "intersection" design (1 continuous bar + 2 half bars) has 2
  // physical tubes per side, and which one is fabricated as the continuous
  // one isn't fixed by the rule -- so it's offered as 2 separate design
  // options (mirror images of each other) rather than a hidden assumption.
  function isDoor9Intersection(v) { return v === "253-9-intersection-1" || v === "253-9-intersection-2"; }
  const DOOR_BAR_DESIGN_OPTIONS = [
    { id: "253-9-intersection-1", label: "253-9: 1 continuous bar + 2 half bars (config 1)", diagram: "253-9-intersection", outcome: "pass" },
    { id: "253-9-intersection-2", label: "253-9: 1 continuous bar + 2 half bars (config 2)", diagram: "253-9-intersection-2", outcome: "pass" },
    { id: "253-9-bent", label: "253-9: 2 continuous bars (1 bend)", diagram: "253-9-bent-1", outcome: "pass" },
    { id: "253-9-bent-2", label: "253-9: 2 continuous bars (2 bends)", diagram: "253-9-bent-2", outcome: "pass" },
    { id: "253-10", label: "253-10: Triangle design", diagram: "253-10", outcome: "pass" },
    { id: "253-11", label: "253-11: Double bars", diagram: "253-11", outcome: "pass" },
    // 253-8, one horizontal bar per side: FIA 2016 still allowed it for cars
    // homologated before 1/1/2007; current rules don't. Offered for checking
    // older cages, not recommended.
    { id: "253-8", label: "253-8: Single horizontal bar", diagram: "253-8", note: "Allowed only for cars homologated before 1/1/2007 (FIA 253 2016). It doesn't meet the current rules, which ask for 253-9, 253-10 or 253-11.", outcome: "fail" },
    { id: "nascar", label: "NASCAR door bars", diagram: "stock-car", note: "Requires prior scrutineer approval. Additional geometry/detail sections to follow.", outcome: "pass" },
    { id: "single-bar", label: "Single bar", diagram: "single-bar", note: "A single door bar does not satisfy FIA 253-9/253-10/253-11 for new construction. Captured for identification; legality/safety to be assessed separately.", outcome: "fail" },
    { id: "none", label: "None present", outcome: "fail" },
  ];
  function doorBarDesignElement(side) {
    const cap = side === "left" ? "Left" : "Right";
    return {
      id: "door_bars_" + side,
      name: cap + " door bar design",
      category: "Other structural elements",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1.2",
      description: "One of 3 designs. Upper attachment point must not be higher than half the door-opening height. Left and right can differ (e.g. on a road-racing car) -- check your sanctioning body's own symmetry requirement if running with a co-driver.",
      // Doesn't apply to a half rollcage with no lateral rollbars to attach
      // door bars to.
      showIf: { id: "main_structure_layout", notEquals: "half-rollcage" },
      evaluationType: "choice",
      options: DOOR_BAR_DESIGN_OPTIONS,
      // Merged in rather than a separate element/card -- only relevant (shown)
      // for the 253-9 variants, 253-10, and the single-bar identification
      // option, since 253-11 and nascar already include a sill-like bar as
      // part of their own design.
      extraFields: [
        {
          key: "sill_bar",
          label: "Sill bar",
          type: "boolean",
          diagram: "sill-bar-toggle",
          requirement: "recommended",
          showIf: { in: ["253-9-intersection-1", "253-9-intersection-2", "253-9-bent", "253-9-bent-2", "253-10", "253-8", "single-bar"] },
        },
      ],
      tubing: null,
      noCapture: true,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "No " + side + " door bar present.",
    };
  }
  // sides: which of "left"/"right" currently apply to this design, so a
  // table only shows the rows for the side(s) actually using it (a
  // road-racing car can have this design on only one side).
  function doorBarWeldRows(withCenter, sides) {
    const cap = (side) => (side === "left" ? "Left" : "Right");
    const rows = [];
    sides.forEach((side) => {
      rows.push({ id: "front_top_" + side, label: cap(side) + " front top" }, { id: "front_bottom_" + side, label: cap(side) + " front bottom" });
      if (withCenter) rows.push({ id: "center_front_" + side, label: cap(side) + " center front" }, { id: "center_rear_" + side, label: cap(side) + " center rear" });
      rows.push({ id: "top_rear_" + side, label: cap(side) + " top rear" }, { id: "bottom_rear_" + side, label: cap(side) + " bottom rear" });
    });
    return rows.map((r) => Object.assign({}, r, { label: "253-9 door bar -- " + r.label }));
  }
  const DOOR_9X_SHOWIF = { any: [
    { id: "door_bars_left", in: ["253-9-intersection-1", "253-9-intersection-2"] },
    { id: "door_bars_right", in: ["253-9-intersection-1", "253-9-intersection-2"] },
  ] };
  function door9xSides(getAnswer) { return ["left", "right"].filter((s) => isDoor9Intersection(getAnswer("door_bars_" + s).value)); }
  // 253-9's 2 continuous (bend) bars: 1 bend per bar ("253-9-bent") or 2
  // ("253-9-bent-2") -- 2 separate designs.
  function isDoor9Bent(v) { return v === "253-9-bent" || v === "253-9-bent-2"; }
  function door9Bends(v) { return v === "253-9-bent-2" ? "2" : "1"; }
  const DOOR_9BENT_SHOWIF = { any: [{ id: "door_bars_left", in: ["253-9-bent", "253-9-bent-2"] }, { id: "door_bars_right", in: ["253-9-bent", "253-9-bent-2"] }] };
  function door9bentSides(getAnswer) { return ["left", "right"].filter((s) => isDoor9Bent(getAnswer("door_bars_" + s).value)); }
  const SECTION_5_1 = [
    doorBarDesignElement("left"),
    doorBarDesignElement("right"),
    {
      id: "sill_bar_welds",
      name: "Sill bar welds",
      category: "Welds",
      requirement: "required",
      reference: "",
      description: "The sill bar's own front and rear end welds, for whichever side(s) have the sill-bar sub-toggle on above.",
      showIf: { any: [{ id: "door_bars_left", extra: "sill_bar", equals: "yes" }, { id: "door_bars_right", extra: "sill_bar", equals: "yes" }] },
      evaluationType: "table",
      rows: (getAnswer) => {
        const rows = [];
        if (getAnswer("door_bars_left").extra.sill_bar === "yes") rows.push({ id: "front_left", label: "Sill bar -- left front" }, { id: "rear_left", label: "Sill bar -- left rear" });
        if (getAnswer("door_bars_right").extra.sill_bar === "yes") rows.push({ id: "front_right", label: "Sill bar -- right front" }, { id: "rear_right", label: "Sill bar -- right rear" });
        return rows;
      },
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "Sill bar not welded at both ends.",
    },
    {
      id: "door_9_intersection_welds",
      name: "253-9 door bar welds",
      category: "Welds",
      requirement: "required", reference: "", description: "",
      showIf: DOOR_9X_SHOWIF,
      evaluationType: "table",
      rows: (getAnswer) => doorBarWeldRows(true, door9xSides(getAnswer)),
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: true,
    },
    // Where 253-9's 2 bend bars bend (2020 FIA 253 Ch.8.3.2.1.2, the
    // drawing's "Zone A"): every bend at least 300mm behind the front
    // lateral (A-pillar) and at least 200mm ahead of the main rollbar. With
    // 1 bend per bar both distances are to that bend; with 2, the front one
    // to the front bend and the rear one to the rear bend.
    // 253-9's W, per side: the front lateral to the main rollbar, measured
    // along the car -- what the bend positions (below) and the bend
    // gusset's 0.3 W are measured against.
    {
      id: "door_9_w",
      name: "253-9 W and gap between the bend bars",
      category: "Door bars -- 253-9 (X bar design)",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1.2",
      description: "Per side: W, the front lateral to the main rollbar measured along the car at the door bars, and the gap between the 2 bend bars where they come closest (at the bend, or along the stretch between 2 bends) -- at most D, the bars' outer diameter.",
      // Shown inside the bend positions card, above its table (embedIn).
      embedIn: "door_9_2bar_dims",
      showIf: DOOR_9BENT_SHOWIF,
      evaluationType: "table",
      rows: (getAnswer) => door9bentSides(getAnswer).map((side) => ({ id: side, label: side === "left" ? "Left side" : "Right side" })),
      columns: [
        { key: "w", label: "W (front lateral to main rollbar)", type: "length" },
        { key: "gap", label: "Gap between the bars", type: "radio", options: [
          { id: "under", label: "≤ D" },
          { id: "over", label: "> D", outcome: "fail" },
        ] },
      ],
      visuallyVerifiable: true, hardFail: true,
    },
    // How far 253-9's door bars are bent outward -- the central part offset
    // toward the door (Y+), which the FIA allows: the 2 bend bars at their
    // bends, the X at its crossing. Each slanted stretch's angle off the
    // straight line between the bar's two ends, seen from above. For the 3D
    // model only; no rule on it.
    {
      id: "door_9_outward",
      name: "253-9 outward bend",
      category: "Door bars -- 253-9 (X bar design)",
      requirement: "recommended",
      reference: "",
      description: "Optional, per side: how far the door bars are bent outward (toward the door) -- the 2 bend bars at their bends, the X at its crossing -- as the angle seen from above between the front slanted stretch and the straight line between the bar's two ends (0 = straight). With 2 bends per bar, the rear stretch has its own angle too. For the 3D model only.",
      showIf: { any: DOOR_9BENT_SHOWIF.any.concat(DOOR_9X_SHOWIF.any) },
      diagram: "253-9-outward-angle",
      evaluationType: "table",
      rows: (getAnswer) => {
        const rows = [];
        ["left", "right"].forEach((side) => {
          const cap = side === "left" ? "Left side" : "Right side";
          const v = getAnswer("door_bars_" + side).value;
          if (isDoor9Intersection(v)) rows.push({ id: side + "_front", label: cap + " (X)" });
          else if (!isDoor9Bent(v)) return;
          else if (door9Bends(v) === "2") rows.push({ id: side + "_front", label: cap + ", front stretch" }, { id: side + "_rear", label: cap + ", rear stretch" });
          else rows.push({ id: side + "_front", label: cap });
        });
        return rows;
      },
      columns: [
        { key: "angle", label: "Outward angle, seen from above (degrees, 0 = straight; optional)", type: "number", optional: true, compare: { op: "between", min: 0, max: 45 } },
      ],
      visuallyVerifiable: false,
    },
    {
      id: "door_9_2bar_dims",
      name: "253-9 bend positions",
      category: "Door bars -- 253-9 (X bar design)",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1.2",
      description: "Each bend of the 2 bend bars sits in Zone A: at least 300mm (11.8in) behind the front lateral and at least 200mm (7.9in) ahead of the main rollbar, measured along the car. First, per side, W (the front lateral to the main rollbar) and the gap between the 2 bars (at most D). Then each bar: with 1 bend per bar, measure both to that bend (with W, any 2 of the 3 fill in the third); with 2 bends, the front lateral to the front bend and the rear bend to the main rollbar. The upper and lower bars bend at the same places.",
      showIf: DOOR_9BENT_SHOWIF,
      diagram: "253-9-bend-positions",
      evaluationType: "table",
      rows: (getAnswer) => {
        const rows = [];
        door9bentSides(getAnswer).forEach((side) => {
          const cap = side === "left" ? "Left" : "Right";
          const bends = door9Bends(getAnswer("door_bars_" + side).value);
          const how = bends === "2" ? " (2 bends)" : bends === "1" ? " (1 bend)" : "";
          rows.push({ id: side + "_upper", label: cap + " upper bar" + how }, { id: side + "_lower", label: cap + " lower bar" + how });
        });
        return rows;
      },
      columns: [
        { key: "front", label: "Front lateral to the (front) bend (≥300mm/11.8in)", type: "length", compare: { op: "gte", value: 300 } },
        { key: "rear", label: "The (rear) bend to the main rollbar (≥200mm/7.9in)", type: "length", compare: { op: "gte", value: 200 } },
      ],
      // The 2 bars of a side bend at the same places (their angles may
      // differ): the upper and lower bar's front distances match, and so do
      // their rear ones (within 10mm). The reason a cell fails that, or null.
      cellFail: (getAnswer, rowId, colKey) => {
        const m = /^(left|right)_(upper|lower)$/.exec(rowId);
        if (!m) return null;
        const mm = (which) => {
          const v = getAnswer("door_9_2bar_dims__" + m[1] + "_" + which + "__" + colKey).value;
          if (!v || v.value === "" || v.value == null) return null;
          const n = parseFloat(v.value);
          return isNaN(n) ? null : v.unit === "in" ? n * 25.4 : v.unit === "cm" ? n * 10 : n;
        };
        if (colKey === "w") return null;
        // The bends inside W: front + rear distances at most W.
        const w = (() => { const v = getAnswer("door_9_w__" + m[1] + "__w").value; if (!v || v.value === "" || v.value == null) return null; const n = parseFloat(v.value); return isNaN(n) ? null : v.unit === "in" ? n * 25.4 : v.unit === "cm" ? n * 10 : n; })();
        const own = (col) => { const v = getAnswer("door_9_2bar_dims__" + rowId + "__" + col).value; if (!v || v.value === "" || v.value == null) return null; const n = parseFloat(v.value); return isNaN(n) ? null : v.unit === "in" ? n * 25.4 : v.unit === "cm" ? n * 10 : n; };
        const f = own("front"), r = own("rear");
        if (w != null && f != null && r != null && f + r > w + 10) return "The front and rear distances (" + Math.round(f) + " + " + Math.round(r) + " mm) add up to more than W (" + Math.round(w) + " mm).";
        const up = mm("upper"), low = mm("lower");
        if (up == null || low == null || Math.abs(up - low) <= 10) return null;
        return "The upper and lower bars must bend at the same place: their " + (colKey === "front" ? "front" : "rear") + " distances differ (" + Math.round(up) + " vs " + Math.round(low) + " mm).";
      },
      visuallyVerifiable: false, hardFail: true,
    },
    {
      id: "door_9_2bar_welds",
      name: "253-9 door bar welds",
      category: "Welds",
      requirement: "required", reference: "", description: "",
      showIf: DOOR_9BENT_SHOWIF,
      evaluationType: "table",
      rows: (getAnswer) => doorBarWeldRows(false, door9bentSides(getAnswer)),
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: true,
    },
  ];
  const DOOR_10_SHOWIF = { any: [{ id: "door_bars_left", equals: "253-10" }, { id: "door_bars_right", equals: "253-10" }] };
  function door10Sides(getAnswer) { return ["left", "right"].filter((s) => getAnswer("door_bars_" + s).value === "253-10"); }
  const SECTION_5_2 = [
    {
      id: "door_10_welds",
      name: "253-10 door bar welds",
      category: "Welds",
      requirement: "required", reference: "", description: "",
      showIf: DOOR_10_SHOWIF,
      evaluationType: "table",
      rows: (getAnswer) => {
        const rows = [];
        door10Sides(getAnswer).forEach((side) => {
          const cap = side === "left" ? "Left" : "Right";
          rows.push(
            { id: "front_top_" + side, label: cap + " front top" }, { id: "front_lower_" + side, label: cap + " front lower" }, { id: "center_" + side, label: cap + " center" },
            { id: "rear_top_" + side, label: cap + " rear top" }, { id: "rear_lower_" + side, label: cap + " rear lower" }
          );
        });
        return rows.map((r) => Object.assign({}, r, { label: "253-10 door bar -- " + r.label }));
      },
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: true,
    },
    {
      id: "door_10_rocker_plate",
      name: "253-10: Rocker plate",
      category: "Welds",
      requirement: "conditional", reference: "", description: "If no sill bar is used with this configuration, the bottom of the V must be secured to the chassis with a plate similar to a rear backstay mounting foot.",
      showIf: DOOR_10_SHOWIF,
      evaluationType: "table",
      rows: (getAnswer) => door10Sides(getAnswer).map((side) => ({ id: side, label: "253-10 rocker plate -- " + (side === "left" ? "Left" : "Right") })),
      columns: [{ key: "plate_design", label: "Plate design (253-53 to 253-57)", type: "text" }, { key: "size", label: "Size (cm², >=60)", type: "number", compare: { op: "gte", value: 60 } }, { key: "weld", label: "Complete weld", type: "boolean" }],
      visuallyVerifiable: true, hardFail: false,
    },
  ];
  const DOOR_8_SHOWIF = { any: [{ id: "door_bars_left", equals: "253-8" }, { id: "door_bars_right", equals: "253-8" }] };
  const SECTION_5_8 = [
    {
      id: "door_8_welds",
      name: "253-8 door bar welds",
      category: "Welds",
      requirement: "required", reference: "", description: "",
      showIf: DOOR_8_SHOWIF,
      evaluationType: "table",
      rows: (getAnswer) => {
        const rows = [];
        ["left", "right"].filter((s) => getAnswer("door_bars_" + s).value === "253-8").forEach((side) => {
          const cap = side === "left" ? "Left" : "Right";
          rows.push({ id: "front_" + side, label: "253-8 door bar -- " + cap + " front" }, { id: "rear_" + side, label: "253-8 door bar -- " + cap + " rear" });
        });
        return rows;
      },
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: true,
    },
  ];
  const DOOR_11_SHOWIF = { any: [{ id: "door_bars_left", equals: "253-11" }, { id: "door_bars_right", equals: "253-11" }] };
  const SECTION_5_3 = [
    {
      id: "door_11_welds",
      name: "253-11 door bar welds",
      category: "Welds",
      requirement: "required", reference: "", description: "",
      showIf: DOOR_11_SHOWIF,
      evaluationType: "table",
      rows: (getAnswer) => {
        const rows = [];
        ["left", "right"].filter((s) => getAnswer("door_bars_" + s).value === "253-11").forEach((side) => {
          const cap = side === "left" ? "Left" : "Right";
          rows.push(
            { id: "front_top_" + side, label: cap + " front top" }, { id: "front_lower_" + side, label: cap + " front lower" },
            { id: "rear_top_" + side, label: cap + " rear top" }, { id: "rear_lower_" + side, label: cap + " rear lower" }
          );
        });
        return rows.map((r) => Object.assign({}, r, { label: "253-11 door bar -- " + r.label }));
      },
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: true,
    },
  ];

  // =====================================================================
  // Section 6. Windshield support bar (253-15)
  // =====================================================================
  const WINDSHIELD_WELD_ROWS = [
    { id: "top_left", label: "253-15 windshield support bar -- top left" }, { id: "center_top_left", label: "253-15 windshield support bar -- center top left" }, { id: "center_lower_left", label: "253-15 windshield support bar -- center lower left" }, { id: "bottom_left", label: "253-15 windshield support bar -- bottom left" },
    { id: "top_right", label: "253-15 windshield support bar -- top right" }, { id: "center_top_right", label: "253-15 windshield support bar -- center top right" }, { id: "center_lower_right", label: "253-15 windshield support bar -- center lower right" }, { id: "bottom_right", label: "253-15 windshield support bar -- bottom right" },
  ];
  // Junction distances only apply at the 2 ends where 253-15 actually
  // meets ANOTHER bar -- the top end at the transverse member, the bottom
  // end at the front cage foot (see a_pillar_dimension_a's own description:
  // "running from the front cage foot... to... the transverse windshield
  // bar"). The center crossing point (1-piece vs 2-piece build) is a weld
  // joint, not a distance-to-another-bar measurement, so it's not repeated
  // here the way WINDSHIELD_WELD_ROWS needs it.
  const WINDSHIELD_JUNCTION_ROWS = [
    { id: "top_left", label: "253-15 windshield support bar -- top left (to transverse member)" },
    { id: "bottom_left", label: "253-15 windshield support bar -- bottom left (to front foot)" },
    { id: "top_right", label: "253-15 windshield support bar -- top right (to transverse member)" },
    { id: "bottom_right", label: "253-15 windshield support bar -- bottom right (to front foot)" },
  ];
  // On a halo cage, 253-15's top joins the halo's side, behind its front bend.
  const WINDSHIELD_JUNCTION_ROWS_HALO = WINDSHIELD_JUNCTION_ROWS.map((r) => Object.assign({}, r, { label: r.label.replace("to transverse member", "on the halo's side, from its front bend") }));
  const SECTION_6_WINDSHIELD = [
    {
      id: "a_pillar_reinforcement",
      name: "Windscreen pillar (A-pillar) reinforcement 253-15",
      category: "Other structural elements",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1.4",
      description: "Required on each side of the front rollbar when dimension A exceeds 200mm. May be bent only if straight in side view with the bend under 20 degrees. Built as either a single continuous bar, or as 2 bars where it intersects the door bar.",
      // Doesn't apply to a half rollcage -- there's no front rollbar/
      // windscreen area to reinforce.
      showIf: { id: "main_structure_layout", notEquals: "half-rollcage" },
      evaluationType: "choice",
      options: [
        { id: "continuous", label: "1 continuous bar", diagram: "253-15-continuous", outcome: "pass" },
        // The 2-bar build is split where it meets the door bar's own
        // crossing -- impossible on a side whose door bar has none there.
        {
          id: "two_bars", label: "2 bars", diagram: "253-15-two_bars", outcome: "pass", fallbackId: "continuous",
          unavailableIf: (getAnswer) => {
            const sides = aPillarNoJunctionSides(getAnswer);
            if (!sides.length) return null;
            return "Not possible with the " + sides.join(" and ") + " door bar design selected (253-11, single bar or no door bar) -- only the 1 continuous bar build can be done.";
          },
        },
        // Each side built its own way: 2 bars on one, 1 continuous bar on
        // the other (the 2-bar side needs its door bar's crossing too).
        {
          id: "mixed_left_two", label: "Left 2 bars, right 1 continuous bar", diagram: "253-15-mixed_left_two", outcome: "pass", fallbackId: "continuous",
          unavailableIf: (getAnswer) => (aPillarNoJunctionSides(getAnswer).indexOf("left") !== -1
            ? "Not possible with the left door bar design selected (253-11, single bar or no door bar) -- only the 1 continuous bar build can be done there." : null),
        },
        {
          id: "mixed_right_two", label: "Left 1 continuous bar, right 2 bars", diagram: "253-15-mixed_right_two", outcome: "pass", fallbackId: "continuous",
          unavailableIf: (getAnswer) => (aPillarNoJunctionSides(getAnswer).indexOf("right") !== -1
            ? "Not possible with the right door bar design selected (253-11, single bar or no door bar) -- only the 1 continuous bar build can be done there." : null),
        },
        // e.g. drag or older cages -- doesn't meet the FIA requirement
        // whenever dimension A exceeds 200mm.
        { id: "none", label: "None present", diagram: "253-15-none", outcome: "fail" },
      ],
      tubing: null,
      visuallyVerifiable: true,
      hardFail: true,
      hardFailMessage: "A-pillar reinforcement missing where dimension A exceeds 200mm.",
    },
    {
      id: "windshield_distances",
      name: "253-15 windshield support bar junction distances",
      category: "Bar junction distances",
      requirement: "required",
      reference: "",
      get description() {
        return answerSource("main_structure_layout").value === "halo"
          ? "At the top, measured back along the halo's side from the end of its front bend to the bar (0 = right behind the bend); at the bottom, between the bar and the foot plate."
          : "Measurement is between the bar and windshield transverse at the top and the bar and the foot plate at the bottom.";
      },
      diagram: "253-15-junctions",
      evaluationType: "table",
      rows: (getAnswer) => (getAnswer("main_structure_layout").value === "halo" ? WINDSHIELD_JUNCTION_ROWS_HALO : WINDSHIELD_JUNCTION_ROWS),
      columns: DISTANCE_COLUMNS,
      distanceQuickCheck: true,
      visuallyVerifiable: true,
      hardFail: true,
    },
    {
      id: "windshield_welds",
      name: "253-15 windshield support bar welds",
      category: "Welds",
      requirement: "required",
      reference: "",
      description: "",
      evaluationType: "table",
      rows: WINDSHIELD_WELD_ROWS,
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
    },
  ];

  // Shared by the 253-31 temple bar / windshield reinforcement detail
  // tables below: only lists the side(s) actually selected in the
  // corresponding "present" choice (left/right/both), so an unconfirmed
  // side never gets a weld row to fill in.
  function sideRows(v) {
    if (v === "left") return [{ id: "left", label: "Left" }];
    if (v === "right") return [{ id: "right", label: "Right" }];
    return [{ id: "left", label: "Left" }, { id: "right", label: "Right" }];
  }
  // Same left/right gating as sideRows, but 2 weld points per side (each
  // bar's own top and bottom ends) instead of 1.
  function sideTopBottomRows(v, barName) {
    const sides = v === "left" ? ["left"] : v === "right" ? ["right"] : ["left", "right"];
    const rows = [];
    sides.forEach((side) => {
      const cap = side === "left" ? "Left" : "Right";
      rows.push({ id: side + "_top", label: barName + " " + cap + " -- top" }, { id: side + "_bottom", label: barName + " " + cap + " -- bottom" });
    });
    return rows;
  }

  // =====================================================================
  // Section 7-13. Common tail -- identical across all sanctioning bodies
  // per the source document (not org-patched).
  // =====================================================================
  // Every belt table's own codriver row(s) (section 10/10b below) only
  // apply when the car is actually running with a codriver (same
  // convention seat mounting already uses) -- filters any row whose id
  // starts with "codriver" out entirely when solo, rather than leaving it
  // to be answered (and scored) for an occupant that doesn't exist.
  function beltRows(getAnswer, rows) {
    if (getAnswer("vehicle_codriver").value === "yes") return rows;
    return rows.filter((r) => r.id.indexOf("codriver") !== 0);
  }
  const FIA_253_COMMON_TAIL = [
    // -- 7. Optional bars --
    // 2 alternative harness bar designs -- mutually exclusive, pick whichever
    // one the car has (if any). "253-26/27" is the same bar the legacy FFSA
    // diagram "200" numbering also refers to (driver/codriver welds below);
    // "253-28/66" is the more rearward-mounted alternative. 253-18 (rear
    // transversal reinforcement, its own separate element above) can also
    // serve as a harness bar in some cases, but isn't tracked here since
    // it's already captured on its own.
    {
      id: "harness_bar_present",
      name: "Harness bar",
      category: "Optional bars",
      requirement: "recommended", reference: "2024 Annexe J / Appendix J Article 253",
      // Purely optional, like 253-30/253-19 -- "None present" is never flagged.
      recommendedIf: () => false,
      description: "Optional bar to anchor shoulder harnesses. 253-26/27 and 253-28/66 are alternative designs -- pick whichever one the car has, if either. 253-18 (rear transversal reinforcement) can also serve as a harness bar in some cases.",
      evaluationType: "choice",
      options: [
        { id: "253-26-27", label: "253-26/27: Harness bar", diagram: "harness_bar-253-26-27", outcome: "pass" },
        { id: "253-28-66", label: "253-28/66: Rear harness bar", diagram: "harness_bar-253-28-66", outcome: "pass" },
        { id: "none", label: "None present", diagram: "harness_bar-none", outcome: "fail" },
      ],
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "harness_bar_26_27_welds",
      name: "253-26/27 harness bar welds",
      category: "Welds",
      requirement: "recommended", reference: "03-ART 253 Equipement de Securite Gr. N-A-R-GT-F2000 2020", description: "Traditional harness bar secured to the main hoop (legacy diagram 200 / FFSA). May be at a different height left/right. Minimum diameter x thickness is 38 x 2.5mm.",
      showIf: { id: "harness_bar_present", equals: "253-26-27" },
      evaluationType: "table",
      // Left/right (fixed mesh geometry), not driver/codriver -- which side
      // the driver sits on swaps with LHD/RHD, but the bar's own two ends
      // don't move.
      rows: [{ id: "left", label: "253-26/27 harness bar -- left" }, { id: "right", label: "253-26/27 harness bar -- right" }],
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "harness_bar_28_66_welds",
      name: "253-28/66 rear harness bar welds",
      category: "Welds",
      requirement: "recommended", reference: "2024 Annexe J / Appendix J Article 253", description: "",
      showIf: { id: "harness_bar_present", equals: "253-28-66" },
      evaluationType: "table", rows: [{ id: "bar", label: "253-28/66 rear harness bar" }], columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "lower_main_hoop_bar_present",
      name: "Lower main hoop bar (253-30)",
      category: "Optional bars",
      requirement: "recommended", reference: "2024 Annexe J / Appendix J Article 253", description: "Optional bar across the bottom of the main hoop.",
      // Purely optional with no rule of thumb favoring it either way --
      // unlike anti_intrusion_present below, there's no condition under
      // which "No" should actually flag as an advisory to reconsider.
      recommendedIf: () => false,
      yesNoPictures: [{ label: "253-30: Lower main hoop bar", diagram: "253-30-3d" }, { label: "None present", diagram: "253-30-3d-none" }],
      evaluationType: "boolean", strictYesNo: true, visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "lower_main_hoop_bar_detail",
      name: "253-30 lower main hoop bar welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "",
      showIf: { id: "lower_main_hoop_bar_present", equals: "yes" },
      evaluationType: "table", rows: [{ id: "bar", label: "253-30 lower main hoop bar" }], columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "rear_lateral_reinforcement_present",
      name: "Rear lateral reinforcement (253-17)",
      category: "Optional bars",
      requirement: "recommended", reference: "", description: "Connects at the front to the upper door bar, the lower door bar, or both (2 bars added). Design must be identical on both sides when running with a co-driver.",
      // Purely optional, like 253-30/253-19 -- "None present" is never flagged.
      recommendedIf: () => false,
      evaluationType: "choice",
      options: [
        { id: "upper", label: "Upper bar (to upper door bar)", diagram: "253-17-3d-upper", outcome: "pass" },
        { id: "lower", label: "Lower bar (to lower door bar)", diagram: "253-17-3d-lower", outcome: "pass" },
        { id: "both", label: "Both bars", diagram: "253-17-3d-both", outcome: "pass" },
        { id: "none", label: "None present", diagram: "253-17-3d-none", outcome: "fail" },
      ],
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "rear_lateral_reinforcement_detail",
      name: "253-17 rear lateral reinforcement welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "Each tube's own 2 ends -- front (at the door bar) and rear (at the backstay) -- so a \"both\" configuration (4 tubes) has 8 welds to check.",
      showIf: { id: "rear_lateral_reinforcement_present", in: ["upper", "lower", "both"] }, // only once a design is picked
      evaluationType: "table",
      rows: (getAnswer) => {
        const v = getAnswer("rear_lateral_reinforcement_present").value;
        const tubes = [];
        if (v === "upper" || v === "both") tubes.push(["upper", "Upper"]);
        if (v === "lower" || v === "both") tubes.push(["lower", "Lower"]);
        const rows = [];
        tubes.forEach(([tubeId, tubeLabel]) => {
          ["left", "right"].forEach((side) => {
            const cap = side === "left" ? "Left" : "Right";
            rows.push(
              { id: tubeId + "_" + side + "_front", label: "253-17 " + tubeLabel + " " + cap + " -- front" },
              { id: tubeId + "_" + side + "_rear", label: "253-17 " + tubeLabel + " " + cap + " -- rear" }
            );
          });
        });
        return rows;
      },
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "rear_transversal_present",
      name: "Rear transversal reinforcement (253-18)",
      category: "Optional bars",
      requirement: "recommended", reference: "", description: "",
      yesNoPictures: [{ label: "253-18: Rear transversal reinforcement", diagram: "253-18-3d" }, { label: "None present", diagram: "253-18-3d-none" }],
      evaluationType: "boolean", strictYesNo: true, visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "rear_transversal_detail",
      name: "253-18/253-18B rear transversal welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "The bar's own 2 ends.",
      showIf: { id: "rear_transversal_present", equals: "yes" },
      evaluationType: "table",
      rows: [{ id: "left", label: "253-18 rear transversal -- left" }, { id: "right", label: "253-18 rear transversal -- right" }],
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "rear_lower_x_present",
      name: "Rear lower X (253-19)",
      category: "Optional bars",
      requirement: "recommended", reference: "", description: "",
      // Purely optional, like 253-30 -- "None present" is never flagged.
      recommendedIf: () => false,
      // Like 253-7/253-9/253-12/253-21, which of the 2 diagonals is
      // fabricated continuous vs. cut into 2 half-bars isn't fixed by the
      // rule, so it's offered as 2 mirror-image options. "-1" keeps "253-19
      // left" continuous; "-2" mirrors it.
      evaluationType: "choice",
      options: [
        { id: "253-19-1", label: "253-19: X-configuration 1", diagram: "253-19-3d-253-19-1", outcome: "pass" },
        { id: "253-19-2", label: "253-19: X-configuration 2", diagram: "253-19-3d-253-19-2", outcome: "pass" },
        { id: "none", label: "None present", diagram: "253-19-3d-none", outcome: "fail" },
      ],
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "rear_lower_x_detail",
      name: "253-19 rear lower X welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "The 4 far corners (2 per diagonal) plus, where the diagonals aren't both one continuous piece, the 2 crossing points of whichever leg is cut into half-bars -- same \"corners + center\" shape as the other X-braced bars (253-9/12/21).",
      showIf: { id: "rear_lower_x_present", in: ["253-19-1", "253-19-2"] }, // only once a design is picked (unanswered is "", not "none")
      evaluationType: "table",
      // center_1/center_2 are the 2 crossing-point weld ends of whichever
      // leg is cut into half-bars -- WHICH physical id ends up "upper" vs
      // "lower" flips depending on which leg that is (verified from real
      // vertex positions: on "253-19 left.stl" -- top_left<->bottom_right
      // -- low-Y/center_1 side sits high-Z (upper); on "253-19 right.stl"
      // -- bottom_left<->top_right -- low-Y/center_1 side sits low-Z
      // (lower), the opposite). So the label has to be picked per the
      // current "-1"/"-2" choice rather than a fixed id->word mapping.
      rows: (getAnswer) => {
        const leftContinuous = getAnswer("rear_lower_x_present").value === "253-19-1";
        const center1Label = "253-19 rear lower X -- crossing " + (leftContinuous ? "lower" : "upper");
        const center2Label = "253-19 rear lower X -- crossing " + (leftContinuous ? "upper" : "lower");
        return [
          { id: "top_left", label: "253-19 rear lower X -- top left" }, { id: "bottom_right", label: "253-19 rear lower X -- bottom right" },
          { id: "bottom_left", label: "253-19 rear lower X -- bottom left" }, { id: "top_right", label: "253-19 rear lower X -- top right" },
          { id: "center_1", label: center1Label }, { id: "center_2", label: center2Label },
        ];
      },
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "anti_intrusion_present",
      name: "Anti-intrusion bars (253-25)",
      category: "Optional bars",
      requirement: "recommended", reference: "", description: "The extensions must be connected to the front suspension top mounting points.",
      // Doesn't apply to a half rollcage -- there's no front suspension
      // top mounting area within reach without front structure.
      showIf: { id: "main_structure_layout", notEquals: "half-rollcage" },
      // Only actually worth recommending on an older car (same pre-2002
      // cutoff, and the same best-effort vehicle_year parse, as the safety
      // score's own "253-25 anti-intrusion bars (pre-2002 car)" row in
      // app.js's computeSafetyScoreRows) -- "No" on a 2002+ car (or one
      // with no parseable year) is a normal answer, not something to flag.
      recommendedIf: (getAnswer) => {
        const year = vehicleManufactureYear(getAnswer);
        return year !== null && year < 2002;
      },
      yesNoPictures: [{ label: "253-25: Anti-intrusion bars", diagram: "253-25-3d" }, { label: "None present", diagram: "253-25-3d-none" }],
      evaluationType: "boolean", strictYesNo: true, visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "anti_intrusion_detail",
      name: "253-25 anti-intrusion bar welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "",
      showIf: { id: "anti_intrusion_present", equals: "yes" },
      evaluationType: "table",
      rows: [
        { id: "driver_top", label: "253-25 anti-intrusion -- driver top" }, { id: "driver_bottom", label: "253-25 anti-intrusion -- driver bottom" },
        { id: "codriver_top", label: "253-25 anti-intrusion -- codriver top" }, { id: "codriver_bottom", label: "253-25 anti-intrusion -- codriver bottom" },
      ],
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "anti_intrusion_plates",
      name: "253-25 plates",
      category: "Welds",
      requirement: "recommended", reference: "", description: "",
      showIf: { id: "anti_intrusion_present", equals: "yes" },
      evaluationType: "table",
      rows: [{ id: "driver", label: "Driver" }, { id: "codriver", label: "Codriver" }],
      columns: [{ key: "size", label: "Size (cm², >=120 front/60 rear)", type: "number", compare: { op: "gte", value: 60 } }, { key: "welds", label: "Welds complete", type: "boolean" }],
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "dash_bar_present",
      name: "Dash bar and transverse bars",
      category: "Dash bar",
      requirement: "recommended", reference: "",
      description: "The car's OEM dash bar, or a 253-29 dash bar in case the stock dash bar of the car is not retained -- and/or transverse bars: an X from the top of the front door bars to the front of 253-25 (the upper strut tower attachment point). Configuration 1 or 2: which of the X's 2 bars is continuous.",
      // Doesn't apply to a half rollcage with no front structure to tie
      // the dash bar into.
      showIf: { id: "main_structure_layout", notEquals: "half-rollcage" },
      optionRows: [{ id: "dash", label: "Dash bar" }, { id: "x", label: "Transverse bars" }, { id: "oem-x", label: "OEM dash bar + transverse bars" }, { id: "29-x", label: "253-29 + transverse bars" }],
      options: DASH_BAR_OPTIONS,
      evaluationType: "choice", visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "dash_bar_detail",
      name: "253-29 dash bar welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "The bar's own 2 ends.",
      showIf: { id: "dash_bar_present", in: DASH_253_29 },
      evaluationType: "table",
      rows: [{ id: "left", label: "253-29 dash bar -- left" }, { id: "right", label: "253-29 dash bar -- right" }],
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "transverse_bars_detail",
      name: "Transverse bars welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "Each bar's 2 ends, and the half bars on the continuous bar.",
      showIf: { id: "dash_bar_present", in: DASH_X },
      evaluationType: "table",
      rows: [
        { id: "left_door", label: "Transverse bars -- left door bars end" }, { id: "right_door", label: "Transverse bars -- right door bars end" },
        { id: "left_strut", label: "Transverse bars -- left 253-25 end" }, { id: "right_strut", label: "Transverse bars -- right 253-25 end" },
        { id: "crossing", label: "Transverse bars -- half bars at the crossing" },
      ],
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    // 253-31 has 2 physically distinct components (real geometry for both):
    // a temple bar (near the main hoop/roof junction) and a windshield
    // reinforcement (near the A-pillar/windshield junction) -- tracked as
    // separate elements now that each has its own identity, replacing the
    // single generic 253-31/32/33 tube-or-gusset choice that stood in for
    // all of them before any of this had geometry. Left/right/both/none
    // rather than a plain yes/no -- a car isn't guaranteed to have
    // identical reinforcement on both sides (same reasoning as the door
    // bars and 253-17 rear lateral above); see sideRows() near the top of
    // this file for the shared detail-table row logic.
    {
      id: "temple_bar_present",
      name: "Temple bar (253-31)",
      category: "Optional bars",
      requirement: "recommended",
      reference: "",
      description: "Reinforcement tube or bent-sheet-metal U-shape per Article 253-8.2.14, thickness >=1.0mm, near the main hoop/roof junction. Ends must not extend past halfway along the members it's attached to.",
      // Doesn't apply to a half rollcage -- no roof junction to reinforce
      // without front structure.
      showIf: { id: "main_structure_layout", notEquals: "half-rollcage" },
      evaluationType: "choice",
      options: [
        { id: "left", label: "Left only", diagram: "253-31-temple-left", outcome: "pass" },
        { id: "right", label: "Right only", diagram: "253-31-temple-right", outcome: "pass" },
        { id: "both", label: "Both sides", diagram: "253-31-temple-both", outcome: "pass" },
        { id: "none", label: "None present", diagram: "253-31-temple-none", outcome: "fail" },
      ],
      // How it's built, picked with it: a tube, or bent sheet metal -- a
      // taco gusset or a single plate filling the corner the tube would
      // close (Article 253-8.2.14 allows either; e.g. Skoda's Rally2 cars).
      // Its sizes: reinforcement_31_gussets.
      extraFields: [build31Field("temple")],
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "temple_bar_detail",
      name: "253-31 temple bar welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "Each bar's own top and bottom ends.",
      showIf: { id: "temple_bar_present", in: ["left", "right", "both"] },
      evaluationType: "table",
      rows: (getAnswer) => sideTopBottomRows(getAnswer("temple_bar_present").value, "253-31 temple bar"),
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "windshield_reinforcement_present",
      name: "Windshield reinforcement (253-31)",
      category: "Optional bars",
      requirement: "recommended",
      // Optional: unlike the temple bars, not actually recommended -- "None
      // present" is a normal answer, not an advisory.
      recommendedIf: () => false,
      reference: "",
      description: "Reinforcement tube or bent-sheet-metal U-shape per Article 253-8.2.14, thickness >=1.0mm, near the A-pillar/windshield junction. Ends must not extend past halfway along the members it's attached to.",
      // Doesn't apply to a half rollcage -- no A-pillar/windshield junction
      // to reinforce without front structure.
      showIf: { id: "main_structure_layout", notEquals: "half-rollcage" },
      evaluationType: "choice",
      options: [
        { id: "left", label: "Left only", diagram: "253-31-windshield-left", outcome: "pass" },
        { id: "right", label: "Right only", diagram: "253-31-windshield-right", outcome: "pass" },
        { id: "both", label: "Both sides", diagram: "253-31-windshield-both", outcome: "pass" },
        { id: "none", label: "None present", diagram: "253-31-windshield-none", outcome: "fail" },
      ],
      // How it's built, picked with it: a tube, or bent sheet metal -- a
      // taco gusset or a single plate filling the corner the tube would
      // close (Article 253-8.2.14 allows either; e.g. Skoda's Rally2 cars).
      // Its sizes: reinforcement_31_gussets.
      extraFields: [build31Field("windshield")],
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "windshield_reinforcement_detail",
      name: "253-31 windshield reinforcement welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "Each bar's own top and bottom ends.",
      showIf: { id: "windshield_reinforcement_present", in: ["left", "right", "both"] },
      evaluationType: "table",
      rows: (getAnswer) => sideTopBottomRows(getAnswer("windshield_reinforcement_present").value, "253-31 windshield reinforcement"),
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },
    // 253-33: a short bar on each side between 253-15 and the front
    // lateral, across where the lateral bends (253-15 furthest from it).
    {
      id: "front_pillar_reinforcement_present",
      name: "Front pillar reinforcement (253-33)",
      category: "Optional bars",
      requirement: "recommended",
      // (optional, like the windshield reinforcement: "None present" is a normal answer)
      recommendedIf: () => false,
      reference: "2024 Annexe J / Appendix J Article 253",
      description: "A short bar on each side between the windscreen pillar reinforcement (253-15) and the front lateral rollbar, where the lateral bends into the windscreen pillar.",
      // (only with 253-15 to brace it to)
      showIf: [{ id: "main_structure_layout", notEquals: "half-rollcage" }, { id: "a_pillar_reinforcement", notEquals: "none" }],
      evaluationType: "choice",
      options: [
        { id: "left", label: "Left only", diagram: "253-33-left", outcome: "pass" },
        { id: "right", label: "Right only", diagram: "253-33-right", outcome: "pass" },
        { id: "both", label: "Both sides", diagram: "253-33-both", outcome: "pass" },
        { id: "none", label: "None present", diagram: "253-33-none", outcome: "fail" },
      ],
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "front_pillar_reinforcement_detail",
      name: "253-33 front pillar reinforcement welds",
      category: "Welds",
      requirement: "recommended", reference: "", description: "Each bar's 2 ends: on the front lateral, and on 253-15.",
      showIf: { id: "front_pillar_reinforcement_present", in: ["left", "right", "both"] },
      evaluationType: "table",
      rows: (getAnswer) => sideRows(getAnswer("front_pillar_reinforcement_present").value).flatMap((s) => [
        { id: s.id + "_lateral", label: "253-33 " + s.label + " -- on the front lateral" },
        { id: s.id + "_253_15", label: "253-33 " + s.label + " -- on 253-15" },
      ]),
      columns: WELD_COLUMNS,
      visuallyVerifiable: true, hardFail: false,
    },

    // -- Mounting feet design (which of the 5 FIA foot-plate designs is
    // used at each foot) -- a design-choice fact, not a measurement, so it
    // lives here in Part 1 rather than alongside the Part 3 measurement
    // table (mounting_feet_table) size/weld columns, which now only ask
    // for the things that table doesn't cover.
    {
      id: "mounting_feet_design",
      name: "Mounting feet design",
      category: "Mounting feet",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.6",
      description: "One of 5 plate designs per foot: 253-50/51/52 (single plane plate), 253-53 (double plane plate), 253-54 (multiplane box), 253-55/56 (multiplane rocker plate), or 253-57 (flat or curved plate -- technically for the rear backstays only, but captured here for identification either way). Plate size and weld completion are captured in " + PART(3) + ".",
      evaluationType: "table",
      rows: (getAnswer) => mountingFeetDesignRows(getAnswer),
      columns: [
        { key: "design", label: "Design", type: "select", options: MOUNTING_FOOT_DESIGN_OPTIONS },
        { key: "mount_type", label: "Bolted/Welded", type: "radio", options: [{ id: "bolted", label: "Bolted" }, { id: "welded", label: "Welded" }] },
      ],
      visuallyVerifiable: true,
      hardFail: true,
    },

    // -- Gussets: which junctions actually have one, and which of the 2
    // ways to build it, is a design-choice fact (Part 1, same reasoning as
    // mounting feet design above); material and thickness are captured with
    // everything else in Part 2 (gussetSolo, same one-material-for-all-
    // gussets assumption mounting feet uses); the actual per-gusset
    // dimensions are measurements, captured in Part 3.
    {
      id: "gusset_design",
      name: "Gusset design",
      category: "Gussets",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1",
      description: "Minimum 2 gussets required at main-rollbar diagonal junctions, roof-bar junctions, door-bar junctions, and (where present) windshield-bar and rear-lower-X junctions. Each is built either as a taco (a sleeve wrapped around the two tubes) or a single flat plate spanning them. Material/thickness and dimensions are captured in " + PART(2) + " and " + PART(3) + ".",
      evaluationType: "table",
      rows: (getAnswer) => gussetJunctionRows(getAnswer),
      rowGroups: (getAnswer) => gussetRowGroups(getAnswer),
      columns: [{ key: "design", label: "Design", type: "radio", options: GUSSET_DESIGN_OPTIONS }],
      visuallyVerifiable: true,
      hardFail: true,
    },
    {
      id: "gusset_material",
      name: "Gusset material and thickness",
      category: "Gussets",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1",
      description: "Assumes all gussets use the same plate material and thickness. Per-gusset dimensions (length, corner cutout, hole diameter) are captured in " + PART(3) + ".",
      evaluationType: "gussetSolo",
      visuallyVerifiable: false,
      hardFail: true,
    },
    {
      id: "gusset_dimensions",
      name: "Gusset dimensions",
      category: "Gussets",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1 (diagram 253-34)",
      description: "One row per gusset location confirmed present in " + PART(1) + ".\nD = outer diameter of the biggest tube joined.\nH = diameter of the hole (if present).\nR = radius of the corner cutout (if present).\nE = length of the gusset.",
      diagram: "gusset-dims",
      evaluationType: "table",
      // Only gussets actually confirmed as taco/single-plate in Part 1's
      // "Gusset design" table -- one marked "None" there (or not yet
      // answered) has no plate to dimension, so it shouldn't show up here
      // as a row to fill in. GUSSET_DESIGN_OPTIONS' "None" is id "", same
      // as an unanswered cell's default value, so this can't tell the two
      // apart -- treating them the same (both hidden) matches how every
      // other Part-3-depends-on-Part-1 table in this app already behaves
      // (e.g. mounting feet stay ghosted until their own design is picked).
      // Corner cutout / hole diameter are taco-specific features (a wrap-
      // around sleeve can have an inspection hole and a corner relief; a
      // flat plate has neither) -- a single-plate row marks both columns
      // not applicable, and so do 253-15's own taco gussets (side +
      // 2-piece), which don't carry either feature on this build even
      // though they ARE taco.
      // (253-9's bend gusset and the one-piece 253-15's side gusset have tables of their own.)
      rows: (getAnswer) => gussetJunctionRows(getAnswer)
        .filter((r) => getAnswer("gusset_design__" + r.id + "__design").value !== "" && r.id.indexOf("door_bend_") !== 0 && r.id.indexOf("a_pillar_side_") !== 0)
        .map((r) => {
          const design = getAnswer("gusset_design__" + r.id + "__design").value;
          if (design === "single_plate" || GUSSETS_WITHOUT_CORNER_HOLE.has(r.id)) {
            return Object.assign({}, r, { notApplicableColumns: ["corner_cutout", "hole_diameter"] });
          }
          return r;
        }),
      // Closure into gussetRowTubeRowIds, same way `rows` closes into
      // gussetJunctionRows -- app.js has no direct access to this file's
      // private helpers, so anything it needs to call has to be handed out
      // this way rather than as a bare function name.
      tubeRowIdsForRow: (getAnswer, rowId) => gussetRowTubeRowIds(rowId, getAnswer),
      columns: [
        // showDiameterHint/diameterMultiples: app.js computes each row's D
        // from the actual tube(s) joined (see gussetRowDiameterMM) and
        // shows the resulting threshold value(s) under the cell -- e.g.
        // length's [2, 4] renders "2D = x / 4D = y". All 3 hints in a row
        // share the SAME unit, taken from that row's own "length" cell
        // (its unit selector), so switching mm/in there updates every
        // hint in the row at once instead of each column tracking its own.
        // diameterRange: the length must fall between 2D and 4D (D known
        // once Part 2's tube sizes are in -- not judged before that).
        { key: "length", label: "Gusset length", type: "length", showDiameterHint: true, diameterMultiples: [2, 4], diameterRange: [2, 4] },
        { key: "corner_cutout", label: "Corner cutout", type: "radio", showDiameterHint: true, diameterMultiples: [1.5], options: [
          { id: "under", label: "R<1.5D" },
          { id: "over", label: "R>1.5D", outcome: "fail" },
          { id: "none", label: "None" },
        ] },
        { key: "hole_diameter", label: "Hole diameter (<D)", type: "radio", showDiameterHint: true, diameterMultiples: [1], options: [
          { id: "under", label: "H<D" },
          { id: "over", label: "H>D", outcome: "fail" },
          { id: "none", label: "None" },
        ] },
      ],
      visuallyVerifiable: true,
      hardFail: true,
    },
    // 253-31 built as a gusset (taco or single plate): its 2 legs, from the
    // corner along each tube, its thickness and (a taco) its hole.
    {
      id: "reinforcement_31_gussets",
      name: "253-31 gusset dimensions",
      category: "Gussets",
      requirement: "recommended",
      reference: "Article 253-8.2.14",
      description: "One row per 253-31 reinforcement built as a gusset.\nLeg 1 / Leg 2 = its length from the corner along each tube: the lateral and the main rollbar for a temple gusset, the windscreen pillar and the transverse member for a windshield gusset. Its ends must not extend past halfway along the members it's attached to.\nThickness at least 1.0mm.\nH = diameter of the hole (a taco).",
      showIf: { any: [{ id: "temple_bar_present", extra: "build", in: ["taco", "single_plate"] }, { id: "windshield_reinforcement_present", extra: "build", in: ["taco", "single_plate"] }] },
      evaluationType: "table",
      rows: (getAnswer) => reinforcement31GussetRows(getAnswer),
      columns: [
        { key: "leg_a", label: "Leg 1", type: "length" },
        { key: "leg_b", label: "Leg 2", type: "length" },
        { key: "thickness", label: "Thickness (≥1.0mm)", type: "length", compare: { op: "gte", value: 1 } },
        { key: "hole_diameter", label: "Hole diameter (<D)", type: "radio", options: [
          { id: "under", label: "H<D" },
          { id: "over", label: "H>D", outcome: "fail" },
          { id: "none", label: "None" },
        ] },
      ],
      visuallyVerifiable: true,
      hardFail: false,
    },
    // 253-15 in one piece, not intersecting the upper door bar: the
    // compulsory fabricated sheet-metal gusset bridging the 2 tubes. S: the
    // gap between them; La along the door bar, Lb along 253-15. La >= D1
    // (the door bar's diameter), Lb >= D2 (253-15's); with S > 20mm, also
    // La + Lb >= 2 D1 + 2 D2. Thickness at least 1mm.
    {
      id: "a_pillar_side_gusset",
      name: "253-15 side gusset dimensions",
      category: "Gussets",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1",
      description: "253-15 in one piece passing beside the upper door bar (they don't intersect) takes a fabricated sheet-metal gusset between the 2 tubes, per side.\nS = gap between the 2 tubes. La = length along the door bar, Lb = length along 253-15.\nD1 = outer diameter of the door bar, D2 = of 253-15.\nLa ≥ D1 and Lb ≥ D2; if S > 20mm, La + Lb ≥ 2 D1 + 2 D2.\nThickness at least 1mm.",
      diagram: "253-15-side-gusset",
      showIf: { any: ["left", "right"].map((side) => ({ id: "gusset_design__a_pillar_side_" + side + "__design", in: ["taco", "single_plate"] })) },
      evaluationType: "table",
      rows: (getAnswer) => gussetJunctionRows(getAnswer)
        .filter((r) => r.id.indexOf("a_pillar_side_") === 0 && getAnswer("gusset_design__" + r.id + "__design").value !== "")
        .map((r) => {
          const side = r.id.slice("a_pillar_side_".length);
          const d1Rows = doorBarTubeRowsForSide(getAnswer("door_bars_" + side).value, side).map((x) => x.id);
          const d2Rows = ["a_pillar_" + side];
          const rule = (which) => ({ op: "sideGusset253_15", which, d1Rows, d2Rows });
          return { id: r.id, label: side === "left" ? "Left" : "Right", compareFor: { la: rule("a"), lb: rule("b") } };
        }),
      tubeRowIdsForRow: (getAnswer, rowId) => gussetRowTubeRowIds(rowId, getAnswer),
      columns: [
        { key: "s", label: "S (gap between the tubes)", type: "length" },
        { key: "la", label: "La (along the door bar, ≥D1)", type: "length" },
        { key: "lb", label: "Lb (along 253-15, ≥D2)", type: "length" },
        { key: "thickness", label: "Thickness (≥1mm)", type: "length", compare: { op: "gte", value: 1 } },
      ],
      visuallyVerifiable: false,
      hardFail: true,
    },
    // 253-9's 2 bend bars' one-piece gusset (2020 FIA 253 Ch.8.3.2.1.2's
    // gusset drawings): Lb and Lb' from the (front / rear) bend to the
    // gusset's ends, La between 2 bends, Lc a curved end's cutout. D: the
    // biggest of the 2 tubes. 1 bend: 4D <= Lb, Lb' <= 6.5D, Lc <= 0.125 L
    // (L = Lb + Lb'). 2 bends: 3D <= Lb, Lb' <= 4D, L = La + Lb + Lb' at
    // least 0.3 W (W: front lateral to main rollbar), Lc <= 0.125 L (the 2-bend
    // drawing's "1.5 L" taken as a typo for the 1-bend 0.125 L). No hole.
    {
      id: "door_9_bend_gusset",
      name: "253-9 bend bars gusset dimensions",
      category: "Gussets",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1.2",
      description: "The one-piece gusset between the 2 bend bars, per side. D = outer diameter of the biggest of the 2 tubes.\n1 bend: 4D ≤ Lb ≤ 6.5D and 4D ≤ Lb' ≤ 6.5D; curved ends: Lc ≤ 0.125 L (L = Lb + Lb').\n2 bends: 3D ≤ Lb ≤ 4D and 3D ≤ Lb' ≤ 4D; L = La + Lb + Lb' ≥ 0.3 W (W = front lateral to main rollbar); curved ends: Lc ≤ 0.125 L.\nThickness at least 1mm. No hole.",
      // Only once a side's bend gusset is picked in Part 2 (its rows are
      // those sides): with none, the card would show an empty table.
      showIf: [DOOR_9BENT_SHOWIF, { any: ["left", "right"].map((side) => ({ id: "gusset_design__door_bend_" + side + "__design", in: ["bend_straight", "bend_curved"] })) }],
      diagram: (getAnswer) => {
        const bends = door9bentSides(getAnswer).map((s) => door9Bends(getAnswer("door_bars_" + s).value));
        return ["1", "2"].filter((n) => bends.includes(n)).map((n) => "253-9-bend-gusset-" + n);
      },
      evaluationType: "table",
      rows: (getAnswer) => ["left", "right"].filter((side) => isDoor9Bent(getAnswer("door_bars_" + side).value) && getAnswer("gusset_design__door_bend_" + side + "__design").value !== "").map((side) => {
        const two = door9Bends(getAnswer("door_bars_" + side).value) === "2";
        const curved = getAnswer("gusset_design__door_bend_" + side + "__design").value === "bend_curved";
        const range = two ? [3, 4] : [4, 6.5];
        const sumCols = two ? ["la", "lb", "lb2"] : ["lb", "lb2"];
        return {
          id: "door_bend_" + side,
          label: (side === "left" ? "Left" : "Right") + (two ? " (2 bends)" : " (1 bend)") + (curved ? ", curved edges" : ", straight edges"),
          notApplicableColumns: [].concat(two ? [] : ["la", "w"], curved ? [] : ["lc"]),
          diameterRanges: { lb: range, lb2: range },
          diameterMultiples: { lb: range, lb2: range },
          compareFor: {
            lc: { op: "lteFractionOfColumns", fraction: 0.125, columns: sumCols },
            la: { op: "sumGteFractionOfColumn", columns: sumCols, fraction: 0.3, column: "w" },
          },
        };
      }),
      tubeRowIdsForRow: (getAnswer, rowId) => gussetRowTubeRowIds(rowId, getAnswer),
      columns: [
        { key: "thickness", label: "Thickness (≥1mm)", type: "length", compare: { op: "gte", value: 1 } },
        { key: "lb", label: "Lb (front)", type: "length", showDiameterHint: true },
        { key: "lb2", label: "Lb' (rear)", type: "length", showDiameterHint: true },
        { key: "la", label: "La (between the 2 bends)", type: "length" },
        { key: "w", label: "W (front lateral to main rollbar)", type: "length" },
        { key: "lc", label: "Lc (curved end cutout)", type: "length" },
      ],
      visuallyVerifiable: false,
      hardFail: true,
    },
    // Each gusset's weld, with the other weld checks (the dimensions above
    // are measured with the other distances). Its answers were once
    // gusset_dimensions' own "weld" column: app.js reads those as these
    // (see answerAlias).
    {
      id: "gusset_welds",
      name: "Gusset welds",
      category: "Welds",
      requirement: "required",
      reference: "2020 FIA 253 Ch.8.3.2.1",
      description: "One row per gusset location confirmed present in " + PART(1) + ": is it welded all around? Its dimensions are measured in " + PART(3) + ".",
      evaluationType: "table",
      rows: (getAnswer) => gussetJunctionRows(getAnswer).filter((r) => getAnswer("gusset_design__" + r.id + "__design").value !== ""),
      columns: WELD_COLUMNS,
      visuallyVerifiable: true,
      hardFail: true,
    },

    // -- 9. Seat mounting points --
    // Each occupant picks their own mount type independently -- stock needs
    // nothing further; 253-65 (chassis shell) and 253-65B (traverse
    // crossmember) each get their own detail table below, whose rows only
    // include the occupant(s) who actually picked that type. Codriver is
    // asked at all only when the car is actually running with one (see
    // Vehicle description); with no codriver, only the driver's own choice
    // (and detail rows) ever appear.
    {
      id: "seat_mount_type_driver",
      name: "Driver seat mount type",
      category: "Seat mounting points",
      requirement: "required",
      reference: "",
      description: "Stock mounting points need no further capture. 253-65 (chassis shell) and 253-65B (traverse crossmember) each have their own minimum plate/tubing spec, captured below once chosen.",
      evaluationType: "choice",
      options: [
        { id: "stock", label: "Stock seat mounts", outcome: "pass" },
        { id: "253-65", label: "253-65: Chassis shell mount", outcome: "pass" },
        { id: "253-65b", label: "253-65B: Traverse crossmember", outcome: "pass" },
      ],
      visuallyVerifiable: true,
      hardFail: false,
    },
    {
      id: "seat_mount_type_codriver",
      name: "Codriver seat mount type",
      category: "Seat mounting points",
      requirement: "required",
      reference: "",
      description: "Stock mounting points need no further capture. 253-65 (chassis shell) and 253-65B (traverse crossmember) each have their own minimum plate/tubing spec, captured below once chosen.",
      showIf: { id: "vehicle_codriver", equals: "yes" },
      evaluationType: "choice",
      options: [
        { id: "stock", label: "Stock seat mounts", outcome: "pass" },
        { id: "253-65", label: "253-65: Chassis shell mount", outcome: "pass" },
        { id: "253-65b", label: "253-65B: Traverse crossmember", outcome: "pass" },
      ],
      visuallyVerifiable: true,
      hardFail: false,
    },
    {
      id: "seat_mount_shell",
      name: "Seat mounting points -- 253-65 chassis shell mount",
      category: "Seat mounting points",
      requirement: "conditional",
      reference: "",
      description: "4 points per occupant, 40cm2 backing plate min, 3mm thickness min, for each.",
      showIf: { any: [{ id: "seat_mount_type_driver", equals: "253-65" }, { id: "seat_mount_type_codriver", equals: "253-65" }] },
      evaluationType: "table",
      rows: (getAnswer) => {
        const rows = [];
        if (getAnswer("seat_mount_type_driver").value === "253-65") {
          rows.push(
            { id: "driver_left_front", label: "Driver left front" }, { id: "driver_right_front", label: "Driver right front" },
            { id: "driver_left_rear", label: "Driver left rear" }, { id: "driver_right_rear", label: "Driver right rear" }
          );
        }
        if (getAnswer("seat_mount_type_codriver").value === "253-65") {
          rows.push(
            { id: "codriver_left_front", label: "Codriver left front" }, { id: "codriver_right_front", label: "Codriver right front" },
            { id: "codriver_left_rear", label: "Codriver left rear" }, { id: "codriver_right_rear", label: "Codriver right rear" }
          );
        }
        return rows;
      },
      columns: [
        { key: "plate_size", label: "Plate size (>=40cm2)", type: "area" },
        { key: "plate_thickness", label: "Plate thickness (>=3mm)", type: "length", compare: { op: "gte", value: 3 } },
      ],
      visuallyVerifiable: true,
      hardFail: false,
    },
    {
      id: "seat_mount_crossmember",
      name: "Seat mounting points -- 253-65B traverse crossmember",
      category: "Seat mounting points",
      requirement: "conditional",
      reference: "",
      description: "One crossmember per occupant, front and rear, square tubing min 35x2.5mm (1.38x0.098in), mounted via its own end plates.",
      showIf: { any: [{ id: "seat_mount_type_driver", equals: "253-65b" }, { id: "seat_mount_type_codriver", equals: "253-65b" }] },
      evaluationType: "table",
      rows: (getAnswer) => {
        const rows = [];
        if (getAnswer("seat_mount_type_driver").value === "253-65b") {
          rows.push({ id: "driver_front", label: "Driver front" }, { id: "driver_rear", label: "Driver rear" });
        }
        if (getAnswer("seat_mount_type_codriver").value === "253-65b") {
          rows.push({ id: "codriver_front", label: "Codriver front" }, { id: "codriver_rear", label: "Codriver rear" });
        }
        return rows;
      },
      columns: [
        { key: "end_plate_size", label: "End plate size (>=40cm2)", type: "area" },
        { key: "end_plate_thickness", label: "End plate thickness (>=3mm)", type: "length", compare: { op: "gte", value: 3 } },
        { key: "square_tube_edge", label: "Square tubing edge (>=38mm)", type: "length", compare: { op: "gte", value: 38 } },
        { key: "square_tube_thickness", label: "Square tubing thickness (>=2.5mm)", type: "length", compare: { op: "gte", value: 2.5 } },
      ],
      visuallyVerifiable: true,
      hardFail: false,
    },
    {
      id: "seat_angle_location",
      name: "Seat angle and location",
      category: "Seat mounting points",
      requirement: "recommended",
      reference: "",
      description: "Most Model 20 HANS devices used in saloon cars need a backrest angle of about 20 degrees from vertical. Minimum 90mm between the inside of the seat backrest and the rollbar.",
      evaluationType: "table",
      rows: [{ id: "driver", label: "Driver" }, { id: "codriver", label: "Codriver" }],
      columns: [
        { key: "backrest_angle", label: "Backrest angle with vertical (deg)", type: "number" },
        { key: "backrest_distance", label: "Backrest distance from rollbar (>=90mm)", type: "length", compare: { op: "gte", value: 90 } },
      ],
      visuallyVerifiable: false,
      hardFail: false,
    },

    // -- 10. Belt anchoring points --
    // Split into 2 sections per the user's own preferred flow: capture
    // every belt's own anchoring LOCATION first (this section), then its
    // distances/angles in their own section below (10b), rather than one
    // table per belt type mixing "where is it anchored" with "is the
    // geometry compliant" the way this app used to. A "new" anchoring
    // point (as opposed to stock or a dedicated bar) is the only case
    // needing its own plate size/thickness -- notApplicableColumns marks
    // those 2 columns N/A on any row that isn't using one, read from this
    // same table's own anchoring answer for that row.
    //
    // Every belt table's own codriver row(s) only apply when the car is
    // actually running with a codriver (same convention seat mounting
    // already uses) -- see beltRows() above.
    {
      id: "belt_shoulder_mount",
      name: "Shoulder belt anchoring points",
      category: "Belt anchoring points",
      requirement: "required",
      reference: "",
      description: "Anchoring point can be S (stock), HB (harness bar), or N (new point, mounted on the shell as near as possible to the centerline of the rear wheels).",
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [
        ["driver_left", "Driver left"], ["driver_right", "Driver right"],
        ["codriver_left", "Codriver left"], ["codriver_right", "Codriver right"],
      ].map(([id, label]) => ({ id, label }))).map((row) => {
        if (getAnswer("belt_shoulder_mount__" + row.id + "__anchoring").value !== "N") row.notApplicableColumns = ["plate_size", "plate_thickness"];
        return row;
      }),
      columns: [
        { key: "anchoring", label: "Anchoring point (S/HB/N)", type: "select", options: [{ id: "S", label: "S (stock)" }, { id: "HB", label: "HB (harness bar)" }, { id: "N", label: "N (new point)" }] },
        { key: "plate_size", label: "Plate size (>=40cm2)", type: "area" },
        { key: "plate_thickness", label: "Plate thickness (>=3mm)", type: "length", compare: { op: "gte", value: 3 } },
      ],
      visuallyVerifiable: false,
      hardFail: true,
    },
    {
      id: "belt_lap_mount",
      name: "Lap belt anchoring points",
      category: "Belt anchoring points",
      requirement: "required",
      reference: "",
      description: "Can re-use stock mounting points if they don't interfere with the cage. New points must be on the chassis shell, not rollcage bars.",
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [
        ["driver_left", "Driver left"], ["driver_right", "Driver right"],
        ["codriver_left", "Codriver left"], ["codriver_right", "Codriver right"],
      ].map(([id, label]) => ({ id, label }))).map((row) => {
        if (getAnswer("belt_lap_mount__" + row.id + "__anchoring").value !== "new") row.notApplicableColumns = ["plate_size", "plate_thickness"];
        return row;
      }),
      columns: [
        { key: "anchoring", label: "Anchoring point", type: "radio", options: [{ id: "stock", label: "Stock" }, { id: "new", label: "New point" }] },
        { key: "plate_size", label: "Plate size (>=40cm2)", type: "area" },
        { key: "plate_thickness", label: "Plate thickness (>=3mm)", type: "length", compare: { op: "gte", value: 3 } },
      ],
      visuallyVerifiable: false,
      hardFail: true,
    },
    {
      id: "belt_anti_submarine_points",
      name: "Anti-submarine belt point count",
      category: "Belt anchoring points",
      hideNotes: true,
      requirement: "required",
      reference: "",
      description: "Anti-submarine belts can be mounted on a dedicated bar (min 38x2.5mm or 40x2mm) or a new anchoring point with a reinforcement plate (min 40cm2, min 3mm).",
      evaluationType: "choice",
      options: [
        { id: "five", label: "5-point belt (single anti-submarine belt, 20-25 deg)", outcome: "pass" },
        { id: "six", label: "6-point belt", outcome: "pass" },
        { id: "seven", label: "7-point belt", outcome: "pass" },
      ],
      visuallyVerifiable: true, hardFail: false,
    },
    {
      id: "belt_five_point_mount",
      name: "5-point belt anchoring points",
      category: "Belt anchoring points",
      requirement: "required", reference: "", description: "",
      showIf: { id: "belt_anti_submarine_points", equals: "five" },
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [{ id: "driver", label: "Driver" }, { id: "codriver", label: "Codriver" }]).map((row) => {
        if (getAnswer("belt_five_point_mount__" + row.id + "__anchoring").value !== "new") row.notApplicableColumns = ["plate_size", "plate_thickness"];
        return row;
      }),
      columns: [
        { key: "anchoring", label: "Anchoring point", type: "radio", options: [{ id: "bar", label: "Bar (>=38x2.5mm or 40x2mm)" }, { id: "new", label: "New point" }] },
        { key: "plate_size", label: "Plate size (>=40cm2)", type: "area" },
        { key: "plate_thickness", label: "Plate thickness (>=3mm)", type: "length", compare: { op: "gte", value: 3 } },
      ],
      visuallyVerifiable: false, hardFail: true,
    },
    {
      id: "belt_six_point_mount",
      name: "6-point belt anchoring points",
      category: "Belt anchoring points",
      requirement: "required", reference: "", description: "",
      showIf: [{ id: "belt_anti_submarine_points", in: ["six", "seven"] }],
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [
        ["driver_left", "Driver left"], ["driver_right", "Driver right"],
        ["codriver_left", "Codriver left"], ["codriver_right", "Codriver right"],
      ].map(([id, label]) => ({ id, label }))).map((row) => {
        if (getAnswer("belt_six_point_mount__" + row.id + "__anchoring").value !== "new") row.notApplicableColumns = ["plate_size", "plate_thickness"];
        return row;
      }),
      columns: [
        { key: "anchoring", label: "Anchoring point", type: "radio", options: [{ id: "bar", label: "Bar" }, { id: "new", label: "New point" }] },
        { key: "plate_size", label: "Plate size (>=40cm2)", type: "area" },
        { key: "plate_thickness", label: "Plate thickness (>=3mm)", type: "length", compare: { op: "gte", value: 3 } },
      ],
      visuallyVerifiable: false, hardFail: true,
    },
    {
      id: "belt_seven_point_mount",
      name: "7th point belt anchoring point",
      category: "Belt anchoring points",
      requirement: "required", reference: "", description: "Fill up the 6-point belt anchoring points first, then add the 7th point here.",
      showIf: { id: "belt_anti_submarine_points", equals: "seven" },
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [{ id: "driver_7th", label: "Driver 7th" }, { id: "codriver_7th", label: "Codriver 7th" }]).map((row) => {
        if (getAnswer("belt_seven_point_mount__" + row.id + "__anchoring").value !== "new") row.notApplicableColumns = ["plate_size", "plate_thickness"];
        return row;
      }),
      columns: [
        { key: "anchoring", label: "Anchoring point", type: "radio", options: [{ id: "bar", label: "Bar" }, { id: "new", label: "New point" }] },
        { key: "plate_size", label: "Plate size (>=40cm2)", type: "area" },
        { key: "plate_thickness", label: "Plate thickness (>=3mm)", type: "length", compare: { op: "gte", value: 3 } },
      ],
      visuallyVerifiable: false, hardFail: true,
    },

    // -- 10b. Belt anchor distances and angles --
    // 253-61c (horizontal angle) and 253-61d (angle between the 2 straps)
    // are 2 genuinely separate FIA drawings, captured as separate elements
    // rather than one merged "belt angle" field -- both are the same
    // measurement on the left and right strap, so each is captured ONCE
    // per occupant rather than per side.
    {
      id: "belt_shoulder_distance_angle",
      name: "Shoulder belt distance and horizontal angle (253-61c)",
      category: "Belt anchor distances and angles",
      requirement: "required",
      reference: "253-61c",
      description: "Pivot point distance from the seat back, and the strap's own angle below horizontal -- the same measurement on both the left and right strap, so captured once per occupant rather than per side.",
      diagram: "253-61c",
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [{ id: "driver", label: "Driver" }, { id: "codriver", label: "Codriver" }]),
      columns: [
        { key: "pivot_distance", label: "Pivot point distance (>90mm)", type: "length", compare: { op: "gt", value: 90 } },
        { key: "horizontal_angle", label: "Horizontal angle -- 253-61c (0-20 deg)", type: "number", compare: { op: "between", min: 0, max: 20 } },
      ],
      visuallyVerifiable: false,
      hardFail: true,
    },
    {
      id: "belt_shoulder_strap_angle",
      name: "Shoulder belt angle between straps (253-61d)",
      category: "Belt anchor distances and angles",
      requirement: "required",
      reference: "253-61d",
      description: "The angle where the left and right shoulder straps converge, viewed from behind -- one shared angle per occupant, not measured per side.",
      diagram: "253-61d",
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [{ id: "driver", label: "Driver" }, { id: "codriver", label: "Codriver" }]),
      columns: [{ key: "strap_angle", label: "Angle between straps -- 253-61d (20-25 deg)", type: "number", compare: { op: "between", min: 20, max: 25 } }],
      visuallyVerifiable: false,
      hardFail: true,
    },
    {
      id: "belt_lap_distance_angle",
      name: "Lap belt angle",
      category: "Belt anchor distances and angles",
      requirement: "required",
      reference: "",
      description: "",
      diagram: "lap-belt-angle",
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [
        { id: "driver_left", label: "Driver left" }, { id: "driver_right", label: "Driver right" },
        { id: "codriver_left", label: "Codriver left" }, { id: "codriver_right", label: "Codriver right" },
      ]),
      columns: [{ key: "belt_angle", label: "Belt angle (10-70 deg)", type: "number", compare: { op: "between", min: 10, max: 70 } }],
      visuallyVerifiable: false,
      hardFail: true,
    },
    {
      id: "belt_five_point_angle",
      name: "5-point belt angle",
      category: "Belt anchor distances and angles",
      requirement: "required", reference: "", description: "",
      showIf: { id: "belt_anti_submarine_points", equals: "five" },
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [{ id: "driver", label: "Driver" }, { id: "codriver", label: "Codriver" }]),
      columns: [{ key: "belt_angle", label: "Belt angle (+20 to +25 deg)", type: "number", compare: { op: "between", min: 20, max: 25 } }],
      visuallyVerifiable: false, hardFail: true,
    },
    {
      id: "belt_six_point_angle",
      name: "6-point belt spacing and angle",
      category: "Belt anchor distances and angles",
      requirement: "required", reference: "", description: "Same spacing and angle on both the left and right anchor, so captured once per occupant rather than per side.",
      showIf: [{ id: "belt_anti_submarine_points", in: ["six", "seven"] }],
      diagram: "belt-six-point-spacing-angle",
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [{ id: "driver", label: "Driver" }, { id: "codriver", label: "Codriver" }]),
      columns: [
        // Rule is stated in inches (4-6in) -- compare is in mm like every
        // other "length" column (tableCellStatus converts the entered
        // value via toMM() before comparing), so the threshold here is the
        // exact inch-to-mm conversion (4in=101.6mm, 6in=152.4mm), not a
        // re-derived or rounded figure.
        { key: "spacing", label: "Space between anchoring points (4-6in)", type: "length", compare: { op: "between", min: 101.6, max: 152.4 } },
        { key: "belt_angle", label: "Belt angle (0 to -20 deg)", type: "number" },
      ],
      visuallyVerifiable: false, hardFail: true,
    },
    {
      id: "belt_seven_point_angle",
      name: "7th point belt angle",
      category: "Belt anchor distances and angles",
      requirement: "required", reference: "", description: "Fill up the 6-point belt spacing/angle first, then add the 7th point here.",
      showIf: { id: "belt_anti_submarine_points", equals: "seven" },
      evaluationType: "table",
      rows: (getAnswer) => beltRows(getAnswer, [{ id: "driver_7th", label: "Driver 7th" }, { id: "codriver_7th", label: "Codriver 7th" }]),
      columns: [{ key: "belt_angle", label: "Belt angle (+20 to +25 deg)", type: "number", compare: { op: "between", min: 20, max: 25 } }],
      visuallyVerifiable: false, hardFail: true,
    },

    // -- 11. Routing of lines --
    {
      id: "routing_of_lines",
      safetyLimit: true, // red when violated, with or without a sanctioning body
      name: "Routing of lines",
      category: "Routing of lines",
      requirement: "required",
      reference: "FIA Article 253",
      description: "Inside the cockpit, the passage of electric cables, fluid lines (except windscreen washer fluid), and fire-suppression-system lines between the bodyshell's side members and the safety cage is forbidden.",
      evaluationType: "table",
      rows: [
        { id: "fuel", label: "Fuel lines" }, { id: "brake", label: "Brake lines" },
        { id: "fire_suppression", label: "Fire suppression system lines" }, { id: "electric", label: "Electric cables" },
      ],
      columns: [{ key: "location", label: "Location / routing", type: "radio", options: [
        { id: "inside_cage", label: "Inside cockpit, inside the safety cage" },
        { id: "between_shell_cage", label: "Inside cockpit, between bodyshell and safety cage", outcome: "fail" },
        { id: "outside_cockpit", label: "Outside cockpit (e.g. under the floor)" },
      ] }],
      visuallyVerifiable: true,
      hardFail: true,
    },

  ];

  const FIA_253_DOCUMENT_BASE = [
    { id: "homologation_route", name: "Construction route", category: "Logbook", requirement: "required", reference: "2020 FIA 253 Ch.8", description: "Is this cage FIA/ASN homologated (exact, unmodified match to homologation papers), or a custom build to 2020 FIA Appendix J Article 253 Chapter 8?", evaluationType: "choice", isRoutingQuestion: true, options: [
      { id: "homologated", label: "FIA/ASN homologated", note: "Rest of this checklist does not apply; verify against homologation papers instead.", outcome: "exempt" },
      { id: "fabricated", label: "FIA 253 Ch.8 custom build", outcome: "pass" },
    ], visuallyVerifiable: false, hardFail: true, hardFailMessage: "No construction route selected or homologation papers not available for a claimed-homologated cage." },
  ]
    .concat(SECTION_1_VEHICLE)
    .concat(SECTION_2_BASE_STRUCTURE)
    .concat(SECTION_3_MAIN_DIAGONALS)
    .concat(SECTION_4_1)
    .concat(SECTION_5_1, SECTION_5_2, SECTION_5_3, SECTION_5_8)
    .concat(SECTION_6_WINDSHIELD);
  // Everything about the front structure, hidden on a half rollcage (see
  // isHalfRollcage) -- on top of any condition an item already has.
  const FRONT_STRUCTURE_ONLY = new Set([
    "installation_constraints", "a_pillar_dimension_a", "windshield_measurements", "front_rollbar_angle",
    "front_feet_forward_of_rollbar", "backstay_distance_upper_laterals", "windshield_distances", "windshield_welds",
    "lateral_main_hoop_welds", "transverse_member_welds",
  ]);
  FIA_253_DOCUMENT_BASE.forEach((el) => {
    if (!FRONT_STRUCTURE_ONLY.has(el.id)) return;
    el.showIf = [NOT_HALF_ROLLCAGE].concat(el.showIf ? (Array.isArray(el.showIf) ? el.showIf : [el.showIf]) : []);
  });
  // The 253-15 bar's own measurements, junctions and welds -- hidden when
  // the cage has none (dimension A stays: it says whether one is needed).
  const WINDSCREEN_PILLAR_BAR_ONLY = new Set(["windshield_measurements", "windshield_distances", "windshield_welds"]);
  FIA_253_DOCUMENT_BASE.forEach((el) => {
    if (WINDSCREEN_PILLAR_BAR_ONLY.has(el.id)) el.showIf = el.showIf.concat([{ id: "a_pillar_reinforcement", notEquals: "none" }]);
  });

  // ---- NASA Rally Sport variances on the FIA base ----
  const NASA_NEW_CONSTRUCTION_ELEMENTS = insertElements(
    patchElements(FIA_253_DOCUMENT_BASE, {
      homologation_route: {
        reference: "NRS GRR 3.7.2",
      },
      roof_bars: {
        reference: "2020 FIA 253 Ch.8.3.2.1.3; NRS GRR 3.7.2(2) excludes 253-13",
        description: "253-13 (no front roof corner support) is NOT permitted for NASA new construction per NRS GRR 3.7.2(2). Pick 253-12 or 253-14.",
        // RB-4 is one of the 4 roof bar choices in NASA Rally Sport GRR
        // Appendix B (grandfathering requirements) §2.2, Required Element 2:
        // a single roof diagonal, starting from either front side, plus one
        // gusset in the plane of the roof at each of the 2 corners the
        // diagonal doesn't reach. Grandfathered cages only -- still offered
        // here so an existing cage can be described, but it fails new
        // construction (built to FIA 253).
        addOptions: [{
          id: "rb-4", label: "RB-4: Single diagonal + roof gussets (NASA Appendix B §2.2)", diagram: "rb-4", outcome: "fail",
          note: "RB-4 is a NASA Appendix B §2.2 option for grandfathered cages only -- new construction (logbooks from 2025) must use FIA 253-12 or 253-14.",
        }],
        // The FIA base's note on these is written for rally (253-12/253-14
        // only); for NASA, a single diagonal with those 2 roof gussets is
        // RB-4 on a grandfathered cage.
        optionOverrides: {
          "single-front-left": { note: "Not an FIA 253-12/253-14 layout, so not accepted for NASA new construction. On a grandfathered cage, NASA's Appendix B §2.2 accepts a single roof diagonal as RB-4 when there is one gusset in the plane of the roof at each of the 2 corners the diagonal doesn't reach." },
          "single-front-right": { note: "Not an FIA 253-12/253-14 layout, so not accepted for NASA new construction. On a grandfathered cage, NASA's Appendix B §2.2 accepts a single roof diagonal as RB-4 when there is one gusset in the plane of the roof at each of the 2 corners the diagonal doesn't reach." },
        },
        hardFailMessage: "No roof bar present (253-13 is disallowed for NASA new construction).",
      },
      transverse_members_253_1: {
        optionOverrides: {
          halo: { outcome: "fail", note: "The MRC-4 halo hoop is a NASA Appendix B §2.1 option for grandfathered cages only -- new construction (logbooks from 2025) must be built to FIA 253." },
        },
      },
    }),
    []
  ).concat(FIA_253_COMMON_TAIL);

  // ARA: on each side, at least one door bar must be primary tubing (1.75" x
  // 0.095") -- and a continuous one: half bars alone at the primary size
  // don't count. (FIA lets every door bar use the secondary spec.) The
  // continuous tube(s) of each design, by its Tube specifications rows.
  function doorContinuousTubeRows(doorVal, side) {
    if (isDoor9Intersection(doorVal)) return ["d9x_" + side + "_continuous"];
    if (isDoor9Bent(doorVal)) return ["d9bent_" + side + "_upper", "d9bent_" + side + "_lower"];
    if (doorVal === "253-10") return ["d10_" + side + "_upper"];
    if (doorVal === "253-11") return ["d11_" + side];
    if (doorVal === "253-8") return ["d8_" + side];
    if (doorVal === "nascar") return ["nascar_" + side + "_upper"];
    if (doorVal === "single-bar") return ["singlebar_" + side];
    return [];
  }
  // Tube specifications row check (elm.rowFail): the reason a continuous
  // door tube row fails, when none of its side's continuous tubes is
  // marked primary (once they're all answered); null otherwise.
  function araDoorPrimaryRowFail(getAnswer, rowId) {
    const m = /^(?:d9x|d9bent|d10|d11|d8|nascar|singlebar)_(left|right)/.exec(rowId);
    if (!m) return null;
    const rows = doorContinuousTubeRows(getAnswer("door_bars_" + m[1]).value, m[1]);
    if (!rows.includes(rowId)) return null;
    const specs = rows.map((r) => getAnswer("tubing_bar_classification__" + r + "__spec").value);
    if (specs.some((v) => !v) || specs.includes("primary")) return null;
    return "ARA: at least one continuous door bar on each side must use the primary tubing (1.75\" x 0.095\") -- half bars at that size don't count.";
  }

  // ---- ARA (American Rally Association) variances on the FIA base ----
  const ARA_NEW_CONSTRUCTION_ELEMENTS = insertElements(
    patchElements(FIA_253_DOCUMENT_BASE, {
      homologation_route: {
        reference: "ARA RTR 2.2.2(c)(2)",
        optionOverrides: {
          homologated: { note: "Rest of this checklist does not apply; verify against homologation papers instead. ARA's no-bolt-together rule (RTR 2.2.2(c)(4)) still applies regardless of homologation status." },
        },
      },
      primary_tubing: { reference: ARA_REF, requirements: ARA_PRIMARY_REQ },
      secondary_tubing: { reference: ARA_REF, requirements: ARA_SECONDARY_STD_REQ },
      tubing_bar_classification: { rowFail: araDoorPrimaryRowFail },
      a_pillar_reinforcement: {
        reference: "ARA RTR 2.2.2(c)(2)(a); 2020 FIA 253 Ch.8.3.2.1.4",
        description: "ARA is explicit: new cages without windscreen supports will NOT be accepted for logbooking whenever dimension A exceeds 200mm -- which is the case for essentially all cars.",
      },
      a_pillar_dimension_a: {
        description: "Requires 253-15 windscreen pillar reinforcement if dimension A exceeds 200mm (which is the case for essentially all cars) -- mandatory regardless of dimension A for an ARA logbook.",
      },
    }),
    []
  ).concat(FIA_253_COMMON_TAIL);

  // ---- CARS/CRC (Canadian Association of Rallysport) variances on the FIA base ----
  const CARS_NEW_CONSTRUCTION_ELEMENTS = insertElements(
    patchElements(FIA_253_DOCUMENT_BASE, {
      homologation_route: { reference: "CARS NRR 12.3.2.3" },
      primary_tubing: { reference: CARS_REF, requirements: CARS_PRIMARY_REQ },
      secondary_tubing: { reference: CARS_REF, requirements: CARS_SECONDARY_REQ },
    }),
    [
      {
        after: "tubing_bar_classification",
        element: {
          id: "tube_sample_documentation",
          name: "Material certificate and tube sample",
          category: "Welds",
          requirement: "required",
          reference: "CARS NRR 12.3.2.5",
          description: "A material certificate or original sales receipt detailing the tubing material must be presented. For every tube size used in the cage, an unpainted sample section 45cm long and bent 60 degrees must be presented as part of the initial log book inspection.",
          evaluationType: "attestation",
          visuallyVerifiable: false,
          hardFail: true,
          hardFailMessage: "Material certificate/receipt and/or the required tube sample section(s) are not available for initial inspection.",
        },
      },
    ]
  ).concat(FIA_253_COMMON_TAIL);

    const ARA_RULES = {
    org: "ARA",
    orgFullName: "American Rally Association",
    sourceDocuments: [
      { title: "American Rally Association Rally Technical Rules (RTR), 2026 Edition, through Bulletin 2026-8", relevantSections: "2.2.2 Roll Over Protection, 2.2.3 Protective Padding" },
      { title: "2020 FIA Appendix J Article 253, Chapter 8 (WMSC 09.10.2020)", relevantSections: "8.1-8.4 -- the document ARA RTR 2.2.2(c)(2) requires new-construction cages to comply with" },
    ],
    lastReviewed: "2026-08-04",
    logbookCutoffDate: "2009-01-01",
    cutoffNote: "Per ARA RTR 2.2.2(c)(2): logbooks issued after January 1, 2009 must be built to FIA Article 253 specifications (or be FIA homologated). Vehicles already log-booked to the older 2006 Rally America roll cage specifications remain valid subject to the additional requirements in RTR 2.2.2(c)(3).",
    notCoveredNote: "ARA's own RTR text is much shorter than NASA's -- it mostly points straight at the FIA document rather than re-describing configuration options. Unlike NASA, ARA's RTR does not restate the FIA mounting-plate area/thickness table, nor mandate a gusset weld-inspection corner cut. Those items are cited to the base FIA document only, not to an ARA-specific rule. ARA also does not offer NASA's non-FIA MRC-4 (halo hoop) or RB-4 (roof) options, and does not have a NASA-style scrutineer-preapproved stock-car door bar allowance.",
    paths: {
      new_construction: {
        label: "New Construction",
        appliesWhen: "Logbook to be issued on or after 2009-01-01",
        reference: "ARA RTR 2.2.2(c)(2)",
        note: "A cage that is FIA/ASN homologated and unmodified from its homologation, with original certification documentation, is exempt from the remainder of this checklist -- it must instead match its FIA homologation papers exactly. Note that ARA RTR 2.2.2(c)(4) states no bolt-together cages are allowed \"regardless of homologation status\" -- unlike NASA, this specific rule is not waived even on the homologated route, so it's worth confirming separately if you pick that route.",
        elements: ARA_NEW_CONSTRUCTION_ELEMENTS,
      },
      grandfathered: {
        label: "Existing Logbook (2006 Rally America Spec)",
        appliesWhen: "Logbook issued before 2009-01-01, roll cage built to 2006 Rally America roll cage specifications",
        reference: "ARA RTR 2.2.2(c)(3)",
        note: "ARA's grandfathering provision is narrower than NASA's: it applies specifically to vehicles with roll cages built to the 2006 Rally America roll cage specifications, which remain valid for competition \"until further notice\" subject to four additional requirements below. ARA's RTR does not otherwise describe the 2006 Rally America spec itself, so the base structure is checked only for presence here, not against a specific rule text.",
        elements: [
          {
            id: "base_structure_2006_ra",
            name: "2006 Rally America-spec structure present",
            category: "structure",
            requirement: "required",
            reference: "ARA RTR 2.2.2(c)(3) (base structure per the 2006 Rally America roll cage specifications, not reproduced here)",
            description: "A recognizable rollcage structure built to the 2006 Rally America roll cage specifications is present. This checklist doesn't have that 2006 document's own text -- confirm the base structure's validity with an ARA scrutineer directly.",
            evaluationType: "attestation",
            visuallyVerifiable: false,
            hardFail: true,
            hardFailMessage: "No identifiable 2006 Rally America-spec rollcage structure, or its validity hasn't been confirmed with a scrutineer.",
          },
          {
            id: "sill_and_extra_door_bar",
            name: "Sill bar + extra door bar (each side)",
            category: "structure",
            requirement: "required",
            reference: "ARA RTR 2.2.2(c)(3)(i)",
            description: "A sill bar and at least one additional door bar is required on each side.",
            evaluationType: "boolean",
            diagram: "sillbar",
            tubing: [{ classification: "minimum", label: "Sill bar / extra door bar tubing", reference: "ARA RTR 2.2.2(c)(3)(iv)", options: ARA_ADDON_TUBING }],
            visuallyVerifiable: true,
            hardFail: true,
            hardFailMessage: "Missing sill bar or additional door bar on one or both sides.",
          },
          {
            id: "main_hoop_corner_diagonals",
            name: "Diagonals to top corners of main hoop",
            category: "structure",
            requirement: "required",
            reference: "ARA RTR 2.2.2(c)(3)(ii)",
            description: "Diagonals to each corner of the top of the main hoop are required, whether located in the plane of the main hoop or the rear backstays.",
            evaluationType: "boolean",
            diagram: "253-7",
            tubing: [{ classification: "minimum", label: "Diagonal tubing", reference: "ARA RTR 2.2.2(c)(3)(iv)", options: ARA_ADDON_TUBING }],
            visuallyVerifiable: true,
            hardFail: true,
            hardFailMessage: "Missing diagonal bracing to one or both top corners of the main hoop.",
          },
          {
            id: "windscreen_support_each_side",
            name: "Windscreen support (each side)",
            category: "structure",
            requirement: "required",
            reference: "ARA RTR 2.2.2(c)(3)(iii)",
            description: "A windscreen support is required on each side, running from the front cage foot (within 4 inches of it) to within 6 inches of the transverse windshield bar.",
            evaluationType: "boolean",
            diagram: "253-15",
            tubing: [{ classification: "minimum", label: "Windscreen support tubing", reference: "ARA RTR 2.2.2(c)(3)(iv)", options: ARA_ADDON_TUBING }],
            visuallyVerifiable: true,
            hardFail: true,
            hardFailMessage: "Windscreen support missing on one or both sides, or doesn't meet the specified span.",
          },
          {
            id: "mounting_method",
            name: "Mounting method",
            category: "mounting",
            requirement: "required",
            reference: "ARA RTR 2.2.2(c)(4)",
            description: "All roll cages must be fully welded at all joints. Cages with bolt-together design members are not allowed, regardless of homologation status -- this applies to every ARA car, including this grandfathered path.",
            evaluationType: "boolean",
            visuallyVerifiable: true,
            hardFail: true,
            hardFailMessage: "Bolt-together cage construction found -- not allowed under ARA rules regardless of vintage or homologation status.",
          },
        ],
      },
    },
  };

  const CARS_RULES = {
    org: "CARS",
    orgFullName: "Canadian Association of Rallysport (CRC)",
    sourceDocuments: [
      { title: "2026-03 CARS Rule Book, Technical Rules Section 12", relevantSections: "12.3.2 Roll Over Protection, 12.3.2.6 Protective Padding" },
      { title: "CARS Appendix: Rollcages January 1, 2000 to December 31, 2008 (grandfathering reference)", relevantSections: "Full document" },
      { title: "CARS Appendix: Rollcages up to January 1, 2000 (grandfathering reference, not separately modeled here)", relevantSections: "Noted for awareness only" },
      { title: "2020 FIA Appendix J Article 253, Chapter 8 (WMSC 09.10.2020)", relevantSections: "8.1-8.4 -- the document CARS NRR 12.3.2 requires new-construction cages to comply with" },
    ],
    lastReviewed: "2026-08-04",
    logbookCutoffDate: "2009-01-01",
    cutoffNote: "Per CARS NRR 12.3.2.3: log books issued after January 1, 2009 must be fitted with a safety cage built to FIA Article 253 specifications or FIA homologated. The grandfathered path here covers CARS's own 2000-2008 appendix; cars log-booked before January 1, 2000 follow an even older, distinctly different standard not fully modeled in this checklist (see the grandfathered path's note).",
    notCoveredNote: "CARS's own rule text (as sourced here) does not mention a Docol R8 tubing alternate the way ARA and NASA do, and does not restate an FIA-253-style blanket ban on bolted/dismountable joints for new construction -- so neither is asserted here for CARS. It does add two things neither ARA nor NASA state: body-contact padding is worded as mandatory (\"must be provided\"), not just recommended, and initial log book inspection requires a physical tube sample (per tube size used, 45cm long, bent 60 degrees) plus a material certificate or purchase receipt.",
    paths: {
      new_construction: {
        label: "New Construction",
        appliesWhen: "Logbook to be issued on or after 2009-01-01",
        reference: "CARS NRR 12.3.2.3",
        note: "A cage that is FIA/ASN homologated and unmodified from its homologation is exempt from the remainder of this checklist -- it must instead match its FIA homologation papers exactly.",
        elements: CARS_NEW_CONSTRUCTION_ELEMENTS,
      },
      grandfathered: {
        label: "Existing Logbook (2000-2008 Appendix)",
        appliesWhen: "Logbook issued before 2009-01-01",
        reference: "CARS Appendix: Rollcages January 1, 2000 to December 31, 2008",
        note: "This checklist models CARS's 2000-2008 grandfathering appendix, which is a complete standalone specification (not a short add-on list like ARA's). Cars log-booked before January 1, 2000 follow an even older, materially different standard (weight-based single tubing size, main hoop + front hoop + backstays + a required lower sill bar, no stated door-bar or diagonal-member requirement) that is not modeled here -- consult a CARS scrutineer directly for those. Both eras also allow an alternate-material/alternate-design path via a certified engineering stress test (1.5g lateral, 5.5g fore-aft, 7.5g vertical), not modeled as a checklist item here.",
        elements: [
          {
            id: "base_structure_present",
            name: "Base structure present",
            category: "structure",
            requirement: "required",
            reference: "Appendix 29.1.4-29.1.5",
            description: "A structural framework of main rollbar + front rollbar (or main rollbar + two lateral rollbars), their connecting members, diagonal members, backstays, and mounting points. Rollbars must be one continuous piece per hoop, smooth and even, cold-bent with a centerline bend radius at least 3x the tube diameter.",
            evaluationType: "boolean",
            visuallyVerifiable: true,
            hardFail: true,
            hardFailMessage: "No identifiable rollcage base structure.",
          },
          {
            id: "backstays_gf",
            name: "Backstays",
            category: "structure",
            requirement: "required",
            reference: "Appendix 29.1.10",
            description: "Compulsory. Attached near the roofline and top outer bends of the main rollbar, at least 30 degrees from vertical, running rearward, straight, close to the interior side panels. Mountings reinforced by plates of at least 60cm2 each (or a single bolt in double shear with a welded sleeve).",
            evaluationType: "boolean",
            visuallyVerifiable: true,
            hardFail: true,
            hardFailMessage: "Backstays missing, under 30 degrees from vertical, or mounting reinforcement plates undersized.",
          },
          {
            id: "diagonal_members_gf",
            name: "Diagonal members",
            category: "structure",
            requirement: "required",
            reference: "Appendix 29.1.11",
            description: "Graduated requirement within this era: at least one diagonal is the baseline minimum for all cars in this era; two diagonals (in the main hoop or the backstays) are mandatory for logbooks issued after January 1, 2002; and for logbooks issued after January 1, 2007, both diagonals must specifically be in the main hoop. Where two members meet, the connection must be gusseted.",
            evaluationType: "choice",
            options: [
              { id: "two_main_hoop", label: "Two diagonals, both in the main hoop (meets the post-2007 standard)", outcome: "pass" },
              { id: "two_either_plane", label: "Two diagonals, in main hoop and/or backstays (meets the post-2002 standard)", outcome: "pass" },
              { id: "one_diagonal", label: "One diagonal only (era baseline minimum)", outcome: "pass" },
              { id: "none", label: "No diagonal present", outcome: "fail" },
            ],
            visuallyVerifiable: true,
            hardFail: true,
            hardFailMessage: "No diagonal member present, or the count/location doesn't meet the standard applicable to this logbook's issue date.",
          },
          {
            id: "roof_bars_gf",
            name: "Roof reinforcement bar(s)",
            category: "structure",
            requirement: "required",
            reference: "Appendix 29.1.12",
            description: "Effective January 1, 2007, all vehicles in this era must have at least one roof reinforcement bar. Vehicles with logbooks issued after January 1, 2007 must have two roof reinforcement bars.",
            evaluationType: "choice",
            options: [
              { id: "two_bars", label: "Two roof reinforcement bars (meets the post-2007-logbook standard)", outcome: "pass" },
              { id: "one_bar", label: "One roof reinforcement bar", outcome: "pass" },
              { id: "none", label: "No roof reinforcement bar present", outcome: "fail" },
            ],
            visuallyVerifiable: true,
            hardFail: true,
            hardFailMessage: "No roof reinforcement bar present (required for all cars in this era effective Jan 1, 2007).",
          },
          {
            id: "door_bars_present_gf",
            name: "Door bars",
            category: "structure",
            requirement: "required",
            reference: "Appendix 29.1.9",
            description: "One or more longitudinal members fitted at each side of the vehicle. May be removable. Upper attachment point must not be higher than half the door-opening height.",
            evaluationType: "boolean",
            diagram: "253-9",
            visuallyVerifiable: true,
            hardFail: true,
            hardFailMessage: "No door bars present.",
          },
          {
            id: "mounting_feet_gf",
            name: "Mounting feet",
            category: "mounting",
            requirement: "required",
            reference: "Appendix 29.1.14",
            description: "Minimum one mounting point per leg of the main/lateral rollbar, per front-rollbar leg, and per backstay. Each foot: reinforcement plate at least 3mm thick, at least 3 bolts, at least 120cm2 area, welded to the bodyshell.",
            evaluationType: "boolean",
            visuallyVerifiable: true,
            hardFail: true,
            hardFailMessage: "Fewer than the minimum mounting points, or plates don't meet the size/thickness/bolt requirements.",
          },
          {
            id: "gusset_bends_joints_gf",
            name: "Gussets at bends and joints",
            category: "gussets",
            requirement: "required",
            reference: "Appendix 29.1.15",
            description: "Gussets or corner braces required joining the front continuous tubing (front rollbar or lateral rollbar) and any brace tubing. Gusset thickness must equal the cage tube wall thickness, minimum 5cm long where contacting the tube, welded along the full length, corners relieved for weld inspection.",
            evaluationType: "boolean",
            visuallyVerifiable: true,
            hardFail: false,
          },
          {
            id: "door_aperture_gf",
            name: "Minimum door aperture",
            category: "structure",
            requirement: "conditional",
            reference: "Appendix 29.1.17",
            description: "For logbooks issued after January 1, 2002: the cage's presence in the door aperture must meet dimensional limits (A >= 300mm, B <= 250mm, C <= 300mm, D <= 100mm from the upper windscreen corner, E <= half the door aperture height). Requires direct measurement, not a photo estimate.",
            evaluationType: "attestation",
            visuallyVerifiable: false,
            hardFail: false,
          },
          {
            id: "windscreen_aperture_gf",
            name: "Minimum windscreen aperture",
            category: "structure",
            requirement: "conditional",
            reference: "Appendix 29.1.18",
            description: "For logbooks issued after January 1, 2003: in frontal projection, reinforcements of bends/junctions at the upper corners of the front roll-cage must be visible only through the windscreen area (per the referenced drawing).",
            evaluationType: "attestation",
            visuallyVerifiable: false,
            hardFail: false,
          },
          {
            id: "tubing_gf",
            name: "Tubing material and size",
            category: "material",
            requirement: "required",
            reference: "Appendix 29.1.13",
            description: "Highly recommended for all events, but required for FIA-sanctioned championship events: CDS or DOM unalloyed carbon steel per the primary/secondary table below. For all other CARS classes and events, a simpler flat spec (1.75in x 0.12in for every part of the cage) is also acceptable.",
            evaluationType: "boolean",
            tubing: [
              { classification: "primary", label: "Main rollbar / lateral rollbar tubing", reference: "Appendix 29.1.13", options: CARS_GF_PRIMARY_TUBING },
              { classification: "secondary", label: "Lateral half-rollbars and other cage parts", reference: "Appendix 29.1.13", options: CARS_GF_SECONDARY_TUBING },
            ],
            visuallyVerifiable: false,
            hardFail: false,
          },
        ],
      },
    },
  };

  // ---- No sanctioning body: the FIA 253 checklist as a design/safety
  // capture tool only. Compliance with any rulebook isn't judged (see
  // app.js's complianceJudged), so its tubing entries just need a size
  // entered; the safety score still rates the design. Also the checklist
  // every PassTech-imported sanctioning body (below) uses -- those are
  // judged in Part 6 against their own rollover protection rule instead.
  const AGNOSTIC_ELEMENTS = patchElements(FIA_253_DOCUMENT_BASE, {
    homologation_route: { reference: "" },
    primary_tubing: { reference: "Size check depends on the sanctioning body -- see " + PART(6) },
    secondary_tubing: { reference: "Size check depends on the sanctioning body -- see " + PART(6) },
  }).concat(FIA_253_COMMON_TAIL);
  // ---- Generic FIA Appendix J Article 253 (2020), Chapter 8 ----
  // The FIA base checklist judged as written, with FIA's own minimum tube
  // sizes (Ch.8.3.3), which are metric: 45 x 2.5 or 50 x 2.0 mm for the
  // main rollbar, lateral rollbars and their rear connections; 38 x 2.5 or
  // 40 x 2.0 mm for everything else -- cold drawn seamless unalloyed
  // carbon steel, min 350 N/mm2 (DOM, welded before it's drawn, isn't
  // seamless -- left for the inspector). The usual imperial sizes are accepted as
  // equivalent even where they're a hair under (1.75" = 44.45 mm, a
  // 0.095" wall = 2.41 mm): 1.75" x 0.095" / 2.0" x 0.083" for the main
  // structure, 1.5" x 0.095" / 1.6" x 0.083" for the rest -- the same
  // sizes NASA, ARA and CARS state. Other materials aren't covered by that
  // table -- left for the inspector (manualOnly).
  const FIA_REF = "2020 FIA 253 Ch.8.3.3";
  const mm = (v) => v / 25.4;
  const FIA_PRIMARY_REQ = [
    { material: "cds", label: "Cold drawn seamless carbon steel (min 350 N/mm2)", combos: [{ minDiameterIn: mm(45), minThicknessIn: mm(2.5) }, { minDiameterIn: mm(50), minThicknessIn: mm(2.0) }, { minDiameterIn: 1.75, minThicknessIn: 0.095 }, { minDiameterIn: 2.0, minThicknessIn: 0.083 }] },
    { material: "cds_dom", label: "DOM (welded, then drawn -- not seamless)", manualOnly: true },
    { material: "docol_r8", label: "Docol R8", manualOnly: true },
    { material: "t45", label: "T45", manualOnly: true },
    { material: "chromoly_4130", label: "4130 chromoly", manualOnly: true },
  ];
  const FIA_SECONDARY_REQ = [
    { material: "cds", label: "Cold drawn seamless carbon steel (min 350 N/mm2)", combos: [{ minDiameterIn: mm(38), minThicknessIn: mm(2.5) }, { minDiameterIn: mm(40), minThicknessIn: mm(2.0) }, { minDiameterIn: 1.5, minThicknessIn: 0.095 }, { minDiameterIn: 1.6, minThicknessIn: 0.083 }] },
    { material: "cds_dom", label: "DOM (welded, then drawn -- not seamless)", manualOnly: true },
    { material: "docol_r8", label: "Docol R8", manualOnly: true },
    { material: "t45", label: "T45", manualOnly: true },
    { material: "chromoly_4130", label: "4130 chromoly", manualOnly: true },
  ];
  // ---- FIA 253 editions, by the car's homologation date ----
  // FIA chains its editions itself (2025 text, Art. 253-8): Ch.8.1-8.3 apply
  // to cars homologated from 1/1/2021 (homologated or ASN-certified cages
  // only); cars homologated 2017-2020 refer to the 2020 text, cars before
  // 2017 to the 2016 text -- which carries dates of its own. For a car not
  // homologated with the FIA, its date is the year its technical passport
  // (logbook) was first issued. ctx = { edition: "current" | "2020" |
  // "2016", year } (app.js fiaRuleContext; year is the edition's last year
  // while the car's isn't known). An element's byDate(value, ctx,
  // getAnswer): { status: "pass" | "fail", note } overriding its answer's
  // own outcome, or null.
  const FIA_EDITIONS = [
    { id: "current", label: "Current text (cars homologated from 2021)", from: 2021, lastYear: 9999 },
    { id: "2020", label: "2020 text (cars homologated 2017 to 2020)", from: 2017, lastYear: 2020 },
    { id: "2016", label: "2016 text (cars homologated before 2017)", from: 0, lastYear: 2016 },
    // Period texts, picked by hand to judge an older car by the rules of its
    // day (the FIA itself sends every car before 2017 to the 2016 text):
    // FIA Appendix J yearbooks, historic database. 1994 rewrote the cage
    // rules (a cage for everyone, backstays, one diagonal, a 45/50 mm main
    // hoop); 1995-2001 changed details only (door bars up to half the door
    // height, the suspension-mount envelope, steel chemistry).
    { id: "1994", label: "1994-2001 text (period rules)", auto: false, lastYear: 2001 },
    { id: "1990", label: "1990-1993 text (period rules)", auto: false, lastYear: 1993 },
  ];
  const isPeriodEdition = (ctx) => ctx.edition === "1994" || ctx.edition === "1990";
  const periodRef = (ctx) => "FIA 253-8, " + (ctx.edition === "1990" ? "1990-1993" : "1994-2001") + " text";
  const FIA_X_MAIN_DIAGONALS = ["253-7-1", "253-7-2"];
  const FIA_BACKSTAY_DIAGONALS = ["253-20", "253-20-right", "253-21-1", "253-21-2", "253-22"];
  const FIA_ROOF_DESIGNS = ["253-12-1", "253-12-2", "253-13", "253-14"];
  const FIA_DOOR_DESIGNS = ["253-9-intersection-1", "253-9-intersection-2", "253-9-bent", "253-9-bent-2", "253-10", "253-11", "253-8", "nascar"];
  // The driver's side ("left" / "right"), or null while the drive
  // configuration isn't answered.
  function driverSide(getAnswer) {
    const v = getAnswer("vehicle_drive_side").value;
    return v === "rhd" ? "right" : v === "lhd" ? "left" : null;
  }
  const soloCar = (getAnswer) => getAnswer("vehicle_codriver").value === "no";
  function fiaDoorBarByDate(side) {
    return (v, ctx, getAnswer) => {
      if (isPeriodEdition(ctx)) return periodRule("door_bars_" + side, v, ctx, getAnswer);
      if (v === "253-8" && ctx.edition === "2016" && ctx.year < 2007) return { status: "pass", note: "253-8 is allowed for cars homologated before 2007 (FIA 253-8.3.2.1.2, 2016)." };
      if (v === "253-8") return { status: "fail", note: "253-8 is only allowed for cars homologated before 2007 (FIA 253-8.3.2.1.2, 2016): from 2007 the door bars must follow 253-9, 253-10 or 253-11." };
      // Without a co-driver, door bars are only required on the driver's side.
      if ((v === "none" || v === "single-bar") && soloCar(getAnswer) && driverSide(getAnswer) && driverSide(getAnswer) !== side) {
        return { status: "pass", note: "Without a co-driver, door bars are only required on the driver's side (FIA 253-8.3.2.1.2)." };
      }
      return null;
    };
  }
  // The period texts: one diagonal (main rollbar or backstays), door bars,
  // roof bars, windscreen pillar bars and backstay diagonals optional; a
  // home-built cage the norm. 1990-1993 also accepted a rollbar alone in
  // rallies (Group N, Groups A/B up to 2000 cc), only recommended the
  // diagonal in rallies, and asked for 38 x 2.5 / 40 x 2.0 tubes throughout.
  function periodRule(id, v, ctx, getAnswer) {
    const ref = periodRef(ctx);
    if (id === "main_structure_layout") {
      if (v === "half-rollcage" && ctx.edition === "1990") return { status: "warn", note: "A rollbar alone (main hoop and rear struts) was allowed in rallies for Group N cars, and Groups A/B up to 2000 cc; other cars needed a cage (" + ref + ")." };
      return null;
    }
    if (id === "main_hoop_diagonals") {
      const one = v === "diag-left" || v === "diag-right" || FIA_X_MAIN_DIAGONALS.includes(v)
        || (v === "none" && FIA_BACKSTAY_DIAGONALS.includes(getAnswer("backstay_diagonals").value));
      if (one) return { status: "pass", note: "One diagonal member was required, on the main rollbar or between the backstays (" + ref + ")." };
      if (v === "none" && ctx.edition === "1990") return { status: "warn", note: "One diagonal was required, except in rallies where it was only recommended (" + ref + ")." };
      return null;
    }
    if (id === "door_bars_left" || id === "door_bars_right") return { status: "pass", note: "Door bars were optional" + (ctx.edition === "1990" ? ", their top no higher than a third of the door height" : ", their top no higher than half the door height (a third in 1994)") + " (" + ref + ")." };
    if (id === "roof_bars") return { status: "pass", note: "Roof reinforcement was optional (" + ref + ")." };
    if (id === "a_pillar_reinforcement") return v === "none" ? { status: "pass", note: "The windscreen pillar reinforcement was optional (offered from 1995) (" + ref + ")." } : null;
    if (id === "backstay_diagonals") return v === "none" ? { status: "pass", note: "Backstay diagonals were optional (" + ref + ")." } : null;
    if (id === "homologation_route") return null;
    return null;
  }
  const FIA_DATE_RULES = {
    // Within the suspension mounting points: in the text from 1996.
    cage_within_suspension_points: (v, ctx) => (v === "no" && isPeriodEdition(ctx) && (ctx.edition === "1990" || ctx.year < 1996)
      ? { status: "pass", note: "Not in the " + periodRef(ctx).replace("FIA 253-8, ", "") + (ctx.edition === "1994" ? " before 1996" : "") + ": the cage having to stay between the front and rear suspension mounts came in 1996 (FIA 253-8). Still a safety concern." } : null),
    main_structure_layout: (v, ctx, getAnswer) => (isPeriodEdition(ctx) ? periodRule("main_structure_layout", v, ctx, getAnswer) : null),
    main_hoop_diagonals: (v, ctx, getAnswer) => {
      if (isPeriodEdition(ctx)) return periodRule("main_hoop_diagonals", v, ctx, getAnswer);
      if (ctx.edition !== "2016" || ctx.year >= 2002) return null;
      const note = "Cars homologated before 2002 need one diagonal member: 253-4, 253-5 or 253-6 (FIA 253-8.3.2.1.1, 2016).";
      if (v === "diag-left" || v === "diag-right") return { status: "pass", note };
      // 253-4 / 253-6: the one diagonal in the backstays' plane.
      if (v === "none" && FIA_BACKSTAY_DIAGONALS.includes(getAnswer("backstay_diagonals").value)) return { status: "pass", note: note + " The backstay diagonal is that member here." };
      return null;
    },
    backstay_diagonals: (v, ctx, getAnswer) => {
      if (isPeriodEdition(ctx)) return periodRule("backstay_diagonals", v, ctx, getAnswer);
      if (v !== "none") return null;
      if (ctx.edition === "2016") return { status: "pass", note: "Backstay diagonals are optional in the 2016 text (FIA 253-8.3.2.2)." };
      if (ctx.year < 2020) return { status: "pass", note: "253-20 is compulsory only for cars homologated from 2020 (FIA 253-8.3.2.1.1, 2020)." };
      return null;
    },
    door_bars_left: fiaDoorBarByDate("left"),
    door_bars_right: fiaDoorBarByDate("right"),
    roof_bars: (v, ctx, getAnswer) => (isPeriodEdition(ctx) ? periodRule("roof_bars", v, ctx, getAnswer) : ctx.edition === "2016" && ctx.year < 2005
      ? { status: "pass", note: "Roof reinforcement is optional for cars homologated before 2005 (FIA 253-8.3.2.2, 2016)." } : null),
    a_pillar_reinforcement: (v, ctx, getAnswer) => (isPeriodEdition(ctx) ? periodRule("a_pillar_reinforcement", v, ctx, getAnswer) : v === "none" && ctx.edition === "2016" && ctx.year < 2006
      ? { status: "pass", note: "The windscreen pillar reinforcement is optional for cars homologated before 2006 (FIA 253-8.3.2.2, 2016)." } : null),
    homologation_route: (v, ctx) => (v === "fabricated" && ctx.edition === "current"
      ? { status: "fail", note: "For cars homologated from 2021 -- or whose technical passport was first issued from 2021 -- the FIA only accepts a cage homologated by the FIA, or homologated or certified by an ASN: a home-built cage depends on your ASN's own rules." } : null),
  };
  // The 2016 text's minimum configuration (Art. 253-8.3.2.3) for cars
  // homologated from 2002: 253-35A/B/C with a co-driver, 253-36A/B/C (the
  // driver's side) without -- all a 253-7 X and door bars (253-8 at
  // least), then a roof reinforcement (B, from 2005) and the 253-15 (C,
  // from 2006). { name, reference, status, message, jumpTo } for Part 7, or
  // null when it doesn't apply.
  // A minimum configuration check: applies(ctx), band(year) -> [letter,
  // "years" wording].
  function minConfigCheck(id, reference, applies, band) {
   return {
    id,
    run: (getAnswer, ctx) => {
      if (!applies(ctx)) return null;
      if (!["253-1", "253-2", "253-3"].includes(getAnswer("main_structure_layout").value)) return null;
      const [letter, when] = band(ctx.year);
      const solo = soloCar(getAnswer);
      const drawing = (solo ? "253-36" : "253-35") + letter;
      const name = "Minimum configuration (Drawing " + drawing + ")";
      const missing = [], unanswered = [];
      let jumpTo = null;
      const need = (ok, label, id) => {
        if (ok === null) { unanswered.push(label); jumpTo = jumpTo || id; }
        else if (!ok) { missing.push(label); jumpTo = jumpTo || id; }
      };
      const main = getAnswer("main_hoop_diagonals").value;
      need(main ? FIA_X_MAIN_DIAGONALS.includes(main) : null, "two main rollbar diagonals (253-7)", "main_hoop_diagonals");
      const door = (side) => { const d = getAnswer("door_bars_" + side).value; return d ? FIA_DOOR_DESIGNS.includes(d) : null; };
      const sides = solo ? (driverSide(getAnswer) ? [driverSide(getAnswer)] : null) : ["left", "right"];
      if (sides) sides.forEach((side) => need(door(side), "a " + side + " door bar (253-8 to 253-11)", "door_bars_" + side));
      else need(door("left") || door("right") ? true : door("left") === null || door("right") === null ? null : false, "a door bar on the driver's side", "door_bars_left");
      if (letter !== "A") { const r = getAnswer("roof_bars").value; need(r ? FIA_ROOF_DESIGNS.includes(r) : null, "a roof reinforcement (253-12 to 253-14)", "roof_bars"); }
      if (letter === "C") { const a = getAnswer("a_pillar_reinforcement").value; need(a ? a !== "none" : null, "the windscreen pillar reinforcement (253-15)", "a_pillar_reinforcement"); }
      if (missing.length) return { name, reference, status: "fail", message: "Cars homologated " + when + " need at least " + drawing + ": missing " + missing.join(", ") + ".", jumpTo };
      if (unanswered.length) return { name, reference, status: "warn", message: "Still to answer: " + unanswered.join(", ") + ".", jumpTo };
      return { name, reference, status: "pass", message: "Meets " + drawing + ", the minimum for cars homologated " + when + "." };
    },
   };
  }
  const FIA_MIN_CONFIG_CHECK = minConfigCheck("fia_min_config", "FIA 253-8.3.2.3 (2016)",
    (ctx) => ctx.edition === "2016" && ctx.year >= 2002,
    (year) => (year <= 2004 ? ["A", "2002 to 2004"] : year === 2005 ? ["B", "in 2005"] : ["C", "from 2006"]));
  function withFiaDateRules(elements) {
    return elements.map((el) => (FIA_DATE_RULES[el.id] ? Object.assign({}, el, { byDate: FIA_DATE_RULES[el.id] }) : el));
  }

  const FIA_RULES = {
    org: "FIA",
    editions: FIA_EDITIONS,
    orgFullName: "FIA Appendix J Article 253 (generic)",
    sourceDocuments: [{ title: "2020 FIA Appendix J Article 253, Chapter 8 (WMSC 09.10.2020)", relevantSections: "8.1-8.4" }],
    paths: {
      new_construction: {
        label: "New Construction",
        reference: "2020 FIA Appendix J Article 253, Chapter 8",
        note: "Judged against the FIA text itself, with no sanctioning body's own variations -- a cage homologated by the FIA/an ASN must instead match its homologation papers.",
        elements: withFiaDateRules(patchElements(FIA_253_DOCUMENT_BASE, {
          homologation_route: { reference: "2020 FIA 253 Ch.8.2" },
          primary_tubing: {
            reference: FIA_REF,
            description: "Main rollbar, lateral rollbars and their rear connections (backstays) -- FIA minimum 45 x 2.5 mm or 50 x 2.0 mm (1.75\" x 0.095\" or 2.0\" x 0.083\" accepted as equivalent).",
            requirements: FIA_PRIMARY_REQ,
            // The 1990-1993 text: 38 x 2.5 / 40 x 2.0 for every member.
            requirementsByEdition: { "1990": FIA_SECONDARY_REQ },
          },
          secondary_tubing: {
            reference: FIA_REF,
            description: "Half-lateral rollbars and every other part of the cage -- FIA minimum 38 x 2.5 mm or 40 x 2.0 mm (1.5\" x 0.095\" or 1.6\" x 0.083\" accepted as equivalent).",
            requirements: FIA_SECONDARY_REQ,
          },
        }).concat(FIA_253_COMMON_TAIL)),
        checks: [FIA_MIN_CONFIG_CHECK],
      },
    },
  };


  // ---- OMAE (Greece): Technical regulations of safety systems (J 253) 2026 ----
  // A Greek translation of FIA Art. 253 with "for national events only"
  // variations. A home-built cage is allowed for any car (FIA's current
  // text only takes homologated or certified ones), built to the old
  // Ch.8.2-8.3 text -- the 2020 one, with the 2016 text's dates merged back
  // in. ctx.year: the car's homologation year (9999 -- the newest rules --
  // while it isn't known); ctx.vehicle.omaeClass: Part 7's car category; ctx.discipline: the entry's
  // discipline (one OMAE entry per discipline).
  const OMAE_REF = "OMAE J253 2026";
  // The car category question (rally, hillclimb, circuit): some rally cars
  // must have a homologated cage.
  const OMAE_VEHICLE_QUESTIONS = [
    { key: "omaeClass", label: "Car category", options: [
      { id: "", label: "Any other car (home-built cage allowed)" },
      { id: "fia-cage", label: "Rally1, Rally2, R5, S1600, S2000-Rally or WRC (FIA-homologated cage)" },
      { id: "asn-cage", label: "Rally3, Rally4, Rally5, R2, R3 or R4 (FIA- or ASN-homologated cage)" },
    ] },
  ];
  // The discipline: one OMAE entry per discipline (omaeRules below).
  const omaeDiscipline = (ctx) => ctx.discipline || "";
  function omaeDoorBarByDate(side) {
    return (v, ctx, getAnswer) => {
      if (v === "253-8" && omaeDiscipline(ctx) === "drift") {
        return { status: "warn", note: "Drift: one door bar (253-8) is enough only with the original doors and their factory side-impact bars; with other doors (e.g. polycarbonate) or the factory bars removed, 2 bars are needed (253-9, 253-10 or 253-11) -- " + OMAE_REF + " 8.3.2.1.2." };
      }
      if (v === "253-8" && ctx.year < 2007) return { status: "pass", note: "253-8 is allowed for cars homologated before 2007 (" + OMAE_REF + " 8.3.2.1.2)." };
      if (v === "253-8") return { status: "fail", note: "253-8 is only allowed for cars homologated before 2007 (" + OMAE_REF + " 8.3.2.1.2): from 2007 the door bars must follow 253-9, 253-10 or 253-11." };
      // Without a co-driver, the driver's side only -- except in drift,
      // which needs door bars on both sides.
      if ((v === "none" || v === "single-bar") && omaeDiscipline(ctx) !== "drift" && soloCar(getAnswer) && driverSide(getAnswer) && driverSide(getAnswer) !== side) {
        return { status: "pass", note: "Without a co-driver, door bars are only required on the driver's side (" + OMAE_REF + " 8.3.2.1.2)." };
      }
      return null;
    };
  }
  const OMAE_DATE_RULES = {
    main_hoop_diagonals: (v, ctx, getAnswer) => {
      if (ctx.year >= 2002) return null;
      const note = "Cars homologated before 2002 need one diagonal member: 253-4, 253-5 or 253-6 (" + OMAE_REF + " 8.3.2.1.1).";
      if (v === "diag-left" || v === "diag-right") return { status: "pass", note };
      if (v === "none" && FIA_BACKSTAY_DIAGONALS.includes(getAnswer("backstay_diagonals").value)) return { status: "pass", note: note + " The backstay diagonal is that member here." };
      return null;
    },
    backstay_diagonals: (v, ctx) => (v === "none" && ctx.year < 2020
      ? { status: "pass", note: "253-20 is compulsory only for cars homologated from 2020 (" + OMAE_REF + " 8.3.2.1.1)." } : null),
    door_bars_left: omaeDoorBarByDate("left"),
    door_bars_right: omaeDoorBarByDate("right"),
    roof_bars: (v, ctx) => (ctx.year < 2005
      ? { status: "pass", note: "Roof reinforcement is compulsory only for cars homologated from 2005 (" + OMAE_REF + " 8.3.2.1.3)." } : null),
    a_pillar_reinforcement: (v, ctx) => (v === "none" && ctx.year < 2006
      ? { status: "pass", note: "The windscreen pillar reinforcement is compulsory only for cars homologated from 2006 (" + OMAE_REF + " 8.3.2.1.4)." } : null),
    homologation_route: (v, ctx) => {
      const cls = ctx.vehicle && ctx.vehicle.omaeClass;
      if (v === "fabricated" && cls === "fia-cage") return { status: "fail", note: "Rally1, Rally2, R5, S1600, S2000-Rally and WRC cars must have an FIA-homologated cage (" + OMAE_REF + " Art. 8)." };
      if (v === "fabricated" && cls === "asn-cage") return { status: "fail", note: "Rally3, Rally4, Rally5 and R2 to R4 cars must have a cage homologated by the FIA or an ASN (" + OMAE_REF + " Art. 8)." };
      if (v === "homologated" && cls === "fia-cage") return { status: "pass", note: "It must be homologated by the FIA itself (in an extension of the car's homologation form), not only by an ASN." };
      return null;
    },
  };
  // The minimum configuration for cars homologated 2002 to 2007 (253-35A/B/C,
  // 253-36A/B/C); from 2008 the current one, which the design items check.
  const OMAE_MIN_CONFIG_CHECK = minConfigCheck("omae_min_config", OMAE_REF + " 8.3.2.3",
    (ctx) => ctx.year >= 2002 && ctx.year <= 2007,
    (year) => (year <= 2004 ? ["A", "2002 to 2004"] : year === 2005 ? ["B", "in 2005"] : ["C", "2006 to 2007"]));
  // Dragster: the cage welded to the body -- no bolted feet (OMAE's
  // approval aside, for a body that can't be welded to).
  const OMAE_DRAGSTER_WELDED_CHECK = {
    id: "omae_dragster_welded",
    run: (getAnswer, ctx) => {
      if (omaeDiscipline(ctx) !== "dragster") return null;
      const rows = ["front_left", "front_right", "main_hoop_left", "main_hoop_right", "backstay_left", "backstay_right"];
      const types = rows.map((r) => getAnswer("mounting_feet_design__" + r + "__mount_type").value);
      const name = "Dragster: cage welded to the body", reference = OMAE_REF + " 8.3.2.6";
      if (types.includes("bolted")) return { name, reference, status: "fail", message: "A dragster's cage must be welded to the body, not bolted -- bolting only for a body that can't be welded to (e.g. some Audis), with OMAE's approval. Removable joints aren't allowed either.", jumpTo: "mounting_feet_design" };
      if (types.some((t) => t !== "welded")) return { name, reference, status: "warn", message: "Still to answer: whether each mounting foot is welded.", jumpTo: "mounting_feet_design" };
      return { name, reference, status: "pass", message: "Every mounting foot is welded." };
    },
  };
  // One entry per discipline, each listed under that discipline's group:
  // the same rules, with the discipline's own (drift's door bars, a
  // dragster's welded cage).
  function omaeRules(discipline, disciplineGroup, disciplineName) {
    return {
      org: "OMAE",
      orgFullName: "OMAE (Greece) -- " + disciplineName,
      disciplineGroup,
      discipline,
      datedRules: true,
      vehicleQuestions: discipline === "drift" || discipline === "dragster" ? [] : OMAE_VEHICLE_QUESTIONS,
      sourceDocuments: [{ title: "OMAE Technical regulations of safety systems (J 253) 2026", relevantSections: "8" }],
      paths: {
        new_construction: {
          label: "New Construction",
          reference: "OMAE J253 2026, Art. 8",
          note: "OMAE's translation of FIA Art. 253 with its national variations: a home-built cage is allowed for any car, with relaxations for older cars by their homologation year.",
          elements: patchElements(FIA_253_DOCUMENT_BASE, {
            homologation_route: { reference: OMAE_REF + " Art. 8" },
            primary_tubing: { reference: OMAE_REF + " 8.3.3", description: "Main rollbar, lateral rollbars and backstays -- 45 x 2.5 mm or 50 x 2.0 mm (1.75\" x 0.095\" or 2.0\" x 0.083\"), cold drawn seamless carbon steel.", requirements: FIA_PRIMARY_REQ },
            secondary_tubing: { reference: OMAE_REF + " 8.3.3", description: "Half-lateral rollbars and every other part of the cage -- 38 x 2.5 mm or 40 x 2.0 mm (1.5\" x 0.095\" or 1.6\" x 0.083\"), cold drawn seamless carbon steel.", requirements: FIA_SECONDARY_REQ },
          }).concat(FIA_253_COMMON_TAIL).map((el) => (OMAE_DATE_RULES[el.id] ? Object.assign({}, el, { byDate: OMAE_DATE_RULES[el.id] }) : el)),
          checks: [OMAE_MIN_CONFIG_CHECK, OMAE_DRAGSTER_WELDED_CHECK],
        },
      },
    };
  }


  // ---- FFSA (France): Article 253 2026 with its "Note France" ----
  // For French national and regional events, the 2026 text's Ch.8.1-8.3
  // (a home-built cage allowed, close to FIA's 2020 text) apply to cars
  // whose technical passport was created from 1/1/2015; cars with an
  // earlier passport -- and slalom cars, always -- use the FIA 2016 text,
  // whose own dates go by the car's homologation year. ctx (contextFor):
  // { edition: "ffsa2026" | "2016", year: the car's homologation year (the
  // edition's last year while unknown), discipline }.
  const FFSA_REF = "FFSA Art. 253 2026";
  const FFSA_PASSPORT_QUESTION = { key: "passportYear", type: "year", label: "Technical passport first issued (year)", placeholder: "e.g. 2012" };
  function ffsaContext(discipline) {
    return (carYear, vehicle) => {
      const n = parseInt(vehicle.passportYear, 10);
      const passport = n >= 1950 && n <= 2100 ? n : null;
      const edition = discipline === "slalom" || (passport != null && passport < 2015) ? "2016" : "ffsa2026";
      const note = discipline === "slalom" ? "Slalom: checked against the FIA 2016 text, whatever the passport date (" + FFSA_REF + ", Art. 8)."
        : passport == null ? "No technical passport year yet: checked against the FFSA 2026 text (passports from 2015). An older passport goes by the FIA 2016 text."
        : edition === "2016" ? "Technical passport from " + passport + " (before 2015): checked against the FIA 2016 text."
        : "Technical passport from " + passport + ": checked against the FFSA 2026 text.";
      return { edition, year: carYear != null ? carYear : edition === "2016" ? 2016 : 9999, discipline, note };
    };
  }
  const ffsaDrift = (ctx) => ctx.discipline === "drift";
  const FFSA_DRIFT_NOTE = "Drift Pro/Elite: a 6-point FIA cage with an X or at least one door bar on the driver's side, and a diagonal from the top of the main rollbar (" + "FFSA drift technical rules 2026, Art. 2).";
  function ffsaDoorBar(side) {
    return (v, ctx, getAnswer) => {
      if (ffsaDrift(ctx)) {
        // At least one door bar (or an X) on the driver's side; the other
        // side is free.
        const drv = driverSide(getAnswer);
        if (drv && side !== drv && (v === "none" || v === "single-bar")) return { status: "pass", note: FFSA_DRIFT_NOTE };
        if (v === "253-8" || v === "single-bar") return { status: "pass", note: FFSA_DRIFT_NOTE };
        return null;
      }
      if (v === "253-8" && ctx.edition === "2016" && ctx.year < 2007) return { status: "pass", note: "253-8 is allowed for cars homologated before 2007 (FIA 253-8.3.2.1.2, 2016)." };
      if (v === "253-8") return { status: "fail", note: ctx.edition === "2016" ? "253-8 is only allowed for cars homologated before 2007 (FIA 253-8.3.2.1.2, 2016)." : "The FFSA 2026 text asks for 253-9, 253-10 or 253-11 door bars (" + FFSA_REF + " 8.3.2.1.2)." };
      if ((v === "none" || v === "single-bar") && soloCar(getAnswer) && driverSide(getAnswer) && driverSide(getAnswer) !== side) {
        return { status: "pass", note: "Without a co-driver, door bars are only required on the driver's side (Art. 253-8.3.2.1.2)." };
      }
      return null;
    };
  }
  const FFSA_DATE_RULES = {
    main_hoop_diagonals: (v, ctx, getAnswer) => {
      if (ffsaDrift(ctx) && (v === "diag-left" || v === "diag-right")) return { status: "pass", note: FFSA_DRIFT_NOTE };
      return FIA_DATE_RULES.main_hoop_diagonals(v, ctx, getAnswer);
    },
    // Optional in both texts (253-22 only goes with a 253-14 roof).
    backstay_diagonals: (v) => (v === "none" ? { status: "pass", note: "Backstay diagonals are optional (Art. 253-8.3.2.2.1); 253-22 goes with a 253-14 roof." } : null),
    door_bars_left: ffsaDoorBar("left"),
    door_bars_right: ffsaDoorBar("right"),
    roof_bars: (v, ctx) => {
      if (ffsaDrift(ctx)) return { status: "pass", note: FFSA_DRIFT_NOTE };
      if (ctx.edition === "2016" && ctx.year < 2005) return { status: "pass", note: "Roof reinforcement is optional for cars homologated before 2005 (FIA 253-8.3.2.2, 2016)." };
      if (v === "253-13") return { status: "pass", note: "253-13 is one of the roof designs the text allows (253-12, 253-13 or 253-14) -- though it leaves a front roof corner unsupported." };
      return null;
    },
    a_pillar_reinforcement: (v, ctx) => {
      if (v !== "none") return null;
      if (ffsaDrift(ctx)) return { status: "pass", note: FFSA_DRIFT_NOTE };
      if (ctx.edition === "2016" && ctx.year < 2006) return { status: "pass", note: "The windscreen pillar reinforcement is optional for cars homologated before 2006 (FIA 253-8.3.2.2, 2016)." };
      return null;
    },
  };
  const FFSA_MIN_CONFIG_CHECK = minConfigCheck("ffsa_min_config", "FIA 253-8.3.2.3 (2016)",
    (ctx) => ctx.edition === "2016" && ctx.year >= 2002 && ctx.discipline !== "drift",
    (year) => (year <= 2004 ? ["A", "2002 to 2004"] : year === 2005 ? ["B", "in 2005"] : ["C", "from 2006"]));
  function ffsaRules(discipline, disciplineGroup, disciplineName) {
    return {
      org: "FFSA",
      orgFullName: "FFSA (France) -- " + disciplineName,
      disciplineGroup,
      discipline,
      datedRules: true,
      contextFor: ffsaContext(discipline),
      vehicleQuestions: discipline === "slalom" ? [] : [FFSA_PASSPORT_QUESTION],
      sourceDocuments: [{ title: "FFSA Article 253 -- Equipement de sécurité Gr. N-A-R-GT-F2000 2026 (with its Notes France), and Article 253 2016", relevantSections: "8" }],
      paths: {
        new_construction: {
          label: "New Construction",
          reference: FFSA_REF + ", Art. 8",
          note: "The FFSA's Article 253 for French national and regional events: a home-built cage is allowed; cars with a technical passport from before 2015 (and slalom cars) are checked against the FIA 2016 text.",
          elements: patchElements(FIA_253_DOCUMENT_BASE, {
            homologation_route: { reference: FFSA_REF + " 8.1" },
            primary_tubing: { reference: FFSA_REF + " 8.3.3", description: "Main rollbar, lateral rollbars and backstays -- 45 x 2.5 mm or 50 x 2.0 mm (1.75\" x 0.095\" or 2.0\" x 0.083\"), cold drawn seamless carbon steel. (Cars on the FFSA's list of cars allowed a 38 or 40 mm main rollbar may use the smaller size.)", requirements: FIA_PRIMARY_REQ },
            secondary_tubing: { reference: FFSA_REF + " 8.3.3", description: "Every other part of the cage -- 38 x 2.5 mm or 40 x 2.0 mm (1.5\" x 0.095\" or 1.6\" x 0.083\"), cold drawn seamless carbon steel.", requirements: FIA_SECONDARY_REQ },
          }).concat(FIA_253_COMMON_TAIL).map((el) => (FFSA_DATE_RULES[el.id] ? Object.assign({}, el, { byDate: FFSA_DATE_RULES[el.id] }) : el)),
          checks: [FFSA_MIN_CONFIG_CHECK],
        },
      },
    };
  }

  // ---- SCCNH Climb to the Clouds 2027: Annex A roll cages ----
  // The FIA base checklist judged by the Annex. The class picker
  // (vehicle.orgClass) picks the cage the class uses: roll cage A (an FIA
  // 253 rally style cage, A.2), roll cage B (a lighter cage, A.3), or an
  // FIA homologated cage run as designed (Open Lite, Rally). The design
  // items take its rules through byDate (ctx from contextFor); rules
  // across items are Part 7 checks.
  const CTTC_ORG = "sccnh-climb-to-the-clouds";
  const CTTC_REF = "CTTC 2027 Annex A";
  const CTTC_CLASSES = [
    { id: "A", label: "Roll cage A -- Unlimited, Time Attack, Electric (accepted in every class)" },
    { id: "B", label: "Roll cage B -- Open, Production, Vintage Exhibition" },
    { id: "fia", label: "FIA homologated cage, run as designed -- Open Lite, Rally" },
  ];
  const cttcCage = () => { const c = (vehicleSource() || {}).orgClass; return c === "B" || c === "fia" ? c : "A"; };
  const CTTC_CAGE_NAME = { A: "Roll cage A", B: "Roll cage B", fia: "An FIA homologated cage" };
  function cttcWeightLbs(getAnswer) {
    const v = getAnswer("vehicle_weight").value;
    const n = v && typeof v === "object" ? parseFloat(v.value) : NaN;
    if (!n || isNaN(n)) return null;
    return v.unit === "lb" ? n : n * 2.20462;
  }
  // A.1.7.2's minimum tube sizes by the car's weight: DOM, Docol R8 and
  // sizes for either.
  const inch = (d, t) => ({ minDiameterIn: d, minThicknessIn: t });
  const CTTC_TUBING_TIERS = [
    { fits: (w) => w < 1200, label: "under 1200 lbs",
      primary: { any: [inch(1.25, 0.095)] }, secondary: { any: [inch(1.25, 0.09)] } },
    { fits: (w) => w <= 2500, label: "1200 to 2500 lbs",
      primary: { any: [inch(1.5, 0.095), inch(1.25, 0.12)] }, secondary: { any: [inch(1.25, 0.095), inch(1.375, 0.08)] } },
    { fits: (w) => w <= 4000, label: "over 2500 to 4000 lbs",
      primary: { dom: [inch(1.75, 0.095)], docol: [inch(1.75, 0.083)], any: [inch(2.0, 0.083), inch(mm(45), mm(2.5)), inch(mm(50), mm(2.0))] },
      secondary: { dom: [inch(1.5, 0.095)], docol: [inch(1.5, 0.083)], any: [inch(1.6, 0.083), inch(mm(38), mm(2.5)), inch(mm(40), mm(2.0))] } },
    { fits: () => true, label: "over 4000 lbs",
      primary: { dom: [inch(1.75, 0.12)], docol: [inch(1.75, 0.095)] }, secondary: { dom: [inch(1.5, 0.12)], docol: [inch(1.5, 0.095)] } },
  ];
  // No weight yet: the 2501 to 4000 lbs sizes (a Part 7 check asks for it).
  function cttcTubingTier(getAnswer) {
    const w = cttcWeightLbs(getAnswer);
    return w == null ? CTTC_TUBING_TIERS[2] : CTTC_TUBING_TIERS.find((t) => t.fits(w));
  }
  function cttcTubingReq(kind, getAnswer) {
    if (cttcCage() === "fia") return kind === "primary" ? FIA_PRIMARY_REQ : FIA_SECONDARY_REQ;
    const s = cttcTubingTier(getAnswer)[kind];
    const combos = (m) => (s[m] || []).concat(s.any || []);
    return [
      { material: "cds_dom", label: "DOM (min 350 N/mm2)", combos: combos("dom") },
      { material: "docol_r8", label: "Docol R8", combos: combos("docol") },
      { material: "cds", label: "Cold drawn seamless (the rule asks for DOM or Docol R8)", manualOnly: true },
      { material: "t45", label: "T45 (the rule asks for DOM or Docol R8)", manualOnly: true },
      { material: "chromoly_4130", label: "4130 chromoly (the rule asks for DOM or Docol R8)", manualOnly: true },
    ];
  }
  const cttcSolo = (g) => g("vehicle_codriver").value === "no";
  const cttcTwo = (g) => g("vehicle_codriver").value === "yes";
  const CTTC_DOOR_9 = ["253-9-intersection-1", "253-9-intersection-2", "253-9-bent", "253-9-bent-2"];
  const CTTC_DOOR_WITH_SILL = ["253-10", "253-11", "253-8", "nascar"];
  const CTTC_DOOR_NAME = { "253-9-intersection-1": "253-9 X", "253-9-intersection-2": "253-9 X", "253-9-bent": "253-9 (2 bars, 1 bend)", "253-9-bent-2": "253-9 (2 bars, 2 bends)", "253-10": "253-10", "253-11": "253-11", "253-8": "253-8", nascar: "NASCAR door bars" };
  const isX = (v, prefix) => v === prefix + "-1" || v === prefix + "-2";
  const pass = (note) => ({ status: "pass", note });
  const fail = (note) => ({ status: "fail", note });
  const warn = (note) => ({ status: "warn", note });
  // Cage A's roof and backstay bars come as a pair (A.2.4): 253-14 + 253-22
  // or 253-12 + 253-21; with a single occupant, also one roof bar and one
  // backstay diagonal from the driver's side.
  function cttcARoofBackstay(g) {
    const roof = g("roof_bars").value, back = g("backstay_diagonals").value, drv = driverSide(g);
    if (!roof || !back) return null;
    if (roof === "253-14" && back === "253-22") return pass("Option 1: 253-14 roof bars with 253-22 backstay diagonals (" + CTTC_REF + ".2.4).");
    if (isX(roof, "253-12") && isX(back, "253-21")) return pass("Option 2: 253-12 roof bars with 253-21 backstay diagonals (" + CTTC_REF + ".2.4).");
    const singleRoof = roof === "single-front-left" || roof === "single-front-right";
    const singleBack = back === "253-20" || back === "253-20-right";
    if (singleRoof || singleBack) {
      if (singleRoof && singleBack) {
        if (cttcTwo(g)) return fail("A single roof bar with a single backstay diagonal is only for a car with a single occupant: with 2, option 1 (253-14 + 253-22) or 2 (253-12 + 253-21) (" + CTTC_REF + ".2.4).");
        if (!cttcSolo(g) || !drv) return warn("A single roof bar with a single backstay diagonal: only with a single occupant, both from the driver's side -- answer the occupants and the drive side in Part 1 (" + CTTC_REF + ".2.4).");
        const roofOk = roof === "single-front-" + drv, backOk = back === (drv === "left" ? "253-20" : "253-20-right");
        if (roofOk && backOk) return pass("Single occupant: one roof bar and one backstay diagonal, both from the driver's side (" + CTTC_REF + ".2.4).");
        return fail("With a single occupant, the roof bar starts at the front corner on the driver's side and the backstay diagonal at the top of the main rollbar on the driver's side (" + drv + ") (" + CTTC_REF + ".2.4).");
      }
      return fail("A single roof bar goes with a single backstay diagonal (single occupant only); otherwise option 1 (253-14 + 253-22) or 2 (253-12 + 253-21) (" + CTTC_REF + ".2.4).");
    }
    return fail("Roll cage A's roof and backstay bars come as a pair: 253-14 with 253-22, or 253-12 with 253-21 -- not a mix (" + CTTC_REF + ".2.4).");
  }
  function cttcDoorBar(side) {
    return (v, ctx, g) => {
      const cage = cttcCage();
      if (cage === "fia") return pass("An FIA homologated cage is run as designed: it must match its homologation papers (" + CTTC_REF + ".1.2).");
      const ref = CTTC_REF + (cage === "A" ? ".2.5" : ".3.6");
      if (v === "none" || v === "single-bar") return fail("Each side needs one of the accepted door bar designs: 253-9, or 253-10, 253-11, 253-8 or NASCAR door bars with a sill bar (" + ref + ").");
      const sill = (g("door_bars_" + side).extra || {}).sill_bar;
      if (CTTC_DOOR_WITH_SILL.includes(v)) {
        if (sill === "no") return fail(CTTC_DOOR_NAME[v] + " door bars need a sill bar (" + ref + "): only the 253-9 designs are accepted without one.");
        if (sill !== "yes") return warn(CTTC_DOOR_NAME[v] + " door bars are accepted with a sill bar -- say whether there's one (" + ref + ").");
      }
      if (!CTTC_DOOR_9.includes(v) && !CTTC_DOOR_WITH_SILL.includes(v)) return null;
      // Cage A with 2 occupants: the same design on both sides.
      const other = g("door_bars_" + (side === "left" ? "right" : "left")).value;
      if (cage === "A" && !cttcSolo(g) && other && CTTC_DOOR_NAME[other] && CTTC_DOOR_NAME[other] !== CTTC_DOOR_NAME[v]) {
        return cttcTwo(g) ? fail("With 2 occupants, roll cage A has the same door bar design on both sides (" + ref + ").")
          : warn("With 2 occupants, roll cage A has the same door bar design on both sides; with the driver only, they may differ -- answer the occupants in Part 1 (" + ref + ").");
      }
      return pass(CTTC_DOOR_NAME[v] + (CTTC_DOOR_WITH_SILL.includes(v) ? " with a sill bar" : "") + ": accepted for " + CTTC_CAGE_NAME[cage].toLowerCase() + " (" + ref + ").");
    };
  }
  const CTTC_RULE_HOOKS = {
    homologation_route: (v) => {
      const cage = cttcCage();
      if (cage === "fia") return v === "homologated"
        ? pass("Run as designed, with complete documentation (" + CTTC_REF + ".1.2). Still no bolt-together joints and no aluminium (A.1.4, A.1.5).")
        : fail("A home-built cage isn't an FIA homologated cage: pick roll cage A (or B where the class allows it) as the class.");
      return v === "homologated"
        ? pass("An FIA homologated cage counts as " + CTTC_CAGE_NAME[cage].toLowerCase() + " with 253-15 on both sides and the tube sizes (" + CTTC_REF + ".1.3), and its documentation (A.1.2).")
        : pass("A home-built cage, checked against " + CTTC_CAGE_NAME[cage].toLowerCase() + " (" + CTTC_REF + (cage === "A" ? ".2" : ".3") + ").");
    },
    main_structure_layout: (v) => {
      const cage = cttcCage();
      if (cage === "B" && v === "253-2") return fail("Roll cage B's base structure is 253-1 or 253-3: the 253-2 layout (two lateral rollbars) is only accepted for roll cage A (" + CTTC_REF + ".3.2).");
      if (v === "half-rollcage") return fail("A half rollcage (a main rollbar and backstays with nothing in front) is not accepted (" + CTTC_REF + ".2.2).");
      return null;
    },
    main_hoop_diagonals: (v, ctx, g) => {
      const cage = cttcCage();
      if (cage === "fia") return pass("Run as designed (" + CTTC_REF + ".1.2).");
      if (isX(v, "253-7")) return pass("The 253-7 main rollbar X (" + CTTC_REF + (cage === "A" ? ".2.3.1" : ".3.3") + ").");
      if (cage === "A") return fail("Roll cage A requires the 253-7 main rollbar X (" + CTTC_REF + ".2.3.1).");
      if (v === "diag-left" || v === "diag-right") {
        const drv = driverSide(g);
        if (!drv) return warn("One diagonal: its top on the driver's side -- answer the drive side in Part 1 (" + CTTC_REF + ".3.3).");
        return v === "diag-" + drv ? pass("One diagonal, its top on the driver's side (" + CTTC_REF + ".3.3).")
          : fail("A single main rollbar diagonal has its top on the driver's side (" + drv + ") (" + CTTC_REF + ".3.3).");
      }
      return fail("Roll cage B's main rollbar has a 253-7 X, or one diagonal with its top on the driver's side (" + CTTC_REF + ".3.3).");
    },
    backstay_diagonals: (v, ctx, g) => {
      const cage = cttcCage();
      if (cage === "fia") return pass("Run as designed (" + CTTC_REF + ".1.2).");
      if (cage === "A") return cttcARoofBackstay(g);
      const main = g("main_hoop_diagonals").value;
      if (isX(main, "253-7")) return pass("With a 253-7 X in the main rollbar, no backstay diagonal is required (" + CTTC_REF + ".3.4).");
      if (isX(v, "253-21")) return pass("A 253-21 X (" + CTTC_REF + ".3.4).");
      if (v === "253-20" || v === "253-20-right") {
        const drv = driverSide(g);
        if (!drv) return warn("One backstay diagonal, its top on the passenger's side -- answer the drive side in Part 1 (" + CTTC_REF + ".3.4).");
        return v === (drv === "left" ? "253-20-right" : "253-20") ? pass("One diagonal opposing the main rollbar diagonal: its top on the passenger's side (" + CTTC_REF + ".3.4).")
          : fail("The single backstay diagonal starts at the top corner on the passenger's side, opposite the main rollbar diagonal, and runs down to the rear foot on the driver's side (" + CTTC_REF + ".3.4).");
      }
      if (v === "253-22") return warn("253-22 isn't one of roll cage B's backstay designs with a single main rollbar diagonal (a 253-21 X, or one diagonal opposing it) -- ask the Chief of Tech (" + CTTC_REF + ".3.4).");
      return fail("With a single main rollbar diagonal, the backstays need a 253-21 X or one diagonal opposing it (" + CTTC_REF + ".3.4).");
    },
    roof_bars: (v, ctx, g) => {
      const cage = cttcCage();
      if (cage === "fia") return pass("Run as designed (" + CTTC_REF + ".1.2).");
      if (cage === "A") return cttcARoofBackstay(g);
      if (isX(v, "253-12")) return pass("Option 1: a 253-12 roof X (" + CTTC_REF + ".3.5).");
      if (v === "single-front-left" || v === "single-front-right") {
        const drv = driverSide(g);
        if (!drv) return warn("One roof bar from the front corner on the driver's side -- answer the drive side in Part 1 (" + CTTC_REF + ".3.5).");
        return v === "single-front-" + drv ? pass("Option 2: one roof bar from the front corner on the driver's side, with gussets in the other two corners (see Part 7) (" + CTTC_REF + ".3.5).")
          : fail("A single roof bar starts at the front corner on the driver's side (" + drv + ") (" + CTTC_REF + ".3.5).");
      }
      if (v === "none") return pass("Option 3: no roof bars, with a gusset in each of the four top corners (see Part 7) and the 253-15 windscreen pillar reinforcement on each side (" + CTTC_REF + ".3.5).");
      return warn("Not one of roll cage B's roof designs (a 253-12 X, one roof bar with 2 corner gussets, or 4 corner gussets) -- ask the Chief of Tech (" + CTTC_REF + ".3.5).");
    },
    door_bars_left: cttcDoorBar("left"),
    door_bars_right: cttcDoorBar("right"),
    a_pillar_reinforcement: (v, ctx, g) => {
      const cage = cttcCage();
      // Roll cage B: only without roof bars (A.3 item 4, A.3.5 option 3).
      if (cage === "B") {
        const roof = g ? g("roof_bars").value : "";
        if (roof === "none") return v === "none" ? fail("Roll cage B without roof bars requires the 253-15 windscreen pillar reinforcement on each side (" + CTTC_REF + ".3.5, option 3).") : null;
        return v === "none" ? pass("Not required for roll cage B with roof bars (" + CTTC_REF + ".3).") : null;
      }
      if (v === "none") return cage === "fia"
        ? warn("FIA designs need proper A-pillar support on both sides (253-15) to count as roll cage A (" + CTTC_REF + ".1.3) -- check the class accepts it without.")
        : fail("Roll cage A requires the 253-15 windscreen pillar reinforcement on both sides (" + CTTC_REF + ".2.3.2).");
      return null;
    },
  };
  // Gussets: roll cage A requires those on 253-7, 253-9, 253-12 and 253-15;
  // roll cage B only the 253-9 ones; 253-21's are recommended, never
  // required (A.5) -- the rest become optional rows. Gussets to the car's
  // own A- and B-pillars aren't in A.5 at all: optional for every cage.
  function cttcGussetOptional(rowId) {
    if (/^backstay_diag_|^[ab]_pillar_(left|right)$/.test(rowId)) return true;
    if (cttcCage() !== "B") return false;
    return /^(main_hoop_diag_|roof_(left|right|front|rear)$|a_pillar_side_|a_pillar_2pc_)/.test(rowId);
  }
  // Primary tubing (A.1.7.1): the main structure, and on each side at
  // least one door bar or the sill bar (a 253-9 X's continuous bar).
  const CTTC_PRIMARY_ROWS = ["main_rollbar", "front_laterals_left", "front_laterals_right", "transverse_member", "backstays_left", "backstays_right"];
  function cttcTubeRowFail(g, rowId) {
    if (cttcCage() === "fia") return null;
    const spec = (r) => g("tubing_bar_classification__" + r + "__spec").value;
    if (CTTC_PRIMARY_ROWS.includes(rowId)) return spec(rowId) === "secondary" ? "CTTC: the main rollbar, front/lateral rollbars, transverse members and backstays use primary tubing (" + CTTC_REF + ".1.7.1)." : null;
    const m = /^(?:d9x|d9bent|d10|d11|d8|nascar|singlebar|sill_bar)_(left|right)/.exec(rowId);
    if (!m) return null;
    const side = m[1];
    const rows = doorContinuousTubeRows(g("door_bars_" + side).value, side)
      .concat((g("door_bars_" + side).extra || {}).sill_bar === "yes" ? ["sill_bar_" + side] : []);
    if (!rows.includes(rowId)) return null;
    const specs = rows.map(spec);
    if (specs.some((v) => !v) || specs.includes("primary")) return null;
    return "CTTC: on each side, at least one door bar or the sill bar uses primary tubing -- in a 253-9 X the continuous bar, unless the sill bar is primary (" + CTTC_REF + ".1.7.1).";
  }
  // Part 7's checks across items.
  const CTTC_CHECKS = [
    { id: "cttc_weight", run: (g) => {
      if (cttcCage() === "fia") return null;
      const w = cttcWeightLbs(g), name = "Tube sizes for the car's weight", reference = CTTC_REF + ".1.7.2";
      if (w == null) return { name, reference, status: "warn", message: "No car weight in Part 1 yet: the tubes are sized for 2501 to 4000 lbs. Enter it to size them for the car.", jumpTo: "vehicle_weight" };
      return { name, reference, status: "pass", message: "Sized for " + Math.round(w) + " lbs (" + cttcTubingTier(g).label + ")." };
    } },
    { id: "cttc_roof_gussets", run: (g) => {
      if (cttcCage() !== "B") return null;
      const roof = g("roof_bars").value;
      const need = roof === "none" ? ["front_left", "front_right", "rear_left", "rear_right"]
        : roof === "single-front-left" ? ["front_right", "rear_left"] : roof === "single-front-right" ? ["front_left", "rear_right"] : null;
      if (!need) return null;
      const name = "Roof corner gussets", reference = CTTC_REF + ".3.5";
      const label = (c) => c.replace("_", " ");
      const ans = need.map((c) => g("roof_corner_gussets__" + c + "__present").value);
      const missing = need.filter((c, i) => ans[i] === "no"), open = need.filter((c, i) => ans[i] !== "yes" && ans[i] !== "no");
      const which = roof === "none" ? "No roof bars: a gusset in each of the four top corners" : "One roof bar: gussets in the two top corners it doesn't reach (" + need.map(label).join(", ") + ")";
      if (missing.length) return { name, reference, status: "fail", message: which + " -- missing " + missing.map(label).join(", ") + ".", jumpTo: "roof_corner_gussets" };
      if (open.length) return { name, reference, status: "warn", message: which + " -- still to answer: " + open.map(label).join(", ") + ".", jumpTo: "roof_corner_gussets" };
      return { name, reference, status: "pass", message: which + "." };
    } },
    { id: "cttc_bolt_in_plates", run: (g) => {
      const rows = ["front_left", "front_right", "main_hoop_left", "main_hoop_right", "backstay_left", "backstay_right"];
      if (!rows.some((r) => g("mounting_feet_design__" + r + "__mount_type").value === "bolted")) return null;
      const name = "Bolt-in footplates", reference = CTTC_REF + ".1.9";
      const t = (g("mounting_feet_material").value || {}).thickness;
      const v = t && parseFloat(t.val), inches = v && !isNaN(v) ? (t.unit === "mm" ? v / 25.4 : v) : null;
      const rest = "5\" square, held by at least three 3/8\" grade 5 bolts, with a backing plate under the floor larger than the top plate.";
      if (inches == null) return { name, reference, status: "warn", message: "Bolted feet: the footplates must be at least 3/16\" thick steel -- enter their thickness in Part 3. Also " + rest, jumpTo: "mounting_feet_material" };
      if (inches < 0.1875 - 1e-3) return { name, reference, status: "fail", message: "Bolted feet need footplates at least 3/16\" (4.8 mm) thick: these are " + +inches.toFixed(3) + "\". Also " + rest, jumpTo: "mounting_feet_material" };
      return { name, reference, status: "pass", message: "Footplates at least 3/16\" thick. Also check: " + rest };
    } },
  ];
  // Attested items of the Annex's general rules.
  const CTTC_EXTRA_ELEMENTS = [
    {
      after: "main_structure_construction",
      element: {
        id: "cttc_welded_steel",
        name: "Fully welded steel cage",
        category: "Cage Design",
        hideNotes: true,
        requirement: "required",
        reference: CTTC_REF + ".1.4, A.1.5, A.1.8",
        description: "The cage is fully welded, with no bolt-together joints, and it isn't aluminium -- even if FIA homologated. (It may be bolted in: see the mounting feet.)",
        evaluationType: "boolean",
        yesNoLabels: ["Compliant", "Not compliant"],
        visuallyVerifiable: true,
        hardFail: true,
        hardFailMessage: "Bolt-together joints or an aluminium cage are not allowed, even if FIA homologated.",
      },
    },
    {
      after: "cttc_welded_steel",
      element: {
        id: "cttc_padding",
        name: "Roll cage padding",
        category: "Cage Design",
        hideNotes: true,
        requirement: "required",
        reference: CTTC_REF + ".1.10",
        description: "SFI 45.1 or FIA 8857-2001 Type A high density padding on all tubing forward of and including the main rollbar in the roofline, and on any other tubing the helmet may touch when seated.",
        evaluationType: "boolean",
        yesNoLabels: ["Compliant", "Not compliant"],
        visuallyVerifiable: true,
        hardFail: false,
      },
    },
  ];
  const CTTC_RULES = {
    org: "SCCNH",
    orgFullName: "SCCNH -- Climb to the Clouds (Mount Washington Hillclimb)",
    disciplineGroup: "Hillclimb",
    datedRules: true,
    contextFor: () => {
      const cage = cttcCage();
      return { edition: "cttc", year: 9999, note: cage === "fia"
        ? "An FIA homologated cage, run as designed: checked against its homologation papers at tech, with complete documentation (" + CTTC_REF + ".1.2)."
        : CTTC_CAGE_NAME[cage] + ": checked against " + CTTC_REF + (cage === "A" ? ".2 (an FIA Article 253 rally style cage)." : ".3 (a lighter cage).") };
    },
    classes: CTTC_CLASSES,
    sourceDocuments: [{ title: "2027 Climb to the Clouds Competition Classes & Safety Rules", relevantSections: "Annex A: Roll cages" }],
    paths: {
      new_construction: {
        label: "New Construction",
        reference: CTTC_REF,
        note: "Climb to the Clouds accepts roll cage A (an FIA style rally cage), roll cage B (a lighter cage) and, in some classes, an FIA homologated cage run as designed: the class picked says which.",
        // (the common tail patched too: the gusset table is in it)
        elements: insertElements(patchElements(FIA_253_DOCUMENT_BASE.concat(FIA_253_COMMON_TAIL), {
          homologation_route: { reference: CTTC_REF + ".1.1-A.1.3" },
          main_structure_layout: { reference: CTTC_REF + ".2.2, A.3.2" },
          main_hoop_diagonals: { reference: CTTC_REF + ".2.3.1, A.3.3", optionOverrides: { "diag-left": { outcome: "pass" }, "diag-right": { outcome: "pass" } } },
          backstay_diagonals: { reference: CTTC_REF + ".2.4, A.3.4" },
          roof_bars: { reference: CTTC_REF + ".2.4, A.3.5" },
          door_bars_left: { reference: CTTC_REF + ".2.5, A.3.6" },
          door_bars_right: { reference: CTTC_REF + ".2.5, A.3.6" },
          a_pillar_reinforcement: { reference: CTTC_REF + ".2.3.2" },
          primary_tubing: {
            reference: CTTC_REF + ".1.6-A.1.7",
            description: "Main rollbar, front/lateral rollbars, transverse members, backstays and, on each side, one door bar or the sill bar. DOM or Docol R8 (min 350 N/mm2), sized by the car's weight: 1.75\" x 0.095\" DOM (1.75\" x 0.083\" Docol R8) from 2501 to 4000 lbs.",
            requirements: cttcTubingReq("primary", () => ({ value: "" })),
            requirementsFor: (g) => cttcTubingReq("primary", g),
          },
          secondary_tubing: {
            reference: CTTC_REF + ".1.6-A.1.7",
            description: "Diagonals, 253-15, roof bars, the other door bars and the optional bars. DOM or Docol R8 (min 350 N/mm2), sized by the car's weight: 1.5\" x 0.095\" DOM (1.5\" x 0.083\" Docol R8) from 2501 to 4000 lbs.",
            requirements: cttcTubingReq("secondary", () => ({ value: "" })),
            requirementsFor: (g) => cttcTubingReq("secondary", g),
          },
          tubing_bar_classification: { reference: CTTC_REF + ".1.7.1", rowFail: cttcTubeRowFail },
          gusset_design: {
            reference: CTTC_REF + ".5",
            rows: (g) => gussetJunctionRows(g).map((r) => (cttcGussetOptional(r.id) ? Object.assign({}, r, { optional: true }) : r)),
          },
        }), CTTC_EXTRA_ELEMENTS)
          .map((el) => (CTTC_RULE_HOOKS[el.id] ? Object.assign({}, el, { byDate: CTTC_RULE_HOOKS[el.id] }) : el)),
        checks: CTTC_CHECKS,
      },
    },
  };

  const NONE_RULES = {
    org: "None",
    orgFullName: "None (sanctioning body agnostic)",
    agnostic: true,
    paths: {
      new_construction: { label: "New Construction", reference: "2020 FIA Appendix J Article 253, Chapter 8", elements: AGNOSTIC_ELEMENTS },
    },
  };

  // Documentation-only sanctioning bodies -- offered by the logbook app so a
  // logbook can record which body logbooked the car (older cages are often
  // logbooked under a body that no longer exists). The cage is documented
  // through the same agnostic checklist; there's no automatic compliance
  // check until their rules are encoded.
  function docOnlyRules(org, orgFullName, docNote) {
    return {
      org, orgFullName, agnostic: true, docOnly: true, docNote,
      paths: { new_construction: { label: "Documented cage", elements: AGNOSTIC_ELEMENTS } },
    };
  }
  const DOC_ONLY_RULES = {
    "scca-prorally": docOnlyRules("SCCA ProRally", "SCCA ProRally",
      "SCCA ProRally's roll cage rules aren't encoded yet, so a cage logbooked under SCCA ProRally is documented here without an automatic compliance check -- record what its logbook says in the logbook details and events."),
    "rally-america": docOnlyRules("Rally America", "Rally America",
      "Rally America's roll cage rules aren't encoded yet, so a cage logbooked under Rally America is documented here without an automatic compliance check -- record what its logbook says in the logbook details and events."),
    "fia-passport": docOnlyRules("FIA passport", "FIA passport",
      "A car with an FIA passport is checked against its passport and homologation papers rather than a checklist verdict -- record the passport details in the logbook details, and each event's inspection below."),
  };

  window.RULES_DATA = {
    none: NONE_RULES,
    fia: FIA_RULES,
    nasa: {
      org: "NASA",
      orgFullName: "NASA Rally Sport",
      sourceDocuments: [
        { title: "NASA Rally Sport General Regulations for Rallies, Section 3: Technical Regulations for Cars", version: "16.0", relevantSections: "3.7 Roll Cage / Rollover Protection, 3.8 Roll Cage Protective Padding" },
        { title: "NASA Rally Sport GRR Appendix B: Roll Cage Grandfathering Requirements", relevantSections: "Full document (current rules + 2014 attachment for element definitions)" },
        { title: "2020 FIA Appendix J Article 253, Chapter 8 (WMSC 09.10.2020)", relevantSections: "8.1-8.4 -- the document NRS GRR 3.7.2 requires new-construction cages to comply with" },
      ],
      lastReviewed: "2026-08-04",
      logbookCutoffDate: "2025-01-01",
      cutoffNote: "Per NRS GRR 3.7.2/3.7.5: logbooks issued on or after Jan 1, 2025 must meet the 'new construction' path. Logbooks issued before Dec 31, 2024 may use the 'grandfathered' path, but at minimum must satisfy the current GRR Appendix B conditions regardless of which of the six acceptable-existing-logbook categories applies.",
      notCoveredNote: "This checklist covers what's explicitly stated across the three source documents above. Detailed FIA figures not central to a pass/fail call (exact dismountable-joint hardware figures 253-37 to 253-47, seat/harness mounting figures, tow points, etc.) are not reproduced here -- consult the FIA document directly for those.",
      paths: {
        new_construction: {
          label: "New Construction",
          appliesWhen: "Logbook to be issued on or after 2025-01-01",
          reference: "NRS GRR 3.7.2",
          note: "A cage that is FIA/ASN homologated and unmodified from its homologation is exempt from the remainder of this checklist (NRS GRR 3.7.2(1)) -- it must instead match its FIA homologation papers exactly. The checklist below applies to the second path: fabricated to 2020 FIA Appendix J Article 253 Chapter 8 using NASA-acceptable materials (NRS GRR 3.7.2(2)).",
          elements: NASA_NEW_CONSTRUCTION_ELEMENTS,
        },
        grandfathered: {
          label: "Grandfathered / Existing Logbook",
          appliesWhen: "Logbook issued before 2024-12-31",
          reference: "NRS GRR 3.7.5 and current GRR Appendix B",
          note: "NRS GRR 3.7.5 lists six acceptable categories for an existing logbook (FIA-homologated, built to the FIA 253 Ch.8 edition current when the logbook was issued, modified to current new-construction standards, built to the full 2014 Appendix B, logbooked under a since-lapsed sanctioning body meeting current grandfathering conditions, or accepted under alternate technical regulations per GRR 3.11.5). Regardless of category, current GRR Appendix B states the cage must AT MINIMUM satisfy the conditions below. Per-element tubing sizing for older/varied construction standards isn't tabulated here -- consult the FIA Chapter 8 edition current when the logbook was issued, or the 2014 Appendix B attachment, for that car's specific era.",
          elements: [
            {
              id: "prior_compliance",
              name: "Prior compliance evidence",
              category: "documentation",
              requirement: "required",
              reference: "Appendix B condition 1",
              description: "Vehicle was compliant with its original ruleset at some point, typically evidenced by having run at least one event under the original sanctioning organization (applies to cars from orgs that no longer maintain a stage rally ruleset, e.g. SCCA Pro Rally, Rally America).",
              evaluationType: "attestation",
              visuallyVerifiable: false,
              hardFail: false,
            },
            {
              id: "main_structure_present",
              name: "Main structure present",
              category: "structure",
              requirement: "required",
              reference: "Foundational -- Appendix B Element 1 definitions (2014 attachment, reference only)",
              description: "A recognizable main rollcage structure is present (main rollbar + lateral or lateral-half rollbars + backstays, or the MRC-4 halo hoop variant, Appendix B §2.1). Grandfathering rules describe minimum add-ons to an existing structure; they presuppose a base structure exists.",
              evaluationType: "boolean",
              visuallyVerifiable: true,
              hardFail: true,
              hardFailMessage: "No identifiable rollcage main structure.",
            },
            {
              id: "diagonals_minimum",
              name: "Minimum diagonals",
              category: "structure",
              requirement: "required",
              reference: "Appendix B condition 2",
              description: "At least one diagonal in the plane of the main hoop (or rear legs of the lateral rollbars) AND at least one diagonal in the plane of the rear backstays. Must comply with the 2014 attachment's Elements 3/4 detail (253-5/253-6/253-7 for the main hoop; 253-20/253-21/253-22 for backstays), or with 2020 FIA App J 253 Ch.8 main-rollbar/backstay diagonal rules (253-7 and 253-20/253-21/253-22).",
              evaluationType: "boolean",
              diagram: "253-7",
              visuallyVerifiable: true,
              hardFail: true,
              hardFailMessage: "Missing a main-hoop-plane diagonal, a backstay-plane diagonal, or both.",
            },
            {
              id: "door_bars_present",
              name: "Door bars",
              category: "structure",
              requirement: "required",
              reference: "Appendix B condition 3 (Element 7)",
              description: "Door bars (any Element 7 configuration -- 253-9, 253-10, or 253-11 style) must be present on all grandfathered cars.",
              evaluationType: "boolean",
              diagram: "253-9",
              visuallyVerifiable: true,
              hardFail: true,
              hardFailMessage: "No door bars present.",
            },
            {
              id: "roof_bar_or_windshield_gusset",
              name: "Roof bars, or windshield-bar gusset if absent",
              category: "structure",
              requirement: "conditional",
              reference: "Appendix B condition 4",
              description: "If the car does NOT have roof bars (Element 2), it must instead have at least one gusset per side at the intersection of the windshield bar and the side half-laterals (gusset may sit in front of or behind the windshield tube).",
              evaluationType: "choice",
              options: [
                { id: "has_roof_bars", label: "Roof bars (Element 2) present -- condition satisfied", diagram: "253-12", outcome: "pass" },
                { id: "no_roof_bars_gusseted", label: "No roof bars, but windshield-bar gusset present each side", diagram: "gusset", outcome: "pass" },
                { id: "no_roof_bars_no_gusset", label: "No roof bars and no windshield-bar gusset", outcome: "fail" },
              ],
              visuallyVerifiable: true,
              hardFail: true,
              hardFailMessage: "No roof bars and no windshield-bar gusset at the side-half-lateral intersections.",
            },
            {
              id: "a_pillar_reinforcement_grandfathered",
              name: "A-pillar reinforcement",
              category: "structure",
              requirement: "required",
              reference: "Appendix B conditions 5 & 7 (Element 6)",
              description: "A-pillar reinforcement (Element 6) is required on all cars as of January 1, 2025, including cars previously grandfathered/homologated without it.",
              evaluationType: "boolean",
              diagram: "253-15",
              visuallyVerifiable: true,
              hardFail: true,
              hardFailMessage: "A-pillar reinforcement missing (required for all cars since Jan 1, 2025).",
            },
            {
              id: "no_bolt_together",
              name: "No bolt-together cage",
              category: "mounting",
              requirement: "required",
              reference: "Appendix B condition 6",
              description: "Bolt-together cages, and cages that were previously welded-then-converted to bolt-together, are no longer accepted as of December 31, 2024.",
              evaluationType: "boolean",
              yesNoLabels: ["No bolt-together", "Yes, bolt-in elements"],
              visuallyVerifiable: true,
              hardFail: true,
              hardFailMessage: "Cage uses bolt-together construction -- no longer accepted since Dec 31, 2024.",
            },
            {
              id: "tubing_size_scca_exception",
              name: "Tubing size (SCCA exception)",
              category: "material",
              requirement: "exception",
              reference: "Appendix B condition 8",
              description: "Roll cage tubing sizes previously accepted under SCCA Pro Rally rules remain acceptable ONLY for cars with an SCCA logbook issued before January 1, 2005. Otherwise the tubing must meet the NRS GRR 3.7.3 material/size table (see the new-construction checklist for the per-element primary/secondary breakdown of that table).",
              evaluationType: "choice",
              options: [
                { id: "scca_pre_2005", label: "SCCA logbook issued before Jan 1, 2005 -- SCCA sizing accepted", outcome: "pass" },
                { id: "meets_nrs_table", label: "Meets current NRS GRR 3.7.3 material/size table", outcome: "pass" },
                { id: "neither", label: "Neither -- tubing size/material not verified", outcome: "fail" },
              ],
              visuallyVerifiable: false,
              hardFail: true,
              hardFailMessage: "Tubing size does not meet the current NRS material table and no qualifying pre-2005 SCCA logbook exception applies.",
            },
            {
              id: "sill_bar_note",
              name: "Sill bar",
              category: "structure",
              requirement: "informational",
              reference: "2014 Appendix B Element 5 (attachment, for reference)",
              description: "The 2014 Appendix B attachment lists sill bars as required (Element 5), and is one of the six acceptable existing-logbook categories if a car was fully built/logbooked to that 2014 document. The current Appendix B's universal minimum (conditions 1-8) does not separately re-list the sill bar as mandatory for every grandfathered car outside that specific pathway. Flagged here for awareness rather than as a scored requirement.",
              evaluationType: "boolean",
              diagram: "sillbar",
              visuallyVerifiable: true,
              hardFail: false,
            },
          ],
        },
      },
    },
    ara: ARA_RULES,
    cars: CARS_RULES,
    ...DOC_ONLY_RULES,
  };

  // Sanctioning bodies whose rollover protection rule comes from PassTech
  // (sanctioning-bodies.js): the agnostic checklist above, plus their own
  // rule, which Part 6 checks the cage against.
  (window.PASSTECH_ROLLOVER_RULES || []).forEach((r) => {
    window.RULES_DATA[r.id] = {
      org: r.bodyName,
      orgFullName: r.bodyName + " -- " + r.disciplineName,
      agnostic: true,
      passTech: r,
      lastReviewed: r.lastReviewed,
      paths: { new_construction: { label: "New Construction", elements: AGNOSTIC_ELEMENTS } },
    };
  });
  // SCCNH's Climb to the Clouds: its own full checklist (the 2027 Annex A)
  // in place of PassTech's rollover protection rule.
  window.RULES_DATA[CTTC_ORG] = CTTC_RULES;
  // Grandfathered (existing logbook) items answered by the design checklist
  // itself (Parts 2-5): derive(getAnswer, helpers) returns { value, from }
  // -- the item's answer and the design items it was read from -- or null
  // when those answers don't settle it (not answered yet, or a design the
  // rule's wording doesn't clearly cover), leaving the question to the
  // user. helpers.mainHoopTopCornerSupported(side, getAnswer) comes from
  // the app (true / false / null).
  const val = (getAnswer, id) => getAnswer(id).value;
  const FULL_CAGES = ["253-1", "253-2", "253-3", "halo"];
  const DOOR_BAR_DESIGNS = ["253-9-intersection-1", "253-9-intersection-2", "253-9-bent", "253-9-bent-2", "253-10", "253-11", "253-8", "nascar"];
  const SIDES = ["left", "right"];
  // A full cage yes, a rollbar-only cage no; "Other design" is left to the user.
  const fullCage = (getAnswer) => {
    const v = val(getAnswer, "main_structure_layout");
    if (FULL_CAGES.includes(v)) return { value: "yes", from: ["main_structure_layout"] };
    if (v === "half-rollcage") return { value: "no", from: ["main_structure_layout"] };
    return null;
  };
  // Door bars on both sides: yes when both are a real door bar design, no
  // as soon as one side has none (or a lone single bar).
  const doorBarsBothSides = (getAnswer) => {
    const v = SIDES.map((s) => val(getAnswer, "door_bars_" + s));
    const from = ["door_bars_left", "door_bars_right"];
    if (v.some((x) => x === "none" || x === "single-bar")) return { value: "no", from };
    return v.every((x) => DOOR_BAR_DESIGNS.includes(x)) ? { value: "yes", from } : null;
  };
  const sillBarsBothSides = (getAnswer) => {
    const v = SIDES.map((s) => (getAnswer("door_bars_" + s).extra || {}).sill_bar);
    const from = ["door_bars_left", "door_bars_right"];
    if (v.some((x) => x === "no")) return { value: "no", from };
    return v.every((x) => x === "yes") ? { value: "yes", from } : null;
  };
  const aPillarBars = (getAnswer) => {
    const v = val(getAnswer, "a_pillar_reinforcement");
    if (v && v !== "none") return { value: "yes", from: ["a_pillar_reinforcement"] };
    return v === "none" ? { value: "no", from: ["a_pillar_reinforcement"] } : null;
  };
  // Diagonal members in the main hoop / the backstays' plane (a V counts
  // as two; the app's non-standard main hoop V is left to the user).
  const MAIN_DIAGONAL_COUNT = { "253-7-1": 2, "253-7-2": 2, "diag-left": 1, "diag-right": 1, "diag-horizontal": 1, "diag-lower-half": 1, none: 0 };
  const BACKSTAY_DIAGONAL_COUNT = { "253-20": 1, "253-20-right": 1, "253-21-1": 2, "253-21-2": 2, "253-22": 2, none: 0 };
  const diagonalCounts = (getAnswer) => {
    const main = MAIN_DIAGONAL_COUNT[val(getAnswer, "main_hoop_diagonals")];
    const back = val(getAnswer, "backstays") === "no" ? 0 : BACKSTAY_DIAGONAL_COUNT[val(getAnswer, "backstay_diagonals")];
    return main === undefined || back === undefined ? null : { main, back, from: ["main_hoop_diagonals", "backstay_diagonals"] };
  };
  const ROOF_BAR_COUNT = { "253-12-1": 2, "253-12-2": 2, "253-13": 2, "253-14": 2, "single-center": 1, "single-front-left": 1, "single-front-right": 1, none: 0 };
  // Part 4's installation constraint measurements (in mm, null when not
  // entered) through check(m) -> true / false / null; the quick check
  // ("all limits confirmed") passes it outright.
  const installationRows = (getAnswer, check) => {
    const from = ["installation_constraints"];
    if (val(getAnswer, "installation_constraints__quick") === "yes") return { value: "yes", from };
    const mm = (row) => {
      const v = val(getAnswer, "installation_constraints__" + row + "__value");
      const n = v && typeof v === "object" ? parseFloat(v.value) : NaN;
      return isNaN(n) ? null : n * (v.unit === "in" ? 25.4 : v.unit === "cm" ? 10 : 1);
    };
    const r = check({ a: mm("a"), b: mm("b"), c: mm("c"), e: mm("e"), h: mm("h"), r1: mm("r1"), r2: mm("r2") });
    return r == null ? null : { value: r ? "yes" : "no", from };
  };
  // CARS's grandfathered tubing picks from the tubing entered in Part 3
  // (primary_tubing / secondary_tubing): CDS/DOM at least the FIA-event
  // size, else the 1.75" x 0.12" flat spec, else too small.
  const carsGfTubing = (getAnswer, helpers, idx) => {
    const id = idx === 0 ? "primary_tubing" : "secondary_tubing";
    const v = val(getAnswer, id);
    if (!v || typeof v !== "object" || !v.material) return null;
    const od = helpers.toInches(v.diameter), wall = helpers.toInches(v.thickness);
    if (od == null || wall == null) return null;
    const ok = (d, t) => od >= d - 1e-6 && wall >= t - 1e-6;
    const steel = v.material === "cds" || v.material === "cds_dom";
    const sizes = idx === 0 ? [[1.75, 0.095], [1.98, 0.08]] : [[1.5, 0.095], [1.58, 0.08]];
    const value = steel && sizes.some(([d, t]) => ok(d, t)) ? (idx === 0 ? "1.75x0.095_or_1.98x0.08" : "1.5x0.095_or_1.58x0.08")
      : steel && ok(1.75, 0.12) ? "flat_1.75x0.12"
      : steel ? "smaller_or_unknown" : null;
    return value ? { value, from: [id] } : null;
  };
  const GF_DERIVED = {
    cars: {
      base_structure_present: fullCage,
      backstays_gf: (getAnswer) => {
        const v = val(getAnswer, "backstays");
        const angle = parseFloat(val(getAnswer, "backstay_angle"));
        if (v === "no") return { value: "no", from: ["backstays"] };
        if (v !== "yes") return null;
        // At least 30 degrees from vertical, once measured.
        return !isNaN(angle) && angle < 30 ? { value: "no", from: ["backstays", "backstay_angle"] } : { value: "yes", from: ["backstays"] };
      },
      diagonal_members_gf: (getAnswer) => {
        const c = diagonalCounts(getAnswer);
        if (!c) return null;
        const value = c.main >= 2 ? "two_main_hoop" : c.main + c.back >= 2 ? "two_either_plane" : c.main + c.back === 1 ? "one_diagonal" : "none";
        return { value, from: c.from };
      },
      roof_bars_gf: (getAnswer) => {
        const n = ROOF_BAR_COUNT[val(getAnswer, "roof_bars")];
        return n === undefined ? null : { value: n >= 2 ? "two_bars" : n === 1 ? "one_bar" : "none", from: ["roof_bars"] };
      },
      door_bars_present_gf: doorBarsBothSides,
      // Every leg needs a foot -- one answered "None" fails it. Otherwise
      // the feet as the current rules judge them: all green, a pass.
      mounting_feet_gf: (getAnswer, helpers) => {
        const none = ["front_left", "front_right", "main_hoop_left", "main_hoop_right", "backstay_left", "backstay_right"]
          .some((row) => val(getAnswer, "mounting_feet_design__" + row + "__design") === "none");
        if (none) return { value: "no", from: ["mounting_feet_design"] };
        const r = helpers.currentRulesPass((elm) => elm.category === "Mounting feet" || /^mounting_feet/.test(elm.id), getAnswer);
        return r ? { value: r.value ? "yes" : "no", from: r.from } : null;
      },
      // The gussets as the current rules judge them.
      gusset_bends_joints_gf: (getAnswer, helpers) => {
        const r = helpers.currentRulesPass((elm) => elm.category === "Gussets", getAnswer);
        return r ? { value: r.value ? "yes" : "no", from: r.from } : null;
      },
      // Part 4's installation constraints: A, B, C and E (with H) for the
      // door aperture, R1/R2 for the windscreen -- or its "all confirmed"
      // quick check.
      door_aperture_gf: (getAnswer) => installationRows(getAnswer, (m) => {
        if ([m.a, m.b, m.c, m.e, m.h].includes(null)) return (m.a != null && m.a < 300) || (m.b != null && m.b > 250) || (m.c != null && m.c > 300) || (m.e != null && m.h != null && m.e > m.h / 2) ? false : null;
        return m.a >= 300 && m.b <= 250 && m.c <= 300 && m.e <= m.h / 2;
      }),
      windscreen_aperture_gf: (getAnswer) => installationRows(getAnswer, (m) => {
        if (m.r1 == null || m.r2 == null) return (m.r1 != null && m.r1 > 100) || (m.r2 != null && m.r2 > 70) ? false : null;
        return m.r1 <= 100 && m.r2 <= 70;
      }),
      // Both tubing picks made (see carsGfTubing): a pass unless one is too small.
      tubing_gf: (getAnswer, helpers) => {
        const picks = [0, 1].map((i) => carsGfTubing(getAnswer, helpers, i));
        if (picks.includes(null)) return null;
        return { value: picks.some((p) => p.value === "smaller_or_unknown") ? "no" : "yes", from: ["primary_tubing", "secondary_tubing"] };
      },
    },
    nasa: {
      main_structure_present: fullCage,
      // At least one diagonal in the main hoop AND one in the backstays.
      diagonals_minimum: (getAnswer) => {
        const c = diagonalCounts(getAnswer);
        return c ? { value: c.main >= 1 && c.back >= 1 ? "yes" : "no", from: c.from } : null;
      },
      door_bars_present: doorBarsBothSides,
      // Roof bars settle it; without any, the windshield-bar gusset is the user's to answer.
      roof_bar_or_windshield_gusset: (getAnswer) => {
        const n = ROOF_BAR_COUNT[val(getAnswer, "roof_bars")];
        return n >= 1 ? { value: "has_roof_bars", from: ["roof_bars"] } : null;
      },
      a_pillar_reinforcement_grandfathered: aPillarBars,
      sill_bar_note: sillBarsBothSides,
      // A cage that meets the current rules was compliant.
      prior_compliance: (getAnswer, helpers) => {
        const m = helpers.meetsCurrentRules();
        return m ? { value: "yes", from: m.from, note: m.note } : null;
      },
      // Fully welded (every weld complete, every foot welded): no
      // bolt-together; a weld not complete or a bolted foot: bolt-in elements.
      no_bolt_together: (getAnswer, helpers) => {
        const w = helpers.allWeldsComplete(getAnswer);
        return w ? { value: w.value ? "yes" : "no", from: w.from } : null;
      },
      // Tubing that meets the current NRS table (the SCCA exception is
      // left to the user otherwise).
      tubing_size_scca_exception: (getAnswer, helpers) => {
        const t = helpers.tubingMeetsCurrentRules(getAnswer);
        return t && t.value ? { value: "meets_nrs_table", from: t.from } : null;
      },
    },
    ara: {
      // Any 253-1/2/3 full cage meets the 2006 Rally America-spec structure
      // (anything else is left to the user).
      base_structure_2006_ra: (getAnswer) => {
        const v = val(getAnswer, "main_structure_layout");
        return FULL_CAGES.includes(v) ? { value: "yes", from: ["main_structure_layout"] } : null;
      },
      // Fully welded: every weld complete and every foot welded, once the
      // design checklist says so -- a weld not complete or a bolted foot fails it.
      mounting_method: (getAnswer, helpers) => {
        const w = helpers.allWeldsComplete(getAnswer);
        return w ? { value: w.value ? "yes" : "no", from: w.from } : null;
      },
      // A sill bar and a door bar on each side.
      sill_and_extra_door_bar: (getAnswer) => {
        const doors = doorBarsBothSides(getAnswer), sills = sillBarsBothSides(getAnswer);
        if ((doors && doors.value === "no") || (sills && sills.value === "no")) return { value: "no", from: ["door_bars_left", "door_bars_right"] };
        return doors && sills ? { value: "yes", from: ["door_bars_left", "door_bars_right"] } : null;
      },
      // Both top corners of the main hoop reached by a diagonal (main hoop or backstays).
      main_hoop_corner_diagonals: (getAnswer, helpers) => {
        const s = SIDES.map((side) => helpers.mainHoopTopCornerSupported(side, getAnswer));
        const from = ["main_hoop_diagonals", "backstay_diagonals"];
        if (s.includes(false)) return { value: "no", from };
        return s.every((x) => x === true) ? { value: "yes", from } : null;
      },
      windscreen_support_each_side: aPillarBars,
    },
  };
  // OMAE's and FFSA's entries after the US/Canadian rally bodies.
  Object.assign(window.RULES_DATA, {
    "ffsa-rally": ffsaRules("", "Rally", "Rally"),
    "ffsa-hillclimb": ffsaRules("", "Hillclimb", "Course de côte (hillclimb)"),
    "ffsa-circuit": ffsaRules("", "Road Racing", "Circuit"),
    "ffsa-slalom": ffsaRules("slalom", "Autocross", "Slalom"),
    "ffsa-drift": ffsaRules("drift", "Drifting", "Drift (Pro / Elite)"),
    "omae-rally": omaeRules("", "Rally", "Rally"),
    "omae-hillclimb": omaeRules("", "Hillclimb", "Hillclimb"),
    "omae-circuit": omaeRules("", "Road Racing", "Circuit racing"),
    "omae-drift": omaeRules("drift", "Drifting", "Drift (Pro, double runs)"),
    "omae-dragster": omaeRules("dragster", "Drag Racing", "Dragster (cars needing a cage)"),
  });
  Object.entries(GF_DERIVED).forEach(([org, items]) => {
    const gf = window.RULES_DATA[org] && window.RULES_DATA[org].paths.grandfathered;
    if (!gf) return;
    gf.elements.forEach((elm) => { if (items[elm.id]) elm.derive = items[elm.id]; });
  });
  // A grandfathered item's tubing sub-spec picks (deriveTubing(getAnswer,
  // helpers, index)).
  const carsTubingGf = window.RULES_DATA.cars && window.RULES_DATA.cars.paths.grandfathered.elements.find((e) => e.id === "tubing_gf");
  if (carsTubingGf) carsTubingGf.deriveTubing = carsGfTubing;

  // Not an org -- kept out of RULES_DATA's own keys, which the app lists
  // the sanctioning bodies from.
  Object.defineProperty(window.RULES_DATA, "useAnswers", { value: (fn) => { answerSource = fn; }, enumerable: false });
  Object.defineProperty(window.RULES_DATA, "useVehicle", { value: (fn) => { vehicleSource = fn; }, enumerable: false });
})();
