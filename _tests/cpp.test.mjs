import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {cpp} from '../assets/calculator/formatters.mjs';
import {solve} from '../assets/calculator/solver.mjs';

test('compiled C++ promotes unsigned samples and step sizes before arithmetic', t => {
    const compiler = process.env.CXX || 'c++';
    const dir = mkdtempSync(join(tmpdir(), 'hi-phi-cpp-'));
    t.after(() => rmSync(dir, {recursive: true, force: true}));
    const program = join(dir, process.platform === 'win32' ? 'stencils.exe' : 'stencils');
    const source = `
#include <cmath>
#include <cstdio>

int main() {
    unsigned h = 1;
    {
        const unsigned f[] = {5, 4, 3, 2, 1};
        const int i = 2;
        ${cpp(solve('-2,-1,0,1,2', 1))}
        std::printf("%.17g\\n", f_x);
    }
    {
        const unsigned f[] = {3, 2, 1};
        const int i = 1;
        ${cpp(solve('1,0,-1', 1))}
        std::printf("%.17g\\n", f_x);
    }
    {
        const unsigned samples[] = {1, 3};
        ${cpp(solve('3/2,-3/2', 1))}
        std::printf("%.17g\\n", f_x);
    }
    {
        const unsigned f[] = {1, 0, 1};
        const int i = 1;
        h = 65536;
        ${cpp(solve('-1,0,1', 2))}
        std::printf("%.17g\\n", f_xx);
    }
}`;
    try {
        execFileSync(compiler, ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-x', 'c++', '-', '-o', program],
            {input: source});
    } catch (error) {
        if (error.code === 'ENOENT') return t.skip('No C++ compiler found. Set CXX to a C++17 compiler.');
        throw error;
    }
    const values = execFileSync(program, {encoding: 'utf8'}).trim().split(/\s+/).map(Number);
    assert.deepEqual(values, [-1, -1, -2 / 3, 2 / 65536 ** 2]);
});
