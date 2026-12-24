/** The steps of reading a repository, in the order in which people see them. In a file of its own, so that the page can show them before the reader is loaded. */
export type StepId = "repo" | "history" | "tree" | "activity" | "files" | "packages" | "safety";

export const STEPS: { id: StepId; label: string }[] = [
  { id: "repo", label: "Find the repository" },
  { id: "history", label: "Count the rings" },
  { id: "tree", label: "Walk through the folders" },
  { id: "activity", label: "Look at releases and issues" },
  { id: "files", label: "Read the README and settings" },
  { id: "packages", label: "Compare packages with their newest versions" },
  { id: "safety", label: "Look for known security problems" },
];

export interface StepReport {
  step: StepId;
  state: "working" | "done" | "partly";
  note?: string;
}
