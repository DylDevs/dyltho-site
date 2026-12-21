/* js/docs.js - YOUR DOCUMENTS. This list builds the Portfolio page.

   To add a document:
     1. Put the file in the docs/ folder (PDF, Word, slides, whatever).
     2. Copy one block below, paste it in the list, and change the words.
        file:  'docs/my-file.pdf'      (leave it as '' and the card shows as a placeholder)
        type:  'pdf', 'word', 'slides', 'sheet', 'link' ... any short word, it shows as the little badge
        tags:  words for the filter buttons; a document can have several
     3. Delete the sample blocks when you've replaced them. */
const DOCS = [
  {
    title: 'My CVs',
    type: 'pdf',
    file: '',
    tags: ['CV'],
    blurb: 'Drop cv.pdf in the docs folder, then set file to docs/cv.pdf.',
    date: 'Dec 2026',
    sample: true
  },
  {
    title: 'Dissertation',
    type: 'Docx',
    file: '',
    tags: ['Writing'],
    blurb: 'My dissertation was on making an adaptive tutorial in video games, aimed to help peope who were struggling whilst at the same time, not making it boring for experienced players.',
    date: '2026',
    sample: true
  },
  {
    title: 'Example: policy brief',
    type: 'Docx',
    file: '',
    tags: ['Writing', 'Policy'],
    blurb: 'I promise Im working on it.',
    date: 'Nov 2026',
    sample: true
  },
  {
    title: 'Example: game design document',
    type: 'pdf',
    file: '',
    tags: ['Games'],
    blurb: 'I have one im just looking for it.',
    date: '2026',
    sample: true
  }
];

(() => {
  const list = document.getElementById('docs'), bar = document.getElementById('filters');
  if (!list || !bar) return;
  const tags = ['All', ...new Set(DOCS.flatMap((d) => d.tags || []))];
  let cur = 'All';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const draw = () => {
    bar.innerHTML = tags.map((t) => `<button class="${t === cur ? 'on' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('');
    list.innerHTML = DOCS.filter((d) => cur === 'All' || (d.tags || []).includes(cur)).map((d) => {
      const inner = `<span class="kind">${esc((d.type || 'doc').toUpperCase())}</span><h3>${esc(d.title)}</h3><p>${esc(d.blurb)}</p><div class="meta">${esc(d.date)}${d.sample ? ' &middot; sample, replace me' : ''}</div>`;
      return d.file ? `<a class="doc" href="${esc(d.file)}" target="_blank" rel="noopener">${inner}</a>` : `<div class="doc sample">${inner}</div>`;
    }).join('');
  };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { cur = b.dataset.tag; draw(); }
  });
  draw();
})();
