# Roadmap

What version 1 leaves out, roughly in order of use. Pick one and open an issue before you start, so nobody does the same work twice.

## Next

- **Ask a question about the repository.** The guide explains it once. A second AI action could answer one question at a time, with the files it used. The material and the checks are in `src/lib/guide`.
- **Versions for more package systems.** Go, Rust, PHP, Ruby and Java packages are listed and checked for known security problems. Their newest versions are not compared yet. `src/lib/packages/registries.ts` has the pattern for npm and PyPI.
- **Workspaces.** In a repository with many packages, the report reads the eight most important package files. It could show one small report for each.
- **A page for printing.** The Markdown file and the picture are there. The report itself needs a print style.

## Good first issues

- Add folder names with their meaning to `src/data/places.ts`.
- Add tools to `src/data/tech.ts`, each with the file that proves it.
- Add a language to the workflow and test templates in `src/data/templates.ts`.

## Later

- Compare two trees side by side.
- Read a repository on GitLab or Codeberg.
- Other languages for the page itself.
