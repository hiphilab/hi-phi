import {strict as assert} from 'node:assert';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import {python} from '../assets/calculator/formatters.mjs';
import {solve} from '../assets/calculator/solver.mjs';

test('Python promotes NumPy integers before arithmetic on samples and step sizes', t => {
    const script = `
try:
    import numpy as np
except ModuleNotFoundError as error:
    if error.name == "numpy":
        raise SystemExit(77)
    raise

np.seterr(all="raise")
for dtype in (np.uint8, np.uint16, np.uint32, np.uint64, np.int16, np.float64):
    f = np.array([5, 4, 3, 2, 1], dtype=dtype)
    i = 2
    h = dtype(1)
    ${python(solve('-2,-1,0,1,2', 1))}
    assert f_x == -1, (dtype, f_x)
    ${python(solve('-1,0,1', 1))}
    assert f_x == -1, (dtype, f_x)
    ${python(solve('1,0,-1', 1))}
    assert f_x == -1, (dtype, f_x)
    samples = np.array([1, 3], dtype=dtype)
    ${python(solve('3/2,-3/2', 1)).replaceAll('\n', '\n    ')}
    assert f_x == -2 / 3, (dtype, f_x)
    f = np.array([200, 0, 200], dtype=dtype)
    i = 1
    h = dtype(200)
    ${python(solve('-1,0,1', 2))}
    assert f_xx == 400 / 200**2, (dtype, f_xx)
    ${python(solve('-1,1', 0))}
    assert f_at_x == 200, (dtype, f_at_x)

samples = np.array([3, 1], dtype=np.uint32)
h = np.uint32(2)
${python(solve('0,1e-400', 1))}
assert f_x == -(10**400)
`;
    const run = spawnSync('python3', ['-c', script], {encoding: 'utf8'});
    if (run.error?.code === 'ENOENT' || run.status === 77) return t.skip('Python 3 with NumPy required');
    if (run.error) throw run.error;
    assert.equal(run.status, 0, run.stderr);
});
