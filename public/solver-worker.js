importScripts('solver.js');

self.onmessage = function (event) {
  const data = event.data || {};
  try {
    const result = NonogramSolver.solve(data.grid, {
      maxSolutions: data.maxSolutions || 2,
      timeoutMs: data.timeoutMs || 10000
    });
    self.postMessage(Object.assign({ id: data.id }, result));
  } catch (err) {
    self.postMessage({
      id: data.id,
      status: 'error',
      message: String((err && err.message) || err),
      solutions: [],
      elapsedMs: 0
    });
  }
};
