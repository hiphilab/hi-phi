const byId = id => document.getElementById(id);
const points = byId('points');
const order = byId('order');
const results = byId('results');
const status = byId('status');
const equation = byId('stencil');
const narrow = matchMedia('(max-width: 740px)');
let current;
let rounded = false;
let pending;
let worker;
let revision = 0;

// The original MathJax TeX face is packaged alongside the engine. A missing
// renderer should never prevent calculating or copying the exact results.
async function loadMath() {
    const base = new URL('./mathjax/', import.meta.url).href.slice(0, -1);
    window.MathJax = {
        loader: {paths: {fonts: base}, load: ['a11y/assistive-mml']},
        startup: {typeset: false},
        output: {font: 'mathjax-tex'},
        options: {
            enableMenu: false,
            enableSpeech: false,
            enableBraille: false,
            enableExplorer: false,
            enableEnrichment: false,
            enableAssistiveMml: true
        }
    };
    await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = base + '/tex-chtml-nofont.js';
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
    });
    await window.MathJax.startup.promise;
    return window.MathJax;
}
const mathReady = loadMath().catch(() => null);

let renderId = 0;
async function renderEquation() {
    if (!current) return;
    const id = ++renderId;
    const tex = narrow.matches ? current.narrow : current.latex;
    // No large typesetting jobs on the UI thread. The entire equation is
    // still readable and copyable as TeX for very long stencils.
    const showSource = () => {
        if (id !== renderId) return;
        equation.classList.add('plain');
        equation.textContent = current.latex;
    };
    if (tex.length > 5000) return showSource();
    const fallback = setTimeout(showSource, 1000);
    const math = await mathReady;
    clearTimeout(fallback);
    if (!math) return showSource();
    if (id !== renderId) return;
    try {
        const formula = document.createElement('div');
        formula.style.visibility = 'hidden';
        formula.textContent = '$$' + tex + '$$';
        equation.classList.remove('plain');
        equation.replaceChildren(formula);
        await math.typesetPromise([formula]);
        math.typesetClear([formula]);
        if (id !== renderId) return;
        if (!formula.querySelector('mjx-container') || formula.querySelector('mjx-merror')) return showSource();
        formula.style.visibility = '';
        equation.scrollLeft = 0;
    } catch {
        showSource();
    }
}

function formatWeights() {
    byId('exact').setAttribute('aria-pressed', String(!rounded));
    byId('decimal').setAttribute('aria-pressed', String(rounded));
    byId('weights').textContent = current ? (rounded ? current.decimal : current.exact) : '';
}

function fail(message, field) {
    results.hidden = true;
    results.removeAttribute('aria-busy');
    status.textContent = '';
    if (field) {
        byId(field).setAttribute('aria-invalid', 'true');
        byId(field + '-message').textContent = message;
    } else {
        status.textContent = message;
    }
}

function calculate(delay = 0) {
    const version = ++revision;
    ++renderId;
    clearTimeout(pending);
    worker?.terminate();
    current = undefined;
    for (const field of [points, order]) {
        field.removeAttribute('aria-invalid');
        byId(field.id + '-message').textContent = '';
    }
    status.className = '';
    status.textContent = '';
    byId('manual-copy').hidden = true;
    results.setAttribute('aria-busy', 'true');
    for (const box of [equation, byId('weights'), byId('python')]) box.replaceChildren();
    const request = {points: points.value, order: order.value};
    pending = setTimeout(() => {
        const unavailable = () => {
            if (version === revision) fail('The calculator could not start. Reload the page to try again.');
        };
        try {
            worker = new Worker(new URL('./worker.mjs', import.meta.url), {type: 'module'});
        } catch {
            unavailable();
            return;
        }
        const active = worker;
        pending = setTimeout(() => { status.textContent = 'Calculating exact weights…'; }, 400);
        active.onerror = active.onmessageerror = () => {
            active.terminate();
            if (version === revision) clearTimeout(pending);
            unavailable();
        };
        active.onmessage = ({data}) => {
            active.terminate();
            if (version !== revision) return;
            clearTimeout(pending);
            if (data.message) {
                fail(data.message, data.field);
                return;
            }
            current = data;
            if (data.duplicates) {
                byId('points-message').textContent =
                    'Repeated locations counted once. Weights follow this order: ' + data.offsets.join(',');
            }
            results.hidden = false;
            results.removeAttribute('aria-busy');
            formatWeights();
            byId('python').textContent = data.python;
            renderEquation();
            status.className = 'visually-hidden';
            status.textContent = 'Updated for ' + data.offsets.length + ' points and derivative order ' + data.order + '.';
        };
        active.postMessage(request);
    }, delay);
}

narrow.addEventListener('change', renderEquation);
for (const field of [points, order]) field.addEventListener('input', () => calculate(110));
for (const button of document.querySelectorAll('[data-points]')) {
    button.addEventListener('click', () => {
        points.value = button.dataset.points;
        order.value = button.dataset.order;
        calculate();
    });
}
for (const id of ['exact', 'decimal']) {
    byId(id).addEventListener('click', () => {
        rounded = id === 'decimal';
        formatWeights();
    });
}

// Only the first unopened section in reading order gets the lab's animation.
// Closing a section never puts it back in the sequence.
const disclosures = document.querySelectorAll('.calculator .custom-button[aria-controls]');
const unopened = new Set(disclosures);
function highlightNext() {
    const [next] = unopened;
    for (const button of disclosures) button.classList.toggle('is-next', button === next);
}
highlightNext();
for (const button of disclosures) {
    const panel = byId(button.getAttribute('aria-controls'));
    button.addEventListener('click', async () => {
        if (unopened.delete(button)) highlightNext();
        panel.hidden = !panel.hidden;
        button.setAttribute('aria-expanded', String(!panel.hidden));
        if (panel.hidden || panel.dataset.typeset || panel.id === 'citation') return;
        const math = await mathReady;
        if (!math || panel.hidden || panel.dataset.typeset) return;
        panel.dataset.typeset = 'true';
        try {
            await math.typesetPromise([panel]);
            for (const block of panel.querySelectorAll('.math-scroll')) {
                if (block.scrollWidth > block.clientWidth) block.tabIndex = 0;
            }
        } catch {
            // The original TeX is also available as text.
            delete panel.dataset.typeset;
        }
    });
}

for (const button of document.querySelectorAll('[data-copy]')) {
    const label = button.textContent;
    let reset;
    button.addEventListener('click', async () => {
        const key = button.dataset.copy;
        const text = key === 'latex' ? current?.latex : byId(key).textContent;
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            button.textContent = 'Copied!';
            byId('copy-status').textContent = label.slice(5) + ' copied to clipboard.';
            clearTimeout(reset);
            reset = setTimeout(() => {
                button.textContent = label;
                byId('copy-status').textContent = '';
            }, 1600);
        } catch {
            const manualCopy = byId('manual-copy');
            button.closest('.output-header').after(manualCopy);
            manualCopy.hidden = false;
            const textarea = byId('copy-text');
            textarea.value = text;
            textarea.focus();
            textarea.select();
            byId('done').onclick = () => {
                manualCopy.hidden = true;
                button.focus();
            };
        }
    });
}
calculate();
