import assert from "node:assert/strict";
import { test } from "node:test";
import { richContentExcerpt, richContentFeedPreview, sanitizeRichHtml, hasMeaningfulRichContent, legacyAnnouncementImagePath, legacyAnnouncementImagePaths, introducesLegacyAnnouncementImage } from "../lib/rich-content.ts";

test("keeps editorial formatting", () => {
  assert.equal(sanitizeRichHtml("<h2>Titre</h2><p><strong>Texte</strong> <em>utile</em>.</p>"), "<h2>Titre</h2><p><strong>Texte</strong> <em>utile</em>.</p>");
});
test("discards script, svg, iframe and hostile subtrees", () => {
  const html = sanitizeRichHtml('<p>Avant</p><script>alert(1)</script><svg><a href="javascript:alert(1)">X</a></svg><iframe src="https://evil.test"></iframe><p>Après</p>');
  assert.equal(html, "<p>Avant</p><p>Après</p>");
});
test("removes handlers, javascript URLs and data SVG images", () => {
  const html = sanitizeRichHtml('<img src="/api/public/publication-images/c.webp" onerror=alert(1)><a href="java&#x73;cript:alert(1)" onclick="evil()">Lien</a><img src="data:image/svg+xml;base64,AAAA">');
  assert.ok(html.includes('src="/api/public/publication-images/c.webp"'));
  for (const unsafe of ["onerror","onclick","javascript:","data:image","<a"]) assert.ok(!html.includes(unsafe));
});
test("permits only safe inline styles", () => {
  const html = sanitizeRichHtml('<p style="line-height:1.5;margin-bottom:12px;background-image:url(javascript:evil);position:fixed;color:#0057b8">Texte</p>');
  for (const allowed of ["line-height:1.5","margin-bottom:12px","color:#0057b8"]) assert.ok(html.includes(allowed));
  for (const blocked of ["background-image","position:fixed","javascript:"]) assert.ok(!html.includes(blocked));
});
test("safe links ignore attacker-specified target and rel", () => {
  const html = sanitizeRichHtml('<a href="https://example.org/?a=1&amp;b=2" target="_self" rel="opener">Lire</a>');
  assert.ok(html.includes('href="https://example.org/?a=1&amp;b=2"'));
  assert.ok(html.includes('rel="noopener noreferrer nofollow"'));
  assert.ok(!html.includes('target="_self"'));
});
test("keeps tables, images and semantic structure", () => {
  const html = sanitizeRichHtml('<table class="dtsc-rich-table"><tbody><tr><td rowspan="2" onclick="evil()">1</td></tr></tbody></table><figure><img src="/img.webp" alt="Graphique"></figure>');
  assert.ok(html.includes("rowspan"));
  assert.ok(html.includes('src="/img.webp"'));
  assert.ok(!html.includes("onclick"));
});
test("malformed HTML remains inert", () => {
  const html = sanitizeRichHtml('<div><img src=x onerror=alert(1)><p>Texte<script>alert(1)');
  assert.ok(html.includes("Texte"));
  assert.ok(!html.includes("onerror"));
  assert.ok(!html.includes("<script"));
});

test("announcement accepts safe image-only content but rejects empty and hostile media", () => {
  assert.equal(hasMeaningfulRichContent('<p>   </p>'), false);
  assert.equal(hasMeaningfulRichContent('<img src="javascript:alert(1)">'), false);
  assert.equal(hasMeaningfulRichContent('<script>visible text</script>'), false);
  assert.equal(hasMeaningfulRichContent('<img src="/api/announcements/images/global/author/123.webp">'), true);
  assert.equal(hasMeaningfulRichContent("Article médical"), true);
});

test("legacy image detection preserves previous references but rejects new legacy uploads", () => {
  const path = "publications/test-author/11111111-1111-1111-1111-111111111111.webp";
  const src = "/api/public/publication-images/" + path;
  const img = '<img src="' + src + '?v=10">';
  assert.equal(legacyAnnouncementImagePath(src), path);
  assert.equal(legacyAnnouncementImagePath("https://app.example.test" + src + "?v=10"), path);
  assert.equal(legacyAnnouncementImagePath("/api/public/publication-images/publications/../bad.webp"), null);
  assert.deepEqual(legacyAnnouncementImagePaths(img + img), [path]);
  assert.deepEqual(legacyAnnouncementImagePaths('<a href="' + src + '">Reference</a>'), []);
  assert.equal(introducesLegacyAnnouncementImage(img), true);
  assert.equal(introducesLegacyAnnouncementImage(img + "<p>edited</p>", img), false);
});

test("long announcement excerpts preserve visual posts and discard hostile markup", () => {
  const body = "Texte clinique ".repeat(100);
  const excerpt = richContentExcerpt("<p>" + body + "</p><script>hidden</script>", 100);
  assert.ok(excerpt.endsWith("…"));
  assert.ok(excerpt.length <= 101);
  assert.ok(!excerpt.includes("<") && !excerpt.includes("hidden"));
  assert.equal(richContentExcerpt("<p>" + body + "</p><img src='/img.webp'>", 100), null);
  assert.equal(richContentExcerpt("<p>Court</p>", 100), null);
});

test("feed preview projects safe media independently of the text excerpt", () => {
  const input = '<p>' + 'Texte clinique '.repeat(100) + '</p><table><tr><td>Fin du tableau</td></tr></table><p>FIN</p>' +
    '<script><img src="/unsafe.png"></script><img src="javascript:alert(1)"><img src="/first.webp" alt="Graphique" onerror="evil()">' +
    '<video src="https://media.example.test/video.mp4" autoplay></video><img src="/second.png"><img src="/third.jpg"><img src="/fourth.webp">';
  const preview = richContentFeedPreview(input);
  assert.ok(preview.text.length <= 321 && !preview.text.includes("FIN") && !preview.text.includes("Fin du tableau"));
  assert.deepEqual(preview.media, [
    { kind: "image", src: "/first.webp", alt: "Graphique" },
    { kind: "video", src: "https://media.example.test/video.mp4", alt: "" },
    { kind: "image", src: "/second.png", alt: "" },
    { kind: "image", src: "/third.jpg", alt: "" },
  ]);
  assert.equal(preview.remainingMedia, 1);
  assert.deepEqual(richContentFeedPreview('<figure><img src="/api/announcements/images/global/author/123.webp"></figure>'), { text: "", media: [{ kind: "image", src: "/api/announcements/images/global/author/123.webp", alt: "" }], remainingMedia: 0 });
  assert.equal(richContentFeedPreview('<p>' + ' '.repeat(400) + 'Texte utile</p>').text, "Texte utile");
});
