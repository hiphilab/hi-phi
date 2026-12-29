import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {solve} from '../assets/calculator/solver.mjs';
import {weights, equation, python} from '../assets/calculator/formatters.mjs';

// Numeric checksums from the published rows (including explicit zero weights).
// Read each derivative block from top to bottom, then each row left to right.
// Reduce each fraction, join weights with commas and rows with LF, no final LF.
// These checks also catch precision, sign, ordering and formatting regressions.
function table(name, start, counts, digest) {
    test(name, () => {
        const rows = [];
        counts.forEach((sizes, d) => {
            for (const n of sizes) {
                const offsets = Array.from({length:n}, (_, i) => start(n) + i);
                rows.push(weights(solve(offsets.join(','), d)));
            }
        });
        assert.equal(createHash('sha256').update(rows.join('\n')).digest('hex'), digest);
    });
}

const center = n => (1 - n) / 2;
const forward = () => 0;

// B. Fornberg, Math. Comp. 51 (1988), pp. 702–705, Tables 1–4.
// https://doi.org/10.1090/S0025-5718-1988-0935077-0
table('Table 1, centered at a node', center,
    [[1], [3,5,7,9], [3,5,7,9], [5,7,9], [5,7,9]],
    'dc55cc549626f60211f32a6b21df38d81cdd05eea09fe6876e4a6c849f53b214');
table('Table 2, centered at a midpoint', center,
    [[2,4,6,8], [2,4,6,8], [4,6,8], [4,6,8], [6,8]],
    '5c0d24c4616ef058fb1e177bc18d45c183dd87820a9fe3ab16a586652541df54');
table('Table 3, one-sided at a node', forward,
    [[1], [2,3,4,5,6,7,8,9], [3,4,5,6,7,8,9], [4,5,6,7,8,9], [5,6,7,8,9]],
    'cc445c9fa0b49aacf559e2883964739dd0d995c29fa30e4350fc9ab7cfb99b66');
table('Table 4, one-sided at a midpoint', () => -0.5,
    [[1,2,3,4,5,6,7,8,9], [2,4,5,6,7,8,9], [3,4,5,6,7,8,9], [4,5,6,7,8,9], [5,6,7,8,9]],
    '84e7c6c407e2c47a8496ca005dbf078c34ed6dd50ac1ad3676f54a4855ef9107');

// https://en.wikipedia.org/w/index.php?title=Finite_difference_coefficient&oldid=1365913073
table('Central table', center,
    [[], [3,5,7,9], [3,5,7,9], [5,7,9], [5,7,9], [7,9,11], [7,9,11]],
    '55a2d15aa1aff50c5961e3f095890779615933f579429d97f49235e694d74b56');
table('Forward table', forward,
    [[], [2,3,4,5,6,7], [3,4,5,6,7,8], [4,5,6,7,8,9], [5,6,7,8,9]],
    'd29a1d74d673c40b15caa658cfbc79b20f6526c694e3813a59058f0985616575');
table('Backward table', n => 1-n,
    [[], [2,3,4], [3,4], [4,5], [5,6]],
    '0e39c18385be23d46c6ff8a65d96c62cc866533eb04bf5f84b1e43c8a2c45219');

test('the exact weight list, original partial notation and indexed Python agree', () => {
    const r = solve('-2,-1,0,1,2', 1);
    assert.equal(weights(r), '1/12,-2/3,0,2/3,-1/12');
    assert.equal(equation(r), '\\frac{\\partial^{(1)}f}{\\partial x^{(1)}}\\approx\\frac{1f(x-2h)-8f(x-1h)+0f(x+0h)+8f(x+1h)-1f(x+2h)}{12h^{1}}');
    assert.equal(python(r), 'f_x = (1.0*f[i-2] - 8.0*f[i-1] + 8.0*f[i+1] - f[i+2]) / (12.0*h)');
});

test('fractional Python and sample comments follow input order', () => {
    const r = solve('1/3,0,-1/3', 1);
    assert.equal(weights(r), '3/2,0,-3/2');
    assert.equal(python(r), '# samples = [f(x+1/3*h), f(x), f(x-1/3*h)]\nf_x = (3.0*samples[0] - 3.0*samples[2]) / (2.0*h)');
    assert.match(equation(r), /\\frac\{1\}\{3\}h/);
});

test('weights remain reduced fractions beyond double precision', () => {
    const scale = '1' + '0'.repeat(4096);
    assert.equal(weights(solve('0,3e-4096', 1)), '-' + scale + '/3,' + scale + '/3');
    assert.equal(weights(solve('0,1e4096/3', 1)), '-3/' + scale + ',3/' + scale);
    const factor = 10n ** 800n;
    assert.equal(weights({numerators: [-factor, 0n, factor], denominator: 3n * factor}), '-1/3,0,1/3');
    assert.match(python(solve('0,1e-4096', 1)), /from fractions import Fraction/);
});
