// Turns the ceiling descriptions into numbers once, so a phone downloads only the picture half of CLIP.
// Needs the 65 MB text half, so it runs here and not in the browser:
// npm i --no-save @huggingface/transformers && node scripts/words.mjs
import { writeFileSync } from "node:fs";
import { AutoTokenizer, CLIPTextModelWithProjection } from "@huggingface/transformers";

const MODEL = "Xenova/clip-vit-base-patch16";
const wood = ["wooden joists", "a wooden ceiling with beams", "exposed wooden joists under a floor or roof", "wooden rafters in an attic"];
const other = ["a concrete ceiling", "a metal ceiling with steel beams", "a white plaster ceiling", "a brick vault ceiling", "a stone vault",
  "the outside of a building", "a person", "a room with furniture", "a drawing", "a landscape"];
const all = [...wood, ...other];
const tokens = (await AutoTokenizer.from_pretrained(MODEL))(all.map((t) => `a photo of ${t}`), { padding: true, truncation: true });
const { text_embeds } = await (await CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: "q8" }))(tokens);
const vectors = text_embeds.normalize().tolist().map((v) => v.map((x) => Number(x.toFixed(4))));
writeFileSync("src/world/words.json", JSON.stringify({ wood: wood.length, names: all, vectors }));
console.log(`${all.length} descriptions written`);
