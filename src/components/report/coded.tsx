/** Our own hints mark code with backticks. Everything stays text, nothing is read as HTML. */
export function Coded({ text }: { text: string }) {
  return text.split("`").map((part, index) => (index % 2 ? <code key={index}>{part}</code> : part));
}
