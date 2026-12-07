/**
 * Extension bridge: handles all chrome/browser extension API interactions
 * directly on the DOM, independent of React hydration.
 * This ensures buttons work even if React fails to hydrate.
 */
(function () {
  'use strict';

  var browserAPI =
    (typeof browser !== 'undefined' && browser) ||
    (typeof chrome !== 'undefined' && chrome) ||
    null;

  if (!browserAPI || !browserAPI.runtime) return;

  // --- Theme ---
  function getStoredTheme(cb) {
    browserAPI.storage.local.get('theme_preference', function (result) {
      cb(result && result.theme_preference ? result.theme_preference : null);
    });
  }

  function applyTheme(theme) {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }

  function toggleTheme() {
    var isDark = document.documentElement.classList.contains('dark');
    var newTheme = isDark ? 'light' : 'dark';
    applyTheme(newTheme);
    browserAPI.storage.local.set({ theme_preference: newTheme });
  }

  // Apply theme on load
  getStoredTheme(function (saved) {
    if (saved) {
      applyTheme(saved);
    } else {
      var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      applyTheme(prefersDark ? 'dark' : 'light');
    }
  });

  // --- Open settings (popup only) ---
  function openOptionsPage() {
    browserAPI.runtime.openOptionsPage();
    window.close();
  }

  // --- Search via background ---
  var searchDebounce = null;

  function performSearch(query) {
    return new Promise(function (resolve) {
      browserAPI.runtime.sendMessage(
        { type: 'POPUP_SEARCH', query: query.trim() },
        function (response) {
          resolve(response && response.suggestions ? response.suggestions : []);
        }
      );
    });
  }

  var HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

  // Safe for both text content and quoted attribute values.
  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return HTML_ESCAPES[c];
    });
  }

  function extractSearchTerms(query) {
    return query
      .toLowerCase()
      .split(' ')
      .filter(function (p) {
        return !p.startsWith('org:') && !p.startsWith('lang:') && p !== '';
      });
  }

  function highlightMatch(text, terms) {
    if (terms.length === 0) return escapeHtml(text);
    var escaped = escapeHtml(text);
    var pattern = terms
      .map(function (t) {
        return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('|');
    var regex = new RegExp('(' + pattern + ')', 'gi');
    return escaped.replace(
      regex,
      '<mark class="bg-yellow-200/60 dark:bg-yellow-500/30 rounded">$1</mark>'
    );
  }

  function renderResults(container, suggestions, query) {
    if (!container) return;
    if (suggestions.length === 0) {
      if (query.trim()) {
        container.innerHTML =
          '<div class="px-3 py-6 text-center text-xs text-gray-500 dark:text-gray-400">No repositories found.</div>';
      } else {
        container.innerHTML = '';
      }
      return;
    }

    var terms = extractSearchTerms(query);
    container.innerHTML = suggestions
      .map(function (s, i) {
        var parts = s.description.split(' ● ');
        var lang = '';
        var org = '';
        var name = '';

        if (parts.length === 2) {
          var prefix = parts[0];
          name = parts[1];
          var spaceIdx = prefix.indexOf(' ');
          if (spaceIdx !== -1) {
            lang = prefix.substring(0, spaceIdx);
            org = prefix.substring(spaceIdx + 1);
          }
        } else {
          name = s.description;
        }

        return (
          '<a href="' +
          escapeHtml(s.content) +
          '" ' +
          'data-url="' +
          escapeHtml(s.content) +
          '" ' +
          'data-index="' +
          i +
          '" ' +
          'class="result-item flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer no-underline transition-colors ' +
          'hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-800 dark:text-gray-200" ' +
          'title="' +
          escapeHtml(s.content) +
          '">' +
          '<span class="shrink-0 w-4 text-center">' +
          escapeHtml(lang) +
          '</span>' +
          '<span class="truncate font-medium min-w-0">' +
          highlightMatch(name, terms) +
          '</span>' +
          '<span class="ml-auto shrink-0 text-gray-500 dark:text-gray-400 text-[11px]">' +
          highlightMatch(org, terms) +
          '</span>' +
          '</a>'
        );
      })
      .join('');

    // Click handlers
    container.querySelectorAll('.result-item').forEach(function (item) {
      item.addEventListener('click', function (e) {
        e.preventDefault();
        var url = item.dataset.url;
        if (url) {
          browserAPI.runtime.sendMessage({ type: 'POPUP_SELECT', url: url });
          browserAPI.tabs.update({ url: url });
          window.close();
        }
      });
      item.addEventListener('auxclick', function (e) {
        if (e.button === 1) {
          e.preventDefault();
          var url = item.dataset.url;
          if (url) {
            browserAPI.runtime.sendMessage({ type: 'POPUP_SELECT', url: url });
            browserAPI.tabs.create({ url: url, active: false });
          }
        }
      });
    });
  }

  // --- Filter sync ---
  function parseQueryFilters(query) {
    var parts = query.split(' ');
    var org = '';
    var lang = '';
    var rest = [];
    parts.forEach(function (part) {
      if (part.toLowerCase().startsWith('org:')) org = part.substring(4);
      else if (part.toLowerCase().startsWith('lang:')) lang = part.substring(5);
      else rest.push(part);
    });
    return { org: org, lang: lang, repoName: rest.join(' ') };
  }

  function buildQuery(org, lang, repoName) {
    var parts = [];
    if (org) parts.push('org:' + org);
    if (lang) parts.push('lang:' + lang);
    if (repoName) parts.push(repoName);
    return parts.join(' ');
  }

  // --- DOM ready ---
  document.addEventListener('DOMContentLoaded', function () {
    // Open settings button
    var settingsBtn = document.querySelector('[title="Open settings"]');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', openOptionsPage);
    }

    // Theme toggle button
    var themeBtn = document.querySelector('[title="Toggle theme"]');
    if (themeBtn) {
      themeBtn.addEventListener('click', toggleTheme);
    }

    // Search input
    var searchInput = document.querySelector('input[type="text"]');
    var resultsContainer = document.querySelector('[data-results]');
    var repoCountEl = document.querySelector('[data-repo-count]');
    var lastUpdateEl = document.querySelector('[data-last-update]');
    var filterOrg = document.querySelectorAll('select')[0];
    var filterLang = document.querySelectorAll('select')[1];

    // Load repo count
    browserAPI.runtime.sendMessage({ type: 'GET_REPO_COUNT' }, function (r) {
      if (r && r.count !== undefined && repoCountEl) {
        repoCountEl.textContent = r.count.toLocaleString();
      }
    });

    // Load last update date
    browserAPI.storage.local.get('cache_updated_at', function (result) {
      if (result && result.cache_updated_at && lastUpdateEl) {
        lastUpdateEl.textContent = ' \u00B7 Last update: ' + result.cache_updated_at;
      }
    });

    // Load filter options
    browserAPI.runtime.sendMessage({ type: 'GET_FILTER_OPTIONS' }, function (r) {
      if (!r) return;
      if (r.orgs && filterOrg) {
        r.orgs.forEach(function (org) {
          var opt = document.createElement('option');
          opt.value = org;
          opt.textContent = org;
          filterOrg.appendChild(opt);
        });
      }
      if (r.languages && filterLang) {
        r.languages.forEach(function (lang) {
          var opt = document.createElement('option');
          opt.value = lang;
          opt.textContent = lang;
          filterLang.appendChild(opt);
        });
      }
    });

    if (!searchInput || !resultsContainer) return;

    var updatingFromInput = false;
    var updatingFromDropdown = false;

    function doSearch() {
      var query = searchInput.value;
      if (!query.trim()) {
        resultsContainer.innerHTML = '';
        return;
      }
      performSearch(query).then(function (suggestions) {
        renderResults(resultsContainer, suggestions, query);
      });
    }

    searchInput.addEventListener('input', function () {
      // Sync dropdowns from input
      if (!updatingFromDropdown && filterOrg && filterLang) {
        updatingFromInput = true;
        var parsed = parseQueryFilters(searchInput.value);
        filterOrg.value = matchOption(filterOrg, parsed.org);
        filterLang.value = matchOption(filterLang, parsed.lang);
        updatingFromInput = false;
      }
      if (searchDebounce) clearTimeout(searchDebounce);
      searchDebounce = setTimeout(doSearch, 150);
    });

    function matchOption(select, value) {
      if (!value) return '';
      var lower = value.toLowerCase();
      for (var i = 0; i < select.options.length; i++) {
        if (select.options[i].value.toLowerCase() === lower) return select.options[i].value;
      }
      return '';
    }

    function syncInputFromDropdowns() {
      if (updatingFromInput) return;
      updatingFromDropdown = true;
      var parsed = parseQueryFilters(searchInput.value);
      searchInput.value = buildQuery(
        filterOrg ? filterOrg.value : '',
        filterLang ? filterLang.value : '',
        parsed.repoName
      );
      updatingFromDropdown = false;
    }

    if (filterOrg) {
      filterOrg.addEventListener('change', function () {
        syncInputFromDropdowns();
        doSearch();
        searchInput.focus();
      });
    }
    if (filterLang) {
      filterLang.addEventListener('change', function () {
        syncInputFromDropdowns();
        doSearch();
        searchInput.focus();
      });
    }

    // Keyboard navigation
    searchInput.addEventListener('keydown', function (e) {
      var items = resultsContainer.querySelectorAll('.result-item');
      if (items.length === 0) return;

      var focused = resultsContainer.querySelector('.result-item:focus');
      var index = -1;
      if (focused) index = Array.from(items).indexOf(focused);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        var next = index + 1 < items.length ? index + 1 : 0;
        items[next].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (index <= 0) searchInput.focus();
        else items[index - 1].focus();
      } else if (e.key === 'Enter' && focused) {
        e.preventDefault();
        focused.click();
      }
    });

    resultsContainer.addEventListener('keydown', function (e) {
      var items = resultsContainer.querySelectorAll('.result-item');
      var focused = document.activeElement;
      var index = Array.from(items).indexOf(focused);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        var next = index + 1 < items.length ? index + 1 : 0;
        items[next].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (index <= 0) searchInput.focus();
        else items[index - 1].focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        focused.click();
      }
    });

    searchInput.focus();
  });
})();
