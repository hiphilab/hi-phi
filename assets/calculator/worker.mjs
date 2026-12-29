import {solve} from './solver.mjs';
import {weights, equation, python} from './formatters.mjs';

self.onmessage = ({data: {points, order}}) => {
    try {
        const result = solve(points, order);
        self.postMessage({
            exact: weights(result, false),
            decimal: weights(result, true),
            latex: equation(result),
            narrow: equation(result, true),
            python: python(result),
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
