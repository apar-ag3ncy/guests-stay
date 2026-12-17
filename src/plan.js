// Only the pink cells from the hotel inventory. Interconnected rooms also
// appear in a note in the hotel sheet, but never count as additional rooms.
const inventory = (() => {
  const rooms = [];
  function group(numbers, type, category, floor, amenity, capacity) {
    for (const id of numbers.split(" ")) {
      rooms.push({ id, type, category, floor, amenity, capacity });
    }
  }
  group("101 102 103 104 105 106", "Executive", "Executive", "Ground floor", "Bathtub", 2);
  group("201 202 203 204 205 206 207 208", "Executive", "Executive", "1st floor", "", 2);
  group("301 302 303 304 305 306 307", "Executive", "Executive", "2nd floor", "", 2);
  group("114 115 116 117 118 119 120 121 122", "Premium King", "Premium King", "1st floor", "Balcony", 3);
  group("214 215 216 217 218 219 220 221 222 223 224 225", "Premium King", "Premium King", "2nd floor", "Balcony", 3);
  group("1101 1102", "Cottages", "Premium Cottage", "Ground floor", "Balcony", 3);
  group("1104 1106 1107 1108", "Cottages", "Premium Cottage", "Ground floor", "Plunge pool", 3);
  group("1121 1122 1126", "Cottages", "Premium Cottage", "1st floor", "Balcony", 3);
  group("1112 1114 1115 1116 1117", "Cottages", "Premium Cottage", "2nd floor", "Plunge pool", 3);
  group("1127", "Cottages", "Deluxe Cottage", "1st floor", "", null);
  group("126 127 128", "Deluxe", "Deluxe", "1st floor", "No balcony", null);
  group("326 327 328 329 330 331", "Deluxe", "Deluxe", "3rd floor", "No balcony", null);
  group("1111", "Suites", "Ramee Royal Suite", "", "", null);
  group("2222", "Suites", "Bridal Suite", "", "", null);
  return rooms.map(room => Object.freeze({
    ...room, connected: ["302", "303", "304", "305"].includes(room.id)
  }));
})();

const roomById = new Map(inventory.map(room => [room.id, room]));
// Areas on the hotel's public accommodation cards are category sizes.
// Keep the hotel's advertised occupancies separate from the wedding plan.
const hotelPage = "https://www.rameehotels.com/ramee-royal-resort-spa-balicha-udaipur-hotels";
const roomTypes = {
  executiveBalcony: { area:450, feature:"Balcony", bed:"Double bed", hotelGuests:"3 guests" },
  executiveBath: { area:516, feature:"Bathtub", hotelGuests:"3 adults, 1 child" },
  king: { area:550, feature:"Balcony", bed:"King bed", hotelGuests:"3 guests" },
  cottageBalcony: { area:855, feature:"Balcony", bed:"King bed", hotelGuests:"3 guests" },
  cottagePool: { area:950, feature:"Plunge pool", hotelGuests:"3 adults, 1 child" },
  deluxe: { area:400, feature:"No balcony", bed:"King bed", hotelGuests:"3 guests" },
  suiteJacuzzi: { area:1026, feature:"Jacuzzi", bed:"King bed", hotelGuests:"3 guests" },
  suitePool: { area:1200, feature:"Indoor pool", hotelGuests:"3 adults, 1 child" },
  suiteGarden: { area:1200, feature:"Private garden", hotelGuests:"3 adults, 1 child" }
};
function typesFor(room) {
  switch (room.category) {
    case "Executive": return room.amenity === "Bathtub" ? ["executiveBath"] : ["executiveBalcony", "executiveBath"];
    case "Premium King": return ["king"];
    case "Premium Cottage": return room.amenity === "Balcony" ? ["cottageBalcony"] : ["cottagePool"];
    case "Deluxe": return ["deluxe"];
    case "Ramee Royal Suite":
    case "Bridal Suite": return ["suiteJacuzzi","suitePool","suiteGarden"];
    default: return [];
  }
}
const formatFeet = value => value.toLocaleString("en-US");
function roomSize(plan, room) {
  const types = typesFor(room);
  const confirmed = plan.roomDetails?.[room.id];
  const variant = types.length === 1 ? types[0] : types.includes(confirmed) ? confirmed : null;
  const spec = roomTypes[variant];
  const area = spec?.area ?? (types.length ? null : confirmed ?? null);
  const alternatives = !area && types.length ? types.map(type => roomTypes[type].area) : [];
  const label = area ? formatFeet(area) + " sq ft" : alternatives.length
    ? formatFeet(Math.min(...alternatives)) + "–" + formatFeet(Math.max(...alternatives)) + " sq ft"
    : "Size unlisted";
  return { variant, area, label, feature: spec?.feature || "" };
}
function validDetail(room, value) {
  if (!room) return false;
  const types = typesFor(room);
  if (!types.length) return Number.isSafeInteger(value) && value > 0;
  return types.length > 1 && types.includes(value);
}
function setRoomDetail(plan, room, value) {
  if (value === null) {
    if (plan.roomDetails) delete plan.roomDetails[room.id];
    return;
  }
  if (!validDetail(room, value)) throw new Error("Check the room type or area.");
  plan.roomDetails ??= {};
  plan.roomDetails[room.id] = value;
}
const genderOptions = ["Female", "Male", "Non-binary", "Other", ""];
const genderLabel = value => value || "Unspecified";
function sortedGuests(guests, mode) {
  if (!mode) return guests.slice();
  const surname = g => g.name.trim().split(/\s+/).at(-1);
  const names = new Intl.Collator(undefined, {sensitivity:"base",numeric:true});
  return guests.slice().sort((a,b) => {
    if (mode === "Gender" && a.gender !== b.gender) return genderOptions.indexOf(a.gender) - genderOptions.indexOf(b.gender);
    if (mode === "Surname") return names.compare(surname(a),surname(b)) || names.compare(a.name,b.name);
    return names.compare(a.name,b.name);
  });
}
const emptyPlan = () => ({ guests: [], limits: {} });
const occupants = (plan, id) => plan.guests.filter(guest => guest.room === id);
const limit = (plan, id) => plan.limits[id] ?? roomById.get(id).capacity ?? Infinity;
const hasSpace = (plan, id, needed = 1) => roomById.has(id) && occupants(plan, id).length + needed <= limit(plan, id);

function assign(plan, guestId, target) {
  const guest = plan.guests.find(item => item.id === guestId);
  if (!guest) throw new Error("Guest not found.");
  if (guest.room === target) return false;
  if (target !== null && !roomById.has(target)) throw new Error("That room is unavailable.");
  if (target !== null && !hasSpace(plan, target)) throw new Error("Room " + target + " is full. Choose another room.");
  guest.room = target;
  return true;
}

function setLimit(plan, id, value) {
  if (roomById.get(id)?.capacity !== null) throw new Error("This room has a hotel limit.");
  if (value === null) { delete plan.limits[id]; return; }
  if (!Number.isSafeInteger(value) || value < 1) throw new Error("Enter a positive whole number.");
  if (value < occupants(plan, id).length) throw new Error("Move guests out before lowering this limit.");
  plan.limits[id] = value;
}

function checkPlan(plan) {
  if (!Array.isArray(plan?.guests) || !plan.limits || typeof plan.limits !== "object") throw new Error("Invalid plan.");
  const seen = new Set();
  const counts = new Map();
  for (const guest of plan.guests) {
    if (typeof guest.id !== "string" || !/^[\w-]+$/.test(guest.id) || seen.has(guest.id) ||
        typeof guest.name !== "string" || !guest.name.trim() || typeof guest.phone !== "string" ||
        !genderOptions.includes(guest.gender)) throw new Error("Invalid guest details.");
    seen.add(guest.id);
    if (guest.room === null) continue;
    if (!roomById.has(guest.room)) throw new Error("Unknown room.");
    counts.set(guest.room, (counts.get(guest.room) || 0) + 1);
  }
  for (const [id, n] of Object.entries(plan.limits)) {
    if (roomById.get(id)?.capacity !== null || !Number.isSafeInteger(n) || n < 1) throw new Error("Invalid room limit.");
  }
  if (plan.roomDetails !== undefined) {
    if (!plan.roomDetails || typeof plan.roomDetails !== "object" || Array.isArray(plan.roomDetails)) throw new Error("Invalid room details.");
    for (const [id, value] of Object.entries(plan.roomDetails)) {
      if (!validDetail(roomById.get(id), value)) throw new Error("Invalid room type or area.");
    }
  }
  for (const [id, count] of counts) if (count > limit(plan, id)) throw new Error("Room " + id + " is full.");
  return plan;
}

if (typeof module !== "undefined") module.exports = { inventory, roomById, emptyPlan, occupants, limit, hasSpace, assign, setLimit, checkPlan, sortedGuests, genderOptions, roomSize, roomTypes, typesFor, setRoomDetail };
