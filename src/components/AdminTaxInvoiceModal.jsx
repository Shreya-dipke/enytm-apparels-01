import React, { useEffect, useMemo, useState } from "react";
import { Printer, Download, X, Save, SlidersHorizontal, CheckCircle } from "lucide-react";
import enytmStampImg from "../assets/enytm-stamp.png";

const SUPPLIER = {
  legalName: "ENYTM APPARELS",
  address: "A-206, Swastik Twin Towers, Opposite McDonald's, Charoli, Pune – 412105, Maharashtra, India",
  gstin: "27FPTPP2950H1Z8",
  state: "Maharashtra",
  stateCode: "27",
  email: "enytmapparels@gmail.com"
};

const GST_STATES = [
  { code: "01", name: "Jammu and Kashmir", aliases: ["jammu", "kashmir", "jk", "j&k"] },
  { code: "02", name: "Himachal Pradesh", aliases: ["himachal", "hp"] },
  { code: "03", name: "Punjab", aliases: ["punjab", "pb"] },
  { code: "04", name: "Chandigarh", aliases: ["chandigarh", "ch"] },
  { code: "05", name: "Uttarakhand", aliases: ["uttarakhand", "uttaranchal", "uk", "ua"] },
  { code: "06", name: "Haryana", aliases: ["haryana", "hr"] },
  { code: "07", name: "Delhi", aliases: ["delhi", "new delhi", "dl", "nct of delhi"] },
  { code: "08", name: "Rajasthan", aliases: ["rajasthan", "rj"] },
  { code: "09", name: "Uttar Pradesh", aliases: ["uttar pradesh", "up"] },
  { code: "10", name: "Bihar", aliases: ["bihar", "br"] },
  { code: "11", name: "Sikkim", aliases: ["sikkim", "sk"] },
  { code: "12", name: "Arunachal Pradesh", aliases: ["arunachal", "ar"] },
  { code: "13", name: "Nagaland", aliases: ["nagaland", "nl"] },
  { code: "14", name: "Manipur", aliases: ["manipur", "mn"] },
  { code: "15", name: "Mizoram", aliases: ["mizoram", "mz"] },
  { code: "16", name: "Tripura", aliases: ["tripura", "tr"] },
  { code: "17", name: "Meghalaya", aliases: ["meghalaya", "ml"] },
  { code: "18", name: "Assam", aliases: ["assam", "as"] },
  { code: "19", name: "West Bengal", aliases: ["west bengal", "wb", "kolkata"] },
  { code: "20", name: "Jharkhand", aliases: ["jharkhand", "jh"] },
  { code: "21", name: "Odisha", aliases: ["odisha", "orissa", "od", "or"] },
  { code: "22", name: "Chhattisgarh", aliases: ["chhattisgarh", "chattisgarh", "cg"] },
  { code: "23", name: "Madhya Pradesh", aliases: ["madhya pradesh", "mp"] },
  { code: "24", name: "Gujarat", aliases: ["gujarat", "gj"] },
  { code: "26", name: "Dadra and Nagar Haveli and Daman and Diu", aliases: ["dadra", "daman", "diu", "dn", "dd"] },
  { code: "27", name: "Maharashtra", aliases: ["maharashtra", "mh", "pune", "mumbai"] },
  { code: "29", name: "Karnataka", aliases: ["karnataka", "ka", "bengaluru", "bangalore"] },
  { code: "30", name: "Goa", aliases: ["goa", "ga"] },
  { code: "31", name: "Lakshadweep", aliases: ["lakshadweep", "ld"] },
  { code: "32", name: "Kerala", aliases: ["kerala", "kl"] },
  { code: "33", name: "Tamil Nadu", aliases: ["tamil nadu", "tamilnadu", "tn", "chennai"] },
  { code: "34", name: "Puducherry", aliases: ["puducherry", "pondicherry", "py"] },
  { code: "35", name: "Andaman and Nicobar Islands", aliases: ["andaman", "nicobar", "an"] },
  { code: "36", name: "Telangana", aliases: ["telangana", "ts", "tg", "hyderabad"] },
  { code: "37", name: "Andhra Pradesh", aliases: ["andhra pradesh", "andhra", "ap"] },
  { code: "38", name: "Ladakh", aliases: ["ladakh", "la"] }
];

function resolveStateAndCode(rawState, rawCity = "", gstin = "") {
  const gstCode = String(gstin || "").trim().slice(0, 2);
  if (/^\d{2}$/.test(gstCode)) {
    const byGst = GST_STATES.find(s => s.code === gstCode);
    if (byGst) return { stateName: byGst.name, stateCode: byGst.code };
  }
  const needle = String(rawState || "").trim().toLowerCase();
  const cityNeedle = String(rawCity || "").trim().toLowerCase();
  // 1. Exact state name or exact alias match across all states
  if (needle) {
    for (const s of GST_STATES) {
      if (s.name.toLowerCase() === needle || s.aliases.some(a => needle === a)) {
        return { stateName: s.name, stateCode: s.code };
      }
    }
    // 2. Substring match on full state names or long aliases (>= 4 chars) only
    for (const s of GST_STATES) {
      if (needle.includes(s.name.toLowerCase()) || s.aliases.some(a => a.length >= 4 && needle.includes(a))) {
        return { stateName: s.name, stateCode: s.code };
      }
    }
  }
  if (cityNeedle) {
    for (const s of GST_STATES) {
      if (s.aliases.some(a => cityNeedle === a || (a.length >= 4 && cityNeedle.includes(a)))) {
        return { stateName: s.name, stateCode: s.code };
      }
    }
  }
  return {
    stateName: String(rawState || "").trim() || "—",
    stateCode: "—"
  };
}

function resolveHsnCode(item, override = "") {
  if (override && String(override).trim()) return String(override).trim();
  if (item?.hsnCode) return String(item.hsnCode).trim();
  const text = `${item?.category || ""} ${item?.name || ""} ${item?.baseName || ""}`.toLowerCase();
  if (text.includes("polo")) return "6105";
  if (text.includes("hoodie") || text.includes("sweatshirt")) return "6110";
  if (text.includes("lower") || text.includes("jogger") || text.includes("pant") || text.includes("trouser")) return "6103";
  return "6109";
}

function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

function fmt2(n) {
  return Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatInvoiceDateDisplay(dateStr, fallbackTs) {
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split("-");
    return `${d} / ${m} / ${y}`;
  }
  const dt = new Date(Number(fallbackTs || Date.now()));
  const dd = String(dt.getDate()).padStart(2, "0");
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const yyyy = dt.getFullYear();
  return `${dd} / ${mm} / ${yyyy}`;
}

function numberToIndianWords(amount) {
  const num = round2(Math.max(0, Number(amount || 0)));
  const rupees = Math.floor(num);
  const paise = Math.round((num - rupees) * 100);

  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen"
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const twoDigits = (n) => {
    if (n === 0) return "";
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? " " + ones[n % 10] : ""}`;
  };

  const threeDigits = (n) => {
    if (n === 0) return "";
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${h ? ones[h] + " Hundred" : ""}${h && rem ? " " : ""}${twoDigits(rem)}`.trim();
  };

  const intToWords = (n) => {
    if (n === 0) return "Zero";
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest = n % 1000;
    const parts = [];
    if (crore) parts.push(`${intToWords(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (rest) parts.push(threeDigits(rest));
    return parts.join(" ").trim();
  };

  const rupeeText = `Rupees ${intToWords(rupees)}`;
  if (paise > 0) {
    return `${rupeeText} and ${twoDigits(paise)} Paise Only`;
  }
  return `${rupeeText} Only`;
}

export function buildInvoiceComputation(order, options = {}) {
  const customer = order?.customer || {};
  const meta = order?.invoiceMeta || {};
  const customerGstin = (options.customerGstin ?? meta.customerGstin ?? "").trim().toUpperCase();
  const gstRateMode = String(options.gstRateMode ?? meta.gstRateMode ?? "auto");
  const hsnOverride = String(options.hsnOverride ?? meta.hsnOverride ?? "").trim();
  const itemHsnOverrides = options.itemHsnOverrides ?? meta.itemHsnOverrides ?? {};
  const supplyTypeOverride = String(options.supplyTypeOverride ?? meta.supplyTypeOverride ?? "auto");
  const reverseCharge = String(options.reverseCharge ?? meta.reverseCharge ?? "NO") === "YES" ? "YES" : "NO";

  const { stateName, stateCode } = resolveStateAndCode(customer.state, customer.city, customerGstin);
  const isIntraState = supplyTypeOverride === "intra"
    ? true
    : supplyTypeOverride === "inter"
      ? false
      : (stateCode === SUPPLIER.stateCode || String(stateName).toLowerCase() === "maharashtra");

  const rawItems = Array.isArray(order?.items) ? order.items : [];
  const totalProductGross = rawItems.reduce(
    (sum, it) => sum + Number(it.price || 0) * Math.max(1, Number(it.qty || 1)),
    0
  );

  // Combine promotional, coupon, and online prepaid discounts
  const totalDiscount = round2(
    Number(order?.discount || 0) + Number(order?.fullPaymentDiscount || 0)
  );

  let discountRemaining = totalDiscount;
  const lines = rawItems.map((it, idx) => {
    const qty = Math.max(1, Number(it.qty || 1));
    const unitPrice = Number(it.price || 0);
    const gross = round2(unitPrice * qty);

    let lineDiscount = 0;
    if (totalDiscount > 0 && totalProductGross > 0) {
      if (idx === rawItems.length - 1) {
        lineDiscount = round2(Math.min(gross, Math.max(0, discountRemaining)));
      } else {
        lineDiscount = round2(Math.min(gross, (gross / totalProductGross) * totalDiscount));
        discountRemaining = round2(discountRemaining - lineDiscount);
      }
    }

    const netInclusive = round2(Math.max(0, gross - lineDiscount));
    const effectiveUnitNet = qty > 0 ? netInclusive / qty : netInclusive;

    let gstRate = 5;
    if (gstRateMode !== "auto" && !isNaN(Number(gstRateMode))) {
      gstRate = Math.max(0, Number(gstRateMode));
    } else {
      const isPoloItem = `${it.category || ""} ${it.name || ""} ${it.baseName || ""}`.toLowerCase().includes("polo");
      gstRate = isPoloItem ? 5 : (effectiveUnitNet > 1000 ? 12 : 5);
    }

    const taxableValue = gstRate > 0 ? round2(netInclusive / (1 + gstRate / 100)) : netInclusive;
    const taxAmount = round2(netInclusive - taxableValue);

    const detailParts = [
      it.colorName || it.color || "",
      it.size ? `Size ${it.size}` : ""
    ].filter(Boolean);

    const itemHsnOverride = String(itemHsnOverrides?.[idx] || "").trim();
    const effectiveHsnOverride = itemHsnOverride || hsnOverride;

    return {
      srNo: idx + 1,
      description: `${it.name || it.baseName || "ENYTM Apparel"}${detailParts.length ? ` (${detailParts.join(", ")})` : ""}`,
      sku: it.variantSku || it.sku || "",
      hsn: resolveHsnCode(it, effectiveHsnOverride),
      qty,
      uqc: "PCS",
      totalValue: gross,
      discount: lineDiscount,
      taxableValue,
      gstRate,
      taxAmount,
      netInclusive
    };
  });

  const shippingCharge = round2(Number(order?.shipping || 0));
  if (shippingCharge > 0) {
    const rate = gstRateMode !== "auto" && !isNaN(Number(gstRateMode)) ? Math.max(0, Number(gstRateMode)) : 18;
    const taxableValue = rate > 0 ? round2(shippingCharge / (1 + rate / 100)) : shippingCharge;
    lines.push({
      srNo: lines.length + 1,
      description: "Shipping & Freight Charges",
      sku: "",
      hsn: "996812",
      qty: 1,
      uqc: "OTH",
      totalValue: shippingCharge,
      discount: 0,
      taxableValue,
      gstRate: rate,
      taxAmount: round2(shippingCharge - taxableValue),
      netInclusive: shippingCharge
    });
  }

  const codFee = round2(Number(order?.codFee || 0));
  if (codFee > 0) {
    const rate = gstRateMode !== "auto" && !isNaN(Number(gstRateMode)) ? Math.max(0, Number(gstRateMode)) : 18;
    const taxableValue = rate > 0 ? round2(codFee / (1 + rate / 100)) : codFee;
    lines.push({
      srNo: lines.length + 1,
      description: "Cash on Delivery (COD) Handling Charges",
      sku: "",
      hsn: "996812",
      qty: 1,
      uqc: "OTH",
      totalValue: codFee,
      discount: 0,
      taxableValue,
      gstRate: rate,
      taxAmount: round2(codFee - taxableValue),
      netInclusive: codFee
    });
  }

  const totalTaxable = round2(lines.reduce((s, l) => s + l.taxableValue, 0));
  const totalTax = round2(lines.reduce((s, l) => s + l.taxAmount, 0));
  const grandTotal = round2(
    Number(order?.total || 0) > 0
      ? Number(order.total)
      : totalTaxable + totalTax
  );

  // Align rounding discrepancy (<= ₹0.05) into totalTaxable so taxable + tax === grandTotal cleanly
  const computedSum = round2(totalTaxable + totalTax);
  const roundingDiff = round2(grandTotal - computedSum);
  const adjustedTaxable = round2(totalTaxable + roundingDiff);

  const uniqueRates = Array.from(new Set(lines.map(l => l.gstRate)));
  const uniformRate = uniqueRates.length === 1 ? uniqueRates[0] : null;

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  let cgstRateLabel = "0";
  let sgstRateLabel = "0";
  let igstRateLabel = "0";

  if (isIntraState) {
    cgstAmount = round2(totalTax / 2);
    sgstAmount = round2(totalTax - cgstAmount);
    cgstRateLabel = uniformRate !== null ? String(round2(uniformRate / 2)) : uniqueRates.map(r => round2(r / 2)).join("/");
    sgstRateLabel = cgstRateLabel;
  } else {
    igstAmount = totalTax;
    igstRateLabel = uniformRate !== null ? String(uniformRate) : uniqueRates.join("/");
  }

  const billingAddressParts = [
    customer.address,
    customer.landmark,
    customer.city,
    customer.state,
    customer.pincode
  ].filter(Boolean);

  const billingAddress = billingAddressParts.join(", ") || "—";
  const deliveryOverride = String(options.deliveryAddressOverride ?? meta.deliveryAddressOverride ?? "").trim();
  const deliveryAddress = deliveryOverride || billingAddress;
  const placeOfSupply = String(options.placeOfSupplyOverride ?? meta.placeOfSupplyOverride ?? "").trim()
    || (stateCode !== "—" ? `${stateName} (${stateCode})` : stateName);

  const hsnMap = new Map();
  for (const line of lines) {
    const code = String(line.hsn || "6109").trim();
    const prev = hsnMap.get(code) || { hsn: code, taxableValue: 0, taxAmount: 0, qty: 0, rates: new Set() };
    prev.taxableValue = round2(prev.taxableValue + line.taxableValue);
    prev.taxAmount = round2(prev.taxAmount + line.taxAmount);
    prev.qty += Number(line.qty || 0);
    prev.rates.add(line.gstRate);
    hsnMap.set(code, prev);
  }
  const hsnSummary = Array.from(hsnMap.values()).map((entry) => ({
    hsn: entry.hsn,
    qty: entry.qty,
    taxableValue: entry.taxableValue,
    taxAmount: entry.taxAmount,
    rateLabel: Array.from(entry.rates).map((r) => `${r}%`).join("/")
  }));
  const hsnListLabel = hsnSummary.map((h) => h.hsn).filter(Boolean).join(", ") || "6109";

  return {
    lines,
    hsnSummary,
    hsnListLabel,
    totalTaxable: adjustedTaxable,
    cgstAmount,
    sgstAmount,
    igstAmount,
    cessAmount: 0,
    totalTax,
    cgstRateLabel,
    sgstRateLabel,
    igstRateLabel,
    grandTotal,
    amountInWords: numberToIndianWords(grandTotal),
    isIntraState,
    reverseCharge,
    customerName: customer.name || "Customer",
    customerPhone: customer.phone || "",
    customerEmail: customer.email || "",
    customerGstin: customerGstin || "Unregistered",
    billingAddress,
    deliveryAddress,
    placeOfSupply,
    stateLabel: stateCode !== "—" ? `${stateName} (${stateCode})` : stateName
  };
}

function buildPrintableInvoiceHtml({ order, invoiceNumber, invoiceDate, calc, stampSrc = "/enytm-stamp.png" }) {
  const formattedDate = formatInvoiceDateDisplay(invoiceDate, order?.createdAt);
  const rowsHtml = calc.lines.map((line) => `
    <tr>
      <td class="col-sr">${line.srNo}</td>
      <td class="col-desc">
        <strong>${escapeHtml(line.description)}</strong>
        ${line.sku ? `<div class="sku-sub">SKU: ${escapeHtml(line.sku)}</div>` : ""}
      </td>
      <td class="col-hsn"><strong>${escapeHtml(line.hsn)}</strong></td>
      <td class="col-qty">${line.qty}</td>
      <td class="col-uqc">${escapeHtml(line.uqc)}</td>
      <td class="col-num">${fmt2(line.totalValue)}</td>
      <td class="col-num">${fmt2(line.discount)}</td>
      <td class="col-num"><strong>${fmt2(line.taxableValue)}</strong></td>
    </tr>
  `).join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Tax Invoice ${escapeHtml(invoiceNumber)} - ENYTM APPARELS</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    font-family: "Inter", "Segoe UI", Arial, sans-serif;
    color: #111111;
    background: #ffffff;
    font-size: 11px;
    line-height: 1.4;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .inv-sheet {
    width: 100%;
    max-width: 780px;
    margin: 0 auto;
    padding: 10px 14px;
    background: #ffffff;
  }
  .inv-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2.2px solid #111111;
    padding-bottom: 10px;
    margin-bottom: 12px;
  }
  .brand-title {
    font-size: 24px;
    font-weight: 900;
    letter-spacing: 0.04em;
    margin: 0;
    line-height: 1;
  }
  .brand-sub {
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.14em;
    margin-top: 4px;
    color: #333333;
  }
  .inv-doc-title {
    text-align: right;
  }
  .inv-doc-title h1 {
    font-size: 18px;
    font-weight: 900;
    letter-spacing: 0.06em;
    margin: 0;
  }
  .inv-doc-title p {
    font-size: 9.5px;
    letter-spacing: 0.1em;
    color: #555555;
    margin: 4px 0 0;
  }
  .inv-top-grid {
    display: grid;
    grid-template-columns: 1.25fr 0.75fr;
    border: 1px solid #bdbdbd;
    margin-bottom: 12px;
  }
  .inv-box {
    padding: 10px 12px;
  }
  .inv-box + .inv-box {
    border-left: 1px solid #bdbdbd;
  }
  .box-title {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    margin: 0 0 6px;
    color: #111111;
  }
  .supplier-line {
    font-size: 10.5px;
    margin: 2px 0;
    color: #222222;
  }
  .meta-row {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 0;
    border-bottom: 1px solid #e2e2e2;
    font-size: 10.5px;
  }
  .meta-row:last-child { border-bottom: none; }
  .meta-row span { font-weight: 700; color: #333333; }
  .meta-row strong { font-weight: 800; color: #111111; }
  .inv-party-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    border: 1px solid #bdbdbd;
    margin-bottom: 12px;
  }
  .party-line {
    font-size: 10.5px;
    margin: 3px 0;
    color: #222222;
    word-break: break-word;
  }
  .party-line strong { color: #111111; }
  .section-label {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    margin: 0 0 6px;
  }
  table.goods-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 12px;
  }
  table.goods-table th {
    background: #111111;
    color: #ffffff;
    font-size: 9.5px;
    font-weight: 700;
    text-align: left;
    padding: 7px 7px;
    border: 1px solid #111111;
  }
  table.goods-table th.col-num,
  table.goods-table td.col-num { text-align: right; }
  table.goods-table th.col-sr,
  table.goods-table td.col-sr,
  table.goods-table th.col-hsn,
  table.goods-table td.col-hsn,
  table.goods-table th.col-qty,
  table.goods-table td.col-qty,
  table.goods-table th.col-uqc,
  table.goods-table td.col-uqc { text-align: center; }
  table.goods-table td {
    padding: 7px 7px;
    border: 1px solid #cccccc;
    font-size: 10.5px;
    vertical-align: top;
  }
  .sku-sub {
    font-size: 9px;
    color: #666666;
    margin-top: 2px;
  }
  table.tax-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 10px;
  }
  table.tax-table th {
    background: #ececec;
    color: #111111;
    font-size: 9.5px;
    font-weight: 800;
    text-align: left;
    padding: 6px 8px;
    border: 1px solid #bdbdbd;
  }
  table.tax-table td {
    padding: 6px 8px;
    border: 1px solid #cccccc;
    font-size: 10.5px;
  }
  table.tax-table td.num,
  table.tax-table th.num { text-align: right; }
  table.tax-table tr.total-row td {
    font-weight: 800;
    background: #f8f8f8;
  }
  .grand-banner {
    background: #111111;
    color: #ffffff;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 9px 12px;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.04em;
    margin-bottom: 0;
  }
  .summary-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 12px;
  }
  .summary-table td {
    border: 1px solid #bdbdbd;
    padding: 7px 10px;
    font-size: 10.5px;
  }
  .summary-table td:first-child {
    width: 42%;
    font-weight: 700;
    background: #fafafa;
  }
  .sign-box {
    border: 1px solid #bdbdbd;
    padding: 10px 14px 12px;
    margin-bottom: 10px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    min-height: 76px;
  }
  .sign-left {
    font-size: 10.5px;
    font-weight: 800;
  }
  .sign-right {
    text-align: right;
  }
  .sign-stamp {
    display: block;
    height: 54px;
    width: auto;
    margin: 4px 0 4px auto;
    object-fit: contain;
    mix-blend-mode: multiply;
  }
  .sign-line {
    width: 210px;
    border-top: 1px solid #444444;
    padding-top: 4px;
    font-size: 9.5px;
    color: #444444;
  }
  .inv-footer-note {
    font-size: 9px;
    color: #555555;
    border-top: 1px solid #d4d4d4;
    padding-top: 6px;
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
</style>
</head>
<body>
  <div class="inv-sheet">
    <header class="inv-header">
      <div>
        <div class="brand-title">ENYTM</div>
        <div class="brand-sub">ENYTM APPARELS</div>
      </div>
      <div class="inv-doc-title">
        <h1>TAX INVOICE</h1>
        <p>ORIGINAL FOR RECIPIENT</p>
      </div>
    </header>

    <div class="inv-top-grid">
      <div class="inv-box">
        <div class="box-title">SUPPLIER DETAILS</div>
        <div class="supplier-line"><strong>Legal name:</strong> ${escapeHtml(SUPPLIER.legalName)}</div>
        <div class="supplier-line"><strong>Address:</strong> ${escapeHtml(SUPPLIER.address)}</div>
        <div class="supplier-line"><strong>GSTIN:</strong> ${escapeHtml(SUPPLIER.gstin)}</div>
        <div class="supplier-line"><strong>State:</strong> ${escapeHtml(SUPPLIER.state)} | <strong>State code:</strong> ${escapeHtml(SUPPLIER.stateCode)}</div>
        <div class="supplier-line"><strong>Email:</strong> ${escapeHtml(SUPPLIER.email)}</div>
      </div>
      <div class="inv-box">
        <div class="meta-row"><span>Invoice serial number</span><strong>${escapeHtml(invoiceNumber)}</strong></div>
        <div class="meta-row"><span>Invoice date</span><strong>${escapeHtml(formattedDate)}</strong></div>
        <div class="meta-row"><span>Order Ref</span><strong>${escapeHtml(order?.receipt || order?.id || "—")}</strong></div>
        <div class="meta-row"><span>HSN / SAC Code</span><strong>${escapeHtml(calc.hsnListLabel)}</strong></div>
        <div class="meta-row"><span>Payment Status</span><strong>${escapeHtml(String(order?.paymentStatus || "—").replaceAll("_", " ").toUpperCase())}</strong></div>
      </div>
    </div>

    <div class="inv-party-grid">
      <div class="inv-box">
        <div class="box-title">RECIPIENT / BILL TO</div>
        <div class="party-line"><strong>Name:</strong> ${escapeHtml(calc.customerName)}</div>
        <div class="party-line"><strong>Address:</strong> ${escapeHtml(calc.billingAddress)}</div>
        ${calc.customerPhone ? `<div class="party-line"><strong>Phone:</strong> ${escapeHtml(calc.customerPhone)}</div>` : ""}
        <div class="party-line"><strong>GSTIN/UIN (if registered):</strong> ${escapeHtml(calc.customerGstin)}</div>
        <div class="party-line"><strong>State &amp; code:</strong> ${escapeHtml(calc.stateLabel)}</div>
      </div>
      <div class="inv-box">
        <div class="box-title">DELIVERY ADDRESS (IF DIFFERENT)</div>
        <div class="party-line"><strong>Address:</strong> ${escapeHtml(calc.deliveryAddress)}</div>
        <div class="party-line"><strong>Place of supply:</strong> ${escapeHtml(calc.placeOfSupply)}</div>
        <div class="party-line"><strong>State &amp; code:</strong> ${escapeHtml(calc.stateLabel)}</div>
      </div>
    </div>

    <div class="section-label">DESCRIPTION OF GOODS</div>
    <table class="goods-table">
      <thead>
        <tr>
          <th class="col-sr">Sr.<br/>No.</th>
          <th>Description of goods</th>
          <th class="col-hsn">HSN<br/>code</th>
          <th class="col-qty">Qty</th>
          <th class="col-uqc">UQC</th>
          <th class="col-num">Total value<br/>(₹)</th>
          <th class="col-num">Discount<br/>(₹)</th>
          <th class="col-num">Taxable value<br/>(₹)</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <table class="tax-table">
      <thead>
        <tr>
          <th style="width:40%;">TAX RATE / TAX AMOUNT</th>
          <th style="width:18%;">HSN / SAC</th>
          <th style="width:16%;">RATE</th>
          <th class="num" style="width:26%;">TAX AMOUNT (₹)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>CGST</td>
          <td><strong>${escapeHtml(calc.hsnListLabel)}</strong></td>
          <td>${calc.isIntraState ? `${escapeHtml(calc.cgstRateLabel)} %` : "—"}</td>
          <td class="num">${calc.isIntraState ? fmt2(calc.cgstAmount) : "0.00"}</td>
        </tr>
        <tr>
          <td>SGST / UTGST</td>
          <td><strong>${escapeHtml(calc.hsnListLabel)}</strong></td>
          <td>${calc.isIntraState ? `${escapeHtml(calc.sgstRateLabel)} %` : "—"}</td>
          <td class="num">${calc.isIntraState ? fmt2(calc.sgstAmount) : "0.00"}</td>
        </tr>
        <tr>
          <td>IGST (where applicable)</td>
          <td><strong>${escapeHtml(calc.hsnListLabel)}</strong></td>
          <td>${!calc.isIntraState ? `${escapeHtml(calc.igstRateLabel)} %` : "—"}</td>
          <td class="num">${!calc.isIntraState ? fmt2(calc.igstAmount) : "0.00"}</td>
        </tr>
        <tr>
          <td>CESS (where applicable)</td>
          <td>—</td>
          <td>0 %</td>
          <td class="num">0.00</td>
        </tr>
        <tr class="total-row">
          <td colspan="3">Total tax</td>
          <td class="num">₹ ${fmt2(calc.totalTax)}</td>
        </tr>
      </tbody>
    </table>
    ${calc.hsnSummary && calc.hsnSummary.length > 1 ? `<div style="font-size:9px;color:#333;margin:-4px 0 8px;padding:5px 8px;border:1px solid #d4d4d4;background:#fafafa;"><strong>HSN-wise Summary:</strong> ${calc.hsnSummary.map(h => `HSN ${escapeHtml(h.hsn)} (${escapeHtml(h.rateLabel)}): Taxable ₹${fmt2(h.taxableValue)} · Tax ₹${fmt2(h.taxAmount)}`).join(" &nbsp;|&nbsp; ")}</div>` : ""}

    <div class="grand-banner">
      <span>TOTAL INVOICE VALUE (₹)</span>
      <span>₹ ${fmt2(calc.grandTotal)}</span>
    </div>
    <table class="summary-table">
      <tr>
        <td>Amount in words</td>
        <td><strong>${escapeHtml(calc.amountInWords)}</strong></td>
      </tr>
      <tr>
        <td>Whether tax is payable on reverse charge basis</td>
        <td><strong>${escapeHtml(calc.reverseCharge)}</strong></td>
      </tr>
    </table>

    <div class="sign-box">
      <div class="sign-left">For ENYTM APPARELS</div>
      <div class="sign-right">
        <div style="font-size:10px;font-weight:700;margin-bottom:2px;">Authorised Signatory</div>
        ${stampSrc ? `<img class="sign-stamp" src="${escapeHtml(stampSrc)}" alt="ENYTM APPARELS Proprietor Stamp" />` : `<div style="height:24px;"></div>`}
        <div class="sign-line">Signature / digital signature of supplier or authorised representative</div>
      </div>
    </div>

    <div class="inv-footer-note">
      <span>This is a computer-generated GST Tax Invoice issued by ENYTM APPARELS.</span>
      <span>ENYTM APPARELS | Page 1</span>
    </div>
  </div>
</body>
</html>`;
}

export default function AdminTaxInvoiceModal({ order, onClose, onOrderUpdated, api }) {
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [stampDataUrl, setStampDataUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(enytmStampImg)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!blob || cancelled) return;
        const reader = new FileReader();
        reader.onloadend = () => {
          if (!cancelled && typeof reader.result === "string") {
            setStampDataUrl(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const [invoiceNumber, setInvoiceNumber] = useState(order?.invoiceNumber || "");
  const [invoiceDate, setInvoiceDate] = useState(
    order?.invoiceDate || new Date(order?.createdAt || Date.now()).toISOString().slice(0, 10)
  );
  const [customerGstin, setCustomerGstin] = useState(order?.invoiceMeta?.customerGstin || "");
  const [gstRateMode, setGstRateMode] = useState(order?.invoiceMeta?.gstRateMode || "auto");
  const [hsnOverride, setHsnOverride] = useState(order?.invoiceMeta?.hsnOverride || "");
  const [itemHsnOverrides, setItemHsnOverrides] = useState(order?.invoiceMeta?.itemHsnOverrides || {});
  const [supplyTypeOverride, setSupplyTypeOverride] = useState(order?.invoiceMeta?.supplyTypeOverride || "auto");
  const [reverseCharge, setReverseCharge] = useState(order?.invoiceMeta?.reverseCharge || "NO");
  const [deliveryAddressOverride, setDeliveryAddressOverride] = useState(order?.invoiceMeta?.deliveryAddressOverride || "");

  // Ensure an official sequential invoiceNumber is assigned and persisted in MongoDB when opened
  useEffect(() => {
    if (!order?.id) return;
    setInvoiceNumber(order.invoiceNumber || "");
    setInvoiceDate(order.invoiceDate || new Date(order.createdAt || Date.now()).toISOString().slice(0, 10));
    setCustomerGstin(order.invoiceMeta?.customerGstin || "");
    setGstRateMode(order.invoiceMeta?.gstRateMode || "auto");
    setHsnOverride(order.invoiceMeta?.hsnOverride || "");
    setItemHsnOverrides(order.invoiceMeta?.itemHsnOverrides || {});
    setSupplyTypeOverride(order.invoiceMeta?.supplyTypeOverride || "auto");
    setReverseCharge(order.invoiceMeta?.reverseCharge || "NO");
    setDeliveryAddressOverride(order.invoiceMeta?.deliveryAddressOverride || "");

    if (!order.invoiceNumber) {
      setBusy(true);
      api(`/admin/orders/${order.id}/invoice`, { method: "POST", body: JSON.stringify({}) })
        .then((res) => {
          if (res?.order) {
            setInvoiceNumber(res.order.invoiceNumber || "");
            setInvoiceDate(res.order.invoiceDate || new Date(res.order.createdAt || Date.now()).toISOString().slice(0, 10));
            onOrderUpdated?.(res.order);
          }
        })
        .catch(() => {
          setInvoiceNumber(order.receipt || `INV-${String(order.id).slice(0, 8).toUpperCase()}`);
        })
        .finally(() => setBusy(false));
    }
  }, [order?.id]);

  const calc = useMemo(
    () => buildInvoiceComputation(order, {
      customerGstin,
      gstRateMode,
      hsnOverride,
      itemHsnOverrides,
      supplyTypeOverride,
      reverseCharge,
      deliveryAddressOverride
    }),
    [order, customerGstin, gstRateMode, hsnOverride, itemHsnOverrides, supplyTypeOverride, reverseCharge, deliveryAddressOverride]
  );

  const effectiveInvoiceNumber = invoiceNumber || order?.receipt || `ENYTM-${String(order?.id || "").slice(0, 8).toUpperCase()}`;

  const saveInvoiceDetails = async () => {
    if (!order?.id) return;
    setSaving(true);
    setStatusNote("");
    try {
      const res = await api(`/admin/orders/${order.id}/invoice`, {
        method: "POST",
        body: JSON.stringify({
          invoiceNumber: effectiveInvoiceNumber,
          invoiceDate,
          customerGstin,
          gstRateMode,
          hsnOverride,
          itemHsnOverrides,
          supplyTypeOverride,
          reverseCharge,
          deliveryAddressOverride
        })
      });
      if (res?.order) {
        onOrderUpdated?.(res.order);
      }
      setStatusNote("Invoice details saved to order record.");
      setShowEditor(false);
    } catch (e) {
      setStatusNote(e.message || "Could not save invoice details.");
    } finally {
      setSaving(false);
    }
  };

  const resolvePrintableStampSrc = () => {
    if (stampDataUrl) return stampDataUrl;
    if (typeof window !== "undefined") {
      try {
        return new URL(enytmStampImg, window.location.origin).href;
      } catch {
        return enytmStampImg;
      }
    }
    return enytmStampImg;
  };

  const handlePrintOrSavePdf = () => {
    const html = buildPrintableInvoiceHtml({
      order,
      invoiceNumber: effectiveInvoiceNumber,
      invoiceDate,
      calc,
      stampSrc: resolvePrintableStampSrc()
    });
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();

    iframe.onload = () => {
      setTimeout(() => {
        try {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
        } finally {
          setTimeout(() => {
            try { document.body.removeChild(iframe); } catch {}
          }, 1500);
        }
      }, 150);
    };
  };

  const handleDownloadHtml = () => {
    const html = buildPrintableInvoiceHtml({
      order,
      invoiceNumber: effectiveInvoiceNumber,
      invoiceDate,
      calc,
      stampSrc: resolvePrintableStampSrc()
    });
    const safeName = effectiveInvoiceNumber.replace(/[^a-zA-Z0-9_-]+/g, "-");
    const blob = new Blob([html], { type: "text/html;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Tax-Invoice-${safeName}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!order) return null;

  return (
    <div
      className="enytm-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Tax Invoice Generator"
      onClick={onClose}
      style={{ padding: "18px", overflowY: "auto" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "880px",
          maxHeight: "92vh",
          overflowY: "auto",
          background: "#121212",
          border: "1px solid #2f2a22",
          borderRadius: "10px",
          boxShadow: "0 24px 60px rgba(0,0,0,0.7)",
          display: "flex",
          flexDirection: "column"
        }}
      >
        {/* TOP TOOLBAR */}
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
          padding: "14px 18px",
          borderBottom: "1px solid #262626",
          background: "#161513",
          position: "sticky",
          top: 0,
          zIndex: 5
        }}>
          <div>
            <p style={{ margin: 0, fontSize: "10px", letterSpacing: ".14em", color: "#c5b398", fontWeight: 800 }}>
              GST TAX INVOICE GENERATOR
            </p>
            <h3 style={{ margin: "2px 0 0", fontSize: "15px", color: "#fff", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span>{busy ? "Assigning Invoice Number..." : effectiveInvoiceNumber}</span>
              <span style={{
                fontSize: "10.5px",
                fontWeight: 700,
                letterSpacing: ".06em",
                padding: "2px 8px",
                borderRadius: "4px",
                background: "#262015",
                border: "1px solid #5c4c33",
                color: "#e8d2b0"
              }}>
                HSN: {calc.hsnListLabel}
              </span>
            </h3>
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn outline"
              onClick={() => setShowEditor(v => !v)}
              style={{ padding: "8px 12px", fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <SlidersHorizontal size={13} />
              {showEditor ? "HIDE GST OPTIONS" : "EDIT GST / DETAILS"}
            </button>
            <button
              type="button"
              className="btn outline"
              onClick={handleDownloadHtml}
              style={{ padding: "8px 12px", fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <Download size={13} />
              DOWNLOAD HTML
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={handlePrintOrSavePdf}
              style={{ padding: "8px 14px", fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <Printer size={14} />
              PRINT / SAVE PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice modal"
              style={{
                background: "#1e1e1e",
                border: "1px solid #333",
                color: "#ccc",
                width: "34px",
                height: "34px",
                borderRadius: "6px",
                display: "grid",
                placeItems: "center",
                cursor: "pointer"
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* OPTIONAL GST OVERRIDE EDITOR */}
        {showEditor && (
          <div style={{
            padding: "14px 18px",
            background: "#191816",
            borderBottom: "1px solid #2b2720",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "10px"
          }}>
            <label className="admin-product-field" style={{ margin: 0 }}>
              <span>INVOICE SERIAL NUMBER</span>
              <input value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} />
            </label>
            <label className="admin-product-field" style={{ margin: 0 }}>
              <span>INVOICE DATE</span>
              <input type="date" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} />
            </label>
            <label className="admin-product-field" style={{ margin: 0 }}>
              <span>RECIPIENT GSTIN (OPTIONAL)</span>
              <input
                value={customerGstin}
                placeholder="Unregistered"
                onChange={e => setCustomerGstin(e.target.value.toUpperCase())}
              />
            </label>
            <label className="admin-product-field" style={{ margin: 0 }}>
              <span>GST RATE</span>
              <select value={gstRateMode} onChange={e => setGstRateMode(e.target.value)}>
                <option value="auto">Auto (5% Polos &amp; ≤ ₹1000 / 12% &gt; ₹1000)</option>
                <option value="5">5% (2.5% + 2.5%)</option>
                <option value="12">12% (6% + 6%)</option>
                <option value="18">18% (9% + 9%)</option>
                <option value="0">0% (Exempt)</option>
              </select>
            </label>
            <label className="admin-product-field" style={{ margin: 0 }}>
              <span>SUPPLY TYPE</span>
              <select value={supplyTypeOverride} onChange={e => setSupplyTypeOverride(e.target.value)}>
                <option value="auto">Auto ({calc.isIntraState ? "Intra-State · CGST+SGST" : "Inter-State · IGST"})</option>
                <option value="intra">Intra-State (CGST + SGST)</option>
                <option value="inter">Inter-State (IGST)</option>
              </select>
            </label>
            <label className="admin-product-field" style={{ margin: 0 }}>
              <span>HSN CODE OVERRIDE (ALL ITEMS)</span>
              <input value={hsnOverride} placeholder="Auto (6109 / 6105)" onChange={e => setHsnOverride(e.target.value)} />
              <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginTop: "4px" }}>
                {["", "6109", "6105", "6110", "6103"].map(code => (
                  <button
                    key={code || "auto"}
                    type="button"
                    onClick={() => setHsnOverride(code)}
                    style={{
                      padding: "2px 7px",
                      fontSize: "10px",
                      fontWeight: 700,
                      border: String(hsnOverride || "").trim() === code ? "1px solid #c8b69a" : "1px solid #333",
                      background: String(hsnOverride || "").trim() === code ? "#2a2319" : "#151515",
                      color: String(hsnOverride || "").trim() === code ? "#f5e6cc" : "#aaa",
                      cursor: "pointer"
                    }}
                  >
                    {code || "Auto"}
                  </button>
                ))}
              </div>
            </label>
            <label className="admin-product-field" style={{ margin: 0 }}>
              <span>REVERSE CHARGE</span>
              <select value={reverseCharge} onChange={e => setReverseCharge(e.target.value)}>
                <option value="NO">NO</option>
                <option value="YES">YES</option>
              </select>
            </label>
            {Array.isArray(order?.items) && order.items.length > 0 && (
              <div className="admin-product-field" style={{ margin: 0, gridColumn: "1 / -1" }}>
                <span>ITEM-WISE HSN CODES</span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "8px", marginTop: "4px" }}>
                  {order.items.map((it, idx) => {
                    const resolved = resolveHsnCode(it, String(itemHsnOverrides?.[idx] || "").trim() || hsnOverride);
                    return (
                      <div key={idx} style={{ display: "flex", alignItems: "center", gap: "8px", background: "#141414", border: "1px solid #2b2b2b", padding: "6px 8px", borderRadius: "4px" }}>
                        <span style={{ flex: 1, fontSize: "11px", color: "#ddd", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {idx + 1}. {it.name || it.baseName || "Item"}
                        </span>
                        <input
                          value={itemHsnOverrides?.[idx] ?? ""}
                          placeholder={resolved}
                          onChange={(e) => {
                            const val = e.target.value;
                            setItemHsnOverrides(prev => ({ ...(prev || {}), [idx]: val }));
                          }}
                          style={{ width: "84px", padding: "4px 6px", fontSize: "11px", textAlign: "center" }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <label className="admin-product-field" style={{ margin: 0, gridColumn: "1 / -1" }}>
              <span>DELIVERY ADDRESS OVERRIDE (LEAVE BLANK IF SAME AS BILLING)</span>
              <input
                value={deliveryAddressOverride}
                placeholder={calc.billingAddress}
                onChange={e => setDeliveryAddressOverride(e.target.value)}
              />
            </label>
            <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: "10px" }}>
              <button
                type="button"
                className="btn primary"
                disabled={saving}
                onClick={saveInvoiceDetails}
                style={{ padding: "8px 14px", fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <Save size={13} />
                {saving ? "SAVING..." : "SAVE INVOICE DETAILS"}
              </button>
              {statusNote && (
                <span style={{ fontSize: "11px", color: "#4ade80", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                  <CheckCircle size={13} /> {statusNote}
                </span>
              )}
            </div>
          </div>
        )}

        {/* CRISP WHITE A4 TAX INVOICE PREVIEW */}
        <div style={{ padding: "20px", background: "#1b1b1b" }}>
          <div style={{
            background: "#ffffff",
            color: "#111111",
            maxWidth: "780px",
            margin: "0 auto",
            padding: "24px 28px",
            borderRadius: "4px",
            boxShadow: "0 12px 30px rgba(0,0,0,0.4)",
            fontFamily: '"Inter", "Segoe UI", Arial, sans-serif',
            fontSize: "11px",
            lineHeight: 1.45
          }}>
            {/* HEADER */}
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              borderBottom: "2.5px solid #111",
              paddingBottom: "10px",
              marginBottom: "14px"
            }}>
              <div>
                <div style={{ fontSize: "24px", fontWeight: 900, letterSpacing: "0.04em", lineHeight: 1 }}>ENYTM</div>
                <div style={{ fontSize: "9.5px", fontWeight: 700, letterSpacing: "0.14em", marginTop: "4px", color: "#333" }}>
                  ENYTM APPARELS
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "18px", fontWeight: 900, letterSpacing: "0.06em" }}>TAX INVOICE</div>
                <div style={{ fontSize: "9.5px", letterSpacing: "0.1em", color: "#555", marginTop: "3px" }}>
                  ORIGINAL FOR RECIPIENT
                </div>
              </div>
            </div>

            {/* SUPPLIER & META GRID */}
            <div style={{ display: "grid", gridTemplateColumns: "1.25fr 0.75fr", border: "1px solid #bdbdbd", marginBottom: "12px" }}>
              <div style={{ padding: "10px 12px" }}>
                <div style={{ fontSize: "10px", fontWeight: 800, letterSpacing: "0.06em", marginBottom: "6px" }}>SUPPLIER DETAILS</div>
                <div><strong>Legal name:</strong> {SUPPLIER.legalName}</div>
                <div><strong>Address:</strong> {SUPPLIER.address}</div>
                <div><strong>GSTIN:</strong> {SUPPLIER.gstin}</div>
                <div><strong>State:</strong> {SUPPLIER.state} | <strong>State code:</strong> {SUPPLIER.stateCode}</div>
                <div><strong>Email:</strong> {SUPPLIER.email}</div>
              </div>
              <div style={{ padding: "10px 12px", borderLeft: "1px solid #bdbdbd" }}>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: "1px solid #e5e5e5" }}>
                  <span><strong>Invoice serial number</strong></span>
                  <strong>{effectiveInvoiceNumber}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid #e5e5e5" }}>
                  <span><strong>Invoice date</strong></span>
                  <strong>{formatInvoiceDateDisplay(invoiceDate, order?.createdAt)}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid #e5e5e5" }}>
                  <span><strong>Order Ref</strong></span>
                  <strong>{order?.receipt || order?.id}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid #e5e5e5" }}>
                  <span><strong>HSN / SAC Code</strong></span>
                  <strong>{calc.hsnListLabel}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0" }}>
                  <span><strong>Payment</strong></span>
                  <strong>{String(order?.paymentStatus || "—").replaceAll("_", " ").toUpperCase()}</strong>
                </div>
              </div>
            </div>

            {/* RECIPIENT & DELIVERY GRID */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", border: "1px solid #bdbdbd", marginBottom: "14px" }}>
              <div style={{ padding: "10px 12px" }}>
                <div style={{ fontSize: "10px", fontWeight: 800, letterSpacing: "0.06em", marginBottom: "6px" }}>RECIPIENT / BILL TO</div>
                <div><strong>Name:</strong> {calc.customerName}</div>
                <div><strong>Address:</strong> {calc.billingAddress}</div>
                {calc.customerPhone && <div><strong>Phone:</strong> {calc.customerPhone}</div>}
                <div><strong>GSTIN/UIN (if registered):</strong> {calc.customerGstin}</div>
                <div><strong>State &amp; code:</strong> {calc.stateLabel}</div>
              </div>
              <div style={{ padding: "10px 12px", borderLeft: "1px solid #bdbdbd" }}>
                <div style={{ fontSize: "10px", fontWeight: 800, letterSpacing: "0.06em", marginBottom: "6px" }}>DELIVERY ADDRESS (IF DIFFERENT)</div>
                <div><strong>Address:</strong> {calc.deliveryAddress}</div>
                <div><strong>Place of supply:</strong> {calc.placeOfSupply}</div>
                <div><strong>State &amp; code:</strong> {calc.stateLabel}</div>
              </div>
            </div>

            {/* GOODS TABLE */}
            <div style={{ fontSize: "10px", fontWeight: 800, letterSpacing: "0.06em", marginBottom: "6px" }}>
              DESCRIPTION OF GOODS
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "12px" }}>
              <thead>
                <tr style={{ background: "#111", color: "#fff", fontSize: "9.5px" }}>
                  <th style={{ padding: "7px 6px", border: "1px solid #111", textAlign: "center" }}>Sr.<br />No.</th>
                  <th style={{ padding: "7px 8px", border: "1px solid #111", textAlign: "left" }}>Description of goods</th>
                  <th style={{ padding: "7px 6px", border: "1px solid #111", textAlign: "center" }}>HSN<br />code</th>
                  <th style={{ padding: "7px 6px", border: "1px solid #111", textAlign: "center" }}>Qty</th>
                  <th style={{ padding: "7px 6px", border: "1px solid #111", textAlign: "center" }}>UQC</th>
                  <th style={{ padding: "7px 8px", border: "1px solid #111", textAlign: "right" }}>Total value<br />(₹)</th>
                  <th style={{ padding: "7px 8px", border: "1px solid #111", textAlign: "right" }}>Discount<br />(₹)</th>
                  <th style={{ padding: "7px 8px", border: "1px solid #111", textAlign: "right" }}>Taxable value<br />(₹)</th>
                </tr>
              </thead>
              <tbody>
                {calc.lines.map((line) => (
                  <tr key={line.srNo}>
                    <td style={{ padding: "7px 6px", border: "1px solid #ccc", textAlign: "center" }}>{line.srNo}</td>
                    <td style={{ padding: "7px 8px", border: "1px solid #ccc" }}>
                      <strong>{line.description}</strong>
                      {line.sku && <div style={{ fontSize: "9px", color: "#666" }}>SKU: {line.sku}</div>}
                    </td>
                    <td style={{ padding: "7px 6px", border: "1px solid #ccc", textAlign: "center", fontWeight: 700 }}>{line.hsn}</td>
                    <td style={{ padding: "7px 6px", border: "1px solid #ccc", textAlign: "center" }}>{line.qty}</td>
                    <td style={{ padding: "7px 6px", border: "1px solid #ccc", textAlign: "center" }}>{line.uqc}</td>
                    <td style={{ padding: "7px 8px", border: "1px solid #ccc", textAlign: "right" }}>{fmt2(line.totalValue)}</td>
                    <td style={{ padding: "7px 8px", border: "1px solid #ccc", textAlign: "right" }}>{fmt2(line.discount)}</td>
                    <td style={{ padding: "7px 8px", border: "1px solid #ccc", textAlign: "right" }}><strong>{fmt2(line.taxableValue)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* TAX TABLE */}
            <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "10px" }}>
              <thead>
                <tr style={{ background: "#ececec", fontSize: "9.5px" }}>
                  <th style={{ padding: "6px 8px", border: "1px solid #bdbdbd", textAlign: "left", width: "40%" }}>TAX RATE / TAX AMOUNT</th>
                  <th style={{ padding: "6px 8px", border: "1px solid #bdbdbd", textAlign: "left", width: "18%" }}>HSN / SAC</th>
                  <th style={{ padding: "6px 8px", border: "1px solid #bdbdbd", textAlign: "left", width: "16%" }}>RATE</th>
                  <th style={{ padding: "6px 8px", border: "1px solid #bdbdbd", textAlign: "right", width: "26%" }}>TAX AMOUNT (₹)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc" }}>CGST</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc", fontWeight: 700 }}>{calc.hsnListLabel}</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc" }}>{calc.isIntraState ? `${calc.cgstRateLabel} %` : "—"}</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc", textAlign: "right" }}>{calc.isIntraState ? fmt2(calc.cgstAmount) : "0.00"}</td>
                </tr>
                <tr>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc" }}>SGST / UTGST</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc", fontWeight: 700 }}>{calc.hsnListLabel}</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc" }}>{calc.isIntraState ? `${calc.sgstRateLabel} %` : "—"}</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc", textAlign: "right" }}>{calc.isIntraState ? fmt2(calc.sgstAmount) : "0.00"}</td>
                </tr>
                <tr>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc" }}>IGST (where applicable)</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc", fontWeight: 700 }}>{calc.hsnListLabel}</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc" }}>{!calc.isIntraState ? `${calc.igstRateLabel} %` : "—"}</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc", textAlign: "right" }}>{!calc.isIntraState ? fmt2(calc.igstAmount) : "0.00"}</td>
                </tr>
                <tr>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc" }}>CESS (where applicable)</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc" }}>—</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc" }}>0 %</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc", textAlign: "right" }}>0.00</td>
                </tr>
                <tr style={{ background: "#f7f7f7", fontWeight: 800 }}>
                  <td colSpan="3" style={{ padding: "6px 8px", border: "1px solid #ccc" }}>Total tax</td>
                  <td style={{ padding: "6px 8px", border: "1px solid #ccc", textAlign: "right" }}>₹ {fmt2(calc.totalTax)}</td>
                </tr>
              </tbody>
            </table>
            {calc.hsnSummary && calc.hsnSummary.length > 1 && (
              <div style={{ fontSize: "9.5px", color: "#333", margin: "-2px 0 10px", padding: "6px 8px", border: "1px solid #d4d4d4", background: "#fafafa" }}>
                <strong>HSN-wise Summary:</strong>{" "}
                {calc.hsnSummary.map((h) => `HSN ${h.hsn} (${h.rateLabel}): Taxable ₹${fmt2(h.taxableValue)} · Tax ₹${fmt2(h.taxAmount)}`).join("  |  ")}
              </div>
            )}

            {/* TOTAL INVOICE VALUE */}
            <div style={{
              background: "#111",
              color: "#fff",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "9px 12px",
              fontSize: "12px",
              fontWeight: 800
            }}>
              <span>TOTAL INVOICE VALUE (₹)</span>
              <span>₹ {fmt2(calc.grandTotal)}</span>
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "12px" }}>
              <tbody>
                <tr>
                  <td style={{ width: "42%", border: "1px solid #bdbdbd", padding: "7px 10px", fontWeight: 700, background: "#fafafa" }}>Amount in words</td>
                  <td style={{ border: "1px solid #bdbdbd", padding: "7px 10px" }}><strong>{calc.amountInWords}</strong></td>
                </tr>
                <tr>
                  <td style={{ border: "1px solid #bdbdbd", padding: "7px 10px", fontWeight: 700, background: "#fafafa" }}>Whether tax is payable on reverse charge basis</td>
                  <td style={{ border: "1px solid #bdbdbd", padding: "7px 10px" }}><strong>{calc.reverseCharge}</strong></td>
                </tr>
              </tbody>
            </table>

            {/* SIGNATURE BLOCK */}
            <div style={{
              border: "1px solid #bdbdbd",
              padding: "10px 14px",
              marginBottom: "10px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              minHeight: "76px"
            }}>
              <div style={{ fontWeight: 800 }}>For ENYTM APPARELS</div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "10px", fontWeight: 700, marginBottom: "4px" }}>Authorised Signatory</div>
                <img
                  src={enytmStampImg}
                  alt="ENYTM APPARELS Proprietor Stamp"
                  style={{
                    display: "block",
                    height: "54px",
                    width: "auto",
                    margin: "4px 0 4px auto",
                    objectFit: "contain",
                    mixBlendMode: "multiply"
                  }}
                />
                <div style={{ width: "220px", borderTop: "1px solid #444", paddingTop: "4px", fontSize: "9.5px", color: "#444" }}>
                  Signature / digital signature of supplier or authorised representative
                </div>
              </div>
            </div>

            {/* FOOTER */}
            <div style={{
              borderTop: "1px solid #d4d4d4",
              paddingTop: "6px",
              display: "flex",
              justifyContent: "space-between",
              fontSize: "9px",
              color: "#555"
            }}>
              <span>This is a computer-generated GST Tax Invoice issued by ENYTM APPARELS.</span>
              <span>ENYTM APPARELS | Page 1</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
