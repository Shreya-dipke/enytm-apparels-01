// ============================================================================
// ENYTM LUXURY "FLY TO CART" ANIMATION ENGINE
// Animates product thumbnail in a parabolic arc directly into the shopping cart
// ============================================================================

export function flyToCart({
  imageUrl,
  startElement,
  event,
  onComplete
} = {}) {
  try {
    // Only run in browser environment
    if (typeof window === "undefined" || typeof document === "undefined") return;

    // 1. Locate visible Cart Target in Navbar / Subnav
    let targetEl = null;
    let targetRect = null;

    const potentialTargets = Array.from(document.querySelectorAll(".nav-cart-target, [aria-label*='Cart'], [aria-label*='cart'], a[href='/cart']"));
    for (const el of potentialTargets) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top >= -10 && r.bottom <= window.innerHeight + 60) {
        targetEl = el;
        targetRect = r;
        break;
      }
    }

    // Fallback if no target found
    if (!targetRect) {
      targetRect = {
        left: window.innerWidth - 50,
        top: 25,
        width: 32,
        height: 32
      };
    }

    const endX = targetRect.left + targetRect.width / 2;
    const endY = targetRect.top + targetRect.height / 2;

    // 2. Locate Origin / Starting Coordinates
    let startX = window.innerWidth / 2;
    let startY = window.innerHeight / 2;
    let initialSize = 80;

    if (startElement && typeof startElement.getBoundingClientRect === "function") {
      const r = startElement.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        startX = r.left + r.width / 2;
        startY = r.top + r.height / 2;
        initialSize = Math.min(100, Math.max(64, Math.min(r.width, r.height)));
      }
    } else if (event && typeof event.clientX === "number") {
      startX = event.clientX;
      startY = event.clientY;
    }

    // 3. Normalize Image Source
    let resolvedImg = imageUrl;
    if (!resolvedImg && startElement) {
      // Try to find image inside start element or nearby card
      const parentCard = startElement.closest(".product-card, .product-page, .pdp-gallery-wrap, .customize-studio");
      const imgInParent = parentCard?.querySelector("img");
      if (imgInParent?.src) resolvedImg = imgInParent.src;
    }

    // Fallback placeholder image if none found
    if (!resolvedImg) {
      resolvedImg = "/customize/tee-front-offwhite.jpg";
    }

    // 4. Create Container Portal if not existing
    let portal = document.getElementById("enytm-fly-portal");
    if (!portal) {
      portal = document.createElement("div");
      portal.id = "enytm-fly-portal";
      portal.className = "enytm-fly-portal";
      document.body.appendChild(portal);
    }

    // 5. Create Flying Clone Element
    const flyEl = document.createElement("div");
    flyEl.className = "enytm-flying-product";
    flyEl.style.width = `${initialSize}px`;
    flyEl.style.height = `${initialSize}px`;

    const imgEl = document.createElement("img");
    imgEl.src = resolvedImg;
    imgEl.alt = "Cart product";
    imgEl.className = "enytm-flying-img";
    imgEl.onerror = () => {
      // Fallback if image fails to load
      imgEl.src = "/customize/tee-front-offwhite.jpg";
    };

    flyEl.appendChild(imgEl);

    // Optional golden mini glow badge
    const badgeEl = document.createElement("span");
    badgeEl.className = "enytm-flying-badge";
    badgeEl.textContent = "+1";
    flyEl.appendChild(badgeEl);

    portal.appendChild(flyEl);

    // 6. Compute Arc Trajectory
    const deltaX = endX - startX;
    const deltaY = endY - startY;

    // Upward curve factor (higher arc if moving horizontally)
    const arcHeight = Math.min(120, Math.max(50, Math.abs(deltaX) * 0.15 + 40));

    const keyframes = [
      {
        transform: `translate3d(${startX - initialSize / 2}px, ${startY - initialSize / 2}px, 0) scale(1) rotate(0deg)`,
        opacity: 1,
        offset: 0
      },
      {
        transform: `translate3d(${startX + deltaX * 0.15 - initialSize / 2}px, ${startY + deltaY * 0.1 - arcHeight - initialSize / 2}px, 0) scale(1.18) rotate(-10deg)`,
        opacity: 0.98,
        offset: 0.18
      },
      {
        transform: `translate3d(${startX + deltaX * 0.52 - initialSize / 2}px, ${startY + deltaY * 0.42 - arcHeight * 0.7 - initialSize / 2}px, 0) scale(0.82) rotate(14deg)`,
        opacity: 0.92,
        offset: 0.55
      },
      {
        transform: `translate3d(${startX + deltaX * 0.82 - initialSize / 2}px, ${startY + deltaY * 0.8 - arcHeight * 0.2 - initialSize / 2}px, 0) scale(0.42) rotate(-5deg)`,
        opacity: 0.85,
        offset: 0.82
      },
      {
        transform: `translate3d(${endX - initialSize / 2}px, ${endY - initialSize / 2}px, 0) scale(0.12) rotate(0deg)`,
        opacity: 0,
        offset: 1
      }
    ];

    const duration = 720; // 720ms optimal smooth feel
    const anim = flyEl.animate(keyframes, {
      duration,
      easing: "cubic-bezier(0.25, 0.9, 0.35, 1)",
      fill: "forwards"
    });

    // 7. Sparkle Trail Effect
    const spawnSparkle = (progress) => {
      if (document.hidden) return;
      const curX = startX + deltaX * progress;
      const curY = startY + deltaY * progress - Math.sin(progress * Math.PI) * (arcHeight * 0.9);
      const sparkle = document.createElement("span");
      sparkle.className = "enytm-fly-sparkle";
      sparkle.style.left = `${curX}px`;
      sparkle.style.top = `${curY}px`;
      portal.appendChild(sparkle);
      setTimeout(() => sparkle.remove(), 450);
    };

    const trailTimers = [
      setTimeout(() => spawnSparkle(0.2), 140),
      setTimeout(() => spawnSparkle(0.4), 280),
      setTimeout(() => spawnSparkle(0.65), 450),
      setTimeout(() => spawnSparkle(0.82), 580)
    ];

    // 8. On Animation Finish -> Impact Cart Bounce & Gold Ripple
    anim.onfinish = () => {
      trailTimers.forEach(clearTimeout);
      flyEl.remove();

      // Trigger Cart Pop / Bounce on targets
      const targetsToPop = targetEl ? [targetEl] : document.querySelectorAll(".nav-cart-target");
      targetsToPop.forEach((target) => {
        target.classList.remove("cart-icon-pop");
        // force reflow
        void target.offsetWidth;
        target.classList.add("cart-icon-pop");

        // Spawn gold ripple ping ring
        const ripple = document.createElement("span");
        ripple.className = "enytm-cart-ripple-ring";
        target.appendChild(ripple);
        setTimeout(() => ripple.remove(), 700);

        setTimeout(() => {
          target.classList.remove("cart-icon-pop");
        }, 650);
      });

      // Optional subtle haptic on mobile
      try {
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          navigator.vibrate(35);
        }
      } catch (e) {}

      if (onComplete) onComplete();
    };

  } catch (err) {
    console.warn("Fly to cart animation error:", err);
    if (onComplete) onComplete();
  }
}
