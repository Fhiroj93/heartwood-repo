/**
 * Reads a server-sent events response and yields the `data:` payload of each event.
 * Handles payloads split across network chunks, CRLF line endings and multi-line data.
 */
export async function* readEvents(response: Response): AsyncGenerator<string> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let data: string[] = [];

  const takeLine = (line: string): string | null => {
    if (line === "") {
      if (data.length === 0) return null;
      const payload = data.join("\n");
      data = [];
      return payload;
    }
    if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    return null;
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        const payload = takeLine(buffer.slice(0, newline).replace(/\r$/, ""));
        buffer = buffer.slice(newline + 1);
        if (payload !== null) yield payload;
        newline = buffer.indexOf("\n");
      }
      if (done) break;
    }
    if (buffer) takeLine(buffer.replace(/\r$/, ""));
    const last = takeLine("");
    if (last !== null) yield last;
  } finally {
    reader.cancel().catch(() => {});
  }
}
