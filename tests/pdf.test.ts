// PDF do ingresso. Rodar: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { imagesToPdf } from "../src/lib/pdf";

test("o PDF tem uma página por imagem e o índice aponta para cada objeto", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const file = imagesToPdf([{ jpeg, width: 1080, height: 1920 }, { jpeg, width: 1080, height: 1920 }], 360, 640);
  const text = Buffer.from(file).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.endsWith("%%EOF\n"));
  assert.match(text, /\/Count 2 /);
  assert.equal(text.match(/\/Subtype \/Image/g)?.length, 2);

  const table = Number(text.match(/startxref\n(\d+)/)![1]);
  assert.equal(text.slice(table, table + 4), "xref");
  const offsets = [...text.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
  assert.equal(offsets.length, 8);
  offsets.forEach((offset, index) => assert.ok(text.startsWith(`${index + 1} 0 obj`, offset), `objeto ${index + 1}`));
});
