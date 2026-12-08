// server/variant-helper.js
// Shared variant normalization and utility functions for backend

export function generateId(prefix = "var") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
}

export function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const DEFAULT_SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
export const POLO_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "5XL"];

export function isPoloProduct(product) {
  const cat = String(product?.category || "").toLowerCase();
  const name = String(product?.name || "").toLowerCase();
  return cat.includes("polo") || name.includes("polo");
}

/**
 * Normalizes any product (legacy single-color or multi-color)
 * to always have a clean, valid `colorVariants` array and derived stock.
 */
export function normalizeProduct(product) {
  if (!product) return null;
  const p = { ...product };

  const polo = isPoloProduct(p);
  const sizeCatalog = polo ? POLO_SIZES : DEFAULT_SIZES;
  const baseSizes = polo
    ? [...POLO_SIZES]
    : (Array.isArray(p.sizes) && p.sizes.length ? p.sizes : ["S", "M", "L", "XL", "XXL"]);
  p.sizes = baseSizes;
  p.price = Number(p.price || 0);
  p.oldPrice = Number(p.oldPrice || 0);
  p.hsnCode = String(p.hsnCode || "").trim();
  // Strip any legacy static manual badge; only real-time liveBadge is kept
  p.badge = p.liveBadge || null;

  // If product already has valid colorVariants array with at least 1 variant
  if (Array.isArray(p.colorVariants) && p.colorVariants.length > 0) {
    let hasDefault = false;
    let totalStock = 0;

    p.colorVariants = p.colorVariants.map((v, index) => {
      const vId = v.id || generateId("var");
      const vColorName = String(v.colorName || "Standard").trim();
      const vHex = v.colorHex || "#141414";
      const vSlug = v.slug || slugify(vColorName) || `color-${index + 1}`;
      const vSku = v.sku || `ENY-${p.id || "0"}-${vSlug.toUpperCase()}`;

      // Images
      const vImages = Array.isArray(v.images) && v.images.length
        ? v.images.filter(Boolean)
        : (v.image ? [v.image] : (p.images || [p.image]).filter(Boolean));
      const vPrimaryImage = v.primaryImage || v.image || vImages[0] || p.image || "";

      // Size stock
      const sizeStock = {};
      const sizeSkus = {};
      const sizeEnabled = {};
      let variantStock = 0;

      const variantSizes = Array.isArray(v.sizes) && v.sizes.length ? v.sizes : baseSizes;
      const hasExtendedPoloSizes = polo && ["2XL", "3XL", "5XL"].some(
        sz => typeof v.sizeEnabled?.[sz] !== "undefined" || typeof v.sizeStock?.[sz] !== "undefined" || variantSizes.includes(sz)
      );
      const existingHasStock = Object.values(v.sizeStock || {}).some(q => Number(q || 0) > 0) ||
        Object.values(p.sizeStock || {}).some(q => Number(q || 0) > 0) ||
        Number(v.stock || p.stock || 0) > 0;

      sizeCatalog.forEach(s => {
        let isEnabled;
        let qty;
        if (polo && !hasExtendedPoloSizes) {
          isEnabled = true;
          const rawQty = Number(v.sizeStock?.[s] ?? p.sizeStock?.[s] ?? 0);
          const isNewlyAddedPoloSize = ["XS", "2XL", "3XL", "5XL"].includes(s);
          qty = (isNewlyAddedPoloSize && rawQty <= 0 && existingHasStock) ? 5 : Math.max(0, rawQty);
        } else {
          isEnabled = typeof v.sizeEnabled?.[s] !== "undefined"
            ? Boolean(v.sizeEnabled[s])
            : (polo ? true : variantSizes.includes(s));
          qty = isEnabled ? Math.max(0, Number(v.sizeStock?.[s] ?? (p.sizeStock?.[s] ?? 0))) : 0;
        }
        sizeEnabled[s] = isEnabled;
        sizeStock[s] = qty;
        sizeSkus[s] = v.sizeSkus?.[s] || `${vSku}-${s}`;
        if (isEnabled) variantStock += qty;
      });
      const finalSizes = polo ? [...POLO_SIZES] : variantSizes;

      const isDefault = Boolean(v.isDefault);
      if (isDefault) hasDefault = true;

      const normalizedVariant = {
        id: vId,
        productId: p.id,
        colorName: vColorName,
        colorHex: vHex,
        colorFamily: v.colorFamily || vColorName,
        slug: vSlug,
        sku: vSku,
        priceOverride: v.priceOverride ? Number(v.priceOverride) : null,
        mrpOverride: v.mrpOverride ? Number(v.mrpOverride) : null,
        titleOverride: v.titleOverride || null,
        badgeOverride: null,
        liveBadge: v.liveBadge || null,
        liveStats: v.liveStats || null,
        primaryImage: vPrimaryImage,
        image: vPrimaryImage,
        images: vImages.length ? vImages : [vPrimaryImage],
        video: v.video || "",
        sizes: finalSizes,
        sizeStock,
        sizeSkus,
        sizeEnabled,
        stock: variantStock,
        displayOrder: Number(v.displayOrder || index),
        showIndividually: typeof v.showIndividually !== "undefined" ? Boolean(v.showIndividually) : true,
        isActive: typeof v.isActive !== "undefined" ? Boolean(v.isActive) : true,
        isDefault
      };

      if (normalizedVariant.isActive) {
        totalStock += variantStock;
      }

      return normalizedVariant;
    });

    // Ensure exactly one default variant
    if (!hasDefault && p.colorVariants.length > 0) {
      p.colorVariants[0].isDefault = true;
    }

    const defaultVariant = p.colorVariants.find(v => v.isDefault) || p.colorVariants[0];
    p.defaultVariantId = defaultVariant?.id;
    p.stock = totalStock;
    p.image = defaultVariant?.primaryImage || p.image;
    p.images = defaultVariant?.images || p.images;
    p.configType = p.configType || (p.colorVariants.length > 1 ? "multi" : "single");

    return p;
  }

  // Legacy single-color product conversion
  const vId = "var-default-1";
  const colorName = p.color || "Standard";
  const colorHex = p.colorHex || "#141414";
  const slug = slugify(colorName) || "standard";
  const sku = p.sku || `ENY-${p.id || "0"}-STD`;

  const sizeStock = {};
  const sizeSkus = {};
  const sizeEnabled = {};
  let totalStock = 0;

  const hasLegacyExtendedPoloSizes = polo && ["2XL", "3XL", "5XL"].some(
    sz => typeof p.sizeStock?.[sz] !== "undefined" || (Array.isArray(p.sizes) && p.sizes.includes(sz))
  );
  const legacyHasStock = Object.values(p.sizeStock || {}).some(q => Number(q || 0) > 0) || Number(p.stock || 0) > 0;

  sizeCatalog.forEach(s => {
    const isEnabled = polo ? true : baseSizes.includes(s);
    sizeEnabled[s] = isEnabled;
    const rawQty = Number(p.sizeStock?.[s] || 0);
    const isNewlyAddedPoloSize = polo && !hasLegacyExtendedPoloSizes && ["XS", "2XL", "3XL", "5XL"].includes(s);
    const qty = isEnabled ? ((isNewlyAddedPoloSize && rawQty <= 0 && legacyHasStock) ? 5 : Math.max(0, rawQty)) : 0;
    sizeStock[s] = qty;
    sizeSkus[s] = `${sku}-${s}`;
    if (isEnabled) totalStock += qty;
  });

  const legacyImages = Array.isArray(p.images) && p.images.length
    ? p.images.filter(Boolean)
    : (p.image ? [p.image] : []);
  const primaryImage = p.image || legacyImages[0] || "";

  const defaultVariant = {
    id: vId,
    productId: p.id,
    colorName,
    colorHex,
    colorFamily: colorName,
    slug,
    sku,
    priceOverride: null,
    mrpOverride: null,
    titleOverride: null,
    badgeOverride: null,
    primaryImage,
    image: primaryImage,
    images: legacyImages.length ? legacyImages : [primaryImage],
    video: p.video || "",
    sizes: baseSizes,
    sizeStock,
    sizeSkus,
    sizeEnabled,
    stock: totalStock > 0 ? totalStock : Number(p.stock || 0),
    displayOrder: 0,
    showIndividually: true,
    isActive: true,
    isDefault: true
  };

  p.colorVariants = [defaultVariant];
  p.defaultVariantId = vId;
  p.configType = "single";
  p.stock = defaultVariant.stock;

  return p;
}

/**
 * Flattens parent products into individual storefront cards.
 * If a product has 3 active colorVariants with showIndividually=true,
 * it produces 3 separate storefront cards, each with its color swatches.
 */
export function flattenProductsForStorefront(products = []) {
  const cards = [];

  for (const raw of products) {
    if (!raw) continue;
    const p = normalizeProduct(raw);
    if (!p || p.status === "draft" || p.status === "inactive") continue;

    const activeVariants = (p.colorVariants || []).filter(v => v.isActive !== false);
    if (!activeVariants.length) continue;

    const visibleVariants = activeVariants.filter(v => v.showIndividually !== false);
    const variantsToRender = visibleVariants.length ? visibleVariants : [activeVariants.find(v => v.isDefault) || activeVariants[0]];

    // Build the swatch list for the card (all active variants of this parent)
    const swatches = activeVariants.map(v => ({
      id: v.id,
      colorName: v.colorName,
      colorHex: v.colorHex,
      slug: v.slug,
      primaryImage: v.primaryImage,
      liveBadge: v.liveBadge || null,
      liveStats: v.liveStats || null,
      isDefault: Boolean(v.isDefault)
    }));

    for (const v of variantsToRender) {
      const effectivePrice = v.priceOverride ? Number(v.priceOverride) : p.price;
      const effectiveMrp = v.mrpOverride ? Number(v.mrpOverride) : p.oldPrice;
      const title = v.titleOverride || (activeVariants.length > 1 ? `${p.name} — ${v.colorName}` : p.name);
      const effectiveBadge = v.liveBadge || p.liveBadge || null;

      cards.push({
        // Card identifiers
        cardId: `${p.id}-${v.id}`,
        id: p.id, // Parent ID for backward compatibility
        parentId: p.id,
        parentSlug: p.slug || slugify(p.name),
        variantId: v.id,
        variantSlug: v.slug,
        sku: v.sku,

        // Content
        name: title,
        baseName: p.name,
        colorName: v.colorName,
        colorHex: v.colorHex,
        colorFamily: v.colorFamily || v.colorName,
        category: p.category,
        hsnCode: p.hsnCode || "",
        badge: effectiveBadge,
        liveBadge: effectiveBadge,
        parentBadge: p.liveBadge || null,
        liveStats: v.liveStats || p.liveStats || null,
        parentLiveStats: p.liveStats || null,
        description: p.description,

        // Media
        image: v.primaryImage || (v.images && v.images[0]) || p.image,
        image2: (v.images && v.images[1]) || null,
        images: v.images || [v.primaryImage],
        video: v.video || p.video || "",

        // Pricing
        price: effectivePrice,
        oldPrice: effectiveMrp,

        // Inventory
        stock: v.stock,
        sizeStock: v.sizeStock,
        sizes: v.sizes || p.sizes,

        // Variant siblings for interactive swatch preview on card
        swatches,
        totalColorCount: activeVariants.length,
        isMultiColor: activeVariants.length > 1,
        isDefaultVariant: Boolean(v.isDefault),

        createdAt: p.createdAt,
        updatedAt: p.updatedAt
      });
    }
  }

  return cards;
}
