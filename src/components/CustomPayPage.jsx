import React, { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { CheckCircle, ShieldCheck, AlertCircle, ArrowRight } from "lucide-react";

export default function CustomPayPage({ api, ensureRazorpayLoaded, normalizeImageUrl }) {
  const { id } = useParams();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const trackToken = searchParams.get("t") || "";
  const paidHint = searchParams.get("paid") === "1";

  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [paidSuccess, setPaidSuccess] = useState(paidHint);

  const loadInfo = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api(`/custom-designs/${encodeURIComponent(id)}/pay-info?t=${encodeURIComponent(trackToken)}`);
      setInfo(res);
      if (String(res?.paymentStatus || "").toLowerCase() === "paid") {
        setPaidSuccess(true);
      }
    } catch (e) {
      setError(e?.message || "Invalid or expired custom order payment link.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) loadInfo();
  }, [id, trackToken]);

  const handlePayNow = async () => {
    if (!info) return;
    setBusy(true);
    setError("");
    try {
      const data = await api(`/custom-designs/${encodeURIComponent(id)}/pay/order`, {
        method: "POST",
        body: JSON.stringify({ trackToken })
      });
      await ensureRazorpayLoaded();
      if (!window.Razorpay) throw new Error("Razorpay checkout could not load. Please check your connection.");

      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const callbackUrl = `${window.location.origin}/api/custom-designs/${encodeURIComponent(id)}/pay/callback?t=${encodeURIComponent(trackToken)}&returnOrigin=${encodeURIComponent(window.location.origin)}`;

      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || "INR",
        name: "ENYTM APPARELS",
        description: `Custom Design ${info.customId}`,
        order_id: data.razorpayOrderId,
        theme: { color: "#111111" },
        ...(ios ? { callback_url: callbackUrl, redirect: true } : {}),
        handler: async (response) => {
          try {
            await api(`/custom-designs/${encodeURIComponent(id)}/pay/verify`, {
              method: "POST",
              body: JSON.stringify({ ...response, trackToken })
            });
            setPaidSuccess(true);
            await loadInfo();
          } catch (err) {
            setError(err?.message || "Payment verification failed. Please contact ENYTM support.");
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => setBusy(false)
        }
      });

      rzp.on("payment.failed", (r) => {
        setError(r.error?.description || "Payment failed. Please try again.");
        setBusy(false);
      });
      rzp.open();
    } catch (e) {
      setError(e?.message || "Unable to initiate payment.");
      setBusy(false);
    }
  };

  const frontImg = info?.mockupUrls?.front ? normalizeImageUrl(info.mockupUrls.front) : "";

  return (
    <main className="account-page" style={{ minHeight: "75vh", paddingTop: "110px", paddingBottom: "80px" }}>
      <div className="page-heading compact">
        <p className="eyebrow">ENYTM CUSTOM STUDIO</p>
        <h1>CUSTOM ORDER PAYMENT</h1>
        <p>Complete your secure payment to confirm production of your custom garment.</p>
      </div>

      <section className="account-card" style={{ maxWidth: "620px", margin: "0 auto", padding: "28px" }}>
        {loading ? (
          <p className="muted" style={{ textAlign: "center", padding: "30px 0" }}>Loading custom order details...</p>
        ) : error && !info ? (
          <div style={{ textAlign: "center", padding: "20px 0" }}>
            <AlertCircle size={32} color="#f87171" style={{ marginBottom: 10 }} />
            <p style={{ color: "#f87171", marginBottom: 18 }}>{error}</p>
            <Link className="btn outline" to="/customize">RETURN TO CUSTOM STUDIO</Link>
          </div>
        ) : info ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            {paidSuccess ? (
              <div style={{
                background: "rgba(74, 222, 128, 0.08)",
                border: "1px solid rgba(74, 222, 128, 0.4)",
                borderRadius: "8px",
                padding: "18px",
                textAlign: "center"
              }}>
                <CheckCircle size={34} color="#4ade80" style={{ marginBottom: 8 }} />
                <h2 style={{ margin: "0 0 6px", fontSize: "18px", color: "#4ade80" }}>PAYMENT CONFIRMED</h2>
                <p style={{ margin: 0, fontSize: "13px", color: "#d1fae5" }}>
                  Thank you{info.customerName ? `, ${info.customerName}` : ""}! Your payment for Custom Design <strong>{info.customId}</strong> has been received.
                </p>
                {info.paymentId && (
                  <p style={{ margin: "8px 0 0", fontSize: "11px", color: "#9ca3af" }}>
                    Payment Ref: <code>{info.paymentId}</code>
                  </p>
                )}
              </div>
            ) : null}

            <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap", background: "#141414", border: "1px solid #262626", borderRadius: "8px", padding: "14px" }}>
              {frontImg && (
                <img
                  src={frontImg}
                  alt={info.customId}
                  style={{ width: "84px", height: "100px", objectFit: "contain", background: "#0d0d0d", borderRadius: "4px" }}
                />
              )}
              <div style={{ flex: 1, minWidth: "200px", display: "flex", flexDirection: "column", gap: "4px", fontSize: "13px" }}>
                <span style={{ fontSize: "10px", letterSpacing: ".12em", color: "#c5b398", fontWeight: 800 }}>
                  {info.customId}
                </span>
                <strong style={{ color: "#fff", fontSize: "15px" }}>Custom Oversized Tee — {info.color}</strong>
                <span style={{ color: "#aaa" }}>Size(s): {info.sizes} · Qty: {info.quantity} · {String(info.placement || "").toUpperCase()}</span>
                {info.customText && <span style={{ color: "#ccc" }}>Text: "{info.customText}"</span>}
                {info.note && <span style={{ color: "#e6c69c", fontSize: "12px" }}>{info.note}</span>}
              </div>
            </div>

            <div style={{
              background: "#161411",
              border: "1px solid #352e24",
              borderRadius: "8px",
              padding: "16px 18px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}>
              <div>
                <span style={{ fontSize: "10px", letterSpacing: ".12em", color: "#a9a296", fontWeight: 700, display: "block" }}>
                  {paidSuccess ? "AMOUNT PAID" : "AMOUNT PAYABLE"}
                </span>
                <strong style={{ fontSize: "24px", color: "#e6c69c" }}>
                  ₹{Number(paidSuccess && info.amountPaid > 0 ? info.amountPaid : info.payableAmount || 0).toLocaleString("en-IN")}
                </strong>
              </div>
              <span style={{
                padding: "5px 10px",
                borderRadius: "4px",
                fontSize: "11px",
                fontWeight: 800,
                background: paidSuccess ? "rgba(74,222,128,0.14)" : "rgba(230,198,156,0.14)",
                color: paidSuccess ? "#4ade80" : "#e6c69c",
                border: `1px solid ${paidSuccess ? "rgba(74,222,128,0.4)" : "rgba(230,198,156,0.4)"}`
              }}>
                {paidSuccess ? "PAID" : "AWAITING PAYMENT"}
              </span>
            </div>

            {error && (
              <div style={{ color: "#f87171", fontSize: "12.5px", display: "flex", alignItems: "center", gap: "6px" }}>
                <AlertCircle size={15} /> {error}
              </div>
            )}

            {!paidSuccess ? (
              <button
                type="button"
                className="btn primary full"
                disabled={busy}
                onClick={handlePayNow}
                style={{ padding: "15px", fontSize: "13px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "8px" }}
              >
                <span>{busy ? "OPENING RAZORPAY..." : `PAY ₹${Number(info.payableAmount || 0).toLocaleString("en-IN")} SECURELY`}</span>
                {!busy && <ArrowRight size={15} />}
              </button>
            ) : (
              <Link className="btn outline full" to="/shop" style={{ textAlign: "center" }}>
                CONTINUE SHOPPING
              </Link>
            )}

            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", fontSize: "11px", color: "#888" }}>
              <ShieldCheck size={14} color="#c5b398" />
              <span>256-bit Encrypted Payment via Razorpay · ENYTM APPARELS</span>
            </div>
          </div>
        ) : null}
      </section>
    </main>
  );
}
