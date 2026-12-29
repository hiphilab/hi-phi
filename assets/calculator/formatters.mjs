// Formats consume the same immutable, ordered solve result. Conversion to
// decimals is strictly for display. Neither the TeX nor the code relies on it.
function magnitude(n) {
    return n < 0n ? -n : n;
}

function fraction(n, d) {
    let a = magnitude(n), b = d;
    while (b) [a, b] = [b, a % b];
    return a === d ? String(n / d) : (n / a) + '/' + (d / a);
}

// Round a ratio to 16 significant digits without first rounding either
// integer, even when both are outside the range of a floating-point Number.
export function decimal(n, d) {
    if (!n) return '0';
    const sign = n < 0n ? '-' : '';
    n = magnitude(n);
    let exponent = String(n).length - String(d).length;
    if (exponent < 0) n *= 10n ** BigInt(-exponent);
    else d *= 10n ** BigInt(exponent);
    if (n < d) {
        exponent--;
        n *= 10n;
    }
    let digits = String((n * 10n ** 15n + d / 2n) / d);
    if (digits.length > 16) exponent++;
    digits = digits.replace(/0+$/, '');
    if (exponent < -5 || exponent >= 16) {
        return sign + digits[0] + (digits.length > 1 ? '.' + digits.slice(1) : '') + 'e' + exponent;
    }
    if (exponent < 0) return sign + '0.' + '0'.repeat(-1 - exponent) + digits;
    const split = exponent + 1;
    return sign + (digits.length <= split ? digits.padEnd(split, '0')
        : digits.slice(0, split) + '.' + digits.slice(split));
}

export function weights({numerators, denominator}, rounded) {
    const format = rounded ? decimal : fraction;
    return numerators.map(n => format(n, denominator)).join(',');
}

function texPoint(offset) {
    const positive = !offset.startsWith('-');
    const [n, d] = (positive ? offset : offset.slice(1)).split('/');
    return (positive ? '+' : '-') + (d ? '\\frac{' + n + '}{' + d + '}' : n);
}

export function equation({numerators, denominator, offsets, order}, narrow = false) {
    const lhs = order === 0 ? 'f(x)' :
        '\\frac{\\partial^{(' + order + ')}f}{\\partial x^{(' + order + ')}}';
    const terms = numerators.map((v, i) =>
        (i && v >= 0n ? '+' : '') + v + 'f(x' + texPoint(offsets[i]) + 'h)');
    const divisor = denominator + (order === 0 ? '' : 'h^{' + order + '}');
    let numerator = terms.join('');
    // Keep a single, unbroken copy target. On a phone, group short stencils
    // into lines inside the same fraction so the font stays legible.
    if (narrow && terms.length > 2 && terms.length <= 12 && numerator.length < 550) {
        const lines = [];
        for (let i = 0; i < terms.length; i += 2) lines.push(terms.slice(i, i + 2).join(''));
        numerator = '\\begin{gathered}' + lines.join('\\\\') + '\\end{gathered}';
    }
    return lhs + '\\approx\\frac{' + numerator + '}{' + divisor + '}';
}

function location(s) {
    if (s === '0') return 'f(x)';
    return 'f(x' + (s.startsWith('-') ? '' : '+') + s + '*h)';
}

// Hexadecimal literals avoid Python's decimal digit conversion limit.
function literal(n) {
    return String(n).length > 4096 ? '0x' + n.toString(16) : String(n);
}

export function python({numerators, denominator, offsets, order}) {
    const indexed = offsets.every(s => /^-?\d+$/.test(s) && Number.isSafeInteger(Number(s)));
    const name = order === 0 ? 'f_at_x' : order <= 6 ? 'f_' + 'x'.repeat(order) : 'f_x' + order;
    const description = indexed ? '' : '# samples = [' + offsets.map(location).join(', ') + ']\n';
    const large = [denominator, ...numerators].some(n => magnitude(n) >= 10n ** 300n);
    const exact = large ? 'from fractions import Fraction\n' : '';
    const terms = [];
    for (let i = 0; i < offsets.length; ++i) {
        const n = numerators[i];
        if (!n) continue;
        const offset = offsets[i];
        const index = offset === '0' ? '' : (offset.startsWith('-') ? '' : '+') + offset;
        const value = indexed ? 'f[i' + index + ']' : 'samples[' + i + ']';
        const sign = terms.length ? (n < 0n ? ' - ' : ' + ') : (n < 0n ? '-' : '');
        // Avoid converting very large integers to floats in the generated code.
        const factor = magnitude(n) === 1n ? '' : literal(magnitude(n)) + '*';
        terms.push(sign + factor + (large ? 'Fraction(' + value + ')' : value));
    }
    const divisors = [];
    if (denominator !== 1n) divisors.push(literal(denominator));
    const h = large ? 'Fraction(h)' : 'h';
    if (order) divisors.push(order === 1 ? h : h + '**' + order);
    const divisor = divisors.length > 1 ? '(' + divisors.join('*') + ')' : divisors[0];
    return description + exact + name + ' = (' + terms.join('') + ')' + (divisor ? ' / ' + divisor : '');
}
