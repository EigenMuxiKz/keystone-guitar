// Load src files into a Node global for tests: require('./load')(['theory.js','guitar.js'])
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = function (files) {
  if (typeof window === "undefined") globalThis.window = globalThis;
  files.forEach(f => vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), { filename: f }));
  return globalThis.PA;
};
