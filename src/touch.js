// Keep the original guest row mounted for the whole touch sequence. On a
// phone only one panel is visible, so bring the room targets to the finger.
function touchRoomGrid(guest) {
  const counts = new Map();
  for (const g of plan.guests) if (g.room) counts.set(g.room,(counts.get(g.room) || 0)+1);
  const grid = document.createElement("div");
  grid.id = "touchRooms";
  grid.setAttribute("aria-hidden","true");
  grid.innerHTML = `<div class="touch-heading">
    <strong>Drop in a room</strong>
    ${guest.room ? '<span data-drop-clear>Unassign</span>' : ""}
    <span data-drop-cancel>Cancel</span>
    <small>Hold near the top or bottom to scroll</small>
  </div>
  <div id="touchScroll" class="scroll">
    ${Object.keys(categoryIcons).map(type => `<section>
      <h3>${categoryMark(type)}${type}</h3>
      <div class="touch-grid">${inventory.filter(r => r.type === type).map(r =>
        `<div data-drop-room="${r.id}" class="${r.id === guest.room ? "current" : ""}">
          <strong>${r.id}</strong>
          ${r.id === guest.room ? "<small>Current</small>" : roomCount(counts.get(r.id) || 0)}
        </div>`).join("")}</div>
    </section>`).join("")}
  </div>`;
  document.body.append(grid);
  const current = $(".current",grid);
  if (current) current.scrollIntoView({block:"center"});
  return grid;
}

function enableTouchDrag() {
  let gesture = null;
  let blockClick = false;
  const main = $("main");

  function start() {
    const g = gesture;
    if (!g || g.active || !g.row.isConnected || sheet.open) return;
    clearTimeout(g.timer);
    g.active = true;
    if (document.activeElement?.matches("input")) document.activeElement.blur();
    if (matchMedia("(max-width:760px), (max-height:520px)").matches) {
      g.grid = touchRoomGrid(g.guest);
    }
    g.scroller = g.grid ? $("#touchScroll",g.grid) : board;
    g.chip = document.createElement("div");
    g.chip.className = "touch-chip";
    g.chip.dataset.gender = g.guest.gender;
    g.chip.setAttribute("aria-hidden","true");
    g.chip.innerHTML = `<strong class="truncate">${esc(g.guest.name)}</strong><span></span>`;
    document.body.append(g.chip);
    g.row.classList.add("moving");
    document.body.classList.add("dragging","touch-drag");
    if (g.guest.room) document.body.classList.add("assigned");
    paint();
  }

  function targetAt(g) {
    const element = document.elementFromPoint(g.x,g.y);
    if (!g.moved || !element) return null;
    if (g.grid) return element.closest("[data-drop-room],[data-drop-clear],[data-drop-cancel]");
    const room = element.closest(".room");
    if (room) return room;
    return g.guest.room && !g.row.closest(".people") ? element.closest(".people") : null;
  }

  function destination(node) {
    if (!node || node.hasAttribute("data-drop-cancel")) return undefined;
    return node.dataset.dropRoom || node.dataset.room || null;
  }

  function paint(now = performance.now()) {
    const g = gesture;
    if (!g?.active) return;
    const rect = g.scroller.getBoundingClientRect();
    const edge = Math.min(54,rect.height/5);
    const inside = g.x >= rect.left && g.x < rect.right && g.y >= rect.top && g.y < rect.bottom;
    const velocity = g.moved && inside
      ? Math.max(0,1-(rect.bottom-g.y)/edge) - Math.max(0,1-(g.y-rect.top)/edge) : 0;
    if (velocity) {
      g.scroller.scrollTop += velocity * Math.min(32,now-(g.lastFrame ?? now)) * .72;
    }
    g.lastFrame = now;
    const node = targetAt(g);
    if (node !== over) {
      hoverDrop(node);
      const room = destination(node);
      g.chip.lastElementChild.textContent = room ? " → " + room : room === null ? " → Unassign" : "";
    }
    const x = Math.max(8,Math.min(g.x - g.chip.offsetWidth/2,innerWidth - g.chip.offsetWidth - 8));
    const y = g.y < 88 ? g.y + 34 : g.y - 76;
    g.chip.style.transform = `translate3d(${x}px,${y}px,0)`;
    g.frame = requestAnimationFrame(paint);
  }

  function cancel() {
    const g = gesture;
    if (!g) return;
    gesture = null;
    clearTimeout(g.timer);
    g.person.draggable = true;
    if (!g.active) return;
    blockClick = true;
    cancelAnimationFrame(g.frame);
    g.chip.remove();
    g.grid?.remove();
    g.row.classList.remove("moving");
    document.body.classList.remove("dragging","touch-drag","assigned");
    hoverDrop(null);
  }

  document.addEventListener("touchstart",event => {
    blockClick = false;
    if (event.touches.length !== 1) return cancel();
    const person = event.target.closest(".person");
    if (!person || sheet.open || dragId) return;
    const row = person.closest("[data-person]");
    const guest = plan.guests.find(item => item.id === row.dataset.person);
    if (!guest) return;
    const {identifier,clientX:x,clientY:y} = event.touches[0];
    person.draggable = false;
    gesture = {person,row,guest,identifier,x,y,x0:x,y0:y,grip:!!event.target.closest(".grip"),timer:setTimeout(start,300)};
  },{passive:true,capture:true});

  // Reserve only the grip for immediate dragging. A normal swipe on the
  // name still scrolls, and a quick tap still opens the room picker.
  main.addEventListener("touchmove",event => {
    const g = gesture;
    if (!g) return;
    const contact = event.touches[0];
    if (!contact || contact.identifier !== g.identifier || !event.cancelable) return cancel();
    g.x = contact.clientX;
    g.y = contact.clientY;
    const distance = Math.hypot(g.x-g.x0,g.y-g.y0);
    if (!g.active && !g.grip) {
      if (distance > 8) cancel();
      return;
    }
    event.preventDefault();
    // The gesture that reveals the grid must not also select a room under
    // the finger. Wait for movement on the visible targets before dropping.
    if (!g.active && distance >= 7) return start();
    if (distance >= 14) g.moved = true;
  },{passive:false});

  document.addEventListener("touchend",event => {
    const g = gesture;
    if (!g) return;
    if (!g.active) return cancel();
    event.preventDefault();
    const contact = event.changedTouches[0];
    if (event.touches.length || contact.identifier !== g.identifier || !g.row.isConnected) return cancel();
    g.x = contact.clientX;
    g.y = contact.clientY;
    const room = destination(targetAt(g));
    cancel();
    if (room !== undefined) move(g.guest.id,room);
  },{passive:false,capture:true});

  // WebKit may synthesize a click after the temporary grid has gone away.
  document.addEventListener("click",event => {
    if (!blockClick || !event.detail) return;
    blockClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  },true);
  document.addEventListener("pointerdown",() => { blockClick = false; },true);
  document.addEventListener("contextmenu",event => { if (gesture) event.preventDefault(); });
  document.addEventListener("keydown",event => { if (event.key === "Escape") cancel(); });
  document.addEventListener("visibilitychange",cancel);
  for (const name of ["touchcancel","pagehide","blur","orientationchange"]) window.addEventListener(name,cancel);
  window.addEventListener("storage",event => { if (event.key === key) cancel(); });
}
