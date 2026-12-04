// src/components/AdminColorVariants.jsx
// Complete color variant manager for ENYTM Admin Panel

import React, { useState } from "react";
import { Plus, Trash2, Copy, ChevronDown, ChevronUp, Image, Video, Check, Eye, EyeOff, Star, AlertCircle } from "lucide-react";
import { DEFAULT_SIZES, POLO_SIZES, isPoloProduct, slugify, generateVariantId, createEmptyVariant, duplicateVariant } from "../utils/variantHelpers";
import { normalizeImageUrl } from "../App";

export default function AdminColorVariants({
  product,
  onChange,
  onUploadImage,
  onUploadVideo
}) {
  const [expandedId, setExpandedId] = useState(null);
  const [uploadingVariantId, setUploadingVariantId] = useState(null);

  const poloProduct = isPoloProduct(product);
  const sizeList = poloProduct ? POLO_SIZES : DEFAULT_SIZES;
  const configType = product.configType || ((product.colorVariants || []).length > 1 ? "multi" : "single");
  const variants = Array.isArray(product.colorVariants) && product.colorVariants.length > 0
    ? product.colorVariants
    : [createEmptyVariant(product.id, 0, undefined, poloProduct)];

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
    if (type === "single") {
      const defaultVar = variants.find(v => v.isDefault) || variants[0];
      defaultVar.isDefault = true;
      updateVariants([defaultVar], "single");
    } else {
      if (variants.length <= 1) {
        const nextIndex = variants.length;
        const presets = [
          { name: "Dark Olive Charcoal", hex: "#14170D" },
          { name: "Dark Carob Brown", hex: "#1F1511" },
          { name: "Jet Black", hex: "#101010" },
          { name: "Off White", hex: "#F2E9DA" }
        ];
        const preset = presets[nextIndex % presets.length];
        const secondVar = createEmptyVariant(product.id, nextIndex, preset, poloProduct);
        secondVar.isDefault = false;
        updateVariants([...variants, secondVar], "multi");
        setExpandedId(secondVar.id);
      } else {
        updateVariants(variants, "multi");
      }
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
    const newVariant = createEmptyVariant(product.id, nextIndex, preset, poloProduct);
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
        sizeList.forEach(s => {
          const isEnabled = merged.sizeEnabled?.[s] !== false && (merged.sizes || sizeList).includes(s);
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
            Each color maintains independent photos, video, and size-wise inventory.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          {/* TOTAL PRODUCT STOCK BADGE */}
          <div style={{ background: "#151515", border: "1px solid #383838", padding: "6px 14px", fontSize: "11px", fontWeight: "800", color: "#c5b398", letterSpacing: ".06em" }}>
            TOTAL PRODUCT STOCK: {totalCatalogStock} UNITS
          </div>

          {/* CONFIG TYPE TOGGLE */}
          <div style={{ display: "inline-flex", background: "#0c0c0c", border: "1px solid #333", padding: "3px", borderRadius: "3px", gap: "2px" }}>
            <button
              type="button"
              className="icon-btn config-toggle-pill"
              onClick={() => handleConfigChange("single")}
              style={{
                padding: "6px 14px",
                fontSize: "11px",
                fontWeight: "800",
                letterSpacing: ".06em",
                background: configType === "single" ? "#c5b398 !important" : "transparent !important",
                color: configType === "single" ? "#000000 !important" : "#888888 !important",
                border: "none !important",
                borderRadius: "2px",
                cursor: "pointer",
                transition: "all 0.15s ease"
              }}
            >
              SINGLE COLOR
            </button>
            <button
              type="button"
              className="icon-btn config-toggle-pill"
              onClick={() => handleConfigChange("multi")}
              style={{
                padding: "6px 14px",
                fontSize: "11px",
                fontWeight: "800",
                letterSpacing: ".06em",
                background: configType === "multi" ? "#c5b398 !important" : "transparent !important",
                color: configType === "multi" ? "#000000 !important" : "#888888 !important",
                border: "none !important",
                borderRadius: "2px",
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
                      style={{ width: "32px", height: "38px", objectFit: "contain", background: "#111", borderRadius: "1px", border: "1px solid #333" }}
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
                      {v.badgeOverride && (
                        <span style={{ fontSize: "9px", background: "#241d12", border: "1px solid rgba(197,179,152,0.45)", color: "#e6c69c", fontWeight: "800", padding: "2px 6px", borderRadius: "2px", letterSpacing: ".06em" }}>
                          {String(v.badgeOverride).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: "12px", marginTop: "3px", fontSize: "10px", color: "#888" }}>
                      <span>Stock: <b style={{ color: v.stock > 0 ? "#4ade80" : "#f87171" }}>{v.stock || 0} units</b></span>
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px" }} onClick={e => e.stopPropagation()}>
                  {/* QUICK PER-COLOR BADGE SELECTOR */}
                  <select
                    aria-label={`Badge for ${v.colorName || "this color"}`}
                    value={v.badgeOverride ? String(v.badgeOverride).trim().toUpperCase() : "__INHERIT__"}
                    onChange={e => {
                      const val = e.target.value;
                      updateVariant(v.id, { badgeOverride: val === "__INHERIT__" ? null : val });
                    }}
                    style={{
                      background: v.badgeOverride ? "#241d12" : "#1a1a1a",
                      border: `1px solid ${v.badgeOverride ? "rgba(197,179,152,0.55)" : "#333"}`,
                      color: v.badgeOverride ? "#e6c69c" : "#aaa",
                      fontSize: "10px",
                      fontWeight: "700",
                      padding: "4px 8px",
                      borderRadius: "2px",
                      cursor: "pointer"
                    }}
                  >
                    <option value="__INHERIT__">Badge: Default ({product.badge || "NEW"})</option>
                    <option value="BEST SELLER">BEST SELLER</option>
                    <option value="NEW">NEW</option>
                    <option value="SIGNATURE">SIGNATURE</option>
                    <option value="LIMITED">LIMITED</option>
                    {v.badgeOverride && !["BEST SELLER", "NEW", "SIGNATURE", "LIMITED"].includes(String(v.badgeOverride).trim().toUpperCase()) && (
                      <option value={String(v.badgeOverride).trim().toUpperCase()}>
                        {String(v.badgeOverride).trim().toUpperCase()}
                      </option>
                    )}
                  </select>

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
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "16px" }}>
                    {/* COLOR NAME */}
                    <label className="admin-product-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: "11px", fontWeight: "700", color: "#c5b398", letterSpacing: ".08em", display: "block", marginBottom: "6px" }}>COLOR NAME *</span>
                      <input
                        type="text"
                        placeholder="e.g. Off White, Dark Olive Charcoal, Dark Carob Brown"
                        value={v.colorName || ""}
                        onChange={e => {
                          const newName = e.target.value;
                          const newSlug = slugify(newName) || v.slug || "color";
                          const pPrefix = slugify(product.name || "ENY").substring(0, 8).toUpperCase();
                          const newSku = `ENY-${pPrefix || "PROD"}-${newSlug.toUpperCase()}`;
                          updateVariant(v.id, { colorName: newName, slug: newSlug, sku: v.sku || newSku });
                        }}
                        style={{ background: "#1b1b1b", border: "1px solid #333", color: "#fff", padding: "11px 14px", fontSize: "14px", height: "48px", width: "100%", boxSizing: "border-box", borderRadius: "2px" }}
                      />
                    </label>

                    {/* HEX CODE & COLOR PICKER */}
                    <div className="admin-product-field" style={{ margin: 0 }}>
                      <span style={{ fontSize: "11px", fontWeight: "700", color: "#c5b398", letterSpacing: ".08em", display: "block", marginBottom: "6px" }}>COLOR HEX CODE & PICKER *</span>
                      <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                        <div
                          style={{
                            position: "relative",
                            width: "48px",
                            height: "48px",
                            flexShrink: 0,
                            backgroundColor: v.colorHex || "#141414",
                            border: "1.5px solid #555",
                            borderRadius: "3px",
                            cursor: "pointer",
                            overflow: "hidden",
                            boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.4)"
                          }}
                          title="Click to choose color from palette"
                        >
                          <input
                            type="color"
                            value={v.colorHex && v.colorHex.startsWith("#") && v.colorHex.length === 7 ? v.colorHex : "#141414"}
                            onChange={e => updateVariant(v.id, { colorHex: e.target.value.toUpperCase() })}
                            style={{
                              position: "absolute",
                              inset: "-10px",
                              width: "calc(100% + 20px)",
                              height: "calc(100% + 20px)",
                              opacity: 0,
                              cursor: "pointer",
                              border: "none",
                              padding: 0
                            }}
                            title="Click to choose color from palette"
                          />
                        </div>
                        <input
                          type="text"
                          placeholder="#F2E9DA"
                          value={v.colorHex || ""}
                          onChange={e => updateVariant(v.id, { colorHex: e.target.value.toUpperCase() })}
                          style={{ background: "#1b1b1b", border: "1px solid #333", color: "#ffffff", padding: "11px 16px", fontSize: "15px", fontWeight: "700", letterSpacing: "1.2px", fontFamily: "monospace", height: "48px", flex: 1, width: "100%", boxSizing: "border-box", borderRadius: "2px" }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* COLOR-SPECIFIC TAG / BADGE */}
                  <div style={{ background: "#0e0e0e", border: "1px solid #262626", padding: "14px", borderRadius: "2px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
                      <div>
                        <span style={{ fontSize: "11px", fontWeight: "800", letterSpacing: ".1em", color: "#c5b398" }}>
                          TAG / BADGE FOR {v.colorName?.toUpperCase() || "THIS COLOR"} (OPTIONAL)
                        </span>
                        <p style={{ margin: "2px 0 0", fontSize: "10px", color: "#777" }}>
                          Assign a separate tag to this color (e.g. BEST SELLER, NEW, SIGNATURE). Leave blank to inherit the design badge ({product.badge || "NEW"}).
                        </p>
                      </div>
                      {v.badgeOverride && (
                        <button
                          type="button"
                          onClick={() => updateVariant(v.id, { badgeOverride: null })}
                          style={{ background: "transparent", border: "1px solid #444", color: "#ccc", fontSize: "10px", padding: "4px 9px", cursor: "pointer", borderRadius: "2px" }}
                        >
                          Reset to Design Default
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder={`Inherits design badge (${product.badge || "NEW"}) — or enter custom tag`}
                      value={v.badgeOverride || ""}
                      onChange={e => {
                        const val = e.target.value;
                        updateVariant(v.id, { badgeOverride: val ? val : null });
                      }}
                      style={{ background: "#1b1b1b", border: "1px solid #333", color: "#fff", padding: "9px 12px", fontSize: "12.5px", width: "100%", boxSizing: "border-box", borderRadius: "2px", marginBottom: "8px" }}
                    />
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {[
                        { label: `Inherit (${product.badge || "NEW"})`, value: null },
                        { label: "BEST SELLER", value: "BEST SELLER" },
                        { label: "NEW", value: "NEW" },
                        { label: "SIGNATURE", value: "SIGNATURE" },
                        { label: "LIMITED", value: "LIMITED" }
                      ].map(opt => {
                        const currentVal = String(v.badgeOverride || "").trim().toUpperCase();
                        const isSelected = opt.value === null ? !currentVal : currentVal === opt.value;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => updateVariant(v.id, { badgeOverride: opt.value })}
                            style={{
                              padding: "4px 10px",
                              fontSize: "10px",
                              fontWeight: "700",
                              letterSpacing: ".06em",
                              borderRadius: "2px",
                              cursor: "pointer",
                              background: isSelected ? "#c5b398" : "#181818",
                              color: isSelected ? "#000" : "#ccc",
                              border: `1px solid ${isSelected ? "#c5b398" : "#333"}`
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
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
                      {sizeList.map(sizeName => {
                        const isEnabled = v.sizeEnabled?.[sizeName] !== false && (v.sizes || sizeList).includes(sizeName);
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
                                    style={{ width: "100%", height: "100%", objectFit: "contain", background: "#111" }}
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

                  {/* VARIANT FOOTER ACTIONS */}
                  <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", borderTop: "1px solid #242424", paddingTop: "14px" }}>
                    <div style={{ display: "flex", gap: "8px" }}>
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
