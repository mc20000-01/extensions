// ==UserScript==
// @name         Triflare Marketplace for Scratch Mods
// @namespace    https://sdisk.us/triflare/
// @version      8.9
// @description  Adds Triflare Marketplace extensions to TurboWarp, MistWarp, PenguinMod, Snail IDE, AmpMod and compatible Scratch forks, with a project extension updater in the extension library and top bar
// @author       mc20000
// @match        https://turbowarp.org/*
// @match        https://*.turbowarp.org/*
// @match        https://mistwarp.org/*
// @match        https://*.mistwarp.org/*
// @match        https://penguinmod.com/*
// @match        https://*.penguinmod.com/*
// @match        https://snail-ide.com/*
// @match        https://*.snail-ide.com/*
// @match        https://snail-ide.github.io/*
// @match        https://ampmod.codeberg.page/*
// @match        https://dinosaurmod.github.io/*
// @match        https://espressoblocks.com/*
// @match        https://*.espressoblocks.com/*
// @icon         https://turbowarp.org/favicon.ico
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      marketplace.sdisk.us
// @connect      raw.githubusercontent.com
// @connect      exts.sdisk.us
// @downloadURL  https://raw.githubusercontent.com/mc20000-01/extensions/main/tools/triflare-marketplace.user.js
// @updateURL    https://raw.githubusercontent.com/mc20000-01/extensions/main/tools/triflare-marketplace.user.js
// @noframes
// @sandbox      raw
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const API = 'https://marketplace.sdisk.us';
    const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const VERSION = '8.9';

    const UPDATER_GITHUB_BASE =
        'https://raw.githubusercontent.com/mc20000-01/extensions/main/';

    const UPDATER_GITHUB_FOLDERS = {
        advancedtimers: 'AdvancedTimers',
        asmblocks: 'AsmBlocks',
        assets: 'Assets',
        browserdata: 'BrowserData',
        commentblocks: 'CommentBlocks',
        drivevfs: 'DriveVFS',
        drives: 'DriveVFS',
        fetch: 'Fetch',
        indexeddb: 'IndexedDB',
        moremaths: 'MoreMaths',
        optomisedblocks: 'OptomisedBlocks',
        pentablet: 'PenTablet',
        sandui: 'SandUI',
        sensecolor: 'SenseColor',
        terminalbridge: 'TerminalBridge',
        ui: 'SandUI',
        unkernellinux: 'UnkernelLinux',
        vmtools: 'VMTools'
    };

    // Legacy Scratch/TurboWarp library selectors. MistWarp's newer extension
    // window is handled separately and does not depend on CSS-module names.
    const LEGACY_GRID = [
        '[class*="library-scroll-grid"]',
        '[class*="extension-library_grid"]'
    ].join(', ');

    const LEGACY_CARD = [
        '[class*="library-item_featured-item"]',
        '[class*="featured-item"]',
        '[class*="library-item_library-item"]',
        '[class*="extension-library_card_"]'
    ].join(', ');

    const LEGACY_BADGES =
        '[class*="badge"], [class*="coming-soon"], [class*="card-inset-icon"]';

    const LEGACY_MODAL = [
        '[class*="modal_modal-content"]',
        '[class*="extension-library_modal-content"]',
        '[class*="windowed-modal_windowed-modal-content"]'
    ].join(', ');

    const TOP_BAR_SELECTORS = [
        '#app > div > div > div.gui_page-wrapper_cnxkP.box_box_-iBWH > div.gui_menu-bar-position_5XXx6.menu-bar_menu-bar_p_97G.menu-bar_icons-only_lvmPE.box_box_-iBWH',
        '[class*="gui_menu-bar-position_"]',
        '[class*="menu-bar_menu-bar-position_"]',
        '[class*="menu-bar_menu-bar_"]',
        '[class*="menu-bar_main-menu_"]',
        '#app [class*="menu-bar"]'
    ];

    let extensions = [];
    let legacyBox = null;
    let legacyTemplate = null;
    let legacyLastKey = '';
    let legacyUpdater = null;
    let topBarUpdater = null;
    let modernRoot = null;
    let modernSignature = '';
    let started = false;
    let queued = false;
    let lastFetchError = null;
    let managerHookInstalled = false;

    const githubSources = new Map();

    const updaterState = {
        vm: null,
        items: [],
        busy: false,
        status: '',
        statusUntil: 0,
        lastScan: 0
    };

    const observedDocuments = new WeakSet();

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    const str = value =>
        typeof value === 'string' && value.trim() ? value.trim() : '';

    const hex = (value, fallback) =>
        /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;

    function log(...args) {
        console.log('[triflare]', ...args);
    }

    function warn(...args) {
        console.warn('[triflare]', ...args);
    }

    function request(url) {
        return new Promise((resolve, reject) => {
            const options = {
                method: 'GET',
                url,
                headers: {
                    Accept: 'application/json, application/atom+xml, text/javascript, */*'
                },
                timeout: 20000,

                onload: response => {
                    if (response.status >= 200 && response.status < 300) {
                        resolve(response.responseText);
                    } else {
                        reject(new Error(`HTTP ${response.status} for ${url}`));
                    }
                },

                onerror: () =>
                    reject(new Error(`Network error for ${url}`)),

                ontimeout: () =>
                    reject(new Error(`Timed out fetching ${url}`))
            };

            try {
                if (typeof GM_xmlhttpRequest === 'function') {
                    GM_xmlhttpRequest(options);
                    return;
                }
            } catch (error) {
                reject(error);
                return;
            }

            W.fetch(url, {
                headers: options.headers,
                credentials: 'omit'
            })
                .then(response => {
                    if (!response.ok) {
                        throw new Error(`HTTP ${response.status} for ${url}`);
                    }
                    return response.text();
                })
                .then(resolve, reject);
        });
    }

    function probe(url) {
        return new Promise(resolve => {
            const done = ok => resolve(ok);

            const options = {
                method: 'HEAD',
                url,
                timeout: 10000,

                onload: response =>
                    done(response.status >= 200 && response.status < 400),

                onerror: () => done(false),
                ontimeout: () => done(false)
            };

            try {
                if (typeof GM_xmlhttpRequest === 'function') {
                    GM_xmlhttpRequest(options);
                    return;
                }
            } catch (error) {
                done(false);
                return;
            }

            W.fetch(url, {
                method: 'HEAD',
                credentials: 'omit'
            })
                .then(response => done(response.ok), () => done(false));
        });
    }

    function toList(value, depth = 0) {
        if (depth > 6 || !value) return [];
        if (Array.isArray(value)) return value;
        if (typeof value !== 'object') return [];

        for (const key of [
            'data',
            'extensions',
            'items',
            'results',
            'list'
        ]) {
            const result = toList(value[key], depth + 1);
            if (result.length) return result;
        }

        return [];
    }

    function parseFeed(xml) {
        const doc = new DOMParser().parseFromString(xml, 'application/xml');

        if (doc.querySelector('parsererror')) {
            throw new Error('Marketplace returned invalid Atom XML');
        }

        return $$('entry', doc).map(entry => {
            const href = $('link', entry)?.getAttribute('href') || '';
            const match = href.match(/\/@([^/]+)\/([^/?#]+)/);

            if (!match) return null;

            const title = $('title', entry)?.textContent || '';

            return {
                namespace: match[1],
                id: match[2],
                name: title.replace(/\s+v\S+$/, ''),
                version: (title.match(/\sv(\S+)$/) || [])[1] || '',
                description: $('summary', entry)?.textContent || ''
            };
        }).filter(Boolean);
    }

    // Reads common icon constants from compiled extension source without
    // evaluating that source. This intentionally supports a small expression
    // subset rather than executing marketplace code in the page context.

    function findIcon(code) {
        const functions = {
            btoa: value => btoa(value),
            encodeURIComponent,
            encodeURI,
            unescape
        };

        const matchAt = (regex, source, index) => {
            regex.lastIndex = index;
            return regex.exec(source);
        };

        const skip = (source, index) => {
            const result = matchAt(
                /(?:\s|\/\/[^\n]*(?:\r?\n|$)|\/\*[\s\S]*?\*\/)*/y,
                source,
                index
            );

            return result ? index + result[0].length : index;
        };

        const unescapeString = value => value.replace(
            /\\(\r?\n|u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|[\s\S])/gi,
            (_, character, codePoint, unicode, hexCode) => {
                if (codePoint || unicode || hexCode) {
                    return String.fromCodePoint(
                        parseInt(codePoint || unicode || hexCode, 16)
                    );
                }

                if (character === '\n' || character === '\r\n') return '';

                return ({
                    n: '\n',
                    t: '\t',
                    r: '\r'
                })[character] ?? character;
            }
        );

        let resolve;
        let expression;

        function term(source, index, depth) {
            index = skip(source, index);

            const literal = matchAt(
                /'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*'|"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*"|`[^`\\]*(?:\\[\s\S][^`\\]*)*`/y,
                source,
                index
            );

            if (literal) {
                let body = literal[0].slice(1, -1);

                if (literal[0][0] === '`') {
                    let valid = true;

                    body = body.replace(/\$\{([^{}]+)\}/g, (_, inner) => {
                        const result = expression(
                            inner,
                            0,
                            depth + 1
                        );

                        if (!result) valid = false;

                        return result
                            ? result[0].replace(/\\/g, '\\\\')
                            : '';
                    });

                    if (!valid) return null;
                }

                return [
                    unescapeString(body),
                    index + literal[0].length
                ];
            }

            const wrapped = start => {
                const result = expression(
                    source,
                    start,
                    depth + 1
                );

                if (!result) return null;

                const end = skip(source, result[1]);

                return source[end] === ')'
                    ? [result[0], end + 1]
                    : null;
            };

            if (source[index] === '(') {
                return wrapped(index + 1);
            }

            const identifier = matchAt(
                /[A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*/y,
                source,
                index
            );

            if (!identifier) return null;

            const name = identifier[0].split('.').pop().trim();
            const end = skip(source, index + identifier[0].length);

            if (source[end] === '(') {
                if (!Object.prototype.hasOwnProperty.call(functions, name)) {
                    return null;
                }

                const argument = wrapped(end + 1);
                if (!argument) return null;

                try {
                    return [
                        functions[name](argument[0]),
                        argument[1]
                    ];
                } catch {
                    return null;
                }
            }

            const value = resolve(name, depth + 1);

            return value === null
                ? null
                : [value, end];
        }

        expression = (source, index, depth) => {
            if (depth > 8) return null;

            let result = term(source, index, depth);
            if (!result) return null;

            let [value, end] = result;

            while (source[skip(source, end)] === '+') {
                result = term(
                    source,
                    skip(source, end) + 1,
                    depth
                );

                if (!result) return null;

                value += result[0];
                end = result[1];
            }

            return [value, end];
        };

        resolve = (name, depth) => {
            if (depth > 8) return null;

            const escapedName = name.replace(/\$/g, '\\$');

            const patterns = [
                `(?<![\\w$])(?:const|let|var)\\s+${escapedName}\\s*=(?![=>])`,
                `(?<![\\w$])${escapedName}\\s*=(?![=>])`,
                `(?<![\\w$])${escapedName}["']?\\s*:`
            ];

            for (const pattern of patterns) {
                for (const found of code.matchAll(new RegExp(pattern, 'g'))) {
                    const result = expression(
                        code,
                        found.index + found[0].length,
                        depth
                    );

                    if (result) return result[0];
                }
            }

            return null;
        };

        for (const key of ['blockIconURI', 'menuIconURI']) {
            const value = resolve(key, 0);

            if (value && /^(data:image\/|https:\/\/)/i.test(value)) {
                return value;
            }
        }

        return '';
    }

    async function fetchIcon(extension) {
        try {
            extension.icon = findIcon(
                await request(new URL(extension.dl, API).href)
            );
        } catch (error) {
            warn('could not read icon source for', extension.key, error);
        }

        return extension;
    }

    const svgUri = (color1, color2, inner) =>
        'data:image/svg+xml,' + encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 372"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color1}"/><stop offset="1" stop-color="${color2}"/></linearGradient></defs><rect width="600" height="372" fill="url(#g)"/>${inner}</svg>`
        );

    function placeholder(extension) {
        const character = (
            [...str(extension.name)][0] || '?'
        ).toUpperCase().replace(/[&<>"']/g, '?');

        return svgUri(
            extension.c1,
            extension.c2,
            `<text x="300" y="250" font-size="190" font-family="sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${character}</text>`
        );
    }

    function cardArt(extension) {
        if (!extension.icon) return placeholder(extension);

        if (!extension.icon.startsWith('data:')) {
            return extension.icon;
        }

        const escaped = extension.icon.replace(
            /[&<>\"]/g,
            character => `&#${character.charCodeAt(0)};`
        );

        return svgUri(
            extension.c1,
            extension.c2,
            `<image href="${escaped}" x="170" y="56" width="260" height="260" preserveAspectRatio="xMidYMid meet"/>`
        );
    }

    function normalize(raw) {
        if (!raw || typeof raw !== 'object') return null;

        const namespace = str(raw.namespace);
        const id = str(raw.id);

        if (!namespace || !id) return null;

        const versions = Array.isArray(raw.versions)
            ? raw.versions
            : [];

        const version = str(raw.version);

        const selectedVersion =
            versions.find(item => item && item.version === version) ||
            versions[0];

        const downloadUrl =
            str(selectedVersion?.dist?.downloadUrl) ||
            str(raw.dist?.downloadUrl) ||
            (
                version
                    ? `${API}/api/v1/@${encodeURIComponent(namespace)}/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/download`
                    : ''
            );

        return {
            key: `${namespace}/${id}`,
            namespace,
            id,
            name: str(raw.name) || id,
            desc: str(raw.description),
            by: '@' + namespace,
            version,
            dl: downloadUrl,
            icon: '',
            unsandboxed: raw.isUnsandboxed === true,
            c1: hex(raw.color1, '#4c97ff'),
            c2: hex(raw.color2, '#3373cc')
        };
    }

    async function fetchDetail(extension) {
        try {
            const namespace = encodeURIComponent(extension.namespace);
            const id = encodeURIComponent(extension.id);

            const detail = JSON.parse(
                await request(`${API}/api/v1/@${namespace}/${id}`)
            );

            return {
                ...extension,
                ...detail
            };
        } catch (error) {
            warn(
                'could not fetch details for',
                `${extension.namespace}/${extension.id}`,
                error
            );

            return extension;
        }
    }

    async function fetchList() {
        for (let attempt = 1; attempt <= 5; attempt++) {
            try {
                let raw = [];

                try {
                    raw = toList(
                        JSON.parse(await request(`${API}/api/v1/extensions`))
                    );
                } catch (error) {
                    warn('JSON extension list unavailable; trying Atom feed', error);
                }

                if (!raw.length) {
                    raw = parseFeed(
                        await request(`${API}/api/v1/feed.atom`)
                    );
                }

                const seen = new Set();

                raw = raw.filter(extension => {
                    if (!extension?.namespace || !extension?.id) return false;

                    const key = `${extension.namespace}/${extension.id}`;

                    if (seen.has(key)) return false;

                    seen.add(key);
                    return true;
                });

                if (!raw.length) {
                    throw new Error('Marketplace returned an empty extension list');
                }

                const detailed = await Promise.all(
                    raw.map(fetchDetail)
                );

                const normalized = detailed
                    .map(normalize)
                    .filter(extension => extension && extension.dl);

                const loaded = await Promise.all(
                    normalized.map(fetchIcon)
                );

                if (!loaded.length) {
                    throw new Error('No extensions had a usable download URL');
                }

                extensions = loaded;

                legacyBox = null;
                legacyTemplate = null;
                legacyLastKey = '';
                modernSignature = '';
                lastFetchError = null;
                updaterState.lastScan = 0;

                log(`${loaded.length} extensions loaded (v${VERSION})`);

                schedule();
                return;

            } catch (error) {
                lastFetchError = error;

                warn(
                    `marketplace fetch attempt ${attempt}/5 failed`,
                    error
                );
            }

            if (attempt < 5) {
                await new Promise(resolve => setTimeout(resolve, 4000));
            }
        }

        schedule();
    }

    function vmFromFiber(element) {
        if (!element) return null;

        const fiberKey = Object.keys(element).find(key =>
            key.startsWith('__reactFiber$') ||
            key.startsWith('__reactInternalInstance$')
        );

        let fiber = fiberKey && element[fiberKey];

        for (
            let index = 0;
            fiber && index < 1200;
            index++, fiber = fiber.return
        ) {
            const vm =
                fiber.memoizedProps?.vm ||
                fiber.stateNode?.props?.vm ||
                fiber.memoizedState?.vm ||
                fiber.stateNode?.vm;

            if (vm?.extensionManager?.loadExtensionURL) {
                return vm;
            }
        }

        return null;
    }

    function getVM(from) {
        for (const candidate of [
            W.vm,
            W.Scratch?.vm,
            W.scaffolding?.vm,
            W.APP?.vm
        ]) {
            if (candidate?.extensionManager?.loadExtensionURL) {
                return candidate;
            }
        }

        const starts = [
            from,
            $('#extensionLibrary'),
            $('.modal-window-content'),
            $('[class*="blocks_blocks"]'),
            $('[class*="stage_stage"]'),
            $('.blocklyWorkspace'),
            $('#app'),
            $('body > div')
        ].filter(Boolean);

        const visited = new Set();

        for (const start of starts) {
            let element = start;

            for (
                let depth = 0;
                element && depth < 35;
                depth++, element = element.parentElement
            ) {
                if (visited.has(element)) continue;

                visited.add(element);

                const vm = vmFromFiber(element);

                if (vm) return vm;
            }
        }

        return null;
    }

    function dispatchEscape(targetDocument = document) {
        const view = targetDocument.defaultView || W;
        const KeyboardEventClass = view.KeyboardEvent || KeyboardEvent;

        const event = new KeyboardEventClass('keydown', {
            key: 'Escape',
            code: 'Escape',
            keyCode: 27,
            which: 27,
            bubbles: true,
            cancelable: true
        });

        targetDocument.dispatchEvent(event);

        view.dispatchEvent(new KeyboardEventClass('keydown', {
            key: 'Escape',
            code: 'Escape',
            bubbles: true,
            cancelable: true
        }));
    }

    function closeModal(target) {
        if (!target) return;

        const windowElement =
            target.closest('.addon-window') ||
            target.closest('.modal-window') ||
            target.closest('[class*="modal-window"]');

        const modal =
            target.closest(LEGACY_MODAL) ||
            windowElement ||
            target.closest('[role="dialog"]');

        if (!modal) return;

        const closeButton = $(
            '.addon-window-btn-close, button[aria-label="Close"], button[aria-label="close"], ' +
            'button[title="Close"], [class*="close-button"], [class*="window-close"], [data-action="close"]',
            modal
        );

        const targetDocument = target.ownerDocument || document;

        if (closeButton) {
            closeButton.click();

            setTimeout(() => {
                if (modal.isConnected) {
                    dispatchEscape(targetDocument);
                }
            }, 150);

        } else {
            dispatchEscape(targetDocument);
        }
    }

    async function loadWith(vm, url, unsandboxed) {
        const manager = vm.extensionManager;

        const securityManager =
            manager.securityManager ||
            vm.securityManager;

        const original = securityManager?.getSandboxMode;

        const hadOwn =
            !!securityManager &&
            Object.prototype.hasOwnProperty.call(
                securityManager,
                'getSandboxMode'
            );

        let patched = false;

        if (unsandboxed && typeof original === 'function') {
            try {
                securityManager.getSandboxMode = function (candidateUrl, ...args) {
                    return String(candidateUrl) === String(url)
                        ? 'unsandboxed'
                        : original.call(this, candidateUrl, ...args);
                };

                patched = true;
            } catch (error) {
                warn('could not temporarily set unsandboxed mode', error);
            }
        }

        try {
            await manager.loadExtensionURL(url);
        } finally {
            if (patched) {
                try {
                    if (hadOwn) {
                        securityManager.getSandboxMode = original;
                    } else {
                        delete securityManager.getSandboxMode;
                    }
                } catch (error) {
                    warn('could not restore sandbox mode function', error);
                }
            }
        }
    }

    async function openExtension(url, target, unsandboxed, statusElement) {
        const vm = getVM(target?.parentElement || target);

        if (!vm) {
            W.prompt(
                'Triflare could not find the editor VM. Copy this URL and load it with Custom Extension:',
                url
            );

            return;
        }

        if (statusElement) {
            statusElement.textContent = 'Loading…';
        }

        if (target && 'disabled' in target) {
            target.disabled = true;
        }

        closeModal(target);

        try {
            await loadWith(vm, url, unsandboxed);

            if (statusElement) {
                statusElement.textContent = 'Loaded';
            }

            log('loaded extension', url);

        } catch (directError) {
            warn(
                'direct load failed; retrying with a userscript-fetched data URL',
                directError
            );

            try {
                const source = await request(url);

                const dataURL =
                    'data:text/javascript;charset=utf-8,' +
                    encodeURIComponent(source);

                await loadWith(vm, dataURL, unsandboxed);

                if (statusElement) {
                    statusElement.textContent = 'Loaded';
                }

                log('loaded extension through data URL', url);

            } catch (fallbackError) {
                if (statusElement) {
                    statusElement.textContent = 'Load failed';
                }

                console.error('[triflare] extension load failed', {
                    url,
                    directError,
                    fallbackError
                });

                W.alert(
                    'Could not load extension.\n\n' +
                    'Direct load: ' +
                    (directError?.message || directError) +
                    '\n' +
                    'Fallback load: ' +
                    (fallbackError?.message || fallbackError) +
                    '\n\n' +
                    'URL: ' + url
                );
            }
        } finally {
            if (
                target &&
                target.isConnected &&
                'disabled' in target
            ) {
                target.disabled = false;
            }
        }
    }

    // ---------------------------------------------------------------------
    // Project extension updater
    // ---------------------------------------------------------------------

    function versionFromUrl(value) {
        if (typeof value !== 'string') return '';

        const url = value.trim();

        let match = url.match(/\/versions\/([^/?#]+)\/download(?:[?#]|$)/i);

        if (match) {
            try {
                return decodeURIComponent(match[1]);
            } catch {
                return match[1];
            }
        }

        match = url.match(/-v?(\d+(?:\.\d+)+[A-Za-z0-9.+-]*)\.js(?:[?#]|$)/i);

        return match ? match[1] : '';
    }

    function embeddedKind(value) {
        if (typeof value !== 'string') return '';

        const url = value.trim();

        if (/^data:/i.test(url)) return 'embedded';

        if (
            /^(?:blob:|file:)/i.test(url) ||
            !/^[a-z][a-z0-9+.-]*:/i.test(url) ||
            /(?:^|\/)extensions\//i.test(url)
        ) {
            return 'file';
        }

        return '';
    }

    function fingerprint(value) {
        const text = String(value || '');
        let hash = 2166136261;

        for (let index = 0; index < text.length; index++) {
            hash ^= text.charCodeAt(index);
            hash = Math.imul(hash, 16777619);
        }

        return `${text.length}:${(hash >>> 0).toString(16)}`;
    }

    function compareVersions(a, b) {
        const left = String(a || '')
            .replace(/^v/i, '')
            .split(/[^0-9]+/)
            .filter(Boolean)
            .map(Number);

        const right = String(b || '')
            .replace(/^v/i, '')
            .split(/[^0-9]+/)
            .filter(Boolean)
            .map(Number);

        const length = Math.max(left.length, right.length);

        for (let index = 0; index < length; index++) {
            const x = left[index] || 0;
            const y = right[index] || 0;

            if (x !== y) return x < y ? -1 : 1;
        }

        const leftTail = String(a || '').replace(/^v/i, '');
        const rightTail = String(b || '').replace(/^v/i, '');

        if (leftTail === rightTail) return 0;

        return leftTail < rightTail ? -1 : 1;
    }

    function githubCandidateFor(extension) {
        if (!extension || extension.namespace !== 'sandisk') return '';

        const id = String(extension.id || '').toLowerCase();
        const folder = UPDATER_GITHUB_FOLDERS[id];

        if (!folder) return '';

        const version = str(extension.version);

        if (id === 'browserdata') {
            return version
                ? `${UPDATER_GITHUB_BASE}${folder}/browserData-${version}.js`
                : '';
        }

        return `${UPDATER_GITHUB_BASE}${folder}/dist/extension.js`;
    }

    function githubSourceFor(extension) {
        const key = `${extension.key}@${extension.version || ''}`;
        let entry = githubSources.get(key);

        if (!entry) {
            entry = {
                candidate: githubCandidateFor(extension),
                url: '',
                checked: false,
                pending: null
            };

            githubSources.set(key, entry);
        }

        if (entry.candidate && !entry.checked && !entry.pending) {
            entry.pending = probe(entry.candidate).then(ok => {
                entry.checked = true;
                entry.pending = null;
                entry.url = ok ? entry.candidate : '';

                if (ok) {
                    updaterState.lastScan = 0;
                    schedule();
                }
            }).catch(error => {
                warn('could not check GitHub extension source', extension.key, error);
                entry.checked = true;
                entry.pending = null;
            });
        }

        return entry.url;
    }

    function preferredLatestURL(extension) {
        if (!extension) return '';

        if (extension.namespace === 'sandisk') {
            const githubUrl = githubSourceFor(extension);

            if (githubUrl) return githubUrl;
        }

        return extension.dl || '';
    }

    function findMarketplaceExtension(projectId, url) {
        if (!extensions.length) return null;

        const byKey = new Map();

        for (const extension of extensions) {
            byKey.set(String(extension.key || '').toLowerCase(), extension);
        }

        const urlText = String(url || '');
        const apiMatch = urlText.match(
            /marketplace\.sdisk\.us\/(?:api\/v1\/)?@([^/?#]+)\/([^/?#]+)/i
        );

        if (apiMatch) {
            const key = `${apiMatch[1].toLowerCase()}/${apiMatch[2].toLowerCase()}`;

            if (byKey.has(key)) return byKey.get(key);
        }

        const folderMatch = urlText.match(
            /(?:exts\.sdisk\.us|raw\.githubusercontent\.com\/mc20000-01\/extensions\/[^/]+\/|github\.com\/mc20000-01\/extensions\/(?:blob|raw)\/[^/]+\/)([^/?#]+)/i
        );

        const ids = [];

        const lowerId = String(projectId || '').toLowerCase();

        if (lowerId) ids.push(lowerId);

        if (folderMatch) ids.push(folderMatch[1].toLowerCase());

        let fallback = null;

        for (const id of ids) {
            for (const extension of extensions) {
                if (String(extension.id || '').toLowerCase() !== id) continue;

                if (extension.namespace === 'sandisk') return extension;

                if (!fallback) fallback = extension;
            }
        }

        return fallback;
    }

    function getProjectExtensionUrls(vm) {
        const result = {};
        const manager = vm?.extensionManager;

        try {
            if (manager && typeof manager.getExtensionURLs === 'function') {
                const urls = manager.getExtensionURLs();

                if (urls && typeof urls === 'object') {
                    for (const [id, url] of Object.entries(urls)) {
                        if (typeof url === 'string' && url) result[id] = url;
                    }
                }

                return result;
            }
        } catch (error) {
            warn('could not read project extension URLs from VM', error);
        }

        try {
            const loaded = manager?._loadedExtensions;
            const workerURLs = manager?.workerURLs;

            if (
                loaded &&
                typeof loaded.entries === 'function' &&
                workerURLs &&
                typeof workerURLs === 'object'
            ) {
                for (const [id, serviceName] of loaded.entries()) {
                    const workerId = Number(String(serviceName).split('.')[1]);

                    if (
                        Number.isFinite(workerId) &&
                        typeof workerURLs[workerId] === 'string'
                    ) {
                        result[id] = workerURLs[workerId];
                    }
                }

                if (Object.keys(result).length) return result;
            }
        } catch (error) {
            warn('could not read loaded extension URLs', error);
        }

        try {
            if (typeof vm?.toJSON === 'function') {
                const json = JSON.parse(vm.toJSON());

                if (json.extensionURLs && typeof json.extensionURLs === 'object') {
                    for (const [id, url] of Object.entries(json.extensionURLs)) {
                        if (typeof url === 'string' && url) result[id] = url;
                    }
                }
            }
        } catch (error) {
            warn('could not read extensionURLs from project JSON', error);
        }

        return result;
    }

    function scanProjectUpdates(vm) {
        if (!vm || !extensions.length) return [];

        const urls = getProjectExtensionUrls(vm);
        const items = [];
        const seen = new Set();

        for (const [projectId, oldUrl] of Object.entries(urls)) {
            const extension = findMarketplaceExtension(projectId, oldUrl);

            if (!extension || !extension.dl) continue;

            const newUrl = preferredLatestURL(extension);

            if (!newUrl) continue;

            const dedupeKey = `${extension.key}:${projectId}`;

            if (seen.has(dedupeKey)) continue;

            seen.add(dedupeKey);

            const source = embeddedKind(oldUrl);
            const oldVersion = source ? '' : versionFromUrl(oldUrl);
            const latestVersion = str(extension.version);
            let outdated = false;

            if (oldUrl !== newUrl) {
                if (source) {
                    // Embedded extensions (data URLs) and extensions loaded from
                    // project files are replaced with the latest hosted build.
                    outdated = true;
                } else if (oldVersion && latestVersion) {
                    const comparison = compareVersions(oldVersion, latestVersion);

                    if (comparison < 0) {
                        outdated = true;
                    } else if (comparison === 0) {
                        const githubTarget =
                            /raw\.githubusercontent\.com\/mc20000-01\/extensions\//i.test(newUrl);

                        const alreadyGithub =
                            /raw\.githubusercontent\.com\/mc20000-01\/extensions\//i.test(oldUrl);

                        outdated =
                            extension.namespace === 'sandisk' &&
                            githubTarget &&
                            !alreadyGithub;
                    }
                } else {
                    outdated = true;
                }
            }

            if (!outdated) continue;

            items.push({
                projectId,
                id: extension.id,
                key: extension.key,
                name: extension.name,
                oldUrl,
                newUrl,
                oldVersion,
                latestVersion,
                source,
                namespace: extension.namespace,
                unsandboxed: extension.unsandboxed === true,
                extension
            });
        }

        return items;
    }

    function refreshUpdaterPlan(force = false, vmOverride = null) {
        const now = Date.now();

        if (updaterState.statusUntil && now > updaterState.statusUntil) {
            updaterState.status = '';
            updaterState.statusUntil = 0;
        }

        if (updaterState.busy && !force) return updaterState.items;

        if (!force && now - updaterState.lastScan < 1000) {
            return updaterState.items;
        }

        let vm = vmOverride;

        if (!vm) {
            const modern = findModernExtensionUI();
            const legacyGrid = modern ? null : findLegacyGrid();

            vm = getVM(
                modern?.container ||
                legacyGrid ||
                document.body
            );
        }

        updaterState.vm = vm;
        updaterState.lastScan = now;
        updaterState.items = vm ? scanProjectUpdates(vm) : [];

        return updaterState.items;
    }

    function restoreManagerURL(vm, id, url) {
        try {
            const manager = vm?.extensionManager;
            const key = String(id || '').toLowerCase();
            const loaded = manager?._loadedExtensions;
            const serviceName = loaded?.get?.(key) || loaded?.get?.(id);

            if (!serviceName || !manager.workerURLs) return;

            const workerId = Number(String(serviceName).split('.')[1]);

            if (!Number.isFinite(workerId)) return;

            manager.workerURLs[workerId] = url;
        } catch (error) {
            warn('could not restore extension URL on manager', error);
        }
    }

    function dedupeExtensionCategory(vm, id) {
        try {
            const runtime = vm?.runtime;
            const key = String(id || '').toLowerCase();

            if (!runtime || !Array.isArray(runtime._blockInfo)) return;

            const matches = runtime._blockInfo.filter(
                info => String(info?.id || '').toLowerCase() === key
            );

            if (matches.length < 2) return;

            const newest = matches[matches.length - 1];

            runtime._blockInfo = runtime._blockInfo.filter(info => {
                if (String(info?.id || '').toLowerCase() !== key) return true;
                return info === newest;
            });

            if (typeof vm.refreshWorkspace === 'function') {
                vm.refreshWorkspace();
            } else if (typeof runtime.emit === 'function') {
                runtime.emit('workspaceUpdate');
            }
        } catch (error) {
            warn('could not clean duplicate extension category', error);
        }
    }

    async function loadExtensionUpdate(vm, item) {
        try {
            await loadWith(vm, item.newUrl, item.unsandboxed);
        } catch (directError) {
            warn(
                'direct update load failed; retrying with a userscript-fetched data URL',
                item.key,
                directError
            );

            const source = await request(item.newUrl);

            const dataURL =
                'data:text/javascript;charset=utf-8,' +
                encodeURIComponent(source);

            await loadWith(vm, dataURL, item.unsandboxed);
        }

        restoreManagerURL(vm, item.id, item.newUrl);
        dedupeExtensionCategory(vm, item.id);
    }

    function buildUpdaterNode(doc) {
        const node = doc.createElement('div');

        node.className = 'triflare-updater';
        node.dataset.triflareUpdater = '';
        node.hidden = true;

        return node;
    }

    function renderUpdaterNode(node) {
        if (!node || !node.ownerDocument) return;

        const doc = node.ownerDocument;

        installModernStyles(doc);

        const items = updaterState.items;
        const status = updaterState.status;

        const visible =
            updaterState.busy ||
            items.length > 0 ||
            !!status;

        const signature = [
            visible ? '1' : '0',
            updaterState.busy ? '1' : '0',
            status,
            items
                .map(item =>
                    `${item.key}:${item.source}:${fingerprint(item.oldUrl)}:${item.newUrl}`
                )
                .join('|')
        ].join('\n');

        if (node.dataset.triflareUpdaterSignature === signature) {
            node.hidden = !visible;
            return;
        }

        node.dataset.triflareUpdaterSignature = signature;
        node.hidden = !visible;
        node.replaceChildren();

        if (!visible) return;

        const info = doc.createElement('div');
        info.className = 'triflare-updater-info';

        const title = doc.createElement('div');
        title.className = 'triflare-updater-title';

        title.textContent = updaterState.busy
            ? 'Updating project extensions…'
            : items.length
                ? `${items.length} extension${items.length === 1 ? '' : 's'} can be updated`
                : 'Extension updater';

        info.appendChild(title);

        if (items.length) {
            const list = doc.createElement('div');
            list.className = 'triflare-updater-list';

            const names = items.slice(0, 4).map(item => {
                const from = item.oldVersion
                    ? ` v${item.oldVersion}`
                    : item.source
                        ? ` (${item.source})`
                        : '';

                const to = item.latestVersion
                    ? ` → v${item.latestVersion}`
                    : '';

                return `${item.name}${from}${to}`;
            });

            if (items.length > 4) {
                names.push(`+${items.length - 4} more`);
            }

            list.textContent = names.join(' · ');
            info.appendChild(list);
        }

        node.appendChild(info);

        if (items.length && !updaterState.busy) {
            const button = doc.createElement('button');

            button.type = 'button';
            button.className = 'triflare-updater-button';
            button.textContent = items.length === 1
                ? `Update ${items[0].name}`
                : 'Update all extensions';

            button.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                runUpdater();
            });

            node.appendChild(button);
        }

        if (status) {
            const statusElement = doc.createElement('div');
            statusElement.className = 'triflare-updater-status';
            statusElement.textContent = status;
            node.appendChild(statusElement);
        }
    }

    async function runUpdater() {
        if (updaterState.busy) return;

        const modern = findModernExtensionUI();
        const legacyGrid = modern ? null : findLegacyGrid();

        const vm =
            updaterState.vm ||
            getVM(modern?.container || legacyGrid || document.body);

        if (!vm) {
            updaterState.status = 'Could not find the editor VM.';
            updaterState.statusUntil = Date.now() + 6000;
            schedule();
            return;
        }

        refreshUpdaterPlan(true, vm);

        const items = updaterState.items.slice();

        if (!items.length) return;

        updaterState.busy = true;
        updaterState.status = '';
        schedule();

        let updated = 0;
        const failed = [];

        for (const item of items) {
            updaterState.status = `Updating ${item.name}…`;
            schedule();

            try {
                await loadExtensionUpdate(vm, item);
                updated++;
                log(
                    'updated extension',
                    item.key,
                    'from',
                    item.oldUrl,
                    'to',
                    item.newUrl
                );
            } catch (error) {
                warn('failed to update extension', item.key, error);
                failed.push(`${item.name}: ${error?.message || error}`);
            }
        }

        updaterState.busy = false;
        updaterState.status = failed.length
            ? `Updated ${updated}; failed: ${failed.join('; ')}`
            : `Updated ${updated} extension${updated === 1 ? '' : 's'}. Save the project to keep the new URLs.`;
        updaterState.statusUntil = Date.now() + 9000;
        updaterState.lastScan = 0;
        schedule();

        setTimeout(() => {
            if (Date.now() >= updaterState.statusUntil) {
                updaterState.status = '';
                updaterState.statusUntil = 0;
                schedule();
            }
        }, 9200);
    }

    function syncModernUpdater(vm) {
        if (!modernRoot) return;

        refreshUpdaterPlan(false, vm);

        const node = $('[data-triflare-updater]', modernRoot);

        if (node) renderUpdaterNode(node);
    }

    function syncLegacyUpdater(grid, vm) {
        refreshUpdaterPlan(false, vm);

        const doc = grid.ownerDocument || document;

        if (!legacyUpdater || legacyUpdater.ownerDocument !== doc) {
            legacyUpdater = buildUpdaterNode(doc);
            legacyUpdater.classList.add('triflare-updater-legacy');
        }

        if (legacyUpdater.parentElement !== grid) {
            grid.insertBefore(legacyUpdater, grid.firstChild);
        }

        legacyUpdater.style.gridColumn = '1 / -1';
        renderUpdaterNode(legacyUpdater);
    }

    function isTopBarClass(element) {
        const classes = typeof element?.className === 'string'
            ? element.className.split(/\s+/).filter(Boolean)
            : [];

        return classes.some(name =>
            /^gui_menu-bar-position_/.test(name) ||
            /^menu-bar_menu-bar-position_/.test(name) ||
            (
                /^menu-bar_menu-bar_/.test(name) &&
                !/^menu-bar_menu-bar-(?:item|position|button|icon)/.test(name)
            )
        );
    }

    function findTopBar() {
        for (const selector of TOP_BAR_SELECTORS) {
            const candidates = $$(selector).filter(element =>
                isTopBarClass(element) &&
                !element.closest('[data-triflare-root], [data-triflare-updater]') &&
                element.getClientRects().length > 0
            );

            if (candidates.length) return candidates[candidates.length - 1];
        }

        const fallback = $$('#app [class*="menu-bar"]').filter(element =>
            !element.closest('[data-triflare-root], [data-triflare-updater]') &&
            element.getClientRects().length > 0
        ).sort((left, right) =>
            (right.getBoundingClientRect?.().width || 0) -
            (left.getBoundingClientRect?.().width || 0)
        );

        return fallback[0] || null;
    }

    function buildTopBarUpdater(doc) {
        const node = doc.createElement('button');

        node.type = 'button';
        node.className = 'triflare-topbar-updater';
        node.dataset.triflareUpdater = '';
        node.hidden = true;

        node.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            runUpdater();
        });

        return node;
    }

    function renderTopBarUpdater(node) {
        if (!node) return;

        const items = updaterState.items;
        const busy = updaterState.busy;
        const visible = busy || items.length > 0;

        const title = items.map(item => {
            const from = item.oldVersion
                ? ` v${item.oldVersion}`
                : item.source
                    ? ` (${item.source})`
                    : '';

            const to = item.latestVersion
                ? ` → v${item.latestVersion}`
                : '';

            return `${item.name}${from}${to}`;
        }).join(' · ');

        const signature = [
            visible ? '1' : '0',
            busy ? '1' : '0',
            items
                .map(item =>
                    `${item.key}:${item.source}:${fingerprint(item.oldUrl)}:${item.newUrl}`
                )
                .join('|')
        ].join('\n');

        if (node.dataset.triflareTopbarSignature === signature) {
            node.hidden = !visible;
            return;
        }

        node.dataset.triflareTopbarSignature = signature;
        node.hidden = !visible;
        node.disabled = busy;

        node.textContent = busy
            ? 'Updating extensions…'
            : items.length === 1
                ? `Update ${items[0].name}`
                : `Update extensions (${items.length})`;

        node.title = title || 'Update project extensions';
    }

    function syncTopBarUpdater() {
        const bar = findTopBar();

        if (!bar) {
            if (topBarUpdater && !topBarUpdater.isConnected) {
                topBarUpdater = null;
            }
            return;
        }

        const doc = bar.ownerDocument || document;

        if (!topBarUpdater || topBarUpdater.ownerDocument !== doc) {
            topBarUpdater = buildTopBarUpdater(doc);
        }

        if (topBarUpdater.parentElement !== bar) {
            bar.appendChild(topBarUpdater);
        }

        installModernStyles(doc);
        refreshUpdaterPlan(false, getVM(bar));
        renderTopBarUpdater(topBarUpdater);
    }

    // ---------------------------------------------------------------------
    // MistWarp's newer ExtensionWindow UI
    // ---------------------------------------------------------------------

    // MistWarp uses WindowManager's NativeAddonWindow on editor builds with
    // EditorPreload. In that mode #extensionLibrary is NOT in the editor tab:
    // its DOM is rendered into an about:blank popup owned by window.wm.

    function getManagedExtensionWindow() {
        let manager = null;
        let managedWindow = null;

        try {
            manager = W.wm || window.wm || null;

            managedWindow =
                manager?.getWindow?.('extensionLibrary') || null;

        } catch (error) {
            warn('could not inspect MistWarp WindowManager', error);
        }

        if (!managedWindow) return null;

        let popup = null;
        let doc = null;
        let shell = managedWindow.element || null;

        try {
            if (managedWindow.popup && !managedWindow.popup.closed) {
                popup = managedWindow.popup;
                doc = popup.document;
            }
        } catch (error) {
            warn('MistWarp extension popup is not same-origin accessible', error);
        }

        if (!doc) {
            try {
                doc = shell?.ownerDocument || null;
            } catch (error) {
                warn('could not read extension window document', error);
            }
        }

        if (!doc || !shell) return null;

        const visible = popup
            ? !popup.closed
            : managedWindow.isVisible !== false && shell.isConnected;

        return {
            manager,
            window: managedWindow,
            popup,
            doc,
            shell,
            visible
        };
    }

    function extensionUIFromWindow(context) {
        if (!context?.doc || !context?.shell) return null;

        const doc = context.doc;
        const shell = context.shell;

        // The actual MistWarp DOM is:
        // .addon-window.modal-window
        //   > .addon-window-content
        //     > .modal-window-content (React portal)
        //       > ... input / .side / .list

        const addonContent = $(
            '.addon-window-content',
            shell
        ) || shell;

        const portalContent = $(
            '.modal-window-content, [class*="windowed-modal-content"]',
            addonContent
        ) || addonContent;

        const input = $('input[type="text"], input:not([type])', portalContent);

        if (!input) return null;

        const label = input.closest('label');
        const bar = label?.parentElement;
        const side = bar?.parentElement;

        if (!bar || !side) return null;

        const list = Array.from(side.children).find(
            child => child !== bar
        );

        if (!list) return null;

        const gridMode =
            !!portalContent.querySelector(
                '[class*="body-grid"], [class*="bodyGrid"]'
            ) ||
            !!list.querySelector('button[data-extension-card]');

        return {
            container: shell,
            portalContent,
            input,
            list,
            gridMode,
            doc,
            popup: context.popup,
            windowObject: context.window
        };
    }

    function findModernExtensionUI() {
        // First use the real WindowManager handle. This is required for
        // MistWarp's popup-backed extension library.

        const managed = getManagedExtensionWindow();

        if (managed?.visible) {
            const ui = extensionUIFromWindow(managed);

            if (ui) return ui;
        }

        // Fallback for older MistWarp builds and non-popup compatible forks.

        const shells = [
            ...$$('.addon-window.modal-window'),
            ...$$('.modal-window')
        ].filter((element, index, all) =>
            all.indexOf(element) === index
        );

        for (const shell of shells) {
            const context = {
                doc: shell.ownerDocument || document,
                shell,
                popup: null,
                window: null,
                visible: !!shell.getClientRects().length
            };

            const ui = extensionUIFromWindow(context);

            if (ui) return ui;
        }

        // Generic marker fallback for builds which rename the window shell.

        const markerDocuments = [document];

        for (const doc of markerDocuments) {
            const markers = $$(
                'ul[role="listbox"], button[data-extension-card]',
                doc
            );

            for (const marker of markers) {
                const shell =
                    marker.closest('.addon-window, .modal-window') ||
                    marker.closest('[class*="windowed-modal-content"]');

                if (!shell) continue;

                const context = {
                    doc,
                    shell,
                    popup: null,
                    window: null,
                    visible: !!shell.getClientRects().length
                };

                const ui = extensionUIFromWindow(context);

                if (ui) return ui;
            }
        }

        return null;
    }

    function watchDocument(doc) {
        if (!doc || observedDocuments.has(doc)) return;

        observedDocuments.add(doc);

        try {
            const Observer =
                doc.defaultView?.MutationObserver ||
                MutationObserver;

            const observer = new Observer(records => {
                const relevant = records.some(record => {
                    const target =
                        record.target.nodeType === Node.ELEMENT_NODE
                            ? record.target
                            : record.target.parentElement;

                    return !target?.closest?.('[data-triflare-root], [data-triflare-updater]');
                });

                if (relevant) schedule();
            });

            if (doc.documentElement) {
                observer.observe(doc.documentElement, {
                    childList: true,
                    subtree: true
                });
            }

            doc.addEventListener('input', schedule, true);

            doc.addEventListener(
                'click',
                () => setTimeout(schedule, 0),
                true
            );

        } catch (error) {
            warn(
                'could not attach observer to extension window document',
                error
            );
        }
    }

    function scheduleWindowSync() {
        // NativeAddonWindow.show() writes its popup document synchronously,
        // while the React portal is populated on the following render pass.

        for (const delay of [0, 60, 180, 450]) {
            setTimeout(() => {
                const ui = findModernExtensionUI();

                if (ui) {
                    watchDocument(ui.doc);
                }

                schedule();
            }, delay);
        }
    }

    function hookWindowManager() {
        let manager;

        try {
            manager = W.wm || window.wm;
        } catch {
            manager = null;
        }

        if (!manager || typeof manager.createWindow !== 'function') {
            return false;
        }

        const attachShowHook = managedWindow => {
            if (!managedWindow || managedWindow.__triflareShowHook) {
                return;
            }

            const originalShow = managedWindow.show;

            if (typeof originalShow !== 'function') return;

            try {
                managedWindow.show = function (...args) {
                    const result = originalShow.apply(this, args);

                    scheduleWindowSync();

                    return result;
                };

                managedWindow.__triflareShowHook = true;

            } catch (error) {
                warn('could not hook extension window show()', error);
            }
        };

        try {
            const existing = manager.getWindow?.('extensionLibrary');

            if (existing) {
                attachShowHook(existing);
            }

            if (!manager.__triflareCreateWindowHook) {
                const originalCreateWindow = manager.createWindow;

                const wrappedCreateWindow = function (...args) {
                    const created = originalCreateWindow.apply(this, args);

                    if (args[0]?.id === 'extensionLibrary') {
                        attachShowHook(created);
                        scheduleWindowSync();
                    }

                    return created;
                };

                wrappedCreateWindow.__triflareWrapped = true;

                manager.createWindow = wrappedCreateWindow;
                manager.__triflareCreateWindowHook = true;
            }

            managerHookInstalled = true;

            return true;

        } catch (error) {
            warn('could not hook MistWarp WindowManager', error);
            return false;
        }
    }

    // ---------------------------------------------------------------------
    // Marketplace UI styling
    // ---------------------------------------------------------------------

    function installModernStyles(doc = document) {
        if ($('#triflare-marketplace-styles', doc)) return;

        const style = doc.createElement('style');
        style.id = 'triflare-marketplace-styles';

        style.textContent = `
            [data-triflare-root] {
                display: block;
                box-sizing: border-box;
                width: 100%;
                margin: 1rem 0 0;
                padding: 0.75rem 0 1rem;
                border-top: 1px solid color-mix(in srgb, currentColor 15%, transparent);
                color: inherit;
                font: inherit;
            }

            [data-triflare-root] *,
            [data-triflare-root] *::before,
            [data-triflare-root] *::after {
                box-sizing: border-box;
            }

            .triflare-updater {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 0.65rem 0.75rem;
                box-sizing: border-box;
                width: calc(100% - 1.25rem);
                margin: 0 0.625rem 0.75rem;
                padding: 0.65rem 0.75rem;
                border: 1px solid color-mix(in srgb, currentColor 16%, transparent);
                border-radius: 0.75rem;
                background: color-mix(in srgb, currentColor 4%, transparent);
                color: inherit;
                font: inherit;
            }

            .triflare-updater[hidden] {
                display: none;
            }

            .triflare-updater-legacy {
                margin: 0 0 0.75rem;
            }

            .triflare-updater-info {
                flex: 1 1 14rem;
                min-width: 0;
            }

            .triflare-updater-title {
                font-size: 0.82rem;
                font-weight: 700;
                line-height: 1.3;
            }

            .triflare-updater-list {
                margin-top: 0.2rem;
                overflow: hidden;
                opacity: 0.72;
                font-size: 0.7rem;
                line-height: 1.4;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .triflare-updater-button {
                flex: 0 0 auto;
                padding: 0.42rem 0.75rem;
                border: 1px solid var(--looks-secondary, #4c97ff);
                border-radius: 0.5rem;
                background: var(--looks-secondary, #4c97ff);
                color: #fff;
                font: inherit;
                font-size: 0.78rem;
                font-weight: 600;
                cursor: pointer;
            }

            .triflare-updater-button:hover {
                filter: brightness(1.06);
            }

            .triflare-updater-button:focus-visible {
                outline: 2px solid var(--looks-secondary, #4c97ff);
                outline-offset: 2px;
            }

            .triflare-updater-status {
                flex: 1 0 100%;
                opacity: 0.75;
                font-size: 0.7rem;
                line-height: 1.35;
            }

            .triflare-topbar-updater {
                display: inline-flex;
                align-items: center;
                align-self: center;
                box-sizing: border-box;
                height: 2rem;
                margin: 0 0.35rem;
                padding: 0 0.7rem;
                border: 1px solid var(--looks-secondary, #4c97ff);
                border-radius: 0.4rem;
                background: var(--looks-secondary, #4c97ff);
                color: #fff;
                font: inherit;
                font-size: 0.75rem;
                font-weight: 600;
                white-space: nowrap;
                cursor: pointer;
            }

            .triflare-topbar-updater[hidden] {
                display: none;
            }

            .triflare-topbar-updater:hover {
                filter: brightness(1.06);
            }

            .triflare-topbar-updater:disabled {
                opacity: 0.65;
                cursor: default;
            }

            .triflare-topbar-updater:focus-visible {
                outline: 2px solid var(--looks-secondary, #4c97ff);
                outline-offset: 2px;
            }

            .triflare-marketplace-heading {
                display: flex;
                align-items: baseline;
                justify-content: space-between;
                gap: 0.75rem;
                padding: 0 0.625rem 0.75rem;
                font-size: 0.9rem;
                font-weight: 700;
            }

            .triflare-marketplace-count {
                opacity: 0.65;
                font-size: 0.75rem;
                font-weight: 500;
            }

            .triflare-marketplace-cards {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
                gap: 0.875rem;
                padding: 0 0.625rem;
            }

            .triflare-marketplace-root[data-view="list"] .triflare-marketplace-cards {
                grid-template-columns: minmax(0, 1fr);
                gap: 0.25rem;
            }

            .triflare-marketplace-card {
                display: grid;
                grid-template-columns: minmax(0, 1fr);
                align-content: start;
                min-width: 0;
                overflow: hidden;
                padding: 0;
                border: 1px solid color-mix(in srgb, currentColor 14%, transparent);
                border-radius: 0.75rem;
                background: color-mix(in srgb, currentColor 3%, transparent);
                color: inherit;
                font: inherit;
                text-align: left;
                cursor: pointer;
                transition: background 120ms ease, border-color 120ms ease, transform 120ms ease;
            }

            .triflare-marketplace-card:hover {
                border-color: color-mix(in srgb, currentColor 32%, transparent);
                background: color-mix(in srgb, currentColor 7%, transparent);
                transform: translateY(-1px);
            }

            .triflare-marketplace-card:focus-visible {
                outline: 2px solid var(--looks-secondary, #4c97ff);
                outline-offset: 2px;
            }

            .triflare-marketplace-art {
                display: block;
                width: 100%;
                aspect-ratio: 600 / 260;
                object-fit: contain;
                background: color-mix(in srgb, currentColor 5%, transparent);
            }

            .triflare-marketplace-copy {
                display: grid;
                min-width: 0;
                gap: 0.3rem;
                padding: 0.65rem 0.75rem 0.75rem;
            }

            .triflare-marketplace-name {
                overflow: hidden;
                font-size: 0.9rem;
                font-weight: 700;
                line-height: 1.25;
                text-overflow: ellipsis;
            }

            .triflare-marketplace-description {
                display: -webkit-box;
                overflow: hidden;
                color: color-mix(in srgb, currentColor 76%, transparent);
                font-size: 0.75rem;
                line-height: 1.4;
                -webkit-box-orient: vertical;
                -webkit-line-clamp: 3;
            }

            .triflare-marketplace-author {
                overflow: hidden;
                color: color-mix(in srgb, currentColor 62%, transparent);
                font-size: 0.7rem;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .triflare-marketplace-status {
                min-height: 1em;
                color: color-mix(in srgb, currentColor 70%, transparent);
                font-size: 0.68rem;
            }

            .triflare-marketplace-root[data-view="list"] .triflare-marketplace-card {
                display: grid;
                grid-template-columns: 3.25rem minmax(0, 1fr);
                align-items: center;
                gap: 0.75rem;
                min-height: 4.25rem;
                padding: 0.375rem;
                border: 0;
                background: transparent;
                transform: none;
            }

            .triflare-marketplace-root[data-view="list"] .triflare-marketplace-card:hover {
                background: color-mix(in srgb, currentColor 7%, transparent);
            }

            .triflare-marketplace-root[data-view="list"] .triflare-marketplace-art {
                width: 3.25rem;
                height: 3.25rem;
                aspect-ratio: 1;
                border-radius: 0.5rem;
            }

            .triflare-marketplace-root[data-view="list"] .triflare-marketplace-copy {
                gap: 0.15rem;
                padding: 0;
            }

            .triflare-marketplace-root[data-view="list"] .triflare-marketplace-description {
                -webkit-line-clamp: 2;
            }

            .triflare-marketplace-empty {
                padding: 0.75rem 0.625rem;
                opacity: 0.7;
                font-size: 0.8rem;
            }

            @media (max-width: 560px) {
                .triflare-marketplace-cards {
                    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
                }
            }
        `;

        (doc.head || doc.documentElement).appendChild(style);
    }

    function createModernRoot(doc = document) {
        const root = doc.createElement('section');

        root.className = 'triflare-marketplace-root';
        root.dataset.triflareRoot = '';

        root.setAttribute(
            'aria-label',
            'Triflare Marketplace extensions'
        );

        const heading = doc.createElement('div');
        heading.className = 'triflare-marketplace-heading';

        const title = doc.createElement('span');
        title.textContent = 'Triflare Marketplace';
        heading.appendChild(title);

        const count = doc.createElement('span');
        count.className = 'triflare-marketplace-count';
        count.dataset.triflareCount = '';
        heading.appendChild(count);

        const updater = doc.createElement('div');
        updater.className = 'triflare-updater';
        updater.dataset.triflareUpdater = '';
        updater.hidden = true;

        const cards = doc.createElement('div');
        cards.className = 'triflare-marketplace-cards';
        cards.dataset.triflareCards = '';

        const empty = doc.createElement('div');
        empty.className = 'triflare-marketplace-empty';
        empty.dataset.triflareEmpty = '';
        empty.textContent = 'No marketplace extensions match this search.';
        empty.hidden = true;

        root.append(heading, updater, cards, empty);

        return root;
    }

    function makeModernCard(extension, doc = document) {
        const card = doc.createElement('button');

        card.type = 'button';
        card.className = 'triflare-marketplace-card';

        card.dataset.q = [
            extension.name,
            extension.desc,
            extension.by,
            extension.id,
            extension.namespace
        ].join(' ').toLowerCase();

        card.setAttribute(
            'aria-label',
            `Load ${extension.name} by ${extension.by}`
        );

        const image = doc.createElement('img');

        image.className = 'triflare-marketplace-art';
        image.alt = '';
        image.loading = 'lazy';
        image.draggable = false;
        image.src = cardArt(extension);

        const usePlaceholder = () => {
            image.removeEventListener('error', usePlaceholder);
            image.src = placeholder(extension);
        };

        image.addEventListener('error', usePlaceholder);

        const copy = doc.createElement('span');
        copy.className = 'triflare-marketplace-copy';

        const name = doc.createElement('span');
        name.className = 'triflare-marketplace-name';
        name.textContent = extension.name;

        const description = doc.createElement('span');
        description.className = 'triflare-marketplace-description';
        description.textContent =
            extension.desc || 'No description provided.';

        const author = doc.createElement('span');
        author.className = 'triflare-marketplace-author';

        author.textContent =
            `${extension.by}${extension.version ? ` · v${extension.version}` : ''}`;

        const status = doc.createElement('span');
        status.className = 'triflare-marketplace-status';
        status.dataset.triflareStatus = '';

        copy.append(name, description, author, status);
        card.append(image, copy);

        card.addEventListener('click', () => {
            let downloadURL;

            try {
                downloadURL = new URL(extension.dl, API);
            } catch (error) {
                W.alert(`Invalid extension download URL: ${extension.dl}`);
                return;
            }

            if (downloadURL.protocol !== 'https:') {
                W.alert('Triflare blocked a non-HTTPS extension URL.');
                return;
            }

            openExtension(
                downloadURL.href,
                card,
                extension.unsandboxed,
                status
            );
        });

        return card;
    }

    function renderModernCards() {
        if (!modernRoot) return;

        const cards = $('[data-triflare-cards]', modernRoot);
        if (!cards) return;

        const doc = modernRoot.ownerDocument || document;

        cards.replaceChildren(
            ...extensions.map(extension =>
                makeModernCard(extension, doc)
            )
        );

        $('[data-triflare-count]', modernRoot).textContent =
            `${extensions.length} extensions`;

        modernSignature =
            `${extensions.length}:${extensions.map(extension => extension.key + '@' + extension.version).join('|')}`;
    }

    function filterModern(ui) {
        if (!modernRoot) return;

        const query = (ui.input?.value || '').trim().toLowerCase();
        const words = query.split(/\s+/).filter(Boolean);

        const cards = $$(
            '[data-triflare-cards] > .triflare-marketplace-card',
            modernRoot
        );

        let visible = 0;

        for (const card of cards) {
            const matches = words.every(
                word => (card.dataset.q || '').includes(word)
            );

            card.hidden = !matches;

            if (matches) visible++;
        }

        const empty = $('[data-triflare-empty]', modernRoot);

        if (empty) {
            empty.hidden = visible !== 0;
        }

        const count = $('[data-triflare-count]', modernRoot);

        if (count) {
            count.textContent = query
                ? `${visible} of ${cards.length}`
                : `${cards.length} extensions`;
        }
    }

    function syncModern(ui) {
        watchDocument(ui.doc);
        installModernStyles(ui.doc);

        if (!modernRoot || modernRoot.ownerDocument !== ui.doc) {
            modernRoot = createModernRoot(ui.doc);
            modernSignature = '';
        }

        modernRoot.dataset.view = ui.gridMode ? 'grid' : 'list';

        if (modernRoot.parentElement !== ui.list) {
            ui.list.appendChild(modernRoot);
        }

        const signature =
            `${extensions.length}:${extensions.map(extension => extension.key + '@' + extension.version).join('|')}`;

        if (extensions.length && signature !== modernSignature) {
            renderModernCards();
        }

        if (!extensions.length) {
            $('[data-triflare-count]', modernRoot).textContent =
                lastFetchError ? 'Marketplace unavailable' : 'Loading…';
        }

        filterModern(ui);
        syncModernUpdater(getVM(ui.container));
    }

    // ---------------------------------------------------------------------
    // Legacy featured-card library support (TurboWarp and compatible forks)
    // ---------------------------------------------------------------------

    function vmFromLegacyFiber(element) {
        return vmFromFiber(element);
    }

    function isLegacyExtensionLibrary(element) {
        if (!element) return false;

        if (element.closest('[class*="extension-library_"]')) {
            return true;
        }

        const modal = element.closest(LEGACY_MODAL);
        const title = modal && $('[class*="header-item-title"]', modal);

        return /extension/i.test(title?.textContent || '') ||
            !!element.querySelector('[class*="featured-item"]');
    }

    function findLegacyGrid() {
        const grids = $$(LEGACY_GRID).filter(
            grid => !grid.closest('[data-triflare-root]')
        );

        for (const grid of grids.reverse()) {
            if (isLegacyExtensionLibrary(grid)) {
                return grid;
            }
        }

        for (const modal of $$(LEGACY_MODAL)) {
            const card = $$(LEGACY_CARD, modal).find(item =>
                !item.closest('[data-triflare-root]') &&
                !/disabled/.test(String(item.className))
            );

            if (
                card?.parentElement &&
                isLegacyExtensionLibrary(card.parentElement)
            ) {
                return card.parentElement;
            }
        }

        return null;
    }

    function findLegacyTemplate(grid) {
        const cards = $$(LEGACY_CARD, grid).filter(element =>
            !element.closest('[data-triflare-root]') &&
            !/disabled/.test(String(element.className)) &&
            (
                $('img', element) ||
                $('[class*="card-icon"]', element)
            )
        );

        const outer = cards.filter(element =>
            !cards.some(other =>
                other !== element && other.contains(element)
            )
        );

        return outer.pop() || null;
    }

    function makeLegacyCard(extension) {
        let downloadURL;

        try {
            downloadURL = new URL(extension.dl, API);
        } catch {
            return null;
        }

        if (downloadURL.protocol !== 'https:') {
            return null;
        }

        const card = legacyTemplate.cloneNode(true);

        card.removeAttribute('id');

        card.dataset.q = [
            extension.name,
            extension.desc,
            extension.by,
            extension.id
        ].join(' ').toLowerCase();

        const image = $('img', card);

        const icon =
            image ||
            $('[class*="card-icon"]', card);

        const textLeaves = () =>
            $$('*', card).filter(node =>
                !node.children.length &&
                node.textContent.trim()
            );

        const leaves = textLeaves();

        const nameElement =
            $('[class*="library-item-name"], [class*="card-name"]', card) ||
            leaves[0];

        const descriptionElement =
            $('[class*="featured-description"], [class*="card-description"]', card) ||
            leaves.find(node => node !== nameElement);

        const keep = [
            nameElement,
            descriptionElement,
            icon
        ].filter(Boolean);

        $$(LEGACY_BADGES, card).forEach(node => {
            if (!keep.some(kept => node.contains(kept))) {
                node.remove();
            }
        });

        textLeaves().forEach(node => {
            if (
                node !== nameElement &&
                node !== descriptionElement
            ) {
                node.remove();
            }
        });

        if (nameElement) {
            nameElement.textContent = extension.name;
        }

        if (descriptionElement) {
            descriptionElement.textContent =
                extension.desc || extension.by;
        }

        const artwork = cardArt(extension);

        if (image) {
            image.removeAttribute('srcset');
            image.alt = extension.name;

            image.onerror = () => {
                image.onerror = null;
                image.src = placeholder(extension);
            };

            image.src = artwork;

        } else if (icon) {
            icon.style.backgroundImage =
                `url(${JSON.stringify(artwork)})`;

            icon.style.backgroundSize = 'cover';
            icon.style.backgroundPosition = 'center';
        }

        const click = event => {
            event.preventDefault();
            event.stopPropagation();

            openExtension(
                downloadURL.href,
                card,
                extension.unsandboxed,
                null
            );
        };

        card.addEventListener('click', click);

        card.addEventListener('keydown', event => {
            if (
                event.key === 'Enter' ||
                event.key === ' '
            ) {
                click(event);
            }
        });

        return card;
    }

    function buildLegacyBox() {
        legacyBox = document.createElement('div');

        legacyBox.dataset.triflareRoot = '';
        legacyBox.style.display = 'contents';

        for (const extension of extensions) {
            try {
                const card = makeLegacyCard(extension);

                if (card) {
                    legacyBox.appendChild(card);
                }

            } catch (error) {
                warn(
                    'skipped legacy marketplace card',
                    extension.key,
                    error
                );
            }
        }

        legacyLastKey = '';
    }

    function filterLegacy(grid) {
        const root =
            grid.closest(
                '[class*="extension-library_layout"], [class*="extension-library_content"]'
            ) ||
            grid.parentElement ||
            document;

        const input =
            $('[class*="filter_filter-input"], [class*="extension-library_search"] input', root) ||
            $('input', root);

        const query = (input?.value || '').trim().toLowerCase();

        const tags = $$(
            '[class*="tag-button_tag-button"]',
            root
        );

        const activeTag = $(
            '[class*="tag-button_active"]',
            root
        );

        let all = !activeTag || !tags.length || tags[0] === activeTag;

        const sidebarItems = $$(
            '[class*="modal-sidebar_item_"]',
            root
        );

        const selected = $(
            '[class*="modal-sidebar_itemSelected"]',
            root
        );

        if (sidebarItems.length && selected) {
            all =
                sidebarItems[0] === selected ||
                /^\s*all\b/i.test(selected.textContent);
        }

        const key =
            `${all}|${query}|${legacyBox.childElementCount}`;

        if (key === legacyLastKey) return;

        legacyLastKey = key;

        const words = query.split(/\s+/).filter(Boolean);

        for (const card of legacyBox.children) {
            card.style.display =
                all &&
                words.every(word =>
                    (card.dataset.q || '').includes(word)
                )
                    ? ''
                    : 'none';
        }
    }

    function syncLegacy() {
        if (!extensions.length) return;

        const grid = findLegacyGrid();
        if (!grid) return;

        if (!legacyTemplate) {
            const nativeTemplate = findLegacyTemplate(grid);

            if (!nativeTemplate) return;

            legacyTemplate = nativeTemplate.cloneNode(true);

            buildLegacyBox();
        }

        if (legacyBox.parentElement !== grid) {
            grid.appendChild(legacyBox);
            legacyLastKey = '';

        } else if (grid.lastElementChild !== legacyBox) {
            grid.appendChild(legacyBox);
        }

        filterLegacy(grid);
        syncLegacyUpdater(grid, getVM(grid));
    }

    // ---------------------------------------------------------------------
    // Shared sync, lifecycle, and debugging
    // ---------------------------------------------------------------------

    function sync() {
        if (!extensions.length) return;

        const modern = findModernExtensionUI();

        if (modern) {
            syncModern(modern);
            return;
        }

        syncLegacy();
    }

    function schedule() {
        if (queued) return;

        queued = true;

        requestAnimationFrame(() => {
            queued = false;

            try {
                sync();
            } catch (error) {
                console.error('[triflare] UI sync failed', error);
            }

            try {
                syncTopBarUpdater();
            } catch (error) {
                console.error('[triflare] top bar updater sync failed', error);
            }
        });
    }

    function start() {
        if (started) return;

        started = true;

        installModernStyles(document);
        watchDocument(document);
        hookWindowManager();

        const observer = new MutationObserver(() => schedule());

        observer.observe(document.documentElement, {
            childList: true,
            subtree: true
        });

        document.addEventListener('input', schedule, true);

        document.addEventListener(
            'click',
            () => setTimeout(schedule, 0),
            true
        );

        window.addEventListener('pageshow', schedule);
        window.addEventListener('focus', schedule);

        // WindowManager is a module global exposed as window.wm. Retry briefly
        // in case its bundle initializes just after this userscript.

        let attempts = 0;

        const retryHook = setInterval(() => {
            attempts++;

            if (hookWindowManager() || attempts >= 40) {
                clearInterval(retryHook);
            }
        }, 250);

        schedule();
    }

    W.triflareDebug = () => {
        const managed = getManagedExtensionWindow();
        const modern = findModernExtensionUI();
        const legacyGrid = findLegacyGrid();

        const vm = getVM(
            modern?.container ||
            legacyGrid ||
            document.body
        );

        const doc = modern?.doc || null;

        let popupURL = null;

        try {
            popupURL = managed?.popup?.location?.href || null;
        } catch {
            popupURL = '[inaccessible]';
        }

        return {
            version: VERSION,
            page: location.href,

            extensions: extensions.length,
            icons: extensions.filter(extension => extension.icon).length,

            lastFetchError: lastFetchError
                ? String(lastFetchError.message || lastFetchError)
                : null,

            windowManagerFound: !!(W.wm || window.wm),
            windowManagerHookInstalled: managerHookInstalled,

            extensionWindowFound: !!managed,
            extensionWindowVisible: !!managed?.visible,
            extensionWindowIsNativePopup: !!managed?.popup,
            extensionPopupURL: popupURL,
            extensionPopupAccessible: !!managed?.doc,
            extensionWindowShellFound: !!managed?.shell,

            modernUI: !!modern,
            modernGridMode: modern?.gridMode ?? null,
            modernInputFound: !!modern?.input,
            modernListFound: !!modern?.list,
            modernDocumentIsPopup: !!(modern?.popup),
            modernDocumentURL: doc?.URL || null,

            modernRootMounted: !!modernRoot?.isConnected,

            modernRootCardCount:
                modernRoot?.querySelectorAll(
                    '.triflare-marketplace-card'
                ).length || 0,

            legacyGridFound: !!legacyGrid,
            legacyTemplateFound: !!legacyTemplate,
            legacyBoxMounted: !!legacyBox?.isConnected,

            topBarFound: !!findTopBar(),
            topBarUpdaterMounted: !!topBarUpdater?.isConnected,

            updaterItems: updaterState.items.length,
            updaterSources: updaterState.items.map(
                item => `${item.key}:${item.source || 'url'}`
            ),
            updaterBusy: updaterState.busy,
            updaterStatus: updaterState.status || null,
            updaterMounted: !!(
                modernRoot?.querySelector('[data-triflare-updater]') ||
                legacyUpdater?.isConnected
            ),

            vmFound: !!vm,
            extensionManagerFound: !!vm?.extensionManager,

            loadExtensionURL:
                typeof vm?.extensionManager?.loadExtensionURL
        };
    };

    log(`starting userscript v${VERSION}`);

    start();

    fetchList().then(() => {
        hookWindowManager();
        schedule();
    });

})();
