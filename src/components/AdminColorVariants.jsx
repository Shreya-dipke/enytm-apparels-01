// src/components/AdminColorVariants.jsx
// Complete color variant manager for ENYTM Admin Panel

import React, { useState } from "react";
import { Plus, Trash2, Copy, ChevronDown, ChevronUp, Image, Video, Check, Eye, EyeOff, Star, AlertCircle } from "lucide-react";
import { DEFAULT_SIZES, slugify, generateVariantId, createEmptyVariant, duplicateVariant } from "../utils/variantHelpers";
import { normalizeImageUrl } from "../App";

export default function AdminColorVariants({
  product,
  onChange,
  onUploadImage,
  onUploadVideo
}) {
  const [expandedId, setExpandedId] = useState(null);
  const [uploadingVariantId, setUploadingVariantId] = useState(null);

  const configType = product.configType || ((product.colorVariants || []).length > 1 ? "multi" : "single");
  const variants = Array.isArray(product.colorVariants) && product.colorVariants.length > 0
    ? product.colorVariants
    : [createEmptyVariant(product.id, 0)];

  // Update product helper
  const updateVariants = (newVariants, newConfigType = configType) => {
    // Recalculate total product stock across all active variants
    const totalStock = newVariants.reduce((sum, v) => v.isActive !== false ? sum + (Number(v.stock) || 0) : sum, 0);
    const defaultVariant = newVariants.find(v => v.isDefault) || newVariants[0];

    onChange({
      ...product,
      configType: newConfigType,
      colorVariants: newVariants,
      defaultVariantId: defaultVariant?.id,
      stock: totalStock,
      image: defaultVariant?.primaryImage || product.image,
      images: defaultVariant?.images || product.images
    });
  };

  const handleConfigChange = (type) => {
    if (type === "single" && variants.length > 1) {
      if (!window.confirm("Switching to Single-Color will retain only the default color variant. Continue?")) {
        return;
      }
      const defaultVar = variants.find(v => v.isDefault) || variants[0];
      defaultVar.isDefault = true;
      updateVariants([defaultVar], "single");
    } else {
      updateVariants(variants, type);
    }
  };

  const addVariant = () => {
    const nextIndex = variants.length;
    const presets = [
      { name: "Dark Olive Charcoal", hex: "#14170D" },
      { name: "Dark Carob Brown", hex: "#1F1511" },
      { name: "Jet Black", hex: "#101010" },
      { name: "Off White", hex: "#F2E9DA" },
      { name: "Champagne Beige", hex: "#C5B398" }
    ];
    const preset = presets[nextIndex % presets.length];
    const newVariant = createEmptyVariant(product.id, nextIndex, preset);
    newVariant.isDefault = false; // Never default on add
    const updated = [...variants, newVariant];
    updateVariants(updated, "multi");
    setExpandedId(newVariant.id);
  };

  const updateVariant = (variantId, patch) => {
    const updated = variants.map(v => {
      if (v.id !== variantId) return v;
      const merged = { ...v, ...patch };

      // Recalculate variant stock whenever sizeStock or sizeEnabled changes
      if (patch.sizeStock || patch.sizeEnabled || patch.sizes) {
        let vStock = 0;
        DEFAULT_SIZES.forEach(s => {
          const isEnabled = merged.sizeEnabled?.[s] !== false && (merged.sizes || DEFAULT_SIZES).includes(s);
          if (isEnabled) {
            vStock += Math.max(0, Number(merged.sizeStock?.[s] || 0));
          }
        });
        merged.stock = vStock;
      }

      // Auto-update slug if colorName changed and slug wasn't explicitly edited
      if (patch.colorName && (!patch.slug || patch.slug === slugify(v.colorName))) {
        merged.slug = slugify(patch.colorName);
        if (!merged.sku || merged.sku.endsWith(slugify(v.colorName).toUpperCase())) {
          merged.sku = `ENY-${product.id || "NEW"}-${merged.slug.toUpperCase()}`;
        }
      }

      return merged;
    });

    updateVariants(updated);
  };

  const setDefault = (variantId) => {
    const updated = variants.map(v => ({
      ...v,
      isDefault: v.id === variantId
    }));
    updateVariants(updated);
  };

  const duplicate = (variant) => {
    const dup = duplicateVariant(variant, variants, true);
    const updated = [...variants, dup];
    updateVariants(updated, "multi");
    setExpandedId(dup.id);
  };

  const removeVariant = (variantId) => {
    if (variants.length <= 1) {
      alert("A product must contain at least one color variant.");
      return;
    }
    const toRemove = variants.find(v => v.id === variantId);
    if (!window.confirm(`Delete color variant "${toRemove?.colorName || 'Variant'}"?`)) return;

    let updated = variants.filter(v => v.id !== variantId);
    if (toRemove?.isDefault && updated.length > 0) {
      updated[0].isDefault = true;
    }
    updateVariants(updated);
  };

  const handleVariantFileUpload = async (variantId, file, type = "image", imgIndex = 0) => {
    if (!file) return;
    setUploadingVariantId(variantId);
    try {
      if (type === "video" && onUploadVideo) {
        const url = await onUploadVideo(file);
        if (url) updateVariant(variantId, { video: url });
      } else if (onUploadImage) {
        const url = await onUploadImage(file);
        if (url) {
          const currentVar = variants.find(v => v.id === variantId);
          const currentImages = Array.isArray(currentVar?.images) ? [...currentVar.images] : [""];
          if (imgIndex === 0) {
            currentImages[0] = url;
            updateVariant(variantId, { primaryImage: url, image: url, images: currentImages });
          } else {
            currentImages[imgIndex] = url;
            updateVariant(variantId, { images: currentImages });
          }
        }
      }
    } catch (err) {
      alert(err.message || "Upload failed");
    } finally {
      setUploadingVariantId(null);
    }
  };

  const totalCatalogStock = variants.reduce((sum, v) => v.isActive !== false ? sum + (Number(v.stock) || 0) : sum, 0);

  return (
    <div className="admin-product-wide admin-color-variants-root" style={{ marginTop: "16px", border: "1px solid #303030", background: "#0a0a0a", padding: "18px", borderRadius: "2px" }}>
      {/* SECTION HEADER */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", borderBottom: "1px solid #222", paddingBottom: "14px", marginBottom: "16px" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "12px", fontWeight: "800", letterSpacing: ".14em", color: "#c5b398", textTransform: "uppercase" }}>
              COLOR VARIANT MANAGEMENT
            </span>
            <span style={{ background: "#1c1c1c", color: "#aaa", fontSize: "10px", padding: "2px 8px", borderRadius: "10px", fontWeight: "600" }}>
              {variants.length} {variants.length === 1 ? "COLOR" : "COLORS"}
            </span>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: "11px", color: "#888" }}>
            Each color maintains independent photos, video, size-wise inventory, and pricing overrides.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          {/* TOTAL PRODUCT STOCK BADGE */}
          <div style={{ background: "#151515", border: "1px solid #383838", padding: "6px 14px", fontSize: "11px", fontWeight: "800", color: "#c5b398", letterSpacing: ".06em" }}>
            TOTAL PRODUCT STOCK: {totalCatalogStock} UNITS
          </div>

          {/* CONFIG TYPE TOGGLE */}
          <div style={{ display: "inline-flex", background: "#141414", border: "1px solid #303030", padding: "2px", borderRadius: "2px" }}>
            <button
              type="button"
              onClick={() => handleConfigChange("single")}
              style={{
                padding: "5px 12px",
                fontSize: "10px",
                fontWeight: "700",
                letterSpacing: ".06em",
                background: configType === "single" ? "#c5b398" : "transparent",
                color: configType === "single" ? "#000" : "#888",
                border: "none",
                cursor: "pointer",
                transition: "all 0.15s ease"
              }}
            >
              SINGLE COLOR
            </button>
            <button
              type="button"
              onClick={() => handleConfigChange("multi")}
              style={{
                padding: "5px 12px",
                fontSize: "10px",
                fontWeight: "700",
                letterSpacing: ".06em",
                background: configType === "multi" ? "#c5b398" : "transparent",
                color: configType === "multi" ? "#000" : "#888",
                border: "none",
                cursor: "pointer",
                transition: "all 0.15s ease"
              }}
            >
              MULTI COLOR
            </button>
          </div>
        </div>
      </div>

      {/* VARIANT CARDS LIST */}
      <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
        {variants.map((v, index) => {
          const isExpanded = expandedId === v.id || (variants.length === 1 && expandedId === null);
          const vImages = Array.isArray(v.images) && v.images.length ? v.images : [v.primaryImage || ""];
          const coverPhoto = v.primaryImage || vImages[0] || "";

          return (
            <div
              key={v.id}
              style={{
                border: `1px solid ${v.isDefault ? "#c5b398" : isExpanded ? "#444" : "#242424"}`,
                background: "#121212",
                borderRadius: "2px",
                overflow: "hidden",
                transition: "border-color 0.2s ease"
              }}
            >
              {/* CARD ACCORDION BAR */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "12px 16px",
                  background: isExpanded ? "#171717" : "#131313",
                  cursor: "pointer",
                  userSelect: "none",
                  borderBottom: isExpanded ? "1px solid #282828" : "none"
                }}
                onClick={() => setExpandedId(isExpanded ? null : v.id)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  {/* LIVE COLOR SWATCH PREVIEW */}
                  <span
                    style={{
                      width: "22px",
                      height: "22px",
                      borderRadius: "50%",
                      backgroundColor: v.colorHex || "#141414",
                      border: "2px solid rgba(255,255,255,0.4)",
                      boxShadow: "0 0 6px rgba(0,0,0,0.5)",
                      display: "inline-block",
                      flexShrink: 0
                    }}
                  />

                  {/* THUMBNAIL IF PRESENT */}
                  {coverPhoto ? (
                    <img
                      src={normalizeImageUrl(coverPhoto)}
                      alt={v.colorName}
                      style={{ width: "32px", height: "38px", objectFit: "cover", borderRadius: "1px", border: "1px solid #333" }}
                    />
                  ) : (
                    <div style={{ width: "32px", height: "38px", background: "#1a1a1a", display: "flex", alignItems: "center", justifyContent: "center", color: "#555", fontSize: "9px" }}>
                      NO IMG
                    </div>
                  )}

                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <strong style={{ fontSize: "13px", color: "#ffffff", letterSpacing: ".04em" }}>
                        {v.colorName || "Untitled Color"}
                      </strong>
                      <code style={{ fontSize: "11px", color: "#c5b398", background: "#1c1c1c", padding: "1px 6px", borderRadius: "2px" }}>
                        {v.colorHex || "#141414"}
                      </code>
                      {v.isDefault && (
                        <span style={{ fontSize: "9px", background: "#c5b398", color: "#000", fontWeight: "800", padding: "2px 6px", borderRadius: "2px", letterSpacing: ".06em" }}>
                          DEFAULT
                        </span>
                      )}
                      {!v.isActive && (
                        <span style={{ fontSize: "9px", background: "#4a1e1e", color: "#f87171", fontWeight: "700", padding: "2px 6px", borderRadius: "2px" }}>
                          INACTIVE
                        </span>
                      )}
                      {v.showIndividually && (
                        <span style={{ fontSize: "9px", background: "#162818", color: "#4ade80", fontWeight: "700", padding: "2px 6px", borderRadius: "2px" }}>
                          STORE CARD: ON
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: "12px", marginTop: "3px", fontSize: "10px", color: "#888" }}>
                      <span>SKU: <b style={{ color: "#bbb" }}>{v.sku || "—"}</b></span>
                      <span>Stock: <b style={{ color: v.stock > 0 ? "#4ade80" : "#f87171" }}>{v.stock || 0} units</b></span>
                      {v.priceOverride && <span>Price Override: <b style={{ color: "#c5b398" }}>₹{v.priceOverride}</b></span>}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px" }} onClick={e => e.stopPropagation()}>
                  {/* DUPLICATE BUTTON */}
                  {configType === "multi" && (
                    <button
                      type="button"
                      className="admin-text-btn"
                      title="Duplicate Variant (clones sizes & resets stock to 0)"
                      onClick={() => duplicate(v)}
                      style={{ padding: "5px 10px", fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "4px", color: "#aaa" }}
                    >
                      <Copy size={12} /> Duplicate
                    </button>
                  )}

                  {/* REMOVE BUTTON */}
                  {configType === "multi" && variants.length > 1 && (
                    <button
                      type="button"
                      className="admin-text-btn"
                      title="Delete Color Variant"
                      onClick={() => removeVariant(v.id)}
                      style={{ padding: "5px 8px", fontSize: "11px", color: "#ff6060", display: "inline-flex", alignItems: "center", gap: "4px" }}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : v.id)}
                    style={{ background: "transparent", border: "none", color: "#888", cursor: "pointer", padding: "4px" }}
                    aria-label="Expand variant card"
                  >
                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                </div>
              </div>

              {/* CARD EXPANDED BODY */}
              {isExpanded && (
                <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: "18px" }}>
                  {/* COLOR ESSENTIALS GRID */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "14px" }}>
                    {/* COLOR NAME */}
                    <label className="admin-product-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: "10px", fontWeight: "700", color: "#c5b398", letterSpacing: ".08em" }}>COLOR NAME *</span>
                      <input
                        type="text"
                        placeholder="e.g. Off White, Dark Olive Charcoal"
                        value={v.colorName || ""}
                        onChange={e => updateVariant(v.id, { colorName: e.target.value })}
                        style={{ background: "#1b1b1b", border: "1px solid #333", color: "#fff", padding: "8px 10px", fontSize: "12px", width: "100%", boxSizing: "border-box" }}
                      />
                    </label>

                    {/* HEX CODE & COLOR PICKER */}
                    <div className="admin-product-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: "10px", fontWeight: "700", color: "#c5b398", letterSpacing: ".08em" }}>COLOR HEX CODE & PICKER *</span>
                      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                        <input
                          type="color"
                          value={v.colorHex || "#141414"}
                          onChange={e => updateVariant(v.id, { colorHex: e.target.value.toUpperCase() })}
                          style={{ width: "38px", height: "35px", padding: "0", background: "transparent", border: "1px solid #444", cursor: "pointer", borderRadius: "2px" }}
                        />
                        <input
                          type="text"
                          placeholder="#F2E9DA"
                          value={v.colorHex || ""}
                          onChange={e => updateVariant(v.id, { colorHex: e.target.value.toUpperCase() })}
                          style={{ background: "#1b1b1b", border: "1px solid #333", color: "#fff", padding: "8px 10px", fontSize: "12px", flex: 1 }}
                        />
                      </div>
                    </div>

                    {/* SKU */}
                    <label className="admin-product-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: "10px", fontWeight: "700", color: "#c5b398", letterSpacing: ".08em" }}>VARIANT SKU *</span>
                      <input
                        type="text"
                        placeholder="e.g. ENY-TEE-OW-01"
                        value={v.sku || ""}
                        onChange={e => updateVariant(v.id, { sku: e.target.value })}
                        style={{ background: "#1b1b1b", border: "1px solid #333", color: "#fff", padding: "8px 10px", fontSize: "12px", width: "100%", boxSizing: "border-box" }}
                      />
                    </label>

                    {/* SLUG */}
                    <label className="admin-product-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: "10px", fontWeight: "700", color: "#c5b398", letterSpacing: ".08em" }}>VARIANT SLUG</span>
                      <input
                        type="text"
                        placeholder="e.g. off-white"
                        value={v.slug || ""}
                        onChange={e => updateVariant(v.id, { slug: slugify(e.target.value) })}
                        style={{ background: "#1b1b1b", border: "1px solid #333", color: "#fff", padding: "8px 10px", fontSize: "12px", width: "100%", boxSizing: "border-box" }}
                      />
                    </label>
                  </div>

                  {/* OPTIONAL OVERRIDES ROW */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "14px", padding: "12px", background: "#0e0e0e", border: "1px solid #222" }}>
                    <label className="admin-product-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: "10px", color: "#888" }}>SELLING PRICE OVERRIDE (OPTIONAL)</span>
                      <input
                        type="number"
                        placeholder={`Base: ₹${product.price || 0}`}
                        value={v.priceOverride ?? ""}
                        onChange={e => updateVariant(v.id, { priceOverride: e.target.value ? Number(e.target.value) : null })}
                        style={{ background: "#181818", border: "1px solid #333", color: "#fff", padding: "7px 10px", fontSize: "12px", width: "100%", boxSizing: "border-box" }}
                      />
                    </label>

                    <label className="admin-product-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: "10px", color: "#888" }}>MRP OVERRIDE (OPTIONAL)</span>
                      <input
                        type="number"
                        placeholder={`Base: ₹${product.oldPrice || 0}`}
                        value={v.mrpOverride ?? ""}
                        onChange={e => updateVariant(v.id, { mrpOverride: e.target.value ? Number(e.target.value) : null })}
                        style={{ background: "#181818", border: "1px solid #333", color: "#fff", padding: "7px 10px", fontSize: "12px", width: "100%", boxSizing: "border-box" }}
                      />
                    </label>

                    <label className="admin-product-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: "10px", color: "#888" }}>PRODUCT TITLE OVERRIDE (OPTIONAL)</span>
                      <input
                        type="text"
                        placeholder={`${product.name || 'Product'} — ${v.colorName || 'Color'}`}
                        value={v.titleOverride ?? ""}
                        onChange={e => updateVariant(v.id, { titleOverride: e.target.value || null })}
                        style={{ background: "#181818", border: "1px solid #333", color: "#fff", padding: "7px 10px", fontSize: "12px", width: "100%", boxSizing: "border-box" }}
                      />
                    </label>
                  </div>

                  {/* SIZE-WISE INVENTORY FOR THIS COLOR */}
                  <div style={{ background: "#0e0e0e", border: "1px solid #262626", padding: "14px", borderRadius: "2px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
                      <div>
                        <span style={{ fontSize: "11px", fontWeight: "800", letterSpacing: ".1em", color: "#f5f5f2" }}>
                          SIZE-WISE INVENTORY FOR {v.colorName?.toUpperCase() || "THIS COLOR"}
                        </span>
                        <p style={{ margin: "2px 0 0", fontSize: "10px", color: "#777" }}>
                          Quantities are strictly isolated to this color variant.
                        </p>
                      </div>
                      <div style={{ background: "#181818", border: "1px solid #333", padding: "4px 10px", fontSize: "11px", fontWeight: "800", color: "#c5b398" }}>
                        VARIANT STOCK: {v.stock || 0} UNITS
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: "10px" }}>
                      {DEFAULT_SIZES.map(sizeName => {
                        const isEnabled = v.sizeEnabled?.[sizeName] !== false && (v.sizes || DEFAULT_SIZES).includes(sizeName);
                        const currentQty = v.sizeStock?.[sizeName] ?? 0;
                        return (
                          <div
                            key={sizeName}
                            style={{
                              background: isEnabled ? "#151515" : "#0c0c0c",
                              border: `1px solid ${isEnabled ? "#383838" : "#1f1f1f"}`,
                              padding: "10px 12px",
                              borderRadius: "2px"
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "11px", fontWeight: "800", color: isEnabled ? "#f5f5f2" : "#666" }}>
                                <input
                                  type="checkbox"
                                  checked={isEnabled}
                                  onChange={e => {
                                    const nextEnabled = { ...(v.sizeEnabled || {}), [sizeName]: e.target.checked };
                                    const nextSizes = e.target.checked
                                      ? [...new Set([...(v.sizes || []), sizeName])]
                                      : (v.sizes || []).filter(s => s !== sizeName);
                                    const nextStockMap = { ...(v.sizeStock || {}) };
                                    if (!e.target.checked) nextStockMap[sizeName] = 0;
                                    updateVariant(v.id, { sizeEnabled: nextEnabled, sizes: nextSizes, sizeStock: nextStockMap });
                                  }}
                                />
                                SIZE {sizeName}
                              </label>
                              <span style={{ fontSize: "9px", color: isEnabled ? (currentQty > 0 ? "#4ade80" : "#f87171") : "#555", fontWeight: "700" }}>
                                {isEnabled ? (currentQty > 0 ? `${currentQty} in` : "SOLD") : "OFF"}
                              </span>
                            </div>

                            <div>
                              <span style={{ fontSize: "8.5px", color: "#888", display: "block", marginBottom: "3px" }}>QTY</span>
                              <input
                                type="number"
                                min="0"
                                disabled={!isEnabled}
                                value={currentQty}
                                onChange={e => {
                                  const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                                  const nextStockMap = { ...(v.sizeStock || {}), [sizeName]: val };
                                  updateVariant(v.id, { sizeStock: nextStockMap });
                                }}
                                style={{
                                  width: "100%",
                                  boxSizing: "border-box",
                                  padding: "5px 7px",
                                  background: isEnabled ? "#1f1f1f" : "#111",
                                  border: `1px solid ${isEnabled ? "#444" : "#222"}`,
                                  color: isEnabled ? "#f5f5f2" : "#555",
                                  fontSize: "12px",
                                  fontWeight: "700"
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* COLOR-SPECIFIC PRODUCT IMAGES */}
                  <div style={{ background: "#0e0e0e", border: "1px solid #262626", padding: "14px", borderRadius: "2px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
                      <div>
                        <span style={{ fontSize: "11px", fontWeight: "800", letterSpacing: ".1em", color: "#f5f5f2" }}>
                          PRODUCT IMAGES FOR {v.colorName?.toUpperCase() || "THIS COLOR"}
                        </span>
                        <p style={{ margin: "2px 0 0", fontSize: "10px", color: "#777" }}>
                          Image 01 is used for the cover photo and storefront card for this color.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn outline"
                        style={{ padding: "6px 12px", fontSize: "10px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                        onClick={() => {
                          const updatedImgs = [...vImages, ""];
                          updateVariant(v.id, { images: updatedImgs });
                        }}
                      >
                        <Plus size={12} /> ADD MORE IMAGES
                      </button>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                      {vImages.map((imgUrl, imgIdx) => {
                        const labels = ["01 · COVER PHOTO", "02 · FRONT / BACK VIEW", "03 · LEFT SIDE", "04 · RIGHT SIDE", "05 · FABRIC CLOSEUP", "06 · MODEL / LIFESTYLE"];
                        const labelText = labels[imgIdx] || `IMAGE 0${imgIdx + 1}`;

                        return (
                          <div
                            key={imgIdx}
                            style={{
                              border: `1px solid ${imgIdx === 0 ? "#c5b398" : "#242424"}`,
                              background: "#131313",
                              padding: "12px",
                              display: "flex",
                              flexDirection: "column",
                              gap: "8px"
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span style={{ fontSize: "10px", fontWeight: "800", letterSpacing: ".1em", color: imgIdx === 0 ? "#c5b398" : "#aaa" }}>
                                {labelText}
                              </span>
                              {vImages.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = [...vImages];
                                    next.splice(imgIdx, 1);
                                    const nextPrimary = next[0] || "";
                                    updateVariant(v.id, {
                                      images: next.length ? next : [""],
                                      primaryImage: nextPrimary,
                                      image: nextPrimary
                                    });
                                  }}
                                  style={{ background: "transparent", border: "none", color: "#ff6666", fontSize: "10px", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "4px" }}
                                >
                                  <Trash2 size={11} /> Remove
                                </button>
                              )}
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "70px 1fr", gap: "12px", alignItems: "center" }}>
                              {/* IMAGE PREVIEW */}
                              <div style={{ width: "70px", height: "80px", background: "#0a0a0a", border: "1px solid #333", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                                {imgUrl ? (
                                  <img
                                    src={normalizeImageUrl(imgUrl)}
                                    alt={`View ${imgIdx + 1}`}
                                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                                  />
                                ) : (
                                  <Image size={20} color="#444" />
                                )}
                              </div>

                              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                <input
                                  type="text"
                                  placeholder="Paste direct image URL or Google Drive link"
                                  value={imgUrl || ""}
                                  onChange={e => {
                                    const next = [...vImages];
                                    next[imgIdx] = e.target.value;
                                    const patch = { images: next };
                                    if (imgIdx === 0) {
                                      patch.primaryImage = e.target.value;
                                      patch.image = e.target.value;
                                    }
                                    updateVariant(v.id, patch);
                                  }}
                                  style={{ background: "#1c1c1c", border: "1px solid #333", color: "#fff", padding: "7px 10px", fontSize: "11px", width: "100%", boxSizing: "border-box" }}
                                />

                                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "10px", color: "#c5b398", textDecoration: "underline" }}>
                                  <span>{uploadingVariantId === v.id ? "Uploading..." : "Or choose file from device"}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    style={{ display: "none" }}
                                    onChange={e => {
                                      const file = e.target.files?.[0];
                                      if (file) handleVariantFileUpload(v.id, file, "image", imgIdx);
                                    }}
                                  />
                                </label>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* COLOR-SPECIFIC PRODUCT VIDEO */}
                  <div style={{ background: "#0e0e0e", border: "1px solid #262626", padding: "14px", borderRadius: "2px" }}>
                    <span style={{ fontSize: "11px", fontWeight: "800", letterSpacing: ".1em", color: "#f5f5f2" }}>
                      MOTION / PRODUCT VIDEO (OPTIONAL)
                    </span>
                    <p style={{ margin: "2px 0 8px", fontSize: "10px", color: "#777" }}>
                      Leave blank to use the common product video as fallback.
                    </p>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <input
                        type="text"
                        placeholder="Paste MP4 URL, Cloudinary link, etc."
                        value={v.video || ""}
                        onChange={e => updateVariant(v.id, { video: e.target.value })}
                        style={{ background: "#1c1c1c", border: "1px solid #333", color: "#fff", padding: "7px 10px", fontSize: "11px", flex: 1 }}
                      />
                      <label style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "7px 12px", background: "#222", border: "1px solid #444", fontSize: "10px", color: "#eee", cursor: "pointer" }}>
                        <Video size={12} />
                        <span>Upload Video</span>
                        <input
                          type="file"
                          accept="video/*"
                          style={{ display: "none" }}
                          onChange={e => {
                            const file = e.target.files?.[0];
                            if (file) handleVariantFileUpload(v.id, file, "video");
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  {/* VARIANT TOGGLES FOOTER */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", borderTop: "1px solid #242424", paddingTop: "14px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "18px", flexWrap: "wrap" }}>
                      {/* DEFAULT VARIANT TOGGLE */}
                      <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "11px", color: v.isDefault ? "#c5b398" : "#888", fontWeight: "700" }}>
                        <input
                          type="radio"
                          name="defaultVariant"
                          checked={Boolean(v.isDefault)}
                          onChange={() => setDefault(v.id)}
                        />
                        <Star size={13} fill={v.isDefault ? "#c5b398" : "none"} /> Set as Default Color
                      </label>

                      {/* SHOW INDIVIDUALLY TOGGLE */}
                      <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "11px", color: v.showIndividually ? "#4ade80" : "#888", fontWeight: "600" }}>
                        <input
                          type="checkbox"
                          checked={v.showIndividually !== false}
                          onChange={e => updateVariant(v.id, { showIndividually: e.target.checked })}
                        />
                        Show as Individual Storefront Card
                      </label>

                      {/* ACTIVE / INACTIVE STATUS */}
                      <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "11px", color: v.isActive !== false ? "#eee" : "#ff6666", fontWeight: "600" }}>
                        <input
                          type="checkbox"
                          checked={v.isActive !== false}
                          onChange={e => updateVariant(v.id, { isActive: e.target.checked })}
                        />
                        Active Status
                      </label>
                    </div>

                    <div style={{ display: "flex", gap: "8px" }}>
                      {configType === "multi" && (
                        <button
                          type="button"
                          className="btn outline"
                          style={{ padding: "6px 12px", fontSize: "10px" }}
                          onClick={() => duplicate(v)}
                        >
                          <Copy size={11} /> DUPLICATE
                        </button>
                      )}
                      {configType === "multi" && variants.length > 1 && (
                        <button
                          type="button"
                          style={{ background: "#2a1414", border: "1px solid #6b2222", color: "#ff8888", padding: "6px 12px", fontSize: "10px", cursor: "pointer" }}
                          onClick={() => removeVariant(v.id)}
                        >
                          <Trash2 size={11} /> DELETE COLOR
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ADD NEW COLOR VARIANT BUTTON */}
      {configType === "multi" && (
        <button
          type="button"
          onClick={addVariant}
          style={{
            marginTop: "16px",
            width: "100%",
            padding: "12px",
            background: "#161616",
            border: "1px dashed #c5b398",
            color: "#c5b398",
            fontSize: "12px",
            fontWeight: "800",
            letterSpacing: ".1em",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            transition: "all 0.2s ease"
          }}
          onMouseEnter={e => e.currentTarget.style.background = "#201c18"}
          onMouseLeave={e => e.currentTarget.style.background = "#161616"}
        >
          <Plus size={16} /> + ADD NEW COLOR VARIANT
        </button>
      )}
    </div>
  );
}
