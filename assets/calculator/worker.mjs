import {solve} from './solver.mjs';
import {weights, equation, python, matlab, julia, cpp} from './formatters.mjs';

self.onmessage = ({data: {points, order}}) => {
    try {
        const result = solve(points, order);
        self.postMessage({
            outputs: {
                weights: weights(result),
                python: python(result),
                matlab: matlab(result),
                julia: julia(result),
                cpp: cpp(result)
            },
            latex: equation(result),
            narrow: equation(result, true),
            offsets: result.offsets,
            order: result.order,
            duplicates: result.duplicates
        });
    } catch (error) {
        self.postMessage({
            field: error.field,
            message: error.field ? error.message : 'Could not calculate these weights. Try fewer or shorter sample locations.'
        });
    }
};
