import { describe, expect, it } from "vitest";
import { addressFromPath, readAddress } from "@/lib/github/address";

const read = (text: string) => {
  const result = readAddress(text);
  return result.ok ? `${result.address.owner}/${result.address.name}` : result.message;
};

describe("readAddress", () => {
  it.each([
    ["expressjs/express", "expressjs/express"],
    ["  https://github.com/pallets/flask  ", "pallets/flask"],
    ["https://github.com/pallets/flask/tree/main/src?tab=readme#top", "pallets/flask"],
    ["git@github.com:vuejs/core.git", "vuejs/core"],
    ["git clone https://github.com/vuejs/core.git my-folder", "vuejs/core"],
    ["gh repo clone cli/cli", "cli/cli"],
    ["github.com/nodejs/node/issues/12", "nodejs/node"],
    ["https://raw.githubusercontent.com/nodejs/node/main/README.md", "nodejs/node"],
    ["https://maya-example.github.io/portfolio/", "maya-example/portfolio"],
    ["https://maya-example.github.io", "maya-example/maya-example.github.io"],
    ["See (https://github.com/sindresorhus/awesome) for more", "sindresorhus/awesome"],
  ])("finds the repository in %s", (input, expected) => expect(read(input)).toBe(expected));

  it.each([
    ["", "Paste the address"],
    ["express", "only half of it"],
    ["https://gitlab.com/group/project", "gitlab.com"],
    ["https://example.com/a/b", "not a GitHub address"],
    ["https://github.com/features/actions", "a page of GitHub itself"],
    ["a b c", "only half of it"],
    ["../../etc/passwd", "owner and a name"],
    ["<script>alert(1)</script>/x", "owner and a name"],
  ])("explains what is wrong with %j", (input, expected) => expect(read(input)).toContain(expected));

  it("reads our own path and refuses tricks in it", () => {
    expect(addressFromPath("/r/pallets/flask")).toEqual({ ok: true, address: { owner: "pallets", name: "flask" } });
    expect(addressFromPath("/r/pallets/..%2F..")?.ok).toBe(false);
    expect(addressFromPath("/privacy")).toBeNull();
  });
});
