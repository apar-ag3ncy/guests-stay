const $ = (q, parent = document) => parent.querySelector(q);
const $$ = (q, parent = document) => [...parent.querySelectorAll(q)];
const esc = str => String(str ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const icon = key => `<svg class="icon" aria-hidden="true"><use href="#i-${key}"/></svg>`;
const plural = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const lower = str => str.trim().toLocaleLowerCase().normalize("NFKC");
const join = parts => parts.filter(Boolean).join(" · ");
const roomName = room => ["Executive","Deluxe","Premium King"].includes(room.category) ? room.category + " Room" : room.category;
// The filter, card and room picker always use the same five category markers.
const categoryIcons = {
  Executive: "BedDouble",
  "Premium King": "Crown",
  Cottages: "House",
  Deluxe: "Gem",
  Suites: "KeyRound"
};
const categoryMark = type => `<span class="category-mark" data-category="${type}" aria-hidden="true">${icon(categoryIcons[type])}</span>`;
const roomCount = n => `<span class="room-count" role="img" aria-label="${plural(n,"guest")}, no limit">${n} / <span>∞</span></span>`;
const roomLocation = room => join(["Room " + room.id, room.floor, room.connected ? "Interconnected" : ""]);
function details(room) {
  const size = roomSize(plan, room);
  return join([roomName(room), size.label, size.feature, room.floor, room.connected ? "Interconnected" : ""]);
}
const initials = name => name.trim().split(/\s+/).filter((_, i, a) => !i || i === a.length-1).map(p => Array.from(p)[0]).join("").toUpperCase();
const uid = () => Array.from(crypto.getRandomValues(new Uint32Array(3))).join("-");
const key = "mahima-jay.ramee-royal.plan.v1";
const sheet = $("#sheet");
const board = $("#board");
const cards = $("#cards");
const people = $(".people");
const roster = $("#guestList");
const historyBack = [], historyForward = [];
let plan = emptyPlan();
let guestStatus = "All", gender = "", sort = "", type = "All rooms", floor = "", availability = "";
let toastTimeout, lastFocus, savedJson, canWrite = true;
const sortOptions = ["Order added", "Gender", "Name", "Surname"];
// Earlier imports saved an automatic Gender sort under .sort. Use the
// existing guest array in file order until someone explicitly sorts it.
const sortKey = key + ".manualSort";
function setSort(value) {
  sort = value;
  try { localStorage.setItem(sortKey, sort); } catch { /* View-only preference. */ }
}

for (const node of $$("[data-icon]")) node.outerHTML = icon(node.dataset.icon);
$("#types").innerHTML = ["All rooms", ...new Set(inventory.map(room => room.type))]
  .map(label => `<button data-type="${label}" aria-pressed="${label === type}">${label === "All rooms" ? "" : categoryMark(label)}${label}</button>`).join("");

function notify(message) {
  const el = $("#notice");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.remove("show"), 3300);
}
function problem(message) {
  if (!sheet.open) return notify(message);
  const el = $("#error", sheet);
  el.textContent = message;
  el.hidden = false;
  el.scrollIntoView({block:"nearest"});
}
function saveStatus(ok) {
  const el = $("#saved");
  el.classList.toggle("failed", !ok);
  el.title = ok ? "Saved in this browser on this device" : "Changes are only in memory. Export a copy before closing.";
  el.innerHTML = icon(ok ? "CircleCheck" : "CircleAlert") + `<span>${ok ? "Saved locally" : "Not saved"}</span>`;
}
function save() {
  try {
    if (!canWrite) throw new Error();
    savedJson = JSON.stringify(plan);
    localStorage.setItem(key, savedJson);
    saveStatus(true);
  } catch {
    saveStatus(false);
    notify("Unable to save locally. Export before closing.");
  }
}
function restore() {
  try {
    const storedSort = localStorage.getItem(sortKey);
    if (sortOptions.includes(storedSort)) sort = storedSort;
    savedJson = localStorage.getItem(key);
    if (savedJson) plan = checkPlan(JSON.parse(savedJson));
    else save();
  } catch {
    canWrite = false;
    saveStatus(false);
    notify("Local save unavailable. Export before closing.");
  }
}
function change(mutate, message) {
  const next = structuredClone(plan);
  try {
    if (mutate(next) === false) return false;
    checkPlan(next);
  } catch (error) {
    problem(error.message);
    return false;
  }
  historyBack.push(plan);
  if (historyBack.length > 60) historyBack.shift();
  historyForward.length = 0;
  plan = next;
  save();
  render();
  if (sheet.open) sheet.close();
  if (message && !$("#saved").classList.contains("failed")) notify(message);
  return true;
}
function goBack(redo = false) {
  const from = redo ? historyForward : historyBack;
  if (!from.length) return;
  (redo ? historyBack : historyForward).push(plan);
  plan = from.pop();
  save();
  render();
  notify(redo ? "Change redone" : "Change undone");
}
window.addEventListener("storage", event => {
  if (event.key !== key || !event.newValue || event.newValue === savedJson) return;
  try {
    plan = checkPlan(JSON.parse(event.newValue));
    savedJson = event.newValue;
    historyBack.length = historyForward.length = 0;
    if (sheet.open) sheet.close();
    render();
    notify("Plan updated in another tab.");
  } catch { saveStatus(false); }
});

function render() {
  const placed = plan.guests.filter(g => g.room);
  const used = new Set(placed.map(g => g.room)).size;
  const n = plan.guests.length;
  $("#guestsCount").textContent = $("#mobileGuests").textContent = n;
  $("#roomsCount").textContent = inventory.length;
  $("#guestsStats").innerHTML = `${placed.length} assigned <span class="dot"></span> ${n - placed.length} unassigned`;
  $("#roomsStats").innerHTML = `${used} occupied <span class="dot"></span> ${inventory.length-used} empty`;
  $(".welcome").hidden = n !== 0;
  for (const el of $$(".people-actions,#guestTools,#dragTip,#guestList")) el.hidden = !n;
  $("#undo").disabled = !historyBack.length;
  $("#redo").disabled = !historyForward.length;
  drawGuests();
  drawRooms();
}

function matchesGuest(guest, query) {
  return !query || lower(join([guest.name, guest.room, guest.phone])).includes(query);
}
function person(g, inRoom = false) {
  const name = esc(g.name);
  const subtitle = !inRoom && sort !== "Gender" && g.gender;
  const chip = g.room ? `<span class="marker">${g.room}</span>` : "";
  const label = !g.room ? "Assign " + name : `Move ${name} from room ${g.room}`;
  return `<div class="${inRoom ? "occupant" : "guest-row"}" data-person="${g.id}" data-gender="${esc(g.gender)}">
    <button class="person" draggable="true" data-action="choose" title="${label}" aria-label="${label}">
      <span class="grip" aria-hidden="true">${icon("GripVertical")}</span>${inRoom ? "" : `<span class="initials">${esc(initials(g.name))}</span>`}
      <span class="name">${name}${subtitle ? `<small>${esc(subtitle)}</small>` : ""}</span>${inRoom ? "" : chip}
    </button>
    ${inRoom
      ? `<button class="icon-btn" data-action="remove" title="Unassign ${name}" aria-label="Unassign ${name}">${icon("X")}</button>`
      : `<button class="icon-btn" data-action="edit" title="Edit ${name}" aria-label="Edit ${name}">${icon("Pencil")}</button>`}
  </div>`;
}
function emptyResult(message, action, label) {
  return `<div class="empty"><strong>${message}</strong>${action ? `<button data-action="${action}">${label}</button>` : ""}</div>`;
}
function drawGuests() {
  const query = lower($("#guestQuery").value);
  for (const b of $$("[data-status]")) b.setAttribute("aria-pressed", b.dataset.status === guestStatus);
  $("#guestFilter").classList.toggle("active", Boolean(gender || sort));
  const list = sortedGuests(plan.guests.filter(g => matchesGuest(g,query) &&
    (guestStatus === "All" || (g.room ? "Assigned" : "Unassigned") === guestStatus) &&
    (!gender || genderLabel(g.gender) === gender)), sort);
  const text = query || gender ? "No matching guests" : guestStatus === "Unassigned" ? "Everyone has a room" : "No assignments yet";
  if (!list.length) roster.innerHTML = emptyResult(text,"reset-guests","Show all guests");
  else if (sort === "Gender") {
    roster.innerHTML = genderOptions.map(value => {
      const group = list.filter(g => g.gender === value);
      return group.length ? `<section class="gender-group" data-gender="${value}"><h3>${genderLabel(value)} <span>${group.length}</span></h3>${group.map(g => person(g)).join("")}</section>` : "";
    }).join("");
  } else roster.innerHTML = list.map(g => person(g)).join("");
}
function matchesRoom(r, query, guests) {
  return !query || lower(`Room ${r.id} ${details(r)} ${r.type}`).includes(query) ||
    guests.some(g => lower(g.name).includes(query));
}
function roomCard(r, guests) {
  const size = roomSize(plan,r);
  return `<article class="room${guests.length ? " filled" : ""}" data-room="${r.id}" aria-label="Room ${r.id}">
    <button class="room-head" data-action="info" title="Room ${r.id} details · No limit" aria-haspopup="dialog" aria-label="Room ${r.id} details, ${details(r)}, ${plural(guests.length,"guest")}, no limit">
      ${categoryMark(r.type)}
      <span class="room-info"><strong>${roomName(r)}</strong><small>${join([size.label,size.feature])}</small></span>
      <span class="info-icon">${icon("Info")}</span>
    </button>
    <div class="room-meta">
      <span class="room-number">Room ${r.id}</span>${r.floor ? `<span class="dot"></span>${r.floor}` : ""}
      <span class="capacity" title="No guest limit">${icon("UsersRound")}${roomCount(guests.length)}</span>
    </div>
    <div class="room-body">
      ${guests.map(g => person(g, true)).join("")}
      <button class="drop" data-action="pick" aria-label="Add guest to room ${r.id}">${icon("Plus")}${guests.length ? "Add guest" : '<span class="wide-copy">Drop guest here</span><span class="touch-copy">Add guest</span>'}</button>
    </div>
  </article>`;
}
function drawRooms() {
  const query = lower($("#roomQuery").value);
  const filters = [floor, availability].filter(Boolean).length;
  $("#roomFilter").classList.toggle("active", !!filters);
  $("#filterCount").hidden = !filters;
  $("#filterCount").textContent = filters;
  for (const btn of $$("[data-type]")) btn.setAttribute("aria-pressed", btn.dataset.type === type);
  const byRoom = new Map(inventory.map(r => [r.id, []]));
  for (const g of plan.guests) if (g.room) byRoom.get(g.room).push(g);
  const results = [];
  for (const r of inventory) {
    if (type !== "All rooms" && type !== r.type) continue;
    if (floor && (r.floor || "Unlisted") !== floor) continue;
    const guests = byRoom.get(r.id);
    if ((availability === "Empty" && guests.length) || (availability === "Occupied" && !guests.length) ||
        !matchesRoom(r,query,guests)) continue;
    results.push(roomCard(r,guests));
  }
  cards.innerHTML = results.join("") || emptyResult("No rooms found","reset-rooms","Clear search and filters");
}
function clearGuestFilters() {
  guestStatus = "All";
  gender = $("#guestQuery").value = "";
  roster.scrollTop = 0;
  drawGuests();
}
function clearRoomFilters() {
  type = "All rooms";
  floor = availability = $("#roomQuery").value = "";
  board.scrollTop = $("#types").scrollLeft = 0;
  drawRooms();
}
function setPage(page) {
  $("main").dataset.page = page;
  for (const b of $$("[data-panel]")) b.setAttribute("aria-pressed", b.dataset.panel === page);
}
function move(id, target) {
  const guest = plan.guests.find(g => g.id === id);
  if (!guest || target === guest.room) return;
  change(next => assign(next, id, target), target ? `${guest.name} → Room ${target}` : `${guest.name} unassigned`);
}

// Use native drag for a mouse or trackpad. The same action is available
// from both the guest and room buttons, even without a pointing device.
let dragId = null, over = null, scrollFrame = 0, scrollSpeed = 0;
function hoverDrop(node) {
  if (over === node) return;
  if (over) over.classList.remove("over");
  over = node;
  if (over) over.classList.add("over");
}
function scrollDrag() {
  if (!scrollSpeed || !dragId) { scrollFrame = 0; return; }
  board.scrollTop += scrollSpeed;
  scrollFrame = requestAnimationFrame(scrollDrag);
}
function endDrag() {
  dragId = null;
  scrollSpeed = 0;
  hoverDrop(null);
  document.body.classList.remove("dragging","assigned");
  for (const el of $$(".moving")) el.classList.remove("moving");
}
document.addEventListener("dragstart", e => {
  const row = e.target.closest(".person")?.closest("[data-person]");
  if (!row || sheet.open) return;
  dragId = row.dataset.person;
  const guest = plan.guests.find(g => g.id === dragId);
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain",guest.name);
  document.body.classList.add("dragging");
  if (guest.room) document.body.classList.add("assigned");
  requestAnimationFrame(() => { if (dragId) row.classList.add("moving"); });
});
document.addEventListener("dragover", e => {
  if (!dragId) return;
  e.preventDefault();
  const target = e.target.closest(".room,.people");
  e.dataTransfer.dropEffect = target ? "move" : "none";
  hoverDrop(target);
  const rect = board.getBoundingClientRect();
  scrollSpeed = 0;
  if (e.clientX >= rect.left && e.clientX <= rect.right) {
    if (e.clientY > rect.bottom-60) scrollSpeed = 9;
    else if (e.clientY < rect.top+45) scrollSpeed = -9;
  }
  if (scrollSpeed && !scrollFrame) scrollFrame = requestAnimationFrame(scrollDrag);
});
document.addEventListener("drop", e => {
  if (!dragId) return;
  e.preventDefault();
  const target = e.target.closest(".room,.people");
  const id = dragId;
  endDrag();
  if (target) move(id, target.dataset.room || null);
});
document.addEventListener("dragend", endDrag);


// Dialog content is generated only for the active task. Guest text always
// enters as escaped text, including names read from a local spreadsheet.
function showRoom(room,...args) {
  show(roomName(room),...args);
  $("#sheetTitle").insertAdjacentHTML("afterbegin",categoryMark(room.type));
}
function show(title, body, submitText = "", submit = null, extra = "") {
  sheet.classList.remove("editor");
  if (!sheet.open) lastFocus = document.activeElement;
  sheet.innerHTML = `<form id="dialogForm">
    <div class="dialog-title"><h2 id="sheetTitle">${esc(title)}</h2>
      <button class="icon-btn" type="button" data-action="close" aria-label="Close">${icon("X")}</button>
    </div>
    <div class="dialog-body">${body}<p id="error" role="alert" hidden></p></div>
    ${submitText ? `<div class="dialog-foot">${extra}<button type="button" class="btn plain" data-action="close">Cancel</button><button id="submit" type="submit" class="btn primary">${submitText}</button></div>` : ""}
  </form>`;
  $("#dialogForm").onsubmit = e => {
    e.preventDefault();
    if (submit) submit(new FormData(e.currentTarget));
  };
  if (!sheet.open) sheet.showModal();
  const initial = $("[autofocus]", sheet);
  if (initial) initial.focus();
}
sheet.addEventListener("close", () => {
  if (sheet.open) return;
  sheet.innerHTML = "";
  if (lastFocus?.isConnected) lastFocus.focus({preventScroll:true});
});
sheet.addEventListener("click", event => {
  if (event.target === sheet) sheet.close();
});
const button = (action, ico, name, cls="option") =>
  `<button type="button" class="${cls}" data-action="${action}">${icon(ico)}${name}</button>`;
const select = (label, key, choices, current = "") => `<label class="field">${label}<select name="${key}">${choices.map((c,i) => {
  const value = i ? c : "";
  return `<option value="${value}"${current === value ? " selected" : ""}>${c}</option>`;
}).join("")}</select></label>`;
const fields = g => `<div class="pair"><label class="field">Mobile number<input type="tel" name="phone" placeholder="Optional" value="${esc(g.phone)}"></label>
  ${select("Gender","gender",["Unspecified",...genderOptions.filter(Boolean)],g.gender)}</div>`;
const searchBox = label => `<label class="search picker-search">${icon("Search")}<input type="search" placeholder="${label}" id="pickerQuery" aria-label="${label}" autofocus></label>`;
const shortName = str => str.length > 42 ? str.slice(0,39)+"…" : str;

function addEntries(entries, room, {fromFile = false} = {}) {
  if (!entries.length) return problem("Add at least one name.");
  const ok = change(next => {
    for (const { name,phone,gender } of entries) {
      next.guests.push({ id: uid(), name: name.trim(), phone:phone || "", gender:gender || "", room });
    }
  }, `${plural(entries.length,"guest")} added${room ? " to room "+room : ""}`);
  if (ok) {
    if (fromFile) setSort("");
    clearGuestFilters();
    if (fromFile) {
      const first = roster.children[plan.guests.length - entries.length];
      first?.scrollIntoView({block:"start"});
    } else if (!sort) roster.scrollTop = roster.scrollHeight;
  }
}
function newGuests(room = null) {
  show(room ? "Add to room " + room : "Add guests", `
    <label class="field">Guest names
      <textarea name="names" id="names" rows="5" placeholder="Type or paste one name per line" autofocus required></textarea>
    </label>
    <div id="moreFields" hidden>${fields({})}</div>
    <div class="add-options">
      <button class="subtle" type="button" id="showDetails">${icon("CirclePlus")}Add details</button>
      <span id="numNames" class="hint" hidden></span>
      ${room ? "" : button("import","Upload","Import list","subtle")}
    </div>`, "Add guests", data => {
      const lines = data.get("names").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const phone = lines.length === 1 ? data.get("phone").trim() : "";
      const gender = lines.length === 1 ? data.get("gender") : "";
      addEntries(lines.map(name => ({name, phone, gender})), room);
    });
  let showDetails = false;
  function update() {
    const count = $("#names").value.split(/\r?\n/).filter(line => line.trim()).length;
    $("#showDetails").hidden = count > 1;
    $("#moreFields").hidden = count > 1 || !showDetails;
    $("#numNames").hidden = count < 2;
    $("#numNames").textContent = plural(count, "name");
    $("#submit").textContent = count ? "Add " + plural(count,"guest") : "Add guests";
  }
  $("#showDetails").onclick = () => {
    showDetails = !showDetails;
    $("#showDetails").innerHTML = showDetails ? icon("CircleMinus")+"Hide details" : icon("CirclePlus")+"Add details";
    update();
  };
  $("#names").oninput = update;
  $("#names").onkeydown = event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); $("#dialogForm").requestSubmit(); }
  };
}
function editGuest(g) {
  show("Edit guest", `<label class="field">Full name<input name="name" value="${esc(g.name)}" required autofocus></label>
    ${fields(g)}${g.room ? `<p class="hint">Staying in room ${g.room}</p>` : ""}`, "Save", data => {
    const name = data.get("name").trim();
    if (!name) return problem("Enter the guest’s name.");
    change(next => {
      Object.assign(next.guests.find(item => item.id === g.id), { name,phone:data.get("phone").trim(),gender:data.get("gender") });
    }, "Guest updated");
  }, `<button type="button" id="deleteGuest" class="icon-btn push" aria-label="Delete guest" title="Delete guest">${icon("Trash2")}</button>`);
  $("#deleteGuest").onclick = () => show("Delete guest?", `<p>Remove ${esc(g.name)} from the guest list${g.room ? " and room " + g.room : ""}?</p>`, "Delete", () => {
    change(next => { next.guests = next.guests.filter(item => item.id !== g.id); }, "Guest deleted");
  });
}
function chooseRoom(g) {
  show(g.room ? "Move guest" : "Assign a room", `
    <div class="who" data-gender="${esc(g.gender)}"><span class="initials">${esc(initials(g.name))}</span><strong class="truncate">${esc(g.name)}</strong>${g.room ? `<span class="marker">Room ${g.room}</span>` : ""}</div>
    ${searchBox("Search room number or type")}
    ${g.room ? `<button type="button" id="free" class="subtle">${icon("CircleMinus")}Unassign from room ${g.room}</button>` : ""}
    <div class="picker scroll" id="choices"></div>`);
  if (g.room) $("#free").onclick = () => move(g.id, null);
  const search = $("#pickerQuery");
  function refresh() {
    const rows = inventory.map(r => {
      const guests = occupants(plan,r.id);
      if (!matchesRoom(r,lower(search.value),guests)) return "";
      const label = r.id === g.room ? "Current" : roomCount(guests.length);
      const size = roomSize(plan,r);
      return `<button type="button" class="picker-row" data-target="${r.id}" ${g.room !== r.id ? "" : "disabled"}>
        ${categoryMark(r.type)}
        <span class="room-choice"><strong>${roomName(r)}</strong><small>${join([size.label, size.feature])}</small><small>${roomLocation(r)}</small></span>
        <span class="tail">${label}</span></button>`;
    });
    $("#choices").innerHTML = rows.join("") || emptyResult("No rooms found");
  }
  $("#choices").onclick = e => {
    const id = e.target.closest("[data-target]")?.dataset.target;
    if (id) move(g.id,id);
  };
  search.oninput = refresh;
  refresh();
}
function chooseGuest(r) {
  if (!plan.guests.length) return newGuests(r.id);
  const size = roomSize(plan,r);
  showRoom(r, `<p class="hint">${join([size.label,size.feature])}<br>${roomLocation(r)}</p>
    ${searchBox("Search guests")}
    <button class="subtle" type="button" id="createInRoom">${icon("Plus")}New guest</button>
    <div class="picker scroll" id="choices"></div>`);
  const search = $("#pickerQuery");
  const list = sortedGuests(plan.guests.filter(g => g.room !== r.id), sort);
  function refresh() {
    const query = lower(search.value);
    $("#choices").innerHTML = list.filter(g => matchesGuest(g,query)).map(g =>
      `<button class="picker-row" type="button" data-choice="${g.id}" data-gender="${esc(g.gender)}">
        <span class="initials">${esc(initials(g.name))}</span><strong class="truncate">${esc(g.name)}${g.gender ? `<small>${esc(g.gender)}</small>` : ""}</strong>
        <span class="tail">${g.room ? "Move from "+g.room : "Unassigned"}</span>
      </button>`).join("") || emptyResult("No other guests found");
  }
  $("#createInRoom").onclick = () => newGuests(r.id);
  $("#choices").onclick = e => {
    const id = e.target.closest("[data-choice]")?.dataset.choice;
    if (id) move(id,r.id);
  };
  search.oninput = refresh;
  refresh();
}
function roomFilters() {
  show("Filter rooms", `${select("Floor","floor",["All floors","Ground floor","1st floor","2nd floor","3rd floor","Unlisted"],floor)}
    ${select("Occupancy","status",["Any status","Empty","Occupied"],availability)}`, "Apply", data => {
    floor = data.get("floor");
    availability = data.get("status");
    board.scrollTop = 0;
    drawRooms();
    sheet.close();
  },button("reset-room-filters","RotateCcw","Reset","subtle push"));
}
function guestFilters() {
  show("Guest options",`${select("Sort by","sort",sortOptions,sort)}
    ${select("Gender","gender",["All guests",...genderOptions.map(genderLabel)],gender)}`, "Apply", data => {
      gender = data.get("gender");
      setSort(data.get("sort"));
      roster.scrollTop = 0;
      drawGuests();
      sheet.close();
    },button("reset-guest-filters","RotateCcw","Reset","subtle push"));
}
function help() {
  show("How it works", `<div class="help">
    <div>${icon("UserRoundPlus")}<p><strong>Add your guests</strong>Paste one name per line or import an Excel, CSV or text list. Review the names and genders before importing.</p></div>
    <div>${icon("Pencil")}<p><strong>Edit your list</strong>Use the pencil beside a name or Edit guest list to update several people. Use the filter beside search to sort by gender or name.</p></div>
    <div>${icon("GripVertical")}<p><strong>Assign a room</strong>Drag the grip beside a name, or hold the name on your phone. Drop it on a room number. Hold near the top or bottom to scroll. You can also tap a name to choose a room.</p></div>
    <div>${icon("Info")}<p><strong>Compare rooms</strong>Tap the info icon for size and amenities. A range means the hotel lists several versions of that room. Select the confirmed type to save its size.</p></div>
    <div>${icon("BedDouble")}<p><strong>Read the room cards</strong>Match the icon to the category above the rooms. A count of 2 / ∞ means two guests are assigned and you can keep adding more.</p></div>
    <div>${icon("CircleMinus")}<p><strong>Unassign a guest</strong>Tap the × beside a guest in a room. You can also drag their name to Unassign on your phone or back to the guest list on a larger screen.</p></div>
    <div>${icon("HardDrive")}<p><strong>Keep a copy</strong>This plan saves in this browser on this device. Export an Excel copy with all rooms and unassigned guests.</p></div>
    </div>`);
}
function options() {
  show("Room planner", `<div class="options">
    ${button("help","CircleHelp","How it works")}
    ${button("editor","Pencil","Edit guest list")}
    ${button("import","Upload","Import guest list")}
    ${button("export","Download","Export to Excel")}
    <hr>
    ${button("clear","RotateCcw","Clear all rooms")}
    ${button("delete-all","Trash2","Delete all guests","option destructive")}
  </div>`);
  $("[data-action=clear]", sheet).disabled = !plan.guests.some(g => g.room);
  $("[data-action=delete-all]", sheet).disabled = !plan.guests.length;
}
function clearAll() {
  show("Clear all rooms?", "<p>Everyone will return to Unassigned. Your guest list and room details will stay in place.</p>", "Clear rooms", () => {
    change(next => { for (const g of next.guests) g.room = null; },"All rooms cleared");
    clearGuestFilters();
    clearRoomFilters();
  });
}

function deleteAllGuests() {
  const count = plan.guests.length;
  if (!count) return;
  show("Delete all guests?", `<p>This removes ${plural(count,"guest")} from this browser, including anyone hidden by filters. All rooms will be empty. Room details will stay in place.</p>
    <p class="hint">You can undo this before you close or refresh the page.</p>`, "Delete all guests", () => {
    if (!change(next => { next.guests = []; }, "All guests deleted")) return;
    clearGuestFilters();
    clearRoomFilters();
  });
  $("#submit", sheet).classList.add("destructive");
  $(".dialog-foot [data-action=close]", sheet).focus();
}

function importGuests() {
  show("Import guest list", `<p>Choose an Excel (.xlsx), CSV or text file. Use one row per guest.</p>
    <button type="button" class="upload" id="browse">${icon("FileUp")}Choose file</button>
    <p class="hint">Label your columns Name, Mobile and Gender. Mobile and gender are optional. Guests are added in file order.</p>`);
  $("#browse").onclick = () => $("#file").click();
}
$("#file").onchange = async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const browse = $("#browse");
  browse.disabled = true;
  try {
    const guests = await readGuestList(file);
    if (!guests.length && !guests.sheetNames?.length) throw new Error("This file has no guest names.");
    if (browse !== $("#browse")) return;
    guestEditor(file,guests);
  } catch (err) {
    if (browse === $("#browse")) {
      browse.disabled = false;
      problem(err.message || "Could not read this file.");
    }
  }
};
function exportFile() {
  if (sheet.open) sheet.close();
  try {
    const url = URL.createObjectURL(buildWorkbook(plan));
    const link = document.createElement("a");
    link.href = url;
    link.download = "Mahima-and-Jay-Rooms.xlsx";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url),30000);
  } catch { notify("Could not export the workbook."); }
}

$("#roomQuery").oninput = () => { board.scrollTop = 0; drawRooms(); };
$("#guestQuery").oninput = () => { roster.scrollTop = 0; drawGuests(); };
$("#roomFilter").onclick = roomFilters;
$("#guestFilter").onclick = guestFilters;
$("#more").onclick = options;
$("#undo").onclick = () => goBack();
$("#redo").onclick = () => goBack(true);
$("#export").onclick = exportFile;
document.addEventListener("keydown", e => {
  if (sheet.open || e.target.matches("input,select,textarea") || !(e.metaKey || e.ctrlKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "z" || k === "y") {
    e.preventDefault();
    goBack(k === "y" || e.shiftKey);
  }
});
document.addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.type) { type = d.type; board.scrollTop = 0; drawRooms(); }
  if (d.status) { guestStatus = d.status; roster.scrollTop = 0; drawGuests(); }
  if (d.view) {
    for (const el of $$("[data-view]")) el.setAttribute("aria-pressed", el === b);
    cards.classList.toggle("list",d.view === "list");
    board.scrollTop = 0;
  }
  if (d.panel) setPage(d.panel);
  if (!d.action) return;
  const r = roomById.get(b.closest("[data-room]")?.dataset.room);
  const guestId = b.closest("[data-person]")?.dataset.person;
  const g = guestId && plan.guests.find(item => item.id === guestId);
  switch (d.action) {
    case "close": sheet.close(); break;
    case "add": newGuests(); break;
    case "editor": guestEditor(); break;
    case "choose": chooseRoom(g); break;
    case "edit": editGuest(g); break;
    case "remove": move(g.id,null); break;
    case "pick": chooseGuest(r); break;
    case "info": roomInfo(r); break;
    case "clear": clearAll(); break;
    case "delete-all": deleteAllGuests(); break;
    case "export": exportFile(); break;
    case "import": importGuests(); break;
    case "help": help(); break;
    case "reset-guests": clearGuestFilters(); break;
    case "reset-rooms": clearRoomFilters(); break;
    case "reset-guest-filters": gender = ""; setSort(""); drawGuests(); sheet.close(); break;
    case "reset-room-filters": floor = availability = ""; board.scrollTop = 0; drawRooms(); sheet.close(); break;
  }
});
restore();
render();
enableTouchDrag();
