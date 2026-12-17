const test = require("node:test");
const assert = require("node:assert/strict");
const {readGuestList, guestListFromSheets} = require("../src/workbook.js");

const load = (text, ext = "csv") => readGuestList(new File([text], "Guests."+ext));
const guest = (name, gender = "", phone = "") => ({name,gender,phone});
const sheet = (name, rows) => ({name, rows: () => rows});

test("column order, titles and serial numbers do not displace names or gender", async () => {
  const list = await load([
    "\uFEFFWedding list", "", "Guests", "Sr. No.,Gender (M/F),Mobile No.,Last Name,First Name,Middle Name",
    "1, f ,0123456789,Shah,Devika,Sunil", "2,Male,+91 9999,Mehta,Jay,", "3,NB,,Shah,Anu,"
  ].join("\r\n"));
  assert.deepEqual(list,[
    guest("Devika Sunil Shah","Female","0123456789"),guest("Jay Mehta","Male","+91 9999"),guest("Anu Shah","Non-binary")
  ]);
  assert.equal(list.hasGender,true);
  assert.deepEqual(list.warnings,[]);
});

test("sex and common gender variants match complete values, including Non-binary and Other", async () => {
  const list = await load("Sex\tGuest's Name\nM\tOne\nF\tTwo\nFEMALE\tThree\nMale (M)\tFour\nNon-Binary\tFive\nOther\tSix\nnb\tSeven", "tsv");
  assert.deepEqual(list.map(g=>g.gender),["Male","Female","Female","Male","Non-binary","Other","Non-binary"]);
  assert.deepEqual(list.warnings,[]);
});

test("blanks and unknown labels stay unspecified without guessing from names", async () => {
  const list = await load("Guest Name;Gender options\nMrs Example;\nMr Example;Unspecified\nA;unknown\nB;M/F\nC;invalid\n;Female");
  assert.deepEqual(list,["Mrs Example","Mr Example","A","B","C"].map(name=>guest(name)));
  assert.equal(list.warnings.length,2);
  assert.equal(list[3].rawGender,"M/F");
  assert.equal(list[4].rawGender,"invalid");
  assert.ok(!JSON.stringify(list).includes("rawGender"));
  assert.match(list.warnings[0],/Skipped 1 row/);
  assert.match(list.warnings[1],/2 unrecognized/);
});

test("plain text, quoted CSV and repeated names survive import", async () => {
  const list = await load('Full Name,M/F,Contact Number\r\n"Test, ""Two""",F,001\n"Test, ""Two""",M,002');
  assert.deepEqual(list,[guest('Test, "Two"', "Female","001"),guest('Test, "Two"', "Male","002")]);
  const names = await load("अमित शाह\nMaría, Ana\n\nMr Singh","txt");
  assert.deepEqual(names,[guest("अमित शाह"),guest("María, Ana"),guest("Mr Singh")]);
  assert.equal(names.hasGender,false);
});

test("explicit headerless codes are detected and flagged for review", async () => {
  const list = await load("1,A, F\n2,B,M\n3,C,");
  assert.deepEqual(list,[guest("A","Female"),guest("B","Male"),guest("C")]);
  assert.match(list.warnings[0],/No headers/);
  assert.deepEqual(await load("M,John\nF,Jane"),[guest("John","Male"),guest("Jane","Female")]);
});

test("explanatory column labels and repeated headers do not add guests", async () => {
  const heading = '"Gender (Male, Female, Non-binary, Other)",Guest Name [required]';
  const rows = await load(["Guest List",heading,"Male,Test One",heading,"NB,Test Two"].join("\n"));
  assert.deepEqual(rows,[guest("Test One","Male"),guest("Test Two","Non-binary")]);
  assert.deepEqual(await load("Guests\nName\nTest\nName\nAnother"),[guest("Test"),guest("Another")]);
});

test("one sheet at a time, preserving sparse spreadsheet columns", () => {
  const sheets = [
    sheet("Welcome",[["Welcome to the event"]]),
    sheet("Empty",[]),
    sheet("Guests & family",[[,"Gender",,,"Full Name"],[,"F",,,"A"],[,,,,"B"]]),
    sheet("Friends",[["Guest","Gender"],["C","M"]])
  ];
  const list = guestListFromSheets(sheets);
  assert.equal(list.sheetName,"Guests & family");
  assert.deepEqual(list.sheetNames,sheets.map(s=>s.name));
  assert.deepEqual(list,[guest("A","Female"),guest("B")]);
  assert.deepEqual(guestListFromSheets(sheets,"Friends"),[guest("C","Male")]);
  assert.deepEqual(guestListFromSheets(sheets,"Empty"),[]);
  assert.throws(() => guestListFromSheets(sheets,"Missing"),/worksheet/);
});

test("room reports and malformed input do not generate fake guests", async () => {
  await assert.rejects(load("Room,Guest names,Capacity\n101,Test,2"),/room report/);
  await assert.rejects(load('Name,Gender\n"Broken,M'),/quotation/);
  await assert.rejects(load("Wrong format","xls"),/xlsx/);
  const report = [sheet("Rooms",[["Room","Guest names","Capacity"],["101","A","2"]]),sheet("Unassigned",[["Name"],["B"]])];
  assert.throws(() => guestListFromSheets(report),/room report/);
});
