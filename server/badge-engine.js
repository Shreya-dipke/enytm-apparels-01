// server/badge-engine.js
// Real-time purchase & customer data badge computation engine.
// All legacy/static manual badges are ignored; every badge is derived strictly
// from live orders, customer counts, reviews, wishlists, active carts, stock, and launch recency.

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function isComingSoonProduct(product) {
  if (!product) return false;
  const cat = String(product.category || "").trim().toLowerCase();
  return Boolean(
    product.comingSoon ||
    cat === "hoodies" ||
    cat === "sweatshirts" ||
    cat === "lowers"
  );
}

function getOrderPaidAmountSafe(o) {
  if (!o) return 0;
  const explicit = Number(o.advancePaid || 0) + Number(o.balancePaid || 0);
  if (explicit > 0) return explicit;
  return String(o.paymentStatus || "").toLowerCase() === "paid" ? Number(o.total || 0) : 0;
}

export function isPlacedActiveOrder(order) {
  if (!order) return false;
  const status = String(order.status || "").trim().toLowerCase();
  const payStatus = String(order.paymentStatus || "").trim().toLowerCase();
  if (status === "cancelled" || status === "failed" || payStatus === "failed") return false;
  return getOrderPaidAmountSafe(order) > 0 || status !== "payment_pending";
}

function createEmptyBucket() {
  return {
    unitsSold: 0,
    orders: new Set(),
    customers: new Set(),
    recentUnits7d: 0,
    recentOrders7d: new Set(),
    lastPurchasedAt: 0
  };
}

function addOrderItemToBucket(bucket, order, qty, orderTs, customerKey, isRecent7d) {
  bucket.unitsSold += qty;
  if (order.id) bucket.orders.add(String(order.id));
  if (customerKey) bucket.customers.add(customerKey);
  if (isRecent7d) {
    bucket.recentUnits7d += qty;
    if (order.id) bucket.recentOrders7d.add(String(order.id));
  }
  if (orderTs > bucket.lastPurchasedAt) {
    bucket.lastPurchasedAt = orderTs;
  }
}

function resolveBadgeLabel({
  unitsSold,
  uniqueCustomers,
  recentUnits7d,
  activeCartCount,
  wishlistCount,
  reviewCount,
  avgRating,
  verifiedReviewCount,
  stock,
  isComingSoon,
  createdAt,
  bestSellerThreshold,
  now
}) {
  if (isComingSoon || stock <= 0) return null;

  if (unitsSold >= 2 && unitsSold >= bestSellerThreshold) {
    return "BEST SELLER";
  }
  if (recentUnits7d >= 1 || activeCartCount >= 2) {
    return "TRENDING";
  }
  if ((reviewCount >= 2 && avgRating >= 4.5) || (verifiedReviewCount >= 1 && avgRating === 5)) {
    return "TOP RATED";
  }
  if (
    uniqueCustomers >= 2 ||
    wishlistCount >= 2 ||
    (unitsSold >= 1 && wishlistCount >= 1) ||
    (unitsSold >= 1 && avgRating >= 4)
  ) {
    return "MOST LOVED";
  }
  if (unitsSold >= 1) {
    return "CUSTOMER PICK";
  }
  if (stock > 0 && stock <= 5 && (wishlistCount >= 1 || activeCartCount >= 1 || stock <= 3)) {
    return "LOW STOCK";
  }
  const createdTs = Number(createdAt || 0);
  if (createdTs > 0 && (now - createdTs) <= FOURTEEN_DAYS_MS) {
    return "NEW DROP";
  }
  return null;
}

function computeDemandScore({
  unitsSold,
  uniqueCustomers,
  recentUnits7d,
  activeCartCount,
  wishlistCount,
  reviewCount,
  avgRating
}) {
  return (
    unitsSold * 12 +
    uniqueCustomers * 8 +
    recentUnits7d * 6 +
    activeCartCount * 4 +
    wishlistCount * 3 +
    reviewCount * 3 +
    (avgRating || 0) * 2
  );
}

/**
 * Enriches normalized products and their colorVariants with real-time purchase & customer badges
 * and live metrics. Strips any legacy/static manual `badge` / `badgeOverride`.
 */
export function enrichProductsWithRealTimeBadges({
  products = [],
  orders = [],
  reviews = [],
  wishlists = [],
  carts = [],
  now = Date.now()
}) {
  if (!Array.isArray(products) || products.length === 0) return [];

  // Build variant lookup per productId so orders/carts match variants accurately
  const productVariantLookup = new Map();
  for (const p of products) {
    if (!p) continue;
    const pid = String(p.id);
    const byId = new Map();
    const bySlug = new Map();
    const byColor = new Map();
    const variants = Array.isArray(p.colorVariants) ? p.colorVariants : [];
    for (const v of variants) {
      if (!v) continue;
      if (v.id) byId.set(String(v.id), String(v.id));
      if (v.slug) bySlug.set(String(v.slug).toLowerCase().trim(), String(v.id));
      if (v.colorName) byColor.set(String(v.colorName).toLowerCase().trim(), String(v.id));
    }
    productVariantLookup.set(pid, {
      byId,
      bySlug,
      byColor,
      singleVariantId: variants.length === 1 && variants[0]?.id ? String(variants[0].id) : null
    });
  }

  // 1. Aggregate confirmed/active purchase orders
  const prodPurchases = new Map(); // pid -> bucket
  const varPurchases = new Map();  // `${pid}::${vid}` -> bucket

  for (const order of orders || []) {
    if (!isPlacedActiveOrder(order)) continue;
    const orderTs = Number(order.createdAt || order.updatedAt || 0);
    const isRecent7d = orderTs > 0 && (now - orderTs) <= SEVEN_DAYS_MS;
    const customerKey = String(
      order.userId ||
      order.customer?.email ||
      order.customer?.phone ||
      order.id ||
      ""
    ).trim().toLowerCase();

    for (const item of order.items || []) {
      if (!item) continue;
      const pid = String(item.productId ?? item.id ?? "").trim();
      if (!pid) continue;
      const qty = Math.max(1, Number(item.qty || 1));

      if (!prodPurchases.has(pid)) prodPurchases.set(pid, createEmptyBucket());
      addOrderItemToBucket(prodPurchases.get(pid), order, qty, orderTs, customerKey, isRecent7d);

      const lookup = productVariantLookup.get(pid);
      if (lookup) {
        let matchedVid = null;
        if (item.variantId && lookup.byId.has(String(item.variantId))) {
          matchedVid = lookup.byId.get(String(item.variantId));
        } else if (item.variantSlug && lookup.bySlug.has(String(item.variantSlug).toLowerCase().trim())) {
          matchedVid = lookup.bySlug.get(String(item.variantSlug).toLowerCase().trim());
        } else if (item.colorName && lookup.byColor.has(String(item.colorName).toLowerCase().trim())) {
          matchedVid = lookup.byColor.get(String(item.colorName).toLowerCase().trim());
        } else if (lookup.singleVariantId) {
          matchedVid = lookup.singleVariantId;
        }

        if (matchedVid) {
          const vKey = `${pid}::${matchedVid}`;
          if (!varPurchases.has(vKey)) varPurchases.set(vKey, createEmptyBucket());
          addOrderItemToBucket(varPurchases.get(vKey), order, qty, orderTs, customerKey, isRecent7d);
        }
      }
    }
  }

  // 2. Aggregate real customer reviews
  const prodReviews = new Map(); // pid -> { count, sum, verified }
  const autoVerifyCutoff = now - 24 * 60 * 60 * 1000;
  for (const rev of reviews || []) {
    if (!rev || rev.productId === undefined || rev.productId === null) continue;
    const pid = String(rev.productId);
    const entry = prodReviews.get(pid) || { count: 0, sum: 0, verified: 0 };
    const star = Math.min(5, Math.max(1, Math.round(Number(rev.rating) || 5)));
    entry.count += 1;
    entry.sum += star;
    const revTs = new Date(rev.createdAt || 0).getTime();
    if (rev.isVerified || (Number.isFinite(revTs) && revTs > 0 && revTs <= autoVerifyCutoff)) {
      entry.verified += 1;
    }
    prodReviews.set(pid, entry);
  }

  // 3. Aggregate real customer wishlists
  const prodWishlists = new Map(); // pid -> Set<userId>
  for (const w of wishlists || []) {
    if (!w || !Array.isArray(w.items)) continue;
    const uid = String(w.userId || w.id || "");
    if (!uid) continue;
    for (const rawItem of w.items) {
      const pid = typeof rawItem === "object" && rawItem !== null
        ? String(rawItem.id ?? rawItem.productId ?? "")
        : String(rawItem ?? "");
      if (!pid) continue;
      if (!prodWishlists.has(pid)) prodWishlists.set(pid, new Set());
      prodWishlists.get(pid).add(uid);
    }
  }

  // 4. Aggregate active customer carts
  const prodCarts = new Map(); // pid -> Set<userId>
  const varCarts = new Map();  // `${pid}::${vid}` -> Set<userId>
  for (const c of carts || []) {
    if (!c || !Array.isArray(c.items) || c.items.length === 0) continue;
    const updatedTs = Number(c.updatedAt || 0);
    if (updatedTs > 0 && (now - updatedTs) > THIRTY_DAYS_MS) continue;
    const uid = String(c.userId || c.id || "");
    if (!uid) continue;
    for (const item of c.items) {
      if (!item) continue;
      const pid = String(item.productId ?? item.id ?? "").trim();
      if (!pid) continue;
      if (!prodCarts.has(pid)) prodCarts.set(pid, new Set());
      prodCarts.get(pid).add(uid);

      const lookup = productVariantLookup.get(pid);
      if (lookup) {
        let matchedVid = null;
        if (item.variantId && lookup.byId.has(String(item.variantId))) {
          matchedVid = lookup.byId.get(String(item.variantId));
        } else if (item.variantSlug && lookup.bySlug.has(String(item.variantSlug).toLowerCase().trim())) {
          matchedVid = lookup.bySlug.get(String(item.variantSlug).toLowerCase().trim());
        } else if (item.colorName && lookup.byColor.has(String(item.colorName).toLowerCase().trim())) {
          matchedVid = lookup.byColor.get(String(item.colorName).toLowerCase().trim());
        } else if (lookup.singleVariantId) {
          matchedVid = lookup.singleVariantId;
        }
        if (matchedVid) {
          const vKey = `${pid}::${matchedVid}`;
          if (!varCarts.has(vKey)) varCarts.set(vKey, new Set());
          varCarts.get(vKey).add(uid);
        }
      }
    }
  }

  // 5. Compute dynamic Best Seller thresholds across active non-coming-soon items
  const activeProductUnits = [];
  const activeVariantUnits = [];

  for (const p of products) {
    if (!p || p.status === "draft" || p.status === "inactive" || isComingSoonProduct(p)) continue;
    const pid = String(p.id);
    const pBucket = prodPurchases.get(pid);
    if (pBucket && pBucket.unitsSold >= 2) {
      activeProductUnits.push(pBucket.unitsSold);
    }
    for (const v of p.colorVariants || []) {
      if (!v || v.isActive === false) continue;
      const vBucket = varPurchases.get(`${pid}::${v.id}`);
      if (vBucket && vBucket.unitsSold >= 2) {
        activeVariantUnits.push(vBucket.unitsSold);
      }
    }
  }

  activeProductUnits.sort((a, b) => b - a);
  activeVariantUnits.sort((a, b) => b - a);

  const productBestSellerThreshold = activeProductUnits.length
    ? Math.max(2, Math.ceil(activeProductUnits[0] * 0.6))
    : Infinity;
  const variantBestSellerThreshold = activeVariantUnits.length
    ? Math.max(2, Math.ceil(activeVariantUnits[0] * 0.6))
    : Infinity;

  // 6. Enrich every product and every colorVariant with real-time badge & liveStats
  return products.map((rawProduct) => {
    if (!rawProduct) return rawProduct;
    const pid = String(rawProduct.id);
    const comingSoon = isComingSoonProduct(rawProduct);
    const pBucket = prodPurchases.get(pid);
    const revStats = prodReviews.get(pid);
    const wishlistCount = prodWishlists.get(pid)?.size || 0;
    const activeCartCount = prodCarts.get(pid)?.size || 0;

    const pUnitsSold = pBucket?.unitsSold || 0;
    const pOrdersCount = pBucket?.orders.size || 0;
    const pUniqueCustomers = pBucket?.customers.size || 0;
    const pRecentUnits7d = pBucket?.recentUnits7d || 0;
    const pLastPurchasedAt = pBucket?.lastPurchasedAt || 0;
    const reviewCount = revStats?.count || 0;
    const avgRating = reviewCount > 0 ? Number((revStats.sum / reviewCount).toFixed(1)) : 0;
    const verifiedReviewCount = revStats?.verified || 0;

    const pLiveStats = {
      unitsSold: pUnitsSold,
      ordersCount: pOrdersCount,
      uniqueCustomers: pUniqueCustomers,
      recentUnits7d: pRecentUnits7d,
      wishlistCount,
      activeCartCount,
      reviewCount,
      avgRating,
      verifiedReviewCount,
      lastPurchasedAt: pLastPurchasedAt,
      demandScore: computeDemandScore({
        unitsSold: pUnitsSold,
        uniqueCustomers: pUniqueCustomers,
        recentUnits7d: pRecentUnits7d,
        activeCartCount,
        wishlistCount,
        reviewCount,
        avgRating
      })
    };

    const productStock = Math.max(0, Number(rawProduct.stock ?? 0));
    const productBadge = resolveBadgeLabel({
      ...pLiveStats,
      stock: productStock,
      isComingSoon: comingSoon,
      createdAt: rawProduct.createdAt,
      bestSellerThreshold: productBestSellerThreshold,
      now
    });

    const totalVariantUnitsAcrossProduct = (rawProduct.colorVariants || []).reduce((sum, v) => {
      if (!v) return sum;
      return sum + (varPurchases.get(`${pid}::${v.id}`)?.unitsSold || 0);
    }, 0);
    const useLegacyProductFallback = pUnitsSold > 0 && totalVariantUnitsAcrossProduct === 0;

    const enrichedVariants = Array.isArray(rawProduct.colorVariants)
      ? rawProduct.colorVariants.map((v) => {
          if (!v) return v;
          const vKey = `${pid}::${v.id}`;
          const vBucket = varPurchases.get(vKey);
          const vCartCount = varCarts.get(vKey)?.size || 0;
          const vUnitsSold = vBucket?.unitsSold || 0;
          const vOrdersCount = vBucket?.orders.size || 0;
          const vUniqueCustomers = vBucket?.customers.size || 0;
          const vRecentUnits7d = vBucket?.recentUnits7d || 0;
          const vLastPurchasedAt = vBucket?.lastPurchasedAt || 0;
          const vStock = Math.max(0, Number(v.stock ?? 0));

          const vLiveStats = {
            unitsSold: vUnitsSold,
            ordersCount: vOrdersCount,
            uniqueCustomers: vUniqueCustomers,
            recentUnits7d: vRecentUnits7d,
            wishlistCount,
            activeCartCount: vCartCount,
            reviewCount,
            avgRating,
            verifiedReviewCount,
            lastPurchasedAt: vLastPurchasedAt,
            demandScore: computeDemandScore({
              unitsSold: vUnitsSold,
              uniqueCustomers: vUniqueCustomers,
              recentUnits7d: vRecentUnits7d,
              activeCartCount: vCartCount,
              wishlistCount,
              reviewCount,
              avgRating
            })
          };

          const variantBadge = resolveBadgeLabel({
            ...vLiveStats,
            stock: vStock,
            isComingSoon: comingSoon,
            createdAt: rawProduct.createdAt,
            bestSellerThreshold: variantBestSellerThreshold,
            now
          });

          const cleanVariant = { ...v };
          delete cleanVariant.badgeOverride;
          return {
            ...cleanVariant,
            badgeOverride: null,
            liveBadge: variantBadge || (useLegacyProductFallback && vStock > 0 ? productBadge : null),
            liveStats: vLiveStats
          };
        })
      : [];

    const cleanProduct = { ...rawProduct };
    return {
      ...cleanProduct,
      badge: productBadge,
      liveBadge: productBadge,
      liveStats: pLiveStats,
      colorVariants: enrichedVariants
    };
  });
}
