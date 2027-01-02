// ─── Scrollback ───────────────────────────────────────────────────────────────
// `ansi-to-react` takes the WHOLE string, so a log that grows by one chunk was
// parsed again from its first byte on every chunk. The output is cut into blocks
// of complete lines instead: a block's text never changes once its last line has
// ended, so its memoised element is skipped, and a chunk costs only the unfinished
// tail. Output shorter than one block renders exactly the DOM it always did.

/** Lines per settled block: small enough to re-parse per chunk, big enough to keep the DOM flat. */
const BLOCK_LINES = 100;
/** Default `scrollback`. */
export const DEFAULT_SCROLLBACK = 10_000;

const ESC = "\u001b";
/** One CSI sequence, read the way `anser` reads it: private marker, parameters, final byte. */
const CSI_PATTERN = new RegExp(
  `${ESC}\\[([!\\x3c-\\x3f]*)([\\d;]*)([\\x20-\\x2c]*[\\x40-\\x7e])`,
  "g",
);
/** An escape sequence whose remaining bytes are still in the next chunk. */
const UNFINISHED_ESCAPE_PATTERN = new RegExp(`${ESC}(?:\\[[!\\x3c-\\x3f]*[\\d;]*)?$`);

/** The colours and decorations in force at a position, as the SGR parameters that set them. */
interface SgrState {
  fg: string | null;
  bg: string | null;
  decorations: readonly number[];
}
const SGR_RESET: SgrState = { bg: null, decorations: [], fg: null };
/** SGR "off" codes and the decoration(s) each one removes. */
const SGR_OFF: Readonly<Record<number, readonly number[]>> = {
  21: [1],
  22: [1, 2],
  23: [3],
  24: [4],
  25: [5],
  27: [7],
  28: [8],
  29: [9],
};

/** Reads `38`/`48`'s own parameters off `params`; `undefined` when they name no valid colour. */
function takeExtendedColor(params: string[]): string | undefined {
  const mode = params.shift();
  const size = mode === "5" ? 1 : mode === "2" ? 3 : 0;
  if (size === 0 || params.length < size) return undefined;
  const channels = params.splice(0, size).map((n) => Number.parseInt(n, 10));
  return channels.every((n) => n >= 0 && n <= 255) ? [mode, ...channels].join(";") : undefined;
}

/** The SGR state after `text`, mirroring `anser`'s own rules (the parser under `<Ansi>`). */
function advanceSgr(state: SgrState, text: string): SgrState {
  let { bg, decorations, fg } = state;
  for (const [, marker, rawParams, final] of text.matchAll(CSI_PATTERN)) {
    if (marker !== "" || final !== "m") continue;
    const params = (rawParams ?? "").split(";");
    while (params.length > 0) {
      const code = Number.parseInt(params.shift() ?? "", 10) || 0;
      const off = SGR_OFF[code];
      if (code === 0) ({ bg, decorations, fg } = SGR_RESET);
      else if (off) {
        for (const decoration of off) {
          const at = decorations.indexOf(decoration);
          if (at >= 0) decorations = decorations.filter((_, i) => i !== at);
        }
      } else if (code <= 9) {
        if (code !== 6) decorations = [...decorations, code];
      } else if (code === 38 || code === 48) {
        const color = takeExtendedColor(params);
        if (color !== undefined && code === 38) fg = `38;${color}`;
        else if (color !== undefined) bg = `48;${color}`;
      } else if (code === 39) fg = null;
      else if (code === 49) bg = null;
      else if ((code >= 30 && code < 38) || (code >= 90 && code < 98)) fg = String(code);
      else if ((code >= 40 && code < 48) || (code >= 100 && code < 108)) bg = String(code);
    }
  }
  return { bg, decorations, fg };
}

/** `text` with the state it starts in spelled out, so it can be parsed on its own. */
function withSgr(state: SgrState, text: string): string {
  const params = [...state.decorations, state.bg, state.fg].filter((p) => p !== null);
  if (params.length === 0) return text;
  // A leading backspace has nothing to erase; without this it would erase the prefix's own `m`.
  return `${ESC}[${params.join(";")}m${text.replace(/^[\b]+/, "")}`;
}

/**
 * Applies backspaces and carriage-return overwrites, which never reach past their
 * own line. `<Ansi>` does the same with the same rules; doing it first keeps a
 * progress bar's `\r` from overwriting the SGR prefix `withSgr` adds.
 */
function resolveOverwrites(text: string): string {
  let resolved = text;
  for (let before = ""; before.length !== resolved.length; ) {
    before = resolved;
    resolved = before.replace(/[^\n][\b]/g, "");
  }
  if (!resolved.includes("\r")) return resolved;
  resolved = resolved.replace(/\r+\n/g, "\n");
  while (/\r./.test(resolved)) {
    resolved = resolved.replace(
      /^([^\r\n]*)\r+([^\r\n]+)/gm,
      (_, base: string, insert: string) => insert + base.slice(insert.length),
    );
  }
  return resolved;
}

/** Index just past the `count`-th newline in `text` (from `from`), or -1 when there are fewer. */
function afterLines(text: string, count: number, from = 0): number {
  let at = from;
  for (let i = 0; i < count; i++) {
    const newline = text.indexOf("\n", at);
    if (newline === -1) return -1;
    at = newline + 1;
  }
  return at;
}

function countLines(text: string): number {
  if (text === "") return 0;
  let lines = text.endsWith("\n") ? 0 : 1;
  for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1)) lines++;
  return lines;
}

interface TerminalBlock {
  /** Position in the whole output, so a block keeps its key when it settles or older ones drop. */
  index: number;
  settled: boolean;
  text: string;
}

/** What the reader remembers of a settled block. */
interface SettledBlock {
  body: string;
  sgr: SgrState;
  text: string;
}

/**
 * Cuts a growing output into blocks. It only CACHES what it derives from `output`:
 * an output that does not extend the last one (cleared, replaced, an abandoned
 * concurrent render) starts over, so the result depends on the arguments alone.
 * Blocks past the scrollback give their text back; asking for them again (a raised
 * `scrollback`) starts over too.
 *
 * `settledBlocks` is the cache itself, passed in by the test that checks it is emptied.
 */
export function createScrollbackReader(settledBlocks: SettledBlock[] = []) {
  const blocks = settledBlocks;
  let source = "";
  let tailSgr = SGR_RESET;
  /** Blocks below this index have been emptied. */
  let emptied = 0;

  return function read(
    output: string,
    scrollback: number,
  ): { blocks: TerminalBlock[]; dropped: number } {
    if (!output.startsWith(source)) reset();
    let tailStart = source.length;
    for (;;) {
      const end = afterLines(output, BLOCK_LINES, tailStart);
      if (end === -1) break;
      const body = resolveOverwrites(output.slice(tailStart, end));
      blocks.push({ body, sgr: tailSgr, text: withSgr(tailSgr, body) });
      tailSgr = advanceSgr(tailSgr, body);
      tailStart = end;
    }
    if (tailStart !== source.length) source = output.slice(0, tailStart);

    const tail = resolveOverwrites(output.slice(tailStart).replace(UNFINISHED_ESCAPE_PATTERN, ""));
    const limit = Number.isNaN(scrollback)
      ? DEFAULT_SCROLLBACK
      : Math.max(1, Math.ceil(scrollback));
    const dropped = Math.max(0, blocks.length * BLOCK_LINES + countLines(tail) - limit);
    const first = Math.floor(dropped / BLOCK_LINES);
    if (first < emptied) {
      reset();
      return read(output, scrollback);
    }
    for (; emptied < first; emptied++) {
      const block = blocks[emptied];
      if (block) block.body = block.text = "";
    }

    const visible: TerminalBlock[] = blocks
      .slice(first)
      .map(({ text }, i) => ({ index: first + i, settled: true, text }));
    visible.push({ index: blocks.length, settled: false, text: withSgr(tailSgr, tail) });

    // The oldest visible block loses the lines past the cap, never its colours.
    const partial = dropped % BLOCK_LINES;
    const oldest = visible[0];
    if (partial > 0 && oldest) {
      const { body, sgr } = blocks[first] ?? { body: tail, sgr: tailSgr };
      const cut = afterLines(body, partial);
      oldest.text = withSgr(advanceSgr(sgr, body.slice(0, cut)), body.slice(cut));
    }
    return { blocks: visible, dropped };
  };

  function reset() {
    source = "";
    tailSgr = SGR_RESET;
    blocks.length = 0;
    emptied = 0;
  }
}
