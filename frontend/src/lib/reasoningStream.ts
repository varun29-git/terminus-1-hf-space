const THINK_OPEN = '<think>';
const THINK_CLOSE = '</think>';

/** Separate reasoning from answer text, including a <think> already in the prompt. */
export class InlineThinkSplitter {
  private inThink: boolean;
  private carry = '';

  constructor(prefilledThinking = false) {
    this.inThink = prefilledThinking;
  }

  /** Structured reasoning fields mean subsequent content is already the answer channel. */
  useStructuredReasoning(): void {
    this.inThink = false;
  }

  push(chunk: string): { reasoning: string; content: string } {
    let buf = this.carry + chunk;
    this.carry = '';
    const result = { reasoning: '', content: '' };
    const append = (text: string) => {
      result[this.inThink ? 'reasoning' : 'content'] += text;
    };

    while (buf.length > 0) {
      const openAt = buf.indexOf(THINK_OPEN);
      const closeAt = buf.indexOf(THINK_CLOSE);
      const isOpen = openAt >= 0 && (closeAt < 0 || openAt < closeAt);
      const at = isOpen ? openAt : closeAt;
      if (at >= 0) {
        append(buf.slice(0, at));
        this.inThink = isOpen;
        buf = buf.slice(at + (isOpen ? THINK_OPEN.length : THINK_CLOSE.length));
        continue;
      }

      // Hold only a possible tag prefix; SSE can split a delimiter at any character.
      let tail = 0;
      for (const tag of [THINK_OPEN, THINK_CLOSE]) {
        for (let n = 1; n < tag.length && n <= buf.length; n += 1) {
          if (tag.startsWith(buf.slice(-n))) tail = Math.max(tail, n);
        }
      }
      append(buf.slice(0, buf.length - tail));
      this.carry = tail ? buf.slice(-tail) : '';
      break;
    }
    return result;
  }

  flush(): { reasoning: string; content: string } {
    const rest = this.carry;
    this.carry = '';
    return this.inThink ? { reasoning: rest, content: '' } : { reasoning: '', content: rest };
  }
}
