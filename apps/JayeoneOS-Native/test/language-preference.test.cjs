const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { compileFunction } = require('node:vm');

const { createInstance } = require('i18next');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const jsxRuntime = require('react/jsx-runtime');
const ts = require('typescript');

const PREFERENCE = 'jayeone.native.language';
const READ_DEADLINE_MS = 2_000;

async function advanceTimers(context, milliseconds) {
    context.mock.timers.tick(milliseconds);
    await new Promise(setImmediate);
}

// Load the actual Native entry point, locale module, hook, and selector in
// Node. Replace the WebView, unrelated app startup, and plugin boundaries.
function loadNative(file, overrides, document) {
    const filename = resolve(__dirname, '../src', file);
    const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            jsx: ts.JsxEmit.ReactJSX,
            target: ts.ScriptTarget.ES2022,
            esModuleInterop: true,
        },
        fileName: filename,
    });
    const nativeRequire = createRequire(filename);
    const imports = (name) => Object.hasOwn(overrides, name) ? overrides[name] : nativeRequire(name);
    const module = { exports: {} };
    const run = compileFunction(outputText, ['require', 'exports', 'module', 'window', 'document'],
        { filename });
    run(imports, module.exports, module, {}, document);
    return module.exports;
}

function preferenceStore(initialValue = null) {
    let value = initialValue;
    return {
        async get({ key }) {
            assert.equal(key, PREFERENCE);
            return { value };
        },
        async set({ key, value: next }) {
            assert.equal(key, PREFERENCE);
            value = next;
        },
        async remove({ key }) {
            assert.equal(key, PREFERENCE);
            value = null;
        },
    };
}

function coldLaunch(preferences) {
    const i18n = createInstance();
    const remoteReads = [];
    class OfflineBackend {
        type = 'backend';
        // Simulate a blocked remote request. Startup must still finish.
        read(language) {
            remoteReads.push(language);
        }
    }

    const localeModule = loadNative('i18n/index.ts', {
        i18next: i18n,
        './supabase-backend': { SupabaseBackend: OfflineBackend },
        '@capacitor/preferences': { Preferences: preferences },
    });
    const { useCameraUI } = loadNative('hooks/useCameraUI.ts', { '../i18n': localeModule });

    let selector;
    let scanLocale;
    function capture(selectJsx) {
        return (type, props, key) => {
            if (type === 'select' && props['aria-label'] === 'Select Language') selector = props;
            return selectJsx(type, props, key);
        };
    }
    const { DiagnosticHUD } = loadNative('components/DiagnosticHUD.tsx', {
        '../i18n': localeModule,
        'react/jsx-runtime': { ...jsxRuntime, jsx: capture(jsxRuntime.jsx), jsxs: capture(jsxRuntime.jsxs) },
    });
    function ScanHUD() {
        const camera = useCameraUI();
        scanLocale = camera.currentLanguage;
        return React.createElement(DiagnosticHUD, camera);
    }

    let firstRender;
    let mounted = false;
    let rootCount = 0;
    const ready = new Promise((resolve) => { firstRender = resolve; });
    const passThrough = ({ children }) => children;
    const noop = () => {};
    loadNative('main.tsx', {
        i18next: i18n,
        './sentry': {},
        './index.css': {},
        './i18n': localeModule,
        './App.tsx': ScanHUD,
        './components/providers/posthog-provider.tsx': { CSPostHogProvider: passThrough },
        './components/shared/error-boundary.tsx': { JayeoneErrorBoundary: passThrough },
        '@jayeone/shared-logic': { setVaultAdapter: noop, createIdbAdapter: noop },
        '@ionic/pwa-elements/loader': { defineCustomElements: noop },
        'react-dom/client': {
            createRoot() {
                rootCount += 1;
                return {
                    render(element) {
                        renderToStaticMarkup(element);
                        mounted = true;
                        firstRender({
                            scanLocale,
                            selectedLocale: selector.value,
                            label: i18n.t('settings.language'),
                        });
                    },
                };
            },
        },
    }, { getElementById: () => ({}) });

    return {
        i18n, ready, remoteReads,
        hasRendered: () => mounted,
        rootsCreated: () => rootCount,
        select: (value) => selector.onChange({ target: { value } }),
    };
}

test('Hindi selected in the Scan HUD survives a cold restart', { timeout: 4000 }, async () => {
    const storage = preferenceStore();
    const first = coldLaunch(storage);
    await first.ready;
    await first.select('hi-IN');
    assert.equal(first.i18n.t('settings.language'), 'भाषा');

    const second = coldLaunch(storage);
    const firstFrame = await second.ready;
    assert.equal(firstFrame.scanLocale, 'hi-IN', 'cold restart lost the selected Scan HUD locale');
    assert.equal(firstFrame.selectedLocale, 'hi-IN');
    assert.equal(firstFrame.label, 'भाषा', 'first render should use bundled Hindi');
    assert.deepEqual(second.remoteReads, []);
});

test('first install, removed choice, corrupt value, and read failure start in Telugu',
    { timeout: 4000 }, async () => {
        const storage = preferenceStore();
        const telugu = { scanLocale: 'te-IN', selectedLocale: 'te-IN', label: 'భాష' };
        const first = coldLaunch(storage);
        assert.deepEqual(await first.ready, telugu);
        assert.deepEqual(await storage.get({ key: PREFERENCE }), { value: null });
        await first.select('hi-IN');
        await storage.remove({ key: PREFERENCE });
        assert.deepEqual(await coldLaunch(storage).ready, telugu);
        assert.deepEqual(await coldLaunch(preferenceStore('unsupported')).ready, telugu);
        assert.deepEqual(await coldLaunch({
            ...storage,
            async get() { throw new Error('Preferences unavailable'); },
        }).ready, telugu);
    });

test('a delayed preference before the deadline renders Hindi without a Telugu flash',
    { timeout: 4000 }, async (context) => {
        context.mock.timers.enable({ apis: ['setTimeout'] });
        let release;
        const waitForPlugin = new Promise((resolve) => { release = resolve; });
        const launch = coldLaunch({ ...preferenceStore(), get: () => waitForPlugin });

        await advanceTimers(context, READ_DEADLINE_MS - 1);
        assert.equal(launch.hasRendered(), false);
        release({ value: 'hi-IN' });
        assert.deepEqual(await launch.ready, { scanLocale: 'hi-IN', selectedLocale: 'hi-IN', label: 'भाषा' });

        await advanceTimers(context, 1);
        assert.equal(launch.i18n.language, 'hi-IN');
        assert.equal(launch.rootsCreated(), 1);
    });

test('a never-settling preference read mounts Telugu at the deadline',
    { timeout: 4000 }, async (context) => {
        context.mock.timers.enable({ apis: ['setTimeout'] });
        const storage = preferenceStore();
        const launch = coldLaunch({ ...storage, get: () => new Promise(() => {}) });

        await advanceTimers(context, READ_DEADLINE_MS - 1);
        assert.equal(launch.hasRendered(), false);
        await advanceTimers(context, 1);
        assert.equal(launch.hasRendered(), true, 'the first frame must mount at the preference deadline');
        assert.deepEqual(await launch.ready, { scanLocale: 'te-IN', selectedLocale: 'te-IN', label: 'భాష' });
        assert.deepEqual(await storage.get({ key: PREFERENCE }), { value: null });
        assert.equal(launch.rootsCreated(), 1);
    });

test('a late preference cannot override a newer choice or mount another root',
    { timeout: 4000 }, async (context) => {
        context.mock.timers.enable({ apis: ['setTimeout'] });
        const storage = preferenceStore('hi-IN');
        let release;
        const waitForPlugin = new Promise((resolve) => { release = resolve; });
        const launch = coldLaunch({ ...storage, get: () => waitForPlugin });

        await advanceTimers(context, READ_DEADLINE_MS);
        assert.equal(launch.hasRendered(), true, 'late storage must leave the UI usable');
        assert.deepEqual(await launch.ready, { scanLocale: 'te-IN', selectedLocale: 'te-IN', label: 'భాష' });
        assert.deepEqual(await storage.get({ key: PREFERENCE }), { value: 'hi-IN' });

        await launch.select('en-IN');
        release({ value: 'hi-IN' });
        await advanceTimers(context, 1);
        assert.equal(launch.i18n.language, 'en-IN');
        assert.equal(launch.rootsCreated(), 1);
        assert.deepEqual(await coldLaunch(storage).ready, {
            scanLocale: 'en-IN', selectedLocale: 'en-IN', label: 'Language',
        });
    });

test('a locale without bundled strings can boot while its remote request is pending',
    { timeout: 4000 }, async () => {
        const launch = coldLaunch(preferenceStore('kn-IN'));
        assert.deepEqual(await launch.ready, { scanLocale: 'kn-IN', selectedLocale: 'kn-IN', label: 'Language' });
        await Promise.resolve();
        await Promise.resolve();
    assert.deepEqual(launch.remoteReads, ['kn']);
    });

test('rapid choices persist in selection order and a rejected write does not freeze the UI',
    { timeout: 4000 }, async () => {
        const storage = preferenceStore();
        let release;
        const firstWrite = new Promise((resolve) => { release = resolve; });
        const writes = [];
        const launch = coldLaunch({ ...storage, async set(entry) {
            writes.push(entry.value);
            if (entry.value === 'hi-IN') {
                await firstWrite;
                throw new Error('Preferences write failed');
            }
            await storage.set(entry);
        } });
        await launch.ready;
        const hindi = launch.select('hi-IN');
        const english = launch.select('en-IN');
        await Promise.resolve();
        assert.deepEqual(writes, ['hi-IN']);
        assert.equal(launch.i18n.language, 'en-IN');
        release();
        await Promise.all([hindi, english]);
        assert.deepEqual(writes, ['hi-IN', 'en-IN']);
        assert.deepEqual(await coldLaunch(storage).ready, { scanLocale: 'en-IN', selectedLocale: 'en-IN', label: 'Language' });
    });

