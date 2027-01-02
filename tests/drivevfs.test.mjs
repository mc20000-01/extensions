import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("DriveVFS", async (t) => {
  const env = await loadExtension("DriveVFS");
  const ext = env.instance;
  const read = (...args) => ext.read(...args);

  await ext.make({ TYPE: "folder", PATH: "!/docs", NAME: "" });
  t.eq(ext.exists({ PATH: "!/docs" }), true, "folder exists");
  t.eq(await read({ FIELD: "type", PATH: "!/docs" }), "folder", "folder type");

  await ext.make({ TYPE: "file", PATH: "!/docs/a.txt", NAME: "" });
  await ext.edit({ PATH: "!/docs/a.txt", DATA: "alpha" });
  t.eq(await read({ FIELD: "content", PATH: "!/docs/a.txt" }), "alpha", "file content");
  t.eq(await read({ FIELD: "content", PATH: "!/docs/../docs/a.txt" }), "alpha", "normalized path");
  t.eq(await read({ FIELD: "size", PATH: "!/docs/a.txt" }), 5, "file size");
  t.eq(await read({ FIELD: "name", PATH: "!/docs/a.txt" }), "a.txt", "file name");
  t.eq(await read({ FIELD: "path", PATH: "!/docs/a.txt" }), "!/docs/a.txt", "original path");
  t.ok((await read({ FIELD: "created", PATH: "!/docs/a.txt" })).endsWith("Z"), "created ISO date");
  t.eq(await read({ FIELD: "count", PATH: "!/docs/a.txt" }), 1, "edit count");
  t.eq(await read({ FIELD: "locked", PATH: "!/docs/a.txt" }), "none", "unlocked status");
  t.eq(await read({ FIELD: "owner", PATH: "!/docs/a.txt" }), "", "no owner");

  await ext.make({ TYPE: "file", PATH: "!/docs/sub/b.txt", NAME: "" });
  await ext.edit({ PATH: "!/docs/sub/b.txt", DATA: "beta" });
  t.eq(ext.exists({ PATH: "!/docs/sub" }), true, "parent folder auto-created");
  const subChildren = JSON.parse(await read({ FIELD: "content", PATH: "!/docs/sub" }));
  t.deepEq(subChildren.map((item) => item.name), ["b.txt"], "folder content lists children");
  t.eq(await read({ FIELD: "content", PATH: "!/docs/sub/b.txt" }), "beta", "nested file content");

  const children = JSON.parse(await read({ FIELD: "children", PATH: "!/docs" }));
  t.deepEq(children.map((item) => item.name), ["a.txt", "sub"], "children sorted by name");
  t.deepEq(children.map((item) => item.path), ["!/docs/a.txt", "!/docs/sub"], "children display paths");
  t.deepEq(children.map((item) => item.type), ["file", "folder"], "children types");

  await ext.make({ TYPE: "link", PATH: "!/docs/a.txt", NAME: "latest" });
  t.eq(await read({ FIELD: "content", PATH: "$/latest" }), "!/docs/a.txt", "link target");
  t.eq(await read({ FIELD: "type", PATH: "$/latest" }), "link", "link type");

  await ext.make({ TYPE: "folder", PATH: "!/drive", NAME: "" });
  await ext.make({ TYPE: "file", PATH: "!/drive/note.txt", NAME: "" });
  await ext.edit({ PATH: "!/drive/note.txt", DATA: "mounted" });
  await ext.make({ TYPE: "mount", PATH: "!/drive", NAME: "m" });
  t.eq(ext.exists({ PATH: "@/m/note.txt" }), true, "mount resolves source path");
  t.eq(await read({ FIELD: "content", PATH: "@/m/note.txt" }), "mounted", "read through mount");
  await ext.make({ TYPE: "file", PATH: "@/m/new.txt", NAME: "" });
  t.eq(ext.exists({ PATH: "!/drive/new.txt" }), true, "write through mount");
  t.eq(await read({ FIELD: "path", PATH: "@/m/note.txt" }), "@/m/note.txt", "mounted path uses display path");

  await t.throws(() => read({ FIELD: "content", PATH: "!/missing" }), "missing read rejects");
  t.eq(ext.exists({ PATH: "!/missing" }), false, "missing does not exist");
  await t.throws(() => ext.make({ TYPE: "folder", PATH: "!/docs", NAME: "" }), "duplicate path rejected");

  // Locks: full lock hides, authentication restores, unlocking decrypts.
  await ext.make({ TYPE: "folder", PATH: "!/vault", NAME: "" });
  await ext.make({ TYPE: "file", PATH: "!/vault/secret.txt", NAME: "" });
  await ext.edit({ PATH: "!/vault/secret.txt", DATA: "top secret" });
  await ext.lock({ PATH: "!/vault/secret.txt", MODE: "full", PASSWORD: "password123" });
  t.eq(ext.exists({ PATH: "!/vault/secret.txt" }), false, "full lock hides existence");
  await t.throws(() => read({ FIELD: "locked", PATH: "!/vault/secret.txt" }), "locked read throws");
  await t.throws(() => read({ FIELD: "content", PATH: "!/vault/secret.txt" }), "locked content denied");
  t.eq(await ext.authenticate({ PASSWORD: "wrong" }), "", "wrong password fails");
  const auth = await ext.authenticate({ PASSWORD: "password123" });
  t.ok(auth.startsWith("auth_"), "authentication id");
  t.eq(await read({ FIELD: "content", PATH: "!/vault/secret.txt" }), "top secret", "authenticated read");
  t.eq(await read({ FIELD: "locked", PATH: "!/vault/secret.txt" }), "full", "authenticated lock status");
  t.ok((await read({ FIELD: "owner", PATH: "!/vault/secret.txt" })).length > 0, "owner recorded");
  await ext.edit({ PATH: "!/vault/secret.txt", DATA: "new secret" });
  t.eq(await read({ FIELD: "content", PATH: "!/vault/secret.txt" }), "new secret", "authenticated encrypted edit");
  await ext.deauth({ AUTHID: auth });
  await t.throws(() => read({ FIELD: "content", PATH: "!/vault/secret.txt" }), "deauthenticated read denied");
  await ext.lock({ PATH: "!/vault/secret.txt", MODE: "none", PASSWORD: "password123" });
  t.eq(ext.exists({ PATH: "!/vault/secret.txt" }), true, "unlocked file exists");
  t.eq(await read({ FIELD: "content", PATH: "!/vault/secret.txt" }), "new secret", "unlocked content");

  // Lock inheritance on a folder.
  await ext.make({ TYPE: "folder", PATH: "!/vault/nested", NAME: "" });
  await ext.make({ TYPE: "file", PATH: "!/vault/nested/child.txt", NAME: "" });
  await ext.edit({ PATH: "!/vault/nested/child.txt", DATA: "child data" });
  await ext.lock({ PATH: "!/vault/nested", MODE: "full", PASSWORD: "parentpass" });
  t.eq(ext.exists({ PATH: "!/vault/nested/child.txt" }), false, "folder lock hides child");
  const parentAuth = await ext.authenticate({ PASSWORD: "parentpass" });
  t.ok(parentAuth.startsWith("auth_"), "folder lock authenticated");
  t.eq(await read({ FIELD: "content", PATH: "!/vault/nested/child.txt" }), "child data", "child readable after parent auth");
  const nestedChildren = JSON.parse(await read({ FIELD: "children", PATH: "!/vault/nested" }));
  t.deepEq(nestedChildren.map((item) => item.name), ["child.txt"], "locked folder children listed");
  t.eq(nestedChildren[0].locked, "full", "child inherits lock state");
  await ext.deauth({ AUTHID: parentAuth });

  // Remove subtree and verify child index updates.
  await ext.remove({ PATH: "!/docs" });
  t.eq(ext.exists({ PATH: "!/docs" }), false, "removed folder");
  t.eq(ext.exists({ PATH: "!/docs/a.txt" }), false, "removed child");
  const vaultChildren = JSON.parse(await read({ FIELD: "children", PATH: "!/vault" }));
  t.deepEq(vaultChildren.map((item) => item.name), ["secret.txt"], "locked nested folder stays hidden");
  t.eq(ext.exists({ PATH: "!/drive/note.txt" }), true, "other branches remain after remove");
  await t.throws(() => ext.remove({ PATH: "!" }), "cannot remove root");

  // Export and import rebuilds the child index.
  ext.setStorageMode({ MODE: "opfs" });
  const exported = ext.exportDriveVFS();
  const parsed = JSON.parse(exported);
  t.eq(parsed.format, "drivevfs", "export format");
  t.eq(parsed.storage, "opfs", "export storage mode");
  t.ok(Array.isArray(parsed.nodes) && parsed.nodes.length > 0, "export nodes");
  await ext.remove({ PATH: "!/drive" });
  t.eq(ext.exists({ PATH: "!/drive" }), false, "drive removed before import");
  ext.importDriveVFS({ DATA: exported });
  t.eq(ext.exists({ PATH: "!/drive/note.txt" }), true, "import restored file");
  t.eq(await read({ FIELD: "content", PATH: "!/drive/note.txt" }), "mounted", "import restored content");
  t.deepEq(
    JSON.parse(await read({ FIELD: "children", PATH: "!/drive" })).map((item) => item.name),
    ["new.txt", "note.txt"],
    "import rebuilt children index",
  );
  await t.throws(() => ext.importDriveVFS({ DATA: "not json" }), "bad import rejected");
  env.close();
});
