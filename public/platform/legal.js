import { $, h, initPage, site } from './core.js';

initPage();

const contact = $('[data-contact]');
if (contact && site.contact) {
  contact.innerHTML = String(h`Questions about your data? Write to <a class="fx-link" href="mailto:${site.contact}">${site.contact}</a>.`);
}
