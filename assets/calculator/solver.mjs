// Exact finite differences. The weights returned here are dimensionless.
// The equation and generated code apply the remaining factor of 1 / h^d.

const POINTS_ERROR = 'Please enter a comma-separated list of values for the locations of sampled points.';
const MAX_POINTS = 1024;
const MAX_DIGITS = 4096;
const MAX_INPUT = 65_536;
// Keep the integer workspace manageable when many points have unrelated
// denominators. These bounds trigger explicit errors, never a lossy fallback.
const MAX_BITS = 16 * 1024 * 1024;
const BRACKETS = new Map([['(', ')'], ['[', ']'], ['{', '}'], ['<', '>']]);

function invalid(field, message) {
    throw Object.assign(new Error(message), { field });
}

function gcd(a, b) {
    if (a < 0n) a = -a;
    if (b < 0n) b = -b;
    while (b !== 0n) [a, b] = [b, a % b];
    return a;
}

// Never pass a mantissa through a Number. Distinct locations closer than
// one floating-point step must remain distinct matrix columns.
function parseNumber(token) {
    const match = /^([+-]?)(\d*)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(token);
    if (!match || (!match[2] && !match[3])) {
        invalid('points', POINTS_ERROR);
    }
    const [, sign, whole, fraction = '', power = '0'] = match;
    const exponent = Number(power);
    const digits = whole + fraction;
    if (digits.length > MAX_DIGITS || Math.abs(exponent) > MAX_DIGITS) {
        invalid('points', 'Use shorter numbers or smaller exponents for the sample locations.');
    }
    const shift = BigInt(exponent - fraction.length);
    const value = BigInt(sign + digits);
    return shift < 0n ? [value, 10n ** -shift] : [value * 10n ** shift, 1n];
}

function parseRatio(token, index) {
    const parts = token.split('/');
    if (parts.length > 2) invalid('points', 'Use a single slash for each fraction.');
    const [a, b] = parseNumber(parts[0]);
    const [c, d] = parts.length === 2 ? parseNumber(parts[1]) : [1n, 1n];
    if (!c) invalid('points', 'The denominator at location ' + (index + 1) + ' cannot be zero.');
    const p = a * d;
    const q = b * c;
    const factor = gcd(p, q) * (q < 0n ? -1n : 1n);
    return { p: p / factor, q: q / factor };
}

// A reduced fraction has a finite decimal expansion precisely when its
// denominator has no prime factors other than 2 and 5.
function formatOffset({ p, q }) {
    if (q === 1n) return String(p);
    let rest = q;
    let twos = 0, fives = 0;
    while (rest % 2n === 0n) { rest /= 2n; ++twos; }
    while (rest % 5n === 0n) { rest /= 5n; ++fives; }
    if (rest !== 1n) return p + '/' + q;
    const places = Math.max(twos, fives);
    const magnitude = p < 0n ? -p : p;
    const digits = String(magnitude * (10n ** BigInt(places) / q)).padStart(places + 1, '0');
    return (p < 0n ? '-' : '') + digits.slice(0, -places) + '.' + digits.slice(-places);
}

function parsePoints(input) {
    if (input.length > MAX_INPUT) {
        invalid('points', 'This list is too long. Use fewer locations or shorter numbers.');
    }
    let text = input.trim().replace(/−/g, '-').replace(/\s+/g, ' ')
        .replace(/ ?\/ ?/g, '/').replace(/([+-]) (?=[.\d])/g, '$1');
    if (BRACKETS.has(text[0])) {
        if (BRACKETS.get(text[0]) !== text.at(-1)) {
            invalid('points', POINTS_ERROR);
        }
        text = text.slice(1, -1).trim();
    }
    if (!text) invalid('points', POINTS_ERROR);

    const tokens = text.split(/ ?[,;] ?| /);
    const unique = new Map();
    tokens.forEach((token, index) => {
        const point = parseRatio(token, index);
        unique.set(point.p + '/' + point.q, point);
        if (unique.size > MAX_POINTS) {
            invalid('points', 'Enter at most ' + MAX_POINTS + ' distinct sample locations.');
        }
    });
    return { points: [...unique.values()], duplicates: tokens.length - unique.size };
}

function parseOrder(input, count) {
    const text = String(input).trim();
    if (!text) invalid('order', 'Please enter a derivative order.');
    if (!/^\d+$/.test(text)) {
        invalid('order', 'Please enter a non-negative integer derivative order.');
    }
    const order = Number(text);
    if (order >= count) {
        invalid('order', 'Please enter a derivative order that is less than the number of points in your stencil.');
    }
    return order;
}

function checkSize(value, multiplier) {
    if (value.toString(2).length * multiplier > MAX_BITS) {
        invalid('points', 'The exact calculation is too large. Try fewer points or simpler fractions.');
    }
}

function solveMatrix(points, order) {
    const n = points.length;
    // Multiply Taylor row i by D^i to clear all denominators.
    // Then A[i,j] = t[j]^i, t[j] = D*s[j], b[d] = d! D^d.
    let scale = 1n;
    for (const { q } of points) {
        scale *= q / gcd(scale, q);
        checkSize(scale, n * n);
    }
    const t = points.map(({ p, q }) => p * (scale / q));
    // Up to n integers each with up to n factors in the transformed column.
    t.forEach(value => checkSize(value, n * n));
    const b = Array(n).fill(0n);
    b[order] = scale ** BigInt(order);
    for (let k = 2; k <= order; ++k) b[order] *= BigInt(k);

    // Fraction-free forward elimination on this Vandermonde matrix.
    // For each column k, subtract t[k] times row i-1 from row i, bottom up.
    // Each step factors (t[j] - t[k]) from the remaining powers in column j.
    // This gives U[i,j] = product over k < i of (t[j] - t[k]). We only
    // need to transform the right-hand side here. Build U by column below.
    for (let k = 0; k < n - 1; ++k) {
        for (let i = n - 1; i > k; --i) b[i] -= t[k] * b[i - 1];
    }

    // Back substitution. b contains the remaining right-hand side followed
    // by the solved numerators, all scaled by the same positive denominator.
    const column = [1n];
    let denominator = 1n;
    for (let j = n - 1; j >= 0; --j) {
        for (let i = 0; i < j; ++i) column[i + 1] = column[i] * (t[j] - t[i]);
        const pivot = column[j]; // Nonzero since the locations are distinct.
        const factor = (pivot < 0n ? -pivot : pivot) / gcd(pivot, b[j]);
        if (factor !== 1n) {
            denominator *= factor;
            checkSize(denominator, n);
            for (let i = 0; i < n; ++i) b[i] *= factor;
        }
        b[j] /= pivot; // Exact division after clearing the remaining factor.
        for (let i = 0; i < j; ++i) b[i] -= column[i] * b[j];
    }
    return { numerators: b, denominator };
}

export function solve(pointsText, orderText) {
    const { points, duplicates } = parsePoints(pointsText);
    const order = parseOrder(orderText, points.length);
    const result = solveMatrix(points, order);
    return { offsets: points.map(formatOffset), order, duplicates, ...result };
}
