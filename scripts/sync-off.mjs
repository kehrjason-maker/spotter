import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const bytes = readFileSync("public/catalog/off-de.jsonl.gz");
const snapshot = createHash("sha256").update(bytes).digest("hex");
const lines = gunzipSync(bytes).toString().trim().split("\n");
if (lines.length < 100000) throw Error("OFF export too small");
console.log("OFF DE", snapshot, lines.length);
if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_GIT_COMMIT_REF === "main") {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const count = async () => {
    const { count, error } = await db.from("foods").select("id", { head: true, count: "exact" }).eq("off_snapshot", snapshot).is("owner_id", null);
    if (error) throw Error(error.message);
    return count;
  };
  if ((await count()) !== lines.length) {
    for (let i = 0; i < lines.length; i += 2000) {
      const batch = lines.slice(i, i + 2000).map((line) => JSON.parse(line));
      for (let attempt = 0; ; attempt++) {
        const { error } = await db.rpc("import_off_de", { batch, snapshot });
        if (!error) break;
        if (attempt >= 2) throw Error(error.message);
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      if (i % 20000 === 0) console.log("OFF synced", i + batch.length);
    }
    const total = await count();
    console.log("OFF DE Supabase", total);
    if (total < 100000) throw Error("Insufficient OFF rows");
  }
}
