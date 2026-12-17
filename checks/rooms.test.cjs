const test = require("node:test");
const assert = require("node:assert/strict");
const {inventory, emptyPlan, occupants, limit, hasSpace, assign, setLimit, checkPlan} = require("../src/plan.js");

function guestPlan(n) {
  const plan = emptyPlan();
  plan.guests = Array.from({length:n}, (_,i) => ({id:String(i),name:"Guest "+i,room:null,gender:"",phone:""}));
  return plan;
}

test("the 68 pink rooms are unique and have the correct capacity groups", () => {
  const groups = new Map([
    [2, "101 102 103 104 105 106 201 202 203 204 205 206 207 208 301 302 303 304 305 306 307"],
    [3, "114 115 116 117 118 119 120 121 122 214 215 216 217 218 219 220 221 222 223 224 225 1101 1102 1104 1106 1107 1108 1121 1122 1126 1112 1114 1115 1116 1117"],
    [null, "1127 1111 2222 126 127 128 326 327 328 329 330 331"]
  ]);
  assert.equal(inventory.length,68);
  assert.equal(new Set(inventory.map(r=>r.id)).size,68);
  for (const [cap, ids] of groups) {
    assert.deepEqual(inventory.filter(r=>r.capacity === cap).map(r=>r.id).sort(),ids.split(" ").sort());
  }
});

test("moving to a full room preserves the original assignment for every limited room", () => {
  for (const r of inventory.filter(r=>r.capacity)) {
    const plan = guestPlan(4);
    for (let i=0; i<r.capacity; i++) assign(plan,String(i),r.id);
    assert.equal(hasSpace(plan,r.id),false);
    assign(plan,"3","1111");
    assert.throws(() => assign(plan,"3",r.id),/full/);
    assert.equal(occupants(plan,"1111")[0].id,"3");
    assert.equal(assign(plan,"0",r.id),false);
    assign(plan,"0",null);
    assign(plan,"3",r.id);
    assert.equal(occupants(plan,r.id).length,r.capacity);
    assert.equal(occupants(plan,"1111").length,0);
    checkPlan(plan);
  }
});

test("blank capacity allows unrestricted assignments, including after saving", () => {
  for (const r of inventory.filter(r=>!r.capacity)) {
    const plan = guestPlan(30);
    for (const g of plan.guests) assign(plan,g.id,r.id);
    assert.equal(limit(checkPlan(JSON.parse(JSON.stringify(plan))),r.id),Infinity);
    assert.throws(() => setLimit(plan,r.id,2));
    setLimit(plan,r.id,30);
    assert.equal(hasSpace(plan,r.id),false);
    setLimit(plan,r.id,null);
    assert.equal(hasSpace(plan,r.id),true);
  }
});

test("reject other inventory, invalid capacity overrides and duplicate guest records", () => {
  const plan = guestPlan(2);
  assert.throws(() => assign(plan,"0","107"));
  assert.throws(() => assign(plan,"0","129"));
  assert.throws(() => setLimit(plan,"101",9));
  plan.guests[1].id = plan.guests[0].id;
  assert.throws(() => checkPlan(plan));
});

test("gender groups alphabetize names without changing the source list or merging duplicates", () => {
  const { sortedGuests } = require("../src/plan.js");
  const plan = guestPlan(7);
  ["Male","Female","Female","","Non-binary","Other","Female"].forEach((gender,i) => {
    plan.guests[i].gender = gender;
    plan.guests[i].name = ["A","Z","A","A","B","Y","A"][i];
  });
  assign(plan,"2","101");
  const before = structuredClone(plan);
  const grouped = sortedGuests(plan.guests,"Gender");
  assert.deepEqual(grouped.map(g=>g.id),["2","6","1","0","4","5","3"]);
  assert.equal(grouped[0].room,"101");
  assert.equal(grouped[1].room,null);
  assert.deepEqual(plan,before);
  checkPlan(plan);
});
