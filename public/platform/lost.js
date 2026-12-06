import { $, initPage, page } from './core.js';

initPage();

// The same page also explains server errors; the server passes the message along.
if (page && page.error) {
  $('[data-message]').textContent = 'Something went wrong on our side.';
  $('.fx-lost__code').textContent = '500';
}
