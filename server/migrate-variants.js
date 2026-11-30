// server/migrate-variants.js
// Safe, idempotent migration script to upgrade all MongoDB Atlas products
// to support multi-color product variants while preserving all historical IDs and orders.

import dns from "dns";
try { dns.setDefaultResultOrder("ipv4first"); } catch (e) { }
if (process.platform === "win32") {
  try { dns.setServers(["8.8.8.8", "1.1.1.1", "8.8.4.4", "1.0.0.1"]); } catch (e) { }
}

import { db } from "./mongo-db.js";
import { normalizeProduct } from "./variant-helper.js";

async function runMigration() {
  console.log("=== ENYTM Multi-Color Product Variant Migration ===");
  try {
    const mongoDb = await db.connect();
    const col = mongoDb.collection("products");

    await db.read("products");
    const products = await col.find({}).toArray();
    console.log(`Found ${products.length} products in MongoDB.`);

    let updatedCount = 0;

    for (const raw of products) {
      const originalId = raw.id;
      const normalized = normalizeProduct(raw);

      // Verify if changes are needed
      const hasVariants = Array.isArray(raw.colorVariants) && raw.colorVariants.length > 0;
      const needsUpdate = !hasVariants || typeof raw.stock !== "number" || raw.stock !== normalized.stock;

      if (needsUpdate || !raw.configType) {
        console.log(`Migrating product #${originalId}: "${normalized.name}" (${normalized.colorVariants.length} variant(s), ${normalized.stock} total stock)`);
        
        const filter = { id: originalId };
        const { _id, ...cleanData } = normalized;
        await col.updateOne(filter, { $set: cleanData });
        updatedCount++;
      } else {
        console.log(`Product #${originalId}: "${raw.name}" already has valid colorVariants. Skipping.`);
      }
    }

    delete db.cacheTimestamps["products"];
    console.log(`\nMigration completed successfully! ${updatedCount} product(s) updated.`);
    process.exit(0);
  } catch (err) {
    console.error("Migration failed:", err);
    process.exit(1);
  }
}

runMigration();
