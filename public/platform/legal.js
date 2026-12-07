import { $, h, initPage, site, switchLanguage } from './core.js';

initPage();

const contact = $('[data-contact]');
if (contact && site.contact) {
  contact.innerHTML = String(h`Questions about your data? Write to <a class="fx-link" href="mailto:${site.contact}" translate="no">${site.contact}</a>.`);
}

// The Arabic pages link to the English text, which is the one that counts.
$('[data-lang-link]')?.addEventListener('click', (e) => {
  e.preventDefault();
  switchLanguage(e.currentTarget.dataset.langLink);
});
