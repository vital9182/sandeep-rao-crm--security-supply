// On a phone a wide table cannot be read. Each cell is given its column's name, and print.css turns every row into a card.
const narrow = window.matchMedia("(max-width: 639px)");

function label() {
  if (!narrow.matches) return;
  for (const table of Array.from(document.querySelectorAll<HTMLTableElement>("main table"))) {
    const heads = Array.from(table.querySelectorAll<HTMLElement>("thead tr:last-child th"), (th) => (th.textContent ?? "").trim());
    if (!heads.length) continue;
    table.classList.add("stack");
    for (const row of Array.from(table.querySelectorAll<HTMLTableRowElement>("tbody tr, tfoot tr"))) {
      Array.from(row.cells).forEach((cell, i) => {
        const name = cell.colSpan > 1 ? "" : heads[i] ?? "";
        if (cell.dataset.label !== name) cell.dataset.label = name;
      });
    }
  }
}

export function startPhoneTables() {
  let waiting = 0;
  const soon = () => { if (!waiting) waiting = window.setTimeout(() => { waiting = 0; label(); }, 60); };
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, characterData: true });
  narrow.addEventListener("change", soon);
  soon();
}
