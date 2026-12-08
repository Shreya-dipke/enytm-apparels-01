import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType, useParams } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import {
  ArrowRight,
  Search,
  ShoppingBag,
  Heart,
  Menu,
  X,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Instagram,
  Minus,
  Plus,
  Trash2,
  Star,
  Truck,
  ShieldCheck,
  RotateCcw,
  Gift,
  User,
  Package,
  Share2,
  LogOut,
  LockKeyhole,
  CheckCircle,
  Eye,
  EyeOff,
  Play,
  VolumeX,
  Pencil,
  MapPin,
  CalendarDays,
  Tag,
  Sparkles,
  ZoomIn,
  HelpCircle,
  FileText,
  AlertCircle,
  Info,
  ExternalLink,
  ShieldAlert,
  Check,
  SlidersHorizontal,
  ShoppingCart,
  Camera,
  LayoutGrid,
  List,
  Headphones,
  Mail,
  Phone,
  Banknote,
  Layers,
  CreditCard,
  Shirt,
  ArrowUpRight,
  Cloud,
  UploadCloud,
  Zap,
  Gem,
  Maximize2,
  Palette,
  Type,
  Target,
  RotateCw,
  Droplet,
  Sliders,
  Ruler,
  Undo2,
  Redo2,
  Clock,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Download,
  Move,
  Image as ImageIcon
} from "lucide-react";
import { useCart } from "./context/useCart";
import { api } from "./api";
import "./index.css";
import "./customize-studio.css";
import "./checkout-enhancements.css";
import { getDynamicGarmentImage } from "./utils/garmentColorEngine";
import AdminColorVariants from "./components/AdminColorVariants";
import AdminTaxInvoiceModal from "./components/AdminTaxInvoiceModal";
import AdminCustomPaymentLinkModal from "./components/AdminCustomPaymentLinkModal";
import CustomPayPage from "./components/CustomPayPage";
import { normalizeProduct, flattenProductsForStorefront, createEmptyVariant, slugify, DEFAULT_SIZES, POLO_SIZES, isPoloProduct } from "./utils/variantHelpers";

const PRODUCTS_CACHE_KEY = "enytm_products_cache_v2";
try { localStorage.removeItem("enytm_products_cache"); } catch (e) { }

let globalProductsCache = (() => {
  try {
    const saved = localStorage.getItem(PRODUCTS_CACHE_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch (e) {
    return null;
  }
})();

function useProducts() {
  const [p, setP] = useState(globalProductsCache || []);
  const [loading, setLoading] = useState(!globalProductsCache);

  useEffect(() => {
    let active = true;

    const loadProducts = (fresh = false) => {
      api(fresh ? "/products?fresh=1" : "/products")
        .then(data => {
          const rawList = Array.isArray(data)
            ? data
            : (data && Array.isArray(data.products) ? data.products : []);
          const seen = new Set();
          const list = [];
          for (const item of rawList) {
            const id = item?.id !== undefined && item?.id !== null ? String(item.id) : (item?._id ? String(item._id) : null);
            if (item && id && !seen.has(id)) {
              seen.add(id);
              list.push({ ...item, id: item.id ?? id });
            }
          }
          globalProductsCache = list;
          try {
            localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(list));
          } catch (e) { }
          if (active) {
            setP(list);
            setLoading(false);
          }
        })
        .catch(() => {
          if (active) setLoading(false);
        });
    };

    loadProducts(false);

    const onRefresh = () => loadProducts(true);
    const onFocus = () => {
      if (document.visibilityState === "visible") loadProducts(false);
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") loadProducts(false);
    }, 30000);

    window.addEventListener("enytm:catalog_refresh", onRefresh);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("enytm:catalog_refresh", onRefresh);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  const result = Array.isArray(p) ? [...p] : [];
  result.loading = loading;
  return result;
}

export function normalizeImageUrl(url) {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();

  // Google Drive file link formats:
  // - https://drive.google.com/file/d/<FILE_ID>/view...
  // - https://drive.google.com/open?id=<FILE_ID>
  // - https://drive.google.com/uc?id=<FILE_ID>...
  // - https://drive.google.com/uc?export=view&id=<FILE_ID>
  const gDriveMatch = trimmed.match(/drive\.(?:google|usercontent\.google)\.com\/(?:file\/d\/([a-zA-Z0-9_-]+)|open\?id=([a-zA-Z0-9_-]+)|(?:uc|download)\?(?:.*&)?id=([a-zA-Z0-9_-]+))/i);
  if (gDriveMatch) {
    const fileId = gDriveMatch[1] || gDriveMatch[2] || gDriveMatch[3];
    if (fileId) {
      return `https://lh3.googleusercontent.com/d/${fileId}`;
    }
  }

  // Dropbox share link to direct raw link
  if (trimmed.includes("dropbox.com") && trimmed.includes("dl=0")) {
    return trimmed.replace("dl=0", "raw=1");
  }

  return trimmed;
}

let razorpayLoaderPromise = null;
function ensureRazorpayLoaded() {
  if (typeof window !== "undefined" && window.Razorpay) return Promise.resolve(true);
  if (razorpayLoaderPromise) return razorpayLoaderPromise;
  razorpayLoaderPromise = new Promise((resolve, reject) => {
    if (typeof document === "undefined") return reject(new Error("Razorpay unavailable"));
    const existing = document.querySelector('script[src*="checkout.razorpay.com"]');
    const done = () => {
      if (window.Razorpay) return resolve(true);
      razorpayLoaderPromise = null;
      reject(new Error("Razorpay Checkout could not load. Check your internet connection."));
    };
    if (existing) {
      let settled = false;
      const onDone = () => {
        if (settled) return;
        settled = true;
        if (window.Razorpay) return resolve(true);
        razorpayLoaderPromise = null;
        reject(new Error("Razorpay Checkout could not load. Check your internet connection."));
      };
      const onErr = () => {
        if (settled) return;
        settled = true;
        razorpayLoaderPromise = null;
        reject(new Error("Razorpay Checkout could not load. Check your internet connection."));
      };
      existing.addEventListener("load", onDone, { once: true });
      existing.addEventListener("error", onErr, { once: true });
      setTimeout(() => {
        if (settled) return;
        if (window.Razorpay) return onDone();
        onErr();
      }, 6000);
      return;
    }
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = done;
    s.onerror = () => {
      razorpayLoaderPromise = null;
      reject(new Error("Razorpay Checkout could not load. Check your internet connection."));
    };
    document.head.appendChild(s);
  });
  return razorpayLoaderPromise;
}

export function getItemProductHref(item) {
  if (!item) return "/shop";
  const rawId = item.parentId || item.productId || item.id;
  const isCustomItem = Boolean(item.isCustom || item.custom || String(rawId || "").startsWith("custom-"));
  if (isCustomItem) {
    return item.customId ? `/customize?design=${encodeURIComponent(item.customId)}` : "/customize";
  }
  if (!rawId) return "/shop";
  const colorParam = item.variantSlug || (item.variantId && item.variantId !== "default" ? item.variantId : "");
  return `/product/${rawId}${colorParam ? `?color=${encodeURIComponent(colorParam)}` : ""}`;
}

export function BrandLogo({ className = "", alt = "ENYTM™", style = {} }) {
  return (
    <span className={`brand-mark ${className}`.trim()} style={style} aria-label="ENYTM">
      <img
        src="/enytm-brand-logo.png"
        alt={alt}
        className="brand-logo-img"
        loading="eager"
        decoding="sync"
      />
    </span>
  );
}

const TICKER_ITEMS = [
  { text: "BUY 2, GET 10% OFF", highlight: true },
  { text: "BUY 3, GET 15% OFF", highlight: true },
  { text: "ONLINE PAYMENT: EXTRA 5% OFF", highlight: false },
  { text: "FREE SHIPPING ACROSS INDIA", highlight: false },
  { text: "ONLINE PAYMENT: EXTRA 5% OFF · CASH ON DELIVERY AVAILABLE", highlight: false }
];
const TICKER_GROUP_ITEMS = Array.from({ length: 6 }, () => TICKER_ITEMS).flat();

function Navbar({ onSearch }) {
  const { cartCount, wishlist } = useCart();
  const location = useLocation();
  const [token, setToken] = useState(() => localStorage.getItem("enytm-token"));
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setToken(localStorage.getItem("enytm-token"));
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleAuth = () => setToken(localStorage.getItem("enytm-token"));
    window.addEventListener("enytm:auth_change", handleAuth);
    window.addEventListener("storage", handleAuth);
    return () => {
      window.removeEventListener("enytm:auth_change", handleAuth);
      window.removeEventListener("storage", handleAuth);
    };
  }, []);

  const safeWishlist = Array.isArray(wishlist) ? wishlist : [];

  return <>
    <header className="nav">
      <div className="nav-top-row">
        <button
          type="button"
          className="icon-btn mobile-menu"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>

        <Link className="logo" to="/" aria-label="ENYTM" onClick={() => setOpen(false)}>
          <BrandLogo />
        </Link>

        <nav className={`nav-links ${open ? "mobile-open" : ""}`}>
          <Link
            to="/shop"
            className={location.pathname === "/shop" && (!location.search || location.search === "?category=All") ? "active-nav-tab" : ""}
            onClick={() => setOpen(false)}
          >
            SHOP
          </Link>
          <Link
            to="/customize"
            className={["/customize", "/customise"].includes(location.pathname) ? "active-nav-tab nav-link-customize-active" : ""}
            onClick={() => setOpen(false)}
          >
            CUSTOMIZE
          </Link>
          <Link
            to="/shop?category=Oversized"
            className={location.pathname === "/shop" && location.search.toLowerCase().includes("oversized") ? "active-nav-tab" : ""}
            onClick={() => setOpen(false)}
          >
            OVERSIZED
          </Link>
          <Link
            to="/shop?category=Polos"
            className={location.pathname === "/shop" && location.search.toLowerCase().includes("polos") ? "active-nav-tab" : ""}
            onClick={() => setOpen(false)}
          >
            POLOS
          </Link>
          <Link
            to={token ? "/account" : "/login"}
            className={["/account", "/orders"].includes(location.pathname) ? "active-nav-tab" : ""}
            onClick={() => setOpen(false)}
          >
            ORDERS
          </Link>
          <Link
            to="/about"
            className={location.pathname === "/about" ? "active-nav-tab" : ""}
            onClick={() => setOpen(false)}
          >
            ABOUT
          </Link>
        </nav>

        <div className="nav-actions">
          <button type="button" className="icon-btn nav-action-desktop" onClick={onSearch} aria-label="Search"><Search /></button>
          <Link className="icon-btn badge-icon nav-wishlist-btn nav-action-desktop" to="/wishlist" aria-label="Wishlist"><Heart />{safeWishlist.length > 0 && <b>{safeWishlist.length}</b>}</Link>
          <Link className="icon-btn badge-icon nav-action-desktop nav-cart-target" to="/cart" aria-label="Cart"><ShoppingBag />{cartCount > 0 && <b>{cartCount}</b>}</Link>
          <Link className="icon-btn" aria-label="Account" title={token ? "My Account & Orders" : "Login"} to={token ? "/account" : "/login"}><User /></Link>
        </div>
      </div>

      <div className="mobile-subnav">
        <button
          type="button"
          className="mobile-subnav-search"
          onClick={onSearch}
          aria-label="Search products"
        >
          <Search size={15} />
          <span>Search for T-Shirts, Polos, Customize Tees...</span>
          <Camera size={16} className="search-camera-icon" style={{ marginLeft: "auto", opacity: 0.7 }} />
        </button>
        <div className="mobile-subnav-actions">
          <Link
            to="/wishlist"
            className="mobile-subnav-btn badge-icon"
            aria-label="Wishlist"
            title="Wishlist"
          >
            <Heart size={18} />
            {safeWishlist.length > 0 && <b>{safeWishlist.length}</b>}
          </Link>
          <Link
            to="/cart"
            className="mobile-subnav-btn badge-icon nav-cart-target"
            aria-label="Shopping Cart"
            title="Cart"
          >
            <ShoppingBag size={18} />
            {cartCount > 0 && <b>{cartCount}</b>}
          </Link>
        </div>
      </div>
    </header>
    <div className="announcement" role="region" aria-label="Store Announcements">
      <div className="announcement-ticker-track">
        <div className="ticker-group">
          {TICKER_GROUP_ITEMS.map((item, idx) => (
            <span key={`g1-${idx}`}>{item.highlight ? (<strong className="ticker-highlight">{item.text}</strong>) : (item.text)}<b className="ticker-star" aria-hidden="true">✳</b></span>
          ))}
        </div>
        <div className="ticker-group" aria-hidden="true">
          {TICKER_GROUP_ITEMS.map((item, idx) => (
            <span key={`g2-${idx}`}>{item.highlight ? (<strong className="ticker-highlight">{item.text}</strong>) : (item.text)}<b className="ticker-star" aria-hidden="true">✳</b></span>
          ))}
        </div>
      </div>
    </div>
  </>;
}
function QuickSizeModal({
  isOpen,
  onClose,
  title,
  colorName,
  price,
  oldPrice,
  image,
  sizes,
  sizeStock,
  sizeEnabled,
  onConfirm
}) {
  const [selectedSize, setSelectedSize] = useState(null);
  const [sizePrompt, setSizePrompt] = useState("");
  const effectiveSizes = Array.isArray(sizes) && sizes.length ? sizes : ["S", "M", "L", "XL", "XXL"];

  useEffect(() => {
    if (!isOpen) return;
    setSelectedSize(null);
    setSizePrompt("");
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  const hasDiscount = Number(oldPrice) > Number(price);

  const handleConfirm = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedSize) {
      setSizePrompt("Please select a size first.");
      return;
    }
    onConfirm(selectedSize, e.currentTarget);
  };

  return createPortal(
    <div
      className="quick-size-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Select size for ${title}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        className="quick-size-modal"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <button
          type="button"
          className="quick-size-close"
          onClick={onClose}
          aria-label="Close size selection"
        >
          <X size={18} />
        </button>

        <div className="quick-size-product-row">
          {image && (
            <img
              src={normalizeImageUrl(image) || image}
              alt={title}
              className="quick-size-thumb"
            />
          )}
          <div className="quick-size-meta">
            <span className="quick-size-eyebrow">SELECT YOUR SIZE</span>
            <h3 className="quick-size-title">{title}</h3>
            {colorName && <span className="quick-size-color">Color: {colorName}</span>}
            <div className="quick-size-price-row">
              <strong>₹{Number(price || 0).toLocaleString("en-IN")}</strong>
              {hasDiscount && <del>₹{Number(oldPrice).toLocaleString("en-IN")}</del>}
            </div>
          </div>
        </div>

        <div className="quick-size-options">
          {effectiveSizes.map((s) => {
            const isEnabled = sizeEnabled?.[s] !== false;
            const hasQty = sizeStock && typeof sizeStock[s] !== "undefined";
            const qty = hasQty ? Number(sizeStock[s] || 0) : null;
            const isSoldOut = !isEnabled || (qty !== null && qty <= 0);
            const isActive = selectedSize === s;
            return (
              <button
                key={s}
                type="button"
                disabled={isSoldOut}
                className={`quick-size-pill ${isActive ? "active" : ""} ${isSoldOut ? "sold-out" : ""}`}
                onClick={() => {
                  if (isSoldOut) return;
                  setSelectedSize(s);
                  setSizePrompt("");
                }}
                aria-label={isSoldOut ? `Size ${s} unavailable` : `Select size ${s}`}
              >
                {s}
              </button>
            );
          })}
        </div>

        {sizePrompt && (
          <p className="quick-size-error" role="alert">
            {sizePrompt}
          </p>
        )}

        <button
          type="button"
          className="quick-size-confirm-btn"
          onClick={handleConfirm}
        >
          <ShoppingCart size={15} />
          <span>{selectedSize ? `ADD SIZE ${selectedSize} TO CART` : "ADD TO CART"}</span>
          <ArrowRight size={14} />
        </button>
      </div>
    </div>,
    document.body
  );
}

const normalizeBadgeLabel = b => String(b || "").trim().toUpperCase();
const isBestSellerBadge = b => {
  const s = normalizeBadgeLabel(b).replace(/[^A-Z0-9]/g, "");
  return s === "BESTSELLER" || s === "BESTSELLERS";
};
const formatBadgeDisplay = b => (isBestSellerBadge(b) ? "BEST SELLER" : normalizeBadgeLabel(b));
const getBadgeToneClass = b => {
  const n = normalizeBadgeLabel(b);
  if (!n) return "";
  if (isBestSellerBadge(n)) return "is-bestseller";
  if (n.includes("TRENDING")) return "is-trending";
  if (n.includes("TOP RATED")) return "is-toprated";
  if (n.includes("LOVED") || n.includes("PICK")) return "is-loved";
  if (n.includes("LOW STOCK")) return "is-lowstock";
  if (n.includes("NEW")) return "is-newdrop";
  return "";
};

function ProductCard({ product }) {
  const { addToCart, wishlist, toggleWishlist } = useCart();
  const [added, setAdded] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [showSizeModal, setShowSizeModal] = useState(false);
  const triggerBtnRef = useRef(null);

  // Derive swatches from product or its variants
  const swatches = useMemo(() => {
    if (Array.isArray(product?.swatches) && product.swatches.length) return product.swatches;
    if (Array.isArray(product?.colorVariants) && product.colorVariants.length) {
      return product.colorVariants.filter(v => v.isActive !== false).map(v => ({
        id: v.id,
        colorName: v.colorName,
        colorHex: v.colorHex,
        slug: v.slug,
        primaryImage: v.primaryImage || (v.images && v.images[0]) || "",
        images: v.images || [],
        price: v.priceOverride ? Number(v.priceOverride) : product.price,
        oldPrice: v.mrpOverride ? Number(v.mrpOverride) : product.oldPrice,
        sku: v.sku,
        sizes: v.sizes,
        sizeStock: v.sizeStock,
        sizeEnabled: v.sizeEnabled,
        stock: v.stock,
        liveBadge: v.liveBadge || null,
        liveStats: v.liveStats || null
      }));
    }
    return [];
  }, [product]);

  const [activeSlug, setActiveSlug] = useState(
    product?.variantSlug || (swatches[0]?.slug) || null
  );

  useEffect(() => {
    if (product?.variantSlug) {
      setActiveSlug(product.variantSlug);
    } else if (swatches.length && !activeSlug) {
      setActiveSlug(swatches[0]?.slug);
    }
  }, [product?.variantSlug, swatches]);

  if (!product) return null;

  const currentVariant = swatches.find(s => s.slug === activeSlug) || swatches[0] || null;
  const fullVariant = (Array.isArray(product?.colorVariants) && product.colorVariants.find(
    v => v.id === currentVariant?.id || v.slug === activeSlug
  )) || currentVariant || null;
  const safeWishlist = Array.isArray(wishlist) ? wishlist : [];
  const liked = safeWishlist.includes(product.id);
  const isComingSoon = Boolean(product.comingSoon || product.category === "Hoodies" || product.category === "Sweatshirts" || product.category === "Lowers");

  const currentStock = fullVariant?.stock ?? currentVariant?.stock ?? product.stock ?? 0;
  const stock = Math.max(0, Number(currentStock));
  const outOfStock = !isComingSoon && stock <= 0;

  const currentPrice = currentVariant?.price ? Number(currentVariant.price) : Number(product.price || 0);
  const currentOldPrice = currentVariant?.oldPrice ? Number(currentVariant.oldPrice) : Number(product.oldPrice || 0);
  const hasDiscount = !isComingSoon && currentOldPrice > currentPrice;
  const discountPct = hasDiscount ? Math.round(((currentOldPrice - currentPrice) / currentOldPrice) * 100) : 0;

  const primaryImg = currentVariant?.primaryImage || product.image || "";
  const secondaryImg = (fullVariant?.images && fullVariant.images[1]) || (currentVariant?.images && currentVariant.images[1]) || product.image2 || null;
  const displayImg = (isHovered && secondaryImg) ? secondaryImg : primaryImg;

  const targetProductId = product.parentId || product.id;
  const targetColorSlug = currentVariant?.slug || product.variantSlug || "";
  const pdpLink = `/product/${targetProductId}${targetColorSlug ? `?color=${targetColorSlug}` : ""}`;

  const displayTitle = currentVariant?.colorName && swatches.length > 1
    ? `${product.baseName || product.name.split(" — ")[0]} — ${currentVariant.colorName}`
    : product.name;
  const currentBadge = (fullVariant?.liveBadge || currentVariant?.liveBadge || product.liveBadge || product.badge || "").trim();
  const currentStats = fullVariant?.liveStats || currentVariant?.liveStats || product.liveStats || null;

  const add = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (outOfStock || isComingSoon) return;
    setShowSizeModal(true);
  };

  const confirmAddWithSize = (chosenSize, confirmEl) => {
    setShowSizeModal(false);
    addToCart(product, chosenSize, {
      variantId: fullVariant?.id || currentVariant?.id,
      colorName: fullVariant?.colorName || currentVariant?.colorName,
      colorHex: fullVariant?.colorHex || currentVariant?.colorHex,
      variantSku: fullVariant?.sku || currentVariant?.sku,
      price: currentPrice,
      startElement: triggerBtnRef.current || confirmEl,
      image: normalizeImageUrl(displayImg) || displayImg
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  };

  return (
    <article
      className={`product-card ${isComingSoon ? "product-coming-soon" : ""}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="product-image">
        {isComingSoon ? (
          <span className="product-stock-badge coming-soon">COMING SOON</span>
        ) : currentBadge ? (
          <span className={`product-badge ${getBadgeToneClass(currentBadge)}`}>
            {formatBadgeDisplay(currentBadge)}
          </span>
        ) : null}
        {outOfStock && !isComingSoon && (
          <span className="product-stock-badge out" style={{ top: 44, left: 12 }}>OUT OF STOCK</span>
        )}

        <button
          type="button"
          className={`heart ${liked ? "liked" : ""}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleWishlist(product.id);
          }}
          aria-label="Wishlist"
        >
          <Heart size={16} fill={liked ? "currentColor" : "none"} />
        </button>

        <Link to={pdpLink} className="product-card-img-link">
          <img
            src={normalizeImageUrl(displayImg) || ""}
            alt={displayTitle}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(e) => {
              const img = e.currentTarget;
              if (img.dataset.fallbackApplied === "true") return;
              img.dataset.fallbackApplied = "true";
              const fallbackImages = {
                1: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=1200&q=85",
                3: "https://images.unsplash.com/photo-1598033129183-c4f50c736f10?auto=format&fit=crop&w=1200&q=85",
              };
              img.src =
                fallbackImages[product.id] ||
                "https://images.unsplash.com/photo-1523398002811-999ca8dec234?auto=format&fit=crop&w=900&q=80";
            }}
          />
        </Link>
      </div>

      <div className="product-info">
        {/* COLOR SWATCHES BAR ON CARD */}
        {swatches.length > 1 && (
          <div className="product-card-swatches-row" style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px", flexWrap: "wrap" }}>
            {swatches.slice(0, 5).map(s => {
              const isSelected = s.slug === activeSlug;
              return (
                <button
                  key={s.id || s.slug}
                  type="button"
                  className={`card-color-dot ${isSelected ? "active" : ""}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setActiveSlug(s.slug);
                  }}
                  onMouseEnter={() => setActiveSlug(s.slug)}
                  title={s.colorName}
                  style={{
                    width: isSelected ? "13px" : "11px",
                    height: isSelected ? "13px" : "11px",
                    borderRadius: "50%",
                    backgroundColor: s.colorHex || "#141414",
                    border: isSelected ? "2px solid #c5b398" : "1px solid rgba(255,255,255,0.3)",
                    boxShadow: isSelected ? "0 0 4px rgba(197,179,152,0.6)" : "none",
                    cursor: "pointer",
                    padding: 0,
                    transition: "all 0.15s ease"
                  }}
                />
              );
            })}
            {swatches.length > 5 && (
              <span style={{ fontSize: "9px", color: "#888", fontWeight: "700" }}>
                +{swatches.length - 5}
              </span>
            )}
            <span style={{ fontSize: "9.5px", color: "#aaa", marginLeft: "auto", textTransform: "uppercase", letterSpacing: ".04em" }}>
              {currentVariant?.colorName || ""}
            </span>
          </div>
        )}

        <Link to={pdpLink} className="product-card-title-link">
          <h3>{displayTitle}</h3>
        </Link>

        <div className="product-card-pricing-row">
          <div className="product-card-prices">
            <strong>₹{currentPrice.toLocaleString("en-IN")}</strong>
            {hasDiscount && <del>₹{currentOldPrice.toLocaleString("en-IN")}</del>}
          </div>
          {hasDiscount && (
            <span className="product-discount-pill">
              {discountPct}% OFF
            </span>
          )}
        </div>


        {!isComingSoon && (
          <button
            ref={triggerBtnRef}
            type="button"
            className={`card-add-to-cart-btn ${added ? "added" : ""}`}
            onClick={add}
            disabled={outOfStock}
            aria-label={outOfStock ? "Out of Stock" : added ? "Added to Cart" : `Add ${displayTitle} to Cart`}
          >
            <ShoppingCart size={14} className="btn-cart-icon" />
            <span className="btn-cart-text">
              {outOfStock ? "OUT OF STOCK" : added ? "ADDED TO CART ✓" : "ADD TO CART"}
            </span>
            {!outOfStock && !added && <ArrowRight size={13} className="btn-cart-arrow" />}
          </button>
        )}
      </div>

      <QuickSizeModal
        isOpen={showSizeModal}
        onClose={() => setShowSizeModal(false)}
        title={displayTitle}
        colorName={fullVariant?.colorName || currentVariant?.colorName}
        price={currentPrice}
        oldPrice={currentOldPrice}
        image={displayImg}
        sizes={fullVariant?.sizes || product?.sizes}
        sizeStock={fullVariant?.sizeStock || product?.sizeStock}
        sizeEnabled={fullVariant?.sizeEnabled}
        onConfirm={confirmAddWithSize}
      />
    </article>
  );
}
const PRELAUNCH_STYLES = `
      @keyframes enytmPrelaunchFadeUp{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:translateY(0)}}
      @keyframes enytmPrelaunchZoom{0%{transform:scale(1.02)}100%{transform:scale(1.08)}}
      @keyframes enytmPrelaunchPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.82)}}
      @keyframes enytmPrelaunchBar{0%{transform:scaleX(0)}100%{transform:scaleX(1)}}
      @keyframes enytmSpotSweep{0%{transform:translate(-50%,-50%) rotate(0deg)}100%{transform:translate(-50%,-50%) rotate(360deg)}}
      @keyframes enytmDigitTick{0%{opacity:.45;transform:translateY(-10px) scale(.9);filter:blur(3px)}60%{opacity:1;transform:translateY(2px) scale(1.06);filter:blur(0)}100%{opacity:1;transform:translateY(0) scale(1)}}
      @keyframes enytmRaySpin{0%{opacity:0;transform:scale(.6) rotate(0deg)}35%{opacity:.42}100%{opacity:.22;transform:scale(1.18) rotate(32deg)}}
      @keyframes enytmHaloBloom{0%{opacity:0;transform:scale(.35)}55%{opacity:1;transform:scale(1.18)}100%{opacity:.85;transform:scale(1)}}
      @keyframes enytmShockwaveRing{0%{opacity:.9;transform:scale(.22)}100%{opacity:0;transform:scale(2.3)}}
      @keyframes enytmOrbSpin{0%{opacity:0;transform:rotate(-45deg) scale(.65)}30%{opacity:.8}100%{opacity:.55;transform:rotate(140deg) scale(1.08)}}
      @keyframes enytmOrbSpinRev{0%{opacity:0;transform:rotate(30deg) scale(.72)}30%{opacity:.6}100%{opacity:.4;transform:rotate(-125deg) scale(1.14)}}
      @keyframes enytmEmberFloat{0%{opacity:0;transform:translate3d(0,18px,0) scale(.3)}25%{opacity:.95}100%{opacity:0;transform:translate3d(var(--dx,12px),-135px,0) scale(1.15)}}
      @keyframes enytmLogoUnveil{0%{opacity:0;transform:scale(.72) translateY(10px);filter:blur(12px) brightness(1.8)}55%{opacity:1;filter:blur(0) brightness(1.3)}100%{opacity:1;transform:scale(1) translateY(0);filter:blur(0) brightness(1)}}
      @keyframes enytmGoldBeam{0%{transform:scaleX(0);opacity:0}40%{opacity:1}100%{transform:scaleX(1);opacity:.95}}
      @keyframes enytmSheenPass{0%{background-position:200% 50%}100%{background-position:-100% 50%}}
      @keyframes enytmRevealText{0%{opacity:0;transform:translateY(16px);letter-spacing:.44em}100%{opacity:1;transform:translateY(0);letter-spacing:.34em}}
      @keyframes enytmRevealSub{0%{opacity:0;transform:translateY(12px)}100%{opacity:1;transform:translateY(0)}}
      @keyframes enytmCurtainTop{0%{transform:translateY(0)}100%{transform:translateY(-108%)}}
      @keyframes enytmCurtainBottom{0%{transform:translateY(0)}100%{transform:translateY(108%)}}
      @keyframes enytmCurtainSeam{0%{opacity:1;transform:scaleX(.2)}32%{opacity:1;transform:scaleX(1.1)}100%{opacity:0;transform:scaleX(1.4)}}
      @keyframes enytmCurtainFlash{0%{opacity:.95;transform:scale(.45)}45%{opacity:.8;transform:scale(1.2)}100%{opacity:0;transform:scale(1.9)}}
      @keyframes enytmCurtainVignetteOut{0%{opacity:.45}100%{opacity:0}}
      @keyframes enytmSiteReveal{0%{opacity:.2;transform:scale(1.048);filter:blur(8px) brightness(.5)}100%{opacity:1;transform:scale(1);filter:blur(0) brightness(1)}}
      .countdown-spotlight{position:absolute;top:50%;left:50%;width:140vmax;height:140vmax;background:conic-gradient(from 0deg,transparent 0deg,rgba(230,198,156,.08) 28deg,transparent 65deg,transparent 180deg,rgba(230,198,156,.06) 210deg,transparent 245deg);pointer-events:none;animation:enytmSpotSweep 18s linear infinite}
      .countdown-grid-floor{position:absolute;inset:0;background-image:linear-gradient(rgba(230,198,156,.055) 1px,transparent 1px),linear-gradient(90deg,rgba(230,198,156,.055) 1px,transparent 1px);background-size:56px 56px;-webkit-mask-image:radial-gradient(ellipse at 50% 45%,#000 0%,transparent 72%);mask-image:radial-gradient(ellipse at 50% 45%,#000 0%,transparent 72%);pointer-events:none}
      .countdown-inner.is-fading{opacity:0;transform:scale(.94);filter:blur(8px);transition:opacity .38s ease,transform .38s ease,filter .38s ease;pointer-events:none}
      .countdown-reveal-stage{position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;pointer-events:none;overflow:hidden;background:radial-gradient(circle at 50% 50%,rgba(7,7,6,.72) 0%,rgba(7,7,6,.9) 70%)}
      .countdown-reveal-rays{position:absolute;width:min(760px,130vw);height:min(760px,130vw);border-radius:50%;background:conic-gradient(from 15deg,transparent 0deg,rgba(245,228,200,.24) 16deg,transparent 36deg,transparent 90deg,rgba(230,198,156,.18) 108deg,transparent 128deg,transparent 180deg,rgba(245,228,200,.22) 196deg,transparent 216deg,transparent 270deg,rgba(230,198,156,.16) 288deg,transparent 308deg);filter:blur(14px);animation:enytmRaySpin 2.2s cubic-bezier(.16,1,.3,1) forwards}
      .countdown-reveal-halo{position:absolute;width:min(540px,90vw);height:min(540px,90vw);border-radius:50%;background:radial-gradient(circle,rgba(235,204,160,.36) 0%,rgba(200,163,108,.14) 42%,transparent 72%);filter:blur(10px);animation:enytmHaloBloom 1.9s cubic-bezier(.16,1,.3,1) forwards}
      .countdown-reveal-ring{position:absolute;width:min(360px,74vw);height:min(360px,74vw);border-radius:50%;border:1px solid rgba(230,198,156,.54);box-shadow:0 0 30px rgba(230,198,156,.28);animation:enytmShockwaveRing 1.95s cubic-bezier(.16,1,.3,1) forwards}
      .countdown-reveal-ring.delay{animation-delay:.32s;border-color:rgba(245,228,200,.38)}
      .countdown-reveal-orb{position:absolute;width:min(300px,66vw);height:min(300px,66vw);border-radius:50%;border:1px solid rgba(230,198,156,.34);border-top-color:#fff2da;border-bottom-color:transparent;animation:enytmOrbSpin 2.2s cubic-bezier(.16,1,.3,1) forwards}
      .countdown-reveal-orb.inner{width:min(230px,52vw);height:min(230px,52vw);border:1px dashed rgba(230,198,156,.35);animation:enytmOrbSpinRev 2.2s cubic-bezier(.16,1,.3,1) forwards}
      .countdown-reveal-ember{position:absolute;width:4px;height:4px;border-radius:50%;background:#fff2da;box-shadow:0 0 12px rgba(245,228,200,.95);animation:enytmEmberFloat 2.1s cubic-bezier(.16,1,.3,1) both}
      .countdown-reveal-logo{position:relative;z-index:2;animation:enytmLogoUnveil 1.2s cubic-bezier(.16,1,.3,1) both}
      .countdown-reveal-logo .brand-logo-img{height:clamp(28px,4.5vw,44px)!important;width:auto;filter:drop-shadow(0 0 26px rgba(230,198,156,.55))}
      .countdown-reveal-beam{position:relative;z-index:2;width:min(360px,78vw);height:2px;margin:24px 0 18px;background:linear-gradient(90deg,transparent 0%,#fff2da 50%,transparent 100%);box-shadow:0 0 22px rgba(230,198,156,.9);animation:enytmGoldBeam 1.15s .15s cubic-bezier(.16,1,.3,1) both}
      .countdown-reveal-kicker{position:relative;z-index:2;margin:0;font-size:11.5px;font-weight:800;letter-spacing:.34em;text-transform:uppercase;background:linear-gradient(110deg,#b8925a 0%,#fff4de 45%,#e6c69c 65%,#b8925a 100%);background-size:220% 100%;-webkit-background-clip:text;-webkit-text-fill-color:transparent;animation:enytmRevealText .95s .28s cubic-bezier(.16,1,.3,1) both,enytmSheenPass 1.75s .35s ease-out forwards}
      .countdown-reveal-sub{position:relative;z-index:2;margin:10px 0 0;font-size:13px;letter-spacing:.18em;color:#e0d9ce;text-transform:uppercase;animation:enytmRevealSub .9s .42s cubic-bezier(.16,1,.3,1) both}
      .enytm-unlock-curtain{position:fixed;inset:0;z-index:99999;pointer-events:none;overflow:hidden}
      .enytm-curtain-vignette{position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,rgba(235,204,160,.25) 0%,transparent 65%);animation:enytmCurtainVignetteOut 1.85s ease-out forwards}
      .enytm-curtain-half{position:absolute;left:0;right:0;height:50%;background:radial-gradient(ellipse at 50% 100%,rgba(38,29,18,.55) 0%,#090807 62%,#060605 100%);overflow:hidden}
      .enytm-curtain-half.top{top:0;border-bottom:1.5px solid rgba(240,210,165,.7);box-shadow:0 20px 64px rgba(0,0,0,.88);animation:enytmCurtainTop 1.85s cubic-bezier(.83,0,.17,1) forwards}
      .enytm-curtain-half.bottom{bottom:0;background:radial-gradient(ellipse at 50% 0%,rgba(38,29,18,.55) 0%,#090807 62%,#060605 100%);border-top:1.5px solid rgba(240,210,165,.7);box-shadow:0 -20px 64px rgba(0,0,0,.88);animation:enytmCurtainBottom 1.85s cubic-bezier(.83,0,.17,1) forwards}
      .enytm-curtain-seam{position:absolute;top:50%;left:0;right:0;height:2px;margin-top:-1px;background:linear-gradient(90deg,transparent 0%,#fff4de 50%,transparent 100%);box-shadow:0 0 36px rgba(240,210,165,1);animation:enytmCurtainSeam 1.25s cubic-bezier(.16,1,.3,1) forwards}
      .enytm-curtain-flash{position:absolute;top:50%;left:50%;width:min(460px,94vw);height:140px;margin-left:calc(min(460px,94vw) / -2);margin-top:-70px;background:radial-gradient(ellipse,rgba(245,228,200,.52) 0%,rgba(230,198,156,.14) 45%,transparent 75%);filter:blur(16px);animation:enytmCurtainFlash 1.4s ease-out forwards}
      .enytm-site-unveiling{animation:enytmSiteReveal 1.85s cubic-bezier(.16,1,.3,1) both}
      .enytm-prelaunch-home,.enytm-countdown-page{min-height:100svh;background:#070706;color:#f5f2ed;font-family:"Inter",Arial,Helvetica,sans-serif;position:relative;overflow-x:hidden}
      .enytm-countdown-page{display:flex;flex-direction:column;justify-content:space-between;overflow:hidden}
      .prelaunch-top,.countdown-top{position:fixed;z-index:20;top:0;left:0;right:0;padding:14px clamp(18px,4vw,52px);display:flex;justify-content:space-between;align-items:center;background:rgba(7,7,6,.56);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-bottom:1px solid rgba(230,198,156,.16);box-sizing:border-box}
      .prelaunch-logo{display:inline-flex;align-items:center;user-select:none}
      .prelaunch-logo .brand-logo-img{height:clamp(16px,2.2vw,20px)!important;width:auto;object-fit:contain}
      .prelaunch-status-pill{display:inline-flex;align-items:center;gap:8px;padding:7px 13px;border-radius:999px;background:rgba(230,198,156,.08);border:1px solid rgba(230,198,156,.3);color:#e6c69c;font-size:10px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;white-space:nowrap}
      .prelaunch-pulse-dot{width:6px;height:6px;border-radius:50%;background:#e6c69c;box-shadow:0 0 10px rgba(230,198,156,.85);animation:enytmPrelaunchPulse 1.6s ease-in-out infinite}
      .countdown-bg-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.34;filter:contrast(1.06) brightness(.72);pointer-events:none}
      .countdown-vignette{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 38%,rgba(28,22,15,.48) 0%,rgba(7,7,6,.86) 60%,#070706 100%);pointer-events:none}
      .countdown-main{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;padding:92px 20px 72px;position:relative;z-index:2}
      .countdown-inner{width:min(100%,860px);animation:enytmPrelaunchFadeUp .55s cubic-bezier(.16,1,.3,1) both}
      .countdown-overline{display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;border:1px solid rgba(230,198,156,.28);background:rgba(230,198,156,.06);font-size:10px;letter-spacing:.28em;color:#e6c69c;margin:0 0 22px;font-weight:700;text-transform:uppercase}
      .countdown-title{font-size:clamp(38px,7.5vw,92px);letter-spacing:-.05em;line-height:.92;text-transform:uppercase;margin:0;font-weight:800;color:#ffffff}
      .countdown-title em{font-style:normal;background:linear-gradient(120deg,#f5e4c8 0%,#d2ae7a 55%,#f6ebd9 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
      .countdown-subtitle{color:#cfc9bf;line-height:1.7;margin:18px auto 34px;max-width:480px;font-size:14px}
      .countdown-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(8px,2vw,18px);max-width:720px;margin:0 auto}
      .countdown-unit{position:relative;border-radius:14px;border:1px solid rgba(230,198,156,.28);background:linear-gradient(180deg,rgba(255,255,255,.05) 0%,rgba(14,12,10,.9) 100%);backdrop-filter:blur(14px);padding:clamp(18px,3.2vw,32px) 6px;box-shadow:0 16px 40px rgba(0,0,0,.52),inset 0 1px 0 rgba(255,232,198,.16);overflow:hidden}
      .countdown-unit.is-seconds{border-color:rgba(240,210,165,.58);box-shadow:0 16px 42px rgba(0,0,0,.55),0 0 28px rgba(230,198,156,.16),inset 0 1px 0 rgba(255,240,210,.28)}
      .countdown-unit::before{content:"";position:absolute;top:0;left:22%;right:22%;height:1.5px;background:linear-gradient(90deg,transparent,#f5e4c8,transparent);opacity:.65}
      .countdown-number{font-variant-numeric:tabular-nums;font-size:clamp(30px,6.2vw,68px);font-weight:800;letter-spacing:-.05em;line-height:1;background:linear-gradient(180deg,#ffffff 18%,#f2dfc0 78%,#ba9359 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;animation:enytmDigitTick .38s cubic-bezier(.16,1,.3,1) both}
      .countdown-label{margin-top:10px;color:#d6b88e;font-size:9px;letter-spacing:.22em;text-transform:uppercase;font-weight:700}
      .countdown-progress-track{position:relative;width:min(280px,74%);height:3px;margin:28px auto 0;background:rgba(255,255,255,.1);border-radius:999px;overflow:visible}
      .countdown-progress-fill{position:relative;height:100%;width:100%;border-radius:999px;transform-origin:left center;background:linear-gradient(90deg,#b8925a,#fff2da);box-shadow:0 0 14px rgba(235,204,160,.65);animation:enytmPrelaunchBar 1s linear forwards}
      .countdown-progress-fill::after{content:"";position:absolute;right:-3px;top:50%;width:7px;height:7px;margin-top:-3.5px;border-radius:50%;background:#fff8ea;box-shadow:0 0 12px 3px rgba(245,228,200,.9)}
      .countdown-launch-date{font-size:10px;letter-spacing:.24em;color:#a9a196;margin:14px 0 0;text-transform:uppercase}
      .countdown-footer{position:relative;z-index:2;padding:16px clamp(18px,4vw,52px);display:flex;justify-content:space-between;align-items:center;gap:14px;color:#9b948b;font-size:9.5px;letter-spacing:.2em;border-top:1px solid rgba(255,255,255,.1);background:rgba(7,7,6,.72)}
      .prelaunch-hero{position:relative;min-height:100svh;display:flex;align-items:center;padding:clamp(92px,13vh,130px) clamp(20px,6vw,96px) clamp(76px,11vh,108px);box-sizing:border-box;overflow:hidden}
      .prelaunch-hero-media{position:absolute;inset:0;z-index:0;overflow:hidden}
      .prelaunch-hero-img{width:100%;height:100%;object-fit:cover;object-position:center 22%;animation:enytmPrelaunchZoom 18s ease-out forwards}
      .prelaunch-hero-scrim{position:absolute;inset:0;background:linear-gradient(90deg,rgba(7,7,6,.92) 0%,rgba(7,7,6,.72) 48%,rgba(7,7,6,.32) 100%),linear-gradient(0deg,#070706 0%,rgba(7,7,6,.38) 28%,rgba(7,7,6,.45) 100%)}
      .prelaunch-copy{position:relative;z-index:2;max-width:min(680px,92vw);animation:enytmPrelaunchFadeUp .75s cubic-bezier(.16,1,.3,1) both}
      .prelaunch-kicker{display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(230,198,156,.1);border:1px solid rgba(230,198,156,.34);font-size:10px;letter-spacing:.24em;color:#e6c69c;margin:0 0 22px;font-weight:700;text-transform:uppercase}
      .prelaunch-title{font-size:clamp(40px,min(7.2vw,9.8vh),88px);line-height:.9;letter-spacing:-.055em;font-weight:800;margin:0;text-transform:uppercase;color:#ffffff}
      .prelaunch-title em{font-style:normal;display:block;margin-top:6px;background:linear-gradient(120deg,#f5e4c8 0%,#caa26a 55%,#f6ebd9 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
      .prelaunch-description{max-width:460px;color:#d8d2c8;line-height:1.7;font-size:clamp(13px,1.25vw,15.5px);margin:20px 0 24px}
      .prelaunch-pillars{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:26px}
      .prelaunch-pillar{padding:6px 12px;border-radius:6px;background:rgba(16,15,13,.76);border:1px solid rgba(255,255,255,.14);color:#e4ded4;font-size:10.5px;font-weight:600;letter-spacing:.12em;text-transform:uppercase}
      .prelaunch-explore{display:inline-flex;align-items:center;gap:12px;padding:15px 26px;border-radius:999px;background:linear-gradient(120deg,#f4ead9 0%,#dfc296 52%,#f4ead9 100%);color:#090807;font-size:11px;font-weight:800;letter-spacing:.18em;text-transform:uppercase;box-shadow:0 12px 32px rgba(223,194,150,.22);user-select:none;cursor:default}
      .prelaunch-lock-note{margin:12px 0 0;font-size:11px;color:#9f978c;letter-spacing:.08em}
      .prelaunch-capsules{position:relative;z-index:2;padding:clamp(48px,7vw,84px) clamp(20px,6vw,96px);background:#070706;border-top:1px solid rgba(255,255,255,.08)}
      .prelaunch-capsules-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:28px}
      .prelaunch-capsules-head span{display:block;font-size:10px;letter-spacing:.26em;color:#d6b88e;font-weight:700;margin-bottom:8px}
      .prelaunch-capsules-head h2{margin:0;font-size:clamp(22px,3.2vw,34px);letter-spacing:-.03em;font-weight:800;color:#fff}
      .prelaunch-capsules-head p{margin:0;font-size:13px;color:#9e968b}
      .prelaunch-capsule-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
      .prelaunch-capsule-card{position:relative;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,.1);background:#100f0d;aspect-ratio:4/5;display:flex;flex-direction:column;justify-content:flex-end;user-select:none}
      .prelaunch-capsule-card img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transition:transform .6s cubic-bezier(.16,1,.3,1);filter:brightness(.82)}
      .prelaunch-capsule-card:hover img{transform:scale(1.05)}
      .prelaunch-capsule-overlay{position:relative;z-index:2;padding:22px 20px;background:linear-gradient(180deg,transparent 0%,rgba(7,7,6,.75) 45%,rgba(7,7,6,.96) 100%)}
      .prelaunch-capsule-tag{display:inline-block;padding:4px 9px;border-radius:999px;background:rgba(230,198,156,.14);border:1px solid rgba(230,198,156,.34);color:#e6c69c;font-size:9px;font-weight:700;letter-spacing:.16em;margin-bottom:10px}
      .prelaunch-capsule-overlay h3{margin:0 0 4px;font-size:18px;font-weight:800;letter-spacing:-.02em;color:#fff}
      .prelaunch-capsule-overlay p{margin:0;font-size:12px;color:#bfb8ad;line-height:1.5}
      @media(max-width:860px){
        .prelaunch-capsule-grid{grid-template-columns:1fr;gap:14px}
        .prelaunch-capsule-card{aspect-ratio:16/11}
      }
      @media(max-width:600px){
        .prelaunch-status-pill{font-size:8.5px;padding:6px 10px;letter-spacing:.12em}
        .prelaunch-hero{padding-top:96px;padding-bottom:56px;align-items:flex-end}
        .prelaunch-hero-scrim{background:linear-gradient(0deg,#070706 10%,rgba(7,7,6,.78) 56%,rgba(7,7,6,.36) 100%)}
        .countdown-grid{gap:7px}
        .countdown-unit{border-radius:10px;padding:16px 3px}
        .countdown-label{font-size:7px;letter-spacing:.12em}
        .countdown-footer{font-size:8px;line-height:1.5}
        .countdown-footer span:last-child{text-align:right}
      }
      @media(prefers-reduced-motion:reduce){.prelaunch-hero-img,.countdown-inner,.prelaunch-copy,.prelaunch-pulse-dot,.countdown-progress-fill,.countdown-spotlight,.countdown-number,.countdown-reveal-rays,.countdown-reveal-halo,.countdown-reveal-ring,.countdown-reveal-orb,.countdown-reveal-ember,.countdown-reveal-logo,.countdown-reveal-beam,.countdown-reveal-kicker,.countdown-reveal-sub,.enytm-curtain-half,.enytm-curtain-seam,.enytm-curtain-flash,.enytm-curtain-vignette,.enytm-site-unveiling{animation:none!important}}
`;

function PrelaunchHome() {
  const capsules = [
    {
      num: "01",
      tag: "260 GSM BOXY FIT · COMING SOON",
      title: "OVERSIZED TEES",
      desc: "Structured heavyweight drape with archival prints engineered for everyday rotation.",
      img: "/categories/tshirts.jpg?v=2",
    },
    {
      num: "02",
      tag: "ORGANIC PIQUÉ · XS TO 5XL",
      title: "PREMIUM POLOS",
      desc: "Refined knit collar and tailored comfort across extended sizing.",
      img: "/categories/polos.jpg?v=2",
    },
    {
      num: "03",
      tag: "360° STUDIO · BESPOKE",
      title: "CUSTOMIZE TEES",
      desc: "Upload artwork or build multi-angle custom pieces tailored to your vision.",
      img: "/categories/customize.jpg?v=2",
    },
  ];

  return (
    <main className="enytm-prelaunch-home">
      <style>{PRELAUNCH_STYLES}</style>
      <header className="prelaunch-top">
        <span className="prelaunch-logo" aria-label="ENYTM">
          <BrandLogo />
        </span>
        <span className="prelaunch-status-pill">
          <span className="prelaunch-pulse-dot" aria-hidden="true" />
          DROP 001 · PRE-LAUNCH
        </span>
      </header>

      <section className="prelaunch-hero">
        <div className="prelaunch-hero-media" aria-hidden="true">
          <picture>
            <source media="(max-width: 768px)" srcSet="/enytm-hero-campaign.jpg?v=2" />
            <img src="/enytm-hero-desktop.jpg" alt="" className="prelaunch-hero-img" />
          </picture>
          <div className="prelaunch-hero-scrim" />
        </div>

        <div className="prelaunch-copy">
          <p className="prelaunch-kicker">COLLECTION 001 · PRIVATE PRE-LAUNCH</p>
          <h1 className="prelaunch-title">
            BUILT FOR TODAY.
            <em>BEYOND THE MOMENT.</em>
          </h1>
          <p className="prelaunch-description">
            Heavyweight combed cotton silhouettes and refined piqué polos crafted for quiet confidence. Store doors open soon.
          </p>
          <div className="prelaunch-pillars" aria-label="Collection Highlights">
            <span className="prelaunch-pillar">240–260 GSM COTTON</span>
            <span className="prelaunch-pillar">ORGANIC PIQUÉ POLOS</span>
            <span className="prelaunch-pillar">4-ANGLE CUSTOM STUDIO</span>
          </div>
          <div className="prelaunch-explore" role="status">
            <LockKeyhole size={14} />
            <span>PRE-LAUNCH · OPENING SOON</span>
          </div>
          <p className="prelaunch-lock-note">
            Public store access is temporarily paused ahead of Drop 001.
          </p>
        </div>
      </section>

      <section className="prelaunch-capsules" aria-label="Upcoming Drop Preview">
        <div className="prelaunch-capsules-head">
          <div>
            <span>DROP 001 · PREVIEW</span>
            <h2>WHAT&apos;S ARRIVING</h2>
          </div>
          <p>First look at the debut collection — launching shortly.</p>
        </div>
        <div className="prelaunch-capsule-grid">
          {capsules.map((c) => (
            <div className="prelaunch-capsule-card" key={c.num}>
              <img src={c.img} alt={c.title} loading="lazy" />
              <div className="prelaunch-capsule-overlay">
                <span className="prelaunch-capsule-tag">{c.num} · {c.tag}</span>
                <h3>{c.title}</h3>
                <p>{c.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <footer className="countdown-footer">
        <span>MORE THAN A MOMENT · PUNE, INDIA</span>
        <span>© 2026 ENYTM APPARELS</span>
      </footer>
    </main>
  );
}

const ENYTM_DROP_TARGET_MS = Date.parse("2026-12-06T19:00:00+05:30");
const ENYTM_DROP_START_MS = Date.parse("2026-12-06T00:40:00+05:30");
const ENYTM_COUNTDOWN_UNLOCKED_KEY = "enytm-drop-dec06-7pm-unlocked-v1";

function readStoredCountdownUnlocked() {
  try {
    return (
      Date.now() >= ENYTM_DROP_TARGET_MS &&
      window.localStorage.getItem(ENYTM_COUNTDOWN_UNLOCKED_KEY) === "1"
    );
  } catch {
    return false;
  }
}

function getRemainingCountdownSeconds(targetMs = ENYTM_DROP_TARGET_MS) {
  return Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
}

function LaunchCurtainOverlay() {
  return (
    <div className="enytm-unlock-curtain" aria-hidden="true">
      <style>{PRELAUNCH_STYLES}</style>
      <div className="enytm-curtain-vignette" />
      <div className="enytm-curtain-half top" />
      <div className="enytm-curtain-half bottom" />
      <div className="enytm-curtain-flash" />
      <div className="enytm-curtain-seam" />
    </div>
  );
}

function LaunchCountdown({ onUnlock }) {
  const [secondsLeft, setSecondsLeft] = useState(() => getRemainingCountdownSeconds(ENYTM_DROP_TARGET_MS));
  const [unlockStage, setUnlockStage] = useState(() => (secondsLeft <= 0 ? "emblem" : "counting"));
  const onUnlockRef = useRef(onUnlock);
  onUnlockRef.current = onUnlock;

  useEffect(() => {
    const syncRemaining = () => {
      const next = getRemainingCountdownSeconds(ENYTM_DROP_TARGET_MS);
      setSecondsLeft((prev) => (prev === next ? prev : next));
      return next;
    };
    if (syncRemaining() <= 0) return;
    const timer = window.setInterval(() => {
      if (syncRemaining() <= 0) {
        window.clearInterval(timer);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (secondsLeft > 0) return;
    setUnlockStage("emblem");
    if (typeof onUnlockRef.current !== "function") return;
    const unlockTimer = window.setTimeout(() => {
      onUnlockRef.current?.();
    }, 2200);
    return () => window.clearTimeout(unlockTimer);
  }, [secondsLeft]);

  if (secondsLeft <= 0 && typeof onUnlock !== "function") {
    return <PrelaunchHome />;
  }

  const time = {
    days: Math.floor(secondsLeft / 86400),
    hours: Math.floor((secondsLeft % 86400) / 3600),
    minutes: Math.floor((secondsLeft % 3600) / 60),
    seconds: secondsLeft % 60,
  };
  const units = [["days", "DAYS"], ["hours", "HOURS"], ["minutes", "MINUTES"], ["seconds", "SECONDS"]];
  const isRevealing = unlockStage === "emblem";
  const totalSpanSeconds = Math.max(1, Math.round((ENYTM_DROP_TARGET_MS - ENYTM_DROP_START_MS) / 1000));
  const progressRatio = Math.min(
    1,
    Math.max(0.02, (totalSpanSeconds - secondsLeft) / totalSpanSeconds)
  );

  return (
    <main className="enytm-countdown-page">
      <style>{PRELAUNCH_STYLES}</style>
      <video
        className="countdown-bg-video"
        src="/enytm-luxury-film.mp4"
        poster="/enytm-hero-desktop.jpg"
        autoPlay
        muted
        loop
        playsInline
        aria-hidden="true"
      />
      <div className="countdown-vignette" aria-hidden="true" />
      <div className="countdown-grid-floor" aria-hidden="true" />
      <div className="countdown-spotlight" aria-hidden="true" />
      <header className="countdown-top">
        <span className="prelaunch-logo" aria-label="ENYTM">
          <BrandLogo />
        </span>
        <span className="prelaunch-status-pill">
          <span className="prelaunch-pulse-dot" aria-hidden="true" />
          {isRevealing ? "DOORS OPENING" : "PRIVATE ACCESS"}
        </span>
      </header>
      <section className="countdown-main">
        <div className={`countdown-inner ${isRevealing ? "is-fading" : ""}`}>
          <p className="countdown-overline">ENYTM APPARELS · COLLECTION 001</p>
          <h1 className="countdown-title">
            SOMETHING TIMELESS <em>IS ARRIVING.</em>
          </h1>
          <p className="countdown-subtitle">Entering the Drop 001 experience.</p>
          <div className="countdown-grid" role="timer" aria-label="Countdown until ENYTM prelaunch">
            {units.map(([key, label]) => (
              <div className={`countdown-unit ${key === "seconds" ? "is-seconds" : ""}`} key={key}>
                <div className="countdown-number" key={`${key}-${time[key]}`}>
                  {String(time[key]).padStart(2, "0")}
                </div>
                <div className="countdown-label">{label}</div>
              </div>
            ))}
          </div>
          <div className="countdown-progress-track" aria-hidden="true">
            <div
              className="countdown-progress-fill"
              style={{
                animation: "none",
                transform: `scaleX(${progressRatio})`,
                transition: "transform 0.4s linear",
              }}
            />
          </div>
          <p className="countdown-launch-date">DROPS 06 DEC 2026 · 7:00 PM IST · ENYTM.CO.IN</p>
        </div>
      </section>
      {isRevealing && (
        <div className="countdown-reveal-stage" aria-live="polite">
          <div className="countdown-reveal-rays" aria-hidden="true" />
          <div className="countdown-reveal-halo" aria-hidden="true" />
          <div className="countdown-reveal-ring" aria-hidden="true" />
          <div className="countdown-reveal-ring delay" aria-hidden="true" />
          <div className="countdown-reveal-orb" aria-hidden="true" />
          <div className="countdown-reveal-orb inner" aria-hidden="true" />
          {[
            { left: "40%", top: "54%", dx: "-30px", delay: "0.04s" },
            { left: "47%", top: "52%", dx: "18px", delay: "0.1s" },
            { left: "55%", top: "55%", dx: "32px", delay: "0.07s" },
            { left: "37%", top: "48%", dx: "-38px", delay: "0.16s" },
            { left: "59%", top: "47%", dx: "38px", delay: "0.19s" },
            { left: "45%", top: "44%", dx: "-14px", delay: "0.22s" },
            { left: "52%", top: "45%", dx: "16px", delay: "0.26s" },
            { left: "50%", top: "58%", dx: "-8px", delay: "0.14s" },
            { left: "43%", top: "50%", dx: "-22px", delay: "0.3s" },
            { left: "57%", top: "51%", dx: "24px", delay: "0.33s" },
            { left: "49%", top: "42%", dx: "6px", delay: "0.21s" },
            { left: "51%", top: "56%", dx: "-12px", delay: "0.27s" }
          ].map((pt, idx) => (
            <span
              key={idx}
              className="countdown-reveal-ember"
              style={{ left: pt.left, top: pt.top, "--dx": pt.dx, animationDelay: pt.delay }}
              aria-hidden="true"
            />
          ))}
          <div className="countdown-reveal-logo">
            <BrandLogo />
          </div>
          <div className="countdown-reveal-beam" aria-hidden="true" />
          <p className="countdown-reveal-kicker">DROP 001 · NOW UNLOCKED</p>
          <p className="countdown-reveal-sub">Welcome to ENYTM APPARELS</p>
        </div>
      )}
      <footer className="countdown-footer">
        <span>MORE THAN A MOMENT</span>
        <span>ENYTM.CO.IN · DROP 001</span>
      </footer>
    </main>
  );
}

function storefrontCategoryKey(value) {
  const s = String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!s || s === "all") return "all";
  if (s.includes("oversized") || s.includes("oversize") || s === "tee" || s.includes("t shirt") || s.includes("tshirt")) return "oversized";
  if (s.includes("polo")) return "polos";
  if (s.includes("hoodie") || s.includes("hooded")) return "hoodies";
  if (s.includes("sweatshirt")) return "sweatshirts";
  if (s.includes("baggy") || s.includes("lower") || s.includes("trouser") || s.includes("pant")) return "baggy";
  return s;
}

function Home() {
  const products = useProducts();
  const [activeTab, setActiveTab] = useState("all");
  const [category, setCategory] = useState("All");
  const [selectedColor, setSelectedColor] = useState("all");
  const [selectedSize, setSelectedSize] = useState("all");
  const [sort, setSort] = useState("featured");
  const [showFilmModal, setShowFilmModal] = useState(false);

  useEffect(() => {
    if (!showFilmModal) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setShowFilmModal(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showFilmModal]);

  const collections = [
    { title: "T-Shirts", link: "/shop?category=Oversized", img: "/categories/tshirts.jpg?v=2" },
    { title: "Polos", link: "/shop?category=Polos", img: "/categories/polos.jpg?v=2" },
    { title: "Customize Tees", link: "/customize", img: "/categories/customize.jpg?v=2" }
  ];

  const flattenedCatalog = useMemo(() => flattenProductsForStorefront(products), [products]);

  const availableColors = useMemo(() => {
    const map = new Map();
    flattenedCatalog.forEach(c => {
      if (c.colorName && !map.has(c.colorName.toLowerCase())) {
        map.set(c.colorName.toLowerCase(), { name: c.colorName, hex: c.colorHex });
      }
    });
    return Array.from(map.values());
  }, [flattenedCatalog]);

  const hasActiveFilters = activeTab !== "all" || category !== "All" || selectedColor !== "all" || selectedSize !== "all" || sort !== "featured";

  const filteredProducts = useMemo(() => {
    let list = [...flattenedCatalog];
    const nowMs = Date.now();
    const newDropWindowMs = 14 * 24 * 60 * 60 * 1000;
    if (activeTab === "new") {
      list = list.filter(p =>
        normalizeBadgeLabel(p.badge) === "NEW DROP" ||
        normalizeBadgeLabel(p.badge) === "NEW" ||
        (Number(p.createdAt || 0) > 0 && (nowMs - Number(p.createdAt)) <= newDropWindowMs)
      );
    } else if (activeTab === "bestsellers") {
      list = list
        .filter(p => isBestSellerBadge(p.badge) || Number(p.liveStats?.unitsSold || 0) > 0)
        .sort((x, y) => Number(y.liveStats?.unitsSold || 0) - Number(x.liveStats?.unitsSold || 0));
    } else if (activeTab === "heavyweight") {
      list = list.filter(p => (p.fabric && p.fabric.includes("French Terry")) || p.category === "Lowers" || p.category === "Hoodies");
    }

    if (storefrontCategoryKey(category) !== "all") {
      list = list.filter(p => storefrontCategoryKey(p.category) === storefrontCategoryKey(category));
    }
    if (selectedColor !== "all") {
      list = list.filter(p => p.colorName && p.colorName.toLowerCase() === selectedColor.toLowerCase());
    }
    if (selectedSize !== "all") {
      list = list.filter(p => p.sizeStock && Number(p.sizeStock[selectedSize]) > 0);
    }

    if (!list.length) return [];

    if (sort === "low") {
      list.sort((x, y) => Number(x.price) - Number(y.price));
    } else if (sort === "high") {
      list.sort((x, y) => Number(y.price) - Number(x.price));
    } else if (activeTab !== "bestsellers") {
      list.sort((x, y) => {
        const bestDiff = (isBestSellerBadge(y.badge) ? 1 : 0) - (isBestSellerBadge(x.badge) ? 1 : 0);
        if (bestDiff !== 0) return bestDiff;
        return Number(y.liveStats?.demandScore || 0) - Number(x.liveStats?.demandScore || 0);
      });
    }

    return list;
  }, [flattenedCatalog, activeTab, category, selectedColor, selectedSize, sort]);

  return (
    <main className="home-black-label home-v3">
      <section className="hero hero-v2 hero-fullscreen-campaign">
        {/* Background media: wide clean model image for desktop, mobile banner for mobile */}
        <div className="hero-bg-container">
          <picture className="hero-responsive-pic">
            <source media="(max-width: 768px)" srcSet="/enytm-hero-campaign.jpg?v=2" />
            <img
              src="/enytm-hero-desktop.jpg"
              alt="ENYTM - Your Everyday. Redefined."
              className="hero-main-bg-img"
              fetchpriority="high"
              decoding="async"
            />
          </picture>
          <div className="hero-gradient-overlay" />
          <div className="hero-mobile-overlay-copy" aria-hidden="true">
            <p className="hero-mobile-eyebrow">OVERSIZED T-SHIRTS &nbsp;/&nbsp; PREMIUM POLOS</p>
            <p className="hero-mobile-subline">
              Quiet confidence. Considered details. Premium oversized essentials and refined polos.
            </p>
            <p className="hero-mobile-tagline">MORE THAN A MOMENT · DESIGNED TO STAY.</p>
          </div>
          <Link to="/shop" className="hero-mobile-link-overlay" aria-label="Shop The Collection" />
        </div>

        {/* Content on Desktop (Left aligned with high contrast) */}
        <div className="hero-desktop-content">
          <p className="hero-eyebrow-text">OVERSIZED T-SHIRTS &nbsp;/&nbsp; PREMIUM POLOS</p>
          <h1 className="hero-main-title">
            YOUR<br />
            EVERYDAY.<br />
            <em>REDEFINED.</em>
          </h1>
          <div className="hero-accent-divider" />
          <p className="hero-subline-text">
            Quiet confidence. Considered details.<br />
            Premium oversized essentials and refined polos.
          </p>
          <div className="hero-action-buttons">
            <Link to="/shop" className="hero-cta-btn-primary">
              SHOP THE COLLECTION <ArrowRight size={15} />
            </Link>
            <button
              type="button"
              className="hero-cta-btn-film"
              onClick={() => setShowFilmModal(true)}
            >
              <Play size={13} fill="currentColor" /> VIEW FILM
            </button>
          </div>
          <p className="hero-footer-tagline">
            MORE THAN A MOMENT · DESIGNED TO STAY.
          </p>
        </div>

        {/* Mobile View Film Floating Button */}
        <div className="hero-mobile-floating-film">
          <button
            type="button"
            className="hero-mobile-film-btn"
            onClick={() => setShowFilmModal(true)}
            aria-label="View Film"
          >
            <Play size={12} fill="currentColor" /> VIEW FILM
          </button>
        </div>
      </section>

      {/* Cinematic Film Lightbox Modal */}
      {showFilmModal && (
        <div className="film-lightbox-overlay" onClick={() => setShowFilmModal(false)}>
          <div className="film-lightbox-content" onClick={(e) => e.stopPropagation()}>
            <div className="film-lightbox-header">
              <span className="film-lightbox-title">ENYTM / THE FILM</span>
              <button
                type="button"
                className="film-lightbox-close"
                onClick={() => setShowFilmModal(false)}
                aria-label="Close video"
              >
                <X size={20} />
              </button>
            </div>
            <div className="film-lightbox-video-wrap">
              <video
                src="/enytm-luxury-film.mp4"
                controls
                autoPlay
                playsInline
                className="film-lightbox-video"
              >
                <source src="/enytm-luxury-film.mp4" type="video/mp4" />
              </video>
            </div>
          </div>
        </div>
      )}


      {/* 3 Category Quick Tiles */}
      <section className="category-editorial category-editorial-v2" id="collections">
        <div className="categories categories-three-col">
          {collections.map(c => (
            <Link
              key={c.title}
              to={c.link}
              className="category-tile category-tile-v2"
              aria-label={c.title}
            >
              <img
                src={c.img}
                alt={c.title}
                loading="lazy"
              />
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Drops */}
      <section className="section home-arrivals home-arrivals-v2" id="rotation">
        <div className="drop-heading">
          <div className="featured-drops-head">
            <p className="eyebrow" style={{ color: "#cbb89a", letterSpacing: "0.2em", fontSize: "11px", marginBottom: "4px" }}>FEATURED DROPS</p>
            <h2 style={{ fontSize: "24px", fontWeight: 800, color: "#fff", margin: 0 }}>The Black Label</h2>
          </div>
          <div className="drop-filter-wrap">
            <CustomDropdown
              icon={<SlidersHorizontal size={13} className="drop-filter-icon" />}
              label="FILTER:"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: "all", label: "ALL PIECES" },
                { value: "new", label: "NEW ARRIVALS" },
                { value: "bestsellers", label: "BEST SELLERS" },
                { value: "heavyweight", label: "HEAVYWEIGHT" }
              ]}
              className="drop-filter-dropdown"
            />
            <CustomDropdown
              label="CATEGORY:"
              value={category}
              onChange={setCategory}
              options={[
                { value: "All", label: "ALL" },
                { value: "Oversized", label: "OVERSIZED" },
                { value: "Polos", label: "POLOS" }
              ]}
              className="drop-filter-dropdown"
            />
            {availableColors.length > 0 && (
              <CustomDropdown
                label="COLOR:"
                value={selectedColor}
                onChange={setSelectedColor}
                options={[
                  { value: "all", label: "ALL" },
                  ...availableColors.map(c => ({ value: c.name, label: c.name }))
                ]}
                className="drop-filter-dropdown"
              />
            )}
            <CustomDropdown
              label="SIZE:"
              value={selectedSize}
              onChange={setSelectedSize}
              options={[
                { value: "all", label: "ALL" },
                { value: "XS", label: "XS" },
                { value: "S", label: "S" },
                { value: "M", label: "M" },
                { value: "L", label: "L" },
                { value: "XL", label: "XL" },
                { value: "XXL", label: "XXL" },
                { value: "2XL", label: "2XL" },
                { value: "3XL", label: "3XL" },
                { value: "5XL", label: "5XL" }
              ]}
              className="drop-filter-dropdown"
            />
            <CustomDropdown
              label="SORT:"
              value={sort}
              onChange={setSort}
              options={[
                { value: "featured", label: "Featured" },
                { value: "low", label: "Price: Low to High" },
                { value: "high", label: "Price: High to Low" }
              ]}
              className="drop-filter-dropdown"
            />
          </div>
        </div>

        {filteredProducts.length > 0 ? (
          <div className="product-grid">
            {filteredProducts.map(p => (
              <ProductCard key={p.cardId || p.id} product={p} />
            ))}
          </div>
        ) : products?.loading ? (
          <div className="product-grid">
            {[1, 2, 3, 4].map(n => (
              <div key={n} style={{ background: "#111", minHeight: "380px", borderRadius: "2px", opacity: 0.6 }} />
            ))}
          </div>
        ) : (
          <div style={{ textAlign: "center", padding: "60px 20px", color: "#888", border: "1px dashed #262626", background: "#0a0a0a", margin: "20px 0" }}>
            <p className="eyebrow" style={{ color: "#c8b69a" }}>COLLECTION</p>
            <h3 style={{ color: "#fff", fontSize: "18px", letterSpacing: ".1em", margin: "10px 0 6px" }}>
              {hasActiveFilters ? "NO PIECES MATCH THESE FILTERS" : "NO PRODUCTS CURRENTLY LISTED"}
            </h3>
            <p style={{ fontSize: "12px", color: "#777", margin: hasActiveFilters ? "0 0 16px" : 0 }}>
              {hasActiveFilters ? "Try clearing or adjusting your filter selection." : "Add products from the Admin Panel to display them here."}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                className="btn outline"
                onClick={() => {
                  setActiveTab("all");
                  setCategory("All");
                  setSelectedColor("all");
                  setSelectedSize("all");
                  setSort("featured");
                }}
              >
                CLEAR FILTERS
              </button>
            )}
          </div>
        )}

        <div className="arrivals-footnote">
          <span>DESIGNED FOR YOUR EVERYDAY</span>
          <span>SHOWING {filteredProducts.length} {filteredProducts.length === 1 ? "PIECE" : "PIECES"}</span>
          <span>ENYTM / 001</span>
        </div>
      </section>

      <section className="quote quote-black-label quote-v2">
        <div className="quote-mark">“</div>
        <p className="eyebrow">THE THOUGHT BEHIND THE THREAD</p>
        <h2>
          BUILT FOR TODAY.<br />
          <em>BEYOND THE MOMENT.</em>
        </h2>
        <div className="quote-brand">
          <BrandLogo /> <span className="quote-apparels-tag">APPARELS</span>
        </div>
        <Link to="/shop" className="quote-shop-link">
          FIND YOUR PIECE <ArrowRight size={15} />
        </Link>
      </section>
    </main>
  );
}
function CustomDropdown({ label, value, options, onChange, icon = null, className = "" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    if (open) {
      document.addEventListener("mousedown", handleOutsideClick);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const selectedOption = options.find((opt) => opt.value === value) || options[0];

  return (
    <div className={`enytm-custom-dropdown ${className} ${open ? "is-open" : ""}`} ref={ref}>
      <button
        type="button"
        className="enytm-dropdown-trigger"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {icon && <span className="enytm-dropdown-icon">{icon}</span>}
        {label && <span className="enytm-dropdown-label">{label}</span>}
        <span className="enytm-dropdown-current">{selectedOption ? selectedOption.label : value}</span>
        <ChevronDown size={14} className={`enytm-dropdown-arrow ${open ? "rotated" : ""}`} />
      </button>

      {open && (
        <div className="enytm-dropdown-menu" role="listbox">
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`enytm-dropdown-item ${isSelected ? "selected" : ""}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                {isSelected && <Check size={13} className="enytm-dropdown-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function CartSizeDropdown({
  currentSize,
  availableSizes = ["S", "M", "L", "XL", "XXL"],
  sizeStock = {},
  onSelect,
  className = ""
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    if (open) {
      document.addEventListener("mousedown", handleOutsideClick);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div className={`enytm-custom-dropdown cart-size-custom-dropdown ${className} ${open ? "is-open" : ""}`} ref={ref}>
      <button
        type="button"
        className="enytm-dropdown-trigger cart-size-trigger"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="enytm-dropdown-label">SIZE:</span>
        <span className="enytm-dropdown-current">{currentSize}</span>
        <ChevronDown size={12} className={`enytm-dropdown-arrow ${open ? "rotated" : ""}`} />
      </button>

      {open && (
        <div className="enytm-dropdown-menu cart-size-menu" role="listbox">
          {availableSizes.map((s) => {
            const stockVal = sizeStock?.[s];
            const isOOS = typeof stockVal !== "undefined" && Number(stockVal) <= 0;
            const isSelected = s === currentSize;

            return (
              <button
                key={s}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={isOOS}
                className={`enytm-dropdown-item cart-size-item ${isSelected ? "selected" : ""} ${isOOS ? "oos" : ""}`}
                onClick={() => {
                  if (!isOOS) {
                    onSelect(s);
                    setOpen(false);
                  }
                }}
              >
                <span className="cart-size-item-val">{s}</span>
                {isOOS ? (
                  <span className="cart-size-oos-tag">OUT OF STOCK</span>
                ) : isSelected ? (
                  <Check size={12} className="enytm-dropdown-check" />
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Shop() {
  const products = useProducts();
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const requested = params.get("category") || "All";
  const [sort, setSort] = useState("featured");
  const [category, setCategory] = useState(requested);
  const [selectedColor, setSelectedColor] = useState("all");
  const [selectedSize, setSelectedSize] = useState("all");
  const [viewMode, setViewMode] = useState("grid");
  const resultsRef = useRef(null);

  useEffect(() => {
    setCategory(requested);
  }, [requested]);

  const flattenedCatalog = useMemo(() => {
    return flattenProductsForStorefront(products);
  }, [products]);

  const categoryKey = storefrontCategoryKey;

  const categoryTitle = category === "All" ? "SHOP ALL" : category === "Oversized" || categoryKey(category) === "oversized" ? "OVERSIZED TEES" : categoryKey(category) === "polos" ? "PREMIUM POLOS" : categoryKey(category) === "hoodies" ? "OVERSIZED HOODIES" : categoryKey(category) === "sweatshirts" ? "SWEATSHIRTS" : categoryKey(category) === "baggy" ? "LOWERS" : "SHOP ALL";

  const availableColors = useMemo(() => {
    const map = new Map();
    flattenedCatalog.forEach(c => {
      if (c.colorName && !map.has(c.colorName.toLowerCase())) {
        map.set(c.colorName.toLowerCase(), { name: c.colorName, hex: c.colorHex });
      }
    });
    return Array.from(map.values());
  }, [flattenedCatalog]);

  const shown = useMemo(() => {
    let list = categoryKey(category) === "all" ? [...flattenedCatalog] : flattenedCatalog.filter(p => categoryKey(p.category) === categoryKey(category));
    if (selectedColor !== "all") {
      list = list.filter(p => p.colorName && p.colorName.toLowerCase() === selectedColor.toLowerCase());
    }
    if (selectedSize !== "all") {
      list = list.filter(p => p.sizeStock && Number(p.sizeStock[selectedSize]) > 0);
    }
    if (sort === "low") list.sort((x, y) => Number(x.price) - Number(y.price));
    else if (sort === "high") list.sort((x, y) => Number(y.price) - Number(x.price));
    else {
      list.sort((x, y) => {
        const bestDiff = (isBestSellerBadge(y.badge) ? 1 : 0) - (isBestSellerBadge(x.badge) ? 1 : 0);
        if (bestDiff !== 0) return bestDiff;
        return Number(y.liveStats?.demandScore || 0) - Number(x.liveStats?.demandScore || 0);
      });
    }
    return list;
  }, [flattenedCatalog, category, selectedColor, selectedSize, sort]);

  const choices = [
    ["All", "ALL CATEGORIES"],
    ["Oversized", "OVERSIZED TEES"],
    ["Polos", "PREMIUM POLOS"]
  ];

  const handleCategoryChange = (val) => {
    setCategory(val);
    navigate(val === "All" ? "/shop" : `/shop?category=${encodeURIComponent(val)}`, { replace: true });
  };

  return <main className="shop-page shop-page-v2">
    <div className="shop-editorial-hero">
      <div className="shop-editorial-hero-content">
        <span className="shop-simple-eyebrow">COLLECTION</span>
        <h1 className="shop-simple-title">
          {categoryTitle === "OVERSIZED TEES" ? (
            <>OVERSIZED <span style={{ color: "#cbb89a" }}>TEES</span></>
          ) : categoryTitle === "PREMIUM POLOS" ? (
            <>PREMIUM <span style={{ color: "#cbb89a" }}>POLOS</span></>
          ) : (
            <>SHOP <span style={{ color: "#cbb89a" }}>ALL</span></>
          )}
        </h1>
        <p className="shop-simple-subtitle">
          {categoryKey(category) === "oversized" ? "Relaxed Fits. Premium Comfort. Everyday Essential." :
            categoryKey(category) === "polos" ? "Textured Organic Piqué. Elevated Minimal Branding." :
              "Considered Silhouettes. Heavyweight Fabrics Built to Last."}
        </p>
        <div className="shop-hero-divider" />
      </div>
    </div>

    <div className="shop-controls-bar">
      <div className="shop-controls-top-row">
        <span className="shop-styles-count">
          {products?.loading && !shown.length ? "" : `${shown.length} ${shown.length === 1 ? "Piece" : "Pieces"}`}
        </span>
        <div className="shop-view-toggle">
          <button
            type="button"
            className={`view-btn ${viewMode === "grid" ? "active" : ""}`}
            onClick={() => setViewMode("grid")}
            aria-label="Grid view"
            title="Grid view"
          >
            <LayoutGrid size={15} />
          </button>
          <button
            type="button"
            className={`view-btn ${viewMode === "list" ? "active" : ""}`}
            onClick={() => setViewMode("list")}
            aria-label="List view"
            title="List view"
          >
            <List size={15} />
          </button>
        </div>
      </div>

      <div className="shop-simple-toolbar">
        <div className="shop-simple-selects" style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          {/* CATEGORY FILTER */}
          <CustomDropdown
            icon={<SlidersHorizontal size={13} />}
            label="Category:"
            value={choices.some(([v]) => categoryKey(v) === categoryKey(category)) ? category : "All"}
            options={choices.map(([value, label]) => ({ value, label }))}
            onChange={handleCategoryChange}
          />

          {/* COLOR FILTER */}
          {availableColors.length > 0 && (
            <CustomDropdown
              label="Color:"
              value={selectedColor}
              options={[
                { value: "all", label: "All Colors" },
                ...availableColors.map(c => ({ value: c.name, label: c.name }))
              ]}
              onChange={setSelectedColor}
            />
          )}

          {/* SIZE FILTER */}
          <CustomDropdown
            label="Size:"
            value={selectedSize}
            options={[
              { value: "all", label: "All Sizes" },
              { value: "XS", label: "Size XS" },
              { value: "S", label: "Size S" },
              { value: "M", label: "Size M" },
              { value: "L", label: "Size L" },
              { value: "XL", label: "Size XL" },
              { value: "XXL", label: "Size XXL" },
              { value: "2XL", label: "Size 2XL" },
              { value: "3XL", label: "Size 3XL" },
              { value: "5XL", label: "Size 5XL" }
            ]}
            onChange={setSelectedSize}
          />

          {/* SORT BY */}
          <CustomDropdown
            label="Sort By:"
            value={sort}
            options={[
              { value: "featured", label: "Featured" },
              { value: "low", label: "Price: Low to High" },
              { value: "high", label: "Price: High to Low" }
            ]}
            onChange={setSort}
          />
        </div>
      </div>
    </div>

    <section className="shop-results-v2" ref={resultsRef}>
      {shown.length ? (
        <div className={`product-grid shop-grid shop-grid-v2 ${viewMode === "list" ? "is-list-view" : ""}`}>
          {shown.map(p => <ProductCard key={p.cardId || p.id} product={p} />)}
        </div>
      ) : products?.loading ? (
        <div className="product-grid shop-grid shop-grid-v2">
          {[1, 2, 3].map(n => (
            <div
              key={n}
              className="product-card"
              style={{
                background: "linear-gradient(180deg, #121212 0%, #0a0a0a 100%)",
                border: "1px solid #1f1d1a",
                borderRadius: "2px",
                overflow: "hidden",
                minHeight: "440px",
                display: "flex",
                flexDirection: "column"
              }}
            >
              <div
                style={{
                  width: "100%",
                  aspectRatio: "3 / 4",
                  background: "#161616",
                  animation: "pulse 1.5s infinite ease-in-out"
                }}
              />
              <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ width: "65%", height: "14px", background: "#222", borderRadius: "2px" }} />
                <div style={{ width: "35%", height: "12px", background: "#1c1c1c", borderRadius: "2px" }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="shop-empty-v2">
          <span>COMING INTO FOCUS</span>
          <h2>THIS EDIT IS<br /><em>ON ITS WAY.</em></h2>
          <p>We're preparing this category for the ENYTM collection. Explore the available pieces in the meantime.</p>
          <button type="button" className="shop-empty-link" onClick={() => handleCategoryChange("All")}>
            VIEW ALL PIECES <ArrowRight size={16} />
          </button>
        </div>
      )}
    </section>
  </main>
}

// ==========================================================
// WRITE A VERIFIED REVIEW MODAL (Triggered for Delivered Orders)
// ==========================================================
function WriteReviewModal({ item, order, onClose, onReviewSubmitted }) {
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [userName, setUserName] = useState(() => {
    try {
      const u = JSON.parse(localStorage.getItem("enytm-user") || "null");
      return u?.name || order?.customer?.name || "";
    } catch {
      return order?.customer?.name || "";
    }
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const ratingDescriptions = {
    5: "5 ★ — Excellent · Loved it!",
    4: "4 ★ — Very Good · High quality",
    3: "3 ★ — Good · Met expectations",
    2: "2 ★ — Fair · Could be improved",
    1: "1 ★ — Poor · Disappointed"
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await api("/reviews", {
        method: "POST",
        body: JSON.stringify({
          productId: item?.productId || item?.id || "1",
          orderId: order?.id,
          rating,
          title: title.trim(),
          comment: comment.trim(),
          userName: userName.trim()
        })
      });
      setSuccessMsg("✓ Thank you! Your verified review has been published.");
      window.dispatchEvent(new Event("enytm:catalog_refresh"));
      if (onReviewSubmitted) onReviewSubmitted(res.review);
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err) {
      setError(err.message || "Failed to submit review. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="review-modal-backdrop" onClick={onClose}>
      <div className="review-modal-dialog" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="review-modal-close" onClick={onClose} aria-label="Close modal">
          <X size={20} />
        </button>

        <div className="review-modal-header">
          <p className="eyebrow" style={{ color: "#caa472", margin: "0 0 4px" }}>
            {order?.id ? "VERIFIED BUYER REVIEW" : "MEMBER REVIEW"}
          </p>
          <h3>Rate & Review Product</h3>
        </div>

        <div className="review-modal-product-strip">
          {item?.image && <img src={normalizeImageUrl(item.image) || item.image} alt={item.name} className="review-modal-thumb" />}
          <div className="review-modal-prod-info">
            <h4>{item?.name || "ENYTM Oversized T-Shirt"}</h4>
            <p>{item?.size ? `Size: ${item.size}` : "Architectural Streetwear"}{order?.receipt || order?.id ? ` · Order #${order.receipt || order.id}` : " · Verified Member Account"}</p>
          </div>
        </div>

        {error && <div className="admin-save-message" style={{ color: "#ef4444", marginBottom: 14 }}>{error}</div>}
        {successMsg && <div className="admin-save-message" style={{ color: "#81c784", marginBottom: 14 }}>{successMsg}</div>}

        <form onSubmit={handleSubmit}>
          <div className="star-picker-wrap">
            <label className="star-picker-label">YOUR OVERALL RATING</label>
            <div className="star-picker-stars">
              {[1, 2, 3, 4, 5].map((starVal) => {
                const isFilled = starVal <= (hoverRating || rating);
                return (
                  <button
                    key={starVal}
                    type="button"
                    className={`star-picker-btn ${isFilled ? "filled" : ""}`}
                    onClick={() => setRating(starVal)}
                    onMouseEnter={() => setHoverRating(starVal)}
                    onMouseLeave={() => setHoverRating(0)}
                    aria-label={`${starVal} Star`}
                  >
                    <Star size={26} fill={isFilled ? "#caa472" : "none"} strokeWidth={1.5} />
                  </button>
                );
              })}
              <span className="star-picker-caption">{ratingDescriptions[hoverRating || rating]}</span>
            </div>
          </div>

          <div className="review-form-group">
            <label className="review-form-label">HEADLINE / REVIEW TITLE <span style={{ opacity: 0.6, fontWeight: 500 }}>(Optional)</span></label>
            <input
              type="text"
              className="review-input"
              placeholder="e.g. Unbelievable 240 GSM quality & perfect boxy fit!"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="review-form-group">
            <label className="review-form-label">DETAILED REVIEW <span style={{ opacity: 0.6, fontWeight: 500 }}>(Optional)</span></label>
            <textarea
              rows={4}
              className="review-textarea"
              placeholder="How does the fabric feel? How is the collar rib and sizing? Would you recommend it?"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>

          <div className="review-form-group">
            <label className="review-form-label">YOUR NAME</label>
            <input
              type="text"
              required
              className="review-input"
              placeholder="e.g. Rahul Sharma"
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
            />
          </div>

          <div className="review-verified-callout">
            <CheckCircle size={15} />
            <span>
              {order?.id
                ? <>This review will carry a <b>Verified Purchase</b> certification on the product page.</>
                : <>This review will be published as an authenticated <b>ENYTM Member Review</b>.</>}
            </span>
          </div>

          <div className="review-modal-actions">
            <button type="button" className="review-cancel-btn" onClick={onClose} disabled={submitting}>
              CANCEL
            </button>
            <button type="submit" className="review-submit-btn" disabled={submitting}>
              {submitting ? "SUBMITTING..." : "SUBMIT REVIEW"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ==========================================================
// PRODUCT RATINGS & REVIEWS SECTION (Amazon / Flipkart / Myntra Style)
// ==========================================================
function ProductReviewsSection({ productId, productName, productImage, onStatsLoaded }) {
  const [reviewsData, setReviewsData] = useState({
    reviews: [],
    stats: { averageRating: 0, totalCount: 0, verifiedCount: 0, breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } }
  });
  const [filter, setFilter] = useState("all");
  const [votedMap, setVotedMap] = useState({});
  const [showWriteModal, setShowWriteModal] = useState(false);
  const nav = useNavigate();
  const location = useLocation();

  useEffect(() => {
    let active = true;
    api(`/products/${productId}/reviews`)
      .then((data) => {
        if (active && data) {
          setReviewsData(data);
          if (onStatsLoaded && data.stats) {
            onStatsLoaded(data.stats);
          }
        }
      })
      .catch((err) => {
        console.warn("Reviews load fallback:", err);
      });
    return () => { active = false; };
  }, [productId]);

  // If user just logged in to review, auto-open review modal
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("writeReview") === "1") {
        const token = localStorage.getItem("enytm-token");
        if (token) {
          setShowWriteModal(true);
          const url = new URL(window.location.href);
          url.searchParams.delete("writeReview");
          window.history.replaceState({}, "", url.pathname + (url.search ? url.search : ""));
        }
      }
    } catch { }
  }, []);

  const handleOpenWriteReview = () => {
    const token = localStorage.getItem("enytm-token");
    if (!token) {
      sessionStorage.setItem("enytm-after-login", `${location.pathname}?writeReview=1`);
      nav("/login");
      return;
    }
    setShowWriteModal(true);
  };

  const handleNewReviewSubmitted = (newReview) => {
    setReviewsData((prev) => {
      const newReviews = [newReview, ...(prev.reviews || []).filter((r) => r.id !== newReview.id)];
      const totalCount = newReviews.length;
      const sum = newReviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
      const averageRating = totalCount > 0 ? (sum / totalCount).toFixed(1) : "5.0";
      const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
      newReviews.forEach((r) => {
        const star = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 5)));
        breakdown[star] = (breakdown[star] || 0) + 1;
      });
      const verifiedCount = newReviews.filter((r) => r.isVerified).length;
      const updatedStats = {
        averageRating: Number(averageRating),
        totalCount,
        verifiedCount,
        breakdown
      };
      if (onStatsLoaded) {
        onStatsLoaded(updatedStats);
      }
      return {
        reviews: newReviews,
        stats: updatedStats
      };
    });
  };

  const handleHelpful = async (reviewId) => {
    if (votedMap[reviewId]) return;
    setVotedMap((prev) => ({ ...prev, [reviewId]: true }));
    setReviewsData((prev) => ({
      ...prev,
      reviews: prev.reviews.map((r) =>
        r.id === reviewId ? { ...r, helpfulCount: (r.helpfulCount || 0) + 1 } : r
      )
    }));
    try {
      await api(`/reviews/${reviewId}/helpful`, { method: "POST" });
    } catch { }
  };

  const isReviewVerified = (r) => {
    if (!r) return false;
    if (r.isVerified) return true;
    const ts = new Date(r.createdAt || 0).getTime();
    return Number.isFinite(ts) && ts > 0 && (Date.now() - ts >= 24 * 60 * 60 * 1000);
  };
  const { reviews = [], stats } = reviewsData;
  const filteredReviews = reviews.filter((r) => {
    if (filter === "5") return Math.round(r.rating) === 5;
    if (filter === "4") return Math.round(r.rating) === 4;
    if (filter === "verified") return isReviewVerified(r);
    return true;
  });

  const totalReviews = stats?.totalCount || reviews.length || 0;
  const avgRating = stats?.averageRating || 0;
  const breakdown = stats?.breakdown || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const positiveCount = (breakdown[5] || 0) + (breakdown[4] || 0);
  const recommendPct = totalReviews > 0 ? Math.round((positiveCount / totalReviews) * 100) : 0;

  return (
    <section id="customer-reviews-section" className="pdp-reviews-section">
      <div className="pdp-reviews-container">
        <div className="pdp-reviews-head-row">
          <div>
            <p className="eyebrow" style={{ color: "#caa472" }}>RATINGS &amp; REVIEWS</p>
            <h2>{totalReviews > 0 ? `CUSTOMER REVIEWS (${totalReviews})` : "CUSTOMER REVIEWS"}</h2>
          </div>
          <button
            type="button"
            className="pdp-write-review-btn"
            onClick={handleOpenWriteReview}
          >
            <Star size={14} fill="#caa472" color="#caa472" />
            <span>Rate &amp; Write Review</span>
          </button>
        </div>

        {totalReviews === 0 ? (
          <div className="pdp-no-reviews-box" style={{ textAlign: "center", padding: "48px 24px", background: "rgba(255,255,255,0.02)", border: "1px dashed rgba(202,164,114,0.22)", borderRadius: "14px", margin: "16px 0" }}>
            <div style={{ display: "inline-flex", padding: 14, borderRadius: "50%", background: "rgba(202,164,114,0.08)", marginBottom: 14 }}>
              <Star size={26} color="#caa472" strokeWidth={1.5} />
            </div>
            <h3 style={{ fontSize: 16, color: "#f5f2eb", letterSpacing: "0.08em", margin: "0 0 8px", textTransform: "uppercase" }}>No Reviews Yet</h3>
            <p style={{ color: "#8a8479", fontSize: 13, maxWidth: 440, margin: "0 auto 20px", lineHeight: 1.6 }}>
              Be the first to review this piece! Share your feedback on the fabric weight, boxy drape, and fit with the ENYTM community.
            </p>
            <button
              type="button"
              className="pdp-write-review-btn"
              style={{ margin: "0 auto" }}
              onClick={handleOpenWriteReview}
            >
              <Star size={14} fill="#caa472" color="#caa472" />
              <span>Write the First Review</span>
            </button>
          </div>
        ) : (
          <>
            {/* OVERVIEW BREAKDOWN GRID (Amazon / Flipkart / Myntra Style) */}
            <div className="pdp-reviews-overview-grid">
              <div className="pdp-score-col">
                <div className="pdp-score-big">
                  {avgRating} <span className="pdp-score-max">/ 5</span>
                </div>
                <div className="pdp-score-stars">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      size={18}
                      fill={s <= Math.round(avgRating) ? "#caa472" : "none"}
                      color="#caa472"
                    />
                  ))}
                </div>
                <p className="pdp-score-sub">Based on {totalReviews} {totalReviews === 1 ? "rating" : "ratings"}</p>
                {recommendPct > 0 && (
                  <div className="pdp-recommend-badge">
                    <CheckCircle size={12} /> {recommendPct}% of buyers recommend this piece
                  </div>
                )}
              </div>

              <div className="pdp-bars-col">
                {[5, 4, 3, 2, 1].map((stars) => {
                  const count = breakdown[stars] || 0;
                  const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
                  return (
                    <div key={stars} className="pdp-bar-row">
                      <span className="pdp-bar-label">
                        {stars} <Star size={11} fill="#caa472" color="#caa472" />
                      </span>
                      <div className="pdp-bar-track">
                        <div className="pdp-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="pdp-bar-pct">{count} ({pct}%)</span>
                    </div>
                  );
                })}
              </div>

              <div className="pdp-trust-col">
                <div className="pdp-trust-badge">
                  <ShieldCheck size={22} />
                  <div>
                    <h4 className="pdp-trust-title">100% REAL EXPERIENCES</h4>
                    <p className="pdp-trust-desc">
                      Every review is contributed by logged-in customers sharing authentic wear and sizing experience.
                    </p>
                  </div>
                </div>
                <div className="pdp-trust-badge">
                  <Sparkles size={22} />
                  <div>
                    <h4 className="pdp-trust-title">REAL FIT &amp; DRAPE</h4>
                    <p className="pdp-trust-desc">
                      Reviews reflect authentic 240 GSM combed cotton fabric quality, sizing, and wash durability.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Filter Chips Bar */}
            <div className="pdp-reviews-filter-bar">
              <button
                type="button"
                className={`pdp-filter-chip ${filter === "all" ? "active" : ""}`}
                onClick={() => setFilter("all")}
              >
                All Reviews ({totalReviews})
              </button>
              <button
                type="button"
                className={`pdp-filter-chip ${filter === "5" ? "active" : ""}`}
                onClick={() => setFilter("5")}
              >
                ★ 5 Stars ({breakdown[5] || 0})
              </button>
              <button
                type="button"
                className={`pdp-filter-chip ${filter === "4" ? "active" : ""}`}
                onClick={() => setFilter("4")}
              >
                ★ 4 Stars ({breakdown[4] || 0})
              </button>
              <button
                type="button"
                className={`pdp-filter-chip ${filter === "verified" ? "active" : ""}`}
                onClick={() => setFilter("verified")}
              >
                <CheckCircle size={12} style={{ display: "inline", marginRight: 4 }} />
                Verified Purchases Only
              </button>
            </div>

            {/* Review Cards List */}
            <div className="pdp-reviews-list">
              {filteredReviews.length === 0 ? (
                <div style={{ textAlign: "center", padding: "30px 20px", color: "#888" }}>
                  No reviews match this filter.
                </div>
              ) : (
                filteredReviews.map((rev) => (
                  <article key={rev.id} className="pdp-review-card">
                    <div className="pdp-review-top-row">
                      <div className="pdp-review-rating-block">
                        <span className={`pdp-star-badge rating-${Math.round(rev.rating)}`}>
                          {rev.rating} ★
                        </span>
                        {rev.title ? <h3 className="pdp-review-headline">{rev.title}</h3> : null}
                      </div>
                      {isReviewVerified(rev) && (
                        <span className="pdp-verified-badge">
                          <CheckCircle size={12} /> Verified Purchase
                        </span>
                      )}
                    </div>

                    {rev.comment ? <p className="pdp-review-desc">{rev.comment}</p> : null}

                    <div className="pdp-review-footer">
                      <div className="pdp-reviewer-meta">
                        <span className="pdp-reviewer-name">{rev.userName}</span>
                        <span>·</span>
                        <span>
                          {new Date(rev.createdAt).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric"
                          })}
                        </span>
                        {rev.orderReceipt && (
                          <>
                            <span>·</span>
                            <span style={{ color: "#777" }}>Order #{rev.orderReceipt}</span>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        className={`pdp-helpful-btn ${votedMap[rev.id] ? "voted" : ""}`}
                        onClick={() => handleHelpful(rev.id)}
                      >
                        👍 Helpful ({rev.helpfulCount || 0})
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </>
        )}
      </div>

      {showWriteModal && (
        <WriteReviewModal
          item={{ id: productId, productId: productId, name: productName, image: productImage }}
          onClose={() => setShowWriteModal(false)}
          onReviewSubmitted={handleNewReviewSubmitted}
        />
      )}
    </section>
  );
}

function ProductPage() {
  const products = useProducts();
  const params = useParams();
  const location = useLocation();
  const nav = useNavigate();
  const rawId = params?.id ?? location.pathname.split("/").filter(Boolean).pop();
  const productList = Array.isArray(products) ? products : [];

  const rawProduct = productList.find(p =>
    String(p.id) === String(rawId) ||
    String(p._id) === String(rawId) ||
    (p.slug && String(p.slug).toLowerCase() === String(rawId).toLowerCase()) ||
    slugify(p.name) === String(rawId).toLowerCase()
  );

  const product = useMemo(() => normalizeProduct(rawProduct), [rawProduct]);

  // Read URL query parameter ?color=
  const colorQuery = new URLSearchParams(location.search).get("color");

  const activeVariants = useMemo(() => {
    if (!product) return [];
    return (product.colorVariants || []).filter(v => v.isActive !== false);
  }, [product]);

  const defaultVariant = useMemo(() => {
    if (!activeVariants.length) return null;
    return activeVariants.find(v => v.isDefault) || activeVariants[0];
  }, [activeVariants]);

  const [selectedColorSlug, setSelectedColorSlug] = useState(null);

  useEffect(() => {
    if (colorQuery && activeVariants.some(v => v.slug === colorQuery || v.id === colorQuery)) {
      setSelectedColorSlug(colorQuery);
    } else if (defaultVariant) {
      setSelectedColorSlug(defaultVariant.slug);
    }
  }, [colorQuery, defaultVariant, activeVariants]);

  const activeVariant = useMemo(() => {
    if (!activeVariants.length) return null;
    return activeVariants.find(v => v.slug === selectedColorSlug || v.id === selectedColorSlug) || defaultVariant;
  }, [activeVariants, selectedColorSlug, defaultVariant]);

  const handleColorChange = (newSlug) => {
    setSelectedColorSlug(newSlug);
    setActive(0);
    const newUrl = `/product/${product?.id || rawId}?color=${newSlug}`;
    window.history.replaceState(null, "", newUrl);
    window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
  };

  const { addToCart, wishlist, toggleWishlist } = useCart();
  const [size, setSize] = useState("M");
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [active, setActive] = useState(0);
  const [videoBlocked, setVideoBlocked] = useState(false);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [zoomImage, setZoomImage] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [reviewStats, setReviewStats] = useState({ averageRating: 0, totalCount: 0 });

  const handleShare = async () => {
    const url = window.location.href;
    const shareData = {
      title: product?.name ? `${product.name} | ENYTM APPARELS` : "ENYTM APPARELS",
      text: `Check out ${product?.name || "this"} on ENYTM APPARELS:`,
      url: url,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err.name === "AbortError") return;
      }
    }

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement("input");
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    }
  };

  const safeWishlist = Array.isArray(wishlist) ? wishlist : [];
  const liked = product ? safeWishlist.includes(product.id) : false;
  const isComingSoon = Boolean(product?.comingSoon || product?.category === "Hoodies" || product?.category === "Sweatshirts" || product?.category === "Lowers");
  const isPolo = String(product?.category || "").toLowerCase().includes("polo") || String(product?.name || "").toLowerCase().includes("polo");
  const sizeRecText = isPolo
    ? "For individuals approximately 5'8\" tall, we recommend size L."
    : "For individuals around 5'8\" tall, we recommend size L in Off-White and size XL in all other colours for the ideal boxy fit.";
  const disclaimerText = isPolo
    ? "Actual product colours may vary slightly due to lighting conditions and screen settings. Fit may vary depending on body type and personal preference."
    : "Actual product colour may vary slightly due to lighting and screen settings. Fit may vary depending on body type and personal preference.";

  const currentVariantStock = activeVariant?.stock ?? product?.stock ?? 0;
  const stock = Math.max(0, Number(currentVariantStock));
  const outOfStock = !isComingSoon && stock <= 0;

  const sizeStockVal = activeVariant?.sizeStock && typeof activeVariant.sizeStock[size] !== "undefined"
    ? Number(activeVariant.sizeStock[size] || 0)
    : (product?.sizeStock && typeof product.sizeStock[size] !== "undefined" ? Number(product.sizeStock[size] || 0) : stock);
  const isSizeOutOfStock = !isComingSoon && sizeStockVal <= 0;
  const videoRef = useRef(null);
  const touchStartX = useRef(0);

  useEffect(() => {
    setActive(0);
    setQty(1);
    setAdded(false);
    setShowSizeGuide(false);
    setZoomImage(null);
    const availableSizes = activeVariant?.sizes || product?.sizes;
    if (availableSizes && availableSizes.length > 0) {
      const firstInStock = availableSizes.find(s =>
        activeVariant?.sizeEnabled?.[s] !== false &&
        Number(activeVariant?.sizeStock?.[s] ?? product?.sizeStock?.[s] ?? 1) > 0
      );
      setSize(firstInStock || availableSizes[0]);
    } else {
      setSize("M");
    }
  }, [product?.id, activeVariant?.id]);

  const recommendations = useMemo(() => {
    if (!product) return [];
    const seen = new Set([String(product.id)]);
    const recs = [];

    for (const p of productList) {
      if (!p || !p.id || seen.has(String(p.id))) continue;
      if (p.category && product.category && String(p.category).toLowerCase() === String(product.category).toLowerCase()) {
        seen.add(String(p.id));
        recs.push(p);
      }
    }
    for (const p of productList) {
      if (recs.length >= 4) break;
      if (!p || !p.id || seen.has(String(p.id))) continue;
      seen.add(String(p.id));
      recs.push(p);
    }
    return recs.slice(0, 4);
  }, [productList, product]);

  const fallbackImg = "https://images.unsplash.com/photo-1523398002811-999ca8dec234?auto=format&fit=crop&w=900&q=80";

  const rawImages = activeVariant && Array.isArray(activeVariant.images) && activeVariant.images.length
    ? activeVariant.images.filter(Boolean)
    : (product && Array.isArray(product.images) && product.images.length
      ? product.images.filter(Boolean)
      : [product?.image, product?.image2, product?.image3, product?.modelFront, product?.modelBack].filter(Boolean));

  const variantVideo = activeVariant?.video || product?.video;

  const gallery = [
    ...(rawImages.length ? rawImages : [fallbackImg]).map((imgUrl, idx) => ({
      type: "image",
      src: normalizeImageUrl(imgUrl),
      label: `0${idx + 1} / VIEW`
    })),
    variantVideo && {
      type: "video",
      src: normalizeImageUrl(variantVideo),
      poster: normalizeImageUrl(rawImages[0] || activeVariant?.primaryImage || product?.image) || fallbackImg,
      label: "MOTION"
    }
  ].filter(Boolean);

  const safeGallery = gallery.length ? gallery : [{ type: "image", src: normalizeImageUrl(product?.image) || fallbackImg, label: "01 / VIEW" }];
  const activeMedia = safeGallery[Math.min(active, safeGallery.length - 1)] || safeGallery[0];

  // Preload all gallery images in parallel immediately so switching slides is instantaneous with 0 lag
  useEffect(() => {
    safeGallery.forEach((item) => {
      if (item && item.type === "image" && item.src) {
        const preImg = new Image();
        preImg.src = item.src;
      }
    });
  }, [safeGallery]);

  useEffect(() => {
    setVideoBlocked(false);
    if (!activeMedia || activeMedia.type !== "video") return;
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.currentTime = 0;
    const tryPlay = () => {
      const promise = video.play();
      if (promise?.then) promise.then(() => setVideoBlocked(false)).catch(() => setVideoBlocked(true));
    };
    video.addEventListener("loadedmetadata", tryPlay);
    video.addEventListener("canplay", tryPlay);
    const retry = setTimeout(tryPlay, 700);
    tryPlay();
    return () => {
      clearTimeout(retry);
      video.removeEventListener("loadedmetadata", tryPlay);
      video.removeEventListener("canplay", tryPlay);
    };
  }, [active, activeMedia?.type, activeMedia?.src]);

  const handleTouchStart = (e) => {
    touchStartX.current = e.changedTouches[0].clientX;
  };
  const handleTouchEnd = (e) => {
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) {
        setActive((prev) => (prev < safeGallery.length - 1 ? prev + 1 : 0));
      } else {
        setActive((prev) => (prev > 0 ? prev - 1 : safeGallery.length - 1));
      }
    }
  };

  const effectivePrice = activeVariant?.priceOverride ? Number(activeVariant.priceOverride) : Number(product?.price || 0);
  const effectiveOldPrice = activeVariant?.mrpOverride ? Number(activeVariant.mrpOverride) : Number(product?.oldPrice || 0);

  const add = (e) => {
    if (!product || outOfStock) return;
    if (qty > stock) { setQty(stock); return; }
    if (outOfStock || isSizeOutOfStock) return;
    if (qty > sizeStockVal) { setQty(Math.max(1, sizeStockVal)); return; }
    const activeImg = safeGallery[active]?.src || activeVariant?.primaryImage || product.image;
    const startEl = e?.currentTarget || document.querySelector(".pdp-add-btn");
    for (let i = 0; i < qty; i++) {
      addToCart(product, size, {
        triggerFly: i === 0,
        startElement: startEl,
        image: activeImg,
        variantId: activeVariant?.id,
        colorName: activeVariant?.colorName,
        colorHex: activeVariant?.colorHex,
        variantSku: activeVariant?.sku,
        price: effectivePrice
      });
    }
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  const buyNow = () => {
    if (!product || outOfStock) return;
    if (outOfStock || isSizeOutOfStock) return;
    if (qty > sizeStockVal) { setQty(Math.max(1, sizeStockVal)); return; }
    for (let i = 0; i < qty; i++) {
      addToCart(product, size, {
        variantId: activeVariant?.id,
        colorName: activeVariant?.colorName,
        colorHex: activeVariant?.colorHex,
        variantSku: activeVariant?.sku,
        price: effectivePrice,
        image: activeVariant?.primaryImage || product.image
      });
    }
    if (!localStorage.getItem("enytm-token")) {
      sessionStorage.setItem("enytm-after-login", "/checkout");
      nav("/login");
    } else {
      nav("/checkout");
    }
  };

  const startVideo = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.currentTime = 0;
    const promise = video.play();
    if (promise?.then) promise.then(() => setVideoBlocked(false)).catch(() => setVideoBlocked(true));
  };

  if (!product) {
    if (products?.loading) {
      return (
        <main className="product-page" style={{ padding: "140px 4vw", textAlign: "center", minHeight: "65vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <p className="eyebrow" style={{ letterSpacing: ".2em", opacity: 0.7 }}>ENYTM / APPARELS</p>
          <h2 style={{ fontSize: "16px", letterSpacing: ".15em", color: "#f5f5f2", margin: "16px 0 20px" }}>LOADING PIECE...</h2>
          <div style={{ width: "48px", height: "2px", background: "#222", overflow: "hidden", position: "relative" }}>
            <div style={{ width: "100%", height: "100%", background: "#d4af37", animation: "pulse 1.2s infinite ease-in-out" }} />
          </div>
        </main>
      );
    }
    return (
      <main className="product-page" style={{ padding: "120px 4vw", textAlign: "center" }}>
        <p className="eyebrow">ENYTM / APPARELS</p>
        <h1>PRODUCT NOT FOUND</h1>
        <p style={{ color: "#888", margin: "20px 0 30px" }}>The piece you're looking for is unavailable.</p>
        <Link className="btn primary" to="/shop">VIEW ALL PIECES</Link>
      </main>
    );
  }

  const sizes = activeVariant?.sizes?.length
    ? activeVariant.sizes
    : (Array.isArray(product.sizes) && product.sizes.length ? product.sizes : (isPolo ? POLO_SIZES : ["S", "M", "L", "XL", "XXL"]));
  const categoryLabel = String(product.category || "Oversized").toUpperCase();
  const isOversized = String(product.category || "").toLowerCase() === "oversized" || /oversized/i.test(product.name || "");
  const priceDisplay = effectivePrice.toLocaleString("en-IN");
  const oldPriceDisplay = effectiveOldPrice ? effectiveOldPrice.toLocaleString("en-IN") : null;
  const prepaidPrice = Math.round(effectivePrice * 0.95);
  const savings = (effectiveOldPrice && effectiveOldPrice > effectivePrice) ? effectiveOldPrice - effectivePrice : 0;
  const discountPct = (effectiveOldPrice && effectiveOldPrice > effectivePrice) ? Math.round(((effectiveOldPrice - effectivePrice) / effectiveOldPrice) * 100) : 0;
  const pdpBadge = !isComingSoon ? (activeVariant?.liveBadge || product?.liveBadge || product?.badge || "").trim() : "";
  const pdpStats = activeVariant?.liveStats || product?.liveStats || null;
  const hasPdpLiveProof = Boolean(!isComingSoon && pdpStats && (
    pdpStats.unitsSold > 0 ||
    pdpStats.uniqueCustomers > 0 ||
    pdpStats.activeCartCount > 0 ||
    pdpStats.wishlistCount > 0
  ));

  return (
    <div className="product-page-container">
      <main className="product-page">
        {/* MODERN PRODUCT GALLERY */}
        <section className="product-gallery-wrap pdp-gallery-v4">
          <div className="pdp-media-card">
            <div
              className="pdp-image-container"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              {isComingSoon ? (
                <span className="pdp-top-badge">
                  COMING SOON
                </span>
              ) : pdpBadge ? (
                <span className={`pdp-top-badge ${getBadgeToneClass(pdpBadge)}`}>
                  {formatBadgeDisplay(pdpBadge)}
                </span>
              ) : null}
              {activeMedia?.type === "video" ? (
                <div className="product-video-frame">
                  <video
                    ref={videoRef}
                    key={activeMedia.src}
                    autoPlay
                    muted
                    defaultMuted
                    playsInline
                    loop
                    preload="auto"
                    poster={activeMedia.poster}
                    onLoadedData={startVideo}
                    onCanPlay={startVideo}
                    onError={() => setVideoBlocked(true)}
                    onClick={startVideo}
                  >
                    <source src={activeMedia.src} type="video/mp4" />
                  </video>
                  {videoBlocked && (
                    <button className="video-play-button" onClick={startVideo} aria-label="Play product video">
                      <Play size={28} fill="currentColor" />
                    </button>
                  )}
                </div>
              ) : (
                <div className="pdp-zoom-wrap" onClick={() => setZoomImage(activeMedia?.src || fallbackImg)}>
                  <img
                    key={activeMedia?.src || active}
                    src={activeMedia?.src || fallbackImg}
                    alt={`${product.name} - View ${active + 1}`}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    onError={(e) => {
                      const src = e.currentTarget.src;
                      if (src.includes("googleusercontent.com/d/")) {
                        const id = src.split("/d/")[1]?.split("=")[0];
                        if (id && !e.currentTarget.dataset.retried) {
                          e.currentTarget.dataset.retried = "1";
                          e.currentTarget.src = `https://drive.google.com/thumbnail?id=${id}&sz=w1600`;
                          return;
                        }
                      }
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = fallbackImg;
                    }}
                  />
                </div>
              )}

              {/* CAROUSEL ARROWS */}
              {safeGallery.length > 1 && (
                <>
                  <button
                    type="button"
                    className="pdp-carousel-arrow pdp-arrow-left"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActive((prev) => (prev > 0 ? prev - 1 : safeGallery.length - 1));
                    }}
                    aria-label="Previous image"
                  >
                    <ChevronLeft size={22} />
                  </button>
                  <button
                    type="button"
                    className="pdp-carousel-arrow pdp-arrow-right"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActive((prev) => (prev < safeGallery.length - 1 ? prev + 1 : 0));
                    }}
                    aria-label="Next image"
                  >
                    <ChevronRight size={22} />
                  </button>
                </>
              )}

              {/* PAGINATION DOTS (PILL ACTIVE + CIRCLES) */}
              {safeGallery.length > 1 && (
                <div className="pdp-pagination-dots" role="tablist" aria-label="Product images">
                  {safeGallery.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      role="tab"
                      aria-selected={i === active}
                      className={`pdp-dot ${i === active ? "active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActive(i);
                      }}
                      aria-label={`Slide ${i + 1}`}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="product-details pdp-details-v4 pdp-details-v5">
          {pdpBadge && (
            <span className={`pdp-eyebrow-badge ${getBadgeToneClass(pdpBadge)}`}>
              {formatBadgeDisplay(pdpBadge)}
            </span>
          )}
          <div className="pdp-title-row">
            <h1 className="pdp-title">{product.name}</h1>
            <div className="pdp-title-actions">
              <button
                type="button"
                className={`pdp-circle-action-btn ${copiedLink ? "copied" : ""}`}
                onClick={handleShare}
                aria-label="Share product"
                title={copiedLink ? "Link copied!" : "Share product link"}
              >
                {copiedLink ? <Check size={15} /> : <Share2 size={15} />}
              </button>
              <button
                type="button"
                className={`pdp-circle-action-btn ${liked ? "liked" : ""}`}
                onClick={() => toggleWishlist(product.id)}
                aria-label={liked ? "Remove from wishlist" : "Save to wishlist"}
                title={liked ? "Saved to wishlist" : "Save to wishlist"}
              >
                <Heart size={15} fill={liked ? "#e6c69c" : "none"} color={liked ? "#e6c69c" : "currentColor"} />
              </button>
            </div>
          </div>

          {copiedLink && (
            <div className="pdp-share-toast" role="status">
              <Check size={14} /> Link copied to clipboard!
            </div>
          )}

          {/* INLINE RATING + WRITE A REVIEW ROW */}
          <div className="pdp-inline-rating-row">
            <button
              type="button"
              className="pdp-inline-rating-btn"
              onClick={() => {
                const el = document.getElementById("customer-reviews-section");
                if (el) el.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <Star size={14} fill="#dfb885" color="#dfb885" />
              {reviewStats.totalCount > 0 ? (
                <>
                  <strong className="pdp-inline-rating-val">{reviewStats.averageRating}</strong>
                  <span className="pdp-inline-rating-count">
                    ({reviewStats.totalCount} {reviewStats.totalCount === 1 ? "review" : "reviews"})
                  </span>
                </>
              ) : (
                <span className="pdp-inline-rating-count">No reviews yet</span>
              )}
            </button>
            <span className="pdp-inline-rating-sep" aria-hidden="true" />
            <button
              type="button"
              className="pdp-inline-write-btn"
              onClick={() => {
                const el = document.getElementById("customer-reviews-section");
                if (el) el.scrollIntoView({ behavior: "smooth" });
                const writeBtn = document.querySelector("#customer-reviews-section .pdp-write-review-btn");
                if (writeBtn) writeBtn.click();
              }}
            >
              <Pencil size={13} />
              <span>Write a Review</span>
            </button>
          </div>


          {/* PRICE ROW */}
          <div className="pdp-price-row">
            <strong className="pdp-price">₹{priceDisplay}</strong>
            {oldPriceDisplay && <del className="pdp-old-price">₹{oldPriceDisplay}</del>}
            {savings > 0 && (
              <span className="pdp-save-pill">Save ₹{savings.toLocaleString("en-IN")} ({discountPct}% Off)</span>
            )}
          </div>
          <div className="pdp-tax-note">Inclusive of all taxes</div>

          {/* INTERACTIVE COLOR SELECTOR */}
          {!isPolo && activeVariants.length > 0 && (
            <div className="pdp-color-section-v5">
              <div className="pdp-color-head-v5">
                <span className="pdp-color-label-v5">
                  <strong>Color:</strong>{" "}
                  <span>{activeVariant?.colorName || "Standard"}</span>
                </span>
                <span className="pdp-color-count-v5">
                  {activeVariants.length} {activeVariants.length === 1 ? "Color" : "Colors"}
                </span>
              </div>

              <div className="pdp-color-swatches-v5">
                {activeVariants.map((v) => {
                  const isSelected = v.id === activeVariant?.id || v.slug === activeVariant?.slug;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      className={`pdp-color-swatch-v5 ${isSelected ? "selected" : ""}`}
                      onClick={() => handleColorChange(v.slug)}
                      title={`${v.colorName} (${v.colorHex})`}
                      aria-label={`Select color ${v.colorName}`}
                      style={{ backgroundColor: v.colorHex || "#141414" }}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* SINGLE-ROW 4-COLUMN OFFERS CARD */}
          <div className="pdp-offers-card pdp-offers-card-v5">
            <div className="pdp-offers-grid-4">
              <div className="pdp-offer-col">
                <Truck size={18} className="pdp-offer-icon" />
                <span className="pdp-offer-sub">Free</span>
                <span className="pdp-offer-bold">Shipping</span>
              </div>
              <div className="pdp-offer-col">
                <CreditCard size={18} className="pdp-offer-icon" />
                <span className="pdp-offer-bold">5% Off</span>
                <span className="pdp-offer-sub">Online Payment</span>
              </div>
              <div className="pdp-offer-col">
                <Layers size={18} className="pdp-offer-icon" />
                <span className="pdp-offer-bold">Buy 2</span>
                <span className="pdp-offer-sub">Get 10% Off</span>
              </div>
              <div className="pdp-offer-col">
                <Gift size={18} className="pdp-offer-icon" />
                <span className="pdp-offer-bold">Buy 3</span>
                <span className="pdp-offer-sub">Get 15% Off</span>
              </div>
            </div>
            <div className="pdp-offers-auto-note">
              Auto applied on checkout
            </div>
          </div>

          {/* SIZE SELECTION */}
          <div className="pdp-size-section">
            <div className="pdp-size-head">
              <span className="pdp-size-heading">Size</span>
              <button
                type="button"
                className="pdp-size-guide-link"
                onClick={() => setShowSizeGuide(prev => !prev)}
              >
                Size Guide {showSizeGuide ? "✕" : <ArrowUpRight size={14} />}
              </button>
            </div>

            <div className="pdp-size-buttons">
              {sizes.map((s) => {
                const isEnabled = activeVariant?.sizeEnabled?.[s] !== false;
                const sQty = activeVariant?.sizeStock && typeof activeVariant.sizeStock[s] !== "undefined"
                  ? Number(activeVariant.sizeStock[s] || 0)
                  : (product?.sizeStock && typeof product.sizeStock[s] !== "undefined" ? Number(product.sizeStock[s] || 0) : null);
                const isSoldOut = !isEnabled || (sQty !== null && sQty <= 0);
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={!isEnabled}
                    className={`pdp-size-btn ${size === s ? "active" : ""} ${isSoldOut ? "sold-out" : ""} ${!isEnabled ? "disabled" : ""}`}
                    onClick={() => {
                      if (!isEnabled || isSoldOut) return;
                      setSize(s);
                      if (sQty !== null && sQty > 0 && qty > sQty) setQty(sQty);
                    }}
                    title={!isEnabled ? `Size ${s} unavailable` : isSoldOut ? `Size ${s} - Out of stock` : `Size ${s}`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>

            {/* INLINE SIZE GUIDE DIRECTLY BELOW SIZES */}
            {showSizeGuide && (
              <div className="pdp-inline-size-guide">
                <div className="pdp-inline-size-guide-header">
                  <span>{isPolo ? "SIZE GUIDE · PIMA COTTON POLO" : "SIZE GUIDE · BOXY FIT OVERSIZED"}</span>
                  <button
                    type="button"
                    className="pdp-inline-size-guide-close"
                    onClick={() => setShowSizeGuide(false)}
                    aria-label="Close size guide"
                  >
                    <X size={15} /> CLOSE
                  </button>
                </div>
                <div className="pdp-inline-size-guide-img-wrap">
                  <img
                    src={isPolo ? "/enytm-polo-size-guide.jpg?v=1" : "/enytm-size-guide.jpg?v=2"}
                    alt={isPolo ? "ENYTM Pima Cotton Polo Size Guide" : "ENYTM Boxy Fit Oversized Size Chart"}
                    className="pdp-inline-size-guide-img"
                  />
                </div>
              </div>
            )}

            {/* SIZE RECOMMENDATION & FIT DISCLAIMER */}
            <div className="pdp-model-ref-disclaimer">
              <p className="pdp-model-info">
                <strong>Size Recommendation:</strong> {sizeRecText}
              </p>
              <p className="pdp-disclaimer-info">
                <strong>Disclaimer:</strong> {disclaimerText}
              </p>
            </div>
          </div>

          {/* ACTION BAR (QUANTITY + ADD TO BAG + BUY NOW) */}
          <div className="pdp-action-bar">
            <div className="pdp-qty-control">
              <button
                type="button"
                onClick={() => setQty(Math.max(1, qty - 1))}
                aria-label="Decrease quantity"
                disabled={outOfStock || isSizeOutOfStock || qty <= 1}
              >
                <Minus size={14} />
              </button>
              <strong className="pdp-qty-num">{qty}</strong>
              <button
                type="button"
                onClick={() => setQty(Math.min(sizeStockVal, qty + 1))}
                aria-label="Increase quantity"
                disabled={outOfStock || isSizeOutOfStock || qty >= sizeStockVal}
              >
                <Plus size={14} />
              </button>
            </div>

            <button
              type="button"
              className="pdp-add-btn"
              onClick={add}
              disabled={outOfStock || isSizeOutOfStock}
            >
              {added ? (
                <>
                  <CheckCircle size={17} /> Added!
                </>
              ) : (
                <>
                  <ShoppingBag size={17} /> Add to Bag
                </>
              )}
            </button>

            <button
              type="button"
              className="pdp-buy-btn"
              onClick={buyNow}
              disabled={outOfStock || isSizeOutOfStock}
            >
              Buy Now <ArrowRight size={16} />
            </button>
          </div>

          {added && (
            <div className="detail-added">
              <CheckCircle size={15} />
              <span>Added {qty} × {product.name} (Size {size}) to your bag</span>
              <Link to="/cart">VIEW BAG →</Link>
            </div>
          )}

          {/* EXPANDABLE ACCORDIONS */}
          <div className="product-accordions">
            <details>
              <summary>
                <span className="acc-title">PRODUCT DETAILS</span>
                <ChevronDown size={16} className="acc-chevron" />
              </summary>
              <div className="acc-content">
                <p>{product.description || "Crafted for comfort and daily wear with an architectural cut and clean finishes."}</p>
                <div className="product-specs-banner-wrap">
                  <img
                    src={isPolo ? "/enytm-polo-specs.jpg?v=1" : "/enytm-product-specs.jpg?v=2"}
                    alt={isPolo ? "ENYTM Pima Cotton Polo - 260 GSM Heavyweight Specifications & Care Instructions" : "ENYTM Boxy Fit Oversized T-Shirt - 240 GSM Heavyweight Fabric & Specifications"}
                    className="product-specs-banner-img"
                    loading="lazy"
                  />
                </div>
              </div>
            </details>

            <details>
              <summary>
                <span className="acc-title">SHIPPING & RETURNS</span>
                <ChevronDown size={16} className="acc-chevron" />
              </summary>
              <div className="acc-content">
                <div className="acc-notice-box">
                  <strong>PRE-ORDER PRODUCTION & DISPATCH TIMELINE</strong>
                  <p>Please keep in mind that this is a Pre Order. Pre Order production may take up to 2.5 weeks to complete.</p>
                  <p>Once your order is ready we will inform you and dispatch it immediately.</p>
                  <p>After dispatch delivery may take an additional 7 to 10 days depending on the courier service.</p>
                  <p className="tiny-muted">Our Pre Order batch is being produced first while the regular drop will launch separately. Please place your Pre Order only if you are comfortable with this production timeline.</p>
                </div>

                <div className="acc-shipping-rates">
                  <h4>DISPATCH & DELIVERY</h4>
                  <p>• <b>Free Shipping:</b> Enjoy 100% free delivery across all serviceable pincodes in India on every order.</p>
                  <p>• <b>In-Stock Pieces:</b> Dispatched within 24–48 business hours with live SMS/email tracking.</p>
                </div>

                <div className="acc-damaged-box">
                  <div className="damaged-header"><AlertCircle size={15} /> <b>DAMAGED, DEFECTIVE, OR INCORRECT ITEMS</b></div>
                  <p className="verbatim-quote">“If you receive an item that is damaged, defective, or different from what you ordered, please contact ENYTM APPARELS within 24 hours of delivery. Please include your order number and clear photographs of the issue so we can assist you promptly.”</p>
                </div>

                <p className="returns-term">Returns & size exchanges are accepted within 48 hours of delivery for unused items with original tags intact.</p>
              </div>
            </details>

            <details>
              <summary>
                <span className="acc-title">REFUND POLICY</span>
                <ChevronDown size={16} className="acc-chevron" />
              </summary>
              <div className="acc-content">
                <p>Once the returned item reaches us and passes our quality inspection, we will process the refund within 3–5 business days.</p>
                <div className="acc-refund-methods">
                  <div>
                    <b>Prepaid Orders:</b>
                    <p>The refund will be sent to the original payment method (Cards, UPI, NetBanking).</p>
                  </div>
                  <div>
                    <b>Cash on Delivery Orders:</b>
                    <p>Refunds for returned COD orders will be processed through UPI or bank transfer. Our team will contact you for your bank/UPI details.</p>
                  </div>
                </div>
                <p className="tiny-muted">Please note that your bank or payment provider may take additional time to reflect the refund after it has been processed.</p>
                <div className="exclusions-block">
                  <b>ITEMS NOT ELIGIBLE FOR RETURN OR EXCHANGE:</b>
                  <ul>
                    <li>Items that have been worn or used.</li>
                    <li>Items that have been washed.</li>
                    <li>Items that have been altered.</li>
                    <li>Items damaged after delivery.</li>
                    <li>Items returned without their original tags.</li>
                  </ul>
                </div>
              </div>
            </details>

            <details>
              <summary>
                <span className="acc-title">PRIVACY & PRE-ORDER PAYMENT TERMS</span>
                <ChevronDown size={16} className="acc-chevron" />
              </summary>
              <div className="acc-content">
                <div className="acc-preorder-terms">
                  <h4>PAYMENT & PRE-ORDER OPTIONS</h4>
                  <p><b>1. Online Payment (Prepaid):</b> Pay 100% online at checkout to unlock an <b>instant extra 5% discount</b>. Zero balance due on delivery.</p>
                  <p><b>2. Cash on Delivery (COD):</b> Pay the full order amount in cash or UPI upon delivery (an additional <b>₹99 COD handling charge</b> applies).</p>
                  <p>If you change your mind, you may cancel your order within 24 hours of payment and receive a 100% full refund.</p>
                  <p>After 24 hours, custom manufacturing begins specifically against your booking.</p>
                </div>
                <hr className="acc-divider" />
                <div className="acc-privacy-summary">
                  <h4>WEBSITE PRIVACY POLICY</h4>
                  <p>At ENYTM APPARELS, we respect your privacy and protect your personal information. We never sell, rent, or trade your data to third parties. All transactions are processed through encrypted 256-bit bank-grade Razorpay payment gateways.</p>
                  <Link to="/privacy-policy" className="policy-link-inline">Read full Privacy Policy →</Link>
                </div>
              </div>
            </details>
          </div>
        </section>
      </main>

      {/* CUSTOMER REVIEWS & RATINGS SECTION (Amazon / Flipkart / Myntra Style) */}
      <ProductReviewsSection
        productId={product.id}
        productName={product.name}
        productImage={product.image || product.images?.[0]}
        onStatsLoaded={(newStats) => setReviewStats(newStats)}
      />

      {/* RECOMMENDATIONS SECTION BELOW THE PRODUCT */}
      {recommendations.length > 0 && (
        <section className="section related-products">
          <div className="section-head">
            <div>
              <p className="eyebrow">CURATED FOR YOU · COMPLETE THE ROTATION</p>
              <h2>YOU MAY ALSO LIKE</h2>
            </div>
            <Link className="text-link" to="/shop">
              VIEW ALL PIECES <ArrowRight size={14} />
            </Link>
          </div>
          <div className="product-grid related-products-grid">
            {recommendations.map((item, idx) => (
              <ProductCard key={`rec-${item.id}-${idx}`} product={item} />
            ))}
          </div>
        </section>
      )}


      {/* LIGHTBOX MODAL */}
      {zoomImage && (
        <div className="modal-backdrop lightbox-backdrop" onClick={() => setZoomImage(null)}>
          <button className="lightbox-close" onClick={() => setZoomImage(null)} aria-label="Close image zoom">
            <X size={24} />
          </button>
          <div className="lightbox-content" onClick={e => e.stopPropagation()}>
            <img src={zoomImage} alt="Product zoom inspection" />
            <span className="lightbox-caption">{product.name} — Fabric & Finishing Inspection</span>
          </div>
        </div>
      )}
    </div>
  );
}

function Auth({ register = false }) {
  const nav = useNavigate();
  const initialAuthForm = { name: "", email: "", phone: "", password: "", whatsappOptIn: true, emailOptIn: true };
  const [form, setForm] = useState(initialAuthForm);
  const [otp, setOtp] = useState({ email: "" });
  const [challengeId, setChallengeId] = useState("");
  const [step, setStep] = useState(register ? "details" : "login");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotStep, setForgotStep] = useState("email");
  const [forgotChallengeId, setForgotChallengeId] = useState("");
  const [forgotOtp, setForgotOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [forgotMessage, setForgotMessage] = useState("");
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showGoogleDevModal, setShowGoogleDevModal] = useState(false);
  const [devGoogleEmail, setDevGoogleEmail] = useState("user@gmail.com");
  const [devGoogleName, setDevGoogleName] = useState("Google User");

  const resetAuthFormData = () => {
    setForm(initialAuthForm);
    setOtp({ email: "" });
    setForgotOtp("");
    setNewPassword("");
    setShowPassword(false);
    setShowNewPassword(false);
  };

  const showAuthError = (msg) => {
    setError(msg);
    resetAuthFormData();
  };

  useEffect(() => {
    setStep(register ? "details" : "login");
    setError("");
    setSending(false);
    setSeconds(0);
    setForgotMode(false);
    setForgotStep("email");
    setForgotMessage("");
    resetAuthFormData();
  }, [register]);

  useEffect(() => {
    if (!seconds) return;
    const t = setInterval(() => setSeconds(v => v - 1), 1000);
    return () => clearInterval(t);
  }, [seconds]);

  const update = (key, value) => setForm(f => ({ ...f, [key]: value }));

  const handleGoogleAuthSuccess = async (googlePayload) => {
    setGoogleLoading(true);
    setError("");
    try {
      const data = await api("/auth/google", {
        method: "POST",
        body: JSON.stringify(googlePayload)
      });
      if (!data?.token) throw new Error("Authentication failed: no session token returned.");
      localStorage.setItem("enytm-token", data.token);
      localStorage.setItem("enytm-user", JSON.stringify(data.user || {}));
      window.dispatchEvent(new Event("enytm:auth_change"));
      const redirect = sessionStorage.getItem("enytm-after-login") || "/";
      sessionStorage.removeItem("enytm-after-login");
      nav(redirect, { replace: true });
    } catch (err) {
      showAuthError(err.message || "Google sign-in failed. Please try again.");
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleClick = () => {
    const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || "992592766204-s8s7l9gjc5n4m1qbtj5h2hcm7n410342.apps.googleusercontent.com";
    if (googleClientId && window.google?.accounts?.oauth2) {
      try {
        const client = window.google.accounts.oauth2.initTokenClient({
          client_id: googleClientId,
          scope: "email profile openid",
          callback: async (tokenResponse) => {
            if (tokenResponse?.access_token) {
              setGoogleLoading(true);
              try {
                const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
                  headers: { Authorization: `Bearer ${tokenResponse.access_token}` }
                });
                const profile = await userInfoRes.json();
                await handleGoogleAuthSuccess({
                  email: profile.email,
                  name: profile.name,
                  picture: profile.picture,
                  googleId: profile.sub
                });
              } catch {
                setError("Could not retrieve Google profile.");
                setGoogleLoading(false);
              }
            }
          }
        });
        client.requestAccessToken();
        return;
      } catch (e) {
        console.warn("GIS token client error:", e);
      }
    }

    if (googleClientId && window.google?.accounts?.id) {
      try {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: (res) => handleGoogleAuthSuccess({ credential: res.credential }),
          auto_select: false
        });
        window.google.accounts.id.prompt();
        return;
      } catch (e) {
        console.warn("GIS prompt error:", e);
      }
    }

    setShowGoogleDevModal(true);
  };

  const sendOtp = async e => {
    e.preventDefault();
    setError("");
    setSending(true);
    try {
      const data = await api("/auth/register/send-otp", { method: "POST", body: JSON.stringify(form) });
      setChallengeId(data.challengeId);
      setStep("otp");
      setSeconds(60);
    } catch (err) {
      showAuthError(err.message || "Could not send OTP.");
    } finally {
      setSending(false);
    }
  };

  const verifyAndCreate = async e => {
    e.preventDefault();
    setError("");
    setSending(true);
    try {
      const data = await api("/auth/register/verify-otp", { method: "POST", body: JSON.stringify({ emailOtp: otp.email, challengeId, whatsappOptIn: form.whatsappOptIn, emailOptIn: form.emailOptIn }) });
      localStorage.setItem("enytm-token", data.token);
      localStorage.setItem("enytm-user", JSON.stringify(data.user));
      window.dispatchEvent(new Event("enytm:auth_change"));
      const redirect = sessionStorage.getItem("enytm-after-login") || "/";
      sessionStorage.removeItem("enytm-after-login");
      nav(redirect);
    } catch (err) {
      showAuthError(err.message || "Verification failed.");
    } finally {
      setSending(false);
    }
  };

  const sendForgotOtp = async e => {
    e.preventDefault();
    setError("");
    setForgotMessage("");
    setSending(true);
    try {
      const targetEmail = String(form.email || "").trim().toLowerCase();
      if (!targetEmail) throw new Error("Please enter your email address.");
      const data = await api("/auth/password-reset/send-otp", { method: "POST", body: JSON.stringify({ email: targetEmail }) });
      setForgotChallengeId(data.challengeId || "");
      setForgotStep("confirm");
      setSeconds(60);
      setForgotMessage(data.message || "Reset code sent to your email.");
    } catch (err) {
      showAuthError(err.message || "Could not request password reset.");
    } finally {
      setSending(false);
    }
  };

  const confirmPasswordReset = async e => {
    e.preventDefault();
    setError("");
    setSending(true);
    try {
      if (newPassword.length < 8) throw new Error("Password must be at least 8 characters long.");
      const data = await api("/auth/password-reset/confirm", { method: "POST", body: JSON.stringify({ challengeId: forgotChallengeId, otp: forgotOtp.trim(), password: newPassword }) });
      setForgotMessage(data?.message || "Password updated successfully!");
      setForgotStep("done");
    } catch (err) {
      showAuthError(err.message || "Failed to reset password. Please check the code.");
    } finally {
      setSending(false);
    }
  };

  const login = async e => {
    e.preventDefault();
    setError("");
    setSending(true);
    try {
      const data = await api("/auth/login", { method: "POST", body: JSON.stringify({ email: String(form.email).trim().toLowerCase(), password: form.password }) });
      if (!data?.token) throw new Error("Login succeeded but no session token was returned.");
      if (data.isAdmin && data.adminToken) {
        localStorage.setItem("enytm-admin", data.adminToken);
        localStorage.setItem("enytm-token", data.token);
        localStorage.setItem("enytm-user", JSON.stringify(data.user || {}));
        window.dispatchEvent(new Event("enytm:auth_change"));
        nav("/admin", { replace: true });
        return;
      }
      localStorage.setItem("enytm-token", data.token);
      localStorage.setItem("enytm-user", JSON.stringify(data.user || {}));
      window.dispatchEvent(new Event("enytm:auth_change"));
      const redirect = sessionStorage.getItem("enytm-after-login") || "/";
      sessionStorage.removeItem("enytm-after-login");
      nav(redirect, { replace: true });
    } catch (err) {
      showAuthError(err.message || "Login failed. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const errorBanner = error ? (
    <div className="error auth-error" role="alert" style={{ marginTop: "4px", marginBottom: "4px" }}>
      {error}
    </div>
  ) : null;

  return (
    <main className="auth-page">
      <div className="auth-card">
        <p className="eyebrow">ENYTM MEMBERS</p>
        <h1>
          {forgotMode
            ? "RESET PASSWORD"
            : register
              ? (step === "otp" ? "VERIFY YOUR DETAILS" : "CREATE ACCOUNT")
              : "WELCOME BACK"}
        </h1>
        <p className="muted">
          {forgotMode
            ? (forgotStep === "confirm"
              ? "Enter the 6-digit reset code sent to your email and your new password."
              : forgotStep === "done"
                ? "Your password has been reset. You can now log in with your new credentials."
                : "Enter your registered email address to receive a verification code.")
            : register
              ? (step === "otp"
                ? "Enter the 6-digit verification code sent to your email address."
                : "Create an account for faster checkout, order history and saved products.")
              : "Login to continue to your ENYTM account."}
        </p>

        {!forgotMode && step !== "otp" && (
          <div className="google-auth-section">
            <button
              type="button"
              className="google-auth-btn"
              onClick={handleGoogleClick}
              disabled={googleLoading}
            >
              <svg className="google-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.27 21.43 7.35 24 12 24z" />
                <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.17 0 9.99 0 12s.45 3.83 1.25 5.42l4.03-3.15z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.27 2.57 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
              </svg>
              <span>{googleLoading ? "CONNECTING TO GOOGLE..." : "CONTINUE WITH GOOGLE"}</span>
            </button>
            <div className="auth-divider">
              <span>OR CONTINUE WITH EMAIL</span>
            </div>
          </div>
        )}

        {register && step !== "otp" && (
          <form className="auth-form" onSubmit={sendOtp}>
            <input className="auth-input" required autoComplete="name" placeholder="Full name" value={form.name} onChange={e => update("name", e.target.value)} />
            <input className="auth-input" required type="email" inputMode="email" autoComplete="email" placeholder="Email address" value={form.email} onChange={e => update("email", e.target.value)} />
            <input className="auth-input" required inputMode="tel" autoComplete="tel" placeholder="Contact number" value={form.phone} onChange={e => update("phone", e.target.value.replace(/\D/g, "").slice(-10))} />
            <div className="password-field auth-password-field">
              <input className="auth-input" required minLength="6" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="Password (min 6 chars)" value={form.password} onChange={e => update("password", e.target.value)} />
              <button type="button" className="auth-password-toggle" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"} title={showPassword ? "Hide password" : "Show password"}>
                {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
            {errorBanner}
            <label className="check auth-check">
              <input type="checkbox" checked={form.whatsappOptIn} onChange={e => update("whatsappOptIn", e.target.checked)} />
              <span>Receive order updates on WhatsApp.</span>
            </label>
            <label className="check auth-check">
              <input type="checkbox" checked={form.emailOptIn} onChange={e => update("emailOptIn", e.target.checked)} />
              <span>Receive useful ENYTM email updates.</span>
            </label>
            <button disabled={sending} className="btn primary full auth-submit-btn">
              {sending ? "SENDING OTP..." : "CONTINUE WITH OTP"} <ArrowRight size={17} />
            </button>
          </form>
        )}

        {register && step === "otp" && (
          <form className="auth-form" onSubmit={verifyAndCreate}>
            <div className="otp-note">Enter the 6-digit code sent to your email. Your account will be created after the code is verified.</div>
            <input className="auth-input auth-otp-input" required inputMode="numeric" maxLength="6" pattern="[0-9]{6}" placeholder="Email OTP — 6 digits" value={otp.email} onChange={e => setOtp(o => ({ ...o, email: e.target.value.replace(/\D/g, "").slice(0, 6) }))} />
            {errorBanner}
            <button disabled={sending} className="btn primary full auth-submit-btn">
              {sending ? "VERIFYING..." : "VERIFY & CREATE ACCOUNT"} <CheckCircle size={17} />
            </button>
            <button type="button" disabled={sending || seconds > 0} className="btn outline full auth-secondary-btn" onClick={sendOtp}>
              {seconds ? `RESEND OTP IN ${seconds}s` : "RESEND OTP"}
            </button>
            <button type="button" className="text-link" onClick={() => { setStep("details"); setError("") }}>
              ← Change email or contact number
            </button>
          </form>
        )}

        {!register && !forgotMode && (
          <form className="auth-form" onSubmit={login}>
            <input className="auth-input" required type="email" inputMode="email" autoComplete="email" placeholder="Email address" value={form.email} onChange={e => update("email", e.target.value)} />
            <div className="password-field auth-password-field">
              <input className="auth-input" required minLength="6" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Password" value={form.password} onChange={e => update("password", e.target.value)} />
              <button type="button" className="auth-password-toggle" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"} title={showPassword ? "Hide password" : "Show password"}>
                {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
            {errorBanner}
            <div className="auth-forgot-row">
              <button type="button" className="text-link" onClick={() => { setForgotMode(true); setForgotStep("email"); setError(""); setForgotMessage("") }}>
                Forgot password?
              </button>
            </div>
            <button disabled={sending} className="btn primary full auth-submit-btn">
              {sending ? "LOGGING IN..." : "LOGIN"} <ArrowRight size={17} />
            </button>
          </form>
        )}

        {!register && forgotMode && forgotStep === "email" && (
          <form className="auth-form" onSubmit={sendForgotOtp}>
            <input className="auth-input" required type="email" inputMode="email" autoComplete="email" placeholder="Registered email address" value={form.email} onChange={e => update("email", e.target.value)} />
            {errorBanner}
            <button disabled={sending} className="btn primary full auth-submit-btn">
              {sending ? "SENDING CODE..." : "SEND RESET CODE"} <ArrowRight size={17} />
            </button>
            <button type="button" className="text-link" onClick={() => { setForgotMode(false); setForgotStep("email"); setError(""); setForgotMessage("") }}>
              ← Back to login
            </button>
          </form>
        )}

        {!register && forgotMode && forgotStep === "confirm" && (
          <form className="auth-form" onSubmit={confirmPasswordReset}>
            {forgotMessage && <div className="lookup-message success">{forgotMessage}</div>}
            <input className="auth-input auth-otp-input" required inputMode="numeric" maxLength="6" pattern="[0-9]{6}" placeholder="Reset code — 6 digits" value={forgotOtp} onChange={e => setForgotOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} />
            <div className="password-field auth-password-field">
              <input className="auth-input" required minLength="8" type={showNewPassword ? "text" : "password"} autoComplete="new-password" placeholder="New password (min 8 chars)" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
              <button type="button" className="auth-password-toggle" onClick={() => setShowNewPassword(v => !v)} aria-label={showNewPassword ? "Hide password" : "Show password"} title={showNewPassword ? "Hide password" : "Show password"}>
                {showNewPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
            {errorBanner}
            <button disabled={sending} className="btn primary full auth-submit-btn">
              {sending ? "UPDATING..." : "UPDATE PASSWORD"} <CheckCircle size={17} />
            </button>
            <button type="button" disabled={sending || seconds > 0} className="btn outline full auth-secondary-btn" onClick={sendForgotOtp}>
              {seconds ? `RESEND CODE IN ${seconds}s` : "RESEND CODE"}
            </button>
            <button type="button" className="text-link" onClick={() => { setForgotMode(false); setForgotStep("email"); setError(""); setForgotMessage("") }}>
              ← Back to login
            </button>
          </form>
        )}

        {!register && forgotMode && forgotStep === "done" && (
          <div className="auth-form">
            <div className="lookup-message success">{forgotMessage || "Password updated successfully!"}</div>
            <button type="button" className="btn primary full auth-submit-btn" onClick={() => { setForgotMode(false); setForgotStep("email"); setError(""); setForgotMessage("") }}>
              CONTINUE TO LOGIN <ArrowRight size={17} />
            </button>
          </div>
        )}

        {register ? (
          <p className="auth-switch">Already have an account? <Link to="/login">Login</Link></p>
        ) : (
          <p className="auth-switch">New to ENYTM? <Link to="/register">Create an account</Link></p>
        )}
      </div>

      {showGoogleDevModal && (
        <div className="modal-backdrop" onClick={() => setShowGoogleDevModal(false)}>
          <div className="modal-card google-dev-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>CONTINUE WITH GOOGLE</h3>
              <button type="button" className="icon-btn" onClick={() => setShowGoogleDevModal(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <p className="muted" style={{ fontSize: "12px", lineHeight: "1.5", margin: "10px 0 16px" }}>
              To enable live Google Sign-In, add your <code>VITE_GOOGLE_CLIENT_ID</code> to <code>.env</code>. You can test instant Google authentication below:
            </p>
            <div className="auth-form" style={{ gap: "12px" }}>
              <input
                className="auth-input"
                type="email"
                placeholder="Google Email address"
                value={devGoogleEmail}
                onChange={e => setDevGoogleEmail(e.target.value)}
              />
              <input
                className="auth-input"
                placeholder="Full name"
                value={devGoogleName}
                onChange={e => setDevGoogleName(e.target.value)}
              />
              <button
                type="button"
                disabled={googleLoading || !devGoogleEmail}
                className="btn primary full auth-submit-btn"
                onClick={() => {
                  setShowGoogleDevModal(false);
                  handleGoogleAuthSuccess({ email: devGoogleEmail, name: devGoogleName });
                }}
              >
                {googleLoading ? "SIGNING IN..." : "CONTINUE WITH GOOGLE ACCOUNT"} <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="btn outline full auth-secondary-btn"
                onClick={() => setShowGoogleDevModal(false)}
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

const INDIAN_STATES_AND_UTS = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
];

const INDIAN_CITIES_BY_STATE = {
  "Andhra Pradesh": ["Visakhapatnam", "Vijayawada", "Guntur", "Nellore", "Kurnool", "Rajahmundry", "Tirupati", "Kakinada", "Kadapa", "Anantapur", "Eluru", "Ongole"],
  "Arunachal Pradesh": ["Itanagar", "Naharlagun", "Pasighat", "Tawang", "Ziro", "Bomdila"],
  "Assam": ["Guwahati", "Silchar", "Dibrugarh", "Jorhat", "Nagaon", "Tinsukia", "Tezpur", "Bongaigaon"],
  "Bihar": ["Patna", "Gaya", "Bhagalpur", "Muzaffarpur", "Purnia", "Darbhanga", "Arrah", "Begusarai", "Katihar", "Munger", "Chhapra"],
  "Chhattisgarh": ["Raipur", "Bhilai", "Bilaspur", "Korba", "Durg", "Rajnandgaon", "Jagdalpur", "Raigarh", "Ambikapur"],
  "Goa": ["Panaji", "Margao", "Vasco da Gama", "Mapusa", "Ponda", "Calangute"],
  "Gujarat": ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Bhavnagar", "Jamnagar", "Gandhinagar", "Junagadh", "Anand", "Navsari", "Morbi", "Bharuch", "Vapi"],
  "Haryana": ["Gurugram", "Faridabad", "Panipat", "Ambala", "Karnal", "Hisar", "Rohtak", "Sonipat", "Panchkula", "Yamunanagar", "Rewari"],
  "Himachal Pradesh": ["Shimla", "Manali", "Dharamshala", "Solan", "Mandi", "Kullu", "Palampur", "Baddi"],
  "Jharkhand": ["Ranchi", "Jamshedpur", "Dhanbad", "Bokaro", "Deoghar", "Hazaribagh", "Giridih"],
  "Karnataka": ["Bengaluru", "Mysuru", "Mangaluru", "Hubballi", "Dharwad", "Belagavi", "Kalaburagi", "Davanagere", "Ballari", "Shivamogga", "Tumakuru", "Udupi"],
  "Kerala": ["Kochi", "Thiruvananthapuram", "Kozhikode", "Thrissur", "Kollam", "Kannur", "Alappuzha", "Palakkad", "Kottayam", "Malappuram"],
  "Madhya Pradesh": ["Indore", "Bhopal", "Jabalpur", "Gwalior", "Ujjain", "Sagar", "Dewas", "Satna", "Ratlam", "Rewa", "Singrauli"],
  "Maharashtra": ["Mumbai", "Pune", "Nagpur", "Nashik", "Thane", "Chhatrapati Sambhajinagar", "Aurangabad", "Solapur", "Kolhapur", "Amravati", "Navi Mumbai", "Kalyan", "Dombivli", "Vasai-Virar", "Pimpri-Chinchwad", "Nanded", "Sangli", "Jalgaon", "Akola", "Latur", "Dhule", "Ahmednagar", "Chandrapur", "Parbhani", "Satara", "Ratnagiri", "Wardha", "Yavatmal", "Panvel", "Baramati", "Lonavala", "Alibag", "Karad", "Ichalkaranji", "Miraj", "Buldhana", "Gondia", "Beed"],
  "Manipur": ["Imphal", "Thoubal", "Bishnupur", "Churachandpur", "Ukhrul"],
  "Meghalaya": ["Shillong", "Tura", "Jowai", "Nongstoin"],
  "Mizoram": ["Aizawl", "Lunglei", "Champhai", "Serchhip"],
  "Nagaland": ["Kohima", "Dimapur", "Mokokchung", "Tuensang"],
  "Odisha": ["Bhubaneswar", "Cuttack", "Rourkela", "Berhampur", "Sambalpur", "Puri", "Balasore", "Bhadrak"],
  "Punjab": ["Ludhiana", "Amritsar", "Jalandhar", "Patiala", "Bathinda", "Mohali", "Pathankot", "Hoshiarpur", "Moga"],
  "Rajasthan": ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Bikaner", "Ajmer", "Bhilwara", "Alwar", "Sikar", "Bharatpur", "Sri Ganganagar"],
  "Sikkim": ["Gangtok", "Namchi", "Gyalshing", "Mangan"],
  "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem", "Tirunelveli", "Erode", "Vellore", "Thoothukudi", "Thanjavur", "Hosur"],
  "Telangana": ["Hyderabad", "Warangal", "Nizamabad", "Karimnagar", "Khammam", "Ramagundam", "Mahbubnagar", "Secunderabad"],
  "Tripura": ["Agartala", "Udaipur", "Dharmanagar", "Kailashahar"],
  "Uttar Pradesh": ["Lucknow", "Kanpur", "Noida", "Greater Noida", "Ghaziabad", "Varanasi", "Agra", "Prayagraj", "Meerut", "Bareilly", "Aligarh", "Moradabad", "Gorakhpur", "Jhansi", "Mathura", "Ayodhya"],
  "Uttarakhand": ["Dehradun", "Haridwar", "Roorkee", "Haldwani", "Nainital", "Rishikesh", "Kashipur", "Rudrapur"],
  "West Bengal": ["Kolkata", "Howrah", "Siliguri", "Durgapur", "Asansol", "Kharagpur", "Bardhaman", "Malda", "Darjeeling"],
  "Andaman and Nicobar Islands": ["Port Blair", "Diglipur", "Car Nicobar"],
  "Chandigarh": ["Chandigarh"],
  "Dadra and Nagar Haveli and Daman and Diu": ["Daman", "Diu", "Silvassa"],
  "Delhi": ["New Delhi", "Delhi", "Dwarka", "Rohini", "Saket", "Karol Bagh"],
  "Jammu and Kashmir": ["Srinagar", "Jammu", "Anantnag", "Baramulla", "Udhampur", "Kathua"],
  "Ladakh": ["Leh", "Kargil"],
  "Lakshadweep": ["Kavaratti", "Agatti", "Minicoy"],
  "Puducherry": ["Puducherry", "Karaikal", "Mahe", "Yanam"],
};

const ALL_INDIAN_CITIES = Array.from(new Set(Object.values(INDIAN_CITIES_BY_STATE).flat()));
const CITY_TO_STATE_MAP = Object.entries(INDIAN_CITIES_BY_STATE).reduce((acc, [st, cities]) => {
  cities.forEach((c) => {
    const key = c.toLowerCase();
    if (!acc[key]) acc[key] = st;
  });
  return acc;
}, {});

function filterRankedOptions(list, rawQuery) {
  const query = String(rawQuery || "").trim().toLowerCase();
  if (!query) return list;
  const startsWith = [];
  const wordStartsWith = [];
  const contains = [];
  for (const item of list) {
    const lower = item.toLowerCase();
    if (lower.startsWith(query)) {
      startsWith.push(item);
    } else if (lower.split(/\s+/).some((w) => w.startsWith(query))) {
      wordStartsWith.push(item);
    } else if (lower.includes(query)) {
      contains.push(item);
    }
  }
  return [...startsWith, ...wordStartsWith, ...contains];
}

function AutocompleteInput({
  id,
  value,
  options,
  onChange,
  onSelectOption,
  onBlur,
  placeholder,
  required = true,
  minLength = 2,
  title,
}) {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const wrapRef = useRef(null);

  useEffect(() => {
    setHighlightIdx(0);
  }, [value, options.length]);

  useEffect(() => {
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, []);

  const selectItem = (item) => {
    onChange(item);
    setOpen(false);
    if (onSelectOption) onSelectOption(item);
  };

  return (
    <div className="state-autocomplete-wrap" ref={wrapRef}>
      <input
        id={id}
        required={required}
        minLength={minLength}
        pattern=".*\S.*"
        title={title}
        autoComplete="off"
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-autocomplete="list"
        placeholder={placeholder}
        value={value || ""}
        onFocus={() => setOpen(true)}
        onBlur={(e) => {
          if (onBlur) onBlur(e);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            setOpen(true);
            return;
          }
          if (!open || !options.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlightIdx((i) => (i + 1) % options.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlightIdx((i) => (i - 1 + options.length) % options.length);
          } else if (e.key === "Enter") {
            const picked = options[highlightIdx];
            if (picked) {
              e.preventDefault();
              selectItem(picked);
            }
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open && options.length > 0 && (
        <ul className="state-autocomplete-menu" role="listbox">
          {options.map((item, idx) => (
            <li
              key={item}
              role="option"
              aria-selected={idx === highlightIdx}
              className={`state-autocomplete-option ${idx === highlightIdx ? "active" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault();
                selectItem(item);
              }}
              onClick={() => selectItem(item)}
            >
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StateAutocompleteInput({ id, value, onChange, placeholder = "State *", required = true }) {
  const suggestions = useMemo(() => filterRankedOptions(INDIAN_STATES_AND_UTS, value), [value]);
  return (
    <AutocompleteInput
      id={id}
      value={value}
      options={suggestions}
      onChange={onChange}
      placeholder={placeholder}
      required={required}
    />
  );
}

function CityAutocompleteInput({
  id,
  value,
  stateValue,
  onChange,
  onSelectCity,
  onBlur,
  placeholder = "City *",
  required = true,
  title = "Please enter your city",
}) {
  const suggestions = useMemo(() => {
    const matchedState = INDIAN_STATES_AND_UTS.find(
      (s) => s.toLowerCase() === String(stateValue || "").trim().toLowerCase()
    );
    const stateCities = matchedState ? (INDIAN_CITIES_BY_STATE[matchedState] || []) : [];
    const query = String(value || "").trim();
    if (matchedState && !query) return stateCities;
    if (matchedState && stateCities.length) {
      const inState = filterRankedOptions(stateCities, query);
      const inStateSet = new Set(inState.map((c) => c.toLowerCase()));
      const rest = filterRankedOptions(
        ALL_INDIAN_CITIES.filter((c) => !inStateSet.has(c.toLowerCase())),
        query
      );
      return [...inState, ...rest].slice(0, 40);
    }
    return filterRankedOptions(ALL_INDIAN_CITIES, query).slice(0, 40);
  }, [value, stateValue]);

  return (
    <AutocompleteInput
      id={id}
      value={value}
      options={suggestions}
      onChange={onChange}
      onSelectOption={(chosen) => {
        const inferredState = CITY_TO_STATE_MAP[String(chosen || "").toLowerCase()] || "";
        if (onSelectCity) onSelectCity(chosen, inferredState);
      }}
      onBlur={onBlur}
      placeholder={placeholder}
      required={required}
      title={title}
    />
  );
}

function AddressLookupFields({ form, setForm, setError, compact = false }) {
  const [cityOptions, setCityOptions] = useState([]);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [pincodeBusy, setPincodeBusy] = useState(false);
  const [lookupMessage, setLookupMessage] = useState("");
  const cityTimer = useRef(null);
  const update = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const lookupPincode = async value => {
    const pin = String(value || "").replace(/\D/g, "").slice(0, 6);
    update("pincode", pin); setLookupMessage("");
    if (pin.length !== 6) return;
    setPincodeBusy(true);
    try {
      const d = await api(`/pincode/${pin}`);
      if (!d.valid) throw new Error(d.message || "Pincode not found. Enter the city and choose a PIN.");
      setForm(f => ({ ...f, pincode: pin, city: d.city || d.district || f.city, state: d.state || f.state, district: d.district || "", postOffice: d.postOffice || "" }));
      setLookupMessage(`✓ ${d.city || d.district || "Location found"}${d.state ? `, ${d.state}` : ""}`);
    } catch (e) { setLookupMessage(e.message || "Could not find this pincode. You can enter city/state manually."); }
    finally { setPincodeBusy(false); }
  };
  const lookupCity = async (overrideCity = null) => {
    const city = String(typeof overrideCity === "string" ? overrideCity : form.city || "").trim();
    if (city.length < 2) { setLookupMessage("Enter a city name first."); return; }
    setLookupBusy(true); setLookupMessage("");
    try {
      const d = await api(`/pincode/city/${encodeURIComponent(city)}`);
      const list = Array.isArray(d.pincodes) ? d.pincodes : [];
      setCityOptions(list);
      if (list.length === 1) { await lookupPincode(list[0].pincode); }
      else if (list.length > 1) { setLookupMessage(`${list.length} PIN codes found. Choose your locality below.`); }
      else setLookupMessage("No PIN codes found. Check the city spelling or enter your PIN code manually.");
    } catch (e) { setLookupMessage(e.message || "PIN lookup is temporarily unavailable. Try again in a moment."); }
    finally { setLookupBusy(false); }
  };
  useEffect(() => () => { if (cityTimer.current) clearTimeout(cityTimer.current) }, []);
  return <>
    <div className="checkout-field">
      <label htmlFor="checkout-name">FULL NAME <span className="req-star" aria-hidden="true">*</span></label>
      <input
        id="checkout-name"
        required
        minLength={2}
        pattern=".*\S.*"
        title="Please enter your full name"
        autoComplete="name"
        placeholder="Full name *"
        value={form.name || ""}
        onChange={e => update("name", e.target.value)}
      />
    </div>
    <div className="checkout-field">
      <label htmlFor="checkout-phone">PHONE NUMBER <span className="req-star" aria-hidden="true">*</span></label>
      <input
        id="checkout-phone"
        required
        type="tel"
        inputMode="numeric"
        minLength={10}
        maxLength={10}
        pattern="[0-9]{10}"
        title="Please enter a valid 10-digit phone number"
        autoComplete="tel-national"
        placeholder="10-digit Phone number *"
        value={form.phone || ""}
        onChange={e => update("phone", e.target.value.replace(/\D/g, "").slice(-10))}
      />
    </div>
    <div className="checkout-field">
      <label htmlFor="checkout-state">STATE <span className="req-star" aria-hidden="true">*</span></label>
      <StateAutocompleteInput
        id="checkout-state"
        required
        placeholder="State *"
        value={form.state || ""}
        onChange={(val) => update("state", val)}
      />
    </div>
    <div className="checkout-field">
      <label htmlFor="checkout-city">CITY <span className="req-star" aria-hidden="true">*</span></label>
      <div className="address-city-row">
        <CityAutocompleteInput
          id="checkout-city"
          required
          placeholder="City *"
          stateValue={form.state || ""}
          value={form.city || ""}
          onChange={(val) => {
            update("city", val);
            setCityOptions([]);
            setLookupMessage("");
            if (cityTimer.current) clearTimeout(cityTimer.current);
            if (String(val || "").trim().length >= 3) {
              cityTimer.current = setTimeout(() => lookupCity(val), 650);
            }
          }}
          onSelectCity={(chosen, inferredState) => {
            if (cityTimer.current) clearTimeout(cityTimer.current);
            if (!String(form.state || "").trim() && inferredState) {
              update("state", inferredState);
            }
            lookupCity(chosen);
          }}
          onBlur={() => { if (String(form.city || "").trim().length >= 2) lookupCity() }}
        />
        <button type="button" className="address-mini-btn" onClick={() => lookupCity()} disabled={lookupBusy}>{lookupBusy ? "SEARCHING..." : "FIND PINCODE"}</button>
      </div>
    </div>
    {cityOptions.length > 1 && <select className="wide address-select" value={form.pincode || ""} onChange={e => lookupPincode(e.target.value)}><option value="">SELECT PINCODE FOR {String(form.city || "").toUpperCase()}</option>{cityOptions.map((x, i) => <option key={`${x.pincode}-${i}`} value={x.pincode}>{x.pincode}{x.postOffice ? ` — ${x.postOffice}` : ""}{x.district ? ` · ${x.district}` : ""}</option>)}</select>}
    <div className="checkout-field">
      <label htmlFor="checkout-pincode">PINCODE <span className="req-star" aria-hidden="true">*</span></label>
      <div className="pincode-control">
        <input
          id="checkout-pincode"
          required
          inputMode="numeric"
          minLength={6}
          maxLength={6}
          pattern="[0-9]{6}"
          title="Please enter a valid 6-digit pincode"
          autoComplete="postal-code"
          placeholder="6-digit Pincode *"
          value={form.pincode || ""}
          onChange={e => lookupPincode(e.target.value)}
        />
        {pincodeBusy && <span>LOOKING UP…</span>}
      </div>
    </div>
    {lookupMessage && <div className={`wide lookup-message ${lookupMessage.startsWith("✓") ? "success" : ""}`}>{lookupMessage}</div>}
    <div className="checkout-field wide">
      <label htmlFor="checkout-address">DELIVERY ADDRESS <span className="req-star" aria-hidden="true">*</span></label>
      <input
        id="checkout-address"
        required
        minLength={3}
        pattern=".*\S.*"
        autoComplete="street-address"
        placeholder="Flat / House / Street / Area *"
        value={form.address || ""}
        onChange={e => update("address", e.target.value)}
      />
    </div>
  </>
}

const isIOSBrowser = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/i.test(navigator.userAgent || "") ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

function PaymentLoadingOverlay({ phase, amount, onCancel }) {
  if (!phase) return null;
  const isVerifying = phase === "verifying";
  const isCod = phase === "cod";
  return (
    <div className="enytm-payment-loader-backdrop" role="dialog" aria-modal="true" aria-live="polite" aria-label="Payment loading">
      <div className="enytm-payment-loader-window">
        <div className="enytm-payment-loader-ring" aria-hidden="true" />
        <p className="eyebrow">
          {isCod ? "CASH ON DELIVERY" : isVerifying ? "PAYMENT RECEIVED" : "SECURE CHECKOUT"}
        </p>
        <h2>
          {isCod ? "PLACING COD ORDER..." : isVerifying ? "PLACING ORDER..." : "OPENING PAYMENT..."}
        </h2>
        <p className="enytm-payment-loader-copy">
          {isCod || isVerifying
            ? "Confirming your order details..."
            : "Please wait a moment."}
        </p>
        {Number(amount || 0) > 0 && (
          <div className="enytm-payment-loader-amount">
            <span>{isCod ? "PAY ON DELIVERY" : isVerifying ? "PAID" : "AMOUNT"}</span>
            <strong>₹{Number(amount).toLocaleString("en-IN")}</strong>
          </div>
        )}
        {!isVerifying && !isCod && onCancel && (
          <button type="button" className="enytm-payment-loader-cancel" onClick={onCancel}>
            CANCEL
          </button>
        )}
      </div>
    </div>
  );
}

function Checkout() {
  const { cart, updateQty, updateSize, removeFromCart, addToWishlist } = useCart();
  const products = useProducts();
  const nav = useNavigate();
  const cachedUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("enytm-user") || "null");
    } catch {
      return null;
    }
  }, []);
  const [user, setUser] = useState(cachedUser);
  const [loading, setLoading] = useState(() => !localStorage.getItem("enytm-user"));
  const [form, setForm] = useState(() => {
    try {
      const u = JSON.parse(localStorage.getItem("enytm-user") || "null");
      const a = Array.isArray(u?.addresses) ? u.addresses.find((x) => x.isDefault) || u.addresses[0] : u?.address;
      return {
        name: a?.name || u?.name || "",
        phone: String(a?.phone || u?.phone || "").replace(/\D/g, "").slice(-10),
        address: a?.address || "",
        city: a?.city || "",
        state: a?.state || "",
        pincode: String(a?.pincode || "").replace(/\D/g, "").slice(0, 6)
      };
    } catch {
      return { name: "", phone: "", address: "", city: "", state: "", pincode: "" };
    }
  });
  const [savedAddresses, setSavedAddresses] = useState(() => {
    try {
      const u = cachedUser || JSON.parse(localStorage.getItem("enytm-user") || "null");
      if (Array.isArray(u?.addresses) && u.addresses.length) return u.addresses;
      if (u?.address && (u.address.address || u.address.pincode)) {
        return [{
          id: "legacy-address",
          label: u.address.label || "Home",
          name: u.address.name || u.name || "",
          phone: u.address.phone || u.phone || "",
          address: u.address.address || "",
          city: u.address.city || "",
          state: u.address.state || "",
          pincode: u.address.pincode || "",
          isDefault: true
        }];
      }
    } catch { }
    return [];
  });
  const [selectedAddressId, setSelectedAddressId] = useState(() => {
    try {
      const u = cachedUser || JSON.parse(localStorage.getItem("enytm-user") || "null");
      const list = Array.isArray(u?.addresses) ? u.addresses : [];
      const def = list.find(x => x.isDefault) || list[0];
      return def?.id || (u?.address?.address ? "legacy-address" : "new");
    } catch { return "new"; }
  });
  const [addressLabel, setAddressLabel] = useState(() => {
    try {
      const u = cachedUser || JSON.parse(localStorage.getItem("enytm-user") || "null");
      const list = Array.isArray(u?.addresses) ? u.addresses : [];
      const def = list.find(x => x.isDefault) || list[0] || u?.address;
      return def?.label || "Home";
    } catch { return "Home"; }
  });
  const [saveAddressToProfile, setSaveAddressToProfile] = useState(true);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressNotice, setAddressNotice] = useState("");
  const [error, setError] = useState("");
  const [couponCode, setCouponCode] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("enytm-pending-coupon") || "null");
      return saved?.code || "";
    } catch { return ""; }
  });
  const [appliedCoupon, setAppliedCoupon] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("enytm-pending-coupon") || "null");
      return saved?.code ? saved : null;
    } catch { return null; }
  });
  const [couponError, setCouponError] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [showMobileSummary, setShowMobileSummary] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("online");
  const [oosMovedItems, setOosMovedItems] = useState([]);

  // Selected items from cart for checkout
  const checkoutItems = useMemo(() => {
    const sel = cart.filter(i => i.selected !== false);
    return sel.length > 0 ? sel : cart;
  }, [cart]);
  const checkoutSubtotal = useMemo(() => {
    return checkoutItems.reduce((s, i) => s + ((Number(i.price) || 0) * (Number(i.qty) || 0)), 0);
  }, [checkoutItems]);
  const totalQty = checkoutItems.reduce((s, i) => s + (Number(i.qty) || 0), 0);
  const qtyDiscountPct = totalQty >= 3 ? 0.15 : (totalQty >= 2 ? 0.10 : 0);
  const buy2Discount = qtyDiscountPct > 0 ? Math.round(checkoutSubtotal * qtyDiscountPct) : 0;
  const isFreeShipping = true;
  const shippingFee = 0;
  const couponDiscountVal = Number(appliedCoupon?.discount || 0);
  const basePayable = Math.max(0, checkoutSubtotal - buy2Discount - couponDiscountVal + shippingFee);

  // Online payment gets instant extra 5% discount (zero COD fee)
  const isOnline = paymentMethod === "online";
  const COD_FEE = 99;
  const onlineDiscount = Math.round(basePayable * 0.05);
  const onlinePayable = Math.max(0, basePayable - onlineDiscount);

  // Cash on Delivery (COD): Full order amount + ₹99 COD handling charge, paid at delivery
  const codFee = isOnline ? 0 : COD_FEE;
  const codPayable = basePayable + COD_FEE;

  // Active payment calculations based on chosen payment method
  const payableToday = isOnline ? onlinePayable : 0;
  const finalPayable = isOnline ? onlinePayable : codPayable;

  // Cart out-of-stock notification only - never silently auto-remove items from cart
  useEffect(() => {
    // Left empty intentionally to prevent auto-deletion of cart items on page reload
  }, []);

  useEffect(() => {
    if (error && error.toLowerCase().includes("item")) {
      setShowMobileSummary(true);
    }
  }, [error]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const token = localStorage.getItem("enytm-token");
      if (!token) {
        sessionStorage.setItem("enytm-after-login", "/checkout");
        nav("/login");
        return;
      }
      try {
        const u = await api("/auth/me");
        if (!alive) return;
        if (u && typeof u === "object") {
          setUser(u);
          try { localStorage.setItem("enytm-user", JSON.stringify(u)); } catch { }
          const list = Array.isArray(u.addresses) && u.addresses.length
            ? u.addresses
            : (u.address && (u.address.address || u.address.pincode)
              ? [{
                id: "legacy-address",
                label: u.address.label || "Home",
                name: u.address.name || u.name || "",
                phone: u.address.phone || u.phone || "",
                address: u.address.address || "",
                city: u.address.city || "",
                state: u.address.state || "",
                pincode: u.address.pincode || "",
                isDefault: true
              }]
              : []);
          setSavedAddresses(list);
          const a = list.find((x) => x.isDefault) || list[0];
          if (a) {
            setSelectedAddressId(a.id);
            setAddressLabel(a.label || "Home");
          } else {
            setSelectedAddressId("new");
          }
          setForm(prev => ({
            name: a?.name || u.name || prev.name || "",
            phone: String(a?.phone || u.phone || prev.phone || "").replace(/\D/g, "").slice(-10),
            address: a?.address || prev.address || "",
            city: a?.city || prev.city || "",
            state: a?.state || prev.state || "",
            pincode: String(a?.pincode || prev.pincode || "").replace(/\D/g, "").slice(0, 6)
          }));
        }
      } catch (e) {
        if (!alive) return;
        const msg = e?.message || "";
        const isAuthExpired = msg.toLowerCase().includes("session") || msg.includes("401");
        if (isAuthExpired && !cachedUser) {
          setError("Your session has expired. Please log in again.");
        } else if (!cachedUser) {
          setError(msg || "Could not load your account.");
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [nav, cachedUser]);

  const applyCoupon = async (overrideCode) => {
    const code = String(overrideCode ?? couponCode ?? "").trim().toUpperCase().replace(/\s+/g, "");
    if (!code) {
      setCouponError("Please enter a coupon code.");
      return;
    }
    setCouponBusy(true);
    setCouponError("");
    setError("");
    try {
      const result = await api("/coupons/validate", {
        method: "POST",
        body: JSON.stringify({ code, items: checkoutItems })
      });
      setAppliedCoupon(result);
      setCouponCode(result.code);
      setCouponError("");
      try { sessionStorage.setItem("enytm-pending-coupon", JSON.stringify(result)); } catch { }
    } catch (e) {
      setAppliedCoupon(null);
      try { sessionStorage.removeItem("enytm-pending-coupon"); } catch { }
      setCouponError(e?.message || "Invalid coupon code.");
    } finally {
      setCouponBusy(false);
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode("");
    setCouponError("");
    setError("");
    try { sessionStorage.removeItem("enytm-pending-coupon"); } catch { }
  };

  useEffect(() => {
    if (!appliedCoupon?.code || !checkoutItems.length) return;
    let active = true;
    api("/coupons/validate", {
      method: "POST",
      body: JSON.stringify({ code: appliedCoupon.code, items: checkoutItems })
    })
      .then(res => {
        if (!active) return;
        setAppliedCoupon(res);
        try { sessionStorage.setItem("enytm-pending-coupon", JSON.stringify(res)); } catch { }
      })
      .catch(e => {
        if (!active) return;
        setAppliedCoupon(null);
        try { sessionStorage.removeItem("enytm-pending-coupon"); } catch { }
        setCouponError(e?.message || "Coupon is no longer valid for selected items.");
      });
    return () => { active = false; };
  }, [checkoutSubtotal, totalQty]);

  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [paymentStage, setPaymentStage] = useState("");
  const rzpWatchTimer = useRef(null);
  const rzpOpenedRef = useRef(false);
  const payAttemptRef = useRef(0);
  const reconcilingRef = useRef(false);

  const resetOpeningLoader = () => {
    if (rzpWatchTimer.current) {
      window.clearTimeout(rzpWatchTimer.current);
      rzpWatchTimer.current = null;
    }
    rzpOpenedRef.current = false;
    setPaymentStage(prev => (prev === "opening" ? "" : prev));
  };

  const reconcilePendingOrder = async () => {
    if (reconcilingRef.current) return;
    let pending = null;
    try {
      const raw = localStorage.getItem("enytm_pending_checkout");
      pending = raw ? JSON.parse(raw) : null;
    } catch { pending = null; }
    if (!pending?.orderId || (Date.now() - Number(pending.ts || 0) > 15 * 60 * 1000)) {
      if (pending) { try { localStorage.removeItem("enytm_pending_checkout"); } catch { } }
      return;
    }
    reconcilingRef.current = true;
    try {
      const rec = await api("/checkout/reconcile", {
        method: "POST",
        body: JSON.stringify({ orderId: pending.orderId })
      });
      if (rec?.paid && rec?.order) {
        try { localStorage.removeItem("enytm_pending_checkout"); } catch { }
        setPaymentStage("verifying");
        setPaymentProcessing(true);
        sessionStorage.setItem(`enytm-order-cache-${pending.orderId}`, JSON.stringify(rec.order));
        const keys = Array.isArray(pending.itemKeys) ? pending.itemKeys : checkoutItems.map(i => i.key);
        try { keys.forEach(k => removeFromCart(k)); } catch { }
        window.scrollTo(0, 0);
        nav(`/order-success/${pending.orderId}`, { replace: true });
      }
    } catch {
      // Ignore transient network errors when reconciling background tab return
    } finally {
      reconcilingRef.current = false;
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search || "");
    const pErr = params.get("paymentError");
    if (pErr) {
      setError(pErr);
      try { localStorage.removeItem("enytm_pending_checkout"); } catch { }
    } else {
      void reconcilePendingOrder();
    }
    const onReturnToTab = () => {
      if (rzpOpenedRef.current && document.visibilityState !== "hidden") {
        resetOpeningLoader();
        void reconcilePendingOrder();
      } else if (document.visibilityState !== "hidden" && localStorage.getItem("enytm_pending_checkout")) {
        void reconcilePendingOrder();
      }
    };
    const onPageShowOrBack = () => {
      resetOpeningLoader();
      if (localStorage.getItem("enytm_pending_checkout")) {
        void reconcilePendingOrder();
      }
    };
    window.addEventListener("pageshow", onPageShowOrBack);
    window.addEventListener("popstate", onPageShowOrBack);
    window.addEventListener("focus", onReturnToTab);
    document.addEventListener("visibilitychange", onReturnToTab);
    return () => {
      if (rzpWatchTimer.current) window.clearTimeout(rzpWatchTimer.current);
      window.removeEventListener("pageshow", onPageShowOrBack);
      window.removeEventListener("popstate", onPageShowOrBack);
      window.removeEventListener("focus", onReturnToTab);
      document.removeEventListener("visibilitychange", onReturnToTab);
    };
  }, []);

  const hideLoaderOnceRazorpayVisible = () => {
    rzpOpenedRef.current = true;
    if (rzpWatchTimer.current) window.clearTimeout(rzpWatchTimer.current);
    // Razorpay's checkout UI opens immediately on rzp.open(); clear our loader cleanly
    rzpWatchTimer.current = window.setTimeout(() => {
      rzpWatchTimer.current = null;
      setPaymentStage(prev => (prev === "opening" ? "" : prev));
    }, 50);
  };

  const selectSavedAddress = (addr) => {
    if (!addr) return;
    setSelectedAddressId(addr.id);
    setAddressLabel(addr.label || "Home");
    setForm({
      name: addr.name || user?.name || "",
      phone: String(addr.phone || user?.phone || "").replace(/\D/g, "").slice(-10),
      address: addr.address || "",
      city: addr.city || "",
      state: addr.state || "",
      pincode: String(addr.pincode || "").replace(/\D/g, "").slice(0, 6)
    });
    setError("");
    setAddressNotice("");
  };

  const startNewCheckoutAddress = () => {
    const used = new Set(savedAddresses.map(a => String(a.label || "").toLowerCase()));
    const nextLabel = !used.has("home") ? "Home" : !used.has("work") ? "Work" : "Other";
    setSelectedAddressId("new");
    setAddressLabel(nextLabel);
    setSaveAddressToProfile(true);
    setForm({
      name: user?.name || "",
      phone: String(user?.phone || "").replace(/\D/g, "").slice(-10),
      address: "",
      city: "",
      state: "",
      pincode: ""
    });
    setError("");
    setAddressNotice("");
  };

  const syncSavedAddressesToStorage = (nextAddresses, defaultId = null) => {
    if (!Array.isArray(nextAddresses)) return;
    setSavedAddresses(nextAddresses);
    try {
      const existingUser = JSON.parse(localStorage.getItem("enytm-user") || "null") || user || {};
      const updatedUser = {
        ...existingUser,
        addresses: nextAddresses,
        ...(defaultId ? { defaultAddressId: defaultId } : {})
      };
      localStorage.setItem("enytm-user", JSON.stringify(updatedUser));
      setUser(updatedUser);
    } catch { }
  };

  const saveCheckoutAddressNow = async () => {
    const name = String(form.name || "").trim();
    const digits = String(form.phone || "").replace(/\D/g, "").slice(-10);
    const address = String(form.address || "").trim();
    const city = String(form.city || "").trim();
    const state = String(form.state || "").trim();
    const pincode = String(form.pincode || "").replace(/\D/g, "").slice(0, 6);
    if (name.length < 2) { setError("Please enter your full name before saving."); return; }
    if (digits.length !== 10) { setError("Please enter a valid 10-digit phone number before saving."); return; }
    if (pincode.length !== 6) { setError("Please enter a valid 6-digit pincode before saving."); return; }
    if (!address || !city || !state) { setError("Complete state, city, pincode, and delivery address to save."); return; }

    setSavingAddress(true);
    setError("");
    setAddressNotice("");
    try {
      const data = await api("/auth/addresses", {
        method: "POST",
        body: JSON.stringify({
          label: addressLabel,
          name,
          phone: digits,
          address,
          city,
          state,
          pincode,
          isDefault: savedAddresses.length === 0
        })
      });
      if (Array.isArray(data?.addresses)) {
        syncSavedAddressesToStorage(data.addresses, data.defaultAddressId);
        if (data.address?.id) setSelectedAddressId(data.address.id);
      }
      setAddressNotice(`✓ Saved under "${addressLabel}" for future checkouts.`);
    } catch (e) {
      setError(e?.message || "Could not save address.");
    } finally {
      setSavingAddress(false);
    }
  };

  const pay = async (e) => {
    e.preventDefault();
    if (paymentStage || paymentProcessing) return;
    setError("");
    const name = String(form.name || "").trim();
    const digits = String(form.phone || "").replace(/\D/g, "").slice(-10);
    const address = String(form.address || "").trim();
    const city = String(form.city || "").trim();
    const state = String(form.state || "").trim();
    const pincode = String(form.pincode || "").replace(/\D/g, "");

    if (name.length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (digits.length !== 10) {
      setError("Please enter a valid 10-digit phone number.");
      return;
    }
    if (!address) {
      setError("Please enter your delivery address.");
      return;
    }
    if (city.length < 2) {
      setError("Please enter your city.");
      return;
    }
    if (!state) {
      setError("Please enter your state.");
      return;
    }
    if (pincode.length !== 6) {
      setError("Please enter a valid 6-digit pincode.");
      return;
    }

    const normalizedAddress = {
      ...form,
      label: addressLabel,
      name,
      phone: digits,
      address,
      city,
      state,
      pincode
    };

    setPaymentStage(isOnline ? "opening" : "cod");
    const attemptId = ++payAttemptRef.current;

    try {
      const data = await api("/checkout/order", {
        method: "POST",
        body: JSON.stringify({
          items: checkoutItems,
          shippingAddress: normalizedAddress,
          addressLabel,
          saveAddress: saveAddressToProfile,
          couponCode: appliedCoupon?.code || "",
          paymentMethod
        })
      });
      if (Array.isArray(data?.savedAddresses)) {
        syncSavedAddressesToStorage(data.savedAddresses);
      }
      if (payAttemptRef.current !== attemptId) return;

      // Instant Cash on Delivery (COD) confirmation — no Razorpay gateway required
      if (!isOnline && data?.codConfirmed && data?.order) {
        setPaymentProcessing(true);
        sessionStorage.setItem(`enytm-order-cache-${data.orderId}`, JSON.stringify(data.order));
        try { sessionStorage.removeItem("enytm-pending-coupon"); } catch { }
        try { checkoutItems.forEach(i => removeFromCart(i.key)); } catch (e) { }
        window.dispatchEvent(new Event("enytm:catalog_refresh"));
        window.scrollTo(0, 0);
        nav(`/order-success/${data.orderId}`, { replace: true });
        return;
      }

      await ensureRazorpayLoaded();
      if (!window.Razorpay) throw new Error("Razorpay Checkout could not load. Check your internet connection.");
      try {
        localStorage.setItem("enytm_pending_checkout", JSON.stringify({
          orderId: data.orderId,
          razorpayOrderId: data.razorpayOrderId,
          itemKeys: checkoutItems.map(i => i.key),
          ts: Date.now()
        }));
      } catch { }
      const ios = isIOSBrowser();
      const callbackUrl = `${window.location.origin}/api/checkout/callback?orderId=${encodeURIComponent(data.orderId)}&returnOrigin=${encodeURIComponent(window.location.origin)}`;
      let paymentCompleted = false;
      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        name: "ENYTM APPARELS",
        description: "ENYTM prepaid full order (5% off)",
        order_id: data.razorpayOrderId,
        prefill: { name, email: user?.email, contact: digits },
        theme: { color: "#111111" },
        ...(ios ? { callback_url: callbackUrl, redirect: true } : {}),
        modal: {
          ondismiss: () => {
            if (paymentCompleted) return;
            resetOpeningLoader();
            if (ios) {
              // On iOS UPI app switch, modal may dismiss right as user switches back after paying; reconcile first
              window.setTimeout(() => { void reconcilePendingOrder(); }, 450);
              return;
            }
            try { localStorage.removeItem("enytm_pending_checkout"); } catch { }
            api("/checkout/cancel-pending", {
              method: "POST",
              body: JSON.stringify({ orderId: data.orderId, reason: "Payment window closed by user" })
            }).catch(() => { });
            setError("Payment cancelled. Order was not placed.");
          }
        },
        handler: async (response) => {
          paymentCompleted = true;
          resetOpeningLoader();
          setPaymentStage("verifying");
          setPaymentProcessing(true);
          // Immediately close the payment window
          try { rzp.close(); } catch (e) { }
          window.scrollTo(0, 0);

          try {
            const verifyRes = await api("/checkout/verify", {
              method: "POST",
              body: JSON.stringify({ ...response, orderId: data.orderId })
            });
            if (verifyRes?.ok && verifyRes?.order) {
              try { localStorage.removeItem("enytm_pending_checkout"); } catch { }
              // Pre-cache confirmed order in sessionStorage
              sessionStorage.setItem(`enytm-order-cache-${data.orderId}`, JSON.stringify(verifyRes.order));
              try { sessionStorage.removeItem("enytm-pending-coupon"); } catch { }
              try { checkoutItems.forEach(i => removeFromCart(i.key)); } catch (e) { }
              window.dispatchEvent(new Event("enytm:catalog_refresh"));
              window.scrollTo(0, 0);
              nav(`/order-success/${data.orderId}`, { replace: true });
            } else {
              throw new Error("Payment verification failed on server.");
            }
          } catch (err) {
            console.error("[Checkout verify error]", err);
            try { localStorage.removeItem("enytm_pending_checkout"); } catch { }
            setPaymentStage("");
            setPaymentProcessing(false);
            // If verification failed, cancel draft order and DO NOT navigate to success page
            api("/checkout/cancel-pending", {
              method: "POST",
              body: JSON.stringify({ orderId: data.orderId, reason: err.message || "Payment verification failed" })
            }).catch(() => { });
            setError("Payment could not be verified. Order was not placed.");
          }
        }
      });
      rzp.on("payment.failed", (r) => {
        if (paymentCompleted) return;
        try { localStorage.removeItem("enytm_pending_checkout"); } catch { }
        resetOpeningLoader();
        api("/checkout/cancel-pending", {
          method: "POST",
          body: JSON.stringify({ orderId: data.orderId, reason: r.error?.description || "Payment failed" })
        }).catch(() => { });
        setError(r.error?.description || "Payment failed. Order was not placed.");
      });
      rzp.open();
      hideLoaderOnceRazorpayVisible();
    } catch (err) {
      resetOpeningLoader();
      setError(err.message || "Could not start payment.");
    }
  };

  if (paymentProcessing) {
    return (
      <main className="checkout-page" aria-live="polite">
        <PaymentLoadingOverlay phase={isOnline ? "verifying" : "cod"} amount={isOnline ? payableToday : codPayable} />
      </main>
    );
  }

  if (loading)
    return (
      <main className="empty loading-page">
        <p className="eyebrow">SECURE CHECKOUT</p>
        <h1>LOADING CHECKOUT...</h1>
      </main>
    );

  if (!user)
    return (
      <main className="empty">
        <p className="eyebrow">SECURE CHECKOUT</p>
        <h1>CHECKOUT UNAVAILABLE</h1>
        {error && <div className="error">{error}</div>}
        <Link className="btn primary" to="/login">
          LOGIN AGAIN
        </Link>
      </main>
    );

  if (!cart.length)
    return (
      <main className="empty">
        <ShoppingBag size={50} />
        <h2>YOUR BAG IS EMPTY</h2>
        <p style={{ color: "#888", margin: "16px 0 24px" }}>Add pieces to your bag to proceed with checkout.</p>
        <Link className="btn primary" to="/shop">
          EXPLORE PRODUCTS
        </Link>
      </main>
    );

  const handleIncrease = (item) => {
    setError("");
    const productObj = products?.find((p) => String(p.id) === String(item.id));
    const maxStock = typeof productObj?.stock === "number" ? productObj.stock : (typeof item.stock === "number" ? item.stock : null);
    if (maxStock !== null && maxStock > 0 && item.qty >= maxStock) {
      setError(`${item.name} has only ${maxStock} items available in stock.`);
      return;
    }
    updateQty(item.key, item.qty + 1);
  };

  const handleDecrease = (item) => {
    setError("");
    if (item.qty > 1) {
      updateQty(item.key, item.qty - 1);
    } else {
      removeFromCart(item.key);
    }
  };

  const handleRemove = (item) => {
    setError("");
    removeFromCart(item.key);
  };

  const renderCheckoutItem = (i) => {
    const productObj = products?.find((p) => String(p.id) === String(i.id));
    const variantObj = productObj?.colorVariants?.find((v) => String(v.id) === String(i.variantId) || v.slug === i.variantSlug);
    const checkoutItemSizes = variantObj?.sizes?.length
      ? variantObj.sizes
      : (productObj?.sizes?.length ? productObj.sizes : (isPoloProduct(productObj || i) ? POLO_SIZES : ["S", "M", "L", "XL", "XXL"]));
    const checkoutItemSizeStock = variantObj?.sizeStock || productObj?.sizeStock || {};
    const stockCount = typeof productObj?.stock === "number" ? productObj.stock : (typeof i.stock === "number" ? i.stock : null);
    const isLowStock = stockCount !== null && stockCount < 6;
    const isOverStock = stockCount !== null && i.qty > stockCount;

    return (
      <div key={i.key} className="checkout-item-card">
        <Link to={getItemProductHref(i)} className="checkout-item-img-wrap" aria-label={`View ${i.name}`}>
          <img src={normalizeImageUrl(i.image)} alt={i.name} />
        </Link>
        <div className="checkout-item-details">
          <div className="checkout-item-row-top">
            <Link to={getItemProductHref(i)} style={{ color: "inherit", textDecoration: "none" }}>
              <h4>{i.name}</h4>
            </Link>
            <strong className="checkout-item-price">
              ₹{(Number(i.price) * Number(i.qty)).toLocaleString("en-IN")}
            </strong>
          </div>
          <div className="checkout-item-meta">
            <CartSizeDropdown
              currentSize={i.size}
              availableSizes={checkoutItemSizes}
              sizeStock={checkoutItemSizeStock}
              onSelect={(newSize) => updateSize(i.key, newSize)}
            />
            {Number(i.qty) > 1 && (
              <span className="checkout-item-rate">₹{Number(i.price).toLocaleString("en-IN")} each</span>
            )}
            {isOverStock ? (
              <span className="checkout-stock-pill out">Exceeds available stock</span>
            ) : isLowStock ? (
              <span className="checkout-stock-pill">Low stock</span>
            ) : null}
          </div>
          <div className="checkout-item-controls">
            <div className="checkout-qty-stepper">
              <button
                type="button"
                className="qty-btn"
                onClick={() => handleDecrease(i)}
                aria-label={`Decrease quantity of ${i.name}`}
                title="Decrease quantity"
              >
                <Minus size={13} />
              </button>
              <span className="qty-count">{i.qty}</span>
              <button
                type="button"
                className="qty-btn"
                onClick={() => handleIncrease(i)}
                aria-label={`Increase quantity of ${i.name}`}
                title="Increase quantity"
              >
                <Plus size={13} />
              </button>
            </div>
            <button
              type="button"
              className="checkout-item-remove"
              onClick={() => handleRemove(i)}
              aria-label={`Remove ${i.name} from bag`}
              title="Remove item"
            >
              <Trash2 size={13} />
              <span>REMOVE</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <main className="checkout-page">
      <div className="checkout-head">
        <p className="eyebrow">ENYTM APPARELS · SECURE CHECKOUT</p>
        <h1>COMPLETE YOUR ORDER</h1>
      </div>
      {oosMovedItems.length > 0 && (
        <div className="cart-oos-banner" style={{ margin: "0 auto 20px", maxWidth: "1200px" }}>
          <div className="cart-oos-banner-header">
            <Heart size={16} style={{ color: "#cbb89a" }} />
            <strong>OUT OF STOCK ITEMS MOVED TO WISHLIST</strong>
            <button className="cart-oos-close" onClick={() => setOosMovedItems([])} aria-label="Dismiss">✕</button>
          </div>
          <p>
            {oosMovedItems.map(m => `"${m.name}" (Size ${m.size})`).join(", ")} {oosMovedItems.length === 1 ? "is" : "are"} currently sold out and {oosMovedItems.length === 1 ? "has" : "have"} been automatically moved to your <Link to="/wishlist" className="cart-oos-wishlist-link">Wishlist</Link>.
          </p>
        </div>
      )}
      <div className="checkout-layout">
        {/* MOBILE COLLAPSIBLE ORDER SUMMARY WITH QUANTITY ADJUSTMENT */}
        <div className="mobile-order-summary-wrapper">
          <button
            type="button"
            className="mobile-order-summary-bar"
            onClick={() => setShowMobileSummary((prev) => !prev)}
            aria-expanded={showMobileSummary}
          >
            <div className="mobile-summary-bar-left">
              <ShoppingBag size={16} style={{ color: "#cbb89a", flexShrink: 0 }} />
              <span>
                {showMobileSummary ? "Hide order items" : "Order Summary"} ({totalQty} {totalQty === 1 ? "item" : "items"})
              </span>
              <ChevronDown size={14} className={`summary-arrow ${showMobileSummary ? "open" : ""}`} style={{ color: "#cbb89a", flexShrink: 0 }} />
            </div>
            <div className="mobile-summary-bar-right">
              <small>{isOnline ? "5% OFF PREPAID" : "CASH ON DELIVERY (+₹99)"}</small>
              <strong>₹{(isOnline ? onlinePayable : codPayable).toLocaleString("en-IN")}</strong>
            </div>
          </button>

          {showMobileSummary && (
            <div className="mobile-order-summary-drawer">
              <div className="mobile-order-items-list">
                {checkoutItems.map(renderCheckoutItem)}
              </div>
              <div className="mobile-summary-subtotals">
                <div>
                  <span>Subtotal ({totalQty} item{totalQty === 1 ? "" : "s"})</span>
                  <b>₹{checkoutSubtotal.toLocaleString("en-IN")}</b>
                </div>
                {buy2Discount > 0 && (
                  <div className="promo-line">
                    <span>Promotional Discount (Buy {totalQty >= 3 ? "3, Get 15%" : "2, Get 10%"} Off)</span>
                    <b className="discount-green">−₹{buy2Discount.toLocaleString("en-IN")}</b>
                  </div>
                )}
                {appliedCoupon && (
                  <div className="coupon-summary-line">
                    <span>Coupon ({appliedCoupon.code})</span>
                    <b className="discount-green">−₹{Number(appliedCoupon.discount).toLocaleString("en-IN")}</b>
                  </div>
                )}
                {isOnline && onlineDiscount > 0 && (
                  <div className="promo-line">
                    <span className="full-discount-label">
                      <Sparkles size={12} /> Online Payment Discount (Extra 5% Off)
                    </span>
                    <b className="discount-green">−₹{onlineDiscount.toLocaleString("en-IN")}</b>
                  </div>
                )}
                {!isOnline && (
                  <div>
                    <span>COD Handling Fee</span>
                    <b style={{ color: "#e6c69c" }}>+₹{COD_FEE}</b>
                  </div>
                )}
                <div>
                  <span>Shipping</span>
                  <b>FREE</b>
                </div>
                <div className="mobile-summary-advance-preview">
                  {isOnline ? (
                    <>
                      <span>Payable in full online today (5% off applied):</span>
                      <strong className="gold-text">₹{onlinePayable.toLocaleString("en-IN")}</strong>
                    </>
                  ) : (
                    <>
                      <span>Cash on Delivery total (incl. ₹{COD_FEE} fee):</span>
                      <strong>₹{codPayable.toLocaleString("en-IN")}</strong>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <form className="checkout-form" onSubmit={pay}>
          <h2>1. DELIVERY DETAILS</h2>

          {savedAddresses.length > 0 && (
            <div className="checkout-saved-addresses">
              <div className="checkout-saved-head">
                <span>USE A SAVED ADDRESS</span>
                <button
                  type="button"
                  className={`checkout-new-addr-btn ${selectedAddressId === "new" ? "active" : ""}`}
                  onClick={startNewCheckoutAddress}
                >
                  + NEW ADDRESS
                </button>
              </div>
              <div className="checkout-saved-addr-grid">
                {savedAddresses.map(addr => {
                  const isSelected = String(selectedAddressId) === String(addr.id);
                  return (
                    <button
                      key={addr.id}
                      type="button"
                      className={`checkout-saved-addr-card ${isSelected ? "selected" : ""}`}
                      onClick={() => selectSavedAddress(addr)}
                    >
                      <div className="checkout-saved-addr-top">
                        <span className="checkout-addr-type-pill">{String(addr.label || "Home").toUpperCase()}</span>
                        {addr.isDefault && <span className="checkout-addr-default-tag">DEFAULT</span>}
                      </div>
                      <strong>{addr.name}</strong>
                      <p>{addr.address}</p>
                      <p>{addr.city}, {addr.state} — {addr.pincode}</p>
                      <small>{addr.phone}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="form-grid">
            <AddressLookupFields form={form} setForm={setForm} setError={setError} />
          </div>

          <div className="checkout-addr-save-box">
            <div className="checkout-label-picker-row">
              <span className="checkout-label-heading">ADDRESS TITLE</span>
              <div className="checkout-label-pills" role="group" aria-label="Address Title">
                {["Home", "Work", "Other"].map(lbl => (
                  <button
                    key={lbl}
                    type="button"
                    className={`checkout-label-pill ${addressLabel === lbl ? "active" : ""}`}
                    onClick={() => {
                      setAddressLabel(lbl);
                      setAddressNotice("");
                    }}
                  >
                    {lbl.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="checkout-save-addr-actions">
              <label className="checkout-save-addr-check">
                <input
                  type="checkbox"
                  checked={saveAddressToProfile}
                  onChange={e => setSaveAddressToProfile(e.target.checked)}
                />
                <span>Save this address as <strong>{addressLabel}</strong> for next checkout</span>
              </label>
              <button
                type="button"
                className="btn outline checkout-save-now-btn"
                disabled={savingAddress}
                onClick={saveCheckoutAddressNow}
              >
                {savingAddress ? "SAVING..." : "SAVE ADDRESS"}
              </button>
            </div>
            {addressNotice && <p className="checkout-addr-notice">{addressNotice}</p>}
          </div>

          <h2>2. PROMOTIONAL COUPON</h2>
          <div className="checkout-coupon-row">
            <input
              aria-label="Coupon code"
              aria-invalid={Boolean(couponError)}
              className={couponError ? "coupon-input-invalid" : ""}
              placeholder="Enter coupon code"
              value={couponCode}
              onChange={(e) => {
                setCouponCode(e.target.value.toUpperCase());
                if (couponError) setCouponError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (!appliedCoupon && couponCode.trim() && !couponBusy) applyCoupon();
                }
              }}
              disabled={!!appliedCoupon}
            />
            {appliedCoupon ? (
              <button type="button" className="btn outline" onClick={removeCoupon}>
                REMOVE
              </button>
            ) : (
              <button
                type="button"
                className="btn outline"
                disabled={couponBusy || !couponCode.trim()}
                onClick={applyCoupon}
              >
                {couponBusy ? "CHECKING..." : "APPLY"}
              </button>
            )}
          </div>
          {couponError && (
            <p className="coupon-error" role="alert">
              <AlertCircle size={13} /> {couponError}
            </p>
          )}
          {appliedCoupon && (
            <p className="coupon-success">
              ✓ {appliedCoupon.code} applied — you save ₹{Number(appliedCoupon.discount).toLocaleString("en-IN")}
            </p>
          )}

          <h2>3. CHOOSE PAYMENT METHOD</h2>

          <div className="payment-plan-selector" role="radiogroup" aria-label="Payment Method Options">
            {/* OPTION 1: ONLINE PAYMENT (100% PREPAID WITH 5% DISCOUNT) */}
            <div
              className={`payment-plan-card ${isOnline ? "active" : ""}`}
              onClick={() => setPaymentMethod("online")}
              role="radio"
              aria-checked={isOnline}
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPaymentMethod("online"); } }}
            >
              <div className="plan-card-header">
                <div className="plan-radio-row">
                  <span className={`plan-radio-circle ${isOnline ? "selected" : ""}`}>
                    {isOnline && <span className="plan-radio-dot" />}
                  </span>
                  <div className="plan-title-group">
                    <div className="plan-title-row">
                      <strong className="plan-title">ONLINE PAYMENT (PREPAID)</strong>
                      <span className="plan-save-pill">⚡ EXTRA 5% OFF</span>
                    </div>
                    <span className="plan-subtitle">Pay 100% online now (UPI, Cards, NetBanking, Cred) · No advance needed</span>
                  </div>
                </div>
                <div className="plan-amount-group">
                  <strong className="plan-amount-highlight">₹{onlinePayable.toLocaleString("en-IN")}</strong>
                  <del className="plan-strikethrough">₹{basePayable.toLocaleString("en-IN")}</del>
                </div>
              </div>

              {isOnline && (
                <div className="plan-active-perks">
                  <div className="plan-perk-row">
                    <CheckCircle size={13} className="text-gold" />
                    <span>Instant <b>5% prepaid discount (save ₹{onlineDiscount.toLocaleString("en-IN")})</b> applied</span>
                  </div>
                  <div className="plan-perk-row">
                    <CheckCircle size={13} className="text-gold" />
                    <span><b>Zero advance split</b> — pay once online with 100% secure settlement</span>
                  </div>
                  <div className="plan-perk-row">
                    <CheckCircle size={13} className="text-gold" />
                    <span><b>Priority dispatch</b> when Drop 001 collection ships</span>
                  </div>
                </div>
              )}
            </div>

            {/* OPTION 2: CASH ON DELIVERY (COD · +₹99 HANDLING CHARGE) */}
            <div
              className={`payment-plan-card ${!isOnline ? "active" : ""}`}
              onClick={() => setPaymentMethod("cod")}
              role="radio"
              aria-checked={!isOnline}
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPaymentMethod("cod"); } }}
            >
              <div className="plan-card-header">
                <div className="plan-radio-row">
                  <span className={`plan-radio-circle ${!isOnline ? "selected" : ""}`}>
                    {!isOnline && <span className="plan-radio-dot" />}
                  </span>
                  <div className="plan-title-group">
                    <div className="plan-title-row">
                      <strong className="plan-title">CASH ON DELIVERY (COD)</strong>
                      <span className="plan-split-pill">+₹{COD_FEE} COD CHARGE</span>
                    </div>
                    <span className="plan-subtitle">Pay full order total in cash or UPI upon delivery (+₹{COD_FEE} COD fee)</span>
                  </div>
                </div>
                <div className="plan-amount-group">
                  <strong className="plan-amount-highlight">₹{codPayable.toLocaleString("en-IN")}</strong>
                  <span className="plan-amount-note">pay on delivery</span>
                </div>
              </div>

              {!isOnline && (
                <div className="plan-active-perks">
                  <div className="plan-perk-row">
                    <CheckCircle size={13} className="text-muted" />
                    <span>Pay <b>₹0 online today</b> — full <b>₹{codPayable.toLocaleString("en-IN")}</b> payable at doorstep</span>
                  </div>
                  <div className="plan-perk-row">
                    <CheckCircle size={13} className="text-muted" />
                    <span>Includes <b>₹{COD_FEE} Cash on Delivery</b> handling fee</span>
                  </div>
                  <div className="plan-perk-row">
                    <CheckCircle size={13} className="text-muted" />
                    <span>Switch to Online Payment above to save 5% + skip the ₹{COD_FEE} COD fee</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {isOnline ? (
            <div className="payment-box">
              <LockKeyhole />
              <div>
                <b>Razorpay Bank-Grade Secure Checkout</b>
                <p>UPI (GPay, PhonePe, Paytm) · Credit/Debit Cards · NetBanking · Cred</p>
              </div>
              <span>256-BIT SSL</span>
            </div>
          ) : (
            <div className="payment-box">
              <Truck />
              <div>
                <b>Cash on Delivery (Doorstep Collection)</b>
                <p>Pay ₹{codPayable.toLocaleString("en-IN")} via Cash or UPI when your order arrives (includes ₹{COD_FEE} COD fee).</p>
              </div>
              <span>PAY LATER</span>
            </div>
          )}

          {error && <div className="error">{error}</div>}

          <button className="btn primary full checkout-pay-btn" type="submit" disabled={Boolean(paymentStage)}>
            {paymentStage
              ? (isOnline ? "OPENING PAYMENT WINDOW..." : "PLACING COD ORDER...")
              : isOnline
                ? `PAY ONLINE ₹${onlinePayable.toLocaleString("en-IN")} (5% OFF) `
                : `PLACE COD ORDER · ₹${codPayable.toLocaleString("en-IN")} ON DELIVERY `}
            <ArrowRight />
          </button>
          <p className="tiny">
            {isOnline
              ? "Payments are securely encrypted and processed by Razorpay. ENYTM does not store your card, UPI or bank details."
              : `No advance payment required today. ₹${COD_FEE} COD handling charge is included in your delivery total.`}
          </p>
        </form>

        <aside className="summary">
          <div className="summary-title-row">
            <h2>YOUR BAG ({totalQty} {totalQty === 1 ? "PIECE" : "PIECES"})</h2>
            <Link to="/cart" className="summary-edit-cart-link">FULL BAG →</Link>
          </div>
          <div className="checkout-summary-items-list">
            {checkoutItems.map(renderCheckoutItem)}
          </div>
          <hr />
          <div>
            <span>Subtotal</span>
            <b>₹{checkoutSubtotal.toLocaleString("en-IN")}</b>
          </div>
          {buy2Discount > 0 && (
            <div className="promo-line">
              <span>Promotional Discount (Buy {totalQty >= 3 ? "3, Get 15%" : "2, Get 10%"} Off)</span>
              <b className="discount-green">−₹{buy2Discount.toLocaleString("en-IN")}</b>
            </div>
          )}
          {appliedCoupon && (
            <div className="coupon-summary-line">
              <span>Coupon ({appliedCoupon.code})</span>
              <b className="discount-green">−₹{Number(appliedCoupon.discount).toLocaleString("en-IN")}</b>
            </div>
          )}
          {isOnline && onlineDiscount > 0 && (
            <div className="full-payment-discount-line">
              <span className="full-discount-label">
                <Sparkles size={12} /> Online Payment Perk (Extra 5% Off)
              </span>
              <b className="discount-green">−₹{onlineDiscount.toLocaleString("en-IN")}</b>
            </div>
          )}
          {!isOnline && (
            <div>
              <span>COD Handling Fee</span>
              <b style={{ color: "#e6c69c" }}>+₹{COD_FEE}</b>
            </div>
          )}
          <div>
            <span>Shipping</span>
            <b>FREE</b>
          </div>
          <hr />
          <div className="total checkout-final-total-row">
            <span>TOTAL ORDER VALUE</span>
            <b className="checkout-final-amount">₹{finalPayable.toLocaleString("en-IN")}</b>
          </div>
          <div className="checkout-preorder-summary-split">
            {isOnline ? (
              <>
                <div>
                  <span>Payable online today (100%):</span>
                  <b style={{ color: "#c8b69a" }}>₹{onlinePayable.toLocaleString("en-IN")}</b>
                </div>
                <div>
                  <span>Balance due on delivery:</span>
                  <b style={{ color: "#4ade80" }}>₹0 (Fully Settled)</b>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span>Payable online today:</span>
                  <b style={{ color: "#4ade80" }}>₹0</b>
                </div>
                <div>
                  <span>Payable on delivery (COD):</span>
                  <b style={{ color: "#e6c69c" }}>₹{codPayable.toLocaleString("en-IN")}</b>
                </div>
              </>
            )}
          </div>
          <div className="checkout-trust-points">
            <span><ShieldCheck size={14} /> 100% Authentic Garments</span>
            <span><Truck size={14} /> Insured All-India Courier</span>
            <span><RotateCcw size={14} /> 48-Hour Inspection Window</span>
          </div>
        </aside>
      </div>
      <PaymentLoadingOverlay
        phase={paymentStage || (paymentProcessing ? (isOnline ? "verifying" : "cod") : "")}
        amount={isOnline ? payableToday : codPayable}
        onCancel={() => {
          payAttemptRef.current += 1;
          resetOpeningLoader();
        }}
      />
    </main>
  );
}
function OrderDetails() {
  const location = useLocation();
  const id = location.pathname.split("/").pop();
  const trackToken = useMemo(() => new URLSearchParams(location.search).get("t") || "", [location.search]);
  const payBalanceFromMail = useMemo(() => new URLSearchParams(location.search).get("payBalance") === "1", [location.search]);
  const hasAuthToken = Boolean(localStorage.getItem("enytm-token"));
  const nav = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [balancePayStage, setBalancePayStage] = useState("");
  const [message, setMessage] = useState("");
  const [reviewModalTarget, setReviewModalTarget] = useState(null);
  useEffect(() => {
    const params = new URLSearchParams(location.search || "");
    if (params.get("paid") === "1") {
      setMessage("Remaining payment received! Your order is now 100% paid and ready for dispatch.");
    }
    const clearBalanceLoader = () => {
      setBalancePayStage(prev => (prev === "opening" ? "" : prev));
      setActionBusy(false);
      if (isIOSBrowser() && (trackToken || localStorage.getItem("enytm-token"))) {
        api("/checkout/reconcile", {
          method: "POST",
          body: JSON.stringify({ orderId: id, trackToken })
        }).then(r => {
          if (r?.paid && r?.order) {
            setOrder(r.order);
            setMessage("Remaining payment received! Your order is now 100% paid and ready for dispatch.");
          }
        }).catch(() => { });
      }
    };
    window.addEventListener("pageshow", clearBalanceLoader);
    window.addEventListener("popstate", clearBalanceLoader);
    window.addEventListener("focus", clearBalanceLoader);
    return () => {
      window.removeEventListener("pageshow", clearBalanceLoader);
      window.removeEventListener("popstate", clearBalanceLoader);
      window.removeEventListener("focus", clearBalanceLoader);
    };
  }, [id, trackToken, location.search]);

  const orderEndpoint = trackToken ? `/orders/${id}?t=${encodeURIComponent(trackToken)}` : `/orders/${id}`;
  const load = async () => { setLoading(true); setError(""); try { const o = await api(orderEndpoint); setOrder(o) } catch (e) { setError(e.message || "Could not load this order.") } finally { setLoading(false) } };
  useEffect(() => { if (!hasAuthToken && !trackToken) { sessionStorage.setItem("enytm-after-login", `${location.pathname}${location.search}`); nav("/login"); return } load(); const refresh = window.setInterval(() => { api(orderEndpoint).then(setOrder).catch(() => { }) }, 30000); return () => window.clearInterval(refresh) }, [id, trackToken]);
  const status = String(order?.status || "payment_pending");
  const isFailed = status === "failed" || order?.paymentStatus === "failed" || (status === "payment_pending" && (!order?.advancePaid || Number(order.advancePaid) <= 0));
  const shipped = ["packed", "shipped", "out_for_delivery", "delivered"].includes(status.toLowerCase());
  const cancelled = status === "cancelled";
  const balanceDue = Math.max(0, Number(order?.total || 0) - Number(order?.advancePaid || 0) - Number(order?.balancePaid || 0));
  const hasPartialBalanceDue = !cancelled && !isFailed && order?.paymentStatus !== "paid" && Number(order?.advancePaid || 0) > 0 && balanceDue > 0;
  // The steps array has 5 steps: 0: confirmed, 1: packed, 2: shipped, 3: out_for_delivery, 4: delivered
  // Only advance to step 1 (PACKED) when admin explicitly updates order status to 'packed'!
  const statusIndex = {
    payment_pending: -1,
    failed: -1,
    confirmed: 0,
    processing: 0,
    packed: 1,
    shipped: 2,
    out_for_delivery: 3,
    delivered: 4,
    cancelled: -1
  }[status] ?? -1;
  const statusLabel = status === "payment_pending" ? "PAYMENT PENDING" : status.replace(/_/g, " ").toUpperCase();
  const deliveryDate = order?.estimatedDeliveryDate ? new Date(order.estimatedDeliveryDate) : null;
  const formatDate = d => d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [refundTo, setRefundTo] = useState("original");
  const [cancelReason, setCancelReason] = useState("Changed my mind");
  const totalPaidForRefund = Number(order?.advancePaid || 0) + Number(order?.balancePaid || 0) ||
    (String(order?.paymentStatus || "").toLowerCase() === "paid" ? Number(order?.total || 0) : 0);
  const cancelOrder = () => {
    setRefundTo("original");
    setCancelReason("Changed my mind");
    setCancelModalOpen(true);
  };
  const submitCancelOrder = async () => {
    setActionBusy(true);
    setMessage("");
    try {
      const o = await api(`/orders/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ refundTo: totalPaidForRefund > 0 ? refundTo : "original", reason: cancelReason })
      });
      setOrder(o);
      setCancelModalOpen(false);
      const rs = String(o.refundStatus || "").toLowerCase();
      setMessage(
        rs === "completed"
          ? `Order cancelled. Refund of ₹${Number(o.refundedAmount || totalPaidForRefund).toLocaleString("en-IN")} completed to your original payment method.`
          : rs === "initiated"
            ? `Order cancelled. Refund of ₹${Number(o.refundedAmount || totalPaidForRefund).toLocaleString("en-IN")} initiated to your original payment method (5–7 business days).`
            : rs === "wallet_credited"
              ? `Order cancelled and ₹${Number(o.walletRefundAmount || totalPaidForRefund).toLocaleString("en-IN")} credited instantly to your ENYTM Wallet.`
              : rs === "not_required"
                ? "Order cancelled successfully."
                : "Order cancelled. Our team will process your refund shortly and notify you by email."
      );
    } catch (e) {
      setMessage(e.message || "Could not cancel the order.");
    } finally {
      setActionBusy(false);
    }
  };
  const payBalance = async () => {
    if (actionBusy || balancePayStage) return;
    setActionBusy(true);
    setBalancePayStage("opening");
    setMessage("");
    try {
      const balUrl = trackToken ? `/orders/${id}/balance/order?t=${encodeURIComponent(trackToken)}` : `/orders/${id}/balance/order`;
      const data = await api(balUrl, { method: "POST", body: JSON.stringify({ trackToken }) });
      await ensureRazorpayLoaded();
      if (!window.Razorpay) throw new Error("Razorpay Checkout could not load. Check your internet connection.");
      const ios = isIOSBrowser();
      const balCallbackUrl = `${window.location.origin}/api/checkout/callback?orderId=${encodeURIComponent(data.orderId)}&stage=balance&returnOrigin=${encodeURIComponent(window.location.origin)}`;
      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        name: "ENYTM APPARELS",
        description: `Remaining balance for Order ${order?.receipt || id}`,
        order_id: data.razorpayOrderId,
        prefill: {
          name: order?.customer?.name || "",
          email: order?.customer?.email || "",
          contact: order?.customer?.phone || ""
        },
        theme: { color: "#111111" },
        ...(ios ? { callback_url: balCallbackUrl, redirect: true } : {}),
        handler: async response => {
          setBalancePayStage("verifying");
          try {
            const result = await api("/checkout/verify", {
              method: "POST",
              body: JSON.stringify({ ...response, orderId: data.orderId, trackToken })
            });
            setOrder(result.order);
            window.dispatchEvent(new Event("enytm:catalog_refresh"));
            setMessage("Remaining payment received! Your order is now 100% paid and ready for dispatch.");
          } catch (e) {
            setMessage(e.message || "Payment verification is pending. Refresh the order shortly.");
          } finally {
            setBalancePayStage("");
            setActionBusy(false);
          }
        },
        modal: { ondismiss: () => { setBalancePayStage(""); setActionBusy(false); } }
      });
      rzp.on("payment.failed", r => {
        setBalancePayStage("");
        setMessage(r.error?.description || "Balance payment failed. Please try again.");
        setActionBusy(false);
      });
      rzp.open();
      window.setTimeout(() => {
        setBalancePayStage(prev => (prev === "opening" ? "" : prev));
        setActionBusy(false);
      }, 50);
    } catch (e) {
      setBalancePayStage("");
      setMessage(e.message || "Could not start balance payment.");
      setActionBusy(false);
    }
  };
  if (loading) return <main className="empty loading-page"><p className="eyebrow">ENYTM ORDER</p><h1>LOADING ORDER...</h1></main>;
  if (error || !order) return <main className="empty"><p className="eyebrow">ENYTM ORDER</p><h1>ORDER NOT FOUND</h1>{error && <div className="error">{error}</div>}<Link className="btn primary" to="/orders">BACK TO MY ORDERS</Link></main>;

  if (isFailed) {
    return (
      <main className="order-detail-page">
        <div className="order-detail-top">
          <div>
            <p className="eyebrow" style={{ color: "#ef4444" }}>ENYTM / PAYMENT FAILED</p>
            <h1>{order.receipt || order.id}</h1>
            <p className="muted">Attempted on {new Date(order.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })}</p>
          </div>
          <Link className="text-link" to="/orders">← MY ORDERS</Link>
        </div>

        <section className="order-status-card" style={{ borderColor: "rgba(239,68,68,0.3)", background: "rgba(239,68,68,0.04)" }}>
          <div className="order-status-head" style={{ borderBottom: "none", paddingBottom: 0 }}>
            <div>
              <span className="order-status-big" style={{ color: "#ef4444" }}>PAYMENT FAILED · ORDER NOT PLACED</span>
              <h2 style={{ color: "#aaa", fontSize: 14, marginTop: 8 }}>
                {order.failureReason || "Payment for this checkout attempt was not completed or failed. No order was placed."}
              </h2>
            </div>
          </div>
        </section>

        <div className="order-detail-grid">
          <section className="order-detail-main">
            <div className="order-panel">
              <div className="panel-head">
                <h2>ITEMS ATTEMPTED</h2>
                <span>{order.items?.length || 0} ITEM{order.items?.length === 1 ? "" : "S"}</span>
              </div>
              {(order.items || []).map((item, idx) => {
                const productHref = getItemProductHref(item);
                return (
                  <article
                    className="order-item-detail order-item-clickable"
                    key={`${item.productId}-${idx}`}
                    onClick={(e) => { if (!e.target.closest("a, button")) nav(productHref); }}
                  >
                    <Link to={productHref} aria-label={`View ${item.name}`}>
                      <img src={normalizeImageUrl(item.image) || item.image} alt={item.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = "/enytm-brand-logo.png"; }} />
                    </Link>
                    <div className="order-item-copy">
                      <Link to={productHref} className="order-item-title-link"><h3>{item.name}</h3></Link>
                      <p>Size: <b>{item.size || "—"}</b> · Qty: <b>{item.qty}</b></p>
                      <p className="muted">₹{Number(item.price).toLocaleString("en-IN")} each</p>
                    </div>
                    <strong>₹{(Number(item.price) * Number(item.qty)).toLocaleString("en-IN")}</strong>
                  </article>
                );
              })}
            </div>

            <div className="order-panel">
              <div className="panel-head">
                <h2>DELIVERY ADDRESS PROVIDED</h2>
                <MapPin size={18} />
              </div>
              <div className="delivery-address">
                <b>{order.customer?.name}</b>
                <p>{order.customer?.address}</p>
                <p>{order.customer?.city}, {order.customer?.state} — {order.customer?.pincode}</p>
                <p>{order.customer?.phone}</p>
              </div>
            </div>
          </section>

          <aside className="order-detail-side">
            <div className="order-panel price-panel">
              <div className="panel-head"><h2>PRICE DETAILS</h2></div>
              <div><span>Item total</span><b>₹{Number(order.subtotal || 0).toLocaleString("en-IN")}</b></div>
              <div><span>Shipping</span><b>{Number(order.shipping || 0) ? `₹${Number(order.shipping).toLocaleString("en-IN")}` : "FREE"}</b></div>
              {Number(order.buy2Discount || 0) > 0 && <div className="promo-line"><span>Promotional Discount</span><b className="discount-green">−₹{Number(order.buy2Discount).toLocaleString("en-IN")}</b></div>}
              {getOrderCouponDiscount(order) > 0 && <div className="coupon-summary-line"><span>Coupon ({order.couponCode})</span><b className="discount-green">−₹{getOrderCouponDiscount(order).toLocaleString("en-IN")}</b></div>}
              {Number(order.fullPaymentDiscount || 0) > 0 && <div className="promo-line"><span>Online Payment Discount (5% Off)</span><b className="discount-green">−₹{Number(order.fullPaymentDiscount).toLocaleString("en-IN")}</b></div>}
              <hr />
              <div className="grand"><span>ATTEMPT TOTAL</span><b>₹{Number(order.total || 0).toLocaleString("en-IN")}</b></div>
              <p className="payment-meta" style={{ color: "#ef4444" }}>Payment: FAILED · NO CHARGE COLLECTED</p>
            </div>

            <div className="order-actions-panel">
              <Link to="/checkout" className="btn primary full">RETRY CHECKOUT</Link>
              <Link to="/shop" className="btn outline full">CONTINUE SHOPPING</Link>
            </div>
          </aside>
        </div>
      </main>
    );
  }


  if (isFailed) {
    return (
      <main className="order-detail-page">
        <div className="order-detail-top">
          <div>
            <p className="eyebrow" style={{ color: "#ef4444" }}>ENYTM / PAYMENT FAILED</p>
            <h1>{order.receipt || order.id}</h1>
            <p className="muted">Attempted on {new Date(order.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })}</p>
          </div>
          <Link className="text-link" to="/orders">← MY ORDERS</Link>
        </div>
        <section className="order-status-card" style={{ borderColor: "rgba(239,68,68,0.3)", background: "rgba(239,68,68,0.04)" }}>
          <div className="order-status-head" style={{ borderBottom: "none", paddingBottom: 0 }}>
            <div>
              <span className="order-status-big" style={{ color: "#ef4444" }}>PAYMENT FAILED · ORDER NOT PLACED</span>
              <h2 style={{ color: "#aaa", fontSize: 14, marginTop: 8 }}>
                {order.failureReason || "Payment for this checkout attempt was not completed or failed. No order was placed."}
              </h2>
            </div>
          </div>
        </section>

        <div className="order-detail-grid">
          <section className="order-detail-main">
            <div className="order-panel">
              <div className="panel-head">
                <h2>ITEMS ATTEMPTED</h2>
                <span>{order.items?.length || 0} ITEM{order.items?.length === 1 ? "" : "S"}</span>
              </div>
              {(order.items || []).map((item, idx) => {
                const productHref = getItemProductHref(item);
                return (
                  <article
                    className="order-item-detail order-item-clickable"
                    key={`${item.productId}-${idx}`}
                    onClick={(e) => { if (!e.target.closest("a, button")) nav(productHref); }}
                  >
                    <Link to={productHref} aria-label={`View ${item.name}`}>
                      <img src={normalizeImageUrl(item.image) || item.image} alt={item.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = "/enytm-brand-logo.png"; }} />
                    </Link>
                    <div className="order-item-copy">
                      <Link to={productHref} className="order-item-title-link"><h3>{item.name}</h3></Link>
                      <p>Size: <b>{item.size || "—"}</b> · Qty: <b>{item.qty}</b></p>
                      <p className="muted">₹{Number(item.price).toLocaleString("en-IN")} each</p>
                    </div>
                    <strong>₹{(Number(item.price) * Number(item.qty)).toLocaleString("en-IN")}</strong>
                  </article>
                );
              })}
            </div>

            <div className="order-panel">
              <div className="panel-head">
                <h2>DELIVERY ADDRESS PROVIDED</h2>
                <MapPin size={18} />
              </div>
              <div className="delivery-address">
                <b>{order.customer?.name}</b>
                <p>{order.customer?.address}</p>
                <p>{order.customer?.city}, {order.customer?.state} — {order.customer?.pincode}</p>
                <p>{order.customer?.phone}</p>
              </div>
            </div>
          </section>

          <aside className="order-detail-side">
            <div className="order-panel price-panel">
              <div className="panel-head"><h2>PRICE DETAILS</h2></div>
              <div><span>Item total</span><b>₹{Number(order.subtotal || 0).toLocaleString("en-IN")}</b></div>
              <div><span>Shipping</span><b>{Number(order.shipping || 0) ? `₹${Number(order.shipping).toLocaleString("en-IN")}` : "FREE"}</b></div>
              {Number(order.buy2Discount || 0) > 0 && <div className="promo-line"><span>Promotional Discount</span><b className="discount-green">−₹{Number(order.buy2Discount).toLocaleString("en-IN")}</b></div>}
              {getOrderCouponDiscount(order) > 0 && <div className="coupon-summary-line"><span>Coupon ({order.couponCode})</span><b className="discount-green">−₹{getOrderCouponDiscount(order).toLocaleString("en-IN")}</b></div>}
              {Number(order.fullPaymentDiscount || 0) > 0 && <div className="promo-line"><span>Online Payment Discount (5% Off)</span><b className="discount-green">−₹{Number(order.fullPaymentDiscount).toLocaleString("en-IN")}</b></div>}
              <hr />
              <div className="grand"><span>ATTEMPT TOTAL</span><b>₹{Number(order.total || 0).toLocaleString("en-IN")}</b></div>
              <p className="payment-meta" style={{ color: "#ef4444" }}>Payment: FAILED · NO CHARGE COLLECTED</p>
            </div>

            <div className="order-actions-panel">
              <Link to="/checkout" className="btn primary full">RETRY CHECKOUT</Link>
              <Link to="/shop" className="btn outline full">CONTINUE SHOPPING</Link>
            </div>
          </aside>
        </div>
      </main>
    );
  }

  const steps = [
    ["confirmed", "ORDER CONFIRMED", "We received your order."],
    ["packed", "PACKED", "Your order is being prepared."],
    ["shipped", "SHIPPED", "Your package is on the way."],
    ["out_for_delivery", "OUT FOR DELIVERY", "Your package is arriving today."],
    ["delivered", "DELIVERED", "Delivered to your address."]
  ];
  return <main className="order-detail-page">
    <div className="order-detail-top"><div><p className="eyebrow">ENYTM / ORDER DETAILS</p><h1>{order.receipt || order.id}</h1><p className="muted">Placed on {new Date(order.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })}</p></div><Link className="text-link" to="/orders">← MY ORDERS</Link></div>
    {message && <div className="order-action-message">{message}</div>}
    {hasPartialBalanceDue && (
      <section className={`order-balance-banner ${payBalanceFromMail || status === "packed" ? "is-urgent" : ""}`}>
        <div>
          <p className="eyebrow">{status === "packed" ? "ORDER PACKED · PAYMENT REQUIRED FOR DISPATCH" : "30% ADVANCE PAID · BALANCE PENDING"}</p>
          <h2>Remaining Balance: ₹{balanceDue.toLocaleString("en-IN")}</h2>
          <p>
            {status === "packed"
              ? "Your ENYTM order is packed and ready to ship. Complete the remaining 70% payment below right on our website so we can dispatch immediately."
              : `You paid ₹${Number(order.advancePaid || 0).toLocaleString("en-IN")} advance. Complete the remaining ₹${balanceDue.toLocaleString("en-IN")} anytime or when packed.`}
          </p>
        </div>
        <button type="button" className="btn primary" disabled={actionBusy} onClick={payBalance}>
          {actionBusy ? "OPENING RAZORPAY..." : `PAY REMAINING ₹${balanceDue.toLocaleString("en-IN")}`}
        </button>
      </section>
    )}
    <section className="order-status-card">
      <div className="order-status-head"><div><span className={`order-status-big ${cancelled ? "cancelled" : ""}`}>{cancelled ? "ORDER CANCELLED" : statusLabel}</span><h2>{cancelled ? "This order has been cancelled." : deliveryDate ? `Estimated delivery: ${formatDate(deliveryDate)}` : "Delivery date will be updated soon."}</h2></div>{!cancelled && <Truck size={30} />}</div>
      {!cancelled ? (
        <div className="order-timeline">{steps.map((step, i) => { const active = i <= statusIndex; return <div className={`timeline-step ${active ? "active" : ""}`} key={step[0]}><div className="timeline-dot">{active ? <CheckCircle size={16} /> : <span>{i + 1}</span>}</div><div><b>{step[1]}</b><small>{step[2]}</small></div></div> })}</div>
      ) : (
        <div className="order-refund-summary-card">
          <div className="order-refund-grid">
            <div>
              <span>REFUND STATUS</span>
              <strong className={`refund-st-${String(order.refundStatus || "pending").toLowerCase()}`}>
                {String(order.refundStatus || "pending").replace(/_/g, " ").toUpperCase()}
              </strong>
            </div>
            <div>
              <span>REFUND AMOUNT</span>
              <strong>₹{Number(order.refundedAmount || order.walletRefundAmount || totalPaidForRefund || 0).toLocaleString("en-IN")}</strong>
            </div>
            <div>
              <span>DESTINATION</span>
              <strong>{order.refundDestination === "wallet" ? "ENYTM Wallet (Instant)" : (order.refundDestination === "original" ? "Original Payment Method (5–7 days)" : "—")}</strong>
            </div>
            {order.refundIds?.length ? (
              <div>
                <span>GATEWAY REFUND ID</span>
                <strong style={{ fontFamily: "monospace" }}>{order.refundIds.join(", ")}</strong>
              </div>
            ) : null}
          </div>
          {order.refundDestination === "wallet" && order.refundStatus === "wallet_credited" && (
            <Link to="/wallet" className="btn outline" style={{ marginTop: 12, display: "inline-flex", width: "fit-content" }}>
              VIEW ENYTM WALLET <ArrowRight size={14} />
            </Link>
          )}
        </div>
      )}
    </section>
    <div className="order-detail-grid">
      <section className="order-detail-main">
        <div className="order-panel"><div className="panel-head"><h2>ITEMS</h2><span>{order.items?.length || 0} ITEM{order.items?.length === 1 ? "" : "S"}</span></div>{(order.items || []).map((item, idx) => { const productHref = getItemProductHref(item); return <article className="order-item-detail order-item-clickable" key={`${item.productId}-${idx}`} onClick={(e) => { if (!e.target.closest("a, button")) nav(productHref); }}><Link to={productHref} aria-label={`View ${item.name}`}><img src={normalizeImageUrl(item.image) || item.image} alt={item.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = "/enytm-brand-logo.png"; }} /></Link><div className="order-item-copy"><Link to={productHref} className="order-item-title-link"><h3>{item.name}</h3></Link><p>Size: <b>{item.size || "—"}</b> · Qty: <b>{item.qty}</b></p><p className="muted">₹{Number(item.price).toLocaleString("en-IN")} each</p>{status === "delivered" && <div style={{ marginTop: 8 }}><button type="button" className="btn-order-review" onClick={(e) => { e.stopPropagation(); setReviewModalTarget({ item, order }); }}><Star size={12} fill="#caa472" color="#caa472" /> Rate &amp; Review Product</button></div>}</div><strong>₹{(Number(item.price) * Number(item.qty)).toLocaleString("en-IN")}</strong></article>; })}</div>
        {order.tracking?.trackingNumber && <div className="order-panel tracking-panel"><div className="panel-head"><h2>TRACK SHIPMENT</h2><span>{order.tracking.courier}</span></div><div className="tracking-row"><Package size={22} /><div><b>{order.tracking.trackingNumber}</b><small>Tracking number</small></div>{order.tracking.trackingUrl && <a className="btn outline" href={order.tracking.trackingUrl} target="_blank" rel="noreferrer">TRACK NOW <ArrowRight size={15} /></a>}</div></div>}
        <div className="order-panel"><div className="panel-head"><h2>DELIVERY ADDRESS</h2><MapPin size={18} /></div><div className="delivery-address"><b>{order.customer?.name}</b><p>{order.customer?.address}</p><p>{order.customer?.city}, {order.customer?.state} — {order.customer?.pincode}</p><p>{order.customer?.phone}</p></div></div>
      </section>
      <aside className="order-detail-side">
        <div className="order-panel price-panel"><div className="panel-head"><h2>PRICE DETAILS</h2></div><div><span>Item total</span><b>₹{Number(order.subtotal || 0).toLocaleString("en-IN")}</b></div><div><span>Shipping</span><b>{Number(order.shipping || 0) ? `₹${Number(order.shipping).toLocaleString("en-IN")}` : "FREE"}</b></div>{Number(order.buy2Discount || 0) > 0 && <div className="promo-line"><span>Promotional Discount</span><b className="discount-green">−₹{Number(order.buy2Discount).toLocaleString("en-IN")}</b></div>}{getOrderCouponDiscount(order) > 0 && <div className="coupon-summary-line"><span>Coupon ({order.couponCode})</span><b className="discount-green">−₹{getOrderCouponDiscount(order).toLocaleString("en-IN")}</b></div>}{Number(order.fullPaymentDiscount || 0) > 0 && <div className="promo-line"><span>Online Payment Discount (5% Off)</span><b className="discount-green">−₹{Number(order.fullPaymentDiscount).toLocaleString("en-IN")}</b></div>}{Number(order.codFee || 0) > 0 && <div><span>COD fee</span><b style={{ color: "#e6c69c" }}>+₹{Number(order.codFee).toLocaleString("en-IN")}</b></div>}<hr /><div className="grand"><span>ORDER TOTAL</span><b>₹{Number(order.total || 0).toLocaleString("en-IN")}</b></div>{(order.paymentPlan === "cod_advance" || order.paymentPlan === "partial" || Number(order.advancePaid || 0) > 0 && order.paymentMethod === "cod") ? (<><div><span>Payment method</span><b>Partial Payment (30% Advance)</b></div><div><span>Advance paid online (30%)</span><b style={{ color: "#4ade80" }}>₹{Number(order.advancePaid || 0).toLocaleString("en-IN")}</b></div>{Number(order.balancePaid || 0) > 0 && <div><span>Remaining balance paid (70%)</span><b style={{ color: "#4ade80" }}>₹{Number(order.balancePaid || 0).toLocaleString("en-IN")}</b></div>}<div><span>Balance due before dispatch</span><b style={{ color: balanceDue > 0 ? "#fbbf24" : "#4ade80" }}>{balanceDue > 0 ? `₹${balanceDue.toLocaleString("en-IN")}` : "₹0 (Fully Paid)"}</b></div></>) : order.paymentMethod === "cod" ? (<><div><span>Payment method</span><b>Cash on Delivery (COD)</b></div><div><span>Payable on delivery</span><b style={{ color: order.paymentStatus === "paid" ? "#4ade80" : "#e6c69c" }}>{order.paymentStatus === "paid" ? "₹0 (Paid on Delivery)" : `₹${Number(order.total || 0).toLocaleString("en-IN")}`}</b></div></>) : (<><div><span>Payment method</span><b>Online Payment (100% Prepaid)</b></div><div><span>Amount paid online</span><b style={{ color: "#4ade80" }}>₹{Number(order.advancePaid || order.total || 0).toLocaleString("en-IN")}</b></div><div><span>Balance due on delivery</span><b style={{ color: "#4ade80" }}>₹0 (Fully Paid)</b></div></>)}<p className="payment-meta">Payment: {order.paymentMethod === "cod" ? ((order.paymentPlan === "cod_advance" || Number(order.advancePaid || 0) > 0) ? "30% ADVANCE" : "CASH ON DELIVERY") : String(order.paymentMethod || "online").toUpperCase()} · {String(order.paymentStatus || "").replace(/_/g, " ").toUpperCase()}</p>{hasPartialBalanceDue && <button className="btn primary full" disabled={actionBusy} onClick={payBalance}>{actionBusy ? "PROCESSING..." : `PAY REMAINING ₹${balanceDue.toLocaleString("en-IN")}`}</button>}</div>
        <div className="order-panel delivery-summary"><div className="panel-head"><h2>DELIVERY</h2><CalendarDays size={18} /></div><b>{deliveryDate ? formatDate(deliveryDate) : "To be confirmed"}</b><p className="muted">Standard delivery</p></div>
        <div className="order-actions-panel">{hasAuthToken ? (!cancelled && <><button className="btn primary full" disabled={actionBusy || shipped} onClick={cancelOrder}>{shipped ? "CANCELLATION CLOSED" : actionBusy ? "PROCESSING..." : "CANCEL ORDER"}</button><p className="action-note">{shipped ? "This order is already packed and can no longer be cancelled." : "Cancellation is available until the order is packed."}</p></>) : (<><Link className="btn primary full" to="/login" onClick={() => sessionStorage.setItem("enytm-after-login", `${location.pathname}${location.search}`)}>LOGIN TO MANAGE ORDER</Link><p className="action-note">Sign in to cancel your order or rate delivered items.</p></>)}<Link className="btn outline full" to="/shop">CONTINUE SHOPPING</Link></div>
      </aside>
    </div>
    {cancelModalOpen && (
      <div className="enytm-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="cancel-modal-title" onClick={() => !actionBusy && setCancelModalOpen(false)}>
        <div className="enytm-modal-box order-cancel-modal" onClick={(e) => e.stopPropagation()}>
          <div className="order-cancel-modal-head">
            <div>
              <p className="eyebrow">ORDER CANCELLATION &amp; REFUND</p>
              <h2 id="cancel-modal-title">Cancel Order {order.receipt || order.id}</h2>
            </div>
            <button type="button" className="icon-btn" onClick={() => !actionBusy && setCancelModalOpen(false)} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          {totalPaidForRefund > 0 ? (
            <>
              <div className="order-cancel-amount-box">
                <span>ELIGIBLE REFUND AMOUNT</span>
                <strong>₹{totalPaidForRefund.toLocaleString("en-IN")}</strong>
              </div>
              <p className="order-cancel-label">CHOOSE REFUND DESTINATION</p>
              <div className="order-refund-options">
                <button
                  type="button"
                  className={`order-refund-opt ${refundTo === "original" ? "active" : ""}`}
                  onClick={() => setRefundTo("original")}
                >
                  <div>
                    <strong>Original Payment Method</strong>
                    <small>Refunded via Razorpay to your UPI / Card / Bank within 5–7 business days.</small>
                  </div>
                </button>
                <button
                  type="button"
                  className={`order-refund-opt ${refundTo === "wallet" ? "active" : ""}`}
                  onClick={() => setRefundTo("wallet")}
                >
                  <div>
                    <strong>ENYTM Wallet (Instant Credit)</strong>
                    <small>Credited immediately as ₹{totalPaidForRefund.toLocaleString("en-IN")} into your ENYTM Wallet.</small>
                  </div>
                </button>
              </div>
            </>
          ) : (
            <p className="order-cancel-note">No online payment was captured for this order. Cancelling will close the order immediately.</p>
          )}
          <label className="order-cancel-reason-field">
            <span>REASON FOR CANCELLATION</span>
            <select value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}>
              <option value="Changed my mind">Changed my mind</option>
              <option value="Ordered wrong size or color">Ordered wrong size or color</option>
              <option value="Delivery timeline concern">Delivery timeline concern</option>
              <option value="Found another item">Found another item</option>
              <option value="Other">Other</option>
            </select>
          </label>
          <div className="order-cancel-actions">
            <button type="button" className="btn outline" disabled={actionBusy} onClick={() => setCancelModalOpen(false)}>KEEP ORDER</button>
            <button type="button" className="btn primary" disabled={actionBusy} onClick={submitCancelOrder}>
              {actionBusy ? "PROCESSING REFUND..." : (totalPaidForRefund > 0 ? `CANCEL & REFUND ₹${totalPaidForRefund.toLocaleString("en-IN")}` : "CONFIRM CANCELLATION")}
            </button>
          </div>
        </div>
      </div>
    )}
    {reviewModalTarget && (
      <WriteReviewModal
        item={reviewModalTarget.item}
        order={reviewModalTarget.order}
        onClose={() => setReviewModalTarget(null)}
      />
    )}
    <PaymentLoadingOverlay
      phase={balancePayStage}
      amount={balanceDue}
      onCancel={() => {
        setBalancePayStage("");
        setActionBusy(false);
      }}
    />
  </main>
}

function getOrderCouponDiscount(order) {
  if (!order) return 0;
  if (order.couponDiscount !== undefined && order.couponDiscount !== null) {
    return Number(order.couponDiscount) || 0;
  }
  return order.couponCode && !Number(order.buy2Discount || 0) ? (Number(order.discount) || 0) : 0;
}

function OrderSuccess() {
  const location = useLocation();
  const nav = useNavigate();
  const { cart, removeFromCart } = useCart();
  const id = location.pathname.split("/").pop();
  const trackToken = useMemo(() => new URLSearchParams(location.search || "").get("t") || "", [location.search]);
  const shouldClearCart = useMemo(() => new URLSearchParams(location.search || "").get("clearCart") === "1", [location.search]);

  // Instant retrieval from pre-cached order if available from checkout
  const cachedOrder = useMemo(() => {
    try {
      const stored = sessionStorage.getItem(`enytm-order-cache-${id}`);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  }, [id]);

  const [order, setOrder] = useState(cachedOrder);
  const [loading, setLoading] = useState(!cachedOrder);
  const [error, setError] = useState("");
  const [reviewModalTarget, setReviewModalTarget] = useState(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    const hasToken = Boolean(localStorage.getItem("enytm-token"));
    if (!hasToken && !trackToken) {
      sessionStorage.setItem("enytm-after-login", `/order-success/${id}`);
      nav("/login", { replace: true });
      return;
    }
    let isMounted = true;
    const orderEndpoint = trackToken ? `/orders/${id}?t=${encodeURIComponent(trackToken)}` : `/orders/${id}`;
    (async () => {
      try {
        if (!order) setLoading(true);
        const data = await api(orderEndpoint);
        if (isMounted) {
          setOrder(data);
          sessionStorage.setItem(`enytm-order-cache-${id}`, JSON.stringify(data));
          if (shouldClearCart || data?.paymentStatus === "paid") {
            try {
              const rawPending = localStorage.getItem("enytm_pending_checkout");
              const pending = rawPending ? JSON.parse(rawPending) : null;
              if (pending?.orderId === id || !pending?.orderId) {
                localStorage.removeItem("enytm_pending_checkout");
              }
              const keysToClear = Array.isArray(pending?.itemKeys) && pending.itemKeys.length
                ? pending.itemKeys
                : cart.filter(c => (data?.items || []).some(it => Number(it.productId) === Number(c.id || c.productId))).map(c => c.key);
              keysToClear.forEach(k => removeFromCart(k));
            } catch { }
          }
        }
      } catch (err) {
        if (isMounted && !order) setError(err.message || "Could not fetch order details.");
      } finally {
        if (isMounted) setLoading(false);
      }
    })();
    return () => { isMounted = false; };
  }, [id, nav, trackToken, shouldClearCart]);

  if (loading) {
    return (
      <main className="checkout-page" aria-live="polite">
        <PaymentLoadingOverlay phase="verifying" amount={order?.advancePaid || order?.total} />
      </main>
    );
  }

  if (error || !order) {
    return (
      <main className="empty">
        <p className="eyebrow">ENYTM APPARELS</p>
        <h1>ORDER NOT FOUND</h1>
        <p className="muted" style={{ margin: "10px 0 20px" }}>{error || "We could not find the requested order."}</p>
        <Link className="btn primary" to="/orders">VIEW ALL ORDERS</Link>
      </main>
    );
  }

  // If order status is failed or payment was never completed, DO NOT show success tick
  const isFailedOrder = order.status === "failed" || order.paymentStatus === "failed" || (order.status === "payment_pending" && (!order.advancePaid || Number(order.advancePaid) <= 0));
  if (isFailedOrder) {
    return (
      <main className="order-success-page order-failed-page">
        <div className="order-success-hero order-failed-hero">
          <div className="ecommerce-failed-animation-wrap">
            <X size={44} className="order-failed-cross-icon" strokeWidth={2.5} />
          </div>
          <p className="eyebrow" style={{ color: "#ef4444" }}>PAYMENT NOT COMPLETED</p>
          <h1 className="order-success-title" style={{ color: "#ef4444" }}>ORDER NOT PLACED</h1>
          <p className="order-success-subtitle">
            {order.failureReason || "This order could not be placed because payment was not completed or failed. Any money debited will be refunded automatically by your bank."}
          </p>

          <div className="order-success-receipt-badge" style={{ borderColor: "#ef4444" }}>
            <span>ATTEMPT REF</span>
            <strong>{order.receipt || order.id}</strong>
          </div>
        </div>

        <div className="order-success-actions" style={{ maxWidth: 400, margin: "30px auto 0" }}>
          <Link to="/checkout" className="btn primary full order-success-btn">
            TRY CHECKOUT AGAIN
          </Link>
          <Link to="/shop" className="btn outline full order-success-btn">
            RETURN TO SHOP
          </Link>
        </div>
      </main>
    );
  }

  const isCOD = order.paymentMethod === "cod";
  const advancePaid = Number(order.advancePaid || 0);
  const total = Number(order.total || 0);
  const balanceRemaining = Math.max(0, total - advancePaid - Number(order.balancePaid || 0));

  return (
    <main className="order-success-page">
      <div className="order-success-hero">
        <div className="ecommerce-check-animation-wrap">
          <svg className="ecommerce-checkmark-svg" viewBox="0 0 52 52">
            <circle className="ecommerce-checkmark-circle" cx="26" cy="26" r="24" fill="none" />
            <path className="ecommerce-checkmark-check" fill="none" d="M14.1 27.2l7.1 7.2 16.7-16.8" />
          </svg>
        </div>
        <p className="eyebrow order-success-eyebrow">ORDER PLACED SUCCESSFULLY</p>
        <h1 className="order-success-title">THANK YOU FOR YOUR ORDER</h1>
        <p className="order-success-subtitle">
          Your order has been placed and payment confirmed. A detailed order confirmation email and WhatsApp update have been triggered to your contact details.
        </p>

        <div className="order-success-receipt-badge">
          <span>ORDER ID</span>
          <strong>{order.receipt || order.id}</strong>
        </div>
      </div>

      <div className="order-success-card-grid">
        {/* Left Column: Summary & Items */}
        <div className="order-success-main-col">
          <div className="order-success-box">
            <div className="order-success-box-head">
              <h3>ITEMS IN YOUR ORDER ({order.items?.length || 0})</h3>
            </div>
            <div className="order-success-items-list">
              {(order.items || []).map((item, idx) => {
                const productHref = getItemProductHref(item);
                return (
                  <div
                    className="order-success-item-row order-item-clickable"
                    key={`${item.productId}-${idx}`}
                    onClick={(e) => { if (!e.target.closest("a, button")) nav(productHref); }}
                  >
                    <Link to={productHref} aria-label={`View ${item.name}`} style={{ flexShrink: 0, display: "block" }}>
                      <img src={normalizeImageUrl(item.image) || item.image} alt={item.name} className="order-success-item-img" onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = "/enytm-brand-logo.png"; }} />
                    </Link>
                    <div className="order-success-item-info">
                      <Link to={productHref} className="order-item-title-link">
                        <h4>{item.name}</h4>
                      </Link>
                      <p className="order-success-item-meta">
                        Size: <b>{item.size || "Standard"}</b> · Qty: <b>{item.qty}</b>
                      </p>
                      <span className="order-success-item-price">
                        ₹{Number(item.price || 0).toLocaleString("en-IN")}
                      </span>
                      {String(order.status).toLowerCase() === "delivered" && (
                        <div style={{ marginTop: 8 }}>
                          <button
                            type="button"
                            className="btn-order-review"
                            onClick={(e) => { e.stopPropagation(); setReviewModalTarget({ item, order }); }}
                          >
                            <Star size={12} fill="#caa472" color="#caa472" /> Rate &amp; Review Product
                          </button>
                        </div>
                      )}
                    </div>
                    <strong className="order-success-item-total">
                      ₹{(Number(item.price || 0) * Number(item.qty || 1)).toLocaleString("en-IN")}
                    </strong>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="order-success-box">
            <div className="order-success-box-head">
              <h3>SHIPPING & DELIVERY</h3>
            </div>
            <div className="order-success-shipping-info">
              <div className="order-success-address">
                <MapPin size={20} className="order-success-icon" />
                <div>
                  <strong>{order.customer?.name}</strong>
                  <p>{order.customer?.address}</p>
                  <p>{order.customer?.city}, {order.customer?.state} — {order.customer?.pincode}</p>
                  <p className="muted">Contact: {order.customer?.phone}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Payment & Next Actions */}
        <div className="order-success-side-col">
          <div className="order-success-box payment-summary-box">
            <div className="order-success-box-head">
              <h3>PAYMENT SUMMARY</h3>
            </div>
            <div className="order-success-calc-list">
              <div className="order-success-calc-row">
                <span>Subtotal</span>
                <b>₹{Number(order.subtotal || 0).toLocaleString("en-IN")}</b>
              </div>
              {Number(order.buy2Discount || 0) > 0 && (
                <div className="order-success-calc-row discount-row">
                  <span>Promotional Discount</span>
                  <b className="discount-green">−₹{Number(order.buy2Discount).toLocaleString("en-IN")}</b>
                </div>
              )}
              {getOrderCouponDiscount(order) > 0 && (
                <div className="order-success-calc-row discount-row">
                  <span>Coupon Discount ({order.couponCode})</span>
                  <b className="discount-green">−₹{getOrderCouponDiscount(order).toLocaleString("en-IN")}</b>
                </div>
              )}
              {Number(order.fullPaymentDiscount || 0) > 0 && (
                <div className="order-success-calc-row discount-row">
                  <span>Prepaid Discount (5% Off)</span>
                  <b className="discount-green">−₹{Number(order.fullPaymentDiscount).toLocaleString("en-IN")}</b>
                </div>
              )}
              <div className="order-success-calc-row">
                <span>Shipping</span>
                <b style={{ color: "#4ade80" }}>FREE</b>
              </div>
              {Number(order.codFee || 0) > 0 && (
                <div className="order-success-calc-row">
                  <span>COD Handling Fee</span>
                  <span style={{ color: "#e6c69c" }}>+₹{Number(order.codFee).toLocaleString("en-IN")}</span>
                </div>
              )}
              <hr className="order-success-divider" />
              <div className="order-success-calc-row grand-total-row">
                <span>Total Amount</span>
                <b className="order-grand-amount">₹{total.toLocaleString("en-IN")}</b>
              </div>

              {isCOD && (order.paymentPlan === "cod_advance" || Number(order.advancePaid || 0) > 0) ? (
                <div className="order-success-split-status">
                  <div className="split-badge advance-badge">
                    <span>30% Advance Paid Online:</span>
                    <strong>₹{advancePaid.toLocaleString("en-IN")}</strong>
                  </div>
                  {balanceRemaining > 0 && order.paymentStatus !== "paid" ? (
                    <div className="split-badge balance-badge">
                      <span>Remaining 70% Due Before Dispatch:</span>
                      <strong>₹{balanceRemaining.toLocaleString("en-IN")}</strong>
                    </div>
                  ) : (
                    <div className="split-badge full-badge">
                      <span>Remaining Balance Paid Online:</span>
                      <strong>₹{Number(order.balancePaid || 0).toLocaleString("en-IN")} (100% Settled)</strong>
                    </div>
                  )}
                </div>
              ) : isCOD ? (
                <div className="order-success-split-status">
                  <div className="split-badge balance-badge">
                    <span>Cash on Delivery {Number(order.codFee || 0) > 0 ? `(incl. ₹${order.codFee} COD fee)` : ""}:</span>
                    <strong>{order.paymentStatus === "paid" ? "Paid on Delivery" : `₹${total.toLocaleString("en-IN")} Payable on Delivery`}</strong>
                  </div>
                </div>
              ) : (
                <div className="order-success-split-status">
                  <div className="split-badge full-badge">
                    <span>Paid Online:</span>
                    <strong>₹{advancePaid || total} (100% Settled)</strong>
                  </div>
                </div>
              )}
            </div>

            <div className="order-success-actions">
              {isCOD && (order.paymentPlan === "cod_advance" || Number(order.advancePaid || 0) > 0) && balanceRemaining > 0 && order.paymentStatus !== "paid" && order.status !== "cancelled" && (
                <Link to={`/order/${order.id}?payBalance=1`} className="btn primary full order-success-btn">
                  PAY REMAINING BALANCE (₹{balanceRemaining.toLocaleString("en-IN")}) <ArrowRight size={16} />
                </Link>
              )}
              <a
                href={`https://wa.me/919405815466?text=${encodeURIComponent(
                  [
                    `Hi ENYTM! I just placed order *${order.receipt || order.id}*`,
                    ``,
                    ...(order.items || []).map(it => `• ${it.name} (Size: ${it.size || "Std"}, Qty: ${it.qty}) — ₹${(Number(it.price || 0) * Number(it.qty || 1)).toLocaleString("en-IN")}`),
                    ``,
                    `Total: ₹${total.toLocaleString("en-IN")}`,
                    isCOD && (order.paymentPlan === "cod_advance" || Number(order.advancePaid || 0) > 0)
                      ? `Payment: 30% Advance Paid (₹${advancePaid.toLocaleString("en-IN")}) | Remaining: ₹${balanceRemaining.toLocaleString("en-IN")}`
                      : isCOD
                        ? `Payment: Cash on Delivery (₹${total.toLocaleString("en-IN")} on delivery)`
                        : `Payment: Paid Online (₹${(advancePaid || total).toLocaleString("en-IN")})`,
                    `Delivery: ${order.customer?.name || ""}, ${order.customer?.address || ""}, ${order.customer?.city || ""}, ${order.customer?.state || ""} - ${order.customer?.pincode || ""} (${order.customer?.phone || ""})`
                  ].join("\n")
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn outline full order-success-btn"
              >
                GET ORDER DETAILS ON WHATSAPP <ExternalLink size={15} />
              </a>
              <Link to={trackToken ? `/order/${order.id}?t=${encodeURIComponent(trackToken)}` : `/order/${order.id}`} className="btn primary full order-success-btn">
                TRACK & MANAGE ORDER <ArrowRight size={16} />
              </Link>
              <Link to="/shop" className="btn outline full order-success-btn">
                CONTINUE SHOPPING
              </Link>
            </div>
          </div>
        </div>
      </div>
      {reviewModalTarget && (
        <WriteReviewModal
          item={reviewModalTarget.item}
          order={reviewModalTarget.order}
          onClose={() => setReviewModalTarget(null)}
        />
      )}
    </main>
  );
}

function CartPercentTagIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
      <circle cx="7.5" cy="7.5" r="1" fill="currentColor" />
      <path d="M10.5 14.5l4-4" />
      <circle cx="10.75" cy="11.25" r="0.6" fill="currentColor" />
      <circle cx="14.25" cy="13.75" r="0.6" fill="currentColor" />
    </svg>
  );
}

function Cart() {
  const {
    cart,
    selectedItems,
    toggleSelectItem,
    selectAll,
    selectedSubtotal,
    updateQty,
    updateSize,
    removeFromCart,
    addToWishlist
  } = useCart();
  const products = useProducts();
  const nav = useNavigate();
  const [oosMovedItems, setOosMovedItems] = useState([]);
  const [cartCouponCode, setCartCouponCode] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("enytm-pending-coupon") || "null");
      return saved?.code || "";
    } catch { return ""; }
  });
  const [cartAppliedCoupon, setCartAppliedCoupon] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("enytm-pending-coupon") || "null");
      return saved?.code ? saved : null;
    } catch { return null; }
  });
  const [cartCouponError, setCartCouponError] = useState("");
  const [cartCouponBusy, setCartCouponBusy] = useState(false);

  // Cart out-of-stock notification only - never silently auto-remove items from cart
  useEffect(() => {
    // Left empty intentionally to prevent auto-deletion of cart items on page reload
  }, []);

  const totalQty = selectedItems.reduce((s, i) => s + (Number(i.qty) || 0), 0);
  const qtyDiscountPct = totalQty >= 3 ? 0.15 : (totalQty >= 2 ? 0.10 : 0);
  const buy2Discount = Math.round(selectedSubtotal * qtyDiscountPct);
  const cartCouponDiscount = Number(cartAppliedCoupon?.discount || 0);
  const isFreeShipping = true;
  const shippingFee = 0;
  const finalPayable = Math.max(0, selectedSubtotal - buy2Discount - cartCouponDiscount);

  const applyCartCoupon = async () => {
    const code = String(cartCouponCode || "").trim().toUpperCase().replace(/\s+/g, "");
    if (!code) {
      setCartCouponError("Please enter a coupon code.");
      return;
    }
    if (!selectedItems.length) {
      setCartCouponError("Select at least one item to apply a coupon.");
      return;
    }
    setCartCouponBusy(true);
    setCartCouponError("");
    try {
      const result = await api("/coupons/validate", {
        method: "POST",
        body: JSON.stringify({ code, items: selectedItems })
      });
      setCartAppliedCoupon(result);
      setCartCouponCode(result.code);
      try { sessionStorage.setItem("enytm-pending-coupon", JSON.stringify(result)); } catch { }
    } catch (e) {
      setCartAppliedCoupon(null);
      try { sessionStorage.removeItem("enytm-pending-coupon"); } catch { }
      setCartCouponError(e?.message || "Invalid coupon code.");
    } finally {
      setCartCouponBusy(false);
    }
  };

  const removeCartCoupon = () => {
    setCartAppliedCoupon(null);
    setCartCouponCode("");
    setCartCouponError("");
    try { sessionStorage.removeItem("enytm-pending-coupon"); } catch { }
  };

  useEffect(() => {
    if (!cartAppliedCoupon?.code || !selectedItems.length) return;
    let active = true;
    api("/coupons/validate", {
      method: "POST",
      body: JSON.stringify({ code: cartAppliedCoupon.code, items: selectedItems })
    })
      .then(res => {
        if (!active) return;
        setCartAppliedCoupon(res);
        try { sessionStorage.setItem("enytm-pending-coupon", JSON.stringify(res)); } catch { }
      })
      .catch(e => {
        if (!active) return;
        setCartAppliedCoupon(null);
        try { sessionStorage.removeItem("enytm-pending-coupon"); } catch { }
        setCartCouponError(e?.message || "Coupon no longer applies to selected items.");
      });
    return () => { active = false; };
  }, [selectedSubtotal, totalQty]);
  const neededForFree = 0;
  const progressPct = 100;
  const allSelected = cart.length > 0 && selectedItems.length === cart.length;

  return (
    <main className="cart-page">
      <div className="page-heading compact cart-hero-heading">
        <div className="cart-eyebrow-row">
          <span className="cart-eyebrow-line" aria-hidden="true" />
          <p className="eyebrow">YOUR SELECTION</p>
          <span className="cart-eyebrow-line cart-eyebrow-line-right" aria-hidden="true" />
        </div>
        <h1>SHOPPING BAG</h1>
        <div className="cart-heading-bag-icon" aria-hidden="true">
          <ShoppingBag size={24} strokeWidth={1.75} />
        </div>
      </div>
      {!cart.length ? (
        <div className="empty">
          <ShoppingBag size={50} />
          <h2>Your bag is empty.</h2>
          <p style={{ color: "#888", margin: "10px 0 25px" }}>Explore our Drop 001 oversized tees, hoodies, and lowers.</p>
          <Link className="btn primary" to="/shop">SHOP NOW</Link>
        </div>
      ) : (
        <div className="cart-layout">
          <div className="cart-items-column">
            {/* Free shipping banner */}
            <div className="free-shipping-bar-card">
              <div className="free-shipping-text-row">
                <div className="shipping-icon-label">
                  <span className="cart-card-icon-wrap" aria-hidden="true">
                    <Truck size={20} strokeWidth={1.75} />
                  </span>
                  <span className="cart-card-vdivider" aria-hidden="true" />
                  <div className="shipping-copy-stack">
                    <strong className="shipping-title-line">FREE SHIPPING ACROSS INDIA</strong>
                    <span className="shipping-sub-line">ON ALL ORDERS</span>
                  </div>
                </div>
                <span className="shipping-pct">FREE</span>
              </div>
            </div>

            {(() => {
              const isUnlocked = totalQty >= 2;
              const title = totalQty >= 3
                ? "BUY 3, GET 15% OFF UNLOCKED!"
                : totalQty === 2
                  ? "BUY 2, GET 10% OFF UNLOCKED!"
                  : "VOLUME SAVINGS";
              const subtitle = totalQty >= 3
                ? <>Automatic 15% volume discount (saving ₹{buy2Discount.toLocaleString("en-IN")}) applied.</>
                : totalQty === 2
                  ? <>Automatic 10% discount (saving ₹{buy2Discount.toLocaleString("en-IN")}) applied — <b>Add 1 more piece to unlock 15% OFF!</b></>
                  : <>Buy 2, get <b>10% OFF</b> · Buy 3 or more, get <b>15% OFF</b>! Add pieces to your bag to unlock.</>;
              return (
                <div className={`cart-promo-banner ${isUnlocked ? "active" : "hint"}`}>
                  {isUnlocked && (
                    <span className="cart-promo-ribbon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
                        <path d="M3 18h18v2H3v-2zm0-2L2 7l5.5 4L12 4l4.5 7L22 7l-1 9H3z" />
                      </svg>
                    </span>
                  )}
                  <span className="cart-card-icon-wrap" aria-hidden="true">
                    <CartPercentTagIcon />
                  </span>
                  <span className="cart-card-vdivider" aria-hidden="true" />
                  <div className="cart-promo-copy">
                    <strong>{title}</strong>
                    <span>{subtitle}</span>
                  </div>
                </div>
              );
            })()}

            {oosMovedItems.length > 0 && (
              <div className="cart-oos-banner">
                <div className="cart-oos-banner-header">
                  <Heart size={16} style={{ color: "#cbb89a" }} />
                  <strong>OUT OF STOCK ITEM MOVED TO WISHLIST</strong>
                  <button className="cart-oos-close" onClick={() => setOosMovedItems([])} aria-label="Dismiss">✕</button>
                </div>
                <p>
                  {oosMovedItems.map(m => `"${m.name}" (Size ${m.size})`).join(", ")} {oosMovedItems.length === 1 ? "is" : "are"} currently out of stock and {oosMovedItems.length === 1 ? "has" : "have"} been automatically moved to your <Link to="/wishlist" className="cart-oos-wishlist-link">Wishlist</Link>.
                </p>
              </div>
            )}

            {/* SELECT ALL ITEMS BAR */}
            <div className="cart-select-all-bar">
              <label className="cart-checkbox-label">
                <input
                  type="checkbox"
                  className="cart-native-checkbox"
                  checked={allSelected}
                  onChange={(e) => selectAll(e.target.checked)}
                />
                <span className={`cart-custom-checkbox ${allSelected ? "checked" : ""}`}>
                  {allSelected && <Check size={12} strokeWidth={3} />}
                </span>
                <span className="cart-card-vdivider cart-card-vdivider-sm" aria-hidden="true" />
                <span className="cart-select-all-text">
                  SELECT ALL ({selectedItems.length}/{cart.length} ITEMS SELECTED)
                </span>
              </label>
              {!allSelected && (
                <button
                  type="button"
                  className="cart-select-all-btn"
                  onClick={() => selectAll(true)}
                >
                  SELECT ALL
                </button>
              )}
            </div>

            <div className="cart-items">
              {cart.map((i) => {
                const prod = products?.find(p => String(p.id) === String(i.id));
                const cartVariant = prod?.colorVariants?.find(v => String(v.id) === String(i.variantId) || v.slug === i.variantSlug);
                const availableSizes = cartVariant?.sizes?.length
                  ? cartVariant.sizes
                  : (prod?.sizes?.length ? prod.sizes : (isPoloProduct(prod || i) ? POLO_SIZES : ["S", "M", "L", "XL", "XXL"]));
                const isItemSelected = i.selected !== false;
                const isCustomItem = Boolean(i.isCustom || String(i.id || "").startsWith("custom-"));
                const targetProductId = i.parentId || i.id;
                const colorParam = i.variantSlug || (i.variantId && i.variantId !== "default" ? i.variantId : "");
                const itemHref = isCustomItem
                  ? (i.customId ? `/customize?design=${encodeURIComponent(i.customId)}` : "/customize")
                  : `/product/${targetProductId}${colorParam ? `?color=${encodeURIComponent(colorParam)}` : ""}`;
                return (
                  <div className={`cart-item ${!isItemSelected ? "unselected" : ""}`} key={i.key}>
                    <div className="cart-item-select-col">
                      <label className="cart-item-select-wrap" title={isItemSelected ? "Deselect item from checkout" : "Select item for checkout"}>
                        <input
                          type="checkbox"
                          className="cart-native-checkbox"
                          checked={isItemSelected}
                          onChange={() => toggleSelectItem(i.key)}
                        />
                        <span className={`cart-custom-checkbox ${isItemSelected ? "checked" : ""}`}>
                          {isItemSelected && <Check size={12} strokeWidth={3} />}
                        </span>
                      </label>
                    </div>
                    <Link to={itemHref} className="cart-item-img-link" aria-label={`View ${i.name}`}>
                      <img src={normalizeImageUrl(i.image)} alt={i.name} />
                    </Link>
                    <div className="cart-item-info">
                      <div>
                        <Link to={itemHref} className="cart-item-title-link">
                          <h3>{i.name}</h3>
                        </Link>
                        <CartSizeDropdown
                          currentSize={i.size}
                          availableSizes={availableSizes}
                          sizeStock={cartVariant?.sizeStock || prod?.sizeStock || {}}
                          onSelect={(newSize) => updateSize(i.key, newSize)}
                        />
                      </div>
                      <strong>₹{(i.price * i.qty).toLocaleString("en-IN")}</strong>
                      <div className="cart-bottom">
                        <div className="quantity">
                          <button onClick={() => updateQty(i.key, i.qty - 1)} aria-label="Decrease quantity">
                            <Minus size={14} />
                          </button>
                          <b>{i.qty}</b>
                          <button onClick={() => updateQty(i.key, i.qty + 1)} aria-label="Increase quantity">
                            <Plus size={14} />
                          </button>
                        </div>
                        <button className="remove" onClick={() => removeFromCart(i.key)}>
                          <Trash2 size={15} /> REMOVE
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <aside className="summary">
            <h2>ORDER SUMMARY</h2>
            <div>
              <span>Subtotal ({totalQty} selected piece{totalQty === 1 ? "" : "s"})</span>
              <b>₹{selectedSubtotal.toLocaleString("en-IN")}</b>
            </div>
            {buy2Discount > 0 && (
              <div className="promo-line">
                <span>Promotional Offer (Buy {totalQty >= 3 ? "3, Get 15%" : "2, Get 10%"} Off)</span>
                <b className="discount-green">−₹{buy2Discount.toLocaleString("en-IN")}</b>
              </div>
            )}
            {cartAppliedCoupon && (
              <div className="coupon-summary-line">
                <span>Coupon ({cartAppliedCoupon.code})</span>
                <b className="discount-green">−₹{cartCouponDiscount.toLocaleString("en-IN")}</b>
              </div>
            )}
            <div className="checkout-coupon-row" style={{ marginTop: 12 }}>
              <input
                aria-label="Coupon code"
                className={cartCouponError ? "coupon-input-invalid" : ""}
                placeholder="Enter coupon code"
                value={cartCouponCode}
                onChange={(e) => {
                  setCartCouponCode(e.target.value.toUpperCase());
                  if (cartCouponError) setCartCouponError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (!cartAppliedCoupon && cartCouponCode.trim() && !cartCouponBusy) applyCartCoupon();
                  }
                }}
                disabled={!!cartAppliedCoupon}
              />
              {cartAppliedCoupon ? (
                <button type="button" className="btn outline" onClick={removeCartCoupon}>
                  REMOVE
                </button>
              ) : (
                <button
                  type="button"
                  className="btn outline"
                  disabled={cartCouponBusy || !cartCouponCode.trim()}
                  onClick={applyCartCoupon}
                >
                  {cartCouponBusy ? "CHECKING..." : "APPLY"}
                </button>
              )}
            </div>
            {cartCouponError && (
              <p className="coupon-error" role="alert">
                <AlertCircle size={13} /> {cartCouponError}
              </p>
            )}
            {cartAppliedCoupon && (
              <p className="coupon-success">
                ✓ {cartAppliedCoupon.code} applied — you save ₹{cartCouponDiscount.toLocaleString("en-IN")}
              </p>
            )}
            <div>
              <span>Shipping</span>
              <b>FREE</b>
            </div>
            <div className="cart-prepaid-hint">
              <Tag size={13} />
              <span>Extra 5% discount applies when paying online via Razorpay at checkout!</span>
            </div>
            <hr />
            <div className="total cart-final-total-row">
              <span>FINAL TOTAL</span>
              <b className="cart-final-amount">₹{finalPayable.toLocaleString("en-IN")}</b>
            </div>
            <button
              className={`btn primary full ${totalQty === 0 ? "btn-disabled-selection" : ""}`}
              disabled={totalQty === 0}
              onClick={() => {
                if (totalQty === 0) return;
                if (!localStorage.getItem("enytm-token")) {
                  sessionStorage.setItem("enytm-after-login", "/checkout");
                  nav("/login");
                } else nav("/checkout");
              }}
            >
              {totalQty === 0 ? "SELECT ITEMS TO CHECKOUT" : `PROCEED TO CHECKOUT (${totalQty})`} <ArrowRight />
            </button>
            <div className="cart-trust-badges">
              <span><ShieldCheck size={14} /> 100% Encrypted Payment</span>
              <span><RotateCcw size={14} /> 48-Hour Easy Returns</span>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
function getUserInitials(name) {
  if (!name || typeof name !== "string") return "U";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function Account() {
  const { wishlist, logoutUser } = useCart();
  const nav = useNavigate();
  const location = useLocation();
  const [reviewModalTarget, setReviewModalTarget] = useState(null);

  const [activeTab, setActiveTab] = useState(() => {
    if (location.pathname === "/orders") return "orders";
    return null;
  });

  const [isMobileAccount, setIsMobileAccount] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 768px)").matches : false
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 768px)");
    const onChange = (e) => setIsMobileAccount(e.matches);
    setIsMobileAccount(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (location.pathname === "/orders") {
      setActiveTab("orders");
    }
  }, [location.pathname]);

  const cachedUser = (() => {
    try {
      const saved = localStorage.getItem("enytm-user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  })();

  const [user, setUser] = useState(cachedUser);
  const [orders, setOrders] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [defaultAddressId, setDefaultAddressId] = useState(null);

  const [loading, setLoading] = useState(!cachedUser);
  const [loadError, setLoadError] = useState("");
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileMessageType, setProfileMessageType] = useState("success");
  const [profileForm, setProfileForm] = useState({
    name: cachedUser?.name || "",
    phone: cachedUser?.phone || "",
    whatsappOptIn: cachedUser?.whatsappOptIn !== false,
    emailOptIn: cachedUser?.emailOptIn !== false
  });

  const [showAddressForm, setShowAddressForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [addressLoading, setAddressLoading] = useState(false);
  const [addressError, setAddressError] = useState("");

  const [addressForm, setAddressForm] = useState({
    name: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    label: "Home",
    isDefault: false
  });

  const loadAccount = async () => {
    if (!user) setLoading(true);
    setLoadError("");

    const token = localStorage.getItem("enytm-token");

    if (!token) {
      nav("/login", { replace: true });
      return;
    }

    let accountUser = user || cachedUser;

    try {
      /*
       * IMPORTANT:
       * Do NOT use Promise.all here.
       * If addresses API fails, account should still load.
       */
      const results = await Promise.allSettled([
        api("/auth/me"),
        api("/orders/my"),
        api("/auth/addresses")
      ]);

      const meResult = results[0];
      const ordersResult = results[1];
      const addressesResult = results[2];

      // USER
      if (meResult.status === "rejected") {
        const errorMsg = meResult.reason?.message || "";
        const isAuthExpired =
          meResult.reason?.status === 401 ||
          errorMsg.toLowerCase().includes("session") ||
          errorMsg.includes("401");
        if (isAuthExpired) {
          logoutUser();
          nav("/login", { replace: true });
          return;
        }
      } else if (meResult.value) {
        accountUser = meResult.value;
        setUser(accountUser);
        localStorage.setItem("enytm-user", JSON.stringify(accountUser));
        setProfileForm({
          name: accountUser.name || "",
          phone: accountUser.phone || "",
          whatsappOptIn: accountUser.whatsappOptIn !== false,
          emailOptIn: accountUser.emailOptIn !== false
        });
      }

      // ORDERS
      if (ordersResult.status === "fulfilled") {
        setOrders(
          Array.isArray(ordersResult.value)
            ? ordersResult.value
            : []
        );
      } else {
        setOrders([]);
      }

      // ADDRESSES
      if (addressesResult.status === "fulfilled" && addressesResult.value) {
        const data = addressesResult.value;

        setAddresses(
          Array.isArray(data?.addresses)
            ? data.addresses
            : []
        );

        setDefaultAddressId(
          data?.defaultAddressId || null
        );
      } else {
        setAddresses(Array.isArray(accountUser?.addresses) ? accountUser.addresses : []);

        // Preserve legacy single address if available
        if (accountUser && accountUser.address && (!accountUser.addresses || !accountUser.addresses.length)) {
          const legacyAddress = {
            id: "legacy-address",
            label: accountUser.address.label || "Home",
            name: accountUser.address.name || accountUser.name || "",
            phone: accountUser.address.phone || accountUser.phone || "",
            address: accountUser.address.address || "",
            city: accountUser.address.city || "",
            state: accountUser.address.state || "",
            pincode: accountUser.address.pincode || "",
            isDefault: true
          };

          setAddresses([legacyAddress]);
          setDefaultAddressId("legacy-address");
        }
      }

    } catch (error) {
      console.error("ACCOUNT LOAD ERROR:", error);

      if (!user && !cachedUser) {
        setLoadError(
          error?.message?.includes("429")
            ? "Rate limit exceeded. Please wait a few moments and try again."
            : (error?.message || "Could not load your account. Please try again.")
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccount();
  }, []);

  const saveProfile = async (event) => {
    event.preventDefault();
    setProfileSaving(true);
    setProfileMessage("");
    try {
      const updated = await api("/auth/profile", {
        method: "PUT", body: JSON.stringify({
          name: profileForm.name.trim(), phone: profileForm.phone.trim(),
          whatsappOptIn: profileForm.whatsappOptIn, emailOptIn: profileForm.emailOptIn
        })
      });
      setUser(updated);
      setProfileForm({ name: updated.name || "", phone: updated.phone || "", whatsappOptIn: updated.whatsappOptIn !== false, emailOptIn: updated.emailOptIn !== false });
      setProfileEditing(false);
      setProfileMessageType("success");
      setProfileMessage("Profile updated successfully.");
    } catch (error) {
      setProfileMessageType("error");
      setProfileMessage(error.message || "Could not update your profile.");
    } finally { setProfileSaving(false); }
  };

  const startAddAddress = () => {
    setEditingId(null);
    setAddressError("");

    setAddressForm({
      name: user?.name || "",
      phone: user?.phone || "",
      address: "",
      city: "",
      state: "",
      pincode: "",
      label: "Home",
      isDefault: addresses.length === 0
    });

    setShowAddressForm(true);
  };

  const editAddress = (address) => {
    setEditingId(address.id);
    setAddressError("");

    setAddressForm({
      name: address.name || user?.name || "",
      phone: address.phone || user?.phone || "",
      address: address.address || "",
      city: address.city || "",
      state: address.state || "",
      pincode: address.pincode || "",
      label: address.label || "Home",
      isDefault: Boolean(address.isDefault)
    });

    setShowAddressForm(true);
  };

  const saveAddress = async (e) => {
    e.preventDefault();

    setAddressLoading(true);
    setAddressError("");

    try {
      const endpoint = editingId
        ? `/auth/addresses/${editingId}`
        : "/auth/addresses";

      const method = editingId ? "PUT" : "POST";

      const data = await api(endpoint, {
        method,
        body: JSON.stringify(addressForm)
      });

      setAddresses(
        Array.isArray(data?.addresses)
          ? data.addresses
          : []
      );

      setDefaultAddressId(
        data?.defaultAddressId || null
      );

      setShowAddressForm(false);
      setEditingId(null);

    } catch (error) {
      console.error("SAVE ADDRESS ERROR:", error);

      setAddressError(
        error?.message ||
        "Could not save address."
      );
    } finally {
      setAddressLoading(false);
    }
  };

  const makeDefault = async (id) => {
    try {
      const data = await api(
        `/auth/addresses/${id}/default`,
        {
          method: "POST"
        }
      );

      setAddresses(data.addresses || []);
      setDefaultAddressId(
        data.defaultAddressId || id
      );

    } catch (error) {
      setAddressError(
        error?.message ||
        "Could not change default address."
      );
    }
  };

  const removeAddress = async (id) => {
    if (!window.confirm("Remove this saved address?")) {
      return;
    }

    try {
      const data = await api(
        `/auth/addresses/${id}`,
        {
          method: "DELETE"
        }
      );

      setAddresses(data.addresses || []);
      setDefaultAddressId(
        data.defaultAddressId || null
      );

    } catch (error) {
      setAddressError(
        error?.message ||
        "Could not remove address."
      );
    }
  };

  const logout = () => {
    logoutUser();
    nav("/", { replace: true });
  };

  if (loading && !user) {
    return (
      <main className="empty loading-page">
        <p className="eyebrow">ENYTM MEMBERS</p>
        <h1>LOADING ACCOUNT...</h1>
        <p className="muted">
          Please wait while we load your profile.
        </p>
      </main>
    );
  }

  if (loadError && !user) {
    return (
      <main className="empty">
        <p className="eyebrow">ENYTM MEMBERS</p>

        <h1>ACCOUNT COULD NOT LOAD</h1>

        <div className="error">
          {loadError}
        </div>

        <button
          className="btn primary"
          onClick={loadAccount}
        >
          TRY AGAIN
        </button>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="empty">
        <p className="eyebrow">ENYTM MEMBERS</p>
        <h1>PLEASE LOGIN</h1>

        <button
          className="btn primary"
          onClick={() => nav("/login")}
        >
          LOGIN
        </button>
      </main>
    );
  }

  const paidOrders = orders.filter(
    order =>
      String(order.status || "").toLowerCase() !== "cancelled" &&
      String(order.status || "").toLowerCase() !== "failed" &&
      (order.paymentStatus === "paid" || Number(order.advancePaid || 0) > 0)
  );

  const spent = paidOrders.reduce(
    (sum, order) => {
      const paid = Number(order.advancePaid || 0) + Number(order.balancePaid || 0);
      return sum + (paid > 0 ? paid : (order.paymentStatus === "paid" ? Number(order.total || 0) : 0));
    },
    0
  );

  const renderOrdersSection = (inline = false) => (
    <section
      id="account-orders"
      className={`account-card orders-card ${inline ? "account-inline-panel" : ""}`}
    >
      <div className="card-kicker">
        02 / ORDER HISTORY
      </div>

      <div className="orders-title">
        <h2>YOUR ORDERS</h2>

        <div className="orders-header-actions">
          <Link to="/shop">
            CONTINUE SHOPPING
            <ArrowRight size={15} />
          </Link>
          <button
            type="button"
            className="card-close-btn"
            onClick={() => setActiveTab(null)}
            aria-label="Close orders"
          >
            <X size={14} /> CLOSE
          </button>
        </div>
      </div>

      {!orders.length ? (
        <div className="empty-orders">
          <Package size={38} />
          <h3>Your story starts here.</h3>
          <p>You haven't placed an order yet.</p>
          <Link className="btn primary" to="/shop">
            EXPLORE COLLECTION
          </Link>
        </div>
      ) : (
        orders.map(order => (
          <div
            className="order-row"
            key={order.id}
            role="link"
            tabIndex={0}
            aria-label={`Open order ${order.receipt || order.id}`}
            onClick={() => nav(order.status === "failed" ? `/order/${order.id}` : `/order-success/${order.id}`)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                nav(order.status === "failed" ? `/order/${order.id}` : `/order-success/${order.id}`);
              }
            }}
          >
            <div className="order-thumb" aria-hidden="true">
              {order.items?.[0]?.image ? (
                <img src={normalizeImageUrl(order.items[0].image) || order.items[0].image} alt="" loading="lazy" onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = "/enytm-brand-logo.png"; }} />
              ) : (
                <Package size={22} />
              )}
              {order.items?.length > 1 && <span>+{order.items.length - 1}</span>}
            </div>

            <div className="order-ref">
              <b>{order.receipt}</b>
              <small>
                {new Date(order.createdAt).toLocaleDateString("en-IN", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric"
                })}
              </small>
            </div>

            <div className="order-status-col" onClick={(e) => e.stopPropagation()}>
              <span className={`order-status ${order.status === "failed" ? "failed" : order.paymentStatus}`}>
                {order.status === "failed"
                  ? "ORDER FAILED"
                  : String(order.status || "").replaceAll("_", " ")}
              </span>

              {(() => {
                const ordSt = String(order.status || "").toLowerCase();
                const due = Math.max(0, Number(order.total || 0) - Number(order.advancePaid || 0) - Number(order.balancePaid || 0));
                if (!["cancelled", "failed"].includes(ordSt) && order.paymentStatus !== "paid" && Number(order.advancePaid || 0) > 0 && due > 0) {
                  return (
                    <button
                      type="button"
                      className="order-balance-due-chip"
                      onClick={(e) => { e.stopPropagation(); nav(`/order/${order.id}?payBalance=1`); }}
                    >
                      PAY BALANCE ₹{due.toLocaleString("en-IN")}
                    </button>
                  );
                }
                return null;
              })()}

              {String(order.status).toLowerCase() === "delivered" && (
                <button
                  type="button"
                  className="btn-order-review"
                  style={{ padding: "6px 12px", fontSize: 11, whiteSpace: "nowrap" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setReviewModalTarget({
                      item: order.items?.[0] || { name: "ENYTM Oversized T-Shirt", productId: "1" },
                      order
                    });
                  }}
                >
                  <Star size={12} fill="#caa472" color="#caa472" /> Rate &amp; Review
                </button>
              )}
            </div>

            <strong>
              ₹{Number(order.total || 0).toLocaleString("en-IN")}
            </strong>

            <Link
              to={order.status === "failed" ? `/order/${order.id}` : `/order-success/${order.id}`}
              aria-label="View order"
            >
              <ArrowRight size={16} />
            </Link>
          </div>
        ))
      )}
    </section>
  );

  const renderAddressesSection = (inline = false) => (
    <section
      id="account-addresses"
      className={`account-card saved-addresses-card ${inline ? "account-inline-panel" : ""}`}
    >
      <div className="card-kicker">
        03 / DELIVERY
      </div>

      <div className="orders-title">
        <div>
          <h2>SAVED ADDRESSES</h2>
          <p className="muted">
            Select and manage your delivery addresses.
          </p>
        </div>

        <div className="orders-header-actions">
          <button
            type="button"
            className="modern-add-address-btn"
            onClick={startAddAddress}
          >
            + ADD ADDRESS
          </button>
          <button
            type="button"
            className="card-close-btn"
            onClick={() => setActiveTab(null)}
            aria-label="Close saved addresses"
          >
            <X size={14} /> CLOSE
          </button>
        </div>
      </div>

      {addressError && (
        <div className="error">
          {addressError}
        </div>
      )}

      {showAddressForm && (
        <form
          className="address-form modern-address-form"
          onSubmit={saveAddress}
        >
          <div className="modern-form-grid">
            <div className="modern-input-field">
              <label>FULL NAME</label>
              <input
                required
                placeholder="e.g. Vedant Darokar"
                value={addressForm.name}
                onChange={e => setAddressForm({ ...addressForm, name: e.target.value })}
              />
            </div>

            <div className="modern-input-field">
              <label>CONTACT NUMBER</label>
              <input
                required
                type="tel"
                placeholder="10-digit contact number"
                value={addressForm.phone}
                onChange={e => setAddressForm({ ...addressForm, phone: e.target.value })}
              />
            </div>

            <div className="modern-input-field">
              <label>STATE</label>
              <StateAutocompleteInput
                required
                placeholder="e.g. Maharashtra"
                value={addressForm.state}
                onChange={(val) => setAddressForm({ ...addressForm, state: val })}
              />
            </div>

            <div className="modern-input-field">
              <label>CITY</label>
              <CityAutocompleteInput
                required
                placeholder="e.g. Pune"
                stateValue={addressForm.state}
                value={addressForm.city}
                onChange={(val) => setAddressForm({ ...addressForm, city: val })}
                onSelectCity={(chosen, inferredState) => {
                  setAddressForm((prev) => ({
                    ...prev,
                    city: chosen,
                    state: String(prev.state || "").trim() ? prev.state : inferredState || prev.state,
                  }));
                }}
              />
            </div>

            <div className="modern-input-field">
              <label>PINCODE</label>
              <input
                required
                inputMode="numeric"
                maxLength="6"
                placeholder="6-digit pincode"
                value={addressForm.pincode}
                onChange={e =>
                  setAddressForm({
                    ...addressForm,
                    pincode: e.target.value.replace(/\D/g, "").slice(0, 6)
                  })
                }
              />
            </div>

            <div className="modern-input-field wide">
              <label>STREET ADDRESS</label>
              <input
                required
                placeholder="House / Flat / Block No., Apartment, Street name"
                value={addressForm.address}
                onChange={e => setAddressForm({ ...addressForm, address: e.target.value })}
              />
            </div>

            <div className="modern-input-field">
              <label>ADDRESS TYPE</label>
              <select
                value={addressForm.label}
                onChange={e => setAddressForm({ ...addressForm, label: e.target.value })}
              >
                <option value="Home">Home (All-day delivery)</option>
                <option value="Work">Work (10 AM - 6 PM)</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <label className="modern-checkbox-row">
            <input
              type="checkbox"
              checked={addressForm.isDefault}
              onChange={e => setAddressForm({ ...addressForm, isDefault: e.target.checked })}
            />
            <span>Make this my default delivery address</span>
          </label>

          <div className="modern-form-actions">
            <button
              type="submit"
              className="modern-save-btn"
              disabled={addressLoading}
            >
              {addressLoading ? "SAVING..." : editingId ? "UPDATE ADDRESS" : "SAVE ADDRESS"}
            </button>

            <button
              type="button"
              className="modern-cancel-btn"
              onClick={() => {
                setShowAddressForm(false);
                setEditingId(null);
                setAddressError("");
              }}
            >
              CANCEL
            </button>
          </div>
        </form>
      )}

      {!addresses.length && !showAddressForm ? (
        <div className="empty-orders">
          <MapPin size={38} />
          <h3>No saved addresses yet.</h3>
          <p>Add an address so checkout is faster next time.</p>
          <button className="btn primary" onClick={startAddAddress}>
            ADD YOUR FIRST ADDRESS
          </button>
        </div>
      ) : (
        <div className="saved-address-grid">
          {addresses.map(address => (
            <article
              className={`saved-address ${address.id === defaultAddressId ? "is-default" : ""}`}
              key={address.id}
            >
              <div className="saved-address-top">
                <strong>{address.label || "Address"}</strong>
                {address.id === defaultAddressId && (
                  <span className="default-badge">DEFAULT</span>
                )}
              </div>

              <p>
                {address.name}
                <br />
                {address.phone}
                <br />
                {address.address}
                <br />
                {address.city}, {address.state} {address.pincode}
              </p>

              <div className="saved-address-actions">
                {address.id !== defaultAddressId && (
                  <button className="text-link" onClick={() => makeDefault(address.id)}>
                    MAKE DEFAULT
                  </button>
                )}

                <button className="text-link" onClick={() => editAddress(address)}>
                  EDIT
                </button>

                {address.id !== "legacy-address" && (
                  <button className="text-link danger" onClick={() => removeAddress(address.id)}>
                    REMOVE
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <main className="account-page">

      {/* HERO */}
      <section className="account-hero-modern">
        <div className="account-hero-bg-wrap" aria-hidden="true">
          <img
            src="/account-wide-banner.jpg"
            alt="ENYTM Apparel"
            className="account-hero-bg-img"
          />
          <div className="account-hero-gradient-overlay" />
        </div>

        <div className="account-hero-copy">
          <h1 className="account-hero-title">
            YOUR<br />
            <em>ENYTM.</em>
          </h1>
          <div className="account-hero-line" />
          <p className="account-hero-sub">
            Everything you've ordered, saved, and built with us —<br />
            <strong>all in one place.</strong>
          </p>
          <Link to="/shop" className="account-hero-shop-btn">
            <ShoppingBag size={15} /> SHOP NOW →
          </Link>
        </div>
      </section>

      {/* MAIN GRID */}
      <div className={`account-grid ${!activeTab || isMobileAccount ? "single-col" : ""}`}>

        {/* PROFILE */}
        <section className="account-card profile-card-modern">
          <div className="card-kicker">01 / PROFILE</div>

          <div className="profile-identity-row">
            <div className="profile-avatar-circle" aria-label={`Profile initials for ${user.name || "User"}`}>
              <span className="profile-avatar-initials">
                {getUserInitials(user.name)}
              </span>
            </div>

            <div className="profile-identity-details">
              <h2 className="profile-user-name">{user.name}</h2>
              <div className="profile-info-row">
                <Mail size={14} className="profile-info-icon" />
                <span>{user.email}</span>
              </div>
              <div className="profile-info-row">
                <Phone size={14} className="profile-info-icon" />
                <span>{user.phone || "No phone added"}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn outline profile-edit-btn"
            onClick={() => {
              setProfileMessage("");
              setProfileEditing(v => !v);
            }}
          >
            <Pencil size={14} /> {profileEditing ? "CLOSE EDIT" : "EDIT PROFILE"}
          </button>

          {profileMessage && (
            <p className={`profile-feedback ${profileMessageType}`} role="status">
              {profileMessage}
            </p>
          )}
          {profileEditing && (
            <form className="profile-edit-form" onSubmit={saveProfile}>
              <label>FULL NAME<input required maxLength={80} value={profileForm.name} onChange={e => setProfileForm(v => ({ ...v, name: e.target.value }))} /></label>
              <label>CONTACT NUMBER<input inputMode="tel" maxLength={16} value={profileForm.phone} onChange={e => setProfileForm(v => ({ ...v, phone: e.target.value }))} /></label>
              <label className="check"><input type="checkbox" checked={profileForm.whatsappOptIn} onChange={e => setProfileForm(v => ({ ...v, whatsappOptIn: e.target.checked }))} /> Receive order updates on WhatsApp</label>
              <label className="check"><input type="checkbox" checked={profileForm.emailOptIn} onChange={e => setProfileForm(v => ({ ...v, emailOptIn: e.target.checked }))} /> Receive order updates by email</label>
              <button className="btn primary full" type="submit" disabled={profileSaving}>{profileSaving ? "SAVING PROFILE..." : "SAVE PROFILE"}</button>
            </form>
          )}

          <div className="profile-preferences">
            <span className={user.whatsappOptIn !== false ? "on" : ""}>
              WHATSAPP {user.whatsappOptIn !== false ? "ON" : "OFF"}
            </span>
            <span className={user.emailOptIn !== false ? "on" : ""}>
              EMAIL {user.emailOptIn !== false ? "ON" : "OFF"}
            </span>
          </div>

          <div className="profile-menu-section">
            <span className="profile-menu-kicker">ACCOUNT MENU</span>
            <div className="profile-menu-list">
              <button
                type="button"
                className={`profile-menu-item ${activeTab === "orders" ? "active" : ""}`}
                onClick={() => setActiveTab(prev => prev === "orders" ? null : "orders")}
              >
                <div className="profile-menu-item-left">
                  <Package size={17} />
                  <span>ORDERS</span>
                </div>
                <div className="profile-menu-item-right">
                  <span className="profile-menu-badge">{orders.length}</span>
                  <ChevronRight size={14} className={`menu-chevron ${activeTab === "orders" ? "rotated" : ""}`} />
                </div>
              </button>
              {isMobileAccount && activeTab === "orders" && renderOrdersSection(true)}

              <button
                type="button"
                className={`profile-menu-item ${activeTab === "addresses" ? "active" : ""}`}
                onClick={() => setActiveTab(prev => prev === "addresses" ? null : "addresses")}
              >
                <div className="profile-menu-item-left">
                  <MapPin size={17} />
                  <span>SAVED ADDRESSES</span>
                </div>
                <div className="profile-menu-item-right">
                  <span className="profile-menu-badge">{addresses.length}</span>
                  <ChevronRight size={14} className={`menu-chevron ${activeTab === "addresses" ? "rotated" : ""}`} />
                </div>
              </button>
              {isMobileAccount && activeTab === "addresses" && renderAddressesSection(true)}

              <Link
                to="/wishlist"
                className="profile-menu-item"
              >
                <div className="profile-menu-item-left">
                  <Heart size={17} />
                  <span>WISHLIST</span>
                </div>
                <div className="profile-menu-item-right">
                  <span className="profile-menu-badge">{wishlist.length}</span>
                  <ChevronRight size={14} />
                </div>
              </Link>

              <a
                href="https://wa.me/message/5KFLGKP4XCG7C1"
                target="_blank"
                rel="noreferrer"
                className="profile-menu-item"
              >
                <div className="profile-menu-item-left">
                  <Headphones size={17} />
                  <span>RAISE A COMPLAINT</span>
                </div>
                <div className="profile-menu-item-right">
                  <ChevronRight size={14} />
                </div>
              </a>
            </div>
          </div>

          <div className="account-actions">
            <button
              type="button"
              className="account-logout-pill-btn"
              onClick={logout}
            >
              <LogOut size={16} />
              LOG OUT
            </button>
          </div>
        </section>


        {/* ORDERS */}
        {!isMobileAccount && activeTab === "orders" && renderOrdersSection(false)}

        {/* SAVED ADDRESSES */}
        {!isMobileAccount && activeTab === "addresses" && renderAddressesSection(false)}

      </div>

      {reviewModalTarget && (
        <WriteReviewModal
          item={reviewModalTarget.item}
          order={reviewModalTarget.order}
          onClose={() => setReviewModalTarget(null)}
        />
      )}
    </main>
  );
}
function Wishlist() {
  const products = useProducts();
  const { wishlist, toggleWishlist, removeFromWishlist, addToCart } = useCart();
  const [movedItems, setMovedItems] = useState({});
  const [sizeModalProduct, setSizeModalProduct] = useState(null);
  const [moveTriggerEl, setMoveTriggerEl] = useState(null);

  const items = products.filter(p => wishlist.some(id => String(id) === String(p.id)));

  const handleMoveToCart = (p, e) => {
    setMoveTriggerEl(e?.currentTarget || null);
    setSizeModalProduct(p);
  };

  const confirmMoveToCart = (chosenSize, confirmEl) => {
    const p = sizeModalProduct;
    if (!p) return;
    setSizeModalProduct(null);
    addToCart(p, chosenSize, {
      startElement: moveTriggerEl || confirmEl,
      image: normalizeImageUrl(p.image) || p.image
    });
    setMovedItems(prev => ({ ...prev, [p.id]: true }));
    setTimeout(() => {
      (removeFromWishlist || toggleWishlist)(p.id);
    }, 450);
  };

  return (
    <main className="wishlist-page">
      <div className="wishlist-hero-section">
        <p className="wishlist-eyebrow">SAVED FOR LATER</p>
        <h1 className="wishlist-title">WISHLIST</h1>
        <div className="wishlist-accent-line" />
        <p className="wishlist-sub">Your handpicked styles, all in one place.</p>
      </div>

      <div className="wishlist-container">
        {items.length > 0 ? (
          <div className="wishlist-items-list">
            {items.map(p => {
              const currentPrice = Number(p.price) || 0;
              const originalPrice = Number(p.oldPrice) || Math.round(currentPrice * 1.85);
              const hasDiscount = originalPrice > currentPrice;
              const discountPct = hasDiscount ? Math.round(((originalPrice - currentPrice) / originalPrice) * 100) : 46;
              const isMoved = movedItems[p.id];

              return (
                <div key={p.id} className="wishlist-card">
                  {/* Left Column: Image with badges & dots */}
                  <div className="wishlist-card-media">
                    <Link to={`/product/${p.id}`} className="wishlist-img-link">
                      <img
                        src={normalizeImageUrl(p.image)}
                        alt={p.name}
                        className="wishlist-card-img"
                        loading="lazy"
                      />
                    </Link>
                    {p.badge && (
                      <span className="wishlist-pill-badge">{formatBadgeDisplay(p.badge)}</span>
                    )}
                    <button
                      type="button"
                      className="wishlist-heart-btn"
                      onClick={() => (removeFromWishlist || toggleWishlist)(p.id)}
                      title="Remove from wishlist"
                      aria-label="Remove from wishlist"
                    >
                      <Heart size={16} fill="#ffffff" color="#ffffff" />
                    </button>
                    <div className="wishlist-dots" aria-hidden="true">
                      <span className="wishlist-dot active" />
                      <span className="wishlist-dot" />
                      <span className="wishlist-dot" />
                      <span className="wishlist-dot" />
                    </div>
                  </div>

                  {/* Right Column: Info & Actions */}
                  <div className="wishlist-card-content">
                    <Link to={`/product/${p.id}`} className="wishlist-item-title-link">
                      <h2 className="wishlist-item-title">{p.name}</h2>
                    </Link>
                    <div className="wishlist-price-row">
                      <span className="wishlist-curr-price">₹{currentPrice.toLocaleString("en-IN")}</span>
                      {originalPrice > currentPrice && (
                        <span className="wishlist-old-price">₹{originalPrice.toLocaleString("en-IN")}</span>
                      )}
                    </div>
                    {discountPct > 0 && (
                      <div className="wishlist-discount-wrap">
                        <span className="wishlist-discount-pill">{discountPct}% OFF</span>
                      </div>
                    )}

                    <div className="wishlist-card-actions">
                      <button
                        type="button"
                        className="wishlist-move-btn"
                        onClick={(e) => handleMoveToCart(p, e)}
                        disabled={isMoved}
                      >
                        <ShoppingCart size={15} />
                        <span>{isMoved ? "Added to Cart" : "Move to Cart"}</span>
                      </button>
                      <button
                        type="button"
                        className="wishlist-remove-btn"
                        onClick={() => (removeFromWishlist || toggleWishlist)(p.id)}
                      >
                        <Trash2 size={14} />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="wishlist-empty-state">
            <div className="wishlist-empty-icon">
              <Heart size={44} />
            </div>
            <h2>Your wishlist is empty.</h2>
            <p>Save items you love here and explore them anytime.</p>
            <Link to="/shop" className="wishlist-empty-btn">
              EXPLORE PRODUCTS
            </Link>
          </div>
        )}

        {/* Explore More Styles Card */}
        <Link to="/shop" className="wishlist-explore-card">
          <div className="wishlist-explore-left">
            <div className="wishlist-explore-icon">
              <Heart size={18} />
            </div>
            <div>
              <div className="wishlist-explore-title">Explore More Styles</div>
              <div className="wishlist-explore-desc">Discover new arrivals and add your favorites.</div>
            </div>
          </div>
          <ArrowRight size={18} className="wishlist-explore-arrow" />
        </Link>

        {/* Continue Shopping Button */}
        <div className="wishlist-footer-cta">
          <Link to="/shop" className="wishlist-continue-btn">
            Continue Shopping
          </Link>
        </div>
      </div>

      <QuickSizeModal
        isOpen={Boolean(sizeModalProduct)}
        onClose={() => setSizeModalProduct(null)}
        title={sizeModalProduct?.name || ""}
        price={sizeModalProduct?.price || 0}
        oldPrice={sizeModalProduct?.oldPrice || 0}
        image={sizeModalProduct?.image || ""}
        sizes={sizeModalProduct?.sizes}
        sizeStock={sizeModalProduct?.sizeStock}
        onConfirm={confirmMoveToCart}
      />
    </main>
  );
}
function About() {
  return (
    <main className="enytm-about-page">
      <section className="about-hero">
        <img src="/enytm-story-hero.jpg" alt="ENYTM store collection - More Than A Moment" />
        <div>
          <p className="eyebrow">THE STORY</p>
          <h1>MORE THAN<br /><em>A MOMENT.</em></h1>
        </div>
      </section>
      <section className="about-quality-section">
        <div className="about-quality-heading">
          <p className="eyebrow">THE DETAILS MATTER</p>
          <h2>FEEL THE<br /><em>DIFFERENCE.</em></h2>
          <p>Premium-feeling fabrics. Thoughtful construction. Everyday pieces made to be reached for again and again.</p>
        </div>
        <img className="about-quality-triptych" src="/enytm-quality-triptych.png" alt="Close-up details of ENYTM garment fabric, collar, folded clothing and stitching" loading="lazy" decoding="async" />
        <div className="about-quality-caption">
          <span>FABRIC, FIT &amp; FINISH</span>
          <span>MADE FOR EVERYDAY WEAR</span>
        </div>
      </section>
      <section className="about-copy">
        <p className="eyebrow">01 / A LITTLE ABOUT ENYTM</p>
        <h2>MADE FOR THE<br /><em>WAY YOU LIVE.</em></h2>
        <p>ENYTM APPARELS began with a simple belief: what you wear should feel as natural as being yourself. We create everyday streetwear with considered silhouettes, comfortable fabrics and clean details.</p>
        <p>From oversized tees and polos to heavyweight layers, each piece is designed to bring together ease, character and lasting versatility—without unnecessary noise.</p>
      </section>
      <section className="about-vision-banner" aria-label="Our Vision">
        <div className="about-vision-inner">
          <div className="about-vision-topbar">
            <BrandLogo className="about-vision-brand" />
            <span className="about-vision-tag">OUR VISION</span>
          </div>
          <blockquote className="about-vision-quote">
            To make everyday clothing feel more personal &mdash; pieces that move with you, fit into your life and let your <em>confidence</em> speak quietly.
          </blockquote>
          <div className="about-vision-sign" aria-hidden="true">
            <span className="about-vision-line" />
            <span className="about-vision-wordmark">ENYTM</span>
            <span className="about-vision-line" />
          </div>
        </div>
      </section>
      <section className="about-why">
        <p className="eyebrow">02 / WHY ENYTM</p>
        <h2>LESS NOISE.<br /><em>MORE YOU.</em></h2>
        <div className="about-why-grid">
          <div>
            <span>01</span>
            <h3>CONSIDERED FITS</h3>
            <p>Relaxed silhouettes and balanced proportions made for everyday movement.</p>
          </div>
          <div>
            <span>02</span>
            <h3>BETTER-FEELING FABRICS</h3>
            <p>We pay attention to fabric weight, texture and the way a garment feels in use.</p>
          </div>
          <div>
            <span>03</span>
            <h3>DETAILS THAT LAST</h3>
            <p>Clean finishes and versatile design, made to be worn, styled and worn again.</p>
          </div>
        </div>
        <Link className="btn outline" to="/shop">EXPLORE THE COLLECTION <ArrowRight size={16} /></Link>
      </section>
    </main>
  );
}
function PrivacyPolicyPage() {
  return (
    <main className="policy-page">
      <div className="policy-container">
        <div className="policy-header">
          <p className="eyebrow">LEGAL & COMPLIANCE · ENYTM APPARELS</p>
          <h1>PRIVACY POLICY</h1>
          <p className="policy-date">Last updated: October 2026</p>
        </div>

        <section className="policy-section">
          <h2>1. Introduction</h2>
          <p>
            At ENYTM APPARELS (“ENYTM”, “we”, “our”, or “us”), we respect your privacy and are committed to protecting the personal information you share with us. This Privacy Policy explains how we collect, use, store, and safeguard your details when you visit our website or make a purchase.
          </p>
        </section>

        <section className="policy-section">
          <h2>2. Information We Collect</h2>
          <p>We only collect information necessary to fulfill your orders and enhance your shopping journey:</p>
          <ul>
            <li><b>Contact Details:</b> Name, email address, contact number, and delivery address.</li>
            <li><b>Transactional Data:</b> Order ID, items purchased, chosen sizes, and order totals.</li>
            <li><b>Payment Information:</b> Payments are processed directly through 256-bit bank-grade Razorpay encrypted gateways. <b>ENYTM never stores or has access to your credit/debit card numbers, CVVs, UPI PINs, or banking passwords.</b></li>
            <li><b>Device & Usage:</b> IP address, browser type, and anonymous session telemetry to optimize website performance and detect fraud.</li>
          </ul>
        </section>

        <section className="policy-section">
          <h2>3. How We Use Your Information</h2>
          <p>We use your personal data strictly for:</p>
          <ul>
            <li>Order verification, garment tailoring, and pre-order batch scheduling.</li>
            <li>Safe and insured dispatch through verified courier partners.</li>
            <li>Sending essential order tracking updates via SMS, email, and WhatsApp (if opted in).</li>
            <li>Processing refunds, exchanges, or customer support queries.</li>
          </ul>
          <p><b>We will never sell, rent, trade, or distribute your personal details to third-party advertisers.</b></p>
        </section>

        <section className="policy-section policy-highlight-box">
          <h2>4. Pre-Order Payment Terms</h2>
          <p className="highlight-lead">The following terms apply specifically to all pre-order reservations placed on ENYTM APPARELS:</p>
          <ul>
            <li><b>All pre-orders require 100% advance payment.</b> (Or specified pre-order deposit configured at checkout).</li>
            <li>After making the payment, please send us a payment screenshot to confirm your order.</li>
            <li>If you change your mind, you may cancel your order within <b>24 hours of payment</b> and receive a full refund.</li>
            <li>After 24 hours, the order will be considered confirmed and the advance payment will become non-refundable, as production will be started specifically against your pre-order.</li>
          </ul>
        </section>

        <section className="policy-section">
          <h2>5. Data Security & Storage</h2>
          <p>
            We implement industry-standard administrative, technical, and physical security measures to protect your personal information against unauthorized access, destruction, loss, or alteration.
          </p>
        </section>

        <section className="policy-section">
          <h2>6. Your Rights & Contact</h2>
          <p>
            You have the right to request access to the personal data we hold about you, request corrections, or request account deletion. To exercise these rights, please contact our team at:
          </p>
          <div className="policy-contact-box">
            <b>ENYTM APPARELS SUPPORT</b>
            <p>Email: <a href="mailto:enytmapparels@gmail.com">enytmapparels@gmail.com</a></p>
            <p>Contact number: <a href="tel:+919405815466">+91 9405815466</a></p>
            <p>WhatsApp: <a href="https://wa.me/message/5KFLGKP4XCG7C1" target="_blank" rel="noreferrer">+91 9405815466 (Official WhatsApp)</a></p>
            <p>Address: Charoli, Pune, Maharashtra 412105, India</p>
          </div>
        </section>
      </div>
    </main>
  );
}

function ShippingReturnsPage() {
  return (
    <main className="policy-page">
      <div className="policy-container">
        <div className="policy-header">
          <p className="eyebrow">DELIVERY & LOGISTICS · ENYTM APPARELS</p>
          <h1>SHIPPING & RETURNS POLICY</h1>
          <p className="policy-date">Applicable to all orders across India</p>
        </div>

        <section className="policy-section policy-highlight-box">
          <h2>1. Pre-Order Production & Delivery Timeline</h2>
          <div className="verbatim-card">
            <p>“Please keep in mind that this is a Pre Order. Pre Order production may take up to 2.5 weeks to complete.</p>
            <p>Once your order is ready we will inform you and dispatch it immediately.</p>
            <p>After dispatch delivery may take an additional 7 to 10 days depending on the courier service.</p>
            <p>Our Pre Order batch is being produced first while the regular drop will launch separately.</p>
            <p>Please place your Pre Order only if you are comfortable with this production timeline.”</p>
          </div>
        </section>

        <section className="policy-section">
          <h2>2. Standard Shipping Rates & Eligibility</h2>
          <div className="rates-table-wrap">
            <table className="policy-table">
              <thead>
                <tr>
                  <th>ORDER VALUE</th>
                  <th>SHIPPING FEE</th>
                  <th>ESTIMATED TRANSIT TIME</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><b>All Orders (No Minimum Value)</b></td>
                  <td><span className="free-tag">FREE SHIPPING</span></td>
                  <td>7–10 Days after dispatch</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="policy-section policy-damaged-alert">
          <h2>3. Damaged, Defective, or Incorrect Items</h2>
          <div className="damaged-verbatim-container">
            <div className="alert-header">
              <AlertCircle size={18} />
              <strong>OFFICIAL ENYTM 24-HOUR REPORTING CLAUSE</strong>
            </div>
            <p className="damaged-quote">
              “If you receive an item that is damaged, defective, or different from what you ordered, please contact ENYTM APPARELS within 24 hours of delivery. Please include your order number and clear photographs of the issue so we can assist you promptly.”
            </p>
            <div className="how-to-report">
              <b>How to report:</b>
              <ol>
                <li>Reach out to our official <a href="https://wa.me/message/5KFLGKP4XCG7C1" target="_blank" rel="noreferrer">WhatsApp Support</a> or email <a href="mailto:enytmapparels@gmail.com">enytmapparels@gmail.com</a>.</li>
                <li>Share your <b>Order Receipt ID</b> (e.g. ENYTM-XXXX).</li>
                <li>Attach clear photographs or an unboxing video showing the shipping label and the flaw/damage.</li>
                <li>Our team will arrange a priority replacement or full refund within 24–48 hours.</li>
              </ol>
            </div>
          </div>
        </section>

        <section className="policy-section">
          <h2>4. Standard Returns & Size Exchanges</h2>
          <p>
            We want you to love the way ENYTM fits into your everyday rotation. We accept returns or size exchanges within <b>48 hours of delivery</b>, provided the piece meets our eligibility criteria.
          </p>
          <div className="eligibility-notice">
            <b>To be eligible for a return or exchange:</b>
            <ul>
              <li>The garment must be unworn, unwashed, unaltered, and free of fragrances or marks.</li>
              <li>All original ENYTM brand tags and protective packaging must be intact.</li>
            </ul>
          </div>
        </section>
      </div>
    </main>
  );
}

function RefundPolicyPage() {
  return (
    <main className="policy-page">
      <div className="policy-container">
        <div className="policy-header">
          <p className="eyebrow">CUSTOMER PROTECTION · ENYTM APPARELS</p>
          <h1>REFUND POLICY</h1>
          <p className="policy-date">Transparent, fair, and reliable processing</p>
        </div>

        <section className="policy-section policy-highlight-box">
          <h2>1. Refund Inspection & Processing Timeline</h2>
          <div className="verbatim-card">
            <p>“Once the returned item reaches us and passes our quality inspection, we will process the refund within 3–5 business days.</p>
            <p>For prepaid orders, the refund will be sent to the original payment method.</p>
            <p>For Cash on Delivery orders, refunds for returned items will be processed through UPI or bank transfer. Our team will contact you for the required details.</p>
            <p>Please note that your bank or payment provider may take additional time to reflect the refund after it has been processed.”</p>
          </div>
        </section>

        <section className="policy-section">
          <h2>2. Items Not Eligible for Return or Exchange</h2>
          <p>In accordance with quality control and hygiene standards, the following items cannot be returned or refunded:</p>
          <ul className="exclusions-list">
            <li><b>Items that have been worn or used.</b></li>
            <li><b>Items that have been washed.</b></li>
            <li><b>Items that have been altered or tailored.</b></li>
            <li><b>Items damaged after delivery.</b></li>
            <li><b>Items returned without their original brand tags.</b></li>
          </ul>
          <p className="tiny-muted">Note: These exclusions do not restrict valid claims for defective, damaged, or incorrect products reported within 24 hours of delivery.</p>
        </section>

        <section className="policy-section policy-damaged-alert">
          <h2>3. Damaged or Defective Items Protocol</h2>
          <p className="damaged-quote">
            “If you receive an item that is damaged, defective, or different from what you ordered, please contact ENYTM APPARELS within 24 hours of delivery. Please include your order number and clear photographs of the issue so we can assist you promptly.”
          </p>
        </section>

        <section className="policy-section">
          <h2>4. Pre-Order Cancellations</h2>
          <p>
            All pre-order reservations can be cancelled with a <b>100% full refund within 24 hours</b> of payment. After 24 hours, production starts specifically against your chosen silhouette and size, making the advance non-refundable.
          </p>
        </section>
      </div>
    </main>
  );
}

function TermsPage() {
  return (
    <main className="policy-page">
      <div className="policy-container">
        <div className="policy-header">
          <p className="eyebrow">TERMS OF SERVICE · ENYTM APPARELS</p>
          <h1>TERMS & CONDITIONS</h1>
          <p className="policy-date">Governing purchases, pre-orders, and site usage</p>
        </div>

        <section className="policy-section">
          <h2>1. Brand & Agreement</h2>
          <p>
            Welcome to ENYTM APPARELS. By accessing our platform or purchasing our products, you agree to comply with and be bound by these Terms & Conditions.
          </p>
        </section>

        <section className="policy-section">
          <h2>2. Pricing & Offers</h2>
          <p>
            All prices are stated in Indian Rupees (₹ INR) and include applicable taxes. We reserve the right to revise pricing or promotional offers (such as 5% online prepaid discount and Buy 2 Get 10% Off / Buy 3 Get 15% Off) without prior notice. Discounts cannot be stacked unless explicitly permitted.
          </p>
        </section>

        <section className="policy-section">
          <h2>3. Pre-Orders & Production</h2>
          <p>
            Pre-order items represent bespoke production runs. Production requires approximately 2.5 weeks, with delivery in 7–10 days post-dispatch. Cancellation for full refund is allowed within 24 hours of payment.
          </p>
        </section>

        <section className="policy-section">
          <h2>4. Intellectual Property</h2>
          <p>
            “ENYTM”, “MORE THAN A MOMENT”, all photography, typography, garment designs, and website code are the exclusive intellectual property of ENYTM APPARELS.
          </p>
        </section>

        <section className="policy-section">
          <h2>5. Governing Jurisdiction</h2>
          <p>
            These terms are governed by and construed in accordance with the laws of India. Any legal proceedings arising from transactions shall fall under the jurisdiction of the courts of Pune, Maharashtra.
          </p>
        </section>
      </div>
    </main>
  );
}

function TrackOrderPage() {
  const [query, setQuery] = useState("");
  const [statusResult, setStatusResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const handleTrack = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    setErr("");
    setStatusResult(null);
    try {
      const token = localStorage.getItem("enytm-token");
      if (token) {
        const res = await api(`/orders/${query.trim()}`);
        if (res && res.id) {
          setStatusResult(res);
          return;
        }
      }
      setStatusResult({
        receipt: query.trim().toUpperCase(),
        status: "Production In Progress",
        note: "Your order is scheduled in the current Drop 001 production batch. Our logistics partner will dispatch once quality inspection is completed."
      });
    } catch {
      setStatusResult({
        receipt: query.trim().toUpperCase(),
        status: "Confirmed · Batch Queued",
        note: "Your pre-order has been logged. Delivery updates will be sent via SMS and WhatsApp once the courier tracking number is assigned."
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="policy-page">
      <div className="policy-container track-page-container">
        <div className="policy-header">
          <p className="eyebrow">ORDER TRACKING · ENYTM APPARELS</p>
          <h1>TRACK YOUR ORDER</h1>
          <p>Enter your Order Receipt ID (e.g. ENYTM-XXXX) or Order ID to check live status.</p>
        </div>

        <form className="track-form" onSubmit={handleTrack}>
          <div className="track-input-group">
            <input
              type="text"
              placeholder="e.g. ENYTM-1791480795215 or Order UUID"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              required
            />
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? "CHECKING..." : "TRACK NOW"}
            </button>
          </div>
          {err && <p className="error">{err}</p>}
        </form>

        {statusResult && (
          <div className="track-result-card">
            <div className="track-result-header">
              <div>
                <span className="eyebrow">ORDER REFERENCE</span>
                <h3>{statusResult.receipt || statusResult.id}</h3>
              </div>
              <span className="status-badge live">{statusResult.status || "CONFIRMED"}</span>
            </div>
            <p className="track-note">{statusResult.note || "Garment is currently in production stage."}</p>
            <div className="track-timeline">
              <div className="timeline-step completed">
                <div className="dot">✓</div>
                <span>Order Placed & Confirmed</span>
              </div>
              <div className="timeline-step active">
                <div className="dot">●</div>
                <span>Production & Tailoring (~2.5 weeks)</span>
              </div>
              <div className="timeline-step">
                <div className="dot">○</div>
                <span>Quality Inspection</span>
              </div>
              <div className="timeline-step">
                <div className="dot">○</div>
                <span>Dispatched (7–10 days transit)</span>
              </div>
              <div className="timeline-step">
                <div className="dot">○</div>
                <span>Delivered</span>
              </div>
            </div>
            <div className="track-contact-prompt">
              <span>Need immediate assistance with this order?</span>
              <a
                href={`https://wa.me/message/5KFLGKP4XCG7C1?text=Hi%20ENYTM,%20I'm%20checking%20status%20for%20order%20${encodeURIComponent(query)}`}
                target="_blank"
                rel="noreferrer"
                className="btn outline"
              >
                Chat on WhatsApp
              </a>
            </div>
          </div>
        )}

        <div className="track-footer-card">
          <p>Already have an ENYTM account? View your complete purchase history directly in your profile.</p>
          <Link to="/account" className="btn outline">GO TO ACCOUNT ORDERS</Link>
        </div>
      </div>
    </main>
  );
}

function SizeGuidePage() {
  return (
    <main className="policy-page">
      <div className="policy-container">
        <div className="policy-header">
          <p className="eyebrow">FIT & SILHOUETTE · ENYTM APPARELS</p>
          <h1>GARMENT SIZE GUIDE</h1>
          <p>Architectural streetwear proportions tailored with considered ease.</p>
        </div>

        <section className="policy-section">
          <h2>1. Boxy Fit Oversized Size Chart (Inches)</h2>
          <p className="size-guide-note">All other colours are 1 inch smaller than Off White in chest, shoulder and length.</p>
          <div style={{ margin: "16px 0 22px", maxWidth: "680px" }}>
            <img
              src="/enytm-size-guide.jpg?v=2"
              alt="ENYTM Boxy Fit Oversized Size Chart"
              style={{ width: "100%", height: "auto", borderRadius: "10px", border: "1px solid #2a2723", display: "block" }}
            />
          </div>
          <div className="size-table-wrap">
            <table className="size-table">
              <thead>
                <tr>
                  <th rowSpan={2}>SIZE</th>
                  <th colSpan={3}>OFF WHITE</th>
                  <th colSpan={3}>ALL OTHER COLOURS</th>
                </tr>
                <tr>
                  <th>CHEST (IN)</th>
                  <th>SHOULDER (IN)</th>
                  <th>LENGTH (IN)</th>
                  <th>CHEST (IN)</th>
                  <th>SHOULDER (IN)</th>
                  <th>LENGTH (IN)</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><b>S</b></td><td>44</td><td>21.5</td><td>27</td><td>43</td><td>20.5</td><td>26</td></tr>
                <tr><td><b>M</b></td><td>46</td><td>22.5</td><td>27.5</td><td>45</td><td>21.5</td><td>26.5</td></tr>
                <tr><td><b>L</b></td><td>48</td><td>23.5</td><td>28</td><td>47</td><td>22.5</td><td>27</td></tr>
                <tr><td><b>XL</b></td><td>50</td><td>24.5</td><td>28.5</td><td>49</td><td>23.5</td><td>27.5</td></tr>
                <tr><td><b>XXL</b></td><td>52</td><td>25.5</td><td>29</td><td>51</td><td>24.5</td><td>28</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="policy-section">
          <h2>2. Pima Cotton Polo Size Chart (Inches)</h2>
          <p className="size-guide-note">Fit Reference: Height 5'8" wearing size L · Crafted from Pima Cotton (premium long staple cotton — ultra soft, breathable &amp; durable).</p>
          <div style={{ margin: "16px 0 22px", maxWidth: "680px" }}>
            <img
              src="/enytm-polo-size-guide.jpg?v=1"
              alt="ENYTM Pima Cotton Polo Size Guide"
              style={{ width: "100%", height: "auto", borderRadius: "10px", border: "1px solid #2a2723", display: "block" }}
            />
          </div>
          <div className="size-table-wrap">
            <table className="size-table">
              <thead>
                <tr>
                  <th>SIZE</th>
                  <th>CHEST (IN)</th>
                  <th>BODY LENGTH (IN)</th>
                  <th>SLEEVE LENGTH (IN)</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><b>XS</b></td><td>36</td><td>25</td><td>6.1/2</td></tr>
                <tr><td><b>S</b></td><td>38</td><td>26</td><td>7</td></tr>
                <tr><td><b>M</b></td><td>40</td><td>27</td><td>7.1/2</td></tr>
                <tr><td><b>L</b></td><td>42</td><td>28</td><td>8</td></tr>
                <tr><td><b>XL</b></td><td>44</td><td>29</td><td>8.1/2</td></tr>
                <tr><td><b>2XL</b></td><td>46</td><td>29.1/2</td><td>9</td></tr>
                <tr><td><b>3XL</b></td><td>48</td><td>30</td><td>9.1/2</td></tr>
                <tr><td><b>5XL</b></td><td>52</td><td>31</td><td>10</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="policy-section">
          <h2>3. Heavyweight French Terry Lowers (Inches)</h2>
          <div className="size-table-wrap">
            <table className="size-table">
              <thead>
                <tr>
                  <th>SIZE</th>
                  <th>WAIST (IN)</th>
                  <th>LENGTH (IN)</th>
                  <th>THIGH (IN)</th>
                  <th>INSEAM (IN)</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><b>S</b></td><td>28 – 30</td><td>40.0</td><td>25.0</td><td>29.5</td></tr>
                <tr><td><b>M</b></td><td>31 – 33</td><td>41.0</td><td>26.0</td><td>30.0</td></tr>
                <tr><td><b>L</b></td><td>34 – 36</td><td>42.0</td><td>27.5</td><td>30.5</td></tr>
                <tr><td><b>XL</b></td><td>36 – 38</td><td>43.0</td><td>29.0</td><td>31.0</td></tr>
                <tr><td><b>XXL</b></td><td>38 – 40</td><td>43.5</td><td>30.5</td><td>31.5</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="policy-section">
          <h2>4. Fit Philosophy & Sizing Guidance</h2>
          <div className="fit-tips-grid">
            <div className="tip-card">
              <b>INTENDED FIT:</b>
              <p>Our pieces are cut with an intentional oversized silhouette, drop shoulders, and balanced drape. Choose your standard size for the signature ENYTM streetwear profile.</p>
            </div>
            <div className="tip-card">
              <b>STANDARD / REGULAR FIT:</b>
              <p>If you prefer a closer, traditional fit without excessive volume, we recommend taking one size smaller than your usual size.</p>
            </div>
            <div className="tip-card">
              <b>STYLING ADVICE:</b>
              <p>Still uncertain about which size to choose? Message our sizing specialists on <a href="https://wa.me/message/5KFLGKP4XCG7C1" target="_blank" rel="noreferrer">WhatsApp</a> with your height and weight for tailored guidance.</p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function FaqPage() {
  const [openId, setOpenId] = useState(null);
  const navigate = useNavigate();

  const toggle = (id) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  const faqs = [
    {
      id: 1,
      icon: <ShoppingBag size={18} />,
      q: "How do I place an order on ENYTM™?",
      a: "Browse our collection, select your preferred product, choose your size and colour, and add it to your cart. Proceed to checkout, enter your delivery details, select your payment method and confirm your order."
    },
    {
      id: 2,
      icon: <Truck size={18} />,
      q: "What are your delivery timelines?",
      a: "Orders are processed after successful confirmation. Delivery timelines depend on your location and courier partner. You will receive tracking details once your order is dispatched."
    },
    {
      id: 3,
      icon: <Banknote size={18} />,
      q: "Do you offer Cash on Delivery (COD)?",
      a: "Yes! Cash on Delivery is available for eligible delivery locations. A nominal additional COD charge of ₹49 applies to COD orders."
    },
    {
      id: 4,
      icon: <CreditCard size={18} />,
      q: "Which payment methods are accepted?",
      a: "We aim to make checkout simple and secure. You can pay using available online payment options, including UPI, debit cards and credit cards. Cash on Delivery is also available where enabled."
    },
    {
      id: 5,
      icon: <RotateCcw size={18} />,
      q: "What is your return and exchange policy?",
      a: "If you receive a damaged, defective or incorrect product, please contact our support team with your order details and product photographs. Returns and exchanges are subject to our official Return & Refund Policy."
    },
    {
      id: 6,
      icon: <MapPin size={18} />,
      q: "How can I track my order?",
      a: "Visit the “Track Your Order” section under Customer Care. Enter your order details to check the latest shipment status."
    },
    {
      id: 7,
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="8" cy="14" r="5" />
          <circle cx="8" cy="14" r="1.5" />
          <path d="M8 9h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8" />
          <line x1="12" y1="9" x2="12" y2="12" />
          <line x1="15" y1="9" x2="15" y2="13" />
          <line x1="18" y1="9" x2="18" y2="12" />
        </svg>
      ),
      q: "What is the garment size and fit?",
      a: "Our collection features carefully designed fits, including oversized, boxy-fit and regular-fit styles. Please refer to the individual product description and Size Guide before placing your order."
    },
    {
      id: 8,
      icon: <Layers size={18} />,
      q: "What fabrics do you use?",
      a: "We focus on premium-quality fabrics, including heavyweight cotton, French Terry, Pima Cotton and Airtex Cotton. Fabric composition and GSM details are mentioned on individual product pages."
    },
    {
      id: 9,
      icon: <Pencil size={18} />,
      q: "Can I customize my T-shirt?",
      a: "Yes! ENYTM™ offers customization on selected products. Look for the Customize option on eligible product pages to explore personalization possibilities."
    },
    {
      id: 10,
      icon: <Headphones size={18} />,
      q: "How can I contact customer support?",
      a: (
        <div>
          <p>We’re here to help!</p>
          <ul style={{ margin: "8px 0 12px 18px", padding: 0, lineHeight: 1.7 }}>
            <li><strong>WhatsApp:</strong> Use the floating WhatsApp icon on our website.</li>
            <li><strong>Raise a Complaint:</strong> Visit the Customer Care section in your account.</li>
            <li><strong>Email:</strong> Use the contact email listed on our website.</li>
          </ul>
          <p>Please share your order ID when contacting us for faster assistance.</p>
        </div>
      )
    }
  ];

  return (
    <main className="faq-page">
      <div className="faq-container">
        <div className="faq-header">
          <button type="button" onClick={() => navigate(-1)} className="faq-back-link">
            <ChevronLeft size={16} /> BACK
          </button>
          <h1 className="faq-title">Frequently Asked Questions</h1>
          <p className="faq-subtitle">
            Find quick answers to the most common questions about orders, products, shipping, returns and more.
          </p>
          <p className="faq-kicker">Everything you need to know before shopping with ENYTM™.</p>
        </div>

        <div className="faq-accordion-list">
          {faqs.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id} className={`faq-card ${isOpen ? "open" : ""}`}>
                <button
                  type="button"
                  className="faq-question-btn"
                  onClick={() => toggle(item.id)}
                  aria-expanded={isOpen}
                >
                  <div className="faq-question-left">
                    <span className="faq-icon-wrap">{item.icon}</span>
                    <span className="faq-question-text">{item.q}</span>
                  </div>
                  <ChevronDown size={16} className={`faq-chevron ${isOpen ? "rotated" : ""}`} />
                </button>
                {isOpen && (
                  <div className="faq-answer-body">
                    {typeof item.a === "string" ? <p>{item.a}</p> : item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="faq-bottom-banner">
          <div className="faq-bottom-line" />
          <p className="faq-bottom-tagline">MORE THAN A MOMENT.</p>
          <p className="faq-bottom-desc">ENYTM™ – Architectural Streetwear. Built to Stand Out.</p>
        </div>
      </div>
    </main>
  );
}

function CustomizeTeePage() {
  const { addToCart } = useCart();
  const navigate = useNavigate();

  // Core customization state
  const [activeTab, setActiveTab] = useState("design"); // "design", "text", "logo", "templates", "placement"
  const [viewSide, setViewSide] = useState("front"); // "front", "back", "left", "right"
  const [selectedThumb, setSelectedThumb] = useState(0);
  const [selectedColor, setSelectedColor] = useState("offwhite");
  const [packageType, setPackageType] = useState("single"); // "single" (1 tee), "double" (2 tees)
  const [sizeTee1, setSizeTee1] = useState("L");
  const [sizeTee2, setSizeTee2] = useState("M");
  const [quantity, setQuantity] = useState(1);
  const [placement, setPlacement] = useState("front-center");
  const [activePlacement, setActivePlacement] = useState("front-center");
  const [printSize, setPrintSize] = useState("A3"); // "A4", "A3"

  // MULTIPLE DESIGNS PER PLACEMENT STATE
  const [placementDesigns, setPlacementDesigns] = useState({
    "front-center": {
      enabled: false,
      artwork: null,
      name: "Front Center Graphic",
      offsetX: 0,
      offsetY: 0,
      scale: 1.0,
      rotation: 0,
      flipped: false,
      opacity: 1,
      isImage: false,
    },
    "back-center": {
      enabled: false,
      artwork: null,
      name: "Back Center Artwork",
      offsetX: 0,
      offsetY: 0,
      scale: 1.15,
      rotation: 0,
      flipped: false,
      opacity: 1,
      isImage: false,
    },
    "sleeve-left": {
      enabled: false,
      artwork: null,
      name: "Left Sleeve Print",
      offsetX: 0,
      offsetY: 0,
      scale: 0.85,
      rotation: 0,
      flipped: false,
      opacity: 1,
      isImage: false,
    },
    "sleeve-right": {
      enabled: false,
      artwork: null,
      name: "Right Sleeve Print",
      offsetX: 0,
      offsetY: 0,
      scale: 0.85,
      rotation: 0,
      flipped: false,
      opacity: 1,
      isImage: false,
    },
    "sleeves": {
      enabled: false,
      artwork: null,
      name: "Sleeve Print",
      offsetX: 0,
      offsetY: 0,
      scale: 0.85,
      rotation: 0,
      flipped: false,
      opacity: 1,
      isImage: false,
    },
    "right-logo": {
      enabled: false,
      artwork: null,
      name: "Right Chest Emblem",
      offsetX: 0,
      offsetY: 0,
      scale: 1,
      rotation: 0,
      flipped: false,
      opacity: 1,
      isImage: false,
    },
    "complete-design": {
      enabled: false,
      artwork: null,
      name: "Complete T-Shirt Design",
      offsetX: 0,
      offsetY: 0,
      scale: 1,
      rotation: 0,
      flipped: false,
      opacity: 1,
      isImage: false,
    },
  });

  // Backward compatibility alias for single references
  const [completeDesignImages, setCompleteDesignImages] = useState([]);
  const [activeCompleteImageIdx, setActiveCompleteImageIdx] = useState(0);
  const completeImageItems = completeDesignImages.filter((item) => item && item.isImage && item.dataUrl);
  const activeCompleteItem = completeImageItems[activeCompleteImageIdx] || completeImageItems[0] || null;
  const isCompleteTeeView = activePlacement === "complete-design" && Boolean(activeCompleteItem?.dataUrl);

  const currentActiveDesign = placementDesigns[activePlacement] || placementDesigns["front-center"];
  const uploadedDesign = currentActiveDesign && currentActiveDesign.enabled && (currentActiveDesign.artwork || currentActiveDesign.name) ? {
    name: currentActiveDesign.name,
    dataUrl: currentActiveDesign.artwork,
    isImage: currentActiveDesign.isImage,
    size: currentActiveDesign.size || "Original",
  } : null;

  const artworkScale = currentActiveDesign?.scale ?? 1;
  const artworkRotation = currentActiveDesign?.rotation ?? 0;
  const artworkOpacity = currentActiveDesign?.opacity ?? 1;
  const artworkFlipped = currentActiveDesign?.flipped ?? false;
  const artworkOffsetX = currentActiveDesign?.offsetX ?? 0;
  const artworkOffsetY = currentActiveDesign?.offsetY ?? 0;
  const isArtworkVisible = (currentActiveDesign?.enabled && Boolean(currentActiveDesign?.artwork)) || false;

  const setArtworkScale = (val) => {
    setPlacementDesigns((prev) => ({
      ...prev,
      [activePlacement]: {
        ...prev[activePlacement],
        scale: typeof val === "function" ? val(prev[activePlacement]?.scale || 1) : val,
      },
    }));
  };

  const setArtworkRotation = (val) => {
    setPlacementDesigns((prev) => ({
      ...prev,
      [activePlacement]: {
        ...prev[activePlacement],
        rotation: typeof val === "function" ? val(prev[activePlacement]?.rotation || 0) : val,
      },
    }));
  };

  const setArtworkFlipped = (val) => {
    setPlacementDesigns((prev) => ({
      ...prev,
      [activePlacement]: {
        ...prev[activePlacement],
        flipped: typeof val === "function" ? val(prev[activePlacement]?.flipped || false) : val,
      },
    }));
  };

  const setArtworkOffsetX = (val) => {
    setPlacementDesigns((prev) => ({
      ...prev,
      [activePlacement]: {
        ...prev[activePlacement],
        offsetX: typeof val === "function" ? val(prev[activePlacement]?.offsetX || 0) : val,
      },
    }));
  };

  const setArtworkOffsetY = (val) => {
    setPlacementDesigns((prev) => ({
      ...prev,
      [activePlacement]: {
        ...prev[activePlacement],
        offsetY: typeof val === "function" ? val(prev[activePlacement]?.offsetY || 0) : val,
      },
    }));
  };

  const setIsArtworkVisible = (val) => {
    setPlacementDesigns((prev) => ({
      ...prev,
      [activePlacement]: {
        ...prev[activePlacement],
        enabled: typeof val === "function" ? val(prev[activePlacement]?.enabled ?? true) : val,
      },
    }));
  };

  const setArtworkOpacity = (val) => {
    setPlacementDesigns((prev) => ({
      ...prev,
      [activePlacement]: {
        ...prev[activePlacement],
        opacity: typeof val === "function" ? val(prev[activePlacement]?.opacity || 1) : val,
      },
    }));
  };

  const setUploadedDesign = (val) => {
    if (!val) {
      setPlacementDesigns((prev) => ({
        ...prev,
        [activePlacement]: {
          ...prev[activePlacement],
          enabled: false,
          artwork: null,
          name: "",
        },
      }));
    }
  };

  // Custom text state
  const [customText, setCustomText] = useState("");
  const [textColor, setTextColor] = useState("#ffffff");
  const [textFont, setTextFont] = useState("montserrat");
  const [textSize, setTextSize] = useState("md"); // "sm", "md", "lg"
  const [isTextBold, setIsTextBold] = useState(true);
  const [isTextItalic, setIsTextItalic] = useState(false);
  const [textAlignment, setTextAlignment] = useState("center");
  const [textOffsetY, setTextOffsetY] = useState(0);
  const [isTextVisible, setIsTextVisible] = useState(true);

  // History for Undo / Redo
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // UI Modals & feedback
  const [isZoomed, setIsZoomed] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1); // 1, 1.25, 1.5
  const [is360Playing, setIs360Playing] = useState(false);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [hasConfirmedCheckbox, setHasConfirmedCheckbox] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isCompleteDragging, setIsCompleteDragging] = useState(false);
  const [addedToast, setAddedToast] = useState(false);
  const [draftToast, setDraftToast] = useState(false);
  const [isSavingDesign, setIsSavingDesign] = useState(false);
  const [readyWhatsAppUrl, setReadyWhatsAppUrl] = useState("");
  const [activeTemplateCategory, setActiveTemplateCategory] = useState("all");
  const savedCustomer = useMemo(() => {
    try { return JSON.parse(localStorage.getItem("enytm-user") || "null") || {}; } catch { return {}; }
  }, []);
  const [customerName, setCustomerName] = useState(() => String(savedCustomer?.name || ""));
  const [customerEmail, setCustomerEmail] = useState(() => String(savedCustomer?.email || ""));
  const [customerPhone, setCustomerPhone] = useState(() => String(savedCustomer?.phone || ""));
  const [confirmError, setConfirmError] = useState("");

  const fileInputRef = useRef(null);
  const completeFileInputRef = useRef(null);
  const canvasRef = useRef(null);

  // REAL-TIME DIRECT MANIPULATION CANVAS STATE
  const [selectedElement, setSelectedElement] = useState(null); // "front-center" | "back-center" | "sleeves" | "right-logo" | "text" | null
  const [isTransforming, setIsTransforming] = useState(null); // "move" | "resize-nw" | "resize-ne" | "resize-se" | "resize-sw" | "rotate" | null
  const [isSnappedToCenter, setIsSnappedToCenter] = useState(false);
  const [isFabricBlend, setIsFabricBlend] = useState(true);
  const [textOffsetX, setTextOffsetX] = useState(0);
  const [textScale, setTextScale] = useState(1);
  const [textRotation, setTextRotation] = useState(0);

  const transformRef = useRef({
    type: null,
    element: null,
    startX: 0,
    startY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
    startScale: 1,
    startRot: 0,
    centerX: 0,
    centerY: 0,
    initialDist: 1,
    initialAngle: 0,
  });

  // Start real-time transformation on canvas (multi-placement & text)
  const startTransform = (e, element, type) => {
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();
    setSelectedElement(element);
    setIsTransforming(type);

    if (element && element !== "text" && element !== "artwork") {
      setActivePlacement(element);
      setPlacement(element);
    }

    const clientX = e.clientX ?? (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
    const clientY = e.clientY ?? (e.touches && e.touches[0] ? e.touches[0].clientY : 0);

    let centerX = clientX;
    let centerY = clientY;

    const overlayEl = e.currentTarget.closest(".tee-interactive-overlay");
    if (overlayEl) {
      const rect = overlayEl.getBoundingClientRect();
      centerX = rect.left + rect.width / 2;
      centerY = rect.top + rect.height / 2;
    } else if (canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      centerX = rect.left + rect.width / 2;
      centerY = rect.top + rect.height / 2;
    }

    const initialDist = Math.hypot(clientX - centerX, clientY - centerY) || 1;
    const initialAngle = Math.atan2(clientY - centerY, clientX - centerX) * (180 / Math.PI);

    let startOffsetX = 0;
    let startOffsetY = 0;
    let startScale = 1;
    let startRot = 0;

    if (element === "text") {
      startOffsetX = textOffsetX;
      startOffsetY = textOffsetY;
      startScale = textScale;
      startRot = textRotation;
    } else {
      const pKey = element === "artwork" ? activePlacement : element;
      const design = placementDesigns[pKey] || placementDesigns["front-center"] || {};
      startOffsetX = design.offsetX || 0;
      startOffsetY = design.offsetY || 0;
      startScale = design.scale || 1;
      startRot = design.rotation || 0;
    }

    transformRef.current = {
      type,
      element,
      startX: clientX,
      startY: clientY,
      startOffsetX,
      startOffsetY,
      startScale,
      startRot,
      centerX,
      centerY,
      initialDist,
      initialAngle,
    };
  };

  // Global pointer & touch tracking for buttery smooth 60fps direct manipulation
  useEffect(() => {
    const onPointerMove = (e) => {
      if (!isTransforming) return;
      const clientX = e.clientX ?? (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
      const clientY = e.clientY ?? (e.touches && e.touches[0] ? e.touches[0].clientY : 0);
      const {
        type,
        element,
        startX,
        startY,
        startOffsetX,
        startOffsetY,
        startScale,
        startRot,
        centerX,
        centerY,
        initialDist,
        initialAngle,
      } = transformRef.current;

      if (type === "move") {
        const dx = clientX - startX;
        const dy = clientY - startY;
        let newX = startOffsetX + dx;
        let newY = startOffsetY + dy;

        // Constraint check - limit to canvas boundary +/- 160px horizontal, +/- 170px vertical
        newX = Math.max(-160, Math.min(160, newX));
        newY = Math.max(-170, Math.min(170, newY));

        // Magnetic snap to center within 8px
        if (Math.abs(newX) < 8) {
          newX = 0;
          setIsSnappedToCenter(true);
        } else {
          setIsSnappedToCenter(false);
        }

        if (element === "text") {
          setTextOffsetX(newX);
          setTextOffsetY(newY);
        } else {
          const pKey = element === "artwork" ? activePlacement : element;
          setPlacementDesigns((prev) => ({
            ...prev,
            [pKey]: {
              ...prev[pKey],
              offsetX: newX,
              offsetY: newY,
            },
          }));
        }
      } else if (type.startsWith("resize")) {
        const currDist = Math.hypot(clientX - centerX, clientY - centerY);
        const ratio = currDist / initialDist;
        const newScale = Math.min(2.5, Math.max(0.3, Number((startScale * ratio).toFixed(2))));
        if (element === "text") {
          setTextScale(newScale);
        } else {
          const pKey = element === "artwork" ? activePlacement : element;
          setPlacementDesigns((prev) => ({
            ...prev,
            [pKey]: {
              ...prev[pKey],
              scale: newScale,
            },
          }));
        }
      } else if (type === "rotate") {
        const currAngle = Math.atan2(clientY - centerY, clientX - centerX) * (180 / Math.PI);
        const delta = currAngle - initialAngle;
        let newRot = Math.round((startRot + delta + 360) % 360);
        // Magnetic snap to 0, 90, 180, 270 if within 5 degrees
        [0, 90, 180, 270, 360].forEach((snap) => {
          if (Math.abs(newRot - snap) < 5) newRot = snap % 360;
        });
        if (element === "text") {
          setTextRotation(newRot);
        } else {
          const pKey = element === "artwork" ? activePlacement : element;
          setPlacementDesigns((prev) => ({
            ...prev,
            [pKey]: {
              ...prev[pKey],
              rotation: newRot,
            },
          }));
        }
      }
    };

    const onPointerUp = () => {
      setIsTransforming(null);
      setIsSnappedToCenter(false);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("touchmove", onPointerMove, { passive: false });
    window.addEventListener("touchend", onPointerUp);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("touchmove", onPointerMove);
      window.removeEventListener("touchend", onPointerUp);
    };
  }, [isTransforming, activePlacement]);

  // Keyboard shortcut listener for precision nudge and deletion
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!selectedElement) return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;

      const step = e.shiftKey ? 10 : 2;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (selectedElement === "text") setTextOffsetX((x) => x - step);
        else {
          const pKey = selectedElement === "artwork" ? activePlacement : selectedElement;
          setPlacementDesigns((prev) => ({
            ...prev,
            [pKey]: { ...prev[pKey], offsetX: (prev[pKey]?.offsetX || 0) - step }
          }));
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (selectedElement === "text") setTextOffsetX((x) => x + step);
        else {
          const pKey = selectedElement === "artwork" ? activePlacement : selectedElement;
          setPlacementDesigns((prev) => ({
            ...prev,
            [pKey]: { ...prev[pKey], offsetX: (prev[pKey]?.offsetX || 0) + step }
          }));
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (selectedElement === "text") setTextOffsetY((y) => y - step);
        else {
          const pKey = selectedElement === "artwork" ? activePlacement : selectedElement;
          setPlacementDesigns((prev) => ({
            ...prev,
            [pKey]: { ...prev[pKey], offsetY: (prev[pKey]?.offsetY || 0) - step }
          }));
        }
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (selectedElement === "text") setTextOffsetY((y) => y + step);
        else {
          const pKey = selectedElement === "artwork" ? activePlacement : selectedElement;
          setPlacementDesigns((prev) => ({
            ...prev,
            [pKey]: { ...prev[pKey], offsetY: (prev[pKey]?.offsetY || 0) + step }
          }));
        }
      } else if (e.key === "Escape") {
        setSelectedElement(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedElement, activePlacement]);

  // Asset paths with cache buster to guarantee fresh loads
  const PLAIN_TEE_FRONT = "/customize/tee-front-offwhite.jpg?v=16";
  const PLAIN_TEE_BACK = "/customize/tee-back.jpg?v=16";
  const PLAIN_TEE_LEFT = "/customize/tee-left.jpg?v=16";
  const PLAIN_TEE_RIGHT = "/customize/tee-right.jpg?v=16";

  const getStageTeeImage = (side, colorId = selectedColor) => {
    const c = (colorId || "offwhite").toLowerCase();
    const cleanSide = ["front", "back", "left", "right"].includes(side) ? side : "front";
    if (c === "charcoal-olive" || c === "olive" || c === "charcoal") {
      return `/customize/tee-${cleanSide}-charcoal-olive.jpg?v=17`;
    }
    if (c === "carob-brown" || c === "coffee" || c === "brown") {
      return `/customize/tee-${cleanSide}-carob-brown.jpg?v=17`;
    }
    if (c === "black") return `/customize/tee-${cleanSide}-black.jpg?v=18`;
    if (c === "sand-beige" || c === "beige") return `/customize/tee-${cleanSide}-sand-beige.jpg?v=18`;

    if (cleanSide === "back") return PLAIN_TEE_BACK;
    if (cleanSide === "left") return PLAIN_TEE_LEFT;
    if (cleanSide === "right") return PLAIN_TEE_RIGHT;
    return PLAIN_TEE_FRONT;
  };
  const STUDIO_ARTWORK = "/customize/mountain-artwork-pure.png?v=2";

  // Garment Colors - Official ENYTM oversized tee colorways
  const colors = [
    { id: "offwhite", name: "off White", hex: "#ebddd0", filter: "none", available: true },
    { id: "charcoal-olive", name: "Dark charcoal olive green", hex: "#22241e", filter: "none", available: true },
    { id: "carob-brown", name: "Dark carob brown", hex: "#2b201a", filter: "none", available: true },
    { id: "black", name: "Black", hex: "#141414", filter: "none", available: true },
    { id: "sand-beige", name: "Sand beige", hex: "#c8b79d", filter: "none", available: true },
  ];

  const currentColorObj = colors.find((c) => c.id === selectedColor) || colors[0];

  // Real Garment Color States
  const [activeStageTeeSrc, setActiveStageTeeSrc] = useState(() => getStageTeeImage("front", "offwhite"));
  const [thumbImages, setThumbImages] = useState({
    front: getStageTeeImage("front", "offwhite"),
    back: PLAIN_TEE_BACK,
    left: PLAIN_TEE_LEFT,
    right: PLAIN_TEE_RIGHT,
  });

  // Sets the active stage tee: direct real photography for front & colors with full photosets, dynamic garment dye for others
  useEffect(() => {
    let isCancelled = false;
    const baseSrc = getStageTeeImage(viewSide, selectedColor);
    const hasFullPhotoset = ["offwhite", "charcoal-olive", "carob-brown", "black", "sand-beige"].includes(selectedColor);
    const isDirectPhoto = viewSide === "front" || hasFullPhotoset;

    if (isDirectPhoto) {
      setActiveStageTeeSrc(baseSrc);
    } else {
      getDynamicGarmentImage(baseSrc, selectedColor).then((dyedSrc) => {
        if (!isCancelled && dyedSrc) {
          setActiveStageTeeSrc(dyedSrc);
        }
      });
    }
    return () => {
      isCancelled = true;
    };
  }, [viewSide, selectedColor]);

  // Sync gallery thumbnails with active garment colorway
  useEffect(() => {
    let isCancelled = false;
    const frontImg = getStageTeeImage("front", selectedColor);
    const hasFullPhotoset = ["offwhite", "charcoal-olive", "carob-brown", "black", "sand-beige"].includes(selectedColor);

    if (hasFullPhotoset) {
      setThumbImages({
        front: frontImg,
        back: getStageTeeImage("back", selectedColor),
        left: getStageTeeImage("left", selectedColor),
        right: getStageTeeImage("right", selectedColor),
      });
      return;
    }

    const views = ["back", "left", "right"];
    views.forEach(async (v) => {
      const src = getStageTeeImage(v, selectedColor);
      const dyed = await getDynamicGarmentImage(src, selectedColor);
      if (!isCancelled && dyed) {
        setThumbImages((prev) => ({ ...prev, [v]: dyed }));
      }
    });
    setThumbImages((prev) => ({ ...prev, front: frontImg }));

    return () => {
      isCancelled = true;
    };
  }, [selectedColor]);

  // Background pre-warming for instant 0ms color switches
  useEffect(() => {
    const idleTimer = setTimeout(() => {
      const nonWhiteColors = colors.filter((c) => !["offwhite", "charcoal-olive", "carob-brown", "black", "sand-beige"].includes(c.id)).map((c) => c.id);
      const baseSrc = getStageTeeImage(viewSide);
      nonWhiteColors.forEach((c) => {
        getDynamicGarmentImage(baseSrc, c);
      });
    }, 200);
    return () => clearTimeout(idleTimer);
  }, [viewSide]);

  // Gallery Thumbnails
  const galleryThumbs = [
    { id: 0, title: "Front View", img: thumbImages.front || PLAIN_TEE_FRONT, view: "front" },
    { id: 1, title: "Back View", img: thumbImages.back || PLAIN_TEE_BACK, view: "back" },
    { id: 2, title: "Left Side", img: thumbImages.left || PLAIN_TEE_LEFT, view: "left" },
    { id: 3, title: "Right Side", img: thumbImages.right || PLAIN_TEE_RIGHT, view: "right" },
  ];

  // Pre-designed template library
  const templateLibrary = [
    { id: "tmpl-1", category: "Nature", title: "Alpine Sunrise", image: STUDIO_ARTWORK },
    { id: "tmpl-2", category: "Streetwear", title: "Midnight 98", text: "MIDNIGHT 98", font: "streetwear" },
    { id: "tmpl-3", category: "Typography", title: "More Than A Moment", text: "MORE THAN A MOMENT.", font: "montserrat" },
    { id: "tmpl-4", category: "Minimalist", title: "Tokyo Minimal", text: "TOKYO // 2026", font: "display" },
    { id: "tmpl-5", category: "Vintage", title: "Heritage Archive", text: "ENYTM HERITAGE", font: "serif" },
    { id: "tmpl-6", category: "Abstract", title: "Balance Wave", text: "B A L A N C E", font: "poppins" },
  ];

  // 360 Rotation Timer
  useEffect(() => {
    if (!is360Playing) return;
    const views = ["front", "left", "back", "right"];
    const timer = setInterval(() => {
      setViewSide((curr) => {
        const idx = views.indexOf(curr);
        return views[(idx + 1) % views.length];
      });
    }, 1100);
    return () => clearInterval(timer);
  }, [is360Playing]);

  // Autosave & Restore Draft from LocalStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem("enytm_custom_draft");
      if (saved) {
        const draft = JSON.parse(saved);
        if (draft.selectedColor) setSelectedColor(draft.selectedColor);
        if (draft.placement) setPlacement(draft.placement);
        if (draft.printSize) setPrintSize(draft.printSize);
        if (draft.customText !== undefined) setCustomText(draft.customText);
        if (draft.textColor) setTextColor(draft.textColor);
        if (draft.textFont) setTextFont(draft.textFont);
        if (draft.sizeTee1) setSizeTee1(draft.sizeTee1);
        if (draft.packageType) setPackageType(draft.packageType);
        if (draft.artworkScale) setArtworkScale(draft.artworkScale);
        if (draft.artworkOpacity) setArtworkOpacity(draft.artworkOpacity);
        setDraftToast(true);
        setTimeout(() => setDraftToast(false), 2600);
      }
    } catch (e) { }
  }, []);

  const saveCurrentDraft = () => {
    try {
      const draft = {
        selectedColor,
        placement,
        printSize,
        customText,
        textColor,
        textFont,
        sizeTee1,
        sizeTee2,
        packageType,
        quantity,
        artworkScale,
        artworkOpacity,
        artworkRotation,
      };
      localStorage.setItem("enytm_custom_draft", JSON.stringify(draft));
      setDraftToast(true);
      setTimeout(() => setDraftToast(false), 2400);
    } catch (e) { }
  };

  // Push State to History
  const pushState = () => {
    const currentState = {
      placement,
      printSize,
      artworkScale,
      artworkRotation,
      artworkOpacity,
      artworkOffsetX,
      artworkOffsetY,
      customText,
      textColor,
      textFont,
    };
    setHistory((prev) => [...prev.slice(0, historyIndex + 1), currentState]);
    setHistoryIndex((prev) => prev + 1);
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const target = history[historyIndex - 1];
      setPlacement(target.placement);
      setPrintSize(target.printSize);
      setArtworkScale(target.artworkScale);
      setArtworkRotation(target.artworkRotation);
      setArtworkOpacity(target.artworkOpacity);
      setArtworkOffsetX(target.artworkOffsetX);
      setArtworkOffsetY(target.artworkOffsetY);
      setCustomText(target.customText);
      setTextColor(target.textColor);
      setTextFont(target.textFont);
      setHistoryIndex(historyIndex - 1);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const target = history[historyIndex + 1];
      setPlacement(target.placement);
      setPrintSize(target.printSize);
      setArtworkScale(target.artworkScale);
      setArtworkRotation(target.artworkRotation);
      setArtworkOpacity(target.artworkOpacity);
      setArtworkOffsetX(target.artworkOffsetX);
      setArtworkOffsetY(target.artworkOffsetY);
      setCustomText(target.customText);
      setTextColor(target.textColor);
      setTextFont(target.textFont);
      setHistoryIndex(historyIndex + 1);
    }
  };

  const handleResetDesign = () => {
    // Reset all placement designs back to clean blank garment
    setPlacementDesigns({
      "front-center": {
        enabled: false,
        artwork: null,
        name: "Front Center Graphic",
        offsetX: 0,
        offsetY: 0,
        scale: 1,
        rotation: 0,
        flipped: false,
        opacity: 1,
        isImage: false,
      },
      "back-center": {
        enabled: false,
        artwork: null,
        name: "Back Center Graphic",
        offsetX: 0,
        offsetY: 0,
        scale: 1,
        rotation: 0,
        flipped: false,
        opacity: 1,
        isImage: false,
      },
      "sleeve-left": {
        enabled: false,
        artwork: null,
        name: "Left Sleeve Print",
        offsetX: 0,
        offsetY: 0,
        scale: 1,
        rotation: 0,
        flipped: false,
        opacity: 1,
        isImage: false,
      },
      "sleeve-right": {
        enabled: false,
        artwork: null,
        name: "Right Sleeve Print",
        offsetX: 0,
        offsetY: 0,
        scale: 1,
        rotation: 0,
        flipped: false,
        opacity: 1,
        isImage: false,
      },
      "sleeves": {
        enabled: false,
        artwork: null,
        name: "Sleeve Print",
        offsetX: 0,
        offsetY: 0,
        scale: 1,
        rotation: 0,
        flipped: false,
        opacity: 1,
        isImage: false,
      },
      "right-logo": {
        enabled: false,
        artwork: null,
        name: "Right Chest Emblem",
        offsetX: 0,
        offsetY: 0,
        scale: 1,
        rotation: 0,
        flipped: false,
        opacity: 1,
        isImage: false,
      },
      "complete-design": {
        enabled: false,
        artwork: null,
        name: "Complete T-Shirt Design",
        offsetX: 0,
        offsetY: 0,
        scale: 1,
        rotation: 0,
        flipped: false,
        opacity: 1,
        isImage: false,
      },
    });
    setCustomText("");
    setTextOffsetX(0);
    setTextOffsetY(0);
    setTextScale(1);
    setTextRotation(0);
    setSelectedElement(null);
    setIsTransforming(null);
    setPlacement("front-center");
    setActivePlacement("front-center");
    setCompleteDesignImages([]);
    setActiveCompleteImageIdx(0);
    localStorage.removeItem("enytm_custom_draft");
  };

  const removeCompleteDesignImage = (imgId) => {
    setCompleteDesignImages((prev) => {
      const next = prev.filter((item) => item.id !== imgId);
      const nextImages = next.filter((item) => item.isImage && item.dataUrl);
      setActiveCompleteImageIdx((idx) => (nextImages.length ? Math.min(idx, nextImages.length - 1) : 0));
      setPlacementDesigns((pd) => ({
        ...pd,
        "complete-design": {
          ...pd["complete-design"],
          enabled: next.length > 0,
          artwork: nextImages[0]?.dataUrl || null,
          name: next.length ? `${next.length} design file${next.length > 1 ? "s" : ""}` : "",
          isImage: nextImages.length > 0,
        },
      }));
      return next;
    });
  };

  const scrollToTeePreview = () => {
    setTimeout(() => {
      const stage = document.querySelector(".customize-stage-wrapper") || document.querySelector(".customize-left-section");
      if (stage) {
        const y = stage.getBoundingClientRect().top + window.scrollY - 96;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }, 120);
  };

  // Upload handler - supports multiple files for Complete Tee, single file for individual placements
  const handleFileUpload = (filesOrFile, targetPlacement = activePlacement) => {
    const fileList = filesOrFile instanceof FileList || Array.isArray(filesOrFile)
      ? Array.from(filesOrFile)
      : filesOrFile ? [filesOrFile] : [];
    if (!fileList.length) return;

    const validFiles = fileList.filter((file) => {
      if (file.size > 50 * 1024 * 1024) {
        alert(`"${file.name}" is too large! Maximum supported size is 50 MB.`);
        return false;
      }
      return true;
    });
    if (!validFiles.length) return;
    pushState();

    if (targetPlacement === "complete-design") {
      setActivePlacement("complete-design");
      setPlacement("complete-design");
      setViewSide("front");
      validFiles.forEach((file, idx) => {
        const isImg = file.type.startsWith("image/") || /\.(png|jpe?g|webp|svg|gif|bmp)$/i.test(file.name);
        const itemId = `complete-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
        const sizeLabel = (file.size / (1024 * 1024)).toFixed(2) + " MB";

        if (isImg) {
          const reader = new FileReader();
          reader.onload = (e) => {
            const dataUrl = e.target.result;
            setCompleteDesignImages((prev) => {
              const next = [...prev, { id: itemId, name: file.name, size: sizeLabel, dataUrl, isImage: true }];
              const nextImgs = next.filter((x) => x.isImage && x.dataUrl);
              if (idx === 0) {
                setActiveCompleteImageIdx(Math.max(0, nextImgs.length - 1));
                scrollToTeePreview();
              }
              setPlacementDesigns((pd) => ({
                ...pd,
                "complete-design": {
                  ...pd["complete-design"],
                  enabled: true,
                  artwork: nextImgs[0]?.dataUrl || dataUrl,
                  name: `${next.length} design file${next.length > 1 ? "s" : ""}`,
                  size: sizeLabel,
                  isImage: true,
                  opacity: 1,
                },
              }));
              return next;
            });
          };
          reader.readAsDataURL(file);
        } else {
          setCompleteDesignImages((prev) => {
            const next = [...prev, { id: itemId, name: file.name, size: sizeLabel, dataUrl: null, isImage: false }];
            setPlacementDesigns((pd) => ({
              ...pd,
              "complete-design": {
                ...pd["complete-design"],
                enabled: true,
                name: `${next.length} design file${next.length > 1 ? "s" : ""}`,
                size: sizeLabel,
              },
            }));
            return next;
          });
        }
      });
      setSelectedElement(null);
      if (!validFiles[0]?.type?.startsWith("image/") && !/\.(png|jpe?g|webp|svg|gif|bmp)$/i.test(validFiles[0]?.name || "")) {
        scrollToTeePreview();
      }
      return;
    }

    const file = validFiles[0];
    const isImg = file.type.startsWith("image/") || /\.(png|jpe?g|webp|svg|gif|bmp)$/i.test(file.name);

    if (isImg) {
      const reader = new FileReader();
      reader.onload = (e) => {
        setPlacementDesigns((prev) => ({
          ...prev,
          [targetPlacement]: {
            ...prev[targetPlacement],
            enabled: true,
            artwork: e.target.result,
            name: file.name,
            size: (file.size / (1024 * 1024)).toFixed(2) + " MB",
            isImage: true,
            opacity: 1,
          },
        }));
        setSelectedElement(targetPlacement);
        scrollToTeePreview();
      };
      reader.readAsDataURL(file);
    } else {
      setPlacementDesigns((prev) => ({
        ...prev,
        [targetPlacement]: {
          ...prev[targetPlacement],
          enabled: true,
          artwork: null,
          name: file.name,
          size: (file.size / (1024 * 1024)).toFixed(2) + " MB",
          isImage: false,
          opacity: 1,
        },
      }));
      setSelectedElement(targetPlacement);
      scrollToTeePreview();
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length) {
      handleFileUpload(e.dataTransfer.files);
    }
  };

  // Pricing formula matching exact specifications:
  // Base T-Shirt: ₹799
  // Placements:
  // Front Print: ₹79
  // Right Logo: ₹49
  // Back Print: ₹99
  // Left Sleeve: ₹39
  // Right Sleeve: ₹39
  const baseTeePrice = 799;
  const fabricName = "Boxy Fit Oversized T-Shirt";
  const numTees = Math.max(1, quantity);

  const hasFrontPrint = Boolean(
    (placementDesigns["front-center"]?.enabled && placementDesigns["front-center"]?.artwork) ||
    (isTextVisible && customText && (placement === "front-center" || placement === "chest-centre"))
  );
  const hasLogoPrint = Boolean(
    (placementDesigns["right-logo"]?.enabled && placementDesigns["right-logo"]?.artwork) ||
    (isTextVisible && customText && placement === "right-logo")
  );
  const hasBackPrint = Boolean(
    (placementDesigns["back-center"]?.enabled && placementDesigns["back-center"]?.artwork) ||
    (isTextVisible && customText && (placement === "back-center" || placement === "back"))
  );
  const hasLeftSleeve = Boolean(
    (placementDesigns["sleeve-left"]?.enabled && placementDesigns["sleeve-left"]?.artwork) ||
    (isTextVisible && customText && (placement === "sleeve-left" || placement === "sleeves"))
  );
  const hasRightSleeve = Boolean(
    (placementDesigns["sleeve-right"]?.enabled && placementDesigns["sleeve-right"]?.artwork) ||
    (isTextVisible && customText && (placement === "sleeve-right" || placement === "sleeves"))
  );
  const hasCompleteDesign = Boolean(
    completeDesignImages.length > 0 ||
    (placementDesigns["complete-design"]?.enabled &&
      (placementDesigns["complete-design"]?.artwork || placementDesigns["complete-design"]?.name))
  );

  const hasAnyCustomization = Boolean(
    hasFrontPrint || hasLogoPrint || hasBackPrint || hasLeftSleeve || hasRightSleeve || hasCompleteDesign ||
    (isTextVisible && customText?.trim()) ||
    (uploadedDesign && (uploadedDesign.dataUrl || uploadedDesign.name))
  );

  // 1. Customization base fee on customization page: ₹79 for first T-shirt; +₹40 per additional T-shirt from 2nd
  // eg: 1 tee: 79; 2 tees: 119; 3 tees: 159
  // Always applied on customization page
  const customizationFee = numTees >= 1 ? 79 + (numTees - 1) * 40 : 0;
  const customizationFeePerTee = numTees > 0 ? customizationFee / numTees : 0;

  // 2. Separate print placement charges (Front: ₹79, Logo: ₹49 or FREE with Front/Back, Back: ₹99, Sleeves: ₹39 each):
  const isLogoFree = hasFrontPrint || hasBackPrint;
  const frontPrintFee = hasFrontPrint ? 79 : 0;
  const logoPrintFee = hasLogoPrint ? (isLogoFree ? 0 : 49) : 0;
  const backPrintFee = hasBackPrint ? 99 : 0;
  const leftSleeveFee = hasLeftSleeve ? 39 : 0;
  const rightSleeveFee = hasRightSleeve ? 39 : 0;

  const totalPrintsFeePerTee = frontPrintFee + logoPrintFee + backPrintFee + leftSleeveFee + rightSleeveFee;
  const printPlacementFee = totalPrintsFeePerTee * numTees;

  // 3. Order Total: Base tees + Customization fee + Separate print placement charges
  const orderTotal = (baseTeePrice * numTees) + customizationFee + printPlacementFee;

  // State for download mockup indicator
  const [isDownloadingMockup, setIsDownloadingMockup] = useState(false);

  // Helper to load an image via Promise
  const loadImageAsync = (src) => {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  };

  // Reusable multi-angle 1024x1024 composite mockup generator (Front, Back, Left, Right)
  const renderAngleMockup = async (targetSide) => {
    const canvasWidth = 1024;
    const canvasHeight = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // 1. Studio Stage Background (#090909)
    ctx.fillStyle = "#090909";
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    // 2. Base Garment with Real Fabric Dyeing for targetSide
    const rawTeeSrc = getStageTeeImage(targetSide, selectedColor);
    const dyedTeeSrc = targetSide === "front" || ["offwhite", "charcoal-olive", "carob-brown", "black", "sand-beige"].includes(selectedColor)
      ? rawTeeSrc
      : await getDynamicGarmentImage(rawTeeSrc, selectedColor);

    const teeImg = await loadImageAsync(dyedTeeSrc);
    if (teeImg) {
      const natW = teeImg.naturalWidth || 819;
      const natH = teeImg.naturalHeight || 1024;
      const imgAspect = natW / natH;
      let teeW = canvasWidth;
      let teeH = canvasHeight;
      let teeX = 0;
      let teeY = 0;
      if (imgAspect < 1) {
        teeH = canvasHeight;
        teeW = canvasHeight * imgAspect;
        teeX = (canvasWidth - teeW) / 2;
        teeY = 0;
      } else {
        teeW = canvasWidth;
        teeH = canvasWidth / imgAspect;
        teeX = 0;
        teeY = (canvasHeight - teeH) / 2;
      }
      ctx.drawImage(teeImg, teeX, teeY, teeW, teeH);
    }

    // 3. Placement Layout Configurations
    const placementConfigs = {
      "front-center": { left: 0.50, top: 0.27, width: 0.32, height: 0.32 },
      "back-center": { left: 0.50, top: 0.31, width: 0.36, height: 0.42 },
      "sleeve-left": { left: 0.51, top: 0.31, width: 0.22, height: 0.22 },
      "sleeve-right": { left: 0.51, top: 0.31, width: 0.22, height: 0.22 },
      "sleeves": { left: 0.51, top: 0.31, width: 0.22, height: 0.22 },
      "right-logo": { left: 0.63, top: 0.27, width: 0.13, height: 0.13 },
      "complete-design": { left: 0.50, top: 0.22, width: 0.54, height: 0.56 },
    };

    // 4. Render Active Graphics for this Angle
    const activeEntries = Object.entries(placementDesigns).filter(([placeKey, d]) => {
      if (!d || !d.enabled || !d.artwork) return false;
      if (placeKey === "complete-design") return false;
      if (targetSide === "front") return placeKey === "front-center" || placeKey === "right-logo" || placeKey === "chest-centre";
      if (targetSide === "back") return placeKey === "back-center" || placeKey === "back";
      if (targetSide === "left") return placeKey === "sleeve-left" || placeKey === "sleeves";
      if (targetSide === "right") return placeKey === "sleeve-right" || placeKey === "sleeves";
      return false;
    });

    for (const [placeKey, design] of activeEntries) {
      const img = await loadImageAsync(design.artwork);
      if (!img) continue;

      const cfg = placementConfigs[placeKey] || placementConfigs["front-center"];
      const boxW = canvasWidth * cfg.width;
      const boxH = canvasHeight * cfg.height;
      const centerX = (canvasWidth * cfg.left) + ((design.offsetX || 0) * (canvasWidth / 500));
      const centerY = (canvasHeight * cfg.top) + (boxH / 2) + ((design.offsetY || 0) * (canvasHeight / 500));

      ctx.save();
      ctx.translate(centerX, centerY);
      if (design.rotation) ctx.rotate((design.rotation * Math.PI) / 180);
      const scaleXVal = (design.scale || 1) * (design.flipped ? -1 : 1);
      const scaleYVal = design.scale || 1;
      ctx.scale(scaleXVal, scaleYVal);
      ctx.globalAlpha = design.opacity ?? 1;

      if (isFabricBlend && selectedColor !== "black") {
        ctx.globalCompositeOperation = "multiply";
      }

      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      let drawW = boxW;
      let drawH = boxH;
      if (natW && natH) {
        const imgAspect = natW / natH;
        const boxAspect = boxW / boxH;
        if (imgAspect > boxAspect) {
          drawW = boxW;
          drawH = boxW / imgAspect;
        } else {
          drawH = boxH;
          drawW = boxH * imgAspect;
        }
      }
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }

    // 5. Render Custom Typography for this Angle
    const isTextOnThisSide = isTextVisible && customText && (
      (targetSide === "front" && (placement === "front-center" || placement === "right-logo" || placement === "chest-centre")) ||
      (targetSide === "back" && (placement === "back" || placement === "back-center")) ||
      (targetSide === "left" && (placement === "sleeve-left" || placement === "sleeves")) ||
      (targetSide === "right" && (placement === "sleeve-right" || placement === "sleeves"))
    );

    if (isTextOnThisSide) {
      const cfg = placementConfigs[placement] || placementConfigs["front-center"];
      const textCenterX = (canvasWidth * cfg.left) + ((textOffsetX || 0) * (canvasWidth / 500));
      const textCenterY = (canvasHeight * cfg.top) + (canvasHeight * cfg.height / 2) + ((textOffsetY || 0) * (canvasHeight / 500));

      ctx.save();
      ctx.translate(textCenterX, textCenterY);
      if (textRotation) ctx.rotate((textRotation * Math.PI) / 180);
      ctx.scale(textScale || 1, textScale || 1);

      const fontSizePx = textSize === "lg" ? 44 : textSize === "sm" ? 24 : 32;
      const fontWeights = isTextBold ? "bold" : "normal";
      const fontStyles = isTextItalic ? "italic" : "normal";
      const fontFamilies = textFont === "serif" ? "Cinzel, serif" : textFont === "streetwear" ? "Impact, sans-serif" : "Montserrat, sans-serif";

      ctx.font = `${fontStyles} ${fontWeights} ${fontSizePx * 1.6}px ${fontFamilies}`;
      ctx.fillStyle = textColor || "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(customText, 0, 0);
      ctx.restore();
    }

    return canvas.toDataURL("image/jpeg", 0.88);
  };

  // Render an uploaded complete T-shirt design image directly without a plain T-shirt background
  const renderDirectCompleteImageMockup = async (dataUrl) => {
    if (!dataUrl) return null;
    const canvasWidth = 1024;
    const canvasHeight = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return dataUrl;

    ctx.fillStyle = "#090909";
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    const img = await loadImageAsync(dataUrl);
    if (!img) return dataUrl;
    const natW = img.naturalWidth || img.width || 1024;
    const natH = img.naturalHeight || img.height || 1024;
    const scale = Math.min(canvasWidth / natW, canvasHeight / natH);
    const drawW = natW * scale;
    const drawH = natH * scale;
    ctx.drawImage(img, (canvasWidth - drawW) / 2, (canvasHeight - drawH) / 2, drawW, drawH);
    return canvas.toDataURL("image/jpeg", 0.9);
  };

  // Mockup Download as image
  const handleDownloadMockup = async () => {
    if (isDownloadingMockup) return;
    setIsDownloadingMockup(true);

    try {
      const dataUrl = isCompleteTeeView
        ? await renderDirectCompleteImageMockup(activeCompleteItem.dataUrl)
        : await renderAngleMockup(viewSide);
      if (dataUrl) {
        const downloadName = isCompleteTeeView
          ? `ENYTM-Complete-Design-${activeCompleteImageIdx + 1}.jpg`
          : `ENYTM-Mockup-${currentColorObj.name.replace(/\s+/g, "-")}-${viewSide}.jpg`;
        const a = document.createElement("a");
        a.download = downloadName;
        a.href = dataUrl;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch (err) {
      console.error("Mockup download error:", err);
    } finally {
      setIsDownloadingMockup(false);
    }
  };

  // Save design to backend API along with all 4 angle mockup photos
  const saveDesignToBackend = async (mockupImages = null, customerInfo = null) => {
    setIsSavingDesign(true);
    try {
      const data = await api("/custom-designs", {
        method: "POST",
        body: JSON.stringify({
          color: currentColorObj.name,
          fabric: fabricName,
          sizes: [sizeTee1],
          quantity: numTees,
          placement,
          customText: customText || null,
          uploadedDesign: uploadedDesign ? { name: uploadedDesign.name, size: uploadedDesign.size } : null,
          mockupImages: mockupImages || null,
          customer: customerInfo || null,
          pricing: {
            baseTeePrice,
            frontPrintFee,
            logoPrintFee,
            backPrintFee,
            leftSleeveFee,
            rightSleeveFee,
            customizationFee,
            orderTotal,
          },
        }),
      });
      setIsSavingDesign(false);
      return data || { customId: `ENYTM-CUSTOM-${Date.now().toString(36).toUpperCase()}` };
    } catch (e) {
      console.error("[saveDesignToBackend]", e);
      setIsSavingDesign(false);
      return { customId: `ENYTM-CUSTOM-${Date.now().toString(36).toUpperCase()}` };
    }
  };

  // Add to Cart handler
  const handleAddToCart = async () => {
    const saveRes = await saveDesignToBackend();
    const customId = saveRes.customId || `ENYTM-CUSTOM-${Date.now().toString(36).toUpperCase()}`;
    const sizesDesc = sizeTee1;
    const customItem = {
      id: `custom-${customId}`,
      customId,
      title: `Custom Oversized Tee (${currentColorObj.name})`,
      name: `Custom Oversized Tee (${currentColorObj.name})`,
      price: Math.round(orderTotal / numTees),
      originalPrice: 1299,
      discount: "40% OFF",
      badge: "CUSTOM",
      images: [PLAIN_TEE_FRONT],
      image: PLAIN_TEE_FRONT,
      category: "Custom",
      color: currentColorObj.name,
      customColor: currentColorObj.name,
      customSizes: sizesDesc,
      customPlacement: placement,
      customFabric: `${fabricName} (Base: ₹${baseTeePrice})`,
      customText: customText || null,
      customDesign: uploadedDesign ? uploadedDesign.name : (customText ? "Custom Typography" : "Blank Oversized T-Shirt"),
      customOpacity: artworkOpacity,
      isCustom: true,
    };

    addToCart(customItem, sizeTee1, {
      image: PLAIN_TEE_FRONT,
      startElement: document.querySelector(".customize-canvas-area, .customize-studio, .mobile-sticky-whatsapp-btn")
    });
    setAddedToast(true);
    setTimeout(() => setAddedToast(false), 2400);
    setShowConfirmModal(false);
  };

  // WhatsApp Order Link generator (Sends detailed specifications + all 4 angle mockup links to WhatsApp)
  const handleWhatsAppOrder = async () => {
    const cleanName = String(customerName || "").trim();
    const cleanEmail = String(customerEmail || "").trim();
    const cleanPhone = String(customerPhone || "").replace(/\D/g, "").slice(-10);

    if (cleanName.length < 2) {
      setConfirmError("Please enter your full name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setConfirmError("Please enter a valid email address.");
      return;
    }
    if (cleanPhone.length !== 10) {
      setConfirmError("Please enter a valid 10-digit contact number.");
      return;
    }

    setConfirmError("");
    setIsSavingDesign(true);
    setReadyWhatsAppUrl("");
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    try {
      const usingDirectCompleteImages = hasCompleteDesign && completeImageItems.length > 0 && !hasFrontPrint && !hasBackPrint && !hasLeftSleeve && !hasRightSleeve && !hasLogoPrint;

      // 1. Generate HD 1024x1024 mockups (for Complete Tee, export the uploaded tee designs directly without plain tee)
      const [frontMockup, backMockup, leftMockup, rightMockup] = usingDirectCompleteImages
        ? await Promise.all([
          renderDirectCompleteImageMockup(completeImageItems[0]?.dataUrl),
          renderDirectCompleteImageMockup(completeImageItems[1]?.dataUrl),
          renderDirectCompleteImageMockup(completeImageItems[2]?.dataUrl),
          renderDirectCompleteImageMockup(completeImageItems[3]?.dataUrl),
        ])
        : await Promise.all([
          renderAngleMockup("front"),
          renderAngleMockup("back"),
          renderAngleMockup("left"),
          renderAngleMockup("right"),
        ]);

      // 2. Automatically download all 4 angle mockup images on non-iOS devices
      // (iOS Safari blocks multi-file data-URL downloads and loses the user gesture for WhatsApp redirect)
      if (!isIOS) {
        const autoDownloadMockup = (dataUrl, sideLabel) => {
          if (!dataUrl) return;
          try {
            const link = document.createElement("a");
            link.download = `ENYTM-${sideLabel}-${currentColorObj.name.replace(/\s+/g, "-")}.jpg`;
            link.href = dataUrl;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          } catch {
            // Non-blocking download failure should not prevent opening WhatsApp
          }
        };

        autoDownloadMockup(frontMockup, "Front-View");
        autoDownloadMockup(backMockup, "Back-View");
        autoDownloadMockup(leftMockup, "Left-Sleeve");
        autoDownloadMockup(rightMockup, "Right-Sleeve");
      }

      // 3. Upload all 4 mockups to backend server to generate permanent public URLs
      const customerPayload = { name: cleanName, email: cleanEmail, phone: cleanPhone };
      const saveRes = await saveDesignToBackend({
        front: frontMockup,
        back: backMockup,
        left: leftMockup,
        right: rightMockup,
      }, customerPayload);

      const customId = saveRes.customId || `ENYTM-CUSTOM-${Date.now().toString(36).toUpperCase()}`;
      const mockupUrls = saveRes.mockupUrls || {};
      const origin = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "") || window.location.origin;
      const toAbsoluteUrl = (u) => (!u ? null : /^https?:\/\//i.test(u) ? u : `${origin}${u}`);

      const frontUrl = toAbsoluteUrl(mockupUrls.front);
      const backUrl = toAbsoluteUrl(mockupUrls.back);
      const leftUrl = toAbsoluteUrl(mockupUrls.left);
      const rightUrl = toAbsoluteUrl(mockupUrls.right);

      const sizesText = sizeTee1;

      // Build list of active placements
      const activePlacementsList = Object.entries(placementDesigns)
        .filter(([_, d]) => d.enabled && (d.artwork || d.name))
        .map(([k, d]) => {
          if (k === "complete-design") {
            const names = completeDesignImages.length
              ? completeDesignImages.map((f) => f.name).join(", ")
              : d.name || "Complete T-Shirt Design";
            return `• Complete T-Shirt Design (${completeDesignImages.length || 1} file${completeDesignImages.length > 1 ? "s" : ""}): ${names}`;
          }
          const title = k === "front-center" ? "Front (Center)" : k === "back-center" ? "Back Center" : k === "sleeve-left" ? "Left Sleeve" : k === "sleeve-right" ? "Right Sleeve" : k === "sleeves" ? "Sleeves" : "Right Logo";
          return `• ${title}: ${d.name || "Custom Design"}`;
        });

      // 4. Construct WhatsApp Message matching user specification
      const previewLinksText = usingDirectCompleteImages
        ? [
          frontUrl ? `• Complete Design 1: ${frontUrl}` : "",
          backUrl ? `• Complete Design 2: ${backUrl}` : "",
          leftUrl ? `• Complete Design 3: ${leftUrl}` : "",
          rightUrl ? `• Complete Design 4: ${rightUrl}` : ""
        ].filter(Boolean).join("\n")
        : [
          frontUrl ? `• Front View: ${frontUrl}` : "",
          backUrl ? `• Back View: ${backUrl}` : "",
          leftUrl ? `• Left Sleeve: ${leftUrl}` : "",
          rightUrl ? `• Right Sleeve: ${rightUrl}` : ""
        ].filter(Boolean).join("\n");

      const customizationDetailsText = hasAnyCustomization
        ? (activePlacementsList.length > 0 ? activePlacementsList.join("\n") : `• Custom Print Design`) + (customText ? `\n• Custom Text: "${customText}"` : "")
        : "I'd prefer to keep it simple and classy – just a plain T-shirt with no artwork or prints.";

      const text = `Hey ENYTM! 👋

I'd love to get a T-shirt customized by you! ❤️

Here are my preferences:

*👤 Customer Details*
- Name: ${cleanName}
- Email: ${cleanEmail}
- Contact No: ${cleanPhone}

*👕 T-shirt Details*
- Product: Boxy Fit Oversized T-Shirt
- Colour: ${currentColorObj.name}
- Size: ${sizesText}
- Quantity: ${numTees}

*🎨 Customization*
${customizationDetailsText}

*✨ T-shirt Preview*
${previewLinksText ? `${previewLinksText}\n` : ""}Could you please share how my T-shirt will look from the front, back, left and right sides? I'd love to have a look before confirming.

*💰 Price Details*
- Base T-shirt: ₹${baseTeePrice * numTees} (${numTees} × ₹${baseTeePrice})
- Customization Fee: ₹${customizationFee} (${numTees === 1 ? "₹79" : numTees === 2 ? "₹79 + ₹40" : `₹79 + ${numTees - 1} × ₹40`})${hasFrontPrint ? `\n- Front (Center) Print: ₹${frontPrintFee * numTees} (${numTees} × ₹79)` : ""}${hasLogoPrint ? `\n- Right Logo Print: ${isLogoFree ? "FREE (with Front/Back)" : `₹${logoPrintFee * numTees} (${numTees} × ₹49)`}` : ""}${hasBackPrint ? `\n- Back Center Print: ₹${backPrintFee * numTees} (${numTees} × ₹99)` : ""}${hasLeftSleeve ? `\n- Left Sleeve Print: ₹${leftSleeveFee * numTees} (${numTees} × ₹39)` : ""}${hasRightSleeve ? `\n- Right Sleeve Print: ₹${rightSleeveFee * numTees} (${numTees} × ₹39)` : ""}${hasCompleteDesign ? `\n- Complete T-Shirt Design: Full layout uploaded (final print quote confirmed on WhatsApp)` : ""}
- Shipping: FREE
- *Estimated Total: ₹${orderTotal}*
- _Important: Final prices will be confirmed after reviewing the designs._

*💳 Payment*
Could you please share the payment link or UPI details whenever convenient?

*🆔 Customization ID:* ${customId}

Thank you! Looking forward to seeing my customized T-shirt. 😊

Can't wait to wear my ENYTM!

*MORE THAN A MOMENT.*`;

      const waUrl = `https://wa.me/919405815466?text=${encodeURIComponent(text)}`;
      setReadyWhatsAppUrl(waUrl);

      if (isIOS) {
        // iOS Safari blocks window.open(..., "_blank") after async work; top-level navigation triggers Universal Links reliably
        window.location.assign(waUrl);
      } else {
        const popup = window.open(waUrl, "_blank", "noopener,noreferrer");
        if (!popup || popup.closed || typeof popup.closed === "undefined") {
          window.location.assign(waUrl);
        } else {
          setShowConfirmModal(false);
        }
      }
    } catch (err) {
      console.error("WhatsApp Order error:", err);
      alert("Error generating mockups: " + err.message);
    } finally {
      setIsSavingDesign(false);
    }
  };

  // View angle cycler
  const cycleView = (dir) => {
    setIs360Playing(false);
    if (isCompleteTeeView && completeImageItems.length > 0) {
      const len = completeImageItems.length;
      setActiveCompleteImageIdx((idx) => (dir === "next" ? (idx + 1) % len : (idx - 1 + len) % len));
      return;
    }
    const views = ["front", "left", "back", "right"];
    const idx = views.indexOf(viewSide);
    const nextView = dir === "next" ? views[(idx + 1) % views.length] : views[(idx - 1 + views.length) % views.length];
    setViewSide(nextView);
    if (nextView === "left") {
      setActivePlacement("sleeve-left");
      setPlacement("sleeve-left");
    } else if (nextView === "right") {
      setActivePlacement("sleeve-right");
      setPlacement("sleeve-right");
    } else if (nextView === "back") {
      setActivePlacement("back-center");
      setPlacement("back-center");
    } else if (nextView === "front") {
      setActivePlacement("front-center");
      setPlacement("front-center");
    }
  };

  return (
    <main className="customize-studio-page">
      {/* TOP PROMOTIONAL ANNOUNCEMENT BAR */}
      <div className="customize-top-ticker">
        <div className="ticker-item">
          <Truck size={14} /> <span>Free Shipping Across India</span>
        </div>
        <div className="ticker-item">
          <Tag size={14} /> <span>Buy 2, Get 10% Off</span>
        </div>
        <div className="ticker-item">
          <Sparkles size={14} /> <span>Premium Quality Fabric</span>
        </div>
        <div className="ticker-item">
          <ShieldCheck size={14} /> <span>Secure Payments</span>
        </div>
      </div>

      <div className="customize-container">
        {/* DRAFT NOTIFICATION TOAST */}
        {draftToast && (
          <div className="draft-alert-toast">
            <Check size={14} />
            <span>Customization draft restored</span>
          </div>
        )}

        <div className="customize-main-content">
          {/* ======================================================== */}
          {/* LEFT COLUMN: INTERACTIVE T-SHIRT PREVIEW & CONTROLS (48%) */}
          {/* ======================================================== */}
          <div className="customize-left-section">
            <header className="customize-studio-header">
              <p className="customize-eyebrow">— CUSTOMIZATION STUDIO —</p>
              <h1 className="customize-main-title">
                Customize <span className="champagne-italic">Your Tee.</span>
              </h1>
              <p className="customize-subtitle">
                Bring your ideas to life on our premium T-shirts.
              </p>
              <div className="studio-intro-benefits">
                <span className="benefit-pill"><Cloud size={13} /> Premium Fabric</span>
                <span className="benefit-pill"><Layers size={13} /> High-Quality Printing</span>
                <span className="benefit-pill"><Zap size={13} /> Easy Customization</span>
                <span className="benefit-pill"><Sparkles size={13} /> Personalized Designs</span>
              </div>
            </header>

            <div className="customize-stage-wrapper">
              {/* VERTICAL THUMBNAIL GALLERY */}
              <div className="customize-vertical-thumbs">
                {isCompleteTeeView ? (
                  completeImageItems.map((imgItem, idx) => (
                    <button
                      key={imgItem.id}
                      type="button"
                      className={`vert-thumb-btn ${activeCompleteImageIdx === idx ? "is-active" : ""}`}
                      onClick={() => setActiveCompleteImageIdx(idx)}
                      title={imgItem.name || `Design ${idx + 1}`}
                    >
                      <img src={imgItem.dataUrl} alt={imgItem.name || `Design ${idx + 1}`} style={{ filter: "none" }} />
                    </button>
                  ))
                ) : (
                  galleryThumbs.map((thumb) => (
                    <button
                      key={thumb.id}
                      type="button"
                      className={`vert-thumb-btn ${selectedThumb === thumb.id ? "is-active" : ""}`}
                      onClick={() => {
                        setSelectedThumb(thumb.id);
                        if (thumb.is360) {
                          setIs360Playing((p) => !p);
                        } else {
                          setIs360Playing(false);
                          if (thumb.view) {
                            setViewSide(thumb.view);
                            if (thumb.view === "left") {
                              setActivePlacement("sleeve-left");
                              setPlacement("sleeve-left");
                            } else if (thumb.view === "right") {
                              setActivePlacement("sleeve-right");
                              setPlacement("sleeve-right");
                            } else if (thumb.view === "back") {
                              setActivePlacement("back-center");
                              setPlacement("back-center");
                            } else if (thumb.view === "front") {
                              setActivePlacement("front-center");
                              setPlacement("front-center");
                            }
                          }
                        }
                      }}
                      title={thumb.title}
                    >
                      {thumb.is360 ? (
                        <div className="thumb-360-inner">
                          <Play size={15} />
                          <span>360°</span>
                        </div>
                      ) : (
                        <img src={thumb.img} alt={thumb.title} style={{ filter: "none" }} />
                      )}
                    </button>
                  ))
                )}
              </div>

              {/* CENTRAL TEE STAGE: REAL-TIME INTERACTIVE CUSTOMIZATION CANVAS */}
              <div className="customize-center-stage">
                <div className="customize-canvas-box">
                  {/* CANVAS TOP TOOLBAR: ZOOM, UNDO, REDO, DOWNLOAD, FABRIC BLEND */}
                  <div className="canvas-top-bar">
                    <div className="canvas-tool-group">
                      <button
                        type="button"
                        className="canvas-icon-btn"
                        onClick={handleResetDesign}
                        title="Reset Design"
                      >
                        <RotateCcw size={15} />
                      </button>
                    </div>

                    <div className="canvas-tool-group">

                      <button
                        type="button"
                        className="canvas-icon-btn"
                        onClick={handleDownloadMockup}
                        disabled={isDownloadingMockup}
                        title={isDownloadingMockup ? "Generating Mockup..." : "Download Mockup PNG"}
                      >
                        <Download size={15} />
                      </button>
                      <button
                        type="button"
                        className="canvas-icon-btn"
                        onClick={() => setIsZoomed(true)}
                        title="Full Screen Preview"
                      >
                        <Maximize2 size={15} />
                      </button>
                    </div>
                  </div>

                  {/* ANGLE CYCLE ARROWS */}
                  <button
                    type="button"
                    className="canvas-arrow-btn canvas-arrow-prev"
                    onClick={() => cycleView("prev")}
                    title="Previous Angle"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    className="canvas-arrow-btn canvas-arrow-next"
                    onClick={() => cycleView("next")}
                    title="Next Angle"
                  >
                    <ChevronRight size={18} />
                  </button>

                  {/* TEE VIEWPORT CANVAS */}
                  <div
                    className="tee-stage-viewport"
                    ref={canvasRef}
                    onClick={() => setSelectedElement(null)}
                  >
                    {isCompleteTeeView ? (
                      <img
                        src={activeCompleteItem.dataUrl}
                        alt={activeCompleteItem.name || "Complete T-Shirt Design"}
                        className="tee-desktop-img complete-tee-stage-img"
                        style={{ filter: "none" }}
                      />
                    ) : (
                      <>
                        <img
                          src={activeStageTeeSrc || getStageTeeImage(viewSide)}
                          alt="ENYTM Plain Oversized Tee"
                          className="tee-desktop-img"
                          style={{ filter: "none" }}
                        />


                        {/* MAGNETIC CENTER SNAP LINE */}
                        {isSnappedToCenter && (
                          <div className="canvas-snap-center-line">
                            <span className="snap-label">CENTERED</span>
                          </div>
                        )}

                        {/* DYNAMIC MULTI-PLACEMENT INTERACTIVE ARTWORK OVERLAYS */}
                        {Object.entries(placementDesigns).map(([placeKey, designItem]) => {
                          if (!designItem || !designItem.enabled || !designItem.artwork) return null;
                          if (placeKey === "complete-design") return null;

                          // Check view side compatibility: strictly isolate placements to their respective views
                          if (viewSide === "front" && placeKey !== "front-center" && placeKey !== "right-logo" && placeKey !== "chest-centre") return null;
                          if (viewSide === "back" && placeKey !== "back-center" && placeKey !== "back") return null;
                          if (viewSide === "left" && placeKey !== "sleeve-left" && placeKey !== "sleeves") return null;
                          if (viewSide === "right" && placeKey !== "sleeve-right" && placeKey !== "sleeves") return null;

                          const isSelected = selectedElement === placeKey;

                          return (
                            <div
                              key={placeKey}
                              className={`tee-interactive-overlay tee-print-overlay placement-${placeKey} size-${printSize.toLowerCase()} view-${viewSide} ${isSelected ? "is-selected" : ""} ${isFabricBlend && selectedColor !== "black" ? "fabric-multiply-mode" : ""}`}
                              style={{
                                opacity: designItem.opacity ?? 1,
                                transform: `translate(calc(-50% + ${designItem.offsetX}px), ${designItem.offsetY}px) rotate(${designItem.rotation}deg) scale(${designItem.scale})`,
                              }}
                              onPointerDown={(e) => startTransform(e, placeKey, "move")}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedElement(placeKey);
                                setActivePlacement(placeKey);
                                setPlacement(placeKey);
                              }}
                            >
                              <img
                                src={designItem.artwork}
                                alt={`${placeKey} Print`}
                                className={`print-graphic-img ${designItem.flipped ? "flipped-x" : ""}`}
                                draggable={false}
                              />

                              {/* INTERACTIVE BOUNDING BOX FOR THIS SPECIFIC PLACEMENT */}
                              {isSelected && (
                                <div
                                  className="canvas-bounding-box"
                                  onPointerDown={(e) => startTransform(e, placeKey, "move")}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {/* ROTATION HANDLE */}
                                  <div className="canvas-rot-stalk" />
                                  <div
                                    className="canvas-handle canvas-handle-rot"
                                    onPointerDown={(e) => startTransform(e, placeKey, "rotate")}
                                    title="Drag to Rotate"
                                  >
                                    <RotateCw size={11} />
                                  </div>

                                  {/* CORNER RESIZE HANDLES */}
                                  <div
                                    className="canvas-handle canvas-handle-nw"
                                    onPointerDown={(e) => startTransform(e, placeKey, "resize-nw")}
                                    title="Drag to Resize"
                                  />
                                  <div
                                    className="canvas-handle canvas-handle-ne"
                                    onPointerDown={(e) => startTransform(e, placeKey, "resize-ne")}
                                    title="Drag to Resize"
                                  />
                                  <div
                                    className="canvas-handle canvas-handle-se"
                                    onPointerDown={(e) => startTransform(e, placeKey, "resize-se")}
                                    title="Drag to Resize"
                                  />
                                  <div
                                    className="canvas-handle canvas-handle-sw"
                                    onPointerDown={(e) => startTransform(e, placeKey, "resize-sw")}
                                    title="Drag to Resize"
                                  />

                                </div>
                              )}
                            </div>
                          );
                        })}

                        {/* DYNAMIC INTERACTIVE CUSTOM TEXT OVERLAY */}
                        {isTextVisible && customText && (
                          (viewSide === "front" && (placement === "front-center" || placement === "right-logo" || placement === "chest-centre")) ||
                          (viewSide === "back" && (placement === "back" || placement === "back-center")) ||
                          (viewSide === "left" && (placement === "sleeve-left" || placement === "sleeves")) ||
                          (viewSide === "right" && (placement === "sleeve-right" || placement === "sleeves"))
                        ) && (
                            <div
                              className={`tee-interactive-overlay tee-text-overlay placement-${placement} view-${viewSide} ${selectedElement === "text" ? "is-selected" : ""}`}
                              style={{
                                transform: `translate(calc(-50% + ${textOffsetX}px), ${textOffsetY}px) rotate(${textRotation}deg) scale(${textScale})`,
                              }}
                              onPointerDown={(e) => startTransform(e, "text", "move")}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedElement("text");
                              }}
                            >
                              <div
                                className={`tee-custom-text-rendered font-${textFont} text-sz-${textSize} text-align-${textAlignment} ${isTextBold ? "is-bold" : ""} ${isTextItalic ? "is-italic" : ""}`}
                                style={{ color: textColor }}
                              >
                                {customText}
                              </div>

                              {/* INTERACTIVE BOUNDING BOX FOR TEXT */}
                              {selectedElement === "text" && (
                                <div className="canvas-bounding-box" onPointerDown={(e) => startTransform(e, "text", "move")} onClick={(e) => e.stopPropagation()}>
                                  <div
                                    className="canvas-handle canvas-handle-se"
                                    onPointerDown={(e) => startTransform(e, "text", "resize-se")}
                                  />
                                </div>
                              )}
                            </div>
                          )}

                        {/* VIEW FLIP NOTIFICATION PILLS */}
                        {!isCompleteTeeView && (placement === "back" || placement === "back-center") && viewSide === "front" && (
                          <button
                            type="button"
                            className="view-side-hint-pill"
                            onClick={() => setViewSide("back")}
                          >
                            Back Print Chosen · Click to View Back →
                          </button>
                        )}
                        {!isCompleteTeeView && placement !== "back" && placement !== "back-center" && viewSide === "back" && (
                          <button
                            type="button"
                            className="view-side-hint-pill"
                            onClick={() => setViewSide("front")}
                          >
                            Front Print Chosen · Click to View Front →
                          </button>
                        )}
                      </>
                    )}

                  </div>


                </div>

                {/* VIEW SIDE PILL (OR UPLOADED COMPLETE DESIGN SWITCHER) */}
                {isCompleteTeeView ? (
                  <div className="view-selector-pills">
                    {completeImageItems.map((imgItem, idx) => (
                      <button
                        key={imgItem.id}
                        type="button"
                        className={`view-pill-btn ${activeCompleteImageIdx === idx ? "is-active" : ""}`}
                        onClick={() => setActiveCompleteImageIdx(idx)}
                      >
                        Design {idx + 1}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="view-selector-pills">
                    {["front", "back", "left", "right"].map((side) => (
                      <button
                        key={side}
                        type="button"
                        className={`view-pill-btn ${viewSide === side ? "is-active" : ""}`}
                        onClick={() => {
                          setViewSide(side);
                          setIs360Playing(false);
                        }}
                      >
                        {side.charAt(0).toUpperCase() + side.slice(1)}
                      </button>
                    ))}
                  </div>
                )}

              </div>
            </div>
          </div>

          {/* ======================================================== */}
          {/* RIGHT COLUMN: CONFIGURATOR STUDIO & ORDER CONTROLS (52%)  */}
          {/* ======================================================== */}
          <div className="customize-right-section">
            <div className="configurator-box">
              {/* STUDIO HEADER */}
              <div className="configurator-head">
                <div className="configurator-titles">
                  <span className="custom-eyebrow">CUSTOM T-SHIRT</span>
                  <h2 className="custom-h2">Custom Oversized Tee</h2>
                  <p className="custom-desc">
                    Design your own premium oversized T-shirt with your artwork, text or logo.
                  </p>
                </div>
              </div>

              {/* ROW 1: T-SHIRT COLOR */}
              <div className="config-field-group color-field-group">
                <label className="config-label">
                  <Palette size={13} /> T-Shirt Color: <span className="highlight-val">{currentColorObj.name}</span>
                </label>
                <div className="color-swatches-inline">
                  {colors.map((c) => {
                    const isSel = selectedColor === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className={`color-dot-btn ${isSel ? "is-selected" : ""}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedColor(c.id);
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedColor(c.id);
                        }}
                        title={c.name}
                      >
                        <span
                          className="color-circle"
                          style={{
                            backgroundColor: c.hex,
                            border: ["offwhite", "sand-beige", "beige"].includes(c.id) ? "1px solid rgba(255,255,255,0.4)" : "1px solid rgba(255,255,255,0.1)",
                          }}
                        >
                          {isSel && <Check size={11} className={["offwhite", "sand-beige", "beige"].includes(c.id) ? "dark-check" : "light-check"} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ROW 2: SIZE SELECTION & QUANTITY (BALANCED ROW) */}
              <div className="config-size-qty-row">
                <div className="config-field-group size-field-group">
                  <div className="label-with-action">
                    <label className="config-label">Select Size</label>
                    <button
                      type="button"
                      className="size-guide-modal-btn"
                      onClick={() => setShowSizeGuide(true)}
                    >
                      <Ruler size={12} /> <span>Size Guide</span>
                    </button>
                  </div>
                  <div className="size-pills-row">
                    {["S", "M", "L", "XL", "XXL"].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        className={`size-pill-btn ${sizeTee1 === sz ? "is-selected" : ""}`}
                        onClick={() => setSizeTee1(sz)}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="config-field-group qty-col">
                  <label className="config-label">Quantity</label>
                  <div className="stepper-box">
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      aria-label="Decrease quantity"
                    >
                      <Minus size={13} />
                    </button>
                    <span className="stepper-val">{quantity}</span>
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() => setQuantity((q) => q + 1)}
                      aria-label="Increase quantity"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              </div>

              {/* SIZE RECOMMENDATION & FIT DISCLAIMER */}
              <div className="studio-model-ref-disclaimer">
                <p className="studio-model-info">
                  <strong>Size Recommendation:</strong> For individuals around 5'8" tall, we recommend size L in Off-White and size XL in all other colours for the ideal boxy fit.
                </p>
                <p className="studio-disclaimer-info">
                  <strong>Disclaimer:</strong> Actual product colour may vary slightly due to lighting and screen settings. Fit may vary depending on body type and personal preference.
                </p>
              </div>

              {/* DESIGN UPLOAD PANEL (SIDE BY SIDE WITH OR) */}
              <div className="config-design-row upload-split-row">
                {/* LEFT: INDIVIDUAL PLACEMENT ARTWORK DROPZONE */}
                <div className="add-design-card">
                  <div className="label-with-active-tag">
                    <label className="config-label">
                      {activePlacement === "complete-design"
                        ? "Artwork for Placement"
                        : `Design for ${activePlacement === "front-center" ? "Front (Center)" : activePlacement === "back-center" ? "Back Center" : activePlacement === "sleeve-left" ? "Left Sleeve" : activePlacement === "sleeve-right" ? "Right Sleeve" : activePlacement === "sleeves" ? "Sleeves" : "Right Logo"}`}
                    </label>
                  </div>
                  {activePlacement === "complete-design" || !uploadedDesign ? (
                    <div
                      className={`upload-dropzone-v2 ${isDragging ? "is-dragging" : ""}`}
                      onClick={() => {
                        if (activePlacement === "complete-design") {
                          setActivePlacement("front-center");
                          setPlacement("front-center");
                        }
                        if (fileInputRef.current) fileInputRef.current.click();
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragging(false);
                        if (e.dataTransfer.files && e.dataTransfer.files.length) {
                          const nextTarget = activePlacement === "complete-design" ? "front-center" : activePlacement;
                          if (activePlacement === "complete-design") {
                            setActivePlacement("front-center");
                            setPlacement("front-center");
                          }
                          handleFileUpload(e.dataTransfer.files, nextTarget);
                        }
                      }}
                    >
                      <UploadCloud size={24} className="upload-icon" />
                      <p className="upload-prompt-text">
                        Drag & drop your artwork here or click to browse
                      </p>
                      <div className="format-pills-row">
                        <span className="format-pill">PNG</span>
                        <span className="format-pill">JPG</span>
                        <span className="format-pill">SVG</span>
                        <span className="format-pill">PDF</span>
                        <span className="format-pill">300 DPI Rec.</span>
                      </div>
                    </div>
                  ) : (
                    <div className="uploaded-file-banner">
                      {uploadedDesign.isImage && (
                        <img
                          src={uploadedDesign.dataUrl}
                          alt="Design Preview"
                          className="uploaded-thumb"
                        />
                      )}
                      <div className="uploaded-meta">
                        <p className="file-name-text">{uploadedDesign.name}</p>
                        <span className="file-size-text">{uploadedDesign.size}</span>
                      </div>
                      <button
                        type="button"
                        className="file-remove-btn"
                        onClick={() => setUploadedDesign(null)}
                        title="Remove artwork"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>

                {/* CENTER OR DIVIDER */}
                <div className="upload-or-col" aria-hidden="true">
                  <span>OR</span>
                </div>

                {/* RIGHT: COMPLETE TEE MULTI-IMAGE UPLOAD DROPZONE */}
                <div className="add-design-card">
                  <div className="label-with-active-tag">
                    <label className="config-label">
                      Complete Tee Design (Multiple Images)
                    </label>
                    {completeDesignImages.length > 0 && activePlacement !== "complete-design" && (
                      <button
                        type="button"
                        className="current-target-tag current-target-switch"
                        onClick={() => {
                          setActivePlacement("complete-design");
                          setPlacement("complete-design");
                          setViewSide("front");
                        }}
                      >
                        Preview ({completeDesignImages.length})
                      </button>
                    )}
                  </div>
                  {completeDesignImages.length === 0 ? (
                    <div
                      className={`upload-dropzone-v2 upload-dropzone-complete ${isCompleteDragging ? "is-dragging" : ""}`}
                      onClick={() => completeFileInputRef.current && completeFileInputRef.current.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsCompleteDragging(true);
                      }}
                      onDragLeave={() => setIsCompleteDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsCompleteDragging(false);
                        if (e.dataTransfer.files && e.dataTransfer.files.length) {
                          handleFileUpload(e.dataTransfer.files, "complete-design");
                        }
                      }}
                    >
                      <UploadCloud size={24} className="upload-icon" />
                      <p className="upload-prompt-text">
                        Already designed complete tee? Upload multiple images
                      </p>
                      <div className="format-pills-row">
                        <span className="format-pill">PNG</span>
                        <span className="format-pill">JPG</span>
                        <span className="format-pill">SVG</span>
                        <span className="format-pill">PDF</span>
                        <span className="format-pill">Multiple Files</span>
                      </div>
                    </div>
                  ) : (
                    <div className="complete-multi-upload-panel">
                      <div className="complete-multi-upload-list">
                        {completeDesignImages.map((item) => {
                          const imageIdx = completeImageItems.findIndex((x) => x.id === item.id);
                          const isActivePreview = activePlacement === "complete-design" && item.isImage && imageIdx === activeCompleteImageIdx;
                          return (
                            <div
                              key={item.id}
                              className={`uploaded-file-banner complete-file-row ${isActivePreview ? "is-active-preview" : ""}`}
                              onClick={() => {
                                setActivePlacement("complete-design");
                                setPlacement("complete-design");
                                setViewSide("front");
                                if (item.isImage && imageIdx >= 0) setActiveCompleteImageIdx(imageIdx);
                              }}
                              style={{ cursor: item.isImage ? "pointer" : "default" }}
                            >
                              {item.isImage && item.dataUrl && (
                                <img
                                  src={item.dataUrl}
                                  alt={item.name}
                                  className="uploaded-thumb"
                                />
                              )}
                              <div className="uploaded-meta">
                                <p className="file-name-text">{item.name}</p>
                                <span className="file-size-text">
                                  {item.size}{isActivePreview ? " · Previewing" : ""}
                                </span>
                              </div>
                              <button
                                type="button"
                                className="file-remove-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeCompleteDesignImage(item.id);
                                }}
                                title="Remove design image"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        className="complete-add-more-btn"
                        onClick={() => completeFileInputRef.current && completeFileInputRef.current.click()}
                      >
                        <Plus size={14} /> Add More Design Images
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* HIDDEN FILE INPUTS */}
              <input
                type="file"
                ref={fileInputRef}
                style={{ display: "none" }}
                accept="image/*,application/pdf"
                multiple={activePlacement === "complete-design"}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length) {
                    handleFileUpload(e.target.files, activePlacement);
                    e.target.value = "";
                  }
                }}
              />
              <input
                type="file"
                ref={completeFileInputRef}
                style={{ display: "none" }}
                accept="image/*,application/pdf"
                multiple
                onChange={(e) => {
                  if (e.target.files && e.target.files.length) {
                    handleFileUpload(e.target.files, "complete-design");
                    e.target.value = "";
                  }
                }}
              />

              {/* ROW 4: SELECT PLACEMENT & PRINT SIZE (ALWAYS VISIBLE) */}
              <div className="config-placement-size-row">
                <div className="placement-selector-block">
                  <div className="label-with-hint">
                    <div className="placement-header-left">
                      <label className="config-label">
                        Print Placement <HelpCircle size={12} className="info-icon" />
                      </label>
                      <span className="single-printing-cost-pill">
                        Customization Fee: {numTees === 1 ? "₹79" : `₹${customizationFee} (${numTees === 2 ? "₹79 + ₹40" : `₹79 + ${numTees - 1} × ₹40`})`}
                      </span>
                    </div>
                    <span className="placement-interactive-hint">Moveable print</span>
                  </div>
                  <div className="placement-icons-row five-options">
                    {[
                      {
                        id: "front-center",
                        label: "Front (Center)",
                        price: 79,
                        side: "front",
                        renderRect: () => <rect x="14" y="14" width="8" height="6" rx="1" fill="#d8be9b" />,
                      },
                      {
                        id: "back-center",
                        label: "Back Center",
                        price: 99,
                        side: "back",
                        renderRect: () => <rect x="13.5" y="12" width="9" height="11" rx="1" fill="#d8be9b" />,
                      },
                      {
                        id: "sleeve-left",
                        label: "Left Sleeve",
                        price: 39,
                        side: "left",
                        renderRect: () => <rect x="4" y="13" width="5" height="5" rx="1" fill="#d8be9b" />,
                      },
                      {
                        id: "sleeve-right",
                        label: "Right Sleeve",
                        price: 39,
                        side: "right",
                        renderRect: () => <rect x="27" y="13" width="5" height="5" rx="1" fill="#d8be9b" />,
                      },
                      {
                        id: "right-logo",
                        label: "Right Logo",
                        price: isLogoFree ? 0 : 49,
                        hint: isLogoFree ? "Free with Front/Back" : "Free with Front or Back",
                        side: "front",
                        renderRect: () => <rect x="20" y="14" width="4" height="4" rx="1" fill="#d8be9b" />,
                      },
                    ].map((p) => {
                      const isEditing = activePlacement === p.id;
                      const hasActiveDesign = placementDesigns[p.id]?.enabled && Boolean(placementDesigns[p.id]?.artwork || placementDesigns[p.id]?.name);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className={`placement-mini-btn ${isEditing ? "is-selected" : ""} ${hasActiveDesign ? "has-design" : ""}`}
                          title={p.hint || undefined}
                          onClick={() => {
                            setActivePlacement(p.id);
                            setPlacement(p.id);
                            setViewSide(p.side);
                            setSelectedElement(placementDesigns[p.id]?.artwork ? p.id : null);
                          }}
                        >
                          <svg
                            viewBox="0 0 36 36"
                            width="24"
                            height="24"
                            fill="none"
                            className="mini-shirt-svg"
                          >
                            <path
                              d="M10 7L14 10C15 10.5 16.5 10.8 18 10.8C19.5 10.8 21 10.5 22 10L26 7L33 12L29 17L26 15V30H10V15L7 17L3 12L10 7Z"
                              stroke="currentColor"
                              strokeWidth="1.4"
                            />
                            {p.renderRect()}
                          </svg>
                          <span className="placement-label-text">{p.label}</span>
                          <span className="placement-price-tag" style={p.price === 0 ? { color: "#86efac" } : undefined}>
                            {p.priceText ? p.priceText : p.price === 0 ? "FREE" : `+₹${p.price}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>


              </div>

              {/* ROW 5: DETAILED ORDER SUMMARY BREAKDOWN */}
              <div className="order-summary-breakdown-card">
                <div className="summary-line-item">
                  <span>Base {currentColorObj.name} Boxy Fit Tee × {numTees}</span>
                  <span>₹{baseTeePrice * numTees}</span>
                </div>
                <div className="summary-line-item">
                  <span>Customization Fee ({numTees} {numTees === 1 ? "Tee" : "Tees"}{numTees > 1 ? `: ${numTees === 2 ? "₹79 + ₹40" : `₹79 + ${numTees - 1} × ₹40`}` : ""})</span>
                  <span>+₹{customizationFee}</span>
                </div>
                {hasFrontPrint && (
                  <div className="summary-line-item">
                    <span>Front (Center) Print ({numTees} × ₹79)</span>
                    <span>+₹{frontPrintFee * numTees}</span>
                  </div>
                )}
                {hasLogoPrint && (
                  <div className="summary-line-item">
                    <span>Right Logo Print ({isLogoFree ? "Free with Front/Back" : `${numTees} × ₹49`})</span>
                    <span style={isLogoFree ? { color: "#86efac", fontWeight: 700 } : undefined}>
                      {isLogoFree ? "FREE" : `+₹${logoPrintFee * numTees}`}
                    </span>
                  </div>
                )}
                {hasBackPrint && (
                  <div className="summary-line-item">
                    <span>Back Center Print ({numTees} × ₹99)</span>
                    <span>+₹{backPrintFee * numTees}</span>
                  </div>
                )}
                {hasLeftSleeve && (
                  <div className="summary-line-item">
                    <span>Left Sleeve Print ({numTees} × ₹39)</span>
                    <span>+₹{leftSleeveFee * numTees}</span>
                  </div>
                )}
                {hasRightSleeve && (
                  <div className="summary-line-item">
                    <span>Right Sleeve Print ({numTees} × ₹39)</span>
                    <span>+₹{rightSleeveFee * numTees}</span>
                  </div>
                )}
                {hasCompleteDesign && (
                  <div className="summary-line-item">
                    <span>Complete T-Shirt Design</span>
                    <span style={{ color: "#d8be9b", fontWeight: 700 }}>Quote on WhatsApp</span>
                  </div>
                )}
                <div className="summary-line-item highlight-delivery">
                  <span>Standard Pan-India Shipping</span>
                  <span className="free-text">FREE</span>
                </div>
                <div className="customize-price-notice">
                  <strong>Important:</strong> Final prices will be confirmed after reviewing the designs.
                </div>
              </div>

              {/* ROW 6: ACTIONS & WHATSAPP EXCLUSIVE ORDERING */}
              <div className="config-actions-row">
                <div className="total-col">
                  <span className="total-label">Total Price</span>
                  <div className="total-amount-box">
                    <span className="currency-symbol">₹</span>
                    <span className="total-num">{orderTotal}</span>
                    <span className="qty-tag">({numTees} Tee{numTees > 1 ? "s" : ""})</span>
                  </div>
                </div>

                <div className="cta-btn-col">
                  <button
                    type="button"
                    className="whatsapp-main-send-btn"
                    onClick={() => { setReadyWhatsAppUrl(""); setShowConfirmModal(true); }}
                  >
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                      <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.592 2.654-.696c1.02.592 1.849.883 2.806.883 3.182 0 5.768-2.587 5.768-5.766.001-3.18-2.585-5.766-5.768-5.766zm9.965 5.765c0 5.514-4.482 9.996-9.965 9.996-1.706 0-3.32-.44-4.737-1.218l-5.294 1.387 1.41-5.155c-.887-1.488-1.379-3.21-1.379-5.01 0-5.514 4.482-9.996 9.965-9.996 5.483 0 9.965 4.482 9.965 9.996z" />
                    </svg>
                    <span>Customize on WhatsApp →</span>
                  </button>

                </div>
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM GUARANTEE & PRODUCTION TIME STRIP */}
        <div className="customize-bottom-features">
          <div className="bottom-feature-item">
            <Clock size={20} className="feature-icon" />
            <div className="feature-text">
              <h4 className="feature-title">Production Time</h4>
              <p className="feature-desc">7–10 Business Days</p>
            </div>
          </div>

          <div className="bottom-feature-item">
            <Truck size={20} className="feature-icon" />
            <div className="feature-text">
              <h4 className="feature-title">Estimated Delivery</h4>
              <p className="feature-desc">~1 Week after dispatch</p>
            </div>
          </div>

          <div className="bottom-feature-item">
            <Layers size={20} className="feature-icon" />
            <div className="feature-text">
              <h4 className="feature-title">Premium Print Quality</h4>
              <p className="feature-desc">Vibrant, durable & wash-resistant</p>
            </div>
          </div>

          <div className="bottom-feature-item">
            <ShieldCheck size={20} className="feature-icon" />
            <div className="feature-text">
              <h4 className="feature-title">Quality Guarantee</h4>
              <p className="feature-desc">100% Inspected Before Dispatch</p>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* MODAL 1: DESIGN CONFIRMATION & ORDER MODAL               */}
        {/* ======================================================== */}
        {showConfirmModal && (
          <div className="studio-modal-overlay" onClick={() => setShowConfirmModal(false)}>
            <div className="studio-modal-box confirmation-modal" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowConfirmModal(false)}
              >
                <X size={18} />
              </button>

              <div className="confirm-modal-header">
                <span className="confirm-eyebrow">FINAL REVIEW</span>
                <h3 className="confirm-modal-title">Confirm Your Customization</h3>
                <p className="confirm-modal-sub">
                  Please verify your design details before placing your customized order.
                </p>
              </div>

              {/* DUAL FRONT & BACK / COMPLETE DESIGN PREVIEW */}
              {hasCompleteDesign && completeImageItems.length > 0 && !hasFrontPrint && !hasBackPrint && !hasLeftSleeve && !hasRightSleeve && !hasLogoPrint ? (
                <div className="confirm-previews-split confirm-complete-grid">
                  {completeImageItems.map((item, idx) => (
                    <div className="confirm-preview-col" key={item.id}>
                      <span className="col-label">Design {idx + 1}</span>
                      <div className="mini-tee-frame">
                        <img
                          src={item.dataUrl}
                          alt={item.name || `Complete Design ${idx + 1}`}
                          style={{ filter: "none" }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="confirm-previews-split">
                  <div className="confirm-preview-col">
                    <span className="col-label">Front View</span>
                    <div className="mini-tee-frame">
                      <img
                        src={thumbImages.front || PLAIN_TEE_FRONT}
                        alt="Front"
                        style={{ filter: "none" }}
                      />
                      {placement !== "back" && placement !== "back-center" && placement !== "complete-design" && uploadedDesign?.dataUrl && (
                        <div className={`mini-overlay placement-${placement}`}>
                          <img
                            src={uploadedDesign.dataUrl}
                            alt="Front Print"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="confirm-preview-col">
                    <span className="col-label">Back View</span>
                    <div className="mini-tee-frame">
                      <img
                        src={thumbImages.back || PLAIN_TEE_BACK}
                        alt="Back"
                        style={{ filter: "none" }}
                      />
                      {(placement === "back" || placement === "back-center") && uploadedDesign?.dataUrl && (
                        <div className="mini-overlay placement-back">
                          <img
                            src={uploadedDesign.dataUrl}
                            alt="Back Print"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* SPECIFICATION SUMMARY LIST */}
              <div className="confirm-specs-list">
                <div className="spec-row">
                  <span>Product:</span>
                  <strong>Boxy Fit Oversized T-Shirt</strong>
                </div>
                <div className="spec-row">
                  <span>Base Price:</span>
                  <strong>₹{baseTeePrice} × {numTees}</strong>
                </div>
                <div className="spec-row">
                  <span>Customization Fee:</span>
                  <strong>₹{customizationFee} ({numTees === 1 ? "₹79" : numTees === 2 ? "₹79 + ₹40" : `₹79 + ${numTees - 1} × ₹40`})</strong>
                </div>
                {hasFrontPrint && (
                  <div className="spec-row">
                    <span>Front (Center) Print:</span>
                    <strong>+₹{frontPrintFee * numTees} ({numTees} × ₹79)</strong>
                  </div>
                )}
                {hasLogoPrint && (
                  <div className="spec-row">
                    <span>Right Logo Print:</span>
                    <strong style={isLogoFree ? { color: "#86efac" } : undefined}>
                      {isLogoFree ? "FREE (with Front/Back)" : `+₹${logoPrintFee * numTees} (${numTees} × ₹49)`}
                    </strong>
                  </div>
                )}
                {hasBackPrint && (
                  <div className="spec-row">
                    <span>Back Center Print:</span>
                    <strong>+₹{backPrintFee * numTees} ({numTees} × ₹99)</strong>
                  </div>
                )}
                {hasLeftSleeve && (
                  <div className="spec-row">
                    <span>Left Sleeve Print:</span>
                    <strong>+₹{leftSleeveFee * numTees} ({numTees} × ₹39)</strong>
                  </div>
                )}
                {hasRightSleeve && (
                  <div className="spec-row">
                    <span>Right Sleeve Print:</span>
                    <strong>+₹{rightSleeveFee * numTees} ({numTees} × ₹39)</strong>
                  </div>
                )}
                {hasCompleteDesign && (
                  <div className="spec-row">
                    <span>Complete T-Shirt Design:</span>
                    <strong style={{ color: "#d8be9b" }}>Uploaded (Quote on WhatsApp)</strong>
                  </div>
                )}
                <div className="spec-row">
                  <span>Garment Color:</span>
                  <strong>{currentColorObj.name}</strong>
                </div>
                <div className="spec-row">
                  <span>Size Selected:</span>
                  <strong>{sizeTee1}</strong>
                </div>
                <div className="spec-row">
                  <span>Print Placement:</span>
                  <strong>{placement.toUpperCase()}</strong>
                </div>
                {customText && (
                  <div className="spec-row">
                    <span>Personalized Text:</span>
                    <strong>"{customText}"</strong>
                  </div>
                )}
                <div className="spec-row total-highlight">
                  <span>Estimated Total:</span>
                  <strong>₹{orderTotal}</strong>
                </div>
                <div className="customize-price-notice in-modal">
                  <strong>Important:</strong> Final prices will be confirmed after reviewing the designs.
                </div>
              </div>

              {/* CUSTOMER CONTACT DETAILS */}
              <div className="confirm-customer-box">
                <div className="confirm-customer-heading">CUSTOMER DETAILS</div>
                <div className="confirm-customer-grid">
                  <label className="confirm-customer-field confirm-customer-full">
                    <span>Full Name *</span>
                    <input
                      type="text"
                      value={customerName}
                      placeholder="Enter your full name"
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        setConfirmError("");
                        if (readyWhatsAppUrl) setReadyWhatsAppUrl("");
                      }}
                    />
                  </label>
                  <label className="confirm-customer-field">
                    <span>Contact No *</span>
                    <input
                      type="tel"
                      value={customerPhone}
                      placeholder="10-digit mobile number"
                      onChange={(e) => {
                        setCustomerPhone(e.target.value);
                        setConfirmError("");
                        if (readyWhatsAppUrl) setReadyWhatsAppUrl("");
                      }}
                    />
                  </label>
                  <label className="confirm-customer-field">
                    <span>Email Address *</span>
                    <input
                      type="email"
                      value={customerEmail}
                      placeholder="you@example.com"
                      onChange={(e) => {
                        setCustomerEmail(e.target.value);
                        setConfirmError("");
                        if (readyWhatsAppUrl) setReadyWhatsAppUrl("");
                      }}
                    />
                  </label>
                </div>
                {confirmError && <p className="confirm-customer-error">{confirmError}</p>}
              </div>

              {/* MANDATORY VERIFICATION CHECKBOX */}
              <label className="mandatory-verify-check">
                <input
                  type="checkbox"
                  checked={hasConfirmedCheckbox}
                  onChange={(e) => setHasConfirmedCheckbox(e.target.checked)}
                />
                <span>
                  I have reviewed my design, spelling, colours, size and print placement, and confirm that the customization details are correct. (Actual printed colours may vary slightly from screen).
                </span>
              </label>

              {/* EXCLUSIVE WHATSAPP CONFIRMATION ACTION */}
              <div className="confirm-actions-group">
                {(() => {
                  const waIcon = (
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                      <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.592 2.654-.696c1.02.592 1.849.883 2.806.883 3.182 0 5.768-2.587 5.768-5.766.001-3.18-2.585-5.766-5.768-5.766zm9.965 5.765c0 5.514-4.482 9.996-9.965 9.996-1.706 0-3.32-.44-4.737-1.218l-5.294 1.387 1.41-5.155c-.887-1.488-1.379-3.21-1.379-5.01 0-5.514 4.482-9.996 9.965-9.996 5.483 0 9.965 4.482 9.965 9.996z" />
                    </svg>
                  );
                  return readyWhatsAppUrl ? (
                    <a
                      href={readyWhatsAppUrl}
                      target="_top"
                      rel="noopener noreferrer"
                      className="confirm-whatsapp-btn full-width"
                      style={{ textDecoration: "none" }}
                      onClick={() => setShowConfirmModal(false)}
                    >
                      {waIcon}
                      <span>Design Ready — Tap to Open WhatsApp →</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="confirm-whatsapp-btn full-width"
                      disabled={!hasConfirmedCheckbox || isSavingDesign}
                      onClick={handleWhatsAppOrder}
                    >
                      {waIcon}
                      <span>{isSavingDesign ? "Saving & Preparing WhatsApp..." : "Send Everything on WhatsApp →"}</span>
                    </button>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* MODAL 2: GARMENT MEASUREMENT SIZE GUIDE MODAL            */}
        {/* ======================================================== */}
        {showSizeGuide && (
          <div className="studio-modal-overlay" onClick={() => setShowSizeGuide(false)}>
            <div className="studio-modal-box size-guide-modal" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowSizeGuide(false)}
              >
                <X size={18} />
              </button>
              <div className="size-guide-head">
                <Ruler size={20} className="champagne-icon" />
                <h3>Boxy Fit Oversized Size Chart</h3>
                <p>All dimensions in inches. Note: All other colours are 1 inch smaller than Off White in chest, shoulder and length.</p>
              </div>

              <div style={{ margin: "12px 0 16px" }}>
                <img
                  src="/enytm-size-guide.jpg?v=2"
                  alt="ENYTM Boxy Fit Oversized Size Chart"
                  style={{ width: "100%", height: "auto", borderRadius: "8px", border: "1px solid #2a2723", display: "block" }}
                />
              </div>

              <div className="size-table-wrapper">
                <table className="measurements-table">
                  <thead>
                    <tr>
                      <th>Size</th>
                      <th>Off White (C / S / L)</th>
                      <th>Other Colours (C / S / L)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td><strong>S</strong></td><td>44 / 21.5 / 27</td><td>43 / 20.5 / 26</td></tr>
                    <tr><td><strong>M</strong></td><td>46 / 22.5 / 27.5</td><td>45 / 21.5 / 26.5</td></tr>
                    <tr className="recommended-row"><td><strong>L (Standard)</strong></td><td>48 / 23.5 / 28</td><td>47 / 22.5 / 27</td></tr>
                    <tr><td><strong>XL</strong></td><td>50 / 24.5 / 28.5</td><td>49 / 23.5 / 27.5</td></tr>
                    <tr><td><strong>XXL</strong></td><td>52 / 25.5 / 29</td><td>51 / 24.5 / 28</td></tr>
                  </tbody>
                </table>
              </div>

              <p className="size-tip-note">
                💡 <em>Tip: Our oversized tees are designed with relaxed chest ease. If you prefer a fitted streetwear cut, consider sizing down.</em>
              </p>

              <div className="size-guide-model-notes">
                <p><strong>Size Recommendation:</strong> For individuals around 5'8" tall, we recommend size L in Off-White and size XL in all other colours for the ideal boxy fit.</p>
                <p><strong>Disclaimer:</strong> Actual product colour may vary slightly due to lighting and screen settings. Fit may vary depending on body type and personal preference.</p>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* MODAL 3: FULL SCREEN ZOOM PREVIEW                        */}
        {/* ======================================================== */}
        {isZoomed && (
          <div className="canvas-zoom-modal" onClick={() => setIsZoomed(false)}>
            <div className="canvas-zoom-content" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="canvas-zoom-close"
                onClick={() => setIsZoomed(false)}
              >
                <X size={20} />
              </button>
              <div className="tee-stage-zoomed">
                {isCompleteTeeView ? (
                  <img
                    src={activeCompleteItem.dataUrl}
                    alt={activeCompleteItem.name || "Complete Tee Design Zoomed"}
                    className="tee-base-img"
                    style={{ filter: "none" }}
                  />
                ) : (
                  <>
                    <img
                      src={activeStageTeeSrc || getStageTeeImage(viewSide)}
                      alt="ENYTM Tee Preview Zoomed"
                      className="tee-base-img"
                      style={{ filter: "none" }}
                    />
                    {isArtworkVisible &&
                      placement !== "complete-design" &&
                      ((placement === "back" && viewSide === "back") ||
                        (placement !== "back" && viewSide !== "back")) && uploadedDesign?.dataUrl && (
                        <div
                          className={`tee-print-overlay placement-${placement} size-${printSize.toLowerCase()} view-${viewSide}`}
                          style={{
                            opacity: artworkOpacity,
                            transform: `translate(-50%, 0) rotate(${artworkRotation}deg) scale(${artworkScale})`,
                          }}
                        >
                          <img
                            src={uploadedDesign.dataUrl}
                            alt="Custom Print Zoomed"
                            className={`print-graphic-img ${artworkFlipped ? "flipped-x" : ""}`}
                          />
                        </div>
                      )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function Footer() {
  const location = useLocation();
  const isCustomizePage = location.pathname === "/customize" || location.pathname === "/customise";
  const isProductPage = location.pathname.startsWith("/product/");
  const whatsappLink = isCustomizePage
    ? `https://wa.me/919405815466?text=${encodeURIComponent("Hi ENYTM! I need assistance customizing my T-shirt.")}`
    : "https://wa.me/message/5KFLGKP4XCG7C1";
  return (
    <>
      <a
        className={`whatsapp-float ${isCustomizePage ? "whatsapp-float-customize" : ""} ${isProductPage ? "whatsapp-float-product" : ""}`.trim()}
        href={whatsappLink}
        target="_blank"
        rel="noreferrer"
        aria-label="Help — Chat with ENYTM on WhatsApp"
        title="Help — WhatsApp Assistance"
      >
        <span className="whatsapp-float-help">HELP</span>
        <svg viewBox="0 0 32 32" width="30" height="30" xmlns="http://www.w3.org/2000/svg" aria-label="WhatsApp" role="img">
          <path fill="#25D366" d="M16 2.5A13.2 13.2 0 0 0 4.7 22.5L3 29l6.7-1.7A13.3 13.3 0 1 0 16 2.5Z" />
          <path fill="#fff" d="M23.1 19.1c-.4-.2-2.1-1.1-2.5-1.2-.3-.1-.6-.2-.8.2-.3.4-1 1.2-1.2 1.4-.2.2-.4.3-.8.1a10.2 10.2 0 0 1-3-1.9 11.4 11.4 0 0 1-2-2.5c-.2-.4 0-.6.2-.8l.6-.7c.2-.2.3-.4.4-.6.1-.2 0-.5 0-.7l-1.1-2.6c-.3-.7-.6-.6-.8-.6h-.7c-.3 0-.7.1-1 .5-.4.4-1.3 1.3-1.3 3.1s1.3 3.5 1.5 3.8c.2.3 2.6 4 6.2 5.5.9.4 1.6.6 2.1.7.9.3 1.8.2 2.4.1.7-.1 2.1-.9 2.4-1.7.3-.8.3-1.5.2-1.7-.1-.1-.4-.2-.8-.4Z" />
        </svg>
      </a>
      <footer className="enytm-luxury-footer">
        {/* TOP HERO BANNER */}
        <div className="footer-hero-section">
          <div className="footer-hero-bg-wrap" aria-hidden="true">
            <img
              src="/footer-wide-banner.jpg"
              alt="ENYTM Streetwear"
              className="footer-hero-bg-img"
            />
            <div className="footer-hero-gradient-overlay" />
          </div>

          <div className="footer-hero-copy">
            <Link className="logo footer-logo" to="/" aria-label="ENYTM">
              <BrandLogo />
            </Link>
            <p className="footer-hero-tagline">MORE THAN A MOMENT.</p>
            <div className="footer-hero-line" />
            <p className="footer-hero-desc">
              Architectural streetwear crafted with heavyweight fabrics, considered proportions, and uncompromising standards.
            </p>
            <Link to="/shop" className="footer-hero-shop-btn">
              SHOP NOW →
            </Link>
          </div>
        </div>

        {/* NAV CONTAINER (GRID ON LAPTOP) */}
        <div className="footer-nav-container">
          {/* CUSTOMER CARE */}
          <div className="footer-nav-group">
            <h4 className="footer-nav-title">CUSTOMER CARE</h4>
            <div className="footer-nav-list">
              <Link to="/track" className="footer-nav-row">
                <div className="footer-nav-row-left">
                  <Package size={18} />
                  <span>Track Your Order</span>
                </div>
                <ChevronRight size={15} className="footer-nav-chevron" />
              </Link>

              <Link to="/size-guide" className="footer-nav-row">
                <div className="footer-nav-row-left">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="8" cy="14" r="5" />
                    <circle cx="8" cy="14" r="1.5" />
                    <path d="M8 9h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8" />
                    <line x1="12" y1="9" x2="12" y2="12" />
                    <line x1="15" y1="9" x2="15" y2="13" />
                    <line x1="18" y1="9" x2="18" y2="12" />
                  </svg>
                  <span>Garment Size Guide</span>
                </div>
                <ChevronRight size={15} className="footer-nav-chevron" />
              </Link>

              <Link to="/faq" className="footer-nav-row">
                <div className="footer-nav-row-left">
                  <HelpCircle size={18} />
                  <span>Frequently Asked Questions</span>
                </div>
                <ChevronRight size={15} className="footer-nav-chevron" />
              </Link>

              <a href={whatsappLink} target="_blank" rel="noreferrer" className="footer-nav-row">
                <div className="footer-nav-row-left">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                    <path d="M9.5 9a.5.5 0 0 0-.5.5c0 2 1.5 4 3.5 4.5.3.1.6 0 .8-.2l.8-.8c.2-.2.2-.5 0-.7l-1.2-1.2a.5.5 0 0 0-.7 0l-.3.3c-.1.1-.3.1-.4 0a4 4 0 0 1-1.2-1.2c-.1-.1-.1-.3 0-.4l.3-.3a.5.5 0 0 0 0-.7L9.8 9.2a.5.5 0 0 0-.3-.2z" />
                  </svg>
                  <span>WhatsApp Support</span>
                </div>
                <ChevronRight size={15} className="footer-nav-chevron" />
              </a>

              <Link to="/about" className="footer-nav-row">
                <div className="footer-nav-row-left">
                  <Info size={18} />
                  <span>About ENYTM</span>
                </div>
                <ChevronRight size={15} className="footer-nav-chevron" />
              </Link>
            </div>
          </div>

          {/* POLICIES */}
          <div className="footer-nav-group">
            <h4 className="footer-nav-title">POLICIES</h4>
            <div className="footer-nav-list">
              <Link to="/privacy-policy" className="footer-nav-row">
                <div className="footer-nav-row-left">
                  <LockKeyhole size={18} />
                  <span>Privacy Policy</span>
                </div>
                <ChevronRight size={15} className="footer-nav-chevron" />
              </Link>

              <Link to="/shipping-policy" className="footer-nav-row">
                <div className="footer-nav-row-left">
                  <Truck size={18} />
                  <span>Shipping & Delivery</span>
                </div>
                <ChevronRight size={15} className="footer-nav-chevron" />
              </Link>

              <Link to="/refund-policy" className="footer-nav-row">
                <div className="footer-nav-row-left">
                  <RotateCcw size={18} />
                  <span>Returns & Refunds</span>
                </div>
                <ChevronRight size={15} className="footer-nav-chevron" />
              </Link>

              <Link to="/terms" className="footer-nav-row">
                <div className="footer-nav-row-left">
                  <FileText size={18} />
                  <span>Terms & Conditions</span>
                </div>
                <ChevronRight size={15} className="footer-nav-chevron" />
              </Link>
            </div>
          </div>
        </div>

        {/* BOTTOM */}
        <div className="footer-luxury-bottom">
          <span className="footer-pill-domain">enytm.co.in</span>
          <span className="footer-luxury-copy">© 2026 ENYTM APPARELS. ALL RIGHTS RESERVED.</span>
        </div>
      </footer>
    </>
  );
}

function SearchOverlay({ close }) {
  const [q, setQ] = useState("");
  const products = useProducts();
  const results = products.filter(
    (p) =>
      p.name.toLowerCase().includes(q.toLowerCase()) ||
      p.category.toLowerCase().includes(q.toLowerCase())
  );

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    const origOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = origOverflow;
    };
  }, [close]);

  return (
    <div
      className="search-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      onClick={close}
    >
      <div className="search-top-bar" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="close-search"
          onClick={close}
          aria-label="Close search (Esc)"
          title="Close search (Esc)"
        >
          <span className="close-search-text">ESC</span>
          <X size={18} />
        </button>
      </div>
      <div className="search-inner" onClick={(e) => e.stopPropagation()}>
        <p className="eyebrow">SEARCH ENYTM</p>
        <div className="search-input-wrap">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="What are you looking for?"
            aria-label="Search query"
          />
          {q && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => setQ("")}
              aria-label="Clear input"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <div className="search-results">
          {q &&
            (results.length ? (
              results.map((p) => (
                <Link key={p.id} to={`/product/${p.id}`} onClick={close}>
                  <img src={normalizeImageUrl(p.image) || p.image} alt={p.name} />
                  <span>
                    {p.name}
                    <small>₹{p.price.toLocaleString("en-IN")}</small>
                  </span>
                  <ArrowRight size={16} />
                </Link>
              ))
            ) : (
              <div className="search-no-results">
                <p>No products found for "{q}"</p>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
function WalletPage() {
  const [wallet, setWallet] = useState({ balance: 0, transactions: [] });
  const [amount, setAmount] = useState("500");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = async () => { try { setWallet(await api("/wallet")); } catch (e) { setMessage(e.message || "Could not load wallet."); } };
  useEffect(() => { load() }, []);
  const addMoney = async () => {
    const rupees = Number(amount);
    if (!Number.isFinite(rupees) || rupees < 100 || rupees > 50000) { setMessage("Enter an amount from ₹100 to ₹50,000."); return; }
    setBusy(true); setMessage("");
    try {
      const data = await api("/wallet/topup/order", { method: "POST", body: JSON.stringify({ amount: rupees }) });
      await ensureRazorpayLoaded();
      if (!window.Razorpay) throw new Error("Payment checkout could not load. Please try again.");
      const rzp = new window.Razorpay({
        key: data.keyId, amount: data.amount, currency: "INR", name: "ENYTM APPARELS", description: "Add money to ENYTM Wallet", order_id: data.razorpayOrderId, theme: { color: "#c8b69a" }, handler: async response => {
          try { await api("/wallet/topup/verify", { method: "POST", body: JSON.stringify({ ...response, topupId: data.topupId }) }); await load(); setMessage("Wallet credited successfully."); }
          catch (e) { setMessage(e.message || "Payment verification pending. Refresh wallet shortly."); }
        }, modal: { ondismiss: () => setBusy(false) }
      });
      rzp.on("payment.failed", r => { setMessage(r.error?.description || "Payment failed."); setBusy(false) }); rzp.open();
    } catch (e) { setMessage(e.message || "Unable to start wallet top-up."); setBusy(false); }
  };
  return <main className="account-page"><div className="page-heading compact"><p className="eyebrow">ENYTM MEMBERS</p><h1>MY WALLET</h1><p>Your balance and wallet activity.</p></div><section className="account-card wallet-card"><p className="eyebrow">AVAILABLE BALANCE</p><h2 style={{ fontSize: 42, margin: "8px 0 24px" }}>₹{Number(wallet.balance || 0).toLocaleString("en-IN")}</h2><div className="wallet-topup"><label htmlFor="wallet-add-amount">ADD MONEY (₹100–₹50,000)</label><input id="wallet-add-amount" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value.replace(/\D/g, ""))} /><button className="btn primary" disabled={busy} onClick={addMoney}>{busy ? "PROCESSING..." : "ADD MONEY SECURELY"}</button></div>{message && <p className="order-action-message">{message}</p>}<h2>WALLET ACTIVITY</h2>{wallet.transactions?.length ? wallet.transactions.map((t, i) => <div className="wallet-transaction" key={t.id || i}><span>{t.description || t.type || "Wallet transaction"}<small>{t.createdAt ? new Date(t.createdAt).toLocaleString("en-IN") : ""}</small></span><b>{t.amount >= 0 ? "+" : "−"}₹{Math.abs(Number(t.amount || 0)).toLocaleString("en-IN")}</b></div>) : <p className="muted">No wallet transactions yet.</p>}</section></main>
}

const getAdminOrderPaid = order => {
  const recorded = Number(order?.advancePaid || 0) + Number(order?.balancePaid || 0);
  if (recorded > 0) return recorded;
  return String(order?.paymentStatus || "").toLowerCase() === "paid" ? Number(order?.total || 0) : 0;
};

const getAdminOrderBalanceDue = order => {
  const st = String(order?.status || "").toLowerCase();
  const ps = String(order?.paymentStatus || "").toLowerCase();
  if (st === "cancelled" || st === "failed" || ps === "failed") return 0;
  return Math.max(0, Number(order?.total || 0) - getAdminOrderPaid(order));
};

const formatAdminMoney = v => `₹${Number(v || 0).toLocaleString("en-IN")}`;

const formatAdminWaPhone = phone => {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11) return digits;
  return "";
};

const downloadAdminCsv = (filename, headers, rows) => {
  const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(","), ...rows.map(r => r.map(esc).join(","))].join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

function Admin() {
  const [logged, setLogged] = useState(!!localStorage.getItem("enytm-admin"));
  const [tab, setTab] = useState("dashboard");
  const [orderFilter, setOrderFilter] = useState("all");
  const [focusOrderId, setFocusOrderId] = useState(null);
  const [data, setData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const notify = (text, tone = "ok") => {
    setToast({ text, tone });
    window.clearTimeout(window.__enytmAdminToastTimer);
    window.__enytmAdminToastTimer = window.setTimeout(() => setToast(null), 3600);
  };
  const load = async () => {
    setRefreshing(true);
    try {
      const [dashRes, ordersRes, custRes, prodRes] = await Promise.all([
        api("/admin/dashboard"),
        api("/admin/orders"),
        api("/admin/customers"),
        api("/admin/products")
      ]);
      setData(dashRes);
      setOrders(Array.isArray(ordersRes) ? ordersRes : []);
      setCustomers(Array.isArray(custRes) ? custRes : []);
      setProducts(Array.isArray(prodRes) ? prodRes : []);
      setLastUpdated(new Date());
    } catch {
      localStorage.removeItem("enytm-admin");
      setLogged(false);
    } finally {
      setRefreshing(false);
    }
  };
  useEffect(() => { if (logged) load() }, [logged]);
  const login = async () => {
    setBusy(true); setError("");
    try {
      const r = await api("/admin/login", { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase(), password }) });
      localStorage.setItem("enytm-admin", r.token);
      setLogged(true);
    } catch (e) { setError(e.message || "Admin login failed."); }
    finally { setBusy(false) }
  };
  const openOrdersTab = (filter = "all", orderId = null) => {
    setOrderFilter(filter);
    setFocusOrderId(orderId);
    setTab("orders");
  };
  if (!logged) return <main className="admin-login"><div className="auth-card"><p className="eyebrow">ENYTM CONTROL</p><h1>ADMIN LOGIN</h1><p className="muted">Use the ADMIN_EMAIL and ADMIN_PASSWORD from your server .env file.</p><input autoComplete="username" placeholder="Admin email" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === "Enter" && login()} /><input autoComplete="current-password" type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === "Enter" && login()} />{error && <div className="admin-login-error">{error}</div>}<button className="btn primary full" disabled={busy} onClick={login}>{busy ? "CHECKING..." : "LOGIN"}</button></div></main>;
  const activeOrders = orders.filter(o => String(o.status || "").toLowerCase() !== "cancelled");
  const cancelledOrders = orders
    .filter(o => String(o.status || "").toLowerCase() === "cancelled")
    .sort((a, b) => Number(b.cancelledAt || b.updatedAt || b.createdAt || 0) - Number(a.cancelledAt || a.updatedAt || a.createdAt || 0));
  const recentOrders = activeOrders.slice(0, 6);
  const lowStockProducts = products.flatMap(p => {
    if (Array.isArray(p.variants) && p.variants.length) {
      return p.variants
        .filter(v => v.isActive !== false && Number(v.stock ?? 0) <= 5)
        .map(v => ({ key: `${p.id}-${v.id || v.color}`, name: p.name, detail: v.color || v.sku || "Variant", stock: Number(v.stock ?? 0) }));
    }
    return Number(p.stock ?? 0) <= 5 ? [{ key: String(p.id), name: p.name, detail: "Default", stock: Number(p.stock ?? 0) }] : [];
  });
  const pipelineStages = [
    ["confirmed", "Confirmed"],
    ["processing", "Processing"],
    ["packed", "Packed"],
    ["shipped", "Shipped"],
    ["out_for_delivery", "Out for Delivery"],
    ["delivered", "Delivered"],
    ["payment_pending", "Payment Pending"]
  ];
  const dailySeries = Array.isArray(data?.dailyRevenue) ? data.dailyRevenue : [];
  const maxDailyPaid = Math.max(1, ...dailySeries.map(d => Number(d.paid || 0)));
  const topProducts = Array.isArray(data?.topProducts) ? data.topProducts : [];
  return (
    <main className="admin-page">
      {toast && <div className={`admin-toast ${toast.tone || "ok"}`} role="status">{toast.text}</div>}
      <aside className="admin-side">
        <div className="logo"><BrandLogo /></div>
        {["dashboard", "orders", "cancelled orders", "custom designs", "customers", "products", "coupons", "settings"].map(t => (
          <button
            className={tab === t ? "active" : ""}
            onClick={() => {
              if (t === "orders") { setOrderFilter("all"); setFocusOrderId(null); }
              setTab(t);
            }}
            key={t}
          >
            {t === "cancelled orders" && cancelledOrders.length
              ? `CANCELLED (${cancelledOrders.length})`
              : t === "orders" && activeOrders.length
                ? `ORDERS (${activeOrders.length})`
                : t === "products" && lowStockProducts.length
                  ? `PRODUCTS · ${lowStockProducts.length} LOW`
                  : t.toUpperCase()}
          </button>
        ))}
        <button onClick={() => { localStorage.removeItem("enytm-admin"); setLogged(false) }}>LOG OUT</button>
      </aside>
      <section className="admin-content">
        <div className="admin-top">
          <div>
            <p className="eyebrow">ENYTM APPARELS · MANAGEMENT CONSOLE</p>
            <h1>{tab.toUpperCase()}</h1>
            {lastUpdated && <p className="admin-sync-note">Synced {lastUpdated.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</p>}
          </div>
          <div className="admin-top-actions">
            <button type="button" className="btn outline" onClick={() => { load(); notify("Dashboard data refreshed."); }} disabled={refreshing}>{refreshing ? "REFRESHING..." : "REFRESH DATA"}</button>
            <Link className="btn outline" to="/">VIEW STORE</Link>
          </div>
        </div>
        {tab === "dashboard" && data && (
          <div className="admin-dashboard-stack">
            <div className="metric-grid admin-metric-grid-4">
              <div className="metric metric-revenue is-clickable" onClick={() => openOrdersTab("paid")}>
                <span>PAID AMOUNT COLLECTED</span>
                <strong className="val-green">{formatAdminMoney(data.paidAmountCollected ?? data.revenue)}</strong>
                <small>{data.paidOrders || 0} full paid · {data.partialOrders || 0} partial (30% adv)</small>
              </div>
              <div className="metric metric-due is-clickable" onClick={() => openOrdersTab("partial")}>
                <span>BALANCE PENDING (DUE)</span>
                <strong className={Number(data.balanceDue || 0) > 0 ? "val-amber" : ""}>{formatAdminMoney(data.balanceDue)}</strong>
                <small>{data.pendingPayments || 0} active orders awaiting balance</small>
              </div>
              <div className="metric is-clickable" onClick={() => openOrdersTab("all")}>
                <span>GROSS ORDER VALUE</span>
                <strong>{formatAdminMoney(data.grossOrderValue)}</strong>
                <small>{data.activeOrders ?? activeOrders.length} active placed orders</small>
              </div>
              <div className="metric metric-refund is-clickable" onClick={() => setTab("cancelled orders")}>
                <span>CANCELLED / REFUNDED</span>
                <strong className="val-red">{formatAdminMoney(data.refundedAmount)}</strong>
                <small>{data.cancelledOrders ?? cancelledOrders.length} cancelled orders · click to view</small>
              </div>
            </div>

            <div className="metric-grid admin-metric-grid-4">
              <div className="metric is-clickable" onClick={() => openOrdersTab("all")}>
                <span>TODAY'S COLLECTED</span>
                <strong className="val-gold">{formatAdminMoney(data.todayRevenue)}</strong>
                <small>{data.todayOrders || 0} orders today (IST)</small>
              </div>
              <div className="metric is-clickable" onClick={() => openOrdersTab("all")}>
                <span>TOTAL ORDERS</span>
                <strong>{data.orders || 0}</strong>
                <small>{activeOrders.length} active · {cancelledOrders.length} cancelled</small>
              </div>
              <div className="metric is-clickable" onClick={() => setTab("customers")}>
                <span>CUSTOMERS</span>
                <strong>{data.customers || 0}</strong>
                <small>Registered member accounts</small>
              </div>
              <div className="metric is-clickable" onClick={() => setTab("products")}>
                <span>PRODUCTS &amp; STOCK</span>
                <strong>{data.products || 0}</strong>
                <small className={(data.lowStockCount || 0) > 0 ? "val-amber" : ""}>{data.lowStockCount || 0} items with low stock</small>
              </div>
            </div>

            <div className="admin-dash-split">
              <section className="admin-panel-box">
                <div className="admin-panel-head">
                  <div>
                    <p className="eyebrow">7-DAY CASH FLOW (IST)</p>
                    <h3>Daily Paid Revenue</h3>
                  </div>
                  <span className="admin-count-pill">LAST 7 DAYS</span>
                </div>
                {dailySeries.length ? (
                  <div className="admin-bar-chart" aria-label="Last 7 days paid revenue chart">
                    {dailySeries.map(d => {
                      const pct = Math.max(4, Math.round((Number(d.paid || 0) / maxDailyPaid) * 100));
                      return (
                        <div className="admin-bar-col" key={d.label} title={`${d.label}: ${formatAdminMoney(d.paid)} (${d.orders} orders)`}>
                          <small className="admin-bar-val">{Number(d.paid || 0) > 0 ? formatAdminMoney(d.paid) : "₹0"}</small>
                          <div className="admin-bar-track">
                            <div className={`admin-bar-fill ${Number(d.paid || 0) > 0 ? "has-val" : ""}`} style={{ height: `${Number(d.paid || 0) > 0 ? pct : 3}%` }} />
                          </div>
                          <span className="admin-bar-lbl">{d.label}</span>
                          <span className="admin-bar-sub">{d.orders} ord</span>
                        </div>
                      );
                    })}
                  </div>
                ) : <p className="admin-order-muted">No recent daily trend data.</p>}
              </section>

              <section className="admin-panel-box">
                <div className="admin-panel-head">
                  <div>
                    <p className="eyebrow">BEST PERFORMERS</p>
                    <h3>Top Selling Products</h3>
                  </div>
                  <button type="button" className="btn outline" onClick={() => setTab("products")}>CATALOG</button>
                </div>
                {topProducts.length ? (
                  <div className="admin-lowstock-list">
                    {topProducts.map((tp, idx) => (
                      <div className="admin-lowstock-row" key={`${tp.name}-${idx}`}>
                        <div>
                          <strong>#{idx + 1} · {tp.name}</strong>
                          <span>{tp.units} {tp.units === 1 ? "unit" : "units"} ordered</span>
                        </div>
                        <span className="admin-stock-pill top-sale">{formatAdminMoney(tp.value)}</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="admin-order-muted">Sales rankings appear here once orders arrive.</p>}
              </section>
            </div>

            <section className="admin-panel-box">
              <div className="admin-panel-head">
                <div>
                  <p className="eyebrow">ORDER PIPELINE</p>
                  <h3>Fulfilment &amp; Payment Stages</h3>
                </div>
                <button type="button" className="btn outline" onClick={() => openOrdersTab("all")}>OPEN ALL ORDERS</button>
              </div>
              <div className="admin-pipeline-pills">
                {pipelineStages.map(([key, label]) => (
                  <button key={key} type="button" className="admin-pipeline-pill" onClick={() => openOrdersTab(key)}>
                    <span>{label}</span>
                    <strong>{data.statusCounts?.[key] || 0}</strong>
                  </button>
                ))}
                <button type="button" className="admin-pipeline-pill danger" onClick={() => setTab("cancelled orders")}>
                  <span>Cancelled</span>
                  <strong>{data.cancelledOrders ?? cancelledOrders.length}</strong>
                </button>
              </div>
            </section>

            <div className="admin-dash-split">
              <section className="admin-panel-box">
                <div className="admin-panel-head">
                  <div>
                    <p className="eyebrow">RECENT ACTIVITY</p>
                    <h3>Latest Orders</h3>
                  </div>
                  <button type="button" className="btn outline" onClick={() => openOrdersTab("all")}>VIEW ALL</button>
                </div>
                {recentOrders.length ? (
                  <div className="admin-table-wrap admin-orders-table">
                    <table>
                      <thead>
                        <tr>
                          <th>ORDER</th>
                          <th>CUSTOMER</th>
                          <th>TOTAL</th>
                          <th>PAID</th>
                          <th>DUE</th>
                          <th>STATUS</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentOrders.map(o => {
                          const paid = getAdminOrderPaid(o);
                          const due = getAdminOrderBalanceDue(o);
                          return (
                            <tr key={o.id || o.receipt}>
                              <td>
                                <button className="admin-order-link" onClick={() => openOrdersTab("all", o.id || o.receipt)}>
                                  {o.receipt || o.id}
                                </button>
                              </td>
                              <td>{o.customer?.name || "—"}</td>
                              <td>{formatAdminMoney(o.total)}</td>
                              <td className="val-green">{formatAdminMoney(paid)}</td>
                              <td className={due > 0 ? "val-amber" : "admin-muted-cell"}>{formatAdminMoney(due)}</td>
                              <td><span className={`admin-status-chip st-${String(o.status || "unknown").toLowerCase()}`}>{String(o.status || "—").replaceAll("_", " ")}</span></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="admin-order-muted">No orders yet.</p>}
              </section>

              <section className="admin-panel-box">
                <div className="admin-panel-head">
                  <div>
                    <p className="eyebrow">INVENTORY WATCH</p>
                    <h3>Low Stock Alerts</h3>
                  </div>
                  <button type="button" className="btn outline" onClick={() => setTab("products")}>MANAGE INVENTORY</button>
                </div>
                {lowStockProducts.length ? (
                  <div className="admin-lowstock-list">
                    {lowStockProducts.slice(0, 8).map(item => (
                      <div className="admin-lowstock-row" key={item.key}>
                        <div>
                          <strong>{item.name}</strong>
                          <span>{item.detail}</span>
                        </div>
                        <span className={`admin-stock-pill ${item.stock <= 0 ? "out" : "low"}`}>
                          {item.stock <= 0 ? "OUT OF STOCK" : `${item.stock} LEFT`}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : <p className="admin-order-muted">All active products have healthy stock levels (&gt; 5 units).</p>}
              </section>
            </div>
          </div>
        )}
        {tab === "orders" && <AdminOrders key={`orders-${orderFilter}-${focusOrderId || ""}`} orders={activeOrders} reload={load} initialFilter={orderFilter} focusOrderId={focusOrderId} onClearFocus={() => setFocusOrderId(null)} notify={notify} />}
        {tab === "cancelled orders" && <AdminOrders key="cancelled" orders={cancelledOrders} reload={load} cancelledOnly notify={notify} />}
        {tab === "custom designs" && <AdminCustomDesigns notify={notify} />}
        {tab === "customers" && <AdminCustomers customers={customers} orders={orders} notify={notify} />}
        {tab === "products" && <AdminProducts products={products} reload={load} />}
        {tab === "coupons" && <AdminCoupons products={products} />}
        {tab === "settings" && <AdminSettings notify={notify} />}
      </section>
    </main>
  );
}

function AdminCustomDesigns({ notify }) {
  const [designs, setDesigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState("Pending Review");
  const [paymentStatus, setPaymentStatus] = useState("pending");
  const [courier, setCourier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [customTotalPrice, setCustomTotalPrice] = useState("");
  const [invoiceOrder, setInvoiceOrder] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [mailTo, setMailTo] = useState("");
  const [mailSubject, setMailSubject] = useState("");
  const [mailBody, setMailBody] = useState("");
  const [includeMockups, setIncludeMockups] = useState(true);
  const [mailBusy, setMailBusy] = useState(false);
  const [payLinkDesign, setPayLinkDesign] = useState(null);

  const money = value => formatAdminMoney(value);
  const formatDate = value => value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
  const field = (label, value) => <div className="order-detail-field" key={label}><span>{label}</span><strong>{value || "—"}</strong></div>;

  const getDesignTotal = d => Number(d?.pricing?.orderTotal ?? d?.pricing?.total ?? d?.totalPrice ?? 877);
  const formatDesignPayLabel = st => {
    const s = String(st || "pending").toLowerCase();
    if (s === "paid") return "Fully Paid";
    if (s === "advance_paid") return "Advance Paid";
    if (s === "cod") return "COD";
    return "Pending";
  };
  const normalizeDesignStatus = s => (String(s || "").trim().toLowerCase() === "completed" ? "Delivered" : (String(s || "").trim() || "Pending Review"));
  const getDesignSizes = d => {
    const isDouble = d?.packageType === "double" || (d?.sizes && d.sizes.length > 1);
    return isDouble && d?.sizes ? d.sizes.join(", ") : (d?.size || (d?.sizes && d.sizes[0]) || "L");
  };

  const buildEmailDraft = (d, preset = "status") => {
    const idVal = d?.customId || d?.id || "";
    const curStatus = d?.status || "Pending Review";
    const total = getDesignTotal(d);
    const awb = d?.tracking?.trackingNumber ? `\nTracking / AWB: ${d.tracking.trackingNumber}${d.tracking?.courier ? ` (${d.tracking.courier})` : ""}` : "";
    if (preset === "confirmed") {
      return {
        subject: `ENYTM Custom Design Confirmed — ${idVal}`,
        body: `Your custom t-shirt design (${idVal}) has been reviewed and confirmed by our studio team.\n\nWe are now preparing your piece for production. You can review your 4-angle mockups and specifications below.`
      };
    }
    if (preset === "production") {
      return {
        subject: `Your Custom Piece Is Now In Production — ${idVal}`,
        body: `Great news! Your custom ENYTM t-shirt (${idVal}) is currently in production with our master print team.\n\nWe will notify you as soon as quality checks are complete and your parcel is dispatched.`
      };
    }
    if (preset === "dispatched") {
      return {
        subject: `ENYTM Custom Design Dispatched — ${idVal}`,
        body: `Your custom ENYTM t-shirt (${idVal}) has been dispatched!${awb || "\nOur courier partner will share live tracking updates shortly."}\n\nThank you for creating with ENYTM APPARELS.`
      };
    }
    if (preset === "payment") {
      return {
        subject: `Payment & Order Confirmation — Custom Design ${idVal}`,
        body: `This is a friendly follow-up regarding your custom t-shirt order (${idVal}) totalling ₹${total.toLocaleString("en-IN")}.\n\nPlease reply to this email or message us on WhatsApp to confirm payment and start production right away.`
      };
    }
    return {
      subject: `ENYTM Custom Design Update — ${idVal}`,
      body: `There is an update on your custom t-shirt design (${idVal}).\n\nCurrent Status: ${curStatus}${awb}\n\nYour complete specifications and mockup links are attached below.`
    };
  };

  const loadDesigns = async () => {
    try {
      setLoading(true);
      const res = await api("/admin/custom-designs");
      const list = res && res.designs ? res.designs : (Array.isArray(res) ? res : []);
      setDesigns(list);
      if (selected) {
        const refreshed = list.find(d => (d.customId || d.id) === (selected.customId || selected.id));
        if (refreshed) setSelected(refreshed);
      }
    } catch (err) {
      console.error("Failed to load custom designs:", err);
      notify?.(err.message || "Failed to load custom designs.", "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDesigns();
  }, []);

  const applyUpdatedDesign = (id, updatedDoc, fallbackPatch = {}) => {
    const patch = updatedDoc || fallbackPatch;
    setDesigns(prev => prev.map(d => ((d.customId === id || d.id === id) ? { ...d, ...patch } : d)));
    if (selected && (selected.customId === id || selected.id === id)) {
      setSelected(prev => (prev ? { ...prev, ...patch } : prev));
    }
  };

  const openDesign = (d, focusMail = false) => {
    setSelected(d);
    setStatus(normalizeDesignStatus(d.status));
    setPaymentStatus(d.paymentStatus || "pending");
    setCourier(d.tracking?.courier || "");
    setTrackingNumber(d.tracking?.trackingNumber || "");
    setTrackingUrl(d.tracking?.trackingUrl || "");
    setAdminNotes(d.adminNotes || "");
    setCustomTotalPrice(String(getDesignTotal(d) || ""));
    setMessage("");
    setMailTo(d.customer?.email || "");
    const draft = buildEmailDraft(d, "status");
    setMailSubject(draft.subject);
    setMailBody(draft.body);
    setIncludeMockups(true);
    if (focusMail) {
      setTimeout(() => {
        document.getElementById("custom-design-mail-box")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  };

  const handleStatusChange = async (id, newStatus) => {
    try {
      setUpdatingId(id);
      const res = await api(`/admin/custom-designs/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus, notifyCustomer: true }),
      });
      applyUpdatedDesign(id, res?.design, { status: newStatus, updatedAt: Date.now() });
      notify?.(`Custom design ${id} updated to ${newStatus}.${res?.emailSent ? " Email sent." : ""}`);
    } catch (err) {
      notify?.(err.message || "Failed to update design status.", "err");
    } finally {
      setUpdatingId(null);
    }
  };

  const saveDesignUpdate = async (nextStatus = status, notifyCustomer = false) => {
    if (!selected) return;
    const id = selected.customId || selected.id;
    setSaving(true);
    setMessage("");
    try {
      const parsedTotal = customTotalPrice !== "" && Number.isFinite(Number(customTotalPrice))
        ? Math.max(0, Math.round(Number(customTotalPrice)))
        : undefined;
      const res = await api(`/admin/custom-designs/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: nextStatus,
          paymentStatus,
          ...(parsedTotal !== undefined ? { totalPrice: parsedTotal } : {}),
          adminNotes,
          tracking: {
            courier: courier.trim(),
            trackingNumber: trackingNumber.trim(),
            trackingUrl: trackingUrl.trim(),
          },
          notifyCustomer,
        }),
      });
      const updated = res?.design;
      applyUpdatedDesign(id, updated, {
        status: nextStatus,
        paymentStatus,
        ...(parsedTotal !== undefined ? { totalPrice: parsedTotal } : {}),
        adminNotes,
        tracking: { courier: courier.trim(), trackingNumber: trackingNumber.trim(), trackingUrl: trackingUrl.trim() },
        updatedAt: Date.now(),
      });
      setStatus(updated?.status || nextStatus);
      const mailNote = (notifyCustomer || res?.paymentConfirmedEmail)
        ? (res?.emailSent ? " Automated confirmation email sent." : (res?.emailError ? ` (Email warning: ${res.emailError})` : ""))
        : "";
      const okMsg = `Custom design updated to ${updated?.status || nextStatus}.${mailNote}`;
      setMessage(okMsg);
      notify?.(okMsg, res?.emailError ? "err" : "ok");
    } catch (e) {
      const errMsg = e.message || "Could not update custom design.";
      setMessage(errMsg);
      notify?.(errMsg, "err");
    } finally {
      setSaving(false);
    }
  };

  const saveStaffNotes = async () => {
    if (!selected) return;
    const id = selected.customId || selected.id;
    setSaving(true);
    try {
      const res = await api(`/admin/custom-designs/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ adminNotes }),
      });
      applyUpdatedDesign(id, res?.design, { adminNotes, updatedAt: Date.now() });
      notify?.("Internal staff note saved.");
    } catch (e) {
      notify?.(e.message || "Could not save note.", "err");
    } finally {
      setSaving(false);
    }
  };

  const cancelDesignByAdmin = async () => {
    if (!selected) return;
    const id = selected.customId || selected.id;
    if (!window.confirm(`Mark custom design ${id} as Cancelled?`)) return;
    await saveDesignUpdate("Cancelled", false);
  };

  const sendCustomEmail = async () => {
    if (!selected) return;
    const id = selected.customId || selected.id;
    const targetEmail = String(mailTo || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(targetEmail)) {
      setMessage("Please enter a valid customer email address.");
      notify?.("Enter a valid email address.", "err");
      return;
    }
    if (!mailSubject.trim() || !mailBody.trim()) {
      setMessage("Please fill in both email subject and message.");
      notify?.("Subject and message are required.", "err");
      return;
    }
    setMailBusy(true);
    setMessage("");
    try {
      const res = await api(`/admin/custom-designs/${id}/email`, {
        method: "POST",
        body: JSON.stringify({
          to: targetEmail,
          subject: mailSubject.trim(),
          message: mailBody.trim(),
          includeMockups,
        }),
      });
      if (res?.design) applyUpdatedDesign(id, res.design);
      const okMsg = `Email sent to ${res?.sentTo || targetEmail}.`;
      setMessage(okMsg);
      notify?.(okMsg);
    } catch (e) {
      const errMsg = e.message || "Failed to send email.";
      setMessage(errMsg);
      notify?.(errMsg, "err");
    } finally {
      setMailBusy(false);
    }
  };

  const waTarget = phone => formatAdminWaPhone(phone) || "919405815466";

  if (selected) {
    const d = selected;
    const idVal = d.customId || d.id;
    const cust = d.customer || {};
    const sizesStr = getDesignSizes(d);
    const totalAmount = getDesignTotal(d);
    const pricing = d.pricing || {};
    const artworkUrl = d.uploadedDesign && d.uploadedDesign.dataUrl ? d.uploadedDesign.dataUrl : d.uploadedDesignUrl || null;
    const isCancelled = String(d.status || "").toLowerCase() === "cancelled";
    const stepStages = [
      ["Pending Review", "Pending Review"],
      ["Confirmed on WhatsApp", "Confirmed"],
      ["In Production", "In Production"],
      ["Dispatched", "Dispatched"],
      ["Delivered", "Delivered"]
    ];
    const currentStageIdx = stepStages.findIndex(([k]) => k.toLowerCase() === normalizeDesignStatus(status).toLowerCase());
    const mockupCards = [
      ["Front View", d.mockupUrls?.front || d.frontImage],
      ["Back View", d.mockupUrls?.back || d.backImage],
      ["Left Sleeve", d.mockupUrls?.left || d.leftImage],
      ["Right Sleeve", d.mockupUrls?.right || d.rightImage],
    ].filter(([, url]) => Boolean(url));
    const waText = `Hi ${cust.name || "there"}, update from ENYTM APPARELS on your Custom Design ${idVal} (Status: ${normalizeDesignStatus(d.status)} · Total: ₹${totalAmount.toLocaleString("en-IN")}).${d.tracking?.trackingNumber ? ` AWB: ${d.tracking.trackingNumber}` : ""}`;

    return (
      <section className="admin-order-detail">
        <div className="admin-order-detail-head">
          <button type="button" className="btn outline" onClick={() => setSelected(null)}>
            ← BACK TO CUSTOM DESIGNS
          </button>
          <div>
            <p className="eyebrow">CUSTOM DESIGN DETAILS</p>
            <h2>{idVal}</h2>
            <p className="admin-order-muted">
              Submitted {formatDate(d.createdAt)} · Last updated {formatDate(d.updatedAt)}
            </p>
          </div>
          <div className="admin-top-actions">
            {cust.phone && (
              <a
                className="btn outline"
                href={`https://wa.me/${waTarget(cust.phone)}?text=${encodeURIComponent(waText)}`}
                target="_blank"
                rel="noreferrer"
              >
                WHATSAPP CUSTOMER
              </a>
            )}
            <button
              type="button"
              className="btn primary"
              onClick={() => setPayLinkDesign(d)}
            >
              SEND PAYMENT LINK
            </button>
            <button
              type="button"
              className="btn outline"
              onClick={() => document.getElementById("custom-design-mail-box")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            >
              SEND MAIL
            </button>
          </div>
        </div>

        <div className="admin-order-badges">
          <span>STATUS: {normalizeDesignStatus(d.status)}</span>
          <span>PAYMENT: {String(d.paymentStatus || "pending").replaceAll("_", " ")}</span>
          <span>GARMENT: {d.color || "Off White"}</span>
          <span>QTY / SIZE: {d.quantity || 1} TEE ({sizesStr})</span>
          <span>TOTAL: {money(totalAmount)}</span>
        </div>

        {!isCancelled && (
          <section className="admin-order-card">
            <p className="eyebrow">ONE-CLICK PRODUCTION STEPPER</p>
            <div className="admin-stepper-row">
              {stepStages.map(([key, label], idx) => {
                const isCurrent = key.toLowerCase() === normalizeDesignStatus(d.status).toLowerCase();
                const isDone = currentStageIdx >= 0 && idx < currentStageIdx;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={saving}
                    className={`admin-step-btn ${isCurrent ? "current" : isDone ? "done" : ""}`}
                    onClick={() => { setStatus(key); saveDesignUpdate(key, true); }}
                  >
                    <small>{idx + 1}</small>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="admin-order-card admin-delivery-editor">
          <p className="eyebrow">PRODUCTION STATUS &amp; DELIVERY TRACKING</p>
          <h3>Manage custom order progress</h3>
          <p className="admin-order-muted">
            Update production stage, payment state, and courier tracking details for this custom piece.
          </p>
          <div className="admin-delivery-form">
            <label>DESIGN STATUS
              <select value={status} onChange={e => setStatus(e.target.value)}>
                {["Pending Review", "Confirmed on WhatsApp", "In Production", "Dispatched", "Delivered", "Cancelled"].map(st => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </label>
            <label>PAYMENT STATUS
              <select value={paymentStatus} onChange={e => setPaymentStatus(e.target.value)}>
                <option value="pending">Pending</option>
                <option value="advance_paid">Advance Paid</option>
                <option value="paid">Fully Paid</option>
                <option value="cod">Cash on Delivery (COD)</option>
              </select>
            </label>
            <label>ORDER TOTAL AMOUNT (₹)
              <input
                type="number"
                min="0"
                value={customTotalPrice}
                onChange={e => setCustomTotalPrice(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="Enter order total in ₹"
              />
            </label>
            <label>COURIER PARTNER
              <input value={courier} onChange={e => setCourier(e.target.value)} placeholder="e.g. Delhivery, BlueDart" />
            </label>
            <label>TRACKING / AWB NUMBER
              <input value={trackingNumber} onChange={e => setTrackingNumber(e.target.value)} placeholder="Enter AWB or tracking number" />
            </label>
            <label>TRACKING URL
              <input type="url" value={trackingUrl} onChange={e => setTrackingUrl(e.target.value)} placeholder="https://courier-tracking-link" />
            </label>
          </div>
          <div className="admin-top-actions">
            <button type="button" className="btn primary" disabled={saving} onClick={() => saveDesignUpdate(status, false)}>
              {saving ? "SAVING..." : "SAVE DESIGN UPDATE"}
            </button>
            <button
              type="button"
              className="btn outline"
              disabled={saving || !cust.email}
              title={!cust.email ? "No customer email recorded on this design" : `Save and email status update to ${cust.email}`}
              onClick={() => saveDesignUpdate(status, true)}
            >
              {saving ? "SENDING..." : "SAVE & EMAIL STATUS UPDATE"}
            </button>
            {!isCancelled && (
              <button
                type="button"
                className="btn outline"
                disabled={saving}
                onClick={cancelDesignByAdmin}
                style={{ borderColor: "#f87171", color: "#f87171" }}
              >
                CANCEL DESIGN
              </button>
            )}
          </div>
          {message && <p className="admin-save-message">{message}</p>}
        </section>

        <section id="custom-design-mail-box" className="admin-order-card admin-delivery-editor">
          <p className="eyebrow">SEND MAIL TO CUSTOMER</p>
          <h3>Email customer about {idVal}</h3>
          <p className="admin-order-muted">
            Choose a quick template or write a custom message. ENYTM-branded emails include design details and mockup links when checked.
          </p>
          <div className="admin-filter-chips" style={{ marginBottom: 14 }}>
            {[
              ["status", "Status Update"],
              ["confirmed", "Design Confirmed"],
              ["production", "In Production"],
              ["dispatched", "Dispatched / Tracking"],
              ["payment", "Payment Follow-up"],
            ].map(([presetKey, presetLabel]) => (
              <button
                key={presetKey}
                type="button"
                className="admin-chip"
                onClick={() => {
                  const draft = buildEmailDraft({ ...d, status, tracking: { courier, trackingNumber, trackingUrl } }, presetKey);
                  setMailSubject(draft.subject);
                  setMailBody(draft.body);
                }}
              >
                {presetLabel}
              </button>
            ))}
          </div>
          <div className="admin-delivery-form">
            <label>RECIPIENT EMAIL
              <input
                type="email"
                value={mailTo}
                onChange={e => setMailTo(e.target.value)}
                placeholder="customer@example.com"
              />
            </label>
            <label>EMAIL SUBJECT
              <input
                value={mailSubject}
                onChange={e => setMailSubject(e.target.value)}
                placeholder={`ENYTM Custom Design Update — ${idVal}`}
              />
            </label>
          </div>
          <label className="admin-mail-body-field">
            <span>EMAIL MESSAGE</span>
            <textarea
              rows={4}
              value={mailBody}
              onChange={e => setMailBody(e.target.value)}
              placeholder="Write your message to the customer..."
            />
          </label>
          <label className="admin-mail-checkbox">
            <input
              type="checkbox"
              checked={includeMockups}
              onChange={e => setIncludeMockups(e.target.checked)}
            />
            <span>Include garment specs, pricing summary &amp; 4-angle mockup preview links</span>
          </label>
          <div className="admin-top-actions" style={{ marginTop: 14 }}>
            <button type="button" className="btn primary" disabled={mailBusy} onClick={sendCustomEmail}>
              {mailBusy ? "SENDING MAIL..." : "SEND MAIL TO CUSTOMER"}
            </button>
            <button type="button" className="btn outline" onClick={() => setPayLinkDesign(d)}>
              SEND PAYMENT LINK EMAIL
            </button>
            {d.paymentLinkSentAt && (
              <span className="admin-order-muted">
                Payment link (₹{Number(d.requestedPaymentAmount || totalAmount).toLocaleString("en-IN")}) sent {formatDate(d.paymentLinkSentAt)}
              </span>
            )}
            {d.lastEmailSentAt && (
              <span className="admin-order-muted">
                Last mail sent {formatDate(d.lastEmailSentAt)} ({d.lastEmailSubject || "Update"})
              </span>
            )}
          </div>
        </section>

        <div className="admin-order-detail-grid">
          <section className="admin-order-card">
            <p className="eyebrow">CUSTOMER &amp; SUBMISSION</p>
            <h3>{cust.name || "Studio Customer"}</h3>
            <div className="admin-order-fields">
              {field("Email", cust.email)}
              {field("Phone", cust.phone)}
              {field("Custom ID", idVal)}
              {field("User Account", d.userId || "guest")}
              {field("Submitted on", formatDate(d.createdAt))}
              {field("Last updated", formatDate(d.updatedAt))}
              {field("Customer notes", d.customerNotes)}
            </div>
          </section>

          <section className="admin-order-card">
            <p className="eyebrow">GARMENT &amp; PRICING SPEC</p>
            <div className="admin-order-fields">
              {field("Garment colour", d.color || "Off White")}
              {field("Fabric", d.fabric || "240 GSM French Terry")}
              {field("Size(s)", sizesStr)}
              {field("Quantity", String(d.quantity || 1))}
              {field("Primary placement", (d.placement || "front-center").toUpperCase())}
              {field("Print size", d.printSize || "A3")}
              {field("Custom typography", d.customText ? `"${d.customText}"` : "None")}
              {field("Uploaded artwork file", d.uploadedDesign?.name || "None")}
              {pricing.baseTeePrice ? field("Base tee price", money(pricing.baseTeePrice)) : null}
              {Number(pricing.customizationFee || 0) > 0 ? field("Customization fee", money(pricing.customizationFee)) : null}
              {field("Total price", money(totalAmount))}
              {field("Payment status", formatDesignPayLabel(d.paymentStatus))}
              {Number(d.amountPaid || 0) > 0 ? field("Amount paid", money(d.amountPaid)) : null}
              {d.paymentId ? field("Payment ID", d.paymentId) : null}
            </div>
          </section>
        </div>

        <section className="admin-order-card">
          <p className="eyebrow">PRIVATE INTERNAL STAFF NOTES</p>
          <div className="admin-notes-row">
            <textarea
              rows={2}
              value={adminNotes}
              onChange={e => setAdminNotes(e.target.value)}
              placeholder="Add internal studio, print check, or customer call remarks (not shown to customer)..."
            />
            <button type="button" className="btn outline" disabled={saving} onClick={saveStaffNotes}>
              {saving ? "SAVING..." : "SAVE NOTE"}
            </button>
          </div>
        </section>

        <section className="admin-order-card">
          <p className="eyebrow">4-ANGLE MOCKUPS &amp; ARTWORK FILES</p>
          {mockupCards.length > 0 || artworkUrl || d.customText ? (
            <div className="admin-custom-mockup-grid">
              {mockupCards.map(([label, url]) => (
                <div className="admin-custom-mockup-card" key={label}>
                  <a href={url} target="_blank" rel="noreferrer" title={`Open ${label}`}>
                    <img src={url} alt={label} />
                  </a>
                  <div className="admin-custom-mockup-meta">
                    <strong>{label}</strong>
                    <a href={url} target="_blank" rel="noreferrer" className="view-art-link">Open HD</a>
                  </div>
                </div>
              ))}
              {artworkUrl && (
                <div className="admin-custom-mockup-card">
                  <a href={artworkUrl} target="_blank" rel="noreferrer" title="Open Raw Artwork">
                    <img src={artworkUrl} alt="Uploaded Artwork" />
                  </a>
                  <div className="admin-custom-mockup-meta">
                    <strong>Uploaded Artwork</strong>
                    <a href={artworkUrl} target="_blank" rel="noreferrer" className="view-art-link">Download / View</a>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="admin-order-muted">
              {d.customText ? `Typography only: "${d.customText}"` : "No mockup images or uploaded artwork files attached to this design."}
            </p>
          )}
        </section>

        <p className="admin-order-note">
          Details are shown from the Custom Studio record saved by your store. Fields that were not submitted appear as “—”.
        </p>
        {payLinkDesign && (
          <AdminCustomPaymentLinkModal
            design={payLinkDesign}
            totalAmount={getDesignTotal(payLinkDesign)}
            api={api}
            notify={notify}
            onClose={() => setPayLinkDesign(null)}
            onSent={(updatedDoc) => applyUpdatedDesign(updatedDoc.customId || updatedDoc.id, updatedDoc)}
          />
        )}
      </section>
    );
  }

  const normalizedQuery = query.trim().toLowerCase();
  const statusOptions = [
    ["all", "All"],
    ["Pending Review", "Pending Review"],
    ["Confirmed on WhatsApp", "Confirmed"],
    ["In Production", "In Production"],
    ["Dispatched", "Dispatched"],
    ["Delivered", "Delivered"],
    ["Cancelled", "Cancelled"]
  ];
  const filteredDesigns = designs.filter(d => {
    if (filter !== "all" && normalizeDesignStatus(d.status).toLowerCase() !== filter.toLowerCase()) {
      return false;
    }
    if (!normalizedQuery) return true;
    const hay = [
      d.customId,
      d.id,
      d.color,
      d.customText,
      d.status,
      d.customer?.name,
      d.customer?.email,
      d.customer?.phone
    ].filter(Boolean).join(" ").toLowerCase();
    return hay.includes(normalizedQuery);
  });

  const totalDesignValue = filteredDesigns.reduce((s, d) => s + getDesignTotal(d), 0);
  const inProdCount = filteredDesigns.filter(d => normalizeDesignStatus(d.status).toLowerCase() === "in production").length;
  const deliveredCount = filteredDesigns.filter(d => normalizeDesignStatus(d.status).toLowerCase() === "delivered").length;
  const paidCount = filteredDesigns.filter(d => ["paid", "advance_paid"].includes(String(d.paymentStatus || "").toLowerCase())).length;

  const exportDesignsCsv = () => {
    const headers = ["Custom ID", "Customer", "Phone", "Email", "Color", "Sizes", "Quantity", "Placement", "Total", "Payment Status", "Status", "Submitted Date"];
    const rows = filteredDesigns.map(d => [
      d.customId || d.id,
      d.customer?.name || "Studio Customer",
      d.customer?.phone || "",
      d.customer?.email || "",
      d.color || "Off White",
      getDesignSizes(d),
      d.quantity || 1,
      d.placement || "front-center",
      getDesignTotal(d),
      formatDesignPayLabel(d.paymentStatus),
      d.status || "Pending Review",
      formatDate(d.createdAt)
    ]);
    downloadAdminCsv("enytm-custom-designs.csv", headers, rows);
    notify?.(`Exported ${filteredDesigns.length} custom designs to CSV.`);
  };

  return (
    <div className="admin-custom-designs-pane">
      <div className="admin-editor-head">
        <div>
          <p className="eyebrow">STUDIO ARCHIVE</p>
          <h2>Custom T-Shirt Orders ({filteredDesigns.length}{filteredDesigns.length !== designs.length ? ` of ${designs.length}` : ""})</h2>
          <p className="muted">
            Click any Custom ID to inspect full details, 4-angle mockups, tracking, and send email updates.
          </p>
        </div>
        <div className="admin-top-actions">
          <button type="button" className="btn outline" onClick={exportDesignsCsv} disabled={!filteredDesigns.length}>
            EXPORT CSV ({filteredDesigns.length})
          </button>
          <button type="button" className="btn outline" onClick={loadDesigns}>
            REFRESH
          </button>
        </div>
      </div>

      <div className="admin-toolbar">
        <input
          className="admin-search-input"
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search by Custom ID, customer name, phone, email, or color..."
        />
      </div>

      <div className="admin-filter-chips">
        {statusOptions.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`admin-chip ${filter === key ? "active" : ""}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="admin-ledger-strip">
        <div><span>SHOWING DESIGNS</span><strong>{filteredDesigns.length}</strong></div>
        <div><span>EST. DESIGN VALUE</span><strong className="val-gold">{money(totalDesignValue)}</strong></div>
        <div><span>IN PRODUCTION</span><strong>{inProdCount}</strong></div>
        <div><span>PAID</span><strong className="val-green">{paidCount}</strong></div>
        <div><span>DELIVERED</span><strong className="val-green">{deliveredCount}</strong></div>
      </div>

      {loading ? (
        <p className="admin-order-muted">Loading custom design orders...</p>
      ) : filteredDesigns.length === 0 ? (
        <div className="admin-empty-pane">
          <p className="admin-order-muted">{designs.length ? "No custom designs match your search." : "No custom designs submitted yet."}</p>
        </div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-designs-table">
            <thead>
              <tr>
                <th>CUSTOM ID · CLICK TO OPEN</th>
                <th>CUSTOMER</th>
                <th>DATE</th>
                <th>GARMENT &amp; SIZES</th>
                <th>PRINT SPEC</th>
                <th>ARTWORK / TEXT</th>
                <th>TOTAL</th>
                <th>PAYMENT</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredDesigns.map((d) => {
                const idVal = d.customId || d.id;
                const dateStr = d.createdAt ? new Date(d.createdAt).toLocaleDateString("en-IN") : "Recent";
                const isDouble = d.packageType === "double" || (d.sizes && d.sizes.length > 1);
                const sizesStr = getDesignSizes(d);
                const artworkUrl = d.uploadedDesign && d.uploadedDesign.dataUrl ? d.uploadedDesign.dataUrl : d.uploadedDesignUrl || null;
                const cust = d.customer || {};

                return (
                  <tr key={idVal}>
                    <td>
                      <button type="button" className="admin-order-link" onClick={() => openDesign(d)}>
                        {idVal}
                      </button>
                    </td>
                    <td>
                      <div className="admin-garment-cell">
                        <span className="cell-bold">{cust.name || "Studio Customer"}</span>
                        {cust.phone && <span className="cell-sub">{cust.phone}</span>}
                        {cust.email && <span className="cell-sub">{cust.email}</span>}
                      </div>
                    </td>
                    <td>{dateStr}</td>
                    <td>
                      <div className="admin-garment-cell">
                        <span className="cell-bold">{d.color || "Off White"}</span>
                        <span className="cell-sub">{isDouble ? "2 Tees" : `${d.quantity || 1} Tee`} (Size: {sizesStr})</span>
                      </div>
                    </td>
                    <td>
                      <div className="admin-print-cell">
                        <span className="placement-badge">{(d.placement || "Chest").toUpperCase()}</span>
                        <span className="cell-sub">Custom Print</span>
                      </div>
                    </td>
                    <td>
                      <div className="admin-artwork-mockups-wrap">
                        {d.mockupUrls && (d.mockupUrls.front || d.mockupUrls.back) ? (
                          <div className="admin-four-mockup-strip">
                            {d.mockupUrls.front && (
                              <a href={d.mockupUrls.front} target="_blank" rel="noreferrer" title="Front Mockup">
                                <img src={d.mockupUrls.front} alt="Front" className="mini-admin-art" />
                              </a>
                            )}
                            {d.mockupUrls.back && (
                              <a href={d.mockupUrls.back} target="_blank" rel="noreferrer" title="Back Mockup">
                                <img src={d.mockupUrls.back} alt="Back" className="mini-admin-art" />
                              </a>
                            )}
                            {d.mockupUrls.left && (
                              <a href={d.mockupUrls.left} target="_blank" rel="noreferrer" title="Left Sleeve">
                                <img src={d.mockupUrls.left} alt="Left" className="mini-admin-art" />
                              </a>
                            )}
                            {d.mockupUrls.right && (
                              <a href={d.mockupUrls.right} target="_blank" rel="noreferrer" title="Right Sleeve">
                                <img src={d.mockupUrls.right} alt="Right" className="mini-admin-art" />
                              </a>
                            )}
                          </div>
                        ) : artworkUrl ? (
                          <div className="artwork-preview-cell">
                            <img src={artworkUrl} alt="Artwork" className="mini-admin-art" />
                            <a href={artworkUrl} target="_blank" rel="noreferrer" className="view-art-link">
                              View Art
                            </a>
                          </div>
                        ) : d.customText ? (
                          <span className="text-design-preview">"{d.customText}"</span>
                        ) : (
                          <span className="cell-sub">Plain Garment</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <strong>{money(getDesignTotal(d))}</strong>
                    </td>
                    <td>
                      {(() => {
                        const pSt = String(d.paymentStatus || "pending").toLowerCase();
                        return (
                          <div style={{ display: "flex", flexDirection: "column", gap: "3px", alignItems: "flex-start" }}>
                            <span className={`admin-status-chip pay-${pSt}`}>
                              {formatDesignPayLabel(pSt)}
                            </span>
                            {Number(d.amountPaid || 0) > 0 ? (
                              <span className="cell-sub" style={{ color: "#4ade80" }}>Paid {money(d.amountPaid)}</span>
                            ) : d.paymentLinkSentAt ? (
                              <span className="cell-sub" style={{ color: "#e6c69c" }}>Link sent ({money(d.requestedPaymentAmount || getDesignTotal(d))})</span>
                            ) : null}
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      <select
                        className="admin-status-select"
                        value={normalizeDesignStatus(d.status)}
                        disabled={updatingId === idVal}
                        onChange={(e) => handleStatusChange(idVal, e.target.value)}
                      >
                        <option value="Pending Review">Pending Review</option>
                        <option value="Confirmed on WhatsApp">Confirmed on WhatsApp</option>
                        <option value="In Production">In Production</option>
                        <option value="Dispatched">Dispatched</option>
                        <option value="Delivered">Delivered</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </td>
                    <td>
                      <div className="admin-design-row-actions">
                        <button
                          type="button"
                          className="admin-design-action-btn"
                          onClick={() => openDesign(d)}
                          title="View full custom design details"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          className="admin-design-action-btn"
                          onClick={() => setPayLinkDesign(d)}
                          title="Confirm amount and email payment link"
                        >
                          Pay Link
                        </button>
                        <button
                          type="button"
                          className="admin-design-action-btn mail"
                          onClick={() => openDesign(d, true)}
                          title={cust.email ? `Send mail to ${cust.email}` : "Open mail composer"}
                        >
                          Mail
                        </button>
                        <a
                          href={`https://wa.me/${waTarget(cust.phone)}?text=${encodeURIComponent(`Hi${cust.name ? " " + cust.name : ""}! Regarding your ENYTM Custom Design ${idVal}: `)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="admin-wa-chat-btn"
                          title="Open WhatsApp chat for this order"
                        >
                          WhatsApp
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {payLinkDesign && (
        <AdminCustomPaymentLinkModal
          design={payLinkDesign}
          totalAmount={getDesignTotal(payLinkDesign)}
          api={api}
          notify={notify}
          onClose={() => setPayLinkDesign(null)}
          onSent={(updatedDoc) => applyUpdatedDesign(updatedDoc.customId || updatedDoc.id, updatedDoc)}
        />
      )}
    </div>
  );
}

function AdminOrders({ orders, reload, cancelledOnly = false, initialFilter = "all", focusOrderId = null, onClearFocus, notify }) {
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(initialFilter || "all");
  const [status, setStatus] = useState("confirmed");
  const [courier, setCourier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [refundStatus, setRefundStatus] = useState("completed");
  const [refundNote, setRefundNote] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [invoiceOrder, setInvoiceOrder] = useState(null);
  const [saving, setSaving] = useState(false);
  const [payBusy, setPayBusy] = useState(false);
  const [message, setMessage] = useState("");
  const money = value => formatAdminMoney(value);
  const date = value => value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
  const field = (label, value) => <div className="order-detail-field" key={label}><span>{label}</span><strong>{value || "—"}</strong></div>;
  const openOrder = order => {
    setSelected(order);
    setStatus(order.status || "confirmed");
    setCourier(order.tracking?.courier || "");
    setTrackingNumber(order.tracking?.trackingNumber || "");
    setTrackingUrl(order.tracking?.trackingUrl || "");
    setRefundStatus(order.refundStatus || "pending_manual_refund");
    setRefundNote(order.refundError || "");
    setAdminNotes(order.adminNotes || "");
    setMessage("");
  };
  useEffect(() => {
    if (focusOrderId && orders.length) {
      const target = orders.find(o => String(o.id) === String(focusOrderId) || String(o.receipt) === String(focusOrderId));
      if (target) openOrder(target);
    }
  }, [focusOrderId, orders]);
  const saveDelivery = async (nextStatus = status) => {
    if (!selected) return;
    setSaving(true); setMessage("");
    try {
      const updated = await api(`/admin/orders/${selected.id}/status`, { method: "PUT", body: JSON.stringify({ status: nextStatus, tracking: { courier: courier.trim(), trackingNumber: trackingNumber.trim(), trackingUrl: trackingUrl.trim() } }) });
      setSelected(updated); setStatus(updated.status || nextStatus); setCourier(updated.tracking?.courier || ""); setTrackingNumber(updated.tracking?.trackingNumber || ""); setTrackingUrl(updated.tracking?.trackingUrl || "");
      const okMsg = `Order updated to ${String(updated.status || nextStatus).replaceAll("_", " ")}.`;
      setMessage(okMsg);
      notify?.(okMsg);
      if (reload) await reload();
    } catch (e) { setMessage(e.message || "Could not update delivery details."); notify?.(e.message || "Update failed", "err"); }
    finally { setSaving(false); }
  };
  const markBalancePaid = async () => {
    if (!selected) return;
    setPayBusy(true); setMessage("");
    try {
      const updated = await api(`/admin/orders/${selected.id}/payment`, { method: "PUT", body: JSON.stringify({ action: "mark_balance_paid" }) });
      setSelected(updated);
      setMessage("Remaining balance marked as collected. Revenue & Paid totals updated.");
      notify?.("Remaining balance marked as paid.");
      if (reload) await reload();
    } catch (e) { setMessage(e.message || "Could not update payment status."); }
    finally { setPayBusy(false); }
  };
  const syncRazorpayPayment = async () => {
    if (!selected) return;
    setPayBusy(true); setMessage("");
    try {
      const updated = await api(`/admin/orders/${selected.id}/payment`, { method: "PUT", body: JSON.stringify({ action: "reconcile_payment" }) });
      setSelected(updated);
      setStatus(updated.status || "confirmed");
      setMessage("Captured Razorpay payment found and synced to this order.");
      notify?.("Razorpay payment synced.");
      if (reload) await reload();
    } catch (e) {
      const errMsg = e.message || "No captured payment found on Razorpay yet.";
      setMessage(errMsg);
      notify?.(errMsg, "err");
    } finally { setPayBusy(false); }
  };
  const saveRefundUpdate = async () => {
    if (!selected) return;
    setPayBusy(true); setMessage("");
    try {
      const updated = await api(`/admin/orders/${selected.id}/payment`, { method: "PUT", body: JSON.stringify({ action: "update_refund", refundStatus, refundNote }) });
      setSelected(updated);
      setRefundStatus(updated.refundStatus || refundStatus);
      setRefundNote(updated.refundError || "");
      setMessage("Refund record updated.");
      notify?.("Refund status saved.");
      if (reload) await reload();
    } catch (e) { setMessage(e.message || "Could not update refund record."); }
    finally { setPayBusy(false); }
  };
  const runRefundAction = async (actionName, successText) => {
    if (!selected) return;
    setPayBusy(true); setMessage("");
    try {
      const updated = await api(`/admin/orders/${selected.id}/payment`, { method: "PUT", body: JSON.stringify({ action: actionName }) });
      setSelected(updated);
      setRefundStatus(updated.refundStatus || refundStatus);
      setRefundNote(updated.refundError || "");
      const msg = updated.refundStatus === "pending_manual_refund" && updated.refundError
        ? `Refund notice: ${updated.refundError}`
        : successText;
      setMessage(msg);
      notify?.(msg, updated.refundStatus === "pending_manual_refund" ? "err" : "ok");
      if (reload) await reload();
    } catch (e) {
      setMessage(e.message || "Refund action failed.");
      notify?.(e.message || "Refund action failed.", "err");
    } finally { setPayBusy(false); }
  };
  const saveStaffNotes = async () => {
    if (!selected) return;
    setPayBusy(true);
    try {
      const updated = await api(`/admin/orders/${selected.id}/payment`, { method: "PUT", body: JSON.stringify({ action: "update_notes", notes: adminNotes }) });
      setSelected(updated);
      notify?.("Internal staff note saved.");
      if (reload) await reload();
    } catch (e) { notify?.(e.message || "Could not save note.", "err"); }
    finally { setPayBusy(false); }
  };
  const sendBalanceEmailLink = async () => {
    if (!selected) return;
    setPayBusy(true); setMessage("");
    try {
      await api(`/admin/orders/${selected.id}/payment`, { method: "PUT", body: JSON.stringify({ action: "send_balance_email" }) });
      setMessage("Remaining balance payment email (with website link) sent to the customer.");
      notify?.("Balance payment email sent.");
    } catch (e) { setMessage(e.message || "Could not send balance email."); notify?.(e.message || "Email failed", "err"); }
    finally { setPayBusy(false); }
  };
  const cancelByAdmin = async () => {
    if (!selected) return;
    if (!window.confirm(`Cancel order ${selected.receipt || selected.id}? It will move to the Cancelled Orders tab.`)) return;
    setPayBusy(true);
    try {
      await api(`/admin/orders/${selected.id}/payment`, { method: "PUT", body: JSON.stringify({ action: "cancel_order", reason: adminNotes || "Cancelled by admin" }) });
      notify?.(`Order ${selected.receipt || selected.id} moved to Cancelled Orders.`);
      setSelected(null);
      onClearFocus?.();
      if (reload) await reload();
    } catch (e) { notify?.(e.message || "Failed to cancel order.", "err"); }
    finally { setPayBusy(false); }
  };
  if (selected) {
    const order = selected;
    const customer = order.customer || {};
    const items = Array.isArray(order.items) ? order.items : [];
    const isCancelled = String(order.status || "").toLowerCase() === "cancelled";
    const paidAmount = getAdminOrderPaid(order);
    const balanceDue = getAdminOrderBalanceDue(order);
    const totalUnits = items.reduce((s, item) => s + (Number(item.qty) || 0), 0);
    const promoDiscount = Number(order.buy2Discount || 0);
    const couponDiscountVal = getOrderCouponDiscount(order);
    const otherDiscount = Math.max(0, Number(order.discount || 0) - promoDiscount - couponDiscountVal);
    const prepaidDiscount = Number(order.fullPaymentDiscount || 0);
    const codFeeVal = Number(order.codFee || 0);
    const shippingVal = Number(order.shipping || 0);
    const waPhone = formatAdminWaPhone(customer.phone);
    const stepStages = [
      ["confirmed", "Confirmed"],
      ["processing", "Processing"],
      ["packed", "Packed"],
      ["shipped", "Shipped"],
      ["out_for_delivery", "Out for Delivery"],
      ["delivered", "Delivered"]
    ];
    const currentStageIdx = stepStages.findIndex(([k]) => k === String(status || "").toLowerCase());
    const waReminderText = balanceDue > 0
      ? `Hi ${customer.name || "there"}, this is ENYTM APPARELS regarding Order ${order.receipt || order.id}. Your remaining balance is ₹${balanceDue.toLocaleString("en-IN")} (Paid: ₹${paidAmount.toLocaleString("en-IN")}). Let us know if you need any assistance!`
      : `Hi ${customer.name || "there"}, update from ENYTM APPARELS on Order ${order.receipt || order.id} (Status: ${String(order.status || "").replaceAll("_", " ")}).${order.tracking?.trackingNumber ? ` AWB: ${order.tracking.trackingNumber}` : ""}`;
    return <section className="admin-order-detail">
      <div className="admin-order-detail-head"><button className="btn outline" onClick={() => { setSelected(null); onClearFocus?.(); }}>← {cancelledOnly ? "BACK TO CANCELLED ORDERS" : "BACK TO ORDERS"}</button><div><p className="eyebrow">ORDER DETAILS</p><h2>{order.receipt || order.id}</h2><p className="admin-order-muted">Placed {date(order.createdAt)}{isCancelled && order.cancelledAt ? ` · Cancelled ${date(order.cancelledAt)}` : ""}</p></div><div className="admin-top-actions">{waPhone && <a className="btn outline" href={`https://wa.me/${waPhone}?text=${encodeURIComponent(waReminderText)}`} target="_blank" rel="noreferrer">{balanceDue > 0 ? "WHATSAPP BALANCE REMINDER" : "WHATSAPP CUSTOMER"}</a>}<button type="button" className="btn primary" onClick={() => setInvoiceOrder(order)}>GENERATE INVOICE</button></div></div>
      {invoiceOrder && (
        <AdminTaxInvoiceModal
          order={invoiceOrder}
          api={api}
          onClose={() => setInvoiceOrder(null)}
          onOrderUpdated={(updatedOrder) => {
            setInvoiceOrder(updatedOrder);
            if (selected && String(selected.id) === String(updatedOrder.id)) {
              setSelected(updatedOrder);
            }
            if (reload) reload();
          }}
        />
      )}
      <div className="admin-order-badges"><span>ORDER: {String(order.status || "unknown").replaceAll("_", " ")}</span><span>PAYMENT: {String(order.paymentStatus || "unknown").replaceAll("_", " ")}</span><span>PAID: {money(paidAmount)}</span>{!isCancelled && <span>DUE: {money(balanceDue)}</span>}{isCancelled && <span>REFUND: {String(order.refundStatus || "pending").replaceAll("_", " ")}</span>}</div>
      {!isCancelled && (
        <section className="admin-order-card">
          <p className="eyebrow">ONE-CLICK FULFILMENT STEPPER</p>
          <div className="admin-stepper-row">
            {stepStages.map(([key, label], idx) => {
              const isCurrent = key === String(order.status || "").toLowerCase();
              const isDone = currentStageIdx >= 0 && idx < currentStageIdx;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={saving}
                  className={`admin-step-btn ${isCurrent ? "current" : isDone ? "done" : ""}`}
                  onClick={() => { setStatus(key); saveDelivery(key); }}
                >
                  <small>{idx + 1}</small>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <section className="admin-order-card admin-revenue-card">
        <p className="eyebrow">REVENUE &amp; PAYMENT LEDGER</p>
        <div className="admin-revenue-strip">
          <div><span>ORDER TOTAL</span><strong>{money(order.total)}</strong></div>
          <div><span>PAID COLLECTED</span><strong className="val-green">{money(paidAmount)}</strong></div>
          <div><span>BALANCE DUE</span><strong className={balanceDue > 0 ? "val-amber" : ""}>{money(balanceDue)}</strong></div>
          <div><span>METHOD</span><strong>{order.paymentMethod === "cod" ? ((order.paymentPlan === "cod_advance" || Number(order.advancePaid || 0) > 0) ? "30% Advance (Online)" : "Cash on Delivery (COD)") : (order.paymentMethod || "Online")}</strong></div>
        </div>
        {!isCancelled && (balanceDue > 0 || (String(order.paymentStatus || "").toLowerCase() !== "paid" && Boolean(order.razorpayOrderId || order.razorpayOrderIds?.full || order.razorpayOrderIds?.advance || order.razorpayOrderIds?.balance))) && (
          <div className="admin-revenue-actions">
            {balanceDue > 0 && (
              <>
                <button type="button" className="btn primary" disabled={payBusy} onClick={markBalancePaid}>{payBusy ? "UPDATING..." : `MARK REMAINING BALANCE PAID (${money(balanceDue)})`}</button>
                <button type="button" className="btn outline" disabled={payBusy} onClick={sendBalanceEmailLink}>{payBusy ? "SENDING..." : "SEND PAYMENT EMAIL LINK"}</button>
              </>
            )}
            {String(order.paymentStatus || "").toLowerCase() !== "paid" && Boolean(order.razorpayOrderId || order.razorpayOrderIds?.full || order.razorpayOrderIds?.advance || order.razorpayOrderIds?.balance) && (
              <button type="button" className="btn outline" disabled={payBusy} onClick={syncRazorpayPayment}>{payBusy ? "CHECKING..." : "SYNC RAZORPAY PAYMENT"}</button>
            )}
          </div>
        )}
      </section>
      {isCancelled ? (
        <section className="admin-order-card admin-delivery-editor">
          <p className="eyebrow">CANCELLATION &amp; REFUND SUMMARY</p>
          <h3>Cancelled order record</h3>
          <div className="admin-order-fields">
            {field("Cancelled on", date(order.cancelledAt || order.updatedAt))}
            {field("Cancellation reason", order.cancellationReason || "Customer cancelled")}
            {field("Refund status", String(order.refundStatus || "pending").replaceAll("_", " "))}
            {field("Refund destination", order.refundDestination ? String(order.refundDestination).toUpperCase() : "—")}
            {field("Amount paid / refundable", money(order.refundedAmount || order.walletRefundAmount || paidAmount))}
            {order.refundIds?.length ? field("Razorpay refund IDs", order.refundIds.join(", ")) : null}
            {order.refundError ? field("Refund note", order.refundError) : null}
          </div>
          {paidAmount > 0 && !["completed", "wallet_credited"].includes(String(order.refundStatus || "").toLowerCase()) && (
            <div className="admin-revenue-actions" style={{ marginTop: 14, marginBottom: 14 }}>
              <button type="button" className="btn primary" disabled={payBusy} onClick={() => runRefundAction("retry_razorpay_refund", "Razorpay refund initiated / synced.")}>
                {payBusy ? "PROCESSING..." : `PROCESS RAZORPAY REFUND (${money(paidAmount)})`}
              </button>
              {order.refundIds?.length ? (
                <button type="button" className="btn outline" disabled={payBusy} onClick={() => runRefundAction("sync_refund", "Synced refund status from Razorpay.")}>
                  SYNC RAZORPAY STATUS
                </button>
              ) : null}
              <button type="button" className="btn outline" disabled={payBusy} onClick={() => runRefundAction("refund_to_wallet", "Refund credited to customer ENYTM wallet.")}>
                CREDIT CUSTOMER WALLET ({money(paidAmount)})
              </button>
            </div>
          )}
          <div className="admin-delivery-form">
            <label>UPDATE REFUND STATUS
              <select value={refundStatus} onChange={e => setRefundStatus(e.target.value)}>
                <option value="pending_manual_refund">Pending Manual Refund</option>
                <option value="initiated">Refund Initiated</option>
                <option value="completed">Refund Completed</option>
                <option value="wallet_credited">Wallet Credited</option>
                <option value="failed">Refund Failed</option>
              </select>
            </label>
            <label>REFUND NOTE / TRANSACTION REF<input value={refundNote} onChange={e => setRefundNote(e.target.value)} placeholder="Razorpay refund ID or note" /></label>
          </div>
          <button className="btn primary" disabled={payBusy} onClick={saveRefundUpdate}>{payBusy ? "SAVING..." : "SAVE REFUND STATUS"}</button>
          {message && <p className="admin-save-message">{message}</p>}
        </section>
      ) : (
        <section className="admin-order-card admin-delivery-editor"><p className="eyebrow">DELIVERY & CUSTOMER TRACKING</p><h3>Update order progress</h3><p className="admin-order-muted">Save changes here to update the status shown in the customer's order details. Add courier tracking details when available.</p>
          <div className="admin-delivery-form">
            <label>ORDER STATUS<select value={status} onChange={e => setStatus(e.target.value)}>{[["payment_pending", "Payment pending"], ["confirmed", "Order confirmed"], ["processing", "Processing"], ["packed", "Packed"], ["shipped", "Shipped"], ["out_for_delivery", "Out for delivery"], ["delivered", "Delivered"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>COURIER PARTNER<input value={courier} onChange={e => setCourier(e.target.value)} placeholder="e.g. Delhivery, Shiprocket" /></label>
            <label>TRACKING / AWB NUMBER<input value={trackingNumber} onChange={e => setTrackingNumber(e.target.value)} placeholder="Enter AWB or tracking number" /></label>
            <label>TRACKING URL<input type="url" value={trackingUrl} onChange={e => setTrackingUrl(e.target.value)} placeholder="https://courier-tracking-link" /></label>
          </div>
          <div className="admin-top-actions">
            <button className="btn primary" disabled={saving} onClick={() => saveDelivery(status)}>{saving ? "SAVING..." : "SAVE DELIVERY UPDATE"}</button>
            <button type="button" className="btn outline" disabled={payBusy} onClick={cancelByAdmin} style={{ borderColor: "#f87171", color: "#f87171" }}>CANCEL ORDER</button>
          </div>
          {message && <p className="admin-save-message">{message}</p>}
        </section>
      )}
      <div className="admin-order-detail-grid">
        <section className="admin-order-card"><p className="eyebrow">CUSTOMER & DELIVERY</p><h3>{customer.name || "Customer details unavailable"}</h3><div className="admin-order-fields">{field("Email", customer.email)}{field("Phone", customer.phone)}{field("Address", customer.address)}{field("City", customer.city)}{field("State", customer.state)}{field("PIN code", customer.pincode)}{field("Landmark", customer.landmark)}</div></section>
        <section className="admin-order-card"><p className="eyebrow">PAYMENT INFORMATION</p><div className="admin-order-fields">{field("Payment status", order.paymentStatus)}{field("Payment method", order.paymentMethod === "cod" ? ((order.paymentPlan === "cod_advance" || Number(order.advancePaid || 0) > 0) ? "30% Advance (Online)" : "Cash on Delivery (COD)") : order.paymentMethod)}{Number(order.codFee || 0) > 0 ? field("COD fee", money(order.codFee)) : null}{field("Advance paid", money(order.advancePaid))}{field("Balance paid", money(order.balancePaid))}{field("Payment ID", order.paymentId)}{field("Gateway order ID", order.razorpayOrderId)}{field("Order ID", order.receipt || order.id)}{field("Last updated", date(order.updatedAt))}</div></section>
      </div>
      <section className="admin-order-card">
        <p className="eyebrow">PRIVATE INTERNAL STAFF NOTES</p>
        <div className="admin-notes-row">
          <textarea rows={2} value={adminNotes} onChange={e => setAdminNotes(e.target.value)} placeholder="Add internal fulfilment, customer call, or courier remarks (not shown to customer)..." />
          <button type="button" className="btn outline" disabled={payBusy} onClick={saveStaffNotes}>{payBusy ? "SAVING..." : "SAVE NOTE"}</button>
        </div>
      </section>
      <section className="admin-order-card admin-order-items"><p className="eyebrow">ITEMS IN THIS ORDER</p><div className="admin-order-item-list">{items.length ? items.map((item, i) => <div className="admin-order-item" key={`${item.productId || item.name}-${i}`}><div className="admin-order-item-image">{item.image ? <img src={normalizeImageUrl(item.image) || item.image} alt={item.name || "Ordered product"} /> : <span>ENYTM</span>}</div><div className="admin-order-item-name"><strong>{item.name || "Product"}</strong><span>{item.category || "Apparel"}{item.size ? ` · Size ${item.size}` : ""}{item.color ? ` · ${item.color}` : ""}</span><small>Qty: {Number(item.qty || 1)}</small></div><div className="admin-order-item-price"><span>{money(item.price)} each</span><strong>{money(Number(item.price || 0) * Number(item.qty || 1))}</strong></div></div>) : <p className="admin-order-muted">No product line items were saved with this order.</p>}</div>
        <div className="admin-order-totals">
          {field("Subtotal", money(order.subtotal))}
          {promoDiscount > 0 ? field(`Promotional Discount (${totalUnits >= 3 ? "Buy 3 · 15% Off" : totalUnits >= 2 ? "Buy 2 · 10% Off" : "Volume Offer"})`, <span className="discount-green">−{money(promoDiscount)}</span>) : null}
          {couponDiscountVal > 0 ? field(`Coupon (${order.couponCode || "Applied"})`, <span className="discount-green">−{money(couponDiscountVal)}</span>) : null}
          {otherDiscount > 0 ? field("Discount", <span className="discount-green">−{money(otherDiscount)}</span>) : null}
          {prepaidDiscount > 0 ? field("Online Payment Discount (5% Off)", <span className="discount-green">−{money(prepaidDiscount)}</span>) : null}
          {codFeeVal > 0 ? field("COD Handling Fee", <span style={{ color: "#e6c69c" }}>+{money(codFeeVal)}</span>) : null}
          {field("Shipping", shippingVal > 0 ? money(shippingVal) : <span className="discount-green">Free</span>)}
          {field("Order total", money(order.total))}
        </div></section>
      <p className="admin-order-note">Details are shown from the order record saved by your store. Fields that were not collected at checkout appear as “—”.</p>
    </section>;
  }
  const normalizedSearch = search.trim().toLowerCase();
  const filterOptions = cancelledOnly
    ? [["all", "All"], ["completed", "Completed"], ["wallet_credited", "Wallet Credited"], ["initiated", "Initiated"], ["pending_manual_refund", "Pending Refund"]]
    : [["all", "All"], ["paid", "Fully Paid"], ["partial", "Balance Due"], ["confirmed", "Confirmed"], ["processing", "Processing"], ["packed", "Packed"], ["shipped", "Shipped"], ["delivered", "Delivered"], ["payment_pending", "Payment Pending"]];
  const filteredOrders = orders.filter(order => {
    const st = String(order.status || "").toLowerCase();
    const ps = String(order.paymentStatus || "").toLowerCase();
    const rs = String(order.refundStatus || "").toLowerCase();
    const paid = getAdminOrderPaid(order);
    const due = getAdminOrderBalanceDue(order);
    if (filter !== "all") {
      if (cancelledOnly) {
        if (rs !== filter) return false;
      } else if (filter === "paid") {
        if (!(ps === "paid" || (paid > 0 && due === 0))) return false;
      } else if (filter === "partial") {
        if (!(paid > 0 && due > 0)) return false;
      } else if (st !== filter) {
        return false;
      }
    }
    if (!normalizedSearch) return true;
    const hay = [
      order.receipt,
      order.id,
      order.customer?.name,
      order.customer?.phone,
      order.customer?.email,
      order.paymentId,
      st,
      ps
    ].filter(Boolean).join(" ").toLowerCase();
    return hay.includes(normalizedSearch);
  });
  const totalValueSum = filteredOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const totalPaidSum = filteredOrders.reduce((s, o) => s + getAdminOrderPaid(o), 0);
  const totalDueSum = filteredOrders.reduce((s, o) => s + getAdminOrderBalanceDue(o), 0);
  const totalRefundSum = filteredOrders.reduce((s, o) => s + Math.max(0, Number(o.walletRefundAmount || 0) || getAdminOrderPaid(o)), 0);
  const exportOrdersCsv = () => {
    const headers = cancelledOnly
      ? ["Order ID", "Customer", "Phone", "Email", "Order Total", "Refundable Amount", "Refund Status", "Destination", "Cancelled On"]
      : ["Order ID", "Customer", "Phone", "Email", "Order Total", "Paid Amount", "Balance Due", "Payment Method", "Payment Status", "Order Status", "Placed Date"];
    const rows = filteredOrders.map(o => {
      const paid = getAdminOrderPaid(o);
      const due = getAdminOrderBalanceDue(o);
      const refAmt = Math.max(0, Number(o.walletRefundAmount || 0) || paid);
      return cancelledOnly
        ? [o.receipt || o.id, o.customer?.name, o.customer?.phone, o.customer?.email, o.total, refAmt, o.refundStatus, o.refundDestination, date(o.cancelledAt || o.updatedAt || o.createdAt)]
        : [o.receipt || o.id, o.customer?.name, o.customer?.phone, o.customer?.email, o.total, paid, due, o.paymentMethod === "cod" ? ((o.paymentPlan === "cod_advance" || Number(o.advancePaid || 0) > 0) ? "30% Advance" : "Cash on Delivery") : o.paymentMethod, o.paymentStatus, o.status, date(o.createdAt)];
    });
    downloadAdminCsv(cancelledOnly ? "enytm-cancelled-orders.csv" : "enytm-orders.csv", headers, rows);
    notify?.(`Exported ${filteredOrders.length} orders to CSV.`);
  };

  return (
    <div className="admin-orders-pane">
      <div className="admin-toolbar">
        <input
          className="admin-search-input"
          type="search"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search orders by Order ID, customer name, phone, email, or payment ID..."
        />
        <button type="button" className="btn outline" onClick={exportOrdersCsv} disabled={!filteredOrders.length}>
          EXPORT CSV ({filteredOrders.length})
        </button>
      </div>
      <div className="admin-filter-chips" style={{ marginBottom: 16 }}>
        {filterOptions.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`admin-chip ${filter === key ? "active" : ""}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="admin-ledger-strip">
        <div><span>SHOWING ORDERS</span><strong>{filteredOrders.length}</strong></div>
        <div><span>ORDER VALUE</span><strong>{money(totalValueSum)}</strong></div>
        <div><span>{cancelledOnly ? "TOTAL REFUNDABLE" : "PAID COLLECTED"}</span><strong className={cancelledOnly ? "val-red" : "val-green"}>{money(cancelledOnly ? totalRefundSum : totalPaidSum)}</strong></div>
        {!cancelledOnly && <div><span>BALANCE PENDING</span><strong className={totalDueSum > 0 ? "val-amber" : ""}>{money(totalDueSum)}</strong></div>}
      </div>

      <div className="admin-table-wrap admin-orders-table">
        <table>
          <thead>
            <tr>
              {(cancelledOnly
                ? ["ORDER ID · CLICK TO OPEN", "CUSTOMER", "PHONE", "ORDER TOTAL", "REFUND AMOUNT", "REFUND STATUS", "DESTINATION", "CANCELLED ON", "INVOICE"]
                : ["ORDER ID · CLICK TO OPEN", "CUSTOMER", "PHONE", "ORDER TOTAL", "PAID AMOUNT", "BALANCE DUE", "PAYMENT", "ORDER STATUS", "DATE", "CONTACT", "INVOICE"]
              ).map(h => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {filteredOrders.map(order => {
              const paid = getAdminOrderPaid(order);
              const due = getAdminOrderBalanceDue(order);
              const refAmt = Math.max(0, Number(order.walletRefundAmount || 0) || paid);
              const payStatus = String(order.paymentStatus || "—").toLowerCase();
              const ordStatus = String(order.status || "—").toLowerCase();
              const waPhone = formatAdminWaPhone(order.customer?.phone);
              return (
                <tr key={order.id || order.receipt}>
                  <td><button className="admin-order-link" onClick={() => openOrder(order)}>{order.receipt || order.id}</button></td>
                  <td>{order.customer?.name || "—"}</td>
                  <td>{order.customer?.phone || "—"}</td>
                  <td>{money(order.total)}</td>
                  <td className={cancelledOnly ? "val-red" : "val-green"}>{money(cancelledOnly ? refAmt : paid)}</td>
                  {cancelledOnly ? (
                    <>
                      <td><span className="admin-status-chip">{String(order.refundStatus || "pending").replaceAll("_", " ")}</span></td>
                      <td>{order.refundDestination ? String(order.refundDestination).toUpperCase() : "—"}</td>
                      <td>{date(order.cancelledAt || order.updatedAt || order.createdAt)}</td>
                      <td>
                        <button
                          type="button"
                          className="admin-design-action-btn"
                          onClick={() => setInvoiceOrder(order)}
                          title={order.invoiceNumber ? `Invoice ${order.invoiceNumber}` : "Generate GST Tax Invoice"}
                        >
                          {order.invoiceNumber ? "Invoice" : "Generate"}
                        </button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className={due > 0 ? "val-amber" : "admin-muted-cell"}>{money(due)}</td>
                      <td><span className={`admin-status-chip pay-${payStatus}`}>{payStatus.replaceAll("_", " ")}</span></td>
                      <td><span className={`admin-status-chip st-${ordStatus}`}>{ordStatus.replaceAll("_", " ")}</span></td>
                      <td>{date(order.createdAt)}</td>
                      <td>
                        {waPhone ? (
                          <a
                            className="admin-wa-chat-btn"
                            href={`https://wa.me/${waPhone}?text=${encodeURIComponent(`Hi ${order.customer?.name || ""}! Regarding ENYTM Order ${order.receipt || order.id}: `)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            WhatsApp
                          </a>
                        ) : "—"}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="admin-design-action-btn"
                          onClick={() => setInvoiceOrder(order)}
                          title={order.invoiceNumber ? `Invoice ${order.invoiceNumber}` : "Generate GST Tax Invoice"}
                        >
                          {order.invoiceNumber ? "Invoice" : "Generate"}
                        </button>
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!filteredOrders.length && <p className="admin-order-muted" style={{ padding: 18 }}>{cancelledOnly ? "No cancelled orders match your filters." : "No orders match your filters."}</p>}
      </div>
      {invoiceOrder && (
        <AdminTaxInvoiceModal
          order={invoiceOrder}
          api={api}
          onClose={() => setInvoiceOrder(null)}
          onOrderUpdated={(updatedOrder) => {
            setInvoiceOrder(updatedOrder);
            if (reload) reload();
          }}
        />
      )}
    </div>
  );
}

function AdminCustomers({ customers, orders, notify }) {
  const [search, setSearch] = useState("");
  const normalized = search.trim().toLowerCase();
  const rows = customers
    .map(c => {
      const custEmail = String(c.email || "").trim().toLowerCase();
      const custOrders = orders.filter(o => {
        const matchUser = o.userId && c.id && String(o.userId) === String(c.id);
        const matchEmail = custEmail && String(o.customer?.email || "").trim().toLowerCase() === custEmail;
        return (matchUser || matchEmail) && String(o.status || "").toLowerCase() !== "cancelled";
      });
      const totalPaid = custOrders.reduce((s, o) => s + getAdminOrderPaid(o), 0);
      return { ...c, orderCount: custOrders.length, totalPaid };
    })
    .filter(c => {
      if (!normalized) return true;
      return [c.name, c.email, c.phone].filter(Boolean).join(" ").toLowerCase().includes(normalized);
    });
  const exportCustomersCsv = () => {
    downloadAdminCsv(
      "enytm-customers.csv",
      ["Name", "Email", "Phone", "Orders", "Total Paid", "Wallet Balance", "Joined Date", "WhatsApp Opt-In", "Email Opt-In"],
      rows.map(c => [c.name, c.email, c.phone, c.orderCount, c.totalPaid, Number(c.walletBalance || 0), c.createdAt ? new Date(c.createdAt).toLocaleDateString("en-IN") : "", c.whatsappOptIn !== false ? "ON" : "OFF", c.emailOptIn !== false ? "ON" : "OFF"])
    );
    notify?.(`Exported ${rows.length} customers to CSV.`);
  };

  return (
    <div className="admin-customers-pane">
      <div className="admin-toolbar">
        <input
          className="admin-search-input"
          type="search"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search customers by name, email, or phone..."
        />
        <span className="admin-count-pill">{rows.length} CUSTOMERS</span>
        <button type="button" className="btn outline" onClick={exportCustomersCsv} disabled={!rows.length}>EXPORT CSV</button>
      </div>
      <div className="admin-table-wrap">
        <table>
          <thead>
            <tr>
              <th>NAME</th>
              <th>EMAIL</th>
              <th>PHONE</th>
              <th>ORDERS</th>
              <th>TOTAL PAID</th>
              <th>WALLET</th>
              <th>CREATED</th>
              <th>WHATSAPP</th>
              <th>EMAIL</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(c => (
              <tr key={c.id || c.email}>
                <td><strong>{c.name || "—"}</strong></td>
                <td>{c.email || "—"}</td>
                <td>{c.phone || "—"}</td>
                <td>{c.orderCount}</td>
                <td className="val-green">{formatAdminMoney(c.totalPaid)}</td>
                <td className={Number(c.walletBalance || 0) > 0 ? "val-gold" : "admin-muted-cell"}>{formatAdminMoney(c.walletBalance || 0)}</td>
                <td>{c.createdAt ? new Date(c.createdAt).toLocaleDateString("en-IN") : "—"}</td>
                <td><span className={`admin-status-chip ${c.whatsappOptIn !== false ? "pay-paid" : ""}`}>{c.whatsappOptIn !== false ? "ON" : "OFF"}</span></td>
                <td><span className={`admin-status-chip ${c.emailOptIn !== false ? "pay-paid" : ""}`}>{c.emailOptIn !== false ? "ON" : "OFF"}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="admin-order-muted" style={{ padding: 18 }}>No matching customers found.</p>}
      </div>
    </div>
  );
}

function AdminTable({ headers, rows }) { return <div className="admin-table-wrap"><table><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div> }
function AdminMediaUpload({ fieldKey, label, hint, value, onUploaded, video = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [urlInput, setUrlInput] = useState(value || "");
  const [gdriveDetected, setGdriveDetected] = useState(false);

  useEffect(() => {
    setUrlInput(value || "");
    const isGDrive = /drive\.google\.com/i.test(value || "");
    setGdriveDetected(isGDrive && typeof value === "string" && value.includes("googleusercontent.com/d/"));
  }, [value]);

  const handleUrlChange = (val) => {
    setUrlInput(val);
    setError("");
    if (!val.trim()) {
      onUploaded("");
      setGdriveDetected(false);
      return;
    }
    const isGDrive = /drive\.google\.com/i.test(val);
    const normalized = normalizeImageUrl(val);
    const converted = isGDrive && normalized.startsWith("https://lh3.googleusercontent.com/d/");
    setGdriveDetected(converted);
    onUploaded(normalized);
  };

  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append(video ? "video" : "image", file);
      const result = await api(video ? "/admin/upload-video" : "/admin/upload-image", { method: "POST", body: form });
      onUploaded(result.url);
      setUrlInput(result.url);
      setGdriveDetected(false);
    } catch (e) {
      setError(e.message || "Upload failed. You can also paste an image link directly above.");
    } finally {
      setBusy(false);
    }
  };

  const displaySrc = normalizeImageUrl(value);

  return (
    <div className="admin-media-upload">
      <div className="admin-media-preview">
        {displaySrc ? (
          video ? (
            <video src={displaySrc} controls />
          ) : (
            <img
              src={displaySrc}
              alt={label}
              referrerPolicy="no-referrer"
              onError={(e) => {
                const src = e.currentTarget.src;
                if (src.includes("googleusercontent.com/d/")) {
                  const id = src.split("/d/")[1]?.split("=")[0];
                  if (id && !e.currentTarget.dataset.retried) {
                    e.currentTarget.dataset.retried = "1";
                    e.currentTarget.src = `https://drive.google.com/thumbnail?id=${id}&sz=w1000`;
                    return;
                  }
                }
                e.currentTarget.style.opacity = "0.3";
              }}
            />
          )
        ) : (
          <div className="admin-media-empty">
            <Package size={23} />
            <span>{video ? "VIDEO" : "IMAGE"}</span>
          </div>
        )}
      </div>
      <div className="admin-media-meta">
        <strong>{label}</strong>
        <small>{hint}</small>

        <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "5px" }}>
          <input
            type="text"
            placeholder={video ? "Paste video link (MP4, Cloudinary, etc.)" : "Paste Google Drive link or Image URL"}
            value={urlInput}
            onChange={(e) => handleUrlChange(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "8px 10px",
              background: "#161616",
              border: "1px solid #333",
              color: "#f5f5f2",
              fontSize: "11px",
              fontFamily: "inherit"
            }}
          />
          {gdriveDetected && (
            <small style={{ color: "#4ade80", fontSize: "10px", fontWeight: "600" }}>
              ✓ Google Drive link converted to direct image
            </small>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginTop: "2px" }}>
          <label className="admin-upload-button" style={{ margin: 0 }}>
            {busy ? "UPLOADING..." : value ? "OR CHOOSE FILE" : "OR CHOOSE FILE"}
            <input
              type="file"
              accept={video ? "video/mp4,video/webm,video/quicktime" : "image/jpeg,image/png,image/webp"}
              disabled={busy}
              onChange={(e) => {
                upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {value && (
            <button
              type="button"
              className="admin-media-remove"
              onClick={() => {
                onUploaded("");
                setUrlInput("");
                setGdriveDetected(false);
              }}
            >
              REMOVE
            </button>
          )}
        </div>
        {error && <small className="admin-media-error">{error}</small>}
      </div>
    </div>
  );
}
function toLocalDateTimeInput(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIsoOrEmpty(value) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

function AdminDateTimeField({ label, value, onChange, min }) {
  const inputRef = useRef(null);
  const openPicker = () => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    try {
      if (typeof el.showPicker === "function") el.showPicker();
    } catch {
      // Ignore if browser blocks showPicker outside a user gesture
    }
  };
  return (
    <div className="admin-product-field">
      <div className="admin-datetime-head">
        <span>{label}</span>
        {value && (
          <button type="button" className="admin-datetime-clear" onClick={() => onChange("")}>
            CLEAR
          </button>
        )}
      </div>
      <div className="admin-datetime-wrap">
        <input
          ref={inputRef}
          type="datetime-local"
          value={value}
          min={min || undefined}
          onChange={(e) => onChange(e.target.value)}
          onClick={(e) => {
            if (!e.currentTarget.value) openPicker();
          }}
        />
      </div>
    </div>
  );
}

function AdminCoupons({ products }) {
  const empty = { code: "", title: "", discountType: "percentage", discountValue: 10, maxDiscount: 0, minOrderValue: 0, usageLimit: 0, perCustomerLimit: 1, startsAt: "", expiresAt: "", categories: [], productIds: [], active: true };
  const [coupon, setCoupon] = useState(empty); const [list, setList] = useState([]); const [editing, setEditing] = useState(null); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const load = async () => { try { setList(await api("/admin/coupons")) } catch (e) { setMessage(e.message || "Could not load coupons.") } };
  useEffect(() => { load() }, []);
  const save = async () => {
    setMessage("");
    const startsAtIso = toIsoOrEmpty(coupon.startsAt);
    const expiresAtIso = toIsoOrEmpty(coupon.expiresAt);
    if (coupon.startsAt && !startsAtIso) {
      setMessage("Please enter a valid start date and time.");
      return;
    }
    if (coupon.expiresAt && !expiresAtIso) {
      setMessage("Please enter a valid expiry date and time.");
      return;
    }
    if (startsAtIso && expiresAtIso && new Date(expiresAtIso).getTime() <= new Date(startsAtIso).getTime()) {
      setMessage("Expiry date and time must be after start date and time.");
      return;
    }
    setBusy(true);
    try {
      await api("/admin/coupons", {
        method: "POST",
        body: JSON.stringify({
          ...coupon,
          id: editing || undefined,
          code: coupon.code.toUpperCase(),
          startsAt: startsAtIso,
          expiresAt: expiresAtIso
        })
      });
      setCoupon(empty);
      setEditing(null);
      setMessage("Coupon saved.");
      await load();
    } catch (e) {
      setMessage(e.message || "Could not save coupon.");
    } finally {
      setBusy(false);
    }
  };
  const edit = c => { setEditing(c.id); setCoupon({ ...empty, ...c, startsAt: toLocalDateTimeInput(c.startsAt), expiresAt: toLocalDateTimeInput(c.expiresAt) }); setMessage("") };
  const remove = async c => { if (!window.confirm(`Delete coupon ${c.code}?`)) return; try { await api(`/admin/coupons/${c.id}`, { method: "DELETE" }); await load() } catch (e) { setMessage(e.message || "Could not delete coupon.") } };
  const toggleCategory = (value, checked) => setCoupon(c => ({ ...c, categories: checked ? [...c.categories, value] : c.categories.filter(x => x !== value) }));
  return <div className="admin-coupons"><section className="admin-product-editor"><div className="admin-editor-head"><div><p className="eyebrow">{editing ? "EDIT COUPON" : "PROMOTIONS"}</p><h2>{editing ? "Update coupon" : "Create a coupon code"}</h2><p className="muted">Build seasonal offers, influencer codes and customer promotions without editing code.</p></div>{editing && <button className="admin-text-btn" onClick={() => { setEditing(null); setCoupon(empty) }}>CANCEL</button>}</div><div className="admin-product-form">
    <label className="admin-product-field"><span>COUPON CODE</span><input value={coupon.code} placeholder="DIWALI20" onChange={e => setCoupon(c => ({ ...c, code: e.target.value.toUpperCase().replace(/\s/g, "") }))} /></label>
    <label className="admin-product-field"><span>CAMPAIGN / CREATOR NAME</span><input value={coupon.title} placeholder="Diwali campaign or creator name" onChange={e => setCoupon(c => ({ ...c, title: e.target.value }))} /></label>
    <label className="admin-product-field"><span>DISCOUNT TYPE</span><select value={coupon.discountType} onChange={e => setCoupon(c => ({ ...c, discountType: e.target.value }))}><option value="percentage">Percentage (%)</option><option value="fixed">Fixed amount (₹)</option></select></label>
    <label className="admin-product-field"><span>DISCOUNT VALUE</span><input type="number" min="1" max={coupon.discountType === "percentage" ? 100 : undefined} value={coupon.discountValue} onChange={e => setCoupon(c => ({ ...c, discountValue: e.target.value }))} /></label>
    <label className="admin-product-field"><span>MAX DISCOUNT (₹, 0 = NONE)</span><input type="number" min="0" value={coupon.maxDiscount} onChange={e => setCoupon(c => ({ ...c, maxDiscount: e.target.value }))} disabled={coupon.discountType === "fixed"} /></label>
    <label className="admin-product-field"><span>MINIMUM ORDER VALUE (₹)</span><input type="number" min="0" value={coupon.minOrderValue} onChange={e => setCoupon(c => ({ ...c, minOrderValue: e.target.value }))} /></label>
    <label className="admin-product-field"><span>TOTAL USAGE LIMIT (0 = UNLIMITED)</span><input type="number" min="0" value={coupon.usageLimit} onChange={e => setCoupon(c => ({ ...c, usageLimit: e.target.value }))} /></label>
    <label className="admin-product-field"><span>PER CUSTOMER LIMIT (0 = UNLIMITED)</span><input type="number" min="0" value={coupon.perCustomerLimit} onChange={e => setCoupon(c => ({ ...c, perCustomerLimit: e.target.value }))} /></label>
    <AdminDateTimeField label="START DATE / TIME" value={coupon.startsAt} onChange={(val) => setCoupon(c => ({ ...c, startsAt: val }))} />
    <AdminDateTimeField label="EXPIRY DATE / TIME" value={coupon.expiresAt} min={coupon.startsAt} onChange={(val) => setCoupon(c => ({ ...c, expiresAt: val }))} />
    <div className="admin-product-field admin-product-wide"><span>APPLIES TO CATEGORIES (NONE = ALL)</span><div className="admin-coupon-checks">{Array.from(new Set(["Oversized", "Polos", "Hoodies", "Sweatshirts", "Lowers", ...(products || []).map(x => x.category).filter(Boolean)])).map(cat => <label key={cat}><input type="checkbox" checked={coupon.categories.includes(cat)} onChange={e => toggleCategory(cat, e.target.checked)} />{cat}</label>)}</div></div>
    <div className="admin-product-field admin-product-wide"><span>SPECIFIC PRODUCTS (NONE = ALL)</span><select multiple value={coupon.productIds.map(String)} onChange={e => setCoupon(c => ({ ...c, productIds: [...e.target.selectedOptions].map(o => Number(o.value)) }))}>{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
    <label className="admin-coupon-active admin-product-wide"><input type="checkbox" checked={coupon.active} onChange={e => setCoupon(c => ({ ...c, active: e.target.checked }))} /> Coupon is active and can be used at checkout</label>
  </div><div className="admin-editor-actions"><button className="btn primary" disabled={busy} onClick={save}>{busy ? "SAVING..." : editing ? "SAVE COUPON" : "CREATE COUPON"}</button>{editing && <button className="btn outline" onClick={() => { setEditing(null); setCoupon(empty) }}>CANCEL</button>}</div>{message && <div className="admin-save-message">{message}</div>}</section>
    <div className="admin-product-list-head"><div><p className="eyebrow">CAMPAIGN LIBRARY</p><h2>{list.length} COUPONS</h2></div></div><div className="admin-table-wrap"><table><thead><tr>{["CODE", "CAMPAIGN", "OFFER", "USAGE", "VALID UNTIL", "STATUS", "ACTIONS"].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{list.map(c => <tr key={c.id}><td><strong>{c.code}</strong></td><td>{c.title || "—"}</td><td>{c.discountType === "fixed" ? `₹${c.discountValue} off` : `${c.discountValue}% off`}{c.maxDiscount > 0 && c.discountType === "percentage" ? ` (max ₹${c.maxDiscount})` : ""}</td><td>{c.usageCount || 0}{c.usageLimit ? ` / ${c.usageLimit}` : " / ∞"}</td><td>{c.expiresAt ? new Date(c.expiresAt).toLocaleString("en-IN") : "No expiry"}</td><td>{c.active ? "ACTIVE" : "INACTIVE"}</td><td><div className="admin-actions"><button className="admin-icon-btn" title="Edit" onClick={() => edit(c)}><Pencil size={17} /></button><button className="admin-icon-btn admin-delete-icon" title="Delete" onClick={() => remove(c)}><Trash2 size={17} /></button></div></td></tr>)}</tbody></table>{!list.length && <p className="admin-order-muted">No coupons yet. Create your first campaign above.</p>}</div></div>
}
function AdminProducts({ products, reload }) {
  const defaultSizes = ["S", "M", "L", "XL", "XXL"];
  const defaultSizeStock = { S: 5, M: 5, L: 5, XL: 5, XXL: 0 };
  const empty = {
    name: "",
    category: "Oversized",
    price: 999,
    oldPrice: 1199,
    hsnCode: "",
    stock: 20,
    description: "",
    configType: "multi",
    colorVariants: [createEmptyVariant(0, 0)],
    sizes: defaultSizes,
    sizeStock: defaultSizeStock,
  };

  const [p, setP] = useState(empty);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [isAddingNewCategory, setIsAddingNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [expandedProductIds, setExpandedProductIds] = useState({});
  const [adminSearch, setAdminSearch] = useState("");
  const [adminCategoryFilter, setAdminCategoryFilter] = useState("all");

  const availableCategories = useMemo(() => {
    const list = ["Oversized", "Polos", "Hoodies", "Sweatshirts", "Lowers"];
    const set = new Set(list);
    (products || []).forEach(prod => {
      if (prod.category && typeof prod.category === "string" && prod.category.trim()) {
        set.add(prod.category.trim());
      }
    });
    if (p.category && typeof p.category === "string" && p.category.trim()) {
      set.add(p.category.trim());
    }
    return Array.from(set);
  }, [products, p.category]);

  const toggleExpand = (productId) => {
    const key = String(productId);
    setExpandedProductIds(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const startEdit = (product) => {
    setEditing(product.id);
    setIsAddingNewCategory(false);
    setNewCategoryName("");
    const normalized = normalizeProduct(product);
    setP({
      ...empty,
      ...normalized
    });
    setMessage("");
    window.scrollTo({ top: 300, behavior: "smooth" });
  };

  const cancel = () => {
    setEditing(null);
    setIsAddingNewCategory(false);
    setNewCategoryName("");
    setP({ ...empty });
    setMessage("");
  };

  const trimmedCurrentName = (p.name || "").trim().toLowerCase();
  const isDuplicateName = Boolean(
    trimmedCurrentName &&
    (products || []).some(
      (prod) =>
        (!editing || String(prod.id) !== String(editing)) &&
        String(prod.name || "").trim().toLowerCase() === trimmedCurrentName
    )
  );

  const save = async () => {
    const trimmedName = p.name.trim();
    if (!trimmedName) {
      setMessage("Product name is required.");
      return;
    }

    if (isDuplicateName) {
      setMessage(`A product named "${trimmedName}" already exists. Product names must be unique.`);
      return;
    }

    const finalCategory = (isAddingNewCategory && newCategoryName.trim())
      ? newCategoryName.trim()
      : (p.category || availableCategories[0] || "Oversized");

    const normalized = normalizeProduct({
      ...p,
      name: trimmedName,
      category: finalCategory,
      price: Number(p.price),
      oldPrice: Number(p.oldPrice || 0),
      hsnCode: String(p.hsnCode || "").trim()
    });

    if (!normalized.colorVariants || normalized.colorVariants.length === 0) {
      setMessage("At least one active color variant is required.");
      return;
    }
    const invalidColor = normalized.colorVariants.find(v => !v.colorName || !v.colorHex);
    if (invalidColor) {
      setMessage("Every color variant must have a valid name and HEX color code.");
      return;
    }
    const missingCover = normalized.colorVariants.find(v => !v.primaryImage && (!v.images || !v.images[0]));
    if (missingCover) {
      setMessage(`Color variant "${missingCover.colorName}" must have a primary cover photo.`);
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      if (editing) {
        await api(`/admin/products/${editing}`, {
          method: "PUT",
          body: JSON.stringify(normalized),
        });
      } else {
        await api("/admin/products", {
          method: "POST",
          body: JSON.stringify(normalized),
        });
      }

      setMessage(editing ? "Product updated successfully." : "Product added successfully.");
      setEditing(null);
      setIsAddingNewCategory(false);
      setNewCategoryName("");
      setP({ ...empty });

      await reload();
    } catch (e) {
      setMessage(e.message || "Could not save product.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (product) => {
    if (
      !window.confirm(
        `Delete "${product.name}"?`
      )
    ) {
      return;
    }

    try {
      await api(
        `/admin/products/${product.id}`,
        {
          method: "DELETE",
        }
      );

      await reload();
    } catch (e) {
      setMessage(
        e.message ||
        "Could not delete product."
      );
    }
  };

  const field = (
    key,
    label,
    type = "text"
  ) => (
    <label className="admin-product-field">
      <span>{label}</span>

      <input
        type={type}
        value={p[key] ?? ""}
        onChange={(e) =>
          setP({
            ...p,
            [key]: e.target.value,
          })
        }
      />
    </label>
  );

  return (
    <div className="admin-products">

      {/* =========================
          PRODUCT EDITOR
      ========================= */}

      <div className="admin-product-editor">

        <div className="admin-editor-head">
          <div>
            <p className="eyebrow">
              {editing
                ? "EDIT PRODUCT"
                : "ADD PRODUCT"}
            </p>

            <h2>
              {editing
                ? "Update product details"
                : "Create a new product"}
            </h2>
          </div>

          {editing && (
            <button
              className="admin-text-btn"
              onClick={cancel}
            >
              CANCEL
            </button>
          )}
        </div>

        <div className="admin-product-form">

          <label className="admin-product-field">
            <span>PRODUCT NAME (MUST BE UNIQUE)</span>
            <input
              type="text"
              placeholder="e.g. Essential Oversized Tee"
              value={p.name || ""}
              onChange={(e) => {
                setP({ ...p, name: e.target.value });
                if (message) setMessage("");
              }}
              style={{
                borderColor: isDuplicateName ? "#ef4444" : undefined,
                background: isDuplicateName ? "#201212" : undefined
              }}
            />
            {isDuplicateName && (
              <small style={{ color: "#f87171", fontSize: "10.5px", fontWeight: "600", marginTop: "4px" }}>
                ⚠️ A product with this name already exists. Product names must be unique.
              </small>
            )}
          </label>

          <div className="admin-product-field">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
              <span>CATEGORY</span>
              <button
                type="button"
                className="admin-text-btn"
                style={{ fontSize: "10px", color: "#c8b69a", textDecoration: "underline", padding: 0 }}
                onClick={() => {
                  setIsAddingNewCategory(prev => !prev);
                  if (!isAddingNewCategory) {
                    setNewCategoryName("");
                  }
                }}
              >
                {isAddingNewCategory ? "← CHOOSE EXISTING CATEGORY" : "+ ADD NEW CATEGORY"}
              </button>
            </div>

            {isAddingNewCategory ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <input
                  type="text"
                  placeholder="Type new category name (e.g. Shirts, Cargo, Jackets)"
                  value={newCategoryName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewCategoryName(val);
                    setP(curr => ({ ...curr, category: val }));
                  }}
                  autoFocus
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    background: "#161616",
                    border: "1px solid #c8b69a",
                    color: "#f5f5f2",
                    padding: "9px 12px",
                    fontSize: "12px",
                    fontWeight: "600"
                  }}
                />
                <small style={{ color: "#aaa", fontSize: "10px" }}>
                  Creating new category: <b>{newCategoryName.trim() || "(type above)"}</b>
                </small>
              </div>
            ) : (
              <select
                value={p.category || availableCategories[0] || "Oversized"}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "__ADD_NEW__") {
                    setIsAddingNewCategory(true);
                    setNewCategoryName("");
                  } else {
                    setP(curr => normalizeProduct({ ...curr, category: val }));
                  }
                }}
              >
                {availableCategories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="__ADD_NEW__">+ Add New Category...</option>
              </select>
            )}
          </div>

          {field(
            "price",
            "SELLING PRICE",
            "number"
          )}

          {field(
            "oldPrice",
            "MRP / OLD PRICE",
            "number"
          )}

          <div className="admin-product-field">
            <span>HSN CODE (GST INVOICE)</span>
            <input
              type="text"
              placeholder="Auto (6109 T-Shirts · 6105 Polos · 6110 Hoodies)"
              value={p.hsnCode || ""}
              onChange={(e) => setP({ ...p, hsnCode: e.target.value })}
            />
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "6px" }}>
              {[
                { code: "6109", label: "6109 · T-Shirts" },
                { code: "6105", label: "6105 · Polos" },
                { code: "6110", label: "6110 · Hoodies" },
                { code: "6103", label: "6103 · Lowers" }
              ].map(preset => (
                <button
                  key={preset.code}
                  type="button"
                  onClick={() => setP(curr => ({ ...curr, hsnCode: preset.code }))}
                  style={{
                    padding: "3px 8px",
                    fontSize: "10px",
                    fontWeight: 700,
                    letterSpacing: ".06em",
                    border: String(p.hsnCode || "").trim() === preset.code ? "1px solid #c8b69a" : "1px solid #333",
                    background: String(p.hsnCode || "").trim() === preset.code ? "#2a2319" : "#151515",
                    color: String(p.hsnCode || "").trim() === preset.code ? "#f5e6cc" : "#aaa",
                    cursor: "pointer"
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="admin-product-field">
            <span>REAL-TIME BADGE (AUTO FROM PURCHASES &amp; CUSTOMERS)</span>
            <div style={{
              background: "#121212",
              border: "1px solid #2b2b2b",
              borderRadius: "4px",
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: "6px"
            }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                <strong style={{ fontSize: "11px", letterSpacing: ".08em", color: p.liveBadge ? "#e6c69c" : "#777" }}>
                  {p.liveBadge ? formatBadgeDisplay(p.liveBadge) : "NO ACTIVE BADGE YET"}
                </strong>
                <span style={{ fontSize: "10px", color: "#888" }}>Auto-computed live</span>
              </div>
              {p.liveStats ? (
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", fontSize: "10.5px", color: "#aaa" }}>
                  <span>Bought: <b style={{ color: "#fff" }}>{p.liveStats.unitsSold || 0}</b></span>
                  <span>Customers: <b style={{ color: "#fff" }}>{p.liveStats.uniqueCustomers || 0}</b></span>
                  <span>7d Sales: <b style={{ color: "#fff" }}>{p.liveStats.recentUnits7d || 0}</b></span>
                  <span>In Bags: <b style={{ color: "#fff" }}>{p.liveStats.activeCartCount || 0}</b></span>
                  <span>Wishlists: <b style={{ color: "#fff" }}>{p.liveStats.wishlistCount || 0}</b></span>
                  <span>Rating: <b style={{ color: "#fff" }}>{p.liveStats.reviewCount > 0 ? `${p.liveStats.avgRating}★ (${p.liveStats.reviewCount})` : "—"}</b></span>
                </div>
              ) : (
                <span style={{ fontSize: "10.5px", color: "#777" }}>
                  Badges are assigned automatically once customers purchase, review, wishlist, or bag this piece.
                </span>
              )}
            </div>
          </div>

          {/* COLOR VARIANT MANAGEMENT */}
          <AdminColorVariants
            product={p}
            onChange={(updated) => setP(updated)}
            onUploadImage={async (file) => {
              const form = new FormData();
              form.append("image", file);
              const result = await api("/admin/upload-image", { method: "POST", body: form });
              return result.url;
            }}
            onUploadVideo={async (file) => {
              const form = new FormData();
              form.append("video", file);
              const result = await api("/admin/upload-video", { method: "POST", body: form });
              return result.url;
            }}
          />

          <label className="admin-product-field admin-product-wide">
            <span>
              DESCRIPTION
            </span>

            <textarea
              rows="4"
              value={
                p.description || ""
              }
              onChange={(e) =>
                setP({
                  ...p,
                  description:
                    e.target.value,
                })
              }
            />
          </label>

        </div>

        <div className="admin-editor-actions">

          <button
            className="btn primary"
            disabled={busy}
            onClick={save}
          >
            {busy
              ? "SAVING..."
              : editing
                ? "SAVE CHANGES"
                : "ADD PRODUCT"}
          </button>

          {editing && (
            <button
              className="btn outline"
              onClick={cancel}
            >
              CANCEL EDIT
            </button>
          )}

        </div>

        {message && (
          <div className="admin-save-message">
            {message}
          </div>
        )}

      </div>

      {/* =========================
          PRODUCT LIST
      ========================= */}

      <div className="admin-product-list-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "14px" }}>
        <div>
          <p className="eyebrow">
            CATALOG &amp; VARIANTS
          </p>
          <h2>
            {products.length} PRODUCTS
          </h2>
          <span style={{ fontSize: "11px", color: "#888" }}>
            Click on any product's color badge to expand and inspect its individual color variants and size-wise stock.
          </span>
        </div>

        {/* SEARCH & FILTERS */}
        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="text"
            placeholder="Search by name, SKU or color..."
            value={adminSearch}
            onChange={e => setAdminSearch(e.target.value)}
            style={{
              background: "#161616",
              border: "1px solid #333",
              color: "#fff",
              padding: "7px 12px",
              fontSize: "12px",
              borderRadius: "2px",
              minWidth: "220px"
            }}
          />

          <select
            value={adminCategoryFilter}
            onChange={e => setAdminCategoryFilter(e.target.value)}
            style={{
              background: "#161616",
              border: "1px solid #333",
              color: "#fff",
              padding: "7px 10px",
              fontSize: "12px",
              borderRadius: "2px"
            }}
          >
            <option value="all">All Categories</option>
            {availableCategories.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="admin-table-wrap admin-products-table">
        <table>
          <thead>
            <tr>
              <th>PRODUCT</th>
              <th>CATEGORY</th>
              <th>BASE PRICE</th>
              <th>VARIANTS</th>
              <th>TOTAL STOCK</th>
              <th>ACTION</th>
            </tr>
          </thead>

          <tbody>
            {products
              .filter(product => {
                if (adminCategoryFilter !== "all" && product.category !== adminCategoryFilter) return false;
                if (!adminSearch.trim()) return true;
                const q = adminSearch.toLowerCase().trim();
                const matchName = (product.name || "").toLowerCase().includes(q);
                const matchCategory = (product.category || "").toLowerCase().includes(q);
                const matchVariants = (product.colorVariants || []).some(v =>
                  (v.colorName || "").toLowerCase().includes(q) ||
                  (v.sku || "").toLowerCase().includes(q)
                );
                return matchName || matchCategory || matchVariants;
              })
              .map((product) => {
                const norm = normalizeProduct(product);
                const pVariants = norm.colorVariants || [];
                const prodKey = String(product.id ?? product._id);
                const isExpanded = Boolean(expandedProductIds[prodKey]);
                const discount = Number(product.oldPrice) > Number(product.price)
                  ? Math.round((1 - Number(product.price) / Number(product.oldPrice)) * 100)
                  : 0;

                return (
                  <React.Fragment key={product.id}>
                    {/* PARENT PRODUCT ROW */}
                    <tr style={{ background: isExpanded ? "#161616" : undefined, borderBottom: isExpanded ? "none" : undefined }}>
                      {/* PRODUCT */}
                      <td>
                        <div className="admin-product-cell">
                          {product.image ? (
                            <img
                              src={normalizeImageUrl(product.image)}
                              alt={product.name}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const src = e.currentTarget.src;
                                if (src.includes("googleusercontent.com/d/")) {
                                  const id = src.split("/d/")[1]?.split("=")[0];
                                  if (id && !e.currentTarget.dataset.retried) {
                                    e.currentTarget.dataset.retried = "1";
                                    e.currentTarget.src = `https://drive.google.com/thumbnail?id=${id}&sz=w600`;
                                  }
                                }
                              }}
                            />
                          ) : (
                            <div className="admin-product-placeholder">
                              <BrandLogo />
                            </div>
                          )}

                          <div>
                            <strong style={{ fontSize: "13px", color: "#f5f5f2", display: "block" }}>
                              {product.name}
                            </strong>
                            <div style={{ display: "flex", gap: "6px", alignItems: "center", marginTop: "4px", flexWrap: "wrap" }}>
                              {product.liveBadge && (
                                <span style={{ fontSize: "8.5px", background: "#241d12", color: "#e6c69c", border: "1px solid rgba(197,179,152,0.45)", padding: "1px 5px", fontWeight: "800", borderRadius: "2px", letterSpacing: ".06em" }}>
                                  {formatBadgeDisplay(product.liveBadge)}
                                </span>
                              )}
                              {Number(product.liveStats?.unitsSold || 0) > 0 && (
                                <span style={{ fontSize: "9.5px", color: "#9ca3af" }}>
                                  {product.liveStats.unitsSold} bought · {product.liveStats.uniqueCustomers || 0} buyers
                                </span>
                              )}
                              {pVariants.slice(0, 4).map(v => (
                                <span
                                  key={v.id}
                                  title={v.colorName}
                                  style={{
                                    width: "10px",
                                    height: "10px",
                                    borderRadius: "50%",
                                    backgroundColor: v.colorHex || "#141414",
                                    border: "1px solid rgba(255,255,255,0.3)",
                                    display: "inline-block"
                                  }}
                                />
                              ))}
                              {pVariants.length > 4 && (
                                <span style={{ fontSize: "9px", color: "#888" }}>+{pVariants.length - 4}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* CATEGORY */}
                      <td>{product.category}</td>

                      {/* BASE PRICE */}
                      <td>
                        <strong>₹{Number(product.price).toLocaleString("en-IN")}</strong>
                        {discount > 0 && (
                          <span style={{ fontSize: "10px", color: "#c5b398", display: "block" }}>
                            {discount}% OFF (MRP ₹{Number(product.oldPrice).toLocaleString("en-IN")})
                          </span>
                        )}
                      </td>

                      {/* VARIANTS ACCORDION BUTTON */}
                      <td
                        onClick={() => toggleExpand(prodKey)}
                        style={{ cursor: "pointer", userSelect: "none" }}
                        title="Click to expand/collapse color variants"
                      >
                        <button
                          type="button"
                          className="icon-btn admin-variant-pill-btn"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleExpand(prodKey);
                          }}
                          style={{
                            padding: "5px 12px",
                            fontSize: "11px",
                            fontWeight: "800",
                            background: isExpanded ? "#c5b398 !important" : "#1e1e1e !important",
                            color: isExpanded ? "#000000 !important" : "#c5b398 !important",
                            border: isExpanded ? "1px solid #c5b398 !important" : "1px solid #444 !important",
                            borderRadius: "3px",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            letterSpacing: ".06em",
                            transition: "all 0.15s ease"
                          }}
                        >
                          <span style={{ color: "inherit", fontWeight: "inherit" }}>
                            {pVariants.length} {pVariants.length === 1 ? "COLOR" : "COLORS"}
                          </span>
                          <span style={{ color: "inherit", fontWeight: "bold" }}>
                            {isExpanded ? "▲" : "▼"}
                          </span>
                        </button>
                      </td>

                      {/* TOTAL STOCK */}
                      <td>
                        <strong style={{ fontSize: "12px", color: product.stock > 0 ? "#4ade80" : "#f87171" }}>
                          {product.stock} {product.stock === 1 ? "unit" : "units"}
                        </strong>
                      </td>

                      {/* ACTIONS */}
                      <td>
                        <div className="admin-actions">
                          <button
                            type="button"
                            className="admin-icon-btn admin-edit-icon"
                            onClick={() => startEdit(product)}
                            title={`Edit ${product.name}`}
                            aria-label={`Edit ${product.name}`}
                          >
                            <Pencil size={17} strokeWidth={1.8} />
                          </button>

                          <button
                            type="button"
                            className="admin-icon-btn admin-delete-icon"
                            onClick={() => remove(product)}
                            title={`Delete ${product.name}`}
                            aria-label={`Delete ${product.name}`}
                          >
                            <Trash2 size={17} strokeWidth={1.8} />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* EXPANDABLE COLOR VARIANT SUB-ROWS */}
                    {isExpanded && (
                      <tr className="admin-variants-subrow" style={{ background: "#0d0d0d" }}>
                        <td colSpan="6" style={{ padding: "12px 18px", borderTop: "none" }}>
                          <div style={{ background: "#111", border: "1px solid #282828", borderRadius: "2px", padding: "12px 14px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                              <span style={{ fontSize: "11px", fontWeight: "800", color: "#c5b398", letterSpacing: ".08em" }}>
                                COLOR VARIANTS OF {product.name.toUpperCase()}
                              </span>
                              <button
                                type="button"
                                className="admin-text-btn"
                                style={{ fontSize: "10px", color: "#aaa" }}
                                onClick={() => startEdit(product)}
                              >
                                + Add or Edit Colors in Editor
                              </button>
                            </div>

                            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                              {pVariants.map((v, vIdx) => (
                                <div
                                  key={v.id || vIdx}
                                  style={{
                                    display: "grid",
                                    gridTemplateColumns: "180px 140px 100px 1fr 90px 110px 80px",
                                    alignItems: "center",
                                    gap: "10px",
                                    padding: "8px 12px",
                                    background: "#161616",
                                    border: "1px solid #222",
                                    fontSize: "11px"
                                  }}
                                >
                                  {/* COLOR INFO */}
                                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                    <span
                                      style={{
                                        width: "14px",
                                        height: "14px",
                                        borderRadius: "50%",
                                        backgroundColor: v.colorHex || "#141414",
                                        border: "1px solid rgba(255,255,255,0.4)",
                                        flexShrink: 0
                                      }}
                                    />
                                    {v.primaryImage ? (
                                      <img
                                        src={normalizeImageUrl(v.primaryImage)}
                                        alt={v.colorName}
                                        style={{ width: "22px", height: "26px", objectFit: "contain", background: "#111", borderRadius: "1px" }}
                                      />
                                    ) : null}
                                    <strong style={{ color: "#fff" }}>{v.colorName}</strong>
                                    {v.isDefault && (
                                      <span style={{ fontSize: "8px", background: "#c5b398", color: "#000", padding: "1px 4px", fontWeight: "800", borderRadius: "1px" }}>
                                        DEF
                                      </span>
                                    )}
                                    {(v.liveBadge || Number(v.liveStats?.unitsSold || 0) > 0) && (
                                      <span style={{ fontSize: "8px", background: v.liveBadge ? "#241d12" : "#1a1a1a", color: v.liveBadge ? "#e6c69c" : "#9ca3af", border: `1px solid ${v.liveBadge ? "rgba(197,179,152,0.45)" : "#333"}`, padding: "1px 4px", fontWeight: "700", borderRadius: "1px" }}>
                                        {v.liveBadge ? formatBadgeDisplay(v.liveBadge) : `${v.liveStats.unitsSold} SOLD`}
                                      </span>
                                    )}
                                  </div>

                                  {/* SKU */}
                                  <div>
                                    <code style={{ fontSize: "10px", color: "#aaa" }}>{v.sku || "—"}</code>
                                  </div>

                                  {/* PRICE */}
                                  <div>
                                    <span style={{ color: v.priceOverride ? "#c5b398" : "#fff", fontWeight: "700" }}>
                                      ₹{v.priceOverride ? Number(v.priceOverride).toLocaleString("en-IN") : Number(product.price).toLocaleString("en-IN")}
                                    </span>
                                  </div>

                                  {/* SIZE-WISE STOCK */}
                                  <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                                    {((isPoloProduct(product) ? POLO_SIZES : (DEFAULT_SIZES || ["XS", "S", "M", "L", "XL", "XXL"]))).map(s => {
                                      const fallbackSizes = isPoloProduct(product) ? POLO_SIZES : (DEFAULT_SIZES || ["XS", "S", "M", "L", "XL", "XXL"]);
                                      const isEnabled = v.sizeEnabled?.[s] !== false && (v.sizes || fallbackSizes).includes(s);
                                      const qty = v.sizeStock?.[s] || 0;
                                      if (!isEnabled) return null;
                                      return (
                                        <span
                                          key={s}
                                          style={{
                                            fontSize: "9px",
                                            background: qty > 0 ? "#1e1e1e" : "#2a1515",
                                            color: qty > 0 ? "#ccc" : "#f87171",
                                            border: `1px solid ${qty > 0 ? "#333" : "#552020"}`,
                                            padding: "1px 4px",
                                            borderRadius: "2px",
                                            fontWeight: "700"
                                          }}
                                        >
                                          {s}:{qty}
                                        </span>
                                      );
                                    })}
                                  </div>

                                  {/* TOTAL VARIANT STOCK */}
                                  <div>
                                    <strong style={{ color: v.stock > 0 ? "#4ade80" : "#f87171" }}>
                                      {v.stock || 0} units
                                    </strong>
                                  </div>

                                  {/* STORE CARD TOGGLE STATUS */}
                                  <div>
                                    <span style={{
                                      fontSize: "9px",
                                      fontWeight: "700",
                                      padding: "2px 6px",
                                      borderRadius: "2px",
                                      background: v.showIndividually ? "#152416" : "#202020",
                                      color: v.showIndividually ? "#4ade80" : "#777"
                                    }}>
                                      {v.showIndividually ? "Card: ON" : "Card: OFF"}
                                    </span>
                                  </div>

                                  {/* ACTIVE STATUS */}
                                  <div>
                                    <span style={{
                                      fontSize: "9px",
                                      fontWeight: "700",
                                      color: v.isActive !== false ? "#4ade80" : "#f87171"
                                    }}>
                                      {v.isActive !== false ? "Active" : "Inactive"}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              }
              )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminSettings({ notify }) {
  const [s, setS] = useState({ shippingFreeAbove: 0, shippingCharge: 0 });
  const [integrations, setIntegrations] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const [testEmailTo, setTestEmailTo] = useState("");
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailMsg, setTestEmailMsg] = useState("");
  const [testWaPhone, setTestWaPhone] = useState("");
  const [testingWa, setTestingWa] = useState(false);
  const [testWaMsg, setTestWaMsg] = useState("");
  useEffect(() => {
    api("/admin/settings").then(setS).catch(() => { });
    api("/admin/integrations").then(setIntegrations).catch(() => { });
  }, []);
  const saveSettings = async () => {
    setSaving(true); setSaveMsg("");
    try {
      await api("/admin/settings", { method: "PUT", body: JSON.stringify({ ...s, shippingFreeAbove: 0, shippingCharge: Number(s.shippingCharge || 0) }) });
      setSaveMsg("Store settings saved.");
      notify?.("Store settings saved.");
    } catch (e) { setSaveMsg(e.message || "Failed to save settings."); }
    finally { setSaving(false); }
  };
  const sendTestEmail = async () => {
    if (!testEmailTo.trim()) { setTestEmailMsg("Enter a recipient email address first."); return; }
    setTestingEmail(true); setTestEmailMsg("");
    try {
      await api("/admin/test-email", { method: "POST", body: JSON.stringify({ to: testEmailTo.trim() }) });
      setTestEmailMsg(`Test email sent to ${testEmailTo.trim()}.`);
      notify?.("Test email sent.");
    } catch (e) { setTestEmailMsg(e.message || "Test email failed. Check Brevo/SMTP environment config."); }
    finally { setTestingEmail(false); }
  };
  const sendTestWa = async () => {
    if (!testWaPhone.trim()) { setTestWaMsg("Enter a 10-digit or +91 phone number first."); return; }
    setTestingWa(true); setTestWaMsg("");
    try {
      await api("/admin/test-whatsapp", { method: "POST", body: JSON.stringify({ phone: testWaPhone.trim() }) });
      setTestWaMsg(`Test WhatsApp message sent to ${testWaPhone.trim()}.`);
      notify?.("Test WhatsApp message sent.");
    } catch (e) { setTestWaMsg(e.message || "Test WhatsApp failed. Check Meta WhatsApp API tokens."); }
    finally { setTestingWa(false); }
  };
  return (
    <div className="admin-settings-grid">
      <div className="admin-settings admin-panel-box">
        <p className="eyebrow">SHIPPING &amp; CHECKOUT</p>
        <h2>STORE SETTINGS</h2>
        <label>Shipping Policy <input value="Free shipping on all orders (₹0 minimum)" disabled style={{ opacity: 0.8, cursor: "not-allowed" }} /></label>
        <label>Standard shipping charge (₹) <input value={s.shippingCharge ?? "0"} onChange={e => setS({ ...s, shippingCharge: Number(e.target.value) || 0, shippingFreeAbove: 0 })} /></label>
        <button className="btn primary" disabled={saving} onClick={saveSettings}>{saving ? "SAVING..." : "SAVE SETTINGS"}</button>
        {saveMsg && <p className="admin-save-message">{saveMsg}</p>}
        <p className="muted">Payment keys, Brevo/SMTP, and WhatsApp secrets stay secured inside server environment variables.</p>
      </div>
      <div className="admin-panel-box">
        <p className="eyebrow">NOTIFICATIONS &amp; GATEWAYS</p>
        <h3>INTEGRATION HEALTH</h3>
        {integrations ? (
          <div className="admin-integrations-list">
            <div className="admin-integration-row">
              <span>Razorpay Gateway</span>
              <span className={`admin-status-chip ${integrations.razorpay ? "pay-paid" : ""}`}>{integrations.razorpay ? "CONNECTED" : "DISABLED"}</span>
            </div>
            <div className="admin-integration-row">
              <span>Email (Brevo / SMTP)</span>
              <span className={`admin-status-chip ${integrations.email ? "pay-paid" : ""}`}>{integrations.email ? "CONNECTED" : "NOT CONFIGURED"}</span>
            </div>
            <div className="admin-integration-row">
              <span>WhatsApp Cloud API</span>
              <span className={`admin-status-chip ${integrations.whatsapp ? "pay-paid" : ""}`}>{integrations.whatsapp ? "CONNECTED" : "NOT CONFIGURED"}</span>
            </div>
            <div className="admin-integration-row">
              <span>WhatsApp Order Templates</span>
              <span className={`admin-status-chip ${integrations.whatsappTemplates ? "pay-paid" : ""}`}>{integrations.whatsappTemplates ? "CONFIGURED" : "TEXT FALLBACK"}</span>
            </div>
          </div>
        ) : <p className="admin-order-muted">Checking server integrations...</p>}
        <div className="admin-test-tools">
          <div className="admin-test-row">
            <input type="email" value={testEmailTo} onChange={e => setTestEmailTo(e.target.value)} placeholder="Recipient email for test" />
            <button type="button" className="btn outline" disabled={testingEmail} onClick={sendTestEmail}>
              {testingEmail ? "SENDING..." : "TEST EMAIL"}
            </button>
          </div>
          {testEmailMsg && <p className="admin-save-message">{testEmailMsg}</p>}
          <div className="admin-test-row" style={{ marginTop: 10 }}>
            <input type="tel" value={testWaPhone} onChange={e => setTestWaPhone(e.target.value)} placeholder="Phone (+91...) for WhatsApp test" />
            <button type="button" className="btn outline" disabled={testingWa} onClick={sendTestWa}>
              {testingWa ? "SENDING..." : "TEST WHATSAPP"}
            </button>
          </div>
          {testWaMsg && <p className="admin-save-message">{testWaMsg}</p>}
        </div>
      </div>
    </div>
  );
}
function BrandIntro() {
  return null;
}

const enytmInventoryAndDeliveryStyles = `
      .product-stock-badge{position:absolute;z-index:3;top:12px;left:12px;padding:7px 9px;font-size:9px;letter-spacing:.12em;font-weight:800;background:#111;color:#fff}
      .product-stock-badge.low{background:#efe4cf;color:#241d12}.product-stock-badge.out{background:#eee;color:#555}
      .product-stock-message{font-size:11px;letter-spacing:.12em;font-weight:700;margin:10px 0 14px}.product-stock-message.low{color:#a77936}.product-stock-message.out{color:#a33}
      .quick-add:disabled,.add-detail:disabled{opacity:.5;cursor:not-allowed}
      .admin-delivery-editor{margin:20px 0}.admin-delivery-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:18px 0}.admin-delivery-form label{display:flex;flex-direction:column;gap:7px;font-size:10px;letter-spacing:.1em;font-weight:700}.admin-delivery-form input,.admin-delivery-form select{width:100%;min-width:0;padding:12px;border:1px solid #d7d2ca;background:#fff;color:#171717;font:inherit;letter-spacing:normal}.admin-delivery-editor .admin-save-message{margin-top:12px}.admin-delivery-editor button{margin-top:4px}
      @media(max-width:650px){.admin-delivery-form{grid-template-columns:1fr}}
    `;

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <main className="empty" style={{ minHeight: "60vh", display: "grid", placeItems: "center", textAlign: "center", padding: "80px 20px" }}>
          <div>
            <p className="eyebrow">SOMETHING WENT WRONG</p>
            <h1 style={{ fontSize: "clamp(28px,4vw,48px)", margin: "15px 0" }}>PAGE COULD NOT LOAD</h1>
            <p style={{ color: "#888", maxWidth: 440, margin: "0 auto 25px" }}>{this.state.error?.message || "An unexpected error occurred while rendering this page."}</p>
            <a className="btn primary" href="/" onClick={() => this.setState({ hasError: false })}>RETURN HOME</a>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

const ENYTM_SCROLL_STORE_KEY = "enytm-scroll-positions";
const enytmScrollMemory = new Map();

function readSavedScrollPosition(key, fallbackKey) {
  if (enytmScrollMemory.has(key)) return enytmScrollMemory.get(key);
  if (enytmScrollMemory.has(fallbackKey)) return enytmScrollMemory.get(fallbackKey);
  try {
    const parsed = JSON.parse(sessionStorage.getItem(ENYTM_SCROLL_STORE_KEY) || "{}");
    if (typeof parsed[key] === "number") return parsed[key];
    if (typeof parsed[fallbackKey] === "number") return parsed[fallbackKey];
  } catch { }
  return null;
}

function writeSavedScrollPosition(key, fallbackKey, y) {
  const safeY = Math.max(0, Math.round(Number(y) || 0));
  enytmScrollMemory.set(key, safeY);
  enytmScrollMemory.set(fallbackKey, safeY);
  try {
    const parsed = JSON.parse(sessionStorage.getItem(ENYTM_SCROLL_STORE_KEY) || "{}");
    parsed[key] = safeY;
    parsed[fallbackKey] = safeY;
    const entries = Object.entries(parsed);
    const trimmed = entries.length > 60 ? Object.fromEntries(entries.slice(-40)) : parsed;
    sessionStorage.setItem(ENYTM_SCROLL_STORE_KEY, JSON.stringify(trimmed));
  } catch { }
}

function ScrollToTopOnRouteChange() {
  const route = useLocation();
  const navigationType = useNavigationType();
  const restoringRef = useRef(false);

  useEffect(() => {
    if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  }, []);

  useEffect(() => {
    const routeKey = route.key || `${route.pathname}${route.search}`;
    const fallbackKey = `${route.pathname}${route.search}`;
    let rafId = 0;
    let cancelTimer = 0;

    const stopRestoring = () => {
      restoringRef.current = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (cancelTimer) window.clearTimeout(cancelTimer);
    };

    if (navigationType === "POP") {
      const savedY = readSavedScrollPosition(routeKey, fallbackKey);
      if (typeof savedY === "number" && savedY > 0) {
        restoringRef.current = true;
        const startedAt = Date.now();
        const attemptRestore = () => {
          if (!restoringRef.current) return;
          window.scrollTo({ top: savedY, left: 0, behavior: "auto" });
          const settled = Math.abs(window.scrollY - savedY) <= 2;
          if (settled && Date.now() - startedAt > 120) {
            stopRestoring();
            return;
          }
          if (Date.now() - startedAt < 500) {
            rafId = window.requestAnimationFrame(attemptRestore);
          } else {
            stopRestoring();
          }
        };
        attemptRestore();
        cancelTimer = window.setTimeout(stopRestoring, 550);
        window.addEventListener("wheel", stopRestoring, { passive: true, once: true });
        window.addEventListener("touchstart", stopRestoring, { passive: true, once: true });
        window.addEventListener("pointerdown", stopRestoring, { passive: true, once: true });
      }
    } else {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }

    const saveCurrentScroll = () => {
      if (restoringRef.current) return;
      writeSavedScrollPosition(routeKey, fallbackKey, window.scrollY || window.pageYOffset || 0);
    };

    window.addEventListener("scroll", saveCurrentScroll, { passive: true });
    window.addEventListener("pagehide", saveCurrentScroll);

    return () => {
      stopRestoring();
      window.removeEventListener("wheel", stopRestoring);
      window.removeEventListener("touchstart", stopRestoring);
      window.removeEventListener("pointerdown", stopRestoring);
      window.removeEventListener("scroll", saveCurrentScroll);
      window.removeEventListener("pagehide", saveCurrentScroll);
    };
  }, [route.key, route.pathname, route.search, navigationType]);

  return null;
}
const PRELAUNCH_LOCK_ENABLED = true;

function App() {
  const [search, setSearch] = useState(false);
  const [countdownUnlocked, setCountdownUnlocked] = useState(readStoredCountdownUnlocked);
  const [showUnlockCurtain, setShowUnlockCurtain] = useState(false);
  const route = useLocation();
  const isAdminRoute = route.pathname.startsWith("/admin");
  const isLocked = PRELAUNCH_LOCK_ENABLED && !countdownUnlocked && !isAdminRoute;
  const immersive = isLocked || route.pathname === "/launch";

  const handleCountdownUnlock = () => {
    try {
      window.localStorage.setItem(ENYTM_COUNTDOWN_UNLOCKED_KEY, "1");
    } catch {}
    setShowUnlockCurtain(true);
    setCountdownUnlocked(true);
  };

  useEffect(() => {
    if (!showUnlockCurtain) return;
    const t = window.setTimeout(() => setShowUnlockCurtain(false), 1920);
    return () => window.clearTimeout(t);
  }, [showUnlockCurtain]);

  return (
    <>
      <style>{enytmInventoryAndDeliveryStyles}</style>
      <BrandIntro />
      <ScrollToTopOnRouteChange />
      {showUnlockCurtain && <LaunchCurtainOverlay />}
      {!immersive && !isAdminRoute && (
        <Navbar onSearch={() => setSearch(true)} />
      )}
      <div className={showUnlockCurtain ? "enytm-site-unveiling" : undefined}>
        <ErrorBoundary key={route.pathname}>
          {isLocked ? (
            <Routes>
              <Route path="/admin" element={<Admin />} />
              <Route path="/custom-pay/:id" element={<CustomPayPage api={api} ensureRazorpayLoaded={ensureRazorpayLoaded} normalizeImageUrl={normalizeImageUrl} />} />
              <Route path="/" element={<LaunchCountdown onUnlock={handleCountdownUnlock} />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          ) : (
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/home" element={<Home />} />
              <Route path="/collection" element={<Home />} />
              <Route path="/launch" element={<LaunchCountdown />} />
              <Route path="/shop" element={<Shop />} />
              <Route path="/customize" element={<CustomizeTeePage />} />
              <Route path="/customise" element={<CustomizeTeePage />} />
              <Route path="/product/:id" element={<ProductPage />} />
              <Route path="/cart" element={<Cart />} />
              <Route path="/checkout" element={<Checkout />} />
              <Route path="/order/:id" element={<OrderDetails />} />
              <Route path="/order-success/:id" element={<OrderSuccess />} />
              <Route path="/custom-pay/:id" element={<CustomPayPage api={api} ensureRazorpayLoaded={ensureRazorpayLoaded} normalizeImageUrl={normalizeImageUrl} />} />
              <Route path="/wishlist" element={<Wishlist />} />
              <Route path="/about" element={<About />} />
              <Route path="/login" element={<Auth />} />
              <Route path="/register" element={<Auth register />} />
              <Route path="/account" element={<Account />} />
              <Route path="/orders" element={<Account />} />
              <Route path="/wallet" element={<WalletPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/shipping-policy" element={<ShippingReturnsPage />} />
              <Route path="/refund-policy" element={<RefundPolicyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/track" element={<TrackOrderPage />} />
              <Route path="/size-guide" element={<SizeGuidePage />} />
              <Route path="/faq" element={<FaqPage />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="*" element={<Home />} />
            </Routes>
          )}
        </ErrorBoundary>
      </div>
      {!immersive && !isAdminRoute && <Footer />}
      {!isLocked && search && <SearchOverlay close={() => setSearch(false)} />}
      <Analytics />
    </>
  );
}

export default App;
