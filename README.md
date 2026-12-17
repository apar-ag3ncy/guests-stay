# Mahima & Jay · Room planner

Open **index.html** directly in a browser. It works offline without installing anything.

- Use **Add guests** to paste one guest per line. Open **Edit guest list** to add rows or change names, mobile numbers and genders in one place. Editing a name keeps its room assignment. **Undo** reverses the entire save.
- **Import list** accepts .xlsx, .csv, .tsv and .txt. Use one guest per row with a Name column or separate First Name and Last Name columns. Mobile and Gender are optional. Choose one worksheet at a time, correct any entries, then select **Import**. Imports append new guests, including repeated names.
- Review and import keep the original row order, even when the sheet includes Gender or Sex. Empty and unrecognized gender values remain Unspecified. Use the control beside **Search guests** to sort or filter manually. **Order added** restores the file order. New imports return to this view automatically.
- Male guests have powder blue initials and room labels. Female guests have baby pink ones. Other and unspecified entries keep neutral colors.
- Open **…** in the top right. **Clear all rooms** unassigns everyone and keeps the guest list. **Delete all guests** removes the entire list and empties every room, including guests hidden by filters. Both actions keep room details and can be undone before closing or reloading.
- Drag a guest to a room, or click their name to choose a room. Use the × beside a room occupant to unassign them.
- On phones, drag the dotted grip or hold a guest’s name until the room grid appears. Slide to a room number and release. Hold near the top or bottom to scroll. Drag an assigned guest to another room or to **Unassign**. Drop on **Cancel** to leave everything unchanged.
- All 68 pink rooms accept unlimited guest assignments. A count of **2 / ∞** means two guests are assigned. Previously saved limits are ignored.
- Match each room to its filter by icon and color. Executive uses a blue bed, Premium King a gold crown, Cottages a green house, Deluxe a violet gem and Suites a rose key.
- The **ⓘ** button opens the room size, features and amenities from [Ramee Royal Resort & Spa, Udaipur](https://www.rameehotels.com/ramee-royal-resort-spa-balicha-udaipur-hotels). These are saved category details. The hotel’s advertised occupancy is shown for reference only.
- The hotel lists sizes by type. Rooms 201–208 and 301–307 show 450–516 sq ft. Suites 1111 and 2222 show 1,026–1,200 sq ft. Choose a type in the info panel when confirmed. Room 1127 starts with no published size and accepts a manual value. The Excel report includes these sizes and ranges.
- The plan is stored in this browser on this device. Reopen the same file at the same path in the same browser. Private sessions and clearing browser storage can remove saved changes.
- **Export** downloads an Excel workbook with all rooms and a separate Unassigned worksheet. It is a report. Importing a guest list adds names without restoring assignments.

## Development

Edit the files in `src/`, then run `npm ci` and `npm run build` to regenerate the standalone file. Run `npm test` with Node 20+ to check inventory, assignment, sorting and import rules. The optional `npm start` command serves the planner at http://127.0.0.1:4173 with its own browser storage.
