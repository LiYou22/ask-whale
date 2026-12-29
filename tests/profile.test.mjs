import test from "node:test";
import assert from "node:assert/strict";
import { parseProfile, profileNotes, examples } from "../scripts/parse-profile.mjs";

const readme = `<pre>
<b>❯ intro</b>
  <b>school</b>    example university
  <b>focus</b>     systems &amp; robotics
  <b>fun</b>       running
<b>❯ selected-projects</b>
  <!-- <a href="https://github.com/example/hidden">old</a> old repo -->
  <a href="https://github.com/example/Image-Model">images</a>   image generation
  <a href="https://github.com/example/compiler">compiler</a>    type checker
<b>❯ ask-whale</b>
  <a href="https://example.com">ask</a>
</pre>`;
const parse = s => parseProfile(s, "example", [{ name: "Image-Model" }, { name: "compiler" }]);

test("extracts public fields and keeps display names separate from repo slugs", () => {
  const profile = parse(readme);
  assert.deepEqual(profile.featured, [
    { name: "images", repo: "Image-Model", desc: "image generation" },
    { name: "compiler", repo: "compiler", desc: "type checker" },
  ]);
  assert.deepEqual(profile.fields, { school: "example university", focus: "systems & robotics", fun: "running" });
  const notes = profileNotes({ name: "Example", github: "example" }, profile);
  assert.match(notes, /images \(repo Image-Model\): image generation/);
  assert.doesNotMatch(notes, /hidden|example\.com/);
  assert.deepEqual(examples("Example", profile.featured), [
    "what does example work on?", "how does images work?", "what is compiler?",
  ]);
});

test("changing the selection removes old suggestions and updates notes", () => {
  const profile = parse(readme.replace(/.*Image-Model.*/, "").replace("robotics", "vision"));
  assert.deepEqual(examples("Example", profile.featured), [
    "what does example work on?", "how does compiler work?",
  ]);
  const notes = profileNotes({ name: "Example", github: "example" }, profile);
  assert.match(notes, /vision/);
  assert.doesNotMatch(notes, /images|robotics/);
});

test("stops on invalid structure, unresolved projects or duplicate links", () => {
  for (const broken of [
    readme.replace("selected-projects", "portfolio"),
    readme.replace("<b>focus</b>", "focus"),
    readme.replace(/.*<a href=.*$/gm, ""),
    readme.replace("Image-Model", "private"),
    readme.replace("Image-Model", "compiler"),
    readme.replace("example/compiler", "other/compiler"),
    readme.replace("type checker", ""),
    readme.replace("type checker", "<i>unparsed</i>"),
  ]) assert.throws(() => parse(broken));
});
