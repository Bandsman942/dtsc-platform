import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { englishMissing, issueCodes, publicSiteContent, readSiteItems, shownItems, siteLimits, siteSections, siteSectionSchemas } = await import("../lib/public-content/site-content.ts");
const { defaultIdeas, defaultProjects } = await import("../lib/public-content/default-projects.ts");
const { sectorsCopy } = await import("../lib/public-i18n/sectors.ts");
const { publicHomeCopy } = await import("../lib/public-i18n/home.ts");
const { sectorIds } = await import("../lib/public-urls.ts");
const read = (path) => readFileSync(path, "utf8");
const codes = (section, value) => issueCodes(siteSectionSchemas[section].safeParse(value).error?.issues ?? []);
const page = (items, locale = "fr") => publicSiteContent({ ...Object.fromEntries(siteSections.map((section) => [section, []])), ...items }, locale);
const image = "/api/public/publication-images/publications/qa-user/11111111-1111-4111-8111-111111111111.webp?v=1";

// 1. Seven industries, the same everywhere: anchors, home page, photos of the Console.
for (const locale of ["fr", "en"]) {
  const { items } = sectorsCopy[locale];
  assert.deepEqual(items.map(({ id }) => id), sectorIds, locale);
  for (const { quote, id } of items) assert.match(quote, /^(«\u00a0.*\u00a0»|“.*”)$/, id);
  for (const item of publicHomeCopy[locale].industries.items) {
    const sector = items.find(({ id }) => `/secteurs#${id}` === item.href);
    assert.deepEqual([item.quote, item.name], [sector?.quote, sector?.name], "the home page repeats the industry it leads to");
  }
}

// 2. What is delivered with the site: the work of DTSC itself, suggestions called so, nobody and no client.
assert.deepEqual([codes("projects", defaultProjects), codes("ideas", defaultIdeas)], [{}, {}]);
assert.ok(defaultProjects.every(({ origin, client }) => origin === "own" && client === null), "no client is invented");
for (const item of [...defaultProjects, ...defaultIdeas]) assert.equal(englishMissing(item), false, item.id);
assert.deepEqual([page({}).team, page({}).photos, page({}).projects], [[], {}, { own: [], client: [] }]);
for (const { picture } of page({ projects: defaultProjects }, "en").projects.own) assert.ok(/-en\.webp$/.test(picture) && existsSync(`public${picture}`), "the English page shows the English screen");

// 3. A client project needs a name to give and a written agreement; a draft can wait.
const project = { ...defaultProjects[0], id: "c", origin: "client", client: "QA Client", picture: image, link: "https://example.com/", agreedOn: "2026-01-02" };
assert.deepEqual(codes("projects", [project]), {});
assert.deepEqual(codes("projects", [{ ...project, client: " ", agreedOn: null }]), { "0.client": "REQUIRED", "0.agreedOn": "AGREEMENT" });
assert.deepEqual(codes("projects", [{ ...project, visible: false, client: null, agreedOn: null }]), {});
for (const link of ["javascript:alert(1)", "//example.com", "/\\example.com", "http://example.com", "/a b"]) assert.deepEqual(codes("projects", [{ ...project, link }]), { "0.link": "LINK" }, link);
for (const picture of ["https://example.com/a.webp", "/brand/other.webp", "/brand/../x-fr.webp"]) assert.deepEqual(codes("projects", [{ ...project, picture }]), { "0.picture": "IMAGE" }, picture);
assert.equal(codes("projects", [{ ...project, service: "" }])["0.service"], undefined, "a project may belong to no service");
const shown = page({ projects: [project, { ...project, id: "h", visible: false }, ...defaultProjects] });
assert.deepEqual([shown.projects.client.map(({ client }) => client), shown.projects.own.length, shownItems(shown, "projects")], [["QA Client"], 1, 2]);
assert.doesNotMatch(JSON.stringify(shown), /agreedOn|2026-01-02|visible/, "agreement dates stay in the Console");

// 4. As many projects as needed: the limit only protects one request. The page opens them step by step and keeps them all.
const many = Array.from({ length: siteLimits.projects.stored }, (_, index) => ({ ...project, id: `p${index}` }));
assert.ok(many.length >= 300);
assert.deepEqual(codes("projects", many), {});
assert.equal(page({ projects: many }).projects.client.length, many.length);
assert.match(read("components/public/site/project-list.tsx"), /hidden=\{position < 0 \|\| position >= limit\}/);

// 5. Team: portrait optional, agreement required, one line per person. A photo has one place.
const member = { id: "m", visible: true, name: "QA Personne", roleFr: "Direction", roleEn: null, bioFr: "Un.\n\nDeux.", bioEn: null, portrait: null, profile: null, agreedOn: "2026-01-02" };
assert.deepEqual(codes("team", [member]), {});
assert.deepEqual(codes("team", [{ ...member, agreedOn: null }]), { "0.agreedOn": "AGREEMENT" });
assert.deepEqual(codes("team", [{ ...member, portrait: "https://example.com/a.jpg", profile: "http://x.test" }]), { "0.portrait": "IMAGE", "0.profile": "LINK" });
assert.deepEqual(page({ team: [member] }, "en").team, [{ id: "m", lang: "fr", name: "QA Personne", role: "Direction", bio: ["Un.", "Deux."], portrait: null, profile: null }]);
assert.match(read("components/public/site/team.tsx"), /if \(!members\.length\) return <RuledList items=\{copy\.roles\}/, "without a member, the functions of DTSC stay");
const photo = { id: "f", visible: true, place: "about", picture: image, altFr: "QA", altEn: null, captionFr: null, captionEn: null };
assert.deepEqual(codes("photos", [photo, { ...photo, id: "g" }]), { "1.place": "PLACE_TWICE" });
assert.deepEqual(codes("photos", [{ ...photo, picture: null }]), { "0.picture": "PHOTO_REQUIRED" });
assert.deepEqual(Object.keys(page({ photos: [photo, { ...photo, id: "s", place: "sante" }] }).photos), ["about", "sante"]);
assert.equal(readSiteItems("team", [member, { id: "damaged" }]).length, 1);

// 6. The words of a client, and no picture bought to look like DTSC.
const JARGON = /\bleviers?\b|\bworkflows?\b|\bKPIs?\b|\breporting\b|\bCEO\b|\bCOO\b|\bCTO\b|canonique|digitalis|cas d['’]application/i;
for (const file of ["lib/public-i18n/sectors.ts", "lib/public-i18n/projects.ts", "lib/public-i18n/about.ts", "lib/public-content/default-projects.ts"]) assert.doesNotMatch(read(file), JARGON, file);
for (const name of ["secteurs", "projets", "a-propos"]) assert.doesNotMatch(read(`app/${name}/page.tsx`), /unsplash|pexels|hero-images/, name);
for (const name of ["ProjectList", "ProjectIdeas", "Team", "PagePhoto"]) assert.match(read("components/admin/site-content/site-preview.tsx"), new RegExp(`import \\{ ${name} \\} from "@/components/public/`), "the preview draws the components of the site");
console.log(`PASS public proof #1387 — ${sectorIds.length} industries, ${siteSections.length} editable sections, ${siteLimits.projects.stored} projects accepted.`);
