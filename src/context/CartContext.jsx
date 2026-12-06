import React, { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from "react";
import { api } from "../api";
import { flyToCart } from "../utils/flyToCart";
export const CartContext = createContext();

function getActiveUserId() {
  try {
    const u = JSON.parse(localStorage.getItem("enytm-user") || "null");
    return u?.id || u?._id || "anon";
  } catch {
    return "anon";
  }
}

function getDeletedCartKeys() {
  try {
    const raw = localStorage.getItem("enytm-deleted-cart-keys");
    const arr = JSON.parse(raw || "[]");
    return Array.isArray(arr) ? new Set(arr) : new Set();
  } catch {
    return new Set();
  }
}

function markCartKeyDeleted(key) {
  if (!key) return;
  try {
    const set = getDeletedCartKeys();
    set.add(String(key));
    localStorage.setItem("enytm-deleted-cart-keys", JSON.stringify(Array.from(set)));
  } catch {}
}

function unmarkCartKeyDeleted(key) {
  if (!key) return;
  try {
    const set = getDeletedCartKeys();
    set.delete(String(key));
    localStorage.setItem("enytm-deleted-cart-keys", JSON.stringify(Array.from(set)));
  } catch {}
}

export function CartProvider({children}) {
  const initialLoadDone = useRef(false);
  const lastSyncedCartJson = useRef(null);
  const lastSyncedWishlistJson = useRef(null);
  const skipCartSyncJson = useRef(null);
  const skipWishlistSyncJson = useRef(null);

  const syncCartToServer = useCallback((items) => {
    const token = localStorage.getItem("enytm-token");
    if (!token) return;
    const serialized = JSON.stringify(items);
    if (serialized === lastSyncedCartJson.current) return;
    lastSyncedCartJson.current = serialized;
    api("/cart/sync", { method: "POST", body: JSON.stringify({ items }) })
      .then(() => {
        window.dispatchEvent(new Event("enytm:catalog_refresh"));
      })
      .catch(() => {
        if (lastSyncedCartJson.current === serialized) lastSyncedCartJson.current = null;
      });
  }, []);

  const syncWishlistToServer = useCallback((items) => {
    const token = localStorage.getItem("enytm-token");
    if (!token) return;
    const serialized = JSON.stringify(items);
    if (serialized === lastSyncedWishlistJson.current) return;
    lastSyncedWishlistJson.current = serialized;
    api("/wishlist/sync", { method: "POST", body: JSON.stringify({ items }) })
      .then(() => {
        window.dispatchEvent(new Event("enytm:catalog_refresh"));
      })
      .catch(() => {
        if (lastSyncedWishlistJson.current === serialized) lastSyncedWishlistJson.current = null;
      });
  }, []);

  const [cart, setCart] = useState(() => {
    try {
      const uid = getActiveUserId();
      const rawUserCart = uid && uid !== "anon" ? localStorage.getItem(`enytm-cart-${uid}`) : null;
      const rawGlobalCart = localStorage.getItem("enytm-cart");
      const raw = rawUserCart !== null ? rawUserCart : rawGlobalCart;
      const v = JSON.parse(raw || "[]");
      const deletedKeys = getDeletedCartKeys();
      return Array.isArray(v)
        ? v.filter(i => i?.key && !deletedKeys.has(i.key)).map(i => ({ ...i, selected: i.selected !== false }))
        : [];
    } catch {
      return [];
    }
  });

  const [wishlist, setWishlist] = useState(() => {
    try {
      const uid = getActiveUserId();
      const rawUserWish = uid && uid !== "anon" ? localStorage.getItem(`enytm-wishlist-${uid}`) : null;
      const rawGlobalWish = localStorage.getItem("enytm-wishlist");
      const raw = rawUserWish !== null ? rawUserWish : rawGlobalWish;
      const v = JSON.parse(raw || "[]");
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  });

  const clearCart = useCallback(() => {
    const uid = getActiveUserId();
    setCart(items => {
      if (Array.isArray(items)) {
        items.forEach(i => { if (i?.key) markCartKeyDeleted(i.key); });
      }
      return [];
    });
    localStorage.setItem("enytm-cart", "[]");
    if (uid && uid !== "anon") localStorage.setItem(`enytm-cart-${uid}`, "[]");
  }, []);

  const clearWishlist = useCallback(() => {
    const uid = getActiveUserId();
    setWishlist([]);
    localStorage.removeItem("enytm-wishlist");
    if (uid && uid !== "anon") localStorage.removeItem(`enytm-wishlist-${uid}`);
  }, []);

  const logoutUser = useCallback(() => {
    localStorage.removeItem("enytm-token");
    localStorage.removeItem("enytm-user");
    localStorage.setItem("enytm-cart", "[]");
    localStorage.removeItem("enytm-wishlist");
    localStorage.removeItem("enytm-deleted-cart-keys");
    lastSyncedCartJson.current = null;
    lastSyncedWishlistJson.current = null;
    skipCartSyncJson.current = null;
    skipWishlistSyncJson.current = null;
    setCart([]);
    setWishlist([]);
    initialLoadDone.current = false;
    window.dispatchEvent(new Event("enytm:auth_change"));
  }, []);

  const loadUserData = useCallback(async () => {
    const uid = getActiveUserId();
    const deletedKeys = getDeletedCartKeys();
    const token = localStorage.getItem("enytm-token");

    // 1. Immediately read whatever is in local storage so cart is never empty on reload
    let localItems = [];
    try {
      const rawUserCart = uid && uid !== "anon" ? localStorage.getItem(`enytm-cart-${uid}`) : null;
      const rawGlobalCart = localStorage.getItem("enytm-cart");
      const raw = rawUserCart !== null ? rawUserCart : rawGlobalCart;
      const parsed = JSON.parse(raw || "[]");
      if (Array.isArray(parsed)) {
        localItems = parsed
          .filter(i => i?.key && !deletedKeys.has(i.key))
          .map(i => ({ ...i, selected: i.selected !== false }));
        if (token) skipCartSyncJson.current = JSON.stringify(localItems);
        setCart(localItems);
      }
      const rawUserWish = uid && uid !== "anon" ? localStorage.getItem(`enytm-wishlist-${uid}`) : null;
      const rawGlobalWish = localStorage.getItem("enytm-wishlist");
      const parsedWish = JSON.parse(rawUserWish !== null ? rawUserWish : (rawGlobalWish || "[]"));
      if (Array.isArray(parsedWish)) {
        if (token) skipWishlistSyncJson.current = JSON.stringify(parsedWish);
        setWishlist(parsedWish);
      }
    } catch {}

    if (!token) {
      lastSyncedCartJson.current = null;
      lastSyncedWishlistJson.current = null;
      initialLoadDone.current = true;
      return;
    }

    // 2. Fetch fresh cart & wishlist from backend API for logged-in user
    try {
      const [cRes, wRes] = await Promise.allSettled([api("/cart"), api("/wishlist")]);
      if (cRes.status === "fulfilled" && Array.isArray(cRes.value?.items)) {
        // Discard any items that were deleted on this client
        const serverItems = cRes.value.items
          .filter(i => i?.key && !deletedKeys.has(i.key))
          .map(i => ({ ...i, selected: i.selected !== false }));

        lastSyncedCartJson.current = JSON.stringify(serverItems);

        const itemMap = new Map();
        for (const item of serverItems) {
          if (item?.key) itemMap.set(item.key, item);
        }
        for (const item of localItems) {
          if (item?.key && !deletedKeys.has(item.key)) itemMap.set(item.key, item);
        }
        const merged = Array.from(itemMap.values());
        setCart(merged);
        localStorage.setItem(`enytm-cart-${uid}`, JSON.stringify(merged));
        localStorage.setItem("enytm-cart", JSON.stringify(merged));
        // Keep backend in sync if local items added anything missing from server
        if (JSON.stringify(merged) !== lastSyncedCartJson.current) {
          syncCartToServer(merged);
        }
      }
      if (wRes.status === "fulfilled" && Array.isArray(wRes.value?.items)) {
        const serverWish = wRes.value.items.map(x => (typeof x === "object" && x ? (x.id ?? x._id) : x)).filter(Boolean);
        lastSyncedWishlistJson.current = JSON.stringify(serverWish);
        setWishlist(serverWish);
        localStorage.setItem(`enytm-wishlist-${uid}`, JSON.stringify(serverWish));
        localStorage.setItem("enytm-wishlist", JSON.stringify(serverWish));
      }
    } catch {} finally {
      initialLoadDone.current = true;
    }
  }, [syncCartToServer]);

  useEffect(() => {
    loadUserData();
    const onAuthChange = () => {
      loadUserData();
    };
    window.addEventListener("enytm:auth_change", onAuthChange);
    window.addEventListener("storage", onAuthChange);
    return () => {
      window.removeEventListener("enytm:auth_change", onAuthChange);
      window.removeEventListener("storage", onAuthChange);
    };
  }, [loadUserData]);

  useEffect(() => {
    if (!initialLoadDone.current) return;
    const uid = getActiveUserId();
    const serialized = JSON.stringify(cart);
    localStorage.setItem("enytm-cart", serialized);
    if (uid && uid !== "anon") {
      localStorage.setItem(`enytm-cart-${uid}`, serialized);
    }
    if (serialized === skipCartSyncJson.current) {
      skipCartSyncJson.current = null;
      return;
    }
    syncCartToServer(cart);
  }, [cart, syncCartToServer]);

  useEffect(() => {
    if (!initialLoadDone.current) return;
    const uid = getActiveUserId();
    const serialized = JSON.stringify(wishlist);
    localStorage.setItem("enytm-wishlist", serialized);
    if (uid && uid !== "anon") {
      localStorage.setItem(`enytm-wishlist-${uid}`, serialized);
    }
    if (serialized === skipWishlistSyncJson.current) {
      skipWishlistSyncJson.current = null;
      return;
    }
    syncWishlistToServer(wishlist);
  }, [wishlist, syncWishlistToServer]);

  const addToCart = (product, size = "M", options = {}) => {
    const prodId = product?.id ?? product?._id;
    const variantId = options.variantId || product?.selectedVariantId || product?.variantId || "default";
    const key = `${prodId}-${variantId}-${size}`;
    unmarkCartKeyDeleted(key);

    const itemPrice = typeof options.price !== "undefined"
      ? Number(options.price)
      : (product?.priceOverride ? Number(product.priceOverride) : Number(product?.price || 0));
    const itemImage = options.image || product?.primaryImage || product?.image;
    const colorName = options.colorName || product?.colorName || null;
    const colorHex = options.colorHex || product?.colorHex || null;
    const variantSku = options.variantSku || product?.sku || null;

    // Trigger Luxury Fly-To-Cart Animation
    if (options.triggerFly !== false) {
      flyToCart({
        imageUrl: itemImage,
        startElement: options.startElement,
        event: options.event
      });
    }

    setCart(items => {
      const list = Array.isArray(items) ? items : [];
      const old = list.find(i => i.key === key);
      const updated = old
        ? list.map(i => i.key === key ? { ...i, qty: i.qty + 1, selected: true } : i)
        : [...list, {
            ...product,
            id: prodId,
            variantId,
            variantSku,
            colorName,
            colorHex,
            price: itemPrice,
            image: itemImage,
            size,
            qty: 1,
            key,
            selected: true
          }];

      // Immediately write to local storage so page reload never loses the newly added item
      try {
        const uid = getActiveUserId();
        localStorage.setItem("enytm-cart", JSON.stringify(updated));
        if (uid && uid !== "anon") {
          localStorage.setItem(`enytm-cart-${uid}`, JSON.stringify(updated));
        }
      } catch (e) {}

      return updated;
    });
  };

  const updateQty = (key, qty) => {
    if (qty < 1) {
      removeFromCart(key);
      return;
    }
    setCart(items => {
      const list = Array.isArray(items) ? items : [];
      const updated = list.map(i => i.key === key ? { ...i, qty } : i);
      try {
        const uid = getActiveUserId();
        localStorage.setItem("enytm-cart", JSON.stringify(updated));
        if (uid && uid !== "anon") localStorage.setItem(`enytm-cart-${uid}`, JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
  };

  const updateSize = (key, newSize) => setCart(items => {
    const list = Array.isArray(items) ? items : [];
    const target = list.find(i => i.key === key);
    if (!target || !newSize || target.size === newSize) return list;
    const variantId = target.variantId || "default";
    const newKey = `${target.id}-${variantId}-${newSize}`;
    unmarkCartKeyDeleted(newKey);
    const existing = list.find(i => i.key === newKey);
    let updated;
    if (existing) {
      updated = list.filter(i => i.key !== key).map(i => i.key === newKey ? { ...i, qty: i.qty + target.qty } : i);
    } else {
      updated = list.map(i => i.key === key ? { ...i, size: newSize, key: newKey } : i);
    }
    markCartKeyDeleted(key);
    try {
      const uid = getActiveUserId();
      localStorage.setItem("enytm-cart", JSON.stringify(updated));
      if (uid && uid !== "anon") localStorage.setItem(`enytm-cart-${uid}`, JSON.stringify(updated));
    } catch (e) {}
    return updated;
  });

  const toggleSelectItem = (key) => setCart(items => {
    const list = Array.isArray(items) ? items : [];
    const updated = list.map(i => i.key === key ? { ...i, selected: i.selected === false ? true : false } : i);
    try {
      const uid = getActiveUserId();
      localStorage.setItem("enytm-cart", JSON.stringify(updated));
      if (uid && uid !== "anon") localStorage.setItem(`enytm-cart-${uid}`, JSON.stringify(updated));
    } catch (e) {}
    return updated;
  });

  const selectAll = (select = true) => setCart(items => {
    const list = Array.isArray(items) ? items : [];
    const updated = list.map(i => ({ ...i, selected: !!select }));
    try {
      const uid = getActiveUserId();
      localStorage.setItem("enytm-cart", JSON.stringify(updated));
      if (uid && uid !== "anon") localStorage.setItem(`enytm-cart-${uid}`, JSON.stringify(updated));
    } catch (e) {}
    return updated;
  });

  const removeFromCart = key => {
    markCartKeyDeleted(key);
    setCart(items => {
      const list = Array.isArray(items) ? items : [];
      const updated = list.filter(i => i.key !== key);
      try {
        const uid = getActiveUserId();
        localStorage.setItem("enytm-cart", JSON.stringify(updated));
        if (uid && uid !== "anon") localStorage.setItem(`enytm-cart-${uid}`, JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
    const token = localStorage.getItem("enytm-token");
    if (token) {
      api(`/cart/${encodeURIComponent(key)}`, { method: "DELETE" }).catch(() => {});
    }
  };
  const addToWishlist = (id) => setWishlist(w => {
    const list = Array.isArray(w) ? w : [];
    const targetId = typeof id === "object" && id ? (id.id ?? id._id) : id;
    if (!targetId) return list;
    const exists = list.some(x => String(x) === String(targetId));
    if (exists) return list;
    const updated = [...list, targetId];
    try {
      const uid = getActiveUserId();
      localStorage.setItem("enytm-wishlist", JSON.stringify(updated));
      if (uid && uid !== "anon") localStorage.setItem(`enytm-wishlist-${uid}`, JSON.stringify(updated));
    } catch {}
    return updated;
  });

  const removeFromWishlist = (id) => {
    const targetId = typeof id === "object" && id ? (id.id ?? id._id) : id;
    if (!targetId) return;
    setWishlist(w => {
      const list = Array.isArray(w) ? w : [];
      const updated = list.filter(x => String(x) !== String(targetId));
      try {
        const uid = getActiveUserId();
        localStorage.setItem("enytm-wishlist", JSON.stringify(updated));
        if (uid && uid !== "anon") localStorage.setItem(`enytm-wishlist-${uid}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const toggleWishlist = (id) => {
    const targetId = typeof id === "object" && id ? (id.id ?? id._id) : id;
    if (!targetId) return;
    setWishlist(w => {
      const list = Array.isArray(w) ? w : [];
      const exists = list.some(x => String(x) === String(targetId));
      const updated = exists
        ? list.filter(x => String(x) !== String(targetId))
        : [...list, targetId];
      try {
        const uid = getActiveUserId();
        localStorage.setItem("enytm-wishlist", JSON.stringify(updated));
        if (uid && uid !== "anon") localStorage.setItem(`enytm-wishlist-${uid}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };
  const safeCart = Array.isArray(cart) ? cart : [];
  const safeWishlist = Array.isArray(wishlist) ? wishlist : [];
  const selectedItems = useMemo(() => safeCart.filter(i => i.selected !== false), [safeCart]);
  const cartCount=safeCart.reduce((s,i)=>s+(Number(i.qty)||0),0);
  const selectedCount=selectedItems.reduce((s,i)=>s+(Number(i.qty)||0),0);
  const subtotal=safeCart.reduce((s,i)=>s+((Number(i.price)||0)*(Number(i.qty)||0)),0);
  const selectedSubtotal=selectedItems.reduce((s,i)=>s+((Number(i.price)||0)*(Number(i.qty)||0)),0);
  const shipping=0;
  return (
    <CartContext.Provider value={{
      cart: safeCart,
      wishlist: safeWishlist,
      selectedItems,
      addToCart,
      updateQty,
      updateSize,
      toggleSelectItem,
      selectAll,
      removeFromCart,
      addToWishlist,
      removeFromWishlist,
      toggleWishlist,
      clearCart,
      clearWishlist,
      logoutUser,
      cartCount,
      selectedCount,
      subtotal,
      selectedSubtotal,
      shipping,
      total: subtotal + shipping
    }}>
      {children}
    </CartContext.Provider>
  );
}

// Re-export hook for backwards compatibility while keeping CartProvider as main component export
export { useCart } from "./useCart";
