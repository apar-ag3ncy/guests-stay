// Both manual editing and import review use a draft. Save it once, so
// cancelling is harmless and one Undo restores the whole previous plan.
function guestEditor(file = null, entries = null) {
  const importing = Boolean(file);
  const grouped = importing && (entries.hasGender || entries.some(g => g.gender));
  const source = importing ? entries : plan.guests;
  const rows = source.map(g => ({
    id: g.id || uid(), name: g.name, phone: g.phone, gender: g.gender,
    room: g.room || null, raw: g.rawGender || "", removed: false, fresh: false
  }));
  const original = new Map(rows.map(g => [g.id, g]));
  let dirty = false;
  const createRow = () => ({id:uid(), name:"", phone:"", gender:"", raw:"", room:null, removed:false, fresh:true});
  if (!rows.length && !importing) rows.push(createRow());

  function record(g) {
    const label = esc(g.name || "new guest");
    const values = ["", ...genderOptions.filter(Boolean)];
    return `<div class="record" data-record="${g.id}">
      <label><span>Name</span><input data-field="name" type="text" aria-label="Name for ${label}" value="${esc(g.name)}" placeholder="Full name" autocomplete="off"></label>
      <label><span>Mobile</span><input data-field="phone" type="tel" aria-label="Mobile for ${label}" value="${esc(g.phone)}" placeholder="Optional" autocomplete="off"></label>
      <label><span>Gender</span>
        <select data-field="gender" aria-label="Gender for ${label}">
          ${values.map(value => `<option value="${value}"${g.gender === value ? " selected" : ""}>${genderLabel(value)}</option>`).join("")}
        </select>
        ${g.raw ? `<small class="source-value" title="${esc(g.raw)}">File value “${esc(g.raw)}”</small>` : ""}
      </label>
      ${importing ? "" : `<div class="room-cell">${g.room ? `<span class="marker">${g.room}</span>` : "—"}</div>`}
      <button type="button" class="icon-btn toggle-row" aria-label="Remove ${label}" title="Remove row">${icon("Trash2")}</button>
    </div>`;
  }

  const warnings = importing ? (entries.warnings || []).map(s => `<p>${esc(s)}</p>`).join("") : "";
  const fileInfo = !importing ? "" : `<div class="file-bar">
    ${icon("FileSpreadsheet")}<span class="truncate">${esc(file.name)}</span>
    ${entries.sheetNames?.length > 1
      ? `<select id="worksheet" aria-label="Worksheet">${entries.sheetNames.map(name =>
          `<option value="${esc(name)}" ${name === entries.sheetName ? "selected" : ""}>${esc(name)}</option>`).join("")}</select>`
      : `<span class="tail">${esc(entries.sheetName)}</span>`}
  </div>`;
  const title = importing ? "Review guests" : "Edit guest list";
  const order = grouped ? "Gender" : importing ? "" : sort;
  show(title, `${fileInfo}
    ${warnings ? `<div class="import-note">${warnings}</div>` : ""}
    <div class="edit-tools">
      <label class="search">${icon("Search")}<input id="editQuery" type="search" aria-label="Search guest list" placeholder="Search guests"></label>
      <button class="btn outline" type="button" id="newRow">${icon("Plus")}Add row</button>
    </div>
    <div class="breakdown" id="breakdown"></div>
    <div class="records scroll${importing ? " import-rows" : ""}">
      <div class="record labels" aria-hidden="true"><span>Full name</span><span>Mobile number</span><span>Gender</span>${importing ? "" : "<span>Room</span>"}</div>
      <div id="editRows">${sortedGuests(rows,order).map(record).join("")}</div>
      <p id="nothing" hidden>No matching guests</p>
    </div>`, importing ? "Import" : "Save changes", commit,
    `<span class="hint push" id="draftSummary" aria-live="polite"></span>`);
  sheet.classList.add("editor");
  const body = $("#editRows");
  const search = $("#editQuery");
  const byId = new Map(rows.map(row => [row.id,row]));
  const label = $("#draftSummary");
  const submit = $("#submit");
  const chooser = $("#worksheet");

  function refresh() {
    const active = rows.filter(g => !g.removed && g.name.trim());
    const deleted = rows.filter(g => g.removed && !g.fresh).length;
    label.textContent = importing ? "Adds unassigned guests" : deleted ? `${deleted} to remove` : plural(active.length,"guest");
    $("#breakdown").innerHTML = genderOptions.map(value => {
      const n = active.filter(g => g.gender === value).length;
      return n ? `<span>${genderLabel(value)} <b>${n}</b></span>` : "";
    }).join("");
    $("#breakdown").hidden = !active.length;
    if (importing) submit.textContent = "Import " + active.length;
    submit.disabled = importing ? !active.length : !dirty;
  }
  function filter() {
    const query = lower(search.value);
    let found = false;
    for (const item of body.children) {
      const g = byId.get(item.dataset.record);
      item.hidden = !matchesGuest(g,query);
      if (!item.hidden) found = true;
    }
    $("#nothing").hidden = found;
    $("#nothing").textContent = query ? "No matching guests" : "No guests found on this sheet.";
  }
  function changed() {
    dirty = true;
    $("#error").hidden = true;
    refresh();
  }
  function append() {
    search.value = "";
    const row = createRow();
    rows.push(row);
    byId.set(row.id,row);
    body.insertAdjacentHTML("beforeend",record(row));
    filter();
    const input = $("input",body.lastElementChild);
    input.focus();
    input.scrollIntoView({block:"nearest"});
  }
  function commit() {
    const updated = [];
    for (const row of rows) {
      if (row.removed) continue;
      const {id,room,gender} = row;
      const name = row.name.trim(), phone = row.phone.trim();
      if (!name) {
        if (row.fresh && !phone && !gender) continue;
        search.value = "";
        filter();
        const input = $(`[data-record="${id}"] [data-field=name]`,body);
        input.focus();
        input.scrollIntoView({block:"center"});
        problem("Enter a name or remove the empty row.");
        return;
      }
      updated.push({id,name,phone,gender,room});
    }
    if (importing) {
      addEntries(updated, null, grouped || updated.some(g => g.gender));
    } else {
      const added = updated.some(g => !original.has(g.id));
      if (change(next => { next.guests = updated; }, "Guest list saved") && added) {
        clearGuestFilters();
        if (!sort) roster.scrollTop = roster.scrollHeight;
      }
    }
  }

  search.oninput = filter;
  $("#newRow").onclick = append;
  body.oninput = event => {
    const field = event.target.dataset.field;
    if (!field) return;
    const item = event.target.closest("[data-record]");
    const row = byId.get(item.dataset.record);
    row[field] = event.target.value;
    if (field === "gender") $(".source-value",item)?.remove();
    changed();
  };
  body.onclick = event => {
    const toggle = event.target.closest(".toggle-row");
    if (!toggle) return;
    const item = toggle.closest("[data-record]");
    const row = byId.get(item.dataset.record);
    row.removed = !row.removed;
    item.classList.toggle("removed",row.removed);
    for (const field of $$("[data-field]",item)) field.disabled = row.removed;
    const action = row.removed ? "Restore" : "Remove";
    toggle.innerHTML = icon(row.removed ? "Undo2" : "Trash2");
    toggle.title = action + " row";
    toggle.setAttribute("aria-label", action + " " + (row.name || "new guest"));
    changed();
  };
  $("#dialogForm").onkeydown = e => {
    if (e.key !== "Enter" || e.isComposing || !e.target.matches("input")) return;
    e.preventDefault();
    if (e.metaKey || e.ctrlKey) $("#dialogForm").requestSubmit();
    else if (e.target !== search) {
      let next = e.target.closest("[data-record]").nextElementSibling;
      while (next && (next.hidden || next.classList.contains("removed"))) next = next.nextElementSibling;
      if (next) $("input",next).focus();
      else append();
    }
  };
  if (chooser) chooser.onchange = async () => {
    if (dirty && !confirm("Discard your edits to this sheet and switch worksheets?")) {
      chooser.value = entries.sheetName;
      return;
    }
    chooser.disabled = submit.disabled = true;
    try {
      const next = await readGuestList(file,chooser.value);
      if (sheet.open && chooser.isConnected) guestEditor(file,next);
    } catch (err) {
      if (!chooser.isConnected) return;
      chooser.value = entries.sheetName;
      chooser.disabled = false;
      refresh();
      problem(err.message);
    }
  };
  filter();
  refresh();
  if (!source.length && !importing) $("input",body).focus();
}
