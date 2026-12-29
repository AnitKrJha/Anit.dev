/** Single source of truth for personal facts used across pages, SEO and structured data. */

export const SITE_URL = "https://anit.dev";

/** Date of birth (YYYY-MM-DD). The home page shows the age from this, and updates it in the browser too. */
export const BIRTH_DATE = "2003-01-01";

/** Whole years between `birth` (YYYY-MM-DD) and `on`. */
export function ageOn(birth: string, on = new Date()) {
  const [y, m, d] = birth.split("-").map(Number);
  const hadBirthday = on.getMonth() + 1 > m || (on.getMonth() + 1 === m && on.getDate() >= d);
  return on.getFullYear() - y - (hadBirthday ? 0 : 1);
}

export const person = {
  name: "Anit Jha",
  fullName: "Anit Kumar Jha",
  role: "DevOps, Tools & Automation Engineer",
  company: "Apple",
  team: "Apple Online Store",
  teamShort: "AOS",
  /** Age at build time; the page refreshes it on load. */
  age: ageOn(BIRTH_DATE),
  school: "Netaji Subhas University of Technology",
  schoolShort: "NSUT Delhi",
  /** Used for meta descriptions and JSON-LD. Keep under ~155 characters. */
  summary:
    "Anit Jha is a DevOps, tools and automation engineer at Apple, on the Apple Online Store, working with Kubernetes, Crossplane, Go, React and TypeScript.",
  knowsAbout: [
    "DevOps",
    "Platform engineering",
    "Infrastructure as code",
    "Kubernetes",
    "Crossplane",
    "Go",
    "TypeScript",
    "React",
    "Scala",
    "Web development",
  ],
};

export type Social = {
  label: string;
  handle: string;
  url: string;
  icon: "github" | "linkedin" | "x" | "instagram";
};

export const socials: Social[] = [
  { label: "GitHub", handle: "anitkrjha", url: "https://github.com/anitkrjha", icon: "github" },
  { label: "LinkedIn", handle: "anitjha", url: "https://www.linkedin.com/in/anitjha", icon: "linkedin" },
  { label: "X", handle: "_anitjha", url: "https://x.com/_anitjha", icon: "x" },
  { label: "Instagram", handle: "anitjhaaa", url: "https://www.instagram.com/anitjhaaa", icon: "instagram" },
];

export type Role = {
  when: string;
  title: string;
  org: string;
  summary: string;
  stack: string[];
  current?: boolean;
  /** Show the Apple logo next to the org. */
  apple?: boolean;
};

export const experience: Role[] = [
  {
    when: "2025 – now",
    title: "AOS DevOps, Tools & Automation Engineer",
    org: "Apple",
    summary:
      "DevOps plus automation, or whatever we're calling it this year. I work on infrastructure as code with Crossplane on Kubernetes, write tooling in Go, and build the internal web tools on top in React and TypeScript.",
    stack: ["Kubernetes", "Crossplane", "IaC", "Go", "React", "TypeScript"],
    current: true,
    apple: true,
  },
  {
    when: "Jan – Jun 2025",
    title: "Software Engineering Intern, Checkout",
    org: "Apple",
    summary: "Worked on the checkout flow in Scala, mostly on how offers are handled at checkout.",
    stack: ["Scala"],
    apple: true,
  },
  {
    when: "Jul – Dec 2024",
    title: "Software Engineering Intern, SmartThings",
    org: "Samsung Research Institute",
    summary:
      "Worked on the SmartThings Android app. I raised test coverage on the device control screens with unit and UI tests, and built quick actions that run a scene from a long press on the app icon.",
    stack: ["Kotlin", "Android", "JUnit", "Espresso"],
  },
  {
    when: "2021 – 2025",
    title: "B.Tech, Computer Science",
    org: "NSUT Delhi",
    summary:
      "Built the site for Moksha Innovision, the university fest, and far too many side projects between classes.",
    stack: [],
  },
];

export const toolbox: { label: string; items: string[] }[] = [
  { label: "Infrastructure", items: ["Kubernetes", "Crossplane", "Infrastructure as code", "CI/CD", "Linux"] },
  { label: "Languages", items: ["Go", "TypeScript", "Scala", "Kotlin", "Python", "Java"] },
  { label: "Frontend", items: ["React", "Next.js", "Astro", "Tailwind CSS", "Three.js"] },
  { label: "Also", items: ["Git", "Supabase", "WebSockets", "Firebase"] },
];
