import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("CommentBlocks", async (t) => {
  const env = await loadExtension("CommentBlocks");
  const ext = env.instance;
  t.eq(ext.commentReporter({ COMMENT: "note", PASS: "value" }), "value", "reporter passes through");
  t.eq(ext.commentReporter({ COMMENT: "note", PASS: 42 }), 42, "reporter keeps numbers");
  t.eq(ext.commentInline({ COMMENT: "ignored" }), undefined, "inline command");
  t.eq(ext.commentCblock({ COMMENT: "note", RUN: true }), true, "cblock true boolean");
  t.eq(ext.commentCblock({ COMMENT: "note", RUN: "true" }), true, "cblock true string");
  t.eq(ext.commentCblock({ COMMENT: "note", RUN: false }), false, "cblock false");
  t.eq(ext.commentCblock({ COMMENT: "note", RUN: "no" }), false, "cblock other string");
  env.close();
});
