import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {solve} from '../assets/calculator/solver.mjs';
import {matlab, julia, cpp, weights} from '../assets/calculator/formatters.mjs';

test('the default stencil uses each language’s native indexing and arithmetic', () => {
    const r = solve('-2,-1,0,1,2', 1);
    assert.equal(matlab(r), 'f_x = (double(f(i - 2)) - 8 * double(f(i - 1)) + 8 * double(f(i + 1)) - ...\n' +
        '    double(f(i + 2))) / (12 * double(h));');
    assert.equal(julia(r), 'f_x = (float(f[i - 2]) - 8 * float(f[i - 1]) + 8 * float(f[i + 1]) - float(f[i + 2])) / (12 * float(h))');
    assert.equal(cpp(r), 'const double f_x = (1.0 * f[i - 2] - 8.0 * f[i - 1] + 8.0 * f[i + 1] - f[i + 2]) / (12.0 * h);');
    assert.equal(weights(r), '1/12,-2/3,0,2/3,-1/12');
});

test('ordered sample lists keep zero-weight positions and omit duplicate inputs', () => {
    const r = solve('1/3,0,2/6,-1/3', 1);
    assert.equal(matlab(r), '% samples = [f(x + 1 / 3 * h), f(x), f(x - 1 / 3 * h)]\n' +
        'f_x = (3 * double(samples(1)) - 3 * double(samples(3))) / (2 * double(h));');
    assert.equal(julia(r), '# samples = [f(x + 1 / 3 * h), f(x), f(x - 1 / 3 * h)]\n' +
        'f_x = (3 * float(samples[1]) - 3 * float(samples[3])) / (2 * float(h))');
    assert.equal(cpp(r), '// samples = {f(x + 1.0 / 3 * h), f(x), f(x - 1.0 / 3 * h)}\n' +
        'const double f_x = (3.0 * samples[0] - 3.0 * samples[2]) / (2.0 * h);');
});

test('interpolation has no step divisor and C++ prevents integer division', () => {
    const r = solve('-1,1', 0);
    assert.equal(matlab(r), 'f_at_x = (double(f(i - 1)) + double(f(i + 1))) / 2;');
    assert.equal(julia(r), 'f_at_x = (float(f[i - 1]) + float(f[i + 1])) / 2');
    assert.equal(cpp(r), 'const double f_at_x = (1.0 * f[i - 1] + f[i + 1]) / 2.0;');
    assert.equal(cpp(solve('1,0', 1)), 'const double f_x = (1.0 * f[i + 1] - f[i]) / h;');
});

test('higher derivatives use language-specific powers and continuations', () => {
    const second = solve('-1,0,1', 2);
    assert.equal(cpp(second), 'const double f_xx = (1.0 * f[i - 1] - 2.0 * f[i] + f[i + 1]) / (static_cast<double>(h) * h);');
    const r = solve('-4,-3,-2,-1,0,1,2,3,4', 7);
    assert.match(matlab(r), /^f_x7 = .* \.\.\.\n    [\s\S]* \/ \(2 \* double\(h\)\^7\);$/);
    assert.match(julia(r), /^f_x7 = .*[-+]\n    [\s\S]* \/ \(2 \* float\(h\)\^7\)$/);
    assert.match(cpp(r), /^\/\/ Requires <cmath>\nconst double f_x7 = .*[-+]\n    [\s\S]* \/ \(2\.0 \* std::pow\(h, 7\)\);$/);
});

test('MATLAB and Julia convert unsigned samples before unary minus and integer powers', () => {
    const first = solve('-1,0,1', 1);
    assert.equal(matlab(first), 'f_x = (-double(f(i - 1)) + double(f(i + 1))) / (2 * double(h));');
    assert.equal(julia(first), 'f_x = (-float(f[i - 1]) + float(f[i + 1])) / (2 * float(h))');
    const second = solve('1/2,0,-1/2', 2);
    assert.match(matlab(second), /- 8 \* double\(samples\(2\)\).* \/ double\(h\)\^2;$/);
    assert.match(julia(second), /- 8 \* float\(samples\[2\]\).* \/ float\(h\)\^2$/);
});

test('a large common denominator does not overflow representable weights', () => {
    const factor = 10n ** 400n;
    const r = {offsets: ['-1.5', '1.5'], order: 1, numerators: [-factor, factor], denominator: 3n * factor};
    for (const format of [matlab, julia, cpp]) {
        const snippet = format(r);
        assert.equal(snippet.match(/3\.3333333333333333e-1/g)?.length, 2);
        assert.doesNotMatch(snippet, /Infinity|NaN|0{20}/);
    }
});

test('values beyond floating-point range use explicit high-precision operands', () => {
    for (const points of ['0,1e-400', '0,1e400']) {
        const r = solve(points, 1);
        assert.match(matlab(r), /sym\('10{400}'\)/);
        assert.match(julia(r), /big"10{400}"/);
        assert.match(cpp(r), /Real\("10{400}"\)/);
    }
});
