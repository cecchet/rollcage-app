// Generates the Climb to the Clouds rulebook's example cages (CTTC Roll
// cage *.json, Annex A: roll cage A, A.2.1, and roll cage B, A.3.1) from
// Rally cage 1.json (the FIA design template, used as it is).
// Run from anywhere:  node app/tools/build-cttc-samples.js
// then node app/tools/build-templates.js and the thumbnails.
const fs = require("fs");
const dir = require("path").join(__dirname, "..", "..", "design-samples") + "/";
const base = JSON.parse(fs.readFileSync(dir + "Rally cage 1.json", "utf8"));
const TUBE = (d) => ({ material: "cds_dom", diameter: { val: d, unit: "in" }, thickness: { val: 0.095, unit: "in" } });
function make(file, name, changes, primaryExtra) {
  const j = JSON.parse(JSON.stringify(base));
  delete j.sessionId;
  const set = (id, value, extra) => { const a = j.answers[id] || { value: "", note: "", photos: [], extra: {} }; a.value = value; a.extra = extra || {}; j.answers[id] = a; };
  // The CTTC cages: DOM tubing, sized for a 3000 lb car.
  { set("primary_tubing", TUBE(1.75)); set("secondary_tubing", TUBE(1.5)); set("vehicle_weight", { unit: "lb", value: "3000" }); set("cttc_welded_steel", "yes"); set("cttc_padding", "yes"); }
  // No gussets to the car's own A- or B-pillars (the body, not the cage):
  // the cages as the rulebook draws them.
  for (const s of ["left", "right"]) for (const p of ["a_pillar", "b_pillar"]) {
    set("gusset_design__" + p + "_" + s + "__design", "");
    for (const k of Object.keys(j.answers)) if (k.startsWith("gusset_dimensions__" + p + "_" + s + "__")) delete j.answers[k];
  }
  for (const [k, v, x] of changes) set(k, v, x);
  // Primary tubing (A.1.7.1): the base structure, plus primaryExtra (a
  // door bar or the sill bar on each side); everything else secondary.
  const primary = ["main_rollbar", "front_laterals_left", "front_laterals_right", "transverse_member", "backstays_left", "backstays_right"].concat(primaryExtra);
  for (const k of Object.keys(j.answers)) if (/^tubing_bar_classification__/.test(k)) delete j.answers[k];
  const rows = ["main_rollbar", "front_laterals_left", "front_laterals_right", "transverse_member", "backstays_left", "backstays_right",
    "backstay_diagonals_left", "backstay_diagonals_right", "main_diagonals_left", "main_diagonals_right", "main_diagonal_continuous", "main_diagonal_other",
    "backstay_diag_continuous", "backstay_diag_other", "r12_continuous", "r12_front_half", "r12_rear_half", "roof_bars_left", "roof_bars_right",
    "d9x_left_continuous", "d9x_left_upper_half", "d9x_left_lower_half", "d9x_right_continuous", "d9x_right_upper_half", "d9x_right_lower_half",
    "d8_left", "d8_right", "sill_bar_left", "sill_bar_right", "a_pillar_left", "a_pillar_right", "harness_bar", "dash_bar",
    "temple_bar_left", "temple_bar_right", "windshield_reinforcement_left", "windshield_reinforcement_right",
    "rear_lateral_left", "rear_lateral_right", "rear_transversal", "anti_intrusion_left_upper", "anti_intrusion_left_lower",
    "anti_intrusion_right_upper", "anti_intrusion_right_lower", "transverse_x_continuous", "transverse_x_other", "lower_main_hoop_bar",
    "rear_lower_x_continuous", "rear_lower_x_other"];
  for (const r of rows) set("tubing_bar_classification__" + r + "__spec", primary.includes(r) ? "primary" : "secondary");
  j.vehicle = Object.assign({}, j.vehicle, { name });
  fs.writeFileSync(dir + file, JSON.stringify(j, null, 2));
}
const NO_CORNER = ["front_left", "front_right", "rear_left", "rear_right"].map((c) => ["roof_corner_gussets__" + c + "__present", "no"]);
const corners = (list) => ["front_left", "front_right", "rear_left", "rear_right"].map((c) => ["roof_corner_gussets__" + c + "__present", list.includes(c) ? "yes" : "no"]);
// 253-15 in 2 pieces, gussets: A1 rear above the door bar + front below; A2 front above + rear below.
const pillarGussets = (upper, lower) => ["left", "right"].flatMap((s) => ["upper_front", "upper_rear", "lower_front", "lower_rear"].map((p) =>
  ["gusset_design__a_pillar_2pc_" + s + "_" + p + "__design", p === "upper_" + upper || p === "lower_" + lower ? "taco" : ""]));
const NO_OPTIONAL = [["harness_bar_present", "none"], ["dash_bar_present", "no"], ["temple_bar_present", "none"], ["windshield_reinforcement_present", "none"],
  ["anti_intrusion_present", "no"], ["rear_lateral_reinforcement_present", "none"], ["rear_transversal_present", "no"], ["rear_lower_x_present", "none"], ["lower_main_hoop_bar_present", "no"]];
const A_PRIMARY = ["d9x_left_continuous", "d9x_right_continuous"];
const B_PRIMARY = ["sill_bar_left", "sill_bar_right"];
// Roll cage B depends on where the driver sits: driver only, its drive side.
// 253-8 door bars: their welds (front and rear, each side).
const D8_WELDS = ["front_left", "rear_left", "front_right", "rear_right"].map((r) => ["door_8_welds__" + r + "__weld", "yes"]);
// (Driver only, on that side -- and, without 253-15 (not required for roll
// cage B), the windscreen pillar's dimension A at 200 mm, where 253-15 isn't
// needed for safety either.)
const DRIVER_ONLY = (side) => [["vehicle_codriver", "no"], ["vehicle_drive_side", side], ["a_pillar_dimension_a", "200"]];

make("CTTC Roll cage A1.json", "CTTC roll cage A1", [
  ...pillarGussets("rear", "front"), ...NO_OPTIONAL,
], A_PRIMARY);
make("CTTC Roll cage A optional bars.json", "CTTC drift cage", [], A_PRIMARY);
make("CTTC Roll cage A2.json", "CTTC roll cage A2", [
  ["roof_bars", "253-12-1"], ["backstay_diagonals", "253-21-1"],
  ["gusset_design__backstay_diag_left__design", ""], ["gusset_design__backstay_diag_right__design", ""],
  ["gusset_design__backstay_diag_upper__design", "taco"], ["gusset_design__backstay_diag_lower__design", "taco"],
  ["door_bars_left", "253-9-intersection-1", { sill_bar: "no" }], ["door_bars_right", "253-9-intersection-1", { sill_bar: "no" }],
  ...pillarGussets("front", "rear"), ...NO_OPTIONAL,
], A_PRIMARY);
make("CTTC Roll cage B1.json", "CTTC roll cage B1", [
  ...DRIVER_ONLY("lhd"), ["backstay_diagonals", "none"], ["roof_bars", "253-12-1"], ...NO_CORNER,
  ["door_bars_left", "253-8", { sill_bar: "yes" }], ["door_bars_right", "253-8", { sill_bar: "yes" }], ...D8_WELDS,
  ["a_pillar_reinforcement", "none"], ...NO_OPTIONAL,
], B_PRIMARY);
make("CTTC Roll cage B2.json", "CTTC roll cage B2", [
  ...DRIVER_ONLY("lhd"), ["main_hoop_diagonals", "diag-left"], ["backstay_diagonals", "253-20-right"], ["roof_bars", "single-front-left"], ...corners(["front_right", "rear_left"]),
  ["door_bars_left", "253-8", { sill_bar: "yes" }], ["door_bars_right", "253-8", { sill_bar: "yes" }], ...D8_WELDS,
  ["a_pillar_reinforcement", "none"], ...NO_OPTIONAL,
], B_PRIMARY);
make("CTTC Roll cage B3.json", "CTTC roll cage B3", [
  ...DRIVER_ONLY("rhd"),
  ["main_hoop_diagonals", "diag-right"], ["backstay_diagonals", "253-20"], ["roof_bars", "none"], ...corners(["front_left", "front_right", "rear_left", "rear_right"]),
  // (No roof bars: 253-15 on each side, A.3.5 option 3 -- one continuous bar.)
  // (with its side gussets where it meets the door bars: not required for
  // roll cage B, but the FIA's rule, and what the safety score asks for)
  ["a_pillar_reinforcement", "continuous"], ["gusset_design__a_pillar_side_left__design", "taco"], ["gusset_design__a_pillar_side_right__design", "taco"],
  ...["left", "right"].flatMap((s) => [["s", "10"], ["la", "60"], ["lb", "60"], ["thickness", "3"]].map(([k, v]) => ["a_pillar_side_gusset__a_pillar_side_" + s + "__" + k, { value: v, unit: "mm" }])),
  ...NO_OPTIONAL,
], B_PRIMARY);
console.log("done");