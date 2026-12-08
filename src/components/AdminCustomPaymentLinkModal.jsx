import React, { useEffect, useState } from "react";
import { X, Mail, CheckCircle, AlertCircle, Copy, Check, IndianRupee } from "lucide-react";

export default function AdminCustomPaymentLinkModal({ design, totalAmount, api, onClose, onSent, notify }) {
  const idVal = design?.customId || design?.id || "";
  const defaultAmount = Math.max(
    1,
    Math.round(Number(design?.requestedPaymentAmount || totalAmount || design?.pricing?.orderTotal || design?.totalPrice || 0))
  );

  const [step, setStep] = useState("form"); // "form" | "confirm" | "sent"
  const [email, setEmail] = useState(design?.customer?.email || design?.paymentLinkSentTo || "");
  const [amount, setAmount] = useState(defaultAmount > 0 ? String(defaultAmount) : "");
  const [note, setNote] = useState(design?.requestedPaymentNote || "Custom T-Shirt Order Payment");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentInfo, setSentInfo] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setStep("form");
    setEmail(design?.customer?.email || design?.paymentLinkSentTo || "");
    setAmount(defaultAmount > 0 ? String(defaultAmount) : "");
    setNote(design?.requestedPaymentNote || "Custom T-Shirt Order Payment");
    setError("");
    setSentInfo(null);
  }, [idVal]);

  if (!design) return null;

  const parsedAmount = Math.round(Number(amount || 0));
  const cleanEmail = String(email || "").trim();

  const handleContinueToConfirm = (e) => {
    e.preventDefault();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError("Please enter a valid customer email address.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < 1) {
      setError("Please enter a valid payment amount (minimum ₹1).");
      return;
    }
    setStep("confirm");
  };

  const handleConfirmAndSend = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await api(`/admin/custom-designs/${encodeURIComponent(idVal)}/payment-link`, {
        method: "POST",
        body: JSON.stringify({
          to: cleanEmail,
          amount: parsedAmount,
          note: String(note || "").trim()
        })
      });
      setSentInfo(res);
      setStep("sent");
      notify?.(`Payment link (₹${parsedAmount.toLocaleString("en-IN")}) emailed to ${cleanEmail}.`);
      if (res?.design) onSent?.(res.design);
    } catch (e) {
      setError(e?.message || "Could not send payment link email.");
      notify?.(e?.message || "Failed to send payment link.", "err");
    } finally {
      setBusy(false);
    }
  };

  const copyUrl = async (url) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { }
  };

  return (
    <div
      className="enytm-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Send Custom Order Payment Link"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "500px",
          background: "#121212",
          border: "1px solid #352e24",
          borderRadius: "10px",
          boxShadow: "0 24px 60px rgba(0,0,0,0.75)",
          overflow: "hidden"
        }}
      >
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "16px 20px",
          borderBottom: "1px solid #262626",
          background: "#161513"
        }}>
          <div>
            <p style={{ margin: 0, fontSize: "10px", letterSpacing: ".14em", color: "#c5b398", fontWeight: 800 }}>
              CUSTOM ORDER PAYMENT LINK
            </p>
            <h3 style={{ margin: "3px 0 0", fontSize: "15px", color: "#fff" }}>{idVal}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment link modal"
            style={{
              background: "#1f1f1f",
              border: "1px solid #333",
              color: "#ccc",
              width: "32px",
              height: "32px",
              borderRadius: "6px",
              display: "grid",
              placeItems: "center",
              cursor: "pointer"
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: "20px" }}>
          {step === "form" && (
            <form onSubmit={handleContinueToConfirm} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{
                background: "#181613",
                border: "1px solid #2d261d",
                borderRadius: "6px",
                padding: "10px 14px",
                display: "flex",
                justifyContent: "space-between",
                fontSize: "12px",
                color: "#bbb"
              }}>
                <span>Estimated Design Total</span>
                <strong style={{ color: "#e6c69c" }}>₹{Number(totalAmount || 0).toLocaleString("en-IN")}</strong>
              </div>

              <label className="admin-product-field" style={{ margin: 0 }}>
                <span>CUSTOMER EMAIL *</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="customer@example.com"
                />
              </label>

              <label className="admin-product-field" style={{ margin: 0 }}>
                <span>PAYMENT AMOUNT (₹) *</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={amount}
                  onChange={e => setAmount(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="Enter exact amount in ₹"
                  style={{ fontSize: "16px", fontWeight: 800, color: "#4ade80" }}
                />
              </label>

              <label className="admin-product-field" style={{ margin: 0 }}>
                <span>PAYMENT NOTE (SHOWN IN EMAIL)</span>
                <input
                  type="text"
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  placeholder="e.g. Full Payment / 50% Advance Deposit"
                />
              </label>

              {error && (
                <div style={{ color: "#f87171", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <AlertCircle size={14} /> {error}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "6px" }}>
                <button type="button" className="btn outline" onClick={onClose}>CANCEL</button>
                <button type="submit" className="btn primary">REVIEW &amp; CONFIRM AMOUNT →</button>
              </div>
            </form>
          )}

          {step === "confirm" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{
                background: "rgba(230, 198, 156, 0.08)",
                border: "1px solid rgba(230, 198, 156, 0.45)",
                borderRadius: "8px",
                padding: "16px"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#e6c69c", fontSize: "11px", fontWeight: 800, letterSpacing: ".1em", marginBottom: "10px" }}>
                  <IndianRupee size={14} /> CONFIRM PAYMENT AMOUNT BEFORE SENDING
                </div>
                <div style={{ fontSize: "26px", fontWeight: 900, color: "#4ade80", marginBottom: "10px" }}>
                  ₹{parsedAmount.toLocaleString("en-IN")}
                </div>
                <div style={{ fontSize: "12.5px", color: "#d6cfc4", display: "flex", flexDirection: "column", gap: "4px" }}>
                  <span>Recipient: <strong style={{ color: "#fff" }}>{design?.customer?.name || "Customer"} ({cleanEmail})</strong></span>
                  <span>Custom ID: <strong style={{ color: "#fff" }}>{idVal}</strong></span>
                  {note && <span>Note: <strong style={{ color: "#fff" }}>{note}</strong></span>}
                </div>
                <p style={{ margin: "12px 0 0", fontSize: "11.5px", color: "#a9a296" }}>
                  An ENYTM-branded email with a secure Razorpay checkout link for <strong style={{ color: "#fff" }}>₹{parsedAmount.toLocaleString("en-IN")}</strong> will be sent immediately.
                </p>
              </div>

              {error && (
                <div style={{ color: "#f87171", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <AlertCircle size={14} /> {error}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                <button type="button" className="btn outline" disabled={busy} onClick={() => setStep("form")}>
                  ← EDIT AMOUNT
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy}
                  onClick={handleConfirmAndSend}
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <Mail size={14} />
                  {busy ? "SENDING LINK..." : `CONFIRM ₹${parsedAmount.toLocaleString("en-IN")} & SEND LINK`}
                </button>
              </div>
            </div>
          )}

          {step === "sent" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{
                background: "rgba(74, 222, 128, 0.08)",
                border: "1px solid rgba(74, 222, 128, 0.35)",
                borderRadius: "8px",
                padding: "16px",
                color: "#d1fae5"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 800, color: "#4ade80", marginBottom: "6px" }}>
                  <CheckCircle size={16} /> PAYMENT LINK SENT
                </div>
                <p style={{ margin: 0, fontSize: "13px", lineHeight: 1.5 }}>
                  Emailed payment link for <strong>₹{parsedAmount.toLocaleString("en-IN")}</strong> to <strong>{sentInfo?.sentTo || cleanEmail}</strong>.
                </p>
              </div>

              {sentInfo?.paymentUrl && (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <span style={{ fontSize: "10px", color: "#9ca3af", letterSpacing: ".08em", fontWeight: 700 }}>PAYMENT LINK URL</span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <input
                      readOnly
                      value={sentInfo.paymentUrl}
                      style={{
                        flex: 1,
                        background: "#1a1a1a",
                        border: "1px solid #333",
                        color: "#ccc",
                        padding: "8px 10px",
                        fontSize: "11px",
                        borderRadius: "4px"
                      }}
                    />
                    <button
                      type="button"
                      className="btn outline"
                      onClick={() => copyUrl(sentInfo.paymentUrl)}
                      style={{ padding: "8px 12px", fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "5px" }}
                    >
                      {copied ? <Check size={13} /> : <Copy size={13} />}
                      {copied ? "COPIED" : "COPY"}
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="button" className="btn primary" onClick={onClose}>DONE</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
