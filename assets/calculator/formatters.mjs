// Formats consume the same immutable, ordered solve result.
function magnitude(n) {
    return n < 0n ? -n : n;
}

function fraction(n, d) {
    let a = magnitude(n), b = d;
    while (b) [a, b] = [b, a % b];
    return a === d ? String(n / d) : (n / a) + '/' + (d / a);
}

export function weights({numerators, denominator}) {
    return numerators.map(n => fraction(n, denominator)).join(',');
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

function useIndices(offsets) {
    return offsets.every(s => /^-?\d+$/.test(s) && Number.isSafeInteger(Number(s)));
}

function resultName(order) {
    return order === 0 ? 'f_at_x' : order <= 6 ? 'f_' + 'x'.repeat(order) : 'f_x' + order;
}

export function python({numerators, denominator, offsets, order}) {
    const indexed = useIndices(offsets);
    const name = resultName(order);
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

const languages = {
    matlab: {open: '(', close: ')', base: 1, comment: '%', end: ';', wrap: ' ...\n    '},
    julia:  {open: '[', close: ']', base: 1, comment: '#', end: '', wrap: '\n    '},
    cpp:    {open: '[', close: ']', base: 0, comment: '//', end: ';', wrap: '\n    '}
};

function sampleReference(offset, index, indexed, {open, close, base}) {
    if (!indexed) return 'samples' + open + (index + base) + close;
    const shift = offset === '0' ? '' : offset.startsWith('-') ? ' - ' + offset.slice(1) : ' + ' + offset;
    return 'f' + open + 'i' + shift + close;
}

// A fractional stencil describes ordered sample values, never fractional indices.
function sampleList(offsets, lang) {
    const positions = offsets.map(s => {
        if (s === '0') return 'f(x)';
        const [n, d] = s.replace(/^-/, '').split('/');
        const ratio = d ? n + (lang === 'cpp' ? '.0' : '') + ' / ' + d : n;
        return 'f(x ' + (s.startsWith('-') ? '- ' : '+ ') + (ratio === '1' ? '' : ratio + ' * ') + 'h)';
    });
    const values = positions.join(', ');
    const list = lang === 'cpp' ? '{' + values + '}' : '[' + values + ']';
    return languages[lang].comment + ' samples = ' + list + '\n';
}

// A common denominator may overflow a double even when every weight fits.
// Round the ratio directly with integer arithmetic in that case.
function scientific(n, d) {
    let exponent = String(n).length - String(d).length;
    if (exponent < 0) n *= 10n ** BigInt(-exponent);
    else d *= 10n ** BigInt(exponent);
    if (n < d) {
        n *= 10n;
        exponent--;
    }
    const digits = String((n * 10n ** 16n + d / 2n) / d);
    return digits[0] + '.' + digits.slice(1) + 'e' + (exponent + digits.length - 17);
}

function code({numerators, denominator, offsets, order}, lang) {
    const syntax = languages[lang];
    const indexed = useIndices(offsets);
    const isCpp = lang === 'cpp';
    let header = indexed ? '' : sampleList(offsets, lang);
    const large = [denominator, ...numerators].some(n => magnitude(n) >= 10n ** 300n);
    const ratios = large && numerators.map(n => n && scientific(magnitude(n), denominator));
    const extended = large && ratios.some(r => r && (!Number.isFinite(Number(r)) || Number(r) === 0));
    let type = 'double';
    let number = n => String(n) + (isCpp ? '.0' : '');
    let convert = x => x;
    if (extended) {
        if (isCpp) {
            header += '// Requires <boost/multiprecision/cpp_dec_float.hpp>\n' +
                'using Real = boost::multiprecision::cpp_dec_float_100;\n';
            type = 'Real';
            number = n => 'Real("' + n + '")';
            convert = x => 'Real(' + x + ')';
        } else if (lang === 'matlab') {
            header += '% Requires Symbolic Math Toolbox\n';
            number = n => "sym('" + n + "')";
            convert = x => 'sym(' + x + ')';
        } else {
            number = n => 'big"' + n + '"';
            convert = x => 'BigFloat(' + x + ')';
        }
    }

    const prefix = (isCpp ? 'const ' + type + ' ' : '') + resultName(order) + ' = (';
    let expression = prefix;
    let column = prefix.length;
    for (let j = 0; j < offsets.length; ++j) {
        const n = numerators[j];
        if (!n) continue;
        const sample = convert(sampleReference(offsets[j], j, indexed, syntax));
        const first = expression === prefix;
        // Promote before unary minus or division, even for integer C++ inputs.
        const promote = isCpp && !extended && first && (n < 0n || (order === 1 && denominator === 1n));
        const factor = large && !extended ? ratios[j] :
            magnitude(n) === 1n && !promote ? '' : number(magnitude(n));
        const term = factor ? factor + ' * ' + sample : sample;
        const sign = first ? (n < 0n ? '-' : '') : (n < 0n ? ' -' : ' +');
        expression += sign;
        column += sign.length;
        if (!first && column + term.length > 86) {
            expression += syntax.wrap;
            column = 4;
        } else if (!first) {
            expression += ' ';
            column++;
        }
        expression += term;
        column += term.length;
    }
    const divisors = [];
    if (denominator !== 1n && (!large || extended)) divisors.push(number(denominator));
    const h = convert('h');
    if (order === 1) divisors.push(h);
    if (order > 1) {
        if (!isCpp) divisors.push(h + '^' + order);
        else if (order === 2) divisors.push(h, h);
        else {
            if (!extended) header += '// Requires <cmath>\n';
            divisors.push((extended ? 'boost::multiprecision' : 'std') + '::pow(' + h + ', ' + order + ')');
        }
    }
    const divisor = divisors.length > 1 ? '(' + divisors.join(' * ') + ')' : divisors[0];
    return header + expression + ')' + (divisor ? ' / ' + divisor : '') + syntax.end;
}

export const matlab = result => code(result, 'matlab');
export const julia = result => code(result, 'julia');
export const cpp = result => code(result, 'cpp');
