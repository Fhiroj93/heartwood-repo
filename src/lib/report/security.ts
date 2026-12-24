import type { Facts } from "../facts";
import { NOT_THEIRS, ONLY_FOR_TESTS } from "../github/pick";
import { count, list } from "../words";

/**
 * Looks for things that often go wrong: private files in public, keys in settings, and automation that trusts strangers.
 * A finding is a reason to look, never a proof.
 */

export interface Finding {
  id: string;
  kind: "secret" | "automation" | "install";
  title: string;
  where: string;
  detail: string;
  check: string;
  /** True when it is very likely a real problem. */
  isSerious: boolean;
}

const PRIVATE_FILES: [pattern: RegExp, title: string][] = [
  [/(?:^|\/)\.env(?!.*(?:example|sample|template|dist|default|test|ci|schema|vault))(?:\.[\w-]+)*$/i, "A file with secret settings is public"],
  [/(?:^|\/)(?:id_rsa|id_dsa|id_ecdsa|id_ed25519)$/, "A private SSH key is public"],
  [/\.(?:p12|pfx|jks|keystore|ppk)$/i, "A file with private keys is public"],
  [/(?:^|\/)(?:[\w-]*service[-_]?account[\w-]*|client_secret[\w.-]*|credentials)\.json$/i, "A file with credentials is public"],
  [/(?:^|\/)\.(?:htpasswd|netrc|pgpass)$|(?:^|\/)\.aws\/credentials$/, "A file with passwords is public"],
  [/(?:^|\/)[\w.-]*\.tfstate$/, "The state of the servers is public, and it often contains passwords"],
  [/\.kdbx$/i, "A password database is public"],
  [/(?:^|\/)(?:[\w-]*(?:dump|backup)[\w-]*\.(?:sql|db|bak|sql\.gz)|[\w-]+\.sql\.gz)$/i, "A copy of a database is public"],
];

const SECRETS: [pattern: RegExp, name: string][] = [
  [/\bAKIA[0-9A-Z]{16}\b/, "an AWS access key"],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, "a GitHub token"],
  [/\bgithub_pat_[A-Za-z0-9_]{50,}\b/, "a GitHub token"],
  [/\bsk_live_[A-Za-z0-9]{20,}\b/, "a live Stripe key"],
  [/\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{32,}\b/, "a key for an AI provider"],
  [/\bxox[abprs]-[A-Za-z0-9-]{20,}\b/, "a Slack token"],
  [/\bnpm_[A-Za-z0-9]{36}\b/, "an npm token"],
  [/\bSG\.[\w-]{20,}\.[\w-]{20,}\b/, "a SendGrid key"],
  [/-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY/, "a private key"],
  [/\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis|amqp):\/\/[^\s:/"']+:(?!(?:password|pass|secret|example|postgres|root|user|changeme|\*+|<|\$|%|\{))[^\s@"']{6,}@(?!localhost|127\.|db\b|postgres\b|mysql\b|redis\b|mongo\b|host\b|example)[^\s"']+/i, "a database address with its password"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "a Google API key"],
];
const PLACEHOLDER = /your|example|xxxx|1234567|placeholder|changeme|dummy|fake|test/i;

const hide = (secret: string) => `${secret.slice(0, 6)}…`;

function findPrivateFiles({ tree }: Facts): Finding[] {
  const found: Finding[] = [];
  for (const [path] of tree.files) {
    if (NOT_THEIRS.test(path)) continue;
    const match = PRIVATE_FILES.find(([pattern]) => pattern.test(path));
    if (!match) continue;
    const isSample = ONLY_FOR_TESTS.test(path);
    found.push({
      id: `file:${path}`,
      kind: "secret",
      title: match[1],
      where: path,
      detail: isSample ? "It lies in a folder for tests or examples, so it may be made up." : "Everybody can download it, also from older commits.",
      check: "Open the file. If the values are real, change them at the service they belong to. Deleting the file is not enough, because the history keeps it.",
      isSerious: !isSample,
    });
  }
  return found;
}

function findSecrets({ files }: Facts): Finding[] {
  return Object.entries(files).flatMap(([path, text]) => {
    if (/readme/i.test(path)) return [];
    for (const [pattern, name] of SECRETS) {
      const match = pattern.exec(text);
      if (!match || PLACEHOLDER.test(match[0])) continue;
      const line = text.slice(0, match.index).split("\n").length;
      // Google keys for the browser are public by design. They only need limits.
      const isForBrowsers = name === "a Google API key";
      return [{
        id: `secret:${path}`,
        kind: "secret" as const,
        title: `This looks like ${name}`,
        where: `${path}, line ${line}`,
        detail: `It begins with ${hide(match[0])}`,
        check: isForBrowsers ? "Keys for websites are allowed to be visible. Check in the Google Cloud console that this one only works for your own site." : "If it is real, make a new one at the provider and switch this one off today. Then keep it in a secret setting, not in a file.",
        isSerious: !isForBrowsers,
      }];
    }
    return [];
  });
}

const TRUSTED = /^(?:actions|github)\//;

/** The commands of every "run" step, without its other settings: text in "env" is safe. */
function commandsOf(workflow: string): string[] {
  const lines = workflow.split("\n");
  const found: string[] = [];
  for (let at = 0; at < lines.length; at++) {
    const start = /^([ \t]*(?:- +)?)run:(.*)$/.exec(lines[at]);
    if (!start) continue;
    const block = [start[2]];
    while (at + 1 < lines.length && (!lines[at + 1].trim() || lines[at + 1].search(/\S/) > start[1].length)) block.push(lines[++at]);
    found.push(block.join("\n"));
  }
  return found;
}

/** Reads the workflow files as text. A few careful patterns find the well known traps. */
export function readWorkflows(files: Record<string, string>): Finding[] {
  const loose: string[] = [];
  const found: Finding[] = [];
  for (const [path, raw] of Object.entries(files)) {
    if (!path.startsWith(".github/workflows/")) continue;
    const text = raw.replace(/^[ \t]*#.*$/gm, "");
    const name = path.slice(".github/workflows/".length);
    const takesStrangers = /^[ \t]*(?:-[ \t]*)?["']?pull_request_target["']?\s*:?/m.test(text) || /\bon:\s*\[?[^\n]*\bpull_request_target\b/.test(text);
    if (takesStrangers) {
      const runsTheirCode = /uses:\s*["']?actions\/checkout/.test(text) && /github\.event\.pull_request\.head|github\.head_ref/.test(text);
      found.push({
        id: `target:${name}`,
        kind: "automation",
        title: runsTheirCode ? "A workflow runs code from strangers with your secrets" : "A workflow gives pull requests from strangers access to secrets",
        where: path,
        detail: runsTheirCode ? "It starts on pull_request_target and checks out the code of the pull request." : "It starts on pull_request_target. That is fine as long as it never runs code from the pull request.",
        check: "Use the event pull_request when you do not need secrets. Read “Preventing pwn requests” by the GitHub Security Lab.",
        isSerious: runsTheirCode,
      });
    }
    if (/permissions:\s*["']?write-all/.test(text)) {
      found.push({ id: `write:${name}`, kind: "automation", title: "A workflow may change everything in the repository", where: path, detail: "It has the permission write-all.", check: "Write “permissions: contents: read” at the top and add only what a job needs.", isSerious: true });
    }
    const injected = commandsOf(text).some((command) => /\$\{\{\s*github\.(?:event\.(?:issue|pull_request|comment|review|discussion)\.(?:title|body|head\.ref)|head_ref)\b/.test(command));
    if (injected) {
      found.push({ id: `inject:${name}`, kind: "automation", title: "Text from strangers ends up in a command", where: path, detail: "A title or a comment is put straight into a “run” step, so somebody could write a command there.", check: "Put the text into an environment variable first and use that variable in the command.", isSerious: true });
    }
    for (const [, action] of text.matchAll(/uses:\s*["']?([\w.-]+\/[\w./-]+@[\w./-]+)/g)) {
      const [target, version] = action.split("@");
      if (!TRUSTED.test(target) && !/^[a-f\d]{40}$/i.test(version) && !loose.includes(action)) loose.push(action);
    }
  }
  if (loose.length) {
    found.push({
      id: "loose",
      kind: "automation",
      title: `${count(loose.length, "action")} from other people can change without notice`,
      where: loose.slice(0, 3).join(", ") + (loose.length > 3 ? ` and ${loose.length - 3} more` : ""),
      detail: "They are used by a tag or a branch. Whoever owns the action can move that tag to other code.",
      check: "Write the full commit number instead of the tag. Dependabot can keep such numbers up to date.",
      isSerious: false,
    });
  }
  return found;
}

function findInstallScripts(scripts: Record<string, string>): Finding[] {
  const names = ["preinstall", "install", "postinstall"].filter((name) => scripts[name] && !/^(?:husky|patch-package|node-gyp rebuild|prisma generate|exit 0|true)\b/.test(scripts[name]));
  if (!names.length) return [];
  return [{
    id: "install",
    kind: "install",
    title: "Something runs by itself during installation",
    where: "package.json",
    detail: `${list(names)}: ${scripts[names[0]].slice(0, 100)}`,
    check: "Read the command before you install. It runs with all your rights.",
    isSerious: false,
  }];
}

export function findRisks(facts: Facts, scripts: Record<string, string>): Finding[] {
  const files = findPrivateFiles(facts);
  const secrets = findSecrets(facts).filter(({ where }) => !files.some((file) => file.isSerious && where.startsWith(`${file.where},`)));
  return [...files, ...secrets, ...readWorkflows(facts.files), ...findInstallScripts(scripts)].sort((a, b) => Number(b.isSerious) - Number(a.isSerious)).slice(0, 14);
}
