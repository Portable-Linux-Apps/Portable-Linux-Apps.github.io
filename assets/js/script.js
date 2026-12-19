// Pagination (apps/category pages): only the current page's slice of the
// matches is put in the DOM. Building DOM for every match (up to all ~11k
// apps) is what made search sluggish, not the text scan itself.
// PAGE_SIZE stays for the homepage, which still pages its results in
// cumulative "Show more" chunks using it as the chunk size.
var PAGE_SIZE = 100;
var DEFAULT_PER = 100;
var PER_OPTIONS = [25, 50, 100, 200];
var RANK_KEYS = ['rankExact', 'rankName', 'rankName', 'rankDesc'];

function parsePerParam(v) {
  var n = parseInt(v, 10);
  return PER_OPTIONS.indexOf(n) !== -1 ? n : DEFAULT_PER;
}

function parsePageParam(v) {
  var n = parseInt(v, 10);
  return (isNaN(n) || n < 1) ? 1 : n;
}

function totalPages(total, per) {
  return Math.max(1, Math.ceil(total / per));
}

function clampPage(p, total, per) {
  var t = totalPages(total, per);
  return p > t ? t : (p < 1 ? 1 : p);
}

// [start, end) indexes of `page` within `total` items. Assumes page is
// already clamped (see clampPage).
function pageRange(total, page, per) {
  var start = (page - 1) * per;
  return [start, Math.min(start + per, total)];
}

// Page numbers to show: all when few, otherwise first/last plus a window
// around the current page, with '…' for the gaps.
function pageWindow(pages, current) {
  var i, out = [];
  if (pages <= 7) {
    for (i = 1; i <= pages; i++) out.push(i);
    return out;
  }
  var wanted = {};
  wanted[1] = wanted[pages] = true;
  for (i = current - 1; i <= current + 1; i++) {
    if (i >= 1 && i <= pages) wanted[i] = true;
  }
  var nums = Object.keys(wanted).map(Number).sort(function(a, b) { return a - b; });
  for (i = 0; i < nums.length; i++) {
    if (i > 0 && nums[i] > nums[i - 1] + 1) out.push('…');
    out.push(nums[i]);
  }
  return out;
}

// Prev / numbered / Next navigation for one page of results. `position`
// is 'top' or 'bottom' (the same bar is rendered above and below the list).
function paginationHtml(page, pages, position) {
  if (pages <= 1) return '';
  var html = '<nav class="pagination-nav pagination-nav-' + position + '" aria-label="' + escapeHtml(tr('pagination')) + '">';
  html += '<span class="pagination-info">' + escapeHtml(tr('pageOf', page).replace('{1}', pages)) + '</span>';
  html += '<button type="button" class="pagination-btn" data-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>' + escapeHtml(tr('prevPage')) + '</button>';
  var win = pageWindow(pages, page);
  for (var i = 0; i < win.length; i++) {
    if (win[i] === '…') {
      html += '<span class="pagination-ellipsis" aria-hidden="true">…</span>';
    } else if (win[i] === page) {
      html += '<button type="button" class="pagination-btn is-current" data-page="' + win[i] + '" aria-current="page">' + win[i] + '</button>';
    } else {
      html += '<button type="button" class="pagination-btn" data-page="' + win[i] + '">' + win[i] + '</button>';
    }
  }
  html += '<button type="button" class="pagination-btn" data-page="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>' + escapeHtml(tr('nextPage')) + '</button>';
  html += '</nav>';
  return html;
}

function getUrlParam(name) {
  return new URLSearchParams(window.location.search).get(name) || '';
}

function updateFilterUrl(filters) {
  var url = new URL(window.location.href);
  Object.keys(filters).forEach(function(name) {
    if (filters[name]) {
      url.searchParams.set(name, filters[name]);
    } else {
      url.searchParams.delete(name);
    }
  });

  var currentUrl = window.location.pathname + window.location.search + window.location.hash;
  var nextUrl = url.pathname + url.search + url.hash;
  if (nextUrl !== currentUrl) {
    window.history.replaceState(window.history.state, '', nextUrl);
  }
}

function escapeHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function matchRank(cache, terms, k) {
  var name = cache[k].name;
  if (terms.length === 1 && name === terms[0]) return 0;
  var nameHit = terms.every(function(t) { return name.indexOf(t) !== -1; });
  if (!nameHit) return 3;
  return name.indexOf(terms[0]) === 0 ? 1 : 2;
}

// Build the markup for ONE app. Same HTML the list used before, now built
// only for the results actually shown (see renderResults).
function appHtml(app, lang_value, arch_value) {
  var html = '<div class="app-item">';
  html += '<img loading="lazy" src="/icons_48/' + encodeURIComponent(app.name) + '.webp" width="48" height="48" alt="icon for ' + escapeHtml(app.name) + '" onerror="this.onerror=null;this.src=\'/no-icon_48.webp\'" class="app-icon">';
  html += '<div class="app-body">';
  html += '<a href="/' + lang_value + '/app/' + encodeURIComponent(app.name) + '.html" class="app-name"><strong>' + escapeHtml((typeof app.dName === 'string' && app.dName.trim()) ? app.dName : app.name) + '</strong></a>';
  html += '<p class="app-desc">' + escapeHtml(app.description) + '</p>';
  html += '</div>';
  html += '<div class="app-links">';
  var suiteMatch = app.description && app.description.match(/This is part of "([^"]+)"/);
  var scriptName = suiteMatch ? suiteMatch[1] : app.name;
  html += '<div class="app-script-links">';
  html += '<a href="https://github.com/ivan-hc/AM/blob/main/programs/' + encodeURIComponent(arch_value) + '/' + encodeURIComponent(scriptName) + '" class="install-blob" data-script="' + encodeURIComponent(scriptName) + '">blob</a>';
  html += '<a href="https://raw.githubusercontent.com/ivan-hc/AM/main/programs/' + encodeURIComponent(arch_value) + '/' + encodeURIComponent(scriptName) + '" class="install-raw" data-script="' + encodeURIComponent(scriptName) + '">raw</a>';
  html += '</div>';
  html += '<a class="app-install-btn" href="pla-install://' + encodeURIComponent(app.name) + '" title="' + tr('installHint') + '">' + tr('install') + '</a>';
  html += '</div>';
  html += '</div>';
  return html;
}

document.addEventListener('DOMContentLoaded', function() {
  var el = document.getElementById('app-list');
  if (!el) return;
  var jsonUrl = el.getAttribute('data-json');
  if (!jsonUrl) return;

  fetch(jsonUrl)
    .then(function(r) { return r.json() })
    .then(function(data) {
      // Convert object {name: {...}, ...} to array [{name, ...}, ...]
      var dataArray = [];
      for (var key in data) {
        if (data.hasOwnProperty(key)) {
          dataArray.push({ name: key, description: data[key].description, archs: data[key].archs || [], dName: data[key].dName });
        }
      }

      var cache = [];
      for (var i = 0; i < dataArray.length; i++) {
        cache.push({
          name: dataArray[i].name.toLowerCase(),
          desc: dataArray[i].description ? dataArray[i].description.toLowerCase() : '',
          archs: dataArray[i].archs || []
        });
      }

      var input = document.getElementById('search-input');
      var arch = document.getElementById('arch-select');
      var langEl = document.getElementById('lang');
      var lang_value = langEl ? (langEl.innerHTML || 'en') : 'en';

      var perSelect = document.getElementById('per-select');

      // Ordered matches of the current filter and the page being shown.
      // Rebuilt by applyFilters(); page/perPage come from ?p=/?per= and are
      // kept in the URL by applyFilters()/goToPage().
      var matched = [];
      var terms = [];
      var page = parsePageParam(getUrlParam('p'));
      var perPage = parsePerParam(getUrlParam('per'));

      // Render only the current page's slice of the matches (rank headings
      // included), with Prev/Next + numbered pagination above and below.
      function renderResults() {
        var container = document.getElementById('app-list');
        if (!container) return;
        var pages = totalPages(matched.length, perPage);
        page = clampPage(page, matched.length, perPage);
        var range = pageRange(matched.length, page, perPage);
        var topNav = paginationHtml(page, pages, 'top');
        var bottomNav = paginationHtml(page, pages, 'bottom');
        var html = topNav + '<div class="app-list">';
        var lastLabel = null;
        for (var m = range[0]; m < range[1]; m++) {
          var entry = matched[m];
          if (terms.length) {
            var label = tr(RANK_KEYS[entry.rank]);
            if (label !== lastLabel) {
              html += '<div class="app-group-heading">' + escapeHtml(label) + '</div>';
              lastLabel = label;
            }
          }
          var arch_value = arch && arch.value ? arch.value : 'x86_64';
          html += appHtml(dataArray[entry.index], lang_value, arch_value);
        }
        html += '</div>' + bottomNav;
        container.innerHTML = html;
      }

      function goToPage(n) {
        page = clampPage(n, matched.length, perPage);
        updateFilterUrl({ p: page > 1 ? String(page) : '', per: perPage !== DEFAULT_PER ? String(perPage) : '' });
        renderResults();
        var container = document.getElementById('app-list');
        if (container) {
          container.scrollIntoView();
          var buttons = container.querySelectorAll('.pagination-nav-bottom .pagination-btn[data-page="' + page + '"]');
          if (buttons.length) buttons[0].focus({ preventScroll: true });
        }
      }

      document.getElementById('app-list').addEventListener('click', function(e) {
        var btn = e.target.closest ? e.target.closest('.pagination-btn') : null;
        if (!btn || btn.disabled) return;
        goToPage(parseInt(btn.getAttribute('data-page'), 10));
      });

      // Parse ?s=term and ?a=arch from URL and initialize search/arch
      var searchParam = getUrlParam('s');
      var archParam = getUrlParam('a');
      if (input && searchParam) {
        input.value = searchParam;
      }
      if (arch && archParam) {
        arch.value = archParam;
      }
      if (perSelect) {
        perSelect.value = String(perPage);
      }
      // Initial render (first page of the URL-filtered results).
      applyFilters();

      function updateArchLinks(selectedArch) {
        var a = selectedArch || 'x86_64';
        var blobs = document.querySelectorAll('.install-blob');
        var raws = document.querySelectorAll('.install-raw');
        for (var m = 0; m < blobs.length; m++) {
          blobs[m].href = 'https://github.com/ivan-hc/AM/blob/main/programs/' + encodeURIComponent(a) + '/' + blobs[m].getAttribute('data-script');
        }
        for (var n = 0; n < raws.length; n++) {
          raws[n].href = 'https://raw.githubusercontent.com/ivan-hc/AM/main/programs/' + encodeURIComponent(a) + '/' + raws[n].getAttribute('data-script');
        }
      }

      function applyFilters() {
        var searchTerm = input ? input.value.trim() : '';
        terms = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
        var selectedArch = arch ? arch.value : '';
        var container = document.getElementById('app-list');
        if (!container) return;
        matched = [];

        for (var k = 0; k < dataArray.length; k++) {
          var matchesSearch = !terms.length ||
            terms.every(function(t) {
              return cache[k].name.indexOf(t) !== -1 ||
                     cache[k].desc.indexOf(t) !== -1;
            });
          var matchesArch = !selectedArch ||
            cache[k].archs.some(function(a) { return a === selectedArch; });
          if (matchesSearch && matchesArch) matched.push({ index: k, rank: terms.length ? matchRank(cache, terms, k) : 0 });
        }

        if (terms.length) {
          matched.sort(function(a, b) {
            return a.rank !== b.rank ? a.rank - b.rank : cache[a.index].name.localeCompare(cache[b.index].name);
          });
        }

        page = clampPage(page, matched.length, perPage);
        updateFilterUrl({
          s: searchTerm, a: selectedArch,
          p: page > 1 ? String(page) : '',
          per: perPage !== DEFAULT_PER ? String(perPage) : ''
        });
        var countEl = document.getElementById('results-count');

        if (matched.length === 0) {
          if (countEl) countEl.textContent = '';
          container.innerHTML = '<div class="app-list" style="display:none"></div>';

          var emptyDiv = document.createElement('div');
          emptyDiv.className = 'search-empty-state';
          var rawTerm = input ? input.value.trim() : '';
          var message = rawTerm ? tr('noneMatching', escapeHtml(rawTerm)) : tr('noneFound');
          var subMessage = selectedArch ? tr('hintArch') : tr('hintTypos');
          emptyDiv.innerHTML =
            '<div class="search-empty-icon">' +
              '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
                '<circle cx="11" cy="11" r="8"></circle>' +
                '<line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
                '<line x1="8" y1="11" x2="14" y2="11"></line>' +
              '</svg>' +
            '</div>' +
            '<h3>' + message + '</h3>' +
            '<p class="search-empty-hint">' + subMessage + '</p>' +
            '<button type="button" class="search-empty-reset">' + tr('clear') + '</button>';

          emptyDiv.querySelector('.search-empty-reset').addEventListener('click', function() {
            if (input) input.value = '';
            if (arch) arch.value = '';
            page = 1;
            updateArchLinks('');
            applyFilters();
            if (input) input.focus();
          });

          container.appendChild(emptyDiv);
          return;
        }

        if (countEl) countEl.textContent = tr('results', matched.length);
        renderResults();
      }

      if (input) {
        var timer;
        input.addEventListener('input', function() {
          clearTimeout(timer);
          timer = setTimeout(function() {
            page = 1;
            requestAnimationFrame(applyFilters);
          }, 300);
        });
      }

      if (arch) {
        arch.addEventListener('change', function() {
          page = 1;
          updateArchLinks(arch.value);
          applyFilters();
        });
      }

      if (perSelect) {
        perSelect.addEventListener('change', function() {
          // Keep the first currently visible result visible on the new page size.
          var firstVisible = (page - 1) * perPage;
          perPage = parsePerParam(perSelect.value);
          page = Math.floor(firstVisible / perPage) + 1;
          applyFilters();
        });
      }
    })
    .catch(function(err) {
      document.getElementById('app-list').innerHTML = '<p>' + tr('loadFailed') + '</p>' + err;
    });
});

// Back-to-top button. Kept independent of the app list above so it also works
// on pages without #app-list (recent) or without its data-json (home).
document.addEventListener('DOMContentLoaded', function() {
  var btt = document.getElementById('back-to-top');
  if (!btt) return;
  var updateBtt = function() {
    btt.classList.toggle('btt-visible', window.scrollY > 300);
  };
  window.addEventListener('scroll', updateBtt);
  updateBtt();
});
