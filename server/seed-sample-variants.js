import dns from "dns";
try { dns.setDefaultResultOrder("ipv4first"); } catch (e) { }
if (process.platform === "win32") {
  try { dns.setServers(["8.8.8.8", "1.1.1.1", "8.8.4.4", "1.0.0.1"]); } catch (e) { }
}

import { db } from "./mongo-db.js";

async function updateSample() {
  const mongo = await db.connect();
  const col = mongo.collection("products");
  const p1 = (await col.findOne({ id: 2 })) || (await col.findOne({}));
  if (!p1) {
    console.log("No product found to seed.");
    return;
  }
  const pId = p1.id;

  const colorVariants = [
    {
      id: "var-sm-ow",
      productId: pId,
      colorName: "Off White",
      colorHex: "#F2E9DA",
      colorFamily: "White",
      slug: "off-white",
      sku: "ENY-SM-OW-01",
      priceOverride: null,
      mrpOverride: null,
      primaryImage: "/customize/tee-front-offwhite.jpg",
      image: "/customize/tee-front-offwhite.jpg",
      images: [
        "/customize/tee-front-offwhite.jpg",
        "/customize/tee-back.jpg",
        "/customize/tee-left.jpg",
        "/customize/tee-right.jpg"
      ],
      video: "",
      sizes: ["S", "M", "L", "XL", "XXL"],
      sizeStock: { XS: 0, S: 8, M: 15, L: 15, XL: 8, XXL: 4 },
      sizeSkus: { S: "ENY-SM-OW-S", M: "ENY-SM-OW-M", L: "ENY-SM-OW-L", XL: "ENY-SM-OW-XL", XXL: "ENY-SM-OW-XXL" },
      sizeEnabled: { XS: false, S: true, M: true, L: true, XL: true, XXL: true },
      stock: 50,
      displayOrder: 0,
      showIndividually: true,
      isActive: true,
      isDefault: true
    },
    {
      id: "var-sm-oc",
      productId: pId,
      colorName: "Dark Olive Charcoal",
      colorHex: "#14170D",
      colorFamily: "Olive",
      slug: "dark-olive-charcoal",
      sku: "ENY-SM-OC-02",
      priceOverride: null,
      mrpOverride: null,
      primaryImage: "/customize/tee-front-charcoal-olive.jpg",
      image: "/customize/tee-front-charcoal-olive.jpg",
      images: [
        "/customize/tee-front-charcoal-olive.jpg",
        "/customize/tee-back-charcoal-olive.jpg",
        "/customize/tee-left-charcoal-olive.jpg",
        "/customize/tee-right-charcoal-olive.jpg"
      ],
      video: "",
      sizes: ["S", "M", "L", "XL", "XXL"],
      sizeStock: { XS: 0, S: 10, M: 20, L: 20, XL: 10, XXL: 5 },
      sizeSkus: { S: "ENY-SM-OC-S", M: "ENY-SM-OC-M", L: "ENY-SM-OC-L", XL: "ENY-SM-OC-XL", XXL: "ENY-SM-OC-XXL" },
      sizeEnabled: { XS: false, S: true, M: true, L: true, XL: true, XXL: true },
      stock: 65,
      displayOrder: 1,
      showIndividually: true,
      isActive: true,
      isDefault: false
    },
    {
      id: "var-sm-cb",
      productId: pId,
      colorName: "Dark Carob Brown",
      colorHex: "#1F1511",
      colorFamily: "Brown",
      slug: "dark-carob-brown",
      sku: "ENY-SM-CB-03",
      priceOverride: null,
      mrpOverride: null,
      primaryImage: "/customize/tee-front-carob-brown.jpg",
      image: "/customize/tee-front-carob-brown.jpg",
      images: [
        "/customize/tee-front-carob-brown.jpg",
        "/customize/tee-back-carob-brown.jpg",
        "/customize/tee-left-carob-brown.jpg",
        "/customize/tee-right-carob-brown.jpg"
      ],
      video: "",
      sizes: ["S", "M", "L", "XL", "XXL"],
      sizeStock: { XS: 0, S: 5, M: 12, L: 15, XL: 8, XXL: 0 },
      sizeSkus: { S: "ENY-SM-CB-S", M: "ENY-SM-CB-M", L: "ENY-SM-CB-L", XL: "ENY-SM-CB-XL", XXL: "ENY-SM-CB-XXL" },
      sizeEnabled: { XS: false, S: true, M: true, L: true, XL: true, XXL: true },
      stock: 40,
      displayOrder: 2,
      showIndividually: true,
      isActive: true,
      isDefault: false
    },
    {
      id: "var-sm-jb",
      productId: pId,
      colorName: "Jet Black",
      colorHex: "#101010",
      colorFamily: "Black",
      slug: "jet-black",
      sku: "ENY-SM-JB-04",
      priceOverride: null,
      mrpOverride: null,
      primaryImage: "/customize/tee-front-black.jpg",
      image: "/customize/tee-front-black.jpg",
      images: [
        "/customize/tee-front-black.jpg",
        "/customize/tee-back.jpg"
      ],
      video: "",
      sizes: ["S", "M", "L", "XL", "XXL"],
      sizeStock: { XS: 0, S: 6, M: 10, L: 10, XL: 4, XXL: 2 },
      sizeSkus: { S: "ENY-SM-JB-S", M: "ENY-SM-JB-M", L: "ENY-SM-JB-L", XL: "ENY-SM-JB-XL", XXL: "ENY-SM-JB-XXL" },
      sizeEnabled: { XS: false, S: true, M: true, L: true, XL: true, XXL: true },
      stock: 32,
      displayOrder: 3,
      showIndividually: true,
      isActive: true,
      isDefault: false
    }
  ];

  const totalStock = colorVariants.reduce((sum, v) => sum + (v.stock || 0), 0);

  await col.updateOne(
    { id: pId },
    {
      $set: {
        configType: "multi-color",
        defaultVariantId: "var-sm-ow",
        colorVariants: colorVariants,
        stock: totalStock,
        color: "Off White",
        updatedAt: new Date().toISOString()
      }
    }
  );

  console.log(`Updated Product #${pId} (${p1.name}) with 4 color variants. Total Stock: ${totalStock}`);
  process.exit(0);
}

updateSample().catch(err => {
  console.error("Update sample failed:", err);
  process.exit(1);
});
