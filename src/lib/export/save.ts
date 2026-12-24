/** Hands a finished file to the browser. */
export function handOver(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers start the download a moment later.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** "expressjs/express" -> "expressjs-express" */
export const fileName = (owner: string, name: string) => `${owner}-${name}`.toLowerCase().replace(/[^a-z\d]+/g, "-").replace(/^-|-$/g, "");
