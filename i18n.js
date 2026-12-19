/**
 * Gold Snipers Website — Client-Side Multi-Language Engine (en, fr, es, de, pt)
 * Matches Gold Snipers Cloud locales with zero build step and lossless switching.
 */
(function () {
    'use strict';

    var STORAGE_KEY = 'gs_lang';
    var LOCALE_VERSION = '1';
    var LANGS = [
        { code: 'en', label: 'English', short: 'EN' },
        { code: 'fr', label: 'Français', short: 'FR' },
        { code: 'es', label: 'Español', short: 'ES' },
        { code: 'de', label: 'Deutsch', short: 'DE' },
        { code: 'pt', label: 'Português', short: 'PT' }
    ];
    var VALID_CODES = { en: true, fr: true, es: true, de: true, pt: true };

    var INLINE_TAGS = {
        A: 1, ABBR: 1, B: 1, BR: 1, CITE: 1, CODE: 1, EM: 1, I: 1, KBD: 1,
        MARK: 1, Q: 1, S: 1, SMALL: 1, SPAN: 1, STRONG: 1, SUB: 1, SUP: 1,
        TIME: 1, U: 1, WBR: 1
    };
    var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, SVG: 1, NOSCRIPT: 1, HEAD: 1 };
    var TRANSLATABLE_BLOCKS = {
        H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, P: 1, LI: 1, TH: 1, TD: 1,
        LABEL: 1, FIGCAPTION: 1, SUMMARY: 1, BLOCKQUOTE: 1, DT: 1, DD: 1,
        BUTTON: 1, A: 1
    };

    var dictCache = {};
    var currentLang = 'en';
    var indexedNodes = null;
    var origTitle = null;
    var origMetaDesc = null;

    function normalizeWs(s) {
        return String(s || '').replace(/\s+/g, ' ').trim();
    }

    function hasOnlyInlineChildren(el) {
        var nodes = el.childNodes;
        for (var i = 0; i < nodes.length; i++) {
            var c = nodes[i];
            if (c.nodeType === 3 || c.nodeType === 8) continue;
            if (c.nodeType !== 1) return false;
            if (!INLINE_TAGS[c.tagName]) return false;
            if (!hasOnlyInlineChildren(c)) return false;
        }
        return true;
    }

    function hasTranslatableText(el) {
        var t = normalizeWs(el.textContent);
        if (!t || t.length <= 1) return false;
        if (/^[\d\s$€£%.,:;/+\-–—•·|()<>→←✓✕×⚡☁️📱🛡️🔒📊🚀💎🏆🥇★☆🔥🎯⚙️📈📉✨🌍🌐📄✅⚠️❌📌🔔💬📧🔑⏱️🆕🍏📅🔗🤖🧪ℹ️]+$/.test(t)) return false;
        if (/^https?:\/\//i.test(t)) return false;
        if (/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(t)) return false;
        return true;
    }

    function collectTranslatableNodes(root, chromeOnly) {
        var items = [];

        function walk(el, insideChrome) {
            if (!el || el.nodeType !== 1) return;
            var tag = el.tagName;
            if (SKIP_TAGS[tag]) return;

            var isChrome = insideChrome || tag === 'HEADER' || tag === 'FOOTER' || el.id === 'cookie-consent';
            if (chromeOnly && !isChrome) {
                for (var i = 0; i < el.children.length; i++) {
                    walk(el.children[i], false);
                }
                return;
            }

            if (tag === 'A' && el.classList && el.classList.contains('logo')) return;
            if (el.classList && el.classList.contains('gs-lang-switcher')) return;

            if (tag === 'INPUT' && el.getAttribute('placeholder')) {
                var ph = normalizeWs(el.getAttribute('placeholder'));
                if (ph) {
                    items.push({ el: el, kind: 'placeholder', key: ph, raw: el.getAttribute('placeholder') });
                }
                return;
            }

            var elChildren = [];
            var directText = '';
            for (var j = 0; j < el.childNodes.length; j++) {
                var cn = el.childNodes[j];
                if (cn.nodeType === 1) elChildren.push(cn);
                else if (cn.nodeType === 3) directText += normalizeWs(cn.nodeValue);
            }

            var isBlock = TRANSLATABLE_BLOCKS[tag] || (tag === 'DIV' && hasOnlyInlineChildren(el) && directText.length > 0);
            if (isBlock && hasOnlyInlineChildren(el) && hasTranslatableText(el)) {
                if (!directText && elChildren.length > 0 && (
                    tag === 'A' || tag === 'BUTTON' || tag === 'DIV' ||
                    (tag === 'LI' && elChildren.length === 1 && elChildren[0].tagName === 'A')
                )) {
                    for (var k = 0; k < elChildren.length; k++) walk(elChildren[k], isChrome);
                    return;
                }
                if (elChildren.length === 0) {
                    var txtKey = normalizeWs(el.textContent);
                    items.push({ el: el, kind: 'text', key: txtKey, raw: el.textContent });
                } else {
                    var htmlKey = normalizeWs(el.innerHTML);
                    items.push({ el: el, kind: 'html', key: htmlKey, raw: el.innerHTML });
                }
                return;
            }

            if ((tag === 'SPAN' || tag === 'STRONG') && hasOnlyInlineChildren(el) && hasTranslatableText(el)) {
                if (elChildren.length === 0) {
                    items.push({ el: el, kind: 'text', key: normalizeWs(el.textContent), raw: el.textContent });
                } else {
                    items.push({ el: el, kind: 'html', key: normalizeWs(el.innerHTML), raw: el.innerHTML });
                }
                return;
            }

            for (var m = 0; m < el.children.length; m++) {
                walk(el.children[m], isChrome);
            }
        }

        walk(root, false);
        return items;
    }

    function ensureIndexed() {
        if (indexedNodes) return indexedNodes;
        var chromeOnly = !!(document.body && document.body.getAttribute('data-i18n-scope') === 'chrome');
        indexedNodes = collectTranslatableNodes(document.body, chromeOnly);
        origTitle = document.title;
        var metaDesc = document.querySelector('meta[name="description"]');
        origMetaDesc = metaDesc ? metaDesc.getAttribute('content') : null;
        return indexedNodes;
    }

    function applyDict(lang, dict) {
        var nodes = ensureIndexed();
        var chromeOnly = !!(document.body && document.body.getAttribute('data-i18n-scope') === 'chrome');
        document.documentElement.setAttribute('lang', lang);

        if (!chromeOnly) {
            if (origTitle !== null) {
                var titleKey = normalizeWs(origTitle);
                document.title = (dict && dict[titleKey]) ? dict[titleKey] : origTitle;
            }
            var metaDesc = document.querySelector('meta[name="description"]');
            if (metaDesc && origMetaDesc !== null) {
                var descKey = normalizeWs(origMetaDesc);
                metaDesc.setAttribute('content', (dict && dict[descKey]) ? dict[descKey] : origMetaDesc);
            }
        }

        for (var i = 0; i < nodes.length; i++) {
            var item = nodes[i];
            var translated = dict && dict[item.key];
            if (item.kind === 'placeholder') {
                item.el.setAttribute('placeholder', translated || item.raw);
            } else if (item.kind === 'html') {
                item.el.innerHTML = translated || item.raw;
            } else {
                item.el.textContent = translated || item.raw;
            }
        }

        updateSwitcherUI(lang);
    }

    function loadDict(lang) {
        if (lang === 'en') return Promise.resolve(null);
        if (dictCache[lang]) return Promise.resolve(dictCache[lang]);
        return fetch('locales/' + lang + '.json?v=' + LOCALE_VERSION)
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(function (data) {
                dictCache[lang] = data;
                return data;
            })
            .catch(function (err) {
                console.warn('[i18n] Failed to load locale:', lang, err);
                return null;
            });
    }

    function setLang(lang, persist) {
        var code = String(lang || 'en').toLowerCase().slice(0, 2);
        if (!VALID_CODES[code]) code = 'en';
        currentLang = code;

        if (persist !== false) {
            try { localStorage.setItem(STORAGE_KEY, code); } catch (e) {}
            try {
                var url = new URL(window.location.href);
                if (url.searchParams.has('lang')) {
                    url.searchParams.set('lang', code);
                    window.history.replaceState({}, '', url.toString());
                }
            } catch (e) {}
        }

        return loadDict(code).then(function (dict) {
            if (currentLang !== code) return;
            applyDict(code, dict);
        });
    }

    function detectInitialLang() {
        try {
            var params = new URLSearchParams(window.location.search);
            var q = (params.get('lang') || '').toLowerCase().slice(0, 2);
            if (VALID_CODES[q]) {
                try { localStorage.setItem(STORAGE_KEY, q); } catch (e) {}
                return q;
            }
        } catch (e) {}

        try {
            var saved = (localStorage.getItem(STORAGE_KEY) || '').toLowerCase().slice(0, 2);
            if (VALID_CODES[saved]) return saved;
        } catch (e) {}

        var navLangs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
        for (var i = 0; i < navLangs.length; i++) {
            var prefix = String(navLangs[i] || '').toLowerCase().slice(0, 2);
            if (VALID_CODES[prefix]) return prefix;
        }
        return 'en';
    }

    function injectStyles() {
        if (document.getElementById('gs-i18n-styles')) return;
        var style = document.createElement('style');
        style.id = 'gs-i18n-styles';
        style.textContent =
            '.gs-lang-switcher{position:relative;display:inline-flex;align-items:center;font-family:"Inter",system-ui,-apple-system,sans-serif;z-index:1100}' +
            '.gs-lang-switcher.gs-lang-floating{position:fixed;top:18px;right:18px;z-index:1200}' +
            '.gs-lang-btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 11px;border-radius:8px;background:rgba(255,255,255,0.045);border:1px solid rgba(255,255,255,0.12);color:#e2e8f0;font-size:0.8rem;font-weight:600;letter-spacing:0.03em;cursor:pointer;transition:background .18s ease,border-color .18s ease,color .18s ease;white-space:nowrap}' +
            '.gs-lang-btn:hover,.gs-lang-switcher.open .gs-lang-btn{background:rgba(226,180,90,0.12);border-color:rgba(226,180,90,0.45);color:#f8fafc}' +
            '.gs-lang-globe{width:14px;height:14px;opacity:.85;flex-shrink:0}' +
            '.gs-lang-caret{width:12px;height:12px;opacity:.65;transition:transform .18s ease;flex-shrink:0}' +
            '.gs-lang-switcher.open .gs-lang-caret{transform:rotate(180deg)}' +
            '.gs-lang-menu{position:absolute;top:calc(100% + 8px);right:0;min-width:154px;padding:6px;border-radius:11px;background:rgba(13,18,28,0.97);border:1px solid rgba(255,255,255,0.12);box-shadow:0 16px 40px rgba(0,0,0,0.55);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);display:none;flex-direction:column;gap:2px}' +
            '.gs-lang-switcher.open .gs-lang-menu{display:flex}' +
            '.gs-lang-opt{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:8px 10px;border:none;border-radius:7px;background:transparent;color:#cbd5e1;font-size:0.84rem;font-weight:500;text-align:left;cursor:pointer;transition:background .14s ease,color .14s ease}' +
            '.gs-lang-opt:hover{background:rgba(255,255,255,0.06);color:#ffffff}' +
            '.gs-lang-opt.active{background:rgba(226,180,90,0.14);color:#e2b45a;font-weight:600}' +
            '.gs-lang-code{font-size:0.7rem;font-weight:700;opacity:.65;letter-spacing:0.05em}' +
            '.gs-lang-opt.active .gs-lang-code{opacity:1;color:#e2b45a}' +
            '@media (max-width:640px){.gs-lang-btn{height:34px;padding:0 9px;font-size:0.76rem}}';
        document.head.appendChild(style);
    }

    function updateSwitcherUI(lang) {
        var meta = LANGS[0];
        for (var i = 0; i < LANGS.length; i++) {
            if (LANGS[i].code === lang) { meta = LANGS[i]; break; }
        }
        var labels = document.querySelectorAll('.gs-lang-current');
        for (var j = 0; j < labels.length; j++) {
            labels[j].textContent = meta.short;
        }
        var opts = document.querySelectorAll('.gs-lang-opt');
        for (var k = 0; k < opts.length; k++) {
            var isAct = opts[k].getAttribute('data-lang') === lang;
            opts[k].classList.toggle('active', isAct);
            opts[k].setAttribute('aria-selected', isAct ? 'true' : 'false');
        }
    }

    function mountSwitcher() {
        if (document.querySelector('.gs-lang-switcher')) return;
        injectStyles();

        var wrap = document.createElement('div');
        wrap.className = 'gs-lang-switcher';

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gs-lang-btn';
        btn.setAttribute('aria-haspopup', 'listbox');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-label', 'Select language');
        btn.innerHTML =
            '<svg class="gs-lang-globe" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<circle cx="12" cy="12" r="10"></circle>' +
            '<line x1="2" y1="12" x2="22" y2="12"></line>' +
            '<path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>' +
            '</svg>' +
            '<span class="gs-lang-current">EN</span>' +
            '<svg class="gs-lang-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<polyline points="6 9 12 15 18 9"></polyline>' +
            '</svg>';

        var menu = document.createElement('div');
        menu.className = 'gs-lang-menu';
        menu.setAttribute('role', 'listbox');
        menu.setAttribute('aria-label', 'Languages');

        for (var i = 0; i < LANGS.length; i++) {
            (function (l) {
                var opt = document.createElement('button');
                opt.type = 'button';
                opt.className = 'gs-lang-opt';
                opt.setAttribute('role', 'option');
                opt.setAttribute('data-lang', l.code);
                opt.innerHTML = '<span>' + l.label + '</span><span class="gs-lang-code">' + l.short + '</span>';
                opt.addEventListener('click', function (e) {
                    e.stopPropagation();
                    wrap.classList.remove('open');
                    btn.setAttribute('aria-expanded', 'false');
                    setLang(l.code, true);
                });
                menu.appendChild(opt);
            })(LANGS[i]);
        }

        btn.addEventListener('click', function (e) {
            e.stopPropagation();
            var isOpen = wrap.classList.toggle('open');
            btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        });

        document.addEventListener('click', function () {
            if (wrap.classList.contains('open')) {
                wrap.classList.remove('open');
                btn.setAttribute('aria-expanded', 'false');
            }
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && wrap.classList.contains('open')) {
                wrap.classList.remove('open');
                btn.setAttribute('aria-expanded', 'false');
            }
        });

        wrap.appendChild(btn);
        wrap.appendChild(menu);

        var navActions = document.querySelector('header .nav-actions');
        if (navActions) {
            var toggle = navActions.querySelector('.menu-toggle');
            if (toggle) navActions.insertBefore(wrap, toggle);
            else navActions.appendChild(wrap);
        } else {
            wrap.classList.add('gs-lang-floating');
            document.body.appendChild(wrap);
        }
    }

    function init() {
        mountSwitcher();
        var initial = detectInitialLang();
        currentLang = initial;
        updateSwitcherUI(initial);
        if (initial !== 'en') {
            setLang(initial, false);
        }
    }

    window.gsI18n = {
        setLang: setLang,
        getLang: function () { return currentLang; },
        langs: LANGS
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
