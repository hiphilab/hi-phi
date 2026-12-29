import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { solve } from '../assets/calculator/solver.mjs';

const references = JSON.parse(readFileSync(new URL('reference-stencils.json', import.meta.url)));

// The fixtures were computed independently with exact Lagrange polynomials.
for (const example of references.cases) {
    test('exact weights for ' + example.name + ' in either direction', () => {
        for (const reverse of [false, true]) {
            const order = example.order;
            const offsets = [...example.offsets];
            const numerators = example.numerators.map(BigInt);
            if (reverse) {
                offsets.reverse();
                numerators.reverse();
            }
            assert.deepEqual(solve(offsets.join(','), String(order)), {
                offsets, order, numerators, denominator: BigInt(example.denominator), duplicates: 0
            });
        }
    });
}

test('accepts bracketed lists, signed and leading decimals, alternate separators and exponents', () => {
    const expected = solve('-1.25,0,0.5', '1');
    for (const text of [
        '<− 1.25, +0, +.5>', '(-1.25 0.00 .5)', '{-125e-2 ; -000 ; 05E-1}',
        '[ - 01.250, 00 ; 0.50 ]', '-1.25\t0\n5e-1'
    ]) {
        assert.deepEqual(solve(text, ' 01 '), expected);
    }
    assert.deepEqual(solve('0,- 1,2', 1), solve('0,-1,2', 1));
    assert.deepEqual(solve('1e+2,-2E3,010', 1), solve('100,-2000,10', 1));
});

test('keeps the first occurrence of each location in input order', () => {
    const answer = solve('.50,2.00,0,-.5,5e-1,2,-0,00', 2);
    assert.deepEqual(answer, { ...solve('0.5,2,0,-0.5', 2), duplicates: 4 });
    assert.deepEqual(answer.offsets, ['0.5', '2', '0', '-0.5']);
    assert.deepEqual(solve('0,0.0,-0', 0).numerators, [1n]);
});

test('decimal locations closer together than one floating-point step remain distinct', () => {
    const result = solve('1.000000000000000000000001,1', 1);
    const magnitude = 10n ** 24n;
    assert.deepEqual(result.numerators, [magnitude, -magnitude]);
    assert.equal(result.denominator, 1n);
    assert.equal(result.duplicates, 0);
});

test('accepts exact signed fractions and preserves nonterminating values in input order', () => {
    assert.deepEqual(solve('{−2 / -6, 0/5, 4 / +6}', 1), {
        offsets: ['1/3', '0', '2/3'], order: 1, duplicates: 0,
        numerators: [12n, -9n, -3n], denominator: 2n
    });
    const result = solve('2/-6 0 -1/-3', 1);
    assert.deepEqual(result.offsets, ['-1/3', '0', '1/3']);
    assert.deepEqual(result.numerators, [-3n, 0n, 3n]);
    assert.equal(result.denominator, 2n);
});

test('deduplicates equivalent decimals and fractions with no loss of precision', () => {
    const result = solve('1/3, 2/6, -3/8, 0, .125, 1/8, 3/-8, .1/.3, 0.3333333333333333', 1);
    assert.deepEqual(result.offsets, ['1/3', '-0.375', '0', '0.125', '0.3333333333333333']);
    assert.equal(result.duplicates, 4);
    assert.deepEqual(solve('0,1e-2/2,1.5/30', 2), solve('0,0.005,0.05', 2));
    assert.throws(() => solve('2/4,.5,0', 2), { field: 'order' });
});

test('fractional samples with unrelated denominators satisfy the same Taylor equations', () => {
    const factors = [11n, -13n, 3n, 2n, -5n, 17n, 7n, 23n, -19n, 29n, 31n, 37n, 41n, 43n, 47n];
    const common = factors.reduce((a, b) => a * b, 1n);
    const text = factors.map(q => '1/' + q).join(',');
    const { numerators, denominator } = solve(text, 4);
    for (let k = 0; k < factors.length; ++k) {
        const moment = factors.reduce((sum, q, j) =>
            sum + numerators[j] * (common / q) ** BigInt(k), 0n);
        assert.equal(moment, k === 4 ? denominator * 24n * common ** 4n : 0n);
    }
});

test('rejects malformed numbers, empty locations, mismatched brackets and unfinished edits', () => {
    for (const text of ['', '  ', '[]', '1,,2', '0,1,', '1,2,−', '[1,2)', '1.0.0,2',
        '-1,a,2', '0,01x', '1e-', '-.', '3.', '+', 'NaN', 'Infinity', '--1,2', '1-2',
        '1/0', '0,2/-0', '0/0', '-1/-.0', '/2', '3/', '3//4', '1/2/3', '1 / a']) {
        assert.throws(() => solve(text, '0'), { field: 'points' }, text);
    }
});

test('validates the order against the number of unique locations', () => {
    for (const order of ['', '  ', '-1', '1.3', '2a', '2', '1e0', '99999999999999999']) {
        assert.throws(() => solve('1,1.0,2', order), { field: 'order' }, order);
    }
});

test('bounds expensive inputs and exact outputs with helpful errors', () => {
    for (const points of [
        '0,1e-100000000', '1'.repeat(4097), '0,'.repeat(32768) + '1',
        Array.from({ length: 1025 }, (_, i) => i).join(','),
        Array.from({ length: 64 }, (_, i) => i + 'e-4096').join(',')
    ]) {
        assert.throws(() => solve(points, 9), { field: 'points' });
    }
    const large = solve('0,1e-4096', 1);
    assert.deepEqual(large.numerators, [-(10n ** 4096n), 10n ** 4096n]);
});

test('exact polynomial moments for arbitrary unsorted stencils and all valid orders', () => {
    // A reproducible stream of locations in thousandths. Verify the original
    // Taylor equations without using the solver to compute expected weights.
    let state = 403;
    for (let example = 0; example < 40; ++example) {
        const unique = new Set();
        while (unique.size < 1 + example % 16) {
            state = (48271 * state) % 2147483647;
            unique.add(state % 10001 - 5000);
        }
        const nodes = [...unique];
        const text = nodes.map(v => (v / 1000).toFixed(3)).join(', ');
        let factorial = 1n;
        for (let d = 0; d < nodes.length; ++d) {
            if (d > 0) factorial *= BigInt(d);
            const { numerators, denominator } = solve(text, d);
            assert.ok(denominator > 0n);
            for (let k = 0; k < nodes.length; ++k) {
                const moment = nodes.reduce((sum, x, j) =>
                    sum + numerators[j] * BigInt(x) ** BigInt(k), 0n);
                assert.equal(moment, k === d ? denominator * factorial * 1000n ** BigInt(d) : 0n);
            }
        }
    }
});
