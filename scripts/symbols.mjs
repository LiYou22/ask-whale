// Finds where functions, classes, types and constants are defined, one line
// at a time. Regexes, not parsers: a missed or extra symbol only makes
// search_code a little less precise, and the model reads the file anyway.

const PY = [/^\s*(?:async\s+)?def\s+(\w+)\s*\(/, /^\s*class\s+(\w+)\s*[(:]/, /^([A-Z][A-Z0-9_]+)\s*(?::[^=]+)?=/];

// Indented "name(...) {" lines are methods in JS/TS and the JVM languages.
const METHOD = /^\s+(?:(?:public|private|protected|internal|static|final|abstract|async|readonly|override|get|set|synchronized)\s+)*(?:[\w<>\[\],.?]+\s+)?(\w+)\s*\([^;]*\)\s*(?::[^={;]+)?(?:throws [\w., ]+)?\{\s*$/;

const JS = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*(\w+)/,
  /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+(\w+)\s*(?:[{<]|extends\b|implements\b|$)/,
  /^\s*(?:export\s+)?(?:declare\s+)?(?:interface|type|enum)\s+(\w+)/,
  /^(?:export\s+)?(?:const|let|var)\s+(\w+)\s*[=:]/,
  METHOD,
];

const JVM = [
  /^\s*(?:(?:public|private|protected|internal|static|final|abstract|sealed|data|open)\s+)*(?:class|interface|enum|record|object|struct|protocol)\s+(\w+)/,
  /^\s*(?:(?:public|private|protected|internal|static|override|open)\s+)*(?:fun|func)\s+(\w+)/,
  METHOD,
];

const GO = [/^func\s+(?:\([^)]*\)\s*)?(\w+)/, /^type\s+(\w+)/, /^(?:const|var)\s+(\w+)/];

const RUST = [
  /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:(?:async|const|unsafe|extern\s+"[^"]*")\s+)*(?:fn|struct|enum|trait|mod|type|union)\s+(\w+)/,
  /^\s*macro_rules!\s*(\w+)/,
];

const C = [
  /^\s*(?:template\s*<[^>]*>\s*)?(?:class|struct|union|enum(?:\s+class)?|namespace)\s+(\w+)\s*(?:[:{]|$)/,
  /^\s*#\s*define\s+(\w+)/,
  // A definition starts at column 0: return type, name, "(", and no ";" after
  // it, which would make it a prototype.
  /^(?:template\s*<[^>]*>\s*)?[A-Za-z_][\w:<>,*&\s]*?[\s*&](\w+)\s*\([^;]*$/,
];

const BY_EXT = {
  py: PY, pyi: PY,
  js: JS, jsx: JS, mjs: JS, cjs: JS, ts: JS, tsx: JS, mts: JS, cts: JS,
  java: JVM, kt: JVM, scala: JVM, swift: JVM, cs: JVM,
  go: GO,
  rs: RUST,
  c: C, h: C, cc: C, cpp: C, cxx: C, hh: C, hpp: C, cu: C, cuh: C, glsl: C, vert: C, frag: C, comp: C, metal: C,
};

const KEYWORDS = new Set([
  "if", "else", "for", "while", "do", "switch", "case", "catch", "return", "function", "delete",
  "sizeof", "typeof", "using", "typedef", "throw", "await", "yield", "with", "assert",
]);

const MAX_LINE = 300;
const MAX_PER_FILE = 300;
const MAX_SIGNATURE = 100;

// Returns [line number, name, the defining line] for each symbol in a file.
export function extractSymbols(path, text) {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  const patterns = BY_EXT[ext];
  if (!patterns || /\.min\.\w+$/.test(path)) return [];

  const out = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length && out.length < MAX_PER_FILE; i++) {
    const line = lines[i];
    if (line.length > MAX_LINE) continue;
    for (const re of patterns) {
      const name = line.match(re)?.[1];
      if (name && !KEYWORDS.has(name)) {
        out.push([i + 1, name, line.trim().slice(0, MAX_SIGNATURE)]);
        break;
      }
    }
  }
  return out;
}
