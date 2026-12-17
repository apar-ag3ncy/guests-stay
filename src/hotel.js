// Compact, offline descriptions from the resort's public category listings.
// Only show variant-specific features when the type is known or selected.
const inRoomBasics = "Air conditioning, TV, safe, tea and coffee";
const deskExtras = "Desk, chair, phone, mini fridge, hair dryer, toiletries, iron and daily housekeeping";
const suiteExtras = "Wardrobe, bottled water, Wi-Fi, laundry and 24-hour room service";
const hotelDetails = {
  executiveBalcony: {
    highlights:"A double bed and a private balcony.",
    amenities:`${inRoomBasics}, mini fridge, Wi-Fi and daily housekeeping.`
  },
  executiveBath: {
    highlights:"A private bathtub, separate shower and outdoor seating.",
    amenities:`${inRoomBasics}, Wi-Fi, kettle, minibar, hair dryer, slippers and a daily newspaper.`
  },
  king: {
    highlights:"A king bed, private balcony and space to work.",
    amenities:`${inRoomBasics} and Wi-Fi. ${deskExtras}.`
  },
  cottageBalcony: {
    highlights:"A king bed and a private balcony in a larger cottage.",
    amenities:`${inRoomBasics}, wardrobe, bottled water and room service. ${deskExtras}.`
  },
  cottagePool: {
    highlights:"A private plunge pool and garden, with a living area separate from the bedroom.",
    amenities:`${inRoomBasics}, Wi-Fi, kettle, minibar, laundry, slippers and a shower over the bath.`
  },
  deluxe: {
    highlights:"A king bed and a sitting area indoors. This room has no balcony.",
    amenities:"Wi-Fi, air conditioning, TV and mini fridge."
  },
  suiteJacuzzi: {
    highlights:"A king bed, private Jacuzzi and sitting area.",
    amenities:`${inRoomBasics}. ${deskExtras}. ${suiteExtras}.`
  },
  suitePool: {
    highlights:"A private indoor pool and a separate sitting area.",
    amenities:`${inRoomBasics}. ${deskExtras}. ${suiteExtras}.`
  },
  suiteGarden: {
    highlights:"A separate living and dining space, a balcony and a private garden.",
    amenities:`${inRoomBasics}, Wi-Fi, minibar, bathtub, shower, slippers and laundry.`
  }
};

function hotelOverview(r, selection) {
  const size = roomSize({roomDetails:{[r.id]:selection}}, r);
  const spec = roomTypes[size.variant];
  const info = hotelDetails[size.variant];
  const area = size.area;
  const squareMetres = area ? `<span>≈ ${formatFeet(Math.round(area * 0.092903))} m²</span>` : "";
  const comparison = area > 400 && info ? `<p class="area-note">${formatFeet(area - 400)} sq ft more than a 400 sq ft Deluxe Room.</p>` : "";
  const summary = `<div class="area-line"><strong>${size.label}</strong>${squareMetres}</div>
    <p class="location-line">${roomLocation(r)}</p>`;
  if (info) {
    return `${summary}
      <div class="room-highlights"><p>${info.highlights}</p>${comparison}</div>
      <details class="amenities"><summary>Amenities &amp; hotel occupancy</summary>
        <p>${info.amenities}</p>
        <p>Hotel listing · ${spec.hotelGuests}. The planner uses the wedding allocation below.</p>
      </details>`;
  }
  const choices = typesFor(r);
  if (choices.length) {
    return `${summary}<p class="hint">The hotel lists these options. The exact type for room ${r.id} is unconfirmed.</p>
      <div class="variant-list">${choices.map(key => {
        const option = roomTypes[key];
        return `<details class="amenities">
          <summary>${option.feature}<span>${formatFeet(option.area)} sq ft</span></summary>
          <p>${hotelDetails[key].highlights} ${hotelDetails[key].amenities}</p>
          <p>Hotel listing · ${option.hotelGuests}</p>
        </details>`;
      }).join("")}</div>`;
  }
  return `${summary}<p class="hint">The hotel doesn’t list the Deluxe Cottage separately. ${area ? "This size was entered in your planner." : "Enter its size below once confirmed."}</p>`;
}

function roomInfo(r) {
  const n = occupants(plan,r.id).length;
  const max = limit(plan,r.id);
  const canEdit = r.capacity === null;
  const choices = typesFor(r);
  const current = plan.roomDetails?.[r.id] ?? null;
  const capacity = max === Infinity ? "No limit" : `${max} maximum · ${max - n} left`;
  let controls = "";
  if (choices.length > 1) {
    controls = `<label class="field">Confirmed room type
      <select name="variant"><option value="">Unconfirmed</option>
        ${choices.map(key => `<option value="${key}" ${key === current ? "selected" : ""}>${roomTypes[key].feature} · ${formatFeet(roomTypes[key].area)} sq ft</option>`).join("")}
      </select></label>`;
  } else if (!choices.length) {
    controls = `<label class="field">Room size (sq ft)<input name="area" type="number" min="1" step="1" value="${current ?? ""}" placeholder="Unlisted"></label>`;
  }
  if (canEdit) {
    controls += `<label class="field">Guest limit<input type="number" name="cap" min="${Math.max(1,n)}" step="1" value="${max === Infinity ? "" : max}" placeholder="No limit"></label>`;
  }
  show(roomName(r), `<div id="hotelOverview">${hotelOverview(r,current)}</div>
    <div class="allocation">
      <div>${icon("UsersRound")}<strong>Wedding allocation</strong></div>
      <p>${n} assigned · ${capacity}</p>
      ${n < max ? `<button type="button" id="pickFromInfo" class="btn outline small">${icon("Plus")}Add guest</button>` : ""}
    </div>
    ${controls ? `<div class="room-settings">${controls}</div>` : ""}
    <a class="hotel-link" href="${hotelPage}" target="_blank" rel="noopener noreferrer">Ramee Royal Resort &amp; Spa, Udaipur ${icon("ArrowRight")}</a>`,
    controls ? "Save" : "", data => {
      change(next => {
        if (canEdit) setLimit(next, r.id, data.get("cap") ? Number(data.get("cap")) : null);
        if (choices.length > 1) setRoomDetail(next,r,data.get("variant") || null);
        if (!choices.length) setRoomDetail(next,r,data.get("area") ? Number(data.get("area")) : null);
      }, "Room details saved");
    });
  const variant = $("select[name=variant]",sheet);
  if (variant) variant.onchange = () => {
    $("#hotelOverview").innerHTML = hotelOverview(r,variant.value || null);
  };
  if (n < max) {
    const pick = $("#pickFromInfo");
    pick.onclick = () => chooseGuest(r);
    if (controls) {
      const form = $("#dialogForm");
      const initial = new URLSearchParams(new FormData(form)).toString();
      form.addEventListener("input", () => {
        pick.hidden = new URLSearchParams(new FormData(form)).toString() !== initial;
      });
    }
  }
}
