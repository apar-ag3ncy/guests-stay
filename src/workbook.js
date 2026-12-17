// Minimal OOXML reader and writer. Everything stays local. The import reads
// plain cell values from one worksheet, never formulas or external data.
function delimitedRows(text, delimiter) {
  if (!delimiter) return text.split(/\r\n?|\n/).map(line => [line]);
  const rows = [];
  let row = [], value = "", quoted = false;
  for (let i=0; i<text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i+1] === '"') { value += '"'; i++; }
      else if (quoted || !value) quoted = !quoted;
      else value += c;
    } else if (c === delimiter && !quoted) {
      row.push(value);
      value = "";
    } else if ((c === "\r" || c === "\n") && !quoted) {
      rows.push([...row,value]);
      if (c === "\r" && text[i+1] === "\n") i++;
      row = [];
      value = "";
    } else value += c;
  }
  if (quoted) throw new Error("Check the quotation marks in the guest list.");
  if (row.length || value) rows.push([...row,value]);
  return rows;
}

function xlsxSheets(bytes) {
  const message = "Unable to read this workbook. Save the guest list as .xlsx or CSV and try again.";
  let total = 0;
  const files = fflate.unzipSync(bytes, {filter(entry) {
    if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(entry.name)) return false;
    total += entry.originalSize;
    if (total > 30 * 1024 * 1024) throw new Error(message);
    return true;
  }});
  function xml(path) {
    if (!files[path]) throw new Error(message);
    const raw = fflate.strFromU8(files[path]);
    if (/<!DOCTYPE/i.test(raw)) throw new Error(message);
    const doc = new DOMParser().parseFromString(raw,"application/xml");
    if (doc.querySelector("parsererror")) throw new Error(message);
    return doc;
  }
  const tags = (node,tag) => Array.from(node.getElementsByTagNameNS("*",tag));
  const richText = node => tags(node, "t").map(text => text.textContent).join("");
  const links = tags(xml("xl/_rels/workbook.xml.rels"),"Relationship");
  const strings = files["xl/sharedStrings.xml"] ? tags(xml("xl/sharedStrings.xml"),"si").map(richText) : [];
  function readRow(line) {
    const cells = [];
    for (const c of tags(line,"c")) {
      const letters = (c.getAttribute("r") || "").match(/^[A-Z]+/)?.[0];
      const i = letters ? [...letters].reduce((n,l) => n*26+l.charCodeAt(0)-64,0)-1 : cells.length;
      if (i > 127) continue;
      const type = c.getAttribute("t");
      const value = tags(c,"v")[0]?.textContent || "";
      cells[i] = type === "s" && value ? strings[Number(value)] : type === "inlineStr" ? richText(c) : value;
    }
    return cells;
  }
  const sheets = [];
  for (const sheet of tags(xml("xl/workbook.xml"),"sheet")) {
    if (["hidden","veryHidden"].includes(sheet.getAttribute("state"))) continue;
    const id = [...sheet.attributes].find(attr => attr.localName === "id")?.value;
    const link = links.find(rel => rel.getAttribute("Id") === id);
    if (!link || link.getAttribute("TargetMode") === "External") continue;
    const target = link.getAttribute("Target");
    const path = target.startsWith("/") ? target.slice(1) : "xl/"+target;
    if (!files[path]) continue;
    sheets.push({name:sheet.getAttribute("name"), rows:() => tags(xml(path),"row").map(readRow)});
  }
  if (!sheets.length) throw new Error(message);
  return sheets;
}

// Match complete labels so "female" never matches "male", and names or
// titles are never used to infer someone's gender.
const guestCell = value => String(value ?? "").replace(/[\r\n\t]+/g," ").trim();
const guestLabel = text => guestCell(text).normalize("NFKC").toLowerCase().replace(/[\s'’./\\,|:;_()+*\[\]–—-]/g,"");
function genderCode(text) {
  const label = guestLabel(text);
  if (["female","f","femalef","ffemale","woman","women","girl","♀"].includes(label)) return "Female";
  if (["male","m","malem","mmale","man","men","boy","♂"].includes(label)) return "Male";
  if (["nonbinary","nb","enby","nonbinarynb","nbnonbinary"].includes(label)) return "Non-binary";
  if (["other","others","o"].includes(label)) return "Other";
  if (["","unspecified","unknown","na","notavailable","notspecified","none","prefernottosay","undisclosed"].includes(label)) return "";
  return null;
}

function guestHeader(row) {
  // Explanations like "(Male / Female / Other)" can follow a field label.
  const keys = Array.from(row,cell => guestLabel(guestCell(cell).replace(/\([^)]*\)|\[[^\]]*\]/g,"")));
  const find = pattern => keys.findIndex(key => pattern.test(key));
  if (find(/^room(number|no)?$/) >= 0 && keys.includes("capacity")) return {report:true};
  const name = find(/^(?:guests?)?(?:fullname|name|names|nameandsurname|namewithsurname)$|^(?:guest|guests|guestlist|weddingguestlist|nameof(?:the)?guest|personname|attendeename)$/);
  const first = find(/^(?:guest)?(?:firstname|givenname|forename)$/);
  const middle = find(/^(?:guest)?middlename$/);
  const last = find(/^(?:guest)?(?:lastname|familyname|surname)$/);
  const gender = find(/^(?:guests?)?(?:(?:gender|sex)(?:options?|optional|sex|gender|mf|mfo|malefemale|malefemaleother)?|mf|fm|mfo|fmo|malefemale|femalemale)$/);
  const phone = find(/^(?:guest)?(?:mobilephone|mobile|mob|phone|contact|cellphone|cell|whatsapp|telephone)(?:no|number)?(?:optional)?$/);
  if (name < 0 && first < 0) return null;
  const parts = name >= 0 && keys[name].includes("full") ? [name] : [first >= 0 ? first : name,middle,last].filter(i => i >= 0);
  return {parts,gender,phone};
}

function inspectGuestRows(raw) {
  const rows = raw.filter(row => row.some(cell => guestCell(cell)));
  let fallback = null;
  for (let i = 0; i < Math.min(rows.length,20); i++) {
    const columns = guestHeader(rows[i]);
    if (!columns) continue;
    const candidate = {rows:rows.slice(i+1),columns,header:rows[i]};
    if (columns.report || columns.gender >= 0 || columns.phone >= 0 || columns.parts.length > 1) return candidate;
    // An introductory "Guests" title may precede the actual column headers.
    if (!fallback || /^(guests|guestlist|weddingguestlist)$/.test(guestLabel(fallback.header[fallback.columns.parts[0]]))) fallback = candidate;
  }
  return fallback || {rows,columns:null};
}

function guestListFromSheets(sheets, requested) {
  const sheetNames = sheets.map(sheet => sheet.name).filter(Boolean);
  let selected, report;
  for (const sheet of sheets) {
    if (requested && sheet.name !== requested) continue;
    const data = inspectGuestRows(sheet.rows());
    const candidate = {...data,sheetName:sheet.name};
    if (!requested && data.columns?.report) { report = candidate; continue; }
    if (!requested && report && sheet.name === "Unassigned") continue;
    if (requested || (data.columns && data.rows.length)) { selected = candidate; break; }
    if (!selected || !selected.rows.length) selected = candidate;
  }
  selected ??= report;
  if (!selected) throw new Error("Choose a worksheet from this file.");
  const {rows,columns,sheetName,header} = selected;
  if (columns?.report) throw new Error("This is a room report. Choose a guest list with one person per row.");
  const warnings = [];
  let {parts,phone,gender} = columns || {parts:[0],phone:-1,gender:-1};
  if (!columns && rows.length) {
    // For name-only lists, allow a leading sequence number. A bare gender
    // column is used only when all its nonblank entries are explicit codes.
    const start = rows.every(row => /^\d+\.?$/.test(guestCell(row[0])) && guestCell(row[1])) ? 1 : 0;
    parts = [start];
    for (const i of [start+1, start+2, start]) {
      if (i === start && !rows.every(row => guestCell(row[start+1]))) continue;
      const values = rows.map(row => guestCell(row[i])).filter(Boolean);
      if (values.some(genderCode) && values.every(value => genderCode(value) !== null)) {
        gender = i;
        if (i === start) parts = [start+1];
        break;
      }
    }
    if (gender >= 0) warnings.push("No headers found. Check the detected name and gender columns.");
  }
  let skipped = 0, unknown = 0;
  const guests = [];
  for (const row of rows) {
    if (header && header.every((value,i) => guestCell(row[i]) === guestCell(value))) continue;
    const name = parts.map(i => guestCell(row[i])).filter(Boolean).join(" ");
    if (!name) { skipped++; continue; }
    const code = genderCode(row[gender]);
    const guest = {name,phone:guestCell(row[phone]),gender:code || ""};
    if (code === null) {
      unknown++;
      Object.defineProperty(guest,"rawGender",{value:guestCell(row[gender])});
    }
    guests.push(guest);
  }
  if (skipped) warnings.push(skipped === 1 ? "Skipped 1 row without a name." : "Skipped "+skipped+" rows without names.");
  if (unknown) warnings.push(unknown === 1 ? "1 unrecognized gender was left unspecified." : unknown+" unrecognized genders were left unspecified.");
  // Keep metadata out of saved guest records and array comparisons.
  Object.defineProperties(guests,{
    warnings:{value:warnings},sheetNames:{value:sheetNames},sheetName:{value:sheetName},hasGender:{value:gender >= 0}
  });
  return guests;
}

async function readGuestList(file, sheetName = "") {
  if (file.size > 10*1024*1024) throw new Error("Please use a guest list under 10 MB.");
  const ext = file.name.toLowerCase().split(".").pop();
  let sheets;
  if (ext === "xlsx") {
    try { sheets = xlsxSheets(new Uint8Array(await file.arrayBuffer())); }
    catch { throw new Error("Could not read this Excel file. Save it as .xlsx or CSV and try again."); }
  } else if (["txt","csv","tsv"].includes(ext)) {
    const text = (await file.text()).replace(/^\uFEFF/,"");
    const lead = text.split(/\r\n?|\n/,20);
    const delimiter = ext === "tsv" || lead.some(line => line.includes("\t")) ? "\t" : ext === "txt" ? null : lead.some(line => line.includes(";") && !line.includes(",")) ? ";" : ",";
    sheets = [{name:"", rows:() => delimitedRows(text,delimiter)}];
  } else throw new Error("Choose an .xlsx, CSV, TSV or text file.");
  return guestListFromSheets(sheets,sheetName);
}
if (typeof module !== "undefined") module.exports = {readGuestList,guestListFromSheets};

function buildWorkbook(plan) {
  const roomRows = [["Room","Category","Floor","Features","Guest names","Headcount","Capacity","Places left","Room area"]];
  for (const r of inventory) {
    const guests = occupants(plan,r.id);
    const cap = limit(plan,r.id);
    const size = roomSize(plan,r);
    roomRows.push([Number(r.id), r.category, r.floor, [size.feature,r.connected ? "Interconnected" : ""].filter(Boolean).join(", "),
      guests.map(g => g.name).join("\n"), guests.length, cap === Infinity ? "No limit" : cap, cap === Infinity ? "No limit" : cap-guests.length, size.label]);
  }
  const unassigned = [["Name","Mobile","Gender"], ...plan.guests.filter(g => !g.room).map(g => [g.name,g.phone,g.gender])];
  const sheets = [
    { title:"Rooms", rows:roomRows, widths:[11,24,18,26,42,16,14,16,24] },
    { title:"Unassigned", rows:unassigned, widths:[42,24,18] }
  ];
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
  const docs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  const files = {};
  const put = (path, xml) => { files[path] = fflate.strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+xml); };
  const rel = (id,type,target) => `<Relationship Id="rId${id}" Type="${docs}/${type}" Target="${target}"/>`;
  put("[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="${mime}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${mime}styles+xml"/>
    ${sheets.map((_,i) => `<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${mime}worksheet+xml"/>`).join("")}</Types>`);
  put("_rels/.rels", `<Relationships xmlns="${pkg}">${rel(1,"officeDocument","xl/workbook.xml")}</Relationships>`);
  put("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${pkg}">${sheets.map((_,i) => rel(i+1,"worksheet","worksheets/sheet"+(i+1)+".xml")).join("")}${rel(3,"styles","styles.xml")}</Relationships>`);
  put("xl/workbook.xml", `<workbook xmlns="${ns}" xmlns:r="${docs}"><sheets>${sheets.map((s,i) => `<sheet name="${s.title}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets></workbook>`);
  const format = (font,fill) => `<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`;
  put("xl/styles.xml", `<styleSheet xmlns="${ns}">
    <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
    <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF191919"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF4F4F5"/></patternFill></fill></fills>
    <borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="3">${format(0,0)}${format(1,2)}${format(0,3)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  sheets.forEach(({rows,widths},i) => {
    const letter = n => String.fromCharCode(n+65);
    const cells = rows.map((row,y) => {
      const lines = Math.max(...row.map(value => String(value).split("\n").length));
      const height = y ? Math.min(409,Math.max(24,lines*16+7)) : 30;
      return `<row r="${y+1}" ht="${height}" customHeight="1">${row.map((v,x) => {
        const attr = `r="${letter(x)}${y+1}" s="${!y ? 1 : y%2 ? 0 : 2}"`;
        if (typeof v === "number") return `<c ${attr}><v>${v}</v></c>`;
        const safe = esc(v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,""));
        return `<c ${attr} t="inlineStr"><is><t xml:space="preserve">${safe}</t></is></c>`;
      }).join("")}</row>`;
    }).join("");
    put("xl/worksheets/sheet"+(i+1)+".xml", `<worksheet xmlns="${ns}">
      <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols>${widths.map((w,j) => `<col min="${j+1}" max="${j+1}" width="${w}" customWidth="1"/>`).join("")}</cols>
      <sheetData>${cells}</sheetData><autoFilter ref="A1:${letter(widths.length-1)}${rows.length}"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`);
  });
  return new Blob([fflate.zipSync(files)], {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
