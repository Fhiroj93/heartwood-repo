import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { site } from "@/config/site";
import { readAddress } from "@/lib/github/address";

export async function generateMetadata({ params }: PageProps<"/r/[owner]/[repo]">): Promise<Metadata> {
  const { owner, repo } = await params;
  const result = readAddress(`${decodeURIComponent(owner)}/${decodeURIComponent(repo)}`);
  if (!result.ok) return { title: "Not a repository", robots: { index: false } };
  const name = `${result.address.owner}/${result.address.name}`;
  const title = `${name}, read like tree rings`;
  const description = `The rings of ${name}: its history, health, packages, README and what to fix next. ${site.name} is free and open source.`;
  return {
    title: name,
    description,
    // Anybody can type any address here, so search engines only get the start page.
    robots: { index: false },
    alternates: { canonical: `/r/${name}` },
    openGraph: { type: "website", siteName: site.name, title, description, url: `/r/${name}`, images: "/opengraph-image" },
    twitter: { card: "summary_large_image", title, description, images: "/opengraph-image" },
  };
}

/** Tells Next.js that only the title waits for the address. Everything else is ready before anybody asks. */
async function TitleNeedsAddress() {
  await connection();
  return null;
}

/** The report is made in the visitor's browser. See components/reader/reader.tsx */
export default function RepoPage() {
  return (
    <Suspense fallback={null}>
      <TitleNeedsAddress />
    </Suspense>
  );
}
