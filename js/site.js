/* js/site.js - the menu lives here, once, for every page.
   To add a page: add one block to PAGES, then give that page <body data-page="the-key"> and <nav class="mini-nav" id="nav"></nav>.
   "children" are the links in the hover dropdown (they point at sections inside a page, e.g. projects.html#esports). */
const PAGES = [
  { key: 'home', label: 'Home', href: 'index.html', children: [
    { label: 'About me', href: 'index.html#about' },
    { label: 'Contact', href: 'index.html#contact' }
  ] },
  { key: 'portfolio', label: 'Portfolio', href: 'portfolio.html' },
  { key: 'projects', label: 'Projects', href: 'projects.html', children: [
    { label: 'Esports team', href: 'projects.html#esports' },
    { label: 'Game development', href: 'projects.html#games' }
  ] },
  { key: 'hobbies', label: 'Hobbies', href: 'hobbies.html', children: [
    { label: 'Counter-Strike', href: 'hobbies.html#cs' },
    { label: 'Travelling', href: 'hobbies.html#travel' }
  ] }
];

(() => {
  const nav = document.getElementById('nav');
  if (!nav) return;
  const here = document.body.dataset.page || 'home';
  nav.innerHTML = PAGES.map((p) => {
    const drop = p.children ? `<div class="drop">${p.children.map((c) => `<a href="${c.href}">${c.label}</a>`).join('')}</div>` : '';
    const cls = p.key === here ? ' class="here" aria-current="page"' : '';
    return `<div class="item"><a href="${p.href}"${cls}>${p.label}${p.children ? ' &#9662;' : ''}</a>${drop}</div>`;
  }).join('');
})();
