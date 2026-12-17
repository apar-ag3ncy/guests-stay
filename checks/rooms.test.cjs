const test = require("node:test");
const assert = require("node:assert/strict");
const {inventory, roomById, emptyPlan, occupants, assign, checkPlan} = require("../src/plan.js");

function guestPlan(n) {
  const plan = emptyPlan();
  plan.guests = Array.from({length:n}, (_,i) => ({id:String(i),name:"Guest "+i,room:null,gender:"",phone:""}));
  return plan;
}

test("the inventory contains exactly the 68 unique pink room numbers", () => {
  const expected = [
    "101 102 103 104 105 106 114 115 116 117 118 119 120 121 122 126 127 128",
    "201 202 203 204 205 206 207 208 214 215 216 217 218 219 220 221 222 223 224 225",
    "301 302 303 304 305 306 307 326 327 328 329 330 331",
    "1101 1102 1104 1106 1107 1108 1111 1112 1114 1115 1116 1117 1121 1122 1126 1127 2222"
  ].join(" ").split(" ");
  const actual = inventory.map(r => r.id);
  assert.equal(new Set(actual).size,68);
  assert.deepEqual(actual.sort(),expected.sort());
});

test("every room accepts a large group and keeps all assignments on reload", () => {
  let plan = guestPlan(150);
  for (const {id} of inventory) {
    for (const g of plan.guests) assign(plan,g.id,id);
    plan = checkPlan(JSON.parse(JSON.stringify(plan)));
    assert.equal(occupants(plan,id).length,150,id);
    assert.equal(assign(plan,"0",id),false);
    assign(plan,"0",null);
    assert.equal(occupants(plan,id).length,149);
  }
});

test("legacy limits do not restrict restored plans or new moves", () => {
  const previous = guestPlan(9);
  previous.limits = { "1127": 1, "2222": 2 };
  previous.roomDetails = { "1127": 510, "2222": "suiteGarden" };
  previous.guests[0].room = "1127";
  const plan = checkPlan(JSON.parse(JSON.stringify(previous)));
  for (const g of plan.guests.slice(1)) assign(plan,g.id,"1127");
  assert.equal(occupants(plan,"1127").length,9);
  const saved = checkPlan(JSON.parse(JSON.stringify(plan)));
  for (const g of saved.guests) assign(saved,g.id,"2222");
  assert.equal(occupants(saved,"1127").length,0);
  assert.equal(occupants(saved,"2222").length,9);
  assert.deepEqual(saved.roomDetails,previous.roomDetails);
});

test("reject unlisted rooms and duplicate guests while preserving valid assignments", () => {
  const plan = guestPlan(2);
  assign(plan,"0","101");
  assert.throws(() => assign(plan,"0","107"));
  assert.throws(() => assign(plan,"0","129"));
  assert.equal(plan.guests[0].room,"101");
  assert.throws(() => checkPlan({...plan, guests:[{...plan.guests[0], room:"107"}]}));
  plan.guests[1].id = plan.guests[0].id;
  assert.throws(() => checkPlan(plan));
});

test("file order is the default and grouping preserves row order within each gender", () => {
  const { sortedGuests } = require("../src/plan.js");
  const plan = guestPlan(7);
  ["Male","Female","Female","","Non-binary","Other","Female"].forEach((gender,i) => {
    plan.guests[i].gender = gender;
    plan.guests[i].name = ["A","Z","A","A","B","Y","A"][i];
  });
  assign(plan,"2","101");
  const before = structuredClone(plan);
  for (const mode of [undefined,"","Order added"]) {
    assert.deepEqual(sortedGuests(plan.guests,mode),before.guests);
  }
  assert.deepEqual(sortedGuests(plan.guests,"Name").map(g=>g.id),["0","2","3","6","4","5","1"]);
  const grouped = sortedGuests(plan.guests,"Gender");
  assert.deepEqual(grouped.map(g=>g.id),["1","2","6","0","4","5","3"]);
  assert.equal(grouped[1].room,"101");
  assert.equal(grouped[2].room,null);
  assert.deepEqual(plan,before);
  checkPlan(plan);
});

test("room sizes follow the hotel categories with explicit ranges and one unlisted room", () => {
  const { roomSize } = require("../src/plan.js");
  const plan = emptyPlan();
  const sizes = inventory.map(r => roomSize(plan,r).label);
  const expected = {
    "516 sq ft":6, "450–516 sq ft":15, "550 sq ft":21, "855 sq ft":5,
    "950 sq ft":9, "400 sq ft":9, "1,026–1,200 sq ft":2, "Size unlisted":1
  };
  for (const [label,count] of Object.entries(expected)) {
    assert.equal(sizes.filter(size => size === label).length,count,label);
  }
  assert.equal(roomSize(plan,roomById.get("1127")).area,null);
});

test("confirmed variants and custom square footage persist without changing assignments", () => {
  const {roomSize, setRoomDetail} = require("../src/plan.js");
  const plan = guestPlan(2);
  assign(plan,"0","201");
  const exec = roomById.get("201"), suite = roomById.get("2222"), cottage = roomById.get("1127");
  checkPlan(plan);
  setRoomDetail(plan,exec,"executiveBalcony");
  setRoomDetail(plan,suite,"suitePool");
  setRoomDetail(plan,cottage,510);
  const saved = checkPlan(JSON.parse(JSON.stringify(plan)));
  assert.equal(roomSize(saved,exec).area,450);
  assert.equal(roomSize(saved,suite).area,1200);
  assert.equal(roomSize(saved,cottage).area,510);
  assert.equal(occupants(saved,"201")[0].id,"0");
  assert.throws(()=>setRoomDetail(saved,exec,"suitePool"));
  assert.throws(()=>setRoomDetail(saved,cottage,-1));
  assert.throws(()=>setRoomDetail(saved,roomById.get("101"),"executiveBalcony"));
  setRoomDetail(saved,exec,null);
  setRoomDetail(saved,cottage,null);
  assert.equal(roomSize(saved,exec).label,"450–516 sq ft");
  assert.equal(roomSize(saved,cottage).label,"Size unlisted");
});
