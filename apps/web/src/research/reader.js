// Runs inside the page of an archive's site, as text: which page of the register
// is shown, or going to another one. Nothing in common between these viewers but
// a number next to "/ 45", in a field or written.
(function (want) {
  const seen = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };
  const documents = [document];
  for (let i = 0; i < documents.length && i < 12; i++) {
    for (const f of documents[i].querySelectorAll('iframe, frame')) {
      try {
        if (f.contentDocument && seen(f)) documents.push(f.contentDocument);
      } catch (e) {
        // Another site's frame: not ours to read.
      }
    }
  }
  // Not "de 10": a button often says "Reculer de 10 images".
  const outOf = (text) => Number((text.match(/\/\s*(\d{1,4})(?!\d)/) || text.match(/\b(?:sur|of)\s+(\d{1,4})(?!\d)/i) || [])[1]);
  let found = null;
  for (const doc of documents.reverse()) {
    for (const input of doc.querySelectorAll('input, select')) {
      if (!/^(text|number|tel|search|select-one)$/.test(input.type) || !seen(input)) continue;
      const page = Number(input.type === 'select-one' ? (input.selectedOptions[0] || {}).textContent : input.value);
      if (!Number.isInteger(page) || page < 1) continue;
      let near = input;
      for (let up = 0; up < 3 && near.parentElement && !found; up++) {
        near = near.parentElement;
        const total = outOf(near.textContent.replace(/\s+/g, ' ')) || Number(input.max);
        if (total >= page && near.textContent.length < 400) found = { page, pages: total, input };
      }
      if (found) break;
    }
    if (found) break;
    // Written out: "Vue 12 / 45", "12 sur 45", "Image 3/120".
    const walk = doc.createTreeWalker(doc.body || doc, NodeFilter.SHOW_ELEMENT);
    for (let el = walk.nextNode(), n = 0; el && n < 20000; el = walk.nextNode(), n++) {
      if (el.childElementCount > 4) continue;
      const text = el.textContent;
      if (text.length > 40) continue;
      const m = text.replace(/\s+/g, ' ').trim().match(/^(?:(?:vue|page|image|folio|media|média)s?\s*:?\s*)?(\d{1,4})\s*(?:\/|sur|of)\s*(\d{1,4})$/i);
      if (m && Number(m[1]) >= 1 && Number(m[1]) <= Number(m[2]) && seen(el)) {
        found = { page: Number(m[1]), pages: Number(m[2]), input: null };
        break;
      }
    }
    if (found) break;
  }
  if (!found) return null;
  // The field is only made ready: the app then types in it as a hand would, which every site understands.
  if (want && found.input && want !== found.page && want <= found.pages) {
    const { input } = found;
    if (input.type === 'select-one') {
      input.selectedIndex = [...input.options].findIndex((o) => Number(o.textContent) === want);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      input.focus();
      input.select();
      return { type: String(want) };
    }
  }
  // Its name, when it is written over the page and the window's title says less.
  let title = '';
  for (const el of document.querySelectorAll('h1, h2, h3, [class*="titre"], [class*="title"], [class*="Title"]')) {
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    if (text.length < 6 || text.length > 160 || !/\b1[5-9]\d\d\b|\ban [ivx]+\b/i.test(text) || !seen(el)) continue;
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (r.top < innerHeight / 3 && top && (el.contains(top) || top.contains(el)) && text.length > title.length) title = text;
  }
  return { page: found.page, pages: found.pages, turns: Boolean(found.input), title };
});
