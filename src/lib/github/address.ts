/** Finds the owner and the name in whatever people paste: links with a branch, a file or an issue, SSH addresses, clone commands. */

export interface Address {
  owner: string;
  name: string;
}

export type AddressResult = { ok: true; address: Address } | { ok: false; message: string };

const OWNER = /^[a-z\d](?:[a-z\d-]{0,38})$/i;
const NAME = /^[\w.-]{1,100}$/;
/** Pages of GitHub itself that look like an owner. */
const NOT_OWNERS = new Set(["about", "apps", "collections", "contact", "customer-stories", "enterprise", "events", "explore", "features", "issues", "join", "login", "marketplace", "new", "notifications", "orgs", "organizations", "pricing", "pulls", "search", "security", "sessions", "settings", "signup", "site", "sponsors", "stars", "team", "topics", "trending", "users"]);
const OTHER_HOSTS = /(gitlab\.[a-z]+|bitbucket\.org|codeberg\.org|sourceforge\.net|dev\.azure\.com|gitee\.com|sr\.ht)/i;

const fail = (message: string): AddressResult => ({ ok: false, message });

export function readAddress(input: string): AddressResult {
  const text = input.trim().slice(0, 2000);
  if (!text) return fail("Paste the address of a GitHub repository, or type owner/name.");
  const other = OTHER_HOSTS.exec(text);
  if (other && !/github/i.test(text)) return fail(`This is an address on ${other[1].toLowerCase()}. Heartwood can only read GitHub.`);

  // owner.github.io/name is the website of owner/name.
  const pages = /(?:^|\/\/|\s)([a-z\d-]+)\.github\.io(?:\/([\w.-]+))?/i.exec(text);
  if (pages) return check(pages[1], pages[2] ?? `${pages[1]}.github.io`);

  const link = /(?:raw\.githubusercontent\.com|codeload\.github\.com|api\.github\.com\/repos|github\.(?:com|dev))[/:]+([^\s?#"'<>)\]]+)/i.exec(text);
  const path = link ? link[1] : text.replace(/^(?:gh repo clone|git clone|github:)\s*/i, "").split(/[\s?#]/)[0];
  if (!link && /^[a-z]+:\/\/|^www\.|^[\w-]+\.(?:com|org|net|io|dev)\b/i.test(path)) return fail("This is not a GitHub address. It should look like github.com/owner/name.");
  const [owner = "", name = ""] = path.replace(/^\/+|\/+$/g, "").split("/");
  if (NOT_OWNERS.has(owner.toLowerCase())) return fail("This is a page of GitHub itself, not a repository. An address looks like github.com/owner/name.");
  if (!name) return OWNER.test(owner) ? fail(`“${owner}” is only half of it. Add the name of the repository: ${owner}/name.`) : fail("I need an owner and a name, like expressjs/express.");
  return check(owner, name);
}

function check(owner: string, rawName: string): AddressResult {
  let name = rawName;
  try {
    name = decodeURIComponent(rawName);
  } catch {
    // A broken percent sign. The test below will say no.
  }
  name = name.replace(/\.git$/i, "");
  if (!OWNER.test(owner) || !NAME.test(name) || /^\.{1,2}$/.test(name)) return fail("I need an owner and a name, like expressjs/express.");
  return { ok: true, address: { owner, name } };
}

export const addressPath = ({ owner, name }: Address) => `/r/${owner}/${name}`;

/** Reads the address back from our own path /r/owner/name. */
export function addressFromPath(path: string): AddressResult | null {
  const match = /^\/r\/([^/]+)\/([^/]+)\/?$/.exec(path);
  return match && check(match[1], match[2]);
}

/** The page of a file ("blob") or a folder ("tree") on GitHub. */
export function onGitHub({ owner, name, branch }: { owner: string; name: string; branch: string }, kind: "blob" | "tree", path: string): string {
  return `https://github.com/${[owner, name, kind, ...branch.split("/"), ...path.split("/")].map(encodeURIComponent).join("/")}`;
}
