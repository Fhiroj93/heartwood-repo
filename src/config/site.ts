/** Everything you need to change to make this project your own is in this file. */
export const site = {
  name: "Heartwood",
  title: "Heartwood: read a GitHub repository like tree rings",
  description: "Paste a GitHub repository to read its whole life: health, dependencies, README, security and what to fix next.",
  /** The address of the live site, used for link previews and the sitemap. */
  url: "https://heartwood-repo.vercel.app",
  repo: "https://github.com/Fhiroj93/heartwood-repo",
  author: {
    name: "Fhiroj Shaik",
    brand: "Learn with Fhiroj",
    github: "https://github.com/Fhiroj93",
    email: "fhirojshaik231@gmail.com",
    courses: "https://learn-with-fhiroj-courses.netlify.app/",
    youtube: "https://www.youtube.com/@lwf_123f",
    instagram: "https://www.instagram.com/learn.with.fhiroj/",
  },
} as const;

export const contactLinks = [
  { label: "GitHub", href: site.author.github },
  { label: "Email", href: `mailto:${site.author.email}` },
  { label: "Free AI courses", href: site.author.courses },
  { label: "YouTube", href: site.author.youtube },
  { label: "Instagram", href: site.author.instagram },
] as const;
